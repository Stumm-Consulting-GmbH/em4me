// 4T-001075 (Epic 3E-000211): Registry der Funktions-Gruppen, aus
// manual-generated.js herausgeloest.
//
// Der Schnitt trennt Daten von Erzeugung: Diese Datei traegt allein die
// kanonische Gruppen-Tabelle der generierten Funktions-Seite, manual-
// generated.js die beiden Generatoren. Erzwungen hat ihn das Datei-Groessen-
// Budget — die Tabelle waechst per Konvention mit jedem neuen Katalog-Eintrag
// (Entwicklungsrichtlinien, Kapitel 13), ein eingefrorener Deckel auf einer
// Pflicht-Registry haette also bei jeder neuen Funktion erneut gerissen. Die
// Tabelle selbst bleibt ungeteilt: Sie ist die eine Quelle der Funktions-Seite.
'use strict';

// Funktions-Gruppen: kanonische Quelle der generierten Funktions-Seite. Die
// Reihenfolge innerhalb einer Gruppe bestimmt die Tabellen-Zeilen; Gruppen-
// Titel aus help.group.*, Eintraege aus help.feature.* plus Kurzname-/Zugang-
// Keys (help.featureName.* / help.featureAccess.*).
const HELP_FEATURE_GROUPS = [
  {
    groupKey: 'help.group.file',
    features: [
      'help.feature.openFiles',
      // 4T-001502 (Epic 3E-000174): Datei ueber ihren Namen oeffnen — direkt
      // hinter der Oeffnen-Grundfunktion, weil es derselbe Vorgang auf einem
      // anderen Weg ist (dort ueber die Ordner-Struktur, hier ueber den Namen).
      'help.feature.quickOpen',
      'help.feature.newTab',
      // 4T-000342 (Epic 3E-000061): Unterseite anlegen und Datei umbenennen —
      // Datei-Verwaltung direkt hinter dem Anlage-Cluster.
      'help.feature.subpageCreate',
      'help.feature.renameFile',
      // 4T-000349 (Epic 3E-000062): Link-Update beim Umbenennen, direkt hinter der
      // Umbenennen-Grundfunktion.
      'help.feature.renameLinkUpdate',
      // 4T-000775 (Epic 3E-000128): Unterseite loesen — technisch und fuer den
      // Anwender eine Umbenennung, deshalb im Umbenennen-Cluster.
      'help.feature.subpageDetach',
      // 4T-000585 (Epic 3E-000108): Titelzeile mit Direkt-Umbenennen, direkt
      // hinter dem Umbenennen-Cluster (gleiche Datei-Operation über einen
      // neuen Bedien-Zugang).
      'help.feature.titleLine',
      // 4T-001294 (Epic 3E-000224): Teilung großer Dokumente und ihr Gegenstück.
      // Beides sind Operationen am Datei-Bestand des Anwenders und stehen
      // deshalb im Verwaltungs-Cluster; die Teilung zuerst, weil das
      // Wiedervereinen sie voraussetzt.
      'help.feature.documentSplit',
      'help.feature.rejoinParts',
      // 4T-000429 (Epic 3E-000080): Vorlagen und Ordner-Regeln — Datei-Anlage-
      // Funktionen, direkt hinter dem Anlage-/Verwaltungs-Cluster.
      'help.feature.templates',
      'help.feature.templateRules',
      // 4T-000433 (Epic 3E-000081): Journale — periodische Dokumente hinter dem
      // Vorlagen-Cluster; 4T-000437 und 4T-001067: die beiden Journal-Blöcke.
      'help.feature.journals',
      'help.feature.journalNav',
      'help.feature.journalTimeline',
      // 4T-002739 (Epic 3E-000396): Übertrag offener Aufgaben, direkt hinter
      // den Journal-Einträgen.
      'help.feature.journalCarryOver',
      'help.feature.save',
      'help.feature.autoSave',
      // 4T-000334 (Epic 3E-000060): Dokument-Historie — Protokollierung,
      // Drei-Ebenen-Schalter und Historien-Ansicht, direkt hinter dem
      // Speicher-Cluster (dokumentbezogene Persistenz).
      'help.feature.history',
      'help.feature.historyControl',
      'help.feature.historyView',
      // 4T-000360 (Epic 3E-000066): Dokument-Notizen — dokumentgebundene .mdd-Daten
      // wie die Historie, direkt hinter dem Historie-Cluster.
      'help.feature.documentNotes',
      // 4T-000366 (Epic 3E-000067): Block-Metadaten — blockgebundene .mdd-Daten,
      // direkt hinter den uebrigen Begleitdatei-Funktionen.
      'help.feature.blockMetadata',
      // 4T-000792 (Epic 3E-000125): Anlagen — Dateien, die beim Einfuegen oder
      // Ziehen entstehen, samt ihrem Oeffnen. Vor dem Export-Cluster, weil sie
      // wie Vorlagen und Journale Dateien ANLEGEN, waehrend Export und
      // Speichern bestehende Dokumente hinausschreiben.
      'help.feature.attachments',
      'help.feature.attachmentOpen',
      // 4T-001871 (Epic 3E-000322): die vergroesserte Darstellung eines Bildes
      // unmittelbar hinter dem Oeffnen der Anlagen. Der Klick auf ein Bild fuehrt
      // erst in die Vergroesserung und von dort ins Standardprogramm; die beiden
      // Zeilen erklaeren einander nur nebeneinander.
      'help.feature.imageView',
      // 4T-000042 (Epic 3E-000008): Export 'Portables Markdown...' fuer Perspective-Tabellen.
      'help.feature.exportPortable',
      // 4T-000305 (Epic 3E-000054): PDF-Export direkt neben dem Portable-Export.
      // 4T-001480 (Epic 3E-000177): Drucken unmittelbar VOR dem PDF-Export —
      // beide teilen Druck-Aufbereitung und Ansichts-Regel, und die
      // Reihenfolge ist dieselbe wie im Datei-Menue.
      'help.feature.print',
      'help.feature.exportPdf',
      // 4T-002169 (Epic 3E-000347): HTML-Export unmittelbar hinter dem
      // PDF-Export — er teilt dessen Aufbereitung und Ansichts-Regel und
      // folgt ihm auch im Untermenue 'Exportieren'.
      'help.feature.exportHtml',
      'help.feature.autoReload',
      'help.feature.restoreSession',
      // 4T-002641/4T-002643 (Epic 3E-000397): Lese-Position je Dokument —
      // neben der Sitzungs-Wiederherstellung, die sie beim Start mitnimmt.
      'help.feature.readingPosition',
      // 4T-000370 (Epic 3E-000068): Entwurfs-Zwischenspeicher — was ueberlebt das
      // Beenden, direkt neben der Sitzungs-Wiederherstellung.
      'help.feature.unsavedDrafts',
      'help.feature.windowState',
      // 4T-000538 (Epic 3E-000098): Arbeitsbereiche — benannte Fenster- und
      // Tab-Sammlungen, direkt hinter dem Sitzungs-/Fenster-Cluster.
      'help.feature.workspaces',
      // 4T-000849 (Epic 3E-000147): Bücher — ein Kontext auf derselben Ebene wie
      // Bereich und Arbeitsbereich (Entscheidung 11), deshalb direkt hinter
      // den Arbeitsbereichen im Datei-Cluster.
      'help.feature.books',
      // 4T-000850 (Epic 3E-000147): die fünf Buch-Funktionen unmittelbar hinter
      // dem Modell-Überblick, in der Reihenfolge, in der ein Anwender sie
      // antrifft — Inhaltsverzeichnis, Struktur-Pflege, Leseführung,
      // Verschieben, Reparatur. Sie bleiben im Datei-Cluster beim Überblick
      // stehen, weil sie ohne ihn nicht verständlich sind.
      'help.feature.bookToc',
      'help.feature.bookStructure',
      'help.feature.bookReading',
      'help.feature.bookMoveFile',
      'help.feature.bookRepair',
      // 4T-000869 (Epic 3E-000162): Buecherregale unmittelbar hinter den
      // Buch-Funktionen — erst das Regal (Modell, Oeffnen, Anlegen,
      // Zuordnen), dann seine Ansicht (Kacheln, Zeilen, Umschalter).
      'help.feature.bookshelf',
      'help.feature.shelfView',
      // 4T-000604 (Epic 3E-000113): Erstellungs- und Änderungszeitpunkt — die
      // Automatik wirkt beim Speichern, deshalb im Datei-Cluster hinter den
      // Sitzungs- und Fenster-Funktionen.
      'help.feature.frontmatterTimestamps',
      // 4T-001587 (Epic 3E-000160): Ex- und Import der eigenen Einrichtung als
      // Abschluss des Datei-Clusters — der Vorgang schreibt und liest eine
      // Datei des Anwenders, und er steht im Datei-Menue. Der Zuschnitt des
      // Katalog-Eintrags wird im Hilfe- und Handbuch-Task 4T-001591 mit dem
      // Einlese-Weg noch einmal beurteilt.
      'help.feature.setupExchange',
      // 4T-001592 (Epic 3E-000129): Eigene Oberflaechen-Sprache, unmittelbar
      // hinter dem Ex- und Import. Beide folgen derselben Bewegung — etwas
      // verlaesst die Anwendung als Datei, der Anwender bearbeitet sie
      // ausserhalb und bringt sie zurueck —, und beide stehen im Datei-Menue.
      // Der endgueltige Zuschnitt des Katalog-Eintrags faellt im Hilfe- und
      // Handbuch-Task 4T-001597, wenn Einspiel-Weg und Rueckfall stehen.
      'help.feature.customLocale',
    ],
  },
  {
    groupKey: 'help.group.editing',
    features: [
      'help.feature.editMode',
      'help.feature.tabIndent',
      // 4T-000601 (Epic 3E-000112): Listen-Outliner — Struktur-Bearbeitung,
      // automatische Nummerierung und das Fortsetzen/Beenden beim
      // Zeilenumbruch, direkt hinter der Listen-Einrückung (dieselbe
      // Funktions-Familie).
      'help.feature.listOutline',
      'help.feature.listNumbering',
      'help.feature.listExit',
      // 4T-001717 (Epic 3E-000301): Zweite Zeile im Listenpunkt — dieselbe
      // Taste im Schreibfluss wie das Fortsetzen, deshalb unmittelbar dahinter.
      'help.feature.listLineBreak',
      // 4T-001577 (Epic 3E-000282): Cursor-Sprung hinter den Listen-Marker —
      // das Ende der Listen-Familie. Er steht hinter dem Fortsetzen und
      // Beenden, weil er dieselbe Bewegung im Schreibfluss betrifft (Taste
      // setzt die Schreibmarke an die Schreibposition) und keine
      // Struktur-Operation wie Einruecken und Verschieben ist.
      'help.feature.listenCursor',
      // 4T-000074 (Epic 3E-000013): Tabellen-Editor-Komfort (Tab/Shift+Tab/Enter).
      'help.feature.tableEditor',
      // 4T-001346 (Epic 3E-000239): Tabellen-Bearbeitung in der Live-Ansicht,
      // direkt hinter dem Tabellen-Editor-Komfort — dieselbe Funktions-Familie,
      // andere Ansicht.
      'help.feature.liveTableEdit',
      // 4T-000590 (Epic 3E-000109): Tabellen-Werkzeuge (Kontextmenü-Untermenü
      // „Tabelle") direkt hinter dem Tabellen-Editor-Komfort.
      'help.feature.tableTools',
      // 4T-002556 (Epic 3E-000389): Einfügen aus einer Tabellenkalkulation,
      // direkt hinter den Tabellen-Werkzeugen, deren Erweiterung es trägt.
      'help.feature.tableFromSpreadsheet',
      // 4T-000209 (Epic 3E-000015): Timestamp-Kommando, hinter dem
      // Editier-Komfort-Bestand.
      'help.feature.insertTimestamp',
      // 4T-000488 (Epic 3E-000091): Datums-/Uhrzeit-Picker mit klickbaren
      // Werten, direkt hinter dem thematisch verwandten Timestamp.
      'help.feature.datePicker',
      'help.feature.search',
      'help.feature.searchReplace',
      // 4T-000762 (Epic 3E-000142): Suchraum nach Reiter-Typ (Handbuch und
      // Einstellungen), direkt hinter dem Such-Bestand.
      'help.feature.searchScopes',
      // 4T-000617 (Epic 3E-000116): bereichsweite Volltext-Suche, unmittelbar
      // hinter dem Suchraum-Eintrag, weil sie dessen dritter Fall ist.
      'help.feature.areaSearch',
      // 4T-001527 (Epic 3E-000169): das Schreib-Gegenstueck der bereichsweiten
      // Suche, direkt hinter ihr — wer sie gelesen hat, hat den Trefferraum
      // vor Augen, auf dem das Ersetzen aufsetzt.
      'help.feature.areaReplace',
      'help.feature.linter',
      // 4T-000583 (Epic 3E-000107): Rechtschreibpruefung direkt hinter dem
      // Linter, weil beide Maengel im Editor markieren.
      'help.feature.spellcheck',
      // 4T-000035 (Epic 3E-000006): perspective-table mit Querverweis auf den eigenen Tab.
      'help.feature.perspectiveTable',
      // 4T-000047 (Epic 3E-000009): Sortierung, Status-Hervorhebung, Spalten-Default.
      'help.feature.perspectiveTableExtended',
      // 4T-000052 (Epic 3E-000010): Frontmatter-Erkennung und Properties-Sidebar.
      'help.feature.frontmatter',
      'help.feature.properties',
      // 4T-001340 (Epic 3E-000238): Werte-Vorschlaege aus dem Bestand, direkt hinter
      // dem Properties-Editor, auf dem sie wirken — und VOR dem Profil-Cluster,
      // weil sie gerade ohne Profil helfen.
      'help.feature.propertyValueSuggestions',
      // 4T-000448 (Epic 3E-000083): Eigenschafts-Profile — zentrale Feld-
      // Definitionen, direkt hinter dem Properties-Editor, auf dem sie wirken.
      'help.feature.propertyProfiles',
      // 4T-001144 (Epic 3E-000218): Profil-Vererbung, direkt hinter den
      // Eigenschafts-Profilen, deren Definitions-Bestand sie teilt.
      'help.feature.profileInheritance',
      // 4T-000491 (Epic 3E-000093): Komplett-Übernahme der Profil-Felder, direkt
      // hinter den Eigenschafts-Profilen, auf denen sie aufsetzt.
      'help.feature.profileBulkFill',
      // 4T-001162 (Epic 3E-000219): Wertevorräte und Zuordnungs-Wege der Stufe 2,
      // direkt hinter den Eigenschafts-Profilen, deren Definitions- und
      // Auflösungs-Bestand sie erweitern.
      'help.feature.profileValueSources',
      'help.feature.profileBindings',
      // 4T-001177 (Epic 3E-000220): die beiden Zugaenge der Stufe 3, direkt hinter
      // den Zuordnungs-Wegen — das Formular zeigt deren Ergebnis am Dokument,
      // die erzeugte Abfrage fragt danach ueber den ganzen Bestand.
      'help.feature.profileFieldForm',
      'help.feature.profileQuery',
      // 4T-001188 (Epic 3E-000221): die beiden Feld-Arten der Stufe 4, direkt
      // hinter den Zugaengen — sie erweitern denselben Definitions-Bestand um
      // Felder, die ihren Wert nicht tragen, sondern bekommen, und um Felder,
      // die eine Struktur tragen statt eines einzelnen Werts.
      'help.feature.profileDerivedFields',
      'help.feature.profileStructuredFields',
      // 4T-000356 (Epic 3E-000065): Frontmatter-Abfrage (perspective-query),
      // baut auf den Frontmatter-Properties auf.
      'help.feature.frontmatterQuery',
      // 4T-000406 (Epic 3E-000076): Ausbau der Abfrage-Sprache — Quellen-Auswahl,
      // Tabellen-Ausgabe sowie Sortierung/Limit/Mehrspaltigkeit als eigene
      // Katalog-Eintraege direkt hinter der Basis-Abfrage.
      'help.feature.querySources',
      'help.feature.queryTable',
      'help.feature.querySort',
      // 4T-000410 (Epic 3E-000077): Block-Abfrage (BLOCKS-Scope) direkt hinter
      // den uebrigen Abfrage-Eintraegen.
      'help.feature.queryBlocks',
      // 4T-001075 (Epic 3E-000211): Ausbau der Abfrage-Sprache um den Bezug auf
      // die Traeger-Datei, die Wert-Bausteine zusammengesetzter Spalten und
      // die Hervorhebung — drei Eintraege im Zuschnitt der uebrigen
      // Sprach-Eintraege (Cluster, nicht je Einzel-Funktion), direkt hinter
      // dem Bestands-Cluster der Abfrage.
      'help.feature.queryContext',
      'help.feature.queryValues',
      'help.feature.queryHighlight',
      // 4T-002045 (Epic 3E-000258): die Wahl der Darstellungsform hinter dem
      // übrigen Abfrage-Cluster, weil sie zur Abfrage-Sprache gehört und auf
      // jeder Ebene gilt; die Zeilen der Datensatz-Ebene stehen in der Gruppe
      // «Datenbank».
      'help.feature.queryDisplayForm',
      // 4T-002173 (Epic 3E-000337): das Diagramm einer Abfrage unmittelbar hinter
      // der Wahl der Darstellungsform, deren erste Formen der Abfrage es sind.
      'help.feature.queryChart',
      // 4T-002083 (Epic 3E-000259): Gruppierung und Aggregation hinter der
      // Darstellungsform, am Ende des Abfrage-Clusters, weil sie zur
      // Abfrage-Sprache gehört und auf jeder Ebene gilt.
      'help.feature.queryGroupBy',
      // 4T-002513 (Epic 3E-000402): das Dashboard als Abschluss des
      // Abfrage-Clusters, weil jede seiner Kacheln eine Abfrage ist und es alle
      // Formen davor zusammenführt.
      'help.feature.dashboard',
      // 4T-000422 (Epic 3E-000079): Perspective Datatable — Konstrukt, Grid-
      // Bearbeitung und Ansichts-Funktionen direkt hinter dem Abfrage-
      // Cluster (nutzt dessen Ausdrucks-Sprache).
      'help.feature.datatable',
      'help.feature.datatableGrid',
      'help.feature.datatableView',
      // 4T-002640 (Epic 3E-000268, F13 A): das Ausgeben als CSV-Datei hinter den
      // Ansichts-Funktionen der Datentabelle, weil es an ihr hängt und nicht an
      // der Datenbank.
      'help.feature.datatableExportCsv',
      // 4T-002019 (Epic 3E-000192): Diagramm zu einer Datentabelle direkt hinter
      // der Datentabelle, seiner einzigen Quelle.
      'help.feature.chart',
      'help.feature.chartInsertEdit',
      // 4T-000415 (Epic 3E-000078): Skript-Blöcke (perspective-script) direkt
      // hinter dem Abfrage-/Datentabellen-Cluster (nutzen dessen Daten-Modell).
      'help.feature.scriptBlocks',
      // 4T-000595 (Epic 3E-000111): Inline-Berechnungen direkt hinter dem
      // Abfrage-Cluster (gleiche Ausdrucks-Sprache der Perspective-Abfrage).
      'help.feature.inlineCalc',
      // 4T-002449 (Epic 3E-000378): Formel-Bibliothek direkt hinter den
      // Inline-Berechnungen, weil sie dieselbe Ausdrucks-Sprache erweitert.
      'help.feature.formulaLibrary',
      // 4T-002451, 4T-002452, 4T-002453, 4T-002454: die Formel-Gruppen
      // unmittelbar hinter der Bibliothek.
      'help.feature.formulaHumidity',
      'help.feature.formulaFinance',
      'help.feature.formulaPercent',
      'help.feature.formulaUnit',
      'help.feature.formulaHealth',
      'help.feature.formulaConst',
      // 4T-000058 (Epic 3E-000011): Block-Anker schreiben und Autocomplete fuer [[ und #.
      'help.feature.blockAnchors',
      // 4T-001447 (Epic 3E-000176): Die Live-Darstellung des Ankers unmittelbar
      // hinter dem Konstrukt selbst — dieselbe Sache in einer anderen Ansicht.
      'help.feature.liveBlockAnchor',
      'help.feature.autocomplete',
      // 4T-000065 (Epic 3E-000012): Markdown-Syntax-Erweiterungen.
      'help.feature.callouts',
      'help.feature.highlight',
      'help.feature.footnotes',
      // 4T-000205 (Epic 3E-000017): Markdown-Erweiterungen 0.27.0, direkt
      // hinter dem Bestands-Cluster callouts/highlight/footnotes.
      'help.feature.emoji',
      'help.feature.abbreviations',
      'help.feature.implicitFigures',
      'help.feature.imageSize',
      'help.feature.definitionLists',
      'help.feature.lineBlocks',
      'help.feature.customContainers',
      // 4T-000384 (Epic 3E-000072): Mehrspalten-Block direkt hinter dem
      // Container-Bestand (gleiche ::: -Syntax-Familie).
      'help.feature.multiColumns',
      // 4T-002559 (Epic 3E-000390): Inhaltsverzeichnis-Block direkt hinter
      // dem Mehrspalten-Block, im Cluster der Block-Konstrukte.
      'help.feature.tocBlock',
      'help.feature.subSup',
      'help.feature.insertion',
      'help.feature.headingAttributes',
      'help.feature.spoiler',
      'help.feature.criticMarkup',
      // 4T-000479 (Epic 3E-000089): %%-Kommentare direkt nach Critic Markup.
      'help.feature.comments',
      'help.feature.taskStates',
      // 4T-000500 (Epic 3E-000090): Task-Marker und Global Filter direkt hinter den Task-Status.
      'help.feature.taskMarkers',
      'help.feature.taskGlobalFilter',
      // 4T-000509 (Epic 3E-000096): Abfrage- und Komfort-Stufe des Aufgaben-
      // Ausbaus direkt hinter dem Task-Fundament.
      'help.feature.taskQuery',
      'help.feature.taskQueryActions',
      'help.feature.taskDialog',
      'help.feature.taskAutocomplete',
      'help.feature.taskDependencies',
      'help.feature.taskUrgency',
      // 4T-000529 (Epic 3E-000095): Erinnerungs-System (⏰-Melde-Marker,
      // Benachrichtigungen, Erinnerungs-Liste) direkt hinter dem
      // Aufgaben-Cluster (setzt auf den Task-Zeilen auf).
      'help.feature.reminders',
      'help.feature.reminderNotifications',
      'help.feature.reminderList',
      // 4T-000518 (Epic 3E-000092): Ereignis-Verwaltung — datums-getriebene
      // Eintrags-Pflege, direkt hinter dem Erinnerungs-Cluster (gleiche
      // Termin-Domäne); Aggregation und Verknüpfungen als eigene Einträge.
      'help.feature.events',
      'help.feature.eventsAggregation',
      'help.feature.eventsLinks',
      // 4T-000547 (Epic 3E-000097): Kalender-Systeme direkt hinter dem
      // Ereignis-Cluster (gleiche Termin-/Zeit-Domäne).
      'help.feature.customCalendars',
      // 4T-000749 (Epic 3E-000138): abgeleitete Zeitrechnungen direkt hinter den
      // Kalender-Systemen, auf denen sie aufsetzen.
      'help.feature.derivedCalendars',
      // 4T-001735 (Epic 3E-000307): mitgelieferte Kalender-Vorlagen direkt
      // hinter den abgeleiteten Zeitrechnungen, im selben Kalender-Cluster.
      'help.feature.calendarTemplates',
      // 4T-001875 (Epic 3E-000323): «Datum umrechnen» direkt hinter den
      // Kalender-Vorlagen, im selben Kalender-Cluster.
      'help.feature.calendarConvert',
      // 4T-000071 (Epic 3E-000013): Code-Block Copy-Button im Render-Pane.
      'help.feature.codeCopyButton',
      // 4T-000380 (Epic 3E-000071): Editor-Kontextmenue als zentraler Editier-
      // Zugang; die einzelnen Format-/Absatz-/Einfuege-Kommandos gehen hier auf.
      'help.feature.editorContextMenu',
      // 4T-000523 (Epic 3E-000094): die nutzerdefinierte Sektion direkt hinter
      // dem Editor-Kontextmenue, dessen Ende sie bildet.
      'help.feature.contextMenuCommands',
      // 4T-000607 (Epic 3E-000114): die Format-Toolbar direkt hinter den
      // uebrigen Editier-Zugaengen (loest dieselben Format-, Absatz-,
      // Einfuege- und Link-Kommandos aus wie das Kontextmenue).
      'help.feature.formatToolbar',
      // 4T-000603 (Epic 3E-000113): Link-Einfügen in die Auswahl — Editier-
      // Automatik beim Einfügen, hinter den übrigen Editier-Zugängen.
      'help.feature.pasteLink',
    ],
  },
  // 4T-001511: eigene Gruppe der Datenbank (Entscheidung des Product Owners vom
  // 2026-09-06), zwischen Bearbeitung und Ansicht; Begruendung im Task.
  {
    groupKey: 'help.group.database',
    features: [
      'help.feature.databaseTable',
      'help.feature.databaseColumnTypes',
      // 4T-001933 (Epic 3E-000256): die Beziehungen hinter den Spalten-Typen,
      // weil die Verweis-Spalte einer von ihnen ist; die Eindeutigkeit hinter
      // der Zeile des fachlichen Schlüssels, den sie beim Speichern sichert.
      'help.feature.databaseRelations',
      'help.feature.databaseRecordKey',
      'help.feature.databaseKeyUnique',
      'help.feature.databaseInfo',
      // 4T-001551 (Epic 3E-000251): die Daten hinter der Definition, in der
      // Reihenfolge, in der der Anwender ihnen begegnet — erst wie sie in der
      // Datei stehen, dann wie sie erscheinen, zuletzt was geschieht, wenn es
      // viele werden. Die Aufteilung ist ein eigener Eintrag und kein Absatz
      // beim ersten: Sie ist fuer den Anwender eine Zusage darueber, was NICHT
      // passiert, und die findet er nur, wenn sie eine eigene Zeile hat.
      'help.feature.databaseRecords',
      // 4T-001933 (Epic 3E-000256): Prüfregeln und Bearbeitbarkeit hinter den
      // Datensätzen, deren Werte und Änderungen sie betreffen.
      'help.feature.databaseChecks',
      'help.feature.databaseEditable',
      // 4T-002313 (Epic 3E-000263): die Sperre am Feld unmittelbar hinter der
      // Bedingung der Tabelle, deren Grammatik sie teilt.
      'help.feature.databaseFieldEditable',
      'help.feature.databaseRecordsView',
      // 4T-001946 (Epic 3E-000257): die Maske und ihre Sperre hinter der Anzeige,
      // von der aus der Anwender die Maske öffnet; die Masken-Datei dahinter,
      // weil sie die Maske voraussetzt, die sie gestaltet.
      'help.feature.databaseForm',
      'help.feature.databaseLock',
      'help.feature.databaseFormFile',
      // 4T-002187 (Epic 3E-000261): Wert-Platzhalter, Standard-Maske,
      // Navigation und bedingte Bereiche hinter der Masken-Datei, weil alle
      // vier sie voraussetzen.
      'help.feature.databaseFormValue',
      'help.feature.databaseFormDefault',
      'help.feature.databaseFormNavigation',
      // 4T-002336 (Epic 3E-000264): die Rückkehr des Masken-Dokuments nach dem
      // Neustart hinter der Navigation, weil beide beschreiben, wie die Maske
      // zu einem Datensatz kommt und wo sie danach steht.
      'help.feature.databaseFormRestore',
      'help.feature.databaseFormCondition',
      // 4T-002254 (Epic 3E-000262): Verweis-Pfade und Positions-Bereich hinter den
      // bedingten Bereichen, weil beide die Masken-Datei voraussetzen; erst der
      // Pfad in Wert und Bedingung, dann der Bereich, der eine Listen-Maske
      // einbettet.
      'help.feature.databaseFormValuePath',
      'help.feature.databaseFormList',
      'help.feature.databaseSegments',
      // 4T-001613 (Epic 3E-000252): am Ende der Gruppe, weil beide Zeilen die
      // Tabelle von aussen betreffen — wie man ihre Daten findet und wie man
      // auf einen einzelnen Datensatz zeigt. Sie folgen damit auf die drei
      // Zeilen der Ablage, in der Reihenfolge, in der der Anwender ihnen
      // begegnet: erst die Suche, die er ohnehin benutzt, dann der Verweis,
      // den er selbst schreibt.
      'help.feature.databaseSearchScope',
      // 4T-002336 (Epic 3E-000264): die Datensatz-Treffer unmittelbar hinter dem
      // Schnitt des Suchraums, den sie ergänzen; die Schreibweisen und der Klick
      // in die Maske unmittelbar hinter dem Verweis, den sie erweitern.
      'help.feature.databaseSearchHit',
      'help.feature.databaseRecordLink',
      'help.feature.databaseRecordLinkOpen',
      // 4T-002045 (Epic 3E-000258): die vier Zeilen der Datensatz-Abfrage hinter
      // Suche und Verweis, weil auch sie die Tabelle von außen betreffen: wie
      // man ihre Datensätze auswertet. Erst die Ebene selbst, dann die
      // Verknüpfung über Verweis-Felder, die Hierarchie und zuletzt ihr Baum.
      'help.feature.queryRecords',
      'help.feature.queryRecordPaths',
      'help.feature.queryHierarchy',
      'help.feature.queryTree',
      // 4T-002083 (Epic 3E-000259): die Abfrage-Datei hinter den Zeilen der
      // Datensatz-Abfrage, weil sie eine solche Auswertung unter einem Namen
      // ablegt; die Übersicht, die sie nennt, folgt weiter unten.
      'help.feature.databaseQueryFile',
      // 4T-002254 (Epic 3E-000262): die Listen-Maske hinter der Abfrage-Datei, weil
      // sie eine Abfrage-Datei mit Angaben ist; erst die Liste selbst, dann ihre
      // Pflege.
      'help.feature.databaseListForm',
      'help.feature.databaseListEdit',
      // 4T-001793 (Epic 3E-000255): die beiden Zeilen der Änderungsbelege hinter
      // den Zeilen der Datensätze und vor denen des Bereichs — erst die Belege
      // selbst, die neben der Tabellen-Datei entstehen, dann die Ansicht, über
      // die der Anwender sie am einzelnen Datensatz liest.
      'help.feature.databaseChangeLog',
      'help.feature.databaseChangeLogView',
      // 4T-001762 (Epic 3E-000253): die drei Zeilen des Bereichs am Ende der
      // Gruppe, in der Reihenfolge, in der der Anwender ihnen begegnet — erst
      // der Bereich, der eine Datenbank führt, dann die Übersicht, die er in
      // ihm öffnet, zuletzt der Schalter, mit dem er das Ganze abschaltet. Sie
      // folgen auf die Zeilen der einzelnen Tabelle, weil sie über ihr stehen:
      // Die Tabelle ist ein Dokument, der Bereich ist die Datenbank.
      'help.feature.databaseArea',
      'help.feature.databaseOverview',
      // 4T-001946 (Epic 3E-000257): Konsistenz-Prüfung und Verwendungsnachweis
      // hinter der Übersicht, deren Aktionen sie sind.
      'help.feature.databaseConsistency',
      'help.feature.databaseUsage',
      // 4T-002313 (Epic 3E-000263): die Berechtigung hinter den Zeilen des
      // Bereichs und vor dem Schalter, weil sie für die ganze Datenbank gilt und
      // im Steckbrief steht: erst die Rollen, dann wer welche hat, dann die
      // Prüfung beim Schreiben und zuletzt ihre Wirkung in Masken und Übersicht.
      'help.feature.databaseRoles',
      'help.feature.databaseRoleAssignment',
      'help.feature.databasePermissionCheck',
      'help.feature.databasePermissionForms',
      // 4T-002391 (Epic 3E-000265): die fünf Zeilen der Kartei-Form hinter den
      // bestehenden Zeilen und vor dem Schalter, weil sie die zweite Ablage-Form
      // einer Tabelle beschreiben und dabei Abfrage, Verweis, Schreibweg und
      // Belege voraussetzen, die oben stehen: erst die Form selbst, dann die
      // Zuordnung der Karteikarten, ihre Auswertung, ihr Schreibweg und zuletzt
      // ihre Belege.
      'help.feature.databaseCardForm',
      'help.feature.databaseCardAssignment',
      'help.feature.databaseCardQuery',
      'help.feature.databaseCardWrite',
      'help.feature.databaseCardChangeLog',
      // 4T-002408 (Epic 3E-000266): die vier Zeilen der Schreibwege, Sichten und
      // Masken hinter den Zeilen der Kartei-Form und vor dem Schalter, weil sie
      // deren Schreibweg und Auswertung fortsetzen: erst die Prüfung beim
      // Speichern, dann die Wege des Bereichs-Panels, die Sichten und zuletzt
      // Masken und Klick-Ziel.
      'help.feature.databaseCardEditCheck',
      'help.feature.databaseCardDocumentPaths',
      'help.feature.databaseCardViews',
      'help.feature.databaseCardMasks',
      // 4T-002542 (Epic 3E-000267, F14 A): die sieben Zeilen der Schema-Evolution
      // hinter der Kartei-Form und vor dem Schalter, in der Folge der Handgriffe im
      // Abschnitt «Felder»: hinzufügen und umsortieren, umbenennen, Typ, löschen,
      // Vorab-Meldung, dann Schema-Stand samt Liste und zuletzt der Text-Weg.
      'help.feature.databaseSchemaAddField',
      'help.feature.databaseSchemaRenameField',
      'help.feature.databaseSchemaChangeType',
      'help.feature.databaseSchemaDeleteField',
      'help.feature.databaseSchemaRuleImpact',
      'help.feature.databaseSchemaSteps',
      'help.feature.databaseSchemaTextChange',
      // 4T-002640 (Epic 3E-000268, F13 A): die vier Zeilen des Daten-Austauschs
      // hinter der Schema-Evolution und vor dem Schalter, in der Folge des
      // beschriebenen Wegs: erst das Format, dann Ausgeben und Einlesen und
      // zuletzt der Wechsel der Ablage-Form, der beide voraussetzt. Die Zeile
      // der Datentabelle steht bei der Datentabelle.
      'help.feature.databaseExchangeFormat',
      'help.feature.databaseExportCsv',
      'help.feature.databaseImportCsv',
      'help.feature.databaseStorageSwitch',
      // 4T-002776 (Epic 3E-000269, F13 A): die sechs Zeilen der Weitergabe als
      // Paket hinter dem Daten-Austausch und vor dem Schalter, in der Folge des
      // beschriebenen Wegs: erst das Format, dann Ausgeben samt Änderungsbelegen,
      // Einlesen, die Herkunft gelieferter Felder und zuletzt das Aktualisieren,
      // das ein eingelesenes Paket voraussetzt.
      'help.feature.databasePaketFormat',
      'help.feature.databaseExportPaket',
      'help.feature.databasePaketChangeLog',
      'help.feature.databaseImportPaket',
      'help.feature.databasePaketFieldOrigin',
      'help.feature.databasePaketUpdate',
      'help.feature.databaseExtension',
    ],
  },
  {
    groupKey: 'help.group.view',
    features: [
      'help.feature.viewModes',
      // 4T-000085 (Epic 3E-000014): Live-Modus als vierter View-Modus.
      'help.feature.livePreview',
      // 4T-001050 (Epic 3E-000151): Mindmap als fuenfter View-Modus samt ihren
      // Darstellungs-Optionen, direkt hinter dem Live-Modus (gleiche Familie).
      'help.feature.mindmap',
      'help.feature.mindmapDisplay',
      // 4T-001653 (Epic 3E-000287): Canvas als sechster Ansichts-Modus, hinter
      // der Mindmap. Sie steht neben den abgeleiteten Sichten und nicht in
      // ihrer Reihe: Jene zeigen dasselbe Dokument in wachsender Abstraktion,
      // die Canvas ist eine eigene Arbeitsflaeche.
      'help.feature.canvas',
      // 4T-001703 (Epic 3E-000288): die drei Zeilen der zweiten Canvas-Stufe
      // unmittelbar hinter der Grundzeile, in der Reihenfolge, in der der
      // Anwender ihnen begegnet — erst die beiden Element-Arten, dann die
      // Ordnung, die ueber allen Arten gemeinsam gilt.
      'help.feature.canvasShapes',
      'help.feature.canvasGroups',
      'help.feature.canvasStacking',
      // 4T-001747 (Epic 3E-000289): die Verweis-Karten der dritten Canvas-Stufe,
      // hinter der Ordnung der Stufe 2. Sie sind eine eigene Arbeits-Form der
      // Flaeche und keine Verfeinerung einer der drei Zeilen darueber.
      'help.feature.canvasLinkCards',
      // 4T-001748 (Epic 3E-000289): die Bild-Karten derselben Stufe,
      // unmittelbar hinter den Verweis-Karten — beide sind Arbeits-Formen
      // derselben Karte und gehoeren nebeneinander.
      'help.feature.canvasImageCards',
      // 4T-001772 (Epic 3E-000290): die Karten-Liste der vierten Canvas-Stufe,
      // hinter den Bild-Karten. Liste, Bedienung ohne Maus und Suche in der
      // Flaeche sind EIN Arbeits-Weg und stehen deshalb in EINER Zeile; die
      // Reihenfolge folgt wie bei den Zeilen darueber den Stufen und nicht
      // dem Alphabet.
      'help.feature.canvasList',
      // 4T-001807 (Epic 3E-000292): die beiden Zeilen der sechsten Canvas-Stufe,
      // hinter der Karten-Liste der Stufe 4. Sie stehen NEBENeinander und in
      // dieser Reihenfolge, weil der Anwender ihnen so begegnet — erst gibt er
      // eine Flaeche aus, dann liest er eine fremde ein. Zwei Zeilen und nicht
      // eine, weil jede ein eigener Befehl mit eigenem Menue-Eintrag ist und
      // jeder Katalog-Schluessel zu genau einer Story gehoert (4S-000959 und
      // 4S-000960).
      'help.feature.canvasExportJson',
      'help.feature.canvasImportJson',
      // 4T-001847 (Epic 3E-000110): Die Kanban-Tafel als siebter Ansichts-Modus,
      // hinter der Canvas und ihren Stufen. Sie steht wie jene neben den
      // abgeleiteten Sichten und nicht in ihrer Reihe: Die Tafel ist eine
      // eigene Arbeits-Form desselben Dokuments. Die Zeile entsteht mit dem
      // Modus und nicht erst im Hilfe- und Handbuch-Task 4T-001854, weil der
      // Erweiterungs-Eintrag auf sie zeigt; jener Vorgang fuehrt sie weiter,
      // statt sie ein zweites Mal anzulegen.
      'help.feature.kanban',
      // 4T-001909 (Epic 3E-000318): die zweite Zeile der Tafel, direkt hinter
      // ihr — die Angaben auf der Karte samt Obergrenze, Archiv und Filter der
      // Stufe 2. Eine eigene Zeile statt einer immer längeren ersten, weil der
      // Anwender Termin, Obergrenze oder Archiv sonst nur über die Beschreibung
      // der Tafel fände; der Schlüssel gehört zur Story 4S-000979.
      'help.feature.kanbanCardDetails',
      // 4T-001960 (Epic 3E-000319): die beiden Zeilen der Stufe 3, direkt
      // dahinter — die Einstellungen der Tafel (Vorgaben und je Tafel) und die
      // Verbindung von Karte und Notiz (Notiz aus Karte, Angaben der verlinkten
      // Notiz, Verweise und Datum). Geschnitten nach der gemeinsamen Zusage wie
      // in Stufe 2, nicht je Stufe; Stories 4S-000987 und 4S-000984.
      'help.feature.kanbanBoardSettings',
      'help.feature.kanbanNotes',
      // 4T-002160 (Epic 3E-000149): Die Praesentation als achter Ansichts-Modus,
      // hinter der Tafel und aus demselben Grund neben den abgeleiteten Sichten.
      // Die Zeile entsteht mit dem Modus, weil der Erweiterungs-Eintrag auf sie
      // zeigt; der Hilfe- und Handbuch-Task 4T-002165 fuehrt sie weiter.
      'help.feature.presentation',
      // 4T-002285 (Epic 3E-000348): die Folien-Übersicht direkt hinter der
      // Ansicht, weil sie in ihr wirkt; eigene Zeile wie die Vorführung, weil
      // sie ein eigener Befehl mit eigenem Menü-Eintrag und eigener Story
      // (4S-001076) ist.
      'help.feature.presentationOverview',
      // 4T-002165 (Epic 3E-000149): Vorfuehrung und die beiden Ausgaben des
      // Foliensatzes direkt dahinter, je eine eigene Zeile wie die beiden
      // Austausch-Zeilen der Canvas: Jede ist ein eigener Befehl mit eigenem
      // Menue-Eintrag und gehoert zu genau einer Story (4S-001050, 4S-001054,
      // 4S-001057). In der Reihenfolge, in der der Anwender ihnen begegnet.
      'help.feature.presentationSlideShow',
      // 4T-002285 (Epic 3E-000348): die Stufe 2 in derselben Reihenfolge —
      // Vortrag mit zwei Bildschirmen (Vorführung im eigenen Fenster und
      // Referenten-Ansicht, eine Zusage, Story 4S-001075), Gestaltung der
      // einzelnen Datei (4S-001080) und eigene Themes (4S-001079), danach die
      // Ausgaben. Angaben je Folie, Trennung an Überschriften, Aufdecken,
      // Verkleinerung und Notizen im Export erweitern bestehende Zeilen.
      'help.feature.presentationPresenterView',
      'help.feature.presentationDesign',
      'help.feature.presentationThemes',
      'help.feature.presentationExportPdf',
      'help.feature.presentationExportHtml',
      // 4T-002294 (Epic 3E-000349): die PowerPoint-Datei des Foliensatzes.
      'help.feature.presentationExportPptx',
      // 4T-002295 (Epic 3E-000349): die Bilder des Foliensatzes.
      'help.feature.presentationExportImages',
      'help.feature.sourceToggles',
      // 4T-000290 (Epic 3E-000051): dynamische Sidebar (Seite, Reihenfolge,
      // Reiter-Gruppen) — Ansicht-Eigenschaft, die Panels selbst bleiben
      // in der Navigations-Gruppe.
      'help.feature.sidebarLayout',
      // 4T-000373 (Epic 3E-000069): Darstellung der Panel-Überschriften, direkt
      // hinter der Anordnung (beides Sidebar-Konfiguration).
      'help.feature.sidebarIconHeadings',
      // 4T-000475 (Epic 3E-000088): manuell einstellbare Panel-Höhen, direkt hinter
      // der Sidebar-Anordnung (beide steuern das Layout der Seitenleiste).
      'help.feature.panelHeights',
      // 4T-000856 (Epic 3E-000164): Bezugsgröße dieser Höhen (einzelnes Panel oder
      // Reiter-Gruppe), unmittelbar hinter den Höhen selbst.
      'help.feature.panelHeightMode',
      // 4T-000570 (Epic 3E-000104): Reihenfolge der Panel-Zugänge (Untermenü und
      // Statusbar-Leiste) — Anordnungs-Eigenschaft wie sidebarLayout/
      // panelHeights, die Panels selbst bleiben in der Navigations-Gruppe.
      'help.feature.panelToggleOrder',
      // 4T-000627 (Epic 3E-000119): benannte Sidebar-Varianten direkt hinter den
      // übrigen Anordnungs-Eigenschaften (Snapshots genau dieser Anordnung).
      'help.feature.sidebarVariants',
      // 4T-000699 (Epic 3E-000141): Ein-/Ausklappen ganzer Sidebar-Spalten direkt
      // hinter den übrigen Sidebar-Eigenschaften (Zustand über der Panel-
      // Sichtbarkeit, je Editor-Spalte).
      'help.feature.sidebarCollapse',
      // 4T-000523 (Epic 3E-000094): nutzerdefinierte Statusbar-Zugaenge direkt
      // hinter der Panel-Zugangs-Reihenfolge (gleiche Statusbar-Familie).
      'help.feature.statusbarCommandButtons',
      'help.feature.statusbarHideList',
      // 4T-001582 (Epic 3E-000283): Zusammenklappen der Statusleiste am Ende
      // der Statusbar-Familie. Es betrifft die Leiste als Ganzes, waehrend die
      // beiden Zeilen davor ihren Inhalt bestimmen; alle drei liegen im selben
      // Einstellungs-Abschnitt "Statusleiste".
      'help.feature.statusleisteFalten',
      // 4T-001766 (Epic 3E-000186): Darstellung nicht aktivierbarer
      // Schaltflaechen am Ende der Statusbar-Familie, hinter dem
      // Zusammenklappen. Beide betreffen die Leiste als Ganzes; das
      // Zusammenklappen antwortet auf ihre Breite, diese Zeile auf den Zustand
      // des Dokuments. Alle vier liegen im Einstellungs-Abschnitt
      // "Statusleiste".
      'help.feature.nichtAktivierbareSchalter',
      'help.feature.foldGutter',
      // 4T-002435 (Epic 3E-000375): Lage der Gliederungsspuren bei Listen
      // direkt hinter dem Gliederungs-Folding, dessen Spur sie verlegt. Die
      // Einstellungs-Zeile steht im Abschnitt "Darstellung" unmittelbar nach
      // der Gliederungs-Vorgabe.
      'help.feature.listFoldTrack',
      // 4T-000573 (Epic 3E-000105): dokument-gebundene Editor-Ansicht-Schalter
      // direkt hinter dem Gliederungs-Folding (gleiche Schalter-Familie); seit
      // 4T-002435 steht dazwischen allein die Lage seiner Spuren bei Listen.
      'help.feature.editorViewSettings',
      // 4T-000579 (Epic 3E-000106): Hervorhebung der Cursor-Zeile, direkt hinter
      // den uebrigen Editor-Ansicht-Schaltern.
      'help.feature.activeLine',
      'help.feature.zoom',
      // 4T-000384 (Epic 3E-000072): Inhalts-Breite der gerenderten Ansicht
      // direkt hinter dem Zoom (beides Größen-Steuerung der Ansicht).
      'help.feature.contentWidth',
      // 4T-000837 (Epic 3E-000161): Schriftart und -größe direkt hinter der
      // Inhalts-Breite — dieselbe Einstellungs-Gruppe „Darstellung", und
      // fachlich die dritte Größen-Steuerung neben Zoom und Breite.
      'help.feature.fonts',
      'help.feature.settings',
      'help.feature.focusMode',
      'help.feature.typewriterScroll',
      // 4T-000072 (Epic 3E-000013): Word Count in der Statusbar mit Detail-Dialog.
      'help.feature.wordCount',
      // 4T-000372 (Epic 3E-000069): Uhr-Panel direkt hinter der Wort-Statistik —
      // beides reine Anzeige-Funktionen ohne Dokument-Bezug.
      'help.feature.clock',
      // 4T-000373 (Epic 3E-000069): die drei Zeit-Werkzeuge des Uhr-Panels
      // schließen direkt an die Uhr an.
      'help.feature.clockAlarms',
      'help.feature.clockTimers',
      // 4T-000752 (Epic 3E-000146): Monatskalender als fuenfter Modus, direkt
      // hinter den uebrigen Zeit-Werkzeugen des Panels.
      'help.feature.clockCalendar',
      // 4T-000028 (Render-Lift 0.10.0): drei neue Features im Render-Pane.
      'help.feature.codeHighlight',
      'help.feature.katex',
      'help.feature.mermaid',
      // 4T-002617 (Epic 3E-000391): Gerüste und Bausteine der Mermaid-Diagramme.
      'help.feature.mermaidBuildingBlocks',
      // 4T-000065 (Epic 3E-000012): Scroll-Synchronisation in der Split-Ansicht.
      'help.feature.scrollSync',
      // 4T-000285 (Epic 3E-000050): Frontmatter-Zeile im Gerenderten.
      'help.feature.frontmatterDisplay',
      'help.feature.headingNumbering',
      // 4T-002630 (Epic 3E-000395): Titelbild über die Eigenschaft `cover`.
      'help.feature.coverImage',
    ],
  },
  {
    groupKey: 'help.group.navigation',
    features: [
      'help.feature.tabs',
      // 4T-000676 (Epic 3E-000130): Einfuege-Position neuer Reiter direkt hinter
      // dem Tab-Eintrag — sie gilt mit UND ohne Gruppen und steht deshalb vor
      // dem Gruppen-Eintrag.
      'help.feature.tabPlacement',
      // 4T-000462 (Epic 3E-000085): Tab-Gruppen direkt hinter dem Tab-Eintrag
      // (Struktur desselben Tab-Streifens).
      'help.feature.tabGroups',
      // 4T-000769 (Epic 3E-000158): Mehrfach-Auswahl unmittelbar hinter den
      // Gruppen — sie ist die Geste, mit der Mengen in Gruppen bewegt werden.
      'help.feature.tabSelection',
      // 4T-000579 (Epic 3E-000106): Ecken-Form der Reiter, direkt hinter den
      // Tab-Eintraegen (dieselbe Leiste, reine Darstellungs-Option).
      'help.feature.roundedTabs',
      'help.feature.multiWindow',
      // 4T-001740 (Epic 3E-000308): «Neues Fenster» zwischen den beiden
      // Nachbarn — es erzeugt ein Fenster wie der Reiter-Weg darueber, aber
      // ein leeres, und steht VOR der neuen Applikation, weil das die
      // Reihenfolge im Datei-Menue ist (Entscheidung E4 des Epics).
      'help.feature.newWindow',
      // 4T-000321 (Epic 3E-000057): logische Applikationen (Mehrfachstart).
      'help.feature.multiApp',
      // 4T-000326 (Epic 3E-000058): Bereiche und Zuletzt-geoeffnete-Bereiche.
      'help.feature.area',
      'help.feature.recentAreas',
      // 4T-001366 (Epic 3E-000171): Start-Seite eines Bereichs, direkt hinter den
      // Bereichs-Einstiegen — sie wirkt genau in dem Moment, den jene eroeffnen.
      'help.feature.areaStartPage',
      // 4T-000632 (Epic 3E-000102): mitgelieferte Demo-Area, direkt hinter den
      // Bereichs-Einstiegen (sie erzeugt und oeffnet einen Bereich).
      'help.feature.demoArea',
      // 4T-000329 (Epic 3E-000059): Bereichs-Panel (Ordnerbaum plus Dateiliste).
      'help.feature.areaPanel',
      // 4T-001352 (Epic 3E-000170): Anlegen sowie Umbenennen und Loeschen im
      // Bereichs-Panel, direkt hinter dem Panel selbst — beide sind keine eigene
      // Sicht, sondern das, was sich im gezeigten Bestand tun laesst. Der Schnitt
      // in zwei Eintraege folgt dem Schnitt der beiden Stories.
      'help.feature.areaFileCreate',
      'help.feature.areaFileRenameDelete',
      // 4T-001732 (Epic 3E-000306): Kopieren im Bereichs-Panel, unmittelbar
      // hinter den beiden Nachbarn derselben Menue-Gruppe. Es ist die vierte
      // Handhabung desselben Bestands und steht deshalb bei ihnen und nicht
      // bei den Datei-Kommandos der Anwendung.
      'help.feature.areaFileCopy',
      // 4T-000437 (Epic 3E-000081): Kalender-Panel der Journale, direkt hinter
      // dem Bereichs-Panel (beide bereichsgebundene Einstiegs-Panels).
      'help.feature.journalCalendar',
      // 4T-000621 (Epic 3E-000117): Bereichs-Statistik schliesst den Block der
      // bereichsgebundenen Eintraege ab — sie wertet genau den Datei-Raum
      // aus, den die Eintraege davor eroeffnen und anzeigen.
      'help.feature.areaStats',
      // 4T-001603 (Epic 3E-000191): My Extended Memory unmittelbar hinter der
      // Bereichs-Statistik — dieselbe Art von Sicht, eine Stufe weiter: jene
      // wertet den geoeffneten Bereich aus, diese haelt den eingetragenen
      // Bestand ueber alle Arbeitsbereiche, Bereiche, Buecher und Regale.
      'help.feature.myExtendedMemory',
      'help.feature.outline',
      'help.feature.backlinks',
      // 4T-000073 (Epic 3E-000013): Outgoing-Links-Sidebar.
      'help.feature.outgoingLinks',
      // 4T-000457 (Epic 3E-000084): Graphenansicht — beide Formen direkt hinter
      // den Link-Beziehungs-Panels (Backlinks/Outgoing-Links).
      'help.feature.areaGraph',
      'help.feature.fileGraph',
      // 4T-000052 (Epic 3E-000010): Aliases als alternative Wiki-Link-Ziele.
      'help.feature.aliases',
      // 4T-000058 (Epic 3E-000011): Wiki-Link-Anker, Wiki-Embeds und Tag-System.
      'help.feature.wikiLinkAnchors',
      'help.feature.wikiEmbeds',
      // 4T-001457 (Epic 3E-000190): Bereichs-Verknuepfungen direkt hinter den
      // Wiki-Link-Formen — sie sind eine weitere Form desselben Verweises.
      'help.feature.areaLinks',
      // 4T-000342 (Epic 3E-000061): Unterseiten direkt im Vernetzungs-Cluster
      // hinter Wiki-Links/Embeds.
      'help.feature.subpages',
      'help.feature.subpagesNavigation',
      'help.feature.tags',
      // 4T-001532 (Epic 3E-000175): Die Umbenennung steht unmittelbar hinter dem
      // Tag-System — sie ist dessen Pflege-Seite und ohne es sinnlos.
      'help.feature.tagRename',
      'help.feature.anchorLinks',
      'help.feature.links',
      // 4T-000075/4T-000078/4T-000079 (Epic 3E-000013): Lesezeichen-Sidebar mit
      // Tree-Struktur, Ordnern und Drag-and-Drop.
      'help.feature.bookmarks',
      // 4T-000613 (Epic 3E-000115): Bereichs-Lesezeichen direkt hinter den
      // allgemeinen Lesezeichen (zweiter Abschnitt desselben Panels).
      'help.feature.areaBookmarks',
      // 4T-002642/4T-002643 (Epic 3E-000397): Vor und Zurueck zwischen
      // besuchten Stellen, hinter dem Lesezeichen-Paar (das zusammen bleibt).
      'help.feature.navigationHistory',
    ],
  },
  {
    groupKey: 'help.group.general',
    features: [
      'help.feature.theme',
      // 4T-000467 (Epic 3E-000086): Farbschemas neben Theme (app-weite Darstellung).
      'help.feature.colorSchemes',
      'help.feature.languages',
      'help.feature.menuBar',
      // 4T-000209 (Epic 3E-000015): konfigurierbare Tastenkuerzel als
      // app-weite Eigenschaft, neben Theme/Sprachen/Menueleiste.
      'help.feature.customHotkeys',
      // 4T-000523 (Epic 3E-000094): Makros als app-weite Bedien-Eigenschaft
      // neben den konfigurierbaren Tastenkuerzeln (Registrierungs-Kniff:
      // jedes Makro ist ein regulaeres Kommando).
      'help.feature.macros',
      // 4T-002353 (Epic 3E-000184): die Workflows direkt hinter den Makros —
      // beide buendeln wiederkehrende Handgriffe, und ein Workflow ruft Makros
      // als Schritt auf. Die Grundzeile zuerst, danach Start, Ordner samt Menue,
      // die Seite der Laeufe und die Hilfe im Editor.
      // 4T-002427 (Epic 3E-000366): die Zeilen der Stufe 2 jeweils hinter der
      // Zeile der Stufe 1, an die sie anschliessen — Pflege-Befehle hinter der
      // Grundzeile, Zeitplan und Scharf-Schaltung hinter dem Start, verknuepfte
      // Bereiche hinter dem Ordner, Meldungen und Statusleisten-Element hinter
      // der Seite der Laeufe.
      // 4T-002466 (Epic 3E-000367): die Zeilen der Stufe 3 — Bedingungen,
      // Schleife und Skript-Schritt hinter den Pflege-Befehlen (Befehle des
      // Blocks), die Ereignisse hinter dem Zeitplan (Start-Art ohne Zuschauer).
      // 4T-002549 (Epic 3E-000368): die Zeilen der Stufe D hinter dem
      // Skript-Schritt, als letzte Befehle des Blocks.
      'help.feature.workflows',
      'help.feature.workflowMaintenance',
      'help.feature.workflowConditions',
      'help.feature.workflowLoop',
      'help.feature.workflowScript',
      'help.feature.workflowDbRecords',
      'help.feature.workflowDbQuery',
      'help.feature.workflowDbLoop',
      'help.feature.workflowDbForms',
      'help.feature.workflowStart',
      'help.feature.workflowSchedule',
      'help.feature.workflowEvents',
      'help.feature.workflowArming',
      'help.feature.workflowFolder',
      'help.feature.workflowLinked',
      'help.feature.workflowRuns',
      'help.feature.workflowStatusbar',
      'help.feature.workflowEditor',
      // 4T-000296 (Epic 3E-000052): das Erweiterungs-System als app-weite
      // Eigenschaft (Schalten interner Erweiterungen).
      'help.feature.extensions',
      // 4T-001883 (Epic 3E-000185): die Arbeitsmodi unmittelbar hinter dem
      // Eintrag zum Schalten der internen Erweiterungen — sie setzen genau
      // dessen Schalter gebuendelt und haben ohne ihn keinen Gegenstand. Die
      // eigenen Modi folgen den festen, weil sie auf deren Mechanik aufsetzen.
      'help.feature.extensionModes',
      'help.feature.extensionModesOwn',
      // 4T-000301 (Epic 3E-000053): externe Erweiterungen (Installieren,
      // Vertrauens-Ablauf, Erweiterungs-API) direkt neben dem internen
      // Erweiterungs-Eintrag.
      'help.feature.extensionsExternal',
      // 4T-000892 (Epic 3E-000168, Befund L-10): das Erstellen eigener externer
      // Erweiterungen hatte eine Handbuch-Seite, aber keinen Katalog-Eintrag.
      // Direkt hinter dem Eintrag zu den externen Erweiterungen, deren
      // Entwickler-Sicht er bildet.
      'help.feature.extensionsDev',
      // 4T-000216 (Epic 3E-000042): das Handbuch selbst als Katalog-Eintrag.
      'help.feature.manual',
      // 4T-001090 (Epic 3E-000127): die Produkt-Tour direkt hinter dem Handbuch-
      // Eintrag. Beide sind Hilfe-Zugaenge ohne eigene Syntax und ohne
      // Konfiguration; die Tour fuehrt vor, was das Handbuch erklaert.
      'help.feature.tour',
      // 4T-001996 (Epic 3E-000188): die portable Fassung als Eigenschaft der
      // ganzen Anwendung — wo sie ihre Daten ablegt und wie sie mitwandert —,
      // deshalb in «Allgemein» und nicht bei einer einzelnen Bedien-Funktion.
      // Am Ende der Gruppe, weil sie keine Funktion im Programm ist, sondern
      // die Form, in der es vorliegt.
      'help.feature.portableVersion',
    ],
  },
];

module.exports = { HELP_FEATURE_GROUPS };
