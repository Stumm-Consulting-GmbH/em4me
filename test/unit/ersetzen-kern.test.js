// 4T-001526 (Epic 3E-000169): Prüffälle des geteilten Ersetzungs-Kerns.
//
// Der Kern ist geteilt, weil zwei Wege dasselbe einsetzen müssen: die Platte im
// Hauptprozess (4T-001524) und der Puffer eines offenen Reiters im
// Anzeige-Prozess (Entscheidung E5). Geprüft wird deshalb hier die REGEL, und
// nicht zweimal ihre Anwendung.
//
// Schwerpunkt sind die Rückverweise (E6, AK2) und die Offset-Disziplin: Ersetzt
// wird ausschließlich an den übergebenen Stellen, und eine Stelle, die nicht
// mehr passt, wird gemeldet statt geraten.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  baueSuchAusdruck,
  fundstellen,
  wendeErsetzungenAn,
} = require('../../src/shared/ersetzen-kern.js');

// Die Offsets, die die Suche liefern würde — hier aus demselben Kern, damit der
// Prüffall sie nicht von Hand nachrechnet und sich dabei verzählt.
function offsetsVon(text, muster, flags = 'gm') {
  return [...fundstellen(text, baueSuchAusdruck(muster, flags)).keys()];
}

describe('baueSuchAusdruck', () => {
  it('ergaenzt das fehlende g-Flag', () => {
    // Ohne g faende der Lauf immer nur den ersten Fund und liefe endlos.
    expect(baueSuchAusdruck('a', 'm').flags).toContain('g');
    // RegExp normalisiert die Reihenfolge der Flags; verglichen wird deshalb
    // die Menge und nicht die Schreibweise.
    expect([...baueSuchAusdruck('a', 'gmi').flags].sort().join('')).toBe('gim');
  });

  it('faellt ohne Flags auf gm zurueck', () => {
    expect(baueSuchAusdruck('a', '').flags).toBe('gm');
  });
});

describe('fundstellen', () => {
  it('liefert Offset und Fund-Text jeder Stelle', () => {
    const gefunden = fundstellen('ab ab', baueSuchAusdruck('ab', 'gm'));
    expect([...gefunden.entries()]).toEqual([
      [0, 'ab'],
      [3, 'ab'],
    ]);
  });

  it('bleibt bei einem Null-Breiten-Muster stehen, statt endlos zu laufen', () => {
    // ^ und $ finden nichts von Breite; ohne die Absicherung liefe die Schleife
    // ewig auf derselben Stelle.
    const gefunden = fundstellen('eins\nzwei\n', baueSuchAusdruck('^', 'gm'));
    expect(gefunden.size).toBe(0);
  });
});

describe('wendeErsetzungenAn: Auswahl der Stellen', () => {
  const text = 'Notiz eins\nzweite Notiz\ndritte Notiz\n';

  it('ersetzt ausschliesslich an den uebergebenen Stellen', () => {
    const offsets = offsetsVon(text, 'Notiz');
    expect(offsets).toHaveLength(3);
    const erg = wendeErsetzungenAn(text, [offsets[0], offsets[2]], {
      muster: 'Notiz',
      flags: 'gm',
      ersetzung: 'Merk',
      regexModus: false,
    });
    expect(erg.ok).toBe(true);
    expect(erg.anzahl).toBe(2);
    expect(erg.text).toBe('Merk eins\nzweite Notiz\ndritte Merk\n');
  });

  it('nimmt die Stellen in beliebiger Reihenfolge und doppelt entgegen', () => {
    const offsets = offsetsVon(text, 'Notiz');
    const erg = wendeErsetzungenAn(text, [offsets[2], offsets[0], offsets[0]], {
      muster: 'Notiz',
      flags: 'gm',
      ersetzung: 'Merk',
      regexModus: false,
    });
    expect(erg.ok).toBe(true);
    // Zweimal dieselbe Stelle ist eine Stelle, nicht zwei Ersetzungen.
    expect(erg.anzahl).toBe(2);
    expect(erg.text).toBe('Merk eins\nzweite Notiz\ndritte Merk\n');
  });

  it('meldet eine Stelle, an der kein Fund beginnt', () => {
    const erg = wendeErsetzungenAn(text, [3], {
      muster: 'Notiz',
      flags: 'gm',
      ersetzung: 'Merk',
      regexModus: false,
    });
    expect(erg).toEqual({ ok: false, grund: 'offsetUngueltig' });
  });

  it('meldet ein unbrauchbares Muster, statt still nichts zu tun', () => {
    const erg = wendeErsetzungenAn(text, [0], {
      muster: '(unvollstaendig',
      flags: 'gm',
      ersetzung: 'x',
      regexModus: false,
    });
    expect(erg.ok).toBe(false);
    expect(erg.grund).toBe('muster');
  });

  it('laesst einen Text ohne Stellen unveraendert', () => {
    const erg = wendeErsetzungenAn(text, [], {
      muster: 'Notiz',
      flags: 'gm',
      ersetzung: 'Merk',
      regexModus: false,
    });
    expect(erg.ok).toBe(true);
    expect(erg.text).toBe(text);
    expect(erg.anzahl).toBe(0);
  });
});

describe('wendeErsetzungenAn: Rueckverweise (AK2, Entscheidung E6)', () => {
  it('setzt die Klammer-Gruppen im Regex-Modus ein', () => {
    const text = 'A-Notiz und B-Notiz\n';
    const offsets = offsetsVon(text, '(\\w+)-Notiz');
    const erg = wendeErsetzungenAn(text, offsets, {
      muster: '(\\w+)-Notiz',
      flags: 'gm',
      ersetzung: 'Notiz-$1',
      regexModus: true,
    });
    expect(erg.text).toBe('Notiz-A und Notiz-B\n');
  });

  it('setzt bei einer Gruppe ins Leere Leertext ein, statt abzubrechen', () => {
    // $2 gibt es nicht. String.replace laesst den Rueckverweis dann woertlich
    // stehen — genau das ist der Fall, den AK2 als «bricht nicht ab» meint:
    // Der Lauf geht weiter und die uebrigen Stellen werden ersetzt.
    const text = 'A-Notiz und B-Notiz\n';
    const offsets = offsetsVon(text, '(\\w+)-Notiz');
    const erg = wendeErsetzungenAn(text, offsets, {
      muster: '(\\w+)-Notiz',
      flags: 'gm',
      ersetzung: '$1$2',
      regexModus: true,
    });
    expect(erg.ok).toBe(true);
    expect(erg.anzahl).toBe(2);
    // Beide Stellen sind ersetzt; die leere Gruppe hat den Lauf nicht gestoppt.
    expect(erg.text).not.toContain('Notiz');
  });

  it('nimmt den Ersetzungs-Text ohne Regex-Modus woertlich', () => {
    const text = 'A-Notiz\n';
    const offsets = offsetsVon(text, '(\\w+)-Notiz');
    const erg = wendeErsetzungenAn(text, offsets, {
      muster: '(\\w+)-Notiz',
      flags: 'gm',
      ersetzung: 'Notiz-$1',
      regexModus: false,
    });
    expect(erg.text).toBe('Notiz-$1\n');
  });
});

describe('wendeErsetzungenAn: Datei-Form', () => {
  it('ruehrt BOM und Windows-Zeilenenden nicht an', () => {
    // Die Offsets zaehlen ueber den ROHEN Text; dadurch bleiben beide von
    // selbst erhalten, ohne dass der Kern sie kennen muesste.
    const text = '﻿Notiz eins\r\nzweite Notiz\r\n';
    const offsets = offsetsVon(text, 'Notiz');
    const erg = wendeErsetzungenAn(text, offsets, {
      muster: 'Notiz',
      flags: 'gm',
      ersetzung: 'Merk',
      regexModus: false,
    });
    expect(erg.text).toBe('﻿Merk eins\r\nzweite Merk\r\n');
  });
});

// 4T-002003 (Epic 3E-000307): Ersetzungs-Text je Fundstelle. Das Sichern von
// Kalender-Werten beim Nachtragen einer Epoche schreibt jeden Wert in seine
// eigene Schreibweise; der Kern nimmt dafür je Offset einen Text entgegen und
// prüft weiterhin, dass an jedem Offset ein Fund des Musters beginnt.
describe('wendeErsetzungenAn: Text je Fundstelle (4T-002003)', () => {
  const text = 'A @{K: 1} B @{K: 22} C @{K: 333}\n';
  const opts = { muster: '(?<!@)@\\{[^{}\\n]*\\}', flags: 'g', ersetzung: '', regexModus: false };
  const offsets = offsetsVon(text, opts.muster, opts.flags);

  it('setzt an jeder Stelle ihren eigenen Text ein', () => {
    expect(offsets).toHaveLength(3);
    const erg = wendeErsetzungenAn(text, offsets, opts, ['@{K: eins}', '@{K: zwei}', '@{K: drei}']);
    expect(erg).toEqual({ ok: true, text: 'A @{K: eins} B @{K: zwei} C @{K: drei}\n', anzahl: 3 });
  });

  it('hält die Zuordnung, wenn die Offsets unsortiert und doppelt kommen', () => {
    const erg = wendeErsetzungenAn(text, [offsets[2], offsets[0], offsets[2]], opts, [
      '@{K: drei}',
      '@{K: eins}',
      '@{K: drei}',
    ]);
    expect(erg).toEqual({ ok: true, text: 'A @{K: eins} B @{K: 22} C @{K: drei}\n', anzahl: 2 });
  });

  it('nimmt `$` im Text wörtlich, auch mit eingeschaltetem Regex-Modus', () => {
    const erg = wendeErsetzungenAn(text, [offsets[0]], { ...opts, regexModus: true }, ['$1 $&']);
    expect(erg.text).toBe('A $1 $& B @{K: 22} C @{K: 333}\n');
  });

  it('weist einen mehrdeutigen Auftrag ab, statt zu raten', () => {
    const fehler = { ok: false, grund: 'offsetUngueltig' };
    // Ungleiche Länge.
    expect(wendeErsetzungenAn(text, offsets, opts, ['x', 'y'])).toEqual(fehler);
    // Ein Nicht-Text.
    expect(wendeErsetzungenAn(text, [offsets[0]], opts, [7])).toEqual(fehler);
    expect(wendeErsetzungenAn(text, [offsets[0]], opts, null)).toEqual(fehler);
    // Derselbe Offset mit zwei verschiedenen Texten.
    expect(wendeErsetzungenAn(text, [offsets[0], offsets[0]], opts, ['x', 'y'])).toEqual(fehler);
    // Am Offset beginnt kein Fund des Musters.
    expect(wendeErsetzungenAn(text, [offsets[0] + 1], opts, ['x'])).toEqual(fehler);
  });

  it('verhält sich ohne viertes Argument wie bisher', () => {
    const erg = wendeErsetzungenAn(text, offsets, { ...opts, ersetzung: '@{K: gleich}' });
    expect(erg.text).toBe('A @{K: gleich} B @{K: gleich} C @{K: gleich}\n');
  });
});

// 4T-003138 (Story 4S-000891, AK11): Im Regex-Modus läuft der Ausdruck an der
// Fundstelle am ganzen Text, und der Kern wertet den Ersetzungs-Text selbst
// aus. Die Vergleichs-Fälle halten fest, dass diese Auswertung dieselbe ist wie
// die der Sprache (String.replace am ganzen Text); sie sind vor und nach der
// Behebung grün. Die Fälle mit Blick nach vorn und hinten und die Fälle mit
// Sperre waren vorher rot.
describe('wendeErsetzungenAn: Auswertung des Ersetzungs-Texts wie die Sprache (4T-003138)', () => {
  const zwoelf = '(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)(l)';
  const faelle = [
    ['Dollar-Paar', 'ab ab', '(a)(b)', '$$1'],
    ['ganzer Treffer', 'ab ab', '(a)(b)', '[$&]'],
    ['einstellige Gruppe', 'ab ab', '(a)(b)', '$2$1'],
    ['zweistellig geschriebene Gruppe', 'ab ab', '(a)(b)', '$02$01'],
    ['zweistellige Nummer bei weniger Gruppen', 'ab ab', '(a)(b)', '$10$23'],
    ['zweistellige Nummer bei zwölf Gruppen', 'abcdefghijkl', zwoelf, '$12$11$1'],
    ['Gruppe null', 'ab ab', '(a)(b)', '$0$00'],
    ['Gruppe über der Anzahl', 'ab ab', '(a)(b)', '$3$9'],
    ['benannte Gruppe', 'ab ab', '(?<x>a)(?<y>b)', '$<y>$<x>'],
    ['unbekannter Name', 'ab ab', '(?<x>a)(?<y>b)', '[$<z>]'],
    ['unvollständige Schreibweise des Namens', 'ab ab', '(?<x>a)(?<y>b)', '$<x'],
    ['Namens-Schreibweise ohne benannte Gruppen', 'ab ab', '(a)(b)', '$<x>'],
    ['Dollar am Ende', 'ab ab', '(a)(b)', 'x$'],
    ['Dollar vor anderem Zeichen', 'ab ab', '(a)(b)', '$x$ $'],
    ['nicht beteiligte Gruppe', 'a b', '(a)|(b)', '[$1|$2]'],
  ];
  for (const [name, text, muster, ersetzung] of faelle) {
    it(`${name}: ${ersetzung}`, () => {
      const erg = wendeErsetzungenAn(text, offsetsVon(text, muster), {
        muster,
        flags: 'gm',
        ersetzung,
        regexModus: true,
      });
      expect(erg.ok).toBe(true);
      expect(erg.text).toBe(text.replace(new RegExp(muster, 'gm'), ersetzung));
    });
  }

  it('lässt die Rückverweise auf den Text vor und hinter dem Treffer leer', () => {
    const text = 'vor ab nach';
    const erg = wendeErsetzungenAn(text, offsetsVon(text, 'ab'), {
      muster: 'ab',
      flags: 'gm',
      ersetzung: "[$`|$'|$&]",
      regexModus: true,
    });
    expect(erg.text).toBe('vor [||ab] nach');
  });

  it('ersetzt mit Blick nach vorn und nach hinten, statt nur zu zählen', () => {
    const text = 'Wort Ende, Wort Mitte\n';
    for (const [muster, soll] of [
      ['Wort(?= Ende)', 'X Ende, Wort Mitte\n'],
      ['(?<=, )Wort', 'Wort Ende, X Mitte\n'],
      ['\\bEnde\\b', 'Wort X, Wort Mitte\n'],
    ]) {
      const erg = wendeErsetzungenAn(text, offsetsVon(text, muster), {
        muster,
        flags: 'gm',
        ersetzung: 'X',
        regexModus: true,
      });
      expect(erg).toEqual({ ok: true, text: soll, anzahl: 1 });
    }
  });
});

// Der Puffer-Weg (search-ersetzen.js) und der Weg der Platte (area-replace.js)
// teilen Kern und Schutz; geprüft wird hier die Regel mit einer von Hand
// gebauten Sperre, an der echten Strecke in
// bereichssuche-ohne-kommentare.test.js.
describe('wendeErsetzungenAn: Rückverweis und Zeilenumbruch an gesperrten Stellen (4T-003138)', () => {
  const { kommentarSchutzAus } = require('../../src/shared/ersetzen-kern.js');
  const P = '%'.repeat(2);

  // Leert die Kommentare eines Textes wie comments-geleert.js: jedes Zeichen von
  // Marker zu Marker außer den Zeilenumbrüchen wird `\u0000`, die Umbrüche
  // darin kommen als gesperrte Stellen zurück.
  function sperre(roh) {
    let leer = '';
    const umbrueche = [];
    let innen = false;
    for (let i = 0; i < roh.length; i++) {
      const marker = roh.startsWith(P, i);
      if (marker && !innen) innen = true;
      else if (marker) {
        leer += '\u0000\u0000';
        i += 1;
        innen = false;
        continue;
      }
      const umbruch = roh[i] === '\n' || roh[i] === '\r';
      if (innen && umbruch) umbrueche.push(i);
      leer += innen && !umbruch ? '\u0000' : roh[i];
    }
    return kommentarSchutzAus(roh, leer, umbrueche);
  }

  function ersetze(roh, muster, ersetzung) {
    const schutz = sperre(roh);
    const offsets = offsetsVon(schutz.suchText, muster);
    return wendeErsetzungenAn(roh, offsets, {
      muster,
      flags: 'gm',
      ersetzung,
      regexModus: true,
      ...schutz,
    });
  }

  it('setzt über den ganzen Treffer nur sichtbaren Text ein', () => {
    const erg = ersetze(`Wort${P}geheim${P} Ende\n`, 'Wort.*Ende', '[$&]');
    expect(erg.text).toBe(`[Wort Ende]${P}geheim${P}\n`);
  });

  it('setzt über nummerierte und benannte Gruppen nur sichtbaren Text ein', () => {
    const roh = `Wort${P}geheim${P} Ende\n`;
    const soll = `Wort Ende${P}geheim${P}\n`;
    expect(ersetze(roh, '(Wort)(.*)(Ende)', '$1$2$3').text).toBe(soll);
    expect(ersetze(roh, '(?<a>Wort)(?<b>.*)(?<c>Ende)', '$<a>$<b>$<c>').text).toBe(soll);
  });

  it('hält den Zeilenumbruch in einem Kommentar, über den der Treffer reicht', () => {
    const erg = ersetze(`X${P}a\nb${P}Y\n`, 'X[^]*?Y', 'Z');
    expect(erg.text).toBe(`Z${P}a\nb${P}\n`);
  });

  it('lässt einen Treffer ganz im Kommentar über einen Zeilenumbruch unverändert', () => {
    const roh = `x${P}a \r\n b${P}y`;
    const erg = ersetze(roh, '\\s+', '_');
    expect(erg.text).toBe(roh);
    expect(erg.anzahl).toBe(1);
  });

  it('lässt einen Zeilenumbruch zwischen zwei Kommentaren frei', () => {
    const erg = ersetze(`${P}a${P}\n${P}b${P}`, '\\s+', '_');
    expect(erg.text).toBe(`${P}a${P}_${P}b${P}`);
  });
});
