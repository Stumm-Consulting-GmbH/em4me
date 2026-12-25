// 4T-002638 (Epic 3E-000268, Schritte 1 bis 5; Story 4S-001209 AK2 bis AK5, AK9):
// Der beschriebene Weg des Wechsels der Ablage-Form — ausgeben, wechseln, mit
// übernommenen Kennungen einlesen — in beiden Richtungen, dazu Erlaubnis,
// Abbrechen, veraltete Vorschau, ungespeicherte Änderungen, Text-Weg mit Rückfrage
// und Aus-Zustand.
//
// **Echte Strecke am echten Dateisystem in temporären Ordnern:** eine
// Sperr-Verwaltung, eine Klammer und ein Wiederanlauf für Schema-Auftrag und
// Schreib-Schnittstelle, wie die Verdrahtung sie baut; Ausgeben und Einlesen über
// ihre Kanäle mit Attrappen der Dialoge. Ein Verweis aus der Tabelle «Lesungen»
// nennt den Datensatz über seine Kennung; nach dem Weg muss er auf denselben
// Datensatz zeigen.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { erzeugeAblageFormWechsel } from '../../src/main/database/storage-form-switch.js';
import { erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { trageSchemaSchrittEin } from '../../src/main/database/schema-schritt-eintrag.js';
import { erzeugeDefinitionsRueckfrage } from '../../src/main/database/definitions-rueckfrage.js';
import {
  deuteDefinitionsBeleg,
  erzeugeDefinitionsBelegBeimSpeichern,
} from '../../src/main/database/definitions-beleg.js';
import {
  belegeDesDatensatzes,
  belegeDesDatensatzesBeiderOrte,
  definitionsBelegeDerTabelle,
  schreibeBeleg,
} from '../../src/main/database/change-log.js';
import {
  bezugsDateiDerBelege,
  kennungVorhanden,
  leseTabellenBestand,
} from '../../src/main/database/record-auftrag-bestand.js';
import { werteDes } from '../../src/main/database/record-auftrag-plan.js';
import { VERWEIS_ARTEN, legeVerweisZelleAus } from '../../src/shared/database/record-verweis.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import { berechtigungRegel } from '../../src/main/database/record-regel-berechtigung.js';
import { verweisRegel } from '../../src/main/database/record-regel-verweis.js';
import { schluesselRegel } from '../../src/main/database/record-regel-schluessel.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { zaehleAblageFormWechsel } from '../../src/main/database/storage-form-count.js';
import { registerDatabaseCsvExportIpc } from '../../src/main/ipc/database-csv-export.js';
import { registerDatabaseCsvImportIpc } from '../../src/main/ipc/database-csv-import.js';
import { registerDatabaseSchemaIpc } from '../../src/main/ipc/database-schema.js';

const fsp = fs.promises;
const ZEITPUNKT = '2026-11-14T09:00:00Z';
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-026' };
const KONFIG = { leseKonfig: async () => undefined };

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

function lege(wurzel, relativ, text) {
  const pfad = path.join(wurzel, ...relativ.split('/'));
  fs.mkdirSync(path.dirname(pfad), { recursive: true });
  fs.writeFileSync(pfad, text, 'utf8');
  return pfad;
}

const lies = (p) => fs.readFileSync(p, 'utf8');

const AUTOREN_KARTEI = [
  '---',
  'db-table:',
  '  storage: cards',
  '  key: name',
  '  fields:',
  '    - name: name',
  '      required: true',
  '    - name: ort',
  '  lastId: 2',
  '---',
  '',
].join('\n');

const AUTOREN_TABELLE = [
  '---',
  'db-table:',
  '  key: name',
  '  fields:',
  '    - name: name',
  '      required: true',
  '    - name: ort',
  '  lastId: 2',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Ada',
  '| Bern',
  '|- id="r-00002"',
  '| Bob',
  '| Rom',
  '```',
  '',
].join('\n');

const LESUNGEN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: titel',
  '    - name: autor',
  '      type: record',
  '      options:',
  '        table: Autoren',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Abendlesung',
  '| r-00001',
  '```',
  '',
].join('\n');

// Ein Bereich mit «Autoren» in der gegebenen Form und «Lesungen», deren Datensatz
// auf den Autor r-00001 verweist. In der Kartei-Form tragen beide Karteikarten
// einen Beleg, in der Tabellen-Form die Beleg-Datei der Tabelle.
async function bereich(form) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ablage-weg-'));
  tmpDirs.push(wurzel);
  const kartei = form === 'kartei';
  const kopf = lege(wurzel, 'Autoren/Autoren.md', kartei ? AUTOREN_KARTEI : AUTOREN_TABELLE);
  const lesungen = lege(wurzel, 'Lesungen.md', LESUNGEN);
  const naht = { jetzt: () => '2026-11-01T08:00:00Z', herkunft: () => HERKUNFT };
  const anlegen = (id, name, ort, vorgang) => ({
    art: 'create',
    id,
    vorgang,
    felder: [
      { name: 'name', neu: name },
      { name: 'ort', neu: ort },
    ],
  });
  const karten = {};
  if (kartei) {
    karten.ada = lege(
      wurzel,
      'Autoren/Ada.md',
      '---\ndb-record: r-00001\nname: Ada\nort: Bern\n---\n',
    );
    karten.bob = lege(
      wurzel,
      'Autoren/Bob.md',
      '---\ndb-record: r-00002\nname: Bob\nort: Rom\n---\n',
    );
    await schreibeBeleg(karten.ada, anlegen('r-00001', 'Ada', 'Bern', '1'), naht);
    await schreibeBeleg(karten.bob, anlegen('r-00002', 'Bob', 'Rom', '2'), naht);
  } else {
    await schreibeBeleg(kopf, anlegen('r-00001', 'Ada', 'Bern', '1'), naht);
    await schreibeBeleg(kopf, anlegen('r-00002', 'Bob', 'Rom', '2'), naht);
  }
  return { wurzel, kopf, lesungen, karten };
}

// Die Sicht des Bereichs für Katalog und Zählung, in der Gestalt der Index-Einträge.
function sichtVon(wurzel) {
  const pfade = fs
    .readdirSync(wurzel, { recursive: true })
    .map((n) => path.join(wurzel, n))
    .filter((p) => p.endsWith('.md') && fs.statSync(p).isFile());
  const tabellen = pfade.filter((p) => lies(p).includes('db-table:'));
  return {
    files: new Map(pfade.map((p) => [p, []])),
    nameMap: new Map(),
    dbKindsPerFile: new Map(tabellen.map((p) => [p, ['table']])),
  };
}

const ALLE = async () => ({ status: 'ready', rolle: null, rechte: {} });

// Die Strecke: eine Verwaltung, eine Klammer, ein Wiederanlauf für beide Wege.
function strecke(b, { rechteFuer = ALLE, ungespeichert = () => false, aktiv = true } = {}) {
  const sicht = () => ({ status: 'ready', sicht: sichtVon(b.wurzel), meta: { wurzel: b.wurzel } });
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (v) => absichtsProtokoll.laeuft(v),
    herkunft: () => HERKUNFT,
  });
  const schemaAuftrag = erzeugeSchemaAuftrag({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    erweiterungAktiv: () => aktiv,
    rechteFuer,
    ungespeichert,
    tabellenSicht: () => sicht(),
    trageSchrittEin: trageSchemaSchrittEin,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
  });
  const wechsel = erzeugeAblageFormWechsel({ schemaAuftrag, tabellenSicht: () => sicht() });
  const pruefNaht = erzeugePruefNaht({
    regeln: [berechtigungRegel, verweisRegel, schluesselRegel],
    tabellenSicht: sicht,
    rechteFuer: ALLE,
    fsp,
  });
  const schreib = erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    erweiterungAktiv: () => true,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
    pruefNaht,
    rechteFuer: ALLE,
  });
  const kanaele = new Map();
  const ziel = path.join(b.wurzel, 'autoren.csv');
  const deps = {
    app: { getSystemLocale: () => 'de-DE' },
    dialog: {
      showSaveDialog: async () => ({ canceled: false, filePath: ziel }),
      showOpenDialog: async () => ({ canceled: false, filePaths: [ziel] }),
      showMessageBox: async () => ({ response: 0 }),
    },
    senderWindow: () => null,
    areaRootForEvent: () => b.wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => sicht(),
      bufferTextFor: () => null,
      hatUngespeichertenStand: () => false,
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => aktiv,
    tForWindow: (_fenster, key) => key,
    leseListentrennzeichen: () => ';',
    leseDezimalzeichen: () => '.',
    schreibSchnittstelle: schreib,
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
    schemaAuftrag,
    ablageFormWechsel: wechsel,
  };
  const registriere = (kanal, fn) => kanaele.set(kanal, fn);
  registerDatabaseCsvExportIpc(registriere, deps);
  registerDatabaseCsvImportIpc(registriere, deps);
  registerDatabaseSchemaIpc(registriere, deps);
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
  return { wechsel, schemaAuftrag, sperrVerwaltung, ruf, sicht, ziel };
}

async function ausgeben(s) {
  const antwort = await s.ruf('database:exportCsv', {
    tabelle: 'Autoren',
    trennzeichen: ';',
    schutz: false,
  });
  expect(antwort).toMatchObject({ ok: true });
}

async function einlesenMitKennungen(s) {
  const offen = await s.ruf('database:csvImportOpen', { tabelle: 'Autoren' });
  expect(offen.ok).toBe(true);
  const params = {
    vorgang: offen.vorgang,
    trennzeichen: offen.trennzeichen,
    angaben: { kennungenUebernehmen: true },
  };
  const plan = await s.ruf('database:csvImportPlan', params);
  expect(plan.ok).toBe(true);
  expect(plan.plan.kennungen.uebernommen).toBe(2);
  const bericht = await s.ruf('database:csvImportApply', {
    ...params,
    signatur: plan.plan.signatur,
  });
  expect(bericht.ok).toBe(true);
}

// Der Stand aller Dateien des Bereichs außer der Tabellen-Datei, ihrer
// Beleg-Datei und der Ablagen der Strecke (Sperren, Zähler, Ausgabe).
function standOhneKopf(b) {
  const stand = new Map();
  for (const n of fs.readdirSync(b.wurzel, { recursive: true })) {
    const p = path.join(b.wurzel, n);
    if (!fs.statSync(p).isFile()) continue;
    if (p === b.kopf || p === b.kopf.replace(/\.md$/, '.mddl')) continue;
    if (!/\.(md|mddl)$/.test(p)) continue;
    stand.set(n, lies(p));
  }
  return stand;
}

function standAlles(b) {
  const stand = standOhneKopf(b);
  stand.set('kopf', lies(b.kopf));
  return stand;
}

// 4T-002688: Der Verweis aus «Lesungen» aufgelöst wie in der Verweis-Regel
// (`loeseKennung`): Zell-Text auslegen, Kennung im Bestand der Ziel-Tabelle
// suchen. Zurück kommt der Name des getroffenen Autors oder null.
async function verweisZiel(b) {
  const lesungen = await leseTabellenBestand(fsp, b.lesungen, 'Lesungen');
  const zelle = legeVerweisZelleAus(lesungen.dateien[0].records.get('r-00001').cells[1].text);
  expect(zelle.art).toBe(VERWEIS_ARTEN.kennung);
  const autoren = await leseTabellenBestand(fsp, b.kopf, 'Autoren');
  if (!kennungVorhanden(autoren, zelle.wert)) return null;
  const datei = autoren.dateien.find((d) => d.records.has(zelle.wert));
  return datei.records.get(zelle.wert).cells[0].text;
}

async function letzterDefinitionsBeleg(kopf) {
  const gelesen = await definitionsBelegeDerTabelle(kopf);
  expect(gelesen.ok).toBe(true);
  return deuteDefinitionsBeleg(gelesen.belege[gelesen.belege.length - 1]);
}

// Feld-Namen, die im Dateikopf ohne Anführungszeichen unlesbar wären oder anders
// gelesen würden (4T-003237); der letzte ist die Gegenprobe.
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

describe('Wechsel der Ablage-Form: der beschriebene Weg (4T-002638, AK3, AK4, AK9)', () => {
  it('Kartei nach Tabelle: ausgeben, wechseln, mit Kennungen einlesen; Verweis und Belege bleiben', async () => {
    const b = await bereich('kartei');
    const s = strecke(b);
    await ausgeben(s);
    const vorher = standOhneKopf(b);
    const kopfVorher = lies(b.kopf);

    const vorschau = await s.ruf('database:ablageFormVorschau', { tabelle: 'Autoren' });
    expect(vorschau).toMatchObject({ ok: true, richtung: 'zuTabelle', datensaetze: 2 });
    expect(vorschau.belegeKarteikarten).toBe(2);
    const ergebnis = await s.ruf('database:ablageFormWechseln', {
      tabelle: 'Autoren',
      signatur: vorschau.signatur,
    });
    expect(ergebnis).toMatchObject({ ok: true, richtung: 'zuTabelle', datensaetze: 2 });

    // Genau die Angabe der Ablage-Form ist geändert, kein Schema-Schritt.
    expect(lies(b.kopf)).toBe(kopfVorher.replace('storage: cards', 'storage: table'));
    expect(lies(b.kopf)).not.toContain('schemaSteps');
    // Keine Datei eines Datensatzes ist verändert; die Karteikarten liegen noch.
    expect(standOhneKopf(b)).toEqual(vorher);
    // Ein Definitions-Beleg nennt den Wechsel.
    const beleg = await letzterDefinitionsBeleg(b.kopf);
    expect(beleg.eintraege).toEqual([{ name: 'storage', art: 'geaendert', angabe: true }]);
    expect(beleg.datensaetze).toBe(null);
    expect(beleg.schritt).toBe(null);

    await einlesenMitKennungen(s);
    const bestand = await leseTabellenBestand(fsp, b.kopf, 'Autoren');
    const ada = bestand.dateien[0].records.get('r-00001');
    expect(ada.cells.map((c) => c.text)).toEqual(['Ada', 'Bern']);
    expect(bestand.dateien[0].records.get('r-00002').cells[0].text).toBe('Bob');
    // Der Verweis aus «Lesungen» nennt r-00001 und trifft damit wieder Ada.
    expect(await verweisZiel(b)).toBe('Ada');
    // Die Beleg-Ansicht der Tabellen-Form zeigt die übertragenen Belege.
    const belege = await belegeDesDatensatzes(b.kopf, 'r-00001');
    expect(belege.belege.map((x) => [x.art, x.vorgang])).toContainEqual(['create', '1']);
  });

  it('Tabelle nach Kartei: ausgeben, wechseln, mit Kennungen einlesen; ältere Belege bleiben sichtbar', async () => {
    const b = await bereich('tabelle');
    const s = strecke(b);
    await ausgeben(s);
    const vorher = standOhneKopf(b);
    const vorschau = await s.wechsel.vorschau(b.wurzel, b.kopf);
    expect(vorschau).toMatchObject({ ok: true, richtung: 'zuKartei', datensaetze: 2 });
    expect(vorschau.verluste).toBe(null);
    const ergebnis = await s.wechsel.fuehreAus(b.wurzel, {
      tabelle: b.kopf,
      signatur: vorschau.signatur,
    });
    expect(ergebnis.ok).toBe(true);
    // Die Angabe kommt als erste Zeile des Behälters hinzu; der Datensatz-Block bleibt.
    expect(lies(b.kopf)).toBe(
      AUTOREN_TABELLE.replace('db-table:\n', 'db-table:\n  storage: cards\n'),
    );
    expect(standOhneKopf(b)).toEqual(vorher);
    // In der Richtung Tabelle nach Kartei wird kein Beleg übertragen: nur der Definitions-Beleg kam hinzu.
    const alle = await belegeDesDatensatzes(b.kopf, 'r-00001');
    expect(alle.belege).toHaveLength(1);

    await einlesenMitKennungen(s);
    const bestand = await leseTabellenBestand(fsp, b.kopf, 'Autoren');
    const karte = bestand.dateien.find((d) => d.karteikarte && d.records.has('r-00001'));
    expect(karte.records.get('r-00001').cells.map((c) => c.text)).toEqual(['Ada', 'Bern']);
    expect(await verweisZiel(b)).toBe('Ada');
    // Die Beleg-Ansicht der Kartei-Form liest beide Orte: der ältere Beleg ist dabei.
    const bezug = await bezugsDateiDerBelege(fsp, b.kopf, 'r-00001');
    expect(bezug.karteikarte).toBe(true);
    const sicht = await belegeDesDatensatzesBeiderOrte(bezug.pfad, bezug.tabellenPfad, 'r-00001');
    expect(sicht.belege[0]).toMatchObject({ art: 'create', vorgang: '1' });
    expect(sicht.belege.length).toBeGreaterThan(1);
  });

  // Story 4S-001209, AK6: Eine Tabelle ohne Anzeige-Form (keine Angabe display,
  // kein einteiliger Schlüssel) wechselt in die Kartei-Form.
  it('Tabelle ohne Anzeige-Form nach Kartei: die Karteikarten heißen nach der Kennung', async () => {
    const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ablage-weg-'));
    tmpDirs.push(wurzel);
    const ohneAnzeige = AUTOREN_TABELLE.replace('  key: name\n', '');
    expect(ohneAnzeige).not.toMatch(/display:|key:/);
    const b = {
      wurzel,
      kopf: lege(wurzel, 'Autoren/Autoren.md', ohneAnzeige),
      lesungen: lege(wurzel, 'Lesungen.md', LESUNGEN),
      karten: {},
    };
    const s = strecke(b);
    await ausgeben(s);
    const vorschau = await s.wechsel.vorschau(b.wurzel, b.kopf);
    expect(vorschau).toMatchObject({ ok: true, richtung: 'zuKartei', datensaetze: 2 });
    const ergebnis = await s.wechsel.fuehreAus(b.wurzel, {
      tabelle: b.kopf,
      signatur: vorschau.signatur,
    });
    expect(ergebnis.ok).toBe(true);
    expect(lies(b.kopf)).toBe(ohneAnzeige.replace('db-table:\n', 'db-table:\n  storage: cards\n'));

    await einlesenMitKennungen(s);
    const ordner = path.dirname(b.kopf);
    expect(lies(path.join(ordner, 'r-00001.md'))).toContain('name: Ada');
    expect(lies(path.join(ordner, 'r-00002.md'))).toContain('name: Bob');
    for (const name of ['Ada.md', 'Bob.md'])
      expect(fs.existsSync(path.join(ordner, name))).toBe(false);
    // Der Verweis aus «Lesungen» trifft weiter denselben Datensatz.
    expect(await verweisZiel(b)).toBe('Ada');
  });

  it.each(SONDER_NAMEN)(
    'Tabelle nach Kartei mit dem Feld «%s»: alle Datensätze mit ihren Werten (4T-003237)',
    async (feld) => {
      const b = await bereich('tabelle');
      fs.writeFileSync(
        b.kopf,
        lies(b.kopf).replace('- name: ort', `- name: ${JSON.stringify(feld)}`),
        'utf8',
      );
      const s = strecke(b);
      await ausgeben(s);
      const vorschau = await s.wechsel.vorschau(b.wurzel, b.kopf);
      const ergebnis = await s.wechsel.fuehreAus(b.wurzel, {
        tabelle: b.kopf,
        signatur: vorschau.signatur,
      });
      expect(ergebnis.ok).toBe(true);
      await einlesenMitKennungen(s);
      const bestand = await leseTabellenBestand(fs.promises, b.kopf, 'Autoren');
      const gelesen = bestand.dateien
        .filter((d) => !d.kopf)
        .flatMap((d) => [...d.records].map(([id, satz]) => [id, ...werteDes(satz)]));
      expect(gelesen.sort()).toEqual([
        ['r-00001', 'Ada', 'Bern'],
        ['r-00002', 'Bob', 'Rom'],
      ]);
    },
  );
});

describe('Wechsel der Ablage-Form: Abweisungen (4T-002638, AK5, S6)', () => {
  it('ohne die Erlaubnis «Definition ändern» wird nicht gewechselt, mit Grund', async () => {
    const b = await bereich('kartei');
    const ohne = async () => ({
      status: 'ready',
      rolle: 'leser',
      rechte: { Autoren: { create: true, update: true, delete: true, define: false } },
    });
    const s = strecke(b, { rechteFuer: ohne });
    const vorher = standAlles(b);
    const vorschau = await s.ruf('database:ablageFormVorschau', { tabelle: 'Autoren' });
    expect(vorschau).toMatchObject({ ok: false, code: 'schemaNichtErlaubt' });
    const ergebnis = await s.ruf('database:ablageFormWechseln', {
      tabelle: 'Autoren',
      signatur: 'x',
    });
    expect(ergebnis).toMatchObject({ ok: false, code: 'schemaNichtErlaubt' });
    expect(standAlles(b)).toEqual(vorher);
  });

  it('Abbrechen nach der Vorschau ändert nichts: die Vorschau schreibt nicht', async () => {
    const b = await bereich('kartei');
    const s = strecke(b);
    const vorher = standAlles(b);
    expect((await s.wechsel.vorschau(b.wurzel, b.kopf)).ok).toBe(true);
    expect(standAlles(b)).toEqual(vorher);
  });

  it('geänderter Stand zwischen Vorschau und Ausführung: nichts geschrieben, neue Zahlen', async () => {
    const b = await bereich('kartei');
    const s = strecke(b);
    const vorschau = await s.wechsel.vorschau(b.wurzel, b.kopf);
    lege(b.wurzel, 'Autoren/Cleo.md', '---\ndb-record: r-00003\nname: Cleo\n---\n\nNotiz.\n');
    const vorher = standAlles(b);
    const ergebnis = await s.wechsel.fuehreAus(b.wurzel, {
      tabelle: b.kopf,
      signatur: vorschau.signatur,
    });
    expect(ergebnis).toMatchObject({ ok: false, code: 'ablageFormVorschauVeraltet' });
    expect(ergebnis.vorschau).toMatchObject({ datensaetze: 3 });
    expect(ergebnis.vorschau.verluste.freitext).toBe(1);
    expect(standAlles(b)).toEqual(vorher);
  });

  it('ungespeicherte Änderungen der Tabellen-Datei: nicht gewechselt, die Datei genannt', async () => {
    const b = await bereich('kartei');
    const s = strecke(b, { ungespeichert: (p) => p === b.kopf });
    const vorschau = await s.ruf('database:ablageFormVorschau', { tabelle: 'Autoren' });
    expect(vorschau).toMatchObject({ ok: false, code: 'schemaDateiUngespeichert' });
    expect(vorschau.dateien).toEqual([path.join('Autoren', 'Autoren.md')]);
  });

  it('Aus-Zustand: der Kanal antwortet mit der Abweisung des Tors und schreibt nichts', async () => {
    const b = await bereich('kartei');
    const s = strecke(b, { aktiv: false });
    const vorher = standAlles(b);
    for (const kanal of ['database:ablageFormVorschau', 'database:ablageFormWechseln'])
      expect(await s.ruf(kanal, { tabelle: 'Autoren', signatur: 'x' })).toMatchObject({
        ok: false,
        code: 'schemaErweiterungAus',
      });
    expect(standAlles(b)).toEqual(vorher);
  });
});

// Nachtrag vom 2026-12-23 (Regel aus Antwort 111 Punkt 3 «kein Erfolg ohne
// eingetragene Datensätze»): Eine Tabelle mit dem reservierten
// Feld lässt sich nicht als CSV ausgeben und nicht einlesen. Der Wechsel meldete
// trotzdem Erfolg, und die Datensätze konnten ihm nie folgen.
describe('Wechsel der Ablage-Form und das reservierte Feld (Nachtrag vom 2026-12-23)', () => {
  const FAELLE = ['kartei', 'tabelle'].flatMap((form) =>
    ['db-record', 'DB-Record'].map((feld) => [form, feld]),
  );

  // «Autoren», deren zweites Feld «ort» den reservierten Namen trägt. In den
  // Karteikarten heißt die Zeile mit, außer sie fiele mit der Kennung zusammen.
  async function bereichMitFeld(form, feld) {
    const b = await bereich(form);
    const benenne = (pfad, alt, neu) =>
      fs.writeFileSync(pfad, lies(pfad).replace(alt, neu), 'utf8');
    benenne(b.kopf, '- name: ort', `- name: ${feld}`);
    if (feld !== 'db-record')
      for (const karte of Object.values(b.karten)) benenne(karte, '\nort:', `\n${feld}:`);
    return b;
  }

  const abweisung = (feld) => ({ ok: false, code: 'ablageFormFeldReserviert', feld });

  it.each(FAELLE)('Vorschau, Ausgangs-Form %s, Feld «%s»: abgewiesen', async (form, feld) => {
    const b = await bereichMitFeld(form, feld);
    const s = strecke(b);
    const vorher = standAlles(b);
    // Dieselbe Bedingung wie beim Ausgeben, dem ersten Schritt des Wegs.
    const aus = { tabelle: 'Autoren', trennzeichen: ';', schutz: false };
    expect(await s.ruf('database:exportCsv', aus)).toMatchObject({
      code: 'csvKennungsSpalteBelegt',
    });
    const vorschau = await s.ruf('database:ablageFormVorschau', { tabelle: 'Autoren' });
    expect(vorschau).toMatchObject(abweisung(feld));
    expect(standAlles(b)).toEqual(vorher);
  });

  it.each(FAELLE)(
    'Ausführung ohne Vorschau, Ausgangs-Form %s, Feld «%s»: abgewiesen, nichts geändert',
    async (form, feld) => {
      const b = await bereichMitFeld(form, feld);
      const s = strecke(b);
      // Die gültige Signatur, damit nicht schon die veraltete Vorschau abweist.
      const bestand = await leseTabellenBestand(fsp, b.kopf, 'Autoren');
      const gezaehlt = await zaehleAblageFormWechsel({ bestand, sicht: s.sicht().sicht, fsp });
      const beleg = b.kopf.replace(/\.md$/, '.mddl');
      const belegText = () => (fs.existsSync(beleg) ? lies(beleg) : null);
      const vorher = [standAlles(b), belegText()];
      const ergebnis = await s.ruf('database:ablageFormWechseln', {
        tabelle: 'Autoren',
        signatur: gezaehlt.signatur,
      });
      expect(ergebnis).toMatchObject(abweisung(feld));
      expect([standAlles(b), belegText()]).toEqual(vorher);
    },
  );

  it.each(FAELLE)(
    'Ausweg, Ausgangs-Form %s, Feld «%s»: nach dem Umbenennen gelingt der ganze Weg',
    async (form, feld) => {
      const b = await bereichMitFeld(form, feld);
      const s = strecke(b);
      const umbenannt = await s.schemaAuftrag.fuehreAus(b.wurzel, {
        tabelle: b.kopf,
        schritt: { art: 'renameField', name: feld, neuerName: 'ort' },
      });
      expect(umbenannt.ok, JSON.stringify(umbenannt)).toBe(true);
      await ausgeben(s);
      const vorschau = await s.ruf('database:ablageFormVorschau', { tabelle: 'Autoren' });
      expect(vorschau).toMatchObject({ ok: true, datensaetze: 2 });
      const { signatur } = vorschau;
      expect(
        await s.ruf('database:ablageFormWechseln', { tabelle: 'Autoren', signatur }),
      ).toMatchObject({ ok: true });
      await einlesenMitKennungen(s);
      const bestand = await leseTabellenBestand(fsp, b.kopf, 'Autoren');
      const saetze = bestand.dateien.flatMap((d) => [...d.records.entries()]);
      expect(saetze.map(([id, satz]) => [id, ...werteDes(satz)]).sort()).toEqual([
        ['r-00001', 'Ada', 'Bern'],
        ['r-00002', 'Bob', 'Rom'],
      ]);
    },
  );

  it.each(['kartei', 'tabelle'])(
    'Gegenprobe, Ausgangs-Form %s: ein ähnlicher Name «db-record-2» wechselt wie bisher',
    async (form) => {
      const b = await bereichMitFeld(form, 'db-record-2');
      const s = strecke(b);
      const vorschau = await s.ruf('database:ablageFormVorschau', { tabelle: 'Autoren' });
      const { signatur } = vorschau;
      expect(
        await s.ruf('database:ablageFormWechseln', { tabelle: 'Autoren', signatur }),
      ).toMatchObject({ ok: true, datensaetze: 2 });
      expect(lies(b.kopf).includes('storage: cards')).toBe(form === 'tabelle');
    },
  );
});

describe('Wechsel der Ablage-Form im Text: Rückfrage beim Speichern (4T-002638, AK6, AK10)', () => {
  function rueckfrage(b, antwort, aktiv = true) {
    const fragen = [];
    const frage = erzeugeDefinitionsRueckfrage({
      tabellenSicht: () => ({
        status: 'ready',
        sicht: sichtVon(b.wurzel),
        meta: { wurzel: b.wurzel },
      }),
      erweiterungAktiv: () => aktiv,
      // Eine Zahl für jede Frage, oder eine Liste für die Fragen nacheinander.
      frage: async (_fenster, optionen) => {
        fragen.push(optionen);
        const knopf = Array.isArray(antwort) ? antwort[fragen.length - 1] : antwort;
        return { response: knopf };
      },
      t: (_fenster, key) => key,
      fsp,
    });
    return { frage, fragen };
  }

  it('dieselbe Meldung als Rückfrage; Abbrechen speichert nicht', async () => {
    const b = await bereich('kartei');
    const { frage, fragen } = rueckfrage(b, 1);
    const alt = lies(b.kopf);
    const neu = alt.replace('storage: cards', 'storage: table');
    const lage = await frage({
      pfad: b.kopf,
      bereichsWurzel: b.wurzel,
      alterText: alt,
      neuerText: neu,
    });
    expect(lage).toEqual({ lage: 'abgebrochen' });
    expect(fragen).toHaveLength(1);
    expect(fragen[0].message).toBe('database.storageSwitch.direction.zuTabelle');
    expect(fragen[0].detail).toContain('database.storageSwitch.records.other');
    expect(fragen[0].detail).toContain('database.storageSwitch.lossHeading');
    expect(fragen[0].detail).toContain('database.storageSwitch.noTransfer');
    expect(fragen[0].buttons).toEqual([
      'database.textChange.weg.speichern',
      'database.textChange.weg.abbrechen',
    ]);
    expect(lies(b.kopf)).toBe(alt);
  });

  it('nach der Bestätigung entsteht derselbe Definitions-Beleg wie beim Handgriff', async () => {
    const text = await bereich('kartei');
    const { frage } = rueckfrage(text, 0);
    const alt = lies(text.kopf);
    const neu = alt.replace('storage: cards', 'storage: table');
    const lage = await frage({
      pfad: text.kopf,
      bereichsWurzel: text.wurzel,
      alterText: alt,
      neuerText: neu,
    });
    expect(lage.lage).toBe('frei');
    // Das Speichern schreibt die Datei und danach den Beleg (Weg a).
    fs.writeFileSync(text.kopf, neu, 'utf8');
    const s = strecke(text);
    const belegeBeimSpeichern = erzeugeDefinitionsBelegBeimSpeichern({
      tabellenSicht: () => ({ status: 'ready', meta: { wurzel: text.wurzel } }),
      sperrVerwaltung: s.sperrVerwaltung,
      erweiterungAktiv: () => true,
    });
    const geschrieben = await belegeBeimSpeichern({
      pfad: text.kopf,
      bereichsWurzel: text.wurzel,
      alterText: alt,
      neuerText: neu,
    });
    expect(geschrieben.lage).toBe('geschrieben');

    const griff = await bereich('kartei');
    const g = strecke(griff);
    const vorschau = await g.wechsel.vorschau(griff.wurzel, griff.kopf);
    expect(
      (
        await g.wechsel.fuehreAus(griff.wurzel, {
          tabelle: griff.kopf,
          signatur: vorschau.signatur,
        })
      ).ok,
    ).toBe(true);
    const ausText = await letzterDefinitionsBeleg(text.kopf);
    const ausGriff = await letzterDefinitionsBeleg(griff.kopf);
    expect(ausText.eintraege).toEqual(ausGriff.eintraege);
    expect(ausText.aenderung).toEqual(ausGriff.aenderung);
    expect(lies(text.kopf)).toBe(lies(griff.kopf));
  });

  it('Tabelle nach Kartei im Text: Rückfrage ohne Verlust-Arten und ohne Übertrags-Satz', async () => {
    const b = await bereich('tabelle');
    const { frage, fragen } = rueckfrage(b, 1);
    const alt = lies(b.kopf);
    const neu = alt.replace('db-table:\n', 'db-table:\n  storage: cards\n');
    expect((await frage({ pfad: b.kopf, alterText: alt, neuerText: neu })).lage).toBe(
      'abgebrochen',
    );
    expect(fragen[0].message).toBe('database.storageSwitch.direction.zuKartei');
    expect(fragen[0].detail).not.toContain('database.storageSwitch.lossHeading');
    expect(fragen[0].detail).toContain('database.storageSwitch.changeLog.zuKartei');
  });

  it('Wechsel und verschiebende Änderung zugleich: nach «Speichern» folgt deren Rückfrage', async () => {
    const b = await bereich('kartei');
    const { frage, fragen } = rueckfrage(b, [0, 1]);
    const alt = lies(b.kopf);
    const neu = alt.replace('storage: cards', 'storage: table').replace('name: ort', 'name: stadt');
    const lage = await frage({ pfad: b.kopf, alterText: alt, neuerText: neu });
    expect(lage).toEqual({ lage: 'abgebrochen' });
    expect(fragen).toHaveLength(2);
    expect(fragen[0].message).toBe('database.storageSwitch.direction.zuTabelle');
    expect(fragen[1].message).toBe('database.textChange.verschiebend');
  });

  // Nachbesserung vom 2026-11-14: eigene Lage statt `verschiebend`.
  it('Ersetzen im Bereich: eigene Lage für den Wechsel, ohne Frage', async () => {
    const b = await bereich('kartei');
    const { frage, fragen } = rueckfrage(b, 0);
    const alt = lies(b.kopf);
    const neu = alt.replace('storage: cards', 'storage: table');
    const lage = await frage({ pfad: b.kopf, alterText: alt, neuerText: neu, ohneFrage: true });
    expect(lage).toEqual({ lage: 'ablageForm' });
    expect(fragen).toHaveLength(0);
  });

  it('Ersetzen im Bereich: Wechsel und verschiebende Änderung zugleich ergeben `verschiebend`', async () => {
    const b = await bereich('kartei');
    const { frage, fragen } = rueckfrage(b, 0);
    const alt = lies(b.kopf);
    const neu = alt.replace('storage: cards', 'storage: table').replace('name: ort', 'name: stadt');
    const lage = await frage({ pfad: b.kopf, alterText: alt, neuerText: neu, ohneFrage: true });
    expect(lage).toEqual({ lage: 'verschiebend' });
    expect(fragen).toHaveLength(0);
  });

  it('Aus-Zustand: das Speichern erkennt und fragt nichts', async () => {
    const b = await bereich('kartei');
    const { frage, fragen } = rueckfrage(b, 1, false);
    const alt = lies(b.kopf);
    const neu = alt.replace('storage: cards', 'storage: table');
    expect(await frage({ pfad: b.kopf, alterText: alt, neuerText: neu })).toEqual({ lage: 'frei' });
    expect(fragen).toHaveLength(0);
  });
});
