// 4T-003143 (Epic 3E-000488, Story 4S-000231): Die Rundmeldung nach dem
// Umbenennen eines Bildes trägt die Auskunft des Nachzugs.
//
// Beim Umbenennen einer Datei ohne Markdown-Endung liefert der Nachzug der
// Hauptprozess-Seite neben den angepassten Dateien eine Auskunft: die
// Bereichs-Wurzel und die Dateien, die außer der umbenannten deren alten Namen
// tragen. Ein Fenster mit ungespeichertem Dokument zieht seinen Puffer selbst
// nach und braucht dafür dieselbe Auskunft, sonst entschiede es einen
// mehrdeutigen Verweis anders als die Dateien auf der Platte. Die Auskunft
// reist deshalb in der Rundmeldung `linkUpdate:applied` mit und gehört nicht in
// die Antwort an den Aufrufer, deren Form unverändert bleibt.
//
// Geprüft wird am echten Kanal des Umbenennens mit gestelltem Nachzug, nach dem
// Vorbild von umbenennen-begleit-meldung.test.js: Der Gegenstand ist die
// Weitergabe, nicht das Umschreiben (das trägt bild-umbenennen-nachzug.test.js)
// und nicht das Sammeln (das trägt link-update-suchraum.test.js).
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { registerRenameIpc } = require('../../src/main/ipc/rename.js');
const { registerBooksIpc } = require('../../src/main/ipc/books.js');
const subpages = require('../../src/shared/subpages.js');

let tmpDirs = [];

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-bild-rund-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

// Benennt `alt` über den echten Kanal um; der Nachzug ist gestellt und liefert
// `nachzugErgebnis`. Zurück kommen die Antwort des Kanals und die Rundmeldungen.
async function benenneUm(alt, neuerName, nachzugErgebnis) {
  const handler = new Map();
  const meldungen = [];
  registerRenameIpc((kanal, fn) => handler.set(kanal, fn), {
    senderWindow: () => ({}),
    subpages,
    isMarkdownPath: (p) => /\.(md|markdown|mdown|mkd)$/i.test(p),
    renameSingleFile: async (von, nach) => {
      fs.renameSync(von, nach);
      return { ok: true };
    },
    sendBookStateForDirs: async () => {},
    renamesFromPairs: (paare) => paare,
    applyLinkUpdatesForRename: async () => nachzugErgebnis,
    computeLinkUpdatePreview: async () => [],
    broadcast: (kanal, daten) => meldungen.push({ kanal, daten }),
  });
  const antwort = await handler.get('file:rename')({}, { oldPath: alt, newBasename: neuerName });
  return { antwort, meldungen: meldungen.filter((m) => m.kanal === 'linkUpdate:applied') };
}

describe('Rundmeldung nach dem Umbenennen eines Bildes (4T-003143)', () => {
  it('trägt Bereichs-Wurzel und gleichnamige Dateien, die Antwort bleibt in ihrer Form', async () => {
    const root = makeRoot();
    const alt = path.join(root, 'bild.png');
    fs.writeFileSync(alt, 'x');
    const zweites = path.join(root, 'andere', 'bild.png');
    const auskunft = { bereichsWurzel: root, gleichnamige: [zweites] };

    const { antwort, meldungen } = await benenneUm(alt, 'foto', {
      updated: [{ path: path.join(root, 'Notiz.md'), count: 1 }],
      failed: [],
      auskunft,
    });

    expect(antwort.ok).toBe(true);
    expect(meldungen).toHaveLength(1);
    expect(meldungen[0].daten.bereichsWurzel).toBe(root);
    expect(meldungen[0].daten.gleichnamige).toEqual([zweites]);
    expect(meldungen[0].daten.updated).toEqual([{ path: path.join(root, 'Notiz.md'), count: 1 }]);
    // Die Antwort an den Aufrufer kennt die Auskunft nicht.
    expect(antwort.linkUpdate).toEqual({
      updated: [{ path: path.join(root, 'Notiz.md'), count: 1 }],
      failed: [],
    });
  });

  it('bleibt ohne Auskunft bei der bisherigen Form (Umbenennen eines Dokuments)', async () => {
    const root = makeRoot();
    const alt = path.join(root, 'Alt.md');
    fs.writeFileSync(alt, '# Alt\n', 'utf8');

    const { antwort, meldungen } = await benenneUm(alt, 'Neu', { updated: [], failed: [] });

    expect(antwort.ok).toBe(true);
    expect(meldungen).toHaveLength(1);
    expect(Object.keys(meldungen[0].daten).sort()).toEqual(['failed', 'renames', 'updated']);
    expect(antwort.linkUpdate).toEqual({ updated: [], failed: [] });
  });
});

// 4T-003143 (Epic 3E-000488), Review: Das Verschieben einer Kapitel-Datei im
// Buch geht über denselben Nachzug und gibt die Auskunft nach derselben Regel
// weiter. Echter Kanal mit gestelltem Nachzug und gestellter Bewegung.
async function verschiebeImBuch(root, relPath, zielOrdner, nachzugErgebnis) {
  const handler = new Map();
  const meldungen = [];
  registerBooksIpc((kanal, fn) => handler.set(kanal, fn), {
    dialog: {},
    senderWindow: () => ({}),
    tForWindow: (_w, key) => key,
    broadcast: (kanal, daten) => meldungen.push({ kanal, daten }),
    appIdOfWindow: () => 1,
    activeBooks: new Map([[1, root]]),
    bookPayloadFor: async () => null,
    sendBookState: async () => {},
    renameSingleFile: async (von, nach) => {
      fs.renameSync(von, nach);
      return { ok: true };
    },
    renamesFromPairs: (paare) => paare,
    applyLinkUpdatesForRename: async () => nachzugErgebnis,
    // Wie die gemeinsamen Kanal-Angaben der Anwendung (main.js); die Kaskade
    // fragt seit 4T-003230, ob die bewegte Datei ein Dokument ist.
    isMarkdownPath: (p) => /\.(md|markdown|mdown|mkd)$/i.test(p),
    areaOfWindow: () => ({ rootPath: root }),
  });
  const antwort = await handler.get('books:moveChapterFileTo')(
    {},
    { relPath, targetDir: zielOrdner },
  );
  return { antwort, meldungen: meldungen.filter((m) => m.kanal === 'linkUpdate:applied') };
}

describe('Rundmeldung nach dem Verschieben einer Kapitel-Datei im Buch (4T-003143)', () => {
  function buch() {
    const root = fs.realpathSync(makeRoot());
    fs.writeFileSync(path.join(root, 'Buch.md'), '# Buch\n');
    fs.writeFileSync(
      path.join(root, 'Book_Settings.mdda'),
      '{"schemaVersion":1,"book":{"file":"Buch.md"}}',
    );
    fs.mkdirSync(path.join(root, 'Sub'));
    fs.writeFileSync(path.join(root, 'Sub', 'Seite.md'), 'kapitel');
    return root;
  }

  it('eine Auskunft des Nachzugs geht in die Rundmeldung, nicht in die Antwort', async () => {
    const root = buch();
    const auskunft = { bereichsWurzel: root, gleichnamige: [path.join(root, 'x', 'Seite.md')] };
    const updated = [{ path: path.join(root, 'Buch.md'), count: 1 }];

    const { antwort, meldungen } = await verschiebeImBuch(root, 'Sub/Seite.md', root, {
      updated,
      failed: [],
      auskunft,
    });

    expect(antwort.ok).toBe(true);
    expect(meldungen).toHaveLength(1);
    expect(meldungen[0].daten.bereichsWurzel).toBe(root);
    expect(meldungen[0].daten.gleichnamige).toEqual(auskunft.gleichnamige);
    expect(meldungen[0].daten.updated).toEqual(updated);
    // Die Antwort an den Aufrufer kennt die Auskunft nicht.
    expect(antwort.linkUpdate).toEqual({ updated, failed: [] });
  });

  it('bleibt ohne Auskunft bei der bisherigen Form', async () => {
    const root = buch();
    const { antwort, meldungen } = await verschiebeImBuch(root, 'Sub/Seite.md', root, {
      updated: [],
      failed: [],
    });
    expect(antwort.ok).toBe(true);
    expect(meldungen).toHaveLength(1);
    expect(Object.keys(meldungen[0].daten).sort()).toEqual(['failed', 'renames', 'updated']);
    expect(antwort.linkUpdate).toEqual({ updated: [], failed: [] });
  });
});
