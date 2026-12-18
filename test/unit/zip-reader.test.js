// 4T-002768 (Epic 3E-000269, Entwurf E2): Unit-Tests des ZIP-Lesers für
// Archive fremder Herkunft. Rundlauf mit dem Schreiber, jede Abweisung aus E2
// an einem gezielt veränderten Byte-Feld, die Grenzen am Verzeichnis vor jedem
// Entpacken, die Entpack-Grenze und die Prüfsumme CRC-32.
//
// Die feindlichen Archive entstehen aus einem Archiv des Schreibers, an dem
// einzelne Felder nach der PKWARE-Beschreibung überschrieben werden; im
// Repositorium liegt keine Binär-Datei. Jede Abweisung prüft den genauen
// Grund-Code.
import { describe, it, expect, vi } from 'vitest';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { erstelleZip } from '../../src/shared/archive/zip-writer.js';
import { oeffneZip, ZIP_GRUENDE as G } from '../../src/shared/archive/zip-reader.js';

const ZEIT = new Date(2026, 10, 21, 15, 0, 0);
const inflate = (gepackt, max) => inflateRawSync(gepackt, { maxOutputLength: Math.max(1, max) });
const GRENZEN = { eintraege: 100, eintrag: 1_000_000, gesamt: 10_000_000 };
const text = (b) => Buffer.from(b).toString('utf8');

const zip = (eintraege) => erstelleZip(eintraege, { deflate: deflateRawSync, zeitpunkt: ZEIT });
const oeffne = (bytes, grenzen = GRENZEN, inf = inflate) =>
  oeffneZip(bytes, { inflate: inf, grenzen });

const ZWEI = [
  { name: 'a.md', daten: 'Alpha Alpha Alpha' },
  { name: 'b.md', daten: 'Beta' },
];

// --------------------------------------------------- Felder des Archivs

const sicht = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const abschlussLage = (b) => b.length - 22;
function zentralLage(b, nr) {
  const s = sicht(b);
  let stelle = s.getUint32(abschlussLage(b) + 16, true);
  for (let i = 0; i < nr; i += 1) {
    const laengen = [28, 30, 32].map((feld) => s.getUint16(stelle + feld, true));
    stelle += 46 + laengen[0] + laengen[1] + laengen[2];
  }
  return stelle;
}
const lokalLage = (b, nr) => sicht(b).getUint32(zentralLage(b, nr) + 42, true);

/** Kopie mit überschriebenem Feld; `breite` 1, 2 oder 4 Bytes. */
function setze(b, stelle, wert, breite) {
  const kopie = Uint8Array.from(b);
  const s = sicht(kopie);
  if (breite === 1) s.setUint8(stelle, wert);
  else if (breite === 2) s.setUint16(stelle, wert, true);
  else s.setUint32(stelle, wert >>> 0, true);
  return kopie;
}
const setzeZentral = (b, nr, feld, wert, breite) =>
  setze(b, zentralLage(b, nr) + feld, wert, breite);
const setzeLokal = (b, nr, feld, wert, breite) => setze(b, lokalLage(b, nr) + feld, wert, breite);
const setzeAbschluss = (b, feld, wert, breite) => setze(b, abschlussLage(b) + feld, wert, breite);

/** Ersetzt die Namens-Bytes eines Eintrags in Verzeichnis und lokalem Kopf. */
function setzeName(b, nr, bytes, nurZentral = false) {
  const kopie = Uint8Array.from(b);
  kopie.set(bytes, zentralLage(kopie, nr) + 46);
  if (!nurZentral) kopie.set(bytes, lokalLage(kopie, nr) + 30);
  return kopie;
}

function grundVon(bytes, grenzen) {
  const ergebnis = oeffne(bytes, grenzen);
  return ergebnis.ok ? 'angenommen' : ergebnis.grund;
}

// -------------------------------------------------------------- Rundlauf

describe('Rundlauf mit dem Schreiber', () => {
  const bild = Uint8Array.from([137, 80, 78, 71, 0, 1, 2, 255]);
  const archiv = zip([
    { name: 'Library.md', daten: '# Bibliothek\n\nÄ Ö Ü ß €\n'.repeat(20) },
    { name: 'ordner/', daten: '', komprimieren: false },
    { name: 'ordner/Größe.md', daten: 'Größe' },
    { name: 'bild.png', daten: bild, komprimieren: false },
    { name: 'leer.md', daten: '' },
  ]);

  it('nennt die Einträge mit Größe und lässt Verzeichnis-Einträge aus', () => {
    const ergebnis = oeffne(archiv);
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.eintraege).toEqual([
      { name: 'Library.md', groesse: Buffer.byteLength('# Bibliothek\n\nÄ Ö Ü ß €\n') * 20 },
      { name: 'ordner/Größe.md', groesse: Buffer.byteLength('Größe') },
      { name: 'bild.png', groesse: 8 },
      { name: 'leer.md', groesse: 0 },
    ]);
  });

  it('entpackt jeden Eintrag unverändert, komprimiert wie gespeichert', () => {
    const { entpacke } = oeffne(archiv);
    expect(text(entpacke('Library.md').daten)).toBe('# Bibliothek\n\nÄ Ö Ü ß €\n'.repeat(20));
    expect(text(entpacke('ordner/Größe.md').daten)).toBe('Größe');
    expect([...entpacke('bild.png').daten]).toEqual([...bild]);
    expect(entpacke('leer.md')).toMatchObject({ ok: true, daten: { length: 0 } });
  });

  it('meldet einen Eintrag, den es nicht gibt, auch einen Verzeichnis-Eintrag', () => {
    const { entpacke } = oeffne(archiv);
    expect(entpacke('fehlt.md')).toEqual({
      ok: false,
      grund: G.eintragFehlt,
      einzelheit: 'fehlt.md',
    });
    expect(entpacke('ordner/').grund).toBe(G.eintragFehlt);
  });

  it('nimmt ein leeres Archiv an', () => {
    expect(oeffne(zip([]))).toMatchObject({ ok: true, eintraege: [] });
  });
});

describe('Archive fremder Packer', () => {
  it('nimmt einen Archiv-Kommentar an', () => {
    const roh = zip(ZWEI);
    // Die Signatur steht vorn im Kommentar, mehr als 22 Bytes vor dem Ende: Ein
    // Leser, der die Kommentar-Länge nicht prüft, hielte sie für den Abschluss.
    const kommentar = new TextEncoder().encode(
      'PK\u0005\u0006 Kommentar eines fremden Packers mit Signatur darin',
    );
    const mit = new Uint8Array(roh.length + kommentar.length);
    mit.set(roh);
    mit.set(kommentar, roh.length);
    sicht(mit).setUint16(roh.length - 2, kommentar.length, true);
    expect(oeffne(mit).eintraege.map((e) => e.name)).toEqual(['a.md', 'b.md']);
  });

  it('liest Größen und Prüfsumme aus dem Verzeichnis, auch bei Bit 3 und leerem lokalen Kopf', () => {
    let b = zip(ZWEI);
    b = setzeZentral(b, 0, 8, 0x0808, 2);
    b = setzeLokal(b, 0, 6, 0x0808, 2);
    for (const feld of [14, 18, 22]) b = setzeLokal(b, 0, feld, 0, 4);
    expect(text(oeffne(b).entpacke('a.md').daten)).toBe('Alpha Alpha Alpha');
  });

  it('liest ASCII-Namen ohne Bit 11 als UTF-8', () => {
    const b = setzeZentral(zip(ZWEI), 0, 8, 0, 2);
    expect(oeffne(b).ok).toBe(true);
  });
});

// ------------------------------------------------- Abweisungen (E2)

describe('Abweisung: kein Archiv oder kein lesbares Verzeichnis', () => {
  it('ohne Abschluss-Datensatz', () => {
    expect(grundVon(new Uint8Array(0))).toBe(G.keinArchiv);
    expect(grundVon(Uint8Array.from({ length: 300 }, (_x, i) => i & 0xff))).toBe(G.keinArchiv);
  });

  it('mit dem Abschluss-Datensatz vor den letzten 65 557 Bytes', () => {
    const roh = zip(ZWEI);
    const lang = new Uint8Array(roh.length + 65_536);
    lang.set(roh);
    expect(oeffne(lang)).toEqual({ ok: false, grund: G.keinArchiv, einzelheit: 'abschluss' });
  });

  it('mit einem Verzeichnis außerhalb des Archivs', () => {
    const b = setzeAbschluss(zip(ZWEI), 16, 0x00fffff0, 4);
    expect(oeffne(b)).toEqual({ ok: false, grund: G.keinArchiv, einzelheit: 'verzeichnis' });
  });

  it('mit einer zerstörten Signatur im Verzeichnis', () => {
    expect(grundVon(setzeZentral(zip(ZWEI), 1, 0, 0x12345678, 4))).toBe(G.keinArchiv);
  });

  it('mit weniger gezählten Einträgen, als das Verzeichnis trägt', () => {
    let b = setzeAbschluss(zip(ZWEI), 8, 1, 2);
    b = setzeAbschluss(b, 10, 1, 2);
    expect(oeffne(b)).toEqual({ ok: false, grund: G.keinArchiv, einzelheit: 'verzeichnis' });
  });

  it('mit einem lokalen Kopf, der dem Verzeichnis widerspricht', () => {
    const roh = zip(ZWEI);
    const anderer = setzeName(roh, 1, new TextEncoder().encode('c.md'), true);
    expect(oeffne(anderer)).toEqual({ ok: false, grund: G.keinArchiv, einzelheit: 'c.md' });
    expect(grundVon(setzeLokal(roh, 0, 8, 0, 2))).toBe(G.keinArchiv);
    expect(grundVon(setzeLokal(roh, 0, 0, 0, 4))).toBe(G.keinArchiv);
  });

  // 3E-000269 (Review): Der lokale Kopf muss ganz vor dem Verzeichnis liegen.
  // Ohne diese Prüfung läse der Leser einen Kopf am Ende des Archivs über die
  // Grenze der Daten hinaus und bräche mit einem Ausnahmefehler ab, statt
  // abzuweisen.
  it('mit einem lokalen Kopf, der in das Verzeichnis hineinreicht', () => {
    const roh = zip(ZWEI);
    const verzeichnis = zentralLage(roh, 0);
    const knapp = setzeZentral(roh, 1, 42, verzeichnis - 29, 4);
    expect(oeffne(knapp)).toEqual({ ok: false, grund: G.keinArchiv, einzelheit: 'b.md' });
    const amEnde = setzeZentral(roh, 1, 42, roh.length - 2, 4);
    expect(oeffne(amEnde)).toEqual({ ok: false, grund: G.keinArchiv, einzelheit: 'b.md' });
  });

  // 3E-000269 (Review): Die gepackten Daten müssen vor dem Verzeichnis enden. Der
  // Eintrag ist komprimiert, damit nicht schon die Prüfung «gespeichert, aber
  // gepackte und entpackte Größe verschieden» abweist.
  it('mit gepackten Daten, die in das Verzeichnis hineinreichen', () => {
    const roh = zip([{ name: 'a.md', daten: 'Alpha '.repeat(50) }]);
    expect(sicht(roh).getUint16(zentralLage(roh, 0) + 10, true)).toBe(8);
    const gepackt = sicht(roh).getUint32(zentralLage(roh, 0) + 20, true);
    const b = setzeZentral(roh, 0, 20, gepackt + 1, 4);
    expect(oeffne(b)).toEqual({ ok: false, grund: G.keinArchiv, einzelheit: 'a.md' });
  });

  it('mit einem gespeicherten Eintrag, dessen gepackte Größe abweicht', () => {
    const b = zip([{ name: 'a.md', daten: 'abc', komprimieren: false }]);
    expect(grundVon(setzeZentral(b, 0, 20, 2, 4))).toBe(G.keinArchiv);
  });
});

describe('Abweisung: nicht unterstützte Archive', () => {
  it.each([
    ['Zahl der Einträge 0xFFFF', (b) => setzeAbschluss(b, 10, 0xffff, 2)],
    ['Zahl auf diesem Datenträger 0xFFFF', (b) => setzeAbschluss(b, 8, 0xffff, 2)],
    ['Größe des Verzeichnisses 0xFFFFFFFF', (b) => setzeAbschluss(b, 12, 0xffffffff, 4)],
    ['Lage des Verzeichnisses 0xFFFFFFFF', (b) => setzeAbschluss(b, 16, 0xffffffff, 4)],
  ])('ZIP64 im Abschluss-Datensatz: %s', (_fall, aendere) => {
    expect(oeffne(aendere(zip(ZWEI)))).toEqual({
      ok: false,
      grund: G.nichtUnterstuetzt,
      einzelheit: 'zip64',
    });
  });

  it('ZIP64-Verweis unmittelbar vor dem Abschluss-Datensatz', () => {
    const roh = zip(ZWEI);
    const ende = abschlussLage(roh);
    const b = new Uint8Array(roh.length + 20);
    b.set(roh.subarray(0, ende));
    sicht(b).setUint32(ende, 0x07064b50, true);
    b.set(roh.subarray(ende), ende + 20);
    expect(oeffne(b)).toEqual({ ok: false, grund: G.nichtUnterstuetzt, einzelheit: 'zip64' });
  });

  it.each([
    ['gepackte Größe', 20],
    ['entpackte Größe', 24],
    ['Lage des lokalen Kopfs', 42],
  ])('ZIP64-Marke im Verzeichnis-Eintrag: %s', (_fall, feld) => {
    expect(grundVon(setzeZentral(zip(ZWEI), 0, feld, 0xffffffff, 4))).toBe(G.nichtUnterstuetzt);
  });

  it('mehrteilige Archive', () => {
    expect(oeffne(setzeAbschluss(zip(ZWEI), 4, 1, 2))).toEqual({
      ok: false,
      grund: G.nichtUnterstuetzt,
      einzelheit: 'mehrteilig',
    });
    expect(grundVon(setzeAbschluss(zip(ZWEI), 6, 1, 2))).toBe(G.nichtUnterstuetzt);
    expect(grundVon(setzeAbschluss(zip(ZWEI), 8, 1, 2))).toBe(G.nichtUnterstuetzt);
    expect(grundVon(setzeZentral(zip(ZWEI), 0, 34, 1, 2))).toBe(G.nichtUnterstuetzt);
  });

  it.each([
    ['Bit 0', 0x0801],
    ['Bit 6', 0x0840],
  ])('verschlüsselte Einträge (%s)', (_fall, kennzeichen) => {
    expect(oeffne(setzeZentral(zip(ZWEI), 1, 8, kennzeichen, 2))).toEqual({
      ok: false,
      grund: G.nichtUnterstuetzt,
      einzelheit: 'b.md',
    });
  });

  it.each([1, 9, 12, 14, 93])('Verfahren %i', (methode) => {
    let b = setzeZentral(zip(ZWEI), 0, 10, methode, 2);
    b = setzeLokal(b, 0, 8, methode, 2);
    expect(grundVon(b)).toBe(G.nichtUnterstuetzt);
  });
});

describe('Abweisung: Namen', () => {
  it.each([
    ['../x.md'],
    ['a/../b.md'],
    ['./a.md'],
    ['a/./b.md'],
    ['a//b.md'],
    ['..'],
    ['C:x.md'],
    ['c:/x.md'],
    ['a\u0001b.md'],
    ['a\u001fb.md'],
    ['a\u007fb.md'],
    ['a\u0085b.md'],
    ['a\nb.md'],
  ])('%j', (name) => {
    expect(oeffne(zip([{ name, daten: 'x' }]))).toEqual({
      ok: false,
      grund: G.eintragName,
      einzelheit: name,
    });
  });

  it('absolute Namen und Namen mit umgekehrtem Schrägstrich', () => {
    // Der Schreiber weist beide Formen ab; die Namen werden deshalb bei
    // gleicher Länge in Verzeichnis und lokalem Kopf ersetzt.
    const roh = zip([{ name: 'xabs.md', daten: 'x' }]);
    const absolut = setzeName(roh, 0, new TextEncoder().encode('/abs.md'));
    expect(oeffne(absolut)).toEqual({ ok: false, grund: G.eintragName, einzelheit: '/abs.md' });
    expect(grundVon(setzeName(roh, 0, new TextEncoder().encode('x\\as.md')))).toBe(G.eintragName);
  });

  it('Namen, die nicht gültiges UTF-8 sind', () => {
    const roh = zip([{ name: 'ab.md', daten: 'x' }]);
    const b = setzeName(roh, 0, Uint8Array.from([0x61, 0xff]));
    expect(oeffne(b)).toMatchObject({ ok: false, grund: G.eintragName });
    expect(grundVon(setzeName(roh, 0, Uint8Array.from([0xc3, 0x28])))).toBe(G.eintragName);
  });

  it('einen Verzeichnis-Eintrag mit Inhalt und den Wurzel-Eintrag', () => {
    expect(grundVon(zip([{ name: 'd/', daten: 'x' }]))).toBe(G.eintragName);
    const roh = zip([{ name: 'x', daten: '', komprimieren: false }]);
    expect(grundVon(setzeName(roh, 0, new TextEncoder().encode('/')))).toBe(G.eintragName);
  });
});

describe('Abweisung: doppelte Namen', () => {
  it('gleich geschrieben', () => {
    const b = setzeName(zip(ZWEI), 1, new TextEncoder().encode('a.md'));
    expect(oeffne(b)).toEqual({ ok: false, grund: G.eintragDoppelt, einzelheit: 'a.md' });
  });

  it('nur in Groß- und Kleinschreibung verschieden', () => {
    const b = zip([
      { name: 'Ordner/A.md', daten: 'x' },
      { name: 'ordner/a.MD', daten: 'y' },
    ]);
    expect(oeffne(b)).toEqual({ ok: false, grund: G.eintragDoppelt, einzelheit: 'ordner/a.MD' });
  });

  it('nur in der Unicode-Form verschieden', () => {
    const b = zip([
      { name: '\u00e9t\u00e9.md', daten: 'x' },
      { name: 'e\u0301te\u0301.md', daten: 'y' },
    ]);
    expect(grundVon(b)).toBe(G.eintragDoppelt);
  });
});

describe('Grenzen am Verzeichnis, bevor entpackt wird', () => {
  const drei = zip([
    { name: 'a.md', daten: 'aaa' },
    { name: 'b.md', daten: 'bbb' },
    { name: 'c.md', daten: 'ccc' },
  ]);
  const grenzen = (ueber) => ({ ...GRENZEN, ...ueber });

  it('Zahl der Einträge', () => {
    expect(oeffne(drei, grenzen({ eintraege: 2 }))).toEqual({
      ok: false,
      grund: G.zuVieleEintraege,
      einzelheit: '3',
    });
    expect(oeffne(drei, grenzen({ eintraege: 3 })).ok).toBe(true);
  });

  it('entpackte Größe eines Eintrags', () => {
    expect(oeffne(drei, grenzen({ eintrag: 2 }))).toEqual({
      ok: false,
      grund: G.eintragZuGross,
      einzelheit: 'a.md',
    });
    expect(oeffne(drei, grenzen({ eintrag: 3 })).ok).toBe(true);
  });

  it('summierte entpackte Größe', () => {
    expect(oeffne(drei, grenzen({ gesamt: 8 }))).toEqual({
      ok: false,
      grund: G.gesamtZuGross,
      einzelheit: 'c.md',
    });
    expect(oeffne(drei, grenzen({ gesamt: 9 })).ok).toBe(true);
  });

  it('ruft den Entpacker weder bei einer Abweisung noch beim Öffnen', () => {
    const spion = vi.fn(inflate);
    oeffne(drei, grenzen({ gesamt: 8 }), spion);
    oeffne(setzeName(drei, 2, new TextEncoder().encode('a.md')), GRENZEN, spion);
    expect(oeffne(drei, GRENZEN, spion).ok).toBe(true);
    expect(spion).not.toHaveBeenCalled();
  });
});

describe('Entpacken: Grenze, Länge und CRC-32', () => {
  const roh = zip(ZWEI);

  it('reicht die genannte Größe als Ausgabe-Grenze an den Entpacker', () => {
    const spion = vi.fn(inflate);
    oeffne(roh, GRENZEN, spion).entpacke('a.md');
    expect(spion).toHaveBeenCalledTimes(1);
    expect(spion.mock.calls[0][1]).toBe(17);
  });

  it('weist einen Eintrag ab, der mehr liefert als genannt', () => {
    const b = setzeZentral(roh, 0, 24, 5, 4);
    expect(oeffne(b).entpacke('a.md')).toEqual({
      ok: false,
      grund: G.eintragBeschaedigt,
      einzelheit: 'a.md',
    });
  });

  it('weist einen Eintrag ab, der weniger liefert als genannt', () => {
    const b = setzeZentral(roh, 1, 24, 40, 4);
    expect(oeffne(b).entpacke('b.md').grund).toBe(G.eintragBeschaedigt);
  });

  it('weist eine falsche Prüfsumme ab, komprimiert wie gespeichert', () => {
    expect(oeffne(setzeZentral(roh, 0, 16, 0x1234, 4)).entpacke('a.md').grund).toBe(
      G.eintragBeschaedigt,
    );
    const gespeichert = zip([{ name: 'a.md', daten: 'abc', komprimieren: false }]);
    const b = setzeZentral(gespeichert, 0, 16, 0x1234, 4);
    expect(oeffne(b).entpacke('a.md').grund).toBe(G.eintragBeschaedigt);
  });

  it('weist einen Datenstrom ab, der sich nicht entpacken lässt', () => {
    const b = Uint8Array.from(roh);
    const start = lokalLage(b, 0) + 30 + 4;
    b.fill(0xff, start, start + 4);
    expect(oeffne(b).entpacke('a.md').grund).toBe(G.eintragBeschaedigt);
  });
});

describe('Aufruf-Vertrag', () => {
  it('verlangt Bytes, Entpacker und Grenzen', () => {
    const b = zip(ZWEI);
    expect(() => oeffneZip('kein', { inflate, grenzen: GRENZEN })).toThrow(TypeError);
    expect(() => oeffneZip(b, { grenzen: GRENZEN })).toThrow(/inflate fehlt/);
    expect(() => oeffneZip(b, { inflate })).toThrow(/grenzen fehlen/);
    expect(() => oeffneZip(b, { inflate, grenzen: { ...GRENZEN, gesamt: -1 } })).toThrow(/gesamt/);
    expect(() => oeffneZip(b)).toThrow(TypeError);
  });

  it('bricht laut, wenn der Entpacker kein Uint8Array liefert', () => {
    const ergebnis = oeffne(zip(ZWEI), GRENZEN, () => 'kein Feld');
    expect(() => ergebnis.entpacke('a.md')).toThrow(/kein Uint8Array/);
  });
});
