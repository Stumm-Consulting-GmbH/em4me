// @vitest-environment jsdom
// 4T-003135 (Epic 3E-000488): Gescheitertes Speichern der Dokument-Notiz
// (notes-panel.js). Gemessen wird am echten Panel-Modul: die Meldung mit
// Grund, der erneute Versuch beim Verlassen des Felds, der Bezugsstand nach
// einem Fehlschlag, die eigene Rundmeldung vor und nach der Antwort, der
// Dokumentwechsel ohne Dialog und der Neuaufbau für dasselbe Dokument.
//
// Echt laufen das Panel, sein Zustand (app-state.js), die Entscheidung
// notes-sync.js und die Meldung schreib-meldung.js. Ersetzt sind das
// Editier-Feld (eine Attrappe, die nur den Text trägt), die Brücke zum
// Hauptprozess und die Statusleiste, die nur mitschreibt.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const lauf = vi.hoisted(() => ({ hinweise: [], felder: [], dialoge: 0 }));

// Das Feld-Objekt ist eine Attrappe; die statischen Bausteine der echten
// Klasse (Dekorationen, Themen), die andere Module beim Laden lesen, bleiben
// über die Vererbungs-Kette erreichbar.
vi.mock('@codemirror/view', async (importOriginal) => {
  const echt = await importOriginal();
  class FeldAttrappe {
    constructor({ state, parent }) {
      this.state = state;
      this.dom = document.createElement('div');
      this.contentDOM = document.createElement('div');
      this.dom.appendChild(this.contentDOM);
      parent.appendChild(this.dom);
      this.hasFocus = false;
      lauf.felder.push(this);
    }
    setState(state) {
      this.state = state;
    }
    requestMeasure() {}
  }
  Object.setPrototypeOf(FeldAttrappe, echt.EditorView);
  return { ...echt, EditorView: FeldAttrappe };
});
vi.mock('../../../src/renderer/modules/editor/editor.js', () => ({
  createNotesEditorState: ({ content, onDocChanged }) => ({
    doc: { toString: () => content },
    onDocChanged,
  }),
  applySpellcheckToView: () => {},
  setzeNotizPlatzhalter: () => {},
}));
vi.mock('../../../src/renderer/modules/editor/editor-context-menu.js', () => ({
  showEditorContextMenu: () => {},
}));
vi.mock('../../../src/renderer/modules/render-mermaid.js', () => ({
  applyTeilbaumSchritte: () => {},
}));
vi.mock('../../../src/renderer/modules/panels/panels.js', () => ({
  applySidebarVisibility: () => {},
}));
vi.mock('../../../src/renderer/modules/tabs/tabs.js', () => ({
  reportMenuStateNow: () => {},
}));
vi.mock('../../../src/renderer/modules/sidebar-layout.js', () => ({
  ensurePanelTabActive: async () => {},
  registerSidebarPanel: () => {},
}));
vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (key, opts) => lauf.hinweise.push({ key, ...opts }),
  persistSetting: async () => true,
  isAllEmpty: () => false,
}));
// Kein Weg dieses Vorgangs darf einen Dialog öffnen (Entscheidung E1).
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showConfirmDialog: async () => {
    lauf.dialoge += 1;
    return false;
  },
}));

// Notiz-Abschnitt beider Spalten, wie ihn index.html trägt; er muss stehen,
// bevor app-state.js die Elemente der Spalten einsammelt.
for (const gruppe of document.querySelectorAll('.pane-group')) {
  gruppe.insertAdjacentHTML(
    'beforeend',
    `<section class="sidebar-notes">
       <button class="notes-preview-toggle"></button>
       <div class="notes-empty" hidden></div>
       <div class="notes-suspended" hidden></div>
       <div class="notes-conflict" hidden></div>
       <div class="notes-editor"></div>
       <div class="notes-preview" hidden></div>
     </section>`,
  );
}

const { state, getPaneEls } = await import('../../../src/renderer/modules/app/app-state.js');
const panel = await import('../../../src/renderer/modules/panels/notes-panel.js');

const tabA = { path: 'C:/bereich/a.md', content: '' };
const tabB = { path: 'C:/bereich/b.md', content: '' };
const platte = new Map();
let antworten = [];
let rundmeldungVorAntwort = true;

// Das Feld der ersten Spalte; `tippe` stellt die Eingabe des Anwenders nach.
const feld = () => lauf.felder[0];
const feldText = () => feld().state.doc.toString();
function tippe(text) {
  const { onDocChanged } = feld().state;
  feld().state = { doc: { toString: () => text }, onDocChanged };
  onDocChanged();
}
const verlasseFeld = () => feld().contentDOM.dispatchEvent(new Event('blur'));
const fehlerHinweise = () => lauf.hinweise.filter((h) => h.error);

panel.initNotesPanel();

beforeEach(async () => {
  vi.useFakeTimers();
  lauf.hinweise.length = 0;
  lauf.dialoge = 0;
  platte.clear();
  platte.set(tabA.path, 'alt');
  platte.set(tabB.path, 'Notiz von B');
  antworten = [];
  rundmeldungVorAntwort = true;
  window.api.renderMarkdown = (text) => text;
  window.api.readNote = vi.fn(async (pfad) => ({
    ok: true,
    note: platte.has(pfad) ? { text: platte.get(pfad) } : null,
  }));
  // Der Hauptprozess schickt die Rundmeldung VOR der Antwort und nur nach
  // gelungenem Schreiben; die Attrappe hält sich daran.
  window.api.writeNote = vi.fn(async (pfad, text) => {
    const antwort = antworten.length > 0 ? antworten.shift() : { ok: true };
    if (antwort instanceof Error) throw antwort;
    if (antwort.ok) {
      platte.set(pfad, text);
      if (rundmeldungVorAntwort) panel.handleNoteChanged({ path: pfad, note: { text } });
    }
    return antwort;
  });
  state.panes[0].tabs = [tabA, tabB];
  state.panes[0].activeIndex = 0;
  state.notes.visibleByPane[0] = true;
  state.notes.previewByPane[0] = false;
  await panel.renderNotes(0);
  await vi.advanceTimersByTimeAsync(0);
  lauf.hinweise.length = 0;
  window.api.writeNote.mockClear();
});

afterEach(async () => {
  // Offene Merke und Zeitgeber der Spalte abbauen: ein gelungenes Schreiben.
  antworten = [];
  tippe('aufgeräumt');
  await vi.advanceTimersByTimeAsync(600);
  vi.useRealTimers();
});

describe('Notiz: gescheitertes Speichern wird gemeldet (4T-003135)', () => {
  it('Fehlschlag zeigt die Meldung mit Grund', async () => {
    antworten = [{ ok: false, error: 'busy', code: 'busy' }];
    tippe('neu');
    await vi.advanceTimersByTimeAsync(600);
    expect(window.api.writeNote).toHaveBeenCalledTimes(1);
    expect(fehlerHinweise()).toHaveLength(1);
    expect(fehlerHinweise()[0].text).toBe(`${de['notes.saveFailed']} ${de['save.writeBusyFile']}`);
    expect(fehlerHinweise()[0].duration).toBe(5000);
    expect(feldText()).toBe('neu');
  });

  it('eine defekte Begleitdatei und eine Ausnahme nennen ihren Grund', async () => {
    antworten = [{ ok: false, error: 'Unexpected token', code: 'defekt' }, new Error('weg')];
    tippe('eins');
    await vi.advanceTimersByTimeAsync(600);
    tippe('zwei');
    await vi.advanceTimersByTimeAsync(600);
    expect(fehlerHinweise().map((h) => h.text)).toEqual([
      `${de['notes.saveFailed']} ${de['save.writeDefect']}`,
      `${de['notes.saveFailed']} ${de['save.writeOther']}`,
    ]);
  });

  it('nach Fehlschlag schreibt das Verlassen des Felds erneut', async () => {
    antworten = [{ ok: false, error: 'busy', code: 'busy' }];
    tippe('neu');
    await vi.advanceTimersByTimeAsync(600);
    expect(platte.get(tabA.path)).toBe('alt');
    verlasseFeld();
    await vi.advanceTimersByTimeAsync(0);
    expect(window.api.writeNote).toHaveBeenCalledTimes(2);
    expect(window.api.writeNote).toHaveBeenLastCalledWith(tabA.path, 'neu');
    expect(platte.get(tabA.path)).toBe('neu');
    // Nach dem gelungenen Versuch ist die Merke fort: Ein weiteres Verlassen
    // schreibt nicht noch einmal.
    verlasseFeld();
    await vi.advanceTimersByTimeAsync(0);
    expect(window.api.writeNote).toHaveBeenCalledTimes(2);
  });

  it('nach Fehlschlag steht der Bezugsstand auf dem letzten geschriebenen Text', async () => {
    antworten = [{ ok: false, error: 'collision', code: 'collision' }];
    tippe('lokal');
    await vi.advanceTimersByTimeAsync(600);
    expect(state.notes.baselineByPane[0]).toBe('alt');
    // Eine fremde Änderung trifft jetzt auf ungespeicherten Text: Hinweis statt
    // stiller Übernahme, der Text bleibt.
    panel.handleNoteChanged({ path: tabA.path, note: { text: 'fremd' } });
    expect(getPaneEls(0).notesConflict.hidden).toBe(false);
    expect(feldText()).toBe('lokal');
  });

  it('späte eigene Rundmeldung setzt das Feld nicht zurück', async () => {
    // Das erste Schreiben dauert länger als die Wartezeit der Eingabe; der
    // Anwender schreibt weiter, ein zweites Schreiben läuft an, dann erst kommt
    // die Rundmeldung des ersten.
    let loeseErstes;
    window.api.writeNote = vi.fn(
      (pfad, text) =>
        new Promise((resolve) => {
          if (text === 'eins') {
            loeseErstes = () => {
              panel.handleNoteChanged({ path: pfad, note: { text } });
              resolve({ ok: true });
            };
          } else {
            resolve({ ok: true });
          }
        }),
    );
    tippe('eins');
    await vi.advanceTimersByTimeAsync(600);
    tippe('eins zwei');
    await vi.advanceTimersByTimeAsync(600);
    loeseErstes();
    await vi.advanceTimersByTimeAsync(0);
    expect(feldText()).toBe('eins zwei');
    expect(getPaneEls(0).notesConflict.hidden).toBe(true);
    expect(state.notes.baselineByPane[0]).toBe('eins zwei');
  });

  it('Wächter: Erfolg ohne Meldung, der Bezugsstand folgt dem Geschriebenen', async () => {
    tippe('neu');
    await vi.advanceTimersByTimeAsync(600);
    expect(lauf.hinweise).toEqual([]);
    expect(platte.get(tabA.path)).toBe('neu');
    expect(state.notes.baselineByPane[0]).toBe('neu');
  });

  it('Wächter: eigene Rundmeldung vor der Antwort erzeugt keinen Konflikt-Hinweis', async () => {
    tippe('neu');
    await vi.advanceTimersByTimeAsync(600);
    expect(getPaneEls(0).notesConflict.hidden).toBe(true);
    expect(feldText()).toBe('neu');
  });

  it('Wächter: eine fremde Änderung ohne lokalen Stand wird weiter still übernommen', async () => {
    panel.handleNoteChanged({ path: tabA.path, note: { text: 'fremd' } });
    expect(feldText()).toBe('fremd');
    expect(state.notes.baselineByPane[0]).toBe('fremd');
    expect(getPaneEls(0).notesConflict.hidden).toBe(true);
  });

  it('Dokumentwechsel nach Fehlschlag: ein Versuch, kein Dialog, bei Erfolg nichts verloren', async () => {
    antworten = [{ ok: false, error: 'busy', code: 'busy' }];
    tippe('neu');
    await vi.advanceTimersByTimeAsync(600);
    lauf.hinweise.length = 0;
    state.panes[0].activeIndex = 1;
    await panel.renderNotes(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(window.api.writeNote).toHaveBeenLastCalledWith(tabA.path, 'neu');
    expect(platte.get(tabA.path)).toBe('neu');
    expect(feldText()).toBe('Notiz von B');
    expect(lauf.dialoge).toBe(0);
    expect(lauf.hinweise).toEqual([]);
  });

  it('Dokumentwechsel, der Versuch scheitert wieder: die Meldung nennt den Verlust', async () => {
    antworten = [
      { ok: false, error: 'busy', code: 'busy' },
      { ok: false, error: 'busy', code: 'busy' },
    ];
    tippe('neu');
    await vi.advanceTimersByTimeAsync(600);
    lauf.hinweise.length = 0;
    state.panes[0].activeIndex = 1;
    await panel.renderNotes(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(fehlerHinweise().map((h) => h.text)).toEqual([
      `${de['notes.saveFailedLost']} ${de['save.writeBusyFile']}`,
    ]);
    expect(lauf.dialoge).toBe(0);
    // Die Merke gilt dem verlassenen Dokument und ist fort: Das Verlassen des
    // Felds schreibt den Text von B nicht in die Notiz von A.
    window.api.writeNote.mockClear();
    verlasseFeld();
    await vi.advanceTimersByTimeAsync(0);
    expect(window.api.writeNote).not.toHaveBeenCalled();
  });

  it('Neuaufbau für dasselbe Dokument lässt den ungespeicherten Text stehen', async () => {
    antworten = [
      { ok: false, error: 'busy', code: 'busy' },
      { ok: false, error: 'busy', code: 'busy' },
    ];
    tippe('neu');
    await vi.advanceTimersByTimeAsync(600);
    // Anlass wie ein Umbau der Seitenleiste: derselbe Reiter bleibt aktiv.
    panel.applyNotesVisibility(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(feldText()).toBe('neu');
    expect(window.api.writeNote).toHaveBeenCalledTimes(2);
  });
});
