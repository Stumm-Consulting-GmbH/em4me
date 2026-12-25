// 4T-002422 (Epic 3E-000366, Story 4S-001133): Die Kanäle der Scharf-Schaltung
// (src/main/ipc/workflow-armed.js), AK2 und AK5 des Tasks, AK1, AK3, AK4 der
// Story.
//
// 4T-002463 (Epic 3E-000367, Story 4S-001146): dieselbe Mechanik für
// `trigger: event` (Block am Ende), AK1 und AK2 des Tasks.
//
// Geprüft am echten Lauf-Stand: Workflow-Dateien und Begleitdateien im
// Temp-Verzeichnis, gelesen über `readRunState` und den Schreibweg
// `createWorkflowRunState`, Prüfsumme über `definitionsPruefsumme`. Attrappen
// sind allein Fenster, Bereichs-Bindung und Index-Fassade (`bufferTextFor`).
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { registerWorkflowArmedIpc } = require('../../src/main/ipc/workflow-armed.js');
const { readRunState } = require('../../src/main/ipc/workflow-runs.js');
const { definitionsPruefsumme } = require('../../src/main/workflows/workflow-definition-hash.js');
// 4T-003189: ein in Teile zerlegter Workflow und die verdrahteten Prüfer.
const { writePartLine, PART_SEP, PART_INFIX } = require('../../src/shared/document-parts.js');
const { readAssembledDocument } = require('../../src/main/documents/document-parts-io.js');
const { emptyContainer, serializeContainer } = require('../../src/main/documents/mdd-store.js');
const { createWorkflowRunState } = require('../../src/main/workflows/workflow-run-state.js');
const { createCheckers } = require('../../src/main/checks/checkers.js');
const {
  ENTPRELL_MS,
  meldeWorkflowEreignis,
} = require('../../src/main/checks/workflow-event-check.js');

let tmpDirs = [];
afterEach(() => {
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

const W = (kopf, zeilen = ['notify "x"']) =>
  [
    '---',
    'workflow: true',
    'name: Probe',
    ...kopf,
    '---',
    '',
    '```workflow',
    ...zeilen,
    '```',
    '',
  ].join('\n');
const ZEITPLAN = ['trigger: schedule', 'schedule: every day at 23:00'];
// Lokale Wanduhr 2026-10-28 10:00.
const JETZT = new Date(2026, 9, 28, 10, 0).getTime();

function welt(dateien, { puffer = {}, disabled = [], ohneBereich = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-wf-scharf-'));
  tmpDirs.push(root);
  for (const [rel, text] of Object.entries(dateien)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text, 'utf8');
  }
  const kanaele = new Map();
  const defekte = [];
  registerWorkflowArmedIpc((k, fn) => kanaele.set(k, fn), {
    senderWindow: () => ({ id: 'Fenster' }),
    areaOfWindow: () => (ohneBereich ? null : { rootPath: root }),
    backlinks: {
      bufferTextFor: (abs) => {
        const rel = path.relative(root, abs).split(path.sep).join('/');
        return Object.prototype.hasOwnProperty.call(puffer, rel) ? puffer[rel] : null;
      },
    },
    getStore: () => ({ get: (k) => (k === 'extensions.disabled' ? disabled : undefined) }),
    mddSuspendedPaths: new Set(),
    mddKeyOf: (p) => p.toLowerCase(),
    notifyMddDefect: (...a) => defekte.push(a),
    now: () => JETZT,
  });
  const abs = (rel) => path.join(root, rel);
  const setArmed = (rel, armed) =>
    kanaele.get('workflow:setArmed')({}, { workflowPath: abs(rel), armed });
  const zustand = (rel) => kanaele.get('workflow:armedState')({}, { workflowPath: abs(rel) });
  return { root, abs, setArmed, zustand, kanaele, defekte };
}

describe('workflow:setArmed — scharf schalten', () => {
  it('schreibt Prüfsumme und ersten Termin ab der Wanduhr-Minute der Scharf-Schaltung', async () => {
    const text = W(ZEITPLAN);
    const w = welt({ 'Abläufe/Probe.md': text });
    expect(await w.setArmed('Abläufe/Probe.md', true)).toEqual({
      ok: true,
      status: 'armed',
      nextDue: '2026-10-28T23:00',
      trigger: 'schedule',
      event: null,
    });
    const { stand } = await readRunState(w.abs('Abläufe/Probe.md'));
    expect(stand.armed).toEqual({ at: expect.any(String), hash: definitionsPruefsumme(text) });
    expect(stand.nextDue).toBe('2026-10-28T23:00');
    expect(stand.runs).toBe(0);
    expect(await w.zustand('Abläufe/Probe.md')).toEqual({
      ok: true,
      isWorkflow: true,
      scheduled: true,
      trigger: 'schedule',
      event: null,
      status: 'armed',
      nextDue: '2026-10-28T23:00',
    });
  });

  it('rechnet über den ungespeicherten Stand vor der Platte', async () => {
    const platte = W(ZEITPLAN);
    const puffer = W(['trigger: schedule', 'schedule: every 2 hours']);
    const w = welt({ 'P.md': platte }, { puffer: { 'P.md': puffer } });
    const res = await w.setArmed('P.md', true);
    expect(res.nextDue).toBe('2026-10-28T12:00');
    const { stand } = await readRunState(w.abs('P.md'));
    expect(stand.armed.hash).toBe(definitionsPruefsumme(puffer));
  });

  it('weist bei einem Befund ab, mit Code und Zeile, und schreibt nichts (AK4)', async () => {
    const w = welt({ 'P.md': W(ZEITPLAN, ['unbekannt "x"']) });
    const res = await w.setArmed('P.md', true);
    expect(res.ok).toBe(false);
    expect(res.code).toBe('findings');
    expect(res.findings[0]).toMatchObject({ code: 'unknownCommand', line: 9 });
    expect(await readRunState(w.abs('P.md'))).toEqual({ stand: null, defekt: false });
  });

  it('weist auch den Befund «nur von Hand» ab, obwohl der Start von Hand ginge (AK2)', async () => {
    const w = welt({ 'P.md': W(ZEITPLAN, ['delete "Alt.md"']) });
    const res = await w.setArmed('P.md', true);
    expect(res).toMatchObject({ ok: false, code: 'findings' });
    expect(res.findings.map((f) => f.code)).toEqual(['manualOnly']);
    expect(res.findings[0].line).toBe(9);
    expect((await w.zustand('P.md')).status).toBe('notArmed');
  });

  it('weist einen Workflow ohne trigger: schedule oder trigger: event ab (AK3)', async () => {
    const w = welt({ 'P.md': W([]) });
    expect(await w.setArmed('P.md', true)).toEqual({ ok: false, code: 'noArmableTrigger' });
    expect(await w.zustand('P.md')).toMatchObject({
      scheduled: false,
      trigger: 'manual',
      event: null,
      status: 'notArmed',
    });
    expect(await readRunState(w.abs('P.md'))).toEqual({ stand: null, defekt: false });
  });

  it('weist einen Pfad außerhalb des eigenen Bereichs ab, etwa einen verknüpften (2h)', async () => {
    const w = welt({ 'P.md': W(ZEITPLAN) });
    const fremd = welt({ 'F.md': W(ZEITPLAN) });
    const res = await w.kanaele.get('workflow:setArmed')(
      {},
      { workflowPath: fremd.abs('F.md'), armed: true },
    );
    expect(res).toEqual({ ok: false, code: 'outsideArea' });
    expect(await readRunState(fremd.abs('F.md'))).toEqual({ stand: null, defekt: false });
  });

  it('weist ohne Bereich, mit relativem Pfad, ohne Wahrheitswert und bei ausgeschalteter Erweiterung ab', async () => {
    expect(
      await welt({ 'P.md': W(ZEITPLAN) }, { ohneBereich: true }).setArmed('P.md', true),
    ).toEqual({
      ok: false,
      code: 'noArea',
    });
    const w = welt({ 'P.md': W(ZEITPLAN), 'K.md': '# kein Workflow\n' });
    const kanal = w.kanaele.get('workflow:setArmed');
    expect(await kanal({}, { workflowPath: 'P.md', armed: true })).toEqual({
      ok: false,
      code: 'invalidPath',
    });
    expect(await kanal({}, { workflowPath: w.abs('P.md'), armed: 'ja' })).toEqual({
      ok: false,
      code: 'invalidPath',
    });
    expect(await w.setArmed('K.md', true)).toEqual({ ok: false, code: 'notWorkflow' });
    expect(await w.setArmed('Fehlt.md', true)).toEqual({ ok: false, code: 'unreadable' });
    const aus = welt({ 'P.md': W(ZEITPLAN) }, { disabled: ['workflows'] });
    expect(await aus.setArmed('P.md', true)).toEqual({ ok: false, code: 'extensionOff' });
  });
});

describe('workflow:setArmed — entschärfen', () => {
  it('nimmt Scharf-Zustand und Termin zurück; der Lauf-Stand bleibt sonst stehen (AK5)', async () => {
    const w = welt({ 'P.md': W(ZEITPLAN) });
    await w.setArmed('P.md', true);
    expect(await w.setArmed('P.md', false)).toEqual({
      ok: true,
      status: 'notArmed',
      nextDue: null,
    });
    expect(await readRunState(w.abs('P.md'))).toEqual({ stand: null, defekt: false });
    expect(await w.zustand('P.md')).toMatchObject({ status: 'notArmed', nextDue: null });
  });

  it('entschärft auch bei ausgeschalteter Erweiterung und ohne Begleitdatei', async () => {
    const w = welt({ 'P.md': W(ZEITPLAN) }, { disabled: ['workflows'] });
    expect(await w.setArmed('P.md', false)).toEqual({
      ok: true,
      status: 'notArmed',
      nextDue: null,
    });
    expect(fs.existsSync(w.abs('P.mdd'))).toBe(false);
  });

  it('eine defekte Begleitdatei wird nie überschrieben', async () => {
    const w = welt({ 'P.md': W(ZEITPLAN), 'P.mdd': '{kaputt' });
    const fehler = console.error;
    console.error = () => {};
    try {
      expect(await w.setArmed('P.md', true)).toEqual({ ok: false, code: 'runStateNotSaved' });
    } finally {
      console.error = fehler;
    }
    expect(fs.readFileSync(w.abs('P.mdd'), 'utf8')).toBe('{kaputt');
    expect(w.defekte).toHaveLength(1);
  });
});

describe('workflow:armedState', () => {
  it('meldet «Definition geändert» nach einer Änderung im Block und scharf nach erneutem Schalten (AK5 der Story)', async () => {
    const w = welt({ 'P.md': W(ZEITPLAN) });
    await w.setArmed('P.md', true);
    fs.writeFileSync(w.abs('P.md'), W(ZEITPLAN, ['notify "geändert"']), 'utf8');
    expect(await w.zustand('P.md')).toEqual({
      ok: true,
      isWorkflow: true,
      scheduled: true,
      trigger: 'schedule',
      event: null,
      status: 'definitionChanged',
      nextDue: null,
    });
    await w.setArmed('P.md', true);
    expect((await w.zustand('P.md')).status).toBe('armed');
  });

  it('auch eine Änderung an missed setzt zurück', async () => {
    const w = welt({ 'P.md': W(ZEITPLAN) });
    await w.setArmed('P.md', true);
    fs.writeFileSync(w.abs('P.md'), W([...ZEITPLAN, 'missed: skip']), 'utf8');
    expect((await w.zustand('P.md')).status).toBe('definitionChanged');
  });

  it('eine gewöhnliche Datei ist kein Workflow, ein fremder Pfad wird abgewiesen', async () => {
    const w = welt({ 'K.md': '# Notiz\n' });
    expect(await w.zustand('K.md')).toEqual({ ok: true, isWorkflow: false });
    const fremd = welt({ 'F.md': W(ZEITPLAN) });
    expect(
      await w.kanaele.get('workflow:armedState')({}, { workflowPath: fremd.abs('F.md') }),
    ).toEqual({ ok: false, code: 'outsideArea' });
  });
});

// 4T-002463 (Epic 3E-000367, Story 4S-001146, Entscheidung 3c): Ereignis-Workflows.
describe('Scharf-Schaltung bei trigger: event', () => {
  const EREIGNIS = ['trigger: event', 'event: file-created in "Eingang"'];
  const REGEL = { event: 'file-created', in: 'Eingang', matching: null };

  it('schaltet scharf mit Prüfsumme samt Zeile event und ohne Termin (AK1)', async () => {
    const text = W(EREIGNIS);
    const w = welt({ 'E.md': text });
    expect(await w.setArmed('E.md', true)).toEqual({
      ok: true,
      status: 'armed',
      nextDue: null,
      trigger: 'event',
      event: REGEL,
    });
    const { stand } = await readRunState(w.abs('E.md'));
    expect(stand.armed).toEqual({ at: expect.any(String), hash: definitionsPruefsumme(text) });
    expect(stand.nextDue ?? null).toBeNull();
    expect(await w.zustand('E.md')).toEqual({
      ok: true,
      isWorkflow: true,
      scheduled: false,
      trigger: 'event',
      event: REGEL,
      status: 'armed',
      nextDue: null,
    });
  });

  it('nimmt einen Termin aus einer früheren Zeitplan-Fassung zurück', async () => {
    const w = welt({ 'E.md': W(ZEITPLAN) });
    await w.setArmed('E.md', true);
    fs.writeFileSync(w.abs('E.md'), W(EREIGNIS), 'utf8');
    await w.setArmed('E.md', true);
    const { stand } = await readRunState(w.abs('E.md'));
    expect(stand.nextDue ?? null).toBeNull();
    expect((await w.zustand('E.md')).status).toBe('armed');
  });

  it('weist bei einem Befund der Ereignis-Zeile ab und schreibt nichts (AK1)', async () => {
    const w = welt({ 'E.md': W(['trigger: event', 'event: file-vanished']) });
    const res = await w.setArmed('E.md', true);
    expect(res).toMatchObject({ ok: false, code: 'findings' });
    expect(res.findings.map((f) => f.code)).toEqual(['eventUnknown']);
    expect(await readRunState(w.abs('E.md'))).toEqual({ stand: null, defekt: false });
  });

  it('weist «nur von Hand» auch bei einem Ereignis-Workflow ab (Ausführungs-Entscheidung 4)', async () => {
    const w = welt({ 'E.md': W(EREIGNIS, ['delete "Alt.md"']) });
    const res = await w.setArmed('E.md', true);
    expect(res).toMatchObject({ ok: false, code: 'findings' });
    expect(res.findings.map((f) => f.code)).toEqual(['manualOnly']);
    expect((await w.zustand('E.md')).status).toBe('notArmed');
  });

  it('weist trigger: event ohne Ereignis-Zeile ab', async () => {
    const w = welt({ 'E.md': W(['trigger: event']) });
    const res = await w.setArmed('E.md', true);
    expect(res).toMatchObject({ ok: false, code: 'findings' });
    expect(res.findings.map((f) => f.code)).toEqual(['eventMissing']);
  });

  it('eine Änderung der Zeile event setzt «Definition geändert», name nicht (AK2)', async () => {
    const w = welt({ 'E.md': W(EREIGNIS) });
    await w.setArmed('E.md', true);
    fs.writeFileSync(w.abs('E.md'), W(EREIGNIS).replace('name: Probe', 'name: Anders'), 'utf8');
    expect((await w.zustand('E.md')).status).toBe('armed');
    fs.writeFileSync(w.abs('E.md'), W(['trigger: event', 'event: file-created in "Ablage"']));
    expect((await w.zustand('E.md')).status).toBe('definitionChanged');
    await w.setArmed('E.md', true);
    expect((await w.zustand('E.md')).status).toBe('armed');
  });

  it('auch eine ungespeicherte Änderung der Zeile event im Editor setzt zurück (AK2)', async () => {
    const w = welt({ 'E.md': W(EREIGNIS) });
    await w.setArmed('E.md', true);
    const w2 = welt(
      { 'E.md': W(EREIGNIS) },
      { puffer: { 'E.md': W(['trigger: event', 'event: file-created in "Posteingang"']) } },
    );
    // Derselbe Lauf-Stand in der zweiten Welt: Begleitdatei hinüberkopieren.
    fs.copyFileSync(w.abs('E.mdd'), w2.abs('E.mdd'));
    expect((await w2.zustand('E.md')).status).toBe('definitionChanged');
  });
});

// 4T-003189 (Epic 3E-000492, Story 4S-000846 AK15): Ein Workflow in einem
// geteilten Dokument wird als ganzes Dokument gelesen; der Block steht hier im
// zweiten Teil. Gemessen über die Kanäle und über die Prüfer, wie checkers.js sie
// verdrahtet.
describe('Workflow mit dem Block in einem hinteren Teil (4T-003189)', () => {
  const teilName = (n) => `Ablauf${PART_SEP}${PART_INFIX}${String(n).padStart(5, '0')}.md`;
  const teil = (text, index) => writePartLine(text, { index, base: 'Ablauf' }).text;
  const BLOCK = '```workflow\nnotify "x"\n```\n';
  const geteilt = (kopf) => ({
    'Ablauf.md': teil(
      ['---', 'workflow: true', 'name: Ablauf', ...kopf, '---', '', '# Zweck', ''].join('\n'),
      1,
    ),
    [teilName(2)]: teil(`# Schritte\n\n${BLOCK}`, 2),
    [teilName(3)]: teil('# Verlauf\n\nText\n', 3),
  });
  const ohneTeil = (w, n) => fs.rmSync(w.abs(teilName(n)));
  // Wie das Öffnen im Editor: schreibt den Katalog der Teile in die Begleitdatei.
  // Nur er weiß, dass am Ende des Dokuments ein Teil fehlt.
  const oeffne = (w) =>
    readAssembledDocument(w.abs('Ablauf.md'), fs.readFileSync(w.abs('Ablauf.md'), 'utf8'));

  let checkers = null;
  afterEach(() => {
    if (checkers) checkers.workflowEventChecker.stop();
    checkers = null;
    vi.useRealTimers();
  });

  // Die Prüfer aus checkers.js über demselben Bereich.
  function pruefer(w) {
    const gesendet = [];
    checkers = createCheckers({
      appRegistry: {
        appIds: () => [1],
        getArea: () => ({ rootPath: w.root, name: 'Probe' }),
        findAppByArea: () => 1,
        windowsOf: () => [],
      },
      getStore: () => ({ get: () => undefined }),
      windows: new Map(),
      backlinks: {
        areaTaskLines: () => [],
        workflowFilesFor: () => ({
          status: 'ready',
          dateien: [{ absPath: w.abs('Ablauf.md'), relPath: 'Ablauf.md' }],
        }),
      },
      broadcast: (kanal, nutzlast) => gesendet.push({ kanal, nutzlast }),
      mddWege: { mddSuspendedPaths: new Set(), mddKeyOf: (p) => p, notifyMddDefect: () => {} },
    });
    return (kanal) => gesendet.filter((g) => g.kanal === kanal).flatMap((g) => g.nutzlast.items);
  }

  it('lässt sich scharf schalten; der Zustand gilt auch für den Stand im Editor', async () => {
    const w = welt(geteilt(ZEITPLAN));
    expect(await w.setArmed('Ablauf.md', true)).toMatchObject({
      ok: true,
      status: 'armed',
      nextDue: '2026-10-28T23:00',
    });
    expect((await w.zustand('Ablauf.md')).status).toBe('armed');
    const { stand } = await readRunState(w.abs('Ablauf.md'));
    expect(stand.armed.hash).toBe(definitionsPruefsumme(W(ZEITPLAN)));
  });

  it('ist zum Termin fällig; fehlt danach ein Teil, nicht mehr', async () => {
    const w = welt(geteilt(ZEITPLAN));
    await w.setArmed('Ablauf.md', true);
    const laufStand = createWorkflowRunState({
      mddSuspendedPaths: new Set(),
      mddKeyOf: (p) => p,
      notifyMddDefect: () => {},
    });
    await laufStand.setNextDue(null, w.abs('Ablauf.md'), '2020-01-01T08:00');
    const gesendet = pruefer(w);
    await checkers.workflowScheduleChecker.tick();
    expect(gesendet('workflow:due').map((i) => [i.name, i.path])).toEqual([
      ['Ablauf', w.abs('Ablauf.md')],
    ]);
    await oeffne(w);
    ohneTeil(w, 3);
    const danach = pruefer(w);
    await checkers.workflowScheduleChecker.tick();
    expect(danach('workflow:due')).toEqual([]);
  });

  it('läuft nach seinem Ereignis; fehlt ein Teil, nicht', async () => {
    const w = welt(geteilt(['trigger: event', 'event: file-created in "Eingang"']));
    expect((await w.setArmed('Ablauf.md', true)).ok).toBe(true);
    const gesendet = pruefer(w);
    const neueDatei = async (name) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      meldeWorkflowEreignis({
        type: 'file-created',
        path: w.abs(`Eingang/${name}`),
        root: w.root,
      });
      await vi.advanceTimersByTimeAsync(ENTPRELL_MS);
      vi.useRealTimers();
      await checkers.workflowEventChecker.idle();
    };
    await neueDatei('Eins.txt');
    expect(gesendet('workflow:eventDue').map((i) => i.name)).toEqual(['Ablauf']);
    checkers.workflowEventChecker.stop();
    ohneTeil(w, 2);
    const danach = pruefer(w);
    await neueDatei('Zwei.txt');
    expect(danach('workflow:eventDue')).toEqual([]);
  });

  it.each([2, 3])(
    'ohne Teil %i wird er nicht scharf, und die Antwort nennt den Teil',
    async (n) => {
      const w = welt(geteilt(ZEITPLAN));
      fs.writeFileSync(w.abs('Ablauf.mdd'), serializeContainer(emptyContainer()));
      await oeffne(w);
      ohneTeil(w, n);
      const abgewiesen = {
        ok: false,
        code: 'partsMissing',
        detail: { path: 'Ablauf.md', teile: String(n) },
      };
      expect(await w.setArmed('Ablauf.md', true)).toEqual(abgewiesen);
      expect(await w.zustand('Ablauf.md')).toEqual(abgewiesen);
      expect((await readRunState(w.abs('Ablauf.md'))).stand).toBe(null);
    },
  );
});
