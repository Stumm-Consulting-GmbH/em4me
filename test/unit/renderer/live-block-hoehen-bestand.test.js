// @vitest-environment jsdom
// 4T-001801: Welche Blöcke der Live-Darstellung melden dem Editor, dass sie
// nach dem Einhängen höher oder niedriger werden?
//
// Gemessen wird der Anschluss, nicht der Versatz: jsdom hat kein Layout und
// keinen ResizeObserver. Ein Block gilt als angeschlossen, wenn an seinem
// Wurzelelement ein Beobachter hängt (live-widget-hoehe.js). Den Versatz der
// Auswahl misst die Ablauf-Datei `test/e2e/funktionen/live-block-hoehen.spec.js`
// nach dem Vorbild FM-04; ihre Werte an der gebauten Programmdatei vom
// 2026-12-22 stehen hier je Fall im Kommentar, weil sie begründen, wer
// angeschlossen ist und wer nicht.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import './api-stub.js';

const mermaidLauf = vi.hoisted(() => ({ fehler: null }));
vi.mock('../../../src/renderer/modules/render-mermaid.js', async (original) => ({
  ...(await original()),
  ensureMermaidConfigured: () => {},
  loadMermaid: async () => ({
    // Die Mess-Fläche ruft die Einrichtung im Modul selbst auf.
    initialize: () => {},
    run: async ({ nodes }) => {
      if (mermaidLauf.fehler) throw mermaidLauf.fehler;
      nodes[0].innerHTML = '<svg height="400"></svg>';
    },
  }),
  applyWikiEmbedsIfPresent: async () => {},
}));

let html = '';
window.api.renderMarkdown = () => html;
window.api.onBacklinksInvalidated = () => {};
// Das Dashboard befüllt seine Kacheln im nächsten Bild über den Abfrage-Kanal.
window.api.runFrontmatterQuery = async () => ({ status: 'error' });

const { MermaidBlockWidget, FrontmatterBlockWidget } =
  await import('../../../src/renderer/modules/live/live-mermaid-widget.js');
const { ImageWidget, MarkdownBlockWidget, MathBlockWidget, WikiEmbedWidget } =
  await import('../../../src/renderer/modules/live/live-widget-render.js');

class BeobachterErsatz {
  constructor() {
    this.ziele = [];
    this.getrennt = false;
    BeobachterErsatz.alle.push(this);
  }
  observe(el) {
    this.ziele.push(el);
  }
  disconnect() {
    this.getrennt = true;
  }
}
BeobachterErsatz.alle = [];

const beobachter = (dom) => BeobachterErsatz.alle.filter((b) => b.ziele.includes(dom));
const meldet = (dom) => beobachter(dom).some((b) => !b.getrennt);

let nr = 0;
let warnung;
function haenge(widget) {
  const editor = document.createElement('div');
  editor.className = 'cm-editor';
  document.body.appendChild(editor);
  const dom = widget.toDOM();
  editor.appendChild(dom);
  return dom;
}
// Eigener Schlüssel je Aufruf, sonst antwortet der Zwischenspeicher.
function blockWidget(markup) {
  html = markup;
  const widget = new MarkdownBlockWidget('x', '/b/a.md', `pruef:${++nr}`);
  return { widget, dom: haenge(widget) };
}
const block = (markup) => blockWidget(markup).dom;

// Die acht Inhalte, die die Messung als betroffen ausgewiesen hat, je mit
// dem Versatz der Zeile unter dem Block im kurzen Dokument.
const BETROFFENE = [
  // 114,14 px
  ['Abfrage', '<div class="perspective-query" data-fm-query="tag:x"></div>'],
  // 295,25 px bei mehrzeiliger Ausgabe
  ['Skript', '<div class="perspective-script" data-script-source="1"></div>'],
  // 19,19 px
  ['Journal-Navigation', '<div class="perspective-journal-nav"></div>'],
  // 19,19 px
  ['Journal-Zeitleiste', '<div class="perspective-journal-timeline"></div>'],
  // 159,50 px
  [
    'Dashboard',
    '<div class="perspective-dashboard"><div class="dashboard-kachel-inhalt perspective-query" data-fm-query="tag:x"></div></div>',
  ],
  // −75,37 px am Klapp-Griff
  ['Canvas-Block', '<div class="perspective-canvas canvas-block"></div>'],
  // 38,09 px
  ['Ereignisse', '<div class="perspective-events" data-ev-index="0"></div>'],
  // 30,39 px nach dem Öffnen der Filter-Zeile; beim Einhängen 0,00 px
  ['Datentabelle', '<div class="perspective-datatable"><table><tr><td>a</td></tr></table></div>'],
];

beforeEach(() => {
  BeobachterErsatz.alle = [];
  globalThis.ResizeObserver = BeobachterErsatz;
  mermaidLauf.fehler = null;
  warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  // Ein Abbruch der Nachverarbeitung machte einen Fall aus falschem Grund rot
  // oder, in den Gegenproben, aus falschem Grund grün.
  const nachverarbeitung = warnung.mock.calls.filter((c) =>
    String(c[0]).includes('Nachverarbeitung'),
  );
  warnung.mockRestore();
  delete globalThis.ResizeObserver;
  document.body.querySelectorAll(':scope > .cm-editor').forEach((el) => el.remove());
  expect(nachverarbeitung).toEqual([]);
});

describe('Blöcke, deren Höhe sich nach dem Einhängen ändert, melden das (AK2)', () => {
  it.each(BETROFFENE)('%s', (_name, markup) => {
    const dom = block(`<div>${markup}</div>`);
    expect(dom.children.length).toBeGreaterThan(0);
    expect(meldet(dom)).toBe(true);
    expect(beobachter(dom)).toHaveLength(1);
  });

  it('Diagramm, das auf ein anderes Dokument wartet, bleibt angeschlossen (4T-002023)', () => {
    // Die Bedingung des Bestands ist in die Liste gewandert; ihr Fall darf
    // dabei nicht verloren gehen. Der Zustand steht nach der Nachverarbeitung
    // am Element; der Fall verlangt ihn dort, damit er nie leer grün wird.
    const { dom } = blockWidget('<div class="perspective-chart" data-chart-state="pending"></div>');
    expect(dom.querySelector('.perspective-chart[data-chart-state="pending"]')).not.toBeNull();
    expect(meldet(dom)).toBe(true);
  });
});

describe('Der Beobachter fällt mit dem Widget (AK5)', () => {
  it.each(BETROFFENE)('%s: nach destroy(dom) meldet nichts mehr', (_name, markup) => {
    const { widget, dom } = blockWidget(`<div>${markup}</div>`);
    expect(meldet(dom)).toBe(true);
    widget.destroy(dom);
    expect(meldet(dom)).toBe(false);
    expect(beobachter(dom).every((b) => b.getrennt)).toBe(true);
  });

  it('destroy(dom) ohne Beobachter bleibt wirkungslos statt fehlerhaft', () => {
    const { widget, dom } = blockWidget('<table><tr><td>a</td></tr></table>');
    expect(() => widget.destroy(dom)).not.toThrow();
    expect(BeobachterErsatz.alle).toHaveLength(0);
  });
});

describe('Gegenproben: ohne gemessenen Versatz hängt kein Beobachter (AK6)', () => {
  // Jeder dieser Inhalte war Kandidat der Inventur und lag an der gebauten
  // Programmdatei im kurzen wie im langen Dokument bei 0,00 px.
  it('Mermaid-Diagramm (0,00 px)', async () => {
    const dom = haenge(new MermaidBlockWidget(`graph TD; A${++nr}`, 'default'));
    expect(dom.querySelector('.cm-live-mermaid-loading')).not.toBeNull();
    await vi.waitFor(() => expect(dom.querySelector('svg')).not.toBeNull());
    expect(meldet(dom)).toBe(false);
  });

  it('Mermaid-Fehlerkasten (0,00 px)', async () => {
    mermaidLauf.fehler = new Error('Syntax');
    const dom = haenge(new MermaidBlockWidget(`graph TD; F${++nr}`, 'default'));
    await vi.waitFor(() => expect(dom.querySelector('.cm-live-mermaid-error')).not.toBeNull());
    expect(meldet(dom)).toBe(false);
  });

  it('Bild (0,00 px in 10 Messungen)', () => {
    html = '<p><img src="file:///b/bild.png" alt="b"></p>';
    const dom = haenge(new ImageWidget('b', 'bild.png', '/b/a.md'));
    expect(dom.querySelector('img')).not.toBeNull();
    expect(meldet(dom)).toBe(false);
  });

  it('Tabelle mit Bild (0,00 px)', () => {
    const dom = block('<table><tr><td><img src="file:///b/bild.png"></td></tr></table>');
    expect(dom.querySelector('img')).not.toBeNull();
    expect(meldet(dom)).toBe(false);
  });

  it('Tabelle ohne Bild, Code und Formel stehen sofort', () => {
    expect(meldet(block('<table><tr><td>a</td></tr></table>'))).toBe(false);
    expect(meldet(block('<pre><code>a</code></pre>'))).toBe(false);
    html = '<span class="katex-display">x</span>';
    expect(meldet(haenge(new MathBlockWidget('$$x$$', '/b/a.md')))).toBe(false);
  });
});

describe('Gegenproben: der Bestand bleibt angeschlossen', () => {
  it('Dateikopf-Zeile ist angeschlossen und wird getrennt', () => {
    html = '<div class="frontmatter-block"><div class="frontmatter-header"></div></div>';
    const kopf = new FrontmatterBlockWidget('---\na: 1\n---', 'de');
    const dom = haenge(kopf);
    expect(meldet(dom)).toBe(true);
    kopf.destroy(dom);
    expect(meldet(dom)).toBe(false);
  });

  it('Einbettung ist angeschlossen und wird getrennt', () => {
    html = '<p><span class="wiki-embed"></span></p>';
    const einbettung = new WikiEmbedWidget('![[n]]', '/b/a.md');
    const dom = haenge(einbettung);
    expect(meldet(dom)).toBe(true);
    einbettung.destroy(dom);
    expect(meldet(dom)).toBe(false);
  });
});

describe('Die Höhen-Meldung liegt an genau einer Stelle (AK4)', () => {
  // Die Widgets der Live-Darstellung liegen in diesem Ordner. Eine zweite
  // Mess- oder Melde-Bauart zeigte sich hier an einem eigenen Größen-Beobachter
  // oder an einem eigenen Anstoß der Nachmessung. Andere Ordner sind nicht
  // geprüft: Diagramme und Workflows stoßen aus eigenem Grund eine an.
  const ordner = join(process.cwd(), 'src/renderer/modules/live');
  const quellen = readdirSync(ordner)
    .filter((name) => name.endsWith('.js'))
    .map((name) => [name, readFileSync(join(ordner, name), 'utf8')]);

  it('nur live-widget-hoehe.js legt einen Größen-Beobachter an', () => {
    const mit = quellen.filter(([, text]) => /new\s+ResizeObserver\b/.test(text)).map(([n]) => n);
    expect(mit).toEqual(['live-widget-hoehe.js']);
  });

  it('nur live-widget-hoehe.js setzt die Nachmessung des Inhalts', () => {
    const mit = quellen
      .filter(([, text]) => /mustMeasureContent|\.requestMeasure\(/.test(text))
      .map(([n]) => n);
    expect(mit).toEqual(['live-widget-hoehe.js']);
  });
});
