// 4T-003218: Tabellen-Bearbeitung und Anzeige zerlegen eine Zeile an denselben
// Stellen, auch mit mehreren Rückstrichen vor einem Strich. Bis dahin zählte das
// Werkzeug die Rückstriche (gerade Zahl = Trenner), während markdown-it allein
// das Zeichen davor wertet; «Spalte löschen» entfernte deshalb einen anderen
// Text als den gezeigten. Geprüft wird an der gerenderten Ausgabe, dass der
// gezeigte Inhalt jede Bearbeitung übersteht.
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import MarkdownIt from 'markdown-it';
import {
  editPipeTable,
  findUnescapedPipes,
  parsePipeTable,
  parseTableCells,
} from '../../src/shared/markdown/table-edit.js';
import { renderMarkdown } from '../../src/shared/markdown/markdown.js';
import { zellTextAn } from '../../src/renderer/modules/live/live-table-zell-kern.js';
import { blockAnchorForLine } from '../../src/shared/block-anchors.js';
import { resolveTableInDocument } from '../../src/shared/markdown/perspective-chart-resolve.js';

const BS = '\\';

// Zell-Texte der Anzeige, Zeile für Zeile.
function zellen(lines) {
  const doc = new JSDOM(renderMarkdown(lines.join('\n') + '\n', 'de')).window.document;
  return [...doc.querySelectorAll('tr')].map((tr) =>
    [...tr.querySelectorAll('th,td')].map((z) => z.textContent),
  );
}
const ergebnis = (lines, pos, op) => editPipeTable(lines, pos, op).lines;
const tabelle = (zelle) => [
  '| A | B |',
  '| --- | --- |',
  `| ${zelle} | geheim |`,
  '| x | y |',
  '| z | Ende |',
];
const PFAD = [
  '| Ordner | Zweck |',
  '| --- | --- |',
  `| C:${BS}${BS}Daten${BS}${BS}| Ablage |`,
  '| x | y |',
];

// Der Zell-Text der Quelle und, was die Anzeige daraus zeigt.
const FAELLE = [
  ['kein Rückstrich', 'ab', 'ab'],
  ['ein Rückstrich', `a${BS}|b`, 'a|b'],
  ['zwei Rückstriche', `a${BS.repeat(2)}|b`, 'a|b'],
  ['drei Rückstriche', `a${BS.repeat(3)}|b`, `a${BS}|b`],
  ['vier Rückstriche', `a${BS.repeat(4)}|b`, `a${BS}|b`],
];

describe.each(FAELLE)('%s vor dem Strich', (_name, zelle, gezeigt) => {
  const T = tabelle(zelle);

  it('Aufbau: die Anzeige zeigt zwei Zellen, das Werkzeug liest dieselben', () => {
    expect(zellen(T)[1]).toEqual([gezeigt, 'geheim']);
    const modell = parsePipeTable(T);
    expect(modell.columnCount).toBe(2);
    expect(modell.rows[0]).toEqual([zelle, 'geheim']);
  });

  it('«Ausrichten» ändert keinen gezeigten Zell-Text', () => {
    expect(zellen(ergebnis(T, { line: 0, ch: 2 }, 'alignCenter'))).toEqual(zellen(T));
  });

  it('«Zeile verschieben» tauscht die Zeilen und sonst nichts', () => {
    const v = zellen(T);
    expect(zellen(ergebnis(T, { line: 3, ch: 2 }, 'rowUp'))).toEqual([v[0], v[2], v[1], v[3]]);
    expect(zellen(ergebnis(T, { line: 2, ch: 2 }, 'rowDown'))).toEqual([v[0], v[2], v[1], v[3]]);
  });

  it('«Spalte löschen» entfernt die gezeigte Spalte und nichts anderes', () => {
    const v = zellen(T);
    expect(zellen(ergebnis(T, { line: 0, ch: 6 }, 'colDelete'))).toEqual(v.map((z) => [z[0]]));
    expect(zellen(ergebnis(T, { line: 0, ch: 2 }, 'colDelete'))).toEqual(v.map((z) => [z[1]]));
    // Schreibmarke in der betroffenen Zeile, im Text hinter dem maskierten Strich.
    const ch = T[2].indexOf(zelle) + zelle.length;
    expect(zellen(ergebnis(T, { line: 2, ch }, 'colDelete'))).toEqual(v.map((z) => [z[1]]));
  });

  it('die Zell-Suche der Live-Ansicht findet die gezeigten Zellen', () => {
    expect(zellTextAn(T, { rowKind: 'body', rowIndex: 0, col: 0 })).toBe(zelle);
    expect(zellTextAn(T, { rowKind: 'body', rowIndex: 0, col: 1 })).toBe('geheim');
    expect(zellTextAn(T, { rowKind: 'body', rowIndex: 0, col: 2 })).toBeNull();
  });
});

describe('Pfad mit zwei Rückstrichen unmittelbar vor dem Strich', () => {
  it('«Ausrichten» ändert keinen gezeigten Zell-Text', () => {
    expect(zellen(PFAD)[1]).toEqual([`C:${BS}Daten| Ablage`, '']);
    expect(zellen(ergebnis(PFAD, { line: 0, ch: 2 }, 'alignCenter'))).toEqual(zellen(PFAD));
  });
});

describe('Zerlegung gegen markdown-it', () => {
  it('jede Zeile bis sechs Zeichen aus a, Rückstrich, Strich und Leerzeichen zerfällt gleich', () => {
    let rand = [''];
    let inhalte = [''];
    for (let laenge = 1; laenge <= 6; laenge++) {
      rand = rand.flatMap((s) => ['a', BS, '|', ' '].map((c) => s + c));
      inhalte = inhalte.concat(rand);
    }
    const zeilen = inhalte.map((s) => `|${s}|`);
    const kopf = `|${'k|'.repeat(8)}\n|${'-|'.repeat(8)}\n`;
    const anzeige = [];
    let imRumpf = false;
    for (const t of new MarkdownIt().parse(`${kopf}${zeilen.join('\n')}\n`, {})) {
      if (t.type === 'tbody_open') imRumpf = true;
      if (imRumpf && t.type === 'tr_open') anzeige.push([]);
      if (imRumpf && t.type === 'inline') anzeige[anzeige.length - 1].push(t.content);
    }
    expect(anzeige).toHaveLength(5461);
    // Die Anzeige nimmt den maskierenden Rückstrich schon beim Zerlegen weg.
    const abweichend = zeilen.filter((zeile, i) => {
      const werkzeug = parseTableCells(zeile).map((z) =>
        zeile.slice(z.contentStart, z.contentEnd).replace(/\\\|/g, '|'),
      );
      while (werkzeug.length < 8) werkzeug.push('');
      return JSON.stringify(werkzeug) !== JSON.stringify(anzeige[i]);
    });
    expect(abweichend).toEqual([]);
  });

  it('ein Strich am Zeilenanfang und nach einem Leerzeichen bleibt Trenner', () => {
    expect(findUnescapedPipes('|')).toEqual([0]);
    expect(findUnescapedPipes(`a${BS} | b`)).toEqual([3]);
  });
});

// Ein Zell-Text, der auf einen Rückstrich endet, darf nie unmittelbar vor einem
// Spalten-Strich stehen: Er maskierte ihn, und zwei Zellen liefen zusammen.
describe('Zell-Text mit Rückstrich am Ende', () => {
  const ENDE = [
    '| Ordner | Zweck | Rest |',
    '| --- | --- | --- |',
    `| C:${BS}Daten${BS} | Ablage${BS} | r${BS} |`,
    `| D:${BS}Ablage${BS}Bilder | y | z |`,
  ];

  it('Aufbau: drei gezeigte Zellen, jede mit ihrem Rückstrich', () => {
    expect(zellen(ENDE)[1]).toEqual([`C:${BS}Daten${BS}`, `Ablage${BS}`, `r${BS}`]);
  });

  it.each([
    'alignLeft',
    'alignCenter',
    'alignRight',
    'rowDown',
    'rowInsert',
    'colLeft',
    'colRight',
    'colInsert',
    'colDelete',
    'transpose',
  ])('%s setzt keinen Rückstrich unmittelbar vor einen Strich', (op) => {
    const nach = ergebnis(ENDE, { line: 2, ch: ENDE[2].indexOf('Ablage') }, op);
    for (const zeile of nach) expect(zeile).not.toContain(`${BS}|`);
    // Die Anzeige zeigt genau die Zellen, die das Modell trägt, samt der
    // breitesten Zelle jeder Spalte, die ohne Polster-Auffüllung dasteht.
    const modell = parsePipeTable(nach);
    expect(zellen(nach)).toEqual([modell.header, ...modell.rows]);
  });

  it('eine randlose Tabelle bekommt beim Ausrichten Abstand vor jedem Strich', () => {
    const randlos = ['A | B', '--- | ---', `x${BS} | y${BS}`];
    const nach = ergebnis(randlos, { line: 0, ch: 0 }, 'alignCenter');
    expect(zellen(nach)).toEqual(zellen(randlos));
    for (const zeile of nach) expect(zeile).not.toContain(`${BS}|`);
  });
});

// Die beiden geteilten Nutzer fragen nur, ob eine Zeile überhaupt einen Trenner
// trägt; ihre Antwort muss zur gezeichneten Tabelle passen.
describe('geteilte Nutzer der Strich-Erkennung', () => {
  const NUR_MASKIERT = [`a${BS.repeat(2)}|b`, '---'];

  it('ein Anker unter einer Tabelle mit zwei Rückstrichen im Kopf gilt für die ganze Tabelle', () => {
    const text = [`| a${BS.repeat(2)}|b | c |`, '| --- | --- |', '| 1 | 2 |', '', '^umsatz'];
    expect(zellen(text.slice(0, 3))[0]).toEqual(['a|b', 'c']);
    expect(blockAnchorForLine(text.join('\n'), 3)).toBe('umsatz');
  });

  // Randfall, den diese Änderung nicht schließt: Der Anzeige genügt in der
  // Kopfzeile irgendein Strich, auch ein maskierter (`indexOf('|')`), sie
  // zeichnet dann eine Tabelle mit einer Spalte. Das Werkzeug sieht dort keine;
  // so war es bei einem Rückstrich schon vorher, bei zwei gilt jetzt dasselbe.
  it('eine Zeile allein mit maskiertem Strich gilt den Werkzeugen als Text', () => {
    expect(zellen([`a${BS}|b`, '---'])).toEqual([['a|b']]);
    expect(zellen(NUR_MASKIERT)).toEqual([['a|b']]);
    const text = (kopf) => [kopf, NUR_MASKIERT[1], '', '^umsatz'].join('\n');
    expect(blockAnchorForLine(text(`a${BS}|b`), 1)).toBeNull();
    expect(blockAnchorForLine(text(NUR_MASKIERT[0]), 1)).toBeNull();
    const diagramm = (zeile) => resolveTableInDocument(`${zeile}\n\n^umsatz\n`, 'umsatz');
    expect(diagramm('| 1 | 2 |')).toEqual({ status: 'other-kind', kind: 'pipe-table' });
    expect(diagramm(`a${BS}|b`)).toEqual({ status: 'other-kind', kind: 'other' });
    expect(diagramm(`a${BS.repeat(2)}|b`)).toEqual({ status: 'other-kind', kind: 'other' });
  });
});
