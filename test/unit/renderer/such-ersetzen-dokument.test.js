// @vitest-environment jsdom
// 4T-003207 (Bündel 3E-000494): Ersetzen im offenen Dokument mit regulärem
// Ausdruck.
//
// Der Fehler: Vor dem Ersetzen wurde der Ausdruck auf den herausgelösten Fund
// allein angewandt. Ein Blick nach vorn oder hinten und eine Wortgrenze am
// Rand sahen dort den Nachbartext nicht mehr; die Prüfung scheiterte, der
// Treffer blieb stehen, und «Alle ersetzen» brach ohne Meldung ganz ab. Ein
// Ausdruck, der auch leeren Text trifft (\d*), setzte den Ersatz am Fund
// zweimal ein.
//
// Geprüft wird die reine Regel (ersetzungenAmOrt im geteilten Kern, von
// search.js mit dem Ausdruck der Suche aufgerufen) am ganzen Text, mit den
// Treffern, die die Dokument-Suche liefern würde. Die Treffer kommen aus
// fundstellen des Kerns, der dieselbe Schleife wie die Suche fährt, damit kein
// Prüffall Offsets von Hand nachrechnet.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import './api-stub.js';

const require = createRequire(import.meta.url);
const {
  fundstellen,
  ersetzungenAmOrt: kernErsetzungen,
} = require('../../../src/shared/ersetzen-kern.js');

const { buildRegex } = await import('../../../src/renderer/modules/search/search.js');

function einstellungen(query, replacement, zusatz = {}) {
  return { query, replacement, useRegex: true, caseSensitive: false, ...zusatz };
}

// Derselbe Ausdruck wie in der Dokument-Suche.
const ausdruck = (e) => buildRegex(e.query, e.useRegex, e.caseSensitive);

// Der Aufruf wie in search.js (ersetzungenImDokument).
function ersetzungenAmOrt(text, treffer, e) {
  return kernErsetzungen(text, treffer, ausdruck(e), e.replacement, e.useRegex);
}

// Einzelnes «Ersetzen»: ein Treffer, dessen Ersatz oder null.
function ersatzAmOrt(text, from, to, e) {
  const changes = ersetzungenAmOrt(text, [{ from, to }], e);
  return changes ? changes[0].insert : null;
}

// Die Treffer der Dokument-Suche, Null-Breiten-Treffer übersprungen.
function trefferDerSuche(text, e) {
  return [...fundstellen(text, ausdruck(e))].map(([from, wort]) => ({
    from,
    to: from + wort.length,
  }));
}

// Wendet die Änderungen so an, wie die eine Transaktion im Editor es tut.
function anwenden(text, changes) {
  let aus = text;
  for (const c of changes) aus = aus.slice(0, c.from) + c.insert + aus.slice(c.to);
  return aus;
}

function alleErsetzen(text, e) {
  const changes = ersetzungenAmOrt(text, trefferDerSuche(text, e), e);
  return { changes, ergebnis: changes ? anwenden(text, changes) : null };
}

describe('Ersetzen im Dokument am ganzen Text (4T-003207)', () => {
  it('Fall 1: Blick nach vorn ersetzt den gezeigten Treffer (AK1)', () => {
    const text = 'foobar foobaz';
    const e = einstellungen('foo(?=bar)', 'X');
    const treffer = trefferDerSuche(text, e);
    expect(treffer).toEqual([{ from: 0, to: 3 }]);
    // Einzelnes «Ersetzen»
    expect(ersatzAmOrt(text, 0, 3, e)).toBe('X');
    // «Alle ersetzen»: nur die erste Stelle, die zweite ist kein Treffer.
    expect(alleErsetzen(text, e).ergebnis).toBe('Xbar foobaz');
  });

  it('Fall 2: Blick nach hinten ersetzt den gezeigten Treffer (AK1)', () => {
    const text = 'ab cb';
    const e = einstellungen('(?<=a)b', 'X');
    expect(trefferDerSuche(text, e)).toEqual([{ from: 1, to: 2 }]);
    expect(ersatzAmOrt(text, 1, 2, e)).toBe('X');
    expect(alleErsetzen(text, e).ergebnis).toBe('aX cb');
  });

  it('Fall 3: Wortgrenze am Rand neben einem Satzzeichen (AK2)', () => {
    // \b-\b trifft nur den Bindestrich im Wort: Beide Wortgrenzen liegen am
    // Rand des Treffers und brauchen den Buchstaben daneben.
    const text = 'Wort-Teil - frei';
    const e = einstellungen('\\b-\\b', '_');
    expect(trefferDerSuche(text, e)).toEqual([{ from: 4, to: 5 }]);
    expect(ersatzAmOrt(text, 4, 5, e)).toBe('_');
    expect(alleErsetzen(text, e).ergebnis).toBe('Wort_Teil - frei');
    // Gegenstück \B-: Die Nicht-Wortgrenze vor dem Strich gilt nur am
    // freistehenden Bindestrich; der im Wort bleibt stehen.
    const e2 = einstellungen('\\B-', '|');
    expect(trefferDerSuche(text, e2)).toEqual([{ from: 10, to: 11 }]);
    expect(alleErsetzen(text, e2).ergebnis).toBe('Wort-Teil | frei');
  });

  it('Fall 3b: Wortgrenze am Treffer-Ende vor einem Satzzeichen (AK2)', () => {
    const text = 'Ende. Endet.';
    const e = einstellungen('Ende\\b', 'Schluss');
    expect(trefferDerSuche(text, e)).toEqual([{ from: 0, to: 4 }]);
    expect(alleErsetzen(text, e).ergebnis).toBe('Schluss. Endet.');
  });

  it('Fall 4: Ausdruck mit leerem Treffer setzt den Ersatz einmal ein (AK3)', () => {
    const text = '123';
    const e = einstellungen('\\d*', 'X');
    expect(trefferDerSuche(text, e)).toEqual([{ from: 0, to: 3 }]);
    expect(ersatzAmOrt(text, 0, 3, e)).toBe('X');
    expect(alleErsetzen(text, e).ergebnis).toBe('X');
  });

  it('Fall 5: «Alle ersetzen» ersetzt Blick- und gewöhnlichen Treffer und zählt zwei (AK4)', () => {
    const text = 'foobar und foo.';
    // Der erste Treffer prüft den Nachbartext, der zweite nicht.
    const e = einstellungen('foo(?=bar)|foo(?=\\.)', 'X');
    const { changes, ergebnis } = alleErsetzen(text, e);
    expect(changes).toHaveLength(2);
    expect(ergebnis).toBe('Xbar und X.');
  });

  it('meldet einen Treffer, dessen Text sich seit der Suche geändert hat (R5-01)', () => {
    const e = einstellungen('foo(?=bar)', 'X');
    // Die Suche lief auf «foobar», der Text ist inzwischen «foobaz».
    expect(ersatzAmOrt('foobaz', 0, 3, e)).toBeNull();
    expect(ersetzungenAmOrt('foobaz', [{ from: 0, to: 3 }], e)).toBeNull();
    // Ein Treffer, der an der Stelle nur kürzer passt, ist ebenfalls veraltet.
    expect(ersatzAmOrt('ab', 0, 3, einstellungen('a\\w*', 'X'))).toBeNull();
  });

  describe('Fall 6: jede Ersetzung gleicht String.prototype.replace am ganzen Text (AK5)', () => {
    // Nur Ausdrücke ohne leere Treffer: Die Suche zeigt leere Treffer nicht,
    // String.replace ersetzt sie dagegen. $` und $' bleiben außen vor; sie
    // setzen nach Entscheidung E5 des Kerns bewusst Leertext ein.
    const faelle = [
      ['foobar foobaz', 'foo(?=bar)', 'X'],
      ['ab cb ab', '(?<=a)b', '[$&]'],
      ['Wort-Teil und Teil-Wort', '(\\w+)-(\\w+)', '$2-$1'],
      ['2026-12-16 und 2025-01-02', '(?<j>\\d{4})-(?<m>\\d\\d)-(?<t>\\d\\d)', '$<t>.$<m>.$<j>'],
      ['Ende. Endet. Ende', 'Ende\\b', '$&!'],
      ['a1 b22 c333', '\\d+', '#$$'],
      ['Zeile eins\nZeile zwei', '^Zeile', '-$&-'],
      ['abc', '(a)(b)(c)', '$3$12$2'],
    ];
    for (const [text, muster, ersetzung] of faelle) {
      it(`${muster} → ${ersetzung}`, () => {
        const e = einstellungen(muster, ersetzung);
        const erwartet = text.replace(buildRegex(muster, true, false), ersetzung);
        expect(alleErsetzen(text, e).ergebnis).toBe(erwartet);
      });
    }
  });

  describe('ohne Ausdrucks-Deutung unverändert (AK6)', () => {
    it('setzt den Ersetzungs-Text wörtlich ein, auch mit $-Zeichen', () => {
      const text = 'a.b a.b';
      const e = einstellungen('a.b', '$&$1', { useRegex: false });
      expect(alleErsetzen(text, e).ergebnis).toBe('$&$1 $&$1');
    });

    it('trifft Sonderzeichen wörtlich und nicht als Ausdruck', () => {
      const text = 'axb a.b';
      const e = einstellungen('a.b', 'X', { useRegex: false });
      expect(trefferDerSuche(text, e)).toEqual([{ from: 4, to: 7 }]);
      expect(alleErsetzen(text, e).ergebnis).toBe('axb X');
    });

    it('achtet auf Groß- und Kleinschreibung nur, wenn eingeschaltet', () => {
      const text = 'Haus haus';
      expect(alleErsetzen(text, einstellungen('haus', 'X', { useRegex: false })).ergebnis).toBe(
        'X X',
      );
      expect(
        alleErsetzen(text, einstellungen('haus', 'X', { useRegex: false, caseSensitive: true }))
          .ergebnis,
      ).toBe('Haus X');
    });
  });
});
