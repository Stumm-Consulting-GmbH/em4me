# Handbuch

![EM4me](../assets/em4me-logo.svg)

_extended memory for me_

Willkommen im Handbuch von EM4me. Diese Überblicksseite ist der Einstieg; jeder Bereich öffnet als eigener Tab und lässt sich wie jeder andere Tab verschieben, in die zweite Spalte legen oder neben der eigenen Arbeit offen halten.

**Zum ersten Mal hier?** Die Produkt-Tour zeigt in elf Stationen am laufenden Programm, was diese Anwendung ausmacht, und deutet dabei jeweils auf das Bedienelement, um das es geht. Beim ersten Programmstart läuft sie von selbst an, danach startet „Hilfe → Produkt-Tour“ sie erneut; abbrechen lässt sie sich jederzeit. Das Handbuch beantwortet die gezielten Fragen, die danach kommen.

## Nachschlagen

- [Nutzen und Arbeitsweise](benefits.md) — wozu die Anwendung taugt: die Arbeitsformen vom Reiter bis zum Bücherregal und der Umfang der Markdown-Sprache.
- [Funktionen](functions.md) — alle Funktionen der App als Tabelle: was sie tun und wie sie erreichbar sind.
- [Tastenkürzel](shortcuts.md) — die aktuell wirksamen Tastenkürzel, inklusive eigener Umbelegungen.

## Markdown schreiben

- [Markdown-Basis](markdown-basics.md) — der Markdown-Kern: Überschriften, Betonung, Listen, Tabellen, Links, plus CommonMark-Besonderheiten.
- [Editor-Kontextmenü](context-menu.md) — Formatieren per Rechtsklick: Menü-Aufbau, Selektions-Semantik, Umschalter mit Häkchen, Read-only und Live-Modus.
- [Format-Toolbar](toolbar.md) — Formatieren per Schaltfläche: Sichtbarkeit im Edit-Modus, Zustands-Anzeige, Überschrift-Menü, Tabellen-Raster, eigene Belegung.
- [Block-Konstrukte](blocks.md) — Callouts, Custom Containers, Definitionslisten, Line Blocks, Fußnoten, Inhaltsverzeichnis-Block.
- [Inline-Konstrukte](inline.md) — Highlight, Tief-/Hochstellen, Unterstreichen, Spoiler, Critic Markup, Spans und Abkürzungen.
- [Bilder](images.md) — Bild-Syntax, Größenangaben, Implicit Figures, Bild vergrößern.
- [Anlagen](attachments.md) — Dateien einfügen und hineinziehen: Ablage-Ort samt Einstellung, Namensvergabe, Öffnen in der Standardanwendung.
- [Mathematik und Diagramme](math-diagrams.md) — KaTeX-Formeln, Mermaid-Diagramme, Code-Blöcke mit Syntax-Highlighting.
- [Emoji](emoji.md) — Shortcode-Funktionsweise und kuratierte Code-Auswahl.
- [Perspective Table](perspective-table.md) — Tabellen mit mehrzeiligen Block-Zellen: Syntax, Beispiele, Sortierung, Export.

## Aufgaben, Termine und Zeit

- [Aufgaben-Listen](tasks.md) — Task-Listen mit Standard- und erweiterten Status.
- [Erinnerungen](reminders.md) — Melde-Zeitpunkte auf Aufgaben mit ⏰: Benachrichtigungs- und Nachhol-Dialog in allen Fenstern mit Herkunfts-Angabe, Erinnerungs-Liste; die Meldung läuft nur bei laufender App.
- [Ereignisse](events.md) — Termine, Geburtstage und Jahrestage im Dokument: Ereignis-Block mit Zeitdifferenz-Staffelung, Meilensteinen, Filtern und sechs Ansichten, Aggregation über Frontmatter, Verknüpfungen.
- [Kalender-Systeme](custom-calendars.md) — frei definierbare Zeitrechnungen je Bereich: Blöcke mit parallelen Kalendern, Ebenen mit fünf Beziehungs-Typen, Epochen, Umrechnung, mitgelieferte Vorlagen, Wert-Syntax im Dokument und Picker.

## Metadaten, Daten und Abfragen

- [Frontmatter und Properties](frontmatter.md) — YAML-Metadaten und die Properties-Sidebar.
- [Eigenschafts-Profile](property-profiles.md) — zentrale Feld-Definitionen mit Typ, Wertebereich und Vorgabe-Wert: Profil-Dateien, Zuordnung über Feld, Schlagwort und Ordner, Standard-Profil, Vererbung zwischen Profilen, Wertevorräte aus Notiz und Abfrage, Profil-Symbol am Dokument, Wirkung in beiden Eigenschafts-Editoren.
- [Block-Eigenschaften](block-properties.md) — typisierte Eigenschaften pro Block-Anker: Panel mit Cursor-Folge, verwaiste Daten, Anker umbenennen, Indikator am Block.
- [Perspective-Abfrage](frontmatter-query.md) — dynamische Listen und Tabellen aus Dateien, Blöcken, Aufgaben und Datensätzen: Klausel-Sprache, Quellen samt Ausschluss der Vorlagen, Datei-Felder, die Datensatz-Ebene mit Verknüpfung über Verweis-Felder und Hierarchien, Funktionen, Sortierung, Gruppierung und Aggregation mit `GROUP BY` und `HAVING`, Mehrspaltigkeit, Darstellungsform mit dem Baum und den Diagrammen, Export.
- [Dashboards](dashboards.md) — Kacheln mit Abfrage-Ergebnissen in Zeilen: Filter am Kopf mit Platzhaltern in den Abfragen, Kennzahl, Liste, Tabelle, Balken, Kreis und Text, Breiten im Zwölfer-Raster, Kachel mit Abfrage-Datei, Kommentar-Zeilen, Hinweise und Fehler-Kacheln, Ansichten, Druck und Export, Abgrenzung zur Ansicht «Dashboard» der Ereignisse.
- [Perspective Datatable](datatable.md) — typisierte Datentabelle mit Rechenfunktionen: Spalten-Typen, Aggregate, berechnete Spalten, Grid-Bearbeitung, Sortieren und Filtern.
- [Formel-Bibliothek](formula-library.md) — fertige Formeln für jeden Rechen-Ort: Feuchte und Taupunkt, Finanzmathematik, Prozentrechnung, Einheiten-Umrechnung, Body-Mass-Index und Naturkonstanten, je mit Angaben, Einheiten, Beispiel, Quelle und Gültigkeitsbereich, dazu die Grundfunktionen und Konstanten des Kerns und der Schalter der Erweiterung.
- [Diagramme zu Tabellen](charts.md) — die Werte einer Datentabelle als Linie, Balken, Kreis oder Donut: Name der Tabelle, Angaben des Blocks, Datenreihen aus Spalten oder Zeilen, Tabelle in einem anderen Dokument, Hinweise, Farben, Drucken und Export.
- [Datenbank](database.md) — Tabellen mit eigener Datei: Definition im Frontmatter, acht Spalten-Typen mit typ-eigenen Angaben, Beschriftung in mehreren Sprachen, Datensatz-Kennung mit fachlichem Schlüssel, Beziehungen zwischen Tabellen mit Lösch-Schutz, Prüfregeln und bedingte Bearbeitbarkeit, der Steckbrief der Datenbank, die Datensätze im Datenblock samt ihrer Anzeige, ihre Auffindbarkeit über Suche, Verweise und Abfragen, die Abfrage-Datei als benannte Abfrage, die Maske zum Anlegen, Ändern und Löschen einzelner Datensätze samt der Maske als Datei, die Listen-Maske zur Pflege vieler Datensätze in einem Gitter und die Berechtigungen über Rollen im Steckbrief, das Speichern durch die Anwendung, die Änderungsbelege und die Sperren, die Konsistenz-Prüfung über den Bestand und der Verwendungsnachweis, die Aufteilung großer Bestände auf mehrere Dateien, die Kartei-Form mit einem eigenen Dokument je Datensatz, der Bereich als Datenbank mit seiner Übersicht samt dem Abschnitt der Abfragen, das Abschalten der Datenbank, das nachträgliche Ändern von Feldern samt Schema-Stand, das Aus- und Einlesen als CSV-Datei, der Weg von der Datentabelle zur Datenbank-Tabelle, der Wechsel der Ablage-Form und die Weitergabe als Paket samt Einlesen und Aktualisieren.
- [Skript-Blöcke](scripts.md) — JavaScript im Dokument: isolierte Sandbox, Vertrauensmodell mit Standard aus, lesende pq-API mit Daten-, Ausgabe- und Helfer-Funktionen, Beispiele.

## Vernetzen und organisieren

- [Vernetzung](linking.md) — Wiki-Links, Anker, Embeds, Tags und Autocomplete.
- [Unterseiten](subpages.md) — Seiten-Hierarchie über den Dateinamen: Trennzeichen ∕ (U+2215), relative Links, Breadcrumb und Umbenennen mit Kaskade.
- [Teilung großer Dokumente](document-parts.md) — sehr große Dokumente liegen in mehreren Dateien und werden als eines geführt: Schwelle, Schnitt an Überschriften, Namensform mit • (U+2022), fehlende Teile und das Wiedervereinen.
- [Graphenansicht](graph.md) — Link-Beziehungen als interaktiver Graph: Bereichs-Graph als Tab, Datei-Graph als Panel mit Tiefe und Richtung.
- [Lesezeichen](bookmarks.md) — Dateien in zwei Abschnitten merken: allgemeine und bereichsgebundene Lesezeichen mit relativen Pfaden, Anlage, Umwandeln, Reihenfolge.
- [Vorlagen](templates.md) — Markdown-Vorlagen anwenden: Vorlagen-Ordner mit Bereichs-Übersteuerung, Ausschluss der Vorlagen aus Abfragen, Platzhalter mit Dialogen, Cursor-Ziel, Ordner-Regeln.
- [Journale](journals.md) — periodische Dokumente je Bereich: Regale und Granularitäten, Ordner- und Namens-Schemata, Kalender-Panel, Navigations-Block, automatische Datums-Eigenschaften.
- [Bücher](books.md) — mehrere Dateien als Buch mit erklärter Lese-Ordnung: Buch-Ordner mit Begleitdatei, Inhaltsverzeichnis mit Struktur-Pflege, Leseführung über Kapitel-Grenzen, Verschieben mit Nachführung, Reparatur fehlender Kapitel, Einstellungen von Buch und Regal mit den eigenen Angaben.
- [Applikationen, Fenster und Bereiche](apps-windows.md) — Mehrfachstart, Fenster-Verwaltung und die Titel-Systematik.
- [My Extended Memory](my-extended-memory.md) — eine gemeinsame Sicht auf die selbst eingetragenen Arbeitsbereiche, Bereiche, Bücher und Bücherregale: Eintragen aus Vorschlag oder Ordner-Dialog, Kennzahlen mit ihrem Stand, Detail-Sicht je Gefäß-Art, Zugang zum Ausgeben und Einlesen der eigenen Einrichtung.
- [Dokument-Historie](history.md) — Änderungen protokollieren: Markdown-Data-Begleitdatei, Schalter auf drei Ebenen, Revisionen vergleichen und wiederherstellen.
- [Dokument-Notizen](notes.md) — eine Notiz je Dokument: Sidebar-Panel mit umschaltbarer Vorschau, automatisches Speichern in der Begleitdatei, Abgrenzung zur Historie.

## Oberfläche, Werkzeuge und Erweiterungen

- [Ansichten und Darstellung](views-display.md) — Ansichten je geöffnetem Dokument und Erscheinungsbild der App: die acht Ansichten samt Live-Modus, Editor-Darstellung, Theme und Fokus-Modus, Zoom, Inhalts-Breite und Schriften, Statusleiste, Einstellungen, Sprache und Menüleiste.
- [Mindmap-Ansicht](mindmap.md) — Überschriften und Listen eines Dokuments als Karte: Lage der Wurzel in fünf Richtungen, Klappen, Zoom, Notizen am Knoten, Sprung zur Quelle, Suche in der Karte, Vorgabe je Dokument.
- [Canvas-Fläche](canvas.md) — Karten und Verbindungen frei auf einer Fläche im Dokument: Fläche anlegen, Canvas-Ansicht, Reiter mehrerer Flächen, Karten und Verbindungen bedienen, Block außerhalb der Ansicht, Speicherformat.
- [Kanban-Tafel](kanban.md) — die Aufgaben eines Dokuments als Tafel: Tafel anlegen und umwandeln, Spalten und Karten bedienen, Verschieben mit der Maus, die Spalte, die abhakt, Termine und Tags auf der Karte, Obergrenze je Spalte, Archiv, Karten filtern, Einstellungen der Tafel, Notiz aus einer Karte, Angaben der verlinkten Notiz, Verweise und Datum auf der Karte, Speicherformat, Abgrenzung zur Aufgaben-Abfrage.
- [Präsentation](presentation.md) — ein Dokument als Foliensatz: Kennzeichen und Trenn-Regel, Steuer-Schlüssel im Kopf, drei Themes und eigene Werte, Hintergrundbild und Zweiteilung, Seitenzahl, Kopf- und Fußzeile, Angaben je Folie und Trennung an Überschriften, eigene Themes und der Dialog zur Gestaltung, Sprecher-Notizen, die Ansicht Folien, Folien-Übersicht, Vorführung im Vollbild, Aufdecken von Listen, Vorführung im eigenen Fenster und Referenten-Ansicht, Export als PDF und als HTML-Seiten mit wählbaren Notizen, als PowerPoint-Datei stets mit Notizen und als Bilder, Verträglichkeit mit anderen Werkzeugen.
- [Sidebar](sidebar.md) — Panels anordnen: Seitenwahl, Reihenfolge, Reiter-Gruppen, Breiten.
- [Farbschemas](color-schemes.md) — Farben über benannte Slots: Modus-Zuordnung, eigene Schemas als Kopie, Live-Vorschau, Grenzen.
- [Werkzeuge](tools.md) — Markdown-Linter, Suche mit Regex, Suchen und Ersetzen, Tabellen-Editor.
- [Kommando-Platzierung](command-placement.md) — Kommandos als dauerhafte eigene Zugänge: Statusbar-Buttons, Ausblende-Liste, Kontextmenü-Einträge, Makros.
- [Workflows](workflows.md) — wiederkehrende Handgriffe als Markdown-Datei mit festen Befehlen: Aufbau und Befehls-Zeilen, Prüfen vor dem Laufen, die Befehle für Dateien, Inhalte und Anwendung, Pflege-Befehle, Quellen und Platzhalter, Start-Wege, Bedingungen und Wiederholungen, Skript-Schritt, Datenbank-Befehle, Text-Befehle und Dateien der Datenbank, Zeitplan und Scharf-Schaltung, Ereignisse, Workflow-Ordner und Menü, Workflows verknüpfter Bereiche, Lauf-Stand mit Journal und die Seite Workflow-Läufe, Grenzen.
- [Erweiterungen](extensions.md) — Funktionen einzeln ein- und ausschalten: Kategorien, Arbeitsmodi samt eigenen Modi, Abhängigkeiten, Wirkung des Aus-Zustands.
- [Einstellungen exportieren und importieren](setup-exchange.md) — die eigene Einrichtung mitnehmen: Auswahl der Datenarten samt einzelner Kalender-Blöcke, Aufbau der Austausch-Datei, Vorschau vor der Übernahme, Zusammenführung mit vorhandenen Werten, Fassungs-Verträglichkeit.
- [Eigene Oberflächen-Sprache](custom-locale.md) — die Oberfläche selbst übersetzen: Vorlage herunterladen, im eigenen Editor übersetzen, einspielen und prüfen, auswählen, Rückfall auf Englisch, Aktualisieren und Entfernen, Ablage der Sprachdatei.
- [Installierte Fassung](installed-version.md) — EM4me mit dem Installations-Assistenten: die Seiten des Assistenten, die Datei-Zuordnung als Wahl vor der Installation, Installation über eine frühere Fassung, die Zuordnung später in Windows ändern, Entfernen.
- [Portable Fassung](portable-version.md) — EM4me ohne Installation: Starten der Programmdatei, der Daten-Ordner neben ihr und das Mitnehmen, Ort der Daten unter „Hilfe → Über…“, erster Start und Mitnehmen der eigenen Einrichtung, Verhalten am nicht beschreibbaren Ort, was auf dem Rechner bleibt, Unterschiede zur installierten Fassung.
- [Erweiterungen erstellen](extensions-dev.md) — eigene externe Erweiterungen entwickeln: Manifest, Erweiterungs-API, Referenz-Beispiel, Sicherheits-Hinweise.

## Tipps zur Nutzung

- Alle Handbuch-Seiten sind schreibgeschützt; die Ansichten (Gerendert, Geteilt, Quellcode, Live und Mindmap) stehen frei zur Wahl.
- In der **geteilten Ansicht** stehen Markdown-Quelltext und gerendertes Ergebnis nebeneinander — ideal, um die Syntax-Beispiele der Themen-Seiten direkt mit ihrem Ergebnis zu vergleichen.
- Das **Inhaltsverzeichnis** in der Sidebar navigiert innerhalb einer Seite, die **Volltextsuche** (Standard `Strg+F`) durchsucht sie.
- Beim Sprachwechsel über die Statusbar wechseln offene Handbuch-Seiten direkt mit.
- Neuigkeiten, Roadmap und aktuelle Version stehen auf der Produkt-Webseite [em4me.ch](https://em4me.ch/de/). Der Link öffnet im Standard-Browser.
