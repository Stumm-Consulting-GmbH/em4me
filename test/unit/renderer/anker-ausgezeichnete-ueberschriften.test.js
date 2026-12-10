// @vitest-environment jsdom
// 4T-003052 (Bündel 3E-000463): Verweise auf Überschriften mit Auszeichnung
// führen in den Ansichten «Quellcode», «Live» und «Geteilt» zur Überschrift.
//
// Maßstab ist die gerenderte Ansicht: Ihre Anker setzt die Pipeline
// (markdown-it-anchor aus dem Klartext der Überschrift, eine eigene Kennung
// `{#id}` gewinnt). Der Paritäts-Fall rendert ein Muster-Dokument mit der echten
// Pipeline, liest die Anker aus dem HTML und verlangt, dass die Zeilensuche des
// Editors zu jedem Anker die Zeile seiner Überschrift findet. Die Brücke
// `ueberschriftenAnker` ist im Programm die Funktion des Preloads; hier wird
// dieselbe Funktion aus dem Kern eingehängt.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import { zustandMitVollemBaum } from './syntax-baum-helfer.js';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import * as kern from '../../../src/shared/markdown/markdown.js';
import { ueberschriftenAnker } from '../../../src/shared/markdown/plugins/toc.js';

const abgeschaltet = new Set();
vi.mock(
  '../../../src/renderer/modules/extensions/extension-lifecycle.js',
  async (importOriginal) => ({
    ...(await importOriginal()),
    isExtensionActive: (id) => !abgeschaltet.has(id),
  }),
);

const { findHeadingLineForSlug, navigateToAnchorInPane } =
  await import('../../../src/renderer/modules/views/anchor-navigation.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');

const DOKUMENT = [
  '---',
  'titel: Muster',
  '---',
  '',
  '# Einleitung',
  '',
  '## **Fett** im Titel',
  '',
  '## `Code` im Titel',
  '',
  '## [Verweis](https://example.org) im Titel',
  '',
  '## _Kursiv_ und __stark__',
  '',
  '## Eigene Kennung {#eigen}',
  '',
  '## Einleitung',
  '',
  'Setext mit [Bezug][def]',
  '=======================',
  '',
  '%% ## Im Kommentar %%',
  '',
  '[def]: https://example.org/def',
  '',
].join('\n');

function zeileVon(inhalt) {
  return DOKUMENT.split('\n').indexOf(inhalt) + 1;
}

function ansicht(doc = DOKUMENT) {
  return { state: zustandMitVollemBaum(EditorState.create({ doc, extensions: [markdown()] })) };
}

// Anker der gerenderten Ansicht in Dokument-Reihenfolge, aus dem HTML der Pipeline.
function ankerDerLeseAnsicht(doc = DOKUMENT) {
  const el = document.createElement('div');
  el.innerHTML = kern.renderMarkdown(doc, 'de');
  return [...el.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((h) => h.id);
}

beforeEach(() => {
  abgeschaltet.clear();
  window.api.ueberschriftenAnker = (text) => ueberschriftenAnker(kern.md, text);
});

afterEach(() => {
  delete window.api.ueberschriftenAnker;
});

describe('Zeilensuche zu einem Anker: Parität mit der gerenderten Ansicht', () => {
  it('die Pipeline setzt die Anker, auf die sich die Fälle stützen', () => {
    expect(ankerDerLeseAnsicht()).toEqual([
      'einleitung',
      'fett-im-titel',
      'code-im-titel',
      'verweis-im-titel',
      'kursiv-und-stark',
      'eigen',
      'einleitung-1',
      'setext-mit-bezug',
    ]);
  });

  it('jeder Anker der gerenderten Ansicht führt zur Zeile seiner Überschrift', () => {
    const erwartet = [
      '# Einleitung',
      '## **Fett** im Titel',
      '## `Code` im Titel',
      '## [Verweis](https://example.org) im Titel',
      '## _Kursiv_ und __stark__',
      '## Eigene Kennung {#eigen}',
      '## Einleitung',
      'Setext mit [Bezug][def]',
    ].map(zeileVon);
    const view = ansicht();
    expect(ankerDerLeseAnsicht().map((anker) => findHeadingLineForSlug(view, anker))).toEqual(
      erwartet,
    );
  });

  it('Verweis in der Überschrift (AK1)', () => {
    expect(findHeadingLineForSlug(ansicht(), 'verweis-im-titel')).toBe(
      zeileVon('## [Verweis](https://example.org) im Titel'),
    );
  });

  it('Auszeichnung mit Unterstrichen (AK1)', () => {
    expect(findHeadingLineForSlug(ansicht(), 'kursiv-und-stark')).toBe(
      zeileVon('## _Kursiv_ und __stark__'),
    );
  });

  it('eigene Kennung gewinnt (AK2)', () => {
    expect(findHeadingLineForSlug(ansicht(), 'eigen')).toBe(zeileVon('## Eigene Kennung {#eigen}'));
    expect(findHeadingLineForSlug(ansicht(), 'eigene-kennung')).toBe(0);
  });

  it('Überschriften ohne Auszeichnung und gleichnamige wie bisher (AK3)', () => {
    const view = ansicht();
    expect(findHeadingLineForSlug(view, 'einleitung')).toBe(zeileVon('# Einleitung'));
    expect(findHeadingLineForSlug(view, 'einleitung-1')).toBe(zeileVon('## Einleitung'));
    expect(findHeadingLineForSlug(view, 'gibt-es-nicht')).toBe(0);
  });

  it('Kopf-Block und Kommentar ergeben keine Überschrift', () => {
    const view = ansicht();
    expect(findHeadingLineForSlug(view, 'titel-muster')).toBe(0);
    expect(findHeadingLineForSlug(view, 'im-kommentar')).toBe(0);
  });

  // Zweitblick Runde 4, Nr. 1: Die einzeilige Kommentarzeile oben ist ohnehin
  // keine Überschrift. Eine Überschrift in einem mehrzeiligen Kommentar
  // dagegen sieht der Editor-Baum; zählte sie mit, landete «einleitung-1»
  // auf der Zeile im Kommentar statt auf der sichtbaren zweiten Überschrift.
  it('eine Überschrift im mehrzeiligen Kommentar zählt nicht mit', () => {
    const doc = ['# Einleitung', '', '%%', '## Einleitung', '%%', '', '## Einleitung', ''].join(
      '\n',
    );
    expect(ankerDerLeseAnsicht(doc)).toEqual(['einleitung', 'einleitung-1']);
    expect(findHeadingLineForSlug(ansicht(doc), 'einleitung-1')).toBe(7);
  });

  it('ohne Brücke bleibt die Suche nach dem Zeilentext (AK3)', () => {
    delete window.api.ueberschriftenAnker;
    const view = ansicht();
    expect(findHeadingLineForSlug(view, 'fett-im-titel')).toBe(zeileVon('## **Fett** im Titel'));
    expect(findHeadingLineForSlug(view, 'einleitung-1')).toBe(zeileVon('## Einleitung'));
  });
});

describe('Sprung in den Ansichten «Quellcode», «Live» und «Geteilt» (AK1, AK2)', () => {
  let auftraege;
  beforeEach(() => {
    auftraege = [];
    const view = ansicht();
    paneEditors[0] = { state: view.state, dispatch: (tr) => auftraege.push(tr) };
  });
  afterEach(() => {
    paneEditors.length = 0;
  });

  for (const viewMode of ['source', 'live', 'split']) {
    it(`${viewMode}: Schreibmarke auf der Überschrift mit Verweis und mit eigener Kennung`, () => {
      state.panes[0].tabs = [{ path: 'C:/Bereich/Muster.md', viewMode }];
      state.panes[0].activeIndex = 0;
      navigateToAnchorInPane(0, 'verweis-im-titel');
      navigateToAnchorInPane(0, 'eigen');
      const doc = EditorState.create({ doc: DOKUMENT }).doc;
      expect(auftraege.map((tr) => doc.lineAt(tr.selection.anchor).number)).toEqual([
        zeileVon('## [Verweis](https://example.org) im Titel'),
        zeileVon('## Eigene Kennung {#eigen}'),
      ]);
    });
  }
});
