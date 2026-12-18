// 4T-002535 (Epic 3E-000267, F5 A, F6 A, S5, O11, O12, O13): Feld umbenennen
// über den Schema-Auftrag — beide Ablage-Formen, die eigene Definition, das
// Nachziehen der Masken (`field`, `value`, `when`), der Abfrage-Datei, der
// Listen-Maske mit Verweis-Pfad, des Abfrage-Blocks in einem gewöhnlichen
// Dokument und von `this.<Name>` in einer Sicht der Kartei-Tabelle; was
// unberührt bleibt (`this.<Name>` einer gewöhnlichen Abfrage-Datei, freier Text,
// Zeichenketten, die Abfrage der Datei-Ebene über den Kartei-Ordner als mögliche
// Fundstelle); die Abweisungen, der Beleg mit beiden Namen und die
// Schritt-Beschreibung.
//
// **Echte Sperr-Verwaltung, echte Klammer, echter Wiederanlauf, echtes
// Dateisystem** in Temp-Ordnern (Muster `db-schema-auftrag.test.js`); die Sicht
// des Bereichs entsteht wie in `db-verwendung-feld.test.js` aus Datei-Liste und
// Marken.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { SCHEMA_CODES, erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { PLAN_CODES, SCHEMA_ARTEN } from '../../src/main/database/schema-auftrag-plan.js';
import {
  UMBENENNEN_CODES,
  benenneDefinitionUm,
  nameLesbar,
} from '../../src/main/database/schema-umbenennen-plan.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { belegPfadFuer, leseBelegDatei } from '../../src/main/database/change-log.js';
import { deuteDefinitionsBeleg } from '../../src/main/database/definitions-beleg.js';
import { verwendungDesFeldes } from '../../src/main/database/verwendung-feld.js';
import { NACHZIEHEN_CODES, planeNachziehen } from '../../src/main/database/schema-umbenennen.js';
import { maskenPlatzhalter } from '../../src/shared/database/feld-stellen.js';
import { datensatzRumpf } from '../../src/shared/database/record-segment.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { parseTableDefinition } from '../../src/shared/database/table-definition.js';
import { planeZerlegung } from '../../src/shared/document-split.js';
import { teilungsOptionen } from '../../src/main/documents/teilungs-optionen.js';

let tmpDirs = [];
afterEach(() => {
  for (const dir of tmpDirs)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  tmpDirs = [];
});

const KONFIG = { leseKonfig: async () => undefined };
const lies = (pfad) => fs.readFileSync(pfad, 'utf8');
const definition = (text) => parseTableDefinition(extractFrontmatter(text).data);
const roh = (text) => extractFrontmatter(text).data['db-table'];

// --- Bereich ---------------------------------------------------------------------------------

const BUECHER = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title',
  '    - name: author',
  '    - name: pages # Seitenzahl',
  '      type: number',
  '      label: "pages total"',
  '      check: value > 0',
  '    - name: onLoan',
  '      type: boolean',
  '      editable: pages > 0',
  '  key: [title, pages]',
  '  display: pages',
  '  checks:',
  '    - pages < 5000',
  `    - rule: 'Pages > 0 AND title != "pages"'`,
  '      message: Seiten und pages',
  '  editable: pages > 1',
  '  lastId: 2',
  '---',
  '',
  'Die Bücher; pages steht hier als freier Text.',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| Lem',
  '| 204',
  '| ',
  '|- id="r-00002"',
  '| Erdsee',
  '| Le Guin',
  '| 180',
  '| x',
  '```',
  '',
];

const AUSLEIHEN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: book',
  '      type: record',
  '      options:',
  '        table: Library',
  '    - name: note',
  '  lastId: 0',
  '---',
  '',
];

const MASKE = [
  '---',
  'db-form:',
  '  table: Library',
  '---',
  '',
  '**Seiten:** {{field:pages}}',
  '',
  'Lesezeit: {{value:pages / 40}} Tage',
  '',
  '{{when:pages > 500}}',
  'Ein langes Buch.',
  '{{end}}',
  '',
  'Freier Text nennt pages, \\{{field:pages}} ist maskiert.',
  '',
];

const LISTE = [
  '---',
  'db-query:',
  '  editable: true',
  '---',
  '',
  '```perspective-query',
  'TABLE RECORDS book, book.pages, note',
  'FROM "Loans"',
  '```',
  '',
];

const ABFRAGE = [
  '---',
  'db-query:',
  'minpages: 100',
  '---',
  '',
  '```perspective-query',
  'TABLE RECORDS author, pages',
  'FROM "Library"',
  'WHERE pages > this.minpages AND title != "pages"',
  'SORT pages DESC',
  '```',
  '',
];

const NOTIZ = [
  '# Notiz',
  '',
  '```perspective-query',
  'LIST RECORDS FROM "Loans" WHERE book.pages > 100',
  '```',
  '',
  '```perspective-query',
  'LIST FROM "Library" WHERE pages > 3',
  '```',
  '',
];

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schema-umbenennen-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

function lege(wurzel, dateien, rel, zeilen, marke = null) {
  const pfad = path.join(wurzel, rel);
  fs.mkdirSync(path.dirname(pfad), { recursive: true });
  fs.writeFileSync(pfad, Array.isArray(zeilen) ? zeilen.join('\n') : zeilen, 'utf8');
  dateien.set(pfad, marke);
  return pfad;
}

function sichtAus(dateien) {
  const marken = new Map([...dateien].filter(([, m]) => m).map(([p, m]) => [p, [m]]));
  return { files: new Map([...dateien.keys()].map((p) => [p, {}])), dbKindsPerFile: marken };
}

function buecherBereich() {
  const wurzel = bereich();
  const dateien = new Map();
  const p = {
    buecher: lege(wurzel, dateien, 'Library.md', BUECHER, 'table'),
    ausleihen: lege(wurzel, dateien, 'Loans.md', AUSLEIHEN, 'table'),
    maske: lege(wurzel, dateien, 'Library Form.md', MASKE, 'form'),
    liste: lege(wurzel, dateien, 'Loans List.md', LISTE, 'query'),
    abfrage: lege(wurzel, dateien, 'Long Books.md', ABFRAGE, 'query'),
    notiz: lege(wurzel, dateien, 'Notiz.md', NOTIZ),
  };
  return { wurzel, dateien, p };
}

const AUTOREN = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: name',
  '    - name: born',
  '      type: number',
  '  key: name',
  '  views:',
  '    - Books by this author',
  '  lastId: 3',
  '---',
  '',
];

const SICHT = [
  '---',
  'db-query:',
  '---',
  '',
  '```perspective-query',
  'TABLE RECORDS title FROM "Library2" WHERE author = this.born',
  '```',
  '',
];

const GEWOEHNLICHE_ABFRAGE = [
  '---',
  'db-query:',
  'born: 1',
  '---',
  '',
  '```perspective-query',
  'TABLE RECORDS title FROM "Library2" WHERE author = this.born',
  '```',
  '',
];

const DATEI_ABFRAGE = [
  '# Autoren',
  '',
  '```perspective-query',
  'LIST FROM "Authors" WHERE born > 1900',
  '```',
  '',
];

const BUECHER2 = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title',
  '    - name: author',
  '  lastId: 0',
  '---',
  '',
];

function karte(id, name, born) {
  const zeilen = ['---', `db-record: ${id}`, `name: ${name}`];
  if (born !== null) zeilen.push(`born: ${born} # Jahr`);
  zeilen.push('---', '', `# ${name}`, '', 'Freitext nennt born und born: 1.', '');
  return zeilen;
}

function karteiBereich() {
  const wurzel = bereich();
  const dateien = new Map();
  const p = {
    kopf: lege(wurzel, dateien, 'Authors/Authors.md', AUTOREN, 'table'),
    eco: lege(wurzel, dateien, 'Authors/Eco.md', karte('r-00001', 'Umberto Eco', 1932), 'record'),
    lem: lege(wurzel, dateien, 'Authors/Lem.md', karte('r-00002', 'Lem', 1921), 'record'),
    ohne: lege(wurzel, dateien, 'Authors/Anonym.md', karte('r-00003', 'Anonym', null), 'record'),
    sicht: lege(wurzel, dateien, 'Authors/Books by this author.md', SICHT, 'query'),
    buecher: lege(wurzel, dateien, 'Library2.md', BUECHER2, 'table'),
    abfrage: lege(wurzel, dateien, 'By Born.md', GEWOEHNLICHE_ABFRAGE, 'query'),
    dateiAbfrage: lege(wurzel, dateien, 'Autoren.md', DATEI_ABFRAGE),
  };
  return { wurzel, dateien, p };
}

// --- Auftrag ---------------------------------------------------------------------------------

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
    ...deps,
  });
}

const umbenennen = (name, neuerName) => ({ art: SCHEMA_ARTEN.umbenennen, name, neuerName });

function alleTexte(b) {
  return new Map([...b.dateien.keys()].map((p) => [p, lies(p)]));
}

// --- Tabellen-Form und eigene Definition -----------------------------------------------------

describe('Feld umbenennen: Tabellen-Form und eigene Definition (4T-002535, AK2, AK4, S5)', () => {
  it('AK2 lässt die Datensatz-Zeilen zeichengleich und nennt in der Definition den neuen Namen', async () => {
    const b = buecherBereich();
    const vorher = lies(b.p.buecher);
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    const nachher = lies(b.p.buecher);
    expect(datensatzRumpf(nachher).rumpf).toBe(datensatzRumpf(vorher).rumpf);
    expect(extractFrontmatter(nachher).body).toBe(extractFrontmatter(vorher).body);
    expect(definition(nachher).fields.map((f) => f.name)).toEqual([
      'title',
      'author',
      'pageCount',
      'onLoan',
    ]);
    expect(ergebnis.geschriebeneDatensaetze).toBe(0);
  });

  it('AK4 nennt in Schlüssel, Anzeige-Form, Regeln und editable den neuen Namen, nie in einer Zeichenkette', async () => {
    const b = buecherBereich();
    await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    const text = lies(b.p.buecher);
    const r = roh(text);
    expect(r.key).toEqual(['title', 'pageCount']);
    expect(r.display).toBe('pageCount');
    expect(r.checks).toEqual([
      'pageCount < 5000',
      { rule: 'pageCount > 0 AND title != "pages"', message: 'Seiten und pages' },
    ]);
    expect(r.editable).toBe('pageCount > 1');
    expect(r.fields[3].editable).toBe('pageCount > 0');
    expect(r.fields[2].label).toBe('pages total');
    // Kommentar und Schreibweise der Zeile bleiben.
    expect(text).toContain('    - name: pageCount # Seitenzahl\n');
    // Schlüssel-Prüfung und Verweis-Auflösung lesen den Schlüssel unverändert.
    const def = definition(text);
    expect(def.key).toEqual(['title', 'pageCount']);
    expect(def.display).toBe('pageCount');
    expect(def.hints.filter((h) => /Unknown/.test(h.code))).toEqual([]);
  });

  it('AK2 zieht die Lese-Hilfe jedes Folge-Segments nach, ohne eine Datensatz-Zeile zu ändern', async () => {
    const wurzel = bereich();
    const dateien = new Map();
    const records = Array.from({ length: 30 }, (_, i) => [
      `|- id="r-${String(i + 1).padStart(5, '0')}"`,
      `| Titel ${i + 1}`,
      `| Autor ${i + 1}`,
      `| ${100 + i}`,
    ]).flat();
    const text = [
      '---',
      'db-table:',
      '  fields:',
      '    - name: title',
      '    - name: author',
      '    - name: pages',
      '      type: number',
      '  lastId: 30',
      '---',
      '',
      '```perspective-records',
      ...records,
      '```',
      '',
    ].join('\n');
    const geplant = planeZerlegung({
      text,
      base: 'Gross',
      schwelle: 500,
      bestand: [],
      segmentFelder: teilungsOptionen(text).segmentFelder,
    });
    expect(geplant.teile.length).toBeGreaterThanOrEqual(3);
    const pfade = geplant.teile.map((t) =>
      lege(wurzel, dateien, `${t.basename}.md`, t.text, 'table'),
    );
    const vorher = pfade.map((p) => datensatzRumpf(lies(p)).rumpf);
    const ergebnis = await auftrag({ dateien }).fuehreAus(wurzel, {
      tabelle: 'Gross.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(pfade.map((p) => datensatzRumpf(lies(p)).rumpf)).toEqual(vorher);
    for (const p of pfade.slice(1))
      expect(extractFrontmatter(lies(p)).data['db-fields']).toBe('title | author | pageCount');
  });
});

// --- Fremde Dateien --------------------------------------------------------------------------

describe('Feld umbenennen: Nachziehen fremder Dateien (4T-002535, AK5, F5 A, O11)', () => {
  it('AK5 schreibt die Masken-Platzhalter field, value und when um, nicht freien und maskierten Text', async () => {
    const b = buecherBereich();
    await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    expect(lies(b.p.maske)).toBe(
      MASKE.join('\n')
        .replace('{{field:pages}}', '{{field:pageCount}}')
        .replace('{{value:pages / 40}}', '{{value:pageCount / 40}}')
        .replace('{{when:pages > 500}}', '{{when:pageCount > 500}}'),
    );
  });

  it('AK5 schreibt die Abfrage-Datei um; this.<Name> und die Zeichenkette bleiben', async () => {
    const b = buecherBereich();
    await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    expect(lies(b.p.abfrage)).toBe(
      ABFRAGE.join('\n')
        .replace('author, pages', 'author, pageCount')
        .replace('WHERE pages >', 'WHERE pageCount >')
        .replace('SORT pages', 'SORT pageCount'),
    );
    expect(lies(b.p.abfrage)).toContain('this.minpages AND title != "pages"');
  });

  it('AK7 schreibt das Feld über einen Verweis-Pfad aus einer anderen Tabelle um, nur das Segment', async () => {
    const b = buecherBereich();
    await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    expect(lies(b.p.liste)).toContain('TABLE RECORDS book, book.pageCount, note');
  });

  it('O11 schreibt den Abfrage-Block eines gewöhnlichen Dokuments um, nicht die Abfrage der Datei-Ebene', async () => {
    const b = buecherBereich();
    await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    const notiz = lies(b.p.notiz);
    expect(notiz).toContain('LIST RECORDS FROM "Loans" WHERE book.pageCount > 100');
    expect(notiz).toContain('LIST FROM "Library" WHERE pages > 3');
  });

  it('AK5 nach dem Umbenennen nennt der Nachweis den alten Namen nirgends mehr, den neuen an denselben Stellen', async () => {
    const b = buecherBereich();
    const sicht = sichtAus(b.dateien);
    const frage = (feld) =>
      verwendungDesFeldes({ fsp: fs.promises, wurzel: b.wurzel, sicht, tabelle: 'Library', feld });
    const vorher = (await frage('pages')).fundstellen.filter((s) => s.art !== 'definition');
    await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    const alt = (await frage('pages')).fundstellen;
    expect(alt.filter((s) => typeof s.zeile === 'number')).toEqual([]);
    const neu = (await frage('pageCount')).fundstellen.filter((s) => s.art !== 'definition');
    expect(neu.map((s) => [s.pfad, s.zeile, s.spalte])).toEqual(
      vorher.map((s) => [s.pfad, s.zeile, s.spalte]),
    );
  });
});

// --- Kartei-Form -----------------------------------------------------------------------------

describe('Feld umbenennen: Kartei-Form (4T-002535, AK3, AK5, F6 A, O12, O13)', () => {
  it('AK3 schreibt in jeder Karteikarte allein die Zeile mit dem alten Namen um, ohne Beleg je Karteikarte', async () => {
    const b = karteiBereich();
    const vorher = alleTexte(b);
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Authors/Authors.md',
      schritt: umbenennen('born', 'birthDate'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    for (const p of [b.p.eco, b.p.lem])
      expect(lies(p)).toBe(vorher.get(p).replace('\nborn: ', '\nbirthDate: '));
    // Eine Karteikarte ohne die Angabe wird nicht geschrieben.
    expect(lies(b.p.ohne)).toBe(vorher.get(b.p.ohne));
    for (const p of [b.p.eco, b.p.lem, b.p.ohne])
      expect(fs.existsSync(belegPfadFuer(p))).toBe(false);
    expect(ergebnis.geschriebeneDatensaetze).toBe(2);
    expect(definition(lies(b.p.kopf)).fields.map((f) => f.name)).toEqual(['name', 'birthDate']);
  });

  it('O12 schreibt this.<Name> in einer Sicht der Kartei-Tabelle mit, nicht in einer gewöhnlichen Abfrage-Datei', async () => {
    const b = karteiBereich();
    const vorher = alleTexte(b);
    await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Authors/Authors.md',
      schritt: umbenennen('born', 'birthDate'),
    });
    expect(lies(b.p.sicht)).toBe(vorher.get(b.p.sicht).replace('this.born', 'this.birthDate'));
    expect(lies(b.p.abfrage)).toBe(vorher.get(b.p.abfrage));
  });

  it('O13 nennt die Abfrage der Datei-Ebene über den Kartei-Ordner als mögliche Fundstelle und schreibt sie nicht um', async () => {
    const b = karteiBereich();
    const vorher = alleTexte(b);
    const schema = auftrag(b);
    const vorschau = await schema.vorschau(b.wurzel, {
      tabelle: 'Authors/Authors.md',
      schritt: umbenennen('born', 'birthDate'),
    });
    expect(vorschau.ok, JSON.stringify(vorschau)).toBe(true);
    expect(vorschau.moeglicheFundstellen).toEqual([
      expect.objectContaining({
        datei: 'Autoren.md',
        art: 'dateiAbfrage',
        zeile: 4,
        text: 'LIST FROM "Authors" WHERE born > 1900',
      }),
    ]);
    expect(vorschau.fundstellen.map((s) => s.art)).not.toContain('dateiAbfrage');
    expect(vorschau.karteikarten).toBe(2);
    await schema.fuehreAus(b.wurzel, {
      tabelle: 'Authors/Authors.md',
      schritt: umbenennen('born', 'birthDate'),
    });
    expect(lies(b.p.dateiAbfrage)).toBe(vorher.get(b.p.dateiAbfrage));
  });

  it('weist ab, wenn eine Karteikarte den neuen Namen schon als eigene Angabe trägt, und nennt sie', async () => {
    const b = karteiBereich();
    fs.writeFileSync(
      b.p.lem,
      lies(b.p.lem).replace('name: Lem', 'name: Lem\nbirthdate: 1'),
      'utf8',
    );
    const vorher = alleTexte(b);
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Authors/Authors.md',
      schritt: umbenennen('born', 'birthDate'),
    });
    expect(ergebnis).toMatchObject({
      ok: false,
      code: PLAN_CODES.karteikarteFuehrtNamen,
      feld: 'birthDate',
      dateien: [b.p.lem],
    });
    expect(alleTexte(b)).toEqual(vorher);
  });
});

// --- Nur die Schreibweise (O14) --------------------------------------------------------------

describe('Feld umbenennen: nur in der Schreibweise (4T-002535, AK6, O14)', () => {
  it('O14 Tabellen-Form: Definition und alle Fundstellen tragen die neue Schreibweise, die Datensätze bleiben', async () => {
    const b = buecherBereich();
    const vorher = alleTexte(b);
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'Pages'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    const text = lies(b.p.buecher);
    expect(datensatzRumpf(text).rumpf).toBe(datensatzRumpf(vorher.get(b.p.buecher)).rumpf);
    const r = roh(text);
    expect(r.fields.map((f) => f.name)).toEqual(['title', 'author', 'Pages', 'onLoan']);
    expect(r.key).toEqual(['title', 'Pages']);
    expect(r.display).toBe('Pages');
    expect(r.checks[0]).toBe('Pages < 5000');
    expect(r.editable).toBe('Pages > 1');
    expect(r.fields[3].editable).toBe('Pages > 0');
    expect(lies(b.p.maske)).toBe(
      MASKE.join('\n')
        .replace('{{field:pages}}', '{{field:Pages}}')
        .replace('{{value:pages / 40}}', '{{value:Pages / 40}}')
        .replace('{{when:pages > 500}}', '{{when:Pages > 500}}'),
    );
    expect(lies(b.p.abfrage)).toContain('TABLE RECORDS author, Pages');
    expect(lies(b.p.abfrage)).toContain('SORT Pages DESC');
    expect(lies(b.p.liste)).toContain('TABLE RECORDS book, book.Pages, note');
    expect(lies(b.p.notiz)).toContain('WHERE book.Pages > 100');
  });

  it('O14 Tabellen-Form: die Lese-Hilfe jedes Folge-Segments trägt die neue Schreibweise', async () => {
    const wurzel = bereich();
    const dateien = new Map();
    const records = Array.from({ length: 30 }, (_, i) => [
      `|- id="r-${String(i + 1).padStart(5, '0')}"`,
      `| Titel ${i + 1}`,
      `| ${100 + i}`,
    ]).flat();
    const text = [
      '---',
      'db-table:',
      '  fields:',
      '    - name: title',
      '    - name: pages',
      '      type: number',
      '  lastId: 30',
      '---',
      '',
      '```perspective-records',
      ...records,
      '```',
      '',
    ].join('\n');
    const geplant = planeZerlegung({
      text,
      base: 'Gross',
      schwelle: 400,
      bestand: [],
      segmentFelder: teilungsOptionen(text).segmentFelder,
    });
    expect(geplant.teile.length).toBeGreaterThanOrEqual(2);
    const pfade = geplant.teile.map((t) =>
      lege(wurzel, dateien, `${t.basename}.md`, t.text, 'table'),
    );
    const ergebnis = await auftrag({ dateien }).fuehreAus(wurzel, {
      tabelle: 'Gross.md',
      schritt: umbenennen('pages', 'Pages'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    for (const p of pfade.slice(1))
      expect(extractFrontmatter(lies(p)).data['db-fields']).toBe('title | Pages');
  });

  it('O14 Kartei-Form: die Zeile jeder Karteikarte und die Sicht tragen die neue Schreibweise', async () => {
    const b = karteiBereich();
    const vorher = alleTexte(b);
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Authors/Authors.md',
      schritt: umbenennen('born', 'Born'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    for (const p of [b.p.eco, b.p.lem])
      expect(lies(p)).toBe(vorher.get(p).replace('\nborn: ', '\nBorn: '));
    expect(lies(b.p.ohne)).toBe(vorher.get(b.p.ohne));
    expect(ergebnis.geschriebeneDatensaetze).toBe(2);
    expect(definition(lies(b.p.kopf)).fields.map((f) => f.name)).toEqual(['name', 'Born']);
    expect(lies(b.p.sicht)).toBe(vorher.get(b.p.sicht).replace('this.born', 'this.Born'));
  });

  it('O14 weist den Namen eines anderen Feldes weiter ab, auch wenn er sich nur in der Schreibung unterscheidet', async () => {
    const b = karteiBereich();
    const vorher = alleTexte(b);
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Authors/Authors.md',
      schritt: umbenennen('born', 'Name'),
    });
    expect(ergebnis).toMatchObject({ ok: false, code: PLAN_CODES.feldVorhanden, feld: 'Name' });
    expect(alleTexte(b)).toEqual(vorher);
  });
});

// --- Vorschau, Abweisungen, Spur -------------------------------------------------------------

describe('Feld umbenennen: Vorschau, Abweisungen und Spur (4T-002535, AK5, AK6)', () => {
  it('AK5 listet in der Vorschau jede Fundstelle mit Datei, Art, Zeile und Text und schreibt nichts', async () => {
    const b = buecherBereich();
    const vorher = alleTexte(b);
    const antwort = await auftrag(b).vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    expect(antwort.ok, JSON.stringify(antwort)).toBe(true);
    const jeDatei = (datei) => antwort.fundstellen.filter((s) => s.datei === datei);
    expect(jeDatei('Library Form.md').map((s) => [s.art, s.zeile, s.text])).toEqual([
      ['maske', 6, '**Seiten:** {{field:pages}}'],
      ['maske', 8, 'Lesezeit: {{value:pages / 40}} Tage'],
      ['maske', 10, '{{when:pages > 500}}'],
    ]);
    expect(jeDatei('Long Books.md')).toHaveLength(3);
    expect(jeDatei('Loans List.md').map((s) => s.art)).toEqual(['listenmaske']);
    expect(jeDatei('Notiz.md').map((s) => s.art)).toEqual(['abfrageBlock']);
    expect(jeDatei('Library.md').map((s) => s.angabe)).toEqual(
      expect.arrayContaining(['key', 'display', 'checks', 'editable', 'fieldEditable']),
    );
    expect(antwort.moeglicheFundstellen).toEqual([]);
    expect(antwort.dateien.sort()).toEqual(
      ['Library Form.md', 'Library.md', 'Loans List.md', 'Long Books.md', 'Notiz.md'].sort(),
    );
    expect(alleTexte(b)).toEqual(vorher);
  });

  it.each([
    ['ein leerer Name', '  ', PLAN_CODES.feldUngueltig],
    ['der Name eines anderen Feldes in anderer Schreibung', 'Title', PLAN_CODES.feldVorhanden],
    ['der zeichengleiche eigene Name', 'pages', PLAN_CODES.feldVorhanden],
    [
      'ein Name, den die Abfrage-Sprache nicht als Feld liest',
      'page count',
      UMBENENNEN_CODES.nameNichtLesbar,
    ],
  ])('AK6 weist %s ab und ändert nichts', async (_f, neu, code) => {
    const b = buecherBereich();
    const vorher = alleTexte(b);
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', neu),
    });
    expect(ergebnis).toMatchObject({ ok: false, code });
    expect(alleTexte(b)).toEqual(vorher);
    expect(fs.existsSync(belegPfadFuer(b.p.buecher))).toBe(false);
  });

  it('weist ab, wenn eine Masken-Datei ungespeicherte Änderungen trägt, und nennt sie', async () => {
    const b = buecherBereich();
    const vorher = alleTexte(b);
    const ergebnis = await auftrag(b, { ungespeichert: (p) => p === b.p.maske }).fuehreAus(
      b.wurzel,
      { tabelle: 'Library.md', schritt: umbenennen('pages', 'pageCount') },
    );
    expect(ergebnis).toMatchObject({ ok: false, code: SCHEMA_CODES.ungespeichert });
    expect(ergebnis.dateien).toEqual([b.p.maske]);
    expect(alleTexte(b)).toEqual(vorher);
  });

  it('weist ohne bereite Sicht des Bereichs ab, statt ohne Nachweis umzubenennen', async () => {
    const b = buecherBereich();
    const ergebnis = await auftrag(b, {
      tabellenSicht: () => ({ status: 'unavailable' }),
    }).vorschau(b.wurzel, { tabelle: 'Library.md', schritt: umbenennen('pages', 'pageCount') });
    expect(ergebnis).toMatchObject({ ok: false, code: SCHEMA_CODES.nachweisFehlt });
  });

  it('AK6 schreibt genau einen Definitions-Beleg mit altem und neuem Namen; ältere Belege bleiben', async () => {
    const b = buecherBereich();
    const schema = auftrag(b);
    const erst = await schema.fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: { art: SCHEMA_ARTEN.verschieben, name: 'onLoan', richtung: 'up' },
    });
    expect(erst.ok).toBe(true);
    const aeltere = lies(belegPfadFuer(b.p.buecher));
    const ergebnis = await schema.fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    expect(ergebnis.ok).toBe(true);
    const text = lies(belegPfadFuer(b.p.buecher));
    expect(text.startsWith(aeltere)).toBe(true);
    const belege = (await leseBelegDatei(b.p.buecher)).belege;
    expect(belege).toHaveLength(2);
    const eintraege = deuteDefinitionsBeleg(belege[1]).eintraege;
    expect(eintraege).toEqual(
      expect.arrayContaining([
        { name: 'pages', art: 'entfernt', angabe: false },
        { name: 'pageCount', art: 'hinzugefuegt', angabe: false },
      ]),
    );
    expect(aeltere).not.toContain('pageCount');
  });

  it('S12 übergibt die Schritt-Beschreibung mit altem und neuem Namen an die Naht', async () => {
    const b = buecherBereich();
    const naht = vi.fn((text) => text);
    const ergebnis = await auftrag(b, { trageSchrittEin: naht }).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('Pages', 'pageCount'),
    });
    expect(ergebnis.ok).toBe(true);
    expect(naht).toHaveBeenCalledTimes(1);
    expect(naht.mock.calls[0][1]).toEqual({
      art: 'renameField',
      angaben: { feld: 'pages', neu: 'pageCount' },
    });
  });
});

// --- Die Definition im Text ------------------------------------------------------------------

describe('Feld umbenennen: Definition im Text (4T-002535, S5)', () => {
  it('liest einen Namen nur dann als lesbar, wenn die Abfrage-Sprache ihn als ein Feld liest', () => {
    expect(nameLesbar('pageCount')).toBe(true);
    expect(nameLesbar('page_count2')).toBe(true);
    expect(nameLesbar('page count')).toBe(false);
    expect(nameLesbar('and')).toBe(false);
    expect(nameLesbar('Seitenzahl-gesamt')).toBe(true);
    expect(nameLesbar('pages(1)')).toBe(false);
  });

  it('weist eine Regel ab, die der zeilenweise Weg nicht sicher trifft, statt zu raten', () => {
    const text = [
      '---',
      'db-table:',
      '  fields:',
      '    - name: pages',
      '  checks:',
      '    - >-',
      '      pages',
      '      > 0',
      '---',
      '',
    ].join('\n');
    expect(benenneDefinitionUm(text, 'pages', 'pageCount')).toEqual({
      ok: false,
      code: UMBENENNEN_CODES.nichtZeilenweise,
    });
  });

  it('benennt ohne Regel auch in einen Namen mit Leerzeichen um, in Anführungszeichen', () => {
    const text = [
      '---',
      'db-table:',
      '  fields:',
      '    - name: pages',
      '  key: pages',
      '---',
      '',
    ].join('\n');
    const um = benenneDefinitionUm(text, 'pages', 'page count');
    expect(um.ok).toBe(true);
    expect(roh(um.text)).toMatchObject({ fields: [{ name: 'page count' }], key: 'page count' });
  });
});

// --- Nacharbeit aus dem Sicherheits-Review vom 2026-11-07 ---------------------------------

// Eine kleine Tabelle, deren Feld «author» allein in einem field-Platzhalter steht.
function kurzBereich() {
  const wurzel = bereich();
  const dateien = new Map();
  const tabelle = '---\ndb-table:\n  fields:\n    - name: title\n    - name: author\n---\n';
  const form =
    '---\ndb-form:\n  table: Kurz\n---\n\n**Autor:** {{field:author}} und {{field:title}}\n';
  const kopf = lege(wurzel, dateien, 'Kurz.md', tabelle, 'table');
  return { wurzel, dateien, kopf, maske: lege(wurzel, dateien, 'Kurz Form.md', form, 'form') };
}
const kurz = (b, neu) =>
  auftrag(b).fuehreAus(b.wurzel, { tabelle: 'Kurz.md', schritt: umbenennen('author', neu) });

describe('Feld umbenennen: Masken-Platzhalter (Sicherheits-Review 2026-11-07)', () => {
  it('weist einen Namen mit Platzhalter-Klammern ab; ein Name mit Leerzeichen bleibt lesbar', async () => {
    const b = kurzBereich();
    const vorher = alleTexte(b);
    for (const neu of ['a{{b', 'x}}{{value:y'])
      expect(await kurz(b, neu)).toMatchObject({ ok: false, code: PLAN_CODES.feldUngueltig });
    expect(alleTexte(b)).toEqual(vorher);
    expect((await kurz(b, 'Mein Autor')).ok).toBe(true);
    const koerper = extractFrontmatter(lies(b.maske)).body;
    expect(koerper).toContain('{{field:Mein Autor}} und {{field:title}}');
    expect(maskenPlatzhalter(koerper).map((p) => p.name)).toEqual(['Mein Autor', 'title']);
  });

  it('nimmt einen Namen mit Leerzeichen auch wieder zurück, Definition und Maske (4T-003235)', async () => {
    const b = kurzBereich();
    const vorher = [lies(b.maske), roh(lies(b.kopf)).fields];
    expect((await kurz(b, 'Mein Autor')).ok).toBe(true);
    const zurueck = { tabelle: 'Kurz.md', schritt: umbenennen('Mein Autor', 'author') };
    expect((await auftrag(b).fuehreAus(b.wurzel, zurueck)).ok).toBe(true);
    expect([lies(b.maske), roh(lies(b.kopf)).fields]).toEqual(vorher);
  });

  it('weist in der Gegenprobe ab, wenn der neue Name die Platzhalter aufbräche', async () => {
    const b = kurzBereich();
    const plan = { dateien: [] };
    const ergebnis = await planeNachziehen({
      ...{ fsp: fs.promises, wurzel: b.wurzel, sicht: sichtAus(b.dateien), kopf: b.kopf },
      ...{ alt: 'author', neu: 'x}}{{value:y', plan },
    });
    expect(ergebnis).toMatchObject({ ok: false, code: NACHZIEHEN_CODES.platzhalter });
    expect([ergebnis.dateien, plan.dateien]).toEqual([[b.maske], []]);
  });
});
