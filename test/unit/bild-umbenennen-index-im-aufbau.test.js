// 4T-003402 (Nachtrag Fehler-Release 2): Ein Bild wird umbenannt, während der
// Bereichs-Index noch aufgebaut wird.
//
// Seit 4T-003231 fragt der Nachzug für einen Verweis ohne Endung (`![[plan]]`)
// das Öffnen, welche Datei er meint; ohne bereiten Index bleibt der Verweis
// stehen, statt auf Verdacht umgeschrieben zu werden. Diese Vorsicht bleibt.
// Bis hierher stand der Hinweis darauf aber nur in der Entwickler-Konsole:
// Umbenennen von Hand, Bücher und Workflow meldeten Erfolg. Geprüft wird, dass
// die Auskunft Zahl und erstes übersprungenes Dokument zurückgibt, dass sie im
// Ergebnis des Nachzugs bis zu den drei Wegen reist und dass Bericht, Hinweis
// im Buch und Journal des Workflows sie nennen; die Gegenprobe mit fertigem
// Index meldet nichts.
//
// Echt sind Dateien, Suchlauf, Index, Kaskade und Workflow-Schritt; der Index
// «im Aufbau» ist die Antwort `indexing` der Index-Frage, über die ganze Frist.
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { baueIndizesAb } from './index-abbau-helfer.js';
import { bisIndexSteht } from './index-warte-helfer.js';

const require = createRequire(import.meta.url);
const { createWorkflowFileSteps } = require('../../src/main/workflows/workflow-file-steps.js');
const { createRenameCascade } = require('../../src/main/documents/rename-cascade.js');
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { normalizeRun } = require('../../src/main/workflows/workflow-run-state.js');
const backlinks = require('../../src/main/backlinks.js');
const indexAblage = require('../../src/main/index/store.js');
const subpages = require('../../src/shared/subpages.js');
const mddStore = require('../../src/main/documents/mdd-store.js');

// Fenster-Module mit gestellter Umgebung; der Bericht-Dialog und der Hinweis
// der Statusleiste merken sich, was sie zeigen sollen.
const gezeigt = { bericht: [], hinweise: [] };
vi.mock('@codemirror/commands', () => ({ isolateHistory: { of: () => null } }));
vi.mock('../../src/renderer/i18n.js', () => ({
  t: (k) => (k === 'linkUpdate.report.ohneIndex' ? `${k} {n} ‹{name}›` : k),
}));
vi.mock('../../src/renderer/modules/app/api.js', () => ({
  api: { basename: (p) => String(p).split(/[\\/]/).pop() },
}));
vi.mock('../../src/renderer/modules/app/app-state.js', () => ({
  state: { panes: [] },
  getPaneEls: () => [],
}));
vi.mock('../../src/renderer/modules/editor/editor.js', () => ({ paneEditors: [] }));
vi.mock('../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showLinkPreviewDialog: (opts) => {
    gezeigt.vorschau = opts;
    return true;
  },
  showLinkReportDialog: (opts) => {
    gezeigt.bericht.push(opts);
  },
}));
vi.mock('../../src/renderer/modules/views/pane-render.js', () => ({
  invalidatePaneRenderCache: () => {},
  renderPaneContent: () => {},
}));
vi.mock('../../src/renderer/modules/views/tabbar.js', () => ({ renderTabbar: () => {} }));
vi.mock('../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (key, opts) => {
    gezeigt.hinweise.push({ key, ...opts });
  },
}));
vi.mock('../../src/renderer/modules/views/rename-companion.js', () => ({
  begleitFehlerMeldung: () => null,
}));
vi.mock('../../src/renderer/modules/views/datenbank-abweisung.js', () => ({
  grundDesEingriffs: () => null,
}));
const buchKanal = { antwort: null };
vi.mock('../../src/renderer/modules/books/book-state.js', () => ({
  activeBook: () => null,
  activeChapter: () => null,
  booksApi: () => ({ moveChapterFile: async () => buchKanal.antwort }),
}));

const isMarkdownPath = (p) => /\.(md|markdown|mdown|mkd)$/i.test(p);

let wurzeln = [];

afterEach(async () => {
  vi.restoreAllMocks();
  gezeigt.bericht = [];
  gezeigt.hinweise = [];
  for (const wurzel of wurzeln) {
    // Der Nachzug des Programms gibt seinen Halter unter der echten Uhr frei;
    // diesen Abbau-Zeitgeber kann die gestellte Uhr nicht ablaufen lassen.
    const eintrag = indexAblage.indexes.get(wurzel);
    if (!eintrag?.softTimer) continue;
    clearTimeout(eintrag.softTimer);
    eintrag.softTimer = null;
  }
  // Alle Halter-Kennungen freigeben und den Abbau abwarten, bevor der Ordner
  // weg ist (index-abbau-helfer.js).
  await baueIndizesAb(wurzeln);
  for (const wurzel of wurzeln) {
    try {
      fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  wurzeln = [];
});

// Ein Bereich mit dem Bild `P/plan.png` und zwei Dokumenten, die ohne Endung
// darauf verweisen; `Notiz.md` liegt oben und kommt im Suchlauf zuerst.
function welt() {
  const root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-bild-index-aufbau-')),
  );
  wurzeln.push(root);
  const abs = (rel) => path.join(root, ...rel.split('/'));
  const dateien = {
    'P/plan.png': 'bild',
    'Notiz.md': '![[plan]]\n',
    'U/Zweite.md': 'Siehe [[plan]]\n',
  };
  for (const [rel, inhalt] of Object.entries(dateien)) {
    fs.mkdirSync(path.dirname(abs(rel)), { recursive: true });
    fs.writeFileSync(abs(rel), inhalt, 'utf8');
  }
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
    broadcast: () => {},
    books: { followChapterFileMove: async () => ({ ok: true, changed: false }) },
    followAreaStartPage: async () => {},
  });
  const deps = {
    subpages,
    isMarkdownPath,
    renameSingleFile: lu.renameSingleFile,
    sendBookStateForDirs: async () => {},
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: lu.applyLinkUpdatesForRename,
    oeffnenAuskunft: lu.oeffnenAuskunft,
    broadcast: () => {},
  };
  const kaskade = createRenameCascade(deps);
  const schritte = createWorkflowFileSteps({ ...deps, cascade: kaskade });
  const ctx = { root, owner: {}, event: {}, backlinks: { bufferTextFor: () => null } };
  return {
    abs,
    lu,
    lies: (rel) => fs.readFileSync(abs(rel), 'utf8'),
    // Dieselbe Folge wie im Kanal `file:rename` und im Buch.
    async kanalUmbenennen(alt, neu) {
      const paare = await kaskade.cascadePairs(abs(alt), abs(neu));
      const res = await kaskade.runCascade({}, paare, { updateLinks: true, anchorNew: abs(neu) });
      expect(res.ok).toBe(true);
      return res;
    },
    async workflowUmbenennen(alt, neu) {
      const res = await schritte.runFileStep(ctx, {
        line: 5,
        keyword: 'rename',
        args: [alt, neu],
        source: null,
        position: null,
      });
      expect(res.ok).toBe(true);
      return res;
    },
    // Wartet, bis der Index des Bereichs steht (Gegenprobe).
    async indexFertig() {
      backlinks.rootForActiveFile(abs('Notiz.md'), 'test', root);
      const frage = () => backlinks.backlinksFor(abs('Notiz.md'), 'test', root);
      await bisIndexSteht(frage(), frage);
      expect(indexAblage.resolveRootInfo(abs('Notiz.md'), root).root).toBe(root);
    },
  };
}

// Der Index bleibt über die ganze Frist im Aufbau.
function indexImAufbau() {
  vi.spyOn(backlinks, 'zielImIndex').mockReturnValue({
    status: 'indexing',
    candidates: [],
    konflikt: null,
    viaAlias: null,
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
}

describe('Bild umbenennen bei Index im Aufbau: die Auskunft nennt, was übersprungen ist', () => {
  it('die Auskunft des Öffnens gibt Zahl und erstes übersprungenes Dokument zurück', async () => {
    const w = welt();
    indexImAufbau();
    const auskunft = await w.lu.oeffnenAuskunft(
      {},
      [{ from: w.abs('P/plan.png'), to: w.abs('P/neu.png') }],
      w.abs('P/plan.png'),
    );
    expect(auskunft).toEqual({
      oeffnet: [],
      uebersprungen: 2,
      erstesUebersprungen: w.abs('Notiz.md'),
    });
  });

  it('Umbenennen von Hand und im Buch: das Ergebnis des Nachzugs trägt sie, die Verweise bleiben', async () => {
    const w = welt();
    indexImAufbau();
    const res = await w.kanalUmbenennen('P/plan.png', 'P/neu.png');
    expect(res.linkUpdate.ohneIndex).toEqual({ anzahl: 2, erstes: w.abs('Notiz.md') });
    expect(w.lies('Notiz.md')).toBe('![[plan]]\n');
    expect(w.lies('U/Zweite.md')).toBe('Siehe [[plan]]\n');
  });

  it('Workflow rename: die Wirkung des Schritts trägt sie', async () => {
    const w = welt();
    indexImAufbau();
    const res = await w.workflowUmbenennen('P/plan.png', 'neu.png');
    expect(res.effect.linkUpdate.ohneIndex).toEqual({ anzahl: 2, erstes: w.abs('Notiz.md') });
    expect(w.lies('Notiz.md')).toBe('![[plan]]\n');
  });
});

describe('Bild umbenennen bei Index im Aufbau: Bericht, Buch und Workflow nennen es', () => {
  const ohneIndex = { anzahl: 2, erstes: path.join(os.tmpdir(), 'B', 'Notiz.md') };

  it('der Bericht nach dem Umbenennen von Hand nennt Zahl und erstes Dokument', async () => {
    const { showLinkUpdateReport } =
      await import('../../src/renderer/modules/views/link-update.js');
    await showLinkUpdateReport({
      ok: true,
      renamed: ['/B/P/neu.png'],
      linkUpdate: { updated: [], failed: [], ohneIndex },
    });
    expect(gezeigt.bericht).toHaveLength(1);
    expect(gezeigt.bericht[0].notes).toEqual(['linkUpdate.report.ohneIndex 2 ‹Notiz.md›']);
  });

  it('das Verschieben im Buch meldet es in der Statusleiste', async () => {
    const { moveChapterFile } = await import('../../src/renderer/modules/books/book-repair.js');
    buchKanal.antwort = { ok: true, linkUpdate: { updated: [], failed: [], ohneIndex } };
    expect(await moveChapterFile('P/plan.png')).toBe(true);
    expect(gezeigt.hinweise).toEqual([
      expect.objectContaining({ key: null, text: 'linkUpdate.report.ohneIndex 2 ‹Notiz.md›' }),
    ]);
  });

  // 4T-003456: ebenso ein Dokument, das nicht in UTF-8 vorliegt.
  it('das Journal behält die Angabe `keinUtf8` über Prüfen, Schreiben und Lesen', () => {
    const zeile = { line: 5, command: 'move', path: 'P/neu.md' };
    const keinUtf8 = { anzahl: 2, name: 'Alt.md' };
    const run = normalizeRun({ status: 'ok', journal: [{ ...zeile, keinUtf8 }] });
    const container = mddStore.recordWorkflowRun({}, run, 0);
    const [gelesen] = mddStore.getWorkflowRun(container).lastRun.journal;
    expect(gelesen).toMatchObject({ keinUtf8 });
    const falsch = { ...zeile, keinUtf8: { anzahl: 0, name: 'Alt.md' } };
    expect(normalizeRun({ status: 'ok', journal: [falsch] }).journal[0]).toEqual(zeile);
  });

  it('das Verschieben im Buch meldet ein Dokument ohne UTF-8', async () => {
    const { moveChapterFile } = await import('../../src/renderer/modules/books/book-repair.js');
    const failed = [{ path: ohneIndex.erstes, error: 'keinUtf8', code: 'keinUtf8' }];
    buchKanal.antwort = { ok: true, linkUpdate: { updated: [], failed } };
    expect(await moveChapterFile('P/plan.png')).toBe(true);
    expect(gezeigt.hinweise).toEqual([
      expect.objectContaining({ key: null, text: 'linkUpdate.report.keinUtf8' }),
    ]);
  });

  // 4T-003456: Vorschau und Bericht nennen die Datei mit Name und Grund.
  it('die Vorschau nennt eine Datei ohne UTF-8 mit Grund', async () => {
    const { api } = await import('../../src/renderer/modules/app/api.js');
    api.renameLinkUpdatePreview = async () => ({
      ok: true,
      items: [
        { path: ohneIndex.erstes, count: 1, keinUtf8: true },
        { path: '/B/Zwei.md', count: 1 },
      ],
    });
    const { runLinkUpdatePreview } =
      await import('../../src/renderer/modules/views/link-update.js');
    expect(await runLinkUpdatePreview('/B/Alt.md', 'Neu')).toBe(true);
    expect(gezeigt.vorschau.sections[0].rows).toEqual([
      { text: 'Notiz.md', detail: 'linkUpdate.hits · linkUpdate.notUtf8' },
      { text: 'Zwei.md', detail: 'linkUpdate.hits' },
    ]);
  });

  it('der Bericht nennt eine Datei ohne UTF-8 unter «Nicht anpassbar» mit Grund', async () => {
    const { showLinkUpdateReport } =
      await import('../../src/renderer/modules/views/link-update.js');
    const failed = [{ path: ohneIndex.erstes, error: 'keinUtf8', code: 'keinUtf8' }];
    const result = { ok: true, renamed: ['/B/Neu.md'], linkUpdate: { updated: [], failed } };
    await showLinkUpdateReport(result, { ohneNachzug: true });
    const abschnitt = gezeigt.bericht[0].sections.find(
      (s) => s.title === 'linkUpdate.report.failed',
    );
    expect(abschnitt.rows).toEqual([{ text: 'Notiz.md', detail: 'save.notUtf8' }]);
  });

  it('der Workflow nennt es in der Statusleiste und im Journal des Laufs', async () => {
    const { vermerkeOhneIndex } =
      await import('../../src/renderer/modules/workflows/workflow-hinweis-ohne-index.js');
    const zeilen = [{ line: 5, command: 'rename', path: '/B/P/neu.png' }];
    vermerkeOhneIndex(zeilen, {
      ok: true,
      line: 5,
      keyword: 'rename',
      effect: { kind: 'renamed', paths: ['/B/P/neu.png'], linkUpdate: { ohneIndex } },
    });
    expect(zeilen[0].ohneIndex).toEqual({ anzahl: 2, name: 'Notiz.md' });
    expect(gezeigt.hinweise).toEqual([
      expect.objectContaining({ text: 'linkUpdate.report.ohneIndex 2 ‹Notiz.md›' }),
    ]);
    // Der Hauptprozess legt die Angabe mit dem Journal ab und weist eine
    // ungültige ab, ohne den Lauf zu verlieren.
    const run = normalizeRun({ status: 'ok', journal: zeilen });
    expect(run.journal[0].ohneIndex).toEqual({ anzahl: 2, name: 'Notiz.md' });
    const kaputt = normalizeRun({
      status: 'ok',
      journal: [{ ...zeilen[0], ohneIndex: { anzahl: -1, name: 7 } }],
    });
    expect(kaputt.journal[0]).toEqual({ line: 5, command: 'rename', path: '/B/P/neu.png' });
    // Die Begleitdatei des Workflows behält sie über Schreiben und Lesen.
    const container = mddStore.recordWorkflowRun({}, run, 0);
    expect(mddStore.getWorkflowRun(container).lastRun.journal[0].ohneIndex).toEqual({
      anzahl: 2,
      name: 'Notiz.md',
    });
  });
});

describe('Gegenprobe: fertiger Index, nichts übersprungen, keine Meldung', () => {
  it('die Auskunft nennt nichts Übersprungenes, der Verweis zieht nach', async () => {
    const w = welt();
    await w.indexFertig();
    const auskunft = await w.lu.oeffnenAuskunft(
      {},
      [{ from: w.abs('P/plan.png'), to: w.abs('P/neu.png') }],
      w.abs('P/plan.png'),
    );
    expect(auskunft.uebersprungen).toBe(0);
    expect(auskunft.erstesUebersprungen).toBeNull();
    const res = await w.kanalUmbenennen('P/plan.png', 'P/neu.png');
    expect(res.linkUpdate).not.toHaveProperty('ohneIndex');
    expect(w.lies('Notiz.md')).toBe('![[neu]]\n');
  });

  it('Bericht, Buch und Workflow bleiben ohne die Meldung', async () => {
    const { showLinkUpdateReport } =
      await import('../../src/renderer/modules/views/link-update.js');
    await showLinkUpdateReport({
      ok: true,
      renamed: ['/B/P/neu.png'],
      linkUpdate: { updated: [], failed: [] },
    });
    expect(gezeigt.bericht[0].notes).toEqual([]);
    const { moveChapterFile } = await import('../../src/renderer/modules/books/book-repair.js');
    buchKanal.antwort = { ok: true, linkUpdate: { updated: [], failed: [] } };
    expect(await moveChapterFile('P/plan.png')).toBe(true);
    const { vermerkeOhneIndex } =
      await import('../../src/renderer/modules/workflows/workflow-hinweis-ohne-index.js');
    const zeilen = [{ line: 5, command: 'rename', path: '/B/P/neu.png' }];
    vermerkeOhneIndex(zeilen, {
      ok: true,
      line: 5,
      keyword: 'rename',
      effect: { kind: 'renamed', paths: ['/B/P/neu.png'], linkUpdate: { updated: [] } },
    });
    expect(zeilen[0]).not.toHaveProperty('ohneIndex');
    expect(gezeigt.hinweise).toEqual([]);
  });
});
