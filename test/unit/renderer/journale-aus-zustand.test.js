// @vitest-environment jsdom
// 4T-002893 (Epic 3E-000454, Stories 4S-000347 und 4S-000986): Bei
// ausgeschalteter Erweiterung «Journale» ist das Kalender-Panel weder über den
// Statusbar-Knopf noch über das Ansichtsmenü erreichbar, ein offenes Panel
// schließt sich beim Abschalten, und das Karten-Datum der Kanban-Tafel führt
// zu keiner Tagesnotiz. Gegenprobe jeweils mit eingeschalteter Erweiterung.
//
// Gemessen wird am echten Panel-Zugangs-Modell, an der echten Erweiterungs-
// Registry und an den echten Modulen `calendar/calendar-panel.js` und
// `calendar/journals.js`; nachgestellt sind nur die Nachbarn, die am ganzen
// Fenster hängen (Erweiterungs-Zustand, Seitenleiste, Reiter, IPC-Brücke).
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({
  aktiv: { journals: true },
  hooks: new Map(),
  panels: new Map(),
  openInPane: vi.fn(async () => 0),
  state: {
    activePaneIndex: 0,
    panes: [{ tabs: [{}] }],
    // Form wie in app-state.js.
    calendar: {
      visibleByPane: [false, false],
      monthByPane: [null, null],
      filterByPane: ['all', 'all'],
      loadTokens: [0, 0],
    },
  },
  els: [],
}));

vi.mock('../../../src/renderer/i18n.js', () => ({ t: (key) => key, intlLocale: () => 'de' }));
vi.mock('../../../src/renderer/modules/extensions/extension-lifecycle.js', () => ({
  isExtensionActive: (id) => h.aktiv[id] !== false,
  attachExtensionRuntime: (id, hooks) => h.hooks.set(id, hooks),
}));
vi.mock('../../../src/renderer/modules/sidebar-layout.js', () => ({
  registerSidebarPanel: (def) => h.panels.set(def.id, def),
  ensurePanelTabActive: async () => {},
}));
vi.mock('../../../src/renderer/modules/panels/panels.js', () => ({
  applySidebarVisibility: () => {},
}));
vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  isAllEmpty: () => false,
  persistSetting: async () => {},
  showStatusbarHint: vi.fn(),
  updateEmptyState: () => {},
}));
vi.mock('../../../src/renderer/modules/app/app-state.js', () => ({
  state: h.state,
  getPaneEls: (p) => h.els[p] || null,
}));
vi.mock('../../../src/renderer/modules/tabs/tabs.js', () => ({
  openInPane: h.openInPane,
  reportMenuStateNow: () => {},
}));
vi.mock('../../../src/renderer/modules/tabs/tab-ersetzen.js', () => ({
  reiterFuerPfad: () => null,
  ersetzeTabDurchDatei: vi.fn(),
}));
vi.mock('../../../src/renderer/modules/templates.js', () => ({
  collectAnswers: vi.fn(),
  jumpToOffsetInActiveTab: vi.fn(),
  showTemplateError: vi.fn(),
  showTemplateSelectDialog: vi.fn(),
  templateDocumentContext: () => ({}),
}));
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showNameInputDialog: vi.fn(),
}));

const api = {
  getSetting: vi.fn(async () => false),
  journalsGetConfig: vi.fn(),
  journalsStatEntry: vi.fn(),
  journalsCreateEntry: vi.fn(),
  journalsUebertrageAufgaben: vi.fn(),
  templatesRead: vi.fn(),
};
vi.mock('../../../src/renderer/modules/app/api.js', () => ({ api }));

const { panelAccessById } = await import('../../../src/shared/panel-access.js');
const { extensionById } = await import('../../../src/shared/extensions/extensions.js');
const { disabledCommandIdSet } = await import('../../../src/shared/extensions/extensions-core.js');
const { initCalendarPanel, applyCalendarVisibility } =
  await import('../../../src/renderer/modules/calendar/calendar-panel.js');
const { tagesJournaleStill, oeffneTagesnotiz } =
  await import('../../../src/renderer/modules/calendar/journals.js');

const TAG = {
  id: 'tag',
  name: 'Tagebuch',
  shelf: null,
  granularity: 'day',
  folderPattern: 'Journal',
  namePattern: '{{date}}',
  template: null,
};

// Elemente einer Spalte wie in `getPaneEls` (app-state.js).
function spalte() {
  const el = (tag) => document.createElement(tag);
  return {
    calendarSection: el('section'),
    calendarEmpty: el('div'),
    calendarNone: el('div'),
    calendarMain: el('div'),
    calendarFilter: el('select'),
    calendarPrev: el('button'),
    calendarNext: el('button'),
    calendarToday: el('button'),
    calendarMonthLabel: el('div'),
    calendarGrid: el('div'),
  };
}

beforeEach(() => {
  h.aktiv.journals = true;
  h.state.calendar.visibleByPane = [false, false];
  h.openInPane.mockClear();
  api.journalsGetConfig.mockReset();
  api.journalsGetConfig.mockResolvedValue({
    ok: true,
    hasArea: true,
    config: { journals: [TAG] },
  });
  api.journalsStatEntry.mockReset();
  api.journalsStatEntry.mockResolvedValue({ ok: true, exists: true, path: '/B/Journal/x.md' });
  api.journalsCreateEntry.mockReset();
});

describe('Kalender-Panel hängt an der Erweiterung Journale (4T-002893, AK1, AK3)', () => {
  it('Panel-Zugang trägt die Erweiterung, ihr Kommando entfällt mit ihr aus Menü und Palette', () => {
    const panel = panelAccessById('calendar');
    expect(panel.extensionId).toBe('journals');
    expect(extensionById('journals').commands).toContain(panel.commandId);
    expect(disabledCommandIdSet(['journals']).has(panel.commandId)).toBe(true);
    expect(disabledCommandIdSet([]).has(panel.commandId)).toBe(false);
  });

  it('ein als sichtbar gemerktes Panel ist im Aus-Zustand nicht sichtbar, im An-Zustand schon', () => {
    const def = h.panels.get('calendar');
    h.state.calendar.visibleByPane[0] = true;
    h.aktiv.journals = false;
    expect(def.getVisible(0)).toBe(false);
    h.aktiv.journals = true;
    expect(def.getVisible(0)).toBe(true);
  });

  it('Abschalten schließt ein offenes Panel, Einschalten zeigt es wieder', () => {
    h.els = [spalte(), spalte()];
    // Geprüft wird die Sichtbarkeit, nicht der Inhalt: ohne Bereich endet das
    // Zeichnen des Panels gleich nach der Abfrage der Konfiguration.
    api.journalsGetConfig.mockResolvedValue({ ok: true, hasArea: false });
    initCalendarPanel();
    const hooks = h.hooks.get('journals');
    expect(hooks).toBeDefined();
    h.state.calendar.visibleByPane[0] = true;
    applyCalendarVisibility(0);
    expect(h.els[0].calendarSection.hidden).toBe(false);
    h.aktiv.journals = false;
    hooks.deactivate();
    expect(h.els[0].calendarSection.hidden).toBe(true);
    // Der Wunsch des Anwenders bleibt erhalten und kehrt beim Einschalten zurück.
    expect(h.state.calendar.visibleByPane[0]).toBe(true);
    h.aktiv.journals = true;
    hooks.activate();
    expect(h.els[0].calendarSection.hidden).toBe(false);
  });
});

describe('Karten-Datum der Kanban-Tafel im Aus-Zustand (4T-002893, AK2, AK3)', () => {
  it('im Aus-Zustand kennt die Tafel kein Tages-Journal, das Datum bleibt Text', async () => {
    h.aktiv.journals = false;
    expect(await tagesJournaleStill()).toEqual([]);
    h.aktiv.journals = true;
    expect(await tagesJournaleStill()).toEqual([TAG]);
  });

  it('im Aus-Zustand legt der Weg der Tagesnotiz nichts an und öffnet nichts', async () => {
    h.aktiv.journals = false;
    expect(await oeffneTagesnotiz('2026-11-26')).toBe(false);
    expect(api.journalsCreateEntry).not.toHaveBeenCalled();
    expect(api.journalsStatEntry).not.toHaveBeenCalled();
    expect(h.openInPane).not.toHaveBeenCalled();
  });

  it('Gegenprobe: im An-Zustand öffnet der Weg die Tagesnotiz', async () => {
    await oeffneTagesnotiz('2026-11-26');
    expect(api.journalsStatEntry).toHaveBeenCalled();
    expect(h.openInPane).toHaveBeenCalled();
  });
});
