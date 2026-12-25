// @vitest-environment jsdom
// Bleibt ein großes Dokument nach einem Workflow ungeteilt, weil kein
// Schnittpunkt vorliegt oder eine fremde Datei im Weg steht, erfährt der
// Anwender Dokument und Grund, in der Statusleiste und im Journal des Laufs.
//
// Gemessen wird die ganze Kette: Start im Fenster, echte Kanäle des
// Hauptprozesses am echten Dateisystem, Begleitdatei, erneutes Lesen mit neu
// angemeldeten Kanälen und Zeile der Seite «Workflow-Läufe». Einzelne Stationen
// zu prüfen genügt nicht: Das Journal durchläuft mehrere Filter, die jedes
// unbekannte Feld still verwerfen. Wie Texte und Feld im Journal heißen, legt
// kein Fall fest; gesucht werden der Dateiname und ein Unterschied zur Zeile
// ohne Grund. Attrappen sind Statusleiste, Dialoge und Fenster-Handgriffe.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

const showStatusbarHint = vi.fn();
vi.mock('../../../src/renderer/modules/extensions/extension-lifecycle.js', () => ({
  isExtensionActive: () => true,
}));
vi.mock('../../../src/renderer/modules/templates.js', () => ({
  collectAnswers: async () => ({}),
  folderDisplayFor: () => '',
  templateDocumentContext: () => ({ file: '', area: 'Bereich' }),
}));
vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (...a) => showStatusbarHint(...a),
}));
vi.mock('../../../src/renderer/modules/workflows/workflow-window.js', () => ({
  bestaetigeLoeschZiele: async () => true,
  frageJaNein: async () => true,
  schliesseVorDemLoeschen: async () => true,
  flushPendingBuffers: async () => {},
  runWindowAction: async (a) => ({ ok: true, line: a.line, keyword: a.keyword, effect: {} }),
}));
vi.mock('../../../src/renderer/modules/workflows/workflow-folder-list.js', () => ({
  getWorkflowFolderList: async () => ({ workflows: [] }),
}));
vi.mock('../../../src/renderer/modules/task-query-actions.js', () => ({ findOpenTab: () => null }));
vi.mock('../../../src/renderer/modules/editor/editor.js', () => ({ paneEditors: [] }));
vi.mock('../../../src/renderer/modules/app/app-state.js', () => ({
  state: { panes: [{ activeIndex: 5, tabs: [] }], areaPath: 'C:/b' },
  activeTab: () => null,
}));

const require = createRequire(import.meta.url);
const { registerWorkflowsIpc } = require('../../../src/main/ipc/workflows.js');
const { planeTeilung } = require('../../../src/main/documents/document-parts-io.js');
const { schwelleFuer, byteLength } = require('../../../src/shared/document-split.js');
const { PART_SEP, PART_INFIX, readPartLine } = require('../../../src/shared/document-parts.js');
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const { initWorkflowStart, starteWorkflow } =
  await import('../../../src/renderer/modules/workflows/workflow-start.js');
const { journalAufklapper } =
  await import('../../../src/renderer/modules/workflows/workflow-laeufe-spalten.js');

const lies = (p) => fs.readFileSync(p, 'utf8');
const FREMD = 'Eine fremde Notiz des Anwenders.\n';
const ANHAENGEN = 'append "Gross.md" from-section "Notiz"';
const ZEILE = `${'x'.repeat(99)}\n`;
const OHNE_UEBERSCHRIFT = ZEILE.repeat(12000);
const MIT_UEBERSCHRIFT = `${ZEILE.repeat(6000)}# Anhang\n${ZEILE.repeat(6000)}`;

// Eine Tabellen-Datei der Datenbank mit `anzahl` Datensätzen zu rund 1 KB
// (Vorbild test/unit/workflow-geteilte-dokumente.test.js).
function tabelle(anzahl) {
  const zeilen = ['---', 'db-table:', '  fields:', '    - name: name', '    - name: text', '---'];
  zeilen.push('', '```perspective-records');
  for (let i = 1; i <= anzahl; i++) {
    zeilen.push(`|- id="r-${String(i).padStart(5, '0')}"`, `| Name ${i}`, `| ${'x'.repeat(1000)}`);
  }
  zeilen.push('```', '');
  return zeilen.join('\n');
}
const TABELLE = tabelle(1200);
// Ein einziger Datensatz über der Schwelle der Ablage: kein Schnittpunkt.
const TABELLE_EIN_SATZ = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: name',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  `| ${'x'.repeat(900000)}`,
  '```',
  '',
].join('\n');

let root;
let schrittAntworten;
// Die Statusleiste zeigt mehrere Hinweise nacheinander, jeden acht Sekunden.
// Die Wartezeit dazwischen läuft hier nicht ab: Ihre Zeitgeber werden gesammelt
// und von Hand ausgelöst.
let folgeHinweise;
let zeitgeber;
const naechsterHinweis = () => folgeHinweise.shift()();

// Frisch angemeldete Kanäle ohne gemeinsamen Zustand, wie nach einem Neustart.
function kanaele() {
  const map = new Map();
  const fenster = { id: 'Fenster' };
  registerWorkflowsIpc((kanal, fn) => map.set(kanal, fn), {
    senderWindow: () => fenster,
    areaOfWindow: () => ({ rootPath: root, name: 'B' }),
    windows: new Map(),
    backlinks: {
      bufferTextFor: () => null,
      bufferOwnerFor: () => null,
      workflowFilesFor: () => ({
        status: 'ready',
        wurzel: root,
        dateien: [{ absPath: path.join(root, 'Ablauf.md'), relPath: 'Ablauf.md' }],
      }),
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    broadcast: () => {},
    resolveHistoryFor: async () => ({ effective: false }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
    mddSuspendedPaths: new Set(),
    mddKeyOf: (p) => p.toLowerCase(),
    notifyMddDefect: () => {},
  });
  return (kanal, nutzlast) => map.get(kanal)({ sender: { id: 1 } }, nutzlast);
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-wf-ungeteilt-'));
  schrittAntworten = [];
  showStatusbarHint.mockReset();
  folgeHinweise = [];
  const echt = globalThis.setTimeout;
  zeitgeber = vi
    .spyOn(globalThis, 'setTimeout')
    .mockImplementation((fn, ms, ...rest) =>
      ms === 8000 ? folgeHinweise.push(fn) : echt(fn, ms, ...rest),
    );
  const rufe = kanaele();
  Object.assign(window.api, {
    dirname: (p) => path.dirname(p),
    readFile: async (p) => ({ ok: true, content: lies(p) }),
    workflowStep: async (workflowPath, step) => {
      const antwort = await rufe('workflow:step', { workflowPath, step });
      schrittAntworten.push(antwort);
      return antwort;
    },
    workflowRecordRun: (workflowPath, run) => rufe('workflow:recordRun', { workflowPath, run }),
  });
  initWorkflowStart({ executeCommand: () => true, runMacro: async () => ({ ok: true }) });
});

afterEach(() => {
  while (folgeHinweise.length > 0) naechsterHinweis();
  zeitgeber.mockRestore();
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

// Legt die Dateien an, startet den Workflow und liest den Lauf-Stand danach mit
// neu angemeldeten Kanälen.
async function laufe(dateien, ...zeilen) {
  for (const [name, text] of Object.entries(dateien)) fs.writeFileSync(path.join(root, name), text);
  const ablauf = path.join(root, 'Ablauf.md');
  const kopf = ['---', 'workflow: true', 'name: Ablauf', '---', '', '```workflow'];
  const text = [...kopf, ...zeilen, '```', '', '## Notiz', '', 'Neuer Eintrag.', ''].join('\n');
  fs.writeFileSync(ablauf, text);
  const ok = await starteWorkflow({ path: ablauf, text });
  const antwort = await kanaele()('workflow:runs');
  const eintrag = antwort.workflows[0];
  const tabelle = journalAufklapper(document.createElement('td'), eintrag, 5);
  return {
    ok,
    lauf: eintrag.lastRun,
    seite: [...tabelle.querySelectorAll('li')].map((li) => li.textContent),
  };
}
const hinweise = () =>
  showStatusbarHint.mock.calls.map(([key, opts]) => (opts && opts.text) ?? i18n.t(key));
const ohneGrund = (zeile, name = 'Gross.md') => `Zeile ${zeile}: append – ${name}`;
const planVon = async (name) => {
  const pfad = path.join(root, name);
  return planeTeilung(pfad, lies(pfad), { base: path.parse(name).name, bestand: [] });
};

// Der Name des ersten Folgeteils, den die Teilung von `Gross.md` mit diesem
// Inhalt anlegte, aus der Planung ohne fremde Datei ermittelt.
async function folgeteilVon(inhalt) {
  const plan = await planeTeilung(path.join(root, 'Gross.md'), inhalt, {
    base: 'Gross',
    bestand: [],
  });
  expect(plan.geteilt).toBe(true);
  const name = `${plan.teile[1].basename}.md`;
  expect(name).toContain(`${PART_SEP}${PART_INFIX}`);
  return name;
}
// `Gross.md` mit diesem Inhalt neben einer fremden Datei unter dem Namen
// seines ersten Folgeteils.
async function nebenFremderDatei(inhalt) {
  return { 'Gross.md': inhalt, [await folgeteilVon(inhalt)]: FREMD };
}

const LAGEN = [
  ['kein-schnittpunkt', 'keine Überschrift', async () => ({ 'Gross.md': OHNE_UEBERSCHRIFT })],
  [
    'kein-schnittpunkt',
    'Tabellen-Datei aus einem einzigen Datensatz',
    async () => ({ 'Gross.md': TABELLE_EIN_SATZ }),
  ],
  ['fremde-datei', 'Tabellen-Datei, fremde Datei im Weg', async () => nebenFremderDatei(TABELLE)],
];

for (const [grund, titel, lage] of LAGEN) {
  describe(`Großes Dokument bleibt ungeteilt: ${titel}`, () => {
    let dateien;
    beforeEach(async () => {
      dateien = await lage();
    });

    it('Gegenprobe: ungeteilt geschrieben, Lauf erfolgreich, die Planung kennt den Grund', async () => {
      const { ok, lauf } = await laufe(dateien, ANHAENGEN);
      expect(ok).toBe(true);
      expect(lauf.status).toBe('ok');
      const danach = lies(path.join(root, 'Gross.md'));
      expect(byteLength(danach)).toBeGreaterThan(schwelleFuer(danach));
      expect(danach.trimEnd().endsWith('Neuer Eintrag.')).toBe(true);
      expect(readPartLine(danach)).toBeNull();
      for (const [name, text] of Object.entries(dateien)) {
        if (name !== 'Gross.md') expect(lies(path.join(root, name))).toBe(text);
      }
      expect(fs.readdirSync(root).sort()).toEqual(
        ['Ablauf.md', 'Ablauf.mdd', ...Object.keys(dateien)].sort(),
      );
      expect((await planVon('Gross.md')).grund).toBe(grund);
    });

    it('die Wirkung des Schritts trägt den Grund', async () => {
      await laufe(dateien, ANHAENGEN);
      expect(schrittAntworten[0]).toMatchObject({
        ok: true,
        effect: { kind: 'edited', hinweis: grund },
      });
    });

    it('die Statusleiste nennt das Dokument', async () => {
      await laufe(dateien, ANHAENGEN);
      expect(hinweise()).toEqual([expect.stringContaining('Gross.md')]);
    });

    it('zwei Schritte am selben Dokument: ein Hinweis', async () => {
      await laufe(dateien, ANHAENGEN, ANHAENGEN);
      expect(schrittAntworten).toHaveLength(2);
      expect(hinweise()).toHaveLength(1);
    });

    it('das Journal nennt ihn nach einem Neustart, in Begleitdatei und Seite', async () => {
      const { lauf, seite } = await laufe(dateien, ANHAENGEN);
      expect.soft(lies(path.join(root, 'Ablauf.mdd'))).toContain(grund);
      expect.soft(Object.values(lauf.journal[0])).toContain(grund);
      expect.soft(seite).toHaveLength(1);
      expect.soft(seite[0]).toContain('Gross.md');
      expect.soft(seite[0]).not.toBe(ohneGrund(7));
    });
  });
}

describe('Kein Hinweis', () => {
  const LEISE = {
    'Dokument unter der Schwelle': ZEILE.repeat(10),
    'großes Dokument mit zulässigem Schnittpunkt': MIT_UEBERSCHRIFT,
  };
  for (const [titel, inhalt] of Object.entries(LEISE)) {
    it(titel, async () => {
      const { ok, lauf, seite } = await laufe({ 'Gross.md': inhalt }, ANHAENGEN);
      expect(ok).toBe(true);
      expect(hinweise()).toEqual([]);
      expect(lauf.journal).toEqual([{ line: 7, command: 'append', path: 'Gross.md' }]);
      expect(seite).toEqual([ohneGrund(7)]);
      expect(fs.readdirSync(root).sort()).toEqual(['Ablauf.md', 'Ablauf.mdd', 'Gross.md']);
    });
  }
});

describe('Kein Hinweis neben einer fremden Datei', () => {
  // Ein gewöhnliches Dokument teilt ein Workflow beim ersten Mal nie; die
  // fremde Datei verhindert hier nichts.
  it('gewöhnliches großes Dokument mit zulässigem Schnittpunkt', async () => {
    const dateien = await nebenFremderDatei(MIT_UEBERSCHRIFT);
    const { ok, lauf, seite } = await laufe(dateien, ANHAENGEN);
    expect(ok).toBe(true);
    expect((await planVon('Gross.md')).grund).toBe('fremde-datei');
    expect(schrittAntworten[0].effect).toEqual({
      kind: 'edited',
      paths: [path.join(root, 'Gross.md')],
      via: 'disk',
    });
    expect(hinweise()).toEqual([]);
    expect(lauf.journal).toEqual([{ line: 7, command: 'append', path: 'Gross.md' }]);
    expect(seite).toEqual([ohneGrund(7)]);
    expect(lies(path.join(root, 'Ablauf.mdd'))).not.toContain('fremde-datei');
  });
});

describe('Zwei große Dokumente in einem Lauf', () => {
  it('jedes bekommt seinen Hinweis', async () => {
    await laufe(
      { 'Gross.md': OHNE_UEBERSCHRIFT, 'Lang.md': OHNE_UEBERSCHRIFT },
      ANHAENGEN,
      'append "Lang.md" from-section "Notiz"',
    );
    // Nacheinander: erst das eine Dokument, nach dessen Dauer das andere.
    expect(hinweise()).toEqual([expect.stringContaining('Gross.md')]);
    naechsterHinweis();
    expect(hinweise()).toEqual([
      expect.stringContaining('Gross.md'),
      expect.stringContaining('Lang.md'),
    ]);
    expect(showStatusbarHint.mock.calls.map(([, opts]) => opts.duration)).toEqual([8000, 8000]);
    naechsterHinweis();
    expect(hinweise()).toHaveLength(2);
  });

  it('ein zweiter Lauf nennt dasselbe Dokument wieder', async () => {
    await laufe({ 'Gross.md': OHNE_UEBERSCHRIFT }, ANHAENGEN);
    naechsterHinweis();
    await laufe({}, ANHAENGEN);
    expect(hinweise()).toHaveLength(2);
  });
});

describe('Der Grund im Journal ist eine geschlossene Liste', () => {
  it('ein unbekannter Wert in der Begleitdatei wird beim Lesen verworfen', async () => {
    await laufe({ 'Gross.md': OHNE_UEBERSCHRIFT }, ANHAENGEN);
    const begleit = path.join(root, 'Ablauf.mdd');
    const fremd = 'C:/geheim/pfad.md';
    expect(lies(begleit)).toContain('"kein-schnittpunkt"');
    fs.writeFileSync(begleit, lies(begleit).replace('"kein-schnittpunkt"', JSON.stringify(fremd)));
    const eintrag = (await kanaele()('workflow:runs')).workflows[0];
    expect(eintrag.lastRun.journal).toEqual([{ line: 7, command: 'append', path: 'Gross.md' }]);
    const tabelle = journalAufklapper(document.createElement('td'), eintrag, 5);
    expect([...tabelle.querySelectorAll('li')].map((li) => li.textContent)).toEqual([ohneGrund(7)]);
  });

  it('ein unbekannter Wert aus dem Fenster gelangt nicht in die Begleitdatei', async () => {
    fs.writeFileSync(path.join(root, 'Gross.md'), 'Text\n');
    const ablauf = path.join(root, 'Ablauf.md');
    fs.writeFileSync(ablauf, '---\nworkflow: true\nname: Ablauf\n---\n');
    const zeile = { line: 7, command: 'append', path: path.join(root, 'Gross.md') };
    const antwort = await kanaele()('workflow:recordRun', {
      workflowPath: ablauf,
      run: {
        status: 'ok',
        startedAt: Date.now(),
        journal: [{ ...zeile, hinweis: 'frei erfunden' }],
      },
    });
    expect(antwort).toMatchObject({ ok: true });
    expect(lies(path.join(root, 'Ablauf.mdd'))).not.toContain('frei erfunden');
    const eintrag = (await kanaele()('workflow:runs')).workflows[0];
    expect(eintrag.lastRun.journal).toEqual([{ line: 7, command: 'append', path: 'Gross.md' }]);
  });

  it('die Seite nennt den Grund in Worten, nicht als Kennung', async () => {
    const { seite } = await laufe({ 'Gross.md': OHNE_UEBERSCHRIFT }, ANHAENGEN);
    expect(seite).toEqual([
      `${ohneGrund(7)} (${i18n.t('workflow.seite.journal.ungeteilt.keinSchnittpunkt')})`,
    ]);
    expect(seite[0]).not.toContain('kein-schnittpunkt');
  });
});
