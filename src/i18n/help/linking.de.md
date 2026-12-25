# Vernetzung

Wiki-Links, Anker, Embeds und Tags verbinden Markdown-Dateien zu einem Netz. Die Beispiele dieser Seite zeigen die Syntax; ihre Ziele existieren im Handbuch nicht, in eigenen Dateien öffnen die Links die Ziel-Datei als Tab.

**Wie ein Link aussieht, hängt von der Ansicht ab.** In der Live-Ansicht ist er dauerhaft unterstrichen, damit beim Schreiben ohne Überfahren mit der Maus zu sehen ist, dass hinter einem Text ein Link steht; die gerenderte Ansicht unterstreicht ihn erst beim Überfahren. Einzelheiten stehen auf der Seite [Ansichten und Darstellung](views-display.md).

## Wiki-Links

`[[Ziel]]` verlinkt eine Datei über ihren Namen, ohne Pfad und ohne Endung; gesucht wird in einem geöffneten Bereich im ganzen Bereich, ohne Bereich im Ordner der Datei und bis zu zwei Unterordner-Ebenen tief. Die `.md`-Endung darf entfallen oder mitgeschrieben werden.

```markdown
[[Projektplan]] öffnet projektplan.md aus dem Suchraum.
[[Projektplan|den Plan]] zeigt eigenen Anzeigetext.
```

Trifft der Name keine Datei direkt, greifen zwei Fallbacks: der Index-Treffer über den Suchraum und die [Alias-Auflösung](frontmatter.md) über das Frontmatter-Feld `aliases:`; bei mehreren Kandidaten fragt ein Auswahl-Dialog nach. Ein Verweis auf ein Bild, ein PDF oder eine andere Anlage öffnet sie als Anlage, auch ohne Endung geschrieben wie `[[bild]]`; gibt es das Ziel nicht, sagt es die Statusleiste. Der Klick in Lese- und Live-Ansicht und das Panel der ausgehenden Verweise urteilen dabei gleich. In Pipe-Tabellen-Zellen das Pipe des Anzeigetexts als `\|` escapen.

**Verweise im Frontmatter zählen mit.** Steht ein Wiki-Link als Wert einer Eigenschaft im [Frontmatter](frontmatter.md), allein oder als Eintrag einer Liste, gilt er wie ein Link im Text: Er erscheint in den Backlinks des Ziels, in der [Graphenansicht](graph.md) und in den Link-Feldern `file.inlinks` und `file.outlinks` der [Perspective-Abfrage](frontmatter-query.md), und beim Umbenennen der Ziel-Datei zieht ihn das Link-Update nach. Der Wert steht in Anführungszeichen, weil die doppelten eckigen Klammern ohne sie als verschachtelte Liste gelesen würden:

```markdown
---
projekt: "[[Vorhaben A]]"
beteiligt:
  - "[[Anna]]"
  - "[[Ben Krause|Ben]]"
---
```

Ausgewertet werden die Eigenschaften der obersten Ebene und Listen direkt darunter; Wiki-Links in verschachtelten Eigenschaften bleiben unberücksichtigt.

## Heading- und Block-Anker

Links können auf eine Überschrift oder einen Block innerhalb der Ziel-Datei zeigen:

```markdown
[[Projektplan#Meilensteine]]     springt zur Überschrift
[[Projektplan#^entscheidung-1]]  springt zum Block-Anker
[[#Wiki-Links]]                  Anker im selben Dokument
```

Block-Anker werden mit `^id` am Zeilenende gesetzt und ankern den umschließenden Block (Absatz, Listen-Eintrag, Tabellen-Zeile, Code-Block):

```markdown
Diese Entscheidung ist verbindlich. ^entscheidung-1
```

Unter einem Code-Block oder einem Diagramm steht die Kennung in einer eigenen Zeile direkt unter dem Block. Auch dort ist sie in der gerenderten Ansicht nicht zu sehen, und ein Verweis wie `[[Projektplan#^zinssatz]]` springt zum Block:

````markdown
```js
const zinssatz = 0.04;
```
^zinssatz
````

Eine [Datentabelle](datatable.md) trägt ihre Kennung in ihrem Block, als Zeile `table: Umsatz` vor den Datenzeilen; `[[Bericht#^Umsatz]]` springt zu ihr.

Unter einer Tabelle steht die Kennung ebenso in einer eigenen Zeile, mit einer Leerzeile davor und danach; sie meint dann die ganze Tabelle. Am Ende einer Tabellen-Zeile meint sie nur diese Zeile.

In den Ansichten sieht der Anker verschieden aus. Die gerenderte Ansicht zeigt ihn gar nicht — der Block ist dort nur ein Sprungziel. Der **Live-Modus** ersetzt ihn durch ein dezentes Zeichen am Zeilenende: Zeigen darauf nennt die Kennung, ein Klick setzt die Schreibmarke ans Zeilenende und klappt den Roh-Text zum Bearbeiten auf. Steht die Schreibmarke ohnehin in der Zeile, ist der Anker unverändert sichtbar. Dass der Live-Modus mehr zeigt als die gerenderte Ansicht, ist Absicht: Ein Anker ist eine Adresse, auf die von außen gezeigt wird, und beim Umbauen eines Dokuments soll sichtbar bleiben, dass es sie gibt. Trägt derselbe Block [Eigenschaften](block-properties.md), steht deren Zeichen daneben.

Defekte Anker-Ziele markiert der [Markdown-Linter](tools.md) im Editor.

In einer Tabellen-Datei der [Datenbank](database.md) zeigt `#^` außerdem auf die Kennung eines einzelnen Datensatzes: `[[Personen#^r-00042]]`. Ein solcher Verweis gilt, wenn die Tabelle den Datensatz führt; ein Block-Anker gleichen Namens behält dabei den Vorrang.

## Vor und Zurück

Wie in einem Browser führt „Zurück“ an die Stelle, an der Sie zuvor waren, und „Vor“ wieder nach vorn. So kehren Sie nach einem Verweis an die Ausgangsstelle zurück, ohne sie zu suchen.

**Bedienung:**

- `Alt+←` und `Alt+→`; umbelegen lassen sich die Kürzel unter Datei → Einstellungen… → Tastenkürzel.
- Die seitlichen Tasten der Maus.
- Ansicht → Zurück und Ansicht → Vor.
- Die Kommandos „Zurück“ und „Vor“ der Kommando-Palette.
- Die beiden Pfeil-Knöpfe in der Statusleiste. Sie sind ausgegraut, solange in ihre Richtung kein Schritt möglich ist, und lassen sich wie jede Standard-Schaltfläche ausblenden, siehe [Kommando-Platzierung](command-placement.md).

Im Quellcode und im Live-Modus bewegen `Alt+←` und `Alt+→` die Schreibmarke nicht, sondern springen ebenfalls zurück und vor. Nur im Inhaltsverzeichnis eines Buchs rücken sie bei fokussierter Kapitel-Zeile das Kapitel aus und ein, `Alt+←` rückt aus und `Alt+→` rückt ein; innerhalb seiner Ebene verschieben es `Alt+↑` und `Alt+↓`, siehe [Bücher](books.md).

**Was als Besuch zählt.** Jeder Wechsel des gezeigten Dokuments, ob über einen Reiter, `Strg+Tab`, einen Verweis oder das Öffnen eines Dokuments. Dazu die Sprünge innerhalb eines Dokuments: ein Verweis auf eine Überschrift oder einen Block, ein Klick im Panel „Inhaltsverzeichnis“ oder in einem Inhaltsverzeichnis-Block, ein Eintrag im Panel „Backlinks“ und ein Sprung aus der Trefferliste der Suche. Das Weitersuchen in der Suchleiste und der Bildlauf zählen nicht. Liegen zwei Stellen desselben Dokuments weniger als zehn Zeilen auseinander, gelten sie als eine.

**Verlauf.** Gehen Sie zurück und springen von dort an eine neue Stelle, entfällt der Teil, zu dem „Vor“ geführt hätte. Jedes Fenster hat seinen eigenen Verlauf mit höchstens 100 Einträgen; er beginnt mit dem Fenster leer und endet mit ihm. Sind zwei Spalten offen, führt der Schritt auch in die Spalte zurück, in der Sie waren.

**Geschlossene und gelöschte Dokumente.** Ein inzwischen geschlossenes Dokument öffnet „Zurück“ wieder, und zwar an der Stelle, an der Sie es verlassen haben. Ein nicht mehr vorhandenes Dokument wird übersprungen, sofern es nicht noch in einem Reiter geöffnet ist, und die Statusleiste meldet, wie viele Orte übersprungen wurden. Ist kein Schritt mehr möglich, meldet sie „Kein früherer Ort“ oder „Kein späterer Ort“.

Wo ein Dokument beim Öffnen ohne bestimmtes Ziel steht, beschreibt der Abschnitt „Lese-Position“ auf der Seite [Applikationen, Fenster und Bereiche](apps-windows.md).

## Markdown-Links auf Dateien

Auch klassische Markdown-Links öffnen `.md`-Ziele als Tab; Anker funktionieren ebenso. Dokument-interne Anker-Links springen innerhalb der Seite — hier live: [zum Tags-Kapitel](#tags).

```markdown
[Plan](unterordner/projektplan.md#meilensteine)
```

## Dateinamen mit Leerzeichen

Enthält ein Datei-Name Leerzeichen, hängt die Schreibweise vom Link-Typ ab. Wiki-Links tragen das Leerzeichen direkt:

```markdown
[[Meine Notiz]]
```

Markdown- und Bild-Links setzen das Ziel in spitze Klammern oder kodieren das Leerzeichen als `%20`:

```markdown
[Text](<Meine Notiz.md>)
![Alt](<Bild 01.png>)
[Text](Meine%20Notiz.md)
```

Ein rohes Leerzeichen ohne spitze Klammern beendet das Ziel, sodass der Link nicht erkannt wird (CommonMark). Beim Umbenennen einer Datei schreibt das Link-Update Ziele mit Leerzeichen in der `<…>`-Form; bereits `%`-kodierte Ziele behalten ihre Form.

## Wiki-Embeds

`![[Ziel]]` bettet Inhalte ein statt zu verlinken:

```markdown
![[bild.png]]            Bild, optional mit Breite: ![[bild.png|300]]
![[notizen.md]]          Markdown-Datei als gerenderter Block
![[handbuch.pdf]]        PDF im interaktiven Viewer
![[notizen.md#Kapitel]]  nur der Abschnitt unter der Überschrift
![[notizen.md#^block]]   nur der verankerte Block
```

Bei Block-Ankern wird der vollständige umschließende Block eingebettet (Listen-Eintrag mit Unterlisten, Fenced Code, Tabellen-Zeile, Blockquote), bei der Kennung in eigener Zeile unter einer Tabelle und beim Namen einer Datentabelle die ganze Tabelle. Ein Anker in einem Code-Beispiel zählt dabei nicht. Eingebettetes Markdown rendert mit eigener Quelle als Basis; Links darin lösen gegen die eingebettete Datei auf.

**Wo das Ziel gesucht wird.** Die Anwendung sucht in drei Schritten, und zwar für jede Datei-Art gleich: zuerst am Pfad relativ zur eigenen Datei, dann in der Schreibweise der Unterseiten, zuletzt über den bloßen **Namen** im ganzen Bereich. `![[bild.png]]` findet die Datei also auch dann, wenn sie in einem anderen Ordner liegt — der Pfad muss nicht getroffen werden. Der Suchraum endet an der Bereichs-Wurzel: Was außerhalb liegt, wird nicht eingebettet. Ohne gebundenen Bereich bleibt es beim Ordner der eigenen Datei. Dieselbe Grenze gilt für den Klick auf einen Verweis: Ohne geöffneten Bereich öffnet er nur, was im Ordner der eigenen Datei oder darunter liegt. Ein Ziel in einem Ordner darüber, auf einem anderen Laufwerk oder auf einem anderen Rechner im Netz öffnet nicht; die Statusleiste nennt den Grund und den Ausweg, einen Ordner, der beide enthält, mit «Bereich öffnen…» als Bereich zu öffnen. Passt im dritten Schritt kein Dateiname, findet die Anwendung die Datei auch über ihren Zweitnamen aus dem Frontmatter-Feld `aliases:`.

**Wenn das Ziel nicht erscheint.** Findet die Anwendung das Ziel nicht, steht an der Stelle der Einbettung ein Hinweis mit dem Namen des Ziels — in der Lese-Ansicht, im Live-Modus und in der geteilten Ansicht gleich. Passt der Name auf mehrere Dateien, steht dort statt einer beliebigen von ihnen der Hinweis «Einbetten nicht möglich» mit den Kandidaten; ein Pfad im Verweis macht das Ziel eindeutig.

Trägt eine Markdown-Datei denselben Namen wie eine Anlage, gewinnt die Markdown-Datei; mit Endung geschrieben (`![[bild.png]]`) ist die Sache eindeutig. Gewöhnliche Markdown-Bilder `![](pfad.png)` bleiben davon unberührt — ihre Schreibweise meint einen Pfad und keinen Namen.

Das Einbetten gehört zur [internen Erweiterung](extensions.md) «Wiki-Embeds», die ab dem Arbeitsmodus **Fortgeschritten** eingeschaltet ist. Ist sie aus, steht an der Stelle ein Verweis auf die Datei; Bilder in der Schreibweise `![Text](bild.png)` erscheinen in jedem Modus.

## Bereichs-Verknüpfungen

Zwei Bereiche lassen sich verknüpfen, damit ein Verweis über die Bereichs-Grenze führt. Eingerichtet wird das unter **Einstellungen → Aktueller Bereich → Bereichs-Verknüpfungen** (bei geöffnetem Buch heißt der Block **Aktuelles Buch**, bei geöffnetem Bücherregal **Aktuelles Bücherregal**): Dort stehen der Ordner des anderen Bereichs und ein **Kürzel**, unter dem dieser Bereich künftig angesprochen wird.

Das Kürzel gilt **nur in diesem Bereich und nur in dieser Richtung**. Wie der andere Bereich umgekehrt auf diesen verweist, wird dort eingetragen und darf anders lauten. Erlaubt sind Buchstaben, Ziffern, Bindestrich und Unterstrich; Groß- und Kleinschreibung spielt keine Rolle.

Im Text steht das Kürzel vor dem Ziel:

```markdown
[[@zt:Notiz]]            Datei «Notiz» im verknüpften Bereich «zt»
[[@zt:Ordner/Notiz]]     Ziel über seinen Pfad im verknüpften Bereich
[[@zt:Notiz#Kapitel]]    mit Anker, wie bei jedem Wiki-Link
[[@zt:Notiz|Anzeige]]    mit abweichendem Anzeige-Text
```

Gesucht wird zuerst am angegebenen Pfad und, falls dort nichts liegt, über den Namen im ganzen verknüpften Bereich — wie ein gewöhnlicher Wiki-Link im eigenen Bereich. Der Klick öffnet das Ziel im selben Fenster.

**Einbetten** lässt sich aus einem verknüpften Bereich nichts: `![[@zt:Notiz]]` zeigt an seiner Stelle einen Hinweis, der genau das sagt, gleich ob die Bereichs-Verknüpfungen eingeschaltet sind. Der Verweis `[[@zt:Notiz]]` auf dasselbe Ziel öffnet es wie beschrieben.

**Vorlagen des verknüpften Bereichs** lassen sich zusätzlich zu den eigenen anbieten; dafür gibt es je Verknüpfung einen Schalter. In der Vorlagen-Auswahl erscheinen dann beide Bestände, und jeder fremde Eintrag nennt seine Herkunft. Ohne den Schalter ändert eine Verknüpfung den Vorlagen-Bestand nicht. Ist die Erweiterung „Vorlagen" ausgeschaltet, fehlt der Schalter; die gespeicherte Wahl bleibt erhalten und gilt wieder, sobald die Erweiterung eingeschaltet ist.

**Workflows des verknüpften Bereichs** lassen sich ebenso anbieten, mit einem eigenen Schalter „Workflows" je Verknüpfung. Sie erscheinen im Menü, in der Kommando-Palette und auf der Seite der Workflow-Läufe mit dem Kürzel der Verknüpfung, starten nur von Hand und wirken im eigenen Bereich; in den verknüpften Bereich wird nichts geschrieben. Ist die Erweiterung „Workflows" ausgeschaltet, fehlt dieser Schalter ebenso, und seine gespeicherte Wahl bleibt erhalten. Einzelheiten auf der Seite [Workflows](workflows.md).

### Wenn ein verknüpfter Bereich nicht auffindbar ist

Beim Öffnen prüft ein Bereich seine Verknüpfungen, und ein Befund verhindert das Öffnen nie:

- **Der Ordner ist verschoben** — der übergeordnete Ablage-Ort ist erreichbar, der Ordner selbst nicht. Ein Hinweis bittet um den neuen Pfad. Solange er fehlt, gelten Verweise über dieses Kürzel als ungültig und werden im Editor markiert.
- **Der Ablage-Ort ist nicht erreichbar**, etwa weil ein Laufwerk getrennt ist. Dann erscheint nur ein Hinweis: Die Verknüpfung bleibt bestehen, und **nichts** wird als ungültig markiert. Ein getrenntes Laufwerk zerstört keine Verknüpfung.

Den neuen Pfad tragen Sie an derselben Stelle ein, an der die Verknüpfung steht.

### Was nicht über die Grenze trägt

Ein Verknüpfungs-Link führt **hin**, nicht zurück. Bewusst nicht über die Bereichs-Grenze tragen:

- die **Backlinks** — sie zeigen nur Verweise aus dem eigenen Bereich,
- die Kennzahl **«Dateien ohne eingehenden Verweis»** der Bereichs-Statistik,
- die **Graphenansicht**,
- die **bereichsweite Suche**,
- und die **Nachführung beim Umbenennen**: Wird eine Datei umbenannt, bleiben Verweise aus einem verknüpften Bereich unverändert. Der Editor markiert sie danach als ungültig — das ist das Netz, das sie sichtbar macht.

Die Bereichs-Verknüpfungen sind eine [Erweiterung](extensions.md) und lassen sich abschalten. Dann bleibt ein Kürzel-Verweis unaufgelöst, die Prüfung beim Öffnen unterbleibt, und aus einem verknüpften Bereich wird nichts mehr gelesen, auch nicht nach einem Neustart. Dokumente aus einem verknüpften Bereich, die beim Abschalten geöffnet sind, werden geschlossen; bei ungespeicherten Änderungen kommt vorher die übliche Rückfrage. Die eingetragenen Verknüpfungen bleiben erhalten — abgeschaltet wird die Wirkung, nicht die Angabe.

## Tags

`#tag` im Fließtext und das `tags:`-Feld im [Frontmatter](frontmatter.md) werden als Tags erkannt; Schrägstriche bilden Hierarchien wie `#projekt/markdown`. Tags sind in der Lese-Ansicht und im Live-Modus klickbar und filtern die Tag-Sidebar. Hex-Farbcodes, reine Zahlen, Anker-Links und Rauten innerhalb einer Web-Adresse sind von der Erkennung ausgenommen: In `https://example.org/#kapitel` ist `#kapitel` der Adress-Teil und kein Tag.

```markdown
Status: #projekt/markdown #review
```

### Ein Tag umbenennen

Ein Rechtsklick auf einen Eintrag der Tag-Sidebar benennt den Tag über alle seine Vorkommen im Bereich um — im Fließtext wie im `tags:`-Feld, in allen Dateien, auch in denen, die gerade nicht geöffnet sind.

**Untergeordnete Tags wandern mit.** Wird `#projekt` zu `#arbeit`, dann wird `#projekt/markdown` zu `#arbeit/markdown`. Das ist Absicht und nicht Nebenwirkung: Abfragen werten einen Tag als Vorsilbe seiner Kinder aus, und eine Umbenennung ohne sie zerlegte genau diese Abfragen. Ein Tag, der nur mit demselben Wort beginnt, bleibt unberührt — `#projektil` ist kein Kind von `#projekt`, dafür fehlt der Schrägstrich.

**Vor dem Schreiben steht die Vorschau.** Sie listet jede Fundstelle mit ihrer Zeile, weist die mitwandernden Kinder aus und lässt einzelne Stellen abwählen. Erst die Zusage im Balken über der Liste schreibt; ein Abbruch lässt den Bestand, wie er war.

Geschrieben wird innerhalb der Bereichs-Grenze, und von jeder geänderten Datei liegt der Stand davor in der [Versionshistorie](history.md) — unabhängig davon, ob die Historisierung eingeschaltet ist. Eine Datei mit ungespeicherten Änderungen bekommt die Umbenennung in ihr geöffnetes Dokument statt auf die Platte; ein Bericht am Ende nennt jede Datei und, wo etwas nicht ging, den Grund.

## Autocomplete

Beim Tippen im Edit-Modus öffnet sich ein Vorschlags-Dropdown:

- `[[` schlägt Datei-Namen und Aliases vor,
- `[[Datei#` Heading-Anker, `[[Datei#^` Block-IDs,
- `#` im Fließtext bekannte Tags.

Pfeil-Tasten navigieren, Enter wählt aus, Esc schließt.

Solange nach `[[` nichts getippt ist, stehen die zuletzt geänderten Dateien des Bereichs oben, die jüngste zuerst. Sobald gefiltert wird, führt wieder die Treffer-Güte; die Änderungszeit entscheidet dann nur noch zwischen gleichrangigen Vorschlägen.

Nach `#` stehen die im Bereich häufiger vergebenen Schlagworte oben, das häufigste zuerst; auch hier führt die Treffer-Güte, sobald etwas getippt ist, und die Häufigkeit entscheidet dann zwischen Gleichrangigen. Die Zahl hinter jedem Vorschlag nennt sie.

Die Übernahme eines Datei- oder Zweitnamen-Vorschlags schreibt die schließenden Klammern mit und setzt die Schreibmarke dahinter. Stehen sie schon da, entsteht kein zweites Paar.

In einer Tabellenzelle der Live-Ansicht erscheint dieselbe Liste an der Zelle, mit denselben Einträgen und derselben Bedienung; Einzelheiten unter [Ansichten und Darstellung](views-display.md). Ebenso erscheint sie in einer Text-Zelle der [Perspective Datatable](datatable.md), dort im Live-Modus und in der geteilten Ansicht. Aufgaben-Marker schlägt sie dort nicht vor, weil eine Tabellenzeile keine Aufgabenzeile ist; dasselbe gilt in der Quellcode-Ansicht.

## Sidebars zum Netz

Drei Sidebar-Sektionen zeigen das Netz der aktiven Datei: **Backlinks** (eingehende Links, inklusive „via Alias"), **Outgoing-Links** (alle ausgehenden Verweise in Dokument-Reihenfolge) und **Tags** (alle Tags des Suchraums mit Häufigkeit). Zugänge stehen in der [Funktions-Tabelle](functions.md). Backlinks und Tags nennen ihre Dateien ohne die Markdown-Endung und führen den vollständigen Pfad im Kurzhinweis; die Outgoing-Links zeigen die Verweis-Angabe so, wie sie im Dokument steht.

## Adresse in eine Auswahl einfügen

Ist Text markiert und die Zwischenablage enthält eine einzelne Adresse, entsteht beim Einfügen ein Link aus beidem, statt dass die Auswahl ersetzt wird. Aus der Auswahl `Projektseite` und der Adresse `https://example.org` wird:

```markdown
[Projektseite](https://example.org)
```

Enthält die Adresse Leerzeichen oder Klammern, wird das Ziel in die spitze Form gesetzt; eine `www.`-Adresse erhält das `https://`-Präfix:

```markdown
[Eintrag](<https://example.org/Titel_(Zusatz)>)
```

Ohne Auswahl, bei einem Zwischenablage-Inhalt, der nicht als einzelne Adresse erkennbar ist, sowie innerhalb von Quelltext-Bereichen bleibt es beim normalen Einfügen. Ein Rückgängig-Schritt nimmt die Umwandlung vollständig zurück. Zugang und Schalter stehen in der [Funktions-Tabelle](functions.md).
