// 4T-002769 (Epic 3E-000269): Ein Datenbank-Bereich in einem temporären
// Ordner für die Prüfdateien des Paket-Ausgebens, samt einer Sicht, die der
// Index aus ihm bilden würde.
//
// **Die Sicht entsteht am echten Verzeichnis-Scan des Index**
// (`collectMarkdownFiles`), nicht aus einer Hand-Liste: So stehen in ihr genau
// die Dateien, die der Bereich dem Index zeigt, auch Bereichs-Dateien,
// Begleitdateien und Zwischendateien mit führendem Punkt. Die Marken der
// Datenbank liest sie mit derselben Funktion wie der Index
// (`datenbankMarken`); übrige Dateien stehen in der Namens-Zuordnung wie dort.
//
// Der Bereich trägt beide Ablage-Formen: `Library` in der Tabellen-Form,
// geteilt in ein Folge-Segment, `Personen` in der Kartei-Form mit zwei
// Karteikarten. `Loans` verweist auf beide.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { collectMarkdownFiles } from '../../src/main/index/scan.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { datenbankMarken } from '../../src/shared/database/behaelter.js';

let ordner = [];

/** Räumt alle angelegten Bereiche ab; aus `afterEach` zu rufen. */
export function raeumeAuf() {
  for (const dir of ordner) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  ordner = [];
}

/** Ein leerer Bereich. */
export function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-'));
  ordner.push(wurzel);
  return wurzel;
}

/** Legt eine Datei an, samt Ordnern; Zeilen werden mit LF verbunden. */
export function lege(wurzel, relativ, inhalt) {
  const pfad = path.join(wurzel, ...relativ.split('/'));
  fs.mkdirSync(path.dirname(pfad), { recursive: true });
  fs.writeFileSync(pfad, Array.isArray(inhalt) ? inhalt.join('\n') : inhalt);
  return pfad;
}

/** Ein Datensatz der Tabellen-Form. */
export function datensatz(id, ...zellen) {
  return [`|- id="${id}"`, ...zellen.map((z) => (z === '' ? '|' : `| ${z}`))];
}

/** Ein Dateizugriff, der nur lesen kann. */
export const NUR_LESEN = Object.freeze({
  readFile: (...args) => fs.promises.readFile(...args),
  stat: (...args) => fs.promises.stat(...args),
});

export const STECKBRIEF = [
  '---',
  'db-database:',
  '  name: Library',
  '  schemaVersion: "1.0"',
  '  roles:',
  '    librarian: all',
  '    assistant:',
  '      Library: [update]',
  '  defaultRole: assistant',
  '  users:',
  '    anna: librarian # Leitung',
  '    vera: assistant',
  '---',
  '',
  '# Library Database',
  '',
].join('\n');

export const LIBRARY_KOPF = [
  '---',
  'title: Library',
  'doc-part: v1|1|Library',
  'db-table:',
  '  fields:',
  '    - name: title',
  '      required: true',
  '    - name: pages',
  '      type: number',
  '  key: title',
  '  lastId: 3',
  '---',
  '',
  '# Library',
  '',
  '```perspective-records',
  ...datensatz('r-00001', 'Solaris', '224'),
  ...datensatz('r-00002', 'Dune', '412'),
  '',
].join('\n');

export const LIBRARY_SEGMENT = [
  '---',
  'doc-part: v1|2|Library',
  '---',
  ...datensatz('r-00003', 'Neuromancer', '271'),
  '',
  '```',
  '',
].join('\n');

export const LOANS = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: book',
  '      type: record',
  '      options:',
  '        table: Library',
  '    - name: person',
  '      type: record',
  '      options:',
  '        table: Personen',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  ...datensatz('r-00001', 'r-00001', 'Ada'),
  '```',
  '',
].join('\n');

export const PERSONEN_KOPF = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: name',
  '      required: true',
  '    - name: ort',
  '  key: name',
  '  lastId: 2',
  '---',
  '',
  '# Personen',
  '',
].join('\n');

const karte = (id, name, ort) =>
  ['---', `db-record: ${id}`, `name: ${name}`, `ort: ${ort}`, '---', '', `# ${name}`, ''].join(
    '\n',
  );

/** Ein PNG-Kopf als Bild-Datei; der Inhalt muss kein ganzes Bild sein. */
export const BILD = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2]);

/**
 * Der Bereich der Bibliothek: Datenbank-Dateien, weitere Dokumente und Bilder
 * und alle Arten von Betriebs-Dateien.
 *
 * @param {{zweiterSteckbrief?: boolean}} [optionen] Ein zweiter Steckbrief mit
 *   Zuordnung im Ordner `Zz Archiv`; seit Etappe 3 weist das Sammeln einen
 *   solchen Bereich ab, darum nur auf Verlangen.
 * @returns {{wurzel: string, pfade: Record<string, string>}} `pfade` nach
 *   Rolle, absolut.
 */
export function bibliothek({ zweiterSteckbrief = false } = {}) {
  const wurzel = bereich();
  const pfade = {
    steckbrief: lege(wurzel, 'Library Database.md', STECKBRIEF),
    library: lege(wurzel, 'Library.md', LIBRARY_KOPF),
    segment: lege(wurzel, 'Library•part-00002.md', LIBRARY_SEGMENT),
    loans: lege(wurzel, 'Loans.md', LOANS),
    personen: lege(wurzel, 'Personen/Personen.md', PERSONEN_KOPF),
    ada: lege(wurzel, 'Personen/Ada.md', karte('r-00001', 'Ada', 'London')),
    alan: lege(wurzel, 'Personen/Alan.md', karte('r-00002', 'Alan', 'Wilmslow')),
    maske: lege(wurzel, 'Library Form.md', ['---', 'db-form:', '  table: Library', '---', '']),
    abfrage: lege(wurzel, 'Bücherliste.md', [
      '---',
      'db-query:',
      '---',
      '',
      '```perspective-query',
      'TABLE title FROM "Library"',
      '```',
      '',
    ]),
    idee: lege(wurzel, 'Notizen/Idee.md', '# Idee\n\nPrivat.\n'),
    cover: lege(wurzel, 'Bilder/cover.png', BILD),
    // Eine Datei, die weder Markdown noch Bild ist.
    text: lege(wurzel, 'Notizen/Plan.txt', 'Plan\n'),
    // Ein zweiter Steckbrief mit Zuordnung, nur auf Verlangen.
    ...(zweiterSteckbrief
      ? { zweiter: lege(wurzel, 'Zz Archiv/Zweiter Steckbrief.md', STECKBRIEF) }
      : {}),
    // Betriebs-Dateien.
    sperre: lege(wurzel, '.area-locks/Library.md.lock', '{}'),
    protokoll: lege(wurzel, '.area-locks/intent.log', '{}'),
    vorgang: lege(wurzel, 'Area_Database.mdda', '{}'),
    einstellungen: lege(wurzel, 'Area_Settings.mdda', '{}'),
    altform: lege(wurzel, 'Library.mddb', '{}'),
    begleit: lege(wurzel, 'Library.mdd', '{}'),
    beleg: lege(wurzel, 'Library.mddl', '{}'),
    zwischen: lege(wurzel, '.Library.md.tmp-1234', 'halb'),
    versteckt: lege(wurzel, '.versteckt.md', '# versteckt\n'),
  };
  return { wurzel, pfade };
}

/**
 * Die Sicht, die der Index aus dem Bereich bilden würde.
 *
 * @param {string} wurzel
 * @returns {Promise<{files: Map, dbKindsPerFile: Map, assetNameMap: Map}>}
 */
export async function sichtVon(wurzel) {
  const scan = await collectMarkdownFiles(wurzel, true);
  const files = new Map();
  const dbKindsPerFile = new Map();
  for (const pfad of scan.files) {
    files.set(pfad, []);
    const marken = datenbankMarken(extractFrontmatter(fs.readFileSync(pfad, 'utf8')).data);
    if (marken.length > 0) dbKindsPerFile.set(pfad, marken);
  }
  const assetNameMap = new Map();
  for (const pfad of scan.assets) {
    const name = path.basename(pfad).toLowerCase();
    if (!assetNameMap.has(name)) assetNameMap.set(name, new Set());
    assetNameMap.get(name).add(pfad);
  }
  return { files, dbKindsPerFile, assetNameMap };
}

/** Liest eine Datei als Bytes, für den byte-genauen Vergleich. */
export function bytesVon(pfad) {
  return fs.readFileSync(pfad);
}
