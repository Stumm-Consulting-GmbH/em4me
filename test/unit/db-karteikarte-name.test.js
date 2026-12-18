// 4T-002637 (Epic 3E-000268, Story 4S-001208, F8 A): Der Name einer neuen
// Karteikarte beim Einlesen einer CSV-Datei in eine Kartei-Tabelle, und der
// Schlüssel, der allein aus der Datei kommt.
//
// **Zwei Ebenen.** Die Tabelle der Ränder läuft an der Namens-Bildung
// (`card-file-name.js`) und prüft für jedes Ergebnis, dass es die Prüfung der
// Schreib-Schnittstelle besteht (`sanitizeNewFileName`, wie in `neueDatei`). Die
// Fälle mit Dateien laufen über die Kanäle an einer echten Schreib-Schnittstelle
// in temporären Ordnern und messen an den Dateien des Ordners.
//
// Die Helfer zum Aufbau der Schnittstelle sind aus
// `db-auftrag-kennung-mitgebracht.test.js` kopiert und nicht importiert, damit die
// Prüfdatei für sich steht.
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
import { verschiebeInPapierkorb } from '../../src/main/documents/papierkorb.js';
import { sanitizeNewFileName } from '../../src/main/area/area-path.js';
import {
  NAMENS_ARTEN,
  erzeugeNamensVergabe,
  tauglicherName,
} from '../../src/main/database/card-file-name.js';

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

function bereich(tabelle, text) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-kennung-'));
  tmpDirs.push(wurzel);
  const kopf = lege(wurzel, tabelle, text);
  return { wurzel, kopf };
}

const rechte = async () => {
  const je = { create: true, update: true, delete: true, define: false };
  return { status: 'ready', rolle: 'pruefer', rechte: { Verlag: je } };
};

// Der Papierkorb eines Löschens von Karteikarten, als Ordner im Bereich.
function papierkorbIn(ordner) {
  fs.mkdirSync(ordner, { recursive: true });
  return (pfad) =>
    verschiebeInPapierkorb(pfad, {
      trashItem: async (ziel) => fs.renameSync(ziel, path.join(ordner, path.basename(ziel))),
    });
}

function schnittstelle(kopf, wurzel) {
  const papierkorb = papierkorbIn(path.join(wurzel, 'Korb'));
  const sicht = () => ({
    status: 'ready',
    sicht: { dbKindsPerFile: new Map([[kopf, ['table']]]) },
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

// Eine Kartei-Tabelle mit Anzeige-Form «name» und eigenem Schlüssel «kuerzel».
const VERLAG = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: name',
  '    - name: kuerzel',
  '  key: kuerzel',
  '  display: name',
  '  lastId: 1',
  '---',
  '',
].join('\n');

function verlagBereich() {
  const b = bereich('Verlag/Verlag.md', VERLAG);
  lege(
    b.wurzel,
    'Verlag/Ada.md',
    ['---', 'db-record: r-00001', 'name: Ada', 'kuerzel: ada', '---', ''].join('\n'),
  );
  return b;
}

const ordnerVon = (b) => path.dirname(b.kopf);
const kopfVon = (b, datei) => fs.readFileSync(path.join(ordnerVon(b), datei), 'utf8');
const namenVon = (plan) =>
  plan.namen.map((g) => [g.art, g.anzahl, g.faelle.map((f) => [f.zeile, f.anzeige, f.datei])]);

// --- Die Tabelle der Ränder -------------------------------------------------------------------

describe('Name der Karteikarte: Ränder der Namens-Bildung (4T-002637, AK4)', () => {
  const faelle = [
    // [Anzeige-Wert, Kennung, belegte Dateien, erwarteter Name, Art]
    ['Ada', null, [], 'Ada', NAMENS_ARTEN.anzeige],
    ['  Ada  ', null, [], 'Ada', NAMENS_ARTEN.anzeige],
    ['AC/DC', null, [], 'AC_DC', NAMENS_ARTEN.bereinigt],
    ['a\\b', null, [], 'a_b', NAMENS_ARTEN.bereinigt],
    ['Was? <Wer>: "x" | *', null, [], 'Was_ _Wer__ _x_ _ _', NAMENS_ARTEN.bereinigt],
    ['Dr.', null, [], 'Dr', NAMENS_ARTEN.bereinigt],
    ['.versteckt', null, [], 'versteckt', NAMENS_ARTEN.bereinigt],
    ['a   b', null, [], 'a b', NAMENS_ARTEN.bereinigt],
    ['x\u0001y', null, [], 'x y', NAMENS_ARTEN.bereinigt],
    ['Ober∕Unter', null, [], 'Ober_Unter', NAMENS_ARTEN.bereinigt],
    ['...', 'r-00007', [], 'r-00007', NAMENS_ARTEN.kennung],
    ['', 'r-00007', [], 'r-00007', NAMENS_ARTEN.kennung],
    ['Bericht.md', 'r-00007', [], 'r-00007', NAMENS_ARTEN.kennung],
    ['', null, [], null, NAMENS_ARTEN.kennung],
    ['Ada', null, ['Ada.md'], 'Ada-2', NAMENS_ARTEN.nummeriert],
    ['Ada', null, ['ada.MD'], 'Ada-2', NAMENS_ARTEN.nummeriert],
    ['Ada', null, ['Ada.md', 'ADA-2.md'], 'Ada-3', NAMENS_ARTEN.nummeriert],
    ['Ada', null, ['Ada.txt'], 'Ada', NAMENS_ARTEN.anzeige],
    ['A/B', null, ['A_B.md'], 'A_B-2', NAMENS_ARTEN.nummeriert],
    ['', 'r-00007', ['r-00007.md'], 'r-00007-2', NAMENS_ARTEN.kennung],
  ];
  for (const [anzeige, kennung, belegt, name, art] of faelle) {
    it(`«${anzeige}» mit ${belegt.length} belegten Dateien ergibt ${name}`, () => {
      const ergebnis = erzeugeNamensVergabe(belegt).vergib({ anzeigeWert: anzeige, kennung });
      expect(ergebnis).toEqual({ name, art });
      // Jeder gebildete Name besteht die Prüfung der Schreib-Schnittstelle.
      if (name !== null) {
        expect(tauglicherName(name)).toBe(true);
        expect(sanitizeNewFileName(name)).toBe(`${name}.md`);
      }
    });
  }

  it('die übrigen Namen desselben Plans zählen als belegt, ohne Unterschied der Schreibung', () => {
    const vergabe = erzeugeNamensVergabe([]);
    expect(vergabe.vergib({ anzeigeWert: 'Ada', kennung: null }).name).toBe('Ada');
    expect(vergabe.vergib({ anzeigeWert: 'ADA', kennung: null }).name).toBe('ADA-2');
    expect(vergabe.vergib({ anzeigeWert: 'ada', kennung: null }).name).toBe('ada-3');
  });
});

// --- An der Schreib-Schnittstelle --------------------------------------------------------------

describe('Name der Karteikarte beim Einlesen (4T-002637, AK4, AK5)', () => {
  it('bereinigt, nummeriert und Kennung als Name, jede Abweichung in Vorschau und Bericht', async () => {
    const b = verlagBereich();
    const k = aufbau(b);
    k.quelle([
      'db-record;name;kuerzel',
      ';AC/DC;acdc',
      ';Ada;ada2',
      'r-00009;;leer',
      ';Grace;grace',
    ]);
    const { plan, bericht } = await einlesen(k, 'Verlag', MIT);
    expect(plan.angelegt).toBe(4);
    expect(namenVon(plan)).toEqual([
      [NAMENS_ARTEN.bereinigt, 1, [[2, 'AC/DC', 'AC_DC']]],
      [NAMENS_ARTEN.nummeriert, 1, [[3, 'Ada', 'Ada-2']]],
      [NAMENS_ARTEN.kennung, 1, [[4, '', 'r-00009']]],
    ]);
    expect(bericht.ok).toBe(true);
    expect(namenVon(bericht.bericht)).toEqual(namenVon(plan));
    expect(kopfVon(b, 'AC_DC.md')).toContain('name: AC/DC');
    expect(kopfVon(b, 'Ada-2.md')).toContain('kuerzel: ada2');
    expect(kopfVon(b, 'r-00009.md')).toContain('db-record: r-00009');
    expect(kopfVon(b, 'Grace.md')).toContain('db-record: r-00012');
  });

  it('ohne Anzeige-Wert und ohne Kennung bildet die Schnittstelle den Namen aus der gezogenen Kennung', async () => {
    const b = verlagBereich();
    const k = aufbau(b);
    k.quelle(['name;kuerzel', ';ohne']);
    const { plan, bericht } = await einlesen(k, 'Verlag', {});
    expect(namenVon(plan)).toEqual([[NAMENS_ARTEN.kennung, 1, [[2, '', null]]]]);
    expect(bericht.ok).toBe(true);
    expect(kopfVon(b, 'r-00002.md')).toContain('kuerzel: ohne');
  });

  // Story 4S-001208, AK12: ohne Anzeige-Form heißt die Karteikarte nach der Kennung.
  it('ohne Anzeige-Form (keine Angabe display, kein einteiliger Schlüssel): Name nach der Kennung, in Vorschau und Bericht', async () => {
    const b = bereich(
      'Verlag/Verlag.md',
      VERLAG.replace('  key: kuerzel\n', '').replace('  display: name\n', ''),
    );
    lege(
      b.wurzel,
      'Verlag/Ada.md',
      ['---', 'db-record: r-00001', 'name: Ada', 'kuerzel: ada', '---', ''].join('\n'),
    );
    expect(kopfVon(b, 'Verlag.md')).not.toMatch(/display:|key:/);
    const k = aufbau(b);
    // Zeile 2 bringt eine Kennung mit, Zeile 3 nicht; beide tragen einen Namen.
    k.quelle(['db-record;name;kuerzel', 'r-00005;Grace;gh', ';Alan;at']);
    const { plan, bericht } = await einlesen(k, 'Verlag', MIT);
    expect(plan.angelegt).toBe(2);
    expect(namenVon(plan)).toEqual([
      [
        NAMENS_ARTEN.kennung,
        2,
        [
          [2, '', 'r-00005'],
          [3, '', null],
        ],
      ],
    ]);
    expect(bericht.ok).toBe(true);
    expect(namenVon(bericht.bericht)).toEqual(namenVon(plan));
    expect(kopfVon(b, 'r-00005.md')).toContain('name: Grace');
    expect(kopfVon(b, 'r-00006.md')).toContain('name: Alan');
    for (const name of ['Grace.md', 'Alan.md'])
      expect(fs.existsSync(path.join(ordnerVon(b), name))).toBe(false);
  });

  it('die Angabe nameAusKennung nimmt allein den Wahrheitswert true an', async () => {
    const b = verlagBereich();
    const k = aufbau(b);
    const anweisung = (wert) => ({
      tabelle: 'Verlag/Verlag.md',
      art: 'create',
      werte: { name: '', kuerzel: 'x' },
      karteikarte: { nameAusKennung: wert },
    });
    for (const wert of ['ja', 1, false])
      expect(await k.s.pruefeAuftrag(b.wurzel, { anweisungen: [anweisung(wert)] })).toMatchObject({
        ok: false,
        lagen: [{ code: 'auftragFormUngueltig', feld: 'karteikarte' }],
      });
    expect(await k.s.pruefeAuftrag(b.wurzel, { anweisungen: [anweisung(true)] })).toMatchObject({
      ok: true,
    });
  });

  it('der Schlüssel ist der Wert der Datei, nie der Dateiname (AK5)', async () => {
    const b = verlagBereich();
    const k = aufbau(b);
    // Zeile 2: Dateiname und Schlüssel weichen ab; Zeile 3 nennt keinen Schlüssel.
    k.quelle(['name;kuerzel', 'Grace Hopper;gh', 'Alan;']);
    const { bericht } = await einlesen(k, 'Verlag', {});
    expect(bericht.ok).toBe(true);
    expect(kopfVon(b, 'Grace Hopper.md')).toContain('kuerzel: gh');
    const alan = kopfVon(b, 'Alan.md');
    expect(alan).not.toContain('kuerzel: Alan');
    expect(alan).toMatch(/kuerzel: ('')?\n|kuerzel:\n/);
  });

  it('ohne Spalte des Schlüssels bleibt er leer statt des Dateinamens', async () => {
    const b = verlagBereich();
    const k = aufbau(b);
    k.quelle(['name', 'Linus']);
    const { bericht } = await einlesen(k, 'Verlag', {});
    expect(bericht.ok).toBe(true);
    expect(kopfVon(b, 'Linus.md')).not.toContain('kuerzel: Linus');
  });
});
