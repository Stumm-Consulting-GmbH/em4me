// 4T-003272 (Fehler-Zug 3, 3E-000496): Ein Unterseiten-Verweis `[[/Unter]]` in
// einem hinteren Teil eines geteilten Dokuments meint die Unterseite des
// Dokuments, nicht eine der Teil-Datei. Geprüft wird an der echten Kette des
// Hauptprozesses (Vorschau, Kaskade, Nachzug) in einem Temp-Ordner, dazu die
// wahlfreie Angabe `kopfPfad` am Rewrite-Kern.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { createRenameCascade } = require('../../src/main/documents/rename-cascade.js');
const { computeLinkRewrites } = require('../../src/shared/link-rewrite.js');
const { writePartLine } = require('../../src/shared/document-parts.js');
const { CANVAS_FENCE_INFO } = require('../../src/shared/markdown/link-scan.js');
const subpages = require('../../src/shared/subpages.js');

const SEP = '∕';
const TEIL2 = '•part-00002';

let root;
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-folgeteil-')));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const p = (name) => path.join(root, name);
const schreibe = (name, text) => fs.writeFileSync(p(name), text);
const lies = (name) => fs.readFileSync(p(name), 'utf8');
// Text eines Teils samt Zuordnungs-Zeile, wie die Anwendung ihn anlegt.
const teil = (index, base, text) => writePartLine(text, { index, base }).text;

function kette() {
  const isMarkdownPath = (x) => /\.(md|markdown|mdown|mkd)$/i.test(x);
  const beobachtung = createFileWatching({ windows: () => new Map() });
  const lu = createLinkUpdate({
    areaOfWindow: () => ({ rootPath: root }),
    isMarkdownPath,
    resolveHistoryFor: async () => ({ effective: false }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
    moveWatchEntry: beobachtung.moveWatchEntry,
    mddKeyOf: (x) => x.toLowerCase(),
    mddOpenPackets: new Map(),
    mddSuspendedPaths: new Set(),
    getStore: () => null,
    applyMenuToAllWindows: () => {},
    broadcast: () => {},
    books: { followChapterFileMove: async () => ({ ok: true, changed: false }) },
    followAreaStartPage: async () => {},
  });
  const cascade = createRenameCascade({
    subpages,
    isMarkdownPath,
    renameSingleFile: lu.renameSingleFile,
    sendBookStateForDirs: async () => {},
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: lu.applyLinkUpdatesForRename,
    broadcast: () => {},
  });
  return { lu, cascade };
}

// Vorschau und danach Ausführung derselben Umbenennung. Beide melden je Datei
// die Zahl der Verweise; nach der Umbenennung trägt die Datei ihren neuen Namen.
async function benenneUm(von, nach) {
  const { lu, cascade } = kette();
  const paare = await cascade.cascadePairs(p(von), p(nach));
  const zaehle = (liste) => Object.fromEntries(liste.map((e) => [path.basename(e.path), e.count]));
  const vorschau = zaehle(await lu.computeLinkUpdatePreview({}, paare, p(von)));
  const res = await cascade.runCascade({}, paare, { anchorNew: p(nach) });
  expect(res.ok).toBe(true);
  expect(res.linkUpdate.failed).toEqual([]);
  return { vorschau, angepasst: zaehle(res.linkUpdate.updated) };
}

// Geteiltes Dokument «Gross» mit einer Unterseite; der Verweis steht in beiden
// Teilen.
function geteiltesDokument(zeile = 'siehe [[/Unter]] hier\n') {
  schreibe('Gross.md', teil(1, 'Gross', `Kopf ${zeile}`));
  schreibe(`Gross${TEIL2}.md`, teil(2, 'Gross', `Ende ${zeile}`));
  schreibe(`Gross${SEP}Unter.md`, 'Unterseite\n');
}

describe('Unterseite umbenannt, Dokument unverändert', () => {
  it('der Verweis im hinteren Teil zieht nach wie der in der Kopf-Datei', async () => {
    geteiltesDokument();
    const { vorschau, angepasst } = await benenneUm(`Gross${SEP}Unter.md`, `Gross${SEP}Neu.md`);
    expect(lies('Gross.md')).toContain('Kopf siehe [[Gross/Neu]] hier');
    expect(lies(`Gross${TEIL2}.md`)).toBe(teil(2, 'Gross', 'Ende siehe [[Gross/Neu]] hier\n'));
    expect(angepasst).toEqual({ 'Gross.md': 1, [`Gross${TEIL2}.md`]: 1 });
    expect(vorschau).toEqual(angepasst);
  });

  it('Anker, Anzeige-Text, Endung und Karten-Angabe bleiben erhalten', async () => {
    geteiltesDokument(
      [
        '[[/Unter#Kapitel|Text]] [[/Unter.md]]',
        '',
        `\`\`\`${CANVAS_FENCE_INFO}`,
        '!karte k1 x=40 y=-140 b=220 h=120 doc="/Unter"',
        '```',
        '',
      ].join('\n'),
    );
    await benenneUm(`Gross${SEP}Unter.md`, `Gross${SEP}Neu.md`);
    const kopf = lies('Gross.md');
    const hinten = lies(`Gross${TEIL2}.md`);
    expect(hinten).toContain('[[Gross/Neu#Kapitel|Text]] [[Gross/Neu.md]]');
    expect(hinten).toContain('doc="Gross/Neu"');
    // Der hintere Teil bekommt dieselben Ersetzungen wie die Kopf-Datei.
    expect(hinten.split('Ende ')[1]).toBe(kopf.split('Kopf ')[1]);
  });

  it('Windows-Zeilenenden und Byte-Order-Mark des hinteren Teils bleiben erhalten', async () => {
    geteiltesDokument();
    const mitCrlf = (text) => '\uFEFF' + text.replace(/\n/g, '\r\n');
    schreibe(`Gross${TEIL2}.md`, mitCrlf(teil(2, 'Gross', '[[/Unter]]\nText\n')));
    await benenneUm(`Gross${SEP}Unter.md`, `Gross${SEP}Neu.md`);
    expect(lies(`Gross${TEIL2}.md`)).toBe(mitCrlf(teil(2, 'Gross', '[[Gross/Neu]]\nText\n')));
  });

  it('auch eine geteilte Unterseite ist der Bezug ihres hinteren Teils', async () => {
    schreibe('A.md', 'a\n');
    schreibe(`A${SEP}B.md`, teil(1, `A${SEP}B`, 'Anfang\n'));
    schreibe(`A${SEP}B${TEIL2}.md`, teil(2, `A${SEP}B`, '[[/C]] und [[..]]\n'));
    schreibe(`A${SEP}B${SEP}C.md`, 'c\n');
    await benenneUm(`A${SEP}B${SEP}C.md`, `A${SEP}B${SEP}D.md`);
    expect(lies(`A${SEP}B${TEIL2}.md`)).toContain('[[A/B/D]] und [[..]]');
  });
});

describe('Dokument samt Teilen und Unterseite umbenannt', () => {
  it('der relative Verweis bleibt in jedem Teil stehen, die Vorschau zählt ihn nicht', async () => {
    geteiltesDokument();
    const { vorschau, angepasst } = await benenneUm('Gross.md', 'Werk.md');
    expect(lies('Werk.md')).toBe(teil(1, 'Werk', 'Kopf siehe [[/Unter]] hier\n'));
    expect(lies(`Werk${TEIL2}.md`)).toBe(teil(2, 'Werk', 'Ende siehe [[/Unter]] hier\n'));
    expect(fs.existsSync(p(`Werk${SEP}Unter.md`))).toBe(true);
    expect(angepasst).toEqual({});
    expect(vorschau).toEqual({});
  });

  it('auch ohne die Teile in den Paaren zählt die Vorschau ihn nicht (Weg des Dialogs)', async () => {
    geteiltesDokument();
    const paare = [
      { from: p('Gross.md'), to: p('Werk.md') },
      { from: p(`Gross${SEP}Unter.md`), to: p(`Werk${SEP}Unter.md`) },
    ];
    expect(await kette().lu.computeLinkUpdatePreview({}, paare, p('Gross.md'))).toEqual([]);
  });
});

describe('Datei, die nur so heißt wie ein hinterer Teil (4T-003273)', () => {
  // Jeder Fall hält das Verhalten vor 4T-003272 fest: Der Bezug ist der eigene
  // Name der Datei.
  const FAELLE = [
    ['ohne Kopf-Datei', () => schreibe(`Notiz${TEIL2}.md`, teil(2, 'Notiz', '[[/X]]\n'))],
    [
      'ohne Zuordnungs-Zeile neben einem gleichnamigen Dokument',
      () => {
        schreibe('Notiz.md', 'Notiz\n');
        schreibe(`Notiz${TEIL2}.md`, '[[/X]]\n');
      },
    ],
    [
      'mit einer Zuordnungs-Zeile für eine andere Position',
      () => {
        schreibe('Notiz.md', teil(1, 'Notiz', 'Notiz\n'));
        schreibe(`Notiz${TEIL2}.md`, teil(3, 'Notiz', '[[/X]]\n'));
      },
    ],
  ];

  it.each(FAELLE)('%s: die Unterseite des gekürzten Namens zieht nicht nach', async (_n, lege) => {
    lege();
    schreibe(`Notiz${SEP}X.md`, 'x\n');
    const { vorschau, angepasst } = await benenneUm(`Notiz${SEP}X.md`, `Notiz${SEP}Y.md`);
    expect(lies(`Notiz${TEIL2}.md`)).toContain('[[/X]]');
    expect([vorschau, angepasst]).toEqual([{}, {}]);
  });

  it.each(FAELLE)('%s: die Unterseite ihres eigenen Namens zieht nach', async (_n, lege) => {
    lege();
    schreibe(`Notiz${TEIL2}${SEP}X.md`, 'x\n');
    const { vorschau, angepasst } = await benenneUm(
      `Notiz${TEIL2}${SEP}X.md`,
      `Notiz${TEIL2}${SEP}Y.md`,
    );
    expect(lies(`Notiz${TEIL2}.md`)).toContain(`[[Notiz${TEIL2}/Y]]`);
    expect(angepasst).toEqual({ [`Notiz${TEIL2}.md`]: 1 });
    expect(vorschau).toEqual(angepasst);
  });
});

describe('Rewrite-Kern: wahlfreie Angabe kopfPfad', () => {
  const renames = [
    {
      oldBase: `Gross${SEP}Unter`,
      newBase: `Gross${SEP}Neu`,
      oldAbs: `C:\\b\\Gross${SEP}Unter.md`,
      newAbs: `C:\\b\\Gross${SEP}Neu.md`,
    },
  ];
  const contextPath = `C:\\b\\Gross${TEIL2}.md`;

  it('ohne die Angabe bleibt der eigene Dateiname der Bezug', () => {
    expect(computeLinkRewrites('[[/Unter]]', { renames, contextPath }).changed).toBe(false);
  });

  it('mit der Angabe ist die Kopf-Datei der Bezug', () => {
    const res = computeLinkRewrites('[[/Unter]]', {
      renames,
      contextPath,
      kopfPfad: 'C:\\b\\Gross.md',
    });
    expect(res.newContent).toBe('[[Gross/Neu]]');
    expect(res.hits).toHaveLength(1);
  });
});
