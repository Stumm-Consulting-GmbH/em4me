// Kopf der Filter-Leiste des Ereignis-Blocks (4T-003288, Story 4S-000373): die
// immer sichtbare Zeile mit Suche, Sortier-Auswahl und Richtungsknopf, die
// Zeile der Filter-Marken und der Text der Zähl-Zeile unter der Anzeige.
//
// Die Datei baut nur DOM und kennt keinen Zustand: Werte und Rückrufe reicht
// events-filter-bar.js herein. Sie importiert deshalb nichts aus dem
// Ansichts-Zustand und bleibt außerhalb des Import-Kreises der Ereignis-Module
// (scripts/lint-ordner-importe.js).
'use strict';

import { t } from '../../i18n.js';
import { EVENT_SORT_KEYS } from '../../../shared/events/events-views.js';

// Beschriftung je Sortier-Feld: Zeitpunkt, Ereignis und Kategorie heißen wie
// ihre Spalte; das Ende heißt in der Auswahl «Endzeitpunkt».
const SORT_LABEL_KEYS = {
  date: 'events.column.date',
  end: 'events.sort.end',
  text: 'events.column.text',
  category: 'events.column.category',
};

// Wartezeit zwischen Tastendruck und Suche, damit schnelles Tippen die Anzeige
// nicht je Zeichen neu aufbaut.
const SEARCH_DELAY_MS = 150;

// Zeile mit Suche, Sortier-Auswahl und Richtungsknopf. Die Rückrufe bekommen
// den neuen Wert; den Zustand führt der Aufrufer.
export function buildFilterToolbar({ onText, onSortKey, onSortDir }) {
  const bar = document.createElement('div');
  bar.className = 'pev-toolbar';

  const text = document.createElement('input');
  text.type = 'text';
  text.className = 'pev-filter-text';
  text.placeholder = t('events.filter.textPlaceholder');
  text.title = t('events.filter.searchTitle');
  text.setAttribute('aria-label', t('events.filter.searchTitle'));
  let timer = null;
  text.addEventListener('input', () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => onText(text.value), SEARCH_DELAY_MS);
  });
  bar.appendChild(text);

  const select = document.createElement('select');
  select.className = 'pev-sort-select';
  select.title = t('events.sort.label');
  select.setAttribute('aria-label', t('events.sort.label'));
  for (const key of EVENT_SORT_KEYS) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = t(SORT_LABEL_KEYS[key]);
    select.appendChild(opt);
  }
  select.addEventListener('change', () => onSortKey(select.value));
  bar.appendChild(select);

  const dir = document.createElement('button');
  dir.type = 'button';
  dir.className = 'pev-sort-dir';
  dir.addEventListener('click', () => onSortDir());
  bar.appendChild(dir);
  return bar;
}

// Gleicht die Zeile mit dem Zustand ab. Das Suchfeld behält seinen Inhalt,
// solange darin getippt wird; sortiert wird nur in der Tabelle, in den übrigen
// Ansichten sind Auswahl und Richtungsknopf deshalb ohne Funktion.
export function syncFilterToolbar(bar, { text, sort, sortable }) {
  if (!bar) return;
  const input = bar.querySelector('.pev-filter-text');
  if (input && document.activeElement !== input && input.value !== text) input.value = text;
  const select = bar.querySelector('.pev-sort-select');
  if (select) {
    select.value = sort.key;
    select.disabled = !sortable;
  }
  const dir = bar.querySelector('.pev-sort-dir');
  if (dir) {
    const title = t(sort.dir === 1 ? 'events.sort.asc' : 'events.sort.desc');
    dir.textContent = sort.dir === 1 ? '▲' : '▼';
    dir.title = title;
    dir.setAttribute('aria-label', title);
    dir.disabled = !sortable;
  }
}

// Zeile der Filter-Marken: je gewählter Kategorie eine Marke, dazu Zeitraum und
// die drei Zusatzfilter, jede mit einem Kreuz, das genau diesen Filter
// entfernt. Die Suche bekommt keine Marke; ohne Filter bleibt die Zeile leer.
// onRemove läuft, nachdem die Marke ihren Filter aus spec genommen hat.
export function renderFilterMarks(row, spec, onRemove) {
  if (!row) return;
  row.textContent = '';
  const marks = [];
  for (const cat of spec.categories) {
    marks.push([
      t(cat === 'none' ? 'events.filter.catNone' : `events.category.${cat}`),
      () => {
        spec.categories = spec.categories.filter((c) => c !== cat);
      },
    ]);
  }
  if (spec.from || spec.to) {
    marks.push([
      rangeMarkText(spec.from, spec.to),
      () => {
        spec.from = '';
        spec.to = '';
      },
    ]);
  }
  for (const key of ['notes', 'recurring', 'timespan']) {
    if (!spec[key]) continue;
    marks.push([
      t(`events.filter.mark.${key}`),
      () => {
        spec[key] = false;
      },
    ]);
  }
  if (marks.length === 0) return;
  const label = document.createElement('span');
  label.className = 'pev-filter-chips-label';
  label.textContent = t('events.filter.marksLabel');
  row.appendChild(label);
  for (const [text, clear] of marks) {
    const chip = document.createElement('span');
    chip.className = 'pev-filter-chip';
    chip.appendChild(document.createTextNode(text));
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'pev-filter-chip-remove';
    x.title = t('events.filter.chipRemove');
    x.setAttribute('aria-label', t('events.filter.chipRemove'));
    x.textContent = '×';
    x.addEventListener('click', () => {
      clear();
      onRemove();
    });
    chip.appendChild(x);
    row.appendChild(chip);
  }
}

// Text der Zeitraum-Marke (Referenz-Analyse 7.3, Regel 9): beide Grenzen als
// «Von – Bis», sonst nur die gesetzte Grenze mit «Von» bzw. «Bis».
export function rangeMarkText(from, to) {
  if (from && to) {
    return t('events.filter.mark.range').replace('{from}', from).replace('{to}', to);
  }
  if (from) return t('events.filter.mark.from').replace('{v}', from);
  return t('events.filter.mark.to').replace('{v}', to);
}

// Text der Zähl-Zeile: «x von y», sobald weniger Einträge gezeigt werden, als
// der Block hat; sonst die Gesamtzahl.
export function filterCountText(shown, total) {
  if (shown < total) {
    return t('events.filter.count')
      .replace('{shown}', String(shown))
      .replace('{total}', String(total));
  }
  if (total === 1) return t('events.filter.countOne');
  return t('events.filter.countAll').replace('{n}', String(total));
}
