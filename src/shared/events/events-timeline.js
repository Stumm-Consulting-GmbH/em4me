// 4T-003285 (Epic 3E-000504, Story 4S-000374): Aufbereitung der Zeitachse des
// Ereignis-Blocks. Maßstab ist die Referenz-Analyse «Ereignisse», Abschnitt
// 7.4: Bereich aus ganzen Monaten, Position eines Tages in Prozent der Breite,
// Punkte für einzelne Termine und jährliche Vorkommen, Balken für Spannen und
// deren Verteilung auf Spuren.
//
// Reine Funktionen über der gefilterten Index-Menge, prozess-neutral wie der
// Kern (kein Electron, kein DOM). Geladen werden der Kern und aus der
// Ansichts-Schicht allein die Regeln, wann ein Eintrag jährlich wiederkehrt
// und wann sein Ende gilt; sie stehen damit an einer Stelle.
'use strict';

const {
  addMonthsClamped,
  daysInMonth,
  nextOccurrence,
  parseIsoDate,
  toIso,
} = require('./events-core.js');
const { repeatsYearly, validEnd } = require('./events-views.js');

// Wählbare Zeiträume in Monaten und die Vorgabe (Regel 1).
const TIMELINE_ZOOMS = [3, 6, 12];
const TIMELINE_ZOOM_DEFAULT = 6;
// Mindest-Breiten eines Balkens in Prozent: gerechnet und gezeichnet (Regel 8).
const TIMELINE_BAR_MIN = 1;
const TIMELINE_BAR_DRAW_MIN = 2;
// Abstand in Prozentpunkten, den ein Balken in seiner Spur nach sich frei hält
// (Regel 10).
const TIMELINE_TRACK_GAP = 1;

function round(value) {
  return Math.round(value * 1000) / 1000;
}

// Wirksamer Zeitraum: einer der wählbaren Werte, sonst die Vorgabe.
function timelineMonths(value) {
  const n = Number(value);
  return TIMELINE_ZOOMS.includes(n) ? n : TIMELINE_ZOOM_DEFAULT;
}

// Monatserster, um ganze Monate verschoben.
function monthStart(parts, deltaMonths) {
  return toIso(addMonthsClamped({ y: parts.y, m: parts.m, d: 1 }, deltaMonths));
}

// Start nach «Heute» und beim ersten Zeigen: der Monatserste des laufenden
// Monats minus der halben Dauer, abgerundet (Regel 5). Der Start mit Uhrzeit
// aus Regel 9 ist ein Befund des Vorbilds und wird nicht nachgebaut.
function timelineHomeStart(todayIso, months) {
  const today = parseIsoDate(todayIso);
  if (!today) return null;
  return monthStart(today, -Math.floor(timelineMonths(months) / 2));
}

// «Früher» und «Später»: Start um ganze Monate verschieben (Regel 5).
function timelineShiftStart(startIso, deltaMonths) {
  const start = parseIsoDate(startIso);
  return start ? monthStart(start, deltaMonths) : null;
}

// Achse eines Zeitraums: Monatsspalten vom Monatsersten des Startmonats bis
// zum letzten Tag des letzten Monats (Regel 3). Der laufende Monat ist
// gekennzeichnet, das Jahr steht an einer Spalte, deren Jahr vom Startjahr
// abweicht (Regel 6). Ohne gültigen Start gilt der Start nach «Heute».
function timelineAxis(startIso, months, todayIso) {
  const count = timelineMonths(months);
  const today = parseIsoDate(todayIso);
  const start = parseIsoDate(startIso) || parseIsoDate(timelineHomeStart(todayIso, count));
  if (!start) return null;
  const first = { y: start.y, m: start.m, d: 1 };
  const columns = [];
  for (let i = 0; i < count; i++) {
    const col = addMonthsClamped(first, i);
    columns.push({
      y: col.y,
      monthIndex: col.m - 1,
      days: daysInMonth(col.y, col.m),
      current: !!today && today.y === col.y && today.m === col.m,
      showYear: col.y !== first.y,
    });
  }
  const last = columns[count - 1];
  const axis = {
    months: count,
    startIso: toIso(first),
    endIso: toIso({ y: last.y, m: last.monthIndex + 1, d: last.days }),
    columns,
    todayPct: null,
  };
  if (today && toIso(today) >= axis.startIso && toIso(today) <= axis.endIso) {
    axis.todayPct = timelinePosition(axis, toIso(today));
  }
  return axis;
}

// Position eines Tages in Prozent der Achsen-Breite: Monatsindex ab dem
// Startmonat plus Anteil des Tages am Monat, mal Monatsbreite; davor 0, danach
// 100 (Regel 8).
function timelinePosition(axis, iso) {
  const day = parseIsoDate(iso);
  if (!day) return 0;
  const dayIso = toIso(day);
  if (dayIso < axis.startIso) return 0;
  if (dayIso > axis.endIso) return 100;
  const first = axis.columns[0];
  const index = (day.y - first.y) * 12 + (day.m - 1 - first.monthIndex);
  const share = (day.d - 1) / daysInMonth(day.y, day.m);
  return round(((index + share) * 100) / axis.months);
}

// Breite eines Tages im Monat des genannten Tages, in Prozent der Achse.
function dayWidth(axis, iso) {
  const day = parseIsoDate(iso);
  return 100 / axis.months / daysInMonth(day.y, day.m);
}

// Einträge der Zeitachse (Regeln 7, 8 und 10). Punkte: ein einzelner Termin im
// Bereich und das erste Vorkommen eines jährlich wiederkehrenden Eintrags ab
// dem Start, sofern es im Bereich liegt; alle liegen in Spur 0 und dürfen sich überdecken. Balken: jede
// Spanne, die den Bereich berührt, auf ihn begrenzt; nach Beginn aufsteigend
// in die erste Spur gelegt, deren Ende nicht hinter ihrem linken Rand liegt.
// Gibt es Punkte, beginnen die Balken bei Spur 1.
//
// Ergebnis: { markers: [{ index, dateIso, leftPct }], bars: [{ index, startIso,
// endIso, leftPct, widthPct, drawLeftPct, drawWidthPct, track }], tracks }.
// startIso und endIso eines Balkens sind die unbegrenzten Tage des Eintrags.
function timelineItems(entries, indices, axis, legacy) {
  const markers = [];
  const bars = [];
  if (!axis) return { markers, bars, tracks: 0 };
  for (const index of indices || []) {
    const e = entries[index];
    const date = e ? parseIsoDate(e.date) : null;
    if (!date) continue;
    const dateIso = toIso(date);
    const end = validEnd(e, date);
    if (end) {
      const endIso = toIso(end);
      if (dateIso > axis.endIso || endIso < axis.startIso) continue;
      const from = dateIso < axis.startIso ? axis.startIso : dateIso;
      const to = endIso > axis.endIso ? axis.endIso : endIso;
      const leftPct = timelinePosition(axis, from);
      const widthPct = round(
        Math.max(timelinePosition(axis, to) - leftPct + dayWidth(axis, to), TIMELINE_BAR_MIN),
      );
      // Gezeichnet mindestens zwei Prozent breit und nie über den rechten
      // Rand hinaus.
      const drawWidthPct = Math.max(widthPct, TIMELINE_BAR_DRAW_MIN);
      const drawLeftPct = round(Math.min(leftPct, 100 - drawWidthPct));
      bars.push({
        index,
        startIso: dateIso,
        endIso,
        leftPct,
        widthPct,
        drawLeftPct,
        drawWidthPct,
        track: 0,
      });
      continue;
    }
    if (repeatsYearly(e, date)) {
      // Das erste Vorkommen ab dem Start; liegt es hinter dem Bereich, fehlt
      // der Eintrag.
      const occ = nextOccurrence(dateIso, axis.startIso, legacy);
      if (occ && occ.dateIso <= axis.endIso) {
        markers.push({ index, dateIso: occ.dateIso, leftPct: timelinePosition(axis, occ.dateIso) });
      }
      continue;
    }
    if (dateIso >= axis.startIso && dateIso <= axis.endIso) {
      markers.push({ index, dateIso, leftPct: timelinePosition(axis, dateIso) });
    }
  }
  markers.sort((a, b) => a.leftPct - b.leftPct || a.index - b.index);
  bars.sort((a, b) => (a.startIso < b.startIso ? -1 : a.startIso > b.startIso ? 1 : 0));
  const firstBarTrack = markers.length > 0 ? 1 : 0;
  const trackEnds = [];
  for (const bar of bars) {
    let slot = trackEnds.findIndex((endPct) => bar.leftPct >= endPct);
    if (slot < 0) slot = trackEnds.length;
    trackEnds[slot] = bar.leftPct + bar.widthPct + TIMELINE_TRACK_GAP;
    bar.track = firstBarTrack + slot;
  }
  const tracks = bars.length > 0 ? firstBarTrack + trackEnds.length : markers.length > 0 ? 1 : 0;
  return { markers, bars, tracks };
}

module.exports = {
  TIMELINE_ZOOMS,
  TIMELINE_ZOOM_DEFAULT,
  timelineMonths,
  timelineHomeStart,
  timelineShiftStart,
  timelineAxis,
  timelinePosition,
  timelineItems,
};
