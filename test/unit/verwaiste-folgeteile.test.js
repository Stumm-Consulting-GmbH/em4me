// Verwaiste Folgeteile im Ordner (Story 4S-000846): Im Ordner liegen Dateien wie
// `Gross•part-00004.md`, deren Kopf-Datei fort ist, und ein anderes Dokument
// trägt dort denselben Grundnamen. Solche Reste können bei Anwendern schon
// liegen; kein Fall verschiebt deshalb vorher ein Kapitel, um sie zu erzeugen.
//
// Maßstab: Fremde Dateien bleiben byte-gleich, und im Dokument steht nur eigener
// Text. Eine Abweisung ist ebenfalls eine Lösung; dann liegt alles wie vorher.
// Der Fall, dass ein zurückgelassener Teil erst durch das Verschieben eines
// Kapitels entsteht, steht in buch-kapitel-geteiltes-dokument.test.js.
//
// Öffnen, Speichern, Vereinen, Umbenennen, Workflow-Schritte und Buch-Kanal
// laufen echt in einem temporären Ordner; nachgebaut sind Fenster und Dialoge.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { registerBooksIpc } = require('../../src/main/ipc/books.js');
const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { createMddHistory } = require('../../src/main/documents/mdd-history.js');
const { createRenameCascade } = require('../../src/main/documents/rename-cascade.js');
const { createWorkflowFileSteps } = require('../../src/main/workflows/workflow-file-steps.js');
const { serializeContainer, emptyContainer } = require('../../src/main/documents/mdd-store.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { DOKUMENT_SCHWELLE } = require('../../src/shared/document-split.js');
const { buildCatalog, setCatalog } = require('../../src/shared/document-assembly.js');
const { buildPartBasename, writePartLine } = require('../../src/shared/document-parts.js');
const subpages = require('../../src/shared/subpages.js');
const { pathCompareKey } = require('../../src/shared/platform.js');

const tmpDirs = [];
afterEach(() => {
  reihe._ruecksetzenFuerPruefungen();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');
// Der echte deutsche Satz einer Abweisung, damit ein Fall den Dateinamen darin prüft.
const SAETZE = JSON.parse(lies('src/i18n/fragments/de/document.json'));
const zaehle = (text, stelle) => text.split(stelle).length - 1;
const isMarkdownPath = (p) => /\.md$/i.test(p);
const teilName = (index, name = 'Gross') =>
  `${index === 1 ? name : buildPartBasename(name, index)}.md`;

// Ein Teil, wie ihn das Programm schreibt: Zuordnungs-Zeile und Rumpf. Die
// Kennung steht in jedem Abschnitt und verrät, woher er stammt.
const teilText = (kennung, index, name = 'Gross') =>
  writePartLine(`## ${kennung} ${index}\n\nText von ${kennung}, Teil ${index}.\n`, {
    index,
    base: name,
  }).text;

// Ein Text, der beim Speichern genau drei Dateien ergibt.
function grosserText(kennung) {
  const absatz = `${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(40)}\n\n`;
  let text = '';
  for (let i = 1; text.length < DOKUMENT_SCHWELLE * 2.3; i += 1) {
    text += `## ${kennung} ${i}\n\n${absatz.repeat(10)}`;
  }
  return `${text}Ende ${kennung}\n`;
}

// Ein Bereich mit drei Ordnern, einem Buch und der ganzen Werkzeug-Kette.
function bereich() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-waisen-')));
  tmpDirs.push(root);
  for (const n of ['A', 'B', 'C']) fs.mkdirSync(path.join(root, n));
  fs.writeFileSync(path.join(root, 'Buch.md'), '# Buch\n');
  fs.writeFileSync(
    path.join(root, 'Book_Settings.mdda'),
    '{"schemaVersion":1,"book":{"file":"Buch.md"}}',
  );
  const p = (rel) => path.join(root, ...rel.split('/'));

  const fenster = { id: 1, isDestroyed: () => false, webContents: { send: () => {} } };
  const areaOfWindow = () => ({ rootPath: root });
  const historie = createMddHistory({
    getStore: () => ({ get: (k, vorgabe) => (k === 'historyEnabled' ? false : vorgabe) }),
    areaOfWindow,
    readAreaHistoryDefault: async () => undefined,
  });
  const lu = createLinkUpdate({
    areaOfWindow,
    isMarkdownPath,
    resolveHistoryFor: historie.resolveHistoryFor,
    readPreviousTextFor: async () => null,
    recordMddOnSave: historie.recordMddOnSave,
    moveWatchEntry: createFileWatching({ windows: () => new Map() }).moveWatchEntry,
    mddKeyOf: (x) => x.toLowerCase(),
    mddOpenPackets: new Map(),
    mddSuspendedPaths: new Set(),
    getStore: () => null,
    applyMenuToAllWindows: () => {},
    broadcast: () => {},
    books: { followChapterFileMove: async () => ({ ok: true, changed: false }) },
    followAreaStartPage: async () => {},
  });
  const deps = {
    subpages,
    isMarkdownPath,
    renameSingleFile: lu.renameSingleFile,
    sendBookStateForDirs: async () => {},
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: async () => ({ updated: [], failed: [] }),
    broadcast: () => {},
  };
  const cascade = createRenameCascade(deps);
  const schritte = createWorkflowFileSteps({ ...deps, cascade });

  const kanal = new Map();
  const handle = (k, fn) => kanal.set(k, fn);
  registerBooksIpc(handle, {
    ...deps,
    dialog: {},
    senderWindow: () => fenster,
    tForWindow: (_w, k) => k,
    appIdOfWindow: () => 1,
    activeBooks: new Map([[1, root]]),
    bookPayloadFor: async () => null,
    sendBookState: async () => {},
    cascade,
    areaOfWindow,
  });
  registerFilesIpc(handle, {
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    senderWindow: () => fenster,
    areaOfWindow,
    tForWindow: (_w, k) => SAETZE[k] || k,
    isMddPath: historie.isMddPath,
    isMarkdownPath,
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: historie.resolveHistoryFor,
    recordMddExternalOnOpen: async () => {},
    recordMddOnSave: historie.recordMddOnSave,
    saveGuard,
    pushRecent: () => {},
    getStore: () => null,
    readAreaLinks: async () => [],
  });
  const ev = { sender: { id: 1 } };
  const ctx = { root, owner: fenster, event: ev, workflowAbs: p('W.md'), backlinks: null };
  const workflow = (keyword, args) =>
    schritte.runFileStep(ctx, {
      line: 5,
      blockLine: 1,
      keyword,
      args,
      source: null,
      position: null,
    });

  return {
    p,
    lade: (rel) => kanal.get('file:read')(ev, p(rel)),
    speichere: (rel, text, expected) => kanal.get('file:save')(ev, p(rel), text, { expected }),
    vereine: (rel) => kanal.get('parts:rejoin')(ev, p(rel)),
    // Die Wege, auf denen ein Dokument an einen anderen Ort oder Namen kommt.
    wege: {
      'Workflow move': (von, ordner) => workflow('move', [von, ordner]),
      'Workflow rename': (von, name) => workflow('rename', [von, name]),
      Umbenennen: async (von, name) => {
        const nach = path.join(path.dirname(p(von)), name);
        return cascade.runCascade(fenster, await cascade.cascadePairs(p(von), nach), {
          anchorNew: nach,
        });
      },
      'Buch-Kapitel': (relPath, ordner) =>
        kanal.get('books:moveChapterFileTo')(ev, { relPath, targetDir: p(ordner) }),
    },
    // Schreibt die genannten Teile. Mit `katalog` entsteht die Begleitdatei, in
    // deren Verzeichnis genau diese Positionen stehen.
    lege(ordner, kennung, positionen, { name = 'Gross', katalog = null } = {}) {
      for (const i of positionen) {
        fs.writeFileSync(p(`${ordner}/${teilName(i, name)}`), teilText(kennung, i, name));
      }
      if (katalog) {
        const c = emptyContainer();
        const teile = katalog.map((i) => ({ index: i, basename: teilName(i, name).slice(0, -3) }));
        setCatalog(c, buildCatalog(name, teile));
        fs.writeFileSync(p(`${ordner}/${name}.mdd`), serializeContainer(c));
      }
    },
    namen: (ordner) =>
      fs
        .readdirSync(p(ordner))
        .filter((n) => n.endsWith('.md'))
        .sort(),
    // Liegt die fremde Datei noch unverändert an ihrem Platz?
    fremdHeil: (ordner, i, kennung = 'Fremd') => {
      const datei = p(`${ordner}/${teilName(i)}`);
      return fs.existsSync(datei) && lies(datei) === teilText(kennung, i);
    },
  };
}

// Was der Anwender nach dem Öffnen vor sich hat, in wenigen Angaben.
const eindruck = (offen) => ({
  eigen: zaehle(offen.content, '## Eigen '),
  fremd: zaehle(offen.content, '## Fremd '),
  nurLesen: offen.nurLesen || false,
  fehlend: offen.fehlend || [],
});
const NUR_EIGEN = { eigen: 3, fremd: 0, nurLesen: false, fehlend: [] };

// 4T-003216, Bekannte Grenze der Aufgabe (Kapitel «Lösungsansatz», Punkt
// «Fremde Teile»): Liegen Dokument und verwaister Teil schon gemischt
// nebeneinander und passt die Zuordnungs-Zeile des Teils, unterscheidet sie
// ohne Änderung am Datei-Format kein Merkmal; der fremde Text erscheint weiter
// im Dokument. Die Fälle dieser Lage messen deshalb nicht mehr «nur eigener
// Text», sondern die Bedingung der Steuerung: Nach dem Weg steht jeder Text,
// eigener wie fremder, noch in einer Datei des Ordners.
const GEMISCHT = { eigen: 3, fremd: 1, nurLesen: false, fehlend: [] };
const MARKEN_GEMISCHT = [
  'Text von Eigen, Teil 1.',
  'Text von Eigen, Teil 2.',
  'Text von Eigen, Teil 3.',
  'Text von Fremd, Teil 4.',
];
// Die Marken, die in KEINER Markdown-Datei des Ordners mehr stehen.
function verlorenIn(b, ordner, marken = MARKEN_GEMISCHT) {
  const alles = b
    .namen(ordner)
    .map((n) => lies(b.p(`${ordner}/${n}`)))
    .join('\n');
  return marken.filter((m) => !alles.includes(m));
}

describe('Ein geteiltes Dokument zieht in einen Ordner mit verwaisten Teilen ein', () => {
  // Das einziehende Dokument hat drei Teile und seine Begleitdatei.
  async function ziehtEin(weg, waisen) {
    const b = bereich();
    b.lege('A', 'Fremd', waisen);
    const benennt = weg === 'Umbenennen' || weg === 'Workflow rename';
    const quelle = benennt ? 'A/Entwurf.md' : 'C/Gross.md';
    b.lege(benennt ? 'A' : 'C', 'Eigen', [1, 2, 3], {
      name: benennt ? 'Entwurf' : 'Gross',
      katalog: [1, 2, 3],
    });
    const r = await b.wege[weg](quelle, benennt ? 'Gross.md' : 'A');
    const offen = await b.lade(r.ok ? 'A/Gross.md' : quelle);
    return { b, r, offen };
  }

  const WEGE = ['Workflow move', 'Workflow rename', 'Umbenennen', 'Buch-Kapitel'];

  // Keine der Ziel-Dateien ist belegt, der fremde Teil schließt aber an die
  // eigenen an. Die Prüfung der Ziele sieht ihn deshalb nicht.
  // AK6: Der Einzug wird abgewiesen, nicht still übergangen (Zweitblick vom 2026-12-18).
  it.each(WEGE)('%s: ein anschließender fremder Teil 4 gerät nicht ins Dokument', async (weg) => {
    const { b, r, offen } = await ziehtEin(weg, [4]);
    expect(r.ok).toBe(false);
    expect.soft(eindruck(offen)).toEqual(NUR_EIGEN);
    expect(b.fremdHeil('A', 4)).toBe(true);
  });

  it('ein fremder Teil mit Abstand: der Einzug wird ebenso abgewiesen', async () => {
    const { b, r, offen } = await ziehtEin('Workflow move', [6]);
    expect(r.ok).toBe(false);
    expect.soft(eindruck(offen)).toEqual(NUR_EIGEN);
    expect(b.fremdHeil('A', 6)).toBe(true);
  });

  it.each(['Workflow move', 'Workflow rename', 'Umbenennen'])(
    'Gegenprobe %s: ist ein Teil-Name belegt, bewegt sich nichts',
    async (weg) => {
      const { b, r, offen } = await ziehtEin(weg, [2, 3]);
      expect(r.ok).toBe(false);
      expect(eindruck(offen)).toEqual(NUR_EIGEN);
      expect([b.fremdHeil('A', 2), b.fremdHeil('A', 3)]).toEqual([true, true]);
    },
  );
});

// 4T-003216, Nachtrag vom 2026-12-23 (Meldung 33, Fund 4): 1.166.1 ließ beim
// Löschen eines geteilten Dokuments die Folgeteile liegen. Ein gewöhnliches
// Dokument, das danach den Namen bekommt, wird abgewiesen, obwohl der Name im
// Fenster frei aussieht. Die Abweisung bleibt; die Antwort nennt die störende
// Datei und kennzeichnet sie als übrig gebliebenen Teil, damit die Meldung sie
// zeigen kann (von der Steuerung entschieden, Antwort 122, Punkt 2).
describe('Ein gewöhnliches Dokument bekommt den Namen eines gelöschten geteilten Dokuments', () => {
  const WAISE = teilName(2);
  // In A liegt nur der Rest `Gross•part-00002.md`; das gewöhnliche Dokument
  // liegt zum Umbenennen in A, zum Verschieben in C.
  function mitRest() {
    const b = bereich();
    b.lege('A', 'Fremd', [2]);
    fs.writeFileSync(b.p('A/Notiz.md'), '# Notiz\n');
    fs.writeFileSync(b.p('C/Gross.md'), '# Klein\n');
    return b;
  }
  const lage = (b) => ({ A: b.namen('A'), C: b.namen('C') });

  it('Umbenennen: abgewiesen, die Antwort nennt den übrig gebliebenen Teil', async () => {
    const b = mitRest();
    const vorher = lage(b);
    const r = await b.wege.Umbenennen('A/Notiz.md', 'Gross.md');
    expect(r).toMatchObject({ ok: false, code: 'exists', orphanPart: true });
    expect(path.basename(r.conflictPath)).toBe(WAISE);
    expect(lage(b)).toEqual(vorher);
    expect(lies(b.p('A/Notiz.md'))).toBe('# Notiz\n');
    expect(b.fremdHeil('A', 2)).toBe(true);
  });

  it('Verschieben im Buch: abgewiesen, die Antwort nennt den übrig gebliebenen Teil', async () => {
    const b = mitRest();
    const vorher = lage(b);
    const r = await b.wege['Buch-Kapitel']('C/Gross.md', 'A');
    expect(r).toMatchObject({ ok: false, error: 'exists', orphanPart: true });
    expect(path.basename(r.conflictPath)).toBe(WAISE);
    expect(lage(b)).toEqual(vorher);
    expect(b.fremdHeil('A', 2)).toBe(true);
  });

  it('Gegenprobe Umbenennen: ein echtes gleichnamiges Dokument gibt die gewöhnliche Antwort', async () => {
    const b = mitRest();
    fs.writeFileSync(b.p('A/Gross.md'), '# Da\n');
    const r = await b.wege.Umbenennen('A/Notiz.md', 'Gross.md');
    expect(r).toMatchObject({ ok: false, code: 'exists' });
    expect(r.orphanPart).toBeUndefined();
    expect(path.basename(r.conflictPath)).toBe('Gross.md');
    expect(lies(b.p('A/Gross.md'))).toBe('# Da\n');
  });

  it('Gegenprobe Verschieben im Buch: ein echtes gleichnamiges Dokument gibt die gewöhnliche Antwort', async () => {
    const b = mitRest();
    fs.writeFileSync(b.p('A/Gross.md'), '# Da\n');
    const r = await b.wege['Buch-Kapitel']('C/Gross.md', 'A');
    expect(r).toEqual({ ok: false, error: 'exists' });
    expect(lies(b.p('A/Gross.md'))).toBe('# Da\n');
  });

  it.each([
    ['Umbenennen', 'A/Notiz.md', 'Frei.md', 'A/Frei.md'],
    ['Buch-Kapitel', 'C/Gross.md', 'B', 'B/Gross.md'],
  ])('Gegenprobe %s auf einen freien Namen gelingt', async (weg, von, ziel, nach) => {
    const b = mitRest();
    expect(await b.wege[weg](von, ziel)).toMatchObject({ ok: true });
    expect(fs.existsSync(b.p(nach))).toBe(true);
    expect(b.fremdHeil('A', 2)).toBe(true);
  });
});

// 4T-003230 (Zweitblick Runde 2, Befund 1): Teile gehören nur zu einem
// Markdown-Dokument. Ein Bild, das den Namen eines geteilten Dokuments bekommt
// oder neben es kommt, ist kein Einzug neben fremde Teile und wird nicht
// abgewiesen; die Teile des Dokuments bleiben unberührt.
describe('Ein Bild mit dem Namen eines geteilten Dokuments zieht ein', () => {
  const BILD = 'PNG-Inhalt';
  function mitDokument() {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3], { katalog: [1, 2, 3] });
    return b;
  }
  const eigenHeil = (b) =>
    [1, 2, 3].every((i) => lies(b.p(`A/${teilName(i)}`)) === teilText('Eigen', i));

  it('Umbenennen eines Bildes auf den Namen des Dokuments', async () => {
    const b = mitDokument();
    fs.writeFileSync(b.p('A/Skizze.png'), BILD);
    expect(await b.wege.Umbenennen('A/Skizze.png', 'Gross.png')).toMatchObject({ ok: true });
    expect(lies(b.p('A/Gross.png'))).toBe(BILD);
    expect(eigenHeil(b)).toBe(true);
  });

  it('Workflow move eines gleichnamigen Bildes neben das Dokument', async () => {
    const b = mitDokument();
    fs.writeFileSync(b.p('C/Gross.png'), BILD);
    expect(await b.wege['Workflow move']('C/Gross.png', 'A')).toMatchObject({ ok: true });
    expect(lies(b.p('A/Gross.png'))).toBe(BILD);
    expect(eigenHeil(b)).toBe(true);
  });

  // Die Gegenprobe für ein Markdown-Dokument, das neben fremde Teile einzieht,
  // tragen die Fälle «ein anschließender fremder Teil» und «ein fremder Teil mit
  // Abstand» im Block «Ein geteiltes Dokument zieht in einen Ordner mit verwaisten
  // Teilen ein» oben (Zweitblick Runde 3, Hinweis 1): Dort ist der Name frei, und
  // die Abweisung kommt allein aus der Teil-Prüfung.
});

describe('Das Dokument liegt schon neben einem verwaisten Teil', () => {
  // Drei eigene Teile, ein fremder vierter; das Verzeichnis in der Begleitdatei
  // nennt die drei eigenen.
  function nebenWaise() {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3], { katalog: [1, 2, 3] });
    b.lege('A', 'Fremd', [4]);
    return b;
  }

  // Bekannte Grenze (siehe GEMISCHT): Die Erwartung «nur eigener Text» ist auf
  // die Bedingung «kein Text geht verloren» umgestellt.
  it('Öffnen verliert keinen Text (Bekannte Grenze: der fremde Text erscheint)', async () => {
    const b = nebenWaise();
    expect(eindruck(await b.lade('A/Gross.md'))).toEqual(GEMISCHT);
    expect(verlorenIn(b, 'A')).toEqual([]);
    expect(b.fremdHeil('A', 4)).toBe(true);
  });

  // Bekannte Grenze: Das Verzeichnis nennt den Teil mit passender Zeile; keine
  // Datei des Dokuments wird dabei angefasst.
  it('Öffnen führt das Verzeichnis der Begleitdatei nach, ohne eine Datei zu ändern', async () => {
    const b = nebenWaise();
    await b.lade('A/Gross.md');
    const { parts } = JSON.parse(lies(b.p('A/Gross.mdd'))).parts;
    expect(parts.map((t) => t.index)).toEqual([1, 2, 3, 4]);
    expect(verlorenIn(b, 'A')).toEqual([]);
    expect(b.fremdHeil('A', 4)).toBe(true);
  });

  // Bekannte Grenze: Der Nachtrag landet in der fremden Datei, sie ist also
  // nicht mehr byte-gleich; ihr Text steht vollständig weiter darin.
  it('Anhängen am Schluss und Speichern verliert keinen Text (Bekannte Grenze)', async () => {
    const b = nebenWaise();
    const stand = (await b.lade('A/Gross.md')).content;
    const r = await b.speichere('A/Gross.md', `${stand}Nachtrag\n`, stand);
    expect(r).toMatchObject({ ok: true });
    expect(verlorenIn(b, 'A')).toEqual([]);
    expect(lies(b.p(`A/${teilName(4)}`))).toContain('Text von Fremd, Teil 4.');
    expect((await b.lade('A/Gross.md')).content).toBe(`${stand}Nachtrag\n`);
  });

  // Bekannte Grenze, von der Steuerung entschieden (4T-003216, Antwort vom
  // 2026-12-18, Option A): Der fremde Text erscheint im Dokument, weil Option A
  // ihn von einem eigenen Teil nicht unterscheiden kann. Streicht der Anwender
  // ihn und speichert, ist das eine gewollte Änderung an sichtbarem Text und
  // kein Verlust im Sinn der Bedingung: Der gestrichene Text ist fort, alles
  // andere bleibt. Die Ursache beseitigt erst eine Kennung des Dokuments in
  // jedem Teil (Datei-Format, nicht in diesem Zug).
  it('Löschen des fremden Texts im Editor entfernt nur den gestrichenen Text (Bekannte Grenze)', async () => {
    const b = nebenWaise();
    const stand = (await b.lade('A/Gross.md')).content;
    const stelle = stand.indexOf('## Fremd ');
    expect(stelle).toBeGreaterThan(0);
    expect(await b.speichere('A/Gross.md', stand.slice(0, stelle), stand)).toMatchObject({
      ok: true,
    });
    expect(verlorenIn(b, 'A')).toEqual(['Text von Fremd, Teil 4.']);
    expect((await b.lade('A/Gross.md')).content).toBe(stand.slice(0, stelle));
  });

  // Bekannte Grenze: Das Vereinen nimmt den Teil mit passender Zeile in die
  // eine Datei auf und entfernt seine Datei; sein Text steht danach dort.
  it('Teile wieder vereinen verliert keinen Text (Bekannte Grenze)', async () => {
    const b = nebenWaise();
    expect(await b.vereine('A/Gross.md')).toMatchObject({ ok: true });
    expect(b.namen('A')).toEqual(['Gross.md']);
    expect(verlorenIn(b, 'A')).toEqual([]);
  });

  it('Gegenprobe: eine Änderung vorn lässt den fremden Teil byte-gleich', async () => {
    const b = nebenWaise();
    const stand = (await b.lade('A/Gross.md')).content;
    const neu = stand.replace('Text von Eigen, Teil 1.', 'Neuer Text.');
    expect(await b.speichere('A/Gross.md', neu, stand)).toMatchObject({ ok: true });
    expect(lies(b.p('A/Gross.md'))).toContain('Neuer Text.');
    expect(b.fremdHeil('A', 4)).toBe(true);
  });

  // Bekannte Grenze: Ein anderer Grundname in der Zeile ist nach der
  // Entscheidung (Option A) kein Ausschluss-Grund, weil sonst ein außerhalb des
  // Programms umbenanntes Dokument zerfiele. Der Teil zählt also zum Dokument;
  // beim Speichern erhält seine Zeile den Grundnamen des Dokuments, sein Text
  // bleibt vollständig in seiner Datei.
  it('eine Datei mit Teil-Namen mit der Zeile eines anderen Dokuments verliert keinen Text', async () => {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3], { katalog: [1, 2, 3] });
    fs.writeFileSync(b.p(`A/${teilName(4)}`), teilText('Fremd', 4, 'Anderes'));
    const { content } = await b.lade('A/Gross.md');
    expect(await b.speichere('A/Gross.md', `${content}Nachtrag\n`, content)).toMatchObject({
      ok: true,
    });
    expect(verlorenIn(b, 'A')).toEqual([]);
    expect(lies(b.p(`A/${teilName(4)}`))).toContain('Text von Fremd, Teil 4.');
  });

  // Hier widersprechen Name und Datei einander schon heute erkennbar.
  it.each([
    ['ohne Zuordnungs-Zeile', '# Fremd eins\n\nEine Notiz des Anwenders.\n'],
    ['mit einer anderen Position in der Zeile', teilText('Fremd', 7)],
  ])('eine Datei mit Teil-Namen %s gerät nicht ins Dokument', async (_art, inhalt) => {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3], { katalog: [1, 2, 3] });
    fs.writeFileSync(b.p(`A/${teilName(4)}`), inhalt);
    const { content } = await b.lade('A/Gross.md');
    expect.soft(content).not.toMatch(/Fremd|Notiz des Anwenders/);
    await b.speichere('A/Gross.md', `${content}Nachtrag\n`, content);
    expect(lies(b.p(`A/${teilName(4)}`)) === inhalt).toBe(true);
  });
});

describe('Ein ungeteiltes Dokument wächst neben verwaisten Teilen über die Schwelle', () => {
  async function waechst(waisen) {
    const b = bereich();
    b.lege('A', 'Fremd', waisen);
    fs.writeFileSync(b.p('A/Gross.md'), '# Klein\n');
    const text = grosserText('Eigen');
    const r = await b.speichere('A/Gross.md', text, '# Klein\n');
    const offen = await b.lade('A/Gross.md');
    return { b, r, offen, abschnitte: zaehle(text, '## Eigen ') };
  }

  it('Gegenprobe: ein belegter Teil-Name verhindert die Teilung, mit Hinweis', async () => {
    const { b, r, offen, abschnitte } = await waechst([2, 3]);
    expect(r).toMatchObject({ ok: true, geteilt: false, hinweis: 'fremde-datei' });
    expect(eindruck(offen)).toEqual({ ...NUR_EIGEN, eigen: abschnitte });
    expect([b.fremdHeil('A', 2), b.fremdHeil('A', 3)]).toEqual([true, true]);
  });

  // Die Teilung ergibt drei Dateien. Geprüft werden nur deren Namen, nicht ob
  // dahinter noch fremde Teile liegen.
  it.each([4, 6])('ein fremder Teil %i hinter den neuen gerät nicht dazu', async (position) => {
    const { b, r, offen, abschnitte } = await waechst([position]);
    expect(r).toMatchObject({ ok: true });
    expect.soft(eindruck(offen)).toEqual({ ...NUR_EIGEN, eigen: abschnitte });
    expect(b.fremdHeil('A', position)).toBe(true);
  });
});

// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antworten 122 und 123):
// Bliebe eine Datei mit dem Namen eines Teils am alten Ort zurück, hält der Weg
// an und nennt sie. Zuvor meldete er Erfolg, und der Rückweg war versperrt.
describe('Das Dokument soll den Ordner verlassen, verwaiste Teile lägen dort weiter', () => {
  const ZIELE = { 'Workflow move': 'B', 'Workflow rename': 'Neu.md', Umbenennen: 'Neu.md' };

  it.each(Object.entries(ZIELE))('%s eines ungeteilten Dokuments hält an', async (weg, ziel) => {
    const b = bereich();
    b.lege('A', 'Fremd', [2, 3]);
    fs.writeFileSync(b.p('A/Gross.md'), '# Klein\n');
    const r = await b.wege[weg]('A/Gross.md', ziel);
    expect(r).toMatchObject({ ok: false, code: 'partForeign' });
    expect(lies(b.p('A/Gross.md'))).toBe('# Klein\n');
    expect(b.namen('A')).toHaveLength(3);
    expect(b.namen('B')).toEqual([]);
    expect([b.fremdHeil('A', 2), b.fremdHeil('A', 3)]).toEqual([true, true]);
  });

  // Zweitblick vom 2026-12-18: Eine reine Änderung der Groß- und
  // Kleinschreibung lässt das Dokument an seinem Platz; die verwaisten Teile
  // lagen schon vorher daneben und sind kein Grund zur Abweisung.
  // Das gilt, wo das Dateisystem Groß- und Kleinschreibung nicht unterscheidet
  // (Windows, macOS, `pathCompareKey`). Unter Linux sind `Gross.md` und
  // `gross.md` zwei Namen: Die Teile `Gross•part-…` blieben dort ohne Dokument
  // zurück, und der Weg hält an wie bei jedem anderen neuen Namen (Nachtrag vom
  // 2026-12-24, von der Steuerung entschieden, Antwort 234).
  it('Umbenennen nur in der Groß- und Kleinschreibung neben verwaisten Teilen', async () => {
    const b = bereich();
    b.lege('A', 'Fremd', [2, 3]);
    fs.writeFileSync(b.p('A/Gross.md'), '# Klein\n');
    const r = await b.wege.Umbenennen('A/Gross.md', 'gross.md');
    const gleicherName = pathCompareKey('Gross.md') === pathCompareKey('gross.md');
    expect(r).toMatchObject(gleicherName ? { ok: true } : { ok: false, code: 'partForeign' });
    expect(b.namen('A')).toHaveLength(3);
    expect(b.namen('A')).toContain(gleicherName ? 'gross.md' : 'Gross.md');
    expect(lies(b.p(gleicherName ? 'A/gross.md' : 'A/Gross.md'))).toBe('# Klein\n');
    expect([b.fremdHeil('A', 2), b.fremdHeil('A', 3)]).toEqual([true, true]);
  });

  // Bekannte Grenze (siehe GEMISCHT): Der Teil mit passender Zeile zieht mit;
  // er liegt danach unverändert im Ziel, kein Text geht verloren.
  it('Workflow move eines geteilten Dokuments verliert keinen Text (Bekannte Grenze)', async () => {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3], { katalog: [1, 2, 3] });
    b.lege('A', 'Fremd', [4]);
    expect(await b.wege['Workflow move']('A/Gross.md', 'B')).toMatchObject({ ok: true });
    expect(b.namen('A')).toEqual([]);
    expect(verlorenIn(b, 'B')).toEqual([]);
    expect(b.fremdHeil('B', 4)).toBe(true);
  });

  it('Buch-Kapitel eines ungeteilten Kapitels neben fremden Teilen hält an', async () => {
    const b = bereich();
    b.lege('A', 'Fremd', [2, 3]);
    fs.writeFileSync(b.p('A/Gross.md'), '# Klein\n');
    const r = await b.wege['Buch-Kapitel']('A/Gross.md', 'B');
    expect(r).toMatchObject({ ok: false, error: 'partForeign' });
    expect(b.namen('A')).toHaveLength(3);
    expect(b.namen('B')).toEqual([]);
    expect([b.fremdHeil('A', 2), b.fremdHeil('A', 3)]).toEqual([true, true]);
  });
});

describe('Gegenproben: echte eigene Teile gehören weiter zum Dokument', () => {
  it.each([
    ['mit vollständigem Verzeichnis', [1, 2, 3]],
    ['ohne Begleitdatei', null],
  ])('ein Dokument %s öffnet vollständig und speichert', async (_art, katalog) => {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3], { katalog });
    const offen = await b.lade('A/Gross.md');
    expect(eindruck(offen)).toEqual(NUR_EIGEN);
    const r = await b.speichere('A/Gross.md', `${offen.content}Nachtrag\n`, offen.content);
    expect(r).toMatchObject({ ok: true });
    expect(lies(b.p(`A/${teilName(3)}`))).toContain('Nachtrag');
  });

  // Auf der Platte dieselbe Lage wie oben «neben einem verwaisten Teil»: Der
  // vierte Teil fehlt im Verzeichnis, gehört hier aber zum Dokument. So bleibt
  // es stehen, wenn das Verzeichnis nach dem Schreiben des Teils nicht mehr
  // nachgezogen wurde oder eine ältere Begleitdatei zurückkommt.
  it('ein eigener Teil, den ein veraltetes Verzeichnis nicht nennt, bleibt sichtbar', async () => {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3, 4], { katalog: [1, 2, 3] });
    expect(eindruck(await b.lade('A/Gross.md'))).toEqual({ ...NUR_EIGEN, eigen: 4 });
  });

  it.each([
    ['mit Begleitdatei', [1, 2, 3]],
    ['ohne Begleitdatei', null],
  ])('%s außerhalb des Programms kopiert, öffnet die Kopie vollständig', async (_art, katalog) => {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3], { katalog });
    for (const n of fs.readdirSync(b.p('A'))) fs.copyFileSync(b.p(`A/${n}`), b.p(`B/${n}`));
    expect(eindruck(await b.lade('B/Gross.md'))).toEqual(NUR_EIGEN);
  });

  // Die Zuordnungs-Zeilen nennen danach noch den alten Grundnamen; wer allein
  // an ihm einen fremden Teil erkennt, zerlegt dieses Dokument.
  it('außerhalb des Programms samt Teilen umbenannt, öffnet es vollständig', async () => {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3]);
    for (const i of [1, 2, 3]) {
      fs.renameSync(b.p(`A/${teilName(i)}`), b.p(`A/${teilName(i, 'Neu')}`));
    }
    expect(eindruck(await b.lade('A/Neu.md'))).toEqual(NUR_EIGEN);
  });
});

// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antworten 122 und 123):
// Eine Datei mit dem Namen eines Teils, die nicht zum Dokument gehört, wird
// überall genannt, wo sie bisher still liegen blieb: beim Öffnen, beim Speichern
// und vor dem Umbenennen und Verschieben. Jeder Ausweg, den eine Meldung nennt,
// wird hier einmal gegangen.
describe('Eine ausgelassene Datei wird genannt', () => {
  const NOTIZ = '# Notiz\n\nEine Notiz des Anwenders.\n';
  const WEGE_AB = {
    'Workflow move': 'B',
    'Workflow rename': 'Neu.md',
    Umbenennen: 'Neu.md',
    'Buch-Kapitel': 'B',
  };

  // Eigene Teile an `eigen`, die Notiz des Anwenders an jeder Stelle von `fremd`.
  function mitNotiz(eigen, fremd) {
    const b = bereich();
    b.lege('A', 'Eigen', eigen);
    for (const i of fremd) fs.writeFileSync(b.p(`A/${teilName(i)}`), NOTIZ);
    return b;
  }
  const abbild = (b, ordner) => b.namen(ordner).map((n) => [n, lies(b.p(`${ordner}/${n}`))]);
  const genannt = (offen) => (offen.ausgelassen || []).map((a) => path.basename(a.pfad));
  const verzeichnis = (b) => JSON.parse(lies(b.p('A/Gross.mdd'))).parts.parts.map((t) => t.index);

  // Ein vom Programm selbst geteiltes Dokument aus drei Dateien, dahinter die Notiz.
  async function grossMitNotiz() {
    const b = bereich();
    fs.writeFileSync(b.p('A/Gross.md'), '# Klein\n');
    await b.speichere('A/Gross.md', grosserText('Eigen'), '# Klein\n');
    expect(b.namen('A')).toEqual([teilName(1), teilName(2), teilName(3)].sort());
    const vorher = await b.lade('A/Gross.md');
    fs.writeFileSync(b.p(`A/${teilName(4)}`), NOTIZ);
    return { b, vorher };
  }

  it('Öffnen, letzte Datei: bearbeitbar, mit Name, Grund und passender Zeile', async () => {
    const b = mitNotiz([1, 2, 3], [4]);
    const offen = await b.lade('A/Gross.md');
    expect(eindruck(offen)).toEqual(NUR_EIGEN);
    expect(offen.ausgelassen).toEqual([
      {
        pfad: b.p(`A/${teilName(4)}`),
        index: 4,
        grund: 'ohneZuordnung',
        zeile: 'doc-part: v1|4|Gross',
      },
    ]);
  });

  it('Öffnen, mittlere Datei: nur lesbar, und alle Dateien sind genannt', async () => {
    const b = mitNotiz([1, 4], [2, 3, 5]);
    const offen = await b.lade('A/Gross.md');
    expect(offen).toMatchObject({ nurLesen: 'partsMissing', fehlend: [2, 3] });
    expect(genannt(offen)).toEqual([teilName(2), teilName(3), teilName(5)]);
    // Auch das Speichern nennt sie.
    const r = await b.speichere('A/Gross.md', 'neu\n', offen.content);
    expect(r).toMatchObject({ ok: false, reason: 'partsMissing', fehlend: [2, 3] });
    expect(genannt(r)).toEqual([teilName(2), teilName(3), teilName(5)]);
  });

  it('Ausweg, mittlere Datei: der richtige Teil an ihrer Stelle macht es bearbeitbar', async () => {
    const b = mitNotiz([1, 3], [2]);
    expect(genannt(await b.lade('A/Gross.md'))).toEqual([teilName(2)]);
    fs.renameSync(b.p(`A/${teilName(2)}`), b.p('A/Notiz.md'));
    b.lege('A', 'Eigen', [2]);
    const offen = await b.lade('A/Gross.md');
    expect(eindruck(offen)).toEqual(NUR_EIGEN);
    expect(offen.ausgelassen).toBeUndefined();
  });

  it.each([
    ['ohne Zuordnungs-Zeile', 4, NOTIZ],
    ['mit anderer Position', 4, teilText('Fremd', 7)],
    ['an mittlerer Stelle', 2, NOTIZ],
  ])('Ausweg Dateikopf berichtigen: eine Datei %s gehört danach dazu', async (_art, i, inhalt) => {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3]);
    fs.writeFileSync(b.p(`A/${teilName(i)}`), inhalt);
    const [{ zeile }] = (await b.lade('A/Gross.md')).ausgelassen;
    // Der Anwender öffnet die Datei selbst, trägt die genannte Zeile ein und speichert.
    const einzeln = await b.lade(`A/${teilName(i)}`);
    expect(einzeln).toMatchObject({ ok: true, path: b.p(`A/${teilName(i)}`), content: inhalt });
    const rumpf = inhalt.replace(/^---\n[^]*?\n---\n/, '');
    const neu = `---\n${zeile}\n---\n${rumpf}`;
    expect(await b.speichere(`A/${teilName(i)}`, neu, inhalt)).toMatchObject({ ok: true });
    const offen = await b.lade('A/Gross.md');
    expect(offen.nurLesen).toBeUndefined();
    expect(offen.ausgelassen).toBeUndefined();
    expect(offen.content).toContain(rumpf.trim());
  });

  it('Speichern eines kürzer gewordenen Dokuments lässt die Datei unberührt', async () => {
    const { b, vorher } = await grossMitNotiz();
    const kurz = vorher.content.slice(0, vorher.content.indexOf('## Eigen 3\n'));
    expect(await b.speichere('A/Gross.md', kurz, vorher.content)).toMatchObject({ ok: true });
    expect(lies(b.p(`A/${teilName(4)}`))).toBe(NOTIZ);
    expect(verzeichnis(b)).not.toContain(4);
    const offen = await b.lade('A/Gross.md');
    expect(offen.content).toBe(kurz);
    expect(genannt(offen)).toEqual([teilName(4)]);
  });

  it('Speichern, das einen weiteren Teil braucht, nennt die Datei und schreibt nichts', async () => {
    const { b, vorher } = await grossMitNotiz();
    const lang = `${vorher.content}\n${grosserText('Eigen')}`;
    const stand = abbild(b, 'A');
    const r = await b.speichere('A/Gross.md', lang, vorher.content);
    expect(r).toMatchObject({ ok: false, code: 'fremde-datei' });
    expect(r.satz).toContain(`'${teilName(4)}'`);
    expect(r.satz).not.toMatch(/\{\w+\}/);
    expect(abbild(b, 'A')).toEqual(stand);
    // Ausweg: Nach dem Umbenennen der Datei gelingt dasselbe Speichern.
    fs.renameSync(b.p(`A/${teilName(4)}`), b.p('A/Notiz.md'));
    expect(await b.speichere('A/Gross.md', lang, vorher.content)).toMatchObject({ ok: true });
    expect((await b.lade('A/Gross.md')).content).toBe(lang);
    expect(lies(b.p('A/Notiz.md'))).toBe(NOTIZ);
  });

  it('Die erste Teilung unterbleibt und nennt die Datei, danach gelingt sie', async () => {
    const b = bereich();
    fs.writeFileSync(b.p('A/Gross.md'), '# Klein\n');
    fs.writeFileSync(b.p(`A/${teilName(6)}`), NOTIZ);
    const text = grosserText('Eigen');
    const r = await b.speichere('A/Gross.md', text, '# Klein\n');
    expect(r).toMatchObject({ ok: true, geteilt: false, hinweis: 'fremde-datei' });
    expect(r.hinweisDatei).toBe(b.p(`A/${teilName(6)}`));
    fs.renameSync(b.p(`A/${teilName(6)}`), b.p('A/Notiz.md'));
    expect(await b.speichere('A/Gross.md', `${text}Mehr\n`, text)).toMatchObject({
      ok: true,
      geteilt: true,
    });
  });

  // Die Codes der vier Wege: Kaskade und Buch-Kanal tragen die Dateien in
  // `ausgelassen`, der Workflow seine Namen im Satz-Detail.
  const nenntDatei = (r) => (r.detail && r.detail.teile ? r.detail.teile : genannt(r).join(', '));

  it.each(Object.entries(WEGE_AB))(
    '%s hält vor der ersten Bewegung an und gelingt nach dem Ausweg',
    async (weg, ziel) => {
      const b = mitNotiz([1, 2, 3], [4, 5]);
      const stand = abbild(b, 'A');
      const r = await b.wege[weg]('A/Gross.md', ziel);
      expect(r.ok).toBe(false);
      expect(r.code || r.error).toBe('partForeign');
      expect(nenntDatei(r)).toBe(`${teilName(4)}, ${teilName(5)}`);
      expect(abbild(b, 'A')).toEqual(stand);
      expect(b.namen('B')).toEqual([]);
      // Ausweg: die Dateien umbenennen, dann zieht das Dokument vollständig um.
      fs.renameSync(b.p(`A/${teilName(4)}`), b.p('A/Notiz 1.md'));
      fs.renameSync(b.p(`A/${teilName(5)}`), b.p('A/Notiz 2.md'));
      expect(await b.wege[weg]('A/Gross.md', ziel)).toMatchObject({ ok: true });
      const neu = ziel === 'B' ? 'B/Gross.md' : 'A/Neu.md';
      expect(eindruck(await b.lade(neu))).toEqual(NUR_EIGEN);
      expect(lies(b.p('A/Notiz 1.md'))).toBe(NOTIZ);
    },
  );

  // 4T-003456: Der Schritt nennt den Teil und endet nicht als Teilfehler.
  it('Workflow rename hält bei einem Teil an, der nicht in UTF-8 vorliegt', async () => {
    const b = bereich();
    b.lege('A', 'Eigen', [1, 2, 3], { katalog: [1, 2, 3] });
    fs.appendFileSync(b.p(`A/${teilName(2)}`), Buffer.from('Grüße\n', 'latin1'));
    const stand = abbild(b, 'A');
    const r = await b.wege['Workflow rename']('A/Gross.md', 'Neu.md');
    expect(r).toMatchObject({ ok: false, code: 'partNotUtf8', detail: { teile: teilName(2) } });
    expect(abbild(b, 'A')).toEqual(stand);
  });

  it('Ausweg Dateikopf berichtigen: danach zieht die Datei beim Umbenennen mit', async () => {
    const b = mitNotiz([1, 2], [3]);
    const halt = await b.wege.Umbenennen('A/Gross.md', 'Neu.md');
    expect(halt).toMatchObject({ ok: false, code: 'partForeign' });
    const [{ pfad, zeile }] = halt.ausgelassen;
    fs.writeFileSync(pfad, `---\n${zeile}\n---\n${NOTIZ}`);
    expect(await b.wege.Umbenennen('A/Gross.md', 'Neu.md')).toMatchObject({ ok: true });
    expect(b.namen('A')).not.toContain(teilName(3));
    expect((await b.lade('A/Neu.md')).content).toContain('Eine Notiz des Anwenders.');
  });

  it('Umbenennen nimmt eine solche Datei einer Unterseite mit, es gibt keinen Halt', async () => {
    const b = bereich();
    fs.writeFileSync(b.p('A/Buch.md'), '# Buch\n');
    b.lege('A', 'Eigen', [1, 2], { name: `Buch${subpages.SUBPAGE_SEP}Kind` });
    const fremd = b.p(`A/${teilName(3, `Buch${subpages.SUBPAGE_SEP}Kind`)}`);
    fs.writeFileSync(fremd, NOTIZ);
    // Teile einer Unterseite findet die Suche nach Nachfahren über den Namen; sie
    // ziehen alle mit, es bleibt also nichts zurück und es gibt keinen Halt.
    expect(await b.wege.Umbenennen('A/Buch.md', 'Neu.md')).toMatchObject({ ok: true });
    expect(fs.existsSync(fremd)).toBe(false);
    expect(lies(b.p(`A/${teilName(3, `Neu${subpages.SUBPAGE_SEP}Kind`)}`))).toBe(NOTIZ);
  });

  it('Gegenprobe: ein vollständiges großes Dokument öffnet und speichert ohne Hinweis', async () => {
    const b = bereich();
    fs.writeFileSync(b.p('A/Gross.md'), '# Klein\n');
    await b.speichere('A/Gross.md', grosserText('Eigen'), '# Klein\n');
    const offen = await b.lade('A/Gross.md');
    expect(offen).toMatchObject({ ok: true });
    expect([offen.nurLesen, offen.fehlend, offen.ausgelassen]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    const lang = `${offen.content}\n${grosserText('Eigen')}`;
    expect(await b.speichere('A/Gross.md', lang, offen.content)).toMatchObject({ ok: true });
    expect(await b.wege['Workflow move']('A/Gross.md', 'B')).toMatchObject({ ok: true });
    expect((await b.lade('B/Gross.md')).content).toBe(lang);
    expect(b.namen('A')).toEqual([]);
  });

  it('Ungeteiltes Dokument neben Dateien mit Teil-Namen: kein Hinweis beim Öffnen', async () => {
    const b = mitNotiz([], [2]);
    fs.writeFileSync(b.p('A/Gross.md'), '# Klein\n');
    const offen = await b.lade('A/Gross.md');
    expect(offen).toMatchObject({ ok: true, content: '# Klein\n' });
    expect(offen.ausgelassen).toBeUndefined();
  });
});
