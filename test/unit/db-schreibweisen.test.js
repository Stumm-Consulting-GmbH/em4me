// 4T-002636 (Epic 3E-000268, F4 B): Unit-Tests des Umschreibers für
// landesübliche Schreibweisen beim Einlesen einer CSV-Datei.
//
// Die tragende Zusage ist zweiseitig: Was der Umschreiber als umgeschrieben
// meldet, steht danach in der Speicher-Schreibweise und besteht die Prüfung aus
// `record-values.js`; und was er nicht eindeutig lesen kann, lässt er stehen,
// damit es an der Prüfung der Schreib-Schnittstelle scheitert, statt still
// verfälscht zu werden.
import { describe, it, expect } from 'vitest';
import {
  erkenneZahlSchreibweise,
  schreibeUm,
  WAHR_WOERTER,
  FALSCH_WOERTER,
} from '../../src/shared/database/schreibweisen.js';
import { zellWert } from '../../src/shared/database/record-values.js';

// Je Fall: [Rohwert, erwarteter Wert, erwartetes `umgeschrieben`].
const ZAHL_KOMMA = [
  ['1,5', '1.5', true],
  ['-1,5', '-1.5', true],
  ['12,25', '12.25', true],
  ['1.234,5', '1234.5', true],
  ['1.234', '1234', true],
  ['1.234.567', '1234567', true],
  ['1,234', '1.234', true],
  ['  1,5  ', '1.5', true],
  ['1.5', '1.5', false],
  ['42', '42', false],
  ['  42 ', '42', false],
  ['1,2,3', '1,2,3', false],
  ['1.23.456', '1.23.456', false],
  ['+1,5', '+1,5', false],
  ['1 234,5', '1 234,5', false],
  ['1,5 €', '1,5 €', false],
  ['15%', '15%', false],
  ['1e3', '1e3', false],
  ['', '', false],
  // 4T-002675: Mit führender Null kein Tausender-Muster, sondern eine Dezimalzahl.
  ['0.125', '0.125', false],
  ['-0.125', '-0.125', false],
  ['0,125', '0.125', true],
  ['00.123', '00.123', false],
  ['012.345', '012.345', false],
];

const ZAHL_PUNKT = [
  ['1,234', '1234', true],
  ['1,234.5', '1234.5', true],
  ['1,234,567', '1234567', true],
  ['-1,234.5', '-1234.5', true],
  ['1.5', '1.5', false],
  ['1,5', '1,5', false],
  ['1.234,5', '1.234,5', false],
  ['+1.5', '+1.5', false],
  ['1 234', '1 234', false],
  ['$12', '$12', false],
  ['1.5E3', '1.5E3', false],
  // 4T-002675: Mit führender Null kein Tausender-Muster, sondern eine Dezimalzahl.
  ['0.125', '0.125', false],
  ['-0.125', '-0.125', false],
  ['0,125', '0,125', false],
  ['00.123', '00.123', false],
  ['012.345', '012.345', false],
];

const DATUM = [
  ['2026-05-01', '2026-05-01', false],
  [' 2026-05-01 ', '2026-05-01', false],
  ['05.03.2026', '2026-03-05', true],
  ['5.3.2026', '2026-03-05', true],
  ['1.12.2026', '2026-12-01', true],
  ['31.02.2026', '2026-02-31', true],
  ['03/04/2026', '03/04/2026', false],
  ['1.5.26', '1.5.26', false],
  ['2026.05.01', '2026.05.01', false],
  ['5. März 2026', '5. März 2026', false],
  ['', '', false],
];

const UHRZEIT = [
  ['9:05', '09:05', true],
  ['9:05:30', '09:05:30', true],
  [' 7:45 ', '07:45', true],
  ['09:05', '09:05', false],
  ['23:59:59', '23:59:59', false],
  ['9:5', '9:5', false],
  ['9:75', '9:75', false],
  ['9.05', '9.05', false],
  ['9:05 Uhr', '9:05 Uhr', false],
  ['', '', false],
];

const WAHRHEITSWERT = [
  ...WAHR_WOERTER.map((w) => [w, 'x', true]),
  ...FALSCH_WOERTER.map((w) => [w, '', true]),
  ['JA', 'x', true],
  ['Nein', '', true],
  ['TRUE', 'x', true],
  ['Sí', 'x', true],
  ['  ja ', 'x', true],
  ['x', 'x', false],
  ['X', 'X', false],
  [' x ', 'x', false],
  ['', '', false],
  ['vielleicht', 'vielleicht', false],
  ['2', '2', false],
  ['wahr!', 'wahr!', false],
];

const FAELLE = [
  ...ZAHL_KOMMA.map(([r, w, u]) => ['number', r, { zahlSchreibweise: 'komma' }, w, u]),
  ...ZAHL_PUNKT.map(([r, w, u]) => ['number', r, { zahlSchreibweise: 'punkt' }, w, u]),
  ...DATUM.map(([r, w, u]) => ['date', r, {}, w, u]),
  ...UHRZEIT.map(([r, w, u]) => ['time', r, {}, w, u]),
  ...WAHRHEITSWERT.map(([r, w, u]) => ['boolean', r, {}, w, u]),
];

// Bewusst kalendarisch falsche Datums-Werte: umgeschrieben, aber danach an der
// Schreib-Schnittstelle abzuweisen.
const KALENDARISCH_FALSCH = ['2026-02-31'];

describe('Umschreiber je Feld-Typ (4T-002636)', () => {
  it.each(FAELLE)(
    '%s %j (%j) wird %j, umgeschrieben %s',
    (typ, roh, angaben, wert, umgeschrieben) => {
      expect(schreibeUm(typ, roh, angaben)).toEqual({ wert, umgeschrieben });
    },
  );

  it('lässt Text und mehrzeiligen Text mit umgebenden Leerzeichen unverändert', () => {
    for (const typ of ['string', 'multiline']) {
      for (const roh of ['  1,5  ', ' 05.03.2026', 'ja ', '\tZeile 1\nZeile 2  ']) {
        expect(schreibeUm(typ, roh, { zahlSchreibweise: 'komma' })).toEqual({
          wert: roh,
          umgeschrieben: false,
        });
      }
    }
  });

  it('lässt Verweise und unbekannte Typen unverändert', () => {
    for (const typ of ['link', 'record', 'unbekannt', undefined]) {
      expect(schreibeUm(typ, ' 1,5 ', { zahlSchreibweise: 'komma' })).toEqual({
        wert: ' 1,5 ',
        umgeschrieben: false,
      });
    }
  });

  it('lässt eine Zahl ohne gültige Schreibweise stehen, getrimmt', () => {
    for (const angaben of [undefined, null, {}, { zahlSchreibweise: 'region' }]) {
      expect(schreibeUm('number', ' 1,5 ', angaben)).toEqual({ wert: '1,5', umgeschrieben: false });
    }
  });

  it('wirft bei keinem Rohwert und gibt Nicht-Text unverändert zurück', () => {
    const typen = ['string', 'multiline', 'link', 'number', 'date', 'time', 'boolean', 'x'];
    for (const typ of typen) {
      for (const roh of [null, undefined, 15, true, {}, ['1,5']]) {
        expect(() => schreibeUm(typ, roh, { zahlSchreibweise: 'komma' })).not.toThrow();
        expect(schreibeUm(typ, roh, { zahlSchreibweise: 'komma' })).toEqual({
          wert: roh,
          umgeschrieben: false,
        });
      }
    }
  });

  it('bringt jeden umgeschriebenen Wert in die Speicher-Schreibweise', () => {
    // Gegenprobe gegen die Prüfung der Schreib-Schnittstelle.
    let geprueft = 0;
    for (const [typ, roh, angaben] of FAELLE) {
      const { wert, umgeschrieben } = schreibeUm(typ, roh, angaben);
      if (!umgeschrieben || KALENDARISCH_FALSCH.includes(wert)) continue;
      expect(zellWert(typ, wert).error, `${typ} ${roh} -> ${wert}`).toBeNull();
      geprueft += 1;
    }
    expect(geprueft).toBeGreaterThan(30);
  });

  it('lässt den kalendarisch falschen Wert an der Prüfung scheitern', () => {
    const { wert } = schreibeUm('date', '31.02.2026', {});
    expect(zellWert('date', wert).error).toBe('invalidDate');
  });
});

describe('Erkennung der Zahlen-Schreibweise je Datei (4T-002636)', () => {
  const FAELLE_ERKENNUNG = [
    ['Dezimalkomma', ['1,5', '12,25', '1,2345'], { schreibweise: 'komma', komma: 3, punkt: 0 }],
    ['Komma mit Tausender-Punkten', ['1.234,5'], { schreibweise: 'komma', komma: 1, punkt: 0 }],
    ['Dezimalpunkt', ['1.5', '12.25', '1.2345'], { schreibweise: 'punkt', komma: 0, punkt: 3 }],
    ['Punkt mit Tausender-Kommas', ['1,234.5'], { schreibweise: 'punkt', komma: 0, punkt: 1 }],
    ['nur ganze Zahlen', ['1', '42', '-7'], { schreibweise: null, komma: 0, punkt: 0 }],
    [
      'reine Tausender-Muster',
      ['1.234', '1,234', '1.234.567'],
      { schreibweise: null, komma: 0, punkt: 0 },
    ],
    ['widersprüchliche Zellen', ['1,5', '2.5'], { schreibweise: null, komma: 1, punkt: 1 }],
    [
      'Hinweis neben ganzen Zahlen',
      ['1.234', '7', ' 3,5 '],
      { schreibweise: 'komma', komma: 1, punkt: 0 },
    ],
    [
      'leere und fremde Zellen',
      ['', '   ', 'abc', '1,2,3', '+1,5', null, 3],
      { schreibweise: null, komma: 0, punkt: 0 },
    ],
    ['keine Zellen', [], { schreibweise: null, komma: 0, punkt: 0 }],
    // 4T-002675: Eine führende Null macht aus dem Tausender-Muster einen Hinweis.
    ['0.125 gibt Hinweis Punkt', ['0.125'], { schreibweise: 'punkt', komma: 0, punkt: 1 }],
    ['0,125 gibt Hinweis Komma', ['0,125'], { schreibweise: 'komma', komma: 1, punkt: 0 }],
    ['0.125 neben 1.234', ['0.125', '1.234'], { schreibweise: 'punkt', komma: 0, punkt: 1 }],
  ];

  it.each(FAELLE_ERKENNUNG)('%s', (_name, werte, erwartet) => {
    expect(erkenneZahlSchreibweise(werte)).toEqual(erwartet);
  });

  it('wirft nicht bei fehlender Liste', () => {
    for (const werte of [undefined, null, '1,5', 5]) {
      expect(erkenneZahlSchreibweise(werte)).toEqual({ schreibweise: null, komma: 0, punkt: 0 });
    }
  });
});
