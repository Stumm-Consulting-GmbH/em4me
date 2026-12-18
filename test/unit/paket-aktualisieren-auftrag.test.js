// 4T-002773 (Epic 3E-000269, Entwurf E3, E7, E9, E10, E11): Die Aktualisierung
// eines eingelesenen Pakets als ein Auftrag des Absichts-Protokolls, an echten
// Bereichen im Dateisystem.
//
// Grundlage jedes Falls: ein Bereich, wie ihn das Einlesen der Fassung 1
// hinterlässt. Die Tabelle «Buecher» in der Tabellen-Form und die Tabelle
// «Autoren» in der Kartei-Form tragen ihre Felder mit `origin: package` und die
// Schritte 1 bis 3 mit Kennung und Nummer des Pakets; die Merk-Datei in der
// Fassung 2 trägt je Tabelle die Zuordnung. Darauf läuft die Aktualisierung mit
// echter Sperr-Verwaltung, Klammer, Wiederanlauf und Schema-Auftrag; Abweichungen
// kommen als Nähte (Klammer mit belegter Sperre, liegengebliebener Auftrag,
// ungespeicherte Datei, Änderung von Hand zwischen Lesen und Marke).
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  SCHEMA_CODES,
  OPERATION_DEFINIEREN,
  erzeugeSchemaAuftrag,
} from '../../src/main/database/schema-auftrag.js';
import { erzeugePaketAktualisierung } from '../../src/main/database/paket-aktualisieren.js';
import {
  AKTUALISIEREN_CODES,
  BERICHT_ARTEN,
} from '../../src/main/database/paket-aktualisieren-plan.js';
import { MIGRATION_CODES } from '../../src/main/database/schema-migration-plan.js';
import { EINLESE_CODES } from '../../src/main/database/paket-einlesen-plan.js';
import { trageSchemaSchrittEin } from '../../src/main/database/schema-schritt-eintrag.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import {
  ART_DATENSATZ,
  ART_DEFINITION,
  ART_CHANGE_LOG,
  legeSperreAn,
} from '../../src/main/database/lock-store.js';
import { LAGEN } from '../../src/main/database/record-auftrag-pruefung.js';
import { belegPfadFuer, leseBelegDatei } from '../../src/main/database/change-log.js';
import { deuteDefinitionsBeleg } from '../../src/main/database/definitions-beleg.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { zellTexte } from '../../src/shared/database/record-write.js';
import { DEFAULT_LOCK_FOLDER_NAME } from '../../src/shared/database/lock-folder-name.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { parseTableDefinition } from '../../src/shared/database/table-definition.js';

const KONFIG = { leseKonfig: async () => undefined };
const ALLE_RECHTE = async () => ({ status: 'ready', rolle: null, rechte: {} });
const KENNUNG = 'P-1';
const JETZT = '2026-11-23T10:00:00Z';
const MERK = 'Area_Package.mdda';

let tmpDirs = [];
afterEach(() => {
  for (const dir of tmpDirs)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  tmpDirs = [];
});

const lies = (p) => fs.readFileSync(p, 'utf8');
const schreibe = (p, text) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text, 'utf8');
  return p;
};
const kopie = (w) => JSON.parse(JSON.stringify(w));
const klein = (n) => n.toLowerCase();

// --- Schritte und Behälter -----------------------------------------------------------------

const ADD = (name, type, after) => ({ op: 'addField', field: { name, type }, after });
const RENAME = (from, to) => ({ op: 'renameField', from, to });
const DELETE = (field) => ({ op: 'deleteField', field });

const BUECHER_1 = [ADD('title', 'string', null), ADD('pages', 'number', 'title')];
const AUTOREN_1 = [ADD('name', 'string', null), ADD('born', 'number', 'name')];
// Fassung 2: ein neues Feld hinter `pages`, danach löscht der Ersteller `pages`.
const BUECHER_2 = [...BUECHER_1, ADD('isbn', 'string', 'pages'), DELETE('pages')];
// Fassung 2: ein neues Feld und ein Umbenennen.
const AUTOREN_2 = [...AUTOREN_1, ADD('website', 'string', 'born'), RENAME('born', 'geboren')];

// Ein Schritt auf eine Feld-Liste, wie ihn die Datei danach zeigt.
function wende(felder, s) {
  const neu = felder.map((f) => ({ ...f }));
  const i = (n) => neu.findIndex((f) => klein(f.name) === klein(n));
  if (s.op === 'addField') neu.splice(s.after === null ? 0 : i(s.after) + 1, 0, { ...s.field });
  if (s.op === 'renameField') neu[i(s.from)].name = s.to;
  if (s.op === 'deleteField') neu.splice(i(s.field), 1);
  return neu;
}

const nummeriert = (liste) => liste.map((s, k) => ({ n: k + 1, ...s }));
const BUECHER_ART = { key: 'title' };
const AUTOREN_ART = { storage: 'cards', key: 'name' };
const behaelter = (art, schritte) => ({
  ...art,
  fields: schritte.reduce(wende, []),
  schemaSteps: nummeriert(schritte),
});

// --- Dateien des Bereichs ------------------------------------------------------------------

function feldZeilen(felder) {
  const z = ['  fields:'];
  for (const f of felder) {
    z.push(`    - name: ${f.name}`, `      type: ${f.type}`);
    if (f.origin) z.push(`      origin: ${f.origin}`);
  }
  return z;
}

function schrittZeilen(schritte) {
  const z = ['  schemaSteps:'];
  for (const s of schritte) {
    z.push(`    - n: ${s.n}`, `      op: ${s.op}`);
    if (s.op === 'addField')
      z.push(
        '      field:',
        `        name: ${s.field.name}`,
        `        type: ${s.field.type}`,
        `      after: ${s.after === null ? 'null' : s.after}`,
      );
    if (s.op === 'renameField') z.push(`      from: ${s.from}`, `      to: ${s.to}`);
    if (s.op === 'deleteField') z.push(`      field: ${s.field}`);
    z.push(`      package: ${s.package}`, `      packageStep: ${s.packageStep}`);
  }
  return z;
}

// Die Kopf-Zeilen einer eingelesenen Tabelle: Felder mit Herkunft, Schritte
// mit Kennung und Nummer des Pakets.
function kopfZeilen(art, schritte, mehr = []) {
  const felder = schritte.reduce(wende, []).map((f) => ({ ...f, origin: 'package' }));
  const mitPaket = nummeriert(schritte).map((s) => ({ ...s, package: KENNUNG, packageStep: s.n }));
  return [
    '---',
    'db-table:',
    ...Object.entries(art).map(([k, v]) => `  ${k}: ${v}`),
    ...feldZeilen(felder),
    ...mehr,
    ...schrittZeilen(mitPaket),
    '---',
    '',
  ];
}

function buecher(wurzel, mehr) {
  const zeilen = [...kopfZeilen(BUECHER_ART, BUECHER_1, ['  lastId: 2']), '# Buecher', ''];
  zeilen.push('```perspective-records');
  zeilen.push('|- id="r-00001"', '| Dune', '| 412', '|- id="r-00002"', '| Ubik', '| 202');
  zeilen.push('```', '');
  const text = zeilen.join('\n');
  return schreibe(path.join(wurzel, 'Buecher.md'), mehr ? mehr(text) : text);
}

function autoren(wurzel) {
  const kopf = schreibe(
    path.join(wurzel, 'Autoren', 'Autoren.md'),
    kopfZeilen(AUTOREN_ART, AUTOREN_1).join('\n'),
  );
  const karte = schreibe(
    path.join(wurzel, 'Autoren', 'Lem.md'),
    '---\ndb-record: r-00001\nname: Lem\nborn: 1921\n---\n',
  );
  return { kopf, karte };
}

const DATEIEN = [
  { path: 'Buecher.md', sha256: 'a'.repeat(64) },
  { path: 'Autoren/Autoren.md', sha256: 'b'.repeat(64) },
  { path: 'Autoren/Lem.md', sha256: 'c'.repeat(64) },
];

const paketAngaben = (revision) => ({
  id: KENNUNG,
  revision,
  name: 'Bibliothek',
  version: `${revision}.0`,
  created: '2026-11-01T10:00:00Z',
  program: { name: 'EM4me', version: '1.161.1' },
});

// Die Zuordnung einer Tabelle, wie das Einlesen sie anlegt.
function merkTabelle(storage, art, schritte) {
  const definition = behaelter(art, schritte);
  return {
    storage,
    definition,
    localStep: schritte.length,
    fields: definition.fields.map((f, k) => ({
      row: k + 1,
      package: f.name,
      local: f.name,
      state: 'linked',
      touched: [],
    })),
    orderTouched: false,
    declined: [],
  };
}

const MERK_TABELLEN = {
  Buecher: merkTabelle('table', BUECHER_ART, BUECHER_1),
  Autoren: merkTabelle('cards', AUTOREN_ART, AUTOREN_1),
};

function merkDatei(wurzel, mehr = {}) {
  const inhalt = {
    schemaVersion: 2,
    package: paketAngaben(1),
    importedAt: '2026-11-02T10:00:00Z',
    transaction: '1',
    files: DATEIEN,
    tables: kopie(MERK_TABELLEN),
    ...mehr,
  };
  return schreibe(path.join(wurzel, MERK), `${JSON.stringify(inhalt, null, 2)}\n`);
}

// Ein Bereich nach dem Einlesen der Fassung 1 mit beiden Tabellen.
function eingelesen() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-aktualisieren-'));
  tmpDirs.push(wurzel);
  const b = buecher(wurzel);
  const a = autoren(wurzel);
  const merk = merkDatei(wurzel);
  return { wurzel, buecher: b, autoren: a.kopf, karte: a.karte, merk };
}

function lieferung({ revision = 2, buecher = BUECHER_2, autoren = AUTOREN_2, mehr = {} } = {}) {
  const tabellen = {};
  if (buecher) tabellen.Buecher = { storage: 'table', behaelter: behaelter(BUECHER_ART, buecher) };
  if (autoren) tabellen.Autoren = { storage: 'cards', behaelter: behaelter(AUTOREN_ART, autoren) };
  return {
    beschreibung: { ...paketAngaben(revision), files: kopie(DATEIEN) },
    tabellen: { ...tabellen, ...mehr },
  };
}

// --- Strecke --------------------------------------------------------------------------------

function sicht(wurzel) {
  const pfade = fs
    .readdirSync(wurzel, { recursive: true })
    .map(String)
    .filter((n) => n.endsWith('.md'))
    .map((n) => path.join(wurzel, n));
  const marke = (p) => (lies(p).includes('db-table:') ? ['table'] : []);
  return {
    files: new Map(pfade.map((p) => [p, {}])),
    dbKindsPerFile: new Map(pfade.map((p) => [p, marke(p)])),
  };
}

function strecke(wurzel, { deps = {}, klammer, anteile } = {}) {
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  const echt = erzeugeAbsichtsProtokoll({ sperrVerwaltung: verwaltung, ...KONFIG });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (v) => echt.laeuft(v),
  });
  const schema = erzeugeSchemaAuftrag({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: klammer ? klammer(echt) : echt,
    wiederanlauf,
    erweiterungAktiv: () => true,
    rechteFuer: ALLE_RECHTE,
    ungespeichert: () => false,
    tabellenSicht: () => ({ status: 'ready', sicht: sicht(wurzel) }),
    trageSchrittEin: trageSchemaSchrittEin,
    jetzt: () => JETZT,
    herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
    warteAbstaende: [],
    ...deps,
  });
  return erzeugePaketAktualisierung({ schemaAuftrag: schema, anteile });
}

// Vorschau und Anwenden mit ihrer Signatur.
async function aktualisiere(b, l, optionen = {}) {
  const a = strecke(b.wurzel, optionen);
  const v = await a.vorschau(b.wurzel, { lieferung: l });
  expect(v.ok, JSON.stringify(v)).toBe(true);
  return { vorschau: v, ergebnis: await a.wende(b.wurzel, { lieferung: l, signatur: v.signatur }) };
}

function sperrDateien(wurzel) {
  try {
    return fs
      .readdirSync(path.join(wurzel, DEFAULT_LOCK_FOLDER_NAME))
      .filter((n) => n.endsWith('.lock'));
  } catch {
    return [];
  }
}

async function fremdeSperre(wurzel, gegenstand) {
  const angelegt = await legeSperreAn(
    wurzel,
    gegenstand,
    { marke: 'fremd', pid: 999999 },
    {
      ...KONFIG,
      herkunft: () => ({ benutzer: 'bert', rechner: 'FREMD-PC' }),
      jetzt: () => new Date().toISOString().slice(0, 19) + 'Z',
    },
  );
  expect(angelegt.gehalten).toBe(true);
}

const definitionVon = (text) => parseTableDefinition(extractFrontmatter(text).data);
const herkunftJeFeld = (text) => definitionVon(text).fields.map((f) => [f.name, f.origin]);

async function werte(pfad) {
  const bestand = await leseTabellenBestand(fs.promises, pfad, pfad);
  expect(bestand.ok).toBe(true);
  const namen = bestand.fields.map((f) => f.name);
  const ergebnis = {};
  for (const datei of bestand.dateien)
    for (const [id, r] of datei.records) {
      const texte = zellTexte(r);
      ergebnis[id] = Object.fromEntries(namen.map((n, i) => [n, (texte[i] || '').trim()]));
    }
  return ergebnis;
}

async function belegeVon(pfad) {
  if (!fs.existsSync(belegPfadFuer(pfad))) return [];
  return (await leseBelegDatei(pfad)).belege.map(deuteDefinitionsBeleg);
}

// Die Dateien, die eine Aktualisierung schreiben kann, mit ihrem Inhalt.
function dateienVon(b) {
  const pfade = [b.buecher, b.autoren, b.karte, b.merk];
  return {
    texte: pfade.map(lies),
    belege: pfade.map((p) => fs.existsSync(belegPfadFuer(p))),
  };
}

// Jede Datei des Bereichs mit ihrem Inhalt, die Dateien im Sperr-Ordner
// eingeschlossen; Ordner selbst zählen nicht.
function bereichsStand(wurzel) {
  return fs
    .readdirSync(wurzel, { recursive: true })
    .map(String)
    .filter((n) => fs.statSync(path.join(wurzel, n)).isFile())
    .sort()
    .map((n) => [n, lies(path.join(wurzel, n))]);
}

// --- Fälle ----------------------------------------------------------------------------------

describe('Aktualisierung als ein Auftrag: beide Ablage-Formen (E7, E9, AK2)', () => {
  it('wendet die Schritte in der Tabellen-Form an, setzt und entfernt die Herkunft je mit eigenem Beleg', async () => {
    const b = eingelesen();
    const l = lieferung({ autoren: AUTOREN_1 });
    const { vorschau, ergebnis } = await aktualisiere(b, l);
    expect(vorschau.tabellen.Buecher.schritte).toHaveLength(1);
    expect(vorschau.tabellen.Buecher.schritte[0]).toMatchObject({
      op: 'addField',
      field: { name: 'isbn', type: 'string' },
      after: 'pages',
      package: KENNUNG,
      packageStep: 3,
    });
    expect(vorschau.tabellen.Buecher.herkunftEntfernen).toEqual(['pages']);

    expect(ergebnis, JSON.stringify(ergebnis)).toMatchObject({
      ok: true,
      angewandt: {
        Buecher: { angewandt: [3], herkunft: { gesetzt: ['isbn'], entfernt: ['pages'] } },
      },
    });
    const text = lies(b.buecher);
    expect(herkunftJeFeld(text)).toEqual([
      ['title', 'package'],
      ['pages', undefined],
      ['isbn', 'package'],
    ]);
    // E7: Der Schritt trägt Kennung und Nummer des Pakets, sein Feld keine Herkunft.
    const schritt = definitionVon(text).schemaSteps[2];
    expect(schritt).toMatchObject({ n: 3, op: 'addField', package: KENNUNG, packageStep: 3 });
    expect(schritt.field).not.toHaveProperty('origin');
    // Die Werte des vom Ersteller gelöschten Feldes bleiben beim Empfänger.
    expect(await werte(b.buecher)).toEqual({
      'r-00001': { title: 'Dune', pages: '412', isbn: '' },
      'r-00002': { title: 'Ubik', pages: '202', isbn: '' },
    });
    // Je Schritt ein Beleg, je geänderter Herkunft einer, alle unter einem Vorgang.
    const belege = await belegeVon(b.buecher);
    expect(belege.map((x) => x.schritt)).toEqual([3, null, null]);
    expect(new Set(belege.map((x) => x.vorgang))).toEqual(new Set([String(ergebnis.vorgang)]));
    // Die Tabelle ohne Änderung bleibt unberührt.
    expect(fs.existsSync(belegPfadFuer(b.autoren))).toBe(false);
    expect(sperrDateien(b.wurzel)).toEqual([]);
  });

  it('wendet die Schritte in der Kartei-Form an und zieht die Karteikarte beim Umbenennen mit', async () => {
    const b = eingelesen();
    const { ergebnis } = await aktualisiere(b, lieferung({ buecher: BUECHER_1 }));
    expect(ergebnis, JSON.stringify(ergebnis)).toMatchObject({
      ok: true,
      angewandt: {
        Autoren: { angewandt: [3, 4], herkunft: { gesetzt: ['website'], entfernt: [] } },
      },
    });
    const text = lies(b.autoren);
    expect(herkunftJeFeld(text)).toEqual([
      ['name', 'package'],
      ['geboren', 'package'],
      ['website', 'package'],
    ]);
    expect(text).toContain('storage: cards');
    expect(lies(b.karte)).toContain('geboren: 1921\n');
    expect(lies(b.karte)).not.toContain('born:');
    const belege = await belegeVon(b.autoren);
    expect(belege.map((x) => x.schritt)).toEqual([3, 4, null]);
  });

  it('wechselt die Ablage-Form nie und nennt die Abweichung im Bericht (E10)', async () => {
    const b = eingelesen();
    const l = lieferung({ autoren: AUTOREN_1 });
    l.tabellen.Buecher.storage = 'cards';
    const { vorschau, ergebnis } = await aktualisiere(b, l);
    const abweichung = {
      art: BERICHT_ARTEN.ablageAbweichend,
      empfaenger: 'table',
      paket: 'cards',
    };
    expect(vorschau.tabellen.Buecher.bericht).toContainEqual(abweichung);
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.tabellen.Buecher.bericht).toContainEqual(abweichung);
    expect(lies(b.buecher)).not.toContain('storage: cards');
    expect(Object.keys(await werte(b.buecher))).toEqual(['r-00001', 'r-00002']);
    // Die Merk-Datei behält die gesehene Ablage-Form.
    expect(JSON.parse(lies(b.merk)).tables.Buecher.storage).toBe('table');
  });
});

describe('Aktualisierung als ein Auftrag: Merk-Datei (E3)', () => {
  it('schreibt die neue Merk-Datei mit Fassung, Dateien, Vorgang und Zuordnung', async () => {
    const b = eingelesen();
    const l = lieferung();
    const { ergebnis } = await aktualisiere(b, l);
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    const merk = JSON.parse(lies(b.merk));
    expect(merk).toMatchObject({
      schemaVersion: 3,
      package: { id: KENNUNG, revision: 2, version: '2.0' },
      importedAt: JETZT,
      transaction: String(ergebnis.vorgang),
    });
    expect(merk.files).toEqual(DATEIEN);
    expect(merk.tables.Buecher).toMatchObject({
      storage: 'table',
      definition: l.tabellen.Buecher.behaelter,
      localStep: 3,
    });
    expect(merk.tables.Autoren).toMatchObject({
      storage: 'cards',
      definition: l.tabellen.Autoren.behaelter,
      localStep: 4,
    });
    const zeilen = merk.tables.Buecher.fields.map((z) => [z.package, z.local, z.state]);
    expect(zeilen).toContainEqual(['isbn', 'isbn', 'linked']);
    expect(zeilen.map((z) => z[0])).not.toContain('pages');
  });

  it('führt entfernte Tabellen allein mit Namen und schreibt sie nicht (E10)', async () => {
    const b = eingelesen();
    const vorher = dateienVon(b);
    const l = lieferung({ buecher: BUECHER_1, autoren: null });
    const { vorschau, ergebnis } = await aktualisiere(b, l);
    expect(vorschau).toMatchObject({ neueTabellen: [], entfernteTabellen: ['Autoren'] });
    expect(ergebnis).toMatchObject({ ok: true, neueTabellen: [], entfernteTabellen: ['Autoren'] });
    const nachher = dateienVon(b);
    expect(nachher.texte.slice(0, 3)).toEqual(vorher.texte.slice(0, 3));
    expect(nachher.belege).toEqual([false, false, false, false]);
    const merk = JSON.parse(lies(b.merk));
    const path = 'Autoren/Autoren.md';
    expect(merk.tables.Autoren).toEqual({ ...MERK_TABELLEN.Autoren, path });
  });

  // Befund des Zweitblicks vom 2026-12-13: Der Ort einer Tabelle steht in ihrem
  // Merk-Eintrag; die Datei-Liste der letzten Lieferung nennt ihn nicht immer.
  const mitDateien = (angaben, wandle) => {
    const l = lieferung({ buecher: BUECHER_1, autoren: AUTOREN_1, ...angaben });
    l.beschreibung.files = wandle(l.beschreibung.files);
    return l;
  };
  const ohne = (d) => d.filter((f) => !f.path.startsWith('Autoren/'));
  const verschoben = (d) => d.map((f) => ({ ...f, path: f.path.replace('Autoren/', 'Neu/') }));
  const maske = (d) => [...d, { path: 'Masken/Buecher.md', sha256: 'd'.repeat(64) }];
  const gleich = (d) => d;
  it.each([
    ['entfernter Tabelle', { autoren: null }, ohne, { autoren: null, buecher: BUECHER_2 }, ohne],
    ['wieder gelieferter Tabelle', { autoren: null }, ohne, { autoren: AUTOREN_2 }, gleich],
    ['verschobener Tabellen-Datei', {}, verschoben, { autoren: AUTOREN_2 }, verschoben],
    ['Maske gleichen Namens', {}, maske, { buecher: BUECHER_2 }, maske],
  ])('nimmt nach %s auch die nächste Fassung an', async (_fall, erste, d1, zweite, d2) => {
    const b = eingelesen();
    expect((await aktualisiere(b, mitDateien(erste, d1))).ergebnis.ok).toBe(true);
    const datei = zweite.buecher ? b.buecher : b.autoren;
    const vorher = lies(datei);
    const { ergebnis } = await aktualisiere(b, mitDateien({ ...zweite, revision: 3 }, d2));
    expect(ergebnis).toMatchObject({ ok: true, fehlendeTabellen: [], neueTabellen: [] });
    expect(lies(datei)).not.toBe(vorher);
    expect(JSON.parse(lies(b.merk)).tables.Autoren.path).toBe('Autoren/Autoren.md');
  });

  // 4T-002929 (E1): Seit eine neue Tabelle angelegt wird, braucht sie ihre Dateien.
  it('weist eine neue Tabelle ohne ihre Dateien ab und schreibt nichts', async () => {
    const b = eingelesen();
    const vorher = dateienVon(b);
    const neu = { storage: 'table', behaelter: behaelter(BUECHER_ART, BUECHER_1) };
    const l = lieferung({ buecher: BUECHER_1, mehr: { Verlage: neu } });
    const a = strecke(b.wurzel);
    const erwartet = {
      ok: false,
      code: 'aktualisierungNeueTabelleOhneDateien',
      tabelle: 'Verlage',
    };
    expect(await a.vorschau(b.wurzel, { lieferung: l })).toMatchObject(erwartet);
    expect(await a.wende(b.wurzel, { lieferung: l, signatur: 'x' })).toMatchObject(erwartet);
    expect(dateienVon(b)).toEqual(vorher);
    expect(fs.existsSync(path.join(b.wurzel, 'Verlage.md'))).toBe(false);
  });

  it('reicht die gesehene Merk-Datei an die Naht der Anteile und übernimmt deren Einträge', async () => {
    const b = eingelesen();
    const gesehen = [];
    const eintrag = { storage: 'table', definition: null, localStep: 0, fields: [] };
    const anteile = async (k) => {
      gesehen.push(k.merk.paket.revision);
      return { ok: true, merkTabellen: { Verlage: eintrag, Autoren: null } };
    };
    const { ergebnis } = await aktualisiere(b, lieferung({ autoren: AUTOREN_1 }), { anteile });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(gesehen).toEqual([1]);
    const merk = JSON.parse(lies(b.merk));
    expect(merk.tables.Verlage).toEqual(eintrag);
    expect(merk.tables).not.toHaveProperty('Autoren');
  });
});

describe('Aktualisierung als ein Auftrag: ganz oder gar nicht (E9)', () => {
  it('ändert beide Tabellen unter einem Vorgang', async () => {
    const b = eingelesen();
    const { ergebnis } = await aktualisiere(b, lieferung());
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    const vorgaenge = [...(await belegeVon(b.buecher)), ...(await belegeVon(b.autoren))].map(
      (x) => x.vorgang,
    );
    expect(vorgaenge).toHaveLength(6);
    expect(new Set(vorgaenge)).toEqual(new Set([String(ergebnis.vorgang)]));
  });

  it('schreibt keine Tabelle, wenn eine andere zwischen Lesen und Marke von Hand geändert wurde', async () => {
    const b = eingelesen();
    const vonHand = lies(b.autoren).replace('db-table:', 'titel: von Hand\ndb-table:');
    let getan = false;
    const ungespeichert = () => {
      if (!getan) schreibe(b.autoren, vonHand);
      getan = true;
      return false;
    };
    const vorher = dateienVon(b);
    const { ergebnis } = await aktualisiere(b, lieferung(), { deps: { ungespeichert } });
    expect(ergebnis.code).toBe(LAGEN.schreibenFehlgeschlagen);
    expect(ergebnis.lagen[0]).toMatchObject({ datei: b.autoren, grund: 'conflict' });
    const nachher = dateienVon(b);
    expect(nachher.texte[0]).toBe(vorher.texte[0]);
    expect(nachher.texte[1]).toBe(vonHand);
    expect(nachher.texte.slice(2)).toEqual(vorher.texte.slice(2));
    expect(nachher.belege).toEqual([false, false, false, false]);
    expect(sperrDateien(b.wurzel)).toEqual([]);
  });
});

describe('Aktualisierung als ein Auftrag: Abweisungen (E9)', () => {
  it('weist bei ausgeschalteter Erweiterung ab und schreibt nichts', async () => {
    const b = eingelesen();
    const vorher = bereichsStand(b.wurzel);
    const a = strecke(b.wurzel, { deps: { erweiterungAktiv: () => false } });
    const aus = { ok: false, code: SCHEMA_CODES.erweiterungAus };
    expect(await a.vorschau(b.wurzel, { lieferung: lieferung() })).toMatchObject(aus);
    expect(await a.wende(b.wurzel, { lieferung: lieferung(), signatur: 'x' })).toMatchObject(aus);
    expect(bereichsStand(b.wurzel)).toEqual(vorher);
  });

  it('weist mit standGeaendert ab, wenn die Merk-Datei seit der Vorschau geändert wurde', async () => {
    const b = eingelesen();
    const l = lieferung();
    const a = strecke(b.wurzel);
    const v = await a.vorschau(b.wurzel, { lieferung: l });
    expect(v.ok).toBe(true);
    schreibe(b.merk, lies(b.merk).replace('"transaction": "1"', '"transaction": "7"'));
    const vorher = dateienVon(b);
    expect(await a.wende(b.wurzel, { lieferung: l, signatur: v.signatur })).toMatchObject({
      ok: false,
      code: EINLESE_CODES.standGeaendert,
    });
    expect(dateienVon(b)).toEqual(vorher);
  });

  it('weist ab, wenn die Merk-Datei zwischen Lesen und Marke geändert wurde', async () => {
    const b = eingelesen();
    const vonHand = lies(b.merk).replace('"transaction": "1"', '"transaction": "8"');
    let getan = false;
    const ungespeichert = () => {
      if (!getan) schreibe(b.merk, vonHand);
      getan = true;
      return false;
    };
    const vorher = dateienVon(b);
    const { ergebnis } = await aktualisiere(b, lieferung(), { deps: { ungespeichert } });
    expect(ergebnis.code).toBe(LAGEN.schreibenFehlgeschlagen);
    expect(ergebnis.lagen[0]).toMatchObject({ datei: b.merk, grund: 'conflict' });
    expect(dateienVon(b).texte).toEqual([...vorher.texte.slice(0, 3), vonHand]);
    expect(dateienVon(b).belege).toEqual([false, false, false, false]);
  });

  it('weist ab, solange ein Datensatz einer geänderten Tabelle gesperrt ist', async () => {
    const b = eingelesen();
    await fremdeSperre(b.wurzel, { art: ART_DATENSATZ, tabelle: 'Buecher.md', id: 'r-00002' });
    const vorher = dateienVon(b);
    const { ergebnis } = await aktualisiere(b, lieferung());
    expect(ergebnis).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.datensatzGesperrt,
      konflikt: { benutzer: 'bert', rechner: 'FREMD-PC' },
    });
    expect(dateienVon(b)).toEqual(vorher);
  });

  it('weist ab, solange ein liegengebliebener Auftrag eine Tabelle nennt', async () => {
    const b = eingelesen();
    const wiederanlauf = {
      raeumeAuf: async () => ({
        ok: true,
        ergebnisse: [{ lage: 'unvollstaendig', vorgang: 9, tabellen: ['Autoren/Autoren.md'] }],
      }),
    };
    const vorher = dateienVon(b);
    const { ergebnis } = await aktualisiere(b, lieferung(), { deps: { wiederanlauf } });
    expect(ergebnis).toMatchObject({ ok: false, code: SCHEMA_CODES.haengt, vorgang: 9 });
    expect(dateienVon(b)).toEqual(vorher);
  });

  it('weist ab, wenn eine Datei des Plans ungespeicherte Änderungen trägt, auch die Merk-Datei', async () => {
    const b = eingelesen();
    const ungespeichert = (p) => path.basename(p) === MERK;
    const vorher = dateienVon(b);
    const { ergebnis } = await aktualisiere(b, lieferung(), { deps: { ungespeichert } });
    expect(ergebnis).toMatchObject({ ok: false, code: SCHEMA_CODES.ungespeichert });
    expect(ergebnis.dateien.map((p) => path.basename(p))).toEqual([MERK]);
    expect(dateienVon(b)).toEqual(vorher);
  });

  // 3E-000269 (Review): Die Aktualisierung ändert den Steckbrief der Datenbank
  // und verlangt «Definition ändern» an jeder Tabelle, auch an einer, die sie
  // selbst nicht ändert. Hier ändert sie allein «Buecher»; die Rolle darf nur
  // dort die Definition ändern, an «Autoren» nicht.
  it('weist ab, wenn die Rolle «Definition ändern» nur an der geänderten Tabelle hat', async () => {
    const b = eingelesen();
    const l = lieferung({ autoren: AUTOREN_1 });
    const nurBuecher = async () => ({
      status: 'ready',
      rolle: 'pflege',
      rechte: {
        Buecher: { [OPERATION_DEFINIEREN]: true },
        Autoren: { [OPERATION_DEFINIEREN]: false },
      },
    });
    const frei = await strecke(b.wurzel).vorschau(b.wurzel, { lieferung: l });
    expect(frei.ok, JSON.stringify(frei)).toBe(true);
    expect(frei.tabellen.Autoren.schritte).toEqual([]);
    expect(frei.tabellen.Autoren.herkunftEntfernen).toEqual([]);
    const vorher = bereichsStand(b.wurzel);
    const abgewiesen = {
      ok: false,
      code: SCHEMA_CODES.nichtErlaubt,
      tabelle: 'Autoren',
      rolle: 'pflege',
    };
    const eng = strecke(b.wurzel, { deps: { rechteFuer: nurBuecher } });
    expect(await eng.vorschau(b.wurzel, { lieferung: l })).toMatchObject(abgewiesen);
    expect(await eng.wende(b.wurzel, { lieferung: l, signatur: frei.signatur })).toMatchObject(
      abgewiesen,
    );
    expect(bereichsStand(b.wurzel)).toEqual(vorher);
  });

  // 3E-000269 (Review Runde 2): Die Erlaubnis gilt auch an einer Tabelle des
  // Bereichs, die nicht aus dem Paket stammt und deshalb nicht in der Merk-Datei
  // steht. Hier legt der Empfänger «Notizen» selbst an; die Rolle darf die
  // Definition an beiden Tabellen des Pakets ändern, an «Notizen» nicht.
  it('weist ab, wenn der Rolle «Definition ändern» an einer eigenen Tabelle außerhalb des Pakets fehlt', async () => {
    const b = eingelesen();
    schreibe(
      path.join(b.wurzel, 'Notizen.md'),
      [
        '---',
        'db-table:',
        '  key: text',
        '  fields:',
        '    - name: text',
        '      type: string',
        '---',
        '',
        '# Notizen',
        '',
      ].join('\n'),
    );
    const l = lieferung();
    const ohneNotizen = async () => ({
      status: 'ready',
      rolle: 'pflege',
      rechte: {
        Buecher: { [OPERATION_DEFINIEREN]: true },
        Autoren: { [OPERATION_DEFINIEREN]: true },
        Notizen: { [OPERATION_DEFINIEREN]: false },
      },
    });
    const frei = await strecke(b.wurzel).vorschau(b.wurzel, { lieferung: l });
    expect(frei.ok, JSON.stringify(frei)).toBe(true);
    const vorher = bereichsStand(b.wurzel);
    const abgewiesen = {
      ok: false,
      code: SCHEMA_CODES.nichtErlaubt,
      tabelle: 'Notizen',
      rolle: 'pflege',
    };
    const eng = strecke(b.wurzel, { deps: { rechteFuer: ohneNotizen } });
    expect(await eng.vorschau(b.wurzel, { lieferung: l })).toMatchObject(abgewiesen);
    expect(await eng.wende(b.wurzel, { lieferung: l, signatur: frei.signatur })).toMatchObject(
      abgewiesen,
    );
    expect(bereichsStand(b.wurzel)).toEqual(vorher);
  });
});

describe('Aktualisierung als ein Auftrag: Sperren (E9)', () => {
  // Eine Klammer, die beim ersten Versuch eine belegte Sperre meldet.
  function belegtBeimErsten(art, aufrufe) {
    return (echt) => ({
      laeuft: (v) => echt.laeuft(v),
      fuehreAuftragDurch: async (auftrag) => {
        aufrufe.push(auftrag.sperren);
        if (aufrufe.length > 1 && art === ART_CHANGE_LOG) return echt.fuehreAuftragDurch(auftrag);
        return {
          ok: true,
          nichtGenommen: true,
          gegenstand: { art, tabelle: 'Buecher.md' },
          konflikt: { benutzer: 'bert', rechner: 'FREMD-PC', zeitpunkt: JETZT },
        };
      },
    });
  }

  it('sperrt Definition und Beleg-Datei jeder Tabelle der Merk-Datei, auch der ohne Änderung', async () => {
    const b = eingelesen();
    const aufrufe = [];
    const { ergebnis } = await aktualisiere(b, lieferung({ autoren: AUTOREN_1 }), {
      klammer: belegtBeimErsten(ART_CHANGE_LOG, aufrufe),
      deps: { warteAbstaende: [1] },
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(aufrufe[0]).toHaveLength(4);
    expect(aufrufe[0]).toEqual(
      expect.arrayContaining([
        { art: ART_DEFINITION, tabelle: 'Buecher.md' },
        { art: ART_CHANGE_LOG, tabelle: 'Buecher.md' },
        { art: ART_DEFINITION, tabelle: 'Autoren/Autoren.md' },
        { art: ART_CHANGE_LOG, tabelle: 'Autoren/Autoren.md' },
      ]),
    );
  });

  it('wartet an einer belegten Beleg-Sperre in den Abständen des Schema-Auftrags', async () => {
    const b = eingelesen();
    const aufrufe = [];
    const { ergebnis } = await aktualisiere(b, lieferung(), {
      klammer: belegtBeimErsten(ART_CHANGE_LOG, aufrufe),
      deps: { warteAbstaende: [1, 1] },
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(aufrufe).toHaveLength(2);
  });

  it('wartet nicht an einer belegten Definitions-Sperre und schreibt nichts', async () => {
    const b = eingelesen();
    const aufrufe = [];
    const vorher = dateienVon(b);
    const { ergebnis } = await aktualisiere(b, lieferung(), {
      klammer: belegtBeimErsten(ART_DEFINITION, aufrufe),
      deps: { warteAbstaende: [1, 1] },
    });
    expect(ergebnis).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.gesperrt,
      konflikt: { benutzer: 'bert', rechner: 'FREMD-PC' },
    });
    expect(aufrufe).toHaveLength(1);
    expect(dateienVon(b)).toEqual(vorher);
  });
});

describe('Aktualisierung als ein Auftrag: Halt vor dem Schreiben (E11)', () => {
  const FAELLE = [
    ['aktualisierungNichtNeuer', AKTUALISIEREN_CODES.nichtNeuer, () => lieferung({ revision: 1 })],
    [
      'aktualisierungFremdesPaket',
      AKTUALISIEREN_CODES.fremdesPaket,
      () => {
        const l = lieferung();
        l.beschreibung.id = 'P-2';
        return l;
      },
    ],
    [
      'aktualisierungPaketKuerzer',
      AKTUALISIEREN_CODES.paketKuerzer,
      () => lieferung({ buecher: BUECHER_1.slice(0, 1) }),
    ],
    [
      'aktualisierungGeschichteAbweichend',
      AKTUALISIEREN_CODES.geschichteAbweichend,
      () => lieferung({ buecher: [ADD('title', 'number', null), ...BUECHER_2.slice(1)] }),
    ],
  ];

  it.each(FAELLE)('%s hält, bevor etwas geschrieben ist', async (_name, code, l) => {
    const b = eingelesen();
    const vorher = bereichsStand(b.wurzel);
    const a = strecke(b.wurzel);
    expect(await a.vorschau(b.wurzel, { lieferung: l() })).toMatchObject({ ok: false, code });
    expect(await a.wende(b.wurzel, { lieferung: l(), signatur: 'x' })).toMatchObject({
      ok: false,
      code,
    });
    expect(bereichsStand(b.wurzel)).toEqual(vorher);
  });

  it('aktualisierungOhneZuordnung hält bei einer Merk-Datei der Fassung 1', async () => {
    const b = eingelesen();
    merkDatei(b.wurzel, { schemaVersion: 1, tables: undefined });
    const vorher = bereichsStand(b.wurzel);
    const ergebnis = await strecke(b.wurzel).wende(b.wurzel, {
      lieferung: lieferung(),
      signatur: 'x',
    });
    expect(ergebnis).toMatchObject({ ok: false, code: AKTUALISIEREN_CODES.ohneZuordnung });
    expect(bereichsStand(b.wurzel)).toEqual(vorher);
  });

  it('migrationZielUnlesbar hält bei einer fehlerhaften Schritt-Liste des Empfängers', async () => {
    const b = eingelesen();
    buecher(b.wurzel, (text) => text.replace('    - n: 1\n', '    - n: 5\n'));
    const vorher = bereichsStand(b.wurzel);
    const ergebnis = await strecke(b.wurzel).wende(b.wurzel, {
      lieferung: lieferung(),
      signatur: 'x',
    });
    expect(ergebnis).toMatchObject({
      ok: false,
      code: MIGRATION_CODES.zielUnlesbar,
      tabelle: 'Buecher',
    });
    expect(bereichsStand(b.wurzel)).toEqual(vorher);
  });

  // AK8, Gegenlesen vom 2026-11-25: Der Halt entsteht am echten Weg im
  // Migrations-Weg, wenn sich der neue Schritt nicht eintragen lässt; eine
  // Schritt-Liste in Fluss-Schreibweise trifft das Eintragen nicht. Die
  // Signatur stammt aus der Vorschau vor dem Umschreiben: Die gelesene
  // Definition ist in beiden Schreibweisen dieselbe, die Signatur also auch.
  it('migrationEintragAbweichend hält in Vorschau und Anwenden, wenn sich der Schritt nicht eintragen lässt', async () => {
    const fluss = nummeriert(BUECHER_1)
      .map((s) => {
        const nach = s.after === null ? 'null' : s.after;
        const feld = `{name: ${s.field.name}, type: ${s.field.type}}`;
        return `{n: ${s.n}, op: ${s.op}, field: ${feld}, after: ${nach}, package: ${KENNUNG}, packageStep: ${s.n}}`;
      })
      .join(', ');
    const b = eingelesen();
    const a = strecke(b.wurzel);
    const { signatur } = await a.vorschau(b.wurzel, { lieferung: lieferung() });
    expect(signatur).toEqual(expect.any(String));
    buecher(b.wurzel, (text) =>
      text.replace(/ {2}schemaSteps:\n[\s\S]*?(?=---)/, `  schemaSteps: [${fluss}]\n`),
    );
    const vorher = bereichsStand(b.wurzel);
    const halt = { ok: false, code: MIGRATION_CODES.eintragAbweichend, tabelle: 'Buecher' };
    expect(await a.vorschau(b.wurzel, { lieferung: lieferung() })).toMatchObject(halt);
    expect(await a.wende(b.wurzel, { lieferung: lieferung(), signatur })).toMatchObject(halt);
    expect(bereichsStand(b.wurzel)).toEqual(vorher);
  });
});
