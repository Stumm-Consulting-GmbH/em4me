// Verknuepfungs-Popup des Ereignis-Fence: Suche ueber die uebrigen Eintraege
// bzw. die aggregierten Quell-Dateien, die beiden Toggle-Knoepfe
// Vorgaenger/Nachfolger, der Sprung zum Ziel und das Loesen verwaister
// Kennungen in beiden Welten.
//
// Auszug aus events-editor.js, 4T-001003 (Epic 3E-000196). linkPopup und sein
// Capture-Listener am Dokument gehoeren zusammen und leben ausschliesslich
// hier.
'use strict';

import { t } from '../../i18n.js';
import { openInPane } from '../tabs/tabs.js';
import {
  toggleEventLink,
  eventLinksOf,
  addEventLink,
  removeEventLink,
} from '../../../shared/events/events-core.js';
import { parsePerspectiveEvents } from '../../../shared/events/events-fence.js';
import {
  anzeigeIndex,
  bezugGleichGelesen,
  rohIndex,
  schreibModell,
} from './events-schreib-modell.js';
import { resolveEventRef } from '../../../shared/markdown/perspective-events-parts.js';
// 4T-001003: Laufzeit-Zyklus mit dem Kern. Fence-Zuordnung und Rueckschreiben
// werden ausschliesslich im Funktionskoerper aufgerufen.
import {
  abortWithHint,
  anzeigeRumpf,
  blockRoot,
  locateFence,
  relocateContext,
  writeBody,
} from './events-editor.js';
// 4T-001003: Laufzeit-Zyklus mit der Aggregation (Art 2 schreibt ueber deren
// Schreibweg) und mit dem Ansichts-Zustand (Sprung zur Tabellen-Zeile).
import {
  getAggState,
  refreshVisibleEventsAggregations,
  writeSourceFields,
} from './events-aggregation.js';
import { applyEventsViewState, jumpToTableRow } from './events-view-state.js';
// 4T-003290: Laufzeit-Zyklus mit der Zeilen-Bearbeitung (offene Zeile über das
// Verknüpfen hinweg halten) und die Fenster nach dem Vorbild.
import {
  getActiveRowEdit,
  holdRowEdit,
  resumeRowEdit,
  setRowEditLinkCounts,
} from './events-row-edit.js';
import {
  closeLinkDialog,
  openLinkAddDialog,
  openLinkList,
  openLinkManageDialog,
} from './events-link-dialogs.js';

// --- Verknüpfungen (4T-000516) ---------------------------------------------------------
// Ein leichtgewichtiges Popup pro Zeile: Suche über die übrigen Einträge
// (Art 1) bzw. aggregierten Quell-Dateien (Art 2), pro Treffer die beiden
// Toggle-Knöpfe Vorgänger/Nachfolger und der Sprung zum Ziel. Bestehende
// Bezüge stehen oben (inklusive verwaister Kennungen als weicher Hinweis
// mit Löse-Knopf). Verknüpfen nur innerhalb derselben Welt (Workshop-
// Punkt 6): das Popup kennt ausschließlich die Einträge seines Fence
// bzw. seiner Aggregation.

let linkPopup = null; // { el, ctx, rowIdx }

function closeLinkPopup() {
  if (!linkPopup) return;
  linkPopup.el.remove();
  linkPopup = null;
  document.removeEventListener('mousedown', onLinkPopupDocMousedown, true);
}

function onLinkPopupDocMousedown(e) {
  if (linkPopup && !(e.target instanceof Element && linkPopup.el.contains(e.target))) {
    closeLinkPopup();
  }
}

// Aktuelles Einträge-Modell des Popups (Art 1 frisch aus dem Fence-Quelltext,
// Art 2 aus dem Aggregations-Zustand).
function linkEntriesFor(ctx) {
  if (ctx.aggregation) {
    const ag = getAggState(ctx.container);
    return ag && (ag.status === 'ready' || ag.status === 'refreshing') ? ag.entries : null;
  }
  const fence = locateFence(ctx);
  return fence ? schreibModell(fence.body).entries : null;
}

// 4T-003353: Platz des Eintrags einer Tabellen-Zeile im Arbeitsstand. Die
// Tabelle zählt ohne die Einträge, die ein privater Kommentar verbirgt.
function rowOf(ctx, shownIdx) {
  if (ctx.aggregation) return shownIdx;
  const fence = locateFence(ctx);
  return fence ? rohIndex(schreibModell(fence.body), shownIdx) : -1;
}

function shownIdxOf(ctx, idx) {
  if (ctx.aggregation) return idx;
  const fence = locateFence(ctx);
  return fence ? anzeigeIndex(schreibModell(fence.body), idx) : -1;
}

// Bezüge eines Aggregations-Eintrags: Listen tragen logische Datei-Namen.
function aggLinksOf(entries, idx) {
  const entry = entries[idx];
  const out = { predecessors: [], successors: [] };
  if (!entry) return out;
  const resolve = (name) => {
    const target = entries.findIndex(
      (e) => e.source && e.source.name.toLowerCase() === String(name).toLowerCase(),
    );
    return { id: name, index: target, label: String(name), broken: target < 0 };
  };
  out.predecessors = (entry.predecessors || []).map(resolve);
  out.successors = (entry.successors || []).map(resolve);
  return out;
}

// Toggle in der Fence-Welt (Art 1): bidirektional im selben Fence, ein
// Undo-Schritt; Kennungen entstehen bei der ersten Verknüpfung.
function toggleLinkArt1(ctx, rowIdx, otherIdx, kind) {
  const fence = locateFence(ctx);
  if (!fence) {
    abortWithHint();
    return;
  }
  const model = schreibModell(fence.body);
  const entry = model.entries[rowIdx];
  const other = model.entries[otherIdx];
  if (!entry || !other || !bezugGleichGelesen(entry, other, kind)) {
    abortWithHint();
    return;
  }
  if (!toggleEventLink(model.entries, rowIdx, otherIdx, kind)) return;
  writeBody(ctx, fence, model);
}

// Verwaiste Kennung lösen (Art 1).
function removeBrokenLinkArt1(ctx, rowIdx, kind, id) {
  const fence = locateFence(ctx);
  if (!fence) {
    abortWithHint();
    return;
  }
  const model = schreibModell(fence.body);
  const entry = model.entries[rowIdx];
  const list = entry ? (kind === 'predecessor' ? entry.predecessors : entry.successors) : [];
  const idx = list.indexOf(id);
  // Die Kennung kommt aus der Anzeige; steht sie im Dokument mit einem
  // Kommentar in der Zelle, ist der Bezug hier nicht lösbar und wird gemeldet.
  if (idx < 0) {
    abortWithHint();
    return;
  }
  list.splice(idx, 1);
  writeBody(ctx, fence, model);
}

// Toggle in der Datei-Welt (Art 2): beide Frontmatter-Seiten über den
// definierten Schreibpfad (writeSourceFields).
async function toggleLinkArt2(ctx, rowIdx, otherIdx, kind) {
  const entries = linkEntriesFor(ctx);
  const a = entries && entries[rowIdx];
  const b = entries && entries[otherIdx];
  if (!a || !b || !a.source || !b.source) return;
  const mineKey = kind === 'predecessor' ? 'predecessors' : 'successors';
  const theirsKey = kind === 'predecessor' ? 'successors' : 'predecessors';
  const mine = [...a[mineKey]];
  const theirs = [...b[theirsKey]];
  const has = mine.some((n) => n.toLowerCase() === b.source.name.toLowerCase());
  if (has) {
    const mi = mine.findIndex((n) => n.toLowerCase() === b.source.name.toLowerCase());
    mine.splice(mi, 1);
    const ti = theirs.findIndex((n) => n.toLowerCase() === a.source.name.toLowerCase());
    if (ti >= 0) theirs.splice(ti, 1);
  } else {
    mine.push(b.source.name);
    if (!theirs.some((n) => n.toLowerCase() === a.source.name.toLowerCase())) {
      theirs.push(a.source.name);
    }
  }
  const okA = await writeSourceFields(a.source, {
    [`event-${mineKey}`]: mine.length > 0 ? mine : null,
  });
  if (okA) {
    await writeSourceFields(b.source, {
      [`event-${theirsKey}`]: theirs.length > 0 ? theirs : null,
    });
  }
  refreshVisibleEventsAggregations();
}

// Verwaisten Datei-Verweis lösen (Art 2, nur die eigene Seite).
async function removeBrokenLinkArt2(ctx, rowIdx, kind, name) {
  const entries = linkEntriesFor(ctx);
  const entry = entries && entries[rowIdx];
  if (!entry || !entry.source) return;
  const key = kind === 'predecessor' ? 'predecessors' : 'successors';
  const list = entry[key].filter((n) => n !== name);
  if (list.length === entry[key].length) return;
  await writeSourceFields(entry.source, { [`event-${key}`]: list.length > 0 ? list : null });
  refreshVisibleEventsAggregations();
}

function mkLinkKindButton(labelKey, active, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pev-link-kind';
  btn.textContent = t(labelKey);
  if (active) btn.classList.add('active');
  btn.addEventListener('click', onClick);
  return btn;
}

function renderLinkPopupList(filterText) {
  if (!linkPopup) return;
  const { ctx } = linkPopup;
  // 4T-003353: Das Fenster merkt sich die Tabellen-Zeile; gearbeitet wird am
  // Eintrag dieser Zeile, gezeigt wird die Anzeige-Fassung.
  const rowIdx = rowOf(ctx, linkPopup.rowIdx);
  const sichtVon = shownBy(ctx);
  const listEl = linkPopup.el.querySelector('.pev-link-list');
  listEl.textContent = '';
  const entries = linkEntriesFor(ctx);
  // Kein Block oder kein Eintrag zur Zeile (4T-003353): melden und schließen.
  if (!entries || !entries[rowIdx]) {
    abortWithHint();
    closeLinkPopup();
    return;
  }
  // Kennungen und Bezüge aus der Anzeige-Fassung, wie die Tabelle sie auflöst:
  // Ein Kommentar in der Zelle der Bezüge stünde sonst als verwaister Bezug im
  // Klartext da (Sicherheits-Review Runde 3). Ein verborgener Eintrag ist kein
  // Ziel.
  const ohne = { id: null, predecessors: [], successors: [] };
  const links = ctx.aggregation
    ? aggLinksOf(entries, rowIdx)
    : eventLinksOf(
        entries.map((e) => sichtVon(e) || ohne),
        rowIdx,
      );
  const linkedPred = new Set(links.predecessors.filter((l) => !l.broken).map((l) => l.index));
  const linkedSucc = new Set(links.successors.filter((l) => !l.broken).map((l) => l.index));

  // Verwaiste Bezüge zuerst (weicher Hinweis mit Löse-Knopf).
  for (const kind of ['predecessor', 'successor']) {
    const broken = (kind === 'predecessor' ? links.predecessors : links.successors).filter(
      (l) => l.broken,
    );
    for (const l of broken) {
      const row = document.createElement('div');
      row.className = 'pev-link-item pev-link-broken';
      row.appendChild(
        Object.assign(document.createElement('span'), {
          className: 'pev-link-label',
          textContent: `⚠ ${t('events.link.broken').replace('{v}', l.label)}`,
        }),
      );
      if (ctx.editable) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'pev-link-kind active';
        remove.textContent = '×';
        remove.title = t('events.link.remove');
        remove.addEventListener('click', () => {
          if (ctx.aggregation) void removeBrokenLinkArt2(ctx, rowIdx, kind, l.id);
          else removeBrokenLinkArt1(ctx, rowIdx, kind, l.id);
          setTimeout(() => renderLinkPopupList(filterText), 50);
        });
        row.appendChild(remove);
      }
      listEl.appendChild(row);
    }
  }

  const needle = String(filterText || '')
    .trim()
    .toLowerCase();
  let shown = 0;
  entries.forEach((e, i) => {
    if (i === rowIdx) return;
    const sicht = sichtVon(e);
    if (!sicht) return;
    const label = sicht.text || sicht.date || (e.source && e.source.name) || '';
    const hay = `${label}\n${sicht.date}\n${e.source ? e.source.name : ''}`.toLowerCase();
    if (needle && !hay.includes(needle)) return;
    shown++;
    const row = document.createElement('div');
    row.className = 'pev-link-item';
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'pev-link-label pev-link-jump';
    jump.title = t(ctx.aggregation ? 'events.agg.openSource' : 'events.link.jump');
    jump.textContent = `${sicht.date ? `${sicht.date} · ` : ''}${label}`;
    jump.addEventListener('click', () => {
      closeLinkPopup();
      // 4T-000631 (Epic 3E-000102): Springen aus dem Verknüpfungs-Popup des
      // Ereignis-Widgets ist ein Dokument-Klick — Gruppe erben.
      if (ctx.aggregation) void openInPane(ctx.paneIdx, [e.source.path], { inheritGroup: true });
      else jumpToTableRow(ctx, shownIdxOf(ctx, i));
    });
    row.appendChild(jump);
    if (ctx.editable) {
      const rerender = () => setTimeout(() => renderLinkPopupList(filterText), 50);
      row.appendChild(
        mkLinkKindButton('events.link.predecessor', linkedPred.has(i), () => {
          if (ctx.aggregation) void toggleLinkArt2(ctx, rowIdx, i, 'predecessor');
          else toggleLinkArt1(ctx, rowIdx, i, 'predecessor');
          rerender();
        }),
      );
      row.appendChild(
        mkLinkKindButton('events.link.successor', linkedSucc.has(i), () => {
          if (ctx.aggregation) void toggleLinkArt2(ctx, rowIdx, i, 'successor');
          else toggleLinkArt1(ctx, rowIdx, i, 'successor');
          rerender();
        }),
      );
    }
    listEl.appendChild(row);
  });
  if (shown === 0) {
    const empty = document.createElement('div');
    empty.className = 'pev-link-empty';
    empty.textContent = t('events.link.empty');
    listEl.appendChild(empty);
  }
}

function openLinkPopup(ctx, tr, anchor) {
  closeLinkPopup();
  const rowIdx = parseInt(tr.dataset.evRow, 10);
  if (!Number.isFinite(rowIdx)) return;
  const el = document.createElement('div');
  el.className = 'pev-link-popup';
  const search = document.createElement('input');
  search.type = 'text';
  search.className = 'pev-filter-input pev-link-search';
  search.placeholder = t('events.link.searchPlaceholder');
  search.addEventListener('input', () => renderLinkPopupList(search.value));
  search.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      closeLinkPopup();
    }
  });
  el.appendChild(search);
  const list = document.createElement('div');
  list.className = 'pev-link-list';
  el.appendChild(list);
  document.body.appendChild(el);
  const rect = anchor.getBoundingClientRect();
  el.style.left = `${Math.min(rect.left, window.innerWidth - el.offsetWidth - 12)}px`;
  el.style.top = `${Math.min(rect.bottom + 4, window.innerHeight - el.offsetHeight - 12)}px`;
  linkPopup = { el, ctx, rowIdx };
  document.addEventListener('mousedown', onLinkPopupDocMousedown, true);
  renderLinkPopupList('');
  search.focus();
}

// --- Verknüpfungen nach dem Vorbild (4T-003290) -----------------------------------------
// Ohne Schalter 9: unter dem Zeitpunkt getrennte Zahlen, ein Klick darauf
// öffnet die Liste mit dem Sprung zum Eintrag; in der Bearbeitungszeile
// öffnen vier Knöpfe die Dialoge «festlegen» und «pflegen». Die Fenster baut
// events-link-dialogs.js, hier liegen Daten und Schreibwege beider Welten.

const RICHTUNG = {
  predecessor: {
    field: 'predecessors',
    other: 'successors',
    tip: 'events.link.tipPredecessors',
    add: 'events.link.addPredecessor',
    manage: 'events.link.managePredecessors',
  },
  successor: {
    field: 'successors',
    other: 'predecessors',
    tip: 'events.link.tipSuccessors',
    add: 'events.link.addSuccessor',
    manage: 'events.link.manageSuccessors',
  },
};

// Einträge in der Anzeige-Fassung, also ohne private Kommentare: der Stand,
// aus dem die Tabelle gebaut ist und auf den sich ihre Zeilen-Nummern
// beziehen. Was ein Fenster der Verknüpfungen zeigt, kommt von hier und nie
// aus dem rohen Rumpf (Bedrohungsmodell der Architektur, Zeile «Private
// Kommentare»). Die Aggregation hat nur den einen Stand, den auch ihre
// Tabelle zeigt.
function shownEntriesFor(ctx) {
  if (ctx.aggregation) return linkEntriesFor(ctx);
  const fence = locateFence(ctx);
  return fence ? parsePerspectiveEvents(anzeigeRumpf(fence.body)).entries : null;
}

// Anzeige-Fassung zu einem Eintrag des rohen Arbeitsstands. Die Bereinigung
// ist zeilentreu, zugeordnet wird deshalb über die Zeile des Eintrags. Ein
// Eintrag, den ein Kommentar ganz verbirgt, hat keine Anzeige-Fassung (null).
function shownBy(ctx) {
  if (ctx.aggregation) return (entry) => entry;
  const byLine = new Map((shownEntriesFor(ctx) || []).map((entry) => [entry.line, entry]));
  return (entry) => byLine.get(entry.line) || null;
}

// Bezüge eines Eintrags in einer Richtung, aufgelöst gegen den Bestand
// (Kennung im eingebetteten Bestand, Datei-Name in der Aggregation); ein
// unauflösbarer Bezug ist verwaist. Zeitpunkt und Text kommen aus der
// Anzeige-Fassung (`shown`); ein Ziel ohne Anzeige-Fassung steht wie ein
// verwaister Bezug da, sein Text erscheint nicht.
function linkItems(entries, rowIdx, kind, shown = (entry) => entry) {
  return (entries[rowIdx][RICHTUNG[kind].field] || []).map((ref) => {
    const index = resolveEventRef(entries, ref);
    const target = entries[index];
    const sicht = target ? shown(target) : null;
    if (!sicht) return { ref, index: -1, broken: true };
    return { ref, index, broken: false, date: sicht.date, end: sicht.end, text: sicht.text };
  });
}

// Arbeitsstand eines Dialog-Ablaufs: im eingebetteten Bestand frisch aus dem
// Dokument, in der Aggregation eine Kopie. Der Aggregations-Zustand selbst
// wird nie verändert, sonst erkennte sein Abgleich die Änderung nicht mehr.
// Die Kopie gilt weiter, bis die Aggregation einen neuen Stand geliefert hat;
// so sieht ein gleich danach geöffneter Dialog die eben geschriebene
// Verknüpfung, obwohl der Index sie noch nicht kennt.
const aggWork = new WeakMap(); // Container -> { base, entries }

function workingEntries(ctx) {
  const entries = linkEntriesFor(ctx);
  if (!entries || !ctx.aggregation) return entries;
  const held = aggWork.get(ctx.container);
  if (held && held.base === entries) return held.entries;
  const copy = entries.map((e) => ({
    ...e,
    predecessors: [...(e.predecessors || [])],
    successors: [...(e.successors || [])],
  }));
  aggWork.set(ctx.container, { base: entries, entries: copy });
  return copy;
}

function sameName(a, b) {
  return String(a).toLowerCase() === String(b).toLowerCase();
}

// Eingebetteter Bestand: eine Änderung, ein Schreiben, ein Rückgängig-Schritt.
// Das Schreiben zeichnet den Block neu; die offene Bearbeitungszeile wird
// vorher aufgenommen und am neuen Block mit ihren Eingaben wieder geöffnet.
function changeLinksArt1(flow, mutate) {
  const fence = locateFence(flow.ctx);
  if (!fence) {
    abortWithHint();
    return false;
  }
  const model = schreibModell(fence.body);
  if (!mutate(model.entries)) return false;
  const root = blockRoot(flow.ctx);
  const held = holdRowEdit();
  const written = writeBody(flow.ctx, fence, model);
  const next = relocateContext(flow.ctx, root, fence.openLine);
  if (next) flow.ctx = next;
  // Der Neuaufbau hat Filter und Sortierung ohne offene Bearbeitung angewandt;
  // verbirgt der Filter die bearbeitete Zeile, stünde sie nach dem Wiederöffnen
  // unsichtbar da und sperrte den Block. Der Abgleich danach zeigt sie wieder
  // (wie beim Öffnen aus der Übersicht).
  if (next && held && resumeRowEdit(next, held)) applyEventsViewState(next);
  if (!written) {
    abortWithHint();
    return false;
  }
  // Frisch aus dem Dokument: Das Schreiben kann Zeilen verschoben haben, und
  // die Anzeige-Fassung wird über die Dokument-Zeile zugeordnet.
  const neu = locateFence(flow.ctx);
  flow.entries = neu ? schreibModell(neu.body).entries : model.entries;
  return true;
}

// Aggregation: erst die eigene Datei, bei Erfolg die Gegenseite; danach
// gleicht die Aggregation ab. Die Bearbeitungszeile bleibt dabei stehen.
async function addLinkArt2(flow, otherIdx) {
  const { field, other } = RICHTUNG[flow.kind];
  const a = flow.entries[flow.rowIdx];
  const b = flow.entries[otherIdx];
  if (!a || !b || !a.source || !b.source || otherIdx === flow.rowIdx) return false;
  if (a[field].some((n) => sameName(n, b.source.name))) return false;
  const mine = [...a[field], b.source.name];
  if (!(await writeSourceFields(a.source, { [`event-${field}`]: mine }))) return false;
  a[field] = mine;
  if (!b[other].some((n) => sameName(n, a.source.name))) {
    const theirs = [...b[other], a.source.name];
    if (await writeSourceFields(b.source, { [`event-${other}`]: theirs })) b[other] = theirs;
  }
  refreshVisibleEventsAggregations();
  return true;
}

async function removeLinkArt2(flow, ref) {
  const { field, other } = RICHTUNG[flow.kind];
  const a = flow.entries[flow.rowIdx];
  if (!a || !a.source) return false;
  const mine = a[field].filter((n) => n !== ref);
  if (mine.length === a[field].length) return false;
  const b = flow.entries[resolveEventRef(flow.entries, ref)];
  const okA = await writeSourceFields(a.source, {
    [`event-${field}`]: mine.length > 0 ? mine : null,
  });
  if (!okA) return false;
  a[field] = mine;
  if (b && b.source) {
    const theirs = b[other].filter((n) => !sameName(n, a.source.name));
    const okB =
      theirs.length !== b[other].length &&
      (await writeSourceFields(b.source, {
        [`event-${other}`]: theirs.length > 0 ? theirs : null,
      }));
    if (okB) b[other] = theirs;
  }
  refreshVisibleEventsAggregations();
  return true;
}

async function addLink(flow, otherIdx) {
  const ok = flow.ctx.aggregation
    ? await addLinkArt2(flow, otherIdx)
    : changeLinksArt1(flow, (entries) => addEventLink(entries, flow.rowIdx, otherIdx, flow.kind));
  if (ok) setRowEditLinkCounts(flow.entries[flow.rowIdx]);
  return ok;
}

async function removeLink(flow, ref) {
  const ok = flow.ctx.aggregation
    ? await removeLinkArt2(flow, ref)
    : changeLinksArt1(flow, (entries) => removeEventLink(entries, flow.rowIdx, flow.kind, ref));
  if (ok) setRowEditLinkCounts(flow.entries[flow.rowIdx]);
  return ok;
}

// Dialog «festlegen»: alle Einträge außer dem eigenen und den in dieser
// Richtung schon verknüpften. Gezeigt wird die Anzeige-Fassung; ein Eintrag,
// den ein privater Kommentar ganz verbirgt, steht nicht zur Wahl.
function openAddDialog(flow) {
  const linked = new Set(linkItems(flow.entries, flow.rowIdx, flow.kind).map((l) => l.index));
  const shown = shownBy(flow.ctx);
  const candidates = [];
  flow.entries.forEach((e, i) => {
    if (i === flow.rowIdx || linked.has(i)) return;
    const sicht = shown(e);
    if (!sicht) return;
    candidates.push({ key: String(i), date: sicht.date, end: sicht.end, text: sicht.text });
  });
  openLinkAddDialog({
    title: t(RICHTUNG[flow.kind].add),
    candidates,
    onAdd: (key) => addLink(flow, parseInt(key, 10)),
  });
}

function openManageDialog(flow) {
  openLinkManageDialog({
    title: (n) => t(RICHTUNG[flow.kind].manage).replace('{n}', String(n)),
    items: linkItems(flow.entries, flow.rowIdx, flow.kind, shownBy(flow.ctx)),
    onRemove: (ref) => removeLink(flow, ref),
  });
}

// Einer der vier Knöpfe der Bearbeitungszeile.
function openLinkEdit(ctx, tr, btn) {
  const rowIdx = rowOf(ctx, parseInt(tr.dataset.evRow, 10));
  const kind = btn.dataset.evLinkKind;
  const entries = workingEntries(ctx);
  if (!RICHTUNG[kind]) return;
  // Kein Block oder kein Eintrag zur Zeile (4T-003353): melden statt still
  // zurückkehren.
  if (!entries || !entries[rowIdx]) {
    abortWithHint();
    return;
  }
  const flow = { ctx, rowIdx, kind, entries };
  if (btn.dataset.evLinkOp === 'add') openAddDialog(flow);
  else openManageDialog(flow);
}

// Klick auf eine Zahl: Liste der verknüpften Einträge mit dem Sprung. Im
// eingebetteten Bestand springt er zur Tabellen-Zeile, in der Aggregation
// öffnet er die Quell-Datei (wie im bisherigen Auswahlfenster). Die Liste
// öffnet in jedem Kontext, auch in der Lese-Ansicht; sie liest deshalb
// durchgehend die Anzeige-Fassung, wie die Tabelle und ihr Hinweistext.
function openLinkNumber(ctx, tr, btn) {
  const rowIdx = parseInt(tr.dataset.evRow, 10);
  const kind = btn.dataset.evLink;
  const entries = shownEntriesFor(ctx);
  if (!RICHTUNG[kind] || !entries || !entries[rowIdx]) return;
  openLinkList({
    anchor: btn,
    head: t(RICHTUNG[kind].tip),
    jumpTitle: t('events.link.jump'),
    items: linkItems(entries, rowIdx, kind),
    onJump: (item) => {
      // Der Sprung aus dem Ereignis-Block ist ein Dokument-Klick: Gruppe erben.
      if (ctx.aggregation) {
        void openInPane(ctx.paneIdx, [entries[item.index].source.path], { inheritGroup: true });
      } else jumpToTableRow(ctx, item.index);
    },
  });
}

/**
 * Verteilt den Klick auf ein Verknüpfungs-Element des Blocks: die vier Knöpfe
 * der Bearbeitungszeile (nur im editierbaren Kontext), die Zahl unter dem
 * Zeitpunkt und, mit Schalter 9, Ketten-Zeichen und 🔗 des bisherigen
 * Auswahlfensters. Zahl und Auswahlfenster ruhen, solange eine Zeile
 * bearbeitet wird.
 *
 * @param {object} ctx Kontext des Blocks (resolveContext).
 * @param {Element} btn Das angeklickte Element.
 */
export function handleLinkClick(ctx, btn) {
  const tr = btn.closest('tr[data-ev-row]');
  if (!tr) return;
  if (btn.classList.contains('pev-link-edit')) {
    if (ctx.editable) openLinkEdit(ctx, tr, btn);
    return;
  }
  if (getActiveRowEdit()) return;
  closeLinkDialog();
  if (btn.classList.contains('pev-link-num')) openLinkNumber(ctx, tr, btn);
  else openLinkPopup(ctx, tr, btn);
}
