// Epic 3E-000451, Befund 1 der Runde 3 des Sicherheits-Reviews vom 2026-11-29:
// Ein Zusammenstoß beim Speichern gibt den vorgefundenen Stand (`vorgefunden`)
// nur heraus, wenn das Fenster die Datei auch über `file:read` lesen dürfte.
// Sonst wäre `file:save` mit einer falschen Erwartung ein Lese-Weg um die
// Bereichs-Grenze herum (Bedrohungsmodell der Architektur, Zeile «IPC»).
//
// Belegt wird:
// - Liegt die Datei im gebundenen Bereich, trägt der Zusammenstoß den Text.
// - Liegt sie außerhalb, trägt er keinen Text; geschrieben ist nichts.
// - Ohne gebundenen Bereich bleibt es beim Text (wie `file:read`).
// - Eine Begleitdatei der Historie (`.mdd`) gibt ihren Text nie heraus, wie
//   `file:read` sie nie öffnet.
// Rot-Probe: Ohne die Prüfung in `mitVorgefundenemStand` (files.js) tragen die
// Fälle «außerhalb» und «Begleitdatei» den fremden Text, und die Zusicherung
// kippt. Der Fall zum erzwungenen Speichern ist eine Gegenprobe.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');

const tmpDirs = [];
afterEach(() => {
  reihe._ruecksetzenFuerPruefungen();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function ordner() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-vorgefunden-'));
  tmpDirs.push(d);
  return d;
}

function datei(dir, name, inhalt) {
  const p = path.join(dir, name);
  fs.writeFileSync(p, inhalt, 'utf8');
  return p;
}

// Die Kanäle mit einem Fenster, das an `bereich` gebunden ist (null: ohne).
function kanaele(bereich) {
  const handlers = new Map();
  registerFilesIpc((k, fn) => handlers.set(k, fn), {
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
      showSaveDialog: async () => ({ canceled: true }),
    },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => (bereich ? { rootPath: bereich } : null),
    tForWindow: (_w, k) => k,
    isMddPath: (p) => /\.mdd[ab]?$/i.test(p),
    isMarkdownPath: (p) => /\.md$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddExternalOnOpen: async () => {},
    recordMddOnSave: async () => ({ ok: true }),
    saveGuard,
    pushRecent: () => {},
    getStore: () => null,
    readAreaLinks: async () => [],
  });
  const ev = { sender: { id: 1 } };
  return {
    speichere: (p, text, opts) => handlers.get('file:save')(ev, p, text, opts),
    lies: (p) => handlers.get('file:read')(ev, p),
  };
}

describe('Zusammenstoß beim Speichern und Bereichs-Grenze (3E-000451, Runde 3, Befund 1)', () => {
  it('im gebundenen Bereich trägt der Zusammenstoß den vorgefundenen Stand', async () => {
    const bereich = ordner();
    const p = datei(bereich, 'Notiz.md', 'fremder Stand\n');
    const k = kanaele(bereich);
    const res = await k.speichere(p, 'eigener Stand\n', { expected: 'gelesener Stand\n' });
    expect(res.reason).toBe('conflict');
    expect(res.vorgefunden).toBe('fremder Stand\n');
  });

  it('außerhalb des gebundenen Bereichs trägt er keinen Text, und nichts ist geschrieben', async () => {
    const bereich = ordner();
    const fremd = datei(ordner(), 'Geheim.md', 'geheimer Inhalt\n');
    const k = kanaele(bereich);
    // Gegenprobe: Der Lese-Kanal weist dieselbe Datei ab.
    expect((await k.lies(fremd)).error).toBe('outside-area');
    const res = await k.speichere(fremd, 'x', { expected: 'y' });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('conflict');
    expect(res).not.toHaveProperty('vorgefunden');
    expect(JSON.stringify(res)).not.toContain('geheimer Inhalt');
    expect(fs.readFileSync(fremd, 'utf8')).toBe('geheimer Inhalt\n');
  });

  // Gegenprobe ohne eigene Rot-Probe: Die Abweisung eines erzwungenen
  // Speicherns ohne Stand ist älter als die Lese-Grenze (Zweitblick am Epic,
  // Runde 2, Hinweis 3); der Fall hält fest, dass sie auch hier greift.
  it('Gegenprobe: ein erzwungenes Speichern ohne Stand bleibt abgewiesen', async () => {
    const bereich = ordner();
    const fremd = datei(ordner(), 'Geheim.md', 'geheimer Inhalt\n');
    const k = kanaele(bereich);
    const res = await k.speichere(fremd, 'x', { expected: undefined, force: true });
    expect(res.code).toBe('force-ohne-stand');
    expect(fs.readFileSync(fremd, 'utf8')).toBe('geheimer Inhalt\n');
  });

  it('ohne gebundenen Bereich bleibt der vorgefundene Stand erhalten wie bei file:read', async () => {
    const p = datei(ordner(), 'Notiz.md', 'fremder Stand\n');
    const k = kanaele(null);
    const res = await k.speichere(p, 'eigener Stand\n', { expected: 'gelesener Stand\n' });
    expect(res.reason).toBe('conflict');
    expect(res.vorgefunden).toBe('fremder Stand\n');
  });

  it('eine Begleitdatei der Historie gibt ihren Text nie heraus', async () => {
    const bereich = ordner();
    const mdd = datei(bereich, 'Notiz.mdd', 'Historie\n');
    const k = kanaele(bereich);
    const res = await k.speichere(mdd, 'x', { expected: 'y' });
    expect(res).not.toHaveProperty('vorgefunden');
    expect(JSON.stringify(res)).not.toContain('Historie');
  });
});
