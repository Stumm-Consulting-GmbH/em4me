// 4T-000207 (Epic 3E-000015): Zentrale Kommando-Registry.
//
// Single Source of Truth fuer alle konfigurierbaren Tastenkuerzel der App.
// Reine Daten plus reine Funktionen (CJS, ohne DOM- und ohne Electron-
// Abhaengigkeit), damit Main (Menue-Accelerators) und Renderer (Tastatur-
// Dispatcher, Hilfe-Tabelle, Settings-UI) dieselbe Quelle lesen. Muster
// analog src/shared/callouts.js und src/shared/markdown/**.
//
// Speicher-Format der Bindings: key-basierte Electron-Accelerator-Strings
// (z.B. 'CmdOrCtrl+Shift+I', 'F3', 'CmdOrCtrl+Plus'). Bewusst NICHT der
// physische `code` (Epic-Vorueberlegung verworfen): Electron-Menue-
// Accelerators sind key-basiert, und der bisherige Renderer-Vergleich
// matcht ebenfalls `e.key` (deckt z.B. '+' auf deutscher Tastatur,
// englischer Tastatur und Numpad gleichermassen ab, Kommentar 4T-000017).
//
// User-Overrides liegen in electron-store unter dem EINEN Key 'hotkeys'
// als flaches Objekt { [commandId]: acceleratorString }. Leerer String =
// bewusst entbunden. Hinweis: pro-Kommando-Keys wie 'hotkeys.file.save'
// scheiden aus, weil electron-store Punkt-Pfade verschachtelt und die
// Kommando-IDs selbst Punkte tragen.
//
// 4T-000993 (Epic 3E-000196): Die registry-freie Binding-Schicht liegt in
// src/shared/commands/command-bindings.js (Normalisierung, Ereignis-Abbildung,
// Anzeige- und CodeMirror-Konvertierung, fixe Bindings samt Capture-Regel,
// Zeitstempel-Format). Hier bleiben die deklarativen Registry-Daten und die
// Funktionen, die über die live mutierte COMMANDS-Liste laufen; die Datei ist
// als deklarative Registry eine begründete Ausnahme des Datei-Größen-Budgets
// (Entscheidung E2 der Bestandsaufnahme 4T-000964). Die Import-Richtung ist
// einseitig: commands.js liest command-bindings.js, nie umgekehrt. Die dort
// liegenden Namen werden hier bewusst NICHT erneut exportiert (Entscheidung
// E3: Fassaden nur als bewusste Subsystem-APIs) — Verbraucher importieren sie
// direkt aus command-bindings.js.
'use strict';

// Nur die zwei Namen, die die Registry-Funktionen selbst brauchen:
// normalizeBinding (Validierung dynamischer Kommandos, Konflikt-Vergleich)
// und FIXED_BINDINGS (Konflikt-Erkennung gegen die Nicht-Registry-Bindings).
const { normalizeBinding, FIXED_BINDINGS } = require('./command-bindings.js');

// Die fuenf Kategorie-Keys entsprechen den Hilfe-Dialog-Gruppen.
const COMMAND_CATEGORIES = [
  'help.group.file',
  'help.group.editing',
  'help.group.view',
  'help.group.navigation',
  'help.group.general',
];

// Registry aller Kommandos. Felder pro Eintrag:
//   id              Namespace.kommandoName, stabil (Persistenz-Schluessel).
//   defaultBindings Array (Laenge 0 oder 1) von Accelerator-Strings.
//                   Array-Form bereitet spaetere Mehrfach-Bindings vor.
//   labelKey        Anzeigename fuer die Settings-Tabelle (Bestands-Key
//                   aus menu.* wo vorhanden, sonst command.*).
//   descKey         Beschreibung fuer die Hilfe-Tabelle (help.shortcut.*);
//                   null = Kommando erscheint nicht in der Hilfe.
//   categoryKey     eine der fuenf Hilfe-Gruppen (Settings-Gruppierung).
//   menu            true = hat einen Menue-Eintrag (Accelerator-Anzeige).
//   editorScoped    true = wirkt als CodeMirror-Keymap im Editor (Fold-
//                   Kommandos), nicht ueber den globalen Dispatcher.
//   availability    PFLICHTFELD (4T-001635, Epic 3E-000295): Name einer
//                   Bedingung aus dem Katalog in command-availability.js,
//                   'immer' wenn keine gilt. Menue und Palette leiten daraus
//                   ihre Freigabe ab, statt sie je eigen zu entscheiden.
//                   'immer' steht ausdruecklich da: Ein neues Kommando ohne
//                   Bedingung ist kein unauffaelliges «immer verfuegbar»
//                   mehr, sondern ein roter Lauf am Waechter
//                   (test/unit/command-availability.test.js).
//
// Die Array-Reihenfolge bestimmt die Zeilen-Reihenfolge der generierten
// Hilfe-Tabelle (Eintraege mit gleichem descKey buendeln in eine Zeile)
// und die Reihenfolge innerhalb der Settings-Gruppen (4T-000208).
const COMMANDS = [
  {
    id: 'file.newTab',
    defaultBindings: ['CmdOrCtrl+N'],
    labelKey: 'menu.file.new',
    descKey: 'help.shortcut.newTab',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-001738 (Epic 3E-000308, E4 bis E6): "Neues Fenster" — ein weiteres
  // Fenster DERSELBEN Applikation, ueber den bestehenden Kanal window:openNew.
  // Es steht VOR dem Eintrag der neuen Applikation, weil das kleinere Werkzeug
  // zuerst kommt (E4). Bewusst ohne Default-Binding (E6), wie sein Nachbar.
  // Die Bedingung ist 'immer', und das ist keine Nachlaessigkeit: Ein Menue
  // existiert nur in einem Fenster, und jedes Fenster gehoert einer
  // Applikation (window-manager.js weist beim Erzeugen eine zu). Die
  // Voraussetzung "eine Applikation, die ein Fenster aufnehmen kann" ist damit
  // Bauart und kein Zustand, den eine eigene Bedingung messen koennte.
  {
    id: 'window.newWindow',
    defaultBindings: [],
    labelKey: 'menu.file.newWindow',
    descKey: 'help.shortcut.newWindow',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000319 (Epic 3E-000057): neue logische Applikation. Bewusst ohne
  // Default-Binding — der Menue-Weg genuegt, ein Kuerzel ist ueber die
  // Einstellungen belegbar.
  {
    id: 'app.newApplication',
    defaultBindings: [],
    labelKey: 'menu.file.newApp',
    descKey: 'help.shortcut.newApp',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'file.open',
    defaultBindings: ['CmdOrCtrl+O'],
    labelKey: 'menu.file.open',
    descKey: 'help.shortcut.openFile',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    // 4T-001501 (Epic 3E-000174): Datei ueber ihren Namen oeffnen.
    // CmdOrCtrl+T (PO-Entscheidung 2026-09-06): am Bestand frei, und
    // 'Ctrl-t' des emacsStyleKeymap greift nur auf macOS (siehe unten).
    id: 'file.quickOpen',
    defaultBindings: ['CmdOrCtrl+T'],
    labelKey: 'menu.file.quickOpen',
    descKey: 'help.shortcut.quickOpen',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'areaOrTab',
  },
  // 4T-000338 (Epic 3E-000061): Unterseite zur aktiven Datei anlegen. Ohne
  // Default-Binding (Menue-Weg; Kuerzel ueber die Einstellungen belegbar).
  {
    id: 'file.newSubpage',
    defaultBindings: [],
    labelKey: 'menu.file.newSubpage',
    descKey: 'help.shortcut.newSubpage',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'fileTab',
  },
  // 4T-000426 (Epic 3E-000080): neue Datei aus Vorlage (Auswahl-Popup, Platz-
  // halter-Dialoge). Ohne Default-Binding (Menue-Weg; Kuerzel belegbar).
  {
    id: 'file.newFromTemplate',
    defaultBindings: [],
    labelKey: 'menu.file.newFromTemplate',
    descKey: 'help.shortcut.newFromTemplate',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000426 (Epic 3E-000080): Vorlage an der Cursor-Position einfuegen. Kein
  // Menueleisten-Eintrag (Zugang: Editor-Kontextmenue, Kuerzel belegbar);
  // Guards wie edit.insertTimestamp (nur editierbare Ansichten).
  {
    id: 'edit.insertTemplate',
    defaultBindings: [],
    labelKey: 'command.edit.insertTemplate',
    descKey: 'help.shortcut.insertTemplate',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'editor',
  },
  // 4T-000512 (Epic 3E-000092): leeren Ereignis-Block an der Cursor-Position
  // einfuegen. Kein Menueleisten-Eintrag (Zugang: Kommando-Palette, Kuerzel
  // belegbar); Guards wie edit.insertTemplate (nur editierbare Ansichten).
  // Bei deaktivierter Erweiterung "Ereignisse" gefiltert (Manifest).
  // 4T-000546 (Epic 3E-000097): Kalender-Datum einfügen — öffnet den Picker
  // für benutzerdefinierte Kalender und fügt den kanonischen Wert
  // @{Kalendername: Wert} am Cursor ein. Ohne Default-Kürzel (Palette;
  // Kürzel per Einstellungen belegbar); aktiv nur bei Bereich mit
  // mindestens einem Kalender (Verfügbarkeits-Regel der Palette).
  {
    id: 'calendar.insertValue',
    defaultBindings: [],
    labelKey: 'command.calendar.insertValue',
    descKey: 'help.shortcut.insertCalendarValue',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'editorUndKalender',
  },
  // 4T-001874 (Epic 3E-000323): Datum umrechnen — öffnet den Dialog, der einen
  // Zeitpunkt in den übrigen Zeitrechnungen desselben Blocks zeigt. Er schreibt
  // nichts und braucht deshalb keinen Editor: verfügbar bei Bereich mit
  // mindestens einer Zeitrechnung, auch in der Lese-Ansicht und ohne
  // geöffnetes Dokument. Ohne Default-Kürzel (Palette und Kontextmenü des
  // Editors; Kürzel per Einstellungen belegbar).
  {
    id: 'calendar.convert',
    defaultBindings: [],
    labelKey: 'command.calendar.convert',
    descKey: 'help.shortcut.convertCalendarValue',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'bereichUndKalender',
  },
  {
    id: 'edit.insertEvents',
    defaultBindings: [],
    labelKey: 'command.edit.insertEvents',
    descKey: 'help.shortcut.insertEvents',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-001176 (Epic 3E-000220, E7): Abfrage zu einem Profil einfuegen. Ohne
  // Default-Binding und ohne Menue-Eintrag (Weg ist die Palette;
  // Struktur-Pruefschritt vom 2026-08-21: kein neuer Menue-Block), am Gate der
  // Erweiterung `property-profiles`.
  {
    id: 'edit.insertProfileQuery',
    defaultBindings: [],
    labelKey: 'command.edit.insertProfileQuery',
    descKey: 'help.shortcut.insertProfileQuery',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000433 (Epic 3E-000081): heutigen Journal-Eintrag oeffnen bzw. anlegen
  // (bei mehreren Tages-Journalen Auswahl-Popup). Ohne Default-Binding
  // (Menue-Weg; Kuerzel per Einstellungen belegbar).
  {
    id: 'journal.openToday',
    defaultBindings: [],
    labelKey: 'menu.file.journalToday',
    descKey: 'help.shortcut.journalToday',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'area',
  },
  // 4T-000433 (Epic 3E-000081): Journal-Eintrag fuer ein gewaehltes Datum
  // (Datums-Dialog, dann Journal-Auswahl).
  {
    id: 'journal.openForDate',
    defaultBindings: [],
    labelKey: 'menu.file.journalForDate',
    descKey: 'help.shortcut.journalForDate',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'area',
  },
  // 4T-002738 (Epic 3E-000396): offene Aufgaben des letzten Eintrags in den
  // Eintrag der laufenden Periode uebertragen (Journal-Auswahl, ohne Kuerzel).
  {
    id: 'journal.carryOver',
    defaultBindings: [],
    labelKey: 'menu.file.journalCarryOver',
    descKey: 'help.shortcut.journalCarryOver',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'area',
  },
  // 4T-001407 (Epic 3E-000244): Eigenschaften eines ganzen Journals nachtragen.
  // menu: false, weil die Menue-Einordnung im Struktur-Pruefschritt (4T-001408)
  // beim Product Owner liegt; bis dahin ueber die Kommando-Verwaltung.
  {
    id: 'journal.nachtragen',
    defaultBindings: [],
    labelKey: 'menu.file.journalNachtragen',
    descKey: 'help.shortcut.journalNachtragen',
    categoryKey: 'help.group.file',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  // 4T-000322 (Epic 3E-000058): Bereich oeffnen/schliessen. Ohne Default-
  // Bindings (Menue-Weg; Kuerzel per Einstellungen belegbar).
  {
    id: 'area.open',
    defaultBindings: [],
    labelKey: 'menu.file.openArea',
    descKey: 'help.shortcut.openArea',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'area.close',
    defaultBindings: [],
    labelKey: 'menu.file.closeArea',
    descKey: 'help.shortcut.closeArea',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'areaOhneBuchUndRegal',
  },
  // 4T-000632 (Epic 3E-000102): mitgelieferte Demo-Area in einen leeren Ordner
  // kopieren und als Bereich oeffnen. Ohne Default-Binding (Menue-Weg;
  // Kuerzel per Einstellungen belegbar); Teil der Erweiterung demo-area.
  {
    id: 'area.createDemo',
    defaultBindings: [],
    labelKey: 'menu.file.createDemoArea',
    descKey: 'help.shortcut.createDemoArea',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000843 (Epic 3E-000147): Buch oeffnen, neu anlegen und schliessen. Der
  // Menue-Klick fuehrt im Main aus (Ordner-Dialog, Anlage, aktives Buch der
  // Applikation); Kommando-IDs bleiben fuer Palette und Kuerzel-Belegung.
  // Ohne Default-Bindings wie die benachbarten Bereichs- und
  // Arbeitsbereichs-Kommandos: der Menue-Weg genuegt, ein Kuerzel ist ueber
  // die Einstellungen belegbar.
  {
    id: 'book.open',
    defaultBindings: [],
    labelKey: 'menu.file.openBook',
    descKey: 'help.shortcut.openBook',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'book.create',
    defaultBindings: [],
    labelKey: 'menu.file.newBook',
    descKey: 'help.shortcut.newBook',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'book.close',
    defaultBindings: [],
    labelKey: 'menu.file.closeBook',
    descKey: 'help.shortcut.closeBook',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'buch',
  },
  // 4T-000867 (Epic 3E-000162): Buecherregal oeffnen, neu anlegen und schliessen —
  // dieselbe Aufteilung wie die Buch-Kommandos (Main fuehrt aus, keine
  // Default-Bindings, Kuerzel ueber die Einstellungen belegbar).
  {
    id: 'shelf.open',
    defaultBindings: [],
    labelKey: 'menu.file.openShelf',
    descKey: 'help.shortcut.openShelf',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'shelf.create',
    defaultBindings: [],
    labelKey: 'menu.file.newShelf',
    descKey: 'help.shortcut.newShelf',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'shelf.close',
    defaultBindings: [],
    labelKey: 'menu.file.closeShelf',
    descKey: 'help.shortcut.closeShelf',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'regal',
  },
  // 4T-000847 (Story 4S-000756): Kapitel-Datei physisch innerhalb des Buch-Ordners
  // verschieben (Ordner-Wahl im Main, Ziel muss im Buch-Ordner liegen). Ohne
  // Default-Kürzel wie die übrigen Buch-Kommandos; ein Kürzel ist über die
  // Einstellungen belegbar. 4T-000887 (Befund L-04 des Struktur-Reviews): seither
  // zusätzlich im Untermenü „Buch und Bücherregal" der Menüleiste, deshalb
  // menu: true (nur so trägt der Eintrag ein belegtes Kürzel an).
  {
    id: 'book.moveChapterFile',
    defaultBindings: [],
    labelKey: 'bookPanel.moveFile',
    descKey: 'help.shortcut.moveChapterFile',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'buch',
  },
  // 4T-000846 (Story 4S-000755): Leseführung über Kapitel-Grenzen. Beide
  // Kommandos folgen der Lese-Ordnung des aktiven Buches (ein Kapitel vor
  // seinen Unterkapiteln, dann die Geschwister); an Anfang und Ende gibt es
  // keinen Umlauf, sondern eine Rückmeldung in der Hinweis-Zeile.
  // Standard-Kürzel Strg+Alt+BildAb / Strg+Alt+BildAuf, gegen Registry-
  // Defaults und FIXED_BINDINGS als frei verifiziert (BildAuf/BildAb sind
  // dort nirgends belegt). Ohne Menüleisten-Eintrag nach dem Muster
  // tab.next/tab.prev: die Bedienorte sind die Vor-/Zurück-Knöpfe im
  // Panel-Kopf, die Kommando-Palette und das Kürzel; ein Menü mit
  // Navigations-Charakter gibt es in der Menüleiste nicht.
  {
    id: 'book.nextChapter',
    defaultBindings: ['CmdOrCtrl+Alt+PageDown'],
    labelKey: 'bookPanel.next',
    descKey: 'help.shortcut.nextChapter',
    categoryKey: 'help.group.navigation',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'book.previousChapter',
    defaultBindings: ['CmdOrCtrl+Alt+PageUp'],
    labelKey: 'bookPanel.previous',
    descKey: 'help.shortcut.previousChapter',
    categoryKey: 'help.group.navigation',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000538 (Epic 3E-000098): Arbeitsbereichs-Lebenszyklus. Alle vier ohne
  // Default-Bindings (Menue-Weg; Kuerzel per Einstellungen belegbar);
  // Verfuegbarkeits-Dimmung in der Palette (saveAs nur ohne bestehende
  // Zuordnung, close nur im Arbeitsbereichs-Fenster).
  {
    id: 'workspace.saveAs',
    defaultBindings: [],
    labelKey: 'menu.file.workspaceSaveAs',
    descKey: 'help.shortcut.workspaceSaveAs',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'workspaceOhne',
  },
  {
    id: 'workspace.create',
    defaultBindings: [],
    labelKey: 'menu.file.workspaceCreate',
    descKey: 'help.shortcut.workspaceCreate',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'workspace.close',
    defaultBindings: [],
    labelKey: 'menu.file.workspaceClose',
    descKey: 'help.shortcut.workspaceClose',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'workspaceMit',
  },
  {
    id: 'workspace.manage',
    defaultBindings: [],
    labelKey: 'menu.file.workspaceManage',
    descKey: 'help.shortcut.workspaceManage',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'tab.close',
    defaultBindings: ['CmdOrCtrl+W'],
    labelKey: 'command.tab.close',
    descKey: 'help.shortcut.closeTab',
    categoryKey: 'help.group.navigation',
    menu: false,
    editorScoped: false,
    availability: 'anyTab',
  },
  {
    id: 'file.save',
    defaultBindings: ['CmdOrCtrl+S'],
    labelKey: 'menu.file.save',
    descKey: 'help.shortcut.save',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'fileTab',
  },
  {
    id: 'file.saveAs',
    defaultBindings: ['CmdOrCtrl+Shift+S'],
    labelKey: 'menu.file.saveAs',
    descKey: 'help.shortcut.saveAs',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'fileTab',
  },
  // 4T-000339 (Epic 3E-000061): aktive Datei umbenennen (inkl. Unterseiten-
  // Kaskade aus 4T-000340). Ohne Default-Binding (Menue-/Kontextmenue-Weg).
  {
    id: 'file.rename',
    defaultBindings: [],
    labelKey: 'menu.file.rename',
    descKey: 'help.shortcut.renameFile',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'fileTab',
  },
  // 4T-000774 (Epic 3E-000128): Unterseite von der uebergeordneten Seite loesen.
  // Technisch die Umbenennung auf das eigene letzte Segment, deshalb ohne
  // eigenen Nachfuehrungs-Pfad. Ohne Default-Binding (Menue-/Kontextmenue-Weg).
  {
    id: 'file.detachSubpage',
    defaultBindings: [],
    labelKey: 'menu.file.detachSubpage',
    descKey: 'help.shortcut.detachSubpage',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'fileTab',
  },
  // 4T-001293 (Epic 3E-000224): geteiltes Dokument wieder zu einer Datei machen.
  // Ohne Default-Binding: selten, loescht Dateien, ausdruecklicher Weg (O9).
  {
    id: 'file.rejoinParts',
    defaultBindings: [],
    labelKey: 'menu.file.rejoinParts',
    descKey: 'help.shortcut.rejoinParts',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'fileTab',
  },
  // 4T-001479 (Epic 3E-000177): Druck ueber den Systemdialog. Strg+P ist der
  // etablierte Standard und hier frei — der PDF-Export war 2026 auf
  // Strg+Umschalt+P ausgewichen, weil CodeMirror Strg+P im Edit-Modus greife
  // (4T-000024). Die Annahme ist in diesem Task nachgemessen worden; das
  // Ergebnis steht im Loesungs-Kapitel. Nicht editor-gebunden: Drucken gilt
  // dem Reiter, nicht dem Editor.
  {
    id: 'file.print',
    defaultBindings: ['CmdOrCtrl+P'],
    labelKey: 'menu.file.print',
    descKey: 'help.shortcut.print',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'contentTab',
  },
  // 4T-000303 (Epic 3E-000054): PDF-Export des gerenderten Inhalts. Umschalt-
  // Modifier, weil Strg+P im Edit-Modus von CodeMirror gegrabbt wird
  // (Begruendung aus 4T-000024 uebernommen).
  {
    id: 'file.exportPdf',
    defaultBindings: ['CmdOrCtrl+Shift+P'],
    labelKey: 'menu.file.exportPdf',
    descKey: 'help.shortcut.exportPdf',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'contentTab',
  },
  // 4T-002167 (Epic 3E-000347): HTML-Export des gerenderten Inhalts als eine
  // eigenstaendige Datei. Verfuegbarkeit wie der PDF-Export (auch aus einem
  // Handbuch-Reiter, nicht aus dem Einstellungs-Reiter); ohne Vorgabe-Kuerzel
  // wie der portable Export, belegbar ueber die Einstellungen.
  {
    id: 'file.exportHtml',
    defaultBindings: [],
    labelKey: 'menu.file.exportHtml',
    descKey: 'help.shortcut.exportHtml',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'contentTab',
  },
  // 4T-000890 (Epic 3E-000168, Befund L-05): portabler Markdown-Export als
  // regulaeres Registry-Kommando. Der Menue-Eintrag war bis dahin hart auf
  // den IPC-Kanal 'menu:exportPortable' verdrahtet — das Kommando erschien
  // weder in der Kommando-Palette noch in der Kuerzel-Belegung, anders als
  // der PDF-Export direkt daneben. Ohne Default-Kuerzel (Menue-Weg genuegt;
  // Kuerzel ueber die Einstellungen belegbar).
  {
    id: 'file.exportPortable',
    defaultBindings: [],
    labelKey: 'menu.file.exportPortable',
    descKey: 'help.shortcut.exportPortable',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'contentTab',
  },
  // 4T-001805 (Epic 3E-000292): Ausgabe der Canvas-Flaeche im offenen Format
  // JSON Canvas, im selben Untermenue wie der portable Export und nach dessen
  // Muster gebaut: ohne Vorgabe-Kuerzel, Beschriftung aus dem Menue-Schluessel
  // (keine zweite Uebersetzung desselben Textes). Gebunden an die Erweiterung
  // der Flaeche; waehlbar in der OFFENEN Canvas-Ansicht und sonst ausgegraut
  // (Freigabe des Product Owners vom 2026-09-19 zu F2, im Wortlaut: «Der
  // Eintrag ist nur in der Canvas-Ansicht waehlbar und sonst ausgegraut»).
  {
    id: 'file.exportJsonCanvas',
    defaultBindings: [],
    labelKey: 'menu.file.exportJsonCanvas',
    descKey: 'help.shortcut.exportJsonCanvas',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'canvasFlaecheOffen',
  },
  // 4T-001806 (Epic 3E-000292): Einlesen einer Datei des offenen Formats JSON
  // Canvas. Wie die Gegenrichtung ohne Vorgabe-Kuerzel und mit der
  // Beschriftung aus dem Menue-Schluessel — aber mit der Bedingung `immer`
  // statt einer Canvas-Bedingung: Das Einlesen braucht weder einen Reiter noch
  // eine offene Flaeche, es ERZEUGT erst eine (Freigabe des Product Owners vom
  // 2026-09-19 zu F2). Gesperrt wird es allein ueber die Erweiterung der
  // Flaeche, an der es haengt; ihr Aus-Zustand nimmt den Menuepunkt mit.
  {
    id: 'file.importJsonCanvas',
    defaultBindings: [],
    labelKey: 'menu.file.importJsonCanvas',
    descKey: 'help.shortcut.importJsonCanvas',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-001587 (Epic 3E-000160): Ausgabe der eigenen Einrichtung. Wie der
  // portable Export ohne Default-Kuerzel — der Menue-Weg genuegt, ein Kuerzel
  // ist ueber die Einstellungen belegbar. Anders als jener ist der Weg NICHT
  // dokument-gebunden: Er gibt die Einrichtung der Anwendung aus, nicht den
  // Inhalt eines Reiters.
  {
    id: 'file.exportSetup',
    defaultBindings: [],
    labelKey: 'menu.file.exportSetup',
    descKey: 'help.shortcut.exportSetup',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-001592 (Epic 3E-000129): Sprach-Vorlage herunterladen. Wie die beiden
  // Setup-Wege ohne Vorgabe-Kuerzel und nicht dokument-gebunden: Der Vorgang
  // betrifft die Oberflaeche der Anwendung, nicht den Inhalt eines Reiters,
  // und er faellt einmal je Uebersetzungs-Vorhaben an — dafuer genuegt der
  // Menue-Weg, ein Kuerzel bleibt ueber die Einstellungen belegbar.
  {
    id: 'file.importLocale',
    defaultBindings: [],
    labelKey: 'menu.file.importLocale',
    descKey: 'help.shortcut.importLocale',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-001594 (Epic 3E-000129): Die eingespielte Sprache wieder entfernen —
  // der dritte Weg desselben Untermenüs, ebenfalls ohne Vorgabe-Kürzel und
  // nicht dokument-gebunden. Was sich einspielen lässt, muss sich auch
  // entfernen lassen; sonst wäre eine eigene Sprache eine Falle.
  {
    id: 'file.removeLocale',
    defaultBindings: [],
    labelKey: 'menu.file.removeLocale',
    descKey: 'help.shortcut.removeLocale',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-001596 (Epic 3E-000129): Die eigene Sprachdatei auf den Stand der
  // laufenden Programmfassung bringen — der vierte Weg desselben Untermenues,
  // ebenfalls ohne Vorgabe-Kuerzel und nicht dokument-gebunden.
  {
    id: 'file.updateLocale',
    defaultBindings: [],
    labelKey: 'menu.file.updateLocale',
    descKey: 'help.shortcut.updateLocale',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'file.exportLocaleTemplate',
    defaultBindings: [],
    labelKey: 'menu.file.exportLocaleTemplate',
    descKey: 'help.shortcut.exportLocaleTemplate',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-001588 (Epic 3E-000160): Die Gegenrichtung. Ebenfalls ohne
  // Vorgabe-Kuerzel und nicht dokument-gebunden.
  {
    id: 'file.importSetup',
    defaultBindings: [],
    labelKey: 'menu.file.importSetup',
    descKey: 'help.shortcut.importSetup',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'app.openSettings',
    defaultBindings: ['CmdOrCtrl+,'],
    labelKey: 'menu.file.settings',
    descKey: 'help.shortcut.openSettings',
    categoryKey: 'help.group.general',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    // 4T-000333 (Epic 3E-000060): Historien-Ansicht des aktiven Dokuments als
    // read-only System-Seite; bewusst ohne Default-Binding.
    id: 'history.open',
    defaultBindings: [],
    labelKey: 'menu.view.history',
    descKey: 'help.shortcut.openHistory',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'fileTab',
  },
  {
    // 4T-000455 (Epic 3E-000084): Bereichs-Graph als read-only System-Seite;
    // bewusst ohne Default-Binding (Menue-Weg; Kuerzel belegbar). Nur bei
    // aktivem Bereich aktiv (Menue-Guard hasArea plus Renderer-Guard).
    id: 'graph.openArea',
    defaultBindings: [],
    labelKey: 'menu.view.areaGraph',
    descKey: 'help.shortcut.areaGraph',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-000620 (Epic 3E-000117): Bereichs-Statistik als read-only System-Seite;
    // bewusst ohne Default-Binding (Menue-Weg; Kuerzel belegbar). Nur bei
    // aktivem Bereich aktiv (Menue-Guard hasArea plus Renderer-Guard).
    id: 'stats.openArea',
    defaultBindings: [],
    labelKey: 'menu.view.areaStats',
    descKey: 'help.shortcut.areaStats',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-001759 (Epic 3E-000253): Uebersicht der Datenbank als read-only
    // System-Seite; ohne Default-Binding (Menue-Weg, Kuerzel belegbar). Die
    // Menue-Bedingung ist wie bei den beiden Nachbarn der gebundene Bereich;
    // dass der Bereich auch eine Datenbank fuehrt, entscheidet der Renderer,
    // weil die Antwort darauf aus dem Index kommt und der Menue-Zustand des
    // Haupt-Prozesses sie nicht fuehrt.
    id: 'database.openOverview',
    defaultBindings: [],
    labelKey: 'menu.view.databaseOverview',
    descKey: 'help.shortcut.databaseOverview',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-001939 (Epic 3E-000257): Neuer Datensatz in der Tabelle des aktiven
    // Reiters, ohne Menue-Eintrag und ohne Default-Binding (Palette, Kuerzel
    // belegbar); ist der aktive Reiter keine Tabelle, meldet die Statuszeile es.
    id: 'database.newRecord',
    defaultBindings: [],
    labelKey: 'command.database.newRecord',
    descKey: 'help.shortcut.databaseNewRecord',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002389 (Epic 3E-000265, F4 A): Neue Karteikarte in der Kartei-Tabelle
    // des aktiven Dokuments (die Tabellen-Datei selbst oder ein Dokument in ihrem
    // Ordner), im Zuschnitt der Neuanlage: ohne Menue-Eintrag und ohne
    // Default-Binding; gehoert das aktive Dokument zu keiner Kartei-Tabelle,
    // meldet die Statuszeile es. Die Antwort darauf kommt aus dem Ueberblick der
    // Datenbank, den der Menue-Zustand nicht fuehrt; deshalb die Bedingung 'area'.
    id: 'database.newCard',
    defaultBindings: [],
    labelKey: 'command.database.newCard',
    descKey: 'help.shortcut.databaseNewCard',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002389 (Epic 3E-000265, F4 A): Das aktive Dokument als Karteikarte
    // aufnehmen, wie der Knopf am Befund der Konsistenz-Pruefung; Zuschnitt und
    // Bedingung wie bei der neuen Karteikarte. Ob das Dokument im Ordner einer
    // Kartei-Tabelle liegt und noch keine Kennung traegt, pruefen Handgriff und
    // Schreib-Schnittstelle und melden es.
    id: 'database.adoptCard',
    defaultBindings: [],
    labelKey: 'command.database.adoptCard',
    descKey: 'help.shortcut.databaseAdoptCard',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-001944 (Epic 3E-000257): Konsistenz-Pruefung aller Tabellen des
    // Bereichs, Ergebnis in der Uebersicht; ohne Menue-Eintrag und ohne
    // Default-Binding (Palette, Kuerzel belegbar), wie die Neuanlage.
    id: 'database.checkConsistency',
    defaultBindings: [],
    labelKey: 'command.database.checkConsistency',
    descKey: 'help.shortcut.databaseCheckConsistency',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002406 (Epic 3E-000266, F7 A): Die Einzel-Maske der Karteikarte im
    // aktiven Dokument, ohne Menue-Eintrag und ohne Default-Binding (Palette,
    // Kuerzel belegbar). Verfuegbar nur an einer Karteikarte; die Antwort kommt
    // aus dem Ueberblick der Datenbank und dem Dateikopf des Reiters, die der
    // Menue-Zustand nicht fuehrt, deshalb die menuefreie Bedingung 'karteikarte'.
    id: 'database.openInForm',
    defaultBindings: [],
    labelKey: 'command.database.openInForm',
    descKey: 'help.shortcut.databaseOpenInForm',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: false,
    availability: 'karteikarte',
  },
  // 4T-002534 (Epic 3E-000267, F1 A): Die Handgriffe des Abschnitts «Felder» als
  // Kommandos, am Ende der Datenbank-Gruppe; ohne Menue-Eintrag und ohne
  // Default-Binding (Palette, Kuerzel belegbar). Sie oeffnen den Abschnitt der
  // Tabelle im aktiven Reiter; die Vorschau und die Bestaetigung folgen dort.
  {
    id: 'database.addField',
    defaultBindings: [],
    labelKey: 'command.database.addField',
    descKey: 'help.shortcut.databaseAddField',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    id: 'database.moveFieldUp',
    defaultBindings: [],
    labelKey: 'command.database.moveFieldUp',
    descKey: 'help.shortcut.databaseMoveFieldUp',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    id: 'database.moveFieldDown',
    defaultBindings: [],
    labelKey: 'command.database.moveFieldDown',
    descKey: 'help.shortcut.databaseMoveFieldDown',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002535 (Epic 3E-000267, F1 A): Feld umbenennen; oeffnet den Abschnitt
    // «Felder» der Tabelle im aktiven Reiter mit dem Formular.
    id: 'database.renameField',
    defaultBindings: [],
    labelKey: 'command.database.renameField',
    descKey: 'help.shortcut.databaseRenameField',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002536 (Epic 3E-000267, F1 A, F7 A): Typ eines Feldes ändern; öffnet den
    // Abschnitt «Felder» der Tabelle im aktiven Reiter mit dem Formular.
    id: 'database.changeFieldType',
    defaultBindings: [],
    labelKey: 'command.database.changeFieldType',
    descKey: 'help.shortcut.databaseChangeFieldType',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002537 (Epic 3E-000267, F1 A, F8 B): Feld löschen; öffnet den Abschnitt
    // «Felder» der Tabelle im aktiven Reiter mit dem Formular.
    id: 'database.deleteField',
    defaultBindings: [],
    labelKey: 'command.database.deleteField',
    descKey: 'help.shortcut.databaseDeleteField',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002538 (Epic 3E-000267, F1 A, F9 A): Pflicht-Angabe setzen; öffnet den
    // Abschnitt «Felder» der Tabelle im aktiven Reiter mit dem Formular.
    id: 'database.setFieldRequired',
    defaultBindings: [],
    labelKey: 'command.database.setFieldRequired',
    descKey: 'help.shortcut.databaseSetFieldRequired',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002634 (Epic 3E-000268, F1 A): Tabelle als CSV-Datei ausgeben; fragt
    // im Dialog nach der Tabelle und braucht kein geöffnetes Dokument (S14).
    // Mit Menü-Eintrag unter Datei -> Weitere Datei-Funktionen -> Exportieren,
    // ohne Default-Binding (Kürzel belegbar).
    id: 'database.exportCsv',
    defaultBindings: [],
    labelKey: 'command.database.exportCsv',
    descKey: 'help.shortcut.databaseExportCsv',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002635 (Epic 3E-000268, F1 A): CSV-Datei in eine Tabelle einlesen;
    // fragt nach der Tabelle, Menü-Eintrag unter Datei -> Weitere
    // Datei-Funktionen -> Importieren, ohne Default-Binding.
    id: 'database.importCsv',
    defaultBindings: [],
    labelKey: 'command.database.importCsv',
    descKey: 'help.shortcut.databaseImportCsv',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002769 (Epic 3E-000269, F9 A, F10 A): Datenbank als Paket ausgeben;
    // ohne eigene Erlaubnis, ohne geöffnetes Dokument. Menü-Eintrag unter Datei
    // -> Weitere Datei-Funktionen -> Exportieren, ohne Default-Binding.
    id: 'database.exportPaket',
    defaultBindings: [],
    labelKey: 'command.database.exportPaket',
    descKey: 'help.shortcut.databaseExportPaket',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-002771 (Epic 3E-000269, E7, F10 A): ein Paket einlesen; ohne eigene
    // Erlaubnis, ohne geöffnetes Dokument, auch in einem Bereich ohne Datenbank.
    // Menü-Eintrag unter Datei -> Weitere Datei-Funktionen -> Importieren, ohne
    // Default-Binding.
    id: 'database.importPaket',
    defaultBindings: [],
    labelKey: 'command.database.importPaket',
    descKey: 'help.shortcut.databaseImportPaket',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'area',
  },
  {
    // 4T-001599 (Epic 3E-000191): My Extended Memory als System-Seite; ohne
    // Default-Binding (Menue-Weg, Kuerzel belegbar). Anders als die beiden
    // Nachbarn braucht die Seite KEINEN geoeffneten Bereich — sie zeigt die
    // eingetragene Gefaess-Liste der Anwendung und ist deshalb immer
    // verfuegbar (weder Menue-Guard noch Eintrag in AREA_COMMANDS).
    id: 'memory.openPage',
    defaultBindings: [],
    labelKey: 'menu.view.myExtendedMemory',
    descKey: 'help.shortcut.myExtendedMemory',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'view.toggleEdit',
    defaultBindings: ['CmdOrCtrl+E'],
    labelKey: 'menu.view.edit',
    descKey: 'help.shortcut.toggleEdit',
    categoryKey: 'help.group.editing',
    menu: true,
    editorScoped: false,
    availability: 'fileTab',
  },
  // Neues Kommando (Epic 3E-000015): Lokalzeit-Timestamp an der Cursor-
  // Position. Kein Menue-Eintrag (die App hat kein Bearbeiten-Menue).
  {
    id: 'edit.insertTimestamp',
    defaultBindings: ['CmdOrCtrl+Shift+D'],
    labelKey: 'command.edit.insertTimestamp',
    descKey: 'help.shortcut.insertTimestamp',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'editor',
  },
  // 4T-000486 (Epic 3E-000091): Datums-/Uhrzeit-Picker in drei Varianten
  // (Schalter-Vorbelegung: beide / nur Datum / nur Uhrzeit). Strg+Alt+T/D/U
  // gegen die Registry als frei verifiziert; T, D und U tragen auf
  // deutschem Layout keine AltGr-Drittbelegung (AltGr normalisiert der
  // Dispatcher zu Strg+Alt). Kein Menue-Eintrag (Muster insertTimestamp);
  // Kommandos gehoeren zur Erweiterung 'date-picker' (extensions.js).
  {
    id: 'edit.insertDateTime',
    defaultBindings: ['CmdOrCtrl+Alt+T'],
    labelKey: 'command.edit.insertDateTime',
    descKey: 'help.shortcut.insertDateTime',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'edit.insertDate',
    defaultBindings: ['CmdOrCtrl+Alt+D'],
    labelKey: 'command.edit.insertDate',
    descKey: 'help.shortcut.insertDate',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'edit.insertTime',
    defaultBindings: ['CmdOrCtrl+Alt+U'],
    labelKey: 'command.edit.insertTime',
    descKey: 'help.shortcut.insertTime',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000506 (Epic 3E-000096): Task-Bearbeitungs-Dialog — auf einer Task-Zeile
  // bearbeitend, auf einer leeren Zeile anlegend. Kuerzel Strg+Alt+A
  // (konfliktfrei gegen Registry und FIXED_BINDINGS verifiziert, per
  // Einstellungen umbelegbar); Editor-Aufloesung und Guards wie die
  // Picker-Kommandos.
  {
    id: 'task.editDialog',
    defaultBindings: ['CmdOrCtrl+Alt+A'],
    labelKey: 'command.task.editDialog',
    descKey: 'help.shortcut.taskEditDialog',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000528 (Epic 3E-000095): Erinnerung setzen — Picker (Datum plus Uhrzeit)
  // auf der Checkbox-Zeile, setzt oder aktualisiert den ⏰-Marker. Kuerzel
  // Strg+Alt+R (konfliktfrei gegen Registry und FIXED_BINDINGS verifiziert,
  // per Einstellungen umbelegbar); Muster task.editDialog.
  {
    id: 'task.setReminder',
    defaultBindings: ['CmdOrCtrl+Alt+R'],
    labelKey: 'command.task.setReminder',
    descKey: 'help.shortcut.taskSetReminder',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'view.modeRendered',
    defaultBindings: ['CmdOrCtrl+1'],
    labelKey: 'menu.view.rendered',
    descKey: 'help.shortcut.viewModes',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'viewMode',
  },
  {
    id: 'view.modeSplit',
    defaultBindings: ['CmdOrCtrl+2'],
    labelKey: 'menu.view.split',
    descKey: 'help.shortcut.viewModes',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'viewMode',
  },
  {
    id: 'view.modeSource',
    defaultBindings: ['CmdOrCtrl+3'],
    labelKey: 'menu.view.source',
    descKey: 'help.shortcut.viewModes',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'viewMode',
  },
  {
    id: 'view.modeLive',
    defaultBindings: ['CmdOrCtrl+4'],
    labelKey: 'menu.view.live',
    descKey: 'help.shortcut.livePreview',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'viewMode',
  },
  {
    // 4T-001047 (Epic 3E-000151): Fuenfter Ansichts-Modus. Setzt die
    // 1-2-3-4-Folge mit CmdOrCtrl+5 fort; entfaellt mit der Erweiterung
    // 'mindmap' aus Menue, Palette und Dispatcher.
    id: 'view.modeMindmap',
    defaultBindings: ['CmdOrCtrl+5'],
    labelKey: 'menu.view.mindmap',
    descKey: 'help.feature.mindmap',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'viewMode',
  },
  {
    // 4T-001653 (Epic 3E-000287): Sechster Ansichts-Modus, die räumliche
    // Arbeitsfläche. Setzt die Folge mit CmdOrCtrl+6 fort; der
    // Erweiterungs-Schalter, der ihn im Aus-Zustand aus Menü, Palette und
    // Dispatcher nimmt, folgt in 4T-001656.
    id: 'view.modeCanvas',
    defaultBindings: ['CmdOrCtrl+6'],
    labelKey: 'menu.view.canvas',
    descKey: 'help.feature.canvas',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    // 4T-001697: dokument-abhaengig statt nur !systemTab wie die uebrigen
    // fuenf Modi — ohne Flaeche im Dokument gibt es nichts zu zeigen.
    availability: 'canvasAnsicht',
  },
  {
    // 4T-001847 (Epic 3E-000110): Siebter Ansichts-Modus, die Kanban-Tafel.
    // Setzt die Folge 1-2-3-4-5-6 mit CmdOrCtrl+7 fort — dem naechsten freien
    // Platz der Reihe; ein schema-fremdes Kuerzel waere die schlechtere
    // Antwort, solange die Reihe traegt. Der Erweiterungs-Schalter 'kanban'
    // nimmt den Eintrag im Aus-Zustand aus Menue, Palette und Dispatcher.
    id: 'view.modeKanban',
    defaultBindings: ['CmdOrCtrl+7'],
    labelKey: 'menu.view.kanban',
    descKey: 'help.feature.kanban',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    // Dokument-abhaengig wie die Canvas und aus demselben Grund: Ohne Tafel im
    // Dokument gibt es nichts zu zeigen.
    availability: 'tafelAnsicht',
  },
  {
    // 4T-002160 (Epic 3E-000149): Achter Ansichts-Modus, die Präsentation.
    // Setzt die Folge 1 bis 7 mit CmdOrCtrl+8 fort, dem naechsten freien Platz
    // der Reihe (am 2026-10-07 und 2026-10-09 in src/shared und src/main als
    // frei belegt). Der Erweiterungs-Schalter 'presentation' nimmt den Eintrag
    // im Aus-Zustand aus Menue, Palette und Dispatcher.
    id: 'view.modePresentation',
    defaultBindings: ['CmdOrCtrl+8'],
    labelKey: 'menu.view.presentation',
    descKey: 'help.feature.presentation',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    // Dokument-abhaengig wie Canvas und Tafel: Ohne Kennzeichen im Kopf gibt
    // es keine Folien zu zeigen.
    availability: 'praesentationsAnsicht',
  },
  {
    // 4T-002162 (Epic 3E-000149): Vorfuehrung der gezeigten Praesentation im
    // Vollbild, ab der gerade gezeigten Folie. F5 ist das Kuerzel der
    // verbreiteten Praesentations-Werkzeuge und war am 2026-10-07 und
    // 2026-10-09 in src/ nicht belegt. Verfuegbar nur in der gezeigten
    // Praesentations-Ansicht; der Erweiterungs-Schalter 'presentation' nimmt
    // den Eintrag im Aus-Zustand aus Menue, Palette und Tastenbelegung.
    id: 'presentation.start',
    defaultBindings: ['F5'],
    labelKey: 'menu.view.presentationStart',
    descKey: 'help.shortcut.presentationStart',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'praesentationsAnsichtAktiv',
  },
  {
    // 4T-002278 (Epic 3E-000348): Vorführung im eigenen Fenster — das
    // Publikums-Fenster zeigt die Folie, das Hauptfenster bleibt bedienbar.
    // Mit zwei Bildschirmen im Vollbild auf dem anderen, sonst als
    // gewöhnliches Fenster. Ohne Vorgabe-Kürzel; Bedingung wie beim Start.
    id: 'presentation.startWindow',
    defaultBindings: [],
    labelKey: 'menu.view.presentationStartWindow',
    descKey: 'help.shortcut.presentationStartWindow',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'praesentationsAnsichtAktiv',
  },
  {
    // 4T-002279 (Epic 3E-000348): Referenten-Ansicht — im Hauptfenster
    // aktuelle und nächste Folie, Notizen und Zeitgeber, die Folie im
    // Publikums-Fenster. Ohne Vorgabe-Kürzel; Bedingung wie beim Start.
    id: 'presentation.presenterView',
    defaultBindings: [],
    labelKey: 'menu.view.presentationPresenter',
    descKey: 'help.shortcut.presentationPresenter',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'praesentationsAnsichtAktiv',
  },
  {
    // 4T-002280 (Epic 3E-000348): Folien-Übersicht — alle Folien als Raster
    // über der Fläche; ein zweiter Aufruf schließt sie. Ohne Vorgabe-Kürzel;
    // verfügbar nur in der Ansicht «Folien».
    id: 'presentation.overview',
    defaultBindings: [],
    labelKey: 'menu.view.presentationOverview',
    descKey: 'help.shortcut.presentationOverview',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'praesentationsAnsichtAktiv',
  },
  {
    // 4T-002162 (Epic 3E-000149): Vorfuehrung beenden. Der gewoehnliche Weg ist
    // Esc in der Vorfuehrung; das Kommando macht den Weg in der Palette
    // auffindbar und belegbar. Ohne Vorgabe-Kürzel. Beschreibung aus dem
    // Katalog-Eintrag der Praesentation (Muster canvas.addCard): eine eigene
    // Katalog-Zeile fuer das Gegenstueck des Starts waere doppelt gepflegt.
    // 4T-002278: seither auch im Menü, weil das Hauptfenster bei der
    // Vorführung im eigenen Fenster sein Menü behält; es beendet die
    // gerade laufende Vorführung beider Arten.
    id: 'presentation.stop',
    defaultBindings: [],
    labelKey: 'presentation.vorfuehrungBeenden',
    descKey: 'help.feature.presentationSlideShow',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'praesentationsAnsichtAktiv',
  },
  {
    // 4T-002163 (Epic 3E-000149): Eine neue Praesentation mit Startinhalt,
    // nach dem Vorbild kanban.newBoard: Sie legt ein Dokument an, das bereits
    // eine Praesentation ist, und oeffnet es in der Praesentations-Ansicht.
    // Verfuegbar, sobald sich ein neues Dokument anlegen laesst, unabhaengig
    // vom Vorlagen-Ordner; ohne Vorgabe-Kuerzel wie das Vorbild.
    id: 'presentation.new',
    defaultBindings: [],
    labelKey: 'menu.view.presentationNew',
    descKey: 'help.shortcut.presentationNew',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    // 4T-002163 (Epic 3E-000149): PDF des Foliensatzes, eine Folie je Seite im
    // Folien-Format. Neben dem Dokument-PDF im Untermenue «Exportieren» und
    // ohne Vorgabe-Kuerzel wie der HTML-Export dort. Verfuegbar bei jeder
    // Praesentation, auch ausserhalb ihrer Ansicht (Story 4S-001054, AK1);
    // die Bedingung schreibt den Reiter aus, weil das Untermenue ihn verlangt.
    id: 'presentation.exportPdf',
    defaultBindings: [],
    labelKey: 'menu.file.exportPresentationPdf',
    descKey: 'help.shortcut.presentationExportPdf',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'praesentationsDokument',
  },
  {
    // 4T-002163 (Epic 3E-000149): HTML-Seiten des Foliensatzes, ein Ordner mit
    // einer Seite je Folie und der Startseite. Gleiche Regel wie der PDF-Weg
    // darueber (Story 4S-001057, AK1).
    id: 'presentation.exportHtml',
    defaultBindings: [],
    labelKey: 'menu.file.exportPresentationHtml',
    descKey: 'help.shortcut.presentationExportHtml',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'praesentationsDokument',
  },
  {
    // 4T-002294 (Epic 3E-000349): PowerPoint-Datei des Foliensatzes, je Folie
    // ein Bild und ihre Sprecher-Notizen im Notizen-Feld (Story 4S-001084).
    // Gleiche Regel wie der PDF-Weg darueber, ohne Vorgabe-Kuerzel.
    id: 'presentation.exportPptx',
    defaultBindings: [],
    labelKey: 'menu.file.exportPresentationPptx',
    descKey: 'help.shortcut.presentationExportPptx',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'praesentationsDokument',
  },
  {
    // 4T-002295 (Epic 3E-000349): ein PNG je Folie in einen Ordner (Story
    // 4S-001085). Gleiche Regel wie der PowerPoint-Weg darueber.
    id: 'presentation.exportImages',
    defaultBindings: [],
    labelKey: 'menu.file.exportPresentationImages',
    descKey: 'help.shortcut.presentationExportImages',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'praesentationsDokument',
  },
  {
    // 4T-002282 (Epic 3E-000348): Dialog «Gestaltung dieser Präsentation…»,
    // der den Gestaltungs-Block im Dateikopf schreibt (Story 4S-001080). Ohne
    // Vorgabe-Kürzel wie «Einstellungen dieser Tafel…»; verfügbar nur in einer
    // änderbaren Präsentation, in jeder Ansicht. Der Erweiterungs-Schalter
    // 'presentation' nimmt den Eintrag im Aus-Zustand aus Menü und Palette.
    id: 'presentation.gestaltung',
    defaultBindings: [],
    labelKey: 'menu.view.presentationGestaltung',
    descKey: 'help.shortcut.presentationGestaltung',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'praesentationAenderbar',
  },
  {
    // 4T-001654 (Epic 3E-000287): Karte auf der Canvas-Flaeche anlegen. Der
    // gewoehnliche Weg ist der Doppelklick auf die leere Flaeche; das Kommando
    // macht die Funktion auffindbar (Menue, Palette) und belegbar. Ohne
    // Default-Kuerzel nach der Entscheidung des Product Owners vom 2026-09-10 —
    // eine raeumliche Handlung braucht den Ort, an dem sie stattfinden soll,
    // und den liefert nur der Zeiger. Beschreibung wie beim Ansichts-Modus aus
    // dem Katalog-Eintrag der Canvas: eine zweite Katalog-Zeile fuer dieselbe
    // Funktion waere doppelt gepflegter Text.
    id: 'canvas.addCard',
    defaultBindings: [],
    labelKey: 'command.canvas.addCard',
    descKey: 'help.feature.canvas',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    // 4T-001697: wie der Modus, zusaetzlich nur in der offenen Flaeche.
    availability: 'canvasKarte',
  },
  {
    // 4T-001701 (Epic 3E-000288): Geometrische Form auf der Flaeche anlegen.
    // Muster canvas.addCard, bis hin zum fehlenden Vorgabe-Kuerzel: Eine
    // raeumliche Handlung braucht den Ort, an dem sie stattfinden soll. Das
    // Kommando legt ein Rechteck in der Mitte des sichtbaren Ausschnitts an;
    // die sechs Arten an der Klick-Stelle bietet das Kontextmenue.
    id: 'canvas.addShape',
    defaultBindings: [],
    labelKey: 'command.canvas.addShape',
    descKey: 'help.feature.canvas',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'canvasKarte',
  },
  {
    // 4T-001702 (Epic 3E-000288): Gruppe auf der Flaeche anlegen. Muster
    // canvas.addShape samt fehlendem Vorgabe-Kuerzel. Die Gruppe entsteht in
    // der Mitte des sichtbaren Ausschnitts und ganz hinten im Stapel, damit
    // sie nichts verdeckt; an der Klick-Stelle bietet sie das Kontextmenue.
    id: 'canvas.addGroup',
    defaultBindings: [],
    labelKey: 'command.canvas.addGroup',
    descKey: 'help.feature.canvas',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'canvasKarte',
  },
  {
    // 4T-001747 (Epic 3E-000289): Verweis-Karte auf der Flaeche anlegen. Muster
    // canvas.addGroup samt fehlendem Vorgabe-Kuerzel. Das Kommando fragt zuerst
    // das Ziel ab und legt die Karte danach in einem Zug mit ihrem Verweis an;
    // ohne Ziel entsteht keine Karte, denn die gewoehnliche Karte hat ihr
    // eigenes Kommando.
    //
    // **Der eigene Katalog-Schluessel.** Anders als die Kommandos der Stufe 2
    // zeigt dieses nicht auf help.feature.canvas, sondern auf die eigene Zeile
    // der Verweis-Karten: Sie ist eine eigene Arbeits-Form und nicht eine
    // Verfeinerung der Flaeche. Handbuch und Demo-Area holt 4T-001750 nach.
    id: 'canvas.addLinkCard',
    defaultBindings: [],
    labelKey: 'command.canvas.addLinkCard',
    descKey: 'help.feature.canvasLinkCards',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'canvasKarte',
  },
  {
    // 4T-001748 (Epic 3E-000289): Bild-Karte auf der Flaeche anlegen, unmittelbar
    // hinter der Verweis-Karte und nach demselben Muster. Es fragt zuerst nach
    // dem Bild und legt die Karte danach in einem Zug mit ihrer Bild-Angabe an;
    // ohne Bild entsteht keine Karte.
    //
    // **Der eigene Katalog-Schluessel** aus demselben Grund wie nebenan: Die
    // Bild-Karte ist eine eigene Arbeits-Form der Flaeche und keine
    // Verfeinerung der Verweis-Karte. Handbuch und Demo-Area holt 4T-001750
    // nach.
    id: 'canvas.addImageCard',
    defaultBindings: [],
    labelKey: 'command.canvas.addImageCard',
    descKey: 'help.feature.canvasImageCards',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'canvasKarte',
  },
  {
    // 4T-001770 (Epic 3E-000290): Verbindung von der gewaehlten Karte aus
    // anlegen. Muster canvas.addImageCard samt fehlendem Vorgabe-Kuerzel; der
    // gewoehnliche Weg bleibt der Zug am Anschluss-Punkt, das Kommando macht die
    // Funktion ohne Maus erreichbar. Es startet die Ziel-Wahl in der
    // Karten-Liste: Die Gegenstelle ist die zweite Haelfte der Handlung, und
    // ohne Zeiger gibt es keinen Ort, an dem man sie sonst benennen koennte.
    //
    // **Verfuegbarkeit wie die uebrigen Flaechen-Kommandos.** Dass eine KARTE
    // gewaehlt sein muss, steht bewusst nicht im Bedingungs-Katalog: Die Auswahl
    // ist ein Zustand der Ansicht, den der Kontext des Modells nicht kennt
    // (dieselbe Begruendung wie bei den vier Stapel-Befehlen). Den Fall faengt
    // der Guard der Karten-Liste mit einem gesagten Fehlschlag ab.
    //
    // 4T-001772: Der descKey ist die Katalog-Zeile der Karten-Liste und nicht
    // die Grundzeile der Flaeche. Was dieses Kommando tut, steht ausschliesslich
    // dort: Es startet die zweischrittige Ziel-Wahl in der Liste, und ohne die
    // Liste gibt es es nicht. Die Grundzeile beschreibt die Verbindung, die am
    // Anschluss-Griff gezogen wird — das ist ein anderer Weg.
    id: 'canvas.addConnection',
    defaultBindings: [],
    labelKey: 'command.canvas.addConnection',
    descKey: 'help.feature.canvasList',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'canvasKarte',
  },
  // 4T-001701 (Epic 3E-000288, Story 4S-000932): die vier Stapel-Befehle des
  // gewaehlten Elements — Karte, Form und ab 4T-001702 Gruppe. Sie stehen in
  // der Reihenfolge, in der Praesentations- und Diagramm-Werkzeuge sie
  // anbieten, und ohne Vorgabe-Kuerzel: Die Flaeche belegt Entf, Escape und
  // Strg+Z bereits selbst, und vier weitere Kuerzel waeren vier Kollisionen
  // mehr, die niemand angefordert hat.
  //
  // **Zur Verfuegbarkeit.** Sie traegt dieselbe Bedingung wie canvas.addCard
  // (offene Flaeche in der Canvas-Ansicht). Ob ein Element GEWAEHLT und das
  // Dokument AENDERBAR ist, steht bewusst nicht im Bedingungs-Katalog: Beides
  // sind Zustaende der Ansicht, die der Kontext des Modells nicht kennt, und
  // ein elftes gemeinsames Feld muesste bei jedem Klick auf der Flaeche ueber
  // die Prozess-Bruecke gemeldet werden. Beide Faelle faengt stattdessen der
  // Guard der Einbettung mit einem gesagten Fehlschlag ab — dasselbe Muster,
  // mit dem canvas.addCard den Anzeige-Modus behandelt.
  //
  // Ausgeschrieben statt erzeugt: Die Registry ist eine Liste, die von Hand
  // gelesen und von Waechtern am Quelltext gemessen wird; eine Schleife haette
  // vier Zeilen gespart und die Auffindbarkeit gekostet.
  {
    id: 'canvas.stackFront',
    defaultBindings: [],
    labelKey: 'command.canvas.stackFront',
    descKey: 'help.feature.canvas',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'canvasKarte',
  },
  {
    id: 'canvas.stackForward',
    defaultBindings: [],
    labelKey: 'command.canvas.stackForward',
    descKey: 'help.feature.canvas',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'canvasKarte',
  },
  {
    id: 'canvas.stackBackward',
    defaultBindings: [],
    labelKey: 'command.canvas.stackBackward',
    descKey: 'help.feature.canvas',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'canvasKarte',
  },
  {
    id: 'canvas.stackBack',
    defaultBindings: [],
    labelKey: 'command.canvas.stackBack',
    descKey: 'help.feature.canvas',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'canvasKarte',
  },
  {
    // 4T-001849 (Epic 3E-000110): Karte auf der Kanban-Tafel anlegen. Der
    // gewoehnliche Weg ist die Schaltflaeche am Fuss der Spalte; das Kommando
    // macht die Funktion auffindbar (Menue, Palette) und belegbar.
    //
    // **Ohne Vorgabe-Kuerzel**, wie canvas.addCard und aus derselben
    // Ueberlegung: Die Handlung braucht den Ort, an dem sie stattfinden soll,
    // und den liefert auf der Tafel die gewaehlte Karte oder der Zeiger. Die
    // Reihe der Ansichts-Kuerzel ist mit Strg+7 ausgeschoepft, und ein
    // schema-fremdes Kuerzel waere die schlechtere Antwort als gar keines.
    //
    // Beschreibung wie beim Ansichts-Modus aus dem Katalog-Eintrag der Tafel:
    // eine zweite Katalog-Zeile fuer dieselbe Funktion waere doppelt
    // gepflegter Text.
    id: 'kanban.addCard',
    defaultBindings: [],
    labelKey: 'command.kanban.addCard',
    descKey: 'help.feature.kanban',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    // Wie der Modus, zusätzlich nur in der offenen, änderbaren Tafel.
    availability: 'tafelAenderbar',
  },
  {
    // 4T-001906 (Epic 3E-000318): Die gewählte Karte der Tafel archivieren —
    // sie wandert samt Folgezeilen mit Zeitstempel in den Archiv-Abschnitt am
    // Ende desselben Dokuments. Der gewöhnliche Weg ist das Kontextmenü der
    // Karte; das Kommando macht die Funktion auffindbar (Menü, Palette) und
    // belegbar. Ohne gewählte Karte bleibt es ohne Wirkung: Eine eigene
    // Bedingung «Karte gewählt» gibt es nicht, weil die Auswahl ein Zustand der
    // Fläche im Anzeige-Prozess ist und der Menü-Zustand sie nicht kennt.
    //
    // **Ohne Vorgabe-Kürzel**, wie die übrigen Tafel-Befehle: Die Reihe der
    // Ansichts-Kürzel ist mit Strg+7 ausgeschöpft, und ein schema-fremdes
    // Kürzel wäre die schlechtere Antwort als gar keines.
    id: 'kanban.archiveCard',
    defaultBindings: [],
    labelKey: 'command.kanban.archiveCard',
    descKey: 'help.feature.kanbanCardDetails',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'tafelAenderbar',
  },
  {
    // 4T-001956 (Epic 3E-000319): «Notiz aus Karte erzeugen…» an der gewählten
    // Karte der Tafel. Der gewöhnliche Weg ist das Kontextmenü der Karte; das
    // Kommando macht die Funktion in der Kommando-Palette auffindbar und
    // belegbar. Ohne Menü-Eintrag (menu: false): Der Auftrag nennt Palette und
    // Kontextmenü, und das Untermenü der Tafel bleibt den Befehlen, die ohne
    // Karten-Wahl wirken oder sie ausdrücklich brauchen. Bedingung und
    // Bedingung wie beim Archivieren; ohne Vorgabe-Kürzel aus demselben Grund.
    // Beschreibung aus der Katalog-Zeile «Karten und Notizen (Kanban)» (4T-001960).
    id: 'kanban.noteFromCard',
    defaultBindings: [],
    labelKey: 'command.kanban.noteFromCard',
    descKey: 'help.feature.kanbanNotes',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: false,
    availability: 'tafelAenderbar',
  },
  {
    // 4T-001851 (Epic 3E-000110): Spalte auf der Kanban-Tafel anlegen. Der
    // gewoehnliche Weg ist die Schaltflaeche am Ende des Spalten-Streifens; das
    // Kommando macht die Funktion auffindbar (Menue, Palette) und belegbar.
    //
    // **Ohne Vorgabe-Kuerzel**, wie kanban.addCard darueber und aus derselben
    // Ueberlegung: Die Reihe der Ansichts-Kuerzel ist mit Strg+7 ausgeschoepft,
    // und ein schema-fremdes Kuerzel waere die schlechtere Antwort als gar
    // keines.
    //
    // Beschreibung wie beim Ansichts-Modus aus dem Katalog-Eintrag der Tafel:
    // eine zweite Katalog-Zeile fuer dieselbe Funktion waere doppelt
    // gepflegter Text.
    id: 'kanban.addColumn',
    defaultBindings: [],
    labelKey: 'command.kanban.addColumn',
    descKey: 'help.feature.kanban',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    // Dieselbe Bedingung wie das Karten-Kommando: Dokument ist eine Tafel, die
    // Tafel-Ansicht ist offen und das Bearbeiten an. Eine zweite,
    // gleichlautende Bedingung nur wegen des Namens wäre doppelte Pflege
    // (Muster canvasKarte, das zehn Flächen-Befehle trägt).
    availability: 'tafelAenderbar',
  },
  {
    // 4T-001852 (Epic 3E-000110): Eine neue Kanban-Tafel. Sie legt ein
    // Dokument an, das bereits eine Tafel ist, und oeffnet es in der
    // Tafel-Ansicht — ohne den Anwender das Kopf-Kennzeichen des Formats von
    // Hand schreiben zu lassen.
    //
    // **Ohne Vorgabe-Kuerzel**, wie die beiden Tafel-Befehle darueber: Die
    // Reihe der Ansichts-Kuerzel ist mit Strg+7 ausgeschoepft, und ein
    // schema-fremdes Kuerzel waere die schlechtere Antwort als gar keines.
    //
    // **Verfuegbar, sobald sich ein neues Dokument anlegen laesst** — dieselbe
    // Bedingung wie file.newTab, weil der Befehl genau das tut und der Inhalt
    // erst danach entsteht. Insbesondere braucht er KEINE offene Tafel: Er ist
    // der Weg zur ersten.
    id: 'kanban.newBoard',
    defaultBindings: [],
    labelKey: 'command.kanban.newBoard',
    descKey: 'help.feature.kanban',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    // 4T-001852 (Epic 3E-000110): Ein leeres Dokument in eine Tafel umwandeln —
    // der zweite Weg zur ersten Tafel, fuer den Anwender, der schon ein leeres
    // Dokument vor sich hat. Ergebnis und Startinhalt sind dieselben wie beim
    // Kommando darueber; beide rufen dieselbe Funktion des Format-Kerns.
    //
    // **Nur am leeren Dokument**, und sichtbar deaktiviert sonst: Der Kopf
    // gehoerte vor die erste Zeile, und was vorhandene Zeilen danach bedeuten
    // sollten, wuesste niemand. Ein Dokument, das bereits eine Tafel ist, ist
    // nie leer und faellt damit unter dieselbe Bedingung.
    id: 'kanban.convertToBoard',
    defaultBindings: [],
    labelKey: 'command.kanban.convertToBoard',
    descKey: 'help.feature.kanban',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'leeresDokumentOhneTafel',
  },
  {
    // 4T-001904 (Epic 3E-000318): Schalter «Tags am Kartenfuß». Die Tags einer
    // Karte verlassen den angezeigten Text und stehen als Reihe am Kartenfuß;
    // das Dokument bleibt unverändert. Häkchen im Untermenü «Kanban-Tafel»,
    // Wert global über den Einstellungs-Weg (Liste der Anzeige-Schalter in
    // src/shared/kanban-anzeige.js).
    //
    // **Ohne Vorgabe-Kürzel**, wie die übrigen Tafel-Befehle: Die Reihe der
    // Ansichts-Kürzel ist mit Strg+7 ausgeschöpft.
    //
    // Beschreibung aus der Katalog-Zeile «Angaben auf der Karte (Kanban)»,
    // die der Hilfe-Task der Stufe angelegt hat (4T-001909).
    id: 'kanban.toggleTagsFooter',
    defaultBindings: [],
    labelKey: 'command.kanban.toggleTagsFooter',
    descKey: 'help.feature.kanbanCardDetails',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    // Offene Tafel in der Tafel-Ansicht; außerhalb hätte das Häkchen keine
    // sichtbare Wirkung. Anders als die schreibenden Befehle auch im
    // Lese-Zustand wählbar, weil er nur die Anzeige ändert (4T-002843).
    availability: 'tafelKarte',
  },
  {
    // 4T-001903 (Epic 3E-000318): Schalter «Termine relativ anzeigen». Die
    // Termin-Abzeichen der Karten lesen sich als «heute», «morgen», «in 3
    // Tagen»; das Dokument bleibt unverändert. Zweiter Anzeige-Schalter nach
    // dem Muster von kanban.toggleTagsFooter, ohne Vorgabe-Kürzel.
    id: 'kanban.toggleRelativeDates',
    defaultBindings: [],
    labelKey: 'command.kanban.toggleRelativeDates',
    descKey: 'help.feature.kanbanCardDetails',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'tafelKarte',
  },
  {
    // 4T-001955 (Epic 3E-000319): Der Dialog «Einstellungen dieser Tafel…» —
    // je Einstellung der Tafel «wie Vorgabe» oder ein eigener Wert, geschrieben
    // in den Einstellungs-Block am Ende des Dokuments. Zugänge: Untermenü
    // «Ansicht → Kanban-Tafel», Kontextmenü des Spalten-Kopfs, Palette.
    //
    // **Ohne Vorgabe-Kürzel**, wie die übrigen Tafel-Befehle.
    //
    // Dieselbe Bedingung wie die übrigen schreibenden Tafel-Befehle: offene
    // Tafel in der Tafel-Ansicht im Bearbeitungs-Zustand (4T-002843).
    //
    // Beschreibung aus der Katalog-Zeile «Einstellungen der Tafel (Kanban)»,
    // die der Hilfe-Task der Stufe angelegt hat (4T-001960).
    id: 'kanban.boardSettings',
    defaultBindings: [],
    labelKey: 'command.kanban.boardSettings',
    descKey: 'help.feature.kanbanBoardSettings',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'tafelAenderbar',
  },
  {
    id: 'zoom.in',
    defaultBindings: ['CmdOrCtrl+Plus'],
    labelKey: 'command.zoom.in',
    descKey: 'help.shortcut.zoom',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'zoom.out',
    defaultBindings: ['CmdOrCtrl+-'],
    labelKey: 'command.zoom.out',
    descKey: 'help.shortcut.zoom',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'zoom.reset',
    defaultBindings: ['CmdOrCtrl+0'],
    labelKey: 'command.zoom.reset',
    descKey: 'help.shortcut.zoom',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'view.toggleFocusMode',
    defaultBindings: ['CmdOrCtrl+Shift+F'],
    labelKey: 'menu.view.focusMode',
    descKey: 'help.shortcut.focusMode',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'view.toggleOutline',
    defaultBindings: ['CmdOrCtrl+Shift+I'],
    labelKey: 'menu.view.outline',
    descKey: 'help.shortcut.toggleOutline',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'view.toggleOutgoingLinks',
    defaultBindings: ['CmdOrCtrl+Shift+O'],
    labelKey: 'menu.view.outgoingLinks',
    descKey: 'help.shortcut.toggleOutgoingLinks',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'view.toggleBacklinks',
    defaultBindings: ['CmdOrCtrl+Shift+B'],
    labelKey: 'menu.view.backlinks',
    descKey: 'help.shortcut.toggleBacklinks',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000341 (Epic 3E-000061): Unterseiten-Sektion toggeln. Ohne Default-
  // Binding (Menue-Weg; Kuerzel ueber die Einstellungen belegbar).
  {
    id: 'view.toggleSubpages',
    defaultBindings: [],
    labelKey: 'menu.view.subpages',
    descKey: 'help.shortcut.toggleSubpages',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000456 (Epic 3E-000084): Datei-Graph-Sektion toggeln. Ohne Default-
  // Binding (Menue-Weg; Kuerzel ueber die Einstellungen belegbar).
  {
    id: 'view.toggleGraphPanel',
    defaultBindings: [],
    labelKey: 'menu.view.fileGraph',
    descKey: 'help.shortcut.toggleFileGraph',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000527 (Epic 3E-000095): Erinnerungs-Sektion toggeln. Ohne Default-
  // Binding (Menue-/Statusbar-Weg; Kuerzel ueber die Einstellungen belegbar).
  {
    id: 'view.toggleReminders',
    defaultBindings: [],
    labelKey: 'menu.view.reminders',
    descKey: 'help.shortcut.toggleReminders',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000567 (Epic 3E-000104): Bereichs- und Kalender-Panel toggeln — Zugangs-
  // Symmetrie aller Sidebar-Panels (Panel-Untermenue, Palette, belegbares
  // Kuerzel). Ohne Default-Binding.
  {
    id: 'view.toggleAreaPanel',
    defaultBindings: [],
    labelKey: 'areaPanel.title',
    descKey: 'help.shortcut.toggleAreaPanel',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000844 (Epic 3E-000147): Inhaltsverzeichnis des Buches toggeln (Muster
  // view.toggleAreaPanel, ohne Default-Binding). Die ID folgt dem
  // Bestandsmuster aller Panel-Toggles: ein Bindestrich im Namensraum waere
  // gegen die ID-Invariante der Registry (siehe Kopf-Kommentar und
  // test/unit/commands.test.js).
  {
    id: 'view.toggleBookPanel',
    defaultBindings: [],
    labelKey: 'bookPanel.title',
    descKey: 'help.shortcut.toggleBookPanel',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'view.toggleCalendarPanel',
    defaultBindings: [],
    labelKey: 'calendar.title',
    descKey: 'help.shortcut.toggleCalendarPanel',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000372 (Epic 3E-000069): Uhr-Panel toggeln. Ohne Default-Binding
  // (Menue-/Statusbar-Weg; Kuerzel ueber die Einstellungen belegbar) —
  // Muster der uebrigen Panel-Toggles.
  {
    id: 'view.toggleClock',
    defaultBindings: [],
    labelKey: 'clock.panel.title',
    descKey: 'help.shortcut.toggleClock',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000697 (Epic 3E-000141): linke bzw. rechte Sidebar-Spalte der aktiven
  // Editor-Spalte als Ganzes ein-/ausklappen. Ohne Default-Binding (Menü-
  // und Palette-Weg; Kürzel über die Einstellungen belegbar), Muster
  // view.toggleAreaPanel. descKey-Beschreibung und der Funktions-Katalog-
  // Eintrag entstehen im Hilfe- und Handbuch-Task 4T-000699.
  {
    id: 'view.toggleSidebarLeft',
    defaultBindings: [],
    labelKey: 'menu.view.collapseSidebarLeft',
    descKey: 'help.shortcut.toggleSidebarLeft',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'view.toggleSidebarRight',
    defaultBindings: [],
    labelKey: 'menu.view.collapseSidebarRight',
    descKey: 'help.shortcut.toggleSidebarRight',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'file.bookmarkAdd',
    defaultBindings: ['CmdOrCtrl+D'],
    labelKey: 'menu.file.bookmarks.add',
    descKey: 'help.shortcut.addBookmark',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'anyTab',
  },
  {
    id: 'view.toggleBookmarks',
    defaultBindings: ['CmdOrCtrl+Shift+L'],
    labelKey: 'menu.view.bookmarks',
    descKey: 'help.shortcut.toggleBookmarks',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // Kategorie editing analog zum Feature-Eintrag help.feature.properties
  // (Frontmatter-Pflege ist Bearbeitungs-Funktionalitaet).
  {
    id: 'view.toggleProperties',
    defaultBindings: ['CmdOrCtrl+;'],
    labelKey: 'menu.view.properties',
    descKey: 'help.shortcut.toggleProperties',
    categoryKey: 'help.group.editing',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-001174 (Epic 3E-000220, E5): Feld-Formular des Dokuments. Ohne
  // Default-Binding (Wege sind Palette und Reiter-Kontextmenue), ohne
  // Menue-Eintrag (Struktur-Pruefschritt vom 2026-08-21: kein neuer Block),
  // am Gate der Erweiterung `property-profiles`.
  {
    id: 'view.openFieldForm',
    defaultBindings: [],
    labelKey: 'command.view.openFieldForm',
    descKey: 'help.shortcut.openFieldForm',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000359 (Epic 3E-000066): Notizen-Sidebar-Sektion toggeln. Ohne Default-
  // Binding (Menue-Weg; Kuerzel ueber die Einstellungen belegbar, wie Unterseiten).
  {
    id: 'view.toggleNotes',
    defaultBindings: [],
    labelKey: 'menu.view.notes',
    descKey: 'help.shortcut.toggleNotes',
    categoryKey: 'help.group.editing',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000759 (Epic 3E-000142): Suchergebnis-Panel toggeln. Ohne Default-Binding
  // (Menue-Weg; Kuerzel ueber die Einstellungen belegbar, Muster Notizen).
  {
    id: 'view.toggleSearchResults',
    defaultBindings: [],
    labelKey: 'menu.view.searchResults',
    descKey: 'help.shortcut.toggleSearchResults',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-001769 (Epic 3E-000290): Karten-Liste der Canvas-Flaeche toggeln. Ohne
  // Default-Kuerzel wie jeder andere Panel-Toggle des Bestands (nachgesehen am
  // 2026-09-15: kein einziger traegt eines) — der Weg fuehrt ueber Knopf, Menue
  // und Palette, belegbar bleibt er ueber die Einstellungen.
  //
  // **Verfuegbarkeit 'immer'**, wie bei allen Panel-Toggles: Das Panel muss sich
  // auch dann oeffnen lassen, wenn das Dokument keine Flaeche traegt — es zeigt
  // dann seinen Hinweis (AK7). Die Bindung an die Flaeche traegt allein das
  // Erweiterungs-Gate der Zeile in panel-access.js.
  //
  // **Der Beschriftungs-Schluessel ist der Panel-Titel** (Muster
  // view.toggleBookPanel): Eine zweite Uebersetzung desselben Wortes waere
  // doppelt gepflegter Text. Der descKey zeigte zunaechst auf die Katalog-Zeile
  // der Canvas; seit 4T-001772 traegt die Liste ihre eigene Zeile
  // help.feature.canvasList samt Matrix-Eintrag, und der Schluessel folgt ihr.
  {
    id: 'view.toggleCanvasList',
    defaultBindings: [],
    labelKey: 'canvas.liste.titel',
    descKey: 'help.feature.canvasList',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000364 (Epic 3E-000067): Block-Eigenschaften-Sidebar-Sektion toggeln. Ohne
  // Default-Binding (Menue-Weg; Kuerzel ueber die Einstellungen belegbar).
  {
    id: 'view.toggleBlockProps',
    defaultBindings: [],
    labelKey: 'menu.view.blockProps',
    descKey: 'help.shortcut.toggleBlockProps',
    categoryKey: 'help.group.editing',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'view.toggleTags',
    defaultBindings: ['CmdOrCtrl+Shift+T'],
    labelKey: 'menu.view.tags',
    descKey: 'help.shortcut.toggleTags',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-000624 (Epic 3E-000119): benannte Sidebar-Varianten. Speichern friert
  // Anordnung und Panel-Sichtbarkeit ein, Anwenden waehlt ueber ein
  // Listen-Popup; beide ohne Default-Binding, per Settings belegbar.
  {
    id: 'sidebar.saveVariant',
    defaultBindings: [],
    labelKey: 'menu.view.sidebarLayoutSave',
    descKey: 'help.shortcut.saveSidebarVariant',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'sidebar.applyVariant',
    defaultBindings: [],
    labelKey: 'command.applySidebarVariant',
    descKey: 'help.shortcut.applySidebarVariant',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'editor.fold',
    defaultBindings: ['CmdOrCtrl+Shift+['],
    labelKey: 'command.editor.fold',
    descKey: 'help.shortcut.foldRegion',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'editor.unfold',
    defaultBindings: ['CmdOrCtrl+Shift+]'],
    labelKey: 'command.editor.unfold',
    descKey: 'help.shortcut.unfoldRegion',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'editor.foldAll',
    defaultBindings: ['CmdOrCtrl+Alt+['],
    labelKey: 'command.editor.foldAll',
    descKey: 'help.shortcut.foldAll',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'editor.unfoldAll',
    defaultBindings: ['CmdOrCtrl+Alt+]'],
    labelKey: 'command.editor.unfoldAll',
    descKey: 'help.shortcut.foldAll',
    categoryKey: 'help.group.view',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-000378 (Epic 3E-000071): Zeichen-Format- und Link-Kommandos. editorScoped
  // (wirken als CodeMirror-Keymap im Editor), ohne Menüleisten-Eintrag —
  // Zugang über Editor-Kontextmenü und Hotkey. Nur Fett/Kursiv tragen ein
  // Default-Binding (Strg+B/Strg+I, gegen die Registry als frei verifiziert);
  // die übrigen sind über die Einstellungen belegbar.
  {
    id: 'format.bold',
    defaultBindings: ['CmdOrCtrl+B'],
    labelKey: 'command.format.bold',
    descKey: 'help.shortcut.formatBold',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'format.italic',
    defaultBindings: ['CmdOrCtrl+I'],
    labelKey: 'command.format.italic',
    descKey: 'help.shortcut.formatItalic',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'format.strikethrough',
    defaultBindings: [],
    labelKey: 'command.format.strikethrough',
    descKey: 'help.shortcut.formatStrikethrough',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'format.highlight',
    defaultBindings: [],
    labelKey: 'command.format.highlight',
    descKey: 'help.shortcut.formatHighlight',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'format.code',
    defaultBindings: [],
    labelKey: 'command.format.code',
    descKey: 'help.shortcut.formatCode',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'format.math',
    defaultBindings: [],
    labelKey: 'command.format.math',
    descKey: 'help.shortcut.formatMath',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-003196: `format.comment` ist die sichtbare Anmerkung von Critic Markup
  // und hängt an deren Erweiterung; Kennung und Wirkung bleiben, damit ein
  // eigenes Tastenkürzel weiter die Anmerkung trifft. Der private Kommentar ist
  // `format.privateComment`, bewusst ohne Standard-Kürzel.
  {
    id: 'format.comment',
    defaultBindings: [],
    labelKey: 'command.format.comment',
    descKey: 'help.shortcut.formatComment',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'format.privateComment',
    defaultBindings: [],
    labelKey: 'command.format.privateComment',
    descKey: 'help.shortcut.formatPrivateComment',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'format.clear',
    defaultBindings: [],
    labelKey: 'command.format.clear',
    descKey: 'help.shortcut.formatClear',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'link.insertWiki',
    defaultBindings: [],
    labelKey: 'command.link.insertWiki',
    descKey: 'help.shortcut.linkWiki',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'link.insertExternal',
    defaultBindings: [],
    labelKey: 'command.link.insertExternal',
    descKey: 'help.shortcut.linkExternal',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-000379 (Epic 3E-000071): Absatz- und Einfüge-Kommandos. editorScoped, ohne
  // Menüleisten-Eintrag und ohne Default-Binding (über die Einstellungen
  // belegbar); Zugang über das Editor-Kontextmenü.
  {
    id: 'paragraph.bulletList',
    defaultBindings: [],
    labelKey: 'command.paragraph.bulletList',
    descKey: 'help.shortcut.paragraphBulletList',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'paragraph.orderedList',
    defaultBindings: [],
    labelKey: 'command.paragraph.orderedList',
    descKey: 'help.shortcut.paragraphOrderedList',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'paragraph.taskList',
    defaultBindings: [],
    labelKey: 'command.paragraph.taskList',
    descKey: 'help.shortcut.paragraphTaskList',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-000599 (Epic 3E-000112): Listenpunkt samt Unterpunkten verschieben.
  // Alt+Pfeil ist gegen Registry und FIXED_BINDINGS als frei verifiziert.
  // Der defaultKeymap bindet dieselbe Kombination auf moveLineUp/-Down; das
  // commandKeymap-Compartment steht davor und gewinnt, und der Handler faellt
  // ausserhalb von Listen bewusst an die Standard-Belegung durch (ein
  // Kuerzel, kontextabhaengige Wirkung). Beide Kommandos teilen sich einen
  // descKey und stehen damit in einer Zeile der Kuerzel-Seite.
  {
    id: 'list.moveUp',
    defaultBindings: ['Alt+Up'],
    labelKey: 'command.list.moveUp',
    descKey: 'help.shortcut.listMove',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'list.moveDown',
    defaultBindings: ['Alt+Down'],
    labelKey: 'command.list.moveDown',
    descKey: 'help.shortcut.listMove',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-000600 (Epic 3E-000112): Listenpunkt samt Unterpunkten auswaehlen.
  // Bewusst ohne Default-Kuerzel (Kommando-Palette; Kuerzel belegbar).
  {
    id: 'list.selectSubtree',
    defaultBindings: [],
    labelKey: 'command.list.selectSubtree',
    descKey: 'help.shortcut.listSelectSubtree',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-001716 (Epic 3E-000301): harter Zeilenumbruch im Listenpunkt (E9, E10).
  // Umschalt+Eingabe ist umbelegbare Vorgabe; die Sperr-Regel lässt sie als
  // benannte Ausnahme zu (command-bindings.js, isBindingCapturable).
  {
    id: 'list.lineBreak',
    defaultBindings: ['Shift+Enter'],
    labelKey: 'command.list.lineBreak',
    descKey: 'help.shortcut.listLineBreak',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'paragraph.heading1',
    defaultBindings: [],
    labelKey: 'command.paragraph.heading1',
    descKey: 'help.shortcut.paragraphHeading1',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'paragraph.heading2',
    defaultBindings: [],
    labelKey: 'command.paragraph.heading2',
    descKey: 'help.shortcut.paragraphHeading2',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'paragraph.heading3',
    defaultBindings: [],
    labelKey: 'command.paragraph.heading3',
    descKey: 'help.shortcut.paragraphHeading3',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'paragraph.heading4',
    defaultBindings: [],
    labelKey: 'command.paragraph.heading4',
    descKey: 'help.shortcut.paragraphHeading4',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'paragraph.heading5',
    defaultBindings: [],
    labelKey: 'command.paragraph.heading5',
    descKey: 'help.shortcut.paragraphHeading5',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'paragraph.heading6',
    defaultBindings: [],
    labelKey: 'command.paragraph.heading6',
    descKey: 'help.shortcut.paragraphHeading6',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'paragraph.noHeading',
    defaultBindings: [],
    labelKey: 'command.paragraph.noHeading',
    descKey: 'help.shortcut.paragraphNoHeading',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'paragraph.quote',
    defaultBindings: [],
    labelKey: 'command.paragraph.quote',
    descKey: 'help.shortcut.paragraphQuote',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'insert.footnote',
    defaultBindings: [],
    labelKey: 'command.insert.footnote',
    descKey: 'help.shortcut.insertFootnote',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-002554 (Epic 3E-000389): Zwischenablage unverändert einfügen. Kern, ohne
  // Vorbelegung, weil Strg+Umschalt+V fest verdrahtet ist.
  {
    id: 'edit.pastePlain',
    defaultBindings: [],
    labelKey: 'command.edit.pastePlain',
    descKey: 'help.shortcut.pastePlain',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-002554: Tabulator- oder Semikolon-Text aus der Zwischenablage als Tabelle,
  // auch ohne Tabellen-Form. Teil der Erweiterung table-tools; bewusst nicht im
  // Namensraum table.*, der die Operationen IN einer Tabelle trägt (Bedingung
  // «tabelle»), weil das Kommando gerade außerhalb einer Tabelle wirkt.
  {
    id: 'edit.pasteAsTable',
    defaultBindings: [],
    labelKey: 'command.edit.pasteAsTable',
    descKey: 'help.shortcut.pasteAsTable',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'insert.table',
    defaultBindings: [],
    labelKey: 'command.insert.table',
    descKey: 'help.shortcut.insertTable',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-001309 (Epic 3E-000235): Einfuege-Geruest der Perspective-Tabelle. Haengt an
  // der Erweiterung perspective-table und verschwindet mit ihr aus Leiste,
  // Palette und Kontextmenue (commands-Liste der Erweiterung).
  {
    id: 'insert.perspectiveTable',
    defaultBindings: [],
    labelKey: 'command.insert.perspectiveTable',
    descKey: 'help.shortcut.insertPerspectiveTable',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'insert.callout',
    defaultBindings: [],
    labelKey: 'command.insert.callout',
    descKey: 'help.shortcut.insertCallout',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'insert.horizontalRule',
    defaultBindings: [],
    labelKey: 'command.insert.horizontalRule',
    descKey: 'help.shortcut.insertHorizontalRule',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  {
    id: 'insert.codeBlock',
    defaultBindings: [],
    labelKey: 'command.insert.codeBlock',
    descKey: 'help.shortcut.insertCodeBlock',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-001682 (Epic 3E-000287): leere Canvas-Flaeche an der Schreibmarke. Der
  // Weg zur ERSTEN Flaeche eines Dokuments; ohne ihn muesste der Anwender den
  // Quelltext der Fence abtippen. Ohne Vorgabe-Kuerzel und ohne Menue-Eintrag
  // wie alle uebrigen Einfuege-Kommandos des Bestands (Wege sind Palette und
  // Kontextmenue); ob ein Menue-Zugang hinzukommt, beantwortet der
  // Struktur-Pruefschritt des Epics. Beschreibung aus dem Katalog-Eintrag der
  // Canvas, Muster canvas.addCard: eine zweite Katalog-Zeile fuer dieselbe
  // Funktion waere doppelt gepflegter Text. Die Bindung an das Gate der
  // Erweiterung `canvas` folgt in 4T-001656.
  {
    id: 'insert.canvas',
    defaultBindings: [],
    labelKey: 'command.insert.canvas',
    descKey: 'help.feature.canvas',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    // 4T-001697: wie jedes editorScoped-Kommando die Editor-Bedingung.
    availability: 'editor',
  },
  // 4T-002513 (Epic 3E-000402): Gerüst eines Dashboards an der Schreibmarke,
  // eine Zeile mit einer Kennzahl-Kachel (Story 4S-001182, AK7). Der einzige
  // Weg zum Block in der ersten Stufe; Muster insert.canvas: ohne Vorgabe-Kürzel
  // und ohne Menü-Eintrag (Wege sind Palette und Kontextmenü, die Anwendung
  // führt kein Menü «Einfügen»), Beschreibung aus dem Katalog-Eintrag. Hängt
  // an der Erweiterung `dashboard`.
  {
    id: 'insert.dashboard',
    defaultBindings: [],
    labelKey: 'command.insert.dashboard',
    descKey: 'help.feature.dashboard',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-002558 (Epic 3E-000390): Inhaltsverzeichnis-Block an der Schreibmarke,
  // Muster insert.canvas; an die Erweiterung toc-block gebunden.
  {
    id: 'insert.toc',
    defaultBindings: [],
    labelKey: 'command.insert.toc',
    descKey: 'help.feature.tocBlock',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-002617 (Epic 3E-000391): Auswahl der Mermaid-Gerüste und -Bausteine an
  // der Schreibmarke; an die Erweiterung mermaid gebunden.
  {
    id: 'insert.mermaid',
    defaultBindings: [],
    labelKey: 'command.insert.mermaid',
    descKey: 'help.feature.mermaidBuildingBlocks',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'editor',
  },
  // 4T-002024 (Epic 3E-000192): Diagramm zu der Datentabelle einfügen, in der
  // die Schreibmarke steht oder die angeklickt ist, und das ausgewählte
  // Diagramm bearbeiten. Beide öffnen denselben Dialog. Global statt
  // editor-gebunden (Vorbild edit.insertTemplate): Die Ausführung liegt in
  // der Kommando-Tabelle des Anzeige-Prozesses, weil sie auch aus der
  // gerenderten Hälfte der geteilten Ansicht und aus dem Menü der Anwendung
  // kommt, wo keine Tastenbelegung des Editors greift. Mit Menü-Eintrag:
  // Die Anforderung verlangt den Zugang an drei Orten (Kontextmenü, Menü der
  // Anwendung, Kommando-Palette); der Ort im Menü ist ein Vorschlag für den
  // Struktur-Prüfschritt. Ohne Vorgabe-Kürzel wie die übrigen
  // Einfüge-Kommandos. Beide hängen an der Erweiterung perspective-chart.
  {
    id: 'chart.insert',
    defaultBindings: [],
    labelKey: 'command.chart.insert',
    descKey: 'help.shortcut.chartInsert',
    categoryKey: 'help.group.editing',
    menu: true,
    editorScoped: false,
    availability: 'datentabelleAenderbar',
  },
  {
    id: 'chart.edit',
    defaultBindings: [],
    labelKey: 'command.chart.edit',
    descKey: 'help.shortcut.chartEdit',
    categoryKey: 'help.group.editing',
    menu: true,
    editorScoped: false,
    availability: 'diagrammAenderbar',
  },
  // 4T-002639 (Epic 3E-000268, F10 A, F11 A): die Datentabelle an der
  // Schreibmarke als CSV-Datei ausgeben. Wirksam mit jedem Datei-Reiter;
  // außerhalb einer Datentabelle meldet es das, statt zu verschwinden. Ohne
  // Menü-Eintrag und ohne Vorgabe-Kürzel; an der Erweiterung
  // perspective-datatable, nicht an «Datenbank».
  {
    id: 'datatable.exportCsv',
    defaultBindings: [],
    labelKey: 'command.datatable.exportCsv',
    descKey: 'help.shortcut.datatableExportCsv',
    categoryKey: 'help.group.file',
    menu: false,
    editorScoped: false,
    availability: 'fileTab',
  },
  // 4T-000590 (Epic 3E-000109): Tabellen-Operationen des Kontextmenü-Untermenüs
  // „Tabelle" (Erweiterung table-tools). Ein Kommando-Satz für beide
  // Tabellenarten (Pipe-Tabelle und Perspective Table); die Ausführung
  // erkennt die Tabellenart am Cursor-Kontext. Ohne Standard-Kürzel,
  // über Palette und Kontextmenü erreichbar, mit Kürzeln belegbar.
  {
    id: 'table.alignLeft',
    defaultBindings: [],
    labelKey: 'command.table.alignLeft',
    descKey: 'help.shortcut.tableAlignLeft',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.alignCenter',
    defaultBindings: [],
    labelKey: 'command.table.alignCenter',
    descKey: 'help.shortcut.tableAlignCenter',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.alignRight',
    defaultBindings: [],
    labelKey: 'command.table.alignRight',
    descKey: 'help.shortcut.tableAlignRight',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.rowUp',
    defaultBindings: [],
    labelKey: 'command.table.rowUp',
    descKey: 'help.shortcut.tableRowUp',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.rowDown',
    defaultBindings: [],
    labelKey: 'command.table.rowDown',
    descKey: 'help.shortcut.tableRowDown',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.rowInsert',
    defaultBindings: [],
    labelKey: 'command.table.rowInsert',
    descKey: 'help.shortcut.tableRowInsert',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.rowDelete',
    defaultBindings: [],
    labelKey: 'command.table.rowDelete',
    descKey: 'help.shortcut.tableRowDelete',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.colLeft',
    defaultBindings: [],
    labelKey: 'command.table.colLeft',
    descKey: 'help.shortcut.tableColLeft',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.colRight',
    defaultBindings: [],
    labelKey: 'command.table.colRight',
    descKey: 'help.shortcut.tableColRight',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.colInsert',
    defaultBindings: [],
    labelKey: 'command.table.colInsert',
    descKey: 'help.shortcut.tableColInsert',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.colDelete',
    defaultBindings: [],
    labelKey: 'command.table.colDelete',
    descKey: 'help.shortcut.tableColDelete',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'table.transpose',
    defaultBindings: [],
    labelKey: 'command.table.transpose',
    descKey: 'help.shortcut.tableTranspose',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: true,
    availability: 'tabelle',
  },
  {
    id: 'tab.next',
    defaultBindings: ['CmdOrCtrl+Tab'],
    labelKey: 'command.tab.next',
    descKey: 'help.shortcut.switchTab',
    categoryKey: 'help.group.navigation',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'tab.prev',
    defaultBindings: ['CmdOrCtrl+Shift+Tab'],
    labelKey: 'command.tab.prev',
    descKey: 'help.shortcut.switchTab',
    categoryKey: 'help.group.navigation',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'tab.moveRight',
    defaultBindings: ['CmdOrCtrl+Alt+Right'],
    labelKey: 'command.tab.moveRight',
    descKey: 'help.shortcut.moveTab',
    categoryKey: 'help.group.navigation',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'tab.moveLeft',
    defaultBindings: ['CmdOrCtrl+Alt+Left'],
    labelKey: 'command.tab.moveLeft',
    descKey: 'help.shortcut.moveTab',
    categoryKey: 'help.group.navigation',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  // 4T-002642 (Epic 3E-000397, V12): «Zurück» und «Vor» zwischen besuchten
  // Orten des Fensters. Alt+Pfeil hat der Editor dafür abgegeben (editor.js).
  {
    id: 'nav.back',
    defaultBindings: ['Alt+Left'],
    labelKey: 'command.nav.back',
    descKey: 'help.shortcut.navBack',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'navZurueck',
  },
  {
    id: 'nav.forward',
    defaultBindings: ['Alt+Right'],
    labelKey: 'command.nav.forward',
    descKey: 'help.shortcut.navForward',
    categoryKey: 'help.group.navigation',
    menu: true,
    editorScoped: false,
    availability: 'navVor',
  },
  {
    id: 'search.open',
    defaultBindings: ['CmdOrCtrl+F'],
    labelKey: 'command.search.open',
    descKey: 'help.shortcut.openSearch',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'search.openReplace',
    defaultBindings: ['CmdOrCtrl+H'],
    labelKey: 'command.search.openReplace',
    descKey: 'help.shortcut.searchReplace',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'search.next',
    defaultBindings: ['F3'],
    labelKey: 'command.search.next',
    descKey: 'help.shortcut.searchNav',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'search.prev',
    defaultBindings: ['Shift+F3'],
    labelKey: 'command.search.prev',
    descKey: 'help.shortcut.searchNav',
    categoryKey: 'help.group.editing',
    menu: false,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'help.open',
    defaultBindings: ['F1'],
    labelKey: 'menu.help.help',
    descKey: 'help.shortcut.openHelp',
    categoryKey: 'help.group.general',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    // 4T-000644 (Epic 3E-000127): geführte Produkt-Tour. Bewusst ohne
    // Default-Kürzel — ein einmalig gelaufener Einführungs-Ablauf rechtfertigt
    // keine belegte Taste; über die Kürzel-Einstellungen bleibt er bindbar.
    id: 'help.tour',
    defaultBindings: [],
    labelKey: 'menu.help.tour',
    descKey: 'help.shortcut.openTour',
    categoryKey: 'help.group.general',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    // 4T-000480 (Epic 3E-000089): Kommando-Palette. CmdOrCtrl+K ist am Bestand
    // konfliktfrei (Registry, FIXED_BINDINGS und CodeMirror-defaultKeymap
    // auf Windows; CmdOrCtrl+Shift+P gehoert dem PDF-Export).
    //
    // 4T-001501 — RICHTIGSTELLUNG und RESERVIERUNG zu CmdOrCtrl+P: Hier stand
    // bis 2026-09-06, CodeMirror greife es im Edit-Modus. Das trifft nicht zu
    // ('Ctrl-p' steht allein im emacsStyleKeymap, das der standardKeymap nur
    // als mac:-Variante uebernimmt — index.cjs:1741, dasselbe Argument wie bei
    // K oben; Herleitung in 4T-001498). Frei, aber nicht zu haben: Der Product
    // Owner hat P am 2026-09-06 dem Drucken vorbehalten (3E-000177).
    id: 'app.commandPalette',
    defaultBindings: ['CmdOrCtrl+K'],
    labelKey: 'menu.view.commandPalette',
    descKey: 'help.shortcut.commandPalette',
    categoryKey: 'help.group.general',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  // Menue-Kommandos ohne Default-Binding (Entscheidungspunkt 4 aus
  // 4T-000207): in der Settings-UI bindbar. 4T-000890 (Epic 3E-000168, Befund
  // L-08): die vier bis dahin beschreibungslosen Eintraege tragen jetzt
  // ebenfalls einen descKey — sonst blieben sie auf der generierten
  // Handbuch-Seite auch dann unsichtbar, wenn der Nutzer ihnen ein Kuerzel
  // zuweist (die Seite listet nur Kommandos mit descKey UND Binding).
  {
    id: 'file.toggleAutoSave',
    defaultBindings: [],
    labelKey: 'menu.file.autoSave',
    descKey: 'help.shortcut.toggleAutoSave',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'app.toggleRestoreSession',
    defaultBindings: [],
    labelKey: 'menu.help.restoreSession',
    descKey: 'help.shortcut.toggleRestoreSession',
    categoryKey: 'help.group.file',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
  {
    id: 'view.toggleScrollSync',
    defaultBindings: [],
    labelKey: 'menu.view.scrollSync',
    descKey: 'help.shortcut.toggleScrollSync',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'anyTab',
  },
  {
    id: 'view.toggleFoldGutter',
    defaultBindings: [],
    labelKey: 'menu.view.foldGutter',
    descKey: 'help.shortcut.toggleFoldGutter',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'sourceToggle',
  },
  {
    id: 'view.toggleLineNumbers',
    defaultBindings: [],
    labelKey: 'menu.view.lineNumbers',
    descKey: 'help.shortcut.toggleLineNumbers',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'sourceToggle',
  },
  {
    id: 'view.toggleWordWrap',
    defaultBindings: [],
    labelKey: 'menu.view.wordWrap',
    descKey: 'help.shortcut.toggleWordWrap',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'sourceToggle',
  },
  {
    id: 'view.toggleTypewriterScroll',
    defaultBindings: [],
    labelKey: 'menu.view.typewriterScroll',
    descKey: 'help.shortcut.toggleTypewriterScroll',
    categoryKey: 'help.group.view',
    menu: true,
    editorScoped: false,
    availability: 'immer',
  },
];

// --- Dynamische Kommandos (4T-000299, Epic 3E-000053) ---------------------------------
// Externe Erweiterungen registrieren Kommandos zur Laufzeit (Host in
// extension-host.js). Die Eintraege wandern in DIESELBE COMMANDS-Liste —
// Dispatcher-Map, Editor-Keymap, Tastenkuerzel-Editor und mergeBindings
// iterieren die Liste live und ziehen ohne Sonderpfad nach. Konventionen:
// IDs im Namensraum 'ext.<erweiterungs-id>.<name>' (kollisionsfrei zu den
// eingebauten Namespaces), kein Menue-Eintrag (menu:false, das Menue baut
// der Main aus seiner eigenen Registry-Instanz), descKey null (die
// generierte Tastenkuerzel-Seite listet nur eingebaute Kommandos; die
// Kuerzel externer Erweiterungen verwaltet der Tastenkuerzel-Editor).
// Handler-Zuordnung bleibt Renderer-Sache (commandHandlers in app-init).
// 4T-000522 (Epic 3E-000094): zweiter dynamischer Namensraum 'macro.<id>' fuer
// die Makros der Kommando-Platzierung (Registrierung in macros.js) — der
// Registrierungs-Kniff macht Makros ohne Sonderpfad kuerzel-, paletten-
// und platzierbar.
// 4T-002349 (Epic 3E-000184): dritter Namensraum 'workflow.<Pfad-Kennung>' fuer
// die Workflows des Workflow-Ordners (Registrierung in workflows/workflow-commands.js);
// die Liste steht in der Zeile, weil die Datei auf ihrem eingefrorenen Wert steht.
function registerDynamicCommand(def) {
  if (!def || typeof def.id !== 'string') return false;
  if (!['ext.', 'macro.', 'workflow.'].some((p) => def.id.startsWith(p))) return false;
  if (typeof def.labelKey !== 'string' || def.labelKey === '') return false;
  const defaults = Array.isArray(def.defaultBindings)
    ? def.defaultBindings.filter((b) => typeof b === 'string' && normalizeBinding(b) !== null)
    : [];
  unregisterDynamicCommand(def.id);
  COMMANDS.push({
    id: def.id,
    defaultBindings: defaults.slice(0, 1),
    labelKey: def.labelKey,
    descKey: null,
    categoryKey: 'help.group.general',
    menu: false,
    editorScoped: false,
    // 4T-001635: Auch ein zur Laufzeit registriertes Kommando traegt das
    // Pflichtfeld. 'immer' ist hier nicht Verlegenheit, sondern der heutige
    // Stand: Ein dynamisches Kommando steht in keiner Kontext-Menge der
    // Palette und ist damit schon jetzt unbedingt verfuegbar; seinen Kontext
    // kennt allein sein Handler. Der Waechter misst den deklarativen Bestand
    // und sieht diese Eintraege nicht — sie entstehen erst im laufenden
    // Programm.
    availability: 'immer',
    dynamic: true,
  });
  return true;
}

function unregisterDynamicCommand(id) {
  const idx = COMMANDS.findIndex((c) => c.id === id && c.dynamic === true);
  if (idx >= 0) COMMANDS.splice(idx, 1);
  return idx >= 0;
}

// --- Merge-Logik ----------------------------------------------------------------
// Effektive Bindings = Registry-Defaults ueberlagert mit User-Overrides
// ({ [commandId]: acceleratorString }; leerer String = entbunden).
// Unbekannte Kommando-IDs und Nicht-String-Werte im Store werden ignoriert.
function mergeBindings(overrides) {
  const src =
    overrides && typeof overrides === 'object' && !Array.isArray(overrides) ? overrides : {};
  const result = {};
  for (const cmd of COMMANDS) {
    const ov = Object.prototype.hasOwnProperty.call(src, cmd.id) ? src[cmd.id] : undefined;
    if (typeof ov === 'string') {
      result[cmd.id] = ov === '' ? [] : [ov];
    } else {
      result[cmd.id] = cmd.defaultBindings.slice();
    }
  }
  return result;
}

// 4T-001637 (Epic 3E-000295): Der Bedingungs-Name eines Kommandos, ueber die
// live mutierte COMMANDS-Liste und damit auch fuer dynamisch registrierte
// Kommandos. Eine unbekannte Kennung liefert null; die Auswertung in
// command-availability.js behandelt das wie einen unbekannten Namen (Ergebnis
// verfuegbar, Begruendung dort bei isAvailable). Die Menue-Factory braucht
// diesen Zugriff, weil ihre Eintraege nur die Kommando-Kennung kennen.
function commandAvailability(commandId) {
  const cmd = COMMANDS.find((c) => c.id === commandId);
  return cmd ? cmd.availability : null;
}

// Fuer die Menue-Factory: { [commandId]: acceleratorString } fuer alle
// Menue-Kommandos; leerer String = Eintrag ohne Accelerator.
function effectiveMenuAccelerators(overrides) {
  const merged = mergeBindings(overrides);
  const out = {};
  for (const cmd of COMMANDS) {
    if (!cmd.menu) continue;
    const bindings = merged[cmd.id];
    out[cmd.id] = bindings.length > 0 ? bindings[0] : '';
  }
  return out;
}

// --- Konflikt-Erkennung (4T-000208) -------------------------------------------------
// Beide Funktionen laufen über die live mutierte COMMANDS-Liste und bleiben
// deshalb hier; die fixen Bindings selbst und die Capture-Regel
// (isBindingCapturable) liegen in command-bindings.js.
//
// Prueft eine Ziel-Kombination gegen den Draft-Stand aller anderen
// Kommandos (effektive Bindings, { commandId: bindingString }) und die
// fixen Bindings. Liefert null (frei), { type: 'fixed', descKey } oder
// { type: 'command', commandId }; Selbst-Zuweisung ist kein Konflikt.
function findBindingConflict(draft, commandId, binding) {
  const normalized = normalizeBinding(binding);
  if (!normalized) return null;
  for (const fixed of FIXED_BINDINGS) {
    if (normalizeBinding(fixed.binding) === normalized) {
      return { type: 'fixed', descKey: fixed.descKey };
    }
  }
  const src = draft && typeof draft === 'object' ? draft : {};
  for (const cmd of COMMANDS) {
    if (cmd.id === commandId) continue;
    const other = src[cmd.id];
    if (typeof other === 'string' && other !== '' && normalizeBinding(other) === normalized) {
      return { type: 'command', commandId: cmd.id };
    }
  }
  return null;
}

// 4T-000211 (Hotfix 0.28.1): Findet doppelt vergebene Bindings in einem
// Draft ({ commandId: bindingString }). Liefert Konflikt-Gruppen
// [{ binding: <normalisiert>, commandIds: [...] }]; leeres Array =
// konsistent. Entbundene Kommandos ('') und unbekannte IDs zaehlen nicht;
// verglichen wird normalisiert (Schreibweisen-unabhaengig). Dient als
// Apply-Sicherheitsnetz der Settings-UI, nachdem der Einzel-Reset einen
// Weg in den Duplikat-Zustand offen gelassen hatte.
function findDuplicateBindings(draft) {
  const src = draft && typeof draft === 'object' && !Array.isArray(draft) ? draft : {};
  const byBinding = new Map();
  for (const cmd of COMMANDS) {
    const value = src[cmd.id];
    if (typeof value !== 'string' || value === '') continue;
    const normalized = normalizeBinding(value);
    if (!normalized) continue;
    if (!byBinding.has(normalized)) byBinding.set(normalized, []);
    byBinding.get(normalized).push(cmd.id);
  }
  const duplicates = [];
  for (const [binding, commandIds] of byBinding) {
    if (commandIds.length > 1) duplicates.push({ binding, commandIds });
  }
  return duplicates;
}

module.exports = {
  COMMANDS,
  COMMAND_CATEGORIES,
  registerDynamicCommand,
  unregisterDynamicCommand,
  mergeBindings,
  commandAvailability,
  effectiveMenuAccelerators,
  findBindingConflict,
  findDuplicateBindings,
};
