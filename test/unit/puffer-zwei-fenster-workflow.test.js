// Fehler-Zug 2, Etappe 1 und 2: Dasselbe Dokument in zwei Fenstern, in einem
// ungespeichert geändert, im anderen unverändert. Ein Workflow muss den
// ungespeicherten Stand finden, auch wenn das andere Fenster sich danach
// unverändert meldet, und er darf einen unveränderten, aber überholten
// Fenster-Stand nicht der Platte vorziehen.
//
// Echt sind der Index (Puffer-Schicht), die Schritte und der Schreibweg; die
// Fenster sind Attrappen nach dem Vorbild von workflow-buffer-route.test.js.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const index = require('../../src/main/backlinks.js');
const { bufferTexteAllerFenster, folgePlattenStand } = require('../../src/main/index/overlay.js');
const {
  createWorkflowContentSteps,
  readCurrentText,
} = require('../../src/main/workflows/workflow-content-steps.js');
const { createBufferRequests } = require('../../src/main/workflows/workflow-buffer-requests.js');
const {
  createWorkflowMaintenanceSteps,
} = require('../../src/main/workflows/workflow-maintenance-steps.js');
const { readRunState, readWorkflowText } = require('../../src/main/ipc/workflow-runs.js');
const { registerWorkflowArmedIpc } = require('../../src/main/ipc/workflow-armed.js');
const { definitionsPruefsumme } = require('../../src/main/workflows/workflow-definition-hash.js');

const STARTER = 1;
const ANDERES = 7;
const PLATTE = 'Platte\n';
const UNGESPEICHERT = 'Platte und mehr\n';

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

// Das andere Fenster beantwortet jeden Auftrag sofort mit Erfolg. So endet der
// Lauf auf jedem Weg, und ein falscher Weg steht als `via` in der Meldung statt
// als Zeitgrenze.
function fenster(id, beantworte) {
  const ereignisse = new EventEmitter();
  const post = [];
  return {
    post,
    isDestroyed: () => false,
    webContents: {
      id,
      send: (kanal, daten) => {
        post.push({ kanal, daten });
        setImmediate(() =>
          beantworte({ sender: { id } }, { requestId: daten.requestId, ok: true, changed: true }),
        );
      },
    },
    once: (name, fn) => ereignisse.once(name, fn),
    removeListener: (name, fn) => ereignisse.removeListener(name, fn),
  };
}

function welt() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-zwei-fenster-'));
  tmpDirs.push(root);
  const datei = (name, text) => {
    const abs = path.join(root, name);
    fs.writeFileSync(abs, text, 'utf8');
    return abs;
  };
  const ziel = datei('Ziel.md', PLATTE);
  const workflowAbs = path.join(root, 'Ablauf.md');
  let nummer = 0;
  const bufferRequests = createBufferRequests({
    timeoutMs: 2000,
    newId: () => `k-${(nummer += 1)}`,
  });
  const anderes = fenster(ANDERES, (event, antwort) => bufferRequests.answer(event, antwort));
  const inhalt = createWorkflowContentSteps({
    windows: new Map([[ANDERES, anderes]]),
    backlinks: index,
    resolveHistoryFor: async () => ({ effective: false }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
    bufferRequests,
  });
  const pflege = createWorkflowMaintenanceSteps({ backlinks: index, trashItem: async () => {} });
  const ctx = {
    root,
    owner: {},
    event: { sender: { id: STARTER } },
    workflowAbs,
    backlinks: index,
  };
  return {
    root,
    ziel,
    workflowAbs,
    datei,
    anderes,
    schritt: (keyword, args, source = null) =>
      inhalt.runContentStep(ctx, { line: 4, keyword, args, source, position: null }),
    abhaken: (aufgabe) =>
      pflege.runMaintenanceStep(ctx, {
        line: 5,
        blockLine: 1,
        keyword: 'complete-task',
        args: ['Ziel.md', aufgabe],
      }),
  };
}

const lies = (abs) => fs.readFileSync(abs, 'utf8');
const ersetze = (w) => w.schritt('replace', ['Ziel.md', 'Platte', 'Neu']);

describe('Etappe 1: Der ungespeicherte Stand des anderen Fensters gilt', () => {
  it('AK1: andere Seite ungespeichert, danach meldet sich das startende Fenster unverändert', async () => {
    const w = welt();
    index.setBufferOverlay(w.ziel, UNGESPEICHERT, ANDERES, true);
    index.setBufferOverlay(w.ziel, PLATTE, STARTER, false);
    const ergebnis = await ersetze(w);
    expect({ via: ergebnis.effect?.via, auftraege: w.anderes.post.length }).toEqual({
      via: 'otherBuffer',
      auftraege: 1,
    });
    expect(lies(w.ziel)).toBe(PLATTE);
  });

  it('AK1: der Besitzer und der gelesene Stand sind die des ungespeicherten Fensters', () => {
    const w = welt();
    index.setBufferOverlay(w.ziel, UNGESPEICHERT, ANDERES, true);
    index.setBufferOverlay(w.ziel, PLATTE, STARTER, false);
    expect({
      besitzer: index.bufferOwnerFor(w.ziel),
      text: index.bufferTextFor(w.ziel),
    }).toEqual({ besitzer: ANDERES, text: UNGESPEICHERT });
  });

  it('AK1: das Abhaken findet eine Aufgabe, die nur im ungespeicherten Stand steht', async () => {
    const w = welt();
    index.setBufferOverlay(w.ziel, `${PLATTE}- [ ] Neue Aufgabe\n`, ANDERES, true);
    index.setBufferOverlay(w.ziel, PLATTE, STARTER, false);
    const ergebnis = await w.abhaken('Neue Aufgabe');
    // Gefunden heißt: Der Schritt nennt die Zeile aus dem ungespeicherten Stand
    // (Zweitblick Runde 1, Hinweis 7: vorher ließ die Zusicherung jede Rückgabe
    // ohne Fehler-Kennung gelten).
    expect(ergebnis.ok ? ergebnis.window : ergebnis.code).toMatchObject({
      action: 'completeTask',
      line: 2,
      taskText: '- [ ] Neue Aufgabe',
    });
  });

  it('Gegenprobe: umgekehrte Melde-Reihenfolge führt heute schon ins andere Fenster', async () => {
    const w = welt();
    index.setBufferOverlay(w.ziel, PLATTE, STARTER, false);
    index.setBufferOverlay(w.ziel, UNGESPEICHERT, ANDERES, true);
    expect((await ersetze(w)).effect.via).toBe('otherBuffer');
    expect(lies(w.ziel)).toBe(PLATTE);
  });

  it('Gegenprobe: beide Fenster unverändert, geschrieben wird die Platte', async () => {
    const w = welt();
    index.setBufferOverlay(w.ziel, PLATTE, ANDERES, false);
    index.setBufferOverlay(w.ziel, PLATTE, STARTER, false);
    expect((await ersetze(w)).effect.via).toBe('disk');
    expect(lies(w.ziel)).toBe('Neu\n');
    expect(w.anderes.post).toEqual([]);
  });

  it('Gegenprobe: dasselbe Fenster ist auf den gespeicherten Text zurückgekehrt', async () => {
    const w = welt();
    index.setBufferOverlay(w.ziel, UNGESPEICHERT, ANDERES, true);
    index.setBufferOverlay(w.ziel, PLATTE, ANDERES, false);
    expect(index.bufferOwnerFor(w.ziel)).toBe(null);
    expect((await ersetze(w)).effect.via).toBe('disk');
  });
});

describe('Etappe 1: Unveränderte Fenster folgen der geschriebenen Platte', () => {
  it('AK2: auch dann, wenn der Eintrag dem ungespeicherten Fenster gehört', () => {
    const w = welt();
    index.setBufferOverlay(w.ziel, PLATTE, STARTER, false);
    index.setBufferOverlay(w.ziel, UNGESPEICHERT, ANDERES, true);
    folgePlattenStand(w.ziel, 'Neu\n');
    expect(bufferTexteAllerFenster(w.ziel)).toEqual(['Neu\n', UNGESPEICHERT]);
  });

  it('Gegenprobe: der ungespeicherte Stand bleibt beim Folgen unberührt', () => {
    const w = welt();
    index.setBufferOverlay(w.ziel, PLATTE, STARTER, false);
    index.setBufferOverlay(w.ziel, UNGESPEICHERT, ANDERES, true);
    folgePlattenStand(w.ziel, 'Neu\n');
    expect(index.bufferTextFor(w.ziel)).toBe(UNGESPEICHERT);
    expect(index.bufferOwnerFor(w.ziel)).toBe(ANDERES);
  });
});

// Das startende Fenster hält das Dokument unverändert; die Platte ist inzwischen
// weiter (etwa durch einen Abgleich), und das Fenster hat noch nicht neu geladen.
describe('Etappe 2: Ein Lauf liest die Platte statt eines überholten unveränderten Stands', () => {
  const anhaengen = async (w, source) => {
    const ergebnis = await w.schritt('append', ['Ziel.md'], source);
    return ergebnis.ok ? lies(w.ziel) : ergebnis.code;
  };

  it('AK3: append mit from-file', async () => {
    const w = welt();
    const quelle = w.datei('Quelle.md', 'neuer Stand\n');
    index.setBufferOverlay(quelle, 'alter Stand\n', STARTER, false);
    expect(await anhaengen(w, { kind: 'file', path: 'Quelle.md' })).toBe('Platte\nneuer Stand\n');
  });

  it('AK3: append mit from-section aus der Workflow-Datei', async () => {
    const w = welt();
    w.datei('Ablauf.md', '# Ablauf\n\n## Eintrag\n\nneuer Stand\n');
    index.setBufferOverlay(
      w.workflowAbs,
      '# Ablauf\n\n## Eintrag\n\nalter Stand\n',
      STARTER,
      false,
    );
    const text = await anhaengen(w, { kind: 'section', name: 'Eintrag' });
    expect(text).toContain('neuer Stand');
    expect(text).not.toContain('alter Stand');
  });

  it('AK3: complete-task findet eine Aufgabe, die nur auf der Platte steht', async () => {
    const w = welt();
    fs.writeFileSync(w.ziel, `${PLATTE}- [ ] Neue Aufgabe\n`, 'utf8');
    index.setBufferOverlay(w.ziel, PLATTE, STARTER, false);
    const ergebnis = await w.abhaken('Neue Aufgabe');
    expect(ergebnis.ok ? ergebnis.window.action : ergebnis.code).toBe('completeTask');
  });

  it('AK3: Abfrage-Block (readCurrentText)', async () => {
    const w = welt();
    const quelle = w.datei('Quelle.md', 'neuer Stand\n');
    index.setBufferOverlay(quelle, 'alter Stand\n', STARTER, false);
    expect((await readCurrentText(index, quelle)).text).toBe('neuer Stand\n');
  });

  it('AK3: Definition des Workflows (readWorkflowText)', async () => {
    const w = welt();
    w.datei('Ablauf.md', 'neuer Stand\n');
    index.setBufferOverlay(w.workflowAbs, 'alter Stand\n', STARTER, false);
    expect(await readWorkflowText(w.workflowAbs, index, w.root)).toBe('neuer Stand\n');
  });

  it('Gegenprobe: ein ungespeicherter Stand geht der Platte an allen fünf Stellen vor', async () => {
    const w = welt();
    const quelle = w.datei('Quelle.md', 'Platten-Stand\n');
    w.datei('Ablauf.md', '## Eintrag\n\nPlatten-Stand\n');
    const ablauf = '## Eintrag\n\nEingabe im Ablauf\n';
    index.setBufferOverlay(quelle, 'Eingabe\n', STARTER, true);
    index.setBufferOverlay(w.workflowAbs, ablauf, STARTER, true);
    expect((await readCurrentText(index, quelle)).text).toBe('Eingabe\n');
    expect(await readWorkflowText(w.workflowAbs, index, w.root)).toBe(ablauf);
    expect(await anhaengen(w, { kind: 'file', path: 'Quelle.md' })).toBe('Platte\nEingabe\n');
    expect(await anhaengen(w, { kind: 'section', name: 'Eintrag' })).toContain('Eingabe im Ablauf');
    index.setBufferOverlay(w.ziel, '- [ ] Nur getippt\n', STARTER, true);
    expect((await w.abhaken('Nur getippt')).ok).toBe(true);
  });
});

// AK3, Ergänzung vom 2026-12-23: Die Scharf-Schaltung bindet die Prüfsumme an
// den Text, den sie liest. Ein unverändert geöffnetes Fenster mit überholtem
// Stand darf dafür nicht vor der Datei gelten, ein ungespeicherter Stand schon.
describe('Etappe 2: Scharf-Schaltung liest die Workflow-Datei', () => {
  const ablauf = (uhrzeit) =>
    [
      '---',
      'workflow: true',
      'name: Probe',
      'trigger: schedule',
      `schedule: every day at ${uhrzeit}`,
      '---',
      '',
      '```workflow',
      'notify "x"',
      '```',
      '',
    ].join('\n');
  const PLATTEN_ABLAUF = ablauf('23:00');
  const FENSTER_ABLAUF = ablauf('21:00');

  async function schalteScharf(ungespeichert) {
    const w = welt();
    w.datei('Ablauf.md', PLATTEN_ABLAUF);
    index.setBufferOverlay(w.workflowAbs, FENSTER_ABLAUF, STARTER, ungespeichert);
    const kanaele = new Map();
    registerWorkflowArmedIpc((k, fn) => kanaele.set(k, fn), {
      senderWindow: () => ({ id: 'Fenster' }),
      areaOfWindow: () => ({ rootPath: w.root }),
      backlinks: index,
      getStore: () => ({ get: () => undefined }),
      mddSuspendedPaths: new Set(),
      mddKeyOf: (p) => p.toLowerCase(),
      notifyMddDefect: () => {},
      // Lokale Wanduhr 2026-10-28 10:00.
      now: () => new Date(2026, 9, 28, 10, 0).getTime(),
    });
    const antwort = await kanaele.get('workflow:setArmed')(
      {},
      { workflowPath: w.workflowAbs, armed: true },
    );
    const { stand } = await readRunState(w.workflowAbs);
    return { termin: antwort.nextDue, hash: stand && stand.armed ? stand.armed.hash : null };
  }

  it('AK3: unverändert geöffnet mit überholtem Stand, es gilt die Datei', async () => {
    expect(await schalteScharf(false)).toEqual({
      termin: '2026-10-28T23:00',
      hash: definitionsPruefsumme(PLATTEN_ABLAUF),
    });
  });

  it('Gegenprobe: ungespeichert geändert, es gilt der Stand des Fensters', async () => {
    expect(await schalteScharf(true)).toEqual({
      termin: '2026-10-28T21:00',
      hash: definitionsPruefsumme(FENSTER_ABLAUF),
    });
  });
});
