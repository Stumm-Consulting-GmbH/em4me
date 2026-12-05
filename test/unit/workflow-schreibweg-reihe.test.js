// 4T-002873 (Epic 3E-000451, Story 4S-001262): Der Schreibweg der
// Workflow-Text-Befehle auf der Platte (Weg W4, `schreibeBearbeitung` in
// src/main/workflows/workflow-platten-schreibweg.js) liest und schreibt in der
// Reihe je Datei und vergleicht vor dem Schreiben mit dem gelesenen Stand, bei
// einem geteilten Dokument je Teil (Konzept
// Projektmanagement/Dokumentation/Konzepte/Schreib-Reihenfolge-je-Datei.md,
// Kapitel 3, Zeile «Workflow»).
//
// **Einschub ohne Modul-Attrappe** über die Naht `resolveHistoryFor`, die nach
// dem Lesen und vor dem Schreiben gerufen wird (Muster
// test/unit/workflow-gegen-datenbank-verlust.test.js). Die Rot-Proben schalten
// den Vergleich am gemeinsamen Schreibweg aus (Muster
// test/unit/schreib-reihe.test.js); die Module werden deshalb über
// `createRequire` geladen, damit Prüfung und Baustein dasselbe Modul-Objekt sehen.
//
// Ohne Oberfläche, nur Dateien im Temp-Ordner; jeder Fall räumt seinen Ordner.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const reihe = require('../../src/main/documents/schreib-reihe.js');
const atomicWrite = require('../../src/main/documents/atomic-write.js');
const selbstSchreib = require('../../src/main/documents/self-write.js');
const {
  createPlattenSchreibweg,
} = require('../../src/main/workflows/workflow-platten-schreibweg.js');
const { writePartLine, PART_SEP, PART_INFIX } = require('../../src/shared/document-parts.js');
const { readStateForSave, mddPathFor } = require('../../src/main/documents/document-parts-io.js');
const {
  emptyContainer,
  serializeContainer,
  parseContainer,
  setNote,
  getNote,
} = require('../../src/main/documents/mdd-store.js');
const { aendereBegleitdatei } = require('../../src/main/documents/begleitdatei-schreiber.js');
const { erzeugeDefinitionsSchutz } = require('../../src/main/database/definitions-schutz.js');
const { erzeugeRechteFuer } = require('../../src/main/database/record-regel-berechtigung.js');

const { setzeDefinitionsPruefung, setzeSperrFassung, _tafelGroesse, _ruecksetzenFuerPruefungen } =
  reihe;

// Byte-Order-Zeichen, als Code gebildet, damit es nicht unsichtbar im Quelltext steht.
const BOM = String.fromCharCode(0xfeff);
// Wie lange eine Prüfung höchstens darauf wartet, dass ein zweiter Schritt
// seine Naht erreicht.
const FRIST_MS = 300;

let tmpDirs = [];

afterEach(async () => {
  try {
    await vi.waitFor(() => expect(_tafelGroesse()).toBe(0), { timeout: 2000, interval: 5 });
  } finally {
    vi.restoreAllMocks();
    _ruecksetzenFuerPruefungen();
    selbstSchreib._laufLeeren();
    selbstSchreib._leeren();
  }
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

const lies = (p) => fs.readFileSync(p, 'utf8');
const teilName = (grund, n) => `${grund}${PART_SEP}${PART_INFIX}${String(n).padStart(5, '0')}`;
const frist = (ms) => new Promise((fertig) => setTimeout(() => fertig(false), ms));

function signal() {
  let fertig;
  const versprechen = new Promise((r) => {
    fertig = r;
  });
  return { versprechen, fertig };
}

function wurzel() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-wf-reihe-'));
  tmpDirs.push(root);
  return root;
}

// Ein geteiltes Dokument wie in test/unit/workflow-geteilte-dokumente.test.js.
function legeGeteilt(root, grund, rumpfe) {
  const kopf = path.join(root, `${grund}.md`);
  const pfade = rumpfe.map((rumpf, i) => {
    const p = i === 0 ? kopf : path.join(root, `${teilName(grund, i + 1)}.md`);
    fs.writeFileSync(p, writePartLine(rumpf, { index: i + 1, base: grund }).text);
    return p;
  });
  fs.writeFileSync(mddPathFor(kopf), serializeContainer(emptyContainer()));
  return pfade;
}

/**
 * Der Schreibweg mit der Naht `vorSchreiben(name)`, gerufen nach dem Lesen und
 * vor dem Schreiben. Jeder Aufruf von `schritt` trägt einen Namen.
 */
function weg() {
  const naht = { vorSchreiben: async () => {} };
  let aktuell = null;
  const w = createPlattenSchreibweg({
    resolveHistoryFor: async () => {
      await naht.vorSchreiben(aktuell);
      return { effective: false };
    },
    recordMddOnSave: async () => {},
    meldeDateiAenderung: () => 0,
  });
  const schritt = (root, ziel, edit, name = 'A', optionen = {}) => {
    aktuell = name;
    return w.schreibeBearbeitung(
      { owner: {}, root },
      { abs: ziel, rel: path.relative(root, ziel).split(path.sep).join('/') },
      edit,
      optionen,
    );
  };
  return { naht, schritt };
}

// Schaltet den Vergleich am gemeinsamen Schreibweg aus (Rot-Probe).
async function ohneVergleich(arbeit) {
  const original = atomicWrite.pruefeVorgefundenenStand;
  atomicWrite.pruefeVorgefundenenStand = async () => ({ ok: true });
  try {
    return await arbeit();
  } finally {
    atomicWrite.pruefeVorgefundenenStand = original;
  }
}

describe('Reihe: zwei Workflow-Schritte auf dieselbe Datei (4T-002873, AK1)', () => {
  it('der zweite Schritt wartet, bis der erste geschrieben hat; beide Zeilen stehen danach in der Datei', async () => {
    const root = wurzel();
    const ziel = path.join(root, 'Notiz.md');
    fs.writeFileSync(ziel, '# Notiz\n');
    const { naht, schritt } = weg();
    const angekommen = { A: signal(), B: signal() };
    const tor = signal();
    naht.vorSchreiben = async (name) => {
      angekommen[name].fertig(true);
      if (name === 'A') await tor.versprechen;
    };

    const a = schritt(root, ziel, { op: 'append', text: '- von A' }, 'A');
    await angekommen.A.versprechen;
    const b = schritt(root, ziel, { op: 'append', text: '- von B' }, 'B');
    // B steht in der Reihe an und erreicht seine Naht nicht, solange A hält.
    expect(await Promise.race([angekommen.B.versprechen, frist(FRIST_MS)])).toBe(false);
    tor.fertig();

    expect(await a).toMatchObject({ ok: true, effect: { kind: 'edited' } });
    expect(await b).toMatchObject({ ok: true, effect: { kind: 'edited' } });
    expect(lies(ziel)).toBe('# Notiz\n- von A\n- von B\n');
  });
});

describe('Zusammenstoß: eingeschobene Änderung zwischen Lesen und Schreiben (4T-002873, AK2)', () => {
  it('ungeteilt: der Schritt schreibt nicht, meldet conflict mit Pfad, die fremde Änderung bleibt', async () => {
    const root = wurzel();
    const ziel = path.join(root, 'Notiz.md');
    fs.writeFileSync(ziel, '# Notiz\nalt\n');
    const { naht, schritt } = weg();
    naht.vorSchreiben = async () => fs.writeFileSync(ziel, '# Notiz\nalt\nfremd\n');

    const res = await schritt(root, ziel, { op: 'replace', search: 'alt', replacement: 'neu' });

    expect(res).toEqual({ ok: false, code: 'conflict', detail: { path: 'Notiz.md' } });
    expect(lies(ziel)).toBe('# Notiz\nalt\nfremd\n');
  });

  it('ungeteilt, Rot-Probe: ohne Vergleich überschreibt der Schritt die fremde Änderung', async () => {
    const root = wurzel();
    const ziel = path.join(root, 'Notiz.md');
    fs.writeFileSync(ziel, '# Notiz\nalt\n');
    const { naht, schritt } = weg();
    naht.vorSchreiben = async () => fs.writeFileSync(ziel, '# Notiz\nalt\nfremd\n');

    const res = await ohneVergleich(() =>
      schritt(root, ziel, { op: 'replace', search: 'alt', replacement: 'neu' }),
    );

    expect(res).toMatchObject({ ok: true });
    expect(lies(ziel)).toBe('# Notiz\nneu\n');
  });

  it('geteilt: eine Änderung im Folgeteil hält den Schritt an, kein Teil wird geschrieben', async () => {
    const root = wurzel();
    const [kopf, zweiter] = legeGeteilt(root, 'Doku', ['# Eins\nA\n', '# Zwei\nalt-2\n']);
    const vorher = { kopf: lies(kopf), zweiter: lies(zweiter) };
    const { naht, schritt } = weg();
    const fremd = `${vorher.zweiter}fremd\n`;
    naht.vorSchreiben = async () => fs.writeFileSync(zweiter, fremd);

    const res = await schritt(root, kopf, { op: 'replace', search: 'alt-2', replacement: 'neu-2' });

    expect(res).toEqual({
      ok: false,
      code: 'conflict',
      detail: { path: path.basename(zweiter) },
    });
    expect(lies(kopf)).toBe(vorher.kopf);
    expect(lies(zweiter)).toBe(fremd);
  });

  it('geteilt, Rot-Probe: ohne Vergleich überschreibt der Schritt die fremde Änderung im Folgeteil', async () => {
    const root = wurzel();
    const [kopf, zweiter] = legeGeteilt(root, 'Doku', ['# Eins\nA\n', '# Zwei\nalt-2\n']);
    const { naht, schritt } = weg();
    naht.vorSchreiben = async () => fs.writeFileSync(zweiter, `${lies(zweiter)}fremd\n`);

    const res = await ohneVergleich(() =>
      schritt(root, kopf, { op: 'replace', search: 'alt-2', replacement: 'neu-2' }),
    );

    expect(res).toMatchObject({ ok: true });
    expect(lies(zweiter)).toContain('neu-2');
    expect(lies(zweiter)).not.toContain('fremd');
  });

  it('geteilt ohne Einschub: der geänderte Folgeteil wird geschrieben, der Kopf bleibt unberührt', async () => {
    const root = wurzel();
    const [kopf, zweiter] = legeGeteilt(root, 'Doku', ['# Eins\nA\n', '# Zwei\nalt-2\n']);
    const kopfVorher = lies(kopf);
    const { schritt } = weg();

    const res = await schritt(root, kopf, { op: 'replace', search: 'alt-2', replacement: 'neu-2' });

    expect(res).toEqual({ ok: true, effect: { kind: 'edited', paths: [kopf], via: 'disk' } });
    expect(lies(kopf)).toBe(kopfVorher);
    expect(lies(zweiter)).toContain('neu-2');
    expect((await readStateForSave(kopf)).text).toContain('neu-2');
  });

  it('gelesene Form und Vergleich passen: Byte-Order-Zeichen und Windows-Zeilenenden lösen keinen Zusammenstoß aus', async () => {
    const root = wurzel();
    const ziel = path.join(root, 'Notiz.md');
    fs.writeFileSync(ziel, `${BOM}# Notiz\r\nalt\r\n`);
    const { schritt } = weg();

    const res = await schritt(root, ziel, { op: 'replace', search: 'alt', replacement: 'neu' });

    expect(res).toMatchObject({ ok: true, effect: { kind: 'edited' } });
    expect(lies(ziel)).toBe('# Notiz\nneu\n');
  });
});

describe('Weitere Ausgänge des Bausteins (4T-002873)', () => {
  it('«belegt»: der Schritt schreibt nicht und meldet busy mit Pfad', async () => {
    const root = wurzel();
    const ziel = path.join(root, 'Notiz.md');
    fs.writeFileSync(ziel, '# Notiz\nalt\n');
    setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });
    const { schritt } = weg();

    const res = await schritt(root, ziel, { op: 'replace', search: 'alt', replacement: 'neu' });

    expect(res).toEqual({ ok: false, code: 'busy', detail: { path: 'Notiz.md' } });
    expect(lies(ziel)).toBe('# Notiz\nalt\n');
  });

  it('eingehängter Definitions-Schutz ohne Abweisung: eine gewöhnliche Datei wird geschrieben', async () => {
    const root = wurzel();
    const ziel = path.join(root, 'Notiz.md');
    fs.writeFileSync(ziel, '# Notiz\nalt\n');
    const gesehen = [];
    setzeDefinitionsPruefung(async (auftrag) => {
      gesehen.push(auftrag);
      return { abgewiesen: false, lage: 'keineDefinition' };
    });
    const { schritt } = weg();

    const res = await schritt(root, ziel, { op: 'replace', search: 'alt', replacement: 'neu' });

    expect(res).toMatchObject({ ok: true, effect: { kind: 'edited' } });
    expect(lies(ziel)).toBe('# Notiz\nneu\n');
    expect(gesehen).toHaveLength(1);
    expect(gesehen[0]).toMatchObject({ alterText: '# Notiz\nalt\n', neuerText: '# Notiz\nneu\n' });
  });

  it('Abweisung des Definitions-Schutzes: Satz des Urteils der Datenbank, die Datei bleibt', async () => {
    const root = wurzel();
    const ziel = path.join(root, 'Kunden.md');
    fs.writeFileSync(ziel, '# Kunden\nalt\n');
    const { schritt } = weg();

    setzeDefinitionsPruefung(async () => ({
      abgewiesen: true,
      code: 'defineTabelle',
      art: 'tabelle',
      tabelle: 'Kunden',
    }));
    const tabelle = await schritt(root, ziel, { op: 'replace', search: 'alt', replacement: 'neu' });
    expect(tabelle).toEqual({
      ok: false,
      code: 'dbStructureByText',
      detail: { path: 'Kunden.md', table: 'Kunden' },
    });

    setzeDefinitionsPruefung(async () => ({
      abgewiesen: true,
      code: 'defineSteckbrief',
      art: 'steckbrief',
      tabelle: null,
    }));
    const steckbrief = await schritt(root, ziel, {
      op: 'replace',
      search: 'alt',
      replacement: 'neu',
    });
    expect(steckbrief).toEqual({
      ok: false,
      code: 'dbProfileByText',
      detail: { path: 'Kunden.md' },
    });
    expect(lies(ziel)).toBe('# Kunden\nalt\n');
  });
});

// Der echte Definitions-Schutz am Workflow-Weg, aufgebaut wie in
// test/unit/schreib-reihe-definitions-schutz.test.js (4T-002906). Die Rolle
// «assistant» hat an der Tabelle Library kein `define`.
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
  'Notiz: alt',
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
    rechteFuer: async (...args) => {
      zaehler.rechte += 1;
      return rechteFuer(...args);
    },
    erweiterungAktiv: () => true,
  });
  setzeDefinitionsPruefung(async (frage) => {
    zaehler.fragen += 1;
    return schutz(frage);
  });
  return tabelle;
}

describe('Begleitdatei eines Dokuments mit anderer Endung (4T-002946, Zweitblick Runde 3)', () => {
  it('ein Schritt auf Notiz.txt mit Historie schreibt Notiz.txt und Notiz.mdd, ohne zu werfen', async () => {
    const root = wurzel();
    const ziel = path.join(root, 'Notiz.txt');
    fs.writeFileSync(ziel, 'Notiz\n');
    // Die echte Begleitdatei-Schreibung im Platz des Schritts: Ohne den
    // mitgenannten Platz von Notiz.mdd würfe sie, weil Notiz.txt einen
    // eigenen Platz hat.
    const w = createPlattenSchreibweg({
      resolveHistoryFor: async () => ({ effective: true }),
      recordMddOnSave: async (_owner, zielPfad) => {
        const ausgang = await aendereBegleitdatei(zielPfad, {
          aendere: (c) => {
            setNote(c, 'aus dem Workflow', Date.parse('2026-11-03T10:00:00Z'));
          },
        });
        if (!ausgang.ok) throw new Error(`Begleitdatei: ${ausgang.reason}`);
      },
      meldeDateiAenderung: () => 0,
    });

    const res = await w.schreibeBearbeitung(
      { owner: {}, root },
      { abs: ziel, rel: 'Notiz.txt' },
      { op: 'append', text: '- neu' },
      {},
    );

    expect(res).toMatchObject({ ok: true, effect: { kind: 'edited' } });
    expect(lies(ziel)).toBe('Notiz\n- neu\n');
    const begleit = parseContainer(lies(path.join(root, 'Notiz.mdd')));
    expect(getNote(begleit.container).text).toBe('aus dem Workflow');
  });
});

describe('Echter Definitions-Schutz am Workflow-Weg (4T-002873; 4T-002906, Plan-Punkt 6)', () => {
  it('eine Text-Bearbeitung ohne Änderung der Definition wird geschrieben, ohne Rechte zu lesen', async () => {
    const root = wurzel();
    const zaehler = { rechte: 0, fragen: 0 };
    const tabelle = echterSchutz(root, zaehler);
    const { schritt } = weg();

    const res = await schritt(root, tabelle, {
      op: 'replace',
      search: 'Notiz: alt',
      replacement: 'Notiz: neu',
    });

    expect(res).toMatchObject({ ok: true, effect: { kind: 'edited' } });
    expect(lies(tabelle)).toContain('Notiz: neu');
    expect(zaehler).toEqual({ rechte: 0, fragen: 1 });
  });

  it('eine Änderung der Definition ohne define weist der Baustein ab; Satz mit Tabelle, die Datei bleibt', async () => {
    // Am Lauf hält das Urteil des Workflows (`optionen.pruefe`) eine solche
    // Änderung schon vorher an; ohne dieses Urteil greift der Schutz im Baustein.
    const root = wurzel();
    const zaehler = { rechte: 0, fragen: 0 };
    const tabelle = echterSchutz(root, zaehler);
    const { schritt } = weg();

    const res = await schritt(root, tabelle, {
      op: 'replace',
      search: '  key: title',
      replacement: '    - name: year\n      type: number\n  key: title',
    });

    expect(res).toEqual({
      ok: false,
      code: 'dbStructureByText',
      detail: { path: 'Library.md', table: 'Library' },
    });
    expect(lies(tabelle)).toBe(TABELLE);
    expect(zaehler.fragen).toBe(1);
  });
});
