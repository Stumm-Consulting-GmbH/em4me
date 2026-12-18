// 4T-002774 (Epic 3E-000269): Herkunft `origin: package` an einem Feld-Eintrag
// der Definition zeilenweise setzen oder entfernen, ausgelagert aus
// `paket-aktualisieren.js` (Zeilen-Budget). Verhalten unverändert aus 4T-002773.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { DB_TABLE_KEY } = require('../../shared/database/behaelter.js');
const { DB_ORIGIN_KEY, DB_ORIGIN_PACKAGE } = require('../../shared/database/table-definition.js');
const { eintragsAngaben } = require('./schema-typ-wechsel-plan.js');
const { PLAN_CODES, feldListe } = require('./schema-auftrag-plan.js');
const { stabil } = require('./definitions-schutz.js');
const { gleich } = require('./paket-aktualisieren-felder.js');

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

/**
 * Setzt oder entfernt die Herkunft `origin: package` an einem Feld-Eintrag der
 * Definition, zeilenweise wie «Pflicht-Angabe setzen», mit Gegenprobe: genau
 * der erwartete Behälter, alle übrigen Angaben und der Körper unverändert.
 *
 * @param {string} text Text der Tabellen-Datei.
 * @param {string} feldName Name des Feldes.
 * @param {boolean} setzen Setzen (true) oder entfernen (false).
 * @returns {{ok: true, text: string}|{ok: false, code: string, feld: string}}
 */
function herkunftImText(text, feldName, setzen) {
  const quelle = String(text);
  const fehler = abgewiesen(PLAN_CODES.definitionNichtZeilenweise, { feld: feldName });
  const fm = extractFrontmatter(quelle);
  const roh = fm.data && fm.data[DB_TABLE_KEY];
  if (!istObjekt(roh) || !Array.isArray(roh.fields)) return fehler;
  const j = roh.fields.findIndex((e) => istObjekt(e) && gleich(e.name, feldName));
  const zeilen = quelle.split('\n');
  const liste = feldListe(zeilen);
  if (j < 0 || liste === null || !liste.eintraege[j]) return fehler;
  const gelesen = eintragsAngaben(zeilen, liste.eintraege[j]);
  if (gelesen === null || gelesen.angaben.length === 0) return fehler;
  const vorhanden = gelesen.angaben.find((a) => a.name === DB_ORIGIN_KEY);
  const neu = zeilen.slice();
  if (setzen) {
    if (vorhanden) return fehler;
    const letzte = gelesen.angaben[gelesen.angaben.length - 1];
    const wagen = quelle.includes('\r\n') ? '\r' : '';
    const zeile = `${' '.repeat(gelesen.tiefe)}${DB_ORIGIN_KEY}: ${DB_ORIGIN_PACKAGE}${wagen}`;
    neu.splice(letzte.bis, 0, zeile);
  } else {
    // Steht die Herkunft auf der Strich-Zeile, trifft der zeilenweise Weg sie nicht sicher.
    if (!vorhanden || vorhanden.kopf) return fehler;
    neu.splice(vorhanden.von, vorhanden.bis - vorhanden.von);
  }
  const ergebnis = neu.join('\n');

  const erwartet = {
    ...roh,
    fields: roh.fields.map((e, k) => {
      if (k !== j) return e;
      const { [DB_ORIGIN_KEY]: _alt, ...ohne } = e;
      return setzen ? { ...ohne, [DB_ORIGIN_KEY]: DB_ORIGIN_PACKAGE } : ohne;
    }),
  };
  const nachher = extractFrontmatter(ergebnis);
  if (nachher.parseError || !nachher.data) return fehler;
  const { [DB_TABLE_KEY]: neuerBehaelter, ...rest } = nachher.data;
  const { [DB_TABLE_KEY]: _vorher, ...restVorher } = fm.data;
  if (
    stabil(neuerBehaelter) !== stabil(erwartet) ||
    stabil(rest) !== stabil(restVorher) ||
    nachher.body !== fm.body
  )
    return fehler;
  return { ok: true, text: ergebnis };
}

module.exports = { herkunftImText };
