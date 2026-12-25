// 4T-003183 (Epic 3E-000492), übernommen aus 4T-002654 (Epic 3E-000417,
// Zusatzpunkt vom 2026-12-05): Das Verschieben einer Kapitel-Datei prüft Quelle
// und Ziel vor dem Bewegen gegen die geschützten Ordner. Geprüft am
// registrierten Kanal mit der echten Kanal-Prüfung an echten Temp-Ordnern;
// Setup-Muster wie test/unit/books-main.test.js. Der Block
// «books:moveChapterFile — geschützte Ordner» ist wortgleich aus dem Zweig der
// Grenzprüfung Stufe 2 übernommen; der Block zu `books:moveChapterFileTo` ist
// hier ergänzt, weil dieser Kanal hier noch besteht.
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOOK_SETTINGS_FILENAME } from '../../src/main/books/books.js';
import { registerBooksIpc } from '../../src/main/ipc/books.js';
import { createChannelGuard } from '../../src/main/ipc/channel-guard.js';
import { resolveProgramList } from '../../src/main/grants/binding-grants.js';

let tmpDirs = [];

function makeDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-books-schutz-'));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
}

function makeBook(root, bookFileName, chapters) {
  write(root, bookFileName, '# Buch\n');
  write(
    root,
    BOOK_SETTINGS_FILENAME,
    JSON.stringify({ schemaVersion: 1, book: { file: bookFileName }, chapters }, null, 2) + '\n',
  );
}

afterEach(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs = [];
});

// Zusatzpunkt zu 4T-002654 (Befund vom 2026-11-22, Entscheidung der Steuerung
// vom 2026-12-05): `books:moveChapterFile` prüft vor dem Bewegen Quelle und
// Ziel. Geprüft am registrierten Kanal mit dem Ordner-Dialog als Naht, echter
// Kanal-Prüfung und echten Temp-Ordnern, für beide Lagen des Buchs: Es enthält
// einen geschützten Ordner, oder es liegt selbst in einem.
describe('books:moveChapterFile — geschützte Ordner', () => {
  // Kanal mit Ordner-Dialog, der `zielOrdner` liefert; das Bewegen selbst
  // übernimmt eine schlanke Fassung von renameSingleFile.
  function verschiebeKanal(bookDir, checkTarget, zielOrdner) {
    const map = new Map();
    const bewegt = [];
    registerBooksIpc((kanal, fn) => map.set(kanal, fn), {
      dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [zielOrdner] }) },
      senderWindow: () => ({}),
      // Wie die gemeinsamen Kanal-Angaben der Anwendung (main.js), seit 4T-003230.
      isMarkdownPath: (p) => /\.(md|markdown|mdown|mkd)$/i.test(p),
      tForWindow: (_win, key) => key,
      broadcast: () => {},
      appIdOfWindow: () => 1,
      activeBooks: new Map([[1, bookDir]]),
      sendBookState: async () => {},
      renameSingleFile: async (von, nach) => {
        bewegt.push([von, nach]);
        fs.renameSync(von, nach);
        return { ok: true };
      },
      renamesFromPairs: () => [],
      applyLinkUpdatesForRename: async () => ({ updated: [], failed: [] }),
      checkTarget,
    });
    return { verschiebe: (rel) => map.get('books:moveChapterFile')({}, rel), bewegt };
  }

  // Schutz-Liste der portablen Fassung mit dem Daten-Ordner `daten`.
  function waechter(daten, dir) {
    const warn = vi.fn();
    const { checkTarget } = createChannelGuard({
      protectedFolders: resolveProgramList({
        execPath: path.join(makeDir(), 'EM4me.exe'),
        userDataFolder: daten,
        portableMode: { portabel: true, datenOrdner: daten },
        portableProgramFile: path.join(dir, 'EM4me.exe'),
      }),
      areaRootOf: () => dir,
      warn,
    });
    return { warn, checkTarget };
  }

  function buchMitDatenOrdner() {
    const dir = fs.realpathSync.native(makeDir());
    makeBook(dir, 'Buch.md', [
      { path: 'Data/Teil.md', children: [] },
      { path: 'Frei/Teil.md', children: [] },
    ]);
    write(dir, 'Data/Teil.md', '# Teil\n');
    write(dir, 'Frei/Teil.md', '# Teil\n');
    write(dir, 'Frei/Anhang.md', '# Anhang\n');
    fs.mkdirSync(path.join(dir, 'Frei', 'Unter'));
    return { dir, ...waechter(path.join(dir, 'Data'), dir) };
  }

  it('Buch enthält den Ordner: weder hinein noch heraus, frei bleibt frei', async () => {
    const { dir, warn, checkTarget } = buchMitDatenOrdner();
    const hinein = verschiebeKanal(dir, checkTarget, path.join(dir, 'Data'));
    expect(await hinein.verschiebe('Frei/Anhang.md')).toEqual({
      ok: false,
      error: 'protectedFolder',
    });
    expect(fs.existsSync(path.join(dir, 'Data', 'Anhang.md'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'Frei', 'Anhang.md'))).toBe(true);
    const heraus = verschiebeKanal(dir, checkTarget, path.join(dir, 'Frei', 'Unter'));
    expect(await heraus.verschiebe('Data/Teil.md')).toEqual({
      ok: false,
      error: 'protectedFolder',
    });
    expect(fs.existsSync(path.join(dir, 'Data', 'Teil.md'))).toBe(true);
    expect([...hinein.bewegt, ...heraus.bewegt]).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Kanal books:moveChapterFile abgewiesen:', 'protectedFolder');
    const frei = verschiebeKanal(dir, checkTarget, path.join(dir, 'Frei', 'Unter'));
    expect((await frei.verschiebe('Frei/Anhang.md')).ok).toBe(true);
    expect(fs.existsSync(path.join(dir, 'Frei', 'Unter', 'Anhang.md'))).toBe(true);
  });

  it('Buch liegt im Ordner: ein Verschieben im Buch wird abgewiesen', async () => {
    const daten = fs.realpathSync.native(makeDir());
    const dir = path.join(daten, 'Buch');
    makeBook(dir, 'Buch.md', [{ path: 'Teil.md', children: [] }]);
    write(dir, 'Teil.md', '# Teil\n');
    fs.mkdirSync(path.join(dir, 'Unter'));
    const { checkTarget } = waechter(daten, dir);
    const kanal = verschiebeKanal(dir, checkTarget, path.join(dir, 'Unter'));
    expect(await kanal.verschiebe('Teil.md')).toEqual({ ok: false, error: 'protectedFolder' });
    expect(kanal.bewegt).toEqual([]);
    expect(fs.existsSync(path.join(dir, 'Teil.md'))).toBe(true);
  });

  it('fragt Quelle mit Umfang Schreiben und Ziel mit Umfang Anlegen', async () => {
    const dir = makeDir();
    makeBook(dir, 'Buch.md', [{ path: 'Teil.md', children: [] }]);
    write(dir, 'Teil.md', '# Teil\n');
    fs.mkdirSync(path.join(dir, 'Unter'));
    const aufrufe = [];
    const kanal = verschiebeKanal(
      dir,
      async (...args) => {
        aufrufe.push(args);
        return null;
      },
      path.join(dir, 'Unter'),
    );
    expect((await kanal.verschiebe('Teil.md')).ok).toBe(true);
    expect(aufrufe).toEqual([
      ['books:moveChapterFile', path.join(path.resolve(dir), 'Teil.md'), 'write'],
      ['books:moveChapterFile', path.join(path.resolve(dir), 'Unter', 'Teil.md'), 'create'],
    ]);
  });
});

// 4T-003183: Der dialogfreie Kanal `books:moveChapterFileTo` läuft über
// dieselbe Strecke `moveBookChapterFile` und weist deshalb ebenso ab. Auf dem
// Zweig der Grenzprüfung Stufe 2 ist dieser Kanal entfernt; hier besteht er
// noch und wird eigens geprüft.
describe('books:moveChapterFileTo — geschützte Ordner', () => {
  function pfadKanal(bookDir, checkTarget) {
    const map = new Map();
    const bewegt = [];
    registerBooksIpc((kanal, fn) => map.set(kanal, fn), {
      dialog: {
        showOpenDialog: async () => {
          throw new Error('kein Dialog auf dem Pfad-Weg');
        },
      },
      senderWindow: () => ({}),
      // Wie die gemeinsamen Kanal-Angaben der Anwendung (main.js), seit 4T-003230.
      isMarkdownPath: (p) => /\.(md|markdown|mdown|mkd)$/i.test(p),
      tForWindow: (_win, key) => key,
      broadcast: () => {},
      appIdOfWindow: () => 1,
      activeBooks: new Map([[1, bookDir]]),
      sendBookState: async () => {},
      renameSingleFile: async (von, nach) => {
        bewegt.push([von, nach]);
        fs.renameSync(von, nach);
        return { ok: true };
      },
      renamesFromPairs: () => [],
      applyLinkUpdatesForRename: async () => ({ updated: [], failed: [] }),
      checkTarget,
    });
    return {
      verschiebe: (relPath, targetDir) =>
        map.get('books:moveChapterFileTo')({}, { relPath, targetDir }),
      bewegt,
    };
  }

  it('weder hinein noch heraus, frei bleibt frei', async () => {
    const dir = fs.realpathSync.native(makeDir());
    const daten = path.join(dir, 'Data');
    makeBook(dir, 'Buch.md', [
      { path: 'Data/Teil.md', children: [] },
      { path: 'Frei/Teil.md', children: [] },
    ]);
    write(dir, 'Data/Teil.md', '# Teil\n');
    write(dir, 'Frei/Teil.md', '# Teil\n');
    write(dir, 'Frei/Anhang.md', '# Anhang\n');
    fs.mkdirSync(path.join(dir, 'Frei', 'Unter'));
    const warn = vi.fn();
    const { checkTarget } = createChannelGuard({
      protectedFolders: resolveProgramList({
        execPath: path.join(makeDir(), 'EM4me.exe'),
        userDataFolder: daten,
        portableMode: { portabel: true, datenOrdner: daten },
        portableProgramFile: path.join(dir, 'EM4me.exe'),
      }),
      areaRootOf: () => dir,
      warn,
    });
    const kanal = pfadKanal(dir, checkTarget);
    expect(await kanal.verschiebe('Frei/Anhang.md', daten)).toEqual({
      ok: false,
      error: 'protectedFolder',
    });
    expect(await kanal.verschiebe('Data/Teil.md', path.join(dir, 'Frei', 'Unter'))).toEqual({
      ok: false,
      error: 'protectedFolder',
    });
    expect(kanal.bewegt).toEqual([]);
    expect(fs.existsSync(path.join(dir, 'Frei', 'Anhang.md'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'Data', 'Teil.md'))).toBe(true);
    expect(fs.existsSync(path.join(daten, 'Anhang.md'))).toBe(false);
    expect(warn).toHaveBeenCalledWith('Kanal books:moveChapterFile abgewiesen:', 'protectedFolder');
    const frei = await kanal.verschiebe('Frei/Anhang.md', path.join(dir, 'Frei', 'Unter'));
    expect(frei.ok).toBe(true);
    expect(fs.existsSync(path.join(dir, 'Frei', 'Unter', 'Anhang.md'))).toBe(true);
  });
});
