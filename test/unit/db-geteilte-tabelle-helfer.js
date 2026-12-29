// Gemeinsame Tabelle und Strecke der Prüfdateien zu geteilten Tabellen, deren
// Teile nicht vollständig zusammenpassen (unpassender Teil, fehlende Datei).
// Echte Module am echten Dateisystem in temporären Ordnern; allein die Dialoge
// sind Attrappen.
import { expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { erzeugeAblageFormWechsel } from '../../src/main/database/storage-form-switch.js';
import { erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { trageSchemaSchrittEin } from '../../src/main/database/schema-schritt-eintrag.js';
import { erzeugePaketAktualisierung } from '../../src/main/database/paket-aktualisieren.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import { verweisRegel } from '../../src/main/database/record-regel-verweis.js';
import { schluesselRegel } from '../../src/main/database/record-regel-schluessel.js';
import { loeschschutzRegel } from '../../src/main/database/record-regel-loeschschutz.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { registerDatabaseCsvExportIpc } from '../../src/main/ipc/database-csv-export.js';
import { registerDatabaseCsvImportIpc } from '../../src/main/ipc/database-csv-import.js';
import { registerDatabasePaketExportIpc } from '../../src/main/ipc/database-paket-export.js';
import { DEFAULT_LOCK_FOLDER_NAME } from '../../src/shared/database/lock-folder-name.js';
import { emptyContainer, serializeContainer } from '../../src/main/documents/mdd-store.js';
import { buildCatalog, setCatalog } from '../../src/shared/document-assembly.js';
import { raeumeAuf, bereich, lege, sichtVon } from './paket-bereich-helfer.js';

const fsp = fs.promises;
const KONFIG = { leseKonfig: async () => undefined };
const ALLE = async () => ({ status: 'ready', rolle: null, rechte: {} });
const HERKUNFT = () => ({ benutzer: 'anna', rechner: 'SC-026' });
const ZEITPUNKT = '2026-12-23T16:00:00Z';
const TEIL_2 = 'Buecher•part-00002.md';
const TEIL_3 = 'Buecher•part-00003.md';
const SPRACHEN = ['de', 'en', 'fr', 'es', 'it'];

let verwaltungen = [];

// Nach jedem Fall: Sperren frei, temporäre Ordner weg.
async function raeumeStreckeAuf() {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  raeumeAuf();
}

// --- Die Tabelle: sechs Datensätze in drei Dateien ----------------------------------------

const satz = (nr, titel, seiten) => [`|- id="r-0000${nr}"`, `| ${titel}`, `| ${seiten}`];
const zuordnung = (index) => ['---', `doc-part: v1|${index}|Buecher`, '---'];

function kopfText({ stand = 6, karten = false, mehr = [] } = {}) {
  return [
    '---',
    'doc-part: v1|1|Buecher',
    'db-table:',
    ...(karten ? ['  storage: cards'] : []),
    '  key: titel',
    '  fields:',
    '    - name: titel',
    '    - name: seiten',
    '      type: number',
    ...(stand === null ? [] : [`  lastId: ${stand}`]),
    ...mehr,
    '---',
    '',
    '```perspective-records',
    ...satz(1, 'Dune', 412),
    ...satz(2, 'Ubik', 202),
    '',
  ].join('\n');
}

const teil2 = (kopf) => [...kopf, ...satz(3, 'Solaris', 224), ...satz(4, 'Eden', 270), ''];
const teil3 = (kopf) => [...kopf, ...satz(5, 'Fiasko', 380), ...satz(6, 'Lem', 99), '```', ''];

/**
 * Ein Bereich mit der Tabelle «Buecher».
 *
 * @param {{zwei?: string[], drei?: string[], kopf?: object}} [p] Die Kopf-Zeilen
 *   der Teile; die Vorgabe ist Teil 2 mit der falschen Position 9.
 */
function buecher({ zwei = zuordnung(9), drei = zuordnung(3), kopf = {} } = {}) {
  const wurzel = bereich();
  lege(wurzel, 'Buecher.md', kopfText(kopf));
  lege(wurzel, TEIL_2, teil2(zwei).join('\n'));
  lege(wurzel, TEIL_3, teil3(drei).join('\n'));
  return wurzel;
}

// Das Verzeichnis der Teile in der Begleitdatei der Kopf-Datei. Allein daran
// ist ein fehlender letzter Teil zu erkennen.
function legeVerzeichnis(wurzel, basis = 'Buecher', anzahl = 3) {
  const teile = Array.from({ length: anzahl }, (_, k) => ({
    index: k + 1,
    basename: k === 0 ? basis : `${basis}•part-0000${k + 1}`,
  }));
  const container = setCatalog(emptyContainer(), buildCatalog(basis, teile));
  lege(wurzel, `${basis}.mdd`, serializeContainer(container));
}

const verweisTabelle = (feld, tabelle, kennung) =>
  [
    '---',
    'db-table:',
    '  fields:',
    `    - name: ${feld}`,
    '      type: record',
    '      options:',
    `        table: ${tabelle}`,
    '  lastId: 1',
    '---',
    '',
    '```perspective-records',
    '|- id="r-00001"',
    `| ${kennung}`,
    '```',
    '',
  ].join('\n');

// Jede Datei des Bereichs mit ihrem Inhalt, ohne den Ordner der Sperren.
function stand(wurzel) {
  return fs
    .readdirSync(wurzel, { recursive: true })
    .map(String)
    .filter((n) => !n.startsWith(DEFAULT_LOCK_FOLDER_NAME))
    .filter((n) => fs.statSync(path.join(wurzel, n)).isFile())
    .sort()
    .map((n) => [n, fs.readFileSync(path.join(wurzel, n)).toString('base64')]);
}

// --- Die Strecke ---------------------------------------------------------------------------

async function strecke(wurzel) {
  const zustand = { sicht: await sichtVon(wurzel) };
  const tabellenSicht = () => ({ status: 'ready', sicht: zustand.sicht, meta: { wurzel } });
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (v) => absichtsProtokoll.laeuft(v),
  });
  const gemeinsam = {
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    erweiterungAktiv: () => true,
    rechteFuer: ALLE,
    jetzt: () => ZEITPUNKT,
    herkunft: HERKUNFT,
    warteAbstaende: [],
  };
  const schema = erzeugeSchemaAuftrag({
    ...gemeinsam,
    ungespeichert: () => false,
    tabellenSicht,
    trageSchrittEin: trageSchemaSchrittEin,
  });
  const schreib = erzeugeSchreibSchnittstelle({
    ...gemeinsam,
    pruefNaht: erzeugePruefNaht({
      regeln: [verweisRegel, schluesselRegel, loeschschutzRegel],
      tabellenSicht,
      rechteFuer: ALLE,
      fsp,
    }),
  });
  // Die ausgegebene Datei liegt außerhalb des Bereichs.
  const ziel = path.join(bereich(), 'Ausgabe');
  const kanaele = new Map();
  const deps = {
    app: { getSystemLocale: () => 'de-DE', getName: () => 'EM4me' },
    dialog: {
      showSaveDialog: async () => ({ canceled: false, filePath: ziel }),
      showOpenDialog: async () => ({ canceled: false, filePaths: [ziel] }),
      showMessageBox: async () => ({ response: 0 }),
    },
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: tabellenSicht,
      bufferTextFor: () => null,
      hatUngespeichertenStand: () => false,
      overlaysUnder: () => null,
      ungespeichertePfadeUnter: () => [],
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => true,
    fullVersion: () => '1.0.0',
    tForWindow: (_fenster, key) => key,
    leseListentrennzeichen: () => ';',
    leseDezimalzeichen: () => '.',
    schreibSchnittstelle: schreib,
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
  };
  const registriere = (kanal, fn) => kanaele.set(kanal, fn);
  registerDatabaseCsvExportIpc(registriere, deps);
  registerDatabaseCsvImportIpc(registriere, deps);
  registerDatabasePaketExportIpc(registriere, deps);
  return {
    ziel,
    schema,
    wechsel: erzeugeAblageFormWechsel({ schemaAuftrag: schema, tabellenSicht }),
    aktualisierung: erzeugePaketAktualisierung({ schemaAuftrag: schema }),
    schreib,
    neuGelesen: async () => {
      zustand.sicht = await sichtVon(wurzel);
    },
    ruf: (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params),
    auftrag: (anweisung, optionen) =>
      schreib.fuehreAuftragAus(
        wurzel,
        { anweisungen: [{ tabelle: 'Buecher.md', ...anweisung }] },
        optionen,
      ),
    schritt: (schritt) => schema.fuehreAus(wurzel, { tabelle: 'Buecher.md', schritt }),
  };
}

const csv = (s) =>
  s.ruf('database:exportCsv', { tabelle: 'Buecher', trennzeichen: ';', schutz: false });

const HINZU = { art: 'addField', name: 'isbn', typ: 'string', stelle: 1 };
const UMBENENNEN = { art: 'renameField', name: 'seiten', neuerName: 'umfang' };

async function unveraendert(wurzel, vorgang, erwartet) {
  const vorher = stand(wurzel);
  const ergebnis = await vorgang();
  expect(ergebnis).toMatchObject(erwartet);
  expect(stand(wurzel)).toEqual(vorher);
  return ergebnis;
}

// --- Ein eingelesenes Paket ------------------------------------------------------------------

// Ein eingelesenes Paket «P-1» mit der Tabelle «Buecher»; die Lieferung der
// zweiten Fassung bringt das Feld `isbn`.
const FELDER = [
  { name: 'titel', type: 'string' },
  { name: 'seiten', type: 'number' },
];
const ISBN = { name: 'isbn', type: 'string' };
const SCHRITTE = [
  { n: 1, op: 'addField', field: FELDER[0], after: null },
  { n: 2, op: 'addField', field: FELDER[1], after: 'titel' },
];
const angaben = (revision) => ({
  id: 'P-1',
  revision,
  name: 'Bibliothek',
  version: `${revision}.0`,
  created: '2026-11-01T10:00:00Z',
  program: { name: 'EM4me', version: '1.161.1' },
  files: [{ path: 'Buecher.md', sha256: 'a'.repeat(64) }],
});
const definition = (fields, schemaSteps) => ({ key: 'titel', fields, schemaSteps });

function eingelesen(teile) {
  const mehr = ['  schemaSteps:'];
  for (const s of SCHRITTE)
    mehr.push(
      `    - n: ${s.n}`,
      '      op: addField',
      '      field:',
      `        name: ${s.field.name}`,
      `        type: ${s.field.type}`,
      `      after: ${s.after}`,
      '      package: P-1',
      `      packageStep: ${s.n}`,
    );
  const wurzel = buecher({ ...teile, kopf: { mehr } });
  const { files, ...paket } = angaben(1);
  const merk = {
    schemaVersion: 2,
    package: paket,
    importedAt: '2026-11-02T10:00:00Z',
    transaction: '1',
    files,
    tables: {
      Buecher: {
        storage: 'table',
        definition: definition(FELDER, SCHRITTE),
        localStep: 2,
        fields: FELDER.map((f, k) => ({
          row: k + 1,
          package: f.name,
          local: f.name,
          state: 'linked',
          touched: [],
        })),
        orderTouched: false,
        declined: [],
      },
    },
  };
  lege(wurzel, 'Area_Package.mdda', `${JSON.stringify(merk, null, 2)}\n`);
  return wurzel;
}

const LIEFERUNG = {
  beschreibung: angaben(2),
  tabellen: {
    Buecher: {
      storage: 'table',
      behaelter: definition(
        [...FELDER, ISBN],
        [...SCHRITTE, { n: 3, op: 'addField', field: ISBN, after: 'seiten' }],
      ),
    },
  },
};

export {
  fsp,
  TEIL_2,
  TEIL_3,
  SPRACHEN,
  raeumeStreckeAuf,
  zuordnung,
  kopfText,
  teil2,
  teil3,
  buecher,
  legeVerzeichnis,
  verweisTabelle,
  stand,
  strecke,
  csv,
  HINZU,
  UMBENENNEN,
  unveraendert,
  eingelesen,
  LIEFERUNG,
};
