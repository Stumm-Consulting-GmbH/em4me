// @vitest-environment jsdom
// 4T-000193: Unit-Tests Renderer-Module — Fold-Struktur (folding.js),
// Outgoing-/Snippet-Logik (panels/panel-outgoing.js), Outline-Titel
// (panels/panel-outline.js), Navigation/State (views/),
// Bookmark-Tree-Helfer (bookmarks/bookmarks-tree.js), Such-Regex (search.js)
// und Shortcut-Label-Splitting (autocomplete-help.js).
import { describe, it, expect } from 'vitest';
import './api-stub.js';
import { zustandMitVollemBaum } from './syntax-baum-helfer.js';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { Table as LezerTable } from '@lezer/markdown';

const folding = await import('../../../src/renderer/modules/editor/folding.js');
// 4T-002434 (Epic 3E-000375): Spur der Listenpunkte in der Zeile.
const zeile = await import('../../../src/renderer/modules/editor/list-fold-track-zeile.js');
const panelOutgoing = await import('../../../src/renderer/modules/panels/panel-outgoing.js');
const panelOutline = await import('../../../src/renderer/modules/panels/panel-outline.js');
// 4T-000989 (Epic 3E-000196): views.js ist in den Feature-Ordner views/ geteilt;
// die geprüften Funktionen liegen jetzt in drei Modulen des Ordners.
const anchorNav = await import('../../../src/renderer/modules/views/anchor-navigation.js');
const scrollSync = await import('../../../src/renderer/modules/views/scroll-sync.js');
const views = await import('../../../src/renderer/modules/views/views.js');
const bookmarks = await import('../../../src/renderer/modules/bookmarks/bookmarks-tree.js');
const search = await import('../../../src/renderer/modules/search/search.js');
const ach = await import('../../../src/renderer/modules/editor/autocomplete-help.js');
const appState = await import('../../../src/renderer/modules/app/app-state.js');
// 4T-002334 (Epic 3E-000264): Register der Sitzungs-Einträge von System-Seiten.
const sitzungsMaske = await import('../../../src/renderer/modules/app/sitzungs-maske.js');

function mdState(doc) {
  const state = EditorState.create({ doc, extensions: [markdown({ extensions: [LezerTable] })] });
  // Der Zerleger arbeitet mit Zeit-Budgets; die Hilfe zerlegt zu Ende und
  // liefert einen Zustand mit dem vollständigen Baum (syntax-baum-helfer.js).
  return zustandMitVollemBaum(state);
}

describe('Fold-Struktur (folding.js)', () => {
  it('Heading-Regionen enden vor dem naechsten Heading gleicher/oberer Ebene (R1-07)', () => {
    const state = mdState('# A\nx\n## B\ny\n## C\nz\n# D\nw\n');
    const s = folding.computeFoldStructure(state);
    const [a, b, c, d] = s.headings;
    expect(a.fromLine).toBe(1);
    expect(a.toLine).toBe(6); // bis vor '# D'
    expect(b.toLine).toBe(4); // bis vor '## C'
    expect(c.toLine).toBe(6);
    expect(d.toLine).toBe(state.doc.lines);
    expect(s.maxHeadingLevel).toBe(2);
  });

  it('Block-Tiefen per Containment-Stack (verschachtelte Listen, R1-07)', () => {
    const state = mdState('- a\n  - b\n    - c\n- d\n');
    const s = folding.computeFoldStructure(state);
    const depths = s.blocks.map((b) => b.track).sort((x, y) => x - y);
    expect(depths.length).toBeGreaterThan(1);
    expect(Math.min(...depths)).toBe(s.maxHeadingLevel + 1);
  });

  it('findTrackRegionAtLine: binaere Suche trifft Start, Innen und Aussen (R1-08)', () => {
    const list = [
      { fromLine: 2, toLine: 4 },
      { fromLine: 7, toLine: 9 },
    ];
    expect(folding.findTrackRegionAtLine(list, 1)).toBeNull();
    expect(folding.findTrackRegionAtLine(list, 2).fromLine).toBe(2);
    expect(folding.findTrackRegionAtLine(list, 3).fromLine).toBe(2);
    expect(folding.findTrackRegionAtLine(list, 6).fromLine).toBe(2); // toLine 4 < 6 -> Aufrufer prueft Abdeckung
    expect(folding.findTrackRegionAtLine(list, 8).fromLine).toBe(7);
  });

  it('Korrektheit auf breiter Struktur; Laufzeit-Wache (Perf-Messung liegt in der E2E-Perf-Suite)', () => {
    // Ohne EditorView parst der Lezer-Kontext nur einen begrenzten
    // Praefix des Dokuments — der Test prueft die Algorithmus-KORREKTHEIT
    // auf allen tatsaechlich geparsten Headings plus eine grobe
    // Laufzeit-Wache; die echte O(n)-Charakteristik auf 5.200 Zeilen
    // misst die E2E-Perf-Suite (test/e2e/perf, P-01/P-04) mit echter View.
    const doc = Array.from({ length: 4000 }, (_, i) => `## H${i}\ntext\n`).join('');
    const state = mdState(doc);
    const t0 = performance.now();
    const s = folding.computeFoldStructure(state);
    const ms = performance.now() - t0;
    expect(s.headings.length).toBeGreaterThan(100);
    // Jede Region endet direkt vor dem naechsten Level-2-Heading.
    for (let i = 0; i < s.headings.length - 1; i++) {
      expect(s.headings[i].toLine).toBe(s.headings[i + 1].fromLine - 1);
    }
    expect(ms).toBeLessThan(1000);
  });

  // 4T-002434 (Epic 3E-000375): Lage der Listenpunkte für die Spur in der
  // Struktur der Liste — Knotenart, Listenart, Marker-Stelle und Einrück-Spalte.
  describe('Listenpunkte tragen Lage und Art (4T-002434)', () => {
    const listItem = (s, line) =>
      s.blocks.find((b) => b.nodeType === 'ListItem' && b.fromLine === line);

    it('Aufzählung und nummerierte Liste: Einrück-Spalte je Ebene, Listenart (AK2, AK3)', () => {
      const s = folding.computeFoldStructure(
        mdState('- a\n  - b\n    - c\n      - d\n\n1. e\n   1. f\n   2. g\n'),
      );
      expect(listItem(s, 1)).toMatchObject({
        listType: 'bullet',
        markerOffset: 0,
        indentColumn: 0,
      });
      expect(listItem(s, 2)).toMatchObject({
        listType: 'bullet',
        markerOffset: 2,
        indentColumn: 2,
      });
      expect(listItem(s, 3)).toMatchObject({ markerOffset: 4, indentColumn: 4 });
      expect(listItem(s, 6)).toMatchObject({
        listType: 'ordered',
        markerOffset: 0,
        indentColumn: 0,
      });
      // Einzeilige Punkte bleiben wie bisher ohne Region.
      expect(listItem(s, 4)).toBeUndefined();
    });

    it('Zitat-Präfix zählt mit, Tabulator springt auf die Tab-Marke (AK4)', () => {
      const zitat = folding.computeFoldStructure(mdState('> - a\n>   - b\n>     - c\n'));
      expect(listItem(zitat, 1)).toMatchObject({ markerOffset: 2, indentColumn: 2 });
      expect(listItem(zitat, 2)).toMatchObject({ markerOffset: 4, indentColumn: 4 });
      const tab = folding.computeFoldStructure(mdState('- a\n\t- b\n\t\t- c\n'));
      expect(listItem(tab, 2)).toMatchObject({ markerOffset: 1, indentColumn: 4 });
    });

    it('Überschriften und übrige Blöcke bleiben unverändert; der Rand ohne Listen (AK3)', () => {
      const s = folding.computeFoldStructure(
        mdState('# A\n\n- a\n  - b\n\n> zitat\n> zwei\n\n```js\nx\n```\n'),
      );
      expect(s.headings[0]).toEqual({
        kind: 'heading',
        level: 1,
        fromLine: 1,
        toLine: 12,
        track: 1,
      });
      const zitat = s.blocks.find((b) => b.fromLine === 6);
      expect(zitat.nodeType).toBeUndefined();
      expect(zitat.listType).toBeUndefined();
      // links außen: bisheriger Stand, Listenpunkt auf Spur 2, Zitat auf Spur 2.
      expect(s.layouts.aussen.regionsByTrack).toBe(s.regionsByTrack);
      expect(s.layouts.aussen.totalTracks).toBe(s.totalTracks);
      expect(listItem(s, 3).track).toBe(2);
      // in der Struktur: keine Listenpunkte im Rand, Breite nur aus dem Rest.
      const imRand = [...s.layouts.struktur.regionsByTrack.values()].flat();
      expect(imRand.some((r) => r.nodeType === 'ListItem')).toBe(false);
      expect(imRand).toContain(zitat);
      expect(s.layouts.struktur.totalTracks).toBe(2);
    });

    it('Code-Block im Listenpunkt rückt im Rand ohne Listen auf die erste Block-Spur', () => {
      const s = folding.computeFoldStructure(mdState('- a\n\n  ```js\n  x\n  ```\n'));
      const code = s.blocks.find((b) => b.nodeType !== 'ListItem');
      expect(code.track).toBe(2);
      expect(code.trackWithoutLists).toBe(1);
      expect(s.layouts.struktur.totalTracks).toBe(1);
    });
  });
});

// 4T-002434 (Epic 3E-000375): Stelle der Fortsetzungs-Linie in einer Zeile.
describe('Spur in der Zeile: guidePosition (list-fold-track-zeile.js)', () => {
  it('Leerzeichen und Zitat-Präfix bis zur Spalte; Text davor bekommt keine Linie', () => {
    expect(zeile.guidePosition('    - c', 2, 4)).toEqual({ offset: 2, filler: '' });
    expect(zeile.guidePosition('>   - b', 2, 4)).toEqual({ offset: 2, filler: '' });
    expect(zeile.guidePosition('Fortsetzung', 2, 4)).toBeNull();
  });

  it('kein Element mitten in einer Tabulator-Einrückung, wohl aber am Zeilenanfang', () => {
    expect(zeile.guidePosition('\t\t- c', 4, 4)).toBeNull();
    expect(zeile.guidePosition('\t\t- c', 0, 4)).toEqual({ offset: 0, filler: '' });
  });

  it('kurze Zeile wird mit dem Präfix der Start-Zeile aufgefüllt', () => {
    expect(zeile.guidePosition('', 2, 4, '> ')).toEqual({ offset: 0, filler: '> ' });
    expect(zeile.guidePosition('', 3, 4, '  ')).toEqual({ offset: 0, filler: '   ' });
  });
});

describe('Outgoing-Links und Snippets (panels/panel-outgoing.js)', () => {
  it('extractOutgoingLinks erkennt Wiki, Embed und interne Markdown-Links', () => {
    const links = panelOutgoing.extractOutgoingLinks(
      '[[Ziel]] und ![[bild.png]] und [Text](notiz.md#kap)\n',
    );
    expect(links.map((l) => l.type)).toEqual(['wikiLink', 'embed', 'markdownLink']);
    expect(links[2].anchor).toBe('kap');
  });

  // R3-14 (4T-000183): Fence-Marker-Typ wird gemerkt.
  it('Fence-Erkennung schliesst nur mit passendem Marker (R3-14)', () => {
    const text = '~~~\n```\n[[ImFence]]\n~~~\n[[Draussen]]\n';
    const links = panelOutgoing.extractOutgoingLinks(text);
    expect(links.map((l) => l.target)).toEqual(['Draussen']);
  });

  it('Inline-Code maskiert Wiki-Links', () => {
    const links = panelOutgoing.extractOutgoingLinks('`[[nicht]]` aber [[doch]]\n');
    expect(links.map((l) => l.target)).toEqual(['doch']);
  });

  // 4T-001749 (Epic 3E-000289): Verweis-Karten einer Canvas-Fläche. Das Panel
  // scannt den Text selbst und liest nicht den Index — dieselben Fälle wie am
  // Parser, weil beide dasselbe behaupten.
  describe('Verweis-Karten einer Fläche (4T-001749)', () => {
    const flaeche = (...zeilen) =>
      ['# Titel', '', '```perspective-canvas', ...zeilen, '```', ''].join('\n');

    it('AK6: ein Karten-Verweis erscheint mit Ziel, Anker und Beschriftung', () => {
      const links = panelOutgoing.extractOutgoingLinks(
        flaeche('!karte k1 x=0 y=0 b=260 h=120 doc="Import#Zielbild"', 'Mein Überblick'),
      );
      expect(links).toHaveLength(1);
      expect(links[0]).toMatchObject({
        type: 'canvasCard',
        target: 'Import',
        anchor: 'Zielbild',
        line: 4,
        snippet: 'Mein Überblick',
      });
    });

    it('AK6: ohne eigenen Text tritt die Marker-Zeile an die Stelle der Beschriftung', () => {
      const links = panelOutgoing.extractOutgoingLinks(flaeche('!karte k1 doc="Import"'));
      expect(links[0].snippet).toBe('!karte k1 doc="Import"');
    });

    it('AK3 (Rot-Probe): der eigene Text einer Karte zaehlt weiterhin nicht', () => {
      const links = panelOutgoing.extractOutgoingLinks(
        flaeche('!karte k1 doc="Import"', 'Siehe [[NichtGezaehlt]] dazu'),
      );
      expect(links.map((l) => l.target)).toEqual(['Import']);
    });

    it('AK7 (Rot-Probe): bild= und eine Fence anderer Art bleiben draussen', () => {
      expect(panelOutgoing.extractOutgoingLinks(flaeche('!karte k1 bild="Skizze.png"'))).toEqual(
        [],
      );
      const fremd = ['```js', '!karte k1 doc="Fremd"', '```', ''].join('\n');
      expect(panelOutgoing.extractOutgoingLinks(fremd)).toEqual([]);
    });

    it('nimmt mehrere Karten und laesst den Text ausserhalb der Flaeche unberuehrt', () => {
      const text = [
        '```perspective-canvas',
        '!karte k1 doc="Eins"',
        '!karte k2 doc="Zwei"',
        '```',
        '',
        '[[Draussen]]',
        '',
      ].join('\n');
      const links = panelOutgoing.extractOutgoingLinks(text);
      expect(links.map((l) => [l.type, l.target])).toEqual([
        ['canvasCard', 'Eins'],
        ['canvasCard', 'Zwei'],
        ['wikiLink', 'Draussen'],
      ]);
    });
  });

  // 4T-002013 (Epic 3E-000332): Verweise in Text-Zellen einer Datentabelle. Das
  // Panel scannt den Text selbst; es muss dieselben Stellen finden wie der
  // Bereichs-Index (datentabelle-zell-scan.test.js), sonst nennte das Ziel die
  // Tabelle unter seinen Rückverweisen und die Tabelle das Ziel hier nicht.
  describe('Verweise in Text-Zellen der Datentabelle (4T-002013)', () => {
    const tabelle = (...zeilen) =>
      ['# Titel', '', '```perspective-datatable', ...zeilen, '```', ''].join('\n');

    it('AK1: Wiki-Verweis mit Alias, Einbettung und Markdown-Link aus Text-Zellen', () => {
      const links = panelOutgoing.extractOutgoingLinks(
        tabelle(
          'columns: Name:text, Betrag:number, Notiz:text',
          '| [[Ziel#Kap\\|Alias]] | 3 | ![[Bild.png]] [Text](Doc.md) |',
        ),
      );
      expect(links.map((l) => [l.type, l.target, l.anchor, l.line])).toEqual([
        ['wikiLink', 'Ziel', 'Kap', 5],
        ['embed', 'Bild.png', '', 5],
        ['markdownLink', 'Doc.md', '', 5],
      ]);
    });

    it('AK4: Zahl- und berechnete Spalten, Kopfzeilen und Inline-Code bleiben draussen', () => {
      const links = panelOutgoing.extractOutgoingLinks(
        tabelle(
          'columns: Name "[[Kopf]]":text, Betrag:number, G:number = Betrag * 2, Notiz:text',
          '| `[[Code]]` | [[Zahl]] | [[Notiz]] | [[Zuviel]] |',
        ),
      );
      expect(links.map((l) => l.target)).toEqual(['Notiz']);
    });

    it('AK4: ein Verweis überspannt keine Zellgrenze; eine fremde Fence bleibt draussen', () => {
      expect(
        panelOutgoing.extractOutgoingLinks(tabelle('columns: A:text, B:text', '| [[A | B]] |')),
      ).toEqual([]);
      const fremd = ['```perspective-table', 'columns: A:text', '| [[Fremd]] |', '```', ''].join(
        '\n',
      );
      expect(panelOutgoing.extractOutgoingLinks(fremd)).toEqual([]);
    });
  });

  // R3-12 (4T-000183): Fenster um den Treffer-Index.
  it('snippetAroundIndex zentriert lange Zeilen um den Treffer (R3-12)', () => {
    const prefix = 'x'.repeat(150);
    const line = `${prefix} [[ZielMitte]] ${'y'.repeat(150)}`;
    const snip = panelOutgoing.snippetAroundIndex(line, line.indexOf('[[ZielMitte]]'));
    expect(snip).toContain('[[ZielMitte]]');
    expect(snip.length).toBeLessThanOrEqual(84);
    expect(snip.startsWith('…')).toBe(true);
  });

  it('extractHeadingText bereinigt ATX-Marker und trailing Hashes', () => {
    const doc = {
      lines: 2,
      line: (n) => ({ text: n === 1 ? '##  Mein Titel  ##' : 'Setext-Text' }),
    };
    expect(panelOutline.extractHeadingText(doc, 1)).toBe('Mein Titel');
    expect(panelOutline.extractHeadingText(doc, 2)).toBe('Setext-Text');
    expect(panelOutline.extractHeadingText(doc, 5)).toBe('');
  });

  // 4T-002503 (Epic 3E-000403, Befund B4 des Reviews): Im Kopf-Block gilt im
  // Bedienfeld dieselbe Regel wie im Bereichs-Index — Zeichenketten-Werte der
  // obersten Ebene und Listen-Einträge darunter, keine Kommentare, keine
  // verschachtelten Werte; die Zeilen-Nummer ist die Wert-Zeile.
  describe('Verweise im Kopf-Block (4T-002503)', () => {
    // Schutz gegen eine falsche Umsetzung: Ohne die Kopf-Block-Regel bleibt der
    // Fall grün, weil der frühere Zeilen-Scan dieselben Einträge fand. Er fängt
    // eine Umsetzung, die Kopf-Block-Verweise verliert, falsch nummeriert oder
    // hinter die Körper-Verweise sortiert.
    it('erscheinen mit Ziel, Anker und Wert-Zeile, vor den Körper-Verweisen', () => {
      const links = panelOutgoing.extractOutgoingLinks(
        [
          '---',
          'projekt: "[[Vorhaben A]]"',
          'bezug:',
          '  - "[[Ziel B#Kapitel|Anzeige]]"',
          '---',
          'Siehe [[Körper]].',
          '',
        ].join('\n'),
      );
      expect(links.map((l) => [l.type, l.target, l.anchor, l.line])).toEqual([
        ['wikiLink', 'Vorhaben A', '', 2],
        ['wikiLink', 'Ziel B', 'Kapitel', 4],
        ['wikiLink', 'Körper', '', 6],
      ]);
      expect(links[0].snippet).toBe('projekt: "[[Vorhaben A]]"');
    });

    it('Kommentare, auskommentierte und verschachtelte Einträge erscheinen nicht', () => {
      const links = panelOutgoing.extractOutgoingLinks(
        [
          '---',
          '# [[Kommentar]]',
          'bezug: # vorher [[NachSchlüssel]]',
          '  # - "[[Auskommentiert]]"',
          '  - ziel: "[[Verschachtelt]]"',
          '  - "[[Echt]]"',
          'gruppe:',
          '  kind: "[[AuchVerschachtelt]]"',
          'link: "[Text](notiz.md)"',
          '---',
          '',
        ].join('\n'),
      );
      expect(links.map((l) => [l.target, l.line])).toEqual([['Echt', 6]]);
    });

    it('ungültiger Kopf-Block: keine Kopf-Block-Verweise, der Körper zählt', () => {
      const links = panelOutgoing.extractOutgoingLinks(
        ['---', 'projekt: "[[Kaputt]]', 'x: : :', '---', '[[Körper]]', ''].join('\n'),
      );
      expect(links.map((l) => l.target)).toEqual(['Körper']);
    });

    it('Trennlinie ohne Schluss-Zeile ist kein Kopf-Block: ihre Zeilen sind Körper', () => {
      const links = panelOutgoing.extractOutgoingLinks(
        ['---', '# [[ImKörper]]', 'Text.', ''].join('\n'),
      );
      expect(links.map((l) => [l.target, l.line])).toEqual([['ImKörper', 2]]);
    });

    // 4T-002503 (Befund C1 des Reviews): Flow-Liste über mehrere Zeilen und
    // Block-Skalar als Listen-Eintrag erscheinen mit ihrer Wert-Zeile, wie im
    // Bereichs-Index.
    it('Flow-Liste über mehrere Zeilen und Block-Skalar als Listen-Eintrag', () => {
      const links = panelOutgoing.extractOutgoingLinks(
        [
          '---',
          'bezug: [',
          '  "[[Eins]]", # [[Kommentar]]',
          ']',
          'notizen:',
          '  - |',
          '    Siehe [[Zwei]].',
          '---',
          '',
        ].join('\n'),
      );
      expect(links.map((l) => [l.target, l.line])).toEqual([
        ['Eins', 3],
        ['Zwei', 7],
      ]);
    });
  });
});

describe('Navigation und Persistenz-Logik (views/)', () => {
  // R3-06 (4T-000186): Anker-Normalisierung.
  // 4T-003267: Überschriften als Kandidaten, erst wörtlich, dann der Slug.
  it('normalizedAnchorId gibt Kandidaten für Headings und strippt ^ bei Block-IDs', () => {
    expect(anchorNav.normalizedAnchorId('Mein Abschnitt')).toEqual([
      { ueberschrift: 'Mein Abschnitt' },
      'mein-abschnitt',
    ]);
    expect(anchorNav.normalizedAnchorId('^block-42')).toBe('block-42');
    expect(anchorNav.normalizedAnchorId('  ')).toBe('');
  });

  // R4-14 (4T-000180): gecachte Zeilen-Liste + binaere Suche.
  it('findRenderElementForLine trifft das letzte Element mit Zeile <= Ziel (R4-14)', () => {
    const host = document.createElement('div');
    // In den Body haengen — der R4-14-Cache ueberspringt disconnected
    // Knoten bewusst (Mermaid-Ersatz-Semantik).
    document.body.appendChild(host);
    host.innerHTML =
      '<p data-source-line="1">a</p><ul data-source-line="4"><li data-source-line="4">b</li><li data-source-line="6">c</li></ul><p data-source-line="9">d</p>';
    expect(scrollSync.findRenderElementForLine(host, 1).dataset.sourceLine).toBe('1');
    expect(scrollSync.findRenderElementForLine(host, 5).dataset.sourceLine).toBe('4');
    expect(scrollSync.findRenderElementForLine(host, 6).dataset.sourceLine).toBe('6');
    expect(scrollSync.findRenderElementForLine(host, 99).dataset.sourceLine).toBe('9');
    // Cache aktiv: zweiter Aufruf nutzt dieselben Eintraege.
    const again = scrollSync.getSourceLineEntries(host);
    expect(again).toBe(scrollSync.getSourceLineEntries(host));
  });

  // R3-13-nahe Snapshot-Logik: Unbenannt-Tabs fallen raus, activeIndex mappt.
  it('buildPanesSnapshot filtert pfadlose Tabs und mappt den aktiven Index (R3-13)', () => {
    const tab = (path) => ({
      path,
      viewMode: 'rendered',
      wrapLines: false,
      showLineNumbers: false,
      showFoldGutter: false,
      scrollSyncEnabled: false,
    });
    appState.state.panes = [{ tabs: [tab(null), tab('C:/a.md'), tab('C:/b.md')], activeIndex: 2 }];
    const snap = views.buildPanesSnapshot();
    expect(snap[0].paths).toEqual(['C:/a.md', 'C:/b.md']);
    expect(snap[0].activeIndex).toBe(1);
  });

  // 4T-002334 (Epic 3E-000264, T1): Eine System-Seite mit Sitzungs-Eintrag geht
  // als systemTabs der Spalte in den Schnappschuss; ohne Eintrag fehlt das Feld.
  it('buildPanesSnapshot trägt systemTabs nur bei angemeldeter Seite mit Eintrag (4T-002334)', () => {
    const tab = (path) => ({ path, viewMode: 'rendered', scrollSyncEnabled: false });
    const seite = { path: null, viewMode: 'rendered', systemPage: 'test-snapshot-seite' };
    let gegenstand = null;
    appState.state.panes = [{ tabs: [tab('C:/a.md'), seite, tab('C:/b.md')], activeIndex: 1 }];
    // Nicht angemeldet: das Schema bleibt das bisherige.
    expect('systemTabs' in views.buildPanesSnapshot()[0]).toBe(false);
    sitzungsMaske.registriereSystemSeite('test-snapshot-seite', {
      eintrag: () => gegenstand,
      oeffne: async () => {},
    });
    // Angemeldet, aber ohne Eintrag (etwa eine Neuanlage): kein Feld.
    expect('systemTabs' in views.buildPanesSnapshot()[0]).toBe(false);
    gegenstand = { tabelle: 'C:/Library.md', kennung: 'r-00003', maske: null };
    const snap = views.buildPanesSnapshot();
    expect(snap[0].paths).toEqual(['C:/a.md', 'C:/b.md']);
    // Die aktive Seite wird wie bisher auf den ersten Datei-Reiter abgebildet.
    expect(snap[0].activeIndex).toBe(0);
    expect(snap[0].systemTabs).toEqual([
      {
        page: 'test-snapshot-seite',
        position: 1,
        aktiv: true,
        tabelle: 'C:/Library.md',
        kennung: 'r-00003',
        maske: null,
      },
    ]);
  });
});

describe('Bookmark-Tree-Helfer (bookmarks/bookmarks-tree.js)', () => {
  const tree = [
    {
      type: 'folder',
      id: 'f1',
      name: 'Ordner',
      children: [
        { type: 'file', id: 'a', filePath: 'C:/a.md' },
        { type: 'folder', id: 'f2', children: [{ type: 'file', id: 'b', filePath: 'C:/b.md' }] },
      ],
    },
    { type: 'file', id: 'c', filePath: 'C:/c.md' },
  ];

  it('findNodeById und findNodeLocation finden verschachtelte Knoten', () => {
    expect(bookmarks.findNodeById(tree, 'b').filePath).toBe('C:/b.md');
    const loc = bookmarks.findNodeLocation(tree, 'b');
    expect(loc.parent.id).toBe('f2');
    expect(loc.index).toBe(0);
  });

  it('collectSubtreeIds liefert den ganzen Teilbaum', () => {
    expect([...bookmarks.collectSubtreeIds(tree[0])].sort()).toEqual(['a', 'b', 'f1', 'f2']);
  });

  it('insertAtEndOfGroup haelt Folder vor Files', () => {
    const container = [
      { type: 'folder', id: 'x' },
      { type: 'file', id: 'y' },
    ];
    bookmarks.insertAtEndOfGroup(container, { type: 'folder', id: 'neu' });
    expect(container.map((n) => n.id)).toEqual(['x', 'neu', 'y']);
  });

  it('countFolderContents zaehlt rekursiv', () => {
    expect(bookmarks.countFolderContents(tree[0])).toEqual({ files: 2, folders: 1 });
  });
});

describe('Such-Regex und Shortcut-Labels', () => {
  it('escapeRegex neutralisiert Sonderzeichen', () => {
    expect(search.escapeRegex('a.b*c')).toBe('a\\.b\\*c');
  });

  it('buildRegex: Text-Modus escaped, Regex-Modus nicht, Case-Flag wirkt', () => {
    expect(search.buildRegex('a.b', false, false).source).toBe('a\\.b');
    expect(search.buildRegex('a.b', true, false).source).toBe('a.b');
    expect(search.buildRegex('x', false, true).flags).not.toContain('i');
    expect(search.buildRegex('x', false, false).flags).toContain('i');
  });

  it('splitShortcutKeys zerlegt an + und behaelt Einzeltasten', () => {
    expect(ach.splitShortcutKeys('Strg+Umschalt+T')).toEqual(['Strg', 'Umschalt', 'T']);
    expect(ach.splitShortcutKeys('F3')).toEqual(['F3']);
  });
});
