// 4T-003285 (Epic 3E-000504, Story 4S-000374): Zeitachse des Ereignis-Blocks.
// Rechnung (events-timeline.js) und Markup (perspective-events-timeline.js)
// gegen die Referenz-Analyse «Ereignisse», Abschnitt 7.4: Bereich aus ganzen
// Monaten, Position und Breite in Prozent, Spuren, Start nach «Heute»,
// Verschieben um den Zeitraum, Leer-Text, Heute-Linie und Schalter 4
// («Bisheriges Verhalten», die bisherige Liste). Alle Fälle mit festem
// Stichtag. Die Klick-Wege prüft test/unit/renderer/ereignisse-zeitachse.test.js.
import { describe, it, expect } from 'vitest';
import {
  TIMELINE_ZOOMS,
  TIMELINE_ZOOM_DEFAULT,
  timelineMonths,
  timelineHomeStart,
  timelineShiftStart,
  timelineAxis,
  timelinePosition,
  timelineItems,
} from '../../src/shared/events/events-timeline.js';
import {
  buildEventsTimelineHtml,
  renderPerspectiveEventsViewer,
  PORTABLE_EVENT_LABEL_KEYS,
} from '../../src/shared/markdown/perspective-events.js';
import { parsePerspectiveEvents } from '../../src/shared/events/events-fence.js';

const LABELS = {
  'events.timeline.earlier': 'Früher',
  'events.timeline.later': 'Später',
  'events.timeline.zoom': 'Zeitraum',
  'events.timeline.months': '{n} Monate',
  'events.timeline.empty': 'Keine Ereignisse im gewählten Zeitraum',
  'events.view.empty': 'Keine Ereignisse in dieser Ansicht',
  'calendar.today': 'Heute',
};
const L = (key) => LABELS[key] ?? key;

const HEUTE = '2026-07-15';
const BODY = [
  '| 2026-01-10 | 2026-04-15 | Umbau | projekt | | | | | |',
  '| 2026-05-01 | 2026-06-30 | Messe | termin | | | | | |',
  '| 2026-06-15 | 2026-07-15 | Kur | | | | | | |',
  '| 2026-08-10 | 2026-08-10 | Tagung | termin | | | | | |',
  '| 2026-07-20 | | Workshop | termin | | | | | |',
  '| 1990-08-05 | | Geburtstag Anna | geburtstag | | x | | | |',
  '| 1990-03-10 | | Geburtstag Ben | geburtstag | | x | | | |',
  '| 2027-01-01 | | Neujahr | | | | | | |',
  '| 2026-09-20 | 2026-12-01 | Herbst | projekt | | | | | |',
  '| 2025-01-01 | 2025-02-01 | Längst vorbei | projekt | | | | | |',
].join('\n');
const { entries } = parsePerspectiveEvents(BODY);
const model = { entries };
const alle = entries.map((_, i) => i);
const achse = (start, monate, heute = HEUTE) => timelineAxis(start, monate, heute);
const zeitachse = (opts = {}) =>
  buildEventsTimelineHtml(model, alle, { todayIso: HEUTE, L, lang: 'de', ...opts });
// Intl setzt um den Bis-Strich schmale Leerzeichen; für den Vergleich normale.
const titel = (html) => html.match(/pev-cal-title">([^<]*)</)[1].replace(/\s/g, ' ');

describe('Zeitachse: Zeitraum und Navigation (4T-003285, AK2)', () => {
  it('kennt die Zeiträume 3, 6 und 12 Monate mit der Vorgabe 6', () => {
    expect(TIMELINE_ZOOMS).toEqual([3, 6, 12]);
    expect(TIMELINE_ZOOM_DEFAULT).toBe(6);
    expect(['3', 6, 12, 5, null, 'x'].map(timelineMonths)).toEqual([3, 6, 12, 6, 6, 6]);
  });

  it('beginnt nach «Heute» am Monatsersten des laufenden Monats minus der halben Dauer', () => {
    expect(timelineHomeStart(HEUTE, 3)).toBe('2026-06-01');
    expect(timelineHomeStart(HEUTE, 6)).toBe('2026-04-01');
    expect(timelineHomeStart(HEUTE, 12)).toBe('2026-01-01');
    // Über den Jahreswechsel und vom Monatsletzten aus.
    expect(timelineHomeStart('2026-03-31', 12)).toBe('2025-09-01');
    expect(timelineHomeStart('kein Datum', 6)).toBeNull();
  });

  it('verschiebt den Start um ganze Monate auf den Monatsersten', () => {
    expect(timelineShiftStart('2026-04-01', 6)).toBe('2026-10-01');
    expect(timelineShiftStart('2026-04-01', -6)).toBe('2025-10-01');
    expect(timelineShiftStart('2026-01-31', 3)).toBe('2026-04-01');
    expect(timelineShiftStart('', 3)).toBeNull();
  });

  it('reicht vom Monatsersten des Startmonats bis zum Letzten des letzten Monats', () => {
    const a = achse(null, null);
    expect([a.months, a.startIso, a.endIso]).toEqual([6, '2026-04-01', '2026-09-30']);
    expect(a.columns.map((c) => c.days)).toEqual([30, 31, 30, 31, 31, 30]);
    expect(a.columns.map((c) => c.current)).toEqual([false, false, false, true, false, false]);
    // Ein Start mitten im Monat gilt als dessen Erster.
    expect(achse('2026-02-17', 3).startIso).toBe('2026-02-01');
    expect(achse('2026-02-17', 3).endIso).toBe('2026-04-30');
    // Schaltjahr am Ende des Bereichs.
    expect(achse('2027-12-01', 3).endIso).toBe('2028-02-29');
  });

  it('nennt das Jahr an den Spalten, deren Jahr vom Startjahr abweicht', () => {
    const a = achse('2026-11-01', 6);
    expect(a.columns.map((c) => c.showYear)).toEqual([false, false, true, true, true, true]);
    expect(a.columns.map((c) => c.y)).toEqual([2026, 2026, 2027, 2027, 2027, 2027]);
  });

  it('führt die Heute-Linie nur, wenn heute im Zeitraum liegt', () => {
    expect(achse(null, 6).todayPct).toBeCloseTo(((3 + 14 / 31) * 100) / 6, 2);
    expect(achse('2026-08-01', 6).todayPct).toBeNull();
    expect(achse('2026-01-01', 6).todayPct).toBeNull();
    // Erster und letzter Tag des Zeitraums zählen dazu.
    expect(achse('2026-07-15', 3, '2026-07-01').todayPct).toBe(0);
    expect(achse('2026-05-01', 3, '2026-07-31').todayPct).not.toBeNull();
  });
});

describe('Zeitachse: Position, Breite und Spuren (4T-003285, AK1)', () => {
  const a = achse(null, 6);
  const { markers, bars, tracks } = timelineItems(entries, alle, a);
  const balken = (index) => bars.find((b) => b.index === index);

  it('legt einen Tag auf Monatsindex plus Tagesanteil, davor 0 und danach 100', () => {
    expect(timelinePosition(a, '2026-04-01')).toBe(0);
    expect(timelinePosition(a, '2026-07-01')).toBe(50);
    expect(timelinePosition(a, '2026-04-16')).toBeCloseTo(100 / 12, 2);
    expect(timelinePosition(a, '2026-03-31')).toBe(0);
    expect(timelinePosition(a, '2026-10-01')).toBe(100);
  });

  it('zeigt Einzeltermine im Zeitraum und wiederkehrende am ersten Vorkommen ab dem Start', () => {
    expect(markers.map((m) => [m.index, m.dateIso])).toEqual([
      [4, '2026-07-20'],
      [5, '2026-08-05'],
    ]);
    expect(markers[0].leftPct).toBeCloseTo(((3 + 19 / 31) * 100) / 6, 2);
    // Der Geburtstag im März fällt erst wieder hinter den Zeitraum, Neujahr
    // 2027 liegt außerhalb.
    expect(markers.some((m) => m.index === 6 || m.index === 7)).toBe(false);
    // Im Zeitraum davor steht er an seinem Vorkommen, nicht am Ursprung.
    const davor = timelineItems(entries, [6], achse('2025-10-01', 6));
    expect(davor.markers).toEqual([{ index: 6, dateIso: '2026-03-10', leftPct: 88.172 }]);
  });

  it('zeigt einen wiederkehrenden Eintrag nie vor seinem Ursprung', () => {
    const e = [{ date: '2026-08-05', recurring: true, text: 'Neu' }];
    expect(timelineItems(e, [0], achse('2025-04-01', 12)).markers).toEqual([]);
    expect(timelineItems(e, [0], achse('2026-04-01', 6)).markers[0].dateIso).toBe('2026-08-05');
    expect(timelineItems(e, [0], achse('2027-04-01', 6)).markers[0].dateIso).toBe('2027-08-05');
  });

  it('begrenzt eine Spanne auf den Zeitraum und rechnet den Endtag mit', () => {
    // Beginn vor dem Zeitraum: ab dem linken Rand bis einschließlich 15. April.
    expect([balken(0).leftPct, balken(0).startIso, balken(0).endIso]).toEqual([
      0,
      '2026-01-10',
      '2026-04-15',
    ]);
    expect(balken(0).widthPct).toBeCloseTo((15 / 30) * (100 / 6), 2);
    // Zwei ganze Monate sind zwei Monatsbreiten.
    expect(balken(1).leftPct).toBeCloseTo(100 / 6, 2);
    expect(balken(1).widthPct).toBeCloseTo(200 / 6, 2);
    // Ende hinter dem Zeitraum: bis zum rechten Rand.
    expect(balken(8).leftPct + balken(8).widthPct).toBeCloseTo(100, 2);
    // Eine Spanne ganz außerhalb fehlt.
    expect(balken(9)).toBeUndefined();
  });

  it('rechnet einen Balken mindestens ein Prozent breit und zeichnet mindestens zwei', () => {
    expect([balken(3).widthPct, balken(3).drawWidthPct]).toEqual([1, 2]);
    expect(balken(3).drawLeftPct).toBe(balken(3).leftPct);
    // Am rechten Rand rückt der gezeichnete Balken nach links, statt überzustehen.
    const rand = timelineItems([{ date: '2026-09-30', end: '2026-09-30' }], [0], a).bars[0];
    expect(rand.drawLeftPct + rand.drawWidthPct).toBeLessThanOrEqual(100);
    expect(rand.drawWidthPct).toBe(2);
  });

  it('legt Punkte in Spur 0 und Balken in die erste freie Spur darunter', () => {
    expect(tracks).toBe(3);
    expect(bars.map((b) => [b.index, b.track])).toEqual([
      [0, 1],
      [1, 1],
      [2, 2],
      [3, 1],
      [8, 1],
    ]);
    // Ohne Punkte beginnen die Balken in Spur 0.
    const ohne = timelineItems(entries, [0, 1, 2], a);
    expect(ohne.bars.map((b) => b.track)).toEqual([0, 0, 1]);
    expect(ohne.tracks).toBe(2);
    // Nur Punkte: eine Spur; nichts im Zeitraum: keine.
    expect(timelineItems(entries, [4], a).tracks).toBe(1);
    expect(timelineItems(entries, [7, 9], a).tracks).toBe(0);
  });

  it('hält in einer Spur einen Prozentpunkt Abstand nach jedem Balken', () => {
    const e = [
      { date: '2026-04-01', end: '2026-04-30' },
      { date: '2026-05-01', end: '2026-05-31' },
      { date: '2026-05-03', end: '2026-05-31' },
    ];
    // Der zweite beginnt unmittelbar am Ende des ersten, also innerhalb des
    // Abstands; der dritte passt hinter den ersten.
    expect(timelineItems(e, [0, 1, 2], a).bars.map((b) => b.track)).toEqual([0, 1, 0]);
  });

  it('lässt Einträge ohne gültigen Zeitpunkt aus und zählt ein Ende vor dem Beginn nicht', () => {
    const e = [
      { date: '', text: 'ohne' },
      { date: '2026-07-10', end: '2026-07-01', text: 'verdreht' },
    ];
    const ergebnis = timelineItems(e, [0, 1, 5], a);
    expect(ergebnis.bars).toEqual([]);
    expect(ergebnis.markers.map((m) => m.dateIso)).toEqual(['2026-07-10']);
  });
});

describe('Zeitachse: Darstellung (4T-003285, AK1 und AK2)', () => {
  it('trägt Kopf, Monatsspalten, Punkte, Balken und die Heute-Linie', () => {
    const html = zeitachse();
    expect(html).toContain(
      '<div class="pev-timeline pev-timeaxis" data-ev-ta-start="2026-04-01" data-ev-ta-months="6">',
    );
    expect(html).toContain('class="pev-cal-nav pev-ta-prev" title="Früher"');
    expect(html).toContain('class="pev-cal-nav pev-ta-next" title="Später"');
    expect(html).toContain('class="pev-cal-nav pev-ta-today-btn">Heute<');
    expect(html).toContain('<select class="pev-cal-nav pev-ta-zoom" title="Zeitraum">');
    expect(html).toContain('<option value="6" selected>6 Monate</option>');
    expect(html).toContain('<option value="12">12 Monate</option>');
    expect(titel(html)).toBe('Apr.–Sept. 2026');
    expect([...html.matchAll(/class="pev-ta-col( pev-ta-current)?">([^<]+)</g)]).toHaveLength(6);
    expect(html).toContain('<div class="pev-ta-col pev-ta-current">Jul</div>');
    expect((html.match(/class="pev-ta-track"/g) || []).length).toBe(3);
    expect(html).toContain(
      '<button type="button" class="pev-ta-marker" data-ev-cat="geburtstag" ' +
        'style="left: 68.817%" data-ev-dayopen="2026-08-05" title="Geburtstag Anna"></button>',
    );
    expect(html).toContain(
      'class="pev-event-chip pev-chip-ta-bar" data-ev-cat="termin" ' +
        'style="left: 16.667%; width: 33.333%" data-ev-jump="1" ' +
        'title="Messe\n2026-05-01 – 2026-06-30">Messe</button>',
    );
    expect(html).toContain(
      '<div class="pev-ta-today" style="left: 57.527%"><span class="pev-ta-today-label">Heute</span>',
    );
  });

  it('zeigt den gewählten Start und Zeitraum und nennt das Jahr am Jahreswechsel', () => {
    const html = zeitachse({ startIso: '2026-11-01', months: 3 });
    expect(html).toContain('data-ev-ta-start="2026-11-01" data-ev-ta-months="3"');
    expect(html).toContain('<option value="3" selected>3 Monate</option>');
    expect(titel(html)).toBe('Nov. 2026 – Jan. 2027');
    expect([...html.matchAll(/class="pev-ta-col[^"]*">([^<]+)</g)].map((m) => m[1])).toEqual([
      'Nov',
      'Dez',
      'Jan. 2027',
    ]);
    // Heute liegt nicht im Zeitraum.
    expect(html).not.toContain('pev-ta-today"');
  });

  it('meldet einen leeren Zeitraum und lässt dort die Heute-Linie weg', () => {
    const html = buildEventsTimelineHtml(model, [7, 9], { todayIso: HEUTE, L, lang: 'de' });
    expect(html).toContain('pev-dash-empty">Keine Ereignisse im gewählten Zeitraum<');
    expect(html).toContain('pev-ta-months');
    expect(html).not.toContain('pev-ta-body');
    expect(html).not.toContain('pev-ta-today"');
  });

  it('gibt Texte aus dem Dokument nur escaped aus', () => {
    const boese = [
      { date: '2026-07-20', text: '"><img src=x onerror=alert(1)>', category: 'x" onclick="y' },
      { date: '2026-07-01', end: '2026-07-31', text: '<script>alert(1)</script>' },
    ];
    const html = buildEventsTimelineHtml({ entries: boese }, [0, 1], {
      todayIso: HEUTE,
      L,
      lang: 'de',
    });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('onclick="y');
    expect(html).toContain('title="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"');
  });
});

describe('Zeitachse: Render-Strecke und Schalter 4 (4T-003285, AK4 und AK5)', () => {
  const opts = { todayIso: HEUTE, lang: 'de', labels: LABELS };

  it('steht im Lesemodus und im HTML-Export mit dem Start nach «Heute»', () => {
    const html = renderPerspectiveEventsViewer(`view: timeline\n${BODY}`, opts);
    expect(html).toContain('data-ev-display="timeline"');
    expect(html).toContain('data-ev-ta-start="2026-04-01" data-ev-ta-months="6"');
    expect(html).toContain('pev-ta-marker');
    expect(html).toContain('title="Früher"');
    expect(html).not.toContain('pev-tl-year');
  });

  it('führt die Texte der Zeitachse in der Liste der Render-Strecke', () => {
    for (const key of Object.keys(LABELS)) {
      expect(PORTABLE_EVENT_LABEL_KEYS, key).toContain(key);
    }
  });

  it('bringt mit Schalter 4 die bisherige Liste nach Jahr und Monat zurück', () => {
    const legacy = { timelineList: true };
    const html = renderPerspectiveEventsViewer(`view: timeline\n${BODY}`, { ...opts, legacy });
    expect(html).not.toContain('pev-timeaxis');
    expect(html).not.toContain('pev-ta-');
    expect(html).toContain('<div class="pev-timeline"><div class="pev-tl-year">2025</div>');
    expect(html).toContain('pev-tl-date">2026-08-05<');
    const leer = buildEventsTimelineHtml(model, [], { L, lang: 'de', legacy });
    expect(leer).toContain('Keine Ereignisse in dieser Ansicht');
  });
});
