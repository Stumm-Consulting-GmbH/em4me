// 4T-002897 (Epic 3E-000454): Der Workflow-Ordner an der gemeinsamen
// Bereichs-Beobachtung (Weg (b), von der Steuerung entschieden am 2026-11-27).
//
// (1) Zahl der Überwachungen: Für einen Workflow-Ordner mit 1.000 Dateien in
//     20 Unterordnern hängt sie nicht an der Zahl der Dateien. Gezählt wird an
//     der einschiebbaren `watch` der gemeinsamen Beobachtung, Plattform
//     eingeschoben, ohne echte Überwachung. Am Stand vor der Behebung rot:
//     chokidar richtete die Überwachungen selbst ein, je Datei und je Ordner.
// (2) Ein Workflow-Ordner in einem beobachteten Bereich bekommt einen eigenen
//     Beobachter neben dem des Bereichs (Auflage 2 der Antwort 3 der Steuerung):
//     unter Windows eine zusätzliche Überwachung, keine je Datei.
// (3) Mit der echten Überwachung der Plattform: Neu, Umbenennen und Entfernen
//     einer Workflow-Datei erreichen das Fenster und die Liste, für einen
//     Ordner außerhalb eines Bereichs und für eine tiefe Verschachtelung samt
//     neu angelegtem Unterordner (Auflage 3).
// (4) Ausgelassene Inhalte (`node_modules`, Punkt-Einträge) melden nichts.
// (5) Wächter gegen den Rückfall: Der Dienst ruft chokidar nicht auf.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BEOBACHTUNG_ZEITLIMIT } from '../zeitlimits.js';

const WARTEN = { timeout: BEOBACHTUNG_ZEITLIMIT / 3, interval: 25 };
vi.setConfig({ testTimeout: BEOBACHTUNG_ZEITLIMIT });

const require = createRequire(import.meta.url);
const {
  createWorkflowFolderService,
  standardBeobachter,
} = require('../../src/main/workflows/workflow-folder-service.js');
const beobachtung = require('../../src/main/area/bereichs-beobachtung.js');
const mddStore = require('../../src/main/documents/mdd-store.js');

let tmpDir;
let dienst;

beforeEach(() => {
  tmpDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-wf-beob-')));
});

afterEach(() => {
  if (dienst) dienst.dispose();
  dienst = null;
  beobachtung._setzeFuerTest({ watch: null, plattform: null, netz: null });
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Temp-Rest bleibt im OS-Temp liegen; unkritisch.
  }
});

function workflowText(name) {
  return `---\nworkflow: true\nname: ${name}\n---\n\n\`\`\`workflow\nnotify "Hallo"\n\`\`\`\n`;
}

function fenster(id) {
  const gesendet = [];
  return {
    gesendet,
    isDestroyed: () => false,
    webContents: { id, send: (kanal) => gesendet.push(kanal), once: () => {} },
  };
}

// Der Dienst mit dem Beobachter des Programms (keine Einspeisung).
function aufbau(ordner, win) {
  dienst = createWorkflowFolderService({
    getStore: () => ({ get: (k) => (k === 'workflows.folder' ? ordner : undefined) }),
    areaOfWindow: () => null,
    windows: new Map([[win.webContents.id, win]]),
    mddStore,
    buendelMs: 20,
    workflowsEnabled: () => true,
  });
}

// Zählende `watch` ohne echte Überwachung.
function zaehlendeUeberwachung() {
  const aufrufe = [];
  const watch = (ziel, optionen) => {
    aufrufe.push({ ziel, recursive: Boolean(optionen && optionen.recursive) });
    const w = new EventEmitter();
    w.close = () => {};
    return w;
  };
  return { aufrufe, watch };
}

function grosserOrdner() {
  const ordner = path.join(tmpDir, 'Workflows');
  for (let u = 0; u < 20; u += 1) {
    const unter = path.join(ordner, `Gruppe-${u}`);
    fs.mkdirSync(unter, { recursive: true });
    for (let d = 0; d < 50; d += 1) fs.writeFileSync(path.join(unter, `Datei-${d}.txt`), 'x');
  }
  return ordner;
}

async function bereitFuer(ordner) {
  const b = beobachtung._beobachterFuerTest(ordner);
  expect(b, 'der Workflow-Ordner hängt an der gemeinsamen Beobachtung').not.toBeNull();
  await b.bereitPromise;
}

describe('(1) Zahl der Überwachungen hängt nicht an der Zahl der Dateien (AK2)', () => {
  it('Windows: eine rekursive Überwachung für 1.000 Dateien in 20 Unterordnern', async () => {
    const ordner = grosserOrdner();
    const { aufrufe, watch } = zaehlendeUeberwachung();
    beobachtung._setzeFuerTest({ watch, plattform: 'win32', netz: () => false });
    const win = fenster(1);
    aufbau(ordner, win);
    await dienst.folderListFor(win);
    await bereitFuer(ordner);
    expect(aufrufe).toEqual([{ ziel: ordner, recursive: true }]);
  });

  it('Linux: eine Überwachung je Ordner, keine je Datei', async () => {
    const ordner = grosserOrdner();
    const { aufrufe, watch } = zaehlendeUeberwachung();
    beobachtung._setzeFuerTest({ watch, plattform: 'linux', netz: () => false });
    const win = fenster(1);
    aufbau(ordner, win);
    await dienst.folderListFor(win);
    await bereitFuer(ordner);
    expect(aufrufe).toHaveLength(21);
    for (const { ziel } of aufrufe) expect(fs.statSync(ziel).isDirectory()).toBe(true);
  });

  it('Netz-Freigabe: dieselbe eine Überwachung, keine Abfrage je Datei', async () => {
    const ordner = grosserOrdner();
    const { aufrufe, watch } = zaehlendeUeberwachung();
    beobachtung._setzeFuerTest({ watch, plattform: 'win32', netz: () => true });
    const watchFile = vi.spyOn(fs, 'watchFile');
    try {
      const win = fenster(1);
      aufbau(ordner, win);
      await dienst.folderListFor(win);
      await bereitFuer(ordner);
      expect(aufrufe).toHaveLength(1);
      expect(watchFile).not.toHaveBeenCalled();
    } finally {
      watchFile.mockRestore();
    }
  });

  it('das letzte Fenster schließt den Beobachter des Ordners', async () => {
    const ordner = grosserOrdner();
    const { watch } = zaehlendeUeberwachung();
    beobachtung._setzeFuerTest({ watch, plattform: 'win32', netz: () => false });
    const win = fenster(1);
    aufbau(ordner, win);
    await dienst.folderListFor(win);
    await bereitFuer(ordner);
    dienst.dispose();
    dienst = null;
    expect(beobachtung._beobachterFuerTest(ordner)).toBeNull();
  });
});

describe('(2) Workflow-Ordner in einem beobachteten Bereich (Auflage 2)', () => {
  it('bekommt einen eigenen Beobachter neben dem des Bereichs, eine Überwachung mehr', async () => {
    const bereich = path.join(tmpDir, 'Bereich');
    const ordner = path.join(bereich, 'Workflows');
    fs.mkdirSync(ordner, { recursive: true });
    for (let d = 0; d < 30; d += 1) fs.writeFileSync(path.join(ordner, `W-${d}.md`), 'x');
    const { aufrufe, watch } = zaehlendeUeberwachung();
    beobachtung._setzeFuerTest({ watch, plattform: 'win32', netz: () => false });
    const bereichsAnmeldung = beobachtung.beobachteWurzel(bereich, { melde: () => {} });
    try {
      await bereichsAnmeldung.bereit;
      const win = fenster(1);
      aufbau(ordner, win);
      await dienst.folderListFor(win);
      await bereitFuer(ordner);
      expect(beobachtung._beobachterFuerTest(bereich)).not.toBe(
        beobachtung._beobachterFuerTest(ordner),
      );
      expect(aufrufe).toEqual([
        { ziel: bereich, recursive: true },
        { ziel: ordner, recursive: true },
      ]);
    } finally {
      bereichsAnmeldung.close();
    }
  });
});

describe('(3) Änderungen erreichen Fenster und Liste, echte Überwachung (AK3)', () => {
  async function ablauf(ordner, relDir) {
    const win = fenster(1);
    aufbau(ordner, win);
    const relPfade = async () =>
      (await dienst.listForWindow(win)).workflows.map((w) => w.relPath.replace(/\\/g, '/'));
    await dienst.folderListFor(win);
    await bereitFuer(ordner);
    const meldungen = () => win.gesendet.filter((k) => k === 'workflow:folderChanged').length;
    const rel = (name) => (relDir ? `${relDir}/${name}` : name);
    const abs = (name) => path.join(ordner, ...rel(name).split('/'));
    // Nach jedem Schritt warten, bis keine Meldung mehr nachkommt: Eine neue
    // Datei meldet die gemeinsame Beobachtung erst nach dem Schreib-Ende
    // (200 ms stabil). Eine Datei, die in diesem Fenster wieder verschwindet,
    // meldet sie gar nicht; das ist Anwender-Tempo fremd und im Kapitel
    // «Lösung» des Vorgangs als Grenze festgehalten.
    const ruhig = async () => {
      let stand = -1;
      while (stand !== meldungen()) {
        stand = meldungen();
        await new Promise((r) => setTimeout(r, 600));
      }
    };

    // Neu, auch in einem erst jetzt angelegten Unterordner.
    let vorher = meldungen();
    fs.mkdirSync(path.dirname(abs('Neu.md')), { recursive: true });
    fs.writeFileSync(abs('Neu.md'), workflowText('Neu'));
    await vi.waitFor(async () => {
      expect(meldungen()).toBeGreaterThan(vorher);
      expect(await relPfade()).toEqual([rel('Neu.md')]);
    }, WARTEN);
    await ruhig();

    vorher = meldungen();
    fs.renameSync(abs('Neu.md'), abs('Umbenannt.md'));
    await vi.waitFor(async () => {
      expect(meldungen()).toBeGreaterThan(vorher);
      expect(await relPfade()).toEqual([rel('Umbenannt.md')]);
    }, WARTEN);
    await ruhig();

    vorher = meldungen();
    fs.rmSync(abs('Umbenannt.md'));
    await vi.waitFor(async () => {
      expect(meldungen()).toBeGreaterThan(vorher);
      expect(await relPfade()).toEqual([]);
    }, WARTEN);
  }

  it('Workflow-Ordner außerhalb eines Bereichs (anwendungsweite Einstellung)', async () => {
    const ordner = path.join(tmpDir, 'Eigene-Workflows');
    fs.mkdirSync(ordner);
    await ablauf(ordner, '');
  });

  it('tiefe Verschachtelung, Unterordner erst nach dem Start angelegt', async () => {
    const ordner = path.join(tmpDir, 'Workflows');
    fs.mkdirSync(ordner);
    await ablauf(ordner, 'Eins/Zwei/Drei/Vier/Fünf');
  });
});

describe('(4) Ausgelassene Inhalte melden nichts (AK4)', () => {
  it('node_modules, Punkt-Ordner und Punkt-Dateien bleiben stumm', async () => {
    const ordner = path.join(tmpDir, 'Workflows');
    fs.mkdirSync(path.join(ordner, 'node_modules'), { recursive: true });
    fs.mkdirSync(path.join(ordner, '.verborgen'));
    const gemeldet = [];
    const beobachter = standardBeobachter(ordner);
    beobachter.on('all', (art, p) => gemeldet.push(path.relative(ordner, p)));
    try {
      await beobachter.bereit;
      fs.writeFileSync(path.join(ordner, 'node_modules', 'A.md'), 'a');
      fs.writeFileSync(path.join(ordner, '.verborgen', 'B.md'), 'b');
      fs.writeFileSync(path.join(ordner, '.C.md'), 'c');
      // Erst nach den Ausgelassenen die sichtbare Datei; ihre Meldung zeigt,
      // dass die Überwachung die vorherigen Schritte gesehen hat.
      await new Promise((r) => setTimeout(r, 300));
      fs.writeFileSync(path.join(ordner, 'Sichtbar.md'), 's');
      await vi.waitFor(() => expect(gemeldet).toContain('Sichtbar.md'), WARTEN);
      expect(gemeldet.filter((p) => p !== 'Sichtbar.md')).toEqual([]);
    } finally {
      beobachter.close();
    }
  });
});

describe('(5) Wächter gegen den Rückfall auf eine Überwachung je Datei', () => {
  it('der Workflow-Ordner-Dienst ruft chokidar nicht auf', () => {
    const code = fs
      .readFileSync(
        path.join(__dirname, '..', '..', 'src', 'main', 'workflows', 'workflow-folder-service.js'),
        'utf8',
      )
      .split(/\r?\n/)
      .filter((z) => !z.trim().startsWith('//'))
      .join('\n');
    expect(code).not.toMatch(/require\(\s*['"]chokidar['"]\s*\)/);
    expect(code).not.toMatch(/watchFile\(/);
    expect(code).toMatch(/beobachteWurzel\(/);
  });
});
