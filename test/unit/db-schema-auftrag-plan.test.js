// 4T-002534 (Epic 3E-000267, S4, S6, F3 B, F4 A, S12): Die Planung eines
// Schema-Auftrags — Feld hinzufügen am Anfang, in der Mitte und am Ende,
// Umsortieren, beide Ablage-Formen, die Lese-Hilfe der Folge-Segmente, der
// Vorgabewert mit und ohne Zustimmung und die Schritt-Beschreibung je Art.
//
// **Gelesen wird über den echten Bestands-Leser** (`leseTabellenBestand`) an
// Dateien in einem Temp-Ordner; die Planung selbst greift auf keine Datei zu.
// Geteilte Tabellen entstehen über den Teiler des Speichern-Kanals mit kleiner
// Schwelle, damit sie die ausgelieferte Gestalt tragen.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  PLAN_CODES,
  SCHEMA_ARTEN,
  planeSchemaAenderung,
  pruefeSchritt,
  schrittBeschreibung,
} from '../../src/main/database/schema-auftrag-plan.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { parseRecordBlock } from '../../src/shared/database/record-block.js';
import { datensatzRumpf } from '../../src/shared/database/record-segment.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { parseTableDefinition } from '../../src/shared/database/table-definition.js';
import { karteikartenWerte } from '../../src/shared/database/karteikarte.js';
import { planeZerlegung } from '../../src/shared/document-split.js';
import { teilungsOptionen } from '../../src/main/documents/teilungs-optionen.js';

let tmpDirs = [];
afterEach(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
  tmpDirs = [];
});

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schema-plan-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

function lege(wurzel, rel, text) {
  const pfad = path.join(wurzel, rel);
  fs.mkdirSync(path.dirname(pfad), { recursive: true });
  fs.writeFileSync(pfad, text, 'utf8');
  return pfad;
}

const BUECHER = [
  ['r-00001', 'Der Name der Rose', 'Eco', '640'],
  ['r-00002', 'Solaris', 'Lem', '204'],
  ['r-00003', 'Erdsee', 'Le Guin', '180'],
];

function tabellenText(records = BUECHER, { eol = '\n', zusatz = [] } = {}) {
  const zeilen = [
    '---',
    'title: Buecher',
    'db-table:',
    '  # Die Felder der Tabelle',
    '  fields:',
    '    - name: title',
    '      type: string',
    '      required: true',
    '    - name: author',
    '      type: string',
    '    - name: pages',
    '      type: number',
    '  key: title',
    '  lastId: 3',
    '---',
    '',
    '# Buecher',
    '',
    '```perspective-records',
  ];
  for (const [id, ...zellen] of records) {
    zeilen.push(`|- id="${id}"`);
    for (const z of zellen) zeilen.push(z === '' ? '|' : `| ${z}`);
  }
  zeilen.push(...zusatz, '```', '');
  return zeilen.join(eol);
}

async function bestandVon(pfad) {
  const b = await leseTabellenBestand(fs.promises, pfad, path.basename(pfad));
  expect(b.ok).toBe(true);
  return b;
}

// Die Datensätze eines Textes gegen die Felder seiner (oder einer gegebenen) Definition.
function datensaetze(text, fields) {
  const felder = fields || parseTableDefinition(extractFrontmatter(text).data).fields;
  const rumpf = datensatzRumpf(text);
  return parseRecordBlock(rumpf.rumpf, felder);
}

const zellen = (record) => record.cells.map((c) => c.text.replace(/\n+$/, ''));
const namen = (text) =>
  parseTableDefinition(extractFrontmatter(text).data).fields.map((f) => f.name);

function hinzufuegen(name, stelle, mehr = {}) {
  return { art: SCHEMA_ARTEN.hinzufuegen, name, typ: 'string', stelle, ...mehr };
}

describe('Schema-Auftrag, Planung: Feld hinzufügen in der Tabellen-Form (4T-002534, AK2, S6)', () => {
  it.each([
    ['am Anfang', 0, ['isbn', 'title', 'author', 'pages']],
    ['in der Mitte', 2, ['title', 'author', 'isbn', 'pages']],
    ['am Ende', 3, ['title', 'author', 'pages', 'isbn']],
  ])(
    'AK2 legt das Feld %s an, jeder Datensatz trägt dort eine leere Zelle',
    async (_f, stelle, folge) => {
      const pfad = lege(bereich(), 'Buecher.md', tabellenText());
      const plan = planeSchemaAenderung({
        bestand: await bestandVon(pfad),
        schritt: hinzufuegen('isbn', stelle),
      });
      expect(plan.ok, JSON.stringify(plan)).toBe(true);
      expect(plan.dateien).toHaveLength(1);
      const neu = plan.dateien[0].neu;
      expect(namen(neu)).toEqual(folge);
      const gelesen = datensaetze(neu);
      // Kein Hinweis zur Zellen-Zahl, und jeder Wert steht bei seinem Feld.
      expect(gelesen.hints.filter((h) => /recordCells/.test(h.code))).toEqual([]);
      gelesen.records.forEach((record, i) => {
        const erwartet = [...BUECHER[i].slice(1)];
        erwartet.splice(stelle, 0, '');
        expect(zellen(record)).toEqual(erwartet);
      });
      expect(plan.datensaetze).toBe(3);
      expect(plan.vorgabeAngebot).toBe(false);
      // Kommentar, Prosa und die übrigen Angaben bleiben zeichengleich stehen.
      expect(neu).toContain('  # Die Felder der Tabelle');
      expect(neu).toContain('# Buecher');
      expect(neu).toContain('  key: title');
    },
  );

  it('AK2 ergänzt eine fehlende Zelle vor der Stelle und lässt eine überzählige dahinter stehen (E3.7)', async () => {
    const records = [
      ['r-00001', 'Solaris'],
      ['r-00002', 'Erdsee', 'Le Guin', '180', 'Rest'],
    ];
    const pfad = lege(bereich(), 'Buecher.md', tabellenText(records));
    const plan = planeSchemaAenderung({
      bestand: await bestandVon(pfad),
      schritt: hinzufuegen('isbn', 3),
    });
    expect(plan.ok).toBe(true);
    const gelesen = datensaetze(plan.dateien[0].neu);
    expect(zellen(gelesen.records[0])).toEqual(['Solaris', '', '', '']);
    expect(zellen(gelesen.records[1])).toEqual(['Erdsee', 'Le Guin', '180', '', 'Rest']);
  });

  it('AK2 behält das Zeilenende der Datei (CRLF)', async () => {
    const pfad = lege(bereich(), 'Buecher.md', tabellenText(BUECHER, { eol: '\r\n' }));
    const plan = planeSchemaAenderung({
      bestand: await bestandVon(pfad),
      schritt: hinzufuegen('isbn', 1),
    });
    expect(plan.ok).toBe(true);
    const neu = plan.dateien[0].neu;
    expect(
      neu
        .split('\n')
        .slice(0, -1)
        .every((z) => z.endsWith('\r')),
    ).toBe(true);
    expect(namen(neu)).toEqual(['title', 'isbn', 'author', 'pages']);
  });
});

describe('Schema-Auftrag, Planung: Abweisungen (4T-002534, AK5)', () => {
  it('AK5 weist einen schon geführten Namen ohne Rücksicht auf die Schreibung ab', () => {
    const fields = [{ name: 'title' }, { name: 'Author' }];
    const ergebnis = pruefeSchritt(fields, hinzufuegen('AUTHOR', 1));
    expect(ergebnis).toMatchObject({ ok: false, code: PLAN_CODES.feldVorhanden, feld: 'AUTHOR' });
  });

  it('AK5 weist ungültige Angaben mit dem Befund des Parsers der Definition ab', () => {
    const fields = [{ name: 'title' }];
    expect(pruefeSchritt(fields, { ...hinzufuegen('x', 0), typ: 'geld' })).toMatchObject({
      ok: false,
      code: PLAN_CODES.feldUngueltig,
    });
    const datum = pruefeSchritt(fields, hinzufuegen('am', 1, { typ: 'date', vorgabe: 'morgen' }));
    expect(datum).toMatchObject({
      ok: false,
      code: PLAN_CODES.feldUngueltig,
      hinweise: ['default'],
    });
    expect(pruefeSchritt(fields, hinzufuegen('x', 5))).toMatchObject({
      ok: false,
      code: PLAN_CODES.schritt,
    });
    expect(pruefeSchritt(fields, hinzufuegen('  ', 0))).toMatchObject({
      ok: false,
      code: PLAN_CODES.feldUngueltig,
    });
  });

  it('AK5 weist eine Feld-Liste in Fluss-Schreibweise ab, statt zu raten', async () => {
    const text = [
      '---',
      'db-table:',
      '  fields: [{ name: title }, { name: author }]',
      '---',
      '',
      '```perspective-records',
      '|- id="r-00001"',
      '| Solaris',
      '| Lem',
      '```',
      '',
    ].join('\n');
    const pfad = lege(bereich(), 'Fluss.md', text);
    const plan = planeSchemaAenderung({
      bestand: await bestandVon(pfad),
      schritt: hinzufuegen('isbn', 1),
    });
    expect(plan).toMatchObject({ ok: false, code: PLAN_CODES.definitionNichtZeilenweise });
  });

  it('AK5 weist ab, wenn ein Datensatz keine Kennung trägt', async () => {
    const text = tabellenText([['r-00001', 'A', 'B', '1']]).replace(
      '```perspective-records\n',
      '```perspective-records\n| ohne\n| Kennung\n',
    );
    const pfad = lege(bereich(), 'Ohne.md', text);
    const plan = planeSchemaAenderung({
      bestand: await bestandVon(pfad),
      schritt: hinzufuegen('isbn', 1),
    });
    expect(plan).toMatchObject({ ok: false, code: PLAN_CODES.datensatzOhneKennung });
  });
});

describe('Schema-Auftrag, Planung: Vorgabewert (4T-002534, AK3, F3 B)', () => {
  it('AK3 bietet einen Vorgabewert an und übernimmt ihn nur mit Zustimmung', async () => {
    const pfad = lege(bereich(), 'Buecher.md', tabellenText());
    const bestand = await bestandVon(pfad);
    const schritt = hinzufuegen('sprache', 3, { vorgabe: 'de' });
    const ohne = planeSchemaAenderung({ bestand, schritt });
    expect(ohne).toMatchObject({ ok: true, vorgabeAngebot: true, vorgaben: 0 });
    expect(datensaetze(ohne.dateien[0].neu).records.map((r) => zellen(r)[3])).toEqual(['', '', '']);
    const mit = planeSchemaAenderung({ bestand, schritt, vorgabeUebernehmen: true });
    expect(mit).toMatchObject({ ok: true, vorgaben: 3 });
    expect(datensaetze(mit.dateien[0].neu).records.map((r) => zellen(r)[3])).toEqual([
      'de',
      'de',
      'de',
    ]);
    // Die Definition trägt den Vorgabewert in beiden Fällen.
    expect(
      parseTableDefinition(extractFrontmatter(ohne.dateien[0].neu).data).fields[3].default,
    ).toBe('de');
  });

  it('AK3 schreibt einen Wahrheitswert und eine Zahl in ihrer Schreibweise', async () => {
    const pfad = lege(bereich(), 'Buecher.md', tabellenText());
    const bestand = await bestandVon(pfad);
    const ja = planeSchemaAenderung({
      bestand,
      schritt: hinzufuegen('gelesen', 3, { typ: 'boolean', vorgabe: 'true' }),
      vorgabeUebernehmen: true,
    });
    expect(datensaetze(ja.dateien[0].neu).records.map((r) => zellen(r)[3])).toEqual([
      'x',
      'x',
      'x',
    ]);
    const zahl = planeSchemaAenderung({
      bestand,
      schritt: hinzufuegen('auflage', 0, { typ: 'number', vorgabe: '1' }),
      vorgabeUebernehmen: true,
    });
    const def = parseTableDefinition(extractFrontmatter(zahl.dateien[0].neu).data);
    expect(def.fields[0]).toMatchObject({ name: 'auflage', type: 'number', default: 1 });
    expect(def.hints).toEqual([]);
  });
});

describe('Schema-Auftrag, Planung: Umsortieren (4T-002534, AK4, F4 A)', () => {
  it('AK4 zieht beim Verschieben nach oben und nach unten die Zellen aller Datensätze mit', async () => {
    const pfad = lege(bereich(), 'Buecher.md', tabellenText());
    const bestand = await bestandVon(pfad);
    const hoch = planeSchemaAenderung({
      bestand,
      schritt: { art: SCHEMA_ARTEN.verschieben, name: 'PAGES', richtung: 'up' },
    });
    expect(hoch.ok).toBe(true);
    expect(namen(hoch.dateien[0].neu)).toEqual(['title', 'pages', 'author']);
    datensaetze(hoch.dateien[0].neu).records.forEach((r, i) =>
      expect(zellen(r)).toEqual([BUECHER[i][1], BUECHER[i][3], BUECHER[i][2]]),
    );
    const runter = planeSchemaAenderung({
      bestand,
      schritt: { art: SCHEMA_ARTEN.verschieben, name: 'title', richtung: 'down' },
    });
    expect(namen(runter.dateien[0].neu)).toEqual(['author', 'title', 'pages']);
    // Die Angaben eines Feldes reisen mit ihm (required am Titel).
    expect(runter.dateien[0].neu).toMatch(
      /- name: author\n {6}type: string\n {4}- name: title\n {6}type: string\n {6}required: true/,
    );
  });

  it('AK4 weist das Verschieben über den Rand ab', () => {
    const fields = [{ name: 'a' }, { name: 'b' }];
    expect(pruefeSchritt(fields, { art: 'moveField', name: 'a', richtung: 'up' })).toMatchObject({
      ok: false,
      code: PLAN_CODES.randErreicht,
    });
    expect(pruefeSchritt(fields, { art: 'moveField', name: 'b', richtung: 'down' })).toMatchObject({
      ok: false,
      code: PLAN_CODES.randErreicht,
    });
    expect(pruefeSchritt(fields, { art: 'moveField', name: 'c', richtung: 'up' })).toMatchObject({
      ok: false,
      code: PLAN_CODES.feldUnbekannt,
    });
  });
});

// --- Kartei-Form ---------------------------------------------------------------------------

function karteiTabelle(wurzel) {
  const kopf = lege(
    wurzel,
    'Autoren/Autoren.md',
    [
      '---',
      'db-table:',
      '  storage: cards',
      '  fields:',
      '    - name: name',
      '      type: string',
      '    - name: born',
      '      type: date',
      '  key: name',
      '  lastId: 2',
      '---',
      '',
      '# Autoren',
      '',
    ].join('\n'),
  );
  const karten = [
    ['Eco.md', 'r-00001', 'Umberto Eco', '1932-01-05'],
    ['Lem.md', 'r-00002', 'Stanisław Lem', '1921-09-12'],
  ].map(([datei, id, name, born]) =>
    lege(
      wurzel,
      `Autoren/${datei}`,
      `---\ndb-record: ${id}\nname: ${name}\nborn: ${born}\n---\n\n# ${name}\n\nFreitext.\n`,
    ),
  );
  return { kopf, karten };
}

describe('Schema-Auftrag, Planung: Kartei-Form (4T-002534, AK2, AK3, AK4)', () => {
  it('AK2 schreibt ohne Zustimmung keine Karteikarte, allein die Definition', async () => {
    const { kopf } = karteiTabelle(bereich());
    const plan = planeSchemaAenderung({
      bestand: await bestandVon(kopf),
      schritt: hinzufuegen('land', 1, { vorgabe: 'unbekannt' }),
    });
    expect(plan).toMatchObject({
      ok: true,
      kartei: true,
      datensaetze: 2,
      vorgabeAngebot: true,
      vorgaben: 0,
    });
    expect(plan.dateien.map((d) => d.rolle)).toEqual(['kopf']);
    expect(namen(plan.dateien[0].neu)).toEqual(['name', 'land', 'born']);
  });

  it('AK3 schreibt mit Zustimmung den Vorgabewert in den Dateikopf jeder Karteikarte', async () => {
    const { kopf, karten } = karteiTabelle(bereich());
    const plan = planeSchemaAenderung({
      bestand: await bestandVon(kopf),
      schritt: hinzufuegen('land', 2, { vorgabe: 'unbekannt' }),
      vorgabeUebernehmen: true,
    });
    expect(plan).toMatchObject({ ok: true, vorgaben: 2, geschriebeneDatensaetze: 2 });
    expect(plan.dateien.map((d) => d.rolle)).toEqual(['kopf', 'karte', 'karte']);
    const def = plan.definition;
    for (const datei of plan.dateien.slice(1)) {
      expect(karten).toContain(datei.pfad);
      const werte = karteikartenWerte(extractFrontmatter(datei.neu).data, def);
      expect(werte.find((w) => w.name === 'land').text).toBe('unbekannt');
      // Freitext und übrige Angaben bleiben zeichengleich.
      expect(datei.neu).toContain('Freitext.');
      expect(datei.neu).toContain('born: ');
    }
  });

  it('AK4 ändert beim Umsortieren allein die Definition', async () => {
    const { kopf } = karteiTabelle(bereich());
    const plan = planeSchemaAenderung({
      bestand: await bestandVon(kopf),
      schritt: { art: SCHEMA_ARTEN.verschieben, name: 'born', richtung: 'up' },
    });
    expect(plan.ok).toBe(true);
    expect(plan.dateien.map((d) => d.rolle)).toEqual(['kopf']);
    expect(plan.geschriebeneDatensaetze).toBe(0);
    expect(namen(plan.dateien[0].neu)).toEqual(['born', 'name']);
  });
});

// --- Segmente --------------------------------------------------------------------------------

function geteilteTabelle(wurzel) {
  const records = Array.from({ length: 30 }, (_, i) => [
    `r-${String(i + 1).padStart(5, '0')}`,
    `Titel ${i + 1}`,
    `Autor ${i + 1}`,
    String(100 + i),
  ]);
  const text = tabellenText(records);
  const geplant = planeZerlegung({
    text,
    base: 'Gross',
    schwelle: 500,
    bestand: [],
    segmentFelder: teilungsOptionen(text).segmentFelder,
  });
  expect(geplant.teile.length).toBeGreaterThanOrEqual(3);
  return geplant.teile.map((t) => lege(wurzel, `${t.basename}.md`, t.text));
}

function kennungenJeDatei(texte, fields) {
  return texte.map((text) => datensaetze(text, fields).records.map((r) => r.id));
}

describe('Schema-Auftrag, Planung: Segmente (4T-002534, AK7, S4)', () => {
  it('AK7 lässt jeden Datensatz in seinem Segment und zieht die Lese-Hilfe jedes Folge-Segments nach', async () => {
    const pfade = geteilteTabelle(bereich());
    const bestand = await bestandVon(pfade[0]);
    const vorher = kennungenJeDatei(
      pfade.map((p) => fs.readFileSync(p, 'utf8')),
      bestand.fields,
    );
    const plan = planeSchemaAenderung({ bestand, schritt: hinzufuegen('isbn', 1) });
    expect(plan.ok, JSON.stringify(plan)).toBe(true);
    // Genau die vorhandenen Dateien, keine neue: Der Teiler wird nicht gerufen.
    expect(plan.dateien.map((d) => d.pfad)).toEqual(pfade);
    const nachher = kennungenJeDatei(
      plan.dateien.map((d) => d.neu),
      plan.definition.fields,
    );
    expect(nachher).toEqual(vorher);
    for (const datei of plan.dateien.slice(1)) {
      expect(extractFrontmatter(datei.neu).data['db-fields']).toBe('title | isbn | author | pages');
      const gelesen = datensaetze(datei.neu, plan.definition.fields);
      expect(gelesen.hints.filter((h) => /recordCells/.test(h.code))).toEqual([]);
    }
    expect(plan.datensaetze).toBe(30);
  });
});

describe('Schema-Auftrag, Planung: Schritt-Beschreibung je Art (4T-002534, AK6, S12)', () => {
  const fields = [{ name: 'title' }, { name: 'author' }];
  it('S12 beschreibt das Hinzufügen mit Feld, Stelle und Vorgänger', () => {
    expect(
      schrittBeschreibung(hinzufuegen('isbn', 1, { beschriftung: 'ISBN', vorgabe: 'x' }), fields),
    ).toEqual({
      art: 'addField',
      angaben: {
        feld: { name: 'isbn', type: 'string', label: 'ISBN', default: 'x' },
        stelle: 1,
        nach: 'title',
      },
    });
  });
  it('S12 beschreibt das Verschieben mit Feld, Richtung und Ausgangs-Stelle', () => {
    expect(
      schrittBeschreibung({ art: 'moveField', name: 'AUTHOR', richtung: 'up' }, fields),
    ).toEqual({
      art: 'moveField',
      angaben: { feld: 'author', richtung: 'up', von: 1 },
    });
  });
});

// --- Nacharbeit aus dem Sicherheits-Review vom 2026-11-07 ---------------------------------

describe('Schema-Auftrag, Planung: Zeichen-Regel und geschützter Schlüssel (Sicherheits-Review 2026-11-07)', () => {
  const fields = [{ name: 'title' }, { name: 'author' }];
  const boese = [
    ['ein Name mit Zeilenende', 'a\nb: c'],
    ['ein Name mit Wagenrücklauf', 'a\rb'],
    ['ein Name mit Platzhalter-Klammern', 'x}}{{value:y'],
    ['ein Name mit Steuerzeichen', 'a\u0007b'],
  ];

  it.each(boese)('weist %s geführt, als rohen Eintrag und beim Umbenennen ab', (_f, name) => {
    const erwartet = { ok: false, code: PLAN_CODES.feldUngueltig, hinweise: ['name'] };
    expect(pruefeSchritt(fields, hinzufuegen(name, 1))).toMatchObject(erwartet);
    const roh = { art: SCHEMA_ARTEN.hinzufuegen, eintrag: { name, type: 'string' }, stelle: 1 };
    expect(pruefeSchritt(fields, roh)).toMatchObject(erwartet);
    const um = { art: SCHEMA_ARTEN.umbenennen, name: 'author', neuerName: name };
    expect(pruefeSchritt(fields, um)).toMatchObject(erwartet);
  });

  it('lässt Doppelpunkt, # und Leerzeichen im Namen zu; geschützt wird beim Schreiben', () => {
    for (const name of ['a: b', 'Nr #1', 'Mein Feld'])
      expect(pruefeSchritt(fields, hinzufuegen(name, 1)).ok, name).toBe(true);
  });

  it('schreibt jede Karteikarte lesbar, wenn der Name Doppelpunkt, Leerzeichen oder # trägt', async () => {
    for (const name of ['a: b', 'Mein Feld', 'Nr #1', '"zitiert"']) {
      const { kopf, karten } = karteiTabelle(bereich());
      const plan = planeSchemaAenderung({
        bestand: await bestandVon(kopf),
        schritt: hinzufuegen(name, 2, { vorgabe: 'unbekannt' }),
        vorgabeUebernehmen: true,
      });
      expect(plan.ok, `${name}: ${JSON.stringify(plan)}`).toBe(true);
      const geschrieben = plan.dateien.filter((d) => d.rolle === 'karte');
      expect(geschrieben.map((d) => d.pfad).sort()).toEqual([...karten].sort());
      for (const datei of geschrieben) {
        const vorher = extractFrontmatter(datei.gelesen).data;
        const nachher = extractFrontmatter(datei.neu);
        expect(nachher.parseError, name).toBeFalsy();
        expect(nachher.data).toEqual({ ...vorher, [name]: 'unbekannt' });
        expect(nachher.body).toBe(extractFrontmatter(datei.gelesen).body);
      }
    }
  });
});
