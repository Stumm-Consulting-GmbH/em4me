// 4T-002775 (Epic 3E-000269, Entwurf E1 bis E5): die Kanäle des Einlesens als
// Aktualisierung eines eingelesenen Pakets, am echten Handler und an echten
// Bereichen im Temp-Ordner, mit einer Attrappe des Öffnen-Dialogs.
//
// Grundlage der Fälle mit echtem Bereich: das echte Einlesen der Fassung 3 der
// Bibliothek, deren Tabelle «Library» ihre Felder mit Herkunft und die Schritte
// 1 und 2 des Pakets trägt. Danach ändert der Empfänger selbst über den echten
// Schema-Auftrag: Er benennt «pages» in «seiten» um und legt ein eigenes Feld
// «isbn» an. Die Fassung 4 benennt «pages» in «umfang» um, bringt ein Feld
// «isbn» und ein Feld «verlag». Daraus entstehen eine Meldung «berührt» mit
// beiden Wahlen, eine Meldung «gleicher Name» mit allein «nicht übernehmen»
// und ein glatter Schritt, für den die Erlaubnis «Definition ändern» gilt.
//
// **Gemessen wird an den Dateien des Bereichs** und an der Antwort an das
// Fenster, die nie einen absoluten Pfad trägt. Tor, Handgriffe mit
// `art: 'daten'` und die Marken der Übersicht laufen an Attrappen.
import { describe, test, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  registerDatabasePaketImportIpc,
  PAKET_EINLESEN_CODES as C,
} from '../../src/main/ipc/database-paket-import.js';
import { registerDatabaseIpc } from '../../src/main/ipc/database.js';
import { liesLieferung } from '../../src/main/database/paket-lieferung.js';
import { erzeugeSchemaAuftrag, SCHEMA_CODES } from '../../src/main/database/schema-auftrag.js';
import { erzeugePaketAktualisierung } from '../../src/main/database/paket-aktualisieren.js';
import { erzeugeDatenSchritt } from '../../src/main/database/paket-aktualisieren-daten.js';
import {
  AKTUALISIEREN_CODES,
  MELDUNGS_ARTEN,
  WAHLEN,
  BERICHT_ARTEN,
} from '../../src/main/database/paket-aktualisieren-plan.js';
import { ARTEN, erzeugeMarken } from '../../src/main/database/paket-einlesen-marke.js';
import { trageSchemaSchrittEin } from '../../src/main/database/schema-schritt-eintrag.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';

import {
  raeumeEinlesenAuf,
  aufbau,
  liesEin,
  paket,
  steckbrief,
  bestand,
  text,
  datei,
  BELEGE,
  LIBRARY_KOPF,
  KONFIG,
  ZEITPUNKT,
  HERKUNFT,
} from './paket-einlesen-aufbau.js';

// Echte Dateien je Fall: großzügige Zeitgrenze.
const ZEIT = 30000;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KANAELE = [
  'database:paketImportOpen',
  'database:paketImportApply',
  'database:paketImportClose',
  'database:paketImportRueckweg',
  'database:paketImportFortsetzen',
  'database:paketImportVerwerfen',
];
const ALLE_RECHTE = async () => ({ status: 'ready', rolle: null, rechte: {} });

// Der Temp-Ordner, wie er in einer Antwort als JSON stünde.
const TEMP_IM_JSON = JSON.stringify(os.tmpdir()).slice(1, -1);

function ohneAbsolutenPfad(antwort) {
  expect(JSON.stringify(antwort)).not.toContain(TEMP_IM_JSON);
}

let verwaltungen = [];
afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  await raeumeEinlesenAuf();
});

// --- Tabelle «Library» mit Herkunft und Schritten des Pakets ---------------------------------

const FELDER_3 = [
  { name: 'title', type: 'string', required: true },
  { name: 'pages', type: 'number' },
];
const SCHRITTE_3 = [
  { n: 1, op: 'addField', field: { name: 'title', type: 'string', required: true }, after: null },
  { n: 2, op: 'addField', field: { name: 'pages', type: 'number' }, after: 'title' },
];
const FELDER_4 = [
  { name: 'title', type: 'string', required: true },
  { name: 'umfang', type: 'number' },
  { name: 'isbn', type: 'string' },
  { name: 'verlag', type: 'string' },
];
const SCHRITTE_4 = [
  ...SCHRITTE_3,
  { n: 3, op: 'renameField', from: 'pages', to: 'umfang' },
  { n: 4, op: 'addField', field: { name: 'isbn', type: 'string' }, after: 'umfang' },
  { n: 5, op: 'addField', field: { name: 'verlag', type: 'string' }, after: 'isbn' },
];

function feldZeilen(feld, einzug) {
  return [
    `${einzug}- name: ${feld.name}`,
    ...(feld.type ? [`${einzug}  type: ${feld.type}`] : []),
    ...(feld.required ? [`${einzug}  required: true`] : []),
  ];
}

function schrittZeilen(s) {
  const z = [`    - n: ${s.n}`, `      op: ${s.op}`];
  if (s.op === 'addField')
    z.push(
      '      field:',
      `        name: ${s.field.name}`,
      ...(s.field.type ? [`        type: ${s.field.type}`] : []),
      ...(s.field.required ? ['        required: true'] : []),
      `      after: ${s.after === null ? 'null' : s.after}`,
    );
  if (s.op === 'renameField') z.push(`      from: ${s.from}`, `      to: ${s.to}`);
  return z;
}

// Der Rumpf der Tabellen-Datei der Bibliothek hinter ihrem Kopf.
const RUMPF = LIBRARY_KOPF.slice(LIBRARY_KOPF.indexOf('\n---\n', 3) + 5);

// Die Tabellen-Datei «Library» mit Herkunft je Feld und den Schritten des Pakets.
function library(felder, schritte) {
  return [
    '---',
    'title: Library',
    'doc-part: v1|1|Library',
    'db-table:',
    '  fields:',
    ...felder.flatMap((f) => [...feldZeilen(f, '    '), '      origin: package']),
    '  key: title',
    '  lastId: 3',
    '  schemaSteps:',
    ...schritte.flatMap(schrittZeilen),
    '---',
    RUMPF,
  ].join('\n');
}

const BASIS = { 'Library Database.md': steckbrief({ rollen: true }) };
const FASSUNG_3 = { ...BASIS, 'Library.md': library(FELDER_3, SCHRITTE_3) };
const FASSUNG_4 = { ...BASIS, 'Library.md': library(FELDER_4, SCHRITTE_4) };

const fassung = (dateien, revision, mehr = {}) =>
  paket({ ...dateien, ...mehr }, { revision, version: `1.${revision}` });

const feldNamen = (wurzel) =>
  extractFrontmatter(text(wurzel, 'Library.md')).data['db-table'].fields.map((f) => f.name);

// Alle Dateien des Bereichs mit Inhalt, für «nichts geschrieben».
function abbild(wurzel) {
  return Object.fromEntries(
    bestand(wurzel).map((rel) => [
      rel,
      rel.endsWith('/') ? null : fs.readFileSync(datei(wurzel, rel)).toString('base64'),
    ]),
  );
}

// --- Schema-Auftrag, Aktualisierung und Kanal --------------------------------------------------

function schemaAuftrag(a, rechteFuer) {
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  verwaltungen.push(verwaltung);
  const klammer = erzeugeAbsichtsProtokoll({ sperrVerwaltung: verwaltung, ...KONFIG });
  return erzeugeSchemaAuftrag({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: klammer,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung: verwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
      laeuft: (v) => klammer.laeuft(v),
    }),
    erweiterungAktiv: () => true,
    rechteFuer,
    ungespeichert: () => false,
    tabellenSicht: a.index.tabellenSicht,
    trageSchrittEin: trageSchemaSchrittEin,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
  });
}

function datenSchritt(a) {
  return erzeugeDatenSchritt({
    schreibSchnittstelle: a.schreibSchnittstelle,
    trageNach: a.index.trageNach,
    marken: erzeugeMarken({ ...KONFIG, herkunft: () => HERKUNFT, art: ARTEN.aktualisieren }),
  });
}

// Ein Bereich nach dem Einlesen der Fassung 3 und den eigenen Änderungen des Empfängers.
async function vorbereitet() {
  const a = await aufbau();
  const eingelesen = await liesEin(a, await fassung(FASSUNG_3, 3));
  expect(eingelesen.ok, JSON.stringify(eingelesen)).toBe(true);
  const schema = schemaAuftrag(a, ALLE_RECHTE);
  for (const schritt of [
    { art: 'renameField', name: 'pages', neuerName: 'seiten' },
    { art: 'addField', name: 'isbn', typ: 'string', stelle: 2 },
  ]) {
    const r = await schema.fuehreAus(a.wurzel, { tabelle: 'Library.md', schritt });
    expect(r.ok, JSON.stringify(r)).toBe(true);
  }
  expect(feldNamen(a.wurzel)).toEqual(['title', 'seiten', 'isbn']);
  return a;
}

/**
 * Registriert die Kanäle; ohne Angabe mit echtem Einlesen, echter
 * Aktualisierung und echtem Datenschritt des Bereichs `a`.
 */
function kanal(a, ueber = {}) {
  const { aktiv = true, rechteFuer = ALLE_RECHTE } = ueber;
  const kanaele = new Map();
  const zustand = { quelle: null, abbrechen: false, wurzel: a.wurzel };
  const dialog = {
    showOpenDialog: vi.fn(async () =>
      zustand.abbrechen || !zustand.quelle
        ? { canceled: true, filePaths: [] }
        : { canceled: false, filePaths: [zustand.quelle] },
    ),
  };
  const paketAktualisierung =
    ueber.paketAktualisierung ||
    erzeugePaketAktualisierung({ schemaAuftrag: schemaAuftrag(a, rechteFuer) });
  registerDatabasePaketImportIpc((k, fn) => kanaele.set(k, fn), {
    dialog,
    senderWindow: () => ({ id: 'fenster' }),
    areaRootForEvent: () => zustand.wurzel,
    backlinks: { ensureIndexForDemand: vi.fn() },
    paketEinlesen: ueber.paketEinlesen || a.einlesen,
    paketAktualisierung,
    paketDaten: ueber.paketDaten || datenSchritt(a),
    ...(ueber.liesLieferung ? { liesLieferung: ueber.liesLieferung } : {}),
    datenbankAktiv: () => aktiv,
    tForWindow: (_fenster, key) => key,
  });
  const sender = { id: 1, once: () => {} };
  const rufe = (k, params) => kanaele.get(k)({ sender }, params);
  const oeffne = (paketPfad) => {
    zustand.quelle = paketPfad;
    return rufe('database:paketImportOpen', {});
  };
  return { kanaele, zustand, dialog, rufe, oeffne };
}

const wendeAn = (k, offen, wahl) =>
  k.rufe('database:paketImportApply', {
    vorgang: offen.vorgang,
    signatur: offen.vorschau.signatur,
    ...(wahl ? { wahl } : {}),
  });

const meldungZu = (antwort, aspekt) =>
  antwort.vorschau.meldungen.find((m) => m.tabelle === 'Library' && m.aspekt === aspekt);

// --- Fälle ------------------------------------------------------------------------------------

describe('Aktualisierung über die Kanäle des Einlesens (4T-002775)', () => {
  test(
    'AK1: ein Paket derselben Datenbank mit höherem Stand öffnet die Aktualisierung mit Vorschau und schreibt nichts',
    async () => {
      const a = await vorbereitet();
      const vorher = abbild(a.wurzel);
      const k = kanal(a);
      const antwort = await k.oeffne(await fassung(FASSUNG_4, 4));
      expect(antwort, JSON.stringify(antwort)).toMatchObject({
        ok: true,
        art: 'aktualisierung',
        datei: 'Library.em4db',
      });
      expect(antwort.vorgang).toMatch(UUID_V4);
      expect(antwort.vorschau).not.toHaveProperty('ok');
      expect(typeof antwort.vorschau.signatur).toBe('string');
      expect(Object.keys(antwort.vorschau.tabellen)).toContain('Library');
      expect(antwort.vorschau.tabellen.Library.schritte.length).toBeGreaterThan(0);
      // Stand des gelieferten Pakets für die Vorschau, aus seiner Beschreibung.
      expect(antwort.vorschau.paket).toMatchObject({ stand: 4 });
      // Der eingelesene Stand aus der Merk-Datei (Review-Runde 1).
      expect(antwort.vorschau.eingelesen).toEqual({ stand: 3 });
      ohneAbsolutenPfad(antwort);
      expect(abbild(a.wurzel)).toEqual(vorher);
    },
    ZEIT,
  );

  test(
    'AK4: gleicher und älterer Stand werden mit aktualisierungNichtNeuer abgewiesen, ohne Vorgang und ohne zu schreiben',
    async () => {
      const a = await vorbereitet();
      const vorher = abbild(a.wurzel);
      const k = kanal(a);
      for (const stand of [3, 2]) {
        const antwort = await k.oeffne(await fassung(FASSUNG_3, stand));
        expect(antwort).toEqual({
          ok: false,
          code: AKTUALISIEREN_CODES.nichtNeuer,
          art: 'aktualisierung',
          datei: 'Library.em4db',
        });
      }
      expect(abbild(a.wurzel)).toEqual(vorher);
    },
    ZEIT,
  );

  test(
    'AK5: eine Rolle ohne Erlaubnis, die Definition zu ändern, wird abgewiesen; ohne geltende Rolle kommt die Vorschau',
    async () => {
      const a = await vorbereitet();
      const vorher = abbild(a.wurzel);
      const pfad = await fassung(FASSUNG_4, 4);
      // Die Vorgabe-Rolle des Steckbriefs darf in «Library» allein ändern.
      const mitRolle = await kanal(a, { rechteFuer: a.rechteFuer }).oeffne(pfad);
      expect(mitRolle, JSON.stringify(mitRolle)).toMatchObject({
        ok: false,
        code: SCHEMA_CODES.nichtErlaubt,
        art: 'aktualisierung',
        datei: 'Library.em4db',
      });
      expect(mitRolle).not.toHaveProperty('vorgang');
      const ohneRolle = await kanal(a, { rechteFuer: ALLE_RECHTE }).oeffne(pfad);
      expect(ohneRolle).toMatchObject({ ok: true, art: 'aktualisierung' });
      expect(abbild(a.wurzel)).toEqual(vorher);
    },
    ZEIT,
  );

  test(
    'AK2: dieselbe Vorschau ergibt mit «nicht übernehmen» und mit «übernehmen» verschiedene Ergebnisse',
    async () => {
      const ergebnisse = {};
      for (const wahl of [WAHLEN.nicht, WAHLEN.uebernehmen]) {
        const a = await vorbereitet();
        const k = kanal(a);
        const offen = await k.oeffne(await fassung(FASSUNG_4, 4));
        expect(offen.ok, JSON.stringify(offen)).toBe(true);
        const m = meldungZu(offen, 'name');
        const angewendet = await wendeAn(k, offen, [
          { tabelle: m.tabelle, row: m.row, aspekt: m.aspekt, wahl },
        ]);
        expect(angewendet, JSON.stringify(angewendet)).toMatchObject({
          ok: true,
          art: 'aktualisierung',
        });
        expect(angewendet.bericht).not.toHaveProperty('ok');
        ohneAbsolutenPfad(angewendet);
        ergebnisse[wahl] = { felder: feldNamen(a.wurzel), bericht: angewendet.bericht };
      }
      expect(ergebnisse[WAHLEN.nicht].felder).toEqual(['title', 'seiten', 'verlag', 'isbn']);
      expect(ergebnisse[WAHLEN.uebernehmen].felder).toEqual(['title', 'umfang', 'verlag', 'isbn']);
      const gewaehlt = (b) => b.meldungen.find((m) => m.aspekt === 'name').gewaehlt;
      expect(gewaehlt(ergebnisse[WAHLEN.nicht].bericht)).not.toBe(WAHLEN.uebernehmen);
      expect(gewaehlt(ergebnisse[WAHLEN.uebernehmen].bericht)).toBe(WAHLEN.uebernehmen);
    },
    ZEIT,
  );

  test(
    'AK6: eine zwischen Vorschau und Anwenden geänderte Paket-Datei ergibt standGeaendert mit neuer Vorschau und schreibt nichts',
    async () => {
      const a = await vorbereitet();
      const k = kanal(a);
      const pfad = await fassung(FASSUNG_4, 4);
      const offen = await k.oeffne(pfad);
      expect(offen.ok, JSON.stringify(offen)).toBe(true);
      const vorher = abbild(a.wurzel);
      // Dieselbe Datei, nun mit einem weiteren Feld des Pakets.
      const schritte = [
        ...SCHRITTE_4,
        { n: 6, op: 'addField', field: { name: 'jahr', type: 'number' }, after: 'verlag' },
      ];
      const geaendert = await fassung(
        {
          ...BASIS,
          'Library.md': library([...FELDER_4, { name: 'jahr', type: 'number' }], schritte),
        },
        4,
      );
      fs.copyFileSync(geaendert, pfad);
      const antwort = await wendeAn(k, offen);
      expect(antwort, JSON.stringify(antwort)).toMatchObject({
        ok: false,
        code: C.standGeaendert,
        art: 'aktualisierung',
      });
      expect(antwort.vorschau).not.toHaveProperty('ok');
      expect(antwort.vorschau.signatur).not.toBe(offen.vorschau.signatur);
      expect(antwort.vorschau.paket).toMatchObject({ stand: 4 });
      ohneAbsolutenPfad(antwort);
      expect(abbild(a.wurzel)).toEqual(vorher);
    },
    ZEIT,
  );

  test(
    'AK10 und AK11: «berührt» bietet beide Wahlen, «gleicher Name» allein «nicht übernehmen», der Bericht nennt notArrived, die zweite Aktualisierung meldet erneut',
    async () => {
      const a = await vorbereitet();
      const k = kanal(a);
      const offen = await k.oeffne(await fassung(FASSUNG_4, 4));
      expect(offen.ok, JSON.stringify(offen)).toBe(true);
      const beruehrt = meldungZu(offen, 'name');
      expect(beruehrt).toMatchObject({
        art: MELDUNGS_ARTEN.beruehrt,
        wahlen: [WAHLEN.nicht, WAHLEN.uebernehmen],
      });
      const gleich = meldungZu(offen, 'exists');
      expect(gleich).toMatchObject({ art: MELDUNGS_ARTEN.gleicherName, wahlen: [WAHLEN.nicht] });

      const angewendet = await wendeAn(k, offen, [
        { tabelle: 'Library', row: beruehrt.row, aspekt: 'name', wahl: WAHLEN.nicht },
      ]);
      expect(angewendet.ok, JSON.stringify(angewendet)).toBe(true);
      expect(angewendet.bericht.tabellen.Library.bericht).toContainEqual(
        expect.objectContaining({ art: BERICHT_ARTEN.nichtGekommen, feld: 'isbn' }),
      );

      // Die zweite Aktualisierung bringt nichts Neues an diesen Feldern.
      const zweite = await k.oeffne(await fassung(FASSUNG_4, 5));
      expect(zweite.ok, JSON.stringify(zweite)).toBe(true);
      const kern = (m) => ({ row: m.row, aspekt: m.aspekt, art: m.art, wahlen: m.wahlen });
      expect(kern(meldungZu(zweite, 'name'))).toEqual(kern(beruehrt));
      expect(kern(meldungZu(zweite, 'exists'))).toEqual(kern(gleich));
      // Beide stehen als früher nicht übernommen in der Merk-Datei (Review-Runde 2).
      expect(meldungZu(zweite, 'name').erneutGemeldet).toBe(true);
      expect(meldungZu(zweite, 'exists').erneutGemeldet).toBe(true);
      expect(beruehrt).not.toHaveProperty('erneutGemeldet');
    },
    ZEIT,
  );

  test(
    'E1: die Lieferung aus einem ausgegebenen Paket mit Karteikarten-Tabelle und Beleg-Dateien nimmt die Vorschau ohne Form-Fehler an',
    async () => {
      const a = await vorbereitet();
      const pfad = await fassung(FASSUNG_4, 4, { 'Personen/Ada.mddl': BELEGE });
      const gelesen = await liesLieferung({ paketPfad: pfad, wurzel: a.wurzel });
      expect(gelesen.ok, JSON.stringify(gelesen)).toBe(true);
      const { lieferung } = gelesen;
      const pfade = (name) => lieferung.tabellen[name].dateien.map((d) => d.pfad);
      expect(lieferung.tabellen.Personen.storage).toBe('cards');
      expect(pfade('Personen')).toEqual([
        'Personen/Personen.md',
        'Personen/Ada.md',
        'Personen/Alan.md',
        'Personen/Ada.mddl',
      ]);
      expect(lieferung.tabellen.Library.storage).toBe('table');
      expect(pfade('Library')).toEqual(['Library.md', 'Library•part-00002.md', 'Library.mddl']);
      expect(lieferung.tabellen.Library.behaelter.schemaSteps).toHaveLength(5);
      expect(lieferung.steckbrief.text).toContain('db-database:');
      expect(lieferung.dateien.map((d) => d.pfad)).toEqual(['Library Form.md']);
      const v = await erzeugePaketAktualisierung({
        schemaAuftrag: schemaAuftrag(a, ALLE_RECHTE),
      }).vorschau(a.wurzel, { lieferung });
      expect(v.ok, JSON.stringify(v)).toBe(true);
    },
    ZEIT,
  );
});

// --- Tor, Handgriffe des Datenschritts und Übersicht an Attrappen --------------------------

const LIEFERUNG = Object.freeze({ beschreibung: {}, tabellen: {} });

function attrappen() {
  const wurzel = path.join(os.tmpdir(), 'em4me-kanal-attrappe');
  const einlesen = {
    plane: vi.fn(),
    wende: vi.fn(),
    nimmZurueck: vi.fn(async () => ({ ok: true, rueckweg: true })),
    setzeRollen: vi.fn(async () => ({ ok: true, rollen: true })),
    verwirf: vi.fn(async () => ({ ok: true, verworfen: true })),
  };
  const aktualisierung = { vorschau: vi.fn(), wende: vi.fn() };
  const daten = {
    trageDatenNach: vi.fn(async () => ({ ok: true, tabellen: [] })),
    verwirfDaten: vi.fn(async () => ({ ok: true })),
  };
  const lies = vi.fn(async () => ({ ok: true, lieferung: LIEFERUNG }));
  return { a: { wurzel }, einlesen, aktualisierung, daten, lies };
}

function kanalAnAttrappen(t, aktiv = true) {
  return kanal(t.a, {
    aktiv,
    paketEinlesen: t.einlesen,
    paketAktualisierung: t.aktualisierung,
    paketDaten: t.daten,
    liesLieferung: t.lies,
  });
}

describe('Tor und Handgriffe der Aktualisierung (4T-002775)', () => {
  test('AK7: bei geschlossenem Tor antwortet jeder Kanal unavailable, ohne Dialog und ohne Aufruf', async () => {
    const t = attrappen();
    const k = kanalAnAttrappen(t, false);
    k.zustand.quelle = path.join(t.a.wurzel, 'Library.em4db');
    expect([...k.kanaele.keys()].sort()).toEqual([...KANAELE].sort());
    const params = {
      'database:paketImportOpen': {},
      'database:paketImportApply': { vorgang: 'x', signatur: 's', wahl: [] },
      'database:paketImportClose': { vorgang: 'x' },
      'database:paketImportRueckweg': { marke: 7 },
      'database:paketImportFortsetzen': { marke: 7, art: 'daten' },
      'database:paketImportVerwerfen': { marke: 7, art: 'daten' },
    };
    for (const kanalName of KANAELE)
      expect(await k.rufe(kanalName, params[kanalName])).toEqual({
        ok: false,
        code: C.unavailable,
      });
    expect(k.dialog.showOpenDialog).not.toHaveBeenCalled();
    for (const fn of [
      ...Object.values(t.einlesen),
      ...Object.values(t.aktualisierung),
      ...Object.values(t.daten),
      t.lies,
    ])
      expect(fn).not.toHaveBeenCalled();
  });

  test('E3: Fortsetzen und Verwerfen mit art daten rufen den Datenschritt, ein fremder art-Wert ergibt unavailable', async () => {
    const t = attrappen();
    const k = kanalAnAttrappen(t);
    const paketPfad = path.join(t.a.wurzel, 'Library.em4db');

    // Abbrechen im Dialog: nichts gerufen.
    expect(await k.rufe('database:paketImportFortsetzen', { marke: 7, art: 'daten' })).toEqual({
      ok: false,
      canceled: true,
    });
    expect(t.daten.trageDatenNach).not.toHaveBeenCalled();

    k.zustand.quelle = paketPfad;
    expect(await k.rufe('database:paketImportFortsetzen', { marke: 7, art: 'daten' })).toEqual({
      ok: true,
      tabellen: [],
    });
    expect(t.lies).toHaveBeenCalledWith({ paketPfad, wurzel: t.a.wurzel, vorlagenOrdner: null });
    expect(t.daten.trageDatenNach).toHaveBeenCalledWith({
      wurzel: t.a.wurzel,
      vorgang: 7,
      lieferung: LIEFERUNG,
      vorlagenOrdner: null,
    });
    expect(await k.rufe('database:paketImportVerwerfen', { marke: 7, art: 'daten' })).toEqual({
      ok: true,
    });
    expect(t.daten.verwirfDaten).toHaveBeenCalledWith({ wurzel: t.a.wurzel, vorgang: 7 });
    expect(t.einlesen.setzeRollen).not.toHaveBeenCalled();
    expect(t.einlesen.verwirf).not.toHaveBeenCalled();

    // Fremde Werte von `art`, und `daten` am Rückweg, den der Datenschritt nicht kennt.
    const vorher = { nach: 1, verwirf: 1 };
    for (const art of ['einlesen', 'aktualisierung', 'x', 1, null])
      for (const kanalName of ['database:paketImportFortsetzen', 'database:paketImportVerwerfen'])
        expect(await k.rufe(kanalName, { marke: 7, art })).toEqual({
          ok: false,
          code: C.unavailable,
        });
    expect(await k.rufe('database:paketImportRueckweg', { marke: 7, art: 'daten' })).toEqual({
      ok: false,
      code: C.unavailable,
    });
    expect(t.daten.trageDatenNach).toHaveBeenCalledTimes(vorher.nach);
    expect(t.daten.verwirfDaten).toHaveBeenCalledTimes(vorher.verwirf);
    expect(t.einlesen.nimmZurueck).not.toHaveBeenCalled();

    // Ohne `art` bleibt es der Handgriff des Einlesens.
    expect(await k.rufe('database:paketImportVerwerfen', { marke: 7 })).toEqual({
      ok: true,
      verworfen: true,
    });
    expect(t.einlesen.verwirf).toHaveBeenCalledWith({ wurzel: t.a.wurzel, vorgang: 7 });
  });

  test(
    'E4: die Übersicht nennt eine offene Marke des Datenschritts mit der Phase daten',
    async () => {
      const a = await aufbau();
      const marke = {
        vorgang: 12,
        paket: { name: 'Library', kennung: 'k', stand: 4 },
        zeitpunkt: ZEITPUNKT,
        tabellen: [{ name: 'Loans', pfad: 'Loans.md', datensaetze: 1 }],
        laeuft: false,
        unlesbar: false,
      };
      const uebersicht = async (aktiv) => {
        const kanaele = new Map();
        registerDatabaseIpc((k, fn) => kanaele.set(k, fn), {
          areaRootForEvent: () => a.wurzel,
          backlinks: {
            ensureIndexForDemand: () => {},
            datenbankSicht: () => ({
              status: 'ready',
              meta: { wurzel: a.wurzel },
              sicht: a.index.tabellenSicht(a.wurzel).sicht,
            }),
            bufferTextFor: () => null,
          },
          isMarkdownPath: (p) => /\.md$/i.test(p),
          schreibSchnittstelle: { fuehreAuftragAus: vi.fn(), eroeffneNeuanlage: vi.fn() },
          datenbankAktiv: () => aktiv,
          paketEinlesen: a.einlesen,
          paketDaten: { offeneDaten: async () => [marke] },
        });
        return kanaele.get('database:overview')({ sender: { id: 1 } }, {});
      };
      const offen = await uebersicht(true);
      expect(offen.einlesen).toEqual([{ ...marke, phase: 'daten' }]);
      ohneAbsolutenPfad(offen.einlesen);
      expect(await uebersicht(false)).not.toHaveProperty('einlesen');
    },
    ZEIT,
  );
});
