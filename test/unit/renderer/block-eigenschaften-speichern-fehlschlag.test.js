// @vitest-environment jsdom
// 4T-003135 (Epic 3E-000488): Gescheitertes Speichern der Block-Eigenschaften.
// Gemessen wird am echten Panel (block-props-panel.js mit seinen Nachbar-
// Modulen) an allen fünf Schreib-Stellen: Feld-Eingabe, Komplett-Übernahme
// eines Profils, Anker umbenennen, verwaiste Daten zuordnen und löschen. Je
// Stelle: die Meldung mit Grund, und dass das Panel danach zeigt, was wirklich
// in der Begleitdatei steht. Beim Umbenennen zusätzlich: Der Text des
// Dokuments ändert sich nur, wenn die Begleitdatei geschrieben ist.
//
// Ersetzt sind die Brücke zum Hauptprozess, das Editier-Feld des Dokuments
// (trägt nur Text und Schreibmarke), das Vorschlags-Menü (reicht seine
// Rückrufe heraus) und die Statusleiste, die nur mitschreibt.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const lauf = vi.hoisted(() => ({ hinweise: [], menue: null, folge: [] }));

// Vollständige Attrappe: Mit dem Original als Grundlage bände sich das
// Melde-Modul beim Laden des Originals an dessen echte Statusleiste.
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
const { sichereLetzteEingaben } =
  await import('../../../src/renderer/modules/app/letzte-eingaben.js');

const PFAD = 'C:/bereich/doku.md';
const TEXT = 'Erster Absatz ^a1\n\nZweiter Absatz ^b2\n';
// 4T-002575 (Bündel 3E-000494): Edit-Modus eingeschaltet; ohne ihn zeigt das
// Panel nur an und schreibt nicht.
const tab = { path: PFAD, content: TEXT, editMode: true };
let platte;
let antwort;

// Editier-Feld des Dokuments: Schreibmarke in der ersten Zeile (Anker a1).
const feld = {
  state: {
    selection: { main: { head: 0 } },
    doc: { toString: () => tab.content, lineAt: () => ({ number: 1 }) },
  },
  dispatch: vi.fn(() => lauf.folge.push('text')),
};

const els = () => getPaneEls(0);
const fehlerHinweise = () => lauf.hinweise.filter((h) => h.error).map((h) => h.text);
const meldung = (stelle, grund) => `${de[stelle]} ${de[grund]}`;
const wertFeld = () => els().blockPropsFields.querySelector('.properties-field-value input');
const kopie = (wert) => JSON.parse(JSON.stringify(wert));
// Die Meldung lädt die Statusleiste zur Laufzeit (schreib-meldung.js); erst
// nach diesem Import ist eine Zusicherung «ohne Meldung» aussagekräftig.
const ruhe = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
  await import('../../../src/renderer/modules/views/views.js');
  await new Promise((r) => setTimeout(r, 0));
};

panel.initBlockPropsPanel();

beforeEach(async () => {
  lauf.hinweise.length = 0;
  lauf.folge.length = 0;
  lauf.menue = null;
  feld.dispatch.mockClear();
  tab.content = TEXT;
  platte = {
    a1: { values: { titel: 'x' }, updated: null },
    weg: { values: { rest: 'verwaist' }, updated: null },
  };
  antwort = { ok: true };
  paneEditors[0] = feld;
  window.api.readBlockData = vi.fn(async () => ({ ok: true, blockData: kopie(platte) }));
  // Die Attrappe schreibt nur bei gelungener Antwort auf die «Platte».
  window.api.writeBlockData = vi.fn(async (_pfad, anker, werte) => {
    lauf.folge.push('begleitdatei');
    if (!antwort || antwort instanceof Error) throw antwort || new Error('weg');
    if (antwort.ok) {
      if (Object.keys(werte).length === 0) delete platte[anker];
      else platte[anker] = { values: kopie(werte), updated: null };
    }
    return antwort;
  });
  window.api.renameBlockAnchor = vi.fn(async (_pfad, von, nach) => {
    lauf.folge.push('begleitdatei');
    if (antwort.ok && platte[von]) {
      platte[nach] = platte[von];
      delete platte[von];
    }
    return antwort;
  });
  window.api.resolveEmbedTarget = async () => ({ ok: false });
  state.panes[0].tabs = [tab];
  state.panes[0].activeIndex = 0;
  state.blockProps.visibleByPane[0] = true;
  state.blockProps.activeAnchorByPane[0] = null;
  state.properties.profileByPane[0] = null;
  await panel.renderBlockProps(0);
  await ruhe();
});

describe('Block-Eigenschaften: gescheitertes Speichern wird gemeldet (4T-003135)', () => {
  it('Feld-Eingabe: Meldung mit Grund, der Datenstand folgt der Begleitdatei', async () => {
    expect(wertFeld().value).toBe('x');
    antwort = { ok: false, error: 'busy', code: 'busy' };
    wertFeld().value = 'y';
    speichern.scheduleSaveBlockProps(0);
    speichern.flushPendingSave(0);
    await ruhe();
    expect(fehlerHinweise()).toEqual([meldung('blockProps.saveFailed', 'save.writeBusyFile')]);
    expect(state.blockProps.dataByPane[0].a1.values).toEqual({ titel: 'x' });
    // Kein Feld hat den Fokus: Die Anzeige zeigt wieder den gespeicherten Wert.
    expect(wertFeld().value).toBe('x');
  });

  it('Feld-Eingabe während des Tippens: die Eingabe bleibt stehen', async () => {
    antwort = { ok: false, error: 'Unexpected token', code: 'defekt' };
    wertFeld().value = 'y';
    wertFeld().focus();
    speichern.scheduleSaveBlockProps(0);
    speichern.flushPendingSave(0);
    await ruhe();
    expect(fehlerHinweise()).toEqual([meldung('blockProps.saveFailed', 'save.writeDefect')]);
    expect(wertFeld().value).toBe('y');
    wertFeld().blur();
  });

  it('Feld-Eingabe, der Aufruf wirft: Meldung mit allgemeinem Grund', async () => {
    antwort = null;
    wertFeld().value = 'y';
    speichern.scheduleSaveBlockProps(0);
    speichern.flushPendingSave(0);
    await ruhe();
    expect(fehlerHinweise()).toEqual([meldung('blockProps.saveFailed', 'save.writeOther')]);
  });

  it('Komplett-Übernahme eines Profils: Meldung, die Felder des Profils erscheinen nicht', async () => {
    state.properties.profileByPane[0] = { fields: [] };
    panel.addBlockPropsField(0);
    expect(lauf.menue).not.toBeNull();
    antwort = { ok: false, error: 'collision', code: 'collision' };
    lauf.menue.onBulk({ map: { status: '', prio: '' } });
    await ruhe();
    expect(fehlerHinweise()).toEqual([meldung('blockProps.saveFailed', 'save.writeCollision')]);
    expect(state.blockProps.dataByPane[0].a1.values).toEqual({ titel: 'x' });
    expect(els().blockPropsFields.querySelectorAll('.properties-field')).toHaveLength(1);
  });

  it('Anker umbenennen: Meldung, der Text des Dokuments bleibt unverändert', async () => {
    antwort = { ok: false, error: 'busy', code: 'busy' };
    els().blockPropsRenameBtn.click();
    const eingabe = els().blockPropsAnchorbar.querySelector('.block-props-rename-input');
    eingabe.value = 'neu1';
    eingabe.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await ruhe();
    expect(fehlerHinweise()).toEqual([meldung('blockProps.renameFailed', 'save.writeBusyFile')]);
    expect(feld.dispatch).not.toHaveBeenCalled();
    expect(state.blockProps.activeAnchorByPane[0]).toBe('a1');
    expect(Object.keys(state.blockProps.dataByPane[0]).sort()).toEqual(['a1', 'weg']);
  });

  it('Wächter: gelungenes Umbenennen schreibt erst die Begleitdatei, dann den Text', async () => {
    els().blockPropsRenameBtn.click();
    const eingabe = els().blockPropsAnchorbar.querySelector('.block-props-rename-input');
    eingabe.value = 'neu1';
    eingabe.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await ruhe();
    expect(lauf.hinweise).toEqual([]);
    expect(lauf.folge).toEqual(['begleitdatei', 'text']);
    expect(window.api.renameBlockAnchor).toHaveBeenCalledWith(PFAD, 'a1', 'neu1');
    expect(Object.keys(platte).sort()).toEqual(['neu1', 'weg']);
  });

  it('Verwaiste Daten löschen: Meldung, der Eintrag bleibt sichtbar', async () => {
    expect(els().blockPropsOrphansList.querySelectorAll('.block-props-orphan')).toHaveLength(1);
    antwort = { ok: false, error: 'busy', code: 'busy' };
    els().blockPropsOrphansList.querySelector('.block-props-orphan-delete').click();
    await ruhe();
    expect(fehlerHinweise()).toEqual([meldung('blockProps.saveFailed', 'save.writeBusyFile')]);
    expect(els().blockPropsOrphansList.querySelectorAll('.block-props-orphan')).toHaveLength(1);
    expect(state.blockProps.dataByPane[0].weg.values).toEqual({ rest: 'verwaist' });
  });

  it('Verwaiste Daten zuordnen: Meldung, der Eintrag bleibt verwaist', async () => {
    antwort = { ok: false, error: 'suspended' };
    const auswahl = els().blockPropsOrphansList.querySelector('.block-props-orphan-assign');
    auswahl.value = 'b2';
    auswahl.dispatchEvent(new Event('change'));
    await ruhe();
    expect(fehlerHinweise()).toEqual([meldung('blockProps.saveFailed', 'save.writeDefect')]);
    expect(Object.keys(state.blockProps.dataByPane[0]).sort()).toEqual(['a1', 'weg']);
    expect(els().blockPropsOrphansList.querySelectorAll('.block-props-orphan')).toHaveLength(1);
  });

  it('Wächter: gelungenes Speichern, Zuordnen und Löschen bleiben ohne Meldung', async () => {
    wertFeld().value = 'y';
    speichern.scheduleSaveBlockProps(0);
    speichern.flushPendingSave(0);
    await ruhe();
    expect(platte.a1.values).toEqual({ titel: 'y' });
    els().blockPropsOrphansList.querySelector('.block-props-orphan-delete').click();
    await ruhe();
    expect(platte.weg).toBeUndefined();
    expect(els().blockPropsOrphansList.querySelectorAll('.block-props-orphan')).toHaveLength(0);
    expect(lauf.hinweise).toEqual([]);
  });
});

describe('Block-Eigenschaften: letzte Zeichen vor dem Schließen des Fensters (4T-003458)', () => {
  it('die Eingabe steht in der Begleitdatei, bevor das Schließen weitergeht', async () => {
    const schreibe = window.api.writeBlockData;
    window.api.writeBlockData = vi.fn(async (...args) => {
      await new Promise((r) => setTimeout(r, 20));
      return schreibe(...args);
    });
    wertFeld().value = 'y';
    speichern.scheduleSaveBlockProps(0);
    await sichereLetzteEingaben(async () => 'cancel');
    expect(platte.a1.values.titel).toBe('y');
    expect(window.api.writeBlockData).toHaveBeenCalledTimes(1);
  });
});
