// 4T-002048 (Epic 3E-000192): Block-Anker in einer eigenen Zeile — die
// Kennung erscheint in der gerenderten Ausgabe nicht als Text und bleibt
// Sprungziel (Story 4S-000205, AK2 und AK4).
//
// Geprüft wird der Weg durch die Render-Pipeline, den Lese-Ansicht, geteilte
// Ansicht, Druck und PDF gemeinsam nehmen. Je Fall zweierlei: wo die `id`
// steht, und dass `^name` im sichtbaren Text fehlt. Die Snapshot-Fixture
// test/fixtures/render/block-anker-zeilen.md hält die vollständige Ausgabe
// fest; hier stehen die Regeln, die eine Snapshot-Zeile nicht als Regel
// ausweist.
import { describe, it, expect, afterEach } from 'vitest';
import {
  renderMarkdown,
  convertMarkdownPortable,
  configureExtensions,
} from '../../../src/shared/markdown/markdown.js';
// 4T-002072: die Heimat der Kennungen, gegen die der Render-Weg gleich laufen muss.
import { blockAnchorForLine, extractBlockAnchors } from '../../../src/shared/block-anchors.js';
// 4T-002072, Nachbesserung F2: der Ausschnitt einer Einbettung, durch die
// Render-Pipeline gegeben.
import { extractEmbedSnippet } from '../../../src/main/index/embed.js';
// 4T-002778: alle Erweiterungen aus, und die erzeugte Tabelle des
// Workflow-Befehls, nur lesend verwendet.
import { internalExtensions } from '../../../src/shared/extensions/extensions.js';
import { resultSetMarkdown } from '../../../src/shared/query/result-set-markdown.js';
import {
  makeColumn,
  fileOrigin,
  makeRow,
  makeWishes,
  makeState,
  makeResultSet,
  validateResultSet,
} from '../../../src/shared/query/result-set.js';

afterEach(() => {
  configureExtensions([]);
});

const Z = '`'.repeat(3);
const render = (text) => renderMarkdown(text, 'de');
// Der sichtbare Text: alle Tags samt ihren Attributen entfernt. Ein Diagramm
// trägt `table: ^name` im Attribut, das ist kein sichtbarer Text.
const sichtbar = (html) => html.replace(/<[^>]*>/g, '');

describe('Anker-Zeile unter einem Code-Block: Kennung am Block (4T-002048)', () => {
  const FAELLE = {
    'Datentabelle (Namens-Zeile)': {
      text: `${Z}perspective-datatable\ncolumns: A:text\n| x |\n${Z}\n^umsatz\n`,
      id: 'umsatz',
      tag: '<div id="umsatz" class="perspective-datatable"',
    },
    'Code-Block': { text: `${Z}js\nlet a;\n${Z}\n^code\n`, id: 'code', tag: '<pre id="code">' },
    'Code-Block, Leerzeile dazwischen': {
      text: `${Z}js\nlet a;\n${Z}\n\n^code\n`,
      id: 'code',
      tag: '<pre id="code">',
    },
    Mermaid: {
      text: `${Z}mermaid\ngraph TD; A-->B\n${Z}\n^fluss\n`,
      id: 'fluss',
      tag: '<pre id="fluss"><code class="hljs language-mermaid">',
    },
    Diagramm: {
      text: `${Z}perspective-chart\ntable: ^t\ntype: bar\n${Z}\n^bild\n`,
      id: 'bild',
      tag: '<div id="bild" class="perspective-chart"',
    },
    Canvas: {
      text: `${Z}perspective-canvas\n!karte k1 x=0 y=0 b=200 h=100\nText\n${Z}\n^flaeche\n`,
      id: 'flaeche',
      tag: ' id="flaeche"',
    },
  };
  for (const [name, fall] of Object.entries(FAELLE)) {
    it(name, () => {
      const html = render(fall.text);
      expect(html).toContain(fall.tag);
      expect(html.match(/ id="/g)).toHaveLength(1);
      expect(sichtbar(html)).not.toContain('^' + fall.id);
    });
  }

  it('zwei Anker-Zeilen: die erste am Block, die zweite am Träger ihrer Zeile', () => {
    const html = render(`${Z}js\nx\n${Z}\n^a\n^b\n`);
    expect(html).toContain('<pre id="a">');
    expect(html).toContain('<p data-source-line="5" id="b"></p>');
    expect(sichtbar(html)).not.toMatch(/\^[ab]/);
  });

  it('ausgeschaltete Hervorhebung: genau eine id, am <pre>', () => {
    configureExtensions(['code-highlight']);
    const html = render(`${Z}js\nx\n${Z}\n^ohne\n`);
    expect(html).toContain('<pre id="ohne"><code class="language-js">');
    expect(html.match(/ id="/g)).toHaveLength(1);
  });
});

describe('Anker-Zeile ohne Code-Block davor: leerer Träger an ihrer Stelle (4T-002048)', () => {
  // 4T-002018 (Epic 3E-000360): Unter einer Pipe-Tabelle meint die Kennung in
  // eigener Zeile die ganze Tabelle (Weg 1); sie wird die `id` der Tabelle,
  // und ein Träger bleibt nur für jede weitere Kennung. Bis dahin stand die
  // erste im Träger unter der Tabelle.
  it('unter einer gewöhnlichen Tabelle: keine Tabellenzeile, die Kennung an der Tabelle (AK8, 4T-002018)', () => {
    const html = render('| A | B |\n|---|---|\n| 1 | 2 |\n^tab\n');
    expect(html).not.toContain('<td>^tab</td>');
    expect(html.match(/<tr/g)).toHaveLength(2);
    expect(html).toContain('<table data-source-line="1" id="tab">');
    expect(html).not.toContain('<p');
    expect(sichtbar(html)).not.toContain('^tab');
  });

  it('unter einer gewöhnlichen Tabelle ohne weitere Zeile: der leere Rumpf entfällt', () => {
    const html = render('| A |\n|---|\n^a\n^b\n');
    expect(html).not.toContain('<tbody');
    // Nachbesserung F1: eine Kennung an der Tabelle (4T-002018), jede weitere
    // im Träger.
    expect(html).toContain('<table data-source-line="1" id="a">');
    expect(html).toContain('<p data-source-line="3" id="b"></p>');
  });

  it('eine Anker-Zeile mitten in der Tabelle bleibt eine Tabellenzeile', () => {
    const html = render('| A |\n|---|\n^mitte\n| 2 |\n');
    expect(html).toContain('<td>^mitte</td>');
  });

  it('unter einer gewöhnlichen Tabelle nach einer Leerzeile: an der Tabelle (4T-002018)', () => {
    const html = render('| A |\n|---|\n| 1 |\n\n^tab\n');
    expect(html).toContain('<table data-source-line="1" id="tab">');
    expect(html).not.toContain('<p');
    expect(sichtbar(html)).not.toContain('^tab');
  });

  it('unter einer Liste nach einer Leerzeile', () => {
    const html = render('- eins\n- zwei\n\n^li\n');
    expect(html).toContain('</ul>\n<p data-source-line="4" id="li"></p>');
    expect(sichtbar(html)).not.toContain('^li');
  });

  it('am Dokument-Anfang', () => {
    const html = render('^anfang\n\nText\n');
    expect(html).toContain('<p data-source-line="1" id="anfang"></p>');
    expect(sichtbar(html)).not.toContain('^anfang');
  });

  it('die Zeilen-Zuordnung bleibt aufsteigend (Bildlauf der geteilten Ansicht)', () => {
    const html = render(`Absatz\n\n${Z}js\nx\n${Z}\n^a\n^b\n\n| A |\n|---|\n^c\n\nEnde\n`);
    const zeilen = [...html.matchAll(/data-source-line="(\d+)"/g)].map((m) => Number(m[1]));
    expect(zeilen).toEqual([...zeilen].sort((x, y) => x - y));
  });
});

describe('Anker-Zeile innerhalb eines Blocks: Kennung am Block (4T-002048)', () => {
  it('unter einer Liste ohne Leerzeile: am letzten Listen-Eintrag', () => {
    const html = render('- eins\n- zwei\n^li\n');
    expect(html).toContain('<li data-source-line="2" id="li">zwei</li>');
  });

  it('in einem Zitat', () => {
    const html = render('> Zitat\n> ^zq\n');
    expect(html).toContain('<p data-source-line="1" id="zq">Zitat</p>');
    expect(sichtbar(html)).not.toContain('^zq');
  });

  it('mitten im Absatz (W3): die Zeile entfällt, die Kennung am Absatz', () => {
    const html = render('Zeile eins\n^mitte\nZeile drei\n');
    expect(html).toContain('<p data-source-line="1" id="mitte">Zeile eins\nZeile drei</p>');
  });

  it('Aufgaben-Zeile (W4): am Eintrag, der Text ohne Anker', () => {
    const html = render('- [ ] Aufgabe ^task\n');
    expect(html).toContain('id="task"');
    expect(html).toContain('type="checkbox"> Aufgabe</label>');
    expect(sichtbar(html)).not.toContain('^task');
  });

  it('Aufgaben-Eintrag mit Anker-Zeile darunter', () => {
    const html = render('- [ ] Aufgabe\n  ^zweite\n');
    expect(html).toContain('id="zweite"');
    expect(html).toContain('type="checkbox"> Aufgabe</label>');
    expect(sichtbar(html)).not.toContain('^zweite');
  });

  it('enge Liste mit Anker am Zeilenende: die Kennung geht nicht mehr verloren', () => {
    const html = render('- eins ^li1\n- zwei\n');
    expect(html).toContain('<li data-source-line="1" id="li1">eins</li>');
  });
});

// Nachbesserung nach der unabhängigen Durchsicht vom 2026-09-30.
describe('Nachbesserung: jede Kennung bleibt Sprungziel (F1)', () => {
  const ids = (html) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const FAELLE = {
    'zwei Anker am Zeilenende': [
      'Zeile eins ^a1\nZeile zwei ^a2\n',
      '<p data-source-line="1" id="a1">Zeile eins\nZeile zwei<span id="a2"></span></p>',
    ],
    'Absatz mit zwei Anker-Zeilen': [
      'Ein Absatz\n^a1\n^a2\n',
      '<p data-source-line="1" id="a1">Ein Absatz<span id="a2"></span></p>',
    ],
    'Liste mit zwei Anker-Zeilen': [
      '- zwei\n^a1\n^a2\n',
      '<li data-source-line="1" id="a1">zwei<span id="a2"></span></li>',
    ],
    'Zitat mit zwei Anker-Zeilen': [
      '> Zitat\n> ^a1\n> ^a2\n',
      '<p data-source-line="1" id="a1">Zitat<span id="a2"></span></p>',
    ],
    'Überschrift mit Anker': [
      '# Titel ^h1\n',
      '<h1 id="titel-h1" data-source-line="1">Titel<span id="h1"></span></h1>',
    ],
  };
  for (const [name, [text, erwartet]] of Object.entries(FAELLE)) {
    it(name, () => {
      const html = render(text);
      expect(html).toContain(erwartet);
      expect(sichtbar(html)).not.toMatch(/\^(a1|a2|h1)/);
    });
  }

  it('jede Kennung der Anker-Erkennung ist ein Ziel im HTML', () => {
    const text = 'Zeile eins ^a1\nZeile zwei ^a2\n\n- x\n^b1\n^b2\n\n> Z\n> ^c1\n> ^c2\n';
    expect(ids(render(text))).toEqual(['a1', 'a2', 'b1', 'b2', 'c1', 'c2']);
  });
});

describe('Nachbesserung: Tabelle im Zitat und im Hinweisblock (F2)', () => {
  // 4T-002018: Die Kennung steht an der Tabelle statt im Träger darunter.
  it('Zitat: keine Tabellenzeile mit der Kennung, die Kennung an der Tabelle', () => {
    const html = render('> | a |\n> |---|\n> | 1 |\n> ^x\n');
    expect(html).not.toContain('^x');
    expect(html).toContain('<table data-source-line="1" id="x">');
    expect(html).not.toContain('<p');
  });

  it('Hinweisblock: ebenso', () => {
    const html = render('> [!note] Titel\n> | a |\n> |---|\n> | 1 |\n> ^x\n');
    expect(html).not.toContain('^x');
    expect(html).toMatch(/<table data-source-line="2" id="x">/);
  });

  it('Zitat in zwei Ebenen', () => {
    const html = render('> > | a |\n> > |---|\n> > | 1 |\n> > ^x\n');
    expect(html).not.toContain('^x');
    expect(html).toContain('<table data-source-line="1" id="x">');
  });
});

describe('Nachbesserung: maskierter Anker bleibt Text (F4)', () => {
  it('in eigener Zeile und am Zeilenende, wie in der Anker-Erkennung', () => {
    const html = render('\\^x\n\nText &#94;y\n\nText \\^z\n\nAbsatz\n\\^m\n');
    expect(html).not.toMatch(/ id="/);
    expect(sichtbar(html)).toContain('^x');
    expect(sichtbar(html)).toContain('Text ^y');
    expect(sichtbar(html)).toContain('Text ^z');
    expect(sichtbar(html)).toContain('^m');
  });
});

// 4T-002778 (Epic 3E-000431, Story 4S-000205, AK7): Auch am Ende einer
// Tabellen-Zelle bleibt ein maskiertes Dach-Zeichen Text. Bis dahin nahm die
// Anzeige es als Kennung der Zelle und verschluckte das Ende des Texts, weil
// das Text-Stück den Rückstrich schon aufgelöst hatte und eine Zelle keine
// Quellzeile trägt. Je Fall mit allen Erweiterungen an (Vorgabe) und aus;
// `afterEach` oben stellt die Vorgabe wieder her.
describe('Maskierter Anker am Ende einer Tabellen-Zelle bleibt Text (4T-002778)', () => {
  const ALLE_AUS = internalExtensions().map((e) => e.id);
  const SCHALTER = [
    ['an', []],
    ['aus', ALLE_AUS],
  ];
  const NACHSATZ = 'Nachsatz bleibt.';
  const ids = (html) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const entitaeten = (s) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&amp;/g, '&');
  // Die Zellen einer Art (`th` oder `td`) mit Attributen und sichtbarem Text;
  // `<thead` ist keine Kopf-Zelle.
  const zellen = (html, tag) =>
    [...html.matchAll(new RegExp(`<${tag}((?:\\s[^>]*)?)>([\\s\\S]*?)</${tag}>`, 'g'))].map(
      (m) => ({
        attr: m[1],
        text: entitaeten(sichtbar(m[2])),
      }),
    );
  const tabelle = (kopf, zeile) => `| ${kopf} |\n| --- |\n| ${zeile} |\n\n${NACHSATZ}\n`;

  for (const [schalter, aus] of SCHALTER) {
    describe(`Erweiterungen ${schalter}`, () => {
      const MASKIERT = {
        Rückstrich: ['foo \\^anker', 'foo ^anker'],
        'Zeichen-Entität': ['foo &#94;anker', 'foo ^anker'],
        'Fett davor': ['**fett** \\^anker', 'fett ^anker'],
        'Kennung aus Ziffern': ['Seite \\^2', 'Seite ^2'],
      };
      for (const [name, [quelle, text]] of Object.entries(MASKIERT)) {
        it(`Daten-Zelle, ${name}: Text vollständig, keine Kennung`, () => {
          configureExtensions(aus);
          const html = render(tabelle('H', quelle));
          expect(zellen(html, 'td')).toEqual([{ attr: '', text }]);
          expect(ids(html)).toEqual([]);
          expect(sichtbar(html)).toContain(NACHSATZ);
        });

        it(`Kopf-Zelle, ${name}: Text vollständig, keine Kennung`, () => {
          configureExtensions(aus);
          const html = render(tabelle(quelle, 'x'));
          expect(zellen(html, 'th')).toEqual([{ attr: '', text }]);
          expect(ids(html)).toEqual([]);
        });
      }

      it('die erzeugte Tabelle des Workflow-Befehls mit einem Wert «Seite ^2» erscheint vollständig', () => {
        configureExtensions(aus);
        const rs = makeResultSet({
          state: makeState('ready'),
          scope: 'files',
          type: 'table',
          columns: [makeColumn({ name: 'wert', label: 'Wert', source: 'wert' })],
          rows: [makeRow(['Seite ^2'], fileOrigin('C:/b/N.md', 'N'))],
          wishes: makeWishes({ withoutId: true }),
        });
        expect(validateResultSet(rs)).toEqual([]);
        const markdown = resultSetMarkdown(rs, { t: (key) => key });
        const html = render(`${markdown}\n${NACHSATZ}\n`);
        expect(zellen(html, 'td')).toEqual([{ attr: '', text: 'Seite ^2' }]);
        expect(ids(html)).toEqual([]);
      });

      it('Gegenprobe Absatz: ein maskierter Anker bleibt Text wie bisher', () => {
        configureExtensions(aus);
        const html = render('Text \\^z\n\nText &#94;y\n');
        expect(ids(html)).toEqual([]);
        expect(sichtbar(html)).toContain('Text ^z');
        expect(entitaeten(sichtbar(html))).toContain('Text ^y');
      });
    });
  }

  // 4T-002895 (Epic 3E-000454, Story 4S-000205 AK7 nach Option Z1): Ein
  // unmaskierter Anker am Ende einer Zelle, auf die noch ein Spalten-Strich
  // folgt, bleibt sichtbarer Text und bildet kein Sprungziel, wie im
  // Verzeichnis. Bis dahin wurde er die Kennung der Zelle (hier zuvor als
  // «wie bisher» festgehalten).
  it('unmaskierter Anker am Ende einer Daten-Zelle: Text vollständig, keine Kennung', () => {
    const html = render(tabelle('H', 'foo ^anker'));
    expect(zellen(html, 'td')).toEqual([{ attr: '', text: 'foo ^anker' }]);
    expect(ids(html)).toEqual([]);
  });

  it('unmaskierter Anker am Ende einer Kopf-Zelle: Text vollständig, keine Kennung', () => {
    const html = render(tabelle('Kopf ^k', 'x'));
    expect(zellen(html, 'th')).toEqual([{ attr: '', text: 'Kopf ^k' }]);
    expect(ids(html)).toEqual([]);
  });

  it('unmaskierter Anker hinter Fett am Zellende: Text vollständig, keine Kennung', () => {
    const html = render(tabelle('H', '**fett** ^anker'));
    expect(zellen(html, 'td')).toEqual([{ attr: '', text: 'fett ^anker' }]);
    expect(ids(html)).toEqual([]);
  });

  it('unmaskierter Anker in einer mittleren Zelle: Text vollständig, keine Kennung', () => {
    const html = render('| A | B |\n| --- | --- |\n| foo ^mitte | b |\n');
    expect(zellen(html, 'td')).toEqual([
      { attr: '', text: 'foo ^mitte' },
      { attr: '', text: 'b' },
    ]);
    expect(ids(html)).toEqual([]);
  });

  // Gegenprobe (Story 4S-000205 AK6): Endet die Tabellen-Zeile selbst mit der
  // Kennung, ohne Strich dahinter, ist das der Zeilen-Anker; er bleibt, wie er
  // war, und das Verzeichnis kennt ihn ebenso.
  it('Kennung am Ende der Zeile ohne Strich dahinter: Kennung wie bisher, Verzeichnis gleich', () => {
    const text = '| A | B |\n| --- | --- |\n| a | b ^zeile\n';
    const html = render(text);
    expect(ids(html)).toEqual(['zeile']);
    expect(sichtbar(html)).not.toContain('^zeile');
    expect(extractBlockAnchors(text).order).toEqual(['zeile']);
  });

  it('Gleichlauf: den unmaskierten Anker vor einem Spalten-Strich kennt weder Anzeige noch Verzeichnis', () => {
    for (const text of [tabelle('H', 'foo ^anker'), tabelle('Kopf ^anker', 'x')]) {
      expect(extractBlockAnchors(text).order, text).toEqual([]);
      expect(ids(render(text)), text).toEqual([]);
    }
  });

  it('Kennung hinter dem letzten Strich: an der Tabellen-Zeile wie bisher', () => {
    const html = render('| A | B |\n| --- | --- |\n| a | b | ^zeile\n');
    expect(html.replace(/\n/g, '')).toContain(
      '<tr data-source-line="3" id="zeile"><td>a</td><td>b</td></tr>',
    );
    expect(ids(html)).toEqual(['zeile']);
    expect(sichtbar(html)).not.toContain('^zeile');
  });

  it('eine Zelle nur aus einem Anker bleibt Text wie bisher', () => {
    const html = render(tabelle('H', '^x'));
    expect(zellen(html, 'td')).toEqual([{ attr: '', text: '^x' }]);
  });

  // Gleichlauf: Index, Panel und Einbettungs-Schnitt kennen einen Anker in
  // einer Zelle nicht, maskiert wie unmaskiert; die Anzeige kennt den
  // maskierten jetzt ebenso wenig.
  it('Gleichlauf mit der Heimat der Kennungen: der maskierte Zell-Anker zählt nirgends', () => {
    for (const quelle of ['foo \\^anker', 'foo &#94;anker']) {
      const text = tabelle('H', quelle);
      expect(extractBlockAnchors(text).order, quelle).toEqual([]);
      expect(blockAnchorForLine(text, 3), quelle).toBe(null);
      expect(extractEmbedSnippet(text, '^anker'), quelle).toBe(null);
      expect(ids(render(text)), quelle).toEqual([]);
    }
  });
});

// 4T-002895 (Epic 3E-000454, Story 4S-000205 AK8): Ein maskiertes
// Dach-Zeichen am Ende einer Überschrift und jedes anderen Inline-Blocks bleibt
// Text. Bis dahin prüfte die Anker-Regel den rohen Quelltext nur im Absatz und
// in der Zelle gegen; `# Titel \^h` zeigte «Titel» und bildete ein Sprungziel.
describe('Maskierter Anker am Ende einer Überschrift und einer Begriffs-Zeile bleibt Text (4T-002895)', () => {
  const ids = (html) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const entitaeten = (t) => t.replace(/&#94;/g, '^').replace(/&amp;/g, '&');

  for (const [name, quelle] of [
    ['Rückstrich', '\\^h'],
    ['Zeichen-Entität', '&#94;h'],
  ]) {
    it(`Überschrift, ${name}: Text «Titel ^h», kein Sprungziel h`, () => {
      const text = `# Titel ${quelle}\n\nNachsatz.\n`;
      const html = render(text);
      expect(ids(html)).not.toContain('h');
      expect(entitaeten(sichtbar(html))).toContain('Titel ^h');
      expect(extractBlockAnchors(text).order).toEqual([]);
    });

    it(`Begriffs-Zeile einer Definitionsliste, ${name}: Text bleibt, kein Sprungziel d`, () => {
      const text = `Begriff ${quelle.replace('h', 'd')}\n: Erklärung\n`;
      const html = render(text);
      expect(html).toContain('<dt');
      expect(ids(html)).not.toContain('d');
      expect(entitaeten(sichtbar(html))).toContain('Begriff ^d');
      expect(extractBlockAnchors(text).order).toEqual([]);
    });
  }

  it('Gegenprobe: ein unmaskierter Anker am Ende einer Überschrift bleibt Sprungziel', () => {
    const html = render('# Titel ^h\n\nNachsatz.\n');
    expect(ids(html)).toContain('h');
    expect(sichtbar(html)).not.toContain('^h');
  });

  it('Gegenprobe: ein unmaskierter Anker am Ende einer Begriffs-Zeile bleibt Sprungziel', () => {
    const html = render('Begriff ^d\n: Erklärung\n');
    expect(ids(html)).toContain('d');
    expect(sichtbar(html)).not.toContain('^d');
  });

  it('Gegenprobe: Überschrift mit schließenden Rauten und Anker davor bleibt Sprungziel', () => {
    const html = render('# Titel ^h #\n');
    expect(ids(html)).toContain('h');
  });
});

describe('Nachbesserung: Quellzeile des Trägers im Hinweisblock (Verbesserung a)', () => {
  it('der Träger trägt die Zeile seiner Anker-Zeile, nicht die der Titel-Zeile', () => {
    const html = render('> [!note] Titel\n> ^h\n');
    expect(html).toContain('<p data-source-line="2" id="h"></p>');
  });
});

describe('Unverändert (AK4)', () => {
  it('Anker am Ende eines Absatzes', () => {
    expect(render('Ein Absatz ^ende\n')).toContain(
      '<p data-source-line="1" id="ende">Ein Absatz</p>',
    );
  });

  it('ein Anker direkt hinter einem Verweis ist kein Anker', () => {
    const html = render('[[Ziel]]^x\n');
    expect(html).toContain('</a>^x</p>');
    expect(html).not.toContain('id="x"');
  });

  it('ausgeschaltete Wiki-Verweise: die Anker-Zeile bleibt Klartext', () => {
    configureExtensions(['wiki-links']);
    const html = render(`${Z}js\nx\n${Z}\n^aus\n`);
    expect(html).toContain('<p data-source-line="4">^aus</p>');
    expect(html).not.toContain('id="aus"');
  });
});

describe('Datei mit Portable-Marker und portabler Export', () => {
  it('der Render-Weg der portablen Datei setzt die Kennungen ohne Zeilen-Zuordnung', () => {
    const html = render(
      `<!-- perspective-portable -->\n\n${Z}js\nx\n${Z}\n^p\n\n| A |\n|---|\n| 1 |\n^q\n`,
    );
    expect(html).toContain('<pre id="p">');
    // 4T-002018: die Kennung unter der Tabelle an der Tabelle.
    expect(html).toContain('<table id="q">');
    expect(sichtbar(html)).not.toMatch(/\^[pq]/);
  });

  it('der portable Export trägt den Anker weiter im Text (AK5)', () => {
    const quelle = `${Z}js\nx\n${Z}\n^code\n\n| A |\n|---|\n| 1 |\n^tab\n`;
    const out = convertMarkdownPortable(quelle);
    expect(out).toContain('\n^code\n');
    expect(out).toContain('\n^tab\n');
  });
});

// 4T-002072 (Epic 3E-000192): Der Name einer Datentabelle in ihrer Kopf-Angabe
// `table: Name` ist eine Block-Kennung. Die Anzeige setzt ihn als `id` an den
// Container, und zwar genau dort, wo die Heimat der Kennungen ihn zählt
// (Gleichlauf mit `extractBlockAnchors`, Grenzfälle 4, 5, 6 des Plans).
describe('Kopf-Name einer Datentabelle: Kennung am Container (4T-002072)', () => {
  const ids = (html) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const dt = (kopf, zaun = Z) =>
    `${zaun}perspective-datatable\n${kopf}columns: A:text\n| x |\n${zaun}\n`;

  it('table: Umsatz — die id am Container, die Angabe ist kein sichtbarer Text', () => {
    const html = render(dt('table: Umsatz\n'));
    expect(html).toContain('<div id="Umsatz" class="perspective-datatable"');
    expect(ids(html)).toEqual(['Umsatz']);
    expect(sichtbar(html)).not.toContain('table:');
  });

  it('beide Formen: Kopf-Name am Container, die Anker-Zeile am leeren Träger', () => {
    const html = render(`${dt('table: Umsatz\n')}^alt\n`);
    expect(html).toContain('<div id="Umsatz" class="perspective-datatable"');
    expect(html).toContain('<p data-source-line="6" id="alt"></p>');
    expect(sichtbar(html)).not.toContain('^alt');
  });

  // Nachbesserung F5: Kopf `table: A` und darunter `^A` sind dieselbe Kennung.
  // Die Zeile bleibt unsichtbar, und die id steht genau einmal — am Container,
  // direkt darunter, nach einer Leerzeile und vor einer Textzeile.
  it('dieselbe Kennung als Kopf-Name und als Anker-Zeile: nur der Container (F5)', () => {
    for (const [fall, darunter] of Object.entries({
      direkt: '^Umsatz\n',
      'nach einer Leerzeile': '\n^Umsatz\n',
      'vor einer Textzeile': '^Umsatz\nText danach\n',
    })) {
      const text = `${dt('table: Umsatz\n')}${darunter}`;
      const html = render(text);
      expect(html.match(/ id="Umsatz"/g), fall).toHaveLength(1);
      expect(html, fall).toContain('<div id="Umsatz" class="perspective-datatable"');
      expect(sichtbar(html), fall).not.toContain('^Umsatz');
      expect(extractBlockAnchors(text).duplicates.size, fall).toBe(0);
    }
    expect(render(`${dt('table: Umsatz\n')}^Umsatz\nText danach\n`)).toContain('>Text danach</p>');
  });

  it('eine zweite Anker-Zeile darunter bleibt ihr eigener Träger (F5)', () => {
    const text = `${dt('table: Umsatz\n')}^Umsatz\n^weiter\n`;
    expect(ids(render(text))).toEqual(['Umsatz', 'weiter']);
    expect(extractBlockAnchors(text).order).toEqual(['Umsatz', 'weiter']);
  });

  // Nachbesserung F7: Der Render-Weg übergibt den Körper ohne Frontmatter. Beginnt
  // er mit einer Linie `---` und folgt später eine zweite, hielt die Heimat den
  // Abschnitt dazwischen für Frontmatter, und die Tabelle verlor ihre id.
  it('Frontmatter und eine Linie --- am Anfang des Körpers: die Tabelle behält ihre id (F7)', () => {
    const text = `---\ntitel: X\n---\n---\n\n${dt('table: Umsatz\n')}\n---\n`;
    expect(ids(render(text))).toEqual(['Umsatz']);
    expect(extractBlockAnchors(text).order).toEqual(['Umsatz']);
  });

  // Gleichlauf: Jede Kennung, die die Heimat zählt, ist genau einmal ein Ziel,
  // und eine Datentabelle, deren Kopf-Name dort nicht zählt, trägt keine id.
  const GLEICHLAUF = {
    'Kopf-Name nach einer Leerzeile im Kopf': [dt('\ntable: Umsatz\n'), ['Umsatz']],
    'Tilde-Zaun': [dt('table: Umsatz\n', '~~~'), ['Umsatz']],
    'drei Leerzeichen Einrückung': [
      '   ```perspective-datatable\n   table: Umsatz\n   columns: A:text\n   | x |\n   ```\n',
      ['Umsatz'],
    ],
    'gleicher Name an zwei Tabellen: nur die erste (Grenzfall 5)': [
      `${dt('table: Umsatz\n')}\n${dt('table: Umsatz\n')}`,
      ['Umsatz'],
    ],
    'Name zuerst an einem Absatz: die Tabelle bleibt ohne id': [
      `Ein Absatz ^Umsatz\n\n${dt('table: Umsatz\n')}`,
      ['Umsatz'],
    ],
    'Zitat: kein Name (Grenzfall 6)': [
      '> ```perspective-datatable\n> table: Umsatz\n> columns: A:text\n> | x |\n> ```\n',
      [],
    ],
    'ungültiger Name, zweite Angabe, Angabe nach der Datenzeile': [
      `${dt('table: a b\n')}\n${dt('table: eins\ntable: zwei\n')}\n${Z}perspective-datatable\ncolumns: A:text\n| x |\ntable: spaet\n${Z}\n`,
      ['eins'],
    ],
    'Zaun einer anderen Sprache': [`${Z}js\ntable: Umsatz\n${Z}\n`, []],
  };
  for (const [name, [text, erwartet]] of Object.entries(GLEICHLAUF)) {
    it(`Gleichlauf mit der Heimat: ${name}`, () => {
      const html = render(text);
      expect(extractBlockAnchors(text).order).toEqual(erwartet);
      expect(ids(html)).toEqual(erwartet);
    });
  }

  it('die zweite Tabelle gleichen Namens rendert ohne id, die erste mit', () => {
    const html = render(`${dt('table: Umsatz\n')}\n${dt('table: Umsatz\n')}`);
    expect(html.match(/class="perspective-datatable"/g)).toHaveLength(2);
    expect(html.match(/<div id="Umsatz" class="perspective-datatable"/g)).toHaveLength(1);
  });
});

// 4T-002072, Nachbesserung F3: Für eine Zeile in einem Code-Block zählt allein die
// Anker-Zeile unter dem Zaun — im Panel (blockAnchorForLine) wie in der Anzeige.
// Ein Absatz mit Anker direkt unter dem Zaun ist ein eigener Block.
describe('Code-Block und Absatz darunter: Panel und Anzeige im Gleichlauf (F3)', () => {
  // Je Fall: Text, Kennung im Panel für Zeile 2 (im Zaun), Element mit der id.
  const FAELLE = {
    'Code-Block, Absatz mit Anker darunter': [
      `${Z}js\nlet a;\n${Z}\nText ^p\n`,
      null,
      '<p data-source-line="4" id="p">Text</p>',
    ],
    'Datentabelle ohne Namen, Absatz mit Anker darunter': [
      `${Z}perspective-datatable\ncolumns: A:text\n| x |\n${Z}\nText ^p\n`,
      null,
      '<p data-source-line="5" id="p">Text</p>',
    ],
    'Code-Block, Anker-Zeile darunter': [`${Z}js\nlet a;\n${Z}\n^c\n`, 'c', '<pre id="c">'],
    'Datentabelle ohne Namen, Anker-Zeile nach einer Leerzeile': [
      `${Z}perspective-datatable\ncolumns: A:text\n| x |\n${Z}\n\n^d\n`,
      'd',
      '<div id="d" class="perspective-datatable"',
    ],
  };
  for (const [name, [text, imPanel, element]] of Object.entries(FAELLE)) {
    it(name, () => {
      expect(blockAnchorForLine(text, 2)).toBe(imPanel);
      expect(render(text)).toContain(element);
    });
  }
});

// 4T-002072, Nachbesserung F2: Der Ausschnitt einer Einbettung auf den Kopf-Namen
// trägt die Zeile `table:` nicht mehr; durch die Render-Pipeline gegeben, hat die
// eingebettete Tabelle deshalb keine id, die ein Sprung treffen könnte.
describe('Einbettung einer benannten Datentabelle: keine id in der Kopie (F2)', () => {
  it('der Ausschnitt rendert ohne id, die Tabelle selbst mit', () => {
    const quelle = `Davor.\n\n${Z}perspective-datatable\ntable: Umsatz\ncolumns: A:text\n| x |\n${Z}\n`;
    const ausschnitt = extractEmbedSnippet(quelle, '^Umsatz');
    const html = render(ausschnitt);
    expect(html).toContain('class="perspective-datatable"');
    expect(html).not.toContain(' id="');
    expect(render(quelle)).toContain('<div id="Umsatz" class="perspective-datatable"');
  });
});

// 4T-002057 (Epic 3E-000360): Charakterisierung der Kennungs-Prüfung im Ziel
// eines Wiki-Verweises (`wikiAnchorPart` in src/shared/markdown/plugins/wiki.js),
// am Stand vor der Umstellung auf `isValidBlockAnchorId` erhoben und danach
// unverändert grün: Eine gültige Kennung wird zum Fragment der Adresse, eine
// ungültige fällt weg, und der Verweis zeigt allein auf die Datei.
describe('Wiki-Verweis mit Block-Anker: Kennung im Ziel (4T-002057, Charakterisierung)', () => {
  const href = (quelle) => {
    const m = /<a [^>]*href="([^"]*)"/.exec(render(quelle));
    return m ? m[1] : null;
  };

  it('eine gültige Kennung wird zum Fragment, auch mit Umlaut, Ziffer, Binde- und Unterstrich', () => {
    expect(href('[[Ziel#^abschnitt]]')).toBe('Ziel.md#abschnitt');
    expect(href('[[Ziel#^Über_sicht-2]]')).toBe('Ziel.md#Über_sicht-2');
    expect(href('[[Ziel#^ umsatz ]]')).toBe('Ziel.md#umsatz');
  });

  // 4T-002333 (Epic 3E-000264, T1): `a b` und `a.b` fielen bis dahin weg; sie
  // sind seither die Anzeige-Form eines Datensatzes und bleiben (Fall unten).
  it('eine ungültige Kennung fällt weg, der Verweis zeigt auf die Datei', () => {
    for (const ziel of ['[[Ziel#^]]', '[[Ziel#^a/b]]', '[[Ziel#^a;b]]', '[[Ziel#^a"b]]']) {
      expect(href(ziel), ziel).toBe('Ziel.md');
    }
  });
});

// 4T-002333 (Epic 3E-000264, Entscheidung T1): Hinter '^' bleibt auch die
// Anzeige-Form eines Datensatzes als Anker erhalten, mit Leerzeichen und den
// Zeichen eines Namens. Ohne '^' gilt die Überschriften-Regel unverändert.
describe('Wiki-Verweis mit Anzeige-Form hinter dem Zirkumflex (4T-002333, T1)', () => {
  const href = (quelle) => {
    const m = /<a [^>]*href="([^"]*)"/.exec(render(quelle));
    return m ? m[1] : null;
  };

  it('der Anker mit Leerzeichen bleibt erhalten, getrimmt', () => {
    expect(href('[[Personen#^Max Müller]]')).toBe('Personen.md#Max Müller');
    expect(href('[[Personen#^ Max Müller ]]')).toBe('Personen.md#Max Müller');
  });

  it('Punkt, Apostroph, Komma und runde Klammern gehören zum Namen', () => {
    expect(href("[[Orte#^St. Gallen (SG), O'Brien]]")).toBe("Orte.md#St. Gallen (SG), O'Brien");
    expect(href('[[Ziel#^a.b]]')).toBe('Ziel.md#a.b');
  });

  it('ohne Zirkumflex bleibt es beim Überschriften-Slug', () => {
    expect(href('[[Datei#foo bar]]')).toBe('Datei.md#foo-bar');
  });
});
