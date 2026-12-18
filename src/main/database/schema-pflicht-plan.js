// 4T-002538 (Epic 3E-000267, F1 A, F9 A, S10): Die Text-Arbeit des Handgriffs
// «Pflicht-Angabe setzen», als reine Funktionen ohne Dateizugriff.
//
// **Allein die Definition** (E22.8): Geschrieben wird die Angabe `required: true`
// am Eintrag des Feldes in der Tabellen-Datei. Kein Datensatz, kein Folge-Segment
// und keine Karteikarte wird angefasst; die Datensätze, die dadurch regelwidrig
// werden, fallen unter den Lese-Fall und werden beim nächsten Schreiben über einen
// Datenbank-Weg zur Nachpflege angehalten. Ihre Zahl ergänzt der Ablauf aus der
// gemeinsamen Zählung (`schema-regel-wirkung.js`).
//
// **Nur Setzen, nicht Aufheben.** Ein Feld, das schon Pflicht-Angabe ist, wird
// abgewiesen; das Aufheben gehört nicht zu diesem Handgriff. Ein Wahrheitswert
// wird ebenfalls abgewiesen, weil dort die leere Zelle der Wert «nein» ist und eine
// Pflicht-Angabe keine Wirkung hätte (dieselbe Regel wie beim Lesen und Prüfen).
//
// **Zeilenweise mit Gegenprobe** wie beim Typ-Wechsel (`schema-typ-wechsel-plan.js`):
// Eine vorhandene, aber unwirksame Angabe `required` (etwa `false`) wird in ihrer
// Zeile ersetzt, sonst entsteht eine neue Zeile hinter der Typ-Angabe oder, ohne
// sie, hinter der ersten Angabe des Eintrags. Der Parser muss aus dem neuen Text
// genau den erwarteten Behälter, alle übrigen Angaben und den Körper unverändert
// lesen; sonst wird nicht geraten, sondern abgewiesen.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const {
  parseTableDefinition,
  istKarteiForm,
} = require('../../shared/database/table-definition.js');
const { DB_TABLE_KEY } = require('../../shared/database/behaelter.js');
const { definitionsEintraege } = require('./definitions-beleg.js');
const { stabil } = require('./definitions-schutz.js');
const { SCHEMA_ARTEN, PLAN_CODES, feldListe } = require('./schema-auftrag-plan.js');
const { eintragsAngaben } = require('./schema-typ-wechsel-plan.js');

const PFLICHT = 'required';
const WAHRHEITSWERT = 'boolean';

// Sprachneutrale Codes; ohne «sperr» und «lock», weil der Sprach-Schlüssel den
// Code trägt (Wächter in `db-sperr-ordnername.test.js`).
const PFLICHT_CODES = Object.freeze({
  schonPflicht: 'schemaPflichtSchonGesetzt',
  wahrheitswert: 'schemaPflichtWahrheitswert',
});

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

function istText(wert) {
  return typeof wert === 'string' && wert.trim() !== '';
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function klein(wert) {
  return String(wert).trim().toLowerCase();
}

function ohneWagen(zeile) {
  return zeile.endsWith('\r') ? zeile.slice(0, -1) : zeile;
}

/**
 * Prüft den Handgriff gegen die gelesenen Felder der Definition.
 *
 * @param {Array<{name: string, type?: string, required?: boolean}>} fields
 * @param {{name: string}} schritt
 * @returns {{ok: true, feld: string}|{ok: false, code: string, feld?: string}}
 */
function pruefePflicht(fields, schritt) {
  const s = istObjekt(schritt) ? schritt : {};
  const i = istText(s.name) ? fields.findIndex((f) => f.name.toLowerCase() === klein(s.name)) : -1;
  if (i < 0) return abgewiesen(PLAN_CODES.feldUnbekannt, { feld: s.name || null });
  const feld = fields[i];
  if (feld.required === true) return abgewiesen(PFLICHT_CODES.schonPflicht, { feld: feld.name });
  if (feld.type === WAHRHEITSWERT)
    return abgewiesen(PFLICHT_CODES.wahrheitswert, { feld: feld.name });
  return { ok: true, feld: feld.name };
}

const PFLICHT_ZEILE = /^(\s*(?:-\s+)?required\s*:\s*)([^#]*?)(\s*(?:#.*)?)$/;

// Die neuen Zeilen des Eintrags, oder null für eine Form, die der zeilenweise Weg
// nicht sicher trifft.
function setzeInZeilen(zeilen, eintrag, wagen) {
  const gelesen = eintragsAngaben(zeilen, eintrag);
  if (gelesen === null || gelesen.angaben.length === 0) return null;
  const { tiefe: t, angaben } = gelesen;
  const neu = zeilen.slice();
  const vorhanden = angaben.find((a) => a.name === PFLICHT);
  if (vorhanden) {
    const m = PFLICHT_ZEILE.exec(ohneWagen(zeilen[vorhanden.von]));
    if (!m || vorhanden.bis - vorhanden.von > 1) return null;
    neu[vorhanden.von] = `${m[1]}true${m[3]}${wagen}`;
    return neu;
  }
  const nach = angaben.find((a) => a.name === 'type') || angaben[0];
  neu.splice(nach.bis, 0, `${' '.repeat(t)}${PFLICHT}: true${wagen}`);
  return neu;
}

/**
 * Setzt die Pflicht-Angabe eines Feldes in der Definition einer Tabellen-Datei.
 *
 * @param {string} text Text der Tabellen-Datei.
 * @param {string} feldName Name des Feldes, wie `pruefePflicht` ihn liefert.
 * @returns {{ok: true, text: string, definition: object}|{ok: false, code: string}}
 */
function setzePflichtImText(text, feldName) {
  const quelle = String(text);
  const fm = extractFrontmatter(quelle);
  const roh = fm.data && fm.data[DB_TABLE_KEY];
  if (!istObjekt(roh) || !Array.isArray(roh.fields))
    return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const name = klein(feldName);
  const j = roh.fields.findIndex((e) => istObjekt(e) && istText(e.name) && klein(e.name) === name);
  const zeilen = quelle.split('\n');
  const liste = feldListe(zeilen);
  if (j < 0 || liste === null || !liste.eintraege[j])
    return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const wagen = quelle.includes('\r\n') ? '\r' : '';
  const neu = setzeInZeilen(zeilen, liste.eintraege[j], wagen);
  if (neu === null) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const ergebnis = neu.join('\n');

  // Die Gegenprobe: genau der erwartete Behälter, alle übrigen Angaben und der
  // Körper unverändert, und der Parser liest das Feld als Pflicht-Angabe.
  const erwarteterBehaelter = {
    ...roh,
    fields: roh.fields.map((e, n) => (n === j ? { ...e, [PFLICHT]: true } : e)),
  };
  const gelesen = extractFrontmatter(ergebnis);
  if (gelesen.parseError || !gelesen.data) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const { [DB_TABLE_KEY]: neuerBehaelter, ...rest } = gelesen.data;
  const { [DB_TABLE_KEY]: _alt, ...restVorher } = fm.data;
  const definition = parseTableDefinition(gelesen.data);
  const feld = definition.fields.find((f) => f.name.toLowerCase() === name);
  if (
    stabil(neuerBehaelter) !== stabil(erwarteterBehaelter) ||
    stabil(rest) !== stabil(restVorher) ||
    gelesen.body !== fm.body ||
    !feld ||
    feld.required !== true
  )
    return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  return { ok: true, text: ergebnis, definition };
}

/**
 * Plant «Pflicht-Angabe setzen» über den Bestand einer Tabelle. Geschrieben wird
 * allein die Tabellen-Datei; die Zahl der dadurch regelwidrigen Datensätze ergänzt
 * der Ablauf aus der gemeinsamen Zählung.
 *
 * @param {{bestand: object, schritt: object}} p
 * @returns {object} Der Plan in der Gestalt von `planeSchemaAenderung`, dazu
 *   `pflicht` mit dem Feld.
 */
function planePflicht({ bestand, schritt }) {
  const g = pruefePflicht(bestand.fields, schritt);
  if (!g.ok) return g;
  const kopf = bestand.dateien[0];
  const def = setzePflichtImText(kopf.text, g.feld);
  if (!def.ok) return def;
  const kartei = istKarteiForm(bestand.definition);
  const datensaetze = kartei
    ? bestand.dateien.filter((d) => d.karteikarte === true).length
    : bestand.dateien.reduce((n, d) => n + d.records.size, 0);
  return {
    ok: true,
    dateien: [{ pfad: kopf.pfad, gelesen: kopf.text, neu: def.text, rolle: 'kopf' }],
    definition: def.definition,
    eintraege: definitionsEintraege(kopf.text, def.text),
    datensaetze,
    geschriebeneDatensaetze: 0,
    vorgaben: 0,
    vorgabeAngebot: false,
    kartei,
    beschreibung: { art: SCHEMA_ARTEN.pflicht, angaben: { feld: g.feld } },
    pflicht: { feld: g.feld },
  };
}

module.exports = { PFLICHT_CODES, pruefePflicht, setzePflichtImText, planePflicht };
