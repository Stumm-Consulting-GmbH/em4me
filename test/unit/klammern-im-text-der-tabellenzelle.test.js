// Geschweifte Klammern, die kein Attribut sind, außerhalb des Absatzendes: in
// einer Tabellenzelle und hinter einer Auszeichnung mitten im Text.
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { renderMarkdown, convertMarkdownPortable } from '../../src/shared/markdown/markdown.js';

const dom = (md) => new JSDOM(renderMarkdown(md + '\n', 'de')).window.document.body;
const text = (md) => dom(md).textContent.replace(/\s+/g, ' ').trim();
const zelle = (inhalt) =>
  dom(`| K |\n| --- |\n| ${inhalt} |`).querySelector('td').textContent.trim();

describe('Klammer-Paar ohne gültiges Attribut bleibt lesbar', () => {
  it.each(['a {foo}', '{foo}', 'Menge {x=1}', '@{2026-13-40}'])('Tabellenzelle: %s', (inhalt) => {
    expect(zelle(inhalt)).toBe(inhalt);
  });
  it('Kopfzelle', () => {
    expect(dom('| a {foo} |\n| --- |\n| b |').querySelector('th').textContent).toBe('a {foo}');
  });
  it.each([
    ['Text *x*{foo} weiter', 'Text x{foo} weiter'],
    ['Text **x**{foo} weiter', 'Text x{foo} weiter'],
    ['Text `x`{foo} weiter', 'Text x{foo} weiter'],
    ['Text [x](https://example.org){foo} weiter', 'Text x{foo} weiter'],
    ['Text ![b](b.png){foo} weiter', 'Text {foo} weiter'],
  ])('Auszeichnung: %s', (quelle, soll) => {
    expect(text(quelle)).toBe(soll);
  });
  it.each([
    ['zwei ungültige Paare', 'Text *x*{foo} und {bar} weiter', 'Text x{foo} und {bar} weiter'],
    ['gültiges vor ungültigem', 'Text *x*{.rot}{foo} weiter', 'Text x{foo} weiter'],
    ['privates Zeichen im Text', '\uE000 *x*{foo} \uE000 {bar}', '\uE000 x{foo} \uE000 {bar}'],
    ['Span in eckigen Klammern', '[x]{foo} weiter', 'x{foo} weiter'],
  ])('Mehrere Paare und Platzhalter: %s', (_n, quelle, soll) => {
    expect(text(quelle)).toBe(soll);
  });
  it.each([
    ['Listenpunkt', '- a {foo}', 'a {foo}'],
    ['Listenpunkt, Klammer am Zeilenanfang danach', '- a\n{foo}', 'a {foo}'],
    ['Zeile nach der Tabelle', '| K |\n| --- |\n| a |\n\n{foo}', 'K a {foo}'],
    // Aus `---` im Fließtext macht die Typografie einen Gedankenstrich, wie bei `--- foo`.
    ['nach einer Linie', 'a\n\n--- {foo}', 'a — {foo}'],
    ['zwei Paare in einer Folgezeile', 'a\n{foo} b {.rot}', 'a {foo} b'],
    ['zwei Paare nach einer Tabelle', '| K |\n| --- |\n| a |\n\n{foo} b {.rot}', 'K a {foo} b'],
  ])('Weitere Stelle: %s', (_n, quelle, soll) => {
    expect(text(quelle)).toBe(soll);
  });
  it('Code-Block mit Klammern in der Sprach-Angabe behält seinen Text', () => {
    expect(dom('```js {foo}\nx\n```').querySelector('code').textContent.trim()).toBe('x');
  });
  it('Einzug `{foo}` in der Zelle einer Perspective-Tabelle im portablen Export', () => {
    const q = '```perspective-table\n{|\n| *x*{foo} rest\n|}\n```\n';
    expect(convertMarkdownPortable(q, true, 'de')).toContain('{foo}');
  });
});

describe('Gegenproben', () => {
  it('Absatzende ist schon geschützt', () => {
    expect(text('Menge {foo}')).toBe('Menge {foo}');
  });
  it.each([
    ['Zelle', '| K |\n| --- |\n| a {.rot} |', 'td.rot'],
    ['Auszeichnung', 'Text *x*{.rot} weiter', 'em.rot'],
    ['Linie', '--- {.rot}', 'hr.rot'],
  ])('gültiges Attribut wirkt: %s', (_n, quelle, waehler) => {
    const b = dom(quelle);
    expect(b.querySelector(waehler)).not.toBeNull();
    expect(b.textContent).not.toContain('{');
  });
});
