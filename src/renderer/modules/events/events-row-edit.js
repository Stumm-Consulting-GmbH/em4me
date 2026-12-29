// Anlage ueber die Formularzeile, Inline-Zeilen-Bearbeitung samt Sperre der
// uebrigen Zeilen, Duplizieren und Loeschen mit Bestaetigung sowie der
// Datums-Picker der Eingabefelder.
//
// Auszug aus events-editor.js, 4T-001003 (Epic 3E-000196). activeRowEdit ist der
// eine app-weite Zustand der offenen Bearbeitung und lebt ausschliesslich
// hier; die Fremd-Leser kommen ueber getActiveRowEdit().
'use strict';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
import { showStatusbarHint } from '../views/views.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { eventsLegacyStand } from './events-legacy-schalter.js';
import { showDateTimePicker } from '../calendar/date-picker.js';
import {
  parseIsoDate,
  EVENT_CATEGORIES,
  cleanupEventLinks,
} from '../../../shared/events/events-core.js';
// 4T-003353: Arbeitsstand der Schreibwege und Zuordnung der Tabellen-Zeile.
import {
  entferneEintrag,
  gezeigterEintrag,
  gleicherEintrag,
  haengeAn,
  kopieAlsNeu,
  rohIndex,
  schreibModell,
} from './events-schreib-modell.js';
import { localTodayIso } from '../../../shared/markdown/perspective-events.js';
// 4T-001003: Laufzeit-Zyklus mit dem Kern. Kontext-Aufloesung, Fence-Zuordnung
// und Rueckschreiben werden ausschliesslich im Funktionskoerper aufgerufen.
import {
  AUTO_RECURRING,
  abortWithHint,
  locateFence,
  normalizeBody,
  writeBody,
} from './events-editor.js';
// 4T-001003: Laufzeit-Zyklus mit der Aggregation. Der Aggregations-Fall der
// Uebernahme reicht dorthin weiter, gelesen wird erst im Funktionskoerper.
import { commitAggRowEdit, getAggState } from './events-aggregation.js';

// --- Formular- und Eingabe-Helfer ---------------------------------------------------

// Datums-Eingabe prüfen: leer ist erlaubt (Aufrufer entscheidet über den
// Default), sonst muss ein echtes Kalender-Datum vorliegen.
function readDateInput(value, hintKey) {
  const raw = String(value || '').trim();
  if (raw === '') return { ok: true, value: '' };
  if (!parseIsoDate(raw)) {
    showStatusbarHint(hintKey, { error: true, duration: 2500 });
    return { ok: false };
  }
  return { ok: true, value: raw };
}

// Ende vor dem Zeitpunkt (4T-003289): abgewiesen mit Grund und Fokus auf das
// Ende; derselbe Tag ist erlaubt. ISO-Tage vergleichen als Text. Der Schalter
// softEndCheck («Bisheriges Verhalten») lässt es zu, dann bleibt der weiche
// Hinweis an der gespeicherten Zeile.
function endIsAllowed(dateIso, endIso, endInput) {
  if (dateIso === '' || endIso === '' || endIso >= dateIso) return true;
  if (eventsLegacyStand().softEndCheck) return true;
  showStatusbarHint('events.hint.endNotAfterDate', { error: true, duration: 2500 });
  endInput.focus();
  return false;
}

// Wiederkehr und Ende schließen sich aus: Ein Ende hakt «jährlich» ab und
// sperrt es, ein geleertes Ende gibt es nur wieder frei (4T-003289, Referenz-
// Analyse 7.8). Gilt im Formular und in der Bearbeitungs-Zeile.
export function applyEndLock(scope) {
  const end = scope.querySelector('.pev-form-end, .pev-edit-end');
  const recurring = scope.querySelector('input[type="checkbox"]');
  if (!end || !recurring) return;
  const hasEnd = String(end.value).trim() !== '';
  recurring.disabled = hasEnd;
  if (hasEnd) recurring.checked = false;
}

// Nur im Anlege-Formular: Die drei Jahres-Kategorien haken «jährlich» an, ein
// Wechsel auf eine andere Kategorie hakt nicht ab.
export function applyCategoryComfort(form) {
  const recurring = form.querySelector('.pev-form-recurring-box');
  if (!recurring.disabled && AUTO_RECURRING.has(form.querySelector('.pev-form-category').value)) {
    recurring.checked = true;
  }
}

// «Zurücksetzen» des Anlege-Formulars: leert die Eingaben; «jährlich» bleibt
// samt Sperre, wie es ist (Referenz-Analyse 7.8, Regel 9).
export function resetForm(form) {
  for (const name of ['date', 'end', 'category', 'text', 'notes']) {
    form.querySelector(`.pev-form-input.pev-form-${name}`).value = '';
  }
  form.querySelector('input.pev-form-date').focus();
}

// --- Anlage über die Formularzeile ---------------------------------------------------

export function addFromForm(ctx, form) {
  const text = String(form.querySelector('.pev-form-text').value || '').trim();
  if (text === '') {
    showStatusbarHint('events.hint.textRequired', { error: true, duration: 2500 });
    form.querySelector('.pev-form-text').focus();
    return;
  }
  // 4T-003289: über input, weil der umschließende Span dieselbe Klasse trägt;
  // sonst ging der eingegebene Zeitpunkt verloren und es stand heute da.
  const date = readDateInput(
    form.querySelector('input.pev-form-date').value,
    'events.hint.badDateInput',
  );
  const endInput = form.querySelector('.pev-form-end');
  const end = readDateInput(endInput.value, 'events.hint.badEndInput');
  if (!date.ok || !end.ok) return;
  // Zeitpunkt-Default heute (Referenz-Verhalten bei leerem Feld).
  const dateIso = date.value || localTodayIso();
  if (!endIsAllowed(dateIso, end.value, endInput)) return;
  const fence = locateFence(ctx);
  if (!fence) {
    abortWithHint();
    return;
  }
  const model = schreibModell(fence.body);
  haengeAn(model, {
    date: dateIso,
    end: end.value,
    text,
    category: form.querySelector('.pev-form-category').value,
    notes: String(form.querySelector('.pev-form-notes').value || '').trim(),
    recurring: form.querySelector('.pev-form-recurring-box').checked,
    id: null,
    predecessors: [],
    successors: [],
    line: 0,
  });
  writeBody(ctx, fence, model);
}

// --- Zeilen-Bearbeitung ---------------------------------------------------------------

// Genau eine offene Zeilen-Bearbeitung app-weit; die übrigen Zeilen sperrt
// die Container-Klasse pev-editing-locked (CSS) plus Laufzeit-Guard.
let activeRowEdit = null;

// 4T-001003: Zugriff der Fremd-Leser (Wurzel-Handler des Kerns,
// ensureTableDisplay des Ansichts-Zustands). Geschrieben wird activeRowEdit
// ausschliesslich in diesem Modul.
//
// Eine Bearbeitung, deren Zeile ein Neuaufbau aus dem Dokument genommen hat,
// ist beendet: Sie wird hier abgeräumt, an der einen Stelle, über die jeder
// Fremd-Leser kommt. Sonst sperrte ein Leser, der nur auf «offen» prüft, die
// Bedienung aller Ereignis-Blöcke, bis irgendein anderer Weg aufräumt.
export function getActiveRowEdit() {
  if (activeRowEdit && !activeRowEdit.tr.isConnected) cancelRowEdit();
  return activeRowEdit;
}

function mkInput(className, value, placeholderKey) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = `pev-edit-input ${className}`;
  input.value = value || '';
  input.autocomplete = 'off';
  input.spellcheck = false;
  if (placeholderKey) input.placeholder = t(placeholderKey);
  return input;
}

function mkPickButton(forClass) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pev-form-pick';
  btn.dataset.evPickEdit = forClass;
  btn.title = t('events.form.pickDate');
  btn.tabIndex = -1;
  btn.textContent = '📅';
  btn.hidden = !isExtensionActive('date-picker');
  return btn;
}

// 4T-003290: die vier Verknüpfungs-Knöpfe der Bearbeitungszeile unter dem
// Zeitpunkt (Vorbild): «festlegen» mit Pfeil und Plus, «pflegen» mit Pfeil und
// Anzahl, je für Vorgänger und Nachfolger. Den Klick verteilt der Wurzel-
// Handler an events-links.js. Mit Schalter 9 entfallen sie; dann pflegt das
// bisherige Auswahlfenster.
const LINK_BUTTONS = [
  { kind: 'predecessor', op: 'add', arrow: '←', key: 'events.link.addPredecessor' },
  { kind: 'predecessor', op: 'manage', arrow: '←', key: 'events.link.managePredecessors' },
  { kind: 'successor', op: 'add', arrow: '→', key: 'events.link.addSuccessor' },
  { kind: 'successor', op: 'manage', arrow: '→', key: 'events.link.manageSuccessors' },
];

function labelLinkButton(btn, spec, counts) {
  const n = spec.kind === 'predecessor' ? counts.predecessors : counts.successors;
  const title = t(spec.key).replace('{n}', String(n));
  btn.textContent = `${spec.arrow} ${spec.op === 'add' ? '+' : n}`;
  btn.title = title;
  btn.setAttribute('aria-label', title);
}

function linkCounts(entry) {
  return {
    predecessors: (entry.predecessors || []).length,
    successors: (entry.successors || []).length,
  };
}

function mkLinkButtons(entry) {
  const box = document.createElement('div');
  box.className = 'pev-edit-links';
  for (const spec of LINK_BUTTONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pev-link-edit';
    btn.dataset.evLinkKind = spec.kind;
    btn.dataset.evLinkOp = spec.op;
    labelLinkButton(btn, spec, linkCounts(entry));
    box.appendChild(btn);
  }
  return box;
}

// Anzahlen an den Knöpfen der offenen Bearbeitungszeile nachziehen. In der
// Aggregation bleibt die Zeile über das Verknüpfen hinweg stehen, also zeichnet
// sie niemand neu.
export function setRowEditLinkCounts(entry) {
  if (!activeRowEdit || !activeRowEdit.tr.isConnected) return;
  const buttons = activeRowEdit.tr.querySelectorAll('.pev-link-edit');
  buttons.forEach((btn) => {
    const spec = LINK_BUTTONS.find(
      (b) => b.kind === btn.dataset.evLinkKind && b.op === btn.dataset.evLinkOp,
    );
    if (spec) labelLinkButton(btn, spec, linkCounts(entry));
  });
}

const EDIT_FIELDS = ['.pev-edit-date', '.pev-edit-end', '.pev-edit-category', '.pev-edit-text'];

// 4T-003290: Die offene Bearbeitung über einen Neuaufbau des Blocks hinweg
// halten. Ein Schreiben in das Dokument (Verknüpfung anlegen oder lösen)
// zeichnet den eingebetteten Block neu; holdRowEdit nimmt vorher die
// ungespeicherten Eingaben auf und beendet die Bearbeitung ohne Schreiben,
// resumeRowEdit öffnet sie am neuen Block wieder und setzt die Eingaben
// zurück. Das Vorbild verliert sie an dieser Stelle (Befund, nicht übernommen).
export function holdRowEdit() {
  if (!activeRowEdit || !activeRowEdit.tr.isConnected) return null;
  const { tr, rowIdx } = activeRowEdit;
  const held = {
    rowIdx,
    values: EDIT_FIELDS.map((sel) => tr.querySelector(sel).value),
    notes: tr.querySelector('.pev-edit-notes').value,
    recurring: tr.querySelector('.pev-edit-recurring input').checked,
  };
  cancelRowEdit();
  return held;
}

export function resumeRowEdit(ctx, held) {
  const tr = ctx.container.querySelector(`tr[data-ev-row="${held.rowIdx}"]`);
  if (!tr) return false;
  if (activeRowEdit) cancelRowEdit();
  startRowEdit(ctx, tr);
  if (!activeRowEdit || activeRowEdit.tr !== tr) return false;
  EDIT_FIELDS.forEach((sel, i) => {
    tr.querySelector(sel).value = held.values[i];
  });
  tr.querySelector('.pev-edit-notes').value = held.notes;
  tr.querySelector('.pev-edit-recurring input').checked = held.recurring;
  applyEndLock(tr);
  return true;
}

export function startRowEdit(ctx, tr) {
  if (activeRowEdit) {
    // Erst die offene Bearbeitung abschließen (definierte Reihenfolge).
    if (!commitRowEdit()) return;
  }
  const rowIdx = parseInt(tr.dataset.evRow, 10);
  if (!Number.isFinite(rowIdx)) return;
  let entry;
  if (ctx.aggregation) {
    // 4T-000515: Eintrag aus dem Aggregations-Zustand (kein Fence-Zugriff).
    const ag = getAggState(ctx.container);
    entry = ag && ag.status === 'ready' ? ag.entries[rowIdx] : null;
    if (!entry) return;
  } else {
    const fence = locateFence(ctx);
    if (!fence) {
      abortWithHint();
      return;
    }
    // 4T-003353: der Eintrag der Tabellen-Zeile, über seine Dokument-Zeile.
    const model = schreibModell(fence.body);
    entry = model.entries[rohIndex(model, rowIdx)];
    if (!entry) {
      abortWithHint();
      return;
    }
  }

  const originalHtml = tr.innerHTML;
  const cells = tr.querySelectorAll('td');
  if (cells.length < 6) return;

  const dateInput = mkInput('pev-edit-date', entry.date, 'events.form.datePlaceholder');
  const endInput = mkInput('pev-edit-end', entry.end, 'events.form.datePlaceholder');
  const select = document.createElement('select');
  select.className = 'pev-edit-input pev-edit-category';
  const noneOpt = document.createElement('option');
  noneOpt.value = '';
  noneOpt.textContent = t('events.category.none');
  select.appendChild(noneOpt);
  for (const cat of EVENT_CATEGORIES) {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = t(`events.category.${cat}`);
    select.appendChild(opt);
  }
  select.value = EVENT_CATEGORIES.includes(entry.category) ? entry.category : '';
  const textInput = mkInput('pev-edit-text', entry.text, 'events.form.textPlaceholder');
  const notes = document.createElement('textarea');
  notes.className = 'pev-edit-input pev-edit-notes';
  notes.rows = 2;
  notes.value = entry.notes || '';
  notes.placeholder = t('events.form.notesPlaceholder');
  const recurringLabel = document.createElement('label');
  recurringLabel.className = 'pev-edit-recurring';
  const recurringBox = document.createElement('input');
  recurringBox.type = 'checkbox';
  recurringBox.checked = entry.recurring;
  recurringLabel.appendChild(recurringBox);
  recurringLabel.appendChild(document.createTextNode(` ${t('events.form.recurring')}`));

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'pev-save-btn';
  saveBtn.title = t('events.action.save');
  saveBtn.textContent = '✓';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'pev-cancel-btn';
  cancelBtn.title = t('events.action.cancel');
  cancelBtn.textContent = '✕';

  const fill = (td, ...nodes) => {
    td.textContent = '';
    for (const n of nodes) td.appendChild(n);
  };
  fill(cells[0], dateInput, mkPickButton('pev-edit-date'));
  if (!eventsLegacyStand().links) cells[0].appendChild(mkLinkButtons(entry));
  fill(cells[1], endInput, mkPickButton('pev-edit-end'));
  fill(cells[2], select);
  fill(cells[3], textInput, notes);
  fill(cells[4], recurringLabel);
  fill(cells[5], saveBtn, cancelBtn);
  tr.classList.add('pev-editing');
  ctx.container.classList.add('pev-editing-locked');
  applyEndLock(tr);

  activeRowEdit = { ctx, tr, rowIdx, originalHtml, entry, aggregation: !!ctx.aggregation };
  textInput.focus();
}

export function cancelRowEdit() {
  if (!activeRowEdit) return;
  const { ctx, tr, originalHtml } = activeRowEdit;
  activeRowEdit = null;
  ctx.container.classList.remove('pev-editing-locked');
  if (tr.isConnected) {
    tr.classList.remove('pev-editing');
    tr.innerHTML = originalHtml;
  }
}

// Übernimmt die offene Zeilen-Bearbeitung. true, wenn beendet (übernommen
// oder abgebrochen); false, wenn eine ungültige Eingabe die Zeile im
// Edit-Modus hält.
export function commitRowEdit() {
  if (!activeRowEdit) return true;
  const edit = activeRowEdit;
  if (!edit.tr.isConnected) {
    // Externes Re-Render hat die Zeile ersetzt: nichts zu schreiben.
    activeRowEdit = null;
    edit.ctx.container.classList.remove('pev-editing-locked');
    return true;
  }
  const text = String(edit.tr.querySelector('.pev-edit-text').value || '').trim();
  // Art 1 verlangt den Text (Referenz-Pflichtfeld); in der Aggregation ist
  // er optional — leer greift der Datei-Titel-Fallback (Workshop-Punkt 1).
  if (text === '' && !edit.aggregation) {
    showStatusbarHint('events.hint.textRequired', { error: true, duration: 2500 });
    return false;
  }
  const date = readDateInput(
    edit.tr.querySelector('.pev-edit-date').value,
    'events.hint.badDateInput',
  );
  const endInput = edit.tr.querySelector('.pev-edit-end');
  const end = readDateInput(endInput.value, 'events.hint.badEndInput');
  if (!date.ok || !end.ok) return false;
  // In der Aggregation bleibt ein leerer Zeitpunkt leer, dort gibt es dann
  // nichts zu vergleichen.
  const dateIso = date.value || (edit.aggregation ? '' : localTodayIso());
  if (!endIsAllowed(dateIso, end.value, endInput)) return false;
  const category = edit.tr.querySelector('.pev-edit-category').value;
  const notes = String(edit.tr.querySelector('.pev-edit-notes').value || '').replace(/\r\n/g, '\n');
  const recurring = edit.tr.querySelector('.pev-edit-recurring input').checked;

  activeRowEdit = null;
  edit.ctx.container.classList.remove('pev-editing-locked');

  // 4T-000515: Aggregations-Eintrag — Rückschreiben in die Quell-Datei.
  // Die Zeile kehrt sofort in die Anzeige zurück (der Index-Refresh
  // bringt anschließend die geschriebenen Werte).
  if (edit.aggregation) {
    if (edit.tr.isConnected) {
      edit.tr.classList.remove('pev-editing');
      edit.tr.innerHTML = edit.originalHtml;
    }
    void commitAggRowEdit(edit, {
      date: dateIso,
      end: end.value,
      text,
      category,
      notes,
      recurring,
    });
    return true;
  }
  const fence = locateFence(edit.ctx);
  // 4T-003353: Geschrieben wird nur, wenn an der Dokument-Zeile noch der
  // Eintrag steht, der geöffnet wurde; sonst wie bei verlorener Zuordnung.
  const model = fence ? schreibModell(fence.body) : null;
  const entry = model ? model.entries[rohIndex(model, edit.rowIdx)] : null;
  if (!fence || !gleicherEintrag(edit.entry, entry)) {
    if (edit.tr.isConnected) {
      edit.tr.classList.remove('pev-editing');
      edit.tr.innerHTML = edit.originalHtml;
    }
    abortWithHint();
    return true;
  }
  entry.date = dateIso;
  entry.end = end.value;
  entry.text = text;
  entry.category = category;
  entry.notes = notes.trim() === '' ? '' : notes;
  entry.recurring = recurring;
  writeBody(edit.ctx, fence, model);
  return true;
}

// --- Zeilen-Aktionen -------------------------------------------------------------------

export function duplicateRow(ctx, tr) {
  const rowIdx = parseInt(tr.dataset.evRow, 10);
  if (!Number.isFinite(rowIdx)) return;
  const fence = locateFence(ctx);
  if (!fence) {
    abortWithHint();
    return;
  }
  const model = schreibModell(fence.body);
  const entry = model.entries[rohIndex(model, rowIdx)];
  if (!entry) {
    abortWithHint();
    return;
  }
  // Duplikat ohne Kennung und ohne Verknüpfungen (Workshop-Punkt 6), am Ende
  // des Blocks (4T-003289, Vorbild).
  haengeAn(model, kopieAlsNeu(entry));
  writeBody(ctx, fence, model);
}

export async function deleteRow(ctx, tr) {
  const rowIdx = parseInt(tr.dataset.evRow, 10);
  if (!Number.isFinite(rowIdx)) return;
  const fence = locateFence(ctx);
  if (!fence) {
    abortWithHint();
    return;
  }
  const model = schreibModell(fence.body);
  const idx = rohIndex(model, rowIdx);
  const entry = model.entries[idx];
  if (!entry) {
    abortWithHint();
    return;
  }
  // Die Rückfrage ist kein Eingabefeld: Sie nennt den Text der Anzeige, ohne
  // private Kommentare (Sicherheits-Review Runde 3).
  const gezeigt = gezeigterEintrag(entry) || {};
  const confirmed = await api.eventsConfirmDelete(gezeigt.text || gezeigt.date || '');
  if (!confirmed) return;
  // Zuordnung nach dem Dialog erneut prüfen (das Dokument kann sich
  // während des offenen Dialogs geändert haben) — nie blind schreiben.
  const fresh = locateFence(ctx);
  if (!fresh || normalizeBody(fresh.body) !== normalizeBody(fence.body)) {
    abortWithHint();
    return;
  }
  entferneEintrag(model, idx);
  // 4T-000516: Löschen bereinigt die Bezüge auf beiden Seiten.
  cleanupEventLinks(model.entries, entry.id);
  writeBody(ctx, fresh, model);
}

// --- Datums-Picker ---------------------------------------------------------------------

export async function pickDateInto(input, btn) {
  if (!isExtensionActive('date-picker')) return;
  const rect = btn.getBoundingClientRect();
  const current = String(input.value || '').trim();
  const result = await showDateTimePicker({
    x: rect.left,
    y: rect.bottom + 4,
    date: parseIsoDate(current) ? current : localTodayIso(),
    dateEnabled: true,
    timeEnabled: false,
  });
  if (result && result.date) {
    input.value = result.date;
    // Sperre nachziehen (End-Feld beeinflusst die Wiederkehr).
    const scope = input.closest('.pev-add-form, tr.pev-editing');
    if (scope) applyEndLock(scope);
    input.focus();
  }
}
