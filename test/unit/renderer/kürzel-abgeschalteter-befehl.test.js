// @vitest-environment jsdom
// 4T-003403 (Nachtrag Fehler-Release 2): Ein Kürzel, das der Anwender selbst
// auf einen Befehl gelegt hat, fällt nicht an die Standard-Belegung des
// Editors durch, wenn der Befehl mit seiner Erweiterung abgeschaltet ist.
//
// Anlass: Der Befehl «Anmerkung (Critic Markup)» (`format.comment`, bis
// Release 2 «Kommentar») hängt seit 4T-003196 an der Erweiterung «Critic
// Markup». Trug er ein eigenes Kürzel, etwa Strg+Umschalt+K, und war die
// Erweiterung aus (auch in den Modi Einsteiger und Fortgeschritten), löschte
// derselbe Tastendruck die ganze Zeile, weil `deleteLine` der Standard-
// Belegung die Taste übernahm.
//
// Gemessen an einer echten EditorView mit den Belegungen der Anwendung
// (`createEditorState` aus editor.js); der Tastendruck läuft über
// `runScopeHandlers`, also durch dieselbe Tastenbelegung wie ein echter
// Druck im Editor. Muster der Bauart: listen-zeilenumbruch.test.js.
//
// Lesart zur Standard-Belegung eines abgeschalteten Befehls: In 1.166.1 fiel
// sie an den Editor durch (buildEditorCommandKeymap war dort wortgleich); das
// bleibt so. Die Kommentare zu `list.moveUp` in editor-keymaps.js verlangen
// genau dieses Durchfallen (Alt+Pfeil verschiebt dann die Zeile).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import './api-stub.js';

const { EditorView, runScopeHandlers } = await import('@codemirror/view');
const { createEditorState } = await import('../../../src/renderer/modules/editor/editor.js');
const { state: fensterZustand } = await import('../../../src/renderer/modules/app/app-state.js');
const lebenszyklus =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');

const offen = [];

// Echte View; das Wort «Wort» in der zweiten Zeile ist markiert.
function ansicht() {
  const doc = 'Erste Zeile\nEin Wort hier\nLetzte Zeile';
  const view = new EditorView({
    state: createEditorState({ content: doc, readOnly: false }),
    parent: document.body,
  });
  offen.push(view);
  const von = doc.indexOf('Wort');
  view.dispatch({ selection: { anchor: von, head: von + 'Wort'.length } });
  return view;
}

function taste(view, key, { ctrl = false, shift = false, alt = false, keyCode = 0 } = {}) {
  const event = new KeyboardEvent('keydown', {
    key,
    keyCode,
    ctrlKey: ctrl,
    shiftKey: shift,
    altKey: alt,
    bubbles: true,
    cancelable: true,
  });
  return runScopeHandlers(view, event, 'editor');
}

const strgUmschaltK = (view) => taste(view, 'K', { ctrl: true, shift: true, keyCode: 75 });
const text = (view) => view.state.doc.toString();

// Belegungen und Schalt-Zustand setzen, bevor die View entsteht; die
// Tastenbelegung der Befehle wird beim Aufbau des Zustands gelesen.
async function lage({ belegung = {}, abgeschaltet = [] } = {}) {
  fensterZustand.hotkeyOverrides = belegung;
  await lebenszyklus.applyExtensionsState(abgeschaltet, { persist: false });
  return ansicht();
}

beforeEach(async () => {
  lebenszyklus.resetExtensionStateForTests();
  await lebenszyklus.applyExtensionsState([], { persist: false });
  fensterZustand.hotkeyOverrides = {};
});

afterEach(() => {
  while (offen.length) offen.pop().destroy();
  fensterZustand.hotkeyOverrides = {};
});

describe('Eigenes Kürzel eines abgeschalteten Befehls (4T-003403)', () => {
  it('Critic Markup aus: Strg+Umschalt+K auf «Anmerkung» wird geschluckt, die Zeile bleibt', async () => {
    const view = await lage({
      belegung: { 'format.comment': 'Ctrl+Shift+K' },
      abgeschaltet: ['critic-markup'],
    });
    const vorher = text(view);
    expect(strgUmschaltK(view)).toBe(true);
    expect(text(view)).toBe(vorher);
  });

  it('Gegenprobe Critic Markup an: dasselbe Kürzel setzt die Anmerkung', async () => {
    const view = await lage({ belegung: { 'format.comment': 'Ctrl+Shift+K' } });
    expect(strgUmschaltK(view)).toBe(true);
    expect(text(view)).toBe('Erste Zeile\nEin {>>Wort<<} hier\nLetzte Zeile');
  });

  it('Gegenprobe ohne eigene Belegung: Strg+Umschalt+K löscht wie bisher die Zeile', async () => {
    const view = await lage({ abgeschaltet: ['critic-markup'] });
    expect(strgUmschaltK(view)).toBe(true);
    expect(text(view)).toBe('Erste Zeile\nLetzte Zeile');
  });

  it('allgemein: auch das eigene Kürzel eines abgeschalteten App-Befehls wird geschluckt', async () => {
    // «Graph-Panel ein/aus» läuft nicht über die Editor-Belegung, sondern über
    // den Kommando-Verteiler des Fensters; abgeschaltet fiel die Taste
    // ebenso an `deleteLine` durch.
    const view = await lage({
      belegung: { 'view.toggleGraphPanel': 'Ctrl+Shift+K' },
      abgeschaltet: ['graph-view'],
    });
    const vorher = text(view);
    expect(strgUmschaltK(view)).toBe(true);
    expect(text(view)).toBe(vorher);
  });

  it('Standard-Belegung eines abgeschalteten Befehls fällt weiter an den Editor durch (wie 1.166.1)', async () => {
    // `list.moveUp` (Erweiterung «Outliner», Vorgabe Alt+Pfeil hoch): ohne die
    // Erweiterung verschiebt die Standard-Belegung die Zeile nach oben.
    const view = await lage({ abgeschaltet: ['outliner'] });
    expect(taste(view, 'ArrowUp', { alt: true })).toBe(true);
    expect(text(view)).toBe('Ein Wort hier\nErste Zeile\nLetzte Zeile');
  });

  it('ein eigenes Kürzel gleich der Vorgabe gilt als Standard-Belegung und fällt durch', async () => {
    const view = await lage({
      belegung: { 'list.moveUp': 'Alt+Up' },
      abgeschaltet: ['outliner'],
    });
    expect(taste(view, 'ArrowUp', { alt: true })).toBe(true);
    expect(text(view)).toBe('Ein Wort hier\nErste Zeile\nLetzte Zeile');
  });
});
