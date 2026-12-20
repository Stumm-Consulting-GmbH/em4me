// @vitest-environment jsdom
// 4T-002864 (Bündel 3E-000494): Private Kommentare in den Ansichten neben dem
// Dokument, Teil des Fenster-Teils (Story 4S-001261).
//
// Was in einem `%%`-Kommentar steht, erscheint weder im Inhaltsverzeichnis
// noch in den Nummern der Live-Ansicht, nicht in den ausgehenden Verweisen und
// nicht im Hinweis einer Fußnote. Gemessen wird je Ansicht mit dem Kommentar
// selbst und mit den Rändern der Erkennung: Code-Spanne, Zaun, `\%%` und
// unpaariger Marker. Jeder Fall läuft zweimal, mit eingeschalteter und mit
// ausgeschalteter Erweiterung «Kommentare», weil private Kommentare in jedem
// Schalt-Zustand privat bleiben.
//
// Schutz-Fall, schon vor der Behebung grün: die Wortzählung, die keinen der
// geänderten Wege nutzt.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createRequire } from 'node:module';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { codeFolding, ensureSyntaxTree } from '@codemirror/language';

// Die Zeile eines ausgehenden Verweises zeigt das Panel über einen Text der
// Oberfläche; ohne geladene Sprache liefert er seinen Schlüssel ohne Platzhalter.
vi.mock('../../../src/renderer/i18n.js', async (original) => {
  const echt = await original();
  return { ...echt, t: (key) => (key === 'outgoing.line' ? '{line}' : echt.t(key)) };
});

// Der Sprung der Lese-Ansicht endet in rolleLeseZielInSicht; der Fall liest ab,
// welches Ziel sie bekommt.
const angesprungen = [];
vi.mock('../../../src/renderer/modules/views/lese-position.js', async (original) => {
  const echt = await original();
  return {
    ...echt,
    rolleLeseZielInSicht: (els, anker) => {
      angesprungen.push(anker.id);
    },
  };
});

// Die Code-Frage der Kommentar-Erkennung: Unter vitest liest der Editor eine
// andere Instanz des Abtasters als der direkte Import; an ihr meldet der Kern
// (markdown.js) seinen Zerleger beim Laden selbst an. Der direkte Import fragt
// wie im Programm über die Brücke `kommentarImCode`, die hier dieselbe Antwort
// des Kerns gibt (Muster kommentar-code-frage.test.js).
const cjsRequire = createRequire(import.meta.url);
cjsRequire('../../../src/shared/markdown/markdown.js');
window.api.kommentarImCode = cjsRequire(
  '../../../src/shared/markdown/plugins/comments.js',
).kommentarImCode;

if (typeof globalThis.CSS === 'undefined') globalThis.CSS = {};
if (typeof globalThis.CSS.escape !== 'function') globalThis.CSS.escape = (s) => String(s);
window.api.configureHeadingNumbering = () => {};

// Die Spalte 0 bekommt Inhaltsverzeichnis, Verweis-Liste und Lese-Ansicht,
// bevor das Element-Verzeichnis der Spalte zum ersten Mal gebaut wird.
const spalte = document.querySelector('.pane-group[data-pane="0"]');
spalte.insertAdjacentHTML(
  'beforeend',
  [
    '<ul class="outline-tree"></ul>',
    '<div class="outgoing-status"></div>',
    '<div class="outgoing-results"></div>',
    '<div class="pane-rendered"><div class="markdown-body"></div></div>',
  ].join(''),
);

const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { foldStructureField } = await import('../../../src/renderer/modules/editor/folding.js');
const { renderOutline, computeOutlineActiveLine, jumpToHeading } =
  await import('../../../src/renderer/modules/panels/panel-outline.js');
const { renderOutgoingLinks } =
  await import('../../../src/renderer/modules/panels/panel-outgoing.js');
const { computeLiveHeadingNumbers } =
  await import('../../../src/renderer/modules/live/live-heading-numbers.js');
const { findFootnoteDefinitionText, findFootnoteDefinitionRange } =
  await import('../../../src/renderer/modules/live/live-scans.js');
const { setHeadingNumbering } = await import('../../../src/renderer/modules/heading-numbering.js');
const { applyExtensionsState, resetExtensionStateForTests } =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');
const { computeWordCountStats } = await import('../../../src/renderer/modules/render-mermaid.js');

const liste = spalte.querySelector('.outline-tree');
const verweisListe = spalte.querySelector('.outgoing-results');
const leseKoerper = spalte.querySelector('.pane-rendered .markdown-body');

function editor(text, cursorZeile = 1) {
  const sicht = {
    state: EditorState.create({
      doc: text,
      extensions: [markdown(), codeFolding(), foldStructureField],
    }),
    dispatch(spec) {
      sicht.state = sicht.state.update(spec).state;
    },
    focus() {},
  };
  ensureSyntaxTree(sicht.state, sicht.state.doc.length, 5000);
  // Ein leerer Schritt nach der Zerlegung baut die Falt-Struktur am fertigen Baum.
  sicht.dispatch({});
  sicht.dispatch({ selection: { anchor: sicht.state.doc.line(cursorZeile).from } });
  paneEditors[0] = sicht;
  return sicht;
}

function oeffne(text, viewMode = 'source', cursorZeile = 1) {
  const sicht = editor(text, cursorZeile);
  state.panes[0] = {
    tabs: [{ path: 'C:/notizen/Probe.md', content: text, viewMode }],
    activeIndex: 0,
  };
  return sicht;
}

// Einträge des Inhaltsverzeichnisses als Zeile, Nummer und Titel.
function gliederung(text) {
  oeffne(text);
  renderOutline(0);
  return [...liste.querySelectorAll('.outline-entry')].map((li) => {
    const nummer = li.querySelector('.outline-number');
    const label = li.querySelector('.outline-label');
    const titel = nummer ? label.textContent.slice(nummer.textContent.length) : label.textContent;
    return {
      zeile: Number(li.dataset.line),
      nummer: nummer ? nummer.textContent.trim() : null,
      titel: titel.replace(/\s+/g, ' ').trim(),
    };
  });
}

function liveNummern(text) {
  const sicht = editor(text);
  const map = computeLiveHeadingNumbers(sicht.state, 0);
  return map ? Object.fromEntries(map) : {};
}

function verweise(text) {
  oeffne(text);
  renderOutgoingLinks(0);
  return [...verweisListe.querySelectorAll('.outgoing-entry')].map((e) => ({
    ziel: e.querySelector('.outgoing-target').textContent,
    zeile: Number(e.querySelector('.outgoing-meta').textContent),
  }));
}

const doc = (text) => EditorState.create({ doc: text }).doc;
const fussnote = (text, id) => {
  const t = findFootnoteDefinitionText(doc(text), id);
  return t == null ? null : t.replace(/\s+/g, ' ');
};

const ZUSTAENDE = [
  ['eingeschalteter', []],
  ['ausgeschalteter', ['comments']],
];

describe.each(ZUSTAENDE)('mit %s Erweiterung «Kommentare»', (_name, aus) => {
  beforeAll(async () => {
    resetExtensionStateForTests();
    await applyExtensionsState(aus, { persist: false });
    setHeadingNumbering(true, 1);
  });
  afterAll(() => {
    setHeadingNumbering(false, 1);
    resetExtensionStateForTests();
  });

  describe('Inhaltsverzeichnis und Nummern der Live-Ansicht', () => {
    const TEXT = [
      '# Eins',
      '%%',
      '# Geheim',
      '%%',
      '## Zwei %%Notiz%% Ende',
      '## Drei {-} %%privat%%',
      '## Vier',
      '',
    ].join('\n');

    it('Überschrift im mehrzeiligen Kommentar fällt weg, Kommentar im Titel verschwindet', () => {
      expect(gliederung(TEXT).map(({ zeile, titel }) => ({ zeile, titel }))).toEqual([
        { zeile: 1, titel: 'Eins' },
        { zeile: 5, titel: 'Zwei Ende' },
        { zeile: 6, titel: 'Drei' },
        { zeile: 7, titel: 'Vier' },
      ]);
    });

    it('Nummern von Panel und Live-Ansicht sind gleich und lückenlos, {-} wirkt', () => {
      const panel = gliederung(TEXT);
      expect(panel.map((e) => e.nummer)).toEqual(['1', '1.1', null, '1.2']);
      const ausPanel = Object.fromEntries(
        panel.filter((e) => e.nummer).map((e) => [e.zeile, e.nummer]),
      );
      expect(liveNummern(TEXT)).toEqual(ausPanel);
    });

    it('die aktive Zeile übergeht eine Überschrift im Kommentar', () => {
      oeffne(TEXT, 'source', 4);
      computeOutlineActiveLine(0);
      expect(state.outline.activeLineByPane[0]).toBe(1);
    });

    it('der Sprung der Lese-Ansicht zählt gleichnamige Überschriften ohne Kommentare', () => {
      const text = ['%%', '# Ziel', '%%', '', '# Ziel', '', '# Ziel', ''].join('\n');
      leseKoerper.innerHTML = '<h1 id="ziel">Ziel</h1><h1 id="ziel-1">Ziel</h1>';
      oeffne(text, 'rendered');
      angesprungen.length = 0;
      jumpToHeading(0, 5);
      jumpToHeading(0, 7);
      expect(angesprungen).toEqual(['ziel', 'ziel-1']);
    });

    it('Code-Spanne, Zaun und \\%% bleiben, ein unpaariger Marker verbirgt den Rest', () => {
      const text = [
        '# Eins',
        '```text',
        '%%',
        '```',
        '## Mit `%%` Code %%weg%%',
        '## Prozent \\%% bleibt %%weg%%',
        '## Offen %% ab hier privat',
        '## Danach',
        '',
      ].join('\n');
      expect(gliederung(text)).toEqual([
        { zeile: 1, nummer: '1', titel: 'Eins' },
        { zeile: 5, nummer: '1.1', titel: 'Mit `%%` Code' },
        { zeile: 6, nummer: '1.2', titel: 'Prozent \\%% bleibt' },
        { zeile: 7, nummer: '1.3', titel: 'Offen' },
      ]);
      expect(liveNummern(text)).toEqual({ 1: '1', 5: '1.1', 6: '1.2', 7: '1.3' });
    });
  });

  describe('Ausgehende Verweise', () => {
    it('ein Verweis im Kommentar fehlt, der Verweis danach trägt seine Zeile', () => {
      const text = ['[[Erstes]]', '%%', '[[Geheim]]', '%%', 'Text [[Zweites]]', ''].join('\n');
      expect(verweise(text)).toEqual([
        { ziel: 'Erstes', zeile: 1 },
        { ziel: 'Zweites', zeile: 5 },
      ]);
    });

    it('Code-Spanne, Zaun und \\%% bleiben, ein unpaariger Marker verbirgt den Rest', () => {
      const text = [
        '`%%` [[A]] %%[[G1]]%%',
        '```text',
        '%%',
        '```',
        '[[B]] %%[[G2]]%%',
        '\\%% [[C]] %%[[G3]]%%',
        '[[D]] %% [[G4]]',
        '[[G5]]',
        '',
      ].join('\n');
      expect(verweise(text)).toEqual([
        { ziel: 'A', zeile: 1 },
        { ziel: 'B', zeile: 5 },
        { ziel: 'C', zeile: 6 },
        { ziel: 'D', zeile: 7 },
      ]);
    });
  });

  describe('Hinweis und Sprung einer Fußnote', () => {
    it('eine Definition im Kommentar ergibt weder Hinweis noch Sprungziel', () => {
      const text = ['Text[^1]', '', '%%', '[^1]: Geheim', '%%', ''].join('\n');
      expect(fussnote(text, '1')).toBe(null);
      expect(findFootnoteDefinitionRange(doc(text), '1')).toBe(null);
    });

    it('ein Kommentar in der Definition fehlt im Hinweis, die Sprung-Stelle bleibt', () => {
      const text = ['%%x%% Text[^2]', '', '[^2]: Sichtbar %%privat%% Ende', ''].join('\n');
      expect(fussnote(text, '2')).toBe('Sichtbar Ende');
      const stelle = text.indexOf('[^2]:');
      expect(findFootnoteDefinitionRange(doc(text), '2')).toEqual({
        from: stelle,
        to: stelle + '[^2]:'.length,
      });
    });

    it('Code-Spanne, Zaun und \\%% bleiben, ein unpaariger Marker verbirgt den Rest', () => {
      const text = [
        'Text[^3][^4][^5][^6]',
        '',
        '[^3]: Mit `%%` Code %%weg%%',
        '',
        '```text',
        '%%',
        '```',
        '',
        '[^4]: Nach dem Zaun %%weg%%',
        '',
        '[^5]: Prozent \\%% bleibt %%weg%%',
        '',
        'Offen %% ab hier privat',
        '',
        '[^6]: Danach',
        '',
      ].join('\n');
      expect(fussnote(text, '3')).toBe('Mit `%%` Code');
      expect(fussnote(text, '4')).toBe('Nach dem Zaun');
      expect(fussnote(text, '5')).toBe('Prozent \\%% bleibt');
      expect(fussnote(text, '6')).toBe(null);
      expect(findFootnoteDefinitionRange(doc(text), '6')).toBe(null);
    });
  });

  it('Schutz-Fall: die Wortzählung bleibt, wie sie ist', () => {
    expect(computeWordCountStats('Eins %%Zwei%% Drei').words).toBe(
      computeWordCountStats('Eins Zwei Drei').words,
    );
  });
});
