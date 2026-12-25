// 4T-002949 (Story 4S-001088, AK7): Die eine Frage, ob ein Befehl im Programm
// eine NEUE Datei mit Tabellen-Definition oder einen neuen Steckbrief anlegen
// darf. Gefragt vom Kopieren im Bereich, vom Ablegen einer Datei im Editor, von
// «Neue Datei aus Vorlage…» und vom Journal-Eintrag aus einer Vorlage.
//
// **Dieselbe Regel wie das erste Speichern einer Definition.** Eine neue Datei
// hat keinen alten Text; der Schutz der Definition (`definitions-schutz.js`)
// vergleicht deshalb gegen «keine Definition» und verlangt «Definition ändern»
// an der neuen Tabelle, beim Steckbrief an allen Tabellen. Die Frage hier ist
// kein zweiter Schutz, sondern derselbe, mit dem leeren alten Text und dem
// Ergebnis in der Form, die die Kanäle bei einer Abweisung schon kennen:
// `{ ok: false, error: 'databaseDefine', meldung }` wie beim Entfernen,
// Verschieben und Umbenennen (`eingriffs-schutz.js`), damit das Fenster sie mit
// `grundDerDatenbank` auflöst, ohne einen neuen Fall zu kennen.
//
// **Die Workflow-Schritte fragen den Schutz selbst** (`neueDefinitionHalt` in
// `workflow-file-steps.js`, 4T-003054), weil ihr Ergebnis die Form eines
// Workflow-Fehlschlags hat und ihre Sätze im Fragment «workflows» liegen.
//
// **Erkennung am Text.** Ob die neue Datei eine Definition trägt, sagt allein
// der Schutz an ihrem Dateikopf; hier wird nur ausgeschlossen, was gar kein
// Dokument ist (keine Markdown-Endung, kein Text). Ohne geltende Rolle, ohne
// Definition und bei ausgeschalteter Erweiterung «Datenbank» lässt der Schutz
// die Datei durch.
//
// **Datensatz in einer Kartei-Tabelle** (Befund des Zweitblicks vom
// 2026-12-22, Lösungsansatz Schritt 4): Trägt eine abgelegte Datei die Kennung
// `db-record` und liegt ihr Ordner in einer Kartei-Tabelle, entstünde dort ein
// Datensatz ohne Prüfung. Dann gilt die Regel der Workflow-Schritte
// (`hineinlegenHalt` in `workflow-file-steps.js`): Die Datei entsteht nicht.
// Den Ordner erkennt die Weiche des Bereichs-Panels (`karteiTabelleIn`), mit
// demselben Maßstab wie Panel und Schreib-Schnittstelle.
//
// **Anstoß des Einlesens** (4T-003401 (Nachtrag Fehler-Release 2)): Die Rechte
// liest der Schutz aus dem Index der Wurzel. War der Ordner nie eingelesen
// (Grund `unavailable`) oder wird er gerade eingelesen (`indexing`), weist er
// ab. Bis hierher half «noch einmal versuchen» bei einem nie eingelesenen
// Ordner nicht, weil «Neue Datei aus Vorlage…» und das Ablegen als Anlage das
// Einlesen nicht anstießen. Wer `indexAnstossen` mitgibt, lässt es in genau
// diesen zwei Fällen anstoßen und fragt den Schutz danach erneut, bis seine
// Auskunft da ist oder die Frist abläuft. Bleibt sie aus, gilt die letzte
// Abweisung; der Schutz selbst bleibt unverändert streng. Eine Datei ohne
// Definition stößt nichts an, weil der Schutz sie gar nicht erst abweist.
//
// Eigener Zustand: keiner.
'use strict';

const path = require('node:path');
const { abweisungsText } = require('../../shared/database/abweisungs-text');
const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { DB_RECORD_KEY } = require('../../shared/database/behaelter.js');
const { tabellenName } = require('./table-catalog.js');

// Die Fehler-Angabe einer Abweisung, wie beim Eingriffs-Schutz.
const NEUE_DEFINITION_FEHLER = 'databaseDefine';
const MD_RE = /\.(md|markdown|mdown|mkd)$/i;

// 4T-003401 (Nachtrag Fehler-Release 2): Frist und Takt des Wartens auf den
// Index. Beide wie bei der Auskunft des Öffnens beim Umbenennen
// (`INDEX_FRIST_MS` und der Takt der Abfrage in `documents/link-update.js`,
// 4T-003231): dort die bestehende Wartezeit des Projekts auf einen Index im
// Aufbau, aus einem Befehl des Anwenders heraus. Drei Sekunden reichen für
// einen gewöhnlichen Ordner und halten den Befehl nie länger auf; ein Ordner,
// dessen Einlesen länger dauert, bleibt bei der Abweisung mit dem Rat, es
// gleich noch einmal zu versuchen, und dann ist das Einlesen angestoßen.
const INDEX_FRIST_MS = 3000;
const INDEX_TAKT_MS = 25;
// Die Gründe, aus denen ein Warten auf den Index hilft.
const WARTE_GRUENDE = new Set(['unavailable', 'indexing']);

function wartetAufIndex(urteil) {
  return (
    !!urteil &&
    urteil.abgewiesen === true &&
    urteil.code === 'defineRechteNichtBestimmbar' &&
    WARTE_GRUENDE.has(urteil.grund)
  );
}

/**
 * Urteil über eine neue Datei mit dem Schutz der Definition.
 *
 * @param {object} p Parameter.
 * @param {Function|null|undefined} p.schutz Schutz aus `erzeugeDefinitionsSchutz`;
 *   fehlt er, wird nichts geprüft.
 * @param {string} p.pfad Absoluter Pfad der neuen Datei.
 * @param {string|Buffer|null} p.text Inhalt der neuen Datei.
 * @param {string|null} [p.bereichsWurzel] Wurzel, an der die Sicht die Rechte liest.
 * @param {(key: string) => string} p.t Übersetzung in der Sprache des Fensters.
 * @param {() => void} [p.indexAnstossen] 4T-003401 (Nachtrag Fehler-Release 2):
 *   stößt das Einlesen der Wurzel an, an der der Schutz fragt; fehlt es, wird
 *   nicht gewartet.
 * @returns {Promise<null|{ok: false, error: string, meldung: string, urteil: object}>}
 *   null, wenn die Datei entstehen darf.
 */
async function pruefeNeueDefinition({
  schutz,
  pfad,
  text,
  bereichsWurzel = null,
  t,
  indexAnstossen,
}) {
  if (typeof schutz !== 'function') return null;
  if (typeof pfad !== 'string' || !MD_RE.test(pfad)) return null;
  const neuerText = Buffer.isBuffer(text) ? text.toString('utf8') : text;
  if (typeof neuerText !== 'string') return null;
  const auftrag = { pfad, bereichsWurzel, alterText: null, neuerText };
  let urteil = await schutz(auftrag);
  // 4T-003401 (Nachtrag Fehler-Release 2): Fehlt nur der Index, wird das
  // Einlesen einmal angestoßen und der Schutz im Takt erneut gefragt, bis er
  // anders urteilt oder die Frist abläuft.
  if (wartetAufIndex(urteil) && typeof indexAnstossen === 'function') {
    indexAnstossen();
    const ende = Date.now() + INDEX_FRIST_MS;
    while (wartetAufIndex(urteil) && Date.now() < ende) {
      await new Promise((weiter) => setTimeout(weiter, INDEX_TAKT_MS));
      urteil = await schutz(auftrag);
    }
  }
  if (!urteil || !urteil.abgewiesen) return null;
  return {
    ok: false,
    error: NEUE_DEFINITION_FEHLER,
    meldung: abweisungsText(urteil, t, { praefix: 'database.neu' }),
    urteil,
  };
}

// BOM als Escape-Form wie in `definitions-schutz.js`.
const BOM_RE = new RegExp('^' + String.fromCharCode(0xfeff));

/**
 * Trägt der Dateikopf eines Texts die Kennung `db-record`? Dieselbe Lesart
 * wie die Erkennung der Weiche: BOM weg, Dateikopf ohne Lesefehler.
 *
 * @param {string} text Inhalt einer Datei.
 * @returns {boolean}
 */
function traegtDatensatzKennung(text) {
  if (typeof text !== 'string' || text === '') return false;
  const kopf = extractFrontmatter(text.replace(BOM_RE, ''));
  return !kopf.parseError && !!kopf.data && kopf.data[DB_RECORD_KEY] !== undefined;
}

/**
 * Urteil über eine neue Datei mit Kennung `db-record` im Ordner einer
 * Kartei-Tabelle.
 *
 * @param {object} p Parameter.
 * @param {{karteiTabelleIn: Function}|null|undefined} p.karteiWeichen Weiche des
 *   Bereichs-Panels; fehlt sie, wird nichts geprüft.
 * @param {string} p.pfad Absoluter Pfad der neuen Datei.
 * @param {string|Buffer|null} p.text Inhalt der neuen Datei.
 * @param {(key: string) => string} p.t Übersetzung in der Sprache des Fensters.
 * @returns {Promise<null|{ok: false, error: string, meldung: string}>} null,
 *   wenn die Datei entstehen darf.
 */
async function pruefeKarteiAblage({ karteiWeichen, pfad, text, t }) {
  if (!karteiWeichen || typeof karteiWeichen.karteiTabelleIn !== 'function') return null;
  if (typeof pfad !== 'string' || !MD_RE.test(pfad)) return null;
  const inhalt = Buffer.isBuffer(text) ? text.toString('utf8') : text;
  if (!traegtDatensatzKennung(inhalt)) return null;
  const tabelle = await karteiWeichen.karteiTabelleIn(path.dirname(path.resolve(pfad)));
  if (!tabelle) return null;
  return {
    ok: false,
    error: NEUE_DEFINITION_FEHLER,
    meldung: String(t('database.neu.datensatzInKartei')).replace('{tabelle}', () =>
      tabellenName(tabelle),
    ),
  };
}

module.exports = {
  pruefeNeueDefinition,
  pruefeKarteiAblage,
  traegtDatensatzKennung,
  NEUE_DEFINITION_FEHLER,
};
