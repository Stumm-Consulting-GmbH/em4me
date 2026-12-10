// 4T-003055 (Epic 3E-000463): Der Tafel-Text auf dem echten Schreibweg des
// Editors. Hinweis der Abnahme 001 zu 3E-000463: Nach «Spalte löschen» standen
// zwei Leerzeilen, wo eine stand. Der Tafel-Kern rechnete richtig; die
// Leerzeile entstand im Schreibweg, weil `zeilenAenderung` ein reines Entfernen
// als leeren Ersatz-Text meldete und der Editor einen Bereich immer durch
// mindestens eine Zeile ersetzt.
//
// Gemessen wird mit der Rechnung des Programms (`zeilenBereichAenderung`, der
// Rumpf von `ersetzeZeilenBereich` in app-init.js) an einem echten
// CodeMirror-Dokument. Den Weg über die Tafel-Bedienung (Entf auf einer Karte)
// misst `kanban-bedienung.test.js`.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EditorState } from '@codemirror/state';
import { zeilenAenderung } from '../../../src/renderer/modules/kanban/kanban-bedienung.js';
import { zeilenBereichAenderung } from '../../../src/renderer/modules/editor/editor-zeilen-bereich.js';
import {
  loescheKarte,
  loescheSpalte,
  verschiebeSpalte,
} from '../../../src/shared/kanban/kanban-operationen.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const wurzel = path.join(dir, '../../..');
const lies = (rel) => readFileSync(path.join(wurzel, rel), 'utf8');

/** Wendet den Bereich der Tafel mit der Rechnung des Programms auf ein Editor-Dokument an. */
function imEditor(alt, neu) {
  const state = EditorState.create({ doc: alt });
  const changes = zeilenBereichAenderung(state.doc, zeilenAenderung(alt, neu));
  return state.update({ changes }).state.doc.toString();
}

const LOESCH_TAFEL = [
  '---\nkanban-plugin: board\n---\n',
  '## Offen',
  '',
  '- [ ] Eins',
  '- [ ] Zwei',
  '',
  '%%',
  'Notiz zur Spalte Offen',
  '%%',
  '',
  '## Mitte',
  '',
  '- [ ] Drei',
  '',
  '## Fertig',
  '',
  '- [ ] Vier',
  '',
].join('\n');

describe('zeilenAenderung meldet nie einen leeren Ersatz fuer entfallene Zeilen', () => {
  it('eine entfernte Zeile nimmt die unveraenderte Zeile davor mit', () => {
    expect(zeilenAenderung('a\nb\nc', 'a\nc')).toEqual({ vonZeile: 1, bisZeile: 2, text: 'a' });
  });

  it('am Dokument-Anfang nimmt sie die Zeile danach mit', () => {
    expect(zeilenAenderung('a\nb\nc', 'b\nc')).toEqual({ vonZeile: 1, bisZeile: 2, text: 'b' });
  });
});

describe('Loeschen ohne zusaetzliche Leerzeile', () => {
  it('«Spalte löschen» kommt im Editor genau so an, wie der Kern es rechnet', () => {
    for (const spalte of [0, 1, 2]) {
      const soll = loescheSpalte(LOESCH_TAFEL, { spalte }).text;
      expect(soll, `Kern verweigert Spalte ${spalte}`).toEqual(expect.any(String));
      expect(imEditor(LOESCH_TAFEL, soll), `Spalte ${spalte}`).toBe(soll);
      expect(imEditor(LOESCH_TAFEL, soll)).not.toMatch(/\n\n\n/);
    }
  });

  it('«Karte löschen» kommt im Editor genau so an, wie der Kern es rechnet', () => {
    for (const [spalte, karte] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [2, 0],
    ]) {
      const soll = loescheKarte(LOESCH_TAFEL, { spalte, karte }).text;
      expect(imEditor(LOESCH_TAFEL, soll), `Spalte ${spalte}, Karte ${karte}`).toBe(soll);
    }
  });

  it('Verschieben, Ersetzen und Einfuegen bleiben unveraendert', () => {
    // Ohne Wagenruecklauf: Ein EditorState ohne eigene Trenner-Einstellung
    // liefert sein Dokument mit \n zurueck, der Vergleich mit einem CRLF-Text
    // waere hier ein Artefakt der Attrappe; die Zeilen-Rechnung mit \r misst
    // der Fall «Zeilenenden-Artefakt» in kanban-bedienung.test.js.
    for (const position of [0, 3]) {
      const soll = verschiebeSpalte(LOESCH_TAFEL, { spalte: 1, position }).text;
      expect(imEditor(LOESCH_TAFEL, soll), `Position ${position}`).toBe(soll);
    }
    expect(imEditor('a\nb\nc', 'a\nB\nc')).toBe('a\nB\nc');
    expect(imEditor('a\nc', 'a\nb\nc')).toBe('a\nb\nc');
    expect(imEditor('a', 'a\nb')).toBe('a\nb');
  });
});

describe('Schreibweg der Zeichenflaeche unberuehrt', () => {
  // Die Zeichenfläche schreibt über dieselbe Rechnung, ruft aber
  // `zeilenAenderung` nicht: Ihr Vertrag (Rumpf eines Zauns ersetzen, ohne
  // Bereich einfügen) bleibt, wie er vor der Herauslösung war.
  const ZAUN = ['Text', '```canvas', 'alt 1', 'alt 2', '```', 'Ende'].join('\n');

  function wende(doc, angaben) {
    const state = EditorState.create({ doc });
    return state
      .update({ changes: zeilenBereichAenderung(state.doc, angaben) })
      .state.doc.toString();
  }

  it('der Rumpf eines Zauns wird durch den neuen Rumpf ersetzt', () => {
    expect(wende(ZAUN, { vonZeile: 3, bisZeile: 4, text: 'neu' })).toBe(
      ['Text', '```canvas', 'neu', '```', 'Ende'].join('\n'),
    );
  });

  it('ein leerer Rumpf bleibt eine leere Zeile, wie bisher', () => {
    expect(wende(ZAUN, { vonZeile: 3, bisZeile: 4, text: '' })).toBe(
      ['Text', '```canvas', '', '```', 'Ende'].join('\n'),
    );
  });

  it('ohne Bereich wird vor der Zeile oder am Ende eingefuegt', () => {
    expect(wende('a\nb', { vonZeile: 2, bisZeile: 1, text: 'x' })).toBe('a\nx\nb');
    expect(wende('a\nb', { vonZeile: 3, bisZeile: 2, text: 'x' })).toBe('a\nb\nx');
  });

  it('die Zeichenflaeche ruft die Bereichs-Rechnung der Tafel nicht', () => {
    const canvas = lies('src/renderer/modules/canvas/canvas-pane.js');
    expect(canvas).not.toContain('zeilenAenderung');
    const init = lies('src/renderer/modules/app-init.js');
    expect(init).toContain('zeilenBereichAenderung(view.state.doc, daten)');
  });
});
