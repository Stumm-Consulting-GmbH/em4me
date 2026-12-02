// @vitest-environment jsdom
// 4T-002896 (Fehler 3 der Abnahme vom 2026-11-28): Ein Wiki-Verweis auf einen
// Namen, den es im Bereich zweimal gibt, wird im Editor angestrichen.
//
// **Anlass.** Klick in der Lese-Ansicht und Panel der ausgehenden Verweise
// fragen bei `[[Gleich]]` mit `x/Gleich.md` und `y/Gleich.md` nach der Datei,
// die Einbettung zeigt den Hinweis «Name mehrdeutig». Die Editor-Prüfung
// kannte nur den Konflikt zwischen Datei im Unterordner und Unterseite
// (`ambiguousWikiTarget`) und ließ den Verweis ohne Anstreichung; Editor und
// Lese-Ansicht urteilten verschieden.
//
// **Was geprüft wird.** Der Lint-Lauf (`runLint`) mit echtem Editor zeichnet
// ein Ziel aus der Liste `duplicateName` der Antwort von
// `linter:resolveWikiTargets` mit der Regel `duplicateWikiName`, in derselben
// Gestalt wie das mehrdeutige Verweis-Ziel; der Hinweis nennt den Namen und
// die Kandidaten, gekürzt um ihren gemeinsamen Ordner. Das Urteil des
// Haupt-Prozesses über den Namen prüft die Wächter-Tafel
// `verweis-ziel-tafel.test.js` (Weg A).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import de from '../../../src/i18n/de.json';

global.fetch = async () => ({ ok: true, json: async () => de });

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const lint = await import('../../../src/renderer/modules/editor/editor-lint.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const lebenszyklus =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');

const DOC = 'Siehe [[Gleich]] und [[Eindeutig]].\n';
const KANDIDATEN = ['/raum/x/Gleich.md', '/raum/y/Gleich.md'];

let host;
let view;
let antwort;
let vorher;

beforeEach(async () => {
  await lebenszyklus.applyExtensionsState([], { persist: false });
  host = document.createElement('div');
  document.body.appendChild(host);
  view = new EditorView({
    state: EditorState.create({ doc: DOC, extensions: [markdown(), lint.lintField] }),
    parent: host,
  });
  paneEditors[0] = view;
  state.panes[0].tabs = [{ path: '/raum/Start.md', viewMode: 'source' }];
  state.panes[0].activeIndex = 0;
  vorher = window.api.resolveWikiTargets;
  window.api.resolveWikiTargets = async () => antwort;
});

afterEach(() => {
  window.api.resolveWikiTargets = vorher;
  view.destroy();
  paneEditors.length = 0;
  host.remove();
  state.panes[0].tabs = [];
  state.panes[0].activeIndex = -1;
});

// Regel je markiertem Text.
function marken() {
  const gefunden = [];
  view.state.field(lint.lintField).between(0, view.state.doc.length, (from, to, wert) => {
    gefunden.push([view.state.doc.sliceString(from, to), wert.spec.attributes['data-lint-rule']]);
  });
  return gefunden;
}

describe('Regel duplicateWikiName (Fehler 3 der Abnahme)', () => {
  it('der Verweis auf den doppelten Namen bekommt die Regel, der eindeutige nichts', async () => {
    antwort = {
      status: 'ready',
      existing: ['Gleich', 'Eindeutig'],
      brokenAnchor: [],
      ambiguous: [],
      ambiguousRecord: [],
      shadowedRecord: [],
      duplicateName: [{ target: 'Gleich', candidates: KANDIDATEN }],
    };
    await lint.runLint(view);
    expect(marken()).toEqual([['[[Gleich]]', 'duplicateWikiName']]);
  });

  it('ohne Liste duplicateName (älterer Haupt-Prozess) keine Markierung', async () => {
    antwort = { status: 'ready', existing: ['Gleich', 'Eindeutig'], brokenAnchor: [] };
    await lint.runLint(view);
    expect(marken()).toEqual([]);
  });

  it('gleiche Gestalt wie das mehrdeutige Verweis-Ziel, eigener Identifier', () => {
    expect(lint.LINT_RULES.duplicateWikiName).toBeDefined();
    expect(lint.LINT_RULES.duplicateWikiName.className).toBe(
      lint.LINT_RULES.ambiguousWikiTarget.className,
    );
  });

  it('der Hinweis nennt den Namen und beide Kandidaten ohne gemeinsamen Ordner', () => {
    const dom = lint.buildLintTooltipDom('duplicateWikiName', '[[Gleich|Text]]', KANDIDATEN);
    const titel = dom.querySelector('.cm-linter-tooltip-title').textContent;
    expect(titel).not.toContain('linter.');
    const text = dom.querySelector('.cm-linter-tooltip-desc').textContent;
    expect(text).toContain('Gleich');
    expect(text).toContain('x/Gleich.md');
    expect(text).toContain('y/Gleich.md');
    expect(text).not.toContain('/raum/');
    expect(text).not.toContain('{');
  });

  // Zweitblick der Behebungen, Runde 1, Nr. 2: Im Programm kommen die
  // Kandidaten als Zeichenkette aus dem Attribut der Markierung, nicht als
  // Liste. Der Fall nimmt das Detail deshalb aus der echten Markierung.
  it('der Hinweis aus dem Detail der Markierung nennt beide Kandidaten', async () => {
    antwort = {
      status: 'ready',
      existing: ['Gleich', 'Eindeutig'],
      brokenAnchor: [],
      ambiguous: [],
      ambiguousRecord: [],
      shadowedRecord: [],
      duplicateName: [{ target: 'Gleich', candidates: KANDIDATEN }],
    };
    await lint.runLint(view);
    let detail = null;
    view.state.field(lint.lintField).between(0, view.state.doc.length, (from, to, wert) => {
      detail = wert.spec.attributes['data-lint-detail'];
    });
    expect(typeof detail).toBe('string');
    const dom = lint.buildLintTooltipDom('duplicateWikiName', '[[Gleich]]', detail);
    const text = dom.querySelector('.cm-linter-tooltip-desc').textContent;
    expect(text).toContain('x/Gleich.md, y/Gleich.md');
    expect(text).not.toContain('\n');
  });

  // Zweitblick der Behebungen, Runde 2, Nr. 2: Ohne Kandidaten kehrt die
  // Kürzung sofort zurück; vorher blieb ihre Schleife stehen.
  it('die Kürzung der Pfade gibt ohne Kandidaten eine leere Liste', async () => {
    const { ohneGemeinsamenOrdner } =
      await import('../../../src/renderer/modules/embed-hinweis.js');
    expect(ohneGemeinsamenOrdner([])).toEqual([]);
    const dom = lint.buildLintTooltipDom('duplicateWikiName', '[[Gleich]]', '');
    expect(dom.querySelector('.cm-linter-tooltip-desc').textContent).toContain('Gleich');
  });
});
