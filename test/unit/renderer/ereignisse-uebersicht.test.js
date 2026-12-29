// @vitest-environment jsdom
// 4T-003286 (Story 4S-000374, AK2, AK4 und AK5): die Bedien-Wege der Übersicht
// (Dashboard) des Ereignis-Blocks. Der Klick auf eine Zeile wechselt zur
// Tabelle und öffnet dort die Bearbeitung des Eintrags, auch wenn ein Filter
// ihn in der Tabelle verbirgt; ein Filter ändert die Übersicht nicht; wo nicht
// gepflegt werden kann, bleibt es beim Sprung zur Zeile. Dazu der eigenständige
// HTML-Export und Schalter 5 («Bisheriges Verhalten», die bisherige Übersicht).
//
// Geprüft am Bedienweg mit dem Markup der echten Pipeline (Muster
// ereignisse-zeitachse.test.js): Ersetzt ist allein der Neuaufbau der Spalte
// nach dem Zurückschreiben (renderPaneContent). Rechnung und Markup prüft
// test/unit/perspective-events-uebersicht.test.js.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { EditorState } from '@codemirror/state';
import { EVENTS_LEGACY_VORGABE } from '../../../src/shared/events/events-legacy.js';

global.fetch = async () => ({ ok: true, json: async () => de });

let neuAufbauen = () => {};
vi.mock('../../../src/renderer/modules/views/pane-render.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderPaneContent: () => neuAufbauen(),
}));

const { loadTranslations, applyTranslations } = await import('../../../src/renderer/i18n.js');
const { bindPerspectiveEventsEditor } =
  await import('../../../src/renderer/modules/events/events-editor.js');
const { getActiveRowEdit, cancelRowEdit, commitRowEdit } =
  await import('../../../src/renderer/modules/events/events-row-edit.js');
const { applyPerspectiveEventsIfPresent } =
  await import('../../../src/renderer/modules/events/events-view.js');
const { applyPerspectiveEventsViewStates } =
  await import('../../../src/renderer/modules/events/events-view-state.js');
const { uebernimmEventsLegacy } =
  await import('../../../src/renderer/modules/events/events-legacy-schalter.js');
const { erfasseHtmlExport } = await import('../../../src/renderer/modules/views/html-export.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');

// Wie das Vorlade-Skript: Der Stand geht auch in die Render-Pipeline. Über
// require, weil markdown.js (CommonJS) dieselbe Instanz lesen muss.
const { configureEventsLegacy } = createRequire(import.meta.url)(
  '../../../src/shared/markdown/events-legacy-stand.js',
);
window.api.configureEventsLegacy = configureEventsLegacy;

// Stichtag ist ein Dienstag.
const HEUTE = '2026-12-22';
const ZEILEN = [
  'view: dashboard',
  'filter: Nur Termine := categories=termin',
  '| 2026-12-24 | | Bescherung | termin | | | | | |',
  '| 1990-12-22 | | Geburtstag Anna | geburtstag | | x | | | |',
  '| 2026-12-18 | | Abgabe | projekt | | | | | |',
  '| 2024-03-28 | | Projektstart | projekt | | | | | |',
];

let wurzel;
let heute;

const schalter = (an) => uebernimmEventsLegacy({ ...EVENTS_LEGACY_VORGABE, ...an });

function aufbauen() {
  const quelle = paneEditors[0].state.doc.toString();
  wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(quelle, 'de')}</div>`;
  // Fester Stichtag statt des Kalendertags des Prüflaufs.
  wurzel.querySelector('.perspective-events').dataset.evToday = heute;
  applyTranslations(wurzel);
  applyPerspectiveEventsIfPresent(wurzel);
  applyPerspectiveEventsViewStates(wurzel);
}

function seite({ zeilen = ZEILEN, stichtag = HEUTE, tab = {} } = {}) {
  heute = stichtag;
  const quelle = ['```perspective-events', ...zeilen, '```', ''].join('\n');
  state.panes[0].tabs = [{ path: 'C:/Bereich/Uebersicht.md', viewMode: 'rendered', ...tab }];
  state.panes[0].activeIndex = 0;
  paneEditors[0] = {
    state: EditorState.create({ doc: quelle }),
    dispatch(spec) {
      this.state = this.state.update(spec).state;
    },
  };
  wurzel = document.createElement('div');
  wurzel.className = 'pane-group';
  wurzel.dataset.pane = '0';
  document.body.appendChild(wurzel);
  bindPerspectiveEventsEditor(wurzel);
  neuAufbauen = aufbauen;
  aufbauen();
}

const maus = (el) => {
  expect(el).not.toBeNull();
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
};
const klick = (sel) => maus(wurzel.querySelector(sel));
const ansicht = (name) => klick(`.pev-viewbtn[data-ev-viewbtn="${name}"]`);
const gezeigt = () => wurzel.querySelector('.pev-display').dataset.evDisplay;
const kachel = (name) => wurzel.querySelector(`.pev-dash-card[data-ev-card="${name}"]`);
const texte = (name) =>
  [...kachel(name).querySelectorAll('.pev-dash-row .pev-dash-text')].map((el) => el.textContent);
const zeile = (name, index) => kachel(name).querySelector(`.pev-dash-row[data-ev-edit="${index}"]`);
const filtern = (name) => {
  klick('.pev-filter-toggle');
  const auswahl = wurzel.querySelector('.pev-filter-saved');
  auswahl.value = name;
  auswahl.dispatchEvent(new Event('change', { bubbles: true }));
};

let gerollt;

beforeEach(async () => {
  await loadTranslations('de');
  paneEditors.length = 0;
  schalter({});
  gerollt = [];
  // Der Sprung zur Zeile läuft im nächsten Bild; hier sofort.
  vi.stubGlobal('requestAnimationFrame', (cb) => {
    cb(0);
    return 0;
  });
  Element.prototype.scrollIntoView = function (opts) {
    gerollt.push({ el: this, opts });
  };
});

afterEach(() => {
  if (getActiveRowEdit()) cancelRowEdit();
  wurzel.remove();
  wurzel = null;
  neuAufbauen = () => {};
  schalter({});
  vi.unstubAllGlobals();
  delete Element.prototype.scrollIntoView;
});

describe('Übersicht: Kacheln im Dokument (4T-003286, AK1 und AK2)', () => {
  it('zeigt die vier Kacheln mit den Einträgen des Blocks', () => {
    seite();
    expect(gezeigt()).toBe('dashboard');
    expect(
      [...wurzel.querySelectorAll('.pev-dash-card .pev-dash-title')].map((el) => el.textContent),
    ).toEqual(['Anstehend', 'Kürzlich vergangen', 'Meilensteine', 'Statistiken']);
    expect(texte('upcoming')).toEqual(['Geburtstag Anna', 'Bescherung']);
    expect(texte('recent')).toEqual(['Abgabe']);
    expect(texte('milestones')[0]).toBe('Projektstart');
    expect(kachel('stats').querySelector('.pev-dash-total').textContent).toBe(
      '4 Ereignisse gesamt',
    );
  });

  it('bleibt unter einem Filter unverändert, während die Tabelle ihn anwendet', () => {
    seite();
    const vorher = wurzel.querySelector('.pev-dashboard').innerHTML;
    filtern('Nur Termine');
    expect(gezeigt()).toBe('dashboard');
    expect(wurzel.querySelector('.pev-dashboard').innerHTML).toBe(vorher);
    expect(texte('upcoming')).toEqual(['Geburtstag Anna', 'Bescherung']);
    ansicht('table');
    const verborgen = [...wurzel.querySelectorAll('tr[data-ev-row]')].map((tr) =>
      tr.classList.contains('pev-row-hidden'),
    );
    expect(verborgen).toEqual([false, true, true, true]);
  });
});

describe('Übersicht: Klick auf eine Zeile (4T-003286, AK4)', () => {
  it('wechselt zur Tabelle und öffnet die Bearbeitung des Eintrags', () => {
    seite();
    maus(zeile('upcoming', 1));
    expect(gezeigt()).toBe('table');
    const tr = wurzel.querySelector('tr[data-ev-row="1"]');
    expect(tr.classList.contains('pev-editing')).toBe(true);
    expect(tr.querySelector('.pev-edit-text').value).toBe('Geburtstag Anna');
    expect(tr.querySelector('.pev-edit-date').value).toBe('1990-12-22');
    expect(getActiveRowEdit().rowIdx).toBe(1);
    expect(document.activeElement).toBe(tr.querySelector('.pev-edit-text'));
    expect(gerollt).toEqual([{ el: tr, opts: { block: 'center' } }]);
  });

  it('öffnet die Bearbeitung aus jeder Kachel', () => {
    seite();
    maus(zeile('recent', 2));
    expect(getActiveRowEdit().rowIdx).toBe(2);
    cancelRowEdit();
    ansicht('dashboard');
    maus(zeile('milestones', 3));
    expect(gezeigt()).toBe('table');
    expect(getActiveRowEdit().rowIdx).toBe(3);
  });

  it('trifft auch mit einem Klick auf eine Angabe in der Zeile', () => {
    seite();
    maus(zeile('upcoming', 0).querySelector('.pev-dash-in'));
    expect(getActiveRowEdit().rowIdx).toBe(0);
  });

  it('zeigt die Zeile zum Bearbeiten, auch wenn der Filter sie verbirgt', () => {
    seite();
    filtern('Nur Termine');
    maus(zeile('upcoming', 1));
    expect(gezeigt()).toBe('table');
    const tr = wurzel.querySelector('tr[data-ev-row="1"]');
    expect(tr.classList.contains('pev-row-hidden')).toBe(false);
    expect(tr.classList.contains('pev-editing')).toBe(true);
    // Die übrigen verborgenen Zeilen bleiben verborgen.
    expect(wurzel.querySelector('tr[data-ev-row="2"]').classList.contains('pev-row-hidden')).toBe(
      true,
    );
  });

  it('lässt die bearbeitete Zeile sichtbar, wenn der Ansichts-Zustand neu angewandt wird', () => {
    seite();
    filtern('Nur Termine');
    maus(zeile('upcoming', 1));
    const sortierung = wurzel.querySelector('.pev-sort-select');
    sortierung.value = 'text';
    sortierung.dispatchEvent(new Event('change', { bubbles: true }));
    const tr = wurzel.querySelector('tr[data-ev-row="1"]');
    expect(tr.classList.contains('pev-editing')).toBe(true);
    expect(tr.classList.contains('pev-row-hidden')).toBe(false);
    expect(wurzel.querySelector('tr[data-ev-row="2"]').classList.contains('pev-row-hidden')).toBe(
      true,
    );
  });

  it('zählt die zum Bearbeiten gezeigte Zeile mit und verbirgt sie nach dem Abbrechen', () => {
    seite();
    filtern('Nur Termine');
    maus(zeile('upcoming', 1));
    const zaehl = () => wurzel.querySelector('.pev-filter-count').textContent;
    expect(zaehl()).toBe('2 von 4 Einträgen');
    wurzel.querySelector('tr[data-ev-row="1"] .pev-cancel-btn').click();
    expect(wurzel.querySelector('tr[data-ev-row="1"]').classList.contains('pev-row-hidden')).toBe(
      true,
    );
    expect(zaehl()).toBe('1 von 4 Einträgen');
  });

  it('schreibt die Änderung in den Block und die Übersicht zeigt sie', () => {
    seite();
    maus(zeile('upcoming', 0));
    const tr = wurzel.querySelector('tr[data-ev-row="0"]');
    tr.querySelector('.pev-edit-text').value = 'Bescherung bei Oma';
    expect(commitRowEdit()).toBe(true);
    expect(paneEditors[0].state.doc.toString()).toMatch(
      /^\| 2026-12-24 \| +\| Bescherung bei Oma +\| termin +\|/m,
    );
    ansicht('dashboard');
    expect(texte('upcoming')).toEqual(['Geburtstag Anna', 'Bescherung bei Oma']);
  });

  it('öffnet auch, wenn der Ansichts-Wechsel eine offene Bearbeitung abgehängt hat', () => {
    seite();
    maus(zeile('upcoming', 0));
    expect(getActiveRowEdit().rowIdx).toBe(0);
    // Neuaufbau der Spalte mitten in der Bearbeitung: Ihre Zeile ist danach nicht
    // mehr im Dokument; der Zugriff räumt den gemerkten Stand ab (Zweitblick Runde 1).
    aufbauen();
    expect(getActiveRowEdit()).toBeNull();
    ansicht('dashboard');
    maus(zeile('upcoming', 1));
    expect(gezeigt()).toBe('table');
    expect(getActiveRowEdit().rowIdx).toBe(1);
    expect(getActiveRowEdit().tr.isConnected).toBe(true);
  });

  it('springt nur zur Zeile, wo nicht gepflegt werden kann', () => {
    seite({ tab: { manualPage: true } });
    maus(zeile('upcoming', 1));
    expect(gezeigt()).toBe('table');
    const tr = wurzel.querySelector('tr[data-ev-row="1"]');
    expect(getActiveRowEdit()).toBeNull();
    expect(tr.classList.contains('pev-editing')).toBe(false);
    expect(tr.classList.contains('pev-jump-flash')).toBe(true);
    expect(gerollt).toEqual([{ el: tr, opts: { block: 'center' } }]);
  });
});

describe('Übersicht: Export und Schalter 5 (4T-003286, AK5)', () => {
  it('steht im eigenständigen HTML-Export mit dem Stand des Export-Zeitpunkts', async () => {
    seite();
    const { html } = await erfasseHtmlExport({
      quelle: wurzel.querySelector('.markdown-body'),
      alsElement: false,
      titel: 'Übersicht',
    });
    expect(html).toContain('pev-dash-cards');
    expect(html).toContain('data-ev-card="stats"');
    expect(html).toContain('4 Ereignisse gesamt');
    expect(html).toContain('Geburtstag Anna');
    expect(html).not.toContain('pev-switcher');
  });

  it('zeigt mit Schalter 5 die bisherige Übersicht mit Filter-Wirkung und Sprung zur Zeile', () => {
    schalter({ dashboard: true });
    seite();
    expect(gezeigt()).toBe('dashboard');
    expect(wurzel.querySelector('.pev-dash-card')).toBeNull();
    expect([...wurzel.querySelectorAll('.pev-dash-title')].map((el) => el.textContent)).toEqual([
      'Anstehende Ereignisse',
      'Meilensteine',
      'Kategorien',
    ]);
    const chips = () =>
      [...wurzel.querySelectorAll('.pev-dash-item .pev-event-chip')].map((el) => el.textContent);
    expect(chips()).toContain('Geburtstag Anna');
    filtern('Nur Termine');
    expect(chips()).toEqual(['Bescherung']);
    klick('.pev-dash-item .pev-event-chip[data-ev-jump="0"]');
    expect(gezeigt()).toBe('table');
    expect(getActiveRowEdit()).toBeNull();
    expect(wurzel.querySelector('tr[data-ev-row="0"]').classList.contains('pev-jump-flash')).toBe(
      true,
    );
  });
});
