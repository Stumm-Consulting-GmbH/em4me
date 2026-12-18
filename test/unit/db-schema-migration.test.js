// 4T-002541 (Epic 3E-000267, F11 A, F10 A, F13 A, S1, S7; M1 bis M8): Der
// Migrations-Weg — die Schema-Schritte einer Kopie, angewandt auf eine ältere
// Kopie derselben Tabelle, in beiden Ablage-Formen.
//
// **Zwei Kopien je Ablage-Form** in zwei Bereichen am echten Dateisystem: Auf der
// neueren (Quelle) laufen die Arten über den echten Schema-Auftrag mit echter
// Sperr-Verwaltung, Klammer, Wiederanlauf und Schritt-Eintrag; die ältere (Ziel)
// trägt eigene Datensätze. Danach werden die Schritte der Quelle auf das Ziel
// angewandt und Definition, Schritt-Liste, Werte je Feld und Belege verglichen.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { SCHEMA_CODES, erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import {
  MIGRATION_CODES,
  erzeugeSchemaMigration,
} from '../../src/main/database/schema-migration.js';
import { GRUND_CODES } from '../../src/main/database/schema-migration-plan.js';
import { PLAN_CODES } from '../../src/main/database/schema-auftrag-plan.js';
import {
  trageSchemaSchrittEin,
  trageSchemaSchritteEin,
} from '../../src/main/database/schema-schritt-eintrag.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { ART_DATENSATZ, legeSperreAn } from '../../src/main/database/lock-store.js';
import { belegPfadFuer, leseBelegDatei } from '../../src/main/database/change-log.js';
import { deuteDefinitionsBeleg } from '../../src/main/database/definitions-beleg.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { stabil } from '../../src/main/database/definitions-schutz.js';
import { zellTexte } from '../../src/shared/database/record-write.js';
import { DEFAULT_LOCK_FOLDER_NAME } from '../../src/shared/database/lock-folder-name.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { parseTableDefinition } from '../../src/shared/database/table-definition.js';
import { erkenneTextAenderungen } from '../../src/main/database/schema-text-erkennung.js';
import { planeZerlegung } from '../../src/shared/document-split.js';
import { teilungsOptionen } from '../../src/main/documents/teilungs-optionen.js';

const KONFIG = { leseKonfig: async () => undefined };
const ALLE_RECHTE = async () => ({ status: 'ready', rolle: null, rechte: {} });

let tmpDirs = [];
afterEach(() => {
  for (const dir of tmpDirs)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  tmpDirs = [];
});

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schema-migration-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

const lies = (p) => fs.readFileSync(p, 'utf8');
const schreibe = (p, text) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text, 'utf8');
  return p;
};

// Die Sicht des Bereichs (Muster `db-schema-text-ausfuehrung.test.js`).
function sicht(wurzel) {
  const pfade = fs
    .readdirSync(wurzel, { recursive: true })
    .filter((n) => n.endsWith('.md'))
    .map((n) => path.join(wurzel, n));
  const marke = (p) => (lies(p).includes('db-table:') ? ['table'] : []);
  return {
    files: new Map(pfade.map((p) => [p, {}])),
    dbKindsPerFile: new Map(pfade.map((p) => [p, marke(p)])),
  };
}

function strecke(wurzel, deps = {}) {
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  const klammer = erzeugeAbsichtsProtokoll({ sperrVerwaltung: verwaltung, ...KONFIG });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (v) => klammer.laeuft(v),
  });
  const schema = erzeugeSchemaAuftrag({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: klammer,
    wiederanlauf,
    erweiterungAktiv: () => true,
    rechteFuer: ALLE_RECHTE,
    ungespeichert: () => false,
    tabellenSicht: () => ({ status: 'ready', sicht: sicht(wurzel) }),
    trageSchrittEin: trageSchemaSchrittEin,
    jetzt: () => '2026-11-06T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
    warteAbstaende: [],
    ...deps,
  });
  return { schema, migration: erzeugeSchemaMigration({ schemaAuftrag: schema }) };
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

// --- Die Tabellen-Form -------------------------------------------------------------------

const KOPF_TABELLE = [
  '---',
  'db-table:',
  '  key: title',
  '  fields:',
  '    - name: title',
  '      type: string',
  '    - name: author',
  '      type: string',
  '    - name: pages',
  '      type: number',
  '    - name: note',
  '      type: string',
];

function tabelle(datensaetze) {
  const zeilen = [...KOPF_TABELLE, `  lastId: ${datensaetze.length}`, '---', '', '# Buecher', ''];
  zeilen.push('```perspective-records');
  datensaetze.forEach((d, i) => {
    zeilen.push(`|- id="r-${String(i + 1).padStart(5, '0')}"`);
    for (const zelle of d) zeilen.push(zelle === '' ? '|' : `| ${zelle}`);
  });
  zeilen.push('```', '');
  return zeilen.join('\n');
}

const QUELLE_DATEN = [
  ['Solaris', 'Lem', '204', ''],
  ['Erdsee', 'Le Guin', '180', 'Klassiker'],
];
const ZIEL_DATEN = [
  ['Dune', 'Herbert', '412', 'geliehen'],
  ['Kindred', 'Butler', '264', ''],
  ['Ubik', 'Dick', '202', 'signiert'],
];

// Die Arten auf der neueren Kopie, in dieser Folge über den Schema-Auftrag.
const ARTEN_TABELLE = [
  {
    schritt: { art: 'addField', name: 'status', typ: 'string', vorgabe: 'offen', stelle: 1 },
    vorgabeUebernehmen: true,
  },
  { schritt: { art: 'addField', name: 'isbn', typ: 'string', stelle: 4 } },
  { schritt: { art: 'renameField', name: 'title', neuerName: 'titel' } },
  { schritt: { art: 'changeType', name: 'pages', typ: 'string' } },
  { schritt: { art: 'deleteField', name: 'note' } },
  { schritt: { art: 'moveField', reihenfolge: ['author', 'titel', 'status', 'pages', 'isbn'] } },
  { schritt: { art: 'setRequired', name: 'author' } },
];

async function fuehreArtenAus(wurzel, rel, arten) {
  const { schema } = strecke(wurzel);
  for (const a of arten) {
    const ergebnis = await schema.fuehreAus(wurzel, { tabelle: rel, ...a });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
  }
}

const behaelter = (text) => extractFrontmatter(text).data['db-table'];
// Die Definition in der stabilen Form, ohne den Hochwasserstand der Kennung.
function definitionsForm(text) {
  const { lastId: _l, ...rest } = behaelter(text);
  return stabil(rest);
}
const schritteVon = (text) => parseTableDefinition(extractFrontmatter(text).data).schemaSteps;

// Die Werte je Datensatz und Feld, gelesen wie die Schreib-Schnittstelle.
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

// Zwei Kopien der Tabellen-Form; die neuere hat alle Arten durchlaufen.
async function zweiKopienTabelle() {
  const quelle = bereich();
  const ziel = bereich();
  const qPfad = schreibe(path.join(quelle, 'Buecher.md'), tabelle(QUELLE_DATEN));
  const zPfad = schreibe(path.join(ziel, 'Buecher.md'), tabelle(ZIEL_DATEN));
  await fuehreArtenAus(quelle, 'Buecher.md', ARTEN_TABELLE);
  return { quelle, ziel, qPfad, zPfad, schritte: schritteVon(lies(qPfad)) };
}

describe('Migrations-Weg: Tabellen-Form (4T-002541, AK1)', () => {
  it('bringt die ältere Kopie ohne Datenverlust auf denselben Stand, über ein Umbenennen des Schlüssels hinweg', async () => {
    const { ziel, qPfad, zPfad, schritte } = await zweiKopienTabelle();
    expect(schritte.map((s) => s.op)).toEqual([
      'addField',
      'addField',
      'renameField',
      'changeType',
      'deleteField',
      'moveField',
      'setRequired',
    ]);
    // M5: Die Übernahme des Vorgabewerts reist im Schritt mit, nur dort.
    expect(schritte[0].fillDefault).toBe(true);
    expect(schritte[1].fillDefault).toBeUndefined();

    const ergebnis = await strecke(ziel).migration.migriereTabelle(ziel, 'Buecher.md', schritte);
    expect(ergebnis, JSON.stringify(ergebnis)).toMatchObject({
      ok: true,
      angewandt: [1, 2, 3, 4, 5, 6, 7],
      ausgangsStand: 0,
      stand: 7,
    });
    expect(Number.isInteger(ergebnis.vorgang)).toBe(true);
    // Dieselbe Definition und dieselbe Schritt-Liste.
    expect(definitionsForm(lies(zPfad))).toBe(definitionsForm(lies(qPfad)));
    expect(stabil(schritteVon(lies(zPfad)))).toBe(stabil(schritte));
    expect(behaelter(lies(zPfad)).key).toBe('titel');
    // Je Datensatz die erwarteten Werte; umbenannt unter dem neuen Namen.
    expect(await werte(zPfad)).toEqual({
      'r-00001': { author: 'Herbert', titel: 'Dune', status: 'offen', pages: '412', isbn: '' },
      'r-00002': { author: 'Butler', titel: 'Kindred', status: 'offen', pages: '264', isbn: '' },
      'r-00003': { author: 'Dick', titel: 'Ubik', status: 'offen', pages: '202', isbn: '' },
    });
    expect(sperrDateien(ziel)).toEqual([]);
  });

  it('M6 schreibt je Schritt einen Beleg mit Nummer, Art, Feld und Umfang, die gelöschten Werte eingeschlossen', async () => {
    const { ziel, zPfad, schritte } = await zweiKopienTabelle();
    const ergebnis = await strecke(ziel).migration.migriereTabelle(ziel, 'Buecher.md', schritte);
    expect(ergebnis.ok).toBe(true);
    const belege = await belegeVon(zPfad);
    expect(belege.map((b) => b.schritt)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // Ein Auftrag: ein Vorgang für alle Belege.
    expect(new Set(belege.map((b) => b.vorgang))).toEqual(new Set([String(ergebnis.vorgang)]));
    // Umsortieren mit der vollen Reihenfolge nennt kein einzelnes Feld, wie beim
    // Ausführen aus dem Text-Weg (4T-002539); seit N4 trägt es die Art ohne Feld.
    expect(belege.map((b) => b.aenderung && b.aenderung.art)).toEqual(schritte.map((s) => s.op));
    expect(belege.find((b) => b.aenderung.art === 'moveField').aenderung.feld).toBeNull();
    expect(belege[0]).toMatchObject({ vorgaben: 3, datensaetze: 3 });
    expect(belege[2].aenderung).toMatchObject({ feld: 'title', neuerName: 'titel' });
    expect(belege[3]).toMatchObject({ typAlt: 'number', typNeu: 'string', ungueltig: 0 });
    expect(belege[4]).toMatchObject({ entfernt: 2 });
    expect(belege[4].werte).toEqual([
      { kennung: 'r-00001', feld: 'note', wert: 'geliehen' },
      { kennung: 'r-00003', feld: 'note', wert: 'signiert' },
    ]);
    expect(belege[6]).toMatchObject({ regelwidrig: 0 });
  });

  it('wendet nur die fehlenden Schritte an und tut bei aktuellem Ziel nichts', async () => {
    const { ziel, zPfad, qPfad, schritte } = await zweiKopienTabelle();
    const { migration } = strecke(ziel);
    const teil = await migration.migriereTabelle(ziel, 'Buecher.md', schritte.slice(0, 3));
    expect(teil).toMatchObject({ ok: true, angewandt: [1, 2, 3], stand: 3 });
    const rest = await migration.migriereTabelle(ziel, 'Buecher.md', schritte);
    expect(rest).toMatchObject({ ok: true, angewandt: [4, 5, 6, 7], ausgangsStand: 3, stand: 7 });
    expect(definitionsForm(lies(zPfad))).toBe(definitionsForm(lies(qPfad)));
    expect((await belegeVon(zPfad)).map((b) => b.schritt)).toEqual([1, 2, 3, 4, 5, 6, 7]);

    const vorher = lies(zPfad);
    const belegVorher = lies(belegPfadFuer(zPfad));
    const nichts = await migration.migriereTabelle(ziel, 'Buecher.md', schritte);
    expect(nichts).toEqual({
      ok: true,
      vorgang: null,
      dateien: [],
      angewandt: [],
      ausgangsStand: 7,
      stand: 7,
    });
    expect(lies(zPfad)).toBe(vorher);
    expect(lies(belegPfadFuer(zPfad))).toBe(belegVorher);
    expect(sperrDateien(ziel)).toEqual([]);
  });

  // 4T-002773 (E1): Ein Schritt aus einem Paket behält zwischen zwei Kopien des
  // Empfängers Kennung und Nummer; eigene Schritte bleiben ohne.
  it('übernimmt Kennung und Nummer eines Pakets aus der Quelle, bei jeder Art', async () => {
    const { ziel, zPfad, schritte } = await zweiKopienTabelle();
    const quelle = schritte.map((s, i) =>
      i === 4 ? s : { ...s, package: 'P-1', packageStep: schritte.length - i },
    );
    const { migration } = strecke(ziel);
    const ergebnis = await migration.migriereTabelle(ziel, 'Buecher.md', quelle);
    expect(ergebnis, JSON.stringify(ergebnis)).toMatchObject({ ok: true, stand: 7 });
    const imZiel = schritteVon(lies(zPfad));
    expect(stabil(imZiel)).toBe(stabil(quelle));
    expect(imZiel[3]).toMatchObject({ op: 'changeType', package: 'P-1', packageStep: 4 });
    expect(imZiel[4]).not.toHaveProperty('package');
    // Dieselbe Liste noch einmal: kein abweichender gemeinsamer Schritt.
    const nichts = await migration.migriereTabelle(ziel, 'Buecher.md', quelle);
    expect(nichts).toMatchObject({ ok: true, angewandt: [], stand: 7 });
  });
});

describe('Migrations-Weg: Halt und Abweisung (4T-002541, AK2)', () => {
  // Nichts geschrieben: Tabellen-Datei zeichengleich, keine Beleg-Datei, keine Sperre.
  function unberuehrt(ziel, zPfad, vorher) {
    expect(lies(zPfad)).toBe(vorher);
    expect(fs.existsSync(belegPfadFuer(zPfad))).toBe(false);
    expect(sperrDateien(ziel)).toEqual([]);
  }

  it('hält bei unpassender Voraussetzung mitten in der Folge und schreibt auch die früheren Schritte nicht', async () => {
    const { ziel, zPfad, schritte } = await zweiKopienTabelle();
    // Das Ziel führt «isbn» schon als eigenes Feld (ohne Schritt): Schritt 2 passt nicht.
    const text = lies(zPfad).replace(
      '    - name: note\n',
      '    - name: isbn\n      type: string\n    - name: note\n',
    );
    schreibe(zPfad, text);
    const ergebnis = await strecke(ziel).migration.migriereTabelle(ziel, 'Buecher.md', schritte);
    expect(ergebnis).toMatchObject({
      ok: false,
      code: MIGRATION_CODES.voraussetzung,
      schritt: 2,
      grund: { code: PLAN_CODES.feldVorhanden, feld: 'isbn' },
    });
    unberuehrt(ziel, zPfad, text);
  });

  it('hält, wenn das Feld des Typ-Wechsels im Ziel einen anderen Typ trägt', async () => {
    const { ziel, zPfad, schritte } = await zweiKopienTabelle();
    const text = lies(zPfad).replace('      type: number\n', '      type: string\n');
    schreibe(zPfad, text);
    const ergebnis = await strecke(ziel).migration.migriereTabelle(ziel, 'Buecher.md', schritte);
    expect(ergebnis).toMatchObject({
      code: MIGRATION_CODES.voraussetzung,
      schritt: 4,
      grund: { code: GRUND_CODES.typAbweichend, feld: 'pages', erwartet: 'number' },
    });
    unberuehrt(ziel, zPfad, text);
  });

  it('hält bei abweichendem gemeinsamem Schritt und bei höherem Stand des Ziels', async () => {
    const { ziel, zPfad, schritte } = await zweiKopienTabelle();
    // Das Ziel trägt als Schritt 1 eine eigene Änderung.
    await fuehreArtenAus(ziel, 'Buecher.md', [
      { schritt: { art: 'addField', name: 'genre', typ: 'string', stelle: 1 } },
    ]);
    const text = lies(zPfad);
    const belegText = lies(belegPfadFuer(zPfad));
    const { migration } = strecke(ziel);
    expect(await migration.migriereTabelle(ziel, 'Buecher.md', schritte)).toMatchObject({
      ok: false,
      code: MIGRATION_CODES.schrittAbweichend,
      schritt: 1,
    });
    expect(await migration.migriereTabelle(ziel, 'Buecher.md', [])).toMatchObject({
      ok: false,
      code: MIGRATION_CODES.zielVoraus,
      stand: 1,
      quellStand: 0,
    });
    expect(lies(zPfad)).toBe(text);
    expect(lies(belegPfadFuer(zPfad))).toBe(belegText);
  });

  it('hält bei nicht lesbarer Schritt-Liste der Quelle oder des Ziels', async () => {
    const { ziel, zPfad, schritte } = await zweiKopienTabelle();
    const vorher = lies(zPfad);
    const { migration } = strecke(ziel);
    for (const quelle of [null, undefined, [{ n: 2, op: 'deleteField', field: 'note' }]])
      expect(await migration.migriereTabelle(ziel, 'Buecher.md', quelle)).toMatchObject({
        ok: false,
        code: MIGRATION_CODES.quelleUnlesbar,
      });
    // M5: ein `fillDefault`, das kein Wahrheitswert ist, macht die Liste unbrauchbar.
    const falsch = [{ ...schritte[0], fillDefault: 'ja' }];
    expect((await migration.migriereTabelle(ziel, 'Buecher.md', falsch)).code).toBe(
      MIGRATION_CODES.quelleUnlesbar,
    );
    unberuehrt(ziel, zPfad, vorher);
    const kaputt = vorher.replace(
      '  lastId: 3\n',
      '  lastId: 3\n  schemaSteps:\n    - n: 2\n      op: deleteField\n      field: note\n',
    );
    schreibe(zPfad, kaputt);
    expect(await migration.migriereTabelle(ziel, 'Buecher.md', schritte)).toMatchObject({
      ok: false,
      code: MIGRATION_CODES.zielUnlesbar,
    });
    unberuehrt(ziel, zPfad, kaputt);
  });

  it('weist bei ungespeichertem Stand, fehlender Erlaubnis und gehaltener Datensatz-Sperre ab', async () => {
    const { ziel, zPfad, schritte } = await zweiKopienTabelle();
    const vorher = lies(zPfad);
    const offen = strecke(ziel, { ungespeichert: (p) => p === zPfad });
    expect(await offen.migration.migriereTabelle(ziel, 'Buecher.md', schritte)).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.ungespeichert,
      dateien: [zPfad],
    });
    const leser = strecke(ziel, {
      rechteFuer: async () => ({
        status: 'ready',
        rolle: 'leser',
        rechte: { Buecher: { read: true } },
      }),
    });
    expect(await leser.migration.migriereTabelle(ziel, 'Buecher.md', schritte)).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.nichtErlaubt,
    });
    unberuehrt(ziel, zPfad, vorher);
    const angelegt = await legeSperreAn(
      ziel,
      { art: ART_DATENSATZ, tabelle: 'Buecher.md', id: 'r-00002' },
      { marke: 'fremd', pid: 999999 },
      {
        ...KONFIG,
        herkunft: () => ({ benutzer: 'bert', rechner: 'FREMD-PC' }),
        jetzt: () => new Date().toISOString().slice(0, 19) + 'Z',
      },
    );
    expect(angelegt.gehalten).toBe(true);
    expect(
      await strecke(ziel).migration.migriereTabelle(ziel, 'Buecher.md', schritte),
    ).toMatchObject({ ok: false, code: SCHEMA_CODES.datensatzGesperrt });
    expect(lies(zPfad)).toBe(vorher);
  });
});

// --- Die Kartei-Form ---------------------------------------------------------------------

function kartei(wurzel, karten) {
  const kopf = schreibe(
    path.join(wurzel, 'Autoren', 'Autoren.md'),
    [
      '---',
      'db-table:',
      '  storage: cards',
      '  key: name',
      '  fields:',
      '    - name: name',
      '    - name: born',
      '      type: number',
      '    - name: note',
      '---',
      '',
    ].join('\n'),
  );
  const pfade = karten.map(([datei, id, name, born, note]) =>
    schreibe(
      path.join(wurzel, 'Autoren', `${datei}.md`),
      `---\ndb-record: ${id}\nname: ${name}\nborn: ${born}\n${note ? `note: ${note}\n` : ''}---\n`,
    ),
  );
  return { kopf, karten: pfade };
}

const ARTEN_KARTEI = [
  {
    schritt: { art: 'addField', name: 'status', typ: 'string', vorgabe: 'aktiv', stelle: 1 },
    vorgabeUebernehmen: true,
  },
  { schritt: { art: 'addField', name: 'website', typ: 'string', stelle: 3 } },
  { schritt: { art: 'renameField', name: 'name', neuerName: 'autor' } },
  { schritt: { art: 'changeType', name: 'born', typ: 'string' } },
  { schritt: { art: 'deleteField', name: 'note' } },
  { schritt: { art: 'moveField', reihenfolge: ['born', 'autor', 'status', 'website'] } },
  { schritt: { art: 'setRequired', name: 'born' } },
];

describe('Migrations-Weg: Kartei-Form (4T-002541, AK1)', () => {
  it('bringt die ältere Kartei mit eigenen Karteikarten ohne Datenverlust auf denselben Stand', async () => {
    const quelle = bereich();
    const ziel = bereich();
    const q = kartei(quelle, [['Lem', 'r-00001', 'Lem', 1921, '']]);
    const z = kartei(ziel, [
      ['Butler', 'r-00001', 'Butler', 1947, 'Kindred'],
      ['Dick', 'r-00002', 'Dick', 1928, ''],
    ]);
    await fuehreArtenAus(quelle, 'Autoren/Autoren.md', ARTEN_KARTEI);
    const schritte = schritteVon(lies(q.kopf));
    expect(schritte).toHaveLength(7);
    expect(schritte[0].fillDefault).toBe(true);

    const ergebnis = await strecke(ziel).migration.migriereTabelle(
      ziel,
      'Autoren/Autoren.md',
      schritte,
    );
    expect(ergebnis, JSON.stringify(ergebnis)).toMatchObject({
      ok: true,
      angewandt: [1, 2, 3, 4, 5, 6, 7],
    });
    expect(definitionsForm(lies(z.kopf))).toBe(definitionsForm(lies(q.kopf)));
    expect(stabil(schritteVon(lies(z.kopf)))).toBe(stabil(schritte));
    expect(await werte(z.kopf)).toEqual({
      'r-00001': { born: '1947', autor: 'Butler', status: 'aktiv', website: '' },
      'r-00002': { born: '1928', autor: 'Dick', status: 'aktiv', website: '' },
    });
    // Umbenannt: die Karteikarte trägt den Wert unter dem neuen Namen.
    expect(lies(z.karten[0])).toContain('autor: Butler\n');
    expect(lies(z.karten[0])).not.toContain('note:');
    const belege = await belegeVon(z.kopf);
    expect(belege.map((b) => b.schritt)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(belege[4].werte).toEqual([{ kennung: 'r-00001', feld: 'note', wert: 'Kindred' }]);
  });
});

// --- Geteilte Tabelle und Schritte aus dem Text-Weg ----------------------------------------

function geteilt(wurzel) {
  const zeilen = [
    '---',
    'db-table:',
    '  lastId: 30',
    '  fields:',
    '    - name: title',
    '    - name: author',
    '    - name: pages',
    '      type: number',
    '---',
    '',
    '```perspective-records',
  ];
  for (let i = 1; i <= 30; i++)
    zeilen.push(
      `|- id="r-${String(i).padStart(5, '0')}"`,
      `| Titel ${i}`,
      `| Autor ${i}`,
      `| ${100 + i}`,
    );
  zeilen.push('```', '');
  const text = zeilen.join('\n');
  const plan = planeZerlegung({
    text,
    base: 'Gross',
    schwelle: 500,
    bestand: [],
    segmentFelder: teilungsOptionen(text).segmentFelder,
  });
  expect(plan.teile.length).toBeGreaterThanOrEqual(3);
  const pfade = plan.teile.map((t) => schreibe(path.join(wurzel, `${t.basename}.md`), t.text));
  return { kopf: pfade[0], segmente: pfade.slice(1), text };
}

describe('Migrations-Weg: geteilte Tabelle und Text-Weg (4T-002541, AK1, M7)', () => {
  it('wendet die Schritte auf alle Segmente einer geteilten Tabelle an', async () => {
    const quelle = bereich();
    const ziel = bereich();
    const z = geteilt(ziel);
    // Die Quelle ist dieselbe Tabelle, ungeteilt und mit eigenen Datensätzen.
    const qPfad = schreibe(path.join(quelle, 'Gross.md'), z.text.replace(/Titel /g, 'Buch '));
    await fuehreArtenAus(quelle, 'Gross.md', [
      {
        schritt: { art: 'addField', name: 'status', typ: 'string', vorgabe: 'neu', stelle: 3 },
        vorgabeUebernehmen: true,
      },
      { schritt: { art: 'renameField', name: 'author', neuerName: 'autor' } },
      { schritt: { art: 'moveField', reihenfolge: ['pages', 'title', 'autor', 'status'] } },
    ]);
    const schritte = schritteVon(lies(qPfad));
    const ergebnis = await strecke(ziel).migration.migriereTabelle(ziel, 'Gross.md', schritte);
    expect(ergebnis, JSON.stringify(ergebnis)).toMatchObject({ ok: true, angewandt: [1, 2, 3] });
    expect(ergebnis.dateien.length).toBe(1 + z.segmente.length);
    const alle = await werte(z.kopf);
    expect(Object.keys(alle)).toHaveLength(30);
    for (let i = 1; i <= 30; i++)
      expect(alle[`r-${String(i).padStart(5, '0')}`]).toEqual({
        pages: String(100 + i),
        title: `Titel ${i}`,
        autor: `Autor ${i}`,
        status: 'neu',
      });
    const letztes = lies(z.segmente[z.segmente.length - 1]);
    expect(letztes).toContain('|- id="r-00030"\n| 130\n| Titel 30\n| Autor 30\n| neu\n');
    expect(definitionsForm(lies(z.kopf)).replace(/"lastId":\d+,?/, '')).toBe(
      definitionsForm(lies(qPfad)).replace(/"lastId":\d+,?/, ''),
    );
  });
});

// --- Schritte aus dem Text-Weg -------------------------------------------------------------

// Eine Tabelle mit einem Feld, dessen Angabe `values` zum Typ Zahl nicht passt.
function tabelleMitKat(datensaetze, kat = '    - name: kat\n      type: string\n') {
  const zeilen = [
    '---',
    'db-table:',
    '  fields:',
    '    - name: title',
    '      type: string',
    '    - name: author',
    '      type: string',
    '    - name: pages',
    '      type: number',
    '    - name: note',
    '      type: string',
  ];
  const kopf = `${zeilen.join('\n')}\n${kat}      values:\n        - A\n        - B\n      label: Kategorie\n`;
  const rumpf = ['  lastId: ' + datensaetze.length, '---', '', '```perspective-records'];
  datensaetze.forEach((d, i) => {
    rumpf.push(`|- id="r-${String(i + 1).padStart(5, '0')}"`);
    for (const zelle of d) rumpf.push(zelle === '' ? '|' : `| ${zelle}`);
  });
  rumpf.push('```', '');
  return kopf + rumpf.join('\n');
}

const ZIEL_MIT_KAT = [
  ['Dune', 'Herbert', '412', 'geliehen', 'A'],
  ['Kindred', 'Butler', '264', '', 'B'],
  ['Ubik', 'Dick', '202', 'signiert', ''],
];

// Ein Speichern im Editor ohne Daten-Anpassung: die erkannten Änderungen als
// Schritte in den neuen Text, die Datensätze unberührt (Schritt 3 von 4T-002540).
function speichereText(alt, neu) {
  const erkannt = erkenneTextAenderungen(alt, neu);
  const eingetragen = trageSchemaSchritteEin(neu, erkannt.aenderungen);
  expect(eingetragen.ok).toBe(true);
  return eingetragen.text;
}

const ZAHL = (t) =>
  t.replace('    - name: kat\n      type: string\n', '    - name: kat\n      type: number\n');

describe('Migrations-Weg: Schritte aus dem Text-Weg (4T-002541, AK1, Nacharbeit dropped)', () => {
  it('wendet alle sechs Arten, die der Text-Weg ohne Daten-Anpassung aufzeichnet, im Ziel mit Daten-Anpassung an', async () => {
    const quelle = bereich();
    const ziel = bereich();
    let text = tabelleMitKat([['Solaris', 'Lem', '204', '', 'A']]);
    const aenderungen = [
      (t) => t.replace('    - name: author\n', '    - name: autor\n'),
      (t) => t.replace('    - name: note\n      type: string\n', ''),
      (t) =>
        t.replace(
          '      label: Kategorie\n',
          '      label: Kategorie\n    - name: isbn\n      type: string\n',
        ),
      (t) =>
        t
          .replace('    - name: pages\n      type: number\n', '')
          .replace(
            '    - name: title\n',
            '    - name: pages\n      type: number\n    - name: title\n',
          ),
      (t) =>
        t.replace(
          '    - name: pages\n      type: number\n',
          '    - name: pages\n      type: string\n',
        ),
      (t) =>
        t.replace(
          '    - name: title\n      type: string\n',
          '    - name: title\n      type: string\n      required: true\n',
        ),
    ];
    for (const aendere of aenderungen) text = speichereText(text, aendere(text));
    const qPfad = schreibe(path.join(quelle, 'Buecher.md'), text);
    const schritte = schritteVon(lies(qPfad));
    expect(schritte.map((s) => s.op)).toEqual([
      'renameField',
      'deleteField',
      'addField',
      'moveField',
      'changeType',
      'setRequired',
    ]);

    const zPfad = schreibe(path.join(ziel, 'Buecher.md'), tabelleMitKat(ZIEL_MIT_KAT));
    const ergebnis = await strecke(ziel).migration.migriereTabelle(ziel, 'Buecher.md', schritte);
    expect(ergebnis, JSON.stringify(ergebnis)).toMatchObject({
      ok: true,
      angewandt: [1, 2, 3, 4, 5, 6],
    });
    expect(await werte(zPfad)).toEqual({
      'r-00001': { pages: '412', title: 'Dune', autor: 'Herbert', kat: 'A', isbn: '' },
      'r-00002': { pages: '264', title: 'Kindred', autor: 'Butler', kat: 'B', isbn: '' },
      'r-00003': { pages: '202', title: 'Ubik', autor: 'Dick', kat: '', isbn: '' },
    });
    expect(lies(zPfad)).toContain('|- id="r-00001"\n| 412\n| Dune\n| Herbert\n| A\n|\n');
    expect(stabil(schritteVon(lies(zPfad)))).toBe(stabil(schritte));
    expect(definitionsForm(lies(zPfad))).toBe(definitionsForm(lies(qPfad)));
    expect((await belegeVon(zPfad))[1].werte).toEqual([
      { kennung: 'r-00001', feld: 'note', wert: 'geliehen' },
      { kennung: 'r-00003', feld: 'note', wert: 'signiert' },
    ]);
  });

  // Der Text-Weg nennt in `dropped` die im Text entfernten Angaben, der geführte Weg
  // die zum neuen Typ unpassenden; `dropped` kommt deshalb aus der Quelle.
  async function typWechselAusText(neueKat, zielKat) {
    const quelle = bereich();
    const ziel = bereich();
    const alt = tabelleMitKat([['Solaris', 'Lem', '204', '', 'A']]);
    const qPfad = schreibe(path.join(quelle, 'Buecher.md'), speichereText(alt, neueKat(alt)));
    const schritte = schritteVon(lies(qPfad));
    const zPfad = schreibe(path.join(ziel, 'Buecher.md'), tabelleMitKat(ZIEL_MIT_KAT, zielKat));
    const vorher = lies(zPfad);
    const ergebnis = await strecke(ziel).migration.migriereTabelle(ziel, 'Buecher.md', schritte);
    return { schritte, zPfad, vorher, ergebnis, ziel };
  }

  it('ein Typ-Wechsel mit stehen gelassener unpassender Angabe (ohne dropped) läuft im Ziel durch', async () => {
    const { schritte, zPfad, ergebnis } = await typWechselAusText(ZAHL);
    expect(schritte).toEqual([
      { n: 1, op: 'changeType', field: 'kat', from: 'string', to: 'number', dropped: [] },
    ]);
    expect(ergebnis, JSON.stringify(ergebnis)).toMatchObject({ ok: true, angewandt: [1] });
    expect(stabil(schritteVon(lies(zPfad)))).toBe(stabil(schritte));
    // Im Ziel entfiel, was zum neuen Typ nicht passt; der Beleg nennt den Wechsel.
    expect(behaelter(lies(zPfad)).fields[4]).toEqual({
      name: 'kat',
      type: 'number',
      label: 'Kategorie',
    });
    const [beleg] = await belegeVon(zPfad);
    expect(beleg).toMatchObject({ schritt: 1, typAlt: 'string', typNeu: 'number' });
    expect(beleg.aenderung).toMatchObject({ art: 'changeType', feld: 'kat' });
  });

  it('ein Typ-Wechsel mit zusätzlich im Text entfernter Angabe läuft im Ziel durch', async () => {
    const { schritte, zPfad, ergebnis } = await typWechselAusText((t) =>
      ZAHL(t).replace('      label: Kategorie\n', ''),
    );
    expect(schritte[0].dropped).toEqual(['label']);
    expect(ergebnis, JSON.stringify(ergebnis)).toMatchObject({ ok: true, angewandt: [1] });
    expect(stabil(schritteVon(lies(zPfad)))).toBe(stabil(schritte));
    expect(lies(zPfad)).toContain('      dropped:\n        - label\n');
  });

  it('ein abweichender Typ oder ein abweichendes Feld hält weiter an', async () => {
    const typ = await typWechselAusText(ZAHL, '    - name: kat\n      type: date\n');
    expect(typ.ergebnis).toMatchObject({
      code: MIGRATION_CODES.voraussetzung,
      schritt: 1,
      grund: { code: GRUND_CODES.typAbweichend, feld: 'kat', erwartet: 'string', typ: 'date' },
    });
    // Dasselbe Feld nur in anderer Schreibung: Der Eintrag im Ziel nennt «Kat».
    const feld = await typWechselAusText(ZAHL, '    - name: Kat\n      type: string\n');
    expect(feld.ergebnis).toMatchObject({ code: MIGRATION_CODES.eintragAbweichend, schritt: 1 });
    const fehlt = await typWechselAusText(ZAHL, '    - name: sorte\n      type: string\n');
    expect(fehlt.ergebnis).toMatchObject({
      code: MIGRATION_CODES.voraussetzung,
      grund: { code: GRUND_CODES.feldFehlt, feld: 'kat' },
    });
    for (const f of [typ, feld, fehlt]) {
      expect(lies(f.zPfad)).toBe(f.vorher);
      expect(fs.existsSync(belegPfadFuer(f.zPfad))).toBe(false);
      expect(sperrDateien(f.ziel)).toEqual([]);
    }
  });
});

// --- Nacharbeit aus dem Sicherheits-Review vom 2026-11-07 ---------------------------------

describe('Migrations-Weg: Zeichen-Regel für Feld-Namen fremder Schritte (Sicherheits-Review 2026-11-07)', () => {
  it.each([['a\nb: c'], ['x}}{{value:y'], ['a\rb']])(
    'hält bei einem Quell-Schritt mit dem Namen %j und schreibt keine Karteikarte',
    async (name) => {
      const ziel = bereich();
      const z = kartei(ziel, [['Lem', 'r-00001', 'Lem', 1921, '']]);
      const vorher = [z.kopf, ...z.karten].map(lies);
      const schritte = [
        {
          n: 1,
          op: 'addField',
          field: { name, type: 'string', default: 'x' },
          after: 'born',
          fillDefault: true,
        },
      ];
      const ergebnis = await strecke(ziel).migration.migriereTabelle(
        ziel,
        'Autoren/Autoren.md',
        schritte,
      );
      expect(ergebnis).toMatchObject({
        ok: false,
        code: MIGRATION_CODES.voraussetzung,
        schritt: 1,
        grund: { code: PLAN_CODES.feldUngueltig, hinweise: ['name'] },
      });
      expect([z.kopf, ...z.karten].map(lies)).toEqual(vorher);
      expect(sperrDateien(ziel)).toEqual([]);
    },
  );
});
