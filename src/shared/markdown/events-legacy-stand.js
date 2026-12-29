// 4T-003294 (Epic 3E-000504): Der laufende Stand der Schalter «Bisheriges
// Verhalten» der Ereignisse in der Render-Pipeline des Preloads, gesetzt vom
// Anzeige-Prozess über `api.configureEventsLegacy` (Muster
// configureHeadingNumbering).
//
// Eigenes Modul, weil `markdown.js` auf seinem eingefrorenen Größen-Budget
// steht. Gelesen wird der Stand allein dort, wo die Pipeline einen
// Ereignis-Block zeichnet oder in den portablen Export umsetzt; die Rechnung
// bekommt ihn als Eingabewert.
'use strict';

const { EVENTS_LEGACY_VORGABE, normalisiereEventsLegacy } = require('../events/events-legacy.js');

let stand = EVENTS_LEGACY_VORGABE;

function configureEventsLegacy(werte) {
  stand = normalisiereEventsLegacy(werte);
}

function eventsLegacyStand() {
  return stand;
}

module.exports = { configureEventsLegacy, eventsLegacyStand };
