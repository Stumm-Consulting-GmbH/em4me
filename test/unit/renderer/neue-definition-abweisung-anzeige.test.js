// @vitest-environment jsdom
// 4T-002949 (Story 4S-001215): Weist der Haupt-Prozess eine neue Tabelle ab,
// nennt die Meldung auf jedem Weg die Rolle und die Tabelle. Geprüft wird der
// Anzeige-Anteil: Der Kanal antwortet in der Form der übrigen Abweisungen
// (`error: 'databaseDefine'`, fertiger Satz als `meldung`), und der Satz muss in
// der Statusleiste ankommen.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  api: {},
  hinweis: vi.fn(),
  openInPane: vi.fn(),
  name: vi.fn(),
}));

vi.mock('../../../src/renderer/i18n.js', () => ({
  t: (key) => (key === 'areaPanel.copyRefused' ? 'Keine Kopie: {grund}' : key),
  intlLocale: () => 'de',
  currentDictionary: () => ({}),
}));
vi.mock('../../../src/renderer/modules/app/api.js', () => ({ api: mocks.api }));
vi.mock('../../../src/renderer/modules/app/app-state.js', () => ({
  state: { activePaneIndex: 0, areaPath: '/b', areaName: 'B' },
  activeTab: () => null,
}));
vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: mocks.hinweis,
  toggleEditMode: vi.fn(),
}));
vi.mock('../../../src/renderer/modules/views/file-actions.js', () => ({
  sichereOffeneReiter: async () => true,
}));
vi.mock('../../../src/renderer/modules/editor/editor.js', () => ({ paneEditors: [] }));
vi.mock('../../../src/renderer/modules/tabs/tabs.js', () => ({ openInPane: mocks.openInPane }));
vi.mock('../../../src/renderer/modules/tabs/tab-ersetzen.js', () => ({
  reiterFuerPfad: () => null,
  ersetzeTabDurchDatei: vi.fn(),
}));
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showNameInputDialog: mocks.name,
}));
vi.mock('../../../src/renderer/modules/panels/notes-panel.js', () => ({
  activeNotesEditorView: () => null,
}));
vi.mock('../../../src/renderer/modules/extensions/extension-lifecycle.js', () => ({
  isExtensionActive: () => true,
  getDisabledExtensionIds: () => [],
}));

const { copyFileAtPath } = await import('../../../src/renderer/modules/views/file-copy.js');
const { legeAnlagenAb } = await import('../../../src/renderer/modules/attachments.js');
const { newFileFromTemplate } = await import('../../../src/renderer/modules/templates.js');
const { openJournalEntry } = await import('../../../src/renderer/modules/calendar/journals.js');
const { periodOf } = await import('../../../src/shared/journal-core.js');

const SATZ = 'Die Rolle «assistant» darf die Tabelle «Neu» nicht anlegen.';
const ABGEWIESEN = { ok: false, error: 'databaseDefine', meldung: SATZ };
const VORLAGE = '---\ndb-table:\n  name: Neu\n---\n';

// Die Auswahl rollt ihre aktive Zeile ins Bild; jsdom kennt das nicht.
Element.prototype.scrollIntoView = () => {};

// Alles, was die Statusleiste gezeigt hat: Schlüssel und fertige Texte.
const gezeigt = () => mocks.hinweis.mock.calls.map(([key, o]) => (o && o.text) || key);

beforeEach(() => {
  for (const key of Object.keys(mocks.api)) delete mocks.api[key];
  vi.clearAllMocks();
  document.body.innerHTML = `
    <div id="template-picker-modal" hidden>
      <div class="bookmark-modal-backdrop"></div>
      <input id="template-picker-filter" />
      <ul id="template-picker-list"></ul>
      <button id="btn-template-picker-cancel"></button>
    </div>`;
});

async function ausVorlage(antwort) {
  Object.assign(mocks.api, {
    templatesList: async () => ({
      ok: true,
      folder: '/v',
      templates: [{ relPath: 'Tabelle.md', group: '', name: 'Tabelle' }],
    }),
    templatesRead: async () => ({ ok: true, content: VORLAGE }),
    templatesCreateFile: vi.fn(async () => antwort),
    relative: () => '',
  });
  mocks.name.mockResolvedValue('Neu');
  const lauf = newFileFromTemplate();
  await vi.waitFor(() => {
    const knopf = document.querySelector('#template-picker-list button');
    expect(knopf).not.toBe(null);
    knopf.click();
  });
  await lauf;
  expect(mocks.api.templatesCreateFile).toHaveBeenCalledTimes(1);
}

async function journalEintrag(antwort) {
  Object.assign(mocks.api, {
    journalsStatEntry: async () => ({ ok: true, exists: false }),
    templatesRead: async () => ({ ok: true, content: VORLAGE }),
    journalsCreateEntry: vi.fn(async () => antwort),
  });
  const journal = {
    id: 'j',
    name: 'Tagebuch',
    granularity: 'day',
    folderPattern: 'Journal',
    namePattern: '{{date}}',
    template: 'Tabelle.md',
  };
  const ergebnis = await openJournalEntry(journal, periodOf(Date.UTC(2026, 11, 16, 12), 'day'));
  expect(mocks.api.journalsCreateEntry).toHaveBeenCalledTimes(1);
  return ergebnis;
}

const datei = { file: { name: 'Neu.md' }, pfad: '/fremd/Neu.md' };

describe('Meldung einer abgewiesenen neuen Tabelle (4T-002949)', () => {
  it('Kopieren im Bereichs-Panel nennt den Grund', async () => {
    mocks.api.areaCopyFile = async () => ABGEWIESEN;
    await copyFileAtPath('/b/DB/Library.md');
    expect(gezeigt()).toEqual([`Keine Kopie: ${SATZ}`]);
  });

  it('Ablegen: kein Verweis', async () => {
    mocks.api.storeAttachment = async () => ABGEWIESEN;
    expect(await legeAnlagenAb([datei], '/b/Notiz.md')).toBe('');
  });

  it('Ablegen nennt den Grund', async () => {
    mocks.api.storeAttachment = async () => ABGEWIESEN;
    await legeAnlagenAb([datei], '/b/Notiz.md');
    expect(gezeigt().join('\n')).toContain(SATZ);
  });

  it('«Neue Datei aus Vorlage…» nennt den Grund und öffnet nichts', async () => {
    await ausVorlage(ABGEWIESEN);
    expect(mocks.openInPane).not.toHaveBeenCalled();
    expect(gezeigt().join('\n')).toContain(SATZ);
  });

  it('Journal-Eintrag nennt den Grund und öffnet nichts', async () => {
    expect(await journalEintrag(ABGEWIESEN)).toBe(false);
    expect(mocks.openInPane).not.toHaveBeenCalled();
    expect(gezeigt().join('\n')).toContain(SATZ);
  });
});

describe('Übrige Fehler behalten ihre Meldung (4T-002949)', () => {
  it('Ablegen, Vorlage und Journal mit einem Fehler des Dateisystems', async () => {
    const fehler = { ok: false, error: 'EACCES: permission denied' };
    mocks.api.storeAttachment = async () => fehler;
    await legeAnlagenAb([datei], '/b/Notiz.md');
    await ausVorlage(fehler);
    await journalEintrag(fehler);
    expect(gezeigt()).toEqual([
      'attachments.error.generic',
      'templates.newFile.failed',
      'journal.createFailed',
    ]);
  });

  it('Vorlage: gleichnamige Datei', async () => {
    await ausVorlage({ ok: false, error: 'exists' });
    expect(gezeigt()).toEqual(['templates.newFile.exists']);
  });
});
