// 4T-002635 (Epic 3E-000268, S4, S15, AK2): Der Prüf-Lauf der Schreib-Schnittstelle
// liefert dieselben Lagen wie die Abweisung eines Auftrags, schreibt nichts und
// verbraucht keine Kennung.
//
// **Echte Schreib-Schnittstelle, echte Sperr-Verwaltung, echtes Dateisystem** in
// temporären Ordnern (Muster `db-regel-schluessel.test.js` und
// `db-kartei-schreibweg.test.js`; die Helfer sind kopiert und nicht importiert,
// damit die Prüfdatei für sich steht). Die Regeln hängen über die echte Fabrik
// `erzeugePruefNaht` in der Reihenfolge der Verdrahtung an der Schnittstelle;
// allein die Tabellen-Sicht des Index und die Erlaubnis-Menge sind Fakes.
//
// **«Gleiche Lagen» wird an zwei gleichen Kopien gemessen:** Der Prüf-Lauf läuft
// auf der einen, der Auftrag auf der anderen, und verglichen werden Position,
// Code und der Code der Naht je Lage.
//
// **Die zwei Fragen der Lesung zu O1** stehen als eigene Fälle: zwei
// Anlege-Anweisungen mit demselben Schlüssel und ein Verweis auf eine andere neue
// Zeile desselben Auftrags. Sie schreiben fest, was der Bestand heute liefert.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { LAGEN } from '../../src/main/database/record-auftrag-pruefung.js';
import { REGEL_LAGEN, erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import { berechtigungRegel } from '../../src/main/database/record-regel-berechtigung.js';
import { verweisRegel } from '../../src/main/database/record-regel-verweis.js';
import { schluesselRegel } from '../../src/main/database/record-regel-schluessel.js';
import { pruefregelnRegel } from '../../src/main/database/record-regel-pruefregeln.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';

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

// Alle Ordner und Dateien unter einer Wurzel, Datei für Datei mit Inhalt.
function abbild(wurzel) {
  const eintraege = {};
  const gehe = (ordner) => {
    for (const e of fs.readdirSync(ordner, { withFileTypes: true })) {
      const voll = path.join(ordner, e.name);
      const rel = path.relative(wurzel, voll).split(path.sep).join('/');
      if (e.isDirectory()) {
        eintraege[`${rel}/`] = null;
        gehe(voll);
      } else eintraege[rel] = fs.readFileSync(voll).toString('base64');
    }
  };
  gehe(wurzel);
  return eintraege;
}

// --- Tabellen-Form -------------------------------------------------------------------------

const ORTE = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: Ort',
  '      required: true',
  '  key: Ort',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Basel',
  '```',
  '',
].join('\n');

const KUNDEN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: Nummer',
  '      required: true',
  '    - name: Name',
  '      required: true',
  '    - name: Alter',
  '      type: number',
  '      check:',
  "        rule: 'value >= 0'",
  '        message: Das Alter ist nicht negativ.',
  '    - name: Ort',
  '      type: record',
  '      options:',
  '        table: Orte',
  '  key: Nummer',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| K-1',
  '| Ada',
  '| 36',
  '| r-00001',
  '```',
  '',
].join('\n');

function tabellenBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-prueflauf-'));
  tmpDirs.push(wurzel);
  const orte = lege(wurzel, 'Orte.md', ORTE);
  const kunden = lege(wurzel, 'Kunden.md', KUNDEN);
  return { wurzel, orte, kunden };
}

// Die Erlaubnis-Menge: alles erlaubt, oder ohne «anlegen».
function rechte(anlegen) {
  const je = { create: anlegen, update: true, delete: true, define: false };
  return async () => ({ status: 'ready', rolle: 'pruefer', rechte: { Kunden: je, Orte: je } });
}

// Die Tabellen-Sicht des Index als Fake: bereit, mit den genannten Kopf-Dateien.
function sichtMit(...kopfDateien) {
  return () => ({
    status: 'ready',
    sicht: { dbKindsPerFile: new Map(kopfDateien.map((pfad) => [pfad, ['table']])) },
  });
}

// Eine Schnittstelle wie in der Verdrahtung, mit den Regeln in deren Reihenfolge.
function schnittstelle({ sicht, anlegen = true, aktiv = true, regeln } = {}) {
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG });
  const pruefNaht = erzeugePruefNaht({
    regeln: regeln || [berechtigungRegel, verweisRegel, schluesselRegel, pruefregelnRegel],
    tabellenSicht: sicht,
    rechteFuer: rechte(anlegen),
    fsp: fs.promises,
  });
  return erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
      laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
      herkunft: () => HERKUNFT,
    }),
    erweiterungAktiv: () => aktiv,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
    pruefNaht,
  });
}

function neu(tabelle, werte) {
  return { tabelle, art: 'create', werte };
}

// Position, Code und Code der Naht je Lage; Pfade und Texte bleiben draußen.
function lagenVon(ergebnis) {
  return (ergebnis.lagen || []).map((l) => [l.position, l.code, l.naht ? l.naht.code : null]);
}

// Prüf-Lauf auf einer Kopie, Auftrag auf einer zweiten, gleichen Kopie.
async function beideWege(anweisungen, optionen = {}) {
  const a = tabellenBereich();
  const b = tabellenBereich();
  const geprueft = await schnittstelle({
    sicht: sichtMit(a.kunden, a.orte),
    ...optionen,
  }).pruefeAuftrag(a.wurzel, { anweisungen });
  const ausgefuehrt = await schnittstelle({
    sicht: sichtMit(b.kunden, b.orte),
    ...optionen,
  }).fuehreAuftragAus(b.wurzel, { anweisungen });
  return { geprueft, ausgefuehrt };
}

const GUT = { Nummer: 'K-2', Name: 'Grace', Alter: '40', Ort: 'Basel' };

describe('Prüf-Lauf: dieselben Lagen wie der Auftrag (4T-002635, AK2)', () => {
  const FAELLE = [
    ['leeres Pflichtfeld', { ...GUT, Name: '' }, [0, LAGEN.pflichtFehlt, null]],
    ['typwidriger Wert', { ...GUT, Alter: 'alt' }, [0, LAGEN.typVerletzt, null]],
    [
      'verletzte Prüfregel',
      { ...GUT, Alter: '-1' },
      [0, LAGEN.pruefBefund, REGEL_LAGEN.pruefregelVerletzt],
    ],
    [
      'vergebener Schlüssel',
      { ...GUT, Nummer: 'K-1' },
      [0, LAGEN.pruefBefund, REGEL_LAGEN.schluesselDoppeltImBestand],
    ],
    [
      'nicht auflösbarer Verweis',
      { ...GUT, Ort: 'Bern' },
      [0, LAGEN.pruefBefund, REGEL_LAGEN.verweisZielFehlt],
    ],
  ];

  for (const [name, werte, erwartet] of FAELLE) {
    it(`${name}: Prüf-Lauf und Auftrag weisen mit derselben Lage ab`, async () => {
      const { geprueft, ausgefuehrt } = await beideWege([neu('Kunden.md', werte)]);
      expect(geprueft.ok).toBe(false);
      expect(lagenVon(geprueft)).toEqual([erwartet]);
      expect(lagenVon(geprueft)).toEqual(lagenVon(ausgefuehrt));
      expect(geprueft.code).toBe(ausgefuehrt.code);
    });
  }

  it('fehlende Berechtigung: Prüf-Lauf und Auftrag weisen mit derselben Lage ab', async () => {
    const { geprueft, ausgefuehrt } = await beideWege([neu('Kunden.md', GUT)], {
      anlegen: false,
    });
    expect(lagenVon(geprueft)).toEqual([[0, LAGEN.pruefBefund, REGEL_LAGEN.nichtErlaubt]]);
    expect(lagenVon(geprueft)).toEqual(lagenVon(ausgefuehrt));
  });

  it('mehrere regelwidrige Anweisungen: alle Lagen, je mit Position', async () => {
    const { geprueft, ausgefuehrt } = await beideWege([
      neu('Kunden.md', { ...GUT, Name: '' }),
      neu('Kunden.md', { ...GUT, Nummer: 'K-3' }),
      neu('Kunden.md', { ...GUT, Nummer: 'K-4', Alter: 'alt' }),
    ]);
    expect(lagenVon(geprueft)).toEqual([
      [0, LAGEN.pflichtFehlt, null],
      [2, LAGEN.typVerletzt, null],
    ]);
    expect(lagenVon(geprueft)).toEqual(lagenVon(ausgefuehrt));
  });

  it('regelgerechter Auftrag: «ohne Befund», und der Auftrag läuft durch', async () => {
    const { geprueft, ausgefuehrt } = await beideWege([neu('Kunden.md', GUT)]);
    expect(geprueft).toEqual({ ok: true, ohneBefund: true, lagen: [] });
    expect(ausgefuehrt.ok).toBe(true);
  });

  it('Aus-Zustand: Abweisung wie beim Auftrag', async () => {
    const { geprueft, ausgefuehrt } = await beideWege([neu('Kunden.md', GUT)], { aktiv: false });
    expect(geprueft.code).toBe(LAGEN.erweiterungAus);
    expect(lagenVon(geprueft)).toEqual(lagenVon(ausgefuehrt));
  });
});

describe('Prüf-Lauf: Abhängigkeiten zwischen Anweisungen (Lesung zu O1)', () => {
  it('zwei Anlege-Anweisungen mit demselben Schlüssel: Lage allein an der zweiten', async () => {
    const { geprueft, ausgefuehrt } = await beideWege([
      neu('Kunden.md', GUT),
      neu('Kunden.md', { ...GUT, Name: 'Grace Hopper' }),
    ]);
    expect(lagenVon(geprueft)).toEqual([[1, LAGEN.pruefBefund, REGEL_LAGEN.schluesselDoppelt]]);
    expect(geprueft.lagen[0].naht.positionen).toEqual([0, 1]);
    expect(lagenVon(geprueft)).toEqual(lagenVon(ausgefuehrt));
  });

  it('Verweis auf eine andere neue Zeile desselben Auftrags: aufgelöst, ohne Befund', async () => {
    const { geprueft, ausgefuehrt } = await beideWege([
      neu('Orte.md', { Ort: 'Zürich' }),
      neu('Kunden.md', { ...GUT, Ort: 'Zürich' }),
    ]);
    expect(geprueft).toEqual({ ok: true, ohneBefund: true, lagen: [] });
    expect(ausgefuehrt.ok).toBe(true);
  });
});

describe('Prüf-Lauf: schreibt nichts und verbraucht nichts (4T-002635, AK2)', () => {
  for (const [name, werte] of [
    ['ohne Befund', GUT],
    ['mit Befund in der Prüf-Naht', { ...GUT, Nummer: 'K-1' }],
    ['mit Befund vor der Sperre', { ...GUT, Name: '' }],
  ]) {
    it(`${name}: der Ordner ist Datei für Datei unverändert, ohne Sperr-Ordner`, async () => {
      const t = tabellenBereich();
      const vorher = abbild(t.wurzel);
      await schnittstelle({ sicht: sichtMit(t.kunden, t.orte) }).pruefeAuftrag(t.wurzel, {
        anweisungen: [neu('Kunden.md', werte)],
      });
      expect(abbild(t.wurzel)).toEqual(vorher);
    });
  }

  it('ein Auftrag nach dem Prüf-Lauf vergibt dieselben Kennungen wie ohne ihn', async () => {
    const anweisungen = [
      neu('Kunden.md', GUT),
      neu('Kunden.md', { ...GUT, Nummer: 'K-3' }),
      neu('Orte.md', { Ort: 'Bern' }),
    ];
    const a = tabellenBereich();
    const sa = schnittstelle({ sicht: sichtMit(a.kunden, a.orte) });
    expect((await sa.pruefeAuftrag(a.wurzel, { anweisungen })).ok).toBe(true);
    expect((await sa.pruefeAuftrag(a.wurzel, { anweisungen })).ok).toBe(true);
    const mit = await sa.fuehreAuftragAus(a.wurzel, { anweisungen });
    const b = tabellenBereich();
    const ohne = await schnittstelle({ sicht: sichtMit(b.kunden, b.orte) }).fuehreAuftragAus(
      b.wurzel,
      { anweisungen },
    );
    expect(mit.ok).toBe(true);
    expect(mit.ergebnisse.map((e) => e.id)).toEqual(['r-00002', 'r-00003', 'r-00002']);
    expect(mit.ergebnisse.map((e) => e.id)).toEqual(ohne.ergebnisse.map((e) => e.id));
    expect(fs.readFileSync(a.kunden, 'utf8')).toBe(fs.readFileSync(b.kunden, 'utf8'));
  });
});

// --- Kartei-Form ---------------------------------------------------------------------------

const AUTOREN = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: name',
  '      required: true',
  '    - name: ort',
  '  key: name',
  '  lastId: 2',
  '---',
  '',
  'Autoren des Verlags, je Autor eine Karteikarte.',
  '',
].join('\n');

function kartei() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-prueflauf-kartei-'));
  tmpDirs.push(wurzel);
  const autoren = lege(wurzel, 'Autoren/Autoren.md', AUTOREN);
  lege(wurzel, 'Autoren/Ada.md', ['---', 'db-record: r-00001', 'name: Ada', '---', ''].join('\n'));
  lege(
    wurzel,
    'Autoren/Alan.md',
    ['---', 'db-record: r-00002', 'name: Alan Turing', '---', ''].join('\n'),
  );
  return { wurzel, autoren };
}

const neueKarte = (name) => ({
  tabelle: 'Autoren/Autoren.md',
  art: 'create',
  karteikarte: { name },
});

describe('Prüf-Lauf in der Kartei-Form (4T-002635, AK2)', () => {
  for (const [name, karte, erwartet] of [
    ['regelgerecht', 'Grace Hopper', []],
    ['vorhandene Datei', 'Ada', [[0, LAGEN.karteiDateiVorhanden, null]]],
    [
      'vergebener Schlüssel',
      'Alan Turing',
      [[0, LAGEN.pruefBefund, REGEL_LAGEN.schluesselDoppeltImBestand]],
    ],
  ]) {
    it(`${name}: dieselben Lagen wie der Auftrag, und der Prüf-Lauf schreibt nichts`, async () => {
      const a = kartei();
      const b = kartei();
      const optionen = { regeln: [schluesselRegel] };
      const vorher = abbild(a.wurzel);
      const geprueft = await schnittstelle({
        sicht: sichtMit(a.autoren),
        ...optionen,
      }).pruefeAuftrag(a.wurzel, { anweisungen: [neueKarte(karte)] });
      expect(abbild(a.wurzel)).toEqual(vorher);
      const ausgefuehrt = await schnittstelle({
        sicht: sichtMit(b.autoren),
        ...optionen,
      }).fuehreAuftragAus(b.wurzel, { anweisungen: [neueKarte(karte)] });
      expect(lagenVon(geprueft)).toEqual(erwartet);
      expect(lagenVon(geprueft)).toEqual(lagenVon(ausgefuehrt));
      expect(geprueft.ok).toBe(erwartet.length === 0);
      expect(ausgefuehrt.ok).toBe(erwartet.length === 0);
      if (geprueft.ok) expect(ausgefuehrt.ergebnisse.map((e) => e.id)).toEqual(['r-00003']);
    });
  }
});
