// 4T-002768 (Epic 3E-000269, Entwurf E3): Unit-Tests der Beschreibungs-Datei
// eines Pakets. Bauen und Lesen im Rundlauf mit allen Angaben aus AK3, die
// Endung an einer Stelle, die Format-Fassung (fremd, neuer, unlesbar) und die
// Form jeder einzelnen Angabe. Jede Abweisung prüft Grund-Code und Angabe.
import { describe, it, expect } from 'vitest';
import {
  PAKET_ENDUNG,
  BESCHREIBUNG_NAME,
  PAKET_FORMAT,
  FORMAT_VERSION,
  BESCHREIBUNG_GRUENDE as G,
  pruefeBeschreibung,
  baueBeschreibung,
  beschreibungAlsText,
  liesBeschreibung,
} from '../../src/shared/paket/paket-beschreibung.js';

const SHA = 'a'.repeat(64);
const ANGABEN = {
  id: '3f0c2a6e-5d1b-4c58-9a57-0d6f4b2c9e11',
  revision: 7,
  name: 'Bibliothek',
  version: '2.1',
  created: '2026-11-21T15:00:00Z',
  program: { name: 'EM4me', version: '1.160.0' },
  data: { tables: ['Library', 'Loans'] },
  changeRecords: 'none',
};
const FILES = [{ path: 'Library.md', sha256: SHA, size: 1234 }];
const roh = (ueber = {}) => ({
  format: PAKET_FORMAT,
  formatVersion: FORMAT_VERSION,
  ...ANGABEN,
  files: FILES,
  ...ueber,
});
const bytes = (wert) => new TextEncoder().encode(JSON.stringify(wert));

describe('Konstanten', () => {
  it('Endung, Name, Format-Kennzeichen und Fassung', () => {
    expect(PAKET_ENDUNG).toBe('.em4db');
    expect(BESCHREIBUNG_NAME).toBe('database-package.json');
    expect(PAKET_FORMAT).toBe('em4me-database-package');
    expect(FORMAT_VERSION).toBe(1);
  });
});

describe('Bauen und Lesen (AK3)', () => {
  it('trägt alle Angaben samt Format-Fassung und Datei-Liste', () => {
    expect(baueBeschreibung(ANGABEN, FILES)).toEqual({
      format: 'em4me-database-package',
      formatVersion: 1,
      ...ANGABEN,
      files: FILES,
    });
  });

  it('übersteht den Rundlauf über den Text der Datei', () => {
    const beschreibung = baueBeschreibung(ANGABEN, FILES);
    const text = beschreibungAlsText(beschreibung);
    expect(text.endsWith('}\n')).toBe(true);
    expect(text).toContain('\n  "formatVersion": 1,\n');
    expect(liesBeschreibung(new TextEncoder().encode(text))).toEqual({ ok: true, beschreibung });
  });

  it('nimmt einen leeren Versions-Text, eine leere Tabellen-Liste und eine leere Datei-Liste an', () => {
    const ergebnis = pruefeBeschreibung(roh({ version: '', data: { tables: [] }, files: [] }));
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.beschreibung.data.tables).toEqual([]);
  });

  it.each(['none', 'full', 'anonymized'])('nimmt changeRecords %s an', (wert) => {
    expect(pruefeBeschreibung(roh({ changeRecords: wert })).ok).toBe(true);
  });

  it('lässt unbekannte Angaben unbeachtet und gibt sie nicht weiter', () => {
    const ergebnis = liesBeschreibung(
      bytes(roh({ kuenftig: { a: 1 }, program: { name: 'EM4me', version: '1', extra: true } })),
    );
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.beschreibung).not.toHaveProperty('kuenftig');
    expect(ergebnis.beschreibung.program).toEqual({ name: 'EM4me', version: '1' });
  });

  it('nimmt die Kennung an ihren Längen-Grenzen 8 und 64 an', () => {
    expect(pruefeBeschreibung(roh({ id: 'abcdef12' })).ok).toBe(true);
    expect(pruefeBeschreibung(roh({ id: 'a'.repeat(64) })).ok).toBe(true);
  });

  it('weist ungültige Angaben beim Bauen laut ab', () => {
    expect(() => baueBeschreibung({ ...ANGABEN, revision: 0 }, FILES)).toThrow(/revision/);
    expect(() => baueBeschreibung(undefined, FILES)).toThrow(TypeError);
  });
});

describe('Format-Fassung', () => {
  it('ein anderes Format ist kein Paket dieser Art', () => {
    expect(pruefeBeschreibung(roh({ format: 'em4me-exchange' }))).toEqual({
      ok: false,
      grund: G.formatFremd,
      einzelheit: 'em4me-exchange',
    });
    const ohne = roh();
    delete ohne.format;
    expect(pruefeBeschreibung(ohne)).toEqual({
      ok: false,
      grund: G.formatFremd,
      einzelheit: 'format',
    });
  });

  it('eine höhere Fassung verlangt ein neueres Programm, vor jeder weiteren Prüfung', () => {
    expect(pruefeBeschreibung(roh({ formatVersion: 2 }))).toEqual({
      ok: false,
      grund: G.formatNeuer,
      einzelheit: '2',
    });
    expect(pruefeBeschreibung(roh({ formatVersion: 9, id: 'X', files: 'anders' })).grund).toBe(
      G.formatNeuer,
    );
  });

  it.each([[0], [-1], [1.5], ['1'], [null]])('Fassung %j ist unlesbar', (wert) => {
    expect(pruefeBeschreibung(roh({ formatVersion: wert }))).toEqual({
      ok: false,
      grund: G.unlesbar,
      einzelheit: 'formatVersion',
    });
  });
});

describe('Unlesbare Beschreibung', () => {
  it.each([
    ['kein JSON', new TextEncoder().encode('{ "format": ')],
    ['kein UTF-8', Uint8Array.from([0x7b, 0xff, 0x7d])],
    ['leer', new Uint8Array(0)],
  ])('%s', (_fall, inhalt) => {
    expect(liesBeschreibung(inhalt)).toEqual({ ok: false, grund: G.unlesbar, einzelheit: 'json' });
  });

  it.each([[[]], [null], ['text'], [5]])('Wurzel %j', (wurzel) => {
    expect(liesBeschreibung(bytes(wurzel))).toEqual({
      ok: false,
      grund: G.unlesbar,
      einzelheit: 'wurzel',
    });
  });

  it('verlangt Bytes', () => {
    expect(() => liesBeschreibung('{}')).toThrow(TypeError);
  });
});

describe('Form jeder Angabe', () => {
  it.each([
    ['id', 'abcdef1'],
    ['id', 'a'.repeat(65)],
    ['id', 'ABCDEF12'],
    ['id', 'abc_def12'],
    ['id', 12345678],
    ['revision', 0],
    ['revision', 1.5],
    ['revision', '7'],
    ['name', ''],
    ['name', '   '],
    ['name', 5],
    ['version', null],
    ['created', '2026-11-21T15:00:00'],
    ['created', '2026-11-21T15:00:00.000Z'],
    ['created', '2026-11-21T15:00:00+01:00'],
    ['created', '2026-02-30T10:00:00Z'],
    ['created', '2026-11-21T24:00:00Z'],
    ['created', '+010000-01-01T00:00:00Z'],
    ['created', 1763737200000],
    ['program', null],
    ['program', { name: 'EM4me' }],
    ['program', { name: 1, version: '1' }],
    ['data', null],
    ['data', { tables: 'Library' }],
    ['data', { tables: [''] }],
    ['data', { tables: [1] }],
    ['changeRecords', 'partial'],
    ['changeRecords', undefined],
  ])('%s = %j', (feld, wert) => {
    expect(pruefeBeschreibung(roh({ [feld]: wert }))).toEqual({
      ok: false,
      grund: G.unlesbar,
      einzelheit: feld,
    });
  });

  it.each([
    ['files', 'Library.md'],
    ['files[0].path', [{ sha256: SHA, size: 1 }]],
    ['files[0].path', [{ path: '', sha256: SHA, size: 1 }]],
    ['files[1].sha256', [FILES[0], { path: 'b.md', sha256: SHA.toUpperCase(), size: 1 }]],
    ['files[0].sha256', [{ path: 'a.md', sha256: 'a'.repeat(63), size: 1 }]],
    ['files[0].size', [{ path: 'a.md', sha256: SHA, size: -1 }]],
    ['files[0].size', [{ path: 'a.md', sha256: SHA, size: 1.5 }]],
    ['files[0].size', [{ path: 'a.md', sha256: SHA }]],
    ['files[0].path', [null]],
  ])('%s', (einzelheit, files) => {
    expect(pruefeBeschreibung(roh({ files }))).toEqual({
      ok: false,
      grund: G.unlesbar,
      einzelheit,
    });
  });
});
