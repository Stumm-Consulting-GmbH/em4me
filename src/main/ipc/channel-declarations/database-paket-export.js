// 4T-002958 (Epic 3E-000269): Erklärungen der Kanäle, die die Kanal-Gruppe
// `src/main/ipc/database-paket-export.js` anmeldet.
// Form einer Erklärung, Herkunft der Einträge und die Prüfung beim
// Zusammensetzen stehen im Einstieg `src/main/ipc/channel-declarations.js`.
//
// `database:paketWahl` nimmt keine Angabe; Parameter werden nicht gelesen.
// `database:exportPaket` nimmt relative Pfade der Wahl, die der Hauptprozess
// gegen die Wahl-Liste aus dem Bereichs-Index prüft (G1, Beleg: Prüffall «kein
// Pfad außerhalb der Liste» in test/unit/paket-ausgeben-kanal.test.js); das
// Ziel der Paket-Datei entsteht danach im Speichern-Dialog des Hauptprozesses.
'use strict';

const NO_PATH_CHANNELS = ['database:paketWahl'];

const NOT_YET_DECLARED = [
  // G1
  ['database:exportPaket', 'G1'],
];

module.exports = { GROUPS: ['database-paket-export'], NO_PATH_CHANNELS, NOT_YET_DECLARED };
