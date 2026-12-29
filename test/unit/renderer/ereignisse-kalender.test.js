// @vitest-environment jsdom
// 4T-003287 (Story 4S-000374, AK2 und AK4): das Tagesfenster des Ereignis-
// Blocks und die Klick-Wege des Kalenders, dazu Schalter 6 («Bisheriges
// Verhalten», bisheriger Kalender) und die Monats-Navigation am Monatsende.
//
// Geprüft am Bedienweg mit dem Markup der echten Pipeline (Muster
// ereignisse-pflege.test.js): Ersetzt ist allein der Neuaufbau der Spalte nach
// dem Zurückschreiben (renderPaneContent).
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
const { closeEventsDayDialog } =
  await import('../../../src/renderer/modules/events/events-day-dialog.js');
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

const ZEILEN = [
  'view: month',
  'filter: Nur Termine := categories=termin',
  '| 2026-12-19 | | Weihnachtsfeier | termin | Glühwein\\nund Gebäck | | | | |',
  '| 2026-12-18 | 2026-12-20 | Messe | projekt | | | | | |',
  '| 1950-12-19 | | Geburtstag Emil | geburtstag | | x | | | |',
  '| 2026-12-19 | | <b>fett</b> | | | | | | |',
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

function seite(zeilen = ZEILEN, stichtag = '2026-12-19') {
  heute = stichtag;
  const quelle = ['```perspective-events', ...zeilen, '```', ''].join('\n');
  state.panes[0].tabs = [{ path: 'C:/Bereich/Termine.md', viewMode: 'rendered' }];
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

const maus = (el, typ = 'click') => {
  expect(el).not.toBeNull();
  el.dispatchEvent(new MouseEvent(typ, { bubbles: true, cancelable: true, button: 0 }));
};
const klick = (sel) => maus(wurzel.querySelector(sel));
const klickTag = (iso) => klick(`.pev-cal-day[data-ev-day="${iso}"]`);
const fenster = () => document.querySelector('.pev-day-dialog');
const eintraege = () => [...fenster().querySelectorAll('.pev-day-entry')];
const eintrag = (text) =>
  eintraege().find((el) => el.querySelector('.pev-day-text').textContent === text);
const gezeigt = () => wurzel.querySelector('.pev-display').dataset.evDisplay;
const titel = () => wurzel.querySelector('.pev-cal-title').textContent;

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
  closeEventsDayDialog();
  wurzel.remove();
  wurzel = null;
  neuAufbauen = () => {};
  schalter({});
  vi.unstubAllGlobals();
  delete Element.prototype.scrollIntoView;
});

describe('Tagesfenster (4T-003287, AK2)', () => {
  it('öffnet sich per Klick auf einen Tag mit Titel und allen Einträgen des Tages', () => {
    seite();
    klickTag('2026-12-19');
    expect(fenster()).not.toBeNull();
    expect(fenster().querySelector('.pev-day-title').textContent).toBe(
      'Samstag, 19. Dezember 2026',
    );
    expect(eintraege().map((el) => el.querySelector('.pev-day-text').textContent)).toEqual([
      'Weihnachtsfeier',
      'Messe',
      'Geburtstag Emil',
      '<b>fett</b>',
    ]);
    const feier = eintrag('Weihnachtsfeier');
    expect(feier.querySelector('.pev-day-badge').textContent).toBe('Termin');
    expect(feier.querySelector('.pev-day-notes').textContent).toBe('Glühwein\nund Gebäck');
    expect(feier.querySelector('.pev-day-edit').textContent).toBe('Bearbeiten');
    expect(eintrag('Messe').querySelector('.pev-day-span').textContent).toBe(
      '2026-12-18 – 2026-12-20',
    );
    const emil = eintrag('Geburtstag Emil');
    expect(emil.querySelector('.pev-day-origin').textContent).toBe('Ursprung: 1950-12-19');
    expect(emil.querySelector('.pev-day-yearly').textContent).toContain('Jährlich wiederkehrend');
    expect(eintrag('<b>fett</b>').querySelector('.pev-day-badge').textContent).toBe('Keine');
    // Text aus dem Dokument bleibt Text.
    expect(fenster().querySelector('b')).toBeNull();
    expect(eintraege()).toHaveLength(4);
  });

  it('öffnet sich auch an einem Tag des fremden Monats und meldet einen leeren Tag', () => {
    seite();
    klickTag('2027-01-02');
    expect(fenster().querySelector('.pev-day-title').textContent).toBe('Samstag, 2. Januar 2027');
    expect(fenster().querySelector('.pev-day-empty').textContent).toBe(
      'Keine Ereignisse an diesem Tag',
    );
    expect(eintraege()).toHaveLength(0);
  });

  it.each([
    ['das Kreuz', () => maus(fenster().querySelector('.pev-day-x'))],
    ['«Schließen»', () => maus(fenster().querySelector('.pev-day-close'))],
    [
      'den Hintergrund',
      () => maus(document.querySelector('.pev-day-modal .bookmark-modal-backdrop')),
    ],
    [
      'Esc',
      () =>
        document.activeElement.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        ),
    ],
  ])('schließt über %s', (_, schliesse) => {
    seite();
    klickTag('2026-12-19');
    expect(fenster()).not.toBeNull();
    expect(fenster().querySelector('.pev-day-x').title).toBe('Schließen');
    expect(fenster().querySelector('.pev-day-close').textContent).toBe('Schließen');
    schliesse();
    expect(document.querySelector('.pev-day-modal')).toBeNull();
    // Der Kalender bleibt stehen.
    expect(gezeigt()).toBe('month');
  });

  // Zweitblick Runde 1: Esc gilt am Dokument, und das Schließen gibt den Fokus
  // zurück. Rot-Proben: Esc nur am Fenster lässt es hier offen; ohne Rückgabe
  // bleibt der Fokus auf dem Dokument-Rumpf.
  it('Esc schließt auch mit dem Fokus außerhalb, und der Fokus kehrt zurück', () => {
    seite();
    const vorher = document.createElement('button');
    wurzel.appendChild(vorher);
    vorher.focus();
    klickTag('2026-12-19');
    expect(fenster().contains(document.activeElement)).toBe(true);
    document.activeElement.blur();
    const taste = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(taste);
    expect(fenster()).toBeNull();
    expect(taste.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(vorher);
  });

  it('«Bearbeiten» springt zur Tabellen-Zeile und hebt sie hervor, ohne sie zu öffnen', () => {
    seite();
    klickTag('2026-12-19');
    maus(eintrag('Messe').querySelector('.pev-day-edit'));
    expect(document.querySelector('.pev-day-modal')).toBeNull();
    expect(gezeigt()).toBe('table');
    const tr = wurzel.querySelector('tr[data-ev-row="1"]');
    expect(tr.textContent).toContain('Messe');
    expect(tr.classList.contains('pev-jump-flash')).toBe(true);
    expect(gerollt).toEqual([{ el: tr, opts: { block: 'center' } }]);
    expect(wurzel.querySelector('tr.pev-editing')).toBeNull();
  });

  it('zeigt mit einem gespeicherten Filter nur dessen Einträge', () => {
    seite();
    klick('.pev-filter-toggle');
    const auswahl = wurzel.querySelector('.pev-filter-saved');
    auswahl.value = 'Nur Termine';
    auswahl.dispatchEvent(new Event('change', { bubbles: true }));
    klickTag('2026-12-19');
    expect(eintraege().map((el) => el.querySelector('.pev-day-text').textContent)).toEqual([
      'Weihnachtsfeier',
    ]);
  });

  it('öffnet sich in der Woche über die Tagesbeschriftung, ein Eintrag springt zur Zeile', () => {
    seite(ZEILEN.map((z) => (z === 'view: month' ? 'view: week' : z)));
    expect(titel()).toBe('KW 51 (14.12 – 20.12.2026)');
    klick('.pev-cal-dayopen[data-ev-dayopen="2026-12-19"]');
    expect(eintraege()).toHaveLength(4);
    closeEventsDayDialog();
    maus(wurzel.querySelector('.pev-cal-day[data-ev-day="2026-12-19"]'));
    expect(fenster()).toBeNull();
    klick('.pev-event-chip[data-ev-jump="2"]');
    expect(fenster()).toBeNull();
    expect(gezeigt()).toBe('table');
    expect(wurzel.querySelector('tr[data-ev-row="2"]').classList.contains('pev-jump-flash')).toBe(
      true,
    );
  });

  it('steht nicht im eigenständigen HTML-Export', async () => {
    seite();
    klickTag('2026-12-19');
    const { html } = await erfasseHtmlExport({
      quelle: wurzel.querySelector('.markdown-body'),
      alsElement: false,
      titel: 'Termine',
    });
    expect(html).toContain('pev-cal-dot');
    expect(html).not.toContain('pev-day-dialog');
    expect(html).not.toContain('pev-cal-nav');
  });
});

describe('Schalter 6, bisheriger Kalender (4T-003287, AK4)', () => {
  it('zeigt Text-Einträge, öffnet kein Tagesfenster und springt zur Zeile', () => {
    schalter({ calendar: true });
    seite();
    const tag = wurzel.querySelector('.pev-cal-day[data-ev-day="2026-12-19"]');
    expect(tag.querySelectorAll('.pev-event-chip')).toHaveLength(3);
    expect(tag.querySelector('.pev-cal-more').textContent).toBe('+1 weitere');
    expect(wurzel.querySelector('.pev-cal-dot')).toBeNull();
    maus(tag);
    expect(fenster()).toBeNull();
    maus(tag.querySelector('.pev-event-chip[data-ev-jump="0"]'));
    expect(gezeigt()).toBe('table');
    expect(wurzel.querySelector('tr[data-ev-row="0"]').classList.contains('pev-jump-flash')).toBe(
      true,
    );
  });

  it('öffnet in der Woche kein Tagesfenster über die Tagesbeschriftung', () => {
    schalter({ calendar: true });
    seite(ZEILEN.map((z) => (z === 'view: month' ? 'view: week' : z)));
    expect(wurzel.querySelector('.pev-cal-dayopen')).toBeNull();
    maus(wurzel.querySelector('.pev-cal-day[data-ev-day="2026-12-19"] .pev-cal-num'));
    expect(fenster()).toBeNull();
  });
});

describe('Monats-Navigation am Monatsende (4T-003287)', () => {
  it('springt vom 31. Januar in den Februar und weiter in den März', () => {
    seite(ZEILEN, '2027-01-31');
    expect(titel()).toBe('Januar 2027');
    klick('.pev-cal-next');
    expect(titel()).toBe('Februar 2027');
    klick('.pev-cal-next');
    expect(titel()).toBe('März 2027');
    klick('.pev-cal-today-btn');
    klick('.pev-cal-prev');
    expect(titel()).toBe('Dezember 2026');
  });
});
