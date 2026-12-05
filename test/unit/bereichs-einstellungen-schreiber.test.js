// 4T-002946 (Epic 3E-000451, Weg W17): Der eine Schreiber der Bereichsdatei
// `Area_Settings.mdda`. Geprüft wird an echten Temp-Verzeichnissen, weil der
// Gegenstand das Lesen, Vergleichen und Ersetzen einer Datei ist.
//
// Die Fälle des Schreibers: eine eingeschobene Änderung bleibt; dreimal
// eingeschoben `collision`; belegte Schreib-Sperre `busy`; nur die Alt-Datei
// mit gescheitertem Umbenennen (AK6); eine unlesbare `.mdda` neben einer
// `.mddb` (Lesefehler mit Code, kein Umbenennen); eine Abweisung durch den
// Schutz der Definition (Urteil mit Code, nichts geschrieben); eine fehlende
// Datei, die zwischen Lesen und Schreiben fremd entsteht. Dazu die Kanäle
// Lesezeichen (AK7), Datenbank-Anzeige und Historien-Vorgabe.
//
// **Der Einschub sitzt in der Änderung selbst.** Der Rückruf `aendere` läuft
// zwischen dem Lesen und dem verglichenen Schreiben; schreibt ein Fall dort
// von Hand eine fremde Fassung, ist das genau die Lage «ein anderer Weg hat
// zwischen Lesen und Schreiben geschrieben». Der fremde Schreiber geht dabei
// bewusst an der Reihe vorbei, wie ein Weg, der sie nicht kennt.
//
// **Alle Module kommen über `require` aus einem Modul-Graphen**, damit Spion,
// Sperr-Fassung und Platz-Tafel dasselbe Modul-Objekt treffen wie der Weg
// (Vorbild books-angaben.test.js, 4T-002879).
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fspR = require('node:fs/promises');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const {
  createAreaConfig,
  normalisiereDatenbankKonfig,
} = require('../../src/main/area/area-config.js');
const mddStore = require('../../src/main/documents/mdd-store.js');
const { registerAreaFeaturesIpc } = require('../../src/main/ipc/area-features.js');
const { registerAreasIpc } = require('../../src/main/ipc/areas.js');
const { registerHistoryIpc } = require('../../src/main/ipc/history.js');
const { DEFAULT_LOCK_FOLDER_NAME } = require('../../src/shared/database/lock-folder-name.js');

let tmpDirs = [];

afterEach(() => {
  reihe._ruecksetzenFuerPruefungen();
  vi.restoreAllMocks();
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs = [];
});

// --- Aufbau ------------------------------------------------------------------------------

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-bereichsdatei-'));
  tmpDirs.push(dir);
  return dir;
}

function mddaPath(root) {
  return path.join(root, mddStore.MDDA_FILENAME);
}

function mddbPath(root) {
  return path.join(root, mddStore.LEGACY_MDDB_FILENAME);
}

function areaConfig() {
  return createAreaConfig({
    getStore: () => null,
    areaOfWindow: () => null,
    markSelfWriting: vi.fn(),
    mddStore,
    attachmentPath: {},
    resolveTemplatesConfig: () => ({}),
  });
}

// Eine Bereichsdatei von Hand: Der Aufbau nimmt nicht den Weg, den der Fall
// prüft (test/README).
function schreibeVonHand(ziel, settings) {
  const container = mddStore.emptySettingsContainer();
  Object.assign(container.settings, settings);
  fs.writeFileSync(ziel, mddStore.serializeContainer(container), 'utf8');
}

function leseSettings(root) {
  if (!fs.existsSync(mddaPath(root))) return undefined;
  return JSON.parse(fs.readFileSync(mddaPath(root), 'utf8')).settings;
}

// --- Einschub zwischen Lesen und Schreiben -----------------------------------------------

describe('Der Schreiber der Bereichsdatei (4T-002946, Weg W17)', () => {
  it('nimmt eine eingeschobene Änderung auf: beide Änderungen stehen danach in der Datei', async () => {
    const root = makeRoot();
    schreibeVonHand(mddaPath(root), { startPage: 'Start.md' });
    const cfg = areaConfig();
    let laeufe = 0;

    const ergebnis = await cfg.aendereBereichsEinstellungen(root, (container) => {
      laeufe += 1;
      if (laeufe === 1) schreibeVonHand(mddaPath(root), { startPage: 'Start.md', history: true });
      container.settings.workflows = { list: [] };
      return container;
    });

    expect(ergebnis).toMatchObject({ ok: true, geschrieben: true });
    expect(laeufe).toBe(2);
    expect(leseSettings(root)).toEqual({
      startPage: 'Start.md',
      history: true,
      workflows: { list: [] },
    });
  });

  it('meldet nach drei eingeschobenen Änderungen «collision» und lässt die fremde stehen', async () => {
    const root = makeRoot();
    schreibeVonHand(mddaPath(root), { startPage: 'Start.md' });
    const cfg = areaConfig();
    let laeufe = 0;

    const ergebnis = await cfg.aendereBereichsEinstellungen(root, (container) => {
      laeufe += 1;
      schreibeVonHand(mddaPath(root), { startPage: 'Start.md', fremd: laeufe });
      container.settings.eigen = true;
      return container;
    });

    expect(ergebnis).toEqual({ ok: false, code: 'collision', error: 'collision' });
    expect(laeufe).toBe(3);
    expect(leseSettings(root)).toEqual({ startPage: 'Start.md', fremd: 3 });
  });

  it('meldet eine belegte Schreib-Sperre als «busy» und schreibt nichts', async () => {
    const root = makeRoot();
    schreibeVonHand(mddaPath(root), { startPage: 'Start.md' });
    const vorher = fs.readFileSync(mddaPath(root), 'utf8');
    const leer = makeRoot();
    const cfg = areaConfig();
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });
    const aendere = (container) => {
      container.settings.history = true;
      return container;
    };

    expect(await cfg.aendereBereichsEinstellungen(root, aendere)).toEqual({
      ok: false,
      code: 'busy',
      error: 'busy',
    });
    expect(await cfg.aendereBereichsEinstellungen(leer, aendere)).toEqual({
      ok: false,
      code: 'busy',
      error: 'busy',
    });
    expect(fs.readFileSync(mddaPath(root), 'utf8')).toBe(vorher);
    expect(fs.existsSync(mddaPath(leer))).toBe(false);
  });

  // AK6: Besteht nur die Alt-Datei und scheitert ihr Umbenennen, ist ihr
  // Inhalt der Ausgangsstand. Vorher entstand die neue `.mdda` aus einem
  // leeren Behälter, und die alten Angaben fehlten in ihr.
  it('verliert keine alte Angabe, wenn nur die .mddb besteht und ihr Umbenennen scheitert', async () => {
    const root = makeRoot();
    schreibeVonHand(mddbPath(root), { startPage: 'Alt.md', history: true });
    const echtesUmbenennen = fspR.rename;
    let versucht = 0;
    vi.spyOn(fspR, 'rename').mockImplementation(async (von, nach) => {
      if (path.resolve(String(von)) === path.resolve(mddbPath(root))) {
        versucht += 1;
        const fehler = new Error('EPERM: Umbenennen verweigert');
        fehler.code = 'EPERM';
        throw fehler;
      }
      return echtesUmbenennen(von, nach);
    });
    const cfg = areaConfig();

    expect(await cfg.writeAreaDatabaseConfig(root, { overviewOnOpen: true })).toEqual({ ok: true });

    expect(versucht).toBeGreaterThan(0);
    expect(leseSettings(root)).toEqual({
      startPage: 'Alt.md',
      history: true,
      database: { overviewOnOpen: true },
    });
    expect(fs.existsSync(mddbPath(root))).toBe(true);
  });

  // Eine nur unlesbare `.mdda` ist kein «fehlt»: Ohne den festgehaltenen
  // Lesefehler zöge die Migration die `.mddb` über die `.mdda`, und deren
  // Inhalt wäre verloren.
  it('meldet einen Lesefehler der .mdda und zieht die .mddb nicht über sie', async () => {
    const root = makeRoot();
    schreibeVonHand(mddaPath(root), { startPage: 'A.md' });
    schreibeVonHand(mddbPath(root), { startPage: 'B.md' });
    const mddaVorher = fs.readFileSync(mddaPath(root), 'utf8');
    const mddbVorher = fs.readFileSync(mddbPath(root), 'utf8');
    const echtesLesen = fspR.readFile;
    vi.spyOn(fspR, 'readFile').mockImplementation(async (p, ...rest) => {
      if (path.resolve(String(p)) === path.resolve(mddaPath(root))) {
        const fehler = new Error('EACCES: Lesen verweigert');
        fehler.code = 'EACCES';
        throw fehler;
      }
      return echtesLesen(p, ...rest);
    });
    const umbenennen = vi.spyOn(fspR, 'rename');
    const cfg = areaConfig();
    let laeufe = 0;

    const ergebnis = await cfg.aendereBereichsEinstellungen(root, (container) => {
      laeufe += 1;
      container.settings.history = true;
      return container;
    });

    expect(ergebnis).toEqual({ ok: false, code: 'EACCES', error: 'EACCES: Lesen verweigert' });
    expect(laeufe).toBe(0);
    expect(umbenennen).not.toHaveBeenCalled();
    expect(fs.readFileSync(mddaPath(root), 'utf8')).toBe(mddaVorher);
    expect(fs.readFileSync(mddbPath(root), 'utf8')).toBe(mddbVorher);
  });

  it('weist der Schutz der Definition ab, kommt das Urteil mit Code zurück und nichts wird geschrieben', async () => {
    const root = makeRoot();
    schreibeVonHand(mddaPath(root), { startPage: 'Start.md' });
    const vorher = fs.readFileSync(mddaPath(root), 'utf8');
    reihe.setzeDefinitionsPruefung(async () => ({ abgewiesen: true, code: 'x' }));
    const cfg = areaConfig();
    let laeufe = 0;

    const ergebnis = await cfg.aendereBereichsEinstellungen(root, (container) => {
      laeufe += 1;
      container.settings.history = true;
      return container;
    });

    expect(ergebnis).toEqual({
      ok: false,
      code: 'definitionAbgewiesen',
      error: 'definitionAbgewiesen',
      urteil: { abgewiesen: true, code: 'x' },
    });
    // Eine Abweisung ist kein Zusammenstoß: kein zweiter Lauf.
    expect(laeufe).toBe(1);
    expect(fs.readFileSync(mddaPath(root), 'utf8')).toBe(vorher);
  });

  it('fehlt die Datei und wird sie zwischen Lesen und Schreiben fremd angelegt, stehen beide Änderungen darin', async () => {
    const root = makeRoot();
    const cfg = areaConfig();
    let laeufe = 0;

    const ergebnis = await cfg.aendereBereichsEinstellungen(root, (container) => {
      laeufe += 1;
      if (laeufe === 1) schreibeVonHand(mddaPath(root), { startPage: 'Fremd.md' });
      container.settings.history = true;
      return container;
    });

    expect(ergebnis).toMatchObject({ ok: true, geschrieben: true });
    expect(laeufe).toBe(2);
    expect(leseSettings(root)).toEqual({ startPage: 'Fremd.md', history: true });
  });
});

// --- AK7: Wirkung nach außen erst nach dem Schreiben, und nur einmal ---------------------

describe('Lesezeichen setzen mit erzwungenem zweitem Versuch (4T-002946, AK7)', () => {
  it('lässt die Änderung zweimal laufen, schreibt sie einmal und ruft genau einmal danach aus', async () => {
    const root = makeRoot();
    schreibeVonHand(mddaPath(root), { startPage: 'Start.md' });
    const cfg = areaConfig();
    let laeufe = 0;
    // Der Schreiber der Verdrahtung, mit einem Zähler um die Änderung und
    // einem fremden Schreiben im ersten Lauf.
    const aendereBereichsEinstellungen = (rootPath, aendere) =>
      cfg.aendereBereichsEinstellungen(rootPath, (container, info) => {
        laeufe += 1;
        if (laeufe === 1) schreibeVonHand(mddaPath(root), { startPage: 'Start.md', history: true });
        return aendere(container, info);
      });
    const rundrufe = [];
    const broadcast = (kanal, nutzlast) =>
      rundrufe.push({ kanal, nutzlast, settings: leseSettings(root) });
    const kanaele = new Map();
    registerAreaFeaturesIpc((kanal, fn) => kanaele.set(kanal, fn), {
      senderWindow: () => ({}),
      areaOfWindow: () => ({ name: 'Bereich', rootPath: root }),
      broadcast,
      readAreaJournalsConfig: async () => undefined,
      readAreaCalendarConfig: async () => undefined,
      writeAreaCalendarConfig: async () => ({ ok: true }),
      aendereBereichsEinstellungen,
      readAreaSidebarVariantsConfig: async () => undefined,
      readAreaBookmarksConfig: async () => undefined,
    });
    const lesezeichen = [{ type: 'file', id: 'b1', filePath: 'a.md' }];

    const ergebnis = await kanaele.get('bookmarks:setAreaConfig')({}, lesezeichen);

    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.config).toHaveLength(1);
    expect(laeufe).toBe(2);
    const settings = leseSettings(root);
    expect(settings.startPage).toBe('Start.md');
    expect(settings.history).toBe(true);
    expect(settings.bookmarks).toEqual(ergebnis.config);
    expect(rundrufe).toHaveLength(1);
    expect(rundrufe[0].kanal).toBe('bookmarks:changed');
    expect(rundrufe[0].nutzlast).toEqual({ rootPath: root });
    // Beim Rundruf steht die Änderung schon in der Datei.
    expect(rundrufe[0].settings.bookmarks).toEqual(ergebnis.config);
  });
});

// --- area:setDatabaseConfig: zwei Schreibvorgänge in einem Platz -------------------------

describe('area:setDatabaseConfig hält den Platz über beide Schreibvorgänge (4T-002946)', () => {
  it('lässt eine dazwischen angestoßene Änderung warten und verliert sie nicht', async () => {
    const root = makeRoot();
    fs.mkdirSync(path.join(root, DEFAULT_LOCK_FOLDER_NAME));
    schreibeVonHand(mddaPath(root), { history: true });
    const cfg = areaConfig();
    const ablauf = [];
    let ersterFertig;
    const ersterGeschrieben = new Promise((resolve) => {
      ersterFertig = resolve;
    });
    let angestossen;
    const startseiteAngestossen = new Promise((resolve) => {
      angestossen = resolve;
    });
    let aufrufe = 0;
    const writeAreaDatabaseConfig = async (p, config, optionen) => {
      aufrufe += 1;
      const nummer = aufrufe;
      // Das zweite Schreiben beginnt erst, wenn die fremde Änderung schon
      // angestoßen ist; ohne den gemeinsamen Platz liefe sie dazwischen.
      if (nummer === 2) await startseiteAngestossen;
      const ergebnis = await cfg.writeAreaDatabaseConfig(p, config, optionen);
      ablauf.push(`datenbank-${nummer}`);
      if (nummer === 1) ersterFertig();
      return ergebnis;
    };
    const kanaele = new Map();
    registerAreasIpc((kanal, fn) => kanaele.set(kanal, fn), {
      senderWindow: () => ({}),
      areaOfWindow: () => ({ rootPath: root, name: 'Bereich' }),
      workspacesState: [],
      setWorkspacesState: () => {},
      workspacesChanged: () => {},
      readAreaDatabaseConfig: (p) => cfg.readAreaDatabaseConfig(p),
      writeAreaDatabaseConfig,
      normalisiereDatenbankKonfig,
      sperrOrdnerNeuBeziehen: async () => {},
      sperrVerwaltung: { lebendeSperren: async () => ({ ok: true, ordner: '', sperren: [] }) },
    });

    const setzen = kanaele.get('area:setDatabaseConfig')(
      {},
      { overviewOnOpen: true, lockFolderName: '.eigene-sperren' },
    );
    // Angestoßen wird von außerhalb des Vorgangs, wie ein zweiter Kanal-Aufruf.
    await ersterGeschrieben;
    const startseite = cfg
      .writeAreaStartPage(root, 'Start.md')
      .then((r) => (ablauf.push('startseite'), r));
    angestossen();

    expect(await setzen).toEqual({ ok: true });
    expect(await startseite).toEqual({ ok: true });
    expect(aufrufe).toBe(2);
    expect(ablauf).toEqual(['datenbank-1', 'datenbank-2', 'startseite']);
    expect(fs.existsSync(path.join(root, '.eigene-sperren'))).toBe(true);
    expect(leseSettings(root)).toEqual({
      history: true,
      startPage: 'Start.md',
      database: { overviewOnOpen: true, lockFolderName: '.eigene-sperren' },
    });
  });
});

// --- history:setAreaDefault, die zwölfte Schreibstelle ------------------------------------

describe('Historien-Vorgabe des Bereichs über den Schreiber (4T-002946, Weg W17)', () => {
  function kanal(root, aendereBereichsEinstellungen) {
    const kanaele = new Map();
    registerHistoryIpc((name, fn) => kanaele.set(name, fn), {
      senderWindow: () => ({}),
      areaOfWindow: () => ({ name: 'Bereich', rootPath: root }),
      mddStore,
      mddSuspendedPaths: new Set(),
      mddPathFor: (p) => p.replace(/.md$/, '.mdd'),
      mddKeyOf: (p) => p,
      resolveHistoryFor: async () => ({ effective: false }),
      readPreviousTextFor: async () => '',
      notifyMddDefect: () => {},
      readAreaHistoryDefault: async () => undefined,
      aendereBereichsEinstellungen,
      writeBlockDataMutation: async () => ({ ok: true }),
      broadcast: () => {},
    });
    return kanaele.get('history:setAreaDefault');
  }

  it('setzt die Vorgabe am frischen Stand; eine eingeschobene Änderung bleibt', async () => {
    const root = makeRoot();
    schreibeVonHand(mddaPath(root), { startPage: 'Start.md' });
    const cfg = areaConfig();
    let laeufe = 0;
    const aendere = (rootPath, f) =>
      cfg.aendereBereichsEinstellungen(rootPath, (container, info) => {
        laeufe += 1;
        if (laeufe === 1) schreibeVonHand(mddaPath(root), { startPage: 'Neu.md' });
        return f(container, info);
      });
    const ergebnis = await kanal(root, aendere)({}, true);
    expect(ergebnis).toEqual({ ok: true });
    expect(laeufe).toBe(2);
    expect(leseSettings(root)).toEqual({ startPage: 'Neu.md', history: true });
  });

  it('«erben» ohne Bereichsdatei legt keine an', async () => {
    const root = makeRoot();
    const cfg = areaConfig();
    const ergebnis = await kanal(root, cfg.aendereBereichsEinstellungen)({}, null);
    expect(ergebnis).toEqual({ ok: true });
    expect(fs.existsSync(mddaPath(root))).toBe(false);
  });

  it('meldet «belegt» mit Code und schreibt nichts', async () => {
    const root = makeRoot();
    schreibeVonHand(mddaPath(root), { history: false });
    const vorher = fs.readFileSync(mddaPath(root), 'utf8');
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });
    const ergebnis = await kanal(root, areaConfig().aendereBereichsEinstellungen)({}, true);
    expect(ergebnis).toMatchObject({ ok: false, code: 'busy' });
    expect(fs.readFileSync(mddaPath(root), 'utf8')).toBe(vorher);
  });
});
