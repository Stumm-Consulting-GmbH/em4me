// Interaktion des Live-Modus: Klick-Pfade (Links, Fussnoten, Aufgaben-Kästchen,
// Treffer der Abfrage-Widgets), Hover-Tooltips und die Rebuild-Auslöser an
// document.
// 4T-000982 (Epic 3E-000196): aus live-widgets.js herausgelöst. Das Modul trägt
// Seiteneffekte: die vier document-Listener registrieren sich beim Laden. Es
// muss deshalb im Import-Graph erreichbar bleiben (live-widgets.js zieht es
// über livePreviewExtensions), sonst fallen Sprach- und Einstellungs-Refreshes
// des Live-Modus still aus.
'use strict';

import { EditorState } from '@codemirror/state';
import { EditorView, hoverTooltip } from '@codemirror/view';

import { state } from '../app/app-state.js';
import { paneEditors } from '../editor/editor.js';
import { activatePane, openInPane, weiseTextLueckeAb } from '../tabs/tabs.js';
// 4T-002040 (Epic 3E-000258): Datensatz-Treffer und -Verweise öffnen die Maske.
import { openRecordHit, recordHitOf } from '../query/record-hit-click.js';
// 4T-000409 (Epic 3E-000077): scrollToAnchorAfterOpen/normalizedAnchorId fuer den
// Anker-Sprung der Block-Treffer der Perspective-Abfrage.
import {
  findHeadingLineForSlug,
  holeSprungNach,
  normalizedAnchorId,
  scrollEditorToLine,
  scrollToAnchorAfterOpen,
  scrollToLineAfterOpen,
} from '../views/anchor-navigation.js';
import { activateLink } from '../views/link-navigation.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
// 4T-002642 (Epic 3E-000397): Der Sprung über den Inhaltsverzeichnis-Block legt
// einen Eintrag im Verlauf «Zurück» und «Vor» an, wie in der Lese-Ansicht.
import { merkeSprung } from '../views/navigation-verlauf-bedienung.js';
// 4T-000504 (Epic 3E-000096): Rueckschreib-Aktionen der Task-Abfrage-Treffer
// (Status-Toggle, Verschieben, Bearbeiten) — zentraler Klick-Dispatch.
import { handleTaskQueryAction } from '../task-query-actions.js';
// 4T-000204: Toggling-Kette des Aufgaben-Status (task-states.js ist zyklenfrei:
// importiert nur api/i18n/shared).
import { performStatusToggle } from '../task-states.js';
import { liveRebuildEffect } from './live-shared.js';
// 4T-002558 (Epic 3E-000390): Überschriften für den Sprung aus dem Verzeichnis.
import { tocUeberschriften } from './live-toc.js';
import { dokumentDefinitionen } from './live-definitionen.js';
import { findFootnoteDefinitionRange, findFootnoteDefinitionText } from './live-scans.js';

// 4T-000087: i18n-Refresh-Hook. Wenn die App-Sprache zur Laufzeit umgeschaltet
// wird, dispatcht der Sprach-Wechsel-Handler ein 'i18n-language-changed'-
// Event auf document. Wir loesen dann fuer jeden offenen Editor einen
// Live-Plugin-Re-Build aus, damit Callout-Default-Titel-Widgets mit dem
// neuen Sprach-Stand gebaut werden. Listener wird auf Modul-Ebene einmalig
// registriert; paneEditors wird zur Event-Zeit ausgelesen.
document.addEventListener('i18n-language-changed', () => {
  for (const view of paneEditors) {
    if (!view) continue;
    view.dispatch({ effects: liveRebuildEffect.of(null) });
  }
});

// 4T-000204: Task-Status-Aenderungen (Settings-Apply oder Multi-Window-
// Broadcast) bauen die Live-Decorations ebenfalls neu — Marker-Pattern
// und State-Decos haengen am aktiven Set.
document.addEventListener('scg:taskstates-changed', () => {
  for (const view of paneEditors) {
    if (!view) continue;
    view.dispatch({ effects: liveRebuildEffect.of(null) });
  }
});

// 4T-000498 (Epic 3E-000090): Aufgaben-Konfigurations-Aenderungen (Global
// Filter, Ausblende-Option, Labels) bauen die Live-Decorations ebenfalls
// neu — Badges und Filter-Ausblendung haengen daran (Muster taskStates).
document.addEventListener('scg:tasks-changed', () => {
  for (const view of paneEditors) {
    if (!view) continue;
    view.dispatch({ effects: liveRebuildEffect.of(null) });
  }
});

// 4T-000471 (Epic 3E-000087): Nummerierungs-Aenderungen (Settings-Apply oder
// Multi-Window-Broadcast) bauen die Live-Decorations neu — Nummer-Widgets und
// Marker-Ausblendung haengen am aktiven Zustand (Muster taskStates).
document.addEventListener('scg:heading-numbering-changed', () => {
  for (const view of paneEditors) {
    if (!view) continue;
    view.dispatch({ effects: liveRebuildEffect.of(null) });
  }
});

// 4T-003294 (Epic 3E-000504): Schalter «Bisheriges Verhalten» der Ereignisse
// bauen die Ereignis-Widgets neu; ihr Stand steht im Schlüssel des Widgets
// (live-block-field.js), sonst bliebe das alte Bild stehen.
document.addEventListener('scg:events-legacy-changed', () => {
  for (const view of paneEditors) {
    if (!view) continue;
    view.dispatch({ effects: liveRebuildEffect.of(null) });
  }
});

// 4T-000409 (Epic 3E-000077): Klick-Pfad der Abfrage-Treffer INNERHALB der Live-
// Block-Widgets. MarkdownBlockWidget.ignoreEvent() laesst CodeMirror alle
// Events aus dem Widget ignorieren — der fm-Zweig des livePreviewClickHandler
// unten feuert dort nie (eventBelongsToEditor prueft widget.ignoreEvent).
// Wie beim FrontmatterBlockWidget und beim Datatable-Editor bindet daher das
// Widget selbst den Listener auf seinem Container (Aufruf in
// MarkdownBlockWidget._enhance, live-widget-render.js). Block-Treffer tragen
// data-fm-anchor ('^id'); nach dem Oeffnen springt die bestehende Anker-
// Mechanik zum Block.
//
// 4T-003242 (Nachbesserung nach der Abnahme vom 2026-12-21): **Die Kopfzeile der
// Ergebnis-Tabelle führt zum Quelltext der Abfrage.** Aus demselben Grund wie
// oben setzt der Editor bei einem Klick in das Widget nie selbst die
// Schreibmarke; der Block klappte deshalb auf keinen Klick auf, allein auf die
// Pfeiltasten. Die Kopfzeile trägt keinen Treffer und setzt die Marke hier
// selbst, an den Anfang der ersten Zeile der Abfrage (Muster
// live-table-klick.js). Die Tabelle einer Dashboard-Kachel und einer Einbettung
// bleibt außen vor: Ihr Quelltext ist nicht der Block, in dem sie steht.
function abfrageKopfzelle(container, target) {
  const zelle = target.closest('table.perspective-query-table > thead th');
  if (!zelle || !container.contains(zelle)) return null;
  return zelle.closest('.perspective-dashboard, .wiki-embed-md-body') ? null : zelle;
}

function zeigeAbfrageQuelltext(container, event) {
  const editorEl = container.closest('.cm-editor');
  const view = editorEl ? EditorView.findFromDOM(editorEl) : null;
  if (!view) return;
  const { doc } = view.state;
  const zaun = doc.lineAt(view.posAtDOM(container));
  const zeile = zaun.number < doc.lines ? doc.line(zaun.number + 1) : zaun;
  event.preventDefault();
  view.dispatch({ selection: { anchor: zeile.from }, scrollIntoView: true });
  view.focus();
}

export function bindFrontmatterQueryClicks(container) {
  container.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    const tgt = event.target;
    if (!(tgt instanceof Element)) return;
    // 4T-000504 (Epic 3E-000096): Rueckschreib-Aktionen der Task-Treffer laufen
    // auch im Widget ueber den zentralen Dispatch (vor dem Treffer-Link).
    if (handleTaskQueryAction(tgt)) {
      event.preventDefault();
      return;
    }
    // 4T-002040 (Epic 3E-000258, F1 Option A): Datensatz-Treffer und
    // Datensatz-Verweis öffnen die Maske, wie in der Lese-Ansicht
    // (link-navigation.js). Das Verhindern hält den Block geschlossen.
    const recordHit = recordHitOf(tgt);
    if (recordHit) {
      event.preventDefault();
      const recordEditor = container.closest('.cm-editor');
      const recordView = recordEditor ? EditorView.findFromDOM(recordEditor) : null;
      const recordPane = recordView ? paneEditors.indexOf(recordView) : -1;
      if (recordPane >= 0) activatePane(recordPane);
      openRecordHit(recordHit);
      return;
    }
    const fmItem = tgt.closest('[data-fm-path]');
    if (!fmItem || !fmItem.dataset.fmPath) {
      // 4T-003242: Ohne Treffer führt allein die Kopfzeile zum Quelltext.
      if (abfrageKopfzelle(container, tgt)) zeigeAbfrageQuelltext(container, event);
      return;
    }
    const editorEl = container.closest('.cm-editor');
    const view = editorEl ? EditorView.findFromDOM(editorEl) : null;
    const paneIdx = view ? paneEditors.indexOf(view) : -1;
    if (paneIdx < 0) return;
    event.preventDefault();
    const fmAnchor = fmItem.dataset.fmAnchor || '';
    // 4T-000502 (Epic 3E-000096): Task-Treffer springen zur Quell-Zeile.
    const fmLine = parseInt(fmItem.dataset.fmLine || '', 10);
    // 4T-000631 (Epic 3E-000102): Abfrage-Treffer-Klick im Dokument erbt die Gruppe.
    // 4T-002641: Mit Ziel entsteht keine offene Lese-Stelle.
    const zielFolgt = !!fmAnchor || Number.isFinite(fmLine);
    Promise.resolve(
      openInPane(paneIdx, [fmItem.dataset.fmPath], { inheritGroup: true, zielFolgt }),
    ).then((realPane) => {
      if (fmAnchor) scrollToAnchorAfterOpen(realPane, normalizedAnchorId(fmAnchor));
      else if (Number.isFinite(fmLine)) scrollToLineAfterOpen(realPane, fmLine);
    });
  });
}

// 4T-002014 (Epic 3E-000332): Klick-Pfad der Verweise und Schlagworte in den
// Text-Zellen der Datentabelle INNERHALB des Live-Block-Widgets. Aus demselben
// Grund wie bei den Abfrage-Treffern oben erreicht der allgemeine Klick-Pfad
// (livePreviewClickHandler) das Widget nicht; gebunden wird deshalb am
// Container (Aufruf in MarkdownBlockWidget._enhance).
//
// Zwei Zuhörer mit getrennten Aufgaben, nach dem Muster des Zeilen-Zugangs der
// Datensätze: `mousedown` hält allein die Auswahl des Browsers auf, die sonst
// die Schreibmarke in die Fence setzte und den Block zum Quelltext aufklappte,
// bevor der Klick ankommt; `click` folgt dem Verweis über activateLink, wie der
// allgemeine Klick-Pfad es tut. Auf `click` und nicht auf `mousedown` gefolgt
// wird, damit die Eingabetaste auf einem fokussierten Verweis denselben Weg
// nimmt. Den Vorrang vor der Zell-Bearbeitung hält der Zell-Editor selbst
// (perspective-datatable-editor.js, onRootClick). Grids in einer Einbettung
// bleiben außen vor; ihre Verweise beziehen sich auf die eingebettete Datei.
//
// 4T-003266 (Epic 3E-000498): Dieselben zwei Zuhörer gelten für die Verweise in
// den Zellen einer Perspective-Tabelle; der Klick daneben öffnet den Block
// (live-perspective-klick.js). Eine Zelle kann eine Einbettung tragen, deren
// Verweise wie in der Lese-Ansicht gegen die eingebettete Datei gelten. Was
// einen eigenen Klick-Weg hat, bleibt bei ihm: Treffer einer Abfrage und das
// Inhaltsverzeichnis.
const EIGENER_KLICK_WEG = '[data-fm-path], [data-fm-record-id], [data-task-action], .toc-block';

function tabellenVerweis(target) {
  if (!(target instanceof Element)) return null;
  const link = target.closest('a[href]');
  if (!link) return null;
  if (link.closest('.perspective-datatable'))
    return link.closest('td.pdt-cell') && !link.closest('.wiki-embed-md-body') ? link : null;
  return link.closest('table.perspective-table') && !link.closest(EIGENER_KLICK_WEG) ? link : null;
}

export function bindTabellenVerweisKlicks(container) {
  container.addEventListener('mousedown', (event) => {
    if (event.button === 0 && tabellenVerweis(event.target)) event.preventDefault();
  });
  container.addEventListener('click', (event) => {
    if (event.button !== 0) return;
    const link = tabellenVerweis(event.target);
    if (!link) return;
    const editorEl = container.closest('.cm-editor');
    const view = editorEl ? EditorView.findFromDOM(editorEl) : null;
    const paneIdx = view ? paneEditors.indexOf(view) : -1;
    if (paneIdx < 0) return;
    event.preventDefault();
    const basis = link.closest('.wiki-embed-md-body')?.dataset.embedBase || null;
    // 4T-003267: die Roh-Kennung des Ankers reist mit (`data-anker`).
    const istWiki = link.classList.contains('wikilink');
    const anker = link.getAttribute('data-anker');
    if (anker) activateLink(paneIdx, link.getAttribute('href'), istWiki, basis, { anker });
    else activateLink(paneIdx, link.getAttribute('href'), istWiki, basis);
  });
}

// 4T-002558 (Epic 3E-000390): Klick-Pfad der Einträge des Inhaltsverzeichnis-
// Blocks im Live-Widget, nach dem Muster der Datentabellen-Verweise darüber:
// `mousedown` hält die Auswahl auf, die den Block sonst aufklappte, `click`
// springt. Die Zeile sucht der Anker-Weg der Verweise (findHeadingLineForSlug);
// ohne Treffer gilt der Platz des Eintrags in der Liste aller Überschriften
// (data-toc-index). Ein Verzeichnis in einer Einbettung bleibt außen vor, es zeigt fremde Überschriften.
function tocEintrag(target) {
  if (!(target instanceof Element)) return null;
  const link = target.closest('.toc-block a[href]');
  return link && !link.closest('.wiki-embed-md-body') ? link : null;
}

export function bindTocKlicks(container) {
  container.addEventListener('mousedown', (event) => {
    if (event.button === 0 && tocEintrag(event.target)) event.preventDefault();
  });
  container.addEventListener('click', (event) => {
    if (event.button !== 0) return;
    const link = tocEintrag(event.target);
    if (!link) return;
    const editorEl = container.closest('.cm-editor');
    const view = editorEl ? EditorView.findFromDOM(editorEl) : null;
    const paneIdx = view ? paneEditors.indexOf(view) : -1;
    if (paneIdx < 0) return;
    event.preventDefault();
    const index = parseInt(link.dataset.tocIndex || '', 10);
    const anker = (link.getAttribute('href') || '').slice(1);
    // 4T-003247 (Epic 3E-000498): Der Anker entscheidet. Der Platz ist nur der
    // Rückfall ohne Anker (doppelte eigene Kennung), weil Editor-Baum und
    // Pipeline nicht immer gleich viele Überschriften lesen.
    const zeile =
      findHeadingLineForSlug(view, anker) || tocUeberschriften(view.state)[index]?.zeile;
    // 4T-002642: Vor dem Sprung die Stelle eintragen, danach der Besuch mit der
    // Ziel-Zeile; derselbe Sprung zu einer Überschrift wie über den Anker der
    // Lese-Ansicht. Eingehängt hier am Aufrufer, nicht in scrollEditorToLine.
    const springe = (ziel) => {
      merkeSprung(paneIdx, ziel);
      scrollEditorToLine(paneIdx, ziel);
    };
    if (zeile) {
      springe(zeile);
      return;
    }
    // 4T-003195: Der Baum war an der Zeitgrenze des Sprungs noch unfertig; die
    // Zeile wird nach dem Zerlegen des Rests gesucht.
    holeSprungNach(paneIdx, () => {
      const spaet = findHeadingLineForSlug(view, anker);
      if (spaet) springe(spaet);
    });
  });
}

// 4T-002258: Eine Auswahl des Browsers INNERHALB eines Block-Widgets wird nie
// zur Schreibmarke. `ignoreEvent()` der Widgets hält den Editor nur von ihren
// Ereignissen fern, nicht von seinem Mutations-Beobachter: Ändert ein Widget
// sein DOM (die Datentabelle beim Sortieren), liest der Editor eine Auswahl,
// die ein Klick in das Widget hinterlassen hat (Zelle mit Fokus), als neue
// Schreibmarke, setzt sie auf den Rand des Blocks (Nutzer-Ereignis `select`)
// und der Block klappt zum Quelltext auf. Verworfen wird genau diese aus dem
// DOM gelesene Marke: Sie liegt dort, wohin die Browser-Auswahl im Widget
// abgebildet wird. Befehle, Pfeiltasten und eigene Klick-Wege bleiben
// unberührt, weil sie ihr Ziel selbst setzen. Die leere Ersatz-Transaktion
// lässt den Editor seine eigene Auswahl ins DOM zurückschreiben.
export const liveWidgetAuswahlFilter = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.docChanged || !tr.isUserEvent('select')) return tr;
  if (tr.isUserEvent('select.pointer')) return tr;
  const sel = document.getSelection();
  const knoten = sel && sel.rangeCount ? sel.anchorNode : null;
  const el = knoten && (knoten.nodeType === 1 ? knoten : knoten.parentElement);
  const block = el && el.closest('.cm-live-block');
  const editorEl = block && block.closest('.cm-editor');
  const view = editorEl ? EditorView.findFromDOM(editorEl) : null;
  if (!view || view.state !== tr.startState) return tr;
  const stelle = view.posAtDOM(knoten, sel.anchorOffset);
  return tr.newSelection.main.head === stelle ? {} : tr;
});

// 4T-000082: Klick-Handler fuer Live-Modus-Links und Footnote-Verweise.
// Aktiv nur wenn das Live-Compartment den Plugin-Stack enthaelt; wird mit
// dem Plugin zusammen ein-/ausgeschaltet.
//
// **Wichtig: mousedown statt click.** CodeMirror setzt die Cursor-Position
// bereits beim mousedown-Event; ein click-Handler waere zu spaet (der
// Cursor sitzt dann schon im Link-Text statt am Klick-Ziel). Wir filtern
// auf Linksklick (event.button === 0), damit Rechts- und Mittelklick fuer
// Kontextmenue bzw. Browser-Default reserviert bleiben.
export const livePreviewClickHandler = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (event.button !== 0) return false;
    const tgt = event.target;
    if (!(tgt instanceof Element)) return false;
    // 4T-000409 (Epic 3E-000077): Der fruehere [data-fm-path]-Zweig (4T-000355) ist
    // hierher nie durchgedrungen — Abfrage-Treffer liegen im Live-Modus stets
    // in einem Block-Widget mit ignoreEvent() -> true, dessen Events CodeMirror
    // gar nicht erst an diese Handler gibt. Der Klick-Pfad laeuft jetzt ueber
    // bindFrontmatterQueryClicks (oben) direkt am Widget-Container.
    const linkEl = tgt.closest('[data-live-link-href]');
    // 4T-003253: Ein leeres Ziel führt nirgendhin; der Klick setzt die Marke.
    if (linkEl && linkEl.getAttribute('data-live-link-href')) {
      const href = linkEl.getAttribute('data-live-link-href');
      const isWiki = linkEl.getAttribute('data-live-link-wikilink') === 'true';
      const paneIdx = paneEditors.indexOf(view);
      if (paneIdx < 0) return false;
      event.preventDefault();
      // activateLink ist async, wir warten nicht — Handler darf synchron
      // true zurueckgeben, damit CodeMirror den Default-mousedown ueberspringt.
      // 4T-003267: die Roh-Kennung des Ankers reist mit (`data-anker`).
      const anker = linkEl.getAttribute('data-anker');
      if (anker) activateLink(paneIdx, href, isWiki, null, { anker });
      else activateLink(paneIdx, href, isWiki);
      return true;
    }
    const refEl = tgt.closest('[data-live-footnote-id]');
    if (refEl) {
      const id = refEl.getAttribute('data-live-footnote-id');
      const range = findFootnoteDefinitionRange(view.state.doc, id);
      if (!range) return false;
      event.preventDefault();
      view.dispatch({
        effects: EditorView.scrollIntoView(range.from, { y: 'center' }),
        selection: { anchor: range.from },
      });
      return true;
    }
    // 4T-000487 (Epic 3E-000091): Der Klick-Pfad der Datums-/Uhrzeit-Werte
    // haengt am dateValuePlugin (date-picker.js, Basis-Extension) und
    // gilt damit auch im Quelltext-Modus.
    // 4T-000083: Task-Box-Toggle im Live-Modus. Klick auf das gerenderte
    // Checkbox-Symbol (Mark-Decoration mit data-live-task-from) toggelt
    // den Marker `[ ]` <-> `[x]` im Doc. Aktive Cursor-Zeile zeigt die
    // rohe Quelle ohne Marker-Decoration — dort kein Toggle-Klick, normale
    // Cursor-Setzung greift.
    const taskEl = tgt.closest('[data-live-task-from]');
    if (taskEl) {
      // 4T-000213 (Epic 3E-000042): im read-only Handbuch-Tab bleibt der
      // Task-Klick inert — der dispatch unten wuerde das Doc trotz
      // EditorState.readOnly aendern (programmatische Dispatches sind
      // davon nicht blockiert).
      const guardPaneIdx = paneEditors.indexOf(view);
      const guardPane = guardPaneIdx >= 0 ? state.panes[guardPaneIdx] : null;
      const guardTab =
        guardPane && guardPane.activeIndex >= 0 ? guardPane.tabs[guardPane.activeIndex] : null;
      if (guardTab && guardTab.manualPage) return false;
      if (weiseTextLueckeAb(guardTab)) return false; // 4T-003450
      const fromStr = taskEl.getAttribute('data-live-task-from');
      const from = parseInt(fromStr, 10);
      if (Number.isNaN(from) || from < 0 || from > view.state.doc.length) return false;
      // 4T-000497: der Klick folgt der konfigurierten Toggling-Kette —
      // gemeinsame Funktion mit dem Render-Toggle (views.js), inklusive
      // der Undo-Haertung aus 4T-000484 (userEvent-Annotation). Die Zeile
      // wird frisch gelesen; eine veraltete Decoration toggelt damit den
      // aktuellen Zeilen-Stand oder gar nichts.
      const toggled = performStatusToggle(view, view.state.doc.lineAt(from).number);
      if (!toggled) return false;
      event.preventDefault();
      return true;
    }
    return false;
  },
});

// 4T-000082: Hover-Tooltip fuer Footnote-Verweise. Zeigt die Definition aus
// dem Doc-Body als kleinen Tooltip; nutzt CodeMirrors hoverTooltip-API
// (gleiche Infrastruktur wie der Linter-Tooltip aus 4T-000020).
// 4T-003251: Gesucht wird die Fußnote an der Stelle, nicht das Element; eine
// ersetzte Stelle hat im Editor kein eigenes. Auf der Zeile der Schreibmarke
// steht der Quelltext und damit kein Hinweis.
export const liveFootnoteHoverTooltip = hoverTooltip((view, pos, side) => {
  if (!isExtensionActive('footnotes')) return null;
  const verweis = dokumentDefinitionen(view.state).fussnoten.find(
    ({ from, to }) =>
      (from < pos || (from === pos && side > 0)) && (pos < to || (pos === to && side < 0)),
  );
  if (!verweis) return null;
  const zeile = view.state.doc.lineAt(verweis.from);
  if (view.state.selection.ranges.some((r) => r.from <= zeile.to && r.to >= zeile.from))
    return null;
  const defText = verweis.inhalt ?? findFootnoteDefinitionText(view.state.doc, verweis.id);
  if (!defText) return null;
  return {
    pos,
    create() {
      const dom = document.createElement('div');
      dom.className = 'cm-live-footnote-tooltip';
      dom.textContent = defText;
      return { dom };
    },
  };
});

// 4T-000197: Hover-Tooltip fuer Abbreviation-Vorkommen. Zeigt den Langtext
// aus der Definitionszeile; gleiche Infrastruktur wie der Footnote-
// Tooltip (data-Attribut der Mark-Decoration traegt den Text bereits).
export const liveAbbrHoverTooltip = hoverTooltip((view, pos) => {
  const domAt = view.domAtPos(pos);
  let el = domAt && domAt.node;
  if (el && el.nodeType === 3) el = el.parentElement;
  if (!(el instanceof Element)) return null;
  const abbrEl = el.closest('[data-live-abbr-title]');
  if (!abbrEl) return null;
  const title = abbrEl.getAttribute('data-live-abbr-title');
  if (!title) return null;
  return {
    pos,
    create() {
      const dom = document.createElement('div');
      dom.className = 'cm-live-footnote-tooltip';
      dom.textContent = title;
      return { dom };
    },
  };
});
