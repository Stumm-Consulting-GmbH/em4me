# Applikationen, Fenster und Bereiche

Die App organisiert die Arbeit in drei Ebenen: **Applikationen** (eigenständige Arbeitskontexte), **Fenster** (beliebig viele pro Applikation) und **Tabs**. Diese Seite beschreibt den Mehrfachstart, die Fenster-Verwaltung, die Titel-Systematik, die **Bereiche** (ein Ordner als ausschließlicher Arbeitsraum einer Applikation) und die **Arbeitsbereiche** (benannte, dauerhaft gespeicherte Applikationen samt aller Fenster).

## Applikationen

Das Programm kann mehrfach gestartet werden: Jeder weitere Start der Programmdatei legt eine neue Applikation an, einen eigenständigen Arbeitskontext mit eigenen Fenstern und eigener Fenster-Nummerierung. Dasselbe leistet „Datei → Neue Applikation". Ein weiteres **Fenster** derselben Applikation entsteht dagegen über „Datei → Neues Fenster"; der Abschnitt „Fenster" grenzt beides ab.

Alle Applikationen laufen in einem gemeinsamen Programm-Prozess und teilen sich die Einstellungen. Die Sitzungs-Wiederherstellung (Hilfe → Sitzung wiederherstellen) stellt beim nächsten Start alle Applikationen samt Fenstern und Tabs wieder her.

## Ungespeicherte Entwürfe

Neue, nie gespeicherte Dokumente (Unbenannt-Tabs mit Inhalt) überleben das Beenden der App: Ihre Inhalte werden beim App-Ende zwischengespeichert und beim nächsten Start wieder als Unbenannt-Tabs geöffnet. Das gilt unabhängig von der Sitzungs-Wiederherstellung, also auch dann, wenn diese ausgeschaltet ist.

Der Zwischenspeicher greift nur beim Beenden der App oder eines Fensters, nicht beim einzelnen Schließen eines Tabs (Strg+W); ein einzelner Entwurf wird bewusst über den Speichern-Dialog verworfen. Bereits gespeicherte Dateien sind nicht betroffen und behalten beim Beenden ihren Speichern-Dialog.

Abschalten unter „Einstellungen → Verhalten" mit „Ungespeicherte neue Dokumente beim Beenden behalten" (Standard: an).

## Dateien, die nicht in UTF-8 vorliegen

Die App bearbeitet Text-Dateien in der Kodierung **UTF-8**, dem heutigen Standard. Eine Datei in einer anderen Kodierung, etwa Windows-1252 aus einem älteren Programm, öffnet sie **nur lesend**: Umlaute und andere Sonderzeichen erscheinen darin als Ersatzzeichen (�), und beim Schreiben gingen sie verloren. Die Statusleiste nennt beim Öffnen den Grund.

Eine solche Datei bleibt immer unverändert, auch dann, wenn sie nicht geöffnet ist. Das gilt für das Speichern und das automatische Speichern, für das Nachziehen von Verweisen beim Umbenennen, für das Ersetzen im Bereich, für Workflows, Aufgaben, Ereignisse, Journale und die Datenbank. Ändert ein Vorgang mehrere Dateien, überspringt er sie und nennt sie in seiner Meldung. Einen Link, dessen Ziel einen Umlaut im Namen trägt, erkennt die App in einer solchen Datei allerdings nicht, und sie nennt die Datei dann auch nicht. Ein geteiltes Dokument mit einer solchen Teil-Datei lässt sich nicht umbenennen. Ein Workflow und eine Änderung an der Datenbank halten an. «Speichern unter…» ersetzt eine solche Datei nicht und schreibt auch keine Kopie von ihr, denn die Kopie trüge die Ersatzzeichen. Kopieren im Bereichs-Panel und Ablegen als Anlage bleiben möglich, weil die Datei dabei Byte für Byte übernommen wird; ausgenommen sind Karteikarten einer Datenbank und geteilte Dokumente.

**So wird die Datei bearbeitbar:** Öffnen Sie sie in einem Programm, das ihre Kodierung kennt, etwa im Editor von Windows, und speichern Sie sie dort mit der Kodierung UTF-8. Danach öffnet die App sie wie jede andere. Bei einem geteilten Dokument genügt eine einzige Teil-Datei in einer anderen Kodierung, damit das ganze Dokument nur lesend öffnet.

## Fenster

Innerhalb einer Applikation lassen sich beliebig viele Fenster öffnen: Über das Tab-Kontextmenü („Verschieben in" / „Kopieren in" → „Neues Fenster") wandert ein Tab in ein neues Fenster derselben Applikation. Bei mehreren offenen Fenstern listet das Untermenü alle anderen Fenster als Ziel; sobald mehrere Applikationen laufen, tragen die Ziel-Einträge den Applikations-Zusatz.

**„Datei → Neues Fenster" öffnet ein leeres zweites Fenster** derselben Applikation — ohne dass dafür erst ein Dokument offen sein muss. Es erbt alles, was zur Applikation gehört: ihre Bindung an einen Ordner, ihren Arbeitsbereich und ihre Sitzung. Sein Titel trägt den Fenster-Zusatz nach der Systematik unten, Reiter lassen sich zwischen ihm und den übrigen Fenstern der Applikation bewegen, und es kehrt mit der Sitzungs-Wiederherstellung zurück wie jedes andere Fenster.

**Der Unterschied zur „Neuen Applikation" ist der Zusammenhang.** Ein neues Fenster bleibt im laufenden Zusammenhang und teilt dessen Bindung, Arbeitsbereich und Sitzung; eine neue Applikation beginnt einen eigenen — mit eigener Bindung, eigener Fenster-Nummerierung und eigenem Titel. Wer nur eine zweite Fläche für dieselbe Arbeit sucht, nimmt „Neues Fenster"; deshalb steht der Eintrag im Datei-Menü **vor** „Neue Applikation".

Dieselbe Funktion steht als Kommando in der Kommando-Palette bereit und lässt sich unter Einstellungen → Tastenkürzel mit einem Kürzel belegen; eine Vorbelegung gibt es nicht.

## Position neuer Tabs

Ein Tab, der **aus einem anderen heraus** entsteht, öffnet sich unmittelbar rechts neben diesem. Das betrifft jeden Klick im Inhalt eines Dokuments — Wiki-Link, Treffer einer Abfrage, Ereignis-Quelle, Journal-Navigation, Diagramm-Link — und ebenso die Dokument-Historie, die neben dem Tab ihres Dokuments erscheint. Der Zusammenhang zwischen Herkunft und Ziel bleibt damit sichtbar, und der Weg zurück ist kurz.

Öffnet ein Aufruf mehrere Dateien auf einmal, stehen sie in ihrer Reihenfolge hinter der Herkunft. Ist die Ziel-Datei bereits offen, wird nur ihr Tab aktiviert; die Reihenfolge der Leiste ändert sich dabei nie.

Alle Öffnungen **ohne** Herkunft hängen wie gewohnt ans Ende der Tab-Leiste: Datei-Dialog, Kommando-Palette, Lesezeichen, Panels, Datei-Liste des Bereichs sowie das Handbuch und die Einstellungen.

Wird das aktive Dokument geschlossen, ist danach das Dokument derselben Spalte aktiv, das zuvor aktiv war; ist es inzwischen ebenfalls geschlossen, das davor aktive, und erst wenn keines davon mehr geöffnet ist, das benachbarte in der Tab-Leiste. Das gilt ebenso für das Handbuch und die Einstellungen: Nach „OK“ oder „Abbrechen“ ist wieder das Dokument aktiv, das vor ihnen aktiv war.

## Tab-Gruppen

Tabs lassen sich zu benannten, farbigen Gruppen zusammenfassen: Die Mitglieder stehen zusammenhängend hinter einem farbigen **Gruppen-Kopf** im Tab-Streifen, ihre Reiter tragen eine Unterstreichung in der Gruppen-Farbe.

- **Anlegen:** Kontextmenü eines Tabs → „Neue Gruppe mit diesem Tab". Die Gruppe erhält einen Standard-Namen und die nächste freie Farbe; der Dialog zum Umbenennen mit Farbwahl (feste Acht-Farben-Palette, auf helles und dunkles Theme abgestimmt) öffnet sich direkt.
- **Befüllen:** „Zu Gruppe hinzufügen" im Tab-Kontextmenü, oder einen Tab auf den Gruppen-Kopf beziehungsweise zwischen zwei Mitglieder ziehen. „Aus Gruppe entfernen" oder das Herausziehen aus dem Block beendet die Mitgliedschaft; Gruppen bleiben immer zusammenhängend.
- **In Mengen bewegen:** Sind mehrere Reiter ausgewählt (siehe „Mehrfach-Auswahl von Reitern"), beziehen sich die drei Gruppen-Einträge des Kontextmenüs auf die ganze Auswahl, und das Ziehen eines ausgewählten Reiters auf den Kopf lässt die ganze Menge beitreten. Sie hängt sich in ihrer Reihenfolge aus der Leiste ans Ende des Gruppen-Blocks; beim Austritt steht sie unmittelbar hinter ihm.
- **Folge-Dateien:** Öffnet ein Klick im Inhalt eines gruppierten Dokuments eine weitere Datei (Wiki-Link, Abfrage-Treffer, Ereignis-Zeile, Journal-Navigation), tritt der neue Tab derselben Gruppe bei, und zwar an seiner Position neben der Herkunft (siehe „Position neuer Tabs"). Der Block bleibt dabei zusammenhängend. Öffnungen außerhalb des Dokument-Inhalts — Datei-Liste, Panels, Lesezeichen, Kommando-Palette, Dialoge — bleiben ungruppiert; bereits offene Ziel-Dateien werden nur aktiviert.
- **Klappen:** Ein Klick auf den Kopf klappt die Gruppe zu — sichtbar bleibt nur der Kopf mit der Mitglieder-Zahl. Das gilt auch, wenn der aktive Reiter in der Gruppe liegt: Er bleibt aktiv, sein Inhalt bleibt im Fenster, und der Kopf trägt dieselbe Kennzeichnung wie ein aktiver Reiter. Die Gruppe klappt nur auf Klick wieder auf; eine Aktivierung von außen (Wiki-Link, Kommando-Palette, Reiter-Wechsel per Tastatur) lässt sie zu.
- **Zeigen statt Aufklappen:** Wer auf den Kopf einer zugeklappten Gruppe zeigt, bekommt nach kurzer Verzögerung eine Liste ihrer Reiter; ein Klick darin wechselt zu der Datei, ohne die Gruppe aufzuklappen. Der aktive Reiter ist in der Liste markiert, ungespeicherte Dateien tragen ihren Änderungs-Punkt. Am rechten Rand jedes Eintrags steht ein Kreuz, das die Datei schließt; bei ungespeicherten Änderungen erscheint dieselbe Rückfrage wie beim Schließen im Reiter-Streifen. Die Liste bleibt danach offen und zeigt die verbleibenden Dateien, so dass sich mehrere hintereinander schließen lassen; mit der letzten verschwindet die Gruppe.
- **Verwalten:** Kontextmenü des Kopfs — „Umbenennen und Farbe…", „Gruppe auflösen" (die Tabs bleiben offen) und „Gruppe schließen" (alle Mitglieder mit den üblichen Speichern-Nachfragen). Das Ziehen des Kopfs verschiebt die ganze Gruppe im Streifen.

Gruppen gehören zur jeweiligen Tab-Leiste (bei geteilter Ansicht je Seite); ein Tab, der die Leiste wechselt, verlässt seine Gruppe. Name, Farbe, Mitglieder und Klapp-Zustand überleben die Sitzungs-Wiederherstellung. Die Funktion ist als Erweiterung „Tab-Gruppen" abschaltbar; die Gruppen bleiben dabei erhalten und erscheinen beim Wieder-Einschalten unverändert.

## Mehrfach-Auswahl von Reitern

Mehrere Reiter lassen sich zugleich auswählen und dann in einem Schritt bewegen.

- **Auswählen:** **Strg** und Klick nimmt einen Reiter in die Auswahl auf und wieder heraus, **Umschalt** und Klick wählt die Spanne vom aktiven Reiter bis zum angeklickten. Ausgewählte Reiter sind farbig hinterlegt; ab zwei Mitgliedern ist die Auswahl sichtbar.
- **Bewegen:** Das Ziehen eines ausgewählten Reiters bewegt die ganze Menge, innerhalb der Leiste und auf einen Gruppen-Kopf. Über die Spaltengrenze wandert dagegen nur der gezogene Reiter.
- **Kontextmenü:** Die Gruppen-Einträge wirken auf die Auswahl, sobald der angeklickte Reiter zu ihr gehört. Einträge, die genau eine Datei meinen — Umbenennen, Lesezeichen, Verschieben oder Kopieren in ein Fenster —, bleiben beim angeklickten Reiter, ebenso der Mittelklick zum Schließen.
- **Ende der Auswahl:** ein Klick ohne Zusatztaste, der Wechsel der Spalte oder das Schließen der Sitzung. Die Auswahl gehört zur einzelnen Reiterleiste und wird nicht gespeichert.

## Beschriftung der Reiter

Ein Reiter trägt den Dateinamen **ohne die Markdown-Endung**: Aus `Konzept.md` wird die Beschriftung `Konzept`. Markdown ist das Standard-Format der Anwendung, und die Endung an jedem Reiter zu wiederholen kostet genau dort Platz, wo er knapp ist — die Reiterleiste kürzt bei vielen offenen Dokumenten als Erstes die Beschriftungen. Gekürzt werden alle als Markdown geführten Endungen, nicht nur `.md`.

- **Eine andere Dateiart behält ihre Endung.** Wer eine Datei mit fremder Endung geöffnet hat, sieht das am Reiter.
- **Gekürzt wird allein die Anzeige.** Datei, Pfad, Speichern und Umbenennen arbeiten unverändert mit dem vollständigen Namen, und der Kurzhinweis am Reiter nennt weiterhin den ganzen Pfad — bei zwei gleichnamigen Dateien aus verschiedenen Ordnern ist er die Unterscheidung.
- **Dieselbe Beschriftung an drei Orten.** Reiter, Mitglieder-Liste einer zugeklappten Gruppe und Fenstertitel schöpfen aus derselben Quelle und heißen deshalb immer gleich; dieselbe Form trägt auch die Titelzeile über dem Dokument.
- **Die Panels der Seitenleiste tragen dieselbe Form.** In der Dateiliste des Bereichs, in den Rückverweisen, in den Lesezeichen, in den Erinnerungen und in der Datei-Liste eines Tags steht eine Markdown-Datei ohne ihre Endung, und überall nennt der Kurzhinweis den vollständigen Pfad.

## Form der Reiter

Reiter und Gruppen-Köpfe stehen wahlweise eckig oder mit abgerundeten oberen Ecken (Datei → Einstellungen… → Darstellung). Abgerundet ersetzt ein schmaler Abstand die senkrechte Trennlinie zwischen den Reitern; die Kennzeichnung des aktiven Reiters, die Farbstreifen der Gruppen und die Markierung der aktiven Spalte bleiben unverändert. Die Einstellung gilt für die ganze Anwendung und wirkt sofort in allen offenen Fenstern.

## Titel-Systematik

Vor der Klammer steht der Name des aktiven Dokuments, ohne Markdown-Endung wie am Reiter. Der Fenstertitel zeigt in Klammern, wohin ein Fenster gehört, und zwar nur so viel wie nötig:

| Situation | Titel-Zusatz |
|---|---|
| Eine Applikation, ein Fenster | *(kein Zusatz)* |
| Eine Applikation, mehrere Fenster | `(Fenster 2)` |
| Mehrere Applikationen, je ein Fenster | `(App 2)` |
| Mehrere Applikationen und Fenster | `(App 2, Fenster 3)` |
| Bereichs-Applikation | `(Bereich Notizen)` bzw. `(Bereich Notizen, Fenster 2)` |
| Arbeitsbereich | `(Arbeitsbereich Alpha)` bzw. kombiniert `(Arbeitsbereich Alpha, Bereich Notizen, Fenster 2)` |

Die Nummern rücken beim Schließen lückenlos nach: Schließt Applikation 1, wird aus Applikation 2 die neue Nummer 1; dasselbe gilt für Fenster-Nummern innerhalb einer Applikation. Bereichs-Applikationen tragen keine App-Nummer, sondern immer den Namen ihres Bereichs-Ordners; Arbeitsbereiche tragen ihren Arbeitsbereichs-Namen, bei gebundenem Bereich kombiniert mit dem Bereichsnamen.

## Bereiche

Ein **Bereich** bindet eine Applikation an einen Ordner: Alles in diesem Ordner inklusive Unterordner ist der Arbeitsraum, sonst nichts. „Datei → Bereich → Bereich öffnen…" wählt den Ordner; „Datei → Bereich → Bereich schließen" beendet die Arbeit im Bereich und schließt alle Fenster **dieser** Bereichs-Applikation (mit den üblichen Speichern-Nachfragen); läuft derselbe Ordner zusätzlich in einer zweiten Applikation, bleibt diese mit ihren Dokumenten stehen. Die Bindung ist fest: Ein Bereich kann nicht gewechselt, nur geschlossen werden.

Beim Öffnen eines Bereichs, der noch nicht läuft, gelten zwei Regeln:

- Ist die Applikation leer (keine geöffnete Datei), übernimmt sie den Bereich.
- Hat die Applikation bereits eine geöffnete Datei, entsteht eine neue Applikation für den Bereich.

**Läuft der Bereich bereits**, kommt es darauf an, ob an der laufenden Applikation ein Arbeitsbereich (siehe unten) hängt:

- **Ohne Arbeitsbereich** wechselt der Fokus ohne Nachfrage in ein Fenster der laufenden Bereichs-Applikation. Das gilt auch, wenn derselbe Ordner zugleich in einem Arbeitsbereich läuft: Der Fokus geht dann in die Applikation ohne Arbeitsbereich.
- **Mit Arbeitsbereich** fragt die Anwendung nach, wenn die Funktion „Arbeitsbereiche“ eingeschaltet ist; ist sie ausgeschaltet, wechselt der Fokus wie ohne Arbeitsbereich. „Zum laufenden Fenster wechseln“ holt das zuletzt aktive Fenster des Arbeitsbereichs nach vorn. „Zusätzlich öffnen“ öffnet den Bereich ein zweites Mal, in einer neuen Applikation mit eigenem Fenster und eigenen Tabs; sie gehört nicht zum Arbeitsbereich. „Abbrechen“ lässt alles, wie es war.

Die Nachfrage erscheint auf jedem Weg, der einen Bereich öffnet, etwa über „Bereich öffnen…“ oder „Zuletzt geöffnete Bereiche“. Zwei Applikationen auf demselben Ordner arbeiten unabhängig voneinander, die harten Grenzen des Bereichs gelten in beiden. Unterscheiden lassen sie sich am Fenstertitel: Die eine nennt den Arbeitsbereich, die andere nicht. Bei aktiver Sitzungs-Wiederherstellung kehren beide beim nächsten Start als zwei Applikationen zurück, und jede bekommt ihre eigenen ungespeicherten Entwürfe wieder.

**Demo-Area:** „Datei → Bereich → Demo-Area erstellen…" kopiert eine mitgelieferte englischsprachige Beispiel-Sammlung — Markdown-Seiten samt Bild- und PDF-Anlagen, die die wichtigsten Funktionen zeigen — in einen leeren Ordner und öffnet ihn direkt als Bereich: eine Sandbox zum gefahrlosen Ausprobieren. Nicht-leere Zielordner werden abgelehnt, vorhandene Dateien werden niemals überschrieben. Die Funktion ist als Erweiterung „Demo-Area" abschaltbar; bereits erstellte Demo-Ordner sind gewöhnliche Bereiche und bleiben davon unberührt.

**Was die Sammlung mitbringt:** Zwei benannte Arbeitsbereiche entstehen beim Anlegen als Einträge unter „Datei → Arbeitsbereiche“, ohne sich von selbst zu öffnen. „Astronomy“ führt zwei Fenster mit den farbigen Reiter-Gruppen „Hierarchy“ und „Scales“, „Getting Started“ ein Fenster für den Einstieg. Der astronomische Themenbereich zeigt zugleich eine vierstufige Unterseiten-Hierarchie von der Galaxie über den Stern und den Planeten bis zum Mond, dazu Seiten zu Lichtgeschwindigkeit, Entfernungen und Alter.

### Harte Grenzen

Innerhalb einer Bereichs-Applikation ist der Bereich die Grenze: Der Öffnen-Dialog startet im Bereich und weist eine Auswahl außerhalb ab, „Zuletzt geöffnet" zeigt nur Bereichs-Dateien, „Speichern unter" akzeptiert nur Ziele im Bereich, und auch per Drag & Drop kommt keine fremde Datei herein. Die eine Ausnahme: Fehlt der Ordner des Bereichs oder ist er nicht erreichbar, nimmt „Speichern unter" auch ein Ziel außerhalb an, damit kein Text verloren geht. Die neue Datei öffnet sich in einer Applikation ohne Bereich; ist der Ordner wieder da, gilt die Grenze sofort wieder. Dateien aus dem Dateimanager öffnen sich immer in einer Applikation ohne Bereich.

Links, deren Ziel außerhalb des Bereichs liegt, werden mit einer Warn-Unterstreichung markiert; der Tooltip nennt den vollen Ziel-Pfad. Ein Klick öffnet nicht, sondern meldet den Grund in der Statusbar. Auch eingebettete Bilder erscheinen nur, wenn ihre Datei innerhalb des Bereichs liegt; Einzelheiten auf der Seite [Bilder](images.md).

### Suchraum und Index

In einer Bereichs-Applikation umfasst der Suchraum für Backlinks, Tags, Autocomplete und den Linter den **gesamten** Bereich statt nur des Ordners der aktiven Datei. Damit der Bereich beim Öffnen schnell bereitsteht, legt die App im Bereichs-Wurzelordner die Datei **`Area_Cache.mdda`** an. Sie ist ein reiner Zwischenspeicher des Index und kann gefahrlos gelöscht werden; beim nächsten Öffnen wird sie neu aufgebaut.

### Bereichs-Panel

Das Panel „Bereich" zeigt den Bereich als Ordnerstruktur in der Sidebar (links oder rechts andockbar wie jedes Panel; Schalter ist das Ordner-Icon in der Statusbar oder Ansicht → Sidebar → Panels → Bereich): oben der Ordnerbaum, darunter die Markdown-Dateien des ausgewählten Ordners; andere Datei-Typen erscheinen nicht. Eine Datei-Zeile trägt ihren Namen ohne Markdown-Endung, dieselbe Form wie am Reiter: aus `Konzept.md` wird `Konzept`; unterschieden werden zwei Dateien, deren Namen sich nur in der Markdown-Endung unterscheiden, über den Kurzhinweis. Ein Klick auf eine Datei öffnet sie als Tab, alle Einträge zeigen den vollen Pfad als Tooltip, und externe Änderungen (Datei angelegt, gelöscht, umbenannt) erscheinen automatisch, auf einem Netzlaufwerk spätestens mit dem nächsten regelmäßigen Abgleich, bei kleinen Bereichen nach 30 Sekunden, bei sehr großen später. Der Knopf „+" am Kopf der Dateiliste legt eine neue Markdown-Datei im ausgewählten Ordner an und öffnet sie. In einer frisch geöffneten, noch leeren Bereichs-Applikation ist das Panel automatisch sichtbar.

### Datei-Verwaltung im Bereichs-Panel

Der Rechtsklick verwaltet den Bestand, ohne dass Sie die Anwendung verlassen müssen. An einer **Ordner-Zeile** stehen zwei Einträge: **Neuer Unterordner…** und **Neue Markdown-Datei…**. Beide fragen den Namen an Ort und Stelle ab — der Ordner-Name in einer Zeile unter dem angeklickten Ordner, der Dateiname am Kopf der Dateiliste — und legen im **angeklickten** Ordner an, auch wenn gerade ein anderer ausgewählt ist. Einem Dateinamen ohne Endung wird die Markdown-Endung ergänzt; die neue Datei wird geöffnet und durchläuft dabei die Ordner-Regel für Vorlagen wie jede andere Anlage. Ein bereits vergebener, ein für das Dateisystem unzulässiger und ein leerer Name werden gemeldet, bevor etwas angelegt wird; Escape bricht ab und hinterlässt nichts. Ändert sich der Bestand, während die Eingabe offen ist, bleibt sie mit dem getippten Namen stehen, und Sie tippen an derselben Stelle weiter; wird ihr Zielordner nicht mehr angezeigt, etwa weil er inzwischen gelöscht ist, wird sie mit einem Hinweis verworfen.

An einer **Datei-Zeile** stehen **Kopieren**, **Umbenennen…** und **Löschen…** am Ende des Menüs, abgesetzt von den Einträgen darüber. Sie sind nach zunehmendem Eingriff geordnet: Kopieren lässt die Vorlage unberührt, Umbenennen ändert ihren Namen, Löschen nimmt sie weg.

**Kopieren** legt sofort eine Kopie im selben Ordner an — ohne Rückfrage und ohne Namens-Dialog; deshalb trägt der Eintrag auch keine drei Punkte. Der Name ist der der Vorlage, ergänzt um einen Bindestrich und eine laufende Nummer **vor** der Endung: aus `Konzept.md` wird `Konzept-1.md`, beim nächsten Mal `Konzept-2.md`. Genommen wird jeweils die nächste **freie** Nummer, damit keine vorhandene Datei überschrieben wird; ist die Vorlage schon nummeriert, wird angehängt statt hochgezählt — aus `Konzept-1.md` wird `Konzept-1-1.md` und nicht `Konzept-2.md`. Wer die Kopie anders nennen will, benennt sie mit dem Eintrag darunter um.

**Die Block-Eigenschaften der Vorlage und ihre Dokument-Notiz reisen mit, ihre Änderungs-Historie nicht.** Die Kopie ist damit inhaltlich vollständig und beginnt geschichtlich neu: Sie erzählt keinen Werdegang, den sie nicht hat. Sie erscheint unmittelbar in der Dateiliste an ihrer Sortier-Position und wird **nicht** geöffnet — Sie schlagen sie auf, wenn Sie sie brauchen. Kopiert wird stets in den Ordner der Vorlage und damit innerhalb des Bereichs. Ein **geteiltes Dokument** wird nicht kopiert; eine Meldung sagt es, weil eine Kopie seiner Kopf-Datei dieselben Folgeteile beanspruchen würde wie das Original. Schlägt das Kopieren fehl, erscheint eine Meldung, und es bleibt keine halbe Kopie zurück.

**Umbenennen** ist derselbe Weg wie über das Menü, mit derselben Nachführung der internen Verweise und derselben Vorschau der betroffenen Stellen. Der Unterschied liegt allein darin, worauf er wirkt: hier auf jede Datei des Bereichs, auch auf eine nicht geöffnete, statt nur auf die gerade offene. Ist die Datei geöffnet und geändert, wird sie vorher gesichert; ihr Reiter zeigt anschließend den neuen Namen. Trägt die Datei Änderungsbelege, wie es bei einer Datenbank-Tabelle der Fall ist, ziehen diese mit. Gelingt das nicht, oder liegen unter dem neuen Namen bereits Änderungsbelege, wird die Datei nicht umbenannt; sie behält ihren bisherigen Namen, und es ist nichts geschehen.

**Löschen verschiebt die Datei in den Papierkorb des Betriebssystems** und löscht sie nicht endgültig. Vorher erscheint eine Rückfrage, die den Namen der Datei nennt. **Wiederhergestellt wird die Datei im Papierkorb des Betriebssystems, nicht in der Anwendung** — die App führt keinen eigenen Papierkorb. Steht kein Papierkorb zur Verfügung oder scheitert das Verschieben aus einem anderen Grund, wird das gemeldet und die Datei bleibt unverändert liegen; ersatzweise endgültig gelöscht wird nie.

**Die Änderungsbelege einer Datenbank-Tabelle gehen mit in den Papierkorb**, und die Rückfrage sagt das ausdrücklich. Aus dem Papierkorb holen Sie beide gemeinsam zurück. Lassen sich die Belege ausnahmsweise nicht mitnehmen, liegt die Tabellen-Datei im Papierkorb, während die Beleg-Datei im Ordner zurückbleibt; die Anwendung nennt dann deren Namen.

Ist die Datei geöffnet, wird sie geschlossen; ungesicherte Änderungen laufen vorher durch die gewohnte Speichern-Abfrage. **Ein Abbruch dieser Abfrage bricht auch das Löschen ab** — es ist dann nichts geschehen.

**Verweise auf eine gelöschte Datei werden nicht angepasst.** Anders als beim Umbenennen gibt es kein Ersatz-Ziel; die Verweise bleiben stehen und werden zu gebrochenen Verweisen. Das ist so gewollt und keine Fehlfunktion: Der gebrochene Verweis zeigt, dass dort einmal etwas stand, und lässt sich gezielt auflösen.

Umbenennen, Löschen und Kopieren von **Ordnern** sowie das Verschieben von Dateien gehören noch nicht zum Umfang; dafür bleibt der Datei-Manager des Betriebssystems.

### Bereichs-Statistik

„Ansicht → Bereichs-Statistik" öffnet eine Kennzahlen-Seite des geöffneten Bereichs als eigene Ansicht; derselbe Einstieg liegt im Kontextmenü des Bereichs-Panels. Die Seite ist nicht änderbar und zeigt sechs Abschnitte: **Dateien und Speicher** (Markdown- und Nicht-Markdown-Dateien nach Bildern, PDF und Sonstigem, Ordner-Anzahl, belegter Speicher mit seinen Anteilen), **Eigenschaften** und **Tags** (je Eintrag die Zahl der Dateien, sortierbar nach Name oder Anzahl), **Begleitdateien** (die `.mdd` je Dokument, die Bereichs-Dateien `.mdda` und die Änderungsbelege `.mddl` der Datenbank-Tabellen), **Inhalte** (Aufgaben nach Zustand, Wiki- und Markdown-Verweise, Aliase, Dateien ohne eingehenden Verweis, Verweise ohne Ziel) und **Auffälligkeiten** (die größten, die zuletzt geänderten, die meistverlinkten und die Dateien ohne eingehenden Verweis, dazu die Verweise ohne Ziel). Ein Klick auf einen Dateinamen dieser fünf Listen öffnet die Datei, in der Liste der Verweise ohne Ziel an der Zeile des Verweises.

Gezählt werden **Dateien, nicht Fundstellen**: Steht beim Tag `#projekt` die Zahl 180, tragen 180 Dateien diesen Tag; wie oft er in ihrem Text vorkommt, bleibt offen. Lange Listen zeigen zunächst 25 Zeilen und lassen sich vollständig aufklappen.

Die Liste **„Ohne eingehenden Verweis"** ist die Gegenprobe zur gleichnamigen Kennzahl im Abschnitt „Inhalte": Sie nennt jede Datei, auf die im Bereich niemand verweist. Anders als die drei Listen davor ist sie **vollständig** und nicht auf zehn Einträge gekürzt — auf die Frage, was frei hängt, wäre eine gekürzte Antwort keine. Der Wert der Kennzahl ist anklickbar und springt zur Liste; mit der Tastatur führt Tabulator dorthin und Eingabe löst den Sprung aus. Hat der Bereich keine solche Datei, bleibt die Liste leer und der Wert ohne Wirkung.

**Die Start-Seite des Bereichs zählt hier nicht mit.** Ist eine Start-Seite festgelegt (siehe den nächsten Abschnitt), erscheint sie weder in der Liste noch in der Kennzahl: Sie ist der Einstieg des Bereichs und braucht keinen Verweis, der auf sie zeigt. **Die Kennzahl fällt dadurch um eins niedriger aus als in früheren Versionen** — das ist die Korrektur einer Zählung, nicht der Verlust einer Datei. In allen übrigen Zahlen bleibt die Start-Seite eine Datei wie jede andere. Ein Verweis aus einem verknüpften Bereich zählt weiterhin nicht mit; die Zählung endet an der Bereichs-Grenze.

Die Liste **„Verweise ohne Ziel"** nennt jeden Verweis, dessen Ziel es nicht gibt, mit Dokument, Zeile, Verweis und Grund, sortiert nach Dokument und Zeile. Geprüft werden Wiki-Links und Wiki-Embeds, auch im Frontmatter, Markdown-Verweise auf Markdown-Dokumente, Verweise auf eine Überschrift oder einen Block-Anker, auch im selben Dokument, sowie die Verweise aus Canvas-Karten, Diagrammen zu Tabellen und Dashboard-Kacheln. Über Dokumente urteilt die Liste wie die Markierung ungültiger Verweise im Editor; ein fehlendes Bild oder einen fehlenden Anhang markiert nur der Editor. Die Liste nennt den Grund: „Dokument fehlt", wenn es das Ziel im Bereich nicht gibt; „Überschrift fehlt" oder „Block-Anker fehlt", wenn es das Dokument gibt, die Stelle darin aber nicht; „Außerhalb des Bereichs", wenn der Pfad eines Verweises aus dem Bereich hinausführt und die Anwendung ihn deshalb nicht öffnet.

Ein Verweis in einen [verknüpften Bereich](linking.md) wird nach dessen Bestand beurteilt: Fehlt das Dokument dort, lautet der Grund „Im verknüpften Bereich nicht gefunden"; ist das Kürzel unbekannt oder der Bereich verschoben, lautet er „Verknüpfung nicht nutzbar". Ist ein verknüpfter Bereich gerade nicht erreichbar, werden seine Verweise nicht beurteilt, und unter der Liste steht eine Zeile mit ihrer Zahl.

Nicht in der Liste stehen Verweise auf ein vorhandenes Ziel, gleich ob sie es über den Namen, einen Alias, einen Pfad oder als Unterseite erreichen; auch ein Name, den es im Bereich zweimal gibt, hat ein Ziel. Ein Verweis auf einen Datensatz einer Datenbank-Tabelle gilt nach denselben Regeln als vorhanden wie im Editor. Ebenso wenig erscheinen Web-Adressen, Verweise in Code-Blöcken und im Inline-Code sowie Verweise, deren Ziel einen Platzhalter einer Vorlage in doppelten geschweiften Klammern enthält: Ihr Ziel entsteht erst beim Anwenden der Vorlage.

Anders als sonst auf dieser Seite wird hier **je Verweis** gezählt, nicht je Datei: Derselbe tote Verweis an drei Stellen ergibt drei Zeilen. Auch diese Liste ist **vollständig** und nicht gekürzt. Die Kennzahl „Verweise ohne Ziel" im Abschnitt „Inhalte" nennt ihre Zahl; ihr Wert springt zur Liste, mit der Tastatur wie bei der Kennzahl der Dateien ohne eingehenden Verweis. Ein Klick auf eine Zeile öffnet das Dokument an der Zeile des Verweises; mit der Tastatur führt Tabulator zum Dokument-Namen, und Eingabe öffnet es. Gibt es keinen solchen Verweis, zeigt die Liste „Keine", und der Wert der Kennzahl bleibt ohne Wirkung. Die Liste öffnet nur: Sie legt kein fehlendes Dokument an und ändert keinen Verweis.

**Nicht Gegenstand der Liste** sind Verweise auf Bilder und andere Anlagen, Überschriften und Block-Anker in einem verknüpften Bereich und Verweise, die erst zur Laufzeit entstehen, etwa aus Abfragen. Eine abgeschaltete [Erweiterung](extensions.md) nimmt ihre Verweise aus der Prüfung: Ist „Wiki-Links" abgeschaltet, sind Verweise in doppelten eckigen Klammern gewöhnlicher Text und erscheinen nicht, Markdown-Verweise werden weiter geprüft. Ohne „Canvas-Ansicht", „Dashboard" oder „Diagramm zu einer Datentabelle" bleiben deren Karten, Kacheln und Diagramm-Angaben unbeurteilt, ohne „Perspective Datatable" alle Verweise in den Zellen einer Datentabelle. Ist „Datenbank" abgeschaltet, wird ein Verweis auf einen Datensatz nicht beanstandet; sind die „Bereichs-Verknüpfungen" abgeschaltet, wird kein Verweis in einen verknüpften Bereich beurteilt.

Die Zahlen tragen oben einen Stand-Zeitstempel und werden **auf Anforderung** erhoben, nicht laufend: Der Knopf „Aktualisieren" erhebt neu, ebenso der erneute Aufruf des Menü-Eintrags. Wird der Bereich beim Öffnen der Seite noch eingelesen, holt sie die Zahlen einmal von selbst nach, sobald das Einlesen fertig ist. Sie zeigen den **gespeicherten** Stand: Was in einem offenen Dokument geschrieben, aber noch nicht gespeichert ist, steckt nicht in den Zahlen. Die Seite sagt das über den Zahlen und nennt dabei, wie viele offene Dokumente gerade ungespeicherte Änderungen tragen. Ohne geöffneten Bereich gibt es keinen abgegrenzten Datei-Raum; der Eintrag ist dann ausgegraut. Die Funktion ist als Erweiterung „Bereichs-Statistik" abschaltbar.

Diese Seite gilt immer **einem** Bereich, dem geöffneten. Eine knappe Kennzahlen-Sicht über **mehrere** Gefäße nebeneinander — auch über Bereiche, Bücher und Bücherregale, die gerade nicht geöffnet sind — steht auf der Seite [My Extended Memory](my-extended-memory.md); von dort führt ein Weg zurück in diese ausführliche Statistik.

### Zuletzt geöffnete Bereiche

„Datei → Bereich → Zuletzt geöffnete Bereiche" listet die zuletzt geöffneten Bereiche mit ihrem Ordnernamen. Ein Klick öffnet den Bereich nach den üblichen Regeln. Bereiche werden mit der Sitzung wiederhergestellt; fehlt ein Bereichs-Ordner beim Start, wird die zugehörige Applikation nicht wiederhergestellt und ein Hinweis gezeigt. Ein Fenster ohne Bereich, das an ihre Stelle tritt, öffnet in Lage, Größe und Maximierung ihres ersten Fensters; Reiter und Bereich gehen nicht mit.

### Start-Seite eines Bereichs

Ein Bereich kann eine seiner Dateien als **Start-Seite** führen: Sie öffnet sich beim Öffnen des Bereichs von selbst, so wie ein Buch seine erste Seite aufschlägt. Festgelegt und wieder entfernt wird sie über das Kontextmenü einer Datei im Bereichs-Panel; die festgelegte Datei ist dort an einem vorangestellten Zeichen und halbfetter Schrift erkennbar.

Die **Sitzungs-Wiederherstellung hat Vorrang**: Kommt beim Programmstart eine Bereichs-Applikation mit ihren zuvor geöffneten Dokumenten zurück, bleibt die Start-Seite zu — Sie arbeiten dort weiter, wo Sie aufgehört haben. Sie öffnet sich, wo es nichts wiederherzustellen gibt: beim Öffnen eines Bereichs im laufenden Betrieb und beim Programmstart einer Bereichs-Applikation ohne gespeicherte Dokumente. Der Sprung in einen bereits laufenden Bereich, auch der Wechsel über die Nachfrage, öffnet ihn nicht neu und lässt die Start-Seite unangetastet; „Zusätzlich öffnen“ öffnet ihn dagegen wie beim ersten Mal, samt Start-Seite.

Die Festlegung gehört zum Bereich und wandert mit seinem Ordner. Wird die Datei innerhalb der Anwendung umbenannt oder verschoben, zieht die Festlegung mit; verlässt die Datei den Bereich, entfällt sie. Zeigt die Festlegung ins Leere, öffnet der Bereich unverändert und die Anwendung weist darauf hin — ein Bereich ohne Start-Seite verhält sich wie zuvor.

## Arbeitsbereiche

Ein **Arbeitsbereich** ist eine benannte, dauerhaft gespeicherte Applikation: Er umfasst alle ihre Fenster mit Panes, Tabs samt Ansichts-Einstellungen, Tab-Gruppen, einer eventuellen Bereichs-Bindung und den ungespeicherten Entwürfen. Ein geöffneter Arbeitsbereich hält seinen Stand **automatisch** aktuell, ohne manuellen Speicher-Schritt; beim erneuten Öffnen geht die Arbeit exakt am letzten Stand weiter. Zugang: das Untermenü „Datei → Arbeitsbereiche" mit der Liste aller Arbeitsbereiche (der Farbpunkt zeigt zugleich den Zustand: gefüllt = geöffnet, Ring = geschlossen) und den vier Aktionen darunter; dieselben Aktionen stehen als Kommandos in der Kommando-Palette bereit.

**Die Liste nennt den gebundenen Ordner.** Ist ein Arbeitsbereich an einen Ordner gebunden, steht sein Eintrag einzeilig als „Name — Ordnername". Genannt wird allein der Name des Ordners, nicht der ganze Pfad: Eine Menü-Beschriftung ist einzeilig, und ein vollständiger Pfad sprengte jede brauchbare Menü-Breite — ihn zeigt die Verwaltung. Ein Arbeitsbereich **ohne** Bindung trägt allein seinen Namen, ohne Trenner und ohne Platzhalter. Sehr lange Angaben werden je Bestandteil gekürzt, damit ein langer Name dem Ordnernamen nicht den Platz nimmt. Gezeigt wird die Bindung nur; setzen oder lösen lässt sie sich weder hier noch in der Verwaltung.

**Bereich und Arbeitsbereich sind zwei verschiedene Dinge:** Ein *Bereich* bindet eine Applikation an einen **Ordner** und begrenzt ihren Arbeitsraum (siehe oben). Ein *Arbeitsbereich* ist eine benannte, wieder öffenbare **Fenster-Sammlung**, also ein gespeicherter Arbeitszustand. Beides lässt sich kombinieren: Ein Arbeitsbereich, dessen Applikation einen Bereich gebunden hat, nimmt diese Bindung in seine Ablage mit auf.

**Titelleisten-Farbe:** Fenster eines geöffneten Arbeitsbereichs tragen dessen Farbkennung in der Fenster-Titelleiste — im hellen Theme als kräftige, im dunklen Theme als pastellige Paletten-Variante, jeweils mit passender Titel-Textfarbe. Die Färbung folgt dem Lebenszyklus: Sie erscheint beim Öffnen, wechselt sofort mit der Farbe in der Verwaltung, verschwindet beim Schließen oder Löschen und entfällt mit dem Ausschalten der Erweiterung „Arbeitsbereiche". Sie setzt Windows 11 voraus und entfällt damit unter Linux; ohne diese Unterstützung bleibt die Standard-Titelleiste, die App ist davon nicht beeinträchtigt. Der Arbeitsbereich selbst, sein Farbpunkt in Menü und Verwaltung und der Fenstertitel bleiben auf jeder Plattform unverändert.

### Lebenszyklus

- **Anlegen:** „Als Arbeitsbereich speichern…" benennt die laufende Applikation samt aller Fenster (der Dialog fragt Name und Farbe ab; die Farben stammen aus der Acht-Farben-Palette der Tab-Gruppen). „Neuer Arbeitsbereich…" legt einen leeren Arbeitsbereich an und öffnet sofort dessen erstes Fenster.
- **Öffnen:** Ein Klick auf einen Listen-Eintrag stellt alle Fenster am letzten Stand wieder her. Derselbe Arbeitsbereich ist nie doppelt geöffnet; ist er bereits offen, wechselt der Fokus auf sein zuletzt aktives Fenster.
- **Schließen:** „Arbeitsbereich schließen" (oder das Schließen des letzten Fensters) friert den Stand ein und schließt alle Fenster des Arbeitsbereichs. Ungespeicherte Änderungen benannter Dateien laufen über die üblichen Speichern-Nachfragen; ein Abbruch stoppt das Schließen. Ungespeicherte Unbenannt-Tabs wandern ohne Nachfrage in die Ablage und kehren beim nächsten Öffnen des Arbeitsbereichs zurück.
- **Umbenennen und Farbe:** jederzeit über „Arbeitsbereiche verwalten…"; der Fenster-Titel zieht sofort nach.
- **Löschen:** entfernt nach einer Bestätigung nur die Ablage, niemals Markdown-Dateien. Ein gerade geöffneter Arbeitsbereich wird dabei nicht geschlossen, sondern läuft als gewöhnliche unbenannte Applikation weiter; seine noch gespeicherten Entwürfe gehen in den allgemeinen Entwurfs-Zwischenspeicher über.

### Verwaltung

„Arbeitsbereiche verwalten…" öffnet die Seite **„Arbeitsbereiche"** mit eigenem Reiter. Sie zeigt je Arbeitsbereich eine Zeile: links den Farbpunkt, der zugleich den Zustand zeigt, daneben fett den Namen, bei einem an einen Ordner gebundenen Arbeitsbereich darunter dessen **vollständigen Pfad** und zuunterst Zustand (offen oder geschlossen) und Zeitpunkt des letzten Öffnens. Name und Pfad stehen immer vollständig da; was nicht in eine Zeile passt, bricht um. Rechts stehen die Aktionen **Öffnen**, **Umbenennen und Farbe…** sowie **Löschen**; ist die Seite schmal, etwa in einem schmalen Fenster oder neben einer geöffneten Sidebar, rücken sie unter die Angaben. Mit vielen Arbeitsbereichen rollt die Seite senkrecht; ohne Arbeitsbereich zeigt sie statt der Liste den Hinweis, dass noch keiner angelegt ist. Buch und Bücherregal eines Arbeitsbereichs nennt die Seite nicht; sie stehen mit allen übrigen Angaben auf der Seite [My Extended Memory](my-extended-memory.md).

**Jede Aktion wirkt sofort.** Die Seite kennt keinen Schritt zum Übernehmen oder Verwerfen und keine Schaltflächen dafür; geschlossen wird sie über ihren Reiter. „Umbenennen und Farbe…" öffnet das kleine Fenster für Name und Farbe über der Seite, „Löschen" fragt vorher nach. Ändert sich ein Arbeitsbereich, während die Seite geöffnet ist — auch aus einem anderen Fenster heraus —, zeigt sie den neuen Stand, ohne dass Sie sie neu öffnen.

**Hier wird auch die Reihenfolge gesetzt.** Jede Zeile trägt zwei Pfeil-Schaltflächen, „Nach oben schieben" und „Nach unten schieben"; jeder Klick bewegt den Eintrag um eine Position. Die neue Reihenfolge gilt **sofort** und ebenso im Untermenü „Datei → Arbeitsbereiche", sie wird unmittelbar gespeichert und überdauert das Schließen der Seite wie den Neustart der Anwendung — einen Bestätigungs-Schritt gibt es nicht. Am ersten Eintrag ist „nach oben" abgeblendet, am letzten „nach unten"; die Schaltflächen bleiben dabei stehen, damit der zweite Klick an derselben Bildschirm-Stelle noch dasselbe bedeutet. Beide Wege sind mit der Tastatur erreichbar, und der Fokus bleibt nach der Bewegung am verschobenen Eintrag — so schiebt sich ein Arbeitsbereich mit mehreren Anschlägen durch die Liste. Ziehen mit der Maus ist nicht vorgesehen.

Ein neu angelegter Arbeitsbereich hängt sich **hinten** an. Eine Sortierung nach Namen, Zustand oder letztem Öffnen gibt es nicht: Es gibt genau eine Reihenfolge, und das ist die, die Sie gesetzt haben.

**Die Seite steht in jedem Fenster höchstens einmal.** Ein erneutes „Arbeitsbereiche verwalten…" holt die bereits geöffnete Seite nach vorn, statt eine zweite zu öffnen. Wie die Einstellungen und My Extended Memory kehrt sie **nicht** mit der Sitzung zurück: Nach einem Neustart öffnen Sie sie bei Bedarf wieder über den Menüpunkt oder die Kommando-Palette.

**Wird die Erweiterung „Arbeitsbereiche" ausgeschaltet, während die Seite geöffnet ist,** bleibt die Seite stehen und zeigt statt der Liste einen Hinweis; bedienen lässt sich dann keine Aktion. Die Arbeitsbereiche bleiben gespeichert, und nach dem Wieder-Einschalten steht die Liste wieder da, ohne dass Sie die Seite neu öffnen.

### Sitzungs-Wiederherstellung und Grenzfälle

Bei aktiver Sitzungs-Wiederherstellung kehren beim nächsten Start die unbenannten Applikationen **und** alle beim Beenden geöffneten Arbeitsbereiche zurück. Ist die Wiederherstellung ausgeschaltet, startet wie gewohnt ein leeres Fenster; die Ablagen bleiben vollständig erhalten und lassen sich jederzeit über das Untermenü öffnen. Fehlt der gebundene Bereichs-Ordner eines Arbeitsbereichs beim Öffnen, erscheint ein Hinweis und das Öffnen unterbleibt; die Ablage bleibt unverändert.

Die Funktion ist als Erweiterung „Arbeitsbereiche" abschaltbar: Untermenü und Kommandos verschwinden dann, die Seite „Arbeitsbereiche" lässt sich nicht mehr öffnen, und eine bereits geöffnete zeigt statt der Liste einen Hinweis (siehe „Verwaltung"); die Ablagen und geöffnete Arbeitsbereiche bleiben unangetastet; beim Wieder-Einschalten ist alles unverändert da.

## Lese-Position

Jedes Dokument öffnet an der Stelle, an der Sie es zuletzt verlassen haben. Gemerkt werden die oberste sichtbare Zeile und die Schreibmarke. Es ist in jeder Ansicht dieselbe Stelle: Wechseln Sie von der gerenderten Ansicht in den Quellcode oder in den Live-Modus, steht oben dieselbe Zeile, und beim Wechsel zurück ebenso. Wechseln Sie zwischen geöffneten Dokumenten, kehrt auch die Schreibmarke an ihren Platz zurück. Einzustellen ist dafür nichts.

Gemerkt wird die Stelle, sobald Sie kurz innehalten, und spätestens beim Schließen des Reiters, des Fensters oder der Anwendung. Sie überdauert einen Neustart: Auch die Reiter, die beim Programmstart wiederhergestellt werden, stehen an ihrer Stelle, und ist die Sitzungs-Wiederherstellung ausgeschaltet, öffnet ein Dokument beim nächsten Öffnen an seiner Stelle. Ein Lesezeichen öffnet ein geschlossenes Dokument an seiner Stelle; ist das Dokument schon geöffnet, kommt es nach vorn und bleibt, wo es steht.

**Ein angesteuertes Ziel geht vor.** Öffnen Sie ein Dokument mit einem bestimmten Ziel darin, öffnet es am Ziel und nicht an der gemerkten Stelle: über einen Verweis auf eine Überschrift oder einen Block, einen Suchtreffer, einen Eintrag im Panel „Backlinks“, eine Erinnerung oder einen Aufgaben-Treffer mit Zeile.

**Grenzen:**

- Ist ein Dokument inzwischen kürzer geworden, öffnet es an seinem Ende.
- Gemerkt werden die zuletzt gelesenen 500 Dokumente; ein länger nicht gelesenes beginnt wieder oben.
- Benennen Sie ein Dokument in der Anwendung um, auch zusammen mit seinen Unterseiten, behält es seine Stelle; dasselbe gilt, wenn die Anwendung selbst eine Datei verschiebt. Wird es außerhalb der Anwendung umbenannt oder verschoben, beginnt es wieder oben.
- Unbenannte Dokumente, Handbuch-Seiten und System-Seiten wie die Einstellungen haben keine Lese-Position.
- Die Anwendung merkt sich die Stellen in ihren eigenen Daten, nicht im Dokument; die Dokumente selbst bleiben unverändert.

Wie Sie nach einem Sprung an die vorige Stelle zurückkehren, beschreibt der Abschnitt „Vor und Zurück“ auf der Seite [Vernetzung](linking.md).
