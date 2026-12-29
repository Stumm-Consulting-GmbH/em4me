// 4T-000359 / 4T-000398 (Epic 3E-000066): Notizen-Panel — editierbares Sidebar-Panel
// fuer die Dokument-Notiz (eine Notiz pro Dokument, gespeichert in der .mdd-
// Sektion `notes`, Datenpfad aus 4T-000358 ueber api.readNote/writeNote/onNoteChanged).
//
// Das Editier-Feld ist eine schlanke CodeMirror-Instanz (4T-000398, createNotesEditorState
// in editor.js), damit im Notiz-Feld dasselbe Rechtsklick-Kontextmenue und
// dieselben Formatierungs-Kuerzel (Strg+B usw.) wie im Haupt-Editor wirken. Pro
// Spalte eine Instanz in notesEditors[paneIdx] (Muster paneEditors).
//
// Unterschiede zum Haupt-Editor: die Notiz gehoert NICHT zum Dokument-Inhalt,
// also kein tab.content und kein Tab-Dirty. Lesen und Schreiben laufen asynchron
// gegen die .mdd, deshalb ein Generations-Token gegen Lade-Races. Speicher-
// Verhalten (PO-Entscheidung): implizit, debounced beim Tippen plus Sofort-Flush
// bei Fokus-Verlust, Datei-Wechsel und Fenster-Schliessen; kein Speichern-Button.
//
// PO-Entscheidungen: umschaltbare gerenderte Vorschau (standardmaessig aktiv,
// Setting notes.previewByDefault) und ein einfacher Konflikt-Hinweis bei
// Mehrfenster-Bearbeitung. Die Konflikt-Erkennung nutzt eine Baseline (zuletzt
// geladener bzw. erfolgreich geschriebener Stand); das eigene note:changed-Echo
// wird am laufenden Schreib-Auftrag erkannt und loest daher keinen Konflikt aus.
//
// 4T-003135 (Epic 3E-000488): Ein gescheitertes Schreiben wird in der
// Statusleiste gemeldet. Der Text bleibt im Feld, die Spalte merkt sich den
// offenen Stand und schreibt beim nächsten Anlass erneut (Eingabe, Verlassen
// des Felds, Dokumentwechsel, Schließen des Fensters); einen Dialog gibt es
// nicht. Scheitert auch der Versuch beim Dokumentwechsel, nennt die Meldung
// den Verlust.
'use strict';

import { t } from '../../i18n.js';
import { EditorView } from '@codemirror/view';
import { api, getDocText } from '../app/api.js';
import { getPaneEls, state } from '../app/app-state.js';
import { meldeLetzteEingabenAn, verfolgeSchreiben } from '../app/letzte-eingaben.js';
// 4T-001130: Schritt-Satz des erzeugten Teilbaums.
import { applyTeilbaumSchritte } from '../render-mermaid.js';
import { applySidebarVisibility } from './panels.js';
import { reportMenuStateNow } from '../tabs/tabs.js';
import { isAllEmpty, persistSetting } from '../views/views.js';
import { ensurePanelTabActive, registerSidebarPanel } from '../sidebar-layout.js';
import { decideNoteSync } from './notes-sync.js';
import {
  applySpellcheckToView,
  createNotesEditorState,
  setzeNotizPlatzhalter,
} from '../editor/editor.js';
import { showEditorContextMenu } from '../editor/editor-context-menu.js';
import { pathCompareKey } from '../../../shared/platform.js';
import { meldeSchreibFehlschlag, schreibenGelungen } from '../schreib-meldung.js';

// 4T-003135: Schreib-Lage je Spalte. `laufend` sind die Aufträge, deren Antwort
// noch aussteht (Laufnummer, Pfad, Text); an ihnen erkennt der Abgleich das
// eigene Echo. `bestaetigt` ist die höchste Laufnummer, deren Erfolg die
// Baseline gesetzt hat; eine verspätete Antwort eines älteren Auftrags zieht
// sie nicht zurück. `offen` merkt den Reiter, dessen Text nach einem
// Fehlschlag ungespeichert im Feld steht.
const schreibLage = [0, 1].map(() => ({ laufend: [], seq: 0, bestaetigt: 0, offen: null }));

// 4T-003455: Jüngster eigener Auftrag für dieses Dokument, dessen Antwort noch
// aussteht. Solange es ihn gibt, liefert das Lesen den Stand davor. Ein
// Auftrag, den ein späterer mit Erfolg überholt hat, zählt nicht mehr, auch
// wenn seine Antwort ausbleibt. Scheitert der spätere, bleibt der ältere der
// jüngste Text, der noch auf die Platte kommen kann.
function laufenderAuftrag(paneIdx, path) {
  const key = pathCompareKey(path);
  return schreibLage[paneIdx].laufend.findLast(
    (a) => !a.ueberholt && pathCompareKey(a.path) === key,
  );
}

// Vorschau-Default (Setting notes.previewByDefault, Default an). Beim Panel-
// Oeffnen ist die Vorschau aktiv, sofern der Nutzer den Default nicht in den
// Einstellungen abschaltet; der Sitzungs-Toggle (previewByPane) startet daraus.
let notesPreviewDefault = true;

export function isNotesPreviewByDefault() {
  return notesPreviewDefault;
}

export function setNotesPreviewByDefault(value) {
  notesPreviewDefault = value !== false;
  for (let p = 0; p < 2; p++) {
    state.notes.previewByPane[p] = notesPreviewDefault;
    if (state.notes.visibleByPane[p]) applyNotesPreviewMode(p);
  }
}

// Eine CodeMirror-Instanz pro Spalte (Muster paneEditors).
const notesEditors = [];

// 4T-000581 (Epic 3E-000107): Schalter der Rechtschreibpruefung auch in den
// Notiz-Feldern nachziehen. Der Anstoss kommt als Dokument-Ereignis aus
// editor.js (Muster scg:taskstates-changed); ein direkter Aufruf von dort
// waere ein Modul-Zyklus, weil dieses Modul aus editor.js liest.
document.addEventListener('scg:spellcheck-changed', () => {
  for (const view of notesEditors) applySpellcheckToView(view);
});

// 4T-002129: Der Platzhalter steht als Extension im Zustand des Felds und nicht
// im DOM-Merkmal; applyTranslations erreicht ihn deshalb nicht. Beim
// Sprachwechsel wird nur er neu gesetzt — Inhalt, Auswahl, Fokus und der
// Rückgängig-Verlauf einer laufenden Eingabe bleiben unberührt.
document.addEventListener('i18n-language-changed', () => {
  for (const view of notesEditors) setzeNotizPlatzhalter(view, t('notes.placeholder'));
});

function activeTabForPane(paneIdx) {
  const pane = state.panes[paneIdx];
  return pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
}

function activePathForPane(paneIdx) {
  const tab = activeTabForPane(paneIdx);
  return tab && tab.path ? tab.path : null;
}

function hideNotesHints(els) {
  els.notesEmpty.hidden = true;
  els.notesSuspended.hidden = true;
  els.notesConflict.hidden = true;
}

// --- CodeMirror-Editor pro Spalte -------------------------------------------

function notesStateFor(paneIdx, content) {
  return createNotesEditorState({
    content,
    placeholderText: t('notes.placeholder'),
    onDocChanged: () => onNotesInput(paneIdx),
  });
}

// Doc-Aenderung durch den Nutzer: einen offenen Konflikt-Hinweis aufheben und
// den Debounce-Save planen.
function onNotesInput(paneIdx) {
  const els = getPaneEls(paneIdx);
  if (els && els.notesConflict) els.notesConflict.hidden = true;
  scheduleSaveNotes(paneIdx);
}

function ensureNotesEditor(paneIdx) {
  if (notesEditors[paneIdx]) return notesEditors[paneIdx];
  const els = getPaneEls(paneIdx);
  if (!els || !els.notesEditor) return null;
  const view = new EditorView({
    state: notesStateFor(paneIdx, ''),
    parent: els.notesEditor,
  });
  notesEditors[paneIdx] = view;
  // Editor-Kontextmenue (3E-000071) und Blur-Flush wie im Haupt-Editor.
  view.dom.addEventListener('contextmenu', (e) => showEditorContextMenu(e, view));
  view.contentDOM.addEventListener('blur', () => flushPendingNotesSave(paneIdx));
  return view;
}

// Doc frisch setzen (eigener State je Datei -> frische Undo-Historie). setState
// loest keinen docChanged-Listener aus, der Save wird also nicht faelschlich geplant.
function setNotesEditorContent(paneIdx, text) {
  const view = ensureNotesEditor(paneIdx);
  if (view) view.setState(notesStateFor(paneIdx, text));
}

function notesEditorText(paneIdx) {
  const view = notesEditors[paneIdx];
  return view ? getDocText(view.state.doc) : '';
}

// Fokussierte Notiz-View (fuer den globalen Zeitstempel-Handler); null, wenn
// keine Notiz-Instanz den Fokus hat.
export function activeNotesEditorView() {
  for (let p = 0; p < 2; p++) {
    const view = notesEditors[p];
    if (view && view.hasFocus) return view;
  }
  return null;
}

// --- Laden ------------------------------------------------------------------

export async function renderNotes(paneIdx) {
  const els = getPaneEls(paneIdx);
  if (!els || !els.notesSection) return;
  // 4T-003135: Steht nach einem Fehlschlag ungespeicherter Text im Feld, stößt
  // der Aufruf darunter den erneuten Versuch an. Gilt der Neuaufbau demselben
  // Dokument (Umbau der Seitenleiste, Sichtbarkeit), bleibt das Feld stehen;
  // das Neuladen von der Platte ersetzte den Text sonst durch den alten Stand.
  const lage = schreibLage[paneIdx];
  const offenerReiter = lage.offen;
  flushPendingNotesSave(paneIdx);
  const path = activePathForPane(paneIdx);
  if (
    offenerReiter &&
    offenerReiter === activeTabForPane(paneIdx) &&
    state.notes.currentFileByPane[paneIdx] === path
  ) {
    return;
  }
  // Dokumentwechsel: Die Merke galt dem verlassenen Dokument. Der Versuch
  // läuft; scheitert er, meldet er den Verlust und setzt keine neue Merke.
  lage.offen = null;
  const token = ++state.notes.loadTokens[paneIdx];
  // 4T-003455: Schreibt die Spalte die Notiz dieses Dokuments gerade, gilt der
  // Text des Auftrags und nicht der ältere Stand der Platte. Gewartet wird
  // nicht: Das Feld zeigte so lange die Notiz des verlassenen Dokuments, und
  // ein hängendes Schreiben hielte den Neuaufbau an.
  const imFeld = !!path && state.notes.currentFileByPane[paneIdx] === path;
  const auftrag = path ? laufenderAuftrag(paneIdx, path) : null;
  if (auftrag && imFeld) {
    // Das Feld trägt diesen Text schon; Schreibmarke und Rückgängig bleiben.
    applyNotesPreviewMode(paneIdx);
    return;
  }
  hideNotesHints(els);
  if (auftrag) {
    state.notes.currentFileByPane[paneIdx] = path;
    state.notes.baselineByPane[paneIdx] = auftrag.basis;
    setNotesEditorContent(paneIdx, auftrag.text);
    applyNotesPreviewMode(paneIdx);
    return;
  }
  if (!path) {
    // Unbenannte Datei: keine Notiz moeglich (die .mdd braucht einen Pfad).
    state.notes.currentFileByPane[paneIdx] = null;
    state.notes.baselineByPane[paneIdx] = '';
    setNotesEditorContent(paneIdx, '');
    showNotesHint(els, els.notesEmpty);
    return;
  }
  const feldVorher = notesEditorText(paneIdx);
  let result;
  try {
    result = await api.readNote(path);
  } catch {
    result = { ok: false };
  }
  if (token !== state.notes.loadTokens[paneIdx]) return;
  // 4T-003455: Während des Lesens in dieselbe Notiz weitergeschrieben; das
  // Gelesene ist älter als das Feld, auch wenn das Schreiben schon fertig ist.
  if (imFeld && notesEditorText(paneIdx) !== feldVorher) {
    applyNotesPreviewMode(paneIdx);
    return;
  }
  state.notes.currentFileByPane[paneIdx] = path;
  if (!result || !result.ok) {
    // Defekte .mdd: Notiz ausgesetzt (Hinweis wie bei der Historie).
    state.notes.baselineByPane[paneIdx] = '';
    setNotesEditorContent(paneIdx, '');
    showNotesHint(els, els.notesSuspended);
    return;
  }
  const text = result.note ? result.note.text : '';
  setNotesEditorContent(paneIdx, text);
  state.notes.baselineByPane[paneIdx] = text;
  applyNotesPreviewMode(paneIdx);
}

// Hinweis (unbenannt/defekt) zeigen und Editor wie Vorschau ausblenden.
function showNotesHint(els, hintEl) {
  hintEl.hidden = false;
  els.notesEditor.hidden = true;
  els.notesPreview.hidden = true;
}

// --- Vorschau ---------------------------------------------------------------

function renderNotesPreview(paneIdx, text) {
  const els = getPaneEls(paneIdx);
  if (!els || !els.notesPreview) return;
  const path = state.notes.currentFileByPane[paneIdx] || '';
  els.notesPreview.innerHTML = text ? api.renderMarkdown(text, path) : '';
  // 4T-001130 (Epic 3E-000272): Dritte Fundstelle derselben Mechanik, gefunden
  // vom Waechter dieses Vorgangs und am 2026-09-05 vom Product Owner in den
  // Zuschnitt genommen. Eine Notiz ist ein Markdown-Dokument; ohne diesen Aufruf
  // blieb ein Mermaid-Block darin Quelltext und eine Abfrage leer. Bezug ist der
  // Pfad der Notiz-Datei, und die Bearbeitbarkeit bleibt aussen vor: Die
  // Vorschau ist die Ansichts-Haelfte des Panel-Umschalters, bearbeitet wird
  // links im Editor.
  // 4T-002021: Die Notiz ist das Dokument ihrer Diagramme.
  if (text) applyTeilbaumSchritte(els.notesPreview, path, { dokumentText: text });
}

function applyNotesPreviewMode(paneIdx) {
  const els = getPaneEls(paneIdx);
  if (!els || !els.notesSection) return;
  // Bei aktivem Hinweis (unbenannt/defekt) gibt es weder Editor noch Vorschau.
  if (!els.notesEmpty.hidden || !els.notesSuspended.hidden) return;
  const preview = !!state.notes.previewByPane[paneIdx];
  if (preview) renderNotesPreview(paneIdx, notesEditorText(paneIdx));
  els.notesEditor.hidden = preview;
  els.notesPreview.hidden = !preview;
  // Nach dem Sichtbar-Machen misst CodeMirror sein Layout neu (Editor war hidden).
  if (!preview) {
    const view = notesEditors[paneIdx];
    if (view) view.requestMeasure();
  }
  if (els.notesPreviewToggle) {
    els.notesPreviewToggle.classList.toggle('active', preview);
    els.notesPreviewToggle.setAttribute('aria-pressed', preview ? 'true' : 'false');
  }
}

export function toggleNotesPreview(paneIdx) {
  if (!state.notes || paneIdx < 0 || paneIdx >= 2) return;
  state.notes.previewByPane[paneIdx] = !state.notes.previewByPane[paneIdx];
  applyNotesPreviewMode(paneIdx);
}

// --- Speichern (Debounce + Flush) -------------------------------------------

export function scheduleSaveNotes(paneIdx) {
  const timers = state.notes.saveTimers;
  if (timers[paneIdx]) clearTimeout(timers[paneIdx]);
  state.notes.saveTabs[paneIdx] = activeTabForPane(paneIdx);
  timers[paneIdx] = setTimeout(() => {
    timers[paneIdx] = null;
    saveNotesFromPane(paneIdx, state.notes.saveTabs[paneIdx]);
  }, 500);
}

export function flushPendingNotesSave(paneIdx) {
  const timers = state.notes.saveTimers;
  if (timers[paneIdx]) {
    clearTimeout(timers[paneIdx]);
    timers[paneIdx] = null;
    saveNotesFromPane(paneIdx, state.notes.saveTabs[paneIdx]);
    return;
  }
  // 4T-003135: Ohne laufende Wartezeit schreibt der Anlass trotzdem, wenn nach
  // einem Fehlschlag noch ungespeicherter Text im Feld steht.
  const offen = schreibLage[paneIdx].offen;
  if (offen) saveNotesFromPane(paneIdx, offen);
}

// Schreibt den Text des Felds in die Notiz des Ziel-Reiters. Der Text wird
// synchron gelesen, vor dem ersten Warten; ein Dokumentwechsel danach ändert
// ihn nicht mehr.
async function saveNotesFromPane(paneIdx, targetTab) {
  const view = notesEditors[paneIdx];
  if (!view) return;
  const path = targetTab && targetTab.path ? targetTab.path : null;
  if (!path) return;
  const text = getDocText(view.state.doc);
  // 4T-003135: Die Baseline folgt erst dem gelungenen Schreiben. Der Main
  // sendet den note:changed-Broadcast VOR der invoke-Antwort; damit das eigene
  // Echo nicht als Konflikt erscheint, steht der Auftrag bis zur Antwort in
  // `laufend`, und handleNoteChanged reicht dessen Text an die Entscheidung.
  const lage = schreibLage[paneIdx];
  // 4T-003455: `basis` ist der Stand der Platte, auf dem der Text aufsetzt.
  const basis = state.notes.baselineByPane[paneIdx];
  const auftrag = { nr: ++lage.seq, path, text, basis };
  lage.laufend.push(auftrag);
  let antwort;
  try {
    // 4T-003458: Das Schließen des Fensters wartet auf diesen Auftrag und fragt
    // nach, wenn er scheitert.
    antwort = await verfolgeSchreiben(() => api.writeNote(path, text), {
      schluessel: `notiz ${pathCompareKey(path)}`,
      titelKey: 'notes.title',
      pfad: path,
    });
  } catch {
    antwort = null;
  }
  lage.laufend = lage.laufend.filter((a) => a !== auftrag);
  // Zeigt die Spalte noch das Dokument, dem der Auftrag galt? 4T-003455: Nach
  // Schließen und erneutem Öffnen trägt ein anderer Reiter denselben Pfad.
  const aktiv = activeTabForPane(paneIdx);
  const zielAktiv =
    aktiv === targetTab || (!!aktiv?.path && pathCompareKey(aktiv.path) === pathCompareKey(path));
  const reiter = zielAktiv ? aktiv : targetTab;
  if (schreibenGelungen(antwort)) {
    for (const a of lage.laufend) {
      if (a.nr < auftrag.nr && pathCompareKey(a.path) === pathCompareKey(path)) a.ueberholt = true;
    }
    if (zielAktiv && auftrag.nr > lage.bestaetigt) {
      lage.bestaetigt = auftrag.nr;
      state.notes.baselineByPane[paneIdx] = text;
    }
    // Die Merke fällt nur, wenn das Feld seither nicht weitergeschrieben wurde;
    // sonst trägt es wieder Ungespeichertes, das der nächste Anlass schreibt.
    // Verglichen wird auch der Pfad: Bei ausgeblendetem Panel läuft kein
    // Neuaufbau, und die Merke nennt nach Schließen und erneutem Öffnen noch den
    // alten Reiter. Bliebe sie stehen, schriebe jeder Anlass wieder, und das
    // Schließen des Fensters fände kein Ende.
    const offen = lage.offen;
    const erledigt =
      offen === reiter || (!!offen?.path && pathCompareKey(offen.path) === pathCompareKey(path));
    if (erledigt && getDocText(view.state.doc) === text) lage.offen = null;
    return;
  }
  if (zielAktiv) {
    lage.offen = reiter;
    meldeSchreibFehlschlag('notes.saveFailed', antwort);
  } else {
    // Das Dokument wurde inzwischen gewechselt, das Feld trägt eine andere
    // Notiz: Der zuletzt eingegebene Text ist verloren.
    meldeSchreibFehlschlag('notes.saveFailedLost', antwort);
  }
}

// --- Mehrfenster-Sync und Konflikt-Hinweis ----------------------------------

export function handleNoteChanged(payload) {
  if (!payload || typeof payload.path !== 'string') return;
  // 4T-001276 (Epic 3E-000232, Befund B1): Pfad-Identität über die zentrale Auskunft.
  const incomingPath = pathCompareKey(payload.path);
  const incoming = payload.note && typeof payload.note.text === 'string' ? payload.note.text : '';
  for (let p = 0; p < state.panes.length; p++) {
    const current = state.notes.currentFileByPane[p];
    if (!current || pathCompareKey(current) !== incomingPath) continue;
    const els = getPaneEls(p);
    if (!els || !els.notesSection || !state.notes.visibleByPane[p]) continue;
    const view = notesEditors[p];
    if (!view) continue;
    // 4T-003135: Texte der laufenden eigenen Aufträge für dieses Dokument.
    const eigene = schreibLage[p].laufend
      .filter((a) => pathCompareKey(a.path) === incomingPath)
      .map((a) => a.text);
    const decision = decideNoteSync(
      incoming,
      state.notes.baselineByPane[p],
      getDocText(view.state.doc),
      eigene,
    );
    if (decision === 'ignore') continue;
    if (decision === 'adopt') {
      // Kein lokaler Bearbeitungsstand: die fremde Fassung still uebernehmen.
      setNotesEditorContent(p, incoming);
      state.notes.baselineByPane[p] = incoming;
      els.notesConflict.hidden = true;
      if (state.notes.previewByPane[p]) renderNotesPreview(p, incoming);
    } else {
      // 'conflict': lokale ungespeicherte Aenderung trifft eine fremde Aenderung.
      els.notesConflict.hidden = false;
    }
  }
}

// --- Sichtbarkeit, Toggle, Persistenz ---------------------------------------

export function applyNotesVisibility(paneIdx) {
  const els = getPaneEls(paneIdx);
  if (!els || !els.notesSection) return;
  const visible = !isAllEmpty() && !!state.notes.visibleByPane[paneIdx];
  els.notesSection.hidden = !visible;
  applySidebarVisibility(paneIdx);
  if (visible) {
    renderNotes(paneIdx);
  }
  updateNotesToggleButton();
}

export function updateNotesToggleButton() {
  const btn = document.getElementById('btn-notes');
  if (!btn) return;
  const visible = !!state.notes.visibleByPane[state.activePaneIndex];
  btn.classList.toggle('active', visible);
  btn.setAttribute('aria-pressed', visible ? 'true' : 'false');
}

export async function toggleNotesPanel(paneIdx) {
  if (paneIdx < 0 || paneIdx >= state.panes.length) return;
  const next = !state.notes.visibleByPane[paneIdx];
  state.notes.visibleByPane[paneIdx] = next;
  if (next) await ensurePanelTabActive('notes', paneIdx);
  applyNotesVisibility(paneIdx);
  await persistNotesSettings();
  if (paneIdx === state.activePaneIndex && typeof reportMenuStateNow === 'function') {
    reportMenuStateNow();
  }
}

export async function persistNotesSettings() {
  await persistSetting('notes.visibleColumn0', !!state.notes.visibleByPane[0]);
  await persistSetting('notes.visibleColumn1', !!state.notes.visibleByPane[1]);
}

export async function loadNotesSettings() {
  const v0 = await api.getSetting('notes.visibleColumn0');
  const v1 = await api.getSetting('notes.visibleColumn1');
  state.notes.visibleByPane[0] = !!v0;
  state.notes.visibleByPane[1] = !!v1;
  // Vorschau-Default laden (nur explizites false schaltet ab).
  const pv = await api.getSetting('notes.previewByDefault');
  notesPreviewDefault = pv !== false;
  state.notes.previewByPane[0] = notesPreviewDefault;
  state.notes.previewByPane[1] = notesPreviewDefault;
}

// --- Init: Editor-Instanzen und statisches Wiring ---------------------------

export function initNotesPanel() {
  for (let p = 0; p < 2; p++) {
    ensureNotesEditor(p);
    const els = getPaneEls(p);
    if (els && els.notesPreviewToggle) {
      els.notesPreviewToggle.addEventListener('click', () => toggleNotesPreview(p));
    }
  }
  // Fenster-Schliessen/Reload: pending Saves best-effort flushen. 4T-003458: Beim
  // Schliessen kommt das Entladen zu spät; vorher holt es die Anmeldung ein.
  const alleSichern = () => {
    for (let p = 0; p < 2; p++) flushPendingNotesSave(p);
  };
  meldeLetzteEingabenAn(alleSichern);
  window.addEventListener('beforeunload', alleSichern);
  // Mehrfenster-Sync: fremde Notiz-Aenderungen ziehen nach bzw. loesen den
  // Konflikt-Hinweis aus.
  if (typeof api.onNoteChanged === 'function') {
    api.onNoteChanged(handleNoteChanged);
  }
}

// --- Registrierung ----------------------------------------------------------

registerSidebarPanel({
  id: 'notes',
  titleKey: 'notes.title',
  buttonId: 'btn-notes',
  sectionClass: 'sidebar-notes',
  getVisible: (paneIdx) => !isAllEmpty() && !!(state.notes && state.notes.visibleByPane[paneIdx]),
  applyVisibility: applyNotesVisibility,
  toggle: toggleNotesPanel,
});
