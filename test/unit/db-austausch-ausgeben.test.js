// 4T-002634 (Epic 3E-000268, Story 4S-001207): Der Kanal des Ausgebens einer
// Tabelle als CSV-Datei, mit einer Attrappe der beiden Dialoge des
// Haupt-Prozesses und echten Dateien in einem Temp-Ordner.
//
// **Gemessen wird an der geschriebenen Datei**, nicht an einem Zwischenstand:
// Die Datei wird mit dem Leser des CSV-Bausteins zurückgelesen, und die Zeilen
// müssen den erwarteten gleichen. Dazu je Fall eine Probe am rohen Inhalt
// (Kennzeichen am Dateianfang, CRLF), weil der Leser beides verzeiht.
//
// Abgedeckt: Tabellen-Form, Kartei-Form, geteilte Tabelle, leere Tabelle,
// Schutz ein und aus, Abbrechen im Speichern-Dialog, Feld `db-record`,
// ungespeicherte Änderung (mit Abbruch und Fortsetzen), Trennzeichen, Vorgabe
// nach der Region und das Tor der Erweiterung.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { registerDatabaseCsvImportIpc } from '../../src/main/ipc/database-csv-import.js';
import { ordneZu, schreibeZelle } from '../../src/main/database/csv-import-plan.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import { berechtigungRegel } from '../../src/main/database/record-regel-berechtigung.js';
import { verweisRegel } from '../../src/main/database/record-regel-verweis.js';
import { schluesselRegel } from '../../src/main/database/record-regel-schluessel.js';
import { pruefregelnRegel } from '../../src/main/database/record-regel-pruefregeln.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';

const require_ = createRequire(import.meta.url);
const { registerDatabaseCsvExportIpc, trennzeichenFuerRegion, CSV_AUSGABE_CODES } = require_(
  '../../src/main/ipc/database-csv-export.js',
);
const { parseCsv } = require_('../../src/shared/csv/csv-reader.js');
const { unprotectCell } = require_('../../src/shared/csv/csv-formula-guard.js');
const { buildPartBasename, formatPartValue } = require_('../../src/shared/document-parts.js');
// Der Katalog-Lader des Haupt-Prozesses: Über ihn bildet die Verdrahtung
// `tForWindow` aus der Sprache des Fensters (src/main/menu/menu-apply.js).
const { tForLocale } = require_('../../src/main/menu/menu-dict.js');

let tmpDirs = [];

afterEach(() => {
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows hält die Datei manchmal noch */
    }
  }
  tmpDirs = [];
});

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-aus-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

function schreibe(wurzel, name, zeilen) {
  const pfad = path.join(wurzel, name);
  fs.writeFileSync(pfad, zeilen.join('\n'), 'utf8');
  return pfad;
}

// --- Fixtures ---------------------------------------------------------------

const BIBLIOTHEK_FELDER = [
  '    - name: Titel',
  '    - name: Preis',
  '      type: number',
  '    - name: Notiz',
  '      type: multiline',
  '    - name: Gelesen',
  '      type: boolean',
  '    - name: Quelle',
  '      type: link',
  '    - name: Erschienen',
  '      type: date',
];

function bibliothek(datensaetze, kopfZusatz = []) {
  return [
    '---',
    ...kopfZusatz,
    'db-table:',
    '  lastId: 3',
    '  fields:',
    ...BIBLIOTHEK_FELDER,
    '---',
    '',
    '```perspective-records',
    ...datensaetze,
    '```',
    '',
  ];
}

const ERSTER = [
  '|- id="r-00001"',
  '| =SUMME(A1:A2)',
  '| -5',
  '| Erste Zeile',
  'zweite Zeile; mit "Zitat"',
  '| x',
  '| [[Buch]]',
  '| 2026-01-02',
];
const ZWEITER = ['|- id="r-00002"', '| Größe', '| 12.5', '| ', '| ', '| ', '| '];
const DRITTER = ['|- id="r-00003"', '| @Name', '| 0', '| -Strich', '| X', '| ', '| '];

const KOPF = ['db-record', 'Titel', 'Preis', 'Notiz', 'Gelesen', 'Quelle', 'Erschienen'];

// --- Aufbau des Kanals mit Dialog-Attrappe ----------------------------------

function aufbau({
  wurzel,
  tabellen,
  aktiv = true,
  ziel = path.join(wurzel, 'aus.csv'),
  abbrechen = false,
  puffer = new Set(),
  // 4T-003066: unverändert geöffnete Dateien; die Schicht führt ihren Text.
  geoeffnet = new Set(),
  antwortUngespeichert = 0,
  locale = 'de-DE',
  listentrennzeichen = null,
  // Die Übersetzung für die Meldungen des Kanals; ohne Angabe der Schlüssel selbst.
  tForWindow = (_fenster, key) => key,
}) {
  const kanaele = new Map();
  const aufrufe = { speichern: [], nachfrage: [] };
  const dialog = {
    showSaveDialog: async (_fenster, optionen) => {
      aufrufe.speichern.push(optionen);
      return abbrechen ? { canceled: true } : { canceled: false, filePath: ziel };
    },
    showMessageBox: async (_fenster, optionen) => {
      aufrufe.nachfrage.push(optionen);
      return { response: antwortUngespeichert };
    },
  };
  registerDatabaseCsvExportIpc((kanal, fn) => kanaele.set(kanal, fn), {
    app: { getSystemLocale: () => locale },
    dialog,
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => ({
        status: 'ready',
        sicht: { dbKindsPerFile: new Map(tabellen.map((p) => [p, ['table']])) },
      }),
      bufferTextFor: (p) => (puffer.has(p) || geoeffnet.has(p) ? 'Stand' : null),
      hatUngespeichertenStand: (p) => puffer.has(p),
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => aktiv,
    tForWindow,
    // S16: die Auskunft des Betriebssystems eingeschoben, damit der Fall auf
    // jedem Rechner denselben Weg misst.
    leseListentrennzeichen: () => listentrennzeichen,
  });
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
  return { ruf, aufrufe, ziel };
}

function liesCsv(pfad, delimiter) {
  const roh = fs.readFileSync(pfad);
  const text = roh.toString('utf8');
  return { roh, text, zeilen: parseCsv(text, { delimiter }).rows.map((r) => r.cells) };
}

const AUSGEBEN = { trennzeichen: ';', schutz: true };

// --- Inhalt -------------------------------------------------------------------

describe('Tabelle als CSV ausgeben: Inhalt der Tabellen-Form (4T-002634, AK1, AK5)', () => {
  // 4T-002854 (Review): Den Schutz der Verweis-Typen hält der Block zu
  // 4T-002688 weiter unten fest; hier steht der Verweis wie gespeichert.
  it('Kopfzeile mit db-record vorn, Werte in Speicher-Schreibweise, Schutz für Text, gültige Zahl ungeschützt, Verweis wie gespeichert', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', bibliothek([...ERSTER, ...ZWEITER, ...DRITTER]));
    const { ruf, aufrufe, ziel } = aufbau({ wurzel, tabellen: [tabelle] });

    const antwort = await ruf('database:exportCsv', { tabelle: 'Library', ...AUSGEBEN });
    expect(antwort).toEqual({ ok: true, datensaetze: 3, datei: 'aus.csv' });
    // Vorschlag im Speichern-Dialog: <Tabellen-Name>.csv neben der Tabelle.
    expect(aufrufe.speichern[0].defaultPath).toBe(path.join(wurzel, 'Library.csv'));

    const { roh, text, zeilen } = liesCsv(ziel, ';');
    // UTF-8 mit Kennzeichen, Zeilenende CRLF.
    expect([...roh.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(text.split('\r\n')[0]).toBe(`\uFEFF${KOPF.join(';')}`);
    expect(zeilen).toEqual([
      KOPF,
      // Text mit Formel-Zeichen geschützt, die negative Zahl nicht; mehrzeiliger
      // Text mit echtem Zeilenumbruch; Wahrheitswert x; Verweis wie gespeichert.
      [
        'r-00001',
        "'=SUMME(A1:A2)",
        '-5',
        'Erste Zeile\nzweite Zeile; mit "Zitat"',
        'x',
        '[[Buch]]',
        '2026-01-02',
      ],
      ['r-00002', 'Größe', '12.5', '', '', '', ''],
      ['r-00003', "'@Name", '0', "'-Strich", 'X', '', ''],
    ]);
  });

  it('ohne Haken entfällt das Schutz-Zeichen', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', bibliothek([...ERSTER, ...DRITTER]));
    const { ruf, ziel } = aufbau({ wurzel, tabellen: [tabelle] });
    const antwort = await ruf('database:exportCsv', {
      tabelle: 'Library',
      trennzeichen: ',',
      schutz: false,
    });
    expect(antwort.ok).toBe(true);
    const { zeilen } = liesCsv(ziel, ',');
    expect(zeilen[1][1]).toBe('=SUMME(A1:A2)');
    expect(zeilen[2][1]).toBe('@Name');
    expect(zeilen[2][3]).toBe('-Strich');
  });

  it('schreibt mit dem gewählten Trennzeichen, auch dem Tabulator', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', bibliothek(ZWEITER));
    const { ruf, ziel } = aufbau({ wurzel, tabellen: [tabelle] });
    await ruf('database:exportCsv', { tabelle, trennzeichen: '\t', schutz: true });
    const { text } = liesCsv(ziel, '\t');
    expect(text).toBe(`\uFEFF${KOPF.join('\t')}\r\nr-00002\tGröße\t12.5\t\t\t\t\r\n`);
  });
});

// 4T-002688 (Sicherheits-Review, Befunde 1 und 2): Der Schutz deckt jede fremd
// beeinflussbare Zelle, Kopfzeile, Verweis-Typen und ungültige Rohwerte der
// Typen mit eigener Auslegung; eine gültige negative Zahl bleibt.
const ALLE_TYPEN = [
  '---',
  'db-table:',
  '  lastId: 2',
  '  fields:',
  '    - name: "=Summe"',
  '    - name: Wert',
  '      type: number',
  '    - name: Tag',
  '      type: date',
  '    - name: Zeit',
  '      type: time',
  '    - name: Ja',
  '      type: boolean',
  '    - name: Quelle',
  '      type: link',
  '    - name: Partner',
  '      type: record',
  '      options:',
  '        table: Alle',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| @A',
  '| -5',
  '| -1',
  '| +1',
  '| =WAHR',
  '| -[[Buch]]',
  '| @r-00002',
  '|- id="r-00002"',
  '| ',
  '| =1+1',
  '| 2026-01-02',
  '| 09:30',
  '| x',
  '| [[Buch]]',
  '| r-00001',
  '```',
  '',
];

const ALLE_UNGESCHUETZT = [
  ['db-record', '=Summe', 'Wert', 'Tag', 'Zeit', 'Ja', 'Quelle', 'Partner'],
  ['r-00001', '@A', '-5', '-1', '+1', '=WAHR', '-[[Buch]]', '@r-00002'],
  ['r-00002', '', '=1+1', '2026-01-02', '09:30', 'x', '[[Buch]]', 'r-00001'],
];

describe('Tabelle als CSV ausgeben: Schutz jeder fremd beeinflussbaren Zelle (4T-002688, AK1)', () => {
  it('Kopfzelle, Verweis-Typen und ungültige Werte mit Auslöser geschützt, gültige Werte nicht', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Alle.md', ALLE_TYPEN);
    const { ruf, ziel } = aufbau({ wurzel, tabellen: [tabelle] });
    expect(await ruf('database:exportCsv', { tabelle: 'Alle', ...AUSGEBEN })).toEqual({
      ok: true,
      datensaetze: 2,
      datei: 'aus.csv',
    });
    const { zeilen } = liesCsv(ziel, ';');
    expect(zeilen).toEqual([
      ['db-record', "'=Summe", 'Wert', 'Tag', 'Zeit', 'Ja', 'Quelle', 'Partner'],
      ['r-00001', "'@A", '-5', "'-1", "'+1", "'=WAHR", "'-[[Buch]]", "'@r-00002"],
      ['r-00002', '', "'=1+1", '2026-01-02', '09:30', 'x', '[[Buch]]', 'r-00001'],
    ]);
    // Entschützen gibt jede Zelle zurück, wie sie gespeichert ist.
    expect(zeilen.map((z) => z.map(unprotectCell))).toEqual(ALLE_UNGESCHUETZT);
  });

  it('ohne Haken Byte für Byte der gespeicherte Wortlaut', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Alle.md', ALLE_TYPEN);
    const { ruf, ziel } = aufbau({ wurzel, tabellen: [tabelle] });
    await ruf('database:exportCsv', { tabelle: 'Alle', trennzeichen: ';', schutz: false });
    const erwartet = ALLE_UNGESCHUETZT.map((z) => `${z.join(';')}\r\n`).join('');
    expect(fs.readFileSync(ziel, 'utf8')).toBe(`\uFEFF${erwartet}`);
  });
});

// --- Hin und zurück mit Schutz (4T-002688) ------------------------------------
//
// Sicherheits-Review, Befunde 1 und 2: Eine Tabelle mit einem Feld-Namen, der
// mit `=` beginnt, mit Verweis-Werten und einem ungültigen Rohwert in der
// Zahl-Spalte wird mit Schutz ausgegeben und über den Kanal des Einlesens an
// einer echten Schreib-Schnittstelle in eine Tabelle derselben Definition
// wieder eingelesen. Der Aufbau der Schnittstelle folgt
// `db-austausch-einlesen.test.js`, verkürzt auf diesen Fall.

const RUND_KOPF = (lastId) => [
  '---',
  'db-table:',
  '  fields:',
  '    - name: Nummer',
  '      required: true',
  '    - name: "=Titel"',
  '    - name: Preis',
  '      type: number',
  '    - name: Partner',
  '      type: record',
  '      options:',
  '        table: Ziel',
  '    - name: Quelle',
  '      type: link',
  '  key: Nummer',
  `  lastId: ${lastId}`,
  '---',
  '',
  '```perspective-records',
];
const RUND_QUELLE = [
  ...RUND_KOPF(3),
  ...['|- id="r-00001"', '| -1', '| @Ada', '| -5', '| ', '| +Ziel'],
  ...['|- id="r-00002"', '| -2', '| =SUMME(A1)', '| 12.5', '| -1', '| [[Buch]]'],
  ...['|- id="r-00003"', '| K-3', '| Cem', '| =1', '| ', '| '],
  '```',
  '',
];
const RUND_ZIEL = [
  ...RUND_KOPF(1),
  ...['|- id="r-00001"', '| X-0', '| Alt', '| 1', '| ', '| '],
  '```',
  '',
];

const KONFIG = { leseKonfig: async () => undefined };
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-026' };

// Die Kanäle des Einlesens an einer echten Schreib-Schnittstelle für die
// Tabelle «Ziel», mit Attrappen der beiden Dialoge.
function einleseKanaele(wurzel, kopf) {
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG });
  const sicht = () => ({
    status: 'ready',
    sicht: { dbKindsPerFile: new Map([[kopf, ['table']]]) },
  });
  const je = { create: true, update: true, delete: true, define: false };
  const rechteFuer = async () => ({ status: 'ready', rolle: 'pruefer', rechte: { Ziel: je } });
  const regeln = [berechtigungRegel, verweisRegel, schluesselRegel, pruefregelnRegel];
  const schnittstelle = erzeugeSchreibSchnittstelle({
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
    jetzt: () => '2026-11-14T08:00:00Z',
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
    pruefNaht: erzeugePruefNaht({ regeln, tabellenSicht: sicht, rechteFuer, fsp: fs.promises }),
    rechteFuer,
  });
  const kanaele = new Map();
  const zustand = { quelle: null, ziel: null };
  registerDatabaseCsvImportIpc((kanal, fn) => kanaele.set(kanal, fn), {
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: [zustand.quelle] }),
      showSaveDialog: async () => ({ canceled: false, filePath: zustand.ziel }),
    },
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: sicht,
      hatUngespeichertenStand: () => false,
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => true,
    tForWindow: (_fenster, key) => `[${key}]`,
    schreibSchnittstelle: schnittstelle,
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
    leseDezimalzeichen: () => '.',
  });
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
  return { ruf, zustand, sperrVerwaltung };
}

describe('Tabelle als CSV ausgeben: hin und zurück mit Schutz (4T-002688, AK1, AK2)', () => {
  it('Entschützen beim Einlesen: jeder Typ vor einem Auslöser, ein Hochkomma sonst bleibt', () => {
    expect(schreibeZelle({ name: 'Alter', type: 'number' }, "'=1", {}).wert).toBe('=1');
    expect(schreibeZelle({ name: 'Q', type: 'link' }, "'-[[Buch]]", {}).wert).toBe('-[[Buch]]');
    expect(schreibeZelle({ name: 'W', type: 'record' }, "'@K-1", {}).wert).toBe('@K-1');
    expect(schreibeZelle({ name: 'W', type: 'record' }, "'K-1", {}).wert).toBe("'K-1");
  });

  it('Kopfzeile: eine geschützte Kopfzelle findet ihr Feld', () => {
    const felder = [{ name: '=Summe' }, { name: "'Zitat" }];
    const { spalten, felderOhneSpalte } = ordneZu(["'=Summe", "'Zitat"], felder);
    expect(spalten.map((s) => [s.name, s.art])).toEqual([
      ['=Summe', 'feld'],
      ["'Zitat", 'feld'],
    ]);
    expect(felderOhneSpalte).toEqual([]);
  });

  it('Zuordnung über die entschützte Kopfzeile, Werte Zeichen für Zeichen, ungültige Zahl abgewiesen', async () => {
    const wurzel = bereich();
    const alt = schreibe(wurzel, 'Alt.md', RUND_QUELLE);
    const ziel = schreibe(wurzel, 'Ziel.md', RUND_ZIEL);
    const datei = path.join(wurzel, 'aus-alt.csv');
    const aus = aufbau({ wurzel, tabellen: [alt, ziel], ziel: datei });
    expect((await aus.ruf('database:exportCsv', { tabelle: 'Alt', ...AUSGEBEN })).ok).toBe(true);
    const ausgegeben = liesCsv(datei, ';').zeilen;
    expect(ausgegeben[0]).toEqual(['db-record', 'Nummer', "'=Titel", 'Preis', 'Partner', 'Quelle']);
    expect(ausgegeben[3]).toEqual(['r-00003', 'K-3', 'Cem', "'=1", '', '']);

    const ein = einleseKanaele(wurzel, ziel);
    try {
      ein.zustand.quelle = datei;
      ein.zustand.ziel = path.join(wurzel, 'abgewiesen.csv');
      const offen = await ein.ruf('database:csvImportOpen', { tabelle: 'Ziel' });
      const p = { vorgang: offen.vorgang, trennzeichen: ';', angaben: {} };
      const { plan } = await ein.ruf('database:csvImportPlan', p);
      expect(plan.spalten.map((s) => s.feld)).toEqual([
        null,
        'Nummer',
        '=Titel',
        'Preis',
        'Partner',
        'Quelle',
      ]);
      expect(plan.felderOhneSpalte).toEqual([]);
      expect(plan.angelegt).toBe(2);
      expect(plan.gruende.map((g) => [g.faelle, g.grund])).toEqual([
        [[4], '[database.auftrag.auftragTypVerletzt]'],
      ]);
      const antwort = await ein.ruf('database:csvImportApply', { ...p, signatur: plan.signatur });
      expect(antwort.ok).toBe(true);

      // Zurückgelesen ohne Schutz: Text- und Verweis-Werte gleichen denen der
      // Quelle Zeichen für Zeichen. Der Datensatz-Verweis «-1» nennt den
      // Schlüssel und wird wie jeder Schlüssel-Verweis beim Einlesen zur
      // Kennung des neuen Datensatzes «-1» (r-00002); ohne Entschützen fände
      // «'-1» kein Ziel, und die Zeile wäre abgewiesen.
      const zurueckDatei = path.join(wurzel, 'zurueck.csv');
      const zurueck = aufbau({ wurzel, tabellen: [ziel], ziel: zurueckDatei });
      const ohne = { tabelle: 'Ziel', trennzeichen: ';', schutz: false };
      expect((await zurueck.ruf('database:exportCsv', ohne)).ok).toBe(true);
      expect(liesCsv(zurueckDatei, ';').zeilen.slice(2)).toEqual([
        ['r-00002', '-1', '@Ada', '-5', '', '+Ziel'],
        ['r-00003', '-2', '=SUMME(A1)', '12.5', 'r-00002', '[[Buch]]'],
      ]);

      // Die Datei der abgewiesenen Zeilen trägt den Wortlaut der Quelle.
      await ein.ruf('database:csvImportSaveRejected', { vorgang: offen.vorgang });
      const abgewiesen = liesCsv(ein.zustand.ziel, ';').zeilen;
      expect(abgewiesen[0].slice(0, 6)).toEqual(ausgegeben[0]);
      expect(abgewiesen[1].slice(0, 7)).toEqual([...ausgegeben[3], '4']);
    } finally {
      await ein.sperrVerwaltung.gibAllesFrei();
    }
  });
});

// --- Speicher-Schreibweise in jeder Sprache (Story 4S-001206, AK2) ---------------
//
// Die Sprache der Anwendung erreicht den Kanal des Ausgebens allein über
// `tForWindow`, die Übersetzung seiner Meldungen; die Verdrahtung bildet sie mit
// `tForLocale` aus der Sprache des Fensters. Der Fall setzt je Sprache genau diese
// Übersetzung ein und misst an der geschriebenen Datei.
const SPRACHEN = ['de', 'en', 'fr', 'es', 'it'];

const SPRACH_TABELLE = [
  '---',
  'db-table:',
  '  lastId: 2',
  '  fields:',
  '    - name: Menge',
  '      type: number',
  '    - name: Tag',
  '      type: date',
  '    - name: Zeit',
  '      type: time',
  '    - name: Erledigt',
  '      type: boolean',
  '    - name: Vorgänger',
  '      type: record',
  '      options:',
  '        table: Aufgaben',
  '---',
  '',
  '```perspective-records',
  ...['|- id="r-00001"', '| 1234.5', '| 2026-03-04', '| 09:30', '| x', '| '],
  ...['|- id="r-00002"', '| -0.25', '| 2026-12-31', '| 23:59', '| ', '| r-00001'],
  '```',
  '',
];

describe('Tabelle als CSV ausgeben: Speicher-Schreibweise in jeder Sprache (4S-001206, AK2)', () => {
  it('Zahl, Datum, Uhrzeit, Wahrheitswert und Verweis: in allen fünf Sprachen Byte für Byte dieselbe Datei', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Aufgaben.md', SPRACH_TABELLE);
    const inhalte = [];
    const titel = [];
    for (const sprache of SPRACHEN) {
      const { ruf, aufrufe, ziel } = aufbau({
        wurzel,
        tabellen: [tabelle],
        ziel: path.join(wurzel, `aus-${sprache}.csv`),
        tForWindow: (_fenster, key) => tForLocale(sprache, key),
      });
      const antwort = await ruf('database:exportCsv', { tabelle: 'Aufgaben', ...AUSGEBEN });
      expect(antwort).toEqual({ ok: true, datensaetze: 2, datei: `aus-${sprache}.csv` });
      inhalte.push(fs.readFileSync(ziel));
      titel.push(aufrufe.speichern[0].title);
    }
    // Die Sprache ist wirksam angekommen: Der Speichern-Dialog trägt fünf
    // verschiedene Titel, keiner ist der rohe Schlüssel.
    expect(new Set(titel).size).toBe(SPRACHEN.length);
    expect(titel).not.toContain('database.csvExport.title');
    // Die Datei ist in jeder Sprache dieselbe, in der Speicher-Schreibweise.
    const erwartet = Buffer.from(
      `\uFEFFdb-record;Menge;Tag;Zeit;Erledigt;Vorgänger\r\n` +
        'r-00001;1234.5;2026-03-04;09:30;x;\r\n' +
        'r-00002;-0.25;2026-12-31;23:59;;r-00001\r\n',
      'utf8',
    );
    for (const inhalt of inhalte) expect(inhalt.equals(erwartet)).toBe(true);
  });
});

describe('Tabelle als CSV ausgeben: Kartei-Form (4T-002634, AK1)', () => {
  it('je Karteikarte eine Zeile, in der Reihenfolge der Dateien, Verweis als Wiki-Link', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Authors.md', [
      '---',
      'db-table:',
      '  storage: cards',
      '  fields:',
      '    - name: Name',
      '    - name: Werke',
      '      type: number',
      '    - name: Mentor',
      '      type: link',
      '---',
      '',
    ]);
    const karte = (name, angaben) =>
      schreibe(wurzel, name, ['---', ...angaben, '---', '', '# Karte', '']);
    karte('Ada.md', ['db-record: r-00001', 'Name: =Ada', 'Werke: 3', 'Mentor: "[[Mary]]"']);
    karte('Grace.md', ['db-record: r-00002', 'Name: Grace', 'Werke: -1']);
    const { ruf, ziel } = aufbau({ wurzel, tabellen: [tabelle] });

    const antwort = await ruf('database:exportCsv', { tabelle: 'Authors', ...AUSGEBEN });
    expect(antwort).toEqual({ ok: true, datensaetze: 2, datei: 'aus.csv' });
    expect(liesCsv(ziel, ';').zeilen).toEqual([
      ['db-record', 'Name', 'Werke', 'Mentor'],
      ['r-00001', "'=Ada", '3', '[[Mary]]'],
      ['r-00002', 'Grace', '-1', ''],
    ]);
  });
});

// Nachtrag: mehrzeiliger Text in beiden Ablage-Formen, am rohen Inhalt und über
// den Leser gemessen. Der Wert trägt zwei Zeilenumbrüche, das Trennzeichen und
// ein Anführungszeichen; erwartet sind echte Umbrüche, kein Rückstrich.
const MEHRZEILIG = 'Zeile eins; mit "Zitat"\nZeile zwei\nZeile drei';

function pruefeMehrzeilig(ziel, zelle) {
  const { text, zeilen } = liesCsv(ziel, ';');
  expect(text).toContain(`"${zelle.replace(/"/g, '""')}"`);
  expect(text).toContain('Zeile eins; mit ""Zitat""\nZeile zwei\nZeile drei');
  expect(text).not.toContain('\\n');
  expect(text).not.toContain('\\');
  return zeilen;
}

describe('Tabelle als CSV ausgeben: mehrzeiliger Text (4T-002634, Story Inhalt)', () => {
  const tabellenForm = (wert) =>
    bibliothek([
      '|- id="r-00001"',
      '| Titel',
      '| 1',
      ...wert.split('\n').map((z, i) => (i === 0 ? `| ${z}` : z)),
      '| ',
      '| ',
      '| ',
    ]);

  it('Tabellen-Form: Wert in Anführungszeichen mit echten Zeilenumbrüchen, Leser gibt ihn zurück', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', tabellenForm(MEHRZEILIG));
    const { ruf, ziel } = aufbau({ wurzel, tabellen: [tabelle] });
    expect((await ruf('database:exportCsv', { tabelle: 'Library', ...AUSGEBEN })).ok).toBe(true);
    const zeilen = pruefeMehrzeilig(ziel, MEHRZEILIG);
    expect(zeilen[1][3]).toBe(MEHRZEILIG);
  });

  it('Kartei-Form: Wert aus dem Dateikopf mit echten Zeilenumbrüchen, Leser gibt ihn zurück', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Authors.md', [
      '---',
      'db-table:',
      '  storage: cards',
      '  fields:',
      '    - name: Name',
      '    - name: Notiz',
      '      type: multiline',
      '---',
      '',
    ]);
    schreibe(wurzel, 'Ada.md', [
      '---',
      'db-record: r-00001',
      'Name: Ada',
      'Notiz: |-',
      ...MEHRZEILIG.split('\n').map((z) => `  ${z}`),
      '---',
      '',
      '# Ada',
      '',
    ]);
    const { ruf, ziel } = aufbau({ wurzel, tabellen: [tabelle] });
    expect((await ruf('database:exportCsv', { tabelle: 'Authors', ...AUSGEBEN })).ok).toBe(true);
    const zeilen = pruefeMehrzeilig(ziel, MEHRZEILIG);
    expect(zeilen).toEqual([
      ['db-record', 'Name', 'Notiz'],
      ['r-00001', 'Ada', MEHRZEILIG],
    ]);
  });

  it('erste Zeile mit Minus: genau ein Hochkomma, Entschützen gibt den Wert zurück', async () => {
    const wert = '-erste Zeile\nzweite Zeile';
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', tabellenForm(wert));
    const { ruf, ziel } = aufbau({ wurzel, tabellen: [tabelle] });
    expect((await ruf('database:exportCsv', { tabelle: 'Library', ...AUSGEBEN })).ok).toBe(true);
    const { text, zeilen } = liesCsv(ziel, ';');
    expect(text).toContain(`"'-erste Zeile\nzweite Zeile"`);
    const zelle = zeilen[1][3];
    expect(zelle).toBe(`'${wert}`);
    expect(zelle.startsWith("''")).toBe(false);
    expect(unprotectCell(zelle)).toBe(wert);
  });
});

describe('Tabelle als CSV ausgeben: Ränder (4T-002634, AK4)', () => {
  it('eine geteilte Tabelle kommt mit allen Segmenten heraus', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(
      wurzel,
      'Library.md',
      bibliothek(ERSTER, [`doc-part: "${formatPartValue(1, 'Library')}"`]),
    );
    schreibe(wurzel, `${buildPartBasename('Library', 2)}.md`, [
      '---',
      `doc-part: "${formatPartValue(2, 'Library')}"`,
      '---',
      // Ein Folge-Segment trägt keinen öffnenden Zaun: Der Rumpf beginnt mit dem
      // ersten Datensatz-Marker und endet am schließenden Zaun.
      ...ZWEITER,
      ...DRITTER,
      '```',
      '',
    ]);
    const { ruf, ziel } = aufbau({ wurzel, tabellen: [tabelle] });
    const antwort = await ruf('database:exportCsv', { tabelle: 'Library', ...AUSGEBEN });
    expect(antwort.datensaetze).toBe(3);
    expect(liesCsv(ziel, ';').zeilen.map((z) => z[0])).toEqual([
      'db-record',
      'r-00001',
      'r-00002',
      'r-00003',
    ]);
  });

  it('eine leere Tabelle ergibt allein die Kopfzeile', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', bibliothek([]));
    const { ruf, ziel } = aufbau({ wurzel, tabellen: [tabelle] });
    const antwort = await ruf('database:exportCsv', { tabelle: 'Library', ...AUSGEBEN });
    expect(antwort).toEqual({ ok: true, datensaetze: 0, datei: 'aus.csv' });
    expect(fs.readFileSync(ziel, 'utf8')).toBe(`\uFEFF${KOPF.join(';')}\r\n`);
  });
});

// --- Nichts schreiben ---------------------------------------------------------

describe('Tabelle als CSV ausgeben: Abbrechen und Abweisungen (4T-002634, AK3, S13)', () => {
  it('Abbrechen im Speichern-Dialog schreibt nichts', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', bibliothek(ERSTER));
    const { ruf, aufrufe } = aufbau({ wurzel, tabellen: [tabelle], abbrechen: true });
    const antwort = await ruf('database:exportCsv', { tabelle: 'Library', ...AUSGEBEN });
    expect(antwort).toEqual({ ok: false, canceled: true });
    expect(aufrufe.speichern).toHaveLength(1);
    expect(fs.readdirSync(wurzel).filter((n) => n.endsWith('.csv'))).toEqual([]);
  });

  it('ein Feld namens db-record (ohne Rücksicht auf die Schreibung) wird gemeldet, nichts geschrieben', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', [
      '---',
      'db-table:',
      '  fields:',
      '    - name: Titel',
      '    - name: DB-Record',
      '---',
      '',
    ]);
    const { ruf, aufrufe } = aufbau({ wurzel, tabellen: [tabelle] });
    const antwort = await ruf('database:exportCsv', { tabelle: 'Library', ...AUSGEBEN });
    expect(antwort).toEqual({ ok: false, code: CSV_AUSGABE_CODES.kennungsSpalteBelegt });
    expect(aufrufe.speichern).toHaveLength(0);
    expect(fs.readdirSync(wurzel).filter((n) => n.endsWith('.csv'))).toEqual([]);
  });

  it('weist eine unbekannte Form ab, ohne einen Dialog zu zeigen', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', bibliothek(ERSTER));
    const { ruf, aufrufe } = aufbau({ wurzel, tabellen: [tabelle] });
    for (const params of [
      null,
      { tabelle: 'Library', trennzeichen: '|', schutz: true },
      { tabelle: 'Library', trennzeichen: ';', schutz: 'ja' },
      { tabelle: '', trennzeichen: ';', schutz: true },
      { tabelle: 'Gibt-es-nicht', trennzeichen: ';', schutz: true },
    ]) {
      expect(await ruf('database:exportCsv', params)).toEqual({ ok: false, code: 'unavailable' });
    }
    expect(aufrufe.speichern).toHaveLength(0);
  });
});

describe('Tabelle als CSV ausgeben: ungespeicherte Änderungen (4T-002634, S6)', () => {
  it('nennt sie vor dem Schreiben; Abbrechen schreibt nichts', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', bibliothek(ERSTER));
    const { ruf, aufrufe } = aufbau({
      wurzel,
      tabellen: [tabelle],
      puffer: new Set([tabelle]),
      antwortUngespeichert: 1,
    });
    const antwort = await ruf('database:exportCsv', { tabelle: 'Library', ...AUSGEBEN });
    expect(antwort).toEqual({ ok: false, canceled: true });
    expect(aufrufe.nachfrage).toHaveLength(1);
    expect(aufrufe.nachfrage[0].message).toBe('database.csvExport.unsavedMessage');
    expect(aufrufe.speichern).toHaveLength(0);
  });

  it('gibt nach Bestätigung den gespeicherten Stand aus; ohne Puffer fragt es nicht', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', bibliothek(ERSTER));
    const mit = aufbau({ wurzel, tabellen: [tabelle], puffer: new Set([tabelle]) });
    expect((await mit.ruf('database:exportCsv', { tabelle, ...AUSGEBEN })).ok).toBe(true);
    expect(mit.aufrufe.nachfrage).toHaveLength(1);
    const ohne = aufbau({ wurzel, tabellen: [tabelle] });
    expect((await ohne.ruf('database:exportCsv', { tabelle, ...AUSGEBEN })).ok).toBe(true);
    expect(ohne.aufrufe.nachfrage).toHaveLength(0);
  });

  // 4T-003066 (Auflage der Abnahme 002): Ein nur geöffnetes Dokument meldet seit
  // 4T-002812 ebenfalls einen Stand; es ist nicht ungespeichert.
  it('4T-003066: eine nur geöffnete Tabelle fragt nicht nach', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', bibliothek(ERSTER));
    const { ruf, aufrufe } = aufbau({ wurzel, tabellen: [tabelle], geoeffnet: new Set([tabelle]) });
    expect((await ruf('database:exportCsv', { tabelle, ...AUSGEBEN })).ok).toBe(true);
    expect(aufrufe.nachfrage).toHaveLength(0);
  });
});

// --- Trennzeichen nach der Region und Tor -------------------------------------

describe('Tabelle als CSV ausgeben: Vorgabe des Trennzeichens (4T-002634, AK2, S7)', () => {
  it('ohne Auskunft: Dezimalkomma ergibt Semikolon, sonst Komma', () => {
    expect(trennzeichenFuerRegion('de-DE', null)).toBe(';');
    expect(trennzeichenFuerRegion('fr-FR', null)).toBe(';');
    expect(trennzeichenFuerRegion('en-US', null)).toBe(',');
    expect(trennzeichenFuerRegion('en-GB', null)).toBe(',');
    expect(trennzeichenFuerRegion('xx-unbekannt-!!', null)).toBe(',');
  });

  it('ohne Auskunft: Schweiz und Liechtenstein ergeben Semikolon trotz Dezimalpunkt (S16)', () => {
    expect(trennzeichenFuerRegion('de-CH', null)).toBe(';');
    expect(trennzeichenFuerRegion('it-CH', null)).toBe(';');
    expect(trennzeichenFuerRegion('fr-CH', null)).toBe(';');
    expect(trennzeichenFuerRegion('de-LI', null)).toBe(';');
  });

  it('die Auskunft des Betriebssystems geht der Region vor (S16)', () => {
    expect(trennzeichenFuerRegion('en-US', ';')).toBe(';');
    expect(trennzeichenFuerRegion('de-DE', ',')).toBe(',');
  });

  it('eine unbrauchbare Auskunft fällt auf den Rückfall, der Tabulator ist nie Vorgabe', () => {
    expect(trennzeichenFuerRegion('de-DE', '|')).toBe(';');
    expect(trennzeichenFuerRegion('en-US', '|')).toBe(',');
    expect(trennzeichenFuerRegion('de-CH', '|')).toBe(';');
    expect(trennzeichenFuerRegion('en-US', '\t')).toBe(',');
    expect(trennzeichenFuerRegion('xx-unbekannt-!!', '|')).toBe(',');
  });

  it('der Kanal der Vorgabe liest die Region des Betriebssystems', async () => {
    const wurzel = bereich();
    expect(
      await aufbau({ wurzel, tabellen: [], locale: 'de-DE' }).ruf('database:csvVorgabe'),
    ).toEqual({ status: 'ready', trennzeichen: ';' });
    expect(
      await aufbau({ wurzel, tabellen: [], locale: 'en-GB' }).ruf('database:csvVorgabe'),
    ).toEqual({ status: 'ready', trennzeichen: ',' });
  });

  it('der Kanal der Vorgabe reicht die Auskunft des Betriebssystems weiter (S16)', async () => {
    const wurzel = bereich();
    expect(
      await aufbau({ wurzel, tabellen: [], locale: 'en-GB', listentrennzeichen: ';' }).ruf(
        'database:csvVorgabe',
      ),
    ).toEqual({ status: 'ready', trennzeichen: ';' });
  });
});

describe('Tabelle als CSV ausgeben: Aus-Zustand am Kanal (4T-002634, Story AK7)', () => {
  it('beide Kanäle weisen am Tor ab, ohne Dialog und ohne Datei', async () => {
    const wurzel = bereich();
    const tabelle = schreibe(wurzel, 'Library.md', bibliothek(ERSTER));
    const { ruf, aufrufe } = aufbau({ wurzel, tabellen: [tabelle], aktiv: false });
    expect(await ruf('database:exportCsv', { tabelle: 'Library', ...AUSGEBEN })).toEqual({
      ok: false,
      code: CSV_AUSGABE_CODES.unavailable,
    });
    expect(await ruf('database:csvVorgabe')).toEqual({ status: 'unavailable' });
    expect(aufrufe.speichern).toHaveLength(0);
    expect(fs.readdirSync(wurzel).filter((n) => n.endsWith('.csv'))).toEqual([]);
  });
});
