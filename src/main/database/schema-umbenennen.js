// 4T-002535 (Epic 3E-000267, F5 A, O11, O12, O13): Das Nachziehen fremder
// Dateien beim Umbenennen eines Feldes, als Ergänzung des Plans eines
// Schema-Auftrags.
//
// **Die Stellen liefert der Nachweis je Feld** (`verwendungDesFeldes`), frisch
// gelesen: Masken-Platzhalter, Abfrage-Dateien, Listen-Masken, Abfrage-Blöcke in
// gewöhnlichen Dokumenten (O11) und `this.<Name>` in Sichten der Kartei-Tabelle
// (O12). Umgeschrieben wird allein an diesen Stellen, von hinten nach vorn je
// Datei (`schreibeStellenUm`), im selben Auftrag wie die Definition; eine Datei,
// die der Plan schon schreibt (Tabellen-Datei, Karteikarte), bekommt die Stellen
// auf ihren geplanten Text. Eine Stelle mit `umschreiben: false` (O13, Abfrage
// der Datei-Ebene über den Kartei-Ordner) bleibt unberührt und steht in der
// Vorschau als mögliche Fundstelle; ebenso nennt die Vorschau jede Datei, die
// der Nachweis nicht lesen konnte. Seit 4T-002552 gehören die Befehls-Zeilen der
// Workflow-Dateien dazu (Paare der Datensatz-Befehle, `{{record:…}}`, `{{db:…}}`).
//
// **Ein Name in einem Ausdruck** muss für die Abfrage-Sprache ein Feld-Name
// sein; sonst würde das Umschreiben die Abfrage zerbrechen, und es wird
// abgewiesen. Der Platzhalter `{{field:…}}` und das Feld hinter `BY` in
// `{{list:…}}` nehmen jeden Namen. In einer Workflow-Datei muss der Name
// stattdessen je Form der Stelle wieder lesbar sein (`workflowNameLesbar`), und
// nach dem Umschreiben liest der Zeilen-Leser jede geänderte Zeile als denselben
// Befehl mit denselben Bausteinen bis auf den neuen Namen (`workflowGegenprobe`).
//
// Gelesen und geschrieben wird im Ablauf (`schema-auftrag.js`) unter der Klammer;
// hier entstehen allein die neuen Texte. Der gelesene Stand jeder fremden Datei
// reist mit, damit die Klammer eine Fremd-Änderung vor der Marke erkennt.
'use strict';

const path = require('node:path');

const { pathCompareKey } = require('../../shared/platform.js');
const { verwendungDesFeldes } = require('./verwendung-feld.js');
const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { maskenPlatzhalter } = require('../../shared/database/feld-stellen.js');
const { UMBENENNEN_CODES, nameLesbar, schreibeStellenUm } = require('./schema-umbenennen-plan.js');
const { workflowGegenprobe, workflowNameLesbar } = require('./verwendung-feld-workflows.js');

const NACHZIEHEN_CODES = Object.freeze({
  nachweisFehlt: 'schemaNachweisNichtBereit',
  // Nacharbeit aus dem Sicherheits-Review vom 2026-11-07.
  platzhalter: 'schemaPlatzhalterNichtUmschreibbar',
  // 4T-002552: der neue Name ist in einer Befehls-Zeile nicht lesbar, oder die
  // Gegenprobe der umgeschriebenen Workflow-Datei schlägt fehl.
  workflow: 'schemaWorkflowNichtUmschreibbar',
});

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

// Nacharbeit aus dem Sicherheits-Review vom 2026-11-07: die Gegenprobe der
// umgeschriebenen Maske. Gelesen über `maskenPlatzhalter`, muss sie dieselben
// Platzhalter in derselben Folge tragen; ein Feld-Name darf sich allein vom alten
// zum neuen ändern, ein Ausdruck behält die Zahl seiner Feld-Bezüge.
function platzhalterGleich(vorher, nachher, alt, neu) {
  const a = maskenPlatzhalter(extractFrontmatter(vorher).body);
  const b = maskenPlatzhalter(extractFrontmatter(nachher).body);
  if (a.length !== b.length) return false;
  const klein = String(alt).toLowerCase();
  const name = (x, y) => y === x || (x.toLowerCase() === klein && y === neu);
  return a.every((p, i) => {
    const q = b[i];
    if (p.platzhalter !== q.platzhalter) return false;
    if (p.platzhalter === 'field') return name(p.name, q.name);
    if (p.platzhalter === 'list')
      return (
        p.datei === q.datei &&
        (p.by === null ? q.by === null : !!q.by && name(p.by.name, q.by.name))
      );
    return p.bezuege.length === q.bezuege.length;
  });
}

// Verlangt die Stelle einen Namen, den die Abfrage-Sprache als Feld liest?
// Eine Stelle einer Workflow-Datei hat ihre eigene Lese-Regel (4T-002552).
function verlangtLesbar(stelle) {
  if (stelle.art === 'workflow') return false;
  return !(stelle.art === 'maske' && ['field', 'list'].includes(stelle.platzhalter));
}

function ohneBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

// Die Stelle für die Vorschau: Pfad relativ zur Wurzel, dazu die Zeile, in der sie steht.
function fuerVorschau(stelle, wurzel, texte) {
  const text = texte.get(pathCompareKey(stelle.pfad));
  const zeile =
    typeof stelle.zeile === 'number' && typeof text === 'string'
      ? (ohneBom(text).split('\n')[stelle.zeile - 1] || '').trim()
      : null;
  return {
    datei: path.relative(wurzel, stelle.pfad),
    art: stelle.art,
    zeile: typeof stelle.zeile === 'number' ? stelle.zeile : null,
    text: zeile,
    angabe: stelle.angabe || null,
    feld: stelle.feld || null,
    platzhalter: stelle.platzhalter || null,
  };
}

/**
 * Ergänzt den Plan eines Umbenennens um die Stellen fremder Dateien.
 *
 * @param {object} p
 * @param {object} p.fsp Dateizugriff (`readFile`).
 * @param {string} p.wurzel Wurzel des Bereichs.
 * @param {object} p.sicht Die bereite Tabellen-Sicht des Bereichs.
 * @param {string} p.kopf Pfad der Tabellen-Datei.
 * @param {string} p.alt Der bisherige Feld-Name.
 * @param {string} p.neu Der neue Feld-Name.
 * @param {{dateien: Array<object>}} p.plan Der Plan; seine Liste `dateien` wird ergänzt.
 * @returns {Promise<{ok: true, fundstellen: Array<object>, moeglich: Array<object>,
 *   unlesbar: Array<string>}|{ok: false, code: string}>}
 */
async function planeNachziehen({ fsp, wurzel, sicht, kopf, alt, neu, plan }) {
  const nachweis = await verwendungDesFeldes({ fsp, wurzel, sicht, tabelle: kopf, feld: alt });
  if (!nachweis || nachweis.status !== 'ready')
    return abgewiesen(NACHZIEHEN_CODES.nachweisFehlt, { grund: nachweis && nachweis.code });
  const inDatei = nachweis.fundstellen.filter((s) => typeof s.zeile === 'number');
  const umschreiben = inDatei.filter((s) => s.umschreiben !== false);
  if (umschreiben.some(verlangtLesbar) && !nameLesbar(neu))
    return abgewiesen(UMBENENNEN_CODES.nameNichtLesbar, { feld: neu });
  const unlesbar = umschreiben.find(
    (s) => s.art === 'workflow' && !workflowNameLesbar(neu, s.form),
  );
  if (unlesbar)
    return abgewiesen(NACHZIEHEN_CODES.workflow, { feld: neu, dateien: [unlesbar.pfad] });

  const texte = new Map();
  for (const s of inDatei) {
    const k = pathCompareKey(s.pfad);
    if (!texte.has(k)) texte.set(k, String(await fsp.readFile(s.pfad, 'utf8')));
  }
  const jeDatei = new Map();
  for (const s of umschreiben) {
    const k = pathCompareKey(s.pfad);
    if (!jeDatei.has(k)) jeDatei.set(k, { pfad: s.pfad, stellen: [] });
    jeDatei.get(k).stellen.push(s);
  }
  for (const [k, { pfad, stellen }] of jeDatei) {
    const geplant = plan.dateien.find((dt) => pathCompareKey(dt.pfad) === k);
    const basis = geplant ? geplant.neu : texte.get(k);
    const um = schreibeStellenUm(basis, stellen, neu);
    if (!um.ok) return { ...um, dateien: [pfad] };
    if (stellen.some((s) => s.art === 'maske') && !platzhalterGleich(basis, um.text, alt, neu))
      return abgewiesen(NACHZIEHEN_CODES.platzhalter, { dateien: [pfad] });
    const wfZeilen = stellen.filter((s) => s.art === 'workflow').map((s) => s.zeile);
    if (wfZeilen.length > 0 && !workflowGegenprobe(basis, um.text, alt, neu, wfZeilen))
      return abgewiesen(NACHZIEHEN_CODES.workflow, { feld: neu, dateien: [pfad] });
    if (geplant) geplant.neu = um.text;
    else plan.dateien.push({ pfad, gelesen: texte.get(k), neu: um.text, rolle: 'fundstelle' });
  }
  return {
    ok: true,
    fundstellen: nachweis.fundstellen
      .filter((s) => s.umschreiben !== false)
      .map((s) => fuerVorschau(s, wurzel, texte)),
    moeglich: nachweis.fundstellen
      .filter((s) => s.umschreiben === false)
      .map((s) => fuerVorschau(s, wurzel, texte)),
    unlesbar: (nachweis.unlesbar || []).map((p) => path.relative(wurzel, p)),
  };
}

// 4T-002537: `fuerVorschau` teilt das Löschen für seine Vorschau.
module.exports = { NACHZIEHEN_CODES, planeNachziehen, fuerVorschau };
