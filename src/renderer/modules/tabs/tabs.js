// Tab-Lebenszyklus (Oeffnen, Aktivieren, Schliessen, Verschieben/Kopieren zwischen Panes und Fenstern).
// 4T-000179 (Epic 3E-000039): aus renderer.js extrahiertes Modul (mechanischer
// Schnitt in Original-Reihenfolge; Verdrahtung ueber ESM-Live-Bindings).
'use strict';

import { t } from '../../i18n.js';

import { api, $ } from '../app/api.js';
import { updateWordCountStatusbar } from '../render-mermaid.js';
// 4T-001055: Verfuegbarkeit des Mindmap-Modus fuer die Statusbar-Schaltflaeche.
// Wie in app-state.js bewusst aus mindmap-modus.js und nicht aus
// mindmap-pane.js: Jenes zoege ueber die Einstellungs-Kette Module in die
// Ladereihenfolge, die hier nichts zu suchen haben (Vorfall aus 4T-001048).
import { isMindmapModeAvailable } from '../mindmap/mindmap-modus.js';
// 4T-001653 (Epic 3E-000287): Verfuegbarkeit des Canvas-Modus fuer Schaltflaeche
// und Menue-Meldung. Aus demselben winzigen Modul und aus demselben Grund.
import { istCanvasErweiterungAn, istCanvasModusVerfuegbar } from '../canvas/canvas-modus.js';
// 4T-001847 (Epic 3E-000110): Verfuegbarkeit des Tafel-Modus fuer Schaltflaeche
// und Menue-Meldung, aus derselben einen Quelle wie bei der Canvas.
import { istKanbanErweiterungAn, istTafelModusVerfuegbar } from '../kanban/kanban-modus.js';
// 4T-002160 (Epic 3E-000149): ebenso fuer die Praesentation.
import {
  istPraesentationsErweiterungAn,
  istPraesentationsModusVerfuegbar,
} from '../presentation/presentation-modus.js';
// 4T-002162 (Epic 3E-000149): Der Wechsel von Dokument, Spalte oder Ansicht
// beendet eine laufende Vorfuehrung; geprueft bei jedem Abgleich der Leisten.
import { pruefeVorfuehrung } from '../presentation/presentation-vorfuehrung.js';
// 4T-001765 (Epic 3E-000186, E6): Die Statusleiste beantwortet die Frage «ist
// dieser Schalter gerade aktivierbar?» nicht mehr selbst. Der Kontext kommt
// aus der einen Renderer-Stelle, die ihn baut (command-palette.js), die
// Antwort und die Darstellung aus statusbar-availability.js.
import { rendererAvailabilityContext } from '../command-palette.js';
// 4T-001852 (Epic 3E-000110): Herleitung des Vertrags-Feldes `leeresDokument`
// fuer die Menue-Meldung, aus derselben einen Quelle wie in der Palette.
import { dokumentIstLeer } from '../../../shared/commands/command-availability.js';
import { ANSICHTS_KOMMANDOS, setzeLeistenSchalter } from '../statusbar-availability.js';
// 4T-002809: Die Hinweise der Leiste nennen das wirksame Tastenkürzel.
import { aktualisiereStatusleistenHinweise } from '../kommando-hinweis.js';
import {
  DEFAULT_VIEW_MODE,
  DEFAULT_ZOOM,
  MAX_PANES,
  MIME_TAB,
  WINDOW_DRAG_TOKEN,
  activeTab,
  areaPanelVisiblePref,
  btnEdit,
  createEmptyPane,
  createTab,
  getEditorViewDefaults,
  paneRoots,
  renderZoomIndicator,
  state,
  tabDisplayName,
  withDialog,
} from '../app/app-state.js';
// 4T-000568 (Epic 3E-000104): geordnete Panel-Liste im Menue-State — Reihenfolge
// aus dem shared Modell bzw. dem Reihenfolge-Setting, Erweiterungs-Filterung
// wie an der Statusbar (isExtensionActive kommt weiter unten mit den
// Tab-Gruppen-Imports).
import { PANEL_ACCESS } from '../../../shared/panel-access.js';
import { uebernimmLeseZustand } from '../app/teil-zustand.js';
import { findTabAcrossPanes } from './reiter-suche.js';
// 4T-001789 (Epic 3E-000255): Die Endungen der Markdown-Data-Familie kommen aus
// dem gemeinsamen Modul; die eigene Liste dieser Stelle ist damit entfallen.
import { isMarkdownDataPath } from '../../../shared/markdown-data-family.js';
import { getPanelToggleOrder } from '../sidebar-layout.js';
import { clearIndexOverlayFor, paneEditors, updateWindowTitle } from '../editor/editor.js';
// 4T-002024 (Epic 3E-000192): Lage des aktiven Editors für die Diagramm-Einträge.
import { lageFuer, merkeGemeldeteLage } from '../charts/chart-lage.js';
// 4T-000990 (Epic 3E-000196): panels.js ist in den Feature-Ordner panels/ geteilt;
// die drei Funktionen liegen jetzt in ihren Panel-Modulen.
import { updateBacklinksToggleButton } from '../panels/panel-backlinks.js';
import { renderOutgoingLinks } from '../panels/panel-outgoing.js';
import { updateOutlineToggleButton } from '../panels/panel-outline.js';
import { updateBookmarksToggleButton } from '../bookmarks/bookmarks.js';
// 4T-000456 (Epic 3E-000084): Datei-Graph-Panel folgt der aktiven Datei
// (debounct; Hooks in activateTab/closeTab, Muster Outgoing-Links).
import { scheduleFileGraphRender } from '../file-graph-panel.js';
import { flushPendingPropertiesSave } from '../properties/properties-save.js';
// 4T-001712 (Epic 3E-000300): offene Zell-Eingabe der Live-Tabelle vor Wechsel
// und Schliessen uebernehmen, solange der Editor noch in ihren Reiter schreibt.
import { uebernimmOffeneZellEingabe } from '../live/live-table-zelle.js';
import {
  updatePropertiesToggleButton,
  updateTagsToggleButton,
} from '../properties/properties-tags.js';
import { applyAllLayouts } from '../views/pane-render.js';
import { findeReiterOrt, meldeLeseZustand, saveTab } from '../views/save-export.js';
import { updateScrollSyncButton } from '../views/scroll-sync.js';
import { renderTabbar } from '../views/tabbar.js';
import { persistState, showStatusbarHint } from '../views/views.js';
// 4T-000323 (Epic 3E-000058): Renderer-seitige Bereichs-Vorpruefung.
import { isOutsideActiveArea } from '../area.js';
// 4T-000332 (Epic 3E-000060): Statusbar-Zustand der Dokument-Historie folgt dem
// aktiven Tab (Laufzeit-Zyklus tabs <-> history-status, Muster 4T-000179).
import { updateHistoryStatus } from '../views/history-status.js';
// 4T-000213 (Epic 3E-000042): Handbuch-Tab-Transfer zwischen Fenstern laeuft
// ueber openManualPage (Einfach-Instanz-Pruefung im Zielfenster).
import { openManualPage } from '../manual.js';
// 4T-000277 (Epic 3E-000049): System-Seiten-Transfer analog zum Handbuch;
// 4T-000279: onClose-Haken beim Schliessen eines System-Tabs.
import { openSystemPage, systemPageById } from '../app/system-pages.js';
import { refreshSearchIfVisible } from '../search/search.js';
// 4T-000459 (Epic 3E-000085): Tab-Gruppen-Invarianten — Leergruppen-Bereinigung
// nach Schliessen/Verschieben, Gruppen-Beitritt bei Einfuegung ins
// Block-Innere (reine Helfer, unit-getestet). 4T-000460: Klapp-Logik
// (Kopf-Klick, Aktivierungs-Wechsel, Sichtbarkeits-Garantie des aktiven
// Tabs) und Gruppen-Block-Verschiebung per Kopf-Ziehen.
import {
  addTabToGroup,
  addTabsToGroup,
  groupById,
  groupIdForInsertion,
  groupRange,
  insertTabNextTo,
  moveGroupWithinPane,
  pruneEmptyGroups,
} from './tab-groups.js';
// 4T-000461 (Epic 3E-000085): bei deaktivierter Erweiterung tab-groups sind
// alle Tabs sichtbar — die Klapp-bezogene Aktivierungs-Logik entfaellt,
// damit gespeicherte Klapp-Zustaende nicht veraendert werden.
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
// 4T-000765 (Epic 3E-000158): Mehrfach-Auswahl der Reiterleiste (reine Helfer).
import {
  clearSelection,
  moveTabsWithinPane,
  pruneSelection,
  setSelection,
} from './tab-selection.js';
// 4T-002106: Nach dem Schließen wird das zuvor aktive Dokument aktiv.
import { aktivNachSchliessen, merkeAktivierung } from './aktivierungs-folge.js';
// 4T-002641 (Epic 3E-000397): Lese-Position beim Öffnen; `zielFolgt` unterdrückt sie.
import { leseOffeneStelle } from '../views/lese-position.js';
// 4T-002642 (Epic 3E-000397): Einhänge-Punkte des Verlaufs für «Zurück» und «Vor».
import {
  kannVor,
  kannZurueck,
  merkeAnkunft,
  merkeSpaltenWechsel,
  merkeVerlassen,
  merkeVorSchliessen,
  ohneVerlauf,
} from '../views/navigation-verlauf-bedienung.js';

// K-04 (4T-000310): Tab-Drag-Payload parsen — gehoert fachlich zum Tab-System
// (zuvor Fremdkoerper in settings-search.js). Verwirft Payloads mit fremdem
// Fenster-Token.
export function parseTabDrag(e) {
  try {
    const raw = e.dataTransfer.getData(MIME_TAB);
    if (!raw) return null;
    const data = JSON.parse(raw);
    // R4-04 (4T-000170): Drops aus einem anderen BrowserWindow derselben App
    // verwerfen — deren Pane-/Tab-Indizes beziehen sich auf fremden State.
    if (!data || data.windowToken !== WINDOW_DRAG_TOKEN) return null;
    return data;
  } catch {
    return null;
  }
}

// --- Datei öffnen -----------------------------------------------------------
export async function openDialog() {
  const files = await api.openDialog();
  if (files.length > 0) await openInPane(state.activePaneIndex, files);
}

/**
 * 4T-003450 (Epic 3E-000492): Weist eine Bearbeitung, «Speichern unter» oder
 * die Ausgabe als portables Markdown ab, wenn der geladene Text des Reiters eine
 * Lücke hat, und nennt den fehlenden Teil. Ein Reiter, dem ein Teil erst nach dem
 * vollständigen Laden abhandenkam, trägt das Merkmal nicht und bleibt bearbeitbar
 * (app/teil-zustand.js).
 *
 * @param {object|null} tab Reiter.
 * @returns {boolean} true, wenn abgewiesen wurde.
 */
export function weiseTextLueckeAb(tab) {
  if (tab?.textUnvollstaendig) meldeLeseZustand(tab);
  return !!tab?.textUnvollstaendig;
}

// Cross-Pane-Lookup (Variante B): wenn die Datei in IRGENDEINER Pane offen ist,
// dorthin springen und Tab aktivieren — kein Duplikat.
// 4T-000631 (Epic 3E-000102): inheritGroup kennzeichnet Öffnungen, die ein Klick
// im Inhalt eines Dokument-Tabs auslöst — neue Tabs erben dann die Tab-Gruppe
// des zum Aufruf-Zeitpunkt aktiven Tabs der Ziel-Pane. Bewusst ein explizites
// Flag der Aufrufer statt einer Pauschal-Heuristik: Panel-, Paletten- und
// Dialog-Öffnungen bleiben ungruppiert (Epic-Architekturentscheidung 6).
// 4T-000648 (Epic 3E-000130): Der Einfüge-Ort ist nicht mehr das Gruppen-Ende,
// sondern die Stelle unmittelbar RECHTS NEBEN dem Herkunfts-Tab. Der
// Zusammenhang zwischen Herkunft und Ziel bleibt so sichtbar; am Gruppen-Ende
// lag das Ziel bei mehreren Mitgliedern weit von seiner Herkunft entfernt.
// Die Positions-Regel gilt unabhängig von der Erweiterung tab-groups (sie ist
// eine Reiter-Positions-Regel, keine Gruppen-Funktion); die Gruppen-Zuordnung
// übernimmt insertTabNextTo aus dem Herkunfts-Tab und hält damit die
// Zusammenhangs-Invariante.
// 4T-003248: `ohneVerlauf` setzt allein ein Schritt aus «Zurück» oder «Vor»;
// seine Aktivierung legt dann keinen Verlaufs-Eintrag an.
export async function openInPane(targetPaneIdx, paths, optionen = {}) {
  const { inheritGroup = false, ausserhalbErlaubt = false, zielFolgt = false } = optionen;
  const zeigeReiter = (paneIdx, tabIdx) => {
    const aktiviere = () => {
      activatePane(paneIdx);
      activateTab(paneIdx, tabIdx);
    };
    if (!optionen.ohneVerlauf) return aktiviere();
    // Hat der Anwender während des Lesens gewechselt, verlässt die Aktivierung
    // seinen neuen Ort; in der Hülle bliebe dessen Stelle ungemessen.
    merkeVorSchliessen();
    return ohneVerlauf(aktiviere);
  };
  // R4-09 (4T-000186): tatsaechliche Ziel-Pane zurueckgeben — wenn die Datei
  // bereits in der anderen Spalte offen ist, landet die Aktivierung dort,
  // und Anker-/Zeilen-Sprünge der Aufrufer muessen dieser Pane folgen.
  let landedPaneIdx = targetPaneIdx;
  // Den Herkunfts-Tab einmalig VOR dem Öffnen festhalten: das Öffnen selbst
  // verschiebt die Aktivierung (auch über den Bereits-offen-Zweig), der
  // Klick kam aber aus dem jetzt aktiven Tab. Als Objekt-Referenz, weil sich
  // Indizes durch jedes Einfügen verschieben.
  let refTab = null;
  if (inheritGroup) {
    const srcPane = state.panes[targetPaneIdx];
    refTab = srcPane && srcPane.activeIndex >= 0 ? srcPane.tabs[srcPane.activeIndex] : null;
  }
  for (const raw of paths) {
    const p = raw;
    // 4T-000323 (Epic 3E-000058): harte Bereichs-Grenze — Dateien ausserhalb des
    // Bereichs werden nicht geoeffnet (Drag & Drop, Links, Lesezeichen etc.);
    // lokalisierte Meldung statt des generischen Lesefehlers. Die
    // autoritative zweite Linie sitzt main-seitig in file:read.
    // 4T-001452: ausserhalbErlaubt setzt allein der Klick-Weg eines aufgeloesten Verknuepfungs-Links (P2).
    if (!ausserhalbErlaubt && isOutsideActiveArea(p)) {
      showStatusbarHint('statusbar.outsideAreaFile', { duration: 3000, error: true });
      continue;
    }
    // 4T-000331 (Epic 3E-000060): Dateien der Markdown-Data-Familie sind keine
    // Dokumente — lokalisierter Hinweis statt generischem Lesefehler. Die
    // autoritative zweite Linie sitzt main-seitig in file:read.
    // 4T-000352 (Epic 3E-000064): explizite Endungs-Liste statt mddb?-Muster,
    // damit die neue .mdda-Endung sicher mitgefasst wird.
    // 4T-001789 (Epic 3E-000255): Die Liste stand hier als eigener regulaerer
    // Ausdruck und war die vierte Kopie derselben Aussage; sie kommt jetzt aus
    // dem gemeinsamen Modul und umfasst damit auch die Beleg-Datei.
    if (isMarkdownDataPath(p)) {
      showStatusbarHint('statusbar.mddFile', { duration: 3000, error: true });
      continue;
    }
    const found = findTabAcrossPanes(state.panes, p);
    if (found) {
      zeigeReiter(found.paneIdx, found.tabIdx);
      api.pushRecent(p);
      landedPaneIdx = found.paneIdx;
      continue;
    }
    try {
      const [data, stelle] = await Promise.all([
        api.readFile(p),
        zielFolgt ? null : leseOffeneStelle(p),
      ]);
      // W-01 (4T-000309): {ok,error}-Vertrag — Lesefehler ueber den vorhandenen
      // catch (Statusbar-Hinweis) statt frueherer IPC-Exception.
      if (!data || !data.ok) throw new Error((data && data.error) || 'read failed');
      // 4T-000572 (Epic 3E-000105): die drei Editor-Ansicht-Schalter loest
      // createTab selbst auf (Frontmatter → Voreinstellung); viewMode faellt
      // wie bisher auf state.defaultViewMode zurueck.
      const pane = state.panes[targetPaneIdx];
      // 4T-001292 (Epic 3E-000224): Fehlt einem geteilten Dokument ein Teil, oeffnet
      // es nur lesend. Der Hinweis nennt die fehlende Position, damit der
      // Anwender weiss, welche Datei zurueckzulegen ist.
      // 4T-003181: samt dem Merkmal, dass der Text eine Lücke hat.
      const tab = uebernimmLeseZustand(createTab(data.path, data.content), data);
      tab.stelleOffen = stelle;
      // Nachtrag vom 2026-12-23: auch dann, wenn das Dokument bearbeitbar bleibt
      // und nur eine Datei mit dem Namen eines Teils ausgelassen wurde.
      if (tab.textUnvollstaendig || tab.ausgelasseneTeile) meldeLeseZustand(tab);
      // 4T-000648: unmittelbar rechts neben dem Herkunfts-Tab einfügen (Gruppe
      // wird dabei aus ihm übernommen); ohne Herkunft — oder wenn sie
      // inzwischen geschlossen bzw. in die andere Spalte gewandert ist — wie
      // bisher ans Streifen-Ende.
      const refIdx = refTab ? pane.tabs.indexOf(refTab) : -1;
      let newIdx = refIdx >= 0 ? insertTabNextTo(pane, tab, refIdx) : -1;
      if (newIdx < 0) {
        pane.tabs.push(tab);
        newIdx = pane.tabs.length - 1;
      }
      // Mehrere Pfade in einem Aufruf: der nächste folgt diesem Tab, sonst
      // stünden sie in umgekehrter Reihenfolge hinter der Herkunft.
      if (refTab) refTab = tab;
      zeigeReiter(targetPaneIdx, newIdx);
      api.pushRecent(data.path);
      landedPaneIdx = targetPaneIdx;
    } catch (err) {
      console.error('Konnte Datei nicht lesen:', p, err);
      // R4-10 (4T-000187): sichtbares Feedback statt stillem Konsolen-Log.
      showStatusbarHint(null, {
        text: t('open.failedHint').replace('{name}', api.basename(p) || p),
        error: true,
        duration: 3000,
      });
    }
  }
  applyAllLayouts();
  persistState();
  return landedPaneIdx;
}

// --- Pane-Aktivierung -------------------------------------------------------
export function activatePane(paneIdx) {
  if (paneIdx < 0 || paneIdx >= state.panes.length) return;
  if (state.activePaneIndex === paneIdx) {
    updateActivePaneClasses();
    syncToolbarToActiveTab();
    updateOutlineToggleButton();
    updateBacklinksToggleButton();
    // R5-11 (4T-000187): Properties-/Tags-Toggle folgen der aktiven Pane.
    updatePropertiesToggleButton();
    updateTagsToggleButton();
    renderZoomIndicator();
    return;
  }
  // 4T-000765 (Epic 3E-000158): Die Auswahl gehoert zur einzelnen Leiste und
  // verfaellt beim Wechsel der Spalte — sonst bezoege sich eine unsichtbar
  // gewordene Menge spaeter auf Reiter, die der Anwender laengst vergessen hat.
  const vorherigePane = state.panes[state.activePaneIndex];
  if (vorherigePane) clearSelection(vorherigePane);
  merkeSpaltenWechsel(state.activePaneIndex); // 4T-002642: verlassene Spalte für den Verlauf
  state.activePaneIndex = paneIdx;
  updateActivePaneClasses();
  syncToolbarToActiveTab();
  updateOutlineToggleButton();
  updateBacklinksToggleButton();
  // R5-11 (4T-000187): Properties-/Tags-Toggle zeigten nach Pane-Wechsel den
  // Zustand der vorherigen Pane (Muster Outline/Backlinks).
  updatePropertiesToggleButton();
  updateTagsToggleButton();
  // 4T-000017: Pane-Wechsel aendert den fokussierten Tab — Indikator nachziehen.
  renderZoomIndicator();
  // Bei aktiver Suche im neuen Pane neu suchen.
  refreshSearchIfVisible();
}

export function updateActivePaneClasses() {
  paneRoots.forEach((r, i) => r.classList.toggle('active-pane', i === state.activePaneIndex));
}

// Setzt View-Buttons + Toggle-Buttons passend zum aktiven Tab.
// Toggles werden ausgegraut, wenn keine Quellcode-Pane sichtbar ist.
export function syncToolbarToActiveTab() {
  pruefeVorfuehrung(state.activePaneIndex);
  const tab = activeTab();
  // 4T-000572 (Epic 3E-000105): ohne aktiven Tab zeigen die Toggles die globale
  // Voreinstellung statt der frueheren hartkodierten Konstanten.
  const viewDefaults = getEditorViewDefaults();
  const viewMode = tab ? tab.viewMode : DEFAULT_VIEW_MODE;
  const wrap = tab ? tab.wrapLines : viewDefaults.wrapLines;
  const numbers = tab ? tab.showLineNumbers : viewDefaults.showLineNumbers;
  const foldGutter = tab ? tab.showFoldGutter : viewDefaults.showFoldGutter;

  // 4T-000277: System-Seiten (Einstellungen) kennen keine View-Modi — die
  // vier View-Buttons sind fuer sie deaktiviert (sichtbar deaktiviert
  // statt still wirkungslos, Entwicklungsrichtlinien §3).
  //
  // 4T-001765 (Epic 3E-000186, E6): Die Bedingung selbst steht seither NICHT
  // mehr hier, sondern im Verfuegbarkeits-Modell — dieselbe Quelle, aus der
  // Menue und Kommando-Palette ihre Antwort nehmen. Diese Stelle liefert nur
  // noch den Kontext und nimmt die Antwort entgegen; `setzeLeistenSchalter`
  // setzt `disabled` wie bisher und bei Wert «ausblenden» zusaetzlich die
  // Klasse, die den Schalter aus der Leiste nimmt.
  const systemTab = !!(tab && tab.systemPage);
  const verfuegbarkeit = rendererAvailabilityContext();
  // 4T-001055 (Epic 3E-000151): Die Mindmap-Schaltflaeche folgt dem Schalt-Zustand
  // ihrer Erweiterung, genau wie der Menue-Eintrag; ein toter Schalter waere
  // schlimmer als keiner. Die Pruefung sitzt hier und braucht keinen eigenen
  // Laufzeit-Hook, weil dieser Sync bei jedem Reiter- und Modus-Wechsel laeuft
  // und der Handler von 'scg:extensions-changed' ihn ueber renderAllPanes
  // ebenfalls ausloest.
  const mindmapVerfuegbar = isMindmapModeAvailable();
  // 4T-001653 (Epic 3E-000287): Die Canvas-Schaltflaeche folgt dem Dokument
  // (Anordnung des Product Owners vom 2026-09-09) — sie wird **deaktiviert**
  // und nicht ausgeblendet. Zwei Gruende: Die Schalter-Gruppe steht mittig in
  // der Statusleiste und wechselte sonst bei jedem Reiter-Wechsel ihre
  // Breite; und der deaktivierte Schalter sagt dem Nutzer, dass es die
  // Ansicht gibt, dieses Dokument sie aber nicht traegt. Der Grund steht im
  // Titel. Ausblenden ist seit 4T-001656 dem Erweiterungs-Schalter vorbehalten
  // (Muster Mindmap): Dort gibt es die Funktion tatsaechlich nicht.
  //
  // 4T-001656: Beide Antworten kommen aus derselben Quelle, aber getrennt —
  // `istCanvasErweiterungAn` entscheidet ueber `hidden`, die Bedingung
  // 'canvasAnsicht' des Modells ueber `disabled`. Getrennt, weil der Schalter
  // im Aus-Zustand ganz weg ist und ein `disabled` an einem unsichtbaren
  // Element nichts sagte; die Bedingung liefert im Aus-Zustand ohnehin false.
  const canvasErweiterungAn = istCanvasErweiterungAn();
  // 4T-001847 (Epic 3E-000110): Die Tafel-Schaltflaeche folgt demselben
  // Zuschnitt, Zeichen fuer Zeichen — der Erweiterungs-Schalter entscheidet
  // ueber `hidden` (die Funktion gibt es dann nicht), die Bedingung
  // 'tafelAnsicht' des Modells ueber `disabled` (es gibt sie, dieses Dokument
  // traegt sie nur nicht). Der Grund der Deaktivierung steht im Titel.
  const kanbanErweiterungAn = istKanbanErweiterungAn();
  // 4T-002160 (Epic 3E-000149): Die Praesentations-Schaltflaeche folgt demselben
  // Zuschnitt — Erweiterung entscheidet ueber `hidden`, die Bedingung
  // 'praesentationsAnsicht' ueber `disabled`, der Grund steht im Titel.
  const praesentationErweiterungAn = istPraesentationsErweiterungAn();
  document.querySelectorAll('.view-btn').forEach((b) => {
    if (b.dataset.view === 'mindmap') b.hidden = !mindmapVerfuegbar;
    if (b.dataset.view === 'canvas') b.hidden = !canvasErweiterungAn;
    if (b.dataset.view === 'kanban') b.hidden = !kanbanErweiterungAn;
    if (b.dataset.view === 'presentation') b.hidden = !praesentationErweiterungAn;
    b.classList.toggle('active', !systemTab && b.dataset.view === viewMode);
    const aktivierbar = setzeLeistenSchalter(b, ANSICHTS_KOMMANDOS[b.dataset.view], verfuegbarkeit);
    if (b.dataset.view === 'canvas') {
      b.title = aktivierbar ? t('menu.view.canvas') : t('canvas.keineFence');
    }
    if (b.dataset.view === 'kanban') {
      b.title = aktivierbar ? t('menu.view.kanban') : t('kanban.keineTafel');
    }
    if (b.dataset.view === 'presentation') {
      b.title = aktivierbar ? t('menu.view.presentation') : t('presentation.keinePraesentation');
    }
  });

  const wrapBtn = $('#btn-wrap');
  const numbersBtn = $('#btn-numbers');
  const foldGutterBtn = $('#btn-fold-gutter');
  wrapBtn.classList.toggle('active', wrap);
  numbersBtn.classList.toggle('active', numbers);
  if (foldGutterBtn) {
    foldGutterBtn.classList.toggle('active', foldGutter);
    setzeLeistenSchalter(foldGutterBtn, 'view.toggleFoldGutter', verfuegbarkeit);
  }
  setzeLeistenSchalter(wrapBtn, 'view.toggleWordWrap', verfuegbarkeit);
  setzeLeistenSchalter(numbersBtn, 'view.toggleLineNumbers', verfuegbarkeit);
  if (btnEdit) {
    btnEdit.classList.toggle('active', !!(tab && tab.editMode));
    // 4T-000213: Handbuch-Tabs sind dauerhaft read-only — Stift deaktiviert,
    // Tooltip erklaert den Grund (data-i18n-title fuer Sprachwechsel).
    // 4T-000277: System-Seiten ebenso (Tooltip bleibt der Standard-Text;
    // das Formular der Seite ist selbst der Bearbeitungs-Ort).
    setzeLeistenSchalter(btnEdit, 'view.toggleEdit', verfuegbarkeit);
    const titleKey = tab && tab.manualPage ? 'manual.editDisabled' : 'statusbar.edit';
    btnEdit.setAttribute('data-i18n-title', titleKey);
  }
  // 4T-002809: nach der Wahl des Schlüssels, weil er den Text bestimmt.
  aktualisiereStatusleistenHinweise(state.hotkeyOverrides);
  // 4T-000070: Scroll-Sync-Toggle in der Statusbar an den aktiven Tab anpassen.
  updateScrollSyncButton();
  // 4T-000332 (Epic 3E-000060): Historien-Zustand des aktiven Tabs nachziehen
  // (asynchron; veraltete Antworten verwirft das Modul selbst).
  void updateHistoryStatus();
  reportMenuStateNow();
  updateWindowTitle();
}

// 4T-000568 (Epic 3E-000104): Roh-Praeferenz je Panel (Haekchen-Semantik der
// bisherigen xxxVisible-Flags: der geschaltete Wunsch-Zustand einer Spalte,
// OHNE Empty-State-Override — identisch zur Active-State-Quelle der
// Statusbar-Buttons). getVisible der Registry ist bewusst NICHT die Quelle,
// weil es die effektive Sichtbarkeit inklusive Empty-State liefert.
// 4T-000624 (Epic 3E-000119): auf paneIdx parametrisiert und ueber
// panelRawVisible exportiert — die Sidebar-Varianten frieren die
// Roh-Sichtbarkeit beider Spalten ein.
const PANEL_RAW_VISIBLE = {
  bookmarks: (paneIdx) => !!(state.bookmarks && state.bookmarks.visibleByPane[paneIdx]),
  area: (paneIdx) => !!areaPanelVisiblePref(paneIdx),
  // 4T-000844 (Epic 3E-000147): Inhaltsverzeichnis des Buches.
  book: (paneIdx) => !!(state.bookPanel && state.bookPanel.visibleByPane[paneIdx]),
  outline: (paneIdx) => !!state.outline.visibleByPane[paneIdx],
  subpages: (paneIdx) => !!(state.subpages && state.subpages.visibleByPane[paneIdx]),
  filegraph: (paneIdx) => !!(state.fileGraph && state.fileGraph.visibleByPane[paneIdx]),
  // 4T-000887 (PO-Befund der Test-Iteration 0.105.0): Das Such-Panel fehlte in
  // dieser Tabelle seit ihrer Einfuehrung; unbekannte IDs liefern false, das
  // Menue-Haekchen der Suchergebnisse blieb dadurch dauerhaft leer.
  searchresults: (paneIdx) => !!(state.searchResults && state.searchResults.visibleByPane[paneIdx]),
  // 4T-001769 (Epic 3E-000290): Karten-Liste der Canvas-Flaeche.
  canvaslist: (paneIdx) => !!(state.canvasList && state.canvasList.visibleByPane[paneIdx]),
  calendar: (paneIdx) => !!(state.calendar && state.calendar.visibleByPane[paneIdx]),
  reminders: (paneIdx) => !!(state.reminders && state.reminders.visibleByPane[paneIdx]),
  clock: (paneIdx) => !!(state.clock && state.clock.visibleByPane[paneIdx]),
  notes: (paneIdx) => !!(state.notes && state.notes.visibleByPane[paneIdx]),
  properties: (paneIdx) => !!(state.properties && state.properties.visibleByPane[paneIdx]),
  tags: (paneIdx) => !!(state.tags && state.tags.visibleByPane[paneIdx]),
  blockprops: (paneIdx) => !!(state.blockProps && state.blockProps.visibleByPane[paneIdx]),
  outgoing: (paneIdx) => !!(state.outgoing && state.outgoing.visibleByPane[paneIdx]),
  backlinks: (paneIdx) => !!(state.backlinks && state.backlinks.visibleByPane[paneIdx]),
};

// 4T-000624 (Epic 3E-000119): Roh-Sichtbarkeit eines Panels in einer Spalte
// (unbekannte Panel-IDs liefern false).
export function panelRawVisible(id, paneIdx) {
  const getter = PANEL_RAW_VISIBLE[id];
  return getter ? getter(paneIdx) : false;
}

// 4T-000626 (Epic 3E-000119): Provider der Sidebar-Varianten-Listen fuer den
// Menue-State ({ global, area, areaName }). Injektion statt Import, damit
// kein Zyklus tabs.js <-> sidebar-variants.js entsteht (sidebar-variants
// importiert panelRawVisible und reportMenuStateNow von hier).
let sidebarVariantsMenuProvider = null;
export function setSidebarVariantsMenuProvider(fn) {
  sidebarVariantsMenuProvider = typeof fn === 'function' ? fn : null;
}
function sidebarVariantsMenuState() {
  if (!sidebarVariantsMenuProvider) return { global: [], area: [], areaName: null };
  return sidebarVariantsMenuProvider();
}

// Geordnete Panel-Liste fuer das Ansichtsmenue-Untermenue: effektive
// Toggle-Reihenfolge, Panels deaktivierter Erweiterungen entfallen (wie an
// der Statusbar ueber EXTENSION_STATUSBAR_BUTTONS).
export function panelToggleStates() {
  const out = [];
  for (const id of getPanelToggleOrder()) {
    const meta = PANEL_ACCESS.find((p) => p.id === id);
    if (!meta) continue;
    if (meta.extensionId && !isExtensionActive(meta.extensionId)) continue;
    const getter = PANEL_RAW_VISIBLE[id];
    out.push({ id, visible: getter ? getter(state.activePaneIndex) : false });
  }
  return out;
}

// Spiegelt den menue-relevanten Stand an den Main-Prozess, damit das
// Fenster-Menue Haekchen und Disabled-States passend zum aktiven Tab anzeigt.
export function reportMenuStateNow() {
  const tab = activeTab();
  const viewMode = tab ? tab.viewMode : null;
  // 4T-000572 (Epic 3E-000105): Fallbacks ohne aktiven Tab aus der globalen
  // Voreinstellung statt hartkodierter Literale/Konstanten.
  const viewDefaults = getEditorViewDefaults();
  // 4T-002024 (Epic 3E-000192): Datentabelle unter der Schreibmarke oder
  // angeklickt, Diagramm unter der Schreibmarke oder ausgewählt. Dieselbe
  // Quelle wie die Kommando-Palette; wann neu gemeldet wird, entscheidet
  // chart-lage.js (nur bei einem Wechsel, entprellt) — gegen das hier
  // gesendete Paar, das `merkeGemeldeteLage` festhält.
  const lage = lageFuer(paneEditors[state.activePaneIndex], tab);
  merkeGemeldeteLage(lage);
  api.reportMenuState({
    locale: state.language,
    viewMode,
    lineNumbers: tab ? !!tab.showLineNumbers : viewDefaults.showLineNumbers,
    wordWrap: tab ? !!tab.wrapLines : viewDefaults.wrapLines,
    // 4T-000013: Haekchen-Stand fuer das Gliederungs-Toggle im Ansicht-Menue.
    foldGutter: tab ? !!tab.showFoldGutter : viewDefaults.showFoldGutter,
    hasActiveTab: !!tab,
    // 4T-000213: Handbuch-Tabs — Menue deaktiviert Bearbeiten/Speichern.
    manualTab: !!(tab && tab.manualPage),
    // 4T-000277: System-Seiten (Einstellungen) — Menue deaktiviert zusaetzlich
    // View-Modi und Export.
    systemTab: !!(tab && tab.systemPage),
    // 4T-001653 (Epic 3E-000287): Traegt das aktive Dokument eine
    // Canvas-Flaeche? Der Menue-Eintrag der Canvas-Ansicht haengt daran
    // (Anordnung des Product Owners vom 2026-09-09).
    canvasTab: istCanvasModusVerfuegbar(tab),
    // 4T-001847 (Epic 3E-000110): Ist das aktive Dokument eine Tafel? Der
    // Menue-Eintrag der Tafel-Ansicht haengt daran, wie der Canvas-Eintrag an
    // der Zeile darueber.
    tafelTab: istTafelModusVerfuegbar(tab),
    // 4T-002160 (Epic 3E-000149): Ist das aktive Dokument eine Praesentation?
    // Der Menue-Eintrag der Praesentations-Ansicht haengt daran.
    praesentationTab: istPraesentationsModusVerfuegbar(tab),
    // 4T-001852 (Epic 3E-000110): Ist das aktive Dokument leer? Der Eintrag
    // «Leeres Dokument in Kanban-Tafel umwandeln» haengt daran. Gemessen ueber
    // dieselbe Funktion, die auch die Kommando-Palette fragt, damit die Grenze
    // zwischen «leer» und «hat Inhalt» an beiden Bedienorten dieselbe ist.
    leeresDokument: !!tab && dokumentIstLeer(tab.content),
    inDatentabelle: lage.inDatentabelle,
    diagrammGewaehlt: lage.diagrammGewaehlt,
    // 4T-000568 (Epic 3E-000104): geordnete Panel-Liste fuer das Panel-
    // Untermenue (ersetzt die frueheren elf xxxVisible-Einzel-Flags; damit
    // fuehren erstmals auch Notizen/Block-Eigenschaften/Datei-Graph/
    // Erinnerungen korrekte Haekchen — die vier Flags fielen zuvor in
    // normalizeMenuState unter den Tisch).
    panels: panelToggleStates(),
    // 4T-000626 (Epic 3E-000119): Sidebar-Varianten-Listen fuer das Untermenue
    // „Sidebar-Anordnungen" ({ global, area, areaName }; der Main baut
    // daraus die Eintraege — Muster Panel-Untermenue).
    sidebarVariants: sidebarVariantsMenuState(),
    // 4T-002642: «Zurück» und «Vor» im Verlauf des Fensters möglich.
    kannZurueck: kannZurueck(),
    kannVor: kannVor(),
    // 4T-000019: Haekchen-Stand fuer Fokus-Modus und Typewriter-Scroll im
    // Ansicht-Menue (beide pro Fenster wirksam, global persistiert).
    focusMode: !!state.focusMode,
    typewriterScroll: !!state.typewriterScroll,
    // 4T-000697 (Epic 3E-000141): Kollaps-Zustand der linken/rechten Sidebar-
    // Spalte der AKTIVEN Pane-Group (die beiden Menue-Haekchen folgen der
    // aktiven Spalte; bei geteilter Ansicht schaltet jede Pane-Group
    // unabhaengig).
    sidebarCollapsedLeft: !!state.sidebarCollapsed.left[state.activePaneIndex],
    sidebarCollapsedRight: !!state.sidebarCollapsed.right[state.activePaneIndex],
    // 4T-000019: Edit-Modus pro Tab. Im Menue als Checkbox "Bearbeiten" mit
    // Accelerator Strg+E. Damit ist der Modus auch im Fokus-Modus
    // erreichbar (Toolbar-Button ist dort ausgeblendet).
    editMode: tab ? !!tab.editMode : false,
    // 4T-000070: Scroll-Synchronisation pro Tab. Im Menue als Checkbox.
    scrollSyncEnabled: tab ? !!tab.scrollSyncEnabled : false,
  });
}

// --- Tab-Verwaltung ---------------------------------------------------------
// 4T-000765 (Epic 3E-000158): opts.keepSelection haelt die Mehrfach-Auswahl. Ohne
// das Flag setzt jede Aktivierung die Auswahl auf den aktivierten Reiter
// zurueck — das haelt die Invariante „der aktive Reiter ist Mitglied" ohne
// Sonderfaelle und verhindert, dass eine Menge eine Oeffnung aus einem
// Dokument heraus (Wiki-Link, Palette) stillschweigend ueberdauert. Gesetzt
// wird das Flag allein vom Strg-Klick-Pfad der Reiterleiste.
export function activateTab(paneIdx, tabIdx, opts = {}) {
  const pane = state.panes[paneIdx];
  if (!pane || tabIdx < 0 || tabIdx >= pane.tabs.length) return;
  merkeVerlassen();
  // 4T-001712: bleibt eine Zell-Eingabe wegen eines Konflikts offen, bleibt
  // auch das Dokument, sonst ginge sie mit ihm.
  if (pane.activeIndex !== tabIdx && !uebernimmOffeneZellEingabe()) return;
  // 4T-002106: das verlassene und das neue Dokument in die Aktivierungs-Folge.
  merkeAktivierung(pane, pane.tabs[pane.activeIndex], pane.tabs[tabIdx]);
  pane.activeIndex = tabIdx;
  if (!opts.keepSelection) setSelection(pane, tabIdx);
  // 4T-000767 (Epic 3E-000158): Eine Aktivierung von aussen (Datei-Oeffnen,
  // Wiki-Link, Kommando-Palette, Cross-Pane-Lookup, Fenster-Transfer,
  // Strg+Tab) klappt die Gruppe NICHT mehr auf (Entscheidung des Product
  // Owners vom 2026-07-28). Der Zustand der Leiste aendert sich nie von
  // selbst; die aktive Datei nennen Fenstertitel und Aufklapp-Menue.
  activatePane(paneIdx);
  // K-04 (4T-000310): kein direktes renderTabbar/renderPaneContent hier — das
  // folgende applyAllLayouts() rendert ueber renderAllPanes ohnehin alle Panes
  // (Tabbar-DOM wurde sonst zwei- bis dreifach pro Aktivierung gebaut).
  applyAllLayouts();
  // 4T-000017: Indikator zeigt den Zoom des fokussierten Tabs; bei Tab-Wechsel
  // innerhalb der aktiven Pane mit anpassen.
  renderZoomIndicator();
  // 4T-000072: Word Count an die jetzt aktive Datei anpassen.
  updateWordCountStatusbar();
  // 4T-000073: Outgoing-Links neu rendern, sofern Sektion sichtbar.
  if (state.outgoing && state.outgoing.visibleByPane[paneIdx]) {
    renderOutgoingLinks(paneIdx);
  }
  // 4T-000456 (Epic 3E-000084): Datei-Graph-Panel folgt der aktiven Datei.
  if (state.fileGraph && state.fileGraph.visibleByPane[paneIdx]) {
    scheduleFileGraphRender(paneIdx);
  }
  // 4T-000075: Statusbar-Stern an den Bookmark-Stand der aktiven Datei anpassen.
  updateBookmarksToggleButton();
  merkeAnkunft();
  persistState();
}

// Holt offene Eingaben aus Eigenschaften-Leiste und Tabellen-Zelle in den Text.
// `false`: Die Zelle ließ sich nicht übernehmen, der Reiter bleibt dann stehen.
function uebernimmOffeneEingaben(paneIdx) {
  flushPendingPropertiesSave(paneIdx);
  return uebernimmOffeneZellEingabe();
}

// W-15 (4T-000308): Pending Properties-Sidebar-Save vor dem Schliessen flushen.
// Sonst laeuft der 500-ms-Debounce nach dem Splice ins Leere (liest die Felder
// des dann anderen/keines Tabs) und die letzte Sidebar-Eingabe geht verloren.
// Der Flush ist synchron und schreibt in tab.content, sodass der folgende
// Dirty-Check korrekt anschlaegt.
//
// Dirty-Check: bei ungespeicherten Aenderungen Dialog mit Speichern/Verwerfen/
// Abbrechen. Liefert false, wenn der Nutzer abbricht oder das Speichern
// scheitert; der Aufrufer laesst den Reiter dann stehen.
//
// 4T-001311 (Epic 3E-000235): aus closeTab herausgeloest, weil der Eintrags-Wechsel
// im selben Reiter fachlich ebenfalls eine Datei schliesst und dieselbe
// Rueckfrage braucht. Zwei Stellen mit derselben Verantwortung liefen bei der
// naechsten Aenderung auseinander.
export async function bestaetigeAufgabeDesInhalts(paneIdx, tabIdx, opts = {}) {
  const pane = state.panes[paneIdx];
  const tab = pane && pane.tabs[tabIdx];
  if (!tab) return false;
  if (!uebernimmOffeneEingaben(paneIdx)) return false;
  if (!tab.dirty || opts.skipDirtyCheck) return true;
  // 4T-002642: Die Rückfrage zeigt den Reiter, sie besucht ihn nicht.
  ohneVerlauf(() => {
    activatePane(paneIdx);
    activateTab(paneIdx, tabIdx);
  });
  const detail = tab.path || tabDisplayName(tab);
  const result = await withDialog(() => api.confirmCloseDirty({ detail }));
  if (result === 'cancel') return false;
  if (result !== 'save') return true; // 'discard'
  // 4T-003420: Gespeichert wird dieser Reiter, nicht der, der inzwischen auf
  // seiner Stelle steht. Ist er schon geschlossen, bleibt nichts zu speichern.
  const ort = findeReiterOrt(tab);
  return ort ? await saveTab(ort.paneIdx, ort.tabIdx) : true;
}

// 4T-001351 (Epic 3E-000170): Rueckgabe true/false statt nichts — false, wenn
// die Abfrage ueber den ungesicherten Stand abgebrochen wurde. Die Bestands-
// Aufrufer werten sie nicht aus; der Loesch-Weg muss es, weil ein Abbruch dort
// auch das Loeschen unterbinden muss (views/file-trash.js).
//
// 4T-003420: Die Stelle beim Aufruf gilt nur bis zum ersten Warten. Rückfrage,
// Speichern und das Ende der Beobachtung geben anderen Handgriffen Raum; wird
// dabei ein Reiter davor geschlossen, stünde an der gemerkten Stelle der
// Nachbar, und er ginge samt ungespeichertem Text verloren. Deshalb wird die
// Stelle nach dem letzten Warten neu bestimmt. Ist der Reiter dann schon
// geschlossen (zweimal schnell Strg+W), ist nichts mehr zu tun.
export async function closeTab(startPane, startTab, opts = {}) {
  const tab = state.panes[startPane] && state.panes[startPane].tabs[startTab];
  if (!tab) return false;

  if (!(await bestaetigeAufgabeDesInhalts(startPane, startTab, opts))) return false;

  const stillElsewhere = tab.path
    ? state.panes.some((p) => p.tabs.some((tb) => tb !== tab && tb.path === tab.path))
    : true;
  if (tab.path && !stillElsewhere) await api.unwatchFile(tab.path);
  const ort = findeReiterOrt(tab);
  if (!ort) return true;
  const { paneIdx, tabIdx } = ort;
  const pane = state.panes[paneIdx];
  // 4T-000935 (Befund B-08): Mit dem letzten Reiter auf diese Datei faellt auch
  // ihr Puffer-Overlay weg — sonst zeigten Abfragen weiter den Stand eines
  // Editors, den es nicht mehr gibt. Der Verwerfen-Zweig oben laeuft hier
  // ebenfalls durch, damit eine verworfene Aenderung nicht ueberlebt.
  if (tab.path && !stillElsewhere) void clearIndexOverlayFor(tab.path);

  const warAktiv = tabIdx === pane.activeIndex;
  if (warAktiv) merkeVorSchliessen();
  pane.tabs.splice(tabIdx, 1);
  // 4T-000279: System-Seiten (Einstellungen) raeumen beim Schliessen auf —
  // Tab-Schliessen ohne Anwenden entspricht Abbrechen (Revert der
  // Live-Vorschau, Capture-Teardown). Gilt fuer jeden Schliess-Pfad
  // (Button, Tab-X, Strg+W, Fenster-Transfer).
  if (tab.systemPage) {
    const page = systemPageById(tab.systemPage);
    if (page && typeof page.onClose === 'function') page.onClose();
  }
  if (pane.tabs.length === 0) {
    pane.activeIndex = -1;
  } else if (warAktiv) {
    // 4T-002106: das zuvor aktive Dokument der Spalte, sonst die bisherige Regel.
    pane.activeIndex = aktivNachSchliessen(pane, tab);
  } else if (pane.activeIndex >= pane.tabs.length) {
    pane.activeIndex = pane.tabs.length - 1;
  } else if (tabIdx < pane.activeIndex) {
    pane.activeIndex -= 1;
  }
  // 4T-000459 (Epic 3E-000085): letzte Mitglieder hinterlassen keine leere Gruppe.
  pruneEmptyGroups(pane);
  // 4T-000765 (Epic 3E-000158): der geschlossene Reiter faellt aus der Auswahl.
  pruneSelection(pane);
  // 4T-000767 (Epic 3E-000158): Der Aktivierungs-Index bleibt gueltig (Korrektur
  // oben), wird aber nicht mehr auf Sichtbarkeit gezogen. Der Kanten-Fall
  // „letzter sichtbarer Reiter geschlossen" endet damit in einer Leiste, die
  // nur Koepfe zeigt; aufloesbar ueber Kopf-Klick oder Aufklapp-Menue.
  collapseEmptyPanes();
  applyAllLayouts();
  // 4T-000072: Word-Count an die neue aktive Datei anpassen, ggf. ausblenden.
  updateWordCountStatusbar();
  // 4T-000073: Outgoing-Links an die neue aktive Datei anpassen.
  if (state.outgoing && state.outgoing.visibleByPane[paneIdx]) {
    renderOutgoingLinks(paneIdx);
  }
  // 4T-000456 (Epic 3E-000084): Datei-Graph-Panel an die neue aktive Datei anpassen.
  if (state.fileGraph && state.fileGraph.visibleByPane[paneIdx]) {
    scheduleFileGraphRender(paneIdx);
  }
  // 4T-000075: Statusbar-Stern an den neuen Aktiv-Tab anpassen.
  updateBookmarksToggleButton();
  persistState();
  return true;
}

export function collapseEmptyPanes() {
  if (state.panes.length === 2 && state.panes[1].tabs.length === 0) {
    state.panes.pop();
    if (state.activePaneIndex >= state.panes.length) state.activePaneIndex = state.panes.length - 1;
  }
  if (state.panes.length === 2 && state.panes[0].tabs.length === 0) {
    state.panes.shift();
    state.activePaneIndex = 0;
  }
}

export function moveTabBetweenPanes(fromPane, fromIdx, toPane, toIdx) {
  if (fromPane === toPane) {
    return reorderTabWithinPane(fromPane, fromIdx, toIdx);
  }
  const pane = state.panes[fromPane];
  const tab = pane.tabs[fromIdx];
  if (!tab) return;

  ensurePaneExists(toPane);

  // R4-02 (4T-000170): Duplikat-Check nur bei gesetztem Pfad. Bei Unbenannt-
  // Tabs matchte `null === null` den erstbesten Unbenannt-Tab der Ziel-Pane;
  // der gezogene Tab wurde gesplict und nie eingefuegt (Totalverlust).
  const targetExisting = tab.path
    ? state.panes[toPane].tabs.findIndex((tt) => tt.path === tab.path)
    : -1;
  if (targetExisting >= 0) {
    pane.tabs.splice(fromIdx, 1);
    if (pane.activeIndex >= pane.tabs.length) pane.activeIndex = pane.tabs.length - 1;
    // 4T-000459 (Epic 3E-000085): Gruppen-Invariante der Quell-Pane erhalten.
    pruneEmptyGroups(pane);
    // 4T-000765 (Epic 3E-000158): ein Reiter, der die Leiste verlaesst, verlaesst
    // auch ihre Auswahl.
    pruneSelection(pane);
    // 4T-002642: Verschieben ist kein Besuch.
    ohneVerlauf(() => {
      activatePane(toPane);
      activateTab(toPane, targetExisting);
    });
    collapseEmptyPanes();
    applyAllLayouts();
    persistState();
    return;
  }

  pane.tabs.splice(fromIdx, 1);
  if (pane.activeIndex >= pane.tabs.length) pane.activeIndex = pane.tabs.length - 1;
  // 4T-000459 (Epic 3E-000085): Gruppen sind pro Tab-Leiste — der Wechsel in die
  // andere Pane beendet die Mitgliedschaft; landet der Tab dort im Inneren
  // eines Gruppen-Blocks, tritt er dieser Gruppe bei (Zusammenhangs-
  // Invariante). Leere Quell-Gruppen werden bereinigt.
  pruneEmptyGroups(pane);
  // 4T-000765 (Epic 3E-000158): dito fuer die Auswahl der Quell-Leiste.
  pruneSelection(pane);

  const insertAt = Math.max(0, Math.min(toIdx, state.panes[toPane].tabs.length));
  tab.groupId = groupIdForInsertion(state.panes[toPane].tabs, insertAt);
  state.panes[toPane].tabs.splice(insertAt, 0, tab);
  state.panes[toPane].activeIndex = insertAt;

  collapseEmptyPanes();
  const newToPane = state.panes.indexOf(state.panes[toPane] || pane);
  activatePane(newToPane >= 0 ? newToPane : 0);
  applyAllLayouts();
  persistState();
}

export function reorderTabWithinPane(paneIdx, fromIdx, toIdx) {
  const pane = state.panes[paneIdx];
  if (!pane || fromIdx === toIdx) return;
  const [tab] = pane.tabs.splice(fromIdx, 1);
  let newIdx = toIdx;
  if (toIdx > fromIdx) newIdx -= 1;
  newIdx = Math.max(0, Math.min(newIdx, pane.tabs.length));
  // 4T-000459 (Epic 3E-000085): Gruppen-Semantik des Ziehens — wer strikt ins
  // Innere eines Gruppen-Blocks faellt, tritt der Gruppe bei; wer den
  // eigenen Block verlaesst, tritt aus (Zusammenhangs-Invariante). Wird die
  // eigene Gruppe dadurch leer, entfaellt sie.
  tab.groupId = groupIdForInsertion(pane.tabs, newIdx, tab.groupId);
  pane.tabs.splice(newIdx, 0, tab);
  pane.activeIndex = newIdx;
  pruneEmptyGroups(pane);
  renderTabbar(paneIdx);
  persistState();
}

// 4T-000765 (Epic 3E-000158): Mehrfach-Auswahl als Block verschieben — das
// Gegenstueck zu reorderTabWithinPane fuer mehr als einen Reiter. Nur
// innerhalb der eigenen Leiste; ueber die Spaltengrenze wandert weiterhin der
// einzelne gezogene Reiter (die Auswahl gehoert zur Leiste).
export function reorderTabsWithinPane(paneIdx, tabIdxList, insertIdx) {
  const pane = state.panes[paneIdx];
  if (!pane) return;
  if (!moveTabsWithinPane(pane, tabIdxList, insertIdx)) return;
  pruneEmptyGroups(pane);
  renderTabbar(paneIdx);
  persistState();
}

// --- Tab-Gruppen-Aktionen (4T-000460, Epic 3E-000085) -----------------------------

// Kopf-Klick: Gruppe zu- oder aufklappen.
// 4T-000767 (Epic 3E-000158): Das Zuklappen gelingt jetzt auch dann, wenn der
// aktive Reiter in der Gruppe liegt — genau der Fall, in dem es am
// nuetzlichsten ist. Er bleibt aktiv, sein Inhalt bleibt im Pane, und der
// Kopf traegt die Aktiv-Kennzeichnung. Der fruehere Aktivierungs-Wechsel
// (4T-000460) entfaellt samt seinem Abbruch fuer den Fall, dass kein anderer
// sichtbarer Reiter existiert.
export function toggleGroupCollapsed(paneIdx, groupId) {
  const pane = state.panes[paneIdx];
  const group = pane ? groupById(pane, groupId) : null;
  if (!group) return;
  group.collapsed = !group.collapsed;
  applyAllLayouts();
  persistState();
}

// Drop auf den Gruppen-Kopf: der Tab tritt der Gruppe bei (ans Block-Ende).
// Cross-Pane laeuft ueber den regulaeren Verschiebe-Pfad (Duplikat-Check,
// Aktivierung, Pane-Kollabierung); die Gruppe wird danach ueber ihr Objekt
// wiedergefunden, weil sich Pane-Indizes durch collapseEmptyPanes
// verschieben koennen.
// 4T-000767 (Epic 3E-000158): Tritt der aktive Reiter einer zugeklappten Gruppe
// bei, bleibt sie zu — die Sichtbarkeits-Garantie ist entfallen.
// 4T-000766 (Epic 3E-000158): tabIdxList traegt eine Mehrfach-Auswahl; sie tritt
// als Ganzes bei (nur innerhalb der eigenen Leiste, die Auswahl gehoert zur
// Leiste). Ohne Liste bleibt es beim gezogenen Reiter.
export function dropTabIntoGroup(fromPane, fromIdx, toPane, groupId, tabIdxList = null) {
  const targetPane = state.panes[toPane];
  const group = targetPane ? groupById(targetPane, groupId) : null;
  if (!group) return;
  if (fromPane === toPane) {
    const menge = Array.isArray(tabIdxList) && tabIdxList.length > 1 ? tabIdxList : [fromIdx];
    if (!addTabsToGroup(targetPane, menge, groupId)) return;
    applyAllLayouts();
    persistState();
    return;
  }
  const range = groupRange(targetPane, groupId);
  moveTabBetweenPanes(fromPane, fromIdx, toPane, range ? range.end + 1 : targetPane.tabs.length);
  const landedPaneIdx = state.panes.findIndex(
    (p) => Array.isArray(p.groups) && p.groups.includes(group),
  );
  if (landedPaneIdx < 0) return;
  const landedPane = state.panes[landedPaneIdx];
  if (landedPane.activeIndex < 0) return;
  addTabToGroup(landedPane, landedPane.activeIndex, groupId);
  applyAllLayouts();
  persistState();
}

// Kopf-Ziehen: die ganze Gruppe an eine neue Position im eigenen Streifen
// (Cross-Pane-Gruppen-Verschiebung ist bewusst nicht im Epic-Umfang).
export function moveGroupInPane(paneIdx, groupId, insertIdx) {
  const pane = state.panes[paneIdx];
  if (!pane) return;
  if (!moveGroupWithinPane(pane, groupId, insertIdx)) return;
  renderTabbar(paneIdx);
  persistState();
}

export function ensurePaneExists(paneIdx) {
  while (state.panes.length <= paneIdx && state.panes.length < MAX_PANES) {
    state.panes.push(createEmptyPane());
  }
}

export function moveActiveTabBetweenPanes(direction) {
  const paneIdx = state.activePaneIndex;
  const pane = state.panes[paneIdx];
  if (!pane || pane.activeIndex < 0) return;
  const tabIdx = pane.activeIndex;
  if (direction === 'right') {
    const targetPane = paneIdx === 0 ? 1 : null;
    if (targetPane === null) return;
    moveTabBetweenPanes(
      paneIdx,
      tabIdx,
      targetPane,
      state.panes[1] ? state.panes[1].tabs.length : 0,
    );
  } else if (direction === 'left') {
    if (paneIdx === 0) return;
    moveTabBetweenPanes(paneIdx, tabIdx, 0, state.panes[0].tabs.length);
  }
}

// Baut aus einem einzelnen Tab einen Single-Pane-Snapshot, wie ihn der
// Main-Prozess als initialPanes fuer ein neues Fenster erwartet.
export function singlePaneSnapshotFromTab(tab) {
  return [
    {
      paths: [tab.path],
      activeIndex: 0,
      tabSettings: [
        {
          viewMode: tab.viewMode,
          wrapLines: tab.wrapLines,
          showLineNumbers: tab.showLineNumbers,
          showFoldGutter: tab.showFoldGutter,
          // 4T-000070: Scroll-Synchronisation pro Tab.
          scrollSyncEnabled: !!tab.scrollSyncEnabled,
        },
      ],
    },
  ];
}

export async function copyTabToNewWindow(paneIdx, tabIdx) {
  const pane = state.panes[paneIdx];
  if (!pane) return;
  const tab = pane.tabs[tabIdx];
  if (!tab) return;
  // 4T-000213: Handbuch-Tabs sind pfadlos — der Pfad-Snapshot wuerde im
  // neuen Fenster leer ausgehen. Transfer ueber den Payload-Mechanismus;
  // das Zielfenster oeffnet die Seite regulaer (frischer Inhalt).
  // 4T-000277: System-Seiten (Einstellungen) analog.
  if (tab.manualPage || tab.systemPage) {
    await api.openNewWindow([], buildTabPayload(tab));
    return;
  }
  await api.openNewWindow(singlePaneSnapshotFromTab(tab));
}

// 4T-003420: Den Quell-Reiter nach dem Transfer schließen, an der Stelle, die er
// dann hat. Ist er inzwischen geschlossen, bleibt nichts zu tun. Ohne Rückfrage
// schließt er nur, solange sein Text der übergebene ist: Was während des
// Transfers noch getippt wurde, kennt das andere Fenster nicht. Offene Eingaben
// gehen deshalb vor dem Vergleich in den Text ein, und in beiden Verschiebe-
// Wegen schon vor der Nutzlast.
async function schliesseNachTransfer(tab, nutzlast) {
  const ort = findeReiterOrt(tab);
  if (!ort || !uebernimmOffeneEingaben(ort.paneIdx)) return;
  const skipDirtyCheck = (tab.content || '') === nutzlast.content;
  await closeTab(ort.paneIdx, ort.tabIdx, { skipDirtyCheck });
}

export async function moveTabToNewWindow(paneIdx, tabIdx) {
  const pane = state.panes[paneIdx];
  if (!pane) return;
  const tab = pane.tabs[tabIdx];
  if (!tab) return;
  // R4-03 (4T-000170): Transfer ueber den Payload-Mechanismus (buildTabPayload
  // traegt content/dirty/editMode), nicht ueber den Pfad-Snapshot. Vorher las
  // das neue Fenster nur von Platte: dirty Buffer ging verloren, Unbenannt-
  // Tabs (path null) komplett. Der Main reicht den Payload nach
  // did-finish-load an das neue Fenster durch (gepufferter Append-Pfad).
  // Erst Fenster oeffnen, dann Tab schliessen. So bleibt die Datei waehrend
  // des Uebergangs sicher in mindestens einem Fenster offen — der File-Watcher
  // im Main-Prozess macht das ueber Refcounting korrekt.
  if (!uebernimmOffeneEingaben(paneIdx)) return;
  const nutzlast = buildTabPayload(tab);
  await api.openNewWindow([], nutzlast);
  await schliesseNachTransfer(tab, nutzlast);
}

// 4T-000012: Tab-Payload fuer den Transfer in ein bestehendes Fenster. Im
// Gegensatz zu singlePaneSnapshotFromTab traegt dieser Snapshot auch den
// aktuellen (ggf. dirty) Buffer-Inhalt sowie editMode mit, damit die Bearbeitung
// im Zielfenster nahtlos weitergeht.
export function buildTabPayload(tab) {
  return {
    path: tab.path || null,
    content: tab.content || '',
    dirty: !!tab.dirty,
    // 4T-000213: Seiten-Kennung der Handbuch-Tabs wandert mit; das
    // Zielfenster oeffnet die Seite ueber openManualPage (inkl.
    // Einfach-Instanz-Pruefung) statt einen Unbenannt-Tab anzulegen.
    manualPage: tab.manualPage || null,
    // 4T-000277: Kennung der System-Seiten (Einstellungen) analog.
    systemPage: tab.systemPage || null,
    settings: {
      viewMode: tab.viewMode,
      wrapLines: tab.wrapLines,
      showLineNumbers: tab.showLineNumbers,
      showFoldGutter: tab.showFoldGutter,
      editMode: !!tab.editMode,
      // 4T-000017: Zoom des Tabs wandert mit (analog zu View-Modus und Edit-Mode).
      zoom: tab.zoom ?? DEFAULT_ZOOM,
      // 4T-000070: Scroll-Synchronisation pro Tab.
      scrollSyncEnabled: !!tab.scrollSyncEnabled,
    },
    untitledIndex: tab.untitledIndex || null,
  };
}

// 4T-000012: Tab in ein bereits offenes Zielfenster kopieren. Der Quell-Tab
// bleibt unveraendert offen.
export async function copyTabToWindow(targetWindowId, paneIdx, tabIdx) {
  const pane = state.panes[paneIdx];
  if (!pane) return;
  const tab = pane.tabs[tabIdx];
  if (!tab) return;
  const result = await api.appendTabToWindow(targetWindowId, buildTabPayload(tab));
  if (!result || !result.ok) {
    // 4T-000323: Bereichs-Grenze des Ziel-Fensters unterscheiden.
    const key =
      result && result.reason === 'outside-area'
        ? 'statusbar.outsideAreaFile'
        : 'statusbar.targetWindowGone';
    showStatusbarHint(key, { duration: 2500, error: true });
  }
}

// 4T-000012: Tab in ein bereits offenes Zielfenster verschieben. Erst kopieren,
// und nur bei Erfolg den Quell-Tab schliessen (skipDirtyCheck, weil der Inhalt
// inkl. dirty Buffer mitwandert).
export async function moveTabToWindow(targetWindowId, paneIdx, tabIdx) {
  const pane = state.panes[paneIdx];
  if (!pane) return;
  const tab = pane.tabs[tabIdx];
  if (!tab) return;
  if (!uebernimmOffeneEingaben(paneIdx)) return;
  const nutzlast = buildTabPayload(tab);
  const result = await api.appendTabToWindow(targetWindowId, nutzlast);
  if (!result || !result.ok) {
    // 4T-000323: Bereichs-Grenze des Ziel-Fensters unterscheiden.
    const key =
      result && result.reason === 'outside-area'
        ? 'statusbar.outsideAreaFile'
        : 'statusbar.targetWindowGone';
    showStatusbarHint(key, { duration: 2500, error: true });
    return;
  }
  await schliesseNachTransfer(tab, nutzlast);
}

// 4T-000012: Vom Main empfangenes Append-Event verarbeiten. Fuegt den Tab in der
// aktiven Pane an und aktiviert ihn. Wenn der Pfad in irgendeiner Pane schon
// offen ist, wird der bestehende Tab aktiviert (kein Duplikat); ein eventuell
// dirty Buffer aus dem Quell-Fenster wird in diesem Fall in den bestehenden
// Editor uebernommen, damit die Bearbeitung nicht verloren geht.
export async function handleAppendTabFromOtherWindow(payload) {
  const targetPane = state.activePaneIndex;
  if (targetPane < 0 || targetPane >= state.panes.length) return;
  const settings = payload.settings || {};

  // 4T-000213: Handbuch-Tab aus einem anderen Fenster — die Seite regulaer
  // oeffnen (aktiviert einen bereits offenen Tab statt zu duplizieren);
  // der Inhalt wird frisch geladen bzw. generiert, nicht aus dem Payload
  // uebernommen (Sprache dieses Fensters zaehlt).
  if (payload.manualPage) {
    await openManualPage(payload.manualPage);
    return;
  }

  // 4T-000277: System-Seite (Einstellungen) aus einem anderen Fenster — die
  // Seite regulaer oeffnen (aktiviert einen bereits offenen Tab statt zu
  // duplizieren); Formular-Zustand wandert bewusst nicht mit.
  if (payload.systemPage) {
    openSystemPage(payload.systemPage);
    return;
  }

  if (payload.path) {
    const existing = findTabAcrossPanes(state.panes, payload.path);
    if (existing) {
      const target = state.panes[existing.paneIdx].tabs[existing.tabIdx];
      if (
        payload.dirty &&
        typeof payload.content === 'string' &&
        target.content !== payload.content
      ) {
        // W-13 (4T-000308): Traegt der Ziel-Tab selbst ungespeicherte
        // Aenderungen, den Quell-Buffer nicht stillschweigend uebernehmen,
        // sondern den Nutzer fragen (Konflikt-Dialog wie beim Auto-Reload).
        let takeIncoming = true;
        if (target.dirty) {
          const choice = await withDialog(() => api.confirmConflict({ detail: payload.path }));
          takeIncoming = choice === 'reload';
        }
        if (takeIncoming) {
          // R4-01 (4T-000170): KEIN manueller view.dispatch hier. Der Editor der
          // Pane zeigt zu diesem Zeitpunkt noch den bisherigen aktiven Tab;
          // ein Dispatch wuerde ueber den updateListener dessen Inhalt
          // ueberschreiben (stille Korruption, Auto-Save persistiert sie).
          // target.content setzen genuegt: activateTab unten laesst
          // syncEditorForPane den Editor aus tab.content befuellen.
          target.content = payload.content;
          // 4T-003450: Ungespeicherter Text ist immer vollständig geladen worden;
          // die Lücke des bisherigen Textes gilt für ihn nicht.
          target.textUnvollstaendig = false;
          target.keinUtf8 = false; // 4T-003456: ebenso
          target.dirty = target.content !== target.originalContent;
        }
      }
      activatePane(existing.paneIdx);
      activateTab(existing.paneIdx, existing.tabIdx);
      return;
    }
    try {
      const data = await api.readFile(payload.path);
      // W-01 (4T-000309): {ok,error}-Vertrag — Lesefehler ueber den catch, der
      // den dirty Buffer als missing-Tab uebernimmt (B-03).
      if (!data || !data.ok) throw new Error((data && data.error) || 'read failed');
      const tab = createTab(data.path, data.content, settings);
      tab.editMode = !!settings.editMode;
      if (payload.dirty && typeof payload.content === 'string') {
        tab.content = payload.content;
        tab.dirty = tab.content !== tab.originalContent;
      } else {
        // 4T-003450: Der Text stammt aus diesem Lesen, also gilt auch dessen
        // Zustand; sonst wäre ein Dokument mit fehlendem Teil hier bearbeitbar.
        // Ungespeicherter Text des Quell-Fensters ist davon nicht betroffen.
        uebernimmLeseZustand(tab, data);
        weiseTextLueckeAb(tab);
      }
      state.panes[targetPane].tabs.push(tab);
      activateTab(targetPane, state.panes[targetPane].tabs.length - 1);
    } catch {
      // B-03 (4T-000308): Ziel-Datei nicht lesbar. Trug der transferierte Tab
      // einen ungespeicherten Buffer, ist der Quell-Tab bereits geschlossen
      // (skipDirtyCheck) — den Inhalt aus dem Payload als missing-Tab
      // uebernehmen statt zu verwerfen (sonst Datenverlust in beiden
      // Fenstern). originalContent leer halten, damit der Dirty-Schutz greift
      // (Muster R4-03 im Unbenannt-Pfad).
      if (payload.dirty && typeof payload.content === 'string') {
        const tab = createTab(payload.path, payload.content, settings);
        tab.editMode = !!settings.editMode;
        tab.missing = true;
        tab.originalContent = '';
        tab.dirty = (tab.content || '') !== '';
        state.panes[targetPane].tabs.push(tab);
        activateTab(targetPane, state.panes[targetPane].tabs.length - 1);
      } else {
        showStatusbarHint('statusbar.targetFileMissing', { duration: 2500, error: true });
      }
    }
    return;
  }

  // Unbenannt-Tab: lokalen Counter fortzaehlen, damit die Nummer im Zielfenster
  // konsistent zu dessen anderen Unbenannt-Tabs ist.
  const tab = createTab(null, payload.content || '', settings);
  tab.editMode = settings.editMode !== undefined ? !!settings.editMode : true;
  tab.untitledIndex = state.untitledCounter++;
  // R4-03 (4T-000170): Transferierter Unbenannt-Inhalt ist ungespeichert.
  // createTab setzt originalContent = content; damit wuerde der naechste
  // Editor-Sync dirty auf false normalisieren und der Close-Dialog-Schutz
  // entfiele (stiller Verlust beim Schliessen). originalContent leer halten.
  tab.originalContent = '';
  tab.dirty = (tab.content || '') !== '';
  state.panes[targetPane].tabs.push(tab);
  activateTab(targetPane, state.panes[targetPane].tabs.length - 1);
}
