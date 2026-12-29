// @vitest-environment jsdom
// 4T-003283 (Story 4S-000374, AK9): Monat und Woche behalten ihre Position beim
// Wechsel der Ansicht innerhalb der Sitzung, jede für sich.
//
// 4T-003284: Dazu das Zuklappen der Filter-Leiste.
//
// Geprüft am Bedienweg mit dem Markup der echten Pipeline: Klick auf den
// Umschalter und auf die Pfeile des Kalenders, einmal im änderbaren Dokument
// (der Wechsel schreibt die view:-Direktive) und einmal auf einer
// Handbuch-Seite (der Wechsel bleibt flüchtig). Ersetzt ist allein der
// Neuaufbau der Spalte nach dem Zurückschreiben (renderPaneContent): Er braucht
// eine laufende Spalte und baut hier dasselbe Markup neu auf.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';

let neuAufbauen = () => {};
vi.mock('../../../src/renderer/modules/views/pane-render.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderPaneContent: () => neuAufbauen(),
}));

const { bindPerspectiveEventsEditor } =
  await import('../../../src/renderer/modules/events/events-editor.js');
const { applyPerspectiveEventsViewStates } =
  await import('../../../src/renderer/modules/events/events-view-state.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');

const HEUTE = '2026-12-19';
const QUELLE = [
  '```perspective-events',
  'view: month',
  '| 1950-12-17 | | Geburtstag Emil | geburtstag | | x | | | |',
  '```',
  '',
].join('\n');

let wurzel;

function aufbauen() {
  const quelle = paneEditors[0].state.doc.toString();
  wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(quelle, 'de')}</div>`;
  // Fester Stichtag statt des Kalendertags des Prüflaufs.
  wurzel.querySelector('.perspective-events').dataset.evToday = HEUTE;
  applyPerspectiveEventsViewStates(wurzel);
}

function seite({ handbuch = false } = {}) {
  state.panes[0].tabs = [
    { path: 'C:/Bereich/Termine.md', viewMode: 'rendered', manualPage: handbuch },
  ];
  state.panes[0].activeIndex = 0;
  paneEditors[0] = {
    state: EditorState.create({ doc: QUELLE }),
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

const klick = (sel) => {
  const el = wurzel.querySelector(sel);
  expect(el, sel).not.toBeNull();
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
};
const ansicht = (name) => klick(`.pev-viewbtn[data-ev-viewbtn="${name}"]`);
const gezeigt = () => wurzel.querySelector('.pev-display').dataset.evDisplay;
const enthaeltTag = (iso) => !!wurzel.querySelector(`[data-ev-day="${iso}"]:not(.pev-cal-out)`);

beforeEach(() => {
  paneEditors.length = 0;
});

afterEach(() => {
  wurzel.remove();
  wurzel = null;
  neuAufbauen = () => {};
});

describe.each([
  ['änderbares Dokument', false],
  ['Handbuch-Seite', true],
])('Position der Ereignis-Ansichten beim Wechsel, %s (4T-003283)', (_name, handbuch) => {
  it('zeigt nach Monat, Tabelle, Monat den weitergeblätterten Monat', () => {
    seite({ handbuch });
    expect(enthaeltTag('2026-12-01')).toBe(true);
    klick('.pev-cal-next');
    expect(enthaeltTag('2027-01-01')).toBe(true);
    ansicht('table');
    expect(gezeigt()).toBe('table');
    ansicht('month');
    expect(gezeigt()).toBe('month');
    expect(enthaeltTag('2027-01-01')).toBe(true);
    expect(enthaeltTag('2026-12-01')).toBe(false);
  });

  it('hält Monat und Woche unabhängig voneinander', () => {
    seite({ handbuch });
    klick('.pev-cal-next');
    klick('.pev-cal-next');
    ansicht('week');
    // Die Woche beginnt am heutigen Tag, nicht im weitergeblätterten Monat.
    expect(enthaeltTag('2026-12-17')).toBe(true);
    klick('.pev-cal-prev');
    expect(enthaeltTag('2026-12-10')).toBe(true);
    ansicht('timeline');
    expect(gezeigt()).toBe('timeline');
    ansicht('month');
    expect(enthaeltTag('2027-02-01')).toBe(true);
    ansicht('week');
    expect(enthaeltTag('2026-12-10')).toBe(true);
    // «Heute» setzt nur die gezeigte Ansicht zurück.
    klick('.pev-cal-today-btn');
    expect(enthaeltTag(HEUTE)).toBe(true);
    ansicht('month');
    expect(enthaeltTag('2027-02-01')).toBe(true);
  });
});

describe('Zuklappen der Filter-Leiste (4T-003284)', () => {
  it('lässt die Filter wirken und zeigt sie beim Aufklappen wieder', () => {
    seite();
    ansicht('table');
    const verborgen = () => !!wurzel.querySelector('tr[data-ev-row="0"].pev-row-hidden');
    // «nur mit Notizen»: Der eine Eintrag hat keine.
    const nurNotizen = () => wurzel.querySelector('.pev-filter-flag input');
    klick('.pev-filter-toggle');
    nurNotizen().checked = true;
    nurNotizen().dispatchEvent(new Event('change', { bubbles: true }));
    expect(verborgen()).toBe(true);
    klick('.pev-filter-toggle');
    expect(wurzel.querySelector('.pev-filter-bar')).toBeNull();
    expect(verborgen()).toBe(true);
    expect(wurzel.querySelector('.pev-filter-badge').textContent).toBe('1');
    klick('.pev-filter-toggle');
    expect(nurNotizen().checked).toBe(true);
  });
});
