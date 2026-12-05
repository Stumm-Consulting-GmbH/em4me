// Epic 3E-000451, Zweitblick vom 2026-11-29, Hinweise 4 und 5: Scheitert das
// Schreiben eines späteren Teils eines geteilten Dokuments, stehen die Teile
// davor schon da. Der Baustein `ersetzeTeileVerglichen` (schreib-reihe.js)
// kennzeichnet diesen Ausgang mit `stufe: 'schreiben'`, und
// `writeDocumentParts` (document-parts-io.js) meldet daraus die geschriebenen
// Teile, auch wenn der Fehler keinen Fehler-Code trägt.
//
// Rot-Probe: Mit der früheren Unterscheidung am Fehler-Code meldet der Fall
// ohne Code eine leere Liste, obwohl der erste Teil geschrieben ist.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const atomicWrite = require('../../src/main/documents/atomic-write.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { writeDocumentParts } = require('../../src/main/documents/document-parts-io.js');
const { planeZerlegung, schreibReihenfolge } = require('../../src/shared/document-split.js');

const wurzeln = [];
afterEach(() => {
  vi.restoreAllMocks();
  reihe._ruecksetzenFuerPruefungen();
  for (const w of wurzeln.splice(0)) {
    fs.rmSync(w, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

const abschnitt = (marke, fuellung) => `# ${marke}\n${marke.toLowerCase().repeat(fuellung)}\n`;

// Ein Dokument, das bei kleiner Schwelle in drei Teile zerfällt.
function erstzerlegung() {
  const w = fs.mkdtempSync(path.join(os.tmpdir(), 'teile-schreibfehler-'));
  wurzeln.push(w);
  const kopfPfad = path.join(w, 'Gross.md');
  const text = abschnitt('Eins', 40) + abschnitt('Zwei', 40) + abschnitt('Drei', 40);
  fs.writeFileSync(kopfPfad, text, 'utf8');
  const plan = planeZerlegung({ text, base: 'Gross', schwelle: 100 });
  const reihenfolge = schreibReihenfolge(plan.teile).filter((t) => t.geaendert);
  const pfadVon = (t) => t.pfad || path.join(w, `${t.basename}.md`);
  return { kopfPfad, plan, pfade: reihenfolge.map(pfadVon) };
}

// Lässt das Schreiben des zweiten Teils mit `fehler` scheitern.
function zweitesSchreibenScheitert(fehler) {
  const echt = atomicWrite.ersetzeDatei;
  let aufrufe = 0;
  vi.spyOn(atomicWrite, 'ersetzeDatei').mockImplementation(async (...args) => {
    aufrufe += 1;
    if (aufrufe === 2) return fehler;
    return echt(...args);
  });
}

describe('Schreibfehler an einem späteren Teil (Zweitblick 3E-000451, Hinweise 4 und 5)', () => {
  it('ohne Fehler-Code sind die Teile davor als geschrieben gemeldet', async () => {
    const { kopfPfad, plan, pfade } = erstzerlegung();
    expect(pfade.length).toBeGreaterThan(2);
    zweitesSchreibenScheitert({ ok: false, error: 'Schreiben gescheitert' });
    const res = await writeDocumentParts(kopfPfad, plan.teile);
    expect(res.ok).toBe(false);
    expect(res.stufe).toBe('schreiben');
    expect(res.pfad).toBe(pfade[1]);
    expect(res.geschrieben).toEqual([pfade[0]]);
    expect(fs.existsSync(pfade[0])).toBe(true);
  });

  it('mit Fehler-Code ebenso', async () => {
    const { kopfPfad, plan, pfade } = erstzerlegung();
    zweitesSchreibenScheitert({ ok: false, error: 'voll', code: 'ENOSPC' });
    const res = await writeDocumentParts(kopfPfad, plan.teile);
    expect(res.code).toBe('ENOSPC');
    expect(res.geschrieben).toEqual([pfade[0]]);
  });

  it('ein Zusammenstoß vor dem Schreiben meldet nichts als geschrieben', async () => {
    const { kopfPfad, plan, pfade } = erstzerlegung();
    const vergleich = pfade.map((pfad) => ({ pfad, content: 'anders gelesen' }));
    const res = await reihe.inDerReihe([kopfPfad, ...pfade], () =>
      writeDocumentParts(kopfPfad, plan.teile, { vergleich }),
    );
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('conflict');
    expect(res.geschrieben).toEqual([]);
  });
});
