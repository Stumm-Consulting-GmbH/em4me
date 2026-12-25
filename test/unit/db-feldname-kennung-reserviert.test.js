// 4T-002668: Der Feld-Name `db-record` ist reserviert, weil eine Karteikarte unter
// ihm ihre Kennung führt. Eine bestehende Tabelle mit einem solchen Feld öffnet
// weiter und zeigt seine Werte; abgewiesen wird allein das Schreiben in das Feld.
// Jeder andere Auftrag gelingt, und die Kennung bleibt dabei, wie sie ist.
//
// Echte Schreib-Schnittstelle am echten Dateisystem, Aufbau wie in
// `db-kartei-schreibweg.test.js`.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import {
  dateiFuerKennung,
  leseTabellenBestand,
} from '../../src/main/database/record-auftrag-bestand.js';
import { pruefeKonsistenz } from '../../src/main/database/konsistenz-pruefung.js';
import { werteDes } from '../../src/main/database/record-auftrag-plan.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { parseTableDefinition } from '../../src/shared/database/table-definition.js';
import { planeSchemaAenderung } from '../../src/main/database/schema-auftrag-plan.js';
import { planeLoeschen } from '../../src/main/database/schema-loeschen-plan.js';
import { erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { loeseErgebnisAuf } from '../../src/shared/database/auftrag-text.js';
import { tForLocale } from '../../src/main/menu/menu-dict.js';

let wurzeln = [];
let verwaltungen = [];

afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  for (const dir of wurzeln) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows hält die Datei manchmal noch; der Temp-Rest ist unkritisch.
    }
  }
  wurzeln = [];
});

// Eine Kartei-Tabelle «Artikel» mit dem Schlüssel `name` und einem zweiten Feld.
function kartei(feld) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-feld-db-record-'));
  wurzeln.push(wurzel);
  const ordner = path.join(wurzel, 'Artikel');
  fs.mkdirSync(ordner);
  const tabelle = path.join(ordner, 'Artikel.md');
  const zeilen = ['---', 'db-table:', '  storage: cards', '  fields:', '    - name: name'];
  zeilen.push(`    - name: ${JSON.stringify(feld)}`, '  key: name', '  lastId: 1', '---', '');
  fs.writeFileSync(tabelle, zeilen.join('\n'), 'utf8');
  const tisch = path.join(ordner, 'Tisch.md');
  fs.writeFileSync(tisch, '---\ndb-record: r-00001\nname: Tisch\n---\n\nFreier Text.\n', 'utf8');
  return { wurzel, tabelle, tisch, stuhl: path.join(ordner, 'Stuhl.md') };
}

function schnittstelle() {
  const leseKonfig = async () => undefined;
  const sperrVerwaltung = erzeugeSperrVerwaltung({ leseKonfig });
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, leseKonfig });
  return erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      leseKonfig,
      erweiterungAktiv: () => true,
      laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
    }),
    erweiterungAktiv: () => true,
    jetzt: () => '2026-12-16T08:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
    warteAbstaende: [],
  });
}

const auftrag = (k, anweisung) =>
  schnittstelle().fuehreAuftragAus(k.wurzel, {
    anweisungen: [{ tabelle: 'Artikel/Artikel.md', ...anweisung }],
  });
// Die Anweisung von «Neue Karteikarte» (`karteikarte-anlegen.js`).
const neu = (k, name) =>
  auftrag(k, { art: 'create', karteikarte: { name }, pflichtAussetzen: true });

// Die Datensätze der Tabelle, frisch gelesen: Kennung und Werte.
async function datensaetze(k) {
  const bestand = await leseTabellenBestand(fs.promises, k.tabelle, 'Artikel/Artikel.md');
  return bestand.dateien
    .flatMap((d) => [...d.records.entries()])
    .map(([id, satz]) => [id, ...werteDes(satz)]);
}

const lies = (pfad) => fs.readFileSync(pfad, 'utf8');
const codes = (ergebnis) => (ergebnis.lagen || []).map((lage) => lage.code);
// Wie oft der Dateikopf den Schlüssel trägt, in welcher Schreibung auch immer.
const anzahlSchluessel = (pfad) => lies(pfad).match(/^db-record:/gim).length;

// Der Auftrag der Maske: allein das geänderte Feld, dazu der gelesene Stand.
const aendere = (k, werte, erwartet) =>
  auftrag(k, { art: 'update', id: 'r-00001', werte, erwartet });

// Dieselbe Tabelle in der Tabellen-Form, mit einem Wert im reservierten Feld.
function tabellenForm(feld, zusatz = []) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-feld-db-record-'));
  wurzeln.push(wurzel);
  fs.mkdirSync(path.join(wurzel, 'Artikel'));
  const tabelle = path.join(wurzel, 'Artikel', 'Artikel.md');
  const zeilen = ['---', 'db-table:', '  fields:', '    - name: name'];
  zeilen.push(`    - name: ${JSON.stringify(feld)}`, ...zusatz, '  key: name', '  lastId: 1');
  zeilen.push('---', '', '```perspective-records', '|- id="r-00001"', '| Tisch', '| Alt-7');
  zeilen.push('```', '');
  fs.writeFileSync(tabelle, zeilen.join('\n'), 'utf8');
  return { wurzel, tabelle };
}

const definition = (storage, name) =>
  parseTableDefinition({ 'db-table': { storage, fields: [{ name: 'name' }, { name }] } });

describe('Definition mit einem Feld «db-record» (4T-002668, AK1)', () => {
  it.each([
    ['cards', 'db-record'],
    ['cards', 'DB-Record'],
    ['table', 'db-record'],
    ['table', 'DB-Record'],
  ])('Ablage %s, Name «%s»: Hinweis, und das Feld bleibt lesbar', (storage, name) => {
    const gelesen = definition(storage, name);
    expect(gelesen.fields.map((f) => f.name)).toEqual(['name', name]);
    expect(gelesen.hints).toEqual([
      { code: 'nameReserved', index: 1, name, key: 'name', expected: null },
    ]);
  });

  it('ein ähnlicher Name bleibt zulässig', () => {
    const gelesen = definition('cards', 'db-record-2');
    expect(gelesen.fields.map((f) => f.name)).toEqual(['name', 'db-record-2']);
    expect(gelesen.hints).toEqual([]);
  });

  it('eine bestehende Tabelle öffnet in beiden Formen und zeigt die Werte des Felds', async () => {
    expect(await datensaetze(kartei('db-record'))).toEqual([['r-00001', 'Tisch', 'r-00001']]);
    expect(await datensaetze(tabellenForm('db-record'))).toEqual([['r-00001', 'Tisch', 'Alt-7']]);
  });
});

describe('Schreiben in das Feld «db-record» wird abgewiesen (4T-002668)', () => {
  it.each([
    ['db-record', 'Wert'],
    ['db-record', 'r-00777'],
    ['db-record', null],
    ['DB-Record', 'Wert'],
  ])('Karteikarte, Feld «%s» auf «%s»: abgewiesen, Datei unverändert', async (feld, wert) => {
    const k = kartei(feld);
    const vorher = lies(k.tisch);
    const ergebnis = await aendere(k, { [feld]: wert }, { name: 'Tisch', [feld]: 'r-00001' });
    expect(codes(ergebnis)).toEqual(['auftragFeldReserviert']);
    expect(ergebnis.lagen[0].feld).toBe(feld);
    expect(lies(k.tisch)).toBe(vorher);
  });

  it('Tabellen-Form: abgewiesen, Datei unverändert', async () => {
    const k = tabellenForm('DB-Record');
    const vorher = lies(k.tabelle);
    const stand = { name: 'Tisch', 'DB-Record': 'Alt-7' };
    expect(codes(await aendere(k, { 'DB-Record': 'Neu' }, stand))).toEqual([
      'auftragFeldReserviert',
    ]);
    expect(codes(await auftrag(k, { art: 'create', werte: { 'db-record': 'Neu' } }))).toEqual([
      'auftragFeldReserviert',
    ]);
    expect(lies(k.tabelle)).toBe(vorher);
  });

  it('Neue Karteikarte mit einem Wert im Feld: abgewiesen, keine Datei entsteht', async () => {
    const k = kartei('db-record');
    const vorher = lies(k.tabelle);
    const ergebnis = await auftrag(k, {
      art: 'create',
      karteikarte: { name: 'Stuhl' },
      werte: { 'db-record': 'r-00777' },
    });
    expect(codes(ergebnis)).toEqual(['auftragFeldReserviert']);
    expect(fs.existsSync(k.stuhl)).toBe(false);
    expect(lies(k.tabelle)).toBe(vorher);
  });
});

describe('Aufträge, die das Feld nicht berühren, gelingen (4T-002668)', () => {
  it.each(['db-record', 'DB-Record'])('Karteikarte, Feld «%s»', async (feld) => {
    const k = kartei(feld);
    // Der unverändert mitgeschickte Wert ist kein Schreiben.
    const werte = { name: 'Esstisch', [feld]: 'r-00001' };
    const ergebnis = await aendere(k, werte, { name: 'Tisch', [feld]: 'r-00001' });
    expect(codes(ergebnis)).toEqual([]);
    expect(lies(k.tisch)).toBe('---\ndb-record: r-00001\nname: Esstisch\n---\n\nFreier Text.\n');
  });

  it.each(['db-record', 'DB-Record'])(
    'Neue Karteikarte ist ein Datensatz der Tabelle, Feld «%s»',
    async (feld) => {
      const k = kartei(feld);
      const ergebnis = await auftrag(k, {
        art: 'create',
        karteikarte: { name: 'Stuhl' },
        werte: { [feld]: '' },
      });
      expect(codes(ergebnis)).toEqual([]);
      expect(lies(k.stuhl)).toBe('---\ndb-record: r-00002\nname: Stuhl\n---\n');
      expect(await datensaetze(k)).toEqual([
        ['r-00002', 'Stuhl', 'r-00002'],
        ['r-00001', 'Tisch', 'r-00001'],
      ]);
      // Der gemeldete Stand ist der, den ein erneutes Lesen liefert; mit ihm als
      // Erwartung gelingt die nächste Änderung.
      const { stand } = ergebnis.ergebnisse[0];
      expect(stand).toEqual({ name: 'Stuhl', [feld]: 'r-00002' });
      const danach = { art: 'update', id: 'r-00002', werte: { name: 'Hocker' }, erwartet: stand };
      expect(codes(await auftrag(k, danach))).toEqual([]);
    },
  );

  it('«Neue Karteikarte» ohne Angabe des Felds', async () => {
    const k = kartei('db-record');
    expect((await neu(k, 'Stuhl')).ok).toBe(true);
    expect((await datensaetze(k)).map((d) => d[1])).toEqual(['Stuhl', 'Tisch']);
    expect(anzahlSchluessel(k.stuhl)).toBe(1);
  });

  it('Kopie einer Karteikarte bekommt ihre eigene Kennung', async () => {
    const k = kartei('db-record');
    const ergebnis = await auftrag(k, {
      art: 'create',
      karteikarte: { name: 'Stuhl', vorlage: 'Artikel/Tisch.md' },
      pflichtAussetzen: true,
    });
    expect(codes(ergebnis)).toEqual([]);
    expect(lies(k.stuhl)).toBe('---\ndb-record: r-00002\nname: Stuhl\n---\n\nFreier Text.\n');
  });

  it('Dokument aufnehmen', async () => {
    const k = kartei('DB-Record');
    fs.writeFileSync(k.stuhl, '---\nname: Stuhl\n---\n', 'utf8');
    const ergebnis = await auftrag(k, {
      art: 'create',
      karteikarte: { aufnehmen: 'Artikel/Stuhl.md' },
    });
    expect(codes(ergebnis)).toEqual([]);
    expect((await datensaetze(k)).map((d) => d[0])).toEqual(['r-00002', 'r-00001']);
  });

  it('Dokument oder Vorlage mit einer Angabe «DB-Record» im Dateikopf: abgewiesen', async () => {
    const k = kartei('DB-Record');
    const text = '---\nname: Stuhl\nDB-Record: Notiz\n---\n';
    fs.writeFileSync(k.stuhl, text, 'utf8');
    const auf = { art: 'create', karteikarte: { aufnehmen: 'Artikel/Stuhl.md' } };
    expect(codes(await auftrag(k, auf))).toEqual(['auftragKarteiAufnahmeUnmoeglich']);
    expect(lies(k.stuhl)).toBe(text);
    const vorlage = lies(k.tisch).replace('name: Tisch', 'name: Tisch\nDB-Record: Notiz');
    fs.writeFileSync(k.tisch, vorlage, 'utf8');
    const kopie = { name: 'Hocker', vorlage: 'Artikel/Tisch.md' };
    expect(codes(await auftrag(k, { art: 'create', karteikarte: kopie }))).toEqual([
      'auftragKarteiVorlageUnbrauchbar',
    ]);
    expect(fs.existsSync(path.join(k.wurzel, 'Artikel', 'Hocker.md'))).toBe(false);
  });

  it('Schlüssel auf dem Feld: «Neue Karteikarte» gelingt, das Feld bleibt ungesetzt', async () => {
    const k = kartei('db-record');
    fs.writeFileSync(k.tabelle, lies(k.tabelle).replace('key: name', 'key: db-record'), 'utf8');
    expect((await neu(k, 'Stuhl')).ok).toBe(true);
    expect(lies(k.stuhl)).toBe('---\ndb-record: r-00002\nname:\n---\n');
  });

  it('Tabellen-Form: anderes Feld ändern und anlegen, auch bei Pflicht-Angabe am Feld', async () => {
    const k = tabellenForm('db-record', ['      required: true']);
    const stand = { name: 'Tisch', 'db-record': 'Alt-7' };
    expect(codes(await aendere(k, { name: 'Esstisch' }, stand))).toEqual([]);
    expect(codes(await auftrag(k, { art: 'create', werte: { name: 'Stuhl' } }))).toEqual([]);
    // Der neue Datensatz hat dort nichts stehen und bleibt trotzdem änderbar.
    const danach = { art: 'update', id: 'r-00002', werte: { name: 'Hocker' }, erwartet: {} };
    expect(codes(await auftrag(k, danach))).toEqual([]);
    expect(await datensaetze(k)).toEqual([
      ['r-00001', 'Esstisch', 'Alt-7'],
      ['r-00002', 'Hocker', ''],
    ]);
  });

  it('Löschen des Datensatzes gelingt', async () => {
    const k = tabellenForm('db-record');
    const stand = { name: 'Tisch', 'db-record': 'Alt-7' };
    expect(codes(await auftrag(k, { art: 'delete', id: 'r-00001', erwartet: stand }))).toEqual([]);
    expect(await datensaetze(k)).toEqual([]);
  });

  it('«db-record-2» ist ein gewöhnliches Feld', async () => {
    const k = kartei('db-record-2');
    const stand = { name: 'Tisch', 'db-record-2': '' };
    expect(codes(await aendere(k, { 'db-record-2': 'Wert' }, stand))).toEqual([]);
    expect(lies(k.tisch)).toContain('db-record: r-00001\nname: Tisch\ndb-record-2: Wert\n');
  });
});

describe('Ein Verweis auf den Datensatz bleibt gültig (4T-002668)', () => {
  it.each(['Wert', 'r-00002'])('nach dem Versuch, das Feld auf «%s» zu setzen', async (wert) => {
    const k = kartei('db-record');
    fs.writeFileSync(k.stuhl, '---\ndb-record: r-00002\nname: Stuhl\n---\n', 'utf8');
    const verkauf = path.join(k.wurzel, 'Verkauf.md');
    const kopf = ['---', 'db-table:', '  fields:', '    - name: artikel', '      type: record'];
    kopf.push('      options:', '        table: Artikel', '  lastId: 2', '---', '');
    const saetze = ['```perspective-records', '|- id="r-00001"', '| r-00001'];
    saetze.push('|- id="r-00002"', '| r-00002', '```', '');
    fs.writeFileSync(verkauf, [...kopf, ...saetze].join('\n'), 'utf8');
    const sicht = {
      dbKindsPerFile: new Map([
        [k.tabelle, ['table']],
        [verkauf, ['table']],
      ]),
    };
    const pruefe = () =>
      pruefeKonsistenz({ fsp: fs.promises, wurzel: k.wurzel, sicht, tabelle: verkauf });
    expect((await pruefe()).befunde).toEqual([]);

    await aendere(k, { 'db-record': wert }, { name: 'Tisch', 'db-record': 'r-00001' });

    const bestand = await leseTabellenBestand(fs.promises, k.tabelle, 'Artikel/Artikel.md');
    expect(['r-00001', 'r-00002'].map((id) => dateiFuerKennung(bestand, id))).toEqual([
      { ok: true, pfad: k.tisch },
      { ok: true, pfad: k.stuhl },
    ]);
    expect((await pruefe()).befunde.map((b) => [b.id, b.code])).toEqual([]);
    expect(await datensaetze(k)).toEqual([
      ['r-00002', 'Stuhl', 'r-00002'],
      ['r-00001', 'Tisch', 'r-00001'],
    ]);
  });
});

// 4T-002668, Nachmessung vom 2026-12-21: Umbenennen und Löschen des Felds schrieben
// die gleichnamige Zeile jeder Karteikarte mit, also deren Kennung; danach trug
// keine Karteikarte mehr eine Kennung. Hinzufügen und Umbenennen auf den Namen
// der Kennung werden mit eigenem Code abgewiesen.
describe('Schema-Wege am Feld «db-record» (4T-002668)', () => {
  const bestandVon = (k) => leseTabellenBestand(fs.promises, k.tabelle, 'Artikel/Artikel.md');
  const karten = (plan) => plan.dateien.filter((d) => d.rolle === 'karte');

  it.each(['db-record', 'DB-Record'])(
    'Umbenennen von «%s»: allein die Definition, jede Karteikarte behält ihre Kennung',
    async (feld) => {
      const k = kartei(feld);
      const schritt = { art: 'renameField', name: feld, neuerName: 'artikelnr' };
      const plan = planeSchemaAenderung({ bestand: await bestandVon(k), schritt });
      expect(plan.ok).toBe(true);
      expect(karten(plan)).toEqual([]);
      expect(plan.geschriebeneDatensaetze).toBe(0);
      expect(plan.definition.fields.map((f) => f.name)).toEqual(['name', 'artikelnr']);
    },
  );

  it.each(['db-record', 'DB-Record'])(
    'Löschen von «%s»: allein die Definition, kein Wert entfällt',
    async (feld) => {
      const k = kartei(feld);
      const schritt = { art: 'deleteField', name: feld };
      const plan = planeLoeschen({ bestand: await bestandVon(k), schritt });
      expect(plan.ok).toBe(true);
      expect(karten(plan)).toEqual([]);
      expect(plan.entfernteWerte).toEqual([]);
      expect(plan.definition.fields.map((f) => f.name)).toEqual(['name']);
    },
  );

  it.each([
    ['Hinzufügen', { art: 'addField', name: 'DB-Record', typ: 'string', stelle: 2, vorgabe: 'X' }],
    [
      'Hinzufügen mit rohem Eintrag',
      { art: 'addField', eintrag: { name: 'db-record' }, stelle: 2 },
    ],
    ['Umbenennen auf den Namen', { art: 'renameField', name: 'notiz', neuerName: ' db-record ' }],
  ])('%s: abgewiesen mit eigenem Code, nichts geplant', async (_titel, schritt) => {
    const k = kartei('notiz');
    const plan = planeSchemaAenderung({
      bestand: await bestandVon(k),
      schritt,
      vorgabeUebernehmen: true,
    });
    expect(plan).toEqual({
      ok: false,
      code: 'schemaFeldNameReserviert',
      feld: schritt.neuerName ? 'db-record' : schritt.name || 'db-record',
    });
  });

  it('ein Feld «db-record-2» lässt sich weiter umbenennen, die Karteikarte zieht nach', async () => {
    const k = kartei('db-record-2');
    fs.writeFileSync(k.tisch, lies(k.tisch).replace('name: Tisch', 'name: Tisch\ndb-record-2: A'));
    const schritt = { art: 'renameField', name: 'db-record-2', neuerName: 'artikelnr' };
    const plan = planeSchemaAenderung({ bestand: await bestandVon(k), schritt });
    expect(plan.ok).toBe(true);
    expect(karten(plan).map((d) => d.neu)).toEqual([
      '---\ndb-record: r-00001\nname: Tisch\nartikelnr: A\n---\n\nFreier Text.\n',
    ]);
  });
});

// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 116) zu 4T-002668:
// Geschützt ist nur die Zeile, die die Kennung trägt, also genau `db-record`. Eine
// Zeile `DB-Record` daneben ist ein gewöhnlicher Wert; der Hinweis zum reservierten
// Namen fordert zu ihrem Umbenennen auf, also zieht sie mit und zählt mit.
describe('Zeile «DB-Record» neben der Kennung (Nachtrag vom 2026-12-23, Antwort 116)', () => {
  const FREI = '---\n\nFreier Text mit DB-Record: X.\n';
  const KENNUNG_ZUERST = `---\ndb-record: r-00001\nname: Tisch\nDB-Record: ABC\n${FREI}`;
  const WERT_ZUERST = `---\nDB-Record: ABC\nname: Tisch\ndb-record: r-00001\n${FREI}`;
  const NUR_KENNUNG = '---\ndb-record: r-00002\nname: Stuhl\n---\n';

  // Eine Tabelle mit der Karte «Tisch» im gewünschten Text und «Stuhl», die nur ihre
  // Kennung trägt; ausgeführt wird der ganze Schema-Auftrag am Dateisystem.
  function aufbau(feld, tischText) {
    const k = kartei(feld);
    fs.writeFileSync(k.tisch, tischText, 'utf8');
    fs.writeFileSync(k.stuhl, NUR_KENNUNG, 'utf8');
    const leseKonfig = async () => undefined;
    const sperrVerwaltung = erzeugeSperrVerwaltung({ leseKonfig });
    verwaltungen.push(sperrVerwaltung);
    const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, leseKonfig });
    const sicht = {
      files: new Map([k.tabelle, k.tisch, k.stuhl].map((pfad) => [pfad, {}])),
      dbKindsPerFile: new Map([
        [k.tabelle, ['table']],
        [k.tisch, ['record']],
        [k.stuhl, ['record']],
      ]),
    };
    const weg = erzeugeSchemaAuftrag({
      sperrVerwaltung,
      absichtsProtokoll,
      wiederanlauf: erzeugeWiederanlauf({
        sperrVerwaltung,
        leseKonfig,
        erweiterungAktiv: () => true,
        laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
      }),
      erweiterungAktiv: () => true,
      rechteFuer: async () => ({ status: 'ready', rolle: null, rechte: {} }),
      ungespeichert: () => false,
      tabellenSicht: () => ({ status: 'ready', sicht }),
      jetzt: () => '2026-12-23T16:00:00Z',
      herkunft: () => ({ benutzer: 'anna', rechner: 'SC-028' }),
      warteAbstaende: [],
    });
    const mit = (schritt) => ({ tabelle: 'Artikel/Artikel.md', schritt });
    return {
      k,
      vorschau: (schritt) => weg.vorschau(k.wurzel, mit(schritt)),
      fuehreAus: (schritt) => weg.fuehreAus(k.wurzel, mit(schritt)),
    };
  }

  const umbenennen = (name) => ({ art: 'renameField', name, neuerName: 'Nummer' });
  const loeschen = (name) => ({ art: 'deleteField', name });
  const LAGEN_DER_ZEILEN = [
    ['die Kennung zuerst', 'DB-Record', KENNUNG_ZUERST],
    ['der Wert zuerst', 'DB-Record', WERT_ZUERST],
    ['Feld in dritter Schreibung', 'Db-Record', WERT_ZUERST],
  ];

  it.each(LAGEN_DER_ZEILEN)(
    'Umbenennen, %s: der Wert zieht mit, die Kennung bleibt',
    async (_titel, feld, text) => {
      const { k, vorschau, fuehreAus } = aufbau(feld, text);
      const vorab = await vorschau(umbenennen(feld));
      const ergebnis = await fuehreAus(umbenennen(feld));
      expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
      expect(lies(k.tisch)).toBe(text.replace('\nDB-Record: ABC', '\nNummer: ABC'));
      expect(lies(k.stuhl)).toBe(NUR_KENNUNG);
      // Die Erfolgs-Meldung nennt die Zahl der geschriebenen Dateien: Tabelle und Karte.
      expect(ergebnis.dateien).toHaveLength(2);
      expect(ergebnis.geschriebeneDatensaetze).toBe(1);
      expect(vorab.karteikarten).toBe(1);
      expect(await datensaetze(k)).toEqual([
        ['r-00002', 'Stuhl', ''],
        ['r-00001', 'Tisch', 'ABC'],
      ]);
    },
  );

  it.each(LAGEN_DER_ZEILEN)(
    'Löschen, %s: der Wert entfällt und zählt mit, die Kennung bleibt',
    async (_titel, feld, text) => {
      const { k, vorschau, fuehreAus } = aufbau(feld, text);
      const vorab = await vorschau(loeschen(feld));
      const bestand = await leseTabellenBestand(fs.promises, k.tabelle, 'Artikel/Artikel.md');
      const plan = planeLoeschen({ bestand, schritt: loeschen(feld) });
      const ergebnis = await fuehreAus(loeschen(feld));
      expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
      // Die Erfolgs-Meldung nennt `entfernt`; der Beleg bewahrt den Wert.
      expect(ergebnis.entfernt).toBe(1);
      expect(vorab.loeschen.werte).toBe(1);
      expect(plan.entfernteWerte).toEqual([{ kennung: 'r-00001', feld, wert: 'ABC' }]);
      expect(lies(k.tisch)).toBe(text.replace('\nDB-Record: ABC', ''));
      expect(lies(k.stuhl)).toBe(NUR_KENNUNG);
      expect(await datensaetze(k)).toEqual([
        ['r-00002', 'Stuhl'],
        ['r-00001', 'Tisch'],
      ]);
    },
  );

  it.each([
    ['Umbenennen', umbenennen('db-record')],
    ['Löschen', loeschen('db-record')],
  ])('%s eines Felds genau «db-record»: keine Karte ändert sich', async (_titel, schritt) => {
    const text = KENNUNG_ZUERST.replace('DB-Record: ABC\n', '');
    const { k, fuehreAus } = aufbau('db-record', text);
    const ergebnis = await fuehreAus(schritt);
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.geschriebeneDatensaetze).toBe(0);
    expect(lies(k.tisch)).toBe(text);
    expect(lies(k.stuhl)).toBe(NUR_KENNUNG);
    expect((await datensaetze(k)).map((d) => d[0])).toEqual(['r-00002', 'r-00001']);
  });
});

// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117): Beide
// Meldungen nennen den wahren Grund der Abweisung.
describe('Die Meldung nennt den wahren Grund (Nachtrag vom 2026-12-23)', () => {
  const SPRACHEN = ['de', 'en', 'fr', 'es', 'it'];
  const saetze = (ergebnis) =>
    SPRACHEN.map((sprache) => {
      const t = (key) => tForLocale(sprache, key);
      const texte = loeseErgebnisAuf(ergebnis, { t, sprache });
      expect(texte).toHaveLength(1);
      expect(texte[0].text).not.toMatch(/[{}]|^database\./);
      return texte[0].text;
    });
  const KARTE = /Karteikarte|\bcard\b|fiche|ficha|scheda/i;

  it('Feld «db-record» in der Tabellen-Form: kein Wort von einer Karteikarte', async () => {
    const k = tabellenForm('db-record');
    const stand = { name: 'Tisch', 'db-record': 'Alt-7' };
    const vorgaenge = [
      await aendere(k, { 'db-record': 'Neu' }, stand),
      await auftrag(k, { art: 'create', werte: { name: 'Stuhl', 'db-record': 'Neu' } }),
    ];
    for (const ergebnis of vorgaenge) {
      expect(codes(ergebnis)).toEqual(['auftragFeldReserviert']);
      const texte = saetze(ergebnis);
      expect(texte.filter((text) => KARTE.test(text))).toEqual([]);
      expect(texte[0]).toBe(
        'In das Feld «db-record» lässt sich nichts speichern, weil dieser Name in jeder ' +
          'Tabelle für die Kennung eines Datensatzes reserviert ist; bitte das Feld in der ' +
          'Tabelle umbenennen. Es wurde nichts gespeichert.',
      );
    }
    // In der Kartei-Form bleibt der Satz mit der Karteikarte.
    const karte = kartei('db-record');
    const dort = await aendere(karte, { 'db-record': 'Neu' }, { name: 'Tisch' });
    expect(saetze(dort).every((text) => KARTE.test(text))).toBe(true);
  });

  it('Kopie einer Karteikarte mit «db-record» und «DB-Record»: der Text nennt die doppelte Angabe', async () => {
    const k = kartei('ort');
    fs.writeFileSync(k.tisch, lies(k.tisch).replace('name:', 'DB-Record: Alt-7\nname:'), 'utf8');
    const vorher = lies(k.tisch);
    const kopie = (vorlage) =>
      auftrag(k, {
        art: 'create',
        karteikarte: { name: 'Stuhl', vorlage },
        pflichtAussetzen: true,
      });
    const texte = saetze(await kopie('Artikel/Tisch.md'));
    expect(texte.filter((text) => !text.includes('db-record'))).toEqual([]);
    expect(texte[0]).toBe(
      'Die Vorlage der Kopie trägt die Angabe db-record im Dateikopf mehrfach, in ' +
        'unterschiedlicher Groß- und Kleinschreibung; welche Kennung gilt, ist damit nicht ' +
        'eindeutig. Bitte in der Vorlage nur die Angabe db-record stehen lassen. ' +
        'Es wurde nichts angelegt.',
    );
    expect(lies(k.tisch)).toBe(vorher);
    expect(fs.existsSync(k.stuhl)).toBe(false);
    // Eine Vorlage, die es nicht gibt, behält den bisherigen Satz.
    expect(saetze(await kopie('Artikel/Fehlt.md'))[0]).toContain('keine lesbare Karteikarte');
  });
});
