// Leerzeilen in einer Zelle der Perspective-Tabelle beim portablen Export:
// Formel-Block, rohes `<pre>` und HTML-Kommentar. Nachbar: Code-Block in
// export-portable.test.js.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { convertMarkdownPortable, renderMarkdown } from '../../src/shared/markdown/markdown.js';

beforeAll(() => {
  globalThis.DOMParser = new JSDOM('').window.DOMParser;
});
afterAll(() => {
  delete globalThis.DOMParser;
});

const F3 = '```';
function wiederGelesen(zelle) {
  const q = [
    '````perspective-table',
    '{|',
    '! Kopf',
    '! K2',
    '|-',
    `| ${zelle}`,
    '| Nachbar',
    '|}',
  ];
  const datei = convertMarkdownPortable(q.join('\n') + '\n````\nNach der Tabelle.\n', true, 'de');
  const body = new JSDOM(`<body>${renderMarkdown(datei, 'de')}</body>`).window.document.body;
  const tds = [...body.querySelectorAll('table td')].map((z) => z.textContent.trim());
  return {
    datei,
    zellen: tds.length,
    nachbar: tds[1],
    erste: tds[0],
    absaetze: [...body.children].filter((e) => e.tagName === 'P').map((p) => p.textContent.trim()),
  };
}

const HEIL = { zellen: 2, nachbar: 'Nachbar', absaetze: ['Nach der Tabelle.'] };
const FAELLE = [
  ['Formel-Block mit Leerzeile', 'A\n\n$$\na = b\n\nc = d\n$$', ['a = b', 'c = d']],
  ['rohes pre mit Leerzeile', 'A\n\n<pre>\neins\n\nzwei\n</pre>', ['eins', 'zwei']],
  ['Formel-Block mit gefüllten Leerzeilen', 'A\n\n$$\na\n\n  \nb\n$$', ['a\n\n  \nb']],
  ['HTML-Kommentar mit Leerzeile', 'A\n\n<!-- eins\n\nzwei -->\n\nB', ['A', 'B']],
  ['Formel-Block ohne Leerzeile', 'A\n\n$$\na = b\nc = d\n$$', ['a = b', 'c = d']],
  ['Code-Block mit Leerzeile', `A\n\n${F3}\neins\n\nzwei\n${F3}`, ['eins', 'zwei']],
  ['zwei Absätze', 'eins\n\nzwei', ['eins', 'zwei']],
];

describe('Portabler Export: Zelle mit Leerzeile bleibt ganz', () => {
  it.each(FAELLE)('%s', (_n, zelle, teile) => {
    const r = wiederGelesen(zelle);
    expect(
      { zellen: r.zellen, nachbar: r.nachbar, absaetze: r.absaetze },
      `${r.datei}\n### ${JSON.stringify(r)}`,
    ).toEqual(HEIL);
    for (const t of teile) expect(r.erste).toContain(t);
  });
});
