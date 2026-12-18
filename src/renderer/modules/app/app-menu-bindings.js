// Menue-Aktionen des Main-Prozesses: Klicks auf Menue-Eintraege kommen per
// IPC im Renderer an und rufen dieselben Funktionen wie die Kommando-Handler.
//
// Auszug aus app-init.js, 4T-001001 (Epic 3E-000196).
'use strict';

import { api } from './api.js';
import { state, toggleFocusMode, toggleTypewriterScroll } from './app-state.js';
import { paneEditors } from '../editor/editor.js';
import { scheduleLint } from '../editor/editor-lint.js';
// 4T-001654 (Epic 3E-000287): Karte auf der Canvas-Flaeche anlegen.
import {
  legeCanvasFormAn,
  legeCanvasGruppeAn,
  legeCanvasKarteAn,
  legeCanvasVerweisKarteAn,
  legeCanvasBildKarteAn,
  verschiebeCanvasElement,
} from '../canvas/canvas-pane.js';
// 4T-001849 (Epic 3E-000110): Karte auf der Kanban-Tafel anlegen.
import {
  archiviereKanbanKarte,
  legeKanbanKarteAn,
  legeKanbanSpalteAn,
  oeffneKanbanTafelEinstellungen,
} from '../kanban/kanban-pane.js';
// 4T-001852 (Epic 3E-000110): die beiden Wege zu einer Tafel.
import { legeNeueTafelAn, wandleInTafelUm } from '../kanban/kanban-anlegen.js';
import { schalteKanbanAnzeige } from '../kanban/kanban-anzeige-schalter.js';
// 4T-002162 (Epic 3E-000149): Start der Vorfuehrung aus dem Menue.
import { beendeVorfuehrung, starteVorfuehrung } from '../presentation/presentation-vorfuehrung.js';
import { starteVorfuehrungImFenster } from '../presentation/presentation-publikum.js';
import { starteReferentenAnsicht } from '../presentation/presentation-referent.js';
import { schalteUebersicht } from '../presentation/presentation-uebersicht.js';
// 4T-002282 (Epic 3E-000348): Dialog «Gestaltung dieser Präsentation…».
import { oeffneGestaltungDerSpalte } from '../presentation/presentation-gestaltung-start.js';
// 4T-002163 (Epic 3E-000149): neue Praesentation und die Ausgaben des Foliensatzes.
import { legeNeuePraesentationAn } from '../presentation/presentation-anlegen.js';
import { exportiereFoliensatzAlsHtml, exportiereFoliensatzAlsPdf } from '../views/folien-export.js';
import { exportiereFoliensatzAlsPptx } from '../views/folien-export-pptx.js';
import { exportiereFoliensatzAlsBilder } from '../views/folien-export-bilder.js';
// 4T-002024 (Epic 3E-000192): Diagramm einfügen und bearbeiten.
import { runChartEdit, runChartInsert } from '../charts/chart-commands.js';
import { starteCanvasVerbindung } from '../panels/panel-canvas-liste.js';
import { toggleOutlinePanel } from '../panels/panel-outline.js';
import { toggleOutgoingPanel } from '../panels/panel-outgoing.js';
import { activateBacklinksFor, toggleBacklinksPanel } from '../panels/panel-backlinks.js';
import { scheduleSubpagesRender } from '../panels/panel-subpages.js';
import { toggleSidebarCollapse } from '../panels/sidebar-collapse.js';
import { toggleBookmarksPanel } from '../bookmarks/bookmarks.js';
import { addBookmarkForActiveFile } from '../bookmarks/bookmarks-actions.js';
import { openDialog, reportMenuStateNow } from '../tabs/tabs.js';
import { refreshVisibleFrontmatterQueries } from '../query/frontmatter-query-view.js';
import {
  createSubpageForActiveFile,
  detachActiveSubpage,
  handleFileRenamed,
  rejoinActiveDocumentParts,
  renameActiveFile,
} from '../views/file-actions.js';
import { handleLinkUpdateApplied } from '../views/link-update.js';
import { exportActiveTabAsPdf } from '../views/pdf-export.js';
import { exportActiveTabAsHtml } from '../views/html-export.js';
// 4T-001479 (Epic 3E-000177): Druck ueber den Systemdialog.
import { printActiveTab } from '../views/print.js';
// 4T-001806 (Epic 3E-000292): Einlesen einer JSON-Canvas-Datei.
import { importJsonCanvasFiles } from '../views/canvas-import.js';
import {
  exportCurrentCanvasAsJsonCanvas,
  exportCurrentTabAsPortable,
  saveCurrentTab,
  saveCurrentTabAs,
} from '../views/save-export.js';
// 4T-001587 (Epic 3E-000160): Ausgabe der eigenen Einrichtung.
import { exportSetup } from '../views/setup-export.js';
// 4T-001592 (Epic 3E-000129): Ausgabe der Sprach-Vorlage.
import {
  exportLocaleTemplate,
  importLocale,
  removeLocale,
  updateLocale,
} from '../views/locale-template.js';
// 4T-001588 (Epic 3E-000160): Einlesen der eigenen Einstellungen.
import { importSetup } from '../views/setup-import.js';
import { newUntitledTab } from '../views/untitled-tabs.js';
import {
  setViewMode,
  toggleEditMode,
  toggleShowFoldGutter,
  toggleShowLineNumbers,
  toggleWrapLines,
} from '../views/views.js';
import { showAbout } from '../dialogs/dialogs.js';
import { newFileFromTemplate } from '../templates.js';
import { closeWorkspace, createWorkspace, saveWorkspaceAs } from './workspaces.js';
// 4T-002227 (Epic 3E-000356): «Arbeitsbereiche verwalten…» öffnet die Seite
// «Arbeitsbereiche» statt des abgelösten Pop-ups.
import { openWorkspacesPage } from './workspaces-page.js';
import { refreshVisibleEventsAggregations } from '../events/events-aggregation.js';
import {
  openJournalEntryForDate,
  openTodayJournalEntry,
  uebertrageOffeneAufgaben,
} from '../calendar/journals.js';
import { openHistoryPageForActiveTab } from '../views/history-page.js';
import { openAreaGraphTab } from '../graph/graph-tab.js';
import { openAreaStatsPage } from '../area-stats-page.js';
import { openMemoryPage } from '../memory-page.js';
import { oeffneDatenbankUebersicht } from '../database/datenbank-uebersicht-seite.js';
import { tabelleAlsCsvAusgeben } from '../database/csv-export.js';
import { csvInTabelleEinlesen } from '../database/csv-import.js';
import { datenbankAlsPaketAusgeben } from '../database/paket-export.js';
import { paketEinlesen } from '../database/paket-import.js';
import { showCommandPalette } from '../command-palette.js';
import { geheVor, geheZurueck } from '../views/navigation-verlauf-bedienung.js';
import { zeigeDateiOeffnen } from '../datei-oeffnen.js';
import { moveActiveChapterFile } from '../books/book-repair.js';
import { renderTags } from '../editor/autocomplete-help.js';
import { openManualPage } from '../manual.js';
import { startTour } from '../tour/tour.js';
import { refreshVisiblePerspectiveScripts } from '../query/perspective-script-view.js';
import {
  applyAppearanceVars,
  mergeAppearanceSnapshot,
  openSettingsPage,
} from '../settings/settings-page.js';
import { toggleAutoSaveSetting, toggleRestoreSessionSetting } from './app-commands.js';

/**
 * Registriert die Menue-Kanaele des Fensters (Teil der bindUi-Sequenz).
 */
export function bindMenuEvents() {
  // Menue-Aktionen vom Main-Prozess. Klicks auf Menue-Eintraege werden ueber
  // IPC an den Renderer geschickt, der dieselben Funktionen aufruft, die auch
  // an die Kommando-Handler gebunden sind (die fruehere Toolbar ist seit
  // 4T-000002 nicht mehr in der UI).
  api.onMenuNew(() => newUntitledTab());
  // 4T-000319 (Epic 3E-000057): 'Datei -> Neue Applikation'.
  api.onMenuNewApplication(() => api.newApplication());
  // 4T-001738 (Epic 3E-000308): 'Datei -> Neues Fenster' — dieselbe Handlung
  // wie das Kommando window.newWindow: der bestehende Kanal ohne Panes und
  // ohne Reiter-Nutzlast, damit das neue Fenster mit einem einzelnen
  // unbenannten Reiter startet (E5, E6).
  if (typeof api.onMenuNewWindow === 'function') {
    api.onMenuNewWindow(() => api.openNewWindow([]));
  }
  // 4T-000322 (Epic 3E-000058): 'Datei -> Bereich oeffnen.../Bereich schliessen'.
  api.onMenuOpenArea(() => api.openArea());
  // 4T-000632 (Epic 3E-000102): Demo-Area erstellen (Dialog und Ablauf im Main).
  if (typeof api.onMenuCreateDemoArea === 'function') {
    api.onMenuCreateDemoArea(() => api.createDemoArea());
  }
  api.onMenuCloseArea(() => api.closeArea());
  // 4T-000887 (Befund L-04): 'Buch und Buecherregal -> Kapitel-Datei
  // verschieben...' — derselbe Pfad wie Kommando-Palette und Kontextmenue des
  // Inhaltsverzeichnisses (Ordner-Dialog im Main, Hinweis ohne Kapitel).
  if (typeof api.onMenuMoveChapterFile === 'function') {
    api.onMenuMoveChapterFile(() => moveActiveChapterFile(state.activePaneIndex));
  }
  // 4T-000538 (Epic 3E-000098): Arbeitsbereichs-Aktionen aus dem Datei-Menue
  // (Dialoge im Renderer, Lebenszyklus im Main).
  api.onMenuWorkspaceSaveAs(() => {
    void saveWorkspaceAs();
  });
  api.onMenuWorkspaceCreate(() => {
    void createWorkspace();
  });
  api.onMenuWorkspaceClose(() => closeWorkspace());
  api.onMenuWorkspaceManage(() => openWorkspacesPage());
  api.onMenuOpenFile(() => openDialog());
  // 4T-000338 (Epic 3E-000061): 'Datei -> Neue Unterseite...'.
  api.onMenuNewSubpage(() => createSubpageForActiveFile());
  // 4T-000426 (Epic 3E-000080): 'Datei -> Neue Datei aus Vorlage...'.
  api.onMenuNewFromTemplate(() => newFileFromTemplate());
  // 4T-000433 (Epic 3E-000081): 'Datei -> Heutiger Journal-Eintrag' und
  // 'Datei -> Journal-Eintrag fuer Datum...'.
  api.onMenuJournalToday(() => openTodayJournalEntry());
  api.onMenuJournalForDate(() => openJournalEntryForDate());
  // 4T-002738 (Epic 3E-000396): 'Datei -> Offene Aufgaben in den aktuellen
  // Journal-Eintrag uebertragen'.
  api.onMenuJournalCarryOver(() => {
    void uebertrageOffeneAufgaben();
  });
  // 4T-000339 (Epic 3E-000061): 'Datei -> Umbenennen...' plus zentraler
  // Nachzug nach einem Umbenennen (Broadcast aus dem Main).
  api.onMenuRenameFile(() => renameActiveFile());
  // 4T-000774 (Epic 3E-000128): 'Datei -> Von der uebergeordneten Seite loesen...'.
  api.onMenuDetachSubpage(() => detachActiveSubpage());
  // 4T-001293 (Epic 3E-000224): 'Datei -> Teile wieder vereinen...'.
  api.onMenuRejoinParts(() => rejoinActiveDocumentParts());
  api.onFileRenamed((payload) => {
    if (payload) handleFileRenamed(payload.oldPath, payload.newPath);
  });
  // 4T-000345 (Epic 3E-000062): angewendetes Link-Update nachziehen (nicht-dirty
  // Tabs neu laden, dirty Tabs Buffer-Fix als Undo-Transaktion).
  api.onLinkUpdateApplied((payload) => {
    if (payload) handleLinkUpdateApplied(payload);
  });
  api.onMenuViewChange((mode) => setViewMode(mode));
  // 4T-001654 (Epic 3E-000287): 'Ansicht -> Karte auf der Flaeche anlegen'.
  if (typeof api.onMenuCanvasAddCard === 'function') {
    api.onMenuCanvasAddCard(() => legeCanvasKarteAn(state.activePaneIndex));
  }
  // 4T-001849 (Epic 3E-000110): 'Ansicht -> Karte auf der Tafel anlegen'.
  if (typeof api.onMenuKanbanAddCard === 'function') {
    api.onMenuKanbanAddCard(() => legeKanbanKarteAn(state.activePaneIndex));
  }
  // 4T-001906 (Epic 3E-000318): 'Ansicht -> Kanban-Tafel -> Karte archivieren'.
  if (typeof api.onMenuKanbanArchiveCard === 'function') {
    api.onMenuKanbanArchiveCard(() => archiviereKanbanKarte(state.activePaneIndex));
  }
  // 4T-001955 (Epic 3E-000319): 'Ansicht -> Kanban-Tafel -> Einstellungen dieser Tafel…'.
  if (typeof api.onMenuKanbanBoardSettings === 'function') {
    api.onMenuKanbanBoardSettings(() => oeffneKanbanTafelEinstellungen(state.activePaneIndex));
  }
  // 4T-001851 (Epic 3E-000110): 'Ansicht -> Spalte auf der Tafel anlegen'.
  if (typeof api.onMenuKanbanAddColumn === 'function') {
    api.onMenuKanbanAddColumn(() => legeKanbanSpalteAn(state.activePaneIndex));
  }
  // 4T-001852 (Epic 3E-000110): die beiden Eintraege des Untermenues
  // 'Ansicht -> Kanban-Tafel'.
  if (typeof api.onMenuKanbanNewBoard === 'function') {
    api.onMenuKanbanNewBoard(() => legeNeueTafelAn());
  }
  if (typeof api.onMenuKanbanConvertToBoard === 'function') {
    api.onMenuKanbanConvertToBoard(() => wandleInTafelUm(state.activePaneIndex));
  }
  // 4T-002162 (Epic 3E-000149): 'Ansicht -> Praesentation -> Vorfuehrung starten'.
  if (typeof api.onMenuPresentationStart === 'function') {
    api.onMenuPresentationStart(() => starteVorfuehrung(state.activePaneIndex));
  }
  // 4T-002278 (Epic 3E-000348): 'Vorführung im eigenen Fenster' und
  // 'Vorführung beenden' im selben Untermenü.
  if (typeof api.onMenuPresentationStartWindow === 'function') {
    api.onMenuPresentationStartWindow(() => starteVorfuehrungImFenster(state.activePaneIndex));
  }
  // 4T-002279 (Epic 3E-000348): Referenten-Ansicht über das Menü.
  if (typeof api.onMenuPresentationPresenter === 'function') {
    api.onMenuPresentationPresenter(() => starteReferentenAnsicht(state.activePaneIndex));
  }
  // 4T-002280 (Epic 3E-000348): Folien-Übersicht über das Menü.
  if (typeof api.onMenuPresentationOverview === 'function') {
    api.onMenuPresentationOverview(() => schalteUebersicht(state.activePaneIndex));
  }

  if (typeof api.onMenuPresentationStop === 'function') {
    api.onMenuPresentationStop(() => beendeVorfuehrung());
  }
  // 4T-002282 (Epic 3E-000348): 'Gestaltung dieser Präsentation…' im selben
  // Untermenü.
  if (typeof api.onMenuPresentationGestaltung === 'function') {
    api.onMenuPresentationGestaltung(() => oeffneGestaltungDerSpalte(state.activePaneIndex));
  }
  // 4T-001904 (Epic 3E-000318): die Häkchen der Anzeige-Schalter im Untermenü
  // 'Ansicht -> Kanban-Tafel'. Ein Kanal für alle Schalter; das Menü nennt das
  // Kommando, derselbe Weg wie aus der Kommando-Palette.
  if (typeof api.onMenuKanbanSchalter === 'function') {
    api.onMenuKanbanSchalter((kommando) => schalteKanbanAnzeige(kommando));
  }
  // 4T-002024 (Epic 3E-000192): 'Ansicht -> Diagramm -> Diagramm zu dieser
  // Tabelle einfügen' und '… -> Diagramm bearbeiten'.
  if (typeof api.onMenuChartInsert === 'function') {
    api.onMenuChartInsert(() => runChartInsert(state.activePaneIndex));
  }
  if (typeof api.onMenuChartEdit === 'function') {
    api.onMenuChartEdit(() => runChartEdit(state.activePaneIndex));
  }
  // 4T-001701 (Epic 3E-000288): 'Form auf der Flaeche anlegen' und die vier
  // Stapel-Befehle des gewaehlten Elements.
  if (typeof api.onMenuCanvasAddShape === 'function') {
    api.onMenuCanvasAddShape(() => legeCanvasFormAn(state.activePaneIndex));
  }
  // 4T-001702 (Epic 3E-000288): 'Gruppe auf der Flaeche anlegen'.
  if (typeof api.onMenuCanvasAddGroup === 'function') {
    api.onMenuCanvasAddGroup(() => legeCanvasGruppeAn(state.activePaneIndex));
  }
  // 4T-001747 (Epic 3E-000289): 'Verweis-Karte auf der Flaeche anlegen'.
  if (typeof api.onMenuCanvasAddLinkCard === 'function') {
    api.onMenuCanvasAddLinkCard(() => legeCanvasVerweisKarteAn(state.activePaneIndex));
  }
  // 4T-001748 (Epic 3E-000289): 'Bild-Karte auf der Flaeche anlegen'.
  if (typeof api.onMenuCanvasAddImageCard === 'function') {
    api.onMenuCanvasAddImageCard(() => legeCanvasBildKarteAn(state.activePaneIndex));
  }
  // 4T-001770 (Epic 3E-000290): 'Verbindung auf der Flaeche anlegen' — das
  // Kommando startet die Ziel-Wahl in der Karten-Liste.
  if (typeof api.onMenuCanvasAddConnection === 'function') {
    api.onMenuCanvasAddConnection(() => starteCanvasVerbindung(state.activePaneIndex));
  }
  if (typeof api.onMenuCanvasStack === 'function') {
    api.onMenuCanvasStack((befehl) => verschiebeCanvasElement(state.activePaneIndex, befehl));
  }
  api.onMenuToggleLineNumbers(() => toggleShowLineNumbers());
  api.onMenuToggleWordWrap(() => toggleWrapLines());
  if (typeof api.onMenuToggleFoldGutter === 'function') {
    api.onMenuToggleFoldGutter(() => toggleShowFoldGutter());
  }
  api.onMenuSave(() => saveCurrentTab());
  api.onMenuSaveAs(() => saveCurrentTabAs());
  // 4T-000041: Export 'Portables Markdown...'.
  if (typeof api.onMenuExportPortable === 'function') {
    api.onMenuExportPortable(() => exportCurrentTabAsPortable());
  }
  // 4T-001805 (Epic 3E-000292): Export 'Canvas-Flaeche als JSON Canvas...'.
  if (typeof api.onMenuExportJsonCanvas === 'function') {
    api.onMenuExportJsonCanvas(() => exportCurrentCanvasAsJsonCanvas());
  }
  // 4T-001806 (Epic 3E-000292): Import 'JSON-Canvas-Datei...'.
  if (typeof api.onMenuImportJsonCanvas === 'function') {
    api.onMenuImportJsonCanvas(() => importJsonCanvasFiles());
  }
  // 4T-001587 (Epic 3E-000160): 'Datei -> Einstellungen -> Exportieren...'.
  if (typeof api.onMenuExportSetup === 'function') {
    api.onMenuExportSetup(() => exportSetup());
  }
  // 4T-001588 (Epic 3E-000160): 'Datei -> Einstellungen -> Importieren...'.
  if (typeof api.onMenuImportSetup === 'function') {
    api.onMenuImportSetup(() => importSetup());
  }
  // 4T-001592 (Epic 3E-000129): 'Datei -> Sprach-Vorlage...'.
  if (typeof api.onMenuExportLocaleTemplate === 'function') {
    api.onMenuExportLocaleTemplate(() => exportLocaleTemplate());
  }
  // 4T-001593 (Epic 3E-000129): 'Datei -> Eigene Sprache einspielen...'.
  if (typeof api.onMenuImportLocale === 'function') {
    api.onMenuImportLocale(() => importLocale());
  }
  // 4T-001594 (Epic 3E-000129): 'Datei -> Eigene Sprache -> Entfernen...'.
  if (typeof api.onMenuRemoveLocale === 'function') {
    api.onMenuRemoveLocale(() => removeLocale());
  }
  // 4T-001596 (Epic 3E-000129): 'Datei -> Eigene Sprache -> Aktualisieren...'.
  if (typeof api.onMenuUpdateLocale === 'function') {
    api.onMenuUpdateLocale(() => updateLocale());
  }
  // 4T-000303 (Epic 3E-000054): Export 'Als PDF exportieren...'.
  if (typeof api.onMenuExportPdf === 'function') {
    api.onMenuExportPdf(() => exportActiveTabAsPdf());
  }
  // 4T-002167 (Epic 3E-000347): Export 'Als HTML exportieren...'.
  if (typeof api.onMenuExportHtml === 'function') {
    api.onMenuExportHtml(() => exportActiveTabAsHtml());
  }
  // 4T-002163 (Epic 3E-000149): 'Ansicht -> Praesentation -> Neue Praesentation'
  // und 'Exportieren -> Foliensatz als PDF/HTML exportieren'.
  if (typeof api.onMenuPresentationNew === 'function') {
    api.onMenuPresentationNew(() => legeNeuePraesentationAn(newUntitledTab));
  }
  if (typeof api.onMenuPresentationExportPdf === 'function') {
    api.onMenuPresentationExportPdf(() => exportiereFoliensatzAlsPdf());
  }
  if (typeof api.onMenuPresentationExportHtml === 'function') {
    api.onMenuPresentationExportHtml(() => exportiereFoliensatzAlsHtml());
  }
  // 4T-002294 (Epic 3E-000349): 'Exportieren -> Foliensatz als PowerPoint exportieren'.
  if (typeof api.onMenuPresentationExportPptx === 'function') {
    api.onMenuPresentationExportPptx(() => exportiereFoliensatzAlsPptx());
  }
  // 4T-002295 (Epic 3E-000349): 'Exportieren -> Foliensatz als Bilder exportieren'.
  if (typeof api.onMenuPresentationExportImages === 'function') {
    api.onMenuPresentationExportImages(() => exportiereFoliensatzAlsBilder());
  }
  // 4T-001479 (Epic 3E-000177): Menue-Eintrag 'Drucken...'.
  if (typeof api.onMenuPrint === 'function') {
    api.onMenuPrint(() => printActiveTab());
  }
  // 4T-000207: gemeinsamer Toggle-Pfad mit dem Kommando file.toggleAutoSave.
  api.onMenuToggleAutoSave(() => toggleAutoSaveSetting());
  // 4T-000216: Hilfe-Menue-Eintrag oeffnet die Handbuch-Ueberblicksseite.
  api.onMenuOpenHelp(() => openManualPage('overview'));
  api.onMenuOpenAbout(() => showAbout());
  // 4T-000644 (Epic 3E-000127): Hilfe -> Produkt-Tour startet die geführte Tour
  // (parameterloser Aufruf = manueller Start).
  if (typeof api.onMenuStartTour === 'function') {
    api.onMenuStartTour(() => startTour());
  }
  // 4T-000277: Menue-Eintrag Datei -> Einstellungen oeffnet die Seite.
  if (typeof api.onMenuOpenSettings === 'function') {
    api.onMenuOpenSettings(() => openSettingsPage());
  }
  // 4T-000333 (Epic 3E-000060): Ansicht -> Dokument-Historie oeffnet die
  // Historien-Ansicht des aktiven Dokuments.
  if (typeof api.onMenuOpenHistory === 'function') {
    api.onMenuOpenHistory(() => openHistoryPageForActiveTab());
  }
  // 4T-000620 (Epic 3E-000117): Ansicht -> Bereichs-Statistik oeffnet die
  // Kennzahlen-Seite (und erhebt bei bereits offener Seite neu).
  if (typeof api.onMenuOpenAreaStats === 'function') {
    api.onMenuOpenAreaStats(() => openAreaStatsPage());
  }
  // 4T-001759 (Epic 3E-000253): Ansicht -> Uebersicht der Datenbank oeffnet die
  // Uebersichts-Seite (ohne gebundenen Bereich bleibt es beim Hinweis).
  if (typeof api.onMenuOpenDatabaseOverview === 'function') {
    api.onMenuOpenDatabaseOverview(() => oeffneDatenbankUebersicht());
  }
  // 4T-002634: Datei -> Exportieren -> Tabelle als CSV-Datei.
  if (typeof api.onMenuDatabaseExportCsv === 'function') {
    api.onMenuDatabaseExportCsv(() => void tabelleAlsCsvAusgeben());
  }
  // 4T-002635: Datei -> Importieren -> CSV-Datei in eine Tabelle.
  if (typeof api.onMenuDatabaseImportCsv === 'function') {
    api.onMenuDatabaseImportCsv(() => void csvInTabelleEinlesen());
  }
  // 4T-002769: Datei -> Exportieren -> Datenbank als Paket.
  if (typeof api.onMenuDatabaseExportPaket === 'function') {
    api.onMenuDatabaseExportPaket(() => void datenbankAlsPaketAusgeben());
  }
  // 4T-002771: Datei -> Importieren -> Paket einer Datenbank.
  if (typeof api.onMenuDatabaseImportPaket === 'function') {
    api.onMenuDatabaseImportPaket(() => void paketEinlesen());
  }
  // 4T-001599 (Epic 3E-000191): Ansicht -> My Extended Memory oeffnet die Seite
  // der eingetragenen Gefaesse (bei offener Seite aktiviert sie den Reiter).
  if (typeof api.onMenuOpenMemoryPage === 'function') {
    api.onMenuOpenMemoryPage(() => openMemoryPage());
  }
  // 4T-000455 (Epic 3E-000084): Ansicht -> Bereichs-Graph oeffnet den Graph-Tab.
  if (typeof api.onMenuOpenAreaGraph === 'function') {
    api.onMenuOpenAreaGraph(() => openAreaGraphTab());
  }
  // 4T-000480 (Epic 3E-000089): Ansicht -> Kommando-Palette oeffnet das Popup.
  if (typeof api.onMenuOpenCommandPalette === 'function') {
    api.onMenuOpenCommandPalette(() => void showCommandPalette());
  }
  // 4T-002642 (Epic 3E-000397): Ansicht -> Zurück / Vor im Verlauf des Fensters.
  if (typeof api.onMenuNavBack === 'function') api.onMenuNavBack(() => void geheZurueck());
  if (typeof api.onMenuNavForward === 'function') api.onMenuNavForward(() => void geheVor());
  // 4T-001501 (Epic 3E-000174): Datei -> Datei ueber Namen oeffnen.
  if (typeof api.onMenuQuickOpen === 'function') {
    api.onMenuQuickOpen(() => void zeigeDateiOeffnen());
  }
  // 4T-000019: Fokus-Modus und Typewriter-Scroll ueber Menue toggeln.
  if (typeof api.onMenuToggleFocusMode === 'function') {
    api.onMenuToggleFocusMode(() => toggleFocusMode());
  }
  if (typeof api.onMenuToggleTypewriterScroll === 'function') {
    api.onMenuToggleTypewriterScroll(() => toggleTypewriterScroll());
  }
  // 4T-000697 (Epic 3E-000141): Menue-Eintraege "Linke/Rechte Sidebar einklappen"
  // toggeln die jeweilige Spalte der aktiven Pane-Group.
  if (typeof api.onMenuToggleSidebarLeft === 'function') {
    api.onMenuToggleSidebarLeft(() => toggleSidebarCollapse(state.activePaneIndex, 'left'));
  }
  if (typeof api.onMenuToggleSidebarRight === 'function') {
    api.onMenuToggleSidebarRight(() => toggleSidebarCollapse(state.activePaneIndex, 'right'));
  }
  // 4T-000019: Bearbeiten-Toggle ueber das Ansicht-Menue (Strg+E). Loest den
  // bisherigen Renderer-only-Tastenkuerzel-Handler ab, sodass der Modus auch
  // im Fokus-Modus (ohne sichtbaren Toolbar-Button) togglebar bleibt.
  if (typeof api.onMenuToggleEdit === 'function') {
    api.onMenuToggleEdit(() => toggleEditMode());
  }
  // 4T-000018: Multi-Window-Broadcast: ein anderes Fenster hat eine appearance.*-
  // Einstellung geaendert. Lokale CSS-Variablen aktualisieren.
  if (typeof api.onAppearanceChanged === 'function') {
    api.onAppearanceChanged((values) => {
      if (!values) return;
      applyAppearanceVars(values);
      // R5-08 (4T-000177): offenen Settings-Snapshot mitziehen, sonst
      // revertiert "Abbrechen" auf den Stand vor dem Broadcast und
      // ueberschreibt die Aenderung des anderen Fensters.
      mergeAppearanceSnapshot(values);
    });
  }
  // 4T-000207: gemeinsamer Toggle-Pfad mit dem Kommando app.toggleRestoreSession.
  api.onMenuToggleRestoreSession(() => toggleRestoreSessionSetting());
  // 4T-000014: Menue-Eintrag "Ansicht -> Inhaltsverzeichnis" toggelt die
  // Outline-Sichtbarkeit der aktiv fokussierten Spalte; der Menue-Haken
  // wird ueber reportMenuStateNow() im Anschluss an den Toggle aktualisiert.
  if (typeof api.onMenuToggleOutline === 'function') {
    api.onMenuToggleOutline(async () => {
      await toggleOutlinePanel(state.activePaneIndex);
      reportMenuStateNow();
    });
  }
  // 4T-000015: Menue-Eintrag "Ansicht -> Backlinks" und Live-Update-Listener.
  if (typeof api.onMenuToggleBacklinks === 'function') {
    api.onMenuToggleBacklinks(async () => {
      await toggleBacklinksPanel(state.activePaneIndex);
      reportMenuStateNow();
    });
  }
  // 4T-000073: Menue-Eintrag "Ansicht -> Outgoing-Links".
  if (typeof api.onMenuToggleOutgoingLinks === 'function') {
    api.onMenuToggleOutgoingLinks(async () => {
      await toggleOutgoingPanel(state.activePaneIndex);
      reportMenuStateNow();
    });
  }
  // 4T-000075: "Datei -> Lesezeichen -> Aktive Datei merken" (Strg+D) und
  // "Ansicht -> Lesezeichen" (Strg+Umschalt+L) Toggle der Sektion.
  if (typeof api.onMenuBookmarkAdd === 'function') {
    api.onMenuBookmarkAdd(() => addBookmarkForActiveFile());
  }
  if (typeof api.onMenuToggleBookmarks === 'function') {
    api.onMenuToggleBookmarks(async () => {
      await toggleBookmarksPanel(state.activePaneIndex);
      reportMenuStateNow();
    });
  }
  if (typeof api.onBacklinksInvalidated === 'function') {
    api.onBacklinksInvalidated(() => {
      // Bei Index-Update alle sichtbaren Backlinks-Sektionen frisch anfordern.
      for (let i = 0; i < state.panes.length; i++) {
        if (state.backlinks.visibleByPane[i]) {
          const pane = state.panes[i];
          const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
          activateBacklinksFor(i, tab && tab.path ? tab.path : null);
        }
        // 4T-000341 (Epic 3E-000061): sichtbare Unterseiten-Sektionen folgen
        // Datei-Anlagen/-Loeschungen im Suchraum.
        if (state.subpages && state.subpages.visibleByPane[i]) scheduleSubpagesRender(i);
        // B-20 (4T-000187): sichtbare Tag-Sektionen ebenfalls aktualisieren —
        // vorher blieb die Tag-Liste nach Index-Updates stehen, bis der
        // Nutzer Tab oder Filter wechselte.
        if (state.tags && state.tags.visibleByPane[i]) {
          renderTags(i);
        }
      }
      // 4T-000355 (Epic 3E-000065): sichtbare Abfrage-Listen bei Index-Update neu
      // befüllen (debounced; modus-agnostisch über data-fm-base).
      refreshVisibleFrontmatterQueries();
      // 4T-000413 (Epic 3E-000078): sichtbare Skript-Blöcke neu starten — ihr
      // Daten-Snapshot spiegelt denselben Index (debounced, data-script-base).
      refreshVisiblePerspectiveScripts();
      // 4T-000515 (Epic 3E-000092): sichtbare Ereignis-Aggregationen folgen dem
      // Index (debounced; Quell-Datei-Änderungen wirken live).
      refreshVisibleEventsAggregations();
      // B-18 (4T-000187): Lint-Nachlauf — wenn der Index gerade ready wurde,
      // koennen broken-wiki-link-Marker jetzt gesetzt bzw. entfernt werden,
      // ohne auf die naechste Eingabe zu warten. scheduleLint debounct.
      for (const view of paneEditors) {
        if (view) scheduleLint(view);
      }
    });
  }
}
