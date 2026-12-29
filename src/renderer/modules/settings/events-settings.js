// 4T-003294 (Epic 3E-000504): Einstellungs-Abschnitt «Ereignisse» mit den zehn
// Schaltern «Bisheriges Verhalten» (Story 4S-001309).
//
// Nach dem Vorbild `kanban-settings.js`: Registrierung als Modul-Seiteneffekt,
// geladen von app-init; der Abschnitt hängt über das Registry-Feld
// `settingsSections` an der Erweiterung `events` und verschwindet mit ihr.
// Welche Schalter es gibt und in welcher Reihenfolge, steht in der Liste
// `src/shared/events/events-legacy.js`.
'use strict';

import { t } from '../../i18n.js';
import {
  EVENTS_LEGACY_SCHALTER,
  normalisiereEventsLegacy,
} from '../../../shared/events/events-legacy.js';
import { eventsLegacyStand, setzeEventsLegacy } from '../events/events-legacy-schalter.js';
import { buildSettingsRow, jsonEqual } from './settings-shared.js';
import { registerSettingsSection } from './settings-page.js';

// Beschriftung je Schalter; ausgeschrieben, damit jeder Text-Schlüssel im
// Quelltext auffindbar bleibt.
const BESCHRIFTUNG = Object.freeze({
  spanDiff: 'settings.events.legacy.spanDiff',
  zeroParts: 'settings.events.legacy.zeroParts',
  leapDay: 'settings.events.legacy.leapDay',
  timelineList: 'settings.events.legacy.timelineList',
  dashboard: 'settings.events.legacy.dashboard',
  calendar: 'settings.events.legacy.calendar',
  softEndCheck: 'settings.events.legacy.softEndCheck',
  colors: 'settings.events.legacy.colors',
  links: 'settings.events.legacy.links',
  gantt: 'settings.events.legacy.gantt',
});

function entwurf(draft) {
  if (!draft.eventsLegacy) draft.eventsLegacy = { ...eventsLegacyStand() };
  return draft.eventsLegacy;
}

function zeile({ name }, draft) {
  const el = document.createElement('input');
  el.type = 'checkbox';
  el.id = `settings-eventsLegacy-${name}`;
  el.checked = entwurf(draft)[name] === true;
  el.addEventListener('change', () => {
    entwurf(draft)[name] = el.checked;
  });
  const row = buildSettingsRow(BESCHRIFTUNG[name], el);
  // Die Beschriftungen sind ganze Sätze und brauchen die volle Breite.
  row.classList.add('settings-events-row');
  return row;
}

function renderEventsSection(container, draft) {
  const titel = document.createElement('h4');
  titel.className = 'settings-export-group-title';
  titel.textContent = t('settings.events.legacy.group');
  const hinweis = document.createElement('p');
  hinweis.className = 'settings-hint';
  hinweis.textContent = t('settings.events.legacy.hint');
  container.append(titel, hinweis);
  for (const schalter of EVENTS_LEGACY_SCHALTER) container.appendChild(zeile(schalter, draft));
}

async function applyEventsSection(draft) {
  if (!draft.eventsLegacy) return;
  await setzeEventsLegacy(draft.eventsLegacy);
  draft.eventsLegacy = { ...eventsLegacyStand() };
}

function dirtyEventsSection(draft) {
  if (!draft.eventsLegacy) return false;
  return !jsonEqual(normalisiereEventsLegacy(draft.eventsLegacy), eventsLegacyStand());
}

registerSettingsSection({
  id: 'events',
  titleKey: 'settings.events.title',
  render: renderEventsSection,
  apply: applyEventsSection,
  dirty: dirtyEventsSection,
});
