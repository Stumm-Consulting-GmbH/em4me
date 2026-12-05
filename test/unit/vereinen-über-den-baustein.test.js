// 4T-002876 (Epic 3E-000451), Weg W3, Plan-Punkte 1 bis 5, AK1 und AK4: Das
// Vereinen geteilter Dokumente schreibt und löscht über den Schreib-Baustein.
//
// Belegt werden:
// - Ändert ein anderer Weg einen Folgeteil zwischen Lesen und Schreiben, wird
//   am frischen Stand neu vereint; die Änderung steht im vereinten Text (AK1).
// - Bleibt der Stand dreimal in Bewegung, endet das Vereinen mit `collision`;
//   nichts ist geschrieben, nichts gelöscht (Plan-Punkt 3).
// - «Belegt» endet mit `busy`, ebenfalls ohne Wirkung.
// - Lässt sich ein Teil nach dem Schreiben der Kopf-Datei nicht löschen, bleibt
//   er wie bisher verwaist liegen, die übrigen werden gelöscht.
// - Der Definitions-Schutz läuft für die Kopf-Datei genau einmal;
//   mit einer Rolle ohne `define` gelingt das Vereinen eines Tabellen-Dokuments,
//   weil es die Definition nicht ändert (AK4). Eine Abweisung schreibt nichts,
//   löscht nichts und kommt am Kanal mit ihrem Satz an (4T-002906, Festlegungen
//   1 und 2).
// - Der Weg ohne gelesenen Bestand in `writeDocumentParts` läuft in der Reihe.
//
// Ohne Oberfläche, echte Dateien im Temp-Ordner. Aufbau nach dem Vorbild von
// test/unit/document-parts-schreiben.test.js und
// test/unit/eigene-version-behalten.test.js.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const reihe = require('../../src/main/documents/schreib-reihe.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const {
  rejoinDocument,
  readCatalog,
  readAssembledDocument,
  mddPathFor,
  writeDocumentParts,
} = require('../../src/main/documents/document-parts-io.js');
const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const { erzeugeDefinitionsSchutz } = require('../../src/main/database/definitions-schutz.js');
const { writePartLine, PART_SEP, PART_INFIX } = require('../../src/shared/document-parts.js');
const { emptyContainer, serializeContainer } = require('../../src/main/documents/mdd-store.js');

const teilName = (grund, n) => `${grund}${PART_SEP}${PART_INFIX}${String(n).padStart(5, '0')}`;
const lies = (p) => fs.readFileSync(p, 'utf8');

const tmpDirs = [];
afterEach(() => {
  vi.restoreAllMocks();
  reihe.setzeDefinitionsPruefung(null);
  reihe.setzeSperrFassung(null);
  reihe._ruecksetzenFuerPruefungen();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function legeGeteiltesDokument(grund, rumpfe) {
  const w = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-vereinen-'));
  tmpDirs.push(w);
  const kopfPfad = path.join(w, `${grund}.md`);
  const pfade = [kopfPfad];
  fs.writeFileSync(kopfPfad, writePartLine(rumpfe[0], { index: 1, base: grund }).text, 'utf8');
  for (let i = 1; i < rumpfe.length; i++) {
    const p = path.join(w, `${teilName(grund, i + 1)}.md`);
    fs.writeFileSync(p, writePartLine(rumpfe[i], { index: i + 1, base: grund }).text, 'utf8');
    pfade.push(p);
  }
  fs.writeFileSync(mddPathFor(kopfPfad), serializeContainer(emptyContainer()), 'utf8');
  return { w, kopfPfad, pfade };
}

// Eine Fassung der kurzen Schreib-Sperre, die vor jedem Vergleich `einschub`
// ausführt: Sie wird nach dem Lesen und Planen und vor dem Vergleich genommen.
function sperreMitEinschub(einschub) {
  let aufrufe = 0;
  reihe.setzeSperrFassung({
    nimmSperren: async () => {
      aufrufe += 1;
      await einschub(aufrufe);
      return { ok: true, freigeben: () => {} };
    },
  });
}

// Der Kanal `parts:rejoin` mit bestätigendem Dialog.
function kanal() {
  const handlers = new Map();
  registerFilesIpc((k, fn) => handlers.set(k, fn), {
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
      showSaveDialog: async () => ({ canceled: true }),
    },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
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
  return (p) => handlers.get('parts:rejoin')({ sender: { id: 1 } }, p);
}

const TABELLE_KOPF = [
  '---',
  'title: Library',
  'db-table:',
  '  name: Library',
  '  fields:',
  '    - name: title',
  '      type: string',
  '  key: title',
  '---',
  '# Library',
  'Erster Teil.',
  '',
].join('\n');

describe('Vereinen über den Baustein (4T-002876, Weg W3)', () => {
  it('AK1: eine eingeschobene Änderung an einem Folgeteil steht im vereinten Text', async () => {
    const { kopfPfad, pfade } = legeGeteiltesDokument('Notizen', [
      '# Eins\nA\n',
      '# Zwei\nB\n',
      '# Drei\nC\n',
    ]);
    sperreMitEinschub((n) => {
      if (n !== 1) return;
      const roh = lies(pfade[1]);
      fs.writeFileSync(pfade[1], roh.replace('B\n', 'B fremd\n'), 'utf8');
    });

    const res = await rejoinDocument(kopfPfad);

    expect(res.ok).toBe(true);
    const text = lies(kopfPfad);
    expect(text).toContain('B fremd');
    expect(text).toContain('# Eins');
    expect(text).toContain('# Drei');
    expect(text).not.toContain('doc-part');
    expect(res.text).toBe(text);
    expect(fs.existsSync(pfade[1])).toBe(false);
    expect(fs.existsSync(pfade[2])).toBe(false);
    expect(res.geloescht).toEqual([pfade[1], pfade[2]]);
  });

  it('Plan-Punkt 3: dreimal in Bewegung ergibt collision, nichts geschrieben und nichts gelöscht', async () => {
    const { kopfPfad, pfade } = legeGeteiltesDokument('Notizen', ['# Eins\nA\n', '# Zwei\nB\n']);
    const kopfVorher = lies(kopfPfad);
    sperreMitEinschub((n) => {
      fs.appendFileSync(pfade[1], `fremd ${n}\n`, 'utf8');
    });

    const res = await rejoinDocument(kopfPfad);

    expect(res).toMatchObject({ ok: false, reason: 'collision', code: 'collision' });
    expect(lies(kopfPfad)).toBe(kopfVorher);
    expect(fs.existsSync(pfade[1])).toBe(true);
    expect(lies(pfade[1])).toContain('fremd 3');
  });

  it('Plan-Punkt 3: belegt ergibt busy ohne Wirkung', async () => {
    const { kopfPfad, pfade } = legeGeteiltesDokument('Notizen', ['# Eins\nA\n', '# Zwei\nB\n']);
    const kopfVorher = lies(kopfPfad);
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });

    const res = await rejoinDocument(kopfPfad);

    expect(res).toMatchObject({ ok: false, reason: 'busy', code: 'busy' });
    expect(lies(kopfPfad)).toBe(kopfVorher);
    expect(fs.existsSync(pfade[1])).toBe(true);
  });

  it('ein nicht löschbarer Teil bleibt verwaist liegen, die übrigen werden gelöscht', async () => {
    const { kopfPfad, pfade } = legeGeteiltesDokument('Notizen', [
      '# Eins\nA\n',
      '# Zwei\nB\n',
      '# Drei\nC\n',
    ]);
    await readAssembledDocument(kopfPfad, lies(kopfPfad));
    expect(await readCatalog(kopfPfad)).not.toBeNull();
    const gesperrt = path.resolve(pfade[1]);
    const belegt = () => Object.assign(new Error('EBUSY: belegt'), { code: 'EBUSY' });
    const echtUnlink = fs.promises.unlink;
    const echtRm = fs.promises.rm;
    vi.spyOn(fs.promises, 'unlink').mockImplementation((p, ...rest) =>
      path.resolve(String(p)) === gesperrt ? Promise.reject(belegt()) : echtUnlink(p, ...rest),
    );
    vi.spyOn(fs.promises, 'rm').mockImplementation((p, ...rest) =>
      path.resolve(String(p)) === gesperrt ? Promise.reject(belegt()) : echtRm(p, ...rest),
    );
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const res = await rejoinDocument(kopfPfad);

    expect(res.ok).toBe(true);
    expect(lies(kopfPfad)).toContain('# Zwei');
    expect(lies(kopfPfad)).toContain('# Drei');
    expect(lies(kopfPfad)).not.toContain('doc-part');
    expect(fs.existsSync(pfade[1])).toBe(true);
    expect(fs.existsSync(pfade[2])).toBe(false);
    expect(res.geloescht).toEqual([pfade[2]]);
    expect(await readCatalog(kopfPfad)).toBeNull();
  });

  // Zweitblick am Epic 3E-000451, Runde 2, Befund 1: Ein Lesefehler an einem
  // Folgeteil schon beim Vergleich trägt Code und Pfad eines zu löschenden
  // Teils; geschrieben ist dann nichts. Rot-Probe: Mit der früheren Erkennung
  // am Fehler-Code galt die Kopf-Datei als geschrieben, und die Folgeteile
  // wurden gelöscht, obwohl die Kopf-Datei nur ihren ersten Teil trug.
  it('ein Lesefehler an einem Folgeteil beim Vergleich löscht keinen Teil', async () => {
    const { kopfPfad, pfade } = legeGeteiltesDokument('Notizen', [
      '# Eins\nA\n',
      '# Zwei\nB\n',
      '# Drei\nC\n',
    ]);
    await readAssembledDocument(kopfPfad, lies(kopfPfad));
    const kopfVorher = lies(kopfPfad);
    const gesperrt = path.resolve(pfade[1]);
    const echtLesen = saveGuard.readDiskState;
    vi.spyOn(saveGuard, 'readDiskState').mockImplementation((p, ...rest) =>
      path.resolve(String(p)) === gesperrt
        ? Promise.resolve({ ok: false, code: 'EBUSY', error: 'EBUSY: belegt' })
        : echtLesen(p, ...rest),
    );

    const res = await rejoinDocument(kopfPfad);

    expect(res.ok).toBe(false);
    expect(res.code).toBe('EBUSY');
    expect(lies(kopfPfad)).toBe(kopfVorher);
    expect(fs.existsSync(pfade[1])).toBe(true);
    expect(fs.existsSync(pfade[2])).toBe(true);
    expect(await readCatalog(kopfPfad)).not.toBeNull();
  });

  it('AK4: mit einer Rolle ohne define gelingt das Vereinen eines Tabellen-Dokuments, ein Aufruf je Schreibvorgang', async () => {
    const { w, kopfPfad, pfade } = legeGeteiltesDokument('Library', [
      TABELLE_KOPF,
      '# Zweiter Teil\nB\n',
    ]);
    const schutz = erzeugeDefinitionsSchutz({
      tabellenSicht: () => ({ status: 'ready', meta: { wurzel: w } }),
      rechteFuer: async () => ({
        status: 'ready',
        rolle: 'leser',
        rechte: { Library: { define: false } },
      }),
      erweiterungAktiv: () => true,
    });
    const fragen = [];
    const urteile = [];
    reihe.setzeDefinitionsPruefung(async (frage) => {
      fragen.push(frage);
      const urteil = await schutz(frage);
      urteile.push(urteil);
      return urteil;
    });

    const res = await rejoinDocument(kopfPfad);

    expect(res.ok).toBe(true);
    // Je Schreibvorgang ein Aufruf: die Kopf-Datei mit dem vereinten Text, danach
    // der Katalog in der Begleitdatei (Weg W19, eigener Schreibvorgang).
    expect(fragen.map((f) => f.pfad)).toEqual([kopfPfad, mddPathFor(kopfPfad)]);
    expect(urteile[0]).toEqual({ abgewiesen: false, lage: 'unveraendert' });
    expect(lies(kopfPfad)).toContain('db-table:');
    expect(lies(kopfPfad)).toContain('# Zweiter Teil');
    expect(fs.existsSync(pfade[1])).toBe(false);

    // Gegenprobe: Derselbe Schutz weist eine Änderung der Definition ab.
    const geaendert = lies(kopfPfad).replace('key: title', 'key: name');
    const gegen = await reihe.inDerReihe(kopfPfad, () =>
      reihe.ersetzeVerglichen(kopfPfad, geaendert, { erwartet: lies(kopfPfad) }),
    );
    expect(gegen).toMatchObject({ ok: false, reason: 'definitionAbgewiesen' });
  });

  it('AK4: eine Abweisung schreibt nichts, löscht nichts und kommt am Kanal mit ihrem Satz an', async () => {
    const { kopfPfad, pfade } = legeGeteiltesDokument('Library', [
      TABELLE_KOPF,
      '# Zweiter Teil\nB\n',
    ]);
    const kopfVorher = lies(kopfPfad);
    reihe.setzeDefinitionsPruefung(async () => ({
      abgewiesen: true,
      code: 'defineNichtErlaubt',
      art: 'tabelle',
      tabelle: 'Library',
      rolle: 'leser',
    }));

    const direkt = await rejoinDocument(kopfPfad);
    expect(direkt).toMatchObject({ ok: false, reason: 'definitionAbgewiesen' });
    expect(direkt.urteil.code).toBe('defineNichtErlaubt');

    const res = await kanal()(kopfPfad);
    expect(res.ok).toBe(false);
    expect(res.code).toBe('defineNichtErlaubt');
    expect(typeof res.satz).toBe('string');
    expect(res.satz.length).toBeGreaterThan(0);
    expect(lies(kopfPfad)).toBe(kopfVorher);
    expect(fs.existsSync(pfade[1])).toBe(true);
  });

  it('der Kanal meldet busy mit dem Code des Bausteins', async () => {
    const { kopfPfad, pfade } = legeGeteiltesDokument('Notizen', ['# Eins\nA\n', '# Zwei\nB\n']);
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });

    const res = await kanal()(kopfPfad);

    expect(res).toMatchObject({ ok: false, reason: 'busy', code: 'busy' });
    expect(fs.existsSync(pfade[1])).toBe(true);
  });

  it('writeDocumentParts ohne gelesenen Bestand schreibt in der Reihe des Dokuments', async () => {
    const { w, kopfPfad } = legeGeteiltesDokument('Notizen', ['# Eins\nA\n', '# Zwei\nB\n']);
    let sperren = 0;
    reihe.setzeSperrFassung({
      nimmSperren: async () => {
        sperren += 1;
        return { ok: true, freigeben: () => {} };
      },
    });
    const zweiter = path.join(w, `${teilName('Notizen', 2)}.md`);
    const neu = writePartLine('# Zwei\nB neu\n', { index: 2, base: 'Notizen' }).text;

    const res = await writeDocumentParts(kopfPfad, [
      { index: 1, basename: 'Notizen', text: lies(kopfPfad), geaendert: false },
      { index: 2, basename: teilName('Notizen', 2), text: neu, geaendert: true },
    ]);

    expect(res).toEqual({ ok: true, geschrieben: [zweiter] });
    expect(lies(zweiter)).toBe(neu);
    expect(sperren).toBeGreaterThan(0);
  });
});
