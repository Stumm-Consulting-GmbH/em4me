// 4T-002768 (Epic 3E-000269, Entwurf E8): Unit-Tests der zwei Funktionen der
// Auflage, die die Gestalt des Pakets auf der Platte kennen. Rundlauf
// Schreiben und Lesen Datei für Datei (AK2), das Schreiben ohne Überschreiben
// und ohne Reste, jede Abweisung beim Lesen mit ihrem Grund-Code (AK4, AK5),
// darunter ein Archiv mit Pfaden, die aus dem Ziel hinausweisen, und eines mit
// überzähliger Datei, und die Zusage, dass kein Modul der Datenbank geladen
// wird (AK6).
//
// Gearbeitet wird an echten Temp-Verzeichnissen, weil der Gegenstand das
// Schreiben und Lesen einer Datei ist. Fremde und feindliche Pakete entstehen
// mit dem ZIP-Schreiber oder durch gezieltes Überschreiben einzelner Felder
// eines geschriebenen Pakets; im Repositorium liegt keine Binär-Datei.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import {
  PAKET_DATEI_GRUENDE as D,
  schreibePaketDatei,
  lesePaketDatei,
} from '../../src/main/paket/paket-datei.js';
import { PAKET_GRUENDE as G, GRENZEN } from '../../src/shared/paket/paket-inhalt.js';
import { BESCHREIBUNG_NAME } from '../../src/shared/paket/paket-beschreibung.js';
import { erstelleZip } from '../../src/shared/archive/zip-writer.js';
import { oeffneZip } from '../../src/shared/archive/zip-reader.js';

const MIB = 1024 * 1024;
const ENDUNGEN = ['.md', '.mdd', '.png'];
const OPT = { erlaubteEndungen: ENDUNGEN };
const enc = (t) => new TextEncoder().encode(t);
const sha256 = (daten) => createHash('sha256').update(daten).digest('hex');
const ANGABEN = {
  id: '3f0c2a6e-5d1b-4c58-9a57-0d6f4b2c9e11',
  revision: 7,
  name: 'Bibliothek',
  version: '2.1',
  created: '2026-11-21T15:00:00Z',
  program: { name: 'EM4me', version: '1.160.0' },
  data: { tables: ['Library'] },
  changeRecords: 'full',
};
const DATEIEN = [
  { pfad: 'Library.md', daten: enc('---\ndb-table: Library\n---\n# Bibliothek\n') },
  { pfad: 'Library/Karte 1.md', daten: enc('Größe: 3 €') },
  { pfad: 'Library/Karte 1.mdd', daten: enc('') },
  { pfad: 'Bilder/logo.png', daten: Uint8Array.from([137, 80, 78, 71, 0, 255]) },
];

let verzeichnis;
beforeEach(() => {
  verzeichnis = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-'));
});
afterEach(() => {
  try {
    fs.rmSync(verzeichnis, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Letzter Ausweg: Der Rest bleibt im Temp-Ordner des Systems liegen.
  }
});

const ziel = (name = 'Bibliothek.em4db') => path.join(verzeichnis, name);
const schreibe = (dateien = DATEIEN, optionen = OPT, pfad = ziel()) =>
  schreibePaketDatei(pfad, { angaben: ANGABEN, dateien }, optionen);

/** Eine Beschreibung von Hand, für fremde und feindliche Pakete. */
function beschreibungFuer(dateien, ueber = {}) {
  return JSON.stringify({
    format: 'em4me-database-package',
    formatVersion: 1,
    ...ANGABEN,
    files: dateien.map((d) => ({
      path: d.name,
      sha256: sha256(enc(d.daten)),
      size: d.daten.length,
    })),
    ...ueber,
  });
}
function legeArchivAn(eintraege, name = 'fremd.em4db') {
  const pfad = ziel(name);
  const archiv = erstelleZip(eintraege, { deflate: deflateRawSync, zeitpunkt: new Date() });
  fs.writeFileSync(pfad, archiv);
  return pfad;
}
function legePaketAn(dateien, ueber, zusaetzlich = [], name = 'fremd.em4db') {
  return legeArchivAn(
    [
      { name: BESCHREIBUNG_NAME, daten: beschreibungFuer(dateien, ueber) },
      ...dateien,
      ...zusaetzlich,
    ],
    name,
  );
}
const grundVon = async (pfad) => {
  const ergebnis = await lesePaketDatei(pfad, OPT);
  return ergebnis.ok ? 'angenommen' : ergebnis.grund;
};

/** Überschreibt ein Feld des n-ten Verzeichnis-Eintrags in der Datei. */
function setzeZentral(pfad, nr, feld, wert, breite) {
  const b = fs.readFileSync(pfad);
  let stelle = b.readUInt32LE(b.length - 22 + 16);
  for (let i = 0; i < nr; i += 1) {
    const laengen = [28, 30, 32].map((f) => b.readUInt16LE(stelle + f));
    stelle += 46 + laengen[0] + laengen[1] + laengen[2];
  }
  if (breite === 2) b.writeUInt16LE(wert, stelle + feld);
  else b.writeUInt32LE(wert, stelle + feld);
  fs.writeFileSync(pfad, b);
}

// ------------------------------------------------------------- Rundlauf

describe('Rundlauf Schreiben und Lesen (AK2)', () => {
  it('ergibt denselben Inhalt, Datei für Datei', async () => {
    const geschrieben = await schreibe();
    expect(geschrieben.ok).toBe(true);
    const gelesen = await lesePaketDatei(ziel(), OPT);
    expect(gelesen.ok).toBe(true);
    const { inhalt } = gelesen;
    expect(inhalt.beschreibung).toEqual(geschrieben.beschreibung);
    expect(inhalt.pfade).toEqual(DATEIEN.map((d) => d.pfad));
    expect(inhalt.ueberzaehlig).toEqual([]);
    for (const datei of DATEIEN) {
      const ergebnis = inhalt.lies(datei.pfad);
      expect(ergebnis.ok).toBe(true);
      expect([...ergebnis.daten]).toEqual([...datei.daten]);
    }
    expect(inhalt.pruefeAlle()).toEqual({ ok: true });
  });

  it('trägt die Beschreibung mit allen Angaben als ersten Eintrag eines gewöhnlichen Archivs', async () => {
    await schreibe();
    const archiv = oeffneZip(fs.readFileSync(ziel()), {
      inflate: (g, m) => inflateRawSync(g, { maxOutputLength: Math.max(1, m) }),
      grenzen: { eintraege: 10, eintrag: MIB, gesamt: MIB },
    });
    expect(archiv.eintraege.map((e) => e.name)).toEqual([
      BESCHREIBUNG_NAME,
      ...DATEIEN.map((d) => d.pfad),
    ]);
    const beschreibung = JSON.parse(Buffer.from(archiv.entpacke(BESCHREIBUNG_NAME).daten));
    expect(beschreibung).toMatchObject({ formatVersion: 1, ...ANGABEN });
    expect(beschreibung.files[1]).toEqual({
      path: 'Library/Karte 1.md',
      sha256: sha256(DATEIEN[1].daten),
      size: DATEIEN[1].daten.length,
    });
  });
});

// ------------------------------------------------------------ Schreiben

describe('Schreiben', () => {
  it('überschreibt eine vorhandene Datei nur auf ausdrücklichen Wunsch', async () => {
    fs.writeFileSync(ziel(), 'vorher');
    expect(await schreibe()).toEqual({ ok: false, grund: D.zielVorhanden, einzelheit: ziel() });
    expect(fs.readFileSync(ziel(), 'utf8')).toBe('vorher');
    expect((await schreibe(DATEIEN, { ...OPT, ueberschreiben: true })).ok).toBe(true);
    expect((await lesePaketDatei(ziel(), OPT)).ok).toBe(true);
  });

  it('lässt im Ziel-Ordner keine Zwischendatei zurück', async () => {
    await schreibe();
    expect(fs.readdirSync(verzeichnis)).toEqual(['Bibliothek.em4db']);
  });

  it.each([
    ['ein Pfad mit führendem Punkt', [{ pfad: '.area-locks/x.md', daten: enc('') }], G.pfad],
    ['ein Pfad aus dem Ziel hinaus', [{ pfad: '../x.md', daten: enc('') }], G.pfad],
    ['eine nicht zugelassene Endung', [{ pfad: 'Area_Database.mdda', daten: enc('') }], G.endung],
  ])('schreibt nichts bei einem ungültigen Inhalt: %s', async (_fall, dateien, grund) => {
    expect(await schreibe(dateien)).toMatchObject({ ok: false, grund });
    expect(fs.existsSync(ziel())).toBe(false);
  });

  it('schreibt nichts bei einer Datei über der Grenze', async () => {
    const gross = new Uint8Array(1);
    Object.defineProperty(gross, 'length', { value: GRENZEN.datei + 1 });
    const ergebnis = await schreibe([{ pfad: 'a.md', daten: gross }]);
    expect(ergebnis).toEqual({ ok: false, grund: G.dateiZuGross, einzelheit: 'a.md' });
    expect(fs.existsSync(ziel())).toBe(false);
  });

  it('meldet einen Ziel-Ordner, den es nicht gibt', async () => {
    const pfad = path.join(verzeichnis, 'fehlt', 'x.em4db');
    expect(await schreibe(DATEIEN, OPT, pfad)).toEqual({
      ok: false,
      grund: D.nichtSchreibbar,
      einzelheit: pfad,
    });
  });

  it('verlangt Zielpfad, Endungen und einen Wahrheitswert zum Überschreiben', async () => {
    await expect(schreibePaketDatei('', { angaben: ANGABEN, dateien: [] }, OPT)).rejects.toThrow(
      TypeError,
    );
    await expect(schreibe(DATEIEN, {})).rejects.toThrow(/erlaubteEndungen/);
    await expect(schreibe(DATEIEN, { ...OPT, ueberschreiben: 'ja' })).rejects.toThrow(
      /Wahrheitswert/,
    );
  });
});

// --------------------------------------------------------------- Lesen

describe('Lesen: die Datei selbst', () => {
  it('meldet eine fehlende Datei und einen Ordner als nicht lesbar', async () => {
    expect(await lesePaketDatei(ziel('fehlt.em4db'), OPT)).toEqual({
      ok: false,
      grund: D.nichtLesbar,
      einzelheit: ziel('fehlt.em4db'),
    });
    expect(await grundVon(verzeichnis)).toBe(D.nichtLesbar);
  });

  it('weist eine Datei über 256 MiB ab, bevor sie gelesen wird', async () => {
    const pfad = ziel('gross.em4db');
    fs.writeFileSync(pfad, '');
    fs.truncateSync(pfad, GRENZEN.paketDatei + 1);
    const lesen = vi.spyOn(fsp, 'readFile');
    try {
      expect(await lesePaketDatei(pfad, OPT)).toEqual({
        ok: false,
        grund: G.zuGross,
        einzelheit: String(GRENZEN.paketDatei + 1),
      });
      expect(lesen).not.toHaveBeenCalled();
    } finally {
      lesen.mockRestore();
    }
  });

  it('weist eine Datei ab, die kein Archiv ist', async () => {
    fs.writeFileSync(ziel('text.em4db'), '# Nur ein Dokument\n');
    expect(await grundVon(ziel('text.em4db'))).toBe(G.keinArchiv);
  });

  it('verlangt Pfad und Endungen', async () => {
    await expect(lesePaketDatei('', OPT)).rejects.toThrow(TypeError);
    await expect(lesePaketDatei(ziel(), {})).rejects.toThrow(/erlaubteEndungen/);
  });
});

describe('Lesen: Beschreibungs-Datei', () => {
  const eine = [{ name: 'a.md', daten: 'A' }];

  it('weist ein Archiv ohne Beschreibung ab', async () => {
    expect(await grundVon(legeArchivAn(eine))).toBe(G.beschreibungFehlt);
    const anders = legeArchivAn([{ name: 'Database-Package.json', daten: '{}' }, ...eine]);
    expect(await grundVon(anders)).toBe(G.beschreibungFehlt);
  });

  it('weist eine unlesbare, fremde und neuere Beschreibung ab', async () => {
    const unlesbar = legeArchivAn([{ name: BESCHREIBUNG_NAME, daten: '{ kaputt' }, ...eine]);
    expect(await grundVon(unlesbar)).toBe(G.beschreibungUnlesbar);
    expect(await grundVon(legePaketAn(eine, { format: 'anderes' }))).toBe(G.formatFremd);
    expect(await grundVon(legePaketAn(eine, { formatVersion: 2 }))).toBe(G.formatNeuer);
  });

  it('weist eine Beschreibung über 16 MiB ab, bevor sie entpackt wird', async () => {
    const pfad = legeArchivAn([{ name: BESCHREIBUNG_NAME, daten: ' '.repeat(16 * MIB + 1) }]);
    expect(await lesePaketDatei(pfad, OPT)).toEqual({
      ok: false,
      grund: G.dateiZuGross,
      einzelheit: BESCHREIBUNG_NAME,
    });
  });

  it('weist eine beschädigte Beschreibung ab', async () => {
    const pfad = legePaketAn(eine);
    setzeZentral(pfad, 0, 16, 0x1234, 4);
    expect(await grundVon(pfad)).toBe(G.beschreibungUnlesbar);
  });
});

describe('Lesen: Pfade, Liste und Grenzen (AK4)', () => {
  it('weist ein Archiv ab, dessen Einträge aus dem Ziel hinausweisen', async () => {
    const hinaus = [{ name: '../../ausserhalb.md', daten: 'x' }];
    expect(await lesePaketDatei(legePaketAn(hinaus), OPT)).toEqual({
      ok: false,
      grund: G.eintragName,
      einzelheit: '../../ausserhalb.md',
    });
  });

  it('weist eine Liste ab, deren Pfade aus dem Ziel hinausweisen, auch wenn das Archiv harmlos ist', async () => {
    const pfad = legeArchivAn([
      {
        name: BESCHREIBUNG_NAME,
        daten: beschreibungFuer([{ name: '../ausserhalb.md', daten: 'x' }]),
      },
      { name: 'ausserhalb.md', daten: 'x' },
    ]);
    expect(await lesePaketDatei(pfad, OPT)).toEqual({
      ok: false,
      grund: G.pfad,
      einzelheit: '../ausserhalb.md',
    });
  });

  it.each([
    ['führender Punkt', '.area-locks/sperre.md', G.pfad],
    ['nicht zugelassene Endung', 'Area_Database.mdda', G.endung],
    ['Gerätename', 'CON.md', G.pfad],
  ])('weist eine gelistete Datei ab: %s', async (_fall, name, grund) => {
    expect(await grundVon(legePaketAn([{ name, daten: 'x' }]))).toBe(grund);
  });

  it('weist doppelte Einträge ab, die sich nur in der Schreibung unterscheiden', async () => {
    const pfad = legePaketAn([{ name: 'a.md', daten: 'x' }], {}, [{ name: 'A.md', daten: 'y' }]);
    expect(await grundVon(pfad)).toBe(G.eintragDoppelt);
  });

  it('weist ein verschlüsseltes Archiv ab', async () => {
    const pfad = legePaketAn([{ name: 'a.md', daten: 'x' }]);
    setzeZentral(pfad, 1, 8, 0x0801, 2);
    expect(await grundVon(pfad)).toBe(G.archivNichtUnterstuetzt);
  });

  it('weist eine Liste über der Zahl der Dateien ab', async () => {
    const files = Array.from({ length: GRENZEN.dateien + 1 }, (_x, i) => ({
      path: `d${i}.md`,
      sha256: 'a'.repeat(64),
      size: 0,
    }));
    const pfad = legeArchivAn([
      { name: BESCHREIBUNG_NAME, daten: beschreibungFuer([], { files }) },
    ]);
    expect(await grundVon(pfad)).toBe(G.zuVieleDateien);
  });

  it('weist Größen über den Grenzen am Verzeichnis ab, ohne zu entpacken', async () => {
    const neun = Array.from({ length: 9 }, (_x, i) => ({ name: `d${i}.md`, daten: '' }));
    const einzeln = legePaketAn(neun.slice(0, 1));
    setzeZentral(einzeln, 1, 24, GRENZEN.datei + 1, 4);
    expect(await grundVon(einzeln)).toBe(G.dateiZuGross);
    const summe = legePaketAn(neun, {}, [], 'summe.em4db');
    for (let nr = 1; nr <= 9; nr += 1) setzeZentral(summe, nr, 24, GRENZEN.datei, 4);
    expect(await grundVon(summe)).toBe(G.gesamtZuGross);
  });
});

describe('Lesen: Dateien gegen die Liste (AK5)', () => {
  it('liest eine überzählige Datei nicht, nennt sie aber gesondert', async () => {
    const pfad = legePaketAn([{ name: 'a.md', daten: 'A' }], {}, [
      { name: 'extra.exe', daten: 'MZ' },
      { name: '.versteckt', daten: '' },
    ]);
    const { ok, inhalt } = await lesePaketDatei(pfad, OPT);
    expect(ok).toBe(true);
    expect(inhalt.pfade).toEqual(['a.md']);
    expect(inhalt.ueberzaehlig).toEqual(['extra.exe', '.versteckt']);
    expect(inhalt.lies('extra.exe')).toEqual({
      ok: false,
      grund: G.dateiFehlt,
      einzelheit: 'extra.exe',
    });
    expect(inhalt.pruefeAlle()).toEqual({ ok: true });
  });

  it('weist eine gelistete Datei ab, die im Archiv fehlt', async () => {
    const pfad = legeArchivAn([
      { name: BESCHREIBUNG_NAME, daten: beschreibungFuer([{ name: 'a.md', daten: 'A' }]) },
    ]);
    expect(await lesePaketDatei(pfad, OPT)).toEqual({
      ok: false,
      grund: G.dateiFehlt,
      einzelheit: 'a.md',
    });
  });

  it('erkennt eine Datei, deren Inhalt nicht zur Prüfsumme passt, und nennt sie', async () => {
    const files = [
      { path: 'a.md', sha256: sha256(enc('A')), size: 1 },
      { path: 'b.md', sha256: sha256(enc('X')), size: 1 },
    ];
    const pfad = legeArchivAn([
      { name: BESCHREIBUNG_NAME, daten: beschreibungFuer([], { files }) },
      { name: 'a.md', daten: 'A' },
      { name: 'b.md', daten: 'B' },
    ]);
    const { ok, inhalt } = await lesePaketDatei(pfad, OPT);
    expect(ok).toBe(true);
    expect(inhalt.lies('a.md').ok).toBe(true);
    const fehler = { ok: false, grund: G.pruefsumme, einzelheit: 'b.md' };
    expect(inhalt.lies('b.md')).toEqual(fehler);
    expect(inhalt.pruefeAlle()).toEqual(fehler);
  });

  it('weist eine Datei ab, deren Größe nicht zur Liste passt', async () => {
    const files = [{ path: 'a.md', sha256: sha256(enc('A')), size: 2 }];
    const pfad = legeArchivAn([
      { name: BESCHREIBUNG_NAME, daten: beschreibungFuer([], { files }) },
      { name: 'a.md', daten: 'A' },
    ]);
    expect(await grundVon(pfad)).toBe(G.pruefsumme);
  });

  it('meldet einen beschädigten Eintrag als Abweichung von der Prüfsumme', async () => {
    const pfad = legePaketAn([{ name: 'a.md', daten: 'Alpha' }]);
    setzeZentral(pfad, 1, 16, 0x1234, 4);
    const { inhalt } = await lesePaketDatei(pfad, OPT);
    expect(inhalt.pruefeAlle()).toEqual({ ok: false, grund: G.pruefsumme, einzelheit: 'a.md' });
  });
});

describe('Kein Modul der Datenbank (AK6)', () => {
  it('lädt weder src/main/database noch src/shared/database', () => {
    const quelle = path.resolve(fileURLToPath(new URL('../../src', import.meta.url)));
    const laden = createRequire(import.meta.url);
    for (const datei of Object.keys(laden.cache)) {
      if (datei.startsWith(quelle)) delete laden.cache[datei];
    }
    laden('../../src/main/paket/paket-datei.js');
    const geladen = Object.keys(laden.cache)
      .filter((datei) => datei.startsWith(quelle))
      .map((datei) => path.relative(quelle, datei).split(path.sep).join('/'));
    expect(geladen).toEqual(
      expect.arrayContaining([
        'main/paket/paket-datei.js',
        'shared/archive/zip-reader.js',
        'shared/archive/zip-writer.js',
        'shared/paket/paket-beschreibung.js',
        'shared/paket/paket-inhalt.js',
      ]),
    );
    expect(geladen.filter((datei) => /(^|\/)database\//.test(datei))).toEqual([]);
  });
});
