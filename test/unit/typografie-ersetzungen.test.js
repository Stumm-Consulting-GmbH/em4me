// 4T-003254 (Epic 3E-000498): Die Stellen der typografischen Ersetzungen für die
// Ansicht «Live» müssen dasselbe Schriftbild ergeben wie markdown-it, das die
// gerenderte Ansicht setzt.
import { describe, expect, it } from 'vitest';
import MarkdownIt from 'markdown-it';

import { typografieErsetzungen } from '../../src/shared/markdown/typografie.js';

const md = new MarkdownIt({ typographer: true, quotes: ['"', '"', "'", "'"] });
const wieGerendert = (text) =>
  md
    .parseInline(text, {})[0]
    .children.map((t) => t.content)
    .join('');

function angewendet(text) {
  let ergebnis = '';
  let pos = 0;
  for (const e of typografieErsetzungen(text)) {
    expect(e.von).toBeGreaterThanOrEqual(pos);
    ergebnis += text.slice(pos, e.von) + e.text;
    pos = e.bis;
  }
  return ergebnis + text.slice(pos);
}

describe('typografieErsetzungen (4S-000102 AK1)', () => {
  it.each([
    ['a -- b', 'a – b'],
    ['a---b', 'a—b'],
    ['a ---- b', 'a ---- b'],
    ['5 +- 1', '5 ± 1'],
    ['a+---b', 'a±–b'],
    ['Wie?...', 'Wie?..'],
    ['ja.....', 'ja…'],
    ['was?????', 'was???'],
    ['a,,b', 'a,b'],
    ['(C) (r) (tm)', '© ® ™'],
    ['a - b (x)', 'a - b (x)'],
  ])('%s', (quelle, soll) => {
    expect(angewendet(quelle)).toBe(soll);
    expect(wieGerendert(quelle)).toBe(soll);
  });

  it('nennt die Stelle im Quelltext', () => {
    expect(typografieErsetzungen('ab -- c...')).toEqual([
      { von: 3, bis: 5, text: '–' },
      { von: 7, bis: 10, text: '…' },
    ]);
  });

  it('stimmt in gemischten Zeichenfolgen mit markdown-it überein', () => {
    const teile = ['a', ' ', '-', '.', '?', '!', ',', '+', '(c)', '(TM)', '--', '---', '..'];
    // Fester Startwert: Jeder Lauf prüft dieselben Folgen.
    let zufall = 20261224;
    const naechste = (n) => {
      zufall = (zufall * 48271) % 2147483647;
      return zufall % n;
    };
    for (let i = 0; i < 3000; i++) {
      let text = 'x';
      for (let k = naechste(9) + 1; k > 0; k--) text += teile[naechste(teile.length)];
      text += 'z';
      expect(angewendet(text), text).toBe(wieGerendert(text));
    }
  });
});
