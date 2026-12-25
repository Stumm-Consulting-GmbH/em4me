// 4T-002899 (Epic 3E-000492): Nachpflege der Journal-Eigenschaften im Fenster,
// das den Eintrag öffnet. Der Hauptprozess schickt diesem Fenster nach dem
// Ergänzen keine Änderungs-Meldung (Merker mit seiner Kennung, belegt in
// journal-ergaenzen-offene-fenster.test.js). Damit ein hier offener Reiter
// trotzdem den neuen Stand trägt, lädt das Fenster ihn selbst nach, BEVOR es
// ihn zeigt; sonst träfe das nächste Speichern den Konflikt-Schutz.
//
// Gemessen wird am echten Modul `calendar/journals.js` mit echtem Perioden-Kern;
// nachgestellt sind nur die Nachbarn, die am ganzen Fenster hängen (Reiter,
// Nachladen, Statusleiste, Vorlagen, Erweiterungs-Zustand, IPC-Brücke). Vorbild
// des Gerüsts ist journal-uebertrag-ausloeser.test.js.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({
  openInPane: vi.fn(async () => 0),
  reloadFile: vi.fn(async () => true),
  reiterFuerPfad: vi.fn(() => null),
  aktiv: { journals: true },
  state: { activePaneIndex: 0, panes: [] },
  reihenfolge: [],
}));

vi.mock('../../../src/renderer/i18n.js', () => ({
  t: (key) => key,
  intlLocale: () => 'de',
}));
vi.mock('../../../src/renderer/modules/tabs/tabs.js', () => ({
  openInPane: (...args) => {
    h.reihenfolge.push('zeige');
    return h.openInPane(...args);
  },
}));
vi.mock('../../../src/renderer/modules/tabs/tab-ersetzen.js', () => ({
  reiterFuerPfad: (...args) => h.reiterFuerPfad(...args),
  ersetzeTabDurchDatei: vi.fn(),
}));
vi.mock('../../../src/renderer/modules/views/pane-render.js', () => ({
  reloadFile: (...args) => {
    h.reihenfolge.push('nachladen');
    return h.reloadFile(...args);
  },
}));
vi.mock('../../../src/renderer/modules/templates.js', () => ({
  collectAnswers: vi.fn(),
  jumpToOffsetInActiveTab: vi.fn(),
  showTemplateError: vi.fn(),
  showTemplateSelectDialog: vi.fn(),
  templateDocumentContext: () => ({}),
}));
vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: vi.fn(),
}));
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showNameInputDialog: vi.fn(),
}));
vi.mock('../../../src/renderer/modules/app/app-state.js', () => ({ state: h.state }));
vi.mock('../../../src/renderer/modules/extensions/extension-lifecycle.js', () => ({
  isExtensionActive: (id) => h.aktiv[id] !== false,
}));

const api = {
  journalsGetConfig: vi.fn(),
  journalsStatEntry: vi.fn(),
  journalsCreateEntry: vi.fn(),
  journalsUebertrageAufgaben: vi.fn(),
  journalsErgaenzeProperties: vi.fn(),
  templatesRead: vi.fn(),
};
vi.mock('../../../src/renderer/modules/app/api.js', () => ({ api }));

const { openJournalEntry } = await import('../../../src/renderer/modules/calendar/journals.js');
const { periodOf, prevPeriod } = await import('../../../src/shared/journal-core.js');

const TAG = {
  id: 'tag',
  name: 'Tagebuch',
  shelf: null,
  granularity: 'day',
  folderPattern: 'Journal',
  namePattern: '{{date}}',
  template: null,
  startDate: null,
  endDate: null,
  nameProp: 'journal',
  dateProp: 'journal-date',
  startProp: 'journal-start-date',
  endProp: 'journal-end-date',
  carryOverAuto: false,
  carryOverMode: 'mark',
  carryOverSection: '',
};

// Eine vergangene Periode: kein Übertrag offener Aufgaben, der Fall misst
// allein die Nachpflege eines bestehenden Eintrags.
const gestern = () => prevPeriod(TAG, periodOf(Date.now(), 'day'));

describe('Nachpflege eines bestehenden Eintrags im aufrufenden Fenster', () => {
  let pfad;

  beforeEach(() => {
    vi.clearAllMocks();
    h.reihenfolge.length = 0;
    h.aktiv.journals = true;
    h.state.panes = [];
    h.reiterFuerPfad.mockImplementation(() => null);
    h.reloadFile.mockImplementation(async () => true);
    pfad = null;
    api.journalsStatEntry.mockImplementation(async (relPath) => {
      pfad = `C:/B/${relPath}`;
      return { ok: true, exists: true, path: pfad };
    });
    api.journalsErgaenzeProperties.mockImplementation(async () => {
      h.reihenfolge.push('ergaenzen');
      return { ok: true, geaendert: true };
    });
  });

  it('lädt einen hier offenen Reiter nach dem Ergänzen nach, bevor er gezeigt wird', async () => {
    h.state.panes = [
      {
        tabs: [
          { path: 'C:/B/a.md', dirty: true },
          { path: 'C:/B/b.md', dirty: false },
        ],
      },
    ];
    h.reiterFuerPfad.mockImplementation((p) => (p === pfad ? { paneIdx: 0, tabIdx: 1 } : null));
    expect(await openJournalEntry(TAG, gestern())).toBe(true);
    expect(api.journalsErgaenzeProperties).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      ['C:/B/a.md'],
    );
    expect(h.reiterFuerPfad).toHaveBeenCalledWith(pfad);
    expect(h.reloadFile).toHaveBeenCalledWith(pfad);
    expect(h.reihenfolge).toEqual(['ergaenzen', 'nachladen', 'zeige']);
  });

  it('lädt nicht nach, wenn die Ergänzung nichts geändert hat', async () => {
    h.reiterFuerPfad.mockImplementation(() => ({ paneIdx: 0, tabIdx: 0 }));
    api.journalsErgaenzeProperties.mockImplementation(async () => {
      h.reihenfolge.push('ergaenzen');
      return { ok: true, geaendert: false };
    });
    expect(await openJournalEntry(TAG, gestern())).toBe(true);
    expect(h.reloadFile).not.toHaveBeenCalled();
    expect(h.reihenfolge).toEqual(['ergaenzen', 'zeige']);
  });

  it('lädt nicht nach, wenn der Eintrag in diesem Fenster in keinem Reiter offen ist', async () => {
    expect(await openJournalEntry(TAG, gestern())).toBe(true);
    expect(h.reiterFuerPfad).toHaveBeenCalledWith(pfad);
    expect(h.reloadFile).not.toHaveBeenCalled();
    expect(h.reihenfolge).toEqual(['ergaenzen', 'zeige']);
  });

  it('lädt nicht nach, wenn der Kanal abweist', async () => {
    h.reiterFuerPfad.mockImplementation(() => ({ paneIdx: 0, tabIdx: 0 }));
    api.journalsErgaenzeProperties.mockImplementation(async () => {
      h.reihenfolge.push('ergaenzen');
      return { ok: false, grund: 'ungespeichert' };
    });
    expect(await openJournalEntry(TAG, gestern())).toBe(true);
    expect(h.reloadFile).not.toHaveBeenCalled();
    expect(h.reihenfolge).toEqual(['ergaenzen', 'zeige']);
  });

  it('ein Fehler beim Nachladen hält das Öffnen nicht auf', async () => {
    h.reiterFuerPfad.mockImplementation(() => ({ paneIdx: 0, tabIdx: 0 }));
    h.reloadFile.mockImplementation(async () => {
      throw new Error('kaputt');
    });
    expect(await openJournalEntry(TAG, gestern())).toBe(true);
    expect(h.reihenfolge).toEqual(['ergaenzen', 'nachladen', 'zeige']);
  });
});
