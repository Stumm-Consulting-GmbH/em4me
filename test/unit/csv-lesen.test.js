// 4T-002633 (Epic 3E-000268, Story 4S-001206, AK1): der Leser des
// CSV-Bausteins nach RFC 4180.
//
// Die Ränder stehen als Tafel: Je Zeile ein Text und genau die Zeilen, Zellen
// und Zeilennummern, die herauskommen müssen. Das Trennzeichen ist in der
// Tafel fest angegeben, damit ein Fall nur den Leser prüft und nicht die
// Erkennung (die hat ihre eigene Prüfdatei).
import { describe, it, expect } from 'vitest';
import { parseCsv, CSV_READ_ERRORS } from '../../src/shared/csv/csv-reader.js';

// [Bezeichnung, Text, erwartete Zeilen als [Zeilennummer, Zellen]]
const RAENDER = [
  [
    'einfache Zeilen mit LF',
    'a;b\nc;d\n',
    [
      [1, ['a', 'b']],
      [2, ['c', 'd']],
    ],
  ],
  [
    'Zeilenende CRLF',
    'a;b\r\nc;d\r\n',
    [
      [1, ['a', 'b']],
      [2, ['c', 'd']],
    ],
  ],
  [
    'Zeilenende CR allein',
    'a;b\rc;d\r',
    [
      [1, ['a', 'b']],
      [2, ['c', 'd']],
    ],
  ],
  [
    'gemischte Zeilenenden',
    'a\r\nb\nc\rd',
    [
      [1, ['a']],
      [2, ['b']],
      [3, ['c']],
      [4, ['d']],
    ],
  ],
  [
    'letzte Zeile ohne Zeilenende',
    'a;b\nc;d',
    [
      [1, ['a', 'b']],
      [2, ['c', 'd']],
    ],
  ],
  ['Anführungszeichen mit Verdopplung', '"sag ""hallo""";x\n', [[1, ['sag "hallo"', 'x']]]],
  ['Trennzeichen im Wert', '"a;b";c\n', [[1, ['a;b', 'c']]]],
  [
    'Zeilenumbruch LF im Wert verschiebt die Zeilennummer',
    '"eins\nzwei";x\nb;y\n',
    [
      [1, ['eins\nzwei', 'x']],
      [3, ['b', 'y']],
    ],
  ],
  [
    'Zeilenumbruch CRLF im Wert bleibt erhalten und zählt einmal',
    '"eins\r\nzwei";x\r\nb;y\r\n',
    [
      [1, ['eins\r\nzwei', 'x']],
      [3, ['b', 'y']],
    ],
  ],
  ['leere Zellen', ';;\n', [[1, ['', '', '']]]],
  ['Trennzeichen am Textende', 'a;', [[1, ['a', '']]]],
  ['leere Zeilen am Ende werden übergangen', 'a\n\n\r\n\n', [[1, ['a']]]],
  [
    'leere Zeile in der Mitte bleibt stehen',
    'a\n\nb\n',
    [
      [1, ['a']],
      [2, ['']],
      [3, ['b']],
    ],
  ],
  [
    'leerer Wert in Anführungszeichen am Ende bleibt stehen',
    'a\n""\n',
    [
      [1, ['a']],
      [2, ['']],
    ],
  ],
  ['Leerzeichen am Rand bleiben erhalten', ' a ; b \n', [[1, [' a ', ' b ']]]],
  ['Anführungszeichen mitten im Wert ist ein Zeichen', 'ab"c;d\n', [[1, ['ab"c', 'd']]]],
  ['Umlaute', 'Größe;Übermaß\n', [[1, ['Größe', 'Übermaß']]]],
  ['Kennzeichen am Textanfang', '﻿a;b\n', [[1, ['a', 'b']]]],
  ['leerer Text', '', []],
  ['nur Zeilenenden', '\r\n\n', []],
  [
    'abweichende Zellen-Zahl ist kein Fehler',
    'a;b;c\nd\n',
    [
      [1, ['a', 'b', 'c']],
      [2, ['d']],
    ],
  ],
];

describe('CSV-Leser: Tafel der Ränder (AK1)', () => {
  it.each(RAENDER)('%s', (_name, text, erwartet) => {
    const ergebnis = parseCsv(text, { delimiter: ';' });
    expect(ergebnis.errors).toEqual([]);
    expect(ergebnis.delimiter).toBe(';');
    expect(ergebnis.rows.map((r) => [r.line, r.cells])).toEqual(erwartet);
  });
});

describe('CSV-Leser: Format-Fehler mit Zeilennummer (AK1)', () => {
  it('nicht geschlossenes Anführungszeichen meldet die Zeile, in der es öffnet', () => {
    const ergebnis = parseCsv('a;b\nc;"offen\nweiter\n', { delimiter: ';' });
    expect(ergebnis.errors).toEqual([{ line: 2, code: CSV_READ_ERRORS.unclosedQuote }]);
    // Die Zeile kommt zurück, wie sie sich lesen ließ.
    expect(ergebnis.rows[1]).toEqual({ line: 2, cells: ['c', 'offen\nweiter\n'] });
  });

  it('Zeichen nach dem schließenden Anführungszeichen meldet seine Zeile', () => {
    const ergebnis = parseCsv('a;b\n"x\ny"z;w\n', { delimiter: ';' });
    expect(ergebnis.errors).toEqual([{ line: 3, code: CSV_READ_ERRORS.charAfterQuote }]);
    // Kein Inhalt geht verloren.
    expect(ergebnis.rows[1]).toEqual({ line: 2, cells: ['x\nyz', 'w'] });
  });

  it('mehrere Fehler werden alle gemeldet', () => {
    const ergebnis = parseCsv('"a"b;"c"d\n"e', { delimiter: ';' });
    expect(ergebnis.errors).toEqual([
      { line: 1, code: CSV_READ_ERRORS.charAfterQuote },
      { line: 1, code: CSV_READ_ERRORS.charAfterQuote },
      { line: 2, code: CSV_READ_ERRORS.unclosedQuote },
    ]);
  });
});

describe('CSV-Leser: Trennzeichen und Vertrag', () => {
  it.each([
    [',', 'a,b\n'],
    ['\t', 'a\tb\n'],
    ['|', 'a|b\n'],
  ])('liest mit dem angegebenen Trennzeichen %j', (delimiter, text) => {
    expect(parseCsv(text, { delimiter }).rows[0].cells).toEqual(['a', 'b']);
  });

  it('wählt das Trennzeichen selbst, wenn keines angegeben ist', () => {
    const ergebnis = parseCsv('a,b\nc,d\n');
    expect(ergebnis.delimiter).toBe(',');
    expect(ergebnis.rows[1].cells).toEqual(['c', 'd']);
  });

  it('liefert die Vermutung zur Kopfzeile mit', () => {
    expect(parseCsv('Name;Ort\nA;B\n', { delimiter: ';' }).headerLikely).toBe(true);
    expect(parseCsv('Name;\nA;B\n', { delimiter: ';' }).headerLikely).toBe(false);
    expect(parseCsv('', { delimiter: ';' }).headerLikely).toBe(false);
  });

  it('bricht laut bei unbekanntem Trennzeichen und bei fehlendem Text', () => {
    expect(() => parseCsv('a:b', { delimiter: ':' })).toThrow(TypeError);
    expect(() => parseCsv(null)).toThrow(TypeError);
  });
});
