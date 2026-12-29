// @vitest-environment jsdom
// 4T-002577: Wiki-Verweis ohne Ziel im Kopf-Block wird angestrichen wie im
// Körper. Aufbau wie in editor-lint-doppelter-name.test.js.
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

let host;
let view;
let vorher;
let gefragt;

beforeEach(async () => {
  await lebenszyklus.applyExtensionsState([], { persist: false });
  host = document.createElement('div');
  document.body.appendChild(host);
  gefragt = [];
  vorher = window.api.resolveWikiTargets;
  // Der Hauptprozess kennt «Da» und «Teil», dort aber nicht die Überschrift «Weg».
  window.api.resolveWikiTargets = async (_pfad, ziele) => {
    gefragt.push(...ziele);
    return {
      status: 'ready',
      existing: ziele.filter((z) => z === 'Da'),
      brokenAnchor: ziele.filter((z) => z === 'Teil#Weg'),
    };
  };
});

afterEach(() => {
  window.api.resolveWikiTargets = vorher;
  view.destroy();
  paneEditors.length = 0;
  host.remove();
  state.panes[0].tabs = [];
  state.panes[0].activeIndex = -1;
});

async function marken(doc) {
  view = new EditorView({
    state: EditorState.create({ doc, extensions: [markdown(), lint.lintField] }),
    parent: host,
  });
  paneEditors[0] = view;
  state.panes[0].tabs = [{ path: '/raum/Start.md', viewMode: 'source' }];
  state.panes[0].activeIndex = 0;
  await lint.runLint(view);
  const gefunden = [];
  view.state.field(lint.lintField).between(0, view.state.doc.length, (from, to, wert) => {
    gefunden.push([view.state.doc.sliceString(from, to), wert.spec.attributes['data-lint-rule']]);
  });
  return gefunden;
}

describe('Verweis ohne Ziel im Kopf-Block', () => {
  it.each([
    ['Einzel-Wert', '---\nprojekt: "[[Weg]]"\n---\nText\n'],
    ['Listen-Eintrag', '---\nbezug:\n  - "[[Da]]"\n  - "[[Weg]]"\n---\nText\n'],
  ])('%s: wird angestrichen', async (_n, doc) => {
    expect(await marken(doc)).toEqual([['[[Weg]]', 'brokenWikiLink']]);
  });

  it('Gegenprobe: verschachtelte Werte und Kommentare bleiben ohne Anstreichung', async () => {
    expect(await marken('---\n# [[Weg]]\ngruppe:\n  kind: "[[Weg]]"\n---\nText\n')).toEqual([]);
  });

  it('Gegenprobe: vorhandenes Ziel im Kopf-Block, fehlendes im Körper', async () => {
    expect(await marken('---\nprojekt: "[[Da]]"\n---\n[[Weg]]\n')).toEqual([
      ['[[Weg]]', 'brokenWikiLink'],
    ]);
  });

  it.each([
    ['Einbettung', '---\nprojekt: "![[Weg]]"\n---\nText\n'],
    ['fehlende Überschrift', '---\nprojekt: "[[Teil#Weg]]"\n---\nText\n'],
    ['ungültiges YAML', '---\nprojekt: "[[Weg]]\n---\nText\n'],
  ])('%s im Kopf-Block: bleibt ohne Anstreichung', async (_n, doc) => {
    expect(await marken(doc)).toEqual([]);
  });

  it('fehlendes Ziel in Kopf-Block und Körper: beide angestrichen, auch mit Anzeige-Text', async () => {
    expect(await marken('---\nprojekt: "[[Weg|Anzeige]]"\n---\n[[Weg]]\n')).toEqual([
      ['[[Weg|Anzeige]]', 'brokenWikiLink'],
      ['[[Weg]]', 'brokenWikiLink'],
    ]);
  });
});
