// 4T-002633 (Epic 3E-000268, Story 4S-001206, AK4, Entscheidung F12 A): das
// Schutz-Zeichen gegen Formeln in beiden Richtungen.
//
// Zusicherung: entschützen(schützen(w)) === w für jeden Wert w. Geprüft an
// der Tafel der Ränder und über alle kurzen Werte aus einem Alphabet, das jede
// Kombination von Hochkomma, Auslöser und gewöhnlichem Zeichen enthält.
import { describe, it, expect } from 'vitest';
import {
  protectCell,
  unprotectCell,
  protectCellUnlessValid,
} from '../../src/shared/csv/csv-formula-guard.js';

// [Wert, geschützte Form]
const SCHUTZ_RAENDER = [
  ['=SUMME(A1)', "'=SUMME(A1)"],
  ['+49 61 123', "'+49 61 123"],
  ['-5', "'-5"],
  ['@Anna', "'@Anna"],
  ['\tTab', "'\tTab"],
  ['\rWagen', "'\rWagen"],
  ["'=x", "''=x"],
  ["''=x", "'''=x"],
  ['Anna', 'Anna'],
  ["'Anna", "'Anna"],
  ["''", "''"],
  ["'", "'"],
  ['', ''],
  [' =x', ' =x'],
  ['a=b', 'a=b'],
  ['Größe', 'Größe'],
];

describe('Schutz-Zeichen: Tafel der Ränder (AK4)', () => {
  it.each(SCHUTZ_RAENDER)('schützt %j zu %j und nimmt den Schutz wieder ab', (wert, geschuetzt) => {
    expect(protectCell(wert)).toBe(geschuetzt);
    expect(unprotectCell(geschuetzt)).toBe(wert);
  });

  it('nimmt einem ungeschützten Wert nichts ab', () => {
    expect(unprotectCell('Anna')).toBe('Anna');
    expect(unprotectCell("'Anna")).toBe("'Anna");
    expect(unprotectCell("'")).toBe("'");
  });

  it('entschützt eine fremde Datei mit Hochkomma vor einem Auslöser', () => {
    expect(unprotectCell("'=A1")).toBe('=A1');
  });
});

describe('Schutz-Zeichen: Rundlauf über alle kurzen Werte (AK4)', () => {
  it('entschützen(schützen(w)) ist w für jeden Wert bis Länge 4', () => {
    const alphabet = ["'", '=', '+', '-', '@', '\t', '\r', 'a', ' '];
    let werte = [''];
    let alle = [''];
    for (let laenge = 1; laenge <= 4; laenge += 1) {
      werte = werte.flatMap((w) => alphabet.map((z) => w + z));
      alle = alle.concat(werte);
    }
    // 1 + 9 + 81 + 729 + 6561 Werte; die Schranke fängt eine leere Erzeugung.
    expect(alle.length).toBe(7381);
    const abweichend = alle.filter((w) => unprotectCell(protectCell(w)) !== w);
    expect(abweichend).toEqual([]);
  });
});

describe('Schutz-Zeichen: Vertrag', () => {
  it('bricht laut, wenn kein Text kommt', () => {
    expect(() => protectCell(5)).toThrow(TypeError);
    expect(() => unprotectCell(null)).toThrow(TypeError);
  });
});

// 4T-002688 (Sicherheits-Review, Befund 2): der Schutz mit der Gültigkeit, die
// der Aufrufer nach dem Typ bestimmt.
describe('Schutz-Zeichen: ausgenommen allein ein gültiger Wert (4T-002688)', () => {
  it('ein gültiger Wert bleibt, ein ungültiger mit Auslöser wird geschützt', () => {
    expect(protectCellUnlessValid('-5', true)).toBe('-5');
    expect(protectCellUnlessValid('-5', false)).toBe("'-5");
    expect(protectCellUnlessValid('=1', false)).toBe("'=1");
    expect(protectCellUnlessValid('12.5', false)).toBe('12.5');
  });

  it('Tabulator und Wagenrücklauf am Anfang werden auch bei gültigem Wert geschützt', () => {
    expect(protectCellUnlessValid('\t-5', true)).toBe("'\t-5");
    expect(protectCellUnlessValid('\r2026-01-02', true)).toBe("'\r2026-01-02");
  });

  it('der Rundlauf gilt auch hier, und kein Text bricht laut', () => {
    for (const w of ['-5', '\t-5', "'-5", '=x', 'x']) {
      for (const gueltig of [true, false]) {
        expect(unprotectCell(protectCellUnlessValid(w, gueltig))).toBe(w);
      }
    }
    expect(() => protectCellUnlessValid(5, true)).toThrow(TypeError);
  });
});
