// 4T-003287 (Epic 3E-000504, Story 4S-000374): Monats- und Wochen-Kalender
// des Ereignis-Blocks, ausgelagert aus perspective-events.js
// (Datei-Größen-Budget). Maßstab ist die Referenz-Analyse «Ereignisse»,
// Abschnitt 7.6.
//
// Monat: je Eintrag ein Punkt in Kategorie-Farbe mit dem Text als Hinweis,
// höchstens drei, danach «+n»; jeder Tag, auch einer des fremden Monats,
// öffnet das Tagesfenster (data-ev-dayopen, Renderer events-day-dialog.js).
// Woche: Titel mit der Kalenderwoche nach ISO 8601, alle Einträge eines Tages
// als Chips mit Sprung zur Zeile, bei jährlich wiederkehrenden das Alter am
// angezeigten Tag; die Tagesbeschriftung öffnet das Tagesfenster. Wochenende
// und heute sind nur an Tagen des laufenden Monats hervorgehoben.
//
// Schalter 6 «Bisheriges Verhalten» (legacy.calendar): Text-Einträge im Monat
// mit Grenze drei, die Grenze acht in der Woche und kein Tagesfenster, die
// Chips springen zur Zeile. Kalenderwoche, Wochenende und Alter sind neu und
// nicht schaltbar.
//
// Alles aus dem Dokument geht escaped in die Darstellung. Der HTML-Export
// übernimmt das Markup ohne Programm; dort bleibt der Kalender statisch.
'use strict';

const { escapeHtml } = require('./slug.js');
const { EVENT_CATEGORIES, parseIsoDate } = require('../events/events-core.js');
const { calendarDayMap } = require('../events/events-views.js');
const { EVENTS_LEGACY_VORGABE } = require('../events/events-legacy.js');
const { eventChipHtml, intlMonthLabel, localTodayIso } = require('./perspective-events-parts.js');
// 4T-000514: Monats-Gitter des Journal-Kalenders (Wochenstart Montag) als
// gemeinsame Kalender-Mathematik; 4T-003287: dazu die Wochen-Zeile mit ihrer
// Kalenderwoche nach ISO 8601.
const { monthGrid, weekRow } = require('../journal-core.js');

// Grenzen der Einträge je Tag: Punkte im Monat; Text-Einträge mit Schalter 6.
const CALENDAR_MAX_DOTS = 3;
const CALENDAR_MAX_CHIPS = { month: 3, week: 8 };

function intlWeekdayLabel(lang, iso) {
  const parts = parseIsoDate(iso);
  if (!parts) return '';
  try {
    return new Intl.DateTimeFormat(lang || 'de', { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(parts.y, parts.m - 1, parts.d)),
    );
  } catch {
    return iso;
  }
}

function isWeekend(iso) {
  const p = parseIsoDate(iso);
  const weekday = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  return weekday === 0 || weekday === 6;
}

// Titel der Woche, etwa «KW 51 (14.12 – 20.12.2026)»; die Form des Datums
// steht im Text-Schlüssel jeder Sprache.
function weekTitle(row, L) {
  const from = row.days[0].iso;
  const to = row.days[6].iso;
  return L('events.cal.weekTitle')
    .replace('{week}', String(row.week.week))
    .replace('{d1}', from.slice(8, 10))
    .replace('{m1}', from.slice(5, 7))
    .replace('{d2}', to.slice(8, 10))
    .replace('{m2}', to.slice(5, 7))
    .replace('{y2}', to.slice(0, 4));
}

// Volle Jahre eines jährlich wiederkehrenden Eintrags am angezeigten Tag
// (Ausführungs-Entscheidung im Vorhaben); 0 im Ursprungsjahr und bei allen
// übrigen Einträgen. Ein jährliches Vorkommen belegt den Tag als 'single'.
function ageAtDay(entry, hit, dayIso) {
  if (!entry.recurring || hit.kind !== 'single') return 0;
  const origin = parseIsoDate(entry.date);
  return origin ? Number(dayIso.slice(0, 4)) - origin.y : 0;
}

function dotHtml(entry) {
  const cat = String(entry.category || '').trim();
  const catAttr = EVENT_CATEGORIES.includes(cat) ? ` data-ev-cat="${cat}"` : '';
  const title = escapeHtml(entry.text || entry.date);
  return `<span class="pev-cal-dot"${catAttr} title="${title}"></span>`;
}

function monthDayContent(model, hits, L, legacy) {
  if (legacy.calendar) return chipsHtml(model, hits, null, L, CALENDAR_MAX_CHIPS.month);
  if (hits.length === 0) return '';
  const out = ['<div class="pev-cal-dots">'];
  for (const hit of hits.slice(0, CALENDAR_MAX_DOTS)) out.push(dotHtml(model.entries[hit.index]));
  if (hits.length > CALENDAR_MAX_DOTS) {
    const n = String(hits.length - CALENDAR_MAX_DOTS);
    out.push(
      `<span class="pev-cal-dot-more" title="${escapeHtml(L('events.cal.more').replace('{n}', n))}">` +
        `${escapeHtml(L('events.cal.moreDots').replace('{n}', n))}</span>`,
    );
  }
  out.push('</div>');
  return out.join('');
}

// Text-Einträge eines Tages; dayIso gesetzt heißt Woche (Alter und Notizen im
// Hinweis), limit null heißt ohne Grenze.
function chipsHtml(model, hits, dayIso, L, limit) {
  const shown = limit == null ? hits : hits.slice(0, limit);
  const out = shown.map((hit) => {
    const entry = model.entries[hit.index];
    const showText = hit.kind === 'single' || hit.kind === 'start';
    if (!dayIso) {
      return eventChipHtml(model, hit.index, { kind: hit.kind, label: showText ? undefined : ' ' });
    }
    const base = entry.text || entry.date;
    const age = ageAtDay(entry, hit, dayIso);
    const label = !showText
      ? ' '
      : age > 0
        ? `${base} ${L('events.recurring.age').replace('{n}', String(age))}`
        : base;
    const title = entry.notes ? `${base}\n${entry.notes}` : base;
    return eventChipHtml(model, hit.index, { kind: hit.kind, label, title });
  });
  if (limit != null && hits.length > limit) {
    out.push(
      `<div class="pev-cal-more">${escapeHtml(
        L('events.cal.more').replace('{n}', String(hits.length - limit)),
      )}</div>`,
    );
  }
  return out.join('');
}

function weekDayNumHtml(day, L, legacy) {
  if (legacy.calendar) return `<div class="pev-cal-num">${day.day}</div>`;
  return (
    `<button type="button" class="pev-cal-num pev-cal-dayopen" data-ev-dayopen="${day.iso}" ` +
    `title="${escapeHtml(L('events.day.open'))}">${day.day}</button>`
  );
}

function buildEventsCalendarHtml(model, indices, opts) {
  const { todayIso, anchorIso, mode, L, lang } = opts;
  const legacy = opts.legacy || EVENTS_LEGACY_VORGABE;
  const today = todayIso || localTodayIso();
  const anchor = parseIsoDate(anchorIso || today) ? anchorIso || today : today;
  const anchorParts = parseIsoDate(anchor);
  const isWeek = mode === 'week';
  let dayRows;
  let title;
  if (isWeek) {
    const row = weekRow(new Date(anchorParts.y, anchorParts.m - 1, anchorParts.d).getTime());
    dayRows = [row.days];
    title = weekTitle(row, L);
  } else {
    dayRows = monthGrid(anchorParts.y, anchorParts.m - 1).map((row) => row.days);
    title = intlMonthLabel(lang, anchorParts.y, anchorParts.m - 1);
  }
  const first = dayRows[0][0].iso;
  const last = dayRows[dayRows.length - 1][6].iso;
  const byDay = calendarDayMap(model.entries, indices, first, last, legacy);

  const prevTitle = L(isWeek ? 'events.cal.prevWeek' : 'calendar.prevMonth');
  const nextTitle = L(isWeek ? 'events.cal.nextWeek' : 'calendar.nextMonth');
  const out = [
    `<div class="pev-calendar pev-cal-${isWeek ? 'week' : 'month'}" data-ev-cal-anchor="${escapeHtml(anchor)}">`,
    '<div class="pev-cal-head">',
    `<button type="button" class="pev-cal-nav pev-cal-prev" title="${escapeHtml(prevTitle)}">‹</button>`,
    `<span class="pev-cal-title">${escapeHtml(title)}</span>`,
    `<button type="button" class="pev-cal-nav pev-cal-next" title="${escapeHtml(nextTitle)}">›</button>`,
    `<button type="button" class="pev-cal-nav pev-cal-today-btn">${escapeHtml(L('calendar.today'))}</button>`,
    '</div>',
    '<div class="pev-cal-grid">',
  ];
  for (const day of dayRows[0]) {
    out.push(`<div class="pev-cal-weekday">${escapeHtml(intlWeekdayLabel(lang, day.iso))}</div>`);
  }
  for (const row of dayRows) {
    for (const day of row) {
      const cls = ['pev-cal-day'];
      if (!day.inMonth) cls.push('pev-cal-out');
      if (day.inMonth && day.iso === today) cls.push('pev-cal-today');
      if (day.inMonth && isWeekend(day.iso)) cls.push('pev-cal-weekend');
      const open = !isWeek && !legacy.calendar ? ` data-ev-dayopen="${day.iso}"` : '';
      out.push(`<div class="${cls.join(' ')}" data-ev-day="${day.iso}"${open}>`);
      const hits = byDay.get(day.iso) || [];
      if (isWeek) {
        out.push(weekDayNumHtml(day, L, legacy));
        out.push(
          chipsHtml(model, hits, day.iso, L, legacy.calendar ? CALENDAR_MAX_CHIPS.week : null),
        );
      } else {
        out.push(`<div class="pev-cal-num">${day.day}</div>`);
        out.push(monthDayContent(model, hits, L, legacy));
      }
      out.push('</div>');
    }
  }
  out.push('</div></div>');
  return out.join('');
}

module.exports = {
  CALENDAR_MAX_DOTS,
  CALENDAR_MAX_CHIPS,
  buildEventsCalendarHtml,
};
