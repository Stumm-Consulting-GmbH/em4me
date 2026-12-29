# Ansichten und Darstellung

Wie ein Dokument erscheint, entscheiden zwei Ebenen. Die **Ansicht** gehört zum einzelnen geöffneten Dokument: Sie legt fest, ob das Dokument gerendert, als Quelltext, geteilt oder live gezeigt wird. Das **Erscheinungsbild** gilt für die ganze Anwendung: Theme, Zoom, Inhalts-Breite und Schriften. Diese Seite führt beide Ebenen zusammen und nennt zu jeder Einstellung ihren Ort.

## Die acht Ansichten

Jedes geöffnete Dokument steht in genau einer von acht Ansichten. Der gewählte Modus gilt je geöffnetem Dokument, nicht global: Ein Dokument darf gerendert offen sein, während daneben ein zweites im Quelltext bearbeitet wird.

| Ansicht       | Was sie zeigt                                          | Standard-Kürzel |
| ------------- | ------------------------------------------------------ | --------------- |
| **Gerendert** | nur das formatierte Ergebnis                           | `Strg+1`        |
| **Geteilt**   | Quelltext und Ergebnis nebeneinander                   | `Strg+2`        |
| **Quellcode** | nur den Markdown-Quelltext                             | `Strg+3`        |
| **Live**      | den Quelltext, formatiert direkt in der Bearbeitung    | `Strg+4`        |
| **Mindmap**   | die Struktur des Dokuments als Karte statt als Text    | `Strg+5`        |
| **Canvas**    | eine Fläche mit Karten und Verbindungen aus dem Dokument | `Strg+6`        |
| **Tafel**     | die Aufgaben des Dokuments als Kanban-Tafel              | `Strg+7`        |
| **Folien**    | die Folien einer Präsentation, eine nach der anderen     | `Strg+8`        |

Umgeschaltet wird über die Schaltflächen in der Statusleiste oder über den Kopf des Ansicht-Menüs; die Mindmap steht im Menü und auf ihrem Kürzel, nicht in der Statusleiste, die Canvas-Schaltfläche bleibt gedämpft, solange das Dokument keine Canvas-Fläche trägt, die Tafel-Schaltfläche ebenso, solange das Dokument keine Kanban-Tafel ist, und die Folien-Schaltfläche, solange es keine Präsentation ist. Welche Ansicht ein neu geöffnetes Dokument bekommt, stellt der Bereich „Verhalten" der Einstellungen ein.

### Live-Modus

Der Live-Modus rendert das Markdown unmittelbar im Editor: Fett und kursiv, Links, Tabellen, Code, Bilder, KaTeX-Formeln und Mermaid-Diagramme erscheinen so, wie sie im gerenderten Ergebnis aussehen. Steht der Cursor in einer Zeile, zeigt genau diese Zeile ihre rohe Quelle und bleibt damit bearbeitbar. So entfällt der Wechsel zwischen Schreiben und Nachsehen. Im Schriftbild bleiben Unterschiede zur gerenderten Ansicht: Zitate und HTML-Kommentare stehen hier kursiv, Code im Fließtext sowie Einfügungen und Löschungen in Critic Markup haben keine farbige Fläche.

**Tabellen in Pipe-Syntax sind von dieser Regel ausgenommen.** Sie bleiben gesetzt stehen, auch wenn die Schreibmarke in ihnen steht: Ein Klick trifft die Zelle, Tabulator und Pfeiltasten führen von Zelle zu Zelle, und Getipptes landet an der richtigen Stelle des Quelltextes. Wer die Roh-Syntax einer Tabelle braucht — die Trennerzeile mit ihren Ausrichtungs-Doppelpunkten etwa —, wechselt dafür in die Quellcode- oder die geteilte Ansicht. Eine [Perspective Table](perspective-table.md) dagegen klappt beim Klick als Quelltext auf, und die Schreibmarke steht in der Zeile der angeklickten Zelle; das geschieht auch bei ausgeschaltetem Bearbeiten. Ein Klick auf einen Verweis in einer Zelle öffnet stattdessen sein Ziel.

**In der Zelle schreiben.** Der Tabulator in der letzten Zelle der letzten Zeile legt eine neue Zeile mit derselben Spaltenzahl an und setzt die Schreibmarke in deren erste Zelle, genau wie in der Quellcode-Ansicht; Umschalt+Tabulator legt keine an. Was in einer Zelle getippt ist, wird übernommen, auf welchem Weg die Zelle auch verlassen wird: mit Eingabetaste, Tabulator oder Pfeiltaste, mit einem Klick in eine andere Zelle oder irgendwo außerhalb der Tabelle, beim Speichern, beim Wechsel des Dokuments oder der Ansicht und beim Schließen des Dokuments. Escape verwirft die Eingabe der Zelle. Solange eine Zelle geöffnet ist, nimmt Strg+Z das darin Getippte zurück; das Rückgängig im Dokument wirkt, sobald die Zelle verlassen ist.

**Rechtsklick in eine Zelle.** Er setzt die Schreibmarke in die angeklickte Zelle und öffnet dort das [Kontextmenü](context-menu.md); dessen Funktionen, etwa die des Untermenüs **Tabelle**, wirken an dieser Stelle. Eine laufende Eingabe bleibt dabei erhalten.

**Vorschläge in der Zelle.** Nach `[[` und `#` erscheint an der Zelle dieselbe [Vorschlagsliste](linking.md) wie im Fließtext, mit denselben Einträgen in derselben Reihenfolge. Pfeil hoch und runter wählen, die Eingabetaste übernimmt, Escape schließt nur die Liste und lässt die Zelle offen; solange die Liste offen ist, führen Pfeiltasten und Eingabetaste nicht in eine andere Zelle. Aufgaben-Marker werden in der Zelle nicht vorgeschlagen, weil eine Tabellenzeile keine Aufgabenzeile ist. Dieselbe Liste erscheint in einer Text-Zelle der [Perspective Datatable](datatable.md), dort auch in der geteilten Ansicht.

**Links im Fließtext sind dauerhaft gekennzeichnet.** Sie tragen ihre Unterstreichung ständig, ohne dass die Maus darüber stehen muss — Wiki-Links wie Markdown-Links, auf ein Dokument wie auf eine Adresse nach außen. Die gerenderte Ansicht unterstreicht einen Link weiterhin erst beim Überfahren mit der Maus; in der Ansicht, in der geschrieben wird, soll dagegen ohne Zutun zu sehen sein, dass hinter einem Text ein Link steht. In der Zeile mit der Schreibmarke steht die rohe Auszeichnung wie gewohnt.

### Mindmap

Die Mindmap zeigt Überschriften und Listen des Dokuments als Baum, den Fließtext als Notiz am Knoten. Sie gehört zur gleichnamigen Erweiterung und entfällt mit ihr; Aufbau, Bedienung, die Suche in der Karte, die fünf Lagen der Wurzel und die Vorgabe je Dokument beschreibt die Seite [Mindmap-Ansicht](mindmap.md).

### Canvas

Die Canvas zeigt eine Fläche mit Karten und Verbindungen, die im Dokument selbst liegt. Sie gehört zur gleichnamigen Erweiterung und entfällt mit ihr; sie ist zudem dokument-abhängig und nur wählbar, wenn das Dokument eine Canvas-Fläche enthält. Aufbau, Bedienung, mehrere Flächen und das Speicherformat beschreibt die Seite [Canvas-Fläche](canvas.md).

### Tafel

Die Tafel zeigt die Aufgaben des Dokuments als Kanban-Tafel: die benannten Listen des Dokuments als Spalten, die Aufgaben-Zeilen darin als Karten. Sie gehört zur Erweiterung „Kanban" und entfällt mit ihr; wie die Canvas ist sie dokument-abhängig und nur wählbar, wenn das Dokument das Kopf-Kennzeichen einer Tafel trägt. Anlegen und Umwandeln, die Bedienung von Karten und Spalten, das Verschieben mit der Maus, Termine, Tags, Obergrenze, Archiv und Filter, die Einstellungen der Tafel, die Verbindung von Karte und Notiz sowie das Speicherformat beschreibt die Seite [Kanban-Tafel](kanban.md).

### Folien

Die Ansicht Folien zeigt eine Präsentation Folie für Folie, mit Zähler und Blättern; aus ihr heraus starten die Folien-Übersicht, die Vorführung im Vollbild oder im eigenen Fenster und die Referenten-Ansicht. Sie gehört zur Erweiterung „Präsentations-Ansicht" und entfällt mit ihr; wie Canvas und Tafel ist sie dokument-abhängig und nur wählbar, wenn das Dokument das Kennzeichen `presentation: true` im Kopf trägt. Trenn-Regel, Steuer-Schlüssel, Angaben je Folie, Themes samt eigenen Themes, Sprecher-Notizen, Vorführung, Referenten-Ansicht und die Exporte des Foliensatzes als PDF, HTML-Seiten, PowerPoint-Datei und Bilder beschreibt die Seite [Präsentation](presentation.md).

### Bearbeiten

Der Bearbeiten-Modus schaltet den Editor scharf und wirkt in der Quellcode-, der geteilten und der Live-Ansicht (Standard `Strg+E`, Stift in der Statusleiste, Ansicht → Bearbeiten). Ein Klick auf den Stift in der reinen Lese-Ansicht wechselt selbsttätig in eine Bearbeitungs-Ansicht und aktiviert den Editor dort. In welche, bestimmt die Einstellung „Ansicht beim Wechsel in den Bearbeiten-Modus" (Datei → Einstellungen… → Verhalten, wählbar sind Geteilt, Quellcode und Live; Vorgabe Geteilt). Steht die Ansicht schon auf einer der drei, bleibt sie stehen — dort schaltet der Stift allein den Editor frei. Die Lese-Ansicht selbst zeigt den Bearbeiten-Modus ausgeschaltet. Ein Abstecher dorthin ändert ihn aber nicht: War er vorher eingeschaltet, ist er nach der Rückkehr in die Quellcode-, die geteilte oder die Live-Ansicht wieder an; war er aus, bleibt er aus. Womit sich im Bearbeiten-Modus formatieren lässt, beschreiben die Seiten [Editor-Kontextmenü](context-menu.md) und [Format-Toolbar](toolbar.md).

## Editor-Darstellung

Das Untermenü Ansicht → Editor-Darstellung bündelt die fünf Schalter, die den Editor selbst betreffen. Dieselben Schalter liegen als Symbole in der Statusleiste.

- **Gliederung** blendet die Falt-Spur am linken Rand ein: Überschriften, Listen und Blöcke lassen sich dort zuklappen, und die Hierarchie bleibt als Spur sichtbar.
- **Zeilennummern** zeigt die Nummern-Spalte.
- **Zeilenumbruch** bricht lange Zeilen am Fensterrand um, statt waagerecht zu rollen. Die Fortsetzung einer umgebrochenen Zeile beginnt dabei auf der Einzug-Höhe ihres Inhalts: bei einem Listen-Eintrag hinter der Listen-Marke, bei einem nummerierten hinter der Nummer, bei einer Aufgabe hinter dem Kästchen, auch wenn sie nummeriert ist, bei einer eingerückten Zeile auf deren eigenem Einzug. Ein Absatz ohne Einzug bleibt linksbündig.
- **Scroll-Synchronisation** koppelt in der geteilten Ansicht beide Hälften: Beim Rollen im Quelltext folgt das Ergebnis inhaltlich und umgekehrt. Der Schalter gilt je geöffnetem Dokument.
- **Typewriter-Scroll** hält die Cursor-Zeile vertikal in der Mitte, sobald der Cursor bewegt wird. Er wirkt nur im Bearbeiten-Modus.

Die ersten drei Schalter sind **dokument-gebunden**: Ihr Wert wandert in das Frontmatter der Datei (`fold-gutter`, `line-numbers`, `word-wrap`) und reist mit ihr. Das Umschalten schreibt den neuen Wert dort hinein und macht die Datei änderungsbedürftig; ein Dokument ohne eigene Angabe folgt der Voreinstellung unter Datei → Einstellungen… → Darstellung. Die Auflösungs-Reihenfolge beschreibt die Seite [Frontmatter und Properties](frontmatter.md).

Wo die Spuren von Listen stehen, bestimmt die Einstellung Datei → Einstellungen… → Darstellung → Gliederungsspuren bei Listen. Bei „links außen“, der Vorgabe, stehen Falt-Anzeiger und Verbindungs-Linien einer Aufzählung oder nummerierten Liste im Gliederungs-Rand, wie die der Überschriften. Bei „in der Struktur der Liste“ rücken sie auf die Höhe der Listenebene ein und stehen unmittelbar vor dem Aufzählungszeichen oder der Nummer des Punkts, den sie falten; die Linie, die zusammengehörige Unterpunkte verbindet, läuft auf derselben Einrückung. Überschriften und die übrigen faltbaren Blöcke behalten ihre Spur in beiden Fällen links außen, und was sich falten lässt, bleibt gleich. Die Wahl gilt überall, wo die Spur erscheint, also in der Quellcode-, der geteilten und der Live-Ansicht, und wirkt sofort in allen Fenstern, ohne dass ein gefalteter Bereich aufgeht. Sie ist eine Einstellung der Anwendung und keine Eigenschaft der Datei; ist die Gliederung eines Dokuments ausgeblendet, zeigt es auch in der Struktur der Liste keine Spur.

## Erscheinungsbild

### Hell, dunkel und System

Die Anwendung läuft in einem hellen oder einem dunklen Theme; die Vorgabe folgt dem Theme des Betriebssystems. Umgestellt wird über das Theme-Symbol in der Statusleiste oder über Ansicht → Erscheinungsbild → Hell/Dunkel/System. Welche Farben das jeweilige Theme verwendet, ist über Farbschemas frei bestimmbar, siehe [Farbschemas](color-schemes.md).

Unter Linux hängt die System-Vorgabe von der Arbeitsumgebung ab: Meldet sie keine Hell/Dunkel-Vorgabe, bleibt es beim hellen Theme. Die Umstellung von Hand wirkt dort unverändert.

### Fokus-Modus

Der Fokus-Modus blendet Reiterleiste, Statusleiste und Sidebar aus und lässt allein das Dokument stehen (Ansicht → Erscheinungsbild → Fokus-Modus, Standard `Strg+Umschalt+F`). Die Menüleiste bleibt über `Alt` erreichbar. `Esc` verlässt den Modus, sofern nicht gerade ein Dialog oder ein Menü offen ist. Ein eingeklappter Sidebar-Zustand bleibt davon unberührt und gilt nach dem Verlassen unverändert weiter.

### Aktive Zeile

Die Zeile mit dem Cursor wird im Bearbeiten-Modus dezent hinterlegt, im Quellcode- wie im Live-Modus und samt Zeilennummern-Spalte. In der reinen Lese-Ansicht bleibt sie unmarkiert, weil dort kein Cursor steht. Die Tönung ist halbtransparent und legt sich damit über jedes Farbschema; Auswahl, Suchtreffer und Linter-Markierungen bleiben darüber sichtbar. Schalter: Datei → Einstellungen… → Darstellung.

### Zoom

Der Inhalt jedes geöffneten Dokuments lässt sich unabhängig in Zehn-Prozent-Schritten vergrößern und verkleinern (Standard `Strg + +`, `Strg + −`, `Strg + 0`, dazu `Strg` mit dem Mausrad). Weicht der Faktor von hundert Prozent ab, zeigt ihn die Statusleiste an; ein Klick darauf setzt zurück. Der Zoom ist flüchtig und überlebt das Schließen des Fensters nicht.

### Inhalts-Breite

Die Inhalts-Breite bestimmt als Prozent-Wert, wie viel Platz die gerenderte Darstellung nutzt (20 bis 100, Vorgabe 80). Schmalere Werte bleiben mittig. Sie gilt für die gerenderte und die geteilte Ansicht; der PDF-Export nutzt unabhängig davon die volle Druckbreite. Einstellung: Datei → Einstellungen… → Darstellung.

### Schriftart und Schriftgröße

Schriftart und Schriftgröße lassen sich getrennt für die Bearbeiten-Fläche und für die gerenderte Ansicht wählen; die Größe liegt zwischen 8 und 32. Die Werte gelten für alle Dokumente und greifen sofort in allen offenen Fenstern. Einstellung: Datei → Einstellungen… → Darstellung.

## Fenster-Zustand

Position, Größe und Maximiert-Zustand eines Fensters werden beim Beenden gemerkt und beim nächsten Start wiederhergestellt. Dafür ist nichts einzustellen. Was darüber hinaus eine ganze Sitzung mit ihren geöffneten Dokumenten zurückholt, beschreibt die Seite [Applikationen, Fenster und Bereiche](apps-windows.md). An welcher Stelle Sie ein Dokument zuletzt gelesen haben, merkt sich die Anwendung je Dokument; das beschreibt der Abschnitt „Lese-Position“ auf der Seite [Applikationen, Fenster und Bereiche](apps-windows.md).

## Statusleiste

Die Statusleiste am unteren Fensterrand ist der Bedien-Ort, der in jeder Ansicht sichtbar bleibt. Reicht ihre Breite nicht für alle Elemente, klappt sie zusammen: An ihrem linken und an ihrem rechten Rand erscheint je ein Menü, das die nicht mehr sichtbaren Elemente aufnimmt. Ein Eintrag im Menü zeigt Beschriftung und Zustand und wirkt genau wie die Schaltfläche in der Leiste; wird das Fenster wieder breiter, kehren die Elemente zurück, und ein leer werdendes Menü verschwindet. Der Bereich für kurze Meldungen bleibt in jeder Breite sichtbar, und die Schalter der Mitte klappen als letzte zusammen. Eine Meldung erscheint über der Leiste; eine kurze steht in einer Zeile, eine lange bricht auf höchstens drei Zeilen um. Was auch dann nicht hineinpasst, steht vollständig im Hinweistext, sobald der Mauszeiger auf der Meldung liegt, und die Meldung bleibt so lange stehen.

Wann zusammengeklappt wird, bestimmt die Einstellung „Zusammenklappen" (Datei → Einstellungen… → Statusleiste). „Automatisch bei knappem Platz" ist die Vorgabe und klappt nur ein, was nicht mehr passt; „Immer zusammengeklappt" hält die Schaltflächen unabhängig von der Fensterbreite in den beiden Menüs und lässt die Leiste dauerhaft schlank. Derselbe Bereich trägt auch die eigenen Kommando-Schaltflächen der Leiste und die Liste der ausgeblendeten Standard-Schaltflächen, siehe [Kommando-Platzierung](command-placement.md).

Wie die Leiste mit Schaltflächen umgeht, die im Augenblick nichts tun können, bestimmt die Einstellung „Nicht aktivierbare Schaltflächen" (Datei → Einstellungen… → Statusleiste). Betroffen sind die Ansichts-Schalter und die drei Editor-Schalter der Mitte sowie Bearbeiten, Scroll-Synchronisation und Dokument-Historie auf der rechten Seite — etwa während eine System-Seite wie die Einstellungen vorn liegt oder solange kein Dokument offen ist. „Blass anzeigen" ist die Vorgabe: Die Schaltfläche bleibt an ihrem Platz, ist erkennbar stillgelegt und reagiert nicht. „Ausblenden" nimmt sie so lange aus der Leiste, wie sie nichts tun kann, und ebenso aus den beiden Rand-Menüs der zusammengeklappten Leiste; sobald sie wieder etwas tun kann, kehrt sie an ihren Platz zurück. Die Panel-Schalter links, die eigenen Kommando-Schaltflächen, die Sprach-Auswahl und der Hell/Dunkel-Umschalter kennen diesen Zustand nicht und sind von der Wahl nie betroffen; das Ansichtsmenü bleibt ebenfalls unverändert und zeigt nicht verfügbare Einträge weiter blass an.

Die beiden Pfeil-Knöpfe „Zurück“ und „Vor“ sind ausgegraut, solange in ihre Richtung kein Schritt möglich ist. Auch bei „Ausblenden“ bleiben sie an ihrem Platz, damit die Leiste nicht bei jedem Schritt springt; siehe den Abschnitt „Vor und Zurück“ auf der Seite [Vernetzung](linking.md).

Eine Schaltfläche kann damit aus drei verschiedenen Gründen in der Leiste fehlen, und nur der dritte hängt an dieser Einstellung: Sie ist in der Liste der ausgeblendeten Standard-Schaltflächen abgewählt und bleibt dauerhaft weg — diese Liste wirkt vor der Wahl, siehe [Kommando-Platzierung](command-placement.md); sie gehört zu einer abgeschalteten Erweiterung, dann gibt es die Funktion nicht, siehe [Erweiterungen](extensions.md); oder sie kann im Augenblick nichts tun und die Wahl steht auf „Ausblenden", dann kommt sie von selbst zurück.

## Wort-Statistik

Die Statusleiste zeigt Wörter, Zeichen und die geschätzte Lesezeit der aktiven Datei. Ist im Editor etwas markiert, wechselt die Anzeige auf die Auswahl. Ein Klick öffnet einen Detail-Dialog mit Absätzen, Sätzen und der Zahl der Überschriften je Ebene. Frontmatter, Code-Blöcke und KaTeX-Formeln zählen nicht mit.

## Einstellungen

Die Einstellungen öffnen als eigene Ansicht (Datei → Einstellungen…, Standard `Strg+,`). Ihre Navigation gliedert sich in vier Blöcke:

- **Allgemein** — alles, was für die ganze Anwendung gilt, etwa Darstellung, Verhalten, Tastenkürzel und Export.
- **Aktueller Bereich** — die Einstellungen des geöffneten Bereichs. Der Block erscheint nur, solange ein Bereich offen ist. Bei einem geöffneten Buch heißt er **Aktuelles Buch**, bei einem geöffneten Bücherregal **Aktuelles Bücherregal**; dann steht an seiner ersten Stelle der Abschnitt **Eigene Angaben** mit Titel, Autor, Beschreibung und Titelbild, beim Regal zusätzlich mit der Darstellung. Die übrigen Abschnitte des Blocks bleiben in allen drei Fällen dieselben, siehe [Bücher](books.md).
- **Erweiterungen (intern)** — der Arbeitsmodus, der sie gebündelt umschaltet, und das Ein- und Ausschalten der mitgelieferten Erweiterungen samt ihren eigenen Bereichen.
- **Erweiterungen (extern)** — die Verwaltung selbst installierter Erweiterungs-Pakete.

Änderungen wirken zunächst als Entwurf mit Live-Vorschau der Darstellung. Anwenden und OK speichern; beide sind nur bei ungesicherten Änderungen hervorgehoben, ohne Änderungen ist Anwenden abgeblendet. Abbrechen oder das Schließen der Einstellungen verwirft den Entwurf. Gespeicherte Werte gelten sofort in allen offenen Fenstern. Mehr zu den beiden Erweiterungs-Blöcken steht auf der Seite [Erweiterungen](extensions.md).

## Sprache

Die Oberfläche steht in Deutsch, Englisch, Französisch, Spanisch und Italienisch bereit. Gewechselt wird über die Sprach-Auswahl in der Statusleiste; offene Handbuch-Seiten wechseln unmittelbar mit.

## Menüleiste

Die Menüleiste führt die drei Menüs Datei, Ansicht und Hilfe. `Alt` schaltet die Tastatursteuerung ein, und die unterstrichenen Buchstaben springen direkt in das jeweilige Menü, etwa `Alt+D` für Datei. Die aktuell wirksamen Kürzel aller Kommandos listet die Seite [Tastenkürzel](shortcuts.md).

Ganz am Ende des Ansicht-Menüs stehen die Entwickler-Tools. Sie liegen bewusst fest auf `F12` und sind nicht umbelegbar: Sie sind ein Werkzeug zur Fehlersuche und kein Bestandteil der täglichen Arbeit.
