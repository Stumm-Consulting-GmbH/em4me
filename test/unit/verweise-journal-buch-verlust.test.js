// 4T-002869 (Epic 3E-000451, Story 4S-001262): Verlust-Fall V5, die Wege, die
// eine Datei lesen, umschreiben und wieder schreiben, ohne vor dem Schreiben zu
// vergleichen (Konzept
// Projektmanagement/Dokumentation/Konzepte/Schreib-Reihenfolge-je-Datei.md,
// Kapitel 4, Wege W8 bis W12):
//   - W8, Verweise nachführen nach einer Umbenennung (`applyLinkUpdatesForRename`
//     in src/main/documents/link-update.js),
//   - W9, die Teil-Zuordnung eines geteilten Dokuments umstellen
//     (`rewritePartBase` in src/main/documents/document-parts-io.js),
//   - W10 und W11, fehlende Angaben eines Journal-Eintrags ergänzen, einzeln und
//     im Stapel (Kanäle `journals:ergaenzeProperties` und
//     `journals:ergaenzePropertiesBatch` in src/main/ipc/area-journals.js),
//   - W12, die eigenen Angaben von Buch und Regal (`schreibeAngaben` in
//     src/main/books/angaben.js, gerufen über `writeBookInfo` und
//     `writeShelfInfo`).
// Was zwischen Lesen und Schreiben in die Datei geschrieben wird, überschreiben
// diese Wege still.
//
// **Warum die Aussage über den Verlust heute unter `it.fails` steht.** Sie ist
// am heutigen Stand rot, weil der Verlust eintritt; `it.fails` meldet das als
// bestanden, und Commit-Gate wie Suite bleiben grün. Vergleichen die Wege vor
// dem Schreiben und versuchen es am frischen Stand erneut, besteht die Aussage,
// und `it.fails` wird von selbst rot. **`.fails` entfernt 4T-002879**, je Weg mit
// seinem Anschluss (dritter Eintrag in `WEGE`) und im selben
// Zug, in dem die Prüfungen grün werden; der Wechsel steht dann im Diff und im
// Lösungs-Kapitel des schließenden Tasks.
//
// **Auflage der Steuerung:** Eine Prüfung unter `.fails` ist auch grün, wenn sie
// aus einem fremden Grund scheitert. Deshalb hält je Weg ein gewöhnlicher,
// grüner Fall die Vorbereitung fest: Die Datei steht, Weg und Einschub laufen
// ohne Fehler durch, die eigene Änderung des Weges ist geschrieben, und der
// Einschub hat zwischen Lesen und Schreiben stattgefunden.
//
// **Einschub.** W8 hat mit `deps.resolveHistoryFor` eine mitgegebene Naht nach
// dem Lesen und vor dem Schreiben. W9 bis W12 haben keine; dort umhüllt
// `vi.spyOn` das Lesen `readFile` auf `node:fs/promises`, gefiltert auf den
// Ziel-Pfad. Der Spion liest echt, schreibt danach die fremde Änderung auf die
// Platte und gibt den zuvor gelesenen, alten Text zurück. In beiden Formen
// geschieht der Einschub nur beim ersten Durchlauf, denn ein erneuter Versuch
// durchläuft Naht oder Lesen noch einmal. Das stellt einen fremden Schreiber
// nach, den allein der Vergleich vor dem Schreiben bemerkt; er wartet nie in
// einer Reihe. Liest ein Weg nach dem Anschluss an die Reihe über einen anderen
// Weg als `readFile`, passt der schließende Task den Spion an; die Aussage
// bleibt dieselbe.
//
// **Aussage.** Die fremde Änderung steht danach in der Datei. Meldet ein Weg
// stattdessen einen Konflikt, schreibt er nicht, und die fremde Änderung steht
// ebenso in der Datei; die eine Aussage deckt damit beide zulässigen Ausgänge.
// Stillschweigend verloren ist sie nie.
//
// Alles über `require`, damit der Spion dasselbe Modul-Objekt
// `node:fs/promises` trifft, das die Wege rufen (Vorbild des Spions:
// test/unit/books-angaben.test.js; Aufbau von W8 nach
// test/unit/link-update-frontmatter.test.js).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { rewritePartBase } = require('../../src/main/documents/document-parts-io.js');
const { readPartLine, writePartLine } = require('../../src/shared/document-parts.js');
const { registerJournalIpc } = require('../../src/main/ipc/area-journals.js');
const { writeBookInfo } = require('../../src/main/books/books.js');
const { writeShelfInfo } = require('../../src/main/books/shelves.js');
const { BOOK_SETTINGS_FILENAME } = require('../../src/shared/books/book-core.js');
const { SHELF_SETTINGS_FILENAME } = require('../../src/shared/books/shelf-core.js');
const { extractFrontmatter } = require('../../src/shared/markdown/frontmatter.js');

const tmpDirs = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');

const FREMD = 'Fremder Absatz, geschrieben zwischen Lesen und Schreiben.';

function bereich() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-v5-verweise-'));
  tmpDirs.push(dir);
  return dir;
}

function schreibe(root, rel, inhalt) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, inhalt, 'utf8');
  return p;
}

function neueSpur() {
  return { nahtAufrufe: 0, eingeschoben: false, standNachEinschub: null };
}

// Der Einschub selbst: die fremde Änderung ans Ende der Datei, nur einmal.
function schiebeEin(spur, zielPfad) {
  if (spur.eingeschoben) return;
  spur.eingeschoben = true;
  fs.appendFileSync(zielPfad, `\n${FREMD}\n`, 'utf8');
  spur.standNachEinschub = lies(zielPfad);
}

// Umhüllt das Lesen auf `node:fs/promises` für den Ziel-Pfad (W9 bis W12).
function spionAufLesen(zielPfad) {
  const spur = neueSpur();
  const leseOriginal = fsp.readFile;
  vi.spyOn(fsp, 'readFile').mockImplementation(async (p, ...rest) => {
    const alt = await leseOriginal.call(fsp, p, ...rest);
    if (typeof p === 'string' && path.resolve(p) === path.resolve(zielPfad)) {
      spur.nahtAufrufe += 1;
      schiebeEin(spur, zielPfad);
    }
    return alt;
  });
  return spur;
}

const frontmatterVon = (text) => extractFrontmatter(text).data || {};

// --- Die Wege ---------------------------------------------------------------------------

// W8: `Alt.md` wird zu `Neu.md`, der Verweis in `Quelle.md` zieht nach.
async function fuehreVerweiseVor() {
  const root = bereich();
  const alt = schreibe(root, 'Alt.md', '# Alt\n');
  const ziel = schreibe(root, 'Quelle.md', 'Siehe [[Alt]].\n');
  const stehtVorher = fs.existsSync(alt) && fs.existsSync(ziel);
  const neu = path.join(root, 'Neu.md');
  fs.renameSync(alt, neu);
  const spur = neueSpur();
  const { applyLinkUpdatesForRename } = createLinkUpdate({
    areaOfWindow: () => ({ rootPath: root }),
    isMarkdownPath: (p) => /\.(md|markdown|mdown|mkd)$/i.test(p),
    resolveHistoryFor: async (_owner, pfad) => {
      if (path.resolve(pfad) === path.resolve(ziel)) {
        spur.nahtAufrufe += 1;
        schiebeEin(spur, ziel);
      }
      return { effective: false };
    },
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
  });
  const ergebnis = await applyLinkUpdatesForRename({}, [{ from: alt, to: neu }], neu);
  const inhalt = lies(ziel);
  return {
    ziel,
    stehtVorher,
    spur,
    ergebnis,
    inhalt,
    ohneFehler:
      ergebnis.failed.length === 0 &&
      ergebnis.updated.some((u) => path.resolve(u.path) === path.resolve(ziel)),
    eigeneAenderung: inhalt.includes('[[Neu]]'),
  };
}

// W9: Ein Teil eines geteilten Dokuments wechselt den Grundnamen von «Alt» zu
// «Neu».
async function fuehreTeilZuordnungVor() {
  const root = bereich();
  const roh = writePartLine('## Zweiter Teil\n\nText des zweiten Teils.\n', {
    index: 2,
    base: 'Alt',
  });
  const ziel = schreibe(root, 'Alt.part-002.md', roh.text);
  const stehtVorher = fs.existsSync(ziel) && (readPartLine(lies(ziel)) || {}).base === 'Alt';
  const spur = spionAufLesen(ziel);
  const ergebnis = await rewritePartBase([ziel], 'Neu');
  vi.restoreAllMocks();
  const inhalt = lies(ziel);
  return {
    ziel,
    stehtVorher,
    spur,
    ergebnis,
    inhalt,
    ohneFehler: ergebnis.ok === true,
    eigeneAenderung: (readPartLine(inhalt) || {}).base === 'Neu',
  };
}

// Die Journal-Kanäle mit Bereich und Handler-Tabelle.
function journalKanaele(root) {
  const handlers = new Map();
  registerJournalIpc((name, fn) => handlers.set(name, fn), {
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => ({ rootPath: root }),
    broadcast: () => {},
    mddStore: {},
    readAreaJournalsConfig: async () => undefined,
    getStore: () => null,
    resolveHistoryFor: async () => ({ effective: false }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => ({ ok: true }),
  });
  const ev = { sender: { id: 1 } };
  return (kanal, params) => handlers.get(kanal)(ev, params);
}

const JOURNAL_EINTRAG = '---\ndatum: 2026-11-26\n---\n\nEintrag des Tages.\n';

// W10: Einem Journal-Eintrag wird eine fehlende Angabe ergänzt.
async function fuehreJournalVor() {
  const root = bereich();
  const ziel = schreibe(root, 'Journal/2026-11-26.md', JOURNAL_EINTRAG);
  const stehtVorher = fs.existsSync(ziel);
  const rufe = journalKanaele(root);
  const spur = spionAufLesen(ziel);
  const ergebnis = await rufe('journals:ergaenzeProperties', {
    relPath: 'Journal/2026-11-26.md',
    properties: { stimmung: 'gut' },
  });
  vi.restoreAllMocks();
  const inhalt = lies(ziel);
  return {
    ziel,
    stehtVorher,
    spur,
    ergebnis,
    inhalt,
    ohneFehler: ergebnis.ok === true && ergebnis.geaendert === true,
    eigeneAenderung: frontmatterVon(inhalt).stimmung === 'gut',
  };
}

// W11: dieselbe Ergänzung im Stapel.
async function fuehreJournalStapelVor() {
  const root = bereich();
  const ziel = schreibe(root, 'Journal/2026-11-26.md', JOURNAL_EINTRAG);
  const stehtVorher = fs.existsSync(ziel);
  const rufe = journalKanaele(root);
  const spur = spionAufLesen(ziel);
  const ergebnis = await rufe('journals:ergaenzePropertiesBatch', {
    eintraege: [{ relPath: 'Journal/2026-11-26.md', properties: { stimmung: 'gut' } }],
  });
  vi.restoreAllMocks();
  const inhalt = lies(ziel);
  return {
    ziel,
    stehtVorher,
    spur,
    ergebnis,
    inhalt,
    ohneFehler: ergebnis.ok === true && ergebnis.geaendert === 1 && ergebnis.fehler === 0,
    eigeneAenderung: frontmatterVon(inhalt).stimmung === 'gut',
  };
}

// W12 am Buch: Buch-Ordner mit Buch-Datei und Begleitdatei (Aufbau wie
// `makeBook` in test/unit/books-angaben.test.js).
async function fuehreBuchVor() {
  const root = bereich();
  const bookDir = path.join(root, 'Reise');
  const ziel = schreibe(root, 'Reise/Reise.md', '---\ntitle: Alter Titel\n---\n\n# Reise\n');
  schreibe(
    root,
    `Reise/${BOOK_SETTINGS_FILENAME}`,
    `${JSON.stringify({ schemaVersion: 1, book: { file: 'Reise.md' }, chapters: [] }, null, 2)}\n`,
  );
  const stehtVorher = fs.existsSync(ziel);
  const spur = spionAufLesen(ziel);
  const ergebnis = await writeBookInfo(bookDir, { title: 'Neuer Titel' });
  vi.restoreAllMocks();
  const inhalt = lies(ziel);
  return {
    ziel,
    stehtVorher,
    spur,
    ergebnis,
    inhalt,
    ohneFehler: ergebnis.ok === true,
    eigeneAenderung: frontmatterVon(inhalt).title === 'Neuer Titel',
  };
}

// W12 am Regal: Regal-Ordner mit Regal-Datei und Begleitdatei (Aufbau wie
// `makeShelf` in test/unit/books-angaben.test.js).
async function fuehreRegalVor() {
  const root = bereich();
  const shelfDir = path.join(root, 'Bibliothek');
  const ziel = schreibe(
    root,
    'Bibliothek/Bibliothek.md',
    '---\ntitle: Alte Bibliothek\n---\n\n# Bibliothek\n',
  );
  schreibe(
    root,
    `Bibliothek/${SHELF_SETTINGS_FILENAME}`,
    `${JSON.stringify({ schemaVersion: 1, shelf: { file: 'Bibliothek.md' }, books: [] }, null, 2)}\n`,
  );
  const stehtVorher = fs.existsSync(ziel);
  const spur = spionAufLesen(ziel);
  const ergebnis = await writeShelfInfo(shelfDir, { title: 'Meine Bibliothek' });
  vi.restoreAllMocks();
  const inhalt = lies(ziel);
  return {
    ziel,
    stehtVorher,
    spur,
    ergebnis,
    inhalt,
    ohneFehler: ergebnis.ok === true,
    eigeneAenderung: frontmatterVon(inhalt).title === 'Meine Bibliothek',
  };
}

const WEGE = [
  // 4T-002879: W8 schreibt über den Baustein.
  ['W8, Verweise nachführen nach Umbenennung', fuehreVerweiseVor, true],
  // 4T-002879: W9 schreibt über den Baustein.
  ['W9, Teil-Zuordnung umstellen', fuehreTeilZuordnungVor, true],
  // 4T-002879: W10 und W11 schreiben über den Baustein; der erneute Versuch
  // liest die fremde Änderung und ergänzt an ihrem Stand.
  ['W10, Journal-Eintrag ergänzen', fuehreJournalVor, true],
  ['W11, Journal-Einträge im Stapel ergänzen', fuehreJournalStapelVor, true],
  // 4T-002879: W12 schreibt über den Baustein; der erneute Versuch liest die
  // fremde Änderung und setzt die Angaben an ihrem Stand.
  ['W12, Angaben des Buches', fuehreBuchVor, true],
  ['W12, Angaben des Regals', fuehreRegalVor, true],
];

for (const [name, fuehreVor, angeschlossen] of WEGE) {
  const verlustFall = angeschlossen ? it : it.fails;
  describe(`Verlust-Fall V5: ${name} (4T-002869, AK4)`, () => {
    it('Vorbereitung: Datei steht, Weg und Einschub laufen ohne Fehler', async () => {
      const v = await fuehreVor();
      expect(v.stehtVorher).toBe(true);
      // Der Weg läuft ohne Fehler durch, und seine eigene Änderung steht in
      // der Datei.
      expect(v.ohneFehler, JSON.stringify(v.ergebnis)).toBe(true);
      expect(v.eigeneAenderung, v.inhalt).toBe(true);
      // Der Einschub lag zwischen Lesen und Schreiben und ist auf der Platte
      // angekommen.
      expect(v.spur.nahtAufrufe).toBeGreaterThanOrEqual(1);
      expect(v.spur.eingeschoben).toBe(true);
      expect(v.spur.standNachEinschub).toContain(FREMD);
    });

    // `.fails` entfernt 4T-002879 je angeschlossenem Weg (Kopf-Kommentar).
    verlustFall(
      'die zwischen Lesen und Schreiben geschriebene Änderung ist danach noch in der Datei',
      async () => {
        const v = await fuehreVor();
        expect(v.inhalt).toContain(FREMD);
      },
    );
  });
}
