# Perspective Datatable

Die Perspective Datatable ist eine **typisierte Datentabelle mit Rechenfunktionen**: Spalten haben feste Wertetypen, Zellen nehmen nur typ-gerechte Werte an, Aggregat-Zeilen rechnen live, berechnete Spalten werten Ausdrücke pro Zeile aus. Bearbeitet wird direkt im gerenderten Grid; alle Daten stehen als Klartext im Dokument.

Abgrenzung: Die [Perspective Table](perspective-table.md) zielt auf reichhaltige Text-Inhalte (mehrzeilige Block-Zellen, Spans, Status-Hervorhebung). Die Datatable zielt auf **strukturierte, rechenbare Daten** — kleine Bestände wie Ausgaben, Zeiterfassung oder Inventarlisten. Die Datentabelle gehört zu den [internen Erweiterungen](extensions.md) und lässt sich dort deaktivieren; deaktiviert bleibt der Block ein regulärer Code-Block.

Die Werte einer Datentabelle lassen sich als Linien-, Balken-, Kreis- oder Donut-Diagramm zeigen; wie, beschreibt die Seite [Diagramme zu Tabellen](charts.md).

## Aufbau des Blocks

Ein Code-Block mit dem Sprach-Tag `perspective-datatable` enthält Kopf-Direktiven und Datenzeilen:

````markdown
```perspective-datatable
columns: Name:text, Datum:date, Betrag:number(2), Erledigt:boolean
aggregate: Betrag:sum+avg, Erledigt:count
| Anna | 2026-07-08 | 12.50 | x |
| Bert | 2026-06-30 | -3 |  |
```
````

Gerendert erscheint das Grid mit Kopfzeile, Typ-Symbolen und Aggregat-Zeile:

```perspective-datatable
columns: Name:text, Datum:date, Betrag:number(2), Erledigt:boolean
aggregate: Betrag:sum+avg, Erledigt:count
| Anna | 2026-07-08 | 12.50 | x |
| Bert | 2026-06-30 | -3 |  |
```

- **`table:`** (optional) gibt der Tabelle einen Namen, etwa `table: Umsatz`; unter ihm nennt ein [Diagramm](charts.md) die Tabelle, und Verweise, Einbettungen und [Block-Eigenschaften](block-properties.md) erreichen sie.
- **`columns:`** (Pflicht) deklariert die Spalten als `Name:typ`, kommagetrennt. Spaltennamen dürfen Leerzeichen enthalten.
- **`aggregate:`** (optional) ordnet Spalten Aggregat-Funktionen zu, mehrere je Spalte mit `+` kombiniert.
- **`types:`** (optional) schaltet die Typangabe unter den Überschriften: `shown` oder `hidden`. Ohne die Zeile erscheint sie.
- **Datenzeilen** stehen in Pipe-Notation (`| … | … |`), eine Zeile pro Datensatz. Ein `|` im Text wird als `\|` geschrieben.


### Eigene Überschrift je Spalte

Die Spalten-Kennung ist zugleich die Überschrift. Sie muss kurz und ohne Trennzeichen bleiben, weil Aggregate und berechnete Spalten sie als Namen ansprechen. Wer eine sprechende Überschrift will, schreibt sie in doppelten Anführungszeichen hinter die Kennung:

```
columns: Betrag:number(2), Gesamt "Gesamt (brutto, in €)":number(2) = Betrag * 2
```

Der Anzeigetext darf beliebige Zeichen tragen, auch Leerzeichen, Komma, Doppelpunkt und Gleichheitszeichen; ein Anführungszeichen darin wird verdoppelt geschrieben. Angesprochen wird die Spalte weiterhin nur über ihre Kennung, und sie bleibt am Spaltenkopf als Merkzettel erreichbar.

### Der Name der Tabelle

Die Zeile `table:` steht bei den Kopf-Angaben vor den Datenzeilen und höchstens einmal im Block; beim Bearbeiten im Grid bleibt sie als erste Zeile erhalten. Für den Namen gelten die Regeln der [Block-Anker](linking.md): Buchstaben (auch Umlaute und ß), Ziffern, Bindestrich und Unterstrich, kein Leerzeichen, kein Punkt; Groß- und Kleinschreibung zählen. `[[Dokument#^Umsatz]]` springt zur Tabelle, `![[Dokument#^Umsatz]]` bettet sie ein. Tragen zwei Blöcke im Dokument denselben Namen, gilt das erste Vorkommen; die Tabelle meldet das nicht als Fehler, das Panel [Block-Eigenschaften](block-properties.md) weist auf die Mehrfach-Vergabe hin. Ist die Datentabelle ausgeschaltet, steht die Zeile im Code-Block als Text, und der Name bleibt Sprungziel.

## Spalten-Typen und Formate

| Typ | Speicherform | Beispiel |
|---|---|---|
| `text` | freier Text | `Anna` |
| `number` | Punkt-Dezimal | `12.5`, `-3` |
| `date` | `JJJJ-MM-TT` | `2026-07-08` |
| `time` | `HH:MM` | `09:30` |
| `boolean` | `x` (wahr) oder leer (falsch) | `x` |

`number` kennt ein optionales Anzeige-Format: `Betrag:number(2)` zeigt zwei Dezimalstellen. Anzeige und Speicherform bleiben bewusst identisch lesbar (keine Locale-Umformatung); leere Zellen sind bei allen Typen gültig. Ein Wert, der nicht zum Spalten-Typ passt, wird als **Fehler-Zelle** markiert — der Text bleibt erhalten, ein Tooltip erklärt das erwartete Format, und der Wert fließt nicht in Aggregate ein.

## Verweise und Schlagworte in Text-Zellen

In einer Spalte vom Typ `text` wirken Verweise und Schlagworte wie im übrigen Dokument:

````markdown
```perspective-datatable
columns: Posten:text, Betrag:number(2)
| Miete für [[Wohnung]] #fix | 850 |
| Zugticket, siehe [[Reise 2026\|Reiseplan]] | 120 |
| Kursgebühr, [Anmeldung](https://example.org) | 60 |
```
````

- **Was wirkt**: `[[Ziel]]`, `[[Ziel#Anker]]` und der Verweis mit Alias, der in der Zelle `[[Ziel\|Alias]]` lautet, weil jedes `|` in einer Zelle als `\|` steht; dazu der Markdown-Link `[Text](Ziel)`, auch mit Web-Adresse, und `#schlagwort`. Eine Einbettung `![[Ziel]]` erscheint als Verweis, nicht als eingebetteter Inhalt.
- **Anzeige und Klick**: In der Lese-Ansicht, der geteilten Ansicht und im Live-Modus erscheinen sie als Verweis beziehungsweise Schlagwort. Ein Klick auf einen Verweis öffnet sein Ziel, ein Klick auf ein Schlagwort filtert die Tag-Sidebar wie im Fließtext.
- **Verweis-Netz**: Das Ziel führt das Dokument unter seinen **Backlinks**, und die **Outgoing-Links** und die [Graphenansicht](graph.md) zeigen die Verbindung. Wird das Ziel umbenannt oder verschoben, zieht der Verweis in der Zelle mit; Alias und Tabelle bleiben dabei unversehrt.
- **Schlagworte zählen**: Ein Schlagwort aus einer Zelle zählt in der Tag-Sidebar, in der Reihenfolge der Vorschläge und in Abfragen, und die [Umbenennung eines Tags](linking.md) erfasst auch Zellen.
- **Was Text bleibt**: Fett, Kursiv, Formeln und übrige Auszeichnung erscheinen so, wie sie geschrieben sind, weil eine Text-Zelle Werte trägt und keine Prosa. In Backticks gesetzt bleibt auch `[[…]]` wörtlich stehen und ist kein Verweis. Zahl-, Datum-, Uhrzeit- und Wahrheitswert-Spalten, berechnete Spalten und die Kopfzeilen des Blocks bilden keine Verweise; Sortieren, Filtern und Aggregate arbeiten auf dem geschriebenen Text.
- **Abgeschaltet**: Ist die Datentabelle abgeschaltet, erscheint der Block als Code-Block ohne anklickbare Verweise; Backlinks und das Nachziehen beim Umbenennen bleiben trotzdem bestehen. Sind Wiki-Links oder Tags abgeschaltet, bleibt der Zell-Text reiner Text.

## Aggregate

Verfügbare Funktionen je Spalten-Typ:

| Funktion | Bedeutung | Erlaubt auf |
|---|---|---|
| `sum` | Summe | `number` |
| `avg` | Durchschnitt (gerundet auf das Spalten-Format) | `number` |
| `min` / `max` | kleinster/größter Wert | `number`, `date`, `time` |
| `count` | Anzahl nicht-leerer Zellen (eine leere Text-Zelle zählt nicht; bei `boolean`: Anzahl der wahren) | alle Typen |

Leere und fehlerhafte Zellen fließen nicht ein. Die Aggregat-Zeile erscheint unter den Daten und rechnet bei jeder Änderung neu; bei gefilterter Ansicht rechnet sie über die sichtbaren Zeilen.

## Berechnete Spalten

Eine Spalte mit `= ausdruck` hinter dem Typ berechnet ihren Wert pro Zeile aus anderen Spalten:

```perspective-datatable
columns: Artikel:text, Preis:number(2), Menge:number, Gesamt:number(2) = Preis * Menge
aggregate: Gesamt:sum
| Stift | 1.20 | 10 |
| Block | 3.50 | 4 |
```

- Die Ausdrucks-Sprache ist dieselbe wie in der [Perspective-Abfrage](frontmatter-query.md): Arithmetik, Vergleiche, `choice(…)`, `default(…)`, Text-Funktionen und mehr. Dazu gehört `count(x)`; in einer Formel zählt es die Werte des genannten Feldes in der einen Zeile und ist nicht die Aggregat-Funktion `count` der Aggregat-Zeile, die über alle Zeilen zählt; eine leere Text-Zelle zählt in keiner der beiden.
- Zum Funktions-Vorrat gehören auch die mathematischen Grundfunktionen wie `round`, `pow` und `sqrt`, die Konstanten wie `pi()` und die Formeln der [Formel-Bibliothek](formula-library.md), etwa `BMI:number(1) = health.bmi(Masse, Größe)`. Bei ausgeschalteter Erweiterung «Formel-Bibliothek» zeigt jede Zelle einer Spalte mit einer solchen Formel einen Strich «—» mit dem Hinweis «Formel-Bibliothek ausgeschaltet» beim Darüberfahren; eine Angabe außerhalb des Gültigkeitsbereichs einer Formel zeigt den Strich mit der Meldung der Formel in ihrer Zelle. Beides ist kein Struktur-Fehler: Die übrigen Spalten rechnen weiter, und die Tabelle bleibt bearbeitbar.
- Spaltennamen im Ausdruck verweisen auf die Werte der jeweiligen Zeile; auch andere berechnete Spalten sind in beliebiger Deklarations-Reihenfolge nutzbar (die Auswertung löst die Abhängigkeiten auf). Kreis-Bezüge werden als Struktur-Fehler gemeldet.
- Das Ergebnis muss zum deklarierten Spalten-Typ passen, sonst zeigt die Zelle einen Fehler.
- Berechnete Werte stehen **nie im Quelltext** — sie werden immer frisch gerechnet und haben deshalb keine Datenzelle in den Pipe-Zeilen. Aggregate über berechnete Spalten rechnen auf den berechneten Werten.

## Bearbeiten im Grid

In der **geteilten Ansicht** und im **Live-Modus** ist das Grid direkt bearbeitbar, solange **Ansicht › Bearbeiten** eingeschaltet ist; ist es ausgeschaltet, lässt sich das Grid dort wie in der Lese-Ansicht nur ansehen, sortieren und filtern. Die Lese-Ansicht und Handbuch-Seiten zeigen es schreibgeschützt. Jede Übernahme schreibt in den Code-Block im Quelltext zurück — das Dokument wird regulär ungespeichert, Rückgängig/Wiederherstellen funktionieren wie gewohnt.

- **Zelle bearbeiten**: Klick auf die Zelle (oder `Enter`/`F2` bei Zell-Fokus) öffnet ein typ-gerechtes Eingabefeld. `Enter` oder Fokus-Verlust übernimmt, `Esc` verwirft, `Tab`/`Umschalt+Tab` übernimmt und springt zur nächsten bzw. vorherigen Zelle.
- **Verweise in der Zelle**: Ein Klick auf einen Verweis oder ein Schlagwort in einer Text-Zelle folgt ihm und öffnet die Zelle nicht. Ein Klick in den freien Teil der Zelle, `Enter` oder `F2` öffnen sie mit dem geschriebenen Text. Hat der Verweis selbst den Tastatur-Fokus, folgt ihm `Enter`, und `F2` öffnet die Zelle.
- **Vorschläge**: In einer Text-Zelle erscheint nach `[[` und `#` dieselbe [Vorschlagsliste](linking.md) wie im Fließtext, auch in einer leeren Zelle; `Strg+Leertaste` öffnet sie ausdrücklich. Solange sie offen ist, wählen die Pfeiltasten, `Enter` übernimmt den Vorschlag in das Feld und `Esc` schließt nur die Liste; ein zweites `Enter` übernimmt die Zelle. `Tab` übernimmt keinen Vorschlag, sondern schließt die Liste, übernimmt die Zelle und springt weiter. In Zahl-, Datum- und Uhrzeit-Zellen erscheint keine Liste, und Aufgaben-Marker schlägt sie in der Zelle nicht vor.
- **Typ-Zwang**: Ein Wert, der nicht zum Spalten-Typ passt, wird abgewiesen (Hinweis in der Statusbar); die Zelle bleibt zur Korrektur geöffnet.
- **Boolean**: Klick auf die Zelle (oder Leertaste) schaltet den Wert direkt um.
- **Zeilen**: Der Knopf unter der Tabelle fügt eine Zeile am Daten-Ende an; das ×-Symbol am Zeilenanfang löscht die Zeile.
- Zellen berechneter Spalten sind nicht bearbeitbar; Eingaben in ihren Eingangs-Spalten aktualisieren sie sofort.
- Eine Tabelle mit Struktur-Fehlern (siehe unten) ist im Grid nicht bearbeitbar, bis der Fehler im Quelltext behoben ist. Dasselbe gilt für eine Tabelle mit einem privaten Kommentar außerhalb einer Zelle, etwa in einer eigenen Zeile im Block oder am Ende der Zeile `columns:` ([Inline-Konstrukte](inline.md), Abschnitt «Kommentare»); sie wird normal angezeigt, bearbeitbar ist sie nur im Quelltext. Den Grund nennt die Statusbar: bei einem Struktur-Fehler nach einem Klick in eine Zelle, bei einem privaten Kommentar nach einem Klick in eine Zelle, `Enter` oder `F2` auf einer Zelle oder einem Klick auf die Knöpfe für Zeilen.
- Eine Tabelle in einem Zitat, in einem Callout (`> [!note]`), in einem Listenpunkt oder in einer Definitionsliste ist im Grid nicht bearbeitbar: Eine Änderung wird mit der Meldung „Datentabelle im Quelltext nicht eindeutig gefunden, Änderung verworfen" abgewiesen. Geändert wird eine solche Tabelle im Quelltext. In einem Container-Block (`::: note`, auch als neutrale Box) und im Mehrspalten-Block bleibt sie bearbeitbar.

## Sortieren und Filtern (Ansicht)

Sortieren und Filtern wirken **nur auf die Ansicht** — der Quelltext bleibt unverändert, nichts wird gespeichert oder exportiert; nach dem erneuten Öffnen der Datei ist die Ansicht neutral.

- **Sortieren**: Klick auf den Spaltenkopf sortiert typ-gerecht aufsteigend, der zweite Klick absteigend, der dritte hebt die Sortierung auf. Fehlende Werte sortieren ans Ende.
- **Filtern**: Der Umschalter am rechten Tabellen-Rand blendet die Filter-Zeile ein: Text-Spalten filtern per Enthaltensuche, Boolean-Spalten per Dreifach-Umschalter (alle/ja/nein). Ein Zusatz zeigt „n von m Zeilen"; die Aggregat-Zeile rechnet über die sichtbaren Zeilen.
- Bearbeiten bleibt in sortierter und gefilterter Ansicht möglich und trifft immer die richtige Quelltext-Zeile.

## Fehler

- **Struktur-Fehler** (unbekannter Typ, doppelte Spaltennamen, abweichende Zellen-Anzahl, ungültige Ausdrücke, ein leerer oder ungültiger Name in der Zeile `table:`, eine zweite Zeile `table:` im Block) erscheinen als Liste über dem Grid mit Zeilennummer im Block.
- **Zell-Fehler** (Wert passt nicht zum Typ) markieren nur die betroffene Zelle; der Text bleibt erhalten.

## Export

Der Portable-Export und der PDF-Export geben die Tabelle als statische Tabelle in Dokument-Reihenfolge aus — mit allen Zeilen, den gerechneten Werten der berechneten Spalten und der Aggregat-Zeile, ohne Interaktivität. Verweise und Schlagworte aus Text-Zellen erscheinen dort wie Verweise und Schlagworte im übrigen Dokument. Trägt die Tabelle einen Namen, folgt ihr im portablen Export eine Zeile `^Name`, damit Verweise im exportierten Dokument ihr Ziel behalten.

Das Kommando **«Datentabelle als CSV ausgeben…»** in der Kommando-Palette gibt die Datentabelle an der Schreibmarke als CSV-Datei aus: eine Kopfzeile aus den Spalten-Kennungen, danach je Zeile der Tabelle eine Zeile mit den Werten, wie sie im Block stehen. Berechnete Spalten und die Aggregat-Zeile fehlen; die Bestätigung in der Statusleiste nennt die ausgelassenen berechneten Spalten. Ein Dialog fragt nach Trennzeichen und dem Haken «Schutz vor Formeln», der jedem Spalten-Namen der Kopfzeile, jeder Zelle einer Text-Spalte und jedem ungültigen Wert einer anderen Spalte ein Hochkomma voranstellt, wenn er mit `=`, `+`, `-` oder `@`, einem Tabulator oder einem Wagenrücklauf beginnt; gültige Zahlen wie `-5`, Daten, Uhrzeiten und Wahrheitswerte bleiben unverändert; als Dateiname schlägt das Speichern-Fenster den Namen der Tabelle aus der Zeile `table:` vor, sonst den Namen des Dokuments. Ausgegeben wird der Stand im Editor, auch ungespeichert. Würde die CSV-Datei größer als 5 MB, meldet das Kommando, dass die Datentabelle für eine CSV-Datei zu groß ist, und schreibt nichts. Steht die Schreibmarke nicht in einer Datentabelle, meldet das Kommando das und schreibt nichts. Das Kommando gehört zur Datentabelle und wirkt auch bei abgeschalteter [Datenbank](database.md). Wie die Datei in eine Datenbank-Tabelle kommt, beschreibt dort der Abschnitt «Von der Datentabelle zur Datenbank-Tabelle».

## Grenzen

Bei mehr als 1000 Datenzeilen zeigt das Grid nur Kopfbereich und Aggregate mit einem Hinweis; die Aggregate rechnen weiterhin über alle Zeilen. Sehr große Bestände gehören in ein dediziertes Daten-Werkzeug.
