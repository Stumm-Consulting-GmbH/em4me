// 4T-000542 (Epic 3E-000097): Kalender-Kern — Definitions-Modell und Rechen-Achse
// benutzerdefinierter Kalender-Systeme (Fantasie-Kalender, reale Nicht-West-
// Kalender). Prozess-neutral (kein DOM, kein Electron; Muster journal-core.js):
// Main (Bereichs-Ablage) und Renderer (Einstellungen, Picker, Wert-Syntax)
// laden dasselbe Modul. Alle anderen Kalender-Tasks konsumieren nur diese API.
//
// Sektions-Schema (Sektion `calendarSystems` der Area_Settings.mdda):
//   calendarSystems: {
//     blocks: [{
//       id            stabile Kennung (eindeutig; Persistenz-Schlüssel)
//       name          Anzeige-Name (Default: id)
//       calendars: [{
//         id          stabile Kennung (eindeutig im Block)
//         name        Anzeige-Name (Default: id); Bezugsname der Wert-Syntax
//         levels      Rechen-Wirbelsäule, KLEINSTE Ebene zuerst; pro Ebene:
//                       id, name, section (benannter Ebenen-Bereich, z.B.
//                       „Zeit"/„Datum"), start (Anzeige-Nummer der ersten
//                       Position, Default 1), names (optionale Namens-Liste
//                       der Positionen, z.B. Monatsnamen) und rel (Beziehung
//                       zur nächst-kleineren Ebene; entfällt bei Ebene 0):
//                         { type: 'factor',  count }            fester Faktor
//                         { type: 'lengths', table: [n, …] }    Längen-Tabelle
//                         { type: 'leap',    count, rules: [{ cycle }, …],
//                           targetIndex, extra }                Schalt-Regel
//                         { type: 'leap',    count, pattern: { cycle,
//                           years: [n, …] }, targetIndex, extra }
//                                            Schaltjahr-Muster (4T-002001,
//                                            Epic 3E-000307; Rechnung und
//                                            Regeln in calendar-leap.js)
//                       Schalt-Regeln sind geschachtelte Zyklen mit
//                       „letzter Treffer entscheidet"-Semantik (alle 4,
//                       außer alle 100, außer alle 400: gerader Regel-Index
//                       = Schalt-Instanz); targetIndex benennt die verlängerte
//                       Einheit (Kind-Position), extra die Verlängerung in
//                       Einheiten der Enkel-Ebene.
//         cycles      eigenständige Zyklen (Woche): { id, name, of (Ebenen-id
//                       der Basis), length, names, anchor: { tuple (Datums-
//                       Segmente), position }, numbering: { ruleIndex } | null }.
//                       Nummerierung generisch nach der Donnerstags-Regel: der
//                       Zyklus gehört zu dem „Jahr", in dem sein ruleIndex-ter
//                       Tag liegt; Zählung ab 1 je Jahr.
//         groups      abgeleitete Gruppierungen (Quartal): { id, name, of
//                       (Ebenen-id), size, names } — rein rechnerisch.
//         epochs      geordnet alt → neu: { name, abbr, start }. Erste Epoche
//                       start = null (offen in die Vergangenheit, rückwärts
//                       zählend), alle weiteren mit Datums-Segmenten (ohne
//                       Zeit-Anteil, oberstes Segment in interner Jahres-
//                       Zählung); letzte Epoche offen in die Zukunft. Grenzen
//                       nahtlos per Konstruktion (Ende = Start der nächsten);
//                       Jahres-Zählung je Epoche ab 1, kein Jahr 0.
//         alwaysWriteEpoch  optional, nur als true vorhanden (4T-001999, Epic
//                       3E-000307): die kanonische Form schreibt das Epochen-
//                       Kürzel auch in der letzten Epoche, damit gespeicherte
//                       Werte ihre Bedeutung behalten, wenn später eine
//                       Epoche nachgetragen wird. Ohne Feld gilt die Regel
//                       „Kürzel nur außerhalb der letzten Epoche"; eine
//                       abgeleitete Zeitrechnung trägt es nie.
//         blockAnchor Kalender-Zeitpunkt (volles Tupel), der auf Block-Achse 0
//                       liegt (Default: Jahr 0, alle Segmente minimal); fehlt
//                       bei einer Zeitrechnung mit Jahres-Struktur ohne
//                       Anker-Datum (4T-002363: Bezugspunkt ist dann der
//                       Ursprung ihrer eigenen Achse, anchorAxisOf)
//         blockScale  { num, den } — Dauer der kleinsten Einheit in Block-
//                       Achsen-Einheiten (Default 1/1); affine Abbildung
//                       Kalender-Achse → Block-Achse (Anker plus Skala)
//       }, …]
//     }, …]
//   }
//
// Struktur-Regeln der Wirbelsäule (Verletzung = Kalender defekt und entfällt):
// höchstens EINE Längen-Tabellen-Ebene und höchstens EINE Schalt-Ebene; die
// Schalt-Ebene braucht Kind und Enkel (Index ≥ 2) und sitzt, wenn eine
// Längen-Ebene existiert, direkt über ihr; der count der Ebene über einer
// Längen-Ebene ist ein Vielfaches der Tabellen-Länge; alle übrigen Ebenen
// sind Faktor-Ebenen. Der Ebenen-Bereich der kleinsten Ebene bildet als
// zusammenhängender Präfix den Zeit-Teil (Doppelpunkt-Syntax), sofern mehr
// als ein Bereich existiert; Epochen-Grenzen liegen auf dem Datums-Teil.
//
// Tupel-Konvention: Array in Anzeige-Reihenfolge (GRÖSSTE Ebene zuerst),
// Segment-Werte in Anzeige-Nummerierung der Ebene (start-basiert); das
// oberste Segment ist die interne fortlaufende Jahres-Zahl (ganze Zahl,
// Jahr 0 intern erlaubt) — die Epochen-Abbildung (Anzeige-Jahr ab 1) liegt
// ausschließlich in epochOf/formatTuple/parseCanonical.
//
// Achsen-Arithmetik in BigInt (Task-Entscheidung nach Messung): Number ist
// nur bis 2^53 exakt; bei Sekunden-Basis sind das ≈ 285 Mio. Jahre, und die
// Umrechnungs-Zwischenprodukte (Achse × Skalen-Zähler) kippen schon bei
// wenigen Tausend Jahren. BigInt rechnet exakt, Achsen-Werte werden nie
// persistiert (gespeichert werden Tupel/Strings), Performance im Picker-/
// Badge-Maßstab unkritisch. Tupel-Segmente bleiben Numbers; das oberste
// Segment ist auf ±2^53 begrenzt (axisToTuple liefert sonst null).
// Umrechnung zwischen Parallel-Kalendern immer über die Block-Achse mit
// EINER deterministischen Floor-Rundung (zur kleineren Achsen-Position, auch
// im Negativen) auf die kleinste Ziel-Ebene.
//
// Normalisierung ist tolerant nach dem Fehler-Isolations-Muster der
// Bereichsdatei (Vorbild normalizeJournalsConfig): defekte Blöcke/Kalender/
// Zyklen/Gruppen/Epochen entfallen einzeln, der Rest bleibt nutzbar; eine
// defekte oder fehlende Sektion wirkt wie nicht konfiguriert (null).
// Die Arithmetik-Funktionen erwarten normalisierte Kalender-Objekte.
//
// Fehler-Codes: validateTuple → segmentCount | segmentType | segmentRange |
// epochUnknown | epochMismatch | calendar | unknown (4T-002363: Jahr außerhalb
// des Geltungs-Zeitraums einer Tafel, «nicht bekannt»); parseCanonical zusätzlich
// malformed | yearZero; convertInBlock zusätzlich unknownCalendar | outOfRange.
'use strict';

// 4T-002001 (Epic 3E-000307): Schalt-Regel (Teilbarkeits-Kette oder Muster)
// in einem eigenen Blatt-Modul; es lädt nichts aus diesem Ordner.
const { normalizeLeapRule, leapRuleInfo, isLeapYear, leapsBefore } = require('./calendar-leap.js');
// 4T-002363 (Epic 3E-000333): Jahres-Struktur je Jahr (Regel oder Tafel) als
// Blatt-Modul; der Kern trägt an den Fundstellen nur die Weichen dorthin.
const yearlyApi = require('./calendar-yearly.js');
// 4T-002445 (Epic 3E-000377): Zählung einer Ableitung auf Jahres-Struktur (Blatt-Modul).
const anniversaryApi = require('./calendar-anniversary.js');
// 4T-002363: Wert-Syntax im Dokument als eigene Fachlichkeit (weitergereicht).
const { parseCalendarValueRaw, findCalendarValues } = require('./calendar-value-syntax.js');

const MAX_SAFE = Number.MAX_SAFE_INTEGER;

// Kompilierte Rechen-Daten je normalisiertem Kalender-Objekt (BigInt-Tabellen,
// Epochen-Achsen, Zyklus-Anker); WeakMap, damit verworfene Konfigurationen
// nicht gehalten werden.
const COMPILED = new WeakMap();

function cleanString(v) {
  return typeof v === 'string' ? v.trim() : '';
}

function isInt(v) {
  return Number.isSafeInteger(v);
}

function isPosInt(v) {
  return Number.isSafeInteger(v) && v >= 1;
}

// --- BigInt-Grundrechnung (alle Teiler sind positiv) -------------------------------

function floorDiv(a, b) {
  let q = a / b;
  if (a % b !== 0n && a < 0n) q -= 1n;
  return q;
}

function floorMod(a, b) {
  return a - floorDiv(a, b) * b;
}

function toSafeNumber(v) {
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
}

// 4T-002191 (Epic 3E-000353): Ein Teil der Text-Schreibweise ist jede
// Ziffernfolge, deren Wert eine sichere ganze Zahl ist, dieselbe Grenze wie
// im Modell (isInt) und in der Pflege. Bis dahin las das Einlesen höchstens
// fünfzehn Ziffern, schrieb aber sechzehnstellige Werte, die es dann nicht
// wieder las. Darüber bleibt der Teil ungültig (null), weil er nicht mehr
// genau darstellbar wäre.
function readDigits(text) {
  return /^\d+$/.test(text) ? toSafeNumber(text) : null;
}

// --- Normalisierung ----------------------------------------------------------------

function normalizeRel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.type === 'yearly' || raw.type === 'byYear') return yearlyApi.normalizeYearlyRel(raw);
  if (raw.type === 'factor') {
    return isPosInt(raw.count) ? { type: 'factor', count: raw.count } : null;
  }
  if (raw.type === 'lengths') {
    if (!Array.isArray(raw.table) || raw.table.length === 0) return null;
    if (!raw.table.every((n) => isPosInt(n))) return null;
    return { type: 'lengths', table: raw.table.slice() };
  }
  if (raw.type === 'leap') {
    // 4T-002001 (Epic 3E-000307): Regel-Teil (Teilbarkeits-Kette oder Muster,
    // genau eines) aus dem Schalt-Modul; die Feld-Reihenfolge bleibt.
    const rule = normalizeLeapRule(raw);
    if (!rule || !isPosInt(raw.count) || !isPosInt(raw.extra)) return null;
    if (!isInt(raw.targetIndex) || raw.targetIndex < 0 || raw.targetIndex >= raw.count) {
      return null;
    }
    return {
      type: 'leap',
      count: raw.count,
      ...rule,
      targetIndex: raw.targetIndex,
      extra: raw.extra,
    };
  }
  return null;
}

// 4T-002205 (Epic 3E-000338, A7): Jeder Eintrag einer Namens-Liste steht für
// sich — ein leerer (oder kein Text) heißt «unbenannt» und wird als null
// geführt, damit jede Anzeige wie bei einer fehlenden Stelle auf die Zahl
// zurückfällt; früher verwarf ein einziger leerer Eintrag die ganze Liste. Mit
// count wird die Liste auf die Zahl der Positionen gebracht (aufgefüllt oder
// beschnitten; Namen darüber entfallen als Regel des Modells). Eine Liste ohne
// jeden Namen bleibt keine Liste, damit eine Definition ohne Namen Zeichen für
// Zeichen unverändert bleibt.
function normalizeNames(raw, count = null) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const names = raw.map((n) => cleanString(n) || null);
  if (count !== null) names.length = count;
  const out = Array.from(names, (n) => n ?? null);
  return out.some((n) => n !== null) ? out : null;
}

// 4T-002205 (Epic 3E-000338): Zahl der Positionen einer Ebene je Instanz der
// Ebene darüber, sofern sie fest ist — der count einer Faktor- oder
// Schalt-Ebene (über einer Längen-Tabelle also Durchläufe mal Zeilen). Keine
// feste Zahl (null) hat die oberste Ebene, eine Ebene unter einer
// Längen-Tabelle und eine Ebene, deren Einheit eine Schalt-Verlängerung trägt
// (Enkel der Schalt-Ebene, Muster positionCount).
function levelPositionCount(levels, i) {
  if (yearlyApi.hasYearly(levels)) return yearlyApi.yearlyPositionCount(levels, i);
  const parent = levels[i + 1];
  if (!parent || !parent.rel || parent.rel.type === 'lengths') return null;
  const grand = levels[i + 2];
  if (grand && grand.rel && grand.rel.type === 'leap') return null;
  return parent.rel.count;
}

// 4T-001863 (Epic 3E-000307): Mehrzahl eines Einheiten-Namens (Ebene, Zyklus,
// Gruppierung) als optionales Feld. Es entsteht nur mit Inhalt, damit
// Definitionen ohne Mehrzahl Zeichen für Zeichen unverändert bleiben.
function pluralField(raw) {
  const namePlural = cleanString(raw);
  return namePlural === '' ? {} : { namePlural };
}

// 4T-001863 (Epic 3E-000307): Namens-Form zu einer Anzahl — genau eine Einheit
// trägt die Einzahl, jede andere Anzahl die Mehrzahl; ohne Mehrzahl gilt die
// Einzahl. Bewusst ohne Plural-Regeln der Sprache: zwei Nomen-Formen genügen.
function unitNameFor(unit, count) {
  if (!unit) return '';
  const plural = cleanString(unit.namePlural);
  return count === 1 || plural === '' ? unit.name : plural;
}

// Wirbelsäule normalisieren; null = Kalender strukturell defekt.
function normalizeLevels(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const levels = [];
  const seen = new Set();
  for (let i = 0; i < raw.length; i++) {
    const value = raw[i];
    if (!value || typeof value !== 'object') return null;
    const id = cleanString(value.id);
    if (id === '' || seen.has(id)) return null;
    seen.add(id);
    const rel = i === 0 ? null : normalizeRel(value.rel);
    if (i > 0 && !rel) return null;
    levels.push({
      id,
      name: cleanString(value.name) || id,
      ...pluralField(value.namePlural),
      section: cleanString(value.section),
      start: isInt(value.start) ? value.start : 1,
      names: normalizeNames(value.names),
      rel,
    });
  }
  if (!yearlyApi.checkYearlyLevels(levels)) return null;
  const top = levels.length - 1;
  let iLen = -1;
  let iLeap = -1;
  for (let i = 1; i <= top; i++) {
    const t = levels[i].rel.type;
    if (t === 'lengths') {
      if (iLen >= 0) return null;
      iLen = i;
    } else if (t === 'leap') {
      if (iLeap >= 0) return null;
      iLeap = i;
    }
  }
  if (iLeap >= 0) {
    if (iLeap < 2) return null;
    if (iLen >= 0 && iLeap !== iLen + 1) return null;
  }
  if (iLen >= 0 && iLeap >= 0 && iLen > iLeap) return null;
  if (iLen >= 0 && iLen < top) {
    // Der count der Ebene direkt über der Längen-Ebene muss die Tabelle in
    // ganzen Zyklen fassen (sonst wären Jahres-Längen positions-abhängig).
    if (levels[iLen + 1].rel.count % levels[iLen].rel.table.length !== 0) return null;
  }
  // Ebenen-Bereich der kleinsten Ebene: zusammenhängender Präfix, keine
  // Wiederaufnahme weiter oben (sonst wäre der Zeit-Teil mehrdeutig).
  const sec0 = levels[0].section;
  let prefixLen = 0;
  while (prefixLen < levels.length && levels[prefixLen].section === sec0) prefixLen++;
  for (let i = prefixLen; i < levels.length; i++) {
    if (levels[i].section === sec0) return null;
  }
  // 4T-002205 (Epic 3E-000338, A7): Namens-Listen erst hier auf die Zahl der
  // Positionen bringen, weil sie an der Beziehung der Ebene darüber hängt;
  // ohne feste Zahl bleibt die Liste, wie sie ist.
  for (let i = 0; i < levels.length; i++) {
    const count = levelPositionCount(levels, i);
    if (levels[i].names && count !== null) levels[i].names = normalizeNames(levels[i].names, count);
  }
  return levels;
}

// --- Kompilat (Rechen-Tabellen je Kalender) ----------------------------------------

function compileSafe(cal) {
  if (!cal || !Array.isArray(cal.levels) || cal.levels.length === 0) return null;
  let c = COMPILED.get(cal);
  if (c) return c;
  const levels = cal.levels;
  const top = levels.length - 1;
  const yearly = yearlyApi.compileYearly(levels);
  if (yearly === null) return null;
  let iLen = -1;
  let iLeap = -1;
  for (let i = 1; i <= top; i++) {
    if (levels[i].rel.type === 'lengths') iLen = i;
    else if (levels[i].rel.type === 'leap') iLeap = i;
  }
  const iIrrFirst = yearly ? top - 1 : iLen >= 0 ? iLen : iLeap >= 0 ? iLeap : levels.length;
  // Konstante Einheiten-Längen (Basis-Einheiten je Instanz) unterhalb der
  // ersten unregelmäßigen Ebene.
  const unitLen = new Array(levels.length).fill(null);
  unitLen[0] = 1n;
  for (let i = 1; i < iIrrFirst; i++) unitLen[i] = unitLen[i - 1] * BigInt(levels[i].rel.count);
  // Zeit-Teil: Präfix mit dem Ebenen-Bereich der kleinsten Ebene, sofern es
  // mehr als einen Bereich gibt (sonst ist alles Datums-Teil).
  const sec0 = levels[0].section;
  let prefixLen = 0;
  while (prefixLen < levels.length && levels[prefixLen].section === sec0) prefixLen++;
  const timeCount = prefixLen < levels.length ? prefixLen : 0;
  const dateCount = levels.length - timeCount;
  c = { levels, top, iLen, iLeap, iIrrFirst, unitLen, timeCount, dateCount, yearly };
  // „Jahres-Ebene" für Zyklus-Nummerierung: die Ebene, die die Unregelmäßig-
  // keit trägt (Schalt-Ebene, sonst Eltern der Längen-Ebene, sonst oberste).
  c.iYear = iLeap >= 0 ? iLeap : iLen >= 0 && iLen < top ? iLen + 1 : top;
  if (iLen >= 0) {
    const table = levels[iLen].rel.table;
    const prefixCounts = [0n];
    for (const n of table) prefixCounts.push(prefixCounts[prefixCounts.length - 1] + BigInt(n));
    c.lengthsInfo = {
      table,
      len: table.length,
      childUnit: unitLen[iLen - 1],
      prefixCounts,
      cycleUnits: prefixCounts[table.length] * unitLen[iLen - 1],
    };
  }
  if (iLeap >= 0) {
    const rel = levels[iLeap].rel;
    const rule = leapRuleInfo(rel);
    let yearBase;
    if (iLen >= 0) {
      const L = c.lengthsInfo;
      yearBase = BigInt(rel.count / L.len) * L.prefixCounts[L.len] * L.childUnit;
    } else {
      yearBase = BigInt(rel.count) * unitLen[iLeap - 1];
    }
    const extraLen = BigInt(rel.extra) * unitLen[iLeap - 2];
    const period = rule.period;
    const info = {
      count: rel.count,
      rule,
      targetIndex: rel.targetIndex,
      extra: rel.extra,
      yearBase,
      extraLen,
      period,
    };
    info.periodLen = period * yearBase + leapsBefore(rule, period) * extraLen;
    c.leapInfo = info;
  }
  // Stellen-Breiten der kanonischen Form: Ziffern des größten Anzeige-Werts
  // je Ebene (oberste Ebene bleibt ungepolstert).
  const widths = new Array(levels.length).fill(0);
  for (let i = 0; i < top; i++) {
    const parentRel = levels[i + 1].rel;
    let n = yearlyApi.yearlyWidthCount(yearly, i, parentRel);
    if (i + 2 <= top && levels[i + 2].rel.type === 'leap') n += levels[i + 2].rel.extra;
    widths[i] = String(Math.abs(levels[i].start + n - 1)).length;
  }
  c.widths = widths;
  COMPILED.set(cal, c);
  return c;
}

// --- Schalt-Rechnung ----------------------------------------------------------------
// 4T-002001 (Epic 3E-000307): Schaltjahr-Auskunft und Anzahl der Schaltjahre
// vor einem Jahr liegen im Schalt-Modul (calendar-leap.js), für beide Formen
// der Regel hinter einer Schnittstelle.

function isLeapY(c, Y) {
  return isLeapYear(c.leapInfo.rule, Y);
}

function yearStartAxis(c, Y) {
  const li = c.leapInfo;
  return Y * li.yearBase + leapsBefore(li.rule, Y) * li.extraLen;
}

// Start-Offset der Kind-Instanz pos innerhalb einer Schalt-Ebenen-Instanz
// (Basis-Einheiten); die Schalt-Verlängerung wirkt ab der Ziel-Position.
function childStartAxis(c, pos, leapYear) {
  const li = c.leapInfo;
  let u;
  if (c.iLen >= 0) {
    const L = c.lengthsInfo;
    const q = Math.floor(pos / L.len);
    const r = pos % L.len;
    u = (BigInt(q) * L.prefixCounts[L.len] + L.prefixCounts[r]) * L.childUnit;
  } else {
    u = BigInt(pos) * c.unitLen[c.iLeap - 1];
  }
  if (leapYear && pos > li.targetIndex) u += li.extraLen;
  return u;
}

// Jahres-Index zu einem Achsen-Wert: Schätzung über die exakte Perioden-Länge
// des Schalt-Zyklus, dann Klammer-Aufweitung und Binärsuche (yearStartAxis
// ist streng monoton; robust auch für extreme Schalt-Verlängerungen).
function findYear(c, axis) {
  const li = c.leapInfo;
  let lo = floorDiv(axis * li.period, li.periodLen);
  let step = 1n;
  while (yearStartAxis(c, lo) > axis) {
    lo -= step;
    step *= 2n;
  }
  let hi = lo;
  step = 1n;
  while (yearStartAxis(c, hi + 1n) <= axis) {
    hi += step;
    step *= 2n;
  }
  while (lo < hi) {
    const mid = floorDiv(lo + hi + 1n, 2n);
    if (yearStartAxis(c, mid) <= axis) lo = mid;
    else hi = mid - 1n;
  }
  return lo;
}

// --- Positions-Rechnung -------------------------------------------------------------

function posOf(c, levelIdx, tuple) {
  return tuple[c.top - levelIdx] - c.levels[levelIdx].start;
}

// Absoluter Instanz-Index der Ebene levelIdx seit dem Kalender-Nullpunkt;
// nur gültig, wenn alle Ebenen darüber count-basiert sind (Faktor/Schalt) —
// die Aufrufer steigen höchstens bis zur Längen-/Schalt-Ebene ab.
// 4T-002445: Bei Jahres-Struktur zählt die Quelle die Monate (Weiche).
function absAt(c, levelIdx, tuple) {
  if (c.yearly) return anniversaryApi.yearlyAbsAt(c, levelIdx, tuple);
  let v = BigInt(tuple[0]);
  for (let li = c.top - 1; li >= levelIdx; li--) {
    v = v * BigInt(c.levels[li + 1].rel.count) + BigInt(posOf(c, li, tuple));
  }
  return v;
}

// Anzahl der Positionen der Ebene levelIdx innerhalb ihrer Eltern-Instanz im
// Kontext des Tupels (Längen-Tabelle plus Schalt-Verlängerung); defensiv
// gegen unplausible höhere Segmente (Modulo-Klammerung).
function positionCount(c, levelIdx, tuple) {
  if (c.yearly) return yearlyApi.yearlyPositionCountAt(c, levelIdx, tuple);
  const parent = c.levels[levelIdx + 1];
  let n;
  if (parent.rel.type === 'lengths') {
    const L = c.lengthsInfo;
    let idx;
    if (levelIdx + 1 === c.top) {
      idx = Number(floorMod(BigInt(tuple[0]), BigInt(L.len)));
    } else {
      idx = ((posOf(c, levelIdx + 1, tuple) % L.len) + L.len) % L.len;
    }
    n = L.table[idx];
  } else {
    n = parent.rel.count;
  }
  if (levelIdx + 2 <= c.top && c.levels[levelIdx + 2].rel.type === 'leap') {
    const li = c.leapInfo;
    if (posOf(c, levelIdx + 1, tuple) === li.targetIndex && isLeapY(c, absAt(c, c.iLeap, tuple))) {
      n += li.extra;
    }
  }
  return n;
}

// --- Achsen-Arithmetik ---------------------------------------------------------------

function tupleToAxisUnchecked(c, tuple) {
  if (c.yearly) return yearlyApi.yearlyTupleToAxis(c, tuple);
  if (c.iLeap >= 0) {
    const Y = absAt(c, c.iLeap, tuple);
    const leapYear = isLeapY(c, Y);
    let axis = yearStartAxis(c, Y);
    const childIdx = c.iLeap - 1;
    axis += childStartAxis(c, posOf(c, childIdx, tuple), leapYear);
    for (let i = childIdx - 1; i >= 0; i--) {
      axis += BigInt(posOf(c, i, tuple)) * c.unitLen[i];
    }
    return axis;
  }
  if (c.iLen >= 0) {
    const L = c.lengthsInfo;
    const M = absAt(c, c.iLen, tuple);
    const q = floorDiv(M, BigInt(L.len));
    const r = Number(floorMod(M, BigInt(L.len)));
    let axis = (q * L.prefixCounts[L.len] + L.prefixCounts[r]) * L.childUnit;
    for (let i = c.iLen - 1; i >= 0; i--) {
      axis += BigInt(posOf(c, i, tuple)) * c.unitLen[i];
    }
    return axis;
  }
  let axis = BigInt(tuple[0]) * c.unitLen[c.top];
  for (let i = c.top - 1; i >= 0; i--) {
    axis += BigInt(posOf(c, i, tuple)) * c.unitLen[i];
  }
  return axis;
}

// Tupel → Achse (BigInt in Einheiten der kleinsten Ebene, Nullpunkt = Start
// des internen Jahres 0); null bei ungültigem Tupel.
function tupleToAxis(cal, tuple) {
  const c = compileSafe(cal);
  if (!c) return null;
  if (!validateTuple(cal, tuple).ok) return null;
  return tupleToAxisUnchecked(c, tuple);
}

// Achse → Tupel; null, wenn das oberste Segment ±2^53 verließe.
function axisToTuple(cal, axis) {
  const c = compileSafe(cal);
  if (!c) return null;
  if (typeof axis === 'number') {
    if (!Number.isSafeInteger(axis)) return null;
    axis = BigInt(axis);
  }
  if (typeof axis !== 'bigint') return null;
  if (c.yearly) return yearlyApi.yearlyAxisToTuple(c, axis);
  const segs = new Array(c.levels.length);
  const fillBelow = (fromIdx, remStart) => {
    let rem = remStart;
    for (let i = fromIdx; i >= 0; i--) {
      const p = floorDiv(rem, c.unitLen[i]);
      rem -= p * c.unitLen[i];
      segs[c.top - i] = Number(p) + c.levels[i].start;
    }
  };
  const fillAbove = (fromIdx, absStart) => {
    let above = absStart;
    for (let li = fromIdx; li < c.top; li++) {
      const cnt = BigInt(c.levels[li + 1].rel.count);
      segs[c.top - li] = Number(floorMod(above, cnt)) + c.levels[li].start;
      above = floorDiv(above, cnt);
    }
    const topSeg = toSafeNumber(above);
    if (topSeg === null) return false;
    segs[0] = topSeg;
    return true;
  };
  if (c.iLeap >= 0) {
    const Y = findYear(c, axis);
    const leapYear = isLeapY(c, Y);
    let rem = axis - yearStartAxis(c, Y);
    // Kind-Position (z.B. Monat) per Binärsuche über die Start-Offsets.
    let lo = 0;
    let hi = c.leapInfo.count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (childStartAxis(c, mid, leapYear) <= rem) lo = mid;
      else hi = mid - 1;
    }
    const childIdx = c.iLeap - 1;
    segs[c.top - childIdx] = lo + c.levels[childIdx].start;
    rem -= childStartAxis(c, lo, leapYear);
    fillBelow(childIdx - 1, rem);
    if (!fillAbove(c.iLeap, Y)) return null;
    return segs;
  }
  if (c.iLen >= 0) {
    const L = c.lengthsInfo;
    const q = floorDiv(axis, L.cycleUnits);
    let rem = axis - q * L.cycleUnits;
    let r = 0;
    while (r + 1 < L.len && L.prefixCounts[r + 1] * L.childUnit <= rem) r++;
    rem -= L.prefixCounts[r] * L.childUnit;
    segs[c.top - c.iLen] = r + c.levels[c.iLen].start;
    fillBelow(c.iLen - 1, rem);
    if (!fillAbove(c.iLen, q * BigInt(L.len) + BigInt(r))) return null;
    // fillAbove überschreibt das Längen-Segment aus dem absoluten Index —
    // identisch zu r; das oberste Segment trägt den Rest.
    return segs;
  }
  const t = floorDiv(axis, c.unitLen[c.top]);
  const topSeg = toSafeNumber(t);
  if (topSeg === null) return null;
  segs[0] = topSeg;
  fillBelow(c.top - 1, axis - t * c.unitLen[c.top]);
  return segs;
}

// --- Gültigkeit ----------------------------------------------------------------------

function validateTuple(cal, tuple, opts = {}) {
  const c = compileSafe(cal);
  if (!c) return { ok: false, code: 'calendar' };
  if (!Array.isArray(tuple) || tuple.length !== c.levels.length) {
    return { ok: false, code: 'segmentCount' };
  }
  for (let k = 0; k < tuple.length; k++) {
    if (!isInt(tuple[k]))
      return { ok: false, code: 'segmentType', levelId: c.levels[c.top - k].id };
  }
  if (c.yearly && !yearlyApi.yearlyKnown(c, tuple[0])) return { ok: false, code: 'unknown' };
  for (let levelIdx = c.top - 1; levelIdx >= 0; levelIdx--) {
    const pos = posOf(c, levelIdx, tuple);
    if (pos < 0 || pos >= positionCount(c, levelIdx, tuple)) {
      return { ok: false, code: 'segmentRange', levelId: c.levels[levelIdx].id };
    }
  }
  if (opts.epochIndex != null) {
    const e = opts.epochIndex;
    if (!isInt(e) || e < 0 || !Array.isArray(cal.epochs) || e >= cal.epochs.length) {
      return { ok: false, code: 'epochUnknown' };
    }
    const info = epochInfo(cal, c);
    const axis = tupleToAxisUnchecked(c, tuple);
    if (e >= 1 && axis < info.axes[e]) return { ok: false, code: 'epochMismatch' };
    if (e < cal.epochs.length - 1 && axis >= info.axes[e + 1]) {
      return { ok: false, code: 'epochMismatch' };
    }
  }
  return { ok: true };
}

// Gültige Wertebereiche der Segmente im Kontext der höheren Segmente des
// Tupels (Baustein für Picker-Spinner und Editoren): pro Tupel-Position
// { levelId, min, max }; oberste Ebene unbegrenzt (±2^53), bei einer Tafel
// der Jahres-Struktur auf ihren Zeitraum begrenzt (4T-002363).
function segmentRanges(cal, tuple) {
  const c = compileSafe(cal);
  if (!c) return null;
  if (!Array.isArray(tuple) || tuple.length !== c.levels.length || !tuple.every(isInt)) {
    return null;
  }
  const out = [{ levelId: c.levels[c.top].id, ...yearlyApi.yearlyYearRange(c, MAX_SAFE) }];
  for (let k = 1; k < tuple.length; k++) {
    const levelIdx = c.top - k;
    const level = c.levels[levelIdx];
    out.push({
      levelId: level.id,
      min: level.start,
      max: level.start + positionCount(c, levelIdx, tuple) - 1,
    });
  }
  return out;
}

// --- Epochen -------------------------------------------------------------------------

// Zeit-Segmente in Minimal-Stellung (größte Zeit-Ebene zuerst).
function timeStartSegs(c) {
  const segs = [];
  for (let k = c.dateCount; k < c.levels.length; k++) segs.push(c.levels[c.top - k].start);
  return segs;
}

function epochInfo(cal, c) {
  if (c.epochInfo) return c.epochInfo;
  const axes = [null];
  const startYears = [null];
  for (let i = 1; i < cal.epochs.length; i++) {
    const full = cal.epochs[i].start.concat(timeStartSegs(c));
    axes.push(tupleToAxisUnchecked(c, full));
    startYears.push(cal.epochs[i].start[0]);
  }
  // Anzeige-Jahr 1 der offenen Vergangenheits-Epoche: das Kalenderjahr der
  // letzten Tage vor der Grenze (bei Grenze auf Jahres-Anfang das Vorjahr).
  let e0Year = 0;
  if (cal.epochs.length >= 2) {
    const s = cal.epochs[1].start;
    const atYearStart = s.every((v, k) => k === 0 || v === c.levels[c.top - k].start);
    e0Year = atYearStart ? s[0] - 1 : s[0];
  }
  c.epochInfo = { axes, startYears, e0Year };
  return c.epochInfo;
}

// Epoche und epochen-relatives Anzeige-Jahr (ab 1) eines gültigen Tupels.
function epochOf(cal, tuple) {
  const c = compileSafe(cal);
  if (!c || !Array.isArray(cal.epochs) || cal.epochs.length === 0) return null;
  if (!validateTuple(cal, tuple).ok) return null;
  return epochOfUnchecked(cal, c, tuple);
}

function epochOfUnchecked(cal, c, tuple) {
  const info = epochInfo(cal, c);
  const axis = tupleToAxisUnchecked(c, tuple);
  let e = 0;
  for (let i = cal.epochs.length - 1; i >= 1; i--) {
    if (axis >= info.axes[i]) {
      e = i;
      break;
    }
  }
  const Y = tuple[0];
  const year = e === 0 ? info.e0Year - Y + 1 : Y - info.startYears[e] + 1;
  return { index: e, name: cal.epochs[e].name, abbr: cal.epochs[e].abbr, year };
}

function internalYearOf(cal, c, epochIndex, displayYear) {
  const info = epochInfo(cal, c);
  return epochIndex === 0
    ? info.e0Year - displayYear + 1
    : info.startYears[epochIndex] + displayYear - 1;
}

// --- Zyklen und Gruppierungen ---------------------------------------------------------

function cycleInfo(cal, c, cycle) {
  if (!c.cycleInfo) c.cycleInfo = new Map();
  let info = c.cycleInfo.get(cycle.id);
  if (!info) {
    const ofIdx = c.levels.findIndex((lv) => lv.id === cycle.of);
    const unit = c.unitLen[ofIdx];
    const anchorAxis = tupleToAxisUnchecked(c, cycle.anchor.tuple.concat(timeStartSegs(c)));
    info = { unit, zeroAbs: floorDiv(anchorAxis, unit) - BigInt(cycle.anchor.position) };
    c.cycleInfo.set(cycle.id, info);
  }
  return info;
}

// Zyklus-Stand eines Tupels: Position (0-basiert), Positions-Name und — bei
// Nummerierungs-Regel — Zyklus-Nummer ab 1 im „Jahr" des ruleIndex-ten Tags
// (generische Donnerstags-Regel) plus absolutem Jahres-Index.
function cycleAt(cal, tuple, cycleId) {
  const c = compileSafe(cal);
  if (!c || !Array.isArray(cal.cycles)) return null;
  const cycle = cycleId == null ? cal.cycles[0] : cal.cycles.find((x) => x.id === cycleId);
  if (!cycle || !validateTuple(cal, tuple).ok) return null;
  const info = cycleInfo(cal, c, cycle);
  const axis = tupleToAxisUnchecked(c, tuple);
  const abs = floorDiv(axis, info.unit);
  const position = Number(floorMod(abs - info.zeroAbs, BigInt(cycle.length)));
  const out = {
    id: cycle.id,
    name: cycle.name,
    position,
    positionName: cycle.names ? (cycle.names[position] ?? null) : null,
    number: null,
    year: null,
  };
  if (cycle.numbering) {
    const ruleAxis = (abs - BigInt(position) + BigInt(cycle.numbering.ruleIndex)) * info.unit;
    const rt = axisToTuple(cal, ruleAxis);
    if (rt) {
      const yearTuple = rt.map((seg, k) =>
        c.top - k >= c.iYear ? seg : c.levels[c.top - k].start,
      );
      const ord0 = toSafeNumber(floorDiv(ruleAxis - tupleToAxisUnchecked(c, yearTuple), info.unit));
      const yAbs = toSafeNumber(absAt(c, c.iYear, rt));
      if (ord0 !== null && yAbs !== null) {
        out.number = Math.floor(ord0 / cycle.length) + 1;
        out.year = yAbs;
      }
    }
  }
  return out;
}

// Gruppierungs-Stand eines Tupels (Quartal/Halbjahr): Index (0-basiert),
// Nummer ab 1 und optionaler Positions-Name.
function groupAt(cal, tuple, groupId) {
  const c = compileSafe(cal);
  if (!c || !Array.isArray(cal.groups)) return null;
  const group = groupId == null ? cal.groups[0] : cal.groups.find((x) => x.id === groupId);
  if (!group || !validateTuple(cal, tuple).ok) return null;
  const ofIdx = c.levels.findIndex((lv) => lv.id === group.of);
  const q = Math.floor(posOf(c, ofIdx, tuple) / group.size);
  return {
    id: group.id,
    name: group.name,
    index: q,
    number: q + 1,
    positionName: group.names ? (group.names[q] ?? null) : null,
  };
}

// --- Kanonische Form -----------------------------------------------------------------

function padSeg(value, width) {
  return value < 0 ? String(value) : String(value).padStart(width, '0');
}

function epochLabel(cal, index) {
  return cal.epochs[index].abbr || cal.epochs[index].name || `#${index + 1}`;
}

// 4T-001999 (Epic 3E-000307): Die EINE Fassung der Regel, ob ein Wert der
// Epoche epochIndex ihr Kürzel trägt — außerhalb der letzten Epoche immer,
// in der letzten nur mit dem Kennzeichen alwaysWriteEpoch. Kanonische Form
// und Kopf-Beschriftung der Eingabe-Hilfe nutzen beide diese Funktion.
function writesEpochLabel(cal, epochIndex) {
  return cal.alwaysWriteEpoch === true || epochIndex < cal.epochs.length - 1;
}

// Kanonische Form: Datums-Segmente groß nach klein mit '-', Epochen-Kürzel
// nur außerhalb der letzten (offenen Zukunfts-)Epoche oder mit Kennzeichen
// alwaysWriteEpoch (4T-001999), Zeit-Teil mit ':'
// (entfällt in Minimal-Stellung). Mit opts.named ersetzen Positions-Namen
// (z.B. Monatsnamen) die gepolsterten Zahlen. null bei ungültigem Tupel.
function formatTuple(cal, tuple, opts = {}) {
  const c = compileSafe(cal);
  if (!c || !Array.isArray(cal.epochs) || cal.epochs.length === 0) return null;
  if (!validateTuple(cal, tuple).ok) return null;
  // 4T-000747: Abgeleitete Zeitrechnungen zählen vom Nullpunkt weg statt in
  // Kalender-Koordinaten; Positions-Namen gibt es dort nicht.
  if (cal.derived) return formatDerived(cal, c, tuple);
  const ep = epochOfUnchecked(cal, c, tuple);
  const parts = [];
  for (let k = 0; k < c.dateCount; k++) {
    if (k === 0) {
      parts.push(String(ep.year));
      continue;
    }
    const levelIdx = c.top - k;
    const level = c.levels[levelIdx];
    // 4T-002363 (B1): Monat einer Zeitrechnung mit Jahres-Struktur als Kennung.
    const yp = yearlyApi.yearlyMonthPart(c, levelIdx, tuple, opts.named);
    const name = opts.named && level.names ? level.names[tuple[k] - level.start] : null;
    parts.push(yp ?? (name != null ? name : padSeg(tuple[k], c.widths[levelIdx])));
  }
  let out = parts.join('-');
  if (writesEpochLabel(cal, ep.index)) out += ` ${epochLabel(cal, ep.index)}`;
  if (c.timeCount > 0) {
    const timeSegs = tuple.slice(c.dateCount);
    const starts = timeStartSegs(c);
    if (!timeSegs.every((s, j) => s === starts[j])) {
      out += ' ' + timeSegs.map((s, j) => padSeg(s, c.widths[c.top - (c.dateCount + j)])).join(':');
    }
  }
  return out;
}

// Kanonische Form parsen: { ok: true, tuple, epochIndex } oder Fehler-Code.
// Ohne Epochen-Label gilt die letzte (offene Zukunfts-)Epoche; der Zeit-Teil
// darf links-bündig verkürzt sein (fehlende kleine Segmente = Minimal-Stellung).
// 4T-002003 (Epic 3E-000307): Mit opts.reportLabel kommen `labeled` — ob der
// Wert ein Epochen-Kürzel trägt — und `timeText` hinzu, der Zeit-Teil so, wie
// er hinter Datum und Kürzel geschrieben steht ('' ohne). Der Schutz beim
// Nachtragen einer Epoche schreibt einen Wert um und muss dabei wissen, was er
// vorfindet; die Zerlegung entsteht nur hier. Als Option, weil bestehende
// Aufrufer und Prüffälle die Rückgabe Feld für Feld vergleichen. Abgeleitete
// Zeitrechnungen tragen die Angaben nicht.
function parseCanonical(cal, text, opts = {}) {
  const c = compileSafe(cal);
  if (!c || !Array.isArray(cal.epochs) || cal.epochs.length === 0) {
    return { ok: false, code: 'calendar' };
  }
  if (cal.derived) return parseDerived(cal, c, text);
  const s = cleanString(text);
  if (s === '') return { ok: false, code: 'malformed' };
  const firstSpace = s.indexOf(' ');
  const dateTok = firstSpace < 0 ? s : s.slice(0, firstSpace);
  let rest = firstSpace < 0 ? '' : s.slice(firstSpace + 1).trim();
  const dateParts = dateTok.split('-');
  if (dateParts.length !== c.dateCount) return { ok: false, code: 'malformed' };
  // 4T-002363 (B1): Schalt-Merkmal L am Monat einer Zeitrechnung mit Jahres-Struktur.
  const leap = yearlyApi.yearlyTakeLeapMark(c, dateParts);
  const dateSegs = [];
  for (const p of dateParts) {
    const n = readDigits(p);
    if (n === null) return { ok: false, code: 'malformed' };
    dateSegs.push(n);
  }
  // Epochen-Label: längste Übereinstimmung über Kürzel, Namen und die
  // technische #N-Ersatzform (Labels dürfen Leerzeichen enthalten).
  let epochIndex = cal.epochs.length - 1;
  let labeled = false;
  if (rest !== '') {
    const labels = [];
    for (let i = 0; i < cal.epochs.length; i++) {
      for (const label of [cal.epochs[i].abbr, cal.epochs[i].name, `#${i + 1}`]) {
        if (label) labels.push({ label, index: i });
      }
    }
    labels.sort((a, b) => b.label.length - a.label.length);
    for (const cand of labels) {
      if (rest === cand.label || rest.startsWith(cand.label + ' ')) {
        epochIndex = cand.index;
        labeled = true;
        rest = rest.slice(cand.label.length).trim();
        break;
      }
    }
  }
  const timeSegs = timeStartSegs(c);
  if (rest !== '') {
    if (c.timeCount === 0) return { ok: false, code: 'malformed' };
    const timeParts = rest.split(':');
    if (timeParts.length > c.timeCount) return { ok: false, code: 'malformed' };
    for (let j = 0; j < timeParts.length; j++) {
      timeSegs[j] = readDigits(timeParts[j]);
      if (timeSegs[j] === null) return { ok: false, code: 'malformed' };
    }
  }
  if (dateSegs[0] < 1) return { ok: false, code: 'yearZero' };
  const tuple = [
    internalYearOf(cal, c, epochIndex, dateSegs[0]),
    ...dateSegs.slice(1),
    ...timeSegs,
  ];
  const yc = c.yearly ? yearlyApi.yearlyCodeToPosition(c, tuple, leap) : null;
  if (yc) return yc;
  const v = validateTuple(cal, tuple, { epochIndex });
  if (!v.ok) return v;
  return opts.reportLabel
    ? { ok: true, tuple, epochIndex, labeled, timeText: rest }
    : { ok: true, tuple, epochIndex };
}

// --- Umrechnung über die Block-Achse --------------------------------------------------

// Umrechnung zwischen zwei Kalendern DESSELBEN Blocks (Block-Grenzen sind
// bewusst nicht umrechenbar — die API nimmt deshalb den Block entgegen):
// Tupel → eigene Achse → Block-Achse (affin: Anker plus Skala als Bruch) →
// fremde Achse mit EINER Floor-Rundung auf die kleinste Ziel-Ebene → Tupel.
function convertInBlock(block, fromId, tuple, toId) {
  if (!block || !Array.isArray(block.calendars)) return { ok: false, code: 'unknownCalendar' };
  const from = block.calendars.find((x) => x && x.id === fromId);
  const to = block.calendars.find((x) => x && x.id === toId);
  if (!from || !to) return { ok: false, code: 'unknownCalendar' };
  return convertBetween(from, tuple, to);
}

// Dieselbe Umrechnung zwischen zwei Kalender-Objekten. Sie trägt auch dann,
// wenn der Ziel-Kalender nicht im Block steht — der Fall einer Ableitung auf
// die eingebaute Standard-Zeitrechnung (4T-000748). Die Block-Zugehörigkeit
// prüft der Aufrufer; die Rechnung selbst braucht nur Anker und Skala.
// 4T-002363 (Epic 3E-000333): Achsen-Stelle des Bezugspunkts. Ohne Anker-Datum
// (Zeitrechnung mit Jahres-Struktur, T6) ist es der Ursprung der eigenen Achse,
// der 01.01. des gregorianischen Jahres 0 und damit dieselbe Stelle, auf der die
// Vorlagen der ersten Stufe ihren Anker haben.
function anchorAxisOf(c, cal) {
  return cal.blockAnchor ? tupleToAxisUnchecked(c, cal.blockAnchor) : 0n;
}

function convertBetween(from, tuple, to) {
  if (!from || !to) return { ok: false, code: 'unknownCalendar' };
  const v = validateTuple(from, tuple);
  if (!v.ok) return v;
  const cf = compileSafe(from);
  const ct = compileSafe(to);
  if (!cf || !ct) return { ok: false, code: 'calendar' };
  const diff = tupleToAxisUnchecked(cf, tuple) - anchorAxisOf(cf, from);
  const num = diff * BigInt(from.blockScale.num) * BigInt(to.blockScale.den);
  const den = BigInt(from.blockScale.den) * BigInt(to.blockScale.num);
  const axisTo = floorDiv(num, den) + anchorAxisOf(ct, to);
  const out = axisToTuple(to, axisTo);
  // 4T-002363: Ein Ziel außerhalb des Zeitraums einer Tafel ist «nicht bekannt».
  return out ? { ok: true, tuple: out } : { ok: false, code: yearlyApi.missingDateCode(ct) };
}

// --- Wert-Syntax im Dokument (4T-000546) -------------------------------------------------
// 4T-002363 (Epic 3E-000333): Erkennung und Zerlegung der Wert-Syntax
// `@{Kalendername: Wert}` liegen im Blatt-Modul calendar-value-syntax.js; der
// Kern reicht parseCalendarValueRaw und findCalendarValues unverändert weiter.

// Kalender-Suche für die Wert-Syntax `@{Kalendername: Wert}`: exakter Name
// vor Groß/Klein-toleranter Übereinstimmung vor id-Rückfall, in Block-
// Reihenfolge (erster Treffer gewinnt bei Namens-Kollisionen).
function findCalendarByName(config, name) {
  const q = cleanString(name);
  if (!config || !Array.isArray(config.blocks) || q === '') return null;
  const lower = q.toLowerCase();
  let caseHit = null;
  let idHit = null;
  for (const block of config.blocks) {
    for (const calendar of block.calendars) {
      if (calendar.name === q) return { block, calendar };
      if (!caseHit && calendar.name.toLowerCase() === lower) caseHit = { block, calendar };
      if (!idHit && calendar.id === q) idHit = { block, calendar };
    }
  }
  return caseHit || idHit;
}

// --- Ebenen-Helfer der Positions-Rechnung ---------------------------------------------
//
// 4T-000995 (Epic 3E-000196): Diese drei Helfer standen im Abschnitt der
// abgeleiteten Zeitrechnungen, werden aber auch von der Zeitspannen-
// Staffelung dieses Moduls gebraucht (spanParts, tupleFromAbs,
// totalAtLevel) und bleiben deshalb im Kern.
// Anzahl der Kind-Instanzen je Instanz der Ebene levelIdx (nur für Ebenen
// mit fester Kind-Zahl, also Faktor- und Schalt-Ebenen).
function childCountOf(c, levelIdx) {
  const rel = c.levels[levelIdx].rel;
  return rel.type === 'lengths' ? rel.table.length : rel.count;
}

// Tupel-Kopie mit allen Segmenten unterhalb von levelIdx in Start-Stellung
// (der Beginn der Einheit, in welcher der Wert liegt).
function floorAtLevel(c, tuple, levelIdx) {
  const out = tuple.slice();
  for (let i = 0; i < levelIdx; i++) out[c.top - i] = c.levels[i].start;
  return out;
}

// Beginn der NÄCHSTEN Instanz der Ebene levelIdx nach der des Tupels.
// 4T-002445: über den absoluten Index statt über einen eigenen Übertrag —
// für jede Ebene ab der ersten unregelmäßigen (die einzigen Aufrufer in
// spanParts) dasselbe Ergebnis, und bei Jahres-Struktur trägt die Weiche in
// absAt und tupleFromAbs die wechselnde Zahl der Monate.
function nextAtLevel(c, tuple, levelIdx) {
  return tupleFromAbs(c, levelIdx, absAt(c, levelIdx, tuple) + 1n);
}
// --- Zeitspannen-Staffelung (4T-000746) --------------------------------------------------

// Einheiten-Leiter einer Zeitrechnung, von der kleinsten zur größten:
// die Datums-Ebenen, dazu Zyklen und Gruppierungen als reine Rechen-
// Einheiten über ihrer Bezugs-Ebene. Im gregorianischen Fall ergibt das
// Tag, Woche, Monat, Quartal, Halbjahr, Jahr.
function spanUnits(cal) {
  const c = compileSafe(cal);
  if (!c) return null;
  const units = [];
  // 4T-001863 (Epic 3E-000307): Die Einheit trägt die Mehrzahl ihrer Quelle
  // mit, damit die Anzeige zur Anzahl die passende Form wählen kann.
  for (let i = c.timeCount; i <= c.top; i++) {
    const lv = c.levels[i];
    units.push({
      id: lv.id,
      name: lv.name,
      ...pluralField(lv.namePlural),
      levelIdx: i,
      mult: 1,
      kind: 'level',
    });
  }
  const add = (entry, mult, kind) => {
    const idx = c.levels.findIndex((lv) => lv.id === entry.of);
    if (idx < c.timeCount || idx > c.top || !isPosInt(mult) || mult < 2) return;
    units.push({
      id: entry.id,
      name: entry.name,
      ...pluralField(entry.namePlural),
      levelIdx: idx,
      mult,
      kind,
    });
  };
  for (const cy of cal.cycles || []) add(cy, cy.length, 'cycle');
  for (const g of cal.groups || []) add(g, g.size, 'group');
  units.sort((a, b) => a.levelIdx - b.levelIdx || a.mult - b.mult);
  return units;
}

// Zerlegung eines Werts gegenüber dem Nullpunkt: Richtung, Anzahl
// vollständiger Einheiten je Ebene oberhalb der kleinsten Datums-Ebene,
// die Anzahl vollständig vergangener Einheiten der kleinsten Datums-Ebene
// innerhalb der letzten gezählten Einheit (rest) und ihre Gesamtzahl ab dem
// Nullpunkt (total). 4T-002578: Auch die kleinste Stelle zählt ab null, in
// beiden Richtungen; der Nullpunkt selbst ist 0, der Tag danach und der Tag
// davor sind je 1 (bis dahin zählte sie vorwärts als Ordnungszahl ab 1).
function spanParts(cal, tuple) {
  const c = compileSafe(cal);
  if (!c || !cal.derived || !Array.isArray(cal.epochs) || cal.epochs.length < 2) return null;
  if (!cal.epochs[1].start || !validateTuple(cal, tuple).ok) return null;
  const zeroFull = cal.epochs[1].start.concat(timeStartSegs(c));
  const axisZero = tupleToAxisUnchecked(c, zeroFull);
  // Der Zeit-Anteil bleibt außen vor (4T-000745, Punkt 4b): gezählt wird der
  // Datums-Anteil, der Zeit-Anteil wandert unverändert durch die Anzeige.
  const dateOnly = floorAtLevel(c, tuple, c.timeCount);
  const axisVal = tupleToAxisUnchecked(c, dateOnly);
  const forward = axisVal >= axisZero;
  const d0 = c.timeCount;
  const counts = new Map();
  let anchor = zeroFull;
  for (let L = c.top; L > d0 && L >= c.iIrrFirst; L--) {
    const floor = floorAtLevel(c, dateOnly, L);
    const onBoundary = tupleToAxisUnchecked(c, floor) === axisVal;
    let n;
    if (forward) {
      n = Number(absAt(c, L, dateOnly) - absAt(c, L, anchor));
      anchor = floor;
    } else {
      const stop = onBoundary ? floor : nextAtLevel(c, dateOnly, L);
      n = Number(absAt(c, L, anchor) - absAt(c, L, stop));
      anchor = stop;
    }
    counts.set(L, n);
  }
  // Ebenen mit fester Einheiten-Länge unterhalb der ersten unregelmäßigen
  // (z.B. ein Wochen-Ebene-Modell ohne Längen-Tabelle): rein rechnerisch.
  let rest = forward
    ? (axisVal - tupleToAxisUnchecked(c, anchor)) / c.unitLen[d0]
    : (tupleToAxisUnchecked(c, anchor) - axisVal) / c.unitLen[d0];
  for (let L = Math.min(c.iIrrFirst, c.top + 1) - 1; L > d0; L--) {
    const per = BigInt(Number(c.unitLen[L] / c.unitLen[d0]));
    const n = rest / per;
    counts.set(L, Number(n));
    rest -= n * per;
  }
  const total = forward
    ? (axisVal - axisZero) / c.unitLen[d0]
    : (axisZero - axisVal) / c.unitLen[d0];
  return {
    direction: forward ? 'after' : 'before',
    counts,
    rest: Number(rest),
    total: Number(total),
    zeroYear: zeroFull[0],
  };
}

// Tupel aus einem absoluten Instanz-Index der Ebene levelIdx (untere
// Segmente in Start-Stellung); Gegenstück zu absAt.
function tupleFromAbs(c, levelIdx, abs) {
  if (c.yearly) return anniversaryApi.yearlyTupleFromAbs(c, levelIdx, abs);
  const segs = new Array(c.levels.length);
  for (let i = 0; i < levelIdx; i++) segs[c.top - i] = c.levels[i].start;
  let above = abs;
  for (let li = levelIdx; li < c.top; li++) {
    const cnt = BigInt(childCountOf(c, li + 1));
    segs[c.top - li] = Number(floorMod(above, cnt)) + c.levels[li].start;
    above = floorDiv(above, cnt);
  }
  const topSeg = toSafeNumber(above);
  if (topSeg === null) return null;
  segs[0] = topSeg;
  return segs;
}

// Achse um n Instanzen der Ebene levelIdx verschieben (n darf negativ sein).
// Unterhalb der ersten unregelmäßigen Ebene ist das reine Achsen-Arithmetik,
// darüber läuft es über den absoluten Instanz-Index.
function stepAxisAtLevel(cal, c, axis, levelIdx, n) {
  if (n === 0) return axis;
  if (levelIdx < c.iIrrFirst) return axis + BigInt(n) * c.unitLen[levelIdx];
  const at = axisToTuple(cal, axis);
  if (!at) return null;
  const next = tupleFromAbs(c, levelIdx, absAt(c, levelIdx, at) + BigInt(n));
  return next ? tupleToAxisUnchecked(c, next) : null;
}

// --- Kanonische Form abgeleiteter Zeitrechnungen (4T-000747, Variante B) -----------------
//
// Sie zählt in BEIDE Richtungen vom Nullpunkt weg, jede Stelle als Anzahl
// vollständig vergangener Einheiten ab 0. 4T-002578 (Entscheidung des
// Product Owners vom 2026-11-12): Das gilt auch für die kleinste Datums-
// Einheit, die bis dahin als Ordnungszahl ab 1 zählte. Der Nullpunkt selbst
// ist damit 0-0-0, der Tag danach 0-0-1, der Tag davor 0-0-1 mit dem
// Richtungs-Kürzel; ein Wert genau auf einer Jahres- oder Monatsgrenze trägt
// in der kleinsten Stelle die Null (etwa 1-5-0 oder 1-0-0 vor). Bestehende
// Werte im Dokument werden nicht umgerechnet. Der Zeit-Anteil hängt
// unverändert hinten an.

function formatDerived(cal, c, tuple) {
  const parts = spanParts(cal, tuple);
  if (!parts) return null;
  const segs = [];
  for (let L = c.top; L > c.timeCount; L--) segs.push(parts.counts.get(L) || 0);
  segs.push(parts.rest);
  let out = segs.join('-');
  if (parts.direction === 'before') out += ` ${epochLabel(cal, 0)}`;
  if (c.timeCount > 0) {
    const timeSegs = tuple.slice(c.dateCount);
    const starts = timeStartSegs(c);
    if (!timeSegs.every((s, j) => s === starts[j])) {
      out += ' ' + timeSegs.map((s, j) => padSeg(s, c.widths[c.top - (c.dateCount + j)])).join(':');
    }
  }
  return out;
}

function parseDerived(cal, c, text) {
  const s = cleanString(text);
  if (s === '') return { ok: false, code: 'malformed' };
  const firstSpace = s.indexOf(' ');
  const dateTok = firstSpace < 0 ? s : s.slice(0, firstSpace);
  let rest = firstSpace < 0 ? '' : s.slice(firstSpace + 1).trim();
  const dateParts = dateTok.split('-');
  if (dateParts.length !== c.dateCount) return { ok: false, code: 'malformed' };
  const nums = [];
  for (const p of dateParts) {
    const n = readDigits(p);
    if (n === null) return { ok: false, code: 'malformed' };
    nums.push(n);
  }
  // Richtungs-Kürzel: nur das der Vergangenheits-Richtung ist zulässig;
  // ohne Kürzel zählt vorwärts.
  let before = false;
  for (const cand of [
    { label: cal.epochs[0].abbr, before: true },
    { label: cal.epochs[0].name, before: true },
    { label: '#1', before: true },
    // Das Kürzel der Vorwärts-Richtung schreibt die kanonische Form nicht,
    // wird beim Lesen aber angenommen (Eingabe-Toleranz).
    { label: cal.epochs[1].abbr, before: false },
    { label: cal.epochs[1].name, before: false },
  ]) {
    if (!cand.label) continue;
    if (rest === cand.label || rest.startsWith(`${cand.label} `)) {
      before = cand.before;
      rest = rest.slice(cand.label.length).trim();
      break;
    }
  }
  const timeSegs = timeStartSegs(c);
  if (rest !== '') {
    if (c.timeCount === 0) return { ok: false, code: 'malformed' };
    const timeParts = rest.split(':');
    if (timeParts.length > c.timeCount) return { ok: false, code: 'malformed' };
    for (let j = 0; j < timeParts.length; j++) {
      timeSegs[j] = readDigits(timeParts[j]);
      if (timeSegs[j] === null) return { ok: false, code: 'malformed' };
    }
  }
  // 4T-002578: Auch die kleinste Stelle zählt ab null; die Null nimmt die
  // Eingabe in beiden Richtungen an (1-5-0, 1-0-0 vor).
  const smallest = nums[nums.length - 1];
  let axis = tupleToAxisUnchecked(c, cal.epochs[1].start.concat(timeStartSegs(c)));
  for (let k = 0; k < nums.length - 1; k++) {
    const level = c.top - k;
    axis = stepAxisAtLevel(cal, c, axis, level, before ? -nums[k] : nums[k]);
    if (axis === null) return { ok: false, code: yearlyApi.missingDateCode(c, 'segmentRange') };
  }
  axis += BigInt(before ? -smallest : smallest) * c.unitLen[c.timeCount];
  const dateTuple = axisToTuple(cal, axis);
  // 4T-002445: jenseits der Tafel einer Jahres-Struktur «nicht bekannt».
  if (!dateTuple) return { ok: false, code: yearlyApi.missingDateCode(c, 'segmentRange') };
  const tuple = dateTuple.slice(0, c.dateCount).concat(timeSegs);
  const v = validateTuple(cal, tuple);
  if (!v.ok) return v;
  // 4T-002578: «0-0-0 vor» ist der Nullpunkt selbst und zählt wie dieser
  // nach vorn; die Vergangenheits-Richtung beginnt erst mit einem Wert über null.
  return { ok: true, tuple, epochIndex: before && nums.some((n) => n > 0) ? 0 : 1 };
}

// Betrag der Ebene levelIdx in ihren eigenen Einheiten, also die Anzahl
// vollständiger Einheiten dieser Ebene samt der aufgelösten gröberen.
// 4T-002445: aus der ganzen Zerlegung, weil bei Jahres-Struktur die Zahl der
// Monate je Jahr wechselt und die Weiche Richtung und Nullpunkt braucht.
function totalAtLevel(c, parts, levelIdx) {
  if (c.yearly) return anniversaryApi.yearlyTotalAt(c, parts, levelIdx);
  let total = 0;
  for (let L = c.top; L > levelIdx; L--) {
    total = (total + (parts.counts.get(L) || 0)) * childCountOf(c, L);
  }
  return total + (parts.counts.get(levelIdx) || 0);
}

// Gestaffelte Zeitspanne eines Werts: je Gliederungs-Tiefe eine Liste von
// Einheiten mit ihrer Anzahl, von der gröbsten zur feinsten. Tiefe 0 nennt
// allein die kleinste Einheit, jede weitere nimmt die nächst-gröbere hinzu.
// Bestandteile der Länge null bleiben enthalten; das Weglassen ist Sache
// der Anzeige.
function spanTiers(cal, tuple) {
  const c = compileSafe(cal);
  const parts = spanParts(cal, tuple);
  const units = spanUnits(cal);
  if (!c || !parts || !units || units.length === 0) return null;
  const d0 = c.timeCount;
  const tiers = [];
  for (let i = 0; i < units.length; i++) {
    const used = units.slice(0, i + 1);
    const top = used[used.length - 1];
    // 4T-002578: Die kleinste Einheit trägt dieselbe Zählung wie die kanonische
    // Form, die vollständig vergangenen Einheiten; der Nullpunkt zählt nicht mit.
    let amount = top.levelIdx === d0 ? parts.total : totalAtLevel(c, parts, top.levelIdx);
    const items = [];
    for (let j = used.length - 1; j >= 0; j--) {
      const u = used[j];
      if (j < used.length - 1 && u.levelIdx !== used[j + 1].levelIdx) {
        amount = u.levelIdx === d0 ? parts.rest : parts.counts.get(u.levelIdx) || 0;
      }
      const n = Math.floor(amount / u.mult);
      amount -= n * u.mult;
      items.push({
        id: u.id,
        name: u.name,
        ...pluralField(u.namePlural),
        kind: u.kind,
        mult: u.mult,
        count: n,
      });
    }
    tiers.push(items);
  }
  return { direction: parts.direction, tiers };
}

module.exports = {
  // 4T-000746 (Epic 3E-000138): Zeitspannen.
  spanUnits,
  spanTiers,
  // 4T-001863 (Epic 3E-000307): Namens-Form zu einer Anzahl.
  unitNameFor,
  tupleToAxis,
  axisToTuple,
  validateTuple,
  segmentRanges,
  epochOf,
  cycleAt,
  groupAt,
  formatTuple,
  // 4T-001999 (Epic 3E-000307): Kürzel-Regel für die Eingabe-Hilfe.
  writesEpochLabel,
  // 4T-002003 (Epic 3E-000307): dieselbe Kürzel-Bildung für den Schutz beim
  // Nachtragen einer Epoche (calendar-epoch-guard.js).
  epochLabel,
  parseCanonical,
  convertInBlock,
  convertBetween,
  findCalendarByName,
  // 4T-000546: Wert-Syntax im Dokument (gemeinsame Erkennungs-Quelle).
  parseCalendarValueRaw,
  findCalendarValues,
  // 4T-000995 (Epic 3E-000196): ordner-interne Bausteine fuer calendar-config.js.
  // Sie sind KEINE Aussen-API des Kalender-Kerns: ausserhalb von
  // src/shared/calendar/ wird nichts davon geladen. Sie stehen hier, weil
  // die Sektions-Normalisierung und die Ableitung auf denselben
  // Rechenkern greifen muessen — allen voran compileSafe, das genau
  // einmal existieren darf, damit sein WeakMap-Cache ein einziger bleibt.
  cleanString,
  isInt,
  isPosInt,
  compileSafe,
  timeStartSegs,
  tupleToAxisUnchecked,
  normalizeNames,
  // 4T-002205 (Epic 3E-000338): Zahl der Positionen für Gruppierungen und
  // die Drehung der Ableitung im Konfigurations-Rand.
  levelPositionCount,
  normalizeLevels,
  pluralField,
};
