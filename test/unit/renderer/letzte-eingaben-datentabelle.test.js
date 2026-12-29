// @vitest-environment jsdom
// 4T-003458 (Epic 3E-000500): Eine offene Zelle der Datentabelle geht beim
// Schließen des Fensters nicht still verloren. Vorher schloss das Fenster ohne
// Rückfrage, oder «Speichern» schrieb das Dokument ohne den getippten Wert. Mit
// den echten Modulen des Programms und nachgebildetem Hauptprozess.
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { forceParsing, syntaxTree } from '@codemirror/language';
import './api-stub.js';
import { liveInhalt } from './syntax-baum-helfer.js';
import { erschoepfe } from '../../zerlege-budget.js';
import de from '../../../src/i18n/de.json';
import { extractFrontmatter, writeFrontmatter } from '../../../src/shared/markdown/frontmatter.js';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

for (const p of [0, 1]) {
  document.querySelector(`.pane-group[data-pane="${p}"]`).innerHTML = `
  <div class="tabbar"></div>
  <div class="content view-split">
    <section class="pane pane-source"><div class="pane-source-editor"></div></section>
    <section class="pane pane-rendered"><article class="markdown-body"></article></section>
    <section class="pane pane-system"></section><section class="pane pane-mindmap"></section>
  </div>
  <div class="sidebar-properties">
    <div class="properties-parse-error"></div><div class="properties-empty"></div>
    <div class="properties-fields"></div><button class="properties-add-btn"></button>
    <span class="properties-profile-badge"></span>
  </div>`;
}
document.body.insertAdjacentHTML(
  'beforeend',
  ['wrap', 'numbers', 'edit', 'history'].map((n) => `<button id="btn-${n}"></button>`).join(''),
);

const SEITE = 'C:\\Bereich\\Seite.md';
const ZWILLING = 'C:\\Bereich\\Zwilling.md';
const QUELLE =
  'Text\n\n```perspective-datatable\ncolumns: Posten:text, Tag:date\n| Erster | 2026-01-05 |\n```\n';
const GEAENDERT = QUELLE.replace('Erster', 'Geändert');

const platte = new Map();
const fenster = { zu: 0, abgebrochen: 0, rueckfragen: 0, antwort: 'save', schliessen: null };

const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');
Object.assign(window.api, {
  reportMenuState() {},
  reportPanes() {},
  pushRecent() {},
  renderMarkdown: (text) => renderMarkdown(text, 'de'),
  getFileTimes: async () => ({ birthtimeMs: 1 }),
  watchFile: async () => {},
  unwatchFile: async () => {},
  setIndexOverlay: async () => {},
  clearIndexOverlay: async () => {},
  saveDrafts: async () => {},
  showSaveError: async () => {},
  calendarGetConfig: async () => ({ ok: false }),
  readFile: async (pfad) => ({ ok: true, path: pfad, content: platte.get(pfad) || '' }),
  getFrontmatter: (text) => extractFrontmatter(text),
  writeFrontmatter: (text, daten, optionen) => writeFrontmatter(text, daten, optionen),
  saveFile: async (pfad, inhalt) => {
    platte.set(pfad, inhalt);
    return { ok: true };
  },
  onWindowRequestClose: (handler) => {
    fenster.schliessen = handler;
  },
  confirmClose: () => {
    fenster.zu++;
  },
  cancelWindowClose: () => {
    fenster.abgebrochen++;
  },
  confirmCloseDirty: async () => {
    fenster.rueckfragen++;
    return fenster.antwort;
  },
});

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
const { state, createEmptyPane, getPaneEls } =
  await import('../../../src/renderer/modules/app/app-state.js');
const { setViewMode, toggleEditMode } =
  await import('../../../src/renderer/modules/views/views.js');
const { activateTab, closeTab, openInPane } =
  await import('../../../src/renderer/modules/tabs/tabs.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { registerAppBroadcasts } =
  await import('../../../src/renderer/modules/app/app-broadcasts.js');
registerAppBroadcasts({
  initDone: () => true,
  pendingExternalFiles: [],
  pendingAppendPayloads: [],
  setPendingLanguageChange() {},
  setPendingExtensionsChange() {},
});

let offenesFeld = null;
const hinweis = document.querySelector('#statusbar-hint');
const warte = (ms) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  await loadTranslations('de');
  state.autoSave = false;
  state.panes = [createEmptyPane()];
  state.activePaneIndex = 0;
  hinweis.textContent = '';
  platte.set(SEITE, QUELLE);
  platte.set(ZWILLING, QUELLE);
  Object.assign(fenster, { zu: 0, abgebrochen: 0, rueckfragen: 0, antwort: 'save' });
});

afterEach(async () => {
  vi.useRealTimers();
  // Eine noch offene Zelle verwerfen; das Programm kennt davon nur eine zugleich.
  offenesFeld?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  offenesFeld = null;
  for (let p = state.panes.length - 1; p >= 0; p--) {
    while (state.panes[p]?.tabs.length) await closeTab(p, 0, { skipDirtyCheck: true });
  }
});

async function oeffne(ansicht, pfade = [SEITE]) {
  for (const pfad of pfade) {
    await openInPane(0, [pfad]);
    setViewMode(ansicht);
    if (!state.panes[0].tabs[state.panes[0].activeIndex].editMode) toggleEditMode();
  }
  const tab = state.panes[0].tabs[state.panes[0].activeIndex];
  vi.useFakeTimers();
  await warte(1000);
  return tab;
}

function oeffneZelle(ansicht, spalte, flaeche) {
  const wurzel =
    flaeche || (ansicht === 'live' ? liveInhalt(paneEditors[0]) : getPaneEls(0).renderedHtml);
  const zelle = wurzel.querySelector(`td.pdt-cell[data-dt-col="${spalte}"]`);
  zelle.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  const feld = zelle.querySelector('input.pdt-cell-input');
  expect(feld).not.toBeNull();
  offenesFeld = feld;
  return feld;
}

async function schliesseFenster() {
  const lauf = fenster.schliessen();
  await warte(2000);
  await lauf;
}

describe.each([
  ['geteilte Ansicht', 'split'],
  ['Live-Ansicht', 'live'],
])('Fenster schließen mit offener Zelle, %s', (_name, ansicht) => {
  it('sonst nichts geändert: die Rückfrage erscheint, «Speichern» schreibt den Wert', async () => {
    await oeffne(ansicht);
    oeffneZelle(ansicht, 0).value = 'Geändert';
    await schliesseFenster();
    expect(fenster.rueckfragen).toBe(1);
    expect(platte.get(SEITE)).toBe(GEAENDERT);
    expect(fenster.zu).toBe(1);
  });

  it('Dokument schon geändert: «Speichern» schreibt beides', async () => {
    await oeffne(ansicht);
    paneEditors[0].dispatch({ changes: { from: 4, insert: ' neu' }, userEvent: 'input' });
    await warte(1000);
    oeffneZelle(ansicht, 0).value = 'Geändert';
    await schliesseFenster();
    expect(fenster.rueckfragen).toBe(1);
    expect(platte.get(SEITE)).toBe(GEAENDERT.replace('Text', 'Text neu'));
    expect(fenster.zu).toBe(1);
  });

  it('«Abbrechen» lässt das Fenster offen, der Wert steht im Dokument', async () => {
    const tab = await oeffne(ansicht);
    oeffneZelle(ansicht, 0).value = 'Geändert';
    fenster.antwort = 'cancel';
    await schliesseFenster();
    expect(fenster.zu).toBe(0);
    expect(tab.content).toBe(GEAENDERT);
    expect(tab.dirty).toBe(true);
    expect(platte.get(SEITE)).toBe(QUELLE);
  });

  it('ein ungültiges Datum hält das Fenster offen und nennt den Grund', async () => {
    await oeffne(ansicht);
    const feld = oeffneZelle(ansicht, 1);
    feld.type = 'text'; // Das Datums-Feld des Browsers nähme den Text nicht an.
    feld.value = 'kein Datum';
    await schliesseFenster();
    expect(fenster.zu).toBe(0);
    expect(fenster.abgebrochen).toBe(1);
    expect(feld.isConnected).toBe(true);
    expect(feld.value).toBe('kein Datum');
    expect(hinweis.textContent).toContain('Ungültiges Datum');
    feld.value = '2026-01-05';
    await schliesseFenster();
    expect(fenster.zu).toBe(1);
  });

  it('ein ungültiges Datum lässt sich verwerfen, danach schließt das Fenster', async () => {
    await oeffne(ansicht);
    const feld = oeffneZelle(ansicht, 1);
    feld.type = 'text';
    feld.value = 'kein Datum';
    await schliesseFenster();
    expect(fenster.zu).toBe(0);
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await schliesseFenster();
    expect(fenster.rueckfragen).toBe(0);
    expect(fenster.zu).toBe(1);
    expect(platte.get(SEITE)).toBe(QUELLE);
  });

  it('Gegenprobe: eine geöffnete, unveränderte Zelle führt zu keiner Rückfrage', async () => {
    await oeffne(ansicht);
    oeffneZelle(ansicht, 0);
    await schliesseFenster();
    expect(fenster.rueckfragen).toBe(0);
    expect(fenster.zu).toBe(1);
    expect(platte.get(SEITE)).toBe(QUELLE);
  });

  // Ein Neuaufbau der Anzeige kann das Feld entfernen, ohne dass der Browser
  // einen Fokus-Verlust meldet. Die Zelle gilt dem Programm dann noch als offen.
  it('ein ungültiger Wert hält das Fenster nach einem Wechsel des Reiters nicht offen', async () => {
    await oeffne(ansicht, [ZWILLING, SEITE]);
    const feld = oeffneZelle(ansicht, 1);
    feld.type = 'text';
    feld.value = 'kein Datum';
    activateTab(0, 0);
    await warte(1000);
    expect(feld.isConnected).toBe(false);
    await schliesseFenster();
    expect(fenster.abgebrochen).toBe(0);
    expect(fenster.zu).toBe(1);
  });

  it('ein ungültiger Wert hält das Fenster nach einem Wechsel der Ansicht nicht offen', async () => {
    await oeffne(ansicht);
    const feld = oeffneZelle(ansicht, 1);
    feld.type = 'text';
    feld.value = 'kein Datum';
    setViewMode('source');
    await warte(1000);
    await schliesseFenster();
    expect(fenster.abgebrochen).toBe(0);
    expect(fenster.zu).toBe(1);
    expect(platte.get(SEITE)).toBe(QUELLE);
  });

  it('ein ungültiger Wert hält das Fenster nach einem Neuaufbau der Anzeige nicht offen', async () => {
    await oeffne(ansicht);
    const feld = oeffneZelle(ansicht, 1);
    feld.type = 'text';
    feld.value = 'kein Datum';
    setViewMode('source');
    paneEditors[0].dispatch({ changes: { from: 4, insert: ' neu' }, userEvent: 'input' });
    setViewMode(ansicht);
    await warte(1000);
    expect(feld.isConnected).toBe(false);
    await schliesseFenster();
    expect(fenster.abgebrochen).toBe(0);
    expect(fenster.zu).toBe(1);
  });

  it('der Wert gerät nicht in ein anderes Dokument mit derselben Tabelle', async () => {
    await oeffne(ansicht, [ZWILLING, SEITE]);
    const feld = oeffneZelle(ansicht, 0);
    feld.value = 'Geändert';
    activateTab(0, 0);
    await warte(1000);
    expect(feld.isConnected).toBe(false);
    await schliesseFenster();
    expect(platte.get(ZWILLING)).toBe(QUELLE);
    expect(state.panes[0].tabs[0].content).toBe(QUELLE);
    expect(fenster.zu).toBe(1);
  });
});

// In großen Dokumenten zerlegt der Editor in Etappen. Endet eine Etappe an der
// Tabelle, steht sie schon da, während der Rest noch folgt. Die gestellte Uhr lässt
// `Date` aus, sonst bliebe das erschöpfte Zeitbudget ohne Wirkung.
describe('Live-Ansicht, der Zerleger hält an der Tabelle an', () => {
  const VOR = 'Text\n\n' + 'Ein Absatz mit etwas Text darin.\n\n'.repeat(90);
  const LANG = VOR + QUELLE.slice(QUELLE.indexOf('```')) + '\nEin Absatz danach.\n'.repeat(90);

  it('die offene Eingabe übersteht das Fortsetzen und wird gespeichert', async () => {
    platte.set(SEITE, LANG);
    const budgetZurueck = erschoepfe();
    onTestFinished(budgetZurueck);
    await openInPane(0, [SEITE]);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    setViewMode('live');
    if (!state.panes[0].tabs[state.panes[0].activeIndex].editMode) toggleEditMode();
    const view = paneEditors[0];
    // Anhalten mitten im Block: Der Zerleger liest ihn zu Ende und hält dahinter an.
    forceParsing(view, VOR.length + 60, 1000);
    const grenze = syntaxTree(view.state).length;
    expect(grenze).toBeGreaterThan(VOR.length);
    expect(grenze).toBeLessThan(VOR.length + QUELLE.length);

    const feld = oeffneZelle('live', 0, view.contentDOM);
    feld.value = 'Geändert';
    await warte(5000);
    expect(syntaxTree(view.state).length).toBe(LANG.length);
    expect(feld.isConnected).toBe(true);
    expect(feld.value).toBe('Geändert');

    await schliesseFenster();
    expect(fenster.rueckfragen).toBe(1);
    expect(platte.get(SEITE)).toBe(LANG.replace('Erster', 'Geändert'));
    expect(fenster.zu).toBe(1);
  });
});
