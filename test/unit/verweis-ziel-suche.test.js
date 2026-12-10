// 4T-002935 (Epic 3E-000454): Die gemeinsame Ziel-Suche der Verweise
// (`sucheVerweisZiel`, src/main/index/ziel-aufloesung.js) und das Urteil des
// Anker-Umbenennens über das eigene Dokument (`eigeneAnkerZiele`,
// src/shared/block-anchors.js). Die Wege im Zusammenspiel prüft die
// Wächter-Tafel test/unit/renderer/verweis-ziel-tafel.test.js; hier stehen
// die Grenzfälle der beiden Bausteine.
import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require_ = createRequire(import.meta.url);
const fsp = require_('node:fs/promises');
const { sucheVerweisZiel } = require_('../../src/main/index/ziel-aufloesung.js');
const subpages = require_('../../src/shared/subpages.js');
const { eigeneAnkerZiele, rewriteAnchorReferences } = require_('../../src/shared/block-anchors.js');
const { setPlatformForTests } = require_('../../src/shared/platform.js');

let basis;
let bereich;

function schreibe(relPfad, inhalt = '# x\n') {
  const p = path.join(bereich, relPfad);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, inhalt);
  return p;
}

beforeAll(() => {
  basis = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ziel-suche-'));
  bereich = path.join(basis, 'bereich');
  schreibe('Quelle.md');
  schreibe('Ziel.md');
  schreibe('bild.png', 'png');
  schreibe('x/Gleich.md');
  schreibe('y/Gleich.md');
  fs.mkdirSync(path.join(basis, 'nachbar'), { recursive: true });
  fs.writeFileSync(path.join(basis, 'nachbar', 'Draussen.md'), '# d\n');
});

afterAll(() => {
  fs.rmSync(basis, { recursive: true, force: true });
});

// Namens-Suche als Attrappe: antwortet mit den Kandidaten je Name.
function index(tafel) {
  return (_basePath, name) => {
    const eintrag = tafel[name];
    if (!eintrag) return { status: 'ready', candidates: [] };
    return {
      status: 'ready',
      candidates: eintrag.candidates,
      konflikt: eintrag.konflikt || null,
      viaAlias: eintrag.viaAlias || null,
    };
  };
}

function suche(ziel, art, optionen = {}) {
  return sucheVerweisZiel({
    basePath: path.join(bereich, 'Quelle.md'),
    ziel,
    art,
    areaRoot: 'areaRoot' in optionen ? optionen.areaRoot : bereich,
    subpages,
    zielImIndex: optionen.zielImIndex || index({}),
  });
}

describe('sucheVerweisZiel: Markdown-Verweis (Art pfad)', () => {
  it('ein vorhandener Pfad, mit Markdown-Kennung', async () => {
    expect(await suche('Ziel.md', 'pfad')).toEqual({
      ok: true,
      path: path.join(bereich, 'Ziel.md'),
      markdown: true,
    });
  });

  it('ein Bild ist kein Markdown und geht an die Anlage', async () => {
    const r = await suche('bild.png', 'pfad');
    expect(r).toEqual({ ok: true, path: path.join(bereich, 'bild.png'), markdown: false });
  });

  it('kodierte Leerzeichen werden gelesen wie in der Lese-Ansicht', async () => {
    schreibe('Mit Leer.md');
    const r = await suche('Mit%20Leer.md', 'pfad');
    expect(r.ok && r.path).toBe(path.join(bereich, 'Mit Leer.md'));
  });

  it('ein fehlender Pfad sucht nicht im Index und meldet «nicht gefunden»', async () => {
    let gefragt = false;
    const r = await suche('Fehlt.md', 'pfad', {
      zielImIndex: () => {
        gefragt = true;
        return { status: 'ready', candidates: [path.join(bereich, 'Ziel.md')] };
      },
    });
    expect(r).toEqual({ ok: false, error: 'not found' });
    expect(gefragt).toBe(false);
  });

  it('außerhalb des Bereichs: abgewiesen', async () => {
    expect(await suche('../nachbar/Draussen.md', 'pfad')).toEqual({
      ok: false,
      error: 'outside area root',
    });
  });

  it('ein Bereich, der beide enthält, öffnet auch den Nachbarn', async () => {
    const r = await suche('../nachbar/Draussen.md', 'pfad', { areaRoot: basis });
    expect(r.ok && r.path).toBe(path.join(basis, 'nachbar', 'Draussen.md'));
  });
});

// Antwort 5 der Steuerung vom 2026-11-27 (Option A): Ohne Bereich endet die
// Grenze am Ordner des Dokuments wie bei Einbettung und Anlage. Die Prüfung
// steht vor jedem Zugriff; dass `fs.access` nie gefragt wird, belegt, dass eine
// Freigabe-Adresse keine Verbindung zum fremden Rechner auslöst.
describe('sucheVerweisZiel: Grenze ohne Bereich ist der Ordner des Dokuments', () => {
  const DRAUSSEN = { ok: false, error: 'outside document folder' };
  let zugriffe;
  let spion;

  beforeEach(() => {
    zugriffe = [];
    const echt = fsp.access.bind(fsp);
    spion = vi.spyOn(fsp, 'access').mockImplementation((p, ...rest) => {
      zugriffe.push(String(p));
      return echt(p, ...rest);
    });
  });

  afterEach(() => spion.mockRestore());

  it('Verweis nach oben: abgewiesen, mit eigenem Grund', async () => {
    expect(await suche('../nachbar/Draussen.md', 'pfad', { areaRoot: null })).toEqual(DRAUSSEN);
    expect(await suche('../nachbar/Draussen', 'name', { areaRoot: null })).toEqual(DRAUSSEN);
    expect(zugriffe).toEqual([]);
  });

  it.skipIf(process.platform !== 'win32')('anderes Laufwerk: abgewiesen ohne Zugriff', async () => {
    const fremd = path.parse(bereich).root.toUpperCase().startsWith('Z') ? 'Y:' : 'Z:';
    expect(await suche(`${fremd}/fremd/a.md`, 'pfad', { areaRoot: null })).toEqual(DRAUSSEN);
    expect(await suche(`${fremd}\\fremd\\a.md`, 'pfad', { areaRoot: null })).toEqual(DRAUSSEN);
    expect(zugriffe).toEqual([]);
  });

  it('Freigabe-Adresse: abgewiesen, bevor irgendetwas gefragt wird', async () => {
    expect(await suche('//server/freigabe/a.md', 'pfad', { areaRoot: null })).toEqual(DRAUSSEN);
    if (process.platform === 'win32') {
      expect(await suche('\\\\server\\freigabe\\a.md', 'pfad', { areaRoot: null })).toEqual(
        DRAUSSEN,
      );
    }
    expect(zugriffe).toEqual([]);
  });

  it('absoluter Pfad und Unterordner im Ordner des Dokuments bleiben zulässig', async () => {
    const absolut = await suche(path.join(bereich, 'Ziel.md'), 'pfad', { areaRoot: null });
    expect(absolut.ok && absolut.path).toBe(path.join(bereich, 'Ziel.md'));
    const unten = await suche('x/Gleich.md', 'pfad', { areaRoot: null });
    expect(unten.ok && unten.path).toBe(path.join(bereich, 'x', 'Gleich.md'));
    // Gegenprobe zum Spion: Ein zulässiges Ziel wird gefragt, die leeren
    // Listen der übrigen Fälle sind also kein Messfehler.
    expect(zugriffe).toContain(path.join(bereich, 'Ziel.md'));
  });

  it('Dokument außerhalb des Bereichs des Fensters: der Ordner des Dokuments gilt', async () => {
    const fremderBereich = path.join(basis, 'nachbar');
    const r = await suche('../nachbar/Draussen.md', 'pfad', { areaRoot: fremderBereich });
    expect(r).toEqual(DRAUSSEN);
    const nah = await suche('Ziel.md', 'pfad', { areaRoot: fremderBereich });
    expect(nah.ok && nah.path).toBe(path.join(bereich, 'Ziel.md'));
  });

  it('mit geöffnetem Bereich ändert sich nichts: Grund bleibt «außerhalb des Bereichs»', async () => {
    expect(await suche('../nachbar/Draussen.md', 'pfad')).toEqual({
      ok: false,
      error: 'outside area root',
    });
    expect(await suche('//server/freigabe/a.md', 'pfad')).toEqual({
      ok: false,
      error: 'outside area root',
    });
    expect(zugriffe).toEqual([]);
  });
});

describe('sucheVerweisZiel: Wiki-Verweis (Art name)', () => {
  it('der Nachbar im Ordner des Dokuments, ohne Endung', async () => {
    const r = await suche('Ziel', 'name');
    expect(r.ok && r.path).toBe(path.join(bereich, 'Ziel.md'));
  });

  it('ein Zweitname über die Namens-Suche', async () => {
    const r = await suche('Bee', 'name', {
      zielImIndex: index({ Bee: { candidates: [path.join(bereich, 'Ziel.md')] } }),
    });
    expect(r).toEqual({ ok: true, path: path.join(bereich, 'Ziel.md'), markdown: true });
  });

  it('ein Bild ohne Endung über die Namens-Suche, als Anlage', async () => {
    const r = await suche('bild', 'name', {
      zielImIndex: index({ bild: { candidates: [path.join(bereich, 'bild.png')] } }),
    });
    expect(r).toEqual({ ok: true, path: path.join(bereich, 'bild.png'), markdown: false });
  });

  it('ein doppelter Name meldet beide Kandidaten', async () => {
    const beide = [path.join(bereich, 'x/Gleich.md'), path.join(bereich, 'y/Gleich.md')];
    const r = await suche('Gleich', 'name', {
      zielImIndex: index({ Gleich: { candidates: beide } }),
    });
    expect(r).toEqual({ ok: false, error: 'ambiguous', kandidaten: beide, viaAlias: null });
  });

  // 4T-003021: Das Auswahl-Fenster nennt den Alias nur, wenn die Treffer ihn teilen.
  it('ein doppelter Alias meldet beide Kandidaten samt dem Alias', async () => {
    const beide = [path.join(bereich, 'x/Gleich.md'), path.join(bereich, 'y/Gleich.md')];
    const r = await suche('Bee', 'name', {
      zielImIndex: index({ Bee: { candidates: beide, viaAlias: 'Bee' } }),
    });
    expect(r).toEqual({ ok: false, error: 'ambiguous', kandidaten: beide, viaAlias: 'Bee' });
  });

  it('Pfad-Form und Unterseiten-Form zugleich: der Konflikt wird gemeldet', async () => {
    const a = path.join(bereich, 'x/Gleich.md');
    const b = path.join(bereich, 'y/Gleich.md');
    const r = await suche('z/Gleich', 'name', {
      zielImIndex: index({ 'z/Gleich': { candidates: [a], konflikt: [a, b] } }),
    });
    expect(r).toEqual({ ok: false, error: 'ambiguous', kandidaten: [a, b], viaAlias: null });
  });

  it('ein Kandidat außerhalb des Bereichs zählt nicht mit', async () => {
    const drinnen = path.join(bereich, 'x/Gleich.md');
    const draussen = path.join(basis, 'nachbar', 'Gleich.md');
    const r = await suche('Gleich', 'name', {
      zielImIndex: index({ Gleich: { candidates: [draussen, drinnen] } }),
    });
    expect(r.ok && r.path).toBe(drinnen);
  });

  it('kein Treffer: «nicht gefunden»', async () => {
    expect(await suche('Fehlt', 'name')).toEqual({ ok: false, error: 'not found' });
  });

  it('ohne Ziel: Fehler statt Suche', async () => {
    expect(await suche('', 'name')).toEqual({ ok: false, error: 'missing params' });
  });
});

describe('eigeneAnkerZiele: welche Verweise meinen das eigene Dokument?', () => {
  const eigen = '/bereich/B.md';
  const text = [
    '# B',
    '',
    'Absatz ^alt',
    '',
    '[[#^alt]] [[Bee#^alt]] [[B#^alt]] [[Fremd#^alt]] [[Kaputt#^alt]] [[B#^anders]]',
  ].join('\n');

  afterEach(() => setPlatformForTests(undefined));

  it('fragt je Ziel mit Dateinamen einmal und urteilt nach dem gefundenen Pfad', async () => {
    const gefragt = [];
    const antworten = { Bee: eigen, B: eigen, Fremd: '/bereich/Fremd.md', Kaputt: null };
    const ziele = await eigeneAnkerZiele(text, 'alt', eigen, async (ziel) => {
      gefragt.push(ziel);
      return antworten[ziel];
    });
    expect(gefragt.sort()).toEqual(['B', 'Bee', 'Fremd', 'Kaputt']);
    expect([...ziele].sort()).toEqual(['B', 'Bee']);
    const neu = rewriteAnchorReferences(text, 'alt', 'neu', { eigeneZiele: ziele });
    expect(neu.split('\n')[4]).toBe(
      '[[#^neu]] [[Bee#^neu]] [[B#^neu]] [[Fremd#^alt]] [[Kaputt#^alt]] [[B#^anders]]',
    );
  });

  // AK7: Es gibt keine zweite Namens-Regel als Rückfall. Antwortet die Suche
  // nicht, bleibt jeder Verweis mit Dateinamen stehen; nur `[[#^alt]]` zieht mit.
  it('antwortet die Suche nicht, gilt kein Ziel mit Dateinamen als eigen', async () => {
    const ziele = await eigeneAnkerZiele(text, 'alt', eigen, async () => {
      throw new Error('Kanal weg');
    });
    expect(ziele.size).toBe(0);
    const neu = rewriteAnchorReferences(text, 'alt', 'neu', { eigeneZiele: ziele });
    expect(neu.split('\n')[4]).toBe(
      '[[#^neu]] [[Bee#^alt]] [[B#^alt]] [[Fremd#^alt]] [[Kaputt#^alt]] [[B#^anders]]',
    );
  });

  it('Schreibung des Pfads nach der Regel der Plattform', async () => {
    setPlatformForTests('win32');
    const ja = await eigeneAnkerZiele(text, 'alt', 'C:\\Bereich\\B.md', async (z) =>
      z === 'B' ? 'c:\\bereich\\b.md' : null,
    );
    expect([...ja]).toEqual(['B']);
    setPlatformForTests('linux');
    const nein = await eigeneAnkerZiele(text, 'alt', '/Bereich/B.md', async (z) =>
      z === 'B' ? '/bereich/b.md' : null,
    );
    expect([...nein]).toEqual([]);
  });

  it('ohne eigenen Pfad (ungespeichert) keine Frage und keine eigenen Ziele', async () => {
    let gefragt = false;
    const ziele = await eigeneAnkerZiele(text, 'alt', null, async () => {
      gefragt = true;
      return eigen;
    });
    expect(ziele.size).toBe(0);
    expect(gefragt).toBe(false);
  });

  it('auch das Ziel der Angabe «table:» eines Diagramms zählt mit', async () => {
    const diagramm = [
      'Tabelle ^alt',
      '',
      '```perspective-chart',
      'table: [[Bee#^alt]]',
      '```',
    ].join('\n');
    const ziele = await eigeneAnkerZiele(diagramm, 'alt', eigen, async () => eigen);
    expect([...ziele]).toEqual(['Bee']);
    const neu = rewriteAnchorReferences(diagramm, 'alt', 'neu', { eigeneZiele: ziele });
    expect(neu).toContain('table: [[Bee#^neu]]');
  });
});
