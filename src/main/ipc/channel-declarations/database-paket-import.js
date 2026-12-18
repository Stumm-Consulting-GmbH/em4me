// 4T-002958 (Epic 3E-000269): Erklärungen der Kanäle, die die Kanal-Gruppe
// `src/main/ipc/database-paket-import.js` anmeldet.
// Form einer Erklärung, Herkunft der Einträge und die Prüfung beim
// Zusammensetzen stehen im Einstieg `src/main/ipc/channel-declarations.js`.
//
// Kein Kanal nimmt einen Pfad. `database:paketImportOpen` liest keine
// Parameter; die Paket-Datei wählt der Öffnen-Dialog des Hauptprozesses.
// Anwenden und Schließen nehmen nur die Kennung des Vorgangs und die
// Signatur, Rückweg, Fortsetzen und Verwerfen nur eine Marke (eine positive
// ganze Zahl); Bereich und Datei stehen im Vorgang des Hauptprozesses.
'use strict';

const NO_PATH_CHANNELS = [
  'database:paketImportOpen',
  'database:paketImportApply',
  'database:paketImportClose',
  'database:paketImportRueckweg',
  'database:paketImportFortsetzen',
  'database:paketImportVerwerfen',
];

module.exports = { GROUPS: ['database-paket-import'], NO_PATH_CHANNELS };
