// @vitest-environment jsdom
// 4T-003353 (Stories 4S-000372, AK13, und 4S-000377, AK9): Pflege und Schreiben
// der Ereignis-Tabelle, wenn ein privater Kommentar einen Eintrag ganz
// verbirgt (eine Zeile mit dem Marker, die Eintrags-Zeile, eine Zeile mit dem
// Marker).
//
// Zwei Fehler des veröffentlichten Stands seit 1.162.0: Die Pflege zählte die
// angezeigten Zeilen gegen den Bestand samt verborgener Einträge und traf den
// Nachbarn; jedes Schreiben ließ Zeilen fallen, die nur den Marker tragen, und
// machte den verborgenen Eintrag sichtbar. Geprüft am Bedienweg mit dem Markup
// der echten Pipeline (Muster ereignisse-pflege.test.js).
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
const { closeLinkDialog } =
  await import('../../../src/renderer/modules/events/events-link-dialogs.js');
const { applyPerspectiveEventsIfPresent } =
  await import('../../../src/renderer/modules/events/events-view.js');
const { applyPerspectiveEventsViewStates } =
  await import('../../../src/renderer/modules/events/events-view-state.js');
const { uebernimmEventsLegacy } =
  await import('../../../src/renderer/modules/events/events-legacy-schalter.js');
const { erfasseHtmlExport } = await import('../../../src/renderer/modules/views/html-export.js');
const { schreibModell, anzeigeGewahrt } =
  await import('../../../src/renderer/modules/events/events-schreib-modell.js');
const { parsePerspectiveEvents, serializePerspectiveEvents } = createRequire(import.meta.url)(
  '../../../src/shared/events/events-fence.js',
);
const { state, statusbarHint } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');

const { configureEventsLegacy } = createRequire(import.meta.url)(
  '../../../src/shared/markdown/events-legacy-stand.js',
);
window.api.configureEventsLegacy = configureEventsLegacy;
Element.prototype.scrollIntoView = () => {};

const M = '%%';
const ZEILEN = [
  '| 2026-01-05 | | Erster | | | | | | |',
  M,
  '| 2026-02-01 | | Ganz verborgen | | | | | | |',
  M,
  `| 2026-03-01 | | Dritter ${M}geheim${M} | | | | | | |`,
  '| 2026-04-01 | | Vierter | | | | | | |',
];
const FOLGE = ['Erster', M, 'Ganz verborgen', M, `Dritter ${M}geheim${M}`, 'Vierter'];
const NICHT_GEFUNDEN = de['events.hint.notFound'];

let wurzel;
let schritte;

const schalter = (an) => uebernimmEventsLegacy({ ...EVENTS_LEGACY_VORGABE, ...an });
const quelltext = () => paneEditors[0].state.doc.toString();
// Rumpf des Blocks: je Zeile der Marker oder die Zellen des Eintrags.
const rumpf = () =>
  quelltext()
    .split('\n')
    .slice(1, -2)
    .map((z) =>
      z.startsWith('|')
        ? z
            .split('|')
            .slice(1, -1)
            .map((wert) => wert.trim())
        : z,
    );
// Kurzform: Marker-Zeilen wörtlich, Einträge mit ihrem Text.
const folge = () => rumpf().map((z) => (Array.isArray(z) ? z[2] : z));
const eintrag = (text) => rumpf().find((z) => Array.isArray(z) && z[2] === text);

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
const setze = (sel, wert) => {
  const el = wurzel.querySelector(sel);
  el.value = wert;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const zeile = (text) =>
  [...wurzel.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes(text));
const bearbeite = (text) => maus(zeile(text).querySelector('.pev-edit-btn'));
const offen = () => wurzel.querySelector('tr.pev-editing');
const knopf = (art, weg) =>
  offen().querySelector(`.pev-link-edit[data-ev-link-kind="${art}"][data-ev-link-op="${weg}"]`);
const dialog = () => document.querySelector('.pev-linkdlg-modal');
const waehle = (text) => {
  const z = [...dialog().querySelectorAll('label.pev-linkdlg-row')].find((l) =>
    l.textContent.includes(text),
  );
  const wahl = z.querySelector('input');
  wahl.checked = true;
  wahl.dispatchEvent(new Event('change', { bubbles: true }));
};
// Bezüge zeigt die Tabelle nur als Anzahl am Knopf («← 1»), nie mit ihrem Kürzel.
// Die Suche nach «e8» im Text der Anzeige bewies deshalb nichts und schlug an
// manchen Kalendertagen falsch an: `textContent` klebt die Zellen aneinander, aus
// «268 Tage» und einer Zahl dahinter wird «Tage8».
const vorgaenger = (text) =>
  zeile(text).querySelector('.pev-link-num[data-ev-link="predecessor"]').textContent;
// Gespeicherte Filter stehen erst in der aufgeklappten Filter-Leiste; fehlt die
// Auswahl dort, bricht der Fall ab, statt still zu bestehen.
const filterAuswahl = () => {
  maus(wurzel.querySelector('.pev-filter-toggle'));
  const text = wurzel.querySelector('.pev-filter-saved').textContent;
  maus(wurzel.querySelector('.pev-filter-toggle'));
  return text;
};
const ruhe = () => new Promise((fertig) => setTimeout(fertig, 0));
// Verborgen heißt: weder der Eintrag noch der Kommentar-Text steht in der Anzeige.
const nichtsOffen = () => {
  expect(wurzel.textContent).not.toContain('Ganz verborgen');
  expect(wurzel.textContent).not.toContain('geheim');
};

beforeEach(async () => {
  await loadTranslations('de');
  paneEditors.length = 0;
  statusbarHint.textContent = '';
  window.api.eventsConfirmDelete = async () => true;
  schalter({});
});

afterEach(() => {
  cancelRowEdit();
  closeLinkDialog();
  document.querySelectorAll('.pev-link-popup').forEach((el) => el.remove());
  if (wurzel) wurzel.remove();
  wurzel = null;
  neuAufbauen = () => {};
  schalter({});
});

describe('Pflege trifft die angeklickte Zeile (4T-003353, AK1)', () => {
  it('Bearbeiten öffnet den Eintrag der Zeile, nicht den verborgenen davor', () => {
    seite();
    nichtsOffen();
    bearbeite('Dritter');
    // Das Feld zeigt den Wert der eigenen Zeile samt ihrem Kommentar.
    expect(offen().querySelector('.pev-edit-text').value).toBe(`Dritter ${M}geheim${M}`);
    expect(offen().querySelector('.pev-edit-date').value).toBe('2026-03-01');
  });

  it('Speichern schreibt in den Eintrag der Zeile und lässt den verborgenen stehen', () => {
    seite();
    bearbeite('Vierter');
    setze('.pev-edit-text', 'Vierter neu');
    maus(offen().querySelector('.pev-save-btn'));
    expect(schritte).toBe(1);
    expect(folge()).toEqual([
      'Erster',
      M,
      'Ganz verborgen',
      M,
      `Dritter ${M}geheim${M}`,
      'Vierter neu',
    ]);
    nichtsOffen();
  });

  it('Duplizieren hängt die Kopie der angeklickten Zeile an', () => {
    seite();
    maus(zeile('Vierter').querySelector('.pev-dup-btn'));
    expect(schritte).toBe(1);
    expect(folge()).toEqual([
      'Erster',
      M,
      'Ganz verborgen',
      M,
      `Dritter ${M}geheim${M}`,
      'Vierter',
      'Vierter',
    ]);
    nichtsOffen();
  });

  it('Löschen entfernt die angeklickte Zeile, die Marker bleiben ein Paar', async () => {
    seite();
    maus(zeile('Dritter').querySelector('.pev-del-btn'));
    await ruhe();
    expect(schritte).toBe(1);
    // Der schließende Marker stand vor der gelöschten Zeile und bleibt.
    expect(folge()).toEqual(['Erster', M, 'Ganz verborgen', M, 'Vierter']);
    nichtsOffen();
    expect(zeile('Vierter')).toBeDefined();
  });

  it('Löschen der letzten Zeile lässt den Marker am Ende des Blocks', async () => {
    seite(ZEILEN.slice(0, 5));
    maus(zeile('Dritter').querySelector('.pev-del-btn'));
    await ruhe();
    expect(folge()).toEqual(['Erster', M, 'Ganz verborgen', M]);
    nichtsOffen();
    // Ein weiterer Schreibweg danach hält den Stand.
    maus(zeile('Erster').querySelector('.pev-dup-btn'));
    expect(folge()).toEqual(['Erster', M, 'Ganz verborgen', M, 'Erster']);
    nichtsOffen();
  });

  it('Verknüpfen im Dialog verbindet den Eintrag der Zeile', () => {
    seite();
    bearbeite('Dritter');
    maus(knopf('successor', 'add'));
    expect(dialog().textContent).not.toContain('Ganz verborgen');
    waehle('Vierter');
    maus(dialog().querySelector('.pev-linkdlg-add'));
    expect(schritte).toBe(1);
    const dritter = eintrag(`Dritter ${M}geheim${M}`);
    const vierter = eintrag('Vierter');
    expect(dritter[6]).not.toBe('');
    expect(dritter[8]).toBe(vierter[6]);
    expect(vierter[7]).toBe(dritter[6]);
    expect(eintrag('Ganz verborgen').slice(6)).toEqual(['', '', '']);
    expect(folge().filter((z) => z === M)).toHaveLength(2);
    nichtsOffen();
    // Die Bearbeitungszeile steht wieder an derselben Zeile.
    expect(offen().querySelector('.pev-edit-date').value).toBe('2026-03-01');
  });
});

describe('Schreiben legt nichts offen (4T-003353, AK2)', () => {
  it('Anlegen behält die Marker-Zeilen und den verborgenen Eintrag', () => {
    seite();
    setze('.pev-form-text', 'Neu');
    setze('input.pev-form-date', '2026-05-10');
    maus(wurzel.querySelector('.pev-add-btn'));
    expect(schritte).toBe(1);
    expect(folge()).toEqual([
      'Erster',
      M,
      'Ganz verborgen',
      M,
      `Dritter ${M}geheim${M}`,
      'Vierter',
      'Neu',
    ]);
    nichtsOffen();
  });

  it('Ansicht wechseln behält sie und macht eine verborgene Vorgabe nicht wirksam', () => {
    seite([M, 'view: gantt', M, ...ZEILEN]);
    expect(wurzel.querySelector('.perspective-events').dataset.evView || 'table').toBe('table');
    maus(wurzel.querySelector('.pev-viewbtn[data-ev-viewbtn="timeline"]'));
    expect(schritte).toBe(1);
    expect(rumpf()[0]).toBe('view: timeline');
    expect(folge().slice(1)).toEqual([
      M,
      'view: gantt',
      M,
      'Erster',
      M,
      'Ganz verborgen',
      M,
      `Dritter ${M}geheim${M}`,
      'Vierter',
    ]);
    nichtsOffen();
  });

  it('behält auch eine Notiz-Zeile und einen Kommentar über mehrere Zeilen', () => {
    seite([
      `${M} Notiz nur für mich ${M}`,
      '| 2026-01-05 | | Erster | | | | | | |',
      `${M} Beginn`,
      'freier Text im Kommentar',
      '| 2026-02-01 | | Ganz verborgen | | | | | | |',
      `Ende ${M}`,
      '| 2026-04-01 | | Vierter | | | | | | |',
    ]);
    maus(zeile('Vierter').querySelector('.pev-dup-btn'));
    expect(folge()).toEqual([
      `${M} Notiz nur für mich ${M}`,
      'Erster',
      `${M} Beginn`,
      'freier Text im Kommentar',
      'Ganz verborgen',
      `Ende ${M}`,
      'Vierter',
      'Vierter',
    ]);
    expect(wurzel.textContent).not.toContain('Notiz nur');
    expect(wurzel.textContent).not.toContain('freier Text');
    nichtsOffen();
  });

  it('Filter speichern und löschen behalten sie', () => {
    seite();
    maus(wurzel.querySelector('.pev-filter-toggle'));
    setze('.pev-filter-name', 'Mein Filter');
    maus(wurzel.querySelector('.pev-filter-save'));
    expect(schritte).toBe(1);
    expect(rumpf()[0]).toMatch(/^filter: Mein Filter :=/);
    expect(folge().slice(1)).toEqual(FOLGE);
    nichtsOffen();
    if (!wurzel.querySelector('.pev-filter-saved'))
      maus(wurzel.querySelector('.pev-filter-toggle'));
    const wahl = wurzel.querySelector('.pev-filter-saved');
    wahl.value = 'Mein Filter';
    wahl.dispatchEvent(new Event('change', { bubbles: true }));
    maus(wurzel.querySelector('.pev-filter-delete'));
    expect(schritte).toBe(2);
    expect(folge()).toEqual(FOLGE);
    nichtsOffen();
  });

  it('Verknüpfung lösen behält sie', () => {
    seite([
      '| 2026-01-05 | | Erster | | | | a1 | | b2 |',
      M,
      '| 2026-02-01 | | Ganz verborgen | | | | | | |',
      M,
      '| 2026-04-01 | | Vierter | | | | b2 | a1 | |',
    ]);
    bearbeite('Vierter');
    maus(knopf('predecessor', 'manage'));
    maus(dialog().querySelector('.pev-linkdlg-row .pev-linkdlg-remove'));
    expect(schritte).toBe(1);
    expect(folge()).toEqual(['Erster', M, 'Ganz verborgen', M, 'Vierter']);
    expect(eintrag('Erster')[8]).toBe('');
    expect(eintrag('Vierter')[7]).toBe('');
    nichtsOffen();
  });

  it('ein neuer Text mit offenem Marker verschiebt nicht, was verborgen ist', () => {
    seite();
    bearbeite('Erster');
    setze('.pev-edit-text', `Erster ${M} offen`);
    maus(offen().querySelector('.pev-save-btn'));
    expect(schritte).toBe(1);
    expect(folge()).toEqual([`Erster ${M} offen`, ...FOLGE.slice(1)]);
    nichtsOffen();
    expect(wurzel.textContent).not.toContain('offen');
    expect(zeile('Vierter')).toBeDefined();
  });

  it('der HTML-Export nach dem Schreiben enthält den verborgenen Eintrag nicht', async () => {
    seite();
    maus(zeile('Vierter').querySelector('.pev-dup-btn'));
    const { html } = await erfasseHtmlExport({
      quelle: wurzel.querySelector('.markdown-body'),
      alsElement: false,
      titel: 'Termine',
    });
    expect(html).toContain('Erster');
    expect(html).not.toContain('Ganz verborgen');
    expect(html).not.toContain('geheim');
  });
});

describe('Speichern sichert sich ab (4T-003353, AK3)', () => {
  it('schreibt nicht, wenn an der Dokument-Zeile ein anderer Eintrag steht', () => {
    seite();
    bearbeite('Vierter');
    setze('.pev-edit-text', 'Vierter neu');
    // Dokument und Abgleich-Stand des Blocks ändern sich gemeinsam: An der
    // Zeile des geöffneten Eintrags steht nun ein anderer.
    const anders = [...ZEILEN.slice(0, 5), '| 2026-09-09 | | Fremder | | | | | | |'];
    const quelle = ['```perspective-events', ...anders, '```', ''].join('\n');
    paneEditors[0].state = EditorState.create({ doc: quelle });
    wurzel.querySelector('.perspective-events').dataset.evSource = anders.join('\n') + '\n';
    maus(offen().querySelector('.pev-save-btn'));
    expect(schritte).toBe(0);
    expect(quelltext()).toBe(quelle);
    expect(statusbarHint.textContent).toBe(NICHT_GEFUNDEN);
  });
});

describe('Letzte Sperre vor dem Schreiben (4T-003353)', () => {
  it('lässt den unveränderten Stand zu und weist einen Eintrag hinter dem offenen Marker ab', () => {
    const model = schreibModell(ZEILEN.slice(0, 4).join('\n'));
    expect(model.entries.map((e) => !!e.verborgen)).toEqual([false, true]);
    expect(model.tail).toEqual([M]);
    expect(anzeigeGewahrt(model, serializePerspectiveEvents(model))).toBe(true);
    // Ein neuer Eintrag vor dem schließenden Marker stünde im Kommentar.
    model.entries.push({ date: '2026-09-09', end: '', text: 'Neu', category: '', notes: '' });
    expect(anzeigeGewahrt(model, serializePerspectiveEvents(model))).toBe(false);
  });
});

// Zweitblick Runde 6 und Sicherheits-Review Runde 3: Die Sperre verglich nur
// Zahl und Zeitpunkt der Einträge, die Ansicht und die Zahl der Filter. Sie
// wies ein verlustfreies Schreiben ab und ließ eines durch, das bei gleichem
// Zeitpunkt einen verborgenen Eintrag zeigte.
describe('Letzte Sperre am Bedienweg (4T-003353, AK2)', () => {
  const unveraendertMitMeldung = (vorher) => {
    expect(schritte).toBe(0);
    expect(quelltext()).toBe(vorher);
    expect(statusbarHint.textContent).toBe(NICHT_GEFUNDEN);
  };

  it('schreibt, wenn ein Kommentar in der Zeitpunkt-Zelle oder in der Zeile der Ansicht steht', () => {
    seite([
      `view: table ${M}Notiz${M}`,
      `| 2026-01-05 ${M}ca.${M} | | Erster | | | | | | |`,
      '| 2026-04-01 | | Vierter | | | | | | |',
    ]);
    maus(zeile('Vierter').querySelector('.pev-dup-btn'));
    expect(schritte).toBe(1);
    expect(quelltext()).toContain(`view: table ${M}Notiz${M}`);
    expect(quelltext()).toContain(`| 2026-01-05 ${M}ca.${M} |`);
    expect(folge()).toEqual([`view: table ${M}Notiz${M}`, 'Erster', 'Vierter', 'Vierter']);
    expect(wurzel.textContent).not.toContain('Notiz');
    expect(wurzel.textContent).not.toContain('ca.');
  });

  it('weist ab, was bei gleichem Zeitpunkt einen verborgenen Eintrag zeigte (Filter-Zeile)', () => {
    // Die Zeile des Filters trägt einen offenen Marker und steht hinter
    // Einträgen. Der Schreiber setzt Steuer-Zeilen nach oben; der Marker
    // paarte dort mit der ersten Marker-Zeile.
    seite([
      '| 2026-01-01 | | Alpha | | | | | | |',
      M,
      '| 2026-01-01 | | Geheimer | | | | | | |',
      M,
      `filter: N := text=a ${M}`,
      '| 2026-01-01 | | Charlie | | | | | | |',
      M,
      '| 2026-01-01 | | Delta | | | | | | |',
    ]);
    expect(zeile('Alpha')).toBeDefined();
    expect(zeile('Charlie')).toBeUndefined();
    const vorher = quelltext();
    maus(zeile('Delta').querySelector('.pev-dup-btn'));
    unveraendertMitMeldung(vorher);
    expect(wurzel.textContent).not.toContain('Geheimer');
  });

  it('weist ab, wenn der Wechsel der Ansicht den Marker ihrer Zeile entfernte', () => {
    seite([
      `view: table ${M}`,
      '| 2027-03-01 | | Geheimtermin | | | | | | |',
      M,
      '| 2027-03-01 | | Sichtbar | | | | | | |',
    ]);
    expect(zeile('Sichtbar')).toBeDefined();
    const vorher = quelltext();
    maus(wurzel.querySelector('.pev-viewbtn[data-ev-viewbtn="month"]'));
    unveraendertMitMeldung(vorher);
    expect(wurzel.textContent).not.toContain('Geheimtermin');
  });

  it('vergleicht den Inhalt je Feld, die Ansicht und die gespeicherten Filter', () => {
    const zeilen = [
      'view: table',
      'filter: N := text=a',
      `| 2026-01-05 | | Angebot \\${M} Nachlass ${M}Einkaufspreis${M} | | | | | | |`,
      '| 2026-04-01 | | Vierter | | | | | | |',
    ];
    const model = schreibModell(zeilen.join('\n'));
    const neu = serializePerspectiveEvents(model);
    expect(anzeigeGewahrt(model, neu)).toBe(true);
    // Je Kriterium ein Rumpf, der es allein verletzt.
    expect(anzeigeGewahrt(model, neu.replace(`\\${M}`, `\\\\${M}`))).toBe(false);
    expect(anzeigeGewahrt(model, neu.replace('Vierter', 'Anderer'))).toBe(false);
    expect(anzeigeGewahrt(model, neu.replace('view: table', 'view: month'))).toBe(false);
    expect(anzeigeGewahrt(model, neu.replace('text=a', 'text=b'))).toBe(false);
    expect(anzeigeGewahrt(model, neu.replace('filter: N := text=a\n', ''))).toBe(false);
    expect(anzeigeGewahrt(model, `${neu}\nkeine Zeile`)).toBe(false);
    // Ein geändertes Feld gilt mit seinem neuen Wert, die übrigen wie zuvor.
    model.entries[1].text = 'Vierter neu';
    expect(anzeigeGewahrt(model, serializePerspectiveEvents(model))).toBe(true);
    expect(anzeigeGewahrt(model, neu)).toBe(false);
  });
});

// Sicherheits-Review Runde 3 und Zweitblick Runde 6 (Fehler des
// veröffentlichten Stands): Der Schreiber verdoppelte den Rückstrich vor einem
// maskierten Marker. Aus der Maskierung wurde ein echter Marker, die Paarung
// in der Zelle kippte, und der Kommentar dahinter stand in der Anzeige.
describe('Maskierter Marker in einer Zelle (4T-003353, AK2)', () => {
  const ANGEBOT = `Angebot 20 \\${M} Nachlass ${M}Einkaufspreis 40 EUR${M}`;
  const RUECKSTRICH = `Pfad C:\\\\${M}verdeckt${M} Ende`;
  const zeilen = [
    `| 2026-01-05 | | ${ANGEBOT} | | | | | | |`,
    `| 2026-02-05 | | ${RUECKSTRICH} | | | | | | |`,
    '| 2026-04-01 | | Vierter | | | | | | |',
  ];
  const verborgenBleibt = () => {
    expect(wurzel.textContent).not.toContain('Einkaufspreis');
    expect(wurzel.textContent).not.toContain('verdeckt');
  };

  it('ein Schreiben an anderer Stelle lässt Maskierung und Kommentar, wie sie sind', () => {
    seite(zeilen);
    verborgenBleibt();
    maus(zeile('Vierter').querySelector('.pev-dup-btn'));
    expect(schritte).toBe(1);
    expect(quelltext()).toContain(`| ${ANGEBOT} |`);
    expect(quelltext()).toContain(`| ${RUECKSTRICH} `);
    verborgenBleibt();
  });

  it('Duplizieren und Speichern der Zeile selbst legen den Kommentar nicht offen', () => {
    seite(zeilen);
    maus(zeile('Angebot').querySelector('.pev-dup-btn'));
    expect(schritte).toBe(1);
    expect(quelltext().split(ANGEBOT)).toHaveLength(3);
    verborgenBleibt();
    bearbeite('Pfad');
    // Das Eingabefeld zeigt den Text des Dokuments.
    expect(offen().querySelector('.pev-edit-text').value).toBe(RUECKSTRICH);
    maus(offen().querySelector('.pev-save-btn'));
    expect(quelltext()).toContain(`| ${RUECKSTRICH} `);
    verborgenBleibt();
  });
});

// Zweitblick Runde 6: Findet sich zur angeklickten Zeile kein Eintrag, kehrte
// die Pflege still zurück. Die Zeile ist roh kein Eintrag (sie beginnt mit
// dem Kommentar), in der Anzeige aber einer.
describe('Zeile ohne Eintrag im Dokument (4T-003353, AK3)', () => {
  const zeilen = [
    `${M}x${M} | 2026-01-01 | | Verschoben | | | | | | |`,
    '| 2026-04-01 | | Vierter | | | | | | |',
  ];

  it('Bearbeiten, Duplizieren und Löschen melden und schreiben nicht', async () => {
    seite(zeilen);
    const vorher = quelltext();
    for (const art of ['.pev-edit-btn', '.pev-dup-btn', '.pev-del-btn']) {
      statusbarHint.textContent = '';
      maus(zeile('Verschoben').querySelector(art));
      await ruhe();
      expect(statusbarHint.textContent).toBe(NICHT_GEFUNDEN);
      expect(offen()).toBeNull();
    }
    expect(schritte).toBe(0);
    expect(quelltext()).toBe(vorher);
  });
});

// Sicherheits-Review Runde 3: Die Rückfrage vor dem Löschen ist ein Fenster
// des Systems und kein Eingabefeld.
describe('Rückfrage vor dem Löschen (4T-003353, AK4)', () => {
  it('nennt den Text der Anzeige ohne den privaten Kommentar', async () => {
    seite();
    let gefragt = null;
    window.api.eventsConfirmDelete = async (text) => {
      gefragt = text;
      return false;
    };
    maus(zeile('Dritter').querySelector('.pev-del-btn'));
    await ruhe();
    expect(gefragt).toBe('Dritter');
    expect(schritte).toBe(0);
  });
});

describe('Bisheriges Auswahlfenster, Schalter 9 (4T-003353, AK4)', () => {
  it('zeigt weder private Kommentare noch verborgene Einträge und verknüpft die Zeile', () => {
    schalter({ links: true });
    seite();
    maus(zeile('Vierter').querySelector('.pev-link-btn'));
    const fenster = document.querySelector('.pev-link-popup');
    const zeilen = [...fenster.querySelectorAll('.pev-link-item')];
    expect(fenster.textContent).not.toContain('Ganz verborgen');
    expect(fenster.textContent).not.toContain('geheim');
    expect(zeilen).toHaveLength(2);
    const dritter = zeilen.find((e) => e.textContent.includes('Dritter'));
    maus(dritter.querySelector('.pev-link-kind'));
    expect(schritte).toBe(1);
    const d = eintrag(`Dritter ${M}geheim${M}`);
    const v = eintrag('Vierter');
    expect(v[7]).toBe(d[6]);
    expect(d[8]).toBe(v[6]);
    expect(eintrag('Ganz verborgen').slice(6)).toEqual(['', '', '']);
    expect(folge().filter((z) => z === M)).toHaveLength(2);
    nichtsOffen();
  });

  // Sicherheits-Review Runde 3: Die Bezüge der eigenen Zeile kamen aus dem
  // rohen Bestand; ein Kommentar in ihrer Zelle stand als verwaister Bezug im
  // Klartext im Fenster.
  it('zeigt einen Kommentar in der Zelle der Bezüge nicht als verwaisten Bezug', () => {
    schalter({ links: true });
    seite([
      '| 2026-01-05 | | Erster | | | | E1 | | E2 |',
      `| 2026-04-01 | | Vierter | | | | E2 | E1 ${M}wartet auf Freigabe${M} | E9 ${M}intern${M} |`,
    ]);
    maus(zeile('Vierter').querySelector('.pev-link-btn'));
    const fenster = document.querySelector('.pev-link-popup');
    expect(fenster.textContent).not.toContain('wartet');
    expect(fenster.textContent).not.toContain('intern');
    // Der aufgelöste Bezug ist an seiner Zeile markiert, der verwaiste steht
    // mit seiner Kennung da.
    const verwaist = [...fenster.querySelectorAll('.pev-link-broken')];
    expect(verwaist).toHaveLength(1);
    expect(verwaist[0].textContent).toContain('E9');
    const erster = [...fenster.querySelectorAll('.pev-link-item')].find((e) =>
      e.textContent.includes('Erster'),
    );
    expect(erster.querySelector('.pev-link-kind').classList.contains('active')).toBe(true);
    // Der Schalter träfe im Dokument etwas anderes als gezeigt (dort steht der
    // Bezug mit dem Kommentar): Er meldet und schreibt nicht. Ebenso das
    // Lösen des verwaisten Bezugs, dessen Kennung im Dokument anders lautet.
    const vorher = quelltext();
    maus(erster.querySelector('.pev-link-kind'));
    expect(statusbarHint.textContent).toBe(NICHT_GEFUNDEN);
    statusbarHint.textContent = '';
    maus(verwaist[0].querySelector('.pev-link-kind'));
    expect(statusbarHint.textContent).toBe(NICHT_GEFUNDEN);
    expect(schritte).toBe(0);
    expect(quelltext()).toBe(vorher);
  });
});

// Sicherheits-Review Runde 4: Die letzte Sperre maß eine Kopie und ein
// geändertes Feld nur an sich selbst und ließ damit zwei Wege durch, auf
// denen ein privater Text sichtbar wurde.
describe('Letzte Sperre bei Kopie und Bezügen (4T-003353, AK2)', () => {
  const unveraendertMitMeldung = (vorher) => {
    expect(schritte).toBe(0);
    expect(quelltext()).toBe(vorher);
    expect(statusbarHint.textContent).toBe(NICHT_GEFUNDEN);
  };

  it('Duplizieren legt den Anfang einer Zeile nicht offen, die in einem Kommentar beginnt', () => {
    // Der Kommentar beginnt auf der Zeile davor und schließt mitten in der
    // Eintrags-Zeile: Die Anzeige liest aus ihr «Neujahr», das Dokument liest
    // sie ab der ersten Zelle. Eine Kopie am Ende des Blocks stünde außerhalb
    // des Kommentars und zeigte «Gehaltsgespräch».
    seite([
      `${M} alt:`,
      `| 2025-12-01 | | Gehaltsgespräch | ${M} | 2026-01-01 | | Neujahr |`,
      '| 2026-04-01 | | Vierter | | | | | | |',
    ]);
    expect(zeile('Neujahr')).toBeTruthy();
    expect(wurzel.textContent).not.toContain('Gehaltsgespräch');
    const vorher = quelltext();
    maus(zeile('Neujahr').querySelector('.pev-dup-btn'));
    unveraendertMitMeldung(vorher);
    // Gegenprobe: Die Zeile daneben lässt sich duplizieren, der Anfang bleibt
    // verborgen.
    statusbarHint.textContent = '';
    maus(zeile('Vierter').querySelector('.pev-dup-btn'));
    expect(schritte).toBe(1);
    expect(wurzel.textContent).not.toContain('Gehaltsgespräch');
    expect([...wurzel.querySelectorAll('tbody tr')]).toHaveLength(3);
  });

  it('Duplizieren einer Zeile mit Kennung, Bezügen und Kommentar im Text bleibt möglich', () => {
    seite([
      '| 2026-01-05 | | Erster | | | | a1 | | b2 |',
      `| 2026-04-01 | | Vierter ${M}geheim${M} | Büro | Notiz | | b2 | a1 | |`,
    ]);
    maus(zeile('Vierter').querySelector('.pev-dup-btn'));
    expect(schritte).toBe(1);
    const kopie = rumpf()[2];
    expect(kopie[2]).toBe(`Vierter ${M}geheim${M}`);
    expect(kopie.slice(6)).toEqual(['', '', '']);
    expect(wurzel.textContent).not.toContain('geheim');
  });

  it('Lösen eines Bezugs-Stücks legt den Rest eines Kommentars nicht offen', () => {
    // Die Zelle der Vorgänger trägt einen Kommentar mit Komma. Das Dokument
    // liest drei Bezüge, die Anzeige einen. Ohne das erste Stück öffnete der
    // Marker am Ende nur noch, und die Bezüge dahinter stünden in der Anzeige.
    seite([
      '| 2026-01-05 | | Erster | | | | e1 | | v1 |',
      `| 2026-04-01 | | Vierter | | | | v1 | e1, ${M}alt: e7, e8${M} | |`,
    ]);
    expect(vorgaenger('Vierter')).toBe('← 1');
    bearbeite('Vierter');
    maus(knopf('predecessor', 'manage'));
    const stueck = [...dialog().querySelectorAll('.pev-linkdlg-row')].find((z) =>
      z.textContent.includes('e7'),
    );
    expect(stueck).toBeTruthy();
    const vorher = quelltext();
    maus(stueck.querySelector('.pev-linkdlg-remove'));
    unveraendertMitMeldung(vorher);
  });

  it('Gegenprobe: Ohne den Kommentar zählt die Anzeige alle drei Bezüge', () => {
    seite(['| 2026-04-01 | | Vierter | | | | v1 | e1, e7, e8 | |']);
    expect(vorgaenger('Vierter')).toBe('← 3');
  });

  it('Lösen und Setzen gewöhnlicher Bezüge bleibt möglich', () => {
    seite([
      '| 2026-01-05 | | Erster | | | | e1 | | v1 |',
      '| 2026-02-05 | | Zweiter | | | | e2 | | v1 |',
      '| 2026-04-01 | | Vierter | | | | v1 | e1,e2 | |',
    ]);
    bearbeite('Vierter');
    maus(knopf('predecessor', 'manage'));
    const erster = [...dialog().querySelectorAll('.pev-linkdlg-row')].find((z) =>
      z.textContent.includes('Erster'),
    );
    maus(erster.querySelector('.pev-linkdlg-remove'));
    expect(schritte).toBe(1);
    expect(eintrag('Vierter')[7]).toBe('e2');
    expect(eintrag('Erster')[8]).toBe('');
    expect(eintrag('Zweiter')[8]).toBe('v1');
  });
});

// Zweitblick Runde 7: Die letzte Sperre maß Abfrage und gespeicherte Filter am
// rohen Arbeitsstand. Steht ein privater Kommentar vor dem Schlüsselwort,
// liest das Dokument die Zeile nicht als Steuer-Zeile, die Anzeige aber schon;
// jedes Schreiben des Blocks wurde abgewiesen.
describe('Kommentar vor dem Schlüsselwort einer Steuer-Zeile (4T-003353)', () => {
  it('Abfrage: Der Wechsel der Ansicht geht durch, eine andere Abfrage nicht', () => {
    const model = schreibModell(`${M}Notiz${M} query: tag`);
    model.view = 'timeline';
    const neu = serializePerspectiveEvents(model);
    expect(neu).toContain(`${M}Notiz${M} query: tag`);
    expect(anzeigeGewahrt(model, neu)).toBe(true);
    // Je Kriterium ein Rumpf, der es verletzt: andere Abfrage, keine Abfrage.
    expect(anzeigeGewahrt(model, neu.replace('query: tag', 'query: anders'))).toBe(false);
    expect(anzeigeGewahrt(model, 'view: timeline')).toBe(false);
  });

  it('Abfrage als Steuer-Zeile: gleich geht durch, anders, leer und fehlend nicht', () => {
    const model = schreibModell('view: table\nquery: tag');
    const neu = serializePerspectiveEvents(model);
    expect(anzeigeGewahrt(model, neu)).toBe(true);
    expect(anzeigeGewahrt(model, neu.replace('query: tag', 'query: anders'))).toBe(false);
    expect(anzeigeGewahrt(model, neu.replace('query: tag', 'query:'))).toBe(false);
    expect(anzeigeGewahrt(model, 'view: table')).toBe(false);
    // Ohne Abfrage darf auch keine hinzukommen.
    const ohne = schreibModell('view: table');
    expect(anzeigeGewahrt(ohne, 'view: table\nquery:')).toBe(false);
  });

  it('Filter: Die Pflege des Blocks geht durch, der Kommentar bleibt verborgen', () => {
    const steuer = `${M}Notiz${M} filter: N := text=a`;
    seite([
      steuer,
      '| 2026-01-05 | | Erster | | | | | | |',
      '| 2026-04-01 | | Vierter | | | | | | |',
    ]);
    maus(zeile('Vierter').querySelector('.pev-dup-btn'));
    expect(schritte).toBe(1);
    expect(quelltext()).toContain(steuer);
    expect(folge().filter((z) => z === 'Vierter')).toHaveLength(2);
    expect(wurzel.textContent).not.toContain('Notiz');
    // Gegenprobe an der Sperre: Fehlt der Filter der Anzeige danach, weist sie ab.
    const model = schreibModell(quelltext().split('\n').slice(1, -2).join('\n'));
    const neu = serializePerspectiveEvents(model);
    expect(anzeigeGewahrt(model, neu)).toBe(true);
    expect(anzeigeGewahrt(model, neu.replace('text=a', 'text=b'))).toBe(false);
    expect(anzeigeGewahrt(model, neu.replace(steuer, `${M}Notiz${M}`))).toBe(false);
  });
});

// Zweitblick Runde 7: zwei Wege der Verknüpfungen, an denen die Meldung fehlte
// oder ungeprüft war.
describe('Verknüpfen an einer Zeile ohne Eintrag im Dokument (4T-003353, AK3)', () => {
  it('das bisherige Auswahlfenster meldet, statt sich still zu schließen', () => {
    schalter({ links: true });
    seite([
      `${M}x${M} | 2026-01-01 | | Verschoben | | | | | | |`,
      '| 2026-04-01 | | Vierter | | | | | | |',
    ]);
    maus(zeile('Verschoben').querySelector('.pev-link-btn'));
    expect(statusbarHint.textContent).toBe(NICHT_GEFUNDEN);
    expect(document.querySelector('.pev-link-popup')).toBeNull();
    expect(schritte).toBe(0);
  });

  it('die Knöpfe der Bearbeitungszeile melden, wenn der Eintrag inzwischen fehlt', () => {
    seite(['| 2026-01-05 | | Erster | | | | | | |', '| 2026-04-01 | | Vierter | | | | | | |']);
    bearbeite('Vierter');
    // Das Dokument verliert die Zeile, während die Bearbeitungszeile offen ist.
    const ohne = quelltext().replace('| 2026-04-01 | | Vierter | | | | | | |\n', '');
    paneEditors[0].state = EditorState.create({ doc: ohne });
    maus(knopf('predecessor', 'add'));
    expect(statusbarHint.textContent).toBe(NICHT_GEFUNDEN);
    expect(dialog()).toBeNull();
    expect(schritte).toBe(0);
  });
});

// Sicherheits-Nachblick Runde 5: Eine Steuer-Zeile, die in einem mehrzeiligen
// Kommentar beginnt, der mitten in ihr schließt. Der Leser des Arbeitsstands
// nimmt die ganze Zeile als Steuer-Zeile, die Anzeige nur ihren Rest hinter
// dem Marker. Der Schreiber setzt Steuer-Zeilen nach oben und damit vor den
// Kommentar.
describe('Steuer-Zeile, die in einem Kommentar beginnt (4T-003353, AK2)', () => {
  const unveraendertMitMeldung = (vorher) => {
    expect(schritte).toBe(0);
    expect(quelltext()).toBe(vorher);
    expect(statusbarHint.textContent).toBe(NICHT_GEFUNDEN);
    expect(wurzel.textContent).not.toContain('Verdeckt');
    expect(filterAuswahl()).not.toContain('Verdeckt');
  };

  it('Filter im Kommentar: Der Wechsel der Ansicht legt ihn nicht offen', () => {
    seite([M, `filter: Verdeckt := text=g1 ${M} view: table`]);
    const vorher = quelltext();
    expect(wurzel.textContent).not.toContain('Verdeckt');
    maus(wurzel.querySelector('.pev-viewbtn[data-ev-viewbtn="month"]'));
    unveraendertMitMeldung(vorher);
  });

  it('Filter im Kommentar vor einem Eintrag: Anlegen legt ihn nicht offen und verbirgt nichts', () => {
    seite([M, `filter: Verdeckt := text=g1 ${M} | 2026-01-01 | | Gezeigt | | | | | | |`]);
    const vorher = quelltext();
    expect(zeile('Gezeigt')).toBeTruthy();
    setze('.pev-form-text', 'Neu');
    setze('input.pev-form-date', '2026-05-10');
    maus(wurzel.querySelector('.pev-add-btn'));
    unveraendertMitMeldung(vorher);
    expect(zeile('Gezeigt')).toBeTruthy();
  });

  it('Ansicht im Kommentar vor einem Eintrag: Der Wechsel der Ansicht löscht den Eintrag nicht', () => {
    seite([M, `view: timeline ${M} | 2026-01-01 | | Gezeigt | | | | | | |`]);
    const vorher = quelltext();
    expect(zeile('Gezeigt')).toBeTruthy();
    maus(wurzel.querySelector('.pev-viewbtn[data-ev-viewbtn="month"]'));
    unveraendertMitMeldung(vorher);
    expect(zeile('Gezeigt')).toBeTruthy();
  });

  it('an der Sperre: Ein vorher verdeckter Filter darf danach nicht dastehen', () => {
    const model = schreibModell(`${M}\nfilter: Verdeckt := text=g1 ${M} view: table`);
    model.view = 'month';
    expect(anzeigeGewahrt(model, serializePerspectiveEvents(model))).toBe(false);
    // Bleibt der Filter verdeckt, ist die Ansicht allein kein Grund zur Abweisung.
    expect(anzeigeGewahrt(model, `view: month\n${M}\nfilter: Verdeckt := text=g1 ${M}`)).toBe(true);
  });

  it('Gegenprobe: Ein Filter mit Kommentar am Zeilenende bleibt pflegbar', () => {
    const steuer = `filter: Offen := text=a ${M}Notiz${M}`;
    seite([steuer, '| 2026-01-05 | | Erster | | | | | | |']);
    // Ein offen stehender Filter steht in der Auswahl der Filter-Leiste.
    expect(filterAuswahl()).toContain('Offen');
    maus(wurzel.querySelector('.pev-viewbtn[data-ev-viewbtn="month"]'));
    expect(schritte).toBe(1);
    expect(quelltext()).toContain(steuer);
    expect(quelltext()).toContain('view: month');
    expect(wurzel.textContent).not.toContain('Notiz');
  });
});

describe('Funde der Zufalls-Prüfung am Rand der Sperre (4T-003353)', () => {
  it('Filter mit Schalter und Kommentar am Zeilenende: Die Zeile bleibt im Wortlaut', () => {
    const steuer = `filter: Offen := text=a; notes=x ${M}Notiz${M}`;
    seite([steuer, '| 2026-01-05 | | Erster | | | | | | |']);
    maus(wurzel.querySelector('.pev-viewbtn[data-ev-viewbtn="month"]'));
    expect(schritte).toBe(1);
    expect(quelltext()).toContain(steuer);
    expect(quelltext()).toContain('view: month');
    expect(wurzel.textContent).not.toContain('Notiz');
  });

  it('an Leser und Schreiber: Nur der roh gelesene Filter trägt seine Zeile', () => {
    const steuer = `filter: Offen := text=a; notes=x ${M}Notiz${M}`;
    const roh = parsePerspectiveEvents(steuer, { wortgetreu: new Set() });
    expect(serializePerspectiveEvents(roh)).toBe(steuer);
    const gewohnt = parsePerspectiveEvents('filter: Offen := notes=x;   text=a');
    expect(gewohnt.savedFilters[0].zeile).toBeUndefined();
    expect(serializePerspectiveEvents(gewohnt)).toBe('filter: Offen := text=a; notes=x');
  });

  it('Block mit Leerzeile am Schluss: Die Pflege findet ihn und schreibt', () => {
    seite(['view: table', '| 2026-01-05 | | Erster | | | | | | |', '']);
    maus(wurzel.querySelector('.pev-viewbtn[data-ev-viewbtn="month"]'));
    expect(schritte).toBe(1);
    expect(statusbarHint.textContent).not.toBe(NICHT_GEFUNDEN);
    expect(quelltext()).toContain('view: month');
    expect(quelltext()).toContain('Erster');
  });

  // Nachtrag zum Review-Blick (Antwort 124 der Steuerung): Zwei Blöcke, die
  // sich nur in der Leerzeile am Schluss unterscheiden, gelten beim Vergleich
  // als gleich. Getroffen wird trotzdem der bediente, weil zuerst der Platz
  // im Dokument zählt; der Text außerhalb des Blocks bleibt, wie er ist.
  for (const [name, platz] of [
    ['der zweite, mit Leerzeile', 1],
    ['der erste, ohne Leerzeile', 0],
  ]) {
    it(`zwei Blöcke, gleich bis auf die Leerzeile am Schluss: beschrieben wird ${name}`, () => {
      // In der Schreibweise des Schreibers, damit allein die Ansichts-Zeile wechselt.
      const eintrag = '| 2026-01-05 |   | Erster |   |   |   |   |   |   |';
      seite([
        'view: table',
        eintrag,
        '```',
        '',
        'Dazwischen',
        '',
        '```perspective-events',
        'view: table',
        eintrag,
        '',
      ]);
      const vorher = quelltext().split('\n');
      expect(vorher.length).toBe(13);
      maus(wurzel.querySelectorAll('.pev-viewbtn[data-ev-viewbtn="month"]')[platz]);
      expect(schritte).toBe(1);
      expect(statusbarHint.textContent).not.toBe(NICHT_GEFUNDEN);
      const nachher = quelltext().split('\n');
      const erwartet = [...vorher];
      if (platz === 0) erwartet[1] = 'view: month';
      else {
        erwartet[8] = 'view: month';
        // Der Schreiber lässt die Leerzeile am Schluss des beschriebenen Blocks weg.
        erwartet.splice(10, 1);
      }
      expect(nachher).toEqual(erwartet);
    });
  }
});
