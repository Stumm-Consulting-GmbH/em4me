// 4T-000213 (Epic 3E-000042): Seiten-Registry des Handbuchs.
//
// CJS wie src/shared/commands/commands.js, damit Main (Whitelist des IPC-Seiten-
// Loaders help:getManualPage) und Renderer (Tab-Titel, Navigation,
// Generator-Zuordnung) dieselbe Quelle lesen.
//
// Felder pro Eintrag:
//   id        stabile, sprachneutrale Seiten-Kennung. Bei gebuendelten
//             Seiten zugleich der Dateiname src/i18n/help/<id>.<lang>.md.
//   titleKey  i18n-Key des lokalisierten Seiten-Titels (Tab-Titel).
//   source    'bundled'   = Markdown-Datei pro Sprache unter src/i18n/help/
//             'generated' = Renderer-Generator, registriert in
//                           modules/manual.js (4T-000212).
//
// Die Array-Reihenfolge ist zugleich die Link-Reihenfolge der
// Ueberblicksseite (redaktionell dort gepflegt, hier nur Konvention).
'use strict';

const MANUAL_PAGES = [
  { id: 'overview', titleKey: 'manual.page.overview.title', source: 'bundled' },
  // 4T-001078 (Epic 3E-000194): Nutzen-Seite — Arbeitsformen und Markdown-Umfang
  // aus Anwender-Sicht. Steht unmittelbar hinter dem Überblick und vor den
  // erzeugten Seiten, weil sie die Frage «wozu» beantwortet, die den Fragen
  // «was tut Funktion X» und «wie schreibe ich Konstrukt Y» vorausgeht.
  { id: 'benefits', titleKey: 'manual.page.benefits.title', source: 'bundled' },
  // 4T-000212: generierte Seiten — Funktions-Tabelle aus HELP_FEATURE_GROUPS
  // plus Kurzname-/Zugang-Keys, Tastenkuerzel aus der Kommando-Registry
  // (Generatoren in modules/manual.js).
  { id: 'functions', titleKey: 'manual.page.functions.title', source: 'generated' },
  { id: 'shortcuts', titleKey: 'manual.page.shortcuts.title', source: 'generated' },
  // 4T-000214: Themen-Seiten (gebuendelt, eine Datei pro Sprache).
  { id: 'markdown-basics', titleKey: 'manual.page.markdownBasics.title', source: 'bundled' },
  // 4T-000380 (Epic 3E-000071): Editor-Kontextmenue (Rechtsklick) — Aufbau,
  // Selektions-Semantik, Toggle, Zustands-Haekchen, Read-only, Live-Modus.
  { id: 'context-menu', titleKey: 'manual.page.contextMenu.title', source: 'bundled' },
  // 4T-000609 (Epic 3E-000114): Format-Toolbar (Sichtbarkeit im Edit-Modus,
  // Standard-Belegung mit Zustands-Anzeige, Ueberschrift-Menue, Tabellen-
  // Raster, Ueberlauf, Belegungs-Pflege, Abgrenzung, Aus-Zustand).
  { id: 'toolbar', titleKey: 'manual.page.toolbar.title', source: 'bundled' },
  { id: 'blocks', titleKey: 'manual.page.blocks.title', source: 'bundled' },
  { id: 'inline', titleKey: 'manual.page.inline.title', source: 'bundled' },
  { id: 'tasks', titleKey: 'manual.page.tasks.title', source: 'bundled' },
  // 4T-000529 (Epic 3E-000095): Erinnerungen (⏰-Melde-Marker auf Aufgaben,
  // Benachrichtigungs- und Nachhol-Dialog, Erinnerungs-Liste; die
  // Ueberwachung laeuft nur bei laufender App mit geoeffnetem Bereich).
  { id: 'reminders', titleKey: 'manual.page.reminders.title', source: 'bundled' },
  { id: 'images', titleKey: 'manual.page.images.title', source: 'bundled' },
  // 4T-000792 (Epic 3E-000125): Anlagen (Einfuegen und Ziehen, Ablage-Ort samt
  // Einstellung, Oeffnen in der Standardanwendung). Direkt hinter „Bilder",
  // weil der haeufigste Fall ein eingefuegtes Bild ist und beide Seiten
  // aufeinander verweisen.
  { id: 'attachments', titleKey: 'manual.page.attachments.title', source: 'bundled' },
  { id: 'math-diagrams', titleKey: 'manual.page.mathDiagrams.title', source: 'bundled' },
  { id: 'linking', titleKey: 'manual.page.linking.title', source: 'bundled' },
  // 4T-000342 (Epic 3E-000061): Unterseiten (U+2215-Namens-Konvention,
  // relative Links, Anlage, Breadcrumb/Sektion, Umbenennen mit Kaskade).
  { id: 'subpages', titleKey: 'manual.page.subpages.title', source: 'bundled' },
  // 4T-001294 (Epic 3E-000224): Teilung großer Dokumente. Steht unmittelbar hinter
  // den Unterseiten, weil beide den Datei-Namen tragen und der Anwender die
  // Trennzeichen sonst verwechselt; die Seite grenzt sie ausdrücklich ab.
  { id: 'document-parts', titleKey: 'manual.page.documentParts.title', source: 'bundled' },
  // 4T-000457 (Epic 3E-000084): Graphenansicht (Bereichs-Graph-Tab und Datei-
  // Graph-Panel, Bedienung, Pfeil-Semantik, Tiefe/Richtung, Grenzen).
  { id: 'graph', titleKey: 'manual.page.graph.title', source: 'bundled' },
  { id: 'frontmatter', titleKey: 'manual.page.frontmatter.title', source: 'bundled' },
  // 4T-000451 (Epic 3E-000083): Eigenschafts-Profile (Profil-Dateien mit
  // Definitions-Format, Zuordnung/Standard-Profil, Konflikt-Regeln,
  // Wirkung in beiden Eigenschafts-Editoren, weiche Validierung).
  {
    id: 'property-profiles',
    titleKey: 'manual.page.propertyProfiles.title',
    source: 'bundled',
  },
  // 4T-000356 (Epic 3E-000065): Frontmatter-Abfrage (perspective-query-Fence,
  // boolesche Filter-Grammatik, dynamische klickbare Datei-Liste).
  { id: 'frontmatter-query', titleKey: 'manual.page.frontmatterQuery.title', source: 'bundled' },
  // 4T-002519 (Epic 3E-000402): Dashboards (Block perspective-dashboard mit
  // Filtern, Zeilen und Kacheln, Platzhalter, Kachel-Arten, Abfrage-Datei,
  // Hinweise, Ansichten, Druck und Export, Abgrenzung zur Ansicht «Dashboard»
  // der Ereignisse). Direkt hinter der Abfrage, weil jede Kachel eine Abfrage
  // ist und die Platzhalter dort beschrieben sind (Einordnungs-Vorschlag für
  // den Struktur-Prüfschritt, Entscheidung der Sitzung vom 2026-11-03).
  { id: 'dashboards', titleKey: 'manual.page.dashboards.title', source: 'bundled' },
  // 4T-000415 (Epic 3E-000078): Skript-Bloecke (perspective-script-Fence,
  // Sandbox, Vertrauensmodell, pq-API-Referenz mit Beispielen).
  { id: 'scripts', titleKey: 'manual.page.scripts.title', source: 'bundled' },
  // 4T-000429 (Epic 3E-000080): Vorlagen (Vorlagen-Ordner mit Bereichs-
  // Uebersteuerung, Anwendungs-Wege, Platzhalter-Referenz, Ordner-Regeln).
  { id: 'templates', titleKey: 'manual.page.templates.title', source: 'bundled' },
  // 4T-000437 (Epic 3E-000081): Journale (Regale und Granularitaeten, Ordner-/
  // Namens-Schemata, Kalender-Panel, Navigations-Block, Datums-Properties).
  { id: 'journals', titleKey: 'manual.page.journals.title', source: 'bundled' },
  // 4T-000892 (Epic 3E-000168, Befund L-09): Ansichten und Darstellung — die vier
  // Ansichts-Modi samt Live-Modus, die Editor-Darstellungs-Schalter, das
  // Erscheinungsbild (Theme, Fokus-Modus, Zoom, Breite, Schriften), der
  // Einstellungs-Zugang, Sprachen und Menueleiste. Direkt vor „Sidebar",
  // weil beide Seiten die Oberflaeche beschreiben und die Sidebar-Seite den
  // Panel-Teil davon uebernimmt.
  { id: 'views-display', titleKey: 'manual.page.viewsDisplay.title', source: 'bundled' },
  // 4T-001050 (Epic 3E-000151): Mindmap-Ansicht (fuenfter Ansichts-Modus, Lage der
  // Wurzel in fuenf Richtungen, Bedienung, Vorgabe je Dokument, Grenzen).
  // Direkt hinter „Ansichten und Darstellung", weil die Karte einer der
  // Ansichts-Modi ist und jene Seite auf diese verweist (Struktur-Pruefschritt
  // 4T-001050, Entscheidung des Product Owners vom 2026-08-16).
  { id: 'mindmap', titleKey: 'manual.page.mindmap.title', source: 'bundled' },
  // 4T-001657 (Epic 3E-000287): Canvas-Flaeche (sechster Ansichts-Modus, Anlegen
  // der Flaeche, Karten und Verbindungen, Reiter mehrerer Flaechen, Block
  // ausserhalb der Canvas-Ansicht, Speicherformat). Direkt hinter der Mindmap,
  // weil beide Ansichts-Modi desselben Dokuments sind und die Seite die
  // Abgrenzung gegen Mindmap und Graphenansicht ausdruecklich fuehrt
  // (Struktur-Pruefschritt 4T-001657).
  { id: 'canvas', titleKey: 'manual.page.canvas.title', source: 'bundled' },
  // 4T-001854 (Epic 3E-000110): Kanban-Tafel (siebter Ansichts-Modus, Erkennung
  // am Kopf-Kennzeichen, Tafel anlegen und umwandeln, Karten und Spalten,
  // Verschieben mit der Maus, Speicherformat, Vertraeglichkeit mit anderen
  // Werkzeugen). Direkt hinter der Canvas, weil beide Ansichts-Modi desselben
  // Dokuments und die beiden einzigen dokument-abhaengigen Modi sind; die Seite
  // grenzt die Tafel ausserdem ausdruecklich gegen die Aufgaben-Abfrage ab
  // (Struktur-Pruefschritt 4T-001854).
  { id: 'kanban', titleKey: 'manual.page.kanban.title', source: 'bundled' },
  // 4T-002165 (Epic 3E-000149): Praesentation (achter Ansichts-Modus, Erkennung
  // am Kennzeichen, Trenn-Regel, Steuer-Schluessel, Themes und Uebersteuerung,
  // Hintergrundbild und Zweiteilung, Sprecher-Notizen, Vorfuehrung, Exporte,
  // Vertraeglichkeit mit anderen Werkzeugen, Grenzen). Direkt hinter der Tafel,
  // weil alle vier dokument-abhaengigen Ansichts-Modi derselben Familie sind
  // (Struktur-Pruefschritt 4T-002165).
  { id: 'presentation', titleKey: 'manual.page.presentation.title', source: 'bundled' },
  // 4T-000290 (Epic 3E-000051): Sidebar-Seite (Panels, Anordnung, Reiter-Gruppen).
  { id: 'sidebar', titleKey: 'manual.page.sidebar.title', source: 'bundled' },
  // 4T-000613 (Epic 3E-000115): Lesezeichen (allgemeine und bereichsgebundene mit
  // relativen Pfaden, Panel-Zweiteilung, Anlage/Umwandeln, Reihenfolge).
  { id: 'bookmarks', titleKey: 'manual.page.bookmarks.title', source: 'bundled' },
  // 4T-000467 (Epic 3E-000086): Farbschemas (Slot-Modell, Pflege, Modus-Zuordnung,
  // Kontrast-Grenzen).
  { id: 'color-schemes', titleKey: 'manual.page.colorSchemes.title', source: 'bundled' },
  // 4T-000321 (Epic 3E-000057): Applikationen und Fenster (Mehrfachstart,
  // Titel-Systematik); die Bereichs-Abschnitte ergaenzt 3E-000058.
  { id: 'apps-windows', titleKey: 'manual.page.appsWindows.title', source: 'bundled' },
  // 4T-001604 (Epic 3E-000191): My Extended Memory — die von Hand gepflegte
  // Uebersicht ueber eingetragene Arbeitsbereiche, Bereiche, Buecher und
  // Buecherregale (Eintragen aus Vorschlag oder Ordner-Dialog, Entfernen nur
  // des Eintrags, Kennzahlen mit Stand und „Neu erheben", Teil-Zahlen ohne
  // Index, Detail-Sicht je Art, Zugang zum Ex- und Import, Abschaltbarkeit).
  // Steht hinter „Applikationen, Fenster und Bereiche": Dort stehen die
  // Gefaesse einzeln, hier stehen sie nebeneinander; die Seite verweist fuer
  // die ausfuehrliche Bereichs-Statistik dorthin zurueck.
  { id: 'my-extended-memory', titleKey: 'manual.page.myExtendedMemory.title', source: 'bundled' },
  // 4T-000850 (Epic 3E-000147): Bücher (Buch-Ordner mit Buch-Datei und
  // Begleitdatei, Inhaltsverzeichnis, Struktur-Pflege, Leseführung,
  // Verschieben mit Nachführung, Reparatur). Direkt hinter „Applikationen,
  // Fenster und Bereiche“, weil ein geöffnetes Buch ein Kontext auf
  // derselben Ebene wie Bereich und Arbeitsbereich ist.
  { id: 'books', titleKey: 'manual.page.books.title', source: 'bundled' },
  // 4T-000334 (Epic 3E-000060): Dokument-Historie (Markdown-Data-Begleitdatei,
  // Drei-Ebenen-Schaltung, Historien-Ansicht mit Vergleich/Wiederherstellen).
  { id: 'history', titleKey: 'manual.page.history.title', source: 'bundled' },
  // 4T-000360 (Epic 3E-000066): Dokument-Notizen (eine Notiz je Dokument in der
  // .mdd-notes-Sektion, Sidebar-Panel mit Vorschau, Abgrenzung zur Historie).
  { id: 'notes', titleKey: 'manual.page.notes.title', source: 'bundled' },
  // 4T-000366 (Epic 3E-000067): Block-Eigenschaften (Metadaten pro Block-Anker in
  // der .mdd-blockData-Sektion, Panel mit Cursor-Folge, Indikator am Block).
  { id: 'block-properties', titleKey: 'manual.page.blockProperties.title', source: 'bundled' },
  { id: 'tools', titleKey: 'manual.page.tools.title', source: 'bundled' },
  // 4T-000523 (Epic 3E-000094): Kommando-Platzierung (eigene Statusbar-Buttons
  // mit Mehr-Menue, Hide-Liste der Standard-Buttons, nutzerdefinierte
  // Kontextmenue-Sektion, Makros; Abgrenzung zur Kommando-Palette).
  { id: 'command-placement', titleKey: 'manual.page.commandPlacement.title', source: 'bundled' },
  // 4T-002353 (Epic 3E-000184): Workflows (Aufbau der Datei, Befehls-Zeilen,
  // Pruefen vor dem Laufen, Befehls-Katalog der ersten Ausbaustufe, Quellen,
  // Platzhalter, Start-Wege, Ablauf, Workflow-Ordner und Menue, Lauf-Stand und
  // Seite «Workflow-Laeufe», Editor, Grenzen). Direkt hinter der Kommando-
  // Platzierung, weil dort die Makros stehen, die ein Workflow als Schritt
  // aufruft, und weil beide Seiten wiederkehrende Handgriffe buendeln
  // (Struktur-Pruefschritt 4T-002353).
  { id: 'workflows', titleKey: 'manual.page.workflows.title', source: 'bundled' },
  // 4T-000296 (Epic 3E-000052): Erweiterungs-System (Schalten, Abhaengigkeiten,
  // Wirkung des Aus-Zustands, erweiterungs-eigene Einstellungs-Bereiche).
  { id: 'extensions', titleKey: 'manual.page.extensions.title', source: 'bundled' },
  // 4T-001591 (Epic 3E-000160): Export und Import der eigenen Einstellungen
  // (Auswahl der Datenarten samt einzelner Kalender-Bloecke, Aufbau der
  // Austausch-Datei, Vorschau vor der Uebernahme, Zusammenfuehrungs-Regel,
  // Fassungs-Vertraeglichkeit, die Zusicherung ueber Zugangs-Geheimnisse).
  // Steht hinter „Erweiterungen": Sie ist die Klammer ueber die
  // Einstellungs-Seiten dieses Blocks — was sie ausgibt, entsteht dort.
  { id: 'setup-exchange', titleKey: 'manual.page.setupExchange.title', source: 'bundled' },
  // 4T-001597 (Epic 3E-000129): Eigene Oberflaechen-Sprache (Vorlage
  // herunterladen, im eigenen Editor uebersetzen, einspielen und pruefen,
  // auswaehlen, Rueckfall je Eintrag auf Englisch, Aktualisieren nach einer
  // neuen Programmfassung, Entfernen, Ablage im Benutzerprofil, Grenzen).
  // Steht hinter „Einstellungen exportieren und importieren": dieselbe
  // Bewegung — eine Datei verlaesst die Anwendung, wird ausserhalb bearbeitet
  // und kommt zurueck.
  { id: 'custom-locale', titleKey: 'manual.page.customLocale.title', source: 'bundled' },
  // 4T-001996 (Epic 3E-000188): Portable Fassung (Entpacken und Starten, der
  // Ordner Data neben dem Programm und das Mitnehmen, Anzeige unter
  // Hilfe › Ueber…, erster Start und Mitnehmen der Einrichtung ueber die
  // Austausch-Datei, nicht beschreibbarer Ort, was auf dem Rechner bleibt,
  // Unterschiede zur installierten Fassung). Steht hinter „Eigene
  // Oberflaechen-Sprache" und vor „Erweiterungen erstellen": Die Seiten davor
  // und danach nennen den Ablage-Ort der Anwendung und verweisen fuer die
  // portable Fassung hierher, und das Mitnehmen der Einrichtung laeuft ueber
  // die Seite zum Ex- und Import.
  // 4T-003028 (Epic 3E-000462): die installierte Fassung (Seitenfolge des
  // Installations-Assistenten, Datei-Zuordnung als Wahl vor der Installation,
  // Installation ueber eine fruehere Fassung, spaetere Aenderung in Windows,
  // Entfernen). Steht direkt vor der portablen Fassung, auf die sie verweist.
  { id: 'installed-version', titleKey: 'manual.page.installedVersion.title', source: 'bundled' },
  { id: 'portable-version', titleKey: 'manual.page.portableVersion.title', source: 'bundled' },
  // 4T-000301 (Epic 3E-000053): Entwickler-Seite — eigene externe
  // Erweiterungen erstellen (Manifest-Referenz, Erweiterungs-API v1,
  // Referenz-Beispiel, Sicherheits-Hinweis).
  { id: 'extensions-dev', titleKey: 'manual.page.extensionsDev.title', source: 'bundled' },
  { id: 'perspective-table', titleKey: 'manual.page.perspectiveTable.title', source: 'bundled' },
  // 4T-000422 (Epic 3E-000079): Perspective Datatable (typisierte Datentabelle
  // mit Aggregaten, berechneten Spalten, Grid-Bearbeitung, Ansichts-Filter).
  { id: 'datatable', titleKey: 'manual.page.datatable.title', source: 'bundled' },
  // 4T-002455 (Epic 3E-000378): Formel-Bibliothek (Aufruf und Angaben,
  // Erweiterung mit Modus-Stufe Voll und Aus-Zustand je Rechen-Ort,
  // Grundfunktionen und Konstanten des Kerns, die Formeln je Kategorie mit
  // Zweck, Angaben, Beispiel, Quelle und Gueltigkeitsbereich, Meldungen,
  // Grenzen). Steht unmittelbar hinter der Datentabelle, wie ihre Zeile im
  // Handbuch-Ueberblick: Die Formeln rechnen an allen Rechen-Orten, und die
  // berechneten Spalten sind der haeufigste davon (Struktur-Pruefschritt
  // 4T-002455, Entscheidung des Product Owners vom 2026-10-31).
  { id: 'formula-library', titleKey: 'manual.page.formulaLibrary.title', source: 'bundled' },
  // 4T-002027 (Epic 3E-000192): Diagramme zu Tabellen — Block perspective-chart
  // mit Name der Tabelle, Arten, Datenreihen, anderem Dokument, Hinweisen,
  // Farben, Druck und Export. Steht unmittelbar hinter der Datentabelle, weil
  // sie die einzige Quelle eines Diagramms ist.
  { id: 'charts', titleKey: 'manual.page.charts.title', source: 'bundled' },
  // 4T-001511 (Epic 3E-000250): Datenbank — Tabellen-Definition im Frontmatter,
  // Spalten-Typen, Datensatz-Kennung mit fachlichem Schluessel und der
  // Steckbrief der Datenbank. Steht unmittelbar hinter der Datentabelle, weil
  // die Abgrenzung zwischen beiden genau dort gebraucht wird.
  { id: 'database', titleKey: 'manual.page.database.title', source: 'bundled' },
  // 4T-000518 (Epic 3E-000092): Ereignisse (perspective-events-Fence mit
  // Direktiven und Datenzeilen, internes Profil, Staffelung/Meilensteine,
  // Ansichten, Aggregation ueber Frontmatter, Verknuepfungen).
  { id: 'events', titleKey: 'manual.page.events.title', source: 'bundled' },
  // 4T-000547 (Epic 3E-000097): Kalender-Systeme (Bloecke mit parallelen
  // Kalendern, Ebenen mit fuenf Beziehungs-Typen, Epochen, Umrechnung,
  // Einstellungs-Pflege, Wert-Syntax @{...}, Picker).
  { id: 'custom-calendars', titleKey: 'manual.page.customCalendars.title', source: 'bundled' },
  { id: 'emoji', titleKey: 'manual.page.emoji.title', source: 'bundled' },
];

function manualPageById(id) {
  if (typeof id !== 'string' || id === '') return null;
  return MANUAL_PAGES.find((p) => p.id === id) || null;
}

module.exports = { MANUAL_PAGES, manualPageById };
