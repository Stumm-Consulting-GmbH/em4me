// 4T-003286 (Epic 3E-000504, Story 4S-000374): Aufbereitung der Übersicht
// (Dashboard) des Ereignis-Blocks. Maßstab ist die Referenz-Analyse
// «Ereignisse», Abschnitt 7.5: vier Kacheln «Anstehend», «Kürzlich vergangen»,
// «Meilensteine» und «Statistiken», gerechnet über alle Einträge des Blocks;
// Filter wirken hier nicht (Regel 2).
//
// Reine Funktionen, prozess-neutral wie der Kern (kein Electron, kein DOM).
// Drei Befunde des Vorbilds sind bewusst nicht nachgebaut: Ein Jahrestag heute
// steht unter «Heute» (Regeln 5 und 7), der letzte Tag des Fensters zählt mit
// (Regel 5), und ein runder Jahrestag, der im laufenden Jahr noch bevorsteht,
// erscheint (Regel 12).
'use strict';

const {
  EVENT_CATEGORIES,
  addDaysIso,
  addMonthsClamped,
  anniversaryParts,
  daysBetweenParts,
  mondayOfParts,
  nextOccurrence,
  parseIsoDate,
  toIso,
} = require('./events-core.js');
const { categoryCounts } = require('./events-views.js');

// Fenster in Tagen: «Anstehend», «Kürzlich vergangen» und «Nächstes» der
// Statistik (Regeln 5, 11 und 13).
const DASHBOARD_UPCOMING_DAYS = 30;
const DASHBOARD_RECENT_DAYS = 7;
const DASHBOARD_NEXT_DAYS = 365;
// Meilensteine: Blick in Jahren, höchste Anzahl und die runden Werte (Regel 12).
const DASHBOARD_MILESTONE_YEARS = 10;
const DASHBOARD_MILESTONE_LIMIT = 10;
const DASHBOARD_YEAR_MILESTONES = [10, 18, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 100];
const DASHBOARD_DAY_MILESTONES = [100, 500, 1000, 2000, 3000, 5000, 10000];
// Symbol je Kategorie; ohne und mit unbekannter Kategorie steht keines (Regel 3).
const EVENT_CATEGORY_SYMBOLS = Object.freeze({
  geburtstag: '🎂',
  todestag: '🕯️',
  jahrestag: '💍',
  jubilaeum: '🎉',
  projekt: '📌',
  termin: '📅',
  erinnerung: '🔔',
  sonstiges: '📝',
});

function eventCategorySymbol(category) {
  const cat = String(category || '').trim();
  return EVENT_CATEGORIES.includes(cat) ? EVENT_CATEGORY_SYMBOLS[cat] || '' : '';
}

// Alter am gezeigten Vorkommen: Jahr des Vorkommens minus Ursprungsjahr, nur
// bei wiederkehrenden Einträgen und nur über null (Regel 9).
function ageAt(entry, date, occIso) {
  if (!entry.recurring) return 0;
  const age = parseIsoDate(occIso).y - date.y;
  return age > 0 ? age : 0;
}

// Gruppe eines anstehenden Tages (Regel 6): heute, sonst laufende Woche von
// Montag bis Sonntag, sonst laufender Kalendermonat, sonst später. Ein Tag der
// laufenden Woche im nächsten Monat zählt zur Woche.
function upcomingGroup(today, day) {
  if (daysBetweenParts(today, day) === 0) return 'today';
  const sunday = addDaysIso(toIso(mondayOfParts(today)), 6);
  if (toIso(day) <= sunday) return 'week';
  if (day.y === today.y && day.m === today.m) return 'month';
  return 'later';
}

// «Anstehend»: wirksamer Tag von heute bis heute plus `days` Tage, beide
// einschließlich, aufsteigend. Wirksam ist bei einem wiederkehrenden Eintrag
// das nächste Vorkommen ab heute, sonst der Zeitpunkt; bei einer Spanne zählt
// nur der Beginn (Regeln 4 und 5).
// Ergebnis: [{ index, dateIso, inDays, age, group }].
function dashboardUpcoming(entries, todayIso, legacy, days = DASHBOARD_UPCOMING_DAYS) {
  const today = parseIsoDate(todayIso);
  if (!today) return [];
  const out = [];
  (entries || []).forEach((e, index) => {
    const date = e ? parseIsoDate(e.date) : null;
    if (!date) return;
    let dateIso = toIso(date);
    if (e.recurring) {
      const occ = nextOccurrence(dateIso, todayIso, legacy);
      if (!occ) return;
      dateIso = occ.dateIso;
    }
    const day = parseIsoDate(dateIso);
    const inDays = daysBetweenParts(today, day);
    if (inDays < 0 || inDays > days) return;
    out.push({
      index,
      dateIso,
      inDays,
      age: ageAt(e, date, dateIso),
      group: upcomingGroup(today, day),
    });
  });
  out.sort((a, b) => a.inDays - b.inDays || a.index - b.index);
  return out;
}

// «Kürzlich vergangen»: Zeitpunkt, bei wiederkehrenden Einträgen das jüngste
// Vorkommen, in den letzten `days` Tagen vor heute; das jüngste zuerst
// (Regel 11). Ein Vorkommen liegt nie vor dem Ursprung.
// Ergebnis: [{ index, dateIso, daysAgo, age }].
function dashboardRecent(entries, todayIso, legacy, days = DASHBOARD_RECENT_DAYS) {
  const today = parseIsoDate(todayIso);
  if (!today) return [];
  const fromIso = addDaysIso(toIso(today), -days);
  const out = [];
  (entries || []).forEach((e, index) => {
    const date = e ? parseIsoDate(e.date) : null;
    if (!date) return;
    let dateIso = toIso(date);
    if (e.recurring) {
      // Das erste Vorkommen ab dem Beginn des Fensters; liegt es vor heute,
      // ist es das jüngste vergangene.
      const occ = nextOccurrence(dateIso, fromIso, legacy);
      if (!occ) return;
      dateIso = occ.dateIso;
    }
    const daysAgo = daysBetweenParts(parseIsoDate(dateIso), today);
    if (daysAgo < 1 || daysAgo > days) return;
    out.push({ index, dateIso, daysAgo, age: ageAt(e, date, dateIso) });
  });
  out.sort((a, b) => a.daysAgo - b.daysAgo || a.index - b.index);
  return out;
}

// «Meilensteine» der nächsten Jahre (Regel 12), aufsteigend nach ihrem Tag,
// höchstens `limit`:
// - Jahres-Meilensteine nur wiederkehrender Einträge: der runde Jahrestag
//   (kind 'year', value = Zahl der Jahre). inYears ist der Abstand in
//   Jahren, gerundet, höchstens `years`, und null für einen Jahrestag in
//   weniger als einem vollen Jahr; anders als im Vorbild, das Kalenderjahre
//   zählt und zwei Wochen über den Jahreswechsel «in 1 Jahr» nennt (Abnahme vom
//   2026-12-24). Gezeigt wird bis zum Abstand von `years` Kalenderjahren.
// - Tages-Meilensteine aller Einträge mit Zeitpunkt: der Tag, an dem der runde
//   Tageswert seit dem Zeitpunkt erreicht ist (kind 'days'); gezeigt wird bis
//   zu 365 Tagen je Jahr des Blicks und nicht über den Tag in `years` Jahren
//   hinaus.
// Ein heute erreichter Meilenstein gehört dazu (inDays 0), ein vergangener nie.
// Ergebnis: [{ index, kind, value, dateIso, inDays, inYears }].
function dashboardMilestones(
  entries,
  todayIso,
  legacy,
  { years = DASHBOARD_MILESTONE_YEARS, limit = DASHBOARD_MILESTONE_LIMIT } = {},
) {
  const today = parseIsoDate(todayIso);
  if (!today) return [];
  const untilIso = toIso(addMonthsClamped(today, years * 12));
  const out = [];
  const push = (index, kind, value, day) => {
    if (!day) return;
    const dateIso = toIso(day);
    const inDays = daysBetweenParts(today, day);
    const calendarYears = day.y - today.y;
    const beforeDay = day.m < today.m || (day.m === today.m && day.d < today.d);
    const fullYears = beforeDay ? calendarYears - 1 : calendarYears;
    const inYears = fullYears < 1 ? 0 : Math.min(years, Math.round(inDays / 365.25));
    if (inDays < 0) return;
    if (kind === 'year' ? calendarYears > years : inDays > years * 365 || dateIso > untilIso)
      return;
    out.push({ index, kind, value, dateIso, inDays, inYears });
  };
  (entries || []).forEach((e, index) => {
    const date = e ? parseIsoDate(e.date) : null;
    if (!date) return;
    if (e.recurring) {
      for (const m of DASHBOARD_YEAR_MILESTONES) {
        push(index, 'year', m, anniversaryParts(date, m, legacy));
      }
    }
    const dateIso = toIso(date);
    for (const d of DASHBOARD_DAY_MILESTONES) {
      push(index, 'days', d, parseIsoDate(addDaysIso(dateIso, d)));
    }
  });
  out.sort(
    (a, b) =>
      (a.dateIso < b.dateIso ? -1 : a.dateIso > b.dateIso ? 1 : 0) ||
      a.index - b.index ||
      a.value - b.value,
  );
  return out.slice(0, limit);
}

// «Statistiken» (Regel 13): Gesamtzahl aller Einträge, Anzahl je Kategorie in
// fester Reihenfolge mit der größten Anzahl als Maß der Balken, der Eintrag
// mit dem frühesten Zeitpunkt und der nächste anstehende im Fenster von
// `nextDays` Tagen.
// Ergebnis: { total, categories: [{ category, count }], max, oldest: { index,
// dateIso } | null, next: { index, dateIso, inDays } | null }.
function dashboardStats(entries, todayIso, legacy, nextDays = DASHBOARD_NEXT_DAYS) {
  const list = entries || [];
  const categories = categoryCounts(
    list,
    list.map((_, i) => i),
  );
  let oldest = null;
  list.forEach((e, index) => {
    const date = e ? parseIsoDate(e.date) : null;
    if (!date) return;
    const dateIso = toIso(date);
    if (!oldest || dateIso < oldest.dateIso) oldest = { index, dateIso };
  });
  const first = dashboardUpcoming(list, todayIso, legacy, nextDays)[0];
  return {
    total: list.length,
    categories,
    max: categories.reduce((m, c) => Math.max(m, c.count), 0),
    oldest,
    next: first ? { index: first.index, dateIso: first.dateIso, inDays: first.inDays } : null,
  };
}

module.exports = {
  DASHBOARD_UPCOMING_DAYS,
  DASHBOARD_RECENT_DAYS,
  DASHBOARD_NEXT_DAYS,
  DASHBOARD_MILESTONE_YEARS,
  DASHBOARD_MILESTONE_LIMIT,
  DASHBOARD_YEAR_MILESTONES,
  DASHBOARD_DAY_MILESTONES,
  EVENT_CATEGORY_SYMBOLS,
  eventCategorySymbol,
  dashboardUpcoming,
  dashboardRecent,
  dashboardMilestones,
  dashboardStats,
};
