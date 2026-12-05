// 4T-002879 (Epic 3E-000451): Die Teil-Zuordnung beim Umbenennen
// (`rewritePartBase` in src/main/documents/document-parts-io.js, Weg W9)
// schreibt im Platz der Datei, vergleicht vor dem Schreiben und stellt am
// frischen Stand erneut um. Der Verlust-Fall V5 steht in
// test/unit/verweise-journal-buch-verlust.test.js; hier stehen der dreimalige
// Zusammenstoß (AK3) und das Übergehen einer Datei ohne Zuordnungs-Zeile.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fsp = require('node:fs/promises');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { rewritePartBase } = require('../../src/main/documents/document-parts-io.js');
const { readPartLine, writePartLine } = require('../../src/shared/document-parts.js');

const tmpDirs = [];

afterEach(async () => {
  vi.restoreAllMocks();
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

function teil(base) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-teil-reihe-'));
  tmpDirs.push(dir);
  const roh = writePartLine('## Zweiter Teil\n\nText.\n', { index: 2, base });
  const ziel = path.join(dir, `${base}.part-002.md`);
  fs.writeFileSync(ziel, roh.text, 'utf8');
  return ziel;
}

describe('Teil-Zuordnung über den Baustein (4T-002879, Weg W9)', () => {
  it('dreimal eingeschobene Änderung: `collision`, die Zeile bleibt beim alten Grundnamen', async () => {
    const ziel = teil('Alt');
    const original = fsp.readFile;
    let lesen = 0;
    vi.spyOn(fsp, 'readFile').mockImplementation(async (p, ...rest) => {
      const alt = await original.call(fsp, p, ...rest);
      if (typeof p === 'string' && path.resolve(p) === path.resolve(ziel)) {
        lesen += 1;
        fs.appendFileSync(ziel, `\nFremder Absatz ${lesen}\n`, 'utf8');
      }
      return alt;
    });
    const res = await rewritePartBase([ziel], 'Neu');
    expect(res).toEqual({ ok: false, error: 'collision', code: 'collision', pfad: ziel });
    expect(lesen).toBe(3);
    expect(readPartLine(lies(ziel)).base).toBe('Alt');
    expect(lies(ziel)).toContain('Fremder Absatz 3');
  });

  it('eine Datei ohne Zuordnungs-Zeile und eine schon passende werden übergangen', async () => {
    const passend = teil('Neu');
    const ohne = path.join(path.dirname(passend), 'Ohne.md');
    fs.writeFileSync(ohne, '# Ohne Zeile\n', 'utf8');
    const vorher = lies(passend);
    const res = await rewritePartBase([passend, ohne], 'Neu');
    expect(res).toEqual({ ok: true, geaendert: 0 });
    expect(lies(passend)).toBe(vorher);
    expect(lies(ohne)).toBe('# Ohne Zeile\n');
  });

  it('belegte Schreib-Sperre: `busy`, die Zeile bleibt beim alten Grundnamen', async () => {
    const ziel = teil('Alt');
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });
    const res = await rewritePartBase([ziel], 'Neu');
    expect(res).toEqual({ ok: false, error: 'busy', code: 'busy', pfad: ziel });
    expect(readPartLine(lies(ziel)).base).toBe('Alt');
  });

  it('stellt um und zählt die geänderte Datei', async () => {
    const ziel = teil('Alt');
    const res = await rewritePartBase([ziel], 'Neu');
    expect(res).toEqual({ ok: true, geaendert: 1 });
    expect(readPartLine(lies(ziel))).toMatchObject({ base: 'Neu', index: 2 });
  });
});
