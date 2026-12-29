// @vitest-environment jsdom
// 4T-003244 (Epic 3E-000499): Einbettungen `![[…]]` und Markdown-Verweise
// `[Text](ziel)` samt Markdown-Bildern `![Alt](ziel)` ohne Ziel streicht die
// Editor-Prüfung an wie den Wiki-Verweis, auch bei Bildern und Anhängen.
//
// Zwei Teile: Der erste stellt die Antwort des Hauptprozesses und prüft, was
// der Editor fragt und anstreicht. Der zweite fragt den echten Kanal
// `linter:resolveWikiTargets` über einem Bereichs-Index auf einem Temp-Ordner.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest';
import './api-stub.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import de from '../../../src/i18n/de.json';
import { baueIndizesAb } from '../index-abbau-helfer.js';

// Hauptprozess-Module über require, damit Index und Kanal-Gruppe dieselbe
// Modul-Instanz teilen (Muster verweis-ziel-tafel.test.js).
const require_ = createRequire(import.meta.url);
const backlinks = require_('../../../src/main/backlinks.js');
const { rootForActiveFile } = require_('../../../src/main/index/store.js');
const { registerIndexViewsIpc } = require_('../../../src/main/ipc/index-views.js');
const fsPromises = require_('node:fs/promises');

global.fetch = async () => ({ ok: true, json: async () => de });

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const lint = await import('../../../src/renderer/modules/editor/editor-lint.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const lebenszyklus =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');

let host;
let view;
let vorher;
let quelle;

beforeEach(async () => {
  await lebenszyklus.applyExtensionsState([], { persist: false });
  host = document.createElement('div');
  document.body.appendChild(host);
  vorher = window.api.resolveWikiTargets;
  quelle = '/raum/Start.md';
});

afterEach(() => {
  window.api.resolveWikiTargets = vorher;
  view.destroy();
  paneEditors.length = 0;
  host.remove();
  state.panes[0].tabs = [];
  state.panes[0].activeIndex = -1;
  state.areaPath = null;
});

// Ein Lint-Lauf über den Text; je Anstreichung [Textstelle, Regel].
async function marken(doc) {
  if (view) view.destroy();
  view = new EditorView({
    state: EditorState.create({ doc, extensions: [markdown(), lint.lintField] }),
    parent: host,
  });
  paneEditors[0] = view;
  state.panes[0].tabs = [{ path: quelle, viewMode: 'source' }];
  state.panes[0].activeIndex = 0;
  await lint.runLint(view);
  const gefunden = [];
  view.state.field(lint.lintField).between(0, view.state.doc.length, (from, to, wert) => {
    gefunden.push([view.state.doc.sliceString(from, to), wert.spec.attributes['data-lint-rule']]);
  });
  return gefunden;
}

// Text der Anzeige am Mauszeiger zur ersten Anstreichung.
function hinweis() {
  let dom = null;
  view.state.field(lint.lintField).between(0, view.state.doc.length, (from, to, wert) => {
    const a = wert.spec.attributes;
    dom = lint.buildLintTooltipDom(
      a['data-lint-rule'],
      view.state.doc.sliceString(from, to),
      a['data-lint-detail'],
    );
    return false;
  });
  return dom.textContent;
}

describe('Editor: Einbettung und Markdown-Verweis ohne Ziel', () => {
  let gefragt;

  beforeEach(() => {
    gefragt = [];
    // Der Hauptprozess kennt allein «Da» und «Da.md»; ein Anker besteht nie.
    window.api.resolveWikiTargets = async (_pfad, ziele, pfade = []) => {
      gefragt.push(...pfade);
      const datei = (p) => p.ziel.split('#')[0];
      const da = (p) => /^Da(\.md)?$/.test(datei(p));
      return {
        status: 'ready',
        existing: ziele.filter((z) => z === 'Da'),
        brokenAnchor: [],
        missingPath: pfade.filter((p) => !da(p)),
        brokenPathAnchor: pfade.filter((p) => da(p) && p.ziel.includes('#')),
      };
    };
  });

  it.each([
    ['Einbettung eines Dokuments', 'Siehe ![[Weg]] hier.\n', '![[Weg]]'],
    ['Einbettung mit Breite', 'Siehe ![[weg.png|300]] hier.\n', '![[weg.png|300]]'],
    ['Einbettung in einer Tabelle', '| a |\n|---|\n| ![[weg.png\\|30]] |\n', '![[weg.png\\|30]]'],
    ['Markdown-Verweis', 'Siehe [x](Weg.md) hier.\n', '[x](Weg.md)'],
    ['Markdown-Verweis mit Titel', 'Siehe [x](Weg.md "T") hier.\n', '[x](Weg.md "T")'],
    ['Klammern im Titel', '[x](Weg.md "T (b)") hier.\n', '[x](Weg.md "T (b)")'],
    ['Markdown-Bild mit Größe', '![x](weg.png =100x200)\n', '![x](weg.png =100x200)'],
    ['Markdown-Bild', 'Siehe ![x](weg.png) hier.\n', '![x](weg.png)'],
  ])('%s: wird einmal angestrichen', async (_n, doc, stelle) => {
    expect(await marken(doc)).toEqual([[stelle, 'brokenWikiLink']]);
  });

  it('Gegenprobe: derselbe Name als Wiki-Verweis wird angestrichen', async () => {
    expect(await marken('Siehe [[Weg]] hier.\n')).toEqual([['[[Weg]]', 'brokenWikiLink']]);
  });

  it('ein vorhandenes Ziel bleibt ohne Anstreichung', async () => {
    expect(await marken('![[Da]] [x](Da.md) ![x](Da.md) [[Da]]\n')).toEqual([]);
    expect(gefragt).toEqual([
      { ziel: 'Da.md', art: 'pfad' },
      { ziel: 'Da', art: 'einbettung' },
    ]);
  });

  it('ein fehlender Anker trägt die Regel für Anker', async () => {
    expect(await marken('![[Da#Weg]] [x](Da.md#weg)\n')).toEqual([
      ['![[Da#Weg]]', 'brokenWikiAnchor'],
      ['[x](Da.md#weg)', 'brokenWikiAnchor'],
    ]);
  });

  it.each([
    ['Internet-Adresse', '[x](https://example.org/weg.md) ![x](http://example.org/w.png)\n'],
    ['andere Schemata', '[x](mailto:a@example.org) [x](obsidian://open?file=Weg)\n'],
    ['reiner Anker', '[x](#weg) ![[#weg]]\n'],
    ['Code-Span und Code-Block', '`![[Weg]]` `[x](Weg.md)`\n\n```\n![[Weg]] ![x](w.png)\n```\n'],
    ['Kopf-Block', '---\nbild: "![x](weg.png)"\n---\nText\n'],
    ['Text mit Leerzeichen ist kein Verweis', 'Siehe [x](Mein Weg.md) hier.\n'],
    ['Einbettung aus einem verknüpften Bereich', '![[@zt:Weg]]\n'],
  ])('%s: wird weder gefragt noch angestrichen', async (_n, doc) => {
    const beurteilt = vi.fn();
    window.api.beurteileAreaLinks = beurteilt;
    const gefunden = (await marken(doc)).filter(([, regel]) => /^brokenWiki/.test(regel));
    delete window.api.beurteileAreaLinks;
    expect(gefunden).toEqual([]);
    expect(gefragt).toEqual([]);
    expect(beurteilt).not.toHaveBeenCalled();
  });

  it('Bild im Text eines Verweises: beide Ziele zählen je für sich', async () => {
    expect((await marken('[![x](weg.png)](Da.md)\n')).map((m) => m[0])).toEqual(['![x](weg.png)']);
    expect((await marken('[![x](Da.md)](Weg.md)\n')).map((m) => m[0])).toEqual([
      '[![x](Da.md)](Weg.md)',
    ]);
  });

  it('ohne die Erweiterung der Wiki-Verweise bleibt allein die Einbettung ungeprüft', async () => {
    await lebenszyklus.applyExtensionsState(['wiki-links'], { persist: false });
    expect(await marken('![[Weg]] [x](Weg.md)\n')).toEqual([['[x](Weg.md)', 'brokenWikiLink']]);
  });

  it('eine lange Zeile mit offenen Klammern bleibt schnell', async () => {
    // Treffer je Muster (Verweis, Bild, Einbettung): nur die erste Zeile trägt Verweise.
    const offen = [
      ['[[a](b) ', [4000, 0, 0]],
      ['![', [0, 0, 0]],
      ['[x](a "', [0, 0, 0]],
      ['[x](a(', [0, 0, 0]],
      ['[x](a   ', [0, 0, 0]],
    ];
    const alle = [lint.LINT_MD_LINK_RE, lint.LINT_MD_BILD_RE, lint.LINT_EMBED_RE];
    const start = performance.now();
    for (const [stück, treffer] of offen) {
      const zeile = stück.repeat(4000);
      expect(alle.map((muster) => [...zeile.matchAll(muster)].length)).toEqual(treffer);
    }
    expect(performance.now() - start).toBeLessThan(5000);
    await marken('');
  });

  it('solange der Index noch gebaut wird, unterbleibt die Regel', async () => {
    window.api.resolveWikiTargets = async () => ({ status: 'indexing' });
    expect(await marken('![[Weg]] [x](Weg.md)\n')).toEqual([]);
  });

  it.each([
    ['![[weg.png|300]]', "'weg.png'"],
    ['[Mein Text](<Mein Weg.md>)', "'Mein Weg.md'"],
    ['![Alt](weg.png)', "'weg.png'"],
  ])('der Hinweis zu %s nennt das Ziel', async (text, ziel) => {
    await marken(`${text}\n`);
    expect(hinweis()).toContain(ziel);
    expect(hinweis()).not.toContain('](');
  });
});

describe('Editor-Prüfung über den echten Kanal und Bereichs-Index', () => {
  let basis;
  let wurzel;
  let kanal;

  const schreibe = (rel, inhalt) => {
    const ziel = path.join(basis, rel);
    fs.mkdirSync(path.dirname(ziel), { recursive: true });
    fs.writeFileSync(ziel, inhalt);
  };

  beforeAll(async () => {
    basis = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-lint-ohne-ziel-'));
    wurzel = path.join(basis, 'bereich');
    schreibe('bereich/start/Start.md', '# Start\n');
    schreibe('bereich/start/Da.md', '# Über uns\n\nAbsatz ^blk1\n');
    schreibe('bereich/start/Leer Zeichen.md', '# Leer\n');
    schreibe('bereich/start/da.png', 'png');
    schreibe('bereich/start/da(1).png', 'png');
    schreibe('bereich/start/da.pdf', 'pdf');
    schreibe('bereich/nachbar/Fern.md', '# Fern\n');
    schreibe('bereich/nachbar/fern.png', 'png');
    schreibe('bereich/.verborgen/Still.md', '# Still\n');
    schreibe('bereich/.verborgen/still.png', 'png');
    schreibe('draussen.md', '# Draußen\n');

    const kanaele = new Map();
    registerIndexViewsIpc((name, fn) => kanaele.set(name, fn), {
      senderWindow: () => null,
      areaOfWindow: () => null,
      areaRootForEvent: (event) => event.bereich,
      getStore: () => null,
      backlinks,
    });
    kanal = kanaele.get('linter:resolveWikiTargets');
    const frage = { filePath: path.join(wurzel, 'start', 'Start.md'), basenames: [], pfade: [] };
    for (const bereich of [wurzel, null]) {
      const event = { sender: { id: 1 }, bereich };
      for (let i = 0; i < 500 && (await kanal(event, frage)).status !== 'ready'; i++) {
        await new Promise((r) => setTimeout(r, 10));
      }
    }
  });

  afterAll(async () => {
    const wurzeln = [wurzel, rootForActiveFile(path.join(wurzel, 'start', 'Start.md'))];
    // Alle Halter-Kennungen freigeben und das Schreiben des Abbaus abwarten,
    // bevor der Wegwerf-Ordner weg ist (index-abbau-helfer.js).
    await baueIndizesAb(wurzeln);
    try {
      fs.rmSync(basis, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  });

  // Das Fenster hat den Bereich geöffnet (`bereich`) oder keinen (null).
  function fenster(bereich) {
    quelle = path.join(wurzel, 'start', 'Start.md');
    state.areaPath = bereich;
    window.api.resolveWikiTargets = (filePath, basenames, pfade) =>
      kanal({ sender: { id: 1 }, bereich }, { filePath, basenames, pfade });
  }

  it.each([
    ['Dokument', '![[Da]] [x](Da.md) [x](./Da.md)'],
    ['Bild', '![[da.png]] ![x](da.png)'],
    ['Anhang', '![[da.pdf]] ![x](da.pdf) [x](da.pdf)'],
    ['%20-Kodierung und spitze Klammern', '[x](Leer%20Zeichen.md) [x](<Leer Zeichen.md>)'],
    ['runde Klammern im Namen', '![x](da(1).png)'],
    ['über den Ordner hinweg im Bereich', '[x](../nachbar/Fern.md) ![x](../nachbar/fern.png)'],
    ['Einbettung findet den Namen im Nachbar-Ordner', '![[Fern]] ![[fern.png]]'],
    ['Ordner', '[x](../nachbar) [x](../nachbar/)'],
    ['vom Index nicht geführt', '[x](../.verborgen/Still.md) ![x](../.verborgen/still.png)'],
    ['Überschrift', '![[Da#Über uns]] [x](Da.md#über-uns) [x](Da.md#%C3%BCber-uns)'],
    ['Block-Anker', '![[Da#^blk1]] [x](Da.md#^blk1) [x](Da.md#%5Eblk1)'],
    ['Seiten-Angabe an einem Anhang', '![[da.pdf#page=2]] [x](da.pdf#page=2)'],
    ['Anker an einer Datei außerhalb des Index', '[x](../.verborgen/Still.md#weg)'],
  ])('vorhanden, %s: keine Anstreichung', async (_n, doc) => {
    fenster(wurzel);
    expect(await marken(`${doc}\n`)).toEqual([]);
  });

  it.each([
    ['Dokument', ['![[Weg]]', '[x](Weg.md)', '[x](<Mein Weg.md>)', '[x](Mein%20Weg.md)']],
    ['Bild', ['![[weg.png]]', '![x](weg.png)', '![[../start/weg.png]]']],
    ['Anhang', ['![[weg.pdf]]', '![x](weg.pdf)', '[x](weg.pdf)']],
    ['Markdown sucht nicht im Nachbar-Ordner', ['[x](Fern.md)', '![x](fern.png)']],
    ['Unterseite', ['![[/Weg]]']],
  ])('fehlend, %s: je eine Anstreichung', async (_n, stellen) => {
    fenster(wurzel);
    expect(await marken(`${stellen.join(' ')}\n`)).toEqual(
      stellen.map((s) => [s, 'brokenWikiLink']),
    );
  });

  it('fehlender Anker: eigene Regel, je eine Anstreichung', async () => {
    fenster(wurzel);
    const stellen = ['![[Da#Weg]]', '![[Da#^weg]]', '[x](Da.md#weg)', '[x](Da.md#^weg)'];
    expect(await marken(`${stellen.join(' ')}\n`)).toEqual(
      stellen.map((s) => [s, 'brokenWikiAnchor']),
    );
  });

  it('absoluter Pfad: geprüft wie ein relativer', async () => {
    fenster(wurzel);
    const da = path.join(wurzel, 'start', 'Da.md');
    const weg = path.join(wurzel, 'start', 'Weg.md');
    expect(await marken(`[x](<${da}>) [x](<${weg}>)\n`)).toEqual([
      [`[x](<${weg}>)`, 'brokenWikiLink'],
    ]);
  });

  it('außerhalb des Bereichs: eine Anstreichung der Außen-Regel, kein Zugriff', async () => {
    fenster(wurzel);
    const zugriff = vi.spyOn(fsPromises, 'access');
    const stellen = ['[x](../../draussen.md)', '[x](../../weg.md)', '![x](../../weg.png)'];
    expect(await marken(`${stellen.join(' ')}\n`)).toEqual(
      stellen.map((s) => [s, 'outsideAreaLink']),
    );
    expect(zugriff).not.toHaveBeenCalled();
    zugriff.mockRestore();
  });

  it('ohne Bereich gilt der Ordner des Dokuments: fehlend ja, außerhalb kein Urteil', async () => {
    fenster(null);
    const gefunden = await marken('[x](Weg.md) ![[weg.png]] [x](Da.md) [x](../nachbar/Weg.md)\n');
    expect(gefunden).toEqual([
      ['[x](Weg.md)', 'brokenWikiLink'],
      ['![[weg.png]]', 'brokenWikiLink'],
    ]);
  });

  describe('Kanal: Angaben aus dem Anzeige-Prozess', () => {
    const frage = (pfade) =>
      kanal(
        { sender: { id: 1 }, bereich: wurzel },
        { filePath: path.join(wurzel, 'start', 'Start.md'), basenames: ['Da'], pfade },
      );

    it('ohne die Pfad-Angabe bleibt die Antwort die bisherige', async () => {
      view = new EditorView({ parent: host });
      const antwort = await frage(undefined);
      expect(antwort.existing).toEqual(['Da']);
      expect(antwort.missingPath).toEqual([]);
      expect(antwort.brokenPathAnchor).toEqual([]);
    });

    it('fragt für kein Ziel außerhalb des Bereichs die Platte', async () => {
      view = new EditorView({ parent: host });
      const zugriff = vi.spyOn(fsPromises, 'access');
      const ziele = ['../../draussen.md', '..%2F..%2Fweg.md', '//rechner/freigabe/x.md'];
      ziele.push(path.join(basis, 'weg.md'), '\\\\rechner\\freigabe\\x.md');
      const pfade = ziele.flatMap((ziel) => ['pfad', 'einbettung'].map((art) => ({ ziel, art })));
      await frage(pfade);
      const draussen = zugriff.mock.calls
        .map(([p]) => path.resolve(p))
        .filter((p) => !p.startsWith(wurzel + path.sep));
      zugriff.mockRestore();
      expect(draussen).toEqual([]);
    });

    it('weist fehlgeformte und überlange Angaben ab', async () => {
      view = new EditorView({ parent: host });
      const gut = { ziel: 'weg.md', art: 'pfad' };
      const zugriff = vi.spyOn(fsPromises, 'access');
      const antwort = await frage([
        null,
        'weg.md',
        { ziel: 7, art: 'pfad' },
        { ziel: '', art: 'pfad' },
        { ziel: 'weg.md', art: 'sonst' },
        { ziel: `${'a'.repeat(5000)}.md`, art: 'pfad' },
        gut,
      ]);
      expect(antwort.missingPath).toEqual([gut]);
      expect(zugriff).toHaveBeenCalledTimes(1);
      zugriff.mockRestore();
      expect((await frage('weg.md')).missingPath).toEqual([]);
    });

    it('begrenzt die Zahl der Ziele', async () => {
      view = new EditorView({ parent: host });
      // Alles bis auf zwei Ziele liegt außerhalb des Bereichs und fragt die Platte
      // nicht: 2000 Zugriffe nacheinander rissen unter Last die Zeitgrenze.
      const viele = Array.from({ length: 2500 }, (_, i) => ({
        ziel: `../../../weg/w${i}.md`,
        art: 'pfad',
      }));
      viele[1999] = { ziel: 'letztes-gepruefte.md', art: 'pfad' };
      viele[2000] = { ziel: 'erstes-ueber-der-grenze.md', art: 'pfad' };
      expect((await frage(viele)).missingPath).toEqual([viele[1999]]);
    });
  });
});
