// Trifft ein Workflow-Schritt über den Anzeige-Namen auch UNMITTELBAR nach
// einem Umbau der Tabelle den genannten Datensatz (4T-003236)?
//
// **Die Lücke:** Der Schritt löst den Namen am Stand des Such-Index auf. Der
// Index erfährt von einer geänderten Datei erst über den Datei-Beobachter, und
// der wartet, bis die Datei ruhig liegt. In diesem Zeitfenster benennt «Cara»
// im Index noch den Datensatz, der VOR dem Umbau so hieß. Bei überkreuzten
// Werten ist das ein anderer Datensatz als nachher; der Schritt änderte oder
// löschte ihn und meldete Erfolg.
//
// **Die Behebung (Weg A):** Der Schritt prüft am frisch gelesenen Treffer, ob
// er nach der aktuellen Definition den genannten Namen trägt, und hält sonst
// mit `dbRecordStale` an, statt zu schreiben.
//
// **Alles echt, nichts gestellt:** Bereichs-Index samt Datei-Beobachter über
// einem Wegwerf-Ordner, der Schema-Auftrag, die Paket-Aktualisierung, die
// Schreib-Schnittstelle mit Sperren und Absichts-Protokoll, der
// Workflow-Schritt. Aufbau nach `workflow-db-geteilte-tabelle-anzeige-name.test.js`
// und nach der Messung vom 2026-12-16.
//
// **Das Zeitfenster ohne Wettlauf:** Die Fälle «ohne Meldung» schließen den
// Beobachter vor dem Umbau; der Index bleibt damit sicher auf dem alten Stand,
// und der Fall hängt an keiner Frist. Die Fälle «echter Beobachter» lassen ihn
// laufen und stellen allein die Zusage fest, die in jedem Augenblick gilt: Ein
// anderer Datensatz wird nie geändert oder gelöscht.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { INDEX_WARTE_ZEITLIMIT } from '../zeitlimits.js';
import { merkeZwischenspeicher, warteAufZwischenspeicher } from './index-abbau-helfer.js';

const require = createRequire(import.meta.url);
const backlinks = require('../../src/main/backlinks.js');
const store = require('../../src/main/index/store.js');
const { vergissAlleDefinitionen } = require('../../src/main/index/datensatz-erfassung.js');
const { zwischenspeicherLeeren } = require('../../src/main/index/datensatz-zugriff.js');
const { erzeugeSchreibSchnittstelle } = require('../../src/main/database/record-auftrag.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
const { erzeugeAbsichtsProtokoll } = require('../../src/main/database/intent-log.js');
const { erzeugeWiederanlauf } = require('../../src/main/database/intent-recovery.js');
const { erzeugeSchemaAuftrag } = require('../../src/main/database/schema-auftrag.js');
const { trageSchemaSchrittEin } = require('../../src/main/database/schema-schritt-eintrag.js');
const { erzeugePaketAktualisierung } = require('../../src/main/database/paket-aktualisieren.js');
const { createWorkflowDbSteps } = require('../../src/main/workflows/workflow-db-steps.js');
const { karteikartenName } = require('../../src/shared/database/karteikarte.js');
const { extractProperties } = require('../../src/shared/markdown/frontmatter-werte.js');

const BESITZER = 'sofort-nach-umbau';
const SCHRITT_BESITZER = '7:database';
let wurzeln = [];
let verwaltungen = [];

async function baueIndexAb(liste) {
  vergissAlleDefinitionen();
  zwischenspeicherLeeren();
  const gemerkt = merkeZwischenspeicher(liste);
  vi.useFakeTimers();
  for (const w of liste) {
    backlinks.releaseRoot(w, BESITZER);
    backlinks.releaseRoot(w, SCHRITT_BESITZER);
  }
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  await warteAufZwischenspeicher(gemerkt);
}

afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  await baueIndexAb(wurzeln);
  for (const w of wurzeln) {
    try {
      fs.rmSync(w, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows hält die Datei manchmal noch */
    }
  }
  wurzeln = [];
});

// Name, Vertretung und Ersatz überkreuz: «Cara» steht in Name bei r-00003, in
// Vertretung und Ersatz bei r-00004. Die Telefonnummer weist den Datensatz aus.
const kopf = (angaben) =>
  [
    '---',
    'doc-part: v1|1|Team',
    'db-table:',
    '  fields:',
    '    - name: Name',
    '      type: string',
    '    - name: Vertretung',
    '      type: string',
    '    - name: Ersatz',
    '      type: string',
    '    - name: Telefon',
    '      type: string',
    ...angaben,
    '  lastId: 4',
    '---',
    '',
    '```perspective-records',
    '|- id="r-00001"',
    '| Anna',
    '| Bert',
    '| Bert',
    '| 101',
    '|- id="r-00002"',
    '| Bert',
    '| Anna',
    '| Anna',
    '| 102',
    '',
  ].join('\n');

// `gerade`: Ersatz gleicht Name statt Vertretung; nötig, wo die Anzeige-Spalte
// durch das Nachrücken auf die Stelle von Ersatz fiele und ein Fehler sonst
// unsichtbar bliebe.
const folgeText = (gerade) =>
  [
    '---',
    'doc-part: v1|2|Team',
    'db-fields: Name | Vertretung | Ersatz | Telefon',
    '---',
    '|- id="r-00003"',
    '| Cara',
    '| Dora',
    gerade ? '| Cara' : '| Dora',
    '| 103',
    '|- id="r-00004"',
    '| Dora',
    '| Cara',
    gerade ? '| Dora' : '| Cara',
    '| 104',
    '```',
    '',
  ].join('\n');

async function baueIndex(b) {
  let stand = backlinks.backlinksFor(b.notiz, BESITZER, b.wurzel);
  for (let i = 0; i < 500 && stand.status === 'indexing'; i++) {
    await new Promise((r) => setTimeout(r, 10));
    stand = backlinks.backlinksFor(b.notiz, BESITZER, b.wurzel);
  }
  expect(stand.status).toBe('ready');
  // Eine Änderung vor der Bereitschaft des Beobachters ginge in seiner ersten
  // Aufnahme des Ordners auf und würde nie gemeldet.
  await store.indexes.get(b.wurzel).watcher.bereit;
}

async function bereich(angaben, gerade = false, ergaenze = null) {
  const wurzel = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-sofort-')));
  wurzeln.push(wurzel);
  const b = {
    wurzel,
    team: path.join(wurzel, 'Team.md'),
    folge: path.join(wurzel, 'Team•part-00002.md'),
    notiz: path.join(wurzel, 'Notiz.md'),
  };
  fs.writeFileSync(b.team, kopf(angaben), 'utf8');
  fs.writeFileSync(b.folge, folgeText(gerade), 'utf8');
  fs.writeFileSync(b.notiz, '# Notiz\n', 'utf8');
  if (ergaenze) ergaenze(wurzel);
  await baueIndex(b);
  return b;
}

function werkzeug() {
  const leseKonfig = async () => undefined;
  const sperrVerwaltung = erzeugeSperrVerwaltung({ leseKonfig });
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, leseKonfig });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung,
    leseKonfig,
    erweiterungAktiv: () => true,
    laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
  });
  const gemeinsam = {
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    erweiterungAktiv: () => true,
    jetzt: () => '2026-12-23T08:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-028' }),
    warteAbstaende: [],
  };
  return {
    schema: erzeugeSchemaAuftrag({
      ...gemeinsam,
      rechteFuer: async () => ({ status: 'ready', rolle: null, rechte: {} }),
      tabellenSicht: (w) => backlinks.datenbankSicht(null, w, { ohnePuffer: true }),
      ungespeichert: (p) => backlinks.hatUngespeichertenStand(p),
      trageSchrittEin: trageSchemaSchrittEin,
    }),
    schritte: createWorkflowDbSteps({
      schreibSchnittstelle: erzeugeSchreibSchnittstelle(gemeinsam),
      sperrVerwaltung,
      datenbankAktiv: () => true,
      backlinks,
    }),
  };
}

const ctx = (b) => ({ root: b.wurzel, event: { sender: { id: 7 } } });
const befehl = (keyword, datensatz) => ({
  line: 1,
  blockLine: 1,
  keyword,
  args: ['Team', datensatz],
  source: null,
  position: null,
  ...(keyword === 'db-update' ? { pairs: [{ key: 'Telefon', value: '999' }] } : {}),
});

// Je Kennung der Text des Datensatzes auf der Platte, in einer Zeile.
function bestand(b) {
  const text = fs.readFileSync(b.team, 'utf8') + '\n' + fs.readFileSync(b.folge, 'utf8');
  return Object.fromEntries(
    [...text.matchAll(/\|- id="(r-\d{5})"\n((?:\|(?!-).*\n)*)/g)].map((m) => [
      m[1],
      m[2]
        .trim()
        .split('\n')
        .map((z) => z.replace(/^\| ?/, ''))
        .join('/'),
    ]),
  );
}

// Der Beobachter meldet nichts mehr: Der Index bleibt auf dem Stand vor dem Umbau.
function haltIndexAn(b) {
  const eintrag = store.indexes.get(b.wurzel);
  eintrag.watcher.close();
  eintrag.watcher = null;
}

const getroffen = (vorher, nachher) => Object.keys(vorher).filter((k) => vorher[k] !== nachher[k]);

const DISPLAY = ['  display: Vertretung'];
const BEIDES = ['  key: Name', '  display: Vertretung'];
const SCHLUESSEL = ['  key: Vertretung'];

// Die drei Umbauten, nach denen «Cara» einen anderen Datensatz benennt als
// vorher oder keinen mehr. `danach`: der Datensatz, der nach der neuen
// Definition so heißt; null heißt, die Tabelle hat keinen Namen mehr.
const NAMEN_WECHSELN = [
  {
    name: 'Anzeige-Spalte löschen, der Schlüssel Name bleibt',
    angaben: BEIDES,
    schritt: { art: 'deleteField', name: 'Vertretung' },
    danach: 'r-00003',
  },
  {
    name: 'Anzeige-Spalte löschen, kein Schlüssel',
    angaben: DISPLAY,
    schritt: { art: 'deleteField', name: 'Vertretung' },
    danach: null,
  },
  {
    name: 'Schlüssel-Spalte löschen, die zugleich den Namen liefert',
    angaben: SCHLUESSEL,
    schritt: { art: 'deleteField', name: 'Vertretung' },
    danach: null,
  },
];

// Die übrigen Schema-Schritte: «Cara» benennt vorher wie nachher r-00004.
const NAMEN_BLEIBEN = [
  {
    name: 'Anzeige-Spalte umbenennen',
    angaben: DISPLAY,
    schritt: { art: 'renameField', name: 'Vertretung', neuerName: 'Vertreter' },
  },
  {
    name: 'Typ der Anzeige-Spalte wechseln',
    angaben: DISPLAY,
    schritt: { art: 'changeType', name: 'Vertretung', typ: 'number' },
  },
  {
    name: 'Anzeige-Spalte verschieben',
    angaben: DISPLAY,
    schritt: { art: 'moveField', name: 'Vertretung', richtung: 'up' },
  },
  {
    name: 'Feld vor der Anzeige-Spalte hinzufügen',
    angaben: DISPLAY,
    schritt: { art: 'addField', name: 'Nr', typ: 'string', stelle: 0 },
  },
  {
    name: 'Feld vor der Anzeige-Spalte löschen',
    gerade: true,
    angaben: DISPLAY,
    schritt: { art: 'deleteField', name: 'Name' },
  },
  {
    name: 'Schlüssel-Spalte, die den Namen liefert, umbenennen',
    angaben: SCHLUESSEL,
    schritt: { art: 'renameField', name: 'Vertretung', neuerName: 'Vertreter' },
  },
  {
    name: 'Schlüssel-Spalte, die den Namen liefert, verschieben',
    angaben: SCHLUESSEL,
    schritt: { art: 'moveField', name: 'Vertretung', richtung: 'up' },
  },
  {
    name: 'Pflicht-Angabe der Anzeige-Spalte setzen',
    angaben: DISPLAY,
    schritt: { art: 'setRequired', name: 'Vertretung' },
  },
];

async function bauUm(b, schema, schritt) {
  const um = await schema.fuehreAus(b.wurzel, { tabelle: 'Team.md', schritt });
  expect(um.ok, JSON.stringify(um)).toBe(true);
}

describe('Umbau, der den Namen wechselt, danach sofort der Schritt über «Cara» (AK1, AK2)', () => {
  for (const fall of NAMEN_WECHSELN)
    for (const keyword of ['db-update', 'db-delete']) {
      it(`${fall.name}: ${keyword} ohne Meldung hält mit Grund an und schreibt nichts`, async () => {
        const b = await bereich(fall.angaben);
        const { schema, schritte } = werkzeug();
        haltIndexAn(b);
        await bauUm(b, schema, fall.schritt);
        const vorher = bestand(b);
        const antwort = await schritte.runDbStep(ctx(b), befehl(keyword, 'Cara'));
        expect({ antwort, getroffen: getroffen(vorher, bestand(b)) }).toEqual({
          antwort: { ok: false, code: 'dbRecordStale', detail: { table: 'Team', record: 'Cara' } },
          getroffen: [],
        });
      });

      it(
        `${fall.name}: ${keyword} bei echtem Beobachter trifft nie einen anderen Datensatz`,
        async () => {
          const b = await bereich(fall.angaben);
          const { schema, schritte } = werkzeug();
          await bauUm(b, schema, fall.schritt);
          const vorher = bestand(b);
          const antwort = await schritte.runDbStep(ctx(b), befehl(keyword, 'Cara'));
          const treffer = getroffen(vorher, bestand(b));
          // Entweder der Datensatz, der heute so heißt, oder ein Halt mit Grund:
          // «überholt», solange der Index den alten Stand trägt, «nicht gefunden»,
          // sobald er den neuen trägt und es den Namen nicht mehr gibt.
          if (antwort.ok) {
            expect({ record: antwort.record, treffer }).toEqual({
              record: fall.danach,
              treffer: [fall.danach],
            });
          } else {
            expect(['dbRecordStale', 'dbRecordUnknown']).toContain(antwort.code);
            expect(treffer).toEqual([]);
          }
        },
        INDEX_WARTE_ZEITLIMIT,
      );
    }

  it('der Platzhalter liest nach dem Umbau keinen Wert eines anderen Datensatzes', async () => {
    const b = await bereich(BEIDES);
    const { schema, schritte } = werkzeug();
    haltIndexAn(b);
    await bauUm(b, schema, { art: 'deleteField', name: 'Vertretung' });
    const antwort = await schritte.readValue(ctx(b), {
      table: 'Team',
      record: 'Cara',
      field: 'Telefon',
    });
    expect(antwort).toMatchObject({ ok: false, code: 'dbRecordStale' });
  });

  it('ist der Index nachgezogen, trifft derselbe Schritt den Datensatz, der heute so heißt', async () => {
    const b = await bereich(BEIDES);
    const { schema, schritte } = werkzeug();
    haltIndexAn(b);
    await bauUm(b, schema, { art: 'deleteField', name: 'Vertretung' });
    backlinks.trageDateienNach(b.wurzel, [b.team, b.folge]);
    const vorher = bestand(b);
    const antwort = await schritte.runDbStep(ctx(b), befehl('db-update', 'Cara'));
    expect(antwort).toMatchObject({ ok: true, record: 'r-00003' });
    expect(getroffen(vorher, bestand(b))).toEqual(['r-00003']);
  });
});

// --- Aktualisierung eines Pakets (AK2) ----------------------------------------------------
//
// Die Lieferung ändert allein `display` beziehungsweise `key`; geschrieben wird
// allein die Kopf-Datei (Aufbau nach `paket-aktualisieren-angaben-auftrag.test.js`).
const SPALTEN = ['Name', 'Vertretung', 'Ersatz', 'Telefon'];
const PAKET_SCHRITTE = SPALTEN.map((name, i) => ({
  n: i + 1,
  op: 'addField',
  field: { name, type: 'string' },
  after: i === 0 ? null : SPALTEN[i - 1],
}));
const paketFelder = () => SPALTEN.map((name) => ({ name, type: 'string' }));
const paketBehaelter = (angabe) =>
  JSON.parse(JSON.stringify({ ...angabe, fields: paketFelder(), schemaSteps: PAKET_SCHRITTE }));
const ROLLEN = { roles: { leser: { read: ['Team'] } }, defaultRole: 'leser' };

function paketKopf(angabe) {
  const mitHerkunft = kopf(Object.entries(angabe).map(([k, w]) => `  ${k}: ${w}`)).replace(
    /( {6}type: string)/g,
    '$1\n      origin: package',
  );
  const schritte = PAKET_SCHRITTE.flatMap((s) => [
    `    - n: ${s.n}`,
    '      op: addField',
    '      field:',
    `        name: ${s.field.name}`,
    '        type: string',
    `      after: ${s.after === null ? 'null' : s.after}`,
    '      package: P-1',
    `      packageStep: ${s.n}`,
  ]);
  return mitHerkunft.replace(
    '  lastId: 4',
    ['  lastId: 4', '  schemaSteps:', ...schritte].join('\n'),
  );
}

const dateiListe = (z) => [{ path: 'Team.md', sha256: z.repeat(64) }];

function legePaketAn(wurzel, vorherAngabe) {
  fs.writeFileSync(path.join(wurzel, 'Team.md'), paketKopf(vorherAngabe), 'utf8');
  fs.writeFileSync(
    path.join(wurzel, 'Bibliothek.md'),
    [
      '---',
      'db-database:',
      '  name: Bibliothek',
      '  roles:',
      '    leser:',
      '      read: [Team]',
      '  defaultRole: leser',
      '---',
      '',
    ].join('\n'),
    'utf8',
  );
  const merk = {
    schemaVersion: 3,
    package: { id: 'P-1', revision: 1, name: 'Bibliothek', version: '1.0' },
    importedAt: '2026-11-02T10:00:00Z',
    transaction: '1',
    files: dateiListe('a'),
    tables: {
      Team: {
        storage: 'table',
        definition: paketBehaelter(vorherAngabe),
        localStep: 4,
        fields: SPALTEN.map((n, k) => ({
          row: k + 1,
          package: n,
          local: n,
          state: 'linked',
          touched: [],
        })),
        orderTouched: false,
        declined: [],
      },
    },
    ...ROLLEN,
  };
  fs.writeFileSync(path.join(wurzel, 'Area_Package.mdda'), JSON.stringify(merk, null, 2), 'utf8');
}

describe('Aktualisierung eines Pakets, danach sofort der Schritt über «Cara» (AK2)', () => {
  for (const [name, vorherAngabe, nachherAngabe] of [
    ['das Paket ändert die Anzeige-Form', { display: 'Vertretung' }, { display: 'Name' }],
    [
      'das Paket ändert den Schlüssel, der den Namen liefert',
      { key: 'Vertretung' },
      { key: 'Name' },
    ],
  ])
    for (const keyword of ['db-update', 'db-delete'])
      it(`${name}: ${keyword} ohne Meldung hält mit Grund an und schreibt nichts`, async () => {
        const b = await bereich([], false, (wurzel) => legePaketAn(wurzel, vorherAngabe));
        const { schema, schritte } = werkzeug();
        const aktualisierung = erzeugePaketAktualisierung({ schemaAuftrag: schema });
        const lieferung = {
          beschreibung: {
            id: 'P-1',
            revision: 2,
            name: 'Bibliothek',
            version: '2.0',
            created: '2026-11-20T10:00:00Z',
            files: dateiListe('d'),
          },
          tabellen: { Team: { storage: 'table', behaelter: paketBehaelter(nachherAngabe) } },
        };
        haltIndexAn(b);
        const v = await aktualisierung.vorschau(b.wurzel, { lieferung });
        expect(v.ok, JSON.stringify(v)).toBe(true);
        const um = await aktualisierung.wende(b.wurzel, { lieferung, signatur: v.signatur });
        expect(um.ok, JSON.stringify(um)).toBe(true);
        const [schluessel, wert] = Object.entries(nachherAngabe)[0];
        expect(fs.readFileSync(b.team, 'utf8')).toContain(`  ${schluessel}: ${wert}`);
        const vorher = bestand(b);
        const antwort = await schritte.runDbStep(ctx(b), befehl(keyword, 'Cara'));
        expect({ code: antwort.code, getroffen: getroffen(vorher, bestand(b)) }).toEqual({
          code: 'dbRecordStale',
          getroffen: [],
        });
      });
});

// --- Negativ (AK3) ------------------------------------------------------------------------
describe('Gegenproben: ohne Umbau und nach den übrigen Schema-Schritten wie bisher (AK3)', () => {
  for (const fall of NAMEN_BLEIBEN)
    for (const keyword of ['db-update', 'db-delete'])
      it(`${fall.name}: ${keyword} ohne Meldung trifft den Datensatz, der so heißt`, async () => {
        const b = await bereich(fall.angaben, fall.gerade);
        const { schema, schritte } = werkzeug();
        haltIndexAn(b);
        await bauUm(b, schema, fall.schritt);
        const vorher = bestand(b);
        const antwort = await schritte.runDbStep(ctx(b), befehl(keyword, 'Cara'));
        expect(antwort).toMatchObject({ ok: true, record: 'r-00004' });
        expect(getroffen(vorher, bestand(b))).toEqual(['r-00004']);
      });

  for (const [name, angaben] of [
    ['über die Anzeige-Form', DISPLAY],
    ['über den Schlüssel, der den Namen liefert', SCHLUESSEL],
  ])
    for (const keyword of ['db-update', 'db-delete'])
      it(`ohne Umbau ${name}: ${keyword} trifft den Datensatz, der so heißt`, async () => {
        const b = await bereich(angaben);
        const { schritte } = werkzeug();
        const vorher = bestand(b);
        const antwort = await schritte.runDbStep(ctx(b), befehl(keyword, 'Cara'));
        expect(antwort).toMatchObject({ ok: true, record: 'r-00004' });
        expect(getroffen(vorher, bestand(b))).toEqual(['r-00004']);
      });

  it('über die Kennung trifft der Schritt nach dem Umbau ohne Meldung den genannten Datensatz', async () => {
    const b = await bereich(BEIDES);
    const { schema, schritte } = werkzeug();
    haltIndexAn(b);
    await bauUm(b, schema, { art: 'deleteField', name: 'Vertretung' });
    const vorher = bestand(b);
    const antwort = await schritte.runDbStep(ctx(b), befehl('db-update', 'r-00004'));
    expect(antwort).toMatchObject({ ok: true, record: 'r-00004' });
    expect(getroffen(vorher, bestand(b))).toEqual(['r-00004']);
  });

  it('ein Name mit Leerraum am Rand trifft denselben Datensatz wie ohne', async () => {
    const b = await bereich(DISPLAY);
    const { schritte } = werkzeug();
    const antwort = await schritte.runDbStep(ctx(b), befehl('db-update', '  Cara '));
    expect(antwort).toMatchObject({ ok: true, record: 'r-00004' });
  });
});

// --- Kartei-Form --------------------------------------------------------------------------
//
// Der Vergleich am Treffer liest den Namen einer Karteikarte aus ihrem
// Dateikopf, der Index führt ihn aus seinen beschnittenen Werten. Beide Wege
// müssen für jede Schreibweise eines Werts denselben Namen ergeben; sonst
// hielte der Schritt eine Karte für überholt, die niemand geändert hat.
const karteiTabelle = (display) =>
  [
    '---',
    'db-table:',
    '  storage: cards',
    '  fields:',
    '    - name: Name',
    '    - name: Ort',
    '    - name: Telefon',
    `  display: ${display}`,
    '  lastId: 6',
    '---',
    '',
    'Je Person eine Karteikarte in diesem Ordner.',
    '',
  ].join('\n');

const karte = (kennung, name, ort) =>
  [
    '---',
    `db-record: ${kennung}`,
    `Name: ${name}`,
    `Ort: ${ort}`,
    'Telefon: 100',
    '---',
    '',
    '# Karte',
    '',
  ].join('\n');

// Name und Ort überkreuz bei r-00001 und r-00002; dahinter je eine Schreibweise.
const KARTEN = [
  ['r-00001', 'Cara', 'Dora'],
  ['r-00002', 'Dora', 'Cara'],
  ['r-00003', '2024', 'Zahl'],
  ['r-00004', '2026-12-23', 'Datum'],
  ['r-00005', 'true', 'Wahrheitswert'],
  ['r-00006', "'  Rand  '", 'Leerraum'],
];

function legeKarteiAn(wurzel) {
  const ordner = path.join(wurzel, 'Personen');
  fs.mkdirSync(ordner);
  fs.writeFileSync(path.join(ordner, 'Personen.md'), karteiTabelle('Name'), 'utf8');
  for (const [kennung, name, ort] of KARTEN)
    fs.writeFileSync(path.join(ordner, `${kennung}.md`), karte(kennung, name, ort), 'utf8');
}

const kartenStand = (b) =>
  Object.fromEntries(
    KARTEN.map(([kennung]) => [
      kennung,
      fs.readFileSync(path.join(b.wurzel, 'Personen', `${kennung}.md`), 'utf8'),
    ]),
  );

const kartenBefehl = (datensatz) => ({
  line: 1,
  blockLine: 1,
  keyword: 'db-update',
  args: ['Personen', datensatz],
  source: null,
  position: null,
  pairs: [{ key: 'Telefon', value: '999' }],
});

describe('Kartei-Form: der Name am Treffer gleicht dem Namen im Index (AK1, AK3)', () => {
  for (const [kennung, name] of [
    ['r-00001', 'Cara'],
    ['r-00003', '2024'],
    ['r-00004', '2026-12-23'],
    ['r-00005', 'true'],
    ['r-00006', 'Rand'],
  ])
    it(`ohne Umbau trifft db-update über «${name}» die Karte, die so heißt`, async () => {
      const b = await bereich(DISPLAY, false, legeKarteiAn);
      const { schritte } = werkzeug();
      const vorher = kartenStand(b);
      const antwort = await schritte.runDbStep(ctx(b), kartenBefehl(name));
      expect(antwort).toMatchObject({ ok: true, record: kennung });
      expect(getroffen(vorher, kartenStand(b))).toEqual([kennung]);
    });

  // Die Definition ändert hier kein Schema-Auftrag der Anwendung, sondern ein
  // Schreiben an ihr vorbei: Weg A prüft am Treffer und deckt auch das.
  it('ändert ein anderes Programm die Anzeige-Form, hält der Schritt an und schreibt nichts', async () => {
    const b = await bereich(DISPLAY, false, legeKarteiAn);
    const { schritte } = werkzeug();
    haltIndexAn(b);
    fs.writeFileSync(path.join(b.wurzel, 'Personen', 'Personen.md'), karteiTabelle('Ort'), 'utf8');
    const vorher = kartenStand(b);
    const antwort = await schritte.runDbStep(ctx(b), kartenBefehl('Cara'));
    expect({ antwort, getroffen: getroffen(vorher, kartenStand(b)) }).toEqual({
      antwort: { ok: false, code: 'dbRecordStale', detail: { table: 'Personen', record: 'Cara' } },
      getroffen: [],
    });
  });
});

// Eine Liste in der Anzeige-Spalte: Der Index führt ihre Einträge beschnitten
// und ohne leere, die Datei trägt sie zeichengenau. Vor der einen Funktion für
// beide Wege (`karteikartenName`) hielt der Schritt die Fälle K3a und K4 für
// überholt, obwohl niemand die Karte geändert hatte.
const LISTEN_KENNUNG = 'r-00001';

async function karteiMitName(wert) {
  const b = await bereich(DISPLAY, false, (wurzel) => {
    const ordner = path.join(wurzel, 'Personen');
    fs.mkdirSync(ordner);
    fs.writeFileSync(path.join(ordner, 'Personen.md'), karteiTabelle('Name'), 'utf8');
    fs.writeFileSync(path.join(ordner, 'Karte.md'), karte(LISTEN_KENNUNG, wert, 'Bern'), 'utf8');
  });
  return { ...b, karte: path.join(b.wurzel, 'Personen', 'Karte.md') };
}

const nameImIndex = (b) => store.indexes.get(b.wurzel).recordsPerFile.get(b.karte)[0].display;

async function sprichAn(b, angabe) {
  const { schritte } = werkzeug();
  const vorher = fs.readFileSync(b.karte, 'utf8');
  const antwort = await schritte.runDbStep(ctx(b), kartenBefehl(angabe));
  return {
    ergebnis: antwort.ok ? antwort.record : antwort.code,
    geschrieben: fs.readFileSync(b.karte, 'utf8') !== vorher,
  };
}

describe('Kartei-Form: eine Liste in der Anzeige-Spalte (AK1, AK3)', () => {
  const SCHREIBT = { ergebnis: LISTEN_KENNUNG, geschrieben: true };

  for (const [fall, name, wert, imIndex] of [
    ['K0', 'einfacher Text-Wert', 'Cara', 'Cara'],
    ['K1', 'Liste mit einem Eintrag', '[Cara]', 'Cara'],
    ['K2', 'Liste mit zwei Einträgen ohne Leerraum am Rand', '[Cara, Dora]', 'Cara, Dora'],
    ['K3a', 'Liste, Leerzeichen am inneren Rand', '["Cara ", "Dora"]', 'Cara, Dora'],
    ['K3b', 'Liste, Leerzeichen nur am äußeren Rand', '[" Cara", "Dora "]', 'Cara, Dora'],
    ['K4', 'Liste mit leerem Eintrag', '["Cara", "", "Dora"]', 'Cara, Dora'],
  ])
    it(`${fall} ${name}: über den Namen im Index schreibt der Schritt`, async () => {
      const b = await karteiMitName(wert);
      expect(nameImIndex(b)).toBe(imIndex);
      expect(await sprichAn(b, nameImIndex(b))).toEqual(SCHREIBT);
    });

  for (const [fall, wert] of [
    ['K3a', '["Cara ", "Dora"]'],
    ['K4', '["Cara", "", "Dora"]'],
  ])
    it(`${fall}: über die Kennung schreibt der Schritt`, async () => {
      const b = await karteiMitName(wert);
      expect(await sprichAn(b, LISTEN_KENNUNG)).toEqual(SCHREIBT);
    });

  for (const [fall, name, alt, neu] of [
    ['K5a', 'Text-Wert', 'Cara', 'Berta'],
    ['K5b', 'Liste', '[Cara, Dora]', '[Cara, Berta]'],
  ])
    it(`${fall} ${name}: nach dem Index-Stand umbenannt, hält der Schritt an und schreibt nichts`, async () => {
      const b = await karteiMitName(alt);
      haltIndexAn(b);
      fs.writeFileSync(b.karte, karte(LISTEN_KENNUNG, neu, 'Bern'), 'utf8');
      expect(await sprichAn(b, nameImIndex(b))).toEqual({
        ergebnis: 'dbRecordStale',
        geschrieben: false,
      });
    });

  it('roher Dateikopf und bereinigte Werte des Index ergeben denselben Namen', () => {
    const text = { fields: [{ name: 'Name', type: 'string' }], display: 'Name' };
    const jaNein = { fields: [{ name: 'Name', type: 'boolean' }], display: 'Name' };
    for (const [roh, definition, name] of [
      [{ Name: 'Cara' }, text, 'Cara'],
      [{ Name: '  Cara ' }, text, 'Cara'],
      [{ Name: ['Cara', 'Dora'] }, text, 'Cara, Dora'],
      [{ Name: ['Cara ', 'Dora'] }, text, 'Cara, Dora'],
      [{ Name: [' Cara', 'Dora '] }, text, 'Cara, Dora'],
      [{ Name: ['Cara', '', 'Dora'] }, text, 'Cara, Dora'],
      [{ Name: 2024 }, text, '2024'],
      [{ Name: true }, text, 'true'],
      [{ Name: true }, jaNein, 'x'],
      [{ Name: false }, jaNein, ''],
      [{ Name: [true, false] }, jaNein, 'x, '],
      [{ Name: null }, text, ''],
      [{ Ort: 'Bern' }, text, ''],
    ]) {
      const fall = JSON.stringify(roh);
      expect(karteikartenName(roh, definition), fall).toBe(name);
      expect(karteikartenName(extractProperties(roh), definition), fall).toBe(name);
    }
    // Ohne lesbaren Dateikopf der leere Name, ohne Anzeige-Spalte keiner.
    expect(karteikartenName(null, text)).toBe('');
    expect(karteikartenName({ Name: 'Cara' }, { fields: text.fields })).toBeNull();
  });
});

// Randnotiz 3 der Prüfer zu 4T-002399: Die Kopf-Datei wird gelöscht und unter
// demselben Namen ohne Definition neu angelegt; der Index ordnet die
// Folge-Datei nicht neu zu und führt die alten Namen weiter.
describe('Kopf-Datei ohne Definition neu angelegt, der Index führt die alten Namen (AK1)', () => {
  for (const keyword of ['db-update', 'db-delete'])
    it(`${keyword} über «Cara» schreibt nichts`, async () => {
      const b = await bereich(DISPLAY);
      const { schritte } = werkzeug();
      haltIndexAn(b);
      fs.rmSync(b.team);
      fs.writeFileSync(b.team, '# Team\n\nOhne Definition.\n', 'utf8');
      const vorher = fs.readFileSync(b.folge, 'utf8');
      const antwort = await schritte.runDbStep(ctx(b), befehl(keyword, 'Cara'));
      expect(antwort.ok, JSON.stringify(antwort)).toBe(false);
      expect(fs.readFileSync(b.folge, 'utf8')).toBe(vorher);
      expect(fs.readFileSync(b.team, 'utf8')).toBe('# Team\n\nOhne Definition.\n');
    });
});
