// Die Datei-Arten des Speichern-Dialogs ('file:saveAs' in ipc/files.js).
// Aus files.js verlegt in 4T-003204 (Bündel 3E-000494), unverändert.
//
'use strict';

// 4T-001805 (Epic 3E-000292):
//
// Bis hierher war 'file:saveAs' auf Markdown festgelegt — Filter-Liste und
// Vorschlags-Endung standen im Handler. Die Ausgabe einer Canvas-Flaeche
// braucht eine andere Endung und einen eigenen Filter-Eintrag; ein ZWEITER
// Speicher-Weg daneben haette Bereichs-Grenze, Ueberschreib-Weg und
// Fehler-Antwort ein zweites Mal gebaut. Parametrisiert wird deshalb der
// vorhandene Kanal, und zwar ueber eine abgezaehlte Tafel: Der Anzeige-Prozess
// nennt eine Kennung, nicht eine Dialog-Beschreibung.
//
// 'historie' und 'zuletzt' gehoeren zur Art und nicht zum Aufrufer: Ein
// Austausch-Erzeugnis ist kein Dokument der Anwendung (Architektur-Entscheidung
// des Epics), bekommt deshalb keine Begleitdatei der Historie und steht nicht
// in «Zuletzt geoeffnet».
const DATEI_ARTEN = Object.freeze({
  markdown: Object.freeze({
    endung: 'md',
    endungen: Object.freeze(['md', 'markdown', 'mdown', 'mkd']),
    filterKey: 'dialog.filterMarkdown',
    historie: true,
    zuletzt: true,
  }),
  jsonCanvas: Object.freeze({
    endung: 'canvas',
    endungen: Object.freeze(['canvas']),
    filterKey: 'dialog.filterJsonCanvas',
    historie: false,
    zuletzt: false,
  }),
});

module.exports = { DATEI_ARTEN };
