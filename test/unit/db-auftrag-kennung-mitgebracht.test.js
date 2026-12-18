// 4T-002637 (Epic 3E-000268, Story 4S-001208, F7 A, O9 B): Kennungen der Datei
// beim Einlesen einer CSV-Datei übernehmen, über die Kanäle mit einer Attrappe
// der Dialoge, an einer echten Schreib-Schnittstelle mit echter Sperr-Verwaltung
// und echtem Dateisystem in temporären Ordnern.
//
// **Gemessen wird an den Dateien des Bereichs**: die Kennung am Datensatz-Marker
// oder im Dateikopf der Karteikarte, der Hochwasserstand `lastId` in der
// Definition, die Belege in der Beleg-Datei.
//
// Die Helfer zum Aufbau der Schnittstelle sind aus `db-austausch-einlesen.test.js`
// kopiert und nicht importiert, damit die Prüfdatei für sich steht.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { registerDatabaseCsvImportIpc } from '../../src/main/ipc/database-csv-import.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import { berechtigungRegel } from '../../src/main/database/record-regel-berechtigung.js';
import { verweisRegel } from '../../src/main/database/record-regel-verweis.js';
import { schluesselRegel } from '../../src/main/database/record-regel-schluessel.js';
import { pruefregelnRegel } from '../../src/main/database/record-regel-pruefregeln.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { schreibeBeleg, belegeDesDatensatzes } from '../../src/main/database/change-log.js';
import {
  istLoeschBeleg,
  kennungenMitLoeschBeleg,
  mitgebrachteKennung,
} from '../../src/main/database/csv-import-kennungen.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { werteDes } from '../../src/main/database/record-auftrag-plan.js';
import { verdichte } from '../../src/shared/database/change-compaction.js';
import { leseBelege } from '../../src/shared/database/change-record.js';
import { verschiebeInPapierkorb } from '../../src/main/documents/papierkorb.js';
// 4T-002688 (Teil D): Lesen und Zeichnen der geschriebenen Datei.
import { datensatzRumpf } from '../../src/shared/database/record-segment.js';
import { parseRecordBlock, zellenNachFeldern } from '../../src/shared/database/record-block.js';
import { renderMarkdown } from '../../src/shared/markdown/markdown.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';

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

const KUNDEN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: Nummer',
  '      required: true',
  '    - name: Name',
  '  key: Nummer',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| K-1',
  '| Ada',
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
].join('\n');

function bereich(tabelle, text) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-kennung-'));
  tmpDirs.push(wurzel);
  const kopf = lege(wurzel, tabelle, text);
  return { wurzel, kopf };
}

function kundenBereich() {
  return bereich('Kunden.md', KUNDEN);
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

const rechte = async () => {
  const je = { create: true, update: true, delete: true, define: false };
  return { status: 'ready', rolle: 'pruefer', rechte: { Kunden: je, Autoren: je, Orte: je } };
};

// Der Papierkorb eines Löschens von Karteikarten, als Ordner im Bereich.
function papierkorbIn(ordner) {
  fs.mkdirSync(ordner, { recursive: true });
  return (pfad) =>
    verschiebeInPapierkorb(pfad, {
      trashItem: async (ziel) => fs.renameSync(ziel, path.join(ordner, path.basename(ziel))),
    });
}

function schnittstelle(kopf, wurzel, weitere = []) {
  const papierkorb = papierkorbIn(path.join(wurzel, 'Korb'));
  const sicht = () => ({
    status: 'ready',
    sicht: { dbKindsPerFile: new Map([kopf, ...weitere].map((p) => [p, ['table']])) },
  });
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG, papierkorb });
  const pruefNaht = erzeugePruefNaht({
    regeln: [berechtigungRegel, verweisRegel, schluesselRegel, pruefregelnRegel],
    tabellenSicht: sicht,
    rechteFuer: rechte,
    fsp: fs.promises,
  });
  const s = erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
      laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
      herkunft: () => HERKUNFT,
      papierkorb,
    }),
    erweiterungAktiv: () => true,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
    pruefNaht,
    rechteFuer: rechte,
  });
  return { s, sicht };
}

// Die Kanäle an einer echten Schnittstelle, mit Attrappe des Öffnen-Dialogs.
function aufbau({ wurzel, kopf }) {
  const { s, sicht } = schnittstelle(kopf, wurzel);
  const kanaele = new Map();
  const zustand = { quelle: null };
  registerDatabaseCsvImportIpc((kanal, fn) => kanaele.set(kanal, fn), {
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: [zustand.quelle] }),
      showSaveDialog: async () => ({ canceled: true }),
    },
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => sicht(),
      bufferTextFor: () => null,
      hatUngespeichertenStand: () => false,
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => true,
    tForWindow: (_fenster, key) => `[${key}]`,
    schreibSchnittstelle: s,
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
    leseDezimalzeichen: () => '.',
  });
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
  const quelle = (zeilen) => {
    zustand.quelle = lege(wurzel, 'quelle/daten.csv', zeilen.join('\r\n') + '\r\n');
  };
  return { ruf, quelle, s };
}

// Öffnen, Plan mit den Angaben, Anwenden; liefert Plan und Bericht.
async function einlesen(k, tabelle, angaben) {
  const offen = await k.ruf('database:csvImportOpen', { tabelle });
  expect(offen.ok).toBe(true);
  const params = { vorgang: offen.vorgang, trennzeichen: offen.trennzeichen, angaben };
  const plan = await k.ruf('database:csvImportPlan', params);
  expect(plan.ok).toBe(true);
  const bericht = await k.ruf('database:csvImportApply', {
    ...params,
    signatur: plan.plan.signatur,
  });
  return { plan: plan.plan, bericht };
}

const MIT = { kennungenUebernehmen: true };
const KOPF = 'db-record;Nummer;Name';
const lastId = (pfad) => /lastId: (\d+)/.exec(fs.readFileSync(pfad, 'utf8'))[1];
const gruende = (plan) => plan.gruende.map((g) => [g.faelle, g.grund]);

// --- Kennungen übernehmen (AK2, AK3) ----------------------------------------------------------

describe('Kennungen übernehmen: frei, belegt, ungültig, doppelt (4T-002637, AK2)', () => {
  it('eine freie Kennung wird übernommen, der Hochwasserstand steigt mit', async () => {
    const b = kundenBereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'r-00007;K-7;Gina']);
    const { plan, bericht } = await einlesen(k, 'Kunden', MIT);
    expect(plan.kennungsSpalte).toBe(true);
    expect(plan.kennungenUebernehmen).toBe(true);
    expect(plan.kennungen).toEqual({ uebernommen: 1, neuWegenLoeschBeleg: 0 });
    expect(bericht.ok).toBe(true);
    expect(bericht.bericht.kennungen.uebernommen).toBe(1);
    expect(fs.readFileSync(b.kopf, 'utf8')).toContain('|- id="r-00007"\n| K-7');
    expect(lastId(b.kopf)).toBe('7');
  });

  it('gemischte Datei: neue Kennung über der mitgebrachten, Datensätze in der Reihenfolge der Datei', async () => {
    const b = kundenBereich();
    const k = aufbau(b);
    // Die erste Zeile zöge ohne die Regel beim Ziehen r-00002 und belegte die zweite.
    k.quelle([KOPF, ';K-8;Hans', 'r-00002;K-2;Bea']);
    const { plan, bericht } = await einlesen(k, 'Kunden', MIT);
    expect(plan.angelegt).toBe(2);
    expect(plan.abgewiesen).toBe(0);
    expect(plan.kennungen.uebernommen).toBe(1);
    expect(bericht.ok).toBe(true);
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).toContain('|- id="r-00002"\n| K-2');
    expect(text).toContain('|- id="r-00003"\n| K-8');
    // Reihenfolge der Datei: Hans (Zeile 2) vor Bea (Zeile 3).
    expect(text.indexOf('| K-8')).toBeLessThan(text.indexOf('| K-2'));
    expect(lastId(b.kopf)).toBe('3');
  });

  it('belegte, ungültige und doppelte Kennungen weisen ihre Zeile ab, mit Grund', async () => {
    const b = kundenBereich();
    const k = aufbau(b);
    k.quelle([
      KOPF,
      'r-00001;K-9;Belegt',
      'x-1;K-10;Ungueltig',
      'r-00005;K-5;Erste',
      'r-5;K-6;Zweite',
    ]);
    const { plan, bericht } = await einlesen(k, 'Kunden', MIT);
    expect(plan.angelegt).toBe(1);
    expect(plan.kennungen.uebernommen).toBe(1);
    expect(gruende(plan)).toEqual([
      [[2, 5], '[database.auftrag.auftragKennungVergeben]'],
      [[3], '[database.auftrag.auftragFormUngueltig]'],
    ]);
    expect(bericht.ok).toBe(true);
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).toContain('|- id="r-00005"\n| K-5');
    for (const name of ['Belegt', 'Ungueltig', 'Zweite']) expect(text).not.toContain(name);
  });

  it('ohne Haken wird die Kennungs-Spalte übergangen, jede Zeile bekommt eine neue Kennung', async () => {
    const b = kundenBereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'r-00001;K-9;Neu']);
    const { plan, bericht } = await einlesen(k, 'Kunden', {});
    expect(plan.kennungsSpalte).toBe(true);
    expect(plan.kennungenUebernehmen).toBe(false);
    expect(plan.kennungen.uebernommen).toBe(0);
    expect(plan.angelegt).toBe(1);
    expect(bericht.ok).toBe(true);
    expect(fs.readFileSync(b.kopf, 'utf8')).toContain('|- id="r-00002"\n| K-9');
  });

  it('der Haken geht in die Signatur ein: ein Plan ohne ihn wird mit ihm nicht angewendet', async () => {
    const b = kundenBereich();
    const k = aufbau(b);
    k.quelle([KOPF, 'r-00007;K-7;Gina']);
    const offen = await k.ruf('database:csvImportOpen', { tabelle: 'Kunden' });
    const params = { vorgang: offen.vorgang, trennzeichen: ';' };
    const ohne = await k.ruf('database:csvImportPlan', { ...params, angaben: {} });
    const antwort = await k.ruf('database:csvImportApply', {
      ...params,
      angaben: MIT,
      signatur: ohne.plan.signatur,
    });
    expect(antwort.code).toBe('csvStandGeaendert');
    expect(fs.readFileSync(b.kopf, 'utf8')).toBe(KUNDEN);
  });
});

// --- Lösch-Belege (AK8, O9 B) ------------------------------------------------------------------

// --- Urheber im Beleg «angelegt» (Story 4S-001208, AK2) ---------------------------------

// Die Belege einer Beleg-Datei als [Art, Kennung, Urheber, Rechner].
const belegeIn = (pfad) =>
  leseBelege(fs.readFileSync(pfad, 'utf8')).belege.map((x) => [x.art, x.id, x.benutzer, x.rechner]);

describe('Einlesen: jeder neue Datensatz trägt den Beleg «angelegt» mit Urheber (Story 4S-001208, AK2)', () => {
  it('Tabellen-Form: je neuer Datensatz ein Beleg «angelegt» mit Urheber und Rechner', async () => {
    const b = kundenBereich();
    const k = aufbau(b);
    k.quelle(['Nummer;Name', 'K-2;Bea', 'K-3;Cem']);
    const { plan, bericht } = await einlesen(k, 'Kunden', {});
    expect(plan.angelegt).toBe(2);
    expect(bericht.ok).toBe(true);
    expect(belegeIn(b.kopf.replace(/\.md$/, '.mddl'))).toEqual([
      ['create', 'r-00002', HERKUNFT.benutzer, HERKUNFT.rechner],
      ['create', 'r-00003', HERKUNFT.benutzer, HERKUNFT.rechner],
    ]);
  });

  it('Kartei-Form: je neue Karteikarte ein Beleg «angelegt» mit Urheber und Rechner', async () => {
    const b = karteiBereich();
    const k = aufbau(b);
    k.quelle(['name;ort', 'Grace;New York', 'Alan;London']);
    const { plan, bericht } = await einlesen(k, 'Autoren', {});
    expect(plan.angelegt).toBe(2);
    expect(bericht.ok).toBe(true);
    const ordner = path.dirname(b.kopf);
    expect(belegeIn(path.join(ordner, 'Grace.mddl'))).toEqual([
      ['create', 'r-00002', HERKUNFT.benutzer, HERKUNFT.rechner],
    ]);
    expect(belegeIn(path.join(ordner, 'Alan.mddl'))).toEqual([
      ['create', 'r-00003', HERKUNFT.benutzer, HERKUNFT.rechner],
    ]);
  });
});

// --- Feld-Namen mit Sonderzeichen (4T-003237) --------------------------------------------------

// Namen, die im Dateikopf ohne Anführungszeichen unlesbar wären oder anders
// gelesen würden; der letzte ist die Gegenprobe.
const SONDER_NAMEN = [
  '% Anteil',
  '*Pflicht',
  '@Mail',
  'Nr #1',
  'Preis: netto',
  '[cm] Höhe',
  '#Nr',
  '[cm]',
  '1.0',
  '007',
  'Maß: 3" #x',
  'Pfad\\Ziel',
  'Größe (cm)',
  'ort',
];

describe('Einlesen in die Kartei-Form bei Sonderzeichen im Feld-Namen (4T-003237)', () => {
  it.each(SONDER_NAMEN)(
    'Feld «%s»: jede Zeile ist danach ein Datensatz mit ihrem Wert',
    async (feld) => {
      const b = bereich(
        'Autoren/Autoren.md',
        AUTOREN.replace('- name: ort', `- name: ${JSON.stringify(feld)}`),
      );
      const k = aufbau(b);
      k.quelle([`name;"${feld.replace(/"/g, '""')}"`, 'Grace;Wert1', 'Alan;Wert2']);
      expect((await einlesen(k, 'Autoren', {})).bericht.ok).toBe(true);
      // Gelesen wird wie die Liste der Tabelle, nicht am Text der Datei.
      const bestand = await leseTabellenBestand(fs.promises, b.kopf, 'Autoren');
      const gelesen = bestand.dateien
        .filter((d) => !d.kopf)
        .flatMap((d) => [...d.records.values()].map((satz) => werteDes(satz)));
      expect(gelesen.sort()).toEqual([
        ['Alan', 'Wert2'],
        ['Grace', 'Wert1'],
      ]);
      // Dieselbe Datei ein zweites Mal: Der Schlüssel erkennt jede Zeile wieder.
      const zweiter = await einlesen(k, 'Autoren', {});
      expect(zweiter.plan).toMatchObject({ angelegt: 0, abgewiesen: 2 });
    },
  );
});

describe('Kennung mit Lösch-Beleg bekommt eine neue (4T-002637, AK8)', () => {
  it('Tabellen-Form: gelöschter Datensatz, seine Kennung wird nicht übernommen', async () => {
    const b = kundenBereich();
    const k = aufbau(b);
    const geloescht = await k.s.fuehreAuftragAus(b.wurzel, {
      anweisungen: [
        {
          tabelle: 'Kunden.md',
          art: 'delete',
          id: 'r-00001',
          erwartet: { Nummer: 'K-1', Name: 'Ada' },
        },
      ],
    });
    expect(geloescht.ok).toBe(true);
    k.quelle([KOPF, 'r-00001;K-1;Ada', 'r-00004;K-4;Dora']);
    const { plan, bericht } = await einlesen(k, 'Kunden', MIT);
    expect(plan.kennungen).toEqual({ uebernommen: 1, neuWegenLoeschBeleg: 1 });
    expect(bericht.ok).toBe(true);
    expect(bericht.bericht.kennungen.neuWegenLoeschBeleg).toBe(1);
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).toContain('|- id="r-00004"\n| K-4');
    expect(text).toContain('|- id="r-00005"\n| K-1');
    expect(text).not.toContain('id="r-00001"');
  });

  it('Kartei-Form: gelöschte Karteikarte, ihr Lösch-Beleg steht an der Tabellen-Datei', async () => {
    const b = karteiBereich();
    const k = aufbau(b);
    const geloescht = await k.s.fuehreAuftragAus(b.wurzel, {
      anweisungen: [
        {
          tabelle: 'Autoren/Autoren.md',
          art: 'delete',
          id: 'r-00001',
          erwartet: { name: 'Ada', ort: '' },
        },
      ],
    });
    expect(geloescht.ok).toBe(true);
    const ordner = path.dirname(b.kopf);
    expect(fs.existsSync(path.join(ordner, 'Ada.md'))).toBe(false);
    k.quelle(['db-record;name;ort', 'r-00001;Ada;London']);
    const { plan, bericht } = await einlesen(k, 'Autoren', MIT);
    expect(plan.kennungen).toEqual({ uebernommen: 0, neuWegenLoeschBeleg: 1 });
    expect(bericht.ok).toBe(true);
    const karte = fs.readFileSync(path.join(ordner, 'Ada.md'), 'utf8');
    expect(karte).toContain('db-record: r-00002');
  });

  it('nach einer Verdichtung: der Lösch-Beleg steckt im verdichteten Beleg', async () => {
    const b = kundenBereich();
    const k = aufbau(b);
    const deps = { jetzt: () => ZEITPUNKT, herkunft: () => HERKUNFT };
    const feld = [{ name: 'Name', alt: 'Alt', neu: 'Neu' }];
    for (const art of ['create', 'delete', 'update', 'update'])
      expect(
        (await schreibeBeleg(b.kopf, { art, id: 'r-00004', vorgang: 1, felder: feld }, deps)).ok,
      ).toBe(true);
    const mddl = b.kopf.replace(/\.md$/, '.mddl');
    const verdichtet = verdichte(fs.readFileSync(mddl, 'utf8'), { maxPerRecord: 2 });
    expect(verdichtet.veraendert).toBe(true);
    fs.writeFileSync(mddl, verdichtet.text, 'utf8');
    expect(verdichtet.text).not.toContain('kind="delete"');
    expect(verdichtet.text).toContain('kind="merged"');

    const gelesen = await kennungenMitLoeschBeleg(b.kopf);
    expect([...gelesen.kennungen]).toEqual(['r-00004']);
    k.quelle([KOPF, 'r-4;K-4;Dora']);
    const { plan, bericht } = await einlesen(k, 'Kunden', MIT);
    expect(plan.kennungen).toEqual({ uebernommen: 0, neuWegenLoeschBeleg: 1 });
    expect(bericht.ok).toBe(true);
    expect(fs.readFileSync(b.kopf, 'utf8')).not.toContain('id="r-00004"');
  });

  it('erkennt den Lösch-Beleg einzeln und verdichtet, und nur mit Haken', () => {
    expect(istLoeschBeleg({ art: 'delete' })).toBe(true);
    expect(istLoeschBeleg({ art: 'merged', verdichtung: { arten: ['update', 'delete'] } })).toBe(
      true,
    );
    expect(istLoeschBeleg({ art: 'merged', verdichtung: { arten: ['create', 'update'] } })).toBe(
      false,
    );
    expect(istLoeschBeleg({ art: 'update' })).toBe(false);
    const geloescht = new Set(['r-00003']);
    expect(mitgebrachteKennung('r-3', MIT, geloescht)).toEqual({
      id: null,
      wegenLoeschBeleg: true,
    });
    expect(mitgebrachteKennung(' r-00004 ', MIT, geloescht)).toEqual({
      id: 'r-00004',
      wegenLoeschBeleg: false,
    });
    expect(mitgebrachteKennung('', MIT, geloescht)).toEqual({ id: null, wegenLoeschBeleg: false });
    expect(mitgebrachteKennung('r-00004', {}, geloescht)).toEqual({
      id: null,
      wegenLoeschBeleg: false,
    });
  });
});

// --- Ziehen neben mitgebrachten Kennungen, an der Schreib-Schnittstelle ------------------------

// Eine zweite Tabelle im Bereich, gleicher Aufbau wie «Kunden».
const ORTE = KUNDEN.replace('| Ada', '| Basel');
const anlegen = (tabelle, nummer, id) => ({
  tabelle,
  art: 'create',
  ...(id ? { id } : {}),
  werte: { Nummer: nummer, Name: nummer },
});

describe('Ziehen einer neuen Kennung neben mitgebrachten (4T-002637, Schnittstelle)', () => {
  it('eine Anweisung ohne Kennung vor einer mitgebrachten zieht über ihr, beide werden angelegt', async () => {
    const b = kundenBereich();
    const { s } = schnittstelle(b.kopf, b.wurzel);
    const ergebnis = await s.fuehreAuftragAus(b.wurzel, {
      anweisungen: [anlegen('Kunden.md', 'K-5'), anlegen('Kunden.md', 'K-6', 'r-00002')],
    });
    expect(ergebnis.ok).toBe(true);
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).toContain('|- id="r-00003"\n| K-5');
    expect(text).toContain('|- id="r-00002"\n| K-6');
    expect(text.indexOf('| K-5')).toBeLessThan(text.indexOf('| K-6'));
    expect(lastId(b.kopf)).toBe('3');
  });

  it('die mitgebrachte Kennung der einen Tabelle hebt den Stand der anderen nicht', async () => {
    const b = kundenBereich();
    const orte = lege(b.wurzel, 'Orte.md', ORTE);
    const { s } = schnittstelle(b.kopf, b.wurzel, [orte]);
    const ergebnis = await s.fuehreAuftragAus(b.wurzel, {
      anweisungen: [anlegen('Orte.md', 'O-9', 'r-00009'), anlegen('Kunden.md', 'K-2')],
    });
    expect(ergebnis.ok).toBe(true);
    expect(fs.readFileSync(orte, 'utf8')).toContain('|- id="r-00009"\n| O-9');
    expect(fs.readFileSync(b.kopf, 'utf8')).toContain('|- id="r-00002"\n| K-2');
    expect(lastId(b.kopf)).toBe('2');
    expect(lastId(orte)).toBe('9');
  });

  it('ein Auftrag ohne mitgebrachte Kennung zieht fortlaufend wie bisher', async () => {
    const b = kundenBereich();
    const { s } = schnittstelle(b.kopf, b.wurzel);
    const ergebnis = await s.fuehreAuftragAus(b.wurzel, {
      anweisungen: [anlegen('Kunden.md', 'K-2'), anlegen('Kunden.md', 'K-3')],
    });
    expect(ergebnis.ok).toBe(true);
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).toContain('|- id="r-00002"\n| K-2');
    expect(text).toContain('|- id="r-00003"\n| K-3');
    expect(lastId(b.kopf)).toBe('3');
  });
});

// --- Wagenrücklauf im Wert (4T-002688, Teil D, AK8) ---------------------------------------------

// Ein einzelner Wagenrücklauf, wie ihn der CSV-Leser aus einer Zelle in
// Anführungszeichen übernimmt, schloss beim Zeichnen den Datensatz-Block; der
// Rest des Werts erschien als Dokument-Inhalt samt Einbettung und Bild.
const AUSBRUCH = 'a\r```\nSiehe ![[Geheim]] und ![b](bild.png)';
const VEREINHEITLICHT = 'a\n```\nSiehe ![[Geheim]] und ![b](bild.png)';

// Der Wert des Felds «Name», mit dem eigenen Leser gelesen; der Wagenrücklauf
// am Zeilenende einer Datei mit Windows-Zeilenenden fällt wie im Schreibweg
// vor dem Auslegen, der Trennabstand hinter dem Datensatz gehört nicht zum Wert.
function gelesenerName(pfad, id) {
  const felder = [{ name: 'Nummer' }, { name: 'Name' }];
  const { rumpf } = datensatzRumpf(fs.readFileSync(pfad, 'utf8'));
  const zeilen = rumpf.split('\n').map((z) => z.replace(/\r$/, ''));
  const { records } = parseRecordBlock(zeilen.join('\n'), felder);
  const zellen = zellenNachFeldern(
    records.find((r) => r.id === id),
    felder,
  );
  return zellen[1].text.replace(/\n+$/, '');
}

describe('Wagenrücklauf im Wert verlässt den Datensatz-Block nicht (4T-002688, AK8)', () => {
  it('Tabellen-Form: die gezeichnete Datei trägt weder Einbettung noch Bild, Wert und Beleg mit Zeilenvorschub', async () => {
    const b = kundenBereich();
    const { s } = schnittstelle(b.kopf, b.wurzel);
    const ergebnis = await s.fuehreAuftragAus(b.wurzel, {
      anweisungen: [
        { tabelle: 'Kunden.md', art: 'create', werte: { Nummer: 'K-2', Name: AUSBRUCH } },
      ],
    });
    expect(ergebnis.ok).toBe(true);
    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).not.toContain('\r');
    const html = renderMarkdown(text, {});
    // Die Zellen zeichnet die Tabellen-Ansicht als Text; Einbettung oder Bild in
    // der Zeichnung stammten aus einem Ausbruch aus dem Block.
    expect(html).not.toContain('wiki-embed');
    expect(html).not.toContain('<img');
    expect(gelesenerName(b.kopf, 'r-00002')).toBe(VEREINHEITLICHT);
    const belege = await belegeDesDatensatzes(b.kopf, 'r-00002');
    expect(belege.ok).toBe(true);
    expect(belege.belege[0].felder.find((f) => f.name === 'Name').neu).toBe(VEREINHEITLICHT);
  });

  it('Tabellen-Form: Wagenrücklauf und Zeilenvorschub im Wert werden zum Zeilenvorschub', async () => {
    const b = kundenBereich();
    const { s } = schnittstelle(b.kopf, b.wurzel);
    const ergebnis = await s.fuehreAuftragAus(b.wurzel, {
      anweisungen: [
        { tabelle: 'Kunden.md', art: 'create', werte: { Nummer: 'K-2', Name: 'x\r\ny' } },
      ],
    });
    expect(ergebnis.ok).toBe(true);
    expect(fs.readFileSync(b.kopf, 'utf8')).toContain('|- id="r-00002"\n| K-2\n| x\ny\n');
    expect(gelesenerName(b.kopf, 'r-00002')).toBe('x\ny');
  });

  it('Tabellen-Form mit Windows-Zeilenenden: Ändern lässt jede andere Zeile zeichengleich', async () => {
    const b = bereich('Kunden.md', KUNDEN.replace(/\n/g, '\r\n'));
    const { s } = schnittstelle(b.kopf, b.wurzel);
    const vorher = fs.readFileSync(b.kopf, 'utf8');
    const ergebnis = await s.fuehreAuftragAus(b.wurzel, {
      anweisungen: [
        {
          tabelle: 'Kunden.md',
          art: 'update',
          id: 'r-00001',
          erwartet: { Nummer: 'K-1', Name: 'Ada' },
          werte: { Name: 'x\r\ny' },
        },
      ],
    });
    expect(ergebnis.ok).toBe(true);
    expect(fs.readFileSync(b.kopf, 'utf8')).toBe(vorher.replace('| Ada\r\n', '| x\r\ny\r\n'));
    expect(gelesenerName(b.kopf, 'r-00001')).toBe('x\ny');
  });

  it('Kartei-Form: der Wert im Dateikopf ist derselbe vereinheitlichte Wert', async () => {
    const b = karteiBereich();
    const { s } = schnittstelle(b.kopf, b.wurzel);
    const ergebnis = await s.fuehreAuftragAus(b.wurzel, {
      anweisungen: [
        {
          tabelle: 'Autoren/Autoren.md',
          art: 'create',
          karteikarte: { name: 'Cara' },
          werte: { name: 'Cara', ort: AUSBRUCH },
        },
      ],
    });
    expect(ergebnis.ok).toBe(true);
    const karte = fs.readFileSync(path.join(path.dirname(b.kopf), 'Cara.md'), 'utf8');
    expect(extractFrontmatter(karte).data.ort).toBe(VEREINHEITLICHT);
  });
});
