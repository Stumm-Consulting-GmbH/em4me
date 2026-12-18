// 4T-002540 (Epic 3E-000267, F10 A, F13 A, S7): Schema-Stand und Schema-Schritte
// einer Tabelle — die Liste `schemaSteps` im Behälter `db-table`.
//
// Belegt werden die Gestalt eines Schritts je Art, wie sie im Dateikopf steht; die
// Aufzeichnung über den Schema-Auftrag für alle sechs Arten mit fortlaufender
// Nummer und der Nummer im Definitions-Beleg; die fehlerhafte Liste als Hinweis
// der Definition; kein Schritt bei einer Abweisung; kein Schreiben und kein
// Anwenden beim Einlesen und beim Aufbau des Index; und dass der eigene
// Schritt-Eintrag der Anwendung beim Speichern im Editor nicht als Änderung des
// Anwenders belegt wird.
//
// **Echte Sperr-Verwaltung, echte Klammer, echtes Dateisystem** in Temp-Ordnern
// (Muster `db-schema-auftrag.test.js`).
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

import { erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { SCHEMA_ARTEN } from '../../src/main/database/schema-auftrag-plan.js';
import {
  SCHRITT_CODES,
  trageSchemaSchrittEin,
} from '../../src/main/database/schema-schritt-eintrag.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { belegPfadFuer, leseBelegDatei } from '../../src/main/database/change-log.js';
import {
  deuteDefinitionsBeleg,
  definitionsEintraege,
} from '../../src/main/database/definitions-beleg.js';
import { vergleicheDefinition } from '../../src/main/database/definitions-schutz.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import {
  katalogUeberblick,
  createDatabaseCatalogCache,
} from '../../src/main/database/table-catalog.js';
import { backlinksFor, releaseRoot, rootForActiveFile } from '../../src/main/backlinks.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { parseTableDefinition } from '../../src/shared/database/table-definition.js';
import {
  SCHRITT_ARTEN,
  leseSchemaSchritte,
  schemaStandVon,
} from '../../src/shared/database/schema-schritte.js';

const require_ = createRequire(import.meta.url);
const backlinks = require_('../../src/main/backlinks.js');

let tmpDirs = [];
const offeneWurzeln = new Set();
afterEach(() => {
  vi.useFakeTimers();
  for (const wurzel of offeneWurzeln) releaseRoot(wurzel);
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  offeneWurzeln.clear();
  for (const dir of tmpDirs)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  tmpDirs = [];
});

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schema-schritte-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

const KONFIG = { leseKonfig: async () => undefined };
const lies = (pfad) => fs.readFileSync(pfad, 'utf8');
const definition = (text) => parseTableDefinition(extractFrontmatter(text).data);

const BIBLIOTHEK = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title',
  '      type: string',
  '    - name: author',
  '      type: string',
  '    - name: pages',
  '      type: number',
  '  lastId: 2',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| Lem',
  '| 204',
  '|- id="r-00002"',
  '| Erdsee',
  '| Le Guin',
  '| 180',
  '```',
  '',
].join('\n');

const AUTOREN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: name',
  '      type: string',
  '  lastId: 0',
  '---',
  '',
].join('\n');

const STECKBRIEF = [
  '---',
  'db-database:',
  '  name: Library',
  "  schemaVersion: '1.0'",
  '---',
  '',
].join('\n');

function lege(wurzel, dateien, rel, text, marke) {
  const pfad = path.join(wurzel, rel);
  fs.writeFileSync(pfad, text, 'utf8');
  dateien.set(pfad, marke);
  return pfad;
}

function sichtAus(dateien) {
  const marken = new Map([...dateien].filter(([, m]) => m).map(([p, m]) => [p, [m]]));
  return { files: new Map([...dateien.keys()].map((p) => [p, {}])), dbKindsPerFile: marken };
}

function bibliothek(text = BIBLIOTHEK) {
  const wurzel = bereich();
  const dateien = new Map();
  const library = lege(wurzel, dateien, 'Library.md', text, 'table');
  lege(wurzel, dateien, 'Authors.md', AUTOREN, 'table');
  // Story AK6: der Steckbrief mit der Schema-Version des Autors.
  const steckbrief = lege(wurzel, dateien, 'Library Database.md', STECKBRIEF, 'database');
  return { wurzel, dateien, library, steckbrief };
}

const ALLE_RECHTE = async () => ({ status: 'ready', rolle: null, rechte: {} });

function auftrag(b, deps = {}) {
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  const klammer = erzeugeAbsichtsProtokoll({ sperrVerwaltung: verwaltung, ...KONFIG });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (v) => klammer.laeuft(v),
  });
  return erzeugeSchemaAuftrag({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: klammer,
    wiederanlauf,
    erweiterungAktiv: () => true,
    rechteFuer: ALLE_RECHTE,
    ungespeichert: () => false,
    tabellenSicht: () => ({ status: 'ready', sicht: sichtAus(b.dateien) }),
    jetzt: () => '2026-11-05T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
    warteAbstaende: [],
    // Die Verdrahtung der Anwendung (`app/wiring-schema.js`).
    trageSchrittEin: trageSchemaSchrittEin,
    ...deps,
  });
}

// Die Schritte der Ablauf-Folge: alle sechs Arten nacheinander an einer Tabelle.
const FOLGE = [
  { art: SCHEMA_ARTEN.hinzufuegen, name: 'isbn', typ: 'string', stelle: 1, beschriftung: 'ISBN' },
  { art: SCHEMA_ARTEN.verschieben, name: 'isbn', richtung: 'down' },
  { art: SCHEMA_ARTEN.umbenennen, name: 'isbn', neuerName: 'code' },
  { art: SCHEMA_ARTEN.typWechsel, name: 'author', typ: 'record', zielTabelle: 'Authors' },
  { art: SCHEMA_ARTEN.loeschen, name: 'code' },
  { art: SCHEMA_ARTEN.pflicht, name: 'title' },
];

// --- Gestalt je Art -------------------------------------------------------------------------

describe('Schema-Schritte: Gestalt je Art im Dateikopf (4T-002540, AK1)', () => {
  it('führt dieselben Arten wie der Schema-Auftrag', () => {
    expect([...SCHRITT_ARTEN].sort()).toEqual(Object.values(SCHEMA_ARTEN).sort());
  });

  it('schreibt jeden Schritt zeilenweise als Block ans Ende der Definition', () => {
    let text = BIBLIOTHEK;
    const beschreibungen = [
      {
        art: 'addField',
        angaben: {
          feld: { name: 'isbn', type: 'string', label: 'ISBN', default: '0' },
          stelle: 1,
          nach: 'title',
        },
      },
      { art: 'moveField', angaben: { feld: 'title', richtung: 'down', von: 0 } },
      { art: 'renameField', angaben: { feld: 'isbn', neu: 'ISBN 13' } },
      {
        art: 'changeType',
        angaben: { feld: 'author', alt: 'string', neu: 'record', ziel: 'Authors', entfallen: [] },
      },
      {
        art: 'changeType',
        angaben: { feld: 'pages', alt: 'number', neu: 'string', ziel: null, entfallen: ['values'] },
      },
      { art: 'deleteField', angaben: { feld: 'pages', entfallen: ['key'] } },
      { art: 'setRequired', angaben: { feld: 'title' } },
    ];
    beschreibungen.forEach((b, i) => {
      const r = trageSchemaSchrittEin(text, b);
      expect(r, JSON.stringify(r)).toMatchObject({ ok: true, schritt: i + 1 });
      text = r.text;
    });
    const kopf = text.slice(text.indexOf('  lastId: 2\n') + 12, text.indexOf('\n---\n'));
    expect(kopf.split('\n')).toEqual([
      '  schemaSteps:',
      '    - n: 1',
      '      op: addField',
      '      field:',
      '        name: isbn',
      '        type: string',
      '        label: ISBN',
      '        default: "0"',
      '      after: title',
      '    - n: 2',
      '      op: moveField',
      '      order:',
      '        - title',
      '        - author',
      '        - pages',
      '    - n: 3',
      '      op: renameField',
      '      from: isbn',
      '      to: ISBN 13',
      '    - n: 4',
      '      op: changeType',
      '      field: author',
      '      from: string',
      '      to: record',
      '      target: Authors',
      '    - n: 5',
      '      op: changeType',
      '      field: pages',
      '      from: number',
      '      to: string',
      '      dropped:',
      '        - values',
      '    - n: 6',
      '      op: deleteField',
      '      field: pages',
      '    - n: 7',
      '      op: setRequired',
      '      field: title',
    ]);
    // Der Körper und alle übrigen Angaben bleiben zeichengleich.
    expect(extractFrontmatter(text).body).toBe(extractFrontmatter(BIBLIOTHEK).body);
    const d = definition(text);
    expect(d.schemaStand).toBe(7);
    expect(d.hints).toEqual([]);
    expect(d.fields.map((f) => f.name)).toEqual(['title', 'author', 'pages']);
    expect(d.schemaSteps[0]).toEqual({
      n: 1,
      op: 'addField',
      field: { name: 'isbn', type: 'string', label: 'ISBN', default: '0' },
      after: 'title',
    });
  });

  it('schreibt «after: null» für ein Feld am Anfang und behält Zeilenenden CRLF', () => {
    const crlf = BIBLIOTHEK.replace(/\n/g, '\r\n');
    const r = trageSchemaSchrittEin(crlf, {
      art: 'addField',
      angaben: { feld: { name: 'nr', type: 'number' }, stelle: 0, nach: null },
    });
    expect(r.ok).toBe(true);
    expect(r.text).toContain('      after: null\r\n');
    expect(r.text.replace(/\r\n/g, '')).not.toContain('\n');
    expect(definition(r.text).schemaSteps[0].after).toBeNull();
  });

  it('hängt an eine vom Anwender anders eingerückte Liste in deren Einrückung an', () => {
    const text = BIBLIOTHEK.replace(
      '  lastId: 2\n',
      '  schemaSteps:\n  - n: 1\n    op: setRequired\n    field: title\n  lastId: 2\n',
    );
    const r = trageSchemaSchrittEin(text, { art: 'setRequired', angaben: { feld: 'pages' } });
    expect(r).toMatchObject({ ok: true, schritt: 2 });
    expect(r.text).toContain('  - n: 2\n    op: setRequired\n    field: pages\n  lastId: 2\n');
  });

  it('weist eine Liste in Fluss-Schreibweise und eine fehlerhafte Liste ab, statt zu raten', () => {
    const fluss = BIBLIOTHEK.replace('  lastId: 2\n', '  lastId: 2\n  schemaSteps: []\n');
    expect(
      trageSchemaSchrittEin(fluss, { art: 'setRequired', angaben: { feld: 'title' } }),
    ).toEqual({ ok: false, code: SCHRITT_CODES.nichtZeilenweise });
    const luecke = BIBLIOTHEK.replace(
      '  lastId: 2\n',
      '  lastId: 2\n  schemaSteps:\n    - n: 2\n      op: setRequired\n      field: title\n',
    );
    expect(
      trageSchemaSchrittEin(luecke, { art: 'setRequired', angaben: { feld: 'title' } }),
    ).toEqual({ ok: false, code: SCHRITT_CODES.fehlerhaft });
  });
});

// --- Lesen und Hinweise ----------------------------------------------------------------------

describe('Schema-Schritte: Lesen, Schema-Stand und fehlerhafte Liste (4T-002540, AK2)', () => {
  const mit = (schritte) =>
    definition(BIBLIOTHEK.replace('  lastId: 2\n', `  lastId: 2\n${schritte}`));

  it('ohne Liste: kein Eintrag am Ergebnis, Schema-Stand 0 (Ausgangsstand)', () => {
    const d = definition(BIBLIOTHEK);
    expect(d.schemaSteps).toBeUndefined();
    expect(d.schemaStand).toBeUndefined();
    expect(schemaStandVon(d)).toBe(0);
    expect(leseSchemaSchritte({ fields: [] })).toEqual({ vorhanden: false });
  });

  it('meldet eine Lücke in der Nummerierung als Hinweis und verwirft die übrige Definition nicht', () => {
    const d = mit(
      '  schemaSteps:\n    - n: 1\n      op: setRequired\n      field: title\n' +
        '    - n: 3\n      op: setRequired\n      field: pages\n',
    );
    expect(d.schemaStand).toBeNull();
    expect(d.schemaSteps).toBeUndefined();
    expect(d.fields.map((f) => f.name)).toEqual(['title', 'author', 'pages']);
    expect(d.lastId).toBe(2);
    expect(d.hints).toEqual([
      expect.objectContaining({
        code: 'schemaStepsEntry',
        index: -1,
        name: '2',
        key: 'schemaSteps',
      }),
    ]);
    expect(schemaStandVon(d)).toBeNull();
  });

  it.each([
    ['unbekannte Art', '    - n: 1\n      op: dropTable\n'],
    ['fehlende Pflicht-Angabe', '    - n: 1\n      op: renameField\n      from: a\n'],
    [
      'Hinzufügen ohne Stelle',
      '    - n: 1\n      op: addField\n      field:\n        name: a\n        type: string\n',
    ],
    [
      'doppelter Name beim Verschieben',
      '    - n: 1\n      op: moveField\n      order:\n        - a\n        - A\n',
    ],
    ['Nummer als Text', '    - n: "1"\n      op: setRequired\n      field: a\n'],
  ])('meldet einen fehlerhaften Eintrag: %s', (_fall, eintrag) => {
    const d = mit(`  schemaSteps:\n${eintrag}`);
    expect(d.schemaStand).toBeNull();
    expect(d.hints.map((h) => h.code)).toEqual(['schemaStepsEntry']);
  });

  it('meldet eine Angabe, die keine Liste ist, mit eigenem Code', () => {
    const d = mit('  schemaSteps: 3\n');
    expect(d.schemaStand).toBeNull();
    expect(d.hints.map((h) => h.code)).toEqual(['schemaSteps']);
  });

  it('lässt weitere Angaben eines Eintrags unangetastet und hinweisfrei', () => {
    const d = mit(
      '  schemaSteps:\n    - n: 1\n      op: deleteField\n      field: x\n      note: alt\n',
    );
    expect(d.hints).toEqual([]);
    expect(d.schemaStand).toBe(1);
  });

  // 4T-002541 (M5): die Vorgabewert-Übernahme als Angabe des Hinzufügens.
  it('liest fillDefault beim Hinzufügen; ohne die Angabe bleibt der Schritt gültig', () => {
    const kopf = '  schemaSteps:\n    - n: 1\n      op: addField\n      field:\n';
    const feld = '        name: status\n        type: string\n        default: offen\n';
    const mitAngabe = mit(`${kopf}${feld}      after: null\n      fillDefault: true\n`);
    expect(mitAngabe.hints).toEqual([]);
    expect(mitAngabe.schemaSteps[0]).toEqual({
      n: 1,
      op: 'addField',
      field: { name: 'status', type: 'string', default: 'offen' },
      after: null,
      fillDefault: true,
    });
    const ohne = mit(`${kopf}${feld}      after: null\n`);
    expect(ohne.schemaStand).toBe(1);
    expect(ohne.schemaSteps[0]).not.toHaveProperty('fillDefault');
    // `false` ist gültig und wird wie das Fehlen gelesen; ein anderer Wert nicht.
    expect(mit(`${kopf}${feld}      after: null\n      fillDefault: false\n`).schemaStand).toBe(1);
    const falsch = mit(`${kopf}${feld}      after: null\n      fillDefault: ja\n`);
    expect(falsch.schemaStand).toBeNull();
    expect(falsch.hints.map((h) => h.code)).toEqual(['schemaStepsEntry']);
  });
});

// 4T-002773 (E1): Kennung und Nummer eines Pakets an einem Schritt.
describe('Schema-Schritte: Angaben eines Schritts aus einem Paket (4T-002773, E1)', () => {
  const mit = (schritte) =>
    definition(BIBLIOTHEK.replace('  lastId: 2\n', `  lastId: 2\n  schemaSteps:\n${schritte}`));
  const schritt = (n, mehr = '') =>
    `    - n: ${n}\n      op: setRequired\n      field: title\n${mehr}`;
  const paket = (kennung, nummer) => `      package: ${kennung}\n      packageStep: ${nummer}\n`;

  it('liest beide Angaben in das Ergebnis und damit in die stabile Form; eigene Schritte tragen keine', () => {
    const d = mit(schritt(1, paket('P-1', 1)) + schritt(2));
    expect(d.hints).toEqual([]);
    expect(d.schemaStand).toBe(2);
    expect(d.schemaSteps[0]).toEqual({
      n: 1,
      op: 'setRequired',
      field: 'title',
      package: 'P-1',
      packageStep: 1,
    });
    expect(d.schemaSteps[1]).not.toHaveProperty('package');
    expect(d.schemaSteps[1]).not.toHaveProperty('packageStep');
  });

  it('verlangt keine Reihenfolge der Nummern des Pakets', () => {
    const d = mit(schritt(1, paket('P-1', 2)) + schritt(2) + schritt(3, paket('P-1', 1)));
    expect(d.hints).toEqual([]);
    expect(d.schemaSteps.map((s) => s.packageStep)).toEqual([2, undefined, 1]);
  });

  it.each([
    ['Kennung allein', schritt(1, '      package: P-1\n')],
    ['Nummer allein', schritt(1, '      packageStep: 1\n')],
    ['leere Kennung', schritt(1, paket('""', 1))],
    ['Nummer 0', schritt(1, paket('P-1', 0))],
    ['Nummer als Bruch', schritt(1, paket('P-1', 1.5))],
    ['Nummer als Text', schritt(1, paket('P-1', '"1"'))],
    ['Kennung als Zahl', schritt(1, paket('7', 1))],
  ])('meldet einen fehlerhaften Eintrag: %s', (_fall, eintrag) => {
    const d = mit(eintrag);
    expect(d.schemaStand).toBeNull();
    expect(d.hints.map((h) => h.code)).toEqual(['schemaStepsEntry']);
  });

  it('meldet dasselbe Paar zweimal an der Position des zweiten Vorkommens', () => {
    const d = mit(schritt(1, paket('P-1', 1)) + schritt(2) + schritt(3, paket('P-1', 1)));
    expect(d.schemaStand).toBeNull();
    expect(d.hints).toEqual([expect.objectContaining({ code: 'schemaStepsEntry', name: '3' })]);
    // Dieselbe Nummer zweier Pakete ist kein doppeltes Paar.
    expect(mit(schritt(1, paket('P-1', 1)) + schritt(2, paket('P-2', 1))).schemaStand).toBe(2);
  });
});

// --- Aufzeichnung über den Schema-Auftrag ----------------------------------------------------

describe('Schema-Schritte: Aufzeichnung über den Schema-Auftrag (4T-002540, AK2, S7)', () => {
  it('jede der sechs Arten trägt genau einen Schritt mit der nächsten Nummer ein, im Beleg mit step', async () => {
    const b = bibliothek();
    const schema = auftrag(b);
    for (const [i, schritt] of FOLGE.entries()) {
      const ergebnis = await schema.fuehreAus(b.wurzel, { tabelle: 'Library.md', schritt });
      expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
      expect(ergebnis.schritt).toBe(i + 1);
      const d = definition(lies(b.library));
      expect(d.hints).toEqual([]);
      expect(d.schemaStand).toBe(i + 1);
      expect(d.schemaSteps[i].op).toBe(schritt.art);
      const belege = (await leseBelegDatei(b.library)).belege;
      expect(belege).toHaveLength(i + 1);
      expect(deuteDefinitionsBeleg(belege[i]).schritt).toBe(i + 1);
    }
    // Story AK6: Die Schema-Version des Steckbriefs bleibt unberührt.
    expect(lies(b.steckbrief)).toBe(STECKBRIEF);
    const schritte = definition(lies(b.library)).schemaSteps;
    expect(schritte).toEqual([
      {
        n: 1,
        op: 'addField',
        field: { name: 'isbn', type: 'string', label: 'ISBN' },
        after: 'title',
      },
      { n: 2, op: 'moveField', order: ['title', 'author', 'isbn', 'pages'] },
      { n: 3, op: 'renameField', from: 'isbn', to: 'code' },
      {
        n: 4,
        op: 'changeType',
        field: 'author',
        from: 'string',
        to: 'record',
        dropped: [],
        target: 'Authors',
      },
      { n: 5, op: 'deleteField', field: 'code' },
      { n: 6, op: 'setRequired', field: 'title' },
    ]);
  });

  // 4T-002541 (M5): Die Übernahme des Vorgabewerts reist im Schritt mit, nur wenn
  // sie Datensätze traf.
  it('Hinzufügen mit übernommenem Vorgabewert trägt fillDefault ein, sonst nicht', async () => {
    const mitVorgabe = { ...FOLGE[0], vorgabe: 'offen' };
    const b = bibliothek();
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: mitVorgabe,
      vorgabeUebernehmen: true,
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(lies(b.library)).toContain('      after: title\n      fillDefault: true\n');
    expect(definition(lies(b.library)).schemaSteps[0].fillDefault).toBe(true);

    const ohneWahl = bibliothek();
    await auftrag(ohneWahl).fuehreAus(ohneWahl.wurzel, {
      tabelle: 'Library.md',
      schritt: mitVorgabe,
    });
    expect(definition(lies(ohneWahl.library)).schemaSteps[0]).not.toHaveProperty('fillDefault');

    // Ohne Datensätze wurde nichts übernommen, also keine Angabe.
    const leer = bibliothek(BIBLIOTHEK.replace(/```perspective-records[\s\S]*```\n/, ''));
    await auftrag(leer).fuehreAus(leer.wurzel, {
      tabelle: 'Library.md',
      schritt: mitVorgabe,
      vorgabeUebernehmen: true,
    });
    const [schritt] = definition(lies(leer.library)).schemaSteps;
    expect(schritt.op).toBe('addField');
    expect(schritt).not.toHaveProperty('fillDefault');
  });

  it('der Beleg des Auftrags nennt keinen Eintrag für die Schritte selbst', async () => {
    const b = bibliothek();
    await auftrag(b).fuehreAus(b.wurzel, { tabelle: 'Library.md', schritt: FOLGE[0] });
    const [beleg] = (await leseBelegDatei(b.library)).belege;
    // Die Felder hinter der neuen Stelle wechseln ihre Position und stehen deshalb
    // mit im Beleg; die Liste der Schritte nicht.
    const namen = deuteDefinitionsBeleg(beleg).eintraege.map((e) => e.name);
    expect(namen).toContain('isbn');
    expect(namen.filter((n) => n.startsWith('db-table.'))).toEqual([]);
  });

  it('ein abgewiesener Auftrag trägt keinen Schritt ein und schreibt nichts', async () => {
    const b = bibliothek();
    const vorher = lies(b.library);
    const aus = await auftrag(b, { erweiterungAktiv: () => false }).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: FOLGE[5],
    });
    const unbekannt = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: { art: SCHEMA_ARTEN.pflicht, name: 'gibtEsNicht' },
    });
    const ungespeichert = await auftrag(b, { ungespeichert: () => true }).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: FOLGE[0],
    });
    for (const e of [aus, unbekannt, ungespeichert]) expect(e.ok).toBe(false);
    expect(lies(b.library)).toBe(vorher);
    expect(fs.existsSync(belegPfadFuer(b.library))).toBe(false);
  });

  it('eine fehlerhafte Liste hält den Auftrag an, bevor etwas geschrieben ist', async () => {
    const b = bibliothek(
      BIBLIOTHEK.replace(
        '  lastId: 2\n',
        '  lastId: 2\n  schemaSteps:\n    - n: 2\n      op: setRequired\n      field: title\n',
      ),
    );
    const vorher = lies(b.library);
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: FOLGE[0],
    });
    expect(ergebnis).toMatchObject({ ok: false, code: SCHRITT_CODES.fehlerhaft });
    expect(lies(b.library)).toBe(vorher);
    expect(fs.existsSync(belegPfadFuer(b.library))).toBe(false);
  });

  it('die Vorschau trägt keinen Schritt ein', async () => {
    const b = bibliothek();
    const vorher = lies(b.library);
    const antwort = await auftrag(b).vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: FOLGE[0],
    });
    expect(antwort.ok).toBe(true);
    expect(lies(b.library)).toBe(vorher);
  });
});

// --- Speichern im Editor ---------------------------------------------------------------------

describe('Schema-Schritte: kein Beleg des eigenen Schritt-Eintrags beim Speichern (4T-002540)', () => {
  it('ein unverändert gespeicherter Stand mit Schritten ist keine Definitions-Änderung', async () => {
    const b = bibliothek();
    await auftrag(b).fuehreAus(b.wurzel, { tabelle: 'Library.md', schritt: FOLGE[0] });
    const gespeichert = lies(b.library);
    expect(vergleicheDefinition(gespeichert, gespeichert).tabelleGeaendert).toBe(false);
    expect(definitionsEintraege(gespeichert, gespeichert)).toEqual([]);
  });

  it('eine Änderung des Anwenders nach einem Schritt belegt nur seine Änderung', async () => {
    const b = bibliothek();
    await auftrag(b).fuehreAus(b.wurzel, { tabelle: 'Library.md', schritt: FOLGE[0] });
    const gespeichert = lies(b.library);
    const bearbeitet = gespeichert.replace(
      '    - name: pages\n',
      '    - name: pages\n      label: Seiten\n',
    );
    expect(definitionsEintraege(gespeichert, bearbeitet).map((e) => e.name)).toEqual(['pages']);
  });
});

// --- Ohne Wirkung beim Öffnen (F13 A) --------------------------------------------------------

describe('Schema-Schritte: ohne Wirkung beim Einlesen und beim Index-Aufbau (4T-002540, AK4)', () => {
  // Ein Schritt, der angewandt das Feld «author» in «writer» umbenennen würde.
  const MIT_SCHRITT = BIBLIOTHEK.replace(
    '  lastId: 2\n',
    '  lastId: 2\n  schemaSteps:\n    - n: 1\n      op: renameField\n      from: author\n      to: writer\n',
  );

  function stand(wurzel) {
    return fs
      .readdirSync(wurzel)
      .sort()
      .map((name) => {
        const p = path.join(wurzel, name);
        return [name, fs.readFileSync(p, 'utf8'), fs.statSync(p).mtimeMs];
      });
  }

  it('Einlesen, Bestand, Katalog und Index schreiben nichts und wenden keinen Schritt an', async () => {
    const b = bibliothek(MIT_SCHRITT);
    const vorher = stand(b.wurzel);

    expect(definition(lies(b.library)).fields.map((f) => f.name)).toEqual([
      'title',
      'author',
      'pages',
    ]);
    const bestand = await leseTabellenBestand(fs.promises, b.library, 'Library');
    expect(bestand.ok).toBe(true);
    expect(bestand.fields.map((f) => f.name)).toEqual(['title', 'author', 'pages']);

    let index = backlinksFor(b.library, undefined, b.wurzel);
    offeneWurzeln.add(rootForActiveFile(b.library, b.wurzel));
    for (let i = 0; i < 500 && index.status === 'indexing'; i++) {
      await new Promise((fertig) => setTimeout(fertig, 10));
      index = backlinksFor(b.library, undefined, b.wurzel);
    }
    const { sicht } = backlinks.datenbankSicht(null, b.wurzel) || {};
    expect(sicht).toBeTruthy();
    const ueberblick = await katalogUeberblick({
      sicht,
      status: 'ready',
      fsp: fs.promises,
      cache: createDatabaseCatalogCache(),
    });
    const library = ueberblick.tabellen.find((t) => t.name === 'Library');
    expect(library).toMatchObject({ felder: 3, schemaStand: 1 });

    expect(stand(b.wurzel)).toEqual(vorher);
  });
});

// 4T-002539 Teil B (E-E): Ein Feld-Eintrag aus dem Text trägt Listen und Objekte;
// der Schreiber führt beide vollständig in Block-Schreibweise.
describe('Schema-Schritt: Feld-Eintrag mit Liste und Objekt (4T-002539)', () => {
  it('schreibt values als Liste und options als Objekt in Block-Schreibweise', () => {
    const text = '---\ndb-table:\n  fields:\n    - name: title\n---\n\n# T\n';
    const feld = {
      name: 'autor',
      type: 'record',
      options: { table: 'Authors' },
      values: ['a', 'b'],
    };
    const ergebnis = trageSchemaSchrittEin(text, {
      art: 'addField',
      angaben: { feld, stelle: 1, nach: 'title' },
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.text).toContain(
      '      field:\n        name: autor\n        type: record\n        options:\n' +
        '          table: Authors\n        values:\n          - a\n          - b\n      after: title\n',
    );
    const schritte = extractFrontmatter(ergebnis.text).data['db-table'].schemaSteps;
    expect(schritte[0].field).toEqual(feld);
  });

  it('nennt bei einem Eintrag ohne Typ den Vorgabe-Typ ausdrücklich', () => {
    const text = '---\ndb-table:\n  fields:\n    - name: title\n---\n';
    const ergebnis = trageSchemaSchrittEin(text, {
      art: 'addField',
      angaben: { feld: { name: 'isbn', default: 'x' }, stelle: 1, nach: 'title' },
    });
    expect(ergebnis.ok).toBe(true);
    const schritt = extractFrontmatter(ergebnis.text).data['db-table'].schemaSteps[0];
    expect(schritt.field).toEqual({ name: 'isbn', type: 'string', default: 'x' });
  });
});
