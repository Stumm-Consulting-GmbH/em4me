// 4T-002675 (Epic 3E-000268, Story 4S-001208): Mehrdeutige Zahlen beim Einlesen
// einer CSV-Datei werden nicht mehr still nach der Region gelesen.
//
// Die Regel des Vorschlags der Zahlen-Schreibweise in dieser Reihenfolge:
// eindeutiger Hinweis der Datei (Herkunft `datei`); Kennungs-Spalte `db-record`,
// also das Austausch-Format der Anwendung (Dezimalpunkt, Herkunft `austausch`);
// ohne beides bei einer mehrdeutigen Zelle oder widersprüchlichen Hinweisen
// kein Vorschlag, sondern die Wahl (`wahlNoetig`); sonst die Region.
//
// Dazu, weil die Kanäle beider Richtungen hier schon stehen: der Rundlauf über
// alle Feld-Typen (Story 4S-001206, AK3) und das mehrdeutige Datum (Story
// 4S-001208, AK4).
//
// **Gemessen wird an den Dateien des Bereichs**, über die echten Kanäle des
// Ausgebens und des Einlesens, an einer echten Schreib-Schnittstelle mit echter
// Sperr-Verwaltung und echtem Dateisystem in temporären Ordnern. Die Helfer zum
// Aufbau sind aus `db-austausch-einlesen.test.js` kopiert und nicht importiert,
// damit die Prüfdatei für sich steht.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { registerDatabaseCsvImportIpc } from '../../src/main/ipc/database-csv-import.js';
import { registerDatabaseCsvExportIpc } from '../../src/main/ipc/database-csv-export.js';
import { registerDatatableCsvExportIpc } from '../../src/main/ipc/datatable-csv-export.js';
import { parsePerspectiveDatatable } from '../../src/shared/markdown/perspective-datatable.js';
import { csvAusDatentabelle } from '../../src/shared/csv/datatable-csv-rows.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import { berechtigungRegel } from '../../src/main/database/record-regel-berechtigung.js';
import { verweisRegel } from '../../src/main/database/record-regel-verweis.js';
import { schluesselRegel } from '../../src/main/database/record-regel-schluessel.js';
import { pruefregelnRegel } from '../../src/main/database/record-regel-pruefregeln.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { parseCsv } from '../../src/shared/csv/csv-reader.js';
import { DB_COLUMN_TYPES } from '../../src/shared/database/table-columns.js';

// --- Aufbau ------------------------------------------------------------------------------

let tmpDirs = [];
let verwaltungen = [];

afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

const ZEITPUNKT = '2026-11-14T08:00:00Z';
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-026' };
const KONFIG = { leseKonfig: async () => undefined };

function lege(wurzel, relativ, text) {
  const pfad = path.join(wurzel, ...relativ.split('/'));
  fs.mkdirSync(path.dirname(pfad), { recursive: true });
  fs.writeFileSync(pfad, text, 'utf8');
  return pfad;
}

// Alle Dateien unter einer Wurzel mit Inhalt; der Ordner der Quell-Dateien bleibt draußen.
function abbild(wurzel) {
  const eintraege = {};
  const gehe = (ordner) => {
    for (const e of fs.readdirSync(ordner, { withFileTypes: true })) {
      const voll = path.join(ordner, e.name);
      const rel = path.relative(wurzel, voll).split(path.sep).join('/');
      if (rel === 'quelle') continue;
      if (e.isDirectory()) gehe(voll);
      else eintraege[rel] = fs.readFileSync(voll).toString('base64');
    }
  };
  gehe(wurzel);
  return eintraege;
}

// Eine Tabelle mit Schlüssel `Name` und dem Zahl-Feld `Wert`.
function tabelle(datensaetze, lastId) {
  return [
    '---',
    'db-table:',
    `  lastId: ${lastId}`,
    '  fields:',
    '    - name: Name',
    '      required: true',
    '    - name: Wert',
    '      type: number',
    '  key: Name',
    '---',
    '',
    '```perspective-records',
    ...datensaetze,
    '```',
    '',
  ].join('\n');
}

function bereich(tabellen) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-mehrdeutig-'));
  tmpDirs.push(wurzel);
  const pfade = {};
  for (const [name, text] of Object.entries(tabellen))
    pfade[name] = lege(wurzel, `${name}.md`, text);
  return { wurzel, pfade };
}

function rechte() {
  const je = { create: true, update: true, delete: true, define: false };
  return async () => ({ status: 'ready', rolle: 'pruefer', rechte: { Messwerte: je, Ziel: je } });
}

function schnittstelle(sicht) {
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG });
  const pruefNaht = erzeugePruefNaht({
    regeln: [berechtigungRegel, verweisRegel, schluesselRegel, pruefregelnRegel],
    tabellenSicht: sicht,
    rechteFuer: rechte(),
    fsp: fs.promises,
  });
  return erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
      laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
      herkunft: () => HERKUNFT,
    }),
    erweiterungAktiv: () => true,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
    pruefNaht,
    rechteFuer: rechte(),
  });
}

// Die Kanäle des Ausgebens und des Einlesens an einem Bereich, mit Attrappen der
// Dialoge. `dezimal` ist das Dezimalzeichen der Region beim Einlesen.
function aufbau({ wurzel, pfade }, dezimal) {
  const sicht = () => ({
    status: 'ready',
    sicht: { dbKindsPerFile: new Map(Object.values(pfade).map((p) => [p, ['table']])) },
  });
  const kanaele = new Map();
  const zustand = { quelle: null, ziel: null };
  const gemeinsam = {
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => sicht(),
      hatUngespeichertenStand: () => false,
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => true,
    tForWindow: (_fenster, key) => `[${key}]`,
  };
  const handle = (kanal, fn) => kanaele.set(kanal, fn);
  registerDatabaseCsvExportIpc(handle, {
    ...gemeinsam,
    app: { getSystemLocale: () => 'de-DE' },
    dialog: { showSaveDialog: async () => ({ canceled: false, filePath: zustand.ziel }) },
    leseListentrennzeichen: () => ';',
  });
  registerDatabaseCsvImportIpc(handle, {
    ...gemeinsam,
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: [zustand.quelle] }),
    },
    schreibSchnittstelle: schnittstelle(sicht),
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
    leseDezimalzeichen: () => dezimal,
  });
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
  return { ruf, zustand };
}

// Öffnet die Datei für die Tabelle und bildet den Plan mit den Angaben.
async function plane(k, tabelleName, angaben = {}) {
  const offen = await k.ruf('database:csvImportOpen', { tabelle: tabelleName });
  expect(offen.ok).toBe(true);
  const antwort = await k.ruf('database:csvImportPlan', {
    vorgang: offen.vorgang,
    trennzeichen: offen.trennzeichen,
    angaben,
  });
  expect(antwort.ok).toBe(true);
  return { offen, plan: antwort.plan };
}

function anwenden(k, offen, plan, angaben = {}) {
  return k.ruf('database:csvImportApply', {
    vorgang: offen.vorgang,
    trennzeichen: plan.trennzeichen,
    angaben,
    signatur: plan.signatur,
  });
}

// Ein Bereich mit leerer Ziel-Tabelle und einer Quell-Datei ohne Kennungs-Spalte.
function mitQuelle(zeilen, dezimal) {
  const b = bereich({ Ziel: tabelle([], 0) });
  const k = aufbau(b, dezimal);
  k.zustand.quelle = lege(b.wurzel, 'quelle/daten.csv', zeilen.join('\r\n') + '\r\n');
  return { b, k };
}

// Die Werte des Feldes `Wert` in der Ziel-Tabelle, in der Reihenfolge der Datei.
function werteIn(pfad) {
  const text = fs.readFileSync(pfad, 'utf8');
  return [...text.matchAll(/\|- id="r-\d+"\n\| [^\n]*\n\| ([^\n]*)\n/g)].map((m) => m[1]);
}

// --- (a) Hin und zurück ------------------------------------------------------------------

// Zwei Dateien: Mit `0.125` gibt die Datei seit der Nachbesserung zur führenden
// Null selbst den Hinweis auf den Dezimalpunkt (Fall 1); nur mit `12.500` und
// `-1.250` trägt allein die Kennungs-Spalte die Schreibweise (Fall 2).
const HIN_UND_ZURUECK = [
  [['0.125', '12.500', '-1.250'], 'datei', null],
  [
    ['12.500', '-1.250'],
    'austausch',
    { anzahl: 2, beispiel: { roh: '12.500', punkt: '12.500', komma: '12500' } },
  ],
];

describe('Mehrdeutige Zahlen: die eigene Ausgabe kommt unverändert zurück (4T-002675, AK1)', () => {
  for (const [werte, herkunft, mehrdeutig] of HIN_UND_ZURUECK) {
    it(`Ausgeben und in einer Region mit Dezimalkomma wieder einlesen (${werte.join(', ')}): Zeichen für Zeichen dieselben Zahlen`, async () => {
      const quelle = werte.flatMap((wert, i) => [
        `|- id="r-0000${i + 1}"`,
        `| ${String.fromCharCode(65 + i)}`,
        `| ${wert}`,
      ]);
      const b = bereich({ Messwerte: tabelle(quelle, werte.length), Ziel: tabelle([], 0) });
      const k = aufbau(b, ',');
      const datei = path.join(b.wurzel, 'quelle', 'Messwerte.csv');
      fs.mkdirSync(path.dirname(datei));
      k.zustand.ziel = datei;
      const ausgabe = { trennzeichen: ';', schutz: true };
      expect((await k.ruf('database:exportCsv', { tabelle: 'Messwerte', ...ausgabe })).ok).toBe(
        true,
      );
      const ausgegeben = fs.readFileSync(datei, 'utf8');

      k.zustand.quelle = datei;
      const { offen, plan } = await plane(k, 'Ziel', { kennungenUebernehmen: true });
      expect(plan.angelegt).toBe(werte.length);
      // Angewendet wird mit der gezeigten Schreibweise, wie die Oberfläche es tut.
      const antwort = await anwenden(k, offen, plan, {
        zahlSchreibweise: plan.zahlSchreibweise.wert,
        kennungenUebernehmen: true,
      });
      expect(antwort.ok).toBe(true);
      expect(werteIn(b.pfade.Ziel)).toEqual(werte);
      expect(plan.zahlSchreibweise).toEqual({
        wert: 'punkt',
        vorschlag: 'punkt',
        herkunft,
        widerspruch: false,
        wahlNoetig: false,
        mehrdeutig,
      });

      // Die Ziel-Tabelle wieder ausgegeben ergibt dieselbe Datei, Zeichen für Zeichen.
      const zweite = path.join(b.wurzel, 'quelle', 'Ziel.csv');
      k.zustand.ziel = zweite;
      expect((await k.ruf('database:exportCsv', { tabelle: 'Ziel', ...ausgabe })).ok).toBe(true);
      expect(fs.readFileSync(zweite, 'utf8')).toBe(ausgegeben);
    });
  }
});

// --- Hin und zurück über alle Feld-Typen (Story 4S-001206, AK3) ------------------
//
// Je ein Feld jedes Typs aus `src/shared/database/table-columns.js`, drei
// Datensätze mit gesetzten und leeren Werten. Ausgegeben mit Schutz (Vorgabe),
// mit «Kennungen der Datei übernehmen» in eine leere Kopie eingelesen, beide
// Tabellen danach ohne Schutz ausgegeben und Zeile für Zeile verglichen. Der
// Datensatz-Verweis zeigt in die eigene Tabelle; die Kopie nennt deshalb sich
// selbst als Ziel, sonst gleicht ihre Definition der Quelle.
const TYP_FELDER = [
  ['Text', 'string'],
  ['Notiz', 'multiline'],
  ['Menge', 'number'],
  ['Erledigt', 'boolean'],
  ['Tag', 'date'],
  ['Zeit', 'time'],
  ['Quelle', 'link'],
  ['Partner', 'record'],
];

const typTabelle = (name, lastId, datensaetze) =>
  [
    '---',
    'db-table:',
    `  lastId: ${lastId}`,
    '  fields:',
    ...TYP_FELDER.flatMap(([feld, typ]) => [
      `    - name: ${feld}`,
      `      type: ${typ}`,
      ...(typ === 'record' ? ['      options:', `        table: ${name}`] : []),
    ]),
    '---',
    '',
    '```perspective-records',
    ...datensaetze,
    '```',
    '',
  ].join('\n');

// Die Werte je Datensatz in der Reihenfolge der Felder; ein mehrzeiliger Wert
// setzt sich im Datensatz-Block auf der nächsten Zeile ohne Marker fort.
const TYP_WERTE = [
  [
    'r-00001',
    '=Formel; mit "Zitat"',
    'Zeile eins\nZeile zwei',
    '1234.5',
    'x',
    '2026-03-04',
    '09:30',
    '[[Buch]]',
    'r-00002',
  ],
  ['r-00002', 'Größe', '', '-0.25', '', '2026-12-31', '23:59', '', 'r-00001'],
  ['r-00003', '', 'Nur Notiz', '0', 'x', '', '00:00', '[[Andere Seite]]', ''],
];
const TYP_DATENSAETZE = TYP_WERTE.flatMap(([id, ...werte]) => [
  `|- id="${id}"`,
  ...werte.map((w) => `| ${w}`),
]);

describe('Hin und zurück über alle Feld-Typen (Story 4S-001206, AK3)', () => {
  it('jeder Feld-Typ, gesetzte und leere Werte: nach Ausgeben und Einlesen mit Kennungen kein Unterschied', async () => {
    // Die Tabelle deckt jeden Typ des Typ-Satzes genau einmal.
    expect(TYP_FELDER.map(([, typ]) => typ).sort()).toEqual([...DB_COLUMN_TYPES].sort());
    const b = bereich({
      Messwerte: typTabelle('Messwerte', 3, TYP_DATENSAETZE),
      Ziel: typTabelle('Ziel', 0, []),
    });
    const k = aufbau(b, ',');
    const datei = path.join(b.wurzel, 'quelle', 'Messwerte.csv');
    fs.mkdirSync(path.dirname(datei));
    k.zustand.ziel = datei;
    const mitSchutz = { trennzeichen: ';', schutz: true };
    expect(await k.ruf('database:exportCsv', { tabelle: 'Messwerte', ...mitSchutz })).toEqual({
      ok: true,
      datensaetze: 3,
      datei: 'Messwerte.csv',
    });

    k.zustand.quelle = datei;
    const angaben = { kennungenUebernehmen: true };
    const { offen, plan } = await plane(k, 'Ziel', angaben);
    expect([plan.angelegt, plan.abgewiesen, plan.kennungen.uebernommen]).toEqual([3, 0, 3]);
    // Kein Wert wird beim Einlesen umgeschrieben.
    expect(plan.umgeschrieben).toBe(0);
    const antwort = await anwenden(k, offen, plan, {
      ...angaben,
      zahlSchreibweise: plan.zahlSchreibweise.wert,
    });
    expect(antwort.ok).toBe(true);
    expect(antwort.bericht.umgeschrieben).toBe(0);

    // Vergleich aller Werte aller Datensätze, samt Kennung, ohne Schutz-Zeichen.
    const ohneSchutz = { trennzeichen: ';', schutz: false };
    const zeilenVon = async (tabelleName) => {
      k.zustand.ziel = path.join(b.wurzel, 'quelle', `${tabelleName}-ohne.csv`);
      expect((await k.ruf('database:exportCsv', { tabelle: tabelleName, ...ohneSchutz })).ok).toBe(
        true,
      );
      const text = fs.readFileSync(k.zustand.ziel, 'utf8');
      return parseCsv(text, { delimiter: ';' }).rows.map((r) => r.cells);
    };
    const vorher = await zeilenVon('Messwerte');
    expect(vorher).toEqual([['db-record', ...TYP_FELDER.map(([feld]) => feld)], ...TYP_WERTE]);
    expect(await zeilenVon('Ziel')).toEqual(vorher);
  });
});

// --- Mehrdeutiges Datum (Story 4S-001208, AK4) ---------------------------------------
//
// Ein Datum wie «03/04/2026» ist je nach Land der 3. April oder der 4. März. Es
// wird nicht umgeschrieben, und seine Zeile wird abgewiesen.
const TERMINE = [
  '---',
  'db-table:',
  '  lastId: 0',
  '  fields:',
  '    - name: Name',
  '      required: true',
  '    - name: Tag',
  '      type: date',
  '  key: Name',
  '---',
  '',
  '```perspective-records',
  '```',
  '',
].join('\n');

describe('Mehrdeutiges Datum beim Einlesen (Story 4S-001208, AK4)', () => {
  it('«03/04/2026»: nicht umgeschrieben, Zeile mit Nummer und Grund in Vorschau und Bericht, die übrigen angelegt', async () => {
    const b = bereich({ Ziel: TERMINE });
    const k = aufbau(b, '.');
    const zeilen = ['Name;Tag', 'Erstes;05.03.2026', 'Zweites;03/04/2026', 'Drittes;'];
    k.zustand.quelle = lege(b.wurzel, 'quelle/daten.csv', zeilen.join('\r\n') + '\r\n');
    const { offen, plan } = await plane(k, 'Ziel');
    expect([plan.angelegt, plan.abgewiesen]).toEqual([2, 1]);
    // Umgeschrieben ist allein «05.03.2026» der angelegten Zeile 2.
    expect(plan.umgeschrieben).toBe(1);
    const gruende = [[[3], 1, '[database.auftrag.auftragTypVerletzt]']];
    expect(plan.gruende.map((g) => [g.faelle, g.anzahl, g.grund])).toEqual(gruende);
    const antwort = await anwenden(k, offen, plan);
    expect(antwort.ok).toBe(true);
    expect(antwort.bericht.abgewiesen).toBe(1);
    expect(antwort.bericht.gruende.map((g) => [g.faelle, g.anzahl, g.grund])).toEqual(gruende);
    const text = fs.readFileSync(b.pfade.Ziel, 'utf8');
    expect(text).toContain('| Erstes\n| 2026-03-05\n');
    expect(text).toContain('| Drittes');
    expect(text).not.toContain('Zweites');
    for (const gelesen of ['2026-04-03', '2026-03-04', '03/04/2026'])
      expect(text).not.toContain(gelesen);
  });
});

// --- (b) Wahl nötig -----------------------------------------------------------------------

describe('Mehrdeutige Zahlen: ohne Kennungs-Spalte ist die Wahl nötig (4T-002675, AK2)', () => {
  for (const [region, roh, punkt, komma] of [
    [',', '12.500', '12.500', '12500'],
    ['.', '1,234', '1234', '1.234'],
  ]) {
    it(`Region «${region}», Zelle «${roh}»: kein Vorschlag, nichts anwendbar, Abweisung ohne Angabe`, async () => {
      const zeilen = ['Name;Wert', `A;${roh}`, 'B;7'];
      const { b, k } = mitQuelle(zeilen, region);
      const vorher = abbild(b.wurzel);
      const { offen, plan } = await plane(k, 'Ziel');
      expect(plan.zahlSchreibweise).toEqual({
        wert: null,
        vorschlag: null,
        herkunft: null,
        widerspruch: false,
        wahlNoetig: true,
        mehrdeutig: { anzahl: 1, beispiel: { roh, punkt, komma } },
      });
      expect(plan.geprueft).toBe(false);
      expect([plan.angelegt, plan.abgewiesen, plan.einlesbar]).toEqual([0, 0, false]);
      const antwort = await anwenden(k, offen, plan);
      expect(antwort.code).toBe('csvZahlSchreibweiseFehlt');
      expect(antwort.plan.zahlSchreibweise.wahlNoetig).toBe(true);
      expect(abbild(b.wurzel)).toEqual(vorher);
    });

    for (const [wahl, erwartet] of [
      ['punkt', punkt],
      ['komma', komma],
    ]) {
      it(`Region «${region}», Zelle «${roh}», gewählt «${wahl}»: gespeichert wird ${erwartet}`, async () => {
        const { b, k } = mitQuelle(['Name;Wert', `A;${roh}`, 'B;7'], region);
        const angaben = { zahlSchreibweise: wahl };
        const { offen, plan } = await plane(k, 'Ziel', angaben);
        expect(plan.zahlSchreibweise).toMatchObject({ wert: wahl, wahlNoetig: true });
        expect([plan.geprueft, plan.angelegt, plan.einlesbar]).toEqual([true, 2, true]);
        expect((await anwenden(k, offen, plan, angaben)).ok).toBe(true);
        expect(werteIn(b.pfade.Ziel)).toEqual([erwartet, '7']);
      });
    }
  }
});

// 4T-002688: Ein Hochkomma vor einer Zahl (Schutz-Zeichen einer fremden Datei)
// entzieht die Zelle nicht der Erkennung; sie sieht denselben entschützten
// Wert wie der Umschreiber.
describe('Mehrdeutige Zahlen: geschützte Zelle in der Erkennung (4T-002688)', () => {
  it("«'-1.234» als einzige Zahl ohne Kennungs-Spalte verlangt die Wahl, Beispiel entschützt", async () => {
    const { k } = mitQuelle(['Name;Wert', "A;'-1.234"], ',');
    const { plan } = await plane(k, 'Ziel');
    expect(plan.zahlSchreibweise).toMatchObject({
      wert: null,
      wahlNoetig: true,
      mehrdeutig: { anzahl: 1, beispiel: { roh: '-1.234', punkt: '-1.234', komma: '-1234' } },
    });
    expect(plan.geprueft).toBe(false);
  });

  for (const [wahl, erwartet] of [
    ['punkt', '-1.234'],
    ['komma', '-1234'],
  ]) {
    it(`«'-1.234», gewählt «${wahl}»: gespeichert wird ${erwartet}`, async () => {
      const { b, k } = mitQuelle(['Name;Wert', "A;'-1.234"], ',');
      const angaben = { zahlSchreibweise: wahl };
      const { offen, plan } = await plane(k, 'Ziel', angaben);
      expect((await anwenden(k, offen, plan, angaben)).ok).toBe(true);
      expect(werteIn(b.pfade.Ziel)).toEqual([erwartet]);
    });
  }

  it("«'-1,5»: eindeutiger Hinweis Komma, gespeichert wird -1.5", async () => {
    const { b, k } = mitQuelle(['Name;Wert', "A;'-1,5"], '.');
    const { offen, plan } = await plane(k, 'Ziel');
    expect(plan.zahlSchreibweise).toMatchObject({ wert: 'komma', herkunft: 'datei' });
    expect((await anwenden(k, offen, plan, { zahlSchreibweise: 'komma' })).ok).toBe(true);
    expect(werteIn(b.pfade.Ziel)).toEqual(['-1.5']);
  });
});

// --- (c) bis (f) --------------------------------------------------------------------------

describe('Mehrdeutige Zahlen: übrige Fälle der Regel (4T-002675, AK3, AK4)', () => {
  it('(c) nur ganze Zahlen ohne Kennungs-Spalte: Vorschlag der Region, keine Wahl', async () => {
    const { k } = mitQuelle(['Name;Wert', 'A;7', 'B;12'], ',');
    const { plan } = await plane(k, 'Ziel');
    expect(plan.zahlSchreibweise).toEqual({
      wert: 'komma',
      vorschlag: 'komma',
      herkunft: 'region',
      widerspruch: false,
      wahlNoetig: false,
      mehrdeutig: null,
    });
    expect(plan.einlesbar).toBe(true);
  });

  it('(d) eindeutiger Hinweis und eine mehrdeutige Zelle: der Hinweis gilt, keine Wahl', async () => {
    const { b, k } = mitQuelle(['Name;Wert', 'A;1,5', 'B;1.234'], '.');
    const { offen, plan } = await plane(k, 'Ziel');
    expect(plan.zahlSchreibweise).toEqual({
      wert: 'komma',
      vorschlag: 'komma',
      herkunft: 'datei',
      widerspruch: false,
      wahlNoetig: false,
      mehrdeutig: null,
    });
    expect((await anwenden(k, offen, plan, { zahlSchreibweise: 'komma' })).ok).toBe(true);
    expect(werteIn(b.pfade.Ziel)).toEqual(['1.5', '1234']);
  });

  it('(e) widersprüchliche Hinweise: ohne Kennungs-Spalte die Wahl, mit ihr der Dezimalpunkt samt Hinweis', async () => {
    const ohne = mitQuelle(['Name;Wert', 'A;1,5', 'B;2.5'], ',');
    const erster = await plane(ohne.k, 'Ziel');
    expect(erster.plan.zahlSchreibweise).toMatchObject({
      wert: null,
      widerspruch: true,
      wahlNoetig: true,
      mehrdeutig: null,
    });
    const mit = mitQuelle(['db-record;Name;Wert', 'r-00007;A;1,5', 'r-00008;B;2.5'], ',');
    const zweiter = await plane(mit.k, 'Ziel');
    expect(zweiter.plan.zahlSchreibweise).toEqual({
      wert: 'punkt',
      vorschlag: 'punkt',
      herkunft: 'austausch',
      widerspruch: true,
      wahlNoetig: false,
      mehrdeutig: null,
    });
  });

  // Seit der Nachbesserung zur führenden Null gibt `0.125` den Hinweis auf den
  // Dezimalpunkt; `12.500` bleibt mehrdeutig und verlangt die Wahl.
  for (const [wert, erwartet] of [
    ['0.125', { wert: 'punkt', herkunft: 'datei', wahlNoetig: false, mehrdeutig: null }],
    [
      '12.500',
      {
        wert: null,
        wahlNoetig: true,
        mehrdeutig: { anzahl: 1, beispiel: { roh: '12.500', punkt: '12.500', komma: '12500' } },
      },
    ],
  ]) {
    it(`(f) die Datei einer Datentabelle mit ${wert}`, async () => {
      const { b, k } = mitQuelle(['Name;Wert'], ',');
      const ziel = path.join(b.wurzel, 'quelle', 'Messung.csv');
      const kanaele = new Map();
      registerDatatableCsvExportIpc((kanal, fn) => kanaele.set(kanal, fn), {
        app: { getSystemLocale: () => 'de-DE' },
        dialog: { showSaveDialog: async () => ({ canceled: false, filePath: ziel }) },
        senderWindow: () => null,
        tForWindow: (_fenster, key) => key,
        MAX_EMBED_BYTES: 5 * 1024 * 1024,
        leseListentrennzeichen: () => ';',
      });
      const gefasst = csvAusDatentabelle(
        parsePerspectiveDatatable(
          `table: Messung\ncolumns: Name:text, Wert:number\n| A | ${wert} |`,
        ),
      );
      const ausgabe = await kanaele.get('datatable:exportCsv')(
        { sender: { id: 7 } },
        {
          zeilen: gefasst.zeilen,
          typen: gefasst.typen,
          name: 'Messung.csv',
          trennzeichen: ';',
          schutz: true,
        },
      );
      expect(ausgabe.ok).toBe(true);
      k.zustand.quelle = ziel;
      const { plan } = await plane(k, 'Ziel');
      expect(plan.spalten.some((s) => s.art === 'kennung')).toBe(false);
      expect(plan.zahlSchreibweise).toMatchObject(erwartet);
    });
  }
});
