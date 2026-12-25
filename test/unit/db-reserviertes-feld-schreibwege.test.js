// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 116): Die Wege,
// auf denen Datensätze in eine Tabelle mit dem reservierten Feld «db-record»
// gelangen sollen, außerhalb der Maske. Die beiden Paket-Wege weisen einen Wert
// in diesem Feld ab, bevor etwas geschrieben ist (Nachtrag vom 2026-12-24); auf
// den übrigen Wegen weist ihn erst die Schreib-Schnittstelle ab. Hier steht je
// Weg fest, dass er dann keinen Erfolg meldet und keine Datei verändert.
//
// Die Maske, «Neue Karteikarte», Kopieren und Aufnehmen prüft
// `db-feldname-kennung-reserviert.test.js`.
//
// Echte Module am echten Dateisystem in temporären Ordnern; gestellt sind allein
// die Dialoge und die Index-Sicht.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { createWorkflowDbSteps } from '../../src/main/workflows/workflow-db-steps.js';
import { createDbUrteil } from '../../src/main/workflows/workflow-db-urteil.js';
import { erzeugeKarteiWeichen } from '../../src/main/database/kartei-weichen.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeDatenSchritt } from '../../src/main/database/paket-aktualisieren-daten.js';
import { ARTEN, erzeugeMarken } from '../../src/main/database/paket-einlesen-marke.js';
import { registerDatabaseCsvExportIpc } from '../../src/main/ipc/database-csv-export.js';
import { registerDatabaseCsvImportIpc } from '../../src/main/ipc/database-csv-import.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import {
  ANGABEN,
  HERKUNFT,
  KONFIG,
  ZEITPUNKT,
  aufbau,
  bestand,
  enc,
  lege,
  liesEin,
  paket,
  paketDateien,
  raeumeEinlesenAuf,
  sha,
  steckbrief,
  tempOrdner,
  text,
} from './paket-einlesen-aufbau.js';

let verwaltungen = [];

afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  await raeumeEinlesenAuf();
});

const TABELLE = 'Artikel/Artikel.md';
const FELDER = ['db-record', 'DB-Record'];

// «Artikel» in Tabellen-Form, der Datensatz mit einem Wert im reservierten Feld.
const alsTabelle = (feld) =>
  [
    ...['---', 'db-table:', '  key: name', '  fields:', '    - name: name'],
    ...[`    - name: ${feld}`, '  lastId: 1', '---', '', '```perspective-records'],
    ...['|- id="r-00001"', '| Tisch', '| Alt-7', '```', ''],
  ].join('\n');

const alsKartei = (feld) =>
  [
    ...['---', 'db-table:', '  storage: cards', '  key: name', '  fields:', '    - name: name'],
    ...[`    - name: ${feld}`, '  lastId: 1', '---', ''],
  ].join('\n');
const KARTE = '---\ndb-record: r-00001\nname: Tisch\n---\n\nFreier Text.\n';

// Dieselbe Karte mit einem Wert des Felds «DB-Record» neben der Kennung.
const KARTE_MIT_WERT = KARTE.replace('name: Tisch', 'name: Tisch\nDB-Record: ABC');

const FORMEN = [
  ['Tabellen-Form', (feld) => ({ [TABELLE]: alsTabelle(feld) })],
  ['Kartei-Form', (feld) => ({ [TABELLE]: alsKartei(feld), 'Artikel/Tisch.md': KARTE })],
];
const FAELLE = FORMEN.flatMap(([form, dateien]) => FELDER.map((feld) => [form, feld, dateien]));

// Jede Markdown- und Beleg-Datei des Bereichs mit ihrem Inhalt.
function stand(wurzel) {
  const pfade = bestand(wurzel).filter((p) => /\.(md|mddl)$/.test(p));
  return Object.fromEntries(pfade.map((p) => [p, text(wurzel, p)]));
}

// Ein Bereich mit den genannten Dateien an der echten Schreib-Schnittstelle.
async function bereichMit(dateien) {
  const a = await aufbau({
    vorher: (wurzel) => {
      for (const [pfad, inhalt] of Object.entries(dateien)) lege(wurzel, pfad, inhalt);
    },
  });
  return { ...a, pfad: path.join(a.wurzel, ...TABELLE.split('/')) };
}

function sperren() {
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  verwaltungen.push(verwaltung);
  return verwaltung;
}

// Alle Lage-Codes eines Ergebnisses, auch die in `detail`.
const codes = (r) => (r.lagen || (r.detail && r.detail.lagen) || []).map((lage) => lage.code);

describe('Workflow-Schritte und das reservierte Feld (Nachtrag vom 2026-12-23, Antwort 116)', () => {
  function schritte(a) {
    const modul = createWorkflowDbSteps({
      schreibSchnittstelle: a.schreibSchnittstelle,
      sperrVerwaltung: sperren(),
      datenbankAktiv: () => true,
      backlinks: {
        ensureIndexForDemand: () => {},
        trageDateienNach: () => true,
        datenbankSicht: () => a.index.tabellenSicht(),
      },
    });
    const ctx = { root: a.wurzel, event: { sender: { id: 7 } } };
    return (keyword, args, werte) =>
      modul.runDbStep(ctx, {
        keyword,
        args,
        pairs: Object.entries(werte).map(([key, value]) => ({ key, value })),
      });
  }

  it.each(FAELLE)('db-create, %s, Feld «%s»: Fehlschlag, nichts entsteht', async (_f, feld, d) => {
    const a = await bereichMit(d(feld));
    const vorher = stand(a.wurzel);
    const r = await schritte(a)('db-create', ['Artikel'], { name: 'Stuhl', [feld]: 'ABC' });
    expect(r).toMatchObject({ ok: false, code: 'dbRejected' });
    expect(codes(r)).toEqual(['auftragFeldReserviert']);
    expect(stand(a.wurzel)).toEqual(vorher);
  });

  it.each(FAELLE)('db-update, %s, Feld «%s»: Fehlschlag, nichts geändert', async (_f, feld, d) => {
    const a = await bereichMit(d(feld));
    const vorher = stand(a.wurzel);
    // Auch das zweite, zulässige Feld desselben Schritts bleibt stehen.
    const r = await schritte(a)('db-update', ['Artikel', 'r-00001'], {
      name: 'Hocker',
      [feld]: 'ABC',
    });
    expect(r).toMatchObject({ ok: false, code: 'dbRejected' });
    expect(codes(r)).toEqual(['auftragFeldReserviert']);
    expect(stand(a.wurzel)).toEqual(vorher);
  });

  it.each([
    ['db-record: r-00001', 'db-record: r-00009', 'dbRecordIdByText'],
    ['name: Tisch', 'DB-Record: ABC\nname: Tisch', 'dbFieldByText'],
  ])('Text-Befehl an einer Karteikarte («%s» zu «%s»): abgewiesen', async (alt, neu, code) => {
    const a = await bereichMit({ [TABELLE]: alsKartei('DB-Record'), 'Artikel/Tisch.md': KARTE });
    const urteil = createDbUrteil({
      datenbankAktiv: () => true,
      karteiWeichen: erzeugeKarteiWeichen({
        schreibSchnittstelle: a.schreibSchnittstelle,
        erweiterungAktiv: () => true,
        fsp: fs.promises,
      }),
    });
    const r = await urteil.urteile({
      abs: path.join(a.wurzel, 'Artikel', 'Tisch.md'),
      alterText: KARTE,
      neuerText: KARTE.replace(alt, neu),
      befehl: 'set-property',
    });
    expect(r).toMatchObject({ ok: false, code });
  });
});

describe('CSV und das reservierte Feld (Nachtrag vom 2026-12-23, Antwort 116)', () => {
  function kanaeleFuer(a) {
    const ordner = tempOrdner('em4me-feld-csv-');
    const csv = path.join(ordner, 'artikel.csv');
    const kanaele = new Map();
    const deps = {
      app: { getSystemLocale: () => 'de-DE' },
      dialog: {
        showSaveDialog: async () => ({ canceled: false, filePath: csv }),
        showOpenDialog: async () => ({ canceled: false, filePaths: [csv] }),
        showMessageBox: async () => ({ response: 0 }),
      },
      senderWindow: () => null,
      areaRootForEvent: () => a.wurzel,
      backlinks: {
        ensureIndexForDemand: () => {},
        datenbankSicht: () => a.index.tabellenSicht(),
        bufferTextFor: () => null,
        hatUngespeichertenStand: () => false,
      },
      isMarkdownPath: (p) => /\.md$/i.test(p),
      datenbankAktiv: () => true,
      tForWindow: (_fenster, key) => key,
      leseListentrennzeichen: () => ';',
      leseDezimalzeichen: () => '.',
      schreibSchnittstelle: a.schreibSchnittstelle,
      MAX_EMBED_BYTES: 5 * 1024 * 1024,
    };
    const registriere = (kanal, fn) => kanaele.set(kanal, fn);
    registerDatabaseCsvExportIpc(registriere, deps);
    registerDatabaseCsvImportIpc(registriere, deps);
    const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
    return { ruf, csv };
  }

  const BELEGT = { ok: false, code: 'csvKennungsSpalteBelegt' };

  it.each(FAELLE)('CSV, %s, Feld «%s»: Öffnen und Ausgeben abgewiesen', async (_f, feld, d) => {
    const a = await bereichMit(d(feld));
    const vorher = stand(a.wurzel);
    const k = kanaeleFuer(a);
    const aus = { tabelle: 'Artikel', trennzeichen: ';', schutz: false };
    expect(await k.ruf('database:exportCsv', aus)).toMatchObject(BELEGT);
    expect(fs.existsSync(k.csv)).toBe(false);
    fs.writeFileSync(k.csv, `name;${feld}\nStuhl;ABC\n`, 'utf8');
    expect(await k.ruf('database:csvImportOpen', { tabelle: 'Artikel' })).toMatchObject(BELEGT);
    expect(stand(a.wurzel)).toEqual(vorher);
  });

  it.each(FAELLE)(
    'CSV, %s: Das Feld heißt erst nach der Vorschau «%s», das Einlesen wird abgewiesen',
    async (_f, feld, d) => {
      const a = await bereichMit(d('nummer'));
      const k = kanaeleFuer(a);
      fs.writeFileSync(k.csv, 'name;nummer\nStuhl;ABC\n', 'utf8');
      const offen = await k.ruf('database:csvImportOpen', { tabelle: 'Artikel' });
      const params = { vorgang: offen.vorgang, trennzeichen: ';', angaben: {} };
      const plan = await k.ruf('database:csvImportPlan', params);
      expect(plan).toMatchObject({ ok: true, plan: { einlesbar: true } });
      fs.writeFileSync(a.pfad, d(feld)[TABELLE], 'utf8');
      const vorher = stand(a.wurzel);
      expect(await k.ruf('database:csvImportPlan', params)).toMatchObject(BELEGT);
      const anwenden = { ...params, signatur: plan.plan.signatur };
      expect(await k.ruf('database:csvImportApply', anwenden)).toMatchObject(BELEGT);
      expect(stand(a.wurzel)).toEqual(vorher);
    },
  );
});

describe('Datenbank-Paket und das reservierte Feld (Nachtrag vom 2026-12-23, Antwort 116)', () => {
  const OHNE_ANDERE = {
    'Loans.md': null,
    'Personen/Personen.md': null,
    'Personen/Ada.md': null,
    'Personen/Alan.md': null,
    'Library Form.md': null,
    'Library Database.md': steckbrief({ rollen: false }),
  };

  // Die Dateien von «Artikel» im Paket, je Fall mit einem Wert im Feld.
  const MIT_WERT = [
    ...FELDER.map((feld) => ['Tabellen-Form', feld, { [TABELLE]: alsTabelle(feld) }]),
    ...FELDER.map((feld) => [
      'Kartei-Form',
      feld,
      { [TABELLE]: alsKartei(feld), 'Artikel/Tisch.md': KARTE_MIT_WERT },
    ]),
  ];

  const paketMit = (dateien) =>
    paket({ ...OHNE_ANDERE, ...dateien }, { data: { tables: ['Library', 'Artikel'] } });

  // Nachtrag vom 2026-12-24 (von der Steuerung entschieden, Antwort 234): Die
  // Prüfung der Lieferung weist den Wert ab, bevor etwas geschrieben ist. Der
  // eine Befund nennt Tabelle und Feld, daraus bildet die Oberfläche ihren Satz.
  function erwarteAbweisungVorDemSchreiben(r) {
    expect(r, JSON.stringify(r)).toMatchObject({ ok: false, code: 'datenRegelwidrig' });
    expect(r.befunde).toEqual([
      expect.objectContaining({
        code: 'konsistenzFeldReserviert',
        tabelle: 'Artikel',
        feld: expect.stringMatching(/^db-record$/i),
      }),
    ]);
    expect(r.rueckweg).toBeUndefined();
  }

  it.each(MIT_WERT)('Einlesen, %s, Feld «%s»: vor dem Schreiben abgewiesen', async (_f, _n, d) => {
    const a = await aufbau();
    const pfad = await paketMit(d);
    const vorher = stand(a.wurzel);
    // Schon die Vorschau weist ab; ein Anwenden gibt es danach nicht.
    const r = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad: pfad });
    erwarteAbweisungVorDemSchreiben(r);
    expect(stand(a.wurzel)).toEqual(vorher);
  });

  it.each(FELDER)('Einlesen, Karte allein mit ihrer Kennung, Feld «%s»: gelingt', async (feld) => {
    const a = await aufbau();
    const pfad = await paketMit({ [TABELLE]: alsKartei(feld), 'Artikel/Tisch.md': KARTE });
    expect((await liesEin(a, pfad)).ok).toBe(true);
    expect(text(a.wurzel, 'Artikel/Tisch.md')).toMatch(/^db-record: r-00001$/m);
    expect(text(a.wurzel, 'Artikel/Tisch.md')).toMatch(/^name: Tisch$/m);
  });

  // Die Lage nach einer Aktualisierung, deren Datensätze ausstehen: Die neue
  // Tabelle steht leer beim Empfänger, die Marke liegt.
  it.each(MIT_WERT)(
    '«Datensätze nachtragen…», %s, Feld «%s»: abgewiesen, der Hinweis bleibt',
    async (form, _feld, d) => {
      const kartei = form === 'Kartei-Form';
      const leer = Object.fromEntries(
        Object.entries(d).map(([pfad, inhalt]) => [
          pfad,
          inhalt.replace(/^db-record: .*\n/m, '').replace(/\n```[\s\S]*$/, ''),
        ]),
      );
      const a = await bereichMit(leer);
      const texte = paketDateien({ ...OHNE_ANDERE, ...d });
      const files = Object.entries(texte)
        .filter(([, inhalt]) => typeof inhalt === 'string')
        .map(([pfad, inhalt]) => ({ path: pfad, sha256: sha(enc(inhalt)) }));
      const lieferung = {
        beschreibung: { ...ANGABEN, files },
        tabellen: {
          Artikel: {
            storage: kartei ? 'cards' : 'table',
            behaelter: extractFrontmatter(d[TABELLE]).data['db-table'],
            dateien: Object.entries(d).map(([pfad, inhalt]) => ({ pfad, text: inhalt })),
          },
        },
      };
      const marken = erzeugeMarken({
        ...KONFIG,
        herkunft: () => HERKUNFT,
        art: ARTEN.aktualisieren,
      });
      const angelegt = await marken.legeAn(a.wurzel, {
        vorgang: 7,
        zeitpunkt: ZEITPUNKT,
        phase: 'daten',
        paket: { name: ANGABEN.name, kennung: ANGABEN.id, stand: ANGABEN.revision },
        tabellen: [{ name: 'Artikel', pfad: TABELLE, datensaetze: 1 }],
        dateien: Object.keys(d),
        ordner: [],
      });
      expect(angelegt.ok).toBe(true);
      const daten = erzeugeDatenSchritt({
        schreibSchnittstelle: a.schreibSchnittstelle,
        trageNach: a.index.trageNach,
        marken,
      });
      const vorher = stand(a.wurzel);
      const r = await daten.trageDatenNach({ wurzel: a.wurzel, vorgang: 7, lieferung });
      erwarteAbweisungVorDemSchreiben(r);
      expect(stand(a.wurzel)).toEqual(vorher);
      expect(await daten.offeneDaten(a.wurzel)).toHaveLength(1);
    },
  );
});
