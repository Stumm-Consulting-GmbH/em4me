// @vitest-environment jsdom
// 4T-003545 (Epic 3E-000161): Die Editor-Prüfung urteilt über den fertigen
// Syntax-Baum und nicht über den Baum von der Anlage des Zustands.
//
// Bei einem größeren Dokument zerlegt der Editor beim Öffnen nur den Anfang.
// Die Prüfung lässt den Rest fertig zerlegen; der Zustand selbst behält aber
// seinen alten Baum. Las die Kontext-Prüfung diesen alten Baum, sah sie im
// hinteren Teil weder Code noch Verweise und strich dort Richtiges an.
//
// Der Anfangs-Zustand entsteht hier mit erschöpftem Zeitbudget
// (test/zerlege-budget.js), damit die Lage nicht von der Last abhängt.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { markdown } from '@codemirror/lang-markdown';
import de from '../../../src/i18n/de.json';
import { erschoepfe } from '../../zerlege-budget.js';

global.fetch = async () => ({ ok: true, json: async () => de });

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const lint = await import('../../../src/renderer/modules/editor/editor-lint.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const lebenszyklus =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');

// Rund 60.000 Zeichen Absätze vor der Stelle, um die es geht.
const VORLAUF = 'Ein Absatz mit etwas Text darin, ohne jede Auszeichnung.\n\n'.repeat(1000);

let host;
let view;
let vorher;

beforeEach(async () => {
  await lebenszyklus.applyExtensionsState([], { persist: false });
  host = document.createElement('div');
  document.body.appendChild(host);
  vorher = window.api.resolveWikiTargets;
  // Kein Ziel ist vorhanden: Was gefragt wird, wird auch angestrichen.
  window.api.resolveWikiTargets = async (_pfad, _ziele, pfade = []) => ({
    status: 'ready',
    existing: [],
    brokenAnchor: [],
    missingPath: pfade,
    brokenPathAnchor: [],
  });
});

afterEach(() => {
  window.api.resolveWikiTargets = vorher;
  view.destroy();
  paneEditors.length = 0;
  host.remove();
  state.panes[0].tabs = [];
  state.panes[0].activeIndex = -1;
});

// Ansicht, deren Zustand nur den Anfang des Dokuments zerlegt hat.
function oeffne(doc) {
  const zuruecksetzen = erschoepfe();
  try {
    view = new EditorView({
      state: EditorState.create({ doc, extensions: [markdown(), lint.lintField] }),
      parent: host,
    });
  } finally {
    zuruecksetzen();
  }
  paneEditors[0] = view;
  state.panes[0].tabs = [{ path: '/raum/Start.md', viewMode: 'source' }];
  state.panes[0].activeIndex = 0;
  expect(syntaxTree(view.state).length).toBeLessThan(VORLAUF.length);
}

// Zerlegt zu Ende, ohne den Zustand zu erneuern: Danach reicht der Prüfung ihre
// Zeit auf jedem Rechner, und der Zustand trägt weiter den alten Baum.
function zerlegeZuEnde() {
  for (let i = 0; i < 400; i++) {
    if (ensureSyntaxTree(view.state, view.state.doc.length, 50)) break;
  }
  expect(ensureSyntaxTree(view.state, view.state.doc.length, 50)).not.toBeNull();
  expect(syntaxTree(view.state).length).toBeLessThan(VORLAUF.length);
}

async function marken() {
  await lint.runLint(view);
  const gefunden = [];
  view.state.field(lint.lintField).between(0, view.state.doc.length, (from, to, wert) => {
    gefunden.push([view.state.doc.sliceString(from, to), wert.spec.attributes['data-lint-rule']]);
  });
  return gefunden;
}

const ADRESSE = 'https://example.org/seite';

describe('Editor-Prüfung im hinteren Teil eines großen Dokuments', () => {
  it.each([
    ['nackte Adresse', ADRESSE, 'bareUrl'],
    ['leerer Verweis-Text', `[](${ADRESSE})`, 'emptyLinkText'],
    ['Bild ohne Alternativtext', `![](${ADRESSE}/bild.png)`, 'missingAltText'],
    ['Wiki-Verweis', '[[Weg]]', 'brokenWikiLink'],
    ['Einbettung', '![[Weg]]', 'brokenWikiLink'],
    ['Markdown-Verweis', '[x](Weg.md)', 'brokenWikiLink'],
    ['Markdown-Bild', '![x](weg.png)', 'brokenWikiLink'],
  ])('%s: im Text angestrichen, im Code nicht', async (_n, stelle, regel) => {
    oeffne(`${VORLAUF}\`${stelle}\`\n\n\`\`\`\n${stelle}\n\`\`\`\n\nSiehe ${stelle} hier.\n`);
    zerlegeZuEnde();
    expect((await marken()).filter((m) => m[1] === regel)).toEqual([[stelle, regel]]);
  });

  it('unbekannter Typ einer Hinweis-Box: im Text angestrichen, im Code nicht', async () => {
    oeffne(`${VORLAUF}\`\`\`\n> [!quatsch]\n\`\`\`\n\n> [!unfug]\n> Text\n`);
    zerlegeZuEnde();
    expect(await marken()).toEqual([['unfug', 'unknownCalloutType']]);
  });

  it('Adresse in einem Verweis oder in spitzen Klammern: keine Anstreichung', async () => {
    oeffne(`${VORLAUF}Siehe [Seite](${ADRESSE}) und <${ADRESSE}> hier.\n`);
    zerlegeZuEnde();
    expect(await marken()).toEqual([]);
  });

  it('reicht die Zeit nicht, bleibt der hintere Teil ohne Anstreichung', async () => {
    oeffne(`${VORLAUF}Siehe ${ADRESSE} und [[Weg]] hier.\n`);
    // Die Uhr springt bei jeder Abfrage, auch für das ausdrückliche Zerlegen.
    const echt = Date.now;
    let vorlauf = 0;
    Date.now = () => echt.call(Date) + (vorlauf += 1000);
    try {
      expect(await marken()).toEqual([]);
    } finally {
      Date.now = echt;
    }
    expect(vorlauf).toBeGreaterThan(0);
    expect(syntaxTree(view.state).length).toBeLessThan(VORLAUF.length);
  });
});
