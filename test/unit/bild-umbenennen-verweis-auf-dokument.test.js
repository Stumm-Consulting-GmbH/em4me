// Verweise auf ein Dokument, wenn ein gleichnamiges Bild umbenannt oder
// verschoben wird.
//
// Im Bereich liegen `Plan.md` und `P/plan.png`. `[[Plan]]` meint das Dokument:
// Der Bereichs-Index gibt dem Dokument bei gleichem Namen den Vorrang. Wird
// allein das Bild umbenannt, muss der Verweis auf das Dokument deshalb stehen
// bleiben, wie er ist.
//
// Gefahren wird an echten Dateien über die Workflow-Schritte `rename` und
// `move`, den Weg des Anwenders: Das Bereichs-Panel listet allein Dokumente.
// Der zweite Weg ist die Kaskade hinter dem Kanal `file:rename`; dorthin führt
// für ein Bild heute keine Stelle der Oberfläche, der Kanal nimmt es aber an.
// Der Suchlauf im Bereich, der Kern und das Schreiben laufen wirklich; gestellt
// sind Fenster, Verlauf und Meldungen.
//
// Jeder Block nennt im Titel, ob er das Fehlerbild zeigt oder eine Gegenprobe
// ist. Die Gegenproben halten fest, was eine Behebung nicht verlieren darf.
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { baueIndizesAb } from './index-abbau-helfer.js';

const require = createRequire(import.meta.url);
const { createWorkflowFileSteps } = require('../../src/main/workflows/workflow-file-steps.js');
const {
  createWorkflowMaintenanceSteps,
} = require('../../src/main/workflows/workflow-maintenance-steps.js');
const { createRenameCascade } = require('../../src/main/documents/rename-cascade.js');
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { sucheVerweisZiel } = require('../../src/main/index/ziel-aufloesung.js');
const backlinks = require('../../src/main/backlinks.js');
const subpages = require('../../src/shared/subpages.js');
const { writePartLine } = require('../../src/shared/document-parts.js');
const { computeLinkRewrites } = require('../../src/shared/link-rewrite.js');
const { registerRenameIpc } = require('../../src/main/ipc/rename.js');
const { verschiebeInPapierkorb } = require('../../src/main/documents/papierkorb.js');
const indexAblage = require('../../src/main/index/store.js');
const { setPlatformForTests } = require('../../src/shared/platform.js');

// Das Fenster-Modul des Nachzugs wird mit gestellter Umgebung geladen: Zustand
// der Reiter, Editoren und Anzeige sind hier nicht Gegenstand.
vi.mock('@codemirror/commands', () => ({ isolateHistory: { of: () => null } }));
vi.mock('../../src/renderer/i18n.js', () => ({ t: (k) => k }));
vi.mock('../../src/renderer/modules/app/api.js', () => ({ api: {} }));
vi.mock('../../src/renderer/modules/app/app-state.js', () => ({ state: { panes: [] } }));
vi.mock('../../src/renderer/modules/editor/editor.js', () => ({ paneEditors: [] }));
vi.mock('../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showLinkPreviewDialog: () => {},
  showLinkReportDialog: () => {},
}));
vi.mock('../../src/renderer/modules/views/pane-render.js', () => ({
  invalidatePaneRenderCache: () => {},
  renderPaneContent: () => {},
}));
vi.mock('../../src/renderer/modules/views/tabbar.js', () => ({ renderTabbar: () => {} }));

const isMarkdownPath = (p) => /\.(md|markdown|mdown|mkd)$/i.test(p);

let wurzeln = [];
// Index-Wurzeln, die die Prüfung selbst hält (ohne Bereich je Ordner eine).
let gehalten = [];

afterEach(async () => {
  // Ohne Bereich legt der Nachzug je Ordner einen eigenen Index an; die der
  // Unterordner gehören deshalb dazu.
  const darunter = [...indexAblage.indexes.keys()].filter((k) =>
    wurzeln.some((w) => k.startsWith(w + path.sep)),
  );
  const abzubauen = [...new Set([...wurzeln, ...gehalten, ...darunter])];
  for (const wurzel of abzubauen) {
    // Der Nachzug des Programms gibt seinen Halter unter der echten Uhr frei;
    // diesen Abbau-Zeitgeber kann die gestellte Uhr nicht ablaufen lassen.
    const eintrag = indexAblage.indexes.get(wurzel);
    if (!eintrag?.softTimer) continue;
    clearTimeout(eintrag.softTimer);
    eintrag.softTimer = null;
  }
  // Alle Halter-Kennungen freigeben und den Abbau abwarten, bevor der Ordner
  // weg ist (index-abbau-helfer.js).
  await baueIndizesAb(abzubauen);
  gehalten = [];
  for (const wurzel of wurzeln) {
    try {
      fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  wurzeln = [];
});

// Legt einen Bereich mit den angegebenen Dateien an und verdrahtet die Wege
// der Anwendung auf ihn.
function welt(dateien, optionen = {}) {
  const root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-bild-dokument-')),
  );
  wurzeln.push(root);
  const abs = (rel) => path.join(root, ...rel.split('/'));
  for (const [rel, inhalt] of Object.entries(dateien)) {
    fs.mkdirSync(path.dirname(abs(rel)), { recursive: true });
    fs.writeFileSync(abs(rel), inhalt, 'utf8');
  }

  // Ohne Bereich hat das Fenster keine Wurzel; der Suchraum ist dann der
  // Ordner der bewegten Datei.
  const bereich = optionen.bereich === false ? null : root;
  const meldungen = [];
  const broadcast = (kanal, daten) => meldungen.push({ kanal, daten });
  const { moveWatchEntry } = createFileWatching({ windows: () => new Map() });
  const lu = createLinkUpdate({
    areaOfWindow: () => (bereich ? { rootPath: bereich } : null),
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
    subpages,
    isMarkdownPath,
    renameSingleFile: lu.renameSingleFile,
    sendBookStateForDirs: async () => {},
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: lu.applyLinkUpdatesForRename,
    oeffnenAuskunft: lu.oeffnenAuskunft,
    broadcast,
  };
  const kaskade = createRenameCascade(deps);
  const schritte = createWorkflowFileSteps({ ...deps, cascade: kaskade });
  const ctx = { root, owner: {}, event: {}, backlinks: { bufferTextFor: () => null } };
  // Der Papierkorb ist gestellt: Er merkt sich, was hineinkam, und nimmt die
  // Datei wirklich weg.
  const papierkorb = [];
  const pflege = createWorkflowMaintenanceSteps({
    backlinks: ctx.backlinks,
    trashItem: async (p) => {
      papierkorb.push(path.relative(root, p).split(path.sep).join('/'));
      fs.rmSync(p, { recursive: true });
    },
  });

  return {
    abs,
    root,
    // Ruft einen registrierten Kanal des Umbenennens auf und merkt sich die
    // Paare, die er der Vorschau des Nachzugs gibt.
    async kanal(name, params) {
      const horcher = new Map();
      const paare = [];
      registerRenameIpc((k, f) => horcher.set(k, f), {
        ...deps,
        senderWindow: () => ({}),
        computeLinkUpdatePreview: (owner, liste, anker) => {
          paare.push(liste);
          return lu.computeLinkUpdatePreview(owner, liste, anker);
        },
        areaOfWindow: () => ({ rootPath: root }),
        tForWindow: (_fenster, k) => k,
        eingriffsSchutz: null,
      });
      return { antwort: await horcher.get(name)({}, params), paare };
    },
    meldungen,
    papierkorb,
    lies: (rel) => fs.readFileSync(abs(rel), 'utf8'),
    gibtEs: (rel) => fs.existsSync(abs(rel)),
    // Dieselbe Folge wie im Kanal `file:rename`.
    async kanalUmbenennen(alt, neu) {
      const paare = await kaskade.cascadePairs(abs(alt), abs(neu));
      const res = await kaskade.runCascade({}, paare, { updateLinks: true, anchorNew: abs(neu) });
      expect(res.ok).toBe(true);
      return res;
    },
    async workflow(keyword, ...args) {
      const res = await schritte.runFileStep(ctx, {
        line: 5,
        keyword,
        args,
        source: null,
        position: null,
      });
      expect(res.ok).toBe(true);
      return res;
    },
    async loesche(rel) {
      const res = await pflege.runMaintenanceStep(ctx, {
        line: 5,
        keyword: 'delete',
        args: [rel],
        source: null,
        position: null,
      });
      expect(res.ok).toBe(true);
      return res;
    },
    vorschau: (alt, neu) =>
      lu.computeLinkUpdatePreview({}, [{ from: abs(alt), to: abs(neu) }], abs(alt)),
    // Die Datei, die der Klick auf einen Wiki-Verweis öffnet.
    async geoeffnet(dokument, ziel) {
      backlinks.rootForActiveFile(abs(dokument), 'test', bereich);
      gehalten.push(indexAblage.resolveRootInfo(abs(dokument), bereich).root);
      const frist = Date.now() + 5000;
      while (
        backlinks.backlinksFor(abs(dokument), 'test', bereich).status === 'indexing' &&
        Date.now() < frist
      ) {
        await new Promise((r) => setTimeout(r, 25));
      }
      const res = await sucheVerweisZiel({
        basePath: abs(dokument),
        ziel,
        areaRoot: bereich,
        art: 'name',
        subpages,
        zielImIndex: (...a) => backlinks.zielImIndex(...a),
      });
      return res.ok ? path.relative(root, res.path).split(path.sep).join('/') : res.error;
    },
  };
}

// Die Wege, auf denen allein die Datei `P/<alt>` den Namen wechselt.
const UMBENENNEN = [
  ['Kanal file:rename', (w, alt, neu) => w.kanalUmbenennen(`P/${alt}`, `P/${neu}`)],
  ['Workflow rename', (w, alt, neu) => w.workflow('rename', `P/${alt}`, neu)],
];

const SCHREIBWEISEN = [
  ['[[Plan]]'],
  ['[[plan]]'],
  ['[[Plan|Text]]'],
  ['[[Plan#Abschnitt]]'],
  ['![[Plan]]'],
  ['[[Plan.md]]'],
];

const DOKUMENT = '# Plan\n\n## Abschnitt\n\nText\n';

describe('Vorbedingung: Das Dokument geht dem gleichnamigen Bild vor', () => {
  it('löst [[Plan]] und [[plan]] auf das Dokument auf, obwohl das Bild im Bereich liegt', async () => {
    const w = welt({ 'D/Plan.md': DOKUMENT, 'P/plan.png': 'bild', 'Notiz.md': '[[Plan]]\n' });
    expect(await w.geoeffnet('Notiz.md', 'Plan')).toBe('D/Plan.md');
    expect(await w.geoeffnet('Notiz.md', 'plan')).toBe('D/Plan.md');
  });
});

describe.each(UMBENENNEN)('Fehlerbild: nur das Bild umbenennen (%s)', (_weg, umbenennen) => {
  it.each(SCHREIBWEISEN)('lässt %s auf das Dokument stehen', async (verweis) => {
    const w = welt({
      'Plan.md': DOKUMENT,
      'P/plan.png': 'bild',
      'Notiz.md': `Siehe ${verweis}.\n`,
    });
    await umbenennen(w, 'plan.png', 'neu.png');
    expect(w.gibtEs('P/neu.png')).toBe(true);
    expect(w.gibtEs('Plan.md')).toBe(true);
    expect(w.lies('Notiz.md')).toBe(`Siehe ${verweis}.\n`);
  });

  it('lässt [[Plan]] auch beim Umbenennen eines gleichnamigen PDF stehen', async () => {
    const w = welt({ 'Plan.md': DOKUMENT, 'P/plan.pdf': 'pdf', 'Notiz.md': 'Siehe [[Plan]].\n' });
    await umbenennen(w, 'plan.pdf', 'neu.pdf');
    expect(w.lies('Notiz.md')).toBe('Siehe [[Plan]].\n');
  });
});

describe('Fehlerbild: weitere Stellen mit einem Dokument-Namen', () => {
  it('lässt die Angabe doc= einer Canvas-Karte stehen', async () => {
    const notiz = '```perspective-canvas\n!karte k1 x=0 y=0 doc="Plan"\n```\n';
    const w = welt({ 'Plan.md': DOKUMENT, 'P/plan.png': 'bild', 'Notiz.md': notiz });
    await w.workflow('rename', 'P/plan.png', 'neu.png');
    expect(w.lies('Notiz.md')).toBe(notiz);
  });

  it('kündigt in der Vorschau keine Änderung an der Notiz an', async () => {
    const w = welt({ 'Plan.md': DOKUMENT, 'P/plan.png': 'bild', 'Notiz.md': '[[Plan]]\n' });
    const vorschau = await w.vorschau('P/plan.png', 'P/neu.png');
    expect(JSON.stringify(vorschau)).not.toContain('Notiz.md');
  });
});

describe('Verschieben des Bildes ohne neuen Namen (Workflow move)', () => {
  it('Fehlerbild: lässt [[Plan]] stehen, wenn das Bild plan.png heißt', async () => {
    const w = welt({ 'Plan.md': DOKUMENT, 'P/plan.png': 'bild', 'Notiz.md': '[[Plan]]\n' });
    await w.workflow('move', 'P/plan.png', 'Archiv');
    expect(w.gibtEs('Archiv/plan.png')).toBe(true);
    expect(w.lies('Notiz.md')).toBe('[[Plan]]\n');
  });

  it('Gegenprobe: lässt [[plan]] bei gleicher Schreibweise stehen', async () => {
    const w = welt({ 'Plan.md': DOKUMENT, 'P/plan.png': 'bild', 'Notiz.md': '[[plan]]\n' });
    await w.workflow('move', 'P/plan.png', 'Archiv');
    expect(w.lies('Notiz.md')).toBe('[[plan]]\n');
  });
});

describe('Gegenprobe: Verweise auf das Bild selbst ziehen nach', () => {
  it.each(UMBENENNEN)('mit Endung, neben einem gleichnamigen Dokument (%s)', async (_weg, um) => {
    const w = welt({
      'Plan.md': DOKUMENT,
      'P/plan.png': 'bild',
      'Notiz.md': '![[plan.png]]\n\n![Bild](P/plan.png)\n',
    });
    await um(w, 'plan.png', 'neu.png');
    expect(w.lies('Notiz.md')).toBe('![[neu.png]]\n\n![Bild](P/neu.png)\n');
  });

  it('ohne Endung, wenn kein Dokument so heißt', async () => {
    const w = welt({ 'P/plan.png': 'bild', 'Notiz.md': '![[plan]] und [[plan]]\n' });
    await w.workflow('rename', 'P/plan.png', 'neu.png');
    expect(w.lies('Notiz.md')).toBe('![[neu]] und [[neu]]\n');
  });

  it('ohne Endung öffnet der Klick in diesem Bereich wirklich das Bild', async () => {
    const w = welt({ 'P/plan.png': 'bild', 'Notiz.md': '[[plan]]\n' });
    expect(await w.geoeffnet('Notiz.md', 'plan')).toBe('P/plan.png');
  });
});

describe('Gegenprobe: Der Rück-Weg, das Dokument umbenennen', () => {
  it('zieht [[Plan]] nach und lässt das gleichnamige Bild in Ruhe', async () => {
    const w = welt({
      'Plan.md': DOKUMENT,
      'P/plan.png': 'bild',
      'Notiz.md': '[[Plan]] ![[plan.png]] ![Bild](P/plan.png)\n',
    });
    await w.kanalUmbenennen('Plan.md', 'Neu.md');
    expect(w.gibtEs('P/plan.png')).toBe(true);
    expect(w.lies('Notiz.md')).toBe('[[Neu]] ![[plan.png]] ![Bild](P/plan.png)\n');
  });
});

// Der Nachzug fragt vor der Bewegung, welche Datei ein Name ohne Endung öffnet,
// und schreibt nur um, wo das die umbenannte Datei ist. Jede Lage steht deshalb
// zweimal da: als Auskunft des Öffnens und als Wirkung des Umbenennens.
describe('Der Nachzug folgt dem Öffnen', () => {
  const ZWEITNAME = '---\naliases: [plan]\n---\n# Anderes\n';

  it.each(UMBENENNEN)('Bild ohne Dokument: der Verweis zieht nach (%s)', async (_weg, um) => {
    const w = welt({ 'P/plan.png': 'bild', 'Notiz.md': '[[plan]] und [[Plan|Text]]\n' });
    expect(await w.geoeffnet('Notiz.md', 'plan')).toBe('P/plan.png');
    await um(w, 'plan.png', 'neu.png');
    expect(w.lies('Notiz.md')).toBe('[[neu]] und [[neu|Text]]\n');
  });

  it.each(UMBENENNEN)('PDF ohne Dokument: der Verweis zieht nach (%s)', async (_weg, um) => {
    const w = welt({ 'P/plan.pdf': 'pdf', 'Notiz.md': '[[plan]]\n' });
    await um(w, 'plan.pdf', 'neu.pdf');
    expect(w.lies('Notiz.md')).toBe('[[neu]]\n');
  });

  it.each(UMBENENNEN)('Bild und PDF ohne Dokument: der Verweis bleibt (%s)', async (_weg, um) => {
    const w = welt({ 'P/plan.png': 'bild', 'Q/plan.pdf': 'pdf', 'Notiz.md': '[[plan]]\n' });
    expect(await w.geoeffnet('Notiz.md', 'plan')).toBe('ambiguous');
    await um(w, 'plan.png', 'neu.png');
    expect(w.lies('Notiz.md')).toBe('[[plan]]\n');
  });

  it.each(UMBENENNEN)(
    'Zweitname eines Dokuments: der Dateiname geht vor (%s)',
    async (_weg, um) => {
      const w = welt({ 'Anderes.md': ZWEITNAME, 'P/plan.png': 'bild', 'Notiz.md': '[[plan]]\n' });
      // Das Öffnen nimmt den Zweitnamen erst, wenn keine Datei so heißt.
      expect(await w.geoeffnet('Notiz.md', 'plan')).toBe('P/plan.png');
      await um(w, 'plan.png', 'neu.png');
      expect(w.lies('Notiz.md')).toBe('[[neu]]\n');
    },
  );

  it('ein Dokument neben der Notiz geht dem Bild im Unterordner vor', async () => {
    const w = welt({ 'plan.md': DOKUMENT, 'P/plan.png': 'bild', 'Notiz.md': '[[plan]]\n' });
    expect(await w.geoeffnet('Notiz.md', 'plan')).toBe('plan.md');
    await w.kanalUmbenennen('P/plan.png', 'P/neu.png');
    expect(w.lies('Notiz.md')).toBe('[[plan]]\n');
  });

  it('lässt jede Notiz stehen, wenn irgendwo im Bereich ein Dokument so heißt', async () => {
    const w = welt({
      'P/plan.png': 'bild',
      'Notiz.md': '[[plan]]\n',
      'Z/plan.md': DOKUMENT,
      'Z/Notiz.md': '[[plan]]\n',
    });
    expect(await w.geoeffnet('Notiz.md', 'plan')).toBe('Z/plan.md');
    await w.kanalUmbenennen('P/plan.png', 'P/neu.png');
    expect(w.lies('Notiz.md')).toBe('[[plan]]\n');
    expect(w.lies('Z/Notiz.md')).toBe('[[plan]]\n');
  });
});

describe('Meldung an offene Fenster und Vorschau', () => {
  const meldung = (w) => w.meldungen.find((m) => m.kanal === 'linkUpdate:applied').daten;
  // Ein ungespeicherter Stand im Fenster zieht mit der Auskunft der Meldung nach.
  const imFenster = (w, daten, text) =>
    computeLinkRewrites(text, {
      renames: daten.renames,
      contextPath: w.abs('Notiz.md'),
      bereichsWurzel: daten.bereichsWurzel,
      gleichnamige: daten.gleichnamige,
      oeffnet: daten.oeffnet,
    }).newContent;

  it('nennt dem Fenster, dass [[plan]] das Bild öffnete, und der offene Stand zieht nach', async () => {
    const w = welt({ 'P/plan.png': 'bild', 'Notiz.md': '[[plan]]\n' });
    await w.kanalUmbenennen('P/plan.png', 'P/neu.png');
    const daten = meldung(w);
    expect(daten.oeffnet).toEqual([[w.abs('Notiz.md'), 'plan', w.abs('P/plan.png')]]);
    expect(imFenster(w, daten, 'Entwurf [[plan]]\n')).toBe('Entwurf [[neu]]\n');
  });

  it('nennt dem Fenster nichts, wenn ein Dokument so heißt, und der offene Stand bleibt', async () => {
    const w = welt({ 'Plan.md': DOKUMENT, 'P/plan.png': 'bild', 'Notiz.md': '[[Plan]]\n' });
    await w.kanalUmbenennen('P/plan.png', 'P/neu.png');
    const daten = meldung(w);
    expect(daten.oeffnet).toEqual([]);
    expect(imFenster(w, daten, 'Entwurf [[Plan]] und ![[plan.png]]\n')).toBe(
      'Entwurf [[Plan]] und ![[neu.png]]\n',
    );
  });

  it('lässt die Meldung beim Umbenennen eines Dokuments ohne die Auskunft', async () => {
    const w = welt({ 'Plan.md': DOKUMENT, 'P/plan.png': 'bild', 'Notiz.md': '[[Plan]]\n' });
    await w.kanalUmbenennen('Plan.md', 'Neu.md');
    expect(Object.keys(meldung(w)).sort()).toEqual(['failed', 'renames', 'updated']);
  });

  it('kündigt in der Vorschau die Notiz an, wenn kein Dokument so heißt', async () => {
    const w = welt({ 'P/plan.png': 'bild', 'Notiz.md': '[[plan]]\n' });
    const vorschau = await w.vorschau('P/plan.png', 'P/neu.png');
    expect(vorschau).toEqual([{ path: w.abs('Notiz.md'), count: 1 }]);
  });
});

// Fälle zu den Befunden des Zweitblicks, Runde 1 vom 2026-12-17.
describe('Vorschau über den Kanal, Fenster-Funktion und Index-Lagen', () => {
  const meldung = (w) => w.meldungen.find((m) => m.kanal === 'linkUpdate:applied').daten;

  it('Kanal rename:linkUpdatePreview: ein Bild bringt kein Paar für die Unterseite mit', async () => {
    const w = welt({
      'Plan.md': DOKUMENT,
      'Plan∕Kind.md': '# Kind\n',
      'Plan.png': 'bild',
      'Notiz.md': '[[Plan/Kind]]\n',
    });
    const { antwort, paare } = await w.kanal('rename:linkUpdatePreview', {
      oldPath: w.abs('Plan.png'),
      newBasename: 'neu',
    });
    expect(paare).toEqual([[{ from: w.abs('Plan.png'), to: w.abs('neu.png') }]]);
    expect(antwort).toEqual({ ok: true, items: [] });
  });

  it('Gegenprobe: dieselbe Vorschau für das Dokument nennt die Unterseite', async () => {
    const w = welt({ 'Plan.md': DOKUMENT, 'Plan∕Kind.md': '# Kind\n', 'Plan.png': 'bild' });
    const { paare } = await w.kanal('rename:linkUpdatePreview', {
      oldPath: w.abs('Plan.md'),
      newBasename: 'Neu',
    });
    expect(paare[0]).toEqual([
      { from: w.abs('Plan.md'), to: w.abs('Neu.md') },
      { from: w.abs('Plan∕Kind.md'), to: w.abs('Neu∕Kind.md') },
    ]);
  });

  it('die Fenster-Funktion zieht einen ungespeicherten Reiter mit der Auskunft der Meldung nach', async () => {
    const w = welt({ 'P/plan.png': 'bild', 'Notiz.md': '[[plan]]\n' });
    await w.kanalUmbenennen('P/plan.png', 'P/neu.png');
    const { state } = await import('../../src/renderer/modules/app/app-state.js');
    const { handleLinkUpdateApplied } =
      await import('../../src/renderer/modules/views/link-update.js');
    const reiter = { path: w.abs('Notiz.md'), dirty: true, content: 'Entwurf [[plan]]\n' };
    // Der Reiter liegt nicht vorn; sein Stand wird dann unmittelbar ersetzt.
    state.panes = [{ tabs: [reiter], activeIndex: 1 }];
    try {
      await handleLinkUpdateApplied(meldung(w));
      expect(reiter.content).toBe('Entwurf [[neu]]\n');
    } finally {
      state.panes = [];
    }
  });

  it('Index nicht verfügbar: der Verweis bleibt, und das Protokoll nennt es', async () => {
    const w = welt({ 'P/plan.png': 'bild', 'Notiz.md': '[[plan]]\n' });
    const frage = vi
      .spyOn(backlinks, 'zielImIndex')
      .mockReturnValue({ status: 'unavailable', candidates: [], konflikt: null, viaAlias: null });
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await w.kanalUmbenennen('P/plan.png', 'P/neu.png');
      expect(w.lies('Notiz.md')).toBe('[[plan]]\n');
      const zeilen = warnung.mock.calls.map((c) => c.join(' '));
      expect(zeilen.filter((z) => z.includes('Index nicht bereit'))).toEqual([
        `[link-update] Index nicht bereit, Verweise ohne Endung bleiben stehen: 1 Datei(en), zuerst ${w.abs('Notiz.md')}`,
      ]);
    } finally {
      frage.mockRestore();
      warnung.mockRestore();
    }
  });

  it('ohne Fenster bleibt nach der Auskunft kein Halter am Index zurück', async () => {
    const w = welt({ 'P/plan.png': 'bild', 'Notiz.md': '[[plan]]\n' });
    await w.kanalUmbenennen('P/plan.png', 'P/neu.png');
    expect(w.lies('Notiz.md')).toBe('[[neu]]\n');
    // Zweitblick Runde 2, Hinweis 4: Der Eintrag muss bestehen (der Abbau läuft
    // erst nach der Nachlaufzeit), sonst wäre die Zusicherung darunter leer.
    const eintrag = indexAblage.indexes.get(w.root);
    expect(eintrag).toBeDefined();
    expect([...eintrag.ownerKeys]).toEqual([]);
  });

  // Ohne Bereich hat jeder Ordner seine eigene Index-Wurzel. Gemessen wird in
  // einer zweiten, gleichen Welt, damit die Frage der Prüfung den Index der
  // ersten nicht schon bereitstellt.
  it('ohne Bereich folgt der Nachzug dem Öffnen, neben dem Bild und im Unterordner', async () => {
    const dateien = {
      'P/plan.png': 'bild',
      'P/Notiz.md': '[[plan]]\n',
      'P/U/Notiz.md': '[[plan]]\n',
    };
    const mess = welt(dateien, { bereich: false });
    const neben = await mess.geoeffnet('P/Notiz.md', 'plan');
    const unten = await mess.geoeffnet('P/U/Notiz.md', 'plan');
    expect([neben, unten]).toEqual(['P/plan.png', 'not found']);
    const w = welt(dateien, { bereich: false });
    await w.kanalUmbenennen('P/plan.png', 'P/neu.png');
    expect(w.lies('P/Notiz.md')).toBe('[[neu]]\n');
    expect(w.lies('P/U/Notiz.md')).toBe('[[plan]]\n');
  });

  describe('Groß- und Kleinschreibung des Pfads', () => {
    const r = [
      { oldBase: 'plan', newBase: 'neu', oldAbs: '/b/P/plan.png', newAbs: '/b/P/neu.png' },
    ];
    const nachzug = (geoeffnete) =>
      computeLinkRewrites('[[Plan]]\n', {
        renames: r,
        contextPath: '/b/Notiz.md',
        oeffnet: [['/b/Notiz.md', 'Plan', geoeffnete]],
      }).newContent;

    afterEach(() => setPlatformForTests(undefined));

    it('unter Linux ist P/Plan.png eine andere Datei als P/plan.png: der Verweis bleibt', () => {
      setPlatformForTests('linux');
      expect(nachzug('/b/P/Plan.png')).toBe('[[Plan]]\n');
      expect(nachzug('/b/P/plan.png')).toBe('[[neu]]\n');
    });

    it('unter Windows ist es dieselbe Datei: der Verweis zieht nach', () => {
      setPlatformForTests('win32');
      expect(nachzug('/b/P/Plan.png')).toBe('[[neu]]\n');
    });
  });
});

describe('Angaben, die über den Namen allein Dokumente nehmen', () => {
  const diagramm = '```perspective-chart\ntype: bar\ntable: [[plan#^umsatz]]\n```\n';
  const kachel = '```perspective-dashboard\n!kachel liste abfrage=plan\n```\n';
  const karte = '```perspective-canvas\n!karte k1 x=0 y=0 doc="plan"\n```\n';

  it.each([
    ['die Angabe table: eines Diagramms', diagramm],
    ['die Angabe abfrage= einer Kachel', kachel],
    ['die Angabe doc= einer Karte', karte],
  ])('lässt %s stehen, auch wenn nur ein Bild so heißt', async (_was, notiz) => {
    const w = welt({ 'P/plan.png': 'bild', 'Notiz.md': notiz });
    await w.workflow('rename', 'P/plan.png', 'neu.png');
    expect(w.lies('Notiz.md')).toBe(notiz);
  });
});

// Dieselbe Verwechslung an den Dateien selbst: Die Kaskade sucht Unterseiten,
// Folge-Teile und Begleitdateien nach dem Namen ohne Endung.
describe('Fehlerbild: Das Bild liegt neben dem gleichnamigen Dokument', () => {
  const NACHBARN = [
    ['die Unterseite', 'Plan∕Kind.md', '# Kind\n'],
    ['die Begleitdatei .mdd', 'Plan.mdd', '{}'],
    ['die Begleitdatei .mddl', 'Plan.mddl', '{}'],
  ];

  it.each(NACHBARN)('lässt %s des Dokuments liegen (Umbenennen)', async (_was, datei, inhalt) => {
    const w = welt({ 'Plan.md': DOKUMENT, 'Plan.png': 'bild', [datei]: inhalt });
    await w.workflow('rename', 'Plan.png', 'neu.png');
    expect(fs.readdirSync(w.abs('.')).sort()).toEqual(['Plan.md', datei, 'neu.png'].sort());
  });

  it.each(NACHBARN)('lässt %s des Dokuments liegen (Verschieben)', async (_was, datei, inhalt) => {
    const w = welt({ 'Plan.md': DOKUMENT, 'Plan.png': 'bild', [datei]: inhalt });
    await w.workflow('move', 'Plan.png', 'Archiv');
    expect(fs.readdirSync(w.abs('Archiv'))).toEqual(['Plan.png']);
    expect(w.gibtEs(datei)).toBe(true);
  });

  it('lässt den zweiten Teil eines geteilten Dokuments samt Zuordnung stehen', async () => {
    const teil = 'Plan\u2022part-00002.md';
    const kopf = writePartLine(DOKUMENT, { index: 1, base: 'Plan' }).text;
    const zweiter = writePartLine('Zweiter Teil\n', { index: 2, base: 'Plan' }).text;
    const w = welt({ 'Plan.md': kopf, [teil]: zweiter, 'Plan.png': 'bild' });
    await w.workflow('rename', 'Plan.png', 'neu.png');
    expect(fs.readdirSync(w.abs('.')).sort()).toEqual(['Plan.md', teil, 'neu.png'].sort());
    expect(w.lies(teil)).toBe(zweiter);
  });

  it('ersetzt die Begleitdatei eines Dokuments nicht, das wie das Bild neu heißt', async () => {
    const w = welt({
      'Plan.md': DOKUMENT,
      'Plan.mdd': 'Begleitdatei von Plan',
      'Plan.png': 'bild',
      'neu.md': '# Neu\n',
      'neu.mdd': 'Begleitdatei von neu',
    });
    await w.workflow('rename', 'Plan.png', 'neu.png');
    expect(w.lies('neu.mdd')).toBe('Begleitdatei von neu');
  });
});
// Alle Nachbarn eines Dokuments auf einmal, neben einer gleichnamigen Datei,
// die kein Dokument ist: einmal ein Bild, einmal eine PDF-Datei. Geprüft wird
// der ganze Ordner, damit auffällt, was außer der genannten Datei den Ort
// wechselt.
const TEIL = 'Plan\u2022part-00002.md';
const KOPF_TEXT = writePartLine(DOKUMENT, { index: 1, base: 'Plan' }).text;
const TEIL_TEXT = writePartLine('Zweiter Teil\n', { index: 2, base: 'Plan' }).text;
const NACHBARSCHAFT = {
  'Plan.md': KOPF_TEXT,
  [TEIL]: TEIL_TEXT,
  'Plan∕Kind.md': '# Kind\n',
  'Plan.mdd': '{}',
  'Plan.mddl': '{}',
};
const ordner = (w, rel) => fs.readdirSync(w.abs(rel)).sort();
const sortiert = (...namen) => namen.sort();

describe.each([
  ['ein Bild', 'Plan.png', 'neu.png'],
  ['eine PDF-Datei', 'Plan.pdf', 'neu.pdf'],
])('Neben dem Dokument liegt %s gleichen Namens', (_art, datei, neu) => {
  it('lässt beim Umbenennen alles liegen, was dem Dokument gehört', async () => {
    const w = welt({ ...NACHBARSCHAFT, [datei]: 'inhalt' });
    await w.workflow('rename', datei, neu);
    expect(ordner(w, '.')).toEqual(sortiert(...Object.keys(NACHBARSCHAFT), neu));
    expect(w.lies(TEIL)).toBe(TEIL_TEXT);
  });

  it('lässt beim Verschieben alles liegen, auch den zweiten Teil', async () => {
    const w = welt({ ...NACHBARSCHAFT, [datei]: 'inhalt' });
    await w.workflow('move', datei, 'Archiv');
    expect(ordner(w, 'Archiv')).toEqual([datei]);
    expect(ordner(w, '.')).toEqual(sortiert(...Object.keys(NACHBARSCHAFT), 'Archiv'));
    expect(w.lies(TEIL)).toBe(TEIL_TEXT);
  });

  it('legt beim Löschen allein die genannte Datei in den Papierkorb', async () => {
    const w = welt({ ...NACHBARSCHAFT, [datei]: 'inhalt' });
    const res = await w.loesche(datei);
    expect(w.papierkorb).toEqual([datei]);
    expect(res.effect.companionLeft).toBeUndefined();
    expect(ordner(w, '.')).toEqual(sortiert(...Object.keys(NACHBARSCHAFT)));
  });

  it('ersetzt die Begleitdatei eines Dokuments nicht, das den neuen Namen trägt', async () => {
    const w = welt({
      ...NACHBARSCHAFT,
      [datei]: 'inhalt',
      'neu.md': '# Neu\n',
      'neu.mdd': 'Begleitdatei von neu',
      'neu.mddl': 'Beleg von neu',
    });
    await w.workflow('rename', datei, neu);
    expect(w.lies('neu.mdd')).toBe('Begleitdatei von neu');
    expect(w.lies('neu.mddl')).toBe('Beleg von neu');
    expect(w.lies('Plan.mdd')).toBe('{}');
  });
});

// Was eine Behebung nicht verlieren darf: Das Dokument selbst nimmt weiter
// mit, was zu ihm gehört, und lässt die gleichnamige Datei daneben liegen.
describe('Gegenprobe: Das Dokument selbst umbenennen, verschieben, löschen', () => {
  const mitBild = { ...NACHBARSCHAFT, 'Plan.png': 'bild' };

  it('nimmt beim Umbenennen Unterseite, zweiten Teil und Begleitdateien mit', async () => {
    const w = welt(mitBild);
    await w.workflow('rename', 'Plan.md', 'Neu.md');
    expect(ordner(w, '.')).toEqual(
      sortiert(
        'Neu.md',
        'Neu\u2022part-00002.md',
        'Neu∕Kind.md',
        'Neu.mdd',
        'Neu.mddl',
        'Plan.png',
      ),
    );
  });

  it('nimmt beim Verschieben Unterseite, zweiten Teil und Begleitdateien mit', async () => {
    const w = welt(mitBild);
    await w.workflow('move', 'Plan.md', 'Archiv');
    expect(ordner(w, 'Archiv')).toEqual(sortiert(...Object.keys(NACHBARSCHAFT)));
    expect(ordner(w, '.')).toEqual(['Archiv', 'Plan.png']);
  });

  // Seit 4T-003216 geht ein geteiltes Dokument mit allen Teilen in den
  // Papierkorb; die Unterseite bleibt wie bisher liegen.
  it('legt beim Löschen das Dokument samt Folgeteil und Begleitdateien in den Papierkorb', async () => {
    const w = welt(mitBild);
    await w.loesche('Plan.md');
    expect([...w.papierkorb].sort()).toEqual(sortiert('Plan.md', 'Plan.mdd', 'Plan.mddl', TEIL));
    expect(ordner(w, '.')).toEqual(sortiert('Plan∕Kind.md', 'Plan.png'));
  });
});

// Nachtrag vom 2026-12-23 (Fehler-Release 2, Fund 4): Die Historie legt die
// Begleitdatei `.mdd` für jede bearbeitete Datei an, auch für `Notiz.txt`.
// Seit 4T-003230 zog sie beim Umbenennen und Verschieben nur noch bei einer
// Markdown-Endung mit; der Verlauf der umbenannten Textdatei war leer, und
// `Notiz.mdd` blieb ohne Meldung liegen. Maßstab ist 1.166.1: Dort zog sie bei
// jeder Endung mit. Die Lockerung gilt nur, wenn neben der Datei kein
// gleichnamiges Dokument liegt, damit der Schutz aus 4T-003230 bleibt.
describe('Versionsverlauf einer Datei ohne Markdown-Endung (Nachtrag, Fund 4)', () => {
  const VERLAUF = 'Verlauf von Notiz.txt';

  it.each(UMBENENNEN)(
    'Fehlerbild: zieht Notiz.mdd beim Umbenennen mit (%s)',
    async (_weg, umbenennen) => {
      const w = welt({ 'P/Notiz.txt': 'eins\n', 'P/Notiz.mdd': VERLAUF });
      await umbenennen(w, 'Notiz.txt', 'Neu.txt');
      expect(ordner(w, 'P')).toEqual(['Neu.mdd', 'Neu.txt']);
      expect(w.lies('P/Neu.mdd')).toBe(VERLAUF);
    },
  );

  it('Fehlerbild: zieht Notiz.mdd mit, wenn die Textdatei zum Dokument wird', async () => {
    const w = welt({ 'Notiz.txt': 'eins\n', 'Notiz.mdd': VERLAUF });
    await w.kanalUmbenennen('Notiz.txt', 'Neu.md');
    expect(ordner(w, '.')).toEqual(['Neu.md', 'Neu.mdd']);
    expect(w.lies('Neu.mdd')).toBe(VERLAUF);
  });

  it('Fehlerbild: zieht Notiz.mdd beim Verschieben mit', async () => {
    const w = welt({ 'Notiz.txt': 'eins\n', 'Notiz.mdd': VERLAUF });
    await w.workflow('move', 'Notiz.txt', 'Archiv');
    expect(ordner(w, 'Archiv')).toEqual(['Notiz.mdd', 'Notiz.txt']);
    expect(w.lies('Archiv/Notiz.mdd')).toBe(VERLAUF);
    expect(ordner(w, '.')).toEqual(['Archiv']);
  });

  it('Gegenprobe: neben Notiz.md bleibt Notiz.mdd beim Dokument (Umbenennen)', async () => {
    const w = welt({ 'Notiz.md': DOKUMENT, 'Notiz.txt': 'eins\n', 'Notiz.mdd': '{}' });
    await w.workflow('rename', 'Notiz.txt', 'Neu.txt');
    expect(ordner(w, '.')).toEqual(['Neu.txt', 'Notiz.md', 'Notiz.mdd']);
  });

  it('Gegenprobe: neben Notiz.md bleibt Notiz.mdd beim Dokument (Verschieben)', async () => {
    const w = welt({ 'Notiz.md': DOKUMENT, 'Notiz.txt': 'eins\n', 'Notiz.mdd': '{}' });
    await w.workflow('move', 'Notiz.txt', 'Archiv');
    expect(ordner(w, 'Archiv')).toEqual(['Notiz.txt']);
    expect(ordner(w, '.')).toEqual(['Archiv', 'Notiz.md', 'Notiz.mdd']);
  });

  it('Gegenprobe: ersetzt nicht den Verlauf eines Dokuments, das den neuen Namen trägt', async () => {
    const w = welt({
      'Notiz.txt': 'eins\n',
      'Notiz.mdd': VERLAUF,
      'Neu.md': '# Neu\n',
      'Neu.mdd': 'Begleitdatei von Neu',
    });
    await w.workflow('rename', 'Notiz.txt', 'Neu.txt');
    expect(w.lies('Neu.mdd')).toBe('Begleitdatei von Neu');
    expect(w.lies('Notiz.mdd')).toBe(VERLAUF);
  });

  it('Gegenprobe: ersetzt beim Verschieben nicht den Verlauf eines Dokuments am Ziel', async () => {
    const w = welt({
      'Notiz.txt': 'eins\n',
      'Notiz.mdd': VERLAUF,
      'Archiv/Notiz.md': '# Notiz\n',
      'Archiv/Notiz.mdd': 'Begleitdatei des Dokuments',
    });
    await w.workflow('move', 'Notiz.txt', 'Archiv');
    expect(w.lies('Archiv/Notiz.mdd')).toBe('Begleitdatei des Dokuments');
    expect(w.lies('Notiz.mdd')).toBe(VERLAUF);
  });

  // Der Papierkorb des Bereichs ließ die `.mdd` schon in 1.166.1 liegen, bei
  // jeder Endung; daran ändert der Nachtrag nichts.
  it('Gegenprobe: der Papierkorb des Bereichs nimmt Notiz.mdd nicht mit', async () => {
    const w = welt({ 'Notiz.txt': 'eins\n', 'Notiz.mdd': VERLAUF });
    const weg = [];
    const res = await verschiebeInPapierkorb(w.abs('Notiz.txt'), {
      trashItem: async (p) => {
        weg.push(path.basename(p));
      },
    });
    expect(res.ok).toBe(true);
    expect(weg).toEqual(['Notiz.txt']);
  });
});
