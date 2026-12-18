// 4T-002957 (Zug 3E-000406): Erklärungen der Kanäle, die die Kanal-Gruppe
// `src/main/ipc/database-csv-import.js` anmeldet.
// Form einer Erklärung, Herkunft der Einträge und die Prüfung beim
// Zusammensetzen stehen im Einstieg `src/main/ipc/channel-declarations.js`.
//
// Plan, Anwenden und Schließen nehmen nur die Kennung des Vorgangs, das
// Trennzeichen, die Angaben zur Zuordnung und die Signatur des Plans; Tabelle
// und Datei stehen im Vorgang des Hauptprozesses. `database:csvImportOpen`
// nimmt eine Tabellen-Angabe über den Bereichs-Index (G1, Beleg:
// test/unit/db-kanaele-tabellen-angabe-grenze.test.js); die CSV-Datei wählt
// der Öffnen-Dialog des Hauptprozesses. `database:csvImportSaveRejected`
// schreibt an ein Ziel aus dem Speichern-Dialog des Hauptprozesses (GD).
'use strict';

const NO_PATH_CHANNELS = [
  'database:csvImportPlan',
  'database:csvImportApply',
  'database:csvImportClose',
];

const NOT_YET_DECLARED = [
  // G1
  ['database:csvImportOpen', 'G1'],
  // GD
  ['database:csvImportSaveRejected', 'GD'],
];

module.exports = { GROUPS: ['database-csv-import'], NO_PATH_CHANNELS, NOT_YET_DECLARED };
