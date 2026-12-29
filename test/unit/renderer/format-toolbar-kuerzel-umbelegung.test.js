// @vitest-environment jsdom
// 4T-003274 (Epic 3E-000500): Der Hinweistext eines Knopfes der Format-Toolbar
// nennt nach einer Umbelegung sofort das neue Kürzel.
//
// Gemessen wird über den wirklichen Empfangs-Weg: app-broadcasts.js nimmt die
// geänderte Belegung entgegen (`hotkeys:changed`), die Leiste zeichnet das echte
// format-toolbar.js. Nachgebildet ist allein der Hauptprozess über `window.api`
// (api-stub.js).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import { zusammensetzen } from '../../../scripts/i18n-fragmente.js';

const DE = zusammensetzen('de').dict;
global.fetch = vi.fn(async () => ({ ok: true, json: async () => DE }));

// Spalten-Markup, so weit das Neuzeichnen beim Anmelden der Empfangs-Wege es
// anfasst (Vorbild speichern-belegt-reiter.test.js), dazu die beiden Leisten.
for (const paneIdx of [0, 1]) {
  document.querySelector(`.pane-group[data-pane="${paneIdx}"]`).innerHTML = `
    <div class="tabbar"></div>
    <div class="content view-split">
      <section class="pane pane-source"><div class="pane-source-editor"></div></section>
      <section class="pane pane-rendered"><article class="markdown-body"></article></section>
      <section class="pane pane-system"></section>
      <section class="pane pane-mindmap"></section>
    </div>
  `;
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div id="format-toolbar-${paneIdx}">
       <button id="btn-format-toolbar-more-${paneIdx}" hidden></button>
     </div>`,
  );
}

let empfangeKuerzel = null;
window.api.onHotkeysChanged = (handler) => {
  empfangeKuerzel = handler;
};
window.api.onWindowRequestClose = () => {};
window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};
window.api.renderMarkdown = () => '';

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { registerDynamicCommand, unregisterDynamicCommand } =
  await import('../../../src/shared/commands/commands.js');
const { registerAppBroadcasts } =
  await import('../../../src/renderer/modules/app/app-broadcasts.js');
const { getFormatToolbar, renderFormatToolbars, setFormatToolbar } =
  await import('../../../src/renderer/modules/editor/format-toolbar.js');

registerAppBroadcasts({
  initDone: () => true,
  pendingExternalFiles: [],
  pendingAppendPayloads: [],
  setPendingLanguageChange: () => {},
  setPendingExtensionsChange: () => {},
});

const VORGABE = getFormatToolbar();

const knopf = (befehl, paneIdx = 0) =>
  document.querySelector(`#format-toolbar-${paneIdx} [data-command-id="${befehl}"]`);

beforeEach(async () => {
  await loadTranslations('de');
  state.hotkeyOverrides = {};
  await setFormatToolbar(VORGABE, { persist: false });
  renderFormatToolbars();
});

describe('Format-Toolbar: Hinweistext nach einer Umbelegung (4T-003274)', () => {
  it('Umbelegen nennt sofort das neue Kürzel, Zurücksetzen wieder den Standard', async () => {
    expect(knopf('format.bold').title).toBe('Fett (Strg+B)');

    await empfangeKuerzel({ 'format.bold': 'Ctrl+Alt+B' });
    expect(knopf('format.bold').title).toBe('Fett (Strg+Alt+B)');

    await empfangeKuerzel({});
    expect(knopf('format.bold').title).toBe('Fett (Strg+B)');
  });

  it('ein entferntes Kürzel hinterlässt keine leere Klammer', async () => {
    await empfangeKuerzel({ 'format.bold': '' });
    expect(knopf('format.bold').title).toBe('Fett');
  });

  it('beide Spalten und die Vorlese-Bezeichnung ziehen mit', async () => {
    await empfangeKuerzel({ 'format.bold': 'Ctrl+Alt+B' });
    for (const paneIdx of [0, 1]) {
      expect(knopf('format.bold', paneIdx).title).toBe('Fett (Strg+Alt+B)');
      expect(knopf('format.bold', paneIdx).getAttribute('aria-label')).toBe('Fett (Strg+Alt+B)');
    }
  });

  it('eine eigene Beschriftung bleibt vor dem neuen Kürzel stehen', async () => {
    const belegung = getFormatToolbar();
    belegung.entries.find((e) => e.commandId === 'format.bold').label = 'Betont';
    await setFormatToolbar(belegung, { persist: false });
    expect(knopf('format.bold').title).toBe('Betont (Fett (Strg+B))');
    await empfangeKuerzel({ 'format.bold': 'Ctrl+Alt+B' });
    expect(knopf('format.bold').title).toBe('Betont (Fett (Strg+Alt+B))');
  });

  it('die Knöpfe bleiben dieselben, der Fokus geht nicht verloren', async () => {
    const vorher = knopf('format.bold');
    vorher.focus();
    expect(document.activeElement).toBe(vorher);
    await empfangeKuerzel({ 'format.bold': 'Ctrl+Alt+B' });
    expect(vorher.title).toBe('Fett (Strg+Alt+B)');
    expect(knopf('format.bold')).toBe(vorher);
    expect(document.activeElement).toBe(vorher);
  });

  it('Knöpfe ohne eigenen Befehl behalten ihren Hinweis', async () => {
    const ueberschriften = document.querySelector('#format-toolbar-0 [data-special="headings"]');
    await empfangeKuerzel({ 'format.bold': 'Ctrl+Alt+B' });
    expect(ueberschriften.title).toBe(DE['formatToolbar.headings']);
  });

  // Ein gelöschtes Makro oder ein umbenannter Workflow meldet seinen Befehl ab,
  // ohne dass die Leiste neu gezeichnet wird; der Knopf steht dann noch.
  it('ein inzwischen abgemeldeter Befehl hält die übrigen Hinweise nicht auf', async () => {
    registerDynamicCommand({ id: 'macro.weg', labelKey: 'command.format.bold' });
    const belegung = getFormatToolbar();
    belegung.entries.unshift({ type: 'command', commandId: 'macro.weg', icon: '', label: 'Weg' });
    await setFormatToolbar(belegung, { persist: false });
    expect(knopf('macro.weg')).not.toBe(null);
    unregisterDynamicCommand('macro.weg');

    await empfangeKuerzel({ 'format.bold': 'Ctrl+Alt+B' });
    expect(knopf('format.bold').title).toBe('Fett (Strg+Alt+B)');
  });
});
