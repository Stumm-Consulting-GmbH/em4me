// 4T-003287 (Epic 3E-000504, Story 4S-000374, AK2): das Tagesfenster des
// Ereignis-Blocks. Ein Klick auf einen Tag des Monats-Kalenders oder auf die
// Tagesbeschriftung der Woche (Markierung data-ev-dayopen, gesetzt von
// perspective-events-calendar.js) öffnet es mit allen Einträgen dieses Tages:
// Kennzeichnung der Kategorie, Text, Notizen, Spanne, bei jährlich
// wiederkehrenden Ursprung und Hinweis, dazu je Eintrag «Bearbeiten», das zur
// Tabellen-Zeile springt und sie hervorhebt. Es gelten die aktiven Filter der
// Anzeige.
//
// Eigenes Modul, weil die Zeitachse (4T-003285) dasselbe Fenster öffnet:
// openEventsDayDialog(ctx, dayIso, zustand) braucht den Kontext des Blocks
// (resolveContext in events-editor.js), den Tag und die beiden Zugriffe auf
// den Ansichts-Zustand. Die reicht der Aufrufer herein, statt dass dieses
// Modul events-view-state.js lädt: Sonst schlösse es einen Import-Kreis über
// events-editor.js und geriete in die eingefrorene Bestands-Komponente des
// Ordner-Import-Wächters (scripts/lint-ordner-importe.js).
//
// Gebaut wird zur Laufzeit mit den Klassen der Modale des Bestands
// (bookmark-modal, Muster kanban-einstellungs-dialog.js), damit Aussehen und
// Schließ-Verhalten gleich sind: Kreuz, «Schließen», Hintergrund und Esc.
// Alles aus dem Dokument geht über textContent in die Darstellung, nie als
// HTML. Der eigenständige HTML-Export kennt das Fenster nicht; dort bleibt der
// Kalender statisch.
'use strict';

import { t, intlLocale } from '../../i18n.js';
import { parseIsoDate, EVENT_CATEGORIES } from '../../../shared/events/events-core.js';
import { calendarDayMap } from '../../../shared/events/events-views.js';
import { eventCategoryColors } from '../../../shared/events/events-colors.js';
import { eventsLegacyStand } from './events-legacy-schalter.js';

// Höchstens ein Tagesfenster zur Zeit; schließen entfernt es samt Listener.
let offen = null;

function element(tag, klasse, text) {
  const el = document.createElement(tag);
  if (klasse) el.className = klasse;
  if (text != null) el.textContent = text;
  return el;
}

function knopf(klasse, text) {
  const el = element('button', klasse, text);
  el.type = 'button';
  return el;
}

function tagesTitel(dayIso) {
  const p = parseIsoDate(dayIso);
  if (!p) return dayIso;
  try {
    return new Intl.DateTimeFormat(intlLocale() || 'de', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(p.y, p.m - 1, p.d)));
  } catch {
    return dayIso;
  }
}

// Gültiges Ende wie in der Darstellung: ein Ende vor dem Beginn zählt nicht.
function gueltigesEnde(entry) {
  return entry.end && entry.end >= entry.date && parseIsoDate(entry.end) ? entry.end : '';
}

// Kennzeichnung der Kategorie wie in der Tabelle (badgeHtml): bekannte Werte
// lokalisiert, unbekannte als Text, leere als «Keine», außer mit den
// bisherigen Farben. Die Farben stehen inline, weil die Farb-Tafel nur im
// Ereignis-Block greift und das Fenster außerhalb davon liegt.
function kennzeichnung(entry, legacy) {
  const cat = String(entry.category || '').trim();
  if (cat === '' && legacy.colors) return null;
  const bekannt = EVENT_CATEGORIES.includes(cat);
  const text =
    cat === '' ? t('events.category.noneBadge') : bekannt ? t(`events.category.${cat}`) : cat;
  const el = element('span', 'pev-day-badge', text);
  if (bekannt || cat === '') {
    const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const farben = eventCategoryColors(cat, { theme, legacy: !!legacy.colors }).badge;
    el.style.color = farben.fg;
    el.style.backgroundColor = farben.bg;
  }
  return el;
}

function eintragElement(ctx, model, index, dayIso, legacy, zurZeile) {
  const entry = model.entries[index];
  const el = element('div', 'pev-day-entry');
  el.dataset.evIndex = String(index);
  const kopf = element('div', 'pev-day-entry-head');
  const badge = kennzeichnung(entry, legacy);
  if (badge) kopf.appendChild(badge);
  kopf.appendChild(element('span', 'pev-day-text', entry.text || entry.date));
  el.appendChild(kopf);
  if (entry.notes) el.appendChild(element('div', 'pev-day-notes', entry.notes));
  const ende = gueltigesEnde(entry);
  if (ende && ende !== entry.date) {
    const spanne = t('events.day.span').replace('{from}', entry.date).replace('{to}', ende);
    el.appendChild(element('div', 'pev-day-span', spanne));
  }
  if (entry.recurring && !ende) {
    if (entry.date !== dayIso) {
      el.appendChild(
        element('div', 'pev-day-origin', t('events.day.origin').replace('{date}', entry.date)),
      );
    }
    el.appendChild(element('div', 'pev-day-yearly', `↻ ${t('events.day.yearly')}`));
  }
  const bearbeiten = knopf('btn pev-day-edit', t('events.day.edit'));
  bearbeiten.title = t('events.day.editHint');
  bearbeiten.addEventListener('click', () => {
    closeEventsDayDialog();
    zurZeile(ctx, index);
  });
  el.appendChild(bearbeiten);
  return el;
}

/**
 * Öffnet das Tagesfenster für einen Tag des Ereignis-Blocks; ein schon
 * offenes schließt vorher.
 *
 * @param {object} ctx Kontext des Blocks (resolveContext).
 * @param {string} dayIso Tag als ISO-Datum.
 * @param {{ displayedEvents: Function, jumpToTableRow: Function }} zustand
 *   Zugriffe auf den Ansichts-Zustand (events-view-state.js): die Einträge der
 *   laufenden Anzeige samt Filtern und der Sprung zur Tabellen-Zeile.
 */
export function openEventsDayDialog(ctx, dayIso, zustand) {
  if (!parseIsoDate(dayIso)) return;
  const daten = zustand.displayedEvents(ctx);
  if (!daten) return;
  closeEventsDayDialog();
  const vorher = document.activeElement;
  const legacy = eventsLegacyStand();
  const treffer = calendarDayMap(daten.model.entries, daten.indices, dayIso, dayIso, legacy);
  const liste = treffer.get(dayIso) || [];

  const modal = element('div', 'bookmark-modal pev-day-modal');
  const hintergrund = element('div', 'bookmark-modal-backdrop');
  const inhalt = element('div', 'bookmark-modal-content pev-day-dialog');
  inhalt.setAttribute('role', 'dialog');
  inhalt.setAttribute('aria-modal', 'true');
  inhalt.setAttribute('aria-labelledby', 'pev-day-title');

  const kopf = element('div', 'pev-day-head');
  const titel = element('h2', 'pev-day-title', tagesTitel(dayIso));
  titel.id = 'pev-day-title';
  const kreuz = knopf('pev-day-x', '×');
  kreuz.title = t('dialog.close');
  kreuz.setAttribute('aria-label', t('dialog.close'));
  kopf.append(titel, kreuz);
  inhalt.appendChild(kopf);

  if (liste.length === 0) {
    inhalt.appendChild(element('p', 'pev-day-empty', t('events.day.empty')));
  } else {
    const box = element('div', 'pev-day-list');
    for (const hit of liste)
      box.appendChild(
        eintragElement(ctx, daten.model, hit.index, dayIso, legacy, zustand.jumpToTableRow),
      );
    inhalt.appendChild(box);
  }

  const knoepfe = element('div', 'bookmark-modal-buttons');
  const schliessen = knopf('btn pev-day-close', t('dialog.close'));
  knoepfe.appendChild(schliessen);
  inhalt.appendChild(knoepfe);
  modal.append(hintergrund, inhalt);

  // Schließen durch den Anwender gibt den Fokus dorthin zurück, wo er vor dem
  // Öffnen lag; der Sprung zur Zeile schließt ohne Rückgabe.
  const schliesse = () => {
    closeEventsDayDialog();
    if (vorher instanceof HTMLElement && vorher.isConnected) vorher.focus();
  };
  // Esc gilt am Dokument wie in den Dialogen der Verknüpfungen: Auch wenn der
  // Fokus das Fenster verlassen hat, schließt die Taste nur das Fenster.
  const beiTaste = (ereignis) => {
    if (ereignis.key !== 'Escape') return;
    ereignis.preventDefault();
    ereignis.stopPropagation();
    schliesse();
  };
  kreuz.addEventListener('click', schliesse);
  schliessen.addEventListener('click', schliesse);
  hintergrund.addEventListener('click', schliesse);
  document.addEventListener('keydown', beiTaste, true);
  document.body.appendChild(modal);
  offen = { modal, beiTaste };
  kreuz.focus();
}

/** Schließt ein offenes Tagesfenster; ohne offenes ohne Wirkung. */
export function closeEventsDayDialog() {
  if (!offen) return;
  document.removeEventListener('keydown', offen.beiTaste, true);
  offen.modal.remove();
  offen = null;
}
