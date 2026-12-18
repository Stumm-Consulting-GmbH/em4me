// 4T-002635 (Epic 3E-000268, Story 4S-001208, S3 bis S6, F3 A, F5 A, F6 A):
// Einlesen einer CSV-Datei in eine Tabelle, über die Kanäle mit einer Attrappe
// der beiden Dialoge, an einer echten Schreib-Schnittstelle mit echter
// Sperr-Verwaltung und echtem Dateisystem in temporären Ordnern.
//
// **Gemessen wird an den Dateien des Bereichs**, nicht an Antworten allein: Ein
// angenommener Datensatz steht in der Tabellen-Datei oder als Karteikarte, mit
// einem Beleg «angelegt»; ein abgewiesener steht nirgends; ein Abbruch und ein
// gescheiterter Auftrag hinterlassen den Bereich byte-gleich (Abbild aller
// Dateien), bis auf das, was der Fall selbst geändert hat.
//
// Die Helfer zum Aufbau der Schnittstelle sind aus `db-auftrag-prueflauf.test.js`
// kopiert und nicht importiert, damit die Prüfdatei für sich steht.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { registerDatabaseCsvImportIpc } from '../../src/main/ipc/database-csv-import.js';
import { dezimalzeichenFuerRegion } from '../../src/main/ipc/database-csv-export.js';
import { bildePlan, ordneZu, schreibeZelle } from '../../src/main/database/csv-import-plan.js';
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
import { MESSFALL_ZEITLIMIT } from '../zeitlimits.js';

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

const ZEITPUNKT = '2026-11-13T08:00:00Z';
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-026' };
const KONFIG = { leseKonfig: async () => undefined };

function lege(wurzel, relativ, text) {
  const pfad = path.join(wurzel, ...relativ.split('/'));
  fs.mkdirSync(path.dirname(pfad), { recursive: true });
  fs.writeFileSync(pfad, text, 'utf8');
  return pfad;
}

// Alle Ordner und Dateien unter einer Wurzel, Datei für Datei mit Inhalt; der
// Ordner der Quell-Dateien bleibt draußen.
function abbild(wurzel) {
  const eintraege = {};
  const gehe = (ordner) => {
    for (const e of fs.readdirSync(ordner, { withFileTypes: true })) {
      const voll = path.join(ordner, e.name);
      const rel = path.relative(wurzel, voll).split(path.sep).join('/');
      if (rel === 'quelle') continue;
      if (e.isDirectory()) {
        eintraege[`${rel}/`] = null;
        gehe(voll);
      } else eintraege[rel] = fs.readFileSync(voll).toString('base64');
    }
  };
  gehe(wurzel);
  return eintraege;
}

const KUNDEN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: Nummer',
  '      required: true',
  '    - name: Name',
  '      required: true',
  '    - name: Alter',
  '      type: number',
  '      check:',
  "        rule: 'value >= 0'",
  '        message: Das Alter ist nicht negativ.',
  '    - name: Notiz',
  '    - name: Werber',
  '      type: record',
  '      options:',
  '        table: Kunden',
  '  key: Nummer',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| K-1',
  '| Ada',
  '| 36',
  '| ',
  '| ',
  '```',
  '',
].join('\n');

const AUTOREN = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: name',
  '      required: true',
  '    - name: ort',
  '  key: name',
  '  lastId: 1',
  '---',
  '',
  'Autoren des Verlags, je Autor eine Karteikarte.',
  '',
].join('\n');

function bereich(tabelle = 'Kunden.md', text = KUNDEN) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-ein-'));
  tmpDirs.push(wurzel);
  const kopf = lege(wurzel, tabelle, text);
  return { wurzel, kopf };
}

function karteiBereich() {
  const b = bereich('Autoren/Autoren.md', AUTOREN);
  lege(
    b.wurzel,
    'Autoren/Ada.md',
    ['---', 'db-record: r-00001', 'name: Ada', '---', ''].join('\n'),
  );
  return b;
}

function rechte(anlegen) {
  const je = { create: anlegen, update: true, delete: true, define: false };
  return async () => ({
    status: 'ready',
    rolle: 'pruefer',
    rechte: { Kunden: je, Autoren: je, Buecher: je },
  });
}

function sichtMit(...kopfDateien) {
  return () => ({
    status: 'ready',
    sicht: { dbKindsPerFile: new Map(kopfDateien.map((pfad) => [pfad, ['table']])) },
  });
}

function schnittstelle({ sicht, anlegen = true, rechteFuer = null }) {
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG });
  const pruefNaht = erzeugePruefNaht({
    regeln: [berechtigungRegel, verweisRegel, schluesselRegel, pruefregelnRegel],
    tabellenSicht: sicht,
    rechteFuer: rechte(anlegen),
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
    // Dieselbe Erlaubnis-Menge wie die Prüf-Naht; mit ihr beantwortet die
    // Schnittstelle `pruefeAnlegen` vor dem Öffnen-Dialog.
    rechteFuer: rechteFuer || rechte(anlegen),
  });
}

// Die Kanäle an einer echten Schnittstelle, mit Attrappen der beiden Dialoge.
function aufbau({ wurzel, kopf }, optionen = {}) {
  const { anlegen = true, aktiv = true, puffer = new Set(), maxBytes = 5 * 1024 * 1024 } = optionen;
  const sicht = sichtMit(kopf);
  const echt = schnittstelle({ sicht, anlegen, rechteFuer: optionen.rechteFuer || null });
  const s = optionen.umhuellen ? optionen.umhuellen(echt) : echt;
  const kanaele = new Map();
  const aufrufe = { oeffnen: 0, speichern: 0 };
  const zustand = { quelle: null, ziel: path.join(wurzel, 'quelle', 'abgewiesen.csv') };
  registerDatabaseCsvImportIpc((kanal, fn) => kanaele.set(kanal, fn), {
    dialog: {
      showOpenDialog: async () => {
        aufrufe.oeffnen += 1;
        return zustand.quelle === null
          ? { canceled: true, filePaths: [] }
          : { canceled: false, filePaths: [zustand.quelle] };
      },
      showSaveDialog: async () => {
        aufrufe.speichern += 1;
        return { canceled: false, filePath: zustand.ziel };
      },
    },
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => sicht(),
      bufferTextFor: (p) => (puffer.has(p) ? 'ungespeichert' : null),
      hatUngespeichertenStand: (p) => puffer.has(p),
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => aktiv,
    // Der Text ist der Schlüssel in Klammern: So unterscheidet die Auflösung der
    // Lagen einen vorhandenen Text von einem fehlenden, und jeder Grund bleibt
    // an seinem Schlüssel erkennbar.
    tForWindow: (_fenster, key) => `[${key}]`,
    schreibSchnittstelle: s,
    MAX_EMBED_BYTES: maxBytes,
    // Das Dezimalzeichen der Region (4T-002636); ohne Angabe der Dezimalpunkt,
    // damit kein Fall an der Region des Prüf-Rechners hängt.
    leseDezimalzeichen: () => optionen.dezimal || '.',
  });
  const ruf = (kanal, params, fenster = 7) =>
    kanaele.get(kanal)({ sender: { id: fenster } }, params);
  const quelle = (zeilen) => {
    zustand.quelle = lege(wurzel, 'quelle/daten.csv', zeilen.join('\r\n') + '\r\n');
    return zustand.quelle;
  };
  return { ruf, quelle, aufrufe, zustand, kanaele };
}

// Öffnen und Plan mit dem erkannten Trennzeichen.
async function oeffneUndPlane(k, tabelle = 'Kunden') {
  const offen = await k.ruf('database:csvImportOpen', { tabelle });
  expect(offen.ok).toBe(true);
  const plan = await k.ruf('database:csvImportPlan', {
    vorgang: offen.vorgang,
    trennzeichen: offen.trennzeichen,
    angaben: {},
  });
  expect(plan.ok).toBe(true);
  return { offen, plan: plan.plan };
}

function anwenden(k, offen, plan) {
  return k.ruf('database:csvImportApply', {
    vorgang: offen.vorgang,
    trennzeichen: plan.trennzeichen,
    angaben: {},
    signatur: plan.signatur,
  });
}

const KOPF = 'Nummer;Name;Alter;Notiz;Werber';

// Die Zeilennummern der Fälle aller Gründe.
const faelle = (plan) => plan.gruende.flatMap((g) => g.faelle).sort((a, b) => a - b);

// --- Annehmen und Anlegen ------------------------------------------------------------------

describe('CSV einlesen: angenommene Zeilen werden Datensätze (4T-002635, AK3, AK4)', () => {
  it('Tabellen-Form: Vorschau ohne Schreiben, danach je Zeile ein Datensatz mit Beleg «angelegt»', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'K-2;Bea;40;;', 'K-3;Cem;7;Notiz;K-1']);
    const vorher = abbild(b.wurzel);
    const { offen, plan } = await oeffneUndPlane(k);
    expect(offen.datei).toBe('daten.csv');
    expect(offen.trennzeichen).toBe(';');
    expect(offen).not.toHaveProperty('quelle');
    expect(plan.angelegt).toBe(2);
    expect(plan.abgewiesen).toBe(0);
    expect(plan.einlesbar).toBe(true);
    expect(plan.umgeschrieben).toBe(0);
    expect(abbild(b.wurzel)).toEqual(vorher);

    const antwort = await anwenden(k, offen, plan);
    expect(antwort.ok).toBe(true);
    expect(antwort.bericht.angelegt).toBe(2);
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).toContain('| Bea');
    expect(text).toContain('| Cem');
    const belege = fs.readFileSync(b.kopf.replace(/\.md$/, '.mddl'), 'utf8');
    expect(belege.match(/kind="create"/g)).toHaveLength(2);
    // Ein zweites Anwenden desselben Vorgangs ist abgewiesen.
    expect((await anwenden(k, offen, plan)).code).toBe('csvVorgangUnbekannt');
  });

  it('Kartei-Form: je Zeile eine Karteikarte mit Beleg «angelegt»', async () => {
    const b = karteiBereich();
    const k = aufbau(b);
    k.quelle(['name;ort', 'Grace;New York', 'Alan;London']);
    const { offen, plan } = await oeffneUndPlane(k, 'Autoren');
    expect(plan.angelegt).toBe(2);
    const antwort = await anwenden(k, offen, plan);
    expect(antwort.ok).toBe(true);
    const ordner = path.dirname(b.kopf);
    expect(fs.readFileSync(path.join(ordner, 'Grace.md'), 'utf8')).toContain('ort: New York');
    expect(fs.existsSync(path.join(ordner, 'Alan.md'))).toBe(true);
    const beleg = fs.readFileSync(path.join(ordner, 'Grace.mddl'), 'utf8');
    expect(beleg).toContain('kind="create"');
  });
});

// --- Abweisung je Zeile ---------------------------------------------------------------------

describe('CSV einlesen: Abweisung je Zeile (4T-002635, AK5, AK8)', () => {
  it('jede Art der Abweisung, mit Zeilennummer und Grund; die abgewiesenen kommen nicht herein', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([
      KOPF,
      'K-2;Bea;40;;', // Zeile 2: angenommen
      'K-3;;5;;', // Zeile 3: leeres Pflichtfeld
      'K-4;Dora;alt;;', // Zeile 4: typwidriger Wert
      'K-5;Emil;-3;;', // Zeile 5: verletzte Prüfregel
      'K-1;Fritz;9;;', // Zeile 6: vergebener Schlüssel
      'K-7;Gina;9;;K-99', // Zeile 7: nicht auflösbarer Verweis
      'K-8;Hans;9', // Zeile 8: abweichende Zellen-Zahl
    ]);
    const { offen, plan } = await oeffneUndPlane(k);
    expect(plan.angelegt).toBe(1);
    expect(plan.abgewiesen).toBe(6);
    expect(faelle(plan)).toEqual([3, 4, 5, 6, 7, 8]);
    // Je Grund der vorhandene Text der Lage, in der Reihenfolge der Zeilen.
    expect(plan.gruende.map((g) => [g.faelle, g.anzahl, g.grund])).toEqual([
      [[3], 1, '[database.auftrag.auftragPflichtAngabeFehlt]'],
      [[4], 1, '[database.auftrag.auftragTypVerletzt]'],
      [[5], 1, '[database.auftrag.regelPruefregelVerletzt]'],
      [[6], 1, '[database.auftrag.regelSchluesselDoppeltImBestand]'],
      [[7], 1, '[database.auftrag.regelVerweisZielFehlt]'],
      [[8], 1, '[database.csvImport.reason.cellCount]'],
    ]);
    const antwort = await anwenden(k, offen, plan);
    expect(antwort.ok).toBe(true);
    expect(antwort.bericht.abgewiesen).toBe(6);
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).toContain('| Bea');
    for (const name of ['Dora', 'Emil', 'Fritz', 'Gina', 'Hans']) expect(text).not.toContain(name);
  });

  it('drei Zeilen mit demselben Schlüssel: die erste wird angelegt, die weiteren sind abgewiesen', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'K-2;Erste;1;;', 'K-2;Zweite;2;;', 'K-2;Dritte;3;;']);
    const { offen, plan } = await oeffneUndPlane(k);
    expect(plan.angelegt).toBe(1);
    expect(faelle(plan)).toEqual([3, 4]);
    expect((await anwenden(k, offen, plan)).ok).toBe(true);
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).toContain('| Erste');
    expect(text).not.toContain('Zweite');
  });

  it('eine Zeile, die auf eine abgewiesene neue Zeile verweist, wird in der nächsten Runde abgewiesen', async () => {
    const b = bereich();
    const k = aufbau(b);
    // Zeile 2 verletzt die Prüfregel; Zeile 3 verweist über den Schlüssel auf sie.
    k.quelle([KOPF, 'K-2;Bea;-1;;', 'K-3;Cem;5;;K-2', 'K-4;Dora;5;;K-1']);
    const { plan } = await oeffneUndPlane(k);
    expect(plan.angelegt).toBe(1);
    expect(faelle(plan)).toEqual([2, 3]);
  });

  it('ein Verweis auf eine angenommene neue Zeile derselben Datei wird angenommen', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'K-2;Bea;1;;', 'K-3;Cem;5;;K-2']);
    const { offen, plan } = await oeffneUndPlane(k);
    expect(plan.angelegt).toBe(2);
    expect((await anwenden(k, offen, plan)).ok).toBe(true);
  });
});

// --- Zuordnung, Format, Entschützen -----------------------------------------------------

describe('CSV einlesen: Zuordnung und Format-Fehler (4T-002635, AK3, AK8)', () => {
  it('Kopfzeile ohne Beachtung der Schreibung; db-record, Spalte ohne Feld und Feld ohne Spalte', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle(['db-record;NUMMER;name;Farbe', 'r-00009;K-2;Bea;rot']);
    const { offen, plan } = await oeffneUndPlane(k);
    expect(plan.spalten).toEqual([
      { name: 'db-record', art: 'kennung', feld: null },
      { name: 'NUMMER', art: 'feld', feld: 'Nummer' },
      { name: 'name', art: 'feld', feld: 'Name' },
      { name: 'Farbe', art: 'ohneFeld', feld: null },
    ]);
    expect(plan.felderOhneSpalte).toEqual(['Alter', 'Notiz', 'Werber']);
    expect(plan.angelegt).toBe(1);
    expect((await anwenden(k, offen, plan)).ok).toBe(true);
    // Die Kennung der Datei wird in diesem Teil nicht übernommen.
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).not.toContain('r-00009');
    expect(text).toContain('id="r-00002"');
  });

  it('Pflichtfeld ohne Spalte weist jede Zeile über die gewöhnliche Pflicht-Prüfung ab', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle(['Nummer;Alter', 'K-2;1', 'K-3;2']);
    const { plan } = await oeffneUndPlane(k);
    expect(plan.angelegt).toBe(0);
    expect(plan.abgewiesen).toBe(2);
    expect(plan.einlesbar).toBe(false);
  });

  for (const [fall, zeilen, erwartet] of [
    ['ohne Kopfzeile', ['K-2;Bea;1;;', 'K-3;Cem;2;;'], '[database.csvImport.format.noHeader]'],
    [
      'doppelte Namen, nur in der Schreibung verschieden',
      ['Nummer;Name;name', 'K-2;Bea;Bea'],
      '[database.csvImport.format.duplicateHeader]',
    ],
    [
      'Format-Fehler des Lesers',
      [KOPF, 'K-2;"Bea;1;;'],
      '[database.csvImport.format.unclosedQuote]',
    ],
  ]) {
    it(`${fall}: Format-Fehler, Einlesen nicht möglich`, async () => {
      const b = bereich();
      const k = aufbau(b);
      k.quelle(zeilen);
      const vorher = abbild(b.wurzel);
      const { offen, plan } = await oeffneUndPlane(k);
      expect(plan.einlesbar).toBe(false);
      expect(plan.formatFehler.map((f) => f.text)).toContain(erwartet);
      expect((await anwenden(k, offen, plan)).code).toBe('csvNichtEinlesbar');
      expect(abbild(b.wurzel)).toEqual(vorher);
    });
  }

  it('das Trennzeichen ist änderbar und bildet den Plan neu', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'K-2;Bea;1;;']);
    const { offen, plan } = await oeffneUndPlane(k);
    const komma = await k.ruf('database:csvImportPlan', {
      vorgang: offen.vorgang,
      trennzeichen: ',',
      angaben: {},
    });
    expect(komma.plan.trennzeichen).toBe(',');
    expect(komma.plan.signatur).not.toBe(plan.signatur);
    expect(komma.plan.einlesbar).toBe(false);
  });

  // 4T-002688: angepasst. Bis dahin blieben die übrigen Typen, wie sie stehen;
  // seither wird jede Zelle vor einem Auslöser entschützt, symmetrisch zum
  // Ausgeben, das Verweis-Typen und ungültige Werte der übrigen Typen schützt.
  it('Entschützen: jeder Typ verliert das Schutz-Zeichen vor einem Auslöser, sonst bleibt der Wert', () => {
    expect(schreibeZelle({ name: 'Notiz' }, "'=1+2", {}).wert).toBe('=1+2');
    expect(schreibeZelle({ name: 'Notiz', type: 'multiline' }, "'-x", {}).wert).toBe('-x');
    expect(schreibeZelle({ name: 'Alter', type: 'number' }, "'-5", {}).wert).toBe('-5');
    expect(schreibeZelle({ name: 'Notiz' }, 'normal', {}).wert).toBe('normal');
  });

  it('Kopfzeile: eine Zeile ohne Feld-Namen ist keine', () => {
    const felder = [{ name: 'Nummer' }, { name: 'Name' }];
    expect(ordneZu([' nummer ', 'X'], felder).hatKopfzeile).toBe(true);
    expect(ordneZu(['K-2', 'Bea'], felder).hatKopfzeile).toBe(false);
  });

  it('Schutz-Zeichen fällt, leere Zeilen am Dateiende zählen nicht als Zeile', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([KOPF, "K-2;Bea;1;'=SUMME(A1);", '', '']);
    const { offen, plan } = await oeffneUndPlane(k);
    expect(plan.angelegt).toBe(1);
    expect(plan.abgewiesen).toBe(0);
    expect((await anwenden(k, offen, plan)).ok).toBe(true);
    expect(fs.readFileSync(b.kopf, 'utf8')).toContain('| =SUMME(A1)');
  });
});

// --- Abbruch, gescheiterter Auftrag, geänderter Stand -----------------------------------------

describe('CSV einlesen: kein halbes Ergebnis (4T-002635, AK7, S15, S17)', () => {
  it('Abbrechen nach der Vorschau schreibt nichts', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'K-2;Bea;1;;', 'K-3;Cem;2;;']);
    const vorher = abbild(b.wurzel);
    const { offen } = await oeffneUndPlane(k);
    expect(await k.ruf('database:csvImportClose', { vorgang: offen.vorgang })).toEqual({
      ok: true,
    });
    expect(abbild(b.wurzel)).toEqual(vorher);
  });

  it('geänderter Stand zwischen Vorschau und Anwenden: nichts geschrieben, neuer Plan zurück', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'K-2;Bea;1;;', 'K-3;Cem;2;;']);
    const { offen, plan } = await oeffneUndPlane(k);
    // Ein anderer Weg legt K-2 an, bevor der Anwender bestätigt.
    fs.writeFileSync(
      b.kopf,
      KUNDEN.replace('| \n```', '| \n|- id="r-00002"\n| K-2\n| Fremd\n| 1\n| \n| \n```'),
      'utf8',
    );
    const vorher = abbild(b.wurzel);
    const antwort = await anwenden(k, offen, plan);
    expect(antwort.ok).toBe(false);
    expect(antwort.code).toBe('csvStandGeaendert');
    expect(antwort.plan.angelegt).toBe(1);
    expect(antwort.plan.signatur).not.toBe(plan.signatur);
    expect(abbild(b.wurzel)).toEqual(vorher);
    // Mit dem neuen Plan gelingt es.
    const zweiter = await anwenden(k, offen, antwort.plan);
    expect(zweiter.ok).toBe(true);
    expect(fs.readFileSync(b.kopf, 'utf8')).toContain('| Cem');
  });

  it('ein gescheiterter Auftrag hinterlässt kein halbes Ergebnis und trägt den neuen Plan', async () => {
    const b = bereich();
    let eingriff = null;
    // Zwischen Prüf-Lauf und Auftrag ändert ein anderer Weg den Bestand: Der
    // Auftrag scheitert unter der Sperre an der Schlüssel-Regel.
    const k = aufbau(b, {
      umhuellen: (echt) => ({
        ...echt,
        fuehreAuftragAus: async (wurzel, auftrag) => {
          eingriff();
          return echt.fuehreAuftragAus(wurzel, auftrag);
        },
      }),
    });
    eingriff = () =>
      fs.writeFileSync(
        b.kopf,
        KUNDEN.replace('| \n```', '| \n|- id="r-00002"\n| K-3\n| Fremd\n| 1\n| \n| \n```'),
        'utf8',
      );
    k.quelle([KOPF, 'K-2;Bea;1;;', 'K-3;Cem;2;;']);
    const { offen, plan } = await oeffneUndPlane(k);
    const antwort = await anwenden(k, offen, plan);
    expect(antwort.ok).toBe(false);
    expect(antwort.code).toBe('csvStandGeaendert');
    expect(antwort.plan.angelegt).toBe(1);
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).not.toContain('Bea');
    expect(text).not.toContain('Cem');
    expect(fs.existsSync(b.kopf.replace(/\.md$/, '.mddl'))).toBe(false);
  });
});

// --- Vorgangs-Kennung, Datei der abgewiesenen Zeilen -----------------------------------------

describe('CSV einlesen: Vorgang und Datei der abgewiesenen Zeilen (4T-002635, AK5, S3)', () => {
  it('unbekannte, fremde und freigegebene Vorgangs-Kennung bekommen die eigene Abweisung', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'K-2;Bea;1;;']);
    const { offen } = await oeffneUndPlane(k);
    const params = (vorgang) => ({ vorgang, trennzeichen: ';', angaben: {} });
    expect((await k.ruf('database:csvImportPlan', params('erfunden'))).code).toBe(
      'csvVorgangUnbekannt',
    );
    expect((await k.ruf('database:csvImportPlan', params(offen.vorgang), 8)).code).toBe(
      'csvVorgangUnbekannt',
    );
    expect((await k.ruf('database:csvImportClose', { vorgang: offen.vorgang }, 8)).code).toBe(
      'csvVorgangUnbekannt',
    );
    await k.ruf('database:csvImportClose', { vorgang: offen.vorgang });
    expect((await k.ruf('database:csvImportPlan', params(offen.vorgang))).code).toBe(
      'csvVorgangUnbekannt',
    );
    // Unbekannte Angaben werden abgewiesen, nicht übergangen; seit 4T-002637
    // ist `kennungenUebernehmen` bekannt und nimmt allein einen Wahrheitswert an.
    const zweiter = await k.ruf('database:csvImportOpen', { tabelle: 'Kunden' });
    const mitAngabe = await k.ruf('database:csvImportPlan', {
      ...params(zweiter.vorgang),
      angaben: { erfunden: true },
    });
    expect(mitAngabe).toEqual({ ok: false, code: 'unavailable' });
    const mitText = await k.ruf('database:csvImportPlan', {
      ...params(zweiter.vorgang),
      angaben: { kennungenUebernehmen: 'ja' },
    });
    expect(mitText).toEqual({ ok: false, code: 'unavailable' });
  });

  it('je Fenster höchstens drei Vorgänge; der älteste fällt heraus', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'K-2;Bea;1;;']);
    const kennungen = [];
    for (let i = 0; i < 4; i += 1)
      kennungen.push((await k.ruf('database:csvImportOpen', { tabelle: 'Kunden' })).vorgang);
    const plan = (vorgang) =>
      k.ruf('database:csvImportPlan', { vorgang, trennzeichen: ';', angaben: {} });
    expect((await plan(kennungen[0])).code).toBe('csvVorgangUnbekannt');
    expect((await plan(kennungen[3])).ok).toBe(true);
  });

  it('die gesicherte Datei trägt Kopfzeile, Wortlaut, Zeilennummer und Grund und lässt sich erneut einlesen', async () => {
    const b = bereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'K-2;Bea;1;;', "K-3;;2;'=X;", 'K-4;Dora;9']);
    const { offen, plan } = await oeffneUndPlane(k);
    expect((await anwenden(k, offen, plan)).ok).toBe(true);
    const gesichert = await k.ruf('database:csvImportSaveRejected', { vorgang: offen.vorgang });
    expect(gesichert).toEqual({ ok: true, datei: 'abgewiesen.csv', zeilen: 2 });
    const text = fs.readFileSync(k.zustand.ziel, 'utf8');
    const zeilen = parseCsv(text, { delimiter: ';' }).rows.map((r) => r.cells);
    expect(zeilen[0]).toEqual([
      ...KOPF.split(';'),
      '[database.csvImport.rejectedFile.lineColumn]',
      '[database.csvImport.rejectedFile.reasonColumn]',
    ]);
    expect(zeilen[1].slice(0, 6)).toEqual(['K-3', '', '2', "'=X", '', '3']);
    expect(zeilen[2].slice(0, 6)).toEqual(['K-4', 'Dora', '9', '', '', '4']);

    // Berichtigen und erneut einlesen: Die zwei Zusatz-Spalten sind ohne Feld.
    // Berichtigt wird allein Zeile 3 (Pflichtfeld Name). Zeile 4 braucht keine
    // Berichtigung: Die gesicherte Datei füllt sie mit leeren Zellen auf die
    // Breite der Kopfzeile auf, ihr Grund «Zellen-Zahl» entfällt damit beim
    // erneuten Einlesen (4T-002688, unwirksamer Ersetz-Schritt entfernt).
    const berichtigt = text.replace('K-3;;2', 'K-3;Cem;2');
    k.zustand.quelle = lege(b.wurzel, 'quelle/berichtigt.csv', berichtigt);
    const zweite = await oeffneUndPlane(k);
    expect(zweite.plan.spalten.slice(-2).map((s) => s.art)).toEqual(['ohneFeld', 'ohneFeld']);
    expect(zweite.plan.angelegt).toBe(2);
    expect((await anwenden(k, zweite.offen, zweite.plan)).ok).toBe(true);
    const tabelle = fs.readFileSync(b.kopf, 'utf8');
    expect(tabelle).toContain('| Cem');
    expect(tabelle).toContain('| =X');
    expect(tabelle).toContain('| Dora');
  });
});

// --- Bedingungen vor dem Öffnen-Dialog ------------------------------------------------------

describe('CSV einlesen: Bedingungen vor dem Öffnen-Dialog (4T-002635, AK6, S5, S6, S13)', () => {
  it('ohne Erlaubnis «anlegen» eine Meldung, kein Dialog', async () => {
    const b = bereich();
    const k = aufbau(b, { anlegen: false });
    k.quelle([KOPF, 'K-2;Bea;1;;']);
    expect(await k.ruf('database:csvImportOpen', { tabelle: 'Kunden' })).toEqual({
      ok: false,
      code: 'csvNichtErlaubt',
    });
    expect(k.aufrufe.oeffnen).toBe(0);
  });

  it('eine nicht bestimmbare Erlaubnis-Menge weist ab wie beim Eröffnen einer Neuanlage', async () => {
    const b = bereich();
    const k = aufbau(b, { rechteFuer: async () => ({ status: 'steckbriefFehlerhaft' }) });
    k.quelle([KOPF, 'K-2;Bea;1;;']);
    expect((await k.ruf('database:csvImportOpen', { tabelle: 'Kunden' })).code).toBe(
      'csvNichtErlaubt',
    );
    expect(k.aufrufe.oeffnen).toBe(0);
  });

  it('ungespeicherte Änderungen: nicht eingelesen, die Datei genannt, kein Dialog', async () => {
    const b = bereich();
    const k = aufbau(b, { puffer: new Set([b.kopf]) });
    k.quelle([KOPF, 'K-2;Bea;1;;']);
    expect(await k.ruf('database:csvImportOpen', { tabelle: 'Kunden' })).toEqual({
      ok: false,
      code: 'csvUngespeichert',
      dateien: ['Kunden.md'],
    });
    expect(k.aufrufe.oeffnen).toBe(0);
  });

  it('ein Feld namens db-record: Meldung, kein Einlesen', async () => {
    const b = bereich('Kunden.md', KUNDEN.replace('    - name: Notiz', '    - name: db-record'));
    const k = aufbau(b);
    expect((await k.ruf('database:csvImportOpen', { tabelle: 'Kunden' })).code).toBe(
      'csvKennungsSpalteBelegt',
    );
    expect(k.aufrufe.oeffnen).toBe(0);
  });

  it('Abbrechen im Öffnen-Dialog und eine zu große Datei', async () => {
    const b = bereich();
    const k = aufbau(b, { maxBytes: 10 });
    expect(await k.ruf('database:csvImportOpen', { tabelle: 'Kunden' })).toEqual({
      ok: false,
      canceled: true,
    });
    k.quelle([KOPF, 'K-2;Bea;1;;']);
    expect((await k.ruf('database:csvImportOpen', { tabelle: 'Kunden' })).code).toBe(
      'csvDateiZuGross',
    );
  });

  it('bei ausgeschalteter Erweiterung weist jeder Kanal mit dem Tor ab', async () => {
    const b = bereich();
    const k = aufbau(b, { aktiv: false });
    k.quelle([KOPF, 'K-2;Bea;1;;']);
    const params = {
      vorgang: 'x',
      trennzeichen: ';',
      angaben: {},
      signatur: 's',
      tabelle: 'Kunden',
    };
    for (const kanal of k.kanaele.keys())
      expect(await k.ruf(kanal, params)).toEqual({ ok: false, code: 'unavailable' });
    expect(k.aufrufe.oeffnen).toBe(0);
  });
});

// --- Plan ohne Kanal -------------------------------------------------------------------------

// --- Landesübliche Schreibweisen (4T-002636) ------------------------------------------------

// Die Tabelle «Buecher»: Schlüssel title, je weiteres Feld Name und Typ, ein Datensatz.
const BFELDER = 'pages:number acquired:date onLoan:boolean beginn:time note'.split(' ');
const BUECHER = [
  '---\ndb-table:\n  fields:\n    - name: title\n      required: true',
  ...BFELDER.map((f) => f.split(':')).map(
    ([n, t]) => `    - name: ${n}${t ? `\n      type: ${t}` : ''}`,
  ),
  '  key: title\n  lastId: 1\n---\n\n```perspective-records\n|- id="r-00001"',
  '| Alt\n| 3\n| 2026-01-01\n| \n| 08:00\n| \n```\n',
].join('\n');
const BKOPF = 'title;pages;acquired;onLoan;beginn;note';

async function buecherPlan(zeilen, optionen = {}, angaben = {}) {
  const b = bereich('Buecher.md', BUECHER);
  const k = aufbau(b, optionen);
  k.quelle(zeilen);
  const offen = await k.ruf('database:csvImportOpen', { tabelle: 'Buecher' });
  const plan = await k.ruf('database:csvImportPlan', {
    vorgang: offen.vorgang,
    trennzeichen: ';',
    angaben,
  });
  return { b, k, offen, antwort: plan, plan: plan.plan };
}

describe('CSV einlesen: landesübliche Schreibweisen (4T-002636, AK1 bis AK4)', () => {
  it('Dezimalkomma, deutsches Datum, Uhrzeit und Wahrheitswert werden in der Speicher-Schreibweise gespeichert', async () => {
    const { b, k, offen, plan } = await buecherPlan([BKOPF, 'Neu;1,5;05.03.2026;ja;9:30; Notiz ']);
    // Reihenfolge der Angaben: wert, vorschlag, herkunft, widerspruch; seit
    // 4T-002675 dazu wahlNoetig und mehrdeutig.
    expect(Object.values(plan.zahlSchreibweise)).toEqual([
      'komma',
      'komma',
      'datei',
      false,
      false,
      null,
    ]);
    expect(plan.umgeschrieben).toBe(4);
    const antwort = await k.ruf('database:csvImportApply', {
      vorgang: offen.vorgang,
      trennzeichen: ';',
      angaben: { zahlSchreibweise: 'komma' },
      signatur: plan.signatur,
    });
    expect(antwort.ok).toBe(true);
    expect(antwort.bericht.umgeschrieben).toBe(4);
    const text = fs.readFileSync(b.kopf, 'utf8');
    for (const wert of ['| 1.5\n', '| 2026-03-05\n', '| x\n', '| 09:30\n']) {
      expect(text).toContain(wert);
    }
    expect(text).not.toContain('05.03.2026');
    // Text behält seine Leerzeichen: «| » und danach « Notiz ».
    expect(text).toContain('|  Notiz \n');
  });

  // 4T-002675: angepasst. Bis dahin stand hier `1.234`, das seither mehrdeutig
  // ist und die Wahl verlangt; die Region gilt nur noch ohne mehrdeutige Zelle.
  // `1.234.567` ist mit Dezimalpunkt keine Zahl und deshalb nicht mehrdeutig.
  it('ohne Hinweis und ohne mehrdeutige Zelle gilt die Region, in beiden Richtungen', async () => {
    const zeilen = [BKOPF, 'Neu;1.234.567;;;;'];
    const komma = await buecherPlan(zeilen, { dezimal: ',' });
    expect(komma.plan.zahlSchreibweise).toMatchObject({ wert: 'komma', herkunft: 'region' });
    expect(komma.plan.umgeschrieben).toBe(1);
    const punkt = await buecherPlan(zeilen, { dezimal: '.' });
    expect(punkt.plan.zahlSchreibweise).toMatchObject({ wert: 'punkt', herkunft: 'region' });
    expect(punkt.plan.umgeschrieben).toBe(0);
  });

  // 4T-002675: angepasst. Widersprüchliche Hinweise ohne Kennungs-Spalte
  // verlangen seither die Wahl, statt still auf die Region zurückzufallen.
  it('widersprüchliche Zellen: Wahl nötig mit Hinweis; die Angabe schlägt die Erkennung', async () => {
    const zeilen = [BKOPF, 'A;1,5;;;;', 'B;2.5;;;;'];
    const { plan } = await buecherPlan(zeilen, { dezimal: ',' });
    expect(Object.values(plan.zahlSchreibweise)).toEqual([null, null, null, true, true, null]);
    const gewaehlt = await buecherPlan(zeilen, { dezimal: ',' }, { zahlSchreibweise: 'punkt' });
    expect(gewaehlt.plan.zahlSchreibweise).toMatchObject({ wert: 'punkt', vorschlag: null });
    // Mit Dezimalpunkt bleibt «1,5» stehen und wird an der Schnittstelle abgewiesen.
    expect(gewaehlt.plan.abgewiesen).toBe(1);
    expect(gewaehlt.plan.signatur).not.toBe(plan.signatur);
  });

  it('ein unbekannter Wert der Angabe wird abgewiesen; ohne Zahl-Spalte keine Angabe', async () => {
    const falsch = await buecherPlan([BKOPF, 'A;1;;;;'], {}, { zahlSchreibweise: 'leer' });
    expect(falsch.antwort).toEqual({ ok: false, code: 'unavailable' });
    const ohne = await buecherPlan(['title;acquired', 'A;1.2.2026']);
    expect(ohne.plan.zahlSchreibweise).toBeNull();
    expect(ohne.plan.umgeschrieben).toBe(1);
  });

  it('gezählt wird nur über angelegte Zeilen; 31.02.2026 wird umgeschrieben und danach abgewiesen', async () => {
    const quelle = [BKOPF, 'A;1,5;01.02.2026;;;', ';2,5;01.02.2026;nein;;', 'C;1;31.02.2026;;;'];
    const { k, offen, plan } = await buecherPlan(quelle);
    expect(plan.angelegt).toBe(1);
    expect(plan.abgewiesen).toBe(2);
    expect(plan.umgeschrieben).toBe(2);
    const datum = plan.gruende.find((g) => g.faelle.includes(4));
    expect(datum.grund).toBe('[database.auftrag.auftragTypVerletzt]');
    expect(datum.anzahl).toBe(1);
    // Die gesicherte Datei trägt den ursprünglichen Wortlaut der Quelle.
    expect((await anwenden(k, offen, plan)).ok).toBe(true);
    await k.ruf('database:csvImportSaveRejected', { vorgang: offen.vorgang });
    const zeilen = parseCsv(fs.readFileSync(k.zustand.ziel, 'utf8'), { delimiter: ';' }).rows;
    expect(zeilen[1].cells.slice(0, 4)).toEqual(['', '2,5', '01.02.2026', 'nein']);
    expect(zeilen[2].cells.slice(0, 3)).toEqual(['C', '1', '31.02.2026']);
  });

  // 4T-002675: angepasst. `1.234` ist mehrdeutig: Ohne Wahl ist nichts geprüft,
  // mit der Wahl «Dezimalkomma» entstehen die drei umgeschriebenen Werte.
  it('Abnahme-Zeile: in einer Region mit Dezimalkomma erst nach der Wahl drei umgeschriebene Werte', async () => {
    const quelle = ['title;pages;acquired;onLoan', 'Testbuch;1.234;05.03.2026;nein'];
    const { plan } = await buecherPlan(quelle, { dezimal: ',' });
    expect(plan.zahlSchreibweise).toMatchObject({ wert: null, herkunft: null, wahlNoetig: true });
    expect(plan.einlesbar).toBe(false);
    const gewaehlt = await buecherPlan(quelle, { dezimal: ',' }, { zahlSchreibweise: 'komma' });
    expect(gewaehlt.plan.abgewiesen).toBe(0);
    expect(gewaehlt.plan.umgeschrieben).toBe(3);
  });

  it('das Dezimalzeichen der Region: Komma, Punkt, unbekannte Kennung', () => {
    expect(dezimalzeichenFuerRegion('de-DE')).toBe(',');
    expect(dezimalzeichenFuerRegion('de-CH')).toBe('.');
    expect(dezimalzeichenFuerRegion('en-US')).toBe('.');
    expect(dezimalzeichenFuerRegion('!!')).toBeNull();
  });

  it('Naht (a): Text bleibt mit Leerzeichen, die übrigen Typen werden getrimmt und umgeschrieben', () => {
    const kontext = { zahlSchreibweise: 'komma' };
    const zelle = (type, roh) => Object.values(schreibeZelle({ name: 'f', type }, roh, kontext));
    expect(zelle(undefined, ' mit Rand ')).toEqual([' mit Rand ', false]);
    expect(schreibeZelle({ name: 'n', type: 'multiline' }, ' a ', kontext).wert).toBe(' a ');
    expect(zelle('number', ' 1,5 ')).toEqual(['1.5', true]);
    expect(zelle('number', ' 7 ')).toEqual(['7', false]);
    expect(schreibeZelle({ name: 'v', type: 'link' }, ' 1,5 ', kontext).wert).toBe(' 1,5 ');
  });
});

describe('CSV einlesen: Plan ohne Kanal (4T-002635)', () => {
  it('eine Lage ohne Position wird Meldung, nicht Abweisung je Zeile', async () => {
    const plan = await bildePlan({
      text: 'Nummer;Name\r\nK-2;Bea\r\n',
      trennzeichen: ';',
      bereichsWurzel: '/x',
      tabelle: 'Kunden.md',
      definition: {},
      felder: [{ name: 'Nummer' }, { name: 'Name' }],
      angaben: {},
      pruefe: async () => ({
        ok: false,
        code: 'auftragErweiterungAus',
        lagen: [{ code: 'auftragErweiterungAus' }],
      }),
      t: (key) => `[${key}]`,
    });
    expect(plan.meldungen).toEqual(['[database.auftrag.auftragErweiterungAus]']);
    expect(plan.abgewiesen).toEqual([]);
    expect(plan.einlesbar).toBe(false);
  });
});

// --- Mess-Fall zu O8 (nicht in der gewöhnlichen Suite) ----------------------------------------
//
// Eine Datei nahe der Größen-Grenze von 5 MB, zur Laufzeit erzeugt, mit einem
// Anteil abgewiesener Zeilen, damit mindestens zwei Runden laufen. Gefahren nur
// auf Verlangen, weil er die Zeitgrenzen der Suite gefährdete:
//   EM4ME_CSV_MESSFALL=1 npx vitest run test/unit/db-austausch-einlesen.test.js -t Mess-Fall
// Die Dauern stehen in der Ausgabe und im Kapitel «Lösung» von 4T-002635.
describe.runIf(process.env.EM4ME_CSV_MESSFALL === '1')('CSV einlesen: Mess-Fall (O8)', () => {
  it(
    'Mess-Fall: Plan und Anwenden einer Datei nahe 5 MB',
    { timeout: MESSFALL_ZEITLIMIT },
    async () => {
      const b = bereich();
      let auftrag = null;
      const k = aufbau(b, {
        umhuellen: (echt) => ({
          ...echt,
          fuehreAuftragAus: async (wurzel, a) => {
            auftrag = await echt.fuehreAuftragAus(wurzel, a);
            return auftrag;
          },
        }),
      });
      const zeilen = [KOPF];
      let groesse = 0;
      // Die Größe in MB lässt sich mit EM4ME_CSV_MESSFALL_MB vorgeben, Vorgabe 4,9.
      const ziel = Number(process.env.EM4ME_CSV_MESSFALL_MB || '4.9') * 1024 * 1024;
      for (let i = 2; groesse < ziel; i += 1) {
        // Jede hundertste Zeile verletzt die Prüfregel und wird abgewiesen.
        const alter = i % 100 === 0 ? -1 : i % 90;
        const zeile = `N-${i};Name Nummer ${i};${alter};Eine Notiz mit etwas Text für Zeile ${i};`;
        groesse += Buffer.byteLength(zeile) + 2;
        zeilen.push(zeile);
      }
      k.quelle(zeilen);
      const start = Date.now();
      const { offen, plan } = await oeffneUndPlane(k);
      const planDauer = Date.now() - start;
      const anwendenStart = Date.now();
      const antwort = await anwenden(k, offen, plan);
      const anwendenDauer = Date.now() - anwendenStart;
      console.warn(
        `Mess-Fall: ${zeilen.length - 1} Zeilen, ${(groesse / 1024 / 1024).toFixed(2)} MB, ` +
          `angelegt ${plan.angelegt}, abgewiesen ${plan.abgewiesen}, ` +
          `Öffnen und Plan ${planDauer} ms, Anwenden ${anwendenDauer} ms`,
      );
      if (auftrag && auftrag.ok !== true)
        console.warn(
          `Auftrag: ${JSON.stringify({ code: auftrag.code, lagen: (auftrag.lagen || []).slice(0, 3) })}`,
        );
      expect(antwort.ok).toBe(true);
    },
  );
});
