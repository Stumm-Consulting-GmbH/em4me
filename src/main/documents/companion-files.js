// 4T-001789 (Epic 3E-000255): Das Mitziehen der Begleit-Dateien beim
// Umbenennen und Verschieben.
//
// Bis hierher war das eine einzelne, für die Dokument-Begleitdatei
// programmierte Stelle in link-update.js: Pfad bilden, Zugriff prüfen,
// umbenennen, und alles davon in einem try mit einem LEEREN catch. Dieser
// catch fing zwei grundverschiedene Fälle mit demselben Schweigen — es gibt
// keine Begleitdatei (der Normalfall), und es gibt eine, sie lässt sich aber
// nicht bewegen (ein Fehler).
//
// Für die Dokument-Begleitdatei war das Schweigen vertretbar, weil der
// Hash-Abgleich der Historie eine verwaiste .mdd abfängt. Für die Beleg-Datei
// gibt es keinen solchen Auffang: Bleibt sie beim alten Namen zurück, findet
// sie niemand wieder, und am neuen Namen beginnt eine zweite Kette ohne
// Vorgeschichte. Ein Beleg ist nicht regenerierbar.
//
// Daraus folgen die drei Eigenschaften dieses Moduls:
//
//   1. Eine LISTE von Begleit-Datei-Arten statt einer Stelle je Art. Die
//      Mechanik hängt an der Datei NEBEN der bewegten Datei und nicht an
//      deren Art: Ob eine .md-Datei eine Tabellen-Datei ist, muss sie nicht
//      wissen, denn mitgezogen wird, was daneben liegt.
//   2. Das Merkmal `pflicht` trennt die beiden Fälle. Eine Pflicht-Art, die
//      sich nicht bewegen lässt, lässt das Umbenennen als Ganzes scheitern
//      (Entscheidung des Product Owners vom 2026-09-18, Weg a); eine
//      Nicht-Pflicht-Art behält ihr heutiges Verhalten und bekommt allein
//      einen Protokoll-Eintrag.
//   3. Jede Bewegung läuft über die Wiederhol-Schleife des gemeinsamen
//      Schreibwegs, die Rücknahme eingeschlossen. Ein stiller Fehlschlag der
//      Rücknahme hinterließe genau den Zustand, den die Entscheidung
//      vermeiden soll.
//
// Eigener Zustand: keiner.
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const { MDD_EXT, MDDL_EXT, companionPathFor } = require('../../shared/markdown-data-family');
// 4T-003230: die Dokument-Erkennung aus der gemeinsamen Erkennungs-Quelle der
// Verweise, keine eigene Endungs-Liste.
const { MD_EXT_RE } = require('../../shared/markdown/link-scan');
const { benenneUmMitWiederholung, benenneUmOhneErsetzen } = require('./atomic-write');
const { pathCompareKey } = require('../../shared/platform');

// Die Begleit-Datei-Arten. `pflicht` sagt, ob ein nicht bewegbares Exemplar
// das Umbenennen scheitern lässt.
//
// Die Dokument-Begleitdatei bleibt bewusst ohne Pflicht: Ihr Auffang besteht,
// und eine Änderung dort gehörte in einen eigenen Vorgang.
const BEGLEIT_ARTEN = Object.freeze([
  Object.freeze({ endung: MDD_EXT, pflicht: false }),
  Object.freeze({ endung: MDDL_EXT, pflicht: true }),
]);

// Die drei Fehlschlag-Kennungen dieses Moduls. Sie reisen unverändert bis in
// die Oberfläche; wer sie dort abbildet, liest sie von hier.
const BEGLEIT_CODES = Object.freeze(['companion', 'companion-exists', 'companion-rollback']);

// 4T-003230: Begleit-Dateien gehören zu einem Dokument. Sie heißen wie das
// Dokument ohne dessen Endung; ein Bild `plan.png` neben `plan.md` bildete
// deshalb denselben Begleit-Pfad `plan.mdd` und nahm beim Umbenennen,
// Verschieben und Löschen Historie und Beleg-Datei des Dokuments mit. Jede
// Funktion dieses Moduls fragt deshalb zuerst hier, ob die Datei überhaupt
// Begleit-Dateien trägt.
/**
 * Trägt die Datei an diesem Pfad Begleit-Dateien? Das tut allein ein Dokument.
 *
 * @param {string} dateiPfad Pfad der Datei.
 * @returns {boolean}
 */
function traegtBegleitDateien(dateiPfad) {
  return MD_EXT_RE.test(String(dateiPfad || ''));
}

// Pflicht-Arten zuerst. Scheitert eine von ihnen, ist bis dahin so wenig
// bewegt wie möglich, und die Rücknahme bleibt entsprechend kurz.
function artenInBewegungsfolge() {
  return [...BEGLEIT_ARTEN].sort((a, b) => Number(b.pflicht) - Number(a.pflicht));
}

function fehlerText(err) {
  return err && err.message ? String(err.message) : String(err);
}

// Liegt an diesem Pfad eine Datei?
async function liegtDa(pfad) {
  try {
    await fs.access(pfad);
    return true;
  } catch {
    return false;
  }
}

// Ist die Quelle vorhanden? Ausschließlich ENOENT heißt «nicht vorhanden»
// und ist kein Fehler. Jeder andere Zugriffsfehler heißt, dass wir es nicht
// wissen; dann wird bewegt statt übergangen, und der Umbenenn-Versuch nennt
// den wirklichen Grund. Ein Übergehen im Zweifel wäre genau der stille
// Fehlschlag, gegen den dieses Modul gebaut ist.
async function quelleVorhanden(pfad) {
  try {
    await fs.access(pfad);
    return true;
  } catch (err) {
    return !(err && err.code === 'ENOENT');
  }
}

// Ist die Bewegung eine reine Änderung der Groß-Klein-Schreibung desselben
// Pfads? Dann liegt am «Ziel» die Quelle selbst, und eine Kollisions-Prüfung
// würde die Bewegung ohne Grund abweisen (dieselbe Ausnahme wie die
// Kollisions-Prüfung der Umbenennen-Kaskade in ipc/rename.js).
function nurGrossKlein(von, nach) {
  return String(von).toLowerCase() === String(nach).toLowerCase();
}

// Nachtrag vom 2026-12-23 (Fehler-Release 2, Fund 4): Die Historie legt die
// Dokument-Begleitdatei für jede bearbeitete Datei an, auch für `Notiz.txt`
// (der Pfad in begleitdatei-schreiber.js fragt nicht nach der Endung). Mit
// der Regel aus 4T-003230 blieb sie beim Umbenennen, Verschieben und beim
// Löschen durch einen Workflow einer solchen Datei zurück, und der Verlauf am
// neuen Namen war leer. Sie geht deshalb auch bei einer anderen Endung mit,
// aber nur, wenn kein gleichnamiges Dokument daneben liegt, beim Bewegen
// weder am alten noch am neuen Ort. Dann gehört sie der Datei, und der Schutz
// aus 4T-003230 bleibt: Das Bild `Notiz.png` neben `Notiz.md` nimmt nichts
// mit und ersetzt keinen fremden Verlauf am Ziel. Die Beleg-Datei `.mddl`
// legt allein die Datenbank für ihre Tabellen an, nie die Historie; für sie
// bleibt es bei der Regel aus 4T-003230. Der Papierkorb des Bereichs ist nicht
// berührt: Die Auskunft `pflichtBegleitPfade` liefert nur Pflicht-Arten, und
// die Begleitdatei blieb dort schon in 1.166.1 liegen.
//
// Liegt neben diesem Pfad ein anderes Dokument gleichen Namens? Die Datei am
// Pfad selbst zählt nicht mit: Wird `Notiz.txt` zu `Neu.md`, ist sie selbst
// das Dokument und nimmt ihren Verlauf mit. Ein nicht lesbarer Ordner heißt
// «vielleicht»; dann bleibt die Begleitdatei liegen wie seit 4T-003230, statt
// einem Dokument den Verlauf zu nehmen.
async function anderesDokumentGleichenNamens(dateiPfad) {
  const eigenerName = pathCompareKey(path.basename(dateiPfad));
  const stamm = pathCompareKey(companionPathFor(path.basename(dateiPfad), ''));
  let namen;
  try {
    namen = await fs.readdir(path.dirname(dateiPfad));
  } catch {
    return true;
  }
  return namen.some(
    (name) =>
      MD_EXT_RE.test(name) &&
      pathCompareKey(name) !== eigenerName &&
      pathCompareKey(companionPathFor(name, '')) === stamm,
  );
}

/**
 * Gehört die Dokument-Begleitdatei `.mdd` neben diesem Pfad der Datei selbst?
 * Bei einem Dokument immer; bei einer anderen Datei nur, wenn kein anderes
 * Dokument gleichen Namens daneben liegt (Nachtrag vom 2026-12-23, Fund 4).
 * Ob die Begleitdatei vorhanden ist, prüft der Aufrufer.
 *
 * @param {string} dateiPfad Pfad der Datei.
 * @returns {Promise<boolean>}
 */
async function verlaufGehoertDatei(dateiPfad) {
  if (traegtBegleitDateien(dateiPfad)) return true;
  return !(await anderesDokumentGleichenNamens(dateiPfad));
}

// Zieht die Dokument-Begleitdatei einer Datei ohne Markdown-Endung mit? Nur
// wenn sie an der Quelle liegt und kein Dokument sie für sich beansprucht.
async function historieZiehtMit(von, nach) {
  if (!(await quelleVorhanden(companionPathFor(von, MDD_EXT)))) return false;
  if (await anderesDokumentGleichenNamens(von)) return false;
  return !(await anderesDokumentGleichenNamens(nach));
}

// 4T-001800 (Epic 3E-000255): Dieselbe Liste für den Lösch-Weg.
//
// Der Papierkorb bewegt nichts, er nimmt weg; die Bewegungs-Funktion unten
// passt dafür nicht. Gemeinsam ist beiden Wegen aber die eigentliche Aussage
// dieses Moduls: WELCHE Datei neben einer Datei mitgeht. Deshalb liegt die
// Auskunft hier und nicht im Kanal, der löscht. Sonst kennte er die Endung ein
// zweites Mal, und die nächste Pflicht-Art käme an einem von zwei Orten an.
/**
 * Die vorhandenen Pflicht-Begleit-Pfade neben einer Datei.
 *
 * Geliefert werden allein die Pflicht-Arten. Eine Nicht-Pflicht-Art behält ihr
 * eigenes Verhalten, und für die Begleitdatei der Dokument-Historie heißt das:
 * Sie bleibt liegen, weil ihr Auffang besteht und eine Änderung dort in einen
 * eigenen Vorgang gehört.
 *
 * «Nicht vorhanden» meint ausschließlich ENOENT (siehe `quelleVorhanden`). Ein
 * anderer Zugriffsfehler heißt, dass wir es nicht wissen; dann wird der Pfad
 * genannt, und der eigentliche Vorgang nennt den wirklichen Grund, statt den
 * Fall stillschweigend zu übergehen.
 *
 * Eine Datei, die kein Dokument ist, hat keine (4T-003230).
 *
 * @param {string} dateiPfad Pfad der Datei, neben der gesucht wird.
 * @returns {Promise<string[]>} Pfade in der Reihenfolge der Arten-Liste.
 */
async function pflichtBegleitPfade(dateiPfad) {
  const pfade = [];
  if (!traegtBegleitDateien(dateiPfad)) return pfade;
  for (const art of BEGLEIT_ARTEN) {
    if (!art.pflicht) continue;
    const pfad = companionPathFor(dateiPfad, art.endung);
    if (await quelleVorhanden(pfad)) pfade.push(pfad);
  }
  return pfade;
}

/**
 * Vorab-Prüfung VOR jeder Bewegung: Liegt am Ziel bereits eine Begleit-Datei
 * einer Pflicht-Art?
 *
 * Grund: `fs.rename` überschreibt unter Windows wie unter POSIX ein
 * vorhandenes Ziel kommentarlos. Ohne diese Prüfung vernichtete das Mitziehen
 * eine am Zielnamen liegende Beleg-Datei — etwa die zurückgebliebene einer
 * früher von Hand umbenannten Tabelle — und damit eine nicht regenerierbare
 * Spur.
 *
 * @param {string} von Bisheriger Pfad der Hauptdatei.
 * @param {string} nach Neuer Pfad der Hauptdatei.
 * @returns {Promise<{ok: true}|{ok: false, code: 'companion-exists', companionPath: string}>}
 */
async function pruefeBegleitZiele(von, nach) {
  // 4T-003230: Ohne Dokument zieht nichts mit, also kann nichts kollidieren.
  if (!traegtBegleitDateien(von)) return { ok: true };
  for (const art of artenInBewegungsfolge()) {
    if (!art.pflicht) continue;
    const quelle = companionPathFor(von, art.endung);
    const ziel = companionPathFor(nach, art.endung);
    if (nurGrossKlein(quelle, ziel)) continue;
    if (!(await quelleVorhanden(quelle))) continue;
    if (await liegtDa(ziel)) {
      return { ok: false, code: 'companion-exists', companionPath: ziel };
    }
  }
  return { ok: true };
}

// Nimmt die bereits vollzogenen Bewegungen zurück, in umgekehrter
// Reihenfolge und jeweils mit der Wiederhol-Schleife. Liefert null bei Erfolg
// und sonst den Fehler, an dem die Rücknahme endgültig gescheitert ist.
async function nimmZurueck(vollzogen, abstaende) {
  for (const schritt of [...vollzogen].reverse()) {
    try {
      // 4T-003024: Auch die Rücknahme ersetzt nie, was inzwischen am alten
      // Namen liegt.
      await benenneUmOhneErsetzen(schritt.nach, schritt.von, { abstaende });
    } catch (err) {
      return err;
    }
  }
  return null;
}

/**
 * Bewegt eine Datei samt ihren Begleit-Dateien — ganz oder gar nicht.
 *
 * Reihenfolge: erst die Hauptdatei, dann die Begleit-Dateien mit den
 * Pflicht-Arten zuerst. Scheitert eine Pflicht-Art endgültig, wird alles
 * bisher Bewegte in umgekehrter Reihenfolge zurückbenannt.
 *
 * Gedacht für den Rückruf von `moveWatchEntry`: Bei einem Fehlschlag bleibt
 * die Datei-Beobachtung dadurch auf dem alten Pfad, und der zurückgenommene
 * Zustand und die Beobachtung passen zueinander.
 *
 * @param {string} von Bisheriger Pfad der Hauptdatei.
 * @param {string} nach Neuer Pfad der Hauptdatei.
 * @param {object} [opts]
 * @param {number[]} [opts.abstaende] Auslegung des Wiederhol-Fensters, wie bei
 *   `ersetzeDatei`. Angegeben wird sie in Prüffällen, damit der
 *   Ausschöpfungs-Fall nicht drei Sekunden echte Zeit verwartet.
 * @returns {Promise<{ok: true}
 *   | {ok: false, error: string}
 *   | {ok: false, code: 'exists', error: string, conflictPath: string}
 *   | {ok: false, code: 'companion', error: string}
 *   | {ok: false, code: 'companion-rollback', error: string, from: string, to: string}>}
 */
async function bewegeMitBegleitDateien(von, nach, opts = {}) {
  const abstaende = opts.abstaende;
  const vollzogen = [];

  try {
    // 4T-003024: Die Hauptdatei ersetzt nie ein Ziel, das nach der
    // Vorab-Prüfung des Aufrufers entstanden ist.
    await benenneUmOhneErsetzen(von, nach, { abstaende });
  } catch (err) {
    // Belegtes Ziel: dieselbe Antwort wie die Vorab-Prüfung der Kaskade.
    if (err && err.code === 'EEXIST') {
      return { ok: false, code: 'exists', error: fehlerText(err), conflictPath: nach };
    }
    // Die Hauptdatei selbst: unveränderte Antwort-Form des bisherigen Weges,
    // damit der Aufrufer diesen Fall weiterhin als allgemeinen Fehlschlag
    // meldet und nicht als Begleit-Fall.
    return { ok: false, error: fehlerText(err) };
  }
  vollzogen.push({ von, nach });

  // 4T-003230: Was neben einem Bild oder einer anderen Datei liegt, die kein
  // Dokument ist, gehört dem gleichnamigen Dokument und bleibt bei ihm.
  // Nachtrag vom 2026-12-23 (Fund 4): Ohne gleichnamiges Dokument zieht die
  // Dokument-Begleitdatei dennoch mit, die Beleg-Datei nicht.
  let arten = artenInBewegungsfolge();
  if (!traegtBegleitDateien(von)) {
    if (!(await historieZiehtMit(von, nach))) return { ok: true };
    arten = arten.filter((art) => art.endung === MDD_EXT);
  }

  for (const art of arten) {
    const quelle = companionPathFor(von, art.endung);
    const ziel = companionPathFor(nach, art.endung);
    if (quelle === ziel) continue;
    // «Nicht vorhanden» ist kein Fehler, sondern der Normalfall.
    if (!(await quelleVorhanden(quelle))) continue;
    try {
      // 4T-003024: Eine Pflicht-Art ersetzt nie; die Dokument-Begleitdatei
      // ersetzt ein vorhandenes Ziel wie bisher (ihr Auffang besteht).
      const bewege = art.pflicht ? benenneUmOhneErsetzen : benenneUmMitWiederholung;
      await bewege(quelle, ziel, { abstaende });
      vollzogen.push({ von: quelle, nach: ziel });
    } catch (err) {
      if (!art.pflicht) {
        // Unverändertes Verhalten der Dokument-Begleitdatei: kein Fehlschlag
        // des Umbenennens und keine Meldung an den Anwender. Neu ist allein
        // der Protokoll-Eintrag, damit der Fall überhaupt irgendwo steht.
        console.warn(
          '[begleit] Begleitdatei nicht mitgezogen:',
          quelle,
          '—',
          err && err.message ? err.message : err,
        );
        continue;
      }
      const ruecknahmeFehler = await nimmZurueck(vollzogen, abstaende);
      if (ruecknahmeFehler) {
        console.error(
          '[begleit] Rücknahme nach fehlgeschlagenem Mitziehen gescheitert:',
          nach,
          '—',
          ruecknahmeFehler && ruecknahmeFehler.message
            ? ruecknahmeFehler.message
            : ruecknahmeFehler,
        );
        return {
          ok: false,
          code: 'companion-rollback',
          error: fehlerText(err),
          from: von,
          to: nach,
        };
      }
      return { ok: false, code: 'companion', error: fehlerText(err) };
    }
  }

  return { ok: true };
}

module.exports = {
  BEGLEIT_ARTEN,
  BEGLEIT_CODES,
  traegtBegleitDateien,
  verlaufGehoertDatei,
  pflichtBegleitPfade,
  pruefeBegleitZiele,
  bewegeMitBegleitDateien,
};
