// 4T-002946 (Weg W18): Die Struktur von Buch und Regal schreibt im Platz der
// Begleitdatei, verglichen mit dem gelesenen Stand, und wendet die Änderung bei
// einem Zusammenstoß am frischen Stand erneut an, höchstens dreimal. Geprüft
// wird je Schreiber (Begleitdatei des Buches, Begleitdatei des Regals):
//   - eine einmal eingeschobene fremde Änderung zwischen Lesen und Schreiben:
//     danach stehen beide Änderungen in der Datei;
//   - dreimal eingeschoben: `collision`, die eingeschobene Änderung bleibt;
//   - belegte Schreib-Sperre: `busy`, nichts geschrieben;
//   - Abweisung durch den Schutz der Definition: `write-failed` mit dem Code
//     des Urteils (beim Buch auch der Rückfall `defineNichtErlaubt`), nichts
//     geschrieben.
// Dazu das Anlegen eines Kapitels (die Kapitel-Datei entsteht genau einmal,
// auch wenn das Einhängen wiederholt wird), das Nachführen nach dem Umbenennen
// und der echte Definitions-Schutz, der eine Begleitdatei nicht als Definition
// einer Datenbank liest.
//
// **Einschub** über einen Spion auf `node:fs/promises.readFile`, den der Weg
// zum Lesen der Begleitdatei ruft; der Vergleich des Bausteins liest über einen
// eigenen Griff und sieht die fremde Fassung deshalb. Spion, Sperr-Fassung und
// Weg brauchen dasselbe Modul-Objekt; deshalb kommen alle Module über `require`
// aus einem Modul-Graphen (Muster test/unit/books-angaben.test.js).
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fsp = require('node:fs/promises');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const books = require('../../src/main/books/books.js');
const shelves = require('../../src/main/books/shelves.js');
const bookCore = require('../../src/shared/books/book-core.js');
const shelfCore = require('../../src/shared/books/shelf-core.js');
const { erzeugeDefinitionsSchutz } = require('../../src/main/database/definitions-schutz.js');

const { BOOK_SETTINGS_FILENAME } = bookCore;
const { SHELF_SETTINGS_FILENAME } = shelfCore;

let tmpDirs = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await vi.waitFor(() => expect(reihe._tafelGroesse()).toBe(0), { timeout: 2000, interval: 5 });
  reihe._ruecksetzenFuerPruefungen();
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs = [];
});

function ordner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-w18-'));
  tmpDirs.push(dir);
  return dir;
}

function schreibeJson(datei, wert) {
  fs.writeFileSync(datei, `${JSON.stringify(wert, null, 2)}\n`, 'utf8');
}

// Buch-Ordner mit Buch-Datei, Kapitel-Dateien und Begleitdatei, die sie führt.
function buch(root, name, kapitel) {
  const bookDir = path.join(root, name);
  fs.mkdirSync(bookDir, { recursive: true });
  fs.writeFileSync(path.join(bookDir, `${name}.md`), '', 'utf8');
  for (const datei of kapitel) fs.writeFileSync(path.join(bookDir, datei), '', 'utf8');
  schreibeJson(path.join(bookDir, BOOK_SETTINGS_FILENAME), {
    schemaVersion: 1,
    book: { file: `${name}.md` },
    chapters: kapitel.map((p) => ({ path: p, children: [] })),
  });
  return bookDir;
}

// Regal-Ordner mit Regal-Datei, Begleitdatei und je Name einem Buch-Ordner.
function regal(root, name, buecher) {
  const shelfDir = path.join(root, name);
  fs.mkdirSync(shelfDir, { recursive: true });
  fs.writeFileSync(path.join(shelfDir, `${name}.md`), '', 'utf8');
  schreibeJson(path.join(shelfDir, SHELF_SETTINGS_FILENAME), {
    schemaVersion: 1,
    shelf: { file: `${name}.md` },
    books: [],
  });
  for (const b of buecher) buch(shelfDir, b, []);
  return shelfDir;
}

function kapitelPfade(bookDir) {
  const raw = fs.readFileSync(path.join(bookDir, BOOK_SETTINGS_FILENAME), 'utf8');
  const parsed = bookCore.parseBookContainer(raw);
  return bookCore.flattenChapters(bookCore.readChapterTree(parsed.container)).map((k) => k.path);
}

function regalBuecher(shelfDir) {
  const raw = fs.readFileSync(path.join(shelfDir, SHELF_SETTINGS_FILENAME), 'utf8');
  return shelfCore.readBookList(shelfCore.parseShelfContainer(raw).container);
}

// Fremder Schreiber des Buches: hängt ein Kapitel ans Ende der obersten Ebene.
function fremdesKapitel(settingsPath, kapitel) {
  const parsed = bookCore.parseBookContainer(fs.readFileSync(settingsPath, 'utf8'));
  const tree = bookCore.insertChapter(
    bookCore.readChapterTree(parsed.container),
    kapitel,
    null,
    -1,
  );
  bookCore.setChapterTree(parsed.container, tree.tree);
  fs.writeFileSync(settingsPath, bookCore.serializeBookContainer(parsed.container), 'utf8');
}

// Fremder Schreiber des Regals: ordnet ein Buch zu.
function fremdeZuordnung(settingsPath, dirName) {
  const parsed = shelfCore.parseShelfContainer(fs.readFileSync(settingsPath, 'utf8'));
  const result = shelfCore.assignBook(shelfCore.readBookList(parsed.container), dirName);
  shelfCore.setBookList(parsed.container, result.books);
  fs.writeFileSync(settingsPath, shelfCore.serializeShelfContainer(parsed.container), 'utf8');
}

// Spion auf das Lesen der Begleitdatei. `einschub(n)` läuft nach dem n-ten
// Lesen der Datei, nach dem echten Lesen und vor der Rückgabe; geliefert wird
// der Zähler der Lese-Vorgänge.
function spioniereLesen(settingsPath, einschub) {
  const zaehler = { lesen: 0 };
  const echtesLesen = fsp.readFile;
  vi.spyOn(fsp, 'readFile').mockImplementation(async (p, ...rest) => {
    const inhalt = await echtesLesen(p, ...rest);
    if (path.resolve(String(p)) === path.resolve(settingsPath)) {
      zaehler.lesen += 1;
      einschub(zaehler.lesen);
    }
    return inhalt;
  });
  return zaehler;
}

describe('Begleitdatei des Buches: Platz, Vergleich und erneuter Versuch (4T-002946)', () => {
  it('eine eingeschobene Änderung bleibt, die eigene kommt am frischen Stand dazu', async () => {
    const bookDir = buch(ordner(), 'Reise', ['a.md']);
    const settingsPath = path.join(bookDir, BOOK_SETTINGS_FILENAME);
    fs.writeFileSync(path.join(bookDir, 'b.md'), '', 'utf8');
    const zaehler = spioniereLesen(settingsPath, (n) => {
      if (n === 1) fremdesKapitel(settingsPath, 'fremd.md');
    });

    const ergebnis = await books.applyTreeOp(bookDir, {
      type: 'insert',
      path: 'b.md',
      parentPath: null,
      index: null,
    });

    expect(ergebnis).toEqual({ ok: true, changed: true });
    expect(zaehler.lesen).toBe(2);
    expect(kapitelPfade(bookDir)).toEqual(['a.md', 'fremd.md', 'b.md']);
  });

  it('dreimal eingeschoben: «collision», die eingeschobene Änderung bleibt', async () => {
    const bookDir = buch(ordner(), 'Reise', ['a.md']);
    const settingsPath = path.join(bookDir, BOOK_SETTINGS_FILENAME);
    const zaehler = spioniereLesen(settingsPath, (n) => fremdesKapitel(settingsPath, `f${n}.md`));

    const ergebnis = await books.applyTreeOp(bookDir, { type: 'remove', path: 'a.md' });

    expect(ergebnis).toEqual({ ok: false, error: 'collision' });
    expect(zaehler.lesen).toBe(3);
    expect(kapitelPfade(bookDir)).toEqual(['a.md', 'f1.md', 'f2.md', 'f3.md']);
  });

  it('belegte Schreib-Sperre: «busy», die Begleitdatei bleibt unverändert', async () => {
    const bookDir = buch(ordner(), 'Reise', ['a.md']);
    const settingsPath = path.join(bookDir, BOOK_SETTINGS_FILENAME);
    const vorher = fs.readFileSync(settingsPath, 'utf8');
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });

    expect(await books.applyTreeOp(bookDir, { type: 'remove', path: 'a.md' })).toEqual({
      ok: false,
      error: 'busy',
    });
    expect(fs.readFileSync(settingsPath, 'utf8')).toBe(vorher);
  });

  it('Begleitdatei nicht in UTF-8: «keinUtf8», ihre Bytes bleiben (4T-003456)', async () => {
    const bookDir = buch(ordner(), 'Reise', ['a.md']);
    const settingsPath = path.join(bookDir, BOOK_SETTINGS_FILENAME);
    const text = fs.readFileSync(settingsPath, 'utf8').replace('Reise.md', 'Öl.md');
    const bytes = Buffer.from(text, 'latin1');
    fs.writeFileSync(settingsPath, bytes);

    expect(await books.applyTreeOp(bookDir, { type: 'remove', path: 'a.md' })).toEqual({
      ok: false,
      error: 'keinUtf8',
    });
    expect(fs.readFileSync(settingsPath).equals(bytes)).toBe(true);
  });

  it('neues Kapitel: die Datei entsteht einmal, das Einhängen läuft am frischen Stand erneut', async () => {
    const bookDir = buch(ordner(), 'Reise', ['a.md']);
    const settingsPath = path.join(bookDir, BOOK_SETTINGS_FILENAME);
    // Lesen 1 ist die Prüfung vor dem Anlegen, Lesen 2 der erste Plan; der
    // Einschub danach erzwingt den zweiten Plan.
    const zaehler = spioniereLesen(settingsPath, (n) => {
      if (n === 2) fremdesKapitel(settingsPath, 'fremd.md');
    });
    const anlegen = vi.spyOn(fsp, 'writeFile');

    const ergebnis = await books.createChapter(bookDir, null, 'Neu');

    expect(ergebnis).toEqual({ ok: true, relPath: 'Neu.md', path: path.join(bookDir, 'Neu.md') });
    expect(zaehler.lesen).toBe(3);
    const ziel = path.resolve(bookDir, 'Neu.md');
    expect(anlegen.mock.calls.filter(([p]) => path.resolve(String(p)) === ziel)).toHaveLength(1);
    expect(kapitelPfade(bookDir)).toEqual(['a.md', 'fremd.md', 'Neu.md']);
  });

  it('Nachführen nach dem Umbenennen: die eingeschobene Änderung bleibt erhalten', async () => {
    const bookDir = buch(ordner(), 'Reise', ['a.md']);
    const settingsPath = path.join(bookDir, BOOK_SETTINGS_FILENAME);
    // Die Aufwärts-Suche liest einmal vor dem Platz; der Einschub folgt dem
    // ersten Lesen im Platz.
    const zaehler = spioniereLesen(settingsPath, (n) => {
      if (n === 2) fremdesKapitel(settingsPath, 'fremd.md');
    });

    const ergebnis = await books.followChapterFileMove(
      path.join(bookDir, 'a.md'),
      path.join(bookDir, 'b.md'),
    );

    expect(ergebnis).toMatchObject({
      ok: true,
      changed: true,
      oldRelPath: 'a.md',
      newRelPath: 'b.md',
    });
    expect(zaehler.lesen).toBe(3);
    expect(kapitelPfade(bookDir)).toEqual(['b.md', 'fremd.md']);
  });

  it('echter Definitions-Schutz: die Begleitdatei trägt keine Definition und wird geschrieben', async () => {
    const root = ordner();
    const bookDir = buch(root, 'Reise', ['a.md']);
    const urteile = [];
    const schutz = erzeugeDefinitionsSchutz({
      tabellenSicht: () => ({ status: 'ready', meta: { wurzel: root } }),
      rechteFuer: async () => {
        throw new Error('Rechte dürfen für eine Begleitdatei nicht gefragt werden');
      },
      erweiterungAktiv: () => true,
    });
    reihe.setzeDefinitionsPruefung(async (frage) => {
      const urteil = await schutz(frage);
      urteile.push(urteil);
      return urteil;
    });

    expect(await books.applyTreeOp(bookDir, { type: 'remove', path: 'a.md' })).toEqual({
      ok: true,
      changed: true,
    });
    expect(urteile).toEqual([{ abgewiesen: false, lage: 'keineDefinition' }]);
    expect(kapitelPfade(bookDir)).toEqual([]);
  });

  it('Abweisung durch den Schutz der Definition: «write-failed» mit dem Code, die Begleitdatei bleibt unverändert', async () => {
    const bookDir = buch(ordner(), 'Reise', ['a.md']);
    const settingsPath = path.join(bookDir, BOOK_SETTINGS_FILENAME);
    const vorher = fs.readFileSync(settingsPath, 'utf8');
    reihe.setzeDefinitionsPruefung(async () => ({ abgewiesen: true, code: 'x' }));

    expect(await books.applyTreeOp(bookDir, { type: 'remove', path: 'a.md' })).toEqual({
      ok: false,
      error: 'write-failed',
      detail: 'x',
    });
    expect(fs.readFileSync(settingsPath, 'utf8')).toBe(vorher);

    // Ohne Code im Urteil der Rückfall.
    reihe.setzeDefinitionsPruefung(async () => ({ abgewiesen: true }));
    expect(await books.applyTreeOp(bookDir, { type: 'remove', path: 'a.md' })).toEqual({
      ok: false,
      error: 'write-failed',
      detail: 'defineNichtErlaubt',
    });
    expect(fs.readFileSync(settingsPath, 'utf8')).toBe(vorher);
  });
});

describe('Begleitdatei des Regals: Platz, Vergleich und erneuter Versuch (4T-002946)', () => {
  it('eine eingeschobene Zuordnung bleibt, die eigene kommt am frischen Stand dazu', async () => {
    const shelfDir = regal(ordner(), 'Bibliothek', ['Alpha', 'Beta']);
    const settingsPath = path.join(shelfDir, SHELF_SETTINGS_FILENAME);
    const zaehler = spioniereLesen(settingsPath, (n) => {
      if (n === 1) fremdeZuordnung(settingsPath, 'Beta');
    });

    const ergebnis = await shelves.assignBookDir(shelfDir, 'Alpha');

    expect(ergebnis).toEqual({ ok: true, books: ['Beta', 'Alpha'] });
    expect(zaehler.lesen).toBe(2);
    expect(regalBuecher(shelfDir)).toEqual(['Beta', 'Alpha']);
  });

  it('dreimal eingeschoben: «collision», die eingeschobene Zuordnung bleibt', async () => {
    const shelfDir = regal(ordner(), 'Bibliothek', ['Alpha', 'B1', 'B2', 'B3']);
    const settingsPath = path.join(shelfDir, SHELF_SETTINGS_FILENAME);
    const zaehler = spioniereLesen(settingsPath, (n) => fremdeZuordnung(settingsPath, `B${n}`));

    const ergebnis = await shelves.assignBookDir(shelfDir, 'Alpha');

    expect(ergebnis).toEqual({ ok: false, error: 'collision' });
    expect(zaehler.lesen).toBe(3);
    expect(regalBuecher(shelfDir)).toEqual(['B1', 'B2', 'B3']);
  });

  it('belegte Schreib-Sperre: «busy», die Begleitdatei bleibt unverändert', async () => {
    const shelfDir = regal(ordner(), 'Bibliothek', ['Alpha']);
    const settingsPath = path.join(shelfDir, SHELF_SETTINGS_FILENAME);
    fremdeZuordnung(settingsPath, 'Alpha');
    const vorher = fs.readFileSync(settingsPath, 'utf8');
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });

    expect(await shelves.unassignBookDir(shelfDir, 'Alpha')).toEqual({ ok: false, error: 'busy' });
    expect(fs.readFileSync(settingsPath, 'utf8')).toBe(vorher);
  });

  it('Abweisung durch den Schutz der Definition: «write-failed» mit dem Code, die Begleitdatei bleibt unverändert', async () => {
    const shelfDir = regal(ordner(), 'Bibliothek', ['Alpha']);
    const settingsPath = path.join(shelfDir, SHELF_SETTINGS_FILENAME);
    const vorher = fs.readFileSync(settingsPath, 'utf8');
    reihe.setzeDefinitionsPruefung(async () => ({ abgewiesen: true, code: 'x' }));

    expect(await shelves.assignBookDir(shelfDir, 'Alpha')).toEqual({
      ok: false,
      error: 'write-failed',
      detail: 'x',
    });
    expect(fs.readFileSync(settingsPath, 'utf8')).toBe(vorher);
  });
});
