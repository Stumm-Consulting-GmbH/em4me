// 4T-002633 (Epic 3E-000268, Story 4S-001206, AK3, Ausführungs-Entscheidung
// S2): die Datei-Schicht des CSV-Bausteins im Haupt-Prozess.
//
// Die Zeichensatz-Regel steht als Tafel über die reine Dekodier-Funktion: je
// Zeile Bytes, der erwartete Text und der erkannte Zeichensatz. Lesen und
// Schreiben laufen gegen echte Dateien in einem Wegwerf-Ordner, weil die
// Größen-Grenze und das Kennzeichen am Dateianfang Eigenschaften der Datei
// sind und nicht des Textes.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {
  CSV_FILE_ERRORS,
  CSV_ENCODINGS,
  decodeCsvBytes,
  readCsvFile,
  writeCsvFile,
} from '../../src/main/csv-file.js';

const utf16le = (s) => Buffer.from(s, 'utf16le');
const utf16be = (s) => Buffer.from(s, 'utf16le').swap16();

// [Bezeichnung, Bytes, erwarteter Text, erwarteter Zeichensatz]
const ZEICHENSATZ_RAENDER = [
  ['UTF-8 ohne Kennzeichen', Buffer.from('Größe;€\n', 'utf8'), 'Größe;€\n', CSV_ENCODINGS.utf8],
  [
    'UTF-8 mit Kennzeichen',
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('Größe;€\n', 'utf8')]),
    'Größe;€\n',
    CSV_ENCODINGS.utf8Bom,
  ],
  [
    'UTF-16 LE mit Kennzeichen',
    Buffer.concat([Buffer.from([0xff, 0xfe]), utf16le('Größe;€\n')]),
    'Größe;€\n',
    CSV_ENCODINGS.utf16le,
  ],
  [
    'UTF-16 BE mit Kennzeichen',
    Buffer.concat([Buffer.from([0xfe, 0xff]), utf16be('Größe;€\n')]),
    'Größe;€\n',
    CSV_ENCODINGS.utf16be,
  ],
  [
    'UTF-16 LE mit abgeschnittenem letztem Byte',
    Buffer.concat([Buffer.from([0xff, 0xfe]), utf16le('ab'), Buffer.from([0x41])]),
    'ab�',
    CSV_ENCODINGS.utf16le,
  ],
  [
    'Windows-1252: Umlaute und Euro',
    Buffer.from([0x47, 0x72, 0xf6, 0xdf, 0x65, 0x3b, 0x80, 0x0a]),
    'Größe;€\n',
    CSV_ENCODINGS.windows1252,
  ],
  [
    'Windows-1252: Anführungszeichen und Gedankenstrich aus 0x80 bis 0x9F',
    Buffer.from([0x84, 0x93, 0x96, 0x97]),
    '„“–—',
    CSV_ENCODINGS.windows1252,
  ],
  [
    'Windows-1252: nicht belegte Bytes bleiben Steuerzeichen',
    Buffer.from([0x81, 0x8d, 0x8f, 0x90, 0x9d]),
    '\u0081\u008D\u008F\u0090\u009D',
    CSV_ENCODINGS.windows1252,
  ],
  ['reines ASCII ist UTF-8', Buffer.from('a;b\r\n', 'ascii'), 'a;b\r\n', CSV_ENCODINGS.utf8],
  ['leere Datei', Buffer.alloc(0), '', CSV_ENCODINGS.utf8],
  ['nur das Kennzeichen', Buffer.from([0xef, 0xbb, 0xbf]), '', CSV_ENCODINGS.utf8Bom],
  [
    'abgeschnittene UTF-8-Folge fällt auf Windows-1252 zurück',
    Buffer.from([0x61, 0xc3]),
    'aÃ',
    CSV_ENCODINGS.windows1252,
  ],
];

describe('CSV-Datei: Zeichensatz-Regel (AK3)', () => {
  it.each(ZEICHENSATZ_RAENDER)('%s', (_name, bytes, text, encoding) => {
    expect(decodeCsvBytes(bytes)).toEqual({ text, encoding });
  });

  it('bricht laut, wenn keine Bytes kommen', () => {
    expect(() => decodeCsvBytes('abc')).toThrow(TypeError);
  });
});

describe('CSV-Datei: Lesen und Schreiben (AK3)', () => {
  let ordner;
  beforeEach(async () => {
    ordner = await fs.mkdtemp(path.join(os.tmpdir(), 'em4me-csv-datei-'));
  });
  afterEach(async () => {
    await fs.rm(ordner, { recursive: true, force: true });
  });

  it('liest eine Datei als Text samt Zeichensatz und Größe', async () => {
    const datei = path.join(ordner, 'a.csv');
    await fs.writeFile(datei, Buffer.from([0x47, 0x72, 0xf6, 0xdf, 0x65]));
    expect(await readCsvFile(datei, { maxBytes: 100 })).toEqual({
      ok: true,
      text: 'Größe',
      encoding: CSV_ENCODINGS.windows1252,
      bytes: 5,
    });
  });

  it('liest eine Datei genau an der Größen-Grenze', async () => {
    const datei = path.join(ordner, 'grenze.csv');
    await fs.writeFile(datei, 'x'.repeat(10));
    const ergebnis = await readCsvFile(datei, { maxBytes: 10 });
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.text).toBe('x'.repeat(10));
  });

  it('meldet eine Datei über der Größen-Grenze und liest sie nicht', async () => {
    const datei = path.join(ordner, 'gross.csv');
    await fs.writeFile(datei, 'x'.repeat(11));
    expect(await readCsvFile(datei, { maxBytes: 10 })).toEqual({
      ok: false,
      error: CSV_FILE_ERRORS.tooLarge,
      bytes: 11,
    });
  });

  it('meldet eine fehlende Datei und einen Ordner als unlesbar', async () => {
    expect(await readCsvFile(path.join(ordner, 'fehlt.csv'), { maxBytes: 10 })).toEqual({
      ok: false,
      error: CSV_FILE_ERRORS.unreadable,
    });
    expect(await readCsvFile(ordner, { maxBytes: 10 })).toEqual({
      ok: false,
      error: CSV_FILE_ERRORS.unreadable,
    });
  });

  it('bricht laut ohne Größen-Grenze oder ohne Pfad', async () => {
    const datei = path.join(ordner, 'a.csv');
    await expect(readCsvFile(datei)).rejects.toThrow(TypeError);
    await expect(readCsvFile(datei, { maxBytes: 0 })).rejects.toThrow(TypeError);
    await expect(readCsvFile(datei, { maxBytes: Infinity })).rejects.toThrow(TypeError);
    await expect(readCsvFile('', { maxBytes: 10 })).rejects.toThrow(TypeError);
  });

  it('schreibt UTF-8 mit Kennzeichen am Dateianfang', async () => {
    const datei = path.join(ordner, 'aus.csv');
    expect(await writeCsvFile(datei, 'Größe;€\r\n')).toEqual({ ok: true });
    const bytes = await fs.readFile(datei);
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes.subarray(3).toString('utf8')).toBe('Größe;€\r\n');
  });

  it('ersetzt eine bestehende Datei vollständig', async () => {
    const datei = path.join(ordner, 'aus.csv');
    await fs.writeFile(datei, 'alter, längerer Inhalt\r\n'.repeat(5));
    expect(await writeCsvFile(datei, 'neu\r\n')).toEqual({ ok: true });
    expect((await fs.readFile(datei)).subarray(3).toString('utf8')).toBe('neu\r\n');
  });

  it('Rundlauf über die Datei: geschrieben und gelesen ist derselbe Text', async () => {
    const datei = path.join(ordner, 'rund.csv');
    const text = '"Größe ""A""";€\r\n"zwei\nZeilen";﻿\r\n';
    await writeCsvFile(datei, text);
    const gelesen = await readCsvFile(datei, { maxBytes: 1000 });
    expect(gelesen).toMatchObject({ ok: true, text, encoding: CSV_ENCODINGS.utf8Bom });
  });

  it('meldet einen nicht schreibbaren Ort', async () => {
    const datei = path.join(ordner, 'fehlt', 'tiefer', 'aus.csv');
    expect(await writeCsvFile(datei, 'a\r\n')).toEqual({
      ok: false,
      error: CSV_FILE_ERRORS.notWritable,
    });
  });
});
