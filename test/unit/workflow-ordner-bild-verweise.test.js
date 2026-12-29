// Verweise auf Bilder in einem Ordner, den ein Workflow-Schritt als Ganzes
// verschiebt oder umbenennt (4T-003232). Echte Umbenenn-Strecke wie in
// workflow-file-steps.test.js, echter Bereichs-Index für die Frage, welche Datei
// die Anzeige danach findet.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { baueIndizesAb } from './index-abbau-helfer.js';

const require = createRequire(import.meta.url);
const { createWorkflowFileSteps } = require('../../src/main/workflows/workflow-file-steps.js');
const { createRenameCascade } = require('../../src/main/documents/rename-cascade.js');
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { loeseZielDreistufig } = require('../../src/main/index/ziel-aufloesung.js');
const backlinks = require('../../src/main/backlinks.js');
const subpages = require('../../src/shared/subpages.js');

const isMarkdownPath = (p) => /\.(md|markdown|mdown|mkd)$/i.test(p);
const tmpDirs = [];
const wurzeln = new Set();

afterEach(async () => {
  // Alle Halter-Kennungen freigeben und das Schreiben des Abbaus abwarten,
  // bevor der Wegwerf-Ordner weg ist (index-abbau-helfer.js).
  await baueIndizesAb(wurzeln);
  wurzeln.clear();
  for (const dir of tmpDirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
});

function welt(optionen = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-wf-ordnerbild-'));
  tmpDirs.push(root);
  const meldungen = [];
  const broadcast = (kanal, daten) => meldungen.push({ kanal, daten });
  const { moveWatchEntry } = createFileWatching({ windows: () => new Map() });
  const lu = createLinkUpdate({
    areaOfWindow: () => ({ rootPath: root }),
    isMarkdownPath,
    resolveHistoryFor: async () => ({ effective: false }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
    moveWatchEntry,
    mddKeyOf: (p) => p.toLowerCase(),
    mddOpenPackets: new Map(),
    mddSuspendedPaths: new Set(),
    getStore: () => null,
    applyMenuToAllWindows: () => {},
    broadcast,
    books: { followChapterFileMove: async () => ({ ok: true, changed: false }) },
    followAreaStartPage: async () => {},
  });
  const deps = {
    subpages,
    isMarkdownPath,
    renameSingleFile: optionen.huelle ? optionen.huelle(lu.renameSingleFile) : lu.renameSingleFile,
    sendBookStateForDirs: async () => {},
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: lu.applyLinkUpdatesForRename,
    broadcast,
  };
  const schritte = createWorkflowFileSteps({ ...deps, cascade: createRenameCascade(deps) });
  const ctx = { root, owner: {}, event: {}, backlinks: { bufferTextFor: () => null } };
  const abs = (rel) => path.join(root, ...rel.split('/'));
  const schreibe = (rel, inhalt) => {
    fs.mkdirSync(path.dirname(abs(rel)), { recursive: true });
    fs.writeFileSync(abs(rel), inhalt, 'utf8');
  };
  const lies = (rel) => fs.readFileSync(abs(rel), 'utf8');
  const lauf = (keyword, args) =>
    schritte.runFileStep(ctx, { line: 5, keyword, args, source: null, position: null });
  // Welche Datei findet die Anzeige für eine Bild-Angabe, wie `embed:readImage`?
  const gezeigt = async (dok, ziel) => {
    wurzeln.add(backlinks.rootForActiveFile(abs(dok), root));
    let r = backlinks.backlinksFor(abs(dok), 'test', root);
    for (let i = 0; i < 500 && r.status === 'indexing'; i++) {
      await new Promise((f) => setTimeout(f, 10));
      r = backlinks.backlinksFor(abs(dok), 'test', root);
    }
    const res = await loeseZielDreistufig({
      basePath: abs(dok),
      ziel,
      areaRoot: root,
      kind: 'image',
      subpages,
      resolveWikiTargetInIndex: (...a) => backlinks.zielImIndex(...a),
      mehrdeutigMelden: true,
    });
    return res.ok ? path.relative(root, res.abs).split(path.sep).join('/') : res.error;
  };
  return { root, schreibe, lies, lauf, meldungen, gezeigt, abs };
}

describe('Ordner mit Dokument und Bild verschieben', () => {
  function aufbau(notiz) {
    const w = welt();
    w.schreibe('Projekt/Seite.md', '# Seite\n\n![](bild.png)\n');
    w.schreibe('Projekt/bild.png', 'PNG');
    w.schreibe('Notiz.md', notiz);
    return w;
  }

  it('Gegenprobe: der Verweis auf das Dokument im Ordner zieht nach', async () => {
    const w = aufbau('[Seite](Projekt/Seite.md)\n');
    expect((await w.lauf('move', ['Projekt', 'Archiv'])).ok).toBe(true);
    expect(w.lies('Notiz.md')).toBe('[Seite](Archiv/Projekt/Seite.md)\n');
  });

  it('Gegenprobe: das Bild im Dokument, das mitwandert, bleibt gültig', async () => {
    const w = aufbau('x\n');
    await w.lauf('move', ['Projekt', 'Archiv']);
    expect(w.lies('Archiv/Projekt/Seite.md')).toBe('# Seite\n\n![](bild.png)\n');
    expect(await w.gezeigt('Archiv/Projekt/Seite.md', 'bild.png')).toBe('Archiv/Projekt/bild.png');
  });

  it('Gegenprobe: die einzelne Bild-Datei zieht ihren Verweis nach', async () => {
    const w = aufbau('![](Projekt/bild.png)\n');
    expect((await w.lauf('move', ['Projekt/bild.png', 'Archiv'])).ok).toBe(true);
    expect(w.lies('Notiz.md')).toBe('![](Archiv/bild.png)\n');
  });

  it('move: Markdown-Einbettung von außen zieht nach', async () => {
    const w = aufbau('![](Projekt/bild.png)\n');
    await w.lauf('move', ['Projekt', 'Archiv']);
    expect(w.lies('Notiz.md')).toBe('![](Archiv/Projekt/bild.png)\n');
  });

  it('rename: Markdown-Einbettung von außen zieht nach', async () => {
    const w = aufbau('![](Projekt/bild.png)\n');
    await w.lauf('rename', ['Projekt', 'Vorhaben']);
    expect(w.lies('Notiz.md')).toBe('![](Vorhaben/bild.png)\n');
  });

  it('move: Wiki-Einbettung mit bloßem Namen bleibt gültig (über den Namen)', async () => {
    const w = aufbau('![[bild.png]]\n');
    await w.lauf('move', ['Projekt', 'Archiv']);
    expect(w.lies('Notiz.md')).toBe('![[bild.png]]\n');
    expect(await w.gezeigt('Notiz.md', 'bild.png')).toBe('Archiv/Projekt/bild.png');
  });

  it('ein Ordner nur mit Bildern: der Schritt meldet einen Nachzug', async () => {
    const w = welt();
    w.schreibe('bilder/bild.png', 'PNG');
    w.schreibe('Notiz.md', '![](bilder/bild.png)\n');
    const res = await w.lauf('rename', ['bilder', 'fotos']);
    expect(res.ok).toBe(true);
    expect(res.effect.linkUpdate).toEqual({
      updated: [{ path: w.abs('Notiz.md'), count: 1 }],
      failed: [],
    });
    expect(w.lies('Notiz.md')).toBe('![](fotos/bild.png)\n');
  });

  it('Bilder in Unterordnern ziehen mit, ein gleichnamiges Bild daneben bleibt', async () => {
    const w = welt();
    w.schreibe('bilder/tief/plan.png', 'A');
    w.schreibe('alt/bilder/tief/plan.png', 'B');
    w.schreibe('Notiz.md', '![](bilder/tief/plan.png) ![](alt/bilder/tief/plan.png)\n');
    await w.lauf('rename', ['bilder', 'fotos']);
    expect(w.lies('Notiz.md')).toBe('![](fotos/tief/plan.png) ![](alt/bilder/tief/plan.png)\n');
  });

  it('die Rundmeldung nennt Dokument und Bild samt der Auskunft über gleichnamige', async () => {
    const w = aufbau('![](Projekt/bild.png)\n');
    w.schreibe('alt/bild.png', 'ANDERES');
    const res = await w.lauf('rename', ['Projekt', 'Vorhaben']);
    const meldung = w.meldungen.filter((m) => m.kanal === 'linkUpdate:applied');
    expect(meldung).toHaveLength(1);
    expect(meldung[0].daten.renames.map((r) => path.basename(r.oldAbs)).sort()).toEqual([
      'Seite.md',
      'bild.png',
    ]);
    expect(meldung[0].daten.bereichsWurzel).toBe(w.root);
    expect(meldung[0].daten.gleichnamige).toContain(w.abs('alt/bild.png'));
    expect(res.effect.linkUpdate).not.toHaveProperty('auskunft');
  });

  it('ein Bild mit dem Namen eines Dokuments ändert den Verweis auf das Dokument nicht', async () => {
    const w = welt();
    w.schreibe('P/Plan.md', 'x');
    w.schreibe('P/plan.png', 'PNG');
    w.schreibe('Notiz.md', '[[Plan]] ![](P/plan.png)\n');
    await w.lauf('rename', ['P', 'Q']);
    expect(w.lies('Notiz.md')).toBe('[[Plan]] ![](Q/plan.png)\n');
  });
});

describe('Wiki-Einbettung mit Ordner-Anteil', () => {
  const zielIn = (text) => /!\[\[(.+?)\]\]/.exec(text)[1];

  it.each([
    ['rename', ['Projekt', 'Vorhaben'], 'Vorhaben/bild.png'],
    ['move', ['Projekt', 'Archiv'], 'Archiv/Projekt/bild.png'],
  ])('%s: das Bild ist danach zu finden', async (schritt, args, erwartet) => {
    const w = welt();
    w.schreibe('Projekt/Seite.md', '# Seite\n');
    w.schreibe('Projekt/bild.png', 'PNG');
    w.schreibe('Notiz.md', '![[Projekt/bild.png]]\n');
    await w.lauf(schritt, args);
    expect(await w.gezeigt('Notiz.md', zielIn(w.lies('Notiz.md')))).toBe(erwartet);
  });

  it('nach rename zeigt der Verweis nicht still ein gleichnamiges Bild anderswo', async () => {
    const w = welt();
    w.schreibe('bilder/plan.png', 'RICHTIG');
    w.schreibe('alt/bilder/plan.png', 'FALSCH');
    w.schreibe('Notiz.md', '![[bilder/plan.png]] ![[alt/bilder/plan.png]]\n');
    await w.lauf('rename', ['bilder', 'fotos']);
    expect(w.lies('Notiz.md')).toBe('![[fotos/plan.png]] ![[alt/bilder/plan.png]]\n');
    expect(await w.gezeigt('Notiz.md', zielIn(w.lies('Notiz.md')))).toBe('fotos/plan.png');
  });
});

describe('Titelbild und Karten-Bild', () => {
  it('die Angabe `cover:` im Kopf-Block zieht nach', async () => {
    const w = welt();
    w.schreibe('bilder/plan.png', 'PNG');
    w.schreibe('Notiz.md', '---\ncover: "[[bilder/plan.png]]"\n---\n\nText\n');
    await w.lauf('rename', ['bilder', 'fotos']);
    expect(w.lies('Notiz.md')).toBe('---\ncover: "[[fotos/plan.png]]"\n---\n\nText\n');
  });

  it('die Angabe `bild=` einer Karte zieht nach', async () => {
    const karte = (ziel) =>
      `\`\`\`perspective-canvas\n!karte k1 x=0 y=0 b=200 h=100 bild="${ziel}"\n\`\`\`\n`;
    const w = welt();
    w.schreibe('bilder/plan.png', 'PNG');
    w.schreibe('Notiz.md', karte('bilder/plan.png'));
    await w.lauf('rename', ['bilder', 'fotos']);
    expect(w.lies('Notiz.md').replaceAll('"', '')).toBe(
      karte('fotos/plan.png').replaceAll('"', ''),
    );
  });
});

describe('Verweis auf ein Dokument außerhalb des Ordners', () => {
  it('bleibt samt Schreibweise stehen, wenn im Ordner ein gleichnamiges Bild liegt', async () => {
    const w = welt();
    w.schreibe('Plan.md', 'x');
    w.schreibe('P/plan.png', 'PNG');
    w.schreibe('Notiz.md', '[[Plan]] ![](P/plan.png)\n');
    await w.lauf('rename', ['P', 'Q']);
    expect(w.lies('Notiz.md')).toBe('[[Plan]] ![](Q/plan.png)\n');
  });
});

describe('Die Bewegung bricht nach einem Teil der Dateien ab', () => {
  const haltBei = (name) => ({
    huelle: (echt) => async (von, nach) =>
      path.basename(von) === name ? { ok: false, error: 'EBUSY' } : echt(von, nach),
  });

  it('Verweise auf bewegte Dateien ziehen nach, die übrigen bleiben', async () => {
    const w = welt(haltBei('z.png'));
    w.schreibe('P/A.md', '![](a.png)\n');
    w.schreibe('P/a.png', 'A');
    w.schreibe('P/z.png', 'Z');
    w.schreibe('Notiz.md', '[A](P/A.md) ![](P/a.png) ![[P/a.png]] ![](P/z.png)\n');
    const res = await w.lauf('move', ['P', 'Archiv']);
    expect(res).toMatchObject({ ok: false, code: 'partial', detail: { renamedCount: 2 } });
    expect(fs.existsSync(w.abs('Archiv/P/a.png'))).toBe(true);
    expect(fs.existsSync(w.abs('P/z.png'))).toBe(true);
    expect(w.lies('Notiz.md')).toBe(
      '[A](Archiv/P/A.md) ![](Archiv/P/a.png) ![[Archiv/P/a.png]] ![](P/z.png)\n',
    );
    const meldung = w.meldungen.filter((m) => m.kanal === 'linkUpdate:applied');
    expect(meldung).toHaveLength(1);
    expect(meldung[0].daten.renames).toHaveLength(2);
  });

  it('gescheiterte Rücknahme einer Begleit-Datei: die Datei liegt am neuen Ort, ihr Verweis zieht nach', async () => {
    const w = welt({
      huelle: (echt) => async (von, nach) => {
        const res = await echt(von, nach);
        return path.basename(von) === 'A.md'
          ? { ok: false, code: 'companion-rollback', error: 'EPERM' }
          : res;
      },
    });
    w.schreibe('P/A.md', 'a');
    w.schreibe('P/B.md', 'b');
    w.schreibe('Notiz.md', '[A](P/A.md) [B](P/B.md)\n');
    const res = await w.lauf('move', ['P', 'Archiv']);
    expect(res).toMatchObject({ ok: false, code: 'companion-rollback' });
    expect(fs.existsSync(w.abs('Archiv/P/A.md'))).toBe(true);
    expect(fs.existsSync(w.abs('P/B.md'))).toBe(true);
    expect(w.lies('Notiz.md')).toBe('[A](Archiv/P/A.md) [B](P/B.md)\n');
  });

  it('scheitert schon die erste Datei, läuft kein Nachzug', async () => {
    const w = welt(haltBei('A.md'));
    w.schreibe('P/A.md', 'a');
    w.schreibe('Notiz.md', '[A](P/A.md)\n');
    const res = await w.lauf('move', ['P', 'Archiv']);
    expect(res).toMatchObject({ ok: false, code: 'partial', detail: { renamedCount: 0 } });
    expect(w.lies('Notiz.md')).toBe('[A](P/A.md)\n');
    expect(w.meldungen.filter((m) => m.kanal === 'linkUpdate:applied')).toEqual([]);
  });
});
