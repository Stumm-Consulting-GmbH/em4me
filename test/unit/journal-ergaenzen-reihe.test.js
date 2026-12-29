// 4T-002879 (Epic 3E-000451): Journal-Eigenschaften einzeln (Kanal
// `journals:ergaenzeProperties`, Weg W10) und gesammelt
// (`journals:ergaenzePropertiesBatch`, Weg W11) schreiben im Platz der Datei,
// vergleichen vor dem Schreiben und ergänzen am frischen Stand erneut. Der
// Verlust-Fall V5 steht in test/unit/verweise-journal-buch-verlust.test.js; hier
// stehen die übrigen Ausgänge:
//   - dreimal eingeschobene Änderung: einzeln `collision`, gesammelt in der
//     Liste `zusammenstoesse`, nichts geschrieben (AK3);
//   - der echte Definitions-Schutz mit einer Rolle ohne `define`, aufgebaut wie
//     in test/unit/aufgaben-abfrage-reihe.test.js (AK6): Das Ergänzen eines
//     `db-table` weist der Baustein ab, gesammelt mit der Liste `abgewiesen`;
//     die übrigen Einträge eines Stapels werden geschrieben (Festlegung 3 aus
//     4T-002906).
//
// **Einschub** über einen Spion auf `node:fs/promises.readFile`, den der Weg
// zum Lesen ruft; er hängt nach jedem Lesen der Ziel-Datei einen fremden Absatz
// an.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fsp = require('node:fs/promises');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { registerJournalIpc } = require('../../src/main/ipc/area-journals.js');
const { erzeugeDefinitionsSchutz } = require('../../src/main/database/definitions-schutz.js');
const { erzeugeRechteFuer } = require('../../src/main/database/record-regel-berechtigung.js');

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
const FREMD = 'Fremder Absatz, geschrieben zwischen Lesen und Schreiben.';
const EINTRAG = '---\ndatum: 2026-11-27\n---\n\nEintrag des Tages.\n';

function ordner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-journal-reihe-'));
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
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => ({ rootPath: root }),
    broadcast: () => {},
    mddStore: {},
    readAreaJournalsConfig: async () => undefined,
    getStore: () => null,
    resolveHistoryFor: async () => ({ effective: false }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => ({ ok: true }),
  });
  const ev = { sender: { id: 1 } };
  return (kanal, params) => handlers.get(kanal)(ev, params);
}

// Nach jedem Lesen der Ziel-Datei ein fremder Absatz: Jeder Vergleich vor dem
// Schreiben findet einen anderen Stand.
function schiebeImmerEin(ziel) {
  const spur = { lesen: 0 };
  const original = fsp.readFile;
  vi.spyOn(fsp, 'readFile').mockImplementation(async (p, ...rest) => {
    const alt = await original.call(fsp, p, ...rest);
    if (typeof p === 'string' && path.resolve(p) === path.resolve(ziel)) {
      spur.lesen += 1;
      fs.appendFileSync(ziel, `\n${FREMD} ${spur.lesen}\n`, 'utf8');
    }
    return alt;
  });
  return spur;
}

describe('Dreimal eingeschobene Änderung (4T-002879, AK3)', () => {
  it('einzeln: `collision` nach drei Versuchen, die Angabe ist nicht geschrieben', async () => {
    const root = ordner();
    const ziel = schreibe(root, 'Journal/2026-11-27.md', EINTRAG);
    const spur = schiebeImmerEin(ziel);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: 'Journal/2026-11-27.md',
      properties: { stimmung: 'gut' },
    });
    expect(res).toEqual({ ok: false, error: 'collision' });
    expect(spur.lesen).toBe(3);
    expect(lies(ziel)).not.toContain('stimmung');
    expect(lies(ziel)).toContain(`${FREMD} 3`);
  });

  it('gesammelt: die Datei steht in `zusammenstoesse`, die übrigen werden geschrieben', async () => {
    const root = ordner();
    const ziel = schreibe(root, 'Journal/2026-11-27.md', EINTRAG);
    const anderer = schreibe(root, 'Journal/2026-11-26.md', EINTRAG);
    schiebeImmerEin(ziel);
    const res = await kanaele(root)('journals:ergaenzePropertiesBatch', {
      eintraege: [
        { relPath: 'Journal/2026-11-27.md', properties: { stimmung: 'gut' } },
        { relPath: 'Journal/2026-11-26.md', properties: { stimmung: 'gut' } },
      ],
    });
    expect(res).toEqual({
      ok: true,
      geaendert: 1,
      unveraendert: 0,
      fehler: 1,
      abgewiesen: [],
      zusammenstoesse: ['Journal/2026-11-27.md'],
      belegt: [],
      ungespeichert: [],
      keinUtf8: [],
    });
    expect(lies(ziel)).not.toContain('stimmung');
    expect(lies(anderer)).toContain('stimmung: gut');
  });

  it('belegte Schreib-Sperre: einzeln `busy`, gesammelt in der Liste `belegt`', async () => {
    const root = ordner();
    const ziel = schreibe(root, 'Journal/2026-11-27.md', EINTRAG);
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });
    const rufe = kanaele(root);
    const einzeln = await rufe('journals:ergaenzeProperties', {
      relPath: 'Journal/2026-11-27.md',
      properties: { stimmung: 'gut' },
    });
    expect(einzeln).toEqual({ ok: false, error: 'busy' });
    const gesammelt = await rufe('journals:ergaenzePropertiesBatch', {
      eintraege: [{ relPath: 'Journal/2026-11-27.md', properties: { stimmung: 'gut' } }],
    });
    expect(gesammelt).toEqual({
      ok: true,
      geaendert: 0,
      unveraendert: 0,
      fehler: 1,
      abgewiesen: [],
      zusammenstoesse: [],
      belegt: ['Journal/2026-11-27.md'],
      ungespeichert: [],
      keinUtf8: [],
    });
    expect(lies(ziel)).toBe(EINTRAG);
  });

  it('ein vollständiger Eintrag bleibt unberührt und zählt als unverändert', async () => {
    const root = ordner();
    const ziel = schreibe(root, 'Journal/2026-11-27.md', EINTRAG);
    const vorher = fs.statSync(ziel).mtimeMs;
    const rufe = kanaele(root);
    const einzeln = await rufe('journals:ergaenzeProperties', {
      relPath: 'Journal/2026-11-27.md',
      properties: { datum: '2026-11-27' },
    });
    expect(einzeln).toEqual({ ok: true, geaendert: false });
    expect(lies(ziel)).toBe(EINTRAG);
    expect(fs.statSync(ziel).mtimeMs).toBe(vorher);
  });
});

// Der echte Definitions-Schutz (4T-002906), aufgebaut wie in
// test/unit/aufgaben-abfrage-reihe.test.js. Die Rolle «assistant» hat an der
// Tabelle Library kein `define`. Das Ergänzen eines fehlenden `db-table` macht
// aus einem Journal-Eintrag eine Tabelle und ändert damit die Definition.
const TABELLE = [
  '---',
  'db-table:',
  '  name: Library',
  '  fields:',
  '    - name: title',
  '      type: string',
  '  key: title',
  '  lastId: 0',
  '---',
  '',
  '# Library',
  '',
].join('\n');
const STECKBRIEF = [
  '---',
  'db-database:',
  '  name: Library',
  '  roles:',
  '    assistant:',
  '      Library: [update]',
  '  defaultRole: assistant',
  '---',
  '',
  '# Library Database',
  '',
].join('\n');

function echterSchutz(root, zaehler) {
  const tabelle = schreibe(root, 'Library.md', TABELLE);
  const datenbank = schreibe(root, 'Library Database.md', STECKBRIEF);
  const marken = new Map([
    [tabelle, ['table']],
    [datenbank, ['database']],
  ]);
  const rechteFuer = erzeugeRechteFuer({
    tabellenSicht: () => ({ status: 'ready', sicht: { dbKindsPerFile: marken } }),
    fsp: fs.promises,
    herkunft: () => ({ benutzer: 'max', rechner: 'pc' }),
  });
  const schutz = erzeugeDefinitionsSchutz({
    tabellenSicht: () => ({ status: 'ready', meta: { wurzel: root } }),
    rechteFuer,
    erweiterungAktiv: () => true,
  });
  const wurzeln = [];
  reihe.setzeDefinitionsPruefung(async (frage) => {
    zaehler.fragen += 1;
    wurzeln.push(frage.bereichsWurzel);
    return schutz(frage);
  });
  return { tabelle, wurzeln };
}

describe('Echter Definitions-Schutz am Ergänzen der Journal-Eigenschaften (4T-002879, AK6)', () => {
  it('einzeln: eine Angabe ohne Definitions-Bezug wird geschrieben, eine Frage mit der Bereichs-Wurzel', async () => {
    const root = ordner();
    const zaehler = { fragen: 0 };
    const { tabelle, wurzeln } = echterSchutz(root, zaehler);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: 'Library.md',
      properties: { stimmung: 'gut' },
    });
    expect(res).toEqual({ ok: true, geaendert: true });
    expect(lies(tabelle)).toContain('stimmung: gut');
    expect(zaehler.fragen).toBe(1);
    expect(wurzeln).toEqual([root]);
  });

  it('einzeln: das Ergänzen von `db-table` weist der Baustein ab, mit Urteil, ohne erneuten Versuch', async () => {
    const root = ordner();
    const zaehler = { fragen: 0 };
    echterSchutz(root, zaehler);
    const ziel = schreibe(root, 'Journal/2026-11-27.md', EINTRAG);
    const res = await kanaele(root)('journals:ergaenzeProperties', {
      relPath: 'Journal/2026-11-27.md',
      properties: { 'db-table': 'Library' },
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('definitionAbgewiesen');
    expect(res.urteil).toEqual({
      code: 'defineNichtErlaubt',
      art: 'tabelle',
      rolle: 'assistant',
      tabelle: '2026-11-27',
    });
    expect(lies(ziel)).toBe(EINTRAG);
    expect(zaehler.fragen).toBe(1);
  });

  it('gesammelt: die abgewiesene Datei steht in `abgewiesen`, die übrigen werden geschrieben', async () => {
    const root = ordner();
    const zaehler = { fragen: 0 };
    echterSchutz(root, zaehler);
    const ziel = schreibe(root, 'Journal/2026-11-27.md', EINTRAG);
    const anderer = schreibe(root, 'Journal/2026-11-26.md', EINTRAG);
    const res = await kanaele(root)('journals:ergaenzePropertiesBatch', {
      eintraege: [
        { relPath: 'Journal/2026-11-27.md', properties: { 'db-table': 'Library' } },
        { relPath: 'Journal/2026-11-26.md', properties: { stimmung: 'gut' } },
      ],
    });
    expect(res).toMatchObject({ ok: true, geaendert: 1, unveraendert: 0, fehler: 1 });
    expect(res.abgewiesen).toHaveLength(1);
    expect(res.abgewiesen[0].relPath).toBe('Journal/2026-11-27.md');
    expect(res.abgewiesen[0].urteil).toEqual({
      code: 'defineNichtErlaubt',
      art: 'tabelle',
      rolle: 'assistant',
      tabelle: '2026-11-27',
    });
    expect(res.zusammenstoesse).toEqual([]);
    expect(res.belegt).toEqual([]);
    expect(lies(ziel)).toBe(EINTRAG);
    expect(lies(anderer)).toContain('stimmung: gut');
    expect(zaehler.fragen).toBe(2);
  });
});
