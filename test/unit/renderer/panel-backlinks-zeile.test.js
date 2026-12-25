// @vitest-environment jsdom
// 4T-003189 (Epic 3E-000492, Story 4S-000846 AK14): Das Panel «Backlinks» zeigt
// eine Zeile nur, wenn der Treffer eine hat. Ein Treffer aus einem Folgeteil
// eines geteilten Dokuments kann ohne Zeile kommen (src/main/area/teil-herkunft.js);
// angezeigt wurde dann «Zeile null».
import { beforeEach, describe, expect, it, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
window.api.basename = (p) => String(p).split(/[\\/]/).pop();
window.api.relative = () => 'Gross.md';
window.api.dirname = () => '.';
const gesprungen = vi.fn();
vi.mock('../../../src/renderer/modules/bookmarks/bookmarks.js', () => ({
  openOrJumpToPath: (...a) => gesprungen(...a),
}));
vi.mock('../../../src/renderer/modules/tabs/tabs.js', () => ({ reportMenuStateNow: () => {} }));
vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  isAllEmpty: () => false,
  persistSetting: async () => {},
}));
vi.mock('../../../src/renderer/modules/panels/panels.js', () => ({
  applySidebarVisibility: () => {},
}));
// Das Markup des Panels, bevor app-state.js die Elemente der Spalte einsammelt.
document
  .querySelector('.pane-group')
  .insertAdjacentHTML(
    'beforeend',
    '<div class="backlinks-status"></div><div class="backlinks-results"></div>',
  );

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
await loadTranslations('de');
const { getPaneEls, state } = await import('../../../src/renderer/modules/app/app-state.js');
const { renderBacklinks } = await import('../../../src/renderer/modules/panels/panel-backlinks.js');

const els = getPaneEls(0);

beforeEach(() => gesprungen.mockClear());

// Die Angabe vor dem Textausschnitt je Treffer.
function zeige(hits) {
  state.backlinks.lastResultsByPane[0] = {
    status: 'ready',
    results: [{ quelldatei: 'C:/b/Gross.md', hits }],
    meta: { wurzel: 'C:/b' },
  };
  renderBacklinks(0);
  return [...els.backlinksResults.querySelectorAll('.backlinks-hit-meta')].map((m) =>
    m.textContent.trim(),
  );
}

describe('Zeilen-Angabe im Panel «Backlinks» (4T-003189)', () => {
  it('nennt Zeile und Anker wie bisher', () => {
    expect(
      zeige([
        { zeile: 7, anker: null, snippet: 'a' },
        { zeile: 9, anker: 'Ziel', snippet: 'b' },
      ]),
    ).toEqual(['Zeile 7', 'Zeile 9, #Ziel']);
  });

  it('lässt die Angabe weg, wenn der Treffer keine Zeile hat', () => {
    expect(
      zeige([
        { zeile: null, anker: null, snippet: 'a' },
        { zeile: null, anker: 'Ziel', snippet: 'b' },
      ]),
    ).toEqual(['', '#Ziel']);
    expect(els.backlinksResults.textContent).not.toContain('null');
    els.backlinksResults.querySelector('.backlinks-hit').click();
    expect(gesprungen).toHaveBeenCalledWith('C:/b/Gross.md', null);
  });
});
