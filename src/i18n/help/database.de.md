# Datenbank

Eine Markdown-Datei kann erklären, dass sie eine **Datenbank-Tabelle** ist, und benennen, welche Felder diese Tabelle hat. Die Definition steht im Frontmatter derselben Datei, die auch die Datensätze trägt; damit ist die Tabelle in einer Datei vollständig und übersteht jede Datei-Operation, auch das Umbenennen und Verschieben außerhalb der Anwendung.

Abgrenzung: Die [Perspective Datatable](datatable.md) ist eine typisierte Tabelle **innerhalb eines Dokuments** für kleine, rechenbare Bestände, die Datenbank-Tabelle dagegen eine benannte Tabelle **mit eigener Datei**, auf deren Datensätze aus anderen Dateien verwiesen wird.

Das Definitions-Format ist dasselbe wie bei den [Eigenschafts-Profilen](property-profiles.md): dieselben Angaben je Feld, dieselbe weiche Linie bei Fehlern. Eine Tabellen-Definition ist trotzdem **kein** Eigenschafts-Profil, und eine Tabellen-Datei erscheint nicht in der Profil-Liste der Einstellungen.

## Die Tabellen-Datei

Der Behälter `db-table` im Frontmatter weist die Datei als Tabelle aus und trägt unter `fields` je einen Eintrag pro Spalte:

```yaml
---
db-table:
  fields:
    - name: titel
      type: string
      label: Titel
      required: true
      options:
        maxLength: 120
    - name: seiten
      type: number
      options:
        decimals: 0
    - name: status
      type: string
      values: [verfügbar, ausgeliehen, vermisst]
      default: verfügbar
    - name: autor
      type: record
      options:
        table: Autoren
  key: titel
  display: titel
  lastId: 42
---
```

Schon die **Anwesenheit** des Schlüssels macht die Datei zur Tabelle, unabhängig davon, ob sein Inhalt brauchbar ist. Eine Tabelle mit einem Tippfehler in der Definition verschwindet also nicht still aus der Datenbank, sondern bleibt eine Tabelle, die einen Fehler meldet.

## Angaben je Spalte

| Angabe | Bedeutung |
| --- | --- |
| `name` | **Pflicht.** Der technische Name der Spalte. Er bleibt sprachneutral, weil er in Verweisen und in der Reihenfolge der Datensätze steht |
| `type` | einer der acht Spalten-Typen unten; ohne Angabe gilt `string` |
| `label` | die Beschriftung für die Anzeige, als Text oder als Zuordnung von Sprache zu Text |
| `required` | `true`, wenn die Spalte einen Wert verlangt |
| `values` | fester Wertebereich als Liste |
| `default` | Vorgabe-Wert der Spalte |
| `options` | typ-eigene Angaben, siehe unten |

Der Name ist die **einzige Pflichtangabe**; jede andere Angabe ist einzeln weglassbar.

## Spalten-Typen

| Typ | Bedeutung |
| --- | --- |
| `string` | Text, der Vorgabe-Typ |
| `multiline` | mehrzeiliger Text |
| `number` | Zahl |
| `boolean` | Wahr/Falsch |
| `date` | Datum |
| `time` | Uhrzeit |
| `link` | Verweis auf eine **Datei** |
| `record` | Verweis auf einen **Datensatz** einer anderen Tabelle |

Der Datensatz-Verweis ist der Typ, über den zwei Tabellen in Beziehung treten: Ein `link` zeigt auf eine Datei, ein Datensatz ist aber keine Datei, sondern eine Zeile in einer Tabelle.

**Ein Zwischenstand gilt für beide Verweis-Typen.** Die Anzeige zeigt den Wert einer Spalte vom Typ `link` oder `record` als Text und löst den Verweis nicht auf; er ist dort also nicht anklickbar. Die Auflösung kommt mit einem späteren Ausbau. Unberührt davon ist der Verweis auf einen einzelnen Datensatz, der im Fließtext geschrieben wird und weiter unten einen eigenen Abschnitt hat.

**Drei Dinge sind in einer Tabellen-Spalte ausgeschlossen**, und die Meldung nennt jeweils den Grund statt nur der Tatsache:

- **berechnete Felder** (`formula`, `lookup`) — eine Tabelle trägt keine berechneten Spalten; gerechnet wird in Abfragen über die Daten.
- **strukturierte Werte** (`object`, `objectlist`) — was ein Objekt in einer Zelle ausdrückt, drückt sonst eine abhängige Tabelle über eine Beziehung aus.
- **mehrwertige Spalten** (`multistring` als Typ, `multiple: true` an einem anderen Typ) — eine Mehrfach-Spalte ist eine Beziehung, die sich als Spalte tarnt.

Als Angaben eines **Dokument-Feldes** bleiben alle drei unverändert zulässig; ausgeschlossen sind sie allein in einer Tabellen-Spalte.

## Typ-eigene Angaben

Das Unterobjekt `options` trägt die Angaben, die nur für einen bestimmten Typ gelten. Es sind dieselben wie bei den [Eigenschafts-Profilen](property-profiles.md), erweitert um eine Angabe, die es nur an einer Spalte gibt:

| Typ | Angabe | Bedeutung |
| --- | --- | --- |
| `string` | `maxLength` | Höchstlänge in Zeichen. Ein längerer Wert wird gemeldet und **nicht gekürzt** |
| `number` | `decimals` | erwartete Nachkommastellen, null bis zehn. Ein Wert mit mehr Stellen wird gemeldet und **nicht gerundet** |
| `record` | `table` | Name der Tabelle, auf die der Datensatz-Verweis zeigt |

Höchstlänge und Nachkommastellen stehen im geteilten Angaben-Vorrat und gelten deshalb genauso für gewöhnliche Dokument-Eigenschaften. Beide sind ein **Hinweis am Feld** und ändern den gespeicherten Wert nie.

## Beziehungen zwischen Tabellen

Eine Spalte vom Typ `record` ist eine **Verweis-Spalte**. Ihre Angabe `table` nennt die Ziel-Tabelle mit dem Namen ihrer Datei ohne Endung, ohne Rücksicht auf Groß- und Kleinschreibung, und jede Zelle der Spalte zeigt auf einen Datensatz dieser Tabelle:

```yaml
- name: autor
  type: record
  options:
    table: Autoren
```

In der Zelle darf zweierlei stehen:

- die **Kennung** des Ziels, auch in der Kurzform: `r-00007` und `r-7` zeigen auf denselben Datensatz;
- der **Wert des fachlichen Schlüssels** des Ziels, wenn dieser aus einem einzigen Feld besteht, etwa `Umberto Eco`. Verglichen wird Zeichen für Zeichen, wie beim Schlüssel selbst.

Ein Text in der Form einer Kennung wird immer als Kennung gelesen. Die Schreibweise `[[Autoren#^r-00007]]` des Verweises im Fließtext gehört nicht in die Zelle; dort gilt sie als gewöhnlicher Schlüssel-Wert. Eine leere Zelle ist kein Verweis und wird nicht geprüft; ob sie gefüllt sein muss, sagt `required`.

**Beim Speichern durch die Anwendung wird jeder Verweis geprüft und als Kennung geschrieben.** Die Ziel-Tabelle muss es im Bereich geben, und der Zell-Inhalt muss genau einen Datensatz treffen, der nach der Änderung besteht; ein in derselben Änderung angelegter zählt mit, ein in ihr gelöschter nicht. Trifft er keinen oder mehrere, wird die Änderung abgewiesen. Über den Schlüssel-Wert lässt sich nur auflösen, wenn die Ziel-Tabelle einen einteiligen fachlichen Schlüssel hat; bei einem mehrteiligen ist die Kennung der einzige Weg. Was aufgelöst ist, schreibt die Anwendung als aufgefüllte Kennung in die Zelle, gleich ob dort der Schlüssel-Wert oder die Kurzform stand; ändert sich später der Schlüssel-Wert des Ziels, bleibt der Verweis gültig. Ein Datensatz darf auch auf sich selbst verweisen.

**Ein Datensatz, auf den noch verwiesen wird, lässt sich nicht löschen.** Das gilt für jede Verweis-Spalte des Bereichs, die auf seine Tabelle zeigt, auch für eine in derselben Tabelle, und für Verweise über die Kennung ebenso wie über den Wert eines einteiligen Schlüssels. Die Meldung nennt die verweisende Tabelle, ihre Verweis-Spalten, die Zahl der verweisenden Datensätze und den ersten von ihnen. Die Anwendung löscht nichts mit und leert keinen Verweis. Wer einen Kopf mit seinen Positionen löschen will, löscht beide in **einer** Änderung; ebenso zählt ein Verweis nicht mehr, den dieselbe Änderung auf ein anderes Ziel oder auf leer setzt. Ein Verweis im Fließtext, etwa `[[Autoren#^r-00007]]`, schützt dagegen nicht: Er darf brechen wie ein Verweis auf eine gelöschte Datei.

Beide Prüfungen brauchen die Übersicht über die Tabellen des Bereichs. Sind die Tabellen noch nicht vollständig eingelesen, weist die Anwendung eine Änderung ab, die einen Verweis setzt oder einen Datensatz löscht, und bittet in der Meldung, es gleich noch einmal zu versuchen.

Ausgewertet werden Beziehungen mit einer Datensatz-Abfrage: Ein Pfad wie `autor.name` liest das Feld des verwiesenen Datensatzes, eine Bedingung auf dem Verweis-Feld findet die Gegenrichtung, und `ancestors(…)` und `descendants(…)` folgen Verweisen über beliebig viele Stufen. Wie viele Datensätze auf einen Datensatz zeigen, zählt eine gruppierte Abfrage wie `TABLE RECORDS count() FROM "Ausleihen" GROUP BY buch`. Die Seite [Perspective-Abfrage](frontmatter-query.md) beschreibt beides in den Abschnitten «Datensatz-Ebene» und «Gruppierung und Aggregation».

## Beschriftung in mehreren Sprachen

Die Beschriftung steht am Schlüssel `label`, entweder als einfacher Text oder als Zuordnung von Sprache zu Text:

```yaml
- name: titel
  label:
    de: Titel
    en: Title
    fr: Titre
```

Der Feld-**Name** bleibt davon unberührt: Wäre er übersetzbar, fiele eine weitergegebene Datenbank beim ersten Sprachwechsel auseinander. Ist eine Zuordnung in sich defekt, entfällt die ganze Beschriftung und die Anzeige fällt auf den technischen Namen zurück, statt einige Sprachen zu zeigen und andere still verschwinden zu lassen.

## Datensatz-Kennung, fachlicher Schlüssel und Anzeige-Form

Jeder Datensatz trägt eine **interne Kennung** der Form `r-00042`: das Kennzeichen `r-` für Record und eine Nummer mit mindestens fünf Stellen. Die Breite ist eine Mindest-Breite und keine Grenze; nach `r-99999` folgt `r-100000`. Gelesen werden beide Schreibweisen, `r-42` und `r-00042` bezeichnen denselben Datensatz.

Ein Verweis auf einen Datensatz nennt die Tabelle und die Kennung, geschrieben wie ein Block-Anker: `[[Personen#^r-00042]]`. Was ein solcher Verweis bewirkt und wann er gilt, steht weiter unten im Abschnitt zur Auffindbarkeit.

Drei Angaben der Definition gehören dazu:

| Angabe | Bedeutung |
| --- | --- |
| `lastId` | Hochwasserstand: die höchste je vergebene Nummer der Tabelle. Die nächste Kennung liegt über ihm und über der höchsten Kennung im Bestand, damit die Nummer eines gelöschten Datensatzes kein zweites Mal vergeben wird und auch ohne oder mit zu niedrigem Hochwasserstand keine Kennung doppelt |
| `key` | der fachliche Schlüssel: ein Feld-Name oder eine Liste von Feld-Namen. Optional, weil eine Bewegungs- oder Messwert-Tabelle keinen sinnvollen menschenlesbaren Schlüssel hat |
| `display` | das Feld, mit dem ein Datensatz bezeichnet wird. Ohne Angabe gilt ein einteiliger fachlicher Schlüssel, ohne beides die interne Kennung |

Nennt der fachliche Schlüssel ein Feld, das die Definition nicht kennt, entfällt der **ganze** Schlüssel: Ein halber Schlüssel wäre eine falsche Eindeutigkeits-Zusage.

**Beim Speichern durch die Anwendung bleibt der fachliche Schlüssel eindeutig.** Die Anwendung prüft ihn gegen alle Datensätze der Tabelle, auch die in ihren Folge-Dateien, und weist eine Änderung ab, nach der zwei Datensätze denselben Schlüssel trügen; geschrieben wird dann nichts. Die Meldung unterscheidet drei Lagen:

- Derselbe Schlüssel steht **zweimal in derselben Änderung**.
- Der Schlüssel ist **bereits an einen Datensatz vergeben**. Die Meldung nennt ihn mit Kennung und Anzeige-Form.
- Der Schlüssel ist **im Bestand bereits mehrfach vergeben**. Dann ist zuerst der Bestand zu bereinigen; die Meldung nennt die Datensätze, die ihn tragen.

Ein mehrteiliger Schlüssel gilt erst als doppelt, wenn alle seine Teile übereinstimmen. Ist ein Teil leer, wird der Schlüssel nicht geprüft; ob das Feld gefüllt sein muss, sagt die Angabe `required`. Verglichen wird Zeichen für Zeichen: `Müller` und `MÜLLER` sind zwei verschiedene Schlüssel, und ein führendes Leerzeichen zählt mit. Eine Änderung, die den Schlüssel eines Datensatzes nicht verändert, prüft ihn nicht; ein Datensatz aus einer vorgefundenen Dublette bleibt so in seinen übrigen Feldern änderbar. Löschen und Neuanlegen desselben Schlüssels in einer Änderung ist zulässig, ebenso der Tausch der Schlüssel zweier Datensätze.

## Die Datensätze in der Datei

Die Datensätze stehen im Körper derselben Datei, in einem eigenen Block:

````markdown
```perspective-records
|- id="r-00001"
| Der Name der Rose
| 640
| verfügbar
|- id="r-00002"
| Das Foucaultsche Pendel
| 880
| ausgeliehen
```
````

Die Regeln sind knapp gehalten, weil die Datei technische Ablage ist:

- Eine Zeile, die in **Spalte 0** mit `|-` beginnt, eröffnet einen Datensatz. Dahinter steht seine interne Kennung.
- Eine Zeile, die in Spalte 0 mit `| ` beginnt, eröffnet eine Zelle. Jede weitere Zeile gehört zur laufenden Zelle, ein Wert darf also mehrzeilig sein.
- Es gibt **keine Kopfzeile**. Die Zellen stehen der Reihe nach für die Felder der Definition; die Reihenfolge dort ist der Vertrag. Hinzufügen, Umsortieren und Löschen eines Feldes ziehen die Zellen deshalb über den Abschnitt «Felder» der Übersicht mit (Abschnitt «Felder nachträglich ändern»).
- Nur Spalte 0 zählt. Eine eingerückte Zeile ist immer Inhalt, auch wenn sie wie ein Marker aussieht.
- Soll eine Zeile selbst mit `|` oder `!` beginnen, wird ihr ein Rückstrich vorangestellt: `\| so beginnt ein Wert mit einem Strich`.
- Ein Wert darf einen privaten Kommentar zwischen `%%`-Markern tragen (Seite [Inline-Konstrukte](inline.md), Abschnitt «Kommentare»). Masken, Abfragen und Dashboards zeigen und werten den Wert ohne ihn: Eine Zahl mit Kommentar bleibt eine Zahl, ein Pflichtfeld nur mit Kommentar gilt als leer. In der Datei bleibt der Kommentar stehen.

**Es geht nie ein Zeichen verloren.** Hat ein Datensatz zu wenige Zellen, bleiben die übrigen Felder leer; hat er zu viele, bleiben die überzähligen unangetastet stehen. Beides wird gemeldet, aber nichts wird stillschweigend weggeschrieben — das ist der eine Fehler, den ein Datenspeicher nicht machen darf.

Ein Workflow ändert diese Zeilen nicht mit seinen Text-Befehlen, sondern allein mit den Datenbank-Befehlen; den Aufbau der Tabelle ändert er gar nicht (Seite [Workflows](workflows.md), Abschnitt «Text-Befehle und Dateien der Datenbank»).

Statt in diesem Block kann eine Tabelle ihre Datensätze auch je in einem eigenen Dokument ablegen, mit den Feldern im Frontmatter und freiem Text darunter. Der Abschnitt «Kartei-Form» beschreibt diese zweite Form und wann sie passt.

## Prüfregeln

Eine Prüfregel legt fest, welche Werte eine Tabelle annimmt. Sie steht in der Definition, an einem von zwei Orten je nach Reichweite:

- **`check` am Eintrag einer Spalte** prüft den einen Wert dieser Spalte.
- **`checks` auf der oberen Ebene des Behälters** ist eine Liste von Bedingungen über mehrere Felder eines Datensatzes.

```yaml
db-table:
  fields:
    - name: plz
      check: '/^\d{4}$/'
    - name: menge
      type: number
      check:
        - value > 0
        - rule: value <= 100
          message: Höchstens 100 Stück je Position.
    - name: beginn
      type: date
    - name: ende
      type: date
  checks:
    - rule: ende >= beginn
      message: Das Ende liegt vor dem Beginn.
```

Eine Regel ist ein Text oder ein Objekt `{ rule, message }` mit einem eigenen Meldungstext; am Feld darf auch eine Liste aus beiden Formen stehen. Der Text einer Feld-Regel hat eine von drei Formen:

- Ein **regulärer Ausdruck** steht zwischen Schrägstrichen, dahinter optional Flags, etwa `/^\d{4}$/` oder `/^[a-z]+$/i`. Die Flags `g` und `y` sind ausgeschlossen. Ein Schrägstrich im Muster braucht keinen Rückstrich, weil das Muster bis zum letzten Schrägstrich reicht.
- Ein **einzelnes Wort** ist der Name einer mitgelieferten Regel. Heute kennt die Anwendung noch keine; ein unbekannter Name entfällt mit einem Hinweis.
- **Jeder andere Text** ist eine Bedingung der Abfrage-Sprache, in der der eigene Wert `value` heißt, etwa `value > 0 AND value <= 100`. Ein anderes Feld darf sie nicht nennen; eine Bedingung über mehrere Felder gehört unter `checks`.

Eine Regel unter `checks` ist immer eine Bedingung der Abfrage-Sprache. Sie nennt die Felder mit ihren Namen, ohne Rücksicht auf Groß- und Kleinschreibung.

Verglichen wird wie in jeder Abfrage: eine Zahl als Zahl, ein Datum und eine Uhrzeit chronologisch, auch gegen ein Datum der Form `date(2026-01-01)`, ein Text ohne Rücksicht auf Groß- und Kleinschreibung.

**Eine Falle ist zu kennen.** Die Abfrage-Sprache kennt die Wörter `true`, `false` und `null` nicht; sie liest sie als Feld-Namen, und die Regel entfällt mit einem Hinweis. Ein Wahrheitswert wird mit `value` allein oder mit `NOT value` geprüft, unter `checks` mit dem Feld-Namen allein oder mit `NOT` davor. Ob ein Feld gefüllt ist, sagt `required` und keine Prüfregel.

**Einen leeren Wert prüft keine Feld-Regel**, ebenso wenig einen Wert, der nicht zu seinem Typ passt; den meldet schon die Typ-Prüfung. Die Ausnahme ist der Wahrheitswert: Seine leere Zelle bedeutet «nein», und `value` verlangt deshalb einen gesetzten Haken. Eine Regel unter `checks` wird dagegen immer geprüft; ein Vergleich mit einem leeren Feld ist dann nicht erfüllt. Eine Regel, die sich nicht auswerten lässt, etwa wegen einer Division durch null oder weil eine Formel der [Formel-Bibliothek](formula-library.md) eine Angabe außerhalb ihres Gültigkeitsbereichs meldet, gilt als verletzt.

**Beim Speichern durch die Anwendung wirken die Regeln hart.** Geprüft wird der Datensatz, wie er nach der Änderung dastünde, mit allen seinen Feldern und nicht nur den geänderten. Verletzt er eine Regel, wird die Änderung abgewiesen. Die Meldung nennt bei einer Feld-Regel das Feld, den Wert und die Regel, bei einer Regel unter `checks` den Datensatz und die Regel, und sie hängt den Meldungstext an, wenn die Regel einen hat. Das Löschen prüft keine Regel.

**Beim Lesen wirken sie weich.** Ein Wert, der eine Feld-Regel verletzt, wird in der Anzeige gekennzeichnet wie ein Wert, der nicht zu seinem Typ passt; die Zelle zeigt ihren Text unverändert, der Datensatz bleibt sichtbar, und an der Datei ändert sich nichts. Ebenso gekennzeichnet ist eine leere Zelle eines Feldes mit `required`. In Abfragen, Summen und anderen verdichteten Werten gilt ein solcher Wert als fehlend, der Datensatz bleibt in der Trefferliste. Alle regelwidrigen Werte nennt die Konsistenz-Prüfung. Regeln unter `checks` wirken beim Lesen nicht, weil sie keine einzelne Zelle haben, die sich kennzeichnen ließe.

## Bedingte Bearbeitbarkeit

Die Angabe `editable` auf der oberen Ebene des Behälters legt fest, unter welcher Bedingung ein Datensatz noch bearbeitet werden darf, etwa damit eine gebuchte Rechnung unverändert bleibt:

```yaml
db-table:
  fields:
    - name: status
      values: [offen, gebucht]
  editable:
    rule: status != "gebucht"
    message: Eine gebuchte Rechnung wird nicht mehr geändert.
```

Die Bedingung ist ein Ausdruck der Abfrage-Sprache über die Feld-Namen der Tabelle, als Text oder als Objekt `{ rule, message }` mit einem eigenen Meldungstext. Eine Tabelle hat genau eine Bedingung; wer mehrere braucht, verknüpft sie im Ausdruck.

Beim Speichern durch die Anwendung gilt:

- Die Bedingung gilt für das **Ändern und das Löschen** eines Datensatzes. Das **Anlegen** bleibt immer frei.
- Gemessen wird am **gespeicherten** Stand des Datensatzes vor der Änderung, nicht an den neuen Werten. Wer den Status in derselben Änderung selbst zurücksetzt, ist deshalb noch gesperrt.
- Ist die Bedingung nicht erfüllt, wird die Änderung abgewiesen. Die Meldung nennt den Datensatz und die Bedingung und hängt den Meldungstext an.
- Eine Bedingung, die sich nicht auswerten lässt, sperrt.
- Eine unbrauchbare Angabe entfällt mit einem Hinweis, und die Tabelle bleibt bearbeitbar.

Ohne die Angabe ist jeder Datensatz bearbeitbar.

**Dieselbe Angabe am Feld.** Ein einzelnes Feld trägt `editable` in seinem eigenen Eintrag und ist dann nur unter dieser Bedingung änderbar; der Datensatz bleibt sichtbar und in seinen übrigen Feldern bearbeitbar:

```yaml
db-table:
  fields:
    - name: buch
      type: record
      editable: false
    - name: frist
      type: date
      editable: NOT erledigt
    - name: erledigt
      type: boolean
```

- Die Bedingung hat dieselbe Form wie an der Tabelle, als Text oder als Objekt `{ rule, message }`, und darf jedes Feld der Tabelle nennen. `false` sperrt das Feld fest, `true` gibt es ausdrücklich frei; beide Wörter gelten nur am Feld, nicht an der Tabelle.
- Sie gilt allein für das **Ändern**. Beim Anlegen ist jedes Feld frei, und das Löschen berührt sie nicht. Gemessen wird wie an der Tabelle am gespeicherten Stand vor der Änderung.
- Ändert ein Speichern den Wert eines gesperrten Feldes, wird es abgewiesen; die Meldung nennt Feld, Datensatz und Regel, bei der festen Sperre die Regel «false». Ein unveränderter Wert in einem gesperrten Feld ist kein Fehler. Ist schon der Datensatz nach der Bedingung der Tabelle gesperrt, steht allein dessen Meldung.
- Beim Bearbeiten in der Maske und in einer Zeile der Listen-Maske bleibt ein gesperrtes Feld lesend, und ein Tooltip sagt, dass es nach der Bedingung der Definition zurzeit nicht änderbar ist. Ist die Bedingung nach einem Speichern erfüllt, ist das Feld beim nächsten Bearbeiten frei.
- Eine unbrauchbare Bedingung entfällt mit einem Hinweis, und das Feld bleibt bearbeitbar.

Bearbeitbarkeit und Berechtigung wirken zusammen und sind doch zweierlei: `editable` hängt am Datensatz und gilt für jeden, die Berechtigung hängt an der Rolle (Abschnitt «Berechtigungen»).

## Anzeige der Datensätze

In der Lese-Ansicht und im Änderungs-Modus erscheint der Block als Tabelle mit den Spalten der Definition. Jeder Wert wird nach dem Typ seiner Spalte dargestellt: Zahlen rechtsbündig und mit den erklärten Nachkommastellen, Wahrheitswerte als Haken, mehrzeilige Werte mit ihren Umbrüchen. Passt ein Wert nicht zu seinem Typ, zeigt die Zelle ihren ursprünglichen Text und wird farblich gekennzeichnet, statt ersetzt zu werden.

Ab **2000 Datensätzen** zeigt die Anzeige einen Ausschnitt und schreibt darunter, wovon er einer ist. Das ist ein Fenster und keine stille Kappung: Sie sehen, dass mehr da ist. Die Grenze ist gemessen und nicht gesetzt — bis dahin erscheint die Tabelle ohne merkliche Wartezeit.

Beim **portablen Export** steht die Tabelle dagegen vollständig, ohne Fenster. Eine Datei, die Sie weitergeben, darf nichts verschweigen: Der Empfänger hat die Anwendung nicht und sähe nicht, dass etwas fehlt.

Bearbeitet werden Datensätze nicht in dieser Ansicht, sondern in ihrer **Maske**, die der nächste Abschnitt beschreibt; die Schaltfläche am Anfang jeder Zeile öffnet sie. Die Tabellen-Datei ist technische Ablage — sie bleibt von Hand lesbar und im Notfall auch von Hand korrigierbar, aber im Regelbetrieb arbeiten Sie nicht in ihr.

## Datensätze in der Maske bearbeiten

Jeder Datensatz hat eine **Maske**: eine eigene Seite, die seine Felder in der Reihenfolge der Definition untereinander zeigt, jedes mit seiner Beschriftung. Die Anwendung erzeugt sie aus der Definition der Tabelle, zu bauen ist nichts. In der Maske legen Sie Datensätze an, ändern und löschen sie.

### Öffnen und neu anlegen

Einen bestehenden Datensatz öffnet die Schaltfläche **«Datensatz öffnen»** am Anfang seiner Zeile, vor der Schaltfläche der Änderungsbelege, in der Lese-Ansicht wie in der Live-Ansicht. Mit der Tastatur führt die Pfeiltaste nach links von der Beleg-Schaltfläche zu ihr.

Aus dem Ergebnis einer Datensatz-Abfrage öffnet ein Klick auf einen Datensatz oder auf einen Verweis die Maske ebenso (Seite [Perspective-Abfrage](frontmatter-query.md)). Sie zeigt dabei den gespeicherten Stand, auch wenn die Abfrage einen ungespeicherten anzeigt. In einer Listen-Maske öffnet der Klick die Maske, die sie nennt (Abschnitt «Listen-Maske»). Ebenso öffnen ein Verweis auf einen Datensatz im Text eines Dokuments (Abschnitt «Verweis auf einen einzelnen Datensatz») und ein Datensatz-Treffer der Suche über den Bereich (Abschnitt «Auffindbarkeit: Suche und Verweise») die Maske. Gehört der Datensatz zu einer Tabelle in Kartei-Form, öffnen diese Klicks statt der Maske das Dokument der Karteikarte; die Zeile einer Listen-Maske bleibt der Weg in die Maske (Abschnitt «Kartei-Form»).

Einen neuen Datensatz legen drei Wege an:

- die Schaltfläche **«Neuer Datensatz»** unter jeder Tabelle, auch unter einer leeren,
- die Schaltfläche **«Neuer Datensatz»** in der Zeile jeder Tabelle in der Übersicht der Datenbank,
- das Kommando **«Neuer Datensatz in der aktiven Tabelle»** in der Kommando-Palette. Es wirkt auf das aktive Dokument, wenn es eine Tabellen-Datei ist; ist es keine, sagt die Statuszeile das.

Die Maske öffnet als eigene Ansicht, deren Titel Datei und Datensatz nennt. Es gibt sie einmal je Fenster: Öffnen Sie einen anderen Datensatz, zeigt dieselbe Ansicht ihn. Ist die laufende Bearbeitung noch nicht gespeichert, fragt die Maske vorher, ob sie verworfen werden soll.

Ein neuer Datensatz bekommt seine interne Kennung schon beim Öffnen der Maske: Sie steht im Kopf, und der Hochwasserstand `lastId` der Tabelle ist bereits fortgeschrieben. Die Felder stehen leer da, und in die Datei kommt der Datensatz erst mit dem ersten Speichern.

### Lesen und bearbeiten

Die Maske öffnet **lesend**. Die Werte stehen als Text da, ein Wahrheitswert als Haken, und ein Pflichtfeld ist als solches gekennzeichnet. Im Kopf stehen die Aktionen **«Bearbeiten»**, **«Löschen»** und **«Belege»**; die letzte öffnet die Änderungsbelege des Datensatzes.

Dahinter steht der Handgriff **«Im Tabellen-Dokument zeigen»**. Er öffnet die Tabellen-Datei und bringt die Zeile des Datensatzes in den Blick, auch wenn er in einer Folge-Datei steht: In der Lese-Ansicht rollt die Anzeige zu seiner Zeile, sofern er unter den 2000 Datensätzen ist, die sie zeigt; in der Live- und der Quellcode-Ansicht steht die Schreibmarke auf ihr. Bei einer Neuanlage fehlt der Handgriff, weil der Datensatz noch nicht in der Datei steht.

**«Bearbeiten»** macht aus jedem Feld eine Eingabe in der Form seines Typs:

| Typ | Eingabe |
| --- | --- |
| `string`, `link`, `record` | einzeilige Texteingabe, beim `record` mit Wertehilfe |
| `multiline` | mehrzeilige Texteingabe |
| `number`, `date`, `time` | Eingabe für Zahl, Datum oder Uhrzeit |
| `boolean` | Kontrollkästchen |

Ein Wert, der nicht zu seinem Typ passt, bekommt stattdessen die einfache Texteingabe, damit Sie sehen und berichtigen können, was in der Datei steht; eine Zahleneingabe verwürfe ihn sonst stillschweigend.

Lesend zeigt die Maske einen Wert ohne seinen privaten Kommentar. Beim Bearbeiten steht er samt Kommentar in der Eingabe, damit er erhalten bleibt; eine Zahl, ein Datum oder eine Uhrzeit mit Kommentar bekommt dafür die einfache Texteingabe. Das Kontrollkästchen behält den Kommentar beim Umschalten.

**«Speichern»** schreibt die Änderung und kehrt ins Lesen zurück, **«Verwerfen»** kehrt ohne zu schreiben zum gelesenen Stand zurück. Geschrieben werden allein die Felder, die Sie geändert haben. Haben Sie nichts geändert, gibt es nichts zu speichern, und die Statuszeile sagt das.

Ist ein Datensatz nach der Bedingung seiner Tabelle nicht bearbeitbar, fehlen **«Bearbeiten»** und **«Löschen»**, und ein Satz in der Maske nennt den Grund, mit dem Meldungstext der Bedingung, wenn sie einen hat. Erlaubt Ihre Rolle das Ändern nicht, fehlt «Bearbeiten», und der Satz nennt die Rolle; erlaubt sie das Löschen nicht, fehlt «Löschen» (Abschnitt «Berechtigungen»).

### Verweis-Felder und Wertehilfe

Ein Feld vom Typ `record` zeigt beim Lesen die Anzeige-Form seines Ziels und dessen Kennung, etwa `Umberto Eco (r-00007)`, auch wenn in der Datei die Kurzform `r-7` steht. Trifft der Wert keinen Datensatz der Ziel-Tabelle eindeutig, sagt ein Hinweis am Feld das.

Beim Bearbeiten bietet das Feld eine **Wertehilfe** an: eine Liste der Datensätze der Ziel-Tabelle, je mit Anzeige-Form und Kennung. Tippen grenzt die Liste ein, eine Auswahl trägt die Kennung ein, und die Escape-Taste schließt die Liste. Passen mehr als fünfzig Einträge, sagt die Liste, wie viele weitere es gibt.

Auswählen müssen Sie nicht. Eine von Hand eingetragene Kurzform der Kennung oder ein Wert des einteiligen fachlichen Schlüssels bleibt stehen, und beim Speichern schreibt die Anwendung an seine Stelle die aufgefüllte Kennung, wie im Abschnitt «Beziehungen zwischen Tabellen» beschrieben. Nennt die Definition keine Ziel-Tabelle oder gibt es sie nicht, lässt sich das Feld nur lesen.

### Meldungen und Änderungen durch andere

Weist die Anwendung eine Änderung ab, wird nichts geschrieben; die Maske bleibt im Bearbeiten, und Ihre Eingaben bleiben stehen. Jede Meldung steht dort, wo sie hingehört. Betrifft sie ein Feld, steht sie an ihm, das Feld ist markiert, und das erste betroffene Feld bekommt den Fokus. Eine verletzte Regel unter `checks` markiert alle ihre Felder und steht im Kopf der Maske, ebenso jede Meldung, die keinem Feld gehört, etwa die des Lösch-Schutzes.

Schon beim Lesen kennzeichnet die Maske einen Wert, der nicht zu seinem Typ passt, eine Feld-Regel verletzt oder als Pflichtwert fehlt, mit einer Meldung am Feld.

Hat jemand den Datensatz geändert, seit die Maske ihn gelesen hat, etwa von Hand in der Tabellen-Datei, speichert die Anwendung zunächst nicht. Die Maske zeigt dann den Block **«Der Datensatz wurde inzwischen geändert»** mit zwei Wegen:

- **«Neu laden»** verwirft Ihre Bearbeitung und zeigt den vorgefundenen Stand.
- **«Trotzdem speichern»** schreibt Ihre Fassung. Den vorgefundenen Unterschied hält ein Änderungsbeleg der Art **Von außen geändert** fest, sodass nichts unbemerkt verschwindet.

Auch der zweite Weg prüft alle Regeln der Tabelle; eine Regel lässt sich mit ihm nicht umgehen.

### Löschen

**«Löschen»** fragt zuerst zurück: **«Soll dieser Datensatz gelöscht werden?»** Mit **«Ja, löschen»** wird er gelöscht, und die Maske schließt sich; **«Nein»** lässt alles stehen. Ein Datensatz, auf den noch eine Verweis-Spalte zeigt, lässt sich auch hier nicht löschen. Welche Datensätze auf ihn verweisen, zeigt vorab der Verwendungsnachweis weiter unten. Ein Workflow löscht einen Datensatz mit `db-delete`, nur bei einem Start von Hand und nach einer Bestätigung (Seite [Workflows](workflows.md), Abschnitt «Datenbank-Befehle»).

### Die Maske als Datei

Die erzeugte Maske lässt sich gestalten. Der Handgriff **«Maske als Datei speichern»** im Kopf der Maske schreibt sie als gewöhnliches Dokument neben die Tabellen-Datei, unter deren Namen mit dem Zusatz ` Form`, zu `Kunden.md` also `Kunden Form.md`. Eine vorhandene Datei dieses Namens wird nie überschrieben. Die neue Datei beginnt mit der erzeugten Fassung:

```markdown
---
title: Kunden Form
db-form:
  table: Kunden
---

# Kunden

**Name:** {{field:Name}}

**Menge:** {{field:Menge}}
```

Der Behälter `db-form` nennt die Tabelle, und je Feld steht ein **Feld-Platzhalter** `{{field:<Name>}}` im Text. Um die Platzhalter herum ist alles gewöhnliches Markdown: Eine Überschrift zwischen zwei Feldern oder ein erklärender Satz erscheint in der Maske so, wie er in der Datei steht. Ein Rückstrich vor den geschweiften Klammern macht einen Platzhalter zu gewöhnlichem Text.

**Zwei Bedeutungen von `table`.** Im Frontmatter der Datenbank, im Behälter `db-form` wie in der Angabe `options.table` einer Verweis-Spalte, nennt `table` eine Datenbank-Tabelle. In einem Block der [Perspective Datatable](datatable.md) gibt die Zeile `table:` dagegen dieser Datentabelle selbst einen Namen, unter dem Diagramme und Verweise sie erreichen. Gleich ist allein das Wort: Eine Datentabelle ist keine Datenbank-Tabelle.

Beim nächsten Öffnen zeigt die Maske den Text der Datei. Im Kopf steht dann, aus welcher Datei die Maske stammt, und der Handgriff entfällt; die Übersicht der Datenbank nennt die Datei in der Spalte **«Maske»**. Wird die Datei gelöscht, zeigt die Maske wieder die erzeugte Fassung.

**Gezeigt wird, was die Datei nennt.** Ein Feld, das die Datei nicht nennt, zeigt die Maske nicht, und beim Speichern bleibt es unberührt; eine Neuanlage füllt nur die genannten Felder. Ein Platzhalter, der weder Feld- noch Wert-Platzhalter ist, und ein Feld-Name, den die Tabelle nicht kennt, bleiben als Text stehen und werden gemeldet, wie im Abschnitt «Fehlerhafte Angaben» beschrieben.

Der **Wert-Platzhalter** `{{value:<Ausdruck>}}` zeigt einen Wert, den die Maske aus den Feldern des gezeigten Datensatzes rechnet, etwa `{{value:menge * preis}}` für den Betrag einer Position oder `{{value:lent + dur(14 days)}}` für das Datum vierzehn Tage nach dem Feld `lent`. Der Ausdruck ist einer der [Abfrage-Sprache](frontmatter-query.md), wie in einer Prüfregel: Felder nennt er mit ihrem Namen, ein Datums-Feld rechnet als Datum, und es gelten dieselben Rechenarten und Funktionen. Der Wert erscheint wie in einer Tabellen-Abfrage, eine Zahl etwa als `7.5`, ein Datum als `2026-10-15`, eine Dauer als `10d` und ein Wahrheitswert als `true` oder `false`. Beim Bearbeiten rechnet die Maske ihn mit jeder Eingabe neu, ohne dass gespeichert wird. Gespeichert wird der Wert selbst nie; er ist kein Feld des Datensatzes.

Ergibt der Ausdruck für einen Datensatz keinen Wert, etwa weil ein Feld leer ist, bleibt die Stelle leer und ist markiert; ein Tooltip sagt das, und gemeldet wird nichts. Ein ungültiger Ausdruck, etwa mit einem Tippfehler, lässt die Stelle ebenso leer und wird mit seiner Zeile im Kopf der Maske gemeldet; die übrige Maske bleibt bedienbar.

**Der Wert steht im Satz**, wenn der Platzhalter innerhalb einer Textzeile steht: `Fällig am {{value:lent + dur(14 days)}}` zeigt «Fällig am 2026-10-15» in einer Zeile. Steht der Platzhalter allein auf seiner Zeile, bekommt der Wert eine eigene Zeile. Ein Feld-Platzhalter steht immer auf eigener Zeile.

**Bedingte Bereiche.** Ein Abschnitt zwischen den Markern `{{when:<Bedingung>}}` und `{{end}}` erscheint nur, wenn die Bedingung zutrifft. Beide Marker stehen allein auf ihrer Zeile; ein Bereich umfasst damit ganze Absätze, Überschriften, Tabellen, Listen und die Platzhalter darin, nie halbe Zeilen. Die Bedingung ist ein Ausdruck der [Abfrage-Sprache](frontmatter-query.md) über die Felder des gezeigten Datensatzes, wie eine Prüfregel: `{{when:onloan}}` zeigt den Abschnitt bei einem verliehenen Buch, `{{when:pages > 500}}` bei einem dicken. Bereiche dürfen ineinander liegen; ein innerer erscheint nur, wenn auch der äußere erscheint. Beim Bearbeiten erscheint und verschwindet ein Bereich mit jeder Eingabe, ohne Speichern; im Lesen gilt der gespeicherte Stand.

```markdown
**On loan:** {{field:onLoan}}

{{when:onloan}}
## Out on loan

**Loan note:** {{field:loanNote}}
{{end}}
```

**Die Bedingung wirkt allein auf die Anzeige, nie auf den Wert.** Ein Feld in einem verborgenen Bereich behält seinen Inhalt und wird mitgespeichert; die Bedingung nimmt es weder vom Speichern noch von den Prüfregeln aus. Weist eine Regel ein solches Feld ab, steht die Meldung im Kopf der Maske und nennt das Feld; der Bereich bleibt verborgen. Einen Sonst-Zweig und Schleifen gibt es nicht: Ein Gegenfall entsteht als zweiter Bereich mit der verneinten Bedingung, etwa `{{when:NOT onloan}}`. Ein Rückstrich vor den Klammern macht auch einen Marker zu gewöhnlichem Text.

**Verweis-Pfade.** Wert-Platzhalter und Bedingung lesen über ein Verweis-Feld auch die Felder des verwiesenen Datensatzes: In einer Maske der Ausleihen zeigt `{{value:book.title}}` den Titel des ausgeliehenen Buchs, und `{{when:book.onloan}}` zeigt einen Abschnitt, solange das Buch als verliehen markiert ist. Vor dem Punkt steht das Verweis-Feld, dahinter ein Feld der Ziel-Tabelle. Einen solchen Pfad rechnet die Anwendung nach einer kurzen Verzögerung, und bis zur Antwort bleibt der vorige Wert stehen; beim Bearbeiten folgt er jeder Eingabe, auch der Wahl eines anderen Verweises, ohne Speichern. Ist der Verweis leer oder trifft er keinen Datensatz, bleibt die Stelle leer und markiert, ohne Meldung, und ein Bereich bleibt verborgen. Nennt der Pfad kein Verweis-Feld der Tabelle oder kein Feld der Ziel-Tabelle, bleibt die Stelle ebenso leer, und die Maske meldet ihn mit seiner Zeile im Kopf.

**Positionen.** Der Platzhalter `{{list:<Abfrage-Datei>}}` zeigt in der Maske die Datensätze einer anderen Tabelle, die auf den gezeigten verweisen, und speichert sie mit ihm zusammen; der Abschnitt «Positionen in der Maske» beschreibt ihn.

**Masken-Datei und Vorlage.** Eine Masken-Datei sieht aus wie eine [Vorlage](templates.md), weil beide ihre Platzhalter in doppelten geschweiften Klammern schreiben, und tut doch etwas anderes. Eine Vorlage wird einmal angewendet: `{{date}}` wird beim Anlegen einer Datei durch das Datum ersetzt, danach steht dort Text. Eine Masken-Datei wird nie angewendet: `{{field:Name}}` und `{{value:menge * preis}}` löst die Maske bei jeder Anzeige gegen den gezeigten Datensatz auf, und die Datei behält ihre Platzhalter. Eine Masken-Datei gehört deshalb neben ihre Tabelle und nicht in den Vorlagen-Ordner.

### Nach dem Neustart

Ist die Sitzungs-Wiederherstellung eingeschaltet (Hilfe → Sitzung wiederherstellen) und die Maske beim Beenden geöffnet, kehrt sie beim nächsten Start zurück: an ihre Stelle unter den geöffneten Dokumenten ihrer Spalte, mit demselben Datensatz in derselben Masken-Datei. War sie in ihrer Spalte das gezeigte Dokument, ist sie es wieder. Eine noch nicht gespeicherte Neuanlage kehrt nicht zurück. Der Weg für «Zurück» beginnt nach dem Neustart neu.

**Fehlt der Datensatz inzwischen**, etwa weil er zwischen Beenden und Neustart gelöscht wurde, verschwindet die Maske nicht. Sie zeigt den Hinweis, dass der Datensatz in seiner Tabelle nicht mehr vorhanden ist und die Maske geöffnet bleibt, bis Sie sie schließen, und trägt im Kopf den Handgriff **«Tabelle öffnen»**, der die Tabellen-Datei öffnet.

**Ist die Datenbank beim Start abgeschaltet**, kehrt die Maske nicht zurück, ihr Eintrag geht aber nicht verloren: Er ruht und bleibt auch über weitere Neustarts erhalten. Nach dem Einschalten kehrt die Maske mit dem nächsten Start an ihre Stelle zurück. Trug ihre Spalte nichts als die Maske, kehrt sie in die verbleibende Spalte zurück, hinter deren Dokumente.

### Mehrere Masken und die Standard-Maske

Eine Tabelle kann mehrere Masken-Dateien haben, etwa eine ausführliche und eine knappe. Welche beim Öffnen eines Datensatzes erscheint, die **Standard-Maske**, legt die Angabe `form` in der Tabellen-Definition fest, mit dem Namen der Masken-Datei ohne Endung, wie das Ziel eines Wiki-Links:

```yaml
db-table:
  form: Kunden Form
  fields:
    - name: Name
      type: string
```

Ohne die Angabe gilt die erste Masken-Datei der Tabelle nach Pfad, und gibt es keine, die erzeugte Maske; eine einzelne Masken-Datei wirkt also ohne jede Angabe. Die übrigen Masken-Dateien bleiben Masken der Tabelle: Ein Link aus einer Maske führt in sie, wie der nächste Abschnitt beschreibt.

In der Übersicht der Datenbank nennt die Spalte **«Maske»** die Standard-Maske jeder Tabelle und dahinter die Zahl der weiteren Masken-Dateien, etwa «+1 weitere». Wird die Standard-Maske gelöscht oder umbenannt, ohne dass die Angabe nachgezogen wird, meldet die Übersicht das, und es gilt wieder die Regel ohne Angabe.

### Zwischen Masken wechseln

Ein Link im Text einer Masken-Datei, als Wiki-Link wie `[[Kunden Kurz]]` oder als Markdown-Link, wirkt in der Maske nach seinem Ziel:

- Ist das Ziel eine **andere Masken-Datei derselben Tabelle**, zeigt die Maske denselben Datensatz in dieser Maske.
- Ist das Ziel die **Masken-Datei einer anderen Tabelle**, sagt ein Satz unter dem Kopf, dass dafür ein Datensatz fehlt; geöffnet und angelegt wird nichts.
- Ist das Ziel ein **Datensatz**, als Wiki-Link wie `[[Kunden#^r-00002]]`, zeigt die Maske diesen Datensatz in der Standard-Maske seiner Tabelle. Trifft der Verweis keinen Datensatz eindeutig, öffnet er die Tabellen-Datei; ein Markdown-Link auf eine Tabellen-Datei öffnet sie als Dokument.
- **Jeder andere Link** öffnet sein Dokument, wie überall in der Anwendung.

Ein gefülltes **Verweis-Feld** ist im Lesen anklickbar: Ein Klick öffnet den verwiesenen Datensatz in der Standard-Maske seiner Tabelle. Trifft der Wert keinen Datensatz, sagt das ein Satz unter dem Kopf, und die Maske bleibt, wo sie ist. Ein leeres Verweis-Feld ist nicht anklickbar, und im Bearbeiten bleibt das Feld die Eingabe mit Wertehilfe.

Jeder Wechsel über einen Link, ein Verweis-Feld, einen Datensatz-Verweis im Text oder «Verwendet von» merkt sich den Datensatz, von dem er kam. **«Zurück»** über der Überschrift im Kopf führt zu ihm in seiner Maske zurück, auch über mehrere Schritte; ohne vorigen Schritt erscheint die Schaltfläche nicht. Öffnen Sie einen Datensatz von außen, etwa aus seiner Zeile oder aus der Übersicht, beginnt der Weg neu, und das Schließen der Maske beendet ihn. Ist die Bearbeitung nicht gespeichert, fragt die Maske vor jedem Wechsel, auch vor «Zurück»: **«Verwerfen»** wechselt, **«Weiter bearbeiten»** bleibt mit allen Eingaben stehen.

## Speichern durch die Anwendung

Angelegt, geändert und gelöscht werden Datensätze in der Maske, die der Abschnitt oben beschreibt. Sie speichert über einen Weg der Anwendung, der für jede Änderung an Datensätzen derselbe ist; was dieser Abschnitt beschreibt, gilt deshalb für jede von ihnen.

Jede Änderung läuft durch einen Weg, der sie vor dem Schreiben prüft. Ein Wert, der nicht zum Typ seines Feldes passt, wird ebenso abgewiesen wie ein leeres Feld, das einen Wert verlangt. In beiden Fällen wird nichts geschrieben.

Dazu kommen die Regeln aus der Definition der Tabelle, die in den Abschnitten oben beschrieben sind. Eine Änderung wird auch abgewiesen, wenn

- die eigene **Rolle** die Operation an der Tabelle nicht erlaubt (Abschnitt «Berechtigungen»),
- danach ein **fachlicher Schlüssel** doppelt vergeben wäre,
- ein **Verweis** keinen oder mehr als einen Datensatz trifft oder seine Ziel-Tabelle fehlt,
- ein Datensatz gelöscht werden soll, auf den noch **verwiesen** wird,
- ein Wert oder ein Datensatz eine **Prüfregel** verletzt,
- ein **Feld** geändert wird, das nach seiner eigenen Bedingung gesperrt ist,
- ein Datensatz nach der Bedingung seiner Tabelle **nicht bearbeitbar** ist oder
- die Tabellen des Bereichs **noch nicht vollständig eingelesen** sind und die Änderung einen Verweis setzt oder einen Datensatz löscht.

Die Gründe aus diesen Regeln meldet die Anwendung gesammelt, nicht nur den ersten.

**Ein Speichervorgang wirkt ganz oder gar nicht**, auch wenn er mehrere Tabellen und mehrere Dateien berührt: Danach stehen entweder alle seine Änderungen da oder keine. Seine Änderungsbelege schreibt er im selben Vorgang, und alle Belege eines Vorgangs tragen dieselbe **Vorgangs-Kennung**.

Bevor die neuen Fassungen der Dateien wirksam werden, schreibt die Anwendung sie auf den Datenträger durch. Ein Stromausfall oder eine abreißende Netzverbindung hinterlässt deshalb keinen halben Vorgang. (Unter Linux gilt das mit einer Einschränkung: Dort schreibt die Anwendung die Ordner-Einträge nicht eigens durch, sodass ein Stromausfall genau im Augenblick des Speicherns den Vorgang bis zum nächsten Öffnen des Bereichs liegen lassen kann.) Das kostet Zeit: Ein Speichervorgang dauert auf einer lokalen Platte etwa eine Zehntelsekunde, auf einem Netzlaufwerk eine Viertel- bis eine halbe Sekunde.

Wer gleichzeitig liest, während ein Speichervorgang läuft, kann einen Zwischenstand sehen, etwa den Kopf einer Rechnung ohne ihre Positionen. Das ist ein bekannter und bewusst hingenommener Fall.

Bleibt ein Speichervorgang durch einen Absturz liegen, schreibt die Anwendung ihn beim nächsten Speichern in diesem Bereich oder beim Öffnen des Bereichs zu Ende. Bis dahin nehmen die betroffenen Tabellen keine Änderungen an und sagen das in einer Meldung. Verloren geht dabei nichts.

## Änderungsbelege

Wer einen Datensatz über die Anwendung anlegt, ändert oder löscht, hinterlässt eine Spur: Neben der Tabellen-Datei führt die Anwendung eine zweite Datei, in der jede dieser Änderungen als **Änderungsbeleg** steht. Sie beantwortet die Frage, wer wann welches Feld von welchem auf welchen Wert geändert hat. Auch jede Änderung der Definition einer Tabelle hinterlässt einen Beleg (Abschnitt «Felder nachträglich ändern»).

### Was sie sind und wo sie liegen

Zur Tabellen-Datei `Kunden.md` gehört die Datei `Kunden.mddl` im selben Ordner. Die Anwendung legt sie an und schreibt sie fort; Sie brauchen dafür nichts zu tun, und Sie sollen an ihr nichts tun. Bei einer Tabelle in Kartei-Form führt jede Karteikarte ihre eigene Beleg-Datei neben sich (Abschnitt «Kartei-Form»). Beim Wechsel der Ablage-Form bleiben die Belege erhalten: Der Handgriff überträgt die Belege der Karteikarten in die Beleg-Datei der Tabelle, und die Beleg-Ansicht eines Datensatzes in Kartei-Form zeigt auch seine Belege aus der Zeit als Tabellen-Zeile (Abschnitt «Ablage-Form wechseln»).

Fünf Eigenschaften sind zu kennen:

- Sie **erscheint in keiner Dateiliste** der Anwendung und lässt sich nicht als Dokument öffnen. Sie ist technische Ablage neben der Tabelle.
- Sie wird **nur fortgeschrieben** und nie umgeschrieben. Ein geschriebener Beleg bleibt Zeichen für Zeichen stehen; der einzige Vorgang, der an ihm rührt, ist die Verdichtung weiter unten.
- Sie **zieht mit**, wenn Sie die Tabellen-Datei in der Anwendung umbenennen oder verschieben, und geht beim Löschen mit ihr in den Papierkorb des Betriebssystems. Von dort holen Sie beide gemeinsam zurück.
- Wer sie **von Hand ändert oder löscht**, verliert die Spur unwiederbringlich. Es gibt keine zweite Ablage, aus der sie sich wiederherstellen ließe.
- Alle Belege eines Speichervorgangs tragen **dieselbe Vorgangs-Kennung**. So bleibt in der Datei erkennbar, dass mehrere Änderungen zusammengehören, etwa der Kopf einer Rechnung und ihre Positionen.

### Die Ansicht am Datensatz

In der Lese-Ansicht und in der Live-Ansicht trägt jede Datensatz-Zeile an ihrem Anfang eine Schaltfläche **«Änderungsbelege anzeigen»**. Ein Klick darauf öffnet die Seite **«Änderungsbelege»** als eigene Ansicht. Ohne Maus führt der Tabulator in die Tabelle, die Pfeiltasten wechseln die Zeile, Pos1 und Ende führen zur ersten und zur letzten, und die Eingabe- oder die Leertaste öffnet die Seite.

Die Seite zeigt die Belege des Datensatzes, den **jüngsten zuerst**. Je Beleg stehen der Zeitpunkt in Ihrer Zeitzone, die Art (**Angelegt**, **Geändert**, **Gelöscht**), der Benutzer, der Rechner und je berührtem Feld der Wert **Vorher** und **Nachher**. Ein fehlender Wert steht als «nicht vorhanden» da, ein leerer als «leer»; beides ist nicht dasselbe.

Zwei Arten sind eigens gekennzeichnet:

- **Von außen geändert** heißt, dass die Anwendung beim nächsten eigenen Schreibvorgang einen Unterschied vorgefunden hat, den sie nicht selbst verursacht hat. Ein Urheber ist dann nicht bekannt, und der Beleg sagt das.
- **Zusammengefasst** heißt, dass die Verdichtung eine Spanne mehrerer Änderungen zu einem Beleg zusammengezogen hat. Er nennt, wie viele Änderungen er ersetzt, seit wann die Spanne reicht und welche Arten in ihr lagen.

Bricht die Spur, sagt die Seite es an der Stelle, an der es auffällt. Dafür gibt es zwei Lagen. Der vorherige Wert eines Feldes **weicht ab**, dann schließt der Beleg nicht an seinen Vorgänger an. Oder ein Beleg ist **nicht lesbar**, dann ist unbekannt, was er geändert hat, und die Prüfung setzt hinter ihm neu an. Ist die ganze Datei nicht lesbar, meldet die Seite auch das und lässt ihren Inhalt unberührt.

Die Seite **liest nur**, geändert wird in ihr nichts; die Schaltfläche «Aktualisieren» holt den Stand neu. Bei sehr vielen Belegen zeigt sie einen Ausschnitt und schreibt darüber, wovon er einer ist.

### Die Verdichtung

Eine Beleg-Datei wächst mit jeder Änderung. Damit sie nicht unbegrenzt wächst, fasst die Anwendung ab einer Doppelschwelle die ältesten Belege viel geänderter Datensätze zusammen, statt sie zu löschen. Ohne eigene Angabe gelten **0,7 MB** für die ganze Datei und **200 Belege je Datensatz**.

Beide Grenzen lassen sich je Tabelle setzen, im Frontmatter der Tabellen-Datei unter der Angabe `changeLog`:

```yaml
---
db-table:
  fields:
    - name: titel
  changeLog:
    maxBytes: 2000000
    maxPerRecord: unlimited
---
```

`maxBytes` ist die Größe der Beleg-Datei in Byte, `maxPerRecord` die Zahl der Belege je Datensatz. Das Wort `unlimited` schaltet die jeweilige Grenze ab. Jede Angabe steht für sich, eine weggelassene behält ihre Vorgabe, und eine unbrauchbare wird als Fehlerlage gemeldet, worauf ebenfalls die Vorgabe gilt.

**Die Verdichtung hat einen Preis.** Ein zusammengefasster Beleg sagt, von welchem auf welchen Wert eine Spanne geführt hat, wie viele Änderungen sie ersetzt und ob ein Anlegen oder ein Löschen darin lag. Er sagt nicht mehr, wer wann was einzeln geändert hat; dieser Teil der Spur ist danach fort. Eine Zusage gilt dabei ohne Ausnahme: Über einen Beleg der Art **Von außen geändert** wird nie hinweg zusammengefasst. Er beendet die Spanne und bleibt unverändert stehen.

### Die Grenze, ehrlich benannt

Eine Änderung, die Sie von Hand im Editor am Datensatz-Block der Tabellen-Datei vornehmen, erzeugt **keinen** Beleg. Die Anwendung sieht sie nicht in dem Augenblick, in dem sie geschieht. Eine geänderte Definition belegt sie dagegen auch beim Speichern im Editor (Abschnitt «Felder nachträglich ändern»).

Was sie stattdessen tut: Beim nächsten eigenen Schreibvorgang vergleicht sie den vorgefundenen Stand mit dem erwarteten. Weicht er ab, speichert sie die neue Änderung zunächst nicht, damit die aktuelle Fassung angesehen werden kann; wird sie danach dennoch gespeichert, hält ein Beleg der Art **Von außen geändert** den Unterschied fest. Nichts verschwindet damit unbemerkt. Zeitpunkt und Urheber dieser Änderung nennt der Beleg jedoch nicht, weil beides nicht bekannt ist.

**Die Berechtigung schützt auf diesem Weg allein die Definition.** Speichern Sie im Editor der Anwendung eine geänderte Definition, prüft die Anwendung Ihre Rolle (Abschnitt «Berechtigungen»). Eine Änderung am Datensatz-Block prüft sie dort dagegen weder gegen die Rolle noch gegen die Regeln der Tabelle, und mit einem anderen Editor greift keine der beiden Prüfungen.

## Sperren

Eine Sperre sorgt dafür, dass ein Datensatz nicht an zwei Stellen zugleich bearbeitet wird, etwa in zwei Fenstern der Anwendung. Sperren und Änderungsbelege sind so angelegt, dass sie den gemeinsamen Zugriff mehrerer Personen vorbereiten; dieser kommt mit EM4us, der künftigen Server-Komponente. EM4me selbst ist ein Werkzeug für eine Person, die allein und lokal arbeitet. Der Betrieb mehrerer Rechner in einem Bereich auf einem Netzlaufwerk ist nicht zugesichert.

### Was gesperrt wird und wann

Gesperrt wird der einzelne **Datensatz**, und zwar in dem Augenblick, in dem seine Bearbeitung beginnt. Freigegeben wird er, sobald die Bearbeitung endet, beim Speichern ebenso wie beim Verwerfen. Das bloße Ansehen sperrt nichts: Eine Liste mit hunderten Datensätzen sperrte sonst mit jedem Blick alle auf einmal.

In der Maske beginnt die Bearbeitung mit **«Bearbeiten»** oder mit **«Löschen»**, das die Sperre schon vor seiner Rückfrage nimmt. Sie endet mit dem Speichern, mit **«Verwerfen»**, mit **«Neu laden»**, mit dem Abbruch der Lösch-Rückfrage, beim Wechsel zu einem anderen Datensatz und beim Schließen der Maske. Weist die Anwendung ein Speichern ab, bleibt die Sperre bestehen, weil die Bearbeitung weiterläuft. Das Öffnen der Maske und eine Neuanlage sperren nichts. In einer Listen-Maske beginnt die Bearbeitung einer Zeile mit «Bearbeiten», dem Doppelklick oder «Löschen» und endet mit «Speichern», «Abbrechen», der Antwort auf die Lösch-Rückfrage und spätestens, wenn das Dokument geschlossen, die Ansicht gewechselt oder ein anderes geöffnetes Dokument gezeigt wird; eine neue Zeile sperrt nichts. Eine Zeile im Positions-Bereich einer Maske hält ihre Sperre bis zum Speichern oder Verwerfen der Maske.

Ändert ein Handgriff im Abschnitt «Felder» der Übersicht die **Definition einer Tabelle**, ist für diese Zeit die Definition gesperrt, weil eine Änderung an den Spalten alle Datensätze der Tabelle berührt; eine Änderung an Datensätzen dieser Tabelle weist die Anwendung so lange ab. Dasselbe gilt für «Als Schema-Änderung ausführen» beim Speichern im Editor. Das bloße Speichern einer im Editor geänderten Definition nimmt diese Sperre nicht.

### Wenn ein Datensatz schon gesperrt ist

Die Anwendung überschreibt nie stillschweigend. Sie meldet, **wer** den Datensatz hält, **an welchem Rechner** und **seit wann**, und lässt Ihnen zwei Wege: den Datensatz **nur lesen** oder die Sperre **brechen**.

In der Maske erscheint dieser Bescheid als Block **«Der Datensatz ist gesperrt»**, und die Maske bleibt im Lesen. **«Nur lesen»** schließt den Block. **«Sperre brechen»** steht erst da, wenn die Frist unten abgelaufen ist, und führt nach dem Bruch unmittelbar ins Bearbeiten; hat sich die Sperre inzwischen geändert, wird der Bruch abgewiesen, und der Block zeigt die neu gelesenen Angaben.

Brechen lässt sich eine fremde Sperre erst, wenn sie **älter als vier Stunden** ist. Die Frist ist mit Absicht grob: Die Uhren zweier Rechner dürfen auseinanderlaufen, ohne dass eine laufende Bearbeitung als verwaist erscheint. Auch nach Ablauf der Frist entfernt die Anwendung eine fremde Sperre nie von selbst. Sie bietet den Bruch nur an, und Sie entscheiden. Wessen Sperre gebrochen wurde, erfährt das, sobald die eigene Bearbeitung endet.

**Halter unbekannt.** Liegt eine Sperre vor, die keinen Halter nennt, etwa weil sie beim Anlegen unvollständig geschrieben wurde, sagt der Block genau das, statt Angaben zu erfinden. Auch dann können Sie den Datensatz nur lesen, und brechen lässt sich die Sperre erst nach Ablauf derselben Frist.

Bearbeitet ein **anderes Fenster** dieser Anwendung den Datensatz, sagt der Block auch das. Dort gibt es allein «Nur lesen», weil sich die Sperre eines eigenen Fensters nicht brechen lässt.

### Nach einem Absturz

Bleibt nach einem Absturz der Anwendung eine **eigene** Sperre zurück, steht sie Ihnen nicht im Weg: Die Anwendung erkennt, dass die Sperre von diesem Rechner stammt und das Programm, das sie hielt, nicht mehr läuft, und übernimmt sie ohne Rückfrage. Hält dagegen ein zweites Fenster der Anwendung den Datensatz, gilt er dort als gesperrt wie für jeden anderen.

### Was die Sperre nicht leistet

Eine Sperre ist eine Verabredung unter den Anwendungen, die in diesem Bereich arbeiten, und keine Eigenschaft der Datei. Wer die Tabellen-Datei von Hand im Editor ändert, sieht keine Sperre. Deshalb prüft die Anwendung bei **jedem** Speichern zusätzlich, ob der Datensatz noch so dasteht, wie sie ihn gelesen hat, auch wenn sie die Sperre hält.

### Der Sperr-Ordner

Die Sperren liegen als kleine Dateien in einem Ordner in der Wurzel des Bereichs, in der Vorgabe `.area-locks`. Er entsteht mit der ersten Sperre, und die Anwendung führt ihn: Er erscheint in keiner Dateiliste, nicht in der Suche und nicht in der Statistik. Anders als die Änderungsbelege hält er nichts Bleibendes fest. Arbeitet niemand, ist er leer und darf fehlen. Während eines Speichervorgangs legt die Anwendung dort zusätzlich ein kleines Protokoll des Vorgangs ab, das mit seinem Ende wieder verschwindet; bleibt der Vorgang durch einen Absturz liegen, bleibt das Protokoll stehen, bis die Anwendung den Vorgang zu Ende geschrieben hat. Löschen Sie nichts daraus von Hand, solange jemand arbeitet oder ein Protokoll darin liegt.

Den **Namen des Ordners** ändern Sie unter **Datei → Einstellungen… → Aktueller Bereich → Datenbank** im Feld **«Name des Sperr-Ordners»**. Dabei gilt:

- Der Name gilt **für den Bereich** und damit für alle, die in ihm arbeiten. Er liegt in der Bereichsdatei und reist mit dem Bereichs-Ordner.
- Der Name **muss mit einem Punkt beginnen**, weil die Anwendung genau daran erkennt, dass ein Ordner nicht in Index, Suche und Statistik gehört. Unzulässig sind außerdem Pfad-Trenner, unter Windows verbotene Zeichen und reservierte Gerätenamen wie `CON`, und unter dem Namen darf in der Bereichs-Wurzel noch nichts anderes liegen.
- Die Änderung benennt den bestehenden Ordner um, statt einen zweiten anzulegen. Sie gelingt nur, **solange niemand einen Datensatz in Bearbeitung hat**. Andernfalls nennt die Meldung, wer gerade arbeitet, und es bleibt alles, wie es war.

## Berechtigungen

**Die Berechtigung verhindert Fehlbedienung, nicht Missbrauch.** Sie ist eine Arbeits-Vereinbarung wie die Sperre und keine Zusicherung von Vertraulichkeit. Ein Leserecht gibt es nicht: Wer die Dateien des Bereichs lesen kann, liest sie mit jedem Editor und kann sie dort auch ändern, ohne dass eine Rolle gefragt wird. Durchsetzen lässt sich allein die Grenze des Betriebssystems, also wer auf den Ordner zugreifen darf.

Innerhalb der Anwendung legt die Berechtigung fest, wer was ändern darf. Der Steckbrief führt dafür benannte **Rollen**, und jede Rolle sagt je Tabelle, welche Handgriffe erlaubt sind. Die wichtigste Trennung ist die zwischen dem Pflegen der Daten und dem Ändern der Definition: Wer eine gelieferte Datenbank als Daten-Pfleger bedient, soll ihr Schema nicht versehentlich ändern. Das hilft schon, wenn nur eine Person mit der Datenbank arbeitet.

### Rollen im Steckbrief

Die Rollen stehen unter `roles` im Behälter `db-database`, daneben die Vorgabe-Rolle und die Zuordnung von Anmeldenamen:

```yaml
db-database:
  name: Bibliothek
  roles:
    bibliothekar: all
    aushilfe:
      Bücher: [update]
      Ausleihen: [create, update, delete]
  defaultRole: aushilfe
  users:
    mstumm: bibliothekar
```

Je Rolle steht entweder das Wort `all` oder eine Zuordnung von Tabellen-Namen zu einer Liste der erlaubten Operationen:

| Operation | Bedeutung |
| --- | --- |
| `create` | Datensätze anlegen |
| `update` | Datensätze ändern |
| `delete` | Datensätze löschen |
| `define` | die Definition der Tabelle ändern |

Das Wort `all` gilt in drei Lagen: als Wert einer Rolle für alle vier Operationen an allen Tabellen, als Tabellen-Name für alle Tabellen und als Eintrag einer Liste für alle vier Operationen. Eine Tabelle, die eine Rolle nicht nennt, erlaubt ihr nichts, ebenso eine leere Liste. Operationen und Tabellen-Namen gelten ohne Rücksicht auf Groß- und Kleinschreibung, Rollen-Namen so, wie sie geschrieben sind.

**Ohne `roles` ist alles erlaubt**, wie in einer Datenbank ohne Berechtigung. Die Übersicht der Datenbank zeigt im Steckbrief-Block den Abschnitt **«Rollen»** mit einer Zeile je Rolle und ihren Erlaubnissen je Tabelle. Nennt eine Rolle eine Tabelle, die es nicht gibt, oder eine unbekannte Operation, gilt die ganze Rolle als nicht gesetzt; die Übersicht nennt jeden ihrer Fehler unter den Fehlerlagen.

### Welche Rolle gilt

Unter `users` ordnet der Steckbrief Anmeldenamen eine Rolle zu, und `defaultRole` nennt die **Vorgabe-Rolle** für alle übrigen. Maßgeblich ist der Anmeldename, unter dem Sie am Betriebssystem angemeldet sind, derselbe, den die Änderungsbelege als Benutzer nennen. Er wird Zeichen für Zeichen verglichen: `MStumm` und `mstumm` sind zwei Namen. Eine Pflege-Oberfläche gibt es nicht; die Zuordnung wird von Hand im Steckbrief gepflegt wie die Definition.

Es gilt die erste zutreffende Regel:

1. Ohne Rollen ist alles erlaubt.
2. Steht Ihr Anmeldename unter `users`, gilt die ihm zugeordnete Rolle.
3. Sonst gilt die Vorgabe-Rolle.
4. Ohne Vorgabe-Rolle ist alles erlaubt.

Welche Rolle für Sie gilt, zeigt die Übersicht in der Zeile **«Eigene Rolle»**, mit dem Anmeldenamen wörtlich: die zugeordnete Rolle, die Vorgabe-Rolle oder «alles erlaubt (keine Zuordnung)». Wer eine Zuordnung einträgt, übernimmt den Namen am sichersten von dort. Nennt `users` oder `defaultRole` eine Rolle, die es nicht gibt, gilt diese Angabe als nicht gesetzt und wird ebenfalls gemeldet.

### Geprüft beim Schreiben

Jede Änderung an Datensätzen läuft durch den Weg, den der Abschnitt «Speichern durch die Anwendung» beschreibt, und dort prüft die Anwendung zuerst die Rolle, je Datensatz mit Tabelle und Operation. Fehlt die Erlaubnis, wird der ganze Vorgang abgewiesen, und die Meldung nennt Rolle, Tabelle und Handgriff. Auch das Beginnen eines neuen Datensatzes verlangt `create`: Ohne diese Erlaubnis weist die Anwendung die Neuanlage ab, etwa beim Kommando «Neuer Datensatz in der aktiven Tabelle», und die Statuszeile nennt den Grund. Lassen sich die Berechtigungen nicht feststellen, weil die Tabellen des Bereichs noch nicht vollständig eingelesen sind oder der Steckbrief nicht lesbar ist, wird ebenfalls nichts geschrieben, und die Meldung bittet, es gleich noch einmal zu versuchen. Dieselbe Prüfung gilt für die Datenbank-Befehle eines Workflows, die mit Ihren Rechten schreiben (Seite [Workflows](workflows.md), Abschnitt «Datenbank-Befehle»).

### Geprüft beim Speichern der Definition

Die Definition ist der Behälter `db-table` einer Tabellen-Datei und der Steckbrief `db-database`. Ändert das Speichern einer Datei ihre Definition, verlangt die Anwendung `define`: an dieser Tabelle für eine Tabellen-Datei, an allen Tabellen für den Steckbrief. Das gilt beim Speichern im Editor, bei **«Speichern unter…»** auf eine bestehende oder eine neue Datei und beim bereichsweiten Ersetzen. Fehlt die Erlaubnis, wird nichts geschrieben. Beim Speichern erscheint der Fehler-Dialog **«Schreibfehler»** mit einem Satz, der Rolle und Tabelle nennt, und der Text bleibt ungespeichert im Editor; das bereichsweite Ersetzen führt die Datei im Bericht unter **«Nicht ersetzt»**. Dieselbe Erlaubnis verlangt jeder Handgriff im Abschnitt «Felder» der Übersicht (Abschnitt «Felder nachträglich ändern»).

Dasselbe Recht verlangt die Anwendung, bevor sie eine Tabellen-Datei oder den Steckbrief entfernt, verschiebt oder umbenennt, auf jedem Weg im Programm, etwa im Bereichs-Panel oder über einen Workflow: an dieser Tabelle für eine Tabellen-Datei, an allen Tabellen für den Steckbrief. Fehlt es, bleibt die Datei unverändert, und eine Meldung nennt den Grund.

Auch eine **neue** Datei, die eine Tabellen-Definition oder einen Steckbrief trägt, entsteht nur mit `define`: beim **Kopieren** im Bereichs-Panel, beim Ablegen einer Datei im Editor, bei **«Neue Datei aus Vorlage…»** und beim Journal-Eintrag aus einer Vorlage. Fehlt das Recht, entsteht keine Datei, beim Ablegen auch kein Verweis im Dokument, und die Meldung nennt Rolle und Tabelle.

Frei bleibt, was die Definition nicht berührt: der Datensatz-Block und der übrige Text der Datei, ebenso Masken- und Abfrage-Dateien. Eine andere Einrückung oder eine andere Reihenfolge der Angaben zählt nicht als Änderung, die Reihenfolge der Felder dagegen schon, weil sie die Spalten bestimmt. Den Hochwasserstand `lastId` schreibt die Anwendung selbst fort; er zählt nie als Änderung. Die Liste der Schema-Schritte `schemaSteps` zählt dagegen mit, wenn sie von Hand geändert wird.

### In Masken und Übersicht

Die Masken bieten nur an, was Ihre Rolle erlaubt; wer eine Maske gestaltet, schreibt dafür nichts in sie hinein.

- In der **Einzel-Maske** fehlt ohne `update` die Aktion «Bearbeiten», die Felder bleiben lesend, und ein Satz nennt die Rolle, die Datensätze dieser Tabelle nicht ändern darf. Ohne `delete` fehlt «Löschen».
- Ohne `create` fehlt die Schaltfläche **«Neuer Datensatz»** unter der Tabelle und in der Zeile der Tabelle in der Übersicht.
- Eine **Listen-Maske** und ein Positions-Bereich bieten nur die Handgriffe an, die `allow` und die Rolle gemeinsam erlauben. Erlaubt `allow` das Ändern und die Rolle nicht, nennt ein Tooltip der Zeile die Rolle; eine Zeile, der kein Handgriff bleibt, erscheint gedämpft.
- Die **Übersicht** nennt unter jeder Tabelle die Erlaubnisse Ihrer Rolle, etwa «Erlaubnisse: anlegen, ändern», sofern der Steckbrief Rollen trägt.

Die Masken zeigen, entschieden wird beim Schreiben: Wer einen Handgriff auf anderem Weg auslöst, wird an der Prüfung oben abgewiesen.

### Sich nicht selbst aussperren

Wer den Steckbrief so ändert, dass die eigene Rolle nicht an allen Tabellen `define` hat, kann ihn danach in der Anwendung nicht mehr ändern, auch nicht zurück. Das ist die beabsichtigte Trennung, trifft aber im Einbenutzer-Betrieb Sie selbst. Drei Wege führen zurück: Sie öffnen die Datei des Steckbriefs mit einem anderen Editor und entfernen oder berichtigen dort die Rollen-Angaben. Sie schalten die Erweiterung «Datenbank» ab, berichtigen den Steckbrief in der Anwendung und schalten sie wieder ein; abgeschaltet prüft das Speichern keine Rolle (Abschnitt «Die Datenbank abschalten»). Oder Sie ordnen, bevor Sie Rollen einschränken, Ihren eigenen Anmeldenamen unter `users` einer Rolle mit `define` an allen Tabellen zu, etwa einer Rolle mit `all`.

### Mehrere Steckbriefe

Eine Datenbank hat genau einen Steckbrief. Liegen im Bereich mehrere Dateien mit dem Behälter `db-database`, etwa nach dem Kopieren eines Steckbriefs, lässt sich nicht bestimmen, welche Rollen gelten. Die Anwendung weist dann jede Änderung ab, die eine Berechtigung verlangt: Datensätze anlegen, ändern und löschen, eine geänderte Definition speichern und eine Tabellen-Datei oder einen Steckbrief entfernen. Lesen und Suchen bleiben möglich. Die Übersicht der Datenbank nennt unter den Fehlerlagen alle Steckbriefe mit ihren Dateien und den Weg heraus, und die Zeile «Eigene Rolle» fehlt, solange es mehr als einen gibt. Auch die Maske eines Datensatzes und die Listen-Maske nennen diesen Grund und den Weg heraus.

Zur Auflösung entfernen Sie die überzähligen Steckbriefe, bis genau einer bleibt; dessen Rollen gelten dann sofort wieder, ohne Neustart. Einen von mehreren Steckbriefen entfernen, verschieben oder umbenennen lässt die Anwendung nur zu, wenn Ihre Rolle in jedem von ihnen `define` an allen Tabellen hat. Fehlt das Recht in einem davon, nennt die Meldung die Rolle, das Recht und die Tabelle, und der überzählige Steckbrief lässt sich nur außerhalb der Anwendung entfernen, etwa im Dateimanager.

### Weitergabe und Anmeldenamen in der Datei

Die Rollen sind Teil der Definition und reisen mit dem Steckbrief. Die Zuordnung unter `users` steht in derselben Datei: Die Anmeldenamen sind dort für jeden lesbar, der die Datei öffnen kann, und eine Kopie des Ordners nimmt sie mit. Die Weitergabe als Paket lässt die Zuordnung aus und gibt nur Rollen und Vorgabe-Rolle mit (Abschnitt «Datenbank weitergeben»); wer stattdessen den Bereichs-Ordner kopiert, entfernt die Zuordnung vorher, wenn sie nicht mitgehen soll. Beim Empfänger einer Kopie trifft eine Zuordnung nur, wenn sein Anmeldename wörtlich übereinstimmt; sonst gilt für ihn die Vorgabe-Rolle oder, ohne sie, alles erlaubt.

## Konsistenz-Prüfung

Beim Speichern durch die Anwendung wird jede Änderung geprüft. Was auf anderem Weg in die Dateien kommt, etwa von Hand im Editor, prüft dabei niemand, und manche Regeln wirken beim Lesen gar nicht. Die **Konsistenz-Prüfung** sieht deshalb den ganzen Bestand durch und sagt, wo er den Regeln der Datenbank widerspricht. Eine Karteikarte prüft die Anwendung auch beim Speichern im Editor, weist dort aber nichts ab, sondern meldet nur (Abschnitt «Kartei-Form»).

Sie steht in der Übersicht der Datenbank: **«Konsistenz prüfen»** im Kopf prüft alle Tabellen, **«Prüfen»** in der Zeile einer Tabelle nur diese. Alle Tabellen prüft auch das Kommando **«Konsistenz der Datenbank prüfen»** in der Kommando-Palette; es öffnet dazu die Übersicht. Ein Workflow prüft mit `db-check` auf demselben Weg und meldet das Ergebnis als Hinweis (Seite [Workflows](workflows.md), Abschnitt «Datenbank-Befehle»).

Das Ergebnis steht im Abschnitt **«Konsistenz-Prüfung»** der Übersicht: die Dauer, je Tabelle die Zahl ihrer Datensätze und Befunde und darunter die Befunde mit Tabelle, Datensatz, Feld und einem Satz im Klartext. Ein Klick auf den Datensatz öffnet seine Maske. Die Liste zeigt höchstens die ersten 500 Befunde und sagt dann, wie viele es insgesamt sind.

Gefunden werden:

- ein fachlicher Schlüssel, der mehrfach vergeben ist, mit einem Befund je beteiligtem Datensatz, und eine Kennung, die mehr als einmal in der Tabelle steht;
- ein Verweis, der keinen Datensatz trifft, der mehrere trifft oder der über einen Schlüssel-Wert auf eine Tabelle mit mehrteiligem Schlüssel zeigt, und eine Verweis-Spalte, deren Ziel-Tabelle fehlt oder nicht angegeben ist;
- ein Wert, der nicht zu seinem Typ passt, eine Feld-Regel verletzt oder als Pflichtwert fehlt, und ein Datensatz, der eine Regel unter `checks` verletzt;
- ein Datensatz mit mehr oder weniger Zellen, als die Tabelle Felder hat;
- in einer Masken-Datei ein unbekanntes Feld, auch in einem Ausdruck eines Wert-Platzhalters oder einer Bedingung, ein unbekannter Platzhalter, ein ungültiger Ausdruck eines Wert-Platzhalters, ein Marker eines bedingten Bereichs ohne Gegenstück, eine ungültige Bedingung oder eine unbekannte Tabelle, und in einer Tabellen-Definition eine Angabe `form`, die keine Masken-Datei dieser Tabelle nennt;
- in einer Masken-Datei außerdem ein Pfad, der kein Verweis-Feld oder kein Feld der Ziel-Tabelle nennt, und ein Positions-Bereich, dessen Abfrage-Datei fehlt oder nicht `editable: true` trägt, dessen Positionen kein oder kein eindeutiges Verweis-Feld auf die Tabelle der Maske haben oder dessen Abfrage sich nicht um die Beziehung ergänzen lässt;
- in einer Abfrage-Datei eine unbrauchbare Angabe im Behälter `db-query`, ein unbekannter Handgriff in `allow` und eine Angabe `form`, die keine Masken-Datei der Datenbank nennt; ein solcher Befund nennt in der Spalte «Quelle» die Datei statt einer Tabelle;
- in einer Abfrage über Datensätze, ob in einer Abfrage-Datei, einer Listen-Maske oder einem Abfrage-Block eines gewöhnlichen Dokuments, ein Feld-Name, den keine Tabelle der Abfrage kennt, mit Datei und Zeile, und in einer Sicht einer Kartei-Tabelle ebenso ein unbekanntes `this.<Name>`; an dieser Stelle bliebe der Wert leer, und gesucht wird nur bei der Prüfung aller Tabellen;
- bei der Prüfung aller Tabellen im Steckbrief eine unbrauchbare Angabe unter `roles`, `defaultRole` oder `users`, etwa eine Rolle mit unbekannter Tabelle oder Operation oder eine Zuordnung auf eine Rolle, die es nicht gibt; den Grund nennt die Übersicht unter den Fehlerlagen;
- in einer Tabelle in Kartei-Form ein Datensatz-Block, ein Dokument im Ordner ohne oder mit unbrauchbarer Kennung, ein Dokument, dessen Dateikopf sich nicht lesen lässt und das deshalb in der Tabelle fehlt, ein Feld eines Eigenschafts-Profils, dessen Typ von der Spalte abweicht, und eine zweite Kartei-Tabelle im selben Ordner; die Karteikarten selbst prüft sie wie Datensätze (Abschnitt «Kartei-Form»);
- in einer Tabelle in Tabellen-Form ein Dokument in ihrem Ordner, das eine Kennung trägt, als zurückgebliebene Karteikarte, sofern im Ordner keine Kartei-Tabelle liegt; es gilt nicht als Datensatz, und der Befund nennt die beiden Wege, die Lage aufzulösen;
- ein Wert in einem Feld namens `db-record`, dessen Name für die Kennung der Karteikarte reserviert ist, mit dem Namen der Datei;
- eine Datei, die nur wie eine Folge-Datei der Tabelle heißt und deshalb ausgelassen wird, mit ihrem Namen, auch neben einer Tabelle, die nicht aufgeteilt ist;
- als Hinweis eine Tabelle, die Datensätze trägt, aber keinen oder einen zu niedrigen Hochwasserstand `lastId`; die nächste Neuanlage zieht dann über die höchste vorhandene Kennung und hebt ihn an;
- eine Tabelle, deren Definition sich nicht lesen lässt; ihre Datensätze bleiben dann ungeprüft, und die Prüfung geht bei den übrigen Tabellen weiter.

**Die Prüfung ändert nichts.** Sie liest nur, und eine Funktion, die Befunde von selbst aufräumt, gibt es bewusst nicht: Welcher von zwei Datensätzen mit demselben Schlüssel der richtige ist, entscheiden Sie in der Maske. Das Ergebnis bleibt stehen, solange die Übersicht offen ist; nach einer Berichtigung prüfen Sie erneut.

Die Prüfung ist schnell: Bei einigen tausend Datensätzen dauert sie einige Dutzend Millisekunden. Ist der Index des Bereichs noch im Aufbau, sagt sie das und bittet, es gleich noch einmal zu versuchen.

## Verwendungsnachweis

Der **Verwendungsnachweis** sagt, wer eine Tabelle, einen Datensatz oder ein Feld benutzt. Gelesen wird erst, wenn Sie danach fragen, und geändert wird nichts.

**Für eine Tabelle** steht in ihrer Zeile der Übersicht die Aktion **«Verwendung»**. Sie nennt unter «Verwendet von» die Tabellen, die mit einer Verweis-Spalte auf diese Tabelle zeigen, je mit den Namen dieser Spalten, und die Masken-Dateien der Tabelle. Benutzt sie niemand, steht dort «Nicht verwendet».

**Für einen Datensatz** steht im Kopf seiner Maske, solange sie liest, die Aktion **«Verwendet von»**. Sie listet die Datensätze, die auf ihn verweisen, je mit Tabelle, Feld, Anzeige-Form und Kennung; ein Klick öffnet die Maske des verweisenden Datensatzes, und «Zurück» führt zum gezeigten Datensatz zurück. Bei einer Neuanlage fehlt die Aktion, weil auf einen noch nicht gespeicherten Datensatz niemand verweisen kann.

**Die Liste am Datensatz ist die Vorschau des Lösch-Schutzes.** Sie sucht genau so wie die Prüfung beim Löschen, auch über die Kurzform der Kennung, über den Wert eines einteiligen Schlüssels und in den Folge-Dateien einer Tabelle. Steht ein Datensatz darin, lässt sich der gezeigte nicht löschen. Ein Datensatz, der auf sich selbst verweist, erscheint nicht, weil er sein eigenes Löschen nicht verhindert. Wie beim Lösch-Schutz zählt allein die Verweis-Spalte; ein Verweis im Fließtext, etwa `[[Kunden#^r-00001]]`, ist keine Verwendung.

**Für ein Feld** nennt die Vorschau von «Umbenennen» und «Löschen» im Abschnitt «Felder» jede Stelle, die es nennt: die Angaben der eigenen Definition, die Verweis-Spalten anderer Tabellen, die über einen Schlüssel aus diesem Feld auf die Tabelle zeigen, Masken mit Zeile, Listen-Masken, Abfrage-Dateien, Abfrage-Blöcke in gewöhnlichen Dokumenten, `this.<Name>` in einer Sicht einer Kartei-Tabelle und Workflow-Dateien, deren Befehls-Zeilen das Feld nennen (Feld-Wert-Paare der Datensatz-Befehle und die Platzhalter `{{record:…}}` und `{{db:…}}`). Ein gleichnamiges Feld einer anderen Tabelle zählt nicht, ebenso wenig freier Text. Abfragen über Dateien im Ordner einer Kartei-Tabelle nennt sie als mögliche Fundstellen (Abschnitt «Felder nachträglich ändern»).

## Auffindbarkeit: Suche und Verweise

Die Suche über den **Bereich** findet Datensätze als eigene Treffer. Im Panel «Suchergebnisse» steht hinter den Gruppen der Dokumente je Tabelle eine eigene Gruppe mit dem Namen der Tabelle und dem Zusatz «Datensätze». Jede Zeile nennt den Datensatz mit seiner Anzeige-Form und das Feld, in dem der Suchbegriff steht, und zeigt dessen Wert mit markiertem Fund. Ein Klick öffnet den Datensatz in der Standard-Maske seiner Tabelle, bei einer Tabelle in Kartei-Form das Dokument der Karteikarte. Durchsucht werden die Feld-Werte aller Dateien einer Tabelle, auch ihrer Folge-Dateien, und bei einer geöffneten Tabelle ihr noch nicht gespeicherter Stand. Die Zahl über der Liste zählt Dokument- und Datensatz-Treffer zusammen. Ist die Ersetzen-Zeile geöffnet, entfallen die Datensatz-Gruppen, weil das Ersetzen über den Bereich nicht in Datensätze schreibt.

Der Datensatz-Block selbst liegt dagegen nicht im Volltext-Suchraum: Ein Suchbegriff, der nur in den Datensätzen einer Tabellen-Datei steht, liefert keinen Treffer bei diesem Dokument, sondern allein die Datensatz-Treffer. Der erklärende Text über dem Datenblock bleibt als Dokument durchsuchbar, und ein Treffer dahinter führt weiterhin an die richtige Stelle. Der Grund liegt nicht in der Tabelle, sondern im Bereich: Der Suchraum hält die Texte aller Markdown-Dateien im Speicher und trägt dafür eine Obergrenze über den **ganzen** Bereich. Schon ein paar Tabellen mit einigen Megabyte reißen sie, und von da an liest jede Suche wieder von der Platte, auch die über jedes gewöhnliche Dokument. Die Datensätze im Suchraum kosteten also nicht sich selbst, sondern den ganzen Bereich seine Geschwindigkeit.

Daneben führen drei Wege zu Datensätzen:

- **Im geöffneten Dokument suchen.** Wer die Tabellen-Datei vor sich hat und darin sucht (Standard `Strg+F`), sucht im Text vor sich und findet seine Datensätze unverändert. Die Grenze oben betrifft allein die Suche über den Bereich.
- **Eine Datensatz-Abfrage stellen.** Ein Block `perspective-query` mit `LIST RECORDS` oder `TABLE RECORDS` findet Datensätze nach ihren Feldern, etwa alle Bücher eines Autors; die Seite [Perspective-Abfrage](frontmatter-query.md) beschreibt sie. Eine Abfrage, die man öfter braucht, lässt sich als Abfrage-Datei ablegen (Abschnitt «Abfrage-Dateien»).
- **Gezielt auf einen Datensatz verweisen**, wie im nächsten Abschnitt beschrieben.

### Verweis auf einen einzelnen Datensatz

Ein Verweis nennt die Tabelle und die interne Kennung, geschrieben wie ein Block-Anker:

```markdown
[[Personen#^r-00042]]
```

**Zwei weitere Schreibweisen** gelten ebenso: die Kurzform der Kennung, `[[Personen#^r-42]]`, und die Anzeige-Form des Datensatzes, `[[Personen#^Anna Muster]]`. Eine Anzeige-Form im Verweis besteht aus Buchstaben, Ziffern, Leerzeichen und den Zeichen Unterstrich, Bindestrich, Punkt, Apostroph, Komma und runde Klammern; mit einem anderen Zeichen, etwa `&`, löst sie nicht auf. Verglichen wird ohne führende und folgende Leerzeichen, aber mit Rücksicht auf Groß- und Kleinschreibung. Die Anwendung schreibt den Verweis nicht um: Gespeichert wird, was geschrieben steht.

**Aufgelöst wird in einer festen Reihenfolge.** Trägt die Tabellen-Datei einen Block-Anker mit genau diesem Namen, gilt der Verweis ihm, und der Linter weist darauf hin, dass der Block-Anker einen Datensatz verdeckt; ebenso führt der Klick zu einer Überschrift gleichen Namens. Sonst gilt zuerst die Kennung, lang oder kurz, danach die Anzeige-Form. Tragen mehrere Datensätze dieselbe Anzeige-Form, gilt der Verweis trotzdem, der Linter markiert ihn als mehrdeutigen Datensatz-Namen, und der Klick öffnet die Tabellen-Datei; eindeutig wird er über die Kennung.

**Die Vorschlagsliste hilft beim Schreiben.** Nach `[[Tabelle#^` bietet sie hinter den Block-Ankern der Datei die Datensätze der Tabelle an, je mit ihrer Anzeige-Form und dem Zusatz «Datensatz», zusammen höchstens 30 Einträge. Tippen grenzt die Liste über Anzeige-Form und Kennung ein, und die Auswahl schreibt die lange Kennung, etwa `[[Personen#^r-00042]]`.

Der Verweis **gilt**, wenn die genannte Tabelle diesen Datensatz führt, und er ist gebrochen, wenn sie ihn nicht führt. Er verhält sich damit wie jeder andere Verweis der Anwendung. Er gilt auch dann, wenn der Datensatz nicht in der ersten Datei der Tabelle steht, sondern in einer ihrer Folge-Dateien: Für den Schreibenden ist die Tabelle eine, und ihre Verteilung auf Dateien geht ihn nichts an.

Geprüft wird gegen den **gespeicherten** Stand der Tabelle, wie bei jedem anderen Anker auch. Ein Verweis auf einen Datensatz, der eben angelegt und noch nicht gespeichert wurde, gilt deshalb noch nicht, und eine geänderte Anzeige-Form löst erst nach dem Speichern auf.

Ob ein Verweis gilt, zeigt der [Markdown-Linter](tools.md): Ein gebrochenes Ziel bekommt im Editor, also in der Quellcode-, der geteilten und der Live-Ansicht, eine gewellte Unterstreichung. Die reine Lese-Ansicht stellt Gültigkeit nicht dar; dort sehen gültige und gebrochene Verweise gleich aus.

**Ein Klick öffnet die Maske des Datensatzes**, in der Standard-Maske seiner Tabelle. Bei einer Tabelle in Kartei-Form öffnet er stattdessen das Dokument der Karteikarte (Abschnitt «Kartei-Form»). Zur Zeile in der Tabellen-Datei führt der Handgriff **«Im Tabellen-Dokument zeigen»** im Kopf der Maske (Abschnitt «Lesen und bearbeiten»). Trifft ein Verweis keinen Datensatz eindeutig, öffnet der Klick die Tabellen-Datei. Außerhalb eines geöffneten Bereichs öffnet der Klick die Tabellen-Datei und bringt die Zeile des Datensatzes in den Blick. Im Ergebnis einer Datensatz-Abfrage öffnet ein Klick auf einen Datensatz ebenso dessen Maske.

**Ein Verweis im Text hält den Datensatz nicht fest.** Wird der Datensatz gelöscht, bricht der Verweis wie jeder andere Verweis der Anwendung, und der Linter zeigt es. Den Lösch-Schutz trägt allein die Verweis-Spalte (Abschnitt «Verwendungsnachweis»).

## Abfrage-Dateien

Eine Abfrage, die man öfter braucht, bekommt ein eigenes Dokument: Trägt es im Frontmatter die Marke `db-query` und im Text genau einen Abfrage-Block, ist es eine **Abfrage-Datei**. Der übrige Text beschreibt die Abfrage und erscheint wie in jedem Dokument.

````markdown
---
db-query:
mindestseiten: 500
---

# Dicke Bücher

Bücher mit mehr als `mindestseiten` Seiten, die dicksten zuerst.

```perspective-query
TABLE RECORDS autor, seiten FROM "Bücher" WHERE seiten > this.mindestseiten SORT seiten DESC
```
````

- **Die Marke genügt.** Erkannt wird die Datei an der Marke allein, `db-query:` ohne Wert genügt; ihre Tabelle nennt die Abfrage selbst in `FROM`. Die Abfrage darf jede Ebene ansprechen, Dateien ebenso wie Datensätze. Mit den Angaben `editable`, `form` und `allow` im Behälter wird die Datei zur Listen-Maske, die der nächste Abschnitt beschreibt.
- **Öffnen und Einbetten.** Geöffnet zeigt die Datei ihr Ergebnis wie jedes Dokument mit einem Abfrage-Block. Ein anderes Dokument bettet sie mit `![[Dicke Bücher]]` ein und zeigt dasselbe Ergebnis, denn `this.` meint dabei die Abfrage-Datei und nicht das einbettende Dokument. Eine Abfrage, die Werte des einbettenden Dokuments liest, gibt es deshalb nicht.
- **Anlegen.** Ein eigenes Kommando gibt es dafür nicht: Eine Abfrage-Datei entsteht von Hand oder aus einer eigenen [Vorlage](templates.md).
- **Ohne die Marke** bleibt ein Dokument mit Abfrage-Block eine Abfrage im Fließtext und erscheint nicht in der Übersicht.
- **In der Übersicht** der Datenbank steht jede Abfrage-Datei im Abschnitt «Abfragen» (Abschnitt «Der Bereich als Datenbank»); keinen oder mehrere Abfrage-Blöcke meldet sie unter den Fehlerlagen (Abschnitt «Fehlerhafte Angaben»).

**Zwei Bedeutungen von `editable`.** In der Definition einer Tabelle, im Behälter `db-table`, ist `editable` eine Bedingung, die für jeden Datensatz einzeln sagt, ob er noch bearbeitet werden darf (Abschnitt «Bedingte Bearbeitbarkeit»). Im Behälter `db-query` einer Abfrage-Datei ist `editable` ein Ja oder Nein und macht die Datei zur Listen-Maske. Beide wirken zusammen: Eine Listen-Maske bietet die Bearbeitung nur für die Zeilen an, deren Datensatz die Bedingung seiner Tabelle erfüllt.

## Listen-Maske

Eine Abfrage-Datei wird zur **Listen-Maske**, wenn ihr Behälter `db-query` die Angabe `editable: true` trägt. Sie zeigt ihre Datensätze dann als Gitter, in dem sich Zeilen öffnen, ändern, anlegen und löschen lassen; der übrige Text der Datei beschreibt die Liste wie bei jeder Abfrage-Datei.

````markdown
---
db-query:
  editable: true
  form: Ausleihen Form
  allow: [create, update, delete]
---

# Offene Ausleihen

```perspective-query
TABLE RECORDS buch, leser, ausgeliehen, frist FROM "Ausleihen" WHERE NOT erledigt SORT frist
```
````

| Angabe | Bedeutung |
| --- | --- |
| `editable` | `true` macht die Abfrage-Datei zur Listen-Maske. Ohne die Angabe oder mit `false` bleibt sie eine gewöhnliche Abfrage-Datei |
| `form` | der Name der Masken-Datei ohne Endung, die ein Klick auf eine Zeile öffnet. Ohne die Angabe gilt die Standard-Maske der Tabelle |
| `allow` | die erlaubten Handgriffe als Liste aus `create` (anlegen), `update` (ändern) und `delete` (löschen). Ohne die Angabe gilt allein `update`, eine leere Liste erlaubt keinen |

`form` und `allow` wirken nur zusammen mit `editable: true`.

### Ansehen und öffnen

In jeder Ansicht, die das Ergebnis zeigt, also in der Lese-, der geteilten und der Live-Ansicht, steht das Gitter an der Stelle der Ergebnis-Tabelle: dieselben Spalten, vorn die Spalte «Datensatz», darüber eine Zähl-Zeile wie «Zeilen 1 bis 50 von 120». Eine Seite zeigt fest 50 Zeilen; bei mehr Zeilen blättern **«Vor»** und **«Zurück»**.

Ein Klick auf eine Zeile öffnet ihren Datensatz in der Maske, die `form` nennt, sonst in der Standard-Maske seiner Tabelle. Nennt `form` eine Masken-Datei, die es nicht gibt oder die zu einer anderen Tabelle gehört, öffnet der Klick ebenfalls die Standard-Maske, und in der Übersicht steht ein Hinweis unter den Fehlerlagen der Abfrage-Datei. In einer Zeile, die sich bearbeiten lässt, öffnet der einfache Klick auf eine bearbeitbare Zelle die Maske nicht, weil dort der Doppelklick die Bearbeitung beginnt; die Maske öffnen dann die Spalte «Datensatz» und die lesenden Zellen. Trägt die Abfrage `WITHOUT ID`, fehlt die Spalte «Datensatz», und in einer solchen Zeile öffnet nur eine lesende Zelle die Maske. Ein Verweis in einer Zelle öffnet wie überall die Maske seines Ziels, bei einer Karteikarte deren Dokument.

**Das Ansehen sperrt nichts.** Eine Liste mit hunderten Datensätzen sperrte sonst mit jedem Blick alle; gesperrt wird erst die Zeile, deren Bearbeitung beginnt.

Eine Listen-Maske liest genau eine Tabelle. Bearbeitbar sind allein die Spalten, die genau ein Feld dieser Tabelle nennen; eine gerechnete Spalte, ein Pfad über ein Verweis-Feld und `record.id` bleiben lesend. Lesend bleibt die ganze Liste, wenn sie gruppiert ist oder mit `DISPLAY` eine Darstellungsform wählt: Ein Satz sagt das, und darunter steht die Ausgabe wie in jeder Abfrage. Eine Abfrage über Dateien, Blöcke oder Aufgaben statt über Datensätze und eine Abfrage, deren Treffer aus mehreren Tabellen stammen, zeigen die gewöhnliche Ergebnis-Tabelle.

### Zeilen bearbeiten

Erlaubt `allow` das Ändern, trägt das Gitter am Zeilen-Ende die Spalte **«Aktionen»**. **«Bearbeiten»** dort oder ein Doppelklick in die Zeile beginnt die Bearbeitung: Die Anwendung sperrt den Datensatz, liest seinen frischen Stand aus der Datei und macht aus den bearbeitbaren Zellen Eingaben in der Form ihres Typs, wie in der Maske. **«Speichern»** oder die Eingabetaste schreibt, in einem mehrzeiligen Feld macht Umschalt+Eingabetaste einen Zeilenumbruch; **«Abbrechen»** oder die Escape-Taste verwirft. Wer die Zeile nur verlässt, speichert nicht. Geschrieben wird über denselben Weg wie in der Maske, mit allen Regeln der Tabelle.

Bearbeitet wird eine Zeile zur Zeit: Solange sie offen ist, sind das Blättern und die Handgriffe der übrigen Zeilen gesperrt. Wird das Dokument geschlossen, die Ansicht gewechselt oder ein anderes geöffnetes Dokument gezeigt, endet die Bearbeitung ohne Speichern, und die Sperre wird frei.

Weist die Anwendung die Änderung ab, bleibt die Zeile in Bearbeitung. Betrifft die Meldung ein Feld, steht sie an seiner Zelle; eine Regel über mehrere Felder steht in der Spalte «Aktionen». Hat jemand den Datensatz geändert, seit die Zeile ihn gelesen hat, erscheint unter der Zeile derselbe Block wie in der Maske, mit **«Neu laden»** und **«Trotzdem speichern»**. Hält eine andere Stelle den Datensatz gesperrt, erscheint unter der Zeile der Bescheid aus dem Abschnitt «Sperren». Haben Sie nichts geändert, gibt es nichts zu speichern, und die Zeile kehrt ins Lesen zurück.

Ob ein Datensatz geändert werden darf, sagt die Angabe `editable` seiner Tabelle **je Zeile**: Eine Zeile, deren Datensatz nach dieser Bedingung nicht änderbar ist, erscheint gedämpft, ohne «Bearbeiten» und ohne «Löschen», und ein Tooltip nennt den Grund.

### Anlegen und löschen

Mit `create` in `allow` steht neben der Zähl-Zeile die Schaltfläche **«Neue Zeile»**. Sie setzt oben auf die gezeigte Seite eine leere Zeile, die in der Spalte «Datensatz» «Neu» zeigt, und beginnt dort die Bearbeitung. Der neue Datensatz bekommt seine Kennung wie in der Maske schon jetzt; in die Datei kommt er erst mit **«Speichern»**, und danach steht er dort, wo die Sortierung der Abfrage ihn einordnet, unter Umständen auf einer anderen Seite. **«Abbrechen»** entfernt die Zeile wieder.

Über einer Kartei-Tabelle legt «Neue Zeile» eine Karteikarte an. Was Sie in der Spalte des Schlüssels eintragen, wird zugleich der Name ihrer Datei. Datei und Kennung entstehen erst mit «Speichern», und «Abbrechen» hinterlässt beides nicht. Bleibt der Schlüssel leer, ist er schon vergeben, taugt er nicht als Dateiname oder liegt unter dem Namen schon eine Datei, wird nichts angelegt; die Meldung steht an der Zeile, und Ihre Eingaben bleiben stehen. Hat die Tabelle keinen einteiligen Schlüssel oder ist er keine bearbeitbare Spalte der Liste, erscheint keine neue Zeile, und die Statuszeile verweist auf «Neue Karteikarte» in der Übersicht. Im Positions-Bereich einer Maske gilt dasselbe; ob der Name frei und zulässig ist, prüft die Anwendung dort beim Speichern der Maske.

Mit `delete` in `allow` trägt jede änderbare Zeile **«Löschen»**. Die Anwendung sperrt den Datensatz und fragt unter der Zeile zurück wie die Maske: **«Ja, löschen»** löscht, und die Liste zeigt danach den Bestand ohne ihn; **«Nein»** lässt alles stehen. Ein Datensatz, auf den noch eine Verweis-Spalte zeigt, lässt sich auch hier nicht löschen: Die Meldung steht unter der Zeile, und die Zeile bleibt.

Ohne `update` fehlen «Bearbeiten» und der Doppelklick, und ein Klick auf jede Zelle öffnet die Maske; «Neue Zeile» und «Löschen» bleiben, soweit `allow` sie erlaubt.

## Positionen in der Maske

Eine Maske kann neben den Feldern ihres Datensatzes die Datensätze einer anderen Tabelle zeigen, die auf ihn verweisen, etwa zu einer Rechnung ihre Positionen oder zu einem Buch seine Ausleihen. Dafür steht in der Masken-Datei der Platzhalter `{{list:<Abfrage-Datei>}}` allein auf seiner Zeile, mit dem Namen einer Listen-Maske ohne Endung:

```markdown
**Titel:** {{field:titel}}

## Ausleihen

{{list:Offene Ausleihen}}
```

Der **Positions-Bereich** zeigt das Gitter dieser Listen-Maske, eingeschränkt auf die Datensätze, deren Verweis-Feld auf den gezeigten Datensatz zeigt. Die Anwendung ergänzt die Abfrage dazu um diese Bedingung; Spalten, Sortierung und übrige Bedingungen der Abfrage-Datei gelten weiter. Hat die Tabelle der Positionen genau ein Verweis-Feld auf die Tabelle der Maske, ist es gemeint; hat sie mehrere, nennt `{{list:<Abfrage-Datei> BY <Verweis-Feld>}}` das gemeinte. Mitten in einer Textzeile bleibt der Platzhalter Text und wird gemeldet.

**Im Lesen der Maske ist der Bereich lesend:** Ein Klick auf eine Zeile öffnet die Position in ihrer Maske. **Im Bearbeiten** bietet der Bereich die Handgriffe, die `allow` der Abfrage-Datei erlaubt, wie die eigenständige Liste. Eine gespeicherte Zeile wird aber nur **vorgemerkt**: Sie zeigt ihren neuen Stand, ein Tooltip sagt «Vorgemerkt; wird mit der Maske gespeichert.», und ihre Sperre bleibt bestehen; eine zum Löschen vorgemerkte Zeile bleibt gekennzeichnet stehen. Eine neue Position bekommt den Verweis auf den gezeigten Datensatz ohne Eingabe, auch wenn dieser selbst gerade neu angelegt wird.

**Gespeichert wird mit der Maske, ganz oder gar nicht.** **«Speichern»** der Maske schreibt den Kopf und alle vorgemerkten Positionen in einem Vorgang. Ist eine Zeile des Bereichs noch in Bearbeitung, wird sie zuerst vorgemerkt; wird sie dabei abgewiesen, speichert die Maske nicht und sagt das. Weist die Anwendung den Vorgang ab, wird nichts geschrieben, und alles bleibt stehen; die Meldung zu einer Position steht im Kopf der Maske und beginnt mit «Position» und ihrer Nummer unter den vorgemerkten Zeilen. Nach dem Speichern sind alle Sperren frei.

**«Verwerfen»** verwirft Kopf und Positionen zusammen und gibt alle Sperren frei. Eine vorgemerkte neue Zeile lässt sich erneut bearbeiten, aber nicht einzeln zurücknehmen; zurück geht sie allein mit «Verwerfen». Vorgemerkte Positionen zählen als ungespeicherte Bearbeitung: Vor einem Wechsel zu einem anderen Datensatz fragt die Maske zurück.

Lässt sich der Bereich nicht aufbauen, steht an seiner Stelle ein Hinweis mit der Zeile der Masken-Datei; die Lagen nennt der Abschnitt «Fehlerhafte Angaben».

## Aufteilung großer Datenbestände

Wächst der Bestand über rund **0,7 MB**, verteilt ihn die Anwendung beim Speichern auf mehrere Dateien nebeneinander und führt sie weiterhin als **eine** Tabelle. Sie öffnen die erste Datei und sehen alle Datensätze; ein Verweis auf einen Datensatz kennt den Unterschied nicht.

Vier Zusagen gelten dabei, und drei davon sagen, was **nicht** geschieht:

- Geschnitten wird nur **zwischen zwei Datensätzen**, nie mitten in einem.
- Ein Datensatz **wandert nie** in eine andere Datei. Neue Datensätze kommen hinten dazu, umverteilt wird nichts — damit bricht kein Verweis auf einen Datensatz.
- Eine **vorgefundene Aufteilung wird nie umgebaut**, auch wenn sie mit einer anderen Schwelle entstanden ist.
- Jede Folge-Datei nennt in ihrem Frontmatter die **Feld-Namen**, damit sie auch für sich allein lesbar bleibt. Diese Liste ist eine Lesehilfe und kein Vertrag: Widerspricht sie der Definition der ersten Datei, gilt die Definition, und der nächste Schreibvorgang bringt die Liste in Ordnung. In einer von Hand angelegten Ersatz-Datei darf sie fehlen.

Liegt neben einer aufgeteilten Tabelle eine Datei, die nur wie eine Folge-Datei heißt und keine passende Zuordnungs-Zeile im Dateikopf trägt, weist die Anwendung jedes Ändern und Ausgeben der Tabelle ab, nennt die Datei und schreibt nichts; ansehen lässt sich die Tabelle weiter. Gehört die Datei nicht dazu, benennen oder verschieben Sie sie; gehört sie dazu, stellen Sie ihre Zuordnungs-Zeile wieder her. Sind es mehrere, nennt die Meldung die nächste nach der Berichtigung.

Fehlt von einer aufgeteilten Tabelle eine Datei, etwa weil ein Netz-Ordner noch nicht vollständig abgeglichen ist, hält die Anwendung vor dem Schreiben an und nennt die Datei. Das gilt für neue Datensätze, für einen geänderten Schlüssel-Wert, für das Hinzufügen, Verschieben und Löschen von Feldern, für die Aktualisierung aus einem Paket, für den Wechsel der Ablage-Form, für das Einlesen und Ausgeben und für das Löschen eines Datensatzes, auf den die fehlende Datei verweisen könnte. Vorhandene Datensätze lassen sich weiter ansehen und ändern; ein Workflow hält in jedem Fall an. Eine fehlende letzte Datei erkennt die Anwendung nur am Verzeichnis der Dateien in der Begleitdatei `.mdd` der Tabelle.

Holen Sie die Datei zuerst zurück, aus dem Papierkorb oder aus einer Datensicherung, und legen Sie sie in den Ordner der Tabelle; danach gelingt derselbe Schritt. Erst wenn sie endgültig verloren ist, sind es auch ihre Datensätze. Kopieren Sie dann den Ordner der Tabelle als Sicherung und legen Sie eine Textdatei mit dem genannten Namen an, die nur den Dateikopf mit der Zuordnungs-Zeile enthält. Für die zweite Datei der Tabelle `Bücher.md` lautet die Zeile `doc-part: v1|2|Bücher`, eingefasst von je einer Zeile `---`; bei einer anderen Datei steht an der Stelle der `2` die Nummer aus ihrem Namen. Das gilt für die letzte Datei wie für jede andere. Danach gelingt derselbe Schritt, und neue Datensätze kommen wieder in die letzte Datei.

Die Mechanik dahinter ist dieselbe wie bei der [Teilung großer Dokumente](document-parts.md); für Tabellen-Dateien gelten nur eine andere Schwelle und eine andere Schnittstelle.

## Kartei-Form

**Die Kartei-Form ist für Datensätze mit eigener Identität gedacht, nicht für viele gleichförmige Zeilen.** Gewählt wird sie nach der Natur des Datensatzes, nicht nach der Menge: Eine Person, ein Projekt oder ein Kunde, zu dem Notizen und Anhänge gehören, bekommt eine eigene Karteikarte; Ausleihen, Buchungen oder Messwerte bleiben im Datensatz-Block. Eine Massen-Ablage ist die Kartei-Form nicht, denn jede Karteikarte ist eine eigene Datei, und die Anwendung liest und prüft jede einzeln.

In der Kartei-Form steht jeder Datensatz in einem eigenen Dokument, der **Karteikarte**. Seine Felder stehen im Frontmatter, darunter ist Platz für freien Text, Bilder und Verweise auf Anhänge wie in jedem anderen Dokument. Die Tabellen-Datei trägt dann allein die Definition. Wie eine bestehende Tabelle die Form wechselt, beschreibt der Abschnitt «Ablage-Form wechseln».

### Die Tabellen-Datei der Kartei

Die Angabe `storage` auf der oberen Ebene des Behälters `db-table` wählt die Form:

```yaml
---
db-table:
  storage: cards
  fields:
    - name: name
      type: string
      required: true
    - name: geboren
      type: date
  key: name
  display: name
  lastId: 3
---
```

- `table` oder keine Angabe: die Tabellen-Form mit dem Datensatz-Block, wie in den Abschnitten oben beschrieben.
- `cards`: die Kartei-Form. Die Schreibung zählt, `Cards` gilt nicht. Ein unbekannter Wert gilt als Tabellen-Form, und die Anwendung meldet ihn mit einem Hinweis.

Der Körper der Tabellen-Datei braucht keinen Datensatz-Block; was dort steht, ist freier Text, etwa eine Beschreibung der Tabelle. Steht dort doch ein Datensatz-Block, bleibt er sichtbar und trägt den Hinweis, dass seine Zeilen nicht als Datensätze gelten: Sie erscheinen in keiner Abfrage und werden nicht geprüft, und die Konsistenz-Prüfung führt den Block als Befund.

Die Übersicht der Datenbank nennt in der Spalte **«Form»** «Tabelle» oder «Kartei» und bei einer Kartei-Tabelle die Zahl ihrer Karteikarten, etwa «3 Karteikarten».

### Was eine Karteikarte ist

Eine Karteikarte trägt im Frontmatter unter `db-record` ihre Kennung, daneben die Felder der Tabelle:

```yaml
---
db-record: r-00001
name: Ada Lovelace
geboren: 1815-12-10
---
```

Zur Tabelle gehört eine Karteikarte allein über ihren Ort: Sie liegt im **selben Ordner** wie die Tabellen-Datei. Der Name der Tabellen-Datei spielt dabei keine Rolle; wird sie umbenannt, bleiben die Karteikarten ihre. Drei Grenzen gelten:

- Dokumente in **Unterordnern** gehören nicht dazu.
- **Dateien der Datenbank** sind keine Karteikarten: die Tabellen-Datei selbst, weitere Tabellen-Dateien, Masken- und Abfrage-Dateien und der Steckbrief.
- Ein Dokument **ohne Kennung** ist keine Karteikarte. Die Konsistenz-Prüfung meldet es, ebenso eine Angabe `db-record` ohne brauchbare Kennung; Dokumente im Vorlagen-Ordner meldet sie nicht.

Liegen **zwei Kartei-Tabellen im selben Ordner**, meldet die Konsistenz-Prüfung das an beiden, und keine von beiden bekommt die Dokumente des Ordners; ein Ordner trägt deshalb höchstens eine Kartei-Tabelle. Eine Tabelle in Tabellen-Form im selben Ordner stört nicht. Tragen zwei Karteikarten dieselbe Kennung, meldet die Prüfung jede von ihnen. Ein Feld der Tabelle darf deshalb nicht `db-record` heißen, gleich in welcher Schreibung: Die Anwendung meldet ein solches Feld beim Öffnen der Tabelle und lässt es lesbar, speichert darin aber nichts; wird es umbenannt oder gelöscht, behalten die Karteikarten ihre Kennung.

### Werte im Frontmatter

Die Werte einer Karteikarte werden nach dem Typ ihrer Spalte gelesen, genau wie die Zellen eines Datensatz-Blocks: Ein Wert, der nicht zu seinem Typ passt, ist derselbe Fehler wie in einer Zelle. Feld-Namen gelten ohne Rücksicht auf Groß- und Kleinschreibung, ein Wahrheitswert steht als `true` oder `false`, und eine Liste wird zu einem Text, dessen Einträge Komma und Leerzeichen trennen, weil eine Spalte keine mehrwertigen Werte kennt. Ein Verweis steht in Anführungszeichen, etwa `mentor: "[[Mary Somerville]]"`; ohne sie liest das Frontmatter eine verschachtelte Liste, und der Wert entfällt. Weitere Angaben im Frontmatter, etwa Schlagwörter, bleiben gewöhnliche Eigenschaften des Dokuments. Ein `%%` in einem Feld-Wert ist kein privater Kommentar, denn im Frontmatter gibt es keine (Seite [Inline-Konstrukte](inline.md), Abschnitt «Kommentare»): Die Zeichen und der Text zwischen ihnen gehören zum Wert, und die Suche über den Bereich findet ihn als Datensatz-Treffer. Was privat bleiben soll, gehört in den freien Text unter dem Frontmatter.

**Gleichnamige Felder eines Eigenschafts-Profils.** Eine Karteikarte ist ein Dokument und kann deshalb auch Eigenschafts-Profilen zugeordnet sein. Für die Datenbank zählt allein die Definition der Tabelle: Ein gleichnamiges Profil-Feld ist kein Datenbank-Feld und ändert nicht, wie der Wert gelesen wird. Hat es denselben Typ wie die Spalte, bleibt alles still; hat es einen anderen, nennt die Konsistenz-Prüfung Feld, Profil und beide Typen.

### Abfragen und Verweise

Eine Datensatz-Abfrage nennt die Kartei-Tabelle wie jede andere Tabelle als Quelle, etwa `TABLE RECORDS name, geboren FROM "Autoren"`, und liest die Karteikarten als Zeilen. Bedingung, Sortierung, Gruppierung und Pfade über Verweis-Felder gelten wie in der Tabellen-Form, und eine Kartei-Tabelle ohne Karteikarte liefert die leere Menge. Auch die Suche über den Bereich findet die Feld-Werte der Karteikarten als Datensatz-Treffer.

Eine Verweis-Spalte, deren `table` eine Kartei-Tabelle nennt, trifft eine Karteikarte über ihre Kennung oder den Wert ihres einteiligen Schlüssels, wie im Abschnitt «Beziehungen zwischen Tabellen» beschrieben. Ein Verweis im Text gilt ebenso: `[[Autoren#^r-00001]]`, die Kurzform `[[Autoren#^r-1]]` und die Anzeige-Form `[[Autoren#^Ada Lovelace]]`.

**Auf der Ebene der Dateien** bleibt eine Karteikarte ein gewöhnliches Dokument: Eine Abfrage über Dateien führt sie mit ihrem Frontmatter, wie es geschrieben steht, ohne Auslegung nach der Tabelle.

### Anlegen, ändern und löschen

**«Neue Karteikarte»** steht in der Übersicht der Datenbank in der Zeile jeder Kartei-Tabelle, sofern Ihre Rolle das Anlegen erlaubt. Die Anwendung fragt nach dem Schlüssel, der zugleich der Name der Datei wird, und legt im Ordner der Tabelle das Dokument `<Schlüssel>.md` an, mit der nächsten Kennung und einem Gerüst aus allen Feldern der Tabelle, leer bis auf den Schlüssel; der Hochwasserstand `lastId` steigt. Das Gerüst entsteht auch dann leer, wenn die Tabelle weitere Pflichtfelder führt: Die Pflicht gilt beim Ändern, und bis dahin meldet die Konsistenz-Prüfung das leere Feld. Hat die Tabelle keinen einteiligen Schlüssel, wird der Name allein der Name der Datei. Abgewiesen werden ein Name, der kein zulässiger Dateiname ist, ein Name, unter dem im Ordner schon eine Datei liegt, und ein Schlüssel, der schon vergeben ist; die Statuszeile nennt den Grund.

Das Kommando **«Neue Karteikarte in der aktiven Kartei-Tabelle»** in der Kommando-Palette wirkt auf die Tabelle des aktiven Dokuments, wenn es eine Kartei-Tabelle oder ein Dokument in ihrem Ordner ist. Eine Schaltfläche **«Neuer Datensatz»** gibt es an einer Kartei-Tabelle nicht, und das Kommando «Neuer Datensatz in der aktiven Tabelle» legt in ihr nichts an; seine Meldung verweist auf «Neue Karteikarte».

**«Als Karteikarte aufnehmen»** steht am Befund zu einem Dokument ohne Kennung in der Konsistenz-Prüfung, und das Kommando **«Aktives Dokument als Karteikarte aufnehmen»** wirkt auf das aktive Dokument. Die Anwendung trägt die nächste Kennung als `db-record` ein und ändert sonst nichts am Dokument; danach läuft die Prüfung erneut. Ein Dokument außerhalb des Ordners, eine Datei der Datenbank und ein Dokument, das schon eine Kennung trägt, nimmt sie nicht auf.

**Ändern über die Datenbank** schreibt allein die Zeilen der geänderten Felder im Frontmatter. Freier Text, Verweise auf Anhänge und fremde Angaben bleiben Zeichen für Zeichen stehen, eine fehlende Angabe kommt als neue Zeile hinzu, und ein Wert, der ohne Anführungszeichen anders gelesen würde, steht in Anführungszeichen. Wie in der Tabellen-Form gelten alle Regeln der Tabelle und der Vergleich mit dem gelesenen Stand: Hat jemand die Karteikarte inzwischen geändert, speichert die Anwendung zunächst nicht. Ließe sich ihr Dateikopf nach der Änderung nicht mehr lesen, speichert die Anwendung nicht und nennt die Karteikarte. Ist eine Karteikarte nicht zu finden, während im Ordner der Tabelle Dokumente mit unlesbarem Dateikopf liegen, nennt die Meldung diese Dokumente.

**Löschen über die Datenbank** verschiebt die Karteikarte samt ihrer Beleg-Datei in den Papierkorb des Betriebssystems. Der Lösch-Schutz gilt wie bei jedem Datensatz: Eine Karteikarte, auf die noch eine Verweis-Spalte zeigt, lässt sich nicht löschen. Was mit ihren Belegen geschieht, beschreibt der nächste Abschnitt.

### Änderungsbelege an der Karteikarte

Die Belege einer Karteikarte stehen in einer eigenen Beleg-Datei neben ihr, unter ihrem Namen mit der Endung `.mddl`: Zu `Ada Lovelace.md` gehört `Ada Lovelace.mddl`. Für sie gilt, was der Abschnitt «Änderungsbelege» beschreibt. Sie erscheint in keiner Dateiliste, wird nur fortgeschrieben und zieht mit, wenn Sie die Karteikarte in der Anwendung umbenennen oder verschieben; verdichtet wird nach den Grenzen der Tabelle, also nach ihrer Angabe `changeLog`. Die Seite «Änderungsbelege» eines Datensatzes zeigt bei einer Karteikarte die Belege aus dieser Datei.

Wird eine Karteikarte über die Datenbank gelöscht, geht ihre Spur nicht mit ihr verloren: Bevor Karteikarte und Beleg-Datei in den Papierkorb gehen, hängt die Anwendung die Belege samt dem Lösch-Beleg an die Beleg-Datei der Tabellen-Datei an. Die Seite «Änderungsbelege» zeigt sie danach dort, nach der Kennung gefiltert. Eine neue Karteikarte gleichen Namens beginnt mit einer leeren Spur.

### Die Karteikarte im Editor und im Bereichs-Panel

**Beim Speichern prüft die Anwendung die Karteikarte**, gleich ob Sie sie im Editor oder in der Seitenleiste «Properties» geändert haben und ob Sie von Hand, mit «Speichern unter» oder über das automatische Speichern speichern. Geprüft wird wie in der Konsistenz-Prüfung: ein fehlender Pflichtwert, ein Wert, der nicht zu seinem Typ passt oder eine Feld-Regel verletzt, ein Verweis, der keinen Datensatz trifft, eine verletzte Regel unter `checks` und ein Schlüssel, den schon eine andere Karteikarte trägt. **Gespeichert wird in jedem Fall**: Die Prüfung weist nichts ab und erzeugt keinen Änderungsbeleg. Was sie findet, erscheint an drei Orten:

- Die **Statuszeile** meldet nach dem Speichern die Zahl der Befunde, beim automatischen Speichern nur, wenn sich die Befunde geändert haben.
- In der Seitenleiste **«Properties»** steht an jedem betroffenen Feld ein Hinweis, dessen Tooltip den Befund nennt.
- In der **Lese-Ansicht** trägt die Dateikopf-Zeile rechts ein Zeichen mit der Zahl der Befunde, dessen Tooltip alle nennt.

Nach dem Beheben verschwinden Hinweis und Zeichen mit dem nächsten Speichern. Die Befunde gelten bis dahin; lädt die Anwendung die Karteikarte nach einer Änderung von außen neu, verwirft sie sie, und mit dem Ende der Sitzung sind sie fort. Eine doppelte Kennung, ein Profil-Feld mit anderem Typ und eine zweite Kartei-Tabelle im Ordner meldet weiterhin allein die Konsistenz-Prüfung.

**Löschen im Bereichs-Panel** geht bei einer Karteikarte den Weg der Datenbank, und die Rückfrage sagt das mit dem Namen der Tabelle. Verweist ein anderer Datensatz über eine Verweis-Spalte auf die Karteikarte, unterbleibt das Löschen: Die Datei bleibt unberührt, ihr geöffnetes Dokument bleibt offen, und die Statuszeile nennt Namen und Grund. Sonst gehen ihre Belege samt dem Lösch-Beleg an die Tabelle über, und die Karteikarte wandert mit ihrer Beleg-Datei in den Papierkorb. Ist sie geöffnet und ungespeichert, fragt die Anwendung vorher wie beim Schließen, ob gespeichert werden soll; «Abbrechen» löscht nichts. Ihr Dokument schließt erst nach dem Löschen. Wurde darin nach der Rückfrage noch etwas eingegeben, bleibt es als unbenanntes, ungespeichertes Dokument offen, und die Statuszeile sagt das; beim Speichern fragt die Anwendung nach einem neuen Namen. Es gelten dieselben Regeln wie beim Löschen über die Datenbank, auch die Berechtigung.

**Kopieren im Bereichs-Panel** legt bei einer Karteikarte eine neue Karteikarte über die Datenbank an. Die Kopie bekommt wie jede Kopie im Bereichs-Panel den Namen der Vorlage mit einer angehängten Nummer, etwa `Ada Lovelace-1.md`, dazu die nächste Kennung; ihr Schlüssel ist dieser Name, die übrigen Felder, fremde Angaben im Frontmatter und der freie Text stammen aus der Vorlage. Die Belege der Vorlage gehen nicht mit: Die Kopie beginnt mit ihrem Anlege-Beleg in einer eigenen Beleg-Datei. Ist der Name als Datei oder als Schlüssel schon vergeben, nimmt die Anwendung die nächste Nummer. Weist sie das Anlegen aus einem anderen Grund ab, etwa weil Ihre Rolle es nicht erlaubt, entsteht keine Kopie, und die Statuszeile nennt den Grund.

**Umbenennen** ändert allein den Namen der Datei, nicht den Schlüssel. Beim Anlegen und beim Kopieren sind beide gleich, danach dürfen sie auseinanderlaufen, und die Konsistenz-Prüfung meldet das nicht. Kennung, Anzeige-Form und die Verweise der Datenbank hängen am Frontmatter, nicht am Namen der Datei, und die Beleg-Datei zieht mit. Wer den Schlüssel ändern will, ändert das Feld.

### Sichten an der Karteikarte

Eine Tabelle in Kartei-Form kann **Sichten** benennen: Abfrage-Dateien, die die Anwendung unter jeder Karteikarte einblendet, etwa die Bücher eines Autors. Die Liste `views` auf der oberen Ebene des Behälters `db-table` nennt sie beim Namen ohne Endung, auch mit Ordnern davor; verglichen wird wie bei der Angabe `form`.

```yaml
---
db-table:
  storage: cards
  fields:
    - name: name
      type: string
  key: name
  views:
    - Bücher dieses Autors
---
```

Die Sicht selbst ist eine gewöhnliche Abfrage-Datei (Abschnitt «Abfrage-Dateien»). Sie darf im Ordner der Karteikarten liegen, weil eine Datei der Datenbank keine Karteikarte ist. In ihrer Abfrage meint `this.` die Karteikarte, unter der sie gerade steht:

```perspective-query
TABLE RECORDS seiten FROM "Bücher" WHERE autor = this.name SORT seiten DESC
```

In der **Lese-Ansicht** steht jede Sicht unter dem Dateikopf und vor dem freien Text, als Block mit der Marke «Sicht» und dem Namen der Abfrage-Datei in der Kopfzeile; ein Klick auf den Namen öffnet die Abfrage-Datei. Der Block ist eine Ansicht: Er lässt sich nicht bearbeiten, und in die Datei der Karteikarte wird nichts geschrieben. Die Live-Ansicht zeigt keine Sicht. Das Ergebnis frischt wie jede Abfrage auf, wenn sich die Daten ändern; eine gespeicherte Änderung an der Abfrage-Datei selbst und eine weitere Sicht in der Definition der Tabelle erscheinen an der geöffneten Karteikarte ohne weiteren Handgriff.

**Einzeln geöffnet** meint `this.` die Abfrage-Datei selbst, wie bei jeder Abfrage-Datei; die Abfrage oben findet dort nichts, weil die Datei kein Feld `name` trägt. Ebenso bei einer Einbettung: Bettet eine Karteikarte die Datei mit `![[Bücher dieses Autors]]` ein, meint `this.` die Abfrage-Datei und nicht die Karteikarte. Den Bezug auf die Karteikarte gibt allein die Angabe `views`.

Die Übersicht der Datenbank nennt die Sichten jeder Tabelle in der Spalte **«Sichten»**. Gibt es zu einem Namen keine Datei oder keine Abfrage-Datei, ist er dort durchgestrichen, ein Hinweis steht unter den Fehlerlagen, und unter jeder Karteikarte erscheint an der Stelle der Sicht eine Meldung mit ihrem Namen. Solange der Bereich nach dem Öffnen noch eingelesen wird, erscheint eine Sicht erst, wenn die Karteikarte das nächste Mal gezeichnet wird.

### Masken und Klick-Ziel der Karteikarte

**Bei einer Karteikarte ist das Dokument die erste Ansicht.** Ein Datensatz-Treffer der Suche über den Bereich, ein Datensatz oder ein Verweis im Ergebnis einer Abfrage, in der Lese-, der geteilten und der Live-Ansicht, und ein Verweis im Text wie `[[Autoren#^r-00001]]` öffnen das Dokument der Karteikarte in der aktiven Spalte, nicht ihre Maske. Lässt sich die Karteikarte nicht ermitteln, öffnet der Klick die Maske. Bei einer Tabelle in Tabellen-Form bleibt die Maske das Ziel.

Die Maske gilt für eine Kartei-Tabelle wie für jede andere: die Standard-Maske, die Listen-Maske über die Kartei-Tabelle und der Positions-Bereich einer Maske, dessen Positionen Karteikarten sind. Die Zeile einer Listen-Maske und die eines Positions-Bereichs öffnen weiterhin die Maske des Datensatzes; ein Verweis in einer ihrer Zellen öffnet bei einer Karteikarte deren Dokument. Ein Klick auf einen Datensatz in der Konsistenz-Prüfung öffnet ebenfalls die Maske.

Zwei Handgriffe führen zwischen Dokument und Maske hin und her:

- In der Maske einer Karteikarte steht im Kopf **«Karteikarte öffnen»** an der Stelle von «Im Tabellen-Dokument zeigen» und öffnet ihr Dokument in der aktiven Spalte. Wie der ersetzte Handgriff steht er nur beim Lesen und nicht bei einer Neuanlage.
- Das Kommando **«In der Maske öffnen»** in der Kommando-Palette öffnet die Maske der Karteikarte, die das aktive Dokument ist. An jedem anderen Dokument ist es nicht wählbar, ebenso solange der Bereich nach dem Öffnen noch eingelesen wird. Ist das Dokument eine Karteikarte, nennt der Eintrag in dieser Zeit den Grund, und ein belegtes Tastenkürzel meldet ihn in der Statuszeile.

### Grenzen der Kartei-Form

Speichern, Löschen, Kopieren und Umbenennen in der Anwendung kennen die Karteikarte. Ebenso kennen sie die Workflows: Ihre Text- und Datei-Befehle ändern die Felder einer Karteikarte nicht, löschen und kopieren sie über die Datenbank und halten an, wo sie an der Datenbank vorbei einen Datensatz anlegen oder entfernen würden (Seite [Workflows](workflows.md), Abschnitt «Text-Befehle und Dateien der Datenbank»). Andere Wege, auf denen ein Dokument geschrieben wird, kennen sie nicht: das Ersetzen über den Bereich, das Fortschreiben von Journal-Einträgen und Ereignissen, das Verschieben von Kapiteln eines Buchs, das Einlesen einer JSON-Canvas-Datei und jede Änderung außerhalb der Anwendung, etwa das Löschen im Dateimanager oder das Bearbeiten mit einem anderen Editor. Was auf diesen Wegen an einer Karteikarte geschieht, prüft niemand im Augenblick der Änderung, es erzeugt keinen Beleg, und gelöscht wird ohne Lösch-Schutz und ohne dass ihre Belege an die Tabelle gehen. Die Folgen findet die Konsistenz-Prüfung, etwa einen Wert gegen eine Regel, einen Verweis, der keinen Datensatz mehr trifft, oder ein Dokument ohne Kennung. Auch das Speichern im Editor der Anwendung meldet nur und erzeugt keinen Beleg; eine Änderung am Frontmatter bemerkt erst die nächste Änderung über die Datenbank und speichert dann zunächst nicht (Abschnitt «Änderungsbelege»). Eine abgelegte Datei mit der Kennung `db-record` legt die Anwendung nicht in den Ordner einer Kartei-Tabelle, weil dort sonst eine Karteikarte ohne Prüfung entstünde; eine neue Karteikarte entsteht in der Tabelle selbst.

## Ablage-Form wechseln

Eine Tabelle lässt sich von der Tabellen-Form in die Kartei-Form wechseln und zurück. Der Handgriff **«Ablage-Form wechseln…»** in der Zeile der Tabelle in der Übersicht der Datenbank ändert dabei allein die Angabe `storage` in der Tabellen-Datei und schreibt einen Änderungsbeleg der Definition; einen Schema-Schritt trägt er nicht ein. **Die Datensätze bewegt der Wechsel nicht.** In die neue Form kommen sie über das Ausgeben und Einlesen einer CSV-Datei (Abschnitt «Daten aus- und einlesen»), mit ihren bisherigen Kennungen, sodass Verweise aus anderen Tabellen weiter treffen. Die Aktualisierung über ein Paket wechselt die Ablage-Form nie mit; weicht sie von der des Pakets ab, nennt die Vorschau der Aktualisierung es (Abschnitt «Datenbank weitergeben»).

Der Weg ist in beiden Richtungen derselbe:

1. Wählen Sie an der Tabelle **«Ablage-Form wechseln…»**. Der Dialog **«Ablage-Form wechseln»** zeigt die Meldung, die unten beschrieben ist, und bietet **«Tabelle vorher ausgeben…»** an: Geben Sie die Tabelle damit als CSV-Datei aus.
2. Wählen Sie **«Wechseln»**. Von da an gelten die bisherigen Datensätze bis zum Einlesen nicht mehr als Bestand der Tabelle; **«Abbrechen»** ändert nichts.
3. Wählen Sie an der Tabelle **«CSV einlesen…»** und die ausgegebene Datei und setzen Sie in der Vorschau den Haken **«Kennungen der Datei übernehmen»**. Weil die Datei die Kennungs-Spalte trägt, schlägt die Vorschau für ihre Zahlen den Dezimalpunkt vor (Unterabschnitt «Landesübliche Schreibweisen»). Wählen Sie dann **«Einlesen»**.
4. Prüfen Sie das Ergebnis: Jeder Datensatz trägt seine bisherige Kennung, und ein Verweis aus einer anderen Tabelle zeigt auf denselben Datensatz wie vorher.
5. Entfernen Sie die Daten der alten Form, nach dem Wechsel in die Tabellen-Form die zurückgebliebenen Karteikarten, nach dem Wechsel in die Kartei-Form den Datensatz-Block der Tabellen-Datei. Welche das sind, nennt die Konsistenz-Prüfung.

**Die Meldung vor dem Wechsel** nennt die Richtung und die Zahl der Datensätze, die bis zum Einlesen nicht mehr als Bestand gelten. Beim Wechsel von der Kartei-Form in die Tabellen-Form folgt unter **«Was die Tabellen-Form nicht führt, geht beim Einlesen verloren:»** je Art die Zahl der Karteikarten:

- Karteikarten mit Freitext unter dem Dateikopf;
- Karteikarten mit Block-Ankern;
- Karteikarten, auf die ein Dokument verweist;
- Karteikarten mit Verweisen auf Anhänge, gezählt als Verweise auf Dateien, die keine Markdown-Dokumente sind;
- Karteikarten, deren Dateiname vom Schlüssel abweicht.

Statt einer Zahl steht «nicht zu ermitteln» bei den Verweisen und den Anhängen, wenn der Index des Bereichs nicht bereit ist, und beim Dateinamen, wenn die Tabelle keinen einteiligen fachlichen Schlüssel hat. Ein Verweis-Feld eines anderen Datensatzes ist kein Verlust, weil es die Kennung nennt. In beiden Richtungen sagt die Meldung außerdem, dass die Dokument-Historie bei der Datei bleibt, zu der sie gehört, und eingelesene Datensätze sie nicht mitbringen, und sie schließt mit dem Weg im Ganzen.

**Die Änderungsbelege bleiben erhalten.** Beim Wechsel von der Kartei-Form in die Tabellen-Form überträgt der Handgriff die Belege jeder Karteikarte in die Beleg-Datei der Tabelle, und die Meldung nennt die Zahl dieser Karteikarten; nach dem Einlesen zeigt die Beleg-Ansicht eines Datensatzes auch diese Belege. Beim Wechsel in die Kartei-Form bleiben die Belege in der Beleg-Datei der Tabelle, und die Beleg-Ansicht eines Datensatzes in Kartei-Form zeigt neben den Belegen seiner Karteikarte auch die älteren aus der Zeit als Tabellen-Zeile.

**Abgewiesen** wird der Wechsel, wenn Ihre Rolle die Definition der Tabelle nicht ändern darf (`define`, Abschnitt «Berechtigungen»), wenn die Tabellen-Datei in einem Editor ungespeicherte Änderungen trägt oder wenn die Angaben von `db-table` nicht als Block mit einer Angabe je Zeile geschrieben sind oder wenn sich die Belege der Karteikarten nicht lesen lassen; die Anwendung nennt den Grund, und geschrieben wird nichts. Ebenso abgewiesen wird er, wenn die Tabelle ein Feld namens `db-record` führt, weil dieser Name für die Kennung der Karteikarte reserviert ist; benennen Sie das Feld vorher um (Abschnitt «Felder nachträglich ändern»). Hat sich die Tabelle seit der Meldung geändert, wird ebenfalls nicht gewechselt, und der Dialog zeigt die Meldung mit dem neuen Stand.

**Über den Editor:** Wer die Angabe `storage` im Dateikopf der Tabellen-Datei von Hand ändert und speichert, bekommt die Rückfrage **«Definition der Tabelle geändert»** mit derselben Meldung und den Knöpfen **«Speichern»** und **«Abbrechen»**. «Abbrechen» ist die Vorgabe und speichert nicht. Nach «Speichern» entsteht derselbe Beleg der Definition wie beim Handgriff; ändert dasselbe Speichern auch die Feld-Liste so, dass Werte verrutschen würden, folgt danach deren Rückfrage (Abschnitt «Felder nachträglich ändern»). **Auf diesem Weg werden die Belege der Karteikarten nicht übertragen**; die Meldung sagt es, und sie bleiben in den Beleg-Dateien der Karteikarten. Das Ersetzen über den Bereich ändert die Angabe nicht: Eine solche Ersetzung unterbleibt und steht im Bericht unter «Nicht ersetzt», mit dem Grund, dass sie die Ablage-Form der Tabelle wechseln würde und es dafür den Handgriff in der Übersicht der Datenbank gibt. Ändert dieselbe Ersetzung zugleich die Feld-Liste so, dass Werte verrutschen würden, nennt der Bericht den Grund der Verschiebung und nicht den des Wechsels.

## Felder nachträglich ändern

Die Felder einer Tabelle lassen sich ändern, auch wenn sie schon Datensätze trägt, ohne dass ein Wert verrutscht oder still verloren geht. Zwei Wege führen dahin: die Handgriffe im Abschnitt **«Felder»** der Übersicht der Datenbank, die Definition und Daten in einem Zug ändern, und das Speichern einer im Editor geänderten Definition, das die Änderung erkennt und nachfragt, bevor Werte verrutschen.

**In der Tabellen-Form berührt das Umbenennen die Daten nicht, und das Umsortieren zieht sie mit; in der Kartei-Form ist es umgekehrt.** Im Datensatz-Block stehen die Zellen der Reihe nach für die Felder: Hinzufügen, Umsortieren und Löschen ändern deshalb die Zellen jedes Datensatzes, das Umbenennen keine einzige. Eine Karteikarte trägt jeden Wert unter dem Namen seines Feldes: Umbenennen und Löschen schreiben deshalb jede Karteikarte, die das Feld trägt, Hinzufügen und Umsortieren keine. Derselbe Handgriff nennt in der Vorschau also je nach Form andere Dateien.

### Der Abschnitt «Felder» und die Vorschau

In der Übersicht der Datenbank steht in der Zeile jeder Tabelle die Aktion **«Felder»**. Sie öffnet den Abschnitt «Felder der Tabelle «…»» mit einer Zeile je Feld, ihrem Typ und den Handgriffen **«Nach oben»**, **«Nach unten»**, **«Umbenennen»**, **«Typ ändern»**, **«Löschen»** und **«Pflicht-Angabe setzen»**; darunter steht **«Feld hinzufügen»**. Dieselben Handgriffe stehen als Kommandos in der Kommando-Palette, etwa «Feld umbenennen»; sie öffnen den Abschnitt für die Tabelle des aktiven Dokuments.

**Jeder Handgriff zeigt zuerst eine Vorschau** und schreibt erst mit **«Ausführen»**; «Abbrechen» lässt alles, wie es war. Die Vorschau nennt die Zahl der betroffenen Datensätze, die Dateien, die geschrieben werden, und wie viele vorhandene Datensätze durch die Änderung eine Regel verletzen würden, die sie bisher erfüllen; dazu kommt, was der einzelne Handgriff eigens nennt. Ausgeführt wird ganz oder gar nicht, mit genau einem Änderungsbeleg und einem Schema-Schritt (Unterabschnitte unten). Solange der Handgriff läuft, ist die Definition gesperrt (Abschnitt «Sperren»).

Abgewiesen wird ein Handgriff, wenn Ihre Rolle die Definition der Tabelle nicht ändern darf (`define`, Abschnitt «Berechtigungen»), wenn eine der Dateien, die er schreiben würde, in einem Editor ungespeicherte Änderungen trägt, wenn jemand gerade einen Datensatz der Tabelle bearbeitet oder wenn die Feld-Liste nicht als Block mit einem Eintrag je Zeile geschrieben ist. Die Meldung nennt den Grund, und geschrieben wird nichts.

### Hinzufügen und umsortieren

**«Feld hinzufügen»** fragt nach Name und Typ, nach der Stelle, «Am Anfang» oder hinter einem bestehenden Feld, und wahlweise nach Beschriftung und Vorgabewert. Ein Name, den die Tabelle in irgendeiner Schreibung schon führt, wird abgewiesen, ebenso `db-record` in jeder Schreibung, weil die Karteikarte unter diesem Namen ihre Kennung führt. **«Nach oben»** und **«Nach unten»** verschieben ein Feld um eine Stelle.

**Ein Vorgabewert füllt nichts von selbst**, weder bei einer Neuanlage noch bei vorhandenen Datensätzen. Trägt das neue Feld einen und hat die Tabelle Datensätze, bietet die Vorschau an, ihn in die vorhandenen Datensätze zu übernehmen; ohne diese Wahl bleibt das neue Feld überall leer.

Eine gestaltete Masken-Datei zeigt, was ihre Datei nennt, und folgt einem neuen Feld und einer neuen Reihenfolge nicht; die erzeugte Maske einer Tabelle ohne eigene Masken-Datei zeigt jedes Feld an seiner Stelle.

### Umbenennen

**«Umbenennen»** fragt nach dem neuen Namen. Erlaubt ist auch eine Änderung allein der Schreibweise, etwa von `seiten` zu `Seiten`; abgewiesen werden der Name eines anderen Feldes in jeder Schreibung, der Name `db-record` und der unveränderte Name. Nennt eine Regel, eine Maske oder eine Abfrage das Feld in einem Ausdruck, muss der neue Name dort als Feld-Name lesbar sein, also aus Buchstaben, Ziffern und Unterstrich bestehen.

**Was den Namen nennt, zieht die Anwendung im selben Zug mit:** Schlüssel, Anzeige-Form, Regeln und Bedingungen der eigenen Definition, Platzhalter und Ausdrücke der Masken, Abfrage-Dateien und Listen-Masken, Abfrage-Blöcke in gewöhnlichen Dokumenten, in einer Sicht einer Kartei-Tabelle `this.<Name>` und in Workflow-Dateien die Befehls-Zeilen, die das Feld nennen (Feld-Wert-Paare der Datensatz-Befehle und die Platzhalter `{{record:…}}` und `{{db:…}}`). Nennt eine Befehls-Zeile einen Tabellen-Namen, den mehrere Tabellen des Bereichs tragen, bleibt sie unberührt. Die Vorschau nennt jede dieser Stellen mit Datei und Zeile. Abfragen über Dateien, deren Quelle der Ordner einer Kartei-Tabelle ist, stehen dort unter **«Mögliche Fundstellen»**: Sie lesen den Namen als Eigenschaft eines Dokuments, werden nicht umgeschrieben und sind von Hand zu prüfen. Dateien, die sich nicht lesen ließen, nennt die Vorschau eigens. Die Werte bleiben unverändert.

Trägt eine Karteikarte den neuen Namen schon als eigene Angabe, unterbleibt das Umbenennen, und die Meldung nennt die Karteikarte. Hat sich eine der genannten Dateien seit der Vorschau geändert, wird ebenfalls abgewiesen; dann ist die Vorschau erneut zu öffnen.

### Typ ändern

**«Typ ändern»** wechselt den Typ eines Feldes, **ohne einen Wert umzuschreiben**. Ein Wert, der im neuen Typ ungültig ist, bleibt stehen, wird beim Lesen markiert und zählt in abgeleiteten Ergebnissen nicht mit; die Vorschau nennt, wie viele es sind. Angaben des Feldes, die zum neuen Typ nicht passen, entfallen, und die Vorschau nennt sie. Geschrieben wird allein die Tabellen-Datei.

Beim Wechsel zu einem **Datensatz-Verweis** ist die Ziel-Tabelle anzugeben, und es muss sie im Bereich geben. Die Vorschau nennt dann die Werte, die keinen Datensatz der Ziel-Tabelle treffen. Mit dem Wechsel beginnen für das Feld Verweis-Prüfung und Lösch-Schutz (Abschnitt «Beziehungen zwischen Tabellen»); beim Wechsel weg vom Datensatz-Verweis enden sie. Ein Wechsel auf denselben Typ wird abgewiesen.

### Löschen

**«Löschen»** entfernt ein Feld samt seinen Werten aus jedem Datensatz. Die Vorschau nennt die Zahl der gefüllten Werte, bei einer Kartei-Tabelle die Zahl der Karteikarten, den Wegfall des fachlichen Schlüssels oder der Anzeige-Form, wenn das Feld sie trägt, die Angaben der Definition, die das Feld nennen und mit ihm entfallen, und die Verweis-Spalten anderer Tabellen, die über den Schlüssel-Wert auf die Tabelle zeigen.

**Masken und Abfragen, die das Feld nennen, bleiben unverändert.** Die Vorschau nennt sie, und nach dem Löschen meldet die Konsistenz-Prüfung jede dieser Stellen. Die entfernten Werte bewahrt der Änderungsbeleg der Definition je Datensatz; wiederherstellen lassen sie sich daraus nicht. Das einzige Feld einer Tabelle lässt sich nicht löschen.

### Pflicht-Angabe und Vorab-Meldung

**Bevor eine Änderung wirkt, sagt die Vorschau, wen sie trifft:** Sie nennt die Zahl der vorhandenen Datensätze, die danach eine Regel verletzen, die sie bisher erfüllen, gezählt mit denselben Prüfungen wie beim Lesen und in der Konsistenz-Prüfung.

**«Pflicht-Angabe setzen»** macht ein Feld zur Pflicht-Angabe und schreibt allein die Definition; kein Datensatz wird geändert. Die Vorschau nennt, wie viele vorhandene Datensätze dadurch regelwidrig werden. Diese Datensätze werden beim Lesen markiert, und wer einen von ihnen über die Maske ändert, muss zuerst den fehlenden Wert eintragen. Abgewiesen werden ein Feld, das schon Pflicht-Angabe ist, und ein Wahrheitswert, weil dort eine leere Zelle «nein» bedeutet.

### Eine geänderte Definition im Editor speichern

Wer die Feld-Liste einer Tabellen-Datei im Editor ändert und speichert, bekommt die Rückfrage **«Definition der Tabelle geändert»**, sobald Werte danach bei einem anderen Feld oder bei keinem stünden oder vorhandene Datensätze danach eine Regel verletzten. Ob Werte verrutschen, hängt an der Ablage-Form: In der Tabellen-Form verrutschen sie, sobald an einer Stelle der Feld-Liste ein anderes Feld steht als vorher, also bei jeder geänderten Reihenfolge und bei einem Feld, das nicht am Ende eingefügt oder entfernt wird; in der Kartei-Form allein bei einem Umbenennen, das mehr als die Schreibweise ändert. Ein am Ende ergänztes oder entferntes Feld der Tabellen-Form fragt wegen der Regeln, weil jedem Datensatz sonst eine Zelle fehlte oder überzählig wäre. Die Rückfrage nennt die erkannten Änderungen und die Zahl der betroffenen Datensätze.

Die Rückfrage bietet je nach Lage diese Wege:

- **«Als Schema-Änderung ausführen»** führt die Änderung wie der Abschnitt «Felder» aus und zieht die Daten mit; vorher zeigt das Fenster **«Vorschau der Schema-Änderung»** dieselben Angaben wie die Vorschau dort, mit «Ausführen» und «Abbrechen». Angeboten wird der Weg nur für genau eine Änderung der Feld-Liste, also ein Umsortieren, ein Umbenennen, ein Entfernen oder ein Einfügen, wenn die übrige Datei unverändert ist; sonst nennt die Rückfrage den Grund.
- **«Nur den Text speichern»** speichert die Datei, ohne die Daten anzupassen, wenn Werte verrutschen würden; ein Schema-Schritt entsteht dabei nicht.
- **«Speichern»** speichert, wenn allein Regeln betroffen sind; die betroffenen Datensätze werden danach beim Lesen markiert.
- **«Abbrechen»** ist die Vorgabe: Gespeichert wird nichts, und das Dokument bleibt mit allen Änderungen offen.

Ohne Rückfrage, etwa bei einer geänderten Beschriftung oder einem in der Kartei-Form ergänzten Feld, speichert die Anwendung und schreibt den Änderungsbeleg der Definition. **«Automatisch speichern»** speichert eine Tabellen-Datei mit geänderter Definition nicht, sondern bittet in der Statusleiste, einmal von Hand zu speichern; andere Dateien speichert es weiter. «Speichern unter…» fragt ebenso, gemessen am Stand des Ziels. Das Ersetzen über den Bereich fragt nicht: Eine Ersetzung, die Werte verschieben würde, unterbleibt und steht im Bericht unter «Nicht ersetzt».

### Schema-Stand und Schema-Schritte

Jede Änderung der Feld-Liste zeichnet die Anwendung als **Schema-Schritt** auf: jeder Handgriff im Abschnitt «Felder», jedes «Als Schema-Änderung ausführen» und jedes Speichern im Editor oder Ersetzen über den Bereich, das ein Feld hinzufügt, umsortiert, umbenennt, im Typ ändert, löscht oder zur Pflicht-Angabe macht. Die Schritte stehen nummeriert in der Liste `schemaSteps` am Ende des Behälters `db-table`:

```yaml
db-table:
  fields:
    - name: titel
    - name: seiten
      type: number
  schemaSteps:
    - n: 1
      op: renameField
      from: umfang
      to: seiten
```

Ein Schritt nennt, was geschah, und reist mit der Datei; Benutzer und Zeitpunkt stehen nicht in ihm, sondern im Änderungsbeleg. «Nur den Text speichern» trägt keinen Schritt ein, ebenso wenig eine Änderung anderer Angaben wie einer Beschriftung oder eines Vorgabewerts. Lässt sich ein Schritt nicht eintragen, weil die Liste fehlerhaft ist, speichert die Anwendung trotzdem, schreibt den Beleg und sagt es in der Statusleiste.

Die höchste Nummer ist der **Schema-Stand** der Tabelle; ohne Liste ist er 0. Die Übersicht der Datenbank nennt ihn je Tabelle in der Spalte **«Schema-Stand»**. Davon getrennt steht im Steckbrief die **Schema-Version** (Abschnitt «Steckbrief der Datenbank»), ein Text des Autors der Datenbank, den kein Schritt ändert. **Beim Öffnen oder Einlesen einer Datei wird nie ein Schritt angewandt**; die Liste beschreibt, wie die Definition entstanden ist. Angewandt werden ihre Schritte allein beim Aktualisieren über ein Paket, das eine ältere Kopie derselben Tabelle auf den Stand des Erstellers bringt (Abschnitt «Datenbank weitergeben»).

### Änderungen der Definition

Jede Änderung der Definition einer Tabelle hinterlässt genau einen **Änderungsbeleg** in der Beleg-Datei der Tabellen-Datei, auf jedem Weg: im Abschnitt «Felder», beim Speichern im Editor, bei «Speichern unter…» und beim Ersetzen über den Bereich. Bei einer Kartei-Tabelle steht er an der Tabellen-Datei, nicht an den Karteikarten. Eine bloß andere Einrückung erzeugt keinen. Scheitert der Beleg, bleibt das Gespeicherte gespeichert, und die Statusleiste sagt es.

Die Aktion **«Änderungen der Definition»** in der Zeile jeder Tabelle der Übersicht zeigt diese Belege, den jüngsten zuerst, mit den Spalten Zeitpunkt, Benutzer, Art, Feld und Umfang. Die Handgriffe des Abschnitts «Felder» erscheinen dort als «Feld hinzugefügt», «Feld verschoben», «Feld umbenannt» mit altem und neuem Namen, «Feld gelöscht» und «Pflicht-Angabe gesetzt»; der Umfang nennt die Zahl der angepassten Datensätze oder «Nur die Definition», den Schema-Schritt und je nach Handgriff übernommene Vorgabewerte, ungültige oder entfernte Werte und regelwidrige Datensätze. Gelesen wird die Liste beim Klick; nach einer weiteren Änderung holt ein erneuter Klick den neuen Stand.

### Grenzen

- Mehrere Änderungen der Feld-Liste in einem Speichern lassen sich nicht als Schema-Änderung ausführen. Einzeln gespeichert oder über den Abschnitt «Felder» bleibt jede ausführbar.
- Die Ziel-Tabelle eines Datensatz-Verweises lässt sich über «Typ ändern» nicht wechseln, weil der Typ dabei gleich bleibt.
- Ein gelöschtes Feld lässt sich nicht wiederherstellen; seine Werte stehen allein im Änderungsbeleg.
- Eine ältere Kopie einer Tabelle zieht allein die Aktualisierung über ein Paket nach (Abschnitt «Datenbank weitergeben»). Sie zieht Definition, Datensätze und Belege der Tabelle über die Schema-Schritte nach und bringt Masken und Abfrage-Dateien des Pakets in ihrer neuen Fassung mit; eigene Masken, Abfragen, Sichten und andere Dokumente zieht sie nicht nach, und was danach einen alten Namen nennt, meldet die Konsistenz-Prüfung.
- Abfragen über Dateien im Ordner einer Kartei-Tabelle schreibt das Umbenennen nicht um.
- Eine Pflicht-Angabe lässt sich über den Abschnitt «Felder» nur setzen, nicht aufheben.

## Daten aus- und einlesen

Die Datensätze einer Tabelle lassen sich als CSV-Datei ausgeben und aus einer CSV-Datei einlesen. CSV ist ein einfaches Text-Format, das Tabellenkalkulationen öffnen und speichern: eine Zeile je Datensatz, die Werte durch ein Trennzeichen getrennt. Beide Wege gelten für die Tabellen-Form wie für die Kartei-Form.

### Ausgeben

In der Übersicht der Datenbank steht in der Zeile jeder Tabelle der Handgriff **«Als CSV ausgeben…»**. Dasselbe leisten das Kommando **«Tabelle als CSV-Datei ausgeben…»** in der Kommando-Palette und der Eintrag **Datei → Weitere Datei-Funktionen → Exportieren → Datenbank-Tabelle als CSV…**; diese beiden fragen zuerst nach der Tabelle. Der Dialog **«Tabelle als CSV-Datei ausgeben»** fragt nach dem **Trennzeichen**, Semikolon, Komma oder Tabulator, und nach dem Haken **«Schutz vor Formeln»**. **«Ausgeben…»** öffnet das Speichern-Fenster, das den Namen der Tabelle mit der Endung `.csv` im Ordner der Tabelle vorschlägt. Abbrechen in einem der beiden Fenster schreibt nichts.

Die Vorgabe des Trennzeichens ist das Listentrennzeichen des Betriebssystems, wenn es ein Semikolon oder ein Komma ist (abgefragt wird es unter Windows; auf anderen Systemen und bei einem anderen Zeichen gilt das Semikolon in Regionen mit Dezimalkomma sowie in der Schweiz und in Liechtenstein, sonst das Komma).

**«Schutz vor Formeln»** ist vorgegeben. Eine Zelle, die mit `=`, `+`, `-` oder `@`, einem Tabulator oder einem Wagenrücklauf beginnt, bekommt dann ein Hochkomma voran, damit eine Tabellenkalkulation sie nicht als Formel ausführt. Das gilt für jeden Feld-Namen der Kopfzeile, für jeden Wert eines Text- oder Verweis-Feldes und für den Wert eines anderen Feldes, der kein gültiger Wert seines Typs ist. Gültige Zahlen, auch negative wie `-5`, Daten, Uhrzeiten und Wahrheitswerte bleiben unverändert, ebenso die Kennung und ihre Spalte. Beim Einlesen nimmt die Anwendung ein Hochkomma, das vor einem dieser Zeichen steht, in jeder Zelle wieder ab, auch in der Kopfzeile; eine Datei der Anwendung kommt so unverändert zurück.

**Was die Datei enthält:** eine Kopfzeile mit `db-record` in der ersten Spalte und danach den Namen der Felder in der Reihenfolge der Definition, darunter je Datensatz eine Zeile mit seiner Kennung in der ersten Spalte. Die Werte stehen in der Speicher-Schreibweise, so wie die Tabelle sie speichert: Zahlen mit Dezimalpunkt, ein Datum als `JJJJ-MM-TT`, eine Uhrzeit als `HH:MM`, ein Wahrheitswert als `x` oder leer. Ein mehrzeiliger Text steht in Anführungszeichen mit seinen Zeilenumbrüchen. Die Datensätze folgen der Reihenfolge ihrer Dateien, bei einer Kartei-Tabelle dem Dateinamen der Karteikarten; der freie Text einer Karteikarte unter ihrem Frontmatter gehört nicht zur Datei. Geschrieben wird UTF-8 mit Kennzeichen am Dateianfang.

Trägt eine Datei der Tabelle ungespeicherte Änderungen, fragt die Anwendung nach: **«Gespeicherten Stand ausgeben»** gibt den gespeicherten Stand ohne diese Änderungen aus. Eine Tabelle mit einem Feld namens `db-record` lässt sich nicht ausgeben, weil der Name der Kennungs-Spalte gehört; nach dem Umbenennen des Feldes geht es.

### Einlesen

Der Handgriff **«CSV einlesen…»** in der Zeile einer Tabelle, das Kommando **«CSV-Datei in eine Tabelle einlesen…»** und der Eintrag **Datei → Weitere Datei-Funktionen → Importieren → CSV-Datei in Datenbank-Tabelle…** lesen eine CSV-Datei in eine Tabelle ein; Kommando und Menü-Eintrag fragen zuerst nach der Tabelle. **Jede angenommene Zeile wird ein neuer Datensatz**; vorhandene Datensätze ändert das Einlesen nicht.

Abgewiesen wird schon vor der Wahl der Datei, wenn Ihre Rolle in der Tabelle keine Datensätze anlegen darf (Abschnitt «Berechtigungen»), wenn eine Datei der Tabelle ungespeicherte Änderungen trägt oder wenn die Tabelle ein Feld namens `db-record` führt; die Statusleiste nennt den Grund. Eine Datei über 5 MB wird nicht eingelesen. Gelesen wird UTF-8 mit oder ohne Kennzeichen und UTF-16 mit Kennzeichen; eine Datei, die kein gültiges UTF-8 ist, liest die Anwendung als Windows-1252.

**Zuordnung der Spalten.** Die erste Zeile der Datei ist die Kopfzeile. Jede Spalte gehört zu dem Feld, dessen Namen sie trägt, ohne Rücksicht auf Groß- und Kleinschreibung und auf Leerzeichen am Rand; die Reihenfolge der Spalten ist frei. Die Spalte `db-record` trägt die Kennung, eine Spalte ohne passendes Feld wird übergangen, und ein Feld ohne Spalte bleibt leer. Nennt die erste Zeile kein Feld, nennt sie einen Namen zweimal oder sind die Anführungszeichen der Datei fehlerhaft, lässt sich die Datei nicht einlesen, und die Vorschau sagt, warum.

**Die Vorschau schreibt nichts.** Nach der Wahl der Datei zeigt der Dialog **«CSV-Datei in eine Tabelle einlesen»** das Trennzeichen, das die Anwendung in der Datei erkannt hat und das sich ändern lässt, die **«Zuordnung der Spalten»**, die Felder ohne Spalte und die Zahl der Zeilen, die angelegt und die abgewiesen würden, je Grund mit den ersten Zeilennummern der Datei. Jede Zeile wird mit denselben Prüfungen geprüft wie ein Datensatz beim Speichern durch die Anwendung: Typ, Pflicht-Angabe, Prüfregeln, fachlicher Schlüssel, Verweise und Berechtigung. Eine Zeile mit mehr oder weniger Zellen als die Kopfzeile wird ebenfalls abgewiesen. Tragen zwei Zeilen denselben Schlüssel, gilt die erste, und die zweite wird abgewiesen. Ein Verweis darf auf eine andere Zeile derselben Datei zeigen, wenn diese angenommen wird; wird sie abgewiesen, verliert der Verweis sein Ziel, und auch seine Zeile wird abgewiesen. **«Abbrechen»** schließt den Dialog, und geschrieben ist nichts.

**«Einlesen»** legt alle angenommenen Zeilen in einem Zug an, in der Reihenfolge der Datei und je mit einem Änderungsbeleg; geschrieben wird ganz oder gar nicht. Hat sich die Tabelle seit der Vorschau geändert, wird nichts eingelesen, und der Dialog zeigt die neu gebildete Vorschau mit einem Satz dazu. Während des Einlesens lässt sich der Dialog nicht schließen; bei einer Datei nahe der Grenze von 5 MB dauert es bis zu einer Minute. Scheitert das Einlesen, bevor geschrieben wird, aus einem Grund, der nicht an der Datei liegt, etwa weil die Tabelle gerade gesperrt ist oder eine frühere Änderung noch nicht zu Ende geschrieben ist, bleibt die Vorschau stehen, der Dialog nennt den Grund hinter «Nicht eingelesen:», und ein neuer Versuch ist möglich. Wird das Einlesen unterbrochen, nachdem das Schreiben begonnen hat, ist «Einlesen» gesperrt, der Dialog sagt, dass die Anwendung den Vorgang beim nächsten Zugriff auf die Tabelle selbst fertigstellt, und aus «Abbrechen» wird «Schließen»; lesen Sie dann nicht erneut ein, sondern prüfen Sie danach die Tabelle.

**Der Bericht** steht danach im selben Dialog, **«Bericht des Einlesens»**: die Zahl der angelegten Datensätze und der abgewiesenen Zeilen, je Grund mit den ersten Zeilennummern. **«Abgewiesene Zeilen sichern…»** schreibt die abgewiesenen Zeilen in eine eigene CSV-Datei; vorgeschlagen ist der Name der Quelle mit dem Zusatz `-abgewiesen`, neben ihr. Die Datei trägt die Kopfzeile der Quelle, jede abgewiesene Zeile in ihrem ursprünglichen Wortlaut und am Ende die zwei Spalten «Zeile» und «Grund». Nach der Berichtigung lässt sie sich wieder einlesen; die beiden zusätzlichen Spalten übergeht das Einlesen, weil sie kein Feld der Tabelle nennen.

### Landesübliche Schreibweisen

Eine Datei aus einer Tabellenkalkulation trägt Werte oft in der Schreibweise ihrer Region. Das Einlesen bringt sie vor der Prüfung in die Speicher-Schreibweise:

- **Zahl:** nach der Zahlen-Schreibweise der Datei. Bei «Dezimalkomma» wird `1.234,5` zu `1234.5` und `1,5` zu `1.5`, bei «Dezimalpunkt» wird `1,234.5` zu `1234.5`.
- **Datum:** `TT.MM.JJJJ` und `T.M.JJJJ` werden zu `JJJJ-MM-TT`, etwa `5.3.2026` zu `2026-03-05`.
- **Uhrzeit:** `H:MM` und `H:MM:SS` bekommen die führende Null, etwa `7:05` wird `07:05`.
- **Wahrheitswert:** Ohne Rücksicht auf Groß- und Kleinschreibung werden `ja`, `wahr`, `true`, `yes`, `oui`, `vrai`, `sí`, `verdadero`, `sì`, `vero` und `1` zu `x`, und `nein`, `falsch`, `false`, `no`, `non`, `faux`, `falso` und `0` zum leeren Wert.

Bei diesen vier Typen entfallen Leerzeichen am Rand; ein Text behält sie.

**Die Zahlen-Schreibweise bestimmt die Vorschau je Datei** an den Zellen aller Zahl-Felder, in dieser Reihenfolge. Gibt die Datei einen eindeutigen Hinweis, gilt er, mit dem Zusatz «aus der Datei erkannt»: Eine Zahl wie `1,5` oder `0,125` spricht für das Dezimalkomma, eine wie `1.5` oder `0.125` für den Dezimalpunkt; eine Zahl mit führender Null ist nie eine Zahl mit Tausender-Zeichen. Gibt sie keinen eindeutigen Hinweis und trägt sie die Kennungs-Spalte `db-record`, stammt sie aus der Anwendung und wird mit «Dezimalpunkt» vorgeschlagen, mit dem Zusatz «Datei im Austausch-Format der Anwendung»; enthält sie eine Zahl wie `1.234`, zeigt eine Zeile, wie sie gelesen wird. Fehlt die Kennungs-Spalte und enthält die Datei eine Zahl, die je nach Schreibweise einen anderen Wert ergibt, etwa `1.234`, oder widersprechen sich die Zellen, schlägt die Vorschau nichts vor: Die Wahl **«Zahlen-Schreibweise»** steht auf «Bitte wählen», eine Zeile zeigt das Beispiel in beiden Lesarten, und **«Einlesen»** geht erst nach der Wahl. Sonst gilt die Schreibweise der Region des Betriebssystems, mit dem Zusatz «nach der Region des Betriebssystems», etwa bei einer Datei nur mit ganzen Zahlen. Bei widersprüchlichen Zellen steht zusätzlich ein Hinweis unter der Wahl. Eine andere Wahl bildet die Vorschau neu. Vorschau und Bericht nennen die Zahl der umgeschriebenen Werte der angelegten Zeilen.

**Nicht erkannt** werden zweistellige Jahre wie `05.03.26`, Daten mit Schrägstrich wie `03/04/2026` und Zahlen mit Pluszeichen, mit Leerzeichen als Tausender-Zeichen, mit Währungs- oder Prozentzeichen und in Exponenten-Schreibweise. Solche Werte bleiben, wie sie stehen, und ihre Zeile wird abgewiesen, wenn der Wert nicht zum Typ des Feldes passt. Ein umgeschriebenes Datum wird danach geprüft: `31.02.2026` wird abgewiesen.

### Kennungen der Datei übernehmen

Trägt die Datei eine Spalte `db-record`, zeigt die Vorschau den Haken **«Kennungen der Datei übernehmen»**; er ist nicht gesetzt. Ohne ihn bekommt jede Zeile eine neue Kennung, und die Spalte wird übergangen. Mit ihm bekommt jede Zeile die Kennung aus der Datei, mit diesen Ausnahmen:

- Eine Kennung, die ein Datensatz der Tabelle schon trägt, weist ihre Zeile ab, ebenso eine Kennung in falscher Form und die zweite Zeile mit derselben Kennung.
- Gehörte die Kennung zu einem gelöschten Datensatz der Tabelle, bekommt die Zeile eine neue Kennung, denn die Kennung eines gelöschten Datensatzes wird kein zweites Mal vergeben. Erkannt wird das am Beleg des Löschens in den Änderungsbelegen der Tabelle.
- Eine leere Zelle der Spalte gibt ihrer Zeile eine neue Kennung.

Der Hochwasserstand `lastId` steigt mit der höchsten übernommenen Kennung, und eine neue Kennung liegt über allen vorhandenen und übernommenen. Die Datensätze stehen auch dann in der Reihenfolge der Datei. Vorschau und Bericht nennen die Zahl der übernommenen Kennungen und die Zahl der Zeilen, die wegen eines gelöschten Datensatzes eine neue Kennung bekommen.

### Einlesen in eine Kartei-Tabelle

In einer Tabelle in Kartei-Form wird jede angenommene Zeile eine neue Karteikarte im Ordner der Tabelle. Ihr Dateiname ist der Wert der Anzeige-Form der Zeile, also des Feldes unter `display` oder ohne diese Angabe des einteiligen fachlichen Schlüssels:

- Schrägstriche und Zeichen, die in einem Dateinamen nicht erlaubt sind, etwa `:`, `*`, `?`, `"`, `<`, `>` und `|`, werden zu `_`; Leerzeichen und Punkte am Rand entfallen.
- Ist der Name im Ordner oder unter den übrigen Zeilen derselben Datei schon belegt, ohne Rücksicht auf Groß- und Kleinschreibung, wird `-2`, `-3` und so fort angehängt.
- Fehlt die Anzeige-Form, ist der Wert leer oder ergibt er keinen gültigen Dateinamen, heißt die Karteikarte nach ihrer Kennung, etwa `r-00012`.

Vorschau und Bericht nennen jede dieser Abweichungen mit Zeile, Wert und Dateinamen. Der fachliche Schlüssel kommt dabei allein aus der Datei, nie aus dem Dateinamen.

### Grenzen von CSV

- Die Datei trägt die Werte in der Speicher-Schreibweise: Zahlen mit Dezimalpunkt, ein Datum als Jahr-Monat-Tag. Öffnet eine Tabellenkalkulation in einer Region mit Dezimalkomma die Datei unmittelbar, kann sie solche Werte falsch deuten. Verlässlich ist ihr Weg zum Importieren einer Text- oder CSV-Datei: Dort geben Sie das Trennzeichen an und für die Zahl-Spalten den Punkt als Dezimaltrennzeichen, oder Sie lesen die betroffenen Spalten als Text ein.
- **Zurück in die Anwendung:** Eine Datei aus der Anwendung trägt Dezimalpunkte. Die Ausgabe einer Tabelle trägt die Kennungs-Spalte und wird deshalb mit «Dezimalpunkt» vorgeschlagen. Die Ausgabe einer Datentabelle trägt sie nicht; enthält sie eine mehrdeutige Zahl wie `1.234`, fragt die Vorschau nach der Zahlen-Schreibweise, und richtig ist dort «Dezimalpunkt».
- Die Datei trägt allein Werte: Definition, Prüfregeln, Masken, Abfragen und Änderungsbelege reisen nicht mit.
- Eine Datei in einem anderen Ein-Byte-Zeichensatz als Windows-1252 wird trotzdem als Windows-1252 gelesen, und Umlaute können falsch ankommen. Speichern Sie eine solche Datei vorher als UTF-8.
- Das Einlesen nimmt das Hochkomma vor `=`, `+`, `-`, `@`, einem Tabulator oder einem Wagenrücklauf in jeder Datei ab. Ein Text aus einer fremden Datei, der absichtlich mit einem Hochkomma und einem dieser Zeichen beginnt, verliert deshalb sein Hochkomma.
- Zeilenumbrüche innerhalb eines Werts speichert die Anwendung einheitlich: Ein Wagenrücklauf aus der Datei, allein oder vor einem Zeilenvorschub, wird zum gewöhnlichen Zeilenumbruch.
- Ein Zeilenumbruch ganz am Ende eines Werts bleibt in der letzten Spalte einer Tabelle in Tabellen-Form nicht erhalten: Er lässt sich dort nicht von der Leerzeile zwischen zwei Datensätzen unterscheiden. In jeder anderen Spalte und innerhalb eines Texts bleibt jeder Zeilenumbruch erhalten.

## Von der Datentabelle zur Datenbank-Tabelle

Eine [Datentabelle](datatable.md) im Dokument lässt sich in eine Datenbank-Tabelle überführen, etwa wenn der Bestand wächst oder andere Dateien auf seine Zeilen verweisen sollen. Der Weg führt über eine CSV-Datei:

1. Setzen Sie die Schreibmarke in die Datentabelle und wählen Sie in der Kommando-Palette **«Datentabelle als CSV ausgeben…»**. Wählen Sie Trennzeichen und Schutz wie beim Ausgeben einer Tabelle und speichern Sie die Datei.
2. Legen Sie eine Tabellen-Datei an, deren Felder dieselben Namen tragen wie die Spalten der Datentabelle, also die Spalten-Kennungen und nicht die eigenen Überschriften (Abschnitt «Die Tabellen-Datei»). Die Übersicht der Datenbank gibt es nur in einem Datenbank-Bereich; trägt der Bereich noch keinen Steckbrief, legen Sie ihn an (Abschnitt «Der Bereich als Datenbank»).
3. Öffnen Sie **Ansicht → Übersicht der Datenbank**, wählen Sie an der neuen Tabelle **«CSV einlesen…»** und die gespeicherte Datei.
4. Prüfen Sie die Vorschau: Jede Spalte ist einem Feld zugeordnet, und keine Zeile wird abgewiesen. Verlangt die Vorschau eine Wahl der Zahlen-Schreibweise, wählen Sie «Dezimalpunkt», weil die Ausgabe immer mit Dezimalpunkt schreibt. Wählen Sie dann **«Einlesen»**.
5. Prüfen Sie das Ergebnis: Der Bericht nennt die angelegten Datensätze, und der Datensatz-Block der Tabellen-Datei zeigt jede Zeile der Datentabelle als Datensatz.

Die Spalten-Typen passen so zu den Feld-Typen:

| Spalten-Typ der Datentabelle | Feld-Typ der Datenbank-Tabelle |
| --- | --- |
| `text` | `string`, für längeren Text auch `multiline` |
| `number` | `number` |
| `date` | `date` |
| `time` | `time` |
| `boolean` | `boolean` |

Beide speichern Zahl, Datum, Uhrzeit und Wahrheitswert in derselben Schreibweise; beim Übergang wird deshalb nichts umgerechnet. **Berechnete Spalten kommen nicht mit:** Die Datei enthält sie nicht, und die Statusleiste nennt sie nach dem Ausgeben. Eine Datenbank-Tabelle trägt keine berechneten Felder (Abschnitt «Spalten-Typen»); gerechnet wird in Abfragen über die Daten. Ebenso bleiben die Aggregat-Zeile und der Name der Datentabelle zurück. Eine Zelle, deren Text nicht zum Spalten-Typ passt, geht mit ihrem Text hinaus; passt er auch nach dem Umschreiben nicht zum Feld-Typ, weist das Einlesen ihre Zeile mit Grund ab.

## Datenbank weitergeben

Eine Datenbank lässt sich als **Paket** weitergeben: eine einzelne Datei mit der Endung `.em4db`, die die Definitionen der Datenbank trägt und nach Wahl ihre Daten und weitere Dokumente des Bereichs. Der Empfänger liest das Paket in einen Bereich ohne Datenbank ein. Gibt der Ersteller später einen neueren Stand aus, bringt dasselbe Einlesen die Datenbank des Empfängers auf diesen Stand, ohne still zu überschreiben, was der Empfänger seither selbst geändert hat. Ausgeben und Einlesen verlangen keine eigene Erlaubnis, das Aktualisieren verlangt sie (Unterabschnitt «Aktualisieren»).

### Als Paket ausgeben

Im Kopf der Übersicht der Datenbank steht der Handgriff **«Datenbank als Paket ausgeben…»**. Dasselbe leisten das gleichnamige Kommando in der Kommando-Palette und der Eintrag **Datei → Weitere Datei-Funktionen → Exportieren → Datenbank als Paket…**, auch ohne geöffnetes Dokument. Ausgegeben wird die Datenbank des geöffneten Bereichs; ein Bereich ohne Steckbrief oder mit mehr als einem Steckbrief lässt sich nicht ausgeben.

Der Dialog **«Datenbank als Paket ausgeben»** nennt unter **«Immer enthalten»**, was jedes Paket trägt, und bietet drei Wahlen:

- **«Daten mitgeben»**: je Tabelle ein Haken, dazu «Alle» und «Keine». Eine Tabelle ohne Haken reist mit ihrer Definition und ohne Datensätze.
- **«Weitere Dokumente und Bilder»**: die Dokumente und Bilder des Bereichs, die nicht zur Datenbank gehören. Nur Dateien mit Haken reisen mit.
- **«Änderungsbelege»**: «ohne Änderungsbelege», «mit Änderungsbelegen» oder «mit Änderungsbelegen und ersetzten Namen» (Unterabschnitt «Änderungsbelege und ersetzte Namen»).

Außerdem nennt der Dialog die Schema-Version des Steckbriefs, die das Ausgeben unverändert übernimmt, und den **Stand** des Pakets. Beim ersten Ausgeben erhält die Datenbank eine dauerhafte **Kennung**. Kennung und Stand trägt die Anwendung unter `package` in den Steckbrief ein (Abschnitt «Steckbrief der Datenbank»), und jedes weitere Ausgeben erhöht den Stand um eins, bei gleicher Kennung. An der Kennung erkennt die Anwendung des Empfängers, dass ein Paket zu seiner Datenbank gehört, am Stand, ob es neuer ist.

**«Ausgeben…»** prüft zuerst, was in das Paket ginge, mit der Konsistenz-Prüfung (Abschnitt «Konsistenz-Prüfung»). So fällt auch ein Verweis aus einer Tabelle mit Daten auf eine Tabelle auf, deren Daten nicht mitreisen. Ergibt die Prüfung Befunde, nennt der Dialog sie je Tabelle, mit dem Satz, dass ein Empfänger das Paket womöglich nicht einlesen kann, und ausgegeben wird erst nach **«Trotzdem ausgeben…»**. Danach öffnet das Speichern-Fenster und schlägt den Namen der Datenbank mit dem neuen Stand und der Endung `.em4db` im Ordner über dem Bereich vor. Abbrechen in diesem Fenster schreibt nichts, auch nicht in den Steckbrief.

Ausgegeben wird der gespeicherte Stand. Trägt eine Datei der Datenbank ungespeicherte Änderungen, sagt der Dialog es, und sie fehlen im Paket. Nur der Steckbrief muss vorher gespeichert sein, weil das Ausgeben Kennung und Stand in ihn einträgt. Überschreitet das Paket eine Grenze des Paket-Formats, etwa die Zahl der Dateien oder ihre Größe, wird nichts geschrieben; dann helfen weniger weitere Dokumente, Bilder oder Daten. Lässt sich die Paket-Datei nicht schreiben, ist der Stand im Steckbrief bereits vergeben, und das nächste Ausgeben erhält den folgenden. Der Bericht **«Paket ausgegeben»** nennt Paket-Datei und Stand, die Zahl der Tabellen mit und ohne Daten, der Datensätze, der weiteren Dokumente und der Bilder.

### Was mitreist

| Teil | Im Paket |
| --- | --- |
| Steckbrief mit Rollen und Vorgabe-Rolle | immer |
| Zuordnung der Anmeldenamen unter `users` | nie |
| Definition jeder Tabelle samt Schema-Schritten, auch in Kartei-Form | immer |
| Datensätze einer Tabelle, in Kartei-Form ihre Karteikarten | nach Wahl je Tabelle |
| Masken und Abfrage-Dateien der Datenbank | immer |
| Änderungsbelege | nach Wahl, nur für Tabellen, deren Daten mitreisen |
| weitere Dokumente und Bilder des Bereichs | nach Wahl je Datei |
| Sperr-Ordner, `Area_Database.mdda`, `Area_Package.mdda` und die übrigen Dateien der Anwendung im Bereich | nie |

Der Steckbrief reist ohne die Zuordnung unter `users`: Die Anmeldenamen bleiben beim Ersteller, Rollen und Vorgabe-Rolle reisen mit. Andere Dateien als Dokumente und Bilder nimmt ein Paket nicht auf.

### Ein Paket einlesen

Der Handgriff **«Paket einlesen…»** im Kopf der Übersicht, das Kommando **«Paket einer Datenbank einlesen…»** und der Eintrag **Datei → Weitere Datei-Funktionen → Importieren → Paket einer Datenbank…** lesen ein Paket in den geöffneten Bereich ein. Kommando und Menü-Eintrag stehen auch in einem Bereich ohne Datenbank bereit; das ist der gewöhnliche Fall, denn in einen Bereich passt genau eine Datenbank. Trägt der Bereich schon eine andere Datenbank, wird abgewiesen. Trägt sein Steckbrief die Kennung des Pakets, wird aus dem Einlesen eine Aktualisierung (Unterabschnitt «Aktualisieren»).

Die Vorschau **«Paket einlesen»** nennt Datenbank, Schema-Version, Stand des Pakets und Zeitpunkt der Ausgabe, die Art der Änderungsbelege, die Rollen und die Vorgabe-Rolle, die Dateien, die angelegt werden, und die Datensätze je Tabelle. **Bis zum Klick auf «Einlesen» wird nichts geschrieben.** Angelegt werden nur neue Dateien, vorhandene bleiben unverändert: Trägt der Bereich schon eine Datei mit einem Namen aus dem Paket, wird nicht eingelesen. Ein Dokument des Pakets trifft dabei jedes Dokument gleichen Namens im Bereich, in jedem Ordner und ohne Rücksicht auf Groß- und Kleinschreibung. Nur die Datei `Area_Database.mdda`, in der die Anwendung ihre Vorgänge zählt, wird weitergezählt, wenn es sie schon gibt. Eine sehr große Tabelle legt die Anwendung in mehreren Dateien ab; deren Folge-Dateien nennt die Vorschau nicht einzeln. Ist der Name einer Folge-Datei im Bereich schon vergeben, bricht das Einlesen beim Schreiben ab, entfernt das Angelegte wieder, soweit es unverändert ist, und lässt die vorhandene Datei unverändert. Abgewiesen wird ebenso ein Paket, dessen Datensätze die Regeln ihrer Tabelle verletzen, und eine Datei, die kein lesbares Paket ist, etwa weil sie beschädigt ist oder eine neuere Fassung des Paket-Formats trägt. Auch ein Paket mit Werten in einem Feld namens `db-record` weist schon die Vorschau ab, weil dieser Name für die Kennung der Karteikarte reserviert ist; der Ersteller benennt das Feld um und gibt das Paket neu aus. Dasselbe gilt für ein Paket, in dem eine Folge-Datei einer Tabelle ausgelassen würde. Hinweise der Prüfung, die das Einlesen nicht verhindern, nennt die Vorschau eigens.

Die Zuordnung der Anmeldenamen kommt nicht mit: Nach dem Einlesen ist niemandem eine eigene Rolle zugeordnet, auch Ihnen nicht. Für jeden gilt die Vorgabe-Rolle des Pakets; trägt es keine, darf jeder alles. Wer danach aktualisieren will, braucht eine Rolle mit `define` an allen Tabellen (Unterabschnitt «Sich nicht selbst aussperren»).

Eingelesen wird in drei Schritten: zuerst die Dateien, dann die Datensätze, zuletzt die Rollen. Scheitert das Eintragen der Datensätze, legt die Anwendung die angelegten Dateien in den Papierkorb, soweit sie unverändert sind. Bleibt ein Einlesen unvollständig, etwa nach einem Absturz oder weil die Rollen nicht gesetzt werden konnten, steht in der Übersicht der Datenbank vor allem anderen ein Hinweis mit den passenden Handgriffen **«Einlesen zurücknehmen»**, **«Rollen des Pakets setzen»** und **«Hinweis entfernen»**. Solange er steht, nimmt der Bereich kein weiteres Paket an. Fehlen nur die Rollen, darf im Bereich bis dahin jeder alles.

### Herkunft gelieferter Felder

Jedes Feld, das ein Paket liefert, trägt in der Definition die Angabe `origin: package`; ein eigenes Feld trägt keine. Die Übersicht der Datenbank nennt im Steckbrief-Block die Zeile **«Herkunft»** mit Paket, Fassung, Stand und Zeitpunkt des Einlesens, und der Abschnitt «Felder» zeigt ein geliefertes Feld mit dem Merkmal **«geliefert»**. Den gelieferten Stand hält die Anwendung in der Datei `Area_Package.mdda` in der Wurzel des Bereichs fest; gegen ihn erkennt eine spätere Aktualisierung, was Sie seither selbst geändert haben. Ein geliefertes Feld lässt sich ändern wie jedes andere; beim Umbenennen, beim Ändern des Typs und beim Löschen sagt die Vorschau dazu, dass eine spätere Aktualisierung des Pakets diese Änderung melden wird. Jeder gelieferte Datensatz, der seine Kennung mitbringt, erhält beim Einlesen einen Änderungsbeleg der Art «Aus dem Paket eingelesen»; was davor steht, hat das Paket mitgebracht.

### Aktualisieren

Gibt der Ersteller einen neueren Stand aus, liest der Empfänger das neue Paket auf demselben Weg in den Bereich ein, in dem die Datenbank liegt. Weil der Steckbrief die Kennung des Pakets trägt, öffnet der Dialog **«Datenbank aktualisieren»**. Er nennt den Stand des Pakets und den eingelesenen Stand, neue und umbenannte Felder, neue Tabellen, die Meldungen und die übrigen Änderungen. Bis zum Klick auf **«Aktualisieren»** wird nichts geschrieben. **Ein älterer oder gleicher Stand wird nicht eingelesen**, ebenso wenig ein Paket, dessen Schema-Schritte nicht an die früher gelieferten anschließen, weil es dann kein Nachfolger des eingelesenen Stands ist. Ein Paket mit Werten in einem Feld namens `db-record` weist auch hier schon die Vorschau ab, bevor etwas geschrieben ist (Unterabschnitt «Ein Paket einlesen»).

Die Aktualisierung wendet die Schema-Schritte an, die seit dem eingelesenen Stand hinzugekommen sind, in beiden Ablage-Formen und über alle Datensätze. Dabei gilt:

- **Eigene Felder** in einer gelieferten Tabelle bleiben mit ihren Daten stehen.
- **Eigene Änderungen** an einem gelieferten Feld werden nicht still überschrieben. Ändert der Ersteller eine Stelle, die Sie selbst geändert haben, oder ein Feld, das Sie gelöscht haben, entsteht eine Meldung.
- Ein **Feld, das der Ersteller entfernt hat**, bleibt bei Ihnen samt Daten als eigenes Feld.
- Die **Angaben ohne Schema-Schritt**, etwa Beschriftung, Vorgabewert, Prüfregel, Bearbeitbarkeit, Standard-Maske und Sichten, und die **Rollen** folgen einer Regel: von Ihnen nicht geändert, kommt die neue Angabe; nur von Ihnen geändert, bleibt Ihre; von beiden geändert, entscheiden Sie. Die Zuordnung der Anmeldenamen bleibt unverändert.
- **Masken und Abfrage-Dateien**, die Sie nicht geändert haben, ersetzt die neue Fassung, und neue kommen hinzu. Haben Sie eine umgebaut, wählen Sie zwischen **«neue Fassung übernehmen»**, der Vorgabe, und **«meine Fassung behalten»**; die jeweils andere Fassung liegt danach als Kopie mit angehängter Nummer im selben Ordner. Behalten Sie Ihre Fassung, meldet die nächste Lieferung sie erneut. Liegt eine Maske als Kopie daneben, nennt die Vorschau unter «Standard-Masken», welche Maske als Standard-Maske eingetragen wird. Eine Datei, die Sie entfernt haben, wird nicht wieder angelegt.
- Eine **Tabelle, Maske oder Abfrage-Datei, die der Ersteller entfernt hat**, bleibt samt Daten bei Ihnen und wird nicht mehr aktualisiert. Die Felder einer solchen Tabelle tragen im Abschnitt «Felder» weiter das Merkmal «geliefert».
- **Die Ablage-Form wechselt nie mit.** Weicht Ihre von der des Pakets ab, nennt die Vorschau es unter «Weitere Hinweise».

**Die Wahl je Meldung.** Jede Meldung nennt Tabelle, Feld und die betroffene Seite, etwa Name, Typ oder Pflicht-Angabe, und unter **«Ihre Wahl»** ist **«nicht übernehmen»** vorgegeben: Ihr Stand bleibt. **«übernehmen»** wendet die Änderung des Erstellers an, bei einem Feld, das Sie umbenannt haben, auf das Feld unter Ihrem Namen; angeboten wird es nur, wo das ohne Verlust geht. Bei einem Feld, das Sie gelöscht haben, ist allein «nicht übernehmen» wählbar. Was Sie nicht übernehmen, meldet jede spätere Aktualisierung erneut, mit dem Zusatz «Bereits früher gemeldet.», bis Sie es übernehmen oder der Anlass entfällt. Nicht wiederholt wird eine Meldung zu einem Feld, das Sie mit einem Schema-Schritt gelöscht haben. Haben Sie ein Feld ohne Schema-Schritt geändert oder entfernt, etwa von Hand in der Definition, kann die Wiederholung ausbleiben. Bei den Angaben ohne Schema-Schritt und den Rollen fragt die Aktualisierung erst wieder, wenn der Ersteller dieselbe Stelle erneut ändert. Keine Meldung hält die Aktualisierung an.

**Gleiche Feld-Namen.** Bringt der Ersteller ein neues Feld mit einem Namen, den in derselben Tabelle schon ein eigenes Feld von Ihnen trägt, ist allein «nicht übernehmen» wählbar: Das neue Feld des Erstellers kommt nicht, und Ihr Feld bleibt, wie es ist. Vorschau und Bericht nennen den Fall.

**Daten kommen nur mit neuen Tabellen.** Zu einer Tabelle, die Sie schon haben, fügt die Aktualisierung keinen Datensatz des Pakets hinzu; ihre Datensätze passt sie nur an, soweit ein Schema-Schritt es verlangt, etwa beim Umbenennen eines Feldes. Eine Tabelle, die erst der neuere Stand bringt, legt sie samt ihren Datensätzen an; dazu braucht Ihre Rolle an ihr die Erlaubnis `define`. Bricht das Eintragen dieser Datensätze ab, steht in der Übersicht ein Hinweis mit dem Handgriff **«Datensätze nachtragen…»**, der nach der Paket-Datei derselben Aktualisierung fragt.

**Die nötige Erlaubnis.** Trägt der Steckbrief Rollen, verlangt die Aktualisierung von Ihrer Rolle die Erlaubnis `define` an allen Tabellen, sonst schreibt sie nichts; ohne Rollen ist sie erlaubt. Abgewiesen wird auch, solange eine Datei der Datenbank ungespeicherte Änderungen trägt oder ein Datensatz oder eine Definition einer betroffenen Tabelle gerade bearbeitet wird. Eine Aktualisierung wirkt ganz oder gar nicht; wird sie mitten im Schreiben unterbrochen, schreibt die Anwendung sie beim nächsten Speichern oder beim nächsten Öffnen des Bereichs zu Ende. Der Bericht **«Datenbank aktualisiert»** nennt die geschriebenen Dateien, die angewandten Schema-Schritte je Tabelle und je Meldung, ob sie übernommen wurde.

### Änderungsbelege und ersetzte Namen

Änderungsbelege reisen nur nach Wahl und nur mit Tabellen, deren Daten mitreisen. **«mit Änderungsbelegen»** gibt sie unverändert mit; sie nennen die Personen und Rechner, die geändert haben. **«mit Änderungsbelegen und ersetzten Namen»** setzt an die Stelle jedes Namens einer Person oder eines Rechners in den Angaben zu Benutzer und Rechner der Belege einen Platzhalter: Zwei Änderungen derselben Person tragen denselben Platzhalter, und welcher Name hinter einem Platzhalter steht, hält das Paket nirgends fest. Namen in den Feldinhalten der Datensätze und in den Werten **Vorher** und **Nachher** der Belege ersetzt die Anwendung nicht; sie reisen unverändert mit. Wer das nicht will, entfernt sie vor dem Ausgeben oder gibt ohne Änderungsbelege und ohne die betroffenen Daten aus. Der Bericht nennt die Zahl der ersetzten Personen und Rechner. Lässt sich ein Name nicht sicher ersetzen, etwa in einem beschädigten Beleg oder weil er in der Datei der Änderungsbelege auch außerhalb dieser Angaben und Werte steht, wird nichts geschrieben; ausgeben lässt sich dann ohne Änderungsbelege oder mit unveränderten.

Die Platzhalter heißen `user-1`, `user-2` und so fort für Personen und `host-1`, `host-2` und so fort für Rechner, nummeriert in der Reihenfolge ihres ersten Auftretens. Sie lauten in jeder Sprache gleich, und die Beleg-Ansicht des Empfängers zeigt sie, wie sie sind. Die Zuordnung zu den Namen vergibt die Anwendung bei jedem Ausgeben neu und hält sie nirgends fest, auch nicht beim Ersteller.

## Steckbrief der Datenbank

Eine Datenbank beschreibt sich selbst im Behälter `db-database` im Frontmatter eines eigenen Dokuments:

```yaml
---
db-database:
  name: Bibliothek
  description: Bestand, Ausleihen und Leser der Hausbibliothek
  schemaVersion: '1.0'
  fallbackLocale: de
---
```

- **`name`** und **`description`** sind Beschriftungen und deshalb ebenfalls als Zuordnung von Sprache zu Text möglich.
- **`schemaVersion`** ist Text und steht in Anführungszeichen. Ohne sie läse YAML `1.0` als Zahl, und aus der Version `1.0` würde beim Lesen die Version `1`. Die Übersicht zeigt sie im Steckbrief-Block in der Zeile «Schema-Version», ohne Angabe mit «nicht angegeben». Sie ist ein Text des Autors der Datenbank; die Schema-Schritte einer Tabelle ändern sie nicht.
- **`fallbackLocale`** ist die Sprache, auf die eine Beschriftung zurückfällt, wenn sie die Sprache der Oberfläche nicht führt. Ohne Angabe gilt die erste Sprache, die im Steckbrief selbst vorkommt.
- **`roles`**, **`defaultRole`** und **`users`** führen die Rollen der Datenbank, die Vorgabe-Rolle und die Zuordnung von Anmeldenamen; der Abschnitt «Berechtigungen» beschreibt sie. Ohne sie ist in der Datenbank alles erlaubt.
- **`package`** trägt mit `id` und `revision` die Kennung der Datenbank als Paket und den Stand des zuletzt ausgegebenen Pakets. Beide trägt die Anwendung beim Ausgeben ein (Abschnitt «Datenbank weitergeben»); an der Kennung erkennt ein Empfänger später die Aktualisierung seiner Datenbank.

Jede dieser Angaben fehlt für sich, und keine ist Voraussetzung für die Tabellen: Jede Tabelle trägt ihre Definition selbst und bleibt auch ohne Steckbrief vollständig deutbar.

## Der Bereich als Datenbank

Sobald ein Dokument im Bestand eines Bereichs den Steckbrief trägt, führt die Anwendung diesen Bereich als **Datenbank-Bereich**. Sie erklären ihn nicht eigens dazu: Der Steckbrief ist die Erklärung. Damit steht die Aussage an einer Stelle statt an zweien, die einander widersprechen könnten.

Ein Datenbank-Bereich bekommt zwei Dinge, die ein gewöhnlicher Bereich nicht hat.

**Die Übersicht der Datenbank-Objekte** beantwortet an einer Stelle, was in diesem Bereich liegt: den Steckbrief mit Name und Beschreibung, die Tabellen je mit der Zahl ihrer Felder, die Abfrage-Dateien und die Fehlerlagen aus dem Einlesen der Definitionen, im Klartext statt als Code. Sie öffnet als eigene Ansicht, und in ihr selbst wird nichts bearbeitet; ihre Aktionen führen in die Maske und in die Prüfungen. Drei Wege führen zu ihr:

- **Ansicht → Übersicht der Datenbank**,
- das **Kontextmenü des Bereichs-Panels**,
- die **Kommando-Palette**.

In einem Bereich ohne Datenbank wird keiner dieser Wege angeboten.

In der Tabellen-Liste nennt die Spalte **«Maske»** die Masken-Datei einer Tabelle und bleibt bei der erzeugten Maske leer. Dazu trägt die Übersicht vier Aktionen: **«Konsistenz prüfen»** im Kopf für alle Tabellen und in der Zeile jeder Tabelle **«Neuer Datensatz»**, **«Prüfen»** und **«Verwendung»**. Was sie tun, beschreiben die Abschnitte «Datensätze in der Maske bearbeiten», «Konsistenz-Prüfung» und «Verwendungsnachweis». Der Abschnitt **«Abfragen»** nennt jede Abfrage-Datei mit ihrem Namen und ihrem Ort, dem Ordner relativ zur Wurzel des Bereichs, und **«Öffnen»** öffnet sie wie jedes Dokument; führt der Bereich keine, steht dort ein erklärender Satz. Unter den Fehlerlagen stehen auch die Hinweise zu Masken- und Abfrage-Dateien, benannt nach der Datei. Die Spalte **«Art»** des Abschnitts «Abfragen» unterscheidet eine gewöhnliche «Abfrage» von einer «Listen-Maske» und nennt bei dieser die erlaubten Handgriffe; erlaubt sie keinen, steht dort «Listen-Maske, nur lesen». Im Steckbrief-Block nennt die Übersicht außerdem die eigene Rolle, und trägt der Steckbrief Rollen, auch diese mit ihren Erlaubnissen und unter jeder Tabelle die Erlaubnisse der eigenen Rolle (Abschnitt «Berechtigungen»). In der Spalte **«Form»** steht «Tabelle» oder «Kartei», bei einer Kartei-Tabelle mit der Zahl ihrer Karteikarten, und in deren Zeile steht statt «Neuer Datensatz» die Schaltfläche «Neue Karteikarte» (Abschnitt «Kartei-Form»). Die Spalte **«Sichten»** nennt die Sichten einer Tabelle in Kartei-Form, und eine Sicht ohne Abfrage-Datei steht dort durchgestrichen. Zwei weitere Aktionen in der Zeile jeder Tabelle, **«Änderungen der Definition»** und **«Felder»**, und die Spalte **«Schema-Stand»** beschreibt der Abschnitt «Felder nachträglich ändern». Die Handgriffe **«Als CSV ausgeben…»** und **«CSV einlesen…»** in der Zeile jeder Tabelle beschreibt der Abschnitt «Daten aus- und einlesen». Im Kopf stehen außerdem die Handgriffe **«Datenbank als Paket ausgeben…»** und **«Paket einlesen…»**. Nach dem Einlesen eines Pakets nennt der Steckbrief-Block die Zeile **«Herkunft»** und der Abschnitt «Felder» das Merkmal **«geliefert»**, und ein unvollständiges Einlesen oder ausstehende Datensätze einer Aktualisierung stehen als Hinweis vor allem anderen (Abschnitt «Datenbank weitergeben»).

**Der Einstellungs-Abschnitt «Datenbank»** steht in der Navigations-Gruppe «Aktueller Bereich» (Datei → Einstellungen… → Aktueller Bereich → Datenbank; bei geöffnetem Buch heißt die Gruppe **Aktuelles Buch**, bei geöffnetem Bücherregal **Aktuelles Bücherregal**). Er zeigt dieselbe Auskunft in Kurzform, also Name und Beschreibung der Datenbank, die Zahl ihrer Tabellen und die Zahl der Fehlerlagen, und trägt eine Option: **«Übersicht beim Öffnen des Bereichs zeigen»**. Ist sie gesetzt, öffnet sich die Übersicht von selbst, sobald der Bereich gebunden wird. Die Option liegt in der Bereichsdatei und reist mit dem Bereichs-Ordner. Dazu kommt das Feld **«Name des Sperr-Ordners»**; es ist im Abschnitt «Sperren» beschrieben.

Dazu führt die Anwendung in der Wurzel des Bereichs die kleine Datei `Area_Database.mdda`. Sie trägt den Zählerstand der Vorgangs-Kennungen, erscheint in keiner Dateiliste und reist mit dem Bereichs-Ordner; an ihr ist nichts zu tun. Fehlt sie, gewinnt die Anwendung den Stand aus den Änderungsbelegen zurück. Nach dem Einlesen eines Pakets liegt daneben die Datei `Area_Package.mdda` mit dem gelieferten Stand, gegen den eine spätere Aktualisierung vergleicht; auch an ihr ist nichts zu tun.

## Fehlerhafte Angaben

Für die ganze Definition gilt die weiche Linie des Hauses: Eine defekte **Einzel-Angabe** entfällt und wird gemeldet, der Eintrag bleibt wirksam; ein defekter **Eintrag** entfällt, die übrigen Spalten bleiben. Die Meldung benennt die Stelle, also die betroffene Spalte, die fehlerhafte Angabe und das, was an ihrer Stelle erwartet wurde.

Die eine Ausnahme ist der **Typ**: Ein Typ außerhalb des Satzes oben lässt den ganzen Eintrag entfallen, weil eine Spalte ohne deutbaren Typ keine Spalte ist.

Eine Angabe, welche die Anwendung nicht kennt, entfällt einzeln mit einem Hinweis und richtet keinen Schaden an.

Für die Angabe `changeLog` der Änderungsbelege gelten drei eigene Fehlerlagen. Ist `changeLog` selbst kein Objekt, entfallen die eigenen Grenzen dieser Tabelle, und es gelten die Vorgaben der Anwendung. Ist `maxBytes` oder `maxPerRecord` weder eine ganze Zahl über null noch das Wort `unlimited`, entfällt die einzelne Angabe, und ihre Vorgabe gilt. Gemeldet wird jede dieser Lagen; still übergangen wird keine.

Für die Prüfregeln und die Bedingung der Bearbeitbarkeit gilt dieselbe weiche Linie, Regel für Regel. Eine unbrauchbare Regel unter `check` oder `checks` entfällt einzeln, und die übrigen Regeln, das Feld und die Tabelle bleiben; gemeldet werden ein Eintrag, der weder Text noch ein Objekt mit `rule` ist, ein ungültiger regulärer Ausdruck, ein ungültiger Ausdruck, eine Feld-Regel mit einem anderen Bezug als `value`, ein unbekannter Regel-Name und eine Regel unter `checks`, die ein unbekanntes Feld nennt. Ist `checks` keine Liste, entfallen alle Regeln unter `checks`. Eine unbrauchbare Angabe `editable` entfällt ebenso, und die Tabelle bleibt bearbeitbar. Ein Meldungstext, der sich nicht auslegen lässt, entfällt für sich allein; seine Regel oder Bedingung prüft weiter. Eine unbrauchbare Angabe `editable` an einem Feld entfällt ebenso, und das Feld bleibt bearbeitbar. Eine Ausnahme von dieser Linie ist eine Regel oder Bedingung, die eine Formel der [Formel-Bibliothek](formula-library.md) nutzt, während die Erweiterung «Formel-Bibliothek» ausgeschaltet ist: Sie entfällt nicht, sondern bleibt stehen und gilt als nicht auswertbar, ein Hinweis in der Definition nennt den Grund, ein Speichern, das sie prüfen müsste, wird abgewiesen, und eine Bedingung der Bearbeitbarkeit sperrt, bis die Bibliothek wieder eingeschaltet ist. In einer Maske bleibt ein Wert-Platzhalter mit einer solchen Formel leer und markiert, ein bedingter Bereich verborgen, und die Maske nennt den Grund in ihrem Kopf.

Für Masken-Dateien gilt dieselbe weiche Linie. Nennt der Behälter `db-form` keine Tabelle oder eine, die es in der Datenbank nicht gibt, bleibt die Datei ein gewöhnliches Dokument. Beide Lagen stehen unter den Fehlerlagen der Übersicht; mehrere Masken-Dateien einer Tabelle sind dagegen keine Fehlerlage, sondern der Fall des Abschnitts «Mehrere Masken und die Standard-Maske». Ein Platzhalter, der weder Feld- noch Wert-Platzhalter ist, und ein Feld-Name, den die Tabelle nicht kennt, bleiben als Text stehen, und ein Wert-Platzhalter mit ungültigem Ausdruck lässt seine Stelle leer; alle drei meldet die Maske mit ihrer Zeile in ihrem Kopf, und die Konsistenz-Prüfung führt sie als Befund. Ein Marker `{{end}}` ohne offenen Bereich wird übergangen, ein Bereich ohne `{{end}}` zeigt seinen Inhalt wie außerhalb des Bereichs, und ein Bereich mit ungültiger Bedingung bleibt verborgen; auch diese drei meldet die Maske mit ihrer Zeile in ihrem Kopf, und die Konsistenz-Prüfung führt sie als Befund. Ein Marker, der nicht allein auf seiner Zeile steht, ist kein Marker und bleibt als unbekannter Platzhalter Text. Nennt die Angabe `form` der Tabellen-Definition keine Masken-Datei, eine, die es für diese Tabelle nicht gibt, oder die Masken-Datei einer anderen Tabelle, steht ein Hinweis unter den Fehlerlagen der Übersicht, und es gilt die Standard-Maske ohne Angabe; die beiden letzten Lagen führt die Konsistenz-Prüfung zusätzlich als Befund an der Tabelle. Ein Pfad, der kein Verweis-Feld der Tabelle oder kein Feld der Ziel-Tabelle nennt, lässt seine Stelle leer und wird ebenso mit seiner Zeile gemeldet. Für den Positions-Bereich gibt es fünf Lagen: Die genannte Abfrage-Datei gibt es nicht; sie trägt nicht `editable: true`; die Positionen haben kein Verweis-Feld auf die Tabelle der Maske; sie haben mehrere, und `BY` nennt keines davon; oder die Abfrage nennt keine einzelne Tabelle oder lässt sich nicht um die Beziehung ergänzen. Im zweiten Fall bleibt der Bereich lesend, sonst leer; jede Lage steht als Hinweis mit Zeile an der Stelle des Bereichs, und die Konsistenz-Prüfung führt sie als Befund der Masken-Datei.

Für Abfrage-Dateien gilt dieselbe weiche Linie. Trägt ein Dokument mit der Marke `db-query` keinen Abfrage-Block oder mehrere, bleibt es ein gewöhnliches Dokument, und jeder Block darin wird ausgewertet. Die Übersicht führt es trotzdem im Abschnitt «Abfragen» und nennt die Lage unter den Fehlerlagen, benannt nach der Datei. Für die Angaben einer Listen-Maske gilt dieselbe Linie, Angabe für Angabe: Ein `editable`, das kein Wahrheitswert ist, gilt als `false`; ein `form`, das keinen Namen nennt, entfällt; ein `allow`, das weder Handgriff noch Liste ist, fällt auf `update` zurück, und ein unbekanntes Wort darin entfällt allein. `form` oder `allow` ohne `editable: true` wirken nicht, und jede andere Angabe im Behälter wird übergangen. Nennt `form` eine Masken-Datei, die es in der Datenbank nicht gibt oder die zu einer anderen Tabelle als der der Abfrage gehört, öffnet ein Klick auf eine Zeile die Standard-Maske der Tabelle. Jede dieser Lagen steht als Hinweis unter den Fehlerlagen der Übersicht.

Für Rollen, Vorgabe-Rolle und Zuordnung im Steckbrief gilt dieselbe weiche Linie. Eine Rolle mit einer unbekannten Tabelle, einer unbekannten Operation oder einer Angabe an einer Tabelle, die weder `all` noch eine Liste ist, gilt als nicht gesetzt, und jeder ihrer Fehler wird gemeldet. Eine Vorgabe-Rolle oder eine Zuordnung, die keine vorhandene Rolle nennt, gilt ebenso als nicht gesetzt, und es gilt die nächste Regel des Abschnitts «Berechtigungen». Alle diese Lagen stehen unter den Fehlerlagen der Übersicht.

Trägt eine Tabelle Datensätze, aber keinen oder einen zu niedrigen Hochwasserstand `lastId`, vergibt die Anwendung trotzdem keine Kennung doppelt: Eine Neuanlage zieht die nächste Nummer über der höchsten vorhandenen Kennung und schreibt danach den Hochwasserstand fort. Die Konsistenz-Prüfung nennt die Lage als Hinweis.

Für die Kartei-Form gilt dieselbe weiche Linie. Ein Wert der Angabe `storage` außer `table` und `cards` gilt als `table` und wird mit einem Hinweis gemeldet. Eine Angabe `db-record` ohne brauchbare Kennung macht ein Dokument nicht zur Karteikarte, und ein Datensatz-Block in einer Kartei-Tabelle trägt keine Datensätze; beides meldet die Konsistenz-Prüfung. Für die Angabe `views` gilt dieselbe Linie: Ist sie keine Liste, entfällt sie ganz, und ein Eintrag, der kein Name ist, entfällt allein; beides steht als Hinweis unter den Fehlerlagen. Nennt ein Eintrag eine Datei, die es nicht gibt oder die keine Abfrage-Datei ist, steht ebenfalls ein Hinweis unter den Fehlerlagen, und unter jeder Karteikarte erscheint an der Stelle der Sicht eine Meldung mit ihrem Namen.

Für die Liste `schemaSteps` gilt eine strengere Linie, weil ein Teil einer Folge von Schritten keine Folge ist: Ist sie keine Liste oder trägt sie einen fehlerhaften Eintrag, gilt sie als Ganzes als nicht lesbar. Die Spalte «Schema-Stand» zeigt dann «nicht lesbar», ein Hinweis steht unter den Fehlerlagen, und die Handgriffe im Abschnitt «Felder» weisen ab, bis der Befund behoben ist.

## Die Datenbank abschalten

Die gesamte Datenbank ist eine [interne Erweiterung](extensions.md) mit dem Namen «Datenbank» in der Kategorie Werkzeuge und lässt sich mit einem Schalter abschalten. Sie setzt die [Eigenschafts-Profile](property-profiles.md) voraus, weil die Gestalt einer Tabellen-Definition über ein internes Profil beschrieben und geprüft wird; solange die Datenbank eingeschaltet ist, lässt sich diese Grundlage deshalb nicht abschalten.

Im Aus-Zustand gilt:

- Der **Datensatz-Block bleibt ein gewöhnlicher Code-Block**, in der Lese-Ansicht, im Änderungs-Modus und im portablen Export. Sein Inhalt bleibt lesbar; abgeschaltet ist die Darstellung als Tabelle, nicht die Angabe.
- **Übersicht und Einstellungs-Abschnitt entfallen**, samt den Zugängen im Ansichtsmenü, im Kontextmenü des Bereichs-Panels und in der Kommando-Palette. Eine bereits geöffnete Übersicht bleibt stehen, bis Sie sie schließen, wie jede andere System-Seite.
- Mit dem Datensatz-Block entfallen seine Schaltflächen **«Datensatz öffnen»** und **«Neuer Datensatz»**, mit der Übersicht ihre Aktionen **«Konsistenz prüfen»**, **«Prüfen»** und **«Verwendung»**, und die Kommandos **«Neuer Datensatz in der aktiven Tabelle»** und **«Konsistenz der Datenbank prüfen»** verschwinden aus der Kommando-Palette. Damit ist auch die **Maske** nicht mehr erreichbar, und die Anwendung liefert ihr, der Konsistenz-Prüfung und dem Verwendungsnachweis keine Daten mehr.
- Eine **Datensatz-Abfrage** liest keine Tabelle mehr: Sie zeigt eine leere Liste mit dem Hinweis, dass die Erweiterung ausgeschaltet ist, und keine Fehlermeldung. Das gilt auch für Pfade über Verweis-Felder, für Hierarchien und für den Baum.
- Eine **Abfrage-Datei** bleibt ein gewöhnliches Dokument: Ihr Abfrage-Block wird weiter ausgewertet, über Datensätze mit der leeren Liste und dem Hinweis wie eben beschrieben, und mit der Übersicht entfällt ihr Abschnitt «Abfragen». Eine Listen-Maske zeigt dabei kein Gitter und bietet keinen Handgriff.
- Ein **Verweis auf einen einzelnen Datensatz** wird nicht mehr als gebrochen markiert. Ohne Definitionen gibt es nichts, wogegen er zu prüfen wäre, und eine Warnung ohne Prüfung wäre eine Behauptung. Ein Klick öffnet die Tabellen-Datei ohne Sprung zur Zeile statt der Maske, und die Vorschlagsliste bietet keine Datensätze an.
- Die **Suche über den Bereich liefert keine Datensatz-Treffer**. Der Datensatz-Block bleibt aus dem Volltext ausgenommen, weil diese Grenze an der Tabellen-Datei hängt und nicht am Schalter; über den Bereich sind Datensätze dann nicht auffindbar.
- Eine beim Beenden geöffnete **Maske** kehrt beim Start nicht zurück. Ihr Eintrag in der Sitzung ruht und bringt sie nach dem Einschalten mit dem nächsten Start zurück (Abschnitt «Nach dem Neustart»).
- **Rollen, Vorgabe-Rolle und Zuordnung** bleiben bloßes Frontmatter des Steckbriefs, ebenso eine Angabe `editable` an einem Feld: Es gibt keine Auflösung und keine Prüfung, auch nicht beim Speichern einer geänderten Definition.
- Eine **Tabelle in Kartei-Form** liest die Anwendung nicht mehr als solche: `storage` und `db-record` bleiben bloßes Frontmatter, die Karteikarten gewöhnliche Dokumente. Mit der Übersicht entfällt «Neue Karteikarte», mit der Konsistenz-Prüfung «Als Karteikarte aufnehmen», und die Kommandos «Neue Karteikarte in der aktiven Kartei-Tabelle» und «Aktives Dokument als Karteikarte aufnehmen» verschwinden aus der Kommando-Palette. Beim Speichern einer Karteikarte prüft die Anwendung nichts, das Bereichs-Panel löscht sie mit der gewöhnlichen Rückfrage und kopiert sie wie jede Datei, Sichten erscheinen nicht, und das Kommando «In der Maske öffnen» verschwindet aus der Kommando-Palette.
- Mit der Übersicht entfallen der Abschnitt **«Felder»** und die Liste **«Änderungen der Definition»**, und die Kommandos der Feld-Handgriffe verschwinden aus der Kommando-Palette. Beim Speichern einer Tabellen-Datei mit geänderter Definition gibt es keine Rückfrage, kein Zurückhalten durch «Automatisch speichern», keinen Änderungsbeleg und keinen Schema-Schritt.
- Mit der Übersicht entfallen die Handgriffe **«Als CSV ausgeben…»** und **«CSV einlesen…»**, die Kommandos «Tabelle als CSV-Datei ausgeben…» und «CSV-Datei in eine Tabelle einlesen…» verschwinden aus der Kommando-Palette, und die Einträge «Datenbank-Tabelle als CSV…» und «CSV-Datei in Datenbank-Tabelle…» fehlen im Datei-Menü. Das Kommando «Datentabelle als CSV ausgeben…» bleibt, weil es zur [Datentabelle](datatable.md) gehört; es entfällt erst, wenn die Datentabelle selbst abgeschaltet ist.
- Mit der Übersicht entfällt der Handgriff **«Ablage-Form wechseln…»**, und der Wechsel lässt sich nicht ausführen. Beim Speichern einer Tabellen-Datei mit geänderter Angabe `storage` erkennt und fragt die Anwendung nichts.
- Mit der Übersicht entfallen die Handgriffe **«Datenbank als Paket ausgeben…»** und **«Paket einlesen…»**, die Zeile «Herkunft» und das Merkmal «geliefert». Die Kommandos «Datenbank als Paket ausgeben…» und «Paket einer Datenbank einlesen…» verschwinden aus der Kommando-Palette, und die Einträge «Datenbank als Paket…» und «Paket einer Datenbank…» fehlen im Datei-Menü. Ausgeben, Einlesen und Aktualisieren lassen sich so nicht ausführen; die Angaben `package` und `origin` und die Datei `Area_Package.mdda` bleiben unberührt.
- **Geschrieben wird nicht.** Die Anwendung legt keine Datensätze an, ändert und löscht keine, nimmt keine Sperre und erzeugt keinen Änderungsbeleg; auch einen liegengebliebenen Speichervorgang schreibt sie in diesem Zustand nicht zu Ende.

**Die Dateien bleiben unangetastet.** Das Abschalten nimmt die Auslegung, nicht die Daten: Kein Zeichen wird geändert, und das Einschalten bringt alles zurück. Der Bereichs-Index wird dabei einmal neu aufgebaut; in großen Beständen dauert das einen Moment.
