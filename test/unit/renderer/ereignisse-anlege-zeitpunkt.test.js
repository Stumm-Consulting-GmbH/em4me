// @vitest-environment jsdom
// Story 4S-000372: Das Anlege-Formular der Ereignisse speichert den
// eingetragenen Zeitpunkt. Vor der Behebung las die Auswertung den Rahmen um
// das Feld (dieselbe Klasse, kein Wert) und speicherte stets den heutigen Tag.
//
// Geprüft am Bedienweg mit dem Markup der echten Pipeline; ersetzt ist allein
// der Neuaufbau der Spalte nach dem Zurückschreiben (renderPaneContent).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { EditorState } from '@codemirror/state';

global.fetch = async () => ({ ok: true, json: async () => de });

vi.mock('../../../src/renderer/modules/views/pane-render.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderPaneContent: () => {},
}));

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
const { bindPerspectiveEventsEditor } =
  await import('../../../src/renderer/modules/events/events-editor.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');

const QUELLE = '```perspective-events\n| 2026-01-05 | | Messe | termin | |\n```\n';
let wurzel;

const setze = (sel, wert) => {
  wurzel.querySelector(sel).value = wert;
};
const quelltext = () => paneEditors[0].state.doc.toString();
const heute = () => {
  const d = new Date();
  const zwei = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
};

beforeEach(async () => {
  await loadTranslations('de');
  state.panes[0].tabs = [{ path: 'C:/Bereich/Termine.md', viewMode: 'rendered' }];
  state.panes[0].activeIndex = 0;
  paneEditors.length = 0;
  paneEditors[0] = {
    state: EditorState.create({ doc: QUELLE }),
    dispatch(spec) {
      this.state = this.state.update(spec).state;
    },
  };
  wurzel = document.createElement('div');
  wurzel.className = 'pane-group';
  wurzel.dataset.pane = '0';
  wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(QUELLE, 'de')}</div>`;
  document.body.appendChild(wurzel);
  bindPerspectiveEventsEditor(wurzel);
});

afterEach(() => {
  wurzel.remove();
  paneEditors.length = 0;
});

describe('Anlege-Formular der Ereignisse: Zeitpunkt', () => {
  it('speichert den eingetragenen Zeitpunkt, nicht den heutigen Tag', () => {
    setze('.pev-form-text', 'Neu');
    setze('input.pev-form-date', '2031-05-10');
    wurzel.querySelector('.pev-add-btn').click();
    expect(quelltext()).toMatch(/\| 2031-05-10 \|[^\n]*\| Neu +\|/);
  });

  it('weist einen ungültigen Zeitpunkt ab und schreibt nichts', () => {
    setze('.pev-form-text', 'Neu');
    setze('input.pev-form-date', '2031-02-30');
    wurzel.querySelector('.pev-add-btn').click();
    expect(quelltext()).toBe(QUELLE);
  });

  it('nimmt bei leerem Zeitpunkt den heutigen Tag', () => {
    const vorher = heute();
    setze('.pev-form-text', 'Neu');
    wurzel.querySelector('.pev-add-btn').click();
    const text = quelltext();
    // Zwei Tage zulässig, falls der Lauf über Mitternacht geht.
    expect([vorher, heute()].some((tag) => text.includes(`| ${tag} |`))).toBe(true);
  });
});
