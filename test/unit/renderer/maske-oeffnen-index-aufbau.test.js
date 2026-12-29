// @vitest-environment jsdom
// Befund aus 4T-002406: «In der Maske öffnen» an einer Karteikarte, solange der
// Index des Bereichs noch aufgebaut wird.
//
// Gemessen werden der Eintrag der Kommando-Palette und der Handgriff, den ein
// belegtes Kürzel ruft. Gestellt sind allein die Kanäle des Haupt-Prozesses; der
// Überblick antwortet erst «indexing», dann «ready».
//
// 4T-003241: Die Behebung. Während des Einlesens bleibt der Eintrag nicht
// wählbar und nennt den Grund in seiner Zeile; Handgriff und zentrale
// Ausführung melden denselben Grund in der Statusleiste. Die Fälle darunter
// halten außerdem fest, was sich nicht ändern durfte: das Dokument ohne
// Kennung und alle übrigen Kommandos.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

const geoeffnet = [];
vi.mock('../../../src/renderer/modules/tabs/tabs.js', async (importOriginal) => ({
  ...(await importOriginal()),
  openInPane: async (spalte, pfade) => {
    geoeffnet.push([spalte, pfade]);
    return spalte;
  },
  activatePane: () => {},
}));
const hinweise = [];
vi.mock('../../../src/renderer/modules/views/views.js', async (importOriginal) => ({
  ...(await importOriginal()),
  showStatusbarHint: (key) => hinweise.push(key),
}));

const AUTHORS = '/raum/Authors/Authors.md';
const ECO = '/raum/Authors/Umberto Eco.md';

const BEREIT = {
  status: 'ready',
  istDatenbankBereich: true,
  tabellen: [{ path: AUTHORS, storage: 'cards' }],
};
let ueberblick;
window.api.databaseOverview = async () => ueberblick;
const indexMeldungen = [];
window.api.onBacklinksInvalidated = (fn) => indexMeldungen.push(fn);
window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};

// Bestands-Markup, so weit das Aktivieren einer Spalte es anfasst (Muster
// `datensatz-treffer-klick.test.js`).
for (const paneIdx of [0, 1]) {
  document.querySelector(`.pane-group[data-pane="${paneIdx}"]`).innerHTML = `
    <div class="tabbar"></div>
    <div class="content view-split">
      <section class="pane pane-source"><div class="pane-source-editor"></div></section>
      <section class="pane pane-rendered"><article class="markdown-body"></article></section>
      <section class="pane pane-system"></section>
    </div>
  `;
}
document.body.insertAdjacentHTML(
  'beforeend',
  '<button id="btn-wrap"></button><button id="btn-numbers"></button>',
);

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const lebenszyklus =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { verwirfDatenbankAuskunft } =
  await import('../../../src/renderer/modules/database/datenbank-bereich.js');
const { aktiveKarteikarteInMaske } =
  await import('../../../src/renderer/modules/database/karteikarte-ansichten.js');
const { buildPaletteEntries, executeCommandById, showCommandPalette } =
  await import('../../../src/renderer/modules/command-palette.js');
// Die Übersichts-Seite fragt beim Binden eines Bereichs nach der Datenbank und
// wiederholt die Frage, wenn der Index fertig ist.
const seite = await import('../../../src/renderer/modules/database/datenbank-uebersicht-seite.js');

const ECO_TEXT = '---\ndb-record: r-00003\nname: Umberto Eco\n---\n\n# Umberto Eco\n';
const GRUND = 'database.card.indexing';
const NOTIZ = { path: '/raum/Authors/Notiz.md', viewMode: 'rendered', content: '# Notiz\n' };

// Das Bestands-Markup des Popups (`index.html`), so weit die Palette es anfasst.
// jsdom kennt `scrollIntoView` nicht; die Palette rückt damit die aktive Zeile ins Bild.
Element.prototype.scrollIntoView = () => {};
document.body.insertAdjacentHTML(
  'beforeend',
  `<div id="command-palette-modal" hidden>
    <div class="bookmark-modal-backdrop"></div>
    <h2 id="command-palette-title"></h2>
    <input id="command-palette-filter" type="text" />
    <ul id="command-palette-list"></ul>
    <button id="btn-command-palette-cancel"></button>
  </div>`,
);

const ruhe = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};
const eintrag = () => buildPaletteEntries().find((e) => e.id === 'database.openInForm');
let masken;
const merke = (e) => masken.push(e.detail);

beforeEach(async () => {
  await lebenszyklus.applyExtensionsState([], { persist: false });
  hinweise.length = 0;
  masken = [];
  document.addEventListener('scg:open-form', merke);
  verwirfDatenbankAuskunft({ bereichsWechsel: true });
  ueberblick = { status: 'indexing', istDatenbankBereich: false, tabellen: [] };
  state.areaPath = '/raum';
  state.panes[0].tabs = [{ path: ECO, viewMode: 'rendered', content: ECO_TEXT }];
  state.panes[0].activeIndex = 0;
  state.activePaneIndex = 0;
  await seite.zeigeUebersichtBeimBinden();
});
afterEach(() => {
  document.removeEventListener('scg:open-form', merke);
  state.panes[0].tabs = [];
  state.panes[0].activeIndex = -1;
  state.areaPath = null;
});

describe('«In der Maske öffnen» während des Index-Aufbaus (Befund aus 4T-002406)', () => {
  it('der Handgriff nennt nicht «keine Karteikarte» als Grund', async () => {
    expect(await aktiveKarteikarteInMaske()).toBe(false);
    expect(hinweise).toHaveLength(1);
    expect(hinweise).not.toContain('database.card.noCardActive');
    expect(hinweise).toEqual([GRUND]);
  });

  it('der Eintrag der Palette ist nicht wählbar und trägt den Grund im Wortlaut', () => {
    expect(eintrag().available).toBe(false);
    expect(eintrag().reason).toBe(de[GRUND]);
    expect(de[GRUND]).toContain('wird noch eingelesen');
  });

  it('die Zeile im Popup zeigt den Grund im Eintrag, auch für Vorlese-Programme', async () => {
    const offen = showCommandPalette();
    const zeilen = [...document.querySelectorAll('#command-palette-list button')];
    const zeile = zeilen.find((b) => b.textContent.includes(de['command.database.openInForm']));
    expect(zeile.getAttribute('aria-disabled')).toBe('true');
    expect(zeile.classList.contains('unavailable')).toBe(true);
    // Der Grund ist Inhalt der Schaltfläche und damit Teil ihres Namens.
    expect(zeile.querySelector('.command-palette-reason').textContent).toBe(de[GRUND]);
    // Ein Klick wählt den Eintrag nicht; das Popup bleibt offen.
    zeile.click();
    expect(document.querySelector('#command-palette-modal').hidden).toBe(false);
    // Gegenprobe: Keine andere Zeile trägt einen Grund.
    expect(document.querySelectorAll('#command-palette-list .command-palette-reason')).toHaveLength(
      1,
    );
    document.querySelector('#btn-command-palette-cancel').click();
    expect(await offen).toBe(null);
  });

  it('die zentrale Ausführung meldet genau diesen Grund und führt nichts aus', async () => {
    expect(executeCommandById('database.openInForm')).toBe(false);
    await ruhe();
    expect(hinweise).toEqual([GRUND]);
    expect(masken).toEqual([]);
  });

  it('ein Dokument ohne Datensatz-Kennung bekommt weiterhin «keine Karteikarte»', async () => {
    state.panes[0].tabs = [NOTIZ];
    expect(eintrag().available).toBe(false);
    expect(eintrag().reason).toBeUndefined();
    // Die zentrale Ausführung bleibt hier still wie bisher.
    expect(executeCommandById('database.openInForm')).toBe(false);
    expect(hinweise).toEqual([]);
    expect(await aktiveKarteikarteInMaske()).toBe(false);
    expect(hinweise).toEqual(['database.card.noCardActive']);
  });

  it('die übrigen Kommandos tragen keinen Grund und bleiben ohne Meldung (Gegenprobe)', async () => {
    const andere = buildPaletteEntries().filter((e) => e.id !== 'database.openInForm');
    expect(andere.length).toBeGreaterThan(100);
    expect(andere.filter((e) => 'reason' in e)).toEqual([]);
    const gesperrt = andere.filter((e) => !e.available);
    expect(gesperrt.length).toBeGreaterThan(0);
    for (const e of gesperrt) expect(executeCommandById(e.id)).toBe(false);
    await ruhe();
    expect(hinweise).toEqual([]);
  });

  it('die zentrale Ausführung bleibt nicht ohne Meldung', async () => {
    executeCommandById('database.openInForm');
    await ruhe();
    expect(hinweise.length + masken.length).toBeGreaterThan(0);
  });

  it('nach dem Aufbau ist der Eintrag wählbar und öffnet die Maske (Gegenprobe)', async () => {
    ueberblick = BEREIT;
    for (const fn of indexMeldungen) fn({});
    await ruhe();
    expect(eintrag().available).toBe(true);
    expect(eintrag().reason).toBeUndefined();
    expect(await aktiveKarteikarteInMaske()).toBe(true);
    expect(masken).toEqual([{ filePath: AUTHORS, recordId: 'r-00003' }]);
    expect(hinweise).toEqual([]);
  });
});
