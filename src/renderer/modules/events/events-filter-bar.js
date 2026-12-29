// Filter-Leiste des Ereignis-Fence: Umschalter mit Zähler in der
// Ansichts-Leiste, die immer sichtbare Zeile mit Suche und Sortier-Auswahl, die
// Zeile der Filter-Marken und das ausklappbare Panel mit Kategorie-Chips,
// Datumsbereich samt Presets, Zusatzfiltern und gespeicherten Filtern; dazu die
// Kürzel der Leiste, die nur bei Fokus im Block gelten.
//
// Auszug aus events-editor.js, 4T-001003 (Epic 3E-000196). Die Leiste baut nur
// DOM; der Zustand, auf dem sie arbeitet, gehoert events-view-state.js. Die
// zustandslosen Bausteine des Kopfs liegen seit 4T-003288 in
// events-filter-head.js.
'use strict';

import { t } from '../../i18n.js';
import { showStatusbarHint } from '../views/views.js';
import { parseIsoDate, EVENT_CATEGORIES } from '../../../shared/events/events-core.js';
import { emptyFilterSpec, parsePerspectiveEvents } from '../../../shared/events/events-fence.js';
import {
  EVENT_DATE_PRESETS,
  eventFilterActiveCount,
  datePresetRange,
} from '../../../shared/events/events-views.js';
import { eventToBinding } from '../../../shared/commands/command-bindings.js';
import { localTodayIso } from '../../../shared/markdown/perspective-events.js';
import { buildFilterToolbar, renderFilterMarks } from './events-filter-head.js';
// 4T-001003: Laufzeit-Zyklus mit dem Kern. anzeigeRumpf wird erst im
// Funktionskoerper gelesen.
import { anzeigeRumpf } from './events-editor.js';
// 4T-001003: Laufzeit-Zyklus mit dem Ansichts-Zustand. Die Leiste liest und
// setzt ihn und stoesst die Anzeige an, alles in Funktionskoerpern.
import {
  DEFAULT_SORT,
  applyEventsViewState,
  deleteSavedFilter,
  saveCurrentFilter,
  viewStateFor,
} from './events-view-state.js';

export function toggleFilterBar(ctx) {
  const st = viewStateFor(ctx, true);
  if (!st) return;
  st.filtersOpen = !st.filtersOpen;
  // 4T-003284: Zuklappen blendet nur die Bedien-Elemente aus; die Filter wirken
  // weiter, und der Zähler am Umschalter zeigt es.
  ensureFilterUi(ctx);
  applyEventsViewState(ctx);
}

export function cycleSort(ctx, th) {
  const key = th.dataset.evSort;
  if (!key) return;
  const st = viewStateFor(ctx, true);
  if (!st) return;
  const current = st.sort || DEFAULT_SORT;
  st.sort = current.key === key ? { key, dir: current.dir === 1 ? -1 : 1 } : { key, dir: 1 };
  applyEventsViewState(ctx);
}

// 4T-003288: Sortier-Auswahl und Richtungsknopf der Leiste. Beide schreiben
// denselben Zustand wie der Klick auf einen Spaltenkopf; die Auswahl wechselt
// das Feld und behält die Richtung, der Knopf dreht die Richtung.
function setSort(ctx, change) {
  const st = viewStateFor(ctx, true);
  if (!st) return;
  st.sort = change(st.sort || DEFAULT_SORT);
  applyEventsViewState(ctx);
}

function setSearchText(ctx, value) {
  const st = viewStateFor(ctx, true);
  if (!st) return;
  st.spec.text = value;
  ensureFilterUi(ctx);
  applyEventsViewState(ctx);
}

// 4T-003288: «Alle zurücksetzen» leert Suche, Zeitraum, Kategorien und die drei
// Zusatzfilter. Das Suchfeld wird hier selbst geleert, weil der Abgleich der
// Zeile ein Feld mit Fokus nicht überschreibt.
export function resetFilters(ctx) {
  const st = viewStateFor(ctx, true);
  if (!st) return;
  st.spec = emptyFilterSpec();
  const search = ctx.container.querySelector('.pev-toolbar .pev-filter-text');
  if (search) search.value = '';
  rebuildFilterBar(ctx);
}

// Filter-Umschalter, Such- und Sortier-Zeile und Zeile der Filter-Marken
// (immer, sofern ein Anzeige-Wrapper da ist) plus Filter-Panel (wenn
// eingeblendet). Idempotent pro DOM-Generation.
export function ensureFilterUi(ctx) {
  const display = ctx.container.querySelector('.pev-display');
  if (!display) return;
  const st = viewStateFor(ctx, false);
  if (!ctx.container.querySelector('.pev-filter-toggle')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pev-filter-toggle';
    btn.title = t('events.filter.show');
    btn.setAttribute('aria-label', t('events.filter.show'));
    btn.textContent = '▽';
    // 4T-001278 (Epic 3E-000232, Befund B2): Der Knopf gehoert IN die
    // Ansichts-Leiste, nicht als absolut verankertes Element darueber.
    // Zuvor schwebte er am rechten Rand des Containers und ueberlappte den
    // letzten Ansichts-Knopf; unter Linux setzt die Leiste breiter, die
    // Klick-Mitte des Gantt-Knopfs geriet unter ihn, und die Gantt-Ansicht
    // war nicht mehr erreichbar. Im Fluss der Leiste ist ein Ueberlapp per
    // Konstruktion ausgeschlossen — unabhaengig von jeder Schrift.
    // `.pev-switcher` steht immer, wenn `.pev-display` steht (beide entstehen
    // zusammen in perspective-events.js); der Rueckfall auf den Container
    // bleibt dennoch stehen, damit ein kuenftiger Umbau den Knopf nicht
    // stillschweigend verliert.
    const leiste = ctx.container.querySelector('.pev-switcher');
    if (leiste) leiste.appendChild(btn);
    else ctx.container.insertBefore(btn, ctx.container.firstChild);
  }
  const toggle = ctx.container.querySelector('.pev-filter-toggle');
  toggle.classList.toggle('active', !!(st && st.filtersOpen));
  // 4T-003288: Der Zähler zählt die Filter ohne die Suche; mit Filtern bleibt
  // der Umschalter auch bei zugeklapptem Panel sichtbar hervorgehoben.
  const count = st ? eventFilterActiveCount(st.spec) : 0;
  toggle.classList.toggle('has-filters', count > 0);
  let badge = toggle.querySelector('.pev-filter-badge');
  if (count > 0) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'pev-filter-badge';
      toggle.appendChild(badge);
    }
    badge.textContent = String(count);
  } else if (badge) {
    badge.remove();
  }
  // 4T-003288: Such- und Sortier-Zeile, je DOM-Generation einmal gebaut, damit
  // das Suchfeld beim Tippen seinen Fokus behält; den Stand trägt
  // applyEventsViewState ein.
  if (!ctx.container.querySelector('.pev-toolbar')) {
    const toolbar = buildFilterToolbar({
      onText: (value) => setSearchText(ctx, value),
      onSortKey: (key) => setSort(ctx, (cur) => ({ key, dir: cur.dir })),
      onSortDir: () => setSort(ctx, (cur) => ({ key: cur.key, dir: cur.dir === 1 ? -1 : 1 })),
    });
    const marks = document.createElement('div');
    marks.className = 'pev-filter-chips';
    const before = ctx.container.querySelector('.pev-filter-bar') || display;
    ctx.container.insertBefore(toolbar, before);
    ctx.container.insertBefore(marks, before);
  }
  renderFilterMarks(
    ctx.container.querySelector('.pev-filter-chips'),
    st ? st.spec : emptyFilterSpec(),
    () => rebuildFilterBar(ctx),
  );
  const existing = ctx.container.querySelector('.pev-filter-bar');
  if (!st || !st.filtersOpen) {
    if (existing) existing.remove();
    return;
  }
  if (!existing) buildFilterBar(ctx, st);
}

function rebuildFilterBar(ctx) {
  const existing = ctx.container.querySelector('.pev-filter-bar');
  if (existing) existing.remove();
  ensureFilterUi(ctx);
  applyEventsViewState(ctx);
}

function mkChipButton(className, text, active) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = text;
  if (active) btn.classList.add('active');
  return btn;
}

function buildFilterBar(ctx, st) {
  const display = ctx.container.querySelector('.pev-display');
  const bar = document.createElement('div');
  bar.className = 'pev-filter-bar';

  // 4T-003288: Kopf des Panels mit «Alle zurücksetzen».
  const head = document.createElement('div');
  head.className = 'pev-filter-head';
  const title = document.createElement('span');
  title.className = 'pev-filter-title';
  title.textContent = t('events.filter.panelTitle');
  head.appendChild(title);
  const reset = mkChipButton('pev-add-btn pev-filter-reset', t('events.filter.reset'), false);
  reset.addEventListener('click', () => resetFilters(ctx));
  head.appendChild(reset);
  bar.appendChild(head);

  // Kategorie-Mehrfachauswahl als Badge-Chips inklusive «Ohne».
  const cats = document.createElement('div');
  cats.className = 'pev-filter-cats';
  const catChip = (value, label) => {
    const chip = mkChipButton('pev-filter-cat', label, st.spec.categories.includes(value));
    chip.dataset.cat = value;
    chip.addEventListener('click', () => {
      const idx = st.spec.categories.indexOf(value);
      if (idx >= 0) st.spec.categories.splice(idx, 1);
      else st.spec.categories.push(value);
      chip.classList.toggle('active', idx < 0);
      ensureFilterUi(ctx);
      applyEventsViewState(ctx);
    });
    cats.appendChild(chip);
  };
  for (const cat of EVENT_CATEGORIES) catChip(cat, t(`events.category.${cat}`));
  catChip('none', t('events.filter.catNone'));
  bar.appendChild(cats);

  // Datumsbereich von/bis plus Presets.
  const range = document.createElement('div');
  range.className = 'pev-filter-range';
  const mkDate = (cls, value) => {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = `pev-filter-input ${cls}`;
    input.placeholder = t('events.form.datePlaceholder');
    input.value = value || '';
    input.addEventListener('change', () => {
      const raw = input.value.trim();
      if (raw !== '' && !parseIsoDate(raw)) {
        showStatusbarHint('events.hint.badDateInput', { error: true, duration: 2500 });
        return;
      }
      if (cls === 'pev-filter-from') st.spec.from = raw;
      else st.spec.to = raw;
      ensureFilterUi(ctx);
      applyEventsViewState(ctx);
    });
    return input;
  };
  const fromInput = mkDate('pev-filter-from', st.spec.from);
  const toInput = mkDate('pev-filter-to', st.spec.to);
  range.appendChild(fromInput);
  range.appendChild(document.createTextNode(' – '));
  range.appendChild(toInput);
  const presets = document.createElement('select');
  presets.className = 'pev-filter-preset';
  const none = document.createElement('option');
  none.value = '';
  none.textContent = t('events.filter.preset');
  presets.appendChild(none);
  for (const preset of EVENT_DATE_PRESETS) {
    const opt = document.createElement('option');
    opt.value = preset;
    opt.textContent = t(`events.filter.preset.${preset}`);
    presets.appendChild(opt);
  }
  presets.addEventListener('change', () => {
    if (presets.value === '') return;
    const r = datePresetRange(presets.value, localTodayIso());
    st.spec.from = r.from;
    st.spec.to = r.to;
    fromInput.value = r.from;
    toInput.value = r.to;
    ensureFilterUi(ctx);
    applyEventsViewState(ctx);
  });
  range.appendChild(presets);
  bar.appendChild(range);

  // Zusatzfilter (nur mit Notizen / nur wiederkehrend / nur mit Zeitspanne).
  const flags = document.createElement('div');
  flags.className = 'pev-filter-flags';
  const mkFlag = (key, labelKey) => {
    const label = document.createElement('label');
    label.className = 'pev-filter-flag';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !!st.spec[key];
    box.addEventListener('change', () => {
      st.spec[key] = box.checked;
      ensureFilterUi(ctx);
      applyEventsViewState(ctx);
    });
    label.appendChild(box);
    label.appendChild(document.createTextNode(` ${t(labelKey)}`));
    flags.appendChild(label);
  };
  mkFlag('notes', 'events.filter.onlyNotes');
  mkFlag('recurring', 'events.filter.onlyRecurring');
  mkFlag('timespan', 'events.filter.onlyTimespan');
  bar.appendChild(flags);

  // Gespeicherte benannte Filter (Anwenden überall; Speichern/Löschen
  // schreibt filter:-Direktiven und braucht den editierbaren Kontext).
  const saved = document.createElement('div');
  saved.className = 'pev-filter-saved-area';
  const model = parsePerspectiveEvents(anzeigeRumpf(ctx.container.dataset.evSource));
  const select = document.createElement('select');
  select.className = 'pev-filter-saved';
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = t('events.filter.savedPlaceholder');
  select.appendChild(placeholder);
  for (const f of model.savedFilters) {
    const opt = document.createElement('option');
    opt.value = f.name;
    opt.textContent = f.name;
    select.appendChild(opt);
  }
  select.addEventListener('change', () => {
    const hit = model.savedFilters.find((f) => f.name === select.value);
    if (!hit) return;
    st.spec = { ...hit.spec, categories: [...hit.spec.categories] };
    // Leiste mit den übernommenen Werten neu aufbauen, die Dropdown-
    // Auswahl aber erhalten — sonst könnte „Löschen" den gerade
    // angewendeten Filter nicht mehr adressieren.
    const keep = select.value;
    rebuildFilterBar(ctx);
    const fresh = ctx.container.querySelector('.pev-filter-saved');
    if (fresh) fresh.value = keep;
  });
  saved.appendChild(select);
  if (ctx.editable) {
    const name = document.createElement('input');
    name.type = 'text';
    name.className = 'pev-filter-input pev-filter-name';
    name.placeholder = t('events.filter.namePlaceholder');
    saved.appendChild(name);
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'pev-add-btn pev-filter-save';
    saveBtn.textContent = t('events.filter.save');
    saveBtn.addEventListener('click', () => saveCurrentFilter(ctx, st, name.value));
    saved.appendChild(saveBtn);
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'pev-add-btn pev-filter-delete';
    delBtn.textContent = t('events.filter.delete');
    delBtn.addEventListener('click', () => deleteSavedFilter(ctx, select.value));
    saved.appendChild(delBtn);
  }
  bar.appendChild(saved);

  ctx.container.insertBefore(bar, display);
}

// --- Kürzel der Leiste (4T-003288, Story 4S-000373) ---------------------------
//
// Die drei Kürzel gelten nur, solange der Fokus im Ereignis-Block liegt. Der
// Block behandelt den Tastendruck dann selbst und hält ihn an, bevor er den
// Kürzel-Verteiler der Anwendung am Fenster erreicht; außerhalb des Blocks
// bleibt alles beim Alten. Die Tasten sind fest und folgen einer Umbelegung
// der Anwendungs-Kürzel nicht.

// Art des Kürzels zu einem Tastendruck oder null.
export function filterKeyKind(e) {
  if (e.key === 'Escape') {
    // Wie die beiden anderen Kürzel der Leiste exakt: mit Zusatztaste geht Esc
    // an die Anwendung weiter. Die Zeilen-Bearbeitung und die Fenster des
    // Blocks schließen auf jedes Esc, wie bisher.
    return e.ctrlKey || e.shiftKey || e.altKey || e.metaKey ? null : 'reset';
  }
  const binding = eventToBinding(e);
  if (binding === 'Ctrl+F') return 'search';
  if (binding === 'Ctrl+Shift+F') return 'panel';
  return null;
}

// Führt das Kürzel aus; true heißt verbraucht. `editing` sagt, ob gerade eine
// Zeile bearbeitet wird: Dann gehört Esc der Bearbeitung.
export function runFilterKey(ctx, kind, editing) {
  const box = ctx.container;
  const search = box.querySelector('.pev-toolbar .pev-filter-text');
  if (!search) return false;
  if (kind === 'search') {
    search.focus();
    search.select();
    return true;
  }
  if (kind === 'panel') {
    const st = viewStateFor(ctx, true);
    if (!st) return false;
    st.filtersOpen = true;
    ensureFilterUi(ctx);
    applyEventsViewState(ctx);
    const from = box.querySelector('.pev-filter-from');
    if (from) from.focus();
    return true;
  }
  if (kind === 'reset') {
    const st = viewStateFor(ctx, false);
    const open = !!(st && st.filtersOpen);
    const inSearch = document.activeElement === search;
    if (editing || (!open && !inSearch)) return false;
    if (st) st.filtersOpen = false;
    // Der Fokus verlässt das Suchfeld, bleibt aber im Block, damit die Kürzel
    // weiter gelten.
    if (box.tabIndex === -1 && box.hasAttribute('tabindex')) box.focus();
    else if (inSearch) search.blur();
    resetFilters(ctx);
    return true;
  }
  return false;
}
