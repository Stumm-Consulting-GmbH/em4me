// 4T-003501: Ausgeben als CSV-Datei und Übernehmen in eine Tabelle mit anderer
// Feld-Reihenfolge. Die Leerzeile zwischen zwei Datensätzen gehört nicht zum
// Wert der letzten Spalte und darf ihn auf diesem Weg nicht verändern.
//
// **Gemessen wird am Ende des Kreislaufs**, an der ausgegebenen Datei und am
// gespeicherten Wert der Ziel-Tabelle, über die echten Kanäle mit Attrappen der
// Dialoge. Die Helfer sind aus `db-austausch-ausgeben.test.js` kopiert und
// nicht importiert, damit die Prüfdatei für sich steht.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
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
import { pruefeKonsistenz } from '../../src/main/database/konsistenz-pruefung.js';
import {
  parseRecordBlock,
  serializeRecordBlock,
  zellenNachFeldern,
} from '../../src/shared/database/record-block.js';
import { datensatzRumpf } from '../../src/shared/database/record-segment.js';
import {
  ART_AENDERN,
  schreibeDatensaetze,
  zellTexte,
} from '../../src/shared/database/record-write.js';

const require_ = createRequire(import.meta.url);
const { registerDatabaseCsvExportIpc } = require_('../../src/main/ipc/database-csv-export.js');
const { parseCsv } = require_('../../src/shared/csv/csv-reader.js');

const { leseTabellenBestand } = require_('../../src/main/database/record-auftrag-bestand.js');

let tmpDirs = [];

afterEach(() => {
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows hält die Datei manchmal noch */
    }
  }
  tmpDirs = [];
});

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-aus-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

function schreibe(wurzel, name, zeilen) {
  const pfad = path.join(wurzel, name);
  fs.writeFileSync(pfad, zeilen.join('\n'), 'utf8');
  return pfad;
}

// --- Aufbau des Kanals mit Dialog-Attrappe ----------------------------------

function aufbau({
  wurzel,
  tabellen,
  aktiv = true,
  ziel = path.join(wurzel, 'aus.csv'),
  abbrechen = false,
  puffer = new Set(),
  // 4T-003066: unverändert geöffnete Dateien; die Schicht führt ihren Text.
  geoeffnet = new Set(),
  antwortUngespeichert = 0,
  locale = 'de-DE',
  listentrennzeichen = null,
  // Die Übersetzung für die Meldungen des Kanals; ohne Angabe der Schlüssel selbst.
  tForWindow = (_fenster, key) => key,
}) {
  const kanaele = new Map();
  const aufrufe = { speichern: [], nachfrage: [] };
  const dialog = {
    showSaveDialog: async (_fenster, optionen) => {
      aufrufe.speichern.push(optionen);
      return abbrechen ? { canceled: true } : { canceled: false, filePath: ziel };
    },
    showMessageBox: async (_fenster, optionen) => {
      aufrufe.nachfrage.push(optionen);
      return { response: antwortUngespeichert };
    },
  };
  registerDatabaseCsvExportIpc((kanal, fn) => kanaele.set(kanal, fn), {
    app: { getSystemLocale: () => locale },
    dialog,
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => ({
        status: 'ready',
        sicht: { dbKindsPerFile: new Map(tabellen.map((p) => [p, ['table']])) },
      }),
      bufferTextFor: (p) => (puffer.has(p) || geoeffnet.has(p) ? 'Stand' : null),
      hatUngespeichertenStand: (p) => puffer.has(p),
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => aktiv,
    tForWindow,
    // S16: die Auskunft des Betriebssystems eingeschoben, damit der Fall auf
    // jedem Rechner denselben Weg misst.
    leseListentrennzeichen: () => listentrennzeichen,
  });
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
  return { ruf, aufrufe, ziel };
}

function liesCsv(pfad, delimiter) {
  const roh = fs.readFileSync(pfad);
  const text = roh.toString('utf8');
  return { roh, text, zeilen: parseCsv(text, { delimiter }).rows.map((r) => r.cells) };
}

const AUSGEBEN = { trennzeichen: ';', schutz: true };

const KONFIG = { leseKonfig: async () => undefined };
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-026' };

// Die Kanäle des Einlesens an einer echten Schreib-Schnittstelle für die
// Tabelle «Ziel», mit Attrappen der beiden Dialoge.
function einleseKanaele(wurzel, kopf) {
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG });
  const sicht = () => ({
    status: 'ready',
    sicht: { dbKindsPerFile: new Map([[kopf, ['table']]]) },
  });
  const je = { create: true, update: true, delete: true, define: false };
  const rechteFuer = async () => ({ status: 'ready', rolle: 'pruefer', rechte: { Ziel: je } });
  const regeln = [berechtigungRegel, verweisRegel, schluesselRegel, pruefregelnRegel];
  const schnittstelle = erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
      laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
      herkunft: () => HERKUNFT,
    }),
    erweiterungAktiv: () => true,
    jetzt: () => '2026-11-14T08:00:00Z',
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
    pruefNaht: erzeugePruefNaht({ regeln, tabellenSicht: sicht, rechteFuer, fsp: fs.promises }),
    rechteFuer,
  });
  const kanaele = new Map();
  const zustand = { quelle: null, ziel: null };
  registerDatabaseCsvImportIpc((kanal, fn) => kanaele.set(kanal, fn), {
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: [zustand.quelle] }),
      showSaveDialog: async () => ({ canceled: false, filePath: zustand.ziel }),
    },
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: sicht,
      hatUngespeichertenStand: () => false,
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => true,
    tForWindow: (_fenster, key) => `[${key}]`,
    schreibSchnittstelle: schnittstelle,
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
    leseDezimalzeichen: () => '.',
  });
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
  return { ruf, zustand, sperrVerwaltung };
}

// --- Tabellen -------------------------------------------------------------------

const FELD_NAME = ['    - name: Name'];
const feldWert = (typ) => ['    - name: Wert', `      type: ${typ}`];
const kopfZeilen = (lastId, ...felder) => [
  'db-table:',
  '  fields:',
  ...felder.flat(),
  `  lastId: ${lastId}`,
  '---',
  '',
  '```perspective-records',
];

// Zwei Datensätze mit einer Leerzeile dazwischen, «Wert» als letzte Spalte.
const satz = (nr, name, wert) => [`|- id="r-0000${nr}"`, `| ${name}`, ...`| ${wert}`.split('\n')];

function legeQuelle(wurzel, typ, [erster, zweiter], geteilt) {
  const kopf = kopfZeilen(2, FELD_NAME, feldWert(typ));
  if (!geteilt)
    return schreibe(wurzel, 'Quelle.md', [
      ...['---', ...kopf, ...satz(1, 'eins', erster), ''],
      ...[...satz(2, 'zwei', zweiter), '', '```', ''],
    ]);
  schreibe(wurzel, 'Quelle•part-00002.md', [
    ...['---', 'doc-part: v1|2|Quelle', '---'],
    ...[...satz(2, 'zwei', zweiter), '', '```', ''],
  ]);
  return schreibe(wurzel, 'Quelle.md', [
    ...['---', 'doc-part: v1|1|Quelle', ...kopf],
    ...[...satz(1, 'eins', erster), '', ''],
  ]);
}

// Die Ziel-Tabelle führt «Wert» vorn; ein mitgegebener Umbruch stünde damit im
// Inneren des Datensatzes und wäre ein gespeicherter Wert.
const legeZiel = (wurzel, typ) =>
  schreibe(wurzel, 'Ziel.md', ['---', ...kopfZeilen(0, feldWert(typ), FELD_NAME), '```', '']);

async function werteIn(wurzel, name) {
  const pfad = path.join(wurzel, name);
  const bestand = await leseTabellenBestand(fs.promises, pfad, name);
  return bestand.dateien.flatMap((d) => [...d.records.values()].map((r) => r.cells[0].text));
}

async function kreislauf(wurzel, quelle, ziel) {
  const datei = path.join(wurzel, 'aus.csv');
  const aus = aufbau({ wurzel, tabellen: [quelle, ziel], ziel: datei });
  const tabelle = path.basename(quelle, '.md');
  expect((await aus.ruf('database:exportCsv', { tabelle, ...AUSGEBEN })).ok).toBe(true);
  const ausgegeben = liesCsv(datei, ';').zeilen.slice(1);
  const ein = einleseKanaele(wurzel, ziel);
  try {
    ein.zustand.quelle = datei;
    const offen = await ein.ruf('database:csvImportOpen', { tabelle: 'Ziel' });
    const p = { vorgang: offen.vorgang, trennzeichen: ';', angaben: {} };
    const { plan } = await ein.ruf('database:csvImportPlan', p);
    const antwort = await ein.ruf('database:csvImportApply', { ...p, signatur: plan.signatur });
    expect(antwort.ok).toBe(true);
  } finally {
    await ein.sperrVerwaltung.gibAllesFrei();
  }
  return { ausgegeben: ausgegeben.map((z) => z[2]), gespeichert: await werteIn(wurzel, 'Ziel.md') };
}

// --- Fälle ----------------------------------------------------------------------

const TYPEN = [
  ['string', ['Bern', 'Rom']],
  ['multiline', ['Bern\nAltstadt', 'Rom\n\nForum']],
  ['link', ['[[Bern]]', '[[Rom]]']],
];

describe('Leerzeile zwischen Datensätzen: Ausgeben und Übernehmen (4T-003501)', () => {
  for (const geteilt of [false, true])
    for (const [typ, werte] of TYPEN)
      it(`${geteilt ? 'geteilte' : 'ganze'} Tabelle, letzte Spalte ${typ}: der Wert kommt unverändert an`, async () => {
        const wurzel = bereich();
        const quelle = legeQuelle(wurzel, typ, werte, geteilt);
        const { ausgegeben, gespeichert } = await kreislauf(wurzel, quelle, legeZiel(wurzel, typ));
        expect(ausgegeben).toEqual(werte);
        expect(gespeichert).toEqual(werte);
      });

  it('Windows-Zeilenenden: der Wert kommt unverändert an', async () => {
    const wurzel = bereich();
    const quelle = legeQuelle(wurzel, 'multiline', ['Bern\nAltstadt', 'Rom'], true);
    for (const name of ['Quelle.md', 'Quelle•part-00002.md']) {
      const pfad = path.join(wurzel, name);
      fs.writeFileSync(pfad, fs.readFileSync(pfad, 'utf8').replace(/\n/g, '\r\n'), 'utf8');
    }
    const ziel = legeZiel(wurzel, 'multiline');
    const { ausgegeben, gespeichert } = await kreislauf(wurzel, quelle, ziel);
    expect(ausgegeben).toEqual(['Bern\nAltstadt', 'Rom']);
    expect(gespeichert).toEqual(['Bern\nAltstadt', 'Rom']);
  });

  it('ein Umbruch am Ende eines mehrzeiligen Texts vor der letzten Spalte bleibt erhalten', async () => {
    const wurzel = bereich();
    const quelle = schreibe(wurzel, 'Quelle.md', [
      ...['---', ...kopfZeilen(1, FELD_NAME, feldWert('multiline'), ['    - name: Ort'])],
      ...['|- id="r-00001"', '| eins', '| Bern', '', '| Aare', '', '```', ''],
    ]);
    const { ausgegeben, gespeichert } = await kreislauf(
      wurzel,
      quelle,
      schreibe(wurzel, 'Ziel.md', [
        ...['---', ...kopfZeilen(0, feldWert('multiline'), FELD_NAME, ['    - name: Ort'])],
        ...['```', ''],
      ]),
    );
    expect(ausgegeben).toEqual(['Bern\n']);
    expect(gespeichert).toEqual(['Bern\n']);
  });

  it('Kartei-Form: der Umbruch am Ende des letzten Feldes gehört zum Wert und bleibt', async () => {
    const wurzel = bereich();
    fs.mkdirSync(path.join(wurzel, 'Quelle'));
    const quelle = schreibe(wurzel, 'Quelle/Quelle.md', [
      ...['---', 'db-table:', '  storage: cards', '  fields:', ...FELD_NAME],
      ...[...feldWert('multiline'), '  lastId: 1', '---', ''],
    ]);
    schreibe(wurzel, 'Quelle/eins.md', [
      ...['---', 'db-record: r-00001', 'Name: eins', 'Wert: |', '  Bern', '  Altstadt', '---', ''],
    ]);
    const { ausgegeben, gespeichert } = await kreislauf(
      wurzel,
      quelle,
      legeZiel(wurzel, 'multiline'),
    );
    expect(ausgegeben).toEqual(['Bern\nAltstadt\n']);
    expect(gespeichert).toEqual(['Bern\nAltstadt\n']);
  });
});

// --- Die Lese-Stelle selbst -------------------------------------------------------

describe('Letzte Zelle ohne den Trennabstand (4T-003501)', () => {
  const lies = (typ, wert, abstand) => {
    const felder = [{ name: 'Name' }, { name: 'Wert', type: typ }];
    const rumpf = `|- id="r-00001"\n| eins\n|${wert && ` ${wert}`}${abstand}\n|- id="r-00002"\n| zwei\n|`;
    const gelesen = parseRecordBlock(rumpf, felder);
    return { gelesen, rumpf, zelle: zellenNachFeldern(gelesen.records[0], felder)[1] };
  };

  // Text, Wert, Befund und sichtbarer Text müssen dieselben sein wie ohne die
  // Leerzeile; sonst widersprächen sich zwei Angaben derselben Zelle.
  it.each([
    ['number', '12.50'],
    ['number', 'zwoelf'],
    ['date', '2026-12-27'],
    ['date', '2026-02-31'],
    ['string', 'Bern %%privat%%'],
    ['multiline', 'Bern\n\nAltstadt'],
    ['string', ''],
  ])('Typ %s, Wert «%s»: die Leerzeile dahinter ändert keine Angabe', (typ, wert) => {
    const ohne = lies(typ, wert, '');
    const mit = lies(typ, wert, '\n');
    expect(mit.zelle).toEqual(ohne.zelle);
    expect(mit.zelle.text).toBe(wert);
    // Der Block bleibt beim Zurückschreiben zeichengleich, samt Leerzeile.
    expect(serializeRecordBlock(mit.gelesen.records, mit.gelesen.vorspann)).toBe(mit.rumpf);
  });

  it('Konsistenz-Prüfung: ein leeres reserviertes Feld in der letzten Spalte ist kein Befund', async () => {
    const wurzel = bereich();
    const kopf = schreibe(wurzel, 'Quelle.md', [
      ...['---', ...kopfZeilen(2, FELD_NAME, ['    - name: db-record'])],
      ...['|- id="r-00001"', '| eins', '| ', '', '|- id="r-00002"', '| zwei', '| X-7', '```', ''],
    ]);
    const sicht = { files: new Map([[kopf, []]]), dbKindsPerFile: new Map([[kopf, ['table']]]) };
    const { befunde } = await pruefeKonsistenz({ fsp: fs.promises, wurzel, sicht });
    const reserviert = befunde.filter((b) => b.code === 'konsistenzFeldReserviert');
    // Gezählt wird allein der zweite Datensatz, der einen Wert trägt.
    expect(reserviert.map((b) => b.anzahl)).toEqual([1]);
  });

  // Die benannte Grenze: Ein eigener Umbruch am Ende der letzten Spalte ist vom
  // Trennabstand nicht zu unterscheiden. Der Schreibweg rechnet ihn schon vor
  // dieser Behebung keinem Wert zu; der Fall hält fest, dass Lesen und Schreiben
  // dieselbe Auslegung haben und die Leerzeile in der Datei stehen bleibt.
  it('Grenze: ein Umbruch am Ende der letzten Spalte zählt beim Schreiben wie beim Lesen nicht zum Wert', () => {
    const felder = [{ name: 'Name' }, { name: 'Wert', type: 'multiline' }];
    const aendere = (inhalt, zellen) =>
      schreibeDatensaetze(inhalt, felder, [{ art: ART_AENDERN, id: 'r-00001', zellen }]).text;
    const vorher = [
      ...['---', ...kopfZeilen(1, FELD_NAME, feldWert('multiline'))],
      ...['|- id="r-00001"', '| eins', '| alt', '```', ''],
    ].join('\n');
    const gespeichert = aendere(vorher, ['eins', 'Bern\n']);
    expect(gespeichert).toContain('| Bern\n\n```');
    const [satz] = parseRecordBlock(datensatzRumpf(gespeichert).rumpf, felder).records;
    expect(zellTexte(satz)[1]).toBe('Bern');
    expect(zellenNachFeldern(satz, felder)[1].text).toBe('Bern');
    // Eine Änderung an einer anderen Spalte schreibt den Umbruch nicht ein zweites Mal.
    expect(aendere(gespeichert, ['zwei'])).toBe(gespeichert.replace('| eins', '| zwei'));
  });
});
