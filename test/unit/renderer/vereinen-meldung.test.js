// @vitest-environment jsdom
// 4T-002876 (Epic 3E-000451), Weg W3, Plan-Punkt 3 und AK4: Der Anzeige-Prozess
// zeigt die Ausgänge des Schreib-Bausteins beim Vereinen geteilter Dokumente
// dort, wo das Vereinen sein Ergebnis zeigt, in der Statusleiste.
//
// Belegt wird an `rejoinActiveDocumentParts` mit dem echten Modul
// file-actions.js: `busy` und `collision` zeigen die gemeinsamen Sätze des
// Bausteins, eine Abweisung des Definitions-Schutzes ihren Satz, ein
// unbekannter Code den allgemeinen Satz des Vereinens. Die Antworten des
// Hauptprozesses bildet `window.api` nach (api-stub.js); den Hauptprozess
// belegt test/unit/vereinen-über-den-baustein.test.js. Aufbau nach dem Vorbild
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

let antwort = null;
window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};
window.api.renderMarkdown = () => '';
window.api.getFileTimes = async () => ({ birthtimeMs: 0 });
window.api.unwatchFile = async () => {};
window.api.clearIndexOverlay = async () => {};
window.api.saveDrafts = async () => {};
window.api.calendarGetConfig = async () => ({ ok: false });
window.api.rejoinParts = async () => antwort;

const { state, createTab } = await import('../../../src/renderer/modules/app/app-state.js');
const { rejoinActiveDocumentParts } =
  await import('../../../src/renderer/modules/views/file-actions.js');
const { closeTab } = await import('../../../src/renderer/modules/tabs/tabs.js');
const { t } = await import('../../../src/renderer/i18n.js');

const PFAD = 'C:\\Bereich\\Notizen\\Geteilt.md';
const TEXT = '# Geteilt\n\nInhalt.\n';
const hinweis = () => document.getElementById('statusbar-hint');

function oeffne() {
  const tab = createTab(PFAD, TEXT, { viewMode: 'rendered' });
  tab.name = 'Geteilt.md';
  state.panes.length = 1;
  state.panes[0].tabs = [tab];
  state.panes[0].activeIndex = 0;
  state.activePaneIndex = 0;
  return tab;
}

beforeEach(() => {
  antwort = null;
  hinweis().textContent = '';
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

describe('Meldungen des Vereinens in der Statusleiste (4T-002876)', () => {
  it.each([
    ['busy', 'save.writeBusy'],
    ['collision', 'save.writeCollision'],
    ['not-split', 'statusbar.rejoinNotSplit'],
    ['parts-missing', 'statusbar.rejoinPartsMissing'],
    ['unbekannt', 'statusbar.rejoinFailed'],
  ])('Code %s zeigt %s, der Reiter bleibt unverändert', async (code, schluessel) => {
    const tab = oeffne();
    antwort = { ok: false, code, reason: code };

    await rejoinActiveDocumentParts();

    expect(hinweis().textContent).toBe(t(schluessel));
    expect(hinweis().classList.contains('error')).toBe(true);
    expect(tab.content).toBe(TEXT);
  });

  it('AK4: eine Abweisung des Definitions-Schutzes zeigt ihren Satz', async () => {
    const tab = oeffne();
    const satz = 'Die Rolle «leser» darf die Definition der Tabelle «Library» nicht ändern.';
    antwort = { ok: false, code: 'defineNichtErlaubt', error: satz, satz };

    await rejoinActiveDocumentParts();

    expect(hinweis().textContent).toBe(satz);
    expect(hinweis().classList.contains('error')).toBe(true);
    expect(tab.content).toBe(TEXT);
  });
});
