// @vitest-environment jsdom
// 4T-003293 (Story 4S-000375, AK1, AK4 und AK7; Story 4S-001309, Schalter 10):
// Die Gantt-Ansicht zeigt einen vergangenen Eintrag ohne Ende als offenen
// Balken bis heute, einen Eintrag ohne Ende ab heute als Raute und
// Wiederkehrende an ihrem Ursprungs-Datum; die Achse reicht mindestens bis
// heute. Schalter 10 bringt Raute und nächstes Vorkommen zurück.
//
// Rechnung und Darstellung mit festem Stichtag als reine Funktionen, Klick und
// HTML-Export am Bedienweg mit dem Markup der echten Pipeline (Muster
// ereignisse-kalender.test.js).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { EditorState } from '@codemirror/state';
import {
  EVENTS_LEGACY_VORGABE,
  normalisiereEventsLegacy,
} from '../../../src/shared/events/events-legacy.js';
import { ganttRows, ganttAxis, ganttOffsets } from '../../../src/shared/events/events-views.js';
import { parsePerspectiveEvents } from '../../../src/shared/events/events-fence.js';
import {
  buildEventsGanttHtml,
  PORTABLE_EVENT_LABEL_KEYS,
} from '../../../src/shared/markdown/perspective-events.js';

global.fetch = async () => ({ ok: true, json: async () => de });

let neuAufbauen = () => {};
vi.mock('../../../src/renderer/modules/views/pane-render.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderPaneContent: () => neuAufbauen(),
}));

const { loadTranslations, applyTranslations } = await import('../../../src/renderer/i18n.js');
const { bindPerspectiveEventsEditor } =
  await import('../../../src/renderer/modules/events/events-editor.js');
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

const { configureEventsLegacy } = createRequire(import.meta.url)(
  '../../../src/shared/markdown/events-legacy-stand.js',
);
window.api.configureEventsLegacy = configureEventsLegacy;

const HEUTE = '2026-12-21';
const BISHER = normalisiereEventsLegacy({ gantt: true });

// Die vier Einträge der manuellen Prüf-Zeile, dazu ein Ende vor dem Beginn,
// ein Eintrag am Stichtag und ein Text mit Markup. Spalten: Zeitpunkt, Ende,
// Text, Kategorie, Notizen, jährlich, Kennung, Vorgänger, Nachfolger.
const ZEILEN = [
  '| 1930-05-02 | | Eva Geburt | geburtstag | | x | | | |',
  '| 1994-05-04 | | Brigitte | projekt | | | e1 | | e2 |',
  '| 1927-05-17 | 2019-09-13 | Melitta | todestag | | | | | |',
  '| 2032-01-01 | | Zukunft | termin | | | e2 | e1 | |',
  '| 2020-03-01 | 2020-02-01 | Rückwärts | projekt | | | | | |',
  `| ${HEUTE} | | Heute fällig | termin | | | | | |`,
  '| 2001-01-01 | | <b>fett</b> | | | | | | |',
];
const model = parsePerspectiveEvents(ZEILEN.join('\n'));
const alle = model.entries.map((_, i) => i);
const LABELS = {
  'events.gantt.recurring': 'Wiederkehr: nächstes Vorkommen',
  'events.gantt.recurringOrigin': 'Jährlich wiederkehrend, am Ursprungs-Datum',
  'events.gantt.since': 'seit {date}',
  'calendar.today': 'Heute',
};
const L = (key) => LABELS[key] ?? key;
const zeile = (rows, index) => rows.find((r) => r.index === index);
const gantt = (legacy = EVENTS_LEGACY_VORGABE, indices = alle, todayIso = HEUTE) =>
  buildEventsGanttHtml(model, indices, { todayIso, L, lang: 'de', legacy });
const chip = (html, index) =>
  (html.match(new RegExp(`<button[^>]*data-ev-jump="${index}"[^>]*>`)) || [''])[0];
const zahl = (text, muster) => Number((text.match(muster) || [])[1]);

describe('Zeilen der Gantt-Ansicht (4T-003293, AK1 und AK2)', () => {
  const rows = ganttRows(model.entries, alle, HEUTE);

  it('zeigt einen vergangenen Eintrag ohne Ende als offenen Balken bis heute', () => {
    expect(zeile(rows, 1)).toMatchObject({
      startIso: '1994-05-04',
      endIso: HEUTE,
      kind: 'bar',
      open: true,
    });
  });

  it('lässt einen Eintrag ohne Ende ab heute eine Raute', () => {
    expect(zeile(rows, 3)).toMatchObject({ endIso: null, kind: 'point', open: false });
    expect(zeile(rows, 5)).toMatchObject({ startIso: HEUTE, kind: 'point', open: false });
  });

  it('zeichnet einen Eintrag mit Ende als geschlossenen Balken', () => {
    expect(zeile(rows, 2)).toMatchObject({
      startIso: '1927-05-17',
      endIso: '2019-09-13',
      kind: 'bar',
      open: false,
    });
  });

  it('zählt ein Ende vor dem Beginn wie kein Ende', () => {
    expect(zeile(rows, 4)).toMatchObject({ endIso: HEUTE, kind: 'bar', open: true });
  });

  it('stellt Wiederkehrende an ihr Ursprungs-Datum und kennzeichnet sie', () => {
    expect(zeile(rows, 0)).toMatchObject({
      startIso: '1930-05-02',
      endIso: HEUTE,
      open: true,
      recurring: true,
      shifted: false,
      years: 0,
    });
    expect(zeile(rows, 1).recurring).toBe(false);
  });
});

describe('Achse und Positionen (4T-003293)', () => {
  it('reicht mit Stichtag mindestens bis heute', () => {
    const vergangen = [{ index: 0, startIso: '2026-12-01', endIso: '2026-12-10' }];
    expect(ganttAxis(vergangen).toIso).toBe('2026-12-10');
    expect(ganttAxis(vergangen, HEUTE)).toMatchObject({
      unit: 'day',
      fromIso: '2026-12-01',
      toIso: HEUTE,
    });
    // Liegt der letzte Eintrag hinter heute, bleibt die Achse, wie sie ist.
    const kuenftig = [{ index: 0, startIso: '2026-12-01', endIso: '2027-01-05' }];
    expect(ganttAxis(kuenftig, HEUTE).toIso).toBe(ganttAxis(kuenftig).toIso);
  });

  it('lässt den offenen Balken an der Heute-Linie enden', () => {
    const axis = ganttAxis([{ index: 0, startIso: '2026-12-12', endIso: HEUTE }], HEUTE);
    expect(axis.totalDays).toBe(10);
    // Die Heute-Linie steht in der Mitte des Stichtags: 95 Prozent.
    expect(ganttOffsets(axis, '2026-12-12', HEUTE, { open: true })).toEqual({
      leftPct: 0,
      widthPct: 95,
    });
    expect(ganttOffsets(axis, '2026-12-12', HEUTE)).toEqual({ leftPct: 0, widthPct: 100 });
  });
});

describe('Darstellung des offenen Balkens (4T-003293, AK3)', () => {
  const html = gantt();

  it('unterscheidet den offenen vom geschlossenen Balken und nennt «seit»', () => {
    expect(chip(html, 1)).toContain(
      'class="pev-event-chip pev-chip-gantt-bar pev-chip-gantt-open" data-ev-cat="projekt"',
    );
    expect(chip(html, 1)).toContain('title="Brigitte · seit 1994-05-04"');
    expect(chip(html, 2)).toContain('class="pev-event-chip pev-chip-gantt-bar" data-ev-cat');
    expect(chip(html, 2)).toContain('title="Melitta · 1927-05-17 – 2019-09-13"');
    expect(chip(html, 3)).toContain('pev-chip-gantt-point');
    expect(chip(html, 3)).not.toContain('pev-chip-gantt-open');
  });

  it('kennzeichnet den Wiederkehrenden am Ursprungs-Datum', () => {
    expect(chip(html, 0)).toContain('title="Eva Geburt · seit 1930-05-02"');
    expect(html).toContain('title="Jährlich wiederkehrend, am Ursprungs-Datum">↻');
    expect(html).not.toContain('Wiederkehr: nächstes Vorkommen');
  });

  it('springt per Klick-Ziel zur Zeile und verbindet die Linie an der Heute-Linie', () => {
    expect(chip(html, 1)).toContain('data-ev-jump="1"');
    const heute = zahl(html, /class="pev-gantt-today" x1="([\d.]+)%"/);
    const linie = zahl(html, /class="pev-gantt-link" x1="([\d.]+)%"/);
    expect(heute).toBeGreaterThan(0);
    // Vorgänger ist der offene Balken: Die Linie setzt an seinem Ende an.
    expect(linie).toBeCloseTo(heute, 3);
  });

  it('escapet den Text aus dem Dokument im Hinweistext', () => {
    expect(chip(html, 6)).toContain('title="&lt;b&gt;fett&lt;/b&gt; · seit 2001-01-01"');
    expect(html).not.toContain('<b>fett</b>');
  });

  it('führt die neuen Texte in der Label-Liste der Pipeline', () => {
    expect(PORTABLE_EVENT_LABEL_KEYS).toContain('events.gantt.recurringOrigin');
    expect(PORTABLE_EVENT_LABEL_KEYS).toContain('events.gantt.since');
    expect(de['events.gantt.since']).toBe('seit {date}');
  });

  it('endet im Stilblatt ohne Abrundung rechts und mit Verlauf ins Transparente', () => {
    const css = readFileSync('src/renderer/styles/ereignis-ansichten.css', 'utf8');
    const regel = css.match(/\.pev-chip-gantt-bar\.pev-chip-gantt-open \{([^}]*)\}/);
    expect(regel).not.toBeNull();
    expect(regel[1]).toContain('border-radius: 0.25em 0 0 0.25em;');
    expect(regel[1]).toContain('mask-image: linear-gradient(to left, transparent');
  });
});

describe('Schalter 10, bisherige Gantt-Ansicht (4T-003293, AK4)', () => {
  it('bringt Raute und nächstes Vorkommen zurück', () => {
    const rows = ganttRows(model.entries, alle, HEUTE, BISHER);
    expect(zeile(rows, 1)).toMatchObject({ endIso: null, kind: 'point', open: false });
    expect(zeile(rows, 4)).toMatchObject({ endIso: null, kind: 'point' });
    expect(zeile(rows, 0)).toMatchObject({
      startIso: '2027-05-02',
      kind: 'point',
      shifted: true,
      recurring: true,
    });
    const html = gantt(BISHER);
    expect(html).not.toContain('pev-chip-gantt-open');
    expect(html).toContain('title="Wiederkehr: nächstes Vorkommen">↻');
  });

  it('lässt die Achse wie bisher mit dem letzten Eintrag enden', () => {
    const eng = [2];
    expect(gantt(BISHER, eng)).not.toContain('pev-gantt-today');
    expect(gantt(EVENTS_LEGACY_VORGABE, eng)).toContain('pev-gantt-today');
  });
});

// --- Bedienweg: Klick und HTML-Export --------------------------------------------------

let wurzel;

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

function seite() {
  const quelle = ['```perspective-events', 'view: gantt', ...ZEILEN, '```', ''].join('\n');
  state.panes[0].tabs = [{ path: 'C:/Bereich/Familie.md', viewMode: 'rendered' }];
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

const offen = () => wurzel.querySelectorAll('.pev-chip-gantt-open');
const gezeigt = () => wurzel.querySelector('.pev-display').dataset.evDisplay;

beforeEach(async () => {
  await loadTranslations('de');
  paneEditors.length = 0;
  schalter({});
  vi.stubGlobal('requestAnimationFrame', (cb) => {
    cb(0);
    return 0;
  });
  Element.prototype.scrollIntoView = function () {};
});

afterEach(() => {
  if (wurzel) wurzel.remove();
  wurzel = null;
  neuAufbauen = () => {};
  schalter({});
  vi.unstubAllGlobals();
  delete Element.prototype.scrollIntoView;
});

describe('Gantt am Bedienweg (4T-003293, AK3 und AK4)', () => {
  it('springt per Klick auf den offenen Balken zur Tabellen-Zeile', () => {
    seite();
    expect(gezeigt()).toBe('gantt');
    expect(offen()).toHaveLength(4);
    const balken = wurzel.querySelector('.pev-chip-gantt-open[data-ev-jump="1"]');
    expect(balken.getAttribute('title')).toBe('Brigitte · seit 1994-05-04');
    balken.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(gezeigt()).toBe('table');
    expect(wurzel.querySelector('tr[data-ev-row="1"]').classList.contains('pev-jump-flash')).toBe(
      true,
    );
  });

  it('zeigt im HTML-Export dieselbe Darstellung statisch', async () => {
    seite();
    const { html } = await erfasseHtmlExport({
      quelle: wurzel.querySelector('.markdown-body'),
      alsElement: false,
      titel: 'Familie',
    });
    expect(html).toContain('pev-chip-gantt-open');
    expect(html).toContain('title="Brigitte · seit 1994-05-04"');
    expect(html).toMatch(/pev-chip-gantt-open" data-ev-cat="projekt" style="left: [\d.]+%; width/);
    expect(html).not.toContain('pev-switcher');
  });

  it('zeigt mit Schalter 10 Rauten statt offener Balken', () => {
    schalter({ gantt: true });
    seite();
    expect(offen()).toHaveLength(0);
    expect(wurzel.querySelector('.pev-chip-gantt-point[data-ev-jump="1"]')).not.toBeNull();
  });
});
