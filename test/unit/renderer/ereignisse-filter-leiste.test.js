// @vitest-environment jsdom
// 4T-003288 (Story 4S-000373): Filter-Leiste, Tastenkürzel und Sortier-Auswahl
// des Ereignis-Blocks nach dem Vorbild (Referenz-Analyse Ereignisse, 7.3 und
// 7.7). Die Suche steht immer sichtbar über der Anzeige, die Filter-Marken
// zeigen jeden aktiven Filter mit Kreuz, der Zähler am Filter-Knopf zählt die
// Suche nicht, die Zähl-Zeile steht in jeder Ansicht, und Strg+F,
// Strg+Umschalt+F und Esc gelten nur bei Fokus im Block.
//
// Geprüft am Bedienweg mit dem Markup der echten Pipeline (Muster
// ereignisse-ansichts-zustand.test.js): Ersetzt ist allein der Neuaufbau der
// Spalte nach dem Zurückschreiben (renderPaneContent). Der Kürzel-Verteiler der
// Anwendung hängt am Fenster; ein Zuhörer am Fenster steht hier für ihn.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { EditorState } from '@codemirror/state';
import { EVENTS_LEGACY_VORGABE } from '../../../src/shared/events/events-legacy.js';
import { emptyFilterSpec } from '../../../src/shared/events/events-fence.js';
import {
  eventFilterActiveCount,
  eventFilterIsActive,
} from '../../../src/shared/events/events-views.js';

global.fetch = async () => ({ ok: true, json: async () => de });

let neuAufbauen = () => {};
vi.mock('../../../src/renderer/modules/views/pane-render.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderPaneContent: () => neuAufbauen(),
}));

const { loadTranslations, applyTranslations } = await import('../../../src/renderer/i18n.js');
const { bindPerspectiveEventsEditor } =
  await import('../../../src/renderer/modules/events/events-editor.js');
const { getActiveRowEdit, cancelRowEdit } =
  await import('../../../src/renderer/modules/events/events-row-edit.js');
const { closeEventsDayDialog } =
  await import('../../../src/renderer/modules/events/events-day-dialog.js');
const { applyPerspectiveEventsIfPresent } =
  await import('../../../src/renderer/modules/events/events-view.js');
const { applyPerspectiveEventsViewStates } =
  await import('../../../src/renderer/modules/events/events-view-state.js');
const { uebernimmEventsLegacy } =
  await import('../../../src/renderer/modules/events/events-legacy-schalter.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');

// Wie das Vorlade-Skript: Der Stand geht auch in die Render-Pipeline. Über
// require, weil markdown.js (CommonJS) dieselbe Instanz lesen muss.
const { configureEventsLegacy } = createRequire(import.meta.url)(
  '../../../src/shared/markdown/events-legacy-stand.js',
);
window.api.configureEventsLegacy = configureEventsLegacy;

const HEUTE = '2026-12-22';
const ZEILEN = [
  'filter: Anna gesucht := text=Anna',
  '| 2026-12-24 | | Bescherung | termin | Geschenke | | | | |',
  '| 1990-12-22 | | Geburtstag Anna | geburtstag | | x | | | |',
  '| 2026-01-05 | 2026-01-15 | Messe | projekt | | | | | |',
  '| 2026-03-01 | | Ohne Kategorie | | | | | | |',
];

let wurzel;
let verteiler;

const schalter = (an) => uebernimmEventsLegacy({ ...EVENTS_LEGACY_VORGABE, ...an });

function aufbauen() {
  const quelle = paneEditors[0].state.doc.toString();
  wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(quelle, 'de')}</div>`;
  // Fester Stichtag statt des Kalendertags des Prüflaufs.
  wurzel.querySelector('.perspective-events').dataset.evToday = HEUTE;
  applyTranslations(wurzel);
  applyPerspectiveEventsIfPresent(wurzel);
  applyPerspectiveEventsViewStates(wurzel);
}

function seite({ zeilen = ZEILEN, ansichtZeile = null, reiter = {} } = {}) {
  const kopf = ansichtZeile ? [ansichtZeile] : [];
  const quelle = ['```perspective-events', ...kopf, ...zeilen, '```', ''].join('\n');
  state.panes[0].tabs = [{ path: 'C:/Bereich/Termine.md', viewMode: 'rendered', ...reiter }];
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

const feld = (sel) => {
  const el = wurzel.querySelector(sel);
  expect(el, sel).not.toBeNull();
  return el;
};
const maus = (el) =>
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
const klick = (sel) => maus(feld(sel));
const ansicht = (name) => klick(`.pev-viewbtn[data-ev-viewbtn="${name}"]`);
const block = () => feld('.perspective-events');
const suchfeld = () => feld('.pev-toolbar .pev-filter-text');
const panel = () => wurzel.querySelector('.pev-filter-bar');
const zaehler = () => wurzel.querySelector('.pev-filter-toggle .pev-filter-badge');
const zaehlZeile = () => feld('.pev-filter-count').textContent;
const marken = () =>
  [...wurzel.querySelectorAll('.pev-filter-chips .pev-filter-chip')].map((el) =>
    el.firstChild.textContent.trim(),
  );
const zeilen = () =>
  [...wurzel.querySelectorAll('.pev-table tbody tr:not(.pev-row-hidden) .pev-text-main')].map(
    (el) => el.textContent,
  );
const suche = (wert) => {
  const el = suchfeld();
  el.value = wert;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  vi.advanceTimersByTime(200);
};
const waehle = (sel, wert) => {
  const el = feld(sel);
  el.value = wert;
  el.dispatchEvent(new Event('change', { bubbles: true }));
};
const kategorie = (wert) => klick(`.pev-filter-cat[data-cat="${wert}"]`);
const taste = (el, key, { ctrl = false, shift = false, alt = false, meta = false } = {}) => {
  const ev = new KeyboardEvent('keydown', {
    key,
    ctrlKey: ctrl,
    shiftKey: shift,
    altKey: alt,
    metaKey: meta,
    bubbles: true,
    cancelable: true,
  });
  el.dispatchEvent(ev);
  return ev;
};

beforeEach(async () => {
  await loadTranslations('de');
  paneEditors.length = 0;
  schalter({});
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('requestAnimationFrame', (cb) => {
    cb(0);
    return 0;
  });
  Element.prototype.scrollIntoView = function () {};
  verteiler = vi.fn();
  window.addEventListener('keydown', verteiler);
});

afterEach(() => {
  window.removeEventListener('keydown', verteiler);
  if (getActiveRowEdit()) cancelRowEdit();
  closeEventsDayDialog();
  if (wurzel) wurzel.remove();
  wurzel = null;
  neuAufbauen = () => {};
  schalter({});
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete Element.prototype.scrollIntoView;
});

describe('Zähler der Filter und Abfrage «Filter wirkt» (4T-003288)', () => {
  const spec = (over) => ({ ...emptyFilterSpec(), ...over });

  it('zählt Kategorie, Zeitraum und die drei Zusatzfilter je einmal, die Suche nicht', () => {
    const alle = spec({
      categories: ['projekt', 'termin', 'none'],
      from: '2026-01-01',
      notes: true,
      recurring: true,
      timespan: true,
      text: 'review',
    });
    expect(eventFilterActiveCount(alle)).toBe(5);
    expect(eventFilterActiveCount(spec({ to: '2026-12-31' }))).toBe(1);
    expect(eventFilterActiveCount(spec({ text: 'review' }))).toBe(0);
    expect(eventFilterActiveCount(null)).toBe(0);
  });

  it('nennt einen Filter wirksam, sobald gezählt wird oder ein Suchtext steht', () => {
    expect(eventFilterIsActive(emptyFilterSpec())).toBe(false);
    expect(eventFilterIsActive(null)).toBe(false);
    expect(eventFilterIsActive(spec({ text: '   ' }))).toBe(false);
    expect(eventFilterIsActive(spec({ text: 'review' }))).toBe(true);
    expect(eventFilterIsActive(spec({ notes: true }))).toBe(true);
  });
});

describe('Suche und Aufbau der Leiste (4T-003288, AK1)', () => {
  it('ordnet Ansichts-Leiste, Suche, Marken, Anzeige und Zähl-Zeile von oben', () => {
    seite();
    const kinder = [...block().children].map((el) => el.className.split(' ')[0]);
    expect(kinder).toEqual([
      'pev-switcher',
      'pev-toolbar',
      'pev-filter-chips',
      'pev-display',
      'pev-filter-count',
    ]);
    klick('.pev-filter-toggle');
    expect([...block().children].map((el) => el.className.split(' ')[0])).toEqual([
      'pev-switcher',
      'pev-toolbar',
      'pev-filter-chips',
      'pev-filter-bar',
      'pev-display',
      'pev-filter-count',
    ]);
    // Suche und Marken gehören nicht mehr ins Panel.
    expect(panel().querySelector('.pev-filter-text, .pev-filter-chip')).toBeNull();
    expect(panel().querySelector('.pev-filter-title').textContent).toBe('Erweiterte Filter');
  });

  it('durchsucht Text, Notizen, Zeitpunkt, Ende und Kategorie-Namen und hebt Treffer hervor', () => {
    seite({ zeilen: [...ZEILEN, '| 2025-06-01 | | Firmenfeier | jubilaeum | | | | | |'] });
    const treffer = (wert) => {
      suche(wert);
      return zeilen();
    };
    expect(treffer('geschenke')).toEqual(['Bescherung']);
    expect(treffer('1990-12')).toEqual(['Geburtstag Anna']);
    expect(treffer('2026-01-15')).toEqual(['Messe']);
    expect(treffer('jubiläum')).toEqual(['Firmenfeier']);
    expect(treffer('mess')).toEqual(['Messe']);
    expect(feld('.pev-table tbody tr:not(.pev-row-hidden) .pev-text-main mark').textContent).toBe(
      'Mess',
    );
  });

  it('sucht ohne geöffnetes Panel, zählt die Suche nicht und setzt keine Marke', () => {
    seite();
    expect(zaehlZeile()).toBe('4 Einträge');
    suche('anna');
    expect(panel()).toBeNull();
    expect(zeilen()).toEqual(['Geburtstag Anna']);
    expect(zaehlZeile()).toBe('1 von 4 Einträgen');
    expect(zaehler()).toBeNull();
    expect(feld('.pev-filter-toggle').classList.contains('has-filters')).toBe(false);
    expect(marken()).toEqual([]);
    expect(wurzel.querySelector('.pev-filter-chips-label')).toBeNull();
  });
});

describe('Filter-Marken und Zähler (4T-003288, AK2)', () => {
  it('zeigt je Kategorie eine Marke, «Ohne» eingeschlossen, und das Kreuz entfernt genau diese', () => {
    seite();
    klick('.pev-filter-toggle');
    kategorie('termin');
    kategorie('none');
    expect(marken()).toEqual(['Termin', 'Ohne']);
    expect(feld('.pev-filter-chips-label').textContent).toBe('Filter:');
    expect(zaehler().textContent).toBe('1');
    expect(zeilen()).toEqual(['Bescherung', 'Ohne Kategorie']);
    const ohne = [...wurzel.querySelectorAll('.pev-filter-chip')][1];
    maus(ohne.querySelector('.pev-filter-chip-remove'));
    expect(marken()).toEqual(['Termin']);
    expect(zeilen()).toEqual(['Bescherung']);
  });

  it('beschriftet den Zeitraum in drei Formen, und sein Kreuz leert beide Grenzen', () => {
    seite();
    klick('.pev-filter-toggle');
    waehle('.pev-filter-from', '2026-01-01');
    expect(marken()).toEqual(['📅 Von 2026-01-01']);
    waehle('.pev-filter-to', '2026-06-30');
    expect(marken()).toEqual(['📅 2026-01-01 – 2026-06-30']);
    waehle('.pev-filter-from', '');
    expect(marken()).toEqual(['📅 Bis 2026-06-30']);
    maus(feld('.pev-filter-chip .pev-filter-chip-remove'));
    expect(marken()).toEqual([]);
    expect(feld('.pev-filter-from').value).toBe('');
    expect(feld('.pev-filter-to').value).toBe('');
    expect(zaehlZeile()).toBe('4 Einträge');
  });

  it('zeigt je Zusatzfilter eine Marke und hebt den Knopf auch bei zugeklapptem Panel hervor', () => {
    seite();
    klick('.pev-filter-toggle');
    for (const box of wurzel.querySelectorAll('.pev-filter-flag input')) {
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
    kategorie('projekt');
    waehle('.pev-filter-from', '2020-01-01');
    expect(marken()).toEqual([
      'Projekt',
      '📅 Von 2020-01-01',
      '📝 Nur mit Notizen',
      '🔄 Nur wiederkehrende',
      '📊 Nur mit Zeitspanne',
    ]);
    expect(zaehler().textContent).toBe('5');
    klick('.pev-filter-toggle');
    expect(panel()).toBeNull();
    const knopf = feld('.pev-filter-toggle');
    expect(knopf.classList.contains('active')).toBe(false);
    expect(knopf.classList.contains('has-filters')).toBe(true);
    expect(marken()).toHaveLength(5);
  });

  it('«Alle zurücksetzen» leert Filter und Suchfeld', () => {
    seite();
    suche('anna');
    klick('.pev-filter-toggle');
    kategorie('geburtstag');
    klick('.pev-filter-reset');
    expect(suchfeld().value).toBe('');
    expect(marken()).toEqual([]);
    expect(zaehler()).toBeNull();
    expect(zaehlZeile()).toBe('4 Einträge');
    expect(wurzel.querySelector('.pev-filter-cat.active')).toBeNull();
  });

  it('übernimmt mit einem gespeicherten Filter auch seinen Suchtext ins Suchfeld', () => {
    seite();
    klick('.pev-filter-toggle');
    waehle('.pev-filter-saved', 'Anna gesucht');
    expect(suchfeld().value).toBe('Anna');
    expect(zeilen()).toEqual(['Geburtstag Anna']);
    expect(zaehler()).toBeNull();
    expect(zaehlZeile()).toBe('1 von 4 Einträgen');
  });
});

describe('Filter-Leiste im Handbuch-Reiter (4T-003288)', () => {
  it('bietet Suche, Filter und Kürzel, aber kein Speichern und Löschen benannter Filter', () => {
    // Gegenprobe: Im bearbeitbaren Reiter stehen beide Knöpfe.
    seite();
    klick('.pev-filter-toggle');
    feld('.pev-filter-save');
    feld('.pev-filter-delete');
    wurzel.remove();

    seite({ reiter: { path: null, manualPage: 'events' } });
    expect(block().classList.contains('pev-editable')).toBe(false);
    feld('.pev-filter-toggle');
    suche('anna');
    expect(zeilen()).toEqual(['Geburtstag Anna']);
    block().focus();
    taste(block(), 'f', { ctrl: true });
    expect(document.activeElement).toBe(suchfeld());
    taste(suchfeld(), 'Escape');
    expect(suchfeld().value).toBe('');
    expect(zaehlZeile()).toBe('4 Einträge');
    taste(block(), 'F', { ctrl: true, shift: true });
    expect(panel()).not.toBeNull();
    expect(verteiler).not.toHaveBeenCalled();
    kategorie('termin');
    expect(zeilen()).toEqual(['Bescherung']);
    feld('.pev-filter-saved');
    expect(panel().querySelector('.pev-filter-save, .pev-filter-delete')).toBeNull();
  });
});

describe('Sortier-Auswahl (4T-003288, AK4)', () => {
  it('beginnt mit Zeitpunkt absteigend und teilt den Zustand mit dem Spaltenkopf', () => {
    seite();
    expect(feld('.pev-sort-select').value).toBe('date');
    expect(feld('.pev-sort-dir').textContent).toBe('▼');
    expect(zeilen()).toEqual(['Bescherung', 'Ohne Kategorie', 'Messe', 'Geburtstag Anna']);
    waehle('.pev-sort-select', 'text');
    expect(zeilen()).toEqual(['Ohne Kategorie', 'Messe', 'Geburtstag Anna', 'Bescherung']);
    klick('.pev-sort-dir');
    expect(feld('.pev-sort-dir').textContent).toBe('▲');
    expect(feld('.pev-sort-dir').title).toBe('Sortierung: aufsteigend');
    expect(zeilen()).toEqual(['Bescherung', 'Geburtstag Anna', 'Messe', 'Ohne Kategorie']);
    klick('th[data-ev-sort="date"]');
    expect(feld('.pev-sort-select').value).toBe('date');
    expect(feld('.pev-sort-dir').textContent).toBe('▲');
    expect(zeilen()).toEqual(['Geburtstag Anna', 'Messe', 'Ohne Kategorie', 'Bescherung']);
  });

  it('bietet die vier Felder an und sperrt die Auswahl außerhalb der Tabelle', () => {
    seite();
    expect(
      [...wurzel.querySelectorAll('.pev-sort-select option')].map((o) => o.textContent),
    ).toEqual(['Zeitpunkt', 'Endzeitpunkt', 'Ereignis', 'Kategorie']);
    ansicht('month');
    expect(feld('.pev-sort-select').disabled).toBe(true);
    expect(feld('.pev-sort-dir').disabled).toBe(true);
    ansicht('table');
    expect(feld('.pev-sort-select').disabled).toBe(false);
  });
});

describe('Zähl-Zeile in jeder Ansicht (4T-003288, AK5)', () => {
  it('zählt in Tabelle und Kalender die Einträge nach Filter und Suche', () => {
    seite();
    suche('anna');
    expect(zaehlZeile()).toBe('1 von 4 Einträgen');
    ansicht('month');
    expect(zaehlZeile()).toBe('1 von 4 Einträgen');
    ansicht('timeline');
    expect(zaehlZeile()).toBe('1 von 4 Einträgen');
  });

  it('nennt in der Übersicht die Gesamtzahl, mit Schalter 5 die gefilterte', () => {
    seite({ ansichtZeile: 'view: dashboard' });
    suche('anna');
    expect(zaehlZeile()).toBe('4 Einträge');
    wurzel.remove();
    schalter({ dashboard: true });
    seite({ ansichtZeile: 'view: dashboard' });
    suche('anna');
    expect(zaehlZeile()).toBe('1 von 4 Einträgen');
  });

  it('schreibt «1 Eintrag» bei genau einem Eintrag', () => {
    seite({ zeilen: [ZEILEN[1]] });
    expect(zaehlZeile()).toBe('1 Eintrag');
  });
});

describe('Kürzel bei Fokus im Block (4T-003288, AK3)', () => {
  it('macht den Block fokussierbar, ohne das gerenderte Markup zu ändern', () => {
    seite();
    expect(block().getAttribute('tabindex')).toBe('-1');
    // Den Fokus-Anker setzt erst die Nachbearbeitung; der Block-Tag der
    // Pipeline bleibt ohne tabindex (Snapshots unverändert).
    const html = renderMarkdown(
      '```perspective-events\n| 2026-12-24 | | X | | | | | | |\n```\n',
      'de',
    );
    const tag = html.match(/<div[^>]*class="perspective-events[^"]*"[^>]*>/);
    expect(tag).not.toBeNull();
    expect(tag[0]).not.toContain('tabindex');
  });

  it('Strg+F fokussiert und markiert das Suchfeld des Blocks und erreicht den Verteiler nicht', () => {
    seite();
    suche('anna');
    block().focus();
    const ev = taste(block(), 'f', { ctrl: true });
    expect(ev.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(suchfeld());
    expect(suchfeld().selectionStart).toBe(0);
    expect(suchfeld().selectionEnd).toBe(4);
    expect(verteiler).not.toHaveBeenCalled();
  });

  it('Strg+Umschalt+F öffnet das Panel, setzt den Fokus auf «Von» und schließt nie', () => {
    seite();
    block().focus();
    taste(block(), 'F', { ctrl: true, shift: true });
    expect(panel()).not.toBeNull();
    expect(document.activeElement).toBe(feld('.pev-filter-from'));
    taste(document.activeElement, 'F', { ctrl: true, shift: true });
    expect(panel()).not.toBeNull();
    expect(verteiler).not.toHaveBeenCalled();
  });

  it('Esc im Suchfeld setzt alles zurück, schließt das Panel und lässt den Fokus im Block', () => {
    seite();
    klick('.pev-filter-toggle');
    kategorie('termin');
    suchfeld().focus();
    suche('besch');
    const ev = taste(suchfeld(), 'Escape');
    expect(ev.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    expect(suchfeld().value).toBe('');
    expect(marken()).toEqual([]);
    expect(zaehlZeile()).toBe('4 Einträge');
    expect(document.activeElement).toBe(block());
    expect(verteiler).not.toHaveBeenCalled();
  });

  it('Esc bei offenem Panel setzt zurück, ohne offenes Panel und außerhalb des Suchfelds nicht', () => {
    seite();
    klick('.pev-filter-toggle');
    kategorie('termin');
    block().focus();
    taste(block(), 'Escape');
    expect(panel()).toBeNull();
    expect(marken()).toEqual([]);
    // Panel zu, Fokus nicht im Suchfeld: Esc bleibt ohne Wirkung und läuft weiter.
    klick('.pev-filter-toggle');
    kategorie('termin');
    klick('.pev-filter-toggle');
    block().focus();
    const ev = taste(block(), 'Escape');
    expect(ev.defaultPrevented).toBe(false);
    expect(marken()).toEqual(['Termin']);
    expect(verteiler).toHaveBeenCalledTimes(1);
  });

  it('Esc während einer Zeilen-Bearbeitung bricht nur die Bearbeitung ab', () => {
    seite();
    klick('.pev-filter-toggle');
    suche('messe');
    maus(feld('.pev-table tbody tr .pev-edit-btn'));
    expect(getActiveRowEdit()).not.toBeNull();
    taste(feld('tr.pev-editing .pev-edit-text'), 'Escape');
    expect(getActiveRowEdit()).toBeNull();
    expect(panel()).not.toBeNull();
    expect(suchfeld().value).toBe('messe');
    expect(zeilen()).toEqual(['Messe']);
  });

  it('Esc setzt zurück, wenn die gemerkte Bearbeitung durch einen Neuaufbau abgehängt ist', () => {
    seite();
    klick('.pev-filter-toggle');
    suche('messe');
    maus(feld('.pev-table tbody tr .pev-edit-btn'));
    neuAufbauen();
    // Die abgehängte Bearbeitung räumt der Zugriff selbst ab (Zweitblick Runde 1).
    expect(getActiveRowEdit()).toBeNull();
    suchfeld().focus();
    taste(suchfeld(), 'Escape');
    expect(panel()).toBeNull();
    expect(suchfeld().value).toBe('');
  });

  it('Esc setzt zurück, wenn die Bearbeitung in einem anderen Block steht', () => {
    seite({ zeilen: [...ZEILEN, '```', '', '```perspective-events', ...ZEILEN] });
    const [erster, zweiter] = wurzel.querySelectorAll('.perspective-events');
    maus(zweiter.querySelector('.pev-table tbody tr .pev-edit-btn'));
    expect(zweiter.contains(getActiveRowEdit().tr)).toBe(true);
    const such = erster.querySelector('.pev-toolbar .pev-filter-text');
    such.value = 'messe';
    such.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(200);
    such.focus();
    taste(such, 'Escape');
    expect(erster.querySelector('.pev-toolbar .pev-filter-text').value).toBe('');
    expect(getActiveRowEdit()).not.toBeNull();
  });

  it('Esc mit Zusatztaste setzt nicht zurück', () => {
    seite();
    klick('.pev-filter-toggle');
    suche('messe');
    suchfeld().focus();
    taste(suchfeld(), 'Escape', { ctrl: true });
    taste(suchfeld(), 'Escape', { shift: true });
    taste(suchfeld(), 'Escape', { alt: true });
    taste(suchfeld(), 'Escape', { meta: true });
    expect(panel()).not.toBeNull();
    expect(suchfeld().value).toBe('messe');
  });

  it('Esc im Tagesfenster schließt nur das Fenster', () => {
    seite({ ansichtZeile: 'view: month' });
    klick('.pev-filter-toggle');
    kategorie('termin');
    klick('.pev-cal-day[data-ev-day="2026-12-24"]');
    const fenster = document.querySelector('.pev-day-dialog');
    expect(fenster).not.toBeNull();
    taste(document.activeElement, 'Escape');
    expect(document.querySelector('.pev-day-dialog')).toBeNull();
    expect(panel()).not.toBeNull();
    expect(marken()).toEqual(['Termin']);
  });

  it('lässt dieselben Tasten außerhalb des Blocks unberührt zum Verteiler', () => {
    seite();
    klick('.pev-filter-toggle');
    kategorie('termin');
    const text = document.createElement('p');
    text.tabIndex = -1;
    wurzel.appendChild(text);
    text.focus();
    for (const [key, mod] of [
      ['f', { ctrl: true }],
      ['F', { ctrl: true, shift: true }],
      ['Escape', {}],
    ]) {
      expect(taste(text, key, mod).defaultPrevented).toBe(false);
    }
    expect(verteiler).toHaveBeenCalledTimes(3);
    expect(panel()).not.toBeNull();
    expect(marken()).toEqual(['Termin']);
    expect(document.activeElement).toBe(text);
  });
});
