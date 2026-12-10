// @vitest-environment jsdom
// 4T-003051 (Bündel 3E-000463): Die Bereichssuche meldet das Einlesen.
//
// Der erste Suchlauf nach dem Öffnen eines Bereichs liest dessen Vorrat ein,
// über ein Netzlaufwerk bis zu Minuten. Solange zeigten Suchleiste und
// Trefferliste «Keine Treffer», und das sah wie ein Fehlschlag der Suche aus.
// Geprüft wird der Zustand, solange der Lieferant des Bereichs noch nicht
// geantwortet hat, und was danach ohne neue Eingabe erscheint. Der Lieferant
// ist steuerbar: Erst der Prüffall gibt seine Antwort frei, so steht fest, dass
// der Zustand VOR dem Ergebnis gemessen wird.
import { describe, it, expect, beforeEach } from 'vitest';
import './api-stub.js';

// Panel-Abschnitte wie in such-panel-auswahl.test.js, vor dem ersten Zugriff
// von app-state.js auf die Element-Verweise.
for (const pane of document.querySelectorAll('.pane-group')) {
  pane.innerHTML = `
    <section class="sidebar-section sidebar-searchresults">
      <div class="search-results-status"></div>
      <div class="search-results-list"></div>
    </section>`;
}
Element.prototype.scrollIntoView = () => {};

// Die Bedienelemente der Suchleiste, soweit search.js sie anfasst (Muster
// such-raum.test.js).
const ids = ['search-bar', 'search-count', 'search-scope', 'regex-help-popover'];
const knoepfe = [
  'btn-search-replace',
  'btn-search-replace-all',
  'btn-search-case',
  'btn-search-regex',
  'btn-search-help',
  'btn-search-prev',
  'btn-search-next',
  'btn-search-close',
];
document.body.insertAdjacentHTML(
  'beforeend',
  ids.map((id) => `<div id="${id}"></div>`).join('') +
    knoepfe.map((id) => `<button id="${id}"></button>`).join('') +
    '<input id="search-input"><input id="search-replace"><dl id="regex-help-list"></dl>',
);

const { leereTreffer } = await import('../../../src/renderer/modules/search/search-panel.js');
const lauf = await import('../../../src/renderer/modules/search/search-run.js');
const { performSearch, search } = await import('../../../src/renderer/modules/search/search.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');

const BEREICH = 'C:/Bereich';

// Ohne geladene Sprache liefert t() den Schlüssel selbst; so zeigt der Text,
// welcher Schlüssel gewählt wurde.
const status = () =>
  document.querySelector('.pane-group[data-pane="0"] .search-results-status').textContent;
const zaehler = () => document.querySelector('#search-count');

const TREFFER = [
  {
    gruppe: 'alpha.md',
    gruppeTitel: 'alpha',
    quelle: 'area',
    sprung: { offset: 3, zeile: 0, spalte: 3, kennung: `${BEREICH}/alpha.md` },
    ausschnitt: '… Notiz …',
    von: 2,
    bis: 7,
  },
];
const GRUPPEN = [{ gruppe: 'alpha.md', titel: 'alpha', anzahl: 1 }];

// Ein Lieferant, dessen Antworten der Prüffall der Reihe nach freigibt.
function steuerbarerLieferant(raum) {
  const freigaben = [];
  lauf.registriereLieferant(raum, () => new Promise((r) => freigaben.push(r)));
  return {
    leer: (i = 0) => freigaben[i]({ treffer: [], gruppen: [], abgeschnitten: false }),
    mitTreffer: (i = 0) => freigaben[i]({ treffer: TREFFER, gruppen: GRUPPEN }),
  };
}

beforeEach(() => {
  // Mit Treffern öffnet der Lauf die Trefferliste; deren Melde- und Speicher-
  // Kanäle fehlen im Stub (Muster such-raum.test.js).
  window.api.reportMenuState = () => {};
  window.api.setSetting = async () => {};
  state.searchResults.visibleByPane[0] = true;
  state.searchResults.visibleByPane[1] = false;
  state.activePaneIndex = 0;
  lauf.leereRaumBestand(null);
  leereTreffer(null);
});

describe('4T-003051: Zustands-Zeile der Trefferliste während des Einlesens', () => {
  it('AK1: solange der Bereich gelesen wird, steht der Hinweis statt «Keine Treffer»', async () => {
    const gib = steuerbarerLieferant('area');
    const ergebnis = lauf.sucheImRaum('area', /Notiz/g);
    expect(status()).toBe('searchResults.areaPending');
    expect(lauf.raumLaufAusstehend('area')).toBe(true);
    gib.leer();
    await ergebnis;
  });

  it('AK2: ohne Treffer erscheint nach dem Einlesen «Keine Treffer», ohne neue Eingabe', async () => {
    const gib = steuerbarerLieferant('area');
    const ergebnis = lauf.sucheImRaum('area', /Notiz/g);
    gib.leer();
    await ergebnis;
    expect(status()).toBe('searchResults.empty');
    expect(lauf.raumLaufAusstehend('area')).toBe(false);
  });

  it('AK2: mit Treffern erscheinen sie nach dem Einlesen, ohne neue Eingabe', async () => {
    const gib = steuerbarerLieferant('area');
    const ergebnis = lauf.sucheImRaum('area', /Notiz/g);
    gib.mitTreffer();
    await ergebnis;
    expect(status()).toBe('searchResults.countFilesOne');
  });

  it('ein überholter Lauf beendet das Einlesen nicht; erst der jüngste', async () => {
    const gib = steuerbarerLieferant('area');
    const alt = lauf.sucheImRaum('area', /N/g);
    const neu = lauf.sucheImRaum('area', /Notiz/g);
    gib.leer(0);
    await alt;
    expect(status()).toBe('searchResults.areaPending');
    gib.mitTreffer(1);
    await neu;
    expect(status()).toBe('searchResults.countFilesOne');
  });

  it('Treffer eines früheren Laufs bleiben stehen, während der nächste liest', async () => {
    const gib = steuerbarerLieferant('area');
    const erster = lauf.sucheImRaum('area', /Notiz/g);
    gib.mitTreffer(0);
    await erster;
    const zweiter = lauf.sucheImRaum('area', /Notiz/g);
    expect(status()).toBe('searchResults.countFilesOne');
    gib.mitTreffer(1);
    await zweiter;
  });

  it('das Leeren des Bestands beendet den Zustand (Suchleiste geschlossen)', async () => {
    const gib = steuerbarerLieferant('area');
    const ergebnis = lauf.sucheImRaum('area', /Notiz/g);
    lauf.leereRaumBestand(null);
    expect(lauf.raumLaufAusstehend('area')).toBe(false);
    expect(status()).toBe('searchResults.noQuery');
    gib.leer();
    expect(await ergebnis).toBe(false);
    expect(status()).toBe('searchResults.noQuery');
  });

  it('andere Räume melden kein Einlesen des Bereichs', async () => {
    const gib = steuerbarerLieferant('pruefraum-einlesen');
    leereTreffer('pruefraum-einlesen');
    const ergebnis = lauf.sucheImRaum('pruefraum-einlesen', /Notiz/g);
    expect(status()).toBe('searchResults.empty');
    expect(lauf.raumLaufAusstehend('area')).toBe(false);
    gib.leer();
    await ergebnis;
  });
});

describe('4T-003051: Zähler der Suchleiste während des Einlesens', () => {
  beforeEach(() => {
    state.areaPath = BEREICH;
    state.panes[0].tabs = [{ path: `${BEREICH}/a.md`, content: 'Inhalt', viewMode: 'rendered' }];
    state.panes[0].activeIndex = 0;
    search.visible = true;
    search.query = 'Notiz';
    search.useRegex = false;
    search.caseSensitive = false;
  });

  it('AK1: der Zähler meldet das Einlesen, nicht «Keine Treffer», und ohne roten Zustand', async () => {
    const gib = steuerbarerLieferant('area');
    // Ein älterer Stand des Zählers, wie ihn das Schließen der Leiste hinterlässt.
    zaehler().textContent = 'search.noResults';
    zaehler().classList.add('empty');
    performSearch();
    expect(search.scope).toBe('area');
    expect(zaehler().textContent).toBe('search.areaPending');
    expect(zaehler().classList.contains('empty')).toBe(false);
    gib.leer();
    await Promise.resolve();
    await Promise.resolve();
  });

  it('AK2: nach dem Einlesen ohne Treffer steht «Keine Treffer», mit Treffern die Zahl', async () => {
    let gib = steuerbarerLieferant('area');
    performSearch();
    gib.leer();
    await new Promise((r) => setTimeout(r, 0));
    expect(zaehler().textContent).toBe('search.noResults');

    gib = steuerbarerLieferant('area');
    performSearch();
    gib.mitTreffer();
    await new Promise((r) => setTimeout(r, 0));
    expect(zaehler().textContent).toBe('1 / 1');
  });
});
