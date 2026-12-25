// @vitest-environment jsdom
// 4T-002809 (Epic 3E-000493): Sechs Panel-Schalter und «Bearbeiten» nennen in
// der Statusleiste das wirksame Tastenkürzel statt eines festen Textes.
//
// Echte Module: tabs.js (`syncToolbarToActiveTab`, der Leisten-Abgleich des
// Starts und jedes Reiter-Wechsels), app-broadcasts.js mit dem Empfang von
// `hotkeys:changed` und app-language.js (`applyLanguageChange`, der Weg jedes
// Sprachwechsels). Die Schalter sind die echten Tags aus index.html.
// Nachgebildet ist allein der Hauptprozess über `window.api` (api-stub.js).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import './api-stub.js';
import { LOCALE_CODES, zusammensetzen } from '../../../scripts/i18n-fragmente.js';

const KATALOGE = new Map(LOCALE_CODES.map((code) => [code, zusammensetzen(code).dict]));
global.fetch = vi.fn(async (adresse) => {
  const code = /([a-z]{2})\.json/.exec(String(adresse))[1];
  return { ok: true, json: async () => KATALOGE.get(code) };
});

const SCHALTER = [
  { id: 'btn-outline', text: 'outline.toggleTitle', befehl: 'view.toggleOutline', taste: 'I' },
  {
    id: 'btn-outgoing-links',
    text: 'outgoing.toggleTitle',
    befehl: 'view.toggleOutgoingLinks',
    taste: 'O',
  },
  {
    id: 'btn-backlinks',
    text: 'backlinks.toggleTitle',
    befehl: 'view.toggleBacklinks',
    taste: 'B',
  },
  {
    id: 'btn-bookmarks',
    text: 'bookmarks.toggleTitle',
    befehl: 'view.toggleBookmarks',
    taste: 'L',
  },
  { id: 'btn-tags', text: 'tags.toggleTitle', befehl: 'view.toggleTags', taste: 'T' },
  { id: 'btn-properties', text: 'properties.toggleTitle', befehl: 'view.toggleProperties' },
  { id: 'btn-edit', text: 'statusbar.edit', befehl: 'view.toggleEdit' },
];

// Die Start-Tags stehen, bevor app-state.js beim Laden nach `#btn-edit` sucht.
const INDEX_HTML = fs.readFileSync(
  path.join(import.meta.dirname, '../../../src/renderer/index.html'),
  'utf8',
);
for (const { id } of SCHALTER) {
  const tag = new RegExp(`<button\\s[^>]*id="${id}"[^>]*>`).exec(INDEX_HTML)[0];
  const vorhanden = document.getElementById(id);
  if (vorhanden) vorhanden.remove();
  document.body.insertAdjacentHTML('beforeend', `${tag}</button>`);
}
for (const id of ['btn-wrap', 'btn-numbers']) {
  if (!document.getElementById(id)) {
    document.body.insertAdjacentHTML('beforeend', `<button id="${id}"></button>`);
  }
}

// Spalten-Markup, so weit das Neuzeichnen nach einem Sprachwechsel es anfasst
// (Vorbild speichern-belegt-reiter.test.js).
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
}

// Der Sprachwechsel fragt am Ende nach der offenen Regex-Hilfe der Suche.
if (!document.getElementById('regex-help-popover')) {
  document.body.insertAdjacentHTML('beforeend', '<div id="regex-help-popover" hidden></div>');
}

let empfangeKuerzel = null;
window.api.onHotkeysChanged = (handler) => {
  empfangeKuerzel = handler;
};
window.api.onWindowRequestClose = () => {};
window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};
window.api.renderMarkdown = () => '';

const { applyTranslations, loadTranslations } = await import('../../../src/renderer/i18n.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { syncToolbarToActiveTab } = await import('../../../src/renderer/modules/tabs/tabs.js');
const { applyLanguageChange } = await import('../../../src/renderer/modules/app/app-language.js');
const { registerAppBroadcasts } =
  await import('../../../src/renderer/modules/app/app-broadcasts.js');

registerAppBroadcasts({
  initDone: () => true,
  pendingExternalFiles: [],
  pendingAppendPayloads: [],
  setPendingLanguageChange: () => {},
  setPendingExtensionsChange: () => {},
});

const schalter = (id) => document.getElementById(id);
const hinweis = (id) => schalter(id).title;
const kuerzelDe = ({ id, taste }) =>
  taste ? `Strg+Umschalt+${taste}` : id === 'btn-edit' ? 'Strg+E' : 'Strg+;';

// Der Start in der Folge von app-init.js: Sprache, reine Texte, gespeicherte
// Belegung, danach der erste Leisten-Abgleich.
async function starte(code, belegung = {}) {
  state.language = code;
  await loadTranslations(code);
  applyTranslations(document);
  state.hotkeyOverrides = belegung;
  syncToolbarToActiveTab();
}

beforeEach(() => {
  state.hotkeyOverrides = {};
  state.activePaneIndex = 0;
  state.panes[0].tabs = [];
  state.panes[0].activeIndex = -1;
});

describe('Hinweise der Statusleiste mit wirksamem Kürzel (4T-002809)', () => {
  it('Start mit Standard-Belegung: Text und Kürzel, in Deutsch', async () => {
    await starte('de');
    expect(SCHALTER.map(({ id }) => hinweis(id))).toEqual(
      SCHALTER.map((s) => `${KATALOGE.get('de')[s.text]} (${kuerzelDe(s)})`),
    );
    expect(hinweis('btn-bookmarks')).toBe('Lesezeichen-Panel ein-/ausblenden (Strg+Umschalt+L)');
  });

  it('die Tasten-Namen stehen in der Sprache der Oberfläche', async () => {
    const erwartet = {
      de: 'Strg+Umschalt+L',
      en: 'Ctrl+Shift+L',
      es: 'Ctrl+Mayús+L',
      fr: 'Ctrl+Maj+L',
      it: 'Ctrl+Maiusc+L',
    };
    for (const code of LOCALE_CODES) {
      await starte(code);
      const text = KATALOGE.get(code)['bookmarks.toggleTitle'];
      expect(hinweis('btn-bookmarks')).toBe(`${text} (${erwartet[code]})`);
    }
  });

  it('Start mit gespeicherter Umbelegung: das gespeicherte Kürzel', async () => {
    await starte('de', { 'view.toggleBookmarks': 'Ctrl+Alt+L' });
    expect(hinweis('btn-bookmarks')).toBe('Lesezeichen-Panel ein-/ausblenden (Strg+Alt+L)');
  });

  for (const { id, text, befehl } of SCHALTER) {
    it(`${id}: Umbelegung, Löschen und Zurücksetzen wirken sofort`, async () => {
      await starte('de');
      const rein = KATALOGE.get('de')[text];
      const vorgabe = hinweis(id);

      await empfangeKuerzel({ [befehl]: 'Ctrl+Alt+F9' });
      expect(hinweis(id)).toBe(`${rein} (Strg+Alt+F9)`);

      await empfangeKuerzel({ [befehl]: '' });
      expect(hinweis(id)).toBe(rein);
      expect(hinweis(id)).not.toMatch(/[()]/);

      await empfangeKuerzel({});
      expect(hinweis(id)).toBe(vorgabe);
    });
  }

  it('nach einem Sprachwechsel: übersetzter Text mit dem umbelegten Kürzel', async () => {
    await starte('de');
    await empfangeKuerzel({ 'view.toggleBookmarks': 'Ctrl+Alt+L', 'view.toggleEdit': '' });
    await applyLanguageChange('en', { persist: false });
    expect(hinweis('btn-bookmarks')).toBe('Show/hide bookmarks panel (Ctrl+Alt+L)');
    expect(hinweis('btn-outline')).toBe('Show/hide table of contents (Ctrl+Shift+I)');
    expect(hinweis('btn-edit')).toBe('Edit');
  });

  it('Handbuch-Seite: «Bearbeiten» nennt den Grund ohne Kürzel, auch nach Umbelegung und Sprachwechsel', async () => {
    state.panes[0].tabs = [{ manualPage: 'overview', viewMode: 'rendered', title: 'Handbuch' }];
    state.panes[0].activeIndex = 0;
    await starte('de');
    expect(hinweis('btn-edit')).toBe(KATALOGE.get('de')['manual.editDisabled']);
    await empfangeKuerzel({ 'view.toggleEdit': 'Ctrl+Alt+F9' });
    expect(hinweis('btn-edit')).toBe(KATALOGE.get('de')['manual.editDisabled']);
    await applyLanguageChange('en', { persist: false });
    expect(hinweis('btn-edit')).toBe(KATALOGE.get('en')['manual.editDisabled']);
  });

  it('die Vorlese-Bezeichnung bleibt der kurze Name ohne Kürzel', async () => {
    await starte('de');
    await empfangeKuerzel({ 'view.toggleBookmarks': 'Ctrl+Alt+L' });
    expect(schalter('btn-bookmarks').getAttribute('aria-label')).toBe('Lesezeichen');
    for (const { id } of SCHALTER) {
      expect(schalter(id).getAttribute('aria-label')).not.toMatch(/Strg|Umschalt|\(/);
    }
  });
});
