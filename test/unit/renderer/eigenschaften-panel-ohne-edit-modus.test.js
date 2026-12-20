// @vitest-environment jsdom
// 4T-002575 (Bündel 3E-000494): Das Block-Eigenschaften-Panel schreibt ohne
// eingeschalteten Edit-Modus (Stift in der Statusleiste aus) nicht, weder in
// den Text noch in die Begleitdatei; mit Edit-Modus wirkt jeder Handgriff wie
// bisher. Gemessen am echten Panel (block-props-panel.js mit seinen Nachbar-
// Modulen) je Schreibweg: Anker anlegen, Anker umbenennen, Feldwert ändern,
// Feld hinzufügen, Komplett-Übernahme eines Profils, verwaiste Daten zuordnen
// und löschen. Dazu die sichtbare Begründung, die Folge des Stifts und die
// Folge der Schreibmarke ohne Edit-Modus.
//
// Ersetzt sind die Brücke zum Hauptprozess, das Editier-Feld des Dokuments
// (echter Editor-Zustand, Schreiben wird nur mitgeschrieben), das
// Vorschlags-Menü (reicht seine Rückrufe heraus) und die Statusleiste.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const lauf = vi.hoisted(() => ({ hinweise: [], menue: null }));

vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (key, opts) => lauf.hinweise.push({ key, ...opts }),
  persistSetting: async () => true,
  isAllEmpty: () => false,
}));
vi.mock(
  '../../../src/renderer/modules/properties/properties-suggest.js',
  async (importOriginal) => ({
    ...(await importOriginal()),
    openFieldSuggestMenu: (_anker, _gruppen, rueckrufe) => {
      lauf.menue = rueckrufe;
    },
  }),
);
vi.mock('../../../src/renderer/modules/properties/properties-types.js', async (importOriginal) => ({
  ...(await importOriginal()),
  refreshProfileResolution: async () => {},
}));

// Abschnitt der Block-Eigenschaften beider Spalten, wie ihn index.html trägt.
for (const gruppe of document.querySelectorAll('.pane-group')) {
  gruppe.insertAdjacentHTML(
    'beforeend',
    `<section class="sidebar-blockprops">
       <div class="block-props-empty" hidden></div>
       <div class="block-props-suspended" hidden></div>
       <div class="block-props-anchorbar">
         <select class="block-props-anchor-select"></select>
         <button type="button" class="block-props-rename-btn"></button>
       </div>
       <div class="block-props-no-anchor" hidden>
         <button type="button" class="block-props-create-btn"></button>
       </div>
       <div class="block-props-duplicate" hidden></div>
       <div class="block-props-fields"></div>
       <button type="button" class="block-props-add-btn"></button>
       <div class="block-props-orphans" hidden>
         <div class="block-props-orphans-list"></div>
       </div>
     </section>`,
  );
}

const { state, getPaneEls } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const panel = await import('../../../src/renderer/modules/properties/block-props-panel.js');
const speichern = await import('../../../src/renderer/modules/properties/block-props-save.js');

const PFAD = 'C:/bereich/doku.md';
// Zeile 1 trägt den Anker a1, Zeile 3 ist ein Block ohne Anker, Zeile 5 trägt b2.
const TEXT = 'Erster Absatz ^a1\n\nZweiter Absatz ohne Anker\n\nDritter Absatz ^b2\n';
const tab = { path: PFAD, content: TEXT, viewMode: 'source', editMode: false };
let platte;

// Editier-Feld des Dokuments mit echtem Editor-Zustand; Schreiben wird nur
// mitgeschrieben, damit jeder Fall vom selben Text ausgeht.
const feld = { state: null, dispatch: vi.fn(), focus: () => {} };
function setzeSchreibmarke(zeile) {
  const doc = EditorState.create({ doc: tab.content }).doc;
  feld.state = EditorState.create({ doc: tab.content, selection: { anchor: doc.line(zeile).to } });
}

const els = () => getPaneEls(0);
const kopie = (wert) => JSON.parse(JSON.stringify(wert));
const wertFeld = () => els().blockPropsFields.querySelector('.properties-field-value input');
const hinweis = () => els().blockPropsSection.querySelector('.block-props-readonly-hint');
const textGeschrieben = () => feld.dispatch.mock.calls.some(([tr]) => tr && tr.changes);
const ruhe = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

// Öffnet das Panel für die Schreibmarke in `zeile` mit dem Edit-Modus `an`.
async function oeffne({ an, zeile = 1 }) {
  tab.editMode = an;
  setzeSchreibmarke(zeile);
  await panel.renderBlockProps(0);
  await ruhe();
}

// Schaltet den Stift um und lässt das Panel folgen, wie es der Beobachter des
// Editors beim Wechsel des Schreibschutzes anstößt (editor.js).
async function stift(an) {
  tab.editMode = an;
  panel.scheduleBlockPropsRender(0);
  await new Promise((r) => setTimeout(r, 250));
}

panel.initBlockPropsPanel();

beforeEach(() => {
  lauf.hinweise.length = 0;
  lauf.menue = null;
  feld.dispatch.mockClear();
  tab.content = TEXT;
  tab.viewMode = 'source';
  tab.manualPage = false;
  platte = {
    a1: { values: { titel: 'x' }, updated: null },
    weg: { values: { rest: 'verwaist' }, updated: null },
  };
  paneEditors[0] = feld;
  window.api.readBlockData = vi.fn(async () => ({ ok: true, blockData: kopie(platte) }));
  window.api.writeBlockData = vi.fn(async () => ({ ok: true }));
  window.api.renameBlockAnchor = vi.fn(async () => ({ ok: true }));
  window.api.resolveEmbedTarget = async () => ({ ok: false });
  state.panes[0].tabs = [tab];
  state.panes[0].activeIndex = 0;
  state.blockProps.visibleByPane[0] = true;
  state.blockProps.activeAnchorByPane[0] = null;
  state.properties.profileByPane[0] = null;
});

describe('Block-Eigenschaften ohne Edit-Modus: kein Schreibweg wirkt (4T-002575)', () => {
  it('Anker anlegen: ohne Edit-Modus kein Angebot und kein Text', async () => {
    await oeffne({ an: false, zeile: 3 });
    expect(els().blockPropsNoAnchor.hidden).toBe(true);
    els().blockPropsCreateBtn.click();
    expect(textGeschrieben()).toBe(false);
  });

  it('Anker anlegen: mit Edit-Modus wie bisher', async () => {
    await oeffne({ an: true, zeile: 3 });
    expect(els().blockPropsNoAnchor.hidden).toBe(false);
    els().blockPropsCreateBtn.click();
    expect(textGeschrieben()).toBe(true);
  });

  it('Anker umbenennen: ohne Edit-Modus kein Knopf, kein Eingabefeld, nichts geschrieben', async () => {
    await oeffne({ an: false });
    expect(state.blockProps.activeAnchorByPane[0]).toBe('a1');
    expect(els().blockPropsRenameBtn.hidden).toBe(true);
    els().blockPropsRenameBtn.click();
    expect(els().blockPropsAnchorbar.querySelector('.block-props-rename-input')).toBeNull();
    expect(window.api.renameBlockAnchor).not.toHaveBeenCalled();
    expect(textGeschrieben()).toBe(false);
  });

  it('Anker umbenennen: Stift während der Eingabe ausgeschaltet, nichts geschrieben', async () => {
    await oeffne({ an: true });
    els().blockPropsRenameBtn.click();
    const eingabe = els().blockPropsAnchorbar.querySelector('.block-props-rename-input');
    eingabe.value = 'neu1';
    tab.editMode = false;
    eingabe.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await ruhe();
    expect(window.api.renameBlockAnchor).not.toHaveBeenCalled();
    expect(textGeschrieben()).toBe(false);
  });

  it('Anker umbenennen: mit Edit-Modus wie bisher', async () => {
    await oeffne({ an: true });
    expect(els().blockPropsRenameBtn.hidden).toBe(false);
    els().blockPropsRenameBtn.click();
    const eingabe = els().blockPropsAnchorbar.querySelector('.block-props-rename-input');
    eingabe.value = 'neu1';
    eingabe.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await ruhe();
    expect(window.api.renameBlockAnchor).toHaveBeenCalledWith(PFAD, 'a1', 'neu1');
    expect(textGeschrieben()).toBe(true);
  });

  it('Feldwert ändern: ohne Edit-Modus gesperrt und ohne Speichern', async () => {
    await oeffne({ an: false });
    expect(wertFeld().disabled).toBe(true);
    wertFeld().value = 'y';
    speichern.scheduleSaveBlockProps(0);
    speichern.flushPendingSave(0);
    await ruhe();
    expect(window.api.writeBlockData).not.toHaveBeenCalled();
  });

  it('Feldwert ändern: mit Edit-Modus wie bisher', async () => {
    await oeffne({ an: true });
    expect(wertFeld().disabled).toBe(false);
    wertFeld().value = 'y';
    speichern.scheduleSaveBlockProps(0);
    speichern.flushPendingSave(0);
    await ruhe();
    expect(window.api.writeBlockData).toHaveBeenCalledWith(PFAD, 'a1', { titel: 'y' });
  });

  it('Feld hinzufügen: ohne Edit-Modus kein Knopf und keine neue Zeile', async () => {
    await oeffne({ an: false });
    expect(els().blockPropsAddBtn.hidden).toBe(true);
    panel.addBlockPropsField(0);
    expect(els().blockPropsFields.querySelectorAll('.properties-field')).toHaveLength(1);
  });

  it('Feld hinzufügen: mit Edit-Modus wie bisher', async () => {
    await oeffne({ an: true });
    expect(els().blockPropsAddBtn.hidden).toBe(false);
    panel.addBlockPropsField(0);
    expect(els().blockPropsFields.querySelectorAll('.properties-field')).toHaveLength(2);
  });

  it('Profil-Menü: Stift bei offenem Menü ausgeschaltet, weder Übernahme noch neues Feld', async () => {
    state.properties.profileByPane[0] = { fields: [] };
    await oeffne({ an: true });
    panel.addBlockPropsField(0);
    expect(lauf.menue).not.toBeNull();
    tab.editMode = false;
    await lauf.menue.onBulk({ map: { status: '' } });
    lauf.menue.onSuggestion({ name: 'status', type: 'string' });
    lauf.menue.onCustom();
    await ruhe();
    expect(window.api.writeBlockData).not.toHaveBeenCalled();
    expect(els().blockPropsFields.querySelectorAll('.properties-field')).toHaveLength(1);
  });

  it('Profil-Menü: mit Edit-Modus übernimmt die Komplett-Übernahme wie bisher', async () => {
    state.properties.profileByPane[0] = { fields: [] };
    await oeffne({ an: true });
    panel.addBlockPropsField(0);
    await lauf.menue.onBulk({ map: { status: '' } });
    await ruhe();
    expect(window.api.writeBlockData).toHaveBeenCalledWith(PFAD, 'a1', { titel: 'x', status: '' });
  });

  it('Verwaiste Daten: ohne Edit-Modus weder Zuordnen noch Löschen angeboten', async () => {
    await oeffne({ an: false });
    const liste = els().blockPropsOrphansList;
    expect(liste.querySelectorAll('.block-props-orphan')).toHaveLength(1);
    expect(liste.querySelector('.block-props-orphan-assign')).toBeNull();
    expect(liste.querySelector('.block-props-orphan-delete')).toBeNull();
  });

  it('Verwaiste Daten: Stift ausgeschaltet vor dem Handgriff, nichts geschrieben', async () => {
    await oeffne({ an: true });
    tab.editMode = false;
    const auswahl = els().blockPropsOrphansList.querySelector('.block-props-orphan-assign');
    auswahl.value = 'b2';
    auswahl.dispatchEvent(new Event('change'));
    els().blockPropsOrphansList.querySelector('.block-props-orphan-delete').click();
    await ruhe();
    expect(window.api.renameBlockAnchor).not.toHaveBeenCalled();
    expect(window.api.writeBlockData).not.toHaveBeenCalled();
  });

  it('Verwaiste Daten: mit Edit-Modus zuordnen und löschen wie bisher', async () => {
    await oeffne({ an: true });
    const auswahl = els().blockPropsOrphansList.querySelector('.block-props-orphan-assign');
    auswahl.value = 'b2';
    auswahl.dispatchEvent(new Event('change'));
    await ruhe();
    expect(window.api.renameBlockAnchor).toHaveBeenCalledWith(PFAD, 'weg', 'b2');
    platte = { a1: platte.a1, weg2: { values: { rest: 'z' }, updated: null } };
    await panel.renderBlockProps(0);
    await ruhe();
    els().blockPropsOrphansList.querySelector('.block-props-orphan-delete').click();
    await ruhe();
    expect(window.api.writeBlockData).toHaveBeenCalledWith(PFAD, 'weg2', {});
  });
});

describe('Block-Eigenschaften ohne Edit-Modus: Begründung und Folge (4T-002575)', () => {
  it('ohne Edit-Modus nennt das Panel den Grund, mit Edit-Modus nicht', async () => {
    await oeffne({ an: false });
    expect(hinweis()).not.toBeNull();
    expect(hinweis().hidden).toBe(false);
    expect(hinweis().getAttribute('data-i18n')).toBe('blockProps.readOnlyHint');
    await oeffne({ an: true });
    expect(hinweis().hidden).toBe(true);
  });

  it('in der Lese-Ansicht derselbe Grund, auf Handbuch-Seiten der des Handbuchs', async () => {
    tab.viewMode = 'rendered';
    await oeffne({ an: false });
    expect(hinweis().getAttribute('data-i18n')).toBe('blockProps.readOnlyHint');
    tab.manualPage = true;
    await oeffne({ an: false });
    expect(hinweis().getAttribute('data-i18n')).toBe('manual.editDisabled');
    expect(hinweis().textContent).toBe(de['manual.editDisabled']);
  });

  it('der Stift schaltet das Panel ohne weiteren Anstoß um, in beide Richtungen', async () => {
    await oeffne({ an: false });
    expect(wertFeld().disabled).toBe(true);
    await stift(true);
    expect(wertFeld().disabled).toBe(false);
    expect(els().blockPropsRenameBtn.hidden).toBe(false);
    expect(hinweis().hidden).toBe(true);
    await stift(false);
    expect(wertFeld().disabled).toBe(true);
    expect(els().blockPropsRenameBtn.hidden).toBe(true);
    expect(hinweis().hidden).toBe(false);
  });

  it('eine mit Edit-Modus getippte Eingabe wird beim Ausschalten noch gespeichert', async () => {
    await oeffne({ an: true });
    wertFeld().value = 'y';
    speichern.scheduleSaveBlockProps(0);
    await stift(false);
    await ruhe();
    expect(window.api.writeBlockData).toHaveBeenCalledWith(PFAD, 'a1', { titel: 'y' });
  });

  it('ohne Edit-Modus folgt das Panel weiter der Schreibmarke', async () => {
    await oeffne({ an: false, zeile: 5 });
    expect(state.blockProps.activeAnchorByPane[0]).toBe('b2');
    setzeSchreibmarke(1);
    await stift(false);
    expect(state.blockProps.activeAnchorByPane[0]).toBe('a1');
  });
});
