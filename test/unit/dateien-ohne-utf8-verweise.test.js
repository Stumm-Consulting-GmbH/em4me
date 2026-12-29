// 4T-003456 (Bündel 3E-000500, Story 4S-001314, AK3): Eine Datei wird
// umbenannt, und eine NICHT geöffnete Datei in Windows-1252 verweist auf sie.
//
// Der Nachzug der Verweise las jede Datei des Bereichs als UTF-8 und schrieb sie
// umgeschrieben zurück. In einer Datei mit einer anderen Kodierung wurde dabei
// jeder Umlaut zum Ersatzzeichen, ohne dass der Anwender die Datei je geöffnet
// hatte; der Vergleich vor dem Schreiben sah keinen Unterschied, weil beide
// Seiten auf dieselbe Weise gelesen waren. Geprüft werden die Bytes der Datei
// vorher und nachher, der Eintrag im Ergebnis des Nachzugs und dass die übrigen
// Dateien weiter angepasst werden.
//
// Echt sind Dateien, Suchlauf, Kaskade und Schreib-Baustein.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRenameCascade } = require('../../src/main/documents/rename-cascade.js');
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { rewritePartBase } = require('../../src/main/documents/document-parts-io.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const subpages = require('../../src/shared/subpages.js');

const isMarkdownPath = (p) => /\.(md|markdown|mdown|mkd)$/i.test(p);

// Windows-1252 für die hier gebrauchten Zeichen gleicht ISO 8859-1.
const cp1252 = (text) => Buffer.from(text, 'latin1');

const wurzeln = [];
afterEach(() => {
  reihe._ruecksetzenFuerPruefungen();
  for (const w of wurzeln.splice(0)) {
    fs.rmSync(w, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function welt(dateien, { nachBewegung = () => {} } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ohne-utf8-')));
  wurzeln.push(root);
  const abs = (rel) => path.join(root, ...rel.split('/'));
  for (const [rel, inhalt] of Object.entries(dateien)) {
    fs.mkdirSync(path.dirname(abs(rel)), { recursive: true });
    fs.writeFileSync(abs(rel), inhalt);
  }
  const historie = [];
  const { moveWatchEntry } = createFileWatching({ windows: () => new Map() });
  const lu = createLinkUpdate({
    areaOfWindow: () => ({ rootPath: root }),
    isMarkdownPath,
    resolveHistoryFor: async () => ({ effective: true }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async (_owner, pfad) => {
      historie.push(pfad);
      return { ok: true };
    },
    moveWatchEntry,
    mddKeyOf: (p) => p.toLowerCase(),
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
    async renameSingleFile(...args) {
      const res = await lu.renameSingleFile(...args);
      nachBewegung(root);
      return res;
    },
    sendBookStateForDirs: async () => {},
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: lu.applyLinkUpdatesForRename,
    oeffnenAuskunft: lu.oeffnenAuskunft,
    broadcast: () => {},
  });
  return {
    abs,
    historie,
    bytes: (rel) => fs.readFileSync(abs(rel)),
    // Dieselbe Folge wie im Kanal `file:rename`.
    async umbenennen(alt, neu, opts = {}) {
      const paare = await kaskade.cascadePairs(abs(alt), abs(neu));
      return kaskade.runCascade({}, paare, { updateLinks: true, anchorNew: abs(neu), ...opts });
    },
    vorschau: (alt, neu) =>
      lu.computeLinkUpdatePreview({}, [{ from: abs(alt), to: abs(neu) }], abs(alt)),
  };
}

describe('Umbenennen eines Verweis-Ziels lässt Dateien ohne UTF-8 unverändert (4T-003456)', () => {
  it('eine nicht geöffnete Datei in Windows-1252 behält ihre Bytes, der Bericht nennt sie', async () => {
    const alt = cp1252('Grüße aus Österreich, straßenweise: siehe [[Ziel]]\r\n');
    // Anker: Die Bytes sind wirklich Windows-1252 und kein UTF-8.
    expect(alt.includes(0xfc)).toBe(true);
    expect(alt.includes(0xc3)).toBe(false);
    const w = welt({
      'Ziel.md': '# Ziel\n',
      'Alt.md': alt,
      'Neu.md': 'Grüße: [[Ziel]]\n',
    });

    const res = await w.umbenennen('Ziel.md', 'Anderes.md');

    expect(res.ok).toBe(true);
    expect(w.bytes('Alt.md').equals(alt)).toBe(true);
    expect(w.bytes('Neu.md').toString('utf8')).toBe('Grüße: [[Anderes]]\n');
    expect(res.linkUpdate.updated.map((u) => path.basename(u.path))).toEqual(['Neu.md']);
    expect(res.linkUpdate.failed).toEqual([
      { path: w.abs('Alt.md'), error: 'keinUtf8', code: 'keinUtf8' },
    ]);
    // Eine nicht geschriebene Datei bekommt keinen Eintrag in der Historie.
    expect(w.historie).toEqual([w.abs('Neu.md')]);
  });

  it('eine Datei ohne Verweis auf das Ziel wird weder geändert noch genannt', async () => {
    const alt = cp1252('Grüße ohne Verweis\n');
    const w = welt({ 'Ziel.md': '# Ziel\n', 'Alt.md': alt });
    const res = await w.umbenennen('Ziel.md', 'Anderes.md');
    expect(w.bytes('Alt.md').equals(alt)).toBe(true);
    expect(res.linkUpdate.failed).toEqual([]);
  });

  it('gültiges UTF-8 mit Marke, Wagenrücklauf und Ersatzzeichen im Text wird weiter angepasst', async () => {
    const text = '\uFEFFErsatzzeichen \uFFFD, Umlaut ä: [[Ziel]]\r\n';
    const w = welt({ 'Ziel.md': '# Ziel\n', 'Marke.md': Buffer.from(text, 'utf8') });
    const res = await w.umbenennen('Ziel.md', 'Anderes.md');
    expect(res.linkUpdate.failed).toEqual([]);
    expect(w.bytes('Marke.md').equals(Buffer.from(text.replace('Ziel', 'Anderes'), 'utf8'))).toBe(
      true,
    );
  });

  it('ein geteiltes Dokument mit einem Teil ohne UTF-8 wird nicht umbenannt, die Meldung nennt den Teil', async () => {
    const { writePartLine } = require('../../src/shared/document-parts.js');
    const kopf = writePartLine('# Alt\n', { index: 1, base: 'Alt' }).text;
    const zeile = writePartLine('Gruesse\n', { index: 2, base: 'Alt' }).text;
    const teil = Buffer.concat([Buffer.from(zeile, 'utf8'), cp1252('Grüße\n')]);
    const w = welt({ 'Alt.md': kopf, 'Alt•part-00002.md': teil, 'Notiz.md': '[[Alt]]\n' });
    for (const updateLinks of [true, false]) {
      expect(await w.umbenennen('Alt.md', 'Neu.md', { updateLinks })).toEqual({
        ok: false,
        error: 'partNotUtf8',
        code: 'partNotUtf8',
        ausgelassen: [{ pfad: w.abs('Alt•part-00002.md'), grund: 'keinUtf8' }],
      });
    }
    // Nichts hat sich bewegt, nichts ist geändert.
    expect(fs.readdirSync(path.dirname(w.abs('Alt.md'))).sort()).toEqual(
      ['Alt.md', 'Alt•part-00002.md', 'Notiz.md'].sort(),
    );
    expect(w.bytes('Alt•part-00002.md').equals(teil)).toBe(true);
    expect(w.bytes('Alt.md').toString()).toBe(kopf);
    // Das Verschieben in einen anderen Ordner lässt den Namen stehen und geht.
    const res = await w.umbenennen('Alt.md', 'Ordner/Alt.md', { ensureDirs: true });
    expect(res.ok).toBe(true);
    expect(w.bytes('Ordner/Alt•part-00002.md').equals(teil)).toBe(true);
    expect(w.bytes('Ordner/Alt.md').toString()).toBe(kopf);
  });

  it('trägt die Zuordnungs-Zeile den neuen Namen schon, geht das Umbenennen', async () => {
    const { writePartLine } = require('../../src/shared/document-parts.js');
    const zeile = writePartLine('Gruesse\n', { index: 1, base: 'Neu' }).text;
    const kopf = Buffer.concat([Buffer.from(zeile, 'utf8'), cp1252('Grüße\n')]);
    const w = welt({ 'Alt.md': kopf });
    expect((await w.umbenennen('Alt.md', 'Neu.md')).ok).toBe(true);
    expect(w.bytes('Neu.md').equals(kopf)).toBe(true);
  });

  // Ein anderes Programm speichert den Teil in Windows-1252, nachdem die Prüfung
  // vor der Bewegung ihn noch lesen konnte. Ohne und mit Verweis im Teil: Der
  // Bericht nennt ihn in beiden Fällen genau einmal.
  it.each(['Grüße\n', 'Grüße [[Alt]]\n'])(
    'ein Teil, der erst während des Umbenennens die Kodierung wechselt, wird einmal genannt',
    async (text) => {
      const { writePartLine } = require('../../src/shared/document-parts.js');
      const kopf = writePartLine('# Alt\n', { index: 1, base: 'Alt' }).text;
      const teil = writePartLine('Gruesse\n', { index: 2, base: 'Alt' }).text;
      const fremd = Buffer.concat([Buffer.from(teil, 'utf8'), cp1252(text)]);
      const w = welt(
        { 'Alt.md': kopf, 'Alt•part-00002.md': teil },
        {
          nachBewegung(root) {
            const neu = path.join(root, 'Neu•part-00002.md');
            if (fs.existsSync(neu)) fs.writeFileSync(neu, fremd);
          },
        },
      );
      const res = await w.umbenennen('Alt.md', 'Neu.md');
      expect(res.ok).toBe(true);
      expect(res.linkUpdate.failed).toEqual([
        { path: w.abs('Neu•part-00002.md'), error: 'keinUtf8', code: 'keinUtf8' },
      ]);
      expect(w.bytes('Neu•part-00002.md').equals(fremd)).toBe(true);
    },
  );

  it('die Vorschau kennzeichnet eine Datei, die stehen bleibt', async () => {
    const w = welt({
      'Ziel.md': '# Ziel\n',
      'Alt.md': cp1252('ü [[Ziel]]\n'),
      'Neu.md': '[[Ziel]]\n',
    });
    expect(await w.vorschau('Ziel.md', 'Anderes.md')).toEqual([
      { path: w.abs('Alt.md'), count: 1, keinUtf8: true },
      { path: w.abs('Neu.md'), count: 1 },
    ]);
  });

  it('die Zuordnungs-Zeile eines Teils ohne UTF-8 wird nicht umgeschrieben, die Datei ist genannt', async () => {
    const { writePartLine } = require('../../src/shared/document-parts.js');
    const mitZeile = writePartLine('Gruesse\n', { index: 2, base: 'Alt' });
    expect(mitZeile.ok).toBe(true);
    const bytes = Buffer.concat([Buffer.from(mitZeile.text, 'latin1'), cp1252('Grüße\n')]);
    const w = welt({ 'Alt.part-2.md': bytes });
    const res = await rewritePartBase([w.abs('Alt.part-2.md')], 'Neu');
    expect(res).toEqual({
      ok: false,
      error: 'keinUtf8',
      code: 'keinUtf8',
      pfad: w.abs('Alt.part-2.md'),
    });
    expect(w.bytes('Alt.part-2.md').equals(bytes)).toBe(true);
  });
});
