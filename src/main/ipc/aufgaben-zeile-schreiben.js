// 4T-002813 (Epic 3E-000444): Der Rumpf des Kanals `task:applyLineEdit`, das
// zeilen-genaue Rückschreiben einer Aufgaben-Zeile auf die Platte. Aufrufer
// sind die Aufgaben-Abfrage (Abhaken, Verschieben, Bearbeiten an einem Treffer
// ohne offenes Fenster) und der Befehl `complete-task` eines Workflows, der
// über denselben Weg im Fenster abhakt.
//
// **Zwei Wege, getrennt an der Zuordnungs-Zeile der genannten Datei.**
//   - Eine gewöhnliche Datei geht den bisherigen Weg unverändert: roh lesen,
//     zeilen-genau ersetzen, roh schreiben. Zeilenenden und Byte-Order-Zeichen
//     bleiben byte-genau erhalten.
//   - Eine Datei eines in Teile zerlegten Dokuments meint das ganze Dokument.
//     Der Weg löst auf die Kopf-Datei auf (`kopfPfadVon`), liest den
//     zusammengesetzten Stand samt Sperre bei fehlenden Teilen (`liesStand`),
//     rechnet die Zeile in diesen Stand um, ersetzt dort und schreibt die Teile
//     wie der Schreibweg der Text-Befehle (`schreibeDokumentTeile`). Bis
//     hierher las der Kanal allein die genannte Datei: Das Abhaken aus einem
//     Workflow kam mit dem Kopf-Pfad und der Zeile des ganzen Dokuments und
//     fand eine Aufgabe in einem späteren Teil nie; das Abhaken aus der
//     Abfrage traf den Folgeteil zwar, führte die Historie aber unter seinem
//     Pfad statt unter dem der Kopf-Datei.
//
// **Die Zeile.** Ein Treffer der Abfrage trägt den Pfad der Datei, in der der
// Index die Aufgabe fand, und die Zeile in ihr (Dateikopf mitgezählt). Mit dem
// Pfad der Kopf-Datei ist die Zeile bereits die des zusammengesetzten Stands,
// weil die Kopf-Datei unverändert an dessen Anfang steht. Mit dem Pfad eines
// Folgeteils wird umgerechnet (`zeileImGanzen`): Zeilen vor dem Beginn seines
// Rumpfs im zusammengesetzten Stand, aus den Teil-Grenzen des Lese-Wegs, plus
// die Zeile im Teil abzüglich seines Dateikopfs, der im zusammengesetzten
// Stand fehlt. Lässt sich nicht umrechnen, geht die Zeile als 0 weiter; dann
// sucht der Kern den Text eindeutig im ganzen Dokument und meldet sonst den
// Konflikt, statt eine geratene Zeile zu treffen.
//
// **Grenze.** Kopf-Datei und Teile liegen innerhalb der Wurzel, die der
// Aufrufer nennt (Bereichs-Wurzel, ohne Bereich der Ordner der Datei, wie beim
// Index der Abfrage). Geprüft wird mit den Bausteinen des Schreibwegs, vor dem
// Lesen, nach dem Lesen und vor dem Schreiben jedes Teils.
//
// **Ohne Schreib-Marke**, wie bisher: Die Begründung steht über dem Kanal in
// `index-views.js`.
//
// **Meldung an die Fenster der Kopf-Datei.** Beobachtet wird in einem Fenster
// allein die Kopf-Datei. Schreibt der Weg nur einen Folgeteil, meldet die
// Beobachtung deshalb nichts, und ein dort sauber geöffnetes Dokument bliebe
// auf dem alten Stand. Der Weg meldet die Änderung dann selbst unter dem Pfad
// der Kopf-Datei (`deps.meldeDateiAenderung`, Datei-Beobachtung), wie der
// Schreibweg der Text-Befehle seit 4T-002812. Wurde die Kopf-Datei
// geschrieben, meldet die Beobachtung selbst, und eine zweite Meldung bleibt
// aus.
//
// **Ein unverändert geöffnetes Fenster folgt sofort** (Zweitblick des Epics,
// Runde 1, Befund 1): Der Eintrag der Puffer-Overlay-Schicht übernimmt den
// geschriebenen Stand (`folgePlattenStand`), damit ein nachfolgender Leser,
// etwa der nächste Schritt eines Workflows, nicht bis zum Nachladen im Fenster
// den Stand vor dem Schreiben sieht.
//
// **Reihe, Vergleich und erneuter Versuch** (4T-002877, Epic 3E-000451). Der
// ganze Ablauf, Lesen, Berechnen, Auflösen der Historie, Schreiben und
// Begleitdatei, läuft im Platz der genannten Datei (`inDerReihe`); ein
// Folgeteil teilt den Platz seiner Kopf-Datei. Liegen Dateien eines geteilten
// Dokuments in einem weiteren Platz, läuft eine zweite Runde mit allen
// Plätzen, wie im Schreibweg der Text-Befehle. Geschrieben wird verglichen:
// die gewöhnliche Datei über `ersetzeVerglichen` gegen den roh gelesenen
// Stand, das geteilte Dokument über `schreibeDokumentTeile`, das jeden Teil
// vergleicht. Weicht der Stand ab, liest der Weg neu, rechnet die Zeile am
// frischen Stand neu und versucht es erneut (`mitErneutemVersuch`, drei
// Versuche). Findet er die Zeile dann nicht mehr, meldet er `missing` oder
// `ambiguous` wie bisher; erst ein dritter Zusammenstoß endet als
// `collision`. «Belegt» der kurzen Schreib-Sperre und die Abweisung des
// Definitions-Schutzes enden ohne weiteren Versuch. Diese drei Ausgänge tragen
// ihren Satz in der Sprache des Fensters im Feld `message` (`meldungFuer`).
//
// Eigener Zustand: keiner.
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { computeLineReplacement } = require('../documents/task-line-edit.js');
const {
  inDerReihe,
  mitBegleitdatei,
  ersetzeVerglichen,
  mitErneutemVersuch,
  MELDUNGS_SCHLUESSEL,
} = require('../documents/schreib-reihe');
const { KEIN_UTF8 } = require('../documents/text-bytes');
const { abweisungsText } = require('../database/definitions-schutz');
const { readPartLine } = require('../../shared/document-parts');
const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { folgePlattenStand } = require('../index/overlay.js');
const {
  fehlendePlaetze,
  kopfPfadVon,
  liesStand,
  schreibeDokumentTeile,
} = require('../workflows/workflow-platten-schreibweg.js');

// Byte-Order-Zeichen in Escape-Form (kein unsichtbares Zeichen im Quelltext).
const BOM_RE = new RegExp('^\\uFEFF');

function fehlerText(err) {
  return err && err.message ? err.message : String(err);
}

function umbrueche(text) {
  let n = 0;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n++;
  return n;
}

/**
 * Rechnet die Zeile einer genannten Datei in die Zeile des zusammengesetzten
 * Stands um (Kopf oben, Abschnitt «Die Zeile»).
 *
 * @param {object} stand Stand aus `liesStand` mit `headPath`, `teile`, `grenzen`, `text`.
 * @param {string} pfad genannte Datei.
 * @param {number} zeile Zeile in der genannten Datei, ab 1.
 * @returns {number} Zeile im zusammengesetzten Stand, 0 wenn nicht umrechenbar.
 */
function zeileImGanzen(stand, pfad, zeile) {
  if (pathCompareKey(pfad) === pathCompareKey(stand.headPath)) return zeile;
  const k = stand.teile.findIndex((t) => pathCompareKey(t.pfad) === pathCompareKey(pfad));
  const beginn = k >= 1 ? stand.grenzen[k - 1] : undefined;
  const n = zeile | 0;
  if (typeof beginn !== 'number' || n < 1) return 0;
  const inhalt = stand.teile[k].content;
  const kopfZeilen = umbrueche(inhalt.slice(0, extractFrontmatter(inhalt).endOffset));
  if (n <= kopfZeilen) return 0;
  return umbrueche(stand.text.slice(0, beginn)) + n - kopfZeilen;
}

/**
 * Der Satz eines Ausgangs der Schreib-Reihe in der Sprache des Fensters:
 * gemeinsamer Satz für «belegt», den wiederholten Zusammenstoß und eine Datei
 * ohne UTF-8, der Satz
 * des Speicherns mit Rolle und Tabelle für eine Abweisung des
 * Definitions-Schutzes (4T-002906, Kapitel «Verhalten bei einer Abweisung»), der
 * Grund mit dem Datei-Namen für eine nicht gelungene Sicherung (4T-003504).
 *
 * @param {object} ausgang Ergebnis mit `ok: false` und `reason`.
 * @param {(key: string) => string} t Übersetzung.
 * @returns {string|null} Satz, `null` für jeden anderen Ausgang.
 */
function meldungFuer(ausgang, t) {
  const reason = ausgang && ausgang.reason;
  // 4T-003456: dazu `keinUtf8`, eine Datei, die nicht in UTF-8 vorliegt.
  if (Object.hasOwn(MELDUNGS_SCHLUESSEL, String(reason))) return t(MELDUNGS_SCHLUESSEL[reason]);
  if (reason === 'definitionAbgewiesen') return abweisungsText(ausgang.urteil || {}, t);
  // 4T-003504: derselbe Satz wie im Lauf-Protokoll der Workflows.
  if (reason === 'sicherung') {
    const satz = t(`workflow.fehlschlag.backupFailed-${ausgang.grund}`);
    return satz.replace('{path}', () => ausgang.name);
  }
  return null;
}

/**
 * Baut den Rumpf des Kanals.
 *
 * @param {object} deps
 * @param {Function} deps.resolveHistoryFor Auflösung der Historisierungs-Schaltung.
 * @param {Function} deps.readPreviousTextFor Datei-Stand vor dem Überschreiben.
 * @param {Function} deps.recordMddOnSave Historien-Paket beim Speichern schreiben.
 * @param {(pfad: string) => number} [deps.meldeDateiAenderung] Meldung einer
 *   Änderung an die Fenster, die den Pfad beobachten (Abschnitt «Meldung an die
 *   Fenster der Kopf-Datei»).
 * @param {(win: object, key: string) => string} [deps.tForWindow] Übersetzung im
 *   Fenster-Kontext für das Feld `message`; fehlt sie, steht der Schlüssel.
 * @returns {{schreibeAufgabenZeile: Function}}
 */
function createAufgabenZeileSchreiben({
  resolveHistoryFor,
  readPreviousTextFor,
  recordMddOnSave,
  meldeDateiAenderung,
  tForWindow,
}) {
  // Liest die genannte Datei und, ist sie Teil eines geteilten Dokuments, den
  // zusammengesetzten Stand. Fehlschläge kommen als `error` mit dem Code des
  // Schreibwegs (`outsideArea`, `partsMissing`, `targetMissing`); das Fenster
  // zeigt dafür den Hinweis «nicht geschrieben», wie bei jedem anderen
  // Schreibfehler. Liegen Dateien des Dokuments außerhalb der gehaltenen
  // Plätze, liefert es `weitere`; dann ist nichts geschehen.
  async function lies(root, filePath, gehalten) {
    let raw;
    try {
      raw = await fs.readFile(filePath, 'utf8');
    } catch (err) {
      return { ok: false, error: fehlerText(err) };
    }
    if (!readPartLine(raw.replace(BOM_RE, '').replace(/\r\n/g, '\n'))) {
      return { art: 'roh', raw };
    }
    const aufgeloest = await kopfPfadVon(root, filePath, filePath);
    if (!aufgeloest.ok) return { ok: false, error: aufgeloest.code };
    const stand = await liesStand(root, { abs: aufgeloest.kopf });
    if (stand.code === KEIN_UTF8) return { ok: false, reason: KEIN_UTF8 };
    if (!stand.ok) return { ok: false, error: stand.code };
    const weitere = await fehlendePlaetze(stand, aufgeloest.kopf, gehalten);
    if (weitere.length > 0) return { ok: false, weitere };
    // Unter dem Pfad der Kopf-Datei, wie beim Speichern von Hand.
    return { art: 'geteilt', stand, kopf: stand.headPath || aufgeloest.kopf };
  }

  // Die Zeile am gelesenen Stand ersetzen; beim geteilten Dokument in der
  // Zeile des zusammengesetzten Stands (Kopf oben).
  function plane(gelesen, filePath, kern) {
    if (gelesen.ok === false) return gelesen;
    const result =
      gelesen.art === 'roh'
        ? computeLineReplacement(gelesen.raw, kern)
        : computeLineReplacement(gelesen.stand.text, {
            ...kern,
            line: zeileImGanzen(gelesen.stand, filePath, kern.line),
          });
    if (!result.ok) return { ok: false, reason: result.reason };
    return { neu: result.newContent, line: result.line };
  }

  // Die gewöhnliche Datei: Zeilenenden und Byte-Order-Zeichen bleiben
  // byte-genau erhalten (4T-000504); verglichen wird mit dem roh gelesenen Stand.
  async function schreibeRoh(owner, filePath, plan, raw, bereichsWurzel) {
    try {
      const recordHistory = (await resolveHistoryFor(owner, filePath, plan.neu)).effective;
      const previousText = recordHistory ? await readPreviousTextFor(filePath) : null;
      const ausgang = await ersetzeVerglichen(filePath, plan.neu, {
        erwartet: raw,
        bereichsWurzel,
      });
      if (!ausgang.ok) return ausgang;
      const newTextNorm = plan.neu.replace(BOM_RE, '').replace(/\r\n/g, '\n');
      if (recordHistory) await recordMddOnSave(owner, filePath, previousText, newTextNorm);
      folgePlattenStand(filePath, newTextNorm);
      return { ok: true, line: plan.line };
    } catch (err) {
      return { ok: false, error: fehlerText(err) };
    }
  }

  // Das geteilte Dokument (Kopf oben): Teile wie der Schreibweg der
  // Text-Befehle, jeder verglichen mit dem gelesenen Stand.
  async function schreibeGeteilt(owner, root, plan, gelesen, bereichsWurzel) {
    const { stand, kopf } = gelesen;
    try {
      const recordHistory = (await resolveHistoryFor(owner, kopf, plan.neu)).effective;
      const geschrieben = await schreibeDokumentTeile(
        { root, owner, bereichsWurzel },
        stand,
        kopf,
        plan.neu,
        recordHistory,
        { recordMddOnSave },
      );
      if (recordHistory) await recordMddOnSave(owner, kopf, stand.text, geschrieben.text);
      if (!geschrieben.kopfGeschrieben && typeof meldeDateiAenderung === 'function') {
        meldeDateiAenderung(kopf);
      }
      folgePlattenStand(kopf, geschrieben.text);
      return { ok: true, line: plan.line };
    } catch (err) {
      // Ein Ausgang des Bausteins (`conflict`, `busy`, `definitionAbgewiesen`)
      // geht an `mitErneutemVersuch` zurück; nur `conflict` löst einen
      // weiteren Versuch aus.
      if (err && err.baustein) return err.baustein;
      if (err && err.grenze) return { ok: false, error: 'outsideArea' };
      // 4T-003504: Der alte Stand ließ sich nicht sichern, geschrieben ist kein Teil.
      if (err && err.sicherung) {
        return { ok: false, reason: 'sicherung', grund: err.grund, name: path.basename(kopf) };
      }
      return { ok: false, error: fehlerText(err) };
    }
  }

  // Ein Durchlauf im gehaltenen Platz, mit erneutem Versuch.
  function durchlaufImPlatz(owner, root, filePath, kern, gehalten, bereichsWurzel) {
    return mitErneutemVersuch({
      lesen: () => lies(root, filePath, gehalten),
      planen: (gelesen) => plane(gelesen, filePath, kern),
      schreiben: (plan, gelesen) =>
        gelesen.art === 'roh'
          ? schreibeRoh(owner, filePath, plan, gelesen.raw, bereichsWurzel)
          : schreibeGeteilt(owner, root, plan, gelesen, bereichsWurzel),
    });
  }

  // Die Antwort an den Anzeige-Prozess, ohne innere Felder des Bausteins.
  function antwort(owner, ergebnis) {
    if (ergebnis.ok !== false) return ergebnis;
    const t = (k) => (typeof tForWindow === 'function' ? tForWindow(owner, k) : k);
    const message = meldungFuer(ergebnis, t);
    if (message !== null) return { ok: false, reason: ergebnis.reason, message };
    if (ergebnis.reason) return { ok: false, reason: ergebnis.reason };
    return { ok: false, error: ergebnis.error };
  }

  /**
   * Schreibt eine Aufgaben-Zeile zurück.
   *
   * @param {object} owner Fenster des Absenders (Historie, Sprache).
   * @param {string|null} root Wurzel der Grenze für ein geteiltes Dokument.
   * @param {object} params Kanal-Parameter `filePath`, `line`, `expectedText`,
   *   `newText`, `insert`.
   * @param {string|null} [bereichsWurzel] 4T-002878: Bereichs-Wurzel des
   *   Fensters, gegen die der Schutz der Definition prüft wie beim Speichern.
   * @returns {Promise<object>} `{ ok: true, line }` mit der Zeile im geschriebenen
   *   Stand, bei einem geteilten Dokument im zusammengesetzten; `{ ok: false,
   *   reason }` bei `missing` oder `ambiguous`; `{ ok: false, reason, message }`
   *   bei `busy`, `collision`, `keinUtf8`, `definitionAbgewiesen` und `sicherung`; sonst
   *   `{ ok: false, error }`.
   */
  async function schreibeAufgabenZeile(owner, root, params, bereichsWurzel = null) {
    const filePath = params && typeof params.filePath === 'string' ? params.filePath : '';
    if (!filePath) return { ok: false, error: 'no path' };
    const kern = {
      line: params.line,
      expectedText: params.expectedText,
      newText: params.newText,
      insert: params.insert,
    };
    // Mit dem Platz der Begleitdatei, in die die Historie schreibt
    // (`mitBegleitdatei`); für ein Markdown-Dokument ist es derselbe.
    const eigene = mitBegleitdatei(filePath);
    const erste = await inDerReihe(eigene, () =>
      durchlaufImPlatz(owner, root, filePath, kern, eigene, bereichsWurzel),
    );
    if (!erste.weitere) return antwort(owner, erste);
    const alle = [...eigene, ...erste.weitere];
    const zweite = await inDerReihe(alle, () =>
      durchlaufImPlatz(owner, root, filePath, kern, alle, bereichsWurzel),
    );
    if (!zweite.weitere) return antwort(owner, zweite);
    // Die Datei-Menge hat sich zwischen beiden Runden geändert.
    return antwort(owner, { ok: false, reason: 'collision' });
  }

  return { schreibeAufgabenZeile };
}

module.exports = { createAufgabenZeileSchreiben, zeileImGanzen, meldungFuer };
