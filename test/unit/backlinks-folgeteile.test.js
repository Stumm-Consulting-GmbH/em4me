// 4T-003189 (Epic 3E-000492, Story 4S-000846 AK14): Panel «Backlinks» und
// Sprung-Ziel einer Aufgabe bei geteilten Dokumenten.
//
// Der Index erfasst jede Teil-Datei für sich. Der Editor öffnet das Dokument
// zusammengesetzt unter dem Pfad der Kopf-Datei. Geprüft wird deshalb an den
// beiden Kanälen, was die Oberfläche bekommt: der Pfad des Dokuments und die
// Zeile im zusammengesetzten Text. Die Zeilen sind von Hand nachgerechnet, wie
// in area-stats-verweise-folgeteile.test.js: Die Kopf-Datei trägt drei Zeilen
// Kopf-Block, die zählen; der Kopf-Block eines Folgeteils fehlt im Dokument.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { baueIndizesAb } from './index-abbau-helfer.js';
import { writePartLine } from '../../src/shared/document-parts.js';

const require = createRequire(import.meta.url);
const backlinks = require('../../src/main/backlinks.js');
const { registerIndexViewsIpc } = require('../../src/main/ipc/index-views.js');
const { readAssembledDocument } = require('../../src/main/documents/document-parts-io.js');

const openRoots = new Set();
let tmpDirs = [];

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-backteil-'));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

const teil = (index, base, text) => writePartLine(text, { index, base }).text;

afterEach(async () => {
  backlinks.clearAllBufferOverlays();
  // Alle Halter-Kennungen freigeben und den Abbau abwarten, bevor der Ordner
  // weg ist (index-abbau-helfer.js).
  await baueIndizesAb(openRoots);
  openRoots.clear();
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

function kanaele(root) {
  const handlers = new Map();
  registerIndexViewsIpc((name, fn) => handlers.set(name, fn), {
    senderWindow: () => null,
    areaOfWindow: () => null,
    areaRootForEvent: () => root,
    getStore: () => null,
    backlinks,
    collectAreaStats: () => null,
    sucheImBereich: () => null,
    gibBereichsVorratFrei: () => {},
    readAreaProfilesConfig: () => null,
    resolveAreaStartPage: () => null,
    resolveHistoryFor: () => null,
    readPreviousTextFor: () => null,
    recordMddOnSave: () => {},
    resolveQueryTemplatesFolder: async () => null,
  });
  return handlers;
}

const EREIGNIS = { sender: { id: 7 } };

// Antwort des Kanals, sobald der Index bereit ist.
async function frage(root, kanal, params) {
  openRoots.add(root);
  const handler = kanaele(root).get(kanal);
  const baut = (a) => (a.resultSet ? a.resultSet.state : a).status === 'indexing';
  let antwort = await handler(EREIGNIS, params);
  for (let i = 0; i < 500 && baut(antwort); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    antwort = await handler(EREIGNIS, params);
  }
  return antwort;
}

const sicht = (antwort) =>
  antwort.results.map((g) => ({
    datei: path.basename(g.quelldatei),
    zeilen: g.hits.map((h) => `${h.zeile} ${h.snippet}`),
  }));

// Zeilen im Dokument: Kopf-Block 1 bis 3, «# Kopf» 4, Verweis 5, «## Teil» 6,
// «Text» 7, Verweis 8, Verweis am Anfang des dritten Teils 9.
function geteiltesDokument(root) {
  const kopf = write(root, 'Gross.md', teil(1, 'Gross', '# Kopf\nErst [[Ziel]].\n'));
  write(root, 'Gross•part-00002.md', teil(2, 'Gross', '## Teil\nText\nDann [[Ziel]].\n'));
  write(root, 'Gross•part-00003.md', teil(3, 'Gross', '[[Ziel]] und [[Gross]] am Anfang\n'));
  return kopf;
}

describe('Kanal backlinks:request — geteilte Dokumente (4T-003189)', () => {
  it('führt die Teile als eine Gruppe unter dem Dokument mit dessen Zeilen', async () => {
    const root = makeRoot();
    const kopf = geteiltesDokument(root);
    const ziel = write(root, 'Ziel.md', '# Ziel\n');
    write(root, 'Anderes.md', 'Auch [[Ziel]].\n');
    const antwort = await frage(root, 'backlinks:request', { filePath: ziel, paneIdx: 0 });
    expect(sicht(antwort).map((g) => g.datei)).toEqual(['Anderes.md', 'Gross.md']);
    const gruppe = antwort.results[1];
    expect(gruppe.quelldatei).toBe(kopf);
    expect(gruppe.hits.map((h) => h.zeile)).toEqual([5, 8, 9]);
    // Gegenprobe am Text, den der Editor öffnet.
    const doc = await readAssembledDocument(kopf, fs.readFileSync(kopf, 'utf8'));
    const zeilen = doc.text.split('\n');
    for (const h of gruppe.hits) expect(zeilen[h.zeile - 1]).toContain('[[Ziel]]');
  });

  it('lässt Verweise des offenen Dokuments auf sich selbst weg, auch aus seinen Folgeteilen', async () => {
    const root = makeRoot();
    const kopf = geteiltesDokument(root);
    write(root, 'Ziel.md', '# Ziel\nZurück zu [[Gross]].\n');
    const antwort = await frage(root, 'backlinks:request', { filePath: kopf, paneIdx: 0 });
    expect(sicht(antwort).map((g) => g.datei)).toEqual(['Ziel.md']);
  });

  it('nennt einen Verweis im Kopf-Block eines Folgeteils beim Dokument ohne Zeile, hinter den übrigen', async () => {
    const root = makeRoot();
    const kopf = write(root, 'Meta.md', teil(1, 'Meta', '# Meta\nText\n'));
    write(
      root,
      'Meta•part-00002.md',
      teil(2, 'Meta', '---\nquelle: "[[Ziel]]"\n---\n## Teil\n[[Ziel]]\n'),
    );
    const ziel = write(root, 'Ziel.md', '# Ziel\n');
    const antwort = await frage(root, 'backlinks:request', { filePath: ziel, paneIdx: 0 });
    expect(antwort.results.map((g) => g.quelldatei)).toEqual([kopf]);
    // Kopf-Datei: drei Zeilen Kopf-Block, zwei Zeilen Text; «## Teil» ist Zeile 6.
    expect(antwort.results[0].hits.map((h) => h.zeile)).toEqual([7, null]);
  });

  it('nimmt beim geöffneten Dokument den zusammengesetzten Stand des Editors', async () => {
    const root = makeRoot();
    const kopf = geteiltesDokument(root);
    const ziel = write(root, 'Ziel.md', '# Ziel\n');
    await frage(root, 'backlinks:request', { filePath: ziel, paneIdx: 0 });
    const doc = await readAssembledDocument(kopf, fs.readFileSync(kopf, 'utf8'));
    backlinks.setBufferOverlay(kopf, doc.text, 7, false);
    const antwort = await frage(root, 'backlinks:request', { filePath: ziel, paneIdx: 0 });
    expect(antwort.results.map((g) => g.quelldatei)).toEqual([kopf]);
    expect(antwort.results[0].hits.map((h) => h.zeile)).toEqual([5, 8, 9]);
  });

  it('lässt eine ungeteilte Datei mit Teil-Namen unter ihrem eigenen Namen stehen', async () => {
    const root = makeRoot();
    const solo = write(root, 'Solo•part-00002.md', '# Solo\n[[Ziel]]\n');
    write(root, 'Solo.md', '# Kopf ohne Zuordnung\n');
    const ziel = write(root, 'Ziel.md', '# Ziel\n');
    const antwort = await frage(root, 'backlinks:request', { filePath: ziel, paneIdx: 0 });
    expect(antwort.results.map((g) => [g.quelldatei, g.hits[0].zeile])).toEqual([[solo, 2]]);
  });
});

describe('Kanal frontmatterQuery:run — Sprung-Ziel einer Aufgabe (4T-003189)', () => {
  it('ergänzt Dokument und Zeile für den Sprung, Pfad und Zeile zum Schreiben bleiben', async () => {
    const root = makeRoot();
    const kopf = write(root, 'Einkauf.md', teil(1, 'Einkauf', '# Einkauf\n- [ ] Kopf-Aufgabe\n'));
    const zweiter = write(
      root,
      'Einkauf•part-00002.md',
      teil(2, 'Einkauf', '# Lieferanten\n\n- [ ] Teil-Aufgabe\n'),
    );
    const abfrage = write(root, 'Abfrage.md', '# Abfrage\n');
    const antwort = await frage(root, 'frontmatterQuery:run', {
      filePath: abfrage,
      query: 'LIST TASKS',
    });
    const von = (wort) =>
      antwort.resultSet.rows.map((r) => r.origin).find((o) => o.raw === `- [ ] ${wort}`);
    expect(von('Teil-Aufgabe')).toMatchObject({
      path: zweiter,
      // Drei Zeilen Kopf-Block, Überschrift, Leerzeile.
      line: 6,
      // Fünf Zeilen der Kopf-Datei, Überschrift, Leerzeile.
      sprung: { path: kopf, line: 8 },
    });
    const doc = await readAssembledDocument(kopf, fs.readFileSync(kopf, 'utf8'));
    expect(doc.text.split('\n')[7]).toBe('- [ ] Teil-Aufgabe');
    // Ohne Folgeteil keine zusätzliche Angabe.
    expect(von('Kopf-Aufgabe')).toMatchObject({ path: kopf, line: 5 });
    expect(von('Kopf-Aufgabe')).not.toHaveProperty('sprung');
  });
});
