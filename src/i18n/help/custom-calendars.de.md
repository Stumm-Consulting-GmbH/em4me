# Kalender-Systeme

Frei definierbare Zeitrechnungen für Fantasie-Welten und besondere Anwendungsfälle: Jeder Bereich kann eigene Kalender-Blöcke führen, deren Kalender völlig anders aufgebaut sein dürfen als der gewohnte Standard-Kalender — mit eigenen Monats-Längen, Schalt-Regeln, Wochen-Zyklen und Epochen. Die Funktion gehört zur Erweiterung «Kalender-Systeme» und gilt nur im Bereichs-Kontext: Ohne geöffneten Bereich sind die Einstellungs-Sektion und das Einfüge-Kommando inaktiv.

## Konzept

### Blöcke

Ein Block ist eine in sich geschlossene Zeit-Welt mit einem Namen und beliebig vielen Kalendern. Kalender desselben Blocks laufen parallel, sind einander zuordenbar und lassen sich ineinander umrechnen. Verschiedene Blöcke haben bewusst nichts miteinander zu tun — zwischen ihnen gibt es weder Umrechnung noch Vergleichbarkeit.

### Kalender und Ebenen

Ein Kalender besteht aus einer geordneten Liste von Ebenen, kleinste zuerst (etwa Sekunde → Minute → Stunde → Tag → Monat → Jahr), gruppiert in benannte Ebenen-Bereiche (im Standard-Vorbild «Zeit» und «Datum»). Jede Ebene beschreibt ihr Verhältnis zur nächst-kleineren mit einem von fünf Beziehungs-Typen:

- **Fester Faktor** — eine feste Anzahl kleinerer Einheiten, etwa 60 Sekunden je Minute.
- **Längen-Tabelle** — Einheiten mit individuellen Längen, etwa drei Monate mit 30, 30 und 35 Tagen; die Zeilen-Namen der Tabelle sind zugleich die Positions-Namen (Monats-Namen). Steht darüber eine Schalt-Regel, kann sie die Tabelle in jeder Instanz mehrfach durchlaufen: Zwei Durchläufe über zwölf Zeilen ergeben ein Jahr mit 24 Monaten.
- **Schalt-Regel** — bestimmt die Schaltjahre wahlweise **nach Teilbarkeit**, mit Zyklus-Regeln nach dem Muster «Schaltung alle 4, außer alle 100, außer alle 400», oder **nach Muster**: eine Länge des Zyklus in Jahren und die Plätze der Schaltjahre darin, gezählt ab 1 — etwa 2, 5, 7, 10, 13, 16, 18, 21, 24, 26, 29 bei einem Zyklus von 30 Jahren. In beiden Fällen gehören die verlängerte Einheit und die Verlängerung dazu.
- **Eigenständiger Zyklus** — das Wochen-Muster: Ein Zyklus fester Länge läuft über Monats- und Jahresgrenzen hinweg, verankert an einem Referenz-Datum, optional mit Nummerierungs-Regel (die Zyklus-Nummer richtet sich nach dem Jahr, in dem der maßgebliche Tag des Zyklus liegt).
- **Gruppierung** — eine rein rechnerische Zusammenfassung, etwa Quartale aus je drei Monaten.

Positions-Namen gelten Position für Position, an einer Ebene ebenso wie an einem Zyklus oder einer Gruppierung. Steht die Zahl der Positionen fest, etwa zwölf Monate je Jahr, sieben Tage je Woche oder vier Quartale, nimmt das Programm genau so viele Namen: Überzählige Namen entfallen beim Einlesen der Definition, fehlende lassen die Positionen dahinter unbenannt. Auch ein leerer Name ist erlaubt und lässt nur seine eigene Position unbenannt. Eine unbenannte Position einer Ebene zeigt im Wert ihre Zahl, etwa 05 für den fünften Monat.

### Epochen

Jeder Kalender hat genau eine offene Vergangenheits-Epoche (sie zählt rückwärts), beliebig viele geschlossene Zwischen-Epochen und eine offene Zukunfts-Epoche. Die Grenzen schließen nahtlos aneinander an und liegen auf einem Datum ohne Zeit-Anteil; die Jahres-Zählung startet in jeder Epoche bei 1, ein Jahr 0 gibt es nicht. Eine Epochen-Grenze darf mitten im Jahr liegen — das Jahr 1 der neuen Epoche ist dann ein Teiljahr.

### Umrechnung über die Block-Achse

Jeder Block besitzt eine neutrale Zeit-Achse. Jeder Kalender wird über einen Anker (der Kalender-Zeitpunkt, der auf dem Achsen-Nullpunkt liegt) und eine Skala (die Dauer seiner kleinsten Einheit in Achsen-Einheiten, als Bruch aus Zähler und Nenner) auf diese Achse abgebildet. Umrechnungen zwischen Kalendern laufen immer über die Block-Achse und runden deterministisch auf die kleinste Ebene des Ziel-Kalenders ab; ablesen lässt sich das Ergebnis mit dem Kommando «Datum umrechnen» (Abschnitt gleichen Namens).

Zwei Zeitrechnungen eines Blocks, für die weder Anker noch Skala angegeben sind, beginnen am selben Punkt der Block-Achse; Umrechnungen zwischen ihnen stimmen dann nur, wenn das so gemeint ist. Damit das beim Anlegen nicht unbemerkt bleibt, zeigt die Pflege in der Gruppe «Block-Achse (Umrechnung)» unter den Skala-Feldern einen Hinweis, solange Anker-Zeitpunkt, Zähler und Nenner einer Zeitrechnung leer sind und der Block eine weitere Zeitrechnung enthält; er nennt die erste andere Zeitrechnung des Blocks. Der Hinweis verschwindet, sobald eines der Felder gefüllt ist. Wer eine andere Lage meint, setzt den Anker. Eine aus einer Vorlage eingefügte Zeitrechnung zeigt keinen Hinweis, weil die Vorlage ihre Lage auf der Achse mitbringt.

## Pflege in den Einstellungen

Der Einstellungs-Bereich «Kalender-Systeme» zeigt die Blöcke des geöffneten Bereichs in zwei Stufen: Die Übersicht verwaltet die Blöcke (anlegen, umbenennen, öffnen, entfernen), die Detail-Ansicht eines Blocks zeigt seine Kalender als Formulare mit Editoren für Ebenen, Epochen, Zyklen, Gruppierungen und die Block-Achse.

- Das Aufklapp-Menü **«Vorlage einfügen …»** legt eine fertig ausgefüllte Zeitrechnung aus den mitgelieferten Vorlagen an (Abschnitt «Mitgelieferte Vorlagen»). Wer ohne Vorlage beginnt, legt mit **«Kalender hinzufügen»** eine leere Zeitrechnung an.
- **Mehrzahl:** Neben dem Namen jeder Ebene steht das Feld «Mehrzahl», ebenso am Zyklus («Zyklus-Name (Mehrzahl)») und an jeder Gruppierung («Gruppierungs-Name (Mehrzahl)»). Eine Zeitspanne zeigt bei genau einer Einheit die Einzahl, sonst die Mehrzahl, etwa «1 Monat, 2 Wochen, 4 Tage»; ohne Mehrzahl gilt immer die Einzahl.
- **«Kürzel der Epoche immer schreiben»:** Das Kontrollkästchen am Ende der Gruppe «Epochen» schreibt das Kürzel auch in der jüngsten Epoche in den Wert. Das ist sinnvoll, wenn später weitere Epochen hinzukommen: Bereits gespeicherte Werte behalten dann ihre Bedeutung. Ein Wert der jüngsten Epoche meint mit und ohne Kürzel denselben Tag. Was beim Nachtragen einer Epoche mit Werten ohne Kürzel geschieht, beschreibt der Abschnitt «Eine Epoche nachtragen».
- **«Durchläufe der Längen-Tabelle je Instanz»:** Liegt unter einer Schalt-Regel eine Längen-Tabelle, legt dieses Feld an der Schalt-Regel fest, wie oft die Tabelle in einer Instanz durchlaufen wird; vorbelegt ist 1. Die Angabe daneben nennt die Einheiten je Instanz, also Durchläufe mal Zeilen. Wer eine Zeile hinzufügt oder entfernt, behält die Durchläufe, und die Zahl der Einheiten folgt. Die Namen der Positionen jenseits der Zeilen (bei zwei Durchläufen über zwölf Zeilen die Monate 13 bis 24) zeigt die Tabelle nicht; sie bleiben aus der gespeicherten Definition erhalten, und eine mit «Eintrag hinzufügen» angelegte Zeile übernimmt den Namen ihrer Position. Ein leeres Namens-Feld lässt die Position unbenannt.
- **Positions-Namen eines Zyklus:** Das Feld nimmt einen Namen je Zeile auf; ein Komma gehört zum Namen, etwa in «Mo, früh». Eine leere Zeile mitten in der Liste lässt die Position an dieser Stelle unbenannt; die Namen dahinter behalten ihre Position. Im Gitter des Pickers zeigt eine unbenannte Position ihre Zahl als Spalten-Kopf, wie eine unbenannte Position einer Ebene.
- Die **Live-Vorschau** zeigt einen frei wählbaren Beispiel-Wert kanonisch und mit Namen; solange eine Definition unvollständig ist, meldet der Editor das als Hinweis (weiche Validierung), erst das Anwenden prüft hart.
- Die Definitionen werden in der Bereichsdatei gespeichert (Datei `Area_Settings.mdda`) und gelten für alle Fenster des Bereichs.

Die Bearbeitung ist bewusst nie gesperrt: Struktur-Änderungen an bereits benutzten Kalendern sind erlaubt. Werte im Dokument, die dadurch ungültig werden, bleiben unverändert erhalten und werden sichtbar markiert. Gesperrt ist allein das Speichern einer ungültigen Definition: Beim Anwenden erscheint eine Meldung, und gespeichert wird nichts. Liegt etwa die verlängerte Einheit einer Schalt-Regel nicht innerhalb der Einheiten je Instanz, meldet das die Schalt-Regel schon bei der Eingabe und nennt die zulässigen Positionen.

**Mehrere Programmfassungen im selben Bereich:** Arbeiten Rechner mit verschiedenen Programmfassungen im selben Bereich, kann eine neuere Fassung Zeitrechnungen anlegen, die eine ältere nicht kennt, etwa eine mit jährlich wechselndem Aufbau. Die ältere Fassung zeigt sie nicht in der Liste, sondern nennt über der Liste ihre Zahl. Beim Anwenden lässt sie diese Zeitrechnungen unverändert in der Bereichsdatei stehen, ebenso Angaben an einer bekannten Zeitrechnung, die erst eine neuere Fassung schreibt; die neuere Fassung findet danach alles wieder vor. Wer einen Block entfernt, entfernt auch die Zeitrechnungen darin, die die Liste nicht zeigt. Programmfassungen ohne diesen Hinweis über der Liste entfernen unbekannte Zeitrechnungen beim Anwenden noch; arbeitet ein solcher Rechner mit, bringt man am besten alle Rechner des Bereichs auf dieselbe Fassung.

### Eine Epoche nachtragen

Ein Wert der jüngsten Epoche steht ohne Kürzel im Dokument, und ein Wert ohne Kürzel wird immer als Wert der jüngsten Epoche gelesen. Bekommt eine Zeitrechnung eine neue jüngste Epoche, würden gespeicherte Werte der bisher jüngsten deshalb einen anderen Tag bezeichnen oder ungültig werden. Gibt es im Bereich solche Werte, fragt das Programm beim Anwenden nach, bevor es speichert, und nennt ihre Zahl:

- **«Werte sichern und anwenden»** speichert die Änderung und schreibt jeden betroffenen Wert so um, dass er denselben Tag bezeichnet wie bisher. Ein Wert vor dem Beginn der neuen Epoche bekommt das Kürzel der bisherigen: Aus `@{Kalendername: 30-06-01}` wird `@{Kalendername: 30-06-01 AZ}`. Ein Wert ab dem Beginn der neuen Epoche bekommt deren Jahreszahl: Beginnt sie im Jahr 31 der bisherigen, wird aus `@{Kalendername: 32-01-15}` der Wert `@{Kalendername: 2-01-15}`. Das gilt auch für einen Wert, der schon das Kürzel der bisherigen Epoche trägt und sonst ungültig würde.
- **«Ohne Sichern anwenden»** speichert die Änderung und lässt die Werte, wie sie sind.
- **«Abbrechen»** lässt Einstellungen und Dokumente unverändert.

Gesichert wird jede Textstelle mit einem betroffenen Wert in den Markdown-Dokumenten des Bereichs und in den Dokument-Notizen, auch auf Canvas-Karten, in Kanban-Tafeln und in Code-Abschnitten. Vor der Änderung eines Dokuments legt das Programm dessen bisherigen Stand in der Dokument-Historie ab; ein geöffnetes Dokument mit ungespeicherten Änderungen bekommt die Änderung in seinen ungespeicherten Stand und ist erst mit dem Speichern gesichert; der Bericht kennzeichnet es. Dokument-Notizen haben keine Historie.

Am Ende nennt ein Bericht je Dokument die Zahl der gesicherten Werte und getrennt die Dokumente, die nicht geändert werden konnten: geteilte Dokumente, Dokumente, die in einem anderen Fenster mit ungespeicherten Änderungen geöffnet sind, und Dokumente, die sich seit der Zählung geändert haben. Dort sind die Werte von Hand zu berichtigen. Frühere Stände in der Dokument-Historie bleiben, wie sie gespeichert wurden.

In einem sehr großen Bereich, dessen Text die Bereichs-Suche nicht vorhält, kann das Programm die Werte weder zählen noch sichern; die Rückfrage sagt das und bietet nur «Anwenden» und «Abbrechen».

Wer von vornherein mit weiteren Epochen rechnet, schaltet «Kürzel der Epoche immer schreiben» ein: Dann trägt jeder neue Wert sein Kürzel, und zu sichern bleiben nur Werte ab dem Beginn der neuen Epoche.

## Mitgelieferte Vorlagen

Das Aufklapp-Menü **«Vorlage einfügen …»** in der Detail-Ansicht eines Blocks bietet die mitgelieferten Kalender in dieser Reihenfolge an:

1. Gregorianischer Kalender
2. Julianischer Kalender
3. Hidschri-Kalender (tabellarisch)
4. Hidschri-Kalender (Umm al-Qura)
5. Persischer Kalender
6. Hebräischer Kalender
7. Chinesischer Kalender
8. Indischer Nationalkalender
9. Buddhistischer Kalender
10. Äthiopischer Kalender
11. Koptischer Kalender
12. Japanischer Kalender
13. Minguo-Kalender

Die Auswahl legt die Zeitrechnung sofort im geöffneten Block an, fertig ausgefüllt und ohne weitere Eingabe; danach steht das Menü wieder auf seinem ersten Eintrag. Die Zeitrechnung trägt den Namen aus dem Menü; ist er im Bereich schon vergeben, bekommt sie eine angehängte Zahl, etwa «Gregorianischer Kalender 2». Gespeichert wird sie wie jede Änderung dieser Sektion mit **«Anwenden»**.

Jede Vorlage bringt die Zeit-Ebenen Sekunde, Minute und Stunde, eine Sieben-Tage-Woche und für ihre Einheiten Einzahl und Mehrzahl mit. Der gregorianische Kalender zeigt dazu alle Beziehungs-Typen in einer Definition: zwölf Monate, Schalt-Regel, Wochen-Zyklus, Quartale und Halbjahre. Alle Vorlagen liegen auf derselben Tages-Achse: Zeitrechnungen aus Vorlagen rechnen im selben Block ohne weitere Angabe ineinander um.

### Was eine angelegte Vorlage ist

Eine angelegte Vorlage ist eine gewöhnliche Zeitrechnung des Bereichs. Sie lässt sich danach wie jede andere bearbeiten, umbenennen, ergänzen und löschen; die Vorlage ist der Ausgangspunkt, keine dauerhafte Bindung. Eine Programm-Aktualisierung erreicht eine bereits angelegte Zeitrechnung deshalb nicht. Ausgenommen sind Monat und Jahr der vier Vorlagen mit jährlich wechselndem Aufbau (nächster Abschnitt): Dort verweist die Zeitrechnung auf die mitgelieferte Regel oder Tabelle, statt sie abzuschreiben, und eine Programm-Aktualisierung mit fortgeschriebener Tabelle erreicht auch bereits angelegte Zeitrechnungen.

Die übrigen Datums-Funktionen der Anwendung bleiben gregorianisch: Aufgaben-Marker, Journale, Abfrage-Vergleiche und Datentabellen-Typen kennen keine eigenen Zeitrechnungen.

### Vorlagen mit jährlich wechselndem Aufbau

Im hebräischen, im persischen und im chinesischen Kalender und im Hidschri-Kalender nach Umm al-Qura setzt sich jedes Jahr anders zusammen: Zahl der Monate, Länge jedes Monats und Jahresbeginn werden je Jahr bestimmt. Der hebräische Kalender folgt seiner festen Rechenregel und gilt ohne zeitliche Grenze. Die drei übrigen folgen einer mitgelieferten, geprüften Tabelle und gelten für einen festen Zeitraum:

| Vorlage | Erster Tag | Letzter Tag |
|---|---|---|
| Hidschri-Kalender (Umm al-Qura) | 30. April 1900 (1. Muharram 1318 AH) | 16. November 2077 (30. Dhu l-Hiddscha 1500 AH) |
| Persischer Kalender | 21. März 1900 (1. Farwardin 1279 AP) | 20. März 2101 (29. Essfand 1479 AP) |
| Chinesischer Kalender | 19. Februar 1901 (erster Tag des Jahres 1901) | 28. Januar 2101 (letzter Tag des Jahres 2100) |

Davor und danach sagt das Programm «nicht bekannt», statt ein angenähertes Datum zu zeigen: in der Eingabe-Hilfe, bei einem Wert im Dokument und im Dialog «Datum umrechnen». Die Tabellen gehören zum Programm, es braucht dafür keine Internet-Verbindung. Sie werden vor Ablauf ihres Zeitraums und nach einer Korrektur durch die zuständige Behörde fortgeschrieben.

- **Schaltmonate** sind eigene Monate. Im Wert behält jeder Monat in jedem Jahr seine Zahl; ein Schaltmonat trägt die Zahl des Monats, dem er folgt, und ein angehängtes `L`. So steht Adar I des hebräischen Jahres 5784 als `5784-05L-01` im Dokument, Adar II als `5784-06-01`, und der Schaltmonat des chinesischen Jahres 2023 als `2023-02L-01`. Ein gespeicherter Wert meint damit in jedem Jahr denselben Monat.
- **In den Einstellungen** sind Monat und Jahr dieser Zeitrechnungen schreibgeschützt; Namen, Wochen und Zeitalter bleiben änderbar. Als Bezug einer abgeleiteten Zeitrechnung sind sie wählbar; dafür gilt je Kalender eine Jahrestags-Regel (Abschnitt «Jahrestags-Regeln» unter «Abgeleitete Zeitrechnungen»).
- **Der Tag** beginnt wie bei allen Vorlagen um Mitternacht; den Tagesbeginn bei Sonnenuntergang im hebräischen und im islamischen Kalender bildet das Programm nicht ab.

### Lesarten und Grenzen

- **Hidschri-Kalender (tabellarisch)** — bildet die tabellarische Lesart ab: zwölf Monate abwechselnd mit 30 und 29 Tagen, im Schaltjahr hat der zwölfte Monat (Dhu l-Hiddscha) 30 Tage; Schaltjahre sind die Jahre 2, 5, 7, 10, 13, 16, 18, 21, 24, 26 und 29 jedes Zyklus von 30 Jahren, gezählt ab der bürgerlichen Epoche. Diese Rechnung gilt für jedes Jahr gleich. Das religiös gelebte Datum richtet sich dagegen nach der Sichtung der Mondsichel und kann um einen Tag, selten um zwei abweichen. Die Tage beginnen um Mitternacht, nicht bei Sonnenuntergang.
- **Hidschri-Kalender (Umm al-Qura)** — der amtliche Kalender Saudi-Arabiens für Verwaltungszwecke. Die Monate beginnen nach den Daten der saudischen Behörde KACST (King Abdulaziz City for Science and Technology), nicht nach einer festen Rechenregel; jeder Monat hat 29 oder 30 Tage, das Jahr 354 oder 355. Monatsnamen und Jahreszählung «AH» sind die der tabellarischen Lesart, die mit einer festen Folge rechnet und vom amtlichen Kalender um einen oder zwei Tage abweichen kann. Die Tabelle ist Monat für Monat an der amtlichen Ausgabe der Behörde geprüft; sie endet mit dem Jahr 1500 AH, weil die amtliche Ausgabe nicht weiter reicht. Die Daten vor 1423 AH (vor dem 15. März 2002) sind die heutige amtliche Rück-Rechnung; der damals in Saudi-Arabien gültige Kalender folgte anderen Regeln und konnte um einen Tag abweichen.
- **Persischer Kalender** — die amtliche iranische Lesart: Das Jahr beginnt am Tag der Frühlings-Tagundnachtgleiche, wenn sie vor Mittag Teheraner Zeit liegt, sonst am Tag danach. Die ersten sechs Monate haben 31 Tage, die nächsten fünf 30, der letzte (Essfand) 29 oder im Schaltjahr 30; die Jahre zählen «AP». Die Tabelle ist an der Schaltjahr-Tafel des Kalender-Zentrums der Universität Teheran geprüft.
- **Hebräischer Kalender** — rechnet nach der festen Rechenregel des Kalenders, auch in sehr fernen Jahren. In 7 von 19 Jahren kommt Adar I als zusätzlicher Monat hinzu, und Adar heißt dann Adar II. Die Jahre zählen «AM»; vor dem Jahr 1 zählt die Epoche «vor AM» rückwärts. Vom 10. November 2045 bis zum 29. November 2046 folgt das Programm der Rechenregel; manche andere Programme zeigen für diese Tage ein um einen Tag verschobenes Datum.
- **Chinesischer Kalender** — der traditionelle Mond-Sonnen-Kalender. Die Jahreszahl ist das gregorianische Jahr, in dem das chinesische Jahr beginnt: `2025-01-01` ist der 29. Januar 2025, und das Jahr 2026 endet am 5. Februar 2027. Den Namen des Jahres im Zyklus von 60 Jahren zeigt die Vorlage nicht. Die Monate heißen «Monat 1» bis «Monat 12», ein Schaltmonat «Schaltmonat» mit der Zahl des Monats, dem er folgt, in der Anzeige mit Namen etwa `2023-Schaltmonat 2-01`; wie bei jeder Vorlage sind die Namen änderbar. Die Tabelle ist eine astronomische Rechnung der Neumonde und Sonnentermine nach Pekinger Zeit, geprüft an den amtlichen Kalender-Dateien der Regierung Hongkongs für 2023 bis 2028 und über den ganzen Zeitraum an einer zweiten, unabhängigen Rechnung. Der 9. Monat 2057 beginnt am 28. September, wie in der Tafel des Hong Kong Observatory; die Behörde kennzeichnet diesen Tag selbst als unsicher, weil der Neumond nur Sekunden vor Mitternacht liegt. Andere Programme können an einzelnen Tagen abweichen, etwa beim Neujahr 2027, das amtlich auf den 6. Februar fällt.
- **Buddhistischer Kalender** — die buddhistische Jahreszählung, wie sie in Thailand gilt: gregorianische Monate und Schaltjahre, die Jahreszahl um 543 höher als die gregorianische. Bis 1940 begann das thailändische Jahr am 1. April; die Vorlage rechnet durchgehend mit dem Jahresbeginn am 1. Januar und zeigt deshalb vor 1941 von Januar bis März ein um eins höheres Jahr als im damaligen Gebrauch, ab April dasselbe.
- **Indischer Nationalkalender** und **Minguo-Kalender** — beide rechnen auch vor ihrer Einführung (Indischer Nationalkalender 1957, Minguo-Kalender 1912) rückwärts weiter. Für diese Zeit sind sie in den Quellen nicht als gültig belegt; vor 1912 nennen die Quellen Monat und Tag oft nach dem Mondkalender.
- **Japanischer Kalender** — gregorianische Monate und Schaltjahre mit den Ären Meiji (ab 23. Oktober 1868), Taishō (ab 30. Juli 1912), Shōwa (ab 25. Dezember 1926), Heisei (ab 8. Januar 1989) und Reiwa (ab 1. Mai 2019); das Jahr 1 einer Ära läuft von ihrem Beginn bis zum 31. Dezember. Davor zählt die Epoche «vor Meiji» rückwärts; ältere Ären fehlen, weil sie auf dem Mondkalender beruhen. Vor 1873 galt in Japan der Mondkalender: Daten vor 1873 sind deshalb rückgerechnet gregorianisch und weichen in Monat und Tag, mitunter auch im Jahr vom historischen Gebrauch ab. Die Vorlage schreibt die Ära immer mit (Kontrollkästchen «Kürzel der Epoche immer schreiben» eingeschaltet): Der 30. September 2026 steht als `8-09-30 Reiwa` im Dokument.

### Eine neue japanische Ära nachtragen

Beginnt in Japan eine neue Ära, nimmt die nächste Programm-Version nach ihrer Bekanntgabe sie in die Vorlage «Japanischer Kalender» auf. Eine bereits angelegte Zeitrechnung erreicht das nicht; dort wird die Ära von Hand nachgetragen:

1. In den Einstellungen die Sektion «Kalender-Systeme» aufrufen und den Block mit **«Öffnen»** öffnen.
2. In der japanischen Zeitrechnung unter «Epochen» **«Epoche hinzufügen»** wählen.
3. In der neuen, letzten Epoche unter **«Name»** und **«Kürzel»** jeweils den Namen der Ära eintragen und unter **«Beginn»** ihren ersten Tag nach dem gregorianischen Kalender.
4. **«Anwenden»** wählen.

Weil die Vorlage das Kürzel der Ära immer schreibt, behalten bereits gespeicherte Werte vor dem Beginn der neuen Ära dabei ihre Bedeutung: `8-09-30 Reiwa` bleibt der 30. September 2026. Ein Wert ab dem Beginn der neuen Ära, der noch in der bisherigen gezählt ist, würde ungültig; das Programm fragt beim Anwenden nach und rechnet ihn auf Wunsch in die Jahreszählung der neuen Ära um (Abschnitt «Eine Epoche nachtragen»).

## Werte im Dokument

Ein Kalender-Wert steht in kanonischer Form im Quelltext:

```text
@{Kalendername: Jahr-Monat-Tag}
@{Kalendername: Jahr-Monat-Tag Epochen-Kürzel}
@{Kalendername: Jahr-Monat-Tag Stunde:Minute:Sekunde}
```

Der erste Doppelpunkt trennt den Kalender-Namen vom Wert. Die Datums-Segmente stehen groß nach klein; das Epochen-Kürzel entfällt in der jüngsten Epoche, sofern an der Zeitrechnung nicht «Kürzel der Epoche immer schreiben» eingeschaltet ist, der Zeit-Teil entfällt, wenn alle Zeit-Segmente auf ihrem Minimum stehen. In gerenderter Ansicht, Live-Modus und Portable-Export erscheint der Wert als Badge mit den Namen aus der Definition (etwa Monats-Namen und Epochen-Kürzel).

Ist der genannte Kalender im Bereich nicht definiert oder der Wert ungültig, bleibt der Quelltext unverändert und der Wert wird sichtbar markiert — wie dieses Beispiel, dessen Kalender es auf dieser Handbuch-Seite nicht gibt:

@{Beispiel-Kalender: 500-2-09 ZZ}

Liegt ein Wert außerhalb des Geltungs-Zeitraums seiner Zeitrechnung (Abschnitt «Vorlagen mit jährlich wechselndem Aufbau»), bleibt der Quelltext ebenfalls unverändert. Der Wert gilt dann nicht als ungültig: Sein Kurzhinweis sagt «Name: nicht bekannt».

In Code-Blöcken und Code-Spans bleibt die Syntax unangetastet: `@{Beispiel-Kalender: 500-2-09 ZZ}`.

Steht unmittelbar vor `@{` ein weiteres `@`, ist es kein Kalender-Wert: `@@{14:00}`, eine Uhrzeit in der Schreibweise des Tafel-Werkzeugs, aus dem das Format der Kanban-Tafel stammt, bleibt Text.

## Einfügen und Bearbeiten

- **Einfügen:** Das Kommando «Kalender-Datum einfügen» (Kommando-Palette; Kürzel belegbar) öffnet den Picker und fügt den gewählten Zeitpunkt kanonisch am Cursor ein. Es ist aktiv, sobald der geöffnete Bereich mindestens einen Kalender definiert.
- **Bearbeiten:** Werte sind im Quelltext- und Live-Modus klickbar; der Klick öffnet den Picker mit dem Wert vorbelegt, Übernehmen ersetzt ihn an Ort und Stelle in einem einzigen Undo-Schritt. Auf der Zeile mit dem Cursor öffnet **Strg-Klick** den Picker, während der einfache Klick dort den Cursor setzt.

## Picker

Der Picker für benutzerdefinierte Kalender arbeitet analog zum Standard-Datums-Picker:

- Kopf-Auswahlen für **Block**, **Kalender** und **Epoche** (Auswahlen mit nur einem Eintrag entfallen). Ein Kalender-Wechsel rechnet den gewählten Zeitpunkt um; ein Block-Wechsel springt zum Anker des Ziel-Kalenders.
- Das **Gitter** entsteht aus der Ebenen-Struktur: Mit definiertem Wochen-Zyklus als Spalten-Gitter (Zyklus-Länge = Spalten-Zahl, Positions-Namen als Kopf, Nummern-Spalte bei Nummerierungs-Regel), ohne Zyklus als fortlaufende Tages-Liste der Einheit.
- **Navigation:** Die äußeren Pfeil-Knöpfe schieben die größte Einheit (das Jahr), die inneren die Gitter-Einheit (den Monat); Pfeiltasten navigieren tage-weise, Enter übernimmt, Escape bricht ab. **«Zum Anker»** springt zum Referenz-Zeitpunkt des Kalenders.
- **Zeit-Ebenen** erscheinen als einzeln stellbare Segmente mit Pfeil- und Ziffern-Eingabe — ungültige Werte sind konstruktionsbedingt nicht eingebbar.
- **Geltungs-Zeitraum:** Bei einer Zeitrechnung mit Tabelle bleibt das Blättern am Rand ihres Zeitraums stehen. Auf einem Wert außerhalb geöffnet, steht der Picker auf ihrem ersten bekannten Tag und nennt «Name: nicht bekannt». Ein Schaltmonat steht im Kopf mit Namen und Kennung, etwa «Schaltmonat 2 (02L)».

### Umrechnungs-Anzeige

Unterhalb des Gitters zeigt der Picker den gewählten Zeitpunkt in allen Parallel-Kalendern des Blocks. Ein Klick auf eine Entsprechung wechselt den aktiven Kalender dorthin. Kalender verschiedener Blöcke sind bewusst nicht umrechenbar.

## Datum umrechnen

Das Kommando «Datum umrechnen» zeigt, welchem Zeitpunkt in den anderen Kalendern eines Blocks ein Datum entspricht. Es steht in der Kommando-Palette und im Kontextmenü des Editors; ein Kürzel ist unter Datei → Einstellungen… → Tastenkürzel belegbar. Es ist aktiv, sobald der geöffnete Bereich mindestens einen Kalender definiert, auch in der Lese-Ansicht.

Der Dialog bietet die Auswahlen **«Block»** (nur bei mehreren Blöcken) und **«Kalender»**, das Feld **«Datum»** für einen Wert in kanonischer Schreibweise ohne Kalender-Namen (Abschnitt «Werte im Dokument») und den Knopf **«Wählen …»**, der den Picker öffnet. Darunter nennt die Liste **«Entspricht»** für jeden weiteren Kalender des Blocks eine Zeile «Name: Wert». Ein Klick oder Enter auf eine Zeile macht deren Kalender zum Ausgangspunkt; so lässt sich in jede Richtung umrechnen. Vorbelegt ist der Dialog mit der Auswahl im Text: Berührt sie einen Kalender-Wert oder steht der Cursor darin, mit dessen Kalender und Wert. Ist einzeiliger Text ohne Kalender-Wert ausgewählt, gilt er als Wert in kanonischer Schreibweise im ersten Kalender des Bereichs, in dem er gültig ist; ist er in keinem gültig, steht er im ersten Kalender mit der Meldung «Kein gültiges Datum dieses Kalenders.». Andere Schreibweisen wie «3.10.2026» deutet der Dialog nicht.

Jede Zeile mit Ergebnis trägt die Tasten **«Kopieren»** und **«Einfügen»**; beide übernehmen die Entsprechung als Kalender-Wert mit Namen, `@{Name: Wert}`, so wie «Kalender-Datum einfügen» ihn schreibt. «Kopieren» legt ihn in die Zwischenablage; der Dialog bleibt offen, und die Taste zeigt kurz «Kopiert». «Einfügen» schreibt ihn in einem einzigen Undo-Schritt in das Dokument und schließt den Dialog: Eine Auswahl wird ersetzt, und steht der Cursor ohne Auswahl in einem Kalender-Wert, kommt die Entsprechung dahinter. Das ist nur möglich, wenn der Dialog aus einem Dokument im Bearbeiten-Modus geöffnet wurde; sonst ist die Taste deaktiviert und nennt im Kurzhinweis den Grund. «Kopieren» geht immer. Von selbst ändert der Dialog nichts am Dokument, erst «Einfügen» schreibt. So wird ein Datum durch seine Entsprechung ersetzt: den Kalender-Wert ganz oder ein Datum als Text auswählen, «Datum umrechnen» aufrufen und an der gewünschten Zeile «Einfügen» wählen.

Wo es kein Ergebnis gibt, steht eine Auskunft statt eines Werts:

- Ein Datum, das es im gewählten Kalender nicht gibt, meldet «Kein gültiges Datum dieses Kalenders.»; die Liste entfällt dann.
- Kann ein Kalender den Zeitpunkt nicht darstellen, lautet seine Zeile «Name: außerhalb des darstellbaren Bereichs».
- Liegt der Zeitpunkt außerhalb des Geltungs-Zeitraums einer Zeitrechnung (Abschnitt «Vorlagen mit jährlich wechselndem Aufbau»), lautet ihre Zeile «Name: nicht bekannt»; die übrigen Zeilen zeigen ihren Wert. Liegt schon das eingegebene Datum außerhalb, meldet der Dialog «Name: nicht bekannt».
- Hat der Block nur einen Kalender, sagt der Dialog, dass ein zweiter fehlt.

Umgerechnet wird nur innerhalb eines Blocks; daran erinnert die Hinweis-Zeile des Dialogs. Kalender, die ineinander umgerechnet werden sollen, gehören deshalb in denselben Block. Eine Zeitrechnung lässt sich nicht in einen anderen Block verschieben: Sie wird im Ziel-Block neu angelegt oder dort als Vorlage eingefügt. Das Ergebnis ist so gut wie Anker und Skala der beteiligten Kalender: Die mitgelieferten Vorlagen liegen von sich aus auf derselben Tages-Achse, bei selbst angelegten Kalendern legt die Gruppe «Block-Achse (Umrechnung)» in den Einstellungen ihre Lage fest.

## Abgeleitete Zeitrechnungen

Eine abgeleitete Zeitrechnung zählt ab einem selbst gesetzten Nullpunkt: wie lange es noch bis zu einem Termin dauert oder wie lange ein Ereignis her ist. Sie braucht keine eigene Definition, sondern nur eine Bezugs-Zeitrechnung und einen Nullpunkt.

### Anlegen

Im Einstellungs-Bereich «Kalender-Systeme» legt der Knopf **«Abgeleitete Zeitrechnung hinzufügen»** ein kurzes Formular an:

- **Bezugs-Zeitrechnung** — ein Kalender desselben Blocks oder die mitgelieferte Standard-Zeitrechnung. Wer nur einen Termin herunterzählen will, braucht damit keinen eigenen Kalender. Auch die Zeitrechnungen mit jährlich wechselndem Aufbau stehen zur Wahl, also der hebräische, der persische und der chinesische Kalender und der Hidschri-Kalender nach Umm al-Qura; unter der Auswahl steht dann der Satz ihrer Jahrestags-Regel (Abschnitt «Jahrestags-Regeln»).
- **Jahrestags-Regel** — nur bei einem hebräischen Bezug, unmittelbar unter der Bezugs-Zeitrechnung: «Jahrestag» (Vorgabe) oder «Jahrzeit (aschkenasisch)». Die gewählte Regel ist Teil der Definition der Ableitung.
- **Nullpunkt** — das Datum in der Notation des Bezugs, wahlweise über den Picker gewählt; es liegt immer auf einem vollen Tag.
- **Gliederungs-Tiefe** — wie fein die Zeitspanne gegliedert wird, von der kleinsten Einheit allein bis hinauf zu den Jahren.
- **Richtungs-Kürzel** — zwei kurze Wörter für die Zeit vor und nach dem Nullpunkt.

Editoren für Ebenen, Zyklen, Gruppierungen und Epochen gibt es hier nicht, weil nichts davon überschreibbar ist.

### Was geerbt wird

Die Ableitung übernimmt die Einheiten ihres Bezugs und verschiebt deren Grenzen auf den Nullpunkt. Liegt dieser auf einem 23., beginnt jeder abgeleitete Monat am 23. und jedes abgeleitete Jahr am selben Tag; die Wochen beginnen am Wochentag des Nullpunkts. Jede Einheit behält damit die Länge, die sie im Bezug hat, und ein Schalttag fällt von selbst in das richtige Jahr. Die Namen wandern mit: Beginnt die Zählung im Juli, heißt der erste Monat weiterhin Juli. Liegt der Nullpunkt auf einem Tag, den nicht jeder Monat hat, rückt die Grenze bei einem Bezug mit festem Aufbau auf den letzten vorhandenen Tag; bei den Zeitrechnungen mit jährlich wechselndem Aufbau bestimmt das die Jahrestags-Regel (nächster Abschnitt).

### Jahrestags-Regeln

Im hebräischen, im persischen und im chinesischen Kalender und im Hidschri-Kalender nach Umm al-Qura wechseln Zahl und Länge der Monate von Jahr zu Jahr: Einen Schaltmonat oder den 30. eines Monats gibt es nicht in jedem Jahr. Die Jahrestags-Regel des Kalenders legt fest, auf welchen Tag der Jahrestag eines Nullpunkts dann fällt. Sie gilt nicht nur am Jahrestag, sondern an jeder Monatsgrenze der Zählung: Jeder gezählte Monat beginnt an dem Tag, den die Regel für den Tag des Nullpunkts im jeweiligen Monat des Bezugs nennt. In den Einstellungen steht der Satz der geltenden Regel unter der Bezugs-Auswahl, bei einem hebräischen Bezug unter der Jahrestags-Regel.

- **Hebräischer Kalender, «Jahrestag»** (Vorgabe) — Jahrestag nach dem Geburtstags-Brauch: Ein Tag im Adar fällt im Schaltjahr in den Adar II, ein Tag im Adar I im Gemeinjahr in den Adar; fehlt der 30. eines Monats, gilt der 1. des Folgemonats.
- **Hebräischer Kalender, «Jahrzeit (aschkenasisch)»** — Jahrestag nach dem aschkenasischen Jahrzeit-Brauch: Ein Tag im Adar fällt im Schaltjahr in den Adar I, der 30. Adar I im Gemeinjahr auf den 30. Schevat; fehlte der 30. Cheschwan oder Kislew schon im ersten Jahr nach dem Ausgangs-Tag, gilt in jedem Jahr der letzte Tag dieses Monats, sonst fällt ein fehlender 30. auf den 1. des Folgemonats. Der Ausgangs-Tag ist der Nullpunkt; beim 30. Cheschwan und beim 30. Kislew entscheidet also der Aufbau des Jahres, das auf das Jahr des Nullpunkts folgt.
- **Chinesischer Kalender** — Ein Tag im Schaltmonat fällt in Jahren ohne diesen Schaltmonat in den Monat gleicher Zahl; fehlt der 30. eines Monats, gilt der 29.
- **Persischer Kalender** — Der 30. Essfand fällt in Jahren ohne diesen Tag auf den 29. Essfand.
- **Hidschri-Kalender (Umm al-Qura)** — Fehlt der 30. eines Monats, gilt der 29.

Ein Beispiel: Ein Nullpunkt am 10. Adar 5783, einem Gemeinjahr, hat seinen ersten Jahrestag mit «Jahrestag» am 10. Adar II 5784 (`5784-06-10`) und mit «Jahrzeit (aschkenasisch)» am 10. Adar I 5784 (`5784-05L-10`). Die gestaffelte Zeitspanne zählt volle Jahre nach der Regel und darunter Monate und Tage; in einem Schaltjahr des hebräischen oder des chinesischen Kalenders kann ein gezähltes Jahr dreizehn Monate haben.

Außerhalb des Geltungs-Zeitraums einer Tabelle (Abschnitt «Vorlagen mit jährlich wechselndem Aufbau») sagt auch die Ableitung «nicht bekannt», etwa für einen Jahrestag hinter dem Ende des Zeitraums; ebenso für einen Tag am Beginn des Zeitraums, dessen gezählter Monat schon vor dem ersten Tag der Tabelle begänne.

### Werte im Dokument

Der Wert zählt in beide Richtungen vom Nullpunkt weg. Jede Stelle nennt die Anzahl der vollständig vergangenen Einheiten ab 0, auch die kleinste; der Nullpunkt selbst ist damit `0-0-0`. Vor dem Nullpunkt gilt dieselbe Form mit dem Richtungs-Kürzel.

```text
@{Zeitrechnung: 0-0-0}            der Nullpunkt selbst
@{Zeitrechnung: 0-1-18}           ein Monat und achtzehn Tage danach
@{Zeitrechnung: 1-5-0}            ein Jahr und fünf Monate danach
@{Zeitrechnung: 0-0-15 vor GL}    fünfzehn Tage davor
@{Zeitrechnung: 1-0-0 vor GL}     ein Jahr davor
```

Werte nach dem Nullpunkt zählen seit dieser Fassung auch in der kleinsten Stelle ab 0; ein früher eingetragener Wert wird deshalb einen Tag später gelesen als zuvor.

Angezeigt wird daraus die Zeitspanne in der gewählten Tiefe, ohne Bestandteile der Länge null; sie beruht auf derselben Zählung wie der Wert. Reicht die Gliederungs-Tiefe mindestens bis zum Monat, erscheint `0-1-18` als «1 Monat, 2 Wochen, 4 Tage»; `1-5-0` erscheint bei voller Tiefe auf der Standard-Zeitrechnung als «1 Jahr, 1 Quartal, 2 Monate», ohne Tages-Anteil. Der Kurzhinweis nennt zusätzlich den kanonischen Wert und den entsprechenden Zeitpunkt der Bezugs-Zeitrechnung. Steht die Ableitung auf der Standard-Zeitrechnung, erscheinen die Einheiten in Ein- und Mehrzahl; bei selbst definierten Kalendern gilt dafür das Feld «Mehrzahl» der jeweiligen Einheit, ohne Mehrzahl steht immer die Einzahl.

### Picker

Der Picker einer abgeleiteten Zeitrechnung zeigt das Gitter ihres Bezugs: Gewählt wird ein gewöhnliches Datum, eingefügt die Zählung. **«Zum Anker»** springt auf den Nullpunkt.

### Änderungen an der Bezugs-Zeitrechnung

Ein Wert ist eine Koordinate seiner Zeitrechnung. Ändert sich die Bezugs-Zeitrechnung, verschieben sich deshalb auch die Werte ihrer Ableitungen. Der Editor weist dauerhaft auf bestehende Ableitungen hin und verlangt beim Anwenden eine Bestätigung; eine Zeitrechnung mit Ableitungen lässt sich nicht löschen, solange diese bestehen. Reine Benennungen — Namen und Mehrzahl von Ebenen, Zyklen und Gruppierungen sowie Monats- und Wochentags-Namen — verschieben keinen Wert und verlangen keine Bestätigung.
