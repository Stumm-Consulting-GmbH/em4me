// 4T-003024 (Bündel 3E-000462, Story 4S-000267 AK4): Umbenennen und
// Verschieben ersetzen kein Ziel, das zwischen der Prüfung des Aufrufers und
// der Bewegung entstanden ist, etwa durch einen Synchronisierungs-Dienst.
//
// Die drei Bedingungen der Antwort 5 der Steuerung vom 2026-11-30, je ein Block:
//   1. Ordner und Datenträger ohne feste Verweise gehen den heutigen Weg als
//      benannten Rückfall.
//   2. Nur «Name belegt» wird «Ziel vorhanden»; «feste Verweise nicht
//      unterstützt» und «anderer Datenträger» führen in den Rückfall.
//   3. Datei-Baum, geöffnete Dokumente und das Nachziehen von Verweisen
//      verhalten sich danach wie heute.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BEOBACHTUNG_ZEITLIMIT } from '../zeitlimits.js';

const require = createRequire(import.meta.url);
const fsp = require('node:fs/promises');
const { benenneUmOhneErsetzen } = require('../../src/main/documents/atomic-write.js');
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { createRenameCascade } = require('../../src/main/documents/rename-cascade.js');
const { createWorkflowFileSteps } = require('../../src/main/workflows/workflow-file-steps.js');
const { registerBooksIpc } = require('../../src/main/ipc/books.js');
const bb = require('../../src/main/area/bereichs-beobachtung.js');
const subpages = require('../../src/shared/subpages.js');

// Kein Wiederhol-Fenster: Die Fälle prüfen das Urteil, nicht das Warten.
const KURZ = { abstaende: [] };

let root;
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ohne-ersetzen-')));
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

const p = (rel) => path.join(root, rel);
const schreibe = (rel, text) => {
  fs.mkdirSync(path.dirname(p(rel)), { recursive: true });
  fs.writeFileSync(p(rel), text);
};
const lies = (rel) => fs.readFileSync(p(rel), 'utf8');
const da = (rel) => fs.existsSync(p(rel));

// Die Werkzeug-Kette des Hauptprozesses mit echter Bewegung. `rennen` legt
// eine fremde Datei ab, nachdem alle Vorab-Prüfungen bestanden sind und bevor
// sich etwas bewegt. Ein Eintrag ist der Ziel-Pfad der Hauptdatei oder ein
// Paar [Ziel-Pfad der Hauptdatei, anzulegende Datei].
function kette(rennen = []) {
  const rundruf = [];
  const isMarkdownPath = (x) => /\.(md|markdown|mdown|mkd)$/i.test(x);
  const beobachtung = createFileWatching({ windows: () => new Map() });
  const lu = createLinkUpdate({
    areaOfWindow: () => ({ rootPath: root }),
    isMarkdownPath,
    resolveHistoryFor: async () => ({ effective: false }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
    moveWatchEntry: async (von, nach, bewege) => {
      for (const eintrag of rennen) {
        const [ausloeser, fremd] = Array.isArray(eintrag) ? eintrag : [eintrag, eintrag];
        if (ausloeser === nach) fs.writeFileSync(fremd, 'fremd');
      }
      return beobachtung.moveWatchEntry(von, nach, bewege);
    },
    mddKeyOf: (x) => x.toLowerCase(),
    mddOpenPackets: new Map(),
    mddSuspendedPaths: new Set(),
    getStore: () => null,
    applyMenuToAllWindows: () => {},
    broadcast: (kanal, daten) => rundruf.push([kanal, daten]),
    books: { followChapterFileMove: async () => ({ ok: true, changed: false }) },
    followAreaStartPage: async () => {},
  });
  const deps = {
    subpages,
    isMarkdownPath,
    renameSingleFile: lu.renameSingleFile,
    sendBookStateForDirs: async () => {},
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: lu.applyLinkUpdatesForRename,
    broadcast: () => {},
  };
  const cascade = createRenameCascade(deps);
  const datei = createWorkflowFileSteps({ ...deps, cascade });
  const ctx = {
    root,
    owner: {},
    event: {},
    workflowAbs: p('Workflows/Ablauf.md'),
    backlinks: { bufferTextFor: () => null, bufferOwnerFor: () => null },
  };
  const lauf = (keyword, args) =>
    datei.runFileStep(ctx, { line: 5, blockLine: 1, keyword, args, source: null, position: null });
  return { lu, cascade, lauf, rundruf };
}

// Ein Fehler des festen Verweises mit dem angegebenen Code.
function verweisScheitert(code) {
  const fehler = new Error(`fester Verweis: ${code}`);
  fehler.code = code;
  return vi.spyOn(fsp, 'link').mockRejectedValue(fehler);
}

// Dateisystem ohne Datei-Kennung: Jede Abfrage mit `bigint` liefert 0, über
// `stat` wie über `lstat`, damit der Fall an jedem Stand dasselbe Dateisystem sieht.
function ohneKennung() {
  for (const name of ['stat', 'lstat']) {
    const echt = fsp[name].bind(fsp);
    vi.spyOn(fsp, name).mockImplementation(async (x, o) =>
      o && o.bigint ? { ino: 0n, dev: 1n } : echt(x, o),
    );
  }
}

describe('Ziel entsteht zwischen Prüfung und Bewegung: nichts wird ersetzt', () => {
  it('Umbenennen einer Datei meldet «Ziel vorhanden», beide Dateien bleiben', async () => {
    schreibe('a.md', 'eigen');
    schreibe('a.mddl', 'beleg');
    const k = kette([p('b.md')]);
    const res = await k.lu.renameSingleFile(p('a.md'), p('b.md'), KURZ);
    expect(res).toMatchObject({ ok: false, code: 'exists', conflictPath: p('b.md') });
    expect(lies('b.md')).toBe('fremd');
    expect(lies('a.md')).toBe('eigen');
    expect(lies('a.mddl')).toBe('beleg');
    expect(da('b.mddl')).toBe(false);
    expect(k.rundruf.filter(([kanal]) => kanal === 'file:renamed')).toEqual([]);
  });

  it('die Kaskade antwortet wie ihre eigene Vorab-Prüfung', async () => {
    schreibe('a.md', 'eigen');
    const k = kette([p('b.md')]);
    const paare = await k.cascade.cascadePairs(p('a.md'), p('b.md'));
    const res = await k.cascade.runCascade({}, paare, { anchorNew: p('b.md') });
    expect(res).toMatchObject({ ok: false, code: 'exists', conflictPath: p('b.md') });
    expect(lies('b.md')).toBe('fremd');
    expect(lies('a.md')).toBe('eigen');
  });

  it('Workflow-Befehle «rename» und «move» scheitern mit «Ziel vorhanden»', async () => {
    schreibe('a.md', 'eigen');
    schreibe('Autoren/Ada.md', 'ada');
    fs.mkdirSync(p('Archiv'));
    const k = kette([p('b.md'), p('Archiv/Ada.md')]);
    expect((await k.lauf('rename', ['a.md', 'b.md'])).code).toBe('targetExists');
    expect((await k.lauf('move', ['Autoren/Ada.md', 'Archiv'])).code).toBe('targetExists');
    expect([lies('a.md'), lies('b.md')]).toEqual(['eigen', 'fremd']);
    expect([lies('Autoren/Ada.md'), lies('Archiv/Ada.md')]).toEqual(['ada', 'fremd']);
  });

  it('Verschieben einer Kapitel-Datei im Buch meldet «Ziel vorhanden»', async () => {
    schreibe('Buch.md', '# Buch\n');
    schreibe('Book_Settings.mdda', '{"schemaVersion":1,"book":{"file":"Buch.md"}}');
    schreibe('Sub/Seite.md', 'kapitel');
    const k = kette([p('Seite.md')]);
    const handler = new Map();
    registerBooksIpc((kanal, fn) => handler.set(kanal, fn), {
      dialog: {},
      senderWindow: () => ({}),
      tForWindow: (_w, key) => key,
      broadcast: () => {},
      appIdOfWindow: () => 1,
      activeBooks: new Map([[1, root]]),
      bookPayloadFor: async () => null,
      sendBookState: async () => {},
      renameSingleFile: k.lu.renameSingleFile,
      renamesFromPairs: k.lu.renamesFromPairs,
      applyLinkUpdatesForRename: async () => ({ updated: [], failed: [] }),
      // Wie die gemeinsamen Kanal-Angaben der Anwendung (main.js), seit 4T-003230.
      isMarkdownPath: (x) => /\.(md|markdown|mdown|mkd)$/i.test(x),
      areaOfWindow: () => ({ rootPath: root }),
    });
    const res = await handler.get('books:moveChapterFileTo')(
      {},
      { relPath: 'Sub/Seite.md', targetDir: root },
    );
    expect(res).toEqual({ ok: false, error: 'exists' });
    expect([lies('Sub/Seite.md'), lies('Seite.md')]).toEqual(['kapitel', 'fremd']);
  });

  it('Workflow-Befehl «move» eines Ordners: Ziel der ersten Datei meldet «Ziel vorhanden»', async () => {
    // Review vom 2026-11-30: bisher «teilweise verschoben», obwohl sich nichts bewegt hat.
    schreibe('Autoren/Ada.md', 'ada');
    fs.mkdirSync(p('Archiv'));
    const k = kette([p('Archiv/Autoren/Ada.md')]);
    const res = await k.lauf('move', ['Autoren', 'Archiv']);
    expect(res.code).toBe('targetExists');
    expect([lies('Autoren/Ada.md'), lies('Archiv/Autoren/Ada.md')]).toEqual(['ada', 'fremd']);
  });

  it('eine Beleg-Datei am Ziel lässt alles am alten Ort', async () => {
    schreibe('a.md', 'eigen');
    schreibe('a.mddl', 'beleg');
    const k = kette([[p('b.md'), p('b.mddl')]]);
    const res = await k.lu.renameSingleFile(p('a.md'), p('b.md'), KURZ);
    expect(res.ok).toBe(false);
    expect(lies('b.mddl')).toBe('fremd');
    expect([lies('a.md'), lies('a.mddl')]).toEqual(['eigen', 'beleg']);
    expect(da('b.md')).toBe(false);
  });
});

describe('Bedingung 1 und 2: Fehlerarten getrennt, Rückfall auf den heutigen Weg', () => {
  it('ohne Störung: fester Verweis, dieselbe Datei unter dem neuen Namen', async () => {
    schreibe('a.md', 'eigen');
    const vorher = fs.statSync(p('a.md'), { bigint: true }).ino;
    expect(await benenneUmOhneErsetzen(p('a.md'), p('b.md'), KURZ)).toEqual({
      versuche: 1,
      weg: 'verweis',
    });
    expect(da('a.md')).toBe(false);
    expect(lies('b.md')).toBe('eigen');
    expect(fs.statSync(p('b.md'), { bigint: true }).ino).toBe(vorher);
  });

  it('ein vorhandenes Ziel wird «Name belegt», nichts bewegt sich', async () => {
    schreibe('a.md', 'eigen');
    schreibe('b.md', 'fremd');
    await expect(benenneUmOhneErsetzen(p('a.md'), p('b.md'), KURZ)).rejects.toMatchObject({
      code: 'EEXIST',
    });
    expect([lies('a.md'), lies('b.md')]).toEqual(['eigen', 'fremd']);
  });

  it.each(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EISDIR', 'EXDEV'])(
    'fester Verweis scheitert mit %s: Rückfall, die Datei bewegt sich',
    async (code) => {
      schreibe('a.md', 'eigen');
      verweisScheitert(code);
      const res = await benenneUmOhneErsetzen(p('a.md'), p('b.md'), KURZ);
      expect(res.weg).toBe('rueckfall');
      expect(da('a.md')).toBe(false);
      expect(lies('b.md')).toBe('eigen');
    },
  );

  it('auch im Rückfall wird ein vorhandenes Ziel nicht ersetzt', async () => {
    schreibe('a.md', 'eigen');
    schreibe('b.md', 'fremd');
    verweisScheitert('ENOTSUP');
    await expect(benenneUmOhneErsetzen(p('a.md'), p('b.md'), KURZ)).rejects.toMatchObject({
      code: 'EEXIST',
    });
    expect([lies('a.md'), lies('b.md')]).toEqual(['eigen', 'fremd']);
  });

  it('Datei-Kennung 0 gilt nicht als «dieselbe Datei»: das fremde Ziel bleibt', async () => {
    // Review vom 2026-11-30: Dateisysteme ohne Datei-Kennung liefern für jede Datei 0.
    schreibe('a.md', 'eigen');
    schreibe('b.md', 'fremd');
    verweisScheitert('ENOTSUP');
    ohneKennung();
    await expect(benenneUmOhneErsetzen(p('a.md'), p('b.md'), KURZ)).rejects.toMatchObject({
      code: 'EEXIST',
    });
    expect([lies('a.md'), lies('b.md')]).toEqual(['eigen', 'fremd']);
  });

  it('Datei-Kennung 0: reine Änderung der Groß-Klein-Schreibung gelingt', async () => {
    // Review vom 2026-11-30, Runde 2: Ohne Kennung entscheidet der Pfad.
    schreibe('notiz.md', 'eigen');
    ohneKennung();
    await benenneUmOhneErsetzen(p('notiz.md'), p('Notiz.md'), KURZ);
    expect(fs.readdirSync(root)).toEqual(['Notiz.md']);
    expect(lies('Notiz.md')).toBe('eigen');
  });

  it('Datei-Kennung 0: ein fremdes Ziel, das sich nur in der Schreibung unterscheidet, bleibt', async () => {
    // Review vom 2026-11-30, Runde 3: Ein Dateisystem, das die Schreibung
    // unterscheidet, führt beide Namen als zwei Einträge. Unter Linux liegen
    // beide Dateien echt da; wo das Dateisystem sie nicht trennen kann, stellt
    // eine Attrappe des Ordner-Inhalts dieselbe Lage her.
    schreibe('notiz.md', 'eigen');
    const getrennt = !da('Notiz.md');
    if (getrennt) schreibe('Notiz.md', 'fremd');
    else vi.spyOn(fsp, 'readdir').mockResolvedValue(['notiz.md', 'Notiz.md']);
    ohneKennung();
    await expect(benenneUmOhneErsetzen(p('notiz.md'), p('Notiz.md'), KURZ)).rejects.toMatchObject({
      code: 'EEXIST',
    });
    expect(lies('notiz.md')).toBe('eigen');
    if (getrennt) expect(lies('Notiz.md')).toBe('fremd');
  });

  it('Datei-Kennung 0: ein Ordner, der nur in der Schreibung abweicht, ist derselbe Ordner', async (ctx) => {
    // Review vom 2026-12-02, Runde 4, Hinweis 1: Steht der Ordner nur einmal da
    // (Dateisystem ohne Unterscheidung der Schreibung), ist «SUB/notiz.md»
    // dieselbe Datei wie «sub/notiz.md», und es gibt kein «Ziel vorhanden».
    schreibe('sub/notiz.md', 'eigen');
    if (!da('SUB')) ctx.skip(); // Das Dateisystem unterscheidet die Schreibung.
    ohneKennung();
    await benenneUmOhneErsetzen(p('sub/notiz.md'), p('SUB/notiz.md'), KURZ);
    expect(fs.readdirSync(root)).toEqual(['sub']);
    expect(lies('sub/notiz.md')).toBe('eigen');
  });

  it.runIf(process.platform === 'win32')(
    'Datei-Kennung 0: ein Laufwerks-Buchstabe in anderer Schreibung ist dasselbe Laufwerk',
    async () => {
      // Nachlese vom 2026-12-03 zu Runde 4, Hinweis 2: Die Wurzel beendet den
      // Vergleich Stufe für Stufe. Fehlt diese Abfrage, ruft sich der Vergleich
      // für «C:\» gegen «c:\» endlos selbst auf, und die reine Änderung der
      // Schreibung scheitert mit «Ziel vorhanden».
      schreibe('notiz.md', 'eigen');
      ohneKennung();
      const laufwerk = root.slice(0, 1);
      const anders =
        laufwerk === laufwerk.toLowerCase() ? laufwerk.toUpperCase() : laufwerk.toLowerCase();
      // Nachlese Runde 8, Hinweis 4: Liegt das temporäre Verzeichnis auf einem
      // Netzwerk-Pfad, beginnt es mit «\», und der Fall prüfte nichts.
      expect(laufwerk).toMatch(/^[A-Za-z]$/);
      expect(anders).not.toBe(laufwerk);
      await benenneUmOhneErsetzen(p('notiz.md'), anders + p('Notiz.md').slice(1), KURZ);
      expect(fs.readdirSync(root)).toEqual(['Notiz.md']);
      expect(lies('Notiz.md')).toBe('eigen');
    },
  );

  it.each([
    ['ohne passenden Namen', 'notiz.md', 'Notiz.md', []],
    [
      'mit dem Namen in anderer Unicode-Normalform',
      'übersicht.md',
      'Übersicht.md',
      ['Übersicht.md'],
    ],
  ])(
    'Datei-Kennung 0: eine Ordner-Liste %s gilt als fremd, das Ziel bleibt',
    async (_fall, alt, neu, liste) => {
      // Nachlese Runde 8, Befund 1: Bei vorhandenem Ziel zeigt die Ordner-Liste
      // keinen Eintrag, der zur Schreibung passt. Die Schreibungs-Regel des
      // Dateisystems ist dann unbekannt; verlangt ist «genau ein Eintrag», nicht
      // «höchstens einer», und das Ergebnis ist «Ziel vorhanden». Unter Linux
      // liegt das fremde Ziel echt da; wo das Dateisystem die Schreibung nicht
      // trennt, ist das Ziel die Quelle selbst.
      schreibe(alt, 'eigen');
      const getrennt = !da(neu);
      if (getrennt) schreibe(neu, 'fremd');
      const echt = fsp.readdir.bind(fsp);
      vi.spyOn(fsp, 'readdir').mockImplementation(async (x, o) =>
        path.resolve(x) === root ? liste : echt(x, o),
      );
      ohneKennung();
      await expect(benenneUmOhneErsetzen(p(alt), p(neu), KURZ)).rejects.toMatchObject({
        code: 'EEXIST',
      });
      expect(lies(alt)).toBe('eigen');
      if (getrennt) expect(lies(neu)).toBe('fremd');
      else expect(fs.readdirSync(root)).toEqual([alt]);
    },
  );

  it('Datei-Kennung 0: zwei Ordner, die sich nur in der Schreibung unterscheiden, sind zwei Ordner', async () => {
    // Review vom 2026-12-02, Runde 4, Beobachtung des Sicherheits-Reviews: Ein
    // Dateisystem, das die Schreibung unterscheidet, führt «Dir» und «dir» als
    // zwei Ordner; «dir/Notiz.md» ist dann eine fremde Datei und bleibt. Unter
    // Linux liegen beide Ordner echt da; wo das Dateisystem sie nicht trennen
    // kann, stellt eine Attrappe des Ordner-Inhalts dieselbe Lage her.
    schreibe('Dir/notiz.md', 'eigen');
    const getrennt = !da('dir');
    if (getrennt) schreibe('dir/Notiz.md', 'fremd');
    else {
      const echt = fsp.readdir.bind(fsp);
      vi.spyOn(fsp, 'readdir').mockImplementation(async (x, o) =>
        path.resolve(x) === root ? ['Dir', 'dir'] : echt(x, o),
      );
    }
    ohneKennung();
    await expect(
      benenneUmOhneErsetzen(p('Dir/notiz.md'), p('dir/Notiz.md'), KURZ),
    ).rejects.toMatchObject({ code: 'EEXIST' });
    expect(lies('Dir/notiz.md')).toBe('eigen');
    if (getrennt) expect(lies('dir/Notiz.md')).toBe('fremd');
  });

  it('zwei Verknüpfungen auf dieselbe Datei sind zwei Einträge: das Ziel bleibt', async (ctx) => {
    // Review vom 2026-11-30, Runde 2: verglichen wird der Eintrag, nicht sein Ziel.
    const aussen = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-aussen-'));
    try {
      const ziel = path.join(aussen, 'gemeinsam.md');
      fs.writeFileSync(ziel, 'außen');
      try {
        fs.symlinkSync(ziel, p('a.md'), 'file');
        fs.symlinkSync(ziel, p('b.md'), 'file');
      } catch (err) {
        if (err.code === 'EPERM') return ctx.skip();
        throw err;
      }
      await expect(benenneUmOhneErsetzen(p('a.md'), p('b.md'), KURZ)).rejects.toMatchObject({
        code: 'EEXIST',
      });
      expect(fs.lstatSync(p('a.md')).isSymbolicLink()).toBe(true);
      expect(fs.lstatSync(p('b.md')).isSymbolicLink()).toBe(true);
    } finally {
      fs.rmSync(aussen, { recursive: true, force: true });
    }
  });

  it('eine symbolische Verknüpfung geht den Rückfall und bleibt eine Verknüpfung', async (ctx) => {
    // Review vom 2026-11-30 (Sicherheit): kein fester Verweis auf ihr Ziel.
    const aussen = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-aussen-'));
    try {
      fs.writeFileSync(path.join(aussen, 'fremd.md'), 'außen');
      try {
        fs.symlinkSync(path.join(aussen, 'fremd.md'), p('a.md'), 'file');
      } catch (err) {
        // Unter Windows ohne Entwickler-Modus fehlt das Recht zum Anlegen.
        if (err.code === 'EPERM') return ctx.skip();
        throw err;
      }
      const res = await benenneUmOhneErsetzen(p('a.md'), p('b.md'), KURZ);
      expect(res.weg).toBe('rueckfall');
      expect(fs.lstatSync(p('b.md')).isSymbolicLink()).toBe(true);
      expect(fs.statSync(path.join(aussen, 'fremd.md')).nlink).toBe(1);
    } finally {
      fs.rmSync(aussen, { recursive: true, force: true });
    }
  });

  it.runIf(process.platform === 'win32')(
    'eine schreibgeschützte Datei geht den Rückfall und behält den Schreibschutz',
    async () => {
      // Review vom 2026-11-30: Das Entfernen des alten Eintrags höbe ihn auf.
      schreibe('a.md', 'eigen');
      fs.chmodSync(p('a.md'), 0o444);
      const res = await benenneUmOhneErsetzen(p('a.md'), p('b.md'), KURZ);
      expect(res.weg).toBe('rueckfall');
      expect(fs.statSync(p('b.md')).mode & 0o200).toBe(0);
      fs.chmodSync(p('b.md'), 0o666);
    },
  );

  it('ein Ordner geht den Rückfall und wandert samt Inhalt', async () => {
    schreibe('ordner/x.md', 'x');
    const res = await benenneUmOhneErsetzen(p('ordner'), p('neu'), KURZ);
    expect(res.weg).toBe('rueckfall');
    expect(da('ordner')).toBe(false);
    expect(lies('neu/x.md')).toBe('x');
  });

  it('reine Änderung der Groß-Klein-Schreibung gelingt', async () => {
    schreibe('notiz.md', 'eigen');
    await benenneUmOhneErsetzen(p('notiz.md'), p('Notiz.md'), KURZ);
    expect(fs.readdirSync(root)).toEqual(['Notiz.md']);
    expect(lies('Notiz.md')).toBe('eigen');
  });

  it('scheitert das Entfernen des alten Namens, bleibt kein Doppel', async () => {
    schreibe('a.md', 'eigen');
    const echt = fsp.unlink.bind(fsp);
    const gesperrt = Object.assign(new Error('gesperrt'), { code: 'EPERM' });
    vi.spyOn(fsp, 'unlink').mockImplementation(async (x) => {
      if (x === p('a.md')) throw gesperrt;
      return echt(x);
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(benenneUmOhneErsetzen(p('a.md'), p('b.md'), KURZ)).rejects.toBe(gesperrt);
    expect(lies('a.md')).toBe('eigen');
    expect(da('b.md')).toBe(false);
  });
});

describe('Bedingung 3: danach wie heute', () => {
  it('Umbenennen zieht Verweise nach und meldet den neuen Pfad an alle Fenster', async () => {
    schreibe('a.md', '# A\n');
    schreibe('c.md', 'Siehe [A](a.md).\n');
    const k = kette();
    const res = await k.lauf('rename', ['a.md', 'b.md']);
    expect(res.ok).toBe(true);
    expect(lies('b.md')).toBe('# A\n');
    expect(da('a.md')).toBe(false);
    expect(lies('c.md')).toBe('Siehe [A](b.md).\n');
    expect(k.rundruf).toContainEqual(['file:renamed', { oldPath: p('a.md'), newPath: p('b.md') }]);
  });

  it(
    'die Beobachtung des Bereichs sieht dieselben Ereignisse wie beim bisherigen Umbenennen',
    async () => {
      schreibe('alt-heute.md', 'eins');
      schreibe('alt-neu.md', 'zwei');
      const ereignisse = [];
      const melde = (art, x) =>
        ereignisse.push([art, path.relative(root, x).split(path.sep).join('/')]);
      const h = bb.beobachteWurzel(root, { melde });
      try {
        await h.bereit;
        await fsp.rename(p('alt-heute.md'), p('neu-heute.md'));
        await benenneUmOhneErsetzen(p('alt-neu.md'), p('neu-neu.md'), KURZ);
        const warten = { timeout: BEOBACHTUNG_ZEITLIMIT / 3, interval: 25 };
        await vi.waitFor(
          () =>
            expect(ereignisse).toEqual(
              expect.arrayContaining([
                ['unlink', 'alt-heute.md'],
                ['add', 'neu-heute.md'],
                ['unlink', 'alt-neu.md'],
                ['add', 'neu-neu.md'],
              ]),
            ),
          warten,
        );
        const art = (name) => ereignisse.filter(([, x]) => x.includes(name)).map(([a]) => a);
        expect(art('-neu.md').sort()).toEqual(art('-heute.md').sort());
      } finally {
        h.close();
      }
    },
    BEOBACHTUNG_ZEITLIMIT,
  );
});
