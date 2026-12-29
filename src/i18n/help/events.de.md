# Ereignisse

Die Ereignis-Verwaltung hält **Termine, Geburtstage, Jahrestage und Projekt-Daten** direkt im Dokument: als eingebetteter Ereignis-Block mit eigenen Datenzeilen oder als Aggregation über Frontmatter-Eigenschaften aus den Dateien des Bereichs. Jeder Eintrag zeigt die **Zeitdifferenz zum heutigen Tag oder, bei gesetztem Ende, die Spanne bis zum Ende** in vier Staffelungen, dazu Meilensteine, Jahres-Wiederkehr, Filter, fünf Zusatz-Ansichten und Verknüpfungen zwischen Ereignissen.

Die Funktion gehört zu den [internen Erweiterungen](extensions.md) („Ereignisse") und setzt die [Eigenschafts-Profile](property-profiles.md) voraus — solange die Ereignis-Verwaltung eingeschaltet ist, lässt sich deren Erweiterung nicht abschalten. Deaktiviert bleibt der Block ein regulärer Code-Block.

## Aufbau des Blocks

Ein Code-Block mit dem Sprach-Tag `perspective-events` enthält optionale Kopf-Direktiven und Datenzeilen; das Kommando „Ereignis-Block einfügen" (über die Kommando-Palette, ein Kürzel ist in den Einstellungen belegbar) fügt einen leeren Block an der Cursor-Position ein:

````markdown
```perspective-events
| 2020-01-01 | | Projektstart Alpha | projekt | Kickoff-Notiz | | | | |
| 1990-03-10 | | Geburtstag Anna | geburtstag | | x | | | |
| 2024-11-11 | 2025-02-11 | Projekt-Phase | projekt | | | | | |
```
````

Gerendert erscheint die Ereignis-Tabelle mit Kategorie-Badges und der Spalte „Differenz zu heute oder zum Ende":

```perspective-events
| 2020-01-01 | | Projektstart Alpha | projekt | Kickoff-Notiz | | | | |
| 1990-03-10 | | Geburtstag Anna | geburtstag | | x | | | |
| 2024-11-11 | 2025-02-11 | Projekt-Phase | projekt | | | | | |
```

Jede Datenzeile trägt neun Zellen in fester Reihenfolge:

| Zelle | Feld | Inhalt |
|---|---|---|
| 1 | Zeitpunkt | Datum `JJJJ-MM-TT` |
| 2 | Ende | optionales Datum für Zeitspannen |
| 3 | Ereignis | der Ereignis-Text (Pflichteingabe) |
| 4 | Kategorie | einer der acht Kategorie-Werte |
| 5 | Notizen | mehrzeilig, Zeilenumbruch als `\n` |
| 6 | jährlich | `x` = jährliche Wiederkehr |
| 7 | Kennung | automatisch vergeben, sobald der Eintrag verknüpft wird |
| 8 | Vorgänger | Kennungs-Liste, kommagetrennt |
| 9 | Nachfolger | Kennungs-Liste, kommagetrennt |

Ein `|` im Text wird als `\|` geschrieben, ein Backslash als `\\`. Wert-Probleme einzelner Einträge (fehlender oder ungültiger Zeitpunkt, Ende vor Beginn, unbekannte Kategorie) sind **weiche Hinweise** — der Eintrag bleibt sichtbar. Struktur-Fehler des Blocks (unbekannte Direktive, zu viele Zellen) sperren die Pflege, bis der Quelltext korrigiert ist.

## Feld-Modell: das interne Profil

Die Ereignis-Felder sind als festes, **internes Eigenschafts-Profil** namens `Ereignis` definiert. Es erscheint automatisch in der Profil-Auflösung und in der Profil-Liste der Einstellungen (gekennzeichnet, nicht änderbar) und wirkt auch ohne konfigurierten Profil-Ordner. Details zur Profil-Mechanik auf der Seite [Eigenschafts-Profile](property-profiles.md).

| Feld | Typ |
|---|---|
| `event-date` | Datum |
| `event-end` | Datum |
| `event-text` | Text |
| `event-category` | Auswahl aus den acht Kategorie-Werten |
| `event-notes` | mehrzeiliger Text |
| `event-recurring` | Wahrheitswert |
| `event-predecessors` | Liste |
| `event-successors` | Liste |

Die acht Kategorie-Werte sind `geburtstag`, `todestag`, `jahrestag`, `jubilaeum`, `projekt`, `termin`, `erinnerung` und `sonstiges` — technische Werte im Quelltext, angezeigt werden lokalisierte Namen als farbige Badges. Jede Kategorie hat ihre eigene Farbe, die auch die Zusatz-Ansichten verwenden; ein Eintrag ohne Kategorie trägt die Kennzeichnung „Keine".

## Pflege in der Tabelle

Die Tabelle ist in der geteilten Ansicht, im Live-Modus **und in der Lese-Ansicht** direkt pflegbar (Handbuch-Seiten und Embeds bleiben schreibgeschützt). Jede Übernahme schreibt in den Code-Block zurück, als ein Undo-Schritt.

- **Anlegen**: Formularzeile unter der Tabelle; der Ereignis-Text ist die Pflichteingabe, das 📅-Symbol öffnet einen Kalender-Picker für die Datums-Felder. `Strg+Enter` fügt den Eintrag hinzu, „Zurücksetzen" leert das Formular; nur der Haken „jährlich" behält seinen Stand.
- **Bearbeiten**: Ein Doppelklick auf die Zeile oder ihre Stift-Aktion öffnet die Eingabefelder; `Enter` übernimmt, `Esc` verwirft.
- **Duplizieren**: erzeugt am Ende des Blocks eine Kopie des Eintrags, bewusst ohne Verknüpfungen.
- **Löschen**: nach Bestätigung; Verknüpfungen anderer Einträge auf den gelöschten werden mit bereinigt.

Das Feld für die Notizen ist mehrzeilig, `Enter` beginnt dort eine neue Zeile. Ein Ende vor dem Zeitpunkt wird beim Anlegen und Bearbeiten abgewiesen („Der Endzeitpunkt muss nach dem Zeitpunkt liegen."), derselbe Tag ist erlaubt. Steht ein solches Ende bereits im Quelltext, bleibt es bei einem weichen Hinweis.

Steht ein Ereignis-Block in einem Zitat, in einem Callout (`> [!note]`), in einem Listenpunkt oder in einer Definitionsliste, wird eine Änderung an der Anzeige mit der Meldung „Ereignis-Block im Quelltext nicht eindeutig gefunden, Änderung verworfen" abgewiesen. Geändert wird ein solcher Block im Quelltext. In einem Container-Block (`::: note`, auch als neutrale Box) und im Mehrspalten-Block bleibt er bedienbar.

### Zeitdifferenz und jährliche Wiederkehr

Die Spalte „Differenz zu heute oder zum Ende" richtet sich danach, ob ein Ende gesetzt ist:

- **Mit Ende** zeigt sie die Spanne vom Zeitpunkt bis zum Ende, ohne Angabe einer Richtung.
- **Ohne Ende** zeigt sie den Abstand zum heutigen Tag mit der Richtung „vergangen", „bevorstehend" oder „heute". Das gilt auch, wenn das Ende vor dem Zeitpunkt liegt.

Beides erscheint in vier Staffelungen, nach Jahren, Monaten, Wochen und Tagen, und ist kalender-genau gerechnet. Anteile mit dem Wert null entfallen, gleichlautende Zeilen stehen nur einmal.

Bei jährlicher Wiederkehr nennt die Spalte „Ende" das nächste Vorkommen mit dem dann erreichten Alter, etwa „2027-03-10 (37.)", und darunter den Countdown in Tagen, am Tag selbst „heute!". Liegt ein Jubiläums-Jahr höchstens fünf Jahre nach diesem Vorkommen, steht dort zusätzlich ein Hinweis wie „40. in 3 Jahren". Der 29. Februar fällt in Nicht-Schaltjahren auf den 1. März.

### Meilensteine

Ereignisse melden runde Distanzen als Meilensteine: Tausender-Vielfache in Tagen, Hunderter-Vielfache in Wochen, Hunderter-Vielfache in Monaten, volle Jahre sowie die Jubiläums-Jahre 10, 18, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90 und 100. Bei gesetztem Ende zählt dafür die Spanne bis zum Ende, sonst der Abstand zum heutigen Tag.

## Sortierung und Filter

Ein Klick auf den Spalten-Kopf sortiert nach Zeitpunkt, Ende, Ereignis oder Kategorie (erneuter Klick dreht die Richtung; Standard ist Zeitpunkt absteigend, leere Werte stehen am Ende).

Über der Anzeige steht immer eine Zeile mit zwei Bedienelementen:

- **Suche** („Suchen…"): durchsucht Text, Notizen, Zeitpunkt, Ende sowie Namen und Kennung der Kategorie; Treffer in Text und Notizen sind hervorgehoben.
- „Sortieren nach": die Auswahl „Zeitpunkt", „Endzeitpunkt", „Ereignis" oder „Kategorie" und ein Knopf für die Richtung. Beides ist dieselbe Sortierung wie am Spalten-Kopf und nur in der Tabelle bedienbar.

Der Filter-Knopf am Ende der Ansichts-Leiste öffnet das Panel „Erweiterte Filter". Es kombiniert die Kategorie-Auswahl samt „Ohne", den Zeitraum mit Presets wie „Heute", „Diese Woche" oder „Nächste 30 Tage", die Zusatzfilter „nur mit Notizen", „nur wiederkehrend" und „nur mit Zeitspanne" sowie die gespeicherten Filter; „Alle zurücksetzen" leert alles samt der Suche.

- Der **Zeitraum** erfasst jeden Eintrag, dessen Spanne ihn berührt, beide Grenzen eingeschlossen. Ohne Ende zählt der Zeitpunkt, bei jährlicher Wiederkehr das Ursprungs-Datum.
- Unter der Such-Zeile steht nach „Filter:" **je Filter eine Marke**, deren Kreuz ihn einzeln entfernt: eine je Kategorie, eine für den Zeitraum und eine je Zusatzfilter. Die Suche bekommt keine Marke.
- Das Zuklappen des Panels blendet nur die Bedienelemente aus, die Filter wirken weiter. Der Filter-Knopf bleibt dann hervorgehoben und zeigt die Zahl der Filter, die Suche nicht mitgezählt.
- **Unter der Anzeige** steht in jeder Ansicht die Zahl der Einträge, mit Filter oder Suche in der Form „3 von 12 Einträgen"; das Dashboard nennt immer die Gesamtzahl.

Benannte Filter lassen sich samt dem Suchtext als `filter:`-Direktive im Block speichern und über das Panel wieder anwenden:

````markdown
```perspective-events
filter: Wiederkehrend := recurring=x
filter: Geburtstage := categories=geburtstag; from=2026-01-01
| 1990-03-10 | | Geburtstag Anna | geburtstag | | x | | | |
```
````

Die Direktive trägt `Name := Schlüssel=Wert`-Paare, mit `;` getrennt: `text`, `categories` (kommagetrennt, `none` = ohne Kategorie), `from`, `to` sowie die Flags `notes`, `recurring` und `timespan` (`x` = an). Ein `;` im Wert wird als `\;` geschrieben.

### Tastenkürzel im Block

Drei Tastenkürzel gelten, solange der Fokus im Ereignis-Block liegt, etwa nach einem Klick in den Block:

| Tasten | Wirkung |
|---|---|
| `Strg+F` | setzt den Fokus in die Suche des Blocks |
| `Strg+Umschalt+F` | öffnet das Panel „Erweiterte Filter" mit dem Fokus auf dem Beginn des Zeitraums |
| `Esc` | setzt im Suchfeld oder bei offenem Panel alle Filter samt der Suche zurück und schließt das Panel |

Während eine Zeile bearbeitet wird und in Dialogen gilt `Esc` nur dort. Außerhalb des Blocks öffnet `Strg+F` die Suche der Anwendung, und `Strg+Umschalt+F` schaltet den Fokus-Modus um. Die drei Kürzel des Blocks sind fest und folgen einer Umbelegung in den Einstellungen nicht. In Handbuch-Seiten lässt sich filtern und suchen; benannte Filter lassen sich dort weder speichern noch löschen.

## Ansichten

Der Umschalter über dem Block wechselt zwischen **Tabelle, Dashboard, Monats-Kalender, Wochen-Kalender, Timeline und Gantt**; die Wahl wird als `view:`-Direktive in den Block geschrieben (`table`, `dashboard`, `month`, `week`, `timeline`, `gantt`). Such- und Filter-Einstellungen wirken in allen Ansichten außer dem Dashboard.

Jährlich wiederkehrende Einträge ohne Ende erscheinen in den beiden Kalendern und in der Timeline an jedem Vorkommen des gezeigten Zeitraums, nie vor ihrem Ursprungsjahr. Beim Wechsel der Ansicht behalten diese drei Ansichten ihre Position.

### Dashboard

```perspective-events
view: dashboard
| 1990-03-10 | | Geburtstag Anna | geburtstag | | x | | | |
| 2026-07-20 | | Workshop | termin | | | | | |
| 2026-08-30 | | Sommerfest | jahrestag | | x | | | |
```

Das Dashboard fasst alle Einträge des Blocks in vier Kacheln zusammen; Suche und Filter wirken hier nicht:

- „Anstehend": die Ereignisse von heute bis in 30 Tagen, gruppiert nach „Heute", „Diese Woche", „Dieser Monat" und „Später".
- „Kürzlich vergangen": die Ereignisse der letzten sieben Tage, das jüngste zuerst.
- „Meilensteine": höchstens zehn runde Werte der nächsten zehn Jahre, und zwar runde Jahrestage bei jährlicher Wiederkehr und runde Tages-Zahlen bei allen Einträgen.
- „Statistiken": Gesamtzahl, Anzahl je Kategorie sowie das älteste und das nächste Ereignis.

Ein Klick auf eine Zeile wechselt zur Tabelle und öffnet dort die Bearbeitung des Eintrags. Ist der Block schreibgeschützt oder wird gerade eine andere Zeile bearbeitet, springt der Klick nur zur Tabellen-Zeile.

### Monats- und Wochen-Kalender

Im **Monat** steht für jeden Eintrag ein Punkt in der Farbe seiner Kategorie, der Text erscheint als Hinweis am Punkt. Je Tag sind es höchstens drei Punkte, weitere zählt „+n". Eine Zeitspanne trägt an jedem ihrer Tage einen Punkt. An den Tagen des angezeigten Monats sind das Wochenende und der heutige Tag hervorgehoben.

Ein Klick auf einen Tag öffnet das **Tagesfenster** mit allen Einträgen dieses Tages: Kategorie, Text, Notizen, Zeitspanne und bei jährlicher Wiederkehr das Ursprungs-Datum. „Bearbeiten" springt zur Zeile in der Tabelle. Das Fenster schließt über das Kreuz, die Schaltfläche, einen Klick daneben oder `Esc`. Es zeigt nur Einträge, die zu den gesetzten Filtern passen.

Die **Woche** nennt im Titel die Kalenderwoche mit ihrem Zeitraum und zeigt alle Einträge jedes Tages mit Text; jährlich wiederkehrende tragen das Alter, etwa „(37.)". Ein Klick auf einen Eintrag springt zur Tabellen-Zeile, ein Klick auf die Tagesbeschriftung öffnet das Tagesfenster.

### Timeline

Die Timeline legt die Einträge auf eine Zeitachse mit Monatsspalten, der laufende Monat ist hervorgehoben. Einzelne Termine und jährlich wiederkehrende Vorkommen stehen als **Punkte**, Zeitspannen als **Balken**, eine Linie markiert den heutigen Tag. Der gezeigte Zeitraum umfasst 3, 6 oder 12 Monate; die Pfeile „Früher" und „Später" blättern um diese Dauer, „Heute" führt zum heutigen Tag zurück. Ein Klick auf einen Punkt öffnet das Tagesfenster, ein Klick auf einen Balken springt zur Tabellen-Zeile.

### Gantt

Die Gantt-Ansicht legt die Ereignisse als Balken auf eine gemeinsame Zeitachse, eine Zeile je Eintrag, sortiert nach Zeitpunkt; die Farbe kommt aus der Kategorie. Ein Eintrag mit Ende wird zum Balken über seine Dauer. Ein vergangener Eintrag ohne Ende ist ein **offener Balken** bis zur Heute-Linie: Er läuft dort ohne Abrundung aus und nennt im Hinweistext „seit JJJJ-MM-TT". Ein Eintrag ohne Ende ab dem heutigen Tag steht als Raute an seinem Zeitpunkt. Gestrichelte Linien verbinden Vorgänger und Nachfolger, eine senkrechte Linie markiert den heutigen Tag.

```perspective-events
view: gantt
| 2026-07-06 | 2026-07-31 | Konzeptphase | projekt | | | e1 | | e2 |
| 2026-08-03 | 2026-09-11 | Umsetzung | projekt | | | e2 | e1 | |
| 2026-08-01 | | Freigabe | termin | | | | | |
```

Die Gliederung der Achse ergibt sich aus der Spanne: kurze Spannen zeigen Tage, mittlere Wochen, lange Monate. Die Achse reicht mindestens bis zum heutigen Tag. Wer eine feinere Auflösung braucht, engt den Zeitraum über den Filter ein. Jährlich wiederkehrende Ereignisse stehen an ihrem **Ursprungs-Datum** und tragen das Zeichen ↻. Neben dem Namen zeigt ★ einen erreichten Meilenstein; ein Pfeil nach links nennt die Zahl der Vorgänger, ein Pfeil nach rechts die Zahl der Nachfolger. Ein Klick auf einen Balken oder eine Raute springt zur Tabellen-Zeile. Einträge ohne gültigen Zeitpunkt erscheinen nur in der Tabelle. Balken lassen sich nicht ziehen; Zeitpunkte ändert die Tabellen-Ansicht.

## Aggregation über Frontmatter

Statt eigener Datenzeilen kann der Block die Ereignisse **aus den Dateien des Bereichs** einsammeln: eine `query:`-Direktive kennzeichnet die Aggregation, Datenzeilen sind dann nicht erlaubt. Grundmenge sind alle Bereichs-Dateien, deren Zuordnungs-Feld das Profil `Ereignis` nennt; die Ereignis-Daten stammen aus deren Frontmatter-Feldern (`event-date`, `event-text`, …).

````markdown
```perspective-events
query: WHERE event-category = 'geburtstag'
```
````

Der Abfrage-Text nutzt die Klausel-Sprache der [Perspective-Abfrage](frontmatter-query.md) (`FROM`, `WHERE`, Vergleiche, Funktionen); eine leere Abfrage sammelt alle Dateien mit Ereignis-Profil. Ausgenommen sind Dateien im [Vorlagen-Ordner](templates.md); sie sammelt die Aggregation nur ein, wenn `FROM` den Ordner ausdrücklich nennt, etwa `FROM "Vorlagen"`. Text-Werte stehen in Quotes (`'geburtstag'`) — ein nacktes Wort wäre eine Feld-Referenz.

- **Zeilen-Klick** öffnet die Quell-Datei; die Herkunft jedes Eintrags bleibt sichtbar.
- **Pflege schreibt zurück**: Bearbeitungen in der aggregierten Tabelle landen im Frontmatter der Quell-Datei, auch wenn sie nicht geöffnet ist. Ist die Quell-Datei mit ungespeicherten Änderungen geöffnet, verweist ein Hinweis dorthin; wurde sie zwischenzeitlich auf der Platte geändert, wird nichts geschrieben (Konflikt-Hinweis). Ändert ein anderer Weg die Datei genau während des Schreibens, liest die Anwendung sie neu und versucht es still erneut, höchstens dreimal, bevor derselbe Hinweis erscheint.
- **Grenzen**: Anlegen und Löschen gibt es in der Aggregation nicht — neue Ereignis-Dateien entstehen als reguläre Dokumente mit Ereignis-Profil. Die Aggregation braucht einen geöffneten Bereich mit Index.

## Verknüpfungen

Ereignisse lassen sich als **Vorgänger und Nachfolger** verketten — im Block über automatisch vergebene Kennungen (Zelle 7 bis 9), in der Aggregation über die Listen-Felder `event-predecessors`/`event-successors` mit Datei-Verweisen. Beide Seiten werden immer gemeinsam gepflegt.

- **Anzeige**: Unter dem Zeitpunkt steht ein Pfeil nach links mit der Zahl der Vorgänger und ein Pfeil nach rechts mit der Zahl der Nachfolger, jeweils nur, wenn es welche gibt. Der Hinweistext zählt die verknüpften Einträge mit Datum und Text auf.
- **Sprung**: Ein Klick auf eine Zahl öffnet eine kleine Liste der verknüpften Einträge, ein Klick darin springt zum Eintrag.
- **Pflege**: Beim Bearbeiten einer Zeile stehen unter dem Zeitpunkt vier Knöpfe: „← +" für „Vorgänger festlegen", „← n" für „Vorgänger pflegen (n)", „→ +" für „Nachfolger festlegen" und „→ n" für „Nachfolger pflegen (n)"; n ist die aktuelle Anzahl, der Hinweistext nennt die Funktion. Beim Festlegen wählt ein Dialog mit Filterfeld genau einen Eintrag, „Hinzufügen" übernimmt ihn. Beim Pflegen löst „Entfernen" eine Verknüpfung ohne Rückfrage. `Esc`, das Kreuz und „Abbrechen" bzw. „Schließen" schließen den Dialog; ein Klick neben den Dialog schließt ihn nicht.
- Ein Eintrag lässt sich nicht mit sich selbst und in derselben Richtung nicht doppelt verknüpfen. Ungespeicherte Änderungen der bearbeiteten Zeile bleiben beim Verknüpfen erhalten. In der Aggregation gelten dieselbe Anzeige und dieselben Dialoge.
- Kennungen entstehen erst mit der ersten Verknüpfung; Duplizieren übernimmt keine Verknüpfungen, Löschen bereinigt beide Seiten.
- Verknüpfungen verbinden nur Einträge derselben Welt — Block-Einträge untereinander oder Dateien untereinander, nicht über die Grenze hinweg.
- Verwaiste Verweise (Ziel gelöscht oder umbenannt) erscheinen in der Liste der verknüpften Einträge mit einem weichen Hinweis.

## Bisheriges Verhalten

Die Einstellungs-Seite „Ereignisse" (Datei → Einstellungen… → Ereignisse, in der Gruppe „Erweiterungen (intern)") enthält den Abschnitt „Bisheriges Verhalten" mit zehn Schaltern. In der Vorgabe sind alle aus, dann gilt die Beschreibung auf dieser Seite. Ein eingeschalteter Schalter ändert genau eine Stelle, sofort und in allen Fenstern und Dokumenten; die Dokumente selbst bleiben unverändert. Die Einstellungs-Seite erscheint nur, solange die Erweiterung „Ereignisse" eingeschaltet ist.

| Nr. | Schalter | Wirkung, wenn eingeschaltet |
|---|---|---|
| 1 | Bisherige Zeitdifferenz: bei gesetztem Ende bis heute rechnen | Die Spalte heißt „Zeitdifferenz" und rechnet auch bei gesetztem Ende bis zum heutigen Tag, ebenso die Meilensteine; die Dauer steht zusätzlich in der Spalte „Ende". |
| 2 | Bisherige Schreibweise der Zeitdifferenz: auch Anteile mit dem Wert null anzeigen | Die Staffelungen nennen auch Anteile mit dem Wert null. |
| 3 | Bisheriger Jahrestag eines 29. Februar: in Nicht-Schaltjahren am 28. Februar | Das Vorkommen eines 29. Februar fällt in Nicht-Schaltjahren auf den 28. Februar. |
| 4 | Bisherige Timeline: Ereignisse als Liste nach Jahr und Monat zeigen | Die Timeline zeigt statt der Zeitachse eine Liste, gegliedert nach Jahr und Monat; ein jährlich wiederkehrender Eintrag steht dort einmal, an seinem nächsten Vorkommen. |
| 5 | Bisheriges Dashboard: die nächsten zehn Ereignisse zeigen, Filter anwenden und mit einem Klick zur Zeile springen | Das Dashboard zeigt die nächsten zehn Ereignisse, Meilensteine und die Kategorie-Verteilung; Suche und Filter wirken, ein Klick springt zur Tabellen-Zeile. |
| 6 | Bisheriger Kalender: im Monat Einträge mit Text zeigen und in der Woche die Zahl der Einträge begrenzen | Der Monat zeigt je Tag bis zu drei Einträge mit Text, die Woche bis zu acht; ein Klick auf einen Eintrag springt zur Tabellen-Zeile, das Tagesfenster entfällt in den Kalendern. |
| 7 | Bisherige Prüfung bei Ende vor Beginn: nur hinweisen, Speichern bleibt möglich | Ein Ende vor dem Zeitpunkt lässt sich speichern und trägt einen weichen Hinweis. |
| 8 | Bisherige Kategorie-Farben: die Farben von EM4me verwenden | Badges und Ansichten verwenden die Farben von EM4me; die Kennzeichnung „Keine" entfällt. |
| 9 | Bisherige Verknüpfungen: eine Gesamtzahl mit Auswahlfenster zeigen | Statt der getrennten Zahlen steht ein Ketten-Zeichen mit der Gesamtzahl; ein Klick darauf öffnet ein Auswahlfenster mit Suche und Umschaltern für Vorgänger und Nachfolger. |
| 10 | Bisherige Gantt-Ansicht: Ereignisse ohne Ende als Raute und wiederkehrende am nächsten Vorkommen zeigen | Jeder Eintrag ohne Ende ist eine Raute, jährlich wiederkehrende stehen am nächsten Vorkommen, und die Achse endet mit dem letzten Eintrag. |

## Export

Der Portable-Export wandelt eingebettete Ereignis-Blöcke in statische Tabellen mit fertigen Texten in der Export-Sprache (die Spalte „Differenz zu heute oder zum Ende" rechnet ohne Ende zum Export-Zeitpunkt); Aggregations-Blöcke bleiben als Code-Block erhalten, weil ihr Inhalt vom Bereich abhängt.
