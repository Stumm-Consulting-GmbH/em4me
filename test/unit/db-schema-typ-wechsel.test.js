// 4T-002536 (Epic 3E-000267, F7 A, S8, S10): Typ eines Feldes wechseln über den
// Schema-Auftrag — Umdeuten ohne Umwandeln in beiden Ablage-Formen, die Zahl der
// im neuen Typ ungültigen Werte über alle Segmente und Karteikarten, Werte des
// Dateikopfs als Zahl oder Wahrheitswert, der Wechsel zu und von einem
// Datensatz-Verweis samt Lösch-Schutz, die entfallenden Folge-Angaben, Abbruch und
// Abweisungen, der Beleg mit altem und neuem Typ und die Schritt-Beschreibung.
//
// **Echte Sperr-Verwaltung, echte Klammer, echter Wiederanlauf, echtes
// Dateisystem** in Temp-Ordnern (Muster `db-schema-umbenennen.test.js`); die Sicht
// des Bereichs entsteht aus Datei-Liste und Marken. Den Lösch-Schutz prüft die
// echte Schreib-Schnittstelle mit der echten Regel (Muster
// `db-regel-loeschschutz.test.js`).
//
// **Gemessen wird an der Platte:** Kein Schritt dieses Vorgangs schreibt einen
// Datensatz-Wert; jede Datensatz-Datei und jede Karteikarte wird vor und nach dem
// Wechsel zeichengenau verglichen.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { SCHEMA_CODES, erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { PLAN_CODES, SCHEMA_ARTEN } from '../../src/main/database/schema-auftrag-plan.js';
import {
  TYP_WECHSEL_CODES,
  wechsleTypImText,
} from '../../src/main/database/schema-typ-wechsel-plan.js';
import { ZIEL_CODES } from '../../src/main/database/schema-typ-wechsel.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { belegPfadFuer, leseBelegDatei } from '../../src/main/database/change-log.js';
import { deuteDefinitionsBeleg } from '../../src/main/database/definitions-beleg.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { LAGEN } from '../../src/main/database/record-auftrag-pruefung.js';
import { REGEL_LAGEN, erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import { loeschschutzRegel } from '../../src/main/database/record-regel-loeschschutz.js';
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

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schema-typ-'));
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

const wechsel = (name, typ, zielTabelle) => ({
  art: SCHEMA_ARTEN.typWechsel,
  name,
  typ,
  ...(zielTabelle ? { zielTabelle } : {}),
});

// --- Bestand ---------------------------------------------------------------------------------

// «Library» in Tabellen-Form: Erwerb als Text, Autor als Text, Stand mit
// Wertebereich und Vorgabewert, Seiten als Zahl mit Untergrenze.
const LIBRARY = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title # Titel',
  '    - name: acquired',
  '    - name: author',
  '    - name: status',
  '      values: [offen, zu]',
  '      default: offen',
  '      label: Stand',
  '    - name: pages',
  '      type: number',
  '      options:',
  '        min: 0',
  '  key: title',
  '  lastId: 4',
  '---',
  '',
  'Die Bücher.',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| The Name of the Rose',
  '| 2019-03-14',
  '| Eco',
  '| offen',
  '| 512',
  '|- id="r-00002"',
  '| Solaris',
  '| 1999',
  '| Lem',
  '| zu',
  '| 204',
  '|- id="r-00003"',
  '| Ohne Erwerb',
  '| ',
  '| Niemand',
  '| ',
  '| 10',
  '|- id="r-00004"',
  '| Leer',
  '| 2020',
  '| ',
  '| offen',
  '| 0',
  '```',
  '',
];

const AUTHORS = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: name',
  '  key: name',
  '  lastId: 2',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Eco',
  '|- id="r-00002"',
  '| Lem',
  '```',
  '',
];

function bibliothek() {
  const wurzel = bereich();
  const dateien = new Map();
  const p = {
    library: lege(wurzel, dateien, 'Library.md', LIBRARY, 'table'),
    authors: lege(wurzel, dateien, 'Authors.md', AUTHORS, 'table'),
  };
  return { wurzel, dateien, p };
}

// Eine Kartei-Tabelle; die Werte stehen im Dateikopf als Zahl, als Text in
// Anführungszeichen, als Wahrheitswert und als freier Text.
const PERSONEN = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: name',
  '    - name: born',
  '    - name: active',
  '  key: name',
  '  lastId: 3',
  '---',
  '',
];

function karte(id, name, born, active) {
  return [
    '---',
    `db-record: ${id}`,
    `name: ${name}`,
    `born: ${born} # Jahr`,
    `active: ${active}`,
    '---',
    '',
    `# ${name}`,
    '',
    'Freitext nennt born: 1 und active.',
    '',
  ];
}

function kartei() {
  const wurzel = bereich();
  const dateien = new Map();
  const p = {
    kopf: lege(wurzel, dateien, 'Personen/Personen.md', PERSONEN, 'table'),
    eco: lege(wurzel, dateien, 'Personen/Eco.md', karte('r-00001', 'Eco', 1932, 'true'), 'record'),
    lem: lege(wurzel, dateien, 'Personen/Lem.md', karte('r-00002', 'Lem', '"1921"', 'x'), 'record'),
    anonym: lege(
      wurzel,
      dateien,
      'Personen/Anonym.md',
      karte('r-00003', 'Anonym', 'unbekannt', 'ja'),
      'record',
    ),
  };
  return { wurzel, dateien, p };
}

// --- Tabellen-Form ---------------------------------------------------------------------------

describe('Typ wechseln: Tabellen-Form (4T-002536, AK1, F7 A)', () => {
  it('AK1 nennt die Zahl der ungültigen Werte über alle Segmente und lässt jede Datensatz-Zeile zeichengleich', async () => {
    const wurzel = bereich();
    const dateien = new Map();
    // Jeder dritte Wert ist kein Zahl-Text; leere Werte zählen nicht.
    const werte = Array.from({ length: 30 }, (_, i) =>
      i % 3 === 0 ? `ca. ${i}` : i % 7 === 1 ? '' : String(100 + i),
    );
    const records = werte
      .map((w, i) => [`|- id="r-${String(i + 1).padStart(5, '0')}"`, `| Titel ${i + 1}`, `| ${w}`])
      .flat();
    const text = [
      '---',
      'db-table:',
      '  fields:',
      '    - name: title',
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
    const erwartet = werte.filter((w) => w !== '' && !/^\d+$/.test(w)).length;
    expect(erwartet).toBe(10);
    // Ungültige Werte stehen auch in Folge-Segmenten.
    expect(pfade.slice(1).some((p) => lies(p).includes('ca. '))).toBe(true);
    const vorher = alleTexte(dateien);

    const schema = auftrag(dateien);
    const vorschau = await schema.vorschau(wurzel, {
      tabelle: 'Gross.md',
      schritt: wechsel('pages', 'number'),
    });
    expect(vorschau.ok, JSON.stringify(vorschau)).toBe(true);
    expect(vorschau.typWechsel).toMatchObject({
      feld: 'pages',
      alt: 'string',
      neu: 'number',
      ziel: null,
      ungueltig: erwartet,
      nichtAufloesbar: 0,
      verweisBeginnt: false,
      verweisEndet: false,
      entfallen: [],
    });
    expect(vorschau.datensaetze).toBe(30);
    expect(vorschau.dateien).toEqual(['Gross.md']);
    expect(alleTexte(dateien)).toEqual(vorher);

    const ergebnis = await schema.fuehreAus(wurzel, {
      tabelle: 'Gross.md',
      schritt: wechsel('pages', 'number'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.geschriebeneDatensaetze).toBe(0);
    expect(ergebnis.ungueltig).toBe(erwartet);
    for (const p of pfade.slice(1)) expect(lies(p)).toBe(vorher.get(p));
    const kopf = lies(pfade[0]);
    expect(datensatzRumpf(kopf).rumpf).toBe(datensatzRumpf(vorher.get(pfade[0])).rumpf);
    expect(extractFrontmatter(kopf).body).toBe(extractFrontmatter(vorher.get(pfade[0])).body);
    expect(definition(kopf).fields.map((f) => [f.name, f.type])).toEqual([
      ['title', 'string'],
      ['pages', 'number'],
    ]);
  });

  it('AK1 ändert in der Definition allein die Zeilen des Feldes; Kommentare und übrige Angaben bleiben', async () => {
    const b = bibliothek();
    const vorher = lies(b.p.library);
    const ergebnis = await auftrag(b.dateien).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('acquired', 'date'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(lies(b.p.library)).toBe(
      vorher.replace('    - name: acquired\n', '    - name: acquired\n      type: date\n'),
    );
    // «1999» und «2020» sind kein Datum, die Lücke ist kein Wert.
    expect(ergebnis.ungueltig).toBe(2);
  });
});

// --- Kartei-Form -----------------------------------------------------------------------------

describe('Typ wechseln: Kartei-Form (4T-002536, AK1, AK6)', () => {
  it('AK6 deutet Werte des Dateikopfs als Zahl wie dieselbe Zelle und schreibt keine Karteikarte', async () => {
    const k = kartei();
    const vorher = alleTexte(k.dateien);
    const schema = auftrag(k.dateien);
    const vorschau = await schema.vorschau(k.wurzel, {
      tabelle: 'Personen/Personen.md',
      schritt: wechsel('born', 'number'),
    });
    expect(vorschau.ok, JSON.stringify(vorschau)).toBe(true);
    // 1932 (Zahl im Dateikopf) und "1921" (Text) sind Zahlen, «unbekannt» nicht.
    expect(vorschau.typWechsel.ungueltig).toBe(1);
    expect(vorschau.datensaetze).toBe(3);
    expect(vorschau.dateien).toEqual([path.join('Personen', 'Personen.md')]);
    const ergebnis = await schema.fuehreAus(k.wurzel, {
      tabelle: 'Personen/Personen.md',
      schritt: wechsel('born', 'number'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    for (const p of [k.p.eco, k.p.lem, k.p.anonym]) {
      expect(lies(p)).toBe(vorher.get(p));
      expect(fs.existsSync(belegPfadFuer(p))).toBe(false);
    }
    expect(definition(lies(k.p.kopf)).fields[1]).toMatchObject({ name: 'born', type: 'number' });
  });

  it('AK6 deutet einen Wahrheitswert des Dateikopfs wie die Zelle, die ihn schreibt', async () => {
    const k = kartei();
    const vorher = alleTexte(k.dateien);
    const vorschau = await auftrag(k.dateien).vorschau(k.wurzel, {
      tabelle: 'Personen/Personen.md',
      schritt: wechsel('active', 'boolean'),
    });
    // true (Wahrheitswert) und x sind gültig, «ja» nicht.
    expect(vorschau.typWechsel.ungueltig).toBe(1);
    expect(alleTexte(k.dateien)).toEqual(vorher);
  });
});

// --- Datensatz-Verweis -----------------------------------------------------------------------

function schreibSchnittstelle(dateien) {
  const sperrVerwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  const tabellenSicht = () => ({ status: 'ready', sicht: sichtAus(dateien) });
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
    pruefNaht: erzeugePruefNaht({ regeln: [loeschschutzRegel], tabellenSicht, fsp }),
  });
}

const loescheEco = {
  tabelle: 'Authors.md',
  art: 'delete',
  id: 'r-00001',
  erwartet: { name: 'Eco' },
};

describe('Typ wechseln: zu und von einem Datensatz-Verweis (4T-002536, AK2)', () => {
  it('AK2 nennt die nicht auflösbaren Werte; danach gilt der Lösch-Schutz, nach dem Rückwechsel nicht mehr', async () => {
    const b = bibliothek();
    const vorher = lies(b.p.library);
    const schema = auftrag(b.dateien);
    const zu = await schema.vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('author', 'record', 'Authors'),
    });
    expect(zu.ok, JSON.stringify(zu)).toBe(true);
    // «Niemand» trifft keinen Autor, die leere Zelle ist kein Wert.
    expect(zu.typWechsel).toMatchObject({
      alt: 'string',
      neu: 'record',
      ziel: 'Authors',
      ungueltig: 1,
      nichtAufloesbar: 1,
      verweisBeginnt: true,
      verweisEndet: false,
      entfallen: [],
    });
    expect(
      (
        await schema.fuehreAus(b.wurzel, {
          tabelle: 'Library.md',
          schritt: wechsel('author', 'record', 'Authors'),
        })
      ).ok,
    ).toBe(true);
    expect(datensatzRumpf(lies(b.p.library)).rumpf).toBe(datensatzRumpf(vorher).rumpf);
    expect(roh(lies(b.p.library)).fields[2]).toEqual({
      name: 'author',
      type: 'record',
      options: { table: 'Authors' },
    });

    const autorenVorher = lies(b.p.authors);
    const abgewiesen = await schreibSchnittstelle(b.dateien).fuehreAuftragAus(b.wurzel, {
      anweisungen: [loescheEco],
    });
    expect(abgewiesen.ok).toBe(false);
    expect(abgewiesen.lagen.map((l) => l.code)).toEqual([LAGEN.pruefBefund]);
    expect(abgewiesen.lagen[0].naht.code).toBe(REGEL_LAGEN.loeschenAbhaengige);
    expect(lies(b.p.authors)).toBe(autorenVorher);

    const weg = await schema.vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('author', 'string'),
    });
    expect(weg.typWechsel).toMatchObject({
      alt: 'record',
      neu: 'string',
      ungueltig: 0,
      verweisBeginnt: false,
      verweisEndet: true,
      entfallen: ['options.table'],
    });
    expect(
      (
        await schema.fuehreAus(b.wurzel, {
          tabelle: 'Library.md',
          schritt: wechsel('author', 'string'),
        })
      ).ok,
    ).toBe(true);
    expect(roh(lies(b.p.library)).fields[2]).toEqual({ name: 'author', type: 'string' });
    const geloescht = await schreibSchnittstelle(b.dateien).fuehreAuftragAus(b.wurzel, {
      anweisungen: [loescheEco],
    });
    expect(geloescht.ok, JSON.stringify(geloescht)).toBe(true);
    expect(datensatzRumpf(lies(b.p.library)).rumpf).toBe(datensatzRumpf(vorher).rumpf);
  });

  it('weist einen Verweis ohne Ziel-Tabelle, mit unbekannter Ziel-Tabelle und ohne bereite Sicht ab', async () => {
    const b = bibliothek();
    const vorher = alleTexte(b.dateien);
    const schema = auftrag(b.dateien);
    const ohne = await schema.vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('author', 'record'),
    });
    expect(ohne).toMatchObject({ ok: false, code: TYP_WECHSEL_CODES.zielFehlt });
    const unbekannt = await schema.fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('author', 'record', 'Verlage'),
    });
    expect(unbekannt).toMatchObject({ ok: false, code: ZIEL_CODES.zielUnbekannt, feld: 'Verlage' });
    const ohneSicht = await auftrag(b.dateien, {
      tabellenSicht: () => ({ status: 'unavailable' }),
    }).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('author', 'record', 'Authors'),
    });
    expect(ohneSicht).toMatchObject({ ok: false, code: ZIEL_CODES.bereichNichtBereit });
    expect(alleTexte(b.dateien)).toEqual(vorher);
    expect(fs.existsSync(belegPfadFuer(b.p.library))).toBe(false);
  });
});

// --- Folge-Angaben ---------------------------------------------------------------------------

describe('Typ wechseln: Folge-Angaben (4T-002536, AK3, S8)', () => {
  it('AK3 lässt Wertebereich und Vorgabewert eines Wahrheitswerts entfallen und nennt sie vorher', async () => {
    const b = bibliothek();
    const schema = auftrag(b.dateien);
    const vorschau = await schema.vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('status', 'boolean'),
    });
    expect(vorschau.typWechsel.entfallen).toEqual(['values', 'default']);
    // «offen» und «zu» sind keine Wahrheitswerte.
    expect(vorschau.typWechsel.ungueltig).toBe(3);
    const ergebnis = await schema.fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('status', 'boolean'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    const text = lies(b.p.library);
    expect(roh(text).fields[3]).toEqual({ name: 'status', label: 'Stand', type: 'boolean' });
    expect(text).toContain('    - name: title # Titel\n');
    // Die Definition wird nach dem Wechsel ohne Hinweis gelesen.
    expect(definition(text).hints).toEqual([]);
  });

  it('AK3 lässt einen Options-Schlüssel entfallen, den der neue Typ nicht kennt', async () => {
    const b = bibliothek();
    const ergebnis = await auftrag(b.dateien).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('pages', 'string'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.beschreibung.angaben.entfallen).toEqual(['options.min']);
    expect(roh(lies(b.p.library)).fields[4]).toEqual({ name: 'pages', type: 'string' });
    expect(definition(lies(b.p.library)).hints).toEqual([]);
  });

  it('lässt Angaben stehen, die zum neuen Typ passen', () => {
    const text = LIBRARY.join('\n');
    const um = wechsleTypImText(text, { feld: 'pages', neu: 'string', ziel: null });
    const datum = wechsleTypImText(text, { feld: 'status', neu: 'multiline', ziel: null });
    expect(um.ok).toBe(true);
    // Ein mehrzeiliger Text kennt keinen Wertebereich; der Vorgabewert bleibt.
    expect(datum.entfallen).toEqual(['values']);
    expect(roh(datum.text).fields[3]).toMatchObject({ default: 'offen', label: 'Stand' });
  });
});

// --- Abbruch, Abweisungen und Spur -----------------------------------------------------------

describe('Typ wechseln: Abbruch, Abweisungen und Spur (4T-002536, AK4, AK5, S12)', () => {
  it('AK4 schreibt in der Vorschau nichts; ohne Ausführung bleibt alles, wie es war', async () => {
    const b = bibliothek();
    const vorher = alleTexte(b.dateien);
    const vorschau = await auftrag(b.dateien).vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('acquired', 'number'),
    });
    expect(vorschau.ok).toBe(true);
    expect(alleTexte(b.dateien)).toEqual(vorher);
    expect(fs.readdirSync(b.wurzel).sort()).toEqual(['Authors.md', 'Library.md']);
  });

  it('AK4 weist ab, wenn die Tabellen-Datei ungespeicherte Änderungen trägt, und ohne Erlaubnis', async () => {
    const b = bibliothek();
    const vorher = alleTexte(b.dateien);
    const offen = await auftrag(b.dateien, { ungespeichert: (p) => p === b.p.library }).fuehreAus(
      b.wurzel,
      { tabelle: 'Library.md', schritt: wechsel('acquired', 'number') },
    );
    expect(offen).toMatchObject({ ok: false, code: SCHEMA_CODES.ungespeichert });
    expect(offen.dateien).toEqual([b.p.library]);
    const ohneRechte = await auftrag(b.dateien, { rechteFuer: undefined }).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('acquired', 'number'),
    });
    expect(ohneRechte).toMatchObject({ ok: false, code: SCHEMA_CODES.rechteNichtBestimmbar });
    expect(alleTexte(b.dateien)).toEqual(vorher);
  });

  it('weist einen unveränderten Typ, ein unbekanntes Feld und einen unbekannten Typ ab', async () => {
    const b = bibliothek();
    const schema = auftrag(b.dateien);
    const vorschau = (schritt) => schema.vorschau(b.wurzel, { tabelle: 'Library.md', schritt });
    expect(await vorschau(wechsel('Pages', 'number'))).toMatchObject({
      ok: false,
      code: TYP_WECHSEL_CODES.typUnveraendert,
      feld: 'pages',
    });
    expect(await vorschau(wechsel('isbn', 'number'))).toMatchObject({
      ok: false,
      code: PLAN_CODES.feldUnbekannt,
    });
    expect(await vorschau(wechsel('pages', 'geld'))).toMatchObject({
      ok: false,
      code: PLAN_CODES.feldUngueltig,
    });
  });

  it('AK5 schreibt genau einen Definitions-Beleg mit altem und neuem Typ und der Zahl ungültiger Werte', async () => {
    const b = bibliothek();
    const ergebnis = await auftrag(b.dateien).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('acquired', 'number'),
    });
    expect(ergebnis.ok).toBe(true);
    const belege = (await leseBelegDatei(b.p.library)).belege;
    expect(belege).toHaveLength(1);
    const gedeutet = deuteDefinitionsBeleg(belege[0]);
    expect(gedeutet).toMatchObject({
      typAlt: 'string',
      typNeu: 'number',
      ungueltig: 1,
      datensaetze: null,
      benutzer: 'anna',
    });
    expect(gedeutet.eintraege).toEqual([{ name: 'acquired', art: 'geaendert', angabe: false }]);
    const feld = belege[0].felder.find((f) => f.name === 'acquired');
    expect(feld.neu).toContain('"type":"number"');
  });

  it('S12 übergibt die Schritt-Beschreibung mit Feld, beiden Typen und entfallenen Angaben an die Naht', async () => {
    const b = bibliothek();
    const naht = vi.fn((text) => text);
    const ergebnis = await auftrag(b.dateien, { trageSchrittEin: naht }).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: wechsel('Status', 'boolean'),
    });
    expect(ergebnis.ok).toBe(true);
    expect(naht).toHaveBeenCalledTimes(1);
    expect(naht.mock.calls[0][1]).toEqual({
      art: 'changeType',
      angaben: {
        feld: 'status',
        alt: 'string',
        neu: 'boolean',
        ziel: null,
        entfallen: ['values', 'default'],
      },
    });
  });
});

// --- Die Definition im Text ------------------------------------------------------------------

describe('Typ wechseln: Definition im Text (4T-002536)', () => {
  it('weist einen Eintrag in einer Zeile ab, statt zu raten', () => {
    const text = ['---', 'db-table:', '  fields:', '    - {name: pages, type: number}', '---', ''];
    expect(wechsleTypImText(text.join('\n'), { feld: 'pages', neu: 'string', ziel: null })).toEqual(
      {
        ok: false,
        code: PLAN_CODES.definitionNichtZeilenweise,
      },
    );
  });

  it('behält Zeilenenden und Kommentar der Typ-Zeile', () => {
    const text = [
      '---',
      'db-table:',
      '  fields:',
      '    - name: pages',
      '      type: "string" # Seiten',
      '---',
      '',
    ].join('\r\n');
    const um = wechsleTypImText(text, { feld: 'pages', neu: 'number', ziel: null });
    expect(um.ok).toBe(true);
    expect(um.text).toBe(text.replace('type: "string" # Seiten', 'type: number # Seiten'));
  });

  it('schreibt die Ziel-Tabelle in einen vorhandenen Block options und lässt übrige Schlüssel', () => {
    const text = [
      '---',
      'db-table:',
      '  fields:',
      '    - name: code',
      '      options:',
      '        maxLength: 8 # kurz',
      '---',
      '',
    ].join('\n');
    const um = wechsleTypImText(text, { feld: 'code', neu: 'record', ziel: 'Codes' });
    expect(um.ok).toBe(true);
    // maxLength gehört dem Text-Typ; der Verweis verwirft ihn.
    expect(um.entfallen).toEqual(['options.maxLength']);
    expect(roh(um.text).fields[0]).toEqual({
      name: 'code',
      type: 'record',
      options: { table: 'Codes' },
    });
  });
});
