// Anker-Verwaltung des Block-Eigenschaften-Panels: Dropdown, Sprung, Anlegen,
// Umbenennen und der Verwaisten-Abschnitt.
// 4T-000979 (Epic 3E-000196): Auszug aus block-props-panel.js.
// 4T-002072 (Epic 3E-000192): Das Anlegen fragt den Schreibort der Heimat
// (`ankerZielFuerZeile`); in einer Datentabelle entsteht die Kennung als
// Kopf-Angabe `table:` im Block. Das Umbenennen wirkt über
// `rewriteAnchorReferences`, das die Kopf-Angabe und die Diagramm-Angaben beider
// Schreibweisen mitzieht (seit 4T-002100 als Stellen-Liste aus
// `ankerUmbenennenStellen`). Nachbesserung F1: In einem anderen Code-Block (auch
// im Zitat oder eingerückt) entsteht die Kennung als eigene Zeile unter dem Zaun.
'use strict';

// 4T-000484 (Epic 3E-000088): Undo-Isolation der Änderung beim Anker-Umbenennen.
import { isolateHistory } from '@codemirror/commands';
import { t } from '../../i18n.js';
import { api, getDocText } from '../app/api.js';
import { state } from '../app/app-state.js';
import { paneEditors } from '../editor/editor.js';
import {
  ankerZielFuerZeile,
  extractBlockAnchors,
  ankerUmbenennenStellen,
  eigeneAnkerZiele,
  generateBlockAnchorId,
  isValidBlockAnchorId,
} from '../../../shared/block-anchors.js';
import {
  activePathForPane,
  cursorLineForPane,
  docTextForPane,
  isReadOnlyForPane,
  istLeseAnsichtFuerPane,
} from './block-props-context.js';
import { flushPendingSave, schreibeBlockDaten } from './block-props-save.js';

// 4T-000979 (Epic 3E-000196): Rückweg in den Panel-Kern. Jede Anker-Aktion stößt
// den Neuaufbau der Ansicht an; der Kern reicht die beiden Funktionen beim
// Laden herein, statt dass dieses Modul ihn importiert. Das hält den
// Import-Graph gerichtet (Kern nach Anker) und kommt ohne beschreibbares
// Export-Binding aus (Muster der Deps-Injektion aus 4T-000977).
let viewHooks = {
  syncActive: () => {},
  refreshView: () => {},
};

export function setBlockPropsViewHooks(hooks) {
  viewHooks = { ...viewHooks, ...(hooks || {}) };
}

// --- Anker-Dropdown und Sprung ----------------------------------------------

export function buildAnchorSelect(els, ctx, active) {
  const sel = els.blockPropsAnchorSelect;
  sel.innerHTML = '';
  const ids = [...ctx.anchorsInText];
  // Aktiven verwaisten Anker (via Dropdown/Broadcast gewaehlt) sichtbar halten.
  if (active && !ids.includes(active)) ids.unshift(active);
  if (ids.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = t('blockProps.noAnchorsInFile');
    // 4T-002129: Das Merkmal trägt den Text beim Sprachwechsel mit, ohne Neubau.
    opt.setAttribute('data-i18n', 'blockProps.noAnchorsInFile');
    opt.disabled = true;
    sel.appendChild(opt);
    sel.disabled = true;
    return;
  }
  sel.disabled = false;
  for (const id of ids) {
    const opt = document.createElement('option');
    opt.value = id;
    const hasData = ctx.data[id] && Object.keys(ctx.data[id].values || {}).length > 0;
    opt.textContent = hasData ? `^${id} •` : `^${id}`;
    sel.appendChild(opt);
  }
  sel.value = active || '';
}

// Springt zum gewaehlten Anker: setzt den Cursor auf die Anker-Zeile (loest die
// Cursor-Folge aus). In Lese-Ansichten ohne Cursor wird der aktive Anker direkt
// gesetzt.
// 4T-002575 (Bündel 3E-000494): Der Sprung ändert keinen Text; ohne Edit-Modus
// setzt er deshalb wie bisher die Schreibmarke und fragt nur die Lese-Ansicht.
export function jumpToAnchor(paneIdx, anchorId) {
  if (!anchorId) return;
  const view = paneEditors[paneIdx];
  const text = docTextForPane(paneIdx);
  const { lineById } = extractBlockAnchors(text);
  const line = lineById.get(anchorId);
  if (view && line && !istLeseAnsichtFuerPane(paneIdx)) {
    const pos = view.state.doc.line(line).to;
    view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
    view.focus();
    // Die Cursor-Folge (updateListener) zieht den aktiven Anker nach.
  } else {
    state.blockProps.activeAnchorByPane[paneIdx] = anchorId;
    viewHooks.syncActive(paneIdx, { reloadFields: true });
  }
}

// --- Anker anlegen / umbenennen ---------------------------------------------

// 4T-002072 (Epic 3E-000192): Die Änderung, die eine neue Kennung `id` an den
// Schreibort `ziel` aus `ankerZielFuerZeile` bringt, samt der Stelle am Ende
// des eingefügten Namens (dorthin kommt die Schreibmarke):
//   zeilenende  ` ^id` an das Ende der Zeile (Bestand)
//   kopf-neu    neue Zeile `einrueckung + 'table: ' + id` nach dem Öffner der
//               Datentabelle; der Zaun bleibt geschlossen
//   kopf-wert   den Wert der vorhandenen Angabe `table:` ersetzen; bei leerem
//               Wert direkt hinter dem Doppelpunkt mit einem Leerzeichen davor
//   zeile-neu   Nachbesserung F1: eigene Zeile `praefix + '^id'` unter der
//               Schluss-Zeile eines Code-Blocks, im selben Zitat oder in
//               derselben Einrückung; der Zaun bleibt unberührt. Folgt eine
//               nicht leere Zeile, trennt eine Leerzeile die Anker-Zeile von ihr
function ankerAenderung(editorState, ziel, id) {
  const doc = editorState.doc;
  if (ziel.art === 'kopf-neu') {
    const oeffner = doc.line(ziel.nachZeile);
    const insert = `${editorState.lineBreak}${ziel.einrueckung}table: ${id}`;
    return { changes: { from: oeffner.to, insert }, ende: oeffner.to + insert.length };
  }
  if (ziel.art === 'kopf-wert') {
    const zeile = doc.line(ziel.zeile);
    const insert = ziel.von === ziel.bis ? ` ${id}` : id;
    const from = zeile.from + ziel.von;
    return { changes: { from, to: zeile.from + ziel.bis, insert }, ende: from + insert.length };
  }
  if (ziel.art === 'zeile-neu') {
    const schluss = doc.line(ziel.nachZeile);
    const zeile = `${editorState.lineBreak}${ziel.praefix}^${id}`;
    const leer = ziel.leerzeile ? `${editorState.lineBreak}${ziel.praefix.trimEnd()}` : '';
    return { changes: { from: schluss.to, insert: zeile + leer }, ende: schluss.to + zeile.length };
  }
  const zeile = doc.line(ziel.zeile);
  const insert = ` ^${id}`;
  return { changes: { from: zeile.to, insert }, ende: zeile.to + insert.length };
}

// Legt fuer den Block unter dem Cursor einen Anker an (kurze Zufalls-ID). Der
// Schreibort kommt aus der Heimat (`ankerZielFuerZeile`, 4T-002072): sonst als
// `^id` an das Ende der letzten nicht-leeren Zeile des Blocks, in einer
// Datentabelle als Kopf-Angabe `table: id` am Anfang ihres Blocks — an der
// Schluss-Zeile des Zauns stuende er hinter dem Zaun und schloesse ihn nicht
// mehr. Nachbesserung F1: in jedem anderen Code-Block als eigene Zeile unter
// seiner Schluss-Zeile; an eine Zaun-Zeile wird nie angehängt.
export function createAnchorForCursor(paneIdx) {
  if (isReadOnlyForPane(paneIdx)) return;
  const view = paneEditors[paneIdx];
  if (!view) return;
  const text = docTextForPane(paneIdx);
  const ziel = ankerZielFuerZeile(text, cursorLineForPane(paneIdx));
  if (!ziel) return;
  const { order } = extractBlockAnchors(text);
  const id = generateBlockAnchorId(new Set(order));
  // Der Cursor landet am Ende des eingefuegten Namens, damit die Cursor-Folge
  // den neuen Anker erkennt.
  const { changes, ende } = ankerAenderung(view.state, ziel, id);
  view.dispatch({
    changes,
    selection: { anchor: ende },
    scrollIntoView: true,
    // 4T-000484 (Epic 3E-000088): Klick-/Kommando-Pfad ohne Tipp-Ereignis —
    // Annotation verhindert das Verschmelzen mit dem vorherigen Historien-
    // Ereignis (Muster views.js toggleTaskFromRendered).
    userEvent: 'input',
  });
  view.focus();
  state.blockProps.activeAnchorByPane[paneIdx] = id;
  viewHooks.syncActive(paneIdx, { reloadFields: true });
}

// Startet das Umbenennen des aktiven Ankers: ersetzt die Anker-Leiste durch ein
// Eingabefeld. Bestaetigen schreibt Text-Anker und .mdd-Schluessel synchron um
// (inklusive der eingehenden Verweise im selben Dokument, Entscheidung 3).
export function startRename(paneIdx, els) {
  if (isReadOnlyForPane(paneIdx)) return;
  const oldId = state.blockProps.activeAnchorByPane[paneIdx];
  if (!oldId) return;
  const bar = els.blockPropsAnchorbar;
  const sel = els.blockPropsAnchorSelect;
  const renameBtn = els.blockPropsRenameBtn;
  // Select und Umbenennen-Knopf nur ausblenden (nicht aus dem DOM loesen — die
  // getPaneEls-Referenzen sind memoisiert), temporaeres Eingabefeld anhaengen.
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'block-props-rename-input';
  input.value = oldId;
  input.spellcheck = false;
  sel.hidden = true;
  renameBtn.hidden = true;
  bar.appendChild(input);
  let done = false;
  const cleanup = () => {
    input.remove();
    sel.hidden = false;
  };
  const finish = (proceed) => {
    if (done) return;
    done = true;
    const newId = input.value.trim();
    cleanup();
    if (proceed && newId && newId !== oldId && isValidBlockAnchorId(newId)) {
      applyRename(paneIdx, oldId, newId);
    } else {
      viewHooks.refreshView(paneIdx, { rebuildFields: true });
    }
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));
  setTimeout(() => input.focus(), 0);
}

async function applyRename(paneIdx, oldId, newId) {
  // 4T-002575 (Bündel 3E-000494): Zwischen dem Start des Umbenennens und der
  // Bestätigung kann der Edit-Modus ausgeschaltet worden sein; dann bleiben
  // Begleitdatei und Text unberührt.
  if (isReadOnlyForPane(paneIdx)) {
    viewHooks.refreshView(paneIdx, { rebuildFields: true });
    return;
  }
  const view = paneEditors[paneIdx];
  const path = activePathForPane(paneIdx);
  // Kollision: das Ziel existiert bereits im Text.
  const { order } = extractBlockAnchors(docTextForPane(paneIdx));
  if (order.includes(newId)) {
    viewHooks.refreshView(paneIdx, { rebuildFields: true });
    return;
  }
  flushPendingSave(paneIdx);
  // 4T-003135 (Epic 3E-000488): Erst die Begleitdatei, dann der Text. In der
  // früheren Reihenfolge stand der neue Anker schon im Dokument, wenn das
  // Schreiben scheiterte, und die Eigenschaften hingen verwaist am alten.
  // Scheitert es jetzt, bleibt der Text unberührt und die Meldung sagt es.
  if (path) {
    const ok = await schreibeBlockDaten(
      paneIdx,
      path,
      () => api.renameBlockAnchor(path, oldId, newId),
      'blockProps.renameFailed',
    );
    if (!ok) {
      viewHooks.syncActive(paneIdx, { reloadFields: true });
      return;
    }
  }
  if (view) {
    // 4T-002101: Ohne Pfad (ungespeichert) zieht nur `[[#^id]]` mit.
    // 4T-002935 (Epic 3E-000454): Welche Ziele das eigene Dokument meinen, sagt
    // die gemeinsame Ziel-Suche, auch über Zweitnamen und bei einem doppelten
    // Namen in der Nachbarschaft. Die Stellen entstehen danach am dann gültigen
    // Text, falls während der Suche weitergeschrieben wurde.
    const eigeneZiele = await eigeneAnkerZiele(
      getDocText(view.state.doc),
      oldId,
      path,
      async (ziel) => {
        const r = await api.resolveEmbedTarget(path, ziel, 'verweis-name');
        return r && r.ok ? r.path : null;
      },
    );
    // 4T-002100: Nur die geänderten Teile der Zeilen werden geschrieben, nach
    // dem Vorbild performStatusToggle (task-states.js). Die Ersetzung des ganzen
    // Dokuments setzte die Schreibmarke an den Anfang, und das Panel verlor den
    // Block, weil es dem Anker unter der Schreibmarke folgt.
    const changes = ankerUmbenennenStellen(getDocText(view.state.doc), oldId, newId, {
      eigeneZiele,
    });
    if (changes.length > 0) {
      // 4T-000484 (Epic 3E-000088): Die Änderung aus dem Panel-Pfad als eigene
      // Undo-Einheit isolieren — sonst verschmilzt sie mit dem vorherigen
      // Historien-Ereignis und ein Undo nimmt zu viel zurück.
      view.dispatch({ changes, annotations: isolateHistory.of('full') });
    }
  }
  const store = state.blockProps.dataByPane[paneIdx];
  if (store && store[oldId]) {
    store[newId] = store[oldId];
    delete store[oldId];
  }
  state.blockProps.activeAnchorByPane[paneIdx] = newId;
  viewHooks.syncActive(paneIdx, { reloadFields: true });
}

// --- Verwaisten-Abschnitt ----------------------------------------------------

export function buildOrphans(paneIdx, els, orphans, ctx, readOnly) {
  const listEl = els.blockPropsOrphansList;
  listEl.innerHTML = '';
  if (!orphans || orphans.length === 0) {
    els.blockPropsOrphans.hidden = true;
    return;
  }
  els.blockPropsOrphans.hidden = false;
  // Anker im Text ohne Daten sind moegliche Zuordnungs-Ziele.
  const freeAnchors = ctx.anchorsInText.filter(
    (id) => !(ctx.data[id] && Object.keys(ctx.data[id].values || {}).length > 0),
  );
  for (const orphanId of orphans) {
    const row = document.createElement('div');
    row.className = 'block-props-orphan';
    const label = document.createElement('span');
    label.className = 'block-props-orphan-id';
    label.textContent = `^${orphanId}`;
    row.appendChild(label);
    if (!readOnly) {
      const assignSel = document.createElement('select');
      assignSel.className = 'block-props-orphan-assign';
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = t('blockProps.assignTo');
      placeholder.setAttribute('data-i18n', 'blockProps.assignTo');
      assignSel.appendChild(placeholder);
      for (const target of freeAnchors) {
        const opt = document.createElement('option');
        opt.value = target;
        opt.textContent = `^${target}`;
        assignSel.appendChild(opt);
      }
      assignSel.addEventListener('change', () => {
        if (assignSel.value) assignOrphan(paneIdx, orphanId, assignSel.value);
      });
      row.appendChild(assignSel);
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'block-props-orphan-delete';
      delBtn.textContent = t('blockProps.orphanDelete');
      delBtn.setAttribute('data-i18n', 'blockProps.orphanDelete');
      delBtn.addEventListener('click', () => deleteOrphan(paneIdx, orphanId));
      row.appendChild(delBtn);
    }
    listEl.appendChild(row);
  }
}

// 4T-002575 (Bündel 3E-000494): Zuordnen und Löschen fragen die Sperre selbst
// ab; die Bedienelemente fehlen ohne Edit-Modus zwar, eine vor dem Umschalten
// gebaute Zeile könnte aber noch stehen.
async function assignOrphan(paneIdx, orphanId, targetId) {
  if (isReadOnlyForPane(paneIdx)) return;
  const path = activePathForPane(paneIdx);
  if (!path || !isValidBlockAnchorId(targetId)) return;
  const store = state.blockProps.dataByPane[paneIdx];
  if (store && store[orphanId]) {
    store[targetId] = store[orphanId];
    delete store[orphanId];
  }
  // 4T-003135: Fehlschlag wird gemeldet, der Datenstand frisch gelesen.
  await schreibeBlockDaten(
    paneIdx,
    path,
    () => api.renameBlockAnchor(path, orphanId, targetId),
    'blockProps.saveFailed',
  );
  viewHooks.syncActive(paneIdx, { reloadFields: true });
}

async function deleteOrphan(paneIdx, orphanId) {
  if (isReadOnlyForPane(paneIdx)) return;
  const path = activePathForPane(paneIdx);
  if (!path) return;
  const store = state.blockProps.dataByPane[paneIdx];
  if (store) delete store[orphanId];
  // 4T-003135: Fehlschlag wird gemeldet, der Datenstand frisch gelesen.
  await schreibeBlockDaten(
    paneIdx,
    path,
    () => api.writeBlockData(path, orphanId, {}),
    'blockProps.saveFailed',
  );
  viewHooks.syncActive(paneIdx, { reloadFields: true });
}
