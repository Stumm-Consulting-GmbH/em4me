// --- Pane-Rendering, Render-Skip-Cache und Auto-Reload -----------------------
// 4T-000989 (Epic 3E-000196): aus views.js in den Ordner views/ ausgezogen.
// Baut den Inhalt einer Pane auf (Render-DOM, System-Seiten, Zoom, Scroll-
// Wiederherstellung), haelt den Render-Skip-Cache und zieht den Bestand nach,
// wenn eine Datei von aussen wechselt oder verschwindet.
'use strict';

import { api } from '../app/api.js';
import { uebernimmLeseZustand } from '../app/teil-zustand.js';
import {
  applyZoomToPane,
  getPaneEls,
  outerSplitter,
  paneRoots,
  state,
  withDialog,
} from '../app/app-state.js';
import {
  clearIndexOverlayFor,
  flushIndexOverlay,
  paneEditors,
  syncEditorForPane,
  updateWindowTitle,
} from '../editor/editor.js';
import { applyRenderPipeline, applyTeilbaumSchritte } from '../render-mermaid.js';
// 4T-000277 (Epic 3E-000049): System-Seiten (Einstellungen) montieren ihr DOM
// statt Editor/Render-Pane; Zyklus laufzeit-unkritisch (Muster manual.js).
import { renderSystemPane } from '../app/system-pages.js';
import { refreshSearchIfVisible } from '../search/search.js';
// 4T-000531 (Epic 3E-000088): Panel-Registry fuer die generische Sichtbarkeits-
// Anwendung in applyAllLayouts (statt hartkodierter apply-Liste).
import { sidebarPanels } from '../sidebar-layout.js';
import { openInPane, syncToolbarToActiveTab, updateActivePaneClasses } from '../tabs/tabs.js';
// 4T-000991 (Epic 3E-000196): Existenz-Hinweis des Lesezeichen-Baums.
import { noteBookmarkFileExistence } from '../bookmarks/bookmarks-tree.js';
import { renderProperties } from '../properties/properties-fields.js';
// 4T-002404 (Epic 3E-000266): Befunde einer Karteikarte gelten für den Stand,
// den die Sitzung gespeichert hat; ein Neuladen verwirft sie.
import { verwirfKarteiBefunde } from '../database/karteikarte-befunde.js';
// 4T-002407 (Epic 3E-000266, S4): Die Sichten einer Karteikarte bekommen ihre
// Umgebung von hier (Registrierung am Modul-Ende), weil das Modul selbst weder
// die Pipeline noch den Zustand importieren darf (Begründung dort).
import { initKarteikartenSichten } from '../database/karteikarte-sichten.js';
// Nacharbeit 4T-002534: die Meldung ungespeicherter Stände vor einem Schema-Auftrag.
import { initFelderAbschnitt } from '../database/felder-abschnitt.js';
import { setzePufferMeldung } from '../database/unsaved-buffers.js';
import { activeTabOfPane } from './pane-lookup.js';
import { renderTags } from '../editor/autocomplete-help.js';
// 4T-002251: Freigabe verwaister Sperren der Listen-Maske beim Neuzeichnen.
import { raeumeListenAuf } from '../query/frontmatter-query-view.js';

import { renderTabbar } from './tabbar.js';
// 4T-000989: Laufzeit-Zyklus pane-render <-> views (Kern). applyAllLayouts ruft
// den Empty-State, der Kern ruft renderPaneContent; beide Richtungen sind
// reine Funktionsaufrufe zur Laufzeit (Muster der dokumentierten
// Modularisierungs-Zyklen views <-> editor, history-status, templates).
import { updateEmptyState } from './views.js';
import { SYSTEM_VIEW_CLASS, applyContentViewClass } from './view-modes.js';
import { raeumePraesentationAuf } from '../presentation/presentation-pane.js';
// 4T-002641 (Epic 3E-000397): Lese-Position beim Verlassen und nach dem Bildlauf.
import {
  notiereAnzeige,
  planeMerkenNachRuhe,
  stelleOffeneHer,
  verlasseAnzeige,
  zeigtEditor,
  zeigtGerendert,
} from './lese-position.js';

// 4T-000179: Dieses Laufzeit-Flag wird ausschliesslich hier geschrieben und
// bleibt deshalb modul-privat; ueber die Modul-Grenze fuehrt kein
// beschreibbarer Export (Entwicklungsrichtlinien).
let suppressScrollSave = false;

// R4-12 (4T-000180): Render-Skip-Cache pro Pane. Merkt sich, fuer welchen
// Stand (content-Referenz, Pfad, Sprache, Theme) das Render-DOM der Pane
// zuletzt aufgebaut wurde. renderPaneContent ueberspringt den teuren
// markdown-it-Voll-Parse samt Nachverarbeitung, wenn der Stand unveraendert
// ist — das entkoppelt die applyAllLayouts-Kaskade (Tab-Wechsel in Pane 0
// rendert nicht laenger auch Pane 1 neu, Mermaid-Flackern entfaellt).
// Sprache und Theme gehoeren in den Schluessel, weil applyTranslations
// bzw. die Mermaid-Theme-Farben im DOM stecken.
const paneRenderCache = [null, null];

export function notePaneRendered(paneIdx, tab) {
  paneRenderCache[paneIdx] = {
    content: tab.content,
    path: tab.path || '',
    lang: state.language || '',
    theme: document.documentElement.getAttribute('data-theme') || '',
  };
}

// Invalidierung bei jedem Datei-Schreib-/Reload-Ereignis: eingebettete
// Inhalte (Wiki-Embeds) anderer Dateien koennen sich geaendert haben,
// ohne dass content/path der eigenen Pane sich aendern.
export function invalidatePaneRenderCache() {
  paneRenderCache[0] = null;
  paneRenderCache[1] = null;
}

export function renderPaneContent(paneIdx) {
  const els = getPaneEls(paneIdx);
  const pane = state.panes[paneIdx];
  // 4T-002641: Noch zeigt die Spalte den alten Reiter bzw. die alte Ansicht.
  verlasseAnzeige(paneIdx);

  // Suppress save während wir DOM-Updates machen, die scroll-Events auslösen.
  suppressScrollSave = true;

  // 4T-002162 (Befund der zweiten Abnahme vom 2026-10-10): Zeigt die Spalte
  // keine Praesentation mehr, wird deren Flaeche geleert.
  raeumePraesentationAuf(paneIdx);
  // 4T-002251 (Epic 3E-000262, Festlegung 5): Hat eine Listen-Zeile mit
  // gehaltener Sperre den Baum verlassen, etwa beim Schließen ihres Reiters
  // oder beim Wechsel der Ansicht, wird ihre Sperre frei. Den alten Inhalt
  // tauscht erst der Rest dieser Funktion aus; deshalb zusätzlich nach ihrem
  // Ende, über jeden ihrer Rückkehr-Wege.
  raeumeListenAuf();
  setTimeout(raeumeListenAuf, 0);

  if (!pane || pane.activeIndex < 0) {
    syncEditorForPane(paneIdx);
    els.renderedHtml.innerHTML = '';
    paneRenderCache[paneIdx] = null;
    // 4T-000277: war zuletzt eine System-Seite aktiv, bliebe ihr DOM sonst
    // in der leeren Pane sichtbar stehen.
    // 4T-002162 (Befund vom 2026-10-10): Dasselbe gilt fuer jede Ansichts-
    // Klasse. Blieb etwa `view-presentation` stehen, blieb die Flaeche der
    // Folien sichtbar, waehrend die Leer-Anzeige darueber erschien; ebenso die
    // Flaechen von Mindmap, Canvas und Tafel. Ohne Dokument traegt die Spalte
    // keine Ansichts-Klasse.
    applyContentViewClass(els.content, '');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        suppressScrollSave = false;
      });
    });
    return;
  }

  const tab = pane.tabs[pane.activeIndex];
  syncEditorForPane(paneIdx);

  // 4T-000277: System-Seiten (Einstellungen) montieren ihr eigenes DOM in
  // .pane-system; Editor und Render-Pane sind per view-system-Klasse
  // versteckt. Render-DOM und Skip-Cache werden geleert, damit die Suche
  // keine Treffer im unsichtbaren Alt-Inhalt des vorherigen Tabs findet.
  if (tab.systemPage) {
    els.renderedHtml.innerHTML = '';
    paneRenderCache[paneIdx] = null;
    applyContentViewClass(els.content, SYSTEM_VIEW_CLASS);
    renderSystemPane(paneIdx, tab);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        suppressScrollSave = false;
      });
    });
    return;
  }
  els.content.classList.remove('view-system');

  const cached = paneRenderCache[paneIdx];
  const canSkip =
    !!cached &&
    cached.content === tab.content &&
    cached.path === (tab.path || '') &&
    cached.lang === (state.language || '') &&
    cached.theme === (document.documentElement.getAttribute('data-theme') || '');
  if (!canSkip) {
    els.renderedHtml.innerHTML = api.renderMarkdown(tab.content, tab.path, { titelbild: true });
    // R2-13/R5-07 (4T-000179): vereinheitlichte Render-Nachverarbeitung
    // (inkl. Search-Refresh, der hier zuvor fehlte).
    applyRenderPipeline(els.renderedHtml, tab.path);
    notePaneRendered(paneIdx, tab);
  }

  // View-Mode-Klassen auf dem .content-Element setzen (4T-001054: eine Quelle).
  applyContentViewClass(els.content, `view-${tab.viewMode}`);

  // 4T-000017: Zoom des aktiven Tabs auf die Inhalts-Container der Pane
  // anwenden. Tab-Wechsel innerhalb einer Pane wechselt damit den Zoom.
  applyZoomToPane(paneIdx);

  // Scroll-Position wiederherstellen — und erst danach den Save wieder freigeben.
  requestAnimationFrame(() => {
    const view = paneEditors[paneIdx];
    // 4T-002783: Ein Sprung an eine Zeile in diesem Bild geht der gemerkten
    // Lage vor (`placeCursorAtLine`).
    if (view && !tab.sprungImEditor) view.scrollDOM.scrollTop = tab.scrollSrc || 0;
    els.renderedEl.scrollTop = tab.scrollRen || 0;
    // 4T-002641: Ein neu geöffneter Reiter erscheint gleich an seiner Lese-Stelle.
    stelleOffeneHer(paneIdx);
    // Der Editor war unter einem Reiter in «Gerendert» verborgen. Seine
    // Sichtbarkeit meldet ihm der Browser zeitversetzt, und bis dahin übergeht
    // er den Bildlauf: Er zeichnet die Zeilen der alten Lage, die Fläche bleibt
    // leer, bis der Anwender rollt. Die ausdrückliche Vermessung wirkt
    // unabhängig von dieser Meldung (Abnahme 3E-000493/001).
    if (view) view.requestMeasure();
    requestAnimationFrame(() => {
      suppressScrollSave = false;
      notiereAnzeige(paneIdx);
      // Suche nach DOM-Wechsel neu ausfuehren (Tab-/View-Wechsel, Reload).
      if (paneIdx === state.activePaneIndex) refreshSearchIfVisible();
    });
  });
}

export function renderAllPanes() {
  for (let i = 0; i < state.panes.length; i++) {
    renderTabbar(i);
    renderPaneContent(i);
  }
}

export function applyAllLayouts() {
  const split = state.panes.length === 2;
  paneRoots[1].hidden = !split;
  outerSplitter.hidden = !split;
  if (!split) {
    paneRoots[0].style.flex = '1 1 0';
    paneRoots[1].style.flex = '';
  }

  updateActivePaneClasses();
  syncToolbarToActiveTab();
  renderAllPanes();
  updateEmptyState();
  // 4T-000014: Panel-Sichtbarkeit pro Pane anwenden (versteckt -> sichtbar
  // oder umgekehrt; Inhalte werden bei sichtbarer Sidebar gerendert).
  // 4T-000531 (Epic 3E-000088): generisch ueber die Panel-Registry statt einer
  // hartkodierten apply-Liste — die kannte nur die sieben aelteren Panels;
  // ein als sichtbar persistiertes Kalender-, Block-Eigenschaften-, Datei-
  // Graph-, Bereichs- oder Unterseiten-Panel blieb nach dem Start verborgen,
  // bis sein Toggle einmal feuerte (PO-Auftrag aus der 0.59.0-Iteration).
  for (let i = 0; i < state.panes.length; i++) {
    for (const def of sidebarPanels()) {
      if (typeof def.applyVisibility === 'function') def.applyVisibility(i);
    }
  }
}

export function saveScroll(paneIdx) {
  if (suppressScrollSave) return;
  const els = getPaneEls(paneIdx);
  const pane = state.panes[paneIdx];
  if (!pane || pane.activeIndex < 0) return;
  const tab = pane.tabs[pane.activeIndex];
  const view = paneEditors[paneIdx];
  // 4T-002641: Nur sichtbare Ansichten; eine verborgene liefert 0 und löschte
  // sonst ihren gemerkten Wert.
  if (view && zeigtEditor(tab.viewMode)) tab.scrollSrc = view.scrollDOM.scrollTop;
  if (zeigtGerendert(tab.viewMode)) tab.scrollRen = els.renderedEl.scrollTop;
  planeMerkenNachRuhe(paneIdx);
}

// --- Auto-Reload ------------------------------------------------------------
// opts.alreadyConfirmed (4T-000945): Der Aufrufer hat den Konflikt-Dialog
// bereits gezeigt und die Antwort 'neu laden' erhalten. Ohne diese Angabe
// fragte der Speicher-Weg zweimal dasselbe.
// opts.grund (4T-002891, Epic 3E-000454): Grund der Meldung der
// Datei-Beobachtung; 'anderesFenster' wählt im Konflikt-Dialog den Satz
// «in einem anderen Fenster gespeichert» statt «außerhalb der App geändert».
export async function reloadFile(filePath, opts = {}) {
  const konfliktFrage = { detail: filePath, grund: opts.grund };
  for (let p = 0; p < state.panes.length; p++) {
    const idx = state.panes[p].tabs.findIndex((t) => t.path === filePath);
    if (idx < 0) continue;
    const tab = state.panes[p].tabs[idx];

    try {
      // R4-08 (4T-000170): Inhalt vor dem IO-Roundtrip merken. Tastenschlaege
      // im await-Fenster duerfen nicht stillschweigend ueberschrieben werden.
      const contentBeforeRead = tab.content;
      let data = await api.readFile(filePath);
      // W-01 (4T-000309): {ok,error}-Vertrag — Lesefehler ueber den vorhandenen
      // catch (markFileMissing) statt frueherer IPC-Exception.
      if (!data || !data.ok) throw new Error((data && data.error) || 'read failed');
      // 4T-003185: Ein Ausgang ohne Neuladen lässt den Reiter, wie er ist. Die
      // Datei ist aber gelesen, also vorhanden: Ein Reiter, der als fehlend
      // gekennzeichnet war, verliert das Kennzeichen auch auf diesem Weg.
      const bleibt = () => {
        if (!tab.missing) return;
        tab.missing = false;
        invalidatePaneRenderCache();
        noteBookmarkFileExistence(filePath, true);
        renderTabbar(p);
      };
      // 4T-003185: Erst lesen, dann fragen. Vorher kam die Frage, sobald bei
      // einem ungespeicherten Reiter überhaupt eine Meldung eintraf, auch die
      // verspätete zum eigenen Speichern oder zum Schreiben eines Workflows.
      // Eigene Eingaben trägt der Reiter, wenn er ungespeichert ist oder
      // während des Lesens getippt wurde; ein Text, den ein überlappendes
      // Neuladen eingesetzt hat, zählt nicht dazu.
      const eigenes =
        (tab.content !== contentBeforeRead && tab.content !== tab.originalContent) ||
        (tab.dirty && !opts.alreadyConfirmed);
      // Die Datei trägt schon den Text des Reiters: Er gilt als gespeichert.
      const ohneNeuenText = eigenes && tab.content === data.content;
      if (eigenes && !ohneNeuenText) {
        if (!opts.alreadyConfirmed) {
          // Die Datei trägt den geladenen Stand: nichts Fremdes, die Eingaben
          // bleiben. Ein gemerkter fremder Stand («Eigene Version behalten»)
          // ist damit gegenstandslos; es zählt der Inhalt, nicht die Zeit.
          if (data.content === tab.originalContent) {
            tab.foreignOverride = null;
            // Damit ist auch ein Zusammenstoß beim Speichern im Hintergrund
            // erledigt: Es schreibt wieder gegen den geladenen Stand.
            tab.saveConflict = false;
            bleibt();
            continue;
          }
          // Gegen genau diesen fremden Stand ist schon entschieden.
          if (data.content === tab.foreignOverride) {
            bleibt();
            continue;
          }
        }
        // Scheitert die Frage selbst, ist nichts entschieden: Der Reiter bleibt,
        // wie er ist, und die nächste Meldung fragt erneut. Ohne den eigenen
        // Fang landete der Fehler unten und kennzeichnete die Datei als fehlend.
        let choice;
        let frageGescheitert = false;
        let vorLesen;
        do {
          try {
            choice = await withDialog(() => api.confirmConflict(konfliktFrage));
          } catch {
            frageGescheitert = true;
            break;
          }
          if (choice !== 'reload') break;
          // Die Frage kann lange offen stehen. Übernommen wird der Stand der
          // Datei zum Zeitpunkt der Antwort, nicht der vor der Frage gelesene.
          // Wird während dieses Lesens getippt, kommt die Frage erneut, wie in
          // 1.166.1 (Nachtrag vom 2026-12-23 zu 4T-003185).
          vorLesen = tab.content;
          data = await api.readFile(filePath);
          if (!data || !data.ok) throw new Error((data && data.error) || 'read failed');
        } while (tab.content !== vorLesen);
        if (frageGescheitert) {
          bleibt();
          continue;
        }
        if (choice !== 'reload') {
          // 'keepOurs': Buffer behalten. Der externe Stand wird beim naechsten
          // Speichern ueberschrieben; das ist die bewusste Entscheidung.
          //
          // 4T-000945: Sie wird hier festgehalten, und zwar mit dem Stand, GEGEN
          // den entschieden wurde. Das leistet zweierlei: Das Speichern fragt
          // nicht ein zweites Mal dasselbe, und die ueberschriebene fremde
          // Fassung wird dabei trotzdem gesichert. Ohne diesen Merker wuerde
          // die Zusage «die ueberschriebene Fassung bleibt abrufbar» genau im
          // haeufigsten Weg ins Leere gehen, weil die Entscheidung dort faellt
          // und nicht erst beim Speichern.
          tab.foreignOverride = data.content;
          bleibt();
          continue;
        }
      }
      const { leseStand, readOnly: warNurLesen } = tab;
      const gleicherText = tab.content === data.content;
      tab.content = data.content;
      tab.originalContent = data.content;
      tab.dirty = false;
      tab.missing = false;
      // 4T-000945: Mit dem geladenen Stand ist der Speicher-Konflikt erledigt;
      // das automatische Speichern nimmt diesen Reiter wieder auf, und eine
      // frueher getroffene Vorentscheidung ist gegenstandslos.
      tab.saveConflict = false;
      // 4T-002539: ebenso die im Hintergrund zurückgehaltene Definition.
      tab.definitionPending = false;
      tab.foreignOverride = null;
      verwirfKarteiBefunde(filePath);
      // 4T-001292 (Epic 3E-000224): Der Nur-Lese-Zustand eines geteilten Dokuments
      // haengt am Bestand auf der Platte und wird mit jedem Neuladen neu
      // ermittelt — ein zurueckgelegter Teil macht den Reiter damit ohne
      // Zutun wieder schreibfaehig, ein neu verschwundener sperrt ihn.
      // 4T-003181: ebenso das Merkmal, dass der Text eine Lücke hat.
      uebernimmLeseZustand(tab, data);
      // 4T-003452: Kam derselbe Text, etwa nach dem eigenen Speichern, bleiben
      // die Rückgängig-Schritte gültig, außer der Text hat eine Lücke.
      if (gleicherText && !tab.textUnvollstaendig) tab.leseStand = leseStand;
      // 4T-001633 (Epic 3E-000296): Mit dem geladenen Stand ist der
      // Puffer-Overlay des Index gegenstandslos — der Reiter traegt jetzt den
      // Platten-Stand, den der Index ohnehin kennt. Ohne die Ruecknahme bliebe
      // er auf dem Stand von VOR der externen Aenderung stehen, und jeder
      // Index-Verbraucher zeigte weiter ihn: Beim INAKTIVEN Reiter erneuert
      // den Overlay sonst niemand, weil dort kein Editor gemountet ist, dessen
      // Doc-Wechsel scheduleIndexOverlay ausloesen wuerde. Derselbe Weg wie
      // beim Speichern, Schliessen und Ersetzen (4T-000935).
      //
      // Die Ruecknahme steht VOR dem Render, und das ist keine Kosmetik: Sie
      // raeumt einen laufenden Melde-Plan dieser Datei SYNCHRON ab. Nach dem
      // Render stehend, naehme sie dem aktiven Reiter genau den Plan, den sein
      // Doc-Wechsel eben gefasst hat, und sein Overlay bliebe leer.
      void clearIndexOverlayFor(filePath);
      // R4-12 (4T-000180): externer Datei-Wechsel — Render-Skip-Caches
      // verwerfen (auch andere Panes koennten die Datei einbetten).
      invalidatePaneRenderCache();
      // R3-08 (4T-000180): Bookmark-Existenz-Cache nachfuehren.
      noteBookmarkFileExistence(filePath, true);
      // 4T-003185: Trug die Datei schon den Text des Reiters, bleibt der Editor
      // stehen (Schreibmarke), außer der Nur-Lese-Zustand hat gewechselt.
      const zeichnen = !ohneNeuenText || tab.readOnly !== warNurLesen;
      if (zeichnen && idx === state.panes[p].activeIndex) {
        renderPaneContent(p);
        syncToolbarToActiveTab(); // 4T-003450: Der Stift kann ausgegangen sein.
        // 4T-000051: Properties-Sektion nach externer Aenderung neu rendern.
        if (state.properties && state.properties.visibleByPane[p]) {
          renderProperties(p);
        }
        // 4T-000056: Tag-Sektion ebenfalls aktualisieren.
        if (state.tags && state.tags.visibleByPane[p]) {
          renderTags(p);
        }
      }
      renderTabbar(p);
      if (p === state.activePaneIndex && idx === state.panes[p].activeIndex) {
        updateWindowTitle();
      }
    } catch {
      markFileMissing(filePath);
    }
  }
}

/**
 * 4T-003450: Zeichnet den aktiven Reiter einer Spalte nach einem Nachladen ohne
 * Rückfrage neu (Verweis-Anpassung, Ersetzen im Bereich). Die Leiste zieht mit,
 * weil ein fehlender Teil den Stift ausschaltet.
 */
export function zeichneNachgeladenenReiter(paneIdx) {
  invalidatePaneRenderCache();
  renderPaneContent(paneIdx);
  syncToolbarToActiveTab();
}

export function markFileMissing(filePath) {
  for (let p = 0; p < state.panes.length; p++) {
    const idx = state.panes[p].tabs.findIndex((t) => t.path === filePath);
    if (idx >= 0) {
      state.panes[p].tabs[idx].missing = true;
      renderTabbar(p);
    }
  }
  // R4-12/R3-08 (4T-000180): Embeds auf die Datei sollen beim naechsten
  // Render als broken erscheinen; Bookmark-Existenz-Cache nachfuehren.
  invalidatePaneRenderCache();
  noteBookmarkFileExistence(filePath, false);
}

// 4T-002407 (Epic 3E-000266, F6 A, S4): Der Schritt-Satz des erzeugten
// Teilbaums, das Dokument einer Spalte und das Öffnen der Abfrage-Datei aus der
// Kopfzeile einer Sicht. Die Registrierung steht hier, weil dieses Modul die
// Lese-Ansicht zeichnet und die Pipeline schon lädt; `render-mermaid.js` ist im
// Größen-Budget eingefroren.
initKarteikartenSichten({
  schritte: applyTeilbaumSchritte,
  aktivesDokument: (paneIdx) => activeTabOfPane(state.panes, paneIdx),
  oeffne: (pfad) => openInPane(state.activePaneIndex, [pfad], { inheritGroup: true }),
});

// Nacharbeit 4T-002534 (Befund aus DB-SCH-06 vom 2026-11-05): Vor jedem
// Schema-Auftrag meldet der Abschnitt «Felder» die ausstehenden Puffer-Stände
// aller geänderten Reiter sofort, wie ein Workflow vor einem Inhalts-Schritt.
// 4T-002638: Dasselbe vor dem Wechsel der Ablage-Form einer Tabelle.
const meldePuffer = () =>
  Promise.all(
    state.panes.flatMap((pane) =>
      pane.tabs.filter((tab) => tab.dirty && tab.path).map((tab) => flushIndexOverlay(tab)),
    ),
  );
initFelderAbschnitt({ meldePuffer });
setzePufferMeldung(meldePuffer);
