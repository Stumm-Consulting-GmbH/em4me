// @vitest-environment jsdom
// 4T-003267 (Epic 3E-000500, Entscheidung vom 2026-12-21): Der Klick auf einen
// Verweis zu einer eigenen Kennung mit Großbuchstaben oder Sonderzeichen springt,
// in der Lese-Ansicht und in «Live». Der Verweis trägt die Roh-Kennung als
// `data-anker`; der Klick-Weg sucht erst sie, dann ihre Slug-Form.
//
// Aufbau wie `anker-vier-wege.test.js`: DOM der Anwendung, echtes Öffnen, echter
// Editor, echte Markdown-Anzeige; ersetzt ist nur die Prozess-Grenze.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as kern from '../../../src/shared/markdown/markdown.js';
import { ueberschriftenAnker } from '../../../src/shared/markdown/plugins/toc.js';
import { githubLikeSlug } from '../../../src/shared/markdown/slug.js';
import './api-stub.js';
import { RECHEN_ZEITLIMIT } from '../../zeitlimits.js';

// Ein Fall öffnet bis zu acht Dokumente mit echter Anzeige und echtem Editor.
vi.setConfig({ testTimeout: RECHEN_ZEITLIMIT });

const seite = fs.readFileSync(
  path.join(import.meta.dirname, '../../../src/renderer/index.html'),
  'utf8',
);
document.body.innerHTML = new DOMParser().parseFromString(seite, 'text/html').body.innerHTML;

const dateien = new Map();
const gerollt = [];
Object.assign(window.api, {
  reportMenuState: () => {},
  getHistoryState: async () => ({ source: 'app', effective: false, mddExists: false }),
  renderMarkdown: (text, _basis, opts) => kern.renderMarkdown(text, 'de', opts),
  readFile: async (p) => ({ ok: true, path: p, content: dateien.get(p) }),
  ueberschriftenAnker: (text) => ueberschriftenAnker(kern.md, text),
  slugifyHeading: (text) => githubLikeSlug(String(text || '')),
  // Die Ziel-Suche des Hauptprozesses: Der Name ist die Datei im selben Ordner.
  resolveEmbedTarget: async (_basis, ziel) => ({ ok: true, path: `C:/B/${ziel}` }),
});
const bruecke = window.api;
window.api = new Proxy(bruecke, {
  get: (ziel, name) => {
    if (name in ziel) return ziel[name];
    return String(name).startsWith('on') ? () => {} : () => Promise.resolve(undefined);
  },
});
// jsdom kennt `CSS.escape` nicht; die Kurzform maskiert auch den Punkt.
window.CSS = { escape: (text) => String(text).replace(/[^\p{L}\p{N}_-]/gu, '\\$&') };
globalThis.CSS = window.CSS;
Element.prototype.scrollIntoView = function () {
  gerollt.push(this);
};

const { bindAppUi } = await import('../../../src/renderer/modules/app/app-bindings.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { openInPane } = await import('../../../src/renderer/modules/tabs/tabs.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { activateLink, handleRenderedClick } =
  await import('../../../src/renderer/modules/views/link-navigation.js');
const { navigateToAnchorInPane, normalizedAnchorId } =
  await import('../../../src/renderer/modules/views/anchor-navigation.js');
const { extractOutgoingLinks, openOutgoingTarget } =
  await import('../../../src/renderer/modules/panels/panel-outgoing.js');
const { baumVollstaendig } = await import('./syntax-baum-helfer.js');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const lese = () =>
  document.querySelector('.pane-group[data-pane="0"] .pane-rendered .markdown-body');
const schreibZeile = () => {
  const { doc, selection } = paneEditors[0].state;
  return doc.lineAt(selection.main.head).text;
};
const gerollteAnker = () => gerollt.filter((el) => lese().contains(el)).map((el) => el.id);

// Ein Sprung in eine andere Datei folgt rund 100 ms nach deren Öffnen, und das
// Öffnen dauert unter Last beliebig lange. Gewartet wird deshalb auf das Ziel in
// der Anzeige und auf die Ankunft, nicht eine feste Zeit ab dem Klick. Bleibt der
// Sprung erwartet aus, zählt die Wartezeit ab dem geöffneten Ziel; ab dem Klick
// gezählt wäre der Fall grün, bevor das Ziel überhaupt offen ist.
const ANKUNFT_MS = 10_000;
const AUSBLEIBEN_MS = 500;
async function nachDemOeffnen(textImZiel, mitSprung) {
  const warte = { timeout: ANKUNFT_MS, interval: 10 };
  await vi.waitFor(() => expect(lese().textContent).toContain(textImZiel), warte);
  if (mitSprung) await vi.waitFor(() => expect(gerollteAnker()).not.toEqual([]), warte);
  else await pause(AUSBLEIBEN_MS);
  return gerollteAnker();
}

async function oeffne(name, text, viewMode) {
  dateien.set(name, text);
  state.defaultViewMode = viewMode;
  await openInPane(0, [name]);
  await pause(50);
  baumVollstaendig(paneEditors[0]);
  // Der Klick-Zuhörer der Anzeige-Fläche, wie ihn app-pane-bindings.js setzt.
  lese().onclick = (e) => handleRenderedClick(e, 0);
  gerollt.length = 0;
}

// «Foo» trägt die Kennung `Bar`, daneben steht eine Überschrift «bar»: Der
// Randfall der Entscheidung, wörtlich geht vor Slug.
const ZIEL = [
  '# Anfang',
  '',
  '[[#MeinId]] und [[#Mein.Id]] und [a](#MeinId) und [[#Bar]] und [[#MEINID]]',
  '',
  '## Erste {#MeinId}',
  '',
  'Text.',
  '',
  '## Zweite {#Mein.Id}',
  '',
  'Text.',
  '',
  '## Foo {#Bar}',
  '',
  'Text.',
  '',
  '## bar',
  '',
  'Text.',
  '',
].join('\n');

beforeAll(() => {
  bindAppUi();
});

beforeEach(() => {
  state.activePaneIndex = 0;
  gerollt.length = 0;
});

afterEach(() => {
  for (const pane of state.panes) {
    pane.tabs = [];
    pane.activeIndex = -1;
  }
});

function klick(el) {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
}

describe('Lese-Ansicht: Klick auf den Verweis rollt zur Überschrift der Kennung', () => {
  const verweise = () => [...lese().querySelectorAll('p a')];

  it('[[#MeinId]], [[#Mein.Id]] und [a](#MeinId) im selben Dokument', async () => {
    await oeffne('C:/B/Ziel.md', ZIEL, 'rendered');
    const [wiki, punkt, markdown] = verweise();
    klick(wiki);
    await pause(20);
    klick(punkt);
    await pause(20);
    klick(markdown);
    await pause(20);
    expect(gerollteAnker()).toEqual(['MeinId', 'Mein.Id', 'MeinId']);
  });

  it('Randfall: [[#Bar]] trifft «Foo {#Bar}» vor der Überschrift «bar»', async () => {
    await oeffne('C:/B/Ziel.md', ZIEL, 'rendered');
    klick(verweise()[3]);
    await pause(20);
    expect(gerollteAnker()).toEqual(['Bar']);
  });

  it('keine dritte Stufe: [[#MEINID]] springt nicht zu {#MeinId}', async () => {
    await oeffne('C:/B/Ziel.md', ZIEL, 'rendered');
    klick(verweise()[4]);
    await pause(20);
    expect(gerollteAnker()).toEqual([]);
  });

  it('[[Ziel#MeinId]] aus einer anderen Datei öffnet und springt', async () => {
    dateien.set('C:/B/Ziel.md', ZIEL);
    await oeffne(
      'C:/B/Quelle.md',
      '# Quelle\n\n[[Ziel#MeinId]] und [[Ziel#Mein.Id]]\n',
      'rendered',
    );
    klick(verweise()[1]);
    expect(await nachDemOeffnen('Zweite', true)).toEqual(['Mein.Id']);
  });

  it('ein data-anker, das nicht zur Adresse gehört, wird nicht befolgt', async () => {
    await oeffne('C:/B/Ziel.md', ZIEL, 'rendered');
    await activateLink(0, '#bar', true, null, { anker: 'MeinId' });
    expect(gerollteAnker()).toEqual(['bar']);
  });
});

describe('«Live»: Klick auf den Verweis setzt die Schreibmarke auf die Überschrift', () => {
  const verweise = () => [...paneEditors[0].contentDOM.querySelectorAll('.cm-live-wikilink')];
  const druecke = (el) =>
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));

  it('der Verweis trägt die Roh-Kennung als data-anker', async () => {
    await oeffne('C:/B/Ziel.md', ZIEL, 'live');
    expect(verweise().map((el) => el.getAttribute('data-anker'))).toEqual([
      'MeinId',
      'Mein.Id',
      'Bar',
      'MEINID',
    ]);
  });

  it('[[#MeinId]] und [[#Mein.Id]] springen', async () => {
    await oeffne('C:/B/Ziel.md', ZIEL, 'live');
    druecke(verweise()[0]);
    await pause(20);
    expect(schreibZeile()).toBe('## Erste {#MeinId}');
    await oeffne('C:/B/Ziel.md', ZIEL, 'live');
    druecke(verweise()[1]);
    await pause(20);
    expect(schreibZeile()).toBe('## Zweite {#Mein.Id}');
  });
});

// Ein Block trägt genau die geschriebene Kennung, die Überschrift nur deren
// Slug-Form: Der Verweis meint die Überschrift, einen Block nennt `[[#^Umsatz]]`.
describe('Überschrift und Block mit gleichem Namen', () => {
  const VERWEISE = '[[#Umsatz]] und [[# Umsatz]] und [u](#Umsatz) und [[#^Umsatz]]';
  const OHNE = `# Anfang\n\n${VERWEISE}\n\nZahlen des Jahres. ^Umsatz\n`;
  const MIT = `${OHNE}\n## Umsatz\n\nText.\n`;

  it('Lese-Ansicht: [[#Umsatz]] rollt zur Überschrift, auch mit Leerzeichen davor', async () => {
    await oeffne('C:/B/Ziel.md', MIT, 'rendered');
    for (const verweis of lese().querySelectorAll('p a')) {
      klick(verweis);
      await pause(20);
    }
    // Der Markdown-Verweis nennt die Kennung wörtlich, wie im exportierten HTML.
    expect(gerollteAnker()).toEqual(['umsatz', 'umsatz', 'Umsatz', 'Umsatz']);
  });

  it('ohne Überschrift springt [[#Umsatz]] nicht, wie die Prüfung im Bereich es meldet', async () => {
    await oeffne('C:/B/Ziel.md', OHNE, 'rendered');
    klick(lese().querySelector('p a'));
    await pause(20);
    expect(gerollteAnker()).toEqual([]);
  });

  it('«Live»: die Schreibmarke steht auf der Überschrift', async () => {
    await oeffne('C:/B/Ziel.md', MIT, 'live');
    paneEditors[0].contentDOM
      .querySelector('.cm-live-wikilink')
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    await pause(20);
    expect(schreibZeile()).toBe('## Umsatz');
  });
});

// Das Panel «Ausgehende Verweise» springt je Verweis-Art wie der Klick in der
// Ansicht: der Wiki-Verweis zur Überschrift, der Markdown-Verweis wörtlich.
describe('Panel «Ausgehende Verweise»: dieselbe Stelle wie der Klick', () => {
  const BLOCK = '# Anfang\n\nZahlen des Jahres. ^Umsatz\n';
  const UEBERSCHRIFT = '\n## Umsatz\n\nText.\n';
  let lauf = 0;

  async function sprung(weg, nr, bericht, mitSprung) {
    // Je Sprung eigene Dateien: Ein offener Reiter behielte seinen alten Text.
    lauf += 1;
    const start = `C:/B/Start${lauf}.md`;
    const ziel = `Bericht${lauf}.md`;
    const text = `[[${ziel}#Umsatz]]\n\n[u](${ziel}#Umsatz)\n\n[[${ziel}#^Umsatz]]\n`;
    dateien.set(`C:/B/${ziel}`, bericht);
    await oeffne(start, text, 'rendered');
    if (weg === 'panel') {
      await openOutgoingTarget(0, extractOutgoingLinks(text)[nr], start);
    } else klick(lese().querySelectorAll('p a')[nr]);
    return nachDemOeffnen('Zahlen des Jahres', mitSprung);
  }

  it.each([
    ['Wiki-Verweis', 0, ['umsatz'], []],
    ['Markdown-Verweis', 1, ['Umsatz'], ['Umsatz']],
    ['Block-Verweis', 2, ['Umsatz'], ['Umsatz']],
  ])('%s', async (_name, nr, mit, ohne) => {
    for (const weg of ['ansicht', 'panel']) {
      const mitUeberschrift = await sprung(weg, nr, BLOCK + UEBERSCHRIFT, mit.length > 0);
      expect([weg, mitUeberschrift]).toEqual([weg, mit]);
      expect([weg, await sprung(weg, nr, BLOCK, ohne.length > 0)]).toEqual([weg, ohne]);
    }
  });
});

describe('Kandidaten im Sprung selbst', () => {
  it('ein Überschriften-Ziel trifft weder Tabellen-Namen noch Datensatz-Zeile', async () => {
    await oeffne('C:/B/Ziel.md', '# Anfang\n\nText.\n', 'rendered');
    lese().insertAdjacentHTML(
      'beforeend',
      '<table id="Umsatz"><tr data-rec-id="Kunde-1"><td>1</td></tr></table>',
    );
    navigateToAnchorInPane(0, normalizedAnchorId('Umsatz'));
    navigateToAnchorInPane(0, normalizedAnchorId('Kunde-1'));
    expect(gerollt).toEqual([]);
    navigateToAnchorInPane(0, normalizedAnchorId('^Umsatz'));
    navigateToAnchorInPane(0, normalizedAnchorId('^Kunde-1'));
    expect(gerollt.map((el) => el.tagName)).toEqual(['TABLE', 'TR']);
  });

  it('eine Liste nimmt den ersten Kandidaten, den Text oder Lese-Fläche kennen', async () => {
    await oeffne('C:/B/Ziel.md', ZIEL, 'rendered');
    navigateToAnchorInPane(0, ['gibt-es-nicht', 'Bar', 'bar']);
    navigateToAnchorInPane(0, 'bar');
    navigateToAnchorInPane(0, []);
    expect(gerollteAnker()).toEqual(['Bar', 'bar']);
  });

  it('normalizedAnchorId gibt für Überschriften die Kandidaten, für Blöcke den einen Wert', () => {
    expect(normalizedAnchorId('MeinId')).toEqual([{ ueberschrift: 'MeinId' }, 'meinid']);
    expect(normalizedAnchorId('titel')).toEqual(['titel']);
    expect(normalizedAnchorId('^Block-1')).toBe('Block-1');
    expect(normalizedAnchorId('  ')).toBe('');
  });
});
