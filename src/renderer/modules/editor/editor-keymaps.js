// Kommando-Tabellen und Tastenbelegungen des Editors: Registry-Keymap der
// editorScoped-Kommandos, Listen-Komfort, Schreibschutz-Wache, Listen-Ausstieg
// und Tabellen-Komfort.
//
// Auszug aus editor.js, 4T-001002 (Epic 3E-000196). Die Belegungen sind einmalige
// Extension-Werte und leben ausschliesslich hier; ihre Praezedenz-Zusagen
// stehen unveraendert an der jeweiligen Belegung, die Reihenfolge des Einbaus
// unveraendert in createEditorState.
'use strict';

import { Prec } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { foldAll, foldCode, unfoldAll, unfoldCode } from '@codemirror/language';
import { indentLess, indentMore } from '@codemirror/commands';
// 4T-000207 (Epic 3E-000015): Editor-Keymap (Fold-Kommandos) aus der Kommando-
// Registry statt des pauschalen foldKeymap; Bindings damit konfigurierbar.
import { COMMANDS, mergeBindings } from '../../../shared/commands/commands.js';
import { acceleratorToCmKey } from '../../../shared/commands/command-bindings.js';
// 4T-000292 (Epic 3E-000052): Kommandos deaktivierter Erweiterungen auch aus
// der Editor-Keymap filtern (Muster der Dispatcher-Map in app-init.js).
import { disabledCommandIdSet } from '../../../shared/extensions/extensions-core.js';
import { getDisabledExtensionIds, isExtensionActive } from '../extensions/extension-lifecycle.js';
import { state } from '../app/app-state.js';
import {
  buildEmptyTableRow,
  findCellAt,
  parseTableCells,
} from '../../../shared/markdown/table-edit.js';
// 4T-000599 (Epic 3E-000112): Struktur-Kern der Listen-Bearbeitung plus sein
// Laufzeit-Backend (Nutzung nur in Funktionskörpern).
import { LIST_INDENT_STEP, LIST_LINE_RE } from '../../../shared/markdown/list-outline.js';
// 4T-002343: Zaun-Zustände der Listen-Bearbeitung, dieselben Rand-Regeln wie im
// Struktur-Kern und in der selbsttätigen Nummerierung.
import { blockEnde, oeffnenderZaun } from '../../../shared/markdown/list-fence.js';
import {
  runListExit,
  runListIndentSubtree,
  runListMove,
  runListSelectSubtree,
} from './editor-list-tools.js';
// 4T-001716 (Epic 3E-000301): Zeilenumbruch im Listenpunkt (Kommando-Wrapper
// unten), der Code-Block-Test aus seinem Blatt-Modul (bis dahin hier
// definiert) und die Kopf-Erkennung für die Folgezeilen des zeilenweisen
// Einrückens. editor-list-enter.js lädt nichts von hier zurück.
import { runListLineBreak } from './editor-list-enter.js';
// 4T-001862: dort liegt seither auch die Tabellen-Erkennung (Re-Export unten).
import { isTableContextLine, lineInsideCodeBlock } from './editor-code-zeile.js';
import { parseListItemHead } from '../../../shared/markdown/list-outline.js';
// 4T-001575 (Epic 3E-000282): reine Spalten-Rechnung des Cursor-Sprungs. Das
// Modul importiert bewusst nichts aus dem Renderer zurueck (Begruendung in
// seinem Kopf-Kommentar).
import { schreibSpalte } from './editor-cursor-sprung.js';
// 4T-000590 (Epic 3E-000109): Laufzeit-Backend der table.*-Kommandos (Nutzung
// nur in Funktionskörpern, Laufzeit-Zyklus unkritisch).
import { runTableCommand } from './editor-table-tools.js';
// 4T-000378 (Epic 3E-000071): Format-/Link-Kommando-Funktionen für die Editor-
// Keymap (Hotkey-Pfad); dasselbe FORMAT_COMMANDS speist das Kontextmenü.
// editor-format.js importiert nicht zurueck, der Spread unten darf deshalb
// bereits zur Lade-Zeit lesen.
import { FORMAT_COMMANDS } from './editor-format.js';
// 4T-002554 (Epic 3E-000389): «Als reinen Text einfügen» (Kern) und «Als Tabelle
// einfügen» (table-tools); Nutzung nur in Funktionskörpern.
import { fuegeReinenTextEin, fuegeTextAlsTabelleEin } from './editor-tabelle-einfuegen.js';

// 4T-000590 (Epic 3E-000109): Tabellen-Kommandos (editorScoped) als dünne
// Wrapper auf das Laufzeit-Backend in editor-table-tools.js. Das Objekt
// entsteht lokal (kein Top-Level-Zugriff auf das zyklisch geladene Modul);
// runTableCommand wird erst beim Aufruf aufgelöst.
const TABLE_OPS = [
  'alignLeft',
  'alignCenter',
  'alignRight',
  'rowUp',
  'rowDown',
  'rowInsert',
  'rowDelete',
  'colLeft',
  'colRight',
  'colInsert',
  'colDelete',
  'transpose',
];
const TABLE_COMMAND_FUNCTIONS = Object.fromEntries(
  TABLE_OPS.map((op) => [`table.${op}`, (view) => runTableCommand(view, op)]),
);

// 4T-000207: CodeMirror-Funktionen der editorScoped-Kommandos. Die Bindings
// kommen aus der Registry (Defaults plus User-Overrides aus state).
export const EDITOR_COMMAND_FUNCTIONS = {
  'editor.fold': foldCode,
  'editor.unfold': unfoldCode,
  'editor.foldAll': foldAll,
  'editor.unfoldAll': unfoldAll,
  // 4T-000378: Zeichen-Format- und Link-Kommandos (editorScoped).
  ...FORMAT_COMMANDS,
  // 4T-000590: Tabellen-Operationen des Kontextmenü-Untermenüs.
  ...TABLE_COMMAND_FUNCTIONS,
  // 4T-002554: Einfügen aus der Zwischenablage als reiner Text bzw. als Tabelle.
  'edit.pastePlain': (view) => fuegeReinenTextEin(view),
  'edit.pasteAsTable': (view) => fuegeTextAlsTabelleEin(view),
  // 4T-000599 (Epic 3E-000112): Listenpunkt samt Teilbaum verschieben. Liefert
  // der Handler false (keine Listenzeile), faellt der Tastendruck an den
  // defaultKeymap durch, der Alt+Pfeil auf moveLineUp/-Down bindet — das
  // Kuerzel bleibt damit ausserhalb von Listen wie bisher nuetzlich.
  'list.moveUp': (view) => runListMove(view, -1),
  'list.moveDown': (view) => runListMove(view, +1),
  // 4T-000600 (Epic 3E-000112): Listenpunkt samt Teilbaum auswaehlen.
  'list.selectSubtree': (view) => runListSelectSubtree(view),
  // 4T-001716 (Epic 3E-000301): harter Zeilenumbruch im Listenpunkt. Liefert
  // der Handler false (Code-, Tabellen-Zeile, Auswahl), fällt Umschalt+Eingabe
  // an die Standard-Belegung durch.
  'list.lineBreak': (view) => runListLineBreak(view),
};

/**
 * Baut die Keymap der editorScoped-Kommandos aus Registry-Defaults und
 * Nutzer-Belegungen; Kommandos abgeschalteter Erweiterungen bleiben ohne
 * Bindung, ihre eigenen Kürzel schlucken die Taste (4T-003403).
 *
 * @returns {import('@codemirror/state').Extension} Keymap-Extension.
 */
export function buildEditorCommandKeymap() {
  const effective = mergeBindings(state.hotkeyOverrides);
  // 4T-000292: Kommandos effektiv deaktivierter Erweiterungen ohne Binding.
  const disabledCommands = disabledCommandIdSet(getDisabledExtensionIds());
  const entries = [];
  for (const cmd of COMMANDS) {
    if (!cmd.editorScoped) continue;
    if (disabledCommands.has(cmd.id)) continue;
    const run = EDITOR_COMMAND_FUNCTIONS[cmd.id];
    if (!run) continue;
    for (const binding of effective[cmd.id] || []) {
      const key = acceleratorToCmKey(binding);
      if (key) entries.push({ key, run });
    }
  }
  // 4T-003403 (Nachtrag Fehler-Release 2): Das eigene Kürzel eines
  // abgeschalteten Befehls schluckt die Taste, statt sie an die Standard-
  // Belegung des Editors weiterzugeben (Strg+Umschalt+K löschte sonst die
  // Zeile). Die Einträge stehen hinter den aktiven, eine Taste eines aktiven
  // Befehls bleibt unberührt, damit dessen Rückgabe «false» weiter durchfällt.
  const aktiveTasten = new Set(entries.map((e) => e.key));
  for (const key of eigeneTastenAbgeschalteterBefehle(state.hotkeyOverrides, disabledCommands)) {
    if (aktiveTasten.has(key)) continue;
    aktiveTasten.add(key);
    entries.push({ key, run: () => true });
  }
  return keymap.of(entries);
}

/**
 * 4T-003403 (Nachtrag Fehler-Release 2): Editor-Tasten, die der Anwender
 * selbst auf einen abgeschalteten Befehl gelegt hat, für jeden Befehl der
 * Registry, auch die des Kommando-Verteilers im Fenster. Eine Belegung gleich
 * der Vorgabe des Befehls zählt nicht als eigene: Die Standard-Belegung eines
 * abgeschalteten Befehls fällt wie in 1.166.1 an den Editor durch (etwa
 * Alt+Pfeil hoch ohne «Outliner»).
 *
 * @param {Record<string, unknown>} overrides Nutzer-Belegungen aus dem Store.
 * @param {Set<string>} disabledCommands Kennungen abgeschalteter Befehle.
 * @returns {string[]} Tasten in der Schreibweise von CodeMirror.
 */
function eigeneTastenAbgeschalteterBefehle(overrides, disabledCommands) {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return [];
  const tasten = [];
  for (const cmd of COMMANDS) {
    if (!disabledCommands.has(cmd.id)) continue;
    if (!Object.prototype.hasOwnProperty.call(overrides, cmd.id)) continue;
    const eigene = overrides[cmd.id];
    if (typeof eigene !== 'string' || eigene === '') continue;
    const key = acceleratorToCmKey(eigene);
    if (!key) continue;
    if (cmd.defaultBindings.some((b) => acceleratorToCmKey(b) === key)) continue;
    tasten.push(key);
  }
  return tasten;
}

// 4T-000016: Tab/Shift+Tab in Markdown-Listen rueckt Listen-Eintraege ein bzw.
// aus. Erkannt werden ungeordnete Marker (`-`, `*`, `+`, inkl. Task-Liste
// `- [ ]` / `- [x]`) und geordnete Marker (`1.`, `2.`, ...). Die Variante
// mit Klammer (`1)`) wird bewusst nicht unterstuetzt. Einrueck-Schrittweite
// ist zwei Leerzeichen. Beim Einruecken einer geordneten Liste wird die
// Nummer auf `1.` zurueckgesetzt (neue Sub-Liste), beim Ausruecken bleibt
// die Nummer unveraendert. In Code-Bloecken (FencedCode / CodeBlock) greift
// die Logik nicht, damit der Default-Tab dort erhalten bleibt.
//
// 4T-002302 (Epic 3E-000334, A9): Die feste Schrittweite gilt seither nur noch
// ohne übergeordneten Punkt. Sonst rückt das zeilenweise Einrücken um die
// Breite des übergeordneten Markers ein (unter «1. » drei Zeichen), weil die
// Anzeige einen Unterpunkt erst an dessen Inhalts-Spalte erkennt; Umschalt+Tab
// nimmt dieselbe Breite zurück (listParentAbove, applyListIndent).
//
// 4T-000599 (Epic 3E-000112): Regex und Schrittweite leben im Struktur-Kern
// src/shared/markdown/list-outline.js (dort nutzen sie auch die reinen
// Teilbaum-Operationen); hier bleiben sie als Re-Export fuer die Bestands-
// Konsumenten stehen. Muster src/shared/markdown/table-edit.js.
export { LIST_LINE_RE, LIST_INDENT_STEP };

// 4T-001716 (Epic 3E-000301): Der Code-Block-Test `lineInsideCodeBlock` liegt
// seither im Blatt-Modul editor-code-zeile.js (Import oben); seine Verbraucher
// laden ihn dort.

// Liefert true, wenn mindestens eine Zeile in der aktuellen Selektion ein
// Listen-Marker traegt; sonst false (dann faellt der Tab-Handler durch und
// CodeMirror behaelt sein Default-Verhalten).
export function selectionTouchesList(state) {
  for (const range of state.selection.ranges) {
    const fromLine = state.doc.lineAt(range.from).number;
    const toLine = state.doc.lineAt(range.to).number;
    for (let n = fromLine; n <= toLine; n++) {
      const line = state.doc.line(n);
      if (!LIST_LINE_RE.test(line.text)) continue;
      if (lineInsideCodeBlock(state, line)) continue;
      return true;
    }
  }
  return false;
}

// 4T-001716 (Epic 3E-000301, E15): Ohne «Listen-Struktur» nimmt das zeilenweise
// Ein- und Ausrücken die Folgezeilen eines Punkts mit, damit er nicht
// zerreißt: eingerückte Zeilen ohne Marker bis zum nächsten Listenpunkt, zur
// Leerzeile oder zur ersten Code-Zeile. `shift` ist die Strecke, um die die
// Inhalts-Spalte des Punkts wandert (negativ beim Ausrücken). Mit der
// Erweiterung bleibt alles wie zuvor; dort trägt die Teilbaum-Mitnahme.
// 4T-002302: `shift` folgt seither der tatsächlichen Einrück-Breite des Punkts
// (Marker-Breite des übergeordneten Punkts), nicht mehr der festen Schrittweite.
// 4T-002326 (Epic 3E-000353): Beginnt unter den Folgezeilen ein eingerückter
// Code-Block, wandert er vollständig mit: öffnende Zaun-Zeile, Inhalt samt
// Leerzeilen und schließende Zaun-Zeile. Die Sperre `lineInsideCodeBlock`
// bleibt für Zeilen eines Code-Blocks, den keine mitgenommene Zaun-Zeile
// geöffnet hat; die öffnende Zaun-Zeile selbst ist am Zeilenanfang noch keine
// Code-Zeile, ihr Inhalt dagegen schon, und dort endete die Mitnahme bisher.
function carryContinuationLines(state, itemLine, shift, changes, seenLines) {
  if (shift === 0 || isExtensionActive('outliner')) return;
  const carry = (line, leading) => {
    seenLines.add(line.number);
    if (shift > 0) changes.push({ from: line.from, insert: ' '.repeat(shift) });
    else changes.push({ from: line.from, to: line.from + Math.min(-shift, leading) });
  };
  for (let n = itemLine + 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    if (line.text.trim() === '') return;
    if (parseListItemHead(line.text)) return;
    const leading = leadingWidth(line.text);
    if (leading === 0 || lineInsideCodeBlock(state, line)) return;
    carry(line, leading);
    const fence = oeffnenderZaun(line.text);
    if (fence) {
      n = carryFencedBody(state, n, fence, carry, seenLines);
      if (n < 0) return;
    }
  }
}

function leadingWidth(text) {
  return /^[ \t]*/.exec(text)[0].length;
}

// 4T-002326: nimmt den Inhalt des Blocks hinter der Zaun-Zeile `open` mit.
// Inhalts-Zeilen folgen der Strecke wie jede Folgezeile, Leerzeilen bleiben
// unverändert. Rückgabe: die letzte Zeile des Blocks, an der die Mitnahme
// weiterläuft, oder -1, wenn sie endet. Rand-Entscheidung des Tasks: Ein
// Block ohne schließende Zaun-Zeile endet am Dokument-Ende oder an der Zeile,
// an der die Mitnahme nach den bisherigen Regeln endet (Leerzeile, nächster
// Listenpunkt, Zeile ohne Einrückung); die Code-Sperre gilt in ihm nicht.
// 4T-002343: Zaun-Zeile, Schluss und Ende eines Blocks ohne Schluss kommen aus
// list-fence.js (`oeffnenderZaun`, `blockEnde`), damit die Rand-Regeln nur
// dort stehen; das Verhalten ist unverändert.
function carryFencedBody(state, open, fence, carry, seenLines) {
  const textAt = (n) => state.doc.line(n).text;
  const ende = blockEnde(textAt, open, state.doc.lines, fence, parseListItemHead);
  const letzte = ende.schluss >= 0 ? ende.schluss : ende.weiter - 1;
  for (let n = open + 1; n <= letzte; n++) {
    const line = state.doc.line(n);
    if (line.text.trim() === '') {
      seenLines.add(n);
      continue;
    }
    carry(line, leadingWidth(line.text));
  }
  return ende.schluss;
}

// 4T-002302 (Epic 3E-000334, A9): nächster vorangehender Listenpunkt, dessen
// Einrückung `passt` (Länge der führenden Leerraum-Zeichen). Gesucht wird im
// Listen-Block: Eine Leerzeile oder eine Zeile ohne Einrückung, die kein Punkt
// ist, beendet ihn (dieselbe Grenze zieht der Struktur-Kern list-outline.js).
// Zeilen in Code-Blöcken gelten nie als Punkt. Liefert Zeilen-Nummer,
// Einrückungs-Länge und Marker (ohne Aufgaben-Kästchen, LIST_LINE_RE) oder null.
function listParentAbove(state, lineNo, passt) {
  for (let n = lineNo - 1; n >= 1; n--) {
    const line = state.doc.line(n);
    if (line.text.trim() === '') return null;
    const m = LIST_LINE_RE.exec(line.text);
    if (m && !lineInsideCodeBlock(state, line)) {
      if (passt(m[1].length)) return { number: n, leading: m[1].length, marker: m[2] };
    } else if (!/^[ \t]/.test(line.text)) {
      return null;
    }
  }
  return null;
}

// Erzeugt eine Transaktion, die Listen-Zeilen der aktuellen Selektion ein-
// oder ausrueckt. delta = +1 (Einruecken) oder -1 (Ausruecken). Nicht-Listen-
// Zeilen bleiben unveraendert, außer den Folgezeilen eines Punkts ohne
// «Listen-Struktur» (4T-001716, carryContinuationLines). Alle Aenderungen laufen als ein dispatch, damit
// Strg+Z sie als atomaren Schritt rueckgaengig macht.
export function applyListIndent(view, delta) {
  const state = view.state;
  if (state.readOnly) return false;
  // 4T-000599 (Epic 3E-000112): Bei aktiver Erweiterung nimmt der Ein-Zeilen-Fall
  // den Teilbaum mit und nummeriert danach neu. Der Handler liefert false,
  // wenn er nicht greift (mehrzeilige Auswahl, keine Listenzeile, Code-
  // Block) — dann laeuft unveraendert das zeilenweise Bestands-Verhalten.
  if (isExtensionActive('outliner') && runListIndentSubtree(view, delta)) return true;
  if (!selectionTouchesList(state)) return false;
  const changes = [];
  const seenLines = new Set();
  // 4T-002302: Einrück-Breite je bereits eingerückter Zeile dieses Tastendrucks.
  // Ist der übergeordnete Punkt selbst Teil der Auswahl, übernimmt die Zeile
  // seine Breite, damit eine mehrzeilige Auswahl als Block wandert.
  const indentWidths = new Map();
  for (const range of state.selection.ranges) {
    const fromLine = state.doc.lineAt(range.from).number;
    const toLine = state.doc.lineAt(range.to).number;
    for (let n = fromLine; n <= toLine; n++) {
      if (seenLines.has(n)) continue;
      seenLines.add(n);
      const line = state.doc.line(n);
      const m = LIST_LINE_RE.exec(line.text);
      if (!m) continue;
      if (lineInsideCodeBlock(state, line)) continue;
      const leading = m[1];
      const marker = m[2];
      const isOrdered = /^\d+\.\s$/.test(marker);
      if (delta > 0) {
        // 4T-002302 (A9): Übergeordnet wird der nächste vorangehende Punkt mit
        // gleicher oder geringerer Einrückung (ein Geschwister wird zum
        // Elternteil); eingerückt wird um seine Marker-Breite samt Leerzeichen
        // («1. » drei, «10. » vier, «- » zwei, ein Aufgaben-Kästchen zählt
        // nicht mit). Ohne solchen Punkt bleibt die feste Schrittweite.
        const parent = listParentAbove(state, n, (lead) => lead <= leading.length);
        let width = LIST_INDENT_STEP;
        if (parent) width = indentWidths.get(parent.number) ?? parent.marker.length;
        indentWidths.set(n, width);
        if (isOrdered) {
          // Marker (z.B. "2. ") inklusive Leerzeichen ersetzen durch die
          // Einrückung plus "1. " (Sub-Liste startet wieder bei 1).
          changes.push({
            from: line.from,
            to: line.from + leading.length + marker.length,
            insert: leading + ' '.repeat(width) + '1. ',
          });
        } else {
          // Einrückung vor dem Marker einfügen, Marker unverändert.
          changes.push({
            from: line.from + leading.length,
            insert: ' '.repeat(width),
          });
        }
        // 4T-001716: Folgezeilen um dieselbe Strecke wie die Inhalts-Spalte.
        const shift = isOrdered ? width + 3 - marker.length : width;
        carryContinuationLines(state, n, shift, changes, seenLines);
      } else {
        if (leading.length === 0) continue; // Ebene 0 -> No-Op
        // 4T-002302 (A9): spiegelbildlich zum Einrücken die Differenz zum
        // nächsten vorangehenden Punkt mit geringerer Einrückung entfernen,
        // höchstens die vorhandene Einrückung; ohne ihn die feste Schrittweite.
        const parent = listParentAbove(state, n, (lead) => lead < leading.length);
        const step = parent ? leading.length - parent.leading : LIST_INDENT_STEP;
        const removeCount = Math.min(step, leading.length);
        changes.push({
          from: line.from,
          to: line.from + removeCount,
          insert: '',
        });
        carryContinuationLines(state, n, -removeCount, changes, seenLines);
      }
    }
  }
  if (!changes.length) return false;
  view.dispatch(
    state.update({
      changes,
      userEvent: delta > 0 ? 'input.indent.more' : 'input.indent.less',
      scrollIntoView: true,
    }),
  );
  return true;
}

// Eigene Keymap mit hoher Praezedenz, damit Tab/Shift-Tab vor dem
// defaultKeymap greifen. Gibt false zurueck, wenn keine Listen-Zeile betroffen
// ist; CodeMirror reicht den Tastendruck dann an die naechste Bindung weiter
// (Default-Verhalten ausserhalb von Listen bleibt unveraendert).
export const listIndentKeymap = Prec.high(
  keymap.of([
    { key: 'Tab', run: (view) => applyListIndent(view, +1) },
    { key: 'Shift-Tab', run: (view) => applyListIndent(view, -1) },
  ]),
);

// 4T-000656 (Epic 3E-000112): Tabulator ausserhalb von Listen und Tabellen.
//
// Ohne diese Belegung ist die Taste dort unbelegt (CodeMirror bindet sie im
// Standard bewusst nicht), der Tastendruck erreicht die Anwendung und der
// Fokus wandert zum naechsten Element — in der geteilten Ansicht also in die
// Render-Pane. Der Product Owner hat das als stoerend gemeldet und
// entschieden, es einstellbar zu machen (Store-Key input.tabIndents,
// Default an).
//
// Bewusst ohne Compartment: Der Handler liest den Laufzeit-Zustand bei jedem
// Tastendruck, damit der Schalter ohne Rekonfiguration aller offenen Panes
// wirkt. Die Belegung traegt keine erhoehte Praezedenz und greift damit erst,
// wenn Tabellen- und Listen-Handler abgelehnt haben. indentMore/indentLess
// pruefen den Schreibschutz selbst.
export const tabIndentKeymap = keymap.of([
  {
    key: 'Tab',
    run: (view) => (state.tabIndents !== false ? indentMore(view) : false),
    shift: (view) => (state.tabIndents !== false ? indentLess(view) : false),
  },
]);

// === 4T-000640 (Epic 3E-000069): Schreibschutz-Wache der Tastenbelegung ==========
// EditorState.readOnly blockiert nur den DOM-Eingabepfad, nicht Kommandos aus
// einer Tastenbelegung. Die Standard-Kommandos (@codemirror/commands) pruefen
// den Schreibschutz deshalb selbst, ebenso alle App-eigenen Handler
// (applyListIndent, handleTableTab/-Enter, Picker, Kontextmenue). Die
// eingekaufte Markdown-Belegung tut es NICHT: sie bindet Enter an
// insertNewlineContinueMarkup und Backspace an deleteMarkupBackward, und
// beide schreiben bedingungslos. Im reinen Lesemodus erzeugte Enter am Ende
// einer nummerierten Liste dadurch die naechste Nummer (PO-Meldung).
//
// Statt die Belegung abzuschalten (addKeymap: false) und ihre Kommandos
// selbst nachzubauen, faengt diese Wache die schreibenden Tasten VOR jeder
// anderen Bindung ab, solange der Schreibschutz gilt. Prec.highest ist
// noetig, weil lang-markdown seine Belegung mit Prec.high einhaengt. Der
// Schutz wirkt damit auch fuer kuenftige Erweiterungen, die dieselben Tasten
// belegen; im Bearbeitungs-Modus liefert die Wache false und alles laeuft
// unveraendert weiter.
// 4T-001716 (Epic 3E-000301): Umschalt+Eingabe ist seit dem Zeilenumbruch im
// Listenpunkt die umbelegbare Vorgabe des Kommandos `list.lineBreak`; dessen
// Handler prüft den Schreibschutz selbst, die Wache fängt die Taste trotzdem
// weiter ab, damit sie auch umbelegt im Lesemodus nichts schreibt.
// 4T-003452: Strg+U und Alt+U («Auswahl zurücknehmen» und «wiederholen») nehmen
// auch Text zurück und prüfen den Schreibschutz, anders als Strg+Z, nicht.
const READ_ONLY_GUARD_KEYS = [
  'Enter',
  'Shift-Enter',
  'Mod-Enter',
  'Backspace',
  'Delete',
  'Mod-u',
  'Alt-u',
];

export const readOnlyGuardKeymap = Prec.highest(
  keymap.of(READ_ONLY_GUARD_KEYS.map((key) => ({ key, run: (view) => view.state.readOnly }))),
);

// 4T-000600 (Epic 3E-000112): Listen-Ausstieg auf der obersten Ebene. Braucht
// Prec.highest, weil die eingekaufte Markdown-Belegung mit Prec.high kommt
// und Enter sonst vor diesem Handler behandelt. Steht in der Extension-Liste
// NACH der Schreibschutz-Wache, damit die im Lesemodus zuerst greift; in
// allen anderen Faellen liefert der Handler false und die eingekaufte
// Fortsetzung laeuft unveraendert.
export const listExitKeymap = Prec.highest(
  keymap.of([{ key: 'Enter', run: (view) => runListExit(view) }]),
);

// === 4T-001575 (Epic 3E-000282): Cursor-Sprung hinter den Listen-Marker =========
// Pfeil rechts am Zeilenende setzt die Marke an die Schreibposition der
// Folgezeile statt an ihren Anfang, sofern diese eine Listenzeile ist.
//
// E1 des Epics: bewusst eine eigene Tastenbehandlung statt atomarer Bereiche
// (`EditorView.atomicRanges`). Atomare Bereiche wirken in BEIDE Richtungen und
// machten den Marker damit von links unerreichbar; genau das hat der Product
// Owner ausgeschlossen. Die Abweichung vom Standard-Mechanismus ist damit
// begruendet und nicht stillschweigend gewaehlt.
//
// Die Rueckwaerts-Bewegung ist nicht angefasst, und die Auswahl-Erweiterung
// ebenso nicht: Eine Bindung mit `key` allein deckt die Umschalt-Variante
// nicht ab, dafuer braeuchte es das Feld `shift` (Muster tabIndentKeymap).

/**
 * Ist der Cursor-Sprung eingeschaltet?
 *
 * 4T-001576 (Epic 3E-000282): Liest den Laufzeit-Zustand der Einstellung im
 * Bereich Verhalten, nach dem Muster von `tabIndentKeymap` gleich darueber
 * (`state.tabIndents !== false`, Vorgabe an) — bewusst ohne Compartment, damit
 * der Schalter ohne Rekonfiguration aller offenen Flaechen wirkt. Nur ein
 * ausdrueckliches false schaltet ab; ein unbekannter Wert (frisches Profil,
 * Bestands-Profil ohne den Schluessel) bleibt «an» (E5 des Epics).
 *
 * @returns {boolean} true, solange das Verhalten gilt.
 */
export function istCursorSprungAktiv() {
  return state.cursorSprung !== false;
}

/**
 * Pfeil rechts am Zeilenende: Marke an die Schreibposition der Folgezeile.
 *
 * Greift nur ohne Auswahl, nur am Zeilenende, nur wenn eine Folgezeile
 * existiert und diese eine Listenzeile ausserhalb eines Code-Blocks ist.
 * Liefert sonst false, und CodeMirror reicht den Tastendruck an den
 * defaultKeymap weiter (`cursorCharRight`) — dort bleibt das Verhalten exakt
 * das bisherige.
 *
 * @param {import('@codemirror/view').EditorView} view Ziel-View.
 * @returns {boolean} true, wenn der Tastendruck verbraucht wurde.
 */
export function cursorSprungRechts(view) {
  if (!view || !istCursorSprungAktiv()) return false;
  const editorState = view.state;
  if (editorState.selection.ranges.length !== 1) return false;
  const range = editorState.selection.main;
  if (!range.empty) return false;
  const line = editorState.doc.lineAt(range.head);
  if (range.head !== line.to) return false;
  if (line.number >= editorState.doc.lines) return false;
  const next = editorState.doc.line(line.number + 1);
  // Im Code-Block ist ein Marker roher Text; dieselbe Grenze ziehen alle
  // Listen-Handler des Editors.
  if (lineInsideCodeBlock(editorState, next)) return false;
  const spalte = schreibSpalte(next.text);
  // Spalte 0 gibt es bei einer Listenzeile nicht; der Guard haelt den Sprung
  // trotzdem davon ab, wirkungslos zu dispatchen.
  if (!spalte) return false;
  view.dispatch({ selection: { anchor: next.from + spalte }, scrollIntoView: true });
  return true;
}

// Ohne erhoehte Praezedenz: Die Belegung steht in der Extension-Liste VOR
// keymap.of(defaultKeymap) und greift damit vor cursorCharRight, laesst aber
// ein Nutzer-Binding aus der Kommando-Registry vor sich.
export const cursorSprungKeymap = keymap.of([
  { key: 'ArrowRight', run: (view) => cursorSprungRechts(view) },
]);

// === 4T-000074 (Epic 3E-000013): Tabellen-Editor-Komfort =========================
// Tab/Umschalt+Tab springen zwischen Zellen einer klassischen Pipe-Tabelle.
// Enter am Zeilenende erzeugt eine neue Tabellenzeile mit derselben Spalten-
// Anzahl. Trennerzeilen (|---|---|) und Kopfzeilen werden gleich behandelt
// wie Inhaltszeilen — der Cursor springt einfach durch. Perspective-Tabellen
// (`perspective-table`-Code-Bloecke aus 3E-000006/3E-000007/3E-000008) sind nicht betroffen,
// weil dort eine andere Syntax greift und der Cursor in einem CodeBlock-
// Kontext steht (lineInsideCodeBlock liefert true, Handler bricht ab).
//
// Konflikt-Reihenfolge mit Listen-Indent (4T-000016): tableEditKeymap steht in
// der Extension-Liste VOR listIndentKeymap. Bei nicht-Tabellen-Zeilen liefert
// der Tabellen-Handler false, und die Tab-/Shift+Tab-Taste faellt an
// listIndentKeymap weiter.

// R2-19 (4T-000186): Tabellen-Erkennung `isTableContextLine` (auch randlose
// GFM-Tabellen). Seit 4T-001862 liegt sie unverändert im Blatt-Modul
// editor-code-zeile.js, weil die Eingabetaste in Listen (editor-list-enter.js)
// Tabellen-Zeilen selbst ablehnen muss und von hier nichts laden darf; der
// Re-Export hält die Bestands-Importe (editor-table-tools.js) stabil.
export { isTableContextLine };

/**
 * Springt mit Tab/Umschalt+Tab zwischen den Zellen einer Pipe-Tabelle und
 * haengt hinter der letzten Zelle eine neue Tabellenzeile an.
 *
 * @param {import('@codemirror/view').EditorView} view Ziel-View.
 * @param {'forward'|'backward'} direction Sprung-Richtung.
 * @returns {boolean} true, wenn der Tastendruck verbraucht wurde.
 */
export function handleTableTab(view, direction) {
  const state = view.state;
  if (state.readOnly) return false;
  if (state.selection.ranges.length !== 1) return false;
  const range = state.selection.main;
  if (range.from !== range.to) return false;
  const cursorPos = range.from;
  const line = state.doc.lineAt(cursorPos);
  const lineText = line.text;
  // R2-19 (4T-000186): randlose GFM-Tabellen einschliessen.
  if (!isTableContextLine(state, line)) return false;
  if (lineInsideCodeBlock(state, line)) return false;
  const cells = parseTableCells(lineText);
  if (!cells || cells.length === 0) return false;
  const col = cursorPos - line.from;
  const cellIdx = findCellAt(cells, col);
  if (cellIdx < 0) return false;

  if (direction === 'forward') {
    if (cellIdx < cells.length - 1) {
      // Naechste Zelle in derselben Zeile.
      const target = cells[cellIdx + 1];
      const anchor = line.from + Math.max(target.contentStart, target.start);
      view.dispatch({ selection: { anchor }, scrollIntoView: true });
      return true;
    }
    // Letzte Zelle: in die naechste Tabellen-Zeile oder neue Zeile erzeugen.
    if (line.number < state.doc.lines) {
      const nextLine = state.doc.line(line.number + 1);
      if (isTableContextLine(state, nextLine)) {
        const nextCells = parseTableCells(nextLine.text);
        if (nextCells && nextCells.length > 0) {
          const target = nextCells[0];
          const anchor = nextLine.from + Math.max(target.contentStart, target.start);
          view.dispatch({ selection: { anchor }, scrollIntoView: true });
          return true;
        }
      }
    }
    // Neue Tabellenzeile anhaengen.
    const newRow = buildEmptyTableRow(cells.length);
    const insertPos = line.to;
    // Cursor in die erste Zelle der neuen Zeile: "| | | |" -> Position 2
    // (zwischen erster Pipe und erstem Trenn-Space).
    const cursorTarget = insertPos + 1 + 2;
    view.dispatch({
      changes: { from: insertPos, insert: '\n' + newRow },
      selection: { anchor: cursorTarget },
      scrollIntoView: true,
      userEvent: 'input.table.newrow',
    });
    return true;
  }
  // backward
  if (cellIdx > 0) {
    const target = cells[cellIdx - 1];
    const anchor = line.from + Math.max(target.contentStart, target.start);
    view.dispatch({ selection: { anchor }, scrollIntoView: true });
    return true;
  }
  if (line.number > 1) {
    const prevLine = state.doc.line(line.number - 1);
    if (isTableContextLine(state, prevLine)) {
      const prevCells = parseTableCells(prevLine.text);
      if (prevCells && prevCells.length > 0) {
        const target = prevCells[prevCells.length - 1];
        const anchor = prevLine.from + Math.max(target.contentStart, target.start);
        view.dispatch({ selection: { anchor }, scrollIntoView: true });
        return true;
      }
    }
  }
  // Erste Zelle der ersten Tabellen-Zeile: kein Effekt, aber Tab-Default
  // (Einfuegen eines Tab-Zeichens) wuerde die Tabelle zerstoeren. Wir
  // schlucken die Taste hier.
  return true;
}

/**
 * Erzeugt mit Enter am Zeilenende eine neue Tabellenzeile; bei vollstaendig
 * leerer Zeile steigt die Schreibmarke aus der Tabelle aus.
 *
 * @param {import('@codemirror/view').EditorView} view Ziel-View.
 * @returns {boolean} true, wenn der Tastendruck verbraucht wurde.
 */
export function handleTableEnter(view) {
  const state = view.state;
  if (state.readOnly) return false;
  if (state.selection.ranges.length !== 1) return false;
  const range = state.selection.main;
  if (range.from !== range.to) return false;
  const cursorPos = range.from;
  const line = state.doc.lineAt(cursorPos);
  const lineText = line.text;
  // R2-19 (4T-000186): randlose GFM-Tabellen einschliessen.
  if (!isTableContextLine(state, line)) return false;
  if (lineInsideCodeBlock(state, line)) return false;
  // Nur am Zeilenende greifen (nach dem Cursor folgt nur Whitespace bis
  // zum Zeilenende). Mittendrin uebernimmt Default.
  const afterCursor = lineText.substring(cursorPos - line.from);
  if (afterCursor.trim() !== '') return false;
  const cells = parseTableCells(lineText);
  if (!cells || cells.length === 0) return false;

  // Wenn die aktuelle Zeile vollstaendig leer ist (alle Zellen ohne Inhalt),
  // wertet der Nutzer das als Ausstieg aus der Tabelle. Wir loeschen die
  // leere Zeile und lassen einen Default-Enter folgen (durchfallen). Damit
  // landet der Cursor in einer leeren Absatzzeile unterhalb der Tabelle.
  const allEmpty = cells.every((c) => c.contentStart === c.contentEnd);
  if (allEmpty) {
    // Tabellen-Ausstieg: leere Zeile loeschen, Cursor in eine leere
    // Absatzzeile unterhalb der Tabelle setzen.
    const lineFrom = line.from;
    // Auch das vorangehende Newline mit entfernen, sofern vorhanden, damit
    // die Tabelle nicht eine Leerzeile am Ende behaelt.
    const deleteFrom = lineFrom > 0 ? lineFrom - 1 : lineFrom;
    // R2-06 (4T-000174): Mitten im Dokument braucht der Ausstieg ZWEI
    // Newlines (Cursor dazwischen = echte leere Absatzzeile vor dem
    // Folgetext); vorher landete der Cursor direkt am Anfang des
    // Folgetexts. Am Doc-Ende reicht eines (bisheriges Verhalten).
    const hasFollowingContent = line.to < state.doc.length;
    view.dispatch({
      changes: { from: deleteFrom, to: line.to, insert: hasFollowingContent ? '\n\n' : '\n' },
      selection: { anchor: deleteFrom + 1 },
      scrollIntoView: true,
      userEvent: 'delete.line',
    });
    return true;
  }

  // Neue Tabellenzeile anhaengen.
  const newRow = buildEmptyTableRow(cells.length);
  const insertPos = line.to;
  const cursorTarget = insertPos + 1 + 2;
  view.dispatch({
    changes: { from: insertPos, insert: '\n' + newRow },
    selection: { anchor: cursorTarget },
    scrollIntoView: true,
    userEvent: 'input.table.newrow',
  });
  return true;
}

export const tableEditKeymap = Prec.high(
  keymap.of([
    { key: 'Tab', run: (view) => handleTableTab(view, 'forward') },
    { key: 'Shift-Tab', run: (view) => handleTableTab(view, 'backward') },
    { key: 'Enter', run: (view) => handleTableEnter(view) },
  ]),
);
