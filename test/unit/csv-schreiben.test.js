// 4T-002633 (Epic 3E-000268, Story 4S-001206, AK5): der Schreiber des
// CSV-Bausteins und der Rundlauf Schreiben, Lesen, gleich.
//
// Rot-Probe (im Lösungs-Kapitel des Tasks festgehalten): Wird im Schreiber das
// Verdoppeln der Anführungszeichen ausgelassen, wird der Rundlauf-Fall rot.
import { describe, it, expect } from 'vitest';
import { writeCsv } from '../../src/shared/csv/csv-writer.js';
import { parseCsv, CSV_DELIMITERS } from '../../src/shared/csv/csv-reader.js';
import { protectCell, unprotectCell } from '../../src/shared/csv/csv-formula-guard.js';

// [Bezeichnung, Zeilen, Trennzeichen, erwarteter Text]
const RAENDER = [
  ['einfache Zellen', [['a', 'b']], ';', 'a;b\r\n'],
  ['jede Zeile endet mit CRLF', [['a'], ['b']], ';', 'a\r\nb\r\n'],
  ['Trennzeichen im Wert', [['a;b', 'c']], ';', '"a;b";c\r\n'],
  ['fremdes Trennzeichen im Wert bleibt ohne Anführung', [['a,b', 'c']], ';', 'a,b;c\r\n'],
  ['Komma als Trennzeichen', [['a,b', 'c']], ',', '"a,b",c\r\n'],
  ['Tabulator als Trennzeichen', [['a\tb', 'c']], '\t', '"a\tb"\tc\r\n'],
  ['Strich als Trennzeichen', [['a|b', 'c']], '|', '"a|b"|c\r\n'],
  ['Anführungszeichen werden verdoppelt', [['sag "hi"']], ';', '"sag ""hi"""\r\n'],
  ['Zeilenumbruch LF im Wert', [['eins\nzwei']], ';', '"eins\nzwei"\r\n'],
  ['Zeilenumbruch CRLF im Wert', [['eins\r\nzwei']], ';', '"eins\r\nzwei"\r\n'],
  ['Wagenrücklauf im Wert', [['eins\rzwei']], ';', '"eins\rzwei"\r\n'],
  ['Leerzeichen am Anfang', [[' a']], ';', '" a"\r\n'],
  ['Leerzeichen am Ende', [['a ']], ';', '"a "\r\n'],
  ['Leerzeichen innen bleibt ohne Anführung', [['a b']], ';', 'a b\r\n'],
  ['leere Zellen', [['', '', '']], ';', ';;\r\n'],
  ['Zeile aus einer leeren Zelle', [['']], ';', '""\r\n'],
  ['Umlaute', [['Größe', 'Übermaß']], ';', 'Größe;Übermaß\r\n'],
  ['keine Zeile', [], ';', ''],
];

describe('CSV-Schreiber: Tafel der Ränder', () => {
  it.each(RAENDER)('%s', (_name, rows, delimiter, erwartet) => {
    expect(writeCsv(rows, { delimiter })).toBe(erwartet);
  });
});

describe('CSV-Schreiber: Vertrag', () => {
  it('bricht laut bei unbekanntem Trennzeichen, leerer Zeile und Nicht-Text', () => {
    expect(() => writeCsv([['a']], { delimiter: ':' })).toThrow(TypeError);
    expect(() => writeCsv([['a']])).toThrow(TypeError);
    expect(() => writeCsv([[]], { delimiter: ';' })).toThrow(TypeError);
    expect(() => writeCsv([[5]], { delimiter: ';' })).toThrow(TypeError);
    expect(() => writeCsv('a', { delimiter: ';' })).toThrow(TypeError);
  });
});

// Werte, an denen ein Rundlauf brechen kann: Trennzeichen aller vier Arten,
// Anführungszeichen, alle drei Zeilenenden im Wert, Umlaute, Leerzeichen am
// Rand, leere Werte und Werte, die wie Formeln aussehen.
const HEIKLE_WERTE = [
  'a;b',
  'a,b',
  'a\tb',
  'a|b',
  '"',
  '""',
  'sag "hallo"',
  '"am Rand"',
  'eins\nzwei',
  'eins\r\nzwei',
  'eins\rzwei',
  '\n',
  '\r\n',
  'Größe Übermaß ß',
  ' vorn',
  'hinten ',
  ' ',
  '',
  '=SUMME(A1)',
  '-5',
  "'=x",
  '﻿',
];

function zeilenAusWerten(breite) {
  const zeilen = [];
  for (let i = 0; i < HEIKLE_WERTE.length; i += 1) {
    const zeile = [];
    for (let s = 0; s < breite; s += 1) zeile.push(HEIKLE_WERTE[(i + s) % HEIKLE_WERTE.length]);
    zeilen.push(zeile);
  }
  return zeilen;
}

describe('Rundlauf: schreiben, lesen, gleich (AK5)', () => {
  it.each(CSV_DELIMITERS.map((d) => [d]))('mit Trennzeichen %j', (delimiter) => {
    for (const breite of [1, 2, 3]) {
      const zeilen = zeilenAusWerten(breite);
      const ergebnis = parseCsv(writeCsv(zeilen, { delimiter }), { delimiter });
      expect(ergebnis.errors).toEqual([]);
      expect(ergebnis.rows.map((r) => r.cells)).toEqual(zeilen);
    }
  });

  it('ein Kennzeichen U+FEFF am Anfang der ersten Zelle bleibt erhalten', () => {
    const zeilen = [['﻿a', 'b']];
    const text = writeCsv(zeilen, { delimiter: ';' });
    expect(text).toBe('"﻿a";b\r\n');
    expect(parseCsv(text, { delimiter: ';' }).rows.map((r) => r.cells)).toEqual(zeilen);
  });

  it('jede Zeile aus genau einer leeren Zelle übersteht das Dateiende', () => {
    const zeilen = [['a'], [''], ['']];
    const ergebnis = parseCsv(writeCsv(zeilen, { delimiter: ';' }), { delimiter: ';' });
    expect(ergebnis.rows.map((r) => r.cells)).toEqual(zeilen);
  });

  it('mit Erkennung: der Leser findet das Trennzeichen des Schreibers wieder', () => {
    const zeilen = [
      ['Name', 'Ort', 'Notiz'],
      ['Anna', 'Liestal', 'mag "Kaffee"'],
      ['Bernd', 'Basel', 'zwei\nZeilen'],
    ];
    for (const delimiter of CSV_DELIMITERS) {
      const ergebnis = parseCsv(writeCsv(zeilen, { delimiter }));
      expect(ergebnis.delimiter).toBe(delimiter);
      expect(ergebnis.headerLikely).toBe(true);
      expect(ergebnis.rows.map((r) => r.cells)).toEqual(zeilen);
    }
  });

  it('mit Schutz-Zeichen: schützen, schreiben, lesen, entschützen, gleich', () => {
    const zeilen = zeilenAusWerten(3);
    const geschuetzt = zeilen.map((z) => z.map(protectCell));
    const gelesen = parseCsv(writeCsv(geschuetzt, { delimiter: ';' }), { delimiter: ';' });
    expect(gelesen.rows.map((r) => r.cells.map(unprotectCell))).toEqual(zeilen);
  });
});
