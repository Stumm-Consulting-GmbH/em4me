// 4T-002538 (Epic 3E-000267, F1 A, F9 A, S10): Die Vorab-Meldung einer Regel, die
// Bestand regelwidrig macht — die eine Zählung `regelwidrigeDatensaetze` je
// Regel-Art in beiden Ablage-Formen und über alle Segmente, der Null-Fall, der
// Handgriff «Pflicht-Angabe setzen» mit Vorschau, Abbruch, Ausführung, Beleg und
// Schritt-Beschreibung, seine Abweisungen und der Lese-Fall danach: Markierung
// beim Lesen und Nachpflege beim nächsten Schreiben über die Schreib-Schnittstelle.
//
// **Echte Sperr-Verwaltung, echte Klammer, echter Wiederanlauf, echtes
// Dateisystem** in Temp-Ordnern (Muster `db-schema-typ-wechsel.test.js`).
//
// **Gemessen wird an der Platte:** Die Pflicht-Angabe schreibt keinen Datensatz;
// jede Datensatz-Datei und jede Karteikarte wird vor und nach der Ausführung
// zeichengenau verglichen.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { SCHEMA_CODES, erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { PLAN_CODES, SCHEMA_ARTEN } from '../../src/main/database/schema-auftrag-plan.js';
import { PFLICHT_CODES, setzePflichtImText } from '../../src/main/database/schema-pflicht-plan.js';
import {
  bestandNachPlan,
  regelwidrigeDatensaetze,
} from '../../src/main/database/schema-regel-wirkung.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { leseBelegDatei } from '../../src/main/database/change-log.js';
import { deuteDefinitionsBeleg } from '../../src/main/database/definitions-beleg.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { LAGEN } from '../../src/main/database/record-auftrag-pruefung.js';
import { datensatzRumpf } from '../../src/shared/database/record-segment.js';
import { parseRecordBlock } from '../../src/shared/database/record-block.js';
import { CELL_ERRORS } from '../../src/shared/database/record-values.js';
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

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schema-regel-'));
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
    jetzt: () => '2026-11-05T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
    warteAbstaende: [],
    ...deps,
  });
}

function schreibSchnittstelle() {
  const sperrVerwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  return erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll: erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG }),
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
    }),
    erweiterungAktiv: () => true,
    jetzt: () => '2026-11-05T11:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
    warteAbstaende: [],
  });
}

const pflicht = (name) => ({ art: SCHEMA_ARTEN.pflicht, name });

// --- Bestand ---------------------------------------------------------------------------------

// «Library» in Tabellen-Form: Titel, Leihvermerk (in zwei Büchern leer), Seiten
// als Text, Ausleihe und Rückgabe für die Datensatz-Regel, Stand als Wahrheitswert.
const LIBRARY_KOPF = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title # Titel',
  '    - name: loanNote',
  '      label: Leihvermerk',
  '    - name: pages',
  '    - name: lent',
  '      type: date',
  '    - name: back',
  '      type: date',
  '    - name: onShelf',
  '      type: boolean',
  '  key: title',
  '  lastId: 4',
  '---',
];

const LIBRARY_DATEN = [
  '',
  'Die Bücher.',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| The Name of the Rose',
  '| bei Anna',
  '| 512',
  '| 2026-01-10',
  '| 2026-02-01',
  '| ',
  '|- id="r-00002"',
  '| Solaris',
  '| ',
  '| ca. 200',
  '| 2026-03-01',
  '| 2026-02-01',
  '| x',
  '|- id="r-00003"',
  '| Ohne Vermerk',
  '| ',
  '| 10',
  '| ',
  '| ',
  '| x',
  '|- id="r-00004"',
  '| Erdsee',
  '| bei Bert',
  '| 1200',
  '| 2026-04-01',
  '| 2026-05-01',
  '| ',
  '```',
  '',
];

function bibliothek() {
  const wurzel = bereich();
  const dateien = new Map();
  const library = lege(wurzel, dateien, 'Library.md', [...LIBRARY_KOPF, ...LIBRARY_DATEN], 'table');
  return { wurzel, dateien, library };
}

// Die Zählung gegen einen geänderten Kopf; der Bestand bleibt auf der Platte.
async function wirkungGegen(b, aendere) {
  const vorher = await leseTabellenBestand(fsp, b.library, 'Library');
  expect(vorher.ok).toBe(true);
  const alt = lies(b.library);
  const neu = aendere(alt);
  expect(neu).not.toBe(alt);
  const plan = { dateien: [{ pfad: b.library, neu }], definition: definition(neu), kartei: false };
  return regelwidrigeDatensaetze({
    bereichsWurzel: b.wurzel,
    sicht: sichtAus(b.dateien),
    fsp,
    vorher,
    nachher: bestandNachPlan(vorher, plan),
  });
}

// Eine Kartei-Tabelle; der Geburtsjahrgang fehlt in einer Karteikarte.
const PERSONEN = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: name',
  '    - name: born',
  '  key: name',
  '  lastId: 3',
  '---',
  '',
];

function karte(id, name, born) {
  const zeile = born === null ? [] : [`born: ${born}`];
  return ['---', `db-record: ${id}`, `name: ${name}`, ...zeile, '---', '', `# ${name}`, ''];
}

function kartei() {
  const wurzel = bereich();
  const dateien = new Map();
  const p = {
    kopf: lege(wurzel, dateien, 'Personen/Personen.md', PERSONEN, 'table'),
    eco: lege(wurzel, dateien, 'Personen/Eco.md', karte('r-00001', 'Eco', 1932), 'record'),
    lem: lege(wurzel, dateien, 'Personen/Lem.md', karte('r-00002', 'Lem', null), 'record'),
    anonym: lege(wurzel, dateien, 'Personen/Anonym.md', karte('r-00003', 'Anonym', "''"), 'record'),
  };
  return { wurzel, dateien, p };
}

// --- Die eine Zählung -----------------------------------------------------------------------

describe('Zählung der neu regelwidrigen Datensätze je Regel-Art (4T-002538, AK2, F9 A)', () => {
  it('Pflicht-Angabe: zählt die Datensätze mit leerem Wert', async () => {
    const b = bibliothek();
    const w = await wirkungGegen(b, (t) =>
      t.replace('      label: Leihvermerk\n', '      label: Leihvermerk\n      required: true\n'),
    );
    expect(w.zahl).toBe(2);
    expect(w.kennungen).toEqual(['r-00002', 'r-00003']);
  });

  it('Feld-Regel: zählt die Datensätze, deren Wert die neue Regel verletzt; ein leerer Wert zählt nicht', async () => {
    const b = bibliothek();
    const w = await wirkungGegen(b, (t) =>
      t.replace('    - name: lent\n', '    - name: lent\n      check: \'value >= "2026-02-01"\'\n'),
    );
    expect(w.kennungen).toEqual(['r-00001']);
  });

  it('Datensatz-Regel: zählt die Datensätze, die die neue Regel über mehrere Felder verletzen', async () => {
    const b = bibliothek();
    const w = await wirkungGegen(b, (t) =>
      t.replace('  key: title\n', "  checks:\n    - rule: 'back >= lent'\n  key: title\n"),
    );
    // Eine Datensatz-Regel läuft auch über leere Felder; «Ohne Vermerk» erfüllt sie
    // nicht, weil der Autor Leere im Ausdruck selbst prüft (`record-check-eval.js`).
    expect(w.kennungen).toEqual(['r-00002', 'r-00003']);
  });

  it('Typ: zählt die Datensätze, deren Wert im neuen Typ ungültig ist', async () => {
    const b = bibliothek();
    const w = await wirkungGegen(b, (t) =>
      t.replace('    - name: pages\n', '    - name: pages\n      type: number\n'),
    );
    expect(w.kennungen).toEqual(['r-00002']);
  });

  it('zählt einen schon regelwidrigen Datensatz, sobald die Änderung eine weitere Regel trifft, und keinen, den sie nicht trifft', async () => {
    const b = bibliothek();
    // Vorher: «Solaris» verletzt schon die Datensatz-Regel.
    const mitRegel = lies(b.library).replace(
      '  key: title\n',
      "  checks:\n    - rule: 'back >= lent'\n  key: title\n",
    );
    fs.writeFileSync(b.library, mitRegel, 'utf8');
    const pflichtFeld = await wirkungGegen(b, (t) =>
      t.replace('      label: Leihvermerk\n', '      label: Leihvermerk\n      required: true\n'),
    );
    expect(pflichtFeld.kennungen).toEqual(['r-00002', 'r-00003']);
    expect(pflichtFeld.befunde.vorher.get('r-00002')).toHaveLength(1);
    // Ein Umbenennen ändert die Feld-Namen der Befunde, nicht ihre Zahl.
    const umbenannt = await wirkungGegen(b, (t) =>
      t
        .replace('    - name: back\n', '    - name: returned\n')
        .replace("rule: 'back >= lent'", "rule: 'returned >= lent'"),
    );
    expect(umbenannt.zahl).toBe(0);
  });

  it('Null-Fall: Eine Regel, die keinen Datensatz trifft, zählt null', async () => {
    const b = bibliothek();
    const w = await wirkungGegen(b, (t) =>
      t.replace('    - name: title # Titel\n', '    - name: title # Titel\n      required: true\n'),
    );
    expect(w.zahl).toBe(0);
    expect(w.kennungen).toEqual([]);
  });

  it('schreibt nichts', async () => {
    const b = bibliothek();
    const vorher = alleTexte(b.dateien);
    await wirkungGegen(b, (t) =>
      t.replace('    - name: pages\n', '    - name: pages\n      type: number\n'),
    );
    expect(alleTexte(b.dateien)).toEqual(vorher);
    expect(fs.readdirSync(b.wurzel)).toEqual(['Library.md']);
  });
});

// --- Pflicht-Angabe setzen: Tabellen-Form -----------------------------------------------------

describe('Pflicht-Angabe setzen: Tabellen-Form (4T-002538, AK1, AK3)', () => {
  it('AK1 nennt vor der Wirkung die Zahl über alle Segmente; abbrechen ändert nichts, annehmen schreibt allein die Definition', async () => {
    const wurzel = bereich();
    const dateien = new Map();
    // Jeder vierte Leihvermerk ist leer, auch in Folge-Segmenten.
    const werte = Array.from({ length: 32 }, (_, i) => (i % 4 === 1 ? '' : `bei Leser ${i}`));
    const records = werte
      .map((w, i) => [`|- id="r-${String(i + 1).padStart(5, '0')}"`, `| Titel ${i + 1}`, `| ${w}`])
      .flat();
    const text = [
      '---',
      'db-table:',
      '  fields:',
      '    - name: title',
      '    - name: loanNote',
      '  lastId: 32',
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
    expect(pfade.slice(1).some((p) => /\| \n/.test(lies(p)))).toBe(true);
    const vorher = alleTexte(dateien);

    const schema = auftrag(dateien);
    const vorschau = await schema.vorschau(wurzel, {
      tabelle: 'Gross.md',
      schritt: pflicht('loanNote'),
    });
    expect(vorschau.ok, JSON.stringify(vorschau)).toBe(true);
    expect(vorschau.neuRegelwidrig).toBe(8);
    expect(vorschau.pflicht).toEqual({ feld: 'loanNote' });
    expect(vorschau.datensaetze).toBe(32);
    expect(vorschau.geschriebeneDatensaetze).toBe(0);
    expect(vorschau.dateien).toEqual(['Gross.md']);
    // Abbrechen ist die ausbleibende Ausführung: Nach der Vorschau steht alles.
    expect(alleTexte(dateien)).toEqual(vorher);

    const ergebnis = await schema.fuehreAus(wurzel, {
      tabelle: 'Gross.md',
      schritt: pflicht('loanNote'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.regelwidrig).toBe(8);
    expect(ergebnis.geschriebeneDatensaetze).toBe(0);
    for (const p of pfade.slice(1)) expect(lies(p)).toBe(vorher.get(p));
    const kopf = lies(pfade[0]);
    expect(datensatzRumpf(kopf).rumpf).toBe(datensatzRumpf(vorher.get(pfade[0])).rumpf);
    expect(kopf).toBe(
      vorher
        .get(pfade[0])
        .replace('    - name: loanNote\n', '    - name: loanNote\n      required: true\n'),
    );
  });

  it('AK1 setzt die Angabe hinter die Typ-Angabe und ersetzt eine unwirksame vorhandene', () => {
    const mitTyp = [...LIBRARY_KOPF, ''].join('\n');
    const gesetzt = setzePflichtImText(mitTyp, 'lent');
    expect(gesetzt.ok).toBe(true);
    expect(gesetzt.text).toBe(
      mitTyp.replace(
        '      type: date\n    - name: back',
        '      type: date\n      required: true\n    - name: back',
      ),
    );
    const mitFalsch = mitTyp.replace(
      '      label: Leihvermerk\n',
      '      label: Leihvermerk\n      required: false # vorerst\n',
    );
    const ersetzt = setzePflichtImText(mitFalsch, 'loanNote');
    expect(ersetzt.ok).toBe(true);
    expect(ersetzt.text).toBe(
      mitFalsch.replace('required: false # vorerst', 'required: true # vorerst'),
    );
    const crlf = setzePflichtImText(mitTyp.split('\n').join('\r\n'), 'title');
    expect(crlf.ok).toBe(true);
    expect(crlf.text).toContain('    - name: title # Titel\r\n      required: true\r\n');
  });

  it('AK3 schreibt genau einen Definitions-Beleg mit Art, Feld und der Zahl regelwidriger Datensätze, auch bei null', async () => {
    const b = bibliothek();
    const schema = auftrag(b.dateien);
    const vorschau = await schema.vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: pflicht('title'),
    });
    expect(vorschau.neuRegelwidrig).toBe(0);
    const ergebnis = await schema.fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: pflicht('title'),
    });
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.regelwidrig).toBe(0);
    const zweite = await schema.fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: pflicht('LOANNOTE'),
    });
    expect(zweite.regelwidrig).toBe(2);
    const belege = (await leseBelegDatei(b.library)).belege.map(deuteDefinitionsBeleg);
    expect(belege).toHaveLength(2);
    expect(belege.map((g) => [g.aenderung, g.regelwidrig, g.datensaetze])).toEqual([
      [{ art: 'setRequired', feld: 'title', neuerName: null }, 0, null],
      [{ art: 'setRequired', feld: 'loanNote', neuerName: null }, 2, null],
    ]);
  });

  it('S12 übergibt die Schritt-Beschreibung mit dem Feld an die Naht', async () => {
    const b = bibliothek();
    const naht = vi.fn((text) => text);
    const ergebnis = await auftrag(b.dateien, { trageSchrittEin: naht }).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: pflicht('loannote'),
    });
    expect(ergebnis.ok).toBe(true);
    expect(naht).toHaveBeenCalledTimes(1);
    expect(naht.mock.calls[0][1]).toEqual({ art: 'setRequired', angaben: { feld: 'loanNote' } });
    expect(ergebnis.beschreibung).toEqual({ art: 'setRequired', angaben: { feld: 'loanNote' } });
  });

  it('weist ein Feld, das schon Pflicht ist, einen Wahrheitswert und ein unbekanntes Feld ab und schreibt nichts', async () => {
    const b = bibliothek();
    const schema = auftrag(b.dateien);
    expect(
      (await schema.fuehreAus(b.wurzel, { tabelle: 'Library.md', schritt: pflicht('loanNote') }))
        .ok,
    ).toBe(true);
    const vorher = alleTexte(b.dateien);
    const belegVorher = (await leseBelegDatei(b.library)).belege.length;
    const versuche = [
      [pflicht('loanNote'), { code: PFLICHT_CODES.schonPflicht, feld: 'loanNote' }],
      [pflicht('onShelf'), { code: PFLICHT_CODES.wahrheitswert, feld: 'onShelf' }],
      [pflicht('isbn'), { code: PLAN_CODES.feldUnbekannt }],
    ];
    for (const [schritt, erwartet] of versuche) {
      const auftragSo = { tabelle: 'Library.md', schritt };
      expect(await schema.vorschau(b.wurzel, auftragSo)).toMatchObject({ ok: false, ...erwartet });
      expect(await schema.fuehreAus(b.wurzel, auftragSo)).toMatchObject({ ok: false, ...erwartet });
    }
    expect(alleTexte(b.dateien)).toEqual(vorher);
    expect((await leseBelegDatei(b.library)).belege).toHaveLength(belegVorher);
  });

  it('weist eine ungespeicherte Tabellen-Datei ab, ohne zu schreiben', async () => {
    const b = bibliothek();
    const vorher = alleTexte(b.dateien);
    const ergebnis = await auftrag(b.dateien, { ungespeichert: () => true }).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: pflicht('loanNote'),
    });
    expect(ergebnis).toMatchObject({ ok: false, code: SCHEMA_CODES.ungespeichert });
    expect(alleTexte(b.dateien)).toEqual(vorher);
  });
});

// --- Kartei-Form -----------------------------------------------------------------------------

describe('Pflicht-Angabe setzen: Kartei-Form (4T-002538, AK1, AK3)', () => {
  it('zählt die Karteikarten ohne Wert und schreibt keine Karteikarte', async () => {
    const k = kartei();
    const vorher = alleTexte(k.dateien);
    const schema = auftrag(k.dateien);
    const vorschau = await schema.vorschau(k.wurzel, {
      tabelle: 'Personen/Personen.md',
      schritt: pflicht('born'),
    });
    expect(vorschau.ok, JSON.stringify(vorschau)).toBe(true);
    // Lem fehlt die Angabe, Anonym trägt einen leeren Text.
    expect(vorschau.neuRegelwidrig).toBe(2);
    expect(vorschau.kartei).toBe(true);
    expect(vorschau.datensaetze).toBe(3);
    const ergebnis = await schema.fuehreAus(k.wurzel, {
      tabelle: 'Personen/Personen.md',
      schritt: pflicht('born'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.regelwidrig).toBe(2);
    for (const p of [k.p.eco, k.p.lem, k.p.anonym]) expect(lies(p)).toBe(vorher.get(p));
    expect(definition(lies(k.p.kopf)).fields[1]).toMatchObject({ name: 'born', required: true });
  });
});

// --- Lese-Fall und Nachpflege ----------------------------------------------------------------

describe('Nach der Annahme: Markierung beim Lesen und Nachpflege beim Schreiben (4T-002538, AK4)', () => {
  it('markiert die leere Pflicht-Zelle beim Lesen und verlangt sie bei der nächsten Änderung', async () => {
    const b = bibliothek();
    expect(
      (
        await auftrag(b.dateien).fuehreAus(b.wurzel, {
          tabelle: 'Library.md',
          schritt: pflicht('loanNote'),
        })
      ).ok,
    ).toBe(true);
    const text = lies(b.library);
    const gelesen = parseRecordBlock(datensatzRumpf(text).rumpf, definition(text).fields);
    const markiert = gelesen.records
      .filter((r) => r.cells[1].error === CELL_ERRORS.required)
      .map((r) => r.id);
    expect(markiert).toEqual(['r-00002', 'r-00003']);

    // Die Änderung eines anderen Feldes eines solchen Datensatzes wird abgewiesen.
    const erwartet = {
      title: 'Ohne Vermerk',
      loanNote: '',
      pages: '10',
      lent: '',
      back: '',
      onShelf: 'x',
    };
    const schreiben = schreibSchnittstelle();
    const aendern = (werte) =>
      schreiben.fuehreAuftragAus(b.wurzel, {
        anweisungen: [{ tabelle: 'Library.md', art: 'update', id: 'r-00003', erwartet, werte }],
      });
    const abgewiesen = await aendern({ pages: '12' });
    expect(abgewiesen.ok).toBe(false);
    expect(abgewiesen.lagen.map((l) => [l.code, l.feld])).toEqual([
      [LAGEN.pflichtFehlt, 'loanNote'],
    ]);
    expect(lies(b.library)).toBe(text);
    // Mit dem nachgetragenen Wert wird geschrieben.
    const nachgepflegt = await aendern({ pages: '12', loanNote: 'bei Clara' });
    expect(nachgepflegt.ok, JSON.stringify(nachgepflegt)).toBe(true);
    expect(lies(b.library)).toContain('| Ohne Vermerk\n| bei Clara\n| 12\n');
  });
});

// --- Dieselbe Zählung für den Typ-Wechsel ----------------------------------------------------

describe('Eine Zählung für jede Vorschau (4T-002538, AK2)', () => {
  it('der Typ-Wechsel nennt dieselbe Zahl wie die Zählung gegen denselben Plan', async () => {
    const b = bibliothek();
    const direkt = await wirkungGegen(b, (t) =>
      t.replace('    - name: pages\n', '    - name: pages\n      type: number\n'),
    );
    const vorschau = await auftrag(b.dateien).vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: { art: SCHEMA_ARTEN.typWechsel, name: 'pages', typ: 'number' },
    });
    expect(vorschau.ok, JSON.stringify(vorschau)).toBe(true);
    expect(vorschau.neuRegelwidrig).toBe(direkt.zahl);
    expect(vorschau.typWechsel.ungueltig).toBe(1);
    expect(vorschau.neuRegelwidrig).toBe(1);
  });
});
