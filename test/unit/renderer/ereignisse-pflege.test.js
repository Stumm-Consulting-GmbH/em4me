// @vitest-environment jsdom
// 4T-003289 (Story 4S-000372, AK6 bis AK11): Pflege der Ereignis-Tabelle nach
// dem Vorbild und die Färbung der Differenz-Zeilen, dazu die Schalter 7 und 8
// («Bisheriges Verhalten»).
//
// Geprüft am Bedienweg mit dem Markup der echten Pipeline (Muster
// ereignisse-ansichts-zustand.test.js): Ersetzt ist allein der Neuaufbau der
// Spalte nach dem Zurückschreiben (renderPaneContent). Jede Übernahme zählt
// ihre Transaktionen; genau eine heißt ein Rückgängig-Schritt.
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
const { cancelRowEdit } = await import('../../../src/renderer/modules/events/events-row-edit.js');
const { applyPerspectiveEventsIfPresent } =
  await import('../../../src/renderer/modules/events/events-view.js');
const { applyPerspectiveEventsViewStates } =
  await import('../../../src/renderer/modules/events/events-view-state.js');
const { uebernimmEventsLegacy } =
  await import('../../../src/renderer/modules/events/events-legacy-schalter.js');
const { erfasseHtmlExport } = await import('../../../src/renderer/modules/views/html-export.js');
const { state, statusbarHint } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');

// Wie das Vorlade-Skript: Der Stand geht auch in die Render-Pipeline. Über
// require, weil markdown.js (CommonJS) dieselbe Instanz lesen muss.
const { configureEventsLegacy } = createRequire(import.meta.url)(
  '../../../src/shared/markdown/events-legacy-stand.js',
);
window.api.configureEventsLegacy = configureEventsLegacy;

const HEUTE = '2026-12-19';
const MELDUNG = 'Der Endzeitpunkt muss nach dem Zeitpunkt liegen.';
const ZEILEN = [
  '| 2026-01-05 | 2026-01-15 | Messe | termin | | | a1 | b2 | |',
  '| 2026-02-01 | | Ohne alles | | | | b2 | | a1 |',
  '| 1990-03-10 | | Geburtstag Anna | geburtstag | | x | | | |',
];

let wurzel;
let schritte;

const schalter = (an) => uebernimmEventsLegacy({ ...EVENTS_LEGACY_VORGABE, ...an });
const quelltext = () => paneEditors[0].state.doc.toString();
const eintraege = () =>
  quelltext()
    .split('\n')
    .filter((zeile) => zeile.startsWith('|'))
    .map((zeile) =>
      zeile
        .split('|')
        .slice(1, -1)
        .map((wert) => wert.trim()),
    );

function aufbauen() {
  wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(quelltext(), 'de')}</div>`;
  // Fester Stichtag statt des Kalendertags des Prüflaufs.
  wurzel.querySelector('.perspective-events').dataset.evToday = HEUTE;
  applyTranslations(wurzel);
  applyPerspectiveEventsIfPresent(wurzel);
  applyPerspectiveEventsViewStates(wurzel);
}

function seite(zeilen = ZEILEN, { handbuch = false } = {}) {
  const quelle = ['```perspective-events', ...zeilen, '```', ''].join('\n');
  state.panes[0].tabs = [
    { path: 'C:/Bereich/Termine.md', viewMode: 'rendered', manualPage: handbuch },
  ];
  state.panes[0].activeIndex = 0;
  schritte = 0;
  paneEditors[0] = {
    state: EditorState.create({ doc: quelle }),
    dispatch(spec) {
      schritte += 1;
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
const maus = (el, typ) =>
  el.dispatchEvent(new MouseEvent(typ, { bubbles: true, cancelable: true, button: 0 }));
const klick = (sel) => maus(feld(sel), 'click');
const setze = (sel, wert, ereignis = 'input') => {
  const el = feld(sel);
  el.value = wert;
  el.dispatchEvent(new Event(ereignis, { bubbles: true }));
};
const zeile = (text) =>
  [...wurzel.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes(text));
const bearbeite = (text) => maus(zeile(text).querySelector('.pev-edit-btn'), 'click');

const BEGINN = 'input.pev-form-date';
const ENDE = 'input.pev-form-end';
const JAEHRLICH = '.pev-form-recurring-box';

beforeEach(async () => {
  await loadTranslations('de');
  paneEditors.length = 0;
  statusbarHint.textContent = '';
  schalter({});
});

afterEach(() => {
  cancelRowEdit();
  wurzel.remove();
  wurzel = null;
  neuAufbauen = () => {};
  schalter({});
});

describe('Ende vor dem Beginn (4T-003289, AK1)', () => {
  it('übernimmt den eingegebenen Zeitpunkt statt des heutigen Tages', () => {
    seite();
    setze('.pev-form-text', 'Neu');
    setze(BEGINN, '2026-05-10');
    klick('.pev-add-btn');
    expect(eintraege()[3][0]).toBe('2026-05-10');
  });

  it('weist das Anlegen ab, nennt den Grund und setzt den Fokus auf das Ende', () => {
    seite();
    setze('.pev-form-text', 'Neu');
    setze(BEGINN, '2026-05-10');
    setze(ENDE, '2026-05-09');
    klick('.pev-add-btn');
    expect(schritte).toBe(0);
    expect(statusbarHint.textContent).toBe(MELDUNG);
    expect(document.activeElement).toBe(feld(ENDE));
    expect(feld('.pev-form-text').value).toBe('Neu');
    // Gleicher Tag ist erlaubt.
    setze(ENDE, '2026-05-10');
    klick('.pev-add-btn');
    expect(schritte).toBe(1);
    expect(eintraege()[3].slice(0, 3)).toEqual(['2026-05-10', '2026-05-10', 'Neu']);
  });

  it('rechnet einen leeren Zeitpunkt als heute', () => {
    seite();
    setze('.pev-form-text', 'Neu');
    setze(ENDE, '1900-01-01');
    klick('.pev-add-btn');
    expect(schritte).toBe(0);
    expect(statusbarHint.textContent).toBe(MELDUNG);
  });

  it('hält die Bearbeitungs-Zeile offen', () => {
    seite();
    bearbeite('Messe');
    setze('.pev-edit-end', '2026-01-04');
    klick('.pev-save-btn');
    expect(schritte).toBe(0);
    expect(statusbarHint.textContent).toBe(MELDUNG);
    expect(document.activeElement).toBe(feld('tr.pev-editing .pev-edit-end'));
    setze('.pev-edit-end', '2026-01-05');
    klick('.pev-save-btn');
    expect(schritte).toBe(1);
    expect(eintraege()[0][1]).toBe('2026-01-05');
  });

  it('lässt mit Schalter 7 beides zu und zeigt den weichen Hinweis', () => {
    schalter({ softEndCheck: true });
    seite();
    setze('.pev-form-text', 'Neu');
    setze(BEGINN, '2026-05-10');
    setze(ENDE, '2026-05-09');
    klick('.pev-add-btn');
    expect(eintraege()[3].slice(0, 2)).toEqual(['2026-05-10', '2026-05-09']);
    expect(zeile('Neu').querySelector('[data-ev-hint="endBeforeDate"]')).not.toBeNull();
    bearbeite('Messe');
    setze('.pev-edit-end', '2026-01-04');
    klick('.pev-save-btn');
    expect(eintraege()[0][1]).toBe('2026-01-04');
  });

  it('behält im Quelltext den weichen Hinweis', () => {
    seite(['| 2026-03-01 | 2026-02-01 | Verdreht | termin | | | | | |']);
    expect(zeile('Verdreht').querySelector('[data-ev-hint="endBeforeDate"]')).not.toBeNull();
  });
});

describe('Doppelklick auf eine Zeile (4T-003289, AK2)', () => {
  it('öffnet die Bearbeitung, solange keine andere Zeile bearbeitet wird', () => {
    seite();
    maus(zeile('Messe').querySelector('.pev-text-main'), 'dblclick');
    expect(feld('tr.pev-editing .pev-edit-text').value).toBe('Messe');
    feld('tr.pev-editing .pev-edit-text').value = 'Begonnen';
    maus(zeile('Geburtstag Anna').querySelector('.pev-text-main'), 'dblclick');
    expect(wurzel.querySelectorAll('tr.pev-editing')).toHaveLength(1);
    expect(feld('tr.pev-editing .pev-edit-text').value).toBe('Begonnen');
    expect(schritte).toBe(0);
    // Auch ein Doppelklick in die offene Zeile lässt sie, wie sie ist.
    maus(feld('tr.pev-editing .pev-edit-text'), 'dblclick');
    expect(feld('tr.pev-editing .pev-edit-text').value).toBe('Begonnen');
  });

  it('wirkt nicht auf Knöpfen und nicht auf einer Handbuch-Seite', () => {
    seite();
    maus(zeile('Messe').querySelector('.pev-link-num'), 'dblclick');
    expect(wurzel.querySelector('tr.pev-editing')).toBeNull();
    wurzel.remove();
    seite(ZEILEN, { handbuch: true });
    maus(zeile('Messe').querySelector('.pev-text-main'), 'dblclick');
    expect(wurzel.querySelector('tr.pev-editing')).toBeNull();
  });

  it('nennt den Doppelklick unter der Tabelle, nur wo es eine Zeile gibt', () => {
    seite();
    expect(feld('.pev-table + .pev-tip').textContent).toBe(
      'Tipp: Doppelklick auf eine Zeile zum Bearbeiten.',
    );
    wurzel.remove();
    seite([]);
    expect(wurzel.querySelector('.pev-tip')).toBeNull();
  });
});

describe('Anlege-Formular (4T-003289, AK3)', () => {
  it('leert mit «Zurücksetzen» die Felder und lässt «jährlich» unverändert', () => {
    seite();
    setze(BEGINN, '2026-05-10');
    setze('.pev-form-category', 'geburtstag', 'change');
    setze('.pev-form-text', 'Neu');
    setze('.pev-form-notes', 'Notiz');
    expect(feld(JAEHRLICH).checked).toBe(true);
    klick('.pev-reset-btn');
    for (const sel of [BEGINN, ENDE, '.pev-form-category', '.pev-form-text', '.pev-form-notes']) {
      expect(feld(sel).value, sel).toBe('');
    }
    expect(feld(JAEHRLICH).checked).toBe(true);
    expect(document.activeElement).toBe(feld(BEGINN));
    expect(schritte).toBe(0);
  });

  it('nimmt mehrzeilige Notizen auf und zeigt sie mit Zeilenumbrüchen', () => {
    seite();
    expect(feld('.pev-form-notes').tagName).toBe('TEXTAREA');
    setze('.pev-form-text', 'Neu');
    setze('.pev-form-notes', 'Zeile 1\nZeile 2');
    klick('.pev-add-btn');
    expect(schritte).toBe(1);
    expect(eintraege()[3][4]).toBe('Zeile 1\\nZeile 2');
    expect(zeile('Neu').querySelector('.pev-notes').innerHTML).toBe('Zeile 1<br>Zeile 2');
  });

  it('hakt «jährlich» nur bei den drei Kategorien an und nie wieder ab', () => {
    seite();
    setze('.pev-form-category', 'termin', 'change');
    expect(feld(JAEHRLICH).checked).toBe(false);
    for (const kategorie of ['geburtstag', 'todestag', 'jahrestag']) {
      feld(JAEHRLICH).checked = false;
      setze('.pev-form-category', kategorie, 'change');
      expect(feld(JAEHRLICH).checked, kategorie).toBe(true);
    }
    setze('.pev-form-category', 'termin', 'change');
    expect(feld(JAEHRLICH).checked).toBe(true);
  });

  it('sperrt «jährlich» durch ein Ende und gibt es beim Leeren nur frei', () => {
    seite();
    setze('.pev-form-category', 'geburtstag', 'change');
    setze(ENDE, '2026-06-01');
    expect(feld(JAEHRLICH).checked).toBe(false);
    expect(feld(JAEHRLICH).disabled).toBe(true);
    setze('.pev-form-category', 'jahrestag', 'change');
    expect(feld(JAEHRLICH).checked).toBe(false);
    setze(ENDE, '');
    expect(feld(JAEHRLICH).disabled).toBe(false);
    expect(feld(JAEHRLICH).checked).toBe(false);
  });

  it('kennt in der Bearbeitungs-Zeile nur die Sperre, nicht die Automatik', () => {
    seite(['| 1990-03-10 | | Einmalig | geburtstag | | | | | |']);
    bearbeite('Einmalig');
    const kasten = feld('.pev-edit-recurring input');
    expect(kasten.checked).toBe(false);
    setze('.pev-edit-category', 'jahrestag', 'change');
    expect(kasten.checked).toBe(false);
    kasten.checked = true;
    setze('.pev-edit-end', '1990-03-11');
    expect([kasten.checked, kasten.disabled]).toEqual([false, true]);
  });
});

describe('Duplikat, Ende und Text (4T-003289, AK4 und AK6)', () => {
  it('hängt das Duplikat ohne Verknüpfungen an und öffnet keine Bearbeitung', () => {
    seite();
    maus(zeile('Messe').querySelector('.pev-dup-btn'), 'click');
    expect(schritte).toBe(1);
    const texte = eintraege().map((e) => e[2]);
    expect(texte).toEqual(['Messe', 'Ohne alles', 'Geburtstag Anna', 'Messe']);
    const felder = ['2026-01-05', '2026-01-15', 'Messe', 'termin', '', '', '', '', ''];
    expect(eintraege()[3]).toEqual(felder);
    expect(wurzel.querySelector('tr.pev-editing')).toBeNull();
  });

  it('lässt ein gesetztes Ende löschen und verlangt den Text', () => {
    seite();
    bearbeite('Messe');
    setze('.pev-edit-end', '');
    setze('.pev-edit-text', '  ');
    klick('.pev-save-btn');
    expect(schritte).toBe(0);
    setze('.pev-edit-text', 'Messe');
    klick('.pev-save-btn');
    expect(schritte).toBe(1);
    expect(eintraege()[0][1]).toBe('');
  });
});

describe('Färbung und Kennzeichnung «Keine» (4T-003289, AK5 und AK7)', () => {
  const BLOCK = [
    '| 2026-01-05 | 2026-01-15 | Messe | termin | | | | | |',
    '| 2020-01-01 | 2022-09-27 | Tausend Tage | projekt | | | | | |',
    '| 2024-03-24 | | Seit tausend Tagen | | | | | | |',
    '| 2026-12-18 | | Gestern | | | | | | |',
  ];
  const arten = (text) =>
    [...zeile(text).querySelectorAll('.pev-diff-line')].map((z) =>
      z.className.replace('pev-diff-line', '').trim(),
    );

  it('färbt Spannen und hebt die Meilenstein-Zeile hervor', () => {
    seite(BLOCK);
    expect(new Set(arten('Messe'))).toEqual(new Set(['pev-diff-span']));
    expect(arten('Tausend Tage')[0]).toBe('pev-diff-milestone');
    expect(arten('Tausend Tage')[1]).toBe('pev-diff-span');
    expect(arten('Seit tausend Tagen')[0]).toBe('pev-diff-milestone');
    expect(arten('Seit tausend Tagen')[1]).toBe('');
    expect(arten('Gestern')).toEqual(['']);
  });

  it('kennzeichnet eine leere Kategorie mit «Keine»', () => {
    seite(BLOCK);
    const badge = zeile('Gestern').querySelector('.pev-category .pev-badge');
    expect(badge).not.toBeNull();
    expect(badge.textContent).toBe('Keine');
    expect(badge.hasAttribute('data-ev-cat')).toBe(false);
    expect(wurzel.querySelector('[data-ev-colors]')).toBeNull();
  });

  it('bringt mit Schalter 8 die bisherige Darstellung zurück', () => {
    schalter({ colors: true });
    seite(BLOCK);
    expect(feld('.perspective-events').dataset.evColors).toBe('legacy');
    expect(zeile('Gestern').querySelector('.pev-category .pev-badge')).toBeNull();
    expect(new Set(arten('Messe'))).toEqual(new Set(['']));
    expect(arten('Seit tausend Tagen')[0]).toBe('');
  });

  it('steht so im eigenständigen HTML-Export, ohne die Bedien-Elemente', async () => {
    const exportiere = async () => {
      const { html } = await erfasseHtmlExport({
        quelle: wurzel.querySelector('.markdown-body'),
        alsElement: false,
        titel: 'Termine',
      });
      return html;
    };
    seite(BLOCK);
    const neu = await exportiere();
    expect(neu).toContain('>Keine</span>');
    expect(neu).toContain('pev-diff-line pev-diff-span');
    expect(neu).not.toContain('Doppelklick');
    wurzel.remove();
    schalter({ colors: true });
    seite(BLOCK);
    const bisher = await exportiere();
    expect(bisher).toContain('data-ev-colors="legacy"');
    expect(bisher).not.toContain('>Keine</span>');
  });
});
