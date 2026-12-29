// 4T-000512 (Epic 3E-000092): Unit-Tests für die HTML-Bausteine des Ereignis-
// Fence — interaktive Tabelle (Struktur, Badges, Hinweise, Formular,
// Fehler-Liste, Art-2-Platzhalter, Zeilen-Limit), statische Portable-
// Tabelle (Labels, Staffelung, Meilensteine, Wiederkehr) und die
// Text-Kompositions-Helfer. Alle Rechen-Fälle mit festem Stichtag.
import { describe, it, expect } from 'vitest';
import {
  MAX_EVENT_RENDER_ROWS,
  localTodayIso,
  renderPerspectiveEventsViewer,
  convertPerspectiveEventsBlockToHtml,
  PORTABLE_EVENT_LABEL_KEYS,
  composeDiffLines,
  composeSpanText,
  composeMilestoneText,
  composeRecurringLines,
  buildEventsViewBarHtml,
  buildEventsDashboardHtml,
  buildEventsCalendarHtml,
  buildEventsTimelineHtml,
  buildEventsGanttHtml,
  buildEventsTableHtml,
} from '../../src/shared/markdown/perspective-events.js';
import { eventDiff, spanDiff } from '../../src/shared/events/events-core.js';
import {
  calendarDayMap,
  datePresetRange,
  filterEventIndices,
  matchesEventFilter,
  timelineGroups,
} from '../../src/shared/events/events-views.js';
import { emptyFilterSpec, parsePerspectiveEvents } from '../../src/shared/events/events-fence.js';
import { normalisiereEventsLegacy } from '../../src/shared/events/events-legacy.js';

// Label-Resolver der Tests: deutsches Mini-Wörterbuch, Fallback = Key.
const LABELS = {
  'events.unit.day': 'Tag',
  'events.unit.days': 'Tage',
  'events.unit.week': 'Woche',
  'events.unit.weeks': 'Wochen',
  'events.unit.month': 'Monat',
  'events.unit.months': 'Monate',
  'events.unit.year': 'Jahr',
  'events.unit.years': 'Jahre',
  'events.diff.past': 'vergangen',
  'events.milestone.jubilee': 'Jubiläum: {n} Jahre',
  'events.recurring.today': 'heute',
  'events.recurring.inDay': 'in 1 Tag',
  'events.recurring.inDays': 'in {n} Tagen',
  'events.recurring.now': 'heute!',
  'events.recurring.age': '({n}.)',
  'events.recurring.jubileeInYear': '{n}. in 1 Jahr',
  'events.recurring.jubileeInYears': '{n}. in {years} Jahren',
  'events.span.label': 'Dauer',
  'events.column.date': 'Zeitpunkt',
  'events.category.projekt': 'Projekt',
};
const L = (key) => LABELS[key] ?? key;

describe('perspective-events — Text-Komposition', () => {
  it('staffelt die Differenz-Zeilen und lässt Null-Staffeln aus', () => {
    const diff = eventDiff('2020-01-01', '2026-07-15');
    // 4T-003282: Anteile mit dem Wert null entfallen, Schalter 2 zeigt sie.
    expect(composeDiffLines(diff, L)).toEqual([
      '2387 Tage',
      '341 Wochen',
      '78 Monate, 2 Wochen',
      '6 Jahre, 6 Monate, 2 Wochen',
    ]);
    expect(composeDiffLines(diff, L, { zeroParts: true })).toEqual([
      '2387 Tage',
      '341 Wochen, 0 Tage',
      '78 Monate, 2 Wochen, 0 Tage',
      '6 Jahre, 6 Monate, 2 Wochen, 0 Tage',
    ]);
    // Kurze Differenz: nur die Tages-Zeile (keine 0-Wochen/-Monate/-Jahre).
    const short = eventDiff('2026-07-12', '2026-07-15');
    expect(composeDiffLines(short, L)).toEqual(['3 Tage']);
    expect(composeDiffLines({ valid: false }, L)).toEqual([]);
  });

  it('setzt Singular und Plural pro Einheit', () => {
    const one = eventDiff('2026-07-14', '2026-07-15');
    expect(composeDiffLines(one, L)).toEqual(['1 Tag']);
    const eightDays = eventDiff('2026-07-07', '2026-07-15');
    expect(composeDiffLines(eightDays, L)).toEqual(['8 Tage', '1 Woche, 1 Tag']);
  });

  it('komponiert Spanne, Meilenstein und Wiederkehr', () => {
    expect(composeSpanText(spanDiff('2024-02-29', '2024-06-30'), L)).toBe('4 Monate, 1 Tag');
    expect(composeSpanText(spanDiff('2026-01-01', '2026-01-01'), L)).toBe('0 Tage');
    expect(composeMilestoneText({ kind: 'jubilee', value: 25 }, L)).toBe('Jubiläum: 25 Jahre');
    const wiederkehr = (inDays, age, inYears) =>
      composeRecurringLines(
        { dateIso: '2027-03-10', inDays, age, jubilee: inYears ? { value: 40, inYears } : null },
        L,
      ).map((zeile) => zeile.text);
    expect(wiederkehr(238, 37, 3)).toEqual(['2027-03-10 (37.)', 'in 238 Tagen', '40. in 3 Jahren']);
    expect(wiederkehr(1, 39, 1)).toEqual(['2027-03-10 (39.)', 'in 1 Tag', '40. in 1 Jahr']);
    // Am Jahrestag selbst; beim Ursprung in der Zukunft gibt es noch kein Alter.
    expect(wiederkehr(0, 36)).toEqual(['2027-03-10 (36.)', 'heute!']);
    expect(wiederkehr(5, 0)).toEqual(['2027-03-10', 'in 5 Tagen']);
    expect(composeRecurringLines(null, L)).toEqual([]);
  });
});

describe('perspective-events — Viewer-HTML', () => {
  const BODY = [
    'view: table',
    '| 2020-01-01 | 2020-06-30 | Projektstart | projekt | Zeile1\\nZeile2 | | | | |',
    '| 1990-03-10 | | Geburtstag Anna | geburtstag | | x | a3f | | |',
    '| 2026-03-01 | | | fantasie | | | | | |',
  ].join('\n');

  it('baut Tabelle mit Köpfen, Badges, Notizen und Aktions-Spalte', () => {
    const html = renderPerspectiveEventsViewer(BODY);
    expect(html).toContain('data-i18n="events.column.date"');
    // 4T-003282: Der Kopf nennt beide Bezüge, mit Schalter 1 den bisherigen Text.
    expect(html).toContain('data-i18n="events.column.diffOrEnd"');
    const bisher = renderPerspectiveEventsViewer(BODY, { legacy: { spanDiff: true } });
    expect(bisher).toContain('data-i18n="events.column.diff"');
    expect(bisher).not.toContain('events.column.diffOrEnd');
    expect(html).toContain('data-i18n="events.column.actions"');
    expect(html).toContain(
      'class="pev-badge" data-ev-cat="projekt" data-i18n="events.category.projekt"',
    );
    // Unbekannte Kategorie: Roh-Text ohne data-i18n, plus weicher Hinweis.
    expect(html).toContain('data-ev-cat="fantasie"');
    expect(html).not.toContain('data-i18n="events.category.fantasie"');
    expect(html).toContain('data-ev-hint="unknownCategory"');
    expect(html).toContain('data-ev-hint="missingText"');
    // Mehrzeilige Notizen als <br>.
    expect(html).toContain('Zeile1<br>Zeile2');
    // Differenz-Zelle leer, nur Daten-Attribute (rechnet der Renderer).
    expect(html).toContain('data-ev-date="1990-03-10"');
    expect(html).toContain('data-ev-recurring="x"');
    // Aktions-Knöpfe und Formularzeile im Markup (CSS gated die Anzeige).
    expect(html).toContain('pev-edit-btn');
    expect(html).toContain('pev-dup-btn');
    expect(html).toContain('pev-del-btn');
    expect(html).toContain('pev-add-form');
    expect(html).toContain('data-i18n-placeholder="events.form.datePlaceholder"');
  });

  it('escapt Nutzer-Text im Tabellen-HTML', () => {
    const html = renderPerspectiveEventsViewer('| 2026-01-01 | | <script>x</script> | | | | | | |');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('zeigt Struktur-Fehler als Liste ohne Tabelle', () => {
    const html = renderPerspectiveEventsViewer('spalten: kaputt');
    expect(html).toContain('pev-errors');
    expect(html).toContain('data-ev-code="unknownDirective"');
    expect(html).not.toContain('pev-table');
    expect(html).not.toContain('pev-add-form');
  });

  it('rendert die Aggregations-Art als Platzhalter (Art 2, 4T-000515)', () => {
    const html = renderPerspectiveEventsViewer('query: WHERE event-category = geburtstag');
    expect(html).toContain('class="pev-aggregation"');
    expect(html).toContain('data-ev-query="WHERE event-category = geburtstag"');
    expect(html).toContain('data-i18n="events.aggregationPending"');
    expect(html).not.toContain('pev-table');
  });

  it('begrenzt große Blöcke auf Kopf plus Hinweis', () => {
    const rows = [];
    for (let i = 0; i <= MAX_EVENT_RENDER_ROWS; i++) {
      rows.push(`| 2026-01-01 | | Eintrag ${i} | | | | | | |`);
    }
    const html = renderPerspectiveEventsViewer(rows.join('\n'));
    expect(html).toContain('pev-limit');
    expect(html).toContain(`data-ev-total="${MAX_EVENT_RENDER_ROWS + 1}"`);
    expect(html).not.toContain('<tbody>');
    expect(html).not.toContain('pev-add-form');
  });
});

describe('perspective-events — Portable-HTML', () => {
  it('schreibt die statische Tabelle mit Labels, Staffelung und Badge', () => {
    const html = convertPerspectiveEventsBlockToHtml(
      '| 2020-01-01 | 2020-06-30 | Projektstart | projekt | Notiz | | | | |',
      { todayIso: '2026-07-15', labels: LABELS },
    );
    expect(html).toContain('<table>');
    expect(html).toContain('Zeitpunkt');
    // Kategorie-Badge mit Inline-Hell-Farben und lokalisiertem Label.
    expect(html).toContain('background-color: #e0f2fe');
    expect(html).toContain('>Projekt</span>');
    // 4T-003282: Mit Ende steht die Spanne ohne Richtung, der Dauer-Zusatz
    // entfällt.
    for (const zeile of ['181 Tage', '25 Wochen, 6 Tage', '5 Monate, 4 Wochen, 1 Tag']) {
      expect(html).toContain(`>${zeile}</span>`);
    }
    expect(html).not.toContain('vergangen');
    expect(html).not.toContain('Dauer');
    // Nicht aufgelöste Keys fallen auf den Key-Namen zurück.
    expect(html).toContain('events.column.end');
  });

  it('schreibt Meilenstein und Wiederkehr-Countdown', () => {
    const html = convertPerspectiveEventsBlockToHtml(
      '| 2000-06-15 | | Jubiläum | jubilaeum | | x | | | |',
      { todayIso: '2025-06-15', labels: LABELS },
    );
    expect(html).toContain('★');
    expect(html).toContain('Jubiläum: 25 Jahre');
    expect(html).toContain('2025-06-15 (25.)</span><br><span');
    expect(html).toContain('heute!');
  });

  it('bringt mit den Schaltern 1 bis 3 je allein das bisherige Verhalten (4T-003282)', () => {
    const block = (zeile, legacy) =>
      convertPerspectiveEventsBlockToHtml(zeile, {
        todayIso: '2026-07-15',
        labels: LABELS,
        legacy,
      });
    const spanne = '| 2020-01-01 | 2020-06-30 | Projektstart | projekt | | | | | |';
    const alt = block(spanne, { spanDiff: true });
    expect(alt).toContain('>vergangen</span><br>2387 Tage<br>341 Wochen<br>');
    expect(alt).toContain('Dauer: 5 Monate, 4 Wochen, 1 Tag');
    expect(alt).toContain('events.column.diff<');
    expect(block(spanne)).toContain('events.column.diffOrEnd<');
    // Schalter 2 allein: Null-Anteile, aber weiterhin die Spanne.
    const zweiWochen = '| 2026-01-01 | 2026-01-15 | Messe | termin | | | | | |';
    expect(block(zweiWochen)).toContain('>2 Wochen</span>');
    expect(block(zweiWochen, { zeroParts: true })).toContain('>2 Wochen, 0 Tage</span>');
    // Schalter 3 allein: der Jahrestag eines 29. Februar.
    const schalttag = '| 1992-02-29 | | Schalttag | geburtstag | | x | | | |';
    expect(block(schalttag)).toContain('2027-03-01 (35.)');
    expect(block(schalttag, { leapDay: true })).toContain('2027-02-28 (35.)');
  });

  it('liefert null für Struktur-Fehler und die Aggregations-Art', () => {
    expect(convertPerspectiveEventsBlockToHtml('spalten: kaputt', {})).toBeNull();
    expect(convertPerspectiveEventsBlockToHtml('query: FROM "Ordner"', {})).toBeNull();
  });

  it('deckt alle Portable-Label-Keys über die Key-Liste ab', () => {
    expect(PORTABLE_EVENT_LABEL_KEYS).toContain('events.column.date');
    expect(PORTABLE_EVENT_LABEL_KEYS).toContain('events.category.sonstiges');
    expect(PORTABLE_EVENT_LABEL_KEYS).toContain('events.unit.years');
    expect(new Set(PORTABLE_EVENT_LABEL_KEYS).size).toBe(PORTABLE_EVENT_LABEL_KEYS.length);
  });
});

describe('perspective-events — Stichtag', () => {
  it('liefert den lokalen Kalendertag als ISO-Datum', () => {
    expect(localTodayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

// --- 4T-000514: Zusatz-Ansichten ---------------------------------------------------------

describe('perspective-events — Zusatz-Ansichten (4T-000514)', () => {
  const VIEW_LABELS = {
    ...LABELS,
    'events.dashboard.upcoming': 'Anstehende Ereignisse',
    'events.dashboard.milestones': 'Meilensteine',
    'events.dashboard.reached': 'heute erreicht',
    'events.dashboard.categories': 'Kategorien',
    'events.dashboard.empty': 'Keine anstehenden Ereignisse',
    'events.dashboard.noMilestones': 'Keine Meilensteine in den nächsten {n} Tagen',
    'events.milestone.days': '{n} Tage',
    'events.milestone.weeks': '{n} Wochen',
    'events.category.termin': 'Termin',
    'events.category.geburtstag': 'Geburtstag',
    'events.view.empty': 'Keine Ereignisse in dieser Ansicht',
    'calendar.today': 'Heute',
    'calendar.prevMonth': 'Voriger Monat',
    'calendar.nextMonth': 'Nächster Monat',
    'events.cal.more': '+{n} weitere',
    'events.cal.weekTitle': 'KW {week} ({d1}.{m1} – {d2}.{m2}.{y2})',
  };
  const LV = (key) => VIEW_LABELS[key] ?? key;
  const BODY = [
    '| 2026-07-20 | | Workshop | termin | | | | | |',
    '| 1990-03-10 | | Geburtstag Anna | geburtstag | | x | | | |',
    '| 2023-10-19 | | Tausend Tage | projekt | | | | | |',
    '| 2026-07-30 | 2026-08-02 | Spannen-Termin | termin | | | | | |',
  ].join('\n');
  const model = parsePerspectiveEvents(BODY);
  const all = model.entries.map((_, i) => i);

  it('baut den Umschalter mit aktiver Ansicht', () => {
    const html = buildEventsViewBarHtml('dashboard');
    expect(html).toContain('data-ev-viewbtn="table"');
    expect(html).toContain('data-i18n="events.view.timeline"');
    expect(html).toContain('class="pev-viewbtn active" data-ev-viewbtn="dashboard"');
  });

  // 4T-003286: Die bisherige Übersicht steht hinter Schalter 5; die Kacheln prüft
  // perspective-events-uebersicht.test.js.
  it('Dashboard mit Schalter 5: Anstehende, Meilensteine und Kategorie-Statistik', () => {
    const html = buildEventsDashboardHtml(model, all, {
      todayIso: '2026-07-15',
      L: LV,
      legacy: { dashboard: true },
    });
    expect(html).toContain('Anstehende Ereignisse');
    // Workshop in 5 Tagen; Wiederkehr-Vorkommen der Anna als Chip.
    expect(html).toContain('in 5 Tagen');
    expect(html).toContain('2027-03-10');
    // 1000-Tage-Meilenstein heute erreicht.
    expect(html).toContain('★ 1000 Tage');
    expect(html).toContain('heute erreicht');
    // Kategorie-Statistik mit lokalisiertem Badge und Zähler.
    expect(html).toContain('>Termin</span>');
    expect(html).toContain('pev-dash-count">2<');
    // Chips tragen das Sprung-Ziel.
    expect(html).toContain('data-ev-jump="0"');
  });

  it('Monats-Kalender: Titel, Heute-Markierung, Punkte; Chips und Spannen-Balken mit Schalter 6', () => {
    const opts = { todayIso: '2026-07-15', mode: 'month', L: LV, lang: 'de' };
    const html = buildEventsCalendarHtml(model, all, opts);
    expect(html).toContain('Juli 2026');
    expect(html).toContain('pev-cal-today');
    expect(html).toContain('data-ev-day="2026-07-20"');
    // 4T-003287: Punkte statt Text-Einträgen; Chips nur mit dem Schalter.
    expect(html).toContain('<span class="pev-cal-dot" data-ev-cat="termin" title="Workshop">');
    expect(html).not.toContain('pev-event-chip');
    const bisher = buildEventsCalendarHtml(model, all, { ...opts, legacy: { calendar: true } });
    expect(bisher).toContain('pev-chip-start');
    expect(bisher).toContain('pev-chip-mid');
    expect(html).toContain('title="Voriger Monat"');
    // Wochentags-Kopf beginnt mit Montag (Intl de: 'Mo.').
    expect(html).toContain('pev-cal-weekday');
  });

  it('Wochen-Kalender: sieben Tage ab Montag mit Kalenderwoche im Titel', () => {
    const html = buildEventsCalendarHtml(model, all, {
      todayIso: '2026-07-15',
      mode: 'week',
      L: LV,
      lang: 'de',
    });
    // 4T-003287: Kalenderwoche nach ISO 8601 und die Spanne der Woche.
    expect(html).toContain('KW 29 (13.07 – 19.07.2026)');
    // Nur die Tages-Zelle, nicht der Knopf der Tagesbeschriftung (pev-cal-dayopen).
    expect((html.match(/class="pev-cal-day[ "]/g) || []).length).toBe(7);
    expect(html).toContain('pev-cal-week');
  });

  // 4T-003285: Die Liste steht seither hinter Schalter 4 («Bisheriges
  // Verhalten»); die Zeitachse prüft perspective-events-zeitachse.test.js.
  it('Timeline-Liste (Schalter 4): Jahres- und Monats-Gruppen chronologisch', () => {
    const legacy = { timelineList: true };
    const html = buildEventsTimelineHtml(model, all, {
      todayIso: '2026-07-15',
      L: LV,
      lang: 'de',
      legacy,
    });
    // 4T-003283: Der jährliche Geburtstag (1990) steht an seinem nächsten
    // Vorkommen, nicht mehr in seinem Ursprungsjahr.
    expect([...html.matchAll(/pev-tl-year">(\d+)</g)].map((m) => m[1])).toEqual([
      '2023',
      '2026',
      '2027',
    ]);
    expect(html).toContain('März 2027');
    expect(html).toContain('Juli 2026');
    const empty = buildEventsTimelineHtml(model, [], { L: LV, lang: 'de', legacy });
    expect(empty).toContain('Keine Ereignisse in dieser Ansicht');
  });

  it('Viewer rendert die view:-Direktive mit Umschalter und Anzeige-Wrapper', () => {
    const html = renderPerspectiveEventsViewer(`view: dashboard\n${BODY}`, {
      todayIso: '2026-07-15',
      lang: 'de',
      labels: VIEW_LABELS,
    });
    expect(html).toContain('pev-switcher');
    expect(html).toContain('data-ev-display="dashboard"');
    expect(html).toContain('pev-dash-cards');
    expect(html).not.toContain('pev-add-form');
    const table = renderPerspectiveEventsViewer(BODY, { todayIso: '2026-07-15' });
    expect(table).toContain('data-ev-display="table"');
    expect(table).toContain('pev-add-form');
  });
});

// --- 4T-003283: Wiederkehrende Einträge in Monat, Woche und Timeline ----------------------

describe('perspective-events — Wiederkehrende in Kalender und Timeline (4T-003283)', () => {
  const BODY = [
    '| 1950-12-17 | | Geburtstag Emil | geburtstag | | x | | | |',
    '| 2024-12-16 | 2024-12-18 | Messe | termin | | x | | | |',
    '| 2026-12-15 | | Zahnarzt | termin | | | | | |',
    '| 2028-12-17 | | Künftige Feier | termin | | x | | | |',
  ].join('\n');
  const { entries } = parsePerspectiveEvents(BODY);
  const model = { entries };
  const alle = entries.map((_, i) => i);
  const tag = (html, iso) => {
    const start = html.indexOf(`data-ev-day="${iso}"`);
    expect(start).toBeGreaterThan(-1);
    const ende = html.indexOf('data-ev-day=', start + 1);
    return html.slice(start, ende < 0 ? undefined : ende);
  };
  const kalender = (mode, anchorIso) =>
    buildEventsCalendarHtml(model, alle, {
      todayIso: '2026-12-19',
      anchorIso,
      mode,
      L,
      lang: 'de',
    });

  it('belegt den Jahrestag in Monat und Woche', () => {
    for (const mode of ['month', 'week']) {
      const html = kalender(mode, '2026-12-19');
      expect(tag(html, '2026-12-17'), mode).toContain('Geburtstag Emil');
      // Woche: Hinweis und Text des Eintrags; Monat (4T-003287): nur der
      // Hinweis am Punkt.
      expect(html.split('Geburtstag Emil').length, mode).toBe(mode === 'week' ? 3 : 2);
      expect(tag(html, '2026-12-15'), mode).toContain('Zahnarzt');
    }
  });

  it('belegt jedes Jahr ab dem Ursprungsjahr und keines davor', () => {
    const tage = [...calendarDayMap(entries, [0], '1948-01-01', '1953-12-31').keys()];
    expect(tage).toEqual(['1950-12-17', '1951-12-17', '1952-12-17', '1953-12-17']);
    expect(calendarDayMap(entries, [3], '2026-01-01', '2027-12-31').size).toBe(0);
    expect(calendarDayMap(entries, [0], '2026-12-17', '2026-12-17').get('2026-12-17')).toEqual([
      { index: 0, kind: 'single' },
    ]);
  });

  it('lässt einen wiederkehrenden Eintrag mit Ende eine Spanne an seinem Ursprung', () => {
    expect(tag(kalender('month', '2026-12-19'), '2026-12-17')).not.toContain('Messe');
    expect([...calendarDayMap(entries, [1], '2024-12-01', '2026-12-31')]).toEqual([
      ['2024-12-16', [{ index: 1, kind: 'start' }]],
      ['2024-12-17', [{ index: 1, kind: 'mid' }]],
      ['2024-12-18', [{ index: 1, kind: 'end' }]],
    ]);
  });

  it.each([
    ['2027-03-01', undefined],
    ['2027-02-28', { leapDay: true }],
  ])(
    'zeigt den 29. Februar in allen Ansichten am %s, Schalter %j (4T-003282)',
    (tagIso, legacy) => {
      const schalttag = '| 2024-02-29 | 2024-02-29 | Tagung | termin | | x | | | |';
      const block = `${schalttag}\n| 2024-02-29 | | Schalttag | geburtstag | | x | | | |`;
      const ansicht = (view, todayIso) =>
        renderPerspectiveEventsViewer(`view: ${view}\n${block}`, {
          todayIso,
          labels: LABELS,
          legacy,
        });
      for (const mode of ['month', 'week']) {
        expect(tag(ansicht(mode, tagIso), tagIso), mode).toContain('Schalttag');
      }
      // 4T-003285: auf der Zeitachse als Punkt am Tag des Vorkommens, mit
      // Schalter 4 in der Liste.
      expect(ansicht('timeline', '2027-01-10')).toContain(`data-ev-dayopen="${tagIso}"`);
      const liste = renderPerspectiveEventsViewer(`view: timeline\n${block}`, {
        todayIso: '2027-01-10',
        labels: LABELS,
        legacy: { ...legacy, timelineList: true },
      });
      expect(liste).toContain(`pev-tl-date">${tagIso}<`);
      // 4T-003286: in der bisherigen Übersicht (Schalter 5) am Tag des Vorkommens;
      // die Kacheln prüft perspective-events-uebersicht.test.js.
      const uebersicht = renderPerspectiveEventsViewer(`view: dashboard\n${block}`, {
        todayIso: '2027-01-10',
        labels: LABELS,
        legacy: { ...legacy, dashboard: true },
      });
      expect(uebersicht).toContain(`pev-dash-date">${tagIso}<`);
      // 4T-003293: Im Gantt steht der Eintrag an seinem Ursprung; nur mit
      // Schalter 10 wandert er samt Ende, der Balken bleibt einen Tag lang.
      expect(ansicht('gantt', '2027-01-10')).toContain('Tagung · 2024-02-29 – 2024-02-29');
      const bisherGantt = renderPerspectiveEventsViewer(`view: gantt\n${block}`, {
        todayIso: '2027-01-10',
        labels: LABELS,
        legacy: { ...legacy, gantt: true },
      });
      expect(bisherGantt).toContain(`Tagung · ${tagIso} – ${tagIso}`);
      const jahre = calendarDayMap(
        [{ date: '2024-02-29', recurring: true }],
        [0],
        '2027-01-01',
        '2028-12-31',
        legacy,
      );
      expect([...jahre.keys()]).toEqual([tagIso, '2028-02-29']);
    },
  );

  it('führt ihn in der Timeline-Liste (Schalter 4) an seinem nächsten Vorkommen', () => {
    const html = buildEventsTimelineHtml(model, alle, {
      todayIso: '2026-12-10',
      L,
      lang: 'de',
      legacy: { timelineList: true },
    });
    expect(html).toContain('pev-tl-date">2026-12-17<');
    expect(html).not.toContain('1950');
    // Spanne und künftiger Termin bleiben an ihrem Zeitpunkt.
    expect(html).toContain('pev-tl-date">2024-12-16<');
    expect(html).toContain('pev-tl-date">2028-12-17<');
    // Nach dem Jahrestag gilt das Vorkommen des Folgejahres.
    expect(timelineGroups(entries, [0], '2026-12-19')).toEqual([
      { year: 2027, months: [{ monthIndex: 11, items: [{ index: 0, dateIso: '2027-12-17' }] }] },
    ]);
  });

  it('gilt ebenso im Aufbau der Render-Strecke (Lesemodus und HTML-Export)', () => {
    const opts = { todayIso: '2026-12-10', lang: 'de', labels: LABELS };
    const monat = renderPerspectiveEventsViewer(`view: month\n${BODY}`, opts);
    expect(tag(monat, '2026-12-17')).toContain('Geburtstag Emil');
    // 4T-003285: Zeitachse mit dem Punkt am Vorkommen, mit Schalter 4 die Liste.
    const achse = renderPerspectiveEventsViewer(`view: timeline\n${BODY}`, opts);
    expect(achse).toContain('data-ev-dayopen="2026-12-17" title="Geburtstag Emil"');
    const liste = renderPerspectiveEventsViewer(`view: timeline\n${BODY}`, {
      ...opts,
      legacy: { timelineList: true },
    });
    expect(liste).toContain('pev-tl-date">2026-12-17<');
  });
});

// --- 4T-003287: Kalender nach dem Vorbild ------------------------------------------------

describe('perspective-events — Kalender mit Punkten und Kalenderwoche (4T-003287)', () => {
  const KL = {
    ...LABELS,
    'events.cal.more': '+{n} weitere',
    'events.cal.moreDots': '+{n}',
    'events.cal.weekTitle': 'KW {week} ({d1}.{m1} – {d2}.{m2}.{y2})',
    'events.day.open': 'Tagesfenster öffnen',
  };
  const LK = (key) => KL[key] ?? key;
  const ZEHN = Array.from(
    { length: 10 },
    (_, i) => `| 2026-12-18 | | Freitag ${i + 1} | termin | | | | | |`,
  );
  const BODY = [
    '| 2026-12-16 | | Eins | termin | | | | | |',
    '| 2026-12-16 | | Zwei | geburtstag | | | | | |',
    '| 2026-12-16 | | Drei | projekt | | | | | |',
    '| 2026-12-16 | | Vier | | | | | | |',
    '| 1950-12-17 | | Geburtstag Emil | geburtstag | Notiz\\nzweite Zeile | x | | | |',
    '| 2026-12-14 | 2026-12-15 | Messe | termin | | | | | |',
    '| 2026-12-21 | | <img src=x onerror=alert(1)> | | | | | | |',
    ...ZEHN,
  ].join('\n');
  const { entries } = parsePerspectiveEvents(BODY);
  const model = { entries };
  const alle = entries.map((_, i) => i);
  const kalender = (mode, anchorIso, { todayIso = '2026-12-19', legacy } = {}) =>
    buildEventsCalendarHtml(model, alle, { todayIso, anchorIso, mode, L: LK, lang: 'de', legacy });
  // Inhalt einer Tageszelle bis zur nächsten.
  const tag = (html, iso) => {
    const start = html.indexOf(`data-ev-day="${iso}"`);
    expect(start, iso).toBeGreaterThan(-1);
    const ende = html.indexOf('data-ev-day=', start + 1);
    return html.slice(start, ende < 0 ? undefined : ende);
  };
  // Klassen einer Tageszelle.
  const klassen = (html, iso) => {
    const m = new RegExp(`<div class="([^"]*)" data-ev-day="${iso}"`).exec(html);
    expect(m, iso).not.toBeNull();
    return m[1].split(' ');
  };
  const zahl = (text, muster) => (text.match(muster) || []).length;

  it('Monat: je Eintrag ein Punkt in Kategorie-Farbe, höchstens drei, danach «+n»', () => {
    const html = kalender('month', '2026-12-19');
    const voll = tag(html, '2026-12-16');
    expect(zahl(voll, /class="pev-cal-dot"/g)).toBe(3);
    expect(voll).toContain('<span class="pev-cal-dot" data-ev-cat="termin" title="Eins"></span>');
    expect(voll).toContain('data-ev-cat="geburtstag" title="Zwei"');
    expect(voll).toContain('title="+1 weitere">+1</span>');
    expect(voll).not.toContain('Vier');
    // Eine Spanne trägt an jedem ihrer Tage einen Punkt.
    expect(tag(html, '2026-12-14')).toContain('title="Messe"');
    expect(tag(html, '2026-12-15')).toContain('title="Messe"');
    // Keine Text-Einträge mehr im Monat.
    expect(html).not.toContain('pev-event-chip');
    // Der Hinweis kommt aus dem Dokument und bleibt Text.
    expect(tag(html, '2026-12-21')).toContain('title="&lt;img src=x onerror=alert(1)&gt;"');
    expect(html).not.toContain('<img');
  });

  it('Monat: hebt Wochenende und heute nur im laufenden Monat hervor', () => {
    const html = kalender('month', '2026-12-19');
    expect(klassen(html, '2026-12-19')).toEqual(
      expect.arrayContaining(['pev-cal-today', 'pev-cal-weekend']),
    );
    expect(klassen(html, '2026-12-20')).toContain('pev-cal-weekend');
    expect(klassen(html, '2026-12-18')).not.toContain('pev-cal-weekend');
    // Der 2. Januar ist ein Samstag des Folgemonats: abgeschwächt, nicht hervorgehoben.
    expect(klassen(html, '2027-01-02')).toContain('pev-cal-out');
    expect(klassen(html, '2027-01-02')).not.toContain('pev-cal-weekend');
    // Heute in einem fremden Monat des Rasters: ohne Markierung.
    const november = kalender('month', '2026-11-15', { todayIso: '2026-12-01' });
    expect(klassen(november, '2026-12-01')).toContain('pev-cal-out');
    expect(klassen(november, '2026-12-01')).not.toContain('pev-cal-today');
  });

  it('Monat: jeder Tag öffnet das Tagesfenster, auch einer des fremden Monats', () => {
    const html = kalender('month', '2026-12-19');
    expect(html).toContain('data-ev-day="2026-12-16" data-ev-dayopen="2026-12-16"');
    expect(html).toContain('data-ev-day="2026-11-30" data-ev-dayopen="2026-11-30"');
  });

  it.each([
    ['2026-12-19', 'KW 51 (14.12 – 20.12.2026)'],
    ['2026-12-31', 'KW 53 (28.12 – 03.01.2027)'],
    ['2027-01-03', 'KW 53 (28.12 – 03.01.2027)'],
    ['2027-01-04', 'KW 1 (04.01 – 10.01.2027)'],
    ['2026-01-01', 'KW 1 (29.12 – 04.01.2026)'],
  ])('Woche: Kalenderwoche nach ISO 8601 im Titel, Anker %s', (anker, titel) => {
    expect(kalender('week', anker)).toContain(`<span class="pev-cal-title">${titel}</span>`);
  });

  it('Woche: zeigt alle Einträge eines Tages ohne Grenze', () => {
    const freitag = tag(kalender('week', '2026-12-19'), '2026-12-18');
    expect(zahl(freitag, /class="pev-event-chip/g)).toBe(10);
    expect(freitag).toContain('>Freitag 10<');
    expect(freitag).not.toContain('weitere');
  });

  it('Woche: nennt bei wiederkehrenden das Alter am angezeigten Tag, Hinweis mit Notizen', () => {
    const dez = tag(kalender('week', '2026-12-19'), '2026-12-17');
    expect(dez).toContain('>Geburtstag Emil (76.)<');
    expect(dez).toContain('title="Geburtstag Emil\nNotiz\nzweite Zeile"');
    expect(tag(kalender('week', '2027-12-17'), '2027-12-17')).toContain('(77.)');
    // Im Ursprungsjahr gibt es noch kein Alter.
    const ursprung = tag(kalender('week', '1950-12-17'), '1950-12-17');
    expect(ursprung).toContain('>Geburtstag Emil<');
    expect(ursprung).not.toContain('(0.)');
  });

  it('Woche: hebt Wochenende und heute hervor, die Tagesbeschriftung öffnet das Tagesfenster', () => {
    const html = kalender('week', '2026-12-19');
    expect(klassen(html, '2026-12-19')).toEqual(
      expect.arrayContaining(['pev-cal-today', 'pev-cal-weekend']),
    );
    expect(klassen(html, '2026-12-17')).not.toContain('pev-cal-weekend');
    expect(tag(html, '2026-12-17')).toContain(
      '<button type="button" class="pev-cal-num pev-cal-dayopen" data-ev-dayopen="2026-12-17" ' +
        'title="Tagesfenster öffnen">17</button>',
    );
    // Die Einträge selbst springen weiter zur Zeile.
    expect(tag(html, '2026-12-17')).toContain('data-ev-jump="4"');
    expect(html).not.toContain('data-ev-day="2026-12-17" data-ev-dayopen');
  });

  it('Schalter 6 bringt Text-Einträge im Monat, die Grenze acht und den Sprung zurück', () => {
    const legacy = { calendar: true };
    const monat = kalender('month', '2026-12-19', { legacy });
    const voll = tag(monat, '2026-12-16');
    expect(zahl(voll, /class="pev-event-chip/g)).toBe(3);
    expect(voll).toContain('>Eins</button>');
    expect(voll).toContain('+1 weitere');
    expect(monat).not.toContain('pev-cal-dot');
    expect(monat).not.toContain('data-ev-dayopen');
    const woche = kalender('week', '2026-12-19', { legacy });
    const freitag = tag(woche, '2026-12-18');
    expect(zahl(freitag, /class="pev-event-chip/g)).toBe(8);
    expect(freitag).toContain('+2 weitere');
    expect(woche).not.toContain('data-ev-dayopen');
    // Kalenderwoche, Wochenende und Alter sind neu und nicht schaltbar.
    expect(woche).toContain('KW 51 (14.12 – 20.12.2026)');
    expect(klassen(woche, '2026-12-19')).toContain('pev-cal-weekend');
    expect(tag(woche, '2026-12-17')).toContain('(76.)');
  });

  it('übergibt die neuen Texte auch der Render-Strecke', () => {
    for (const key of ['events.cal.weekTitle', 'events.cal.moreDots', 'events.day.open']) {
      expect(PORTABLE_EVENT_LABEL_KEYS, key).toContain(key);
    }
    const html = renderPerspectiveEventsViewer(`view: week\n${BODY}`, {
      todayIso: '2026-12-19',
      lang: 'de',
      labels: KL,
    });
    expect(html).toContain('KW 51 (14.12 – 20.12.2026)');
  });
});

// --- 4T-003284: Zeitraum-Filter nach Überlappung ---------------------------------------

describe('perspective-events — Zeitraum-Filter nach Überlappung (4T-003284)', () => {
  const treffer = (entry, from, to) =>
    matchesEventFilter(entry, { ...emptyFilterSpec(), from, to });
  const messe = { date: '2026-07-20', end: '2026-07-25', text: 'Messe' };

  it('nimmt eine Spanne auf, die den Zeitraum nur berührt oder umschließt', () => {
    expect(treffer(messe, '2026-07-23', '2026-07-31')).toBe(true); // ragt von links hinein
    expect(treffer(messe, '2026-07-01', '2026-07-22')).toBe(true); // ragt nach rechts hinaus
    expect(treffer(messe, '2026-07-22', '2026-07-23')).toBe(true); // umschließt den Zeitraum
    expect(treffer(messe, '2026-07-25', '')).toBe(true); // letzter Tag, Grenze zählt mit
    expect(treffer(messe, '', '2026-07-20')).toBe(true); // erster Tag, Grenze zählt mit
  });

  it('lässt weg, was ganz vor oder ganz nach dem Zeitraum liegt', () => {
    expect(treffer(messe, '2026-07-26', '')).toBe(false);
    expect(treffer(messe, '', '2026-07-19')).toBe(false);
    // Ein Ende vor dem Beginn zählt wie in den Ansichten als kein Ende.
    expect(treffer({ date: '2026-07-20', end: '2026-07-10' }, '2026-07-01', '2026-07-15')).toBe(
      false,
    );
    expect(treffer({ date: '2026-07-20', end: 'defekt' }, '2026-07-20', '2026-07-20')).toBe(true);
  });

  it('prüft einen wiederkehrenden Eintrag nur an seinem Ursprungsdatum', () => {
    const geburtstag = { date: '1950-12-17', text: 'Geburtstag Emil', recurring: true };
    expect(treffer(geburtstag, '2026-12-01', '2026-12-31')).toBe(false);
    expect(treffer(geburtstag, '1950-12-01', '1950-12-31')).toBe(true);
  });

  it('nimmt einen Eintrag ohne Zeitpunkt nur bei gesetztem «Von» heraus', () => {
    const offen = { date: '', text: 'Noch ohne Termin' };
    expect(treffer(offen, '2026-07-01', '')).toBe(false);
    expect(treffer(offen, '2026-07-01', '2026-07-31')).toBe(false);
    expect(treffer(offen, '', '2026-07-31')).toBe(true);
    expect(treffer({ date: 'defekt' }, '', '2026-07-31')).toBe(false);
  });

  it('rechnet «Diese Woche» auch am Sonntag ab dem Montag davor', () => {
    expect(datePresetRange('thisWeek', '2026-07-19')).toEqual({
      from: '2026-07-13',
      to: '2026-07-19',
    });
  });

  it('wendet einen gespeicherten Filter mit seinen festen Grenzen an', () => {
    const model = parsePerspectiveEvents(
      [
        'filter: Ende Juli := from=2026-07-23; to=2026-07-31',
        '| 2026-07-20 | 2026-07-25 | Messe | termin | | | | | |',
        '| 2026-07-30 | | Abgabe | projekt | | | | | |',
        '| 2026-08-01 | | Urlaub | termin | | | | | |',
      ].join('\n'),
    );
    expect(model.errors).toEqual([]);
    const gespeichert = model.savedFilters[0].spec;
    expect([gespeichert.from, gespeichert.to]).toEqual(['2026-07-23', '2026-07-31']);
    expect(filterEventIndices(model.entries, gespeichert)).toEqual([0, 1]);
  });
});

// --- 4T-000722: Gantt-Ansicht -------------------------------------------------------------

// 4T-003293: Diese Fälle beschreiben die bisherige Gantt-Ansicht und laufen
// deshalb mit Schalter 10; die neue prüft test/unit/renderer/ereignisse-gantt.test.js.
describe('perspective-events — Gantt-Ansicht (4T-000722, Schalter 10)', () => {
  const BISHER = normalisiereEventsLegacy({ gantt: true });
  const GANTT_LABELS = {
    ...LABELS,
    'events.view.empty': 'Keine Ereignisse in dieser Ansicht',
    'events.gantt.recurring': 'Wiederkehr: nächstes Vorkommen',
    'events.link.tipPredecessors': 'Vorgänger:',
    'events.milestone.days': '{n} Tage',
    'calendar.today': 'Heute',
  };
  const LG = (key) => GANTT_LABELS[key] ?? key;
  // Vorgänger/Nachfolger sind bidirektional gepflegt (e1 -> e2), dazu ein
  // Ereignis ohne Ende, ein wiederkehrendes und ein Meilenstein-Träger.
  const BODY = [
    '| 2026-08-01 | 2026-09-15 | Konzeptphase | projekt | | | e1 | | e2 |',
    '| 2026-09-16 | 2026-12-20 | Umsetzung | projekt | | | e2 | e1 | |',
    '| 2026-09-20 | | Freigabe | termin | | | | | |',
    '| 1990-03-10 | | Geburtstag Anna | geburtstag | | x | | | |',
    '| 2023-10-19 | | Tausend Tage | projekt | | | | | |',
  ].join('\n');
  const model = parsePerspectiveEvents(BODY);
  const all = model.entries.map((_, i) => i);
  const html = buildEventsGanttHtml(model, all, {
    todayIso: '2026-07-15',
    L: LG,
    lang: 'de',
    legacy: BISHER,
  });

  it('setzt Achse, Gitter-Marken und die gewählte Einheit', () => {
    // Die Wiederkehr zieht die Spanne bis 2027-03-10, das ergibt Monate;
    // die Achse beginnt beim frühesten Eintrag (2023-10-19), auf den
    // Monats-Ersten gerundet.
    expect(html).toContain('data-ev-gantt-unit="month"');
    expect(html).toContain('class="pev-gantt-tick"');
    expect(html).toContain('>Okt. 23<');
    // Ausgedünnt auf die Ober-Grenze, nicht eine Marke je Monat.
    expect((html.match(/pev-gantt-tick/g) || []).length).toBeLessThanOrEqual(16);
  });

  it('zeichnet Balken mit Breite und Rauten ohne Breite', () => {
    expect(html).toMatch(
      /class="pev-event-chip pev-chip-gantt-bar" data-ev-cat="projekt" style="left: [\d.]+%; width: [\d.]+%"/,
    );
    expect(html).toMatch(/pev-chip-gantt-point" data-ev-cat="termin" style="left: [\d.]+%"/);
    // Sprung-Ziel und sprechender Titel je Chip.
    expect(html).toContain('data-ev-jump="0"');
    expect(html).toContain('title="Konzeptphase · 2026-08-01 – 2026-09-15"');
    expect(html).toContain('title="Freigabe · 2026-09-20"');
  });

  it('markiert Wiederkehr, Meilenstein und Verknüpfungs-Zahl in der Label-Spalte', () => {
    expect(html).toContain('title="Wiederkehr: nächstes Vorkommen">↻');
    // Verschobenes Vorkommen statt Ursprungs-Datum.
    expect(html).toContain('title="Geburtstag Anna · 2027-03-10"');
    expect(html).toContain('title="1000 Tage">★');
    // 4T-003290: getrennte Zahlen; das Ketten-Zeichen gehört zu Schalter 9.
    expect(html).toContain('title="Vorgänger:&#10;• 2026-08-01: Konzeptphase">← 1');
  });

  it('legt Heute-Linie und Abhängigkeits-Linie als Overlay darüber', () => {
    expect(html).toContain('<svg class="pev-gantt-overlay"');
    expect(html).toMatch(/<line class="pev-gantt-today" x1="[\d.]+%"/);
    expect(html).toContain('<title>Heute</title>');
    expect(html).toMatch(/<line class="pev-gantt-link" x1="[\d.]+%" y1="[\d.]+%"/);
  });

  it('lässt die Heute-Linie weg, wenn der Stichtag außerhalb der Spanne liegt', () => {
    // Ohne Wiederkehr endet die Spanne mit dem letzten Ereignis; ein
    // Stichtag dahinter liegt außerhalb der Achse.
    const eng = parsePerspectiveEvents('| 2026-08-01 | 2026-09-15 | Konzeptphase | projekt |');
    const spaeter = buildEventsGanttHtml(eng, [0], {
      todayIso: '2030-01-01',
      L: LG,
      lang: 'de',
      legacy: BISHER,
    });
    expect(spaeter).toContain('pev-chip-gantt-bar');
    expect(spaeter).not.toContain('pev-gantt-today');
  });

  it('meldet die leere Menge statt einer Achse', () => {
    const leer = buildEventsGanttHtml(model, [], { todayIso: '2026-07-15', L: LG, lang: 'de' });
    expect(leer).toContain('Keine Ereignisse in dieser Ansicht');
    expect(leer).not.toContain('pev-gantt-tick');
  });

  it('Viewer rendert die Gantt-Direktive in den Anzeige-Wrapper', () => {
    const viewer = renderPerspectiveEventsViewer(`view: gantt\n${BODY}`, {
      todayIso: '2026-07-15',
      lang: 'de',
      labels: GANTT_LABELS,
    });
    expect(viewer).toContain('data-ev-display="gantt"');
    expect(viewer).toContain('class="pev-viewbtn active" data-ev-viewbtn="gantt"');
    expect(viewer).toContain('pev-gantt-body');
  });

  it('führt die Gantt-Label-Keys in der Portable-Label-Liste', () => {
    expect(PORTABLE_EVENT_LABEL_KEYS).toContain('events.gantt.recurring');
    expect(PORTABLE_EVENT_LABEL_KEYS).toContain('events.link.indicator');
  });
});

// --- 4T-000515: Aggregations-Tabelle ------------------------------------------------------

describe('perspective-events — Aggregations-Tabelle (4T-000515)', () => {
  it('Quell-Zeile, Titel-Fallback kursiv, nur Bearbeiten, kein Formular', () => {
    const aggModel = {
      view: null,
      savedFilters: [],
      query: '',
      errors: [],
      entries: [
        {
          date: '1990-03-10',
          end: '',
          text: 'Anna',
          textFallback: true,
          category: 'geburtstag',
          notes: '',
          recurring: true,
          id: null,
          predecessors: [],
          successors: [],
          line: 0,
          source: { path: 'C:/bereich/Anna.md', name: 'Anna', mtimeMs: 123 },
        },
        {
          date: '2020-01-01',
          end: '',
          text: '',
          category: 'projekt',
          notes: '',
          recurring: false,
          id: null,
          predecessors: [],
          successors: [],
          line: 0,
          source: { path: 'C:/bereich/Projekt.md', name: 'Projekt', mtimeMs: 456 },
        },
      ],
    };
    const html = buildEventsTableHtml(aggModel, { aggregation: true });
    expect(html).toContain('pev-agg-row');
    expect(html).toContain('data-ev-source="C:/bereich/Anna.md"');
    expect(html).toContain('data-ev-mtime="123"');
    expect(html).toContain('class="pev-source"');
    expect(html).toContain('pev-text-fallback');
    expect(html).toContain('pev-edit-btn');
    expect(html).not.toContain('pev-dup-btn');
    expect(html).not.toContain('pev-del-btn');
    expect(html).not.toContain('pev-add-form');
    // Leerer Text erzeugt in der Aggregation keinen missingText-Hinweis
    // (der Titel-Fallback ist definiert).
    expect(html).not.toContain('data-ev-hint="missingText"');
  });
});

// 4T-003290: Die Anzeige der Verknüpfungen (getrennte Zahlen, mit Schalter 9
// das Ketten-Zeichen) prüft test/unit/events-verknuepfungen.test.js.
