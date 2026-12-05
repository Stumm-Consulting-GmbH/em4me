// 4T-002877 (Epic 3E-000451, Story 4S-001262): Abhaken aus der Aufgaben-Abfrage
// (Kanal `task:applyLineEdit`, Weg W5) und Ereignis-Angaben (Kanal
// `events:applyFrontmatterEdit`, Weg W6) schreiben im Platz der Datei, vergleichen
// vor dem Schreiben und versuchen es am frischen Stand erneut. Der Verlust-Fall
// selbst steht in test/unit/aufgaben-abfrage-verlust.test.js (V3); hier stehen
// die übrigen Ausgänge aus dem Plan der Aufgabe, Punkte 3 bis 7:
//   - dreimal eingeschobene Änderung: Abhaken `collision`, Ereignis `conflict`,
//     nichts geschrieben (AK2);
//   - am frischen Stand nicht mehr anwendbar: die bisherige Rückgabe (AK3);
//   - «belegt» der kurzen Schreib-Sperre: `busy` ohne weiteren Versuch;
//   - zwei gleichzeitige Aufrufe im Prozess: beide Änderungen in der Datei;
//   - ein geteiltes Dokument: Einschub in einem Teil, erneuter Versuch;
//   - der echte Definitions-Schutz mit einer Rolle ohne `define`, aufgebaut wie
//     in test/unit/workflow-schreibweg-reihe.test.js (AK5).
//
// **Einschub** über die Naht `deps.resolveHistoryFor`, die beide Kanäle nach
// dem Lesen und vor dem Schreiben rufen, wie in V3.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const backlinks = require('../../src/main/backlinks.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { registerIndexViewsIpc } = require('../../src/main/ipc/index-views.js');
const { writePartLine, PART_SEP, PART_INFIX } = require('../../src/shared/document-parts.js');
const { mddPathFor } = require('../../src/main/documents/document-parts-io.js');
const { emptyContainer, serializeContainer } = require('../../src/main/documents/mdd-store.js');
const { erzeugeDefinitionsSchutz } = require('../../src/main/database/definitions-schutz.js');
const { erzeugeRechteFuer } = require('../../src/main/database/record-regel-berechtigung.js');

const tmpDirs = [];

afterEach(async () => {
  try {
    await vi.waitFor(() => expect(reihe._tafelGroesse()).toBe(0), { timeout: 2000, interval: 5 });
  } finally {
    reihe._ruecksetzenFuerPruefungen();
    backlinks.clearAllBufferOverlays();
  }
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');

function ordner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-abfrage-reihe-'));
  tmpDirs.push(dir);
  return dir;
}

// Übersetzung: der Satz der Abweisung mit Platzhaltern, sonst der Schlüssel in
// Guillemets, damit die Prüfung den Schlüssel sieht.
const TEXTE = { 'database.schutz.defineTabelle': 'Rolle {rolle} darf {tabelle} nicht definieren' };
const tForWindow = (_win, k) => TEXTE[k] || `«${k}»`;

// Die Kanäle; `einschub(pfad, aufruf)` läuft in der Naht vor dem Schreiben.
function kanaele(root, einschub = () => {}) {
  const handlers = new Map();
  const spur = { naht: 0 };
  registerIndexViewsIpc((name, fn) => handlers.set(name, fn), {
    senderWindow: () => null,
    areaOfWindow: () => null,
    areaRootForEvent: () => root,
    getStore: () => null,
    backlinks,
    collectAreaStats: () => null,
    sucheImBereich: () => null,
    gibBereichsVorratFrei: () => {},
    readAreaProfilesConfig: () => null,
    resolveAreaStartPage: () => null,
    resolveHistoryFor: async (_owner, pfad) => {
      spur.naht += 1;
      einschub(pfad, spur.naht);
      return { effective: false };
    },
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => ({ ok: true }),
    meldeDateiAenderung: () => 1,
    tForWindow,
  });
  const ev = { sender: { id: 1 } };
  return {
    spur,
    hake: (params) => handlers.get('task:applyLineEdit')(ev, params),
    ereignis: (params) => handlers.get('events:applyFrontmatterEdit')(ev, params),
  };
}

const AUFGABEN = '# Aufgaben\n\n- [ ] Erste Aufgabe\n- [ ] Zweite Aufgabe\n';
const TERMIN = '---\ntitel: Abstimmung\nevent-start: 2026-11-26\n---\n\nNotizen zum Termin.\n';

function aufgabenDatei() {
  const dir = ordner();
  const datei = path.join(dir, 'Aufgaben.md');
  fs.writeFileSync(datei, AUFGABEN, 'utf8');
  return { dir, datei };
}

function terminDatei() {
  const dir = ordner();
  const datei = path.join(dir, 'Termin.md');
  fs.writeFileSync(datei, TERMIN, 'utf8');
  return { dir, datei };
}

const ersteAbhaken = (datei) => ({
  filePath: datei,
  line: 3,
  expectedText: '- [ ] Erste Aufgabe',
  newText: '- [x] Erste Aufgabe',
});

const terminVerschieben = (datei) => ({
  filePath: datei,
  updates: { 'event-start': '2026-11-27' },
  expectedFields: { titel: 'Abstimmung' },
});

describe('Abhaken aus der Aufgaben-Abfrage in der Reihe (4T-002877, Weg W5)', () => {
  it('AK2: nach dem dritten Zusammenstoß «collision» mit Satz, nichts geschrieben', async () => {
    const { dir, datei } = aufgabenDatei();
    const k = kanaele(dir, (pfad, n) => fs.appendFileSync(pfad, `Fremd ${n}\n`, 'utf8'));
    const res = await k.hake(ersteAbhaken(datei));
    expect(res).toEqual({ ok: false, reason: 'collision', message: '«save.writeCollision»' });
    expect(k.spur.naht).toBe(3);
    expect(lies(datei)).toBe(`${AUFGABEN}Fremd 1\nFremd 2\nFremd 3\n`);
  });

  it('AK2: ein Zusammenstoß, danach am frischen Stand geschrieben', async () => {
    const { dir, datei } = aufgabenDatei();
    const k = kanaele(dir, (pfad, n) => {
      if (n === 1) fs.appendFileSync(pfad, 'Fremd\n', 'utf8');
    });
    const res = await k.hake(ersteAbhaken(datei));
    expect(res).toEqual({ ok: true, line: 3 });
    expect(lies(datei)).toBe(`${AUFGABEN.replace('- [ ] Erste', '- [x] Erste')}Fremd\n`);
  });

  it('AK3: am frischen Stand nicht mehr anwendbar, «missing» wie bisher', async () => {
    const { dir, datei } = aufgabenDatei();
    const k = kanaele(dir, (pfad, n) => {
      if (n === 1) fs.writeFileSync(pfad, AUFGABEN.replace('Erste Aufgabe', 'Erste, geändert'));
    });
    const res = await k.hake(ersteAbhaken(datei));
    expect(res).toEqual({ ok: false, reason: 'missing' });
    expect(k.spur.naht).toBe(1);
    expect(lies(datei)).toBe(AUFGABEN.replace('Erste Aufgabe', 'Erste, geändert'));
  });

  it('«belegt» der kurzen Schreib-Sperre: «busy» mit Satz, kein weiterer Versuch', async () => {
    const { dir, datei } = aufgabenDatei();
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });
    const k = kanaele(dir);
    const res = await k.hake(ersteAbhaken(datei));
    expect(res).toEqual({ ok: false, reason: 'busy', message: '«save.writeBusy»' });
    expect(k.spur.naht).toBe(1);
    expect(lies(datei)).toBe(AUFGABEN);
  });

  it('zwei gleichzeitige Aufrufe auf dieselbe Datei: beide Haken stehen danach', async () => {
    const { dir, datei } = aufgabenDatei();
    const k = kanaele(dir);
    const [a, b] = await Promise.all([
      k.hake(ersteAbhaken(datei)),
      k.hake({
        filePath: datei,
        line: 4,
        expectedText: '- [ ] Zweite Aufgabe',
        newText: '- [x] Zweite Aufgabe',
      }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(lies(datei)).toBe('# Aufgaben\n\n- [x] Erste Aufgabe\n- [x] Zweite Aufgabe\n');
    // Die Reihe, nicht der erneute Versuch, hält beide fest: genau zwei
    // Durchläufe ohne Zusammenstoß; ohne Reihe wären es mindestens drei.
    expect(k.spur.naht).toBe(2);
  });

  it('geteiltes Dokument: Einschub in einem Teil, erneuter Versuch, beides steht', async () => {
    const root = ordner();
    const teilName = `Doku${PART_SEP}${PART_INFIX}00002`;
    const kopf = path.join(root, 'Doku.md');
    const teil2 = path.join(root, `${teilName}.md`);
    fs.writeFileSync(kopf, writePartLine('# Eins\nText\n', { index: 1, base: 'Doku' }).text);
    fs.writeFileSync(
      teil2,
      writePartLine('# Zwei\n- [ ] Milch holen\n', { index: 2, base: 'Doku' }).text,
    );
    fs.writeFileSync(mddPathFor(kopf), serializeContainer(emptyContainer()));
    const k = kanaele(root, (_pfad, n) => {
      if (n === 1) fs.appendFileSync(teil2, 'Fremd im Teil\n', 'utf8');
    });
    const zeile = lies(teil2).split('\n').indexOf('- [ ] Milch holen') + 1;
    const res = await k.hake({
      filePath: teil2,
      line: zeile,
      expectedText: '- [ ] Milch holen',
      newText: '- [x] Milch holen',
    });
    expect(res).toMatchObject({ ok: true });
    expect(k.spur.naht).toBe(2);
    expect(lies(teil2)).toContain('- [x] Milch holen\nFremd im Teil\n');
  });
});

describe('Ereignis-Angaben aus der Aufgaben-Abfrage in der Reihe (4T-002877, Weg W6)', () => {
  it('AK2: nach dem dritten Zusammenstoß «conflict» wie bisher, nichts geschrieben', async () => {
    const { dir, datei } = terminDatei();
    const k = kanaele(dir, (pfad, n) => fs.appendFileSync(pfad, `Fremd ${n}\n`, 'utf8'));
    const res = await k.ereignis(terminVerschieben(datei));
    expect(res).toEqual({ ok: false, reason: 'conflict' });
    expect(k.spur.naht).toBe(3);
    expect(lies(datei)).toBe(`${TERMIN}Fremd 1\nFremd 2\nFremd 3\n`);
  });

  it('AK3: erwartetes Feld am frischen Stand geändert, «conflict» wie bisher', async () => {
    const { dir, datei } = terminDatei();
    const k = kanaele(dir, (pfad, n) => {
      if (n === 1) fs.writeFileSync(pfad, TERMIN.replace('Abstimmung', 'Andere'));
    });
    const res = await k.ereignis(terminVerschieben(datei));
    expect(res).toEqual({ ok: false, reason: 'conflict' });
    expect(k.spur.naht).toBe(1);
    expect(lies(datei)).toBe(TERMIN.replace('Abstimmung', 'Andere'));
  });

  it('«belegt» der kurzen Schreib-Sperre: «busy» mit Satz, kein weiterer Versuch', async () => {
    const { dir, datei } = terminDatei();
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });
    const k = kanaele(dir);
    const res = await k.ereignis(terminVerschieben(datei));
    expect(res).toEqual({ ok: false, reason: 'busy', message: '«save.writeBusy»' });
    expect(k.spur.naht).toBe(1);
    expect(lies(datei)).toBe(TERMIN);
  });

  it('zwei gleichzeitige Aufrufe auf dieselbe Datei: beide Felder stehen danach', async () => {
    const { dir, datei } = terminDatei();
    const k = kanaele(dir);
    const [a, b] = await Promise.all([
      k.ereignis(terminVerschieben(datei)),
      k.ereignis({
        filePath: datei,
        updates: { ort: 'Basel' },
        expectedFields: { titel: 'Abstimmung' },
      }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(lies(datei)).toContain('event-start: 2026-11-27');
    expect(lies(datei)).toContain('ort: Basel');
    // Wie beim Abhaken: zwei Durchläufe, kein Zusammenstoß.
    expect(k.spur.naht).toBe(2);
  });
});

// Der echte Definitions-Schutz (4T-002906, Plan-Punkt 6), aufgebaut wie in
// test/unit/workflow-schreibweg-reihe.test.js. Die Rolle «assistant» hat an der
// Tabelle Library kein `define`.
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
  '- [ ] Regal ordnen',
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
  const tabelle = path.join(root, 'Library.md');
  const datenbank = path.join(root, 'Library Database.md');
  fs.writeFileSync(tabelle, TABELLE);
  fs.writeFileSync(datenbank, STECKBRIEF);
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
  reihe.setzeDefinitionsPruefung(async (frage) => {
    zaehler.fragen += 1;
    return schutz(frage);
  });
  return tabelle;
}

const ABWEISUNG = 'Rolle assistant darf Library nicht definieren';

describe('Echter Definitions-Schutz an Abhaken und Ereignis-Angaben (4T-002877, AK5)', () => {
  it('Abhaken ohne Änderung der Definition wird geschrieben, eine Frage je Schreibvorgang', async () => {
    const root = ordner();
    const zaehler = { fragen: 0 };
    const tabelle = echterSchutz(root, zaehler);
    const res = await kanaele(root).hake({
      filePath: tabelle,
      line: 13,
      expectedText: '- [ ] Regal ordnen',
      newText: '- [x] Regal ordnen',
    });
    expect(res).toMatchObject({ ok: true });
    expect(lies(tabelle)).toContain('- [x] Regal ordnen');
    expect(zaehler.fragen).toBe(1);
  });

  it('eine Zeilen-Ersetzung, die die Definition ändert, weist der Baustein ab; Satz mit Rolle und Tabelle', async () => {
    const root = ordner();
    const zaehler = { fragen: 0 };
    const tabelle = echterSchutz(root, zaehler);
    const res = await kanaele(root).hake({
      filePath: tabelle,
      line: 7,
      expectedText: '  key: title',
      newText: '    - name: year\n      type: number\n  key: title',
    });
    expect(res).toEqual({ ok: false, reason: 'definitionAbgewiesen', message: ABWEISUNG });
    expect(lies(tabelle)).toBe(TABELLE);
    expect(zaehler.fragen).toBe(1);
  });

  it('Abhaken und Ereignis-Angaben geben dem Schutz die Bereichs-Wurzel ihres Fensters mit (4T-002878)', async () => {
    const root = ordner();
    const tabelle = path.join(root, 'Library.md');
    fs.writeFileSync(tabelle, TABELLE);
    const wurzeln = [];
    reihe.setzeDefinitionsPruefung((frage) => {
      wurzeln.push(frage.bereichsWurzel);
      return { abgewiesen: false };
    });
    await kanaele(root).hake({
      filePath: tabelle,
      line: 13,
      expectedText: '- [ ] Regal ordnen',
      newText: '- [x] Regal ordnen',
    });
    await kanaele(root).ereignis({ filePath: tabelle, updates: { status: 'done' } });
    expect(wurzeln).toEqual([root, root]);
  });

  it('Ereignis-Angaben, die die Definition ändern, weist der Baustein ab; Satz mit Rolle und Tabelle', async () => {
    const root = ordner();
    const zaehler = { fragen: 0 };
    const tabelle = echterSchutz(root, zaehler);
    const res = await kanaele(root).ereignis({
      filePath: tabelle,
      updates: {
        'db-table': {
          name: 'Library',
          fields: [
            { name: 'title', type: 'string' },
            { name: 'year', type: 'number' },
          ],
          key: 'title',
          lastId: 0,
        },
      },
    });
    expect(res).toEqual({ ok: false, reason: 'definitionAbgewiesen', message: ABWEISUNG });
    expect(lies(tabelle)).toBe(TABELLE);
    expect(zaehler.fragen).toBe(1);
  });
});
