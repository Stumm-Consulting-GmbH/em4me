// @vitest-environment jsdom
// Geteilte Ansicht: Der Bildlauf-Abgleich ordnet Zeilen des Dokuments den
// Absätzen der Lese-Ansicht über die Marke `data-source-line` zu. Der Körper
// einer Einbettung trägt dieselbe Marke mit den Zeilen der EINGEBETTETEN Datei.
// Diese Datei misst, welche Stelle der Abgleich dadurch trifft.
//
// Gemessen wird an der echten Darstellung (renderMarkdown), der echten
// Befüllung der Einbettung (applyWikiEmbedsIfPresent) und den echten
// Funktionen des Abgleichs. Ersetzt sind die Datei-Antwort des Hauptprozesses
// und die Maße, weil jsdom nichts auslegt: Jeder Block ohne markierte
// Kind-Blöcke ist 20 Pixel hoch, ein umschließender reicht über seine Kinder.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');
const { applyWikiEmbedsIfPresent } =
  await import('../../../src/renderer/modules/render-mermaid.js');
const { buildScriptOutputDom } =
  await import('../../../src/renderer/modules/query/perspective-script-view.js');
const { findRenderElementForLine, syncRenderToSource, syncSourceToRender } =
  await import('../../../src/renderer/modules/views/scroll-sync.js');

const HOEHE = 20;
const absaetze = (von, bis, wort) => {
  const zeilen = [];
  for (let n = von; n <= bis; n += 2) zeilen.push(`${wort} ${n}`, '');
  return zeilen;
};

// Zeilen 1 bis 10 Absätze, Zeile 11 die Einbettung, ab Zeile 13 weitere Absätze.
const dokument = (mitte) =>
  [...absaetze(1, 9, 'Dokument'), mitte, '', ...absaetze(13, 59, 'Dokument')].join('\n');
const EINGEBETTET = absaetze(1, 99, 'Fremd').join('\n');

let flaeche;
async function zeichne(quelle) {
  window.api.renderMarkdown = renderMarkdown;
  window.api.readEmbedFile = async () => ({
    ok: true,
    content: EINGEBETTET,
    path: 'C:/bereich/Fremd.md',
    displayPath: 'Fremd.md',
  });
  flaeche = document.createElement('div');
  flaeche.innerHTML = renderMarkdown(quelle, 'de');
  document.body.appendChild(flaeche);
  await applyWikiEmbedsIfPresent(flaeche, 'C:/bereich/Aktiv.md');
  legeAus();
}

// Auslegung: fortlaufend gestapelte Blöcke, verschoben um den Bildlauf.
function legeAus() {
  const bloecke = [...flaeche.querySelectorAll('[data-source-line]')];
  const blaetter = bloecke.filter((b) => !b.querySelector('[data-source-line]'));
  const platz = new Map(blaetter.map((b, i) => [b, i * HOEHE]));
  for (const b of bloecke) {
    const eigene = platz.has(b) ? [b] : blaetter.filter((k) => b.contains(k));
    const oben = platz.get(eigene[0]);
    const unten = platz.get(eigene[eigene.length - 1]) + HOEHE;
    b.getBoundingClientRect = () => ({
      top: oben - flaeche.scrollTop,
      bottom: unten - flaeche.scrollTop,
      left: 0,
    });
  }
  flaeche.getBoundingClientRect = () => ({ top: 0, bottom: 400, left: 0 });
}

const obenIn = (text) => {
  const el = [...flaeche.querySelectorAll('[data-source-line]')].find(
    (b) => b.textContent.trim() === text,
  );
  return el.getBoundingClientRect().top + flaeche.scrollTop;
};

// Editor-Attrappe: Zeile n beginnt an Stelle n und liegt bei (n - 1) * HOEHE.
function editor(obersteZeile = 1) {
  const scrollDOM = { scrollTop: (obersteZeile - 1) * HOEHE };
  scrollDOM.getBoundingClientRect = () => ({ top: 0, left: 0 });
  return {
    scrollDOM,
    posAtCoords: () => obersteZeile,
    coordsAtPos: (pos) => ({ top: (pos - 1) * HOEHE - scrollDOM.scrollTop }),
    state: {
      doc: { lines: 60, line: (n) => ({ from: n }), lineAt: (pos) => ({ number: pos }) },
    },
  };
}
const zeileOben = (view) => view.scrollDOM.scrollTop / HOEHE + 1;

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('Bildlauf-Abgleich mit einer Einbettung', () => {
  it('Editor rollt: Jede Zeile trifft einen Block des eigenen Dokuments', async () => {
    await zeichne(dokument('![[Fremd]]'));
    const fremd = [];
    for (let zeile = 1; zeile <= 59; zeile += 2) {
      const el = findRenderElementForLine(flaeche, zeile);
      if (el.closest('.wiki-embed-md-body')) fremd.push(`${zeile} → ${el.textContent.trim()}`);
    }
    expect(fremd).toEqual([]);
  });

  it('Editor rollt auf Zeile 31: Die Lese-Ansicht zeigt «Dokument 31»', async () => {
    await zeichne(dokument('![[Fremd]]'));
    syncSourceToRender(editor(31), flaeche);
    expect(flaeche.scrollTop).toBe(obenIn('Dokument 31'));
  });

  it('Lese-Ansicht rollt in die Einbettung: Der Editor zeigt die Zeile der Einbettung', async () => {
    await zeichne(dokument('![[Fremd]]'));
    flaeche.scrollTop = obenIn('Fremd 41');
    const view = editor(1);
    syncRenderToSource(view, flaeche);
    expect(zeileOben(view)).toBe(11);
  });

  it('zwei Einbettungen: Die Zeilen dazwischen und dahinter treffen das eigene Dokument', async () => {
    const quelle = dokument('![[Fremd]]').replace('Dokument 31', '![[Fremd]]');
    await zeichne(quelle);
    expect(flaeche.querySelectorAll('.wiki-embed-md-body').length).toBe(2);
    for (const zeile of [9, 13, 29, 33, 59]) {
      const el = findRenderElementForLine(flaeche, zeile);
      expect(el.textContent.trim()).toBe(`Dokument ${zeile}`);
    }
  });

  it('vor dem Füllen der Einbettung schon gesucht: danach gilt dieselbe Zuordnung', async () => {
    flaeche = document.createElement('div');
    flaeche.innerHTML = renderMarkdown(dokument('![[Fremd]]'), 'de');
    document.body.appendChild(flaeche);
    const vorher = findRenderElementForLine(flaeche, 31);
    await applyWikiEmbedsIfPresent(flaeche, 'C:/bereich/Aktiv.md');
    expect(flaeche.querySelector('.wiki-embed-md-body [data-source-line]')).not.toBeNull();
    expect(findRenderElementForLine(flaeche, 31)).toBe(vorher);
    flaeche._scgLineEntries = null;
    expect(findRenderElementForLine(flaeche, 31)).toBe(vorher);
  });

  it('Ausgabe eines Skript-Blocks: Ihre Zeilen zählen nicht als Zeilen des Dokuments', async () => {
    await zeichne(dokument('Dokument 11'));
    const ausgabe = buildScriptOutputDom([{ kind: 'md', text: EINGEBETTET }], null, (k) => k);
    const traeger = [...flaeche.querySelectorAll('p')].find((p) => p.textContent === 'Dokument 11');
    traeger.after(ausgabe);
    expect(flaeche.querySelector('.perspective-script-md [data-source-line]')).not.toBeNull();
    legeAus();
    for (let zeile = 1; zeile <= 59; zeile += 2) {
      const el = findRenderElementForLine(flaeche, zeile);
      expect(el.textContent.trim()).toBe(`Dokument ${zeile}`);
    }
  });

  it('Gegenprobe ohne Einbettung: beide Richtungen treffen', async () => {
    await zeichne(dokument('Dokument 11'));
    syncSourceToRender(editor(31), flaeche);
    expect(flaeche.scrollTop).toBe(obenIn('Dokument 31'));
    const view = editor(1);
    syncRenderToSource(view, flaeche);
    expect(zeileOben(view)).toBe(31);
  });

  it('Gegenprobe: Lese-Ansicht unterhalb der Einbettung, der Editor folgt richtig', async () => {
    await zeichne(dokument('![[Fremd]]'));
    flaeche.scrollTop = obenIn('Dokument 31');
    const view = editor(1);
    syncRenderToSource(view, flaeche);
    expect(zeileOben(view)).toBe(31);
  });
});
