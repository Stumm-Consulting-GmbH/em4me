// @vitest-environment jsdom
// Live-Ansicht: Verweis-Ziele, Fußnoten und Abkürzungen gelten im ganzen
// Dokument, und jede Zeile fragt nach ihnen. Gelesen werden sie je Tastendruck
// höchstens einmal je Stand des Syntax-Baums, nicht je Zeile oder Verweis.
// Gezählt wird statt gestoppt, weil eine Zeitgrenze unter Last schwankt.
//
// Die Rechenzeit selbst misst der letzte Fall, der nur mit gesetzter
// Umgebungs-Variable EM4ME_MESSUNG=1 läuft und seine Werte ausgibt
// (4T-003251, Epic 3E-000498).
import { describe, it, expect, vi } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import { baumVollstaendig, zustandMitVollemBaum } from './syntax-baum-helfer.js';

const zaehler = vi.hoisted(() => ({ laeufe: [] }));
vi.mock('../../../src/renderer/modules/editor/ueberschriften.js', async (original) => {
  const echt = await original();
  return {
    ...echt,
    verweisDefinitionenAusBaum: (state, ...rest) => {
      zaehler.laeufe.push(state);
      return echt.verweisDefinitionenAusBaum(state, ...rest);
    },
  };
});

const { syntaxTree } = await import('@codemirror/language');
const { EDITOR_DIALEKT } = await import('../../../src/renderer/modules/editor/markdown-dialekt.js');
const { livePreviewPlugin } = await import('../../../src/renderer/modules/live/live-widgets.js');
const { liveBlockWidgetsField } =
  await import('../../../src/renderer/modules/live/live-block-field.js');
const { foldStructureField } = await import('../../../src/renderer/modules/editor/folding.js');

// Überschriften, Verweise über Kurznamen, Fußnoten, Listen, Zitat, Box, Tabelle.
function dokument(zeilen) {
  const t = ['# Titel', ''];
  for (let i = 0; t.length < zeilen; i++) {
    t.push(`## Abschnitt ${i}`, '');
    t.push(`Absatz ${i} mit *Betonung*, [Ziel](a.md), [Kurz][k${i % 50}] und HTML[^f${i}].`, '');
    t.push('- Punkt', '  - innen', '    > Zitat im Punkt', '', '> [!note]- Box', '> Inhalt', '');
    t.push('| a | b |', '|---|---|', '| 1 | 2 |', '');
    if (i % 10 === 0) t.push(`[^f${i}]: Fußnote ${i}`, '');
    if (i < 50) t.push(`[k${i}]: https://example.org/${i}`, '');
  }
  return t.join('\n');
}

function ansicht(doc) {
  const view = new EditorView({
    state: zustandMitVollemBaum(
      EditorState.create({
        doc,
        selection: { anchor: doc.length },
        extensions: [
          markdown({ extensions: EDITOR_DIALEKT }),
          foldStructureField,
          livePreviewPlugin,
          liveBlockWidgetsField,
        ],
      }),
    ),
    parent: document.body,
  });
  baumVollstaendig(view);
  return view;
}

function tippe(view) {
  const ende = view.state.doc.length;
  view.dispatch({ changes: { from: ende, insert: 'x' }, selection: { anchor: ende + 1 } });
}

describe('Definitionen in der Live-Ansicht: Durchgänge je Tastendruck', () => {
  it('höchstens ein Durchgang je Dokument-Fassung und Stand des Syntax-Baums', () => {
    const view = ansicht(dokument(300));
    zaehler.laeufe = [];
    tippe(view);
    const staende = new Set(zaehler.laeufe.map((state) => syntaxTree(state)));
    expect(zaehler.laeufe.length).toBeGreaterThan(0);
    expect(zaehler.laeufe).toHaveLength(staende.size);
    view.destroy();
  });

  it('ein Dokument ohne Definition löst keinen Durchgang aus', () => {
    const view = ansicht('# Titel\n\nAbsatz mit [Ziel](a.md) und [Kurz][k].\n');
    zaehler.laeufe = [];
    tippe(view);
    expect(zaehler.laeufe).toHaveLength(0);
    view.destroy();
  });

  it.runIf(process.env.EM4ME_MESSUNG === '1')(
    'Messung der Rechenzeit',
    () => {
      const zeilen = [];
      for (const umfang of [1000, 5000, 20000]) {
        const view = ansicht(dokument(umfang));
        const werte = [];
        for (let i = 0; i < 25; i++) {
          const t0 = performance.now();
          tippe(view);
          if (i >= 5) werte.push(performance.now() - t0);
        }
        view.destroy();
        werte.sort((a, b) => a - b);
        zeilen.push(
          `${umfang} Zeilen: Median ${werte[10].toFixed(1)} ms, P95 ${werte[19].toFixed(1)} ms`,
        );
      }
      console.warn(zeilen.join('\n'));
    },
    120000,
  );
});
