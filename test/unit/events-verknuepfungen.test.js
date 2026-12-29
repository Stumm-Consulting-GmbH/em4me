// 4T-003290 (Epic 3E-000504): Verknüpfungen der Ereignisse nach dem Vorbild.
// Kern (getrenntes Anlegen und Lösen, ohne Selbst- und Doppel-Verknüpfung) und
// gezeichnetes Markup: getrennte Zahlen unter dem Zeitpunkt mit den Zeilen des
// Hinweistexts, im eingebetteten Bestand wie in der Aggregation, dieselben
// Zahlen in der Beschriftung des Balkenplans, und mit Schalter 9 das bisherige
// Ketten-Zeichen samt Knopf «Verknüpfen». Die Bedienung prüft
// test/unit/renderer/ereignisse-verknuepfungen.test.js.
import { describe, it, expect } from 'vitest';
import {
  addEventLink,
  cleanupEventLinks,
  removeEventLink,
} from '../../src/shared/events/events-core.js';
import { parsePerspectiveEvents } from '../../src/shared/events/events-fence.js';
import { normalisiereEventsLegacy } from '../../src/shared/events/events-legacy.js';
import {
  PORTABLE_EVENT_LABEL_KEYS,
  buildEventsGanttHtml,
  buildEventsTableHtml,
  renderPerspectiveEventsViewer,
} from '../../src/shared/markdown/perspective-events.js';
import {
  linkTipLines,
  resolveEventRef,
} from '../../src/shared/markdown/perspective-events-parts.js';

function mkEntry(over) {
  return {
    date: '',
    end: '',
    text: '',
    category: '',
    notes: '',
    recurring: false,
    id: null,
    predecessors: [],
    successors: [],
    line: 0,
    ...over,
  };
}

const BISHER = normalisiereEventsLegacy({ links: true });

describe('events-core — Verknüpfung anlegen und lösen (4T-003290)', () => {
  it('legt beide Seiten an und vergibt Kennungen erst bei der ersten Verknüpfung', () => {
    const entries = [
      mkEntry({ text: 'A' }),
      mkEntry({ text: 'B' }),
      mkEntry({ text: 'C', id: 'e7' }),
    ];
    expect(addEventLink(entries, 0, 1, 'predecessor')).toBe(true);
    expect(entries.map((e) => e.id)).toEqual(['e1', 'e2', 'e7']);
    expect(entries[0].predecessors).toEqual(['e2']);
    expect(entries[1].successors).toEqual(['e1']);
    expect(addEventLink(entries, 0, 2, 'successor')).toBe(true);
    expect(entries[0].successors).toEqual(['e7']);
    expect(entries[2].predecessors).toEqual(['e1']);
  });

  it('verknüpft weder einen Eintrag mit sich selbst noch dieselbe Richtung doppelt', () => {
    const entries = [mkEntry({ text: 'A' }), mkEntry({ text: 'B' })];
    expect(addEventLink(entries, 0, 0, 'predecessor')).toBe(false);
    expect(entries[0].id).toBeNull();
    expect(addEventLink(entries, 0, 1, 'predecessor')).toBe(true);
    // Anders als der bisherige Umschalter löst ein zweiter Aufruf nichts.
    expect(addEventLink(entries, 0, 1, 'predecessor')).toBe(false);
    expect(entries[0].predecessors).toEqual(['e2']);
    expect(entries[1].successors).toEqual(['e1']);
    expect(addEventLink(entries, 0, 5, 'successor')).toBe(false);
  });

  it('löst beide Seiten, auch einen verwaisten Verweis, und meldet Unbekanntes', () => {
    const entries = [
      mkEntry({ text: 'A', id: 'e1', predecessors: ['e2', 'weg'] }),
      mkEntry({ text: 'B', id: 'e2', successors: ['e1'] }),
    ];
    expect(removeEventLink(entries, 0, 'predecessor', 'e2')).toBe(true);
    expect(entries[0].predecessors).toEqual(['weg']);
    expect(entries[1].successors).toEqual([]);
    expect(removeEventLink(entries, 0, 'predecessor', 'weg')).toBe(true);
    expect(entries[0].predecessors).toEqual([]);
    expect(removeEventLink(entries, 0, 'predecessor', 'e2')).toBe(false);
    expect(removeEventLink(entries, 0, 'successor', '')).toBe(false);
  });

  it('bereinigt beim Löschen eines Eintrags weiter die Bezüge beider Seiten', () => {
    const entries = [mkEntry({ text: 'A' }), mkEntry({ text: 'B' }), mkEntry({ text: 'C' })];
    addEventLink(entries, 0, 1, 'successor');
    addEventLink(entries, 2, 1, 'predecessor');
    const entfernt = entries[1].id;
    entries.splice(1, 1);
    cleanupEventLinks(entries, entfernt);
    expect(entries[0].successors).toEqual([]);
    expect(entries[1].predecessors).toEqual([]);
  });
});

describe('Bezüge auflösen und Zeilen des Hinweistexts (4T-003290)', () => {
  const entries = [
    mkEntry({ date: '2026-01-05', text: 'Messe', id: 'a1' }),
    mkEntry({ text: 'Ohne Datum', id: 'b2' }),
    mkEntry({ date: '2026-03-01', text: 'Datei', source: { name: 'Projekt Alpha', path: 'p' } }),
  ];

  it('findet einen Eintrag über die Kennung, sonst über den Datei-Namen', () => {
    expect(resolveEventRef(entries, 'b2')).toBe(1);
    expect(resolveEventRef(entries, 'projekt alpha')).toBe(2);
    expect(resolveEventRef(entries, 'weg')).toBe(-1);
    expect(resolveEventRef(entries, '')).toBe(-1);
  });

  it('nennt je auffindbarem Bezug Datum und Text, ohne Datum nur den Text', () => {
    expect(linkTipLines(entries, ['a1', 'weg', 'b2', 'Projekt Alpha'])).toEqual([
      '• 2026-01-05: Messe',
      '• Ohne Datum',
      '• 2026-03-01: Datei',
    ]);
  });
});

describe('perspective-events — Zahlen der Verknüpfungen in der Tabelle (4T-003290, AK1)', () => {
  const BODY = [
    '| 2026-01-01 | | Anfang | | | | e1 | | e2, e3 |',
    '| 2026-01-02 | | Mitte <b>"fett"</b> | | | | e2 | e1 | e3 |',
    '| 2026-01-03 | | Ende | | | | e3 | e1, e2, weg | |',
    '| 2026-01-04 | | Allein | | | | | | |',
  ].join('\n');

  it('zeigt Vorgänger und Nachfolger getrennt unter dem Zeitpunkt, je nur über null', () => {
    const html = renderPerspectiveEventsViewer(BODY);
    expect(html).toContain(
      '<td class="pev-cell pev-date">2026-01-01<div class="pev-links">' +
        '<button type="button" class="pev-link-num" data-ev-link="successor"',
    );
    expect(html).toContain('>→ 2</button></div></td>');
    expect(html).toContain(
      'data-ev-link="predecessor" data-ev-link-tip="• 2026-01-01: Anfang" tabindex="-1">← 1</button>' +
        '<button type="button" class="pev-link-num" data-ev-link="successor" ' +
        'data-ev-link-tip="• 2026-01-03: Ende" tabindex="-1">→ 1</button>',
    );
    // Drei Zeilen tragen Zahlen, die unverknüpfte keine.
    expect((html.match(/class="pev-links"/g) || []).length).toBe(3);
    expect(html).toContain('<td class="pev-cell pev-date">2026-01-04</td>');
    // Weder Ketten-Zeichen noch Knopf «Verknüpfen» des bisherigen Verhaltens.
    expect(html).not.toContain('pev-link-ind');
    expect(html).not.toContain('pev-link-btn');
    expect(html).not.toContain('⛓');
  });

  it('zählt auch verwaiste Verweise, nennt im Hinweistext aber nur Auffindbares', () => {
    const html = renderPerspectiveEventsViewer(BODY);
    expect(html).toContain('>← 3</button>');
    expect(html).not.toContain('weg');
  });

  it('maskiert den Text eines verknüpften Eintrags im Attribut', () => {
    const html = renderPerspectiveEventsViewer(BODY);
    expect(html).toContain(
      'data-ev-link-tip="• 2026-01-02: Mitte &lt;b&gt;&quot;fett&quot;&lt;/b&gt;&#10;• 2026-01-03: Ende"',
    );
    expect(html).not.toContain('data-ev-link-tip="• 2026-01-02: Mitte <b>');
  });

  it('Schalter 9: Ketten-Zeichen mit Gesamtzahl und Knopf «Verknüpfen» wie bisher', () => {
    const html = renderPerspectiveEventsViewer(BODY, { legacy: BISHER });
    expect((html.match(/pev-link-ind/g) || []).length).toBe(3);
    expect(html).toContain(
      '<td class="pev-cell pev-date">2026-01-01<button type="button" class="pev-link-ind" ' +
        'data-i18n-title="events.link.indicator" tabindex="-1">⛓2</button></td>',
    );
    expect(html).toContain('⛓3');
    expect((html.match(/class="pev-link-btn"/g) || []).length).toBe(4);
    expect(html).not.toContain('pev-link-num');
    expect(html).not.toContain('pev-links');
  });
});

describe('perspective-events — Zahlen in der Aggregation (4T-003290, AK4)', () => {
  const quelle = (name) => ({ path: `C:/bereich/${name}.md`, name, mtimeMs: 1 });
  const aggModel = {
    view: null,
    savedFilters: [],
    query: '',
    errors: [],
    entries: [
      mkEntry({ date: '2026-01-01', text: 'Start', successors: ['ziel'], source: quelle('Start') }),
      mkEntry({
        date: '2026-02-01',
        text: 'Ziel',
        predecessors: ['Start', 'Fehlt'],
        source: quelle('Ziel'),
      }),
    ],
  };

  it('zeigt dieselben Zahlen, die Bezüge über den Datei-Namen aufgelöst', () => {
    const html = buildEventsTableHtml(aggModel, { aggregation: true });
    expect(html).toContain(
      '<button type="button" class="pev-link-num" data-ev-link="successor" ' +
        'data-ev-link-tip="• 2026-02-01: Ziel" tabindex="-1">→ 1</button>',
    );
    expect(html).toContain(
      'data-ev-link="predecessor" data-ev-link-tip="• 2026-01-01: Start" tabindex="-1">← 2</button>',
    );
    expect(html).not.toContain('pev-link-btn');
  });

  it('Schalter 9: Ketten-Zeichen und Knopf «Verknüpfen» wie bisher', () => {
    const html = buildEventsTableHtml(aggModel, { aggregation: true, legacy: BISHER });
    expect(html).toContain('⛓1');
    expect(html).toContain('⛓2');
    expect((html.match(/class="pev-link-btn"/g) || []).length).toBe(2);
    expect(html).not.toContain('pev-link-num');
  });
});

describe('perspective-events — Zahlen in der Beschriftung des Balkenplans (4T-003290)', () => {
  const LABELS = {
    'events.link.tipPredecessors': 'Vorgänger:',
    'events.link.tipSuccessors': 'Nachfolger:',
    'events.link.indicator': 'Verknüpfungen anzeigen',
  };
  const L = (key) => LABELS[key] ?? key;
  const model = parsePerspectiveEvents(
    [
      '| 2026-08-01 | 2026-09-15 | Konzeptphase | projekt | | | e1 | | e2 |',
      '| 2026-09-16 | 2026-12-20 | Umsetzung | projekt | | | e2 | e1 | |',
    ].join('\n'),
  );
  const alle = model.entries.map((_, i) => i);
  const gantt = (legacy) =>
    buildEventsGanttHtml(model, alle, { todayIso: '2026-07-15', L, lang: 'de', legacy });

  it('zeigt die getrennten Zahlen mit fertigem Hinweistext, ohne Bedienung', () => {
    const html = gantt(normalisiereEventsLegacy({}));
    expect(html).toContain(
      '<span class="pev-gantt-link-count" title="Nachfolger:&#10;• 2026-09-16: Umsetzung">→ 1</span>',
    );
    expect(html).toContain(
      '<span class="pev-gantt-link-count" title="Vorgänger:&#10;• 2026-08-01: Konzeptphase">← 1</span>',
    );
    expect(html).not.toContain('pev-link-num');
    // Die Abhängigkeits-Linie liest weiter dieselben Felder.
    expect(html).toMatch(/<line class="pev-gantt-link" x1="[\d.]+%"/);
  });

  it('Schalter 9: Ketten-Zeichen mit Gesamtzahl wie bisher', () => {
    const html = gantt(BISHER);
    expect(html).toContain('title="Verknüpfungen anzeigen">⛓1</span>');
    expect(html).not.toContain('← 1');
    expect(html).toMatch(/<line class="pev-gantt-link" x1="[\d.]+%"/);
  });

  it('führt die Köpfe der Hinweistexte in der Portable-Label-Liste', () => {
    expect(PORTABLE_EVENT_LABEL_KEYS).toContain('events.link.tipPredecessors');
    expect(PORTABLE_EVENT_LABEL_KEYS).toContain('events.link.tipSuccessors');
    expect(PORTABLE_EVENT_LABEL_KEYS).toContain('events.link.indicator');
  });
});
