// @vitest-environment jsdom
// 4T-003285 (Story 4S-000374, AK2 bis AK5): die Bedien-Wege der Zeitachse des
// Ereignis-Blocks. «Früher», «Später», «Heute» und die Zeitraum-Auswahl, der
// Klick auf einen Punkt (Tagesfenster am Tag des Vorkommens) und auf einen
// Balken (Sprung zur Tabellen-Zeile), die Wirkung eines gespeicherten Filters,
// der eigenständige HTML-Export und Schalter 4 («Bisheriges Verhalten», die
// bisherige Liste).
//
// Geprüft am Bedienweg mit dem Markup der echten Pipeline (Muster
// ereignisse-kalender.test.js): Ersetzt ist allein der Neuaufbau der Spalte
// nach dem Zurückschreiben (renderPaneContent). Rechnung und Markup prüft
// test/unit/perspective-events-zeitachse.test.js.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { EditorState } from '@codemirror/state';
import { EVENTS_LEGACY_VORGABE } from '../../../src/shared/events/events-legacy.js';

global.fetch = async () => ({ ok: true, json: async () => de });

let neuAufbauen = () => {};
vi.mock('../../../src/renderer/modules/views/pane-render.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderPaneContent: () => neuAufbauen(),
}));

const { loadTranslations, applyTranslations } = await import('../../../src/renderer/i18n.js');
const { bindPerspectiveEventsEditor } =
  await import('../../../src/renderer/modules/events/events-editor.js');
const { closeEventsDayDialog } =
  await import('../../../src/renderer/modules/events/events-day-dialog.js');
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

const HEUTE = '2026-07-15';
const ZEILEN = [
  'view: timeline',
  'filter: Nur Termine := categories=termin',
  '| 2026-07-20 | | Workshop | termin | | | | | |',
  '| 2026-05-01 | 2026-06-30 | Messe | projekt | | | | | |',
  '| 1990-08-05 | | Geburtstag Anna | geburtstag | | x | | | |',
  '| 2027-01-10 | | Neujahrsempfang | termin | | | | | |',
];

let wurzel;
let heute;

const schalter = (an) => uebernimmEventsLegacy({ ...EVENTS_LEGACY_VORGABE, ...an });

function aufbauen() {
  const quelle = paneEditors[0].state.doc.toString();
  wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(quelle, 'de')}</div>`;
  // Fester Stichtag statt des Kalendertags des Prüflaufs.
  wurzel.querySelector('.perspective-events').dataset.evToday = heute;
  applyTranslations(wurzel);
  applyPerspectiveEventsIfPresent(wurzel);
  applyPerspectiveEventsViewStates(wurzel);
}

function seite(zeilen = ZEILEN, stichtag = HEUTE) {
  heute = stichtag;
  const quelle = ['```perspective-events', ...zeilen, '```', ''].join('\n');
  state.panes[0].tabs = [{ path: 'C:/Bereich/Zeitachse.md', viewMode: 'rendered' }];
  state.panes[0].activeIndex = 0;
  paneEditors[0] = {
    state: EditorState.create({ doc: quelle }),
    dispatch(spec) {
      this.state = this.state.update(spec).state;
    },
  };
  wurzel = document.createElement('div');
  wurzel.className = 'pane-group';
  wurzel.dataset.pane = '0';
  document.body.appendChild(wurzel);
  bindPerspectiveEventsEditor(wurzel);
  neuAufbauen = aufbauen;
  aufbauen();
}

const maus = (el) => {
  expect(el).not.toBeNull();
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
};
const klick = (sel) => maus(wurzel.querySelector(sel));
const ansicht = (name) => klick(`.pev-viewbtn[data-ev-viewbtn="${name}"]`);
const gezeigt = () => wurzel.querySelector('.pev-display').dataset.evDisplay;
const achse = () => wurzel.querySelector('.pev-timeaxis');
const start = () => achse().dataset.evTaStart;
const monate = () => achse().dataset.evTaMonths;
const punkte = () => [...wurzel.querySelectorAll('.pev-ta-marker')].map((el) => el.title);
const balken = () => [...wurzel.querySelectorAll('.pev-chip-ta-bar')].map((el) => el.textContent);
const zeitraum = (wert) => {
  const auswahl = wurzel.querySelector('.pev-ta-zoom');
  auswahl.value = String(wert);
  auswahl.dispatchEvent(new Event('change', { bubbles: true }));
};
const fenster = () => document.querySelector('.pev-day-dialog');

let gerollt;

beforeEach(async () => {
  await loadTranslations('de');
  paneEditors.length = 0;
  schalter({});
  gerollt = [];
  // Der Sprung zur Zeile läuft im nächsten Bild; hier sofort.
  vi.stubGlobal('requestAnimationFrame', (cb) => {
    cb(0);
    return 0;
  });
  Element.prototype.scrollIntoView = function (opts) {
    gerollt.push({ el: this, opts });
  };
});

afterEach(() => {
  closeEventsDayDialog();
  wurzel.remove();
  wurzel = null;
  neuAufbauen = () => {};
  schalter({});
  vi.unstubAllGlobals();
  delete Element.prototype.scrollIntoView;
});

describe('Zeitachse: Navigation und Zeitraum (4T-003285, AK2)', () => {
  it('beginnt mit sechs Monaten um den laufenden Monat', () => {
    seite();
    expect(gezeigt()).toBe('timeline');
    expect([start(), monate()]).toEqual(['2026-04-01', '6']);
    expect(wurzel.querySelector('.pev-ta-zoom').value).toBe('6');
    expect(wurzel.querySelector('.pev-ta-prev').title).toBe('Früher');
    expect(wurzel.querySelector('.pev-ta-next').title).toBe('Später');
    expect(wurzel.querySelector('.pev-ta-today-btn').textContent).toBe('Heute');
    expect(wurzel.querySelector('.pev-ta-today-label').textContent).toBe('Heute');
    expect(punkte()).toEqual(['Workshop', 'Geburtstag Anna']);
    expect(balken()).toEqual(['Messe']);
  });

  it('verschiebt mit «Später» und «Früher» um den Zeitraum und kehrt mit «Heute» zurück', () => {
    seite();
    klick('.pev-ta-next');
    expect(start()).toBe('2026-10-01');
    // Heute liegt nicht mehr im Zeitraum, der Termin im Januar schon.
    expect(wurzel.querySelector('.pev-ta-today')).toBeNull();
    expect(punkte()).toEqual(['Neujahrsempfang']);
    klick('.pev-ta-prev');
    klick('.pev-ta-prev');
    klick('.pev-ta-prev');
    expect(start()).toBe('2025-04-01');
    // Der Geburtstag steht dort am Vorkommen dieses Zeitraums.
    expect(wurzel.querySelector('.pev-ta-marker').dataset.evDayopen).toBe('2025-08-05');
    klick('.pev-ta-today-btn');
    expect(start()).toBe('2026-04-01');
    expect(wurzel.querySelector('.pev-ta-today')).not.toBeNull();
  });

  it('meldet einen Zeitraum ohne Einträge', () => {
    seite();
    klick('.pev-ta-prev');
    klick('.pev-ta-prev');
    klick('.pev-ta-prev');
    expect(start()).toBe('2024-10-01');
    expect(wurzel.querySelector('.pev-ta-body')).toBeNull();
    expect(wurzel.querySelector('.pev-timeaxis .pev-dash-empty').textContent).toBe(
      'Keine Ereignisse im gewählten Zeitraum',
    );
  });

  it('wechselt den Zeitraum, behält dabei den Start und verschiebt danach um die neue Dauer', () => {
    seite();
    zeitraum(12);
    expect([start(), monate()]).toEqual(['2026-04-01', '12']);
    expect(wurzel.querySelectorAll('.pev-ta-col')).toHaveLength(12);
    expect(punkte()).toEqual(['Workshop', 'Geburtstag Anna', 'Neujahrsempfang']);
    // Die Auswahl behält die Tastatur.
    expect(document.activeElement).toBe(wurzel.querySelector('.pev-ta-zoom'));
    klick('.pev-ta-next');
    expect(start()).toBe('2027-04-01');
    // «Heute» rechnet mit der gewählten Dauer.
    klick('.pev-ta-today-btn');
    expect([start(), monate()]).toEqual(['2026-01-01', '12']);
    zeitraum(3);
    expect([start(), monate()]).toEqual(['2026-01-01', '3']);
    klick('.pev-ta-today-btn');
    expect(start()).toBe('2026-06-01');
  });

  it('behält Start und Zeitraum über einen Ansichtswechsel', () => {
    seite();
    zeitraum(3);
    klick('.pev-ta-next');
    expect([start(), monate()]).toEqual(['2026-07-01', '3']);
    ansicht('table');
    expect(gezeigt()).toBe('table');
    ansicht('timeline');
    expect([start(), monate()]).toEqual(['2026-07-01', '3']);
  });
});

describe('Zeitachse: Klick auf Punkt und Balken (4T-003285, AK3)', () => {
  it('öffnet am Punkt das Tagesfenster am Tag des Vorkommens', () => {
    seite();
    maus(wurzel.querySelector('.pev-ta-marker[data-ev-dayopen="2026-08-05"]'));
    expect(fenster()).not.toBeNull();
    expect(fenster().querySelector('.pev-day-title').textContent).toBe('Mittwoch, 5. August 2026');
    expect([...fenster().querySelectorAll('.pev-day-text')].map((el) => el.textContent)).toEqual([
      'Geburtstag Anna',
    ]);
    expect(gezeigt()).toBe('timeline');
  });

  it('springt am Balken zur Tabellen-Zeile und hebt sie hervor', () => {
    seite();
    klick('.pev-chip-ta-bar[data-ev-jump="1"]');
    expect(fenster()).toBeNull();
    expect(gezeigt()).toBe('table');
    const tr = wurzel.querySelector('tr[data-ev-row="1"]');
    expect(tr.textContent).toContain('Messe');
    expect(tr.classList.contains('pev-jump-flash')).toBe(true);
    expect(gerollt).toEqual([{ el: tr, opts: { block: 'center' } }]);
  });
});

describe('Zeitachse: Filter, Export und Schalter 4 (4T-003285, AK4 und AK5)', () => {
  it('zeigt mit einem gespeicherten Filter nur dessen Einträge', () => {
    seite();
    klick('.pev-filter-toggle');
    const auswahl = wurzel.querySelector('.pev-filter-saved');
    auswahl.value = 'Nur Termine';
    auswahl.dispatchEvent(new Event('change', { bubbles: true }));
    expect(punkte()).toEqual(['Workshop']);
    expect(balken()).toEqual([]);
    // Navigation behält den Filter.
    klick('.pev-ta-next');
    expect(punkte()).toEqual(['Neujahrsempfang']);
  });

  it('steht im eigenständigen HTML-Export als Bild des Zeitraums ohne Bedien-Elemente', async () => {
    seite();
    klick('.pev-ta-next');
    const { html } = await erfasseHtmlExport({
      quelle: wurzel.querySelector('.markdown-body'),
      alsElement: false,
      titel: 'Zeitachse',
    });
    expect(html).toContain('data-ev-ta-start="2026-10-01"');
    expect(html).toContain('pev-ta-marker');
    expect(html).toContain('pev-ta-col');
    expect(html).not.toContain('pev-cal-nav');
    expect(html).not.toContain('pev-ta-zoom');
    expect(html).not.toContain('pev-ta-prev');
  });

  it('zeigt mit Schalter 4 die bisherige Liste ohne Kopf der Zeitachse', () => {
    schalter({ timelineList: true });
    seite();
    expect(gezeigt()).toBe('timeline');
    expect(achse()).toBeNull();
    expect(wurzel.querySelector('.pev-ta-zoom')).toBeNull();
    expect([...wurzel.querySelectorAll('.pev-tl-date')].map((el) => el.textContent)).toEqual([
      '2026-05-01',
      '2026-07-20',
      '2026-08-05',
      '2027-01-10',
    ]);
    klick('.pev-event-chip[data-ev-jump="0"]');
    expect(gezeigt()).toBe('table');
  });
});
