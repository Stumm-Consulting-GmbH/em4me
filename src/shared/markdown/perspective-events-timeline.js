// 4T-003285 (Epic 3E-000504, Story 4S-000374): Zeitachse des Ereignis-Blocks,
// eigenes Modul neben perspective-events.js (Datei-Größen-Budget). Maßstab ist
// die Referenz-Analyse «Ereignisse», Abschnitt 7.4.
//
// Kopf mit «Früher», Titel, «Später», «Heute» und der Auswahl des Zeitraums;
// darunter Monatsspalten, der laufende Monat hervorgehoben. Ein einzelner
// Termin und ein jährliches Vorkommen sind ein Punkt in der obersten Spur, eine
// Spanne ein Balken in der ersten freien Spur darunter. Der Punkt öffnet das
// Tagesfenster am Tag des Vorkommens (data-ev-dayopen, Renderer
// events-day-dialog.js), der Balken springt zur Zeile der Tabelle. Rechnung in
// events-timeline.js; hier stehen Struktur, Beschriftung und Inline-Positionen.
//
// Schalter 4 «Bisheriges Verhalten» (legacy.timelineList): die Liste nach Jahr
// und Monat, wie bisher.
//
// Alles aus dem Dokument geht escaped in die Darstellung. Der HTML-Export
// übernimmt das Markup ohne Programm; dort bleibt die Zeitachse statisch.
'use strict';

const { escapeHtml } = require('./slug.js');
const { EVENT_CATEGORIES } = require('../events/events-core.js');
const { timelineGroups } = require('../events/events-views.js');
const { EVENTS_LEGACY_VORGABE } = require('../events/events-legacy.js');
const { TIMELINE_ZOOMS, timelineAxis, timelineItems } = require('../events/events-timeline.js');
const { eventChipHtml, intlMonthLabel, localTodayIso } = require('./perspective-events-parts.js');

function monthDate(y, monthIndex) {
  return new Date(Date.UTC(y, monthIndex, 15));
}

// Beschriftung einer Monatsspalte: Kurz-Monatsname, mit Jahr nur dort, wo es
// vom Startjahr abweicht.
function columnLabel(lang, col) {
  try {
    const form = col.showYear ? { month: 'short', year: 'numeric' } : { month: 'short' };
    return new Intl.DateTimeFormat(lang || 'de', { ...form, timeZone: 'UTC' }).format(
      monthDate(col.y, col.monthIndex),
    );
  } catch {
    return `${col.y}-${String(col.monthIndex + 1).padStart(2, '0')}`;
  }
}

// Titel des Zeitraums, etwa «Jan.–Juni 2026» oder «Nov. 2025 – Apr. 2026»; die
// Form des Bereichs bestimmt die Sprache.
function axisTitle(lang, axis) {
  const first = axis.columns[0];
  const last = axis.columns[axis.columns.length - 1];
  try {
    return new Intl.DateTimeFormat(lang || 'de', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).formatRange(monthDate(first.y, first.monthIndex), monthDate(last.y, last.monthIndex));
  } catch {
    return `${axis.startIso} – ${axis.endIso}`;
  }
}

function headHtml(axis, L, lang) {
  const zoom = TIMELINE_ZOOMS.map((n) => {
    const text = L('events.timeline.months').replace('{n}', String(n));
    return `<option value="${n}"${n === axis.months ? ' selected' : ''}>${escapeHtml(text)}</option>`;
  }).join('');
  return (
    '<div class="pev-cal-head">' +
    `<button type="button" class="pev-cal-nav pev-ta-prev" title="${escapeHtml(L('events.timeline.earlier'))}">‹</button>` +
    `<span class="pev-cal-title">${escapeHtml(axisTitle(lang, axis))}</span>` +
    `<button type="button" class="pev-cal-nav pev-ta-next" title="${escapeHtml(L('events.timeline.later'))}">›</button>` +
    `<button type="button" class="pev-cal-nav pev-ta-today-btn">${escapeHtml(L('calendar.today'))}</button>` +
    `<select class="pev-cal-nav pev-ta-zoom" title="${escapeHtml(L('events.timeline.zoom'))}">${zoom}</select>` +
    '</div>'
  );
}

function markerHtml(model, marker) {
  const e = model.entries[marker.index];
  const cat = String(e.category || '').trim();
  const catAttr = EVENT_CATEGORIES.includes(cat) ? ` data-ev-cat="${cat}"` : '';
  return (
    `<button type="button" class="pev-ta-marker"${catAttr} style="left: ${marker.leftPct}%" ` +
    `data-ev-dayopen="${marker.dateIso}" title="${escapeHtml(e.text || e.date)}"></button>`
  );
}

function barHtml(model, bar) {
  const e = model.entries[bar.index];
  return eventChipHtml(model, bar.index, {
    kind: 'ta-bar',
    title: `${e.text || e.date}\n${bar.startIso} – ${bar.endIso}`,
    style: `left: ${bar.drawLeftPct}%; width: ${bar.drawWidthPct}%`,
  });
}

function buildEventsTimeAxisHtml(model, indices, opts) {
  const { L, lang } = opts;
  const today = opts.todayIso || localTodayIso();
  const axis = timelineAxis(opts.startIso, opts.months, today);
  if (!axis) {
    return (
      '<div class="pev-timeline pev-timeaxis"><div class="pev-dash-empty">' +
      `${escapeHtml(L('events.timeline.empty'))}</div></div>`
    );
  }
  const out = [
    `<div class="pev-timeline pev-timeaxis" data-ev-ta-start="${axis.startIso}" ` +
      `data-ev-ta-months="${axis.months}">`,
    headHtml(axis, L, lang),
    '<div class="pev-ta-chart"><div class="pev-ta-months">',
  ];
  for (const col of axis.columns) {
    out.push(
      `<div class="pev-ta-col${col.current ? ' pev-ta-current' : ''}">` +
        `${escapeHtml(columnLabel(lang, col))}</div>`,
    );
  }
  out.push('</div>');
  const items = timelineItems(model.entries, indices, axis, opts.legacy);
  if (items.tracks === 0) {
    // Ohne Einträge im Zeitraum bleibt auch die Heute-Linie weg.
    out.push(`<div class="pev-dash-empty">${escapeHtml(L('events.timeline.empty'))}</div>`);
    out.push('</div></div>');
    return out.join('');
  }
  out.push('<div class="pev-ta-body">');
  for (let track = 0; track < items.tracks; track++) {
    out.push('<div class="pev-ta-track">');
    if (track === 0) for (const marker of items.markers) out.push(markerHtml(model, marker));
    for (const bar of items.bars) if (bar.track === track) out.push(barHtml(model, bar));
    out.push('</div>');
  }
  if (axis.todayPct != null) {
    out.push(
      `<div class="pev-ta-today" style="left: ${axis.todayPct}%">` +
        `<span class="pev-ta-today-label">${escapeHtml(L('calendar.today'))}</span></div>`,
    );
  }
  out.push('</div></div></div>');
  return out.join('');
}

// Bisherige Timeline (Schalter 4): Liste nach Jahr und Monat.
function buildEventsTimelineListHtml(model, indices, { todayIso, L, lang, legacy }) {
  const groups = timelineGroups(model.entries, indices, todayIso || localTodayIso(), legacy);
  const out = ['<div class="pev-timeline">'];
  if (groups.length === 0) {
    out.push(`<div class="pev-dash-empty">${escapeHtml(L('events.view.empty'))}</div>`);
  }
  for (const yearGroup of groups) {
    out.push(`<div class="pev-tl-year">${yearGroup.year}</div>`);
    for (const monthGroup of yearGroup.months) {
      out.push(
        `<div class="pev-tl-month">${escapeHtml(
          intlMonthLabel(lang, yearGroup.year, monthGroup.monthIndex),
        )}</div>`,
      );
      for (const item of monthGroup.items) {
        out.push(
          '<div class="pev-tl-item">' +
            `<span class="pev-tl-date">${escapeHtml(item.dateIso)}</span>` +
            eventChipHtml(model, item.index) +
            '</div>',
        );
      }
    }
  }
  out.push('</div>');
  return out.join('');
}

function buildEventsTimelineHtml(model, indices, opts) {
  const legacy = opts.legacy || EVENTS_LEGACY_VORGABE;
  return legacy.timelineList
    ? buildEventsTimelineListHtml(model, indices, { ...opts, legacy })
    : buildEventsTimeAxisHtml(model, indices, { ...opts, legacy });
}

module.exports = { buildEventsTimelineHtml };
