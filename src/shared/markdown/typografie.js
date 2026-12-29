// 4T-003254 (Epic 3E-000498): Typografische Ersetzungen der gerenderten Ansicht
// mit ihren Stellen im Quelltext. markdown-it setzt sie in den Text ein und
// nennt die Stelle nicht; die Ansicht «Live» braucht sie, weil sie den Quelltext
// zeigt und nur die ersetzten Zeichen überdeckt. Muster und Reihenfolge folgen
// `lib/rules_core/replacements.mjs` von markdown-it: Jedes Muster liest, was die
// vorigen übrig lassen (`+---` wird zu `±–`).
'use strict';

const KUERZEL = { c: '©', r: '®', tm: '™' };
const KUERZEL_RE = /\((c|tm|r)\)/gi;
// Erst eines dieser Zeichen schaltet die Gruppe der übrigen Muster frei.
const SELTEN_RE = /\+-|\.\.|\?\?\?\?|!!!!|,,|--/;
const SELTEN = [
  [/\+-/g, () => '±'],
  // Hinter Frage- und Ausrufezeichen bleiben zwei Punkte statt der Auslassung.
  [/\.{2,}/g, (m) => (/[?!]/.test(m.input[m.index - 1] ?? '') ? '..' : '…')],
  [/([?!]){4,}/g, (m) => m[1].repeat(3)],
  [/,{2,}/g, () => ','],
  [/(?<!-)---(?!-)/g, () => '—'],
  [/(?<!\S)--(?!\S)|(?<![-\s])--(?![-\s])/g, () => '–'],
];

// Ersetzt die Treffer in der Liste der Teile `{ von, bis, text }`.
function ersetze(teile, muster, text) {
  const besitzer = teile.flatMap((teil, i) => Array(teil.text.length).fill(i));
  const treffer = [
    ...teile
      .map((teil) => teil.text)
      .join('')
      .matchAll(muster),
  ];
  for (const m of treffer.reverse()) {
    const neu = text(m);
    if (neu === m[0]) continue;
    const erster = besitzer[m.index];
    const letzter = besitzer[m.index + m[0].length - 1];
    const { von } = teile[erster];
    const { bis } = teile[letzter];
    teile.splice(erster, letzter - erster + 1, { von, bis, text: neu, ersetzt: true });
  }
}

/**
 * Ersetzungen `{ von, bis, text }` in einem Textstück ohne Zeilenwechsel, nach
 * ihrer Stelle geordnet. Anführungszeichen gehören nicht dazu, weil ihre Form
 * am ganzen Absatz hängt.
 */
function typografieErsetzungen(stueck) {
  const selten = SELTEN_RE.test(stueck);
  if (!selten && !stueck.includes('(')) return [];
  const teile = Array.from({ length: stueck.length }, (_, i) => ({
    von: i,
    bis: i + 1,
    text: stueck[i],
  }));
  ersetze(teile, KUERZEL_RE, (m) => KUERZEL[m[1].toLowerCase()]);
  if (selten) for (const [muster, text] of SELTEN) ersetze(teile, muster, text);
  return teile.filter((teil) => teil.ersetzt).map(({ von, bis, text }) => ({ von, bis, text }));
}

module.exports = { typografieErsetzungen };
