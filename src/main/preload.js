// Preload-Bridge: contextBridge-API fuer den Renderer plus fs-nahe Helfer.
// 4T-000179 (Epic 3E-000039): Die komplette Markdown-Pipeline (markdown-it-
// Konfiguration, eigene Plugins, Frontmatter, Perspective Table, Portable-Konverter)
// ist nach src/shared/markdown/** extrahiert und dort Electron-frei testbar.
// Hier verbleiben nur die Bridge (IPC), Pfad-Helfer und der Aufruf des fs-abhaengigen
// Bild-Resolvers; dieser liegt seit 4T-002068 in preload-images.js.
'use strict';

const electron = require('electron');
const { contextBridge, ipcRenderer, webUtils } = electron;
const path = require('node:path');

const { githubLikeSlug } = require('../shared/markdown/slug.js');
const { extractFrontmatter, writeFrontmatter } = require('../shared/markdown/frontmatter.js');
// 4T-001045 (Epic 3E-000151): Mindmap-Kern; die Markdown-Instanz bekommt er hier
// gereicht. Modul-Objekt statt destrukturiertem md, weil configureExtensions
// module.exports.md beim Schalten einer Erweiterung NEU zuweist.
const { mindmapAusDokument } = require('../shared/mindmap-core.js');
const markdownModul = require('../shared/markdown/markdown.js');
const { ueberschriftenAnker } = require('../shared/markdown/plugins/toc.js');
// 4T-002160 (Epic 3E-000149): Format-Kern der Praesentation (4T-002159); die
// Bruecke darunter reicht seine Zerlegung unveraendert an den Renderer.
const { lesePraesentation } = require('../shared/presentation/presentation-core.js');
const {
  renderMarkdown,
  convertMarkdownPortable,
  configureExtensions,
  configureFrontmatterDisplay,
  configureHeadingNumbering,
  // 4T-000546 (Epic 3E-000097): Kalender-Konfiguration der Wert-Badges in der
  // Preload-Pipeline (das Renderer-Bundle haelt seinen eigenen Zustand in
  // calendar-config.js — fuer Render-Pane und Portable-Export zaehlt die
  // hiesige Instanz).
  setCalendarConfig,
} = require('../shared/markdown/markdown.js');
// 4T-000204: Task-Status-Konfiguration der Preload-Pipeline (das Renderer-
// Bundle haelt eine EIGENE plugins.js-Instanz — fuer Render-Pane und
// Portable-Export zaehlt die hiesige).
// 4T-000498 (Epic 3E-000090): dazu die Task-Marker-Konfiguration der
// Erweiterung "Aufgaben" (Global Filter, Ausblende-Option, Labels).
const { configureTaskStates, configureTaskMarkers } = require('../shared/markdown/plugins.js');
// 4T-000298 (Epic 3E-000053): Loader der externen Markdown-Plugins (vm-
// Evaluierung im Preload-Kontext, siehe Kopf-Kommentar des Moduls).
const { configureExternalExtensions } = require('./extensions/extension-loader.js');
// 4T-001758 (Epic 3E-000253): Kanal-Bindungen rund um die Datenbank.
const { datenbankBruecke } = require('./preload-datenbank.js');
// 4T-001505 (Zug 3E-000277): Kanal-Bindungen rund um Buecher.
const { buecherBruecke } = require('./preload-buecher.js');
// 4T-002021 (Epic 3E-000192): Aufloesen und Zeichnen der Diagramme.
const { diagrammeBruecke } = require('./preload-diagramme.js');
// 4T-002510 (Epic 3E-000402): Kanäle des Dashboards und der Abfrage-Aufruf.
const { dashboardBruecke } = require('./preload-dashboard.js');
// 4T-002023 (Epic 3E-000192): Puffer-Overlay samt Meldung an alle Fenster; seit
// 4T-002348 dort auch die Aufträge an das Fenster des ungespeicherten Stands.
const { bufferOverlayBridge, bufferEditBridge } = require('./preload-buffer-overlay.js');
// 4T-002348 (Epic 3E-000184): Kanal-Bindungen der Workflow-Ausführung.
const { workflowsBridge } = require('./preload-workflows.js');
// 4T-002649 (Epic 3E-000416): Wege in den Einstellungs-Speicher.
const { settingsBridge } = require('./preload-settings.js');
// 4T-003204 (Bündel 3E-000494): Rückfragen und Meldungen rund ums Speichern.
const { speicherDialogeBruecke } = require('./preload-speichern-dialoge.js');
// 4T-002068 (Epic 3E-000344): Bild-Umwandlung der Anzeige; Grenze und
// Begründung im Kopf des Moduls.
const { resolveImagesForBase, mindmapBilderAufloesen } = require('./preload-images.js');

// 4T-000017: Electron-Standard-Zoom (Strg + +/-/0, Strg + Mausrad) komplett
// abschalten. Der Renderer implementiert einen eigenen, pro-Tab gehaltenen
// Zoom ueber CSS auf den Inhalts-Containern. Ohne diese Limits wuerde
// Electron zusaetzlich auf webContents-Ebene zoomen — doppelt skaliert und
// inklusive Statusbar/Tabs/Menue, was wir explizit nicht wollen.
//
// Wichtig: Der Aufruf wird in DOMContentLoaded verlagert und defensiv mit
// try/catch geklammert. Direkt zur Preload-Modul-Ladezeit ist `webFrame` je
// nach Electron-Version noch nicht initialisiert; ein Zugriff darauf wirft
// dann eine Exception, die das Preload-Skript abbricht — Renderer kommt
// nicht hoch, ready-to-show feuert nicht, das Fenster bleibt unsichtbar.
window.addEventListener('DOMContentLoaded', () => {
  try {
    if (electron.webFrame && typeof electron.webFrame.setVisualZoomLevelLimits === 'function') {
      electron.webFrame.setVisualZoomLevelLimits(1, 1);
    }
  } catch (err) {
    console.warn('webFrame.setVisualZoomLevelLimits nicht verfuegbar:', err);
  }
});

// 4T-000788 (Epic 3E-000125): Wurzel der Bild-Auflösung, fensterlokal gesetzt.
// Bei gebundenem Bereich ist das dessen Wurzelordner, sonst null. Der Wert
// kommt über configureAttachmentArea vom Renderer (Muster
// configureFrontmatterDisplay); als Parameter der Render-Signatur wäre er an
// jedem Aufrufer einzeln nachzuziehen, und eine vergessene Stelle fiele still
// auf die enge Grenze zurück, ohne dass ein Test das bemerkt.
let bildAufloesungsWurzel = null;

function configureAttachmentArea(rootPath) {
  bildAufloesungsWurzel = typeof rootPath === 'string' && rootPath !== '' ? rootPath : null;
}

contextBridge.exposeInMainWorld('api', {
  plattform: process.platform, // 4T-001202: fuer plattformabhaengige Renderer-Voreinstellungen
  // Datei-Operationen
  openDialog: () => ipcRenderer.invoke('file:openDialog'),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  // 4T-000945 (Story 4S-000786): opts = { expected, force } — Stand-Pruefung vor
  // dem Ueberschreiben; ohne opts unveraendertes Verhalten.
  saveFile: (p, content, opts) => ipcRenderer.invoke('file:save', p, content, opts),
  // 4T-001805 (Epic 3E-000292): dateiArt waehlt Filter-Eintrag und
  // Vorschlags-Endung aus der Tafel des Hauptprozesses; ohne Angabe bleibt es
  // bei Markdown.
  saveFileAs: (suggested, content, dateiArt, opts) =>
    ipcRenderer.invoke('file:saveAs', suggested, content, dateiArt, opts),
  pushRecent: (p) => ipcRenderer.invoke('recent:push', p),
  // 4T-002641 (Epic 3E-000397): zuletzt gesehene Stelle je Dokument.
  lesePositionLesen: (p) => ipcRenderer.invoke('lesePosition:lesen', p),
  lesePositionMerken: (p, stelle) => ipcRenderer.invoke('lesePosition:merken', p, stelle),

  // 4T-001587 (Epic 3E-000160): Ex- und Import der eigenen Einrichtung. Die
  // Liste traegt nur Kennung, Beschriftungs-Schluessel und Anzahl; die Werte
  // bleiben im Hauptprozess, bis die Datei fertig ist.
  exchangeList: () => ipcRenderer.invoke('exchange:list'),
  exchangeBuild: (auswahl) => ipcRenderer.invoke('exchange:build', auswahl),
  // 4T-001588: Einlesen in drei Schritten — Datei waehlen, Plan holen,
  // Uebernahme ausloesen. Der Plan traegt Wirkungen und Zahlen, nie Werte.
  exchangeOpenDialog: () => ipcRenderer.invoke('exchange:openDialog'),
  exchangePlan: (dateiPfad) => ipcRenderer.invoke('exchange:plan', dateiPfad),
  exchangeApply: () => ipcRenderer.invoke('exchange:apply'),
  // 4T-001592 (Epic 3E-000129): Sprach-Vorlage ausgeben. Ohne Argument — der
  // Anzeige-Prozess waehlt weder Sprache noch Ziel; die Vorlage kommt immer aus
  // der englischen Fassung, und den Ort erfragt der Hauptprozess im Dialog.
  localesSaveTemplate: () => ipcRenderer.invoke('locales:saveTemplate'),
  // 4T-001593 (Epic 3E-000129): Einspielen in zwei Schritten — Datei waehlen,
  // dann pruefen und ablegen. Der Anzeige-Prozess reicht nur Pfad und Kennung
  // herein; Pruefung und Ablage liegen im Hauptprozess.
  localesOpenDialog: () => ipcRenderer.invoke('locales:openDialog'),
  localesImport: (dateiPfad, opts) => ipcRenderer.invoke('locales:import', dateiPfad, opts),
  localesConfirmReplace: (stamm) => ipcRenderer.invoke('locales:confirmReplace', stamm),
  localesList: () => ipcRenderer.invoke('locales:list'),
  localesRemove: (stamm) => ipcRenderer.invoke('locales:remove', stamm),
  // 4T-001594 (Epic 3E-000129): Der Katalog einer eingespielten Sprache kommt
  // über IPC statt über fetch — die Datei liegt im Benutzerprofil und damit
  // außerhalb des Bündels, das der fetch-Weg der mitgelieferten Fassungen
  // erreicht. Hinein geht allein die Kennung `custom:<code>`, heraus
  // {ok, id, code, name, werte} oder {ok:false, error}.
  localesRead: (id) => ipcRenderer.invoke('locales:read', id),
  // Bedien-Weg zum Entfernen: Der Hauptprozess stellt die eingespielten
  // Sprachen im System-Dialog zur Auswahl und entfernt die gewählte.
  localesRemoveDialog: () => ipcRenderer.invoke('locales:removeDialog'),
  // 4T-001596 (Epic 3E-000129): Alterungs-Hinweis. Der Anzeige-Prozess erhebt
  // die Luecke (dort stehen beide Kataloge nebeneinander) und fragt hier, ob
  // dieser Stand schon gemeldet wurde; die Programm-Version steuert der
  // Hauptprozess bei. Heraus kommt {ok, faellig}.
  localesGapNotice: (kennung, anzahl) => ipcRenderer.invoke('locales:gapNotice', kennung, anzahl),
  // Die eigene Sprachdatei auf dem Stand der laufenden Programmfassung: Der
  // Hauptprozess stellt die eingespielten Sprachen im System-Dialog zur Auswahl
  // und schreibt die gewaehlte vollstaendig neu — eigene Uebersetzungen
  // erhalten, Neues auf Englisch. Kein Argument: Die Wahl trifft der Anwender
  // im Dialog, nicht die eingestellte Sprache.
  localesUpdateDialog: () => ipcRenderer.invoke('locales:updateDialog'),
  // Einspielen, Ersetzen und Entfernen erreichen ALLE Fenster, den Auslöser
  // eingeschlossen: Die Sprach-Auswahl und ein eingestellter eigener Katalog
  // ziehen ohne Neustart nach (Muster onTaskStatesChanged).
  onLocalesChanged: (cb) => ipcRenderer.on('locales:changed', (_e, nutzlast) => cb(nutzlast)),

  // 4T-000303 (Epic 3E-000054): PDF-Export. Zielpfad-Dialog und Druck sind
  // getrennte Endpunkte, damit der Renderer den Print-Zustand erst nach
  // dem Dialog aufbaut (Begruendung am Handler in main.js).
  choosePdfExportTarget: (params) => ipcRenderer.invoke('pdf:chooseTarget', params),
  printPdfToFile: (targetPath) => ipcRenderer.invoke('pdf:print', targetPath),
  // 4T-002167 (Epic 3E-000347): HTML-Export nach dem Muster des PDF-Exports —
  // Zielpfad-Dialog, Schreiben des fertigen Texts und das KaTeX-Stilblatt mit
  // eingesetzten Schriften (nur bei Formeln abgerufen).
  chooseHtmlExportTarget: (params) => ipcRenderer.invoke('html:chooseTarget', params),
  writeHtmlExport: (targetPath, text) => ipcRenderer.invoke('html:write', targetPath, text),
  readHtmlExportKatexStyles: () => ipcRenderer.invoke('html:katexStyles'),
  // 4T-002163 (Epic 3E-000149): Ausgaben des Foliensatzes — PDF im
  // Folien-Format (Zielpfad ueber choosePdfExportTarget), Ordner-Wahl und das
  // Schreiben aller HTML-Seiten in einem Aufruf.
  printFolienPdf: (targetPath, size) =>
    ipcRenderer.invoke('presentationPdf:print', targetPath, size),
  chooseFolienHtmlOrdner: (params) => ipcRenderer.invoke('presentationHtml:chooseFolder', params),
  writeFolienHtml: (ordner, unterordner, dateien) =>
    ipcRenderer.invoke('presentationHtml:write', ordner, unterordner, dateien),
  // 4T-002294 (Epic 3E-000349): PowerPoint-Datei des Foliensatzes —
  // Speichern-Dialog und ein Auftrag mit allen Folien-Dokumenten und Notizen;
  // Bilder, Datei und Schreiben entstehen im Hauptprozess.
  choosePptxExportTarget: (params) => ipcRenderer.invoke('pptx:chooseTarget', params),
  exportFolienPptx: (auftrag) => ipcRenderer.invoke('presentationPptx:export', auftrag),
  // 4T-002295 (Epic 3E-000349): Bilder des Foliensatzes — Ordner-Wahl und ein
  // Auftrag mit allen Folien-Dokumenten; Bilder und Schreiben im Hauptprozess.
  chooseFolienBilderOrdner: (p) => ipcRenderer.invoke('presentationImages:chooseFolder', p),
  exportFolienBilder: (auftrag) => ipcRenderer.invoke('presentationImages:export', auftrag),
  // 4T-001479 (Epic 3E-000177): Druck ueber den Systemdialog. Kein Argument —
  // Format, Ausrichtung und Raender liest der Hauptprozess aus dem Store,
  // alles Uebrige waehlt der Anwender im Dialog des Betriebssystems.
  printToSystemPrinter: () => ipcRenderer.invoke('print:system'),

  // Dialog-Helfer fuer Dirty-State, Konflikt-Strategie, Schreib-Fehler und
  // fehlenden Bereich (seit 4T-003204 eigenes Modul).
  ...speicherDialogeBruecke(ipcRenderer),
  // 4T-000512 (Epic 3E-000092): Lösch-Bestätigung eines Ereignis-Eintrags.
  eventsConfirmDelete: (entryText) => ipcRenderer.invoke('events:confirmDelete', entryText),
  // 4T-001851 (Epic 3E-000110): Rueckfrage vor dem Loeschen einer nicht leeren
  // Spalte der Kanban-Tafel.
  kanbanConfirmDeleteColumn: (a) => ipcRenderer.invoke('kanban:confirmDeleteColumn', a),
  // 4T-000515 (Epic 3E-000092): Ereignis-Aggregation (Index-Abfrage) und
  // Frontmatter-Rueckschreiben in nicht geoeffnete Quell-Dateien.
  eventsQuery: (query) => ipcRenderer.invoke('events:query', query),
  eventsApplyFrontmatterEdit: (params) => ipcRenderer.invoke('events:applyFrontmatterEdit', params),

  // Window-Close-Bestaetigung: Renderer ruft dies, sobald alle dirtigen Tabs
  // gespeichert oder verworfen sind und das Fenster zugehen darf.
  confirmClose: () => ipcRenderer.invoke('window:confirmClose'),
  resolveLink: (basePath, target) => ipcRenderer.invoke('file:resolveLink', basePath, target),
  isMarkdownPath: (p) => ipcRenderer.invoke('file:isMarkdown', p),
  fileExists: (p) => ipcRenderer.invoke('file:exists', p),
  // 4T-000604 (Epic 3E-000113): Dateisystem-Zeitstempel (birthtime/mtime) für die
  // Zeitstempel-Automatik beim Speichern; liefert null, wenn die Datei (noch)
  // nicht lesbar ist.
  getFileTimes: (p) => ipcRenderer.invoke('file:getTimes', p),
  unwatchFile: (p) => ipcRenderer.invoke('file:unwatch', p),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),

  // Pfad-Helfer (Dateinamen ohne Verzeichnis)
  basename: (p) => path.basename(p),
  dirname: (p) => path.dirname(p),
  // 4T-000347 (Epic 3E-000062): relativer Pfad fuer die bereichsrelative Ordner-
  // Anzeige in Backlinks- und Tag-Panel (Ordner ab der Index-Wurzel).
  relative: (from, to) => path.relative(from, to),

  // Drag-&-Drop: seit Electron 32 ist File.path weg, daher webUtils.
  getPathForFile: (file) => webUtils.getPathForFile(file),

  // 4T-000787 (Epic 3E-000125): Anlage ablegen und Verweis-Pfad erhalten. Der eine
  // Kanal beider Eingabewege. Das Parameter-Objekt wird als GANZES gereicht und
  // nicht feldweise kopiert; ein feldweises Nachbauen an dieser Naht hat sich
  // als stille Falle erwiesen, sobald der Vertrag um ein Feld waechst
  // (Entwicklungsrichtlinien, Abschnitt „Prozess- und Modul-Schnitt").
  storeAttachment: (params) => ipcRenderer.invoke('attachment:store', params),

  // 4T-000790 (Epic 3E-000125): Anlage in der Standardanwendung öffnen. Eigener
  // Kanal mit shell.openPath; die Beschränkung von openExternal auf http/https
  // bleibt unangetastet, weil sie einen anderen Weg schützt.
  openAttachment: (params) => ipcRenderer.invoke('attachment:open', params),

  // 4T-000791 (Epic 3E-000125): Anlagen-Einstellung lesen und schreiben (global
  // und je Bereich, Muster templates:getConfig/setAreaConfig).
  attachmentsGetConfig: () => ipcRenderer.invoke('attachments:getConfig'),
  attachmentsSetGlobalConfig: (config) => ipcRenderer.invoke('attachments:setGlobalConfig', config),
  attachmentsSetAreaConfig: (config) => ipcRenderer.invoke('attachments:setAreaConfig', config),

  // 4T-000788 (Epic 3E-000125): Wurzel der Bild-Auflösung setzen (Muster
  // configureFrontmatterDisplay). Fensterlokal, weil jedes Fenster einen
  // eigenen Bereich tragen kann; beim App-Start und bei jedem Bereichs-Wechsel
  // aufzurufen, mit null beim Schließen des Bereichs.
  configureAttachmentArea: (rootPath) => configureAttachmentArea(rootPath),

  // Settings: der allgemeine Weg (getSetting, setSetting) und seit 4T-002649
  // die eigenen Kanäle der Einstellungen, die er abweist (eigenes Modul).
  ...settingsBridge(ipcRenderer),

  // 4T-000581/4T-000582 (Epic 3E-000107): Rechtschreibpruefung. Das falsch
  // geschriebene Wort samt Vorschlaegen meldet ausschliesslich der
  // Main-Prozess (webContents 'context-menu'); Ersetzen und Woerterbuch
  // brauchen ebenfalls Main-Zugriff. Der Schalter-Broadcast erreicht alle
  // Fenster einschliesslich des ausloesenden.
  onSpellcheckContext: (cb) => ipcRenderer.on('spellcheck:context', (_e, payload) => cb(payload)),
  onSpellcheckChanged: (cb) => ipcRenderer.on('spellcheck:changed', (_e, value) => cb(value)),
  spellcheckReplace: (word) => ipcRenderer.invoke('spellcheck:replace', word),
  spellcheckAddWord: (word) => ipcRenderer.invoke('spellcheck:addWord', word),
  spellcheckRemoveWord: (word) => ipcRenderer.invoke('spellcheck:removeWord', word),
  spellcheckListWords: () => ipcRenderer.invoke('spellcheck:listWords'),

  // 4T-000204: aktives Task-Status-Set der Render-Pipeline setzen (Aufruf
  // beim App-Start und bei jedem taskStates-Broadcast; Labels kommen
  // bereits lokalisiert aus dem Renderer).
  configureTaskStates: (states) => configureTaskStates(states),
  // 4T-000498 (Epic 3E-000090): Task-Marker-Konfiguration der Render-Pipeline
  // (Muster configureTaskStates; Aufruf beim App-Start und bei jedem
  // tasksConfig-Broadcast; Labels kommen lokalisiert aus dem Renderer).
  configureTaskMarkers: (cfg) => configureTaskMarkers(cfg),
  // 4T-000498: Multi-Window-Broadcast bei tasksConfig-Aenderung.
  onTasksConfigChanged: (cb) => ipcRenderer.on('tasksConfig:changed', (_e, cfg) => cb(cfg)),
  // 4T-000204: Multi-Window-Broadcast bei taskStates-Aenderung.
  onTaskStatesChanged: (cb) => ipcRenderer.on('taskStates:changed', (_e, states) => cb(states)),

  // 4T-000526 (Epic 3E-000095): Erinnerungen — Zustellung faelliger Anker vom
  // Main-Pruefer, Panel-Daten, Muting/Wiederausloesung und die zuschaltbare
  // System-Notification (Anzeige im Main, Klick holt das Fenster nach vorn).
  onRemindersDue: (cb) => ipcRenderer.on('reminders:due', (_e, payload) => cb(payload)),
  onRemindersChanged: (cb) => ipcRenderer.on('reminders:changed', (_e, payload) => cb(payload)),
  remindersList: () => ipcRenderer.invoke('reminders:list'),
  remindersMute: (keys) => ipcRenderer.invoke('reminders:mute', keys),
  remindersRetrigger: (keys) => ipcRenderer.invoke('reminders:retrigger', keys),
  remindersSystemNotify: (payload) => ipcRenderer.invoke('reminders:systemNotify', payload),
  // 4T-001727 (Epic 3E-000305): Meldung in allen Fenstern — Raeumen nach einer
  // Bearbeitung in einem anderen Fenster, Anspruch vor der Bearbeitung,
  // Rueckgabe nach gescheitertem Schreiben und Nachholen des offenen Stands.
  onRemindersHandled: (cb) => ipcRenderer.on('reminders:handled', (_e, payload) => cb(payload)),
  remindersClaim: (entry) => ipcRenderer.invoke('reminders:claim', entry),
  remindersRelease: (entry) => ipcRenderer.invoke('reminders:release', entry),
  remindersOpen: () => ipcRenderer.invoke('reminders:open'),
  // Datei-Link: oeffnet im Fenster des Herkunfts-Bereichs (Anfrage und Auftrag).
  remindersOpenSource: (ziel) => ipcRenderer.invoke('reminders:openSource', ziel),
  onRemindersOpenSource: (cb) => ipcRenderer.on('reminders:openSource', (_e, ziel) => cb(ziel)),
  // 4T-000528 (Epic 3E-000095): Multi-Window-Broadcast bei remindersConfig-Aenderung.
  onRemindersConfigChanged: (cb) => ipcRenderer.on('remindersConfig:changed', (_e, cfg) => cb(cfg)),

  // 4T-000637 (Epic 3E-000069): Wecker — Zustellung faelliger Wecker vom
  // Main-Pruefer (seit 4T-001728 an alle Fenster), Bestaetigen und Schlummern gegen
  // dessen Session-Zustand, Multi-Window-Broadcast der Wecker-Liste. Die
  // System-Benachrichtigung laeuft ueber den neutralen Kanal notify:system
  // (dieselbe Anzeige-Logik wie bei den Erinnerungen).
  onAlarmDue: (cb) => ipcRenderer.on('alarm:due', (_e, payload) => cb(payload)),
  onClockAlarmsChanged: (cb) => ipcRenderer.on('clockAlarms:changed', (_e, list) => cb(list)),
  alarmSnooze: (key, minutes) => ipcRenderer.invoke('alarm:snooze', { key, minutes }),
  alarmConfirm: (key) => ipcRenderer.invoke('alarm:confirm', { key }),
  // 4T-001728 (Epic 3E-000305): Raeumen und Nachholen der Wecker-Meldung.
  onAlarmHandled: (cb) => ipcRenderer.on('alarm:handled', (_e, payload) => cb(payload)),
  alarmOpen: () => ipcRenderer.invoke('alarm:open'),
  systemNotify: (payload) => ipcRenderer.invoke('notify:system', payload),

  // 4T-000638 (Epic 3E-000069): Timer und Stoppuhr — Zustellung abgelaufener
  // Timer vom Main-Pruefer (seit 4T-001728 an alle Fenster) und die Multi-Window-
  // Broadcasts beider Listen. Start, Pause und Zuruecksetzen laufen ueber
  // den normalen Einstellungs-Weg (setSetting), weil der Zustand im Store
  // liegt; ein eigener Kanal waere doppelte Verdrahtung.
  // 4T-000639 (Epic 3E-000069): Multi-Window-Broadcast der Panel-Ueberschriften.
  onSidebarIconHeadingsChanged: (cb) =>
    ipcRenderer.on('sidebarIconHeadings:changed', (_e, value) => cb(value)),
  // 4T-000855 (Epic 3E-000164): Multi-Window-Broadcast des Hoehen-Modells.
  onSidebarHeightModeChanged: (cb) =>
    ipcRenderer.on('sidebarHeightMode:changed', (_e, value) => cb(value)),
  // 4T-001580 (Epic 3E-000283): Multi-Window-Broadcast des Falt-Modus der
  // Statusleiste.
  onStatusbarCollapseModeChanged: (cb) =>
    ipcRenderer.on('statusbarCollapseMode:changed', (_e, value) => cb(value)),
  // 4T-001765 (Epic 3E-000186): Multi-Window-Broadcast der Darstellung nicht
  // aktivierbarer Schalter.
  onStatusbarUnavailableModeChanged: (cb) =>
    ipcRenderer.on('statusbarUnavailableMode:changed', (_e, value) => cb(value)),
  // 4T-002433 (Epic 3E-000375): Multi-Window-Broadcast der Lage der
  // Gliederungsspuren bei Listen.
  onListFoldTrackPositionChanged: (cb) =>
    ipcRenderer.on('listFoldTrackPosition:changed', (_e, value) => cb(value)),

  onTimerDue: (cb) => ipcRenderer.on('timer:due', (_e, payload) => cb(payload)),
  // 4T-001728: Raeumen, Anspruch und Nachholen der Timer-Meldung.
  onTimerHandled: (cb) => ipcRenderer.on('timer:handled', (_e, payload) => cb(payload)),
  timerClaim: (ids) => ipcRenderer.invoke('timer:claim', ids),
  timerOpen: () => ipcRenderer.invoke('timer:open'),
  onClockTimersChanged: (cb) => ipcRenderer.on('clockTimers:changed', (_e, list) => cb(list)),
  onClockStopwatchChanged: (cb) => ipcRenderer.on('clockStopwatch:changed', (_e, sw) => cb(sw)),

  // 4T-000208: Multi-Window-Broadcast bei Hotkey-Override-Aenderung (Menue
  // baut der Main selbst neu; der Renderer zieht Dispatcher-Map,
  // Editor-Keymap und Hilfe-Tabelle nach).
  onHotkeysChanged: (cb) => ipcRenderer.on('hotkeys:changed', (_e, overrides) => cb(overrides)),

  // System
  getLocale: () => ipcRenderer.invoke('app:locale'),
  getVersion: () => ipcRenderer.invoke('app:version'),
  // 4T-001335 (Epic 3E-000237): Kennzeichnung der zweiten Auspraegung oder null.
  getAuspraegung: () => ipcRenderer.invoke('app:auspraegung'),
  // 4T-001993 (Epic 3E-000188): Ort der Daten der portablen Fassung und dessen
  // Öffnen. Das Öffnen reicht bewusst keinen Wert weiter: Welcher Ordner
  // aufgeht, bestimmt allein der Hauptprozess.
  getPortablerBetrieb: () => ipcRenderer.invoke('app:portablerBetrieb'),
  oeffneDatenOrdner: () => ipcRenderer.invoke('app:oeffneDatenOrdner'),
  getTheme: () => ipcRenderer.invoke('theme:current'),
  // 4T-000030: Theme-Vorzug ('light' | 'dark' | 'system'). 'system' folgt dem
  // OS-Theme (alte Logik), die anderen erzwingen das jeweilige Theme.
  getThemePref: () => ipcRenderer.invoke('theme:getPref'),
  setThemePref: (value) => ipcRenderer.invoke('theme:setPref', value),

  // 4T-000377 (Epic 3E-000071): Klipboard-Zugriff für das Editor-Kontextmenü.
  // Electron-Klipboard (synchron, kein Permission-Prompt wie navigator.
  // clipboard, kein Fokus-Verlust). Nur Text — das Kontextmenü arbeitet auf
  // Markdown-Quelltext.
  clipboardReadText: () => electron.clipboard.readText(),
  // 4T-002554: Tabellen-Form, nur als Erkennungs-Signal für «Einfügen».
  clipboardReadHTML: () => electron.clipboard.readHTML(),
  clipboardWriteText: (text) => electron.clipboard.writeText(text == null ? '' : String(text)),

  // Markdown-Rendering
  // 4T-000282: opts wird an den Kern-Render durchgereicht (frontmatterBlock:
  // false unterdrueckt die Frontmatter-Zeile, z.B. in Markdown-Embeds).
  renderMarkdown: (text, basePath, opts) => {
    // 4T-000179: Kern-Render in src/shared/markdown/markdown.js (inkl.
    // perspective-portable-Weiche und Frontmatter-Strip); hier nur der DOM-nahe
    // lang-Kontext und der fs-abhaengige Bild-Resolver.
    const lang = (document.documentElement.lang || 'de').split('-')[0].toLowerCase();
    const html = renderMarkdown(text, lang, opts);
    return resolveImagesForBase(html, basePath, bildAufloesungsWurzel);
  },
  // 4T-002792 (Epic 3E-000434): Code-Frage des Scanners der %%-Kommentare.
  // Editor-Einfaerbung, Tafel und Quelltext-Export rufen den Scanner im
  // Renderer; ob ein Marker in einem Code-Stueck liegt, entscheidet aber der
  // Zerleger der Anzeige, und der lebt hier und nicht im Renderer (derselbe
  // Weg wie buildMindmap). 4T-002802: Der Renderer legt das ganze Dokument
  // oder einen Abschnitt vor, jeder zu beurteilende Marker durch eine Kennung
  // ersetzt, dazu das Leit-Zeichen der Kennungen, ob das Dokument die
  // Portable-Kennzeichnung traegt, und als Optionen die Definitionen des ganzen
  // Dokuments (Verweise und Fussnoten, fuer einen Abschnitt). Er bekommt die
  // Nummern der Kennungen in Code und der unsicheren, die Anfangs-Zeilen der
  // obersten Bloecke und die Definitionen des Textes, oder keine Antwort
  // (null). Rein lesend, ohne Datei-Zugriff; der Kern liest von den Optionen
  // nur Zeichenketten in Tafeln ohne Prototyp, alles ausser Zeichenketten als
  // Text bleibt ohne Antwort, die Laenge begrenzt der Kern.
  kommentarImCode: require('../shared/markdown/plugins/comments.js').kommentarImCode,
  // 4T-002797 (Epic 3E-000449): der Quelltext ohne private Kommentare für Druck,
  // PDF und HTML-Export aus der Quelltext-Ansicht, auch in den Rümpfen von
  // Datentabelle, Canvas-Fläche und den übrigen Sonder-Blöcken; die braucht den
  // Zerleger der Anzeige, der hier lebt. Rein lesend: Zeichenkette hinein,
  // Zeichenkette heraus, alles andere bleibt ohne Antwort (prüft der Kern).
  quelltextOhneKommentare: markdownModul.quelltextOhneKommentare,
  // 4T-003052 (Bündel 3E-000463): die Anker der Überschriften, wie die
  // gerenderte Ansicht sie setzt; der Editor sucht damit die Zeile zu einem
  // Verweis `[…](#anker)`. Rein lesend: Zeichenkette hinein, Liste heraus.
  ueberschriftenAnker: (text) => ueberschriftenAnker(markdownModul.md, text),
  // 4T-001045 (Epic 3E-000151): Knoten-Baum fuer die Mindmap-Ansicht, derselbe
  // Weg wie renderMarkdown. Die Anordnung rechnet bewusst der Renderer, weil
  // sie eine echte Textmessung braucht. 4T-002068: Bilder der Notizen über die
  // Bild-Umwandlung ohne Dokument-Pfad (Kopf von preload-images.js).
  buildMindmap: (text, opts) =>
    mindmapBilderAufloesen(mindmapAusDokument(text, markdownModul.md, opts || {})),
  // 4T-002160 (Epic 3E-000149): Folien-Zerlegung eines Praesentations-Dokuments,
  // derselbe Weg wie buildMindmap: Der Kern bekommt die Markdown-Instanz
  // gereicht, weil sie entscheidet, wo `---` eine thematische Linie ist; sie
  // lebt hier und nicht im Renderer. Rein lesend und ohne Datei-Zugriff; der
  // Renderer rendert jede Folie danach ueber renderMarkdown.
  lesePraesentation: (text, opts) =>
    lesePraesentation(text, { ...(opts || {}), md: markdownModul.md }),
  // 4T-002021 (Epic 3E-000192): Diagramm zu einer Datentabelle, derselbe Weg
  // wie renderMarkdown; die Begruendung des eigenen Moduls steht dort. Seit
  // 4T-002023 dazu das Lesen einer Tabelle in einem anderen Dokument.
  ...diagrammeBruecke(ipcRenderer),
  // 4T-000282/4T-000284: Frontmatter-Zeile der Preload-Pipeline schalten
  // (Muster configureTaskStates; Aufruf beim App-Start und bei jedem
  // Settings-Broadcast).
  configureFrontmatterDisplay: (enabled) => configureFrontmatterDisplay(enabled),
  // 4T-000546 (Epic 3E-000097): calendarSystems-Konfiguration in die Render-
  // Pipeline schalten (Muster configureFrontmatterDisplay).
  calendarConfigureRender: (config) => setCalendarConfig(config),
  // 4T-000284: Multi-Window-Broadcast bei Aenderung von render.showFrontmatter.
  onFrontmatterDisplayChanged: (cb) =>
    ipcRenderer.on('frontmatterDisplay:changed', (_e, enabled) => cb(enabled)),
  // 4T-000471 (Epic 3E-000087): Nummerierungs-Zustand der Preload-Pipeline
  // schalten (Muster configureFrontmatterDisplay) und Multi-Window-Broadcast
  // bei Aenderung von render.headingNumbering.
  configureHeadingNumbering: (cfg) => configureHeadingNumbering(cfg),
  onHeadingNumberingChanged: (cb) =>
    ipcRenderer.on('headingNumbering:changed', (_e, cfg) => cb(cfg)),
  // 4T-000312 (Epic 3E-000055): Multi-Window-Broadcast bei Aenderung von
  // render.frontmatterExpanded (dauerhaft ausgeklappte Darstellung).
  onFrontmatterExpandedChanged: (cb) =>
    ipcRenderer.on('frontmatterExpanded:changed', (_e, expanded) => cb(expanded)),
  // 4T-000414 (Epic 3E-000078): Multi-Window-Broadcast bei Aenderung von
  // scripts.run (Skript-Bloecke ausfuehren).
  onPerspectiveScriptsChanged: (cb) =>
    ipcRenderer.on('perspectiveScripts:changed', (_e, enabled) => cb(enabled)),
  // 4T-001576 (Epic 3E-000282): Multi-Window-Broadcast bei Aenderung von
  // input.cursorSprung (Cursor-Sprung hinter den Listen-Marker).
  onCursorSprungChanged: (cb) => ipcRenderer.on('cursorSprung:changed', (_e, value) => cb(value)),
  // 4T-000292 (Epic 3E-000052): Erweiterungs-Schalt-Zustand der Preload-
  // Pipeline setzen — baut beide markdown-it-Instanzen mit dem aktiven
  // Plugin-Satz neu auf (Muster configureTaskStates; Aufruf beim App-Start
  // und bei jedem extensions:changed-Broadcast).
  configureExtensions: (disabledIds) => configureExtensions(disabledIds),
  // 4T-000292: Multi-Window-Broadcast bei Aenderung von extensions.disabled.
  onExtensionsChanged: (cb) => ipcRenderer.on('extensions:changed', (_e, ids) => cb(ids)),
  // --- 4T-000298 (Epic 3E-000053): externe Erweiterungen -------------------------
  // Verzeichnis-Scan, Vertrauens-Dialog, Entfernen und Explorer-Zugang
  // laufen im Main (IDs statt Pfade, Whitelist gegen den Scan-Stand);
  // die Markdown-Plugin-Konfiguration evaluiert der Preload-Loader.
  scanExternalExtensions: () => ipcRenderer.invoke('extensions:scanExternal'),
  confirmExternalExtensionTrust: (id) => ipcRenderer.invoke('extensions:confirmTrust', id),
  removeExternalExtension: (id) => ipcRenderer.invoke('extensions:removeExternal', id),
  openExternalExtensionsDir: () => ipcRenderer.invoke('extensions:openDir'),
  // 4T-000927 (Epic 3E-000016): Zugang zu den Entwickler-Werkzeugen, seit dem
  // Entfall des Menueeintrags der einzige. Das Umschalten ist eine Faehigkeit
  // des Hauptprozesses und braucht deshalb den Weg ueber die Prozess-Grenze;
  // der Handler trifft genau das Fenster, aus dem der Aufruf kommt.
  toggleDevTools: () => ipcRenderer.invoke('window:toggleDevTools'),
  configureExternalMarkdownPlugins: (descriptors) => configureExternalExtensions(descriptors),
  // Multi-Window-Broadcast bei Aenderung von extensionsExternal.enabled.
  onExternalExtensionsChanged: (cb) => ipcRenderer.on('extensionsExternal:changed', () => cb()),
  // 4T-000289 (Epic 3E-000051): Multi-Window-Broadcast bei Aenderung des
  // Sidebar-Layouts (sidebar.layout).
  onSidebarLayoutChanged: (cb) =>
    ipcRenderer.on('sidebarLayout:changed', (_e, layout) => cb(layout)),
  // 4T-000624 (Epic 3E-000119): Multi-Window-Broadcast bei Aenderung der
  // globalen Sidebar-Varianten (sidebar.layoutVariants).
  onSidebarLayoutVariantsChanged: (cb) =>
    ipcRenderer.on('sidebarLayoutVariants:changed', (_e, variants) => cb(variants)),
  // 4T-000049: Frontmatter-Daten fuer Renderer-Konsumenten. Wird in 4T-000050
  // (Aliases) und 4T-000051 (Properties-Editor) genutzt. Liefert
  // { raw, data, body, parseError, endOffset } analog extractFrontmatter.
  getFrontmatter: (text) => extractFrontmatter(text),
  // 4T-000051: Round-Trip-Schreiben von Frontmatter-Feldern. Liefert den
  // neuen Datei-Text zurueck (Renderer ruft danach api.saveFile auf).
  // Erhaltung von Kommentaren und Stil fuer nicht-geaenderte Felder.
  writeFrontmatter: (text, newData, options) => writeFrontmatter(text, newData, options),
  // 4T-000014: Slug-Berechnung im Renderer-Modul verfuegbar machen,
  // damit das Outline-Panel im Render-Modus den passenden DOM-Anker findet.
  slugifyHeading: (text) => githubLikeSlug(String(text || '')),

  // 4T-000041: Konverter perspective-table → inline HTML-Tabelle. Liefert den
  // konvertierten Markdown-Text fuer den Export 'Portables Markdown'.
  // 4T-000512 (Epic 3E-000092): lang fuer die lokalisierten Texte der
  // statischen Ereignis-Tabelle im Export (Default 'de').
  // 4T-001594 (Epic 3E-000129): labelCatalog für eine eingespielte eigene
  // Sprache. Dieses Modul kennt kein Benutzerprofil und kann ihren Katalog
  // nicht selbst von Platte holen; der Aufrufer gibt ihn mit, sonst bleibt es
  // beim bisherigen Weg über die Sprachdatei des Bündels.
  convertMarkdownPortable: (text, lang, labelCatalog) =>
    convertMarkdownPortable(text, true, lang, labelCatalog),

  // 4T-000213 (Epic 3E-000042): gebuendelte Handbuch-Seite aus dem Main holen
  // (Markdown-Quelltext; pageId wird im Main gegen die Registry geprueft).
  // Der fruehere perspective-table-Spezialweg (4T-000036) ist mit 4T-000216 hierin
  // aufgegangen.
  getManualPageContent: (pageId, locale) =>
    ipcRenderer.invoke('help:getManualPage', pageId, locale),

  // 4T-000758 (Epic 3E-000142): alle gebuendelten Handbuch-Seiten einer Sprache
  // in einem Zug, fuer die Suche ueber das ganze Handbuch. Ein Einzel-Abruf
  // je Seite waere hier sinnlos, weil die Suche immer alle Seiten braucht,
  // und kostete rund drei Dutzend Prozess-Grenzen je Suchlauf.
  getAllManualPages: (locale) => ipcRenderer.invoke('help:getAllManualPages', locale),

  // 4T-000015: Backlinks. requestBacklinks registriert den Owner (Fenster +
  // Pane) auf der Wurzel, releaseBacklinks gibt ihn frei (B-01, 4T-000175).
  // onBacklinksInvalidated meldet Watcher-Updates aus dem Main.
  requestBacklinks: (filePath, paneIdx) =>
    ipcRenderer.invoke('backlinks:request', { filePath, paneIdx }),
  releaseBacklinks: (filePath, paneIdx) =>
    ipcRenderer.invoke('backlinks:release', { filePath, paneIdx }),
  // B-13 (4T-000175): Klick-Fallback ueber den Backlinks-Index, wenn das
  // dokument-relative Wiki-Ziel nicht existiert.
  resolveWikiTargetInIndex: (filePath, basename) =>
    ipcRenderer.invoke('wikiLink:resolveInIndex', { filePath, basename }),
  // 4T-000020: Batch-Lookup fuer den Markdown-Linter (broken-wiki-link).
  // 4T-003244: `pfade` trägt Einbettungen und Markdown-Verweise.
  resolveWikiTargets: (filePath, basenames, pfade) =>
    ipcRenderer.invoke('linter:resolveWikiTargets', { filePath, basenames, pfade }),
  // 4T-000050: Wiki-Link-Klick mit Alias-Fallback. Renderer ruft das auf,
  // wenn die direkte Datei nicht existiert; Antwort enthaelt Kandidaten-
  // Liste und optional den aufloesenden Alias-Text.
  resolveWikiTargetByAlias: (filePath, basename) =>
    ipcRenderer.invoke('wikiLink:resolveByAlias', { filePath, basename }),
  // 4T-000055: Wiki-Embed-Datei lesen (mit optionaler Anker-Extraktion).
  // Wird vom Renderer-Postprocessing fuer Markdown-Embeds aufgerufen.
  // Antwort: { ok, path, displayPath, content } oder { ok: false, error }.
  readEmbedFile: (basePath, embedPath, anchor) =>
    ipcRenderer.invoke('embed:read', { basePath, embedPath, anchor }),
  // 4T-001486 (Epic 3E-000199): Ziel-Pfad einer Nicht-Markdown-Einbettung
  // ueber dieselben drei Stufen und dieselbe Bereichs-Grenze wie eine
  // Markdown-Einbettung. Antwort: { ok, path } oder { ok: false, error }.
  resolveEmbedTarget: (basePath, embedPath, kind) =>
    ipcRenderer.invoke('embed:resolveTarget', { basePath, embedPath, kind }),
  // 4T-001486: Inhalt einer Bild-Einbettung als Daten-Adresse — die
  // Inhalts-Sicherheits-Regel lässt für Bilder seit 4T-002068 allein
  // Daten-Adressen zu (`img-src data:`).
  // Antwort: { ok, path, dataUrl } oder { ok: false, error }.
  readEmbedImage: (basePath, embedPath) =>
    ipcRenderer.invoke('embed:readImage', { basePath, embedPath }),
  // 4T-001805 (Epic 3E-000292): Ziele einer Canvas-Flaeche als Pfade fuer das
  // offene Format JSON Canvas — derselbe dreistufige Aufloeser und dieselbe
  // Bereichs-Grenze wie eine Einbettung, aber ohne Datei-Inhalt und ohne
  // absoluten Pfad. Antwort: { ok, treffer: [{ pfad, datei }] }; ein nicht
  // aufloesbares Ziel fehlt in der Liste.
  resolveCanvasExchangeTargets: (basePath, ziele) =>
    ipcRenderer.invoke('canvas:loeseAustauschZiele', { basePath, ziele }),
  // 4T-001957 (Epic 3E-000319): Angaben aus dem Kopf der verlinkten Notizen einer
  // Kanban-Tafel, gebuendelt je Zeichnen. Parameter { basePath, schluessel, ziele };
  // Antwort { ok, ergebnisse } mit je Ziel null oder { werte }.
  kanbanNotizAngaben: (params) => ipcRenderer.invoke('kanban:notizAngaben', params),
  // 4T-001805: Ergebnis-Meldung des Austauschs. Der Anzeige-Prozess schickt
  // Zahlen und Posten-Kennungen, die Saetze entstehen im Hauptprozess.
  showCanvasExchangeReport: (bericht) => ipcRenderer.invoke('canvas:austauschBericht', bericht),
  // 4T-001806 (Epic 3E-000292): Einlesen einer oder mehrerer JSON-Canvas-Dateien.
  // Ohne Parameter: Die Auswahl trifft der Anwender im Dialog des
  // Betriebssystems. Antwort: { ok, ergebnisse: [{ name, pfad?, zahlen?,
  // verluste?, fehler? }] } oder { ok: false, canceled: true }.
  importJsonCanvas: () => ipcRenderer.invoke('canvas:importJsonCanvas'),
  // 4T-000056: Tag-System. Liefert Tag-Liste der Wurzel (sortiert nach
  // Haeufigkeit) und optional Datei-Liste fuer einen Filter-Tag.
  requestTags: (filePath, filterTag) =>
    ipcRenderer.invoke('tags:request', { filePath, filterTag: filterTag || null }),
  // 4T-000354 (Epic 3E-000065): Frontmatter-Abfrage (perspective-query). Seit
  // 4T-002510 samt den Werten der Filter im Dashboard-Anteil der Brücke, dazu
  // die beiden Kanäle des Dashboards.
  ...dashboardBruecke(ipcRenderer),
  // 4T-000935 (Befund B-08): Puffer-Overlay des Index — Melden, Zuruecknehmen
  // und seit 4T-002023 die Meldung an alle Fenster (eigenes Modul).
  ...bufferOverlayBridge(ipcRenderer),
  // 4T-002348 (Epic 3E-000184): Aufträge an das Fenster des ungespeicherten
  // Stands (reminders:edit, taskQuery:edit), Namen unverändert, im Modul der
  // Puffer-Schicht; daneben die Kanäle der Workflow-Ausführung.
  ...bufferEditBridge(ipcRenderer),
  ...workflowsBridge(ipcRenderer),
  // 4T-000504 (Epic 3E-000096): Rueckschreiben aus der Abfrage-Ansicht — zeilen-
  // genaue Ersetzung in einer nicht im Fenster geoeffneten Quelldatei
  // (Konflikt-Antwort { ok:false, reason } statt Blind-Schreiben).
  applyTaskLineEdit: (params) => ipcRenderer.invoke('task:applyLineEdit', params),
  // 4T-000413 (Epic 3E-000078): Daten-Snapshot fuer Skript-Bloecke — der
  // Renderer reicht ihn mit dem Run-Auftrag in die Sandbox (kein Live-Kanal).
  getPerspectiveScriptData: (filePath) =>
    ipcRenderer.invoke('perspectiveScript:data', { filePath }),
  // 4T-000453 (Epic 3E-000084): Graph-Daten (Knoten plus Link-Kanten) fuer die
  // Graphenansicht; filePath null = Bereichs-Graph des Fenster-Bereichs.
  getGraphEdges: (filePath) => ipcRenderer.invoke('graph:edges', { filePath: filePath || null }),
  // 4T-000619 (Epic 3E-000117): Kennzahlen des Fenster-Bereichs fuer die
  // Statistik-Seite (Index-Anteil plus ergaenzender Ordner-Scan).
  collectAreaStats: () => ipcRenderer.invoke('areaStats:collect'),
  // 4T-000615 (Epic 3E-000116): Bereichs-Suchlauf ueber alle Markdown-Dateien des
  // Fenster-Bereichs. `aktiv` traegt Pfad und Editor-Stand der offenen Datei;
  // ihre Treffer stehen als erste Gruppe, und der Platten-Stand derselben
  // Datei wird dafuer ausgespart.
  searchArea: (params) => ipcRenderer.invoke('areaSearch:run', params),
  releaseAreaSearch: () => ipcRenderer.invoke('areaSearch:release'),
  // 4T-001524 (Epic 3E-000169): Bereichsweites Ersetzen an den AUSGEWAEHLTEN
  // Fundstellen; params { muster, flags, ersetzung, regexModus, dateien:
  // [{pfad, offsets}] }, Antwort { geaendert, fehlgeschlagen, veraendert }.
  // 4T-001531 (Epic 3E-000175): Eine Tag-Umbenennung ergaenzt params.tag
  // { alt, neu } und je Datei frontmatter: [Index der YAML-Liste].
  replaceInArea: (params) => ipcRenderer.invoke('areaReplace:run', params),
  // 4T-001531 (Epic 3E-000175): Fundstellen einer Tag-Umbenennung ueber den
  // Fenster-Bereich; params { alt, neu, aktiv }, Antwort in der Form der
  // Trefferliste ({ treffer, gruppen, abgeschnitten, vorratModus, kinder }).
  scanTagRename: (params) => ipcRenderer.invoke('tagRename:scan', params),
  // 4T-000057: Autocomplete-Suggestions fuer Wiki-Link- und Tag-Trigger.
  autocompleteWikiTargets: (filePath) =>
    ipcRenderer.invoke('autocomplete:wikiTargets', { filePath }),
  // 4T-001748 (Epic 3E-000289): Bild-Namen des Suchraums fuer das Bild-Feld der
  // Canvas-Karte; Antwort in der Form der Wiki-Vorschlaege darueber.
  autocompleteImageTargets: (filePath) =>
    ipcRenderer.invoke('autocomplete:imageTargets', { filePath }),
  autocompleteAnchors: (filePath, basename, anchorType) =>
    ipcRenderer.invoke('autocomplete:anchors', { filePath, basename, anchorType }),
  autocompleteTags: (filePath) => ipcRenderer.invoke('autocomplete:tags', { filePath }),
  // 4T-001340 (Epic 3E-000238): die im Bereich vergebenen Werte einer Eigenschaft.
  propertiesUsedValues: (params) => ipcRenderer.invoke('properties:usedValues', params),
  onBacklinksInvalidated: (cb) =>
    ipcRenderer.on('backlinks:invalidated', (_e, payload) => cb(payload)),

  // Multi-Window
  // R4-03 (4T-000170): optionaler zweiter Parameter — Tab-Payload mit
  // content/dirty fuer den verlustfreien "In neues Fenster verschieben"-Pfad.
  openNewWindow: (initialTabs, initialTabPayload) =>
    ipcRenderer.invoke('window:openNew', initialTabs, initialTabPayload),
  // 4T-000319 (Epic 3E-000057): neue logische Applikation mit leerem Fenster.
  newApplication: () => ipcRenderer.invoke('app:newApplication'),
  // 4T-000322 (Epic 3E-000058): Bereich oeffnen (Ordner-Dialog bzw. direkter
  // Pfad) und Bereich schliessen (alle Fenster der Bereichs-App).
  openArea: () => ipcRenderer.invoke('area:open'),
  openAreaPath: (rootPath) => ipcRenderer.invoke('area:openPath', rootPath),
  // 4T-000632 (Epic 3E-000102): Demo-Area erstellen (Dialog-Weg) bzw. direkter
  // Pfad-Einstieg ohne Dialog (Tests; Muster openAreaPath).
  createDemoArea: () => ipcRenderer.invoke('demoArea:create'),
  createDemoAreaAt: (targetDir) => ipcRenderer.invoke('demoArea:createAt', targetDir),
  closeArea: () => ipcRenderer.invoke('area:close'),
  // 4T-001364 (Epic 3E-000171): Start-Seite des Bereichs; null entfernt sie.
  getAreaStartPage: () => ipcRenderer.invoke('area:getStartPage'),
  setAreaStartPage: (filePath) => ipcRenderer.invoke('area:setStartPage', filePath),
  // 4T-001452: Verknuepfungs-Link ueber die Bereichs-Grenze aufloesen.
  resolveAreaLink: (prefix, target) => ipcRenderer.invoke('areaLink:resolve', { prefix, target }),
  beurteileAreaLinks: (a) => ipcRenderer.invoke('areaLink:beurteile', a),
  getAreaLinkConfig: () => ipcRenderer.invoke('areaLink:getConfig'),
  setAreaLinkConfig: (l) => ipcRenderer.invoke('areaLink:setConfig', l),
  // 4T-001505 (Zug 3E-000277): Der Buecher-Anteil der Bruecke liegt in einem
  // eigenen Modul; die Begruendung des Schnitts steht dort. Seit 4T-001885
  // (Epic 3E-000189) traegt dasselbe Modul auch den Regal-Namensraum.
  ...buecherBruecke(ipcRenderer),
  // 4T-001598 (Epic 3E-000191): My Extended Memory — die von Hand gepflegte
  // Gefaess-Liste. getViewData liefert je Eintrag Art, Pfad, Name, Stand,
  // Erreichbarkeit und (ab 4T-001600) die Kennzahlen; addPath ist der
  // dialog-freie Einstieg neben addFromDialog (Muster shelves.openPath).
  // onChanged meldet jede Aenderung der Liste an alle Fenster.
  memory: {
    getViewData: () => ipcRenderer.invoke('memory:getViewData'),
    addFromDialog: () => ipcRenderer.invoke('memory:addFromDialog'),
    addPath: (dirPath) => ipcRenderer.invoke('memory:addPath', dirPath),
    addWorkspace: (id) => ipcRenderer.invoke('memory:addWorkspace', id),
    remove: (key) => ipcRenderer.invoke('memory:remove', key),
    // 4T-001600: Neu-Erhebung der Kennzahlen eines eingetragenen Gefaesses.
    refresh: (key) => ipcRenderer.invoke('memory:refresh', key),
    suggestions: () => ipcRenderer.invoke('memory:suggestions'),
    onChanged: (cb) => ipcRenderer.on('memory:changed', () => cb()),
  },
  // 4T-000327 (Epic 3E-000059): Verzeichnis-Listing fuer das Bereichs-Panel.
  areaListDir: (dirPath) => ipcRenderer.invoke('area:listDir', dirPath),
  // 4T-000328: neue Markdown-Datei im Bereichs-Ordner anlegen; Struktur-
  // Aenderungen im Bereich meldet der Main-Watcher debounced.
  areaCreateFile: (dirPath, name) => ipcRenderer.invoke('area:createFile', { dirPath, name }),
  // 4T-001349 (Epic 3E-000170): neuen Unterordner im Bereichs-Ordner anlegen.
  areaCreateFolder: (dirPath, name) => ipcRenderer.invoke('area:createFolder', { dirPath, name }),
  // 4T-001351 (Epic 3E-000170): Rueckfrage und Verschieben in den Papierkorb.
  // 4T-001800 (Epic 3E-000255): Der Pfad kommt als zweite, optionale Angabe
  // mit; der Haupt-Prozess prüft daran selbst, ob Änderungsbelege daneben
  // liegen, und ergänzt die Rückfrage entsprechend.
  areaConfirmTrashFile: (fileName, filePath) =>
    ipcRenderer.invoke('area:confirmTrashFile', fileName, filePath),
  areaTrashFile: (filePath) => ipcRenderer.invoke('area:trashFile', filePath),
  // 4T-001731 (Epic 3E-000306): Datei im Bereich kopieren (Name-1, dann die
  // naechste freie Nummer). Namensfindung und Grenze liegen im Hauptprozess.
  areaCopyFile: (filePath) => ipcRenderer.invoke('area:copyFile', filePath),
  onAreaChanged: (cb) => ipcRenderer.on('area:changed', () => cb()),
  reportPanes: (panes) => ipcRenderer.invoke('window:reportPanes', panes),
  // 4T-000368 (Epic 3E-000068): Unbenannt-Tabs mit Inhalt beim Schliessen als
  // Entwurf sichern (additiv im Main). Payload: [{ content, tabSettings, order }].
  saveDrafts: (drafts) => ipcRenderer.invoke('drafts:save', drafts),
  reportMenuState: (state) => ipcRenderer.invoke('window:reportMenuState', state),
  // 4T-000012: Tab in bestehendes Fenster verschieben/kopieren und Titel-Suffix
  notifyWindowMeta: (meta) => ipcRenderer.invoke('window:metaChanged', meta),
  listWindows: () => ipcRenderer.invoke('window:list'),
  appendTabToWindow: (targetWindowId, payload) =>
    ipcRenderer.invoke('tab:appendToWindow', { targetWindowId, payload }),
  // 4T-000537 (Epic 3E-000098): Arbeitsbereichs-Lebenszyklus — benannte logische
  // Applikationen mit Ablage im Store-Key 'workspaces'. onWorkspacesChanged
  // meldet jede Ablage-Aenderung an alle Fenster (UI-Nachzug in 4T-000538).
  workspacesList: () => ipcRenderer.invoke('workspace:list'),
  workspaceSaveAs: (params) => ipcRenderer.invoke('workspace:saveAs', params),
  workspaceCreate: (params) => ipcRenderer.invoke('workspace:create', params),
  workspaceOpen: (id) => ipcRenderer.invoke('workspace:open', id),
  workspaceClose: () => ipcRenderer.invoke('workspace:close'),
  workspaceRename: (params) => ipcRenderer.invoke('workspace:rename', params),
  workspaceSetColor: (params) => ipcRenderer.invoke('workspace:setColor', params),
  workspaceDelete: (id) => ipcRenderer.invoke('workspace:delete', id),
  // 4T-001753 (Epic 3E-000308): eine Bewegung um eine Position, { id, direction }.
  workspaceReorder: (params) => ipcRenderer.invoke('workspace:reorder', params),
  workspaceConfirmDelete: (name) => ipcRenderer.invoke('workspace:confirmDelete', name),
  onWorkspacesChanged: (cb) => ipcRenderer.on('workspaces:changed', () => cb()),

  // Events vom Main-Prozess
  // 4T-002891 (Epic 3E-000454): Die Meldung trägt optional einen Grund
  // ({ grund: 'anderesFenster' }), wenn in einem anderen Fenster gespeichert wurde.
  onFileChanged: (cb) => ipcRenderer.on('file:changed', (_e, p, info) => cb(p, info)),
  onFileRemoved: (cb) => ipcRenderer.on('file:removed', (_e, p) => cb(p)),
  // 4T-000331 (Epic 3E-000060): Main meldet eine defekte .mdd (Protokollierung
  // fuer das Dokument ausgesetzt); der Renderer zeigt den Statusbar-Hinweis.
  onMddDefect: (cb) => ipcRenderer.on('mdd:defect', (_e, info) => cb(info)),
  // 4T-000332 (Epic 3E-000060): Historisierungs-Schaltung — Statusbar-Zustand
  // (wirksame Einstellung, Herkunft, .mdd vorhanden) und Bereichs-Default
  // aus der Bereichsdatei Area_Settings.mdda.
  getHistoryState: (p, content) => ipcRenderer.invoke('history:getState', p, content),
  getHistoryAreaDefault: () => ipcRenderer.invoke('history:getAreaDefault'),
  setHistoryAreaDefault: (value) => ipcRenderer.invoke('history:setAreaDefault', value),
  // 4T-000333 (Epic 3E-000060): Historien-Ansicht — Revisionsliste und
  // rekonstruierte Staende.
  getHistoryList: (p) => ipcRenderer.invoke('history:list', p),
  getHistoryRevision: (p, seq) => ipcRenderer.invoke('history:getRevision', p, seq),
  // 4T-000358 (Epic 3E-000066): Dokument-Notiz lesen/schreiben (.mdd notes-Sektion);
  // onNoteChanged meldet den Broadcast nach dem Schreiben an alle Fenster.
  readNote: (p) => ipcRenderer.invoke('note:read', p),
  writeNote: (p, text) => ipcRenderer.invoke('note:write', p, text),
  onNoteChanged: (cb) => ipcRenderer.on('note:changed', (_e, payload) => cb(payload)),
  // 4T-000363 (Epic 3E-000067): Block-Metadaten pro Block-Anker (.mdd blockData-
  // Sektion). readBlockData liefert die Anker->{values,updated}-Map;
  // writeBlockData setzt die values eines Ankers (leeres Objekt entfernt den
  // Eintrag); renameBlockAnchor benennt einen Anker-Schluessel um (Umbenennen/
  // Zuordnen); onBlockDataChanged meldet den Broadcast nach dem Schreiben an
  // alle Fenster.
  readBlockData: (p) => ipcRenderer.invoke('blockData:read', p),
  writeBlockData: (p, anchorId, values) =>
    ipcRenderer.invoke('blockData:write', p, anchorId, values),
  renameBlockAnchor: (p, fromId, toId) => ipcRenderer.invoke('blockData:rename', p, fromId, toId),
  onBlockDataChanged: (cb) => ipcRenderer.on('blockData:changed', (_e, payload) => cb(payload)),
  onOpenExternal: (cb) => ipcRenderer.on('file:openExternal', (_e, files) => cb(files)),
  // 4T-000871 (Buch = Bereich): Main zieht eine in der falschen Applikation
  // geoeffnete Buch-Datei zurueck; der Reiter wandert in die Buch-Applikation.
  onCloseExternal: (cb) => ipcRenderer.on('file:closeExternal', (_e, files) => cb(files)),
  onThemeChanged: (cb) => ipcRenderer.on('theme:changed', (_e, theme) => cb(theme)),
  // 4T-000030: Theme-Pref-Aenderung wird von Main an alle Renderer gebrodcastet,
  // damit Statusbar-Icon und Tooltip auch in anderen Fenstern synchron ziehen.
  onThemePrefChanged: (cb) => ipcRenderer.on('theme:prefChanged', (_e, pref) => cb(pref)),
  // 4T-000465 (Epic 3E-000086): Farbschema-Zustand (Objekt { custom, activeLight,
  // activeDark }) wird von Main an alle Renderer gebrodcastet (Store-Key
  // colorSchemes), damit eigene Schemas sofort in allen Fenstern greifen.
  onColorSchemeChanged: (cb) => ipcRenderer.on('colorScheme:changed', (_e, s) => cb(s)),
  // 4T-002281 (Epic 3E-000348): eigene Folien-Themes aus der Einstellungs-Verteilung.
  onPresentationThemesChanged: (cb) =>
    ipcRenderer.on('presentationThemes:changed', (_e, s) => cb(s)),
  onInitialState: (cb) => ipcRenderer.once('window:initialState', (_e, payload) => cb(payload)),

  // Menue-Events vom Main an den Renderer
  onMenuNew: (cb) => ipcRenderer.on('menu:new', () => cb()),
  // 4T-000319 (Epic 3E-000057): Menue-Eintrag 'Datei -> Neue Applikation'.
  onMenuNewApplication: (cb) => ipcRenderer.on('menu:newApplication', () => cb()),
  // 4T-001738 (Epic 3E-000308): Menue-Eintrag 'Datei -> Neues Fenster'. Der Weg
  // laeuft ueber den Anzeige-Prozess und nicht direkt im Main, weil
  // window:openNew das Fenster des ABSENDERS braucht, um die Applikation zu
  // bestimmen (E5); der Renderer ruft danach openNewWindow ohne Panes.
  onMenuNewWindow: (cb) => ipcRenderer.on('menu:newWindow', () => cb()),
  // 4T-000322 (Epic 3E-000058): Menue-Eintraege 'Bereich oeffnen...'/'Bereich schliessen'.
  onMenuOpenArea: (cb) => ipcRenderer.on('menu:openArea', () => cb()),
  onMenuCloseArea: (cb) => ipcRenderer.on('menu:closeArea', () => cb()),
  // 4T-000632 (Epic 3E-000102): Menue-Eintrag 'Datei -> Demo-Area erstellen...'.
  onMenuCreateDemoArea: (cb) => ipcRenderer.on('menu:createDemoArea', () => cb()),
  // 4T-000887 (Befund L-04): Menue-Eintrag 'Datei -> Buch und Buecherregal ->
  // Kapitel-Datei verschieben...'. Anders als Oeffnen/Anlegen/Schliessen der
  // Buecher laeuft er ueber den Renderer, weil dort entschieden wird, welche
  // Datei gemeint ist (gerade gelesenes Kapitel der aktiven Spalte).
  onMenuMoveChapterFile: (cb) => ipcRenderer.on('menu:moveChapterFile', () => cb()),
  // 4T-000538 (Epic 3E-000098): Arbeitsbereichs-Aktionen des Datei-Menues
  // (Dialoge laufen im Renderer, das Schliessen geht zurueck an den Main).
  onMenuWorkspaceSaveAs: (cb) => ipcRenderer.on('menu:workspaceSaveAs', () => cb()),
  onMenuWorkspaceCreate: (cb) => ipcRenderer.on('menu:workspaceCreate', () => cb()),
  onMenuWorkspaceClose: (cb) => ipcRenderer.on('menu:workspaceClose', () => cb()),
  onMenuWorkspaceManage: (cb) => ipcRenderer.on('menu:workspaceManage', () => cb()),
  onMenuOpenFile: (cb) => ipcRenderer.on('menu:openFile', () => cb()),
  // 4T-000338 (Epic 3E-000061): 'Datei -> Neue Unterseite...' plus Anlage-IPC.
  onMenuNewSubpage: (cb) => ipcRenderer.on('menu:newSubpage', () => cb()),
  createSubpage: (basePath, segment) => ipcRenderer.invoke('subpage:create', { basePath, segment }),
  // 4T-000424 (Epic 3E-000080): Vorlagen-Quellen — Liste des aufgeloesten
  // Vorlagen-Ordners (Bereich vor global) und Vorlagen-Inhalt; die
  // Anwendungs-Kommandos (4T-000426) und Ordner-Regeln (4T-000427) bauen darauf.
  templatesList: () => ipcRenderer.invoke('templates:list'),
  templatesRead: (p, k) => ipcRenderer.invoke('templates:read', { relPath: p, sourceKey: k }),
  // 4T-000426 (Epic 3E-000080): Datei mit gefuelltem Vorlagen-Inhalt anlegen
  // plus Menue-Event 'Datei -> Neue Datei aus Vorlage...'.
  templatesCreateFile: (dirPath, name, content) =>
    ipcRenderer.invoke('templates:createFile', { dirPath, name, content }),
  onMenuNewFromTemplate: (cb) => ipcRenderer.on('menu:newFromTemplate', () => cb()),
  // 4T-000427 (Epic 3E-000080): Ordner-Regel fuer eine neu angelegte Datei.
  templatesRuleFor: (filePath) => ipcRenderer.invoke('templates:ruleFor', { filePath }),
  // 4T-000428 (Epic 3E-000080): Einstellungs-Bereich "Vorlagen" — Konfigurations-
  // Stand lesen, Bereichs-Sektion schreiben, Ordner-Auswahl-Dialog.
  templatesGetConfig: () => ipcRenderer.invoke('templates:getConfig'),
  templatesSetAreaConfig: (config) => ipcRenderer.invoke('templates:setAreaConfig', config),
  templatesChooseFolder: (purpose) => ipcRenderer.invoke('templates:chooseFolder', { purpose }),
  // 4T-000431 (Epic 3E-000081): Journal-Konfiguration des Bereichs (journals-
  // Sektion der Bereichsdatei) lesen/schreiben; onJournalsChanged meldet den
  // Broadcast nach dem Schreiben an alle Fenster (Payload { rootPath }).
  journalsGetConfig: () => ipcRenderer.invoke('journals:getConfig'),
  journalsSetAreaConfig: (config) => ipcRenderer.invoke('journals:setAreaConfig', config),
  onJournalsChanged: (cb) => ipcRenderer.on('journals:changed', (_e, payload) => cb(payload)),
  // 4T-000433 (Epic 3E-000081): Anlage-/Oeffnungs-Pfad der Journal-Eintraege
  // (Existenz-Check und Anlage mit Ordner-Kette) plus Menue-Events der
  // beiden Journal-Kommandos.
  journalsStatEntry: (relPath) => ipcRenderer.invoke('journals:statEntry', { relPath }),
  journalsCreateEntry: (relPath, content) =>
    ipcRenderer.invoke('journals:createEntry', { relPath, content }),
  // 4T-001406 (Epic 3E-000244): fehlende Journal-Eigenschaften ergaenzen.
  // 4T-002899: `ungespeichert` nennt die ungespeichert geänderten Reiter des
  // Fensters (absolute Pfade), hier und beim gesammelten Nachtragen.
  journalsErgaenzeProperties: (relPath, properties, ungespeichert) =>
    ipcRenderer.invoke('journals:ergaenzeProperties', { relPath, properties, ungespeichert }),
  // 4T-001407 (Epic 3E-000244): Massen-Nachpflege eines ganzen Journals.
  journalsScanEintraege: (ordner) => ipcRenderer.invoke('journals:scanEintraege', { ordner }),
  journalsErgaenzePropertiesBatch: (eintraege, ungespeichert) =>
    ipcRenderer.invoke('journals:ergaenzePropertiesBatch', { eintraege, ungespeichert }),
  journalsConfirmNachtragen: (opts) => ipcRenderer.invoke('journals:confirmNachtragen', opts),
  // 4T-002737 (Epic 3E-000396): Übertrag offener Aufgaben in den Eintrag der Ziel-Periode.
  journalsUebertrageAufgaben: (journalId, periodStartMs, ungespeichert) =>
    ipcRenderer.invoke('journals:uebertrageAufgaben', { journalId, periodStartMs, ungespeichert }),
  onMenuJournalToday: (cb) => ipcRenderer.on('menu:journalToday', () => cb()),
  onMenuJournalForDate: (cb) => ipcRenderer.on('menu:journalForDate', () => cb()),
  onMenuJournalCarryOver: (cb) => ipcRenderer.on('menu:journalCarryOver', () => cb()),
  // 4T-000434 (Epic 3E-000081): Existenz-Batch fuer die Kalender-Punkte.
  journalsEntriesExist: (relPaths) => ipcRenderer.invoke('journals:entriesExist', { relPaths }),
  // 4T-000543 (Epic 3E-000097): Kalender-System-Konfiguration des Bereichs
  // (calendarSystems-Sektion der Bereichsdatei) lesen/schreiben;
  // onCalendarChanged meldet den Broadcast nach dem Schreiben an alle
  // Fenster (Payload { rootPath }).
  calendarGetConfig: () => ipcRenderer.invoke('calendar:getConfig'),
  calendarSetAreaConfig: (config) => ipcRenderer.invoke('calendar:setAreaConfig', config),
  // 4T-000747: Schutz der abgeleiteten Zeitrechnungen (Bestätigung bzw. Sperre).
  calendarConfirmDependents: (names) => ipcRenderer.invoke('calendar:confirmDependents', names),
  calendarBlockedDelete: (names) => ipcRenderer.invoke('calendar:blockedDelete', names),
  // 4T-002003: Schutz gespeicherter Werte beim Nachtragen einer Epoche (Zählung, Rückfrage).
  calendarEpochScan: (auftrag) => ipcRenderer.invoke('calendarEpoch:scan', auftrag),
  calendarConfirmEpochGuard: (daten) => ipcRenderer.invoke('calendar:confirmEpochGuard', daten),
  onCalendarChanged: (cb) => ipcRenderer.on('calendar:changed', (_e, payload) => cb(payload)),
  // 4T-000446 (Epic 3E-000083): Profil-Konfiguration des Bereichs
  // (propertyProfiles-Sektion der Bereichsdatei) lesen/schreiben;
  // onProfilesChanged meldet den Broadcast nach dem Schreiben an alle
  // Fenster (Payload { rootPath }).
  profilesGetConfig: () => ipcRenderer.invoke('profiles:getConfig'),
  profilesSetAreaConfig: (config) => ipcRenderer.invoke('profiles:setAreaConfig', config),
  onProfilesChanged: (cb) => ipcRenderer.on('profiles:changed', (_e, payload) => cb(payload)),
  // 4T-000625 (Epic 3E-000119): Bereichs-Varianten der Sidebar
  // (sidebarLayouts-Sektion der Bereichsdatei) lesen/schreiben;
  // onSidebarVariantsChanged meldet den Broadcast nach dem Schreiben an
  // alle Fenster (Payload { rootPath }).
  sidebarVariantsGetConfig: () => ipcRenderer.invoke('sidebarVariants:getConfig'),
  // 4T-003268: `areaToken` ist die Marke des Bereichs aus getConfig; der
  // Hauptprozess schreibt nur, wenn das Fenster diesen Bereich noch zeigt.
  sidebarVariantsSetAreaConfig: (config, areaToken) =>
    ipcRenderer.invoke('sidebarVariants:setAreaConfig', config, areaToken),
  onSidebarVariantsChanged: (cb) =>
    ipcRenderer.on('sidebarVariants:changed', (_e, payload) => cb(payload)),
  // 4T-000611 (Epic 3E-000115): Bereichs-Lesezeichen (bookmarks-Sektion der
  // Bereichsdatei) lesen/schreiben; onBookmarksChanged meldet den Broadcast
  // nach dem Schreiben an alle Fenster (Payload { rootPath }).
  bookmarksGetConfig: () => ipcRenderer.invoke('bookmarks:getConfig'),
  bookmarksSetAreaConfig: (config) => ipcRenderer.invoke('bookmarks:setAreaConfig', config),
  onBookmarksChanged: (cb) => ipcRenderer.on('bookmarks:changed', (_e, payload) => cb(payload)),
  // 4T-000612 (Epic 3E-000115): Mehr-Fenster-Konsistenz der ALLGEMEINEN Lesezeichen.
  // Der globale Baum liegt im Store; ein Schreibvorgang in einem Fenster meldet
  // 'bookmarksTree:changed' (Payload = der neue Baum) an die uebrigen Fenster.
  onBookmarksTreeChanged: (cb) => ipcRenderer.on('bookmarksTree:changed', (_e, value) => cb(value)),
  // Eigenschafts-Profile (3E-000083: 4T-000447/4T-000450; 3E-000219: 4T-001156/4T-001158):
  // Definitions-Liste (assigned = Live-Frontmatter vor path = Disk-Fallback),
  // Profil-Liste, Ordner-Auswahl, Verweis-Ziele, Wertevorrat aus einer Abfrage.
  profilesResolve: (params) => ipcRenderer.invoke('profiles:resolve', params),
  profilesList: () => ipcRenderer.invoke('profiles:list'),
  profilesChooseFolder: () => ipcRenderer.invoke('profiles:chooseFolder'),
  profilesLinkTargets: (params) => ipcRenderer.invoke('profiles:linkTargets', params),
  profilesFieldValues: (params) => ipcRenderer.invoke('profiles:fieldValues', params),
  profilesLookup: (params) => ipcRenderer.invoke('profiles:lookup', params),
  // 4T-001758 (Epic 3E-000253): Der Datenbank-Anteil der Bruecke liegt in einem
  // eigenen Modul; die Begruendung des Schnitts steht dort.
  ...datenbankBruecke(ipcRenderer),
  // 4T-000339 (Epic 3E-000061): Datei umbenennen plus Nachzug-Broadcast an alle
  // Fenster (Tabs, Lesezeichen, Sitzungs-Pfade).
  onMenuRenameFile: (cb) => ipcRenderer.on('menu:renameFile', () => cb()),
  // 4T-000774 (Epic 3E-000128): Unterseite loesen — nutzt denselben Umbenennungs-
  // Pfad (renameFile) und braucht deshalb keinen eigenen Kanal zum Main.
  onMenuDetachSubpage: (cb) => ipcRenderer.on('menu:detachSubpage', () => cb()),
  onMenuRejoinParts: (cb) => ipcRenderer.on('menu:rejoinParts', () => cb()),
  // 4T-000345 (Epic 3E-000062): updateLinks steuert das automatische Link-Update
  // (Standard aktiv; false schaltet es ab, gesetzt vom Dialog aus 4T-000346).
  renameFile: (oldPath, newBasename, updateLinks) =>
    ipcRenderer.invoke('file:rename', { oldPath, newBasename, updateLinks }),
  onFileRenamed: (cb) => ipcRenderer.on('file:renamed', (_e, payload) => cb(payload)),
  // 4T-000345 (Epic 3E-000062): Vorschau-Trefferzahl (Dry-Run vor dem Umbenennen)
  // und Broadcast nach angewendetem Link-Update (Tabs nachziehen bzw. Buffer-Fix).
  renameLinkUpdatePreview: (oldPath, newBasename) =>
    ipcRenderer.invoke('rename:linkUpdatePreview', { oldPath, newBasename }),
  onLinkUpdateApplied: (cb) => ipcRenderer.on('linkUpdate:applied', (_e, payload) => cb(payload)),
  // 4T-000340 (Epic 3E-000061): Nachfahren-Liste fuer den Kaskaden-Hinweis.
  subpageDescendants: (p) => ipcRenderer.invoke('subpage:descendants', p),
  // 4T-001293 (Epic 3E-000224): Teile eines geteilten Dokuments wieder vereinen.
  rejoinParts: (p) => ipcRenderer.invoke('parts:rejoin', p),
  // 4T-000341 (Epic 3E-000061): 'Ansicht -> Unterseiten'.
  onMenuToggleSubpages: (cb) => ipcRenderer.on('menu:toggleSubpages', () => cb()),
  onMenuViewChange: (cb) => ipcRenderer.on('menu:viewChange', (_e, mode) => cb(mode)),
  // 4T-001654 (Epic 3E-000287): 'Ansicht -> Karte auf der Flaeche anlegen'.
  onMenuCanvasAddCard: (cb) => ipcRenderer.on('menu:canvasAddCard', () => cb()),
  // 4T-001849 (Epic 3E-000110): 'Ansicht -> Karte auf der Tafel anlegen'.
  onMenuKanbanAddCard: (cb) => ipcRenderer.on('menu:kanbanAddCard', () => cb()),
  // 4T-001906 (Epic 3E-000318): 'Ansicht -> Kanban-Tafel -> Karte archivieren'.
  onMenuKanbanArchiveCard: (cb) => ipcRenderer.on('menu:kanbanArchiveCard', () => cb()),
  // 4T-001955 (Epic 3E-000319): 'Ansicht -> Kanban-Tafel -> Einstellungen dieser Tafel…'.
  onMenuKanbanBoardSettings: (cb) => ipcRenderer.on('menu:kanbanBoardSettings', () => cb()),
  // 4T-001851 (Epic 3E-000110): 'Ansicht -> Spalte auf der Tafel anlegen'.
  onMenuKanbanAddColumn: (cb) => ipcRenderer.on('menu:kanbanAddColumn', () => cb()),
  // 4T-001852 (Epic 3E-000110): die beiden Wege zu einer Tafel im Untermenue
  // 'Ansicht -> Kanban-Tafel'.
  onMenuKanbanNewBoard: (cb) => ipcRenderer.on('menu:kanbanNewBoard', () => cb()),
  onMenuKanbanConvertToBoard: (cb) => ipcRenderer.on('menu:kanbanConvertToBoard', () => cb()),
  // 4T-001904 (Epic 3E-000318): die Häkchen der Anzeige-Schalter im selben
  // Untermenü (ein Kanal für alle, Nutzlast = Kommando) und die Meldung eines
  // umgeschalteten Werts an alle Fenster (Nutzlast = { schluessel, wert }).
  onMenuKanbanSchalter: (cb) => ipcRenderer.on('menu:kanbanSchalter', (_e, id) => cb(id)),
  onKanbanAnzeigeChanged: (cb) => ipcRenderer.on('kanbanAnzeige:changed', (_e, m) => cb(m)),
  // 4T-002162 (Epic 3E-000149): Vorfuehrung der Praesentation — der Eintrag
  // 'Ansicht -> Praesentation -> Vorfuehrung starten', das Vollbild des
  // eigenen Fensters (Antwort: Vollbild-Zustand VOR dem Aufruf) und die
  // Meldung, dass das Fenster das Vollbild verlassen hat, auch auf einem Weg
  // ausserhalb der Anwendung.
  onMenuPresentationStart: (cb) => ipcRenderer.on('menu:presentationStart', () => cb()),
  setWindowFullScreen: (an) => ipcRenderer.invoke('window:setFullScreen', !!an),
  onWindowLeftFullScreen: (cb) => ipcRenderer.on('window:leftFullScreen', () => cb()),
  // 4T-002278 (Epic 3E-000348): Vorführung im eigenen Fenster — der Eintrag
  // 'Ansicht -> Präsentation -> Vorführung im eigenen Fenster', das
  // Publikums-Fenster öffnen, schließen und mit der gezeichneten Folie
  // versorgen, dazu seine Eingaben und die Meldung seines Schließens
  // (Kanal-Vertrag in src/main/ipc/presentation-window.js).
  onMenuPresentationStartWindow: (cb) => ipcRenderer.on('menu:presentationStartWindow', () => cb()),
  onMenuPresentationStop: (cb) => ipcRenderer.on('menu:presentationStop', () => cb()),
  // 4T-002282 (Epic 3E-000348): Dialog «Gestaltung dieser Präsentation…» über das Menü.
  onMenuPresentationGestaltung: (cb) => ipcRenderer.on('menu:presentationGestaltung', () => cb()),
  openPresentationWindow: () => ipcRenderer.invoke('presentationWindow:open'),
  closePresentationWindow: () => ipcRenderer.invoke('presentationWindow:close'),
  sendPresentationSlide: (folie) => ipcRenderer.invoke('presentationWindow:slide', folie),
  onPresentationWindowInput: (cb) =>
    ipcRenderer.on('presentationWindow:input', (_e, eingabe) => cb(eingabe)),
  onPresentationWindowClosed: (cb) => ipcRenderer.on('presentationWindow:closed', () => cb()),
  // 4T-002279 (Epic 3E-000348): 'Ansicht -> Präsentation -> Referenten-Ansicht';
  // sie nutzt die Wege der Vorführung im eigenen Fenster darüber.
  onMenuPresentationPresenter: (cb) => ipcRenderer.on('menu:presentationPresenter', () => cb()),
  // 4T-002280 (Epic 3E-000348): 'Ansicht -> Präsentation -> Folien-Übersicht'.
  onMenuPresentationOverview: (cb) => ipcRenderer.on('menu:presentationOverview', () => cb()),
  // 4T-002163 (Epic 3E-000149): 'Ansicht -> Praesentation -> Neue Praesentation'
  // und die beiden Ausgaben des Foliensatzes im Untermenue 'Exportieren'.
  onMenuPresentationNew: (cb) => ipcRenderer.on('menu:presentationNew', () => cb()),
  onMenuPresentationExportPdf: (cb) => ipcRenderer.on('menu:presentationExportPdf', () => cb()),
  onMenuPresentationExportHtml: (cb) => ipcRenderer.on('menu:presentationExportHtml', () => cb()),
  // 4T-002294: 'Exportieren -> Foliensatz als PowerPoint exportieren'.
  onMenuPresentationExportPptx: (cb) => ipcRenderer.on('menu:presentationExportPptx', () => cb()),
  // 4T-002295: 'Exportieren -> Foliensatz als Bilder exportieren'.
  onMenuPresentationExportImages: (cb) =>
    ipcRenderer.on('menu:presentationExportImages', () => cb()),
  // 4T-001701 (Epic 3E-000288): 'Ansicht -> Form auf der Flaeche anlegen'.
  onMenuCanvasAddShape: (cb) => ipcRenderer.on('menu:canvasAddShape', () => cb()),
  // 4T-001702 (Epic 3E-000288): 'Ansicht -> Gruppe auf der Flaeche anlegen'.
  onMenuCanvasAddGroup: (cb) => ipcRenderer.on('menu:canvasAddGroup', () => cb()),
  // 4T-001747 (Epic 3E-000289): 'Ansicht -> Verweis-Karte auf der Flaeche anlegen'.
  onMenuCanvasAddLinkCard: (cb) => ipcRenderer.on('menu:canvasAddLinkCard', () => cb()),
  // 4T-001748 (Epic 3E-000289): 'Ansicht -> Bild-Karte auf der Flaeche anlegen'.
  onMenuCanvasAddImageCard: (cb) => ipcRenderer.on('menu:canvasAddImageCard', () => cb()),
  // 4T-001770 (Epic 3E-000290): 'Ansicht -> Verbindung auf der Flaeche anlegen'.
  onMenuCanvasAddConnection: (cb) => ipcRenderer.on('menu:canvasAddConnection', () => cb()),
  // 4T-001701: die vier Stapel-Befehle ueber EINEN Kanal mit dem Befehl als
  // Nutzlast (Muster menu:viewChange). Vier Kanaele fuer vier Namen derselben
  // Handlung waeren vier Stellen, an denen dieselbe Kette reisst.
  onMenuCanvasStack: (cb) => ipcRenderer.on('menu:canvasStack', (_e, befehl) => cb(befehl)),
  onMenuToggleLineNumbers: (cb) => ipcRenderer.on('menu:toggleLineNumbers', () => cb()),
  onMenuToggleWordWrap: (cb) => ipcRenderer.on('menu:toggleWordWrap', () => cb()),
  onMenuSave: (cb) => ipcRenderer.on('menu:save', () => cb()),
  onMenuSaveAs: (cb) => ipcRenderer.on('menu:saveAs', () => cb()),
  // 4T-000041: Menu-Event 'Datei -> Exportieren -> Portables Markdown...'
  onMenuExportPortable: (cb) => ipcRenderer.on('menu:exportPortable', () => cb()),
  // 4T-001805 (Epic 3E-000292): Menu-Event
  // 'Datei -> Exportieren -> Canvas-Flaeche als JSON Canvas...'
  onMenuExportJsonCanvas: (cb) => ipcRenderer.on('menu:exportJsonCanvas', () => cb()),
  // 4T-001806 (Epic 3E-000292): Menu-Event
  // 'Datei -> Importieren -> JSON-Canvas-Datei...'
  onMenuImportJsonCanvas: (cb) => ipcRenderer.on('menu:importJsonCanvas', () => cb()),
  // 4T-000303 (Epic 3E-000054): Menu-Event 'Datei -> Als PDF exportieren...'
  onMenuExportPdf: (cb) => ipcRenderer.on('menu:exportPdf', () => cb()),
  // 4T-002167 (Epic 3E-000347): Menu-Event 'Datei -> Exportieren -> Als HTML exportieren...'
  onMenuExportHtml: (cb) => ipcRenderer.on('menu:exportHtml', () => cb()),
  // 4T-001587 (Epic 3E-000160): Menu-Event 'Datei -> Einstellungen -> Exportieren...'
  onMenuExportSetup: (cb) => ipcRenderer.on('menu:exportSetup', () => cb()),
  // 4T-001588 (Epic 3E-000160): Menu-Event 'Datei -> Einstellungen -> Importieren...'
  onMenuImportSetup: (cb) => ipcRenderer.on('menu:importSetup', () => cb()),
  // 4T-001592 (Epic 3E-000129): Menu-Event 'Datei -> Sprach-Vorlage...'
  onMenuExportLocaleTemplate: (cb) => ipcRenderer.on('menu:exportLocaleTemplate', () => cb()),
  // 4T-001593 (Epic 3E-000129): Menu-Event 'Datei -> Eigene Sprache einspielen...'
  onMenuImportLocale: (cb) => ipcRenderer.on('menu:importLocale', () => cb()),
  // 4T-001594 (Epic 3E-000129): Menu-Event 'Datei -> Eigene Sprache -> Entfernen...'
  onMenuRemoveLocale: (cb) => ipcRenderer.on('menu:removeLocale', () => cb()),
  // 4T-001596 (Epic 3E-000129): Menu-Event 'Datei -> Eigene Sprache -> Aktualisieren...'
  onMenuUpdateLocale: (cb) => ipcRenderer.on('menu:updateLocale', () => cb()),
  // 4T-001479 (Epic 3E-000177): Menu-Event 'Datei -> Drucken...'
  onMenuPrint: (cb) => ipcRenderer.on('menu:print', () => cb()),
  onMenuToggleAutoSave: (cb) => ipcRenderer.on('menu:toggleAutoSave', () => cb()),
  // 4T-000013: Menue-Eintrag "Ansicht -> Gliederung" sendet diesen Event;
  // Renderer toggelt die Sichtbarkeit der Folding-Spuren im aktiven Tab.
  onMenuToggleFoldGutter: (cb) => ipcRenderer.on('menu:toggleFoldGutter', () => cb()),
  // 4T-000014: Menue-Eintrag "Ansicht -> Inhaltsverzeichnis" sendet diesen
  // Event; Renderer toggelt die Outline-Sichtbarkeit der aktiven Spalte.
  onMenuToggleOutline: (cb) => ipcRenderer.on('menu:toggleOutline', () => cb()),
  // 4T-000015: Menue-Eintrag "Ansicht -> Backlinks" toggelt die Backlinks-
  // Sichtbarkeit der aktiven Spalte.
  onMenuToggleBacklinks: (cb) => ipcRenderer.on('menu:toggleBacklinks', () => cb()),
  // 4T-000073 (Epic 3E-000013): Menue-Eintrag "Ansicht -> Outgoing-Links" toggelt
  // die Outgoing-Links-Sektion der aktiven Spalte.
  onMenuToggleOutgoingLinks: (cb) => ipcRenderer.on('menu:toggleOutgoingLinks', () => cb()),
  // 4T-000075 (Epic 3E-000013): "Datei -> Lesezeichen -> Aktive Datei merken"
  // sowie der Ansichts-Menue-Toggle fuer die Lesezeichen-Sektion.
  onMenuBookmarkAdd: (cb) => ipcRenderer.on('menu:bookmarkAdd', () => cb()),
  onMenuToggleBookmarks: (cb) => ipcRenderer.on('menu:toggleBookmarks', () => cb()),
  // 4T-000019: Menue-Eintraege "Ansicht -> Fokus-Modus" und "-> Typewriter-Scroll".
  onMenuToggleFocusMode: (cb) => ipcRenderer.on('menu:toggleFocusMode', () => cb()),
  onMenuToggleTypewriterScroll: (cb) => ipcRenderer.on('menu:toggleTypewriterScroll', () => cb()),
  // 4T-000697 (Epic 3E-000141): Menue-Eintraege "Ansicht -> Linke/Rechte Sidebar
  // einklappen" — toggeln die jeweilige Sidebar-Spalte der aktiven Pane-Group.
  onMenuToggleSidebarLeft: (cb) => ipcRenderer.on('menu:toggleSidebarLeft', () => cb()),
  onMenuToggleSidebarRight: (cb) => ipcRenderer.on('menu:toggleSidebarRight', () => cb()),
  // 4T-000019: Menue-Eintrag "Ansicht -> Bearbeiten" (Strg+E). Ersetzt den
  // bisherigen Renderer-only-Tastenkuerzel.
  onMenuToggleEdit: (cb) => ipcRenderer.on('menu:toggleEdit', () => cb()),
  // 4T-000070: Scroll-Synchronisation toggeln (Menue-Klick).
  onMenuToggleScrollSync: (cb) => ipcRenderer.on('menu:toggleScrollSync', () => cb()),
  onMenuOpenHelp: (cb) => ipcRenderer.on('menu:openHelp', () => cb()),
  onMenuOpenAbout: (cb) => ipcRenderer.on('menu:openAbout', () => cb()),
  // 4T-000644 (Epic 3E-000127): Menü-Eintrag „Hilfe -> Produkt-Tour" startet die
  // geführte Tour im Renderer (manueller Start, ohne Nutzlast).
  onMenuStartTour: (cb) => ipcRenderer.on('menu:startTour', () => cb()),
  // 4T-000018: Settings-Dialog ueber Menue-Eintrag Datei -> Einstellungen.
  onMenuOpenSettings: (cb) => ipcRenderer.on('menu:openSettings', () => cb()),
  // 4T-000333 (Epic 3E-000060): Historien-Ansicht des aktiven Dokuments.
  onMenuOpenHistory: (cb) => ipcRenderer.on('menu:openHistory', () => cb()),
  // 4T-000455 (Epic 3E-000084): Bereichs-Graph als read-only Tab.
  onMenuOpenAreaGraph: (cb) => ipcRenderer.on('menu:openAreaGraph', () => cb()),
  // 4T-000620 (Epic 3E-000117): Bereichs-Statistik als read-only Tab.
  onMenuOpenAreaStats: (cb) => ipcRenderer.on('menu:openAreaStats', () => cb()),
  // 4T-001599 (Epic 3E-000191): My Extended Memory als System-Seite.
  onMenuOpenMemoryPage: (cb) => ipcRenderer.on('menu:openMemoryPage', () => cb()),
  // 4T-000480 (Epic 3E-000089): Kommando-Palette ueber Menue-Eintrag Ansicht.
  onMenuOpenCommandPalette: (cb) => ipcRenderer.on('menu:openCommandPalette', () => cb()),
  // 4T-002642 (Epic 3E-000397): Ansicht -> Zurück / Vor.
  onMenuNavBack: (cb) => ipcRenderer.on('menu:navBack', () => cb()),
  onMenuNavForward: (cb) => ipcRenderer.on('menu:navForward', () => cb()),
  // 4T-001501 (Epic 3E-000174): Menue-Weg des schnellen Datei-Oeffnens.
  onMenuQuickOpen: (cb) => ipcRenderer.on('menu:quickOpen', () => cb()),
  // 4T-000456 (Epic 3E-000084): Datei-Graph-Sidebar-Sektion toggeln.
  onMenuToggleFileGraph: (cb) => ipcRenderer.on('menu:toggleFileGraph', () => cb()),
  // 4T-000568 (Epic 3E-000104): zentraler Toggle-Kanal des Panel-Untermenues
  // (Payload = Panel-ID aus dem shared Modell); die Einzel-Kanaele oben
  // bleiben fuer Alt-Sender bestehen.
  onMenuTogglePanel: (cb) => ipcRenderer.on('menu:togglePanel', (_e, id) => cb(id)),
  // 4T-000626 (Epic 3E-000119): Untermenue „Sidebar-Anordnungen" — Standard-
  // Anordnung wiederherstellen, Variante anwenden (Payload
  // { scope: 'global'|'area', id }), aktuelle Anordnung speichern.
  onMenuResetSidebarLayout: (cb) => ipcRenderer.on('menu:resetSidebarLayout', () => cb()),
  onMenuApplySidebarVariant: (cb) =>
    ipcRenderer.on('menu:applySidebarVariant', (_e, payload) => cb(payload)),
  onMenuSaveSidebarVariant: (cb) => ipcRenderer.on('menu:saveSidebarVariant', () => cb()),
  // 4T-000569 (Epic 3E-000104): Fenster-Broadcast der Panel-Toggle-Reihenfolge
  // (Muster onSidebarLayoutChanged).
  onPanelToggleOrderChanged: (cb) =>
    ipcRenderer.on('panelToggleOrder:changed', (_e, order) => cb(order)),
  // 4T-000520 (Epic 3E-000094): Fenster-Broadcast der Kommando-Platzierung
  // (Muster onPanelToggleOrderChanged).
  onCommandPlacementChanged: (cb) =>
    ipcRenderer.on('commandPlacement:changed', (_e, value) => cb(value)),
  // 4T-000607 (Epic 3E-000114): Fenster-Broadcast der Format-Toolbar-Belegung
  // (Muster onCommandPlacementChanged).
  onFormatToolbarChanged: (cb) => ipcRenderer.on('formatToolbar:changed', (_e, value) => cb(value)),
  // 4T-000372 (Epic 3E-000069): Fenster-Broadcast der Uhr-Anzeige-Optionen.
  onClockOptionsChanged: (cb) => ipcRenderer.on('clock:changed', (_e, value) => cb(value)),
  // 4T-000527 (Epic 3E-000095): Erinnerungs-Sidebar-Sektion toggeln.
  onMenuToggleReminders: (cb) => ipcRenderer.on('menu:toggleReminders', () => cb()),
  // 4T-000051: Properties-Sidebar-Sektion ueber Menue-Eintrag Ansicht -> Properties.
  onMenuToggleProperties: (cb) => ipcRenderer.on('menu:toggleProperties', () => cb()),
  // 4T-000359 (Epic 3E-000066): Notizen-Sidebar-Sektion ueber Menue-Eintrag Ansicht -> Notizen.
  onMenuToggleNotes: (cb) => ipcRenderer.on('menu:toggleNotes', () => cb()),
  // 4T-000364 (Epic 3E-000067): Block-Eigenschaften-Sidebar-Sektion ueber Menue.
  onMenuToggleBlockProps: (cb) => ipcRenderer.on('menu:toggleBlockProps', () => cb()),
  // 4T-000056: Tag-Sidebar-Sektion ueber Menue-Eintrag Ansicht -> Tags.
  onMenuToggleTags: (cb) => ipcRenderer.on('menu:toggleTags', () => cb()),
  // 4T-000018: Multi-Window-Broadcast bei appearance.*-Aenderung.
  onAppearanceChanged: (cb) => ipcRenderer.on('appearance:changed', (_e, payload) => cb(payload)),
  // M-08 (4T-000185): Multi-Window-Broadcast bei Sprachwechsel.
  onLanguageChanged: (cb) => ipcRenderer.on('language:changed', (_e, lang) => cb(lang)),
  onMenuToggleRestoreSession: (cb) => ipcRenderer.on('menu:toggleRestoreSession', () => cb()),
  // 4T-000030: Menue-Eintrag 'Ansicht -> Theme -> Hell/Dunkel/System' sendet den
  // gewaehlten Wert; der Renderer ruft daraufhin setThemePref.
  onMenuSetTheme: (cb) => ipcRenderer.on('menu:setTheme', (_e, value) => cb(value)),

  // Window-Close-Anfrage: Main fragt nach Bestaetigung; Renderer prueft
  // Dirty-Tabs und ruft confirmClose() zurueck.
  onWindowRequestClose: (cb) => ipcRenderer.on('window:requestClose', () => cb()),
  // M-01 (4T-000173): Nutzer hat Schliessen/Beenden abgebrochen — Main setzt
  // isQuitting zurueck, damit die Session-Persistenz wieder greift.
  cancelWindowClose: () => ipcRenderer.invoke('window:cancelClose'),

  // 4T-000012: Display-Nummer und Gesamtzahl der Fenster — wird bei jedem
  // Open/Close vom Main gepusht, bestimmt den `(Fenster N)`-Suffix im Titel.
  onWindowDisplayInfo: (cb) => ipcRenderer.on('window:displayInfo', (_e, info) => cb(info)),
  // 4T-000012: Tab-Append-Event vom Main, ausgeloest durch Verschieben/Kopieren
  // aus einem anderen Fenster. Payload = { path, content, dirty, settings,
  // untitledIndex }.
  onAppendTabFromOtherWindow: (cb) =>
    ipcRenderer.on('tab:appendFromOtherWindow', (_e, payload) => cb(payload)),
});
