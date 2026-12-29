// 4T-002871 (Story 4S-001262, Epic 3E-000451): Der zentrale Schreib-Baustein
// des Hauptprozesses. Er reiht Lese-Ändern-Schreib-Zyklen je Datei und
// vergleicht unmittelbar vor dem Schreiben mit dem gelesenen Stand.
//
// **Zweck.** Grundsatz «(a) mit (b)» im Konzept «Schreib-Reihenfolge je
// Datei», Kapitel 2: Jeder Weg, der eine bestehende Datei liest, ändert und
// ersetzt, nimmt dafür einen Platz in der Reihe dieser Datei (b) und schreibt
// nur, wenn die Datei noch dem Stand gleicht, auf dem er geplant hat (a). Die
// Reihe deckt alle Schreiber dieser laufenden Instanz, der Vergleich alle
// übrigen. Ohne Electron, damit die Unit-Prüfungen ohne Anwendung laufen.
//
// **Schnittstelle.**
//   - `inDerReihe(pfade, arbeit)` nimmt die Plätze eines Pfads oder einer
//     Liste in fester Schlüssel-Ordnung und lässt `arbeit` laufen, sobald alle
//     gehalten werden. Ein Fehler in `arbeit` erreicht nur den Aufrufer und
//     gibt alle Plätze frei.
//   - `imPlatz(pfad, arbeit)` läuft ohne erneutes Nehmen, wenn die laufende
//     Arbeit den Schlüssel schon hält, und nimmt ihn sonst wie `inDerReihe`.
//   - `ersetzeVerglichen(ziel, inhalt, { erwartet, markSelfWriting,
//     vorDemSchreiben })` und
//     `ersetzeTeileVerglichen(teile, { markSelfWriting })` vergleichen und
//     schreiben, nur innerhalb des Platzes ihrer Dateien.
//   - `nimmSperrenImPlatz(pfade)` bietet die kurze Schreib-Sperre einem Weg an,
//     der nicht über die beiden Ersetz-Funktionen schreibt (Datenbank-Auftrag).
//   - `mitErneutemVersuch({ lesen, planen, schreiben, versuche })` für die
//     mechanischen Wege (Konzept, Kapitel 3).
//   - `schluesselFuer(pfad)` liefert den Schlüssel der Reihe.
//   - `urteileDefinitionVorab(frage)` fragt den eingehängten Definitions-Schutz
//     ohne Platz und ohne Schreiben (Abschnitt «Definitions-Schutz»).
//
// **Ausgänge** (Feld `reason` bei `ok: false`): `conflict` (der Stand weicht
// vom gelesenen ab), `busy` (die kurze Schreib-Sperre ist nach ihrer Wartezeit
// noch belegt), `keinUtf8` (die vorhandene Datei liegt nicht in UTF-8 vor und
// bleibt unverändert, 4T-003456), `definitionAbgewiesen` (der eingehängte Definitions-Schutz hat
// abgewiesen, mit dem Urteil im Feld `urteil`) und `collision` (der dritte
// Zusammenstoß in `mitErneutemVersuch`). Ein Lesefehler kommt wie bei
// `ersetzeDatei` als `{ ok: false, code, error }`. Den Anwender erreicht nie
// eine dieser Kennungen: Für `busy` und `collision` liegt je ein gemeinsamer
// Satz in allen fünf Sprachen (`MELDUNGS_SCHLUESSEL`, Fragment «document»);
// der Weg zeigt ihn in der Sprache seines Fensters (`tForWindow`).
//
// **Kein Dialog in der Reihe.** `arbeit` ist Arbeit ohne Bedienung. Wer den
// Anwender fragen muss, fragt vor dem Eintritt und vergleicht in der Reihe neu;
// ein Dialog in der Reihe hielte jeden anderen Weg derselben Datei auf, bis der
// Anwender antwortet. Ob ein Weg das einhält, prüft die Wache aus 4T-002872.
//
// **Wiedereintritt** (Auflage 1 der Steuerung). Die gehaltenen Schlüssel reisen
// über `AsyncLocalStorage` mit der Arbeit. Ruft gehaltene Arbeit `inDerReihe`
// erneut auf, wirft der Baustein sofort, statt zu hängen: Für einen gehaltenen
// Schlüssel wartete sie auf sich selbst, für einen weiteren umginge sie die
// feste Ordnung und könnte sich mit einem zweiten Weg gegenseitig blockieren.
// Wer mehrere Dateien braucht, nennt sie alle beim ersten Aufruf. `imPlatz`
// ist der eine erlaubte Weg in einen schon gehaltenen Platz, etwa für die
// Begleitdatei beim Speichern ihres Dokuments.
//
// **Gehaltene Sperre** (4T-002946). Die kurze Schreib-Sperre ist nicht
// wiedereintrittsfähig, und eine Begleitdatei teilt den Platz und damit die
// Sperr-Datei ihres Dokuments. Schreibt Arbeit, die die Sperre eines Platzes
// schon hält, in diesem Platz ein weiteres Mal, etwa die Begleitdatei in der
// Zwangs-Sicherung des Ersetzens im Bereich (`vorDemSchreiben`), nimmt der
// Baustein die Sperre nicht erneut, sondern zählt das Nehmen mit; frei wird sie
// mit der letzten Freigabe, gleich ob die äußere oder die innere zuletzt kommt.
// Sonst wartete die Arbeit acht Sekunden auf sich selbst und meldete «belegt»,
// und zwei gleichzeitige Zweige derselben Arbeit schrieben nach der Freigabe
// durch den einen ohne Sperre.
//
// **Einhänge-Stellen.** Beide werden beim Programmstart einmal gesetzt und in
// Prüfungen ersetzt: `setzeDefinitionsPruefung` für den Definitions-Schutz
// (4T-002906, in src/main/app/wiring.js mit demselben Schutz-Objekt wie
// Speichern und Ersetzen im Bereich) und `setzeSperrFassung` für die kurze
// Schreib-Sperre.
//
// **Definitions-Schutz** (4T-002906). Ist er eingehängt, liest der Baustein den
// vorgefundenen Stand jeder zu schreibenden Datei genau einmal, auch ohne
// erwarteten Stand, und fragt den Schutz nach dem Vergleich und vor dem
// Schreiben mit diesem Stand als altem Text. Das Urteil geht unverändert an den
// Weg; der Baustein wertet allein das Feld `abgewiesen` aus, damit ein weiterer
// Grund des Schutzes ohne Änderung hier durchläuft. Eine Abweisung ist kein
// Zusammenstoß und löst keinen erneuten Versuch aus. Ohne eingehängten Schutz
// liest der Baustein nur bei erwartetem Stand, wie zuvor.
// Die Sperre wählt beim Laden einmal ihre Fassung nach Plattform
// (`fassungFuerPlattform` in schreib-sperre.js, 4T-002923): unter Windows den
// exklusiven Griff, sonst die leere Fassung, die sofort gewährt und nichts
// öffnet; unter Linux bleibt es dabei (Entscheidung des Auftraggebers vom
// 2026-11-26). `setzeSperrFassung(null)` und das Rücksetzen für Prüfungen
// setzen die leere Fassung.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const { AsyncLocalStorage } = require('node:async_hooks');

const { pathCompareKey } = require('../../shared/platform.js');
const { baseBasenameOf } = require('../../shared/document-parts.js');
const { MDD_EXT } = require('../../shared/markdown-data-family.js');
// Bewusst als Modul-Objekt und nicht zerlegt: Die Rot-Probe der Prüfungen
// schaltet den Vergleich über genau diese Naht aus (test/unit/schreib-reihe.test.js).
const atomicWrite = require('./atomic-write');
const { LEERE_FASSUNG, fassungFuerPlattform } = require('./schreib-sperre');

// Zur Aufrufzeit nachgeschlagen, nicht beim Laden gebunden: Prüfungen
// verzögern die Auflösung über `vi.spyOn(fs.realpath, 'native')`.
const realpathNative = (ordner) => promisify(fs.realpath.native)(ordner);

// Wartezeit bis «belegt» nach 4T-002923, Plan-Punkt 4, im Bau gemessen und
// festgelegt am 2026-11-27: mindestens das Doppelte der längsten Haltedauer auf
// der Netz-Freigabe (gemessen 783 ms), dazu Raum für einen Halter, der das
// Umbenennen bis zu rund 3,3 s wiederholt.
const SPERR_WARTEZEIT_MS = 8000;

// Die gemeinsamen Sätze für den Anwender, je Ausgang ein Schlüssel.
const MELDUNGS_SCHLUESSEL = Object.freeze({
  busy: 'save.writeBusy',
  collision: 'save.writeCollision',
  keinUtf8: 'save.notUtf8',
});

// Obergrenze des Zwischenspeichers aufgelöster Ordner. Er gilt für die
// Laufzeit der Instanz; die Grenze hält ihn bei sehr vielen Ordnern klein,
// ein verdrängter Eintrag kostet nur ein erneutes Auflösen.
const MAX_ORDNER_EINTRAEGE = 2000;

// Endungen, die den Platz eines Dokuments teilen (Begründung bei `platzFuer`).
// Die Markdown-Endungen stehen im Bestand ohne gemeinsame Heimat, gleichlautend
// etwa in src/main/books/books.js und src/main/workflows/workflow-folder.js.
const DOKUMENT_ENDUNGEN = new Set(['.md', '.markdown', '.mdown', '.mkd', MDD_EXT]);

// Vergleichbarer Ordner-Text -> Versprechen auf den aufgelösten Ordner.
const ordnerAufloesungen = new Map();
// Schlüssel -> { kette, offen }; leere Ketten werden entfernt.
const tafel = new Map();
// Platz-Pfad als Text -> Versprechen des jüngsten Eingangs (bei `geordnet`).
const eingaenge = new Map();
// Trägt { schluessel: Set<string>, aktiv: boolean } der laufenden Arbeit.
const platzKontext = new AsyncLocalStorage();

// Die Fassung der Plattform, einmal beim Laden gewählt (4T-002923, Plan-Punkt 1).
const STANDARD_SPERR_FASSUNG = fassungFuerPlattform();
let sperrFassung = STANDARD_SPERR_FASSUNG;
let definitionsPruefung = null;

// Auflage 2 der Steuerung: Derselbe Ordner kann über den Laufwerks-Buchstaben
// und über den Netz-Pfad erreicht werden; `path.resolve` allein ergäbe zwei
// Schlüssel. `fs.realpath.native` führt beide auf eine Schreibweise zurück
// (gemessen am 2026-11-26), `fs.realpath` ohne `native` tut das nicht. Scheitert
// die Auflösung, etwa bei einem fehlenden Ordner, gilt der Ordner-Text; er wird
// dann nicht gemerkt, damit ein später angelegter Ordner aufgelöst wird.
function loeseOrdnerAuf(ordner) {
  const merk = pathCompareKey(ordner);
  const vorhanden = ordnerAufloesungen.get(merk);
  if (vorhanden) return vorhanden;
  const versprechen = realpathNative(ordner).catch(() => {
    // Nicht auflösbar: Rückfall auf den Text nach `path.resolve` (Plan 2a).
    if (ordnerAufloesungen.get(merk) === versprechen) ordnerAufloesungen.delete(merk);
    return ordner;
  });
  ordnerAufloesungen.set(merk, versprechen);
  if (ordnerAufloesungen.size > MAX_ORDNER_EINTRAEGE) {
    ordnerAufloesungen.delete(ordnerAufloesungen.keys().next().value);
  }
  return versprechen;
}

function pruefePfad(pfad, wer) {
  if (typeof pfad !== 'string' || pfad === '') {
    throw new TypeError(`${wer}: Pfad ist keine nicht-leere Zeichenkette`);
  }
}

// Der Platz einer Datei: der Pfad, dessen Reihe sie teilt, und sein Schlüssel.
// Eine Teil-Datei teilt den Platz ihrer Kopf-Datei, die Begleitdatei den ihres
// Dokuments. Ein Name, der nur zufällig der Namensform eines Teils gleicht,
// reiht mit einem fremden Dokument; die Folge ist ein überflüssiges Warten,
// nie ein Verlust. Der Platz-Pfad bleibt in der Schreibung des Dateisystems,
// weil die kurze Schreib-Sperre ihre Sperr-Datei neben ihm anlegt.
//
// Abweichung vom Plan-Punkt 2, festgestellt bei der Umsetzung: Ein Dokument
// trägt eine der vier Markdown-Endungen, seine Begleitdatei heißt aber immer
// `<Grundname>.mdd` (`mddPathFor` in mdd-history.js). Mit «Begleitdatei auf
// `.md`» allein läge die Begleitdatei von `Notiz.markdown` in einem fremden
// Platz, und `imPlatz` würfe beim Speichern. Alle Markdown-Endungen und `.mdd`
// führen deshalb auf `.md`; `Notiz.md` und `Notiz.markdown` im selben Ordner
// teilen sich damit einen Platz, die Folge ist auch hier nur ein Warten.
function platzText(pfad) {
  const absolut = path.resolve(pfad);
  let endung = path.extname(absolut);
  if (DOKUMENT_ENDUNGEN.has(endung.toLowerCase())) endung = '.md';
  const stamm = baseBasenameOf(path.basename(absolut, path.extname(absolut)));
  return { ordner: path.dirname(absolut), name: stamm + endung };
}

async function platzFuer(pfad) {
  const { ordner, name } = platzText(pfad);
  const platzPfad = path.join(await loeseOrdnerAuf(ordner), name);
  return { platzPfad, schluessel: pathCompareKey(platzPfad) };
}

// Reihe in Aufruf-Reihenfolge: Die Ordner-Auflösung ist asynchron und dauert
// verschieden lang, ein späterer Aufruf könnte sonst einen früheren für
// dieselbe Datei überholen und zuerst schreiben. Die Schlüssel werden deshalb
// gleichzeitig ermittelt, aber erst geliefert, wenn alle früheren Aufrufe mit
// demselben Platz-Text ihre Schlüssel haben. Gewartet wird nur auf Auflösungen,
// nie auf eine Arbeit; ein Wiedereintritt kann sich hier nicht selbst blockieren.
// Verschiedene Schreibweisen desselben Ordners ordnet erst die Reihe selbst.
function geordnet(liste) {
  const texte = [
    ...new Set(
      liste.map((p) => {
        const { ordner, name } = platzText(p);
        return pathCompareKey(path.join(ordner, name));
      }),
    ),
  ];
  const vorher = texte.map((t) => eingaenge.get(t)).filter(Boolean);
  const schluessel = Promise.all([
    Promise.all(liste.map((p) => schluesselFuer(p))),
    ...vorher,
  ]).then(([s]) => s);
  const eingang = schluessel.then(
    () => {},
    () => {},
  );
  for (const t of texte) eingaenge.set(t, eingang);
  eingang.then(() => {
    for (const t of texte) if (eingaenge.get(t) === eingang) eingaenge.delete(t);
  });
  return schluessel;
}

/**
 * Schlüssel der Reihe für eine Datei.
 *
 * @param {string} pfad Pfad der Datei, relativ oder absolut.
 * @returns {Promise<string>} Vergleichbarer Pfad ihres Platzes.
 */
async function schluesselFuer(pfad) {
  pruefePfad(pfad, 'schluesselFuer');
  return (await platzFuer(pfad)).schluessel;
}

// Nach dem Vorbild von `reiheSpeichern` (save-export.js): je Schlüssel eine
// Versprechens-Kette, die nur erfüllt und nie abgelehnt wird. Geliefert wird
// die Freigabe-Funktion, sobald alle Vorgänger fertig sind.
function nimmPlatz(schluessel) {
  let eintrag = tafel.get(schluessel);
  if (!eintrag) {
    eintrag = { kette: Promise.resolve(), offen: 0 };
    tafel.set(schluessel, eintrag);
  }
  eintrag.offen += 1;
  let freigeben;
  const frei = new Promise((r) => {
    freigeben = r;
  });
  const vorher = eintrag.kette;
  const zeile = eintrag;
  eintrag.kette = vorher
    .then(() => frei)
    .then(() => {
      zeile.offen -= 1;
      if (zeile.offen === 0 && tafel.get(schluessel) === zeile) tafel.delete(schluessel);
    });
  return vorher.then(() => freigeben);
}

// Hält die laufende Arbeit gerade Plätze? Ein Zusammenhang, der eine
// abgelaufene Arbeit überlebt (etwa ein von ihr gestarteter Zeitgeber), zählt
// nicht mehr als gehalten.
function aktiverKontext() {
  const kontext = platzKontext.getStore();
  return kontext && kontext.aktiv ? kontext : null;
}

async function mitPlaetzen(schluessel, arbeit) {
  const freigaben = [];
  try {
    for (const s of schluessel) freigaben.push(await nimmPlatz(s));
    // `sperren`: Platz-Pfad auf die kurze Schreib-Sperre, die die Arbeit
    // gerade hält, mit der Zahl ihrer Nutzer (`nimmSperrenGeordnet`).
    const kontext = { schluessel: new Set(schluessel), sperren: new Map(), aktiv: true };
    try {
      return await platzKontext.run(kontext, arbeit);
    } finally {
      kontext.aktiv = false;
    }
  } finally {
    for (const freigabe of freigaben.reverse()) freigabe();
  }
}

function wiedereintrittsFehler(wer, schluessel, kontext) {
  const art = kontext.schluessel.has(schluessel)
    ? 'für einen Schlüssel, den sie schon hält (sie wartete auf sich selbst)'
    : 'für einen weiteren Schlüssel (er umginge die feste Ordnung)';
  return new Error(
    `${wer}: Arbeit in der Schreib-Reihe ruft die Reihe erneut auf, ${art}. ` +
      'Alle Dateien beim ersten Aufruf nennen oder imPlatz für den gehaltenen Platz nutzen.',
  );
}

/**
 * Lässt `arbeit` laufen, wenn die Plätze aller genannten Dateien gehalten
 * werden.
 *
 * @template T
 * @param {string|string[]} pfade Ein Pfad oder eine nicht-leere Liste.
 * @param {() => T|Promise<T>} arbeit Arbeit ohne Bedienung, kein Dialog.
 * @returns {Promise<T>} Ergebnis oder Fehler von `arbeit`.
 */
async function inDerReihe(pfade, arbeit) {
  const liste = Array.isArray(pfade) ? pfade : [pfade];
  if (liste.length === 0) throw new TypeError('inDerReihe: keine Datei genannt');
  for (const p of liste) pruefePfad(p, 'inDerReihe');
  if (typeof arbeit !== 'function') throw new TypeError('inDerReihe: arbeit ist kein Rückruf');
  const schluessel = await geordnet(liste);
  const kontext = aktiverKontext();
  if (kontext) {
    const gehalten = schluessel.find((s) => kontext.schluessel.has(s));
    throw wiedereintrittsFehler('inDerReihe', gehalten || schluessel[0], kontext);
  }
  return mitPlaetzen([...new Set(schluessel)].sort(), arbeit);
}

/**
 * Die genannten Pfade samt der Begleitdatei (`<Grundname>.mdd`) jedes Pfads.
 * Wer den Platz eines Dokuments hält und darin dessen Begleitdatei schreibt
 * (Historie beim Speichern, Teil-Katalog), nennt beide beim ersten Aufruf, in
 * fester Ordnung. Für jede Markdown-Endung ist es derselbe Platz (`platzText`),
 * die Liste hält dann nichts zusätzlich. Ein Dokument mit anderer Endung, über
 * «Alle Dateien» geöffnet oder Ziel eines Workflows, hat seine Begleitdatei im
 * Platz `<Grundname>.md`; ohne ihn würfe das Schreiben der Historie, und die
 * Historie des Dokuments würde ausgesetzt (Zweitblick Runde 3 zu 4T-002946).
 *
 * @param {string|string[]} pfade
 * @returns {string[]}
 */
function mitBegleitdatei(pfade) {
  const liste = Array.isArray(pfade) ? pfade : [pfade];
  const ergebnis = [...liste];
  for (const p of liste) {
    if (typeof p !== 'string' || p === '') continue;
    const teile = path.parse(p);
    ergebnis.push(path.join(teile.dir, `${teile.name}${MDD_EXT}`));
  }
  return ergebnis;
}

/**
 * Lässt `arbeit` im Platz von `pfad` laufen, auch wenn er schon gehalten wird.
 *
 * @template T
 * @param {string} pfad
 * @param {() => T|Promise<T>} arbeit Arbeit ohne Bedienung, kein Dialog.
 * @returns {Promise<T>}
 */
async function imPlatz(pfad, arbeit) {
  pruefePfad(pfad, 'imPlatz');
  if (typeof arbeit !== 'function') throw new TypeError('imPlatz: arbeit ist kein Rückruf');
  const [schluessel] = await geordnet([pfad]);
  const kontext = aktiverKontext();
  if (!kontext) return mitPlaetzen([schluessel], arbeit);
  if (!kontext.schluessel.has(schluessel)) {
    throw wiedereintrittsFehler('imPlatz', schluessel, kontext);
  }
  return arbeit();
}

// Die Ersetz-Funktionen und der Sperr-Aufruf laufen nur im Platz ihrer
// Dateien; sonst schützte die Reihe den Zyklus nicht, den sie schreiben.
// Geliefert werden die Platz-Pfade ohne Doppel.
async function verlangePlaetze(wer, pfade) {
  const kontext = aktiverKontext();
  if (!kontext) throw new Error(`${wer}: nur innerhalb eines Platzes der Schreib-Reihe aufrufbar`);
  const plaetze = new Map();
  for (const p of pfade) {
    const platz = await platzFuer(p);
    if (!kontext.schluessel.has(platz.schluessel)) {
      throw new Error(`${wer}: Der Platz von ${p} wird von der laufenden Arbeit nicht gehalten`);
    }
    plaetze.set(platz.schluessel, platz.platzPfad);
  }
  return [...plaetze.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((e) => e[1]);
}

// Nimmt die Sperren einzeln in Schlüssel-Ordnung, damit die Freigabe der schon
// genommenen bei «belegt» nicht an der eingesetzten Fassung hängt. Eine Sperre,
// die die laufende Arbeit schon hält oder gerade nimmt, wird nicht erneut
// genommen; die Arbeit zählt sich als weiterer Nutzer dazu (Kopf-Kommentar,
// «Gehaltene Sperre»). Frei wird die Sperre erst mit dem letzten Nutzer, damit
// zwei gleichzeitige Zweige derselben Arbeit nicht der eine ohne Sperre
// schreibt, nachdem der andere sie freigegeben hat.
async function nimmSperrenGeordnet(platzPfade) {
  const gehalten = aktiverKontext().sperren;
  const genutzt = [];
  const allesFrei = () => {
    for (const { pfad, eintrag } of genutzt.reverse()) {
      eintrag.nutzer -= 1;
      if (eintrag.nutzer > 0) continue;
      if (gehalten.get(pfad) === eintrag) gehalten.delete(pfad);
      if (eintrag.freigeben) eintrag.freigeben();
    }
    genutzt.length = 0;
  };
  try {
    for (const p of platzPfade) {
      let eintrag = gehalten.get(p);
      if (eintrag) {
        eintrag.nutzer += 1;
      } else {
        // Der Eintrag steht, bevor auf die Fassung gewartet wird: Ein zweiter
        // Zweig wartet so auf dieselbe Zusage, statt die Sperre selbst zu
        // nehmen und acht Sekunden auf die eigene Arbeit zu warten.
        eintrag = { nutzer: 1, freigeben: null, bereit: null };
        gehalten.set(p, eintrag);
        const neuer = eintrag;
        // Ein gescheitertes Nehmen verlässt die Tafel sofort: Wer danach kommt,
        // fragt die Fassung neu, statt das alte «belegt» zu erben. Wer schon
        // beigetreten ist, bekommt dasselbe Ergebnis.
        const vergiss = () => {
          if (gehalten.get(p) === neuer) gehalten.delete(p);
        };
        neuer.bereit = (async () => {
          try {
            const ergebnis = await sperrFassung.nimmSperren([p], {
              wartezeitMs: SPERR_WARTEZEIT_MS,
            });
            if (ergebnis && ergebnis.ok === true && typeof ergebnis.freigeben === 'function') {
              neuer.freigeben = ergebnis.freigeben;
              return true;
            }
            if (ergebnis && ergebnis.ok === false && ergebnis.reason === 'busy') {
              vergiss();
              return false;
            }
          } catch (err) {
            vergiss();
            throw err;
          }
          vergiss();
          throw new TypeError('Schreib-Sperre: unbekannte Antwort der Sperr-Fassung');
        })();
      }
      genutzt.push({ pfad: p, eintrag });
      if (!(await eintrag.bereit)) {
        allesFrei();
        return { ok: false, reason: 'busy' };
      }
    }
  } catch (err) {
    allesFrei();
    throw err;
  }
  let frei = false;
  return {
    ok: true,
    freigeben: () => {
      if (frei) return;
      frei = true;
      allesFrei();
    },
  };
}

/**
 * Nimmt die kurze Schreib-Sperre für Dateien, deren Platz die laufende Arbeit
 * hält, ohne über die Ersetz-Funktionen zu schreiben.
 *
 * @param {string|string[]} pfade
 * @returns {Promise<{ok: true, freigeben: () => void}|{ok: false, reason: 'busy'}>}
 *   Bei «belegt» sind alle schon genommenen Sperren wieder frei.
 */
async function nimmSperrenImPlatz(pfade) {
  const liste = Array.isArray(pfade) ? pfade : [pfade];
  if (liste.length === 0) throw new TypeError('nimmSperrenImPlatz: keine Datei genannt');
  for (const p of liste) pruefePfad(p, 'nimmSperrenImPlatz');
  return nimmSperrenGeordnet(await verlangePlaetze('nimmSperrenImPlatz', liste));
}

// 4T-002871, Plan-Punkt 5, und 4T-002906, Plan-Punkt 2: Die Prüfung läuft
// nach dem Vergleich und vor dem Schreiben, gegen den vorgefundenen Stand
// (`alterText`, `null` bei fehlender Datei); eine Abweisung geht ohne
// Schreiben an den Weg zurück. Ein Weg mit Fenster gibt dessen Bereichs-Wurzel
// mit (`bereichsWurzel`), damit der Schutz gegen denselben Bereich prüft wie das
// Speichern in diesem Fenster; ohne sie bestimmt die eingehängte Prüfung die
// Wurzel aus den offenen Bereichen (`mitBereichsWurzel`, 4T-002878). Ein Puffer
// wird als UTF-8 ausgelegt, wie der vorgefundene Stand gelesen wird.
async function urteileDefinition(pruefung, pfad, inhalt, alterText, bereichsWurzel) {
  if (!pruefung) return null;
  const neuerText = Buffer.isBuffer(inhalt) ? inhalt.toString('utf8') : inhalt;
  const frage = { pfad, alterText, neuerText };
  if (bereichsWurzel) frage.bereichsWurzel = bereichsWurzel;
  const urteil = await pruefung(frage);
  if (!urteil || typeof urteil.abgewiesen !== 'boolean') {
    throw new TypeError('Definitions-Schutz: Urteil ohne Feld abgewiesen');
  }
  return urteil.abgewiesen ? { ok: false, reason: 'definitionAbgewiesen', urteil } : null;
}

// Liest und vergleicht den vorgefundenen Stand, auch ohne erwarteten Stand:
// Der Definitions-Schutz braucht den alten Text, und seit 4T-003456 weist die
// Prüfung jede vorhandene Datei ab, deren Bytes sich nicht unverändert
// zurückschreiben lassen (Ausgang `keinUtf8`, Kopf von text-bytes.js). Sie sitzt
// hier, damit sie für jeden Schreibweg gilt, auch für einen künftigen.
function standVon(pfad, erwartet, stelltSichWiederHer) {
  return atomicWrite.pruefeVorgefundenenStand(pfad, erwartet, {
    lesen: true,
    jedeKodierung: stelltSichWiederHer === true,
  });
}

function pruefeSchalter(opts, name) {
  if (opts[name] !== undefined && typeof opts[name] !== 'boolean') {
    throw new TypeError(`ersetzeVerglichen: ${name} ist kein Wahrheitswert`);
  }
}

function pruefeInhalt(inhalt, wer) {
  if (typeof inhalt !== 'string' && !Buffer.isBuffer(inhalt)) {
    throw new TypeError(`${wer}: Inhalt ist weder Zeichenkette noch Puffer`);
  }
}

function pruefeErwartet(erwartet, wer) {
  if (erwartet !== undefined && typeof erwartet !== 'string') {
    throw new TypeError(`${wer}: erwartet ist keine Zeichenkette`);
  }
}

function pruefeWurzel(bereichsWurzel, wer) {
  if (
    bereichsWurzel !== undefined &&
    bereichsWurzel !== null &&
    typeof bereichsWurzel !== 'string'
  ) {
    throw new TypeError(`${wer}: bereichsWurzel ist keine Zeichenkette`);
  }
}

/**
 * Vergleicht die Datei mit dem gelesenen Stand und ersetzt sie nur bei
 * Gleichheit. Vergleich und Schreiben liegen in dieser einen Funktion, damit
 * die kurze Schreib-Sperre beide an genau einer Stelle umschließt.
 *
 * @param {string} ziel
 * @param {string|Buffer} inhalt
 * @param {object} [opts]
 * @param {string} [opts.erwartet] Stand, auf dem der Weg geplant hat; fehlt er,
 *   wird wie bei `pruefeVorgefundenenStand` nicht verglichen.
 * @param {Function} [opts.markSelfWriting] wie bei `ersetzeDatei`.
 * @param {() => any} [opts.vorDemSchreiben] 4T-002878: Arbeit nach Vergleich
 *   und Urteil des Definitions-Schutzes, vor dem Schreiben, etwa die
 *   Zwangs-Sicherung des Ersetzens im Bereich. Liefert sie ein Objekt mit
 *   `ok: false`, wird nicht geschrieben, und das Objekt ist das Ergebnis.
 *   Mit `erwartet` vergleicht der Baustein danach ein zweites Mal, weil die
 *   Arbeit Zeit kostet und ein fremder Schreiber ohne Reihe in dieser Zeit
 *   schreiben kann; ohne `erwartet` wird auch hier nicht verglichen.
 * @param {string|null} [opts.bereichsWurzel] 4T-002878: Bereichs-Wurzel des
 *   Fensters, für den Schutz der Definition (`urteileDefinition`).
 * @param {boolean} [opts.keinBereichsDokument] 4T-002954: Die Datei ist kein
 *   Dokument eines Bereichs, sondern liegt im Profil der Anwendung (das
 *   Verzeichnis der ungespeicherten Entwürfe); der Schutz der Definition wird
 *   nicht gefragt. Ohne Bereich fände er keinen Index und wiese jeden Entwurf
 *   mit dem Kopf einer Tabelle ab. Die Wache der Schreibwege lässt die Option
 *   nur im Verzeichnis der Entwürfe zu.
 * @param {boolean} [opts.stelltSichWiederHer] 4T-003456: Die Datei gehört allein
 *   der Anwendung, und ihr Inhalt lässt sich nach einem Schaden neu bilden (das
 *   Verzeichnis der Entwürfe, der Vorgangs-Zähler einer Datenbank). Sie wird auch
 *   dann ersetzt, wenn ihre Bytes kein UTF-8 sind, etwa nach einem Stromausfall;
 *   sonst bliebe die Funktion dahinter dauerhaft gesperrt. Die Wache der
 *   Schreibwege hält die Nutzer dieser Option fest.
 * @returns {Promise<object>} `{ ok: true, versuche }` oder ein Ausgang mit
 *   `ok: false` (Kopf-Kommentar).
 */
async function ersetzeVerglichen(ziel, inhalt, opts = {}) {
  pruefePfad(ziel, 'ersetzeVerglichen');
  pruefeInhalt(inhalt, 'ersetzeVerglichen');
  pruefeErwartet(opts.erwartet, 'ersetzeVerglichen');
  pruefeWurzel(opts.bereichsWurzel, 'ersetzeVerglichen');
  if (opts.vorDemSchreiben !== undefined && typeof opts.vorDemSchreiben !== 'function') {
    throw new TypeError('ersetzeVerglichen: vorDemSchreiben ist kein Rückruf');
  }
  pruefeSchalter(opts, 'keinBereichsDokument');
  pruefeSchalter(opts, 'stelltSichWiederHer');
  const sperre = await nimmSperrenGeordnet(await verlangePlaetze('ersetzeVerglichen', [ziel]));
  if (!sperre.ok) return sperre;
  try {
    // Einmal gegriffen, damit Lesen und Prüfen derselben Einhängung folgen.
    const pruefung = opts.keinBereichsDokument ? null : definitionsPruefung;
    const stand = await standVon(ziel, opts.erwartet, opts.stelltSichWiederHer);
    if (!stand.ok) return stand;
    const abweisung = await urteileDefinition(
      pruefung,
      ziel,
      inhalt,
      stand.text,
      opts.bereichsWurzel,
    );
    if (abweisung) return abweisung;
    if (opts.vorDemSchreiben) {
      const vorher = await opts.vorDemSchreiben();
      if (vorher && vorher.ok === false) return vorher;
      const nochmals = await standVon(ziel, opts.erwartet, opts.stelltSichWiederHer);
      if (!nochmals.ok) return nochmals;
    }
    // Ohne `expected`: Verglichen ist eben, ein zweites Lesen kostete auf einer
    // Freigabe einen weiteren Rundlauf und brächte nichts hinzu.
    return await atomicWrite.ersetzeDatei(ziel, inhalt, { markSelfWriting: opts.markSelfWriting });
  } finally {
    sperre.freigeben();
  }
}

/**
 * Ersetzt die Teile eines geteilten Dokuments: Erst werden alle Teile
 * verglichen, dann alle geprüft, dann geschrieben und zuletzt die als
 * «entfernen» markierten gelöscht. Weicht ein Teil ab oder weist die Prüfung
 * ihn ab, wird nichts geschrieben und nichts gelöscht. Das Schreiben selbst
 * geschieht Teil für Teil: Scheitert es an einem Teil, stehen die Teile davor
 * schon da, und der Ausgang trägt `stufe: 'schreiben'` samt `pfad` des
 * gescheiterten Teils; der Aufrufer bestimmt daraus, was geschrieben ist
 * (Zweitblick zum Epic 3E-000451, Hinweise 4 und 5).
 *
 * @param {Array<{pfad: string, inhalt?: string|Buffer, erwartet?: string, entfernen?: boolean}>} teile
 * @param {object} [opts]
 * @param {Function} [opts.markSelfWriting] wie bei `ersetzeDatei`.
 * @param {string|null} [opts.bereichsWurzel] wie bei `ersetzeVerglichen`.
 * @returns {Promise<object>} `{ ok: true }` oder ein Ausgang mit `ok: false`;
 *   betrifft er einen Teil, nennt das Feld `pfad` ihn.
 */
async function ersetzeTeileVerglichen(teile, opts = {}) {
  if (!Array.isArray(teile) || teile.length === 0) {
    throw new TypeError('ersetzeTeileVerglichen: keine Teile genannt');
  }
  pruefeWurzel(opts.bereichsWurzel, 'ersetzeTeileVerglichen');
  const gesehen = new Set();
  for (const teil of teile) {
    pruefePfad(teil && teil.pfad, 'ersetzeTeileVerglichen');
    if (teil.entfernen !== true) pruefeInhalt(teil.inhalt, 'ersetzeTeileVerglichen');
    pruefeErwartet(teil.erwartet, 'ersetzeTeileVerglichen');
    const merk = pathCompareKey(path.resolve(teil.pfad));
    if (gesehen.has(merk)) throw new TypeError(`ersetzeTeileVerglichen: ${teil.pfad} doppelt`);
    gesehen.add(merk);
  }
  const plaetze = await verlangePlaetze(
    'ersetzeTeileVerglichen',
    teile.map((t) => t.pfad),
  );
  const sperre = await nimmSperrenGeordnet(plaetze);
  if (!sperre.ok) return sperre;
  try {
    const pruefung = definitionsPruefung;
    const vorgefunden = new Map();
    for (const teil of teile) {
      const stand = await standVon(teil.pfad, teil.erwartet);
      if (!stand.ok) return { ...stand, pfad: teil.pfad };
      vorgefunden.set(teil, stand.text);
    }
    // Geprüft werden die zu schreibenden Teile; ein Teil, der nur entfernt
    // wird, hat keinen neuen Text, gegen den der Schutz vergleichen könnte
    // (Lesart von Plan-Punkt 3, festgehalten in 4T-002906, Kapitel «Lösung»).
    const schreiben = teile.filter((t) => t.entfernen !== true);
    for (const teil of schreiben) {
      const abweisung = await urteileDefinition(
        pruefung,
        teil.pfad,
        teil.inhalt,
        vorgefunden.get(teil),
        opts.bereichsWurzel,
      );
      if (abweisung) return { ...abweisung, pfad: teil.pfad };
    }
    for (const teil of schreiben) {
      const ergebnis = await atomicWrite.ersetzeDatei(teil.pfad, teil.inhalt, {
        markSelfWriting: opts.markSelfWriting,
      });
      if (!ergebnis.ok) return { ...ergebnis, pfad: teil.pfad, stufe: 'schreiben' };
    }
    for (const teil of teile.filter((t) => t.entfernen === true)) {
      try {
        await fs.promises.unlink(teil.pfad);
      } catch (err) {
        // Schon fort ist der gewünschte Stand; jeder andere Fehler geht an den Weg.
        if (!err || err.code !== 'ENOENT') {
          return {
            ok: false,
            code: err && err.code,
            error: String(err && err.message),
            pfad: teil.pfad,
            stufe: 'entfernen',
          };
        }
      }
    }
    return { ok: true };
  } finally {
    sperre.freigeben();
  }
}

/**
 * Erneuter Versuch der mechanischen Wege: neu lesen, neu planen, erneut
 * schreiben, solange ein Zusammenstoß gemeldet wird. Jeder andere Ausgang ist
 * endgültig, auch eine Abweisung des Definitions-Schutzes und «belegt».
 *
 * @param {object} schritte
 * @param {() => any} schritte.lesen Liest den frischen Stand.
 * @param {(stand: any) => any} schritte.planen Plant am Stand; liefert es ein
 *   Objekt mit `ok: false`, ist die Änderung nicht anwendbar, und das Objekt
 *   ist das Ergebnis.
 * @param {(plan: any, stand: any) => any} schritte.schreiben Schreibt, in der
 *   Regel über `ersetzeVerglichen`.
 * @param {number} [schritte.versuche=3]
 * @returns {Promise<object>} Ergebnis von `schreiben` oder `planen`, nach dem
 *   letzten Zusammenstoß `{ ok: false, reason: 'collision' }`.
 */
async function mitErneutemVersuch({ lesen, planen, schreiben, versuche = 3 }) {
  for (const [name, fn] of [
    ['lesen', lesen],
    ['planen', planen],
    ['schreiben', schreiben],
  ]) {
    if (typeof fn !== 'function')
      throw new TypeError(`mitErneutemVersuch: ${name} ist kein Rückruf`);
  }
  if (!Number.isInteger(versuche) || versuche < 1) {
    throw new TypeError('mitErneutemVersuch: versuche ist keine positive ganze Zahl');
  }
  for (let versuch = 1; versuch <= versuche; versuch += 1) {
    const stand = await lesen();
    const plan = await planen(stand);
    if (plan && plan.ok === false) return plan;
    const ergebnis = await schreiben(plan, stand);
    if (!ergebnis || ergebnis.ok !== false || ergebnis.reason !== 'conflict') return ergebnis;
  }
  return { ok: false, reason: 'collision' };
}

/**
 * Hängt den Definitions-Schutz ein; `null` hängt ihn aus.
 *
 * Die Frage hat die Form der Prüfung `pruefeDefinitionsSchutz`
 * (src/main/database/definitions-schutz.js), damit die Verdrahtung genau dieses
 * Schutz-Objekt einhängt und kein zweites entsteht.
 *
 * @param {((frage: {pfad: string, alterText: string|null, neuerText: string})
 *   => {abgewiesen: boolean}|Promise<{abgewiesen: boolean}>)|null} pruefung
 * @returns {void}
 */
function setzeDefinitionsPruefung(pruefung) {
  if (pruefung !== null && typeof pruefung !== 'function') {
    throw new TypeError('setzeDefinitionsPruefung: weder Rückruf noch null');
  }
  definitionsPruefung = pruefung;
}

/**
 * Vorab-Urteil des eingehängten Definitions-Schutzes, ohne Platz und ohne
 * Schreiben. Es nimmt selbst keinen Platz und darf deshalb außerhalb der Reihe
 * (Speichern, Speichern unter) wie in einem gehaltenen Platz laufen (Planung
 * des Ersetzens im Bereich).
 *
 * Zug 3E-000406, Nachzug auf 1.164.0: Ein Weg, der den Anwender zu einer
 * geänderten Tabellen-Definition fragt, fragt vor dem Eintritt in die Reihe
 * (Abschnitt «Kein Dialog in der Reihe» oben). Weist der Schutz die Änderung ab, soll er gar
 * nicht erst fragen (Akzeptanzkriterium 5 der Story zur Rückfrage); dazu dient
 * dieses Urteil derselben Einhängung. Es ersetzt das Urteil beim Schreiben
 * nicht: Maßgeblich bleibt die Prüfung in `ersetzeVerglichen` gegen den Stand,
 * der in der Reihe vorgefunden wird.
 *
 * @param {{pfad: string, alterText: string|null, neuerText: string,
 *   bereichsWurzel?: string|null}} frage
 * @returns {Promise<null|{ok: false, reason: 'definitionAbgewiesen', urteil: object}>}
 */
async function urteileDefinitionVorab({ pfad, alterText = null, neuerText, bereichsWurzel } = {}) {
  pruefePfad(pfad, 'urteileDefinitionVorab');
  pruefeInhalt(neuerText, 'urteileDefinitionVorab');
  pruefeWurzel(bereichsWurzel, 'urteileDefinitionVorab');
  return urteileDefinition(definitionsPruefung, pfad, neuerText, alterText, bereichsWurzel);
}

/**
 * Setzt die Fassung der kurzen Schreib-Sperre; `null` setzt die leere Fassung.
 *
 * @param {{nimmSperren: (pfade: string[], opts: {wartezeitMs: number})
 *   => Promise<{ok: true, freigeben: () => void}|{ok: false, reason: 'busy'}>}|null} fassung
 * @returns {void}
 */
function setzeSperrFassung(fassung) {
  if (fassung === null) {
    sperrFassung = LEERE_FASSUNG;
    return;
  }
  if (!fassung || typeof fassung.nimmSperren !== 'function') {
    throw new TypeError('setzeSperrFassung: Fassung ohne nimmSperren');
  }
  sperrFassung = fassung;
}

// Nur für Prüfungen: Zahl der Schlüssel mit offener Kette, Zahl der Vorgänge,
// die einen Platz halten oder auf ihn warten, und Rücksetzen des
// Modul-Zustands zwischen zwei Fällen.
function _tafelGroesse() {
  return tafel.size;
}

function _vorgaengeAm(schluessel) {
  const eintrag = tafel.get(schluessel);
  return eintrag ? eintrag.offen : 0;
}

function _ruecksetzenFuerPruefungen() {
  ordnerAufloesungen.clear();
  eingaenge.clear();
  tafel.clear();
  sperrFassung = LEERE_FASSUNG;
  definitionsPruefung = null;
}

module.exports = {
  SPERR_WARTEZEIT_MS,
  STANDARD_SPERR_FASSUNG,
  MELDUNGS_SCHLUESSEL,
  schluesselFuer,
  inDerReihe,
  imPlatz,
  mitBegleitdatei,
  ersetzeVerglichen,
  ersetzeTeileVerglichen,
  nimmSperrenImPlatz,
  mitErneutemVersuch,
  setzeDefinitionsPruefung,
  urteileDefinitionVorab,
  setzeSperrFassung,
  _tafelGroesse,
  _vorgaengeAm,
  _ruecksetzenFuerPruefungen,
};
