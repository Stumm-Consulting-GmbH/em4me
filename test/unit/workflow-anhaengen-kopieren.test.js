// 4T-003400 (Nachtrag Fehler-Release 2): Dasselbe Dokument ist in zwei
// Fenstern offen, im startenden unverändert, im anderen mit ungespeichertem
// Stand. `append` geht seit 4T-003185 gewollt in den ungespeicherten Stand des
// anderen Fensters. Danach muss `copy` desselben Laufs diesen Stand nehmen und
// es melden, und `move` darf die angehängte Zeile nicht verlieren. Ohne
// anderes Fenster liest `copy` weiter die Platte.
//
// Nachbau nach dem Mess-Skript des Befunds (wf-m2.cjs): echter Index mit
// Puffer-Schicht, echte Inhalts- und Datei-Schritte, echte Umbenenn-Strecke;
// Attrappen sind die beiden Fenster und ihr Puffer. Was der Lauf im anderen
// Fenster geändert hat, gibt der Lauf im Kontext mit (`otherBufferPaths`),
// wie es das Fenster aus seinem Journal mitschickt.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const index = require('../../src/main/backlinks.js');
const {
  createWorkflowContentSteps,
} = require('../../src/main/workflows/workflow-content-steps.js');
const { createWorkflowFileSteps } = require('../../src/main/workflows/workflow-file-steps.js');
const { createRenameCascade } = require('../../src/main/documents/rename-cascade.js');
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { applyContentEdit } = require('../../src/shared/workflows/workflow-edit.js');
const { normalizeRun } = require('../../src/main/workflows/workflow-run-state.js');
const { recordWorkflowRun, getWorkflowRun } = require('../../src/main/documents/mdd-store.js');
const subpages = require('../../src/shared/subpages.js');

const STARTER = 1;
const ANDERES = 2;
const PLATTE = '# Notiz\n\n- Eins\n';
const UNGESPEICHERT = '# Notiz\n\n- Eins\n- Zwei\n';
const isMarkdownPath = (p) => /\.(md|markdown|mdown|mkd)$/i.test(p);

let tmpDirs = [];

afterEach(() => {
  index.clearAllBufferOverlays();
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

const fensterAttrappe = (id) => ({ id, isDestroyed: () => false, webContents: { id, send() {} } });

function welt({ anderesFenster = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-anhaengen-kopieren-'));
  tmpDirs.push(root);
  const notiz = path.join(root, 'Notiz.md');
  fs.writeFileSync(notiz, PLATTE, 'utf8');
  fs.mkdirSync(path.join(root, 'Archiv'));
  const windows = new Map([
    [STARTER, fensterAttrappe(STARTER)],
    [ANDERES, fensterAttrappe(ANDERES)],
  ]);
  // Der Puffer der Fenster je Fenster und Pfad; das andere Fenster wendet
  // einen Auftrag an und meldet seinen neuen Stand wie im Bestand.
  const puffer = new Map();
  const schluessel = (fenster, p) => `${fenster.webContents.id}|${p}`;
  const leseAuftraege = [];
  const bufferRequests = {
    async read(fenster, p) {
      leseAuftraege.push({ fenster: fenster.webContents.id, pfad: p });
      const text = puffer.get(schluessel(fenster, p));
      return typeof text === 'string'
        ? { ok: true, text }
        : { ok: false, code: 'bufferUnavailable' };
    },
    async request(fenster, p, edit) {
      const ergebnis = applyContentEdit(puffer.get(schluessel(fenster, p)), edit);
      if (!ergebnis.ok) return ergebnis;
      puffer.set(schluessel(fenster, p), ergebnis.text);
      index.setBufferOverlay(p, ergebnis.text, fenster.webContents.id, true);
      return { ok: true, changed: ergebnis.changed };
    },
  };
  index.clearAllBufferOverlays();
  puffer.set(`${STARTER}|${notiz}`, PLATTE);
  index.setBufferOverlay(notiz, PLATTE, STARTER, false);
  if (anderesFenster) {
    puffer.set(`${ANDERES}|${notiz}`, UNGESPEICHERT);
    index.setBufferOverlay(notiz, UNGESPEICHERT, ANDERES, true);
  }
  const meldungen = [];
  const broadcast = (kanal, daten) => meldungen.push({ kanal, daten });
  const { moveWatchEntry } = createFileWatching({ windows: () => new Map() });
  const lu = createLinkUpdate({
    areaOfWindow: () => ({ rootPath: root }),
    isMarkdownPath,
    resolveHistoryFor: async () => ({ effective: false }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
    moveWatchEntry,
    mddKeyOf: (p) => p.toLowerCase(),
    mddOpenPackets: new Map(),
    mddSuspendedPaths: new Set(),
    getStore: () => null,
    applyMenuToAllWindows: () => {},
    broadcast,
    books: { followChapterFileMove: async () => ({ ok: true, changed: false }) },
    followAreaStartPage: async () => {},
  });
  const deps = {
    windows,
    backlinks: index,
    bufferRequests,
    subpages,
    isMarkdownPath,
    resolveHistoryFor: async () => ({ effective: false }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
    renameSingleFile: lu.renameSingleFile,
    sendBookStateForDirs: async () => {},
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: lu.applyLinkUpdatesForRename,
    broadcast,
  };
  const inhalt = createWorkflowContentSteps(deps);
  const datei = createWorkflowFileSteps({ ...deps, cascade: createRenameCascade(deps) });
  // Was der Lauf bisher im ungespeicherten Stand eines anderen Fensters
  // geändert hat; das Fenster schickt es mit jedem Schritt mit.
  const fremdGeaendert = [];
  const ctx = () => ({
    root,
    owner: windows.get(STARTER),
    event: { sender: { id: STARTER } },
    workflowAbs: path.join(root, 'Ablauf.md'),
    backlinks: index,
    otherBufferPaths: [...fremdGeaendert],
  });
  const schritt = (keyword, args, mehr = {}) => ({
    line: 3,
    keyword,
    args,
    source: null,
    position: null,
    ...mehr,
  });
  const merke = (antwort) => {
    if (antwort.ok && antwort.effect && antwort.effect.via === 'otherBuffer') {
      fremdGeaendert.push(...antwort.effect.paths);
    }
    return antwort;
  };
  return {
    root,
    notiz,
    meldungen,
    leseAuftraege,
    anhaengen: async (text) =>
      merke(
        await inhalt.runContentStep(
          ctx(),
          schritt('append', ['Notiz.md'], { source: { kind: 'template', text } }),
        ),
      ),
    kopieren: async (ziel) =>
      merke(await datei.runFileStep(ctx(), schritt('copy', ['Notiz.md', ziel]))),
    verschieben: async (ordner) =>
      merke(await datei.runFileStep(ctx(), schritt('move', ['Notiz.md', ordner]))),
    lies: (rel) => fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8'),
  };
}

describe('4T-003400: append und danach copy bei ungespeichertem Stand im anderen Fenster', () => {
  it('die Kopie enthält die angehängte Zeile, und die Wirkung nennt das andere Fenster', async () => {
    const w = welt();
    const angehaengt = await w.anhaengen('- Neu');
    expect(angehaengt.effect.via).toBe('otherBuffer');
    expect(w.lies('Notiz.md')).toBe(PLATTE);
    const kopiert = await w.kopieren('Kopie.md');
    expect(kopiert.ok).toBe(true);
    expect(w.lies('Kopie.md')).toContain('- Neu');
    expect(w.lies('Kopie.md')).toContain('- Zwei');
    expect(kopiert.effect).toMatchObject({ kind: 'copied', via: 'otherBuffer' });
    // Die Quelle auf der Platte bleibt unberührt; der Vorrang des
    // ungespeicherten Stands (4T-003185) gilt weiter.
    expect(w.lies('Notiz.md')).toBe(PLATTE);
  });

  it('ohne Änderung desselben Laufs im anderen Fenster liest copy die Platte', async () => {
    const w = welt();
    const kopiert = await w.kopieren('Kopie.md');
    expect(kopiert.ok).toBe(true);
    expect(w.lies('Kopie.md')).toBe(PLATTE);
    expect(kopiert.effect.via).toBe('disk');
    expect(w.leseAuftraege).toEqual([]);
  });

  it('Gegenprobe ohne anderes Fenster: append schreibt die Platte, copy liest sie', async () => {
    const w = welt({ anderesFenster: false });
    const angehaengt = await w.anhaengen('- Neu');
    expect(angehaengt.effect.via).toBe('disk');
    const kopiert = await w.kopieren('Kopie.md');
    expect(kopiert.effect.via).toBe('disk');
    expect(w.lies('Kopie.md')).toBe(w.lies('Notiz.md'));
    expect(w.lies('Kopie.md')).toContain('- Neu');
    expect(w.leseAuftraege).toEqual([]);
  });
});

describe('4T-003400: append und danach move bei ungespeichertem Stand im anderen Fenster', () => {
  it('die Datei wandert, das andere Fenster folgt ihr mit der Zeile, und die Wirkung nennt es', async () => {
    const w = welt();
    await w.anhaengen('- Neu');
    const verschoben = await w.verschieben('Archiv');
    expect(verschoben.ok).toBe(true);
    const neu = path.join(w.root, 'Archiv', 'Notiz.md');
    expect(verschoben.effect).toMatchObject({ kind: 'moved', via: 'otherBuffer' });
    expect(verschoben.effect.paths).toContain(neu);
    // Der ungespeicherte Stand mit der Zeile bleibt beim anderen Fenster; es
    // folgt der Datei über die Meldung `file:renamed` an alle Fenster.
    expect(w.meldungen).toContainEqual({
      kanal: 'file:renamed',
      daten: { oldPath: w.notiz, newPath: neu },
    });
    // Die Platte trägt den Stand des Anwenders, nicht ungefragt gespeichert.
    expect(w.lies('Archiv/Notiz.md')).toBe(PLATTE);
  });

  it('ohne Änderung desselben Laufs im anderen Fenster bleibt move beim Weg der Platte', async () => {
    const w = welt();
    const verschoben = await w.verschieben('Archiv');
    expect(verschoben.effect).toMatchObject({ kind: 'moved', via: 'disk' });
  });
});

describe('4T-003400: das Protokoll des Laufs behält die Angabe «im anderen Fenster»', () => {
  const zeile = { line: 3, command: 'copy', path: 'C:/B/Kopie.md', otherWindow: true };

  it('die Prüfung des Laufs lässt die Angabe stehen, eine ungültige fällt weg', () => {
    const run = normalizeRun({
      status: 'ok',
      journal: [zeile, { ...zeile, path: 'C:/B/Zwei.md', otherWindow: 'ja' }],
    });
    expect(run.journal[0]).toEqual(zeile);
    expect(run.journal[1]).not.toHaveProperty('otherWindow');
  });

  it('der Lauf-Speicher der Begleitdatei bewahrt sie', () => {
    const container = recordWorkflowRun({}, { status: 'ok', journal: [zeile] }, Date.now());
    expect(getWorkflowRun(container).lastRun.journal[0]).toEqual(zeile);
  });
});
