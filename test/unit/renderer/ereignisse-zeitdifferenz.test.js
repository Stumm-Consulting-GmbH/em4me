// @vitest-environment jsdom
// 4T-003282 (Story 4S-000371): Zeitdifferenz- und Ende-Zelle der
// Ereignis-Tabelle im Anzeige-Prozess: eingebetteter Block, Aggregation und
// eigenständiger HTML-Export, dazu die Schalter 1 bis 3 («Bisheriges
// Verhalten»). Die Rechnung selbst prüft events-core.test.js; hier steht, dass
// jede Fläche sie mit dem Stand der Schalter liest. Fester Stichtag.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { EditorState } from '@codemirror/state';
import { EVENTS_LEGACY_VORGABE } from '../../../src/shared/events/events-legacy.js';

global.fetch = async () => ({ ok: true, json: async () => de });

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
const { applyPerspectiveEventsIfPresent } =
  await import('../../../src/renderer/modules/events/events-view.js');
const { applyPerspectiveEventsViewStates } =
  await import('../../../src/renderer/modules/events/events-view-state.js');
const { uebernimmEventsLegacy } =
  await import('../../../src/renderer/modules/events/events-legacy-schalter.js');
const { erfasseHtmlExport } = await import('../../../src/renderer/modules/views/html-export.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');

// Wie das Vorlade-Skript: Der Stand geht auch in die Render-Pipeline. Über
// require, weil markdown.js (CommonJS) dieselbe Instanz lesen muss.
const { configureEventsLegacy } = createRequire(import.meta.url)(
  '../../../src/shared/markdown/events-legacy-stand.js',
);
window.api.configureEventsLegacy = configureEventsLegacy;

const HEUTE = '2026-12-19';
const ZEILEN = [
  '| 1927-05-17 | 2019-09-13 | Leben | sonstiges | | | | | |',
  '| 1930-05-02 | | Geburtstag | geburtstag | | x | | | |',
  '| 1992-02-29 | | Schalttag | geburtstag | | x | | | |',
  '| 2026-03-01 | 2026-02-01 | Verdreht | termin | | | | | |',
];
const block = (zeilen) => ['```perspective-events', ...zeilen, '```', ''].join('\n');

let wurzel;

// Nur die genannten Schalter, alle übrigen in der Vorgabe.
const schalter = (an) => uebernimmEventsLegacy({ ...EVENTS_LEGACY_VORGABE, ...an });

function zeige(quelle) {
  state.panes[0].tabs = [{ path: 'C:/Bereich/Termine.md', viewMode: 'rendered' }];
  state.panes[0].activeIndex = 0;
  paneEditors[0] = { state: EditorState.create({ doc: quelle }), dispatch: () => {} };
  wurzel = document.createElement('div');
  wurzel.className = 'pane-group';
  wurzel.dataset.pane = '0';
  document.body.appendChild(wurzel);
  wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(quelle, 'de')}</div>`;
  wurzel.querySelector('.perspective-events').dataset.evToday = HEUTE;
  applyPerspectiveEventsIfPresent(wurzel);
  applyPerspectiveEventsViewStates(wurzel);
}

const texte = (zelle) => [...zelle.children].map((kind) => kind.textContent);
const reihe = (text) =>
  [...wurzel.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes(text));
const differenz = (text) => texte(reihe(text).querySelector('td.pev-diff'));
const wiederkehr = (text) => {
  const zeilen = reihe(text).querySelectorAll('td.pev-end .pev-end-line');
  return [...zeilen].map((zeile) => zeile.textContent);
};

const SPANNE = [
  '33722 Tage',
  '4817 Wochen, 3 Tage',
  '1107 Monate, 3 Wochen, 6 Tage',
  '92 Jahre, 3 Monate, 3 Wochen, 6 Tage',
];

beforeEach(async () => {
  await loadTranslations('de');
  schalter({});
});

afterEach(() => {
  wurzel.remove();
  paneEditors.length = 0;
  schalter({});
});

describe('Zeitdifferenz und Wiederkehr in der Ereignis-Tabelle (4T-003282)', () => {
  it('zeigt die Spanne in der Differenz und die Wiederkehr in der Ende-Zelle', () => {
    zeige(block(ZEILEN));
    expect(differenz('Leben')).toEqual(SPANNE);
    expect(reihe('Leben').querySelector('td.pev-end').textContent).toBe('2019-09-13');
    expect(wiederkehr('Geburtstag')).toEqual([
      '2027-05-02 (97.)',
      'in 134 Tagen',
      '100. in 3 Jahren',
    ]);
    expect(wiederkehr('Schalttag')[0]).toBe('2027-03-01 (35.)');
    expect(differenz('Geburtstag')[0]).toBe('vergangen');
    expect(differenz('Geburtstag').join(' ')).not.toContain('2027');
    // Ende vor Beginn bleibt ein weicher Hinweis, es gilt der Abstand bis heute.
    expect(differenz('Verdreht').slice(0, 2)).toEqual(['vergangen', '293 Tage']);
    expect(reihe('Verdreht').querySelector('td.pev-end .pev-hint')).not.toBeNull();
  });

  it('ersetzt den Inhalt beider Zellen bei jedem Lauf, statt ihn anzuhängen', () => {
    schalter({ spanDiff: true });
    zeige(block(ZEILEN));
    const vorher = wurzel.querySelector('tbody').innerHTML;
    applyPerspectiveEventsIfPresent(wurzel);
    expect(wurzel.querySelector('tbody').innerHTML).toBe(vorher);
  });

  it('bringt mit den Schaltern 1 bis 3 je allein das bisherige Verhalten', () => {
    schalter({ spanDiff: true });
    zeige(block(ZEILEN));
    expect(differenz('Leben').slice(0, 2)).toEqual(['vergangen', '36376 Tage']);
    expect(reihe('Leben').querySelector('.pev-span').textContent).toBe(
      'Dauer: 92 Jahre, 3 Monate, 3 Wochen, 6 Tage',
    );
    expect(wurzel.querySelector('th.pev-col-diff').dataset.i18n).toBe('events.column.diff');
    wurzel.remove();

    schalter({ zeroParts: true });
    zeige(block(['| 2026-01-01 | 2026-01-15 | Messe | termin | | | | | |']));
    expect(differenz('Messe')).toEqual(['14 Tage', '2 Wochen, 0 Tage']);
    wurzel.remove();

    schalter({ leapDay: true });
    zeige(block(ZEILEN));
    expect(wiederkehr('Schalttag')[0]).toBe('2027-02-28 (35.)');
    expect(differenz('Leben')).toEqual(SPANNE);
  });

  it('gilt ebenso in der Aggregation über Eigenschaften', async () => {
    const treffer = (name, fields) => ({ name, path: `C:/Bereich/${name}.md`, fields });
    window.api.eventsQuery = vi.fn(async () => ({
      status: 'ready',
      events: [
        treffer('Leben', { date: '1927-05-17', end: '2019-09-13' }),
        treffer('Geburtstag', { date: '1930-05-02', recurring: true }),
      ],
    }));
    zeige(block(['query: WHERE event-date']));
    await vi.waitFor(() => expect(wurzel.querySelectorAll('tbody tr')).toHaveLength(2));
    expect(differenz('Leben')).toEqual(SPANNE);
    expect(wiederkehr('Geburtstag')[0]).toBe('2027-05-02 (97.)');
    expect(wurzel.querySelector('th.pev-col-diff').dataset.i18n).toBe('events.column.diffOrEnd');
    wurzel.remove();

    schalter({ spanDiff: true });
    zeige(block(['query: WHERE event-date']));
    await vi.waitFor(() => expect(wurzel.querySelectorAll('tbody tr')).toHaveLength(2));
    expect(differenz('Leben')[1]).toBe('36376 Tage');
    expect(wurzel.querySelector('th.pev-col-diff').dataset.i18n).toBe('events.column.diff');
  });

  it('steht so im eigenständigen HTML-Export', async () => {
    zeige(block(ZEILEN));
    const { html } = await erfasseHtmlExport({
      quelle: wurzel.querySelector('.markdown-body'),
      alsElement: false,
      titel: 'Termine',
    });
    for (const zeile of SPANNE) expect(html).toContain(`>${zeile}</div>`);
    expect(html).toContain('2027-05-02 (97.)');
  });
});
