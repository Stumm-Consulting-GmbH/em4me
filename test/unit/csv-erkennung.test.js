// 4T-002633 (Epic 3E-000268, Story 4S-001206, AK2): Erkennung von
// Trennzeichen und Vermutung zur Kopfzeile.
//
// Regel: Gewählt wird das Trennzeichen, bei dem die meisten der ersten 50
// Datensätze dieselbe Zellen-Zahl (ab zwei) tragen; bei Gleichstand gilt die
// Rangfolge Semikolon, Komma, Tabulator, senkrechter Strich. Kopfzeile wird
// vermutet, wenn die erste Zeile keine leere Zelle und keinen doppelten Wert
// trägt.
import { describe, it, expect } from 'vitest';
import {
  detectDelimiter,
  guessHeader,
  CSV_DELIMITERS,
  DETECT_RECORD_LIMIT,
} from '../../src/shared/csv/csv-reader.js';

// [Bezeichnung, Text, erwartetes Trennzeichen]
const TRENNZEICHEN_RAENDER = [
  ['Semikolon', 'a;b;c\n1;2;3\n', ';'],
  ['Komma', 'a,b,c\n1,2,3\n', ','],
  ['Tabulator', 'a\tb\tc\n1\t2\t3\n', '\t'],
  ['senkrechter Strich', 'a|b|c\n1|2|3\n', '|'],
  ['Komma in Zahlen, Semikolon als Trenner', 'Preis;Menge\n1,50;2\n3,75;1\n', ';'],
  ['Trennzeichen nur in Anführungszeichen zählt nicht', '"a;b",c\n"d;e",f\n', ','],
  ['Zeilenumbruch in Anführungszeichen zählt nicht', '"x\ny";z\n"u";v\n', ';'],
  ['Gleichstand Semikolon und Komma: Semikolon', 'a;b,c\n', ';'],
  ['Gleichstand Komma und Tabulator: Komma', 'a,b\tc\n', ','],
  ['Gleichstand Tabulator und Strich: Tabulator', 'a\tb|c\n', '\t'],
  ['einspaltige Datei: Vorgabe Semikolon', 'a\nb\nc\n', ';'],
  ['leerer Text: Vorgabe Semikolon', '', ';'],
  ['eine einzige Zeile mit Komma', 'a,b,c', ','],
  ['Mehrheit entscheidet über Ausreißer', 'a,b\nc,d\ne,f\ng;h;i;j\n', ','],
  ['Kennzeichen am Textanfang', '﻿a|b\nc|d\n', '|'],
];

describe('Erkennung des Trennzeichens: Tafel der Ränder (AK2)', () => {
  it.each(TRENNZEICHEN_RAENDER)('%s', (_name, text, erwartet) => {
    expect(detectDelimiter(text)).toBe(erwartet);
  });

  it('kennt genau die vier Trennzeichen in der Rangfolge', () => {
    expect(CSV_DELIMITERS).toEqual([';', ',', '\t', '|']);
  });

  it('wertet nur die ersten 50 Datensätze aus', () => {
    expect(DETECT_RECORD_LIMIT).toBe(50);
    // 50 Zeilen mit Komma, danach 100 mit Semikolon: Das Komma gewinnt.
    const text = 'a,b\n'.repeat(50) + 'a;b\n'.repeat(100);
    expect(detectDelimiter(text)).toBe(',');
    // Gegenprobe: Ab der 51. Zeile zählt nichts, auch nicht als Mehrheit.
    const text2 = 'a,b\n'.repeat(26) + 'a;b\n'.repeat(24) + 'a;b\n'.repeat(100);
    expect(detectDelimiter(text2)).toBe(',');
  });

  it('bricht laut bei fehlendem Text', () => {
    expect(() => detectDelimiter(undefined)).toThrow(TypeError);
  });
});

// [Bezeichnung, Zellen der ersten Zeile, Vermutung]
const KOPF_RAENDER = [
  ['verschiedene, gefüllte Namen', ['Name', 'Ort', 'Größe'], true],
  ['eine Zelle', ['Name'], true],
  ['leere Zelle', ['Name', ''], false],
  ['Zelle nur aus Leerzeichen', ['Name', '  '], false],
  ['doppelter Wert', ['Name', 'Name'], false],
  ['Groß- und Kleinschreibung unterscheidet', ['name', 'Name'], true],
  ['Datenzeile ohne Lücke gilt ebenfalls als Kopf (Vermutung)', ['Anna', '42'], true],
  ['keine Zeile', undefined, false],
  ['leere Liste', [], false],
];

describe('Vermutung zur Kopfzeile: Tafel der Ränder (AK2)', () => {
  it.each(KOPF_RAENDER)('%s', (_name, cells, erwartet) => {
    expect(guessHeader(cells)).toBe(erwartet);
  });
});
