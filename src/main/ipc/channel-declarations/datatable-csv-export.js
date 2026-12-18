// 4T-002957 (Zug 3E-000406): Erklärungen der Kanäle, die die Kanal-Gruppe
// `src/main/ipc/datatable-csv-export.js` anmeldet.
// Form einer Erklärung, Herkunft der Einträge und die Prüfung beim
// Zusammensetzen stehen im Einstieg `src/main/ipc/channel-declarations.js`.
//
// `datatable:exportCsv` nimmt aus dem Fenster nur Zeilen, Typen, Trennzeichen,
// Schutz und einen Vorschlag für den Dateinamen; das Ziel entsteht im Speichern-Dialog des
// Hauptprozesses (GD).
'use strict';

const NO_PATH_CHANNELS = ['datatable:csvVorgabe'];

const NOT_YET_DECLARED = [
  // GD
  ['datatable:exportCsv', 'GD'],
];

module.exports = { GROUPS: ['datatable-csv-export'], NO_PATH_CHANNELS, NOT_YET_DECLARED };
