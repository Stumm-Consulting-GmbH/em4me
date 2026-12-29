// Die Lagen eines Schema-Auftrags und die Frage, welche Änderung die Werte in
// jeder Datei der Tabelle versetzt. Aus `schema-auftrag.js` herausgezogen mit
// 4T-003494 (Bündel 3E-000508), das die Codes unverändert weiter herausgibt.
const { SCHEMA_ARTEN } = require('./schema-auftrag-plan.js');

// Sprachneutrale Codes des Ablaufs; die der Planung stehen in `schema-auftrag-plan.js`.
const SCHEMA_CODES = Object.freeze({
  erweiterungAus: 'schemaErweiterungAus',
  form: 'schemaAuftragUngueltig',
  tabelleUnbekannt: 'schemaTabelleUnbekannt',
  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117):
  // eine Datei, die nur dem Namen nach zur Tabelle gehört, mit `datei`.
  teilPasstNicht: 'schemaTeilPasstNicht',
  // 4T-003494: Einer geteilten Tabelle fehlt eine Datei, die mitgeändert werden müsste.
  teilFehlt: 'schemaTeilFehlt',
  nichtErlaubt: 'schemaNichtErlaubt',
  rechteNichtBestimmbar: 'schemaRechteNichtBestimmbar',
  ungespeichert: 'schemaDateiUngespeichert',
  // Ohne «sperr» im Code: Der Schlüssel des Textes trägt den Code, und Schlüssel
  // mit «sperr» gehören allein der Familie des Sperr-Ordners (Wächter in
  // `db-sperr-ordnername.test.js`).
  datensatzGesperrt: 'schemaDatensatzBelegt',
  gesperrt: 'schemaDefinitionBelegt',
  haengt: 'schemaAuftragHaengt',
  vorgangFehlt: 'schemaVorgangNichtGezogen',
  // 4T-002535: Ohne bereite Sicht des Bereichs kein Nachweis und kein Umbenennen.
  nachweisFehlt: 'schemaNachweisNichtBereit',
  unerwartet: 'schemaUnerwartet',
});

// 4T-003494: Diese Änderungen versetzen die Werte in jeder Datei der Tabelle.
// Fehlt eine Datei, bliebe sie beim alten Aufbau, und nach dem Zurücklegen
// stünden ihre Werte im falschen Feld. Umbenennen, Typ-Wechsel und
// Pflicht-Angabe ändern allein die Definition und bleiben möglich.
const BEWEGT_SPALTEN = new Set([
  SCHEMA_ARTEN.hinzufuegen,
  SCHEMA_ARTEN.verschieben,
  SCHEMA_ARTEN.loeschen,
]);

module.exports = { SCHEMA_CODES, BEWEGT_SPALTEN };
