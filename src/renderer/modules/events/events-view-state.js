// Ansichts-Zustand des Ereignis-Fence je Tab und Fence (Sortierung,
// Filter-Spezifikation, transiente Ansicht, Kalender-Anker) samt seiner
// Anwendung auf die Anzeige, dazu Ansichts-Umschalter, Kalender-Navigation,
// Zeilen-Sprung und die gespeicherten Filter des Fence.
//
// Auszug aus events-editor.js, 4T-001003 (Epic 3E-000196). viewStates ist der
// eine Ansichts-Zustand und lebt ausschliesslich hier; die Filter-Leiste
// arbeitet ueber viewStateFor darauf.
'use strict';

import { t, applyTranslations, intlLocale } from '../../i18n.js';
import { getDocText } from '../app/api.js';
import { showStatusbarHint } from '../views/views.js';
import { syntaxErrorText } from '../query/frontmatter-query-view.js';
import { parseIsoDate, addDaysIso, addMonthsClamped } from '../../../shared/events/events-core.js';
import {
  parsePerspectiveEvents,
  findPerspectiveEventsFences,
  effectiveEventsView,
  EVENT_VIEWS,
  emptyFilterSpec,
} from '../../../shared/events/events-fence.js';
import {
  sortEventIndices,
  filterEventIndices,
  eventFilterIsActive,
} from '../../../shared/events/events-views.js';
// 4T-003285: Start und Zeitraum der Zeitachse.
import {
  timelineMonths,
  timelineHomeStart,
  timelineShiftStart,
} from '../../../shared/events/events-timeline.js';
import {
  localTodayIso,
  buildEventsTableHtml,
  buildEventsDashboardHtml,
  buildEventsCalendarHtml,
  buildEventsTimelineHtml,
  buildEventsGanttHtml,
} from '../../../shared/markdown/perspective-events.js';
// 4T-000514: Nachfüll-Pass (Differenz-Spalte, Hinweise) für client-seitig
// neu gebaute Tabellen (kein Zyklus: events-view importiert diesen Editor
// nicht).
import { applyPerspectiveEventsIfPresent } from './events-view.js';
// 4T-001003: Laufzeit-Zyklus mit dem Kern. Kontext-Aufloesung, Fence-Zuordnung
// und Rueckschreiben werden ausschliesslich im Funktionskoerper aufgerufen.
import {
  abortWithHint,
  locateFence,
  anzeigeRumpf,
  resolveContext,
  writeBody,
} from './events-editor.js';
// 4T-003353: Arbeitsstand der Schreibwege.
import { schreibModell } from './events-schreib-modell.js';
// 4T-001003: Laufzeit-Zyklen mit Filter-Leiste, Aggregation und
// Zeilen-Bearbeitung. Der Einstieg baut die Filter-Leiste und stoesst den
// Aggregations-Abruf an, die Anzeige-Anwendung liest beide Fremd-Zustaende
// ueber ihre Zugriffs-Funktion.
import { ensureFilterUi } from './events-filter-bar.js';
// 4T-003288: zustandslose Bausteine der Such- und Sortier-Zeile und der
// Zähl-Zeile (kein Zyklus: das Kopf-Modul importiert keinen Auszug).
import { filterCountText, syncFilterToolbar } from './events-filter-head.js';
import { ensureAggregation, getAggState, renderAggStatus } from './events-aggregation.js';
import { getActiveRowEdit } from './events-row-edit.js';
// 4T-003294 (Epic 3E-000504): Stand der Schalter «Bisheriges Verhalten».
import { eventsLegacyStand } from './events-legacy-schalter.js';

// --- Ansichts-Sortierung und Filter (4T-000513) --------------------------------------
// Reiner Ansichts-Zustand pro Tab und Fence (Muster Datatable 4T-000420):
// lebt in einer WeakMap auf dem Tab-Objekt, überlebt Re-Render und
// Tab-Wechsel, stirbt mit dem Tab, wird nie persistiert. Sortieren und
// Filtern ordnen bzw. verstecken nur DOM-Zeilen; der Quelltext bleibt
// byte-identisch. Nur die GESPEICHERTEN Filter (filter:-Direktiven)
// schreiben in den Fence — mit einem eigenen Undo-Schritt.
// Default-Sortierung der Referenz: Zeitpunkt absteigend.

const viewStates = new WeakMap(); // tab -> Map<fenceKey, { sort, filtersOpen, spec }>
export const DEFAULT_SORT = { key: 'date', dir: -1 };

function fenceKeyFor(ctx) {
  if (!ctx.live) return Number.isFinite(ctx.evIndex) ? ctx.evIndex : null;
  const doc = ctx.view.state.doc;
  try {
    const line = doc.lineAt(Math.min(ctx.view.posAtDOM(ctx.container), doc.length)).number;
    const fences = findPerspectiveEventsFences(getDocText(doc));
    const idx = fences.findIndex((f) => line >= f.openLine && line <= f.closeLine);
    return idx >= 0 ? idx : null;
  } catch {
    return null;
  }
}

export function viewStateFor(ctx, create) {
  if (!ctx.tab) return null;
  let byFence = viewStates.get(ctx.tab);
  if (!byFence) {
    if (!create) return null;
    byFence = new Map();
    viewStates.set(ctx.tab, byFence);
  }
  const key = fenceKeyFor(ctx);
  if (key == null) return null;
  let st = byFence.get(key);
  if (!st && create) {
    // viewOverride: transiente Ansicht (Ereignis-Klick-Sprung bzw.
    // Umschalten in nicht editierbaren Kontexten); calAnchors: Kalender-
    // Navigation (4T-000514). Beides reiner Ansichts-Zustand.
    // 4T-003283 (Story 4S-000374, AK9): je Ansicht eine eigene Position, die
    // der Wechsel der Ansicht stehen lässt; null heißt «heute».
    // 4T-003285: timeline trägt Start und Zeitraum der Zeitachse; null heißt
    // Start wie nach «Heute» und sechs Monate.
    st = {
      sort: null,
      filtersOpen: false,
      spec: emptyFilterSpec(),
      viewOverride: null,
      calAnchors: { month: null, week: null },
      timeline: { startIso: null, months: null },
    };
    byFence.set(key, st);
  }
  return st || null;
}

// Wendet Sortierung/Filter aller Ereignis-Tabellen im Container an
// (Aufruf aus der Render-Nachverarbeitung und dem Live-Widget-Mount);
// baut Toggle-Button und Filter-Leiste auf. Live-Widgets werden vor dem
// Einhängen enhanced; posAtDOM braucht ein angeschlossenes Element —
// deshalb kurze rAF-Wiedervorlage (Muster Datatable).
export function applyPerspectiveEventsViewStates(container, attempts = 3) {
  if (!container || typeof container.querySelectorAll !== 'function') return;
  if (!container.isConnected) {
    if (attempts > 0) {
      requestAnimationFrame(() => applyPerspectiveEventsViewStates(container, attempts - 1));
    }
    return;
  }
  const roots =
    container.classList && container.classList.contains('perspective-events')
      ? [container]
      : container.querySelectorAll('.perspective-events');
  for (const el of roots) {
    const ctx = resolveContext(el);
    // Editierbarkeit als Container-Klasse: das CSS zeigt die Pflege-
    // Affordanzen nur hier. Damit bleiben Handbuch-Tabs und Embeds
    // (ctx null bzw. editable false) automatisch ohne inerte Formulare —
    // robuster als Ansichts-Modus-Selektoren (PO-Entscheidung C1:
    // Pflege auch in der Lese-Ansicht).
    el.classList.toggle('pev-editable', !!(ctx && ctx.editable));
    if (!ctx) continue;
    // 4T-003288: Ein Klick in den Block gibt ihm den Fokus, damit die Kürzel der
    // Filter-Leiste gelten. Im Live-Modus gehört der Fokus dem Editor; dort
    // gelten sie nur, solange ein Bedienelement des Blocks ihn hat.
    if (!el.closest('.cm-editor')) el.setAttribute('tabindex', '-1');
    if (el.querySelector('.pev-errors, .pev-limit')) continue;
    // 4T-000515: Aggregations-Fences bauen ihre Anzeige client-seitig auf
    // (Umschalter + Wrapper) und holen die Treffer asynchron.
    if (ctx.aggregation) ensureAggregation(ctx);
    ensureFilterUi(ctx);
    applyEventsViewState(ctx);
  }
}

// Text mit Treffer-Hervorhebung neu aufbauen (mehrzeilig, DOM-Knoten statt
// HTML; bestehende Hinweis-Icons der Zelle bleiben erhalten).
function setHighlightedText(el, text, needle) {
  if (!el) return;
  const hints = [...el.querySelectorAll('.pev-hint')];
  el.textContent = '';
  const lines = String(text == null ? '' : text).split('\n');
  lines.forEach((line, i) => {
    if (i > 0) el.appendChild(document.createElement('br'));
    if (!needle) {
      el.appendChild(document.createTextNode(line));
      return;
    }
    const low = line.toLowerCase();
    let offset = 0;
    let pos;
    while ((pos = low.indexOf(needle, offset)) >= 0) {
      el.appendChild(document.createTextNode(line.slice(offset, pos)));
      const mark = document.createElement('mark');
      mark.textContent = line.slice(pos, pos + needle.length);
      el.appendChild(mark);
      offset = pos + needle.length;
    }
    el.appendChild(document.createTextNode(line.slice(offset)));
  });
  for (const hint of hints) el.appendChild(hint);
}

// Ordnet und filtert die Anzeige gemäß Zustand: Tabelle über DOM-Zeilen
// (Sortier-Indikatoren, Treffer-Hervorhebung), Zusatz-Ansichten über den
// client-seitigen Neubau des Anzeige-Wrappers (4T-000514); dazu Umschalter-
// Zustand und Treffer-Zähler.
export function applyEventsViewState(ctx) {
  const display = ctx.container.querySelector('.pev-display');
  if (!display) return;
  let shownForEdit = 0;
  const st = viewStateFor(ctx, false);
  const parsed = parsePerspectiveEvents(anzeigeRumpf(ctx.container.dataset.evSource));
  let model = parsed;
  if (ctx.aggregation) {
    // 4T-000515: Einträge kommen aus dem Aggregations-Zustand; solange die
    // Daten fehlen, zeigt der Wrapper den Status statt einer Tabelle.
    const ag = getAggState(ctx.container);
    const effectiveNow = (st && st.viewOverride) || effectiveEventsView(parsed);
    syncSwitcherButtons(ctx, effectiveNow);
    syncToolbar(ctx, st, effectiveNow);
    if (!ag || ag.status === 'pending') {
      renderAggStatus(display, t('events.aggregationPending'));
      return;
    }
    if (ag.status === 'queryError') {
      // 4T-002580: Übersetzung über den Fehler-Code; `message` ist der interne
      // Text des Prüfers und gehört nicht in die Anzeige.
      renderAggStatus(display, syntaxErrorText(ag.error, t));
      return;
    }
    if (ag.status !== 'ready' && ag.status !== 'refreshing') {
      renderAggStatus(display, t(`events.agg.${ag.status}`));
      return;
    }
    model = { ...parsed, entries: ag.entries };
  }
  const spec = st ? st.spec : null;
  const visible = visibleIndexSet(model, spec);
  const hasFilter = !!visible;
  const effective = (st && st.viewOverride) || effectiveEventsView(model);
  syncSwitcherButtons(ctx, effective);
  syncToolbar(ctx, st, effective);

  if (effective !== 'table') {
    renderClientView(ctx, display, model, visible, effective, st);
  } else {
    ensureTableDisplay(ctx, display, model);
    const table = display.querySelector('table.pev-table');
    const tbody = table ? table.tBodies[0] : null;
    const order = sortEventIndices(model.entries, (st && st.sort) || DEFAULT_SORT);
    const needle = hasFilter
      ? String(spec.text || '')
          .trim()
          .toLowerCase()
      : '';
    if (tbody) {
      // Die bearbeitete Zeile bleibt sichtbar, auch wenn der Filter sie verbirgt
      // (aus der Übersicht geöffnet); sonst verschwände sie mitten in der Eingabe.
      const edit = getActiveRowEdit();
      const editTr = edit && edit.tr.isConnected ? edit.tr : null;
      const trByRow = new Map();
      for (const tr of tbody.querySelectorAll('tr[data-ev-row]')) {
        trByRow.set(parseInt(tr.dataset.evRow, 10), tr);
      }
      for (const rowIdx of order) {
        const tr = trByRow.get(rowIdx);
        if (!tr) continue;
        tbody.appendChild(tr);
        const filtered = !!visible && !visible.has(rowIdx);
        if (filtered && tr === editTr) shownForEdit = 1;
        tr.classList.toggle('pev-row-hidden', filtered && tr !== editTr);
        const entry = model.entries[rowIdx];
        if (entry) {
          setHighlightedText(tr.querySelector('.pev-text-main'), entry.text, needle || null);
          const notesEl = tr.querySelector('.pev-notes');
          if (notesEl) setHighlightedText(notesEl, entry.notes, needle || null);
        }
      }
    }
    // Sortier-Indikator am Kopf (Default-Sortierung zeigt ihren Pfeil mit).
    if (table && table.tHead) {
      const sort = (st && st.sort) || DEFAULT_SORT;
      for (const th of table.tHead.querySelectorAll('th[data-ev-sort]')) {
        const active = th.dataset.evSort === sort.key;
        th.classList.toggle('pev-sort-asc', active && sort.dir === 1);
        th.classList.toggle('pev-sort-desc', active && sort.dir === -1);
      }
    }
  }

  // 4T-003288 (Referenz-Analyse 7.7, Regel 13): Zähl-Zeile unter der Anzeige in
  // jeder Ansicht, mit den Einträgen, die Filter und Suche passieren. Die
  // Übersicht rechnet ohne Filter über alle; nur mit Schalter 5 wirken sie dort.
  let count = ctx.container.querySelector('.pev-filter-count');
  if (!count) {
    count = document.createElement('div');
    count.className = 'pev-filter-count';
    display.insertAdjacentElement('afterend', count);
  }
  const total = model.entries.length;
  const ohneFilter = effective === 'dashboard' && !eventsLegacyStand().dashboard;
  // Die nur zum Bearbeiten gezeigte Zeile zählt mit, damit Zahl und Tabelle
  // übereinstimmen.
  const shown = hasFilter && !ohneFilter ? visible.size + shownForEdit : total;
  count.textContent = filterCountText(shown, total);
}

// 4T-003288: Such- und Sortier-Zeile mit dem Zustand abgleichen; ohne Zustand
// gelten die Vorgabe-Sortierung und ein leerer Filter. Sortiert wird nur in
// der Tabelle.
function syncToolbar(ctx, st, effective) {
  syncFilterToolbar(ctx.container.querySelector('.pev-toolbar'), {
    text: st ? String(st.spec.text || '') : '',
    sort: (st && st.sort) || DEFAULT_SORT,
    sortable: effective === 'table',
  });
}

// Sichtbare Einträge unter den aktiven Filtern samt Suche; null heißt ohne
// Filter, also alle.
function visibleIndexSet(model, spec) {
  if (!eventFilterIsActive(spec)) return null;
  return new Set(
    filterEventIndices(model.entries, spec, {
      categoryLabel: (c) => (c ? t(`events.category.${c}`) : t('events.category.none')),
    }),
  );
}

// 4T-003287: Einträge der laufenden Anzeige samt aktiven Filtern, für das
// Tagesfenster (events-day-dialog.js); null, solange eine Aggregation keine
// Daten hat.
export function displayedEvents(ctx) {
  const parsed = parsePerspectiveEvents(anzeigeRumpf(ctx.container.dataset.evSource));
  let model = parsed;
  if (ctx.aggregation) {
    const ag = getAggState(ctx.container);
    if (!ag || (ag.status !== 'ready' && ag.status !== 'refreshing')) return null;
    model = { ...parsed, entries: ag.entries };
  }
  const st = viewStateFor(ctx, false);
  const visible = visibleIndexSet(model, st ? st.spec : null);
  const indices = [];
  model.entries.forEach((_, i) => {
    if (!visible || visible.has(i)) indices.push(i);
  });
  return { model, indices };
}

function syncSwitcherButtons(ctx, effective) {
  for (const btn of ctx.container.querySelectorAll('.pev-viewbtn')) {
    btn.classList.toggle('active', btn.dataset.evViewbtn === effective);
  }
}

// Tabelle client-seitig herstellen, wenn der Wrapper gerade eine
// Zusatz-Ansicht zeigt (transienter Rück-Wechsel ohne Dokument-Write)
// oder der Aggregations-Datenstand gewechselt hat (evStamp).
function ensureTableDisplay(ctx, display, model) {
  // Eine offene Zeilen-Bearbeitung wird von Hintergrund-Refreshes nicht
  // zerstört; der nächste Apply nach dem Abschluss baut frisch.
  const openEdit = getActiveRowEdit();
  if (openEdit && openEdit.ctx.container === ctx.container && openEdit.tr.isConnected) {
    return;
  }
  const ag = ctx.aggregation ? getAggState(ctx.container) : null;
  const stamp = ag ? String(ag.stamp) : '';
  if (display.dataset.evDisplay === 'table' && (display.dataset.evStamp || '') === stamp) return;
  display.innerHTML = buildEventsTableHtml(model, {
    aggregation: ctx.aggregation,
    legacy: eventsLegacyStand(),
  });
  display.dataset.evDisplay = 'table';
  display.dataset.evStamp = stamp;
  applyTranslations(display);
  applyPerspectiveEventsIfPresent(ctx.container);
}

// Zusatz-Ansicht in den Wrapper bauen (lokalisiert über t(); Stichtag vom
// Container, Kalender-Anker aus dem Ansichts-Zustand).
function renderClientView(ctx, display, model, visibleSet, effective, st) {
  const indices = [];
  model.entries.forEach((_, i) => {
    if (!visibleSet || visibleSet.has(i)) indices.push(i);
  });
  const todayIso = ctx.container.dataset.evToday || localTodayIso();
  const opts = { todayIso, L: t, lang: intlLocale(), legacy: eventsLegacyStand() };
  let html;
  if (effective === 'dashboard') {
    html = buildEventsDashboardHtml(model, indices, opts);
  } else if (effective === 'month' || effective === 'week') {
    html = buildEventsCalendarHtml(model, indices, {
      ...opts,
      mode: effective,
      anchorIso: (st && st.calAnchors[effective]) || todayIso,
    });
  } else if (effective === 'gantt') {
    html = buildEventsGanttHtml(model, indices, opts);
  } else {
    html = buildEventsTimelineHtml(model, indices, {
      ...opts,
      startIso: st ? st.timeline.startIso : null,
      months: st ? st.timeline.months : null,
    });
  }
  display.innerHTML = html;
  display.dataset.evDisplay = effective;
}

// --- Ansichts-Umschalter, Kalender-Navigation und Ereignis-Sprung (4T-000514) ---------

// Umschalter: im editierbaren Kontext wird die view:-Direktive persistiert
// (ein Undo-Schritt, Workshop-Punkt 7); in read-only Kontexten (Handbuch)
// wechselt die Ansicht transient über den Ansichts-Zustand.
export function switchView(ctx, view) {
  if (!EVENT_VIEWS.includes(view)) return;
  const st = viewStateFor(ctx, true);
  if (!st) return;
  if (ctx.editable) {
    const fence = locateFence(ctx);
    if (!fence) {
      abortWithHint();
      return;
    }
    const model = schreibModell(fence.body);
    st.viewOverride = null;
    if (model.view === view) {
      applyEventsViewState(ctx);
      return;
    }
    model.view = view;
    writeBody(ctx, fence, model);
  } else {
    st.viewOverride = view;
    applyEventsViewState(ctx);
  }
}

export function navigateCalendar(ctx, btn) {
  const st = viewStateFor(ctx, true);
  if (!st) return;
  const model = parsePerspectiveEvents(anzeigeRumpf(ctx.container.dataset.evSource));
  const effective = st.viewOverride || effectiveEventsView(model);
  if (effective !== 'month' && effective !== 'week') return;
  const todayIso = ctx.container.dataset.evToday || localTodayIso();
  const current = st.calAnchors[effective] || todayIso;
  if (btn.classList.contains('pev-cal-today-btn')) {
    st.calAnchors[effective] = todayIso;
  } else {
    const dir = btn.classList.contains('pev-cal-next') ? 1 : -1;
    if (effective === 'week') {
      st.calAnchors[effective] = addDaysIso(current, dir * 7) || todayIso;
    } else {
      // Monats-Anker auf die Monatsmitte legen (keine Klemm-Drift).
      const parts = parseIsoDate(current) || parseIsoDate(todayIso);
      const next = addMonthsClamped({ ...parts, d: 15 }, dir);
      st.calAnchors[effective] = `${next.y}-${String(next.m).padStart(2, '0')}-15`;
    }
  }
  applyEventsViewState(ctx);
}

// 4T-003285: «Früher» und «Später» verschieben den Start der Zeitachse um den
// gewählten Zeitraum, «Heute» setzt ihn auf den Monatsersten des laufenden
// Monats minus der halben Dauer (Referenz-Analyse 7.4, Regel 5).
export function navigateTimeline(ctx, btn) {
  const st = viewStateFor(ctx, true);
  if (!st) return;
  const todayIso = ctx.container.dataset.evToday || localTodayIso();
  const months = timelineMonths(st.timeline.months);
  const home = timelineHomeStart(todayIso, months);
  if (btn.classList.contains('pev-ta-today-btn')) {
    st.timeline.startIso = home;
  } else {
    const dir = btn.classList.contains('pev-ta-next') ? 1 : -1;
    st.timeline.startIso = timelineShiftStart(st.timeline.startIso || home, dir * months) || home;
  }
  applyEventsViewState(ctx);
}

// 4T-003285: Der Zeitraum ändert nur die Dauer; der Start bleibt, auch der
// noch nicht verschobene vom ersten Zeigen. Die Auswahl behält den Fokus,
// obwohl die Ansicht neu gebaut wird.
export function zoomTimeline(ctx, value) {
  const st = viewStateFor(ctx, true);
  if (!st) return;
  if (!st.timeline.startIso) {
    const todayIso = ctx.container.dataset.evToday || localTodayIso();
    st.timeline.startIso = timelineHomeStart(todayIso, timelineMonths(st.timeline.months));
  }
  st.timeline.months = timelineMonths(value);
  applyEventsViewState(ctx);
  const select = ctx.container.querySelector('.pev-ta-zoom');
  if (select) select.focus();
}

// Ereignis-Klick in einer Zusatz-Ansicht: transient zur Tabelle wechseln
// und die Zeile anspringen (kein Dokument-Write für reine Navigation).
export function jumpToTableRow(ctx, rowIdx) {
  if (!Number.isFinite(rowIdx)) return;
  const st = viewStateFor(ctx, true);
  if (!st) return;
  st.viewOverride = 'table';
  applyEventsViewState(ctx);
  requestAnimationFrame(() => {
    const tr = ctx.container.querySelector(`tr[data-ev-row="${rowIdx}"]`);
    if (!tr) return;
    tr.scrollIntoView({ block: 'center' });
    tr.classList.add('pev-jump-flash');
    setTimeout(() => tr.classList.remove('pev-jump-flash'), 1600);
  });
}

// --- Gespeicherte Filter (filter:-Direktiven im Fence) -----------------------------

export function saveCurrentFilter(ctx, st, rawName) {
  const name = String(rawName || '').trim();
  if (name === '') {
    showStatusbarHint('events.filter.nameRequired', { error: true, duration: 2500 });
    return;
  }
  const fence = locateFence(ctx);
  if (!fence) {
    abortWithHint();
    return;
  }
  const model = schreibModell(fence.body);
  const spec = { ...st.spec, categories: [...st.spec.categories] };
  const existing = model.savedFilters.findIndex((f) => f.name === name);
  if (existing >= 0) model.savedFilters[existing] = { name, spec };
  else model.savedFilters.push({ name, spec });
  writeBody(ctx, fence, model);
}

export function deleteSavedFilter(ctx, name) {
  if (!name) return;
  const fence = locateFence(ctx);
  if (!fence) {
    abortWithHint();
    return;
  }
  const model = schreibModell(fence.body);
  const before = model.savedFilters.length;
  model.savedFilters = model.savedFilters.filter((f) => f.name !== name);
  if (model.savedFilters.length === before) return;
  writeBody(ctx, fence, model);
}
