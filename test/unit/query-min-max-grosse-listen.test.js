// 4T-003264: `min` und `max` der Abfrage-Sprache über sehr lange Listen. Die
// Werte standen gespreizt in einem einzigen Aufruf; ab rund 125 000 Werten
// brach er mit «Maximum call stack size exceeded» ab. Eigene Datei, weil
// `perspective-query-eval.test.js` an ihrem Zeilen-Budget liegt.
import { describe, it, expect } from 'vitest';
import { FUNCTIONS } from '../../src/shared/query/query-functions.js';

const rechne = (name, liste) => FUNCTIONS.get(name).fn([liste]);

describe('min und max der Abfrage-Sprache (4T-003264)', () => {
  it('liefern über 200 000 Werte den kleinsten und den größten', () => {
    const werte = Array.from({ length: 200_000 }, (_, i) => (i % 1000) - 500);
    werte[123_456] = -7000;
    werte[199_999] = 9000;
    expect(rechne('min', werte)).toBe(-7000);
    expect(rechne('max', werte)).toBe(9000);
  });

  it.each([
    ['ein einzelner Wert ohne Liste', 4, 4, 4],
    ['eine Liste mit einem Wert', [4], 4, 4],
    ['negative Werte und Kommazahlen', [-2.5, 0, 1.25], -2.5, 1.25],
    ['Text zwischen Zahlen', ['kein Wert', 7, 3], 3, 7],
    ['leere Liste', [], null, null],
    ['Liste ohne Zahl', ['a', 'b'], null, null],
    ['fehlender Wert', null, null, null],
  ])('wie bisher: %s', (_name, liste, kleinster, groesster) => {
    expect(rechne('min', liste)).toBe(kleinster);
    expect(rechne('max', liste)).toBe(groesster);
  });
});
