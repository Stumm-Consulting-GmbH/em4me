// 4T-002879 (Epic 3E-000451): Das Nachführen der Verweise nach einer
// Umbenennung (`applyLinkUpdatesForRename` in src/main/documents/link-update.js,
// Weg W8) schreibt im Platz der Datei, vergleicht vor dem Schreiben und schreibt
// am frischen Stand erneut um. Der Verlust-Fall V5 steht in
// test/unit/verweise-journal-buch-verlust.test.js; hier stehen die übrigen
// Ausgänge:
//   - dreimal eingeschobene Änderung: die Datei steht in `failed` mit `error`
//     und `code` `collision`, nichts geschrieben (AK3, Festlegung 3 aus
//     4T-002906);
//   - eine Datei ohne Verweis auf die umbenannte Datei bleibt unberührt.
//
// **Einschub** über die mitgegebene Naht `resolveHistoryFor`, die der Weg nach
// dem Lesen und vor dem Schreiben ruft (Vorbild: der Verlust-Fall V5).
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');

const tmpDirs = [];

afterEach(async () => {
  try {
    await vi.waitFor(() => expect(reihe._tafelGroesse()).toBe(0), { timeout: 2000, interval: 5 });
  } finally {
    reihe._ruecksetzenFuerPruefungen();
  }
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');
const FREMD = 'Fremder Absatz, geschrieben zwischen Lesen und Schreiben.';

function ordner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-verweise-reihe-'));
  tmpDirs.push(dir);
  return dir;
}

function schreibe(root, rel, inhalt) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, inhalt, 'utf8');
  return p;
}

// Umbenennung «Alt» zu «Neu»; `einschub` läuft an der Naht für jede Datei.
async function benenneUm(root, einschub) {
  const alt = schreibe(root, 'Alt.md', '# Alt\n');
  const neu = path.join(root, 'Neu.md');
  fs.renameSync(alt, neu);
  const { applyLinkUpdatesForRename } = createLinkUpdate({
    areaOfWindow: () => ({ rootPath: root }),
    isMarkdownPath: (p) => /\.(md|markdown|mdown|mkd)$/i.test(p),
    resolveHistoryFor: async (_owner, pfad) => {
      einschub(pfad);
      return { effective: false };
    },
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
  });
  return applyLinkUpdatesForRename({}, [{ from: alt, to: neu }], neu);
}

describe('Verweise nachführen über den Baustein (4T-002879, W8)', () => {
  it('dreimal eingeschoben: `collision` in `failed`, der Verweis ist nicht umgeschrieben', async () => {
    const root = ordner();
    const ziel = schreibe(root, 'Quelle.md', 'Siehe [[Alt]].\n');
    let einschuebe = 0;
    const ergebnis = await benenneUm(root, (pfad) => {
      if (path.resolve(pfad) !== path.resolve(ziel)) return;
      einschuebe += 1;
      fs.appendFileSync(ziel, `\n${FREMD} ${einschuebe}\n`, 'utf8');
    });
    expect(einschuebe).toBe(3);
    expect(ergebnis.updated).toEqual([]);
    expect(ergebnis.failed).toEqual([{ path: ziel, error: 'collision', code: 'collision' }]);
    expect(lies(ziel)).toContain('[[Alt]]');
    expect(lies(ziel)).not.toContain('[[Neu]]');
    expect(lies(ziel)).toContain(`${FREMD} 3`);
  });

  it('belegte Schreib-Sperre: `busy` in `failed`, der Verweis ist nicht umgeschrieben', async () => {
    const root = ordner();
    const ziel = schreibe(root, 'Quelle.md', 'Siehe [[Alt]].\n');
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });
    const ergebnis = await benenneUm(root, () => {});
    expect(ergebnis.updated).toEqual([]);
    expect(ergebnis.failed).toEqual([{ path: ziel, error: 'busy', code: 'busy' }]);
    expect(lies(ziel)).toBe('Siehe [[Alt]].\n');
  });

  it('eine Datei ohne Verweis bleibt unberührt, die Datei mit Verweis wird umgeschrieben', async () => {
    const root = ordner();
    const ziel = schreibe(root, 'Quelle.md', 'Siehe [[Alt]].\n');
    const fremd = schreibe(root, 'Andere.md', 'Kein Verweis.\n');
    const vorher = fs.statSync(fremd).mtimeMs;
    const ergebnis = await benenneUm(root, () => {});
    expect(ergebnis.failed).toEqual([]);
    expect(ergebnis.updated).toEqual([{ path: ziel, count: 1 }]);
    expect(lies(ziel)).toBe('Siehe [[Neu]].\n');
    expect(lies(fremd)).toBe('Kein Verweis.\n');
    expect(fs.statSync(fremd).mtimeMs).toBe(vorher);
  });
});
