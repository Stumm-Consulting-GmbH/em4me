// @vitest-environment jsdom
// 4T-003046 (Story 4S-000127, AK8 und AK10): Private Kommentare bleiben in
// jedem Arbeitsmodus verborgen; an den Schalter der Erweiterung «Kommentare»
// gebunden bleiben allein die Bedienhilfen im Editor.
//
// **Was geprüft wird.**
//
//   - AK8: Ist die Erweiterung aus, entfallen die Einfärbung der Marker im
//     Editor (`buildCommentMarkerDecorations`, Klasse `cm-comment-marker`) und
//     der Linter-Hinweis auf einen unpaarigen Marker (`runLint`, Regel
//     `unpairedCommentMarker`). Gegenprobe: Eingeschaltet sind beide da.
//   - AK10: In der Live-Ansicht bleibt der Kommentar auf einer inaktiven Zeile
//     auch bei ausgeschalteter Erweiterung ausgeblendet (Klasse
//     `cm-live-marker-hidden` über dem ganzen Kommentar).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './api-stub.js';
import { EditorState, EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import de from '../../../src/i18n/de.json';

global.fetch = async () => ({ ok: true, json: async () => de });

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const lint = await import('../../../src/renderer/modules/editor/editor-lint.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { buildCommentMarkerDecorations } =
  await import('../../../src/renderer/modules/live/live-marker-fields.js');
const { buildLivePreviewDecorationsImpl } =
  await import('../../../src/renderer/modules/live/live-widgets.js');
const { applyExtensionsState, resetExtensionStateForTests } =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');

const GESCHLOSSEN = 'Text %% privat %% weiter\n';
const UNPAARIG = 'Text %% offen ohne Ende\n';

const doc = (text) => EditorState.create({ doc: text }).doc;

async function kommentareAus() {
  await applyExtensionsState(['comments'], { persist: false });
}

// Alle Bereiche einer Dekorations-Menge samt Klasse.
function bereiche(deko, text) {
  const gefunden = [];
  deko.between(0, text.length, (from, to, wert) => {
    gefunden.push({ text: text.slice(from, to), klasse: wert.spec.class || '' });
  });
  return gefunden;
}

afterEach(() => {
  resetExtensionStateForTests();
});

describe('AK8: Einfärbung der Marker hängt am Schalter (4T-003046)', () => {
  it('eingeschaltet färbt der Editor den Kommentar ein', async () => {
    await applyExtensionsState([], { persist: false });
    const gefunden = bereiche(buildCommentMarkerDecorations(doc(GESCHLOSSEN)), GESCHLOSSEN);
    expect(gefunden).toEqual([{ text: '%% privat %%', klasse: 'cm-comment-marker' }]);
  });

  it('ausgeschaltet entfällt die Einfärbung', async () => {
    await kommentareAus();
    expect(bereiche(buildCommentMarkerDecorations(doc(GESCHLOSSEN)), GESCHLOSSEN)).toEqual([]);
  });
});

describe('AK8: Linter-Hinweis auf den unpaarigen Marker hängt am Schalter (4T-003046)', () => {
  let host;
  let view;
  let vorher;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    view = new EditorView({
      state: EditorState.create({ doc: UNPAARIG, extensions: [markdown(), lint.lintField] }),
      parent: host,
    });
    paneEditors[0] = view;
    state.panes[0].tabs = [{ path: '/raum/Start.md', viewMode: 'source' }];
    state.panes[0].activeIndex = 0;
    vorher = window.api.resolveWikiTargets;
    window.api.resolveWikiTargets = async () => ({ status: 'ready' });
  });

  afterEach(() => {
    window.api.resolveWikiTargets = vorher;
    view.destroy();
    paneEditors.length = 0;
    host.remove();
    state.panes[0].tabs = [];
    state.panes[0].activeIndex = -1;
  });

  function regeln() {
    const gefunden = [];
    view.state.field(lint.lintField).between(0, view.state.doc.length, (from, to, wert) => {
      gefunden.push(wert.spec.attributes['data-lint-rule']);
    });
    return gefunden;
  }

  it('eingeschaltet meldet der Linter den unpaarigen Marker', async () => {
    await applyExtensionsState([], { persist: false });
    await lint.runLint(view);
    expect(regeln()).toContain('unpairedCommentMarker');
  });

  it('ausgeschaltet entfällt der Hinweis', async () => {
    await kommentareAus();
    await lint.runLint(view);
    expect(regeln()).not.toContain('unpairedCommentMarker');
  });
});

describe('AK10: Live-Ansicht blendet den Kommentar auch ausgeschaltet aus (4T-003046)', () => {
  const TEXT = `${GESCHLOSSEN}\nZweite Zeile\n`;
  let host;
  let view;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    view = new EditorView({
      state: EditorState.create({
        doc: TEXT,
        extensions: [markdown()],
        // Cursor auf der letzten Zeile: die Kommentar-Zeile ist inaktiv.
        selection: EditorSelection.cursor(TEXT.length),
      }),
      parent: host,
    });
  });

  afterEach(() => {
    view.destroy();
    host.remove();
  });

  function ausgeblendet() {
    return bereiche(buildLivePreviewDecorationsImpl(view), TEXT)
      .filter((b) => b.klasse.split(' ').includes('cm-live-marker-hidden'))
      .map((b) => b.text);
  }

  it('eingeschaltet ist der Kommentar ausgeblendet', async () => {
    await applyExtensionsState([], { persist: false });
    expect(ausgeblendet()).toContain('%% privat %%');
  });

  it('ausgeschaltet ist der Kommentar ebenso ausgeblendet', async () => {
    await kommentareAus();
    expect(ausgeblendet()).toContain('%% privat %%');
  });
});
