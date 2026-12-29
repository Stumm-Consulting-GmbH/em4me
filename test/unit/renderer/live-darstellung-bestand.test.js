// @vitest-environment jsdom
// 4T-002395 (Epic 3E-000493): Bestandsaufnahme der Konstrukte, die die
// Live-Ansicht nicht oder anders darstellt als die gerenderte Ansicht.
//
// Jede Schreibweise läuft durch beide Wege: durch den Editor mit den
// Durchläufen und Block-Widgets der Live-Ansicht und durch die Anzeige-Pipeline.
// Die Schreibmarke steht in einer eigenen Zeile hinter dem Konstrukt, weil die
// Live-Ansicht den Quelltext unter ihr bewusst zeigt. Die Gegenproben am Ende
// belegen, dass der Aufbau gleich Dargestelltes auch als gleich erkennt.
import { describe, it, expect, afterEach } from 'vitest';
import './api-stub.js';
import { zustandMitVollemBaum, baumVollstaendig } from './syntax-baum-helfer.js';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import { EDITOR_DIALEKT } from '../../../src/renderer/modules/editor/markdown-dialekt.js';
import { renderMarkdown, configureExtensions } from '../../../src/shared/markdown/markdown.js';
import { buildChart } from '../../../src/main/preload-diagramme.js';

window.api.renderMarkdown = (text, _basis, optionen) => renderMarkdown(text, 'de', optionen);
window.api.buildChart = buildChart;
window.api.configureTaskStates = () => {};

const { livePreviewPlugin } = await import('../../../src/renderer/modules/live/live-widgets.js');
const { liveBlockWidgetsField } =
  await import('../../../src/renderer/modules/live/live-block-field.js');
const { markMarkerField } =
  await import('../../../src/renderer/modules/live/live-marker-fields.js');
const { foldStructureField } = await import('../../../src/renderer/modules/editor/folding.js');
const { applyExtensionsState, resetExtensionStateForTests } =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');
const taskStates = await import('../../../src/renderer/modules/task-states.js');
taskStates.applyTaskStates(taskStates.resolveStoredTaskStates(null));

afterEach(() => {
  resetExtensionStateForTests();
  configureExtensions([]);
});

async function schalteAus(...ids) {
  await applyExtensionsState(ids, { persist: false });
  configureExtensions(ids);
}

const glatt = (text) => text.replace(/\s+/g, ' ').trim();

// Was der Leser in der Live-Ansicht sieht: verborgene Zeichen sind entfernt.
// `zeilen` sind die Editor-Zeilen des Konstrukts ohne die beiden Schluss-Zeilen.
function live(quelle, { cursor } = {}) {
  const doc = `${quelle}\n\nEnde`;
  const view = new EditorView({
    state: zustandMitVollemBaum(
      EditorState.create({
        doc,
        selection: { anchor: cursor ?? doc.length },
        extensions: [
          markdown({ extensions: EDITOR_DIALEKT }),
          foldStructureField,
          markMarkerField,
          livePreviewPlugin,
          liveBlockWidgetsField,
        ],
      }),
    ),
    parent: document.body,
  });
  baumVollstaendig(view);
  const dom = view.contentDOM.cloneNode(true);
  view.destroy();
  // CodeMirror stellt neben ein Widget ein leeres Bild als Schreib-Stelle.
  dom
    .querySelectorAll('.cm-live-marker-hidden, .code-copy-button, .cm-widgetBuffer')
    .forEach((e) => e.remove());
  for (const zeile of [...dom.children].slice(-2)) zeile.remove();
  const zeilen = [...dom.children];
  return { dom, zeilen, text: glatt(zeilen.map((z) => z.textContent).join(' ')) };
}

function gerendert(quelle) {
  const dom = document.createElement('div');
  dom.innerHTML = renderMarkdown(quelle, 'de');
  return { dom, text: glatt(dom.textContent) };
}

// Beide Ansichten zeigen denselben Text; der Sollwert steht ausgeschrieben
// daneben, damit ein gemeinsamer Irrtum nicht als Gleichstand durchgeht.
function erwarteGleichenText(quelle, soll) {
  expect(gerendert(quelle).text).toBe(soll);
  expect(live(quelle).text).toBe(soll);
}

const imZitat = (text) =>
  text
    .split('\n')
    .map((zeile) => `> ${zeile}`)
    .join('\n');
const TABELLE = '| eins | zwei |\n|---|---|\n| drei | vier |';
const zaun = (info, inhalt) => `\`\`\`${info}\n${inhalt}\n\`\`\``;

describe('Auszeichnung im Fließtext (4S-000101 AK2, 4S-000110 AK2)', () => {
  it.each([
    ['im Absatz', 'a ~~weg~~ b', 'a weg b'],
    ['in einer Überschrift', '## a ~~weg~~', 'a weg'],
    ['im Zitat', '> a ~~weg~~', 'a weg'],
  ])('durchgestrichener Text erscheint gesetzt: %s', (_lage, quelle, soll) => {
    erwarteGleichenText(quelle, soll);
  });

  it.each([
    ['in einer Liste', '- a ~~weg~~', '- a weg'],
    ['in einer Hinweis-Box', '> [!note] T\n> a ~~weg~~', 'T a weg'],
  ])('durchgestrichener Text erscheint gesetzt: %s', (_lage, quelle, soll) => {
    expect(gerendert(quelle).dom.querySelector('s').textContent).toBe('weg');
    expect(live(quelle).text).toBe(soll);
  });

  it('Auszeichnung in einer Zeile mit spitzen Klammern am Anfang erscheint gesetzt', () => {
    erwarteGleichenText('<div>**x**</div>', '<div>x</div>');
  });

  // Hier weicht die gerenderte Ansicht von der Zusage ab, nicht die Live-Ansicht.
  it('eine Hervorhebung greift nicht über einen Zeilenwechsel (4S-000119 AK3)', () => {
    const quelle = 'a ==x\ny== b';
    expect(live(quelle).text).toBe('a ==x y== b');
    expect(gerendert(quelle).text).toBe('a ==x y== b');
  });

  it('ein Spoiler über einen Zeilenwechsel bleibt verdeckt (4S-000122 AK4)', () => {
    erwarteGleichenText('a ||x\ny|| b', 'a x y b');
    const verdeckt = [...live('a ||x\ny|| b').dom.querySelectorAll('.cm-live-spoiler')];
    expect(verdeckt.map((e) => e.textContent)).toEqual(['x', 'y']);
  });

  it('eine Hervorhebung endet nicht in einem Code-Stück (4S-000119 AK5)', () => {
    erwarteGleichenText('==a `b==` c==', 'a b== c');
  });

  it('ein Bereich mit Attribut-Angabe zeigt nur seinen Text (4S-000124 AK2 und AK4)', () => {
    erwarteGleichenText('a [Text]{.kl} b', 'a Text b');
  });
});

describe('Zeichen und Typografie (4S-000102 AK1 bis AK3 und AK5, 4S-000110 AK6)', () => {
  it.each([
    ['maskiertes Zeichen', 'a \\*x\\* b', 'a *x* b'],
    ['benanntes Zeichen', 'a &copy; b', 'a © b'],
    ['Gedankenstrich', 'a -- b', 'a – b'],
    ['Auslassungspunkte', 'a ... b', 'a … b'],
    ['Anführungszeichen', 'a "b" c', 'a “b” c'],
    ['Sonderzeichen-Kürzel', 'a (c) b', 'a © b'],
    ['Auslassungszeichen im Wort', "it's 5'", 'it’s 5’'],
    ['Anführungszeichen um Fettes und Code', 'a "**b** `c`" d', 'a “b c” d'],
    ['Anführungszeichen über einen Zeilenwechsel', 'a "b\nc" d', 'a “b c” d'],
    ['Ersetzung im Verweis-Text', 'a [b -- c](x.md) d', 'a b – c d'],
    ['Ersetzung in einer Überschrift', '## a -- "b"', 'a – “b”'],
    ['unbekannter Zeichen-Name', 'a &unbekannt; b', 'a &unbekannt; b'],
    ['Code bleibt wörtlich', 'a `x -- "y"` b', 'a x -- "y" b'],
    ['Adresse bleibt wörtlich', 'a https://example.org/x--y b', 'a https://example.org/x--y b'],
    ['Einfügung in Critic Markup bleibt wörtlich', 'a {++x -- y++} b', 'a x -- y b'],
  ])('%s erscheint wie gerendert', (_name, quelle, soll) => {
    erwarteGleichenText(quelle, soll);
  });

  it('die Zeile mit der Schreibmarke zeigt den Quelltext', () => {
    expect(live('"a" -- &copy; \\*', { cursor: 0 }).text).toBe('"a" -- &copy; \\*');
  });
});

describe('Verweise (4S-000101 AK6, 4S-000110 AK3, 4S-000201 AK5)', () => {
  it.each([
    ['Adresse in spitzen Klammern', 'a <https://example.org> b', 'https://example.org'],
    ['Mail-Adresse in spitzen Klammern', 'a <x@example.org> b', 'x@example.org'],
    ['nackte Adresse', 'a https://example.org b', 'https://example.org'],
    ['nackte Adresse mit www', 'a www.example.org b', 'www.example.org'],
    ['Referenz-Form', 'a [Text][r] b\n\n[r]: x.md', 'Text'],
    ['Referenz-Form ohne Kurznamen', 'a [r][] b\n\n[r]: x.md', 'r'],
    ['Kurzform', 'a [r] b\n\n[r]: x.md', 'r'],
    ['leeres Ziel', 'a [Text]() b', 'Text'],
  ])('%s erscheint als Verweis', (_name, quelle, text) => {
    expect(gerendert(quelle).dom.querySelector('a').textContent).toBe(text);
    const ansicht = live(quelle);
    expect(glatt(ansicht.zeilen[0].textContent)).toBe(`a ${text} b`);
    expect(ansicht.dom.querySelector('.cm-live-link')?.textContent).toBe(text);
  });

  it('ein Bild in Referenz-Form erscheint als Bild (4S-000112 AK1)', () => {
    const quelle = '![A][b]\n\n[b]: x.png';
    expect(gerendert(quelle).dom.querySelector('img')).not.toBeNull();
    expect(live(quelle).dom.querySelector('img')?.getAttribute('alt')).toBe('A');
  });

  it('ein verlinktes Bild behält seinen Verweis und die Unterschrift (4S-000132 AK4)', () => {
    const quelle = '[![Alt](b.png)](x.md)';
    expect(gerendert(quelle).dom.querySelector('figure a img')).not.toBeNull();
    const { dom } = live(quelle);
    expect(dom.querySelector('img')).not.toBeNull();
    expect(dom.querySelector('figcaption')?.textContent).toBe('Alt');
    expect(dom.querySelector('a img, .cm-live-link img')).not.toBeNull();
  });

  it('der Anker einer nackten Web-Adresse ist kein Schlagwort (4S-000211 AK4)', () => {
    const quelle = 'a https://example.org/#kapitel b';
    expect(gerendert(quelle).dom.querySelector('.tag')).toBeNull();
    expect(live(quelle).dom.querySelector('.cm-live-tag')).toBeNull();
  });

  it('ohne Wiki-Einbettungen bleibt ein Wiki-Verweis hinter dem Ausrufezeichen', async () => {
    await schalteAus('wiki-embeds');
    erwarteGleichenText('![[Z]]', '!Z');
  });
});

describe('Überschriften und Trennlinien (4S-000101 AK1, 4S-000111 AK1 und AK3)', () => {
  it('die schließenden Rauten sind nicht zu sehen', () => {
    erwarteGleichenText('## Titel ##', 'Titel');
  });

  it('die Unterstreichung der Form mit Bindestrichen ist keine Trennlinie', () => {
    const quelle = 'Titel\n---';
    expect(gerendert(quelle).dom.querySelector('hr')).toBeNull();
    expect(live(quelle).dom.querySelector('.cm-live-hr')).toBeNull();
  });

  it('ein zweizeiliger Titel ist in beiden Zeilen großgesetzt', () => {
    const quelle = 'Eins\nzwei\n===';
    expect(glatt(gerendert(quelle).dom.querySelector('h1').textContent)).toBe('Eins zwei');
    const { zeilen } = live(quelle);
    expect(zeilen.slice(0, 2).map((z) => z.classList.contains('cm-live-h1'))).toEqual([true, true]);
  });

  it('ein maskierter Nummern-Marker erscheint als Text (4S-000136 AK5)', () => {
    erwarteGleichenText('# C \\{-}', 'C {-}');
  });

  // 4T-003252 (Epic 3E-000498): was am Ende eines Titels steht.
  it.each([
    ['Kennung vor den schließenden Rauten', '## Titel {#id} ##', 'Titel'],
    ['Marker vor den schließenden Rauten', '## Titel {-} ##', 'Titel'],
    ['Kennung und Marker', '## Titel {#id} {-}', 'Titel'],
    ['Kennung hinter den Rauten', '## Titel ## {#id}', 'Titel ##'],
    ['maskierte Kennung', '# C \\{#id}', 'C {#id}'],
    ['maskierte Raute', '## Titel\\##', 'Titel##'],
    ['Kennung am Ende eines zweizeiligen Titels', 'Eins\nzwei {#id}\n---', 'Eins zwei'],
    ['Kennung in der ersten von zwei Titel-Zeilen', 'Eins {#id}\nzwei\n---', 'Eins {#id} zwei'],
  ])('%s', (_name, quelle, soll) => {
    erwarteGleichenText(quelle, soll);
  });

  it('ein zweizeiliger Titel im Zitat ist groß und trägt keine Trennlinie', () => {
    const { dom, zeilen } = live(imZitat('Eins\nzwei\n---'));
    expect(zeilen.slice(0, 2).map((z) => z.classList.contains('cm-live-h2'))).toEqual([true, true]);
    expect(dom.querySelector('.cm-live-hr')).toBeNull();
  });

  it('eine Trennlinie im Zitat erscheint als Linie', () => {
    const quelle = '> a\n>\n> ---';
    expect(gerendert(quelle).dom.querySelector('blockquote hr')).not.toBeNull();
    const { text, dom } = live(quelle);
    expect(text).toBe('a');
    expect(dom.querySelectorAll('.cm-live-hr')).toHaveLength(1);
  });
});

describe('Code und Tabellen (4S-000101 AK4, 4S-000112 AK1 und AK6)', () => {
  it('ein eingerückter Code-Block erscheint als Code', () => {
    const quelle = 'x\n\n    let a;';
    expect(gerendert(quelle).dom.querySelector('pre code').textContent.trim()).toBe('let a;');
    expect(live(quelle).dom.querySelector('pre code, .cm-live-code')?.textContent.trim()).toBe(
      'let a;',
    );
  });

  it('ein Code-Block in einer Liste trägt deren Einrückung nicht im Inhalt', () => {
    const quelle = '- x\n\n  ```js\n  let a;\n  ```';
    expect(gerendert(quelle).dom.querySelector('pre code').textContent).toBe('let a;\n');
    expect(live(quelle).dom.querySelector('pre code').textContent).toBe('let a;\n');
  });

  it.each([
    ['um ein Zeichen eingerückt', TABELLE.replace(/^/gm, ' ')],
    ['in einer Liste', `- x\n\n${TABELLE.replace(/^/gm, '  ')}`],
  ])('die Kopfzeile einer Tabelle erscheint einmal: %s', (_lage, quelle) => {
    expect(gerendert(quelle).dom.querySelector('.line-block')).toBeNull();
    const { dom } = live(quelle);
    expect(dom.querySelectorAll('table')).toHaveLength(1);
    expect(dom.querySelector('.line-block')).toBeNull();
  });

  it('das Ende eines Containers gehört nicht zur Tabelle davor (4S-000114 AK5)', () => {
    const quelle = `::: tip\n${TABELLE}\n:::`;
    expect(gerendert(quelle).dom.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(live(quelle).dom.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it.each([
    ['Verweis in Referenz-Form', '| a |\n|---|\n| [T][r] |\n\n[r]: x.md', 'a[href="x.md"]'],
    ['Fußnoten-Verweis', '| a |\n|---|\n| x[^1] |\n\n[^1]: F', 'sup.footnote-ref'],
    ['Abkürzung', '*[HTML]: H\n\n| a |\n|---|\n| HTML |', 'abbr'],
  ])('eine Zelle kennt, was außerhalb der Tabelle definiert ist: %s', (_name, quelle, wahl) => {
    expect(gerendert(quelle).dom.querySelector(`td ${wahl}`)).not.toBeNull();
    expect(live(quelle).dom.querySelector(`td ${wahl}`)).not.toBeNull();
  });
});

describe('Listen, Zitate und Aufgaben (4S-000111 AK2 und AK3, 4S-000353 AK1)', () => {
  it('ein Zitat hinter einem Listen-Zeichen verbirgt sein Zeichen', () => {
    const quelle = '- > Text';
    expect(gerendert(quelle).dom.querySelector('li blockquote')).not.toBeNull();
    expect(live(quelle).text).toBe('- Text');
  });

  it.each([
    ['im Zitat', '> - [ ] a'],
    ['in einer Hinweis-Box', '> [!note] T\n> - [x] a'],
  ])('eine Aufgabe trägt ihr Kästchen: %s', (_lage, quelle) => {
    expect(gerendert(quelle).dom.querySelector('input[type="checkbox"]')).not.toBeNull();
    expect(live(quelle).dom.querySelector('.cm-live-task-marker')).not.toBeNull();
  });

  it('ein erweiterter Status trägt im Zitat sein Kästchen', () => {
    const quelle = '> - [/] a';
    expect(gerendert(quelle).dom.querySelector('.task-state-box')).not.toBeNull();
    expect(live(quelle).dom.querySelector('.cm-live-task-state')).not.toBeNull();
  });

  it('ein Termin erscheint im Zitat als Badge', () => {
    const quelle = '> - [ ] a \u{1F4C5} 2026-12-24';
    expect(gerendert(quelle).dom.querySelector('.task-marker-due')).not.toBeNull();
    expect(live(quelle).dom.querySelector('.task-marker-due')).not.toBeNull();
  });

  it('eine Aufgabe mit einem Code-Block trägt genau ein Kästchen', () => {
    const quelle = '- [ ] a\n\n  ```js\n  let einLangerName;\n  ```\n  b';
    expect(gerendert(quelle).dom.querySelectorAll('input[type="checkbox"]')).toHaveLength(1);
    expect(live(quelle).dom.querySelectorAll('.cm-live-task-marker')).toHaveLength(1);
  });
});

describe('Hinweis-Boxen und Container (4S-000111 AK4 und AK5, 4S-000113, 4S-000114)', () => {
  it.each([
    ['Hinweis-Box', `> [!note]\n> x\n>\n${imZitat(TABELLE)}`],
    ['Container', `::: tip\nx\n\n${TABELLE}\n\n:::`],
  ])('Symbol und Titel erscheinen einmal, auch mit einer Tabelle darin: %s', (_name, quelle) => {
    expect(gerendert(quelle).dom.querySelectorAll('.callout-icon')).toHaveLength(1);
    const { dom } = live(quelle);
    expect(dom.querySelectorAll('.cm-live-callout-title')).toHaveLength(1);
    expect(dom.querySelectorAll('.cm-live-callout-icon')).toHaveLength(1);
  });

  it('eine zugeklappte Hinweis-Box zeigt ihren Inhalt nicht (4S-000113 AK3 und AK6)', () => {
    const quelle = '> [!note]- Zu\n> Text';
    const details = gerendert(quelle).dom.querySelector('details');
    expect(details.hasAttribute('open')).toBe(false);
    expect(live(quelle).text).toBe('Zu');
  });

  it.each([
    ['Hinweis-Box', '> [!note] **f** und ==h==\n> x', '.callout-title'],
    ['Container', '::: warning **f** und ==h==\nx\n:::', '.callout-title'],
  ])('der eigene Titel erscheint in beiden Ansichten gleich: %s', (_name, quelle, wahl) => {
    expect(live(quelle).zeilen[0].textContent.trim()).toBe(
      gerendert(quelle).dom.querySelector(wahl).textContent,
    );
  });

  it('ein Container in einem Container erscheint als eigene Box (4S-000114 AK4 und AK5)', () => {
    const quelle = ':::: warning\na\n\n::: tip\nb\n:::\n::::';
    expect(gerendert(quelle).dom.querySelector('.callout .callout-tip')).not.toBeNull();
    const ansicht = live(quelle);
    expect(ansicht.text).not.toContain(':::');
    expect(ansicht.dom.querySelector('.cm-live-callout-tip')).not.toBeNull();
  });

  it('ein Mehrspalten-Block verbirgt Kopf, Trenner und Schluss (4S-000115 AK6)', () => {
    erwarteGleichenText('::: columns 2\na\n\n+++\n\nb\n:::', 'a b');
  });

  it.each([
    ['Verweis und Marke', '> [!note] [[Ziel]] #tag :smile: `c` ~~d~~\n> x'],
    ['Block-Anker und Attribute', '> [!note] a ^abc {#id}\n> x'],
    ['Zeichen-Name', '::: tip a &amp; \\*b\\*\nx\n:::'],
    ['privater Kommentar', `> [!note] a ${'%'}%geheim${'%'}% b\n> x`],
  ])('der eigene Titel erscheint roh wie gerendert: %s', (_name, quelle) => {
    const soll = gerendert(quelle).dom.querySelector('.callout-title').textContent;
    expect(soll).not.toContain('geheim');
    expect(glatt(live(quelle).zeilen[0].textContent)).toBe(glatt(soll));
  });

  it('besteht der Titel nur aus einem privaten Kommentar, gilt der Titel des Typs', () => {
    const { zeilen } = live(`> [!note] ${'%'}%geheim${'%'}%\n> x`);
    expect(zeilen[0].querySelectorAll('.cm-live-callout-title')).toHaveLength(1);
    expect(zeilen[0].textContent).not.toContain('geheim');
  });

  it('Auszeichnung im Inhalt der Box bleibt gesetzt', () => {
    const { dom } = live('> [!note] T\n> *k* und **f**');
    expect(dom.querySelector('.cm-live-italic').textContent).toBe('k');
    expect(dom.querySelector('.cm-live-bold').textContent).toBe('f');
  });

  it.each([
    ['Definitionsliste (4S-000116 AK4)', 'Begriff\n: Erklärung', 'dl'],
    ['Line Block (4S-000117 AK4)', '| a\n|   b', '.line-block'],
  ])('%s erscheint auch im Zitat', (_name, kern, wahl) => {
    expect(gerendert(imZitat(kern)).dom.querySelector(wahl)).not.toBeNull();
    expect(live(imZitat(kern)).dom.querySelector(wahl)).not.toBeNull();
  });
});

describe('Fußnoten und Abkürzungen (4S-000110 AK4, 4S-000118 AK2 und AK5, 4S-000125 AK1 und AK4)', () => {
  const zahlen = (dom) =>
    [...dom.querySelectorAll('.cm-live-footnote-ref')].map((e) => e.textContent);

  it.each([
    ['benannte Kennung', 'a[^zwei]\n\n[^zwei]: Z'],
    ['Kennung mit Umlaut', 'a[^ü]\n\n[^ü]: Z'],
    ['Zahl außerhalb der Reihenfolge', 'a[^5]\n\n[^5]: Z'],
    ['Inline-Form', 'a^[direkt]'],
  ])('der Verweis erscheint als laufende Zahl: %s', (_name, quelle) => {
    expect(gerendert(quelle).dom.querySelector('sup.footnote-ref').textContent).toBe('[1]');
    expect(zahlen(live(quelle).dom)).toEqual(['1']);
  });

  it('ein Verweis ohne Definition bleibt Text', () => {
    erwarteGleichenText('a[^x] b', 'a[^x] b');
    expect(zahlen(live('a[^x] b').dom)).toEqual([]);
  });

  it('eine Verweis-Definition in einem privaten Kommentar ist kein Ziel', () => {
    const marke = '%'.repeat(2);
    const quelle = `a [T][n] b\n\n${marke}\n\n[n]: https://geheim.example\n\n${marke}\n`;
    expect(gerendert(quelle).dom.querySelector('a')).toBeNull();
    const { dom, zeilen } = live(quelle);
    expect(dom.querySelector('[data-live-link-href]')).toBeNull();
    expect(glatt(zeilen[0].textContent)).toBe('a [T][n] b');
  });

  it('eine Verweis-Definition im Kopf-Block ist kein Ziel', () => {
    const quelle = '---\ntitel: x\n\n[n]: https://geheim.example\n---\n\na [T][n] b\n';
    expect(gerendert(quelle).dom.querySelector('a')).toBeNull();
    expect(live(quelle).dom.querySelector('[data-live-link-href]')).toBeNull();
  });

  it('die Definition einer Abkürzung ist nicht zu sehen', () => {
    erwarteGleichenText('*[HTML]: Hyper\n\nHTML hier', 'HTML hier');
  });
});

describe('Formel-Blöcke (4S-000110 AK5, 4S-000128 AK6)', () => {
  it.each([
    ['in einer Liste', '- a\n\n  $$\n  x^2\n  $$'],
    ['im Zitat', '> $$\n> x^2\n> $$'],
    ['in einer Hinweis-Box', '> [!note] T\n> $$\n> x^2\n> $$'],
    ['im Satz', 'a $$x^2$$ b'],
  ])('ein Formel-Block erscheint gesetzt: %s', (_lage, quelle) => {
    expect(gerendert(quelle).dom.querySelector('.katex')).not.toBeNull();
    expect(live(quelle).dom.querySelector('.katex')).not.toBeNull();
  });
});

describe('Zusatz hinter dem Block-Namen (4S-000112 AK6)', () => {
  const DEFINITION =
    '---\ndb-table:\n  fields:\n    - name: titel\n      type: string\n      label: Titel\n  key: titel\n---\n\n';
  const DATENSATZ = '|- id="r-00001"\n| Rose';
  const DATEN = zaun(
    'perspective-datatable',
    'table: Umsatz\ncolumns: Monat:text, Ein:number\n| Jan | 5 |\n| Feb | 7 |',
  );
  const DIAGRAMM = 'table: Umsatz\ntype: bar\nlabels: Monat\nvalues: Ein';
  const EREIGNIS = '| 2020-01-01 | | Start | projekt | Notiz | | | | |';
  const bloecke = (zusatz) => [
    ['Inhaltsverzeichnis', `# K\n\n${zaun(`toc${zusatz}`, '')}`, '.toc-block li'],
    [
      'Datensätze',
      DEFINITION + zaun(`perspective-records${zusatz}`, DATENSATZ),
      'th.prc-type-string',
    ],
    [
      'Diagramm zur Tabelle',
      `${DATEN}\n\n${zaun(`perspective-chart${zusatz}`, DIAGRAMM)}`,
      '.perspective-chart[data-chart-state="drawn"]',
    ],
    ['Mermaid', zaun(`mermaid${zusatz}`, 'graph TD\nA-->B'), '.cm-live-mermaid'],
    ['Ereignisse', zaun(`perspective-events${zusatz}`, EREIGNIS), '.perspective-events'],
  ];

  // Nur das erste Wort zählt in der gerenderten Ansicht. Die Ereignisse sind
  // schon heute gleich, weil ihr Zweig allein den Widget-Schlüssel ändert.
  it.each(bloecke(' x'))('mit Zusatz: %s', (_name, quelle, wahl) => {
    expect(live(quelle).dom.querySelector(wahl)).not.toBeNull();
  });

  it.each(bloecke(''))('Gegenprobe ohne Zusatz: %s', (_name, quelle, wahl) => {
    expect(live(quelle).dom.querySelector(wahl)).not.toBeNull();
  });
});

describe('Gegenproben: gleich dargestellt', () => {
  it.each([
    ['fett, kursiv, Code', 'a **f** *k* `c` b', 'a f k c b'],
    ['Hervorhebung', 'a ==x== b', 'a x b'],
    ['hoch, tief, unterstrichen', 'H~2~O x^^2^^ ++u++', 'H2O x2 u'],
    ['Spoiler', 'a ||x|| b', 'a x b'],
    ['privater Kommentar', 'a%%x%% b', 'a b'],
    ['direkter Verweis', 'a [T](x.md) b', 'a T b'],
    ['Wiki-Verweis mit Alias', 'a [[Ziel|Alias]] b', 'a Alias b'],
    ['Emoji', 'a :smile: b', 'a \u{1F604} b'],
    ['Inline-Berechnung', 'a {= 2+3 =} b', 'a 5 b'],
    ['Überschrift mit Anker', '## Titel {#id}', 'Titel'],
    ['Überschrift mit Gleichheitszeichen', 'Titel\n===', 'Titel'],
    ['Zitat im Zitat', '> a\n> > b', 'a b'],
    ['Tabelle', TABELLE, 'eins zwei drei vier'],
    ['Tabelle im Zitat', imZitat(TABELLE), 'eins zwei drei vier'],
    ['Code-Block', zaun('js', 'let a;'), 'let a;'],
    ['Definitionsliste', 'Begriff\n: Erklärung', 'Begriff Erklärung'],
    ['Line Block', '| a\n| b', 'a b'],
    ['durchgestrichen in einer Zelle', '| a |\n|---|\n| ~~x~~ |', 'a x'],
  ])('%s', (_name, quelle, soll) => {
    erwarteGleichenText(quelle, soll);
  });

  it('eine nummerierte Überschrift trägt ihre Nummer', () => {
    const quelle = '---\nnumbered-headings: true\n---\n\n# A\n\n## B';
    const nummern = [...live(quelle).dom.querySelectorAll('.cm-live-heading-number')];
    expect(nummern.map((n) => n.textContent.trim())).toEqual(['1', '1.1']);
  });

  it('eine Aufgabe in einer Liste trägt Kästchen, Status und Termin', () => {
    const { dom } = live('- [ ] a \u{1F4C5} 2026-12-24\n- [/] b');
    expect(dom.querySelectorAll('.cm-live-task-marker')).toHaveLength(2);
    expect(dom.querySelectorAll('.cm-live-task-state')).toHaveLength(1);
    expect(dom.querySelector('.task-marker-due')).not.toBeNull();
  });

  it('eine Hinweis-Box ohne Tabelle trägt ein Symbol und einen Titel', () => {
    const { dom } = live('> [!note]\n> x');
    expect(dom.querySelectorAll('.cm-live-callout-icon')).toHaveLength(1);
    expect(dom.querySelectorAll('.cm-live-callout-title')).toHaveLength(1);
  });

  it('eine abgeschaltete Erweiterung bleibt in beiden Ansichten Quelltext', async () => {
    await schalteAus('highlight', 'spoiler', 'emoji');
    erwarteGleichenText('a ==x== ||y|| :smile: b', 'a ==x== ||y|| :smile: b');
  });
});
