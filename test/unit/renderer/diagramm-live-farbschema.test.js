// @vitest-environment jsdom
// Diagramme der Live-Ansicht, der Lese-Ansicht, einer Folie und des Exports
// teilen sich eine Mermaid-Einstellung für das Farbschema. Diese Datei misst, ob
// ein Diagramm der Live-Ansicht dabei je unter einem fremden Schema gezeichnet
// wird und ob die Einstellung je während eines laufenden Zeichnens wechselt.
//
// Mermaid ist eine Attrappe, deren Lauf mehrere Takte dauert; sie hält das
// Farbschema am Anfang und am Ende jedes Laufs fest.
import { describe, it, expect, beforeEach } from 'vitest';
import './api-stub.js';

let schema = null;
let offeneLaeufe = 0;
const stoerungen = [];
const attrappe = {
  initialize(cfg) {
    if (offeneLaeufe > 0) stoerungen.push(`${schema} → ${cfg.theme} während eines Laufs`);
    schema = cfg.theme;
  },
  async run({ nodes }) {
    offeneLaeufe += 1;
    const anfang = schema;
    await new Promise((r) => setTimeout(r, 5));
    offeneLaeufe -= 1;
    for (const knoten of nodes) {
      knoten.innerHTML = `<svg data-schema="${anfang}/${schema}"></svg>`;
    }
  },
};

const rm = await import('../../../src/renderer/modules/render-mermaid.js');
rm.setzeMermaidFuerTests(attrappe);
const { MermaidBlockWidget } =
  await import('../../../src/renderer/modules/live/live-mermaid-widget.js');
const { clearLiveBlockRenderCache, liveBlockRenderCache } =
  await import('../../../src/renderer/modules/live/live-shared.js');

function live(quelle, theme) {
  const dom = new MermaidBlockWidget(quelle, theme).toDOM();
  document.body.appendChild(dom);
  return dom;
}
function lese(quelle, optionen) {
  const div = document.createElement('div');
  div.innerHTML = '<pre><code class="language-mermaid"></code></pre>';
  div.querySelector('code').textContent = quelle;
  document.body.appendChild(div);
  void rm.applyMermaidIfPresent(div, optionen);
  return div;
}
const schemaVon = (dom) => dom.querySelector('svg')?.dataset.schema;
const stelle = (modus) => document.documentElement.setAttribute('data-theme', modus);
const takt = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function fertig() {
  await takt();
  await rm.waitForMermaidIdle();
}

beforeEach(() => {
  document.body.innerHTML = '';
  stelle('light');
  rm.mermaidRenderCache.clear();
  clearLiveBlockRenderCache();
  rm.resetMermaidConfiguredTheme();
  stoerungen.length = 0;
  schema = null;
});

describe('Farbschema der Diagramme in der Live-Ansicht', () => {
  it('verschränkt mit Lese-Ansicht, Folie und Export: jedes Bild im eigenen Schema', async () => {
    stelle('dark');
    const a = live('A', 'dark');
    const folie = lese('B', { theme: 'light' });
    const b = live('C', 'dark');
    const seite = lese('D');
    const ausfuhr = rm.renderMermaidSvgsForExport(['E']);
    const c = live('F', 'dark');
    await ausfuhr;
    await fertig();
    expect([a, b, c, seite].map(schemaVon)).toEqual(Array(4).fill('dark/dark'));
    expect(schemaVon(folie)).toBe('default/default');
    expect((await ausfuhr).get('E')).toContain('default/default');
    expect(stoerungen).toEqual([]);
  });

  it('Wechsel hell zu dunkel mitten im Zeichnen, Reihenfolge wie in app-init.js', async () => {
    const alt = [live('A', 'default'), live('B', 'default')];
    const seite = lese('C');
    await takt(2);
    expect(offeneLaeufe).toBe(1);
    stelle('dark');
    void rm.rerenderAllMermaidBlocks();
    rm.resetMermaidConfiguredTheme();
    const neu = [live('A', 'dark'), live('B', 'dark')];
    await fertig();
    await fertig();
    expect(neu.map(schemaVon)).toEqual(['dark/dark', 'dark/dark']);
    expect(alt.map(schemaVon)).toEqual(['default/default', 'default/default']);
    expect(schemaVon(seite)).toBe('dark/dark');
    expect(stoerungen).toEqual([]);
    for (const [key, svg] of liveBlockRenderCache) {
      const erwartet = key.split(':')[1];
      expect(svg.dataset.schema).toBe(`${erwartet}/${erwartet}`);
    }
  });

  it('Empfindlichkeit: Eine Einstellung außerhalb der Warteschlange fiele auf', async () => {
    const a = live('A', 'dark');
    await takt(2);
    rm.ensureMermaidConfigured(attrappe, 'default');
    await fertig();
    expect(schemaVon(a)).toBe('dark/default');
    expect(stoerungen).toEqual(['dark → default während eines Laufs']);
  });
});
