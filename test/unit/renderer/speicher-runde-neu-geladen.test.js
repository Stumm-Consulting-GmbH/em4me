// @vitest-environment jsdom
// 4T-003060 (Epic 3E-000451, Story 4S-001262 AK9): Die Speicher-Runde endet
// still, wenn der Reiter während der Runde einen neuen Stand vom Datenträger
// übernommen hat.
//
// Ablauf aus dem Abnahme-Bericht 001: Beim Speichern ist die Teilungs-Frage des
// Hauptprozesses offen, die Datei wird inzwischen auf anderem Weg geändert, der
// Anwender lädt im Dialog «Datei inzwischen geändert» neu und antwortet danach
// auf die Teilungs-Frage. Der Hauptprozess meldet der laufenden Runde einen
// Zusammenstoß, weil ihr Text älter ist als die Datei. Ohne Behebung erschien
// der Dialog ein zweites Mal mit dem Satz zu ungespeicherten Bearbeitungen.
//
// Das Neuladen während der offenen Teilungs-Frage bildet der Stub von
// `saveFile` nach: Er übernimmt vor seiner Antwort den fremden Stand in den
// Reiter, wie es `reloadFile` tut. Aufbau nach dem Vorbild
// test/unit/renderer/eigene-version-behalten-reiter.test.js.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './api-stub.js';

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

// Die Antworten des Hauptprozesses der Reihe nach; jeder Aufruf wird
// aufgezeichnet.
let speicherAntworten = [];
let dialogAntworten = [];
// Wird vor der Antwort des Schreib-Aufrufs Nummer `beiAufruf` ausgeführt
// (Neuladen während der offenen Teilungs-Frage).
let waehrendDesSchreibens = null;
let beiAufruf = 1;
const aufrufe = { saveFile: [], confirmConflict: [], showSaveError: [] };

window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};
window.api.renderMarkdown = () => '';
window.api.getFileTimes = async () => ({ birthtimeMs: 0 });
window.api.unwatchFile = async () => {};
window.api.clearIndexOverlay = async () => {};
window.api.saveDrafts = async () => {};
window.api.calendarGetConfig = async () => ({ ok: false });
window.api.saveFile = async (pfad, inhalt, optionen) => {
  aufrufe.saveFile.push({ pfad, inhalt, optionen });
  if (waehrendDesSchreibens && aufrufe.saveFile.length === beiAufruf) {
    const schritt = waehrendDesSchreibens;
    waehrendDesSchreibens = null;
    schritt();
  }
  return speicherAntworten.shift();
};
window.api.confirmConflict = async (opts) => {
  aufrufe.confirmConflict.push(opts);
  return dialogAntworten.shift();
};
window.api.showSaveError = async (angabe) => {
  aufrufe.showSaveError.push(angabe);
};

const { state, createTab } = await import('../../../src/renderer/modules/app/app-state.js');
const { saveTab } = await import('../../../src/renderer/modules/views/save-export.js');
const { closeTab } = await import('../../../src/renderer/modules/tabs/tabs.js');

const PFAD = 'C:\\Bereich\\Notizen\\Eigene.md';
const GESPEICHERT = '# Eigene\n\nAlter Stand.\n';
const EIGEN = '# Eigene\n\nEigener Stand.\n';
const FREMD = '# Eigene\n\nFremder Stand.\n';
const FREMD2 = '# Eigene\n\nZweiter fremder Stand.\n';
const konflikt = (vorgefunden) => ({ ok: false, reason: 'conflict', vorgefunden });

function oeffneGeaendert() {
  const tab = createTab(PFAD, GESPEICHERT, { viewMode: 'rendered' });
  tab.name = 'Eigene.md';
  tab.content = EIGEN;
  tab.dirty = true;
  state.panes.length = 1;
  state.panes[0].tabs = [tab];
  state.panes[0].activeIndex = 0;
  state.activePaneIndex = 0;
  return tab;
}

beforeEach(() => {
  speicherAntworten = [];
  dialogAntworten = [];
  waehrendDesSchreibens = null;
  beiAufruf = 1;
  for (const liste of Object.values(aufrufe)) liste.length = 0;
});

afterEach(async () => {
  for (let i = state.panes[0].tabs.length - 1; i >= 0; i--) {
    await closeTab(0, i, { skipDirtyCheck: true });
  }
  state.panes.length = 1;
  state.panes[0].tabs = [];
  state.panes[0].activeIndex = -1;
  state.activePaneIndex = 0;
});

// Was `reloadFile` mit dem Reiter tut: Puffer und gelesener Stand werden der
// Stand vom Datenträger, der Reiter ist sauber.
function neuLaden(tab, stand) {
  tab.content = stand;
  tab.originalContent = stand;
  tab.dirty = false;
}

describe('Speicher-Runde nach dem Neuladen (4T-003060)', () => {
  it('AK1: neu geladen während der Runde, Zusammenstoß endet ohne Dialog und ohne Schreiben', async () => {
    const tab = oeffneGeaendert();
    waehrendDesSchreibens = () => neuLaden(tab, FREMD);
    speicherAntworten = [konflikt(FREMD)];
    dialogAntworten = ['keepOurs'];

    expect(await saveTab(0, 0)).toBe(false);

    expect(aufrufe.confirmConflict).toEqual([]);
    expect(aufrufe.saveFile).toHaveLength(1);
    expect(aufrufe.saveFile[0].optionen).toEqual({ expected: GESPEICHERT, force: false });
    expect(aufrufe.showSaveError).toEqual([]);
    expect(tab.content).toBe(FREMD);
    expect(tab.originalContent).toBe(FREMD);
    expect(tab.dirty).toBe(false);
  });

  it('AK1: nach dem Neuladen Getipptes bleibt ungespeichert im Reiter', async () => {
    const tab = oeffneGeaendert();
    const getippt = FREMD + '\nNach dem Neuladen getippt.\n';
    waehrendDesSchreibens = () => {
      neuLaden(tab, FREMD);
      tab.content = getippt;
      tab.dirty = true;
    };
    speicherAntworten = [konflikt(FREMD)];

    expect(await saveTab(0, 0)).toBe(false);

    expect(aufrufe.confirmConflict).toEqual([]);
    expect(aufrufe.saveFile).toHaveLength(1);
    expect(tab.content).toBe(getippt);
    expect(tab.originalContent).toBe(FREMD);
    expect(tab.dirty).toBe(true);
  });

  it('AK2: ohne Neuladen erscheint der Dialog wie bisher', async () => {
    const tab = oeffneGeaendert();
    speicherAntworten = [konflikt(FREMD), { ok: true, path: PFAD }];
    dialogAntworten = ['keepOurs'];

    expect(await saveTab(0, 0)).toBe(true);

    expect(aufrufe.confirmConflict).toEqual([{ detail: PFAD, erneut: false }]);
    expect(aufrufe.saveFile.map((a) => a.optionen)).toEqual([
      { expected: GESPEICHERT, force: false },
      { expected: FREMD, force: true },
    ]);
    expect(tab.dirty).toBe(false);
    expect(tab.originalContent).toBe(EIGEN);
  });

  // Zweitblick Runde 1, Befund 4: Die neue Prüfung greift nur vor dem ersten
  // Dialog. Nach «Eigene Version behalten» stellt das erzwungene Speichern die
  // Teilungs-Frage erneut; wird währenddessen neu geladen, erscheint der Dialog
  // wie bisher noch einmal, und geschrieben wird der neu geladene Text.
  it('AK2: neu geladen erst nach «Eigene Version behalten», der Dialog erscheint erneut', async () => {
    const tab = oeffneGeaendert();
    beiAufruf = 2;
    waehrendDesSchreibens = () => neuLaden(tab, FREMD2);
    speicherAntworten = [konflikt(FREMD), konflikt(FREMD2), { ok: true, path: PFAD }];
    dialogAntworten = ['keepOurs', 'keepOurs'];

    expect(await saveTab(0, 0)).toBe(true);

    expect(aufrufe.confirmConflict).toEqual([
      { detail: PFAD, erneut: false },
      { detail: PFAD, erneut: true },
    ]);
    expect(aufrufe.saveFile.map((a) => a.optionen)).toEqual([
      { expected: GESPEICHERT, force: false },
      { expected: FREMD, force: true },
      { expected: FREMD2, force: true },
    ]);
    expect(aufrufe.saveFile[2].inhalt).toBe(FREMD2);
    expect(tab.dirty).toBe(false);
  });
});
