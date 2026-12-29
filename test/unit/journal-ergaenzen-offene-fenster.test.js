// 4T-002899 (Epic 3E-000492): Journal-Eigenschaften in einer Datei, die in einem
// Fenster offen ist. Beide Kanäle (`journals:ergaenzeProperties` beim Öffnen,
// `journals:ergaenzePropertiesBatch` für das Kommando «Journal-Eigenschaften
// nachtragen…») ergänzen einen Eintrag nicht, solange irgendein Fenster ihn mit
// ungespeicherten Änderungen hält. Sonst schreiben sie, und jedes andere
// Fenster, das den Eintrag beobachtet, bekommt die Änderungs-Meldung und lädt
// nach. Das aufrufende Fenster bekommt keine Meldung (Merker mit seiner
// Kennung); es lädt selbst nach, belegt in
// renderer/journal-ergaenzen-aufrufendes-fenster.test.js.
//
// Geprüft wird an den echten Kanälen, an der echten Ablage der Stände je
// Fenster (`src/main/index/overlay.js`), am echten Merker eigener
// Schreibvorgänge und an der echten Beobachtung (chokidar); die Fenster sind
// Attrappen, die ihre Meldungen sammeln.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BEOBACHTUNG_ZEITLIMIT } from '../zeitlimits.js';

// Die Fälle mit der echten Beobachtung warten deren Ruhezeiten ab.
vi.setConfig({ testTimeout: BEOBACHTUNG_ZEITLIMIT });

const require = createRequire(import.meta.url);
const reihe = require('../../src/main/documents/schreib-reihe.js');
const overlay = require('../../src/main/index/overlay.js');
const selbstSchreib = require('../../src/main/documents/self-write.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { registerJournalIpc } = require('../../src/main/ipc/area-journals.js');

const tmpDirs = [];
let beobachtung = null;

beforeEach(() => {
  selbstSchreib._leeren();
  overlay.clearAllBufferOverlays();
});

afterEach(async () => {
  if (beobachtung) await beobachtung.unwatchAll();
  beobachtung = null;
  overlay.clearAllBufferOverlays();
  selbstSchreib._leeren();
  try {
    await vi.waitFor(() => expect(reihe._tafelGroesse()).toBe(0), { timeout: 2000, interval: 5 });
  } finally {
    reihe._ruecksetzenFuerPruefungen();
  }
  for (const dir of tmpDirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows-Handle: Temp-Rest ist unkritisch */
    }
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');
const EINTRAG = '---\ndatum: 2026-12-19\n---\n\nEintrag des Tages.\n';
const EIGENE_ZEILE = 'Eine Zeile des Anwenders, noch nicht gespeichert.';
const REL = 'Journal/2026-12-19.md';
const ANGABEN = { journal: 'Tagebuch', 'journal-date': '2026-12-19' };

function ordner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-journal-fenster-'));
  tmpDirs.push(dir);
  return dir;
}

function schreibe(root, rel, inhalt) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, inhalt, 'utf8');
  return p;
}

function kanaele(root) {
  const handlers = new Map();
  registerJournalIpc((name, fn) => handlers.set(name, fn), {
    senderWindow: () => ({ id: 2 }),
    areaOfWindow: () => ({ rootPath: root }),
    broadcast: () => {},
    readAreaJournalsConfig: async () => undefined,
    getStore: () => null,
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddOnSave: async () => ({ ok: true }),
  });
  const ev = { sender: { id: 2 } };
  return (kanal, params) => handlers.get(kanal)(ev, params);
}

function fenster() {
  const meldungen = [];
  return {
    meldungen,
    isDestroyed: () => false,
    webContents: { send: (...args) => meldungen.push(args) },
  };
}

async function warteBis(bedingung, frist = 8000) {
  const ende = Date.now() + frist;
  while (Date.now() < ende) {
    if (bedingung()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return bedingung();
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Zwei Fenster (Kennung 1 und 2) beobachten dieselbe Datei.
async function beobachteInZweiFenstern(datei) {
  const f1 = fenster();
  const f2 = fenster();
  const fensterListe = new Map([
    [1, f1],
    [2, f2],
  ]);
  beobachtung = createFileWatching({ windows: () => fensterListe });
  beobachtung.watchFile(datei, 1);
  beobachtung.watchFile(datei, 2);
  // Die Beobachtung braucht einen Augenblick, bis sie Ereignisse liefert.
  await pause(400);
  return { f1, f2 };
}

describe('Einzeln beim Öffnen: Eintrag in einem Fenster offen (4T-002899, AK2)', () => {
  it('ein Fenster hält einen abweichenden ungespeicherten Stand: die Datei bleibt unverändert', async () => {
    const root = ordner();
    const ziel = schreibe(root, REL, EINTRAG);
    // Fenster 1 hat eine Zeile ergänzt und nicht gespeichert.
    overlay.setBufferOverlay(ziel, `${EINTRAG}\n${EIGENE_ZEILE}\n`, 1, true);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: REL,
      properties: ANGABEN,
    });
    expect(res).toEqual({ ok: true, geaendert: false, ungespeichert: true });
    expect(lies(ziel)).toBe(EINTRAG);
  });

  it('der Stand gilt als ungespeichert, auch wenn der Text dem der Platte gleicht', async () => {
    const root = ordner();
    const ziel = schreibe(root, REL, EINTRAG);
    // Der Reiter führt sein Merkmal «geändert», der Text ist derselbe: Das
    // Fenster fragte nach einer Änderung der Datei trotzdem.
    overlay.setBufferOverlay(ziel, EINTRAG, 1, true);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: REL,
      properties: ANGABEN,
    });
    expect(res).toEqual({ ok: true, geaendert: false, ungespeichert: true });
    expect(lies(ziel)).toBe(EINTRAG);
  });

  it('ein Fenster meldet einen abweichenden Text ohne Merkmal «ungespeichert»: die Datei bleibt unverändert', async () => {
    const root = ordner();
    const ziel = schreibe(root, REL, EINTRAG);
    // Zweitblick Runde 1, Befund 2: Allein der Text-Vergleich trägt diesen Fall.
    overlay.setBufferOverlay(ziel, `${EINTRAG}\n${EIGENE_ZEILE}\n`, 1, false);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: REL,
      properties: ANGABEN,
    });
    expect(res).toEqual({ ok: true, geaendert: false, ungespeichert: true });
    expect(lies(ziel)).toBe(EINTRAG);
  });

  it('das aufrufende Fenster nennt den Eintrag selbst als ungespeichert: die Datei bleibt unverändert', async () => {
    const root = ordner();
    const ziel = schreibe(root, REL, EINTRAG);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: REL,
      properties: ANGABEN,
      ungespeichert: [ziel],
      keinUtf8: [],
    });
    expect(res).toEqual({ ok: true, geaendert: false, ungespeichert: true });
    expect(lies(ziel)).toBe(EINTRAG);
  });

  it('eine Liste ungespeicherter Pfade, die keine Liste aus Texten ist, wird abgewiesen', async () => {
    const root = ordner();
    const ziel = schreibe(root, REL, EINTRAG);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: REL,
      properties: ANGABEN,
      ungespeichert: 'kein Feld',
    });
    expect(res).toEqual({ ok: false, error: 'invalid input' });
    expect(lies(ziel)).toBe(EINTRAG);
  });

  it('unverändert offen: die Datei wird ergänzt, das andere Fenster bekommt die Änderungs-Meldung, das aufrufende nicht', async () => {
    const root = ordner();
    const ziel = schreibe(root, REL, EINTRAG);
    // Beide Fenster halten den Eintrag unverändert offen und haben das gemeldet.
    overlay.setBufferOverlay(ziel, EINTRAG, 1, false);
    overlay.setBufferOverlay(ziel, EINTRAG, 2, false);
    const { f1, f2 } = await beobachteInZweiFenstern(ziel);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: REL,
      properties: ANGABEN,
    });
    expect(res).toEqual({ ok: true, geaendert: true });
    expect(lies(ziel)).toContain('journal: Tagebuch');
    // Gemerkt mit der Kennung des aufrufenden Fensters (2), nie ohne Fenster;
    // ein Merker ohne Fenster unterdrückte die Meldung für alle Fenster.
    expect(await selbstSchreib.eigenerStand(ziel)).toEqual({ fenster: 2 });
    // Das andere Fenster lädt nach. Das aufrufende lädt selbst nach, bevor es
    // den Eintrag zeigt, und bekommt keine verspätete Meldung (Zweitblick
    // Runde 1, Befund 1).
    expect(await warteBis(() => f1.meldungen.length > 0)).toBe(true);
    expect(f1.meldungen).toEqual([['file:changed', ziel, { grund: 'anderesFenster' }]]);
    await pause(600);
    expect(f2.meldungen).toEqual([]);
  });
});

describe('Einzeln beim Öffnen: Eintrag in keinem Fenster offen (4T-002899, AK3)', () => {
  it('ergänzt wie bisher', async () => {
    const root = ordner();
    const ziel = schreibe(root, REL, EINTRAG);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: REL,
      properties: ANGABEN,
    });
    expect(res).toEqual({ ok: true, geaendert: true });
    expect(lies(ziel)).toContain('journal: Tagebuch');
    expect(lies(ziel)).toContain('journal-date: 2026-12-19');
    expect(lies(ziel)).toContain('Eintrag des Tages.');
  });

  it('ein vollständiger Eintrag gilt als unverändert, auch wenn ein Fenster ihn ungespeichert hält', async () => {
    const root = ordner();
    const ziel = schreibe(root, REL, EINTRAG);
    overlay.setBufferOverlay(ziel, `${EINTRAG}\n${EIGENE_ZEILE}\n`, 1, true);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: REL,
      properties: { datum: '2026-12-19' },
    });
    expect(res).toEqual({ ok: true, geaendert: false });
    expect(lies(ziel)).toBe(EINTRAG);
  });
});

describe('Gesammelt über das Kommando (4T-002899, AK4 und AK8)', () => {
  it('übergeht den Eintrag mit ungespeicherten Änderungen, nennt ihn eigens und ergänzt die übrigen', async () => {
    const root = ordner();
    const offen = schreibe(root, REL, EINTRAG);
    const unveraendertOffen = schreibe(root, 'Journal/2026-12-18.md', EINTRAG);
    const geschlossen = schreibe(root, 'Journal/2026-12-17.md', EINTRAG);
    overlay.setBufferOverlay(offen, `${EINTRAG}\n${EIGENE_ZEILE}\n`, 1, true);
    overlay.setBufferOverlay(unveraendertOffen, EINTRAG, 1, false);
    const res = await kanaele(root)('journals:ergaenzePropertiesBatch', {
      eintraege: [
        { relPath: REL, properties: ANGABEN },
        { relPath: 'Journal/2026-12-18.md', properties: ANGABEN },
        { relPath: 'Journal/2026-12-17.md', properties: ANGABEN },
      ],
    });
    // Der übergangene Eintrag zählt weder als geändert noch als Fehler.
    expect(res).toEqual({
      ok: true,
      geaendert: 2,
      unveraendert: 0,
      fehler: 0,
      abgewiesen: [],
      zusammenstoesse: [],
      belegt: [],
      ungespeichert: [REL],
      keinUtf8: [],
    });
    expect(lies(offen)).toBe(EINTRAG);
    expect(lies(unveraendertOffen)).toContain('journal: Tagebuch');
    expect(lies(geschlossen)).toContain('journal: Tagebuch');
  });

  it('übergeht auch den Eintrag, den das aufrufende Fenster selbst als ungespeichert nennt', async () => {
    const root = ordner();
    const offen = schreibe(root, REL, EINTRAG);
    const anderer = schreibe(root, 'Journal/2026-12-18.md', EINTRAG);
    const res = await kanaele(root)('journals:ergaenzePropertiesBatch', {
      eintraege: [
        { relPath: REL, properties: ANGABEN },
        { relPath: 'Journal/2026-12-18.md', properties: ANGABEN },
      ],
      ungespeichert: [offen],
      keinUtf8: [],
    });
    expect(res.geaendert).toBe(1);
    expect(res.fehler).toBe(0);
    expect(res.ungespeichert).toEqual([REL]);
    expect(lies(offen)).toBe(EINTRAG);
    expect(lies(anderer)).toContain('journal: Tagebuch');
  });

  it('ohne offenes Fenster wie bisher, mit leerer Liste der übergangenen', async () => {
    const root = ordner();
    const ziel = schreibe(root, REL, EINTRAG);
    const res = await kanaele(root)('journals:ergaenzePropertiesBatch', {
      eintraege: [{ relPath: REL, properties: ANGABEN }],
    });
    expect(res).toEqual({
      ok: true,
      geaendert: 1,
      unveraendert: 0,
      fehler: 0,
      abgewiesen: [],
      zusammenstoesse: [],
      belegt: [],
      ungespeichert: [],
      keinUtf8: [],
    });
    expect(lies(ziel)).toContain('journal: Tagebuch');
  });
});
