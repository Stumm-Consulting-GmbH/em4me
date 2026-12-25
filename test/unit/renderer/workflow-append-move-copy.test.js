// Messung zu 4T-003400 (Nachtrag Fehler-Release 2), Punkt «Gemeldet, nicht
// gemessen»: Ein Lauf in Fenster A tut nacheinander `append Notiz.md` (die
// Datei ist in Fenster B ungespeichert geändert, die Zeile geht also in den
// Stand von B), `move Notiz.md Archiv` und `copy Archiv/Notiz.md …`. Enthält
// die Kopie die angehängte Zeile?
//
// Aufbau nach `test/unit/workflow-anhaengen-kopieren.test.js`: echter Index
// mit Puffer-Schicht (`src/main/backlinks.js`, `src/main/index/overlay.js`),
// echte Inhalts- und Datei-Schritte, echte Umbenenn-Strecke samt Meldung
// `file:renamed`. Gestellt sind nur die beiden Fenster: ihr Puffer je Pfad,
// das Anwenden und Lesen eines Auftrags und die Meldung ihres Stands an den
// Index (im Programm `index:overlay` aus `editor.js`, `scheduleIndexOverlay`).
// Die Liste der vom Lauf im anderen Fenster geänderten Pfade führt der Aufbau
// wie das Journal des startenden Fensters (`workflow-start.js`,
// `neuesJournal`): Jeder Pfad einer Wirkung `via: 'otherBuffer'` reist mit
// jedem weiteren Schritt mit, nach `move` also der neue Pfad.
//
// Der Reiter-Umzug in Fenster B (`handleFileRenamed` in
// `src/renderer/modules/views/file-actions.js`) setzt im Programm nur den
// Pfad des Reiters um; er meldet den Stand nicht neu an den Index. Gemeldet
// wird erst mit der nächsten Änderung am Dokument in B. Der Aufbau bildet
// beide Lagen nach: B meldet unter dem neuen Pfad vor `copy` (Fall 1) oder
// nicht (Fall 2, der übliche Ablauf).
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const index = require('../../../src/main/backlinks.js');
const {
  createWorkflowContentSteps,
} = require('../../../src/main/workflows/workflow-content-steps.js');
const { createWorkflowFileSteps } = require('../../../src/main/workflows/workflow-file-steps.js');
const { createRenameCascade } = require('../../../src/main/documents/rename-cascade.js');
const { createLinkUpdate } = require('../../../src/main/documents/link-update.js');
const { createFileWatching } = require('../../../src/main/documents/file-watching.js');
const { applyContentEdit } = require('../../../src/shared/workflows/workflow-edit.js');
const subpages = require('../../../src/shared/subpages.js');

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

function welt() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-append-move-copy-'));
  tmpDirs.push(root);
  const alt = path.join(root, 'Notiz.md');
  const neu = path.join(root, 'Archiv', 'Notiz.md');
  fs.writeFileSync(alt, PLATTE, 'utf8');
  fs.mkdirSync(path.join(root, 'Archiv'));
  const windows = new Map([
    [STARTER, fensterAttrappe(STARTER)],
    [ANDERES, fensterAttrappe(ANDERES)],
  ]);
  // Puffer je Fenster und Pfad. Fenster B wendet einen Auftrag an und meldet
  // seinen neuen Stand unter dem Pfad seines Reiters, wie im Bestand.
  const puffer = new Map();
  const schluessel = (fensterId, p) => `${fensterId}|${p}`;
  const leseAuftraege = [];
  const bufferRequests = {
    async read(fenster, p) {
      leseAuftraege.push({ fenster: fenster.webContents.id, pfad: p });
      const text = puffer.get(schluessel(fenster.webContents.id, p));
      return typeof text === 'string'
        ? { ok: true, text }
        : { ok: false, code: 'bufferUnavailable' };
    },
    async request(fenster, p, edit) {
      const ergebnis = applyContentEdit(puffer.get(schluessel(fenster.webContents.id, p)), edit);
      if (!ergebnis.ok) return ergebnis;
      puffer.set(schluessel(fenster.webContents.id, p), ergebnis.text);
      index.setBufferOverlay(p, ergebnis.text, fenster.webContents.id, true);
      return { ok: true, changed: ergebnis.changed };
    },
  };
  index.clearAllBufferOverlays();
  puffer.set(schluessel(STARTER, alt), PLATTE);
  index.setBufferOverlay(alt, PLATTE, STARTER, false);
  puffer.set(schluessel(ANDERES, alt), UNGESPEICHERT);
  index.setBufferOverlay(alt, UNGESPEICHERT, ANDERES, true);

  const meldungen = [];
  // Reiter-Umzug wie `handleFileRenamed`: Beide Fenster führen ihren Reiter
  // danach unter dem neuen Pfad; eine Meldung an den Index geschieht dabei
  // nicht.
  const broadcast = (kanal, daten) => {
    meldungen.push({ kanal, daten });
    if (kanal !== 'file:renamed') return;
    for (const id of [STARTER, ANDERES]) {
      const k = schluessel(id, daten.oldPath);
      if (!puffer.has(k)) continue;
      puffer.set(schluessel(id, daten.newPath), puffer.get(k));
      puffer.delete(k);
    }
  };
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
  // Wie `neuesJournal` in workflow-start.js: Pfade jeder Wirkung im anderen
  // Fenster, mitgeschickt mit jedem weiteren Schritt.
  const fremdGeaendert = new Set();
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
      for (const p of antwort.effect.paths) fremdGeaendert.add(p);
    }
    return antwort;
  };
  return {
    root,
    alt,
    neu,
    meldungen,
    leseAuftraege,
    fremdGeaendert,
    anhaengen: async (text) =>
      merke(
        await inhalt.runContentStep(
          ctx(),
          schritt('append', ['Notiz.md'], { source: { kind: 'template', text } }),
        ),
      ),
    verschieben: async () =>
      merke(await datei.runFileStep(ctx(), schritt('move', ['Notiz.md', 'Archiv']))),
    kopieren: async () =>
      merke(await datei.runFileStep(ctx(), schritt('copy', ['Archiv/Notiz.md', 'Kopie.md']))),
    // Fenster B meldet seinen Stand unter dem Pfad seines Reiters, wie es
    // `scheduleIndexOverlay` nach der nächsten Änderung am Dokument täte.
    bMeldetUnterNeuemPfad: () =>
      index.setBufferOverlay(neu, puffer.get(schluessel(ANDERES, neu)), ANDERES, true),
    pufferVonB: (p) => puffer.get(schluessel(ANDERES, p)),
    lies: (rel) => fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8'),
  };
}

// Gemeinsamer Vorlauf: append in den Stand von B, dann move.
async function anhaengenUndVerschieben(w) {
  const angehaengt = await w.anhaengen('- Neu');
  expect(angehaengt.effect.via).toBe('otherBuffer');
  const verschoben = await w.verschieben();
  expect(verschoben.ok).toBe(true);
  expect(verschoben.effect).toMatchObject({ kind: 'moved', via: 'otherBuffer' });
  // Die Liste des Laufs trägt danach auch den neuen Pfad.
  expect([...w.fremdGeaendert]).toContain(w.neu);
  // Der Reiter von B ist umgezogen und hält die Zeile; die Platte nicht.
  expect(w.pufferVonB(w.neu)).toContain('- Neu');
  expect(w.lies('Archiv/Notiz.md')).toBe(PLATTE);
}

describe('append, move, copy: Fenster B meldet seinen Stand unter dem neuen Pfad vor copy', () => {
  it('die Kopie enthält die angehängte Zeile, gelesen aus Fenster B unter dem neuen Pfad', async () => {
    const w = welt();
    await anhaengenUndVerschieben(w);
    w.bMeldetUnterNeuemPfad();
    const kopiert = await w.kopieren();
    expect(kopiert.ok).toBe(true);
    expect(kopiert.effect).toMatchObject({ kind: 'copied', via: 'otherBuffer' });
    expect(w.lies('Kopie.md')).toContain('- Neu');
    expect(w.lies('Kopie.md')).toContain('- Zwei');
    expect(w.leseAuftraege).toEqual([{ fenster: ANDERES, pfad: w.neu }]);
  });
});

describe('append, move, copy: Fenster B meldet sich unter dem neuen Pfad nicht vor copy', () => {
  // Zeigt heutiges Verhalten: Der Index führt den Stand von B weiter unter
  // dem alten Pfad (overlay.js hat keinen Nachzug bei einer Bewegung), unter
  // dem neuen findet `copy` keinen Besitzer, liest die Platte und meldet
  // Erfolg ohne Hinweis auf das andere Fenster.
  it('zeigt heutiges Verhalten: copy kopiert still die Platte ohne die angehängte Zeile', async () => {
    const w = welt();
    await anhaengenUndVerschieben(w);
    expect(index.bufferOwnerFor(w.neu)).toBeNull();
    expect(index.bufferOwnerFor(w.alt)).toBe(ANDERES);
    const kopiert = await w.kopieren();
    expect(kopiert.ok).toBe(true);
    expect(kopiert.effect).toMatchObject({ kind: 'copied', via: 'disk' });
    expect(w.lies('Kopie.md')).toBe(PLATTE);
    expect(w.leseAuftraege).toEqual([]);
  });

  it('zeigt heutiges Verhalten: eine nachlaufende Meldung von B unter dem alten Pfad ändert daran nichts', async () => {
    // Die Meldung nach dem Anwenden der Zeile ist in B um 300 ms verzögert
    // und hält den Pfad zum Zeitpunkt der Planung fest (editor.js,
    // scheduleIndexOverlay); läuft sie nach move ein, trägt sie den alten Pfad.
    const w = welt();
    await anhaengenUndVerschieben(w);
    index.setBufferOverlay(w.alt, w.pufferVonB(w.neu), ANDERES, true);
    const kopiert = await w.kopieren();
    expect(kopiert.effect.via).toBe('disk');
    expect(w.lies('Kopie.md')).not.toContain('- Neu');
  });

  it.fails('Soll: die Kopie enthält die angehängte Zeile (heute rot, daher it.fails)', async () => {
    const w = welt();
    await anhaengenUndVerschieben(w);
    const kopiert = await w.kopieren();
    expect(kopiert.ok).toBe(true);
    expect(w.lies('Kopie.md')).toContain('- Neu');
  });
});
