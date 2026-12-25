// @vitest-environment jsdom
// 4T-002634 (Epic 3E-000268, Story 4S-001207 AK7): Das Ausgeben einer Tabelle
// als CSV-Datei im Aus-Zustand der Erweiterung «Datenbank», je Zusage einzeln
// nachgewiesen (Muster `datenbank-schema-aus-zustand.test.js`):
//
//   1. Das Kommando fehlt (Registry der Erweiterung, `disabledCommandIdSet`).
//   2. Der Menü-Eintrag unter Datei → Weitere Datei-Funktionen → Exportieren
//      fehlt im gebauten Menü (`unless` in `src/main/menu/menu.js`).
//   3. Der Handgriff «Als CSV ausgeben…» ist nicht erreichbar: Die Übersicht,
//      in der er steht, öffnet nicht, und der Ablauf selbst fragt nichts an.
//   4. Der Kanal weist am Tor ab; das steht mit Dateien und Dialog-Attrappe in
//      `db-austausch-ausgeben.test.js` und wird hier nicht wiederholt.
//
// 4T-002635 (Story 4S-001208 AK13): dieselben drei Zusagen für das Einlesen
// einer CSV-Datei (Kommando, Eintrag unter «Importieren», Handgriff «CSV
// einlesen…»), am Ende der Datei.
//
// 4T-002769 (Story 4S-001241): dieselben drei Zusagen für das Ausgeben der
// Datenbank als Paket (Kommando, Eintrag unter «Exportieren», Handgriff im Kopf
// der Übersicht), nach dem Einlesen.
//
// 4T-002771 (Epic 3E-000269, E7): dieselben drei Zusagen für das Einlesen eines
// Pakets (Kommando, Eintrag unter «Importieren», Handgriff im Kopf der
// Übersicht), nach dem Ausgeben als Paket.
//
// **Jede Zusage trägt ihre Gegenprobe:** Im An-Zustand geschieht am selben
// Aufbau das Gegenteil, sonst bewiese der Aus-Fall nichts.
import { describe, it, expect, beforeEach, beforeAll, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import './renderer/api-stub.js';
// 4T-002688: Der deutsche Katalog für die Fälle am Ende der Datei.
import DE from '../../src/i18n/de.json';
import { disabledCommandIdSet } from '../../src/shared/extensions/extensions-core.js';
import { extensionById } from '../../src/shared/extensions/extensions.js';

const require_ = createRequire(import.meta.url);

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
  tabellen: [{ name: 'Library', path: 'C:\\Ablage\\Library.md', felder: 3 }],
  hints: [],
});
mitschreiben('databaseCsvVorgabe', { status: 'ready', trennzeichen: ';' });
mitschreiben('databaseExportCsv', { ok: false, canceled: true });
// 4T-002635: das Einlesen; der Öffnen-Dialog des Haupt-Prozesses wird abgebrochen.
mitschreiben('databaseCsvImportOpen', { ok: false, canceled: true });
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
const { tabelleAlsCsvAusgeben } = await import('../../src/renderer/modules/database/csv-export.js');
const { csvInTabelleEinlesen } = await import('../../src/renderer/modules/database/csv-import.js');
// 4T-002769: das Ausgeben als Paket; die Wahl-Liste ist bereit, ausgegeben wird nicht.
const { datenbankAlsPaketAusgeben } =
  await import('../../src/renderer/modules/database/paket-export.js');
mitschreiben('databasePaketWahl', {
  ok: true,
  signatur: 's',
  name: 'Bibliothek',
  schemaVersion: '1.0',
  naechsterStand: 1,
  steckbrief: 'Datenbank.md',
  tabellen: [{ name: 'Library', pfad: 'Library.md', datensaetze: 0, form: 'tabelle' }],
  masken: [],
  abfragen: [],
  weitere: [],
  ungespeichert: [],
  steckbriefUngespeichert: false,
});
// 4T-002771: das Einlesen eines Pakets; der Öffnen-Dialog des Haupt-Prozesses wird abgebrochen.
mitschreiben('databasePaketImportOpen', { ok: false, canceled: true });
const { paketEinlesen } = await import('../../src/renderer/modules/database/paket-import.js');
// 4T-002638: der Handgriff «Ablage-Form wechseln…»; die Vorschau antwortet mit einer Abweisung.
mitschreiben('databaseAblageFormVorschau', { ok: false, code: 'schemaErweiterungAus' });
const { ablageFormWechseln } =
  await import('../../src/renderer/modules/database/storage-form-switch.js');

// --- Haupt-Prozess: das gebaute Menü -----------------------------------------

// Zugang über den CJS-Zwischenspeicher wie in `canvas-menü-ort.test.js`:
// buildFromTemplate reicht die Vorlage unverändert zurück.
const electronPfad = require_.resolve('electron');
require_.cache[electronPfad] = {
  id: electronPfad,
  filename: electronPfad,
  loaded: true,
  exports: { Menu: { buildFromTemplate: (template) => template } },
};
const { buildMenu, tForLocale } = require_('../../src/main/menu/menu.js');

function exportUntermenue(disabledCommands, hasActiveTab) {
  const template = buildMenu(
    null,
    { locale: 'de', hasActiveTab, hasArea: true, disabledCommands },
    null,
  );
  const exportLabel = tForLocale('de', 'menu.file.export');
  const suche = (items) => {
    for (const i of items || []) {
      if (!i) continue;
      if (i.label === exportLabel) return i;
      const tiefer = suche(i.submenu);
      if (tiefer) return tiefer;
    }
    return null;
  };
  return suche(template);
}

// --- Helfer der Anzeige-Seite ------------------------------------------------

async function raeumeAuf() {
  for (const modal of document.querySelectorAll(
    '.db-csv-export-modal, .db-csv-import-modal, .db-paket-export-modal, .db-paket-import-modal',
  ))
    modal.remove();
  for (let p = state.panes.length - 1; p >= 0; p--) {
    const pane = state.panes[p];
    for (let i = pane.tabs.length - 1; i >= 0; i--)
      if (!pane.tabs[i].systemPage) pane.tabs.splice(i, 1);
    pane.activeIndex = pane.tabs.length - 1;
    for (let i = pane.tabs.length - 1; i >= 0; i--) await closeTab(p, i, { skipDirtyCheck: true });
  }
}

async function auslaufen() {
  for (let i = 0; i < 4; i++) await new Promise((fertig) => setTimeout(fertig, 0));
}

beforeEach(async () => {
  await raeumeAuf();
  helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
  lebenszyklus.resetExtensionStateForTests();
  state.areaPath = 'C:\\Ablage';
  anfragen.length = 0;
});

// --- Zusage 1: Kommando --------------------------------------------------------

describe('CSV-Ausgabe im Aus-Zustand: das Kommando entfällt (4T-002634)', () => {
  it('database.exportCsv gehört zur Erweiterung und ist abgeschaltet nicht verfügbar', () => {
    expect(extensionById('database').commands).toContain('database.exportCsv');
    expect(disabledCommandIdSet(['database']).has('database.exportCsv')).toBe(true);
    expect(disabledCommandIdSet([]).has('database.exportCsv')).toBe(false);
  });

  it('das Kommando öffnet abgeschaltet keinen Dialog und fragt nichts an', async () => {
    // Gegenprobe: eingeschaltet fragt das Kommando nach Tabelle und Vorgabe und
    // zeigt den Dialog mit der Tabellen-Wahl.
    commandHandlers['database.exportCsv']();
    await auslaufen();
    expect(anfragen).toEqual(['databaseOverview', 'databaseCsvVorgabe']);
    expect(document.querySelectorAll('.db-csv-export-modal .db-csv-export-table')).toHaveLength(1);
    await raeumeAuf();
    anfragen.length = 0;

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    commandHandlers['database.exportCsv']();
    await tabelleAlsCsvAusgeben({ name: 'Library', path: 'C:\\Ablage\\Library.md' });
    await auslaufen();
    expect(anfragen).toEqual([]);
    expect(document.querySelectorAll('.db-csv-export-modal')).toHaveLength(0);
  });
});

// --- Zusage 2: Menü-Eintrag ----------------------------------------------------

describe('CSV-Ausgabe im Aus-Zustand: der Menü-Eintrag entfällt (4T-002634, S14)', () => {
  const EINTRAG = tForLocale('de', 'menu.file.exportDatabaseCsv');

  it('eingeschaltet steht er unter «Exportieren», auch ohne geöffnetes Dokument frei', () => {
    const ohneDokument = exportUntermenue([], false);
    expect(ohneDokument.enabled).toBe(true);
    const eintrag = ohneDokument.submenu.find((i) => i.label === EINTRAG);
    expect(eintrag && eintrag.enabled).toBe(true);
    // Die übrigen Einträge bleiben ohne Dokument gesperrt, wie vorher; frei ist
    // daneben allein das Ausgeben als Paket (4T-002769).
    const PAKET = tForLocale('de', 'menu.file.exportDatabasePaket');
    const uebrige = ohneDokument.submenu.filter(
      (i) => i.label !== EINTRAG && i.label !== PAKET && i.type !== 'separator',
    );
    expect(uebrige.length).toBeGreaterThan(0);
    expect(uebrige.every((i) => !i.enabled)).toBe(true);
    // Mit Dokument steht er als vorletzter Eintrag, vor dem Ausgeben als Paket.
    const mitDokument = exportUntermenue([], true);
    expect(mitDokument.submenu[mitDokument.submenu.length - 2].label).toBe(EINTRAG);
  });

  it('abgeschaltet fehlt er, und ohne Dokument ist «Exportieren» wieder gesperrt', () => {
    const aus = disabledCommandIdSet(['database']);
    const mitDokument = exportUntermenue([...aus], true);
    expect(mitDokument.submenu.some((i) => i.label === EINTRAG)).toBe(false);
    const ohneDokument = exportUntermenue([...aus], false);
    expect(ohneDokument.enabled).toBe(false);
  });
});

// --- Zusage 3: Handgriff in der Übersicht --------------------------------------

describe('CSV-Ausgabe im Aus-Zustand: der Handgriff ist nicht erreichbar (4T-002634)', () => {
  it('die Übersicht mit dem Handgriff öffnet abgeschaltet nicht', async () => {
    // Gegenprobe: eingeschaltet steht der Handgriff an der Tabelle.
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(document.querySelectorAll('.db-overview-export-csv')).toHaveLength(1);
    await raeumeAuf();
    anfragen.length = 0;
    // Das Schließen des Reiters lässt den gezeichneten Baum der Seite stehen; er
    // wird hier geleert, damit der Aus-Fall nur zählt, was danach entsteht.
    for (const flaeche of document.querySelectorAll('.pane-system')) flaeche.innerHTML = '';

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(seite.datenbankUebersichtOffen()).toBe(false);
    expect(document.querySelectorAll('.db-overview-export-csv')).toHaveLength(0);
    expect(anfragen).toEqual([]);
  });
});

// --- 4T-002635: das Einlesen einer CSV-Datei, dieselben drei Zusagen -----------
//
// Der Kanal weist am Tor ab; das steht mit Dateien und Dialog-Attrappe in
// `db-austausch-einlesen.test.js` und wird hier nicht wiederholt.

function importUntermenue(disabledCommands, hasActiveTab) {
  const template = buildMenu(
    null,
    { locale: 'de', hasActiveTab, hasArea: true, disabledCommands },
    null,
  );
  const importLabel = tForLocale('de', 'menu.file.import');
  const suche = (items) => {
    for (const i of items || []) {
      if (!i) continue;
      if (i.label === importLabel) return i;
      const tiefer = suche(i.submenu);
      if (tiefer) return tiefer;
    }
    return null;
  };
  return suche(template);
}

describe('CSV-Einlesen im Aus-Zustand: das Kommando entfällt (4T-002635)', () => {
  it('database.importCsv gehört zur Erweiterung und ist abgeschaltet nicht verfügbar', () => {
    expect(extensionById('database').commands).toContain('database.importCsv');
    expect(disabledCommandIdSet(['database']).has('database.importCsv')).toBe(true);
    expect(disabledCommandIdSet([]).has('database.importCsv')).toBe(false);
  });

  it('das Kommando öffnet abgeschaltet keinen Dialog und fragt nichts an', async () => {
    // Gegenprobe: eingeschaltet fragt das Kommando nach der Tabelle.
    commandHandlers['database.importCsv']();
    await auslaufen();
    expect(anfragen).toEqual(['databaseOverview']);
    expect(document.querySelectorAll('.db-csv-import-modal .db-csv-import-table')).toHaveLength(1);
    await raeumeAuf();
    anfragen.length = 0;

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    commandHandlers['database.importCsv']();
    await csvInTabelleEinlesen({ name: 'Library', path: 'C:\\Ablage\\Library.md' });
    await auslaufen();
    expect(anfragen).toEqual([]);
    expect(document.querySelectorAll('.db-csv-import-modal')).toHaveLength(0);
  });
});

describe('CSV-Einlesen im Aus-Zustand: der Menü-Eintrag entfällt (4T-002635)', () => {
  const EINTRAG = tForLocale('de', 'menu.file.importDatabaseCsv');

  it('eingeschaltet steht er unter «Importieren», auch ohne geöffnetes Dokument frei', () => {
    const ohneDokument = importUntermenue([], false);
    const eintrag = ohneDokument.submenu.find((i) => i.label === EINTRAG);
    expect(eintrag && eintrag.enabled).toBe(true);
  });

  it('abgeschaltet fehlt er, und «Importieren» steht mit seinen übrigen Einträgen da', () => {
    const aus = disabledCommandIdSet(['database']);
    const untermenue = importUntermenue([...aus], false);
    // 4T-002688, Gegenprobe wie beim Exportieren: Das Untermenü selbst steht da
    // (es trägt den Eintrag der JSON-Canvas), allein der Eintrag des Einlesens fehlt.
    expect(untermenue).not.toBe(null);
    expect(untermenue.submenu.map((i) => i.label)).toContain(
      tForLocale('de', 'menu.file.importJsonCanvas'),
    );
    expect(untermenue.submenu.some((i) => i.label === EINTRAG)).toBe(false);
  });
});

describe('CSV-Einlesen im Aus-Zustand: der Handgriff ist nicht erreichbar (4T-002635)', () => {
  it('die Übersicht mit dem Handgriff öffnet abgeschaltet nicht', async () => {
    // Gegenprobe: eingeschaltet steht der Handgriff an der Tabelle.
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(document.querySelectorAll('.db-overview-import-csv')).toHaveLength(1);
    await raeumeAuf();
    anfragen.length = 0;
    for (const flaeche of document.querySelectorAll('.pane-system')) flaeche.innerHTML = '';

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(seite.datenbankUebersichtOffen()).toBe(false);
    expect(document.querySelectorAll('.db-overview-import-csv')).toHaveLength(0);
    expect(anfragen).toEqual([]);
  });
});

// --- 4T-002769: das Ausgeben der Datenbank als Paket, dieselben drei Zusagen ---
//
// Der Kanal weist am Tor ab; das steht mit Dateien und Dialog-Attrappe in
// `paket-ausgeben-kanal.test.js` und wird hier nicht wiederholt.

describe('Paket-Ausgabe im Aus-Zustand: das Kommando entfällt (4T-002769)', () => {
  it('database.exportPaket gehört zur Erweiterung und ist abgeschaltet nicht verfügbar', () => {
    expect(extensionById('database').commands).toContain('database.exportPaket');
    expect(disabledCommandIdSet(['database']).has('database.exportPaket')).toBe(true);
    expect(disabledCommandIdSet([]).has('database.exportPaket')).toBe(false);
  });

  it('das Kommando und der Ablauf öffnen abgeschaltet keinen Dialog und fragen nichts an', async () => {
    // Gegenprobe: eingeschaltet fragt das Kommando die Wahl-Liste an und zeigt den Dialog.
    commandHandlers['database.exportPaket']();
    await auslaufen();
    expect(anfragen).toEqual(['databasePaketWahl']);
    expect(document.querySelectorAll('.db-paket-export-modal .db-paket-export-table')).toHaveLength(
      1,
    );
    await raeumeAuf();
    anfragen.length = 0;

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    commandHandlers['database.exportPaket']();
    expect(await datenbankAlsPaketAusgeben()).toBe(false);
    await auslaufen();
    expect(anfragen).toEqual([]);
    expect(document.querySelectorAll('.db-paket-export-modal')).toHaveLength(0);
  });
});

describe('Paket-Ausgabe im Aus-Zustand: der Menü-Eintrag entfällt (4T-002769)', () => {
  const EINTRAG = tForLocale('de', 'menu.file.exportDatabasePaket');

  it('eingeschaltet steht er als letzter unter «Exportieren», auch ohne Dokument frei', () => {
    const ohneDokument = exportUntermenue([], false);
    expect(ohneDokument.enabled).toBe(true);
    const eintrag = ohneDokument.submenu.find((i) => i.label === EINTRAG);
    expect(eintrag && eintrag.enabled).toBe(true);
    const mitDokument = exportUntermenue([], true);
    expect(mitDokument.submenu[mitDokument.submenu.length - 1].label).toBe(EINTRAG);
  });

  it('abgeschaltet fehlt er mit und ohne Dokument', () => {
    const aus = disabledCommandIdSet(['database']);
    expect(exportUntermenue([...aus], true).submenu.some((i) => i.label === EINTRAG)).toBe(false);
    const ohneDokument = exportUntermenue([...aus], false);
    expect((ohneDokument.submenu || []).some((i) => i.label === EINTRAG)).toBe(false);
    expect(ohneDokument.enabled).toBe(false);
  });

  it('allein das Kommando abgeschaltet: der Eintrag fehlt, die CSV-Ausgabe hält «Exportieren» frei', () => {
    const untermenue = exportUntermenue(['database.exportPaket'], false);
    expect(untermenue.submenu.some((i) => i.label === EINTRAG)).toBe(false);
    expect(untermenue.enabled).toBe(true);
  });

  it('allein die CSV-Ausgabe abgeschaltet: der Eintrag hält «Exportieren» ohne Dokument frei', () => {
    const untermenue = exportUntermenue(['database.exportCsv'], false);
    const eintrag = untermenue.submenu.find((i) => i.label === EINTRAG);
    expect(eintrag && eintrag.enabled).toBe(true);
    expect(untermenue.enabled).toBe(true);
  });
});

describe('Paket-Ausgabe im Aus-Zustand: der Handgriff ist nicht erreichbar (4T-002769)', () => {
  it('die Übersicht mit dem Handgriff öffnet abgeschaltet nicht', async () => {
    // Gegenprobe: eingeschaltet steht der Handgriff einmal im Kopf der Übersicht,
    // nicht je Tabelle.
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(document.querySelectorAll('.db-overview-export-paket')).toHaveLength(1);
    await raeumeAuf();
    anfragen.length = 0;
    for (const flaeche of document.querySelectorAll('.pane-system')) flaeche.innerHTML = '';

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(seite.datenbankUebersichtOffen()).toBe(false);
    expect(document.querySelectorAll('.db-overview-export-paket')).toHaveLength(0);
    expect(anfragen).toEqual([]);
  });

  it('ein Klick auf den Handgriff öffnet eingeschaltet den Dialog', async () => {
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    anfragen.length = 0;
    document.querySelector('.db-overview-export-paket').click();
    await auslaufen();
    expect(anfragen).toEqual(['databasePaketWahl']);
    expect(document.querySelectorAll('.db-paket-export-modal')).toHaveLength(1);
  });
});

// --- 4T-002771: das Einlesen eines Pakets, dieselben drei Zusagen ---------------
//
// Der Kanal weist am Tor ab; das steht mit Dateien und Dialog-Attrappe in
// `paket-einlesen-kanal.test.js` und wird hier nicht wiederholt.

describe('Paket-Einlesen im Aus-Zustand: das Kommando entfällt (4T-002771)', () => {
  it('database.importPaket gehört zur Erweiterung und ist abgeschaltet nicht verfügbar', () => {
    expect(extensionById('database').commands).toContain('database.importPaket');
    expect(disabledCommandIdSet(['database']).has('database.importPaket')).toBe(true);
    expect(disabledCommandIdSet([]).has('database.importPaket')).toBe(false);
  });

  it('das Kommando und der Ablauf fragen abgeschaltet nichts an und öffnen keinen Dialog', async () => {
    // Gegenprobe: eingeschaltet fragt das Kommando den Öffnen-Dialog des Haupt-Prozesses an.
    commandHandlers['database.importPaket']();
    await auslaufen();
    expect(anfragen).toEqual(['databasePaketImportOpen']);
    anfragen.length = 0;

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    commandHandlers['database.importPaket']();
    expect(await paketEinlesen()).toBe(false);
    await auslaufen();
    expect(anfragen).toEqual([]);
    expect(document.querySelectorAll('.db-paket-import-modal')).toHaveLength(0);
  });
});

describe('Paket-Einlesen im Aus-Zustand: der Menü-Eintrag entfällt (4T-002771)', () => {
  const EINTRAG = tForLocale('de', 'menu.file.importDatabasePaket');
  const CSV = tForLocale('de', 'menu.file.importDatabaseCsv');

  it('eingeschaltet steht er hinter dem CSV-Einlesen, auch ohne Dokument frei', () => {
    const untermenue = importUntermenue([], false);
    const labels = untermenue.submenu.map((i) => i.label);
    expect(labels.indexOf(EINTRAG)).toBe(labels.indexOf(CSV) + 1);
    const eintrag = untermenue.submenu.find((i) => i.label === EINTRAG);
    expect(eintrag && eintrag.enabled).toBe(true);
  });

  it('abgeschaltet fehlt er mit und ohne Dokument, «Importieren» bleibt mit der JSON-Canvas', () => {
    const aus = disabledCommandIdSet(['database']);
    for (const mitDokument of [true, false]) {
      const untermenue = importUntermenue([...aus], mitDokument);
      expect(untermenue.submenu.some((i) => i.label === EINTRAG)).toBe(false);
      expect(untermenue.submenu.map((i) => i.label)).toContain(
        tForLocale('de', 'menu.file.importJsonCanvas'),
      );
    }
  });

  it('allein das Kommando abgeschaltet: der Eintrag fehlt, das CSV-Einlesen bleibt', () => {
    const untermenue = importUntermenue(['database.importPaket'], false);
    expect(untermenue.submenu.some((i) => i.label === EINTRAG)).toBe(false);
    expect(untermenue.submenu.some((i) => i.label === CSV)).toBe(true);
  });
});

describe('Paket-Einlesen im Aus-Zustand: der Handgriff ist nicht erreichbar (4T-002771)', () => {
  it('die Übersicht mit dem Handgriff öffnet abgeschaltet nicht', async () => {
    // Gegenprobe: eingeschaltet steht der Handgriff einmal im Kopf der Übersicht.
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(document.querySelectorAll('.db-overview-import-paket')).toHaveLength(1);
    await raeumeAuf();
    anfragen.length = 0;
    for (const flaeche of document.querySelectorAll('.pane-system')) flaeche.innerHTML = '';

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(seite.datenbankUebersichtOffen()).toBe(false);
    expect(document.querySelectorAll('.db-overview-import-paket')).toHaveLength(0);
    expect(anfragen).toEqual([]);
  });

  it('ein Klick auf den Handgriff fragt eingeschaltet den Öffnen-Dialog an', async () => {
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    anfragen.length = 0;
    document.querySelector('.db-overview-import-paket').click();
    await auslaufen();
    expect(anfragen).toEqual(['databasePaketImportOpen']);
  });
});

// --- 4T-002638: der Handgriff «Ablage-Form wechseln…», derselbe Nachweis ---------
//
// Der Kanal weist am Tor ab und das Speichern fragt nichts; das steht mit Dateien
// in `db-ablage-form-weg.test.js` und wird hier nicht wiederholt.

describe('Ablage-Form wechseln im Aus-Zustand: der Handgriff ist nicht erreichbar (4T-002638)', () => {
  it('die Übersicht mit dem Handgriff öffnet abgeschaltet nicht', async () => {
    // Gegenprobe: eingeschaltet steht der Handgriff an der Tabelle.
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(document.querySelectorAll('.db-overview-storage-switch')).toHaveLength(1);
    await raeumeAuf();
    anfragen.length = 0;
    for (const flaeche of document.querySelectorAll('.pane-system')) flaeche.innerHTML = '';

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    seite.oeffneDatenbankUebersicht();
    await auslaufen();
    expect(seite.datenbankUebersichtOffen()).toBe(false);
    expect(document.querySelectorAll('.db-overview-storage-switch')).toHaveLength(0);
    expect(anfragen).toEqual([]);
  });

  it('der Ablauf selbst öffnet abgeschaltet keinen Dialog und fragt nichts an', async () => {
    // Gegenprobe: eingeschaltet steht der Dialog und fragt die Vorschau an.
    const eintrag = { name: 'Library', path: 'C:\\Ablage\\Library.md' };
    const offen = ablageFormWechseln(eintrag);
    await auslaufen();
    expect(anfragen).toEqual(['databaseAblageFormVorschau']);
    expect(document.querySelectorAll('.db-storage-switch-modal')).toHaveLength(1);
    document.querySelector('.db-storage-switch-cancel').click();
    await offen;
    anfragen.length = 0;

    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    await ablageFormWechseln(eintrag);
    await auslaufen();
    expect(anfragen).toEqual([]);
    expect(document.querySelectorAll('.db-storage-switch-modal')).toHaveLength(0);
  });
});

// --- 4T-002635 (Nachtrag): Auffrischen der Übersicht über jeden Bedienort -------
//
// Kein Aus-Zustand, sondern das Auffrischen nach einem geglückten Einlesen; es
// steht hier, weil diese Datei Übersicht, Kommando und Handgriff schon aufbaut.

const PLAN = {
  trennzeichen: ';',
  formatFehler: [],
  spalten: [],
  felderOhneSpalte: [],
  angelegt: 1,
  abgewiesen: 0,
  gruende: [],
  meldungen: [],
  umgeschrieben: 0,
  einlesbar: true,
  signatur: 's',
};

describe('CSV-Einlesen: die geöffnete Übersicht frischt sich auf (4T-002635)', () => {
  async function einlesenUeberKommando(bestaetigen) {
    mitschreiben('databaseCsvImportOpen', {
      ok: true,
      vorgang: 'v',
      datei: 'a.csv',
      trennzeichen: ';',
    });
    mitschreiben('databaseCsvImportPlan', { ok: true, plan: PLAN });
    mitschreiben('databaseCsvImportApply', { ok: true, bericht: PLAN });
    mitschreiben('databaseCsvImportClose', { ok: true });
    try {
      seite.oeffneDatenbankUebersicht();
      await auslaufen();
      expect(seite.datenbankUebersichtOffen()).toBe(true);
      anfragen.length = 0;
      const lauf = csvInTabelleEinlesen();
      await auslaufen();
      document.querySelector('.db-csv-import-modal .db-csv-import-choose').click();
      await auslaufen();
      const dialog = document.querySelector('.db-csv-import-modal');
      if (bestaetigen) {
        dialog.querySelector('.db-csv-import-ok').click();
        await auslaufen();
        dialog.querySelector('.db-csv-import-close').click();
      } else dialog.querySelector('.db-csv-import-cancel').click();
      await lauf;
      await auslaufen();
      return [...anfragen];
    } finally {
      mitschreiben('databaseCsvImportOpen', { ok: false, canceled: true });
    }
  }

  it('nach dem Einlesen über das Kommando wird die Auskunft der Übersicht frisch geholt', async () => {
    const reihe = await einlesenUeberKommando(true);
    const angewendet = reihe.indexOf('databaseCsvImportApply');
    expect(angewendet).toBeGreaterThan(-1);
    expect(reihe.slice(angewendet)).toContain('databaseOverview');
  });

  it('Gegenprobe: nach dem Abbrechen wird nichts frisch geholt', async () => {
    const reihe = await einlesenUeberKommando(false);
    expect(reihe).not.toContain('databaseCsvImportApply');
    const geschlossen = reihe.indexOf('databaseCsvImportClose');
    expect(reihe.slice(geschlossen)).not.toContain('databaseOverview');
  });
});

// --- 4T-002635 (zweiter Nachtrag): Lauf-Anzeige im Dialog des Einlesens --------
//
// Plan und Anwenden antworten erst, wenn der Fall es will; so ist der Zustand
// «läuft» verlässlich zu fassen.

function aufschub() {
  let loese;
  const versprechen = new Promise((fertig) => {
    loese = fertig;
  });
  return { versprechen, loese };
}

describe('CSV-Einlesen: der Dialog zeigt die laufende Arbeit (4T-002635)', () => {
  it('Vorschau und Anwenden sperren die Knöpfe, Abbrechen nur während des Anwendens', async () => {
    const planLauf = aufschub();
    const anwendenLauf = aufschub();
    mitschreiben('databaseCsvImportOpen', {
      ok: true,
      vorgang: 'v',
      datei: 'a.csv',
      trennzeichen: ';',
    });
    mitschreiben('databaseCsvImportPlan', () => planLauf.versprechen);
    mitschreiben('databaseCsvImportApply', () => anwendenLauf.versprechen);
    mitschreiben('databaseCsvImportClose', { ok: true });
    try {
      const lauf = csvInTabelleEinlesen({ name: 'Library', path: 'C:\\Ablage\\Library.md' });
      await auslaufen();
      const dialog = document.querySelector('.db-csv-import-modal');
      const anzeige = () => dialog.querySelector('.db-csv-import-busy');
      const knopfOk = () => dialog.querySelector('.db-csv-import-ok');
      const knopfAbbrechen = () => dialog.querySelector('.db-csv-import-cancel');
      const trenner = () => dialog.querySelector('.db-csv-import-delimiter');

      // Die Vorschau wird gebildet: Satz, Einlesen und Trennzeichen gesperrt.
      expect(anzeige().hidden).toBe(false);
      expect(anzeige().textContent).not.toBe('');
      expect(knopfOk().disabled).toBe(true);
      expect(trenner().disabled).toBe(true);
      expect(knopfAbbrechen().disabled).toBe(false);

      planLauf.loese({ ok: true, plan: PLAN });
      await auslaufen();
      expect(anzeige().hidden).toBe(true);
      expect(knopfOk().disabled).toBe(false);
      expect(trenner().disabled).toBe(false);

      // Das Anwenden läuft: zusätzlich Abbrechen gesperrt, Escape schließt nicht.
      knopfOk().click();
      await auslaufen();
      expect(anzeige().hidden).toBe(false);
      expect(knopfOk().disabled).toBe(true);
      expect(trenner().disabled).toBe(true);
      expect(knopfAbbrechen().disabled).toBe(true);
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await auslaufen();
      expect(document.querySelectorAll('.db-csv-import-modal')).toHaveLength(1);

      // Danach der Bericht mit freiem Knopf «Schließen».
      anwendenLauf.loese({ ok: true, bericht: PLAN });
      await auslaufen();
      expect(anzeige().hidden).toBe(true);
      const zu = dialog.querySelector('.db-csv-import-close');
      expect(zu.disabled).toBe(false);
      zu.click();
      await lauf;
      expect(document.querySelectorAll('.db-csv-import-modal')).toHaveLength(0);
    } finally {
      mitschreiben('databaseCsvImportOpen', { ok: false, canceled: true });
    }
  });
});

// --- 4T-002688: Meldungen mit geladenem deutschen Katalog ----------------------
//
// Steht am Ende der Datei, weil der geladene Katalog für alle folgenden Fälle
// gälte. Erst mit Katalog meldet `t()` einen unbekannten Schlüssel in der
// Konsole, und erst mit Katalog tragen die Sätze ihre Platzhalter.

describe('Meldungen des Wechsels und des Ausgebens mit Katalog (4T-002688)', () => {
  let konsole;
  beforeAll(async () => {
    const vorher = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, json: async () => DE });
    try {
      const i18n = await import('../../src/renderer/i18n.js');
      await i18n.loadTranslations('de');
    } finally {
      globalThis.fetch = vorher;
    }
  });
  beforeEach(() => {
    konsole = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    konsole.mockRestore();
    mitschreiben('databaseAblageFormVorschau', { ok: false, code: 'schemaErweiterungAus' });
    mitschreiben('databaseExportCsv', { ok: false, canceled: true });
  });

  async function fehlerDesWechsels(antwort) {
    mitschreiben('databaseAblageFormVorschau', antwort);
    const offen = ablageFormWechseln({ name: 'Library', path: 'C:\\Ablage\\Library.md' });
    await auslaufen();
    const text = document.querySelector('.db-storage-switch-error').textContent;
    document.querySelector('.db-storage-switch-cancel').click();
    await offen;
    return text;
  }

  it('eine Abweisung des Schema-Auftrags fragt keinen unbekannten Schlüssel ab (AK5)', async () => {
    const text = await fehlerDesWechsels({ ok: false, code: 'schemaNichtErlaubt' });
    expect(text).toBe(DE['database.fields.error.schemaNichtErlaubt']);
    expect(konsole).not.toHaveBeenCalled();
  });

  it('ein eigener Code des Wechsels zeigt seinen Satz, ebenfalls ohne Konsolen-Meldung', async () => {
    const text = await fehlerDesWechsels({ ok: false, code: 'ablageFormBelegeNichtLesbar' });
    expect(text).toBe(DE['database.storageSwitch.error.ablageFormBelegeNichtLesbar']);
    expect(konsole).not.toHaveBeenCalled();
  });

  // Nachtrag vom 2026-12-23 (Regel aus Antwort 111 Punkt 3).
  it('das reservierte Feld steht mit seinem Namen in der Abweisung des Wechsels', async () => {
    const code = 'ablageFormFeldReserviert';
    const text = await fehlerDesWechsels({ ok: false, code, feld: 'DB-Record' });
    expect(text).toContain('Die Tabelle führt ein Feld namens «DB-Record».');
    expect(text).toContain('Bitte das Feld zuerst umbenennen.');
    expect(text).not.toContain('{');
    expect(konsole).not.toHaveBeenCalled();
  });

  it('der Dateiname steht in der Meldung des Ausgebens, wie er ist, auch mit $&', async () => {
    const datei = "Liste $& $' $1.csv";
    mitschreiben('databaseExportCsv', { ok: true, datensaetze: 2, datei });
    const lauf = tabelleAlsCsvAusgeben({ name: 'Library', path: 'C:\\Ablage\\Library.md' });
    await auslaufen();
    document.querySelector('.db-csv-export-modal .db-csv-export-ok').click();
    await lauf;
    const erwartet = DE['database.csvExport.done.other']
      .split('{n}')
      .join('2')
      .split('{datei}')
      .join(datei);
    expect(document.getElementById('statusbar-hint').textContent).toBe(erwartet);
  });
});

// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117).
describe('Datei, die nur dem Namen nach zur Tabelle gehört: die Meldung nennt sie', () => {
  const datei = 'Library•part-00002.md';
  const satz = (weg) => DE[`database.${weg}.error.csvTeilPasstNicht`].replace('{datei}', datei);
  const LIBRARY = { name: 'Library', path: 'C:\\Ablage\\Library.md' };
  const hinweis = () => document.getElementById('statusbar-hint').textContent;

  it('beim Ausgeben als CSV', async () => {
    mitschreiben('databaseExportCsv', { ok: false, code: 'csvTeilPasstNicht', datei });
    const lauf = tabelleAlsCsvAusgeben(LIBRARY);
    await auslaufen();
    document.querySelector('.db-csv-export-modal .db-csv-export-ok').click();
    await lauf;
    expect(hinweis()).toBe(satz('csvExport'));
  });

  it('beim Einlesen einer CSV', async () => {
    mitschreiben('databaseCsvImportOpen', { ok: false, code: 'csvTeilPasstNicht', datei });
    await csvInTabelleEinlesen(LIBRARY);
    expect(hinweis()).toBe(satz('csvImport'));
  });
});

// --- 4T-002688 (Teil B): Fehlerbilder des Anwendens im Dialog des Einlesens ----
//
// Mit geladenem deutschen Katalog, damit der Wortlaut verglichen wird; der
// Katalog wird hier selbst geladen, statt sich auf den Block davor zu stützen.

describe('CSV-Einlesen: Fehlerbilder des Anwendens im Dialog (4T-002688)', () => {
  beforeAll(async () => {
    const vorher = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, json: async () => DE });
    try {
      const i18n = await import('../../src/renderer/i18n.js');
      await i18n.loadTranslations('de');
    } finally {
      globalThis.fetch = vorher;
    }
  });

  // Öffnet den Dialog mit gebildeter Vorschau; das Anwenden antwortet mit
  // `antwort`. Zurück kommen der Dialog, seine Teile und der Lauf.
  async function dialogMitAntwort(antwort) {
    mitschreiben('databaseCsvImportOpen', {
      ok: true,
      vorgang: 'v',
      datei: 'a.csv',
      trennzeichen: ';',
    });
    mitschreiben('databaseCsvImportPlan', { ok: true, plan: PLAN });
    mitschreiben('databaseCsvImportApply', antwort);
    mitschreiben('databaseCsvImportClose', { ok: true });
    const lauf = csvInTabelleEinlesen({ name: 'Notizen', path: 'C:\\Ablage\\Notizen.md' });
    await auslaufen();
    const dialog = document.querySelector('.db-csv-import-modal');
    const teile = {
      ok: () => dialog.querySelector('.db-csv-import-ok'),
      zweiter: () => dialog.querySelector('.db-csv-import-cancel'),
      trenner: () => dialog.querySelector('.db-csv-import-delimiter'),
      hinweis: () => dialog.querySelector('.db-csv-import-changed'),
    };
    expect(teile.ok().disabled).toBe(false);
    anfragen.length = 0;
    teile.ok().click();
    await auslaufen();
    return { dialog, teile, lauf };
  }

  async function schliesse({ teile, lauf }) {
    teile.zweiter().click();
    await lauf;
    mitschreiben('databaseCsvImportOpen', { ok: false, canceled: true });
  }

  const zaehle = (name) => anfragen.filter((a) => a === name).length;

  it('Schreiben begonnen: eigener Satz, «Einlesen» und Trennzeichen bleiben gesperrt, «Schließen»', async () => {
    const d = await dialogMitAntwort({ ok: false, code: 'csvSchreibenBegonnen' });
    const satz = d.dialog.querySelector('.db-csv-import-interrupted');
    expect(satz.textContent).toBe(DE['database.csvImport.error.csvSchreibenBegonnen']);
    expect(d.teile.ok().disabled).toBe(true);
    expect(d.teile.trenner().disabled).toBe(true);
    expect(d.teile.zweiter().textContent).toBe(DE['dialog.close']);
    // Ein Wechsel des Trennzeichens, der die Wahl noch erreicht, fragt keine
    // Vorschau mehr an (Rückkehr am Anfang von `plane`).
    const vorher = zaehle('databaseCsvImportPlan');
    d.teile.trenner().value = ',';
    d.teile.trenner().dispatchEvent(new Event('change'));
    await auslaufen();
    expect(zaehle('databaseCsvImportPlan')).toBe(vorher);
    expect(d.teile.ok().disabled).toBe(true);
    expect(d.teile.trenner().disabled).toBe(true);
    expect(d.dialog.querySelector('.db-csv-import-interrupted')).not.toBeNull();
    // Ein Klick auf das gesperrte «Einlesen» fragt nichts an.
    d.teile.ok().click();
    await auslaufen();
    expect(zaehle('databaseCsvImportApply')).toBe(1);
    await schliesse(d);
  });

  it('Schreiben begonnen: eine verspätete Vorschau-Antwort ersetzt den Satz nicht und hebt keine Sperre auf', async () => {
    // Das Anwenden läuft, ein Wechsel des Trennzeichens schickt eine Vorschau
    // hinaus; das Anwenden antwortet zuerst, die Vorschau danach (zweite Sperre
    // in `plane` nach der Antwort).
    const anwendenLauf = aufschub();
    const planLauf = aufschub();
    const d = await dialogMitAntwort(() => anwendenLauf.versprechen);
    mitschreiben('databaseCsvImportPlan', () => planLauf.versprechen);
    d.teile.trenner().value = ',';
    d.teile.trenner().dispatchEvent(new Event('change'));
    await auslaufen();
    expect(zaehle('databaseCsvImportPlan')).toBe(1);
    anwendenLauf.loese({ ok: false, code: 'csvSchreibenBegonnen' });
    await auslaufen();
    planLauf.loese({ ok: true, plan: PLAN });
    await auslaufen();
    expect(d.dialog.querySelector('.db-csv-import-interrupted').textContent).toBe(
      DE['database.csvImport.error.csvSchreibenBegonnen'],
    );
    expect(d.teile.ok().disabled).toBe(true);
    expect(d.teile.trenner().disabled).toBe(true);
    await schliesse(d);
  });

  it('Sperre nicht erlangt: Vorschau bleibt, «Nicht eingelesen:» mit der Lage, neuer Versuch fragt an', async () => {
    const d = await dialogMitAntwort({
      ok: false,
      code: 'csvAuftragGescheitert',
      lage: 'auftragSperreNichtErlangt',
      tabelle: 'Notizen',
    });
    const erwartet = DE['database.csvImport.error.csvAuftragGescheitert']
      .split('{lage}')
      .join(DE['database.auftrag.auftragSperreNichtErlangt']);
    expect(d.teile.hinweis().textContent).toBe(erwartet);
    expect(d.dialog.querySelector('.db-csv-import-counts')).not.toBeNull();
    expect(d.teile.ok().disabled).toBe(false);
    d.teile.ok().click();
    await auslaufen();
    expect(zaehle('databaseCsvImportApply')).toBe(2);
    await schliesse(d);
  });

  it('hängender früherer Auftrag: der Satz nennt die Tabelle und trägt keinen nackten Platzhalter', async () => {
    const d = await dialogMitAntwort({
      ok: false,
      code: 'csvAuftragGescheitert',
      lage: 'auftragHaengt',
      tabelle: 'Notizen',
      tabellen: ['Notizen'],
    });
    const text = d.teile.hinweis().textContent;
    expect(text).toContain('Notizen');
    expect(text).not.toMatch(/[{}]/);
    expect(
      text.startsWith(DE['database.csvImport.error.csvAuftragGescheitert'].split('{lage}')[0]),
    ).toBe(true);
    await schliesse(d);
  });
});
