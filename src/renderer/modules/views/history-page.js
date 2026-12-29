// 4T-000333 (Epic 3E-000060): Historien-Ansicht als read-only System-Seite.
//
// Pro Fenster eine Instanz (Muster der Einstellungs-Seite); die Seite ist
// an ein Ziel-Dokument gebunden (Modul-Zustand), erneutes Öffnen für ein
// anderes Dokument bindet die bestehende Instanz um. Inhalt: Revisionsliste
// (Zeitstempel lokal angezeigt, gespeichert bleibt UTC; Auslöser;
// Umfangs-Angabe +x/−y Zeilen), Revision ansehen (read-only), Vergleich
// zweier Revisionen bzw. gegen den Ist-Stand (Zeilen-Diff mit Hunks) und
// Wiederherstellen (lädt den Stand in den Editor-Tab; das normale
// Speichern erzeugt die nächste Revision — MediaWiki-Semantik der
// Epic-Entscheidung, es wird nie Historie gelöscht).
//
// Modul-Zyklen zu tabs/views sind Laufzeit-Zugriffe (Muster 4T-000179).
'use strict';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
// 4T-001792 (Epic 3E-000255, Bauplan S9): Die lokale Zeitpunkt-Anzeige liegt
// seit der Beleg-Ansicht in einem gemeinsamen Modul, weil zwei Seiten sie
// brauchen. Das Verhalten ist unverändert; verschoben hat sich allein der Ort.
import { localTimestamp } from '../time-format.js';
import { getPaneEls, state } from '../app/app-state.js';
import { diffLines, buildDiffRows } from '../../../shared/line-diff.js';
import { syncEditorForPane, updateWindowTitle } from '../editor/editor.js';
import { applyRenderPipeline } from '../render-mermaid.js';
import {
  registerSystemPage,
  openSystemPage,
  findSystemTabAcrossPanes,
} from '../app/system-pages.js';
import { activatePane, activateTab, openInPane, weiseTextLueckeAb } from '../tabs/tabs.js';
import { findTabAcrossPanes } from '../tabs/reiter-suche.js';
import { renderTabbar } from './tabbar.js';
import { showStatusbarHint } from './views.js';

export const HISTORY_PAGE_ID = 'history';

// Seiten-Zustand: Ziel-Dokument, geladene Liste, Auswahl der zwei
// Vergleichs-Stände ('current' = Ist-Stand) und der Detail-Bereich.
const pageState = {
  path: null,
  list: null, // { initial, revisions } | null
  error: null,
  selectA: -1, // Von-Auswahl (seq; -1 = Ausgangsstand)
  selectB: 'current', // Bis-Auswahl (seq oder 'current')
  container: null,
};

// Öffnet die Historien-Ansicht für das aktive Dokument (Menü, Statusbar).
export function openHistoryPageForActiveTab() {
  const pane = state.panes[state.activePaneIndex];
  const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
  if (!tab || tab.systemPage || tab.manualPage || !tab.path) return;
  openHistoryPage(tab.path);
}

export function openHistoryPage(filePath) {
  const rebind = pageState.path !== filePath;
  pageState.path = filePath;
  if (rebind) {
    pageState.list = null;
    pageState.error = null;
    pageState.selectA = -1;
    pageState.selectB = 'current';
  }
  // 4T-000648 (Epic 3E-000130): Die Historie ist eine Folge-Ansicht ihres
  // Dokuments — ihr Reiter liegt unmittelbar rechts neben dem Reiter des
  // Dokuments, und beim Umbinden wandert er mit.
  openSystemPage(HISTORY_PAGE_ID, { nextToPath: filePath });
  // 4T-003563: Beim Umbinden sofort neu zeichnen. Eine schon aufgebaute Seite
  // zeichnet openSystemPage nicht neu; Überschrift und Liste des vorigen
  // Dokuments blieben sonst stehen und anwählbar, bis die neue Liste da ist.
  if (rebind) renderContent();
  // Bestehende Instanz auf das neue Ziel umbinden bzw. Daten laden.
  void loadAndRender();
}

async function loadAndRender() {
  // 4T-003563: Die Antwort gehört dem Dokument, für das gefragt wurde. Ist
  // inzwischen ein anderes gewählt, wird sie verworfen; sonst stünde die Liste
  // des vorigen Dokuments unter der Überschrift des neuen.
  const filePath = pageState.path;
  if (!filePath) return;
  // Eine abgelehnte Anfrage zählt wie eine Antwort ohne Erfolg: Die Seite
  // zeigt den Fehler-Satz, statt bei der Überschrift stehen zu bleiben. Der
  // Grund der Ablehnung steht im Protokoll.
  let res;
  try {
    res = await api.getHistoryList(filePath);
  } catch (err) {
    console.warn('Historie: Liste nicht lesbar:', filePath, err);
    res = null;
  }
  if (pageState.path !== filePath) return;
  if (!res || !res.ok) {
    pageState.list = null;
    pageState.error = (res && res.error) || 'unknown';
  } else {
    pageState.list = res;
    pageState.error = null;
    // Default-Auswahl: juengste Revision gegen den Ist-Stand.
    const n = res.revisions.length;
    pageState.selectA = n > 1 ? n - 2 : -1;
    pageState.selectB = 'current';
  }
  renderContent();
}

// --- Rendering ----------------------------------------------------------------

function baseName(p) {
  const s = String(p || '');
  const idx = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
  return idx >= 0 ? s.slice(idx + 1) : s;
}

function renderContent() {
  const container = pageState.container;
  if (!container || !container.isConnected) return;
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'history-page';
  // 4T-003563: Alles, was hier gezeichnet wird, gehört zu diesem einen
  // Dokument. Die Knöpfe der Liste tragen es mit, statt beim Klick oder nach
  // einer Wartezeit nachzusehen, welches Dokument gerade gewählt ist.
  const filePath = pageState.path;

  const heading = document.createElement('h3');
  heading.className = 'history-heading';
  heading.textContent = `${t('history.pageTitle')} — ${baseName(filePath)}`;
  root.appendChild(heading);

  if (pageState.error) {
    const err = document.createElement('p');
    err.className = 'history-empty';
    err.textContent = t('history.page.loadError');
    root.appendChild(err);
    container.appendChild(root);
    return;
  }
  const list = pageState.list;
  // 4T-003563: Solange die Liste eines Dokuments lädt, steht nur die
  // Überschrift da. Die Aussage «keine Historie vorhanden» gilt erst mit der
  // Antwort. Ohne Dokument wird nichts geladen und es kommt keine Antwort;
  // dort steht der Leer-Satz wie bisher.
  if (!list && filePath) {
    container.appendChild(root);
    return;
  }
  if (!list || (!list.initial && list.revisions.length === 0)) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = t('history.page.empty');
    root.appendChild(empty);
    container.appendChild(root);
    return;
  }

  // Revisionsliste: neueste zuerst; darüber der Ist-Stand als Vergleichsziel.
  const table = document.createElement('table');
  table.className = 'history-table';
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const key of [
    'history.page.colFrom',
    'history.page.colTo',
    'history.page.colTime',
    'history.page.colTrigger',
    // 4T-001439: Benutzer und Rechner in ZWEI Spalten, nicht in einer
    // zusammengesetzten. «Alle Änderungen dieses Rechners» und «alle Änderungen
    // dieser Person» sind zwei verschiedene Fragen, und die Ansicht soll die
    // Unterscheidung zeigen statt sie einzuebnen.
    'history.page.colUser',
    'history.page.colMachine',
    'history.page.colChanges',
    null,
  ]) {
    const th = document.createElement('th');
    if (key) th.textContent = t(key);
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);
  const tbody = document.createElement('tbody');

  const addRow = ({ seq, label, trigger, benutzer, rechner, changes, canRestore }) => {
    const tr = document.createElement('tr');
    const tdA = document.createElement('td');
    const tdB = document.createElement('td');
    // Ist-Stand ist kein Von-Kandidat (Vergleich laeuft immer aeltere ->
    // neuere Richtung); alles andere ist in beiden Gruppen waehlbar.
    if (seq !== 'current') {
      const radioA = document.createElement('input');
      radioA.type = 'radio';
      radioA.name = 'history-from';
      radioA.checked = pageState.selectA === seq;
      radioA.addEventListener('change', () => {
        pageState.selectA = seq;
      });
      tdA.appendChild(radioA);
    }
    const radioB = document.createElement('input');
    radioB.type = 'radio';
    radioB.name = 'history-to';
    radioB.checked = pageState.selectB === seq;
    radioB.addEventListener('change', () => {
      pageState.selectB = seq;
    });
    tdB.appendChild(radioB);
    tr.appendChild(tdA);
    tr.appendChild(tdB);
    const tdTime = document.createElement('td');
    tdTime.textContent = label;
    tr.appendChild(tdTime);
    const tdTrigger = document.createElement('td');
    tdTrigger.textContent = trigger;
    tr.appendChild(tdTrigger);
    // Fehlt die Angabe, bleibt die Zelle leer. Kein Platzhalter und kein
    // «unbekannt»: Ein Eintrag aus der Zeit vor diesem Epic hat keine Herkunft,
    // und ein erfundener Wert wäre eine falsche Feststellung.
    const tdUser = document.createElement('td');
    tdUser.className = 'history-origin';
    tdUser.textContent = benutzer || '';
    tr.appendChild(tdUser);
    const tdMachine = document.createElement('td');
    tdMachine.className = 'history-origin';
    tdMachine.textContent = rechner || '';
    tr.appendChild(tdMachine);
    const tdChanges = document.createElement('td');
    tdChanges.className = 'history-changes';
    tdChanges.textContent = changes;
    tr.appendChild(tdChanges);
    const tdActions = document.createElement('td');
    tdActions.className = 'history-actions';
    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.textContent = t('history.page.view');
    viewBtn.addEventListener('click', () => void showRevision(filePath, seq));
    tdActions.appendChild(viewBtn);
    if (canRestore) {
      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.textContent = t('history.page.restore');
      restoreBtn.addEventListener('click', () => void restoreRevision(filePath, seq));
      tdActions.appendChild(restoreBtn);
    }
    tr.appendChild(tdActions);
    tbody.appendChild(tr);
  };

  addRow({
    seq: 'current',
    label: t('history.page.current'),
    trigger: '',
    changes: '',
    canRestore: false,
  });
  for (let i = list.revisions.length - 1; i >= 0; i--) {
    const rev = list.revisions[i];
    addRow({
      seq: rev.seq,
      label: localTimestamp(rev.tsEnd || rev.ts),
      trigger: t(rev.trigger === 'external' ? 'history.trigger.external' : 'history.trigger.edit'),
      benutzer: rev.benutzer,
      rechner: rev.rechner,
      changes: `+${rev.added} −${rev.removed}`,
      canRestore: true,
    });
  }
  if (list.initial) {
    addRow({
      seq: -1,
      label: `${t('history.page.initial')} (${localTimestamp(list.initial.ts)})`,
      trigger: '',
      changes: '',
      canRestore: true,
    });
  }
  table.appendChild(tbody);
  root.appendChild(table);

  const compareBtn = document.createElement('button');
  compareBtn.type = 'button';
  compareBtn.className = 'history-compare-btn';
  compareBtn.textContent = t('history.page.compare');
  compareBtn.addEventListener('click', () => void showComparison(filePath));
  root.appendChild(compareBtn);

  const view = document.createElement('div');
  view.className = 'history-view';
  root.appendChild(view);

  container.appendChild(root);
}

function viewContainer() {
  const container = pageState.container;
  return container ? container.querySelector('.history-view') : null;
}

// 4T-003563: `filePath` ist das Dokument, für das die Liste gezeichnet wurde.
// Eine Fassung, die erst ankommt, nachdem ein anderes Dokument gewählt ist,
// wird nicht mehr gezeigt; sie stünde unter der falschen Überschrift.
async function showRevision(filePath, seq) {
  const res = await api.getHistoryRevision(filePath, seq);
  if (pageState.path !== filePath) return;
  const view = viewContainer();
  if (!view) return;
  view.innerHTML = '';
  if (!res || !res.ok) {
    view.textContent = t('history.page.loadError');
    return;
  }
  const pre = document.createElement('pre');
  pre.className = 'history-text';
  pre.textContent = res.text;
  view.appendChild(pre);
}

async function showComparison(filePath) {
  const view = viewContainer();
  if (!view) return;
  const [a, b] = await Promise.all([
    api.getHistoryRevision(filePath, pageState.selectA),
    api.getHistoryRevision(filePath, pageState.selectB),
  ]);
  // 4T-003563: wie bei showRevision.
  if (pageState.path !== filePath) return;
  view.innerHTML = '';
  if (!a || !a.ok || !b || !b.ok) {
    view.textContent = t('history.page.loadError');
    return;
  }
  const ops = diffLines(a.text, b.text);
  if (ops.length === 0) {
    view.textContent = t('history.page.diffEmpty');
    return;
  }
  const rows = buildDiffRows(a.text, ops);
  const diffEl = document.createElement('div');
  diffEl.className = 'history-diff';
  for (const row of rows) {
    const line = document.createElement('div');
    if (row.type === 'gap') {
      line.className = 'history-diff-gap';
      line.textContent = '⋯';
    } else {
      line.className = `history-diff-line history-diff-${row.type}`;
      const marker = row.type === 'ins' ? '+' : row.type === 'del' ? '−' : ' ';
      line.textContent = `${marker} ${row.text}`;
    }
    diffEl.appendChild(line);
  }
  view.appendChild(diffEl);
}

// Wiederherstellen = neuer Edit: Stand in den Editor-Tab des Dokuments
// laden (Tab wird dirty), das normale Speichern erzeugt das nächste Paket.
//
// 4T-003563: Das Ziel ist das Dokument, für das die Liste gezeichnet wurde
// (`filePath`), und es bleibt über jede Wartezeit dasselbe. Vorher las die
// Funktion nach dem Warten auf die Fassung und nach dem Öffnen des Dokuments
// nach, welches Dokument die Seite gerade zeigt. Wurde in dieser Zeit die
// Historie eines anderen Dokuments geöffnet, bekam dieses den alten Stand.
async function restoreRevision(filePath, seq) {
  const res = await api.getHistoryRevision(filePath, seq);
  if (!res || !res.ok) {
    showStatusbarHint('history.page.loadError', { duration: 4000, error: true });
    return;
  }
  let found = findTabAcrossPanes(state.panes, filePath);
  if (!found) {
    await openInPane(state.activePaneIndex, [filePath]);
    found = findTabAcrossPanes(state.panes, filePath);
  }
  if (!found) return;
  const tab = state.panes[found.paneIdx].tabs[found.tabIdx];
  activatePane(found.paneIdx);
  activateTab(found.paneIdx, found.tabIdx);
  if (weiseTextLueckeAb(tab)) return; // 4T-003450
  if (tab.content !== res.text) {
    tab.content = res.text;
    tab.dirty = tab.content !== tab.originalContent;
    syncEditorForPane(found.paneIdx);
    const els = getPaneEls(found.paneIdx);
    if (els && els.renderedHtml) {
      els.renderedHtml.innerHTML = api.renderMarkdown(tab.content, tab.path, { titelbild: true });
      applyRenderPipeline(els.renderedHtml, tab.path);
    }
    renderTabbar(found.paneIdx);
    updateWindowTitle();
  }
  showStatusbarHint('history.restoredHint', { duration: 4000 });
}

// --- Registrierung -------------------------------------------------------------

// Bewusst KEIN Modul-Seiteneffekt (anders als die Einstellungs-Seite):
// dieses Modul liegt im Import-Zyklus tabs -> history-status -> history-page
// -> system-pages -> tabs. Eine Registrierung zur Modul-Ladezeit liefe,
// waehrend die Registry-Konstante von system-pages noch nicht initialisiert
// ist (TDZ). app-init ruft die Registrierung nach dem Laden aller Module.
export function initHistoryPage() {
  registerSystemPage({
    id: HISTORY_PAGE_ID,
    titleKey: 'history.pageTitle',
    mount(container) {
      pageState.container = container;
      renderContent();
      // Erst-Mount ohne geladene Daten: nachladen.
      if (pageState.path && !pageState.list && !pageState.error) void loadAndRender();
    },
    onClose() {
      pageState.container = null;
    },
  });
}

// Fuer Aufrufer, die pruefen wollen, ob die Seite offen ist (Tests/Debug).
export function historyPageOpen() {
  return !!findSystemTabAcrossPanes(HISTORY_PAGE_ID);
}
