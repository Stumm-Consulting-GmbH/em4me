// @vitest-environment jsdom
// 4T-003450 (Epic 3E-000492, Story 4S-000846): Ein geteiltes Dokument, dem schon
// beim Laden ein Teil fehlt, nimmt keine Eingabe an.
//
// Speichern und «Speichern unter» sind dort gesperrt; ein eingetippter Text wäre
// beim Schließen verloren. Lage 1 (Teil fehlte beim Laden) ist deshalb gegen
// jeden Schreib-Weg gesperrt. Lage 2 (Teil verschwand nach dem vollständigen
// Laden) bleibt bearbeitbar: Der Reiter hält den einzigen vollständigen Text.
//
// 4T-003456 (Story 4S-001314): Eine Datei, die nicht in UTF-8 vorliegt, nimmt
// denselben Weg. Ihr Text trägt Ersatzzeichen und darf nirgends geschrieben
// werden; der Hinweis nennt die Kodierung und den Ausweg.
//
// Echt sind die Fenster-Module samt Editor; nachgebildet ist der Hauptprozess
// über `window.api` (Vorbild speichern-unter-fehlender-teil.test.js).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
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

const PFAD = 'C:\\Bereich\\Gross.md';
const ANDERER = 'C:\\Bereich\\Klein.md';
const VOLL = '# Gross\n\n- [ ] Aufgabe\n\n## Zwei\n\n## Drei\n';
const MIT_LUECKE = '# Gross\n\n- [ ] Aufgabe\n\n## Drei\n';
const LAGE_1 = {
  ok: true,
  path: PFAD,
  content: MIT_LUECKE,
  nurLesen: 'partsMissing',
  fehlend: [2],
};
const GANZ = { ok: true, path: PFAD, content: VOLL };
const TREFFER = { path: PFAD, line: 3, taskText: '- [ ] Aufgabe' };

let leseAntwort;

Object.assign(window.api, {
  reportMenuState: () => {},
  reportPanes: () => {},
  renderMarkdown: () => '',
  getFileTimes: async () => ({ birthtimeMs: 0 }),
  unwatchFile: async () => {},
  pushRecent: () => {},
  clearIndexOverlay: async () => {},
  saveDrafts: async () => {},
  calendarGetConfig: async () => ({ ok: false }),
  readFile: async () => leseAntwort,
  saveFile: async () => ({ ok: false, reason: 'partsMissing', fehlend: [2] }),
  showSaveError: async () => {},
  getFrontmatter: (text) => extractFrontmatter(text),
  writeFrontmatter: (text, daten, optionen) => writeFrontmatter(text, daten, optionen),
});

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
await loadTranslations('de');
const { state, createTab, createEmptyPane, getPaneEls } =
  await import('../../../src/renderer/modules/app/app-state.js');
const { saveTab, saveTabAs } = await import('../../../src/renderer/modules/views/save-export.js');
const { performAutoSave, setViewMode, toggleEditMode, toggleWrapLines } =
  await import('../../../src/renderer/modules/views/views.js');
const { reloadFile } = await import('../../../src/renderer/modules/views/pane-render.js');
const { activateTab, buildTabPayload, closeTab, handleAppendTabFromOtherWindow, openInPane } =
  await import('../../../src/renderer/modules/tabs/tabs.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { restorePanes } =
  await import('../../../src/renderer/modules/app/sitzungs-wiederherstellung.js');
const { toggleTaskFromRendered } =
  await import('../../../src/renderer/modules/views/link-navigation.js');
const { toggleTaskFromQuery, writeTaskHitLine } =
  await import('../../../src/renderer/modules/task-query-actions.js');
const { handleLinkUpdateApplied } =
  await import('../../../src/renderer/modules/views/link-update.js');
const { renderProperties } =
  await import('../../../src/renderer/modules/properties/properties-fields.js');
const { savePropertiesFromPane } =
  await import('../../../src/renderer/modules/properties/properties-save.js');
const { applyProfileFill } =
  await import('../../../src/renderer/modules/properties/properties-suggest.js');
const { ersetzeTabDurchDatei } = await import('../../../src/renderer/modules/tabs/tab-ersetzen.js');
const { rejoinActiveDocumentParts } =
  await import('../../../src/renderer/modules/views/file-actions.js');
const { initHistoryStatus } = await import('../../../src/renderer/modules/views/history-status.js');
const { initHistoryPage, openHistoryPage } =
  await import('../../../src/renderer/modules/views/history-page.js');
const { applyBufferEdit } =
  await import('../../../src/renderer/modules/workflows/workflow-window.js');

const hinweis = () => document.getElementById('statusbar-hint').textContent;
const leereHinweis = () => {
  document.getElementById('statusbar-hint').textContent = '';
};
const reiter = () => state.panes[0].tabs[state.panes[0].activeIndex];
const editorText = () => paneEditors[0].state.doc.toString();
const tippe = (text) =>
  paneEditors[0].dispatch({ changes: { from: 0, insert: text }, userEvent: 'input.type' });

function kaestchen() {
  const li = document.createElement('li');
  li.dataset.sourceLine = '3';
  li.innerHTML = '<input type="checkbox">';
  return li.firstChild;
}

function erwarteGesperrt() {
  expect(reiter()).toMatchObject({ content: MIT_LUECKE, dirty: false, editMode: false });
  expect(paneEditors[0].state.readOnly).toBe(true);
  expect(editorText()).toBe(MIT_LUECKE);
  expect(document.getElementById('btn-edit').classList.contains('active')).toBe(false);
}

beforeEach(() => {
  leseAntwort = LAGE_1;
  state.autoSave = false;
  state.panes = [createEmptyPane()];
  state.activePaneIndex = 0;
  leereHinweis();
});

afterEach(async () => {
  while (state.panes[0] && state.panes[0].tabs.length > 0) {
    await closeTab(0, 0, { skipDirtyCheck: true });
  }
});

describe('Lage 1: der Teil fehlte schon beim Laden', () => {
  const wege = [
    ['beim Öffnen', () => openInPane(0, [PFAD])],
    [
      'beim Wiederherstellen der Sitzung',
      async () => {
        await restorePanes([{ paths: [PFAD], activeIndex: 0, tabSettings: [{}] }]);
        activateTab(0, 0);
      },
    ],
    [
      'beim Neuladen mit eingeschaltetem Stift',
      async () => {
        leseAntwort = GANZ;
        await openInPane(0, [PFAD]);
        setViewMode('source');
        toggleEditMode();
        expect(reiter().editMode).toBe(true);
        leseAntwort = LAGE_1;
        await reloadFile(PFAD);
      },
    ],
    [
      'beim Übernehmen aus einem anderen Fenster',
      () =>
        handleAppendTabFromOtherWindow({
          path: PFAD,
          content: MIT_LUECKE,
          dirty: false,
          settings: { viewMode: 'source', editMode: true },
        }),
    ],
  ];

  it.each(wege)('%s: Strg+E weist ab und nennt den Teil', async (_n, lade) => {
    await lade();
    erwarteGesperrt();
    for (const ansicht of ['source', 'rendered', 'split']) {
      setViewMode(ansicht);
      leereHinweis();
      toggleEditMode();
      expect(hinweis()).toContain('Teil 2 fehlt');
      expect(reiter().viewMode).toBe(ansicht);
      erwarteGesperrt();
    }
  });

  it('auch eine Änderung aus dem Programm kommt nicht in den Text', async () => {
    await openInPane(0, [PFAD]);
    setViewMode('source');
    tippe('Neu ');
    erwarteGesperrt();
  });

  it('Abhaken in der Lese-Ansicht: Text bleibt, der Teil wird benannt', async () => {
    await openInPane(0, [PFAD]);
    setViewMode('rendered');
    leereHinweis();
    toggleTaskFromRendered(0, kaestchen());
    expect(hinweis()).toContain('Teil 2 fehlt');
    erwarteGesperrt();
  });

  it('Abhaken und Umschreiben aus einer Abfrage melden keinen Erfolg', async () => {
    await openInPane(0, [PFAD]);
    setViewMode('source');
    leereHinweis();
    expect(await toggleTaskFromQuery(TREFFER, { uebergeben: true })).toBe(false);
    expect(await writeTaskHitLine(TREFFER, '- [ ] Anders', { uebergeben: true })).toBe(false);
    expect(hinweis()).toContain('Teil 2 fehlt');
    erwarteGesperrt();
  });

  it('ein Workflow-Schritt auf den Reiter meldet keinen Erfolg', async () => {
    await openInPane(0, [PFAD]);
    const edit = { kind: 'append', text: 'Neu' };
    expect(applyBufferEdit(PFAD, edit)).toMatchObject({ ok: false, code: 'bufferUnavailable' });
    erwarteGesperrt();
  });

  it('der Zeilenumbruch-Schalter wirkt, ohne den Text zu ändern', async () => {
    await openInPane(0, [PFAD]);
    const vorher = !!reiter().wrapLines;
    toggleWrapLines();
    expect(!!reiter().wrapLines).toBe(!vorher);
    erwarteGesperrt();
  });

  it('Eigenschaften: Werte sichtbar, Bedienelemente gesperrt, kein Schreib-Weg', async () => {
    const mitKopf = `---\nautor: Ada\n---\n${MIT_LUECKE}`;
    leseAntwort = { ...LAGE_1, content: mitKopf };
    await openInPane(0, [PFAD]);
    renderProperties(0);
    const felder = getPaneEls(0).propertiesFields;
    const feld = () => [...felder.querySelectorAll('input')].find((el) => el.value === 'Ada');
    const wert = feld();
    expect(wert).toBeTruthy();
    const bedienung = [...felder.querySelectorAll('input, select, textarea, button')];
    expect(bedienung.filter((el) => !el.disabled)).toEqual([]);
    expect(getPaneEls(0).propertiesAddBtn.disabled).toBe(true);
    expect(getPaneEls(0).propertiesAddBtn.title).toContain('Teil 2 fehlt');
    leereHinweis();
    wert.value = 'Eva';
    savePropertiesFromPane(0);
    applyProfileFill(0, { map: { neu: '' } });
    expect(hinweis()).toContain('Teil 2 fehlt');
    expect(reiter()).toMatchObject({ content: mitKopf, dirty: false });

    // Gegenprobe: vollständig geladen sind dieselben Felder bedienbar.
    leseAntwort = { ...GANZ, content: `---\nautor: Ada\n---\n${VOLL}` };
    await reloadFile(PFAD);
    renderProperties(0);
    expect(feld().disabled).toBe(false);
    feld().value = 'Eva';
    savePropertiesFromPane(0);
    expect(reiter().content).toContain('autor: Eva');
  });

  it('Datei-Schalter der Historie: Text bleibt, der Teil wird benannt', async () => {
    window.api.getHistoryState = async () => ({ ok: false });
    initHistoryStatus();
    await openInPane(0, [PFAD]);
    leereHinweis();
    document.getElementById('btn-history').disabled = false;
    document.getElementById('btn-history').click();
    const eintraege = [...document.querySelectorAll('#context-menu > *')];
    const ein = eintraege.find((el) => el.textContent.includes(de['history.menu.enable']));
    ein.click();
    expect(hinweis()).toContain('Teil 2 fehlt');
    erwarteGesperrt();
  });

  it('Wiederherstellen einer Fassung: Text bleibt, der Teil wird benannt', async () => {
    const fassung = { seq: 1, ts: '2026-12-24T08:00:00Z', trigger: 'edit' };
    window.api.getHistoryList = async () => ({ ok: true, revisions: [fassung] });
    window.api.getHistoryRevision = async () => ({ ok: true, text: 'Alte Fassung\n' });
    initHistoryPage();
    await openInPane(0, [PFAD]);
    openHistoryPage(PFAD);
    const knopf = await vi.waitFor(() => {
      const treffer = [...document.querySelectorAll('.history-actions button')].find(
        (el) => el.textContent === de['history.page.restore'],
      );
      expect(treffer).toBeTruthy();
      return treffer;
    });
    leereHinweis();
    knopf.click();
    await vi.waitFor(() => expect(hinweis()).toContain('Teil 2 fehlt'));
    erwarteGesperrt();
  });

  it('nach dem Zurücklegen des Teils ist das Dokument wieder bearbeitbar', async () => {
    await openInPane(0, [PFAD]);
    setViewMode('source');
    leseAntwort = GANZ;
    await reloadFile(PFAD);
    expect(editorText()).toBe(VOLL);
    toggleEditMode();
    tippe('Neu ');
    expect(reiter()).toMatchObject({ content: `Neu ${VOLL}`, dirty: true });
  });

  it('anderes Dokument im selben Reiter: der Schutz folgt der Datei', async () => {
    await openInPane(0, [PFAD]);
    leseAntwort = { ok: true, path: ANDERER, content: '# Klein\n' };
    expect(await ersetzeTabDurchDatei(0, 0, ANDERER)).toBe(true);
    expect(reiter()).toMatchObject({ readOnly: false, textUnvollstaendig: false });
    setViewMode('source');
    toggleEditMode();
    expect(paneEditors[0].state.readOnly).toBe(false);

    leseAntwort = LAGE_1;
    leereHinweis();
    expect(await ersetzeTabDurchDatei(0, 0, PFAD)).toBe(true);
    expect(hinweis()).toContain('Teil 2 fehlt');
    expect(reiter()).toMatchObject({ readOnly: true, textUnvollstaendig: true });
    erwarteGesperrt();
  });

  it('nach dem Vereinen der Teile steht der ganze Text im Editor und ist bearbeitbar', async () => {
    await openInPane(0, [PFAD]);
    setViewMode('source');
    window.api.rejoinParts = async () => ({ ok: true, text: VOLL });
    await rejoinActiveDocumentParts();
    expect(editorText()).toBe(VOLL);
    toggleEditMode();
    tippe('Neu ');
    expect(reiter().content).toBe(`Neu ${VOLL}`);
  });

  it('ganzer ungespeicherter Text aus einem anderen Fenster hebt die Sperre auf', async () => {
    await openInPane(0, [PFAD]);
    setViewMode('source');
    const ganz = `Eins ${VOLL}`;
    await handleAppendTabFromOtherWindow({ path: PFAD, content: ganz, dirty: true, settings: {} });
    expect(reiter()).toMatchObject({ content: ganz, dirty: true });
    toggleEditMode();
    tippe('Zwei ');
    expect(reiter().content).toBe(`Zwei ${ganz}`);
  });

  it('Reiter-Wechsel: jeder Reiter zeigt seinen Text und seinen Schutz', async () => {
    await openInPane(0, [PFAD]);
    leseAntwort = { ok: true, path: ANDERER, content: '# Klein\n' };
    await openInPane(0, [ANDERER]);
    expect(editorText()).toBe('# Klein\n');
    setViewMode('source');
    toggleEditMode();
    tippe('Neu ');
    expect(reiter().content).toBe('Neu # Klein\n');
    activateTab(0, 0);
    erwarteGesperrt();
    activateTab(0, 1);
    expect(editorText()).toBe('Neu # Klein\n');
    expect(paneEditors[0].state.readOnly).toBe(false);
  });

  it('nach dem Schließen des einzigen Reiters ist der Editor leer', async () => {
    await openInPane(0, [PFAD]);
    await closeTab(0, 0);
    expect(editorText()).toBe('');
  });

  it('das Nachladen nach einer Verweis-Anpassung sperrt den Reiter ebenso', async () => {
    leseAntwort = GANZ;
    await openInPane(0, [PFAD]);
    setViewMode('source');
    toggleEditMode();
    leseAntwort = LAGE_1;
    await handleLinkUpdateApplied({ renames: [], updated: [{ path: PFAD }] });
    erwarteGesperrt();
    leereHinweis();
    toggleEditMode();
    expect(hinweis()).toContain('Teil 2 fehlt');
    erwarteGesperrt();
  });
});

describe('Lage 2: der Teil verschwand nach dem vollständigen Laden', () => {
  async function abgewiesenGespeichert() {
    leseAntwort = GANZ;
    await openInPane(0, [PFAD]);
    setViewMode('source');
    toggleEditMode();
    tippe('Eins ');
    expect(await saveTab(0, 0)).toBe(false);
    expect(reiter()).toMatchObject({ readOnly: true, fehlendeTeile: [2] });
  }

  it('Tippen, Strg+E und Abhaken gehen weiter', async () => {
    await abgewiesenGespeichert();
    tippe('Zwei ');
    expect(reiter().content).toBe(`Zwei Eins ${VOLL}`);
    toggleEditMode();
    expect(reiter().editMode).toBe(false);
    toggleEditMode();
    expect(reiter().editMode).toBe(true);
    expect(paneEditors[0].state.readOnly).toBe(false);
    toggleTaskFromRendered(0, kaestchen());
    expect(reiter().content).toContain('- [x] Aufgabe');
  });

  it('der ganze Text wandert in ein anderes Fenster und bleibt dort bearbeitbar', async () => {
    await abgewiesenGespeichert();
    const nutzlast = buildTabPayload(reiter());
    await closeTab(0, 0, { skipDirtyCheck: true });
    leseAntwort = LAGE_1;
    await handleAppendTabFromOtherWindow(nutzlast);
    expect(reiter()).toMatchObject({ content: `Eins ${VOLL}`, dirty: true, editMode: true });
    tippe('Zwei ');
    expect(reiter().content).toBe(`Zwei Eins ${VOLL}`);
  });
});

// Gegenprobe: «nur lesen» nach abgelehnter Teilung ist kein Text mit Lücke.
it('abgelehnte Teilung: das Dokument bleibt bearbeitbar', () => {
  const tab = createTab(PFAD, VOLL, { viewMode: 'source' });
  tab.readOnly = true;
  state.panes[0].tabs = [tab];
  activateTab(0, 0);
  toggleEditMode();
  tippe('Neu ');
  expect(tab.content).toBe(`Neu ${VOLL}`);
});

describe('Datei, die nicht in UTF-8 vorliegt (4T-003456)', () => {
  const TEXT = '# Gr\uFFFD\uFFFDe\n\n- [ ] Aufgabe\n';
  const OHNE_UTF8 = { ok: true, path: PFAD, content: TEXT, nurLesen: 'keinUtf8' };
  const erwarteNurLesbar = () => {
    expect(reiter()).toMatchObject({ content: TEXT, dirty: false, editMode: false });
    expect(paneEditors[0].state.readOnly).toBe(true);
    expect(editorText()).toBe(TEXT);
  };
  // Grund und Ausweg stehen im selben Satz.
  const erwarteHinweis = () => {
    expect(hinweis()).toContain('nicht in UTF-8');
    expect(hinweis()).toContain('in einem anderen Programm als UTF-8');
  };
  const speicherRufe = [];
  const vorher = {};

  beforeEach(() => {
    speicherRufe.length = 0;
    Object.assign(vorher, { saveFile: window.api.saveFile, saveFileAs: window.api.saveFileAs });
    window.api.saveFile = async (...a) => {
      speicherRufe.push(a);
      return { ok: false, code: 'keinUtf8', error: 'keinUtf8' };
    };
    window.api.saveFileAs = window.api.saveFile;
    leseAntwort = OHNE_UTF8;
  });
  afterEach(() => Object.assign(window.api, vorher));

  it.each([
    ['beim Öffnen', () => openInPane(0, [PFAD])],
    [
      'beim Neuladen mit eingeschaltetem Stift',
      async () => {
        leseAntwort = GANZ;
        await openInPane(0, [PFAD]);
        setViewMode('source');
        toggleEditMode();
        leseAntwort = OHNE_UTF8;
        await reloadFile(PFAD);
      },
    ],
    [
      'beim Übernehmen aus einem anderen Fenster',
      () =>
        handleAppendTabFromOtherWindow({
          path: PFAD,
          content: TEXT,
          dirty: false,
          settings: { viewMode: 'source', editMode: true },
        }),
    ],
  ])('%s: nur lesbar, der Hinweis nennt Grund und Ausweg', async (_n, lade) => {
    await lade();
    erwarteNurLesbar();
    for (const ansicht of ['source', 'rendered', 'split']) {
      setViewMode(ansicht);
      leereHinweis();
      toggleEditMode();
      erwarteHinweis();
      erwarteNurLesbar();
    }
    tippe('Neu ');
    erwarteNurLesbar();
  });

  it('schon das Öffnen zeigt den Hinweis', async () => {
    await openInPane(0, [PFAD]);
    erwarteHinweis();
  });

  it('das Wiederherstellen der Sitzung nennt die Datei', async () => {
    await restorePanes([{ paths: [PFAD], activeIndex: 0, tabSettings: [{}] }]);
    expect(hinweis()).toContain('Gross.md');
    expect(hinweis()).toContain('nicht in UTF-8');
  });

  it('Speichern, Speichern unter und das automatische Speichern schreiben nichts', async () => {
    await openInPane(0, [PFAD]);
    for (const weg of [() => saveTab(0, 0), () => saveTabAs(0, 0)]) {
      leereHinweis();
      expect(await weg()).toBe(false);
      erwarteHinweis();
    }
    state.autoSave = true;
    await performAutoSave();
    expect(speicherRufe).toEqual([]);
    erwarteNurLesbar();
  });

  it('Abhaken in der Lese-Ansicht ändert nichts und nennt den Grund', async () => {
    await openInPane(0, [PFAD]);
    setViewMode('rendered');
    leereHinweis();
    toggleTaskFromRendered(0, kaestchen());
    erwarteHinweis();
    erwarteNurLesbar();
  });

  it('nach dem Umwandeln in UTF-8 ist das Dokument wieder bearbeitbar', async () => {
    await openInPane(0, [PFAD]);
    setViewMode('source');
    leseAntwort = GANZ;
    await reloadFile(PFAD);
    toggleEditMode();
    tippe('Neu ');
    expect(reiter()).toMatchObject({ content: `Neu ${VOLL}`, dirty: true, keinUtf8: false });
  });

  it('Datei nach dem Laden umgewandelt: das Speichern scheitert, die Eingabe bleibt', async () => {
    const saetze = [];
    window.api.showSaveError = async (angabe) => saetze.push(angabe);
    leseAntwort = GANZ;
    await openInPane(0, [PFAD]);
    setViewMode('source');
    toggleEditMode();
    tippe('Neu ');
    expect(await saveTab(0, 0)).toBe(false);
    expect(speicherRufe).toHaveLength(1);
    expect(JSON.stringify(saetze)).toContain('keinUtf8');
    expect(reiter()).toMatchObject({ content: `Neu ${VOLL}`, dirty: true });
  });
});
