// 4T-000348 (Epic 3E-000062): Bereichs-Index-Persistenz (Area_Cache.mdda).
//
// Zwei Ebenen: (1) reine Container-Funktionen aus mdd-store (Roundtrip, defekte
// bzw. versions-fremde Datei); (2) der Warmstart-Abgleich in backlinks.js ueber
// die oeffentliche API. Der Nachweis, dass unveraenderte Dateien NICHT neu
// geparst werden, laeuft deterministisch: ein manuell geschriebener Cache mit
// bewusst vom Disk-Stand abweichendem Parse-Ergebnis. Stimmen mtime+size, muss
// der Index den Cache-Stand zeigen (kein Neu-Parsen); bei mtime-Mismatch den
// Disk-Stand (Neu-Parsen).
//
// 4T-002072 (Epic 3E-000192): dazu die Untergrenze der Cache-Version 8 (am
// Zug-Zweig 7; beim Nachzug auf den Integrationsstand nach 1.145.0 auf 8, weil
// der Integrationsstand die 7 für die Abfrage-Datei vergeben hat).
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  emptyCacheContainer,
  parseCacheContainer,
  serializeCacheContainer,
  MDDA_CACHE_FILENAME,
  MDDA_CACHE_SCHEMA_VERSION,
  MDD_SCHEMA_VERSION,
} from '../../src/main/documents/mdd-store.js';
import {
  backlinksFor,
  datenbankSicht,
  rootForActiveFile,
  releaseRoot,
  statsFor,
} from '../../src/main/backlinks.js';
import { merkeZwischenspeicher, warteAufZwischenspeicher } from './index-abbau-helfer.js';

// --- Teil 1: Container (rein) -----------------------------------------------

describe('mdd-store — Area_Cache-Container', () => {
  it('emptyCacheContainer hat die erwartete Struktur', () => {
    expect(emptyCacheContainer()).toEqual({
      schemaVersion: MDDA_CACHE_SCHEMA_VERSION,
      linkIndex: { files: {} },
    });
  });

  it('Serialisierung ist kompakt (ohne Einrueckung) und roundtrip-fest', () => {
    const c = emptyCacheContainer();
    c.linkIndex.files['sub/A.md'] = {
      mtimeMs: 123,
      size: 45,
      hash: 'abc',
      // 4T-000354: Properties-Map im parsed-Objekt muss den Roundtrip überstehen.
      parsed: {
        hits: [],
        aliases: ['X'],
        headings: ['h'],
        blockIds: [],
        tags: ['t'],
        properties: { bereich: 'privat', tags: ['rot', 'rund'] },
      },
    };
    const serialized = serializeCacheContainer(c);
    // Kompakt: keine zwei-Leerzeichen-Einrueckung wie bei .mdd/Settings.
    expect(serialized).not.toContain('\n  ');
    const parsed = parseCacheContainer(serialized);
    expect(parsed.ok).toBe(true);
    expect(parsed.container).toEqual(c);
  });

  it('defektes JSON, versions-fremde und strukturell defekte Container werden abgelehnt', () => {
    expect(parseCacheContainer('{ kaputt').ok).toBe(false);
    // 4T-000354: die Vorgänger-Version 1 ist nach dem Bump auf 2 versions-fremd.
    expect(
      parseCacheContainer(JSON.stringify({ schemaVersion: 1, linkIndex: { files: {} } })).ok,
    ).toBe(false);
    // Aktuelle Version, aber linkIndex fehlt bzw. ist strukturell defekt.
    expect(
      parseCacheContainer(JSON.stringify({ schemaVersion: MDDA_CACHE_SCHEMA_VERSION })).ok,
    ).toBe(false);
    expect(
      parseCacheContainer(
        JSON.stringify({ schemaVersion: MDDA_CACHE_SCHEMA_VERSION, linkIndex: { files: [] } }),
      ).ok,
    ).toBe(false);
  });

  // 4T-000354 (Epic 3E-000065): der Cache trägt eine eigene schemaVersion, damit ihr
  // Bump die History-.mdd- und Settings-Container (MDD_SCHEMA_VERSION) nicht
  // invalidiert.
  it('Cache-schemaVersion ist von der History-/Settings-Version entkoppelt', () => {
    expect(MDDA_CACHE_SCHEMA_VERSION).not.toBe(MDD_SCHEMA_VERSION);
    // Ein Container mit der History-/Settings-Version wird vom Cache-Parser als
    // fremd verworfen; die Cache-Version steht damit unabhängig für sich.
    expect(
      parseCacheContainer(
        JSON.stringify({ schemaVersion: MDD_SCHEMA_VERSION, linkIndex: { files: {} } }),
      ).ok,
    ).toBe(false);
  });

  // 4T-002072 (Epic 3E-000192): `blockIds` tragen seither den Namen aus der
  // Kopf-Angabe `table:` einer Datentabelle. Ein Cache der Version 7 (der
  // Integrationsstand vor dem Nachzug) kennt ihn nicht; der Warmstart aus ihm
  // meldete Verweise darauf als defekt.
  it('Cache-schemaVersion ist mindestens 8, ein Cache der Version 7 wird verworfen', () => {
    expect(MDDA_CACHE_SCHEMA_VERSION).toBeGreaterThanOrEqual(8);
    expect(
      parseCacheContainer(JSON.stringify({ schemaVersion: 7, linkIndex: { files: {} } })).ok,
    ).toBe(false);
  });

  // 4T-002502 (Epic 3E-000403): `hits` tragen seither die Wiki-Verweise aus dem
  // Kopf-Block. Ein Cache der Version 8 kennt sie nicht; der Warmstart aus ihm
  // liesse Rückverweise, Graph und Verweis-Felder der Abfrage für unveränderte
  // Dateien ohne sie.
  it('Cache-schemaVersion ist mindestens 9, ein Cache der Version 8 wird verworfen', () => {
    expect(MDDA_CACHE_SCHEMA_VERSION).toBeGreaterThanOrEqual(9);
    expect(
      parseCacheContainer(JSON.stringify({ schemaVersion: 8, linkIndex: { files: {} } })).ok,
    ).toBe(false);
  });

  // 4T-002517 (Epic 3E-000402): `hits` tragen seither die Angabe `abfrage=`
  // einer Dashboard-Kachel. Ein Cache der Version 10 kennt sie nicht; der
  // Warmstart aus ihm liesse den Rückverweis aus dem Dashboard für unveränderte
  // Dateien fehlen.
  it('Cache-schemaVersion ist mindestens 11, ein Cache der Version 10 wird verworfen', () => {
    expect(MDDA_CACHE_SCHEMA_VERSION).toBeGreaterThanOrEqual(11);
    expect(
      parseCacheContainer(JSON.stringify({ schemaVersion: 10, linkIndex: { files: {} } })).ok,
    ).toBe(false);
  });

  // 4T-002782 (Epic 3E-000392): das parsed-Objekt trägt seither die Felder
  // `eigenAnkerVerweise`, `verknuepfungsVerweise` und `blockVerweise`. Ein Cache der Version 11
  // kennt sie nicht; der Warmstart aus ihm liesse solche Verweise in der Liste
  // der Verweise ohne Ziel für unveränderte Dateien fehlen.
  it('Cache-schemaVersion ist mindestens 12, ein Cache der Version 11 wird verworfen', () => {
    expect(MDDA_CACHE_SCHEMA_VERSION).toBeGreaterThanOrEqual(12);
    expect(
      parseCacheContainer(JSON.stringify({ schemaVersion: 11, linkIndex: { files: {} } })).ok,
    ).toBe(false);
  });

  // 4T-003189: Relative Unterseiten-Ziele aus einem Folgeteil tragen seither den
  // Namen der Kopf-Datei. Ein Cache der Version 13 führt sie mit dem Namen der
  // Teil-Datei; der Warmstart aus ihm ließe den Rückverweis auf die Unterseite
  // für unveränderte Dateien fehlen.
  it('Cache-schemaVersion ist mindestens 14, ein Cache der Version 13 wird verworfen', () => {
    expect(MDDA_CACHE_SCHEMA_VERSION).toBeGreaterThanOrEqual(14);
    expect(
      parseCacheContainer(JSON.stringify({ schemaVersion: 13, linkIndex: { files: {} } })).ok,
    ).toBe(false);
  });
});

// --- Teil 2: Warmstart-Abgleich (backlinks-API) ------------------------------

const openRoots = new Set();
let tmpDirs = [];

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-cache-'));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

// Schreibt eine Area_Cache.mdda mit einem einzelnen Datei-Eintrag. mtimeMs/size
// werden per Default aus der realen Datei uebernommen (Abgleich stimmt), koennen
// aber ueberschrieben werden (Mismatch-Test).
function writeCacheFor(root, relPath, hits, overrides = {}) {
  const abs = path.join(root, relPath);
  const st = fs.statSync(abs);
  const container = emptyCacheContainer();
  container.linkIndex.files[relPath] = {
    mtimeMs: overrides.mtimeMs !== undefined ? overrides.mtimeMs : st.mtimeMs,
    size: overrides.size !== undefined ? overrides.size : st.size,
    hash: 'testhash',
    parsed: { hits, aliases: [], headings: [], blockIds: [], tags: [] },
  };
  fs.writeFileSync(
    path.join(root, MDDA_CACHE_FILENAME),
    serializeCacheContainer(container),
    'utf8',
  );
}

async function indexForArea(activeFile, areaRoot) {
  let result = backlinksFor(activeFile, undefined, areaRoot);
  openRoots.add(rootForActiveFile(activeFile, areaRoot));
  for (let i = 0; i < 500 && result.status === 'indexing'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    result = backlinksFor(activeFile, undefined, areaRoot);
  }
  return result;
}

function sourceBasenames(result) {
  return (result.results || []).map((r) => path.basename(r.quelldatei));
}

afterEach(async () => {
  const gemerkt = merkeZwischenspeicher(openRoots);
  vi.useFakeTimers();
  for (const root of openRoots) releaseRoot(root);
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  // 4T-002885: Der Abbau schreibt den Zwischenspeicher noch einmal; erst
  // danach darf der Wegwerf-Ordner weg (index-abbau-helfer.js).
  await warteAufZwischenspeicher(gemerkt);
  openRoots.clear();
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows-Handle ggf. noch gesperrt: Temp-Rest ist unkritisch. */
    }
  }
  tmpDirs = [];
});

describe('backlinks.js — Warmstart aus Area_Cache (4T-000348)', () => {
  it('uebernimmt bei passendem mtime+size das Cache-Parse-Ergebnis (kein Neu-Parsen)', async () => {
    const root = makeRoot();
    // Auf Disk verweist die Quelle auf [[Disk]]; der Cache behauptet [[Cache]].
    write(root, 'Quelle.md', 'Verweis auf [[Disk]]\n');
    write(root, 'Cache.md', '# Cache\n');
    write(root, 'Disk.md', '# Disk\n');
    writeCacheFor(root, 'Quelle.md', [
      {
        zeile: 1,
        linkTyp: 'wiki',
        zielBasename: 'Cache',
        zielAbsolut: null,
        anker: null,
        snippet: '[[Cache]]',
      },
    ]);

    // Cache-Stand gewinnt: Backlink auf Cache.md existiert, auf Disk.md nicht.
    const cacheHit = await indexForArea(path.join(root, 'Cache.md'), root);
    expect(cacheHit.status).toBe('ready');
    expect(sourceBasenames(cacheHit)).toContain('Quelle.md');

    const diskHit = await indexForArea(path.join(root, 'Disk.md'), root);
    expect(sourceBasenames(diskHit)).not.toContain('Quelle.md');
  });

  it('parst bei mtime-Mismatch neu (Cache verworfen)', async () => {
    const root = makeRoot();
    write(root, 'Quelle.md', 'Verweis auf [[Disk]]\n');
    write(root, 'Cache.md', '# Cache\n');
    write(root, 'Disk.md', '# Disk\n');
    // Cache traegt [[Cache]], aber mit veraltetem mtime -> Abgleich schlaegt fehl.
    writeCacheFor(
      root,
      'Quelle.md',
      [
        {
          zeile: 1,
          linkTyp: 'wiki',
          zielBasename: 'Cache',
          zielAbsolut: null,
          anker: null,
          snippet: '[[Cache]]',
        },
      ],
      { mtimeMs: 1 },
    );

    // Disk-Stand gewinnt: Backlink auf Disk.md, nicht auf Cache.md.
    const diskHit = await indexForArea(path.join(root, 'Disk.md'), root);
    expect(diskHit.status).toBe('ready');
    expect(sourceBasenames(diskHit)).toContain('Quelle.md');

    const cacheHit = await indexForArea(path.join(root, 'Cache.md'), root);
    expect(sourceBasenames(cacheHit)).not.toContain('Quelle.md');
  });

  it('loest wurzel-relative md-Link-Ziele aus dem Cache korrekt auf (Umzugs-Toleranz)', async () => {
    const root = makeRoot();
    write(root, 'Quelle.md', '# Quelle ohne Link auf Disk\n');
    write(root, 'Ziel.md', '# Ziel\n');
    // Cache traegt einen md-Link als wurzel-relatives zielRel; beim Laden muss
    // er gegen die aktuelle Wurzel zu einem absoluten Ziel aufgeloest werden.
    writeCacheFor(root, 'Quelle.md', [
      {
        zeile: 1,
        linkTyp: 'md',
        zielBasename: null,
        zielRel: 'Ziel.md',
        anker: null,
        snippet: '[Z](Ziel.md)',
      },
    ]);

    const res = await indexForArea(path.join(root, 'Ziel.md'), root);
    expect(res.status).toBe('ready');
    expect(sourceBasenames(res)).toContain('Quelle.md');
  });
});

// 4T-002081 (Epic 3E-000259, Story 4S-001040 AK6): Die Marke der Abfrage-Datei
// im Warmstart. Version 6 kannte `db-query` nicht und führte für eine solche
// Datei leere Marken; ein Warmstart aus ihr übernähme diesen Stand für jede
// unveränderte Datei, und die Abfrage-Datei fehlte in der Übersicht der
// Datenbank. Die Version ist deshalb angehoben, und ein Cache der Version 6
// wird verworfen.
describe('Warmstart: Marke der Abfrage-Datei (4T-002081)', () => {
  // Die Version, die die Marke `query` nicht kannte. Bewusst als Zahl und nicht
  // als `MDDA_CACHE_SCHEMA_VERSION - 1`: Sonst bestünde der Fall auch dann,
  // wenn die Version gar nicht angehoben worden wäre.
  const VERSION_OHNE_ABFRAGE_MARKE = 6;
  const ABFRAGE = ['---', 'db-query:', '---', '', '```perspective-query', 'LIST', '```', ''].join(
    '\n',
  );

  // Ein Cache, der für die unveränderte Abfrage-Datei leere Marken führt, wie
  // ihn Version 6 geschrieben hätte.
  function schreibeCacheOhneMarke(root, version) {
    const st = fs.statSync(path.join(root, 'Abfrage.md'));
    const container = emptyCacheContainer();
    container.schemaVersion = version;
    container.linkIndex.files['Abfrage.md'] = {
      mtimeMs: st.mtimeMs,
      size: st.size,
      hash: 'testhash',
      parsed: { hits: [], aliases: [], headings: [], blockIds: [], tags: [], dbKinds: [] },
    };
    fs.writeFileSync(
      path.join(root, MDDA_CACHE_FILENAME),
      serializeCacheContainer(container),
      'utf8',
    );
  }

  function markenVon(root) {
    const { status, sicht } = datenbankSicht(null, root);
    expect(status).toBe('ready');
    return sicht.dbKindsPerFile.get(path.join(root, 'Abfrage.md')) || [];
  }

  it('die Version ist über die gestiegen, die die Marke nicht kannte', () => {
    expect(MDDA_CACHE_SCHEMA_VERSION).toBeGreaterThan(VERSION_OHNE_ABFRAGE_MARKE);
  });

  it('verwirft einen Cache der Vorgänger-Version und erkennt die unveränderte Abfrage-Datei', async () => {
    const root = makeRoot();
    write(root, 'Abfrage.md', ABFRAGE);
    schreibeCacheOhneMarke(root, VERSION_OHNE_ABFRAGE_MARKE);
    const res = await indexForArea(path.join(root, 'Abfrage.md'), root);
    expect(res.status).toBe('ready');
    expect(markenVon(root)).toEqual(['query']);
  });

  it('Gegenprobe: ein Cache der laufenden Version wird übernommen, auch mit seinen Marken', async () => {
    // Belegt, dass der Fall davor am Verwerfen hängt und nicht an einem
    // Neu-Parsen, das ohnehin stattfände.
    const root = makeRoot();
    write(root, 'Abfrage.md', ABFRAGE);
    schreibeCacheOhneMarke(root, MDDA_CACHE_SCHEMA_VERSION);
    const res = await indexForArea(path.join(root, 'Abfrage.md'), root);
    expect(res.status).toBe('ready');
    expect(markenVon(root)).toEqual([]);
  });
});

// 4T-002782 (Epic 3E-000392, Zweitblick Runde 1, Frage b, und Runde 2,
// Befund 1): Die Prüf-Verweise der Liste «Verweise ohne Ziel» im Warmstart.
// Unverändert übernimmt der Index sie aus dem Zwischenspeicher; eine geänderte
// Datei wird neu gelesen, und ihr Stand ersetzt den gespeicherten vollständig,
// auch wenn er leer ist. Die Herkunft der Block-Treffer (`blockVerweise`) wirkt
// erst bei ausgeschalteter Block-Erweiterung; deshalb prüfen die Fälle auch mit
// ausgeschaltetem Dashboard, und ein eigener Fall liest die geschriebene Datei.
describe('Warmstart: Prüf-Verweise der Liste «Verweise ohne Ziel» (4T-002782)', () => {
  const NOTIZ = '# Notiz\nohne Verweis\n';
  const T = '```';
  // Ein Kachel-Treffer, den es nur im Zwischenspeicher gibt: Erscheint er in
  // der Liste, stammt der Stand aus dem Zwischenspeicher.
  const KACHEL_TREFFER = {
    zeile: 3,
    linkTyp: 'wiki',
    zielBasename: 'Fehlt-Abfrage',
    zielAbsolut: null,
    anker: null,
    snippet: '!kachel liste abfrage=Fehlt-Abfrage',
  };

  function schreibeCacheMitPruefVerweisen(root, overrides = {}) {
    const st = fs.statSync(path.join(root, 'Notiz.md'));
    const container = emptyCacheContainer();
    container.linkIndex.files['Notiz.md'] = {
      mtimeMs: overrides.mtimeMs !== undefined ? overrides.mtimeMs : st.mtimeMs,
      size: st.size,
      hash: 'testhash',
      parsed: {
        hits: [KACHEL_TREFFER],
        aliases: [],
        headings: ['notiz'],
        blockIds: [],
        tags: [],
        eigenAnkerVerweise: [{ zeile: 2, wortlaut: '[[#Weg]]', anker: 'Weg', art: 'wiki' }],
        verknuepfungsVerweise: [{ zeile: 2, wortlaut: '[[@zt:Da]]', prefix: 'zt', ziel: 'Da' }],
        blockVerweise: [{ zeile: 3, art: 'kachel' }],
      },
    };
    fs.writeFileSync(
      path.join(root, MDDA_CACHE_FILENAME),
      serializeCacheContainer(container),
      'utf8',
    );
  }

  function pruefVerweise(root, schalter = {}) {
    const r = statsFor(root, { verweiseOhneZiel: schalter });
    expect(r.status).toBe('ready');
    return {
      eintraege: r.verweiseOhneZiel.eintraege.map((e) => e.verweis).sort(),
      verknuepfungen: r.verweiseOhneZiel.verknuepfungen.map((v) => v.verweis),
    };
  }

  it('übernimmt die Prüf-Verweise einer unveränderten Datei aus dem Zwischenspeicher', async () => {
    const root = makeRoot();
    write(root, 'Notiz.md', NOTIZ);
    schreibeCacheMitPruefVerweisen(root);
    const res = await indexForArea(path.join(root, 'Notiz.md'), root);
    expect(res.status).toBe('ready');
    expect(pruefVerweise(root)).toEqual({
      eintraege: ['[[#Weg]]', 'abfrage=Fehlt-Abfrage'],
      verknuepfungen: ['[[@zt:Da]]'],
    });
    // Die Herkunft der Kachel kommt aus dem Zwischenspeicher: Ohne sie bliebe
    // der Treffer bei ausgeschaltetem Dashboard in der Liste.
    expect(pruefVerweise(root, { dashboardAktiv: false })).toEqual({
      eintraege: ['[[#Weg]]'],
      verknuepfungen: ['[[@zt:Da]]'],
    });
  });

  // Zweitblick zu 3E-000392, Hinweis A4: Ein beschädigter Eintrag in den
  // Prüf-Verweisen bricht die Erhebung nicht ab; er fällt beim Laden heraus.
  it('lässt beschädigte Einträge der Prüf-Verweise beim Laden fallen', async () => {
    const root = makeRoot();
    write(root, 'Notiz.md', NOTIZ);
    schreibeCacheMitPruefVerweisen(root);
    const cachePfad = path.join(root, MDDA_CACHE_FILENAME);
    const geparst = parseCacheContainer(fs.readFileSync(cachePfad, 'utf8'));
    expect(geparst.ok).toBe(true);
    const parsed = geparst.container.linkIndex.files['Notiz.md'].parsed;
    parsed.eigenAnkerVerweise = [null, 7, ...parsed.eigenAnkerVerweise];
    parsed.verknuepfungsVerweise = ['kaputt', ...parsed.verknuepfungsVerweise];
    parsed.blockVerweise = [[1], ...parsed.blockVerweise];
    fs.writeFileSync(cachePfad, serializeCacheContainer(geparst.container), 'utf8');
    const res = await indexForArea(path.join(root, 'Notiz.md'), root);
    expect(res.status).toBe('ready');
    expect(pruefVerweise(root)).toEqual({
      eintraege: ['[[#Weg]]', 'abfrage=Fehlt-Abfrage'],
      verknuepfungen: ['[[@zt:Da]]'],
    });
  });

  it('ersetzt sie bei einer geänderten Datei vollständig durch den neu gelesenen Stand', async () => {
    const root = makeRoot();
    write(root, 'Notiz.md', NOTIZ);
    schreibeCacheMitPruefVerweisen(root, { mtimeMs: 1 });
    const res = await indexForArea(path.join(root, 'Notiz.md'), root);
    expect(res.status).toBe('ready');
    expect(pruefVerweise(root)).toEqual({ eintraege: [], verknuepfungen: [] });
  });

  it('schreibt die Prüf-Verweise samt Herkunft der Block-Treffer in den Zwischenspeicher', async () => {
    const root = makeRoot();
    write(
      root,
      'Notiz.md',
      [
        '# Notiz', // 1
        `${T}perspective-dashboard`, // 2
        '!kachel liste abfrage=Fehlt-Abfrage', // 3
        T, // 4
        '[[#Weg]] [[@zt:Da]]', // 5
        '',
      ].join('\n'),
    );
    const res = await indexForArea(path.join(root, 'Notiz.md'), root);
    expect(res.status).toBe('ready');
    // Der Index schreibt den Zwischenspeicher sonst erst drei Sekunden nach dem
    // Aufbau. Der Abbau der Wurzel schreibt ihn sofort; die Freigabe-Frist wird
    // dafür wie im afterEach mit vorgestellter Uhr übersprungen, damit der Fall
    // ohne reale Wartezeit auskommt.
    vi.useFakeTimers();
    releaseRoot(rootForActiveFile(path.join(root, 'Notiz.md'), root));
    vi.advanceTimersByTime(61_000);
    vi.useRealTimers();
    openRoots.delete(rootForActiveFile(path.join(root, 'Notiz.md'), root));
    const cachePfad = path.join(root, MDDA_CACHE_FILENAME);
    let eintrag = null;
    for (let i = 0; i < 100 && !eintrag; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (!fs.existsSync(cachePfad)) continue;
      const geparst = parseCacheContainer(fs.readFileSync(cachePfad, 'utf8'));
      if (geparst.ok) eintrag = geparst.container.linkIndex.files['Notiz.md'] || null;
    }
    expect(eintrag).not.toBeNull();
    expect(eintrag.parsed.eigenAnkerVerweise).toEqual([
      { zeile: 5, wortlaut: '[[#Weg]]', anker: 'Weg', art: 'wiki' },
    ]);
    expect(eintrag.parsed.verknuepfungsVerweise).toEqual([
      { zeile: 5, wortlaut: '[[@zt:Da]]', prefix: 'zt', ziel: 'Da' },
    ]);
    expect(eintrag.parsed.blockVerweise).toEqual([{ zeile: 3, art: 'kachel' }]);
  });
});
