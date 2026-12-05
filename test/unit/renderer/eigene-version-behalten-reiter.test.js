// @vitest-environment jsdom
// 4T-002876 (Epic 3E-000451), Plan-Punkt 7, AK3 und AK5: Der Anzeige-Prozess
// speichert nach «Eigene Version behalten» nur gegen den Stand, den der
// Hauptprozess mit dem Konflikt gemeldet hat (`vorgefunden`).
//
// Belegt wird an `saveTab` mit dem echten Modul save-export.js
// (`schreibeReiter`): Nach «eigene behalten» geht der vorgefundene Stand als
// Erwartung samt `force` mit. Meldet der Hauptprozess erneut einen Konflikt,
// erscheint der Dialog noch einmal, nun mit `erneut`, und das nächste Speichern
// trägt den neu vorgefundenen Stand. Weist der Hauptprozess ein erzwungenes
// Speichern ohne Bezugs-Stand ab (`force-ohne-stand`), bleibt der Reiter
// geändert, und der Fehler-Dialog bekommt Pfad und Code. Die Antworten des
// Hauptprozesses bildet `window.api` nach (api-stub.js); das Verhalten des
// Hauptprozesses selbst belegt test/unit/eigene-version-behalten.test.js.
// Aufbau nach dem Vorbild test/unit/renderer/speichern-belegt-reiter.test.js.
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
const FREMD2 = '# Eigene\n\nNoch einmal fremd.\n';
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

describe('Eigene Version behalten im Anzeige-Prozess (4T-002876)', () => {
  it('Plan-Punkt 7: nach «eigene behalten» geht der gesehene Stand als Erwartung mit', async () => {
    const tab = oeffneGeaendert();
    speicherAntworten = [konflikt(FREMD), { ok: true, path: PFAD, gesichert: true }];
    dialogAntworten = ['keepOurs'];

    expect(await saveTab(0, 0)).toBe(true);

    expect(aufrufe.saveFile.map((a) => a.optionen)).toEqual([
      { expected: GESPEICHERT, force: false },
      { expected: FREMD, force: true },
    ]);
    expect(aufrufe.confirmConflict).toEqual([{ detail: PFAD, erneut: false }]);
    expect(tab.dirty).toBe(false);
    expect(tab.originalContent).toBe(EIGEN);
  });

  it('AK3, Auflage 2: eine Änderung nach dem Dialog bringt den Dialog erneut, mit Grund und neuem Stand', async () => {
    const tab = oeffneGeaendert();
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
    expect(aufrufe.saveFile.every((a) => a.inhalt === EIGEN)).toBe(true);
    expect(tab.dirty).toBe(false);
  });

  it('Plan-Punkt 8: weist der Hauptprozess ohne Bezugs-Stand ab, bleibt der Reiter geändert', async () => {
    const tab = oeffneGeaendert();
    speicherAntworten = [
      { ok: false, reason: 'conflict' },
      { ok: false, code: 'force-ohne-stand', error: 'force-ohne-stand' },
    ];
    dialogAntworten = ['keepOurs'];

    expect(await saveTab(0, 0)).toBe(false);

    expect(aufrufe.saveFile[1].optionen).toEqual({ expected: undefined, force: true });
    expect(aufrufe.showSaveError).toHaveLength(1);
    expect(aufrufe.showSaveError[0]).toMatchObject({ pfad: PFAD, code: 'force-ohne-stand' });
    expect(tab.dirty).toBe(true);
    expect(tab.originalContent).toBe(GESPEICHERT);
  });
});
