// CodeMirror-Aufbau pro Pane: Compartments, Rechtschreib-Schalter, die beiden
// Editor-Zustaende, Index-Overlay, Heading-Folding-API und Fenstertitel.
// 4T-000179 (Epic 3E-000039): aus renderer.js extrahiertes Modul (mechanischer
// Schnitt in Original-Reihenfolge; Verdrahtung ueber ESM-Live-Bindings).
// 4T-001002 (Epic 3E-000196): Linter, Tastenbelegungen, Einfuege-Handler und
// Vorschau-Aufbau liegen in den Nachbar-Modulen editor-lint.js,
// editor-keymaps.js, editor-paste.js und editor-preview.js; ihre Werte kommen
// als Import zurueck, Reihenfolge und Praezedenz der Extension-Liste in
// createEditorState bleiben davon unberuehrt.
'use strict';

import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  lineNumbers as cmLineNumbers,
  keymap,
  drawSelection,
  placeholder,
  highlightActiveLine,
  highlightActiveLineGutter,
} from '@codemirror/view';
import { Table as LezerTable } from '@lezer/markdown';
// 4T-002055 (Epic 3E-000360): Tabelle direkt unter einer Textzeile im Zitat.
import { TabelleImZitat } from './tabelle-im-zitat.js';
import { t, hatUebersetzungen } from '../../i18n.js';
import {
  syntaxHighlighting,
  codeFolding,
  foldedRanges,
  foldable,
  foldEffect,
  unfoldEffect,
} from '@codemirror/language';
// 4T-000294: Linter und Typewriter-Scroll sind schaltbare Erweiterungen.
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
// 4T-000581 (Epic 3E-000107): Schalter-Aufloesung der Rechtschreibpruefung.
import { SPELLCHECK_EXTENSION_ID, spellcheckAttributeValue } from '../../../shared/spellcheck.js';
// 4T-000589 (Epic 3E-000109): Die reinen Pipe-Tabellen-Text-Helfer leben im
// Shared-Modul table-edit.js (gemeinsamer Kern mit den Tabellen-Operationen
// des Kontextmenüs); editor.js re-exportiert sie für Bestands-Konsumenten.
import {
  findUnescapedPipes,
  isTableLine,
  parseTableCells,
  buildEmptyTableRow,
  findCellAt,
} from '../../../shared/markdown/table-edit.js';
export { findUnescapedPipes, isTableLine, parseTableCells, buildEmptyTableRow, findCellAt };
// 4T-000655 (Epic 3E-000112): Nummerierungs-Invariante beider Editor-Zustaende
// (Nutzung nur in Funktionskörpern, Laufzeit-Zyklus unkritisch).
import { listRenumberFilter } from './editor-list-tools.js';
// 4T-001002 (Epic 3E-000196): Tastenbelegungen des Editors. Laufzeit-Zyklus ueber
// editor-list-tools.js und editor-table-tools.js, Zugriffe nur in
// Funktionskoerpern.
import {
  buildEditorCommandKeymap,
  cursorSprungKeymap,
  listExitKeymap,
  listIndentKeymap,
  readOnlyGuardKeymap,
  tabIndentKeymap,
  tableEditKeymap,
} from './editor-keymaps.js';
// 4T-001002: Markdown-Linter. Laufzeit-Zyklus, Zugriffe nur in Funktionskoerpern.
import { lintField, lintHoverTooltip, lintUpdateListener, scheduleLint } from './editor-lint.js';
// 4T-001002: Einfuege- und Anlagen-Handler. Laufzeit-Zyklus, Zugriffe nur in
// Funktionskoerpern.
import { imageOpenHandler, pasteLinkHandler } from './editor-paste.js';
// 4T-001002: Vorschau-Aufbau des Render-Pane.
import { schedulePreviewUpdate } from './editor-preview.js';
import { history, historyKeymap } from '@codemirror/commands';
// 4T-002642 (Epic 3E-000397): Grund-Belegung ohne Alt+Pfeil links und rechts.
import { editorGrundBelegung } from './editor-grundbelegung.js';
import { markdown } from '@codemirror/lang-markdown';

import { mdHighlightStyle } from '../live/live-deco.js';
// 4T-001312: haengender Einzug umgebrochener Zeilen, in beiden Instanzen fest.
import { haengenderEinzugPlugin } from './editor-einzug.js';
// 4T-001716 (Epic 3E-000301): Aufräumen der leer gebliebenen Folgezeile nach
// dem Zeilenumbruch im Listenpunkt, in beiden Instanzen hinter der
// Schreibschutz-Wache. Das Modul lädt nichts aus editor.js oder
// editor-keymaps.js zurück.
import { listEnterKeymap } from './editor-list-enter.js';
import { rueckgaengigListe, zeigeReiter } from './rueckgaengig-je-reiter.js';
import { schreibschutzFuer } from './text-luecke.js'; // 4T-003450
import {
  calloutMarkerField,
  commentMarkerField,
  footnoteMarkerField,
  frontmatterField,
  inlineCalcMarkerField,
  markMarkerField,
  searchHighlightField,
} from '../live/live-marker-fields.js';
import { liveBasePathFacet } from '../live/live-block-field.js';
// 4T-002351 (Epic 3E-000184): Hervorhebung im workflow-Block (beide Modi).
import { workflowHervorhebung } from '../workflows/workflow-hervorhebung.js';
import { livePreviewExtensions } from '../live/live-widgets.js';
// 4T-000365 (Epic 3E-000067): Block-Metadaten-Indikator im Live-Modus (StateField)
// und Cache-Nachladen beim Tab-/Datei-Wechsel.
import { blockMetaField, refreshBlockMetaForPane } from '../block-meta-indicator.js';
// 4T-002024 (Epic 3E-000192): Lage «Datentabelle angeklickt / Diagramm
// ausgewählt» je Editor, im Grund-Satz statt im Live-Bündel, weil auch die
// gerenderte Hälfte der geteilten Ansicht über diese Ansicht schreibt.
import { lageErweiterung } from '../charts/chart-lage.js';
import { api, getDocText } from '../app/api.js';
import { foldChangeNotifier, foldGutterExtensions, foldStructureField } from './folding.js';
// 4T-003194 (Epic 3E-000493): Die Faltung gilt je Dokument, nicht je Editor.
import { eingabeKlapptAuf, merkeFaltungen, stelleFaltungenHer } from './faltungen-merken.js';
import { scheduleWordCountUpdate, updateWordCountStatusbar } from '../render-mermaid.js';
import { activeTab, editorActivity, getPaneEls, state, tabDisplayName } from '../app/app-state.js';
// 4T-000318 (Epic 3E-000057): gestufter Titel-Suffix (App/Bereich/Fenster) als
// reine Funktion.
import { buildTitleSuffix, buildAppName } from '../app/window-title.js';
import { activateBacklinksFor } from '../panels/panel-backlinks.js';
import { scheduleOutgoingRender } from '../panels/panel-outgoing.js';
import {
  applyOutlineActiveHighlight,
  computeOutlineActiveLine,
  renderOutline,
  scheduleOutlineActiveUpdate,
  scheduleOutlineRender,
} from '../panels/panel-outline.js';
import { scheduleSubpagesRender } from '../panels/panel-subpages.js';
import { scheduleMindmapRender } from '../mindmap/mindmap-pane.js';
import { scheduleCanvasRender } from '../canvas/canvas-pane.js';
// 4T-001847 (Epic 3E-000110): Die Tafel folgt demselben Takt.
import { scheduleKanbanRender } from '../kanban/kanban-pane.js';
// 4T-002160 (Epic 3E-000149): Die Praesentation ebenso.
import { schedulePresentationRender } from '../presentation/presentation-pane.js';
// 4T-000341 (Epic 3E-000061): Breadcrumb folgt Tab-/Modus-Wechseln (Laufzeit-
// Zyklus editor <-> views, Muster wie panels.js).
import { updateSubpageBreadcrumb } from '../views/subpage-breadcrumb.js';
import { saveScroll } from '../views/pane-render.js';
import { setupScrollSyncForPane } from '../views/scroll-sync.js';
import { wendeSchreibmarkeAn } from '../views/lese-position.js';
import { renderTabbar } from '../views/tabbar.js';
import { scheduleAutoSave } from '../views/views.js';
import { renderProperties } from '../properties/properties-fields.js';
// 4T-000364 (Epic 3E-000067): Cursor-Folge und Doc-Aenderung des Block-
// Eigenschaften-Panels (Laufzeit-Zyklus editor <-> block-props-panel, Muster wie
// panels.js/properties-tags.js).
import {
  scheduleBlockPropsCursorUpdate,
  scheduleBlockPropsRender,
} from '../properties/block-props-panel.js';
import { autocompleteExtension, renderTags } from './autocomplete-help.js';
// 4T-000486 (Epic 3E-000091): Schreib-Trigger "\\" oeffnet den Datums-/
// Uhrzeit-Picker (Erweiterungs-Gate liegt im Handler selbst).
// 4T-000487 (PO-Befund Runde 1): dateValuePlugin dekoriert klickbare
// Datums-/Uhrzeit-Werte als Basis-Extension in Quelltext- UND Live-Modus.
import { datePickerTriggerExtension, dateValuePlugin } from '../calendar/date-picker.js';
// 4T-000546 (Epic 3E-000097): calendarValuePlugin dekoriert klickbare
// @{Kalendername: Wert}-Vorkommen (Quelltext- und Live-Modus).
import { calendarValuePlugin } from '../calendar/calendar-picker.js';
// 4T-000943 (Epic 3E-000197): Strg-Zustand der Wert-Marken; Logik im Modul.
import { modifierZustandExtension } from '../live/modifier-zustand.js';
import { scheduleSearchRefresh, search } from '../search/search.js';
// 4T-000377 (Epic 3E-000071): Editor-Kontextmenü (Rechtsklick, Quelltext- und
// Live-Modus). Laufzeit-Zyklus wie bei den übrigen Nachbar-Modulen: das
// Menü-Modul liest paneEditors aus diesem Modul, die Zugriffe stehen auf
// beiden Seiten nur in Funktionskörpern.
import { showEditorContextMenu } from './editor-context-menu.js';
// 4T-000607 (Epic 3E-000114): Format-Toolbar — Sichtbarkeit folgt dem
// Edit-Zustand (syncEditorForPane), die Gedrückt-Zustände der Buttons dem
// Cursor (updateListener). Laufzeit-Zyklus wie editor-context-menu.js.
import { scheduleFormatToolbarStateRefresh, updateFormatToolbarForPane } from './format-toolbar.js';
// 4T-000585 (Epic 3E-000108): Titelzeile — Sichtbarkeit und Text folgen dem
// aktiven Tab und Ansichts-Modus (syncEditorForPane, Muster Format-Toolbar).
import { updateTitleLineForPane } from '../views/title-line.js';

// --- CodeMirror-Editor ------------------------------------------------------
// Pro Pane eine EditorView, die je nach aktivem Tab das Dokument, den
// Read-Only-Stand und die Toggle-Compartments (Zeilennummern, Umbruch)
// aktualisiert. Tab-Wechsel innerhalb derselben Pane resettet das Doc.
export const paneEditors = []; // paneIdx -> EditorView
export const editorCompartments = {
  readOnly: new Compartment(),
  lineNumbers: new Compartment(),
  lineWrap: new Compartment(),
  // 4T-000088 (Epic 3E-000014): basePath fuer Block-Widgets (Tabellen, Code,
  // Embeds) im Live-Modus. Wird bei Tab-Wechsel ueber syncEditorForPane
  // rekonfiguriert, damit der StateField (kein View-Zugriff) den richtigen
  // Pfad fuer Image-Aufloesung kennt.
  basePath: new Compartment(),
  // 4T-000013: Gliederung (Folding-Gutter inkl. Struktur-Field und Width-Sync)
  // toggelbar pro Tab. codeFolding() bleibt dauerhaft aktiv, damit die
  // Tastenkuerzel Strg+Umschalt+[/] auch bei ausgeblendetem Gutter wirken.
  foldGutter: new Compartment(),
  // 4T-000019: Typewriter-Scroll als Compartment, damit der Listener zur
  // Laufzeit ein-/ausgeschaltet werden kann, ohne den Editor neu aufzubauen.
  typewriter: new Compartment(),
  // 4T-000080 (Epic 3E-000014): Live-Preview-Plugin per Compartment, pro
  // Tab-Wechsel ueber syncEditorForPane rekonfiguriert basierend auf
  // tab.viewMode === 'live'. Der urspruengliche Spike-Toggle Strg+Umschalt+P
  // wurde mit 4T-000085 durch den vierten View-Modus abgeloest.
  livePreview: new Compartment(),
  // 4T-000207 (Epic 3E-000015): Registry-gespeiste Keymap der editorScoped-
  // Kommandos (Fold). Compartment, damit 4T-000208 bei hotkeys:changed zur
  // Laufzeit rekonfigurieren kann, ohne den Editor neu aufzubauen.
  commandKeymap: new Compartment(),
  // 4T-000581 (Epic 3E-000107): spellcheck-Attribut der Editor-Flaeche. Das ist
  // der eigentliche Schalter der Rechtschreibpruefung — im Main steht
  // webPreferences.spellcheck fest auf true, weil ein damit erzeugtes
  // WebContents sich sonst nie mehr zum Pruefen bewegen laesst. Compartment,
  // damit der Schalter ohne Neustart und ohne Editor-Neuaufbau wirkt.
  spellcheck: new Compartment(),
  // 4T-002129: Platzhalter des Notiz-Felds. Compartment, damit er dem
  // Sprachwechsel folgt, ohne dass Inhalt, Auswahl, Fokus und Rückgängig-
  // Verlauf des Felds verloren gehen (setzeNotizPlatzhalter).
  notesPlaceholder: new Compartment(),
};

// 4T-002129: Setzt den Platzhalter eines Notiz-Felds neu, samt dem
// aria-placeholder, den CodeMirror zu einem Text-Platzhalter mitführt.
export function setzeNotizPlatzhalter(view, text) {
  if (!view) return;
  view.dispatch({
    effects: editorCompartments.notesPlaceholder.reconfigure(text ? placeholder(text) : []),
  });
}

// 4T-000581 (Epic 3E-000107): Ist die Pruefung gerade wirksam? Schalter aus den
// Einstellungen UND aktive Erweiterung.
export function isSpellcheckActive() {
  return (
    spellcheckAttributeValue(
      state.spellcheck === true,
      isExtensionActive(SPELLCHECK_EXTENSION_ID),
    ) === 'true'
  );
}

// Die Extension fuer das spellcheck-Compartment im aktuellen Zustand.
// CodeMirror setzt am Inhalts-Element von Haus aus spellcheck="false"; ein
// ausdrueckliches 'false' ist damit genau der Bestand ohne diese Erweiterung.
function spellcheckContentAttributes() {
  return EditorView.contentAttributes.of({
    spellcheck: spellcheckAttributeValue(
      state.spellcheck === true,
      isExtensionActive(SPELLCHECK_EXTENSION_ID),
    ),
  });
}

// Zieht den Schalter in allen offenen Editor-Flaechen nach: die Haupt-Editoren
// der Spalten direkt, die Notiz-Felder ueber ein Dokument-Ereignis (sie liegen
// in notes-panel.js, das seinerseits aus diesem Modul liest — der Umweg
// vermeidet den Modul-Zyklus, Muster scg:taskstates-changed).
export function refreshSpellcheckInEditors() {
  for (const view of paneEditors) {
    if (!view) continue;
    view.dispatch({
      effects: editorCompartments.spellcheck.reconfigure(spellcheckContentAttributes()),
    });
  }
  document.dispatchEvent(new CustomEvent('scg:spellcheck-changed'));
}

// Fuer das Notiz-Feld: dieselbe Rekonfiguration auf einer fremden View.
export function applySpellcheckToView(view) {
  if (!view) return;
  view.dispatch({
    effects: editorCompartments.spellcheck.reconfigure(spellcheckContentAttributes()),
  });
}

// 4T-000398 (Epic 3E-000066): Schlanke EditorState-Factory fuer das Notizen-Feld.
// Bewusst ohne die Dokument-Last des Haupt-Editors (Linter/IPC, Folding,
// Autocomplete, Live-Preview, Scroll-Sync, tab.content-Kopplung): nur Basis-
// Editing mit Undo, Markdown-Syntaxfarbe, die Format-Keymap aus der Kommando-
// Registry (Strg+B usw.) und ein Save-Callback bei Doc-Aenderung. Damit wirken
// das bestehende Editor-Kontextmenue (editor-context-menu.js) und die
// Formatierungs-Kuerzel unveraendert, weil beide rein gegen die EditorView-API
// arbeiten. Die Fold-Kommandos der Keymap sind ohne codeFolding() no-op.
export function createNotesEditorState({ content = '', placeholderText = '', onDocChanged } = {}) {
  return EditorState.create({
    doc: content,
    extensions: [
      EditorView.lineWrapping,
      // 4T-000603 (Epic 3E-000113): eingebauten lang-markdown-Paste-Handler
      // abschalten, damit der eigene pasteLinkHandler mit unseren Regeln
      // (Spitze-Klammern, Schalter, Code-Schutz) allein greift.
      markdown({ extensions: [LezerTable, TabelleImZitat], pasteURLAsLink: false }),
      syntaxHighlighting(mdHighlightStyle, { fallback: true }),
      haengenderEinzugPlugin,
      history(),
      // 4T-000640 (Epic 3E-000069): Schreibschutz-Wache vor der Markdown-Belegung.
      readOnlyGuardKeymap,
      // 4T-001862 (Epic 3E-000301, E24): Listen-Ausstieg auch im Notiz-Feld,
      // in derselben Reihenfolge wie im Haupt-Editor vor der eigenen
      // Eingabetaste.
      listExitKeymap,
      // 4T-001716, 4T-001862, 4T-001977 (Epic 3E-000301): leer gebliebene
      // Folgezeile und eigene Eingabetaste in Listen (E24 des Epics).
      listEnterKeymap,
      // 4T-000655 (Epic 3E-000112): Nummerierungs-Invariante auch im Notiz-Feld,
      // damit sich Listen dort wie im Haupt-Editor verhalten (die Listen-
      // Kommandos wirken ueber buildEditorCommandKeymap ohnehin schon hier).
      EditorState.transactionFilter.of(listRenumberFilter),
      // 4T-000603 (Epic 3E-000113): URL-in-Auswahl als Markdown-Link auch im
      // Notiz-Editor, damit das Verhalten (Schalter, Spitze-Klammern bei
      // Klammer-URLs, Code-Schutz) mit dem Haupt-Editor übereinstimmt.
      pasteLinkHandler,
      // 4T-000790 (Epic 3E-000125): Doppelklick auf ein Bild oeffnet die Anlage.
      imageOpenHandler,
      // 4T-000581 (Epic 3E-000107): Das Notiz-Feld folgt demselben Schalter wie
      // der Haupt-Editor (einheitliches Verhalten beider Schreibflaechen).
      editorCompartments.spellcheck.of(spellcheckContentAttributes()),
      editorCompartments.notesPlaceholder.of(placeholderText ? placeholder(placeholderText) : []),
      buildEditorCommandKeymap(),
      keymap.of([...editorGrundBelegung, ...historyKeymap]),
      drawSelection(),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          // 4T-000526 (Epic 3E-000095): Tipp-Aktivitaet fuer die Tipp-Ruhe
          // des Erinnerungs-Dialogs (auch das Notizen-Feld zaehlt).
          editorActivity.lastDocEditAt = Date.now();
          if (typeof onDocChanged === 'function') onDocChanged();
        }
      }),
    ],
  });
}

// 4T-000019: Typewriter-Scroll-Extension. Bei jeder Cursor- oder Selektions-
// Aenderung wird die Cursor-Zeile vertikal in der Editor-Viewport-Mitte
// gehalten. Nicht angewendet bei reinen Doc-Aenderungen ohne Cursor-Bewegung
// — sonst wuerde das Tippen am Zeilenende ein Stottern verursachen.
export const typewriterScrollExtension = EditorView.updateListener.of((update) => {
  if (!update.selectionSet) return;
  // Nur im Edit-Modus aktiv. Im Read-Only-Modus bewegt der Nutzer den
  // Cursor nicht aktiv durch den Text, das wuerde nur stoeren.
  if (update.state.readOnly) return;
  const head = update.state.selection.main.head;
  update.view.dispatch({ effects: EditorView.scrollIntoView(head, { y: 'center' }) });
});

// 4T-000179: foldGutterExtensions nach folding.js verschoben (Wert-
// Einbettung der Gutter-Plugins; Body-Reihenfolge der Modul-Zyklen).

// 4T-000935 (Befund B-08): Der geschriebene Stand einer offenen Datei wandert
// verzoegert in den Index-Overlay des Hauptprozesses, damit die eingebetteten
// Konstrukte der gerenderten Ansicht (Abfrage-Listen, Skript-Bloecke,
// Ereignis-Aggregationen) ihn sehen — ohne Speichern und ohne dass der
// Platten-Stand angetastet wird.
//
// Verzoegert aus demselben Grund wie Lint und automatisches Speichern: Der
// Text geht als Ganzes hinueber, das lohnt nicht je Tastendruck. Das
// anschliessende Ereignis loest die Neubefuellung aus; app-init.js hoert
// darauf und ruft dieselben drei Auffrisch-Wege wie bei einer
// Index-Invalidierung (bewusst ueber ein Dokument-Ereignis statt ueber einen
// Import, der einen Modul-Zyklus ergaebe). Seit 4T-002023 (Epic 3E-000192)
// loest es der Hauptprozess in allen Fenstern aus, nicht mehr dieses Modul im
// eigenen (Entscheidung des Product Owners vom 2026-09-29, «Beide folgen»).
export const INDEX_OVERLAY_DEBOUNCE_MS = 300;
export const INDEX_OVERLAY_EVENT = 'scg:index-overlay-changed';
// 4T-000948: Der Melde-Plan haengt an der DATEI und nicht am Modul. Vorher gab
// es genau einen Timer fuer alle Dateien, und ein neuer Plan raeumte den
// ausstehenden einer anderen Datei mit ab. Getroffen hat das jeden Reiter-
// Wechsel innerhalb der Debounce-Zeit: syncEditorForPane tauscht dabei das
// Editor-Dokument aus, das zaehlt als Doc-Aenderung und plant den Overlay des
// NEUEN Reiters — der geschriebene Stand des eben verlassenen wurde nie
// gemeldet. Der Fehler lag im Bestand von 4T-000935 und traf alle Verbraucher
// der Schicht, nicht nur die Wiki-Einbettung, ueber die er auffiel.
const indexOverlayTimers = new Map(); // Datei-Pfad -> Timer

export function scheduleIndexOverlay(tab) {
  // Ohne Pfad gibt es keinen Index-Eintrag, den man ueberlagern koennte
  // (Unbenannt-Reiter, Handbuch- und System-Seiten).
  if (!tab || !tab.path || tab.manualPage || tab.systemPage) return;
  const filePath = tab.path;
  const content = tab.content;
  // 4T-002812 (Epic 3E-000444): Das Merkmal «ungespeichert» reist mit dem
  // Inhalt und wird wie er zum Planungszeitpunkt festgehalten. Der
  // Editor-Listener hat tab.dirty zu diesem Zeitpunkt schon neu berechnet.
  const ungespeichert = !!tab.dirty;
  const laufend = indexOverlayTimers.get(filePath);
  if (laufend) clearTimeout(laufend);
  const timer = setTimeout(async () => {
    indexOverlayTimers.delete(filePath);
    try {
      // 4T-002023 (Epic 3E-000192): Das Ereignis danach löst der Hauptprozess
      // in ALLEN Fenstern aus, dieses eingeschlossen (app-input-bindings.js,
      // bindOverlayAndBlurEvents); eine Selbst-Meldung hier wäre die zweite.
      // Der gemeldete Pfad reist weiter mit (4T-000948, Befund E-01).
      await api.setIndexOverlay(filePath, content, ungespeichert);
    } catch (err) {
      console.warn('Index-Overlay konnte nicht gesetzt werden:', err);
    }
  }, INDEX_OVERLAY_DEBOUNCE_MS);
  indexOverlayTimers.set(filePath, timer);
}

// 4T-002348 (Epic 3E-000184): Einen anstehenden Melde-Plan sofort ausfuehren
// und abwarten. Vor einem Inhalts-Schritt eines Workflows muss der
// Hauptprozess den ungespeicherten Stand kennen, sonst schriebe er die Platte
// an einem Puffer vorbei, den er wegen der Verzoegerung noch nicht kennt.
// Ohne anstehenden Plan ist nichts zu tun: Der Stand ist dann schon gemeldet.
export async function flushIndexOverlay(tab) {
  if (!tab || !tab.path) return;
  const laufend = indexOverlayTimers.get(tab.path);
  if (!laufend) return;
  clearTimeout(laufend);
  indexOverlayTimers.delete(tab.path);
  try {
    await api.setIndexOverlay(tab.path, tab.content, !!tab.dirty);
  } catch (err) {
    console.warn('Index-Overlay konnte nicht gesetzt werden:', err);
  }
}

// Gegenstueck: Speichern, Verwerfen und Schliessen nehmen den Overlay
// zurueck, damit wieder der Platten-Stand gilt. Ein noch laufender
// Melde-Timer wird dabei abgeraeumt, sonst schriebe er den verworfenen Stand
// unmittelbar danach zurueck.
//
// 4T-000948: Abgeraeumt wird nur der Plan DIESER Datei. Vorher traf es den
// einen Modul-Timer und damit gegebenenfalls den ausstehenden Plan einer
// ganz anderen Datei.
export async function clearIndexOverlayFor(filePath) {
  if (!filePath) return;
  const laufend = indexOverlayTimers.get(filePath);
  if (laufend) {
    clearTimeout(laufend);
    indexOverlayTimers.delete(filePath);
  }
  try {
    // 4T-000948: auch die Ruecknahme meldet ihren Pfad — nach Verwerfen oder
    // Schliessen soll eine Einbettung dieser Datei wieder den Platten-Stand
    // zeigen. Seit 4T-002023 meldet der Hauptprozess an alle Fenster.
    await api.clearIndexOverlay(filePath);
  } catch (err) {
    console.warn('Index-Overlay konnte nicht zurueckgenommen werden:', err);
  }
}

export function createEditorState(opts = {}) {
  return EditorState.create({
    doc: opts.content || '',
    extensions: [
      editorCompartments.readOnly.of(EditorState.readOnly.of(opts.readOnly !== false)),
      // 4T-000013: Heading-Folding mit Hierarchie-Spuren. Der eigene
      // headingFoldGutter ersetzt CodeMirrors foldGutter und zeichnet pro
      // Heading-Ebene eine vertikale Spur plus eine 7. Spur fuer Block-
      // Folding (ListItem, Blockquote, FencedCode, HTMLBlock, Table). Die
      // Region-Erkennung nutzt weiterhin den foldService aus
      // @codemirror/lang-markdown (ueber foldable/foldedRanges/foldEffect);
      // codeFolding() aktiviert das foldState-Field, das ohne foldGutter()
      // sonst nicht im State waere. Die Fold-Tastenkuerzel kommen seit
      // 4T-000207 aus der Kommando-Registry (commandKeymap-Compartment unten).
      codeFolding(),
      // 4T-003414 (Bündel 3E-000493): Eine Eingabe bei Schreibmarke in einem
      // zugeklappten Bereich klappt ihn zuerst auf und landet an der Marke.
      eingabeKlapptAuf,
      // foldStructureField dauerhaft aktiv, weil das Outline-Panel (4T-000014)
      // seine Heading-Liste daraus liest. Nur die visuelle Spalte
      // (headingFoldGutter + foldGutterWidthSync) wird ueber das Compartment
      // ein-/ausgeschaltet.
      foldStructureField,
      editorCompartments.foldGutter.of(opts.showFoldGutter !== false ? foldGutterExtensions : []),
      foldChangeNotifier,
      editorCompartments.lineNumbers.of(opts.lineNumbers ? cmLineNumbers() : []),
      editorCompartments.lineWrap.of(opts.wrapLines ? EditorView.lineWrapping : []),
      // 4T-000019: Typewriter-Scroll als Compartment, zur Laufzeit togglebar.
      // 4T-000294: nur bei aktiver Fokus-Modus-Erweiterung (die persistierte
      // Preference bleibt erhalten und greift beim Wiedereinschalten).
      editorCompartments.typewriter.of(
        state.typewriterScroll && isExtensionActive('focus-mode') ? typewriterScrollExtension : [],
      ),
      // 4T-000085: Live-Preview-Extensions, initial leer. syncEditorForPane
      // rekonfiguriert das Compartment pro Tab-Wechsel basierend auf
      // tab.viewMode === 'live'.
      editorCompartments.livePreview.of([]),
      // 4T-000088: basePath-Compartment, initial leer. syncEditorForPane
      // rekonfiguriert pro Tab-Wechsel.
      editorCompartments.basePath.of(liveBasePathFacet.of(opts.basePath || '')),
      // 4T-000581 (Epic 3E-000107): spellcheck-Attribut aus dem aktuellen
      // Schalter-Zustand; refreshSpellcheckInEditors rekonfiguriert es.
      editorCompartments.spellcheck.of(spellcheckContentAttributes()),
      // 4T-000603 (Epic 3E-000113): eingebauten lang-markdown-Paste-Handler
      // abschalten, damit der eigene pasteLinkHandler mit unseren Regeln
      // (Spitze-Klammern, Schalter, Code-Schutz) allein greift.
      markdown({ extensions: [LezerTable, TabelleImZitat], pasteURLAsLink: false }),
      syntaxHighlighting(mdHighlightStyle, { fallback: true }),
      haengenderEinzugPlugin,
      rueckgaengigListe, // 4T-003452: je Reiter eine eigene
      // 4T-000640 (Epic 3E-000069): Schreibschutz-Wache. Sie steht bewusst vor
      // allen anderen Belegungen und traegt Prec.highest, damit sie auch die
      // mit Prec.high eingehaengte Markdown-Belegung ueberholt.
      readOnlyGuardKeymap,
      // 4T-000600 (Epic 3E-000112): Listen-Ausstieg auf der obersten Ebene, vor
      // der eingekauften Markdown-Belegung.
      listExitKeymap,
      // 4T-001716, 4T-001862, 4T-001977 (Epic 3E-000301): leer gebliebene
      // Folgezeile und eigene Eingabetaste in Listen; Prec.highest, hinter
      // Wache und Listen-Ausstieg (E11 des Epics).
      listEnterKeymap,
      // 4T-000655 (Epic 3E-000112): Nummerierungs-Invariante. Haengt die Nummern-
      // Korrektur beruehrter Listen-Bloecke an dieselbe Transaktion, damit
      // Bearbeitung und Korrektur ein Rueckgaengig-Schritt bleiben.
      EditorState.transactionFilter.of(listRenumberFilter),
      // 4T-000074: Tab/Shift-Tab/Enter in Pipe-Tabellen — VOR dem Listen-Indent
      // registriert, damit Tabellen-Kontext zuerst greift. Bei Nicht-Tabellen-
      // Zeilen liefert der Handler false und faellt an listIndentKeymap weiter.
      tableEditKeymap,
      // 4T-000016: Tab/Shift-Tab fuer Listen-Indent vor dem defaultKeymap.
      listIndentKeymap,
      // 4T-000656: Tabulator ausserhalb von Listen und Tabellen (einstellbar).
      // Ohne erhoehte Praezedenz, damit die beiden Handler darueber Vorrang
      // behalten.
      tabIndentKeymap,
      // 4T-000207: Fold-Bindings aus der Registry (vorher statisches
      // foldKeymap). Vor defaultKeymap registriert, damit ein User-Binding
      // auf eine dort belegte Kombination (z.B. Strg+[) Vorrang hat.
      editorCompartments.commandKeymap.of(buildEditorCommandKeymap()),
      // 4T-001575 (Epic 3E-000282): Pfeil rechts am Zeilenende setzt den Cursor
      // an die Schreibposition der Folgezeile. VOR dem defaultKeymap
      // registriert, damit die Belegung vor cursorCharRight greift; NACH der
      // Registry-Keymap, damit ein Nutzer-Binding Vorrang behaelt. Die
      // Belegung haengt am Editor als Ganzes und gilt damit in Quellcode-,
      // geteilter und Live-Ansicht (E2 des Epics).
      cursorSprungKeymap,
      keymap.of([...editorGrundBelegung, ...historyKeymap]),
      // 4T-000020: Markdown-Linter-Light. lintField haelt die Decorations,
      // lintUpdateListener triggert mit Debounce einen neuen Lauf,
      // lintHoverTooltip zeigt Regel-Beschreibungen beim Hover.
      lintField,
      lintUpdateListener,
      lintHoverTooltip,
      // 4T-000577 (Epic 3E-000106): Hervorhebung der Cursor-Zeile (Editor und
      // Zeilennummern-Spalte). Bewusst dauerhaft eingebunden statt in einem
      // Compartment: der Schalter appearance.highlightActiveLine gilt
      // app-weit, nicht pro Tab, und muesste sonst bei jeder Aenderung ueber
      // alle offenen Panes rekonfiguriert werden. Sichtbar wird die Zeile
      // erst ueber die Root-Klasse highlight-active-line (styles.css); ohne
      // sie bleibt der bisherige Transparent-Zustand. Der Notiz-Editor
      // (createNotesEditorState) bindet die Extensions bewusst nicht ein.
      highlightActiveLine(),
      highlightActiveLineGutter(),
      drawSelection(),
      searchHighlightField,
      // 4T-000049: YAML-Frontmatter im Source-Pane visuell abgesetzt darstellen.
      frontmatterField,
      // 4T-000061: Callout-Header-Marker `[!type][+-]?` visuell abheben.
      calloutMarkerField,
      // 4T-000062: Highlight-Inhalt zwischen `==…==` gelb hinterlegen.
      markMarkerField,
      // 4T-000063: Footnote-Referenzen und -Definitionen markieren.
      footnoteMarkerField,
      // 4T-000479: %%-Kommentar-Bereiche dezent einfaerben.
      commentMarkerField,
      // 4T-000596: Inline-Berechnungen {= … =} dezent einfaerben (beide Modi).
      inlineCalcMarkerField,
      workflowHervorhebung,
      // 4T-000057: Autocomplete fuer Wiki-Links und Tags.
      autocompleteExtension,
      // 4T-000486: Schreib-Trigger "\\" fuer den Datums-/Uhrzeit-Picker.
      datePickerTriggerExtension,
      // 4T-000487: klickbare Datums-/Uhrzeit-Werte (Quelltext- und Live-Modus).
      dateValuePlugin,
      // 4T-000546: klickbare Kalender-Werte @{Name: Wert} (beide Modi).
      calendarValuePlugin,
      // 4T-000943: Sichtbarkeit des Strg-Zugangs in der aktiven Zeile.
      modifierZustandExtension,
      // 4T-000603 (Epic 3E-000113): URL-in-Auswahl als Markdown-Link einfügen.
      pasteLinkHandler,
      // 4T-000790 (Epic 3E-000125): Doppelklick auf ein Bild oeffnet die Anlage.
      imageOpenHandler,
      // 4T-002024 (Epic 3E-000192): Lage der Diagramm-Kommandos samt
      // Hervorhebung des ausgewählten Diagramms und Meldung an das Menü.
      lageErweiterung,
      EditorView.updateListener.of((update) => {
        const pIdx = paneEditors.indexOf(update.view);
        if (pIdx < 0) return;
        const pane = state.panes[pIdx];
        if (!pane || pane.activeIndex < 0) return;
        const tab = pane.tabs[pane.activeIndex];
        if (!tab) return;
        if (update.docChanged) {
          // 4T-000526 (Epic 3E-000095): Tipp-Aktivitaet fuer die Tipp-Ruhe
          // des Erinnerungs-Dialogs.
          editorActivity.lastDocEditAt = Date.now();
          // R2-11 (4T-000180): geteilte Serialisierung (eine Voll-Text-Kopie
          // pro Doc-Version statt einer pro Konsument) plus Laengen-
          // Shortcut: ungleiche Laenge ist immer dirty, nur bei gleicher
          // Laenge faellt der O(n)-Stringvergleich an.
          tab.content = getDocText(update.state.doc);
          const wasDirty = tab.dirty;
          tab.dirty =
            update.state.doc.length !== tab.originalContent.length
              ? true
              : tab.content !== tab.originalContent;
          if (wasDirty !== tab.dirty) {
            renderTabbar(pIdx);
            updateWindowTitle();
          }
          if (tab.viewMode === 'split') schedulePreviewUpdate(pIdx);
          scheduleAutoSave();
          // 4T-000935 (Befund B-08): geschriebenen Stand an den Index-Overlay
          // melden, damit eingebettete Konstrukte der gerenderten Ansicht ihn
          // sehen, ohne dass gespeichert wurde.
          scheduleIndexOverlay(tab);
          // R5-01 (4T-000171): Doc-Aenderung macht die Source-Such-Offsets
          // ungueltig. Sofort invalidieren (Replace darf nie mit alten
          // from/to dispatchen) und die sichtbare Suche debounced neu
          // aufbauen.
          if (search.visible && search.scope === 'source' && search.matches.length > 0) {
            search.matches = [];
            search.currentIndex = -1;
            scheduleSearchRefresh();
          }
          // 4T-000014: Outline rendert bei jeder Doc-Aenderung neu (Debounce
          // 200 ms), damit die Hierarchie immer aktuell ist.
          if (state.outline.visibleByPane[pIdx]) scheduleOutlineRender(pIdx);
          // 4T-001047: Mindmap folgt mit demselben Debounce (zeichnet nur im Modus).
          scheduleMindmapRender(pIdx);
          // 4T-001653: Die Canvas folgt ebenso (zeichnet nur in ihrem Modus).
          scheduleCanvasRender(pIdx);
          // 4T-001847: Und die Tafel. Sie zieht zusaetzlich die Verfuegbarkeit
          // des Modus nach — aus einem Dokument wird waehrend des Schreibens
          // eine Tafel und umgekehrt.
          scheduleKanbanRender(pIdx);
          // 4T-002160: Und die Praesentation, mit demselben Nachzug der
          // Verfuegbarkeit — das Kennzeichen wird getippt oder geloescht.
          schedulePresentationRender(pIdx);
          // 4T-000072: Word Count neu berechnen (150 ms Debounce).
          if (pIdx === state.activePaneIndex) scheduleWordCountUpdate();
          // 4T-000073: Outgoing-Links neu berechnen (150 ms Debounce).
          if (state.outgoing && state.outgoing.visibleByPane[pIdx]) scheduleOutgoingRender(pIdx);
          // 4T-000364 (Epic 3E-000067): Anker-Liste und Verwaisten-Abgleich des
          // Block-Eigenschaften-Panels bei Doc-Aenderung nachziehen (Anker
          // koennen dazukommen oder verschwinden).
          if (state.blockProps && state.blockProps.visibleByPane[pIdx])
            scheduleBlockPropsRender(pIdx);
        }
        // 4T-002932: Der Syntax-Baum wird nach einem Neuladen oft erst in
        // einem späteren Schritt ohne Text-Änderung fertig. Das Feld der
        // Überschriften-Struktur entsteht bei jedem neuen Baum neu; die
        // Gliederung zeichnet deshalb bei jedem Fortschritt der Zerlegung neu,
        // gebündelt über ihre Verzögerung (Vergleich wie beim Faltungs-Rand in
        // folding.js).
        if (
          !update.docChanged &&
          state.outline.visibleByPane[pIdx] &&
          update.startState.field(foldStructureField, false) !==
            update.state.field(foldStructureField, false)
        ) {
          scheduleOutlineRender(pIdx);
        }
        // 4T-000014: Cursor-Bewegung triggert Aktiv-Sektion-Update mit
        // 100 ms Debounce. Selection-Change reicht — Doc-Change-Pfad oben
        // setzt ohnehin neu auf, weil die Heading-Struktur sich aendern kann.
        if (update.selectionSet && state.outline.visibleByPane[pIdx]) {
          scheduleOutlineActiveUpdate(pIdx);
        }
        // 4T-000364 (Epic 3E-000067): Cursor-Bewegung laesst das Block-
        // Eigenschaften-Panel dem Anker unter dem Cursor folgen.
        if (update.selectionSet && state.blockProps && state.blockProps.visibleByPane[pIdx]) {
          scheduleBlockPropsCursorUpdate(pIdx);
        }
        // 4T-002575 (Bündel 3E-000494): Der Stift (Edit-Modus) schaltet den
        // Schreibschutz des Editors um, ohne den Text zu ändern. Das Panel
        // sperrt und entsperrt seine Bedienelemente danach ohne weiteren Anstoß.
        if (
          update.state.readOnly !== update.startState.readOnly &&
          state.blockProps &&
          state.blockProps.visibleByPane[pIdx]
        ) {
          scheduleBlockPropsRender(pIdx);
        }
        // 4T-000072: Selektionswechsel aktualisiert die Word-Count-Anzeige
        // direkt (Selektionstext ist klein, kein Debounce noetig).
        if (update.selectionSet && pIdx === state.activePaneIndex) {
          updateWordCountStatusbar();
        }
        // 4T-000607 (Epic 3E-000114): Cursor-/Dokument-Aenderungen ziehen die
        // Gedrueckt-Zustaende der Format-Toolbar nach (rAF-Debounce im
        // Modul; bei versteckter Leiste ein No-op).
        if (update.selectionSet || update.docChanged) {
          scheduleFormatToolbarStateRefresh(update.view);
        }
      }),
    ],
  });
}

export function ensureEditorForPane(paneIdx) {
  if (paneEditors[paneIdx]) return paneEditors[paneIdx];
  const els = getPaneEls(paneIdx);
  if (!els || !els.sourceEditor) return null;
  const view = new EditorView({
    state: createEditorState({ readOnly: true }),
    parent: els.sourceEditor,
  });
  paneEditors[paneIdx] = view;
  // 4T-000377 (Epic 3E-000071): Rechtsklick öffnet das Editor-Kontextmenü.
  // Handler auf view.dom (deckt Inhalt und Gutter beider Editier-Modi ab).
  view.dom.addEventListener('contextmenu', (e) => showEditorContextMenu(e, view));
  view.scrollDOM.addEventListener('scroll', () => saveScroll(paneIdx));
  // 4T-000070: Scroll-Sync-Listener auf beide Panes; aktiv nur, wenn der
  // aktive Tab tab.scrollSyncEnabled und viewMode 'split' hat.
  setupScrollSyncForPane(paneIdx);
  return view;
}

// 4T-003194: dieselbe Quelle, aus der auch das Inhaltsverzeichnis liest.
const faltUeberschriften = (zustand) => zustand.field(foldStructureField).headings;

// Setzt Doc, readOnly, Zeilennummern und Umbruch der EditorView einer Pane
// passend zum aktiven Tab. Bei reinen Modus-Wechseln (z.B. Zeilennummern an)
// wird nur das jeweilige Compartment rekonfiguriert, kein Doc-Reset.
export function syncEditorForPane(paneIdx) {
  const view = ensureEditorForPane(paneIdx);
  if (!view) return;
  const pane = state.panes[paneIdx];
  const els = getPaneEls(paneIdx);
  merkeFaltungen(paneIdx, state.panes.length, faltUeberschriften);
  if (!pane || pane.activeIndex < 0) {
    zeigeReiter(view, null, {
      changes: { from: 0, to: view.state.doc.length },
      effects: [
        editorCompartments.readOnly.reconfigure(schreibschutzFuer(null)),
        editorCompartments.lineNumbers.reconfigure([]),
        editorCompartments.lineWrap.reconfigure([]),
        editorCompartments.foldGutter.reconfigure([]),
      ],
    });
    if (els && els.sourceEditor) els.sourceEditor.classList.add('read-only');
    // 4T-000341: ohne aktiven Tab keine Breadcrumb-Leiste.
    updateSubpageBreadcrumb(paneIdx);
    // 4T-000607 (Epic 3E-000114): ohne aktiven Tab keine Format-Toolbar.
    updateFormatToolbarForPane(paneIdx);
    // 4T-000585 (Epic 3E-000108): ohne aktiven Tab keine Titelzeile.
    updateTitleLineForPane(paneIdx);
    return;
  }
  const tab = pane.tabs[pane.activeIndex];
  if (!tab) return;
  // 4T-001325 (Epic 3E-000236): Inhalt und Pfad in EINER Transaktion — getrennt gefahren
  // bauten die Live-Bloecke mit dem Pfad des VORHERIGEN Reiters (Begruendung im Task).
  const neuerText = tab.content || '';
  zeigeReiter(view, tab, {
    ...(getDocText(view.state.doc) === neuerText
      ? {}
      : { changes: { from: 0, to: view.state.doc.length, insert: neuerText } }),
    effects: [
      editorCompartments.readOnly.reconfigure(schreibschutzFuer(tab)),
      editorCompartments.lineNumbers.reconfigure(tab.showLineNumbers ? cmLineNumbers() : []),
      editorCompartments.lineWrap.reconfigure(tab.wrapLines ? EditorView.lineWrapping : []),
      editorCompartments.foldGutter.reconfigure(tab.showFoldGutter ? foldGutterExtensions : []),
      // 4T-000088: basePath an den neuen Tab anpassen. Block-Widgets im
      // Live-Modus (Tabellen, Code, Embeds) loesen relative Bild-/Embed-
      // Pfade gegen diesen Wert auf.
      editorCompartments.basePath.reconfigure(liveBasePathFacet.of(tab.path || '')),
      // 4T-000085: Live-Preview pro Tab. Compartment traegt das
      // livePreviewExtensions-Bundle nur, wenn tab.viewMode === 'live'.
      // 4T-000365 (Epic 3E-000067): der Block-Metadaten-Indikator (blockMetaField)
      // wird im Live-Modus mitgeladen.
      editorCompartments.livePreview.reconfigure(
        tab.viewMode === 'live' ? [...livePreviewExtensions, blockMetaField] : [],
      ),
    ],
  });
  stelleFaltungenHer(paneIdx, view, tab, faltUeberschriften);
  // 4T-002641 (Epic 3E-000397): Ein zurückgekehrter Reiter bekommt seine Schreibmarke.
  wendeSchreibmarkeAn(paneIdx, view, tab);
  if (els && els.sourceEditor) {
    els.sourceEditor.classList.toggle('read-only', !tab.editMode);
  }
  // 4T-000607 (Epic 3E-000114): Format-Toolbar-Sichtbarkeit folgt dem
  // Edit-Zustand und Ansichts-Modus des aktiven Tabs.
  updateFormatToolbarForPane(paneIdx);
  // 4T-000585 (Epic 3E-000108): Titelzeile folgt Tab und Ansichts-Modus.
  updateTitleLineForPane(paneIdx);
  // R2-14 (4T-000180): Nachhol-Lint fuer Editor-Modi. runLint bricht im
  // Reading-Modus frueh ab; wechselt der Tab (oder sein viewMode) in einen
  // Editor-Modus, stoesst dieser Schedule den Lauf nach. Debounce
  // kollabiert Doppel-Trigger mit dem docChanged-Pfad des Tab-Wechsels.
  if (tab.viewMode !== 'rendered') scheduleLint(view);
  // 4T-000365 (Epic 3E-000067): im Live-Modus die Block-Metadaten der Datei laden,
  // damit der Indikator unabhängig vom geöffneten Panel erscheint.
  if (tab.viewMode === 'live') refreshBlockMetaForPane(paneIdx, tab.path);
  // 4T-000014: Bei Tab-Wechsel die Outline der Pane an die neue Heading-
  // Struktur anpassen (sofern sichtbar). renderOutline ist guenstig genug,
  // um direkt zu laufen ohne weiteres Debounce.
  if (state.outline && state.outline.visibleByPane[paneIdx]) {
    renderOutline(paneIdx);
    computeOutlineActiveLine(paneIdx);
    applyOutlineActiveHighlight(paneIdx);
  }
  // 4T-000015: Bei Tab-Wechsel die Backlinks neu anfordern, falls Sektion
  // sichtbar. Refcount-Management laeuft ueber activate-/deactivate-Pfad.
  if (state.backlinks && state.backlinks.visibleByPane[paneIdx]) {
    activateBacklinksFor(paneIdx, tab && tab.path ? tab.path : null);
  }
  // 4T-000051: Bei Tab-Wechsel Properties-Sektion neu rendern, falls sichtbar.
  if (state.properties && state.properties.visibleByPane[paneIdx]) {
    renderProperties(paneIdx);
  }
  // 4T-000056: Tag-Sektion ebenfalls aktualisieren. Filter (filterByPane) und
  // Suchquery (queryByPane) bleiben pro Pane erhalten — der Tag-Index der
  // Wurzel ist gleich, nur die aktive Datei wechselt.
  if (state.tags && state.tags.visibleByPane[paneIdx]) {
    renderTags(paneIdx);
  }
  // 4T-000341 (Epic 3E-000061): Breadcrumb und Unterseiten-Sektion folgen dem
  // Tab- bzw. Ansichts-Modus-Wechsel.
  updateSubpageBreadcrumb(paneIdx);
  if (state.subpages && state.subpages.visibleByPane[paneIdx]) {
    scheduleSubpagesRender(paneIdx);
  }
}

// 4T-000013: Read-/Write-API fuer Heading-Folding zur Verwendung durch das
// Outline-Panel (4T-000014). Liest den Folding-Status einer Heading-Zeile bzw.
// klappt sie programmatisch ein/aus. Region wird ueber den markdown-foldService
// (foldable) bestimmt; tatsaechlicher Folding-Zustand kommt aus foldedRanges.

// Ermittelt die foldbare Region (from..to) fuer die Zeile mit 1-basiertem Index.
// Gibt null zurueck, wenn die Zeile kein faltbares Heading ist.
export function getHeadingRegion(view, line) {
  if (!view) return null;
  const doc = view.state.doc;
  if (line < 1 || line > doc.lines) return null;
  const lineObj = doc.line(line);
  return foldable(view.state, lineObj.from, lineObj.to);
}

export function isHeadingRegionFolded(view, line) {
  const region = getHeadingRegion(view, line);
  if (!region) return false;
  let folded = false;
  foldedRanges(view.state).between(region.from, region.to, (from, to) => {
    if (from === region.from && to === region.to) {
      folded = true;
      return false;
    }
  });
  return folded;
}

export function foldHeadingRegion(view, line) {
  const region = getHeadingRegion(view, line);
  if (!region) return false;
  if (isHeadingRegionFolded(view, line)) return false;
  view.dispatch({ effects: foldEffect.of(region) });
  return true;
}

export function unfoldHeadingRegion(view, line) {
  const region = getHeadingRegion(view, line);
  if (!region) return false;
  if (!isHeadingRegionFolded(view, line)) return false;
  view.dispatch({ effects: unfoldEffect.of(region) });
  return true;
}

// Setzt den Fenstertitel auf "[•] <Dateiname> — EM4me" passend zum
// aktiven Tab. 4T-000318 (Epic 3E-000057): der Klammer-Suffix ist gestuft —
// App-Teil bei mehreren nummerierten Applikationen bzw. Bereichsname der
// eigenen App, Fenster-Teil bei mehreren Fenstern der App, kombiniert z.B.
// "(App 2, Fenster 3)". Sendet ausserdem den aktiven Tab-Namen und die
// Tab-Anzahl an den Main, damit andere Fenster die Info im Tab-Kontextmenue
// als Tooltip nutzen koennen.
export function updateWindowTitle() {
  const tab = activeTab();
  const name = tab ? tabDisplayName(tab) : '';
  // 4T-001335: produktiv null und der Titel damit unveraendert (window-title.js).
  const appName = buildAppName(state.auspraegung);
  const base = tab ? `${tab.dirty ? '• ' : ''}${name} — ${appName}` : appName;
  const info = {
    // 4T-000538 (Epic 3E-000098): bei deaktivierter Erweiterung entfaellt der
    // Arbeitsbereichs-Teil (die App erscheint als normale Applikation).
    workspaceName: isExtensionActive('workspaces') ? state.workspaceName : null,
    // 4T-000871 (Buch = Bereich): Titel-Stufe "Buch {name}"; bei
    // abgeschalteter Erweiterung faellt der Titel auf den Bereichs-Teil
    // zurueck (die Bereichs-Bindung der Buch-App bleibt bestehen).
    bookName: isExtensionActive('books') ? state.bookName : null,
    // 4T-000873: Regal-Stufe, dieselbe Erweiterung wie die Bücher.
    shelfName: isExtensionActive('books') ? state.shelfName : null,
    areaName: state.areaName,
    appNumber: state.appNumber,
    numberedAppCount: state.numberedAppCount,
    displayNumber: state.displayNumber,
    totalWindowCount: state.totalWindowCount,
  };
  // 4T-001044 (Weg A): Suffix erst ab geladenem Woerterbuch, sonst stuende der rohe
  // Schluessel im Titel. Ohne Ruecksprung, damit die Fenster-Meta unten laeuft.
  const suffix = hatUebersetzungen() ? buildTitleSuffix(info, t) : '';
  document.title = base + suffix;

  // Aktive Tab-Anzahl ueber alle Panes hinweg.
  let tabCount = 0;
  for (const pane of state.panes) tabCount += pane.tabs.length;
  if (api && typeof api.notifyWindowMeta === 'function') {
    api.notifyWindowMeta({ activeTabName: name, tabCount });
  }
}
