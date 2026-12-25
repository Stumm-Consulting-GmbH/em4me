// @vitest-environment jsdom
// 4T-003218: Rückstriche vor einem Spalten-Strich an den Nutzern der Zerlegung
// im Editor und in der Live-Ansicht: das Kommando des Tabellen-Menüs samt
// Rückgängig an einem echten Editor-Zustand, Klick, Treffer der Suche,
// Vorschlagsliste, Tabelle im Zitat und das Zurückschreiben einer Zelle.
import { describe, it, expect, afterEach } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import { Table as LezerTable } from '@lezer/markdown';
import { undoDepth } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';

import { zustandMitVollemBaum } from './syntax-baum-helfer.js';
import { createEditorState } from '../../../src/renderer/modules/editor/editor.js';
import { EDITOR_COMMAND_FUNCTIONS } from '../../../src/renderer/modules/editor/editor-keymaps.js';
import {
  getTableContext,
  getTableMenuState,
} from '../../../src/renderer/modules/editor/editor-table-tools.js';
import { isTableContextLine } from '../../../src/renderer/modules/editor/editor-code-zeile.js';
import { TabelleImZitat } from '../../../src/renderer/modules/editor/tabelle-im-zitat.js';
import {
  rueckgaengigInSpalte,
  wiederholenInSpalte,
} from '../../../src/renderer/modules/editor/editor-historie.js';
import {
  maskiereZellText,
  zellBereich,
  blockAmAnker,
  zellePosZuDokumentStelle,
} from '../../../src/renderer/modules/live/live-table-zell-kern.js';
import {
  brichBearbeitungAb,
  oeffneZellBearbeitung,
  uebernehmeBearbeitung,
} from '../../../src/renderer/modules/live/live-table-zelle.js';
import { bindLiveTableCellClicks } from '../../../src/renderer/modules/live/live-table-klick.js';
import { trefferInZellen } from '../../../src/renderer/modules/live/live-table-treffer.js';
import {
  imaginedState,
  maskedLength,
  rawOffset,
} from '../../../src/renderer/modules/live/live-table-suggestion-core.js';
import { parsePipeTable } from '../../../src/shared/markdown/table-edit.js';
import { renderMarkdown } from '../../../src/shared/markdown/markdown.js';

const BS = '\\';
const ZELLE = `a${BS}${BS}|b`;
const TABELLE = ['| A | B |', '| --- | --- |', `| ${ZELLE} | geheim |`, '| x | y |'];
const QUELLE = TABELLE.join('\n');
const DOK = `Davor\n\n${QUELLE}\n\nDanach\n`;
const VON = DOK.indexOf('| A |');

let view = null;

function baue(doc, pos) {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  view = new EditorView({ state: createEditorState({ content: doc, readOnly: false }), parent });
  view.dispatch({ selection: { anchor: pos } });
  return view;
}
const text = () => view.state.doc.toString();

function zellen(quelle) {
  const kasten = document.createElement('div');
  kasten.innerHTML = renderMarkdown(`${quelle}\n`, 'de');
  return [...kasten.querySelectorAll('tr')].map((tr) =>
    [...tr.querySelectorAll('th,td')].map((z) => z.textContent),
  );
}

afterEach(() => {
  brichBearbeitungAb();
  if (view) view.destroy();
  view = null;
  document.body.replaceChildren();
});

describe('Tabellen-Kommandos im Editor', () => {
  it('der Kontext umfasst die ganze Tabelle, die Spalte der Schreibmarke ist die gezeigte', () => {
    baue(DOK, DOK.indexOf('geheim') + 1);
    const ctx = getTableContext(view);
    expect(ctx.blockLines).toEqual(TABELLE);
    expect(getTableMenuState(view).availability).toMatchObject({ colLeft: true, colRight: false });
    for (let n = ctx.firstLine; n <= ctx.lastLine; n++) {
      expect(isTableContextLine(view.state, view.state.doc.line(n))).toBe(true);
    }
  });

  it('«Spalte löschen» auf «geheim»: «geheim» verschwindet, «a|b» bleibt', () => {
    baue(DOK, DOK.indexOf('geheim') + 1);
    expect(EDITOR_COMMAND_FUNCTIONS['table.colDelete'](view)).toBe(true);
    expect(text()).not.toContain('geheim');
    expect(zellen(text())).toEqual([['A'], ['a|b'], ['x']]);
  });

  it('ein Rückgängig bringt den alten Text Zeichen für Zeichen zurück', () => {
    baue(DOK, DOK.indexOf('geheim') + 1);
    EDITOR_COMMAND_FUNCTIONS['table.colDelete'](view);
    const danach = text();
    expect(danach).not.toBe(DOK);
    expect(undoDepth(view.state)).toBe(1);
    rueckgaengigInSpalte(view);
    expect(text()).toBe(DOK);
    expect(undoDepth(view.state)).toBe(0);
    wiederholenInSpalte(view);
    expect(text()).toBe(danach);
  });

  it('Rückgängig nimmt das Tippen unmittelbar davor nicht mit', () => {
    const pos = DOK.indexOf('geheim');
    baue(DOK, pos);
    view.dispatch({
      changes: { from: pos, insert: 'q' },
      selection: { anchor: pos + 1 },
      userEvent: 'input.type',
    });
    const getippt = text();
    EDITOR_COMMAND_FUNCTIONS['table.colDelete'](view);
    rueckgaengigInSpalte(view);
    expect(text()).toBe(getippt);
    rueckgaengigInSpalte(view);
    expect(text()).toBe(DOK);
  });
});

describe('Tabelle im Zitat', () => {
  const tabellenImZitat = (kopf) => {
    const doc = ['> [!note] Hinweis', `> ${kopf}`, '> | --- | --- |', '> | 1 | 2 |', ''].join('\n');
    const state = zustandMitVollemBaum(
      EditorState.create({
        doc,
        extensions: [markdown({ extensions: [LezerTable, TabelleImZitat] })],
      }),
    );
    let zahl = 0;
    syntaxTree(state).iterate({ enter: (n) => void (n.name === 'Table' && zahl++) });
    return zahl;
  };

  it('ein Rückstrich in der Kopfzeile: die Tabelle entsteht', () => {
    expect(tabellenImZitat(`| a${BS}|b | c |`)).toBe(1);
  });

  // Benannte Grenze (Zweitblick zu 4T-003218, Befund-Eingang 3E-000161 vom
  // 2026-12-22): Der Tabellen-Zerleger der Editor-Bibliothek zählt Rückstriche
  // vor einem Strich paarweise. Bei zwei Rückstrichen in der Kopfzeile ist der
  // Strich für ihn eine Zellgrenze, Kopf- und Trennzeile haben verschieden viele
  // Zellen, und es entsteht keine Tabelle; «Live» zeigt Quelltext. Kippt dieser
  // Fall, ist die Grenze behoben, und die Befund-Zeile kann schließen.
  it('zwei Rückstriche in der Kopfzeile: der Editor sieht keine Tabelle (benannte Grenze)', () => {
    expect(tabellenImZitat(`| a${BS.repeat(2)}|b | c |`)).toBe(0);
  });
});

describe('Live-Ansicht: Lesen', () => {
  it('ein Klick auf «geheim» setzt die Schreibmarke in diese Zelle', () => {
    baue(DOK, 0);
    const kasten = document.createElement('div');
    kasten.innerHTML = renderMarkdown(`${QUELLE}\n`, 'de');
    view.contentDOM.parentElement.appendChild(kasten);
    view.posAtDOM = () => VON;
    bindLiveTableCellClicks(kasten, QUELLE);
    const ziel = [...kasten.querySelectorAll('td')].find((z) => z.textContent === 'geheim');
    ziel.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    expect(view.state.selection.main.head).toBe(DOK.indexOf('geheim'));
  });

  it('eine Stelle im Dokument gehört zur gezeigten Zelle', () => {
    const modell = parsePipeTable(TABELLE);
    const stelle = (teil) => zellePosZuDokumentStelle(TABELLE, modell, QUELLE.indexOf(teil)).pos;
    expect(stelle('geheim')).toEqual({ rowKind: 'body', rowIndex: 0, col: 1 });
    expect(stelle('b | geheim')).toEqual({ rowKind: 'body', rowIndex: 0, col: 0 });
  });

  it('ein Treffer der Suche liegt in der gezeigten Zelle', () => {
    const von = QUELLE.indexOf('geheim');
    const [treffer, ...rest] = trefferInZellen(TABELLE, [{ von, bis: von + 6, aktuell: true }]);
    expect(rest).toEqual([]);
    expect(treffer).toMatchObject({
      pos: { rowKind: 'body', rowIndex: 0, col: 1 },
      von: 0,
      bis: 6,
      zellText: 'geheim',
    });
  });

  it('die Vorschlagsliste setzt ihren gedachten Stand in die gezeigte Zelle', () => {
    const state = EditorState.create({ doc: DOK });
    const block = blockAmAnker(state.doc, VON, QUELLE);
    const bereich = zellBereich(block, parsePipeTable(TABELLE), {
      rowKind: 'body',
      rowIndex: 0,
      col: 1,
    });
    const stand = imaginedState(state, bereich, 'neu', 3);
    expect(stand.state.doc.toString()).toBe(DOK.replace('geheim', 'neu'));
  });

  it('Maskierung und ihre Längen-Rechnung lassen einen Strich nach Rückstrichen stehen', () => {
    for (const n of [1, 2, 3]) {
      const wert = `a${BS.repeat(n)}|b`;
      expect(maskiereZellText(wert)).toBe(wert);
      for (let k = 0; k <= wert.length; k++) expect(rawOffset(wert, maskedLength(wert, k))).toBe(k);
    }
  });
});

// Der echte Übernahme-Weg der Zell-Eingabe an einem echten Editor. Gestellt ist
// allein die Zuordnung des Widgets zu seiner Stelle (`posAtDOM`), weil jsdom die
// Live-Ansicht nicht auslegt.
describe('Live-Ansicht: Zurückschreiben einer Zelle', () => {
  function schreibe(zeilen, pos, wert) {
    const quelle = zeilen.join('\n');
    baue(`${quelle}\n`, 0);
    view.posAtDOM = () => 0;
    const container = document.createElement('div');
    container.innerHTML = renderMarkdown(`${quelle}\n`, 'de');
    document.body.appendChild(container);
    const zelle = container.querySelectorAll('tbody tr')[pos.rowIndex].children[pos.col];
    oeffneZellBearbeitung({ view, container, source: quelle, zelle, pos });
    const eingabe = container.querySelector('input');
    const vorgabe = eingabe.value;
    if (wert !== null) eingabe.value = wert;
    uebernehmeBearbeitung();
    return vorgabe;
  }
  const PFAD = `C:${BS}Daten${BS}`;
  const K = ['| A | B |', '| --- | --- |'];
  const erste = { rowKind: 'body', rowIndex: 0, col: 0 };

  it('die zweite gezeigte Zelle öffnet sich mit ihrem Text und wird allein ersetzt', () => {
    expect(schreibe(TABELLE, { ...erste, col: 1 }, 'offen')).toBe('geheim');
    expect(text()).toBe(`${QUELLE.replace('geheim', 'offen')}\n`);
  });

  it('öffnen und schließen ohne Eingabe ändert nichts, auch bei Rückstrich am Ende', () => {
    const zeilen = [...K, `| ${PFAD} | y |`];
    expect(schreibe(zeilen, erste, null)).toBe(PFAD);
    expect(text()).toBe(`${zeilen.join('\n')}\n`);
  });

  it('Zelle mit Abstand vor dem Strich: ein Rückstrich am Ende bleibt in seiner Zelle', () => {
    schreibe([...K, '| x | y |'], erste, PFAD);
    expect(zellen(text())[1]).toEqual([PFAD, 'y']);
    // Der vorhandene Abstand bleibt allein, es kommt kein zweiter dazu.
    expect(text()).toBe(`${[...K, `| ${PFAD} | y |`].join('\n')}\n`);
  });

  // Ohne Abstand hinter der Zelle stand der Rückstrich unmittelbar vor dem Strich,
  // und die Nachbarzelle lief hinein (`mitAbstandVorTrenner`).
  it.each([
    ['leere Zelle', '|  | y |'],
    ['leere Zelle einer neuen Zeile', '| | y |'],
    ['leere Zelle ohne Abstand', '|| y |'],
    ['Zelle ohne Abstand', '|x|y|'],
  ])('%s: ein Rückstrich am Ende bleibt in seiner Zelle', (_name, zeile) => {
    schreibe([...K, zeile], erste, PFAD);
    expect(zellen(text())[1]).toEqual([PFAD, 'y']);
  });
});
