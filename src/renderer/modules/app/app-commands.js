// Kommando-Tabelle des Renderers: ein Handler je Registry-Kommando, dazu die
// Binding-Aufloesung des Tastatur-Dispatchers und die Vorschalt-Helfer der
// Handler.
//
// Auszug aus app-init.js, 4T-001001 (Epic 3E-000196). Die Tabelle bleibt als
// kanonische Dispatch-Registry ungeteilt (Entscheidung des Product Owners vom
// 2026-08-13, Option A) und traegt dafuer einen Eintrag in der Ausnahmeliste
// des Datei-Groessen-Budgets; der Quelltext-Waechter
// test/unit/renderer/kommando-dispatcher.test.js liest sie aus dieser Datei.
'use strict';

import { api } from './api.js';
import {
  activeTab,
  adjustTabZoom,
  resetTabZoom,
  state,
  toggleFocusMode,
  toggleTypewriterScroll,
} from './app-state.js';
import { paneEditors } from '../editor/editor.js';
import { toggleOutlinePanel } from '../panels/panel-outline.js';
import { toggleOutgoingPanel } from '../panels/panel-outgoing.js';
import { toggleBacklinksPanel } from '../panels/panel-backlinks.js';
import { toggleSubpagesPanel } from '../panels/panel-subpages.js';
import { toggleSidebarCollapse } from '../panels/sidebar-collapse.js';
import { runTaskEditDialogCommand } from '../task-dialog.js';
import { runSetReminderCommand } from '../reminders.js';
import { showApplyVariantPicker, showSaveVariantDialog } from '../sidebar-variants.js';
import { toggleAreaPanel } from '../area-panel.js';
import { toggleCalendarPanel } from '../calendar/calendar-panel.js';
import { toggleFileGraphPanel } from '../file-graph-panel.js';
import { toggleRemindersPanel } from '../reminders-panel.js';
import { toggleClockPanel } from '../clock/clock-panel.js';
import { toggleBookmarksPanel } from '../bookmarks/bookmarks.js';
import { addBookmarkForActiveFile } from '../bookmarks/bookmarks-actions.js';
import { activateTab, closeTab, moveActiveTabBetweenPanes, openDialog } from '../tabs/tabs.js';
import {
  createSubpageForActiveFile,
  detachActiveSubpage,
  rejoinActiveDocumentParts,
  renameActiveFile,
} from '../views/file-actions.js';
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
import { toggleScrollSyncForActiveTab } from '../views/scroll-sync.js';
import { newUntitledTab } from '../views/untitled-tabs.js';
import {
  performAutoSave,
  setViewMode,
  toggleEditMode,
  toggleShowFoldGutter,
  toggleShowLineNumbers,
  toggleWrapLines,
} from '../views/views.js';
import { insertTemplateCommand, newFileFromTemplate } from '../templates.js';
import { closeWorkspace, createWorkspace, saveWorkspaceAs } from './workspaces.js';
// 4T-002227 (Epic 3E-000356): «Arbeitsbereiche verwalten…» öffnet die Seite
// «Arbeitsbereiche» statt des abgelösten Pop-ups.
import { openWorkspacesPage } from './workspaces-page.js';
import { insertEventsBlock } from '../events/events-editor.js';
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
  erzeugeKanbanNotiz,
  legeKanbanKarteAn,
  legeKanbanSpalteAn,
  oeffneKanbanTafelEinstellungen,
} from '../kanban/kanban-pane.js';
// 4T-001852 (Epic 3E-000110): die beiden Wege zu einer Tafel.
import { legeNeueTafelAn, wandleInTafelUm } from '../kanban/kanban-anlegen.js';
// 4T-002162 (Epic 3E-000149): Start und Ende der Vorfuehrung.
import { beendeVorfuehrung, starteVorfuehrung } from '../presentation/presentation-vorfuehrung.js';
import { starteVorfuehrungImFenster } from '../presentation/presentation-publikum.js';
// 4T-002279 (Epic 3E-000348): Referenten-Ansicht.
import { starteReferentenAnsicht } from '../presentation/presentation-referent.js';
import { schalteUebersicht } from '../presentation/presentation-uebersicht.js';
// 4T-002282 (Epic 3E-000348): Dialog «Gestaltung dieser Präsentation…».
import { oeffneGestaltungDerSpalte } from '../presentation/presentation-gestaltung-start.js';
// 4T-002163 (Epic 3E-000149): neue Praesentation und die Ausgaben des Foliensatzes.
import { legeNeuePraesentationAn } from '../presentation/presentation-anlegen.js';
import { exportiereFoliensatzAlsHtml, exportiereFoliensatzAlsPdf } from '../views/folien-export.js';
import { exportiereFoliensatzAlsPptx } from '../views/folien-export-pptx.js';
import { exportiereFoliensatzAlsBilder } from '../views/folien-export-bilder.js';
// 4T-001904 (Epic 3E-000318): die Anzeige-Schalter der Tafel.
import { schalteKanbanAnzeige } from '../kanban/kanban-anzeige-schalter.js';
// 4T-001907 (Epic 3E-000318): Strg+F in der Tafel-Ansicht führt in ihr Filter-Feld.
import { oeffneTafelSuche } from '../kanban/kanban-suche.js';
import { openDatePickerAtSelection } from '../calendar/date-picker.js';
import { openCalendarPickerAtSelection } from '../calendar/calendar-picker.js';
import { openCalendarConvertAt } from '../calendar/calendar-convert-dialog.js';
import * as journale from '../calendar/journals.js';
import { openHistoryPageForActiveTab } from '../views/history-page.js';
import { openAreaGraphTab } from '../graph/graph-tab.js';
import { openAreaStatsPage } from '../area-stats-page.js';
// 4T-001599 (Epic 3E-000191): My Extended Memory als System-Seite.
import { openMemoryPage } from '../memory-page.js';
// 4T-002642 (Epic 3E-000397): «Zurück» und «Vor» im Verlauf des Fensters.
import { geheVor, geheZurueck } from '../views/navigation-verlauf-bedienung.js';
// 4T-002024 (Epic 3E-000192): Diagramm einfügen und bearbeiten.
import { runChartEdit, runChartInsert } from '../charts/chart-commands.js';
import { datentabelleAlsCsvAusgeben } from '../query/datatable-csv-export.js';
// 4T-001759 (Epic 3E-000253): Uebersicht der Datenbank als System-Seite.
import {
  oeffneDatenbankUebersicht,
  pruefeKonsistenzAllerTabellen,
} from '../database/datenbank-uebersicht-seite.js';
// 4T-001939 (Epic 3E-000257): Neuer Datensatz in der Tabelle des aktiven Reiters.
import { neuerDatensatzFuerAktivenReiter } from '../database/masken-seite.js';
import {
  aktivesDokumentAufnehmen,
  neueKarteikarteFuerAktivenReiter,
} from '../database/karteikarte-anlegen.js';
// 4T-002406 (Epic 3E-000266, F7 A): Klick-Ziel der Kartei-Form und «In der Maske öffnen».
import { aktiveKarteikarteInMaske } from '../database/karteikarte-ansichten.js';
// 4T-002534 (Epic 3E-000267): die Handgriffe des Abschnitts «Felder» als Kommandos.
import { felderDerAktivenTabelle } from '../database/felder-kommandos.js';
import { tabelleAlsCsvAusgeben } from '../database/csv-export.js';
import { csvInTabelleEinlesen } from '../database/csv-import.js';
import { datenbankAlsPaketAusgeben } from '../database/paket-export.js';
import { paketEinlesen } from '../database/paket-import.js';
import { showCommandPalette } from '../command-palette.js';
import { zeigeDateiOeffnen } from '../datei-oeffnen.js';
import {
  oeffneFeldFormular,
  togglePropertiesPanel,
  toggleTagsPanel,
} from '../properties/properties-tags.js';
// 4T-001176 (Epic 3E-000220): Abfrage zu einem Profil einfuegen.
import { fuegeProfilAbfrageEin } from '../properties/properties-profil-abfrage.js';
import { activeNotesEditorView, toggleNotesPanel } from '../panels/notes-panel.js';
import { toggleSearchResultsPanel } from '../search/search-panel.js';
import {
  oeffneCanvasSuche,
  starteCanvasVerbindung,
  toggleCanvasListPanel,
} from '../panels/panel-canvas-liste.js';
import { stepReading, toggleBookPanel } from '../books/book-panel.js';
import { moveActiveChapterFile } from '../books/book-repair.js';
import { toggleBlockPropsPanel } from '../properties/block-props-panel.js';
import { openManualPage } from '../manual.js';
import { startTour } from '../tour/tour.js';
import { openSettingsPage } from '../settings/settings-page.js';
import { nextMatch, openSearchBar, prevMatch, search } from '../search/search.js';
import { COMMANDS, mergeBindings } from '../../../shared/commands/commands.js';
import {
  eventToBinding,
  normalizeBinding,
  isShiftSymbolEvent,
  stripShiftFromBinding,
  formatTimestamp,
} from '../../../shared/commands/command-bindings.js';
import { disabledCommandIdSet } from '../../../shared/extensions/extensions-core.js';
import { getDisabledExtensionIds } from '../extensions/extension-lifecycle.js';

// --- Kommando-Dispatcher (4T-000207, Epic 3E-000015) ------------------------------
// Handler pro Kommando-ID der Registry. Die Bindings selbst leben in
// src/shared/commands/commands.js (Defaults) plus state.hotkeyOverrides (Store-Key
// 'hotkeys'); der Dispatcher loest Tastendruecke per O(1)-Map-Lookup auf.
//
// Rueckgabe-Konvention: ein Handler, der `false` zurueckgibt, hat den
// Tastendruck NICHT verarbeitet (Kontext-Guard, z.B. unsichtbare
// Suchleiste) — der Dispatcher unterdrueckt dann auch das preventDefault,
// identisch zum bisherigen Verhalten der Einzel-Listener.
//
// Kontext-Guards bleiben in den Handlern (Edit-Modus fuer
// search.openReplace, sichtbare Suchleiste fuer search.next/prev), wo sie
// vor der Migration in den keydown-Listenern lagen. Die editorScoped-
// Kommandos (Fold) laufen NICHT hier, sondern als CodeMirror-Keymap
// (buildEditorCommandKeymap in editor.js).

// 4T-000207: Auto-Save-Toggle — gemeinsamer Pfad fuer Menue-IPC und Kommando
// (vorher Inline-Closure am IPC-Listener).
/**
 * Schaltet das automatische Speichern um (gemeinsamer Pfad fuer Menue-IPC
 * und Kommando).
 */
export async function toggleAutoSaveSetting() {
  state.autoSave = !state.autoSave;
  await api.setSetting('autoSave', state.autoSave);
  if (state.autoSave) performAutoSave();
}

// 4T-000207: Sitzungs-Restore-Toggle — gemeinsamer Pfad wie oben.
/**
 * Schaltet die Sitzungs-Wiederherstellung um (gemeinsamer Pfad wie oben).
 */
export async function toggleRestoreSessionSetting() {
  state.restoreSession = !state.restoreSession;
  await api.setSetting('restoreSession', state.restoreSession);
}

// 4T-000486 (Epic 3E-000091): gemeinsamer Pfad der drei Picker-Kommandos.
// Editor-Aufloesung und Guards wie edit.insertTimestamp; die Schalter-
// Vorbelegung unterscheidet die Varianten.
function runDatePickerCommand(dateEnabled, timeEnabled) {
  let view = activeNotesEditorView();
  if (!view) {
    const tab = activeTab();
    if (!tab || !tab.editMode || tab.viewMode === 'rendered') return false;
    view = paneEditors[state.activePaneIndex];
  }
  if (!view || view.state.readOnly) return false;
  openDatePickerAtSelection(view, { dateEnabled, timeEnabled });
}

export const commandHandlers = {
  // 4T-000480 (Epic 3E-000089): Kommando-Palette (filterbares Popup aller
  // Registry-Kommandos; Ausfuehrung laeuft zurueck ueber diese Map).
  'app.commandPalette': () => {
    void showCommandPalette();
  },
  // 4T-001501 (Epic 3E-000174): dasselbe Overlay im Datei-Modus.
  'file.quickOpen': () => {
    void zeigeDateiOeffnen();
  },
  // 4T-000624 (Epic 3E-000119): benannte Sidebar-Varianten — speichern per
  // Namens-Dialog, anwenden per Auswahl-Popup.
  'sidebar.saveVariant': () => {
    void showSaveVariantDialog();
  },
  'sidebar.applyVariant': () => {
    void showApplyVariantPicker();
  },
  'file.newTab': () => {
    newUntitledTab();
  },
  // 4T-001738 (Epic 3E-000308): weiteres Fenster DERSELBEN Applikation, leer.
  // Derselbe Aufruf wie der Menue-Eintrag; der Kanal bestimmt die Applikation
  // aus dem Absender-Fenster (E5, E6).
  'window.newWindow': () => {
    void api.openNewWindow([]);
  },
  // 4T-000319 (Epic 3E-000057): neue logische Applikation (Main erzeugt App
  // samt leerem Fenster); ohne Default-Binding, per Settings belegbar.
  'app.newApplication': () => {
    api.newApplication();
  },
  // 4T-000322 (Epic 3E-000058): Bereich oeffnen/schliessen (Main fuehrt aus).
  'area.open': () => {
    api.openArea();
  },
  'area.close': () => {
    api.closeArea();
  },
  // 4T-000632 (Epic 3E-000102): Demo-Area erstellen (Main fuehrt aus).
  // 4T-000843 (Epic 3E-000147): Buch oeffnen/anlegen/schliessen (Main fuehrt aus).
  'book.open': () => {
    void api.books.openDialog();
  },
  'book.create': () => {
    void api.books.createDialog();
  },
  'book.close': () => {
    void api.books.close();
  },
  // 4T-000867 (Epic 3E-000162): Buecherregal oeffnen/anlegen/schliessen (Main
  // fuehrt aus, Muster der Buch-Kommandos).
  'shelf.open': () => {
    void api.shelves.openDialog();
  },
  'shelf.create': () => {
    void api.shelves.createDialog();
  },
  'shelf.close': () => {
    void api.shelves.close();
  },
  // 4T-000846 (Story 4S-000755): Leseführung über Kapitel-Grenzen — der
  // Lese-Ordnung des aktiven Buches vor und zurück folgen. An Anfang und Ende
  // meldet das Panel die Grenze, statt umzulaufen.
  'book.nextChapter': () => {
    stepReading(state.activePaneIndex, 1);
  },
  'book.previousChapter': () => {
    stepReading(state.activePaneIndex, -1);
  },
  // 4T-000847 (Story 4S-000756): Datei des gerade gelesenen Kapitels physisch
  // innerhalb des Buch-Ordners verschieben (Ordner-Dialog im Main).
  'book.moveChapterFile': () => {
    moveActiveChapterFile(state.activePaneIndex);
  },
  'area.createDemo': () => {
    api.createDemoArea();
  },
  // 4T-000538 (Epic 3E-000098): Arbeitsbereichs-Lebenszyklus (Dialoge im
  // Renderer, Operationen im Main; Verfuegbarkeits-Dimmung in der Palette).
  'workspace.saveAs': () => {
    void saveWorkspaceAs();
  },
  'workspace.create': () => {
    void createWorkspace();
  },
  'workspace.close': () => {
    closeWorkspace();
  },
  'workspace.manage': () => {
    openWorkspacesPage();
  },
  'file.open': () => {
    openDialog();
  },
  // 4T-000338 (Epic 3E-000061): Unterseite zur aktiven Datei anlegen.
  'file.newSubpage': () => {
    createSubpageForActiveFile();
  },
  // 4T-000426 (Epic 3E-000080): neue Datei aus Vorlage (Auswahl-Popup und
  // Platzhalter-Dialoge; Abbruch erzeugt keine Datei).
  'file.newFromTemplate': () => {
    newFileFromTemplate();
  },
  // 4T-000426: Vorlage an der Cursor-Position einfuegen (Guards und
  // Rueckgabe-Konvention wie edit.insertTimestamp).
  'edit.insertTemplate': () => {
    return insertTemplateCommand();
  },
  // 4T-002024 (Epic 3E-000192): Diagramm zur Datentabelle der aktiven Spalte
  // einfügen bzw. das ausgewählte Diagramm bearbeiten. Ausführungs-Pfad für
  // Kommando-Palette, Kontextmenü und belegtes Kürzel; der Menü-Weg läuft
  // über seinen eigenen Kanal zu denselben Funktionen.
  'chart.insert': () => runChartInsert(state.activePaneIndex),
  'chart.edit': () => runChartEdit(state.activePaneIndex),
  // 4T-002639 (Epic 3E-000268): Datentabelle an der Schreibmarke als CSV ausgeben.
  'datatable.exportCsv': () => void datentabelleAlsCsvAusgeben(state.activePaneIndex),
  // 4T-000512 (Epic 3E-000092): leeren Ereignis-Block an der Cursor-Position
  // einfuegen (Guards wie edit.insertTemplate).
  'edit.insertEvents': () => {
    return insertEventsBlock();
  },
  // 4T-001176 (Epic 3E-000220, E7): Abfrage zu einem Profil einfuegen.
  'edit.insertProfileQuery': () => {
    void fuegeProfilAbfrageEin();
  },
  // 4T-000433 (Epic 3E-000081): Journal-Eintraege oeffnen bzw. anlegen.
  'journal.openToday': () => {
    journale.openTodayJournalEntry();
  },
  'journal.openForDate': () => {
    journale.openJournalEntryForDate();
  },
  // 4T-002738 (Epic 3E-000396): offene Aufgaben übertragen.
  'journal.carryOver': () => {
    void journale.uebertrageOffeneAufgaben();
  },
  // 4T-001407 (Epic 3E-000244): Eigenschaften eines ganzen Journals nachtragen.
  'journal.nachtragen': () => {
    void journale.trageJournalEigenschaftenNach();
  },
  // 4T-000546 (Epic 3E-000097): Kalender-Datum ueber den Picker einfuegen
  // (fokussierter Editor wie edit.insertTimestamp: Notiz-Feld hat Vorrang,
  // sonst der Haupt-Editor der aktiven Spalte mit Edit-Modus-Guard).
  'calendar.insertValue': () => {
    let view = activeNotesEditorView();
    if (!view) {
      const tab = activeTab();
      if (!tab || !tab.editMode || tab.viewMode === 'rendered') return false;
      view = paneEditors[state.activePaneIndex];
    }
    if (!view || view.state.readOnly) return false;
    void openCalendarPickerAtSelection(view);
  },
  // 4T-001874/4T-002097 (Epic 3E-000323): Datum umrechnen, ohne Bedingung an
  // Bearbeiten-Modus oder Editor; ein Editor liefert die Vorbelegung aus der
  // Auswahl und, nur wenn beschreibbar, das Ziel von «Einfügen» (Notiz-Feld vor
  // dem Haupt-Editor wie oben, ohne Editor in der Lese-Ansicht).
  'calendar.convert': () => {
    const tab = activeTab();
    const main = tab && tab.viewMode !== 'rendered' ? paneEditors[state.activePaneIndex] : null;
    void openCalendarConvertAt(activeNotesEditorView() || main);
  },
  // 4T-000339 (Epic 3E-000061): aktive Datei umbenennen.
  'file.rename': () => {
    renameActiveFile();
  },
  // 4T-000774 (Epic 3E-000128): aktive Unterseite von ihrer uebergeordneten Seite
  // loesen (Hinweis, wenn die aktive Datei keine Unterseite ist).
  'file.detachSubpage': () => {
    detachActiveSubpage();
  },
  // 4T-001293 (Epic 3E-000224): geteiltes Dokument wieder zu einer Datei machen.
  'file.rejoinParts': () => {
    rejoinActiveDocumentParts();
  },
  'file.save': () => {
    saveCurrentTab();
  },
  'file.saveAs': () => {
    saveCurrentTabAs();
  },
  // 4T-000303 (Epic 3E-000054): PDF-Export des gerenderten Inhalts. Der
  // Einstellungs-Tab-Guard sitzt in exportActiveTabAsPdf selbst.
  'file.exportPdf': () => {
    exportActiveTabAsPdf();
  },
  // 4T-002167 (Epic 3E-000347): HTML-Export; der Einstellungs-Reiter-Guard
  // sitzt wie beim PDF-Export in der gemeinsamen Druck-Vorbereitung.
  'file.exportHtml': () => {
    exportActiveTabAsHtml();
  },
  // 4T-001479 (Epic 3E-000177): Drucken. Der Einstellungs-Tab-Guard sitzt
  // wie beim PDF-Export in der gemeinsamen Druck-Vorbereitung.
  'file.print': () => {
    printActiveTab();
  },
  // 4T-000890 (Epic 3E-000168, Befund L-05): portabler Markdown-Export, jetzt
  // über dieselbe Registry-Strecke wie der PDF-Export daneben (Palette und
  // belegbares Kürzel). Der Menü-Eintrag ruft weiterhin über den IPC-Kanal
  // dieselbe Funktion auf; ihr eigener Guard prüft den aktiven Tab.
  'file.exportPortable': () => {
    exportCurrentTabAsPortable();
  },
  // 4T-001805 (Epic 3E-000292): Ausgabe der Canvas-Flaeche im offenen Format
  // JSON Canvas, im Muster des portablen Exports darueber; der Guard der
  // gewaehlten Flaeche sitzt in der Funktion selbst.
  'file.exportJsonCanvas': () => {
    exportCurrentCanvasAsJsonCanvas();
  },
  // 4T-001806 (Epic 3E-000292): Einlesen einer JSON-Canvas-Datei. Ohne Guard
  // hier: Der Weg braucht weder Reiter noch Flaeche, und die Auswahl trifft
  // der Anwender im Dialog des Hauptprozesses.
  'file.importJsonCanvas': () => {
    importJsonCanvasFiles();
  },
  // 4T-001587 (Epic 3E-000160): Ausgabe der eigenen Einrichtung. Anders als
  // die beiden Export-Wege darueber NICHT dokument-gebunden — die Funktion
  // haengt an der Einrichtung der Anwendung, nicht am aktiven Reiter.
  'file.exportSetup': () => {
    exportSetup();
  },
  // 4T-001592 (Epic 3E-000129): Sprach-Vorlage herunterladen. Ebenfalls
  // nicht dokument-gebunden — der Vorgang betrifft die Oberflaeche.
  'file.exportLocaleTemplate': () => {
    exportLocaleTemplate();
  },
  // 4T-001593: die Gegenrichtung, ebenfalls nicht dokument-gebunden.
  'file.importLocale': () => {
    importLocale();
  },
  // 4T-001594: eine eingespielte Sprache wieder entfernen. Der Auswahl-Dialog
  // laeuft im Hauptprozess; hier steht nur der Anstoss.
  'file.removeLocale': () => {
    removeLocale();
  },
  // 4T-001596: die eigene Sprachdatei auf den Stand der laufenden
  // Programmfassung bringen. Auswahl- und Speichern-Dialog laufen im
  // Hauptprozess; hier steht nur der Anstoss.
  'file.updateLocale': () => {
    updateLocale();
  },
  // 4T-001588: die Gegenrichtung, ebenfalls nicht dokument-gebunden.
  'file.importSetup': () => {
    importSetup();
  },
  // 4T-000075: legt die aktive Datei als Bookmark im Root ab.
  'file.bookmarkAdd': () => {
    addBookmarkForActiveFile();
  },
  'file.toggleAutoSave': () => {
    toggleAutoSaveSetting();
  },
  'app.toggleRestoreSession': () => {
    toggleRestoreSessionSetting();
  },
  'app.openSettings': () => {
    // 4T-000277: oeffnet die Einstellungs-Seite (Tab) statt des Modals.
    openSettingsPage();
  },
  'view.modeRendered': () => {
    setViewMode('rendered');
  },
  'view.modeSplit': () => {
    setViewMode('split');
  },
  'view.modeSource': () => {
    setViewMode('source');
  },
  'view.modeLive': () => {
    setViewMode('live');
  },
  // 4T-001047 (Epic 3E-000151): Bei ausgeschalteter Erweiterung filtert der
  // Dispatcher das Kommando bereits heraus; setViewMode faengt den Rest ab.
  'view.modeMindmap': () => {
    setViewMode('mindmap');
  },
  // 4T-001653 (Epic 3E-000287): Sechster Ansichts-Modus.
  'view.modeCanvas': () => {
    setViewMode('canvas');
  },
  // 4T-001847 (Epic 3E-000110): Siebter Ansichts-Modus, die Kanban-Tafel. Bei
  // ausgeschalteter Erweiterung filtert der Dispatcher das Kommando bereits
  // heraus; bei einem Dokument ohne Tafel faengt setViewMode den Rest ab.
  'view.modeKanban': () => {
    setViewMode('kanban');
  },
  // 4T-002160 (Epic 3E-000149): Achter Ansichts-Modus, die Praesentation; der
  // Aus-Zustand und das Dokument ohne Kennzeichen wie bei der Tafel.
  'view.modePresentation': () => {
    setViewMode('presentation');
  },
  // 4T-002162 (Epic 3E-000149): Vorfuehrung der gezeigten Praesentation ab der
  // gezeigten Folie. Ausserhalb der Praesentations-Ansicht ohne Wirkung; der
  // Tastendruck gilt dann als nicht verarbeitet.
  'presentation.start': () => starteVorfuehrung(state.activePaneIndex),
  // 4T-002278: im Publikums-Fenster; 'presentation.stop' beendet beide Arten.
  'presentation.startWindow': () => starteVorfuehrungImFenster(state.activePaneIndex),
  // 4T-002279: Referenten-Ansicht; 'presentation.stop' beendet auch sie.
  'presentation.presenterView': () => starteReferentenAnsicht(state.activePaneIndex),
  // 4T-002280: Folien-Übersicht; ein zweiter Aufruf schließt sie.
  'presentation.overview': () => schalteUebersicht(state.activePaneIndex),
  // 4T-002162: Vorfuehrung beenden (Palette; Esc faengt die Vorfuehrung selbst).
  'presentation.stop': () => beendeVorfuehrung(),
  // 4T-002163: der Weg zu einer neuen Praesentation (Vorbild kanban.newBoard)
  // und die beiden Ausgaben; den Einstellungs-Reiter faengt die gemeinsame
  // Druck-Vorbereitung ab, ein Dokument ohne Kennzeichen die Ausgabe selbst.
  'presentation.new': () => legeNeuePraesentationAn(newUntitledTab),
  'presentation.exportPdf': () => {
    exportiereFoliensatzAlsPdf();
  },
  'presentation.exportHtml': () => {
    exportiereFoliensatzAlsHtml();
  },
  // 4T-002294 (Epic 3E-000349): die PowerPoint-Datei des Foliensatzes.
  'presentation.exportPptx': () => {
    exportiereFoliensatzAlsPptx();
  },
  // 4T-002295 (Epic 3E-000349): die Bilder des Foliensatzes.
  'presentation.exportImages': () => {
    exportiereFoliensatzAlsBilder();
  },
  // 4T-002282 (Epic 3E-000348): der Dialog «Gestaltung dieser Präsentation…»;
  // ein nicht änderbares Dokument fängt der Dialog mit einem Hinweis ab.
  'presentation.gestaltung': () => oeffneGestaltungDerSpalte(state.activePaneIndex),
  // 4T-001654 (Epic 3E-000287): Karte in der Mitte des sichtbaren Ausschnitts
  // der aktiven Flaeche anlegen; ausserhalb der Canvas-Ansicht ein Hinweis
  // (Guard-Muster edit.insertEvents).
  'canvas.addCard': () => {
    return legeCanvasKarteAn(state.activePaneIndex);
  },
  // 4T-001849 (Epic 3E-000110): Karte in der Spalte der gewaehlten Karte der
  // aktiven Tafel anlegen; ohne gewaehlte Karte in der ersten Spalte.
  // Ausserhalb der Tafel-Ansicht ein Hinweis, nach demselben Guard-Muster.
  'kanban.addCard': () => {
    return legeKanbanKarteAn(state.activePaneIndex);
  },
  // 4T-001906 (Epic 3E-000318): die gewählte Karte der aktiven Tafel
  // archivieren; ohne Wahl ohne Wirkung, außerhalb der Tafel-Ansicht ein
  // Hinweis, nach demselben Guard-Muster.
  'kanban.archiveCard': () => archiviereKanbanKarte(state.activePaneIndex),
  // 4T-001956 (Epic 3E-000319): «Notiz aus Karte erzeugen…» an der gewählten
  // Karte der aktiven Tafel, nach demselben Guard-Muster.
  'kanban.noteFromCard': () => erzeugeKanbanNotiz(state.activePaneIndex),
  // 4T-001955 (Epic 3E-000319): Dialog «Einstellungen dieser Tafel…» der
  // aktiven Tafel, nach demselben Guard-Muster.
  'kanban.boardSettings': () => oeffneKanbanTafelEinstellungen(state.activePaneIndex),
  // 4T-001851 (Epic 3E-000110): Spalte am Ende der aktiven Tafel anlegen,
  // danach sofort benennbar. Ausserhalb der Tafel-Ansicht ein Hinweis, nach
  // demselben Guard-Muster wie beim Karten-Kommando darueber.
  'kanban.addColumn': () => {
    return legeKanbanSpalteAn(state.activePaneIndex);
  },
  // 4T-001852 (Epic 3E-000110): ein neues Dokument, das bereits eine Tafel ist,
  // geoeffnet in der Tafel-Ansicht.
  'kanban.newBoard': () => {
    return legeNeueTafelAn();
  },
  // 4T-001852: das leere Dokument der aktiven Spalte in eine Tafel umwandeln;
  // bei Inhalt oder nicht aenderbarem Dokument ein Hinweis, nach demselben
  // Guard-Muster wie die beiden Tafel-Befehle darueber.
  'kanban.convertToBoard': () => {
    return wandleInTafelUm(state.activePaneIndex);
  },
  // 4T-001904 (Epic 3E-000318): Schalter «Tags am Kartenfuß», global für alle
  // offenen Tafeln; derselbe Weg wie das Häkchen im Menü.
  'kanban.toggleTagsFooter': () => schalteKanbanAnzeige('kanban.toggleTagsFooter'),
  'kanban.toggleRelativeDates': () => schalteKanbanAnzeige('kanban.toggleRelativeDates'),
  // 4T-001701 (Epic 3E-000288): Form in der Mitte des sichtbaren Ausschnitts
  // anlegen, Art Rechteck. Die sechs Arten an der Klick-Stelle bietet das
  // Kontextmenue der Flaeche.
  'canvas.addShape': () => {
    return legeCanvasFormAn(state.activePaneIndex);
  },
  // 4T-001702 (Epic 3E-000288): Gruppe in der Mitte des sichtbaren
  // Ausschnitts anlegen; an der Klick-Stelle bietet sie das Kontextmenue.
  'canvas.addGroup': () => {
    return legeCanvasGruppeAn(state.activePaneIndex);
  },
  // 4T-001747 (Epic 3E-000289): Verweis-Karte anlegen. Das Kommando fragt
  // zuerst das Ziel ab; die Karte entsteht danach in einem Zug mit ihrem
  // Verweis. An der Klick-Stelle bietet sie das Kontextmenue der Flaeche.
  'canvas.addLinkCard': () => {
    return legeCanvasVerweisKarteAn(state.activePaneIndex);
  },
  // 4T-001748 (Epic 3E-000289): Bild-Karte anlegen, nach demselben Muster. Das
  // Kommando fragt zuerst das Bild ab; die Karte entsteht danach in einem Zug
  // mit ihrer Bild-Angabe.
  'canvas.addImageCard': () => {
    return legeCanvasBildKarteAn(state.activePaneIndex);
  },
  // 4T-001770 (Epic 3E-000290): Verbindung von der gewaehlten Karte aus
  // anlegen. Das Kommando startet die Ziel-Wahl in der Karten-Liste; die
  // Gegenstelle ist die zweite Haelfte der Handlung und ohne Zeiger nur dort
  // zu benennen.
  'canvas.addConnection': () => {
    return starteCanvasVerbindung(state.activePaneIndex);
  },
  // 4T-001701 (Story 4S-000932): die vier Stapel-Befehle des gewaehlten
  // Elements. Sie rufen dieselbe Einbettung wie der Menue-Weg; der Name des
  // Befehls ist der des Kerns, damit die Kette keinen Uebersetzungs-Schritt
  // traegt, an dem sie reissen koennte.
  'canvas.stackFront': () => {
    return verschiebeCanvasElement(state.activePaneIndex, 'ganzNachVorn');
  },
  'canvas.stackForward': () => {
    return verschiebeCanvasElement(state.activePaneIndex, 'eineStufeVor');
  },
  'canvas.stackBackward': () => {
    return verschiebeCanvasElement(state.activePaneIndex, 'eineStufeZurueck');
  },
  'canvas.stackBack': () => {
    return verschiebeCanvasElement(state.activePaneIndex, 'ganzNachHinten');
  },
  'view.toggleEdit': () => {
    toggleEditMode();
  },
  // Sidebar-Toggles: Renderer-Fallback zusaetzlich zu den Menue-
  // Accelerators, damit sie auch greifen, wenn das Menue temporaer nicht
  // ansprechbar ist (4T-000014/4T-000015/4T-000073). Seit 4T-000207 deckt der
  // Fallback auch view.toggleProperties ab (vorher einziger Toggle ohne
  // Renderer-Pfad, kleine Konsistenz-Verbesserung ohne Verhaltens-Bruch).
  'view.toggleOutline': () => {
    toggleOutlinePanel(state.activePaneIndex);
  },
  'view.toggleOutgoingLinks': () => {
    toggleOutgoingPanel(state.activePaneIndex);
  },
  'view.toggleBacklinks': () => {
    toggleBacklinksPanel(state.activePaneIndex);
  },
  'view.toggleBookmarks': () => {
    toggleBookmarksPanel(state.activePaneIndex);
  },
  'view.toggleProperties': () => {
    togglePropertiesPanel(state.activePaneIndex);
  },
  // 4T-001174 (Epic 3E-000220): Feld-Formular des Dokuments oeffnen.
  'view.openFieldForm': () => {
    void oeffneFeldFormular(state.activePaneIndex);
  },
  // 4T-000359 (Epic 3E-000066): Notizen-Sektion toggeln.
  'view.toggleNotes': () => {
    toggleNotesPanel(state.activePaneIndex);
  },
  // 4T-000759 (Epic 3E-000142): Suchergebnis-Sektion toggeln.
  'view.toggleSearchResults': () => {
    toggleSearchResultsPanel(state.activePaneIndex);
  },
  // 4T-001769 (Epic 3E-000290): Karten-Liste der Canvas-Flaeche toggeln.
  'view.toggleCanvasList': () => {
    toggleCanvasListPanel(state.activePaneIndex);
  },
  // 4T-000844 (Epic 3E-000147): Inhaltsverzeichnis-Sektion des Buches toggeln.
  'view.toggleBookPanel': () => {
    toggleBookPanel(state.activePaneIndex);
  },
  'view.toggleTags': () => {
    toggleTagsPanel(state.activePaneIndex);
  },
  // 4T-000341 (Epic 3E-000061): Unterseiten-Sektion toggeln.
  'view.toggleSubpages': () => {
    toggleSubpagesPanel(state.activePaneIndex);
  },
  // 4T-000456 (Epic 3E-000084): Datei-Graph-Sektion toggeln.
  'view.toggleGraphPanel': () => {
    toggleFileGraphPanel(state.activePaneIndex);
  },
  // 4T-000527 (Epic 3E-000095): Erinnerungs-Sektion toggeln.
  'view.toggleReminders': () => {
    toggleRemindersPanel(state.activePaneIndex);
  },
  // 4T-000567 (Epic 3E-000104): Bereichs- und Kalender-Panel toggeln
  // (Zugangs-Symmetrie: Palette und belegbares Kuerzel wie alle Panels).
  'view.toggleAreaPanel': () => {
    toggleAreaPanel(state.activePaneIndex);
  },
  'view.toggleCalendarPanel': () => {
    toggleCalendarPanel(state.activePaneIndex);
  },
  // 4T-000372 (Epic 3E-000069): Uhr-Sektion toggeln.
  'view.toggleClock': () => {
    toggleClockPanel(state.activePaneIndex);
  },
  'view.toggleFocusMode': () => {
    toggleFocusMode();
  },
  // 4T-000697 (Epic 3E-000141): linke/rechte Sidebar-Spalte der aktiven Pane-
  // Group ein-/ausklappen (Kommando-Palette, belegbares Kürzel, Menü).
  'view.toggleSidebarLeft': () => {
    toggleSidebarCollapse(state.activePaneIndex, 'left');
  },
  'view.toggleSidebarRight': () => {
    toggleSidebarCollapse(state.activePaneIndex, 'right');
  },
  'view.toggleScrollSync': () => {
    toggleScrollSyncForActiveTab();
  },
  'view.toggleFoldGutter': () => {
    toggleShowFoldGutter();
  },
  'view.toggleLineNumbers': () => {
    toggleShowLineNumbers();
  },
  'view.toggleWordWrap': () => {
    toggleWrapLines();
  },
  'view.toggleTypewriterScroll': () => {
    toggleTypewriterScroll();
  },
  'tab.close': () => {
    const pane = state.panes[state.activePaneIndex];
    if (pane && pane.activeIndex >= 0) closeTab(state.activePaneIndex, pane.activeIndex);
  },
  'tab.next': () => {
    const pane = state.panes[state.activePaneIndex];
    if (pane && pane.tabs.length > 0) {
      activateTab(state.activePaneIndex, (pane.activeIndex + 1) % pane.tabs.length);
    }
  },
  'tab.prev': () => {
    const pane = state.panes[state.activePaneIndex];
    if (pane && pane.tabs.length > 0) {
      activateTab(
        state.activePaneIndex,
        (pane.activeIndex - 1 + pane.tabs.length) % pane.tabs.length,
      );
    }
  },
  'tab.moveRight': () => {
    moveActiveTabBetweenPanes('right');
  },
  'tab.moveLeft': () => {
    moveActiveTabBetweenPanes('left');
  },
  'nav.back': () => void geheZurueck(),
  'nav.forward': () => void geheVor(),
  'search.open': () => {
    // 4T-001771 (Epic 3E-000290): In der Canvas-Ansicht fuehrt Strg+F in das
    // Filter-Feld der Karten-Liste statt in die Suchleiste (Entscheidung F4 des
    // Product Owners vom 2026-09-15). Grund: Der Editor ist dort per CSS
    // versteckt, determineSearchScope() faellt auf 'rendered' zurueck, und die
    // Leiste sucht verlaesslich ins Leere. Die Weiche steht hier und nicht in
    // der Suche: Die Leiste selbst bleibt unveraendert, und in jeder anderen
    // Ansicht laeuft dieselbe Zeile wie zuvor.
    // 4T-001907 (Epic 3E-000318): In der Tafel-Ansicht ebenso, in das
    // Filter-Feld im Kopf der Tafel (Entscheidung im Epic vom 2026-09-21).
    const idx = state.activePaneIndex;
    if (!oeffneCanvasSuche(idx) && !oeffneTafelSuche(idx)) openSearchBar();
  },
  'search.openReplace': () => {
    // Ersetzen ist nur im Edit-Modus aktiv (Source ist editierbar); der
    // Tastendruck gilt trotzdem als verarbeitet (bisheriges Verhalten).
    //
    // 4T-001526 (Epic 3E-000169): In einem geoeffneten Bereich kommt der
    // zweite Weg dazu. Dort wirkt das Ersetzen auf die AUSWAHL der
    // Trefferliste und nicht auf das offene Dokument — den Bearbeiten-Modus
    // dafuer zu verlangen waere eine Huerde ohne Gegenstand: Wer in einem
    // Bereich liest und einen Begriff bereichsweit austauschen will, muesste
    // erst eine Datei zum Bearbeiten oeffnen, die er gar nicht anfassen will.
    // Ohne Bereich bleibt es beim bisherigen Weg (AK7).
    // 4T-001560 (Epic 3E-000280): Ohne Reiter zaehlt allein der gebundene
    // Bereich — dieselbe Regel wie in determineSearchScope.
    const tab = activeTab();
    const imBereich =
      !!state.areaPath && (!tab || (!!tab.path && !tab.systemPage && !tab.manualPage));
    if ((tab && tab.editMode) || imBereich) openSearchBar({ replaceMode: true });
  },
  'search.next': () => {
    if (!search.visible) return false;
    nextMatch();
  },
  'search.prev': () => {
    if (!search.visible) return false;
    prevMatch();
  },
  'zoom.in': () => {
    adjustTabZoom(state.activePaneIndex, +1);
  },
  'zoom.out': () => {
    adjustTabZoom(state.activePaneIndex, -1);
  },
  'zoom.reset': () => {
    resetTabZoom(state.activePaneIndex);
  },
  // 4T-000207 (Epic 3E-000015): Lokalzeit-Timestamp 'yyyy-mm-dd hh:mm' an der
  // Cursor-Position; aktive Markierung wird ersetzt. Nur in editierbaren
  // Ansichten (Source/Split/Live im Edit-Modus); im Reading-Modus und bei
  // Read-only-Editor bewusst wirkungslos. EditorState.readOnly blockiert
  // programmatische Dispatches nicht von selbst, daher expliziter Guard.
  'edit.insertTimestamp': () => {
    // 4T-000398 (Epic 3E-000066): fokussierter Editor — das Notiz-Feld hat Vorrang,
    // sonst der Haupt-Editor der aktiven Spalte (mit dessen Edit-Modus-Guard).
    let view = activeNotesEditorView();
    if (!view) {
      const tab = activeTab();
      if (!tab || !tab.editMode || tab.viewMode === 'rendered') return false;
      view = paneEditors[state.activePaneIndex];
    }
    if (!view || view.state.readOnly) return false;
    view.dispatch({
      ...view.state.replaceSelection(formatTimestamp(new Date())),
      scrollIntoView: true,
      userEvent: 'input',
    });
  },
  // 4T-000486 (Epic 3E-000091): Datums-/Uhrzeit-Picker — gleiche Editor-
  // Aufloesung und Guards wie edit.insertTimestamp (Notiz-Feld hat
  // Vorrang, sonst Haupt-Editor der aktiven Spalte im Edit-Modus).
  'edit.insertDateTime': () => runDatePickerCommand(true, true),
  'edit.insertDate': () => runDatePickerCommand(true, false),
  'edit.insertTime': () => runDatePickerCommand(false, true),
  // 4T-000506 (Epic 3E-000096): Task-Bearbeitungs-Dialog (Task-Zeile bearbeiten,
  // leere Zeile anlegen; Editor-Aufloesung und Guards im Modul).
  'task.editDialog': () => {
    void runTaskEditDialogCommand();
  },
  // 4T-000528 (Epic 3E-000095): Erinnerung setzen (Picker auf der Checkbox-
  // Zeile; Editor-Aufloesung und Guards im Modul).
  'task.setReminder': () => {
    void runSetReminderCommand();
  },
  // 4T-000216 (Epic 3E-000042): F1 bzw. Hilfe -> Hilfe oeffnet die Handbuch-
  // Ueberblicksseite (das fruehere Modal ist vollstaendig zurueckgebaut).
  'help.open': () => {
    openManualPage('overview');
  },
  // 4T-000644 (Epic 3E-000127): geführte Produkt-Tour. Der Eintrag hier ist der
  // Ausführungs-Pfad für Kommando-Palette und ein in den Einstellungen
  // belegtes Kürzel; der Menü-Weg läuft über seinen eigenen Kanal.
  'help.tour': () => {
    startTour();
  },
  // 4T-000620 (Epic 3E-000117): Bereichs-Statistik. Der Eintrag hier ist der
  // Ausfuehrungs-Pfad fuer Kommando-Palette, belegtes Kuerzel und
  // Statusbar-Platzierung; der Menue-Weg laeuft ueber seinen eigenen Kanal.
  'stats.openArea': () => {
    openAreaStatsPage();
  },
  // 4T-001759 (Epic 3E-000253): Uebersicht der Datenbank. Ausfuehrungs-Pfad
  // fuer Kommando-Palette, belegtes Kuerzel und Statusbar-Platzierung; der
  // Menue-Weg laeuft ueber seinen eigenen Kanal.
  'database.openOverview': () => {
    oeffneDatenbankUebersicht();
  },
  // 4T-001939 (Epic 3E-000257, Bauplan B8): Neuer Datensatz. Ausfuehrungs-Pfad
  // fuer Kommando-Palette und belegtes Kuerzel; kein Menue-Eintrag.
  'database.newRecord': () => {
    void neuerDatensatzFuerAktivenReiter();
  },
  // 4T-002389 (Epic 3E-000265, F4 A): Neue Karteikarte und Aufnehmen des aktiven
  // Dokuments; Ausfuehrungs-Pfad fuer Kommando-Palette und belegtes Kuerzel.
  'database.newCard': () => {
    void neueKarteikarteFuerAktivenReiter();
  },
  'database.adoptCard': () => {
    void aktivesDokumentAufnehmen();
  },
  // 4T-001944 (Epic 3E-000257, Bauplan B4): Konsistenz-Prüfung aller Tabellen;
  // Ausfuehrungs-Pfad fuer Kommando-Palette und belegtes Kuerzel.
  'database.checkConsistency': () => {
    pruefeKonsistenzAllerTabellen();
  },
  // 4T-002406 (Epic 3E-000266, F7 A): die Einzel-Maske der Karteikarte im aktiven
  // Dokument; Ausfuehrungs-Pfad fuer Kommando-Palette und belegtes Kuerzel.
  'database.openInForm': () => {
    void aktiveKarteikarteInMaske();
  },
  // 4T-002534 (Epic 3E-000267, F1 A): die Handgriffe des Abschnitts «Felder»;
  // Ausfuehrungs-Pfad fuer Kommando-Palette und belegtes Kuerzel.
  'database.addField': () => {
    void felderDerAktivenTabelle({ hinzufuegen: true });
  },
  'database.moveFieldUp': () => {
    void felderDerAktivenTabelle();
  },
  'database.moveFieldDown': () => {
    void felderDerAktivenTabelle();
  },
  // 4T-002535: Feld umbenennen, mit dem Formular im Abschnitt «Felder».
  'database.renameField': () => {
    void felderDerAktivenTabelle({ umbenennen: true });
  },
  // 4T-002536: Typ ändern, mit dem Formular im Abschnitt «Felder».
  'database.changeFieldType': () => {
    void felderDerAktivenTabelle({ typWechsel: true });
  },
  // 4T-002537: Feld löschen, mit dem Formular im Abschnitt «Felder».
  'database.deleteField': () => {
    void felderDerAktivenTabelle({ loeschen: true });
  },
  // 4T-002538: Pflicht-Angabe setzen, mit dem Formular im Abschnitt «Felder».
  'database.setFieldRequired': () => {
    void felderDerAktivenTabelle({ pflicht: true });
  },
  // 4T-002634 (Epic 3E-000268): Tabelle als CSV-Datei ausgeben, mit Tabellen-Wahl.
  'database.exportCsv': () => {
    void tabelleAlsCsvAusgeben();
  },
  // 4T-002635 (Epic 3E-000268): CSV-Datei in eine Tabelle einlesen, mit Tabellen-Wahl.
  'database.importCsv': () => {
    void csvInTabelleEinlesen();
  },
  // 4T-002769 (Epic 3E-000269): Datenbank als Paket ausgeben.
  'database.exportPaket': () => {
    void datenbankAlsPaketAusgeben();
  },
  // 4T-002771 (Epic 3E-000269): ein Paket einlesen.
  'database.importPaket': () => {
    void paketEinlesen();
  },
  // 4T-001599 (Epic 3E-000191): My Extended Memory. Ausfuehrungs-Pfad fuer
  // Kommando-Palette, belegtes Kuerzel und Statusbar-Platzierung; der
  // Menue-Weg laeuft ueber seinen eigenen Kanal.
  'memory.openPage': () => {
    openMemoryPage();
  },
  // 4T-000781 (Epic 3E-000161): drei Kommandos hatten bis hierher nur ihren
  // Menue- bzw. Statusbar-Weg und fielen aus Palette und Kuerzel-Dispatch
  // heraus, weil beide ausschliesslich ueber diese Map laufen. Sie rufen
  // dieselben Funktionen wie die zugehoerigen Menue-Kanaele; der Waechter
  // test/unit/renderer/kommando-dispatcher.test.js haelt die Map seither
  // gegen die Registry.
  'graph.openArea': () => {
    openAreaGraphTab();
  },
  'history.open': () => {
    openHistoryPageForActiveTab();
  },
  'view.toggleBlockProps': () => {
    void toggleBlockPropsPanel(state.activePaneIndex);
  },
};

// 4T-002642: Kommandos, die einem schon verarbeiteten Tastendruck weichen.
const VERLAUF_KOMMANDOS = new Set(['nav.back', 'nav.forward']);

// Map normalisiertes Binding -> Kommando-ID. Wird beim Start aus Registry
// plus Overrides gebaut; 4T-000208 baut sie bei hotkeys:changed neu.
let hotkeyDispatchMap = new Map();

/**
 * Baut die Zuordnung normalisiertes Binding -> Kommando-ID neu (Start,
 * Hotkey-Broadcast, Erweiterungs-Wechsel, Makro-Registrierung).
 */
export function rebuildHotkeyDispatchMap() {
  const effective = mergeBindings(state.hotkeyOverrides);
  // 4T-000292: Kommandos effektiv deaktivierter Erweiterungen verlieren ihr
  // Binding — kein toter Hotkey bei abgeschalteter Funktion.
  const disabledCommands = disabledCommandIdSet(getDisabledExtensionIds());
  const map = new Map();
  for (const cmd of COMMANDS) {
    if (cmd.editorScoped) continue;
    if (disabledCommands.has(cmd.id)) continue;
    for (const binding of effective[cmd.id] || []) {
      const normalized = normalizeBinding(binding);
      if (normalized && !map.has(normalized)) map.set(normalized, cmd.id);
    }
  }
  hotkeyDispatchMap = map;
}

// Tastenkürzel — zentraler Kommando-Dispatcher (4T-000207, Epic 3E-000015).
// Ersetzt die frueheren verstreuten Hotkey-Vergleiche: eventToBinding
// normalisiert den Tastendruck, der Map-Lookup ist O(1), der Handler
// kommt aus commandHandlers. Fuer Symbol-Tasten (z.B. '+', das auf
// englischem Layout Shift braucht) gibt es einen zweiten Lookup ohne
// Shift-Modifier — das erhaelt das layoutunabhaengige Zoom-Verhalten
// aus 4T-000017. Die Escape-Kaskade und die Nicht-Registry-Bindings
// (Tab-Indent, Such-Enter, Strg+Mausrad) bleiben eigene Listener.
/**
 * Loest einen Tastendruck ueber die Dispatch-Zuordnung auf und fuehrt den
 * Handler aus. Registriert wird er in app-input-bindings.js, bewusst nach der
 * Escape-Kaskade.
 *
 * @param {KeyboardEvent} e Tastatur-Ereignis des Fensters.
 */
export function handleCommandKeydown(e) {
  const binding = eventToBinding(e);
  if (!binding) return;
  let commandId = hotkeyDispatchMap.get(binding);
  if (commandId === undefined && isShiftSymbolEvent(e)) {
    commandId = hotkeyDispatchMap.get(stripShiftFromBinding(binding));
  }
  if (commandId === undefined) return;
  // 4T-002642: Hat ein Panel mit eigener Belegung (Buch-Panel) den Druck schon
  // verarbeitet, geht es vor; «Zurück» und «Vor» tun dann nichts.
  if (e.defaultPrevented && VERLAUF_KOMMANDOS.has(commandId)) return;
  const handler = commandHandlers[commandId];
  if (!handler) return;
  if (handler() !== false) e.preventDefault();
}
