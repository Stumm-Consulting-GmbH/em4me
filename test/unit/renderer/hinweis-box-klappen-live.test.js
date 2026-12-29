// @vitest-environment jsdom
// 4T-003250 (Epic 3E-000498): Klappen der Hinweis-Boxen und Boxen in Boxen in der
// Live-Ansicht. Was die Ansicht zeigt, vergleicht live-darstellung-bestand.test.js
// mit der gerenderten; hier stehen Bedienung und Zustand.
import { describe, it, expect, afterEach } from 'vitest';
import './api-stub.js';
import { zustandMitVollemBaum, baumVollstaendig } from './syntax-baum-helfer.js';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';

const { livePreviewPlugin } = await import('../../../src/renderer/modules/live/live-widgets.js');
const { foldStructureField } = await import('../../../src/renderer/modules/editor/folding.js');
const { applyExtensionsState, resetExtensionStateForTests } =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');

let view = null;
afterEach(() => {
  view?.destroy();
  view = null;
  resetExtensionStateForTests();
});

const ENDE = '\n\nEnde';

function oeffne(quelle, anchor = quelle.length + ENDE.length) {
  view = new EditorView({
    state: zustandMitVollemBaum(
      EditorState.create({
        doc: quelle + ENDE,
        selection: { anchor },
        extensions: [markdown(), foldStructureField, livePreviewPlugin],
      }),
    ),
    parent: document.body,
  });
  baumVollstaendig(view);
  return view;
}

function sichtbar() {
  const dom = view.contentDOM.cloneNode(true);
  dom.querySelectorAll('.cm-live-marker-hidden').forEach((e) => e.remove());
  return dom.textContent;
}
const zeichen = () => view.contentDOM.querySelectorAll('.cm-live-callout-klapp');
const klick = (button = 0) =>
  zeichen()[0].dispatchEvent(
    new MouseEvent('mousedown', { button, bubbles: true, cancelable: true }),
  );

describe('Klappen einer Hinweis-Box (4S-000113 AK3 und AK6)', () => {
  it('ein Klick auf das Zeichen öffnet die zugeklappt angelegte Box, ein zweiter schließt sie', () => {
    oeffne('> [!note]- Titel\n> Inhalt');
    const vorher = view.state.doc.toString();
    expect(sichtbar()).not.toContain('Inhalt');
    expect(zeichen()[0].getAttribute('aria-expanded')).toBe('false');
    klick();
    expect(sichtbar()).toContain('Inhalt');
    expect(zeichen()[0].getAttribute('aria-expanded')).toBe('true');
    klick();
    expect(sichtbar()).not.toContain('Inhalt');
    expect(view.state.doc.toString()).toBe(vorher);
  });

  it('die offen angelegte Box steht offen und lässt sich schließen', () => {
    oeffne('> [!note]+ Titel\n> Inhalt');
    expect(sichtbar()).toContain('Inhalt');
    klick();
    expect(sichtbar()).not.toContain('Inhalt');
  });

  it('eine Box ohne Klapp-Zeichen trägt kein Zeichen', () => {
    oeffne('> [!note] Titel\n> Inhalt');
    expect(zeichen()).toHaveLength(0);
    expect(sichtbar()).toContain('Inhalt');
  });

  it('eine andere Maustaste klappt nicht', () => {
    oeffne('> [!note]- Titel\n> Inhalt');
    klick(2);
    expect(sichtbar()).not.toContain('Inhalt');
  });

  it('mit der Schreibmarke im Inhalt steht die Box offen, danach wieder zu', () => {
    const quelle = '> [!note]- Titel\n> Inhalt';
    oeffne(quelle, quelle.length);
    expect(sichtbar()).toContain('Inhalt');
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(sichtbar()).not.toContain('Inhalt');
  });

  it('Schließen setzt eine Schreibmarke im Inhalt an das Ende der Kopfzeile', () => {
    const quelle = '> [!note]- Titel\n> Inhalt';
    oeffne(quelle, quelle.length);
    klick();
    expect(sichtbar()).not.toContain('Inhalt');
    expect(view.state.selection.main.head).toBe('> [!note]- Titel'.length);
  });

  it('die Wahl wandert mit der Box, wenn davor Text entsteht', () => {
    oeffne('Davor\n\n> [!note]- Titel\n> Inhalt');
    klick();
    view.dispatch({ changes: { from: 0, insert: 'Neu\n\n' } });
    expect(sichtbar()).toContain('Inhalt');
  });

  it.each([' ', '- '])('die Wahl bleibt, wenn «%s» vor die Kopfzeile kommt', (davor) => {
    oeffne('> [!note]- Titel\n> Inhalt');
    klick();
    view.dispatch({ changes: { from: 0, insert: davor } });
    expect(zeichen()[0].getAttribute('aria-expanded')).toBe('true');
  });

  it('eine Box in einem Listenpunkt endet vor einem Zitat außerhalb der Liste', () => {
    oeffne('- > [!note]- Titel\n  > Inhalt\n> eigenes Zitat');
    expect(sichtbar()).not.toContain('Inhalt');
    expect(sichtbar()).toContain('eigenes Zitat');
  });

  it('zwei Boxen klappen unabhängig voneinander', () => {
    oeffne('> [!note]- A\n> Eins\n\nText\n\n> [!tip]- B\n> Zwei');
    klick();
    expect(sichtbar()).toContain('Eins');
    expect(sichtbar()).not.toContain('Zwei');
  });

  it.each([
    ['im Code', '```\n> [!note]- Titel\n> Inhalt\n```'],
    ['bei abgeschalteter Erweiterung', '> [!note]- Titel\n> Inhalt', 'callouts'],
  ])('kein Text verschwindet %s', async (_lage, quelle, aus) => {
    if (aus) await applyExtensionsState([aus], { persist: false });
    oeffne(quelle);
    expect(sichtbar()).toContain('Inhalt');
    expect(zeichen()).toHaveLength(0);
  });
});

describe('Boxen in Boxen (4S-000114 AK4 und AK5)', () => {
  const zeileMit = (text) =>
    [...view.contentDOM.querySelectorAll('.cm-line')].find((z) => z.textContent === text);

  it('jede Zeile trägt nur das Aussehen der innersten Box, eingerückt je Ebene', () => {
    oeffne(':::: warning\naussen\n\n::: tip\ninnen\n:::\n\n> [!note]\n> hinweis\n\nwieder\n::::');
    expect(zeileMit('aussen').className).toContain('cm-live-callout-warning');
    expect(zeileMit('aussen').className).not.toContain('cm-live-container-innen');
    const innen = zeileMit('innen');
    expect(innen.className).toContain('cm-live-callout-tip');
    expect(innen.className).not.toContain('cm-live-callout-warning');
    expect(innen.style.getPropertyValue('--box-tiefe').trim()).toBe('1');
    const hinweis = zeileMit('> hinweis');
    expect(hinweis.className).toContain('cm-live-callout-note');
    expect(hinweis.className).not.toContain('cm-live-callout-warning');
    expect(zeileMit('wieder').className).toContain('cm-live-callout-warning');
  });

  it('eine innere Box ohne Schluss-Zeile endet mit der äußeren', () => {
    oeffne(':::: warning\n::: tip\ninnen\n::::\ndanach');
    expect(zeileMit('innen').className).toContain('cm-live-callout-tip');
    expect(zeileMit('danach').className).not.toContain('cm-live-callout');
    expect(sichtbar()).not.toContain(':::');
  });
});
