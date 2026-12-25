// 4T-001952 (Story 4S-001011): Klick in eine gezeichnete Perspective-Tabelle
// der Live-Ansicht. Der Klick setzt die Schreibmarke in die Quellzeile der
// getroffenen Zelle; der Block klappt danach von selbst zum Quelltext auf, weil
// die Schreibmarke in ihm steht (blockKlapptAuf, live-deco.js).
//
// **Warum ein eigener Handler am Container:** derselbe Grund wie beim Vorbild
// live-table-klick.js. MarkdownBlockWidget.ignoreEvent() hält jedes
// Zeiger-Ereignis des Widgets vom Editor fern, für alle Block-Arten zugleich.
'use strict';

import { EditorView } from '@codemirror/view';

import { schliesstZaun, zaunOeffnung } from '../../../shared/markdown/fence-level.js';
import {
  extractPerspectiveTableStatusClass,
  parsePerspectiveTableCellAttrs,
} from '../../../shared/markdown/perspective-table-syntax.js';
import { dokStelle, zitatPraefixeAb } from './live-table-zell-kern.js';

// Was im Block schon auf einen Klick antwortet, behält seine Wirkung: das
// Sortieren am Spaltenkopf, Schaltflächen und Eingaben, Verweise, Treffer einer
// Abfrage, ein Bild (Doppelklick öffnet es; ein Aufklappen beim ersten Druck
// nähme es weg) und Blöcke in einer Zelle mit eigener Bedienung.
const EIGENE_BEDIENUNG = [
  'th.perspective-th-sortable',
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  'a[href]',
  'img',
  '[data-fm-path]',
  '[data-fm-record-id]',
  '[data-task-action]',
  '[data-jt-level]',
  '.perspective-datatable',
  '.perspective-events',
  '.perspective-chart',
  '.perspective-canvas',
  '.perspective-dashboard',
].join(', ');

// Der Lauf aus Backticks und Tilden am Anfang von `text`, als Lauf seines
// ersten Zeichens. Nur er geht an die gemeinsame Zaun-Regel: Die Anzeige
// (maybeOpenFence, perspective-table.js) lässt anders als CommonMark auch einen
// Backtick im Infostring und gemischte Zeichen als Zaun gelten, und die Zählung
// der Zellen muss ihr folgen.
function zaunLauf(text) {
  const lauf = text.match(/^[`~]*/)[0];
  return lauf.replace(/./g, lauf[0]);
}

// Zeile und Spalte, an denen der Inhalt jeder Zelle beginnt, in der Reihenfolge
// der Quelle. `zeilen` sind die Zeilen des Blocks samt seiner Zaun-Zeile.
//
// **Warum nicht scanPerspectiveTable.** Der Scanner des Untermenüs «Tabelle»
// zählt anders als der Parser der Anzeige: Er übergeht Zellen vor dem ersten
// `|-` und schließt einen Code-Block in einer Zelle schon bei drei Zeichen,
// auch wenn er mit mehr Zeichen geöffnet wurde. Maßgeblich ist hier, was
// gezeichnet wurde, also parsePerspectiveTableBlock (perspective-table.js).
// Dessen Modul darf der Renderer nicht laden, es zöge die Render-Pipeline ins
// Bündel; den Gleichlauf hält deshalb live-perspective-klick.test.js fest.
export function zellStellen(zeilen) {
  const stellen = [];
  let zaun = null;
  const oeffne = (inhalt) => {
    zaun = zaunOeffnung(zaunLauf(inhalt.trimStart()));
  };
  let i = 1;
  while (i < zeilen.length && zeilen[i].trim() === '') i++;
  if (i >= zeilen.length || !zeilen[i].trimStart().startsWith('{|')) return stellen;
  for (i++; i < zeilen.length; i++) {
    const zeile = zeilen[i];
    const text = zeile.trimStart();
    if (zaun) {
      const lauf = zaunLauf(text);
      if (lauf.length === text.trimEnd().length && schliesstZaun(lauf, zaun)) zaun = null;
      continue;
    }
    if (text.startsWith('|}')) break;
    if (text.startsWith('|-') || text.startsWith('|+')) continue;
    if (text.startsWith('!') || text.startsWith('|')) {
      const { rest } = extractPerspectiveTableStatusClass(text.slice(1).trimStart());
      const { content } = parsePerspectiveTableCellAttrs(rest);
      // Der Inhalt ist immer das Ende der Zeile; davor stehen Zell-Zeichen,
      // Status-Klasse und Attribute.
      stellen.push({ zeile: i, spalte: zeile.length - content.length });
      oeffne(content);
    } else if (stellen.length > 0) {
      oeffne(text);
    }
  }
  return stellen;
}

// Die Zellen der äußeren Tabelle in der Reihenfolge der Quelle, ohne die einer
// inneren Tabelle.
function gezeichneteZellen(tabelle) {
  return Array.from(
    tabelle.querySelectorAll(
      ':scope > thead > tr > th, :scope > thead > tr > td, ' +
        ':scope > tbody > tr > th, :scope > tbody > tr > td',
    ),
  );
}

// Die Zelle der äußeren Tabelle, in der `ziel` liegt, oder null.
function aeussereZelle(ziel, tabelle) {
  let zelle = ziel.closest('th, td');
  while (zelle && zelle.closest('table') !== tabelle) {
    zelle = zelle.parentElement ? zelle.parentElement.closest('th, td') : null;
  }
  return zelle;
}

// Bindet den Klick-Weg an den Container eines Block-Widgets. `source` ist der
// Block-Text ohne Zitat-Präfixe, mit dem das Widget gebaut wurde. Läuft bei
// jedem Einhängen, weil der Klon aus dem Zwischenspeicher keine Zuhörer trägt.
//
// Ohne gezeichnete Tabelle geschieht nichts: Bei ausgeschalteter Erweiterung
// oder defektem Block steht im Widget ein Code-Block.
export function bindLivePerspectiveTableClicks(container, source) {
  const tabelle = container.querySelector(':scope > table.perspective-table');
  if (!tabelle) return;
  // Beim Einhängen festgehalten, denn das Sortieren ordnet die Zeilen später im
  // Baum um; die Elemente selbst bleiben dieselben.
  const nummer = new Map(gezeichneteZellen(tabelle).map((zelle, i) => [zelle, i]));
  // mousedown statt click, wie im übrigen Klick-Weg des Live-Modus: click käme
  // nach der Auswahl-Behandlung des Browsers.
  container.addEventListener('mousedown', (event) => {
    if (event.button !== 0 || event.defaultPrevented) return;
    const ziel = event.target;
    if (!(ziel instanceof Element) || ziel.closest(EIGENE_BEDIENUNG)) return;
    // Kein Riegel gegen den Schreibschutz: Die Schreibmarke zu setzen ist keine
    // Änderung, der Block öffnet auch bei ausgeschaltetem Bearbeiten.
    const editorEl = container.closest('.cm-editor');
    const view = editorEl ? EditorView.findFromDOM(editorEl) : null;
    if (!view) return;
    const zeilen = String(source).split('\n');
    const stellen = zellStellen(zeilen);
    const zelle = aeussereZelle(ziel, tabelle);
    // Geht die Zählung nicht auf, führt der Klick an den Anfang des Blocks
    // statt in eine falsche Zelle; ebenso ein Klick neben jede Zelle.
    const stelle = zelle && stellen.length === nummer.size ? stellen[nummer.get(zelle)] : null;
    let offset = 0;
    if (stelle) {
      for (let i = 0; i < stelle.zeile; i++) offset += zeilen[i].length + 1;
      offset += stelle.spalte;
    }
    const basis = view.posAtDOM(container);
    const praefixe = zitatPraefixeAb(view.state.doc, basis, zeilen.length);
    const anker = dokStelle(basis, praefixe, source, offset);
    event.preventDefault();
    view.dispatch({
      selection: { anchor: Math.max(0, Math.min(anker, view.state.doc.length)) },
      scrollIntoView: true,
    });
    view.focus();
  });
}
