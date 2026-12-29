// 4T-003273 (Epic 3E-000500, Stories 4S-000846 und 4S-000264): Eine Datei, die
// nur so heißt wie ein hinterer Teil eines geteilten Dokuments, aber keine
// passende Zuordnungs-Zeile trägt, ist ein eigenes Dokument. `[[/X]]` darin
// meint im Editor und im Index dieselbe Datei: ihre eigene Unterseite. Ein
// echter hinterer Teil bleibt beim Dokument (4T-003189).
//
// Die Editor-Seite wird so gefragt, wie die Oberfläche es tut: Das Öffnen
// bestimmt den Pfad des Dokuments, die Ziel-Suche des Klicks löst gegen ihn auf.
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { baueIndizesAb } from './index-abbau-helfer.js';

const require = createRequire(import.meta.url);
const backlinks = require('../../src/main/backlinks.js');
const { zielImIndex } = require('../../src/main/index/resolve.js');
const { sucheVerweisZiel } = require('../../src/main/index/ziel-aufloesung.js');
const { parseContent } = require('../../src/main/index/parse.js');
const { readAssembledDocument } = require('../../src/main/documents/document-parts-io.js');
const { writePartLine } = require('../../src/shared/document-parts.js');
const { CANVAS_FENCE_INFO } = require('../../src/shared/markdown/link-scan.js');
const subpages = require('../../src/shared/subpages.js');

const SEP = '∕';
const TEIL2 = '•part-00002';
const EIGENE = `Notiz${TEIL2}${SEP}X.md`;
const DES_DOKUMENTS = `Notiz${SEP}X.md`;

const wurzeln = new Set();
let ordner = [];

function bereich(dateien) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-teilname-')));
  ordner.push(root);
  for (const [name, text] of Object.entries(dateien)) {
    fs.writeFileSync(path.join(root, name), text, 'utf8');
  }
  return root;
}

afterEach(async () => {
  // Alle Halter-Kennungen freigeben und das Schreiben des Abbaus abwarten,
  // bevor der Wegwerf-Ordner weg ist (index-abbau-helfer.js).
  await baueIndizesAb(wurzeln);
  wurzeln.clear();
  for (const dir of ordner) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  ordner = [];
});

const teil = (index, base, text) => writePartLine(text, { index, base }).text;

async function rueckverweise(root, name) {
  wurzeln.add(root);
  const frage = () => backlinks.backlinksFor(path.join(root, name), 'test:teilname', root);
  let antwort = frage();
  for (let i = 0; i < 500 && antwort.status === 'indexing'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    antwort = frage();
  }
  expect(antwort.status).toBe('ready');
  return antwort.results.map((g) => path.basename(g.quelldatei));
}

// Ziel des Klicks auf `[[/X]]`, nachdem der Anwender die Datei geöffnet hat.
async function zielImEditor(root, name, ziel = '/X') {
  const pfad = path.join(root, name);
  const doc = await readAssembledDocument(pfad, fs.readFileSync(pfad, 'utf8'));
  // Ein Lesefehler sähe sonst aus wie eine Datei, die für sich steht.
  expect(doc.ok).toBe(true);
  const r = await sucheVerweisZiel({
    basePath: doc.path || pfad,
    ziel,
    art: 'name',
    areaRoot: root,
    subpages,
    zielImIndex,
  });
  return r.ok ? path.basename(r.path) : r.error;
}

// Beide Unterseiten; welche von ihnen den Rückverweis aus der Datei bekommt,
// ist das Ziel, mit dem der Index rechnet.
async function zielImBereichsIndex(root, name) {
  const treffer = [];
  for (const seite of [EIGENE, DES_DOKUMENTS]) {
    if ((await rueckverweise(root, seite)).includes(name)) treffer.push(seite);
  }
  return treffer;
}

const SEITEN = { [EIGENE]: '# Eigene\n', [DES_DOKUMENTS]: '# Des Dokuments\n' };
const DATEI = `Notiz${TEIL2}.md`;

const FREMDE = [
  ['ohne Zeile, ohne gleichnamiges Dokument', { [DATEI]: '[[/X]]\n' }],
  ['ohne Zeile neben einem ungeteilten Dokument', { 'Notiz.md': '# Notiz\n', [DATEI]: '[[/X]]\n' }],
  [
    'ohne Zeile neben einem geteilten Dokument',
    { 'Notiz.md': teil(1, 'Notiz', '# Notiz\n'), [DATEI]: '[[/X]]\n' },
  ],
  [
    'mit einer Zeile für eine andere Position',
    { 'Notiz.md': teil(1, 'Notiz', '# Notiz\n'), [DATEI]: teil(3, 'Notiz', '[[/X]]\n') },
  ],
  [
    'mit einem Kopf-Block, der sich nicht lesen lässt',
    { 'Notiz.md': '# Notiz\n', [DATEI]: '---\ndoc-part: v1|2|Notiz\nx: [\n---\n[[/X]]\n' },
  ],
];

describe('Datei mit dem Namen eines hinteren Teils ohne passende Zuordnung (4T-003273)', () => {
  it.each(FREMDE)('%s: Editor und Index meinen ihre eigene Unterseite', async (_n, dateien) => {
    const root = bereich({ ...SEITEN, ...dateien });
    const index = await zielImBereichsIndex(root, DATEI);
    expect(await zielImEditor(root, DATEI)).toBe(EIGENE);
    expect(index).toEqual([EIGENE]);
  });

  it('gilt auch für die Verweise ohne Ziel: eigene Unterseite, eigener Anker, Wortlaut', async () => {
    const root = bereich({
      'Notiz.md': '# Notiz\n\n## Nur in Notiz\n',
      [EIGENE]: '# Eigene\n',
      [`Notiz${SEP}Fremd.md`]: '# Fremd\n',
      [DATEI]: '## Eigener Abschnitt\n[[/X]] [[/Fremd]] [[#Eigener Abschnitt]] [[#Nur in Notiz]]\n',
    });
    await rueckverweise(root, EIGENE);
    const aus = backlinks.statsFor(root, { verweiseOhneZiel: {} });
    const liste = aus.verweiseOhneZiel.eintraege
      .filter((e) => path.basename(e.pfad) === DATEI)
      .map((e) => e.verweis)
      .sort();
    expect(liste).toEqual(['[[#Nur in Notiz]]', '[[/Fremd]]']);
  });
});

describe('parseContent — jede relative Form nach der Zuordnungs-Zeile (4T-003273)', () => {
  const rumpf = [
    '[[/X]] und [[..]]',
    '',
    `\`\`\`${CANVAS_FENCE_INFO}`,
    '!karte k1 x=0 y=0 b=220 h=120 doc="/Karte"',
    '```',
    '',
    '```perspective-dashboard',
    '!kachel liste abfrage="/Kachel"',
    '```',
    '',
    '```perspective-chart',
    'type: bar',
    'table: [[/Daten#^umsatz]]',
    '```',
    '',
    '```perspective-datatable',
    'columns: Name:text',
    '| [[/Zelle]] |',
    '```',
    '',
  ].join('\n');
  const pfad = path.join(os.tmpdir(), `A${SEP}B${TEIL2}.md`);
  const ziele = (text) => parseContent(pfad, text).hits.map((h) => h.zielBasename);

  it('ohne Zeile gelten Text, Canvas-Karte, Kachel, Diagramm und Tabellen-Zelle gegen den eigenen Namen', () => {
    const eigen = `A${SEP}B${TEIL2}`;
    expect(ziele(rumpf)).toEqual([
      `${eigen}${SEP}X`,
      'A',
      `${eigen}${SEP}Karte`,
      `${eigen}${SEP}Kachel`,
      `${eigen}${SEP}Daten`,
      `${eigen}${SEP}Zelle`,
    ]);
  });

  it('mit passender Zeile gegen den Namen des Dokuments', () => {
    const dokument = `A${SEP}B`;
    expect(ziele(teil(2, dokument, rumpf))).toEqual([
      `${dokument}${SEP}X`,
      'A',
      `${dokument}${SEP}Karte`,
      `${dokument}${SEP}Kachel`,
      `${dokument}${SEP}Daten`,
      `${dokument}${SEP}Zelle`,
    ]);
  });
});

describe('Echter hinterer Teil bleibt beim Dokument (4T-003189)', () => {
  it('mit passender Zeile meinen Editor und Index die Unterseite des Dokuments', async () => {
    const root = bereich({
      ...SEITEN,
      'Notiz.md': teil(1, 'Notiz', '# Notiz\n'),
      [DATEI]: teil(2, 'Notiz', '[[/X]]\n'),
    });
    expect(await zielImBereichsIndex(root, DATEI)).toEqual([DES_DOKUMENTS]);
    expect(await zielImEditor(root, DATEI)).toBe(DES_DOKUMENTS);
  });

  it('auch wenn das Dokument außerhalb der Anwendung umbenannt wurde', async () => {
    const root = bereich({
      ...SEITEN,
      'Notiz.md': teil(1, 'Früher', '# Notiz\n'),
      [DATEI]: teil(2, 'Früher', '[[/X]]\n'),
    });
    expect(await zielImBereichsIndex(root, DATEI)).toEqual([DES_DOKUMENTS]);
    expect(await zielImEditor(root, 'Notiz.md')).toBe(DES_DOKUMENTS);
  });
});
