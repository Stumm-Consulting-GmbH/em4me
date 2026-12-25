// 4T-003347 (Epic 3E-000156): Prüffälle des Wächters «Kein Bereichs-Index auf
// einen gelöschten Ordner am Datei-Ende» (test/index-am-datei-ende.js).
//
// Zwei Teile: die Bausteine an einer eigenen Index-Tabelle, und der reale
// Aufbau — ein Kind-Lauf von Vitest über zwei Beispiel-Prüfdateien mit der
// echten Vorbereitungs-Datei der Unit-Suite. Die eine baut einen gehaltenen
// Index auf und löscht den Ordner, ohne die Halter-Kennung freizugeben (die
// Bauart der 21 korrigierten Prüfdateien); die andere räumt mit der
// Abbau-Hilfe auf. Das ist zugleich die Rot-Probe.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  AUSNAHMEN,
  findeReste,
  geladeneIndizes,
  meldung,
  pruefeIndexAmDateiEnde,
} from '../index-am-datei-ende.js';
import { PROZESS_ZEITLIMIT, AUFRAEUM_ZEITLIMIT } from '../zeitlimits.js';

// Der zweite Teil startet einen realen Vitest-Lauf.
vi.setConfig({ testTimeout: PROZESS_ZEITLIMIT, hookTimeout: AUFRAEUM_ZEITLIMIT });

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const STORE = path.join(WURZEL, 'src', 'main', 'index', 'store.js');

function tabelle(eintraege) {
  return new Map(
    eintraege.map(([wurzel, halter, zeitgeber]) => [
      wurzel,
      { ownerKeys: new Set(halter), softTimer: zeitgeber ? {} : null },
    ]),
  );
}

describe('Bausteine an einer eigenen Index-Tabelle', () => {
  const gibts = (w) => w.startsWith('/da/');

  it('meldet nur Einträge, deren Wurzel nicht mehr existiert', () => {
    const reste = findeReste(
      tabelle([
        ['/da/bereich', ['h:1'], false],
        ['/weg/a', ['h:2', 'h:3'], false],
        ['/weg/b', [], true],
      ]),
      gibts,
    );
    expect(reste).toEqual([
      { wurzel: '/weg/a', halter: ['h:2', 'h:3'], zeitgeber: false },
      { wurzel: '/weg/b', halter: [], zeitgeber: true },
    ]);
  });

  it('die Meldung nennt Prüfdatei, Wurzel, Halter und die Abbau-Hilfe', () => {
    const text = meldung('beispiel.test.js', [
      { wurzel: '/weg/a', halter: ['h:2'], zeitgeber: false },
      { wurzel: '/weg/b', halter: [], zeitgeber: true },
    ]);
    expect(text).toContain(
      'beispiel.test.js lässt 2 Bereichs-Index(e) auf gelöschte Ordner stehen',
    );
    expect(text).toContain('/weg/a (Halter: h:2)');
    expect(text).toContain('/weg/b (Halter: keiner, Abbau-Zeitgeber gesetzt)');
    expect(text).toContain('baueIndizesAb');
    expect(text).toContain('test/unit/index-abbau-helfer.js');
  });

  it('wirft bei einem Rest und schweigt ohne Rest, ohne Tabelle und bei einer Ausnahme', () => {
    const mitRest = tabelle([['/weg/a', ['h:2'], false]]);
    expect(() =>
      pruefeIndexAmDateiEnde('/x/beispiel.test.js', { indexes: mitRest, existiert: gibts }),
    ).toThrow(/beispiel\.test\.js lässt 1 Bereichs-Index/);
    expect(() =>
      pruefeIndexAmDateiEnde('/x/beispiel.test.js', {
        indexes: tabelle([['/da/bereich', ['h:1'], false]]),
        existiert: gibts,
      }),
    ).not.toThrow();
    expect(() => pruefeIndexAmDateiEnde('/x/beispiel.test.js', { indexes: null })).not.toThrow();
    expect(() =>
      pruefeIndexAmDateiEnde(`/x/${AUSNAHMEN[0]}`, { indexes: mitRest, existiert: gibts }),
    ).not.toThrow();
  });

  it('liest die Index-Tabelle nur, wenn das Index-Modul geladen ist', () => {
    expect(geladeneIndizes({})).toBeNull();
    const indexes = new Map();
    expect(geladeneIndizes({ [STORE]: { exports: { indexes } } })).toBe(indexes);
  });

  it.runIf(process.platform === 'win32')(
    'findet das Index-Modul auch bei anderer Schreibung des Laufwerks-Buchstabens',
    () => {
      const indexes = new Map();
      const anders =
        STORE[0] === STORE[0].toUpperCase()
          ? STORE[0].toLowerCase() + STORE.slice(1)
          : STORE[0].toUpperCase() + STORE.slice(1);
      expect(geladeneIndizes({ [anders]: { exports: { indexes } } })).toBe(indexes);
    },
  );
});

// Der reale Aufbau mit der echten Vorbereitungs-Datei. `rest.test.mjs` hält
// den Index mit einer Kennung und gibt im Abbau nur ohne Kennung frei, wie die
// korrigierten Prüfdateien vorher; `sauber.test.mjs` nutzt die Abbau-Hilfe.
describe('realer Aufbau: eine Prüfdatei lässt einen gehaltenen Index stehen', () => {
  let ordner;

  beforeAll(() => {
    ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-index-probe-'));
    const alsUrl = (p) => JSON.stringify(p.split(path.sep).join('/'));
    const backlinks = alsUrl(path.join(WURZEL, 'src', 'main', 'backlinks.js'));
    const helfer = alsUrl(path.join(WURZEL, 'test', 'unit', 'index-abbau-helfer.js'));
    const kopf = (zusatz) =>
      [
        "import { it, expect, afterAll } from 'vitest';",
        "import fs from 'node:fs';",
        "import os from 'node:os';",
        "import path from 'node:path';",
        `import { backlinksFor, releaseRoot, rootForActiveFile } from ${backlinks};`,
        ...zusatz,
        "const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-index-probe-bereich-'));",
        "const datei = path.join(wurzel, 'a.md');",
        "fs.writeFileSync(datei, '# A\\n');",
        "it('baut einen gehaltenen Index auf', async () => {",
        "  backlinksFor(datei, 'probe:1');",
        '  for (let i = 0; i < 200; i++) {',
        "    if (backlinksFor(datei, 'probe:1').status === 'ready') break;",
        '    await new Promise((r) => setTimeout(r, 25));',
        '  }',
        "  expect(backlinksFor(datei, 'probe:1').status).toBe('ready');",
        '});',
      ].join('\n');
    fs.writeFileSync(
      path.join(ordner, 'rest.test.mjs'),
      kopf([]) +
        '\nafterAll(() => {\n' +
        '  releaseRoot(rootForActiveFile(datei));\n' +
        '  fs.rmSync(wurzel, { recursive: true, force: true });\n' +
        '});\n',
    );
    fs.writeFileSync(
      path.join(ordner, 'sauber.test.mjs'),
      kopf([`import { baueIndizesAb } from ${helfer};`]) +
        '\nafterAll(async () => {\n' +
        '  await baueIndizesAb([rootForActiveFile(datei)]);\n' +
        '  fs.rmSync(wurzel, { recursive: true, force: true });\n' +
        '});\n',
    );
    const vorbereitung = path.join(WURZEL, 'test', 'zeitgrenze-je-fall.js');
    fs.writeFileSync(
      path.join(ordner, 'vitest.config.mjs'),
      `export default { test: { include: ['*.test.mjs'], setupFiles: [${alsUrl(vorbereitung)}] } };\n`,
    );
  });
  afterAll(() => {
    if (ordner) fs.rmSync(ordner, { recursive: true, force: true });
  });

  it('der Lauf wird rot, und die Meldung nennt nur die Prüfdatei mit Rest samt Halter', () => {
    const lauf = spawnSync(
      process.execPath,
      [
        path.join(WURZEL, 'node_modules', 'vitest', 'vitest.mjs'),
        'run',
        '--root',
        ordner,
        '--config',
        path.join(ordner, 'vitest.config.mjs'),
        '--reporter=verbose',
      ],
      { cwd: ordner, encoding: 'utf8', env: { ...process.env } },
    );
    const ausgabe = `${lauf.stdout}\n${lauf.stderr}`;
    expect(lauf.status, ausgabe).not.toBe(0);
    expect(ausgabe).toContain('index-am-datei-ende: rest.test.mjs lässt 1 Bereichs-Index(e)');
    expect(ausgabe).toContain('(Halter: probe:1)');
    expect(ausgabe).not.toContain('index-am-datei-ende: sauber.test.mjs');
    // Beide Fälle selbst sind grün; rot macht allein der Wächter.
    expect(ausgabe).toMatch(/2 passed/);
  });
});
