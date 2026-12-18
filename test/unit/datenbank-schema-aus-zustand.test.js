// @vitest-environment jsdom
// 4T-002522 (Epic 3E-000267, AK5): Die neuen Zusagen der Schema-Evolution im
// Aus-Zustand der Erweiterung «Datenbank», jede einzeln nachgewiesen. Anlass
// ist die stehende Auflage des Arbeitspakets 2A-000039 («der Aus-Zustand wächst
// mit»); benannt sind die Zusagen beim Epic-Beginn am 2026-11-04 (F13 A, im
// Abschluss-Task Absatz «Eine zusätzliche Auflage dieses Epics»):
//
//   1. Die sieben neuen Kommandos fehlen.
//   2. Der Abschnitt «Felder» der Übersicht ist nicht erreichbar, über die
//      Kommandos ebenso wenig wie über die Übersicht selbst.
//   3. Die Liste «Änderungen der Definition» und die Anzeige von Schema-Stand
//      und Schema-Version sind nicht erreichbar.
//   4. Die neuen Kanäle antworten mit der Abweisung des Tors.
//   5. Das Speichern einer geänderten Definition erkennt, fragt und belegt
//      nichts, und «Automatisch speichern» hält nichts zurück.
//   6. Schema-Schritte im Dateikopf sind gewöhnliches Frontmatter: Sie werden
//      weder angewandt noch belegt, auch nicht auf ausdrücklichen Aufruf des
//      Migrations-Wegs.
//
// **Gemessen wird am Tor, nicht an einer Behauptung.** Keine Zusage trägt einen
// eigenen Schalter (F13 A); jede gilt, weil ein Tor davor schließt:
//
//   Zusage 1: die Liste `commands` des Eintrags `database` der Registry, über
//             `disabledCommandIdSet`.
//   Zusagen 2 und 3: das Wurzel-Tor `oeffneDatenbankUebersicht` der
//             Übersichts-Seite, hinter dem Abschnitt «Felder», Liste und
//             Anzeige des Schema-Stands liegen, und das Tor der Kommandos
//             in `felderDerAktivenTabelle`.
//   Zusage 4: `datenbankAktiv` in `src/main/ipc/database-schema.js`.
//   Zusage 5: `erweiterungAktiv` der Rückfrage (`definitions-rueckfrage.js`)
//             und des Beleg-Schritts (`definitions-beleg.js`), eingehängt in den
//             echten Speicher-Kanal (`src/main/ipc/files.js`).
//   Zusage 6: dieselben Tore beim Speichern und das Tor des Schema-Auftrags,
//             über das der Migrations-Weg (`schema-migration.js`) schreibt.
//
// **Jede Zusage trägt ihre Gegenprobe:** Im An-Zustand geschieht am selben
// Aufbau das Gegenteil, sonst bewiese der Aus-Fall nichts.
//
// **Warum eine Datei in der Umgebung jsdom.** Die Zusagen liegen auf beiden
// Seiten der Anwendung, gehören aber zu EINER Auflage; Vorbild ist
// `db-anschluss-aus-zustand.test.js`. Aufbau der Übersichts-Seite aus
// `renderer/datenbank-uebersicht-beim-binden.test.js`, Aufbau der Kanäle aus
// `db-verwendung-kanal.test.js`, des Speicher-Kanals aus
// `db-definitions-rueckfrage.test.js` und des Schema-Auftrags aus
// `db-schema-auftrag.test.js`. Der Migrations-Weg hat im Programm keinen
// Aufrufer (M8); er wird hier wie in seinen Prüffällen gebaut.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import './renderer/api-stub.js';
import {
  disabledCommandIdSet,
  isExtensionEnabled,
} from '../../src/shared/extensions/extensions-core.js';
import { extensionById } from '../../src/shared/extensions/extensions.js';
import { registerDatabaseSchemaIpc } from '../../src/main/ipc/database-schema.js';

const require_ = createRequire(import.meta.url);
const { registerFilesIpc } = require_('../../src/main/ipc/files.js');
const { erzeugeDefinitionsRueckfrage } = require_(
  '../../src/main/database/definitions-rueckfrage.js',
);
const { erzeugeDefinitionsBelegBeimSpeichern } = require_(
  '../../src/main/database/definitions-beleg.js',
);
const { erzeugeSperrVerwaltung } = require_('../../src/main/database/lock-lifecycle.js');
const { erzeugeAbsichtsProtokoll } = require_('../../src/main/database/intent-log.js');
const { erzeugeWiederanlauf } = require_('../../src/main/database/intent-recovery.js');
const { SCHEMA_CODES, erzeugeSchemaAuftrag } = require_(
  '../../src/main/database/schema-auftrag.js',
);
const { erzeugeSchemaMigration } = require_('../../src/main/database/schema-migration.js');
const { trageSchemaSchrittEin } = require_('../../src/main/database/schema-schritt-eintrag.js');
const { belegPfadFuer } = require_('../../src/main/database/change-log.js');
const { leseBelege } = require_('../../src/shared/database/change-record.js');
const DE = require_('../../src/i18n/fragments/de/database.json');

// --- Anzeige-Seite: Bestands-Markup und Kanal-Doppel -------------------------

for (const paneIdx of [0, 1]) {
  document.querySelector(`.pane-group[data-pane="${paneIdx}"]`).innerHTML = `
    <div class="tabbar"></div>
    <div class="content view-split">
      <section class="pane pane-source"><div class="pane-source-editor"></div></section>
      <section class="pane pane-rendered"><article class="markdown-body"></article></section>
      <section class="pane pane-system"></section>
      <section class="pane pane-mindmap"></section>
    </div>
  `;
}
document.body.insertAdjacentHTML(
  'beforeend',
  '<button id="btn-wrap"></button><button id="btn-numbers"></button>',
);

// Jede Anfrage der Seite an den Haupt-Prozess wird mitgeschrieben.
const anfragen = [];
function mitschreiben(name, antwort) {
  window.api[name] = async (params) => {
    anfragen.push(name);
    return typeof antwort === 'function' ? antwort(params) : antwort;
  };
}
mitschreiben('databaseOverview', {
  status: 'ready',
  istDatenbankBereich: true,
  steckbrief: { name: 'Bibliothek', schemaVersion: '1.0' },
  tabellen: [{ name: 'Library', path: 'C:\\Ablage\\Library.md', felder: 3, schemaStand: 2 }],
  hints: [],
});
mitschreiben('databaseTable', {
  gefunden: true,
  istTabelle: true,
  fields: [{ name: 'title', type: 'string' }],
});
mitschreiben('databaseDefinitionsBelege', { status: 'ready', belege: [] });
window.api.getAreaDatabaseConfig = async () => ({ hasArea: true, overviewOnOpen: false });
window.api.onBacklinksInvalidated = () => {};
window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};

const seite = await import('../../src/renderer/modules/database/datenbank-uebersicht-seite.js');
const helfer = await import('../../src/renderer/modules/database/datenbank-bereich.js');
const { state } = await import('../../src/renderer/modules/app/app-state.js');
const { closeTab } = await import('../../src/renderer/modules/tabs/tabs.js');
const { commandHandlers } = await import('../../src/renderer/modules/app/app-commands.js');
const lebenszyklus = await import('../../src/renderer/modules/extensions/extension-lifecycle.js');

// Die sieben Kommandos der Schema-Evolution (4T-002534 bis 4T-002538).
const KOMMANDOS = [
  'database.addField',
  'database.moveFieldUp',
  'database.moveFieldDown',
  'database.renameField',
  'database.changeFieldType',
  'database.deleteField',
  'database.setFieldRequired',
];

// Reiter der System-Seiten über den echten Weg schließen; den Reiter aus
// `tabelleAktiv` (ohne Editor dahinter) nur aus der Liste nehmen.
async function raeumeAuf() {
  for (let p = state.panes.length - 1; p >= 0; p--) {
    const pane = state.panes[p];
    for (let i = pane.tabs.length - 1; i >= 0; i--)
      if (!pane.tabs[i].systemPage) pane.tabs.splice(i, 1);
    pane.activeIndex = pane.tabs.length - 1;
    for (let i = pane.tabs.length - 1; i >= 0; i--) await closeTab(p, i, { skipDirtyCheck: true });
  }
}

// Ein Makrotask flusht die ganze Mikrotask-Kette des angestoßenen Ablaufs.
async function auslaufen() {
  await new Promise((fertig) => setTimeout(fertig, 0));
  await new Promise((fertig) => setTimeout(fertig, 0));
}

// Ein Reiter mit der Tabellen-Datei als aktivem Dokument, wie ihn die Kommandos
// voraussetzen.
function tabelleAktiv() {
  const pane = state.panes[0];
  pane.tabs.push({ path: 'C:\\Ablage\\Library.md', title: 'Library', content: '' });
  pane.activeIndex = pane.tabs.length - 1;
  state.activePaneIndex = 0;
}

// --- Haupt-Prozess: Bereich, Tabellen, Kanäle --------------------------------

let tmpDirs = [];

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schema-aus-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

const KOPF = ['---', 'db-table:', '  lastId: 2', '  fields:'];
const FELDER = [
  '    - name: title',
  '      label: Title',
  '    - name: author',
  '      label: Author',
  '    - name: pages',
  '      type: number',
  '      label: Pages',
];
const RUMPF = [
  '---',
  '',
  '# Library',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| Lem',
  '| 224',
  '|- id="r-00002"',
  '| Erdsee',
  '| Le Guin',
  '| 320',
  '```',
  '',
];
const TABELLE = [...KOPF, ...FELDER, ...RUMPF].join('\n');
// pages vor author: Die Zellen der Datensätze rückten in andere Felder.
const UMSORTIERT = [
  ...KOPF,
  ...FELDER.slice(0, 2),
  ...FELDER.slice(4),
  ...FELDER.slice(2, 4),
  ...RUMPF,
].join('\n');
const BESCHRIFTET = TABELLE.replace('label: Pages', 'label: Seiten');
// Eine Tabelle mit einem aufgezeichneten Schritt; ihre Feld-Liste nennt schon
// den neuen Namen, wie nach dem geführten Weg.
const MIT_SCHRITT = TABELLE.replace('name: author', 'name: writer').replace(
  '  lastId: 2',
  [
    '  lastId: 2',
    '  schemaSteps:',
    '    - n: 1',
    '      op: renameField',
    '      from: author',
    '      to: writer',
  ].join('\n'),
);
// Dieselbe Liste, im Text um einen fehlerhaften Eintrag ergänzt (Nummer mit Lücke).
const SCHRITT_VON_HAND = MIT_SCHRITT.replace(
  '      to: writer',
  ['      to: writer', '    - n: 5', '      op: deleteField', '      field: pages'].join('\n'),
);

function lege(wurzel, text, name = 'Library.md') {
  const datei = path.join(wurzel, name);
  fs.writeFileSync(datei, text, 'utf8');
  return datei;
}

const lies = (datei) => fs.readFileSync(datei, 'utf8');

function belegeIn(datei) {
  const pfad = belegPfadFuer(datei);
  return fs.existsSync(pfad) ? leseBelege(lies(pfad)).belege : [];
}

// Der Schalter der Erweiterung wie `datenbankAktiv` in der Verdrahtung:
// `disabled` steht für die Einstellung `extensions.disabled`.
let disabled = [];
const erweiterungAktiv = () => isExtensionEnabled('database', disabled);
const ausschalten = () => {
  disabled = ['database'];
  expect(erweiterungAktiv()).toBe(false);
};

const isMarkdownPath = (p) => /\.md$/i.test(p);

// Die vier Kanäle der Schema-Evolution, mit einem Schema-Auftrag als Attrappe,
// die jeden Aufruf mitschreibt.
function schemaKanaele(wurzel, datei) {
  const kanaele = new Map();
  const auftraege = [];
  const schemaAuftrag = {
    vorschau: async (...args) => {
      auftraege.push(['vorschau', ...args]);
      return { ok: true, datensaetze: 2, dateien: [datei] };
    },
    fuehreAus: async (...args) => {
      auftraege.push(['fuehreAus', ...args]);
      return { ok: true, datensaetze: 2, dateien: [datei] };
    },
  };
  registerDatabaseSchemaIpc((name, fn) => kanaele.set(name, fn), {
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => ({
        status: 'ready',
        meta: null,
        sicht: { dbKindsPerFile: new Map([[datei, ['table']]]) },
      }),
    },
    isMarkdownPath,
    datenbankAktiv: erweiterungAktiv,
    schemaAuftrag,
  });
  const rufe = (name, params) => kanaele.get(name)({ sender: { id: 1 } }, params);
  return { kanaele, auftraege, rufe };
}

// Das Meldungs-Fenster der Rückfrage: schreibt jede Frage mit und antwortet mit
// dem Knopf «Abbrechen», der bei jeder Rückfrage der letzte ist.
function fenster() {
  const fragen = [];
  const frage = async (_fenster, optionen) => {
    fragen.push(optionen);
    return { response: optionen.buttons.length - 1 };
  };
  return { fragen, frage };
}

// Der echte Speicher-Kanal mit echter Rückfrage und echtem Beleg-Schritt, beide
// am Schalter der Erweiterung wie in der Verdrahtung.
function speicherKanal(wurzel) {
  const { fragen, frage } = fenster();
  const sicht = () => ({ status: 'ready', sicht: null, meta: { wurzel } });
  const rueckfrage = erzeugeDefinitionsRueckfrage({
    tabellenSicht: sicht,
    erweiterungAktiv,
    frage,
    t: (_fenster, key) => DE[key] || key,
  });
  const beleg = erzeugeDefinitionsBelegBeimSpeichern({
    tabellenSicht: sicht,
    sperrVerwaltung: erzeugeSperrVerwaltung({ leseKonfig: async () => undefined }),
    erweiterungAktiv,
    jetzt: () => '2026-11-07T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
  });
  const handlers = new Map();
  registerFilesIpc((k, fn) => handlers.set(k, fn), {
    dialog: { showSaveDialog: async () => ({ canceled: true }) },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    tForWindow: (_win, k) => DE[k] || k,
    isMddPath: () => false,
    isMarkdownPath,
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddExternalOnOpen: async () => {},
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
    saveGuard: { istKonflikt: () => false },
    pushRecent: () => {},
    getStore: () => null,
    readAreaLinks: async () => [],
    definitionsBeleg: beleg,
    definitionsRueckfrage: rueckfrage,
  });
  const speichere = (datei, text, opts = {}) =>
    handlers.get('file:save')({ sender: { id: 1 } }, datei, text, opts);
  return { fragen, speichere };
}

// Der Migrations-Weg über einen echten Schema-Auftrag, wie in seinen Prüffällen.
function migration() {
  const konfig = { leseKonfig: async () => undefined };
  const verwaltung = erzeugeSperrVerwaltung({ ...konfig });
  const klammer = erzeugeAbsichtsProtokoll({ sperrVerwaltung: verwaltung, ...konfig });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung: verwaltung,
    ...konfig,
    erweiterungAktiv,
    laeuft: (v) => klammer.laeuft(v),
  });
  const schemaAuftrag = erzeugeSchemaAuftrag({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: klammer,
    wiederanlauf,
    erweiterungAktiv,
    rechteFuer: async () => ({ status: 'ready', rolle: null, rechte: {} }),
    ungespeichert: () => false,
    jetzt: () => '2026-11-07T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
    warteAbstaende: [],
    trageSchrittEin: trageSchemaSchrittEin,
  });
  return erzeugeSchemaMigration({ schemaAuftrag });
}

const SCHRITT_UMBENENNEN = { n: 1, op: 'renameField', from: 'author', to: 'writer' };

beforeEach(async () => {
  await raeumeAuf();
  helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
  lebenszyklus.resetExtensionStateForTests();
  state.areaPath = 'C:\\Ablage';
  anfragen.length = 0;
});

afterEach(() => {
  disabled = [];
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows hält die Datei manchmal noch */
    }
  }
  tmpDirs = [];
});

// --- Zusage 1: Kommandos -----------------------------------------------------

describe('Schema-Evolution im Aus-Zustand: die Kommandos entfallen (4T-002522, AK5)', () => {
  it('die sieben Kommandos der Handgriffe sind abgeschaltet nicht verfügbar', () => {
    const manifest = extensionById('database');
    const aus = disabledCommandIdSet(['database']);
    const an = disabledCommandIdSet([]);
    for (const id of KOMMANDOS) {
      expect(manifest.commands, id).toContain(id);
      expect(aus.has(id), id).toBe(true);
      expect(an.has(id), id).toBe(false);
    }
  });
});

// --- Zusagen 2 und 3: Abschnitt «Felder», Liste und Schema-Stand --------------

describe('Schema-Evolution im Aus-Zustand: der Abschnitt «Felder» ist nicht erreichbar (4T-002522, AK5)', () => {
  it('die Kommandos öffnen weder Übersicht noch Abschnitt und fragen nichts an', async () => {
    tabelleAktiv();
    // Nicht-Vakuitäts-Probe: eingeschaltet öffnet «Feld hinzufügen» die
    // Übersicht und liest die Felder der Tabelle.
    commandHandlers['database.addField']();
    await auslaufen();
    expect(seite.datenbankUebersichtOffen()).toBe(true);
    expect(anfragen).toContain('databaseTable');
    await raeumeAuf();
    tabelleAktiv();
    anfragen.length = 0;

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    for (const id of KOMMANDOS) commandHandlers[id]();
    await auslaufen();
    expect(seite.datenbankUebersichtOffen()).toBe(false);
    expect(anfragen).toEqual([]);
  });
});

describe('Schema-Evolution im Aus-Zustand: Liste der Definitions-Änderungen und Schema-Stand nicht erreichbar (4T-002522, AK5)', () => {
  it('die Übersicht, die Liste, Schema-Stand und Schema-Version trägt, öffnet nicht', async () => {
    // Nicht-Vakuitäts-Probe: eingeschaltet öffnet die Seite und fragt den
    // Bestand an, aus dem Spalte «Schema-Stand» und Zeile «Schema-Version» kommen.
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(seite.datenbankUebersichtOffen()).toBe(true);
    expect(anfragen).toContain('databaseOverview');
    await raeumeAuf();
    anfragen.length = 0;

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    seite.oeffneDatenbankUebersicht();
    commandHandlers['database.openOverview']();
    await auslaufen();
    expect(seite.datenbankUebersichtOffen()).toBe(false);
    // Weder der Bestand noch die Belege werden gelesen.
    expect(anfragen).toEqual([]);
  });
});

// --- Zusage 4: Kanäle --------------------------------------------------------

describe('Schema-Evolution im Aus-Zustand: die Kanäle weisen am Tor ab (4T-002522, AK5)', () => {
  it('database:definitionsBelege antwortet ohne Zugriff', async () => {
    const wurzel = bereich();
    const datei = lege(wurzel, TABELLE);
    const { rufe } = schemaKanaele(wurzel, datei);
    // Nicht-Vakuitäts-Probe: eingeschaltet liest der Kanal die (leere) Liste.
    expect(await rufe('database:definitionsBelege', { tabelle: 'Library' })).toEqual({
      status: 'ready',
      belege: [],
    });
    ausschalten();
    expect(await rufe('database:definitionsBelege', { tabelle: 'Library' })).toEqual({
      status: 'unavailable',
      belege: [],
    });
  });

  it('database:verwendungFeld antwortet ohne Zugriff', async () => {
    const wurzel = bereich();
    const datei = lege(wurzel, TABELLE);
    const { rufe } = schemaKanaele(wurzel, datei);
    const params = { tabelle: 'Library', feld: 'title' };
    expect((await rufe('database:verwendungFeld', params)).status).toBe('ready');
    ausschalten();
    expect(await rufe('database:verwendungFeld', params)).toEqual({
      status: 'unavailable',
      tabelle: null,
      fundstellen: [],
    });
  });

  it('database:schemaVorschau und database:schemaAusfuehren weisen ab, ohne den Auftrag zu rufen', async () => {
    const wurzel = bereich();
    const datei = lege(wurzel, TABELLE);
    const { rufe, auftraege } = schemaKanaele(wurzel, datei);
    const params = { tabelle: 'Library', schritt: { art: 'deleteField', name: 'pages' } };
    for (const kanal of ['database:schemaVorschau', 'database:schemaAusfuehren'])
      expect((await rufe(kanal, params)).ok, kanal).toBe(true);
    expect(auftraege.map((a) => a[0])).toEqual(['vorschau', 'fuehreAus']);
    auftraege.length = 0;

    ausschalten();
    for (const kanal of ['database:schemaVorschau', 'database:schemaAusfuehren'])
      expect(await rufe(kanal, params), kanal).toEqual({
        ok: false,
        code: 'schemaErweiterungAus',
        feld: null,
        hinweise: [],
      });
    expect(auftraege).toEqual([]);
    expect(lies(datei)).toBe(TABELLE);
  });
});

// --- Zusage 5: Speichern einer geänderten Definition --------------------------

describe('Schema-Evolution im Aus-Zustand: Speichern erkennt, fragt und belegt nichts (4T-002522, AK5)', () => {
  it('eine verschiebende Änderung wird ohne Rückfrage, ohne Daten-Anpassung und ohne Beleg gespeichert', async () => {
    const wurzel = bereich();
    const datei = lege(wurzel, TABELLE);
    const { fragen, speichere } = speicherKanal(wurzel);
    // Nicht-Vakuitäts-Probe: eingeschaltet fragt das Speichern, «Abbrechen»
    // lässt die Datei unverändert.
    expect(await speichere(datei, UMSORTIERT)).toEqual({ ok: false, reason: 'definitionCanceled' });
    expect(fragen).toHaveLength(1);
    expect(lies(datei)).toBe(TABELLE);

    ausschalten();
    const antwort = await speichere(datei, UMSORTIERT);
    expect(antwort.ok).toBe(true);
    expect(antwort.definitionNurText).toBeUndefined();
    expect(antwort.definitionAusgefuehrt).toBeUndefined();
    expect(fragen).toHaveLength(1);
    // Zeichengleich der gesendete Text: kein Schema-Schritt, keine Zelle bewegt.
    expect(lies(datei)).toBe(UMSORTIERT);
    expect(belegeIn(datei)).toEqual([]);
  });

  it('eine geänderte Beschriftung erzeugt keinen Definitions-Beleg', async () => {
    const wurzel = bereich();
    const datei = lege(wurzel, TABELLE);
    const { fragen, speichere } = speicherKanal(wurzel);
    // Nicht-Vakuitäts-Probe: eingeschaltet genau ein Beleg der Art definition.
    expect((await speichere(datei, BESCHRIFTET)).ok).toBe(true);
    expect(belegeIn(datei).map((b) => b.art)).toEqual(['definition']);
    fs.rmSync(belegPfadFuer(datei));

    ausschalten();
    expect((await speichere(datei, TABELLE)).ok).toBe(true);
    expect(lies(datei)).toBe(TABELLE);
    expect(fs.existsSync(belegPfadFuer(datei))).toBe(false);
    expect(fragen).toEqual([]);
  });

  it('«Automatisch speichern» hält eine geänderte Definition nicht zurück', async () => {
    const wurzel = bereich();
    const datei = lege(wurzel, TABELLE);
    const { fragen, speichere } = speicherKanal(wurzel);
    // Nicht-Vakuitäts-Probe: eingeschaltet hält das Speichern im Hintergrund zurück.
    expect(await speichere(datei, BESCHRIFTET, { hintergrund: true })).toEqual({
      ok: false,
      reason: 'definitionPending',
    });
    expect(lies(datei)).toBe(TABELLE);

    ausschalten();
    expect((await speichere(datei, BESCHRIFTET, { hintergrund: true })).ok).toBe(true);
    expect(lies(datei)).toBe(BESCHRIFTET);
    expect(belegeIn(datei)).toEqual([]);
    expect(fragen).toEqual([]);
  });
});

// --- Zusage 6: Schema-Schritte als Frontmatter --------------------------------

describe('Schema-Evolution im Aus-Zustand: Schema-Schritte sind gewöhnliches Frontmatter (4T-002522, AK5)', () => {
  it('eine von Hand geänderte Schritt-Liste wird gespeichert, wie sie steht, ohne Beleg, Hinweis oder Abweisung', async () => {
    const wurzel = bereich();
    const datei = lege(wurzel, MIT_SCHRITT);
    const { fragen, speichere } = speicherKanal(wurzel);
    // Nicht-Vakuitäts-Probe: eingeschaltet ist die Hand-Änderung der Liste eine
    // Änderung der Definition und wird belegt.
    expect((await speichere(datei, SCHRITT_VON_HAND)).ok).toBe(true);
    expect(belegeIn(datei).map((b) => b.art)).toEqual(['definition']);
    fs.rmSync(belegPfadFuer(datei));
    fs.writeFileSync(datei, MIT_SCHRITT, 'utf8');

    ausschalten();
    const antwort = await speichere(datei, SCHRITT_VON_HAND);
    expect(antwort.ok).toBe(true);
    expect(antwort.definitionOhneSchritt).toBeUndefined();
    expect(lies(datei)).toBe(SCHRITT_VON_HAND);
    expect(fs.existsSync(belegPfadFuer(datei))).toBe(false);
    expect(fragen).toEqual([]);
  });

  it('auch ein ausdrücklicher Aufruf des Migrations-Wegs wendet keinen Schritt an', async () => {
    // Nicht-Vakuitäts-Probe: eingeschaltet bringt der Schritt die Kopie auf Stand 1.
    const an = bereich();
    const ziel = lege(an, TABELLE);
    expect(await migration().migriereTabelle(an, 'Library.md', [SCHRITT_UMBENENNEN])).toMatchObject(
      { ok: true, angewandt: [1], stand: 1 },
    );
    expect(lies(ziel)).toContain('name: writer');

    ausschalten();
    const aus = bereich();
    const datei = lege(aus, TABELLE);
    expect(
      await migration().migriereTabelle(aus, 'Library.md', [SCHRITT_UMBENENNEN]),
    ).toMatchObject({ ok: false, code: SCHEMA_CODES.erweiterungAus });
    expect(lies(datei)).toBe(TABELLE);
    expect(fs.readdirSync(aus)).toEqual(['Library.md']);
  });
});
