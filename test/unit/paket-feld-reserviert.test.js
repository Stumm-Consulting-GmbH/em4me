// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 111) zu
// 4T-002668: Ein Paket mit Werten im reservierten Feld `db-record` wird schon
// in der Vorschau abgewiesen, beim Einlesen wie bei der Aktualisierung.
//
// Vorher meldete die Aktualisierung Erfolg mit leerer Tabelle, und das Einlesen
// scheiterte erst nach dem ersten Schritt und ließ Betriebs-Dateien zurück.
// Gemessen wird deshalb am ganzen Bereich, Byte für Byte, an echten
// Paket-Dateien und einer echten Schreib-Schnittstelle in temporären Ordnern.
import { describe, it, expect, afterEach } from 'vitest';

import fs from 'node:fs';
import path from 'node:path';

import { erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { erzeugePaketAktualisierung } from '../../src/main/database/paket-aktualisieren.js';
import { erzeugeDatenSchritt } from '../../src/main/database/paket-aktualisieren-daten.js';
import { ARTEN, erzeugeMarken } from '../../src/main/database/paket-einlesen-marke.js';
import { EINLESE_CODES as C } from '../../src/main/database/paket-einlesen-plan.js';
import { pruefePaketInhalt } from '../../src/main/database/paket-pruefung.js';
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
  paketDateien,
  steckbrief,
  bestand,
  datei,
  kennungen,
  ANGABEN,
  KONFIG,
  ZEITPUNKT,
  HERKUNFT,
  enc,
  sha,
} from './paket-einlesen-aufbau.js';
import { datensatz } from './paket-bereich-helfer.js';

const RESERVIERT = 'konsistenzFeldReserviert';

let verwaltungen = [];
afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  await raeumeEinlesenAuf();
});

// Der ganze Bereich: jeder Ordner und jede Datei mit ihren Bytes, damit eine
// neue Betriebs-Datei ebenso auffällt wie eine geänderte.
function abbild(wurzel) {
  return bestand(wurzel).map((rel) =>
    rel.endsWith('/') ? rel : [rel, fs.readFileSync(datei(wurzel, rel)).toString('base64')],
  );
}

// «Loans» mit einem Feld im Namen der Kennung und drei Datensätzen.
function leihen(werte, name = 'db-record') {
  return [
    '---',
    'db-table:',
    '  fields:',
    '    - name: note',
    `    - name: ${name}`,
    '  lastId: 3',
    '---',
    '',
    '```perspective-records',
    ...werte.flatMap((wert, i) => datensatz(`r-0000${i + 1}`, `Notiz ${i + 1}`, wert)),
    '```',
    '',
  ].join('\n');
}

const EIN_WERT = leihen(['', 'X-7', '']);
const OHNE_WERT = leihen(['', '', '']);

// Eine Karteikarte mit einer zweiten Angabe neben ihrer Kennung.
const karteMit = (id, name, zeile) =>
  ['---', `db-record: ${id}`, `name: ${name}`, zeile, '---', '', `# ${name}`, ''].join('\n');

// --- Einlesen ----------------------------------------------------------------------------

describe('Einlesen: Werte im reservierten Feld weisen in der Vorschau ab (Antwort 111)', () => {
  it('ein Befund je Tabelle, der Bereich bleibt Byte für Byte, keine Betriebs-Datei', async () => {
    const a = await aufbau();
    const vorher = abbild(a.wurzel);
    const paketPfad = await paket({ 'Loans.md': leihen(['A', 'B', '']) });
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan).toMatchObject({ ok: false, code: C.datenRegelwidrig });
    expect(plan.befunde).toEqual([
      expect.objectContaining({
        code: RESERVIERT,
        tabelle: 'Loans',
        pfad: 'Loans.md',
        datei: 'Loans.md',
        feld: 'db-record',
        anzahl: 2,
        id: null,
      }),
    ]);
    expect(abbild(a.wurzel)).toEqual(vorher);
  });

  it('zwei Tabellen mit solchen Werten ergeben zwei Befunde, je Tabelle einen', async () => {
    const a = await aufbau();
    const paketPfad = await paket({
      'Loans.md': leihen(['A', 'B', 'C']),
      'Zweite.md': leihen(['A', '', ''], 'DB-RECORD'),
    });
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan).toMatchObject({ ok: false, code: C.datenRegelwidrig });
    expect(plan.befunde.map((b) => [b.code, b.tabelle, b.feld, b.anzahl])).toEqual([
      [RESERVIERT, 'Loans', 'db-record', 3],
      [RESERVIERT, 'Zweite', 'DB-RECORD', 1],
    ]);
  });

  it('eine Karteikarte mit DB-Record neben ihrer Kennung weist ab', async () => {
    const a = await aufbau();
    const vorher = abbild(a.wurzel);
    const paketPfad = await paket({
      'Personen/Ada.md': karteMit('r-00001', 'Ada', 'DB-Record: X-1'),
    });
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan).toMatchObject({ ok: false, code: C.datenRegelwidrig });
    expect(plan.befunde.map((b) => [b.code, b.tabelle, b.feld, b.anzahl])).toEqual([
      [RESERVIERT, 'Personen', 'DB-Record', 1],
    ]);
    expect(abbild(a.wurzel)).toEqual(vorher);
  });

  it('Datensätze ohne eigene Kennung zählen mit, weil das Einlesen auch sie anlegt', async () => {
    const a = await aufbau();
    const ohneKennung = leihen(['', 'X-7', '']).replace('|- id="r-00002"', '|-');
    const paketPfad = await paket({ 'Loans.md': ohneKennung });
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan).toMatchObject({ ok: false, code: C.datenRegelwidrig });
    expect(plan.befunde.map((b) => [b.code, b.anzahl])).toEqual([[RESERVIERT, 1]]);
  });

  it('Gegenprobe: das Feld ohne Werte und Karteikarten mit db-record allein werden eingelesen', async () => {
    const a = await aufbau();
    const ergebnis = await liesEin(a, await paket({ 'Loans.md': OHNE_WERT }));
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual(['r-00001', 'r-00002', 'r-00003']);
  });
});

// --- Ausgeben ----------------------------------------------------------------------------

describe('Ausgeben: dieselbe Prüfung warnt den Ersteller (Antwort 111)', () => {
  it('nennt den Befund an der Tabelle', async () => {
    const dateien = [{ pfad: 'Loans.md', text: EIN_WERT }];
    const r = await pruefePaketInhalt({ wurzel: path.resolve('/bereich'), dateien });
    expect(r.ok).toBe(true);
    expect(r.tabellen[0].befunde.map((b) => [b.code, b.feld, b.anzahl])).toEqual([
      [RESERVIERT, 'db-record', 1],
    ]);
  });
});

// --- Aktualisierung ----------------------------------------------------------------------

const OHNE_SPAETERE = {
  'Loans.md': null,
  'Personen/Personen.md': null,
  'Personen/Ada.md': null,
  'Personen/Alan.md': null,
  'Library Form.md': null,
};

// Ein Bereich nach dem Einlesen der Fassung 3; `mehr` ergänzt ihre Tabellen.
async function eingelesen(mehr = {}, tables = ['Library']) {
  const a = await aufbau();
  const pfad = await paket(
    { ...OHNE_SPAETERE, 'Library Database.md': steckbrief({ rollen: false }), ...mehr },
    { data: { tables } },
  );
  const ergebnis = await liesEin(a, pfad);
  expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
  return a;
}

// Die Lieferung der Fassung 4 mit «Library» wie bisher und den Texten in `mehr`;
// `tabellen` nennt je weiterer Tabelle Ablage-Form und Dateien, Kopf zuerst.
function lieferung(mehr, tabellen) {
  const texte = { ...paketDateien(), ...OHNE_SPAETERE, ...mehr };
  const eintrag = (storage, pfade) => ({
    storage,
    behaelter: extractFrontmatter(texte[pfade[0]]).data['db-table'],
    dateien: pfade.map((pfad) => ({ pfad, text: texte[pfad] })),
  });
  const alle = {
    Library: eintrag('table', ['Library.md', 'Library•part-00002.md', 'Library.mddl']),
  };
  for (const [name, [storage, ...pfade]] of Object.entries(tabellen))
    alle[name] = eintrag(storage, pfade);
  const files = Object.entries(texte)
    .filter(([, inhalt]) => typeof inhalt === 'string')
    .map(([pfad, inhalt]) => ({ path: pfad, sha256: sha(enc(inhalt)) }));
  return {
    beschreibung: { ...ANGABEN, revision: 4, version: '1.1', files },
    tabellen: alle,
  };
}

// Die Aktualisierung über einem echten Schema-Auftrag samt Datenschritt.
function strecke(a) {
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  verwaltungen.push(verwaltung);
  const klammer = erzeugeAbsichtsProtokoll({ sperrVerwaltung: verwaltung, ...KONFIG });
  const schemaAuftrag = erzeugeSchemaAuftrag({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: klammer,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung: verwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
      laeuft: (v) => klammer.laeuft(v),
    }),
    erweiterungAktiv: () => true,
    rechteFuer: async () => ({ status: 'ready', rolle: null, rechte: {} }),
    ungespeichert: () => false,
    tabellenSicht: a.index.tabellenSicht,
    trageSchrittEin: trageSchemaSchrittEin,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
  });
  const daten = erzeugeDatenSchritt({
    schreibSchnittstelle: a.schreibSchnittstelle,
    trageNach: a.index.trageNach,
    marken: erzeugeMarken({ ...KONFIG, herkunft: () => HERKUNFT, art: ARTEN.aktualisieren }),
  });
  return erzeugePaketAktualisierung({ schemaAuftrag, daten });
}

// Vorschau und, falls sie durchgeht, Anwenden: So misst der Fall am alten Stand,
// was ein Anwender dort wirklich bekam.
async function aktualisiere(a, l) {
  const s = strecke(a);
  const v = await s.vorschau(a.wurzel, { lieferung: l });
  return v.ok ? s.wende(a.wurzel, { lieferung: l, signatur: v.signatur }) : v;
}

describe('Aktualisierung: Werte im reservierten Feld weisen in der Vorschau ab (Antwort 111)', () => {
  it('neue Tabelle mit EINEM Wert in drei Datensätzen: abgewiesen, der gemerkte Stand bleibt', async () => {
    const a = await eingelesen();
    const vorher = abbild(a.wurzel);
    const l = lieferung({ 'Loans.md': EIN_WERT }, { Loans: ['table', 'Loans.md'] });
    const r = await aktualisiere(a, l);
    expect(r).toMatchObject({ ok: false, code: C.datenRegelwidrig });
    expect(r.befunde.map((b) => [b.code, b.tabelle, b.feld, b.anzahl])).toEqual([
      [RESERVIERT, 'Loans', 'db-record', 1],
    ]);
    // Die Merk-Datei mit dem eingespielten Stand gehört zum Abbild.
    expect(vorher.map((e) => e[0])).toContain('Area_Package.mdda');
    expect(abbild(a.wurzel)).toEqual(vorher);
  });

  it('vorhandene Tabelle mit solchen Werten, ohne jede neue Tabelle: ebenso abgewiesen', async () => {
    const a = await eingelesen({ 'Loans.md': OHNE_WERT }, ['Library', 'Loans']);
    const vorher = abbild(a.wurzel);
    const l = lieferung({ 'Loans.md': EIN_WERT }, { Loans: ['table', 'Loans.md'] });
    const r = await aktualisiere(a, l);
    expect(r).toMatchObject({ ok: false, code: C.datenRegelwidrig });
    expect(r.befunde.map((b) => [b.code, b.tabelle, b.anzahl])).toEqual([[RESERVIERT, 'Loans', 1]]);
    expect(abbild(a.wurzel)).toEqual(vorher);
  });

  it('vorhandene Tabelle mit solchen Werten neben einer sauberen neuen: abgewiesen', async () => {
    const a = await eingelesen({ 'Loans.md': OHNE_WERT }, ['Library', 'Loans']);
    const vorher = abbild(a.wurzel);
    const l = lieferung(
      { 'Loans.md': EIN_WERT, 'Neu.md': OHNE_WERT },
      { Loans: ['table', 'Loans.md'], Neu: ['table', 'Neu.md'] },
    );
    const r = await aktualisiere(a, l);
    expect(r).toMatchObject({ ok: false, code: C.datenRegelwidrig });
    expect(r.befunde.map((b) => [b.code, b.tabelle])).toEqual([[RESERVIERT, 'Loans']]);
    expect(abbild(a.wurzel)).toEqual(vorher);
  });

  it('neue Kartei-Tabelle mit DB-Record an einer Karteikarte: abgewiesen', async () => {
    const a = await eingelesen();
    const vorher = abbild(a.wurzel);
    const alles = paketDateien();
    const l = lieferung(
      {
        'Personen/Personen.md': alles['Personen/Personen.md'],
        'Personen/Ada.md': karteMit('r-00001', 'Ada', 'DB-Record: X-1'),
        'Personen/Alan.md': alles['Personen/Alan.md'],
      },
      { Personen: ['cards', 'Personen/Personen.md', 'Personen/Ada.md', 'Personen/Alan.md'] },
    );
    const r = await aktualisiere(a, l);
    expect(r).toMatchObject({ ok: false, code: C.datenRegelwidrig });
    expect(r.befunde.map((b) => [b.code, b.tabelle, b.feld])).toEqual([
      [RESERVIERT, 'Personen', 'DB-Record'],
    ]);
    expect(abbild(a.wurzel)).toEqual(vorher);
  });

  it('Gegenprobe: ohne solche Werte läuft die Aktualisierung durch und legt die Datensätze an', async () => {
    const a = await eingelesen();
    const l = lieferung({ 'Loans.md': OHNE_WERT }, { Loans: ['table', 'Loans.md'] });
    const r = await aktualisiere(a, l);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual(['r-00001', 'r-00002', 'r-00003']);
  });
});
