// @vitest-environment jsdom
// 4T-003290 (Story 4S-000377, AK1 bis AK5): Verknüpfungen der Ereignisse nach
// dem Vorbild. Unter dem Zeitpunkt getrennte Zahlen mit Hinweistext, ein Klick
// auf eine Zahl öffnet die Liste mit dem Sprung, in der Bearbeitungszeile vier
// Knöpfe mit den Dialogen «festlegen» und «pflegen», dasselbe in der
// Aggregation, und mit Schalter 9 («Bisheriges Verhalten») Ketten-Zeichen und
// Auswahlfenster wie bisher.
//
// Geprüft am Bedienweg mit dem Markup der echten Pipeline (Muster
// ereignisse-pflege.test.js): Ersetzt sind allein der Neuaufbau der Spalte
// nach dem Zurückschreiben (renderPaneContent) und das Öffnen einer Datei
// (openInPane). Jede Änderung zählt ihre Transaktionen; genau eine heißt ein
// Rückgängig-Schritt.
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
const geoeffnet = [];
vi.mock('../../../src/renderer/modules/tabs/tabs.js', async (importOriginal) => ({
  ...(await importOriginal()),
  openInPane: async (...args) => {
    geoeffnet.push(args[1]);
    return args[0];
  },
}));

const { loadTranslations, applyTranslations } = await import('../../../src/renderer/i18n.js');
const { bindPerspectiveEventsEditor } =
  await import('../../../src/renderer/modules/events/events-editor.js');
const { cancelRowEdit } = await import('../../../src/renderer/modules/events/events-row-edit.js');
const { closeLinkDialog, closeLinkList } =
  await import('../../../src/renderer/modules/events/events-link-dialogs.js');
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
// jsdom kennt das Rollen in den Blick nicht; der Sprung ruft es.
Element.prototype.scrollIntoView = () => {};

const ZEILEN = [
  '| 2026-01-05 | 2026-01-15 | Messe | termin | | | a1 | b2 | |',
  '| 2026-02-01 | | Ohne alles | | | | b2 | | a1, weg |',
  '| 1990-03-10 | | Geburtstag Anna | geburtstag | | x | | | |',
  '| 2026-03-01 | | Abschluss <b>fett</b> | | | | | | |',
];
const VERWAIST = '⚠ Verweis nicht gefunden: weg';

let wurzel;
let schritte;

const schalter = (an) => uebernimmEventsLegacy({ ...EVENTS_LEGACY_VORGABE, ...an });
const quelltext = () => paneEditors[0].state.doc.toString();
// Kennung, Vorgänger und Nachfolger der Zeile des Dokuments mit diesem Text,
// in der Schreibform des Blocks (Listen mit Komma ohne Leerzeichen).
const bezuege = (text) =>
  quelltext()
    .split('\n')
    .filter((z) => z.startsWith('|'))
    .map((z) => z.split('|').map((wert) => wert.trim()))
    .find((zellen) => zellen[3] === text)
    .slice(7, 10);

function aufbauen() {
  wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(quelltext(), 'de')}</div>`;
  applyTranslations(wurzel);
  applyPerspectiveEventsIfPresent(wurzel);
  applyPerspectiveEventsViewStates(wurzel);
}

function seite(zeilen = ZEILEN) {
  const quelle = ['```perspective-events', ...zeilen, '```', ''].join('\n');
  state.panes[0].tabs = [{ path: 'C:/Bereich/Termine.md', viewMode: 'rendered' }];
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

const maus = (el, typ = 'click') =>
  el.dispatchEvent(new MouseEvent(typ, { bubbles: true, cancelable: true, button: 0 }));
const taste = (el, key) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const zeile = (text) =>
  [...wurzel.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes(text));
const zahl = (text, art) => zeile(text).querySelector(`.pev-link-num[data-ev-link="${art}"]`);
const bearbeite = (text) => maus(zeile(text).querySelector('.pev-edit-btn'));
const offen = () => wurzel.querySelector('tr.pev-editing');
const knopf = (art, weg) =>
  offen().querySelector(`.pev-link-edit[data-ev-link-kind="${art}"][data-ev-link-op="${weg}"]`);
const liste = () => document.querySelector('.pev-link-numlist');
const dialog = () => document.querySelector('.pev-linkdlg-modal');
const titel = () => dialog().querySelector('.pev-linkdlg-title').textContent;
// Sichtbare Zeilen des offenen Dialogs als «Datum | Text».
const dialogZeilen = () =>
  [...dialog().querySelectorAll('.pev-linkdlg-row')]
    .filter((z) => !z.hidden)
    .map((z) => [...z.querySelectorAll('span')].map((s) => s.textContent).join(' | '));
const waehle = (text) => {
  const z = [...dialog().querySelectorAll('label.pev-linkdlg-row')].find((l) =>
    l.textContent.includes(text),
  );
  const wahl = z.querySelector('input');
  wahl.checked = true;
  wahl.dispatchEvent(new Event('change', { bubbles: true }));
};
const suche = (wert) => {
  const feld = dialog().querySelector('.pev-linkdlg-search');
  feld.value = wert;
  feld.dispatchEvent(new Event('input', { bubbles: true }));
};
const entferne = (text) =>
  maus(
    [...dialog().querySelectorAll('.pev-linkdlg-row')]
      .find((z) => z.textContent.includes(text))
      .querySelector('.pev-linkdlg-remove'),
  );

beforeEach(async () => {
  await loadTranslations('de');
  paneEditors.length = 0;
  geoeffnet.length = 0;
  statusbarHint.textContent = '';
  schalter({});
});

afterEach(() => {
  closeLinkList();
  closeLinkDialog();
  cancelRowEdit();
  wurzel.remove();
  wurzel = null;
  neuAufbauen = () => {};
  schalter({});
});

describe('Zahlen unter dem Zeitpunkt (4T-003290, AK1)', () => {
  it('zeigt Vorgänger und Nachfolger getrennt, mit Hinweistext und Namen', () => {
    seite();
    const vor = zahl('Messe', 'predecessor');
    expect(vor.textContent).toBe('← 1');
    expect(vor.title).toBe('Vorgänger:\n• 2026-02-01: Ohne alles');
    expect(vor.getAttribute('aria-label')).toBe('Vorgänger: 1');
    expect(zahl('Messe', 'successor')).toBeNull();
    // Die Zahl zählt den verwaisten Verweis mit, der Hinweistext nennt ihn nicht.
    const nach = zahl('Ohne alles', 'successor');
    expect(nach.textContent).toBe('→ 2');
    expect(nach.title).toBe('Nachfolger:\n• 2026-01-05: Messe');
    expect(zeile('Geburtstag Anna').querySelector('.pev-links')).toBeNull();
    // Die Zahlen stehen in der Zelle des Zeitpunkts, unter dem Datum.
    expect(vor.closest('td').classList.contains('pev-date')).toBe(true);
    expect(wurzel.querySelector('.pev-link-ind, .pev-link-btn')).toBeNull();
  });
});

describe('Liste an der Zahl mit Sprung (4T-003290, AK1)', () => {
  it('nennt die verknüpften Einträge und springt zur Zeile', async () => {
    seite();
    maus(zahl('Ohne alles', 'successor'));
    expect(liste().querySelector('.pev-link-head').textContent).toBe('Nachfolger:');
    const eintraege = [...liste().querySelectorAll('.pev-link-item')];
    expect(eintraege.map((e) => e.textContent)).toEqual(['2026-01-05: Messe', VERWAIST]);
    // Der verwaiste Verweis ist ein weicher Hinweis, kein Sprungziel.
    expect(eintraege[1].classList.contains('pev-link-broken')).toBe(true);
    expect(eintraege[1].querySelector('button')).toBeNull();
    const sprung = eintraege[0].querySelector('button.pev-link-jump');
    expect(sprung.title).toBe('Zum Eintrag springen');
    maus(sprung);
    expect(liste()).toBeNull();
    await vi.waitFor(() => expect(zeile('Messe').classList.contains('pev-jump-flash')).toBe(true));
    expect(schritte).toBe(0);
  });

  it('schließt mit Esc und bei einem Klick daneben, ohne etwas zu ändern', () => {
    seite();
    maus(zahl('Messe', 'predecessor'));
    expect(liste()).not.toBeNull();
    taste(document.body, 'Escape');
    expect(liste()).toBeNull();
    maus(zahl('Messe', 'predecessor'));
    maus(zeile('Geburtstag Anna').querySelector('.pev-text-main'), 'mousedown');
    expect(liste()).toBeNull();
    expect(schritte).toBe(0);
  });

  // Zweitblick Runde 1: Eine Bearbeitung, deren Zeile ein Neuaufbau ersetzt
  // hat, zählt nicht mehr als offen. Rot-Probe: ohne das Abräumen im Zugriff
  // getActiveRowEdit bleibt der Klick auf die Zahl ohne Wirkung.
  it('öffnet auch, nachdem ein Neuaufbau eine offene Bearbeitung ersetzt hat', () => {
    seite();
    bearbeite('Messe');
    expect(offen()).not.toBeNull();
    aufbauen();
    expect(offen()).toBeNull();
    maus(zahl('Messe', 'predecessor'));
    expect(liste()).not.toBeNull();
  });

  it('bringt Text aus dem Dokument als Text in die Liste, nie als Markup', () => {
    seite([
      '| 2026-01-05 | | Erster | | | | a1 | | b2 |',
      '| 2026-03-01 | | Abschluss <b>fett</b> | | | | b2 | a1 | |',
    ]);
    maus(zahl('Erster', 'successor'));
    expect(liste().querySelector('.pev-link-jump').textContent).toBe(
      '2026-03-01: Abschluss <b>fett</b>',
    );
    expect(liste().querySelector('b')).toBeNull();
  });

  // Sicherheits-Review Runde 1: Die Liste öffnet auch in der Lese-Ansicht und
  // zeigt deshalb die Anzeige-Fassung. Rot-Probe: mit dem rohen Rumpf als
  // Quelle steht «Vertrag %%Abfindung 40 000%%» in der Liste.
  it('zeigt den Text ohne private Kommentare', () => {
    seite([
      '| 2026-01-05 | | Erster | | | | a1 | | b2, c3 |',
      '| 2026-03-01 | | Vertrag %%Abfindung 40 000%% | | | | b2 | a1 | |',
      '%%',
      '| 2026-04-01 | | Ganz verborgen | | | | c3 | a1 | |',
      '%%',
    ]);
    expect(wurzel.textContent).not.toContain('Abfindung');
    expect(wurzel.textContent).not.toContain('Ganz verborgen');
    maus(zahl('Erster', 'successor'));
    const eintraege = [...liste().querySelectorAll('.pev-link-item')];
    // Ein Eintrag, den ein Kommentar ganz verbirgt, steht wie ein verwaister
    // Verweis da, ohne seinen Text und ohne Sprung.
    expect(eintraege.map((e) => e.textContent.trim())).toEqual([
      '2026-03-01: Vertrag',
      '⚠ Verweis nicht gefunden: c3',
    ]);
    expect(liste().textContent).not.toContain('Abfindung');
    expect(liste().textContent).not.toContain('Ganz verborgen');
  });
});

describe('Vier Knöpfe und Dialoge im Bearbeiten (4T-003290, AK2 und AK3)', () => {
  it('zeigt unter dem Feld des Zeitpunkts festlegen und pflegen je Richtung', () => {
    seite();
    bearbeite('Messe');
    const knoepfe = [...offen().querySelectorAll('.pev-edit-links .pev-link-edit')];
    expect(knoepfe.map((k) => k.textContent)).toEqual(['← +', '← 1', '→ +', '→ 0']);
    expect(knoepfe.map((k) => k.title)).toEqual([
      'Vorgänger festlegen',
      'Vorgänger pflegen (1)',
      'Nachfolger festlegen',
      'Nachfolger pflegen (0)',
    ]);
    expect(knoepfe[1].getAttribute('aria-label')).toBe('Vorgänger pflegen (1)');
    expect(knoepfe[0].closest('td').querySelector('input.pev-edit-date')).not.toBeNull();
    // Die Zahl selbst ruht während der Bearbeitung.
    maus(zahl('Ohne alles', 'successor'));
    expect(liste()).toBeNull();
  });

  it('festlegen: Suche, genau eine Auswahl, Hinzufügen in einem Schritt', async () => {
    seite();
    bearbeite('Messe');
    offen().querySelector('.pev-edit-text').value = 'Messe geändert';
    maus(knopf('predecessor', 'add'));
    expect(titel()).toBe('Vorgänger festlegen');
    expect(dialog().querySelector('[role="dialog"]').getAttribute('aria-modal')).toBe('true');
    // Ohne den eigenen und den schon verknüpften Eintrag, absteigend nach Zeitpunkt.
    expect(dialogZeilen()).toEqual([
      '2026-03-01 | Abschluss <b>fett</b>',
      '1990-03-10 | Geburtstag Anna',
    ]);
    expect(dialog().querySelector('b')).toBeNull();
    expect(document.activeElement).toBe(dialog().querySelector('.pev-linkdlg-search'));
    // Ohne Auswahl bewirkt «Hinzufügen» nichts.
    maus(dialog().querySelector('.pev-linkdlg-add'));
    expect(schritte).toBe(0);
    suche('anna');
    expect(dialogZeilen()).toEqual(['1990-03-10 | Geburtstag Anna']);
    waehle('Geburtstag Anna');
    maus(dialog().querySelector('.pev-linkdlg-add'));
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(schritte).toBe(1);
    expect(bezuege('Messe')).toEqual(['a1', 'b2,e1', '']);
    expect(bezuege('Geburtstag Anna')).toEqual(['e1', '', 'a1']);
    // Die Bearbeitungszeile steht weiter offen, mit der ungespeicherten Eingabe
    // und der neuen Anzahl am Knopf.
    expect(offen().querySelector('.pev-edit-text').value).toBe('Messe geändert');
    expect(knopf('predecessor', 'manage').textContent).toBe('← 2');
    expect(quelltext()).not.toContain('Messe geändert');
    // Übernehmen schreibt die Eingabe und lässt die Verknüpfungen stehen.
    maus(offen().querySelector('.pev-save-btn'));
    expect(schritte).toBe(2);
    expect(bezuege('Messe geändert')).toEqual(['a1', 'b2,e1', '']);
  });

  // Zweitblick Runde 1: Verbirgt der Filter die bearbeitete Zeile, bleibt sie
  // über das Verknüpfen hinweg sichtbar. Rot-Probe: ohne den Abgleich nach dem
  // Wiederöffnen trägt die offene Zeile pev-row-hidden.
  it('festlegen lässt eine vom Filter verborgene Bearbeitungszeile sichtbar', async () => {
    seite();
    bearbeite('Messe');
    const feld = wurzel.querySelector('.pev-toolbar .pev-filter-text');
    feld.value = 'Anna';
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() =>
      expect(zeile('Ohne alles').classList.contains('pev-row-hidden')).toBe(true),
    );
    expect(offen().classList.contains('pev-row-hidden')).toBe(false);
    maus(knopf('predecessor', 'add'));
    waehle('Geburtstag Anna');
    maus(dialog().querySelector('.pev-linkdlg-add'));
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(schritte).toBe(1);
    expect(offen()).not.toBeNull();
    expect(offen().classList.contains('pev-row-hidden')).toBe(false);
    // Der Filter gilt weiter für die übrigen Zeilen.
    expect(zeile('Ohne alles').classList.contains('pev-row-hidden')).toBe(true);
  });

  it('die Suche hebt eine ausgeblendete Auswahl auf', () => {
    seite();
    bearbeite('Messe');
    maus(knopf('successor', 'add'));
    waehle('Geburtstag Anna');
    suche('abschluss');
    expect(dialogZeilen()).toEqual(['2026-03-01 | Abschluss <b>fett</b>']);
    maus(dialog().querySelector('.pev-linkdlg-add'));
    expect(schritte).toBe(0);
    expect(dialog()).not.toBeNull();
  });

  it('Esc, Kreuz und «Abbrechen» schließen ohne Änderung und lassen die Zeile offen', () => {
    seite();
    bearbeite('Messe');
    offen().querySelector('.pev-edit-text').value = 'Begonnen';
    // Schließen gibt den Fokus an den Knopf zurück, der geöffnet hat
    // (Zweitblick Runde 1; Rot-Probe: ohne Rückgabe bleibt er, wo er war).
    knopf('successor', 'add').focus();
    maus(knopf('successor', 'add'));
    waehle('Geburtstag Anna');
    taste(dialog().querySelector('.pev-linkdlg-search'), 'Escape');
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(knopf('successor', 'add'));
    maus(knopf('successor', 'add'));
    maus(dialog().querySelector('.pev-linkdlg-cancel'));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(knopf('successor', 'add'));
    knopf('predecessor', 'manage').focus();
    maus(knopf('predecessor', 'manage'));
    maus(dialog().querySelector('.pev-linkdlg-x'));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(knopf('predecessor', 'manage'));
    // Ein Klick auf den Hintergrund schließt nicht (Verhalten des Vorbilds).
    maus(knopf('predecessor', 'manage'));
    maus(dialog().querySelector('.bookmark-modal-backdrop'));
    expect(dialog()).not.toBeNull();
    maus(dialog().querySelector('.pev-linkdlg-close'));
    expect(schritte).toBe(0);
    expect(offen().querySelector('.pev-edit-text').value).toBe('Begonnen');
  });

  it('bietet weder den eigenen noch einen schon verknüpften Eintrag an', () => {
    seite([
      '| 2026-01-05 | | Erster | | | | a1 | b2 | |',
      '| 2026-02-01 | | Zweiter | | | | b2 | | a1 |',
    ]);
    bearbeite('Erster');
    maus(knopf('predecessor', 'add'));
    expect(dialogZeilen()).toEqual([]);
    expect(dialog().querySelector('.pev-linkdlg-empty').textContent).toBe(
      'Keine weiteren Ereignisse verfügbar',
    );
    expect(dialog().querySelector('.pev-linkdlg-add').disabled).toBe(true);
    closeLinkDialog();
    // In der Gegenrichtung ist derselbe Eintrag noch wählbar.
    maus(knopf('successor', 'add'));
    expect(dialogZeilen()).toEqual(['2026-02-01 | Zweiter']);
  });

  // Sicherheits-Review Runde 1: Die Dialoge zeigen fremde Zeilen in der
  // Anzeige-Fassung; roh steht nur die eigene Zeile in ihren Feldern.
  it('festlegen und pflegen zeigen fremde Einträge ohne private Kommentare', () => {
    seite([
      '| 2026-01-05 | | Erster | | | | a1 | | b2, c3 |',
      '| 2026-03-01 | | Vertrag %%Abfindung 40 000%% | | | | b2 | a1 | |',
      '| 2026-03-15 | | Frei %%nur für mich%% | | | | | | |',
      '%%',
      '| 2026-04-01 | | Ganz verborgen | | | | c3 | a1 | |',
      '| 2026-04-02 | | Auch verborgen | | | | | | |',
      '%%',
    ]);
    bearbeite('Erster');
    maus(knopf('successor', 'manage'));
    expect(dialogZeilen().map((z) => z.trim())).toEqual([
      '2026-03-01 | Vertrag',
      '⚠ Verweis nicht gefunden: c3',
    ]);
    expect(dialog().textContent).not.toContain('Abfindung');
    expect(dialog().textContent).not.toContain('Ganz verborgen');
    closeLinkDialog();
    // Zur Wahl steht nur, was die Tabelle zeigt, und so, wie sie es zeigt.
    maus(knopf('successor', 'add'));
    expect(dialogZeilen().map((z) => z.trim())).toEqual(['2026-03-15 | Frei']);
    expect(dialog().textContent).not.toContain('nur für mich');
    expect(dialog().textContent).not.toContain('verborgen');
  });

  it('pflegen: Entfernen wirkt sofort, je Verknüpfung ein Schritt', async () => {
    seite();
    bearbeite('Ohne alles');
    offen().querySelector('.pev-edit-notes').value = 'Notiz in Arbeit';
    maus(knopf('successor', 'manage'));
    expect(titel()).toBe('Nachfolger pflegen (2)');
    // Auffindbare Einträge zuerst, der verwaiste Verweis mit weichem Hinweis danach.
    expect(dialogZeilen()).toEqual(['2026-01-05 – 2026-01-15 | Messe', VERWAIST]);
    entferne('Messe');
    await vi.waitFor(() => expect(titel()).toBe('Nachfolger pflegen (1)'));
    expect(schritte).toBe(1);
    expect(bezuege('Ohne alles')).toEqual(['b2', '', 'weg']);
    expect(bezuege('Messe')).toEqual(['a1', '', '']);
    entferne('weg');
    await vi.waitFor(() => expect(titel()).toBe('Nachfolger pflegen (0)'));
    expect(schritte).toBe(2);
    expect(bezuege('Ohne alles')).toEqual(['b2', '', '']);
    expect(dialog().querySelector('.pev-linkdlg-empty').hidden).toBe(false);
    expect(dialog().querySelector('.pev-linkdlg-empty').textContent).toBe(
      'Keine Verknüpfungen vorhanden',
    );
    maus(dialog().querySelector('.pev-linkdlg-close'));
    expect(dialog()).toBeNull();
    expect(offen().querySelector('.pev-edit-notes').value).toBe('Notiz in Arbeit');
    expect(knopf('successor', 'manage').textContent).toBe('→ 0');
    // Abbrechen der Zeile verwirft nur die Eingabe, nicht die Verknüpfungs-Änderung.
    maus(offen().querySelector('.pev-cancel-btn'));
    expect(zahl('Ohne alles', 'successor')).toBeNull();
    expect(zahl('Messe', 'predecessor')).toBeNull();
  });

  it('Enter auf einem der vier Knöpfe übernimmt die Zeile nicht', () => {
    seite();
    bearbeite('Messe');
    taste(knopf('predecessor', 'add'), 'Enter');
    expect(offen()).not.toBeNull();
    expect(schritte).toBe(0);
  });
});

describe('Schalter 9: bisheriges Verhalten (4T-003290, AK5)', () => {
  it('zeigt Ketten-Zeichen und öffnet das Auswahlfenster wie bisher', () => {
    schalter({ links: true });
    seite();
    expect(wurzel.querySelector('.pev-link-num, .pev-links')).toBeNull();
    expect(zeile('Messe').querySelector('.pev-link-ind').textContent).toBe('⛓1');
    expect(zeile('Ohne alles').querySelector('.pev-link-ind').textContent).toBe('⛓2');
    maus(zeile('Geburtstag Anna').querySelector('.pev-link-btn'));
    const fenster = document.querySelector('.pev-link-popup');
    expect(fenster.classList.contains('pev-link-numlist')).toBe(false);
    expect(fenster.querySelector('.pev-link-search')).not.toBeNull();
    // Umschalten je Eintrag und Richtung, ein Schritt je Klick.
    const messe = [...fenster.querySelectorAll('.pev-link-item')].find((e) =>
      e.textContent.includes('Messe'),
    );
    maus(messe.querySelector('.pev-link-kind'));
    expect(schritte).toBe(1);
    expect(bezuege('Geburtstag Anna')).toEqual(['e1', 'a1', '']);
    document.querySelectorAll('.pev-link-popup').forEach((el) => el.remove());
  });

  it('die Bearbeitungszeile trägt die vier Knöpfe nicht', () => {
    schalter({ links: true });
    seite();
    bearbeite('Messe');
    expect(offen().querySelector('.pev-edit-links, .pev-link-edit')).toBeNull();
    expect(offen().querySelector('input.pev-edit-date')).not.toBeNull();
  });
});

describe('Aggregation über Eigenschaften (4T-003290, AK4)', () => {
  const treffer = (name, fields) => ({ name, path: `C:/Bereich/${name}.md`, fields });
  const BLOCK = ['```perspective-events', 'query: WHERE event-date', '```', ''].join('\n');
  let geschrieben;

  async function aggregation(ereignisse) {
    geschrieben = [];
    window.api.eventsQuery = vi.fn(async () => ({ status: 'ready', events: ereignisse }));
    window.api.eventsApplyFrontmatterEdit = vi.fn(async (auftrag) => {
      geschrieben.push([auftrag.filePath, auftrag.updates]);
      return { ok: true };
    });
    state.panes[0].tabs = [{ path: 'C:/Bereich/Termine.md', viewMode: 'rendered' }];
    state.panes[0].activeIndex = 0;
    schritte = 0;
    paneEditors[0] = { state: EditorState.create({ doc: BLOCK }), dispatch: () => (schritte += 1) };
    wurzel = document.createElement('div');
    wurzel.className = 'pane-group';
    wurzel.dataset.pane = '0';
    document.body.appendChild(wurzel);
    bindPerspectiveEventsEditor(wurzel);
    wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(BLOCK, 'de')}</div>`;
    applyPerspectiveEventsIfPresent(wurzel);
    applyPerspectiveEventsViewStates(wurzel);
    await vi.waitFor(() =>
      expect(wurzel.querySelectorAll('tbody tr')).toHaveLength(ereignisse.length),
    );
  }

  const BESTAND = [
    treffer('Start', { date: '2026-01-01', successors: ['ziel', 'Fehlt'] }),
    treffer('Ziel', { date: '2026-02-01', predecessors: ['Start'] }),
    treffer('Frei', { date: '2026-03-01' }),
  ];

  it('zeigt dieselben Zahlen, die Liste öffnet die Quell-Datei', async () => {
    await aggregation(BESTAND);
    const nach = zahl('Start', 'successor');
    expect(nach.textContent).toBe('→ 2');
    expect(nach.title).toBe('Nachfolger:\n• 2026-02-01: Ziel');
    expect(zahl('Ziel', 'predecessor').textContent).toBe('← 1');
    expect(wurzel.querySelector('.pev-link-btn, .pev-link-ind')).toBeNull();
    maus(nach);
    // Der Klick auf die Zahl öffnet die Liste, nicht die Quell-Datei der Zeile.
    expect(geoeffnet).toEqual([]);
    const eintraege = [...liste().querySelectorAll('.pev-link-item')].map((e) => e.textContent);
    expect(eintraege).toEqual(['2026-02-01: Ziel', '⚠ Verweis nicht gefunden: Fehlt']);
    maus(liste().querySelector('button.pev-link-jump'));
    expect(geoeffnet).toEqual([['C:/Bereich/Ziel.md']]);
  });

  it('festlegen schreibt beide Dateien, die Bearbeitungszeile bleibt stehen', async () => {
    await aggregation(BESTAND);
    bearbeite('Frei');
    const zeileOffen = offen();
    zeileOffen.querySelector('.pev-edit-text').value = 'Frei geändert';
    expect(knopf('predecessor', 'manage').textContent).toBe('← 0');
    maus(knopf('predecessor', 'add'));
    expect(dialogZeilen()).toEqual(['2026-02-01 | Ziel', '2026-01-01 | Start']);
    waehle('Ziel');
    maus(dialog().querySelector('.pev-linkdlg-add'));
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(geschrieben).toEqual([
      ['C:/Bereich/Frei.md', { 'event-predecessors': ['Ziel'] }],
      ['C:/Bereich/Ziel.md', { 'event-successors': ['Frei'] }],
    ]);
    expect(offen()).toBe(zeileOffen);
    expect(zeileOffen.querySelector('.pev-edit-text').value).toBe('Frei geändert');
    expect(knopf('predecessor', 'manage').textContent).toBe('← 1');
    // Gleich danach kennt «pflegen» die neue Verknüpfung, auch wenn der Index
    // sie noch nicht geliefert hat; Entfernen leert beide Listen wieder.
    maus(knopf('predecessor', 'manage'));
    expect(dialogZeilen()).toEqual(['2026-02-01 | Ziel']);
    entferne('Ziel');
    await vi.waitFor(() => expect(titel()).toBe('Vorgänger pflegen (0)'));
    expect(geschrieben.slice(2)).toEqual([
      ['C:/Bereich/Frei.md', { 'event-predecessors': null }],
      ['C:/Bereich/Ziel.md', { 'event-successors': null }],
    ]);
    expect(knopf('predecessor', 'manage').textContent).toBe('← 0');
    expect(schritte).toBe(0);
  });

  it('pflegen entfernt auch einen verwaisten Verweis, ohne Groß-Kleinschreibung', async () => {
    await aggregation(BESTAND);
    bearbeite('Start');
    maus(knopf('successor', 'manage'));
    expect(dialogZeilen()).toEqual(['2026-02-01 | Ziel', '⚠ Verweis nicht gefunden: Fehlt']);
    entferne('Fehlt');
    await vi.waitFor(() => expect(titel()).toBe('Nachfolger pflegen (1)'));
    expect(geschrieben).toEqual([['C:/Bereich/Start.md', { 'event-successors': ['ziel'] }]]);
    entferne('Ziel');
    await vi.waitFor(() => expect(titel()).toBe('Nachfolger pflegen (0)'));
    expect(geschrieben.slice(1)).toEqual([
      ['C:/Bereich/Start.md', { 'event-successors': null }],
      ['C:/Bereich/Ziel.md', { 'event-predecessors': null }],
    ]);
  });

  it('ein abgewiesenes Schreiben lässt Dialog und Stand, wie sie waren', async () => {
    await aggregation(BESTAND);
    window.api.eventsApplyFrontmatterEdit = vi.fn(async () => ({ ok: false, reason: 'conflict' }));
    bearbeite('Frei');
    maus(knopf('successor', 'add'));
    waehle('Start');
    const hinzu = dialog().querySelector('.pev-linkdlg-add');
    maus(hinzu);
    await vi.waitFor(() => expect(hinzu.disabled).toBe(false));
    expect(dialog()).not.toBeNull();
    expect(knopf('successor', 'manage').textContent).toBe('→ 0');
  });
});

describe('Eigenständiger HTML-Export (4T-003290)', () => {
  it('führt die Zahlen lesbar mit Hinweistext, aber weder Liste noch Knöpfe', async () => {
    seite();
    bearbeite('Geburtstag Anna');
    maus(knopf('predecessor', 'manage'));
    const { html } = await erfasseHtmlExport({
      quelle: wurzel.querySelector('.markdown-body'),
      alsElement: false,
      titel: 'Termine',
    });
    expect(html).toContain('>← 1</button>');
    expect(html).toContain('>→ 2</button>');
    expect(html).toContain('title="Vorgänger:\n• 2026-02-01: Ohne alles"');
    expect(html).not.toContain('class="pev-edit-links"');
    expect(html).not.toContain('pev-linkdlg');
    expect(html).not.toContain('pev-link-numlist');
  });
});
