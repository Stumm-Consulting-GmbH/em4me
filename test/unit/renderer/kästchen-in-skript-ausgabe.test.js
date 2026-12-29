// @vitest-environment jsdom
// Klick auf ein Kästchen in der Lese-Ansicht: Er schaltet die Zeile um, die
// `data-source-line` nennt. In der Markdown-Ausgabe eines Skript-Blocks zählt
// diese Marke die Zeilen der Ausgabe und nicht die des Dokuments; der Klick darf
// dort nichts schreiben.
import { describe, it, expect, beforeEach } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';

const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');
const { buildScriptOutputDom } =
  await import('../../../src/renderer/modules/query/perspective-script-view.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { state, getPaneEls } = await import('../../../src/renderer/modules/app/app-state.js');
const { handleRenderedClick } =
  await import('../../../src/renderer/modules/views/link-navigation.js');
const taskStates = await import('../../../src/renderer/modules/task-states.js');
window.api.configureTaskStates = () => {};
taskStates.applyTaskStates(taskStates.resolveStoredTaskStates(null));

const DOKUMENT = '- [/] Eigene Aufgabe\n- [ ] Zweite Aufgabe\n';
const AUSGABE = '- [/] Aus dem Skript\n- [/] Noch eine\n';

let flaeche;
let geschrieben;

beforeEach(() => {
  document.body.innerHTML = '';
  window.api.renderMarkdown = renderMarkdown;
  flaeche = document.createElement('div');
  flaeche.innerHTML = renderMarkdown(DOKUMENT, 'de');
  flaeche.appendChild(buildScriptOutputDom([{ kind: 'md', text: AUSGABE }], null, (k) => k));
  document.body.appendChild(flaeche);
  geschrieben = [];
  let stand = EditorState.create({ doc: DOKUMENT });
  paneEditors[0] = {
    get state() {
      return stand;
    },
    dispatch: (auftrag) => {
      stand = stand.update(auftrag).state;
      geschrieben.push(stand.doc.toString());
    },
  };
  // Nach dem Umschalten zeichnet die Ansicht neu; hier genügt eine leere Fläche.
  getPaneEls(0).renderedHtml = document.createElement('div');
  getPaneEls(0).content = document.createElement('div');
  state.panes = [{ tabs: [], activeIndex: -1 }];
});

const klick = (el) => handleRenderedClick({ target: el, preventDefault() {} }, 0);

describe('Kästchen in der Ausgabe eines Skript-Blocks', () => {
  it('der Klick ändert keine Zeile des Dokuments', async () => {
    const kaestchen = flaeche.querySelectorAll('.perspective-script-md .task-state-box');
    expect(kaestchen.length).toBe(2);
    for (const el of kaestchen) await klick(el);
    expect(geschrieben).toEqual([]);
  });

  it('Gegenprobe: das Kästchen des Dokuments schaltet seine eigene Zeile um', async () => {
    await klick(flaeche.querySelector('.task-state-box'));
    // Der erste Schreibvorgang ist der Klick, das Neuzeichnen leert danach die Fläche.
    expect(geschrieben[0]).toBe('- [x] Eigene Aufgabe\n- [ ] Zweite Aufgabe\n');
  });
});
