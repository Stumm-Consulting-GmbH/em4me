# Installierte Fassung

EM4me gibt es als installierte und als portable Fassung. Die installierte Fassung richtet der Installations-Assistent `EM4me-<Version>-Setup.exe` unter Windows ein. Sie erscheint danach in der Programmliste von Windows, im Startmenü und mit einer Verknüpfung auf dem Desktop. Was die Fassung ohne Installation anders macht, steht auf der Seite [Portable Fassung](portable-version.md).

## Installieren

Der Installations-Assistent führt in dieser Reihenfolge durch seine Seiten:

1. **Für wen installiert wird:** nur für Sie oder für alle Benutzer des Rechners.
2. **Zielordner:** Der Assistent schlägt einen Ordner vor; Sie können einen anderen wählen.
3. **Datei-Zuordnung:** die Wahl, ob Markdown-Dateien mit EM4me geöffnet werden (Abschnitt «Datei-Zuordnung»).
4. **Installieren:** Erst jetzt kopiert der Assistent das Programm und setzt die Zuordnung, sofern sie gewählt ist.
5. **Abschluss:** Auf der letzten Seite lässt sich EM4me gleich starten.

## Datei-Zuordnung

Die Seite **«Datei-Zuordnung»** erscheint nach der Wahl des Zielordners und vor dem Schritt «Installieren». Sie nennt die Datei-Endungen `.md`, `.markdown`, `.mdown` und `.mkd` und trägt den Schalter **«EM4me für Markdown-Dateien registrieren»**, der vorbelegt ist. Die Seite erscheint in der Sprache des Installations-Assistenten, wenn diese Deutsch, Englisch, Spanisch, Französisch oder Italienisch ist, und in jeder anderen Sprache englisch.

- **Schalter gesetzt:** EM4me wird für diese vier Endungen als Programm zum Öffnen eingetragen und erscheint zusätzlich in ihrer Liste «Öffnen mit». Ein Doppelklick auf eine Markdown-Datei im Dateimanager öffnet sie dann in EM4me. Die Zuordnung wirkt sofort, ohne neue Anmeldung.
- **Schalter abgewählt:** Der Assistent setzt keine Zuordnung. Markdown-Dateien öffnen sich weiter mit dem Programm, das bisher zuständig war; in EM4me öffnen Sie sie über «Datei → Datei öffnen…».

Die Zuordnung gilt nur für das Windows-Konto, unter dem der Installations-Assistent läuft, auch wenn EM4me für alle Benutzer installiert wird; meist ist das der angemeldete Benutzer.

## Installation über eine frühere Fassung

Installieren Sie eine neue Fassung über eine schon installierte, zeigt der Assistent wie bei der ersten Installation auch die Wahl des Zielordners. Die Seite «Datei-Zuordnung» erscheint ebenfalls wieder, mit vorbelegtem Schalter, und ihre Wahl gilt für die neue Fassung:

- Bleibt der Schalter gesetzt, besteht die Zuordnung danach wie zuvor.
- Wählen Sie ihn ab, besteht danach keine Zuordnung von EM4me mehr. Der Assistent nimmt dabei nur zurück, was EM4me selbst eingetragen hat, nach denselben Regeln wie beim Entfernen (Abschnitt «EM4me entfernen»).

Ihre Einstellungen bleiben bei einer Installation über eine frühere Fassung erhalten.

## Die Zuordnung später ändern

Die Wahl bei der Installation lässt sich jederzeit in Windows ändern, ohne EM4me neu zu installieren:

- **Für alle Dateien einer Endung:** in den Windows-Einstellungen unter **«Apps → Standard-Apps»**. Dort wählen Sie für eine Endung wie `.md` das Programm, das sie öffnen soll, etwa EM4me oder ein anderes.
- **Für eine einzelne Datei:** im Dateimanager über das Kontextmenü der Datei, **«Öffnen mit»**. Hat die Installation EM4me eingetragen, steht es dort in der Liste.

## EM4me entfernen

EM4me wird über die Programmliste von Windows entfernt. Dabei nimmt die Deinstallation nur die eigenen Einträge der Datei-Zuordnung zurück:

- Die Voreinstellung einer Endung wird nur geleert, wenn sie noch auf EM4me zeigt. Haben Sie inzwischen ein anderes Programm als Standard gewählt, bleibt diese Wahl bestehen.
- Die Einträge anderer Programme in der Liste «Öffnen mit» bleiben erhalten.

Ihre Einstellungen und Ihre Dokumente bleiben beim Entfernen erhalten. Die Einstellungen liegen im Benutzerprofil; eine spätere Installation verwendet sie weiter.

## Die portable Fassung

Die portable Fassung nimmt keine Datei-Zuordnung vor und erscheint nicht in der Programmliste von Windows. Einzelheiten auf der Seite [Portable Fassung](portable-version.md).
