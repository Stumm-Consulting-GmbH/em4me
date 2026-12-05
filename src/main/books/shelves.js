// 4T-000867 (Epic 3E-000162): Datei-Ebene des Bücherregals — Erkennung eines
// Regal-Ordners, Zustands-Aufbau für den Renderer, Neuanlage und Zuordnung.
//
// Der Kern des Regal-Modells (Begleitdatei, Buch-Liste, Abgleich) liegt
// prozess-neutral in src/shared/books/shelf-core.js und bleibt unangetastet; hier
// kommt allein der Datei-Zugriff dazu. Electron-frei (nur node:fs und
// node:path), damit die Wege (Erkennen, Zustand aufbauen, Anlegen, Zuordnen)
// an echten Temp-Ordnern unit-testbar sind (Muster src/main/books/books.js);
// main.js verdrahtet sie mit Dialogen, App-Registry und IPC.
//
// Ob ein Unterordner ein Buch-Ordner ist, entscheidet die Buch-Erkennung aus
// books.js (Begleitdatei benennt eine Buch-Datei) — eine zweite Fassung wäre
// eine zweite Wahrheit über Buch-Ordner.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
// 4T-001276 (Epic 3E-000232, Befund B1): Ordner-Identität über die zentrale Auskunft.
const { pathCompareKey } = require('../../shared/platform.js');
// 4T-001899: Die Regal-Datei ist eine Markdown-Datei (angelegt als «Name.md»);
// ihr Anzeige-Name kommt aus der gemeinsamen Endungs-Erkennung.
const { fileLabelFromBasename } = require('../../shared/subpages.js');

const {
  SHELF_SETTINGS_FILENAME,
  emptyShelfContainer,
  parseShelfContainer,
  serializeShelfContainer,
  readShelfFileName,
  readBookList,
  setBookList,
  findShelfSettingsEntry,
  isShelfFileName,
  normalizeBookDirName,
  assignBook,
  unassignBook,
  diffBookDirs,
} = require('../../shared/books/shelf-core.js');
// Buch-Erkennung und Namens-Prüfung aus der Buch-Datei-Ebene: readBookSettings
// beantwortet „ist dieser Ordner ein Buch-Ordner?", sanitizeBookName gilt für
// Regal-Namen unverändert (dieselben Windows-Ordnernamen-Regeln).
//
// 4T-002946 (Weg W18): Finden, Lesen und der Begleitdatei-Weg im Platz der
// Schreib-Reihe kommen ebenfalls von dort, damit Buch und Regal denselben haben.
const {
  readBookSettings,
  sanitizeBookName,
  findeBegleitdatei,
  liesBegleitdatei,
  aendereBegleitdatei,
} = require('./books.js');
// 4T-002946 (Weg W18): Geschrieben wird verglichen, nur im Platz der Begleitdatei.
const { ersetzeVerglichen } = require('../documents/schreib-reihe');
// 4T-000868: Bausteine der Regal-Ansicht — Kapitel-Anzahl aus dem Kapitel-Baum
// des Buches, Titel/Autor/Beschreibung/Bild aus dem Frontmatter der
// Buch-Datei (dieselben Parser wie überall, keine zweite Fassung).
const {
  readBookFileName,
  readChapterTree,
  flattenChapters,
} = require('../../shared/books/book-core.js');
// 4T-001885 (Epic 3E-000189): Frontmatter-Auszug, Bild-Aufloesung und die
// eigenen Angaben — gemeinsam mit dem Buch, siehe den Kopf von angaben.js.
const {
  readFrontmatterExcerpt,
  titelbildAlsDaten,
  leseAngaben,
  schreibeAngaben,
} = require('./angaben.js');

// Endungs-Satz der Markdown-Dateien, identisch zu isMarkdownPath in main.js
// (bewusst nachgebildet statt importiert, Begründung in books.js).
const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdown', '.mkd']);

function isMarkdownName(name) {
  return MARKDOWN_EXTENSIONS.has(path.extname(String(name)).toLowerCase());
}

function shelfSettingsPathFor(shelfDir) {
  return path.join(shelfDir, SHELF_SETTINGS_FILENAME);
}

// Regal-Namens-Prüfung: identisch zur Buch-Namens-Prüfung.
const sanitizeShelfName = sanitizeBookName;

// --- Lesen der Begleitdatei --------------------------------------------------

// Liest und parst die Begleitdatei eines Ordners. Ergebnis:
//   { ok: true, container, settingsPath }
//   { ok: false, error: 'no-shelf' }  Ordner ohne Begleitdatei
//   { ok: false, error: 'invalid', detail }  Begleitdatei defekt oder ohne
//                                            benannte Regal-Datei
// Die Unterscheidung trägt die Meldung an den Anwender (Muster books.js).
async function readShelfSettings(shelfDir) {
  const settingsPath = await findeBegleitdatei(shelfDir, findShelfSettingsEntry);
  if (settingsPath === null) return { ok: false, error: 'no-shelf' };
  const gelesen = await liesBegleitdatei(settingsPath, parseShelfContainer);
  if (!gelesen.ok) return gelesen;
  return { ok: true, container: gelesen.container, settingsPath };
}

// --- Erkennung beim Datei-Öffnen ---------------------------------------------

// Ist diese Markdown-Datei die Regal-Datei ihres Ordners? Liefert den
// Regal-Ordner (absolut) oder null. Erkennung ohne Rückverweis: die
// Begleitdatei des Ordners benennt den Basenamen (Muster der Buch-Erkennung).
async function detectShelfDirFor(filePath) {
  if (typeof filePath !== 'string' || filePath === '') return null;
  if (!isMarkdownName(filePath)) return null;
  const absolute = path.resolve(filePath);
  const shelfDir = path.dirname(absolute);
  const settings = await readShelfSettings(shelfDir);
  if (!settings.ok) return null;
  return isShelfFileName(settings.container, path.basename(absolute)) ? shelfDir : null;
}

// --- Ordner-Bestand des Regal-Ordners ----------------------------------------

// Die Ordner-Namen der Buch-Ordner unmittelbar unter dem Regal-Ordner, in
// Datei-Bestands-Reihenfolge. Ein Unterordner zählt genau dann, wenn seine
// eigene Begleitdatei eine Buch-Datei benennt; gewöhnliche Unterordner und
// nicht lesbare Einträge werden übersprungen (Fehler-Isolation pro Knoten).
async function collectBookDirs(shelfDir) {
  let entries;
  try {
    entries = await fs.readdir(shelfDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const settings = await readBookSettings(path.join(shelfDir, entry.name));
    if (settings.ok) out.push(entry.name);
  }
  return out;
}

// 4T-000873 (Story 4S-000760, AK7): Der Buch-Ordner des Regals, in dem diese Datei
// liegt — Grundlage des strikten Routings (Variante R1): Jeder Griff in ein
// Buch verlaesst das Regal-Fenster und landet in der Buch-Applikation.
// Geprueft wird das ERSTE Pfad-Segment unter dem Regal-Ordner, weil die
// Hierarchie beim Regal endet: Ein Buch liegt unmittelbar darunter, tiefer
// liegen seine Kapitel. Dateien unmittelbar im Regal-Ordner (Regal-Datei,
// lose Notizen) liefern null und bleiben im Regal-Fenster.
async function bookDirContaining(shelfDir, filePath) {
  if (typeof shelfDir !== 'string' || typeof filePath !== 'string') return null;
  if (shelfDir === '' || filePath === '') return null;
  const root = path.resolve(shelfDir);
  const rel = path.relative(root, path.resolve(filePath));
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const teile = rel.split(path.sep);
  if (teile.length < 2) return null;
  const kandidat = path.join(root, teile[0]);
  const settings = await readBookSettings(kandidat);
  return settings.ok ? kandidat : null;
}

// 4T-002068 (Epic 3E-000344): Der Regal-Ordner, in dem ein Buch-Ordner
// unmittelbar liegt, oder null. Grundlage der Grenze des Titelbilds in den
// eigenen Angaben des Buches: Sie ist in jedem Fall der Regal-Ordner und bei
// einem Buch ohne Regal der Buch-Ordner (Entscheidung des Product Owners vom
// 2026-10-04, «Weg A»), damit die Auskunft im Einstellungs-Abschnitt dasselbe
// sagt wie die Regal-Ansicht. Ein Buch liegt immer unmittelbar unter seinem
// Regal-Ordner (Hierarchie endet beim Regal), erkannt an der Begleitdatei des
// Eltern-Ordners wie beim Öffnen eines Regals; eine defekte Begleitdatei zählt
// nicht als Regal, dann gilt die engere Grenze.
async function shelfDirOfBook(bookDir) {
  if (typeof bookDir !== 'string' || bookDir === '') return null;
  const parent = path.dirname(path.resolve(bookDir));
  const settings = await readShelfSettings(parent);
  return settings.ok ? parent : null;
}

// --- Zustand des aktiven Regals ----------------------------------------------

// Baut den Zustand eines Regal-Ordners für den Renderer auf (Vertrag der
// Preload-API `shelves`): Regal-Ordner, Basename der Regal-Datei, zugeordnete
// Bücher in Listen-Reihenfolge sowie der Abgleich mit dem Ordner-Bestand
// (nicht zugeordnet, fehlend). Fehler-Kennungen wie bei readShelfSettings.
async function buildShelfState(shelfDir) {
  const settings = await readShelfSettings(shelfDir);
  if (!settings.ok) return settings;
  const shelfFileName = readShelfFileName(settings.container);
  const assigned = readBookList(settings.container);
  const bookDirNames = await collectBookDirs(shelfDir);
  const { unassigned, missing } = diffBookDirs(assigned, bookDirNames);
  return {
    ok: true,
    state: {
      shelfDir: path.resolve(shelfDir),
      shelfFileName,
      books: assigned,
      unassigned,
      missing,
    },
  };
}

// Existiert die benannte Regal-Datei tatsächlich? Ein Regal ohne seine
// Regal-Datei bleibt ein Regal (die Zuordnung steht in der Begleitdatei), es
// gibt aber nichts als Reiter zu öffnen (Muster bookFileExists).
async function shelfFileExists(shelfDir, shelfFileName) {
  if (!shelfFileName) return false;
  try {
    const stat = await fs.stat(path.join(shelfDir, shelfFileName));
    return stat.isFile();
  } catch {
    return false;
  }
}

// --- Neuanlage ---------------------------------------------------------------

// Legt ein neues Regal an: Ordner `<Name>` im Eltern-Ordner, darin die leere
// Regal-Datei `<Name>.md` und die Begleitdatei, die sie benennt. Ergebnis:
//   { ok: true, shelfDir, shelfFileName, shelfFilePath }
//   { ok: false, error: 'invalid-name' | 'exists' | 'failed', detail }
// Ein bestehender Ordner wird nie überschrieben ('exists'); die Regal-Datei
// entsteht exklusiv (flag 'wx'), damit eine gleichnamige Bestands-Datei
// unangetastet bleibt (Muster createBook).
async function createShelf(parentDir, rawName) {
  if (typeof parentDir !== 'string' || parentDir === '') {
    return { ok: false, error: 'failed', detail: 'kein Eltern-Ordner' };
  }
  const name = sanitizeShelfName(rawName);
  if (name === null) return { ok: false, error: 'invalid-name' };
  const shelfDir = path.join(path.resolve(parentDir), name);
  const shelfFileName = `${name}.md`;
  const shelfFilePath = path.join(shelfDir, shelfFileName);
  try {
    // mkdir ohne recursive: ein bestehender Ordner meldet EEXIST, statt
    // still übernommen zu werden.
    await fs.mkdir(shelfDir);
  } catch (err) {
    if (err && err.code === 'EEXIST') return { ok: false, error: 'exists' };
    return { ok: false, error: 'failed', detail: err && err.message ? err.message : String(err) };
  }
  try {
    await fs.writeFile(shelfFilePath, '', { encoding: 'utf8', flag: 'wx' });
    const container = emptyShelfContainer(shelfFileName);
    await fs.writeFile(shelfSettingsPathFor(shelfDir), serializeShelfContainer(container), {
      encoding: 'utf8',
      flag: 'wx',
    });
  } catch (err) {
    return { ok: false, error: 'failed', detail: err && err.message ? err.message : String(err) };
  }
  return { ok: true, shelfDir, shelfFileName, shelfFilePath };
}

// --- Zuordnung (Story 4S-000760, AK4) -------------------------------------------

// Schreibt den Container zurück. Bewusst ohne Zwischendatei (Begründung in
// books.js: eine halb geschriebene Datei fiele beim nächsten Lesen als
// 'invalid' auf, statt still eine falsche Zuordnung zu behaupten).
//
// 4T-002946 (Weg W18): Geschrieben wird verglichen mit `erwartet`, dem im selben
// Platz gelesenen Rohstand, und nur im gehaltenen Platz der Begleitdatei; der
// Weg liefert den Ausgang von `ersetzeVerglichen`, statt zu werfen.
async function writeShelfSettings(settingsPath, container, erwartet) {
  return ersetzeVerglichen(settingsPath, serializeShelfContainer(container), { erwartet });
}

// 4T-002946 (Weg W18): Begleitdatei-Weg des Regals nach dem Muster des Buches
// (aendereBegleitdatei in books.js): finden über das Verzeichnis, im Platz
// lesen, ändern und verglichen schreiben, bei einem Zusammenstoß am frischen
// Stand erneut. Zu den Fehlern kommen `collision` und `busy`.
async function aendereRegalBehaelter(shelfDir, aendere) {
  const settingsPath = await findeBegleitdatei(shelfDir, findShelfSettingsEntry);
  if (settingsPath === null) return { ok: false, error: 'no-shelf' };
  return aendereBegleitdatei(settingsPath, {
    parse: parseShelfContainer,
    schreibe: writeShelfSettings,
    aendere: async (container) => {
      const ergebnis = await aendere(container);
      return { schreiben: ergebnis.ok === true, ergebnis };
    },
  });
}

// Ordnet einen Buch-Ordner dem Regal zu. Zugeordnet wird nur, was tatsächlich
// ein Buch-Ordner unmittelbar unter dem Regal ist. Ergebnis:
//   { ok: true, books }
//   { ok: false, error: 'no-shelf' | 'invalid' | 'invalid-name' |
//                       'unknown-dir' | 'not-a-book' | 'duplicate-book' |
//                       'write-failed', detail? }
//
// 4T-002946 (Weg W18): Die Prüfungen lesen höchstens (fs.stat, Buch-Erkennung)
// und laufen bei einem Zusammenstoß mit der Zuordnung am frischen Stand erneut.
async function assignBookDir(shelfDir, rawDirName) {
  return aendereRegalBehaelter(shelfDir, (container) =>
    planeBuchZuordnung(shelfDir, container, rawDirName),
  );
}

// Prüft den Buch-Ordner und ordnet ihn im übergebenen Behälter zu; nur bei
// `ok: true` ist der Behälter geändert.
async function planeBuchZuordnung(shelfDir, container, rawDirName) {
  const dirName = normalizeBookDirName(rawDirName);
  if (dirName === null) return { ok: false, error: 'invalid-name' };
  const target = path.join(path.resolve(shelfDir), dirName);
  try {
    if (!(await fs.stat(target)).isDirectory()) return { ok: false, error: 'unknown-dir' };
  } catch {
    return { ok: false, error: 'unknown-dir' };
  }
  const book = await readBookSettings(target);
  if (!book.ok) return { ok: false, error: 'not-a-book' };
  const result = assignBook(readBookList(container), dirName);
  if (!result.ok) return { ok: false, error: result.error };
  setBookList(container, result.books);
  return { ok: true, books: result.books };
}

// Löst die Zuordnung eines Buches. Der Buch-Ordner samt Inhalt bleibt
// unberührt; das Buch erscheint anschließend als «nicht zugeordnet». Bewusst
// ohne Ordner-Prüfung: auch die Zuordnung eines fehlenden Ordners (Eintrag
// unter `missing`) lässt sich lösen — das ist der Heilungs-Weg. Ergebnis:
//   { ok: true, books }
//   { ok: false, error: 'no-shelf' | 'invalid' | 'invalid-name' |
//                       'unknown-book' | 'write-failed', detail? }
//
// 4T-002946 (Weg W18): Im Platz der Begleitdatei, bei einem Zusammenstoß am
// frischen Stand erneut.
async function unassignBookDir(shelfDir, rawDirName) {
  return aendereRegalBehaelter(shelfDir, (container) => {
    const result = unassignBook(readBookList(container), rawDirName);
    if (!result.ok) return { ok: false, error: result.error };
    setBookList(container, result.books);
    return { ok: true, books: result.books };
  });
}

// --- Ansichts-Daten (4T-000868, Story 4S-000761) ----------------------------------

// Frontmatter-Auszug und Bild-Aufloesung liegen seit 4T-001885 (Epic 3E-000189)
// in angaben.js: Der Einstellungs-Abschnitt von Buch und Regal braucht denselben
// Zugriff, und books.js darf dieses Modul hier nicht laden (Zyklus). Der Auszug
// bleibt unten exportiert, damit die Gefaess-Liste ihren Titel unveraendert ueber
// denselben Weg bekommt.

// Ansichts-Eintrag eines Buch-Ordners: Titel (Frontmatter-Titel der
// Buch-Datei, sonst Ordner-Name), Autor, Beschreibung, Titelbild und
// Kapitel-Anzahl aus der Begleitdatei.
//
// 4T-002068 (Epic 3E-000344): Das Titelbild kommt als Daten-Adresse
// (`imageData`) statt als Pfad, den die Ansicht zur Datei-Adresse machte: Das
// Anzeige-Fenster lädt Bilder allein aus Daten-Adressen. Grenze ist der
// Regal-Ordner (Entscheidung des Product Owners vom 2026-10-04, «Weg A»);
// außerhalb, mit fremder Endung, über 20 MB oder fehlend bleibt `imageData`
// null, und die Ansicht zeigt die Platzhalter-Kachel.
async function buildBookEntry(shelfDir, dirName, assigned) {
  const bookDir = path.join(path.resolve(shelfDir), dirName);
  const entry = {
    dirName,
    bookDir,
    assigned,
    missing: false,
    title: dirName,
    author: null,
    description: null,
    imageData: null,
    chapters: 0,
  };
  const settings = await readBookSettings(bookDir);
  if (!settings.ok) return entry;
  entry.chapters = flattenChapters(readChapterTree(settings.container)).length;
  const bookFileName = readBookFileName(settings.container);
  if (bookFileName === null) return entry;
  const bookFilePath = path.join(bookDir, bookFileName);
  const excerpt = await readFrontmatterExcerpt(bookFilePath);
  if (excerpt.title !== null) entry.title = excerpt.title;
  entry.author = excerpt.author;
  entry.description = excerpt.description;
  entry.imageData = await titelbildAlsDaten(bookFilePath, excerpt.cover, path.resolve(shelfDir));
  return entry;
}

// Baut die Daten der Regal-Ansicht (Vertrag der Preload-API
// `shelves.getViewData`): Regal-Kopf (Titel aus dem Frontmatter der
// Regal-Datei, sonst deren Basename ohne Endung) plus je Buch die
// Anzeige-Angaben der beiden Darstellungen. Zugeordnete Bücher in
// Listen-Reihenfolge, nicht zugeordnete in Bestands-Reihenfolge, fehlende
// Zuordnungen als eigene Marker-Einträge. Fehler-Kennungen wie bei
// readShelfSettings.
async function buildShelfViewData(shelfDir) {
  const state = await buildShelfState(shelfDir);
  if (!state.ok) return state;
  const { shelfFileName, books, unassigned, missing } = state.state;
  const root = state.state.shelfDir;
  const missingKeys = new Set(missing.map((name) => pathCompareKey(name)));
  const shelfExcerpt =
    shelfFileName === null
      ? { title: null }
      : await readFrontmatterExcerpt(path.join(root, shelfFileName));
  const shelfTitle =
    shelfExcerpt.title !== null
      ? shelfExcerpt.title
      : shelfFileName !== null
        ? fileLabelFromBasename(shelfFileName)
        : path.basename(root);
  const assignedEntries = [];
  for (const dirName of books) {
    if (missingKeys.has(pathCompareKey(dirName))) {
      assignedEntries.push({
        dirName,
        bookDir: path.join(root, dirName),
        assigned: true,
        missing: true,
        title: dirName,
        author: null,
        description: null,
        imageData: null,
        chapters: 0,
      });
    } else {
      assignedEntries.push(await buildBookEntry(root, dirName, true));
    }
  }
  const unassignedEntries = [];
  for (const dirName of unassigned) {
    unassignedEntries.push(await buildBookEntry(root, dirName, false));
  }
  return {
    ok: true,
    view: {
      shelfDir: root,
      shelfFileName,
      shelfTitle,
      books: assignedEntries,
      unassigned: unassignedEntries,
    },
  };
}

// --- 4T-001885 (Epic 3E-000189): Die eigenen Angaben des Regals ----------------
//
// Strukturgleich zum Buch (books.js, readBookInfo/writeBookInfo): Die
// Begleitdatei sagt, welche Datei des Ordners die Regal-Datei ist, und deren
// Frontmatter traegt die Angaben. `shelfDir` kommt mit zurueck, weil der
// Einstellungs-Abschnitt ihn als Schluessel der Darstellungs-Ablage braucht.

async function readShelfInfo(shelfDir) {
  const settings = await readShelfSettings(shelfDir);
  if (!settings.ok) return { ok: false, error: settings.error };
  const fileName = readShelfFileName(settings.container);
  if (fileName === null) return { ok: false, error: 'invalid' };
  const angaben = await leseAngaben(shelfDir, fileName);
  return { ...angaben, shelfDir: path.resolve(shelfDir) };
}

async function writeShelfInfo(shelfDir, werte) {
  const settings = await readShelfSettings(shelfDir);
  if (!settings.ok) return { ok: false, error: settings.error };
  const fileName = readShelfFileName(settings.container);
  if (fileName === null) return { ok: false, error: 'invalid' };
  return schreibeAngaben(shelfDir, fileName, werte);
}

module.exports = {
  SHELF_SETTINGS_FILENAME,
  shelfSettingsPathFor,
  sanitizeShelfName,
  readShelfSettings,
  // Eigene Angaben des Regals (4T-001885).
  readShelfInfo,
  writeShelfInfo,
  detectShelfDirFor,
  collectBookDirs,
  bookDirContaining,
  shelfDirOfBook,
  buildShelfState,
  buildShelfViewData,
  // 4T-001598 (Epic 3E-000191): Der Titel-Auszug ist ab hier der Titel-Weg auch
  // fuer die Gefaess-Liste. Exportiert statt nachgebaut, damit ein Buch dort
  // denselben Titel traegt wie in der Regal-Ansicht.
  readFrontmatterExcerpt,
  shelfFileExists,
  createShelf,
  writeShelfSettings,
  assignBookDir,
  unassignBookDir,
};
