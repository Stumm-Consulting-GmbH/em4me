// 4T-002533 (Epic 3E-000267, Schritt 4; Entscheidung des Product Owners vom
// 2026-11-04): Die Konsistenz-Prüfung der Feld-Namen in Abfragen — ein Befund je
// Stelle, an der eine Abfrage über Datensätze ein Feld nennt, das ihre Tabelle
// nicht führt.
//
// **Warum es den Befund gibt.** Ein unbekannter Name liefert in der Auswertung
// den Wert «fehlend», ohne Meldung (`query-record-fields.js`). Ein Tippfehler
// oder ein umbenanntes Feld lässt eine Spalte, eine Bedingung oder eine
// Sortierung damit still leer laufen. Die Masken melden dasselbe Fehlerbild
// schon (`maskeFeldUnbekannt`, `maskePfadUnbekannt`); hier kommen die Abfragen
// hinzu.
//
// **Wo gesucht wird.** In jedem Markdown-Dokument der Sicht, frisch gelesen: in
// Abfrage-Dateien, Listen-Masken und Abfrage-Blöcken gewöhnlicher Dokumente
// gleichermaßen, weil alle drei dieselbe Abfrage-Sprache tragen. Welche Stellen
// einer Abfrage Feld-Namen sind, entscheidet der Parser selbst
// (`feldBezuegeDerAbfrage` in `feld-stellen.js`, dieselbe Lesung wie der
// Verwendungsnachweis auf Feld-Ebene); ein Wort, das der Parser anders liest,
// eine Zeichenkette als Wert und freier Text nennen nie ein Feld.
//
// **Was als bekannt gilt**, entscheidet dieselbe Regel wie die Auswertung: Ein
// Name, den die Tabelle wörtlich führt, ohne Rücksicht auf die Schreibung; die
// eigenen Angaben `record.id` und `record.table`; sonst der längste Anfang aus
// ganzen Segmenten, der ein Feld nennt, und über ein Verweis-Feld weiter mit dem
// Rest in der Ziel-Tabelle (E6.2). Ein Pfad über ein Feld, das kein
// Verweis-Feld ist, ergibt dort «fehlend» und ist deshalb ein Befund.
// `this.<Name>` und `file.<Name>` meinen nie ein Feld der Tabelle und bleiben
// ungeprüft.
//
// **Ausnahme: die Sicht einer Kartei-Tabelle.** In einer Abfrage-Datei, die eine
// Kartei-Tabelle unter `views` nennt, meint `this.<Name>` die gezeigte
// Karteikarte (`karteikarte-sichten.js`). Dort folgt der Befund derselben
// Bestimmung eines Feld-Bezugs wie der Verwendungsnachweis auf Feld-Ebene
// (Entscheidung des Product Owners vom 2026-11-04, O12 des Epics 3E-000267;
// Ausführungs-Entscheidung der Sitzung im entschiedenen Rahmen): `this.<Name>`
// wird gegen die Definition dieser Tabelle geprüft, auf jeder Ebene der Abfrage,
// und ein unbekannter Name wird gemeldet, weil die Sicht sonst nach einem
// Umbenennen still leer bliebe. Die Auswertung liest den Namen hinter `this.`
// als ganzen Eigenschafts-Namen der Karteikarte, ohne Verweis-Pfad; `this.file.`
// und ein doppeltes `this.` bleiben ungeprüft. Abfragen der Datei-Ebene über den
// Ordner einer Kartei-Tabelle bleiben ohne Befund, weil ihre Tabelle sich nicht
// bestimmen lässt.
//
// **Nur, was sich beurteilen lässt.** Gemeldet wird allein, wenn der Name in
// keiner Tabelle der Abfrage bekannt ist. Abfragen außerhalb der Datensatz-Ebene,
// Abfragen mit einer Tabelle, die es nicht gibt, ein Verweis-Feld ohne
// auflösbare Ziel-Tabelle und eine Tabelle mit unlesbarer Definition bleiben
// ohne Befund, weil ihr Fehler ein anderer ist und anderswo gemeldet wird. Eine
// Hülle (`ancestors`, `descendants`) liefert Datensätze auch aus anderen
// Tabellen; mit ihr gilt jede Tabelle der Sicht als Tabelle der Abfrage, und
// das Verweis-Feld der Hülle selbst bleibt ungeprüft.
//
// Electron-frei; die Prüfung schreibt nichts.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const {
  ROLLEN,
  abfrageBloecke,
  feldBezuegeDerAbfrage,
  selbstBezug,
  zeileUndSpalte,
} = require('../../shared/database/feld-stellen.js');
const { istKarteiForm } = require('../../shared/database/table-definition.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { markierteDateien, trifftMaskenAngabe } = require('./table-catalog.js');
const { checkRecordsQuery } = require('../index/query-records.js');
const { VERWEIS_TYP, kopfDateien, bestandFuer } = require('./record-regel-hilfen.js');
const { findeZielTabelle } = require('./datensatz-liste.js');
const { KONSISTENZ_BEFUNDE, befund } = require('./konsistenz-befunde.js');

// Die Sprache des Abfrage-Blocks; ein Dokument ohne sie wird nicht zerlegt.
const ABFRAGE_SPRACHE = 'perspective-query';
const MD_RE = /\.md$/i;
// Die eigenen Angaben eines Datensatzes und die Namensräume, die nie ein Feld
// der Tabelle meinen (`query-record-fields.js`, `perspective-query-eval.js`).
const EIGENE = new Set(['record.id', 'record.table']);
const NAMENSRAEUME = ['this.', 'file.'];
// Das Urteil über einen Namen in einer Tabelle.
const BEKANNT = 'bekannt';
const UNBEKANNT = 'unbekannt';
const OFFEN = 'offen';

// Alle Markdown-Dateien der Sicht, nach Pfad sortiert; die markierten auch dann,
// wenn die Sicht keine Datei-Liste trägt.
function dokumente(sicht) {
  const pfade = new Map();
  const aufnehmen = (p) => {
    if (typeof p === 'string' && MD_RE.test(p)) pfade.set(pathCompareKey(p), p);
  };
  if (sicht.files instanceof Map) for (const p of sicht.files.keys()) aufnehmen(p);
  for (const p of (sicht.dbKindsPerFile || new Map()).keys()) aufnehmen(p);
  return [...pfade.values()].sort();
}

function feldZu(felder, klein) {
  return felder.find((f) => f && typeof f.name === 'string' && f.name.toLowerCase() === klein);
}

// Die Felder einer Tabelle aus dem Lauf, oder null bei unlesbarer Definition.
async function felderDer(k, kopf) {
  const ziel = await bestandFuer(k.lauf, kopf);
  if (!ziel || !ziel.ok || !Array.isArray(ziel.definition.fields)) return null;
  return ziel.definition.fields;
}

// Das Urteil über einen Namen aus der Sicht einer Tabelle, nach der Pfad-Regel
// der Auswertung. Jeder Schritt verbraucht mindestens ein Segment.
async function urteil(k, name, kopf) {
  const klein = name.toLowerCase();
  if (EIGENE.has(klein)) return BEKANNT;
  const felder = await felderDer(k, kopf);
  if (felder === null) return OFFEN;
  if (feldZu(felder, klein)) return BEKANNT;
  for (
    let schnitt = klein.lastIndexOf('.');
    schnitt > 0;
    schnitt = klein.lastIndexOf('.', schnitt - 1)
  ) {
    const kopfFeld = feldZu(felder, klein.slice(0, schnitt));
    if (!kopfFeld) continue;
    if (kopfFeld.type !== VERWEIS_TYP) return UNBEKANNT;
    const ziel = kopfFeld.options ? k.tabelle(kopfFeld.options.table) : null;
    return ziel === null ? OFFEN : urteil(k, name.slice(schnitt + 1), ziel);
  }
  return UNBEKANNT;
}

// Unbekannt ist ein Name erst, wenn keine Tabelle der Abfrage ihn kennt und
// keine sich der Beurteilung entzieht.
async function istUnbekannt(k, name, kontexte) {
  const klein = name.toLowerCase();
  if (NAMENSRAEUME.some((r) => klein.startsWith(r))) return false;
  for (const kopf of kontexte) if ((await urteil(k, name, kopf)) !== UNBEKANNT) return false;
  return true;
}

// O12: Ist `this.<Name>` in einer Sicht der Kartei-Tabellen `koepfe` unbekannt?
// Erst, wenn keine dieser Tabellen den Namen führt und keine sich der
// Beurteilung entzieht.
async function selbstUnbekannt(k, name, koepfe) {
  const klein = name.toLowerCase();
  if (NAMENSRAEUME.some((r) => klein.startsWith(r))) return false;
  for (const kopf of koepfe) {
    const felder = await felderDer(k, kopf);
    if (felder === null || feldZu(felder, klein)) return false;
  }
  return true;
}

// Je Abfrage-Datei die Kartei-Tabellen, die sie unter `views` nennen, zugeordnet
// wie im Katalog (`ordneSichtenZu`, erste passende Datei nach Pfad).
async function sichtenDerKarteien(k) {
  const karte = new Map();
  const abfragen = markierteDateien(k.sicht).abfragen;
  for (const kopf of kopfDateien(k.sicht)) {
    const ziel = await bestandFuer(k.lauf, kopf);
    if (!ziel || !ziel.ok || !istKarteiForm(ziel.definition)) continue;
    for (const angabe of ziel.definition.views || []) {
      const treffer = abfragen.find((p) => trifftMaskenAngabe(p, angabe));
      if (!treffer) continue;
      const schluessel = pathCompareKey(treffer);
      if (!karte.has(schluessel)) karte.set(schluessel, []);
      karte.get(schluessel).push(kopf);
    }
  }
  return karte;
}

// Die Tabellen einer Abfrage der Datensatz-Ebene, oder null, wenn sie sich nicht
// beurteilen lässt.
function kontexteDer(k, ast) {
  if (ast.scope !== 'records') return null;
  const geprueft = checkRecordsQuery(ast);
  if (geprueft.error) return null;
  if (geprueft.tables.positiveHulls.length > 0) return kopfDateien(k.sicht);
  const kontexte = [...geprueft.tables.positive].map((a) => k.tabelle(a));
  return kontexte.length > 0 && !kontexte.includes(null) ? kontexte : null;
}

// Die Befunde eines Dokuments; die Zeile zählt ab dem Anfang der Datei, je Zeile
// und Name ein Befund.
async function befundeDesDokuments(k, pfad) {
  let text;
  try {
    text = String(await k.fsp.readFile(pfad, 'utf8'));
  } catch {
    return [];
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (!text.includes(ABFRAGE_SPRACHE)) return [];
  const fm = extractFrontmatter(text);
  const vorKoerper = text.slice(0, text.length - fm.body.length).split('\n').length - 1;
  const befunde = [];
  const gemeldet = new Set();
  const melde = (block, b) => {
    const zeile = vorKoerper + block.zeile + zeileUndSpalte(block.text, b.pos).zeile - 1;
    const schluessel = `${zeile}\n${b.name.toLowerCase()}`;
    if (gemeldet.has(schluessel)) return;
    gemeldet.add(schluessel);
    befunde.push(
      befund(KONSISTENZ_BEFUNDE.abfrageFeldUnbekannt, { datei: pfad, zeile, feld: b.name }),
    );
  };
  const karteien = k.sichten.get(pathCompareKey(pfad)) || [];
  for (const block of abfrageBloecke(fm.body)) {
    const gelesen = feldBezuegeDerAbfrage(block.text);
    if (!gelesen) continue;
    for (const b of karteien.length > 0 ? gelesen.bezuege : []) {
      const s = b.rolle === ROLLEN.ausdruck ? selbstBezug(b.name) : null;
      if (s && (await selbstUnbekannt(k, s.name, karteien))) melde(block, b);
    }
    const kontexte = kontexteDer(k, gelesen.ast);
    if (kontexte === null) continue;
    for (const b of gelesen.bezuege) {
      if (b.rolle === ROLLEN.huelle || !(await istUnbekannt(k, b.name, kontexte))) continue;
      melde(block, b);
    }
  }
  return befunde;
}

/**
 * Die Befunde der unbekannten Feld-Namen in den Abfragen der Sicht.
 *
 * @param {object} p Parameter.
 * @param {object} p.lauf Der Lauf der Prüfung (`neuerLauf`), dessen Bestände
 *   die Definitionen liefern.
 * @param {object} p.fsp Dateizugriff (`readFile`).
 * @param {string} p.wurzel Wurzel des Bereichs.
 * @param {object} p.sicht Die bereite Tabellen-Sicht des Bereichs-Index.
 * @returns {Promise<Array<object>>} Befunde `abfrageFeldUnbekannt` mit `datei`,
 *   `zeile` (ab 1, ab dem Anfang der Datei) und `feld` (so geschrieben, wie er
 *   dasteht), nach Datei und Zeile.
 */
async function abfrageFeldBefunde({ lauf, fsp, wurzel, sicht }) {
  const k = {
    lauf,
    fsp,
    sicht,
    tabelle: (angabe) =>
      typeof angabe === 'string' ? findeZielTabelle({ wurzel, sicht, tabelle: angabe }) : null,
  };
  k.sichten = await sichtenDerKarteien(k);
  const befunde = [];
  for (const pfad of dokumente(sicht)) befunde.push(...(await befundeDesDokuments(k, pfad)));
  return befunde;
}

/**
 * 4T-002537 (Nacharbeit vom 2026-11-05): Dieselbe Pfad-Regel für die Ausdrücke
 * von `value` und `when` einer Masken-Datei (`konsistenz-pruefung-dateien.js`).
 *
 * @param {object} p Lauf, Wurzel und Sicht wie bei `abfrageFeldBefunde`.
 * @returns {(name: string, kopf: string) => Promise<boolean>} Ob die Tabelle
 *   `kopf` den Namen nach der Pfad-Regel der Auswertung nicht kennt; ein Name,
 *   der sich nicht beurteilen lässt, gilt als bekannt.
 */
function feldUnbekanntPruefer({ lauf, wurzel, sicht }) {
  const k = {
    lauf,
    sicht,
    tabelle: (angabe) =>
      typeof angabe === 'string' ? findeZielTabelle({ wurzel, sicht, tabelle: angabe }) : null,
  };
  return (name, kopf) => istUnbekannt(k, name, [kopf]);
}

module.exports = { abfrageFeldBefunde, feldUnbekanntPruefer };
