// @vitest-environment jsdom
// 4T-003452 (Epic 3E-000492): Jeder Reiter hat seine eigene Rückgängig-Liste.
//
// Alle Reiter einer Spalte teilen sich einen Editor. Vor der Behebung setzte ein
// Strg+Z nach dem Reiterwechsel den Text des vorigen Dokuments ein und nach dem
// Neuladen den veralteten; das automatische Speichern schrieb ihn in die Datei.
//
// Echt sind die Fenster-Module samt Editor; nachgebildet ist der Hauptprozess
// über `window.api` mit einem kleinen Datei-Bestand (`platte`).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import { redo, undo, undoDepth } from '@codemirror/commands';
import { runScopeHandlers } from '@codemirror/view';
import de from '../../../src/i18n/de.json';
import { extractFrontmatter, writeFrontmatter } from '../../../src/shared/markdown/frontmatter.js';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

for (const paneIdx of [0, 1]) {
  document.querySelector(`.pane-group[data-pane="${paneIdx}"]`).innerHTML = `
    <div class="tabbar"></div>
    <div class="content view-split">
      <section class="pane pane-source"><div class="pane-source-editor"></div></section>
      <section class="pane pane-rendered"><article class="markdown-body"></article></section>
      <section class="pane pane-system"></section>
      <section class="pane pane-mindmap"></section>
    </div>
    <div class="sidebar-properties">
      <div class="properties-parse-error"></div>
      <div class="properties-empty"></div>
      <div class="properties-fields"></div>
      <button class="properties-add-btn"></button>
      <span class="properties-profile-badge"></span>
    </div>
  `;
}
document.body.insertAdjacentHTML(
  'beforeend',
  '<button id="btn-wrap"></button><button id="btn-numbers"></button>' +
    '<button id="btn-edit"></button><button id="btn-history"></button>',
);

const A = 'C:\\Bereich\\A.md';
const B = 'C:\\Bereich\\B.md';
const platte = new Map();
const lies = async (pfad) => ({ ok: true, path: pfad, content: '', ...platte.get(pfad) });

Object.assign(window.api, {
  reportMenuState: () => {},
  reportPanes: () => {},
  renderMarkdown: () => '',
  getFileTimes: async () => ({ birthtimeMs: 1 }),
  unwatchFile: async () => {},
  pushRecent: () => {},
  setIndexOverlay: async () => {},
  clearIndexOverlay: async () => {},
  saveDrafts: async () => {},
  calendarGetConfig: async () => ({ ok: false }),
  readFile: lies,
  saveFile: async (pfad, content) => {
    platte.set(pfad, { content });
    return { ok: true, content };
  },
  showSaveError: async () => {},
  getFrontmatter: (text) => extractFrontmatter(text),
  writeFrontmatter: (text, daten, optionen) => writeFrontmatter(text, daten, optionen),
});

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
await loadTranslations('de');
const { state, createEmptyPane } = await import('../../../src/renderer/modules/app/app-state.js');
const { saveTab, stampTabTimestamps } =
  await import('../../../src/renderer/modules/views/save-export.js');
const { setViewMode, toggleEditMode } =
  await import('../../../src/renderer/modules/views/views.js');
const { reloadFile } = await import('../../../src/renderer/modules/views/pane-render.js');
const { activateTab, closeTab, moveTabBetweenPanes, openInPane } =
  await import('../../../src/renderer/modules/tabs/tabs.js');
const { paneEditors, syncEditorForPane } =
  await import('../../../src/renderer/modules/editor/editor.js');
const { rueckgaengigInSpalte, wiederholenInSpalte } =
  await import('../../../src/renderer/modules/editor/editor-historie.js');
const { handleLinkUpdateApplied } =
  await import('../../../src/renderer/modules/views/link-update.js');
const { ersetzeTabDurchDatei } = await import('../../../src/renderer/modules/tabs/tab-ersetzen.js');

const reiter = (p = 0) => state.panes[p].tabs[state.panes[p].activeIndex];
const text = (p = 0) => paneEditors[p].state.doc.toString();
// Jede Eingabe ein eigener Schritt: CodeMirror fasst sonst zusammen, was
// innerhalb einer halben Sekunde an derselben Stelle getippt wird.
let zeit = 0;
function tippe(eingabe, p = 0) {
  zeit += 1000;
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 24) + zeit);
  const ende = paneEditors[p].state.doc.length;
  paneEditors[p].dispatch({ changes: { from: ende, insert: eingabe }, userEvent: 'input.type' });
}
// Beide Wege der Anwendung: Tastenkürzel des Editors sowie Tafel und Fläche.
const wege = [
  ['Tastenkürzel', undo, redo],
  ['Tafel und Fläche', rueckgaengigInSpalte, wiederholenInSpalte],
];
const bearbeite = () => {
  setViewMode('source');
  if (!reiter().editMode) toggleEditMode();
};
async function oeffne(pfad, inhalt, p = 0) {
  if (inhalt !== undefined) platte.set(pfad, { content: inhalt });
  await openInPane(p, [pfad]);
  bearbeite();
}

beforeEach(() => {
  platte.clear();
  state.autoSave = false;
  state.panes = [createEmptyPane()];
  state.activePaneIndex = 0;
});

afterEach(async () => {
  for (let p = state.panes.length - 1; p >= 0; p--) {
    while (state.panes[p] && state.panes[p].tabs.length > 0) {
      await closeTab(p, 0, { skipDirtyCheck: true });
    }
  }
  vi.restoreAllMocks();
});

describe.each(wege)('Rückgängig über %s', (_name, zurueck, vor) => {
  it('zweiter Reiter ohne Eingabe: nichts geschieht', async () => {
    await oeffne(A, 'A alt');
    await oeffne(B, 'B Text');
    expect(zurueck(paneEditors[0])).toBe(false);
    expect(vor(paneEditors[0])).toBe(false);
    expect(reiter()).toMatchObject({ path: B, content: 'B Text', dirty: false });
  });

  it('einmal zu oft zurückgenommen: beim geladenen Text ist Schluss', async () => {
    await oeffne(A, 'A alt');
    await oeffne(B, 'B Text');
    tippe('!');
    expect(zurueck(paneEditors[0])).toBe(true);
    expect(zurueck(paneEditors[0])).toBe(false);
    expect(reiter()).toMatchObject({ content: 'B Text', dirty: false });
    expect(vor(paneEditors[0])).toBe(true);
    expect(reiter().content).toBe('B Text!');
  });

  it('nach dem Neuladen von außen kommt der alte Stand nicht zurück', async () => {
    await oeffne(A, 'A alt');
    tippe(' eins');
    await saveTab(0, 0);
    platte.set(A, { content: 'A neu von außen' });
    await reloadFile(A);
    expect(text()).toBe('A neu von außen');
    expect(zurueck(paneEditors[0])).toBe(false);
    expect(vor(paneEditors[0])).toBe(false);
    expect(reiter()).toMatchObject({ content: 'A neu von außen', dirty: false });
  });

  it('Rückkehr: jeder Reiter nimmt seine eigenen Eingaben zurück und wieder vor', async () => {
    await oeffne(A, 'A');
    tippe('1');
    tippe('2');
    await oeffne(B, 'B');
    tippe('9');
    activateTab(0, 0);
    expect(zurueck(paneEditors[0])).toBe(true);
    expect(text()).toBe('A1');
    activateTab(0, 1);
    expect(zurueck(paneEditors[0])).toBe(true);
    expect(text()).toBe('B');
    expect(zurueck(paneEditors[0])).toBe(false);
    activateTab(0, 0);
    expect(vor(paneEditors[0])).toBe(true);
    expect(text()).toBe('A12');
    zurueck(paneEditors[0]);
    zurueck(paneEditors[0]);
    expect(zurueck(paneEditors[0])).toBe(false);
    expect(reiter()).toMatchObject({ path: A, content: 'A', dirty: false });
  });
});

it('gleicher Text in zwei Reitern: die Listen bleiben getrennt', async () => {
  await oeffne(A, 'gleich');
  tippe('!');
  await oeffne(B, 'gleich!');
  expect(undo(paneEditors[0])).toBe(false);
  expect(text()).toBe('gleich!');
});

it('nach dem Schließen des letzten Reiters beginnt die Liste neu', async () => {
  await oeffne(A, 'A alt');
  tippe('!');
  await closeTab(0, 0, { skipDirtyCheck: true });
  expect(undo(paneEditors[0])).toBe(false);
  expect(text()).toBe('');
  await oeffne(B, 'B Text');
  expect(undo(paneEditors[0])).toBe(false);
  expect(text()).toBe('B Text');
});

it.each([
  ['anderer Text', 'B Text'],
  ['gleicher Text', 'A!'],
])('andere Datei im selben Reiter, %s: nichts von der alten kommt zurück', async (_n, inhalt) => {
  await oeffne(A, 'A');
  tippe('!');
  await saveTab(0, 0);
  platte.set(B, { content: inhalt });
  expect(await ersetzeTabDurchDatei(0, 0, B)).toBe(true);
  bearbeite();
  expect(undo(paneEditors[0])).toBe(false);
  expect(reiter()).toMatchObject({ path: B, content: inhalt, dirty: false });
});

it('zwei Spalten: eigene Listen, und ein verschobener Reiter nimmt seine mit', async () => {
  await oeffne(B, 'B');
  await oeffne(A, 'A');
  tippe('1');
  tippe('2');
  moveTabBetweenPanes(0, 1, 1, 0);
  expect([text(0), text(1)]).toEqual(['B', 'A12']);
  bearbeite();
  state.activePaneIndex = 0;
  bearbeite();
  expect(undo(paneEditors[0])).toBe(false);
  tippe('9');
  expect(undo(paneEditors[1])).toBe(true);
  expect([text(0), text(1)]).toEqual(['B9', 'A1']);
  expect(undo(paneEditors[0])).toBe(true);
  expect(undo(paneEditors[0])).toBe(false);
  expect([text(0), text(1)]).toEqual(['B', 'A1']);
  // Zurück in die erste Spalte, die zweite verschwindet: Es gilt weiter der
  // Stand des Editors, der den Reiter jetzt zeigt.
  moveTabBetweenPanes(1, 0, 0, 1);
  expect(state.panes).toHaveLength(1);
  tippe('3');
  tippe('4');
  activateTab(0, 0);
  activateTab(0, 1);
  for (const erwartet of ['A13', 'A1', 'A']) {
    expect(undo(paneEditors[0])).toBe(true);
    expect(text()).toBe(erwartet);
  }
  expect(undo(paneEditors[0])).toBe(false);
});

describe('Der Reiter ändert sich, während er nicht vorn liegt', () => {
  it('Anpassung durch das Programm: ein eigener Schritt, danach die Eingabe davor', async () => {
    await oeffne(A, 'Siehe');
    tippe(' [[Alt]]');
    await oeffne(B, 'B');
    await handleLinkUpdateApplied({
      renames: [
        {
          oldBase: 'Alt',
          newBase: 'Neu',
          oldAbs: 'C:\\Bereich\\Alt.md',
          newAbs: 'C:\\Bereich\\Neu.md',
        },
      ],
      updated: [],
    });
    // Auch wenn inzwischen gespeichert wurde.
    await saveTab(0, 0);
    activateTab(0, 0);
    expect(text()).toBe('Siehe [[Neu]]');
    expect(undo(paneEditors[0])).toBe(true);
    expect(text()).toBe('Siehe [[Alt]]');
    expect(undo(paneEditors[0])).toBe(true);
    expect(text()).toBe('Siehe');
    expect(undo(paneEditors[0])).toBe(false);
  });

  it('von außen neu geladen: nach der Rückkehr beginnt die Liste neu', async () => {
    await oeffne(A, 'A');
    tippe('1');
    await saveTab(0, 0);
    await oeffne(B, 'B');
    platte.set(A, { content: 'A neu' });
    await reloadFile(A);
    activateTab(0, 0);
    expect(undo(paneEditors[0])).toBe(false);
    expect(reiter()).toMatchObject({ content: 'A neu', dirty: false });
  });

  it('ein Teil fehlt inzwischen: gesperrt, und nichts kommt zurück', async () => {
    await oeffne(A, '# A\n\n## Zwei\n');
    tippe('1');
    await saveTab(0, 0);
    await oeffne(B, 'B');
    platte.set(A, { content: '# A\n', nurLesen: 'partsMissing', fehlend: [2] });
    await reloadFile(A);
    activateTab(0, 0);
    // Der Schreibschutz allein ließe das Rücknehmen auch mit gefüllter Liste scheitern.
    expect(undoDepth(paneEditors[0].state)).toBe(0);
    for (const [, zurueck] of wege) expect(zurueck(paneEditors[0])).toBe(false);
    tippe('x');
    expect(paneEditors[0].state.readOnly).toBe(true);
    expect(reiter()).toMatchObject({ content: '# A\n', dirty: false });
  });

  it('ein Teil fehlt inzwischen, der gelesene Text ist gleich: die Liste beginnt neu', async () => {
    await oeffne(A, '# A\n');
    tippe('1');
    await saveTab(0, 0);
    platte.set(A, { content: '# A\n1', nurLesen: 'partsMissing', fehlend: [2] });
    await reloadFile(A);
    expect(paneEditors[0].state.readOnly).toBe(true);
    expect(undoDepth(paneEditors[0].state)).toBe(0);
  });

  it('Strg+U und Alt+U ändern ein nur lesbares Dokument nicht', async () => {
    const druecke = (tasten) =>
      runScopeHandlers(paneEditors[0], new KeyboardEvent('keydown', tasten), 'editor');
    const strgU = { key: 'u', keyCode: 85, ctrlKey: true };
    const altU = { key: 'u', keyCode: 85, altKey: true };
    await oeffne(A, 'A');
    tippe('1');
    toggleEditMode();
    druecke(strgU);
    expect(text()).toBe('A1');
    toggleEditMode();
    druecke(strgU);
    expect(text()).toBe('A');
    toggleEditMode();
    druecke(altU);
    expect(text()).toBe('A');
    toggleEditMode();
    druecke(altU);
    expect(text()).toBe('A1');
  });

  it('Stift inzwischen aus: der Schreibschutz folgt dem Reiter, nicht der Liste', async () => {
    await oeffne(A, 'A');
    tippe('1');
    await oeffne(B, 'B');
    state.panes[0].tabs[0].editMode = false;
    activateTab(0, 0);
    expect(paneEditors[0].state.readOnly).toBe(true);
    expect(undo(paneEditors[0])).toBe(false);
    toggleEditMode();
    expect(undo(paneEditors[0])).toBe(true);
    expect(text()).toBe('A');
  });
});

describe('Im selben Dokument bleibt alles rücknehmbar', () => {
  it('Eigenschaft und Eingabe, auch nach dem Neuladen des eigenen Standes', async () => {
    await oeffne(A, 'A');
    tippe('1');
    await saveTab(0, 0);
    await reloadFile(A);
    tippe('2');
    reiter().content = '---\nautor: Ada\n---\nA12';
    syncEditorForPane(0);
    expect(undo(paneEditors[0])).toBe(true);
    expect(text()).not.toContain('autor');
    while (undo(paneEditors[0])) expect(text()).toMatch(/^A/);
    expect(text()).toBe('A');
  });
});

describe('Zeitstempel beim Speichern (4T-002121)', () => {
  const KOPF = '---\nupdated: 2020-01-01\n---\nA';
  const STEMPEL = { createdEnabled: false, updatedEnabled: true };

  it.each([
    ['vor dem Wechsel', false],
    ['im Hintergrund', true],
  ])('Stempel %s: ein Strg+Z nimmt ihn und die Eingabe davor zurück', async (_n, imHintergrund) => {
    state.frontmatterTimestamps = STEMPEL;
    await oeffne(A, KOPF);
    tippe('1');
    tippe('2');
    const tab = reiter();
    if (!imHintergrund) await stampTabTimestamps(tab);
    await oeffne(B, 'B');
    tippe('9');
    if (imHintergrund) await stampTabTimestamps(tab);
    expect(tab.content).not.toContain('2020-01-01');
    expect(rueckgaengigInSpalte(paneEditors[0])).toBe(true);
    expect(text()).toBe('B');
    activateTab(0, 0);
    expect(rueckgaengigInSpalte(paneEditors[0])).toBe(true);
    expect(text()).toBe(`${KOPF}1`);
    expect(rueckgaengigInSpalte(paneEditors[0])).toBe(true);
    expect(text()).toBe(KOPF);
  });
});
