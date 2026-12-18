// 4T-002957 (Zug 3E-000406): Beleg der Einstufung «Grenze geprüft» (G1) für die
// acht Kanäle des Zuges, die eine Tabellen-Angabe aus dem Fenster nehmen.
//
// Die Kanäle stehen in der Übergangs-Liste der Kanal-Erklärungen, weil die
// Form einer Erklärung eine Tabellen-Angabe über den Index des Bereichs nicht
// ausdrücken kann (Antwort 2 der Steuerung an SC-028 C vom 2026-11-27). Die
// Einstufung G1 sagt: Der Hauptprozess prüft die Grenze selbst. Dieser Prüffall
// belegt das je Kanal: Eine Angabe außerhalb der Tabellen des Index wird
// abgewiesen, als absoluter Pfad außerhalb des Bereichs und als relativer Pfad
// mit Aufstieg, und kein nachgelagerter Schritt (Auftrag, Wechsel, Dialog,
// Erlaubnis-Abfrage) wird erreicht.
//
// Zwei Lagen der Index-Sicht: Sie kennt nur die Tabelle im Bereich, oder sie
// führt zusätzlich die fremde Tabelle (etwa ein veralteter Index-Eintrag). Die
// zweite Lage prüft die zweite Wache am aufgelösten Pfad (`tabelleZulaessig`).
// Gegenprobe je Kanal: Die Tabelle im Bereich erreicht den nachgelagerten
// Schritt, sonst bewiese die Abweisung nichts.
import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require_ = createRequire(import.meta.url);
const { registerDatabaseSchemaIpc } = require_('../../src/main/ipc/database-schema.js');
const { registerDatabaseCsvExportIpc } = require_('../../src/main/ipc/database-csv-export.js');
const { registerDatabaseCsvImportIpc } = require_('../../src/main/ipc/database-csv-import.js');
const { NOT_YET_DECLARED } = require_('../../src/main/ipc/channel-declarations.js');

// --- Bestand: ein Bereich mit einer Tabelle, daneben eine fremde Tabelle ------

const BASIS = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-tabellen-grenze-'));
const WURZEL = path.join(BASIS, 'bereich');
const FREMD_ORDNER = path.join(BASIS, 'fremd');
fs.mkdirSync(WURZEL);
fs.mkdirSync(FREMD_ORDNER);

const TABELLE = [
  '---',
  'db-table:',
  '  lastId: 1',
  '  fields:',
  '    - name: Titel',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Erste',
  '```',
  '',
].join('\n');

const EIGENE = path.join(WURZEL, 'Library.md');
const FREMDE = path.join(FREMD_ORDNER, 'Fremd.md');
fs.writeFileSync(EIGENE, TABELLE, 'utf8');
fs.writeFileSync(FREMDE, TABELLE, 'utf8');

afterAll(() => {
  try {
    fs.rmSync(BASIS, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Windows hält die Datei manchmal noch */
  }
});

// Die beiden Angaben außerhalb der Tabellen des Index (Auflage 1 der Antwort 2).
const AUSSERHALB = [
  ['absoluter Pfad außerhalb des Bereichs', FREMDE],
  ['relativer Pfad mit Aufstieg', path.join('..', 'fremd', 'Fremd.md')],
];

// --- Aufbau der drei Kanal-Gruppen mit aufzeichnenden Attrappen --------------

function aufbau({ fremdImIndex }) {
  const dbKindsPerFile = new Map([[EIGENE, ['table']]]);
  if (fremdImIndex) dbKindsPerFile.set(FREMDE, ['table']);
  const sicht = { dbKindsPerFile };
  const spur = [];
  const merke =
    (was, antwort) =>
    async (...args) => {
      spur.push(was);
      return typeof antwort === 'function' ? antwort(...args) : antwort;
    };
  const deps = {
    app: { getSystemLocale: () => 'de-DE' },
    leseListentrennzeichen: () => ';',
    leseDezimalzeichen: () => ',',
    areaRootForEvent: () => WURZEL,
    senderWindow: () => null,
    tForWindow: (_fenster, key) => key,
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => true,
    MAX_EMBED_BYTES: 1024 * 1024,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => ({ sicht }),
      bufferTextFor: () => null,
      hatUngespeichertenStand: () => false,
    },
    dialog: {
      showSaveDialog: merke('showSaveDialog', { canceled: true }),
      showOpenDialog: merke('showOpenDialog', { canceled: true }),
      showMessageBox: merke('showMessageBox', { response: 1 }),
    },
    schemaAuftrag: {
      vorschau: merke('schemaAuftrag.vorschau', { ok: false, code: 'schemaUnerwartet' }),
      fuehreAus: merke('schemaAuftrag.fuehreAus', { ok: false, code: 'schemaUnerwartet' }),
    },
    ablageFormWechsel: {
      vorschau: merke('ablageFormWechsel.vorschau', { ok: false, code: 'schemaUnerwartet' }),
      fuehreAus: merke('ablageFormWechsel.fuehreAus', { ok: false, code: 'schemaUnerwartet' }),
    },
    schreibSchnittstelle: {
      pruefeAnlegen: merke('schreibSchnittstelle.pruefeAnlegen', { code: 'nichtErlaubt' }),
      pruefeAuftrag: merke('schreibSchnittstelle.pruefeAuftrag', null),
    },
  };
  const kanaele = new Map();
  const handle = (kanal, fn) => kanaele.set(kanal, fn);
  registerDatabaseSchemaIpc(handle, deps);
  registerDatabaseCsvExportIpc(handle, deps);
  registerDatabaseCsvImportIpc(handle, deps);
  const event = { sender: { id: 7 } };
  return { kanaele, spur, event };
}

// Je Kanal: die Parameter zur Tabellen-Angabe, das Kennzeichen der Abweisung
// und das Kennzeichen der Gegenprobe (erreicht der Weg seinen nächsten Schritt?).
const nichtBereit = (r) => r && r.ok !== true && r.status !== 'ready' && r.status !== 'failed';
const FAELLE = {
  'database:definitionsBelege': {
    params: (tabelle) => ({ tabelle }),
    abgewiesen: (r) => r.status === 'unavailable' && r.belege.length === 0,
    erreicht: (r) => r.status === 'ready' || r.status === 'failed',
  },
  'database:verwendungFeld': {
    params: (tabelle) => ({ tabelle, feld: 'Titel' }),
    abgewiesen: (r) =>
      ['unavailable', 'error'].includes(r.status) && (r.fundstellen || []).length === 0,
    erreicht: (r) => r.status === 'ready',
  },
  'database:schemaVorschau': {
    params: (tabelle) => ({ tabelle, schritt: { art: 'feldHinzufuegen' } }),
    abgewiesen: (r) => r.ok === false && r.code === 'schemaTabelleUnbekannt',
    schritt: 'schemaAuftrag.vorschau',
  },
  'database:schemaAusfuehren': {
    params: (tabelle) => ({ tabelle, schritt: { art: 'feldHinzufuegen' } }),
    abgewiesen: (r) => r.ok === false && r.code === 'schemaTabelleUnbekannt',
    schritt: 'schemaAuftrag.fuehreAus',
  },
  'database:ablageFormVorschau': {
    params: (tabelle) => ({ tabelle }),
    abgewiesen: (r) => r.ok === false && r.code === 'schemaTabelleUnbekannt',
    schritt: 'ablageFormWechsel.vorschau',
  },
  'database:ablageFormWechseln': {
    params: (tabelle) => ({ tabelle, signatur: 'x' }),
    abgewiesen: (r) => r.ok === false && r.code === 'schemaTabelleUnbekannt',
    schritt: 'ablageFormWechsel.fuehreAus',
  },
  'database:exportCsv': {
    params: (tabelle) => ({ tabelle, trennzeichen: ';', schutz: true }),
    abgewiesen: nichtBereit,
    schritt: 'showSaveDialog',
  },
  'database:csvImportOpen': {
    params: (tabelle) => ({ tabelle }),
    abgewiesen: nichtBereit,
    schritt: 'schreibSchnittstelle.pruefeAnlegen',
  },
};
const KANAELE = Object.keys(FAELLE);

it('die acht Kanäle stehen mit der Einstufung G1 in der Übergangs-Liste', () => {
  for (const kanal of KANAELE) expect(NOT_YET_DECLARED.get(kanal), kanal).toBe('G1');
});

describe.each([
  ['die Index-Sicht kennt nur die Tabelle im Bereich', false],
  ['die Index-Sicht führt auch die fremde Tabelle', true],
])('Grenze der Tabellen-Angabe: %s', (_lage, fremdImIndex) => {
  const faelle = KANAELE.flatMap((kanal) =>
    AUSSERHALB.map(([art, angabe]) => [kanal, art, angabe]),
  );

  it.each(faelle)('%s weist den %s ab', async (kanal, _art, angabe) => {
    const { kanaele, spur, event } = aufbau({ fremdImIndex });
    const fall = FAELLE[kanal];
    const antwort = await kanaele.get(kanal)(event, fall.params(angabe));
    expect(fall.abgewiesen(antwort), JSON.stringify(antwort)).toBe(true);
    expect(spur).toEqual([]);
  });

  it.each(KANAELE)(
    'Gegenprobe: %s erreicht mit der Tabelle im Bereich den nächsten Schritt',
    async (kanal) => {
      const { kanaele, spur, event } = aufbau({ fremdImIndex });
      const fall = FAELLE[kanal];
      const antwort = await kanaele.get(kanal)(event, fall.params('Library.md'));
      if (fall.schritt) expect(spur).toContain(fall.schritt);
      else expect(fall.erreicht(antwort), JSON.stringify(antwort)).toBe(true);
    },
  );
});
