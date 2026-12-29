# Dokument-Historie

Die Dokument-Historie protokolliert Änderungen eines Markdown-Dokuments als **Revisions-Historie**: Wer ein Dokument über längere Zeit pflegt, sieht, welche Änderungen wann gemacht wurden, kann zwei Stände zeilenweise vergleichen und einen früheren Stand zurückholen. Die Historie liegt in einer **Begleitdatei** neben dem Dokument und reist mit ihm mit, wenn beide Dateien zusammen kopiert oder verschoben werden.

## Markdown-Data-Dateien (.mdd)

Zu einem Dokument `Notizen.md` gehört die Begleitdatei `Notizen.mdd` („Markdown-Data") im selben Ordner. Sie entsteht bei der ersten Speicherung mit aktiver Historisierung und enthält die vollständige Historie: den Ausgangsstand, alle Änderungspakete und in Abständen volle Zwischenstände als Ankerpunkte. Das Format ist lesbarer Klartext (JSON) und bewusst transparent; als Dokument öffnen lässt sich eine `.mdd` nicht.

Dieselbe Begleitdatei nimmt neben der Historie auch die [Dokument-Notiz](notes.md) eines Dokuments auf, in einer eigenen Sektion. Anders als die Historie hat die Notiz aber keine Revisionen und keine Wiederherstellung.

Zwei Punkte sind gut zu wissen:

- Wird das Dokument außerhalb der App **umbenannt oder verschoben**, muss die Begleitdatei von Hand mitgenommen werden, sonst verliert die Historie den Anschluss und beginnt neu.
- In Ordnern, die mit anderen Programmen **synchronisiert, gesichert oder versioniert** werden, wandern die `.mdd`-Dateien mit. Das ist gewollt (die Historie gehört zum Dokument), sollte aber bekannt sein: Die komplette Änderungs-Historie eines Dokuments reist mit der Begleitdatei.

## Einschalten: drei Ebenen

Ab Werk ist die Historisierung **aus**. Sie wird auf drei Ebenen geschaltet; die speziellere Ebene gewinnt, nicht gesetzte Ebenen erben von der nächst-allgemeineren:

| Ebene | Ort | Wirkung |
|---|---|---|
| Dokument | YAML-Eigenschaft `history` im Frontmatter | schlägt Bereich und App |
| Bereich | Bereichsdatei `Area_Settings.mdda` im Bereichs-Wurzelordner | schlägt die App-Einstellung, gilt für alle Dokumente im Bereich |
| App | Einstellungen → Verhalten → Dokument-Historie | Grundeinstellung für alles Übrige |

Die Dokument-Ebene steht im Frontmatter:

```yaml
---
history: true
---
```

`history: false` schaltet ab, eine fehlende Eigenschaft erbt. Am einfachsten setzt das Klick-Menü des Statusbar-Symbols die Eigenschaft (aktivieren, deaktivieren, Erbwert verwenden). Der Bereichs-Default wird im Einstellungs-Eintrag „Dokument-Historie" der Navigations-Gruppe „Aktueller Bereich" gesetzt (nur bei geöffnetem Bereich sichtbar; bei geöffnetem Buch heißt die Gruppe **Aktuelles Buch**, bei geöffnetem Bücherregal **Aktuelles Bücherregal**); die Bereichsdatei entsteht erst beim ersten Setzen.

**Abschalten löscht nichts.** Die Protokollierung pausiert nur; die Begleitdatei bleibt erhalten. Beim Wiedereinschalten wird die Lücke als ein zusammengefasstes Paket nachgetragen, die Historie bleibt lückenlos nachvollziehbar.

## Änderungspakete

Damit häufiges Speichern (etwa mit automatischem Speichern) die Historie nicht mit Kleinst-Schritten flutet, fasst die App aufeinanderfolgende Speicherungen zu einem **Änderungspaket** zusammen. Zwei Zeitfenster steuern das (Einstellungen → Verhalten):

- **Maximale Paket-Dauer** (Vorgabe 5 Minuten): Danach beginnt ein neues Paket, auch wenn durchgehend gearbeitet wird.
- **Inaktivitäts-Schluss** (Vorgabe 2 Minuten): Nach einer Pause ohne Änderung beginnt die nächste Speicherung ein neues Paket.

Jedes Paket trägt Zeitstempel und den erkannten Auslöser: **Bearbeitung** (in der App gespeichert) oder **Extern** (die Datei wurde von einem anderen Programm geändert; die App erkennt das beim Öffnen und vor jedem Speichern und trägt die Differenz nach, statt die Historie brechen zu lassen).

**Vor jedem Speichern prüft die App außerdem, ob die Datei noch so dasteht, wie sie sie zuletzt gelesen hat**, gleich ob die Historisierung eingeschaltet ist. Hat sich die Datei inzwischen auf anderem Weg geändert, etwa durch ein anderes Programm oder an einem anderen Rechner, schreibt das Speichern nichts und zeigt den Dialog «Datei inzwischen geändert» mit «Vom Datenträger neu laden» und «Eigene Version behalten». «Eigene Version behalten» überschreibt nur den Stand, den der Dialog vorgefunden hat. Wurde die Datei geändert, während der Dialog offen war, und wird danach «Eigene Version behalten» gewählt, schreibt die App nicht, sondern zeigt den Dialog noch einmal mit dem Hinweis, dass die Datei inzwischen erneut geändert wurde; geschrieben wird erst nach der neuen Antwort. In allen anderen Fällen nennt der Dialog den allgemeinen Grund. Bevor die App eine inzwischen geänderte Fassung überschreibt oder mehrere Dateien eines [geteilten Dokuments](document-parts.md) schreibt, sichert sie den bisherigen Stand in der Historie, gleich ob die Historisierung eingeschaltet ist. Lässt sich der bisherige Stand nicht sichern, schreibt die App nicht und zeigt den Dialog «Sicherung nicht möglich» mit dem Grund und drei Wegen: «Speichern unter…», «Ohne Sicherung speichern» und «Abbrechen». Das automatische Speichern schreibt in diesem Fall ebenfalls nicht und weist in der Statusleiste darauf hin.

**Gefragt wird nur bei einem wirklich fremden Stand.** Bemerkt die App, dass sich eine Datei geändert hat, deren Reiter ungespeicherte Eingaben trägt, liest sie die Datei zuerst. Trägt die Datei den Stand, den die App zuletzt geladen hat, oder genau den Text im Reiter, erscheint der Dialog nicht, und die Eingaben bleiben. Wer «Eigene Version behalten» gewählt hat, wird zu demselben fremden Stand kein zweites Mal gefragt; trägt die Datei später wieder den zuletzt geladenen Stand, speichert das nächste Speichern ohne Rückfrage. Als fremd gilt auch, was ein [Workflow](workflows.md) der App oder das Ergänzen der [Journal-Eigenschaften](journals.md) in die Datei geschrieben hat, während im Reiter eine Eingabe begann; auch dann kann der Dialog erscheinen. Lässt sich die Datei dabei nicht lesen, zeigt der Reiter ihren Namen ohne Rückfrage durchgestrichen als fehlend; die Eingaben bleiben im Reiter.

Bei «Speichern unter» gibt es diesen Dialog nicht, denn das Ersetzen der Ziel-Datei ist im Speichern-Dialog schon bestätigt. Ändert sich die Ziel-Datei genau in diesem Augenblick, versucht die App es still erneut, höchstens dreimal, und meldet erst danach im Fehler-Dialog, dass nichts geschrieben wurde.

**Unter Windows** kann das Speichern auch melden: «Das Dokument wird gerade von einem anderen Rechner oder einer zweiten laufenden EM4me gespeichert.» Gemeint ist ein anderer Rechner an derselben Freigabe oder eine zweite laufende Instanz der App, etwa die portable neben der installierten Fassung; andere Programme hält diese Sperre nicht auf. Die Meldung erscheint erst, nachdem die App acht Sekunden vergeblich gewartet hat, und geschrieben ist dann nichts. Das Dokument bleibt als geändert markiert, erneutes Speichern genügt, und Schließen wie Beenden fragen wie gewohnt nach den ungespeicherten Änderungen. Das automatische Speichern übergeht das Dokument in diesem Fall still und versucht es beim nächsten Mal wieder.

Unter Linux schützt allein die Prüfung vor dem Schreiben ein Dokument beim Speichern. Speichern zwei laufende EM4me dasselbe Dokument fast gleichzeitig, etwa auf zwei Linux-Rechnern an einer gemeinsamen Freigabe, bleibt ein kurzes Zeitfenster, meist Bruchteile einer Sekunde, bei großen Dateien oder langsamen Netz-Freigaben auch einige Sekunden, in dem eine der beiden Änderungen verloren gehen kann. Dasselbe ist zwischen einem Windows- und einem Linux-Rechner an derselben Freigabe anzunehmen.

**Kann eine Datei nicht geschrieben werden**, ob beim Speichern, bei «Speichern unter», beim Export als portables Markdown oder beim Export einer Canvas-Fläche in ein Austausch-Format, zeigt der Dialog «Schreibfehler» den Pfad und einen Satz in der Sprache der App zum Grund, etwa zu fehlender Berechtigung oder einem vollen Datenträger.

**Fehlt der Ordner des Bereichs** oder ist er nicht erreichbar, etwa nach dem Löschen im Dateimanager, durch den Workflow-Befehl `delete` mit `allow-root` oder bei einem getrennten Netzlaufwerk, schreibt das Speichern nichts. Ein Dialog sagt, dass der Ordner fehlt oder nicht erreichbar ist und das Dokument nicht gespeichert wurde, und bietet drei Wege: «Erneut versuchen» speichert am bisherigen Ort, sobald der Ordner wieder da ist. «Speichern unter…» nimmt einen Ort außerhalb des Bereichs an; die neue Datei öffnet sich in einer Applikation ohne Bereich, und das Dokument hier gilt als gespeichert. «Abbrechen» lässt den Text im Editor und das Dokument als geändert markiert. Das automatische Speichern zeigt in diesem Fall nur einen Hinweis in der Statusleiste.

**Wege, die ohne Rückfrage in eine Datei schreiben**, etwa das Abhaken in einer Aufgaben-Abfrage, die Pflege von Ereignissen, das Ersetzen im Bereich, das Nachführen von Verweisen beim Umbenennen oder das Vereinen der Teile eines geteilten Dokuments, zeigen bei einem solchen Zusammenstoß keinen Dialog. Sie lesen die Datei neu, wenden ihre Änderung auf den neuen Stand an und versuchen es still erneut, höchstens dreimal. Erst danach melden sie, dass nicht geschrieben wurde, etwa mit «Nicht geschrieben: Die Datei wurde mehrmals hintereinander auf anderem Weg geändert. Nichts ist überschrieben, bitte erneut versuchen.» Passt ihre Änderung nicht mehr zum neuen Stand, melden sie das sofort. Ein Workflow-Schritt versucht es dagegen nicht erneut: Er schreibt nichts, und der Lauf bricht mit dem Grund ab (Seite [Workflows](workflows.md)).

## Herkunft einer Änderung

Jedes Änderungspaket hält außerdem fest, **unter welchem Anmeldenamen** und **auf welchem Rechner** es entstanden ist. Die Historien-Ansicht zeigt beides in zwei eigenen Spalten, damit die Unterscheidung zwischen Person und Gerät sichtbar bleibt. Wer an mehreren Rechnern arbeitet, sieht damit, wo eine Änderung entstand; sobald ein Bestand geteilt wird, auch von wem.

Die Angabe ist eine **Feststellung zum Zeitpunkt der Änderung**, kein verwaltetes Benutzerkonto. Sie wird abgelesen, nicht vergeben, und sie wird nie nachträglich umgeschrieben: Wird ein Anmeldename später umbenannt, bleiben alte Einträge unverändert. Lässt sich eine der beiden Angaben nicht ermitteln, bleibt die Spalte leer, statt einen Ersatzwert zu erfinden.

Einträge aus der Zeit vor dieser Funktion tragen keine Herkunft; nachträglich ergänzen lässt sie sich nicht, weil sie nicht rekonstruierbar ist. Eine **von außen** vorgenommene Änderung bekommt ebenfalls keine Herkunft, denn die App bemerkt sie nur und weiß nicht, wer sie gemacht hat.

**Beim Weitergeben eines Dokuments reist die Angabe mit.** Wer die Begleitdatei zusammen mit dem Dokument weitergibt, gibt damit auch die Anmeldenamen weiter, die darin stehen. Einen eigenen Weg, sie vorher zu entfernen, gibt es nicht; wer das nicht möchte, schaltet die Historisierung ab (siehe oben, drei Ebenen). Ohne Historie entsteht auch keine Herkunft.

## Statusbar

Das Uhr-Symbol in der Statusbar zeigt den Zustand des aktiven Dokuments:

- **Aktiv** (ausgefüllt): Änderungen werden protokolliert.
- **Pausiert** (umrandet): Historisierung ist wirksam aus, eine Begleitdatei existiert.
- **Inaktiv**: Historisierung ist aus, keine Begleitdatei vorhanden.

Der Tooltip nennt zusätzlich, welche Ebene die Einstellung bestimmt (Datei, Bereich oder App). Ein Klick öffnet das Menü mit der Historien-Ansicht und den Schaltern für die Dokument-Ebene.

## Historien-Ansicht

„Ansicht → Dokument-Historie" (oder das Statusbar-Menü) öffnet die Revisionsliste des aktiven Dokuments als eigenen, schreibgeschützten Tab: neueste Revision oben, darunter alle Pakete mit Zeitpunkt, Auslöser und Änderungsumfang (+eingefügte/−entfernte Zeilen), ganz unten der Ausgangsstand. Der Tab liegt unmittelbar rechts neben dem Tab des Dokuments. Pro Fenster gibt es genau eine Historien-Ansicht; wird sie für ein anderes Dokument geöffnet, wandert derselbe Tab neben dessen Tab.

- **Ansehen** zeigt den vollständigen Stand einer Revision unterhalb der Liste.
- **Vergleichen** stellt zwei ausgewählte Stände (Spalten „Von" und „Bis", wahlweise auch gegen den aktuellen Stand) zeilenweise gegenüber: entfernte Zeilen rot, eingefügte grün, dazwischen Auslassungs-Marker für unveränderte Passagen.
- **Wiederherstellen** lädt den gewählten Stand in den Editor-Tab des Dokuments. Das Dokument gilt dann als geändert; erst das Speichern macht die Wiederherstellung wirksam und erzeugt dabei eine **neue** Revision. Frühere Revisionen werden nie gelöscht oder überschrieben.
