// 4T-003294 (Epic 3E-000504): Die zehn Schalter für das bisherige Verhalten der
// Ereignisse — die eine Liste, aus der Einstellungs-Seite, Speicher-Prüfung,
// Render-Pipeline und Anzeige-Prozess Schlüssel, Reihenfolge und Vorgabe lesen.
//
// Vorgabe ist überall das neue Verhalten; ein Schalter bringt an genau einer
// Stelle das bisherige zurück (Story 4S-001309). Die Reihenfolge ist die der
// Einstellungs-Seite.
//
// **Wer den Stand braucht, bekommt ihn als Eingabewert** (`legacy`, neben
// `todayIso`) und fragt ihn über den kurzen Namen ab, etwa `legacy.spanDiff`.
// Dieses Modul hält bewusst keinen laufenden Stand: Die Rechnung bleibt damit
// ohne verborgenen Zustand und je Aufruf prüfbar.
//
// Prozessneutral (CJS, reine Daten, kein Electron, kein DOM), Muster
// `src/shared/kanban-anzeige.js`.
'use strict';

const schalter = (name) =>
  Object.freeze({ name, schluessel: `eventsLegacy.${name}`, vorgabe: false });

// Felder je Schalter: `name` (kurzer Name im Wert-Satz), `schluessel`
// (Einstellungs-Speicher) und `vorgabe`. Die Kommentare nennen das Verhalten,
// das der eingeschaltete Schalter zurückbringt.
const EVENTS_LEGACY_SCHALTER = Object.freeze([
  // 1 Zeitdifferenz bei gesetztem Ende: Abstand bis heute.
  schalter('spanDiff'),
  // 2 Schreibweise: Anteile mit dem Wert null sichtbar.
  schalter('zeroParts'),
  // 3 Jahrestag eines 29. Februar: in Nicht-Schaltjahren am 28. Februar.
  schalter('leapDay'),
  // 4 Timeline: Liste nach Jahr und Monat.
  schalter('timelineList'),
  // 5 Dashboard: nächste zehn Ereignisse, Filter wirken, Klick springt zur Zeile.
  schalter('dashboard'),
  // 6 Kalender: Einträge mit Text im Monat, Woche mit Grenze.
  schalter('calendar'),
  // 7 Ende vor Beginn: weicher Hinweis statt Abweisung.
  schalter('softEndCheck'),
  // 8 Kategorie-Farben: die bisherigen Farben von EM4me.
  schalter('colors'),
  // 9 Verknüpfungen: Gesamtzahl mit Auswahlfenster.
  schalter('links'),
  // 10 Gantt: Raute, Wiederkehrende am nächsten Vorkommen.
  schalter('gantt'),
]);

/**
 * Bringt einen gelesenen Wert-Satz in die feste Form: zehn Wahrheitswerte unter
 * den kurzen Namen.
 *
 * Nur ausdrückliches `true` schaltet ein. Ein Text wie `"false"` aus einer von
 * Hand bearbeiteten Einstellungs-Datei wäre sonst wahr.
 *
 * @param {object|null} roh { name: wert }
 * @returns {Readonly<Object<string, boolean>>}
 */
function normalisiereEventsLegacy(roh) {
  const quelle = roh && typeof roh === 'object' ? roh : {};
  const werte = {};
  for (const { name } of EVENTS_LEGACY_SCHALTER) werte[name] = quelle[name] === true;
  return Object.freeze(werte);
}

// Der Wert-Satz ohne jede Einstellung; Rückfall der Einstiege der Darstellung.
const EVENTS_LEGACY_VORGABE = normalisiereEventsLegacy(null);

/** Der Schalter zu einem Einstellungs-Schlüssel, sonst null. */
function eventsLegacySchalter(schluessel) {
  return EVENTS_LEGACY_SCHALTER.find((s) => s.schluessel === schluessel) || null;
}

/** Kurzform des Stands für Zwischenspeicher-Schlüssel, z. B. `0100000000`. */
function eventsLegacySignatur(stand) {
  return EVENTS_LEGACY_SCHALTER.map(({ name }) => (stand && stand[name] ? '1' : '0')).join('');
}

module.exports = {
  EVENTS_LEGACY_SCHALTER,
  EVENTS_LEGACY_VORGABE,
  normalisiereEventsLegacy,
  eventsLegacySchalter,
  eventsLegacySignatur,
};
