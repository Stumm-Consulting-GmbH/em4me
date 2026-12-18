// 4T-002537 (Epic 3E-000267, F8 B, S4, S5): Feld löschen über den Schema-Auftrag —
// Entfernen in beiden Ablage-Formen (Feld am Anfang, in der Mitte und am Ende, die
// folgenden Zellen rücken nach), die geteilte Tabelle mit mehreren Segmenten, die
// Vorschau mit Zahl der gefüllten Werte, Verwendungen, Wegfall von Schlüssel und
// Anzeige-Form und den Verweis-Spalten, die über den Schlüssel zeigen, die
// Angaben der eigenen Definition, die mit dem Feld entfallen, der Beleg mit den
// entfernten Werten je Datensatz, das Feld ohne Werte, Abbruch, Abweisungen und
// die Schritt-Beschreibung.
//
// **Echte Sperr-Verwaltung, echte Klammer, echter Wiederanlauf, echtes
// Dateisystem** in Temp-Ordnern (Muster `db-schema-typ-wechsel.test.js`); die Sicht
// des Bereichs entsteht aus Datei-Liste und Marken. Gemessen wird an der Platte:
// Jeder verbleibende Wert wird nach dem Löschen über die geänderte Definition
// gelesen und muss bei seinem Feld stehen.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { SCHEMA_CODES, erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { PLAN_CODES, SCHEMA_ARTEN } from '../../src/main/database/schema-auftrag-plan.js';
import { LOESCHEN_CODES, loescheFeldImText } from '../../src/main/database/schema-loeschen-plan.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { belegPfadFuer, leseBelegDatei } from '../../src/main/database/change-log.js';
import { deuteDefinitionsBeleg } from '../../src/main/database/definitions-beleg.js';
import { datensatzRumpf } from '../../src/shared/database/record-segment.js';
import { parseRecordBlock } from '../../src/shared/database/record-block.js';
import { zellTexte } from '../../src/shared/database/record-write.js';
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

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schema-loeschen-'));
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

function alleTexte(dateien) {
  return new Map([...dateien.keys()].map((p) => [p, lies(p)]));
}

const ALLE_RECHTE = async () => ({ status: 'ready', rolle: null, rechte: {} });

function auftrag(dateien, deps = {}) {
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
    tabellenSicht: () => ({ status: 'ready', sicht: sichtAus(dateien) }),
    jetzt: () => '2026-11-05T12:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
    warteAbstaende: [],
    ...deps,
  });
}

const loesche = (name) => ({ art: SCHEMA_ARTEN.loeschen, name });

// Die Werte je Datensatz-Kennung, gelesen über die Definition der Datei.
function werteJeDatensatz(texte, kopfText) {
  const fields = definition(kopfText).fields;
  const werte = new Map();
  for (const text of texte) {
    const rumpf = datensatzRumpf(text);
    if (!rumpf) continue;
    for (const r of parseRecordBlock(rumpf.rumpf, fields).records) {
      const zellen = zellTexte(r);
      werte.set(r.id, Object.fromEntries(fields.map((f, i) => [f.name, zellen[i] ?? ''])));
    }
  }
  return werte;
}

// --- Bestand ---------------------------------------------------------------------------------

// «Library» in Tabellen-Form: Titel als Schlüssel und Anzeige-Form, Regeln und
// Bearbeitbarkeit, die einzelne Felder nennen.
const LIBRARY = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title # Titel',
  '    - name: author',
  '    - name: pages',
  '      type: number',
  '      check: value > 0',
  '    - name: onLoan',
  '      type: boolean',
  '      editable: pages > 0',
  '    - name: note',
  '  key: title',
  '  display: title',
  '  checks:',
  '    - pages < 5000',
  `    - rule: 'author != ""'`,
  '      message: Autor fehlt',
  '  editable: onLoan != "x"',
  '  lastId: 3',
  '---',
  '',
  'Die Bücher; onLoan steht hier als freier Text.',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| Lem',
  '| 204',
  '| ',
  '| Klassiker',
  '|- id="r-00002"',
  '| Erdsee',
  '| Le Guin',
  '| 180',
  '| x',
  '| ',
  '|- id="r-00003"',
  '| Ohne',
  '| ',
  '| 10',
  '| x',
  '| Notiz',
  '```',
  '',
];

// «Readings» zeigt über den Schlüssel-Wert auf «Library».
const READINGS = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: book',
  '      type: record',
  '      options:',
  '        table: Library',
  '    - name: date',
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
  '**Titel:** {{field:title}}',
  '',
  '**Ausgeliehen:** {{field:onLoan}}',
  '',
];

function bibliothek() {
  const wurzel = bereich();
  const dateien = new Map();
  const p = {
    library: lege(wurzel, dateien, 'Library.md', LIBRARY, 'table'),
    readings: lege(wurzel, dateien, 'Readings.md', READINGS, 'table'),
    maske: lege(wurzel, dateien, 'Library Form.md', MASKE, 'form'),
  };
  return { wurzel, dateien, p };
}

const AUTHORS = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: name',
  '    - name: born',
  '    - name: bio',
  '      type: multiline',
  '  key: name',
  '  lastId: 3',
  '---',
  '',
];

function kartei() {
  const wurzel = bereich();
  const dateien = new Map();
  const karte = (rel, zeilen) => lege(wurzel, dateien, `Authors/${rel}`, zeilen, 'record');
  const p = {
    kopf: lege(wurzel, dateien, 'Authors/Authors.md', AUTHORS, 'table'),
    eco: karte('Eco.md', [
      '---',
      'db-record: r-00001',
      'name: Umberto Eco',
      'born: 1932-01-05 # Tag',
      'bio: |',
      '  Semiotiker',
      '  und Romancier',
      'tags: [autor]',
      '---',
      '',
      '# Umberto Eco',
      '',
      'Freitext nennt bio: und born: 1932.',
      '',
    ]),
    lem: karte('Lem.md', [
      '---',
      'db-record: r-00002',
      'name: Lem',
      'bio: Kurz',
      '---',
      '',
      'Lem.',
      '',
    ]),
    leer: karte('Anonym.md', ['---', 'db-record: r-00003', 'name: Anonym', '---', '', 'Ohne.', '']),
  };
  return { wurzel, dateien, p };
}

// --- Tabellen-Form ---------------------------------------------------------------------------

describe('Feld löschen: Tabellen-Form (4T-002537, AK1, AK2)', () => {
  it.each([
    ['am Anfang', 'title'],
    ['in der Mitte', 'pages'],
    ['am Ende', 'note'],
  ])(
    'AK1 entfernt das Feld %s, und jeder verbleibende Wert steht bei seinem Feld',
    async (_lage, feld) => {
      const b = bibliothek();
      const vorher = werteJeDatensatz([lies(b.p.library)], lies(b.p.library));
      const ergebnis = await auftrag(b.dateien).fuehreAus(b.wurzel, {
        tabelle: 'Library.md',
        schritt: loesche(feld),
      });
      expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
      const text = lies(b.p.library);
      const nachher = werteJeDatensatz([text], text);
      expect(definition(text).fields.map((f) => f.name)).toEqual(
        ['title', 'author', 'pages', 'onLoan', 'note'].filter((n) => n !== feld),
      );
      for (const [id, werte] of vorher) {
        const { [feld]: _weg, ...rest } = werte;
        expect(nachher.get(id)).toEqual(rest);
      }
      // Keine überzählige Zelle bleibt stehen.
      for (const r of parseRecordBlock(datensatzRumpf(text).rumpf, definition(text).fields).records)
        expect(zellTexte(r)).toHaveLength(4);
      expect(extractFrontmatter(text).body.split('```')[0]).toBe(
        extractFrontmatter(LIBRARY.join('\n')).body.split('```')[0],
      );
    },
  );

  it('AK1 nennt in der Vorschau die Zahl der gefüllten Werte und jede Verwendung; sie schreibt nichts', async () => {
    const b = bibliothek();
    const vorher = alleTexte(b.dateien);
    const vorschau = await auftrag(b.dateien).vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: loesche('onLoan'),
    });
    expect(vorschau.ok, JSON.stringify(vorschau)).toBe(true);
    expect(vorschau.loeschen).toEqual({
      feld: 'onLoan',
      entfallen: ['editable'],
      werte: 2,
      schluessel: false,
      anzeige: false,
    });
    expect(vorschau.datensaetze).toBe(3);
    expect(vorschau.dateien).toEqual(['Library.md']);
    const maske = vorschau.fundstellen.filter((s) => s.art === 'maske');
    expect(maske).toEqual([
      expect.objectContaining({ datei: 'Library Form.md', zeile: 8, platzhalter: 'field' }),
    ]);
    expect(
      vorschau.fundstellen.some((s) => s.art === 'definition' && s.angabe === 'editable'),
    ).toBe(true);
    expect(alleTexte(b.dateien)).toEqual(vorher);

    // Nach dem Löschen bleibt die Maske unverändert und nennt das Feld weiter.
    const ergebnis = await auftrag(b.dateien).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: loesche('onLoan'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(lies(b.p.maske)).toBe(vorher.get(b.p.maske));
  });

  it('AK2 hält im Beleg Feld, Zahl und je Datensatz Kennung und entfernten Wert fest', async () => {
    const b = bibliothek();
    const ergebnis = await auftrag(b.dateien).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: loesche('note'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.entfernt).toBe(2);
    const belege = (await leseBelegDatei(b.p.library)).belege;
    expect(belege).toHaveLength(1);
    const gedeutet = deuteDefinitionsBeleg(belege[0]);
    expect(gedeutet).toMatchObject({ entfernt: 2, datensaetze: 3, benutzer: 'anna' });
    expect(gedeutet.werte).toEqual([
      { kennung: 'r-00001', feld: 'note', wert: 'Klassiker' },
      { kennung: 'r-00003', feld: 'note', wert: 'Notiz' },
    ]);
    expect(gedeutet.eintraege).toContainEqual({ name: 'note', art: 'entfernt', angabe: false });
  });

  it('AK6 ein Feld ohne gefüllten Wert ergibt einen Beleg ohne Werte', async () => {
    const b = bibliothek();
    const leer = LIBRARY.map((z) => (z === '| Klassiker' || z === '| Notiz' ? '| ' : z));
    fs.writeFileSync(b.p.library, leer.join('\n'), 'utf8');
    const vorschau = await auftrag(b.dateien).vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: loesche('note'),
    });
    expect(vorschau.loeschen.werte).toBe(0);
    const ergebnis = await auftrag(b.dateien).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: loesche('note'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    const [beleg] = (await leseBelegDatei(b.p.library)).belege;
    const gedeutet = deuteDefinitionsBeleg(beleg);
    expect(gedeutet.entfernt).toBe(0);
    expect(gedeutet.werte).toEqual([]);
    expect(beleg.attrsRest).not.toContain('values=');
  });
});

// --- Geteilte Tabelle ------------------------------------------------------------------------

describe('Feld löschen: geteilte Tabelle (4T-002537, AK6, S4)', () => {
  it('AK6 wirkt in allen Segmenten, kein Datensatz wechselt sein Segment, die Lese-Hilfe ist nachgezogen', async () => {
    const wurzel = bereich();
    const dateien = new Map();
    const records = Array.from({ length: 30 }, (_, i) => [
      `|- id="r-${String(i + 1).padStart(5, '0')}"`,
      `| Titel ${i + 1}`,
      `| ${i % 4 === 0 ? '' : `Notiz ${i + 1}`}`,
      `| ${100 + i}`,
    ]).flat();
    const text = [
      '---',
      'db-table:',
      '  fields:',
      '    - name: title',
      '    - name: note',
      '    - name: pages',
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
    expect(geplant.teile.length).toBeGreaterThanOrEqual(3);
    const pfade = geplant.teile.map((t) =>
      lege(wurzel, dateien, `${t.basename}.md`, t.text, 'table'),
    );
    const kennungen = (p) => [...lies(p).matchAll(/^\|- id="(r-\d+)"/gm)].map((m) => m[1]);
    const vorherKennungen = pfade.map(kennungen);
    const vorher = werteJeDatensatz(pfade.map(lies), lies(pfade[0]));

    const ergebnis = await auftrag(dateien).fuehreAus(wurzel, {
      tabelle: 'Gross.md',
      schritt: loesche('note'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.entfernt).toBe(22);
    expect(pfade.map(kennungen)).toEqual(vorherKennungen);
    const nachher = werteJeDatensatz(pfade.map(lies), lies(pfade[0]));
    for (const [id, w] of vorher)
      expect(nachher.get(id)).toEqual({ title: w.title, pages: w.pages });
    for (const p of pfade.slice(1)) {
      const fm = extractFrontmatter(lies(p)).data;
      expect(fm['db-fields']).toBe('title | pages');
    }
  });
});

// --- Kartei-Form -----------------------------------------------------------------------------

describe('Feld löschen: Kartei-Form (4T-002537, AK1, AK2)', () => {
  it('AK1 entfernt allein die Angabe, auch über mehrere Zeilen; Freitext und übrige Angaben bleiben', async () => {
    const k = kartei();
    const vorher = alleTexte(k.dateien);
    const schema = auftrag(k.dateien);
    const vorschau = await schema.vorschau(k.wurzel, {
      tabelle: 'Authors/Authors.md',
      schritt: loesche('bio'),
    });
    expect(vorschau.ok, JSON.stringify(vorschau)).toBe(true);
    expect(vorschau.loeschen.werte).toBe(2);
    expect(vorschau.karteikarten).toBe(2);
    expect(alleTexte(k.dateien)).toEqual(vorher);

    const ergebnis = await schema.fuehreAus(k.wurzel, {
      tabelle: 'Authors/Authors.md',
      schritt: loesche('bio'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(lies(k.p.eco)).toBe(
      vorher.get(k.p.eco).replace('bio: |\n  Semiotiker\n  und Romancier\n', ''),
    );
    expect(lies(k.p.lem)).toBe(vorher.get(k.p.lem).replace('bio: Kurz\n', ''));
    // Eine Karteikarte ohne die Angabe wird nicht geschrieben.
    expect(lies(k.p.leer)).toBe(vorher.get(k.p.leer));
    expect(definition(lies(k.p.kopf)).fields.map((f) => f.name)).toEqual(['name', 'born']);
    const gedeutet = deuteDefinitionsBeleg((await leseBelegDatei(k.p.kopf)).belege[0]);
    expect(gedeutet.werte).toEqual([
      { kennung: 'r-00001', feld: 'bio', wert: 'Semiotiker\nund Romancier\n' },
      { kennung: 'r-00002', feld: 'bio', wert: 'Kurz' },
    ]);
    expect(gedeutet.entfernt).toBe(2);
    expect(fs.existsSync(belegPfadFuer(k.p.eco))).toBe(false);
  });
});

// --- Schlüssel und Anzeige-Form --------------------------------------------------------------

describe('Feld löschen: Schlüssel und Anzeige-Form (4T-002537, AK3, AK5, S5)', () => {
  it('AK3 nennt den Wegfall von Schlüssel und Anzeige-Form und die Verweis-Spalten über den Schlüssel; ohne Bestätigung entfällt nichts', async () => {
    const b = bibliothek();
    const vorher = alleTexte(b.dateien);
    const vorschau = await auftrag(b.dateien).vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: loesche('title'),
    });
    expect(vorschau.ok, JSON.stringify(vorschau)).toBe(true);
    expect(vorschau.loeschen).toMatchObject({
      feld: 'title',
      schluessel: true,
      anzeige: true,
      werte: 3,
    });
    expect(vorschau.loeschen.entfallen).toEqual(['key', 'display']);
    expect(vorschau.fundstellen.filter((s) => s.art === 'verweisSpalte')).toEqual([
      expect.objectContaining({ datei: 'Readings.md', feld: 'book' }),
    ]);
    expect(alleTexte(b.dateien)).toEqual(vorher);
    expect(fs.existsSync(belegPfadFuer(b.p.library))).toBe(false);
  });

  it('AK5 die Angaben der eigenen Definition, die das Feld nennen, entfallen im selben Schritt', async () => {
    const b = bibliothek();
    const ergebnis = await auftrag(b.dateien).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: loesche('pages'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.beschreibung.angaben.entfallen).toEqual(['onLoan.editable', 'checks.1']);
    const text = lies(b.p.library);
    expect(roh(text).checks).toEqual([{ rule: 'author != ""', message: 'Autor fehlt' }]);
    expect(roh(text).fields.find((f) => f.name === 'onLoan')).toEqual({
      name: 'onLoan',
      type: 'boolean',
    });
    expect(roh(text).key).toBe('title');
    expect(definition(text).hints).toEqual([]);
    expect(text).toContain('    - name: title # Titel\n');
  });

  it('AK5 lässt Schlüssel, Anzeige-Form und alle Datensatz-Regeln entfallen, wenn sie das Feld nennen', () => {
    const text = [
      '---',
      'db-table:',
      '  fields:',
      '    - name: a',
      '    - name: b',
      '  key: [a, b]',
      '  display: b',
      '  checks:',
      '    - b > 0',
      '  lastId: 0',
      '---',
      '',
    ].join('\n');
    const um = loescheFeldImText(text, 'B');
    expect(um.ok).toBe(true);
    expect(um.entfallen).toEqual(['key', 'display', 'checks.1']);
    expect(roh(um.text)).toEqual({ fields: [{ name: 'a' }], lastId: 0 });
  });
});

// --- Abbruch, Abweisungen und Spur -----------------------------------------------------------

describe('Feld löschen: Abbruch, Abweisungen und Spur (4T-002537, AK4, AK5, S12)', () => {
  it('AK4 weist ab bei ungespeicherter Datei und ohne Erlaubnis; nichts wird geschrieben', async () => {
    const b = bibliothek();
    const vorher = alleTexte(b.dateien);
    const offen = await auftrag(b.dateien, { ungespeichert: (p) => p === b.p.library }).fuehreAus(
      b.wurzel,
      { tabelle: 'Library.md', schritt: loesche('note') },
    );
    expect(offen).toMatchObject({ ok: false, code: SCHEMA_CODES.ungespeichert });
    const ohneRechte = await auftrag(b.dateien, { rechteFuer: undefined }).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: loesche('note'),
    });
    expect(ohneRechte).toMatchObject({ ok: false, code: SCHEMA_CODES.rechteNichtBestimmbar });
    expect(alleTexte(b.dateien)).toEqual(vorher);
    expect(fs.existsSync(belegPfadFuer(b.p.library))).toBe(false);
  });

  it('weist ein unbekanntes Feld, das einzige Feld und eine Vorschau ohne bereite Sicht ab', async () => {
    const b = bibliothek();
    const schema = auftrag(b.dateien);
    const vorschau = (tabelle, schritt) => schema.vorschau(b.wurzel, { tabelle, schritt });
    expect(await vorschau('Library.md', loesche('isbn'))).toMatchObject({
      ok: false,
      code: PLAN_CODES.feldUnbekannt,
    });
    const einzeln = lege(
      b.wurzel,
      b.dateien,
      'Solo.md',
      ['---', 'db-table:', '  fields:', '    - name: x', '---', ''],
      'table',
    );
    expect(await vorschau('Solo.md', loesche('x'))).toMatchObject({
      ok: false,
      code: LOESCHEN_CODES.einzigesFeld,
      feld: 'x',
    });
    expect(lies(einzeln)).toContain('- name: x');
    const ohneSicht = await auftrag(b.dateien, {
      tabellenSicht: () => ({ status: 'unavailable' }),
    }).vorschau(b.wurzel, { tabelle: 'Library.md', schritt: loesche('note') });
    expect(ohneSicht).toMatchObject({ ok: false, code: SCHEMA_CODES.nachweisFehlt });
  });

  it('S12 übergibt die Schritt-Beschreibung mit Art «gelöscht», Feld und entfallenden Angaben', async () => {
    const b = bibliothek();
    const naht = vi.fn((text) => text);
    const ergebnis = await auftrag(b.dateien, { trageSchrittEin: naht }).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: loesche('OnLoan'),
    });
    expect(ergebnis.ok).toBe(true);
    expect(naht).toHaveBeenCalledTimes(1);
    expect(naht.mock.calls[0][1]).toEqual({
      art: 'deleteField',
      angaben: { feld: 'onLoan', entfallen: ['editable'] },
    });
  });
});

// --- Die Definition im Text ------------------------------------------------------------------

describe('Feld löschen: Definition im Text (4T-002537)', () => {
  it('weist eine Feld-Liste in einer Zeile ab, statt zu raten', () => {
    const text = ['---', 'db-table:', '  fields: [{name: a}, {name: b}]', '---', ''];
    expect(loescheFeldImText(text.join('\n'), 'b')).toEqual({
      ok: false,
      code: PLAN_CODES.definitionNichtZeilenweise,
    });
  });

  it('behält Zeilenenden, Kommentare und übrige Angaben', () => {
    const text = [
      '---',
      '# Kopf',
      'db-table:',
      '  fields:',
      '    - name: a # erstes',
      '    - name: b',
      '      label: Bee',
      '    - name: c',
      '  lastId: 0',
      'tags: [x]',
      '---',
      'Text',
    ].join('\r\n');
    const um = loescheFeldImText(text, 'b');
    expect(um.ok).toBe(true);
    expect(um.text).toBe(text.replace('    - name: b\r\n      label: Bee\r\n', ''));
  });
});
