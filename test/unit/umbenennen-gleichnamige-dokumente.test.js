// 4T-003568: Umbenennen eines Dokuments, dessen Name im Bereich mehrfach
// vorkommt.
//
// Im Bereich liegen `A/Protokoll.md`, `B/Protokoll.md` und `C/Protokoll.md`.
// Ein Verweis `[[Protokoll]]` nennt nur den Namen; welche der drei Dateien er
// öffnet, hängt vom Ordner des Dokuments ab, in dem er steht: Liegt daneben
// eine Datei dieses Namens, öffnet er sie, sonst fragt das Öffnen, welche
// gemeint ist. Wird `A/Protokoll` in `A/Neu` umbenannt, darf deshalb nur der
// Verweis nachziehen, der vorher `A/Protokoll` öffnete. Bis zur Behebung zog
// jeder Verweis dieses Namens im ganzen Bereich nach, auch der auf
// `B/Protokoll`, und zeigte danach auf eine andere Datei als vorher.
//
// Gefahren wird an echten Dateien über die beiden Wege des Anwenders, die
// Kaskade hinter dem Kanal `file:rename` und den Workflow-Schritt `rename`.
// Suchlauf, Index, Kern und Schreiben laufen wirklich; gestellt sind Fenster,
// Verlauf und Meldungen. Das Muster der Umgebung stammt aus
// bild-umbenennen-verweis-auf-dokument.test.js.
//
// Jeder Block nennt im Titel, ob er das Fehlerbild zeigt oder eine Gegenprobe
// ist. Die Gegenproben halten fest, was die Behebung nicht verlieren darf.
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { baueIndizesAb } from './index-abbau-helfer.js';

const require = createRequire(import.meta.url);
const { createWorkflowFileSteps } = require('../../src/main/workflows/workflow-file-steps.js');
const { createRenameCascade } = require('../../src/main/documents/rename-cascade.js');
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { sucheVerweisZiel } = require('../../src/main/index/ziel-aufloesung.js');
const backlinks = require('../../src/main/backlinks.js');
const subpages = require('../../src/shared/subpages.js');
const { writePartLine } = require('../../src/shared/document-parts.js');
const { computeLinkRewrites } = require('../../src/shared/link-rewrite.js');
const { registerRenameIpc } = require('../../src/main/ipc/rename.js');
const indexAblage = require('../../src/main/index/store.js');
const {
  setPlatformForTests,
  isFilesystemCaseInsensitive,
} = require('../../src/shared/platform.js');
const { ohneBewegte } = require('../../src/shared/link-rewrite-pfad.js');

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
  vi.restoreAllMocks();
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
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-gleichnamig-')));
  wurzeln.push(root);
  const abs = (rel) => path.join(root, ...rel.split('/'));
  for (const [rel, inhalt] of Object.entries(dateien)) {
    fs.mkdirSync(path.dirname(abs(rel)), { recursive: true });
    fs.writeFileSync(abs(rel), inhalt, 'utf8');
  }

  // Ohne Bereich hat das Fenster keine Wurzel; der Suchraum ist dann der
  // Ordner der bewegten Datei mit zwei Ebenen darunter.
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

  return {
    abs,
    root,
    lu,
    kaskade,
    meldungen,
    meldung: () => meldungen.find((m) => m.kanal === 'linkUpdate:applied').daten,
    lies: (rel) => fs.readFileSync(abs(rel), 'utf8'),
    gibtEs: (rel) => fs.existsSync(abs(rel)),
    // Ruft einen registrierten Kanal des Umbenennens auf.
    async kanal(name, params) {
      const horcher = new Map();
      registerRenameIpc((k, f) => horcher.set(k, f), {
        ...deps,
        senderWindow: () => ({}),
        computeLinkUpdatePreview: lu.computeLinkUpdatePreview,
        areaOfWindow: () => (bereich ? { rootPath: bereich } : null),
        tForWindow: (_fenster, k) => k,
        eingriffsSchutz: null,
      });
      return horcher.get(name)({}, params);
    },
    // Dieselbe Folge wie im Kanal `file:rename`: die Datei samt Unterseiten
    // und eigenen Teilen.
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
    vorschau: (alt, neu) =>
      lu.computeLinkUpdatePreview({}, [{ from: abs(alt), to: abs(neu) }], abs(alt)),
    // Die Datei, die der Klick auf einen Wiki-Verweis öffnet, oder der Grund,
    // aus dem er keine öffnet.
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

// Die Wege, auf denen `A/<alt>.md` den Namen wechselt.
const UMBENENNEN = [
  ['Kanal file:rename', (w, alt, neu) => w.kanalUmbenennen(`A/${alt}.md`, `A/${neu}.md`)],
  ['Workflow rename', (w, alt, neu) => w.workflow('rename', `A/${alt}.md`, `${neu}.md`)],
];

// Je Schreibweise der Verweis vor und nach dem Umbenennen von `Protokoll` in
// `Neu`.
const SCHREIBWEISEN = [
  ['[[Protokoll]]', '[[Neu]]'],
  ['[[protokoll]]', '[[Neu]]'],
  ['[[Protokoll|Text]]', '[[Neu|Text]]'],
  ['[[Protokoll#Abschnitt]]', '[[Neu#Abschnitt]]'],
  ['![[Protokoll]]', '![[Neu]]'],
  ['[[Protokoll.md]]', '[[Neu.md]]'],
];

// Wo das Dateisystem Groß- und Kleinschreibung unterscheidet, findet das Öffnen
// `[[protokoll]]` nicht als Datei neben `Protokoll.md`, sondern allein über
// den Namen, und der ist hier mehrfach vergeben: Der Klick lässt wählen, der
// Verweis ist mehrdeutig und bleibt nach AK3 stehen. Wo es nicht unterscheidet,
// ist `protokoll.md` dieselbe Datei, und der Verweis zieht nach.
const KLEIN_IST_MEHRDEUTIG = !isFilesystemCaseInsensitive();

const DOKUMENT = (ort) => `# Protokoll ${ort}\n\n## Abschnitt\n\nText ${ort}\n`;

// Drei Dokumente gleichen Namens und je Ordner eine Quelle mit dem Verweis.
// `D` hat kein eigenes `Protokoll`: Der Verweis dort ist mehrdeutig.
function dreiGleichnamige(verweis = '[[Protokoll]]', weitere = {}) {
  return {
    'A/Protokoll.md': DOKUMENT('A'),
    'B/Protokoll.md': DOKUMENT('B'),
    'C/Protokoll.md': DOKUMENT('C'),
    'A/Quelle.md': `Siehe ${verweis}.\n`,
    'B/Quelle.md': `Siehe ${verweis}.\n`,
    'D/Quelle.md': `Siehe ${verweis}.\n`,
    ...weitere,
  };
}

describe('Vorbedingung: Welche Datei ein Verweis über den Namen öffnet', () => {
  it('öffnet die Datei im eigenen Ordner, sonst ist der Verweis mehrdeutig', async () => {
    const w = welt(dreiGleichnamige());
    expect(await w.geoeffnet('A/Quelle.md', 'Protokoll')).toBe('A/Protokoll.md');
    expect(await w.geoeffnet('B/Quelle.md', 'Protokoll')).toBe('B/Protokoll.md');
    expect(await w.geoeffnet('D/Quelle.md', 'Protokoll')).toBe('ambiguous');
  });
});

describe.each(UMBENENNEN)('Drei gleichnamige Dokumente, eines umbenennen (%s)', (_weg, um) => {
  it.each(SCHREIBWEISEN)(
    'Gegenprobe AK1: %s neben dem umbenannten Dokument zieht nach',
    async (verweis, danach) => {
      const w = welt(dreiGleichnamige(verweis));
      const mehrdeutig = KLEIN_IST_MEHRDEUTIG && verweis === '[[protokoll]]';
      if (mehrdeutig) expect(await w.geoeffnet('A/Quelle.md', 'protokoll')).toBe('ambiguous');
      await um(w, 'Protokoll', 'Neu');
      expect(w.gibtEs('A/Neu.md')).toBe(true);
      expect(w.gibtEs('A/Protokoll.md')).toBe(false);
      expect(w.lies('A/Quelle.md')).toBe(`Siehe ${mehrdeutig ? verweis : danach}.\n`);
    },
  );

  it.each(SCHREIBWEISEN)(
    'Fehlerbild AK2: %s neben einem anderen Dokument gleichen Namens bleibt stehen',
    async (verweis) => {
      const w = welt(dreiGleichnamige(verweis));
      await um(w, 'Protokoll', 'Neu');
      expect(w.gibtEs('B/Protokoll.md')).toBe(true);
      expect(w.lies('B/Quelle.md')).toBe(`Siehe ${verweis}.\n`);
    },
  );

  it.each(SCHREIBWEISEN)(
    'Fehlerbild AK3: %s ohne Dokument daneben ist mehrdeutig und bleibt stehen',
    async (verweis) => {
      const w = welt(dreiGleichnamige(verweis));
      await um(w, 'Protokoll', 'Neu');
      expect(w.lies('D/Quelle.md')).toBe(`Siehe ${verweis}.\n`);
    },
  );

  it('Gegenprobe: lässt die gleichnamigen Dokumente und ihren Inhalt unberührt', async () => {
    const w = welt(dreiGleichnamige());
    await um(w, 'Protokoll', 'Neu');
    expect(w.lies('A/Neu.md')).toBe(DOKUMENT('A'));
    expect(w.lies('B/Protokoll.md')).toBe(DOKUMENT('B'));
    expect(w.lies('C/Protokoll.md')).toBe(DOKUMENT('C'));
    expect(await w.geoeffnet('B/Quelle.md', 'Protokoll')).toBe('B/Protokoll.md');
  });
});

describe('Fehlerbild AK3: Das Ergebnis des Nachzugs nennt das Dokument mit dem mehrdeutigen Verweis', () => {
  it('Umbenennen von Hand: Zahl und erstes Dokument stehen im Ergebnis', async () => {
    const w = welt(dreiGleichnamige());
    const res = await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(res.linkUpdate.ohneIndex).toEqual({ anzahl: 1, erstes: w.abs('D/Quelle.md') });
    expect(res.linkUpdate.updated).toEqual([{ path: w.abs('A/Quelle.md'), count: 1 }]);
  });

  it('Workflow rename: die Wirkung des Schritts nennt es ebenso', async () => {
    const w = welt(dreiGleichnamige());
    const res = await w.workflow('rename', 'A/Protokoll.md', 'Neu.md');
    expect(res.effect.linkUpdate.ohneIndex).toEqual({ anzahl: 1, erstes: w.abs('D/Quelle.md') });
  });

  it('Fehlerbild: ohne mehrdeutigen Verweis trägt das Ergebnis keinen Hinweis, und der andere Verweis bleibt', async () => {
    const dateien = dreiGleichnamige();
    delete dateien['D/Quelle.md'];
    const w = welt(dateien);
    const res = await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(res.linkUpdate).not.toHaveProperty('ohneIndex');
    expect(w.lies('B/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
  });

  // Der Verweis in anderer Schreibung als der Dateiname, neben dem umbenannten
  // Dokument, bei mehrfach vergebenem Namen: Umbenennen und Klick folgen
  // derselben Regel. Wo der Klick wählen lässt, bleibt der Verweis stehen, und
  // sein Dokument steht im Hinweis; wo der Klick das Dokument öffnet, zieht er
  // nach, und es gibt keinen Hinweis.
  it.each([
    ['Umbenennen von Hand', (w) => w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md'), (r) => r],
    ['Workflow rename', (w) => w.workflow('rename', 'A/Protokoll.md', 'Neu.md'), (r) => r.effect],
  ])(
    '%s: der Verweis in anderer Schreibung steht im Hinweis, wo er stehen bleibt',
    async (_weg, um, ergebnis) => {
      const w = welt({
        'A/Protokoll.md': DOKUMENT('A'),
        'B/Protokoll.md': DOKUMENT('B'),
        'A/Quelle.md': 'Siehe [[protokoll]].\n',
      });
      const vorher = await w.geoeffnet('A/Quelle.md', 'protokoll');
      const { linkUpdate } = ergebnis(await um(w));
      if (KLEIN_IST_MEHRDEUTIG) {
        expect(vorher).toBe('ambiguous');
        expect(w.lies('A/Quelle.md')).toBe('Siehe [[protokoll]].\n');
        expect(linkUpdate.ohneIndex).toEqual({ anzahl: 1, erstes: w.abs('A/Quelle.md') });
      } else {
        // Das Öffnen nennt die Datei in der Schreibung des Verweises.
        expect(vorher.toLowerCase()).toBe('a/protokoll.md');
        expect(w.lies('A/Quelle.md')).toBe('Siehe [[Neu]].\n');
        expect(linkUpdate).not.toHaveProperty('ohneIndex');
      }
    },
  );
});

describe('AK4: Weitere Stellen und Schreibweisen', () => {
  it('Fehlerbild: ein Verweis im Kopf-Block neben dem anderen Dokument bleibt stehen', async () => {
    const kopf = '---\nthema: "[[Protokoll]]"\n---\nText\n';
    const w = welt(dreiGleichnamige('[[Protokoll]]', { 'A/Kopf.md': kopf, 'B/Kopf.md': kopf }));
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('B/Kopf.md')).toBe(kopf);
    expect(w.lies('A/Kopf.md')).toBe('---\nthema: "[[Neu]]"\n---\nText\n');
  });

  it('Fehlerbild: die Angabe doc= einer Canvas-Karte neben dem anderen Dokument bleibt stehen', async () => {
    const flaeche = (name) => `\`\`\`perspective-canvas\n!karte k1 x=0 y=0 doc="${name}"\n\`\`\`\n`;
    const w = welt(
      dreiGleichnamige('[[Protokoll]]', {
        'A/Flaeche.md': flaeche('Protokoll'),
        'B/Flaeche.md': flaeche('Protokoll'),
        'D/Flaeche.md': flaeche('Protokoll'),
      }),
    );
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('B/Flaeche.md')).toBe(flaeche('Protokoll'));
    expect(w.lies('D/Flaeche.md')).toBe(flaeche('Protokoll'));
    expect(w.lies('A/Flaeche.md')).toBe(flaeche('Neu'));
  });

  it('Fehlerbild: die Angabe abfrage= einer Dashboard-Kachel neben dem anderen Dokument bleibt stehen', async () => {
    const lage = (name) =>
      `\`\`\`perspective-dashboard\n!kachel liste titel="Offen" abfrage="${name}"\n\`\`\`\n`;
    const w = welt(
      dreiGleichnamige('[[Protokoll]]', {
        'A/Lage.md': lage('Protokoll'),
        'B/Lage.md': lage('Protokoll'),
        'D/Lage.md': lage('Protokoll'),
      }),
    );
    const res = await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(res.linkUpdate.ohneIndex).toEqual({ anzahl: 2, erstes: w.abs('D/Lage.md') });
    expect(w.lies('B/Lage.md')).toBe(lage('Protokoll'));
    expect(w.lies('D/Lage.md')).toBe(lage('Protokoll'));
    expect(w.lies('A/Lage.md')).toBe(lage('Neu'));
  });

  it('Fehlerbild: die Angabe table: eines Diagramm-Blocks neben dem anderen Dokument bleibt stehen', async () => {
    const diagramm = (name) =>
      `\`\`\`perspective-chart\ntype: bar\ntable: [[${name}#^umsatz]]\n\`\`\`\n`;
    const w = welt(
      dreiGleichnamige('[[Protokoll]]', {
        'A/Diagramm.md': diagramm('Protokoll'),
        'B/Diagramm.md': diagramm('Protokoll'),
        'D/Diagramm.md': diagramm('Protokoll'),
      }),
    );
    const res = await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(res.linkUpdate.ohneIndex).toEqual({ anzahl: 2, erstes: w.abs('D/Diagramm.md') });
    expect(w.lies('B/Diagramm.md')).toBe(diagramm('Protokoll'));
    expect(w.lies('D/Diagramm.md')).toBe(diagramm('Protokoll'));
    expect(w.lies('A/Diagramm.md')).toBe(diagramm('Neu'));
  });

  it('Gegenprobe: ein Markdown-Verweis nennt einen Ort und folgt ihm wie bisher', async () => {
    const w = welt(dreiGleichnamige('[Text](Protokoll.md)'));
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('A/Quelle.md')).toBe('Siehe [Text](Neu.md).\n');
    expect(w.lies('B/Quelle.md')).toBe('Siehe [Text](Protokoll.md).\n');
    expect(w.lies('D/Quelle.md')).toBe('Siehe [Text](Protokoll.md).\n');
  });

  it('Gegenprobe: ein Verweis mit Ordner aus einem dritten Ordner folgt wie bisher', async () => {
    const w = welt(dreiGleichnamige('[Text](../A/Protokoll.md) und [B](../B/Protokoll.md)'));
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('D/Quelle.md')).toBe('Siehe [Text](../A/Neu.md) und [B](../B/Protokoll.md).\n');
  });

  it('Fehlerbild: das zweite Dokument umbenennen lässt den Verweis neben dem ersten stehen', async () => {
    const w = welt(dreiGleichnamige());
    await w.kanalUmbenennen('B/Protokoll.md', 'B/Neu.md');
    expect(w.lies('B/Quelle.md')).toBe('Siehe [[Neu]].\n');
    expect(w.lies('A/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
    expect(w.lies('D/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
  });

  it('Fehlerbild: der Name unterscheidet sich nur in Groß- und Kleinschreibung', async () => {
    const w = welt({
      'A/Protokoll.md': DOKUMENT('A'),
      'B/protokoll.md': DOKUMENT('B'),
      'A/Quelle.md': 'Siehe [[Protokoll]] und [[protokoll]].\n',
      'B/Quelle.md': 'Siehe [[Protokoll]] und [[protokoll]].\n',
      'D/Quelle.md': 'Siehe [[Protokoll]] und [[protokoll]].\n',
    });
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('B/Quelle.md')).toBe('Siehe [[Protokoll]] und [[protokoll]].\n');
    expect(w.lies('D/Quelle.md')).toBe('Siehe [[Protokoll]] und [[protokoll]].\n');
    expect(w.lies('A/Quelle.md')).toBe(
      KLEIN_IST_MEHRDEUTIG ? 'Siehe [[Neu]] und [[protokoll]].\n' : 'Siehe [[Neu]] und [[Neu]].\n',
    );
  });
});

describe('AK4: Zweitnamen', () => {
  const mitZweitname = (name, ort) => `---\naliases: [${name}]\n---\n${DOKUMENT(ort)}`;

  it('Gegenprobe: ein Verweis über den Zweitnamen des umbenannten Dokuments bleibt und gilt weiter', async () => {
    const w = welt(
      dreiGleichnamige('[[Besprechung]]', { 'A/Protokoll.md': mitZweitname('Besprechung', 'A') }),
    );
    expect(await w.geoeffnet('D/Quelle.md', 'Besprechung')).toBe('A/Protokoll.md');
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('D/Quelle.md')).toBe('Siehe [[Besprechung]].\n');
    expect(w.lies('B/Quelle.md')).toBe('Siehe [[Besprechung]].\n');
  });

  it('Gegenprobe: heißt nur eine Datei so und trägt eine andere den Namen als Zweitnamen, zieht der Verweis nach', async () => {
    const w = welt({
      'A/Protokoll.md': DOKUMENT('A'),
      'B/Thema.md': mitZweitname('Protokoll', 'B'),
      'B/Quelle.md': 'Siehe [[Protokoll]].\n',
      'D/Quelle.md': 'Siehe [[Protokoll]].\n',
    });
    // Der Dateiname geht dem Zweitnamen vor.
    expect(await w.geoeffnet('B/Quelle.md', 'Protokoll')).toBe('A/Protokoll.md');
    const res = await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('B/Quelle.md')).toBe('Siehe [[Neu]].\n');
    expect(w.lies('D/Quelle.md')).toBe('Siehe [[Neu]].\n');
    expect(res.linkUpdate).not.toHaveProperty('ohneIndex');
  });

  it('Fehlerbild: zwei gleichnamige Dateien und ein Zweitname, der Verweis neben der zweiten bleibt', async () => {
    const w = welt(
      dreiGleichnamige('[[Protokoll]]', { 'D/Thema.md': mitZweitname('Protokoll', 'D') }),
    );
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('A/Quelle.md')).toBe('Siehe [[Neu]].\n');
    expect(w.lies('B/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
    expect(w.lies('D/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
  });
});

describe.each(UMBENENNEN)('AK4: Unterseiten-Baum mit mehreren Paaren (%s)', (_weg, um) => {
  // Beide Dokumente tragen Unterseite und Unterseite der Unterseite.
  const baum = (ort, kopf = DOKUMENT(ort)) => ({
    [`${ort}/Protokoll.md`]: kopf,
    [`${ort}/Protokoll∕Kind.md`]: `# Kind ${ort}\n\nZurück: [[..]]\n`,
    [`${ort}/Protokoll∕Kind∕Enkel.md`]: `# Enkel ${ort}\n`,
  });
  const VERWEISE = 'Siehe [[Protokoll]], [[Protokoll/Kind]] und [[Protokoll/Kind/Enkel]].\n';
  const dateien = () => ({
    ...baum('A', `${DOKUMENT('A')}\nUnterseite: [[/Kind]]\n`),
    ...baum('B', `${DOKUMENT('B')}\nUnterseite: [[/Kind]]\n`),
    'A/Quelle.md': VERWEISE,
    'B/Quelle.md': VERWEISE,
    'D/Quelle.md': VERWEISE,
  });

  it('Vorbedingung: der Verweis auf die Unterseite öffnet die im eigenen Ordner', async () => {
    const w = welt(dateien());
    expect(await w.geoeffnet('A/Quelle.md', 'Protokoll/Kind')).toBe('A/Protokoll∕Kind.md');
    expect(await w.geoeffnet('B/Quelle.md', 'Protokoll/Kind')).toBe('B/Protokoll∕Kind.md');
    expect(await w.geoeffnet('B/Protokoll.md', '/Kind')).toBe('B/Protokoll∕Kind.md');
  });

  it('Gegenprobe: die Datei zieht ihre Unterseiten mit, und die Verweise daneben folgen', async () => {
    const w = welt(dateien());
    await um(w, 'Protokoll', 'Neu');
    expect(w.gibtEs('A/Neu∕Kind.md')).toBe(true);
    expect(w.gibtEs('A/Neu∕Kind∕Enkel.md')).toBe(true);
    expect(w.lies('A/Quelle.md')).toBe('Siehe [[Neu]], [[Neu/Kind]] und [[Neu/Kind/Enkel]].\n');
    // Die relativen Formen im umbenannten Baum gelten weiter.
    expect(w.lies('A/Neu.md')).toBe(`${DOKUMENT('A')}\nUnterseite: [[/Kind]]\n`);
    expect(w.lies('A/Neu∕Kind.md')).toBe('# Kind A\n\nZurück: [[..]]\n');
  });

  it('Fehlerbild: die Verweise neben dem anderen Baum bleiben stehen', async () => {
    const w = welt(dateien());
    await um(w, 'Protokoll', 'Neu');
    expect(w.lies('B/Quelle.md')).toBe(VERWEISE);
    expect(w.gibtEs('B/Protokoll∕Kind∕Enkel.md')).toBe(true);
  });

  it('Fehlerbild: die relativen Verweise im anderen Baum bleiben stehen', async () => {
    const w = welt(dateien());
    await um(w, 'Protokoll', 'Neu');
    expect(w.lies('B/Protokoll.md')).toBe(`${DOKUMENT('B')}\nUnterseite: [[/Kind]]\n`);
    expect(w.lies('B/Protokoll∕Kind.md')).toBe('# Kind B\n\nZurück: [[..]]\n');
  });

  it('Fehlerbild: die mehrdeutigen Verweise aus dem dritten Ordner bleiben stehen', async () => {
    const w = welt(dateien());
    await um(w, 'Protokoll', 'Neu');
    expect(w.lies('D/Quelle.md')).toBe(VERWEISE);
  });
});

describe('AK4: Geteiltes Dokument mit Folge-Teil', () => {
  const TEIL = 'Protokoll\u2022part-00002.md';
  const kopf = (ort) => writePartLine(DOKUMENT(ort), { index: 1, base: 'Protokoll' }).text;
  const teil = (text) => writePartLine(text, { index: 2, base: 'Protokoll' }).text;
  const TEIL_TEXT = 'Zweiter Teil, siehe [[Protokoll]] und [[/Kind]].\n';
  const dateien = () => ({
    'A/Protokoll.md': kopf('A'),
    [`A/${TEIL}`]: teil(TEIL_TEXT),
    'A/Protokoll∕Kind.md': '# Kind A\n',
    'B/Protokoll.md': kopf('B'),
    [`B/${TEIL}`]: teil(TEIL_TEXT),
    'B/Protokoll∕Kind.md': '# Kind B\n',
    'A/Quelle.md': 'Siehe [[Protokoll]].\n',
    'B/Quelle.md': 'Siehe [[Protokoll]].\n',
  });

  it('Gegenprobe: der Folge-Teil des umbenannten Dokuments zieht mit und nach', async () => {
    const w = welt(dateien());
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.gibtEs('A/Neu\u2022part-00002.md')).toBe(true);
    expect(w.lies('A/Neu\u2022part-00002.md')).toContain('siehe [[Neu]] und [[/Kind]].');
    expect(w.lies('A/Quelle.md')).toBe('Siehe [[Neu]].\n');
  });

  it('Fehlerbild: der Folge-Teil des anderen Dokuments bleibt Zeichen für Zeichen stehen', async () => {
    const w = welt(dateien());
    const vorher = w.lies(`B/${TEIL}`);
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies(`B/${TEIL}`)).toBe(vorher);
    expect(w.lies('B/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
  });
});

describe('Vorschau und Meldung an offene Fenster', () => {
  // Ein ungespeicherter Stand im Fenster zieht mit der Auskunft der Meldung nach.
  const imFenster = (w, daten, rel, text) =>
    computeLinkRewrites(text, {
      renames: daten.renames,
      contextPath: w.abs(rel),
      bereichsWurzel: daten.bereichsWurzel,
      gleichnamige: daten.gleichnamige,
      oeffnet: daten.oeffnet,
    }).newContent;

  it('Fehlerbild: die Vorschau kündigt nur das Dokument an, dessen Verweis nachzieht', async () => {
    const w = welt(dreiGleichnamige());
    const vorschau = await w.vorschau('A/Protokoll.md', 'A/Neu.md');
    expect(vorschau).toEqual([{ path: w.abs('A/Quelle.md'), count: 1 }]);
  });

  it('Fehlerbild: die Vorschau über den Kanal nennt dasselbe', async () => {
    const w = welt(dreiGleichnamige());
    const antwort = await w.kanal('rename:linkUpdatePreview', {
      oldPath: w.abs('A/Protokoll.md'),
      newBasename: 'Neu',
    });
    expect(antwort).toEqual({ ok: true, items: [{ path: w.abs('A/Quelle.md'), count: 1 }] });
  });

  it('Fehlerbild: der ungespeicherte Stand neben dem anderen Dokument bleibt stehen', async () => {
    const w = welt(dreiGleichnamige());
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    const daten = w.meldung();
    expect(imFenster(w, daten, 'B/Quelle.md', 'Entwurf [[Protokoll]]\n')).toBe(
      'Entwurf [[Protokoll]]\n',
    );
    expect(imFenster(w, daten, 'D/Quelle.md', 'Entwurf [[Protokoll]]\n')).toBe(
      'Entwurf [[Protokoll]]\n',
    );
    expect(imFenster(w, daten, 'A/Quelle.md', 'Entwurf [[Protokoll]]\n')).toBe('Entwurf [[Neu]]\n');
  });

  it('Fehlerbild: die Fenster-Funktion lässt den ungespeicherten Reiter neben dem anderen Dokument stehen', async () => {
    const w = welt(dreiGleichnamige());
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    const { state } = await import('../../src/renderer/modules/app/app-state.js');
    const { handleLinkUpdateApplied } =
      await import('../../src/renderer/modules/views/link-update.js');
    const neben = { path: w.abs('A/Quelle.md'), dirty: true, content: 'Entwurf [[Protokoll]]\n' };
    const fremd = { path: w.abs('B/Quelle.md'), dirty: true, content: 'Entwurf [[Protokoll]]\n' };
    // Die Reiter liegen nicht vorn; ihr Stand wird dann unmittelbar ersetzt.
    state.panes = [{ tabs: [neben, fremd], activeIndex: 2 }];
    try {
      await handleLinkUpdateApplied(w.meldung());
      expect(fremd.content).toBe('Entwurf [[Protokoll]]\n');
      expect(neben.content).toBe('Entwurf [[Neu]]\n');
    } finally {
      state.panes = [];
    }
  });

  it('die Meldung nennt die gleichnamigen Dokumente und was der Verweis öffnete', async () => {
    const w = welt(dreiGleichnamige());
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    const daten = w.meldung();
    expect(daten.oeffnet).toEqual([[w.abs('A/Quelle.md'), 'Protokoll', w.abs('A/Protokoll.md')]]);
    expect([...daten.gleichnamige].sort()).toEqual([
      w.abs('B/Protokoll.md'),
      w.abs('C/Protokoll.md'),
    ]);
  });
});

describe('Ohne Bereich: Suchraum ist der Ordner der Datei', () => {
  it('Fehlerbild: der Verweis neben dem gleichnamigen Dokument im Unterordner bleibt stehen', async () => {
    const w = welt(
      {
        'A/Protokoll.md': DOKUMENT('A'),
        'A/U/Protokoll.md': DOKUMENT('U'),
        'A/Quelle.md': 'Siehe [[Protokoll]].\n',
        'A/U/Quelle.md': 'Siehe [[Protokoll]].\n',
      },
      { bereich: false },
    );
    expect(await w.geoeffnet('A/U/Quelle.md', 'Protokoll')).toBe('A/U/Protokoll.md');
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('A/U/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
    expect(w.lies('A/Quelle.md')).toBe('Siehe [[Neu]].\n');
  });

  // Ohne Bereich reicht der Index eines Dokuments zwei Ebenen unter seinen
  // Ordner. Ein Dokument am Rand des Suchraums öffnet deshalb eine Datei, die
  // tiefer liegt, als der Nachzug nach Dokumenten sucht.
  it('Fehlerbild: das gleichnamige Dokument liegt tiefer als der Suchraum des Nachzugs', async () => {
    const w = welt(
      {
        'A/Protokoll.md': DOKUMENT('A'),
        'A/U/V/Quelle.md': 'Siehe [[Protokoll]].\n',
        'A/U/V/W/X/Protokoll.md': DOKUMENT('X'),
        'A/Quelle.md': 'Siehe [[Protokoll]].\n',
      },
      { bereich: false },
    );
    expect(await w.geoeffnet('A/U/V/Quelle.md', 'Protokoll')).toBe('A/U/V/W/X/Protokoll.md');
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('A/U/V/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
    expect(w.lies('A/Quelle.md')).toBe('Siehe [[Neu]].\n');
  });
});

describe('Index im Aufbau: Verweise auf einen mehrfach vergebenen Namen bleiben stehen', () => {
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

  it('Fehlerbild: kein Verweis über den Namen zieht nach, und das Ergebnis nennt die Dokumente', async () => {
    const w = welt(dreiGleichnamige());
    indexImAufbau();
    const res = await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('B/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
    expect(w.lies('D/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
    expect(w.lies('A/Quelle.md')).toBe('Siehe [[Protokoll]].\n');
    expect(res.linkUpdate.ohneIndex).toEqual({ anzahl: 3, erstes: w.abs('A/Quelle.md') });
  });

  it('Gegenprobe AK5: ein einmaliger Name braucht den Index nicht und zieht nach', async () => {
    const w = welt({
      'A/Protokoll.md': DOKUMENT('A'),
      'A/Quelle.md': 'Siehe [[Protokoll]].\n',
      'D/Quelle.md': 'Siehe [[Protokoll]].\n',
    });
    indexImAufbau();
    const res = await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('A/Quelle.md')).toBe('Siehe [[Neu]].\n');
    expect(w.lies('D/Quelle.md')).toBe('Siehe [[Neu]].\n');
    expect(res.linkUpdate).not.toHaveProperty('ohneIndex');
    expect(backlinks.zielImIndex).not.toHaveBeenCalled();
  });
});

// Befund 3 des Gegenlesens: Scheiterte die Auskunft des Öffnens für ein
// Dokument, blieben seine Verweise stehen, und der Bericht schwieg darüber.
// Scheitert die Auskunft als Ganzes, schweigt der Bericht weiterhin.
describe('Auskunft des Öffnens scheitert: Verweise bleiben stehen, und das Ergebnis nennt es', () => {
  function auskunftScheitert() {
    vi.spyOn(backlinks, 'zielImIndex').mockImplementation(() => {
      throw new Error('gestellter Fehler der Auskunft');
    });
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    return fehler;
  }

  it('Fehlerbild: kein Verweis über den Namen zieht nach, und das Ergebnis nennt die Dokumente', async () => {
    const w = welt(dreiGleichnamige());
    const fehler = auskunftScheitert();
    const res = await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.gibtEs('A/Neu.md')).toBe(true);
    for (const quelle of ['A/Quelle.md', 'B/Quelle.md', 'D/Quelle.md']) {
      expect(w.lies(quelle)).toBe('Siehe [[Protokoll]].\n');
    }
    expect(res.linkUpdate.ohneIndex).toEqual({ anzahl: 3, erstes: w.abs('A/Quelle.md') });
    // Eine Protokoll-Zeile je Lauf, mit Zahl und erstem Dokument.
    expect(fehler).toHaveBeenCalledTimes(1);
    expect(fehler.mock.calls[0].slice(1)).toEqual([
      3,
      'Datei(en), zuerst',
      w.abs('A/Quelle.md'),
      'gestellter Fehler der Auskunft',
    ]);
  });

  it('Gegenprobe AK5: ein einmaliger Name stellt keine Frage und zieht nach', async () => {
    const w = welt({
      'A/Protokoll.md': DOKUMENT('A'),
      'D/Quelle.md': 'Siehe [[Protokoll]].\n',
    });
    auskunftScheitert();
    const res = await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('D/Quelle.md')).toBe('Siehe [[Neu]].\n');
    expect(res.linkUpdate).not.toHaveProperty('ohneIndex');
  });
});

describe.each(UMBENENNEN)('Gegenprobe AK5: Der Name kommt nur einmal vor (%s)', (_weg, um) => {
  it.each(SCHREIBWEISEN)('%s zieht in jedem Ordner nach wie bisher', async (verweis, danach) => {
    const w = welt({
      'A/Protokoll.md': DOKUMENT('A'),
      'B/Anderes.md': DOKUMENT('B'),
      'A/Quelle.md': `Siehe ${verweis}.\n`,
      'B/Quelle.md': `Siehe ${verweis}.\n`,
      'D/Quelle.md': `Siehe ${verweis}.\n`,
    });
    await um(w, 'Protokoll', 'Neu');
    for (const quelle of ['A/Quelle.md', 'B/Quelle.md', 'D/Quelle.md']) {
      expect(w.lies(quelle)).toBe(`Siehe ${danach}.\n`);
    }
  });
});

describe('Gegenprobe AK5: Ein einmaliger Name stellt keine Frage', () => {
  it('die Auskunft des Öffnens entsteht nicht, und die Meldung bleibt ohne sie', async () => {
    const w = welt({
      'A/Protokoll.md': DOKUMENT('A'),
      'B/Anderes.md': DOKUMENT('B'),
      'B/Quelle.md': 'Siehe [[Protokoll]].\n',
    });
    const auskunft = await w.lu.oeffnenAuskunft(
      {},
      [{ from: w.abs('A/Protokoll.md'), to: w.abs('A/Neu.md') }],
      w.abs('A/Protokoll.md'),
    );
    expect(auskunft).toBeNull();
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(Object.keys(w.meldung()).sort()).toEqual(['failed', 'renames', 'updated']);
  });

  it('ein gleichnamiges Bild macht den Namen des Dokuments nicht mehrfach', async () => {
    const w = welt({
      'A/Protokoll.md': DOKUMENT('A'),
      'P/protokoll.png': 'bild',
      'B/Quelle.md': 'Siehe [[Protokoll]].\n',
    });
    await w.kanalUmbenennen('A/Protokoll.md', 'A/Neu.md');
    expect(w.lies('B/Quelle.md')).toBe('Siehe [[Neu]].\n');
    expect(Object.keys(w.meldung()).sort()).toEqual(['failed', 'renames', 'updated']);
  });

  it('reines Verschieben in einen anderen Ordner lässt die Verweise über den Namen stehen', async () => {
    const w = welt(dreiGleichnamige());
    await w.workflow('move', 'A/Protokoll.md', 'Archiv');
    expect(w.gibtEs('Archiv/Protokoll.md')).toBe(true);
    for (const quelle of ['A/Quelle.md', 'B/Quelle.md', 'D/Quelle.md']) {
      expect(w.lies(quelle)).toBe('Siehe [[Protokoll]].\n');
    }
  });
});

// Befund 1 des Gegenlesens: Wo das Dateisystem Groß- und Kleinschreibung
// unterscheidet, sind `A/Protokoll.md` und `A/protokoll.md` zwei Dokumente
// im selben Ordner. Der Filter der gleichnamigen Dateien verglich die Pfade
// klein geschrieben, hielt das zweite für den alten Pfad des ersten und ließ
// den Verweis darauf ungefragt nachziehen.
describe('Zwei Dokumente im selben Ordner, verschieden nur in Groß- und Kleinschreibung', () => {
  afterEach(() => setPlatformForTests(undefined));

  const paar = (von, nach) => [{ from: `/b/A/${von}`, to: `/b/A/${nach}` }];

  it('Fehlerbild: unter Linux ist das zweite Dokument ein gleichnamiges anderes, vor und nach der Bewegung', () => {
    setPlatformForTests('linux');
    const um = paar('Protokoll.md', 'Neu.md');
    expect(ohneBewegte(['/b/A/Protokoll.md', '/b/A/protokoll.md'], um, isMarkdownPath)).toEqual([
      '/b/A/protokoll.md',
    ]);
    expect(ohneBewegte(['/b/A/Neu.md', '/b/A/protokoll.md'], um, isMarkdownPath)).toEqual([
      '/b/A/protokoll.md',
    ]);
  });

  it('Gegenprobe: unter Windows ist es dieselbe Datei', () => {
    setPlatformForTests('win32');
    const um = paar('Protokoll.md', 'Neu.md');
    expect(ohneBewegte(['/b/A/protokoll.md'], um, isMarkdownPath)).toEqual([]);
    expect(ohneBewegte(['/b/B/protokoll.md'], um, isMarkdownPath)).toEqual(['/b/B/protokoll.md']);
  });

  it.each(['linux', 'win32'])(
    'Gegenprobe: der Wechsel allein der Schreibung macht das Dokument nicht gleichnamig (%s)',
    (plattform) => {
      setPlatformForTests(plattform);
      const um = paar('Protokoll.md', 'protokoll.md');
      expect(ohneBewegte(['/b/A/Protokoll.md'], um, isMarkdownPath)).toEqual([]);
      expect(ohneBewegte(['/b/A/protokoll.md'], um, isMarkdownPath)).toEqual([]);
    },
  );

  // Runde 2 des Gegenlesens: Der Vergleich als Datei ließ eine Datei ohne
  // Markdown-Endung, die unter Linux allein ihre Schreibung wechselt, nach der
  // Bewegung als ihr eigenes gleichnamiges Gegenstück gelten.
  const bild = (von, nach) => [{ from: `/b/P/${von}`, to: `/b/${nach}` }];

  it.each(['linux', 'win32'])(
    'Fehlerbild: der Wechsel allein der Schreibung macht ein Bild nicht gleichnamig (%s)',
    (plattform) => {
      setPlatformForTests(plattform);
      const um = bild('bild.png', 'P/Bild.png');
      expect(ohneBewegte(['/b/P/bild.png'], um, isMarkdownPath)).toEqual([]);
      expect(ohneBewegte(['/b/P/Bild.png'], um, isMarkdownPath)).toEqual([]);
      expect(ohneBewegte(['/b/Q/bild.png'], um, isMarkdownPath)).toEqual(['/b/Q/bild.png']);
    },
  );

  it('Gegenprobe: unter Linux ist ein Bild in anderer Schreibung daneben eine andere Datei', () => {
    setPlatformForTests('linux');
    const um = bild('bild.png', 'P/foto.png');
    expect(ohneBewegte(['/b/P/bild.png', '/b/P/Bild.png'], um, isMarkdownPath)).toEqual([
      '/b/P/Bild.png',
    ]);
  });

  it.each(['linux', 'win32'])(
    'Gegenprobe: ein verschobenes Bild zählt am neuen Ort wie bisher mit (%s)',
    (plattform) => {
      setPlatformForTests(plattform);
      const um = bild('bild.png', 'Q/bild.png');
      expect(ohneBewegte(['/b/Q/bild.png'], um, isMarkdownPath)).toEqual(['/b/Q/bild.png']);
    },
  );

  // An echten Dateien geht der Fall nur, wo beide nebeneinander liegen können;
  // unter Windows ist er übersprungen und läuft im Linux-Container.
  describe.skipIf(isFilesystemCaseInsensitive())('an echten Dateien', () => {
    const dateien = () => ({
      'A/Protokoll.md': DOKUMENT('A'),
      'A/protokoll.md': DOKUMENT('a'),
      'A/Quelle.md': 'Siehe [[Protokoll]] und [[protokoll]].\n',
      'D/Quelle.md': 'Siehe [[Protokoll]] und [[protokoll]].\n',
    });

    it('Vorbedingung: neben den beiden öffnet jede Schreibung ihre Datei', async () => {
      const w = welt(dateien());
      expect(await w.geoeffnet('A/Quelle.md', 'Protokoll')).toBe('A/Protokoll.md');
      expect(await w.geoeffnet('A/Quelle.md', 'protokoll')).toBe('A/protokoll.md');
      expect(await w.geoeffnet('D/Quelle.md', 'Protokoll')).toBe('ambiguous');
    });

    it.each(UMBENENNEN)(
      'Fehlerbild: der Verweis auf das zweite Dokument bleibt stehen (%s)',
      async (_weg, um) => {
        const w = welt(dateien());
        await um(w, 'Protokoll', 'Neu');
        expect(w.gibtEs('A/Neu.md')).toBe(true);
        expect(w.gibtEs('A/protokoll.md')).toBe(true);
        expect(w.lies('A/Quelle.md')).toBe('Siehe [[Neu]] und [[protokoll]].\n');
        expect(w.lies('D/Quelle.md')).toBe('Siehe [[Protokoll]] und [[protokoll]].\n');
        expect(await w.geoeffnet('A/Quelle.md', 'protokoll')).toBe('A/protokoll.md');
      },
    );
  });
});
