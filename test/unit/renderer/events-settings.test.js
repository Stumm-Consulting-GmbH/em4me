// @vitest-environment jsdom
// 4T-003294 (Epic 3E-000504): Einstellungs-Seite «Ereignisse» mit den Schaltern
// «Bisheriges Verhalten» — Aufbau, Übernehmen, Meldung aus anderen Fenstern und
// das Neuzeichnen im Lesemodus und im Modus «Live» (Story 4S-001309, AK1 bis AK4).
//
// Muster: kanban-settings.test.js (api-Stub vor dem Import, Abschnitt aus der
// Registry der Seite).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import { zustandMitVollemBaum } from './syntax-baum-helfer.js';

const gemeldet = {};
window.api = new Proxy(window.api, {
  get(ziel, name) {
    if (name in ziel) return ziel[name];
    // Alle Abo-Funktionen der Verdrahtung, die der Stub nicht kennt.
    if (typeof name === 'string' && name.startsWith('on')) {
      return (fn) => {
        gemeldet[name] = fn;
      };
    }
    return undefined;
  },
});

vi.mock('../../../src/renderer/modules/views/pane-render.js', async (original) => ({
  ...(await original()),
  invalidatePaneRenderCache: vi.fn(),
  renderAllPanes: vi.fn(),
}));
vi.mock('../../../src/shared/markdown/perspective-events.js', async (original) => {
  const modul = await original();
  const beobachtet = {};
  for (const name of Object.keys(modul)) {
    if (/^buildEvents(Dashboard|Calendar|Timeline|Gantt)Html$/.test(name)) {
      beobachtet[name] = vi.fn(modul[name]);
    }
  }
  return { ...modul, ...beobachtet };
});

const { EVENTS_LEGACY_SCHALTER, EVENTS_LEGACY_VORGABE } =
  await import('../../../src/shared/events/events-legacy.js');
const settingsPage = await import('../../../src/renderer/modules/settings/settings-page.js');
await import('../../../src/renderer/modules/settings/events-settings.js');
const { eventsLegacyStand, uebernimmEventsLegacy, ladeEventsLegacy } =
  await import('../../../src/renderer/modules/events/events-legacy-schalter.js');
const { applyExtensionsState, resetExtensionStateForTests } =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');

const NAMEN = EVENTS_LEGACY_SCHALTER.map((s) => s.name);
const abschnitt = () => settingsPage.settingsSections().find((s) => s.id === 'events');

function zeichne(draft = {}) {
  const container = document.createElement('div');
  abschnitt().render(container, draft);
  return { container, draft, felder: [...container.querySelectorAll('input')] };
}

function schalte(feld, wert) {
  feld.checked = wert;
  feld.dispatchEvent(new window.Event('change'));
}

let wechsel;
const zaehle = () => {
  wechsel += 1;
};

beforeEach(() => {
  uebernimmEventsLegacy(EVENTS_LEGACY_VORGABE);
  window.api.setSetting = vi.fn(async () => {});
  window.api.configureEventsLegacy = vi.fn();
  wechsel = 0;
  document.addEventListener('scg:events-legacy-changed', zaehle);
});
afterEach(() => {
  document.removeEventListener('scg:events-legacy-changed', zaehle);
  resetExtensionStateForTests();
});

describe('Einstellungs-Seite «Ereignisse» (4T-003294)', () => {
  it('zeigt unter «Bisheriges Verhalten» zehn Schalter in fester Reihenfolge, alle aus', () => {
    expect(abschnitt().titleKey).toBe('settings.events.title');
    const { container, felder } = zeichne();
    expect(container.querySelector('h4').textContent).toBe('settings.events.legacy.group');
    expect(container.querySelector('.settings-hint').textContent).toBe(
      'settings.events.legacy.hint',
    );
    const zeilen = [...container.querySelectorAll('.settings-row')];
    expect(zeilen.map((z) => z.querySelector('label').textContent)).toEqual(
      NAMEN.map((name) => `settings.events.legacy.${name}`),
    );
    expect(felder).toHaveLength(10);
    expect(felder.every((f) => f.type === 'checkbox' && !f.checked)).toBe(true);
  });

  it('fehlt bei ausgeschalteter Erweiterung «Ereignisse» und kehrt mit ihr zurück', async () => {
    await applyExtensionsState(['events'], { persist: false });
    expect(abschnitt()).toBeUndefined();
    await applyExtensionsState([], { persist: false });
    expect(abschnitt()).toBeTruthy();
  });

  it('Übernehmen schreibt nur Geändertes, meldet einmal und versorgt die Pipeline', async () => {
    const { draft, felder } = zeichne();
    expect(abschnitt().dirty(draft)).toBe(false);
    schalte(felder[0], true);
    schalte(felder[9], true);
    expect(abschnitt().dirty(draft)).toBe(true);
    // Der Entwurf wirkt erst mit dem Übernehmen.
    expect(eventsLegacyStand().spanDiff).toBe(false);

    await abschnitt().apply(draft);
    const erwartet = { ...EVENTS_LEGACY_VORGABE, spanDiff: true, gantt: true };
    expect(eventsLegacyStand()).toEqual(erwartet);
    expect(window.api.setSetting.mock.calls).toEqual([
      ['eventsLegacy.spanDiff', true],
      ['eventsLegacy.gantt', true],
    ]);
    expect(window.api.configureEventsLegacy.mock.calls).toEqual([[erwartet]]);
    expect(wechsel).toBe(1);
    expect(abschnitt().dirty(draft)).toBe(false);
  });

  it('scheitert das Speichern, gilt im Fenster nur das Gespeicherte und die Seite bleibt geändert', async () => {
    const { draft, felder } = zeichne();
    schalte(felder[0], true);
    schalte(felder[9], true);
    window.api.setSetting = vi.fn(async (schluessel) => {
      if (schluessel === 'eventsLegacy.gantt') throw new Error('kein Speicher');
    });
    await expect(abschnitt().apply(draft)).rejects.toThrow('kein Speicher');
    expect(eventsLegacyStand()).toEqual({ ...EVENTS_LEGACY_VORGABE, spanDiff: true });
    expect(window.api.configureEventsLegacy).toHaveBeenLastCalledWith(eventsLegacyStand());
    expect(abschnitt().dirty(draft)).toBe(true);
  });

  it('ohne Aufbau der Seite ist nichts geändert und Übernehmen schreibt nichts', async () => {
    expect(abschnitt().dirty({})).toBe(false);
    await abschnitt().apply({});
    expect(window.api.setSetting).not.toHaveBeenCalled();
    expect(wechsel).toBe(0);
  });
});

describe('Stand der Schalter im Fenster (4T-003294)', () => {
  it('lädt die gespeicherten Werte und übernimmt Meldungen anderer Fenster', async () => {
    window.api.getSetting = vi.fn(async (schluessel) =>
      schluessel === 'eventsLegacy.calendar' ? true : undefined,
    );
    await ladeEventsLegacy();
    expect(window.api.getSetting).toHaveBeenCalledTimes(10);
    expect(eventsLegacyStand()).toEqual({ ...EVENTS_LEGACY_VORGABE, calendar: true });
    expect(wechsel).toBe(1);

    gemeldet.onEventsLegacyChanged({ schluessel: 'eventsLegacy.calendar', wert: false });
    expect(eventsLegacyStand().calendar).toBe(false);
    expect(wechsel).toBe(2);
    // Rückmeldung an das auslösende Fenster und Fremdes bleiben ohne Wirkung.
    gemeldet.onEventsLegacyChanged({ schluessel: 'eventsLegacy.calendar', wert: false });
    gemeldet.onEventsLegacyChanged({ schluessel: 'eventsLegacy.fremd', wert: true });
    expect(wechsel).toBe(2);
  });

  it('eine fehlgeschlagene Abfrage lässt den Schalter auf der Vorgabe', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bisher = window.api.getSetting;
    window.api.getSetting = vi.fn(async () => {
      throw new Error('kein Speicher');
    });
    try {
      await ladeEventsLegacy();
      expect(eventsLegacyStand()).toEqual(EVENTS_LEGACY_VORGABE);
      expect(warnung).toHaveBeenCalledTimes(10);
    } finally {
      window.api.getSetting = bisher;
      warnung.mockRestore();
    }
  });
});

describe('Neuzeichnen nach dem Umschalten (4T-003294)', () => {
  it('Lesemodus: verwirft den Zwischenspeicher und zeichnet alle Bereiche, erst nach dem Start', async () => {
    const { invalidatePaneRenderCache, renderAllPanes } =
      await import('../../../src/renderer/modules/views/pane-render.js');
    const { registerSettingsBroadcasts } =
      await import('../../../src/renderer/modules/app/app-settings-broadcasts.js');
    let fertig = false;
    registerSettingsBroadcasts({ initDone: () => fertig });
    renderAllPanes.mockClear();
    invalidatePaneRenderCache.mockClear();
    uebernimmEventsLegacy({ colors: true });
    expect(renderAllPanes).not.toHaveBeenCalled();
    fertig = true;
    uebernimmEventsLegacy({ colors: false });
    expect(invalidatePaneRenderCache).toHaveBeenCalledTimes(1);
    expect(renderAllPanes).toHaveBeenCalledTimes(1);
  });

  it('eine offene Zeilen-Bearbeitung hält das Neuzeichnen auf, bis sie endet', () => {
    vi.useFakeTimers();
    const tabelle = document.createElement('table');
    tabelle.innerHTML =
      '<tbody><tr class="pev-editing"><td><input value="Eingabe"></td></tr></tbody>';
    document.body.appendChild(tabelle);
    try {
      uebernimmEventsLegacy({ colors: true });
      // Der Stand gilt sofort, gezeichnet wird noch nicht.
      expect(eventsLegacyStand().colors).toBe(true);
      expect(window.api.configureEventsLegacy).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(2000);
      expect(wechsel).toBe(0);
      // Ein zweiter Wechsel während des Wartens ergibt am Ende eine Meldung.
      uebernimmEventsLegacy({ links: true });
      tabelle.remove();
      vi.advanceTimersByTime(400);
      expect(wechsel).toBe(1);
      vi.advanceTimersByTime(2000);
      expect(wechsel).toBe(1);
    } finally {
      tabelle.remove();
      vi.useRealTimers();
    }
  });

  it('Modus «Live»: baut neu, und der Schlüssel des Ereignis-Widgets trägt den Stand', async () => {
    const { EditorState } = await import('@codemirror/state');
    const { markdown } = await import('@codemirror/lang-markdown');
    const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
    const { liveRebuildEffect } = await import('../../../src/renderer/modules/live/live-shared.js');
    await import('../../../src/renderer/modules/live/live-interaction.js');
    const { buildBlockWidgetValue } =
      await import('../../../src/renderer/modules/live/live-block-field.js');
    const state = zustandMitVollemBaum(
      EditorState.create({
        doc: 'Text\n\n```perspective-events\n| 2026-01-10 | | projekt | Umbau |\n```\n',
        extensions: [markdown()],
      }),
    );
    const schluessel = () => {
      const aus = [];
      const wert = buildBlockWidgetValue(state);
      wert.deco.between(0, state.doc.length, (_v, _b, d) => {
        aus.push(d.spec.widget.cacheKey);
      });
      return aus;
    };
    const vorher = schluessel();
    expect(vorher).toHaveLength(1);
    expect(vorher[0]).toContain('perspective-events:');

    const dispatch = vi.fn();
    paneEditors[0] = { dispatch };
    try {
      uebernimmEventsLegacy({ timelineList: true });
    } finally {
      paneEditors.length = 0;
    }
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][0].effects.is(liveRebuildEffect)).toBe(true);
    expect(schluessel()).not.toEqual(vorher);
    uebernimmEventsLegacy({ timelineList: false });
    expect(schluessel()).toEqual(vorher);
  });

  it.each([
    ['dashboard', 'buildEventsDashboardHtml'],
    ['month', 'buildEventsCalendarHtml'],
    ['week', 'buildEventsCalendarHtml'],
    ['timeline', 'buildEventsTimelineHtml'],
    ['gantt', 'buildEventsGanttHtml'],
  ])('Ansicht %s: der Aufbau im Fenster bekommt den Stand', async (ansicht, bau) => {
    const zeichner = await import('../../../src/shared/markdown/perspective-events.js');
    const { switchView } =
      await import('../../../src/renderer/modules/events/events-view-state.js');
    const container = document.createElement('div');
    container.className = 'perspective-events';
    container.dataset.evToday = '2026-06-15';
    container.dataset.evSource = '| 2026-01-10 | | projekt | Umbau |\n';
    container.innerHTML = '<div class="pev-display" data-ev-display="table"></div>';
    uebernimmEventsLegacy({ links: true });
    zeichner[bau].mockClear();
    switchView({ container, tab: {}, evIndex: 0, editable: false, aggregation: false }, ansicht);
    expect(zeichner[bau]).toHaveBeenCalledTimes(1);
    expect(zeichner[bau].mock.calls[0][2].legacy).toEqual({
      ...EVENTS_LEGACY_VORGABE,
      links: true,
    });
    expect(container.querySelector('.pev-display').dataset.evDisplay).toBe(ansicht);
  });
});
