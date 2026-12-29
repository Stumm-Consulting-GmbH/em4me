// 4T-003286 (Epic 3E-000504, Story 4S-000374): Darstellung der Übersicht
// (Dashboard) des Ereignis-Blocks, aus perspective-events.js geschnitten.
// Maßstab ist die Referenz-Analyse «Ereignisse», Abschnitt 7.5: vier Kacheln
// «Anstehend», «Kürzlich vergangen», «Meilensteine» und «Statistiken» über
// allen Einträgen des Blocks. Die Rechnung steht in
// ../events/events-dashboard.js, hier entstehen nur Struktur und Worte.
//
// Eine Zeile ist ein Knopf mit data-ev-edit (Modell-Index): Der Anzeige-Prozess
// wechselt darauf zur Tabelle und öffnet die Bearbeitung dieser Zeile.
// Schalter 5 «Bisheriges Verhalten» (legacy.dashboard) bringt die bisherige
// Übersicht zurück: die nächsten zehn Ereignisse, Meilensteine der nächsten 30
// Tage und die Kategorie-Verteilung über der gefilterten Menge, mit dem Sprung
// zur Zeile.
'use strict';

const { escapeHtml } = require('./slug.js');
const { EVENT_CATEGORIES, parseIsoDate } = require('../events/events-core.js');
const {
  upcomingEventOccurrences,
  upcomingEventMilestones,
  categoryCounts,
} = require('../events/events-views.js');
const {
  DASHBOARD_UPCOMING_DAYS,
  DASHBOARD_RECENT_DAYS,
  eventCategorySymbol,
  dashboardUpcoming,
  dashboardRecent,
  dashboardMilestones,
  dashboardStats,
} = require('../events/events-dashboard.js');
const {
  localTodayIso,
  eventChipHtml,
  countdownLabel,
  composeMilestoneText,
} = require('./perspective-events-parts.js');

// Blick der bisherigen Übersicht auf nahende Meilensteine, in Tagen.
const DASHBOARD_MILESTONE_HORIZON = 30;

// Reihenfolge der Gruppen in «Anstehend» (Regel 6).
const UPCOMING_GROUPS = ['today', 'week', 'month', 'later'];

// --- Worte -----------------------------------------------------------------------------

// Platzhalter {name} in einem Durchgang ersetzen: Ein eingesetzter
// Ereignis-Text, der selbst eine Klammer-Marke enthält, wird nicht ein zweites
// Mal gelesen.
function fill(text, values) {
  return String(text).replace(/\{(\w+)\}/g, (marke, name) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : marke,
  );
}

// Tag in der Schreibweise der Sprache; Rückfall ist der ISO-Tag.
function intlDay(lang, iso, options) {
  const day = parseIsoDate(iso);
  if (!day) return String(iso || '');
  try {
    return new Intl.DateTimeFormat(lang || 'de', { ...options, timeZone: 'UTC' }).format(
      new Date(Date.UTC(day.y, day.m - 1, day.d)),
    );
  } catch {
    return iso;
  }
}

// Wochentag kurz mit Tag und Monat, deutsch «Sa., 19.12.» (Regel 8).
const DAY_WITH_WEEKDAY = { weekday: 'short', day: '2-digit', month: '2-digit' };
// Tag, Monat und Jahr, deutsch «19.12.2026» (Regeln 12 und 13).
const DAY_FULL = { day: '2-digit', month: '2-digit', year: 'numeric' };

function intlNumber(lang, n) {
  try {
    return new Intl.NumberFormat(lang || 'de').format(n);
  } catch {
    return String(n);
  }
}

// Relative Zeit in Tagen (Regel 10): «heute», «morgen», «gestern», sonst «in
// N Tagen» und «vor N Tagen». Positiv liegt voraus.
function relativeDays(days, L) {
  if (days === 0) return L('events.recurring.today');
  if (days === 1) return L('events.dashboard.tomorrow');
  if (days === -1) return L('events.dashboard.yesterday');
  return days > 0
    ? fill(L('events.recurring.inDays'), { n: days })
    : fill(L('events.dashboard.daysAgo'), { n: -days });
}

// Alter am gezeigten Vorkommen (Regel 9): bei einem Geburtstag «36 Jahre»,
// sonst die Kurzform «15 J.».
function ageText(entry, age, L) {
  if (!(age > 0)) return '';
  if (String(entry.category || '').trim() === 'geburtstag') {
    return `${age} ${L(age === 1 ? 'events.unit.year' : 'events.unit.years')}`;
  }
  return fill(L('events.dashboard.ageShort'), { n: age });
}

// Beschriftung eines Meilensteins (Regel 12): «40. Geburtstag» bei einem
// Geburtstag, «25. Jahrestag» in jeder anderen Kategorie, «1.000 Tage». Die
// Ordnungszahl steht im Text der Sprache; die englische Endung «th» trägt, weil
// keiner der runden Werte auf 1, 2 oder 3 endet.
function milestoneLabel(entry, m, L, lang) {
  if (m.kind === 'days') {
    return fill(L('events.milestone.days'), { n: intlNumber(lang, m.value) });
  }
  const key =
    String(entry.category || '').trim() === 'geburtstag'
      ? 'events.dashboard.birthday'
      : 'events.dashboard.anniversary';
  return fill(L(key), { n: m.value });
}

// Abstand eines Meilensteins: heute «heute erreicht»; ein Jahres-Meilenstein ab
// einem vollen Jahr «in N Jahren», davor wie jeder Tages-Meilenstein in Tagen
// und damit wie in der Kachel «Anstehend».
function milestoneWhen(m, L) {
  if (m.inDays === 0) return L('events.dashboard.reached');
  if (m.kind === 'year' && m.inYears > 0) {
    return m.inYears === 1
      ? L('events.dashboard.inYear')
      : fill(L('events.dashboard.inYears'), { n: m.inYears });
  }
  return relativeDays(m.inDays, L);
}

// --- Bausteine -------------------------------------------------------------------------

function span(cls, text) {
  return text === '' ? '' : `<span class="${cls}">${escapeHtml(text)}</span>`;
}

function symbolHtml(entry) {
  const symbol = eventCategorySymbol(entry.category);
  return symbol ? `<span class="pev-dash-sym" aria-hidden="true">${symbol}</span>` : '';
}

// Eine Zeile einer Kachel: Symbol, Text und die mitgegebenen Angaben.
function rowHtml(model, index, parts) {
  const e = model.entries[index];
  const cat = String(e.category || '').trim();
  const catAttr = EVENT_CATEGORIES.includes(cat) ? ` data-ev-cat="${cat}"` : '';
  return (
    `<button type="button" class="pev-dash-row"${catAttr} data-ev-edit="${index}">` +
    symbolHtml(e) +
    span('pev-dash-text', e.text || e.date) +
    parts.join('') +
    '</button>'
  );
}

function cardHtml(name, title, body) {
  return (
    `<div class="pev-dash-card" data-ev-card="${name}">` +
    `<div class="pev-dash-title">${escapeHtml(title)}</div>${body}</div>`
  );
}

function emptyHtml(text) {
  return `<div class="pev-dash-empty">${escapeHtml(text)}</div>`;
}

// --- Kacheln ---------------------------------------------------------------------------

function upcomingCard(model, todayIso, L, lang, legacy) {
  const list = dashboardUpcoming(model.entries, todayIso, legacy);
  const title = L('events.dashboard.card.upcoming');
  if (list.length === 0) {
    const text = fill(L('events.dashboard.emptyUpcoming'), { n: DASHBOARD_UPCOMING_DAYS });
    return cardHtml('upcoming', title, emptyHtml(text));
  }
  const out = [];
  for (const group of UPCOMING_GROUPS) {
    const rows = list.filter((u) => u.group === group);
    if (rows.length === 0) continue;
    out.push(
      `<div class="pev-dash-group">${escapeHtml(L(`events.dashboard.group.${group}`))}</div>`,
    );
    for (const u of rows) {
      const e = model.entries[u.index];
      out.push(
        rowHtml(model, u.index, [
          span('pev-dash-age', ageText(e, u.age, L)),
          span('pev-dash-day', intlDay(lang, u.dateIso, DAY_WITH_WEEKDAY)),
          span('pev-dash-in', relativeDays(u.inDays, L)),
        ]),
      );
    }
  }
  return cardHtml('upcoming', title, out.join(''));
}

function recentCard(model, todayIso, L, legacy) {
  const list = dashboardRecent(model.entries, todayIso, legacy);
  const title = L('events.dashboard.card.recent');
  if (list.length === 0) {
    const text = fill(L('events.dashboard.emptyRecent'), { n: DASHBOARD_RECENT_DAYS });
    return cardHtml('recent', title, emptyHtml(text));
  }
  const rows = list.map((r) =>
    rowHtml(model, r.index, [
      span('pev-dash-age', ageText(model.entries[r.index], r.age, L)),
      span('pev-dash-in', relativeDays(-r.daysAgo, L)),
    ]),
  );
  return cardHtml('recent', title, rows.join(''));
}

function milestonesCard(model, todayIso, L, lang, legacy) {
  const list = dashboardMilestones(model.entries, todayIso, legacy);
  const title = L('events.dashboard.milestones');
  if (list.length === 0) {
    return cardHtml('milestones', title, emptyHtml(L('events.dashboard.emptyMilestones')));
  }
  const rows = list.map((m) =>
    rowHtml(model, m.index, [
      span('pev-dash-label', milestoneLabel(model.entries[m.index], m, L, lang)),
      span('pev-dash-day', intlDay(lang, m.dateIso, DAY_FULL)),
      span('pev-dash-in', milestoneWhen(m, L)),
    ]),
  );
  return cardHtml('milestones', title, rows.join(''));
}

function statsCard(model, todayIso, L, lang, legacy) {
  const stats = dashboardStats(model.entries, todayIso, legacy);
  const title = L('events.dashboard.card.stats');
  if (stats.total === 0) {
    return cardHtml('stats', title, emptyHtml(L('events.dashboard.emptyStats')));
  }
  const out = [
    `<div class="pev-dash-total">${escapeHtml(
      fill(L(stats.total === 1 ? 'events.dashboard.totalOne' : 'events.dashboard.total'), {
        n: intlNumber(lang, stats.total),
      }),
    )}</div>`,
  ];
  for (const c of stats.categories) {
    const known = EVENT_CATEGORIES.includes(c.category);
    const label =
      c.category === ''
        ? L('events.category.none')
        : known
          ? L(`events.category.${c.category}`)
          : c.category;
    const catAttr = known ? ` data-ev-cat="${c.category}"` : '';
    const width = Math.round((c.count / stats.max) * 1000) / 10;
    out.push(
      `<div class="pev-dash-stat"${catAttr}>` +
        symbolHtml({ category: c.category }) +
        span('pev-dash-stat-name', label) +
        `<span class="pev-dash-bar"><span class="pev-dash-bar-fill" style="width: ${width}%"></span></span>` +
        span('pev-dash-count', String(c.count)) +
        '</div>',
    );
  }
  const text = (index) => model.entries[index].text || model.entries[index].date;
  if (stats.oldest) {
    out.push(
      `<div class="pev-dash-fact">${escapeHtml(
        fill(L('events.dashboard.oldest'), {
          text: text(stats.oldest.index),
          date: intlDay(lang, stats.oldest.dateIso, DAY_FULL),
        }),
      )}</div>`,
    );
  }
  if (stats.next) {
    out.push(
      `<div class="pev-dash-fact">${escapeHtml(
        fill(L('events.dashboard.next'), {
          text: text(stats.next.index),
          when: relativeDays(stats.next.inDays, L),
        }),
      )}</div>`,
    );
  }
  return cardHtml('stats', title, out.join(''));
}

// --- Bisherige Übersicht (Schalter 5) ----------------------------------------------------

function legacyDashboardHtml(model, indices, { todayIso, L, legacy }) {
  const upcoming = upcomingEventOccurrences(model.entries, indices, todayIso, 10, legacy);
  const milestones = upcomingEventMilestones(
    model.entries,
    indices,
    todayIso,
    DASHBOARD_MILESTONE_HORIZON,
  );
  const cats = categoryCounts(model.entries, indices);
  const out = ['<div class="pev-dashboard">'];

  out.push('<div class="pev-dash-section">');
  out.push(`<div class="pev-dash-title">${escapeHtml(L('events.dashboard.upcoming'))}</div>`);
  if (upcoming.length === 0) {
    out.push(`<div class="pev-dash-empty">${escapeHtml(L('events.dashboard.empty'))}</div>`);
  }
  for (const u of upcoming) {
    out.push(
      '<div class="pev-dash-item">' +
        `<span class="pev-dash-date">${escapeHtml(u.dateIso)}</span>` +
        eventChipHtml(model, u.index) +
        `<span class="pev-dash-in">${escapeHtml(countdownLabel(u.inDays, L))}</span></div>`,
    );
  }
  out.push('</div>');

  out.push('<div class="pev-dash-section">');
  out.push(`<div class="pev-dash-title">${escapeHtml(L('events.dashboard.milestones'))}</div>`);
  if (milestones.length === 0) {
    out.push(
      `<div class="pev-dash-empty">${escapeHtml(
        L('events.dashboard.noMilestones').replace('{n}', String(DASHBOARD_MILESTONE_HORIZON)),
      )}</div>`,
    );
  }
  for (const m of milestones) {
    const when = m.inDays === 0 ? L('events.dashboard.reached') : countdownLabel(m.inDays, L);
    out.push(
      '<div class="pev-dash-item">' +
        `<span class="pev-milestone-badge">★ ${escapeHtml(composeMilestoneText(m, L))}</span>` +
        eventChipHtml(model, m.index) +
        `<span class="pev-dash-in">${escapeHtml(when)}</span></div>`,
    );
  }
  out.push('</div>');

  out.push('<div class="pev-dash-section">');
  out.push(`<div class="pev-dash-title">${escapeHtml(L('events.dashboard.categories'))}</div>`);
  out.push('<div class="pev-dash-cats">');
  for (const c of cats) {
    const label =
      c.category === '' ? L('events.category.none') : L(`events.category.${c.category}`);
    const catAttr = EVENT_CATEGORIES.includes(c.category) ? ` data-ev-cat="${c.category}"` : '';
    out.push(
      `<span class="pev-dash-cat"><span class="pev-badge"${catAttr}>${escapeHtml(label)}</span>` +
        `<span class="pev-dash-count">${c.count}</span></span>`,
    );
  }
  out.push('</div></div>');

  out.push('</div>');
  return out.join('');
}

// --- Einstieg ----------------------------------------------------------------------------

// Übersicht des Blocks. `indices` ist die gefilterte Menge; sie wirkt nur mit
// Schalter 5, sonst rechnet die Übersicht über alle Einträge (Regel 2).
function buildEventsDashboardHtml(model, indices, { todayIso, L, lang, legacy } = {}) {
  const today = todayIso || localTodayIso();
  const stand = legacy || {};
  if (stand.dashboard) return legacyDashboardHtml(model, indices, { todayIso: today, L, legacy });
  return (
    '<div class="pev-dashboard pev-dash-cards">' +
    upcomingCard(model, today, L, lang, legacy) +
    recentCard(model, today, L, legacy) +
    milestonesCard(model, today, L, lang, legacy) +
    statsCard(model, today, L, lang, legacy) +
    '</div>'
  );
}

module.exports = { buildEventsDashboardHtml, DASHBOARD_MILESTONE_HORIZON };
