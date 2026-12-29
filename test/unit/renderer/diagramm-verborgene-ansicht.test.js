// @vitest-environment jsdom
// Wechselt die Ansicht, während ein Diagramm noch in der Warteschlange steht,
// zeichnet Mermaid in eine ausgeblendete Fläche. Dort misst es keine Textbreiten
// und liefert ein Bild mit `translate(undefined, NaN)`. Diese Datei misst, was
// die Anwendung mit einem solchen Bild tut.
//
// Mermaid ist eine Attrappe, weil jsdom keine Maße kennt: Liegt der Knoten beim
// Zeichnen in einer Fläche mit `display: none`, liefert sie das verzerrte Bild,
// sonst ein gültiges. Ob die Fläche ausgeblendet ist, sagen die echten Regeln
// aus reiter-und-panes.css und, für den Druck-Zustand, aus
// export-historie-und-statistik.css. Dass das echte Mermaid sich so verhält, zeigt diese
// Datei nicht; das ist Gegenstand eines Ablauf-Falls im Container.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './api-stub.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REGELN = ['reiter-und-panes.css', 'export-historie-und-statistik.css']
  .map((d) => fs.readFileSync(path.resolve(HERE, '../../../src/renderer/styles', d), 'utf8'))
  .join('\n');

const ausgeblendet = (el) => {
  for (let k = el; k && k.nodeType === 1; k = k.parentElement) {
    if (getComputedStyle(k).display === 'none') return true;
  }
  return false;
};
// Wörter im Quelltext steuern die Attrappe: SYNTAXFEHLER zeichnet wie Mermaid
// ein Fehler-Bild oder wirft (suppressErrors: false), ABSTURZ wirft immer,
// OHNEMASSE liefert auch in einer sichtbaren Fläche ein Bild ohne Maße.
const laeufe = [];
const breiten = [];
let beimZeichnen = null;
const attrappe = {
  initialize() {},
  async run({ nodes, suppressErrors }) {
    for (const knoten of nodes) {
      const quelle = knoten.textContent;
      const verborgen = ausgeblendet(knoten) || quelle.includes('OHNEMASSE');
      laeufe.push(verborgen ? 'verborgen' : 'sichtbar');
      breiten.push(knoten.parentElement.style.width);
      if (beimZeichnen) await beimZeichnen(quelle);
      if (quelle.includes('ABSTURZ')) throw new Error('Absturz beim Zeichnen');
      if (quelle.includes('SYNTAXFEHLER')) {
        if (suppressErrors === false) throw new Error('Parse error on line 2');
        knoten.innerHTML = '<svg aria-roledescription="error"><g></g></svg>';
        continue;
      }
      const platz = verborgen ? 'translate(undefined, NaN)' : 'translate(40, 12)';
      knoten.innerHTML = `<svg aria-roledescription="flowchart-v2"><g transform="${platz}"></g></svg>`;
    }
  },
};

const rm = await import('../../../src/renderer/modules/render-mermaid.js');
rm.setzeMermaidFuerTests(attrappe);
const { MermaidBlockWidget, enqueueMermaidRun } =
  await import('../../../src/renderer/modules/live/live-mermaid-widget.js');
const { clearLiveBlockRenderCache } =
  await import('../../../src/renderer/modules/live/live-shared.js');

const QUELLE = 'flowchart LR\n  A --> B';
let content;

beforeEach(() => {
  document.head.innerHTML = '';
  const stil = document.createElement('style');
  stil.textContent = REGELN;
  document.head.appendChild(stil);
  document.body.className = '';
  document.documentElement.setAttribute('data-theme', 'light');
  document.body.innerHTML =
    '<main><div class="content view-rendered"><div class="pane pane-source"></div>' +
    '<div class="pane pane-rendered"></div></div></main>';
  content = document.querySelector('.content');
  rm.mermaidRenderCache.clear();
  clearLiveBlockRenderCache();
  laeufe.length = 0;
  breiten.length = 0;
  beimZeichnen = null;
});

const zeige = (ansicht) => {
  content.className = `content view-${ansicht}`;
};

function leseAnsicht(quellen = [QUELLE]) {
  const flaeche = content.querySelector('.pane-rendered');
  flaeche.innerHTML = '<pre><code class="language-mermaid"></code></pre>'.repeat(quellen.length);
  flaeche.querySelectorAll('code').forEach((code, i) => (code.textContent = quellen[i]));
  return flaeche;
}

// Alles am body außer dem Pane-Container: die Mess-Fläche, solange sie steht.
const resteAmBody = () => document.querySelectorAll('body > *:not(main)').length;

function liveWidget(quelle = QUELLE) {
  const dom = new MermaidBlockWidget(quelle, 'default').toDOM();
  content.querySelector('.pane-source').replaceChildren(dom);
  return dom;
}

// Belegt die Warteschlange, führt `waehrenddessen` aus und gibt sie wieder frei.
async function mitBelegterWarteschlange(zeichnen, waehrenddessen) {
  let freigeben;
  enqueueMermaidRun(() => new Promise((r) => (freigeben = r)));
  const fertig = zeichnen();
  await new Promise((r) => setTimeout(r, 0));
  waehrenddessen();
  freigeben();
  await fertig;
  await rm.waitForMermaidIdle();
}

describe('Diagramm beim Umschalten der Ansicht', () => {
  it('Lese-Ansicht: Nach dem Zurückschalten steht ein unverzerrtes Bild', async () => {
    await mitBelegterWarteschlange(
      () => rm.applyMermaidIfPresent(leseAnsicht()),
      () => zeige('source'),
    );
    // Seit 4T-003239 zeichnet die Mess-Fläche; vorher stand hier 'verborgen'.
    expect(laeufe).toEqual(['sichtbar']);
    zeige('rendered');
    // Neues Zeichnen der Seite, wie nach jeder Änderung oder beim Wiederöffnen.
    const flaeche = leseAnsicht();
    await rm.applyMermaidIfPresent(flaeche);
    await rm.waitForMermaidIdle();
    expect(flaeche.innerHTML).not.toContain('NaN');
  });

  it('Lese-Ansicht: Der Zwischenspeicher nimmt kein verzerrtes Bild auf', async () => {
    await mitBelegterWarteschlange(
      () => rm.applyMermaidIfPresent(leseAnsicht()),
      () => zeige('source'),
    );
    expect([...rm.mermaidRenderCache.values()].filter((s) => s.includes('NaN'))).toEqual([]);
  });

  it('Live-Ansicht: Das nächste Widget desselben Diagramms ist unverzerrt', async () => {
    zeige('live');
    await mitBelegterWarteschlange(
      async () => liveWidget(),
      () => zeige('rendered'),
    );
    // Seit 4T-003239 zeichnet die Mess-Fläche; vorher stand hier 'verborgen'.
    expect(laeufe).toEqual(['sichtbar']);
    zeige('live');
    const dom = liveWidget();
    await rm.waitForMermaidIdle();
    expect(dom.innerHTML).not.toContain('NaN');
  });

  it('Export: Das ausgeführte Dokument bekommt kein verzerrtes Bild', async () => {
    await mitBelegterWarteschlange(
      () => rm.applyMermaidIfPresent(leseAnsicht()),
      () => zeige('source'),
    );
    const bilder = await rm.renderMermaidSvgsForExport([QUELLE]);
    expect(bilder.get(QUELLE)).not.toContain('NaN');
  });

  it('Gegenprobe: ohne Umschalten sind beide Ansichten unverzerrt, auch aus dem Speicher', async () => {
    for (let i = 0; i < 2; i++) {
      const flaeche = leseAnsicht();
      await rm.applyMermaidIfPresent(flaeche);
      await rm.waitForMermaidIdle();
      expect(flaeche.innerHTML).toContain('translate(40, 12)');
    }
    zeige('live');
    const dom = liveWidget();
    await rm.waitForMermaidIdle();
    expect(dom.innerHTML).toContain('translate(40, 12)');
    expect(laeufe).toEqual(['sichtbar', 'sichtbar']);
  });

  it('Thema-Wechsel bei ausgeblendeter Lese-Ansicht speichert nur unverzerrte Bilder', async () => {
    const flaeche = leseAnsicht();
    await rm.applyMermaidIfPresent(flaeche);
    zeige('source');
    document.documentElement.setAttribute('data-theme', 'dark');
    await rm.rerenderAllMermaidBlocks();
    expect([...rm.mermaidRenderCache.keys()].map((k) => k.split(':')[0])).toEqual([
      'default',
      'dark',
    ]);
    expect([...rm.mermaidRenderCache.values()].join('')).not.toContain('NaN');
    expect(flaeche.innerHTML).toContain('translate(40, 12)');
  });

  it('Druck-Zustand: Neuzeichnen unter body.printing ist unverzerrt', async () => {
    const flaeche = leseAnsicht();
    document.documentElement.setAttribute('data-theme', 'dark');
    await rm.applyMermaidIfPresent(flaeche);
    // Reihenfolge der Druck-Vorbereitung: helles Schema, Druck-Klasse, Neuzeichnen.
    document.documentElement.setAttribute('data-theme', 'light');
    document.body.classList.add('printing');
    await rm.rerenderAllMermaidBlocks();
    expect(laeufe).toEqual(['sichtbar', 'sichtbar']);
    expect(flaeche.innerHTML).toContain('translate(40, 12)');
  });
});

describe('Zwischenspeicher und Läufe', () => {
  const schluessel = rm.mermaidCacheKey('default', QUELLE);

  it('weist ein Bild ohne Maße ab und nimmt eines mit der Beschriftung «NaN» an', () => {
    rm.mermaidCacheSet(schluessel, '<svg><g transform="translate(undefined, NaN)"></g></svg>');
    expect(rm.mermaidRenderCache.size).toBe(0);
    const gut = '<svg><g transform="translate(1, 2)"><text>NaN</text></g></svg>';
    rm.mermaidCacheSet(schluessel, gut);
    expect(rm.mermaidRenderCache.get(schluessel)).toBe(gut);
  });

  it('zwei gleiche Diagramme in einem Dokument: ein Lauf, zwei Bilder', async () => {
    const flaeche = leseAnsicht([QUELLE, QUELLE]);
    await rm.applyMermaidIfPresent(flaeche);
    expect(laeufe).toEqual(['sichtbar']);
    expect(flaeche.querySelectorAll('.mermaid-block > svg')).toHaveLength(2);
  });

  it('derselbe Quelltext in zwei Spalten, der zweite wartet auf den ersten: ein Lauf', async () => {
    const zweite = document.createElement('div');
    content.parentElement.appendChild(zweite);
    zweite.innerHTML = '<pre><code class="language-mermaid"></code></pre>';
    zweite.querySelector('code').textContent = QUELLE;
    const erste = leseAnsicht();
    await mitBelegterWarteschlange(
      () => Promise.all([rm.applyMermaidIfPresent(erste), rm.applyMermaidIfPresent(zweite)]),
      () => {},
    );
    expect(laeufe).toEqual(['sichtbar']);
    expect(erste.querySelectorAll('.mermaid-block > svg')).toHaveLength(1);
    expect(zweite.querySelectorAll('.mermaid-block > svg')).toHaveLength(1);
  });

  it('das erste Bild steht im Block, bevor das zweite gezeichnet ist', async () => {
    const flaeche = leseAnsicht([QUELLE, 'flowchart LR\n  C --> D']);
    const staende = [];
    beimZeichnen = () => staende.push(flaeche.querySelectorAll('.mermaid-block svg').length);
    await rm.applyMermaidIfPresent(flaeche);
    expect(staende).toEqual([0, 1]);
    expect(flaeche.querySelectorAll('.mermaid-block > svg')).toHaveLength(2);
  });

  it('wirft ein Diagramm, zeigt sein Block den Fehler und die übrigen stehen', async () => {
    const flaeche = leseAnsicht(['ABSTURZ', QUELLE]);
    await rm.applyMermaidIfPresent(flaeche);
    const [kaputt, gut] = flaeche.querySelectorAll('.mermaid-block');
    expect(kaputt.querySelector('.mermaid-error-source').textContent).toBe('ABSTURZ');
    expect(gut.querySelector('svg')).not.toBeNull();
    expect(rm.mermaidRenderCache.size).toBe(1);
  });
});

describe('Mess-Fläche und Ausgabe', () => {
  // Gantt-Diagramme richten ihre Zeichnung nach der Breite ihrer Umgebung.
  it('die Mess-Fläche ist so breit wie der Platz im Zielblock, ohne Platz 1200 Pixel', async () => {
    const weite = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(640);
    try {
      const stil = document.createElement('style');
      stil.textContent = '.mermaid-block { padding: 12px; }';
      document.head.appendChild(stil);
      await rm.applyMermaidIfPresent(leseAnsicht());
      await rm.waitForMermaidIdle();
      liveWidget();
      await rm.waitForMermaidIdle();
      weite.mockReturnValue(0);
      await rm.applyMermaidIfPresent(leseAnsicht(['flowchart LR\n  C --> D']));
      await rm.waitForMermaidIdle();
      await rm.renderMermaidSvgsForExport(['flowchart LR\n  E --> F']);
    } finally {
      weite.mockRestore();
    }
    expect(breiten).toEqual(['616px', '640px', '1200px', '1200px']);
  });

  it('die Mess-Fläche ist nach Erfolg, Fehler-Diagramm und Ausnahme entfernt', async () => {
    const waehrend = [];
    beimZeichnen = () => waehrend.push(resteAmBody());
    for (const quelle of [QUELLE, 'SYNTAXFEHLER', 'ABSTURZ']) {
      await rm.applyMermaidIfPresent(leseAnsicht([quelle]));
      expect(resteAmBody(), quelle).toBe(0);
    }
    const auftrag = { source: 'ABSTURZ', theme: 'default' };
    const lauf = () => rm.zeichneInMessFlaeche(attrappe, [auftrag], { fehlerWerfen: true });
    await expect(enqueueMermaidRun(lauf)).rejects.toThrow('Absturz beim Zeichnen');
    expect(resteAmBody()).toBe(0);
    expect(waehrend).toEqual([1, 1, 1, 1]);
  });

  it('Export: ein Bild ohne Maße fehlt wie ein Fehler-Bild, sein Block bleibt Quelltext', async () => {
    const quellen = ['OHNEMASSE', 'SYNTAXFEHLER', QUELLE];
    const bilder = await rm.renderMermaidSvgsForExport(quellen);
    expect([...bilder.keys()]).toEqual([QUELLE]);
    expect(rm.mermaidRenderCache.size).toBe(1);
  });

  it('Live-Ansicht: ein Syntax-Fehler zeigt die Meldung mit dem Quelltext', async () => {
    zeige('live');
    const dom = liveWidget('SYNTAXFEHLER');
    expect(dom.querySelector('.cm-live-mermaid-loading')).not.toBeNull();
    await rm.waitForMermaidIdle();
    expect(dom.querySelector('.cm-live-mermaid-error-msg').textContent).toBe(
      'Parse error on line 2',
    );
    expect(dom.querySelector('.cm-live-mermaid-error-source').textContent).toBe('SYNTAXFEHLER');
    expect(dom.querySelector('.cm-live-mermaid-loading, svg')).toBeNull();
  });

  it('Live-Ansicht: ein Bild ohne Maße bleibt dem Zwischenspeicher fern', async () => {
    zeige('live');
    liveWidget('OHNEMASSE');
    await rm.waitForMermaidIdle();
    liveWidget('OHNEMASSE');
    await rm.waitForMermaidIdle();
    expect(laeufe).toHaveLength(2);
  });
});
