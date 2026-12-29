// @vitest-environment jsdom
// 4T-002394 (Epic 3E-000493): Die Live-Ansicht unterstreicht dieselben
// Schreibweisen wie die gerenderte Ansicht (4S-000121, AK3).
//
// Jede Schreibweise läuft durch beide Wege: durch die Durchläufe der
// Live-Ansicht (Lezer-Durchlauf und zweiter Inline-Block) und durch die
// Anzeige-Pipeline. Verglichen wird, was der Leser sieht, in einer gemeinsamen
// Notation: `[[…]]` steht um den unterstrichenen Text, verborgene Zeichen
// fehlen. Der Sollwert steht zusätzlich ausgeschrieben, damit ein gemeinsamer
// Irrtum beider Wege nicht als Gleichstand durchgeht.
import { describe, it, expect, afterEach } from 'vitest';
import './api-stub.js';
import { zustandMitVollemBaum } from './syntax-baum-helfer.js';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { EditorView } from '@codemirror/view';
import { Table as LezerTable } from '@lezer/markdown';
import MarkdownIt from 'markdown-it';
import markdownItIns from 'markdown-it-ins';
import { renderMarkdown, configureExtensions } from '../../../src/shared/markdown/markdown.js';

const { runLezerPass } = await import('../../../src/renderer/modules/live/live-pass-lezer.js');
const { runLateInlinePasses } =
  await import('../../../src/renderer/modules/live/live-pass-inline-late.js');
const { computeCalloutScan, findInsSpans, insGruppenZeiger } =
  await import('../../../src/renderer/modules/live/live-scans.js');
const { livePreviewPlugin } = await import('../../../src/renderer/modules/live/live-widgets.js');
const { computeCommentRanges } =
  await import('../../../src/renderer/modules/live/live-marker-fields.js');
const { applyExtensionsState, isExtensionActive, resetExtensionStateForTests } =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');

afterEach(() => {
  resetExtensionStateForTests();
  configureExtensions([]);
});

async function schalteAus(...ids) {
  await applyExtensionsState(ids, { persist: false });
  configureExtensions(ids);
}

// Dekorationen eines Sichtbereichs: Stelle und Klasse.
function dekoriere(text, { aktiv = [], von = 0, bis = text.length, frontmatterBis = 0 } = {}) {
  const state = zustandMitVollemBaum(
    EditorState.create({ doc: text, extensions: [markdown({ extensions: [LezerTable] })] }),
  );
  // Erkennung der Hinweis-Boxen mit ihrem Schalter, wie in live-widgets.js.
  const hinweise = isExtensionActive('callouts')
    ? computeCalloutScan(state.doc)
    : { calloutLines: new Set(), calloutInfos: [] };
  const ctx = {
    state,
    ranges: [],
    activeLines: new Set(aktiv),
    basePath: '',
    frontmatterEndLine: frontmatterBis,
    ...hinweise,
    mathBlockRanges: [],
    commentRanges: computeCommentRanges(state.doc),
    headingNumberByLine: null,
    from: von,
    to: bis,
    text: text.slice(von, bis),
    wikiSpans: [],
    attrSpans: [],
    criticSpans: [],
  };
  runLezerPass(ctx);
  runLateInlinePasses(ctx);
  return ctx.ranges.map((r) => ({
    from: r.from,
    to: r.to,
    klasse: (r.value.spec && r.value.spec.class) || '',
  }));
}

const einzeilig = (s) => s.replace(/\s+/g, ' ').trim();

// Was der Leser in der Live-Ansicht sieht.
function live(text, optionen) {
  const deko = dekoriere(text, optionen);
  const verborgen = new Set();
  const auf = new Map();
  const zu = new Map();
  for (const d of deko) {
    if (d.klasse === 'cm-live-marker-hidden') for (let i = d.from; i < d.to; i++) verborgen.add(i);
    if (d.klasse !== 'cm-live-ins') continue;
    auf.set(d.from, (auf.get(d.from) || 0) + 1);
    zu.set(d.to, (zu.get(d.to) || 0) + 1);
  }
  let aus = '';
  for (let i = 0; i <= text.length; i++) {
    aus += ']]'.repeat(zu.get(i) || 0) + '[['.repeat(auf.get(i) || 0);
    if (i < text.length && !verborgen.has(i)) aus += text[i];
  }
  return einzeilig(aus);
}

// Was der Leser in der gerenderten Ansicht sieht.
function gerendert(text) {
  const wurzel = document.createElement('div');
  wurzel.innerHTML = renderMarkdown(text, 'de');
  for (const ins of wurzel.querySelectorAll('ins:not(.critic)')) {
    ins.prepend('[[');
    ins.append(']]');
  }
  return einzeilig(wurzel.textContent);
}

const insBereiche = (text, optionen) =>
  dekoriere(text, optionen)
    .filter((d) => d.klasse === 'cm-live-ins')
    .map((d) => text.slice(d.from, d.to));

function pruefeBeide(faelle) {
  for (const [text, soll] of faelle) {
    expect.soft(gerendert(text), `gerendert: ${text}`).toBe(soll);
    expect.soft(live(text), `Live: ${text}`).toBe(soll);
  }
}

describe('Unterstreichung: Live-Ansicht wie gerenderte Ansicht', () => {
  it('unterstreicht die einfachen Formen und lässt Leerraum am Rand roh', () => {
    pruefeBeide([
      ['++Text++', '[[Text]]'],
      ['++unterstrichener Text++', '[[unterstrichener Text]]'],
      ['++ Text++', '++ Text++'],
      ['++Text ++', '++Text ++'],
      ['++C++ und mehr++', '[[C]] und mehr++'],
      ['Wort++unterstrichen++Wort', 'Wort[[unterstrichen]]Wort'],
      ['++eins++ und ++zwei++', '[[eins]] und [[zwei]]'],
      ['C++/Code und C++/Stil', 'C++/Code und C++/Stil'],
      ['a++ b++ c', 'a++ b++ c'],
    ]);
  });

  it('unterstreicht Inhalt, der mit Auszeichnung oder Satzzeichen beginnt', () => {
    pruefeBeide([
      ['++**fett**++', '[[fett]]'],
      ['++«Zitat»++', '[[«Zitat»]]'],
      ['++(Text)++', '[[(Text)]]'],
      ['++[Verweis](ziel.md)++', '[[Verweis]]'],
      ['++`Code`++', '[[Code]]'],
      ['++$5 Gebühr++', '[[$5 Gebühr]]'],
    ]);
  });

  it('erlaubt Pluszeichen im Inhalt und lässt überzählige stehen', () => {
    pruefeBeide([
      ['++a+b++', '[[a+b]]'],
      ['+++Text+++', '+[[Text]]+'],
      ['+++Text++', '+[[Text]]'],
      ['++Text+++', '[[Text]]+'],
      ['++++Text++++', '[[[[Text]]]]'],
      ['++eins++++zwei++', '[[eins]][[zwei]]'],
      ['vor ++++ nach', 'vor ++++ nach'],
      ['++https://example.org/a++ b', '++https://example.org/a++ b'],
      ['++a https://example.org/b++c d++', '[[a https://example.org/b++c d]]'],
    ]);
  });

  it('zählt Satzzeichen am Rand wie die gerenderte Ansicht', () => {
    pruefeBeide([
      ['++Text.++weiter', '++Text.++weiter'],
      ['++Text.++ weiter', '[[Text.]] weiter'],
      ['Wort++(Text)++', 'Wort++(Text)++'],
      ['(++Text++)', '([[Text]])'],
    ]);
  });

  it('verbindet Unterstreichung mit Fett, Verweis und Code', () => {
    pruefeBeide([
      ['**++Text++**', '[[Text]]'],
      ['++a **b** c++', '[[a b c]]'],
      ['[++Text++](ziel.md)', '[[Text]]'],
      ['**fett ++a** b++', 'fett ++a b++'],
      ['[vor ++a](ziel.md) b++', 'vor ++a b++'],
      ['++a [b++ c](ziel.md) d++', '[[a b++ c d]]'],
      ['++a `x++` b++', '[[a x++ b]]'],
      ['`++Text++`', '++Text++'],
      ['++a [b](x++y.md) c++', '[[a b c]]'],
    ]);
  });

  it('überbrückt einen Zeilenwechsel im Absatz und endet am Absatz', () => {
    pruefeBeide([
      ['++eins\nzwei++', '[[eins zwei]]'],
      ['++eins\nzwei\ndrei++ vier', '[[eins zwei drei]] vier'],
      ['> ++eins\n> zwei++', '[[eins zwei]]'],
      ['>++(eins)\n>zwei++', '[[(eins) zwei]]'],
      ['++eins\n\nzwei++', '++eins zwei++'],
      ['++eins\n# zwei++', '++eins zwei++'],
    ]);
  });

  it('unterstreicht in Überschrift, Liste und Tabellen-Zelle', () => {
    for (const [text, soll] of [
      ['# ++(Titel)++', ['(Titel)']],
      ['++(Titel)++\n===', ['(Titel)']],
      ['- ++(Punkt)++\n  - ++a\n    b++', ['(Punkt)', 'a\n    b']],
      ['- [ ] ++(Aufgabe)++', ['(Aufgabe)']],
      ['| ++(a)++ | ++b |\n|---|---|\n| c++ | d |', ['(a)']],
      ['[^1]: ++(Fußnote)++', ['(Fußnote)']],
      ['[^1]: ++Fußnote++', ['Fußnote']],
    ]) {
      expect.soft(insBereiche(text), text).toEqual(soll);
    }
  });

  it('lässt maskierte Zeichen und fremde Konstrukte unberührt', () => {
    for (const [text, soll] of [
      ['\\++Text++', []],
      ['++Text\\++', []],
      ['\\+++Text++', ['Text']],
      ['{++eingefügt++}', []],
      ['++a {++b++} c++', ['a {++b++} c']],
      ['++a {--b++--} c++', ['a {--b++--} c']],
      ['$a++b++$', []],
      ['++a [[b++c]] d++', ['a [[b++c]] d']],
      ['    ++Code++', []],
      ['```\n++Code++\n```', []],
      ['<https://example.org/a++b++c>', []],
    ]) {
      expect.soft(insBereiche(text), text).toEqual(soll);
      const ins = (gerendert(text).match(/\[\[/g) || []).length;
      // Der Wiki-Verweis verliert in der Anzeige seine Klammern, deshalb zählt
      // dort wie überall nur die Unterstreichung.
      expect.soft(ins, `gerendert: ${text}`).toBe(soll.length);
    }
  });
});

describe('Unterstreichung: Hinweis-Box, Kurznamen und private Kommentare', () => {
  // Verglichen wird der unterstrichene Text beider Wege; Titel-Symbol und
  // Aufbau der Box stehen nur in der Anzeige.
  function pruefeUnterstrichen(faelle) {
    for (const [text, soll] of faelle) {
      const wurzel = document.createElement('div');
      wurzel.innerHTML = renderMarkdown(text, 'de');
      const anzeige = [...wurzel.querySelectorAll('ins:not(.critic)')];
      expect
        .soft(
          anzeige.map((el) => einzeilig(el.textContent)),
          `gerendert: ${text}`,
        )
        .toEqual(soll);
      const ohneBeiwerk = (s) =>
        einzeilig(
          s
            .replace(/%%.*?%%/gs, (k) => k.replace(/[^\n]/g, ''))
            .replace(/\n[> ]*/g, '\n')
            .replace(/\[(.+?)\]\[.*?\]/g, '$1'),
        );
      expect.soft(insBereiche(text).map(ohneBeiwerk), `Live: ${text}`).toEqual(soll);
    }
  }

  it('trennt die Kopfzeile einer Hinweis-Box vom Absatz darunter', () => {
    pruefeUnterstrichen([
      ['> [!note] ++Titel++', []],
      ['> [!note] ++Titel++\n> ++Text++', ['Text']],
      ['> [!note] Titel ++a\n> b++', []],
      ['> [!note] Titel ++a\n> b++ c++', []],
      ['> [!note]- Titel ++a\n> b++', []],
      ['> [!note]+ ++Titel++\n> ++a\n> b++', ['a b']],
      ['>[!WARNING] ++Titel++\n>++a++', ['a']],
      ['> [!note] ++Titel++\n>\n> ++a++', ['a']],
      ['- Punkt\n\n  > [!note] ++Titel++\n  > ++a++', ['a']],
    ]);
  });

  it('nimmt nur aus, was die Anzeige als Hinweis-Box zeichnet', async () => {
    pruefeUnterstrichen([
      ['> [!quatsch] ++Titel++\n> ++a++', ['Titel', 'a']],
      ['> > [!note] ++Titel++\n> > ++a++', ['Titel', 'a']],
      ['> Text\n> [!note] ++Titel++', ['Titel']],
      ['> Text\n>\n> [!note] ++Titel++', ['Titel']],
      ['[!note] ++Titel++', ['Titel']],
    ]);
    await schalteAus('callouts');
    pruefeUnterstrichen([['> [!note] ++Titel++', ['Titel']]]);
  });

  it('behandelt einen Verweis mit Kurznamen wie die anderen Verweise', () => {
    const ziel = '\n\n[ref]: ziel.md\n[Zweiter  Name]: ziel.md\n[x++y]: ziel.md';
    pruefeUnterstrichen([
      [`[++a][ref] b++${ziel}`, []],
      [`++a [b++ c][REF] d++${ziel}`, ['a b++ c d']],
      [`[++a++][ref]${ziel}`, ['a']],
      [`++[a][zweiter name]++${ziel}`, ['a']],
      [`++a [b][x++y] c++${ziel}`, ['a b c']],
      [`[x++y][] b++${ziel}`, []],
      [`[x++y] b++${ziel}`, []],
    ]);
  });

  it('lässt eckige Klammern ohne Definition gewöhnlicher Text sein', () => {
    pruefeBeide([
      ['[++a][ref] b++', '[[[a][ref] b]]'],
      ['[a ++b] c++', '[a [[b] c]]'],
    ]);
  });

  it('liest die Nachbarzeichen eines Plus-Paars ohne private Kommentare', () => {
    pruefeUnterstrichen([
      ['++wort%%k%%++b', ['wort']],
      ['++neu %%k%%++', []],
      ['++%%k%% neu++', []],
      ['++%%k%%neu++', ['neu']],
      ['a%%k%%++(b)++', []],
      ['++a %%x++%% b++', ['a b']],
      ['+%%k%%+a++', ['a']],
      ['++a\n%%k%%\nb++', []],
      ['++a%%k\nl%%b++', ['a b']],
    ]);
  });

  it('verbirgt auch ein Plus-Paar, das ein privater Kommentar teilt', () => {
    const text = '+%%k%%+a++';
    const verborgen = dekoriere(text)
      .filter((d) => d.klasse === 'cm-live-marker-hidden')
      .map((d) => text.slice(d.from, d.to));
    expect(verborgen).toEqual(['+%%k%%+', '++']);
  });

  // Gezählt statt gemessen: Eine Zeitgrenze hinge an der Last des Rechners.
  it('sucht das umschließende Konstrukt mit einem Aufwand, der mit dem Absatz mitwächst', () => {
    let gelesen = 0;
    const anzahl = 2000;
    const gruppen = Array.from({ length: anzahl }, (_, i) => ({
      get von() {
        gelesen++;
        return i * 10;
      },
      get bis() {
        gelesen++;
        return i * 10 + 5;
      },
    }));
    const gruppeAn = insGruppenZeiger(gruppen);
    for (let i = 0; i < anzahl; i++) {
      expect(gruppeAn(i * 10 + 4)).toBe(i);
      expect(gruppeAn(i * 10 + 5)).toBe(-1);
    }
    expect(gelesen).toBeLessThan(anzahl * 20);
  });

  it('nennt bei verschachtelten Konstrukten das innerste', () => {
    const gruppeAn = insGruppenZeiger([
      { von: 2, bis: 20 },
      { von: 4, bis: 8 },
      { von: 5, bis: 6 },
      { von: 10, bis: 20 },
    ]);
    expect([0, 2, 4, 5, 6, 8, 12, 20].map(gruppeAn)).toEqual([-1, 0, 1, 2, 1, 0, 3, -1]);
  });
});

describe('Unterstreichung: Regel gegen die Bibliothek der Anzeige', () => {
  // Alle Folgen bis sechs Bausteine: Die Regel ist nachgebaut, weil der Editor
  // die Bibliothek nicht lädt; der Vergleich hält beide zusammen.
  it('findet für jede Folge aus Plus, Buchstabe, Satzzeichen und Leerraum dieselben Spannen', () => {
    const md = new MarkdownIt().use(markdownItIns);
    const ausDerAnzeige = (text) =>
      md.renderInline(text).replaceAll('<ins>', '[').replaceAll('</ins>', ']');
    const ausDerRegel = (text) => {
      const auf = new Set();
      const zu = new Set();
      for (const s of findInsSpans(text)) {
        auf.add(s.from);
        zu.add(s.to - 2);
      }
      let aus = '';
      for (let i = 0; i < text.length; i++) {
        if (!auf.has(i) && !zu.has(i)) aus += text[i];
        else {
          aus += auf.has(i) ? '[' : ']';
          i++;
        }
      }
      return aus;
    };
    const abweichend = [];
    let anzahl = 0;
    let mitUnterstreichung = 0;
    const pruefe = (text, rest) => {
      if (text.includes('++')) {
        const soll = ausDerAnzeige(`x ${text} x`);
        anzahl++;
        if (soll.includes('[')) mitUnterstreichung++;
        if (ausDerRegel(`x ${text} x`) !== soll) abweichend.push(text);
      }
      if (rest > 0) for (const teil of ['++', '+', 'a', '.', ' ']) pruefe(text + teil, rest - 1);
    };
    pruefe('', 6);
    expect(abweichend.slice(0, 10)).toEqual([]);
    expect(anzahl).toBeGreaterThan(10000);
    expect(mitUnterstreichung).toBeGreaterThan(1000);
  });
});

describe('Unterstreichung: Grenzen der Live-Ansicht', () => {
  // Entschieden am 2026-12-16 (4T-002394): Überkreuzte Auszeichnungen sind kein
  // sauberes Markdown; die Abweichung bleibt. Der Fall hält sie fest, damit eine
  // Änderung auffällt.
  it('weicht bei drei überkreuzten Schreibweisen bekannt von der gerenderten Ansicht ab', () => {
    const unterstrichen = (text) => /\[\[/.test(text);
    for (const [text, inAnzeige, inLive] of [
      ['++a *b++ c*', true, false],
      ['~~a ++b~~ c++', false, true],
      ['==a ++b== c++', false, true],
    ]) {
      expect.soft(unterstrichen(gerendert(text)), `gerendert: ${text}`).toBe(inAnzeige);
      expect.soft(insBereiche(text).length > 0, `Live: ${text}`).toBe(inLive);
    }
  });

  // Seit 4T-003249 erkennt die Live-Ansicht eine Hinweis-Box auch unmittelbar
  // hinter dem Listen-Zeichen, seit 4T-003250 ist ihr Titel reiner Text wie in der gerenderten
  // Ansicht. Ohne Box-Kennung bleibt die Zeile ein Zitat (Gegenprobe).
  it('unterstreicht den Titel einer Hinweis-Box im Listen-Eintrag nicht', () => {
    const box = '- > [!note] ++Titel++';
    expect(gerendert(box)).not.toContain('[[');
    expect(insBereiche(box)).toEqual([]);
    const zitat = '- > Text ++Titel++';
    expect(gerendert(zitat)).toContain('[[');
    expect(insBereiche(zitat)).toEqual(['Titel']);
  });

  it('trägt die Spanne über einen Zeilenwechsel in die Zeilen des Editors', () => {
    const state = zustandMitVollemBaum(
      EditorState.create({
        doc: '\n++**eins**\nzwei++',
        extensions: [markdown({ extensions: [LezerTable] }), livePreviewPlugin],
      }),
    );
    const view = new EditorView({ state, parent: document.body });
    try {
      const texte = () =>
        [...view.contentDOM.querySelectorAll('.cm-live-ins')].map((el) => el.textContent);
      expect(texte()).toEqual(['**eins**', 'zwei']);
      view.dispatch({ selection: { anchor: view.state.doc.length } });
      expect(texte()).toEqual([]);
    } finally {
      view.destroy();
    }
  });

  it('zeigt den Roh-Text, sobald die Schreibmarke in einer Zeile der Spanne steht', () => {
    const text = '++eins\nzwei\ndrei++ und\nvier ++fünf++';
    for (const zeile of [1, 2, 3]) {
      expect.soft(insBereiche(text, { aktiv: [zeile] }), `Zeile ${zeile}`).toEqual(['fünf']);
    }
    expect(insBereiche(text, { aktiv: [4] })).toEqual(['eins\nzwei\ndrei']);
    expect(insBereiche('++Text++', { aktiv: [1] })).toEqual([]);
  });

  it('erkennt die Spanne auch, wenn ihr Anfang über dem Sichtbereich liegt', () => {
    const text = '++eins\nzwei++ und ++drei++';
    expect(insBereiche(text, { von: 7 })).toEqual(['zwei', 'drei']);
  });

  it('lässt den Kopf der Datei in Ruhe', () => {
    const text = '---\ntitle: ++a++\n---\n++Text++';
    expect(insBereiche(text, { frontmatterBis: 3 })).toEqual(['Text']);
  });

  it('zeigt bei abgeschalteter Erweiterung «Typografie» in beiden Ansichten den Roh-Text', async () => {
    expect(live('++Text++')).toBe('[[Text]]');
    await schalteAus('typography');
    for (const text of ['++Text++', '++(Text)++', '++a+b++']) {
      expect.soft(live(text), text).toBe(text);
      expect.soft(gerendert(text), text).toBe(text);
    }
  });

  it('unterstreicht die Einfügung der Änderungs-Auszeichnung, wenn diese abgeschaltet ist', async () => {
    await schalteAus('critic-markup');
    pruefeBeide([['{++Text++}', '{[[Text]]}']]);
  });
});

describe('Nachbar-Konstrukte der Unterstreichung bleiben unverändert', () => {
  it('Tief- und Hochstellen, verdeckter Text und Änderungs-Auszeichnung', () => {
    const text = 'H~2~O x^^2^^ ||zu|| {++neu++} {~~alt~>neu~~} ~a\nb~ ^^a\nb^^ ||a\nb||';
    const deko = dekoriere(text)
      .filter((d) => d.klasse !== 'cm-live-marker-hidden')
      .map((d) => `${d.klasse}:${text.slice(d.from, d.to)}`);
    expect(deko).toEqual([
      'cm-live-critic-ins:neu',
      'cm-live-critic-del:alt',
      'cm-live-critic-ins:neu',
      'cm-live-sub:2',
      'cm-live-sup:2',
      'cm-live-spoiler:zu',
      // 4T-003254: Verdeckter Text bleibt es auch über einen Zeilenwechsel.
      'cm-live-spoiler:a\nb',
    ]);
  });
});
