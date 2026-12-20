// @vitest-environment jsdom
// 4T-003205 (Bündel 3E-000494): Das Lesezeichen-Panel im leeren Zustand ohne
// geöffnetes Dokument.
//
// Ohne Reiter entscheidet `updateEmptyState` (views.js), ob die Spalten-Fläche
// mit der Seitenleiste sichtbar bleibt. Für die Lesezeichen prüfte sie nur den
// allgemeinen Baum, das Panel selbst (`applyBookmarksVisibility`) dagegen beide
// Abschnitte über `hasAnyBookmarks`. Lagen nur Bereichs-Lesezeichen vor, war das
// Panel zwar eingeblendet, die Fläche darum aber verborgen. Dazu kam, dass
// `loadAreaBookmarks` den leeren Zustand nach dem Laden nicht nachzog.
//
// Geprüft wird an der Spalten-Fläche (`#panes-container`, Sichtbarkeit und
// Klasse `is-empty-with-bookmarks`) und am Abschnitt des Panels selbst. Damit
// die Lesezeichen allein entscheiden, sind Bereichs-Panel, Erinnerungen und Uhr
// ausgeschaltet; jedes davon hielte die Fläche sonst aus eigenem Grund sichtbar.
//
//   (a) allgemeiner Baum leer, Bereichs-Baum gefüllt, Bereich geöffnet: sichtbar
//   (b) beide Bäume leer: verborgen (Story 4S-000653, AK7)
//   (c) nur allgemeiner Baum gefüllt: sichtbar
//   (d) Bereichs-Lesezeichen kommen nach dem ersten Aufruf an: nachgezogen
import { describe, it, expect, beforeEach } from 'vitest';
// Muster panel-oeffnen.test.js: die gemeinsame Attrappe der Renderer-Prüfungen.
import './renderer/api-stub.js';

// Der Baum-Aufbau prüft je Datei-Lesezeichen, ob das Ziel noch existiert.
window.api.fileExists = async () => true;
window.api.reportMenuState = () => {};
// Antwort der Bereichsdatei auf das Laden der Bereichs-Lesezeichen; die
// Prüffälle setzen den Inhalt.
let bereichsAntwort = [];
window.api.bookmarksGetConfig = async () => ({ ok: true, config: bereichsAntwort });

// Panel-Markup VOR dem Modul-Import, weil getPaneEls die Element-Referenzen
// beim ersten Zugriff festhält (Muster lesezeichen-kontextmenue.test.js).
const pane0 = document.querySelector('.pane-group[data-pane="0"]');
pane0.innerHTML = `
  <section class="sidebar-section sidebar-bookmarks" hidden>
    <header class="sidebar-section-header">
      <h2 class="sidebar-section-title">Lesezeichen</h2>
    </header>
    <div class="sidebar-section-body">
      <div class="bookmarks-group bookmarks-group-area" hidden>
        <div class="bookmarks-group-head">Bereichs-Lesezeichen</div>
        <div class="bookmarks-area-empty" hidden></div>
        <ul class="bookmarks-area-tree"></ul>
      </div>
      <div class="bookmarks-group bookmarks-group-general">
        <div class="bookmarks-group-head" hidden>Lesezeichen</div>
        <div class="bookmarks-empty"></div>
        <ul class="bookmarks-tree"></ul>
      </div>
    </div>
  </section>
`;

const { state } = await import('../../src/renderer/modules/app/app-state.js');
const { isAllEmpty, updateEmptyState } = await import('../../src/renderer/modules/views/views.js');
const { loadAreaBookmarks } = await import('../../src/renderer/modules/bookmarks/bookmarks.js');

const flaeche = document.getElementById('panes-container');
const abschnitt = pane0.querySelector('.sidebar-bookmarks');

const BEREICH = 'C:/abnahme/bereich';
const BEREICHS_LESEZEICHEN = [{ type: 'file', id: 'b-bereich', filePath: 'notizen/start.md' }];
const ALLGEMEINE_LESEZEICHEN = [{ type: 'file', id: 'b-allgemein', filePath: 'C:/notizen/a.md' }];

function flaecheSichtbar() {
  return (
    flaeche.style.visibility !== 'hidden' && pane0.classList.contains('is-empty-with-bookmarks')
  );
}

beforeEach(() => {
  // Leerer Zustand: eine Spalte ohne Reiter.
  state.panes.length = 1;
  state.panes[0].tabs = [];
  state.panes[0].activeIndex = -1;
  // Das Lesezeichen-Panel ist eingeschaltet, alles andere aus.
  state.bookmarks.visibleByPane[0] = true;
  state.bookmarks.visibleByPane[1] = false;
  state.areaPanel.visibleByPane = [false, false];
  state.reminders.visibleByPane = [false, false];
  state.clock.visibleByPane = [false, false];
  state.areaPath = null;
  state.bookmarks.tree = [];
  state.bookmarks.areaTree = [];
  bereichsAntwort = [];
  // Ausgangslage ohne Lesezeichen: Fläche und Abschnitt verborgen, damit jeder
  // Prüffall die Sichtbarkeit selbst herstellen muss.
  flaeche.style.visibility = 'hidden';
  pane0.classList.remove('is-empty-with-bookmarks');
  abschnitt.hidden = true;
});

describe('Lesezeichen-Panel ohne geöffnetes Dokument (4T-003205)', () => {
  it('Voraussetzung: kein Reiter offen', () => {
    expect(isAllEmpty()).toBe(true);
  });

  it('(a) nur Bereichs-Lesezeichen bei geöffnetem Bereich: Fläche und Panel sichtbar', () => {
    state.areaPath = BEREICH;
    state.bookmarks.areaTree = structuredClone(BEREICHS_LESEZEICHEN);
    updateEmptyState();
    expect(flaecheSichtbar()).toBe(true);
    expect(abschnitt.hidden).toBe(false);
  });

  it('(b) ohne jedes Lesezeichen: Fläche verborgen (4S-000653, AK7)', () => {
    state.areaPath = BEREICH;
    updateEmptyState();
    expect(flaeche.style.visibility).toBe('hidden');
    expect(pane0.classList.contains('is-empty-with-bookmarks')).toBe(false);
    expect(abschnitt.hidden).toBe(true);
  });

  it('(c) nur allgemeine Lesezeichen: Fläche und Panel sichtbar', () => {
    state.bookmarks.tree = structuredClone(ALLGEMEINE_LESEZEICHEN);
    updateEmptyState();
    expect(flaecheSichtbar()).toBe(true);
    expect(abschnitt.hidden).toBe(false);
  });

  it('(d) später geladene Bereichs-Lesezeichen ziehen den leeren Zustand nach', async () => {
    state.areaPath = BEREICH;
    updateEmptyState();
    expect(flaeche.style.visibility).toBe('hidden');
    bereichsAntwort = structuredClone(BEREICHS_LESEZEICHEN);
    await loadAreaBookmarks();
    expect(state.bookmarks.areaTree).toHaveLength(1);
    expect(flaecheSichtbar()).toBe(true);
    expect(abschnitt.hidden).toBe(false);
  });
});
