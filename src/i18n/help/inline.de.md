# Inline-Konstrukte

Auszeichnungen innerhalb einer Zeile, über fett/kursiv hinaus. Syntax jeweils als Code-Block, darunter das Ergebnis.

## Highlight

```markdown
Das ==Wichtige== hervorheben; \== bleibt Klartext.
```

Das ==Wichtige== hervorheben; \== bleibt Klartext.

## Tief- und Hochstellen

Tiefstellen mit `~…~`, Hochstellen mit `^^…^^` (Doppel-Caret, weil das einzelne `^` durch Fußnoten und Block-Anker belegt ist).

```markdown
H~2~O und x^^2^^
```

H~2~O und x^^2^^

## Unterstreichen

```markdown
++unterstrichener Text++
```

++unterstrichener Text++

## Spoiler

Verdeckter Text, Aufdecken per Maus-Hover oder Tastatur-Fokus. In Pipe-Tabellen-Zellen die Pipes als `\|` escapen, sonst zerschneidet die Zellen-Trennung den Spoiler.

```markdown
Die Lösung: ||42||
```

Die Lösung: ||42||

## Critic Markup

Änderungs-Auszeichnung mit fünf Formen: Einfügung, Löschung, Ersetzung, Markierung, Kommentar. Im Editor setzt der Befehl «Anmerkung (Critic Markup)» im Kontextmenü unter «Format» die Auswahl in die Kommentar-Form `{>>…<<}`; er steht nur bei eingeschalteter Erweiterung «Critic Markup» zur Verfügung.

```markdown
{++eingefügt++} {--gelöscht--} {~~alt~>neu~~} {==markiert==} {>>Kommentar<<}
```

{++eingefügt++} {--gelöscht--} {~~alt~>neu~~} {==markiert==} {>>Kommentar<<}

## Kommentare

Text zwischen `%%`-Markern ist ein privater Kommentar: Er bleibt im Quelltext erhalten, erscheint aber in keiner gerenderten Ansicht und keinem Export. Kommentare funktionieren innerhalb einer Zeile und über mehrere Zeilen; ein öffnendes `%%` ohne Schließung wirkt bis zum Dokument-Ende. In Code-Blöcken, ob zwischen Zeilen aus mindestens drei Backticks oder Tilden oder um vier Leerzeichen eingerückt, und in Code im Fließtext bleibt `%%` gewöhnlicher Text; `\%%` ergibt ein wörtliches `%%` im Fließtext (jeder Marker wird einzeln escaped). In einer Perspective Datatable wirkt ein Kommentar innerhalb einer Zelle und endet spätestens an ihrer Grenze; eine Zahl mit Kommentar bleibt eine Zahl, und Filter und Sortierung arbeiten mit dem sichtbaren Text. Steht ein Kommentar dort außerhalb einer Zelle, etwa in einer eigenen Zeile im Block oder am Ende der Zeile `columns:`, wird die Tabelle normal angezeigt, lässt sich aber nur im Quelltext bearbeiten; ein Klick in eine Zelle nennt den Grund in der Statusbar ([Perspective Datatable](datatable.md), Abschnitt «Bearbeiten im Grid»). Auf den Karten der Canvas-Ansicht bleibt ein Kommentar ebenso verborgen. Auch die Ansichten neben dem Dokument zeigen ihn nicht: das Inhaltsverzeichnis samt Gliederungs-Nummern, die Outgoing-Links, die Mindmap-Ansicht, die Spalten-Titel einer Kanban-Tafel und der Fußnoten-Hinweis im Live-Modus. Eine Überschrift in einem Kommentar erscheint im Inhaltsverzeichnis nicht und zählt bei der Nummerierung nicht mit. Ein `%%` ohne Schließung im Titel einer Kanban-Spalte verbirgt nur den Rest dieser Titel-Zeile; die folgenden Spalten und Karten bleiben sichtbar. Auch in Blöcken mit eigener Schreibweise, etwa Perspective Table, Abfrage-Block, Diagramm-Block, Dashboard-Block oder Mermaid-Diagramm, bleibt ein Kommentar privat; er endet dort spätestens am Ende des Blocks, in einer Tabellen-Zelle am Ende der Zelle. Im Mermaid-Diagramm bleiben die Steuer-Anweisung `%%{…}%%` und Zeilen, die mit `%%` beginnen und keinen weiteren `%%` tragen, als Kommentare von Mermaid selbst stehen; einen privaten Kommentar dort deshalb nicht am Zeilenanfang beginnen. Ausgenommen ist der `workflow`-Block: Dort bleibt ein `%%`-Kommentar in Ansicht und Export sichtbar, weil «Starten» den Block so ausführt, wie er in der Datei steht, und die Ansicht genau das zeigen soll. Ebenso ausgenommen ist das Frontmatter am Datei-Anfang: Dort ist `%%` kein Marker, sondern gewöhnlicher Text eines Werts; er bleibt in der Frontmatter-Zeile und in der Properties-Sidebar sichtbar, und die «Suche im Bereich» findet ihn. Das gilt auch für die Felder einer Karteikarte der [Datenbank](database.md), denn sie stehen im Frontmatter. Private Notizen gehören deshalb in den Text unter dem Frontmatter. Auch Suche und Auswertungen übergehen einen Kommentar, die «Suche im Bereich» eingeschlossen; «Ersetzen im Bereich» ändert nur den Text, den die Suche gezeigt hat, und ein Kommentar im Treffer bleibt stehen: Schlagworte, Verweise, Überschriften und Aufgaben darin zählen nicht, eine Erinnerung darin meldet sich nicht, und Task-Abfragen, Backlinks und Benachrichtigungen zeigen seinen Text nicht. Alles in diesem Abschnitt gilt in jedem Arbeitsmodus, auch bei ausgeschalteter Erweiterung «Kommentare»: Ein Kommentar bleibt dann ebenso verborgen und zählt nicht mit. Die Erweiterung schaltet nur die Bedien-Hilfen im Editor, also die dezente Einfärbung der Kommentar-Bereiche (Quelltext- und Live-Ansicht) und den Hinweis des Linters auf einen unpaarigen Marker. Der sichtbare Critic-Markup-Kommentar `{>>…<<}` aus dem Abschnitt darüber ist davon unabhängig: Er dient der Abstimmung und wird gerendert, der `%%`-Kommentar bleibt privat.

Im Editor setzt der Befehl «Kommentar» im Kontextmenü unter «Format» die Auswahl in ein Marker-Paar, in jedem Arbeitsmodus; ein erneuter Aufruf löst den Kommentar wieder auf, ebenso «Formatierung entfernen», wenn genau dieser Kommentar oder sein ganzer Inhalt ausgewählt ist. In Code, im Frontmatter und an einer Stelle, die schon in einem Kommentar liegt, fügt der Befehl nichts ein.

```markdown
Sichtbarer Text %%privater Kommentar%% und weiter im Satz.

%%
Mehrzeiliger Kommentar: alles bis zum
schließenden Marker bleibt privat.
%%
```

Diese Zeile demonstriert das Verhalten live, zwischen „hier" und „weiter" steht ein Kommentar: hier %%für Leser unsichtbar%% weiter.

## Bracketed Spans und Heading-Attribute

Inline-Spans mit Attributen: `[Text]{.klasse #id}`; erlaubt sind nur `id` und `class`. Überschriften erhalten mit `{#meine-id}` eine eigene Anker-ID, die gegen den automatischen Anker gewinnt (nützlich für stabile Links bei wechselnden Titeln, siehe [Vernetzung](linking.md)).

```markdown
Ein [markierter Abschnitt]{#span-demo} im Fließtext.

### Überschrift mit fester ID {#feste-id}
```

Ein [markierter Abschnitt]{#span-demo} im Fließtext.

### Überschrift mit fester ID {#feste-id}

## Abkürzungen

Definitionszeile `*[Kürzel]: Langtext`; jedes Vorkommen des Kürzels erhält eine gepunktete Unterstreichung mit dem Langtext als Tooltip (Maus über das Kürzel halten).

```markdown
*[HTML]: Hyper Text Markup Language

Die App erzeugt beim Rendern HTML.
```

*[HTML]: Hyper Text Markup Language

Die App erzeugt beim Rendern HTML.

## Inline-Berechnungen

Rechenausdrücke zwischen `{=` und `=}` an beliebiger Stelle im Fließtext: Die gerenderte Ansicht, der Live-Modus und die Exporte zeigen das **Ergebnis**, der Quelltext behält den Ausdruck; der Roh-Ausdruck erscheint als Tooltip (Maus über das Ergebnis halten). Im Live-Modus zeigt die Cursor-Zeile den Roh-Ausdruck zum Bearbeiten, ein Klick auf das Ergebnis setzt den Cursor hinein. Gerechnet wird mit der Ausdrucks-Sprache der [Perspective-Abfrage](frontmatter-query.md): Zahlen, Klammern, Zeichenketten, Datums- und Dauer-Werte sowie der Funktions-Katalog. Feld-Zugriffe (z.B. `file.name`) stehen in Inline-Berechnungen nicht zur Verfügung.

```markdown
Summe {= 2+3*4 =}, Datum {= date(2026-01-01) + dur(30d) =}, Text {= upper('abc') =}
```

Summe {= 2+3*4 =}, Datum {= date(2026-01-01) + dur(30d) =}, Text {= upper('abc') =}

Regeln und Besonderheiten:

- **Operatoren**: `+`, `-`, `*`, `/` mit Punkt-vor-Strich und Klammern; Vergleiche `=`, `!=`, `<`, `<=`, `>`, `>=` sowie `AND`, `OR`, `NOT` ergeben `true`/`false`. Zwischen Zahlen braucht das Minus ein Leerzeichen (`4 - 1`, nicht `4-1` — Letzteres liest die Ausdrucks-Sprache als Feldnamen).
- **Datum und Dauer**: `date(...)` und `dur(...)` wie in der Abfrage-Sprache; Datum ± Dauer ergibt ein Datum, Datum − Datum eine Dauer.
- **Funktionen**: der Funktions-Katalog der Abfrage-Sprache (`number`, `string`, `lower`, `upper`, `length`, `startswith`, `endswith`, `contains`, `icontains`, `default`, `choice`, `dateformat`, `days`, `numberformat`, `currencyformat`, `sum`, `min`, `max`, `average`, `count`, `bold`) samt den mathematischen Grundfunktionen `exp`, `ln`, `log10`, `pow`, `sqrt`, `round`, `abs`, `floor`, `ceil` und `mod` und den Konstanten `pi()`, `e()`, `phi()` und `sqrt2()`, die in jedem Arbeitsmodus rechnen, etwa {= round(pi() * 2, 2) =}. `bold` zeigt hier den Wert ohne Hervorhebung. Funktionen, die einen Datei-Bezug brauchen, wie `infolder`, wirken hier nicht: Es gibt kein Dokument, auf das sie sich beziehen könnten. Die Formeln der [Formel-Bibliothek](formula-library.md), etwa `humidity.dewpoint(20, 50)`, rechnen hier ebenso, solange die Erweiterung «Formel-Bibliothek» eingeschaltet ist.
- **Fehler**: Ein nicht auswertbarer Ausdruck zeigt ein dezentes ⚠︎ mit dem Fehlerhinweis im Tooltip; der Quelltext bleibt unverändert. Bei einer Formel der Formel-Bibliothek nennt der Tooltip die Meldung der Formel, etwa den Gültigkeitsbereich einer Angabe, und bei ausgeschalteter Erweiterung «Formel-Bibliothek ausgeschaltet».
- **Escape**: `\{=` ergibt ein wörtliches `{=` im Fließtext.

```markdown
Vergleich {= 10/4 >= 2 =}, Bedingung {= choice(1 = 2, 'ja', 'nein') =}, Fehler {= 2+ =}
```

Vergleich {= 10/4 >= 2 =}, Bedingung {= choice(1 = 2, 'ja', 'nein') =}, Fehler {= 2+ =}
