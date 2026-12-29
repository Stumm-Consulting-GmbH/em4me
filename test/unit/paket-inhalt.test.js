// 4T-002768 (Epic 3E-000269, Entwurf E4 bis E7): Unit-Tests des Paket-Inhalts
// ohne Kenntnis seiner Gestalt. Pfad-Regeln je Regel einzeln, hereingereichte
// Endungen, Grenzen an der Kante (angenommen genau auf der Grenze, abgewiesen
// ein Byte oder eine Datei darüber), Prüfsummen, der Abgleich der Liste mit dem
// Vorhandenen samt überzähliger Dateien und die Zusage, dass der Baustein
// kein Modul der Datenbank lädt (AK6).
//
// Die Grenz-Fälle über 64 MiB laufen gegen `pruefeListe` mit Größen-Angaben
// statt gegen echte Bytes: Gegenstand ist die Grenze, nicht der Speicher.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GRENZEN,
  PAKET_GRUENDE as G,
  pruefePfad,
  normalisiereEndungen,
  pruefeListe,
  bereiteInhaltVor,
  gleicheAb,
  pruefeDateiInhalt,
} from '../../src/shared/paket/paket-inhalt.js';
import { BESCHREIBUNG_NAME } from '../../src/shared/paket/paket-beschreibung.js';

const MIB = 1024 * 1024;
const sha256 = (daten) => createHash('sha256').update(daten).digest('hex');
const ENDUNGEN = ['.md', '.mdd'];
const enc = (t) => new TextEncoder().encode(t);
const ANGABEN = {
  id: 'abcdef12-3456',
  revision: 1,
  name: 'Bibliothek',
  version: '',
  created: '2026-11-21T15:00:00Z',
  program: { name: 'EM4me', version: '1.160.0' },
  data: { tables: [] },
  changeRecords: 'none',
};
const vor = (dateien, endungen = ENDUNGEN) =>
  bereiteInhaltVor({ angaben: ANGABEN, dateien }, { erlaubteEndungen: endungen, sha256 });
const liste = (...pfade) => pfade.map((pfad) => ({ pfad, groesse: 1 }));
const endungen = normalisiereEndungen(ENDUNGEN);

describe('Grenzen an einer Stelle (E7)', () => {
  it('trägt die Werte des Entwurfs, die Zahl der Dateien um eins gesenkt', () => {
    expect(GRENZEN).toEqual({
      paketDatei: 256 * MIB,
      datei: 64 * MIB,
      gesamt: 512 * MIB,
      dateien: 65533,
      beschreibung: 16 * MIB,
    });
    expect(Object.isFrozen(GRENZEN)).toBe(true);
  });
});

describe('Pfad-Regeln (E5)', () => {
  it.each([
    'Library.md',
    'Ordner/Unter/Datei.md',
    'Größe und Maß.md',
    'CONSOLE.md',
    'COM10.md',
    'CLOCK.md',
    'a'.repeat(197) + '.md',
    'ä'.repeat(126) + '.md',
    // 3E-000269 (Review): Gegen-Kante mit einem Zeichen außerhalb der Basis-Ebene,
    // genau 200 UTF-16-Einheiten (2 + 195 + 3), 199 Zeichen und 202 Bytes.
    '\u{1f600}' + 'a'.repeat(195) + '.md',
    Array.from({ length: 16 }, () => 'd').join('/'),
  ])('nimmt %j an', (pfad) => {
    expect(pruefePfad(pfad)).toBeNull();
  });

  it.each([
    ['leer', ''],
    ['absolut', '/a.md'],
    ['Unicode-Form NFD', 'é.md'],
    ['17 Segmente', Array.from({ length: 17 }, () => 'd').join('/')],
    ['Segment mit 201 Zeichen', 'a'.repeat(198) + '.md'],
    // 3E-000269 (Review): 201 UTF-16-Einheiten, aber nur 200 Zeichen und 203 Bytes;
    // es greift allein die Zählung in UTF-16-Einheiten, nicht die Byte-Grenze.
    ['Segment mit 201 UTF-16-Einheiten', '\u{1f600}' + 'a'.repeat(196) + '.md'],
    ['Segment mit 131 Zeichen, aber 259 Bytes in UTF-8', 'ä'.repeat(128) + '.md'],
    ['leeres Segment', 'a//b.md'],
    ['Schrägstrich am Ende', 'a/'],
    ['führender Punkt', '.hidden.md'],
    ['Sperr-Ordner', 'Bereich/.area-locks/x.md'],
    ['Segment ..', '../x.md'],
    ['Segment .', 'a/./x.md'],
    ['Punkt am Ende', 'a.md.'],
    ['Leerzeichen am Ende', 'a.md '],
    ['Ordner mit Punkt am Ende', 'ordner./a.md'],
    ['<', 'a<b.md'],
    ['>', 'a>b.md'],
    [':', 'a:b.md'],
    ['Anführungszeichen', 'a"b.md'],
    ['|', 'a|b.md'],
    ['?', 'a?b.md'],
    ['*', 'a*b.md'],
    ['umgekehrter Schrägstrich', 'a\\b.md'],
    ['Steuerzeichen C0', 'a\u0001b.md'],
    ['Zeilenende', 'a\nb.md'],
    ['DEL', 'a\u007fb.md'],
    ['Steuerzeichen C1', 'a\u0085b.md'],
    ['CON', 'CON.md'],
    ['con ohne Endung', 'con'],
    ['NUL mit zwei Endungen', 'nul.tar.md'],
    ['AUX in einem Ordner', 'Ordner/aux.md'],
    ['PRN als Ordner', 'PRN/a.md'],
    ['COM1', 'COM1.md'],
    ['LPT9', 'lpt9.md'],
    ['CON mit Leerzeichen', 'CON .md'],
    // 4T-002958: die Regel aus ihrer Heimat `windows-geraetenamen.js`.
    ['COM0', 'COM0.md'],
    ['LPT0', 'Ordner/lpt0.md'],
    ['CLOCK$', 'CLOCK$.md'],
    ['CONIN$', 'conin$.md'],
    ['CONOUT$ ohne Endung', 'CONOUT$'],
    ['hochgestellte Ziffer', 'COM¹.md'],
    // Review-Befund Z1 vom 2026-11-28: Leerraum außer dem Leerzeichen vor der
    // Endung, den die frühere Prüfung schon abwies.
    ['CON mit geschütztem Leerzeichen', 'CON\u00A0.md'],
    ['CON mit breitem Leerzeichen ohne Endung', 'con\u3000'],
    ['CLOCK$ mit geschütztem Leerzeichen', 'Ordner/CLOCK$\u00A0.md'],
  ])('weist ab: %s', (_fall, pfad) => {
    expect(pruefePfad(pfad)).toEqual({ ok: false, grund: G.pfad, einzelheit: pfad });
  });

  it('weist einen Pfad ab, der kein Text ist', () => {
    expect(pruefePfad(5)).toEqual({ ok: false, grund: G.pfad, einzelheit: '5' });
  });
});

describe('Hereingereichte Endungen (E5)', () => {
  it('bringt sie in Kleinbuchstaben und verlangt die Form .abc', () => {
    expect(normalisiereEndungen(['.MD', '.tar.gz'])).toEqual(['.md', '.tar.gz']);
    for (const falsch of [[], 'md', ['md'], ['.'], ['.m d'], [5]]) {
      expect(() => normalisiereEndungen(falsch)).toThrow(TypeError);
    }
  });

  it('vergleicht ohne Groß- und Kleinschreibung, auch mehrteilige Endungen', () => {
    expect(pruefeListe(liste('Library.MD', 'x.mdd'), endungen)).toBeNull();
    expect(pruefeListe(liste('a.tar.gz'), normalisiereEndungen(['.tar.gz']))).toBeNull();
  });

  it.each([
    ['Bereichs-Einstellungen', 'Area_Database.mdda'],
    ['Alt-Form', 'Index.mddb'],
    ['ohne Endung', 'md'],
    ['fremde Endung', 'Library.md.exe'],
  ])('weist ab: %s', (_fall, pfad) => {
    expect(pruefeListe(liste(pfad), endungen)).toEqual({
      ok: false,
      grund: G.endung,
      einzelheit: pfad,
    });
  });
});

describe('Liste eines Inhalts', () => {
  it.each([
    ['Datei vor dem Ordner', ['a.md', 'a.md/b.md'], 'a.md | a.md/b.md'],
    ['Ordner vor der Datei', ['x/a.md/b/c.md', 'x/a.md'], 'x/a.md | x/a.md/b/c.md'],
    [
      'in anderer Schreibung',
      ['ordner/a.md', 'Ordner/A.MD/b.md'],
      'ordner/a.md | Ordner/A.MD/b.md',
    ],
    ['mit Umlaut', ['ä.md', 'Ä.md/b.md'], 'ä.md | Ä.md/b.md'],
  ])('weist einen Pfad ab, der zugleich Datei und Ordner wäre: %s', (_fall, pfade, einzelheit) => {
    expect(pruefeListe(liste(...pfade), endungen)).toEqual({
      ok: false,
      grund: G.eintragDoppelt,
      einzelheit,
    });
  });

  it('nimmt gleich beginnende Namen an, die kein Ordner des anderen sind', () => {
    expect(pruefeListe(liste('a.md', 'a.mdd/b.md', 'a/a.md'), endungen)).toBeNull();
  });

  it('weist doppelte Pfade ohne Beachtung der Groß- und Kleinschreibung ab', () => {
    expect(pruefeListe(liste('a/B.md', 'A/b.md'), endungen)).toEqual({
      ok: false,
      grund: G.eintragDoppelt,
      einzelheit: 'A/b.md',
    });
  });

  it('weist die Beschreibungs-Datei in ihrer eigenen Liste ab', () => {
    const json = normalisiereEndungen(['.json']);
    expect(pruefeListe(liste('Database-Package.json'), json)).toEqual({
      ok: false,
      grund: G.pfad,
      einzelheit: 'Database-Package.json',
    });
    expect(pruefeListe(liste('ordner/database-package.json'), json)).toBeNull();
  });

  it('Zahl der Dateien: genau die Grenze ja, eine mehr nein', () => {
    const viele = (n) => Array.from({ length: n }, (_x, i) => ({ pfad: `d${i}.md`, groesse: 0 }));
    expect(pruefeListe(viele(GRENZEN.dateien), endungen)).toBeNull();
    expect(pruefeListe(viele(GRENZEN.dateien + 1), endungen)).toEqual({
      ok: false,
      grund: G.zuVieleDateien,
      einzelheit: String(GRENZEN.dateien + 1),
    });
  });

  it('Größe einer Datei: genau 64 MiB ja, ein Byte mehr nein', () => {
    expect(pruefeListe([{ pfad: 'a.md', groesse: 64 * MIB }], endungen)).toBeNull();
    expect(pruefeListe([{ pfad: 'a.md', groesse: 64 * MIB + 1 }], endungen)).toEqual({
      ok: false,
      grund: G.dateiZuGross,
      einzelheit: 'a.md',
    });
  });

  it('Summe: genau 512 MiB ja, ein Byte mehr nein', () => {
    const acht = Array.from({ length: 8 }, (_x, i) => ({ pfad: `d${i}.md`, groesse: 64 * MIB }));
    expect(pruefeListe(acht, endungen)).toBeNull();
    expect(pruefeListe([...acht, { pfad: 'x.md', groesse: 1 }], endungen)).toEqual({
      ok: false,
      grund: G.gesamtZuGross,
      einzelheit: 'x.md',
    });
  });
});

describe('Vorbereiten zum Schreiben (E4)', () => {
  it('rechnet Prüfsumme und Größe je Datei und baut die Beschreibung', () => {
    const ergebnis = vor([
      { pfad: 'Library.md', daten: enc('# Bibliothek') },
      { pfad: 'Loans/1.md', daten: enc('') },
    ]);
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.beschreibung.files).toEqual([
      { path: 'Library.md', sha256: sha256(enc('# Bibliothek')), size: 12 },
      { path: 'Loans/1.md', sha256: sha256(new Uint8Array(0)), size: 0 },
    ]);
    expect(JSON.parse(ergebnis.beschreibungText)).toEqual(ergebnis.beschreibung);
    expect(ergebnis.dateien.map((d) => d.pfad)).toEqual(['Library.md', 'Loans/1.md']);
  });

  it('prüft Pfade und Endungen auch beim Schreiben', () => {
    expect(vor([{ pfad: '.area-locks/x.md', daten: enc('') }])).toMatchObject({ grund: G.pfad });
    expect(vor([{ pfad: 'Area_X.mdda', daten: enc('') }], ['.md'])).toMatchObject({
      grund: G.endung,
    });
  });

  it('weist eine Beschreibungs-Datei über 16 MiB ab, gezählt in Bytes', () => {
    // 4T-003380: Die Größe kommt aus dem Namen des Pakets statt aus Tausenden
    // langer Pfade, deren Prüfung den Fall teuer machte. Der Name durchläuft
    // dieselbe Strecke bis zur Größen-Prüfung, denn die Beschreibung verlangt
    // von ihm nur einen nicht leeren Text. 9 MiB «ä» sind 9 MiB Zeichen, aber
    // 18 MiB Bytes in UTF-8: Abgewiesen wird nur, wenn Bytes gezählt werden.
    const name = 'ä'.repeat(9 * MIB);
    expect(name.length).toBeLessThan(GRENZEN.beschreibung);
    // Als Tripel verglichen: Ein Fehlschlag soll nicht die 18 MB der
    // Beschreibung als Unterschied ausgeben.
    const ergebnis = bereiteInhaltVor(
      { angaben: { ...ANGABEN, name }, dateien: [{ pfad: 'Library.md', daten: enc('') }] },
      { erlaubteEndungen: ENDUNGEN, sha256 },
    );
    expect([ergebnis.ok, ergebnis.grund, ergebnis.einzelheit]).toEqual([
      false,
      G.dateiZuGross,
      BESCHREIBUNG_NAME,
    ]);
  });

  it('verlangt Prüfsummen-Funktion, Endungen, Liste und Bytes', () => {
    const inhalt = { angaben: ANGABEN, dateien: [] };
    expect(() => bereiteInhaltVor(inhalt, { erlaubteEndungen: ENDUNGEN })).toThrow(/sha256/);
    expect(() => bereiteInhaltVor(inhalt, { sha256 })).toThrow(/erlaubteEndungen/);
    expect(() => bereiteInhaltVor({}, { erlaubteEndungen: ENDUNGEN, sha256 })).toThrow(TypeError);
    expect(() => vor([{ pfad: 'a.md', daten: 'Text' }])).toThrow(/Uint8Array/);
    const falsch = () => 'ABC';
    expect(() =>
      bereiteInhaltVor(
        { angaben: ANGABEN, dateien: [{ pfad: 'a.md', daten: enc('') }] },
        { erlaubteEndungen: ENDUNGEN, sha256: falsch },
      ),
    ).toThrow(/Hex-Text/);
  });
});

describe('Abgleich der Liste mit dem Vorhandenen (E6, S2)', () => {
  const beschreibung = (files) => ({ files });
  const f = (p, size = 3) => ({ path: p, sha256: 'a'.repeat(64), size });
  const da = (name, groesse = 3) => ({ name, groesse });

  it('nennt vorhandene Dateien, die die Liste nicht nennt, gesondert', () => {
    expect(
      gleicheAb(
        beschreibung([f('a.md')]),
        [da(BESCHREIBUNG_NAME, 100), da('a.md'), da('.area-locks/x'), da('extra.exe')],
        ENDUNGEN,
      ),
    ).toEqual({ ok: true, ueberzaehlig: ['.area-locks/x', 'extra.exe'] });
  });

  it('weist eine gelistete Datei ab, die fehlt', () => {
    expect(gleicheAb(beschreibung([f('a.md'), f('b.md')]), [da('a.md')], ENDUNGEN)).toEqual({
      ok: false,
      grund: G.dateiFehlt,
      einzelheit: 'b.md',
    });
  });

  it('weist eine Datei ab, deren Größe nicht zur Liste passt', () => {
    expect(gleicheAb(beschreibung([f('a.md', 3)]), [da('a.md', 4)], ENDUNGEN)).toEqual({
      ok: false,
      grund: G.pruefsumme,
      einzelheit: 'a.md',
    });
  });

  it.each([
    ['aus dem Ziel hinaus', '../ausserhalb.md', G.pfad],
    ['absolut', '/etc/x.md', G.pfad],
    ['in einen Sperr-Ordner', '.area-locks/x.md', G.pfad],
    ['mit nicht zugelassener Endung', 'Area_Database.mdda', G.endung],
  ])('wendet die Pfad-Regeln auf die gelesene Liste an: %s', (_fall, pfad, grund) => {
    expect(gleicheAb(beschreibung([f(pfad)]), [da(pfad)], ENDUNGEN)).toEqual({
      ok: false,
      grund,
      einzelheit: pfad,
    });
  });
});

describe('Prüfsumme einer Datei (E4)', () => {
  const daten = enc('Inhalt');
  const eintrag = { path: 'a.md', sha256: sha256(daten), size: daten.length };

  it('nimmt den passenden Inhalt an und weist jeden anderen ab', () => {
    expect(pruefeDateiInhalt(eintrag, daten, sha256)).toBeNull();
    const fehler = { ok: false, grund: G.pruefsumme, einzelheit: 'a.md' };
    expect(pruefeDateiInhalt(eintrag, enc('inhalt'), sha256)).toEqual(fehler);
    expect(pruefeDateiInhalt(eintrag, enc('Inhalt!'), sha256)).toEqual(fehler);
  });
});

describe('Kein Modul der Datenbank, kein Archiv (AK6, Auflage)', () => {
  it('lädt allein die Beschreibung, keine weitere Datei aus src/', () => {
    const quelle = path.resolve(fileURLToPath(new URL('../../src', import.meta.url)));
    const laden = createRequire(import.meta.url);
    // Frischer Lade-Lauf: Was der Testlauf schon geladen hat, soll die Zählung
    // nicht verdecken.
    for (const datei of Object.keys(laden.cache)) {
      if (datei.startsWith(quelle)) delete laden.cache[datei];
    }
    laden('../../src/shared/paket/paket-inhalt.js');
    const neu = Object.keys(laden.cache)
      .filter((datei) => datei.startsWith(quelle))
      .map((datei) => path.relative(quelle, datei).split(path.sep).join('/'))
      .sort();
    // 4T-002958: dazu die Heimat der Gerätenamen-Regel, ein Modul ohne
    // Datenbank und ohne Zustand.
    expect(neu).toEqual([
      'shared/paket/paket-beschreibung.js',
      'shared/paket/paket-inhalt.js',
      'shared/windows-geraetenamen.js',
    ]);
  });
});
