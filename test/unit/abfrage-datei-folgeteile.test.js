// 4T-003189 (Epic 3E-000492, Story 4S-000846 AK16): Eine Abfrage-Datei, die aus
// mehreren Teil-Dateien besteht, zählt für den Katalog der Datenbank und für die
// Prüfung eines Workflows als ein Dokument.
//
// Gemessen am echten Dateisystem, weil die Teile über den Lese-Weg der Anwendung
// gelesen werden; Attrappe ist allein die Index-Sicht. Der Abfrage-Block steht im
// zweiten Teil, dort sah ihn vorher niemand.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import de from '../../src/i18n/de.json';

const require = createRequire(import.meta.url);
const {
  createDatabaseCatalogCache,
  katalogUeberblick,
} = require('../../src/main/database/table-catalog.js');
const { fremdeMaskenDerAbfragen } = require('../../src/main/database/listen-auskunft.js');
const { liesPositionsListe } = require('../../src/main/database/positions-auskunft.js');
const { workflowDbAuskunft } = require('../../src/main/workflows/workflow-db-auskunft.js');
const { createDbLookup } = require('../../src/shared/workflows/workflow-db-lookup.js');
const { analyzeWorkflow } = require('../../src/shared/workflows/workflow-core.js');
const { hinweisSatz } = require('../../src/shared/database/table-hinweise.js');
const { writePartLine, PART_SEP, PART_INFIX } = require('../../src/shared/document-parts.js');
const { readAssembledDocument } = require('../../src/main/documents/document-parts-io.js');
const { emptyContainer, serializeContainer } = require('../../src/main/documents/mdd-store.js');

const FENCE = '```';
const BLOCK = `${FENCE}perspective-query\nTABLE RECORDS borrower FROM "Loans"\n${FENCE}\n`;
const KOPF = '---\ndb-query:\n  editable: true\n  form: Library Form\n---\n\n# Zweck\n\nText\n';

let wurzel;
let sicht;
let cache;
let zaehler;
let fsp;

const abs = (name) => path.join(wurzel, name);
const teilName = (n) => `Geteilt${PART_SEP}${PART_INFIX}${String(n).padStart(5, '0')}.md`;

function lege(name, text) {
  fs.writeFileSync(abs(name), text, 'utf8');
  return abs(name);
}
const legeTeil = (n, text) =>
  lege(teilName(n), writePartLine(text, { index: n, base: 'Geteilt' }).text);

beforeEach(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-abfrage-teile-'));
  cache = createDatabaseCatalogCache();
  zaehler = { readFile: 0 };
  fsp = {
    ...fs.promises,
    stat: (p) => fs.promises.stat(p),
    readFile: (...a) => {
      zaehler.readFile += 1;
      return fs.promises.readFile(...a);
    },
  };
  const library = lege('Library.md', '---\ndb-table:\n  fields:\n    - name: title\n---\n');
  const loans = lege(
    'Loans.md',
    '---\ndb-table:\n  fields:\n    - name: book\n      type: record\n      options:\n' +
      '        table: Library\n    - name: borrower\n---\n',
  );
  const maske = lege('Library Form.md', '---\ndb-form:\n  table: Library\n---\n\n{{title}}\n');
  const ganz = lege('Ganz.md', KOPF + BLOCK);
  const geteilt = lege('Geteilt.md', writePartLine(KOPF, { index: 1, base: 'Geteilt' }).text);
  legeTeil(2, `# Abfrage\n\n${BLOCK}`);
  sicht = {
    files: new Map([library, loans, maske, ganz, geteilt].map((p) => [p, {}])),
    dbKindsPerFile: new Map([
      [library, ['table']],
      [loans, ['table']],
      [maske, ['form']],
      [ganz, ['query']],
      [geteilt, ['query']],
    ]),
  };
});

afterEach(() => {
  fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

async function abfrage(name = 'Geteilt') {
  const u = await katalogUeberblick({ sicht, status: 'ready', fsp, cache });
  return u.abfragen.find((a) => a.name === name);
}
const auskunft = () => workflowDbAuskunft({ wurzel, sicht, fsp, cache });
const hinweise = (a) => a.hints.map((h) => [h.code, h.name]);

// Die Befunde eines Workflows, der die Abfrage-Datei nennt.
function befunde(stand, datei) {
  const text = `---\nworkflow: true\n---\n${FENCE}workflow\ndb-query "${datei}" into "Neu.md"\n${FENCE}\n`;
  return analyzeWorkflow(text, {
    fileName: 'Probe.md',
    databaseEnabled: true,
    ...createDbLookup(stand),
  }).findings.map((f) => [f.code, f.detail]);
}

describe('Abfrage-Datei mit dem Block in einem hinteren Teil (4T-003189)', () => {
  it('gilt der Prüfung eines Workflows wie eine ungeteilte', async () => {
    const stand = await auskunft();
    const je = Object.fromEntries(stand.queries.map(({ path: p, ...rest }) => [p, rest]));
    expect(je['Ganz.md'].state).toBe('ok');
    expect(je['Geteilt.md']).toEqual(je['Ganz.md']);
    expect(befunde(stand, 'Geteilt.md')).toEqual([]);
  });

  it('trägt im Katalog einen Abfrage-Block und keinen Hinweis', async () => {
    const a = await abfrage();
    expect(a.bloecke).toBe(1);
    expect(hinweise(a)).toEqual([]);
  });

  it('liest unverändert kein zweites Mal und sieht jede Änderung eines Folgeteils', async () => {
    await abfrage();
    const gelesen = zaehler.readFile;
    await abfrage();
    expect(zaehler.readFile).toBe(gelesen);
    // Ein Folgeteil ändert sich, die Kopf-Datei nicht.
    legeTeil(2, `# Abfrage\n\n${BLOCK}\n${BLOCK}`);
    expect(hinweise(await abfrage())).toEqual([['queryMehrereFences', '2']]);
    // Ein Folgeteil kommt hinzu; weder Kopf-Datei noch Teil 2 ändern sich.
    legeTeil(3, `# Mehr\n\n${BLOCK}`);
    expect(hinweise(await abfrage())).toEqual([['queryMehrereFences', '3']]);
  });

  it('nennt einen fehlenden Teil in Katalog und Prüfung und findet ihn wieder', async () => {
    legeTeil(3, '# Schluss\n\nText\n');
    await abfrage();
    const inhalt = fs.readFileSync(abs(teilName(2)), 'utf8');
    fs.rmSync(abs(teilName(2)));
    const a = await abfrage();
    expect(hinweise(a)).toEqual([['partsMissing', '2']]);
    expect(hinweisSatz(a.hints[0], (k) => de[k] || k)).toContain('Teil 2 fehlt');
    const stand = await auskunft();
    expect(befunde(stand, 'Geteilt.md')).toEqual([
      ['partsMissing', { path: 'Geteilt.md', teile: '2' }],
    ]);
    fs.writeFileSync(abs(teilName(2)), inhalt, 'utf8');
    expect(hinweise(await abfrage())).toEqual([]);
  });

  // Dass der letzte Teil fehlt, weiß allein die Begleitdatei. Löscht der Anwender
  // sie, um ohne den Teil weiterzuarbeiten, ändern sich weder Kopf noch Teile.
  it('vergisst einen fehlenden Teil, sobald die Begleitdatei ihn nicht mehr führt', async () => {
    fs.writeFileSync(abs('Geteilt.mdd'), serializeContainer(emptyContainer()), 'utf8');
    legeTeil(3, '# Schluss\n\nText\n');
    await readAssembledDocument(abs('Geteilt.md'), fs.readFileSync(abs('Geteilt.md'), 'utf8'));
    fs.rmSync(abs(teilName(3)));
    expect(hinweise(await abfrage())).toEqual([['partsMissing', '3']]);
    fs.rmSync(abs('Geteilt.mdd'));
    expect(hinweise(await abfrage())).toEqual([]);
  });

  it('löst den Positions-Bereich einer Maske auf', async () => {
    const frage = (datei) =>
      liesPositionsListe({
        fsp,
        wurzel,
        sicht,
        cache,
        datei,
        kopf: { tabelle: abs('Library.md'), kennung: 'r-1' },
      });
    const ganz = await frage('Ganz');
    expect(ganz.istListe).toBe(true);
    expect(await frage('Geteilt')).toEqual({ ...ganz, pfad: abs('Geteilt.md') });
  });

  it('meldet die Maske einer anderen Tabelle wie bei einer ungeteilten', async () => {
    const abfragen = [await abfrage('Ganz'), await abfrage('Geteilt')];
    await fremdeMaskenDerAbfragen({ abfragen, wurzel, sicht, fsp, cache });
    const [ganz, geteilt] = abfragen.map(hinweise);
    expect(ganz).toEqual([['listFormDateiFremd', 'Library Form']]);
    expect(geteilt).toEqual(ganz);
  });
});
