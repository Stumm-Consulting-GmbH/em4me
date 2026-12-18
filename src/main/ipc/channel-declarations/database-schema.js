// 4T-002957 (Zug 3E-000406): Erklärungen der Kanäle, die die Kanal-Gruppe
// `src/main/ipc/database-schema.js` anmeldet.
// Form einer Erklärung, Herkunft der Einträge und die Prüfung beim
// Zusammensetzen stehen im Einstieg `src/main/ipc/channel-declarations.js`.
//
// Alle sechs Kanäle nehmen eine Tabellen-Angabe, die der Hauptprozess als Name,
// absoluten oder relativen Pfad auflöst, aber nur gegen die Tabellen des
// Bereichs-Index. Diese Art kann die Form einer Erklärung nicht ausdrücken;
// die Kanäle stehen deshalb wie die ausgelieferten Datenbank-Kanäle in der
// Übergangs-Liste (Antwort 2 der Steuerung an SC-028 C vom 2026-11-27). Beleg
// der Einstufung G1: test/unit/db-kanaele-tabellen-angabe-grenze.test.js.
'use strict';

const NOT_YET_DECLARED = [
  // G1
  ['database:definitionsBelege', 'G1'],
  ['database:verwendungFeld', 'G1'],
  ['database:schemaVorschau', 'G1'],
  ['database:schemaAusfuehren', 'G1'],
  ['database:ablageFormVorschau', 'G1'],
  ['database:ablageFormWechseln', 'G1'],
];

module.exports = { GROUPS: ['database-schema'], NOT_YET_DECLARED };
