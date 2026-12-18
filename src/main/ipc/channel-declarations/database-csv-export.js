// 4T-002957 (Zug 3E-000406): Erklärungen der Kanäle, die die Kanal-Gruppe
// `src/main/ipc/database-csv-export.js` anmeldet.
// Form einer Erklärung, Herkunft der Einträge und die Prüfung beim
// Zusammensetzen stehen im Einstieg `src/main/ipc/channel-declarations.js`.
//
// `database:exportCsv` nimmt eine Tabellen-Angabe über den Bereichs-Index (G1,
// Beleg: test/unit/db-kanaele-tabellen-angabe-grenze.test.js); das Ziel der
// Datei entsteht danach im Speichern-Dialog des Hauptprozesses.
'use strict';

const NO_PATH_CHANNELS = ['database:csvVorgabe'];

const NOT_YET_DECLARED = [
  // G1
  ['database:exportCsv', 'G1'],
];

module.exports = { GROUPS: ['database-csv-export'], NO_PATH_CHANNELS, NOT_YET_DECLARED };
