// 4T-003294 (Epic 3E-000504): Die Schalter «Bisheriges Verhalten» der
// Ereignisse auf dem Weg vom Speicher bis an die Einstiege der Darstellung —
// geteilte Liste, Registry, Verteilung an die Fenster, Render-Pipeline und
// portabler Export (Story 4S-001309).
//
// Geprüft ist zweierlei: Beobachter vor den beiden Einstiegen von
// `perspective-events.js` zeigen, dass der ganze Stand ankommt, und je Ansicht
// weicht die Ausgabe mit ihren Schaltern von der Vorgabe ab. Was ein Schalter
// im Einzelnen ändert, prüfen die Fälle der jeweiligen Ansicht. Pipeline und
// Export holen ihre Einstiege beim Laden, die Beobachter stehen darum vor dem
// ersten Laden von `markdown.js`.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRequire } from 'node:module';

const cjs = createRequire(import.meta.url);

const ereignisse = cjs('../../src/shared/markdown/perspective-events.js');
const anzeige = vi.fn(ereignisse.renderPerspectiveEventsViewer);
const portabel = vi.fn(ereignisse.convertPerspectiveEventsBlockToHtml);
ereignisse.renderPerspectiveEventsViewer = anzeige;
ereignisse.convertPerspectiveEventsBlockToHtml = portabel;

const { renderMarkdown, convertMarkdownPortable } = cjs('../../src/shared/markdown/markdown.js');
const { settingsBridge } = cjs('../../src/main/preload-settings.js');
const {
  EVENTS_LEGACY_SCHALTER,
  EVENTS_LEGACY_VORGABE,
  normalisiereEventsLegacy,
  eventsLegacySchalter,
  eventsLegacySignatur,
} = cjs('../../src/shared/events/events-legacy.js');
const { extensionById } = cjs('../../src/shared/extensions/extensions.js');
const { disabledSettingsSectionIdSet } = cjs('../../src/shared/extensions/extensions-core.js');
const { createSettingsVerteilung, verteilSchluesselUnter } = cjs(
  '../../src/main/ipc/settings-verteilung.js',
);

// Reihenfolge der Tafel in Story 4S-001309; ausgeschrieben, weil die
// Schlüssel im Einstellungs-Speicher der Anwender stehen.
const SCHLUESSEL = [
  'eventsLegacy.spanDiff',
  'eventsLegacy.zeroParts',
  'eventsLegacy.leapDay',
  'eventsLegacy.timelineList',
  'eventsLegacy.dashboard',
  'eventsLegacy.calendar',
  'eventsLegacy.softEndCheck',
  'eventsLegacy.colors',
  'eventsLegacy.links',
  'eventsLegacy.gantt',
];

const hoerer = {};
const bruecke = settingsBridge({
  invoke: () => Promise.resolve(),
  on: (kanal, fn) => {
    hoerer[kanal] = fn;
  },
});

const block = (ansicht) =>
  [
    '```perspective-events',
    `view: ${ansicht}`,
    '| 2026-01-10 | 2026-02-20 | Umbau | projekt |',
    '| 2020-02-29 | | Anna | geburtstag |',
    '```',
    '',
  ].join('\n');

beforeEach(() => {
  bruecke.configureEventsLegacy(null);
  anzeige.mockClear();
  portabel.mockClear();
});

describe('Schalter «Bisheriges Verhalten»: geteilte Liste und Registry (4T-003294)', () => {
  it('zehn Schalter in der Reihenfolge der Story, alle in der Vorgabe aus', () => {
    expect(EVENTS_LEGACY_SCHALTER.map((s) => s.schluessel)).toEqual(SCHLUESSEL);
    expect(EVENTS_LEGACY_SCHALTER.every((s) => s.vorgabe === false)).toBe(true);
    expect(Object.values(EVENTS_LEGACY_VORGABE)).toEqual(Array(10).fill(false));
    expect(eventsLegacySchalter('eventsLegacy.gantt').name).toBe('gantt');
    expect(eventsLegacySchalter('eventsLegacy.fremd')).toBeNull();
  });

  it('nur ausdrückliches true schaltet ein; Fremdes fällt heraus', () => {
    const stand = normalisiereEventsLegacy({ spanDiff: 'true', zeroParts: true, fremd: true });
    expect(stand.spanDiff).toBe(false);
    expect(stand.zeroParts).toBe(true);
    expect(stand).not.toHaveProperty('fremd');
    expect(eventsLegacySignatur(stand)).toBe('0100000000');
  });

  it('die Einstellungs-Seite hängt an der Erweiterung und entfällt mit ihr', () => {
    expect(extensionById('events').settingsSections).toEqual(['events']);
    expect(disabledSettingsSectionIdSet(['events']).has('events')).toBe(true);
    expect(disabledSettingsSectionIdSet([]).has('events')).toBe(false);
  });
});

describe('Schalter «Bisheriges Verhalten»: Verteilung an die Fenster (4T-003294)', () => {
  it('meldet jeden der zehn Schlüssel an alle Fenster, ohne die Menüs neu zu bauen', () => {
    const gesendet = [];
    const fenster = (name) => ({
      isDestroyed: () => false,
      webContents: { send: (kanal, nutzlast) => gesendet.push([name, kanal, nutzlast]) },
    });
    const sender = fenster('sender');
    const applyMenuToAllWindows = vi.fn();
    const verteile = createSettingsVerteilung({
      BrowserWindow: { getAllWindows: () => [sender, fenster('anderes')] },
      getStore: () => null,
      applyMenuToAllWindows,
      updateAllCaptionColors: () => {},
      timerChecker: { reschedule: () => {} },
    });
    for (const schluessel of SCHLUESSEL) verteile(schluessel, true, sender.webContents);
    expect(gesendet).toEqual(
      SCHLUESSEL.flatMap((schluessel) => [
        ['sender', 'eventsLegacy:changed', { schluessel, wert: true }],
        ['anderes', 'eventsLegacy:changed', { schluessel, wert: true }],
      ]),
    );
    expect(applyMenuToAllWindows).not.toHaveBeenCalled();
  });

  it('eine eingelesene Einrichtung zieht alle zehn Schlüssel nach', () => {
    expect(verteilSchluesselUnter('eventsLegacy')).toEqual(SCHLUESSEL);
  });

  it('die Brücke reicht die Meldung ohne das Ereignis-Objekt weiter', () => {
    const empfangen = vi.fn();
    bruecke.onEventsLegacyChanged(empfangen);
    const meldung = { schluessel: 'eventsLegacy.links', wert: true };
    hoerer['eventsLegacy:changed']({ sender: {} }, meldung);
    expect(empfangen.mock.calls).toEqual([[meldung]]);
  });
});

describe('Schalter «Bisheriges Verhalten»: Einstiege der Darstellung (4T-003294)', () => {
  // Je Ansicht die Schalter, die ihre Ausgabe am Probe-Block ändern, unabhängig
  // vom Tag des Laufs. Die Farben (Schalter 8) stehen am Container jeder Ansicht.
  it.each([
    ['table', ['spanDiff', 'colors', 'links']],
    ['dashboard', ['dashboard', 'colors']],
    ['month', ['calendar', 'colors']],
    ['timeline', ['timelineList', 'colors']],
    ['gantt', ['gantt', 'colors']],
  ])(
    'Ansicht %s: die Block-Darstellung bekommt den laufenden Stand neben dem Stichtag und folgt ihm',
    (ansicht, wirksam) => {
      const vorher = renderMarkdown(block(ansicht), 'de');
      expect(anzeige.mock.calls[0][1].legacy).toEqual(EVENTS_LEGACY_VORGABE);

      bruecke.configureEventsLegacy({ spanDiff: true, gantt: true });
      renderMarkdown(block(ansicht), 'de');
      const optionen = anzeige.mock.calls[1][1];
      expect(optionen.legacy).toEqual({ ...EVENTS_LEGACY_VORGABE, spanDiff: true, gantt: true });
      expect(optionen.todayIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      // Jeder Schalter der Ansicht ändert für sich allein die Ausgabe.
      for (const name of wirksam) {
        bruecke.configureEventsLegacy({ [name]: true });
        expect(renderMarkdown(block(ansicht), 'de'), name).not.toBe(vorher);
      }
      // Zurückgeschaltet steht wieder die Ausgabe der Vorgabe.
      bruecke.configureEventsLegacy(null);
      expect(renderMarkdown(block(ansicht), 'de')).toBe(vorher);
    },
  );

  it('der portable Export bekommt denselben Stand', () => {
    convertMarkdownPortable(block('table'), true, 'de');
    expect(portabel.mock.calls[0][1].legacy).toEqual(EVENTS_LEGACY_VORGABE);
    bruecke.configureEventsLegacy({ leapDay: true });
    const text = convertMarkdownPortable(block('table'), true, 'de');
    expect(portabel.mock.calls[1][1].legacy.leapDay).toBe(true);
    expect(text).toContain('<table>');
  });
});
