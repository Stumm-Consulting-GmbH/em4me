// Verschieben einer Kapitel-Datei im Buch (Story 4S-000756), wenn das Kapitel ein
// geteiltes Dokument ist (Story 4S-000846). Der Kanal `books:moveChapterFileTo`
// (src/main/ipc/books.js) bewegt genau eine Datei, während das Umbenennen die
// Folgeteile über die Kaskade mitnimmt (src/main/documents/rename-cascade.js).
// Gefragt ist, ob dabei Text verloren geht oder in ein fremdes Dokument gerät.
//
// Buch-Kanal, Bewegung, Kaskade, Lese- und Speicher-Kanal samt Historie laufen
// echt in einem temporären Ordner; nachgebaut sind nur Fenster und Dialoge.
// Geteilt wird über `file:save`, damit die Teile aussehen wie beim Anwender und
// die Begleitdatei mit dem Verzeichnis der Teile auf demselben Weg entsteht.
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
const saveGuard = require('../../src/main/documents/save-guard.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { DOKUMENT_SCHWELLE } = require('../../src/shared/document-split.js');
const subpages = require('../../src/shared/subpages.js');

const tmpDirs = [];
afterEach(() => {
  reihe._ruecksetzenFuerPruefungen();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');
const zaehle = (text, stelle) => text.split(stelle).length - 1;
const isMarkdownPath = (p) => /\.md$/i.test(p);

// Ein Text, der mehrere Dateien ergibt. Die Kennung steht in jedem Abschnitt,
// damit sich im geöffneten Dokument ablesen lässt, woher ein Abschnitt stammt.
function grosserText(kennung, anfang = 1) {
  const absatz = `${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(40)}\n\n`;
  const teile = [`# Gross\n\n`];
  let laenge = 0;
  for (let i = anfang; laenge < DOKUMENT_SCHWELLE * 2.5; i += 1) {
    const abschnitt = `## ${kennung} Abschnitt ${i}.\n\n${absatz.repeat(10)}`;
    teile.push(abschnitt);
    laenge += abschnitt.length;
  }
  return `${teile.join('')}Ende ${kennung}\n`;
}

// Ein Buch-Ordner mit drei Unterordnern und der ganzen Werkzeug-Kette.
function buch() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-kapitel-teile-')));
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
  // Historie abgeschaltet wie ab Werk; ihre Begleitdatei entsteht trotzdem beim
  // ersten Teilen, weil `file:save` den alten Stand vorher sichert.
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
  const kaskade = createRenameCascade({
    subpages,
    isMarkdownPath,
    renameSingleFile: lu.renameSingleFile,
    sendBookStateForDirs: async () => {},
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: async () => ({ updated: [], failed: [] }),
    broadcast: () => {},
  });

  const kanal = new Map();
  const handle = (k, fn) => kanal.set(k, fn);
  registerBooksIpc(handle, {
    dialog: {},
    senderWindow: () => fenster,
    tForWindow: (_w, k) => k,
    broadcast: () => {},
    appIdOfWindow: () => 1,
    activeBooks: new Map([[1, root]]),
    bookPayloadFor: async () => null,
    sendBookState: async () => {},
    renameSingleFile: lu.renameSingleFile,
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: async () => ({ updated: [], failed: [] }),
    // Damit eine Behebung über die Kaskade hier ohne Änderung des Aufbaus läuft.
    subpages,
    isMarkdownPath,
    cascade: kaskade,
    areaOfWindow,
  });
  registerFilesIpc(handle, {
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    senderWindow: () => fenster,
    areaOfWindow,
    tForWindow: (_w, k) => k,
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
  const lade = (rel) => kanal.get('file:read')(ev, p(rel));
  const speichere = (rel, text, opts) => kanal.get('file:save')(ev, p(rel), text, opts);

  return {
    root,
    p,
    lade,
    speichere,
    verschiebe: (relPath, ziel) =>
      kanal.get('books:moveChapterFileTo')(ev, { relPath, targetDir: p(ziel) }),
    async benenneUm(von, nach) {
      const paare = await kaskade.cascadePairs(p(von), p(nach));
      return kaskade.runCascade(fenster, paare, { anchorNew: p(nach) });
    },
    // Legt `<ordner>/Gross.md` als geteiltes Dokument mit eigener Kennung an.
    async geteilt(ordner, kennung) {
      const rel = `${ordner}/Gross.md`;
      const text = grosserText(kennung);
      fs.writeFileSync(p(rel), text, 'utf8');
      expect(await speichere(rel, text)).toMatchObject({ ok: true, geteilt: true });
      expect(namen(root, ordner).length).toBeGreaterThanOrEqual(3);
      const offen = await lade(rel);
      expect(offen.nurLesen).toBeUndefined();
      return { text: offen.content, dateien: inhalte(root, ordner) };
    },
  };
}

// Die Markdown-Dateien eines Ordners, als Namen und mit Inhalt.
const namen = (root, ordner) =>
  fs
    .readdirSync(path.join(root, ordner))
    .filter((n) => n.endsWith('.md'))
    .sort();
const inhalte = (root, ordner) =>
  Object.fromEntries(namen(root, ordner).map((n) => [n, lies(path.join(root, ordner, n))]));

// Welche Dateien weichen ab? Namen statt ganzer Texte, sonst stünden Megabytes
// in der Fehlermeldung.
function abweichend(vorher, nachher) {
  const alle = new Set([...Object.keys(vorher), ...Object.keys(nachher)]);
  return [...alle].filter((n) => vorher[n] !== nachher[n]).sort();
}

// Was der Anwender nach dem Öffnen vor sich hat, in wenigen Angaben.
function eindruck(offen, kennung) {
  return {
    ganzerText: zaehle(offen.content, `Ende ${kennung}\n`) === 1,
    nurLesen: offen.nurLesen || false,
    fehlend: offen.fehlend || [],
  };
}
const GANZ = { ganzerText: true, nurLesen: false, fehlend: [] };

describe('Kapitel-Datei eines geteilten Dokuments verschieben', () => {
  it('die Folgeteile liegen danach beim Kapitel im Ziel-Ordner', async () => {
    const b = buch();
    const vorher = await b.geteilt('A', 'Eins');

    expect(await b.verschiebe('A/Gross.md', 'B')).toMatchObject({ ok: true });

    expect({ alt: namen(b.root, 'A'), ziel: namen(b.root, 'B') }).toEqual({
      alt: [],
      ziel: Object.keys(vorher.dateien),
    });
  });

  it('das Kapitel öffnet im Ziel-Ordner vollständig und lässt sich speichern', async () => {
    const b = buch();
    const vorher = await b.geteilt('A', 'Eins');
    expect(await b.verschiebe('A/Gross.md', 'B')).toMatchObject({ ok: true });

    const offen = await b.lade('B/Gross.md');
    expect.soft(eindruck(offen, 'Eins')).toEqual(GANZ);
    // Der Reiter war beim Verschieben offen und hält den ganzen Text.
    const r = await b.speichere('B/Gross.md', `${vorher.text}Nachtrag\n`, {
      expected: vorher.text,
    });
    expect.soft(r).toMatchObject({ ok: true });
  });

  // Ohne Begleitdatei fehlt das Verzeichnis der Teile, der einzige Zeuge für
  // fehlende letzte Teile. Das Handbuch nennt ihr Löschen als Ausweg.
  it('ohne Begleitdatei öffnet es ebenso vollständig, nie still verkürzt', async () => {
    const b = buch();
    await b.geteilt('A', 'Eins');
    fs.rmSync(b.p('A/Gross.mdd'));
    expect(await b.verschiebe('A/Gross.md', 'B')).toMatchObject({ ok: true });

    expect(eindruck(await b.lade('B/Gross.md'), 'Eins')).toEqual(GANZ);
  });

  it('Gegenprobe: ein ungeteiltes Kapitel zieht ganz um und öffnet beschreibbar', async () => {
    const b = buch();
    fs.writeFileSync(b.p('A/Klein.md'), '# Klein\n\nEnde Eins\n');
    expect(await b.verschiebe('A/Klein.md', 'B')).toMatchObject({ ok: true });
    expect(namen(b.root, 'A')).toEqual([]);
    expect(eindruck(await b.lade('B/Klein.md'), 'Eins')).toEqual(GANZ);
  });

  it('Gegenprobe: das Umbenennen nimmt die Folgeteile mit', async () => {
    const b = buch();
    const vorher = await b.geteilt('A', 'Eins');
    expect(await b.benenneUm('A/Gross.md', 'A/Neu.md')).toMatchObject({ ok: true });
    expect(namen(b.root, 'A')).toHaveLength(Object.keys(vorher.dateien).length);
    expect(eindruck(await b.lade('A/Neu.md'), 'Eins')).toEqual(GANZ);
  });

  it('Gegenprobe: zurückverschoben ist das Dokument unverändert wieder da', async () => {
    const b = buch();
    const vorher = await b.geteilt('A', 'Eins');
    expect(await b.verschiebe('A/Gross.md', 'B')).toMatchObject({ ok: true });
    expect(await b.verschiebe('B/Gross.md', 'A')).toMatchObject({ ok: true });
    expect(abweichend(vorher.dateien, inhalte(b.root, 'A'))).toEqual([]);
    expect(eindruck(await b.lade('A/Gross.md'), 'Eins')).toEqual(GANZ);
  });

  // Das Handbuch nennt die Unterseiten eine logische Ordnung, unabhängig vom
  // Ordner (src/i18n/help/subpages.de.md); hier steht der heutige Stand fest.
  it('Unterseiten des Kapitels bleiben an ihrem Ort', async () => {
    const b = buch();
    const unter = `Seite${subpages.SUBPAGE_SEP}Entwurf.md`;
    fs.writeFileSync(b.p('A/Seite.md'), '# Seite\n');
    fs.writeFileSync(b.p(`A/${unter}`), '# Entwurf\n');
    expect(await b.verschiebe('A/Seite.md', 'B')).toMatchObject({ ok: true });
    expect([namen(b.root, 'A'), namen(b.root, 'B')]).toEqual([[unter], ['Seite.md']]);
  });
});

describe('Gleicher Name im Ziel-Ordner oder am alten Ort', () => {
  // Zwei Kapitel gleichen Namens in verschiedenen Ordnern, etwa «Einleitung»:
  // Das erste zieht aus A aus, das zweite aus C nach A ein.
  async function zweitesKapitelZiehtEin() {
    const b = buch();
    const eins = await b.geteilt('A', 'Eins');
    await b.geteilt('C', 'Zwei');
    expect(await b.verschiebe('A/Gross.md', 'B')).toMatchObject({ ok: true });
    expect(await b.verschiebe('C/Gross.md', 'A')).toMatchObject({ ok: true });
    return { b, eins };
  }

  it('ein einziehendes Kapitel öffnet nie mit dem Text des ausgezogenen', async () => {
    const { b } = await zweitesKapitelZiehtEin();
    const offen = await b.lade('A/Gross.md');
    expect({
      fremdeAbschnitte: zaehle(offen.content, '## Eins Abschnitt'),
      ...eindruck(offen, 'Zwei'),
    }).toEqual({ fremdeAbschnitte: 0, ...GANZ });
  });

  it('wer dort weiterschreibt, ändert keinen Text des ausgezogenen Kapitels', async () => {
    const { b, eins } = await zweitesKapitelZiehtEin();
    const stand = (await b.lade('A/Gross.md')).content;
    // Der Anwender ersetzt den letzten Satz des Dokuments, das er vor sich hat.
    const neu = stand.replace(/Ende (Eins|Zwei)\n$/, 'Neuer Schluss\n');
    expect(await b.speichere('A/Gross.md', neu, { expected: stand })).toMatchObject({ ok: true });

    // Jeder Abschnitt und der Schluss von «Eins» liegt noch irgendwo im Buch.
    const alles = ['A', 'B', 'C'].flatMap((o) => Object.values(inhalte(b.root, o))).join('');
    expect({
      abschnitte: zaehle(alles, '## Eins Abschnitt'),
      schluss: zaehle(alles, 'Ende Eins\n'),
    }).toEqual({ abschnitte: zaehle(eins.text, '## Eins Abschnitt'), schluss: 1 });
  });

  it('ein verwaister Folgeteil im Ziel-Ordner gerät nicht in das verschobene Kapitel', async () => {
    const b = buch();
    const eins = await b.geteilt('A', 'Eins');
    await b.geteilt('C', 'Zwei');
    const waise = Object.keys(eins.dateien)[1];
    fs.writeFileSync(b.p(`B/${waise}`), eins.dateien[waise]);

    await b.verschiebe('C/Gross.md', 'B');
    // Auch eine Abweisung wäre eine Lösung; dann liegt das Kapitel noch in C.
    const ort = fs.existsSync(b.p('B/Gross.md')) ? 'B' : 'C';
    const offen = await b.lade(`${ort}/Gross.md`);

    expect(zaehle(offen.content, '## Eins Abschnitt')).toBe(0);
    expect(lies(b.p(`B/${waise}`)) === eins.dateien[waise]).toBe(true);
  });

  it('Gegenprobe: liegt im Ziel ein Dokument gleichen Namens, bewegt sich nichts', async () => {
    const b = buch();
    const eins = await b.geteilt('A', 'Eins');
    const zwei = await b.geteilt('C', 'Zwei');
    expect(await b.verschiebe('A/Gross.md', 'C')).toEqual({ ok: false, error: 'exists' });
    expect(abweichend(eins.dateien, inhalte(b.root, 'A'))).toEqual([]);
    expect(abweichend(zwei.dateien, inhalte(b.root, 'C'))).toEqual([]);
  });

  it('ein neues Dokument am alten Ort übernimmt und überschreibt keinen Folgeteil', async () => {
    const b = buch();
    const eins = await b.geteilt('A', 'Eins');
    expect(await b.verschiebe('A/Gross.md', 'B')).toMatchObject({ ok: true });
    const zurueck = inhalte(b.root, 'A');

    fs.writeFileSync(b.p('A/Gross.md'), '# Neu\n');
    expect((await b.lade('A/Gross.md')).content).toBe('# Neu\n');
    // Es wächst über die Schwelle, ab der geteilt wird.
    const r = await b.speichere('A/Gross.md', grosserText('Drei'), { expected: '# Neu\n' });
    expect(r).toMatchObject({ ok: true });
    const offen = await b.lade('A/Gross.md');
    expect(zaehle(offen.content, '## Eins Abschnitt')).toBe(0);
    expect(eindruck(offen, 'Drei')).toEqual(GANZ);

    const danach = inhalte(b.root, 'A');
    expect(Object.keys(zurueck).filter((n) => zurueck[n] !== danach[n])).toEqual([]);
    expect(Object.keys(eins.dateien).length).toBeGreaterThanOrEqual(3);
  });

  // Das Umbenennen sucht die Teile allein über den Namen und trägt in ihnen den
  // neuen Grundnamen ein; ein zurückgelassener Teil wandert dann zum falschen
  // Dokument.
  it('das Umbenennen eines neuen Dokuments am alten Ort lässt das Kapitel heil', async () => {
    const b = buch();
    await b.geteilt('A', 'Eins');
    expect(await b.verschiebe('A/Gross.md', 'B')).toMatchObject({ ok: true });
    fs.writeFileSync(b.p('A/Gross.md'), '# Neu\n');
    expect(await b.benenneUm('A/Gross.md', 'A/Neu.md')).toMatchObject({ ok: true });

    expect.soft(namen(b.root, 'A')).toEqual(['Neu.md']);
    expect(await b.verschiebe('B/Gross.md', 'A')).toMatchObject({ ok: true });
    expect.soft(eindruck(await b.lade('A/Gross.md'), 'Eins')).toEqual(GANZ);
  });
});

// 4T-003216, AK4 und AK5: Löschen nimmt die eigenen Folgeteile mit. Das
// Bereichs-Panel geht über `verschiebeInPapierkorb` (src/main/documents/
// papierkorb.js), der Lösch-Schritt eines Workflows über
// `createWorkflowMaintenanceSteps`. Der Papierkorb ist eine Attrappe, die die
// Pfade mitschreibt und entfernt. Rot-Probe: Vor der Behebung blieben die
// Folgeteile liegen, die erste Erwartung je Fall schlug dann fehl.
describe('Geteiltes Dokument löschen', () => {
  const { verschiebeInPapierkorb } = require('../../src/main/documents/papierkorb.js');
  const {
    createWorkflowMaintenanceSteps,
  } = require('../../src/main/workflows/workflow-maintenance-steps.js');

  // Papierkorb-Attrappe; `sperre` nennt einen Dateinamen, der sich nicht
  // verschieben lässt.
  function papierkorb(sperre = null) {
    const weg = [];
    const trashItem = async (pfad) => {
      if (sperre && path.basename(pfad) === sperre) throw new Error('gesperrt');
      weg.push(pfad);
      fs.rmSync(pfad, { force: true });
    };
    return { weg, trashItem };
  }

  function workflowLauf(b, trashItem, rel) {
    const backlinks = { bufferTextFor: () => null, bufferOwnerFor: () => null };
    const schritte = createWorkflowMaintenanceSteps({ backlinks, trashItem });
    const ctx = {
      root: b.root,
      owner: null,
      event: null,
      workflowAbs: path.join(b.root, 'W.md'),
      backlinks,
    };
    return schritte.runMaintenanceStep(ctx, {
      line: 4,
      blockLine: 1,
      keyword: 'delete',
      args: [rel],
    });
  }

  it('AK4: im Bereich gehen Haupt-Datei und alle Teile in den Papierkorb, die Begleitdatei bleibt', async () => {
    const b = buch();
    const vorher = await b.geteilt('A', 'Eins');
    const k = papierkorb();
    const r = await verschiebeInPapierkorb(b.p('A/Gross.md'), { trashItem: k.trashItem });
    expect(r).toEqual({ ok: true, path: b.p('A/Gross.md') });
    expect(namen(b.root, 'A')).toEqual([]);
    expect(k.weg.map((p) => path.basename(p)).sort()).toEqual(Object.keys(vorher.dateien));
    // Wie bei jedem gelöschten Dokument (von der Steuerung entschieden am 2026-12-18).
    expect(fs.existsSync(b.p('A/Gross.mdd'))).toBe(true);
  });

  it('AK4: bleibt ein Teil liegen, nennt das Ergebnis ihn, der Rest ist fort', async () => {
    const b = buch();
    const vorher = await b.geteilt('A', 'Eins');
    const teil = Object.keys(vorher.dateien).find((n) => n !== 'Gross.md');
    const k = papierkorb(teil);
    const warnungen = [];
    const r = await verschiebeInPapierkorb(b.p('A/Gross.md'), {
      trashItem: k.trashItem,
      warnen: (pfad) => warnungen.push(pfad),
    });
    expect(r).toEqual({ ok: true, path: b.p('A/Gross.md'), companionLeft: [b.p(`A/${teil}`)] });
    expect(warnungen).toEqual([b.p(`A/${teil}`)]);
    expect(namen(b.root, 'A')).toEqual([teil]);
  });

  it('AK5: der Lösch-Schritt eines Workflows nimmt alle Teile mit', async () => {
    const b = buch();
    const vorher = await b.geteilt('A', 'Eins');
    const k = papierkorb();
    const r = await workflowLauf(b, k.trashItem, 'A/Gross.md');
    expect(r.ok).toBe(true);
    expect(r.effect.companionLeft).toBeUndefined();
    expect(namen(b.root, 'A')).toEqual([]);
    for (const n of Object.keys(vorher.dateien)) expect(k.weg).toContain(b.p(`A/${n}`));
  });

  it('AK5: bleibt im Workflow ein Teil liegen, nennt das Ergebnis ihn', async () => {
    const b = buch();
    const vorher = await b.geteilt('A', 'Eins');
    const teil = Object.keys(vorher.dateien).find((n) => n !== 'Gross.md');
    const k = papierkorb(teil);
    const warn = console.warn;
    console.warn = () => {};
    try {
      const r = await workflowLauf(b, k.trashItem, 'A/Gross.md');
      expect(r.ok).toBe(true);
      expect(r.effect.companionLeft).toEqual([b.p(`A/${teil}`)]);
    } finally {
      console.warn = warn;
    }
    expect(namen(b.root, 'A')).toEqual([teil]);
  });

  // Zweitblick vom 2026-12-18: Mitgenommen wird nur von der Haupt-Datei aus.
  it('Gegenprobe: das Löschen eines einzelnen Teils lässt Haupt-Datei und übrige Teile stehen', async () => {
    const b = buch();
    const vorher = await b.geteilt('A', 'Eins');
    const teil = Object.keys(vorher.dateien).find((n) => n !== 'Gross.md');
    const k = papierkorb();
    const r = await verschiebeInPapierkorb(b.p(`A/${teil}`), { trashItem: k.trashItem });
    expect(r).toEqual({ ok: true, path: b.p(`A/${teil}`) });
    expect(k.weg).toEqual([b.p(`A/${teil}`)]);
    expect(namen(b.root, 'A')).toEqual(Object.keys(vorher.dateien).filter((n) => n !== teil));
  });

  it('Gegenprobe: der Workflow löscht eine gleichnamige Datei anderer Endung allein', async () => {
    const b = buch();
    const vorher = await b.geteilt('A', 'Eins');
    // Eine Kopie der Haupt-Datei als Text-Datei, Zuordnungs-Zeile inklusive.
    fs.copyFileSync(b.p('A/Gross.md'), b.p('A/Gross.txt'));
    const mddVorher = fs.readFileSync(b.p('A/Gross.mdd'), 'utf8');
    const k = papierkorb();
    const r = await workflowLauf(b, k.trashItem, 'A/Gross.txt');
    expect(r.ok).toBe(true);
    // Allein die Text-Datei geht in den Papierkorb. Die Begleitdatei
    // `Gross.mdd` gehört dem Dokument und bleibt Byte für Byte (4T-003230;
    // vorher nahm der Lösch-Schritt sie mit, Nebenbefund aus 4T-003216).
    expect(k.weg).toEqual([b.p('A/Gross.txt')]);
    expect(fs.readFileSync(b.p('A/Gross.mdd'), 'utf8') === mddVorher).toBe(true);
    expect(inhalte(b.root, 'A')).toEqual(vorher.dateien);
  });
});
