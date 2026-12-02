// @vitest-environment jsdom
// 4T-002932 (Epic 3E-000454): Die Gliederung treibt die Zerlegung des Dokuments
// bis zum Ende, solange sie sichtbar ist (AK2). Ein Editor-Doppel trägt einen
// echten Zustand mit Markdown-Syntaxbaum; seine Transaktionen werden angewandt
// wie in der Anzeige. Beim Anlegen zerlegt CodeMirror nur den Anfang des
// Dokuments, der Rest bleibt ohne Hintergrund-Zerlegung liegen, wie in der
// Lese-Ansicht mit verbrauchtem Zeit-Budget.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { ensureSyntaxTree, syntaxTreeAvailable } from '@codemirror/language';

const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { foldStructureField } = await import('../../../src/renderer/modules/editor/folding.js');
const { scheduleOutlineParseCompletion, OUTLINE_PARSE_PAUSE_MS } =
  await import('../../../src/renderer/modules/panels/panel-outline.js');

const SOLL = 21;

function langesDokument() {
  const teile = ['# Anstehend', ''];
  for (let k = 1; k < SOLL; k++) {
    teile.push(`### Kapitel ${k}`, '', `Absatz ${k}, eine lange Zeile. `.repeat(100), '');
  }
  return teile.join('\n');
}

let transaktionen = 0;
function editor(extensions) {
  const sicht = {
    state: EditorState.create({ doc: langesDokument(), extensions }),
    dispatch(spec) {
      transaktionen++;
      sicht.state = sicht.state.update(spec).state;
    },
  };
  paneEditors[0] = sicht;
  return sicht;
}

const ueberschriften = (sicht) => sicht.state.field(foldStructureField).headings.length;

async function laufen(sicht, runden = 400) {
  for (let i = 0; i < runden && !syntaxTreeAvailable(sicht.state); i++) {
    await vi.advanceTimersByTimeAsync(OUTLINE_PARSE_PAUSE_MS);
  }
}

beforeEach(() => {
  // Nur die Zeitgeber, nicht die Uhr: Die Zeitscheibe der Zerlegung misst echte Zeit.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  transaktionen = 0;
  paneEditors.length = 0;
  state.outline.visibleByPane[0] = true;
});

afterEach(() => {
  vi.useRealTimers();
  state.outline.visibleByPane[0] = false;
});

describe('Gliederung: Zerlegung bis zum Ende (4T-002932)', () => {
  it('holt den unzerlegten Rest nach und meldet den fertigen Baum mit einer Transaktion', async () => {
    const sicht = editor([markdown(), foldStructureField]);
    expect(syntaxTreeAvailable(sicht.state)).toBe(false);
    expect(ueberschriften(sicht)).toBeLessThan(SOLL);
    scheduleOutlineParseCompletion(0);
    await laufen(sicht);
    expect(syntaxTreeAvailable(sicht.state)).toBe(true);
    expect(ueberschriften(sicht)).toBe(SOLL);
    expect(transaktionen).toBe(1);
  });

  it('zerlegt nicht, solange die Gliederung ausgeblendet ist', async () => {
    state.outline.visibleByPane[0] = false;
    const sicht = editor([markdown(), foldStructureField]);
    scheduleOutlineParseCompletion(0);
    await laufen(sicht, 20);
    expect(syntaxTreeAvailable(sicht.state)).toBe(false);
    expect(transaktionen).toBe(0);
  });

  it('endet ohne Sprach-Zerlegung sofort, ohne Schleife', async () => {
    editor([foldStructureField]);
    scheduleOutlineParseCompletion(0);
    await vi.advanceTimersByTimeAsync(OUTLINE_PARSE_PAUSE_MS);
    expect(vi.getTimerCount()).toBe(0);
    expect(transaktionen).toBe(0);
  });

  it('meldet einen Baum nach, den eine andere Stelle ohne Transaktion fertig zerlegt hat', async () => {
    const sicht = editor([markdown(), foldStructureField]);
    // Wie die Zaun-Erkennung des Editors: zerlegen bis zum Ende, ohne Transaktion.
    expect(ensureSyntaxTree(sicht.state, sicht.state.doc.length, 5000)).toBeTruthy();
    expect(syntaxTreeAvailable(sicht.state)).toBe(true);
    expect(ueberschriften(sicht)).toBeLessThan(SOLL);
    scheduleOutlineParseCompletion(0);
    await vi.advanceTimersByTimeAsync(OUTLINE_PARSE_PAUSE_MS);
    expect(transaktionen).toBe(1);
    expect(ueberschriften(sicht)).toBe(SOLL);
  });

  it('plant je Spalte höchstens einen Durchlauf', async () => {
    const sicht = editor([markdown(), foldStructureField]);
    scheduleOutlineParseCompletion(0);
    scheduleOutlineParseCompletion(0);
    expect(vi.getTimerCount()).toBe(1);
    // Ablaufen lassen, damit kein geplanter Durchlauf in den nächsten Fall reicht.
    await laufen(sicht);
    expect(transaktionen).toBe(1);
  });
});
