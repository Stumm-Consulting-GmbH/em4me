// Welchen Datensatz treffen `db-update` und `db-delete` über den Anzeige-Namen,
// nachdem sich die Definition einer GETEILTEN Tabelle bei laufendem Index
// geändert hat (4T-002399)?
//
// **Alles echt, nichts gestellt:** Bereichs-Index samt Datei-Beobachter über
// einem Wegwerf-Ordner, die Schreib-Schnittstelle der Datenbank mit Sperren,
// Absichts-Protokoll und Wiederanlauf, der Workflow-Schritt. Aufbau nach
// `db-index-eigene-schreibvorgaenge.test.js`. Gewartet wird auf einen Zustand
// und nie auf eine Frist: Der Index ist nachgezogen, sobald der Datensatz der
// Kopf-Datei unter seinem NEUEN Anzeige-Namen gefunden wird.
//
// **Der Fall:** «Team» führt je Person Name und Vertretung. Erst ist die
// Vertretung die Anzeige-Form, dann der Name. Cara wird von Dora vertreten und
// Dora von Cara; «Cara» benennt also vorher den Datensatz von Dora und nachher
// den von Cara. Beide liegen in der Folge-Datei.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { merkeZwischenspeicher, warteAufZwischenspeicher } from './index-abbau-helfer.js';

const require = createRequire(import.meta.url);
const backlinks = require('../../src/main/backlinks.js');
const store = require('../../src/main/index/store.js');
const { vergissAlleDefinitionen } = require('../../src/main/index/datensatz-erfassung.js');
const { zwischenspeicherLeeren } = require('../../src/main/index/datensatz-zugriff.js');
const {
  loeseDatensatzVerweis,
  verweisZiel,
} = require('../../src/main/index/datensatz-verweis-aufloesung.js');
const { erzeugeSchreibSchnittstelle } = require('../../src/main/database/record-auftrag.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
const { erzeugeAbsichtsProtokoll } = require('../../src/main/database/intent-log.js');
const { erzeugeWiederanlauf } = require('../../src/main/database/intent-recovery.js');
const { createWorkflowDbSteps } = require('../../src/main/workflows/workflow-db-steps.js');

const BESITZER = 'geteilte-tabelle';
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

function kopf(anzeige) {
  return [
    '---',
    'doc-part: v1|1|Team',
    'db-table:',
    '  fields:',
    '    - name: Name',
    '    - name: Vertretung',
    '    - name: Telefon',
    `  display: ${anzeige}`,
    '  lastId: 6',
    '---',
    '',
    '```perspective-records',
    '|- id="r-00001"',
    '| Anna',
    '| Bert',
    '| 101',
    '|- id="r-00002"',
    '| Bert',
    '| Anna',
    '| 102',
    '',
  ].join('\n');
}

const FOLGE = [
  '---',
  'doc-part: v1|2|Team',
  'db-fields: Name | Vertretung | Telefon',
  '---',
  '|- id="r-00003"',
  '| Cara',
  '| Dora',
  '| 103',
  '|- id="r-00004"',
  '| Dora',
  '| Cara',
  '| 104',
  '|- id="r-00005"',
  '| Eva',
  '| Fred',
  '| 105',
  '|- id="r-00006"',
  '| Eva',
  '| Eva',
  '| 106',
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

async function bereich(anzeige = 'Vertretung') {
  const wurzel = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-geteilt-')));
  wurzeln.push(wurzel);
  const b = {
    wurzel,
    team: path.join(wurzel, 'Team.md'),
    folge: path.join(wurzel, 'Team•part-00002.md'),
    notiz: path.join(wurzel, 'Notiz.md'),
  };
  fs.writeFileSync(b.team, kopf(anzeige), 'utf8');
  fs.writeFileSync(b.folge, FOLGE, 'utf8');
  fs.writeFileSync(b.notiz, '# Notiz\n', 'utf8');
  await baueIndex(b);
  return b;
}

const eintrag = (b) => store.indexes.get(b.wurzel);
const benannt = (b, name) => loeseDatensatzVerweis(eintrag(b), b.team, name);

// Die Definition ändert sich auf der Platte; der Beobachter des Index meldet
// es. Fertig, sobald die Kopf-Datei ihren Datensatz neu benennt.
async function stelleAnzeigeUm(b, anzeige) {
  fs.writeFileSync(b.team, kopf(anzeige), 'utf8');
  const erwartet = anzeige === 'Name' ? 'r-00001' : 'r-00002';
  await vi.waitFor(() => expect(benannt(b, 'Anna').kennung).toBe(erwartet), {
    timeout: 8000,
    interval: 20,
  });
}

function schritte() {
  const leseKonfig = async () => undefined;
  const sperrVerwaltung = erzeugeSperrVerwaltung({ leseKonfig });
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, leseKonfig });
  const schreibSchnittstelle = erzeugeSchreibSchnittstelle({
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
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-028' }),
    warteAbstaende: [],
  });
  return createWorkflowDbSteps({
    schreibSchnittstelle,
    sperrVerwaltung,
    datenbankAktiv: () => true,
    backlinks,
  });
}

const ctx = (b) => ({ root: b.wurzel, event: { sender: { id: 7 } } });
const aendere = (datensatz) => ({
  line: 1,
  blockLine: 1,
  keyword: 'db-update',
  args: ['Team', datensatz],
  source: null,
  position: null,
  pairs: [{ key: 'Telefon', value: '999' }],
});
const loesche = (datensatz) => ({
  line: 1,
  blockLine: 1,
  keyword: 'db-delete',
  args: ['Team', datensatz],
  source: null,
  position: null,
});

// Was von jedem Datensatz der Folge-Datei auf der Platte steht.
function bestand(b) {
  const text = fs.readFileSync(b.folge, 'utf8');
  return Object.fromEntries(
    [...text.matchAll(/\|- id="(r-\d{5})"\n\| (.*)\n\| (.*)\n\| (.*)/g)].map((m) => [
      m[1],
      `${m[2]}/${m[4]}`,
    ]),
  );
}

const UNBERUEHRT = {
  'r-00003': 'Cara/103',
  'r-00004': 'Dora/104',
  'r-00005': 'Eva/105',
  'r-00006': 'Eva/106',
};

describe('Workflow-Schritt über den Anzeige-Namen nach geänderter Definition (4T-002399)', () => {
  it('db-update trifft den Datensatz, der heute so heißt, und keinen anderen', async () => {
    const b = await bereich();
    await stelleAnzeigeUm(b, 'Name');
    const ergebnis = await schritte().runDbStep(ctx(b), aendere('Cara'));
    expect(ergebnis).toMatchObject({ ok: true, record: 'r-00003' });
    expect(bestand(b)).toEqual({ ...UNBERUEHRT, 'r-00003': 'Cara/999' });
  });

  it('db-delete löscht den Datensatz, der heute so heißt, und keinen anderen', async () => {
    const b = await bereich();
    await stelleAnzeigeUm(b, 'Name');
    const ergebnis = await schritte().runDbStep(ctx(b), loesche('Cara'));
    const { 'r-00003': _fort, ...ohneCara } = UNBERUEHRT;
    expect(ergebnis).toMatchObject({ ok: true, record: 'r-00003' });
    expect(bestand(b)).toEqual(ohneCara);
  });

  it('ein heute doppelter Name wird als uneindeutig abgewiesen, und es wird nichts geschrieben', async () => {
    const b = await bereich();
    await stelleAnzeigeUm(b, 'Name');
    const ergebnis = await schritte().runDbStep(ctx(b), loesche('Eva'));
    expect({ code: ergebnis.code, bestand: bestand(b) }).toEqual({
      code: 'dbRecordAmbiguous',
      bestand: UNBERUEHRT,
    });
  });

  it('der Platzhalter liest den Wert des Datensatzes, der heute so heißt', async () => {
    const b = await bereich();
    await stelleAnzeigeUm(b, 'Name');
    const ergebnis = await schritte().readValue(ctx(b), {
      table: 'Team',
      record: 'Cara',
      field: 'Telefon',
    });
    expect(ergebnis).toEqual({ ok: true, value: '103' });
  });

  it('der Klick auf [[Team#^Cara]] führt auf den Datensatz, der heute so heißt', async () => {
    const b = await bereich();
    await stelleAnzeigeUm(b, 'Name');
    expect(verweisZiel(eintrag(b), b.team, 'Cara')).toEqual({
      tabelle: b.team,
      kennung: 'r-00003',
    });
  });
});

describe('Gegenproben', () => {
  it('nach frischem Index-Aufbau ändert und löscht derselbe Schritt den richtigen Datensatz', async () => {
    const b = await bereich();
    await stelleAnzeigeUm(b, 'Name');
    await baueIndexAb([b.wurzel]);
    await baueIndex(b);
    const s = schritte();
    expect(await s.runDbStep(ctx(b), aendere('Cara'))).toMatchObject({
      ok: true,
      record: 'r-00003',
    });
    expect(bestand(b)).toEqual({ ...UNBERUEHRT, 'r-00003': 'Cara/999' });
    expect(await s.runDbStep(ctx(b), loesche('Cara'))).toMatchObject({
      ok: true,
      record: 'r-00003',
    });
    const { 'r-00003': _fort, ...rest } = UNBERUEHRT;
    expect(bestand(b)).toEqual(rest);
    expect((await s.runDbStep(ctx(b), loesche('Eva'))).code).toBe('dbRecordAmbiguous');
  });

  it('über die Kennung trifft der Schritt auch ohne Neuaufbau den richtigen Datensatz', async () => {
    const b = await bereich();
    await stelleAnzeigeUm(b, 'Name');
    const ergebnis = await schritte().runDbStep(ctx(b), aendere('r-00003'));
    expect(ergebnis).toMatchObject({ ok: true, record: 'r-00003' });
    expect(bestand(b)).toEqual({ ...UNBERUEHRT, 'r-00003': 'Cara/999' });
  });

  it('ein Datensatz der Kopf-Datei wird nach der Änderung richtig getroffen', async () => {
    const b = await bereich();
    await stelleAnzeigeUm(b, 'Name');
    const ergebnis = await schritte().runDbStep(ctx(b), aendere('Anna'));
    expect(ergebnis).toMatchObject({ ok: true, record: 'r-00001' });
  });

  it('ein Name, den es nicht gibt, wird abgewiesen und schreibt nichts', async () => {
    const b = await bereich('Telefon');
    await stelleAnzeigeUm(b, 'Name');
    const ergebnis = await schritte().runDbStep(ctx(b), loesche('Zora'));
    expect(ergebnis.code).toBe('dbRecordUnknown');
    expect(bestand(b)).toEqual(UNBERUEHRT);
  });
});
