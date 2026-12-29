# Teilung großer Dokumente

Sehr große Dokumente teilt die Anwendung beim Speichern in mehrere Dateien auf und setzt sie beim Öffnen wieder zu einem Dokument zusammen. Im geöffneten Dokument arbeiten Sie wie immer: Sie sehen einen durchgehenden Text, Rückgängig läuft über die Grenzen hinweg, und die Suche findet das Dokument als Ganzes.

Der Grund ist die Bedienbarkeit. Ein Dokument, das über eine bestimmte Größe hinauswächst, macht den Wechsel in den Änderungsmodus zäh. Die Teilung hält die einzelne Datei handlich, ohne Ihnen eine Größengrenze aufzuerlegen.

## Wann geteilt wird

Geteilt wird beim **Speichern**, sobald das Dokument etwa ein Megabyte überschreitet. Das Anzeigen und Lesen ist nie betroffen.

Das erste Teilen eines Dokuments wird angekündigt. Sie können es ablehnen: Dann bleibt die Datei ungeteilt, und das geöffnete Dokument wird bis zum nächsten Öffnen auf „nur lesen" gestellt. Sind die Teile einmal angelegt, kommen weitere still dazu.

Läuft das automatische Speichern im Hintergrund, wird **nicht** ungefragt geteilt. Das Dokument bleibt so lange geändert stehen, bis Sie einmal von Hand speichern und die Frage beantworten.

Ein **Workflow** schreibt ein gewöhnliches Dokument, das dabei erstmals die Größe zum Teilen erreicht, ungeteilt weiter, ohne Frage; geteilt wird es beim nächsten Speichern von Hand mit der gewohnten Ankündigung (Seite [Workflows](workflows.md), Abschnitt „Text-Befehle und Dateien der Datenbank").

**Für Datenbank-Tabellen gilt all das etwas anders.** Eine Tabellen-Datei der [Datenbank](database.md) ist technische Ablage und nicht Ihr Text: Sie wird schon ab rund 0,7 MB geteilt, der Schnitt liegt zwischen zwei Datensätzen statt vor einer Überschrift, und angekündigt wird nichts — die Datei war nie etwas, in dem Sie von Hand arbeiten. Alles Weitere auf dieser Seite gilt für sie unverändert, mit einer Ausnahme: Die Suche über den Bereich nimmt eine Tabellen-Datei ohne ihre Datensätze auf, gleich in welchem Teil sie stehen. Dazu kommt: Eine Datei, die nur wie ein Teil heißt, sperrt eine geteilte Tabelle für Änderungen, bis die Lage geklärt ist (Seite [Datenbank](database.md), Abschnitt „Aufteilung großer Datenbestände").

## Wo geschnitten wird

Geschnitten wird ausschließlich vor einer **Überschrift der obersten zwei Ebenen**, also vor einer Zeile, die mit einer oder zwei Rauten beginnt:

```markdown
# Erstes Kapitel

Text …

## Ein Abschnitt
```

Damit liegt nie ein Konstrukt über einer Grenze: Kein Code-Block, keine Tabelle, keine Aufzählung und kein Callout wird auseinandergerissen. Überschriften innerhalb eines Code-Blocks oder in einem Zitat zählen nicht als Schnittstelle.

**Findet sich keine solche Überschrift, wird nicht geteilt.** Ein sehr großes Dokument ohne Überschriften bleibt eine einzige Datei; die Statusleiste sagt Ihnen einmal, warum. Der Preis ist bewusst so gewählt: Ein Schnitt an einer beliebigen Stelle träfe mitten in zusammengehörenden Text.

## Wie die Teile heißen

Die erste Datei behält den Namen des Dokuments unverändert. Die Folgeteile tragen denselben Namen mit einem Zusatz:

```text
Reisebericht.md
Reisebericht•part-00002.md
Reisebericht•part-00003.md
```

Das Trennzeichen ist der **Aufzählungspunkt** `•`. Es ist bewusst ein anderes als das der [Unterseiten](subpages.md), die den Bruchstrich `∕` verwenden: Ein Teil ist keine Unterseite, und beide sollen auf den ersten Blick unterscheidbar sein.

Liegt im Ordner schon eine Datei, deren Name zu einem Teil passt, die aber nicht zu diesem Dokument gehört, ersetzt die **erste Teilung** sie nie. Das Dokument bleibt dann ungeteilt in seiner Datei, und die Statusleiste sagt Ihnen einmal, warum. Ein Workflow schreibt in diesem Fall ebenfalls ungeteilt, ohne Hinweis. Benennen oder verschieben Sie die andere Datei, wird beim nächsten Speichern wie gewohnt geteilt. Ist das Dokument schon geteilt und belegt eine solche Datei den Namen seines nächsten Teils, wird das Speichern abgewiesen. Die Meldung nennt die Datei, geschrieben wird nichts, und Ihr Text bleibt im Reiter.

Jede Teil-Datei ist eine gewöhnliche Markdown-Datei und für sich lesbar. In ihrem Kopf steht eine technische Zeile, die ihre Zugehörigkeit und ihre Position festhält:

```yaml
doc-part: v1|2|Reisebericht
```

Diese Zeile ist die verbindliche Auskunft darüber, was zusammengehört — nicht der Dateiname. Verschieben Sie eine Teil-Datei in einen anderen Ordner, findet das Dokument sie nicht mehr.

## Was Sie im Programm davon sehen

Wenig, und das ist die Absicht:

- **Reiter und Editor** zeigen ein durchgehendes Dokument.
- **Die Datei-Liste des Bereichs** zeigt nur das Dokument, nicht seine Teile.
- **Die Suche** meldet einen Treffer aus einem hinteren Teil als Treffer des Dokuments; der Sprung öffnet es an der Fundstelle.
- **Umbenennen, Verschieben und Löschen** nehmen alle Teile mit, auch beim Verschieben einer Kapitel-Datei in einem Buch und in einem Workflow. Liegt am Ziel schon eine Datei mit dem Namen des Dokuments oder eines seiner Teile, wird abgewiesen, und keine Datei bewegt sich. Die Meldung nennt die Datei, die den Namen belegt. Das kann ein übrig gebliebener Teil eines früher gelöschten geteilten Dokuments sein; dann hilft es, diese Datei umzubenennen, zu verschieben oder, wenn sie nicht mehr gebraucht wird, zu löschen. Auch eine Datei neben dem Dokument, die nur wie einer seiner Teile heißt, hält das Umbenennen und Verschieben an, selbst wenn das Dokument nicht geteilt ist: Die Meldung nennt sie, und keine Datei bewegt sich. Bleibt beim Löschen ein Teil zurück, nennt die Meldung ihn.
- **Abfragen** mit `LIST` oder `TABLE` und der Daten-Abzug der Skript-Blöcke führen das Dokument in einer Zeile, mit den Schlagworten und Verweisen aller Teile; Größe und Änderungs-Zeitpunkt gelten für das ganze Dokument.
- **Die Backlinks** nennen einen Verweis aus einem hinteren Teil unter dem Namen des Dokuments. Ein Klick darauf oder auf den Text einer Aufgabe in einer Abfrage öffnet das Dokument an der Fundstelle, ohne zweiten Reiter.
- **Im Kopf der ersten Datei** steht die Zuordnungs-Zeile. Sie ist die sichtbare Spur der Teilung und erscheint auch in den Eigenschaften.

Im Dateimanager Ihres Betriebssystems sehen Sie die Teile weiterhin — sie sind echte Dateien in Ihrem Ordner.

## Wenn ein Teil fehlt

Fehlt beim Öffnen ein Teil, weil er gelöscht, verschoben oder noch nicht synchronisiert wurde, öffnet das Dokument **nur lesend** und nennt die fehlende Position. Speichern ist gesperrt, solange die Lücke besteht: Ein Schreiben aus dem unvollständigen Text würde den fehlenden Teil endgültig verlieren.

Holen Sie die fehlende Datei zuerst zurück, aus dem Papierkorb oder aus einer Datensicherung, und legen Sie sie wieder in den Ordner des Dokuments. Beim nächsten Öffnen ist das Dokument vollständig und beschreibbar, ohne dass Sie etwas zurücksetzen müssen.

Erst wenn die Datei endgültig verloren ist, hilft eine leere Ersatz-Datei. Kopieren Sie vorher alle Dateien des Dokuments als Sicherung, auch die Begleitdatei `.mdd`. Legen Sie dann eine Textdatei mit dem Namen des fehlenden Teils an, die nur den Dateikopf mit der Zuordnungs-Zeile enthält. Für den zweiten Teil von `Reisebericht.md` heißt sie `Reisebericht•part-00002.md` und hat diesen Inhalt:

```yaml
---
doc-part: v1|2|Reisebericht
---
```

Bei einem anderen Teil steht seine Nummer an der Stelle der `2`: im Dateinamen immer fünfstellig, beim zwölften Teil also `part-00012`, in der Zeile als einfache Zahl, also `12`. Beim nächsten Öffnen ist das Dokument wieder beschreibbar, nur der Text des verlorenen Teils fehlt darin. Lassen Sie die Begleitdatei an ihrem Ort: Sie enthält auch die Historie, die Notiz und die Block-Eigenschaften des Dokuments.

Liegt im Ordner eine Datei, die wie ein Teil heißt, aber keine passende Zuordnungs-Zeile trägt, lässt die Anwendung sie aus und nennt sie beim Öffnen. Ist es die letzte Datei, bleibt das Dokument bearbeitbar; fehlt dadurch ein Teil in der Mitte, öffnet es nur lesend. Gehört die Datei nicht dazu, benennen oder verschieben Sie sie; gehört sie dazu, stellen Sie in ihrem Kopf die Zuordnungs-Zeile wieder her, die Meldung nennt die Zeile im Wortlaut.

Wurde ein Teil außerhalb der Anwendung **geändert**, meldet das Speichern einen Konflikt und überschreibt nichts.

## Speichern unter und eigenständige Kopien

**«Speichern unter…»** macht aus einem geteilten Dokument eine eigenständige Datei: Sie trägt den ganzen Text, aber keine Zuordnungs-Zeile, und gehört damit nicht mehr zum Original. Was Sie danach in ihr ändern und speichern, lässt alle Dateien des Originals unverändert. Wählen Sie als Ziel die Datei des Dokuments selbst, wirkt der Befehl wie «Speichern». Gehört das Ziel zu einem anderen geteilten Dokument, ersetzt die Anwendung es nicht; eine Meldung sagt das, und der Speichern-Dialog erscheint erneut.

Fehlte schon beim Öffnen ein Teil, schreibt «Speichern unter…» nichts und nennt den fehlenden Teil. Verschwindet ein Teil erst, nachdem das Dokument vollständig geöffnet war, ist der Text im Reiter noch ganz: «Speichern unter…» an einem anderen Ort sichert ihn dann als eigenständiges Dokument, auch wenn das Speichern zuvor abgewiesen wurde.

Ebenso eigenständig und mit dem ganzen Text entstehen der Export als portables Markdown, eine neue Datei aus einer Vorlage, die selbst geteilt ist, und ein geteiltes Dokument, das als Anlage abgelegt wird. Fehlt dabei ein Teil, entsteht keine Datei.

## Teile wieder vereinen

Der Menüpunkt **Datei → Weitere Datei-Funktionen → Teile wieder vereinen…** macht aus den Teilen wieder eine einzelne Datei und löscht die Teil-Dateien. Das geschieht nur auf diese Anforderung hin, nie von selbst.

Ist das vereinte Dokument größer als die Schwelle, warnt der Befehl vorher: Beim nächsten Speichern würde es sofort wieder geteilt. Der Inhalt geht dabei nicht verloren, aber der Befehl bliebe ohne dauerhafte Wirkung.

Fehlt ein Teil, verweigert der Befehl die Arbeit — er würde die übrigen Teile löschen und den Verlust endgültig machen.
