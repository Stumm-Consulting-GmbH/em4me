// @vitest-environment jsdom
// 4T-003242 (Bündel 3E-000497, Entscheidung der Steuerung vom 2026-12-16): Die
// ganze Zeile einer Tabelle über Datensätze (`TABLE RECORDS`) öffnet den
// Datensatz; Verweise in anderen Spalten behalten ihre Wirkung.
//
// Gemessen wird der Weg des Anwenders (Muster `datensatz-treffer-klick.test.js`):
// das Markup der echten Befüllung (`buildQueryListDom`), der echte Klick-Handler
// der Lese- und der geteilten Ansicht (`handleRenderedClick`) und der echte
// Klick-Pfad der Live-Ansicht (`bindFrontmatterQueryClicks`). Aufgefangen sind
// das Öffnen einer Datei und das Ereignis an die Masken-Seite.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

const geoeffnet = [];
vi.mock('../../../src/renderer/modules/tabs/tabs.js', async (importOriginal) => ({
  ...(await importOriginal()),
  openInPane: async (...args) => {
    geoeffnet.push(args[1]);
    return args[0];
  },
  activatePane: () => {},
}));

window.api.onBacklinksInvalidated = () => {};
window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};

// Bestands-Markup, so weit die Klick-Wege es anfassen (Muster
// `datensatz-treffer-klick.test.js`).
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

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const { handleRenderedClick } =
  await import('../../../src/renderer/modules/views/link-navigation.js');
const { bindFrontmatterQueryClicks } =
  await import('../../../src/renderer/modules/live/live-interaction.js');
const { buildQueryListDom } =
  await import('../../../src/renderer/modules/query/frontmatter-query-view.js');
const { recordHitOf, setzeDatensatzWeiche } =
  await import('../../../src/renderer/modules/query/record-hit-click.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const rs = await import('../../../src/shared/query/result-set.js');

const LIBRARY = '/raum/Library.md';
const LOANS = '/raum/Loans.md';
const AKTE = '/raum/Akte.md';

const SPALTEN = [
  rs.makeColumn({ name: 'subject', label: 'Betreff', source: 'subject' }),
  rs.makeColumn({ name: 'book', label: 'Buch', source: 'book' }),
  rs.makeColumn({ name: 'file', label: 'Akte', source: 'file' }),
];

function werte(betreff) {
  return [
    betreff,
    { kind: 'record', table: 'Library', id: 'r-00001', display: 'Zauberberg', path: LIBRARY },
    { kind: 'link', path: AKTE, name: 'Akte' },
  ];
}

function herkunft(id, name, path = LOANS) {
  const origin = { ...rs.recordOrigin('Loans', id), display: name };
  if (path) origin.path = path;
  return origin;
}

// Tabelle über die Ausleihen mit drei Spalten: Text, Datensatz-Verweis und
// Datei-Verweis; davor die Spalte «Datensatz», sofern nicht `WITHOUT ID`.
function ausleihen({ withoutId = false, zeilen = null } = {}) {
  const rows = zeilen || [
    rs.makeRow(werte('Erste Mahnung'), herkunft('r-00007', 'Clara')),
    rs.makeRow(werte('Rückgabe'), herkunft('r-00008', 'Jonas')),
  ];
  const resultSet = rs.makeResultSet({
    scope: 'records',
    type: 'table',
    columns: SPALTEN,
    rows,
    wishes: rs.makeWishes({ withoutId }),
    state: rs.makeState('ready', { area: { root: '/raum', fileCount: 2 } }),
  });
  return buildQueryListDom({ resultSet }, i18n.t);
}

function dateiTabelle() {
  const resultSet = rs.makeResultSet({
    scope: 'files',
    type: 'table',
    columns: [SPALTEN[0]],
    rows: [rs.makeRow(['Notiz'], rs.fileOrigin('/raum/Alpha.md', 'Alpha'))],
    wishes: rs.makeWishes(),
    state: rs.makeState('ready', { area: { root: '/raum', fileCount: 1 } }),
  });
  return buildQueryListDom({ resultSet }, i18n.t);
}

function gruppierteTabelle() {
  const rows = [rs.makeRow(werte('Erste Mahnung'), herkunft('r-00007', 'Clara'))];
  const resultSet = rs.makeResultSet({
    scope: 'records',
    type: 'table',
    columns: [SPALTEN[0]],
    rows,
    groups: [{ ...rs.makeGroup('Clara', [0]), values: ['1'] }],
    groupColumns: [rs.makeColumn({ name: 'name', label: 'Name', source: 'name' })],
    wishes: rs.makeWishes(),
    state: rs.makeState('ready', { area: { root: '/raum', fileCount: 2 } }),
  });
  return buildQueryListDom({ resultSet }, i18n.t);
}

let flaeche = null;
function leseAnsicht(inhalt) {
  flaeche = document.querySelector('.pane-group[data-pane="0"] .markdown-body');
  flaeche.textContent = '';
  flaeche.appendChild(inhalt);
  flaeche.onclick = (e) => handleRenderedClick(e, 0);
  return flaeche;
}

let editorHost = null;
function liveAnsicht(inhalt) {
  editorHost = document.createElement('div');
  document.body.appendChild(editorHost);
  const view = new EditorView({ state: EditorState.create({ doc: '' }), parent: editorHost });
  paneEditors[0] = view;
  const behaelter = document.createElement('div');
  behaelter.className = 'cm-live-block markdown-body';
  behaelter.appendChild(inhalt);
  view.dom.appendChild(behaelter);
  bindFrontmatterQueryClicks(behaelter);
  return behaelter;
}

function maus(el, art, button = 0) {
  const ereignis = new MouseEvent(art, { bubbles: true, cancelable: true, button });
  el.dispatchEvent(ereignis);
  return ereignis;
}
const klick = (el) => maus(el, 'click');
const mausDruck = (el, button = 0) => maus(el, 'mousedown', button);

// Die Zelle der Spalte «Betreff» in der n-ten Zeile.
function betreff(root, n = 0, ohneKennung = false) {
  return root.querySelectorAll('tbody tr')[n].children[ohneKennung ? 0 : 1];
}

// Was an die Masken-Seite ging: Tabellen-Pfad und Kennung je Ereignis.
const masken = [];
const merke = (e) => masken.push([e.detail.filePath, e.detail.recordId]);

beforeEach(() => {
  masken.length = 0;
  geoeffnet.length = 0;
  document.addEventListener('scg:open-form', merke);
  setzeDatensatzWeiche(null);
});

afterEach(() => {
  document.removeEventListener('scg:open-form', merke);
  window.getSelection().removeAllRanges();
  if (flaeche) flaeche.onclick = null;
  if (editorHost) {
    if (paneEditors[0] && typeof paneEditors[0].destroy === 'function') paneEditors[0].destroy();
    paneEditors.length = 0;
    editorHost.remove();
    editorHost = null;
  }
});

describe('Lese- und geteilte Ansicht: Klick in die Zeile', () => {
  it('der Klick in eine Spalte ohne Verweis öffnet den Datensatz der Zeile', () => {
    const root = leseAnsicht(ausleihen());
    const ereignis = klick(betreff(root, 1));
    expect(masken).toEqual([[LOANS, 'r-00008']]);
    expect(ereignis.defaultPrevented).toBe(true);
    expect(geoeffnet).toEqual([]);
  });

  it('Gegenprobe: der Datensatz-Verweis einer anderen Spalte öffnet sein Ziel', () => {
    const root = leseAnsicht(ausleihen());
    klick(root.querySelector('tbody tr').children[2].querySelector('a'));
    expect(masken).toEqual([[LIBRARY, 'r-00001']]);
    expect(geoeffnet).toEqual([]);
  });

  it('Gegenprobe: der Datei-Verweis einer anderen Spalte öffnet die Datei', async () => {
    const root = leseAnsicht(ausleihen());
    klick(root.querySelector('tbody tr').children[3].querySelector('a'));
    await Promise.resolve();
    expect(masken).toEqual([]);
    expect(geoeffnet).toEqual([[AKTE]]);
  });

  it('der Verweis der Spalte «Datensatz» öffnet weiter den Datensatz, genau einmal', () => {
    const root = leseAnsicht(ausleihen());
    klick(root.querySelector('tbody tr td:first-child a'));
    expect(masken).toEqual([[LOANS, 'r-00007']]);
  });

  it('ohne die Spalte «Datensatz» (WITHOUT ID) öffnet die Zeile ebenso', () => {
    const root = leseAnsicht(ausleihen({ withoutId: true }));
    klick(betreff(root, 0, true));
    expect(masken).toEqual([[LOANS, 'r-00007']]);
  });

  it('wer in der Zeile Text markiert hat, öffnet nichts', () => {
    const root = leseAnsicht(ausleihen());
    const zelle = betreff(root);
    const bereich = document.createRange();
    bereich.selectNodeContents(zelle);
    window.getSelection().addRange(bereich);
    klick(zelle);
    expect(masken).toEqual([]);
    // Eine Markierung an anderer Stelle hindert den Klick nicht.
    window.getSelection().removeAllRanges();
    bereich.selectNodeContents(betreff(root, 1));
    window.getSelection().addRange(bereich);
    klick(zelle);
    expect(masken).toEqual([[LOANS, 'r-00007']]);
  });

  it('die Kopfzeile öffnet nichts', () => {
    const root = leseAnsicht(ausleihen());
    for (const th of root.querySelectorAll('thead th')) klick(th);
    expect(masken).toEqual([]);
    expect(geoeffnet).toEqual([]);
  });

  it('eine Zeile ohne Kennung oder ohne Tabellen-Pfad öffnet nichts und zeigt keinen Zeiger', () => {
    const zeilen = [
      rs.makeRow(['Ohne Pfad'], herkunft('r-00007', 'Clara', '')),
      rs.makeRow(['Ohne Kennung'], herkunft('', 'Jonas')),
    ];
    const root = leseAnsicht(ausleihen({ zeilen }));
    klick(betreff(root, 0));
    klick(betreff(root, 1));
    expect(masken).toEqual([]);
    for (const tr of root.querySelectorAll('tbody tr')) {
      expect(tr.classList.contains('perspective-query-record-row')).toBe(false);
    }
  });
});

describe('Live-Ansicht: Maus-Druck in die Zeile', () => {
  it('die Zeile öffnet den Datensatz, der Block bleibt geschlossen', () => {
    const behaelter = liveAnsicht(ausleihen());
    const ereignis = mausDruck(betreff(behaelter, 1));
    expect(masken).toEqual([[LOANS, 'r-00008']]);
    expect(ereignis.defaultPrevented).toBe(true);
  });

  it('Verweise anderer Spalten gehen vor; mittlere und rechte Taste öffnen nichts', () => {
    const behaelter = liveAnsicht(ausleihen());
    const zeile = behaelter.querySelector('tbody tr');
    mausDruck(zeile.children[2].querySelector('a'));
    expect(masken).toEqual([[LIBRARY, 'r-00001']]);
    // Der Datei-Verweis ist kein Datensatz-Treffer und geht damit an den
    // Datei-Zweig des Klick-Pfads; das Öffnen selbst misst die Lese-Ansicht oben.
    expect(recordHitOf(zeile.children[3].querySelector('a'))).toBeNull();
    mausDruck(betreff(behaelter), 1);
    mausDruck(betreff(behaelter), 2);
    expect(masken).toEqual([[LIBRARY, 'r-00001']]);
  });
});

// Nachbesserung nach der Abnahme vom 2026-12-21: Die Kopfzeile führt zum
// Quelltext der Abfrage. Den Weg im echten Editor (Widget, Schreibmarke, Block
// zeigt Quelltext, mit und ohne «Bearbeiten») misst der Ablauf-Fall DB-ABF-07
// (`test/e2e/funktionen/datenbank-abfrage.spec.js`); hier steht die Abgrenzung,
// wer den Weg bekommt und wer nicht. Der Behälter hängt in diesem Aufbau nicht
// im Inhalt des Editors; gemessen wird deshalb, ob der Klick-Pfad den Maus-Druck
// an sich nimmt.
describe('Live-Ansicht: Maus-Druck auf die Kopfzeile', () => {
  const kopf = (root) => root.querySelector('thead th:nth-child(2)');

  it('die Kopfzeile nimmt den Maus-Druck an sich und öffnet keinen Datensatz', () => {
    const behaelter = liveAnsicht(ausleihen());
    const view = paneEditors[0];
    const posAtDOM = vi.spyOn(view, 'posAtDOM').mockReturnValue(0);
    const dispatch = vi.spyOn(view, 'dispatch');
    const ereignis = mausDruck(kopf(behaelter));
    expect(ereignis.defaultPrevented).toBe(true);
    expect(posAtDOM).toHaveBeenCalledWith(behaelter);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][0].selection).toEqual({ anchor: 0 });
    expect(masken).toEqual([]);
    expect(geoeffnet).toEqual([]);
  });

  it('die Schreibmarke landet auf der ersten Zeile der Abfrage, nicht auf der Zaun-Zeile', () => {
    const behaelter = liveAnsicht(ausleihen());
    const view = paneEditors[0];
    const text = 'Text davor\n```perspective-query\nTABLE Titel\n```\n';
    view.dispatch({ changes: { from: 0, insert: text } });
    vi.spyOn(view, 'posAtDOM').mockReturnValue(text.indexOf('```'));
    mausDruck(kopf(behaelter));
    expect(view.state.selection.main.head).toBe(text.indexOf('TABLE'));
  });

  it('auch die Kopfzeile der Tabelle über Dateien und der gruppierten Tabelle', () => {
    for (const inhalt of [dateiTabelle(), gruppierteTabelle()]) {
      const behaelter = liveAnsicht(inhalt);
      vi.spyOn(paneEditors[0], 'posAtDOM').mockReturnValue(0);
      expect(
        mausDruck(kopf(behaelter) || behaelter.querySelector('thead th')).defaultPrevented,
      ).toBe(true);
      paneEditors[0].destroy();
      editorHost.remove();
    }
  });

  it('Gegenprobe: mittlere und rechte Taste, Dashboard-Kachel und Einbettung bleiben unberührt', () => {
    const behaelter = liveAnsicht(ausleihen());
    const dispatch = vi.spyOn(paneEditors[0], 'dispatch');
    expect(mausDruck(kopf(behaelter), 1).defaultPrevented).toBe(false);
    expect(mausDruck(kopf(behaelter), 2).defaultPrevented).toBe(false);
    for (const klasse of ['perspective-dashboard', 'wiki-embed-md-body']) {
      const huelle = document.createElement('div');
      huelle.className = klasse;
      huelle.appendChild(ausleihen());
      behaelter.appendChild(huelle);
      expect(mausDruck(kopf(huelle)).defaultPrevented).toBe(false);
    }
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('Gegenprobe: eine Zelle ohne Treffer in der Tabelle über Dateien bleibt unberührt', () => {
    const behaelter = liveAnsicht(dateiTabelle());
    const dispatch = vi.spyOn(paneEditors[0], 'dispatch');
    expect(mausDruck(betreff(behaelter)).defaultPrevented).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('Abgrenzung', () => {
  it('die Zeile trägt Angaben und Klasse nur auf der Datensatz-Ebene', () => {
    const datensaetze = ausleihen().querySelector('tbody tr');
    expect(datensaetze.dataset.fmRecordId).toBe('r-00007');
    expect(datensaetze.dataset.fmRecordTable).toBe(LOANS);
    expect(datensaetze.classList.contains('perspective-query-record-row')).toBe(true);
    // Keine Ziel-Angabe: Die Zeile geht wie der Treffer über die Weiche der Kartei-Form.
    expect(datensaetze.dataset.fmRecordZiel).toBeUndefined();
    for (const tr of [
      dateiTabelle().querySelector('tbody tr'),
      gruppierteTabelle().querySelector('tbody tr'),
    ]) {
      expect(tr.dataset.fmRecordId).toBeUndefined();
      expect(tr.className).toBe('');
    }
  });

  it('eine Tabelle über Dateien öffnet beim Klick in eine Text-Spalte nichts', () => {
    const root = leseAnsicht(dateiTabelle());
    klick(root.querySelector('tbody tr').children[1]);
    expect(masken).toEqual([]);
    expect(geoeffnet).toEqual([]);
  });

  it('ein eigener Klick-Empfänger in der Zeile geht vor (recordHitOf)', () => {
    const zeile = ausleihen().querySelector('tbody tr');
    const zelle = zeile.children[1];
    for (const html of [
      '<a href="https://example.org">Netz</a>',
      '<button type="button">Knopf</button>',
      '<input type="checkbox">',
      '<a class="tag" href="#tag">#tag</a>',
    ]) {
      zelle.innerHTML = html;
      expect(recordHitOf(zelle.firstElementChild)).toBeNull();
    }
    zelle.innerHTML = '<strong>fett</strong>';
    expect(recordHitOf(zelle.firstElementChild)).toMatchObject({ path: LOANS, id: 'r-00007' });
  });

  it('eine Karteikarte geht über die Weiche: Dokument statt Maske', () => {
    const gefragt = [];
    setzeDatensatzWeiche((hit) => {
      gefragt.push([hit.path, hit.id, hit.ziel]);
      return true;
    });
    const root = leseAnsicht(ausleihen());
    klick(betreff(root));
    setzeDatensatzWeiche(null);
    expect(gefragt).toEqual([[LOANS, 'r-00007', undefined]]);
    expect(masken).toEqual([]);
  });
});
