# Testkonventionen

Zentrales Konventionen-Dokument für die automatisierten Tests.
Die projekt-lokale `CLAUDE.md` führt nur die Pflicht-Gates und verweist
für alle Details hierher; die übergreifenden
Entwicklungsrichtlinien
führen die Teststrategie ebenfalls nur als Kernsätze mit Verweis auf
dieses Dokument.

## Ordnerstruktur

```
test/
├── unit/        Vitest: Unit- und Snapshot-Tests (Node, Electron-frei)
│   ├── markdown/  Tests der Markdown-Verarbeitung
│   ├── render/    Tests und Snapshots der Render-Pipeline
│   └── renderer/  Tests der Renderer-Module
├── e2e/         Playwright: End-to-End-Tests gegen die echte App
│   ├── helpers/     gemeinsame Helpers (App-Start, Selektoren, Datei-Warten)
│   ├── smoke/       Smoke-Suite über die Kernabläufe
│   ├── funktionen/  Funktions-Specs je Bereich
│   ├── regression/  Regressions-Specs zu behobenen Fehlern
│   └── perf/        Laufzeit-Messungen
└── fixtures/    statisches Test-Material (Unterordner siehe fixtures/README.md)
```

Bewusst `test/` (Singular, klein): der gitignorierte Top-Level-Ordner
`Tests/` (manuelles Test-Material pro Task, eigener Abschnitt unten)
bleibt unberührt; auf case-insensitivem NTFS wäre `tests/` mit `Tests/`
kollidiert.

## Manuelles Test-Material im Ordner `Tests/`

Alle manuell verwendeten Test-Markdown-Dateien liegen im Top-Level-Ordner
`Tests/`. Er ist per `.gitignore` ausgeschlossen, das Material gehört
nicht ins Repositorium und ist clone-lokal. Zur Abgrenzung gegen die
übrigen Top-Level-Ordner ausserhalb der Versionskontrolle: `dist/` und
`releases/` (seit dem 2026-10-31 Wegwerf-Output; das Versions-Archiv liegt am
gemeinsamen Ablage-Ort) gehören zum Bau und tragen ihre Regeln in der
Release-Strecke,
Kapitel 4; die Regeln der übrigen ignorierten Ordner stehen im
PM-README.
Der Ordner für abgelöstes Material ist hier bewusst nicht namentlich genannt:
Diese Datei geht in den öffentlichen Quellcode-Export, und die Namen der
privaten Arbeitsablagen gehören nicht hinein (Wächter-Befund der Auslieferung
1.108.0).

**Namens-Konvention pro Task:**

- **Eine Test-Datei:** `Tests/test-4t-<id>.md`. Beispiel:
  `Tests/test-4t-0061.md`.
- **Mehrere Test-Dateien:** Unterordner `Tests/test-4t-<id>/` mit den
  zusammengehörigen Dateien. Beispiele im Bestand: `Tests/test-4t-0050/`,
  `Tests/test-4t-0054/`, `Tests/test-4t-0055/`, `Tests/test-4t-0056/`.
- **Gemeinsamer Bereich mehrerer Tasks:** gefäß-benannter Unterordner
  `Tests/test-<Epic-Kennung>-<kurz>/`, die Kennung vier- oder sechsstellig.
  Beispiele im Bestand: `Tests/test-3E-000340/`, `Tests/test-3E-000341/`.
  Er zählt als Material jedes Tasks, der in seinem Kopf-Block-Feld `Epic`
  dieses Epic nennt; ein Ordner ohne das Präfix `test-` zählt nicht.
- Pro Code-Task entsteht die Datei oder der Unterordner **vor** dem
  Abnahme-Auftrag. Inhalt: Markdown-Beispiele, die die Akzeptanz-Smoke-Tests
  aus dem Plan abdecken. Die Prüf-Anleitung verlangt von der Abnahme nie,
  Material selbst anzulegen; das Material reist als Archiv im
  Abnahme-Auftrag mit (`--material`), und die Anleitung nennt, wo es in der
  Prüfmaschine liegt. Der Lauf `node scripts/offene-pruefungen.js
  <Gefäß-Kennung>` weist je Task mit offener manueller Prüf-Zeile auf
  fehlendes Material hin.
- Verlangt ein Handgriff einen Bereich, ist das Material ein Ordner, und die
  Anleitung nennt ihn als den zu öffnenden Bereich. Derselbe Lauf weist auch
  darauf hin, sobald eine offene Prüf-Zeile im Prüf-Text oder Messort einen
  Bereich nennt und das Material eine Einzeldatei ist (seit dem 2026-10-25;
  Anlass war eine Anleitung, die das Öffnen «in einem Bereich» verlangte und
  sechs lose Dateien vorlegte).
- Ändert ein Kommando der Anleitung eine Angabe im Kopf eines Dokuments, trifft
  es allein diese Zeile, nie jede Fundstelle der Datei: ein Suchmuster mit
  Zeilenanfang, Einrückung und Zeilenende, höchstens eine Ersetzung, und die
  Kontrolle mit demselben Anker. Die Ausgabe, die die Anleitung ankündigt, ist
  vorher an einer Kopie des Materials nachgesehen. Vorlage für die PowerShell
  der Prüfmaschine (`$p` ist der Pfad des Dokuments):

  ```powershell
  $t = [IO.File]::ReadAllText($p)
  [IO.File]::WriteAllText($p, [regex]::new('(?m)^  defaultRole: librarian(?=\r?$)').Replace($t, '  defaultRole: assistant', 1))
  Select-String -Path $p -Pattern '^  defaultRole: ' | ForEach-Object Line
  ```

  Seit dem 2026-12-13 (von der Steuerung entschieden am 2026-12-12); Anlass war
  eine Anleitung, deren Ersetzen auch den Fließtext traf und deren Kontrolle
  zwei Zeilen statt einer zeigte.

**Material für Sicht-Prüfungen muss deutlich sichtbar sein.**
Test-Material ist Teil der Prüf-Schnittstelle. Ein technisch korrektes,
aber praktisch unsichtbares Artefakt (etwa ein 1×1-Pixel-Bild) erzeugt
einen Falsch-Befund und kostet eine Iterationsrunde. Bilder, Farben und
Layout-Beispiele deshalb kräftig und groß genug anlegen, bei Delegation
an Subagenten die Sichtbarkeit ausdrücklich vorgeben. Bei einer Meldung
„wird nicht angezeigt" zuerst automatisiert klären, ob das Produkt oder
das Material die Ursache ist.

**Was die Sitzung herstellen kann, stellt sie her, statt es zu beschreiben.**
Verlangt eine Prüfung einen Ausgangszustand, den der Product Owner sonst
selbst aufbauen müsste — eingerichtete Ordner, angelegte Objekte, eine
bestimmte Einstellung —, legt die Sitzung ihn unter `Tests/` an, und die
Anleitung nennt nur noch den Weg dorthin. Hergestelltes Material entsteht über
die echten Module der Anwendung und wird nicht von Hand geschrieben, sonst
prüft die Anleitung eine Form, die der reale Bestand nicht hat. Verbraucht ein
Durchgang den Zustand, gehört ein Rücksetz-Schritt dazu. Die Grenze ist das
Können: Was die Sitzung nicht herstellen kann — ein zweiter Rechner, ein
fremdes Konto —, wird beschrieben.

Die Regel gilt seit dem 2026-09-22 (Entscheidung des Product Owners vom
2026-09-21) und ergänzt das Material um den **Ausgangszustand**: Bis dahin
kannte dieser Abschnitt nur Beispiel-Dateien, an denen geprüft wird, nicht
aber eingerichtete Ordner, angelegte Objekte oder eine Einstellung, von der
die Prüfung ausgeht. Anlass war eine Anleitung, die verlangte, in «Bereich A»
ein Kalender-System aufzubauen und es in «Bereich B» einzulesen, ohne zu
sagen, was die beiden Bereiche sind und wo sie liegen; der Product Owner
konnte nicht beginnen, und erst zwei über die echten Module erzeugte
Bereichs-Ordner samt Rücksetz-Skript machten die Prüfung möglich. Die beiden
Auflagen tragen je ihren Grund: **Über die echten Module**, weil von Hand
geschriebenes Material mit der Anleitung eine Form teilt, die der reale
Bestand nicht hat — beide sind dann einig und falsch (Fehlerklasse `L10`,
Untertyp `U2`). **Rücksetz-Schritt**, weil ein Ausgangszustand, den der erste
Durchgang verbraucht, jede Wiederholung der Prüfung zu einer anderen Prüfung
macht. Die Gegenlese-Frage der Prüf-Anleitung (Konzept «Test-Strategie und
Qualitätssicherung», Kapitel 5.4) fragt genau danach; ein Wächter ist bewusst nicht vorgesehen,
weil «kann die Sitzung den Zustand herstellen» keine Datei-Eigenschaft ist,
und ein Wächter über die bloße Anwesenheit eines Ordners je Task erzeugte den
leeren Ordner dort, wo nichts herzustellen ist.

### Einen neuen Stand neben der eigenen Arbeit prüfen

**Der Weg ist die zweite Ausprägung.** Sie ist dieselbe Anwendung mit einer
eigenen Identität und deshalb neben der produktiv genutzten lauffähig: eigenes
Nutzerdaten-Verzeichnis, eigener Einzel-Instanz-Lock, eigener Eintrag in der
Taskleiste. Gebaut wird sie mit

```bash
npm run build:pruefstand
```

Das Ergebnis liegt als `EM4me-Pruefstand-<version>-Portable.exe` in `dist/` und
wird per Doppelklick gestartet; eine laufende produktive Anwendung stört das
nicht, und es braucht keine Umgebungsvariable und keine bestimmte Shell.
Erkennbar ist sie an drei Stellen: am Fenstertitel `EM4me (Pruefstand)`, am
blauen statt goldenen Symbol und am eigenen Eintrag der Taskleiste. Innerhalb
der zweiten Ausprägung wirkt der Einzel-Instanz-Schutz unverändert — ein
zweiter Start reicht sein Datei-Argument an das laufende Fenster weiter.

Sie ist **kein Release-Artefakt**: Sie wandert nicht ins Versions-Archiv, wird
nicht ausgeliefert, und ausgeliefert wird ausschließlich die produktive
Ausprägung.

**Zwei Einschränkungen, die zum Weg gehören:**

1. **Die Einrichtung ist zunächst leer.** Keine Einstellungen, keine Bereiche,
   keine wiederhergestellte Sitzung; die Sprache ist die Auslieferungs-Vorgabe
   (Englisch). Wer den eigenen Stand sehen will, richtet ihn einmal ein; das
   Verzeichnis bleibt zwischen zwei Starts erhalten. Die einmalige Übernahme
   der produktiven Einrichtung beim ersten Start ist als eigener Vorgang
   angelegt und noch nicht gebaut.
2. **Die Inhalte sind nicht getrennt.** Bereiche und Dokumente liegen im
   Dateisystem, und die Bereichs-Konfiguration liegt im Bereichs-Ordner
   selbst; beide Instanzen schreiben in dieselben Dateien, wenn sie denselben
   Bereich öffnen. Deshalb gilt die **Bereichs-Kopie** als Arbeitsweise
   (Entscheidung des Product Owners vom 2026-09-01): den zu prüfenden Bereich
   vor dem Start kopieren und in der zweiten Ausprägung allein die Kopie
   binden. Gegen Datenschäden durch einen ungeprüften Stand schützt nichts
   anderes — die Trennung der Ausprägungen erfasst die **Einrichtung**, nicht
   den **Inhalt**.

**Der Weg mit Bordmitteln bleibt daneben bestehen**, denn er trägt den
Release-Smoke-Test: Die installationsfreie Programmdatei startet mit der
Umgebungsvariablen `SCG_TEST_USER_DATA` auf ein eigenes Verzeichnis und
bekommt damit ebenfalls ein eigenes Nutzerdaten-Verzeichnis und einen eigenen
Lock, weil die Umleitung in `src/main/main.js` vor dem Lock steht.

```powershell
$env:SCG_TEST_USER_DATA = "$env:LOCALAPPDATA\EM4me-Pruefstand-Bordmittel"
& "C:\Pfad\zu\EM4me-<version>-Portable.exe"
```

Für **manuelles Arbeiten** ist er der schlechtere der beiden Wege, und zwar
aus einem Grund, den die zweite Ausprägung eigens vermeidet: Dieselbe Variable
setzt die Testlauf-Kennung, das Fenster erscheint deshalb ohne Fokus und wird
nie von selbst in den Vordergrund geholt. Bedienbar ist es vollständig, es
kommt nur nicht nach vorn. Dazu gilt die Variable nur für die Shell, in der
sie gesetzt wurde; ein Doppelklick im Explorer startet ohne sie und landet in
der laufenden produktiven Instanz. Der Smoke-Test der Release-Strecke
(Kapitel 5) benutzt denselben Mechanismus aus Sicht der Sitzung;
Prozess-Messung und Aufräumen stehen dort und werden hier nicht wiederholt.
Die Sitzung startet dafür nichts am Bildschirm des Rechners; solange die
Tafel im Abschnitt [«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt)
keinen abgeschirmten Weg nennt, ist der Schritt für sie angehalten und wird
gemeldet.

### Einen blockierten Anzeige-Prozess prüfen: die Blockade-Hilfe

**Zwei Erkennungs-Merkmale, bevor der Verdacht auf das Programm fällt.** Bei
der Test-Iteration zu 1.120.0 blieb der Hinweis «Fenster antwortet nicht» über
zwei Minuten aus, und der Verdacht fiel zuerst auf das Programm; die Ursache
lag in der Entwickler-Konsole, die den eingetippten Befehl `while(true){}`
noch nicht ausgeführt hatte (zweites Return nötig) und eingefügten Code bis
zur einmaligen Eingabe von `allow pasting` verweigert. Ein wirklich
blockierter Anzeige-Prozess **friert die Oberfläche ein**: kein Scrollen,
kein Reiter-Wechsel, kein Tippen im Editor. Und `while(true){}` **liefert nie
ein Ergebnis**, weshalb die Konsole eine laufende und eine nicht ausgeführte
Eingabe gleich darstellt — ein Bildschirmfoto der Konsole unterscheidet die
beiden Fälle nicht. Wer prüft, prüft die Oberfläche, nicht die Konsole.

**Die Blockade-Hilfe setzt die Blockade von außen und liefert einen Beleg**
statt einer Beobachtung (seit dem 2026-09-03, Windows):

```bash
node scripts/blockade-probe.js --exe "releases\EM4me-<version>-Portable.exe" --bestaetigen
```

Ohne `--exe` läuft der Entwicklungs-Stand (`electron .`, Renderer vorher mit
`npm run build:renderer` gebaut). Das Werkzeug startet die Anwendung mit
eigenem Nutzerdaten-Verzeichnis (Profil-Vorbelegung aus der einen Quelle,
deutsche Oberfläche) und `--remote-debugging-port`, setzt über das
Remote-Debugging-Protokoll `while(true){}` im Anzeige-Prozess ohne Zeitlimit
(das die Schleife sonst nach einer Millisekunde abbräche), prüft mit einer
zweiten Auswertung, dass der Prozess wirklich steht, schickt dem Hauptfenster
`WM_CLOSE` (der Weg des X) und wartet auf den Hinweis-Dialog (Windows-Klasse
`#32770` im eigenen Prozessbaum). Mit `--bestaetigen` löst es die erste
Schaltfläche «Trotzdem schließen» über `WM_COMMAND` aus, sonst wartet es auf
den Tester. Der Beleg unter `test-berichte/blockade-probe-<zeitstempel>.json`
trägt die Zeitpunkte Start, Fenster sichtbar, Blockade gesetzt,
Schließen-Befehl, Hinweis-Dialog, Bestätigung, Dialog geschlossen und Fenster
geschlossen; gemessen am 2026-09-03 erscheint der Dialog nach 20,3 bis 20,7 s.
Beendet wird nur der eigene Prozessbaum, nie pauschal nach Prozessname. Was das
Werkzeug am 2026-09-03 zutage brachte — das Fenster bleibt nach «Trotzdem
schließen» stehen —, ist als eigener Vorgang im Pflege-Gefäß der
Fehlerbehebung verortet.

**Eine Sitzung fährt die Blockade-Hilfe nur in der Prüfmaschine** (seit dem
2026-11-25), nie am Bildschirm des Rechners:

```bash
node scripts/test-windows-vm.js blockade
node scripts/test-windows-vm.js blockade --programmdatei
```

Ohne Schalter läuft der Entwicklungs-Stand, mit `--programmdatei` die vorher
am Rechner mit `npm run build` gebaute `EM4me.exe` aus `dist/win-unpacked`,
nicht die Portable-EXE; für die Portable-Hülle gibt es keinen Weg; die Verweigerungs-Regeln
des Schalters gelten wie beim Ablauf-Lauf gegen den Bau. Die Maschine fährt
`node scripts/blockade-probe.js --bestaetigen`, und ihr Beleg kommt als
`test-berichte/blockade-probe-<zeitstempel>.json` in den Arbeitsbaum zurück;
das Werkzeug fasst ihn in seiner Ausgabe zusammen (Gegenprobe, Sekunden bis
zum Hinweis-Dialog, ausgelöste Schaltfläche, Fenster geschlossen). Der Weg ist
im Abschnitt [«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt)
eingetragen.

## Linux-Prüfumgebung im Container

Die Prüfung der Linux-Artefakte braucht eine echte Desktop-Sitzung; sie entsteht als
Docker-Container-Paar und ist Wegwerf-Material. **Aufbau und Zugang, die Zusammensetzung des
Prüf-Materials und der Abriss stehen in den Konzept-Dokumenten des Projekts, nicht hier** — die Umgebung ist
Infrastruktur der Plattform-Auslieferung und kein Prüf-Detail dieser Suite. Hier steht allein
der Aufruf, der das Material herstellt und prüft (unten).

Was sie für die Prüfung bedeutet: Sie deckt Starter-Eintrag, Datei-Zuordnung, Dialoge und
Fensterverhalten ab. Zwei Dinge sind in ihr mangels dbus und Desktop-Portal **nicht
entscheidbar** und gehören als benannte Grenzen in die Release-Hinweise statt als Befund:
ob die Anwendung die Hell/Dunkel-Vorgabe des Systems übernimmt, und ob eine Erinnerung
zusätzlich als System-Benachrichtigung erscheint. Ebenso wenig deckt sie das Verhalten
anderer Arbeitsumgebungen ab; ein Nachweis gilt für die Konstellation, in der er geführt
wurde.

**Ihr Prüf-Material erzeugt ein Werkzeug, und vor jeder Linux-Abnahme wird es geprüft**
(seit dem 2026-09-23). Die Umgebung läuft auch ohne ihr Material und sieht dann vollständig
aus; deshalb gehört die Vollständigkeits-Meldung vor die Abnahme, nicht das Vertrauen in einen
laufenden Container:

```bash
node scripts/linux-pruefmaterial.js            # erzeugen, danach prüfen
node scripts/linux-pruefmaterial.js --pruefen  # nur prüfen, Rückgabewert 1 bei Lücke
```

Standard-Ziel ist der Container `em4me-nachweis` mit dem Heimatverzeichnis `/home/kasm-user`;
`--ziel <Container>:<Pfad>` oder `--ziel <Ordner>` wählt ein anderes. Der Container muss laufen
(`docker start em4me-nachweis`), sonst endet das Werkzeug mit Rückgabewert 2. Ein Prüf-Durchgang
verbraucht den Prüfpunkt zu Bestands-Daten; `--pruefen` meldet das Profil danach als
«verbraucht», und ein erneuter Aufruf ohne Schalter setzt es zurück. Ein Ordner auf einem
Windows-Rechner kann die Schreibweisen-Kollisionen nicht tragen und wird mit dieser Lücke
gemeldet. Die Prüfdatei `test/unit/linux-pruefmaterial.test.js` hält beide Richtungen fest.

**Bedient wird die Umgebung bei einer Abnahme nur über `node scripts/abnahme-linux.js`**
(seit dem 2026-11-28, Zeile «Abnahme der Linux-Pakete» der Tafel im Abschnitt
[«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt)). Die Abnahme-Sitzung nutzt
keinen anderen Weg in den Container. **Das Material erzeugt und prüft die Sitzung, die den
Abnahme-Auftrag anlegt**, vor dem Anlegen und nur bei freier Marke
`belegt-linux-em4me-nachweis.json`: `docker start em4me-nachweis`, dann
`node scripts/linux-pruefmaterial.js`, danach `docker stop em4me-nachweis`. Das Zurücksetzen im
`beginnen` der Abnahme lässt das Material unberührt. Es entfernt nur den Abnahme-Ordner, das
Profil `~/.config/em4me` und ein installiertes Paket.

**Verhältnis zum Prüfstand-Abbild** (Abschnitt «Das Kommando»): Beide sind Container, aber
getrennte Dinge. Das Prüfstand-Abbild trägt die **automatisierten** Gates des Linux-Laufs, wird bei
jedem Lauf neu gestartet und braucht dieses Material nicht; die Prüfumgebung hier dient der
**manuellen** Abnahme in einer Desktop-Sitzung, überdauert zwischen zwei Releases und trägt
das Material. Das Werkzeug berührt das Prüfstand-Abbild nicht. Seit dem 2026-11-21 trägt das
Prüfstand-Abbild zusätzlich den Chromium-Browser von Playwright: Die beiden Browser-Prüffälle
der Unit-Suite laufen nur dort, und der Diagramm-Schritt des Webseiten-Baus geht unter Windows
dorthin (Anforderung `4S-001237`, Einzelheiten im Abschnitt «Das Kommando»).

**Sperr-Zustand im Container** (`4T-001692`). Der Container hängt den gemeinsamen Ablage-Ort nicht ein. Läuft das Gate `e2e` mit, liest `scripts/test-linux-docker.js` die Release-Sperre deshalb vor dem Start am Wirt, auf demselben Weg wie die Merge-Queue, und reicht sie als `EM4ME_RELEASE_SPERRE` mit einem der Werte `belegt`, `frei` oder `unbekannt` in den Container; das Protokoll nennt den Wert auf beiden Seiten. `gate-lauf.js` nimmt die Variable vor der Sperrdatei. Ohne Variable und ohne erreichbaren Ablage-Ort meldet die E2E-Warnung «Sperr-Zustand nicht messbar» statt «ausserhalb einer belegten Release-Sperre». Für einen Nachweis lässt sich der Zustand mit `--sperr-zustand <wert>` erzwingen; die Zeile «Sperr-Zustand erzwungen» macht das im Protokoll sichtbar. Die echte Release-Sperre wird für Nachweise nie belegt.

## Namenskonventionen

- `*.test.js` — Vitest (Unit-/Snapshot-Tests) unter `test/unit/`.
  **ESM-Syntax** (`import`), weil Vitest 4 ESM-only ist; Vitest
  transformiert die Testdateien unabhängig vom CommonJS-Modultyp des
  Projekts. CJS-Module der App lassen sich per Named-Import laden.
- `*.spec.js` — Playwright (E2E) unter `test/e2e/`. CommonJS-Syntax
  (`require`), konsistent mit der App; Playwright lädt CJS nativ.
- Dateiname nennt das Testobjekt bzw. Szenario: `callouts.test.js`,
  `smoke/modi.spec.js`.
- E2E-Szenarien tragen stabile IDs (`SM-01` …) im `describe`-Titel;
  die Abdeckungs-Matrix referenziert diese IDs.

## Kommandos

| Kommando | Zweck |
|---|---|
| `npm test` | Vitest-Lauf (Unit/Snapshot). Pflicht-Gate zentral in der Merge-Queue vor jeder Integration nach `main`, im Umfang der Änderungsklasse; lokal vor dem Abliefern eines Branches gute Praxis. |
| `node scripts/gate-lauf.js ausschnitt [--basis <ref>] [--ablauf]` | Prüf-Ausschnitt der Änderungsklasse gegen die Basis des Zweigs (Epic-Zweig gegen seinen Zug-Zweig, sonst gegen `origin/main`), mit derselben Auswahl wie die Merge-Queue; der Werkzeug-Weg für Stufe 2 der Test-Strategie, auch auf Zug- und Epic-Zweigen. Ersetzt das Gate der Queue nicht. Die Umfangs-Zeile nennt die Ablauf-Pflicht der berührten Klassen; `--ablauf` fährt deren Ablauf-Prüfdateien zusätzlich als Gate `e2e (Ausschnitt)`. Ist der Ablauf-Anteil nicht am selben Produkt-Stand grün gelaufen, endet das Gate rot (Abschnitt „Änderungsklassen und Prüf-Ausschnitt", Absatz „Ablauf-Pflicht des Gates ausschnitt"). Unter Linux läuft dasselbe Gate über `node scripts/test-linux-docker.js ausschnitt`, dort ohne Prüfung des Ablauf-Nachweises (Abschnitt „Prüf-Umfang je Plattform", Absatz „Epic-Tor"). Unter Windows läuft der Ablauf-Anteil nie am Bildschirm des Rechners: Der Aufruf mit `--ablauf` ist für eine Sitzung dort nicht zulässig; den abgeschirmten Weg, den Lauf in der Prüfmaschine mit anschließendem Nachweis, nennt die Tafel im Abschnitt [«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt). |
| `node scripts/gate-lauf.js test:uhr` | Wanduhr-Wächter: die Unit-Suite mit einer um fünf Jahre verschobenen Uhr, Bericht nach `test-berichte/unit-uhr.json`. Läuft in den vollen Gates von selbst mit (Stabilitätsregel 33). |
| `node scripts/gate-lauf.js test:zerlege` | Mess-Lauf mit erschöpftem Zerlege-Budget: die Prüfdateien mit Editor-Bezug (der Ordner `test/unit/renderer/`, die Prüfdateien außerhalb, die `@codemirror` einbinden, und die Positiv-Kontrolle des Schalters) ein weiteres Mal mit `EM4ME_ZERLEGE_BUDGET=erschoepft`, Bericht nach `test-berichte/unit-zerlege.json`. Läuft in den vollen Gates von selbst mit (Stabilitätsregel 38). |
| `npm run test:watch` | Vitest-Watch-Modus; `.only` ist hier erlaubt (`--allowOnly`). |
| `npm run test:e2e` | Playwright-E2E-Lauf; baut vorher das Renderer-Bundle (`pretest:e2e`). Umfang pro Task nach Änderungsklasse (Abschnitt „Änderungsklassen und Prüf-Ausschnitt"), Voll-Suite im Release-Sammeltask. Unter Windows läuft dieser Schritt nie am Bildschirm des Rechners, sondern auf dem abgeschirmten Weg der Tafel im Abschnitt [«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt). |
| `npm run build:renderer` | Baut das Renderer-Bundle. Vorbedingung jedes direkten Playwright-Aufrufs und eigenes Gate für Renderer-Importe (Abschnitt „E2E-Praxis"). |
| `node scripts/test-kennzahlen.js` | Schreibt die Zahl der Prüffälle beider Suiten nach `test/lauf-kennzahlen.json`, ermittelt aus deren Auflistung ohne Ausführung (rund eine Minute). Läuft als letzter Schritt der Release-Vorbereitung mit; von Hand jederzeit möglich, weil kein Test-Lauf vorausgehen muss. |

**Die Kennzahl hängt an keinem Lauf.** Sie entsteht seit 4T-000831 aus der Auflistung beider Werkzeuge (`vitest list`, `playwright test --list`) und nicht mehr aus den Maschinen-Berichten eines Voll-Laufs. Damit ist gleichgültig, welcher Lauf zuletzt gefahren ist und mit welchem Reporter; die JSON-Berichte unter `test-berichte/` dürfen von jedem Teillauf überschrieben werden. Zuvor galt das Gegenteil, und daraus entstand ein Zielkonflikt mit der Wiederhol-Regel: Der isolierte Nachweis eines Flakes zerstörte den Bericht, aus dem die Kennzahl entstehen sollte. **Davon unberührt ist der Beleg eines roten Laufs** (4T-000934): Er hat einen anderen Zweck als die Kennzahl, nämlich die Diagnose eines Fehlschlags, und liegt deshalb als eigene Kopie unter `test-berichte/rot/` statt die Überschreib-Freiheit des Normalfalls einzuschränken (siehe „Belege roter Gate-Läufe" im Abschnitt „Rote Läufe einordnen").

**Bestätigungs-Messung an einer gebauten Programmdatei** (seit dem 2026-10-02, 4T-002068). Ist ein Befund am Quellstand gemessen und soll an der gebauten Programmdatei bestätigt werden, startet der Start-Helfer `launchApp` statt `electron .` die Programmdatei, deren absoluten Pfad die Umgebungs-Variable `EM4ME_PROGRAMMDATEI` nennt. Gemeint ist bei einem Windows-Bau die `EM4me.exe` im entpackten Bau-Ordner `dist/win-unpacked/`, nicht die Portable-Hülle, die sich erst selbst entpackt. Das eigene Profil je Prüf-Instanz bleibt; das Quellstand-Argument und die Frische-Prüfung des Anzeige-Bündels (Regel 24) entfallen, weil die Programmdatei ihr eigenes gepacktes Bündel trägt. Ohne die Variable ist alles wie zuvor. Sein Lauf ist **kein Lauf-Nachweis** der Prüfdatei am Quellstand; er wird deshalb nicht in die Lauf-Spur aufgenommen. Mit einem Muster ist er Iteration; ohne Muster ist er ein Voll-Lauf und geht in der Prüfmaschine über den Pflicht-Zugang als eigenes Gate `e2e-programmdatei` (seit dem 2026-12-16, 4T-003220). Das Gate startet nichts, solange `EM4ME_PROGRAMMDATEI` keine Programmdatei nennt, urteilt dann «nicht gestartet, kein Lauf» und sichert keinen Beleg; am Rechner weist es die Start-Sperre ab. Ein Prüffall, der ein Modul des Hauptprozesses befragt, nimmt dessen Pfad aus `hauptModulPfad` (`test/e2e/helpers/haupt-zugriff.js`) und nie den Pfad im Repositorium: Gegen die Programmdatei lüde er sonst eine zweite, leere Kopie und würde rot, obwohl die Anwendung richtig arbeitet. Den Gebrauch hält der Wächter `test/unit/haupt-modul-pfad.test.js` fest. **Am Rechner wird dieser Weg nie ausgeführt.** Er startet die Programmdatei mit Fenster und gehört damit zu den Schritten, die nach der Regel «Nichts am Bildschirm des Rechners» nur abgeschirmt laufen dürfen. Der abgeschirmte Weg ist seit dem 2026-11-25 die Prüfmaschine: `npm run build` am Rechner, danach `node scripts/test-windows-vm.js e2e --programmdatei --nur <muster>`. Das Werkzeug prüft vor der Belegung der Maschine, ob der Bau zum Quellstand passt, und verweigert den Lauf, wenn der Programm-Code (`src/`, `package.json`, `package-lock.json`) Änderungen gegenüber dem Commit trägt oder eine seiner versionierten Dateien jünger ist als `dist/win-unpacked/resources/app.asar` und im Inhalt von dem abweicht, womit gebaut wurde. Seit dem 2026-12-23 ist die Änderungszeit nur Vorfilter: Verglichen wird mit der eingepackten Fassung im Bündel und sonst mit dem Stand des Commits, den jeder Bau als Herkunft in sich trägt; eine reine Zeilenenden-Abweichung zählt nicht. Einen Bau ohne gültige Herkunfts-Angabe oder mit einem Bau-Commit, den der Clone nicht kennt, weist es ab. Die Prüfung hat eine Grenze: Ein Commit nach dem Bau, der unter `src/` nur Dateien löscht, hinterlässt keine jüngere Datei und bleibt unbemerkt; wer nach dem Bau Dateien entfernt, baut neu. Es protokolliert Commit, Baum-Kennung von `src`, Bau-Zeitpunkt und die SHA-256-Prüfsummen von `EM4me.exe` und `app.asar`, überträgt den Bau-Ordner mit Prüfsummen-Abgleich in die Maschine, prüft dort beide Dateien gegen die protokollierten Prüfsummen und setzt `EM4ME_PROGRAMMDATEI`. Der Bericht kommt nach `test-berichte/e2e-programmdatei.json` und nie nach `test-berichte/e2e.json`, damit ihn die Lauf-Spur nicht als Nachweis am Quellstand liest. Unter Linux gibt es den Weg nicht; Stand in der Tafel im Abschnitt [«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt).

### Drei Regeln zum Umgang mit Läufen in der Release-Strecke

Sie hängen zusammen und sind aus einem Vorfall entstanden, bei dem die E2E-Voll-Suite in einer Release-Strecke zweimal lief, ohne dass der zweite Lauf einen zusätzlichen Nachweis brachte.

1. **Die E2E-Voll-Suite läuft pro Release genau einmal**, als Pflicht-Gate vor Build und Tag (Festlegung des Product Owners vom 2026-07-29). Sie kostet rund eine halbe Stunde; ein zweiter Lauf ohne Erkenntnisgewinn verstößt gegen den Effizienz-Maßstab des Projekts. Ein Lauf allein für die Kennzahl kommt nicht in Betracht und ist seit 4T-000831 auch nicht mehr denkbar: Die Kennzahl entsteht ohne Lauf.
2. **Der Fortschritt eines Laufs im Hintergrund ist an seiner Ausgabe nicht ablesbar.** Wird die Ausgabe in eine Datei geleitet statt auf ein Terminal, puffert Node sie blockweise; bei der Größenordnung einer Voll-Suite bleibt die Datei bis zum Ende leer. Das gilt unabhängig vom Reporter, gemessen an je einem Lauf mit `line` und mit der Konfigurations-Voreinstellung. Wer währenddessen wissen muss, wie es steht, zählt die Unterordner in `test-results/`: Sie entstehen je fehlgeschlagenem Fall. Der Rückschluss auf die Zahl der bereits gelaufenen Fälle ist damit nicht möglich, wohl aber die Antwort auf die Frage, die in der Praxis zählt — ob der Lauf gerade reihenweise scheitert. Dasselbe gilt für den Gate-Weg: `node scripts/gate-lauf.js test` puffert vollständig, die Ausgabe-Datei bleibt bis zum Schluss bei null Byte, und genau das sieht aus wie ein entgleister Lauf. **Was stattdessen trägt, ist die Prozess-Liste:** `Get-CimInstance Win32_Process -Filter "Name='node.exe'"` zeigt den Gate-Lauf, den `npm test`-Wrapper und die Vitest-Worker mit ihrer Startzeit; laufen Worker, läuft die Suite. Für den Ablauf-Lauf in der virtuellen Maschine trägt die Prozess-Liste des Rechners nicht, weil dort allein das Werkzeug läuft; sein Protokoll meldet stattdessen alle fünf Minuten «laeuft seit N min», und nach 240 Minuten bricht es mit dem Pfad des Protokolls in der Maschine ab. Und das Budget dazu: Eine volle Suite braucht auf SC-026 gut sieben Minuten, ein Budget von fünf Minuten ist zu knapp und erzeugt eine Fehl-Meldung (Befund vom 2026-08-28, aus dem Koordinations-Register hierher verankert).
3. **Ein laufender Suite-Lauf wird nicht per Prozess-Abbruch gestoppt.** Er läuft durch, oder der Abbruch wird verifiziert, bevor er als erledigt gemeldet wird. Ein halber Abbruch ist der schlechteste Zustand: Die volle Laufzeit fällt trotzdem an, und das Beenden der Prozesse mitten im Lauf erzeugt rote Fälle, die es ohne den Eingriff nicht gäbe. Sie sind von echten Befunden nicht zu unterscheiden und kosten die nächste Diagnose-Runde.

## Stabilitätsregeln

1. **Tests sind unabhängig und deterministisch.** Kein Test hängt von
   Reihenfolge oder Hinterlassenschaften anderer Tests ab.
2. **Keine harten Sleeps.** Playwright-Auto-Waiting bzw. `expect`-Polling
   verwenden; bei debounce-abhängigen Abläufen auf das sichtbare Ergebnis
   warten, nicht auf Timer.
3. **Nie das echte Nutzer-Profil anfassen.** E2E-Läufe starten die App
   immer über den Helper `test/e2e/helpers/app.js`, der ein frisches
   Temp-Profil setzt (`SCG_TEST_USER_DATA`, Hook in `src/main/main.js`).
   Der Hook wirkt vor dem Single-Instance-Lock, damit Test-Instanzen
   nicht mit einer laufenden echten App kollidieren.
4. **Keine Produktivdaten.** Fixtures liegen unter `test/fixtures/`,
   veränderliche Arbeitskopien in Temp-Verzeichnissen.
5. **`.only`-Schutz.** `allowOnly: false` (Vitest) und `forbidOnly: true`
   (Playwright) lassen Läufe mit vergessenen Fokus-Markern fehlschlagen,
   damit kein Gate-Lauf mit einer Teil-Suite grün wird.
6. **Ein Worker für E2E.** Electron-Instanzen werden nicht parallelisiert
   (`workers: 1`); `retries: 0` macht Flakiness sichtbar statt sie zu
   maskieren. Stabilitätskriterium: drei Läufe in Folge grün.
7. **Diagnose-Artefakte nur im Fehlerfall.** Screenshot und Trace landen
   unter `test-results/` (gitignored); im autonomen Umsetzungs-Modus sind
   sie das primäre Diagnose-Mittel.
8. **Zählende und listende Specs bei neuen Bereichen, Sektionen und
   Panels nachziehen.** Mehrere Specs prüfen den vollständigen Bestand
   und werden rot, bis sie mitgewachsen sind. Alle betroffenen Stellen
   gehören in den Umsetzungs-Commit (Zählwert, ID-Liste, Kommentar mit
   Task-ID), sonst kippt die Voll-Suite erst im Release-Gate:
   - **Neuer Einstellungs-Bereich:** ES-05
     (`test/e2e/funktionen/einstellungen-seite.spec.js`, Bereichs-
     navigation) und der Unit-Test der Bereichs-Registry
     (`test/unit/renderer/settings-page.test.js`, Reihenfolge der
     Bereichs-IDs).
   - **Neue bereichsgebundene Sektion** (`group: 'area'`, siehe
     Oberflächen-Leitlinien der Entwicklungsrichtlinien): ES-13 zählt
     die Sektionen der Navigations-Gruppe „Aktueller Bereich".
   - **Neues Sidebar-Panel:** vier E2E-Fälle, zusätzlich zum
     Paritäts-Wächter `test/unit/panel-access.test.js`. SL-01
     (`test/e2e/funktionen/sidebar-layout.spec.js`, Default-Reihenfolge;
     neue Panels landen als eigener Slot am Ende) und ES-10 (Anzahl der
     Panel-Zeilen im Einstellungs-Bereich Sidebar), dazu SV-03
     (`test/e2e/funktionen/sidebar-varianten.spec.js`, Panel-Gesamtzahl
     nach dem Normalisieren einer alten Variante, in `count` und
     `unique`) und FA-06
     (`test/e2e/funktionen/bearbeitung-und-ansicht.spec.js`,
     Breiten-Grenze der zentrierten Schaltergruppe). Die Rechnung hinter
     FA-06 in einem Satz: Ein zusätzlicher Statusleisten-Knopf
     verbreitert die linke Zone um 32 Pixel (28 Pixel Knopf plus 4 Pixel
     Abstand), und weil die Seitenspalten des Statusleisten-Rasters nie
     unter ihren Inhalt schrumpfen, steigt die Fensterbreite, ab der die
     Gruppe mittig steht, um das Doppelte, also um 64 Pixel je Knopf;
     das Prüf-Fenster des Falls muss deshalb mitwachsen. SV-03 und FA-06
     sind am 2026-09-17 ergänzt (4T-001774), nachdem beide in einer
     Release-Abnahme rot wurden und von dieser Liste bis dahin nicht
     erfasst waren. Zwei Anlage-Fallen dazu: Die Section-Klasse des Panels muss exakt
     `sidebar-<Panel-ID>` heißen, weil SL-01 die Panel-ID aus ihr
     ableitet; und ein Panel ohne Dokument-Bezug darf nicht an
     `isAllEmpty()` hängen, sonst ist es im Empty-State nicht
     einblendbar.
9. **Datums-Bezug injizieren.** Tests und Fixtures, die „heute" berühren
   (Überfälligkeit, Score, Datum-Komfort-Filter), arbeiten mit
   injiziertem Referenz-Datum bzw. stabilen Fixture-Daten (weit
   vergangen wie 2020, weit zukünftig wie 2099), nie mit dem
   Kalendertag des Laufs.
10. **Ein teurer Prüf-Fall trägt ein Zeitlimit, und dessen Wert steht
    zentral** (4T-000944). Teuer ist ein Fall aus drei belegten Gründen:
    Er **startet einen realen Prozess** (git, node, npm), er **liest den
    vollen Repositoriums-Bestand**, oder er **baut ein Erzeugnis**
    komplett (Webseite, Handbuch). Alle drei sprengen das
    voreingestellte Limit von 5 Sekunden, sobald die Maschine unter Last
    steht; ein grüner Lauf auf einer ruhigen Maschine ist dann Zufall
    und kein Nachweis. Gemessen liegt der teuerste Fall von
    `quellcode-export` schon **isoliert** bei 6,0 Sekunden, der von
    `verlauf-erzeugen` bei 4,2.

    Die Werte stehen in [zeitlimits.js](zeitlimits.js), je Auslöser unter
    einem sprechenden Namen (`PROZESS_ZEITLIMIT`, `BESTAND_ZEITLIMIT`,
    `BESTAND_INDEX_ZEITLIMIT`,
    `BAU_ZEITLIMIT`, `SCHWER_ZEITLIMIT`, `VOLLBAU_ZEITLIMIT`,
    `AUFRAEUM_ZEITLIMIT`); eine nackte Zahl an einem Fall gibt es nicht
    mehr. **Eine Prüfdatei, die reale Prozesse startet, setzt ihr Limit
    datei-weit** über `vi.setConfig({ testTimeout: …, hookTimeout: … })`
    am Dateikopf, nicht je Fall: Ein neu angelegter Fall erbt es dann,
    statt es zu vergessen, und genau daran ist die punktuelle Pflege
    zwischen dem 2026-08-06 und dem 2026-08-18 viermal gescheitert. Wo
    nur einzelne Fälle teuer sind, etwa in einer Datei mit einem
    bestandslesenden unter siebzig günstigen, bleibt das Limit am Fall.

    Durchgesetzt wird das von `scripts/lint-test-zeitlimits.js`
    (eingebunden über `test-zeitlimits.test.js` und damit in `npm test`):
    Er meldet eine prozess-startende Prüfdatei ohne datei-weites Limit,
    jede nackte Zahl und jede dateilokal definierte Konstante. Das
    bestandslesende Muster erkennt er bewusst nicht, weil es kein
    sicheres Merkmal im Quelltext hat; dort trägt der Name der Konstante
    die Aussage. Das globale Zeitlimit der Suite (`vitest.config.mjs`)
    bleibt bewusst niedrig, damit ein echter Hänger nicht in einem
    pauschal hohen Wert untergeht.
11. **Automatik-Verhalten am realen minimalen Nutzungspfad prüfen.**
    Soll etwas „automatisch beim X" geschehen, löst der Test genau X
    aus und nichts weiter. Stellt er zusätzlich den internen Auslöser
    her (ein Panel öffnen, das den Index ohnehin anfordert), grünt er,
    obwohl das Auto-Verhalten fehlt. Die Lücke findet dann erst der
    manuelle Test. Interne Trigger kommen nur dazu, wenn sie selbst
    Teil des geprüften Pfads sind, und dann in einem eigenen Schritt.
12. **Wer nach dem Warten liest, wartet auf den Inhalt.** Eine Datei
    entsteht vor ihrem Inhalt. Eine Warte-Bedingung auf `fs.existsSync`
    endet im Moment der Anlage; das folgende Lesen fällt unter Last in
    die Lücke und liefert einen leeren oder halben Stand. Bei Text ist
    das ein Vergleichs-Fehler, bei JSON ein Parse-Abbruch, und beides
    tritt nur lastabhängig auf, also als Flake im Voll-Lauf. Die
    Warte-Bedingung liefert deshalb den Inhalt selbst; die Helfer
    `warteAufText` und `warteAufJson` in
    [e2e/helpers/dateien.js](e2e/helpers/dateien.js) kapseln das
    einschließlich der null-Rückgabe für die Poll-Bedingung. Eine
    Existenz-Prüfung allein bleibt richtig, wenn der Test die Datei
    danach nicht liest oder gerade ihre Unverändertheit prüft.

    **Eine Rückmeldung der Oberfläche belegt nicht den Abschluss einer
    Kaskade** (4T-000874). Wirkt eine Aktion auf mehrere Dateien, meldet
    der Main jede einzeln (`file:renamed`), und die Oberfläche zieht
    schon beim ersten Ereignis nach: Der Reiter-Titel steht, während die
    Nachfahren noch wandern. Wer danach mit `expect(fs.existsSync(…))`
    liest statt mit `expect.poll`, prüft einen Zwischenstand. Das
    Zeitfenster ist klein und der Fehler damit latent — er kippte erst,
    als 4T-000847 die Umbenennen-Strecke um den Kapitel-Baum-Nachzug
    erweiterte und jede Einzel-Umbenennung dadurch länger brauchte.
    **Merkregel:** Warte auf das, was die Aktion bewirken soll, nicht
    auf das erste Zeichen, dass sie begonnen hat.

    **Ein Poll ist keine Zustands-Bedingung, nur weil er keine Pause ist**
    (4T-001496, Register-Klasse L10 in ihrer Ausprägung U4). Der Vorfall vom
    2026-09-06 hat diese Regel **dem Buchstaben nach befolgt** — kein Timeout,
    kein Zeitlimit, sondern ein Poll — und ist trotzdem gerissen: Die Bedingung
    brach ab, sobald die Vorschlagsliste **überhaupt** etwas zeigte, und prüfte
    den Inhalt erst danach. Der geschriebene Stand erreicht den Hauptprozess
    verzögert; unter Last lag der erste Treffer noch davor, und der Fall maß den
    Stand von vorher. Er war dreimal isoliert grün und fiel im
    Epic-Abschluss-Lauf neben fünf weiteren Specs durch. **Unzulässig ist
    deshalb nicht nur die Zeit, sondern auch das Ereignis:** Gewartet wird auf
    den erwarteten Zustand, nie auf dessen Vorboten. «Die Liste zeigt etwas» ist
    ein Vorbote, «die Liste zeigt das Erwartete» ist der Zustand.
    **Für die häufigste Form seit dem 2026-09-23 maschinell gedeckt** (`4T-001699`,
    neun rote Läufe von EX-04): Ein Poll-Rückruf, der eine Taste drückt und auf
    «mehr als null» einer Zählung wartet, wird von
    `test/unit/e2e-vorboten-poll.test.js` gemeldet; die Einstellungs-Seite
    öffnet die Suite seither ausschließlich über `oeffneEinstellungsSeite` aus
    `test/e2e/helpers/eingabe.js`, der auf ihre Sichtbarkeit wartet.

    **Und der Zustand ist die Bedienbarkeit, nicht das Vorhandensein**
    (4T-001555, gemeinsam mit dem Fall oben geschärft; Register-Klasse `L11`).
    Beide Vorgänge zeigen auf dieselbe unscharfe Kante dieser Regel: Dort war
    das Ereignis der Vorbote des Zustands, hier ist es das Aufgelöst-Sein eines
    Elements. Vier Vorfälle in vier Wochen (`VL-09` dreimal, `BP-05` einmal)
    liefen in ihr 30-Sekunden-Limit, **obwohl der Locator aufgelöst hatte** —
    Playwright benannte das gefundene Element ausdrücklich und wartete danach
    vergeblich auf die Klick- beziehungsweise Eingabe-Bereitschaft. Keine
    inhaltliche Erwartung war verletzt; die Fälle scheiterten vor ihrer
    eigentlichen Prüfung, und isoliert waren sie jedes Mal sofort grün.

    **Was daraus folgt, ist eng und nicht flächig.** Playwright wartet bei
    `click` und `fill` von sich aus auf Bedienbarkeit; eine fehlende
    ausdrückliche Bedingung ist der **Normalfall** und kein Mangel. Gemessen am
    2026-09-08: 547 von 1284 Element-Zugriffen der Suite haben keine, verteilt
    auf 89 von 123 Prüfdateien. Wer daraus eine flächige Maßnahme ableitet,
    ändert drei Viertel der Suite, um vier belegte Stellen zu treffen.
    Entschieden ist deshalb (Product Owner, 2026-09-08) der enge Weg: An den
    Stellen, an denen das eingebaute Warten **belegt** gerissen ist, wird
    bedient, bis die Wirkung eintritt — `bedieneBis` und `fuelleBis` in
    [e2e/helpers/eingabe.js](e2e/helpers/eingabe.js), dieselbe Form wie
    `pressUntil` in Regel 13. An allen anderen Stellen nicht.

    **Die Wiedervorlage ist benannt:** Tritt dieselbe Klasse ein drittes Mal an
    einer **neuen** Stelle auf, ist das der Anlass, am Gegenstand zu suchen —
    also in der Anwendung zu prüfen, ob ein Oberflächen-Teil seine
    Bedienbarkeit zu spät meldet. Das wäre die einzige Richtung, die auch dem
    Anwender nützt.

    **Wo der Zustand mehr als eine Größe hat, werden alle geprüft.** Der Helfer
    `test/e2e/helpers/suche.js` wartet auf die Trefferliste der Suche und liest
    dafür zwei Seiten: die Status-Zeile, die die abgeschlossene Suche meldet, und
    die Zähler der aufgeklappten Gruppen, die sagen, wie viele Einträge sichtbar
    sein müssen. Die Status-Zahl allein genügt **nicht** — eine eingeklappte
    Gruppe zeigt ihre Treffer nicht, und der Vergleich lief prompt ins Zeitlimit,
    während die Suche längst fertig war (gemessen am 2026-09-07).

    **Kein Wächter, und das ist gemessen begründet.** Zwei Erhebungen über den
    E2E-Bestand am 2026-09-07: 493 Poll-Bedingungen, davon 56 auf Nicht-Leere und
    26 mit nachfolgender Inhaltsprüfung — von Hand beurteilt blieben **zwei**
    echte Fundstellen. Die übrigen sind Tasten-Retries («drücke Strg+, bis die
    Seite offen ist»), bei denen die Nicht-Leere der Zustand **ist**. Ein
    Wächter mit dieser Trefferquote würde umgangen statt beachtet (die Erfahrung
    aus 4T-001084); beide Fundstellen sind auf den gemeinsamen Helfer
    umgestellt.

    **Eine feste Pause ist nie die Bedingung, auf die man wartet**
    (4T-001086). Das gilt auch für Zwischenschritte, die nur aufräumen
    sollen: `keyboard.press('Escape')` gefolgt von
    `waitForTimeout(300)` sieht harmlos aus, ist aber eine geratene
    Zahl. Reicht sie unter Last nicht, steht das Kontextmenü beim
    nächsten Rechtsklick noch offen, der Klick trifft **das Menü statt
    die Zeile**, und ein Poll, der danach zählt, bekommt dauerhaft den
    alten Stand — er läuft in sein Zeitlimit, obwohl die geprüfte
    Wirkung längst eingetreten ist. Richtig ist die Zustands-Bedingung:
    `await expect(page.locator('#context-menu')).toBeHidden()` (Muster
    aus `tab-gruppen.spec.js` und `4t-0315.spec.js`).

    Das ist der **dritte** Rennfall an derselben Stelle nach 4T-000875
    (zweiter Rechtsklick traf das offene Menü) und 4T-000874
    (Escape-Vorlauf ergänzt), und deshalb steht er hier als Regel statt
    als Einzelfix. Belegt am 2026-08-19 durch Nachstellen: Unter einer
    zweiten, parallel laufenden Electron-Instanz war der Fall zwei von
    drei Läufen rot; mit der Zustands-Bedingung drei von drei grün, bei
    unverändert anliegender Last (Spec-Laufzeit 45 Prozent über der
    lastfreien Messung). **Diagnose-Hinweis:** Ein Fall, der isoliert
    grün und im Voll-Lauf rot ist, muss kein Flake sein — «isoliert»
    heißt oft nur «diese Spec allein», nicht «ohne Fremdlast». Wer die
    Last nachstellt, unterscheidet beides.

    **Ein Lastversuch setzt eine ruhige Maschine voraus** (4T-001476). Er
    stellt die gesuchte Nebenläufigkeit **zusätzlich** her; liegt schon
    Fremdlast an, misst er beides zugleich und trennt nichts mehr. Die
    Folge für die Aussagekraft ist beidseitig und wiegt schwerer als die
    Laufzeit: Ein **roter** Lauf belegt dann nichts Bestimmtes — er kann
    den gesuchten Flake zeigen, die Zeitgrenze der überlasteten Maschine
    oder beides —, und ein **grüner** belegt wenig, weil niemand weiß,
    wieviel Last überhaupt anlag. Beide Fälle sehen aus wie eine
    gelungene Messung; das ist der eigentliche Schaden.

    Belegt am 2026-09-05 (`4T-001410`): drei Lastversuche in Folge neben
    zwei arbeitenden Nachbar-Sitzungen desselben Rechners — 2,2 Minuten
    grün, 5,2 Minuten dreifach rot, 3,3 Minuten zweifach rot. Rot wurden
    Fälle **ohne** Bezug zum untersuchten Fehlerbild, und der untersuchte
    Fall selbst scheiterte an einem Test-Timeout statt an seiner
    Zusicherung. Auf der freien Maschine war er seriell 18 von 18 grün.

    **Der Handgriff davor:** Der Gate-Weg (`node scripts/gate-lauf.js …`)
    meldet vor dem ersten Gate, wenn fremde Electron-Instanzen laufen.
    Die Meldung ist eine Warnung und keine Sperre — wer die Fremdlast
    absichtlich herstellt, tut genau das, wozu diese Regel auffordert.

    **Ein Mitschnitt, der erst das nächste Ereignis sieht, braucht einen
    Anstoß nach dem Scharfschalten** (seit dem 2026-10-25, `4T-002181`). Wer
    einen Abgriff scharf schaltet, etwa den Menü-Abgriff über `win.setMenu`,
    und danach auf ein Ereignis wartet, setzt darauf, dass das Ereignis noch
    aussteht. Ein sichtbarer Zustand davor, etwa der Fenstertitel, ist dafür
    nur ein Vorbote: Die Oberfläche meldet den Menü-Neubau unmittelbar vor
    dem Titel, und unter Last kam er vor dem Abgriff an (`LA-04`, leere
    Erfassung). Der Fall stößt das Ereignis deshalb nach dem Scharfschalten
    selbst an, über einen folgenlosen Weg der Anwendung. Dieselbe Falle in
    anderer Form ist eine feste Pause zwischen zwei Klicks auf einen
    Umschalter: Gewartet wird je Klick auf den Schalt-Zustand, den der Knopf
    meldet (`aria-pressed`), sonst nimmt der zweite Klick den ersten zurück
    (`TS-06`, `WE-02`). Seit `launchApp` auf das Bereit-Zeichen wartet,
    trägt dafür auch eine Augenblicks-Abfrage des wiederhergestellten
    Zustands direkt nach dem Start, weil die Anwendung das Zeichen erst nach
    der Wiederherstellung der Panels setzt.

    **Auch ein Wiederholen, ein sichtbares Gefäß und eine zufällige
    Verzögerung sind Vorboten** (`4T-002181`, Bündel 3, 2026-10-25). Drei
    Formen standen hinter fünf beobachteten Fällen. Erstens: Ein Poll, der
    einen nicht idempotenten Befehl erneut schickt, solange die Wirkung
    fehlt, hält die Laufzeit der ersten Zustellung für ihren Verlust
    (`RG-03`, `BM-01`); gesendet wird einmal, gewartet auf den Zustand
    (`oeffneDokumentImFenster`, Regel 32). Zweitens: Ein sichtbarer Behälter
    belegt nicht seinen Inhalt; die Bereichs-Sektion ist vor ihrem Titel da
    (`DB-UEB-01`), das Tag-Panel ist erst nach dem eingeschalteten Schalter
    gezeichnet (`TU-02`), eine geöffnete Statistik-Seite hat noch keine
    Zahlen. Drittens: Ein Fall kann nur deshalb grün gewesen sein, weil ein
    früher Befehl verpuffte und die Wiederholung dem Gegenstand Zeit
    verschaffte; die Bereichs-Statistik kippte, sobald `launchApp` genauer
    auf das Bereit-Zeichen wartete (`4T-002062`). Wird ein Warten am Start
    genauer, ist deshalb jede Prüfdatei nachzulaufen, die einen Befehl im
    Poll wiederholt.

13. **Ein Tastendruck wird wiederholt, bis seine Wirkung eintritt.** Ein
    einzelner `keyboard.press` kann ins Leere gehen, weil das Fenster
    den Fokus noch nicht hat oder der Renderer seinen Listener erst
    anhängt. Wer danach nur auf die Wirkung wartet, läuft in die
    Zeitgrenze und meldet einen roten Fall, der isoliert verlässlich
    grün ist — die teuerste Sorte Flake, weil sie erst im Voll-Lauf vor
    einem Release auffällt und dort einen isolierten Nachlauf samt
    Einzelfall-Bewertung erzwingt. Die Helfer `pressUntil` und
    `pressUntilVisible` in [e2e/helpers/eingabe.js](e2e/helpers/eingabe.js)
    drücken, bis die Bedingung erfüllt ist. Zeigt sich die Wirkung als
    Klasse statt als neues Element, wird sie in den Locator gezogen
    (`page.locator('#btn.is-marked')`). **Voraussetzung ist ein
    idempotentes Kommando**: Ein zweiter Druck darf den ersten nicht
    zurücknehmen und nichts doppeln; das ist am Kommando zu prüfen,
    bevor der Helfer dort eingesetzt wird. Für einen Umschalter gilt die
    Regel nicht — dort bleibt der einzelne Druck richtig, und die
    Stabilität muss anders hergestellt werden.
14. **Der Prüffall eines privaten Werkzeugs braucht zwei Zuordnungen.**
    Maßgeblich ist nicht, wo das Werkzeug liegt, sondern ob seine
    Dateien veröffentlicht werden: Sobald ein Test eine Datei **lädt
    oder liest**, die die Positivliste des Exports nicht freigibt,
    gehört er erstens in die `testAusnahmen` von
    `scripts/quellcode-export-liste.json`, weil `test/` als ganzer
    Ordner veröffentlicht wird und der Prüffall im Ziel ohne seine
    Datei ankäme — die öffentliche Suite würde erst beim nächsten
    Quellcode-Export rot. Zweitens gehört er in den Prüf-Ausschnitt
    seiner Änderungsklasse in `scripts/aenderungsklassen.json` oder,
    wenn ihm keine zuzuordnen ist, in deren Ausnahme-Liste; der
    Vollständigkeits-Meta-Test bricht sonst im Queue-Gate ab. Fällt er
    dabei in den Ausschnitt der Klasse Ä6, gehört er drittens in die fest
    erwartete Liste des Prüffalls «Ä6 Werkzeuge und Webseite:
    quellcode-export plus Modul-Graph der Familie» in
    `test/unit/gate-auswahl-ausschnitte.test.js`. Alle Einträge gehören in
    den Commit, der die Testdatei anlegt.

    Zwei belegte Fälle: ein Werkzeug unter `scripts/`, das der Test
    als Modul lädt (der Regelfall, aus dem die Regel entstand), und der
    Wächter über die Dashboard-Sicht, der `Projektmanagement/dashboard.html`
    liest — ein privates Werkzeug außerhalb von `scripts/`, dauerhaft
    über die Sperrliste von der Veröffentlichung ausgenommen. Beide
    findet die Prüfung in `quellcode-export.test.js`; sie erkennt
    geladene Module und genannte Pfade des Bestands, nicht aber einen
    Pfad, der erst zur Laufzeit entsteht. Wer so einen baut, trägt die
    Zuordnung selbst nach.
15. **Ab zwei Fenstern wird das Ziel-Fenster benannt, nicht abgezählt.**
    `BrowserWindow.getAllWindows()` liefert **nicht** die
    Erzeugungsreihenfolge, sondern die Z-Order: Im Diagnose-Lauf zu
    4T-000873 stand das zuletzt geöffnete Fenster an Position 0. Der
    verbreitete Helfer `getAllWindows()[0]` trifft damit ab zwei
    Fenstern das falsche Ziel (dort unkritisch, solange eine Spec nur
    ein Fenster öffnet). Wer in einer Mehr-Fenster-Spec etwas an ein
    bestimmtes Fenster schickt, wählt es über ein Merkmal aus — etwa
    `getAllWindows().find((w) => w.getTitle().includes(teil))`, siehe
    `sendeAnFenster` in `funktionen/regal.spec.js`.
16. **Der Ansichts-Modus ist Teil des Szenarios, nicht seine Kulisse.**
    Betrifft ein gemeldeter Befund eine Funktion, die es in mehreren
    Ansichts-Modi gibt (Quelltext, Geteilt, Live, Gerendert), fährt der
    Regressionstest **alle** einschlägigen Modi und nicht den einen, den
    die Session zufällig gewählt hat. Anlass ist B-10 (4T-000904): Ein
    Fix schloss den Weg über den verzögerten Such-Neuaufbau, während
    dieselbe Doc-Änderung im geteilten Modus zusätzlich über die
    Render-Pipeline der Vorschau lief. Der Test prüfte nur den
    Quelltext-Modus, war grün, und der Product Owner sah den Fehler in
    der Test-Iteration unverändert. Nennt die Meldung den Modus nicht,
    ist das kein Freibrief für eine stille Wahl: dann gilt die
    Vollständigkeit, oder der Modus wird erfragt.

17. **Ein Selektor ohne Spalten-Qualifizierung misst die erste Spalte.**
    In Zwei-Spalten-Szenarien immer über `SEL.pane(idx)` qualifizieren;
    ein unqualifizierter Treffer sieht die zweite Spalte nie und misst
    still die falsche. Im Probelauf zu 4T-000899 kostete das beinahe eine
    PO-Entscheidungsrunde über ein Verhalten, das es nicht gibt: Der
    vermeintliche Befund war ein Spalten-Verwechsler des Tests. Gilt
    auch für Panel-Sichtbarkeit, die an Schlüsseln **je Spalte** hängt
    (`visibleColumn0`/`visibleColumn1`).

18. **Eine eigene `settings`-Vorbelegung in `launchApp` ersetzt die
    Standard-Vorbelegung vollständig.** Die Sprach-Festlegung aus
    4T-000751 gehört dann mit hinein, sonst startet die App englisch und
    sprachabhängige Erwartungen brechen (Fund aus 4T-000899, Stufe A).
    Nicht ersetzt wird der **Zustands-Anteil** — die Erststart-Merker wie
    `tourSeen`: Er kommt seit dem 2026-09-03 für jedes App-startende
    Werkzeug aus der einen Quelle `scripts/profil-vorbelegung.js` und liegt
    unter jeder Vorbelegung (allein `settings: null` bleibt der echte
    Erststart). Wer ein Konstrukt mit Erststart-Wirkung baut, ergänzt den
    Merker dort und nirgends sonst; der Wächter
    `test/unit/profil-vorbelegung.test.js` meldet jede Stelle, die die
    Anwendung mit `SCG_TEST_USER_DATA` startet, ohne das Modul zu laden
    (Anlass: Auslieferung 1.114.0, neun von neun Motiven am Tour-Overlay).

19. **Brückenfunktionen am Modulkopf brauchen die gemeinsame
    Attrappe.** Wer einen Preload-Zugriff aus einer Funktion an den
    Modulkopf zieht, ergänzt `test/unit/renderer/api-stub.js`; sonst
    brechen Unit-Dateien schon am Import statt an einer Erwartung
    (Fund aus 4T-000635: drei Test-Dateien auf einmal).

20. **Positions-Regeln von Tab-Gruppen an Gruppen mit mindestens zwei
    Mitgliedern prüfen.** `insertTabNextTo`/`moveTabNextTo`
    (`tab-groups.js`) setzen `tab.groupId` immer aus dem
    Herkunfts-Reiter; wer eine Positions-Regel testet, stellt die
    Herkunft bewusst **vor** ein weiteres Gruppen-Mitglied (Muster
    TG-13), weil Ein-Element-Gruppen Positions-Fehler maskieren
    (aus 3E-000130/v0.87.0).

21. **Was eine Zusicherung abschaltet, um ihren Fall herzustellen, gehört
    als eigener Fall wieder herein.** Schaltet ein Test eine
    Umgebungs-Eigenschaft ab, damit die geprüfte Lage überhaupt
    entsteht, deckt er genau den Zustand nicht ab, in dem diese
    Eigenschaft wirkt — und das ist im Alltag oft der häufigere. Anlass
    ist 4T-000945: Alle Fälle des Konflikt-Schutzes schalteten die
    Datei-Beobachtung stumm, weil sie sonst den Nachlade-Dialog
    ausgelöst hätte und der Speicher-Weg nie erreicht worden wäre. Der
    Product Owner testete den lokalen Fall mit meldender Beobachtung,
    also den Weg, über den die Zusage der Story im Alltag meistens
    läuft, und traf dort auf eine Lücke, die keine Zusicherung berührte.
    Die Regel gilt für jeden Schalter dieser Art: Beobachtung,
    Netzwerk-Erreichbarkeit, Erweiterungs-Zustand, Berechtigungen.

18. **Eine Zusicherung geht den Weg des Anwenders, nicht den der
    Schicht.** Wo eine Funktion über mehrere Stationen läuft (Datenquelle
    → Auslöser → Anzeige), prüft ein Fall, der eine Station unmittelbar
    aufruft, genau die Strecken nicht, auf denen der Fehler meistens
    sitzt. Zweimal am 2026-08-10 belegt: Bei 4T-000945 wies ein Fall nach,
    dass die Sicherung **entsteht**, nicht dass der Anwender an sie
    **herankommt**; bei 4T-000950 rief ein Fall die Tag-Schicht unmittelbar
    auf und war grün, während das Panel beim Product Owner leer blieb,
    weil niemand es neu zeichnen ließ. In beiden Fällen war die
    Datenquelle bereits richtig und die Zusicherung trotzdem wertlos.
    Praktisch heißt das: Panel-Inhalt statt Rückgabewert, sichtbarer
    Dialog statt Handler-Aufruf, geöffnete Seite statt erzeugtem Text.
    Ein Fall auf Schicht-Ebene ist als **Ergänzung** nützlich, nie als
    Ersatz.
19. **Ein Negativbeispiel darf nie ein Name sein, der einmal gültig
    werden kann.** Wer prüft, dass ein *unbekannter* Wert abgewiesen
    wird — ein Typ, ein Modus, ein Schlüssel —, wählt dafür einen Namen,
    den es nie geben wird: `gibtsnicht`. Ein plausibel klingender Name
    ist die Falle, denn er ist genau das, was beim nächsten Ausbau
    hinzukommt. Der Prüffall wird dann **nicht rot, sondern
    gegenstandslos**: Er läuft weiter, misst aber nicht mehr, was er
    messen sollte, und fällt erst auf, wenn eine ganz andere Zusicherung
    daneben kippt.

    Dreimal am 2026-08-25 belegt, alle beim Typ-Ausbau der
    Eigenschafts-Profile (4T-001183 bis 4T-001185): Drei Unit-Fälle und der
    E2E-Fall PP-11 hatten `lookup` als Beispiel für einen unbekannten Typ
    gewählt — also ausgerechnet den Namen des Typs, der in derselben
    Stufe hinzukam. Alle vier wurden auf `gibtsnicht` umgestellt, der
    Prüf-Gegenstand blieb unverändert. **Ein maschineller Wächter ist
    bewusst nicht vorgesehen:** Er müsste erkennen, welche Zeichenkette
    in einem Prüffall die Rolle des Negativbeispiels spielt, und das hat
    kein sicheres Merkmal im Quelltext. Die Regel trägt der Name.
20. **Ein Umschalter wird nie auf Verdacht bedient.** Wer einen Zustand
    herstellen will, den ein Umschalter trägt — Panel ein, Modus an,
    Bereich aufgeklappt —, prüft vorher **den Schalt-Zustand**, nicht das
    gerenderte Ergebnis. Meldet ein Element den Zustand (`aria-pressed`,
    `aria-expanded`, eine Zustands-Klasse), ist das die Bezugsgröße; nur
    wenn keines ihn meldet, bleibt das Ergebnis der letzte Ausweg, und
    dann mit Warte-Semantik statt Momentaufnahme. Der Grund ist die
    Lücke: Der Umschalter im Produkt entscheidet am Zustand, ein
    `isVisible()` im Prüffall an einer Momentaufnahme des DOM. Solange
    das Rendern dem Zustand hinterherläuft, sehen beide etwas
    Verschiedenes — und der Klick, der einschalten sollte, schaltet
    **aus**.

    Belegt am 2026-08-25 (4T-001190): Der Helfer `showBookPanel` klickte im
    frisch geöffneten zweiten Fenster auf ein Panel, das laut Zustand
    schon an war und nur noch nicht gezeichnet. Der Fall BU-09 wurde
    dadurch reproduzierbar rot und blockierte eine Release-Vorbereitung.
    Die Falle wächst mit dem Produkt: Der Helfer stammte aus der Zeit mit
    genau einem Fenster, und erst das Applikations-Modell des Buches
    (4T-000871) brachte das zweite, dessen Sidebar später rendert. **Ein
    maschineller Wächter ist nicht vorgesehen** — ob ein Ausdruck eine
    Momentaufnahme ist, hat kein sicheres Merkmal im Quelltext (dieselbe
    Lage wie bei Regel 19).
22. **Ein Wächter-Marker ist kein gewöhnliches Wort der Sprache, die er
    durchsucht — und er hat einmal nachweislich angeschlagen** (4T-001085).
    Der Index-Wächter des Web-Handbuchs suchte die durchgereichte
    MathML-Fassung einer Formel über das nackte Wort `annotation` im
    rohen Suchindex. Das traf am 2026-08-18 einen gewöhnlichen englischen
    Satz («… in the list annotation …») und färbte den Lauf rot, während
    der Text, der die Ursache nennt, nicht zu sehen war; und es hätte den
    Leck selbst nie gefunden, weil das Tag-Strippen des Index-Textes den
    Tag-Namen ohnehin entfernt. Ein Marker, der nie anschlägt, ist
    schlimmer als einer, der zu oft anschlägt. Deshalb: Der Marker misst
    ein Merkmal des Gegenstands (hier die TeX-Quelle, die im Index nur aus
    dem Markdown-Beispiel und nie aus der Annotation stammen darf), die
    Gegenprobe führt den Fall an der reinen Funktion herbei, und der
    Bestandsfall hält fest, dass der Gegenstand im Bestand vorkommt, damit
    der Marker nicht ins Leere prüft.

23. **Eine Prüf-Vorlage wird an ihrem Gegenstand gehalten, nicht an der
    Erinnerung** (4T-001263, Register-Klasse L10 in ihrer zweiten Ausprägung).
    Zwei Vorfälle vom 2026-08-28 teilten die Annahme «der Gegenstand ist so
    gebaut, wie die Vorlage ihn baut»: Ein Werkzeug suchte das Eltern-Feld
    eines Epics im Singular, alle 230 Epic-Dateien führen den Plural, und 92
    grüne Fälle sagten nichts, weil keiner den realen Bestand berührte; ein
    Hygiene-Wächter suchte Absätze, das Register führt Listenpunkte, dreizehn
    Einträge blieben zwanzig Tage ungeprüft. Drei Regeln folgen daraus.
    **Bestandsfall:** Ein Werkzeug, das einen realen Bestand auswertet, trägt
    mindestens einen Prüffall gegen diesen Bestand. Der Wächter
    `test/unit/bestandsfall.test.js` verlangt das für jedes Werkzeug unter
    `scripts/`, das den PM- oder den Anforderungs-Parser selbst lädt; der
    Bestandsfall darf über eine Fassade laufen, die das Werkzeug mitfährt
    (der Bestandsfall des PM-Linters deckt seine Regelgruppen-Module). Eine
    Ratsche nennt die Lücken mit Grund und darf nur schrumpfen. **Positiv-Kontrolle:** Aus dem
    Schweigen eines Wächters wird nichts gefolgert, bevor er einmal
    nachweislich gefeuert hat, an einem eingebauten Verstoß oder am echten
    Fall; liegt der Gegenstand außerhalb des Repositoriums, ist die
    Positiv-Kontrolle der Ersatz für den Bestandsfall. **Grundgesamtheit:**
    Jede Erhebung über einen Bestand nennt ihre Grundgesamtheit — wie viele
    Dateien gesehen, wie viele gezählt —, damit ein stilles Wegfiltern
    auffällt; der dritte Beleg war eine Erhebung, die 892 von 1255 Dateien
    sah, weil Git Pfade mit Umlauten quotiert. Wo eine Vorlage ein Schema
    nachbildet, liest sie es aus der kanonischen Quelle (`scripts/pm-parse.js`)
    statt es abzuschreiben.

24. **Ein E2E-Lauf misst nie ein veraltetes Renderer-Bündel** (4T-001481 und
    4T-001475, Register-Klasse L9). Die Prüffälle starten die Anwendung gegen
    das erzeugte `src/renderer/renderer.bundle.js` und nicht gegen die
    Quellmodule. Gebaut wird es vom npm-Hook `pretest:e2e`, und der greift bei
    `npm run test:e2e` und damit beim Gate-Weg — **nicht** aber bei einem
    direkten `npx playwright test <datei>`, also genau bei der freien
    Entwicklungs-Iteration, die der Pflicht-Zugang offen lässt (4T-001191).
    Bis hierher war diese Falle lautlos: Der Lauf sah grün aus, gleich wie alt
    sein Gegenstand war. Zwei Vorfälle vom 2026-09-05 belegen sie —
    `4T-001478` meldete acht grüne Fälle, die den geänderten Code nie berührt
    hatten, und `4T-001410` verbrannte rund fünfzehn Minuten und zwei
    Hypothesen an einem Diagnose-Protokoll, das leer blieb, weil der
    instrumentierte Quelltext gar nicht lief. Unter Windows läuft die
    Iteration an einer Ablauf-Prüfdatei nie am Bildschirm des Rechners,
    sondern auf dem abgeschirmten Weg der Tafel im Abschnitt
    [«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt).

    **Durchgesetzt wird die Regel am Tor, nicht im Gedächtnis.**
    `scripts/bundle-frische.js` vergleicht die Änderungszeit des Bündels mit
    der jüngsten Quelle unter `src/renderer/` und `src/shared/` (Erzeugtes wie
    `mermaid.bundle.js`, `hljs-themes.css`, `katex/` und `driverjs/` zählt
    nicht mit, ebenso wenig die nur vom Main-Prozess gelesene
    `src/shared/build-info.json`). Der Helfer `test/e2e/helpers/app.js` ruft ihn
    in `launchApp` vor `electron.launch` und **bricht ab**, statt zu warnen:
    Eine Warnung stünde in der Ausgabe eines Laufs, den man erst am Ende liest,
    und wäre damit dieselbe Prosa-Regel, die der Vorfall bereits gerissen hat.
    Dass die Prüfung am Start hängt und nicht am Modulkopf, ist Absicht: Eine
    Auflistung (`playwright test --list`) lädt jede Prüfdatei, startet aber
    keine Anwendung, und aus ihr gewinnt `scripts/test-kennzahlen.js` die
    Kennzahl «Automatische Prüfungen» — ein Wächter im Modulkopf hätte sie
    eingefroren wie seinerzeit der Pflicht-Zugang (4T-001322). Ein
    **fehlendes** Bündel gilt wie ein veraltetes. Der Wächter **baut nicht** und
    schreibt nichts (E7/E8); die Meldung nennt beide Wege zum frischen Stand,
    `node scripts/gate-lauf.js e2e` und `npm run build:renderer`. Über den
    Gate-Weg bleibt er still, weil dessen `pre`-Kette unmittelbar davor gebaut
    hat — eine Sonderbehandlung für ihn gibt es nicht.

25. **Eine Messung, deren Fehlschlag wie ihr Ergebnis aussieht, braucht eine
    Gegenprobe** (4T-001495, Register-Klasse L10 in ihrer ersten Ausprägung
    U1 «Annahme über Messort und Messgerät»). Sechs der sechzehn Vorfälle der
    Klasse liegen nicht am Gegenstand, sondern am **Prüfmittel**: Es maß im
    falschen Fenster, nahm einen Wert mit Platzhaltern wörtlich, zählte fremde
    Schreibvorgänge als eigene oder traf mit seinem Zeitfenster neben die
    Anzeigedauer. Drei Gegenproben haben diese Fälle gefangen; sie standen
    bisher je im Text ihres Vorgangs und in keiner Regel:

    - **Gleiche Messwerte an verschiedenen Gegenständen sind ein Messfehler,
      kein Fund.** Belegt an drei Dateien mit identischer Zeichenzahl
      (4T-001228) und sechs Journalen mit identisch null Einträgen
      (4T-001266).
    - **Vor jeder Ursachen-Hypothese zu einem einmaligen Fehlschlag steht seine
      Wiederholung.** Vier Läufe gingen in falsche Richtungen, bevor jemand
      fragte, ob der Fehler reproduzierbar ist — er war es nicht (4T-001267).
    - **Eine Messung trennt Abwesenheit von Leere.** Ein Ausdruck, dessen
      negatives Ergebnis zwei Ursachen haben kann (Gegenstand fehlt, oder
      Gegenstand ist leer), unterscheidet nicht, sondern behauptet (4T-001267).

    Dazu gilt die **Positiv-Kontrolle** aus Regel 23 hier genauso: Aus dem
    Schweigen eines Prüfmittels wird nichts gefolgert, bevor es einmal
    nachweislich gefeuert hat. **Der jüngste Beleg stammt aus der Messung zu
    4T-001497:** Dort trat dieselbe Falle in **sechs** Gestalten auf — ein
    Hüllen-Objekt statt der gelesenen Karte, nicht startende Prozesse, ein von
    der Projekt-Konfiguration überstimmter Reporter, ein Text-Scan, der die
    `exclude`-Liste als Treffer las, ein stiller `catch` und die fehlende
    Zugangs-Marke. Alle sechs sagen «nichts gefunden», und **keines ist vom
    echten Negativ-Ergebnis zu unterscheiden**. Belastbar wurde die Messung
    erst durch zwei Kontrollfälle mit von Hand vorbestimmtem Ergebnis.

26. **Eine neue Lesart eines bekannten Wertes braucht die Fall-Liste des
    Wertes, nicht eine neue** (4T-001495, Register-Klasse L10 in ihrer
    Ausprägung U5). Wer eine zweite Stelle baut, die denselben Wert auswertet,
    erbt dessen Formen-Vielfalt — beim Ziel-Teil eines Wiki-Links etwa Anker,
    Alias, Unterseiten-Form und Endung — und prüft doch nur die Formen, die ihm
    gerade einfallen. Belegt am 2026-09-06: Der Klick-Weg trennt den Anker ab,
    bevor er auflöst; eine neu gebaute Beurteilung des Linters tat es nicht und
    suchte eine Datei namens `Zielnotiz#Kapitel Zwei`. Ergebnis war eine Marke
    an einem Verweis, den derselbe Klick öffnet. Gefunden hat das kein Lauf,
    sondern ein Handgriff an der gebauten Programmdatei: Weder die sieben
    Unit-Fälle der neuen Funktion noch ihre beiden E2E-Fälle führten je einen
    Anker — geprüft war er anderswo sehr wohl, im Render-Pfad, in der
    Auflösung, im Klick-Weg, nur nicht dort, wo die zweite Lesart entstand.

    **Abgrenzung zu Regel 23:** Dort teilen Prüfstand und Werkzeug eine falsche
    Vorstellung vom Bestand, und der Bestandsfall fängt es. Hier laufen zwei
    Lesarten desselben Wertes im Code auseinander, und ein Bestandsfall der
    neuen Stelle meldete nichts, solange die seltene Form im Bestand nicht
    vorkommt. Die Fall-Liste gehört deshalb an den **Wert**, nicht an die
    Stelle.

    **Gemessen statt angenommen: Änderungszeiten tragen, ein Inhalts-Hash wäre
    hier der falsche Weg.** Ein Inhalts-Vergleich bräuchte einen Stempel der
    Bau-Eingänge, also eine Schreib-Wirkung, die der Wächter nicht haben darf.
    Der Zweifel gegen die Zeitstempel — nach einem `git checkout` springen sie —
    trägt in die entlastende Richtung: Gemessen am 2026-09-06 schreibt
    `git checkout` nur die Dateien neu, deren Inhalt sich unterscheidet, und
    fasst das ungetrackte Bündel nie an. Ein Zeit-Sprung heißt also geänderter
    Inhalt und damit ein wirklich veraltetes Bündel. Bleibt der
    Hin-und-Zurück-Wechsel, nach dem der Inhalt wieder der des Baus ist: Er
    kostet einen überflüssigen Bau von Sekunden. Der Irrtum geht damit immer auf
    den Fehlalarm und nie auf den stillen Durchlass — dieselbe Richtung wie beim
    Produkt-Code-Wächter und beim Pflicht-Zugang.

27. **Vor dem Weiten einer Toleranz wird der Normalwert gemessen** (4T-001554,
    Entscheidung des Product Owners vom 2026-09-08). Ein Prüffall, der absolute
    Bildschirm-Positionen vergleicht, misst die Schrift-Umgebung mit; reißt er,
    ist die naheliegende Erklärung eine zu enge Toleranz. Sie ist nur dann
    richtig, wenn der Fall **nahe** an seiner Grenze arbeitet — und das ist eine
    Messung, keine Vermutung.

    **Der Prüfsatz lautet: Wie weit liegt der Normalwert unter der Grenze, und
    um welchen Faktor lag der Fehlschlag darüber?** Ein Fehlschlag im Bereich
    der Grenze ist Umgebungs-Streuung, und eine abgeleitete Toleranz hilft. Ein
    Fehlschlag um eine **Größenordnung** darüber ist kein Toleranz-Problem,
    sondern ein anderer Zustand; eine geweitete Toleranz verdeckt ihn dann nur.

    Belegt am 2026-09-08 an `ZU-01` («die Schreibmarke folgt dem Klick auch in
    der eingerückten Fortsetzung»): Toleranz 8 px, gemessener Normalwert
    **1,59 px**, die beiden Vorfälle vom 2026-09-01 bei **16,98 px** (Windows)
    und **18,44 px** (Linux) — also beim Zehnfachen des Normalwerts und rund
    zwei Zeichenbreiten daneben. Der Fall arbeitet nicht an seiner Grenze; die
    Toleranz war nie das Problem, und sie bleibt deshalb unverändert. Zwei
    Vorfälle auf zwei Plattformen mit demselben Fingerabdruck sagen etwas über
    den **Zustand** im Moment des Klicks, nicht über die Schrift-Umgebung.

    **Die Zahl kostet einen Lauf.** Der Messwert entsteht, indem der Fall
    einzeln mit ausgegebener Größe statt bloßer Zusicherung gefahren wird —
    Sekunden, gegen die Alternative, eine Toleranz auf Verdacht zu weiten und
    damit die Aussagekraft des Falls dauerhaft zu senken.

28. **Die Prüf-Breite steht zentral im Start-Helfer, und sie wird als
    Inhalts-Größe gesetzt** (4T-001579, Epic 3E-000283). `launchApp` in
    `test/e2e/helpers/app.js` setzt einmal zentral eine Prüf-Breite von
    **1600 px** Inhaltsbreite bei unveränderter Höhe von **800**. Grund: Ein
    Prüffall, der eine Schaltfläche der Statusleiste anklickt, prüfte in einer
    schmalen Lage deren **Zusammenklappen** statt seiner eigenen Sache — die
    Leiste faltet ihre Elemente seit diesem Epic in zwei Pull-up-Menüs, sobald
    der Platz nicht reicht. Betroffen waren rund zehn Prüfdateien über fünf
    Elemente hinweg, und die Menge wächst mit jeder weiteren Schaltfläche;
    einzeln nachgezogen wäre sie bei der nächsten erneut fällig. **Wer eine
    schmale Lage _prüfen_ will, setzt die Fenster-Grenzen im Prüffall selbst**
    (so `FT-05`, `KP-04` und die `SF`-Fälle).

    **Gesetzt wird die Inhalts-Größe (`win.setContentSize`), nie das
    Fenster-Rechteck mit Position (`win.setBounds` mit `x`/`y`).** Das
    Rechteck **verschiebt** das Fenster, und die Verschiebung hat am
    2026-09-14 in einer Messreihe über eine ganze Prüfdatei **4 von 6 Läufen**
    zum Fehlschlag gebracht — «Execution context was destroyed» im
    Haupt-Prozess-Aufruf, also ohne verletzte Erwartung; **ohne** Verschiebung
    waren es **3 von 3 grün** (ebenso 3 von 3 grün ohne jede Größen-Setzung).
    Die Meldung selbst führt in die Irre: Gemessen am 2026-10-01 an `SE-08`
    wird bei diesem Fehlerbild kein Kontext zerstört, sondern die Rückmeldung
    eines bereits ausgeführten Aufrufs geht verloren («Promise was collected»,
    Regel 31). Dass die Fehlschläge mit Verschiebung dieselbe Ursache hatten,
    liegt nahe, weil es derselbe Fall (`MEM-06`) und derselbe Fingerabdruck
    war, ist aber nicht gemessen; ebenso offen ist, warum das Verschieben das
    Bild häufte. Die Inhalts-Größe rührt die Position nicht an und trifft die gemessene
    Breite zudem genauer, weil der Fenster-Rahmen nicht mitzählt. Die Regel
    bindet **jeden** künftigen Helfer, der ein Fenster für einen Lauf
    einrichtet. Ist der Bildschirm schmaler als 1600, klemmt das
    Fenster-System die Breite; dort gilt dieselbe Lage wie vor der Ergänzung.

    Die Messreihe und die Begründung der Breite stehen im Lösungs-Kapitel von
    4T-001579, Abschnitt zur Prüf-Breite und beim roten Fall `MEM-06`; der
    Kommentar im Helfer trägt sie in Kurzform.

29. **Die Größe einer planmäßig wachsenden Quelle wird gerechnet, nicht als
    Zahl geführt.** Zählt ein Prüffall, wie viele Einträge eine Registry, eine
    Klassen-Karte, ein Verzeichnis-Bestand oder eine erzeugte Liste trägt, dann
    kommt der Erwartungswert **aus dieser Quelle** und steht nicht als Literal
    daneben. Eine solche Zahl ist keine Aussage über das Verhalten, sondern
    eine eingefrorene Momentaufnahme: Sie wird rot, sobald die Quelle
    planmäßig wächst, also gerade dann, wenn alles richtig läuft. Belegt ist
    das Muster mehrfach — dieselbe Zusage war am 2026-09-06 an **zwei
    Teststufen** zugleich eingefroren, und der E2E-Fall der Demo-Area trug die
    Trefferzahl einer Abfrage als Zahl, während ihre Quelle der Bestand der
    Demo-Seiten war (Klasse `L10` des Fehlerklassen-Registers). **Die Grenze
    verläuft an der Zusage:** Wo die Zahl selbst das Versprechen ist — genau
    fünf Sprachfassungen, genau vier Artefakte je Release, die acht Farben der
    Palette —, bleibt sie stehen und ist richtig. Wo sie bloß mitzählt, was
    jemand anders führt, gehört sie abgeleitet. **Zwei Handgriffe dazu:** Eine
    abgeleitete Erwartung darf nicht tautologisch werden — liest sie dieselbe
    Quelle auf beiden Seiten, ohne dass noch etwas geprüft würde, ist von der
    Zusage nichts übrig; dann wird stattdessen die **Eigenschaft** geprüft, um
    die es ging (Deckungsgleichheit zweier Verzeichnisse, ein eigener Satz je
    Posten, eine Zeile je Gruppe). Und jede Ableitung bekommt eine
    **Untergrenze als Gegenprobe**, damit eine leer gelaufene Quelle nicht auf
    beiden Seiten gleich leer ausfällt und den Fall grün lässt. Die Regel
    ergänzt Regel 8: Was nach ihr abgeleitet ist, steht dort nicht mehr auf der
    Nachzieh-Liste; die ID-Listen und Kommentare bleiben es. Ein maschineller
    Wächter ist bewusst nicht vorgesehen — ob eine verglichene Menge aus einer
    Registry stammt, hat im Quelltext kein sicheres Merkmal, und eine Regel
    gegen Zahl-Literale in Prüffällen träfe überwiegend die berechtigten
    Festschreibungen. **Dieselbe Regel gilt für den Gleichheits-Nachweis über
    einen Umbau:** Er vergleicht Obermenge und Werte, nie Mengen-Gleichheit,
    sein Bezugsstand ist eine Untergrenze, und er wandert mit dem Bestand
    weiter, oder er endet mit dem Umbau, den er belegt — ein Nachweis, der
    einen Stand einfriert, während der Bestand planmäßig weiterwächst, wird rot,
    sobald der nächste Vorgang regulär etwas hinzufügt.

30. **Kopien der Zaun-Regel werden weniger, nicht mehr** (seit dem
    2026-09-23, `4T-001913`, Fehlerklasse `L5`). Die Regel, wann eine Zeile
    einen Code-Zaun öffnet oder schließt, wohnt in
    `src/shared/markdown/fence-level.js`. `test/unit/zaun-kopien.test.js`
    zerlegt jede Quelldatei unter `src/` (ohne `*.bundle.js` und ohne die
    Heimat) mit `espree` und zählt als eigene Zaun-Erkennung einen regulären
    Ausdruck mit Zaun-Zeichen (drei Backticks oder Tilden wörtlich, als
    Quantor oder als Zeichenklasse), eine Zeichenkette mit der
    Quantor-Schreibweise für `new RegExp` und jeden Bezug auf den geteilten
    Ausdruck `FENCE_RE`; Kommentare, der Schreibweg (ein wörtliches Tripel in
    einer Zeichenkette) und die nackte Lauf-Länge ohne Anker zählen nicht. Der
    Bestand vom 2026-09-23, 28 Dateien, steht mit Grund je Eintrag in
    `scripts/zaun-kopien-ausnahmen.json`. Rot wird der Wächter in beide
    Richtungen: bei einer Datei außerhalb der Liste mit eigener Erkennung —
    von der Heimat lesen statt kopieren, oder die Ausnahme mit Begründung
    eintragen — und bei einem Eintrag, dessen Datei keine Erkennung mehr
    trägt; der wird gestrichen, damit die Liste nur schrumpft. Anlass ist die
    Klasse `L5` des Fehlerklassen-Registers: Ihre Maßnahmen hatten bis dahin je
    ein Paar behoben und dessen Verhalten geprüft, nie die Abwesenheit
    weiterer Kopien, und die Zaun-Regel war mit 28 Kopien die breiteste
    Familie. Die Bestands-Lesung steht im Modulkopf.

31. **Ein Zugriff auf den Hauptprozess ist entweder Befehl oder Abfrage, und
    so wird er auch geschrieben** (seit dem 2026-10-01, `4T-001813`). Ein
    `app.evaluate` meldet gelegentlich «Execution context was destroyed, most
    likely because of a navigation», ohne dass etwas navigiert hätte. Gemessen
    an `SE-08` mit mitgeschriebenem Protokoll: Die ursprüngliche Antwort des
    Hauptprozesses lautet «Promise was collected» auf `Runtime.callFunctionOn`,
    und erst Playwright schreibt sie auf den Satz von der Navigation um. Der
    Zugriff fiel in die Verarbeitung einer Menü-Meldung des Fensters, und
    dazwischen lief eine kleine Speicherbereinigung; rot und grün trennten sich
    an genau diesem Zeitmuster in 20 von 20 Durchgängen. **Der Rumpf war in
    allen roten Fällen ausgeführt, verloren ging nur die Rückmeldung.**

    Daraus folgt die Regel: **Ein neuer Zugriff auf den Hauptprozess läuft über
    die Bausteine in
    [e2e/helpers/haupt-zugriff.js](e2e/helpers/haupt-zugriff.js), nicht über
    `app.evaluate` direkt.** Ziel eines Bausteins ist das Anwendungs-Objekt
    oder ein Fenster-Griff aus `fensterGriff(app, page)`, dessen Auswertung
    dasselbe Fehlerbild trägt (seit `4T-002061`). Auch der Abruf des Griffs ist
    eine Abfrage an den Hauptprozess und kann seine Rückmeldung verlieren; ihn
    holt deshalb nur `fensterGriff`, nie `app.browserWindow(…)` direkt (seit dem
    2026-12-24, `4T-003423`). `hauptSenden` nimmt einen Befehl, dessen Rückgabe
    nicht gebraucht wird (Nachricht an ein Fenster, Dialog stellvertreten,
    Abfang-Haken setzen); bei genau diesem Fehlerbild gilt er als abgesetzt und
    wird **nicht** wiederholt, weil ein zweiter Aufruf den schon gelaufenen
    Rumpf ein zweites Mal ausführte — wiederholen darf nur, wer ein
    idempotentes Kommando vor sich hat (Regel 13), und das tut der Prüffall
    sichtbar in seiner Wiederhol-Klammer, nicht der Baustein. `hauptLesen`
    nimmt eine Abfrage ohne Nebenwirkung; bei genau diesem Fehlerbild wird sie
    sofort erneut gestellt, ohne feste Pause (Regel 2), höchstens zehnmal. Ein
    Rumpf, der einen Befehl absetzt **und** eine Rückgabe liefert, wird in eine
    Abfrage und einen Befehl geteilt. Jeder andere Fehler geht in beiden Wegen
    unverändert weiter. Jedes Abfangen schreibt eine Zeile mit dem Präfix
    `HAUPT-ZUGRIFF` in die Ausgabe des Falls, im grünen Normalfall erscheint
    nichts; so lässt sich in einer Wiederhol-Reihe zählen, wie oft der Weg
    gegriffen hat. Der Formprüfer der Browser-Rückrufe
    (`scripts/lint-e2e-browser-rumpf.js`) erkennt die beiden Bausteine wie
    `evaluate`, ein umgestellter Rumpf fällt also nicht aus seiner Prüfung.

    **Stand des Bestands:** Umgestellt sind die Fälle mit belegtem Fehlerbild
    (`SE-08`, `MEM-06`, `PZ-06`, `RG-03`) samt ihren Helfern, der geteilte
    Helfer `test/e2e/helpers/menu-zustand.js` und die beiden früheren Behelfe,
    die nach fester Pause auch Befehle ein zweites Mal sendeten. Seit dem
    2026-10-02 (`4T-002061`) sind auch alle übrigen umgestellt: 245 Stellen in
    107 Dateien, je am Rumpf als Befehl oder Abfrage eingeordnet, zwei davon
    nach dem Vorbild `zuletztEintragKlicken` in Abfrage und Befehl geteilt;
    unter `test/e2e/**` steht außerhalb des Bausteins kein direkter Zugriff
    mehr. **Dass keine neuen hinzukommen, hält ein Wächter fest** (seit
    dem 2026-10-02, `4T-002061`): `test/unit/haupt-zugriff-direkt.test.js`
    meldet unter `test/e2e/**` außerhalb des Bausteins jeden Aufruf
    `app.evaluate(…)` samt Verwandten wie `first.app.evaluate(…)` und jedes
    `.evaluate(…)` auf einem Fenster-Griff aus `fensterGriff(…)` oder
    `app.browserWindow(…)`, dazu seit dem 2026-12-24 (`4T-003423`) ohne Ausnahme
    jeden Aufruf `….browserWindow(…)` selbst, und die
    Ausnahmen stünden je Datei mit Zahl und Grund in
    `scripts/haupt-zugriff-direkt-ausnahmen.json`, einer Ratsche nach dem
    Muster von Regel 30, die nur schrumpft; die Liste ist leer.

32. **Wer mit einem Dokument startet, wartet auf dessen Eintrag, bevor er
    einen weiteren öffnet** (seit dem 2026-10-01, `4T-001689`). `launchApp`
    kehrt zurück, sobald die Oberfläche initialisiert ist, nicht sobald ein
    übergebenes Datei-Argument offen ist. Der Hauptprozess schickt das
    Dokument erst nach dem Laden des Fensters, die Oberfläche öffnet es danach
    und **aktiviert** seinen Eintrag im Dokument-Streifen. Was ein Fall in
    dieser Lücke selbst öffnet — Einstellungen, Statistik-Seite, eine neue
    Datei aus einer Vorlage, einen Wechsel auf den ersten von zwei Einträgen —,
    steht danach im Hintergrund: Seine Elemente sind vorhanden, aber nicht
    sichtbar, und der Fall läuft in eine Frist, die nichts mit seinem
    Gegenstand zu tun hat. Gemessen an `VL-09` (2026-09-14) und an `BS-07`
    (2026-10-01: in einem von acht Durchgängen stand die Statistik-Seite 81 ms
    vor dem Dokument im Streifen, danach war das Dokument aktiv).

    Daraus folgt die Regel: **Ein Fall, der mit Datei-Argument startet und als
    Erstes etwas bedient, das einen weiteren Eintrag im Dokument-Streifen
    öffnet oder aktiviert, ruft vorher `warteAufDateiArgument` aus
    [e2e/helpers/app.js](e2e/helpers/app.js) auf**, bei mehreren Datei-Argumenten
    mit dem **letzten**, denn das ist am Ende aktiv. `markdownBody0` taugt dafür
    nicht, es meldet «sichtbar», während der Streifen noch leer ist; ebenso
    wenig der erste Eintrag allein, wenn mehrere Dokumente übergeben sind.

    **`launchApp` wartet nicht auf das Dokument, wohl aber auf die Bereitschaft
    der Oberfläche** (seit dem 2026-10-25, `4T-002062`). Der Helfer kehrt erst
    zurück, wenn das Startfenster das Bereit-Zeichen `body[data-renderer-ready]`
    trägt, das die Anwendung nach dem Binden von Schaltern und Menü-Empfängern
    setzt; eine eigene Wartestelle am Startfenster braucht ein Fall deshalb nur
    noch, wo das Zeichen Bezugszeitpunkt einer Zusicherung ist, etwa dass die
    Tour nicht anläuft. Bis zur Auswertung des nächsten Voll-Laufs einer
    Release-Abnahme wartet er weich: Bleibt das Zeichen aus, läuft der Fall
    weiter, und eine Zeile mit dem Anfang «[launchApp] Bereit-Zeichen
    ausgeblieben» steht mit Start-Lage und Wartezeit auf der Standard-Ausgabe
    und als Anmerkung `bereit-zeichen-ausgeblieben` im Bericht. Auf das
    Datei-Argument wartet er weiterhin nicht: Die Oberfläche öffnet es
    unmittelbar nach dem Zeichen, und ein Teil der Fälle prüft gerade den
    Zustand ohne Dokument, darunter Starts mit wiederhergestellter Sitzung und
    Fälle, die ausdrücklich kein Dokument erwarten. Die Lücke zwischen Rückkehr
    und geöffnetem Dokument ist damit kürzer als zuvor; kein Fall darf auf sie
    setzen, auch nicht, um einen Bereich vor dem Dokument an dasselbe Fenster
    zu binden (nächster Absatz).

    **Bereich und Dokument im selben Fenster: erst binden, dann öffnen; nie
    mit Datei-Argument starten und auf den Vorsprung der Bindung setzen.** Ist
    das Dokument schon als geöffnet gemeldet, wenn `openAreaPath` läuft,
    übernimmt der Bereich nicht das Startfenster, sondern öffnet ein eigenes
    (`createdNew` statt `boundExisting`). Unter erzeugter Rechenlast kam das
    Dokument der Bindung in `BS-07` in 5 von 6 Durchgängen zuvor, in den
    Prüfdateien der Bereichs-Suche, des Bereichs-Ersetzens und der Erhebung
    zum ungespeicherten Stand ebenso. Ein solcher Fall startet deshalb
    **ohne** Datei-Argument, bindet, sichert das Ergebnis der Bindung zu
    (`boundExisting`) und öffnet das Dokument danach mit
    `oeffneDokumentImFenster` aus demselben Helfer. Der Helfer schickt dieselbe
    Nachricht wie der Start (`file:openExternal`), an das benannte Fenster,
    **genau einmal** nach dessen Bereitschaft — die Nachricht ist nicht
    idempotent — und wartet auf den aktiven Eintrag des letzten Dokuments.
    Messung und Reihen stehen im Lösungs-Kapitel von `4T-001689`; dieselbe
    Bauart war in der Tag-Umbenennung unter Last in 19 von 30 Durchgängen rot
    und ist dort ebenso umgestellt (`4T-001756`).

33. **Ein Prüffall mit festem Kalender-Termin stellt die Uhr fest oder reicht
    eine Bezugs-Zeit ein** (seit dem 2026-10-02, `4T-002064`). Regel 9 sagt,
    **dass** «heute» nicht der Kalendertag des Laufs sein darf; diese Regel
    sagt, **wie** es durchgesetzt wird, und schließt die Lücke, die Regel 9
    offen ließ: Am 2026-10-01 um 14:00 Uhr wurde ein Prüffall rot, dessen
    Prüfkarte einen Termin eine Woche nach seiner Anlage trug. Die Wanduhr las
    nicht die Prüfdatei, sondern der Anwendungs-Code hinter ihr — die
    Überfällig-Bewertung ohne Bezugs-Zeit —, und genau das sieht kein
    Text-Muster (`4T-002063`).

    Ein Fall, dessen Erwartung von «heute» abhängen kann, tut eines von zwei
    Dingen: Er **reicht die Bezugs-Zeit ein**, wo der geprüfte Weg sie annimmt,
    oder er **stellt die Uhr** nach dem Vorbild
    `test/unit/renderer/kanban-marker.test.js` — `vi.useFakeTimers({ toFake:
    ['Date'] })` und `vi.setSystemTime(…)` vor dem Fall, `vi.useRealTimers()`
    danach. `toFake: ['Date']` stellt allein das Datum und lässt Zeitgeber und
    Mikro-Aufgaben in Ruhe. Ein Literal «weit in der Zukunft» (Regel 9) bleibt
    zulässig, ist aber nur ein Aufschub.

    **Durchgesetzt wird die Regel vom Wanduhr-Wächter.** Die vollen Gates (der
    erste Integrationslauf eines Kalendertages, jede Release-Integration, jeder
    Rückfall) fahren nach der Unit-Suite das Gate `test:uhr`: dieselbe Suite
    ein zweites Mal, mit einer um **fünf Jahre** verschobenen Uhr. Fünf Jahre,
    weil sie im Mess-Lauf vom 2026-10-02 alles fanden, was ein Tag, ein Monat
    und ein Jahr fanden, und dazu Fälle mit längerer Lunte, etwa ein festes
    Journal-Datum, das ein Such-Fenster um «heute» nach gut drei Jahren
    verliert. Ein Fall, der
    dort rot ist, wird an einem bestimmbaren Kalendertag auch im normalen Lauf
    rot und sperrt dann alle Arbeitsbereiche; er sperrt deshalb schon jetzt die
    vollen Gates. Je Commit läuft der Wächter nicht. Im gewählten Ausschnitt
    läuft er nicht über den Bestand; seit dem 2026-11-29 (`4T-002981`) fährt
    der Ausschnitt aber jede geänderte oder neue Prüfdatei der
    Einzel-Prüfungen ein weiteres Mal mit dieser Verschiebung (Abschnitt
    „Änderungsklassen und Prüf-Ausschnitt"), damit eine Prüfdatei mit dieser
    Schwäche in ihrer eigenen Integration auffällt.

    **Schalter.** Die Umgebungs-Variable `EM4ME_UHR_VERSATZ` mit einer
    ISO-Dauer aus Jahren, Monaten, Wochen und Tagen (`P1D`, `P1M`, `P1Y`,
    `P5Y`, auch negativ wie `-P8D`) verschiebt die Uhr der Unit-Suite für den
    ganzen Lauf; ohne Variable ist alles wie zuvor, und eine unlesbare Angabe
    bricht den Lauf ab, statt still unverschoben zu laufen. Die Uhr wird
    **verschoben, nicht eingefroren**: Dauern bleiben richtig, eine im Fall
    gestellte Uhr hat Vorrang, und nach `vi.useRealTimers()` gilt wieder die
    verschobene. Nicht erreicht werden Kindprozesse, Datei-Zeiten, eigene
    Fenster-Kontexte (eine `JSDOM`-Instanz mit `runScripts` hat ihr eigenes
    `Date`) und `Intl.DateTimeFormat().format()` ohne Argument. Bauart und
    Messung: [uhr-versatz.js](uhr-versatz.js).

    **Zwei Uhren in einem Fall.** Wer «jetzt» für die Erwartung nimmt, nimmt es
    von der Uhr, die auch der Gegenstand liest — bei einer Sicht im eigenen
    Fenster `fenster.Date.now()`, bei einer formatierten Datei-Zeit die
    Datei-Zeit selbst. Vergleicht ein Fall die Uhr dagegen mit einer zweiten
    Uhr, die die Verschiebung nicht erreicht (Alter einer Datei gegen eine
    Frist, ein Startzeitpunkt für einen Kindprozess), setzt die Prüfdatei die
    Verschiebung auf ihrer obersten Ebene aus:
    `setzeUhrVersatzAus('<welche zweite Uhr>')` aus
    [uhr-versatz.js](uhr-versatz.js). Das ist keine Ausnahme für einen festen
    Termin; ein solcher Fall stellt die Uhr. **Welche Prüfdateien die
    Verschiebung aussetzen, zeigt die Suche** nach `setzeUhrVersatzAus` unter
    `test/unit/` (`node scripts/bestand.js --suche "^setzeUhrVersatzAus" --pfad test/unit/`; der Anker am Zeilenanfang trifft allein die Aufrufe auf oberster Ebene der Prüfdateien); eine
    Liste wird hier seit dem 2026-11-29 nicht mehr geführt, weil sie vier
    Prüfdateien nannte, die Suche an diesem Tag aber neun fand (ohne die
    Prüfdatei des Schalters selbst). Die ersten waren am
    2026-10-02 drei Prüfdateien der Datensatz-Sperren und des Wiederanlaufs
    und seit dem 2026-10-31 `test/unit/lock-heartbeat.test.js`, weil der
    Herzschlag der Integrations-Sperre als Kindprozess die echte Uhr
    schreibt, während die Queue im Prüfprozess das Sperr-Alter mit der
    verschobenen Uhr rechnet (Anlass: Fall H1 im Gate `test:uhr` rot,
    4T-002443).

    Aufrufe:

    ```bash
    node scripts/gate-lauf.js test:uhr
    EM4ME_UHR_VERSATZ=P5Y node scripts/gate-lauf.js test
    EM4ME_UHR_VERSATZ=P1Y npx vitest run test/unit/<prüfdatei>.test.js
    node scripts/pruefdatei-fahren.js test/unit/<prüfdatei>.test.js
    ```

    Der erste Aufruf ist der Wächter-Lauf, wie ihn die Gates fahren; er
    schreibt seinen Bericht nach `test-berichte/unit-uhr.json` und lässt
    `test-berichte/unit.json` dem unverschobenen Lauf. Der zweite ist ein
    Mess-Lauf mit beliebiger Verschiebung über den Pflicht-Zugang, der dritte
    die freie Iteration an einer Prüfdatei, der vierte dieselbe Iteration unter
    allen Bedingungen der Integration (Abschnitt «Rote Läufe einordnen»). **Wer den Wächter rot sieht,
    stellt den betroffenen Fall auf gestellte Uhr um** und ändert dabei nicht
    seinen Gegenstand; verlangt ein Fund eine Änderung am Anwendungs-Code,
    etwa eine fehlende Bezugs-Zeit, ist das eine eigene Aufgabe.

34. **Wer eine Fläche zusagt, klickt auf die Fläche und nicht auf den
    Handler** (seit dem 2026-10-08, `4T-002176`). Sagt eine Anwendung zu, dass
    ein Bereich der Oberfläche auf einen Klick reagiert — etwa die freie Fläche
    eines Panels mit einem Kontextmenü —, klickt der Ablauf-Fall an einer
    **Koordinate** dieses Bereichs (`page.mouse.click(x, y, …)`) und belegt
    vorher mit `document.elementFromPoint`, welches Element dort liegt. Ein
    Klick über `locator(…).click()` trifft immer die Mitte des gewählten
    Elements; wählt der Fall das Element, an dem der Handler hängt, misst er
    die Bindung und nicht die Fläche des Anwenders, und eine zu klein gewählte
    Bindungs-Fläche bleibt grün. Anlass: Seit der Zweiteilung des
    Lesezeichen-Panels hing dessen Kontextmenü an Gruppen, die nur so hoch
    sind wie ihr Inhalt; ein Rechtsklick in die freie Fläche darunter öffnete
    über mehr als sechzig Releases kein Menü, während der Fall, der auf die
    Gruppe klickte, grün blieb. Vorbild: BL-08 in
    `test/e2e/funktionen/bereichs-lesezeichen.spec.js`. Kein Wächter: Ob ein
    Klick-Ziel das Element des Handlers oder die Fläche des Anwenders meint, ist
    eine Frage der Absicht, die eine Text-Prüfung nicht beurteilen kann.

35. **Kopien der Anker-Erkennung werden weniger, nicht mehr** (seit dem
    2026-10-11, `4T-002057`, Fehlerklasse `L5`). Welche Zeichenfolge ein
    Block-Anker ist und welche Kennung gültig ist, wohnt in
    `src/shared/block-anchors.js`. `test/unit/anker-kopien.test.js` zerlegt
    jede Quelldatei unter `src/` (ohne `*.bundle.js` und ohne die Heimat) mit
    `espree`, nach dem Muster der Regel 30, und zählt als eigene
    Anker-Erkennung einen regulären Ausdruck mit dem Anker-Zeichen `\^` vor der
    Kennungs-Klasse, einen Ausdruck, der genau die Kennungs-Prüfung ist, eine
    Zeichenkette, die als Muster-Text für `new RegExp` mit dem maskierten
    Anker-Zeichen endet, und einen Vergleich mit `'^'` plus Kennung.
    Kommentare, der Schreibweg (eine Anzeige oder ein Datenfeld aus `'^'` und
    einer Kennung), Fußnoten, Hochstellung und das Lesen des Verweis-Ziels
    `#^name` zählen nicht. Die Ausnahme-Liste
    `scripts/anker-kopien-ausnahmen.json` ist seit ihrer Anlage leer: Die
    letzten beiden Kopien, Kennungs-Prüfungen im Render-Weg der Wiki-Verweise
    und in der Live-Ansicht, sind mit dem Wächter auf `isValidBlockAnchorId`
    umgestellt. Rot wird der Wächter in beide Richtungen wie in Regel 30.
    Anlass ist der Vorfall zu `4T-002048`: Die Anzeige trug ein eigenes Muster,
    das Leerraum vor dem `^` verlangte, und zeigte eine Anker-Zeile allein
    unter einem Block als Text, während Index und Diagramm-Kern sie über die
    Heimat als Anker lasen. Die Bestands-Lesung steht im Modulkopf.
36. **Der Abbau eines Bereichs-Index wartet auf dessen letzten
    Schreibvorgang** (seit dem 2026-11-26, `4T-002885`). Beim Abbau sichert
    das Programm seinen Zwischenspeicher `Area_Cache.mdda` noch einmal und
    wartet nicht darauf. Eine Einzel-Prüfdatei, die einen Bereichs-Index über
    einem Wegwerf-Ordner aufbaut, rahmt ihren Abbau deshalb mit
    `merkeZwischenspeicher` und `warteAufZwischenspeicher` aus
    `test/unit/index-abbau-helfer.js` und löscht den Ordner erst danach; das
    gilt auch für einen Abbau, den ein Fall selbst auslöst. Die Meldung des
    Programms wird nicht unterdrückt, weil sie im Betrieb ein echtes Signal
    ist. Anlass: Neun Prüfdateien löschten den Ordner unter dem laufenden
    Schreibvorgang; ein grüner Lauf dieser Dateien schrieb zusammen 102-mal
    «Area_Cache schreiben fehlgeschlagen» auf die Fehler-Ausgabe und
    verdeckte damit echte Meldungen. Zwei weitere behalfen sich mit einer
    festen Pause vor dem Löschen (Regel 2). Welche Prüfdateien einen solchen
    Schreibvorgang auslösen, ist am 2026-11-26 gemessen: zwölf, alle nutzen
    die Hilfe.
    **Gehaltene Indizes gibt die Prüfdatei vollständig frei** (seit dem
    2026-12-23, `4T-003347`). `releaseRoot` ohne Kennung baut einen Index
    nur ab, wenn ihn keine Halter-Kennung mehr hält, und ohne Halter erst
    nach 60 Sekunden. Wer einen Index mit Kennung aufbaut oder seinen Abbau
    dem Zeitgeber überlässt, räumt deshalb mit `await baueIndizesAb(wurzeln)`
    aus derselben Hilfe ab: Sie gibt jede Kennung frei, lässt den Zeitgeber
    unter gestellter Uhr ablaufen und wartet das Schreiben ab. Die letzte
    Kennung wird deshalb nie vorher im Fall unter echter Uhr freigegeben:
    Einen schon laufenden Abbau-Zeitgeber lässt die gestellte Uhr nicht mehr
    ablaufen. Der Wächter
    `test/index-am-datei-ende.js` in der Vorbereitungs-Datei der Unit-Suite
    lässt eine Prüfdatei scheitern, die am Ende einen Index auf einen
    gelöschten Ordner stehen lässt, und nennt Wurzel und Halter; ohne
    geladenes Index-Modul tut er nichts. Ausgenommen sind bis zur
    Integration ihrer eigenen Korrektur drei Prüfdateien eines anderen
    Vorgangs (Liste `AUSNAHMEN` im Wächter). Anlass: Am 2026-12-23 hinterließen
    24 Prüfdateien zusammen 189 solcher Einträge.
    **Auf den Aufbau eines Bereichs-Index wartet die Prüfdatei mit
    `bisIndexSteht`** aus `test/unit/index-warte-helfer.js` (seit dem
    2026-12-27, `4T-003529`), nie mit einer Schleife aus fester Zahl von
    Versuchen und nie so, dass der Fall nach einer Frist still am Zwischenstand
    weiterläuft. Die Hilfe fragt erneut, bis der Endzustand dasteht, je Aufruf
    höchstens vier Fünftel der Zeitgrenze des Falls, und nennt beim Abbruch den
    letzten Zustand; ein echter Hänger bleibt damit rot. Ihre Einbindung hebt
    die Voreinstellung der Datei für Fälle (bisher 5 Sekunden) und für Vor- und
    Nachbereitungen (bisher 10 Sekunden) auf 15 Sekunden
    (`INDEX_WARTE_ZEITLIMIT`); eine eigene Angabe der Datei oder des Falls gilt
    vor. Wer die Dauer
    selbst prüft, misst sie im Fall und verlässt sich nicht auf die
    Zeitgrenze. Anlass: Am 2026-12-27 war ein Fall der Rückverweise in einem
    vollen Lauf rot, weil 500 Versuche zu 10 ms unter Last vor dem Aufbau
    endeten; dieselbe oder eine gleichartige Schleife stand in 70 weiteren
    Prüfdateien.

37. **Kein Zeitgeber überlebt das Ende seiner Prüfdatei** (seit dem
    2026-11-26, `4T-002883`). Module des Programms entprellen mit Zeitgebern
    auf Modul-Ebene. Ist einer am Ende einer Prüfdatei noch offen und feuert
    nach dem Abbau der Prüf-Umgebung, scheitert sein Rückruf, und der nicht
    abgefangene Fehler macht den Lauf rot, obwohl jeder Fall grün ist. Die
    Vorbereitungs-Datei der Unit-Suite (`test/zeitgrenze-je-fall.js`) führt
    deshalb über `test/zeitgeber-am-datei-ende.js` Buch über jeden Zeitgeber
    der Umgebung und löscht am Ende jeder Prüfdatei, was noch offen ist. Eine
    Prüfdatei braucht dafür kein Zutun und räumt Zeitgeber des Programms nicht
    selbst ab. Mit `EM4ME_ZEITGEBER_SPUR=1` nennt die Vorbereitung je
    Prüfdatei die Zahl der gelöschten Zeitgeber. Nicht erfasst ist, was die
    Zeitgeber aus `node:timers` importiert oder `setImmediate` nutzt, und was
    erst in der Aufräum-Funktion entsteht, die ein `beforeAll` auf Datei-Ebene
    zurückgibt (sie läuft nach dem Haken der Vorbereitung); die vollständige
    Liste steht im Kopf des Moduls. **Für `setImmediate` ist das gemessen und
    bewusst so** (seit dem 2026-11-26, `4T-002945`): In den 130 Prüfdateien,
    die über ihre Bezüge eine der sieben Stellen des Hauptprozesses erreichen,
    waren 200 solche Rückrufe gesetzt und am Datei-Ende keiner offen; kein
    Modul des Programms importiert Zeitgeber aus `node:timers`. Die Messung
    ist mit derselben Spur wiederholbar: `EM4ME_ZEITGEBER_SPUR=1 npx vitest
    run test/unit/` nennt je Prüfdatei zusätzlich die gesetzten und die am
    Datei-Ende offenen Rückrufe von `setImmediate`; eine Zeile mit offenen
    Rückrufen ist der Anlass, das Buch zu erweitern. Fünf der sieben Stellen
    geben nur einmal ab, und ihr Aufrufer wartet darauf. Das Risiko liegt bei
    den zwei Stellen, die einen eigenen Rückruf absetzen, auf den niemand
    wartet (Bereichs-Beobachtung und Netzpfade im Hauptprozess): Eine neue
    Stelle dieser zweiten Art ist der Anlass, die Messung zu wiederholen.
    Anlass:
    Am 2026-11-21 feuerte der Zeitgeber der Wortzählung nach dem Abbau einer
    Prüfdatei und machte einen vollen Lauf rot; die Messung vom 2026-11-26
    fand in 72 von 271 Prüfdateien mit Browser-Nachbildung offene Zeitgeber
    am Datei-Ende, aus 19 Stellen des Programms mit einer Laufzeit ab 50 ms.
38. **Wer den Syntax-Baum des Editors liest, wartet auf den vollständigen
    Baum** (seit dem 2026-11-26, `4T-002883` und `4T-002941`). Der Zerleger
    des Editors arbeitet mit einem stillschweigenden Zeitbudget von 20
    Millisekunden beim Anlegen des Zustands und nach jeder Änderung des
    Dokuments; reicht es nicht, etwa unter Last, fehlt der hintere Teil des
    Baums, bis der Nachlauf ihn liefert. Die gemeinsame Hilfe
    `test/unit/renderer/syntax-baum-helfer.js` stellt drei Zugänge: Eine
    Prüfdatei mit Editor-Ansicht ruft `baumVollstaendig` nach dem Aufbau und
    nach einer Änderung, auf die ein Mess-Schritt folgt, und fragt Live-Blöcke
    über `liveInhalt` ab; für einen Zustand ohne Ansicht liefert
    `zustandMitVollemBaum` einen neuen Zustand mit dem vollständigen Baum.
    **`ensureSyntaxTree` allein genügt nicht,** auch nicht in einer Schleife:
    Es zerlegt zu Ende, der Zustand behält aber den Baum seiner Anlage, und
    den liest das Programm; erst eine Transaktion übernimmt den neuen. Gemessen
    wird mit dem Schalter `EM4ME_ZERLEGE_BUDGET=erschoepft`
    (`test/zerlege-budget.js`): Für den Zerleger läuft `Date.now()` je Abfrage
    eine Sekunde weiter, ausdrückliches Warten arbeitet mit der echten Uhr.
    Der Lauf `EM4ME_ZERLEGE_BUDGET=erschoepft npx vitest run test/unit/renderer/`
    zeigt, welche Prüffälle am stillschweigenden Budget hängen. Seit dem
    2026-11-28 (`4T-002944`) fahren die vollen Gates ihn als letzten Schritt
    `test:zerlege` (`scripts/gate-zerlege.js`) über alle Prüfdateien mit
    Editor-Bezug: den Ordner `test/unit/renderer/`, die Prüfdateien
    außerhalb, die `@codemirror` einbinden, und die Positiv-Kontrolle
    `test/unit/zerlege-budget.test.js`. Die Liste außerhalb des Ordners
    ermittelt das Gate bei jedem Lauf aus dem Bestand; eine neue Prüfdatei
    kommt von selbst dazu. Erkannt wird allein die wörtliche Einbindung:
    Eine Prüfdatei außerhalb des Ordners, die den Syntax-Baum nur über eine
    Hilfsdatei oder ein Modul der Anwendung liest, ohne `@codemirror/` selbst
    zu nennen, steht nicht im Umfang (am 2026-11-28 kein solcher Fall im
    Bestand). Über den Bestand fährt der gewählte Ausschnitt den Schritt
    nicht. Seit dem 2026-11-29 (`4T-002981`) fährt er aber jede geänderte
    oder neue Prüfdatei mit Editor-Bezug ein weiteres Mal mit erschöpftem
    Budget (Abschnitt „Änderungsklassen und Prüf-Ausschnitt"): Eine neue
    Prüfdatei mit dieser Schwäche fällt damit in ihrer eigenen Integration
    auf und nicht erst im nächsten vollen Lauf eines anderen Bereichs. Der
    Einzel-Lauf von Hand
    (`EM4ME_ZERLEGE_BUDGET=erschoepft npx vitest run <Prüfdatei>`) bleibt
    der schnelle Weg während der Arbeit.
    Anlass: Am 2026-11-21
    scheiterte ein Klick auf ein Diagramm, das noch nicht dastand, in einem
    vollen Lauf im Linux-Container; mit erschöpftem Budget waren zuerst in
    drei Prüfdateien 26 Fälle rot und danach in zehn weiteren 46, acht davon
    mit dem bis dahin üblichen Warten.
39. **Was der Browser-Nachbildung fehlt, ergänzt die gemeinsame Vorbereitung,
    nicht die einzelne Prüfdatei** (seit dem 2026-11-26, `4T-002945`). Die
    Browser-Nachbildung der Einzel-Prüfungen rechnet kein Layout und kennt an
    Text-Bereichen (`Range`) weder `getClientRects` noch
    `getBoundingClientRect`; die Editor-Bibliothek ruft beide in ihrem
    Mess-Schritt auf, der in einem Rückruf des nächsten Bilds läuft. Ohne
    Last ist ein Fall mit seiner Ansicht fertig und
    abgebaut, bevor der Rückruf feuert; unter Last feuert er mitten in der
    Prüfdatei, wirft außerhalb jedes Falls und macht den Lauf rot, obwohl
    jeder Fall grün ist. `test/browser-nachbildung.js`, eingehängt in
    `test/zeitgrenze-je-fall.js`, gibt den Text-Bereichen die zwei Funktionen,
    nur wo sie fehlen. **Die Antwort ist die der Nachbildung für Elemente:**
    eine leere Liste der Rechtecke und eine Gesamt-Fläche aus Nullen; die
    Editor-Bibliothek fragt die leere Liste eigens ab und nimmt dann ihren
    Weg «nichts messbar». Eine Prüfdatei gibt sich solche Funktionen nicht
    selbst; fehlt der
    Nachbildung etwas Weiteres, kommt es in dasselbe Modul. Ein Layout
    liefern die Funktionen nicht: Ein Prüffall, der Lage oder Größe prüft,
    gehört in die Ablauf-Prüfungen. Gemessen wird mit dem Schalter
    `EM4ME_BILD_RUECKRUFE=sofort` (`test/bild-rueckrufe.js`): Die Rückrufe
    des nächsten Bilds laufen als Kleinst-Schritt, sobald der laufende Code
    abgibt, also wie unter Last zwischen dem Rumpf eines Falls und seinem
    Abbau. Der Lauf `EM4ME_BILD_RUECKRUFE=sofort npx vitest run
    test/unit/renderer/` zeigt, was in solchen Rückrufen wirft; er ist ein
    Mess-Werkzeug und in keinem Gate eingehängt. Die Gegenprobe ohne die
    Funktionen (`EM4ME_TEXT_BEREICHE=ohne`) fährt
    `test/unit/bild-rueckrufe.test.js` an zwei Prüfdateien des Bestands.
    **Ein Mess-Schalter, der eine Funktion der Umgebung ersetzt, hält deren
    Vertrag gegenüber dem Aufrufer ein und belegt das mit einem Prüffall:**
    Die erste Fassung dieses Schalters vergab negative Kennungen, die die
    Editor-Bibliothek als «nichts angefordert» liest; Rückrufe liefen
    doppelt, und die Messung zeigte einen Fehler, den es unter Last nicht
    gibt. Anlass: Am 2026-11-21 war ein voller Lauf im Linux-Container rot,
    obwohl kein Fall scheiterte; mit nachgestellter Last warfen ohne die
    Funktionen fünf Prüfdateien in Bild-Rückrufen 161-mal, im gewöhnlichen
    Lauf fragte keine einzige die Funktionen ab.

40. **Wer nach einem eigenen Größen-Wechsel misst, wartet zuerst auf die
    eigene Größe und prüft an der Messung, die das Warten beendet hat**
    (seit dem 2026-11-30, `4T-002982`). Ein Prüffall, der das Fenster selbst
    vergrößert oder verkleinert (Regel 28), wartet danach zuerst, bis die
    Seite die neue Größe hat; eine Schwelle zwischen alter und neuer Breite
    genügt. Erst dann wartet er auf die Geometrie, die er prüft. Eine
    Warte-Bedingung, die schon vor dem Größen-Wechsel gelten kann, sagt
    nichts über den Zustand danach. Die Zusicherungen gelten der Messung,
    mit der die Warte-Bedingung erfüllt war; eine zweite Messung danach kann
    einen anderen Zustand sehen. Sinngemäß gilt das für jede Warte-Bedingung
    auf eine Folge-Wirkung, deren Ursache der Fall gerade selbst gesetzt
    hat. Anlass: Der Fall zur Lage der Schalter in der Fenster-Mitte
    (`FA-06`) fiel am 2026-11-27 und am 2026-11-28 im Linux-Container mit 12
    Pixeln Versatz. Gemessen am 2026-11-29: Die linke Zone der Statusleiste
    ist kurz nach dem Start in 4 von 20 Starts noch 12 Pixel schmaler; die
    Schalter-Gruppe steht dann schon bei 1600 Pixeln mittig. Die
    Warte-Schleife bestand dadurch vor dem eigenen Größen-Wechsel auf 1800
    Pixel, und die zweite Messung sah den Ruhezustand bei 1600 Pixeln. Die
    Erklärung, die Größe des Start-Helfers komme zu spät an, war nicht
    belegt: Sie war in 40 von 40 Starts bei seiner Rückkehr da. Die
    Durchsicht aller Stellen mit eigener Fenstergröße am selben Tag fand
    keine zweite dieser Art. Drei Stellen warten nach ihrem Größen-Wechsel
    auf gar keine Größe (zwei Fälle zur Höhe der Seitenleiste in
    `sidebar-layout.spec.js`, die breite Lage in `tabellen-zelle.spec.js`);
    sie sind kein Vorbild, ob sie je zu früh messen, ist nicht gemessen.

36. **Kopien der Gerätenamen-Erkennung entstehen nicht neu** (seit dem
    2026-11-22, Review-Befund zu `3E-000416`, Fehlerklasse `L5`). Welcher
    Datei- oder Ordnername unter Windows ein reservierter Gerätename ist
    (`CON`, `PRN`, `AUX`, `NUL`, `COM`- und `LPT`-Namen samt Endung), wohnt in
    `src/shared/windows-geraetenamen.js`. `test/unit/geraetenamen-kopien.test.js`
    zerlegt jede Quelldatei unter `src/` (ohne `*.bundle.js`) mit `espree`,
    nach dem Muster der Regel 30, und zählt als Kopie einen regulären Ausdruck,
    eine Zeichenkette oder ein Stück einer Vorlagen-Zeichenkette, das zwei
    der Namen `con`, `prn`, `aux` und `nul` als Alternativen nebeneinander
    trägt. Kommentare zählen nicht. Die Heimat muss
    der Scan selbst erkennen, sonst ist der Wächter rot, weil er dann nichts
    prüft. Eine Ausnahme-Liste gibt es nicht; eine begründete zweite Fassung
    käme mit einer Liste nach dem Vorbild der Regeln 30 und 35. Anlass: Die
    Prüf-Funktion der Grenzprüfung trug eine zweite, weitere Fassung der Regel
    für die Sperr-Ordner von Datenbanken, obwohl ihre Zusammenführung zugesagt
    war. Die Bestands-Lesung steht im Modulkopf.

## E2E-Praxis

Wiederkehrende Stolperstellen der Playwright-Suite. Jede hat mindestens
eine Debug-Runde gekostet.

- **Ein Aufruf, der sein eigenes Fenster schließt, wird nicht erwartet.**
  `await page.evaluate(() => window.api.…close())` scheitert mit «Target
  page, context or browser has been closed», weil die Seite verschwindet,
  bevor sie antworten kann; der Fehlschlag sieht aus wie ein Produktfehler
  und ist doch nur die Mechanik. Der Aufruf wird deshalb aus dem evaluate
  heraus verzögert ausgelöst (`setTimeout(() => …, 0)`), und das Ergebnis
  wird am Fenster-Bestand gemessen statt am Rückgabewert. Anlass ist der
  Regressionsfall zum Regal-Zustand (RG-10); dieselbe Stelle trifft jeden
  Weg, der eine Applikation von innen beendet.
- **Bundle-Bezug.** Die Specs starten die App gegen das gebaute
  `src/renderer/renderer.bundle.js`, nicht gegen die ESM-Quellmodule.
  `npm run test:e2e` baut es über den `pretest:e2e`-Hook mit; ein
  direkter `npx playwright test <spec>` überspringt den Hook (npm führt
  `pre*`-Hooks nur bei `npm run <script>` aus) und misst ein veraltetes
  Bundle. Vor direkten Playwright-Aufrufen deshalb
  `npm run build:renderer`. Symptom: der Main-Anteil einer Änderung
  greift, die Renderer-Anzeige fehlt (neue CSS-Klasse oder DOM-Struktur
  wird nicht gefunden). **Seit 4T-001481 hängt das nicht mehr am
  Gedächtnis:** `test/e2e/helpers/app.js` prüft die Frische über
  `scripts/bundle-frische.js` und bricht ab, bevor die Anwendung startet
  (Stabilitätsregel 24). Der Hinweis hier bleibt
  trotzdem stehen — er nennt das Symptom, das der Wächter jetzt vorweg
  abfängt, und gilt unverändert für jeden anderen Weg, der die Anwendung
  ohne den Helfer startet. Unter Windows läuft ein direkter
  Playwright-Aufruf nie am Bildschirm des Rechners, sondern auf dem
  abgeschirmten Weg der Tafel im Abschnitt
  [«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt).
- **Der Renderer-Bau ist ein eigenes Gate.** Vitest löst fehlende
  Named-Exports lax zu `undefined` auf, esbuild bricht hart ab („No
  matching export"). Ein falsch gezogener Import läuft deshalb durch
  `npm test` grün und fällt erst beim Bundle-Bau. Nach neuen
  Renderer-Modulen und Import-Umbauten `npm run build:renderer` laufen
  lassen und die Ausgabe **ungekürzt** lesen; Import-Quellen vorab am
  Export prüfen statt aus dem Gedächtnis schreiben.
- **Editor-Selektoren mit `.pane-source` qualifizieren.** Das
  Notiz-Panel legt immer eine zweite, unsichtbare CodeMirror-Instanz an,
  im DOM **vor** dem Haupt-Editor. Generische `.cm-*`-Selektoren treffen
  dann die Notiz-Instanz (scrollt nie, `scrollTop` bleibt 0) oder
  brechen im Playwright-Strict-Mode an zwei Treffern. Muster:
  `SEL.editorContent0`. Der App-Code ist nicht betroffen, er arbeitet
  auf der konkreten EditorView.
- **Menü-Inspektion über einen setMenu-Interceptor.**
  `Menu.getApplicationMenu()` ist leer, weil Menüs pro Fenster über
  `win.setMenu(...)` gesetzt werden (Muster in
  `test/e2e/funktionen/arbeitsbereiche.spec.js`). Dazu: IPC-Aufrufe, die
  das eigene Fenster schließen, fire-and-forget testen, weil das Fenster
  vor der Antwort schließt und ein `await` hängt; `menu:*`-Ereignisse an
  frisch erzeugte Fenster gepollt senden, weil die Listener sich erst am
  Ende des asynchronen Renderer-`init()` registrieren.
- **Nach dem Anwenden von Einstellungen auf den Dirty-Reset warten.**
  Der Klick auf `#btn-settings-apply` startet eine asynchrone Kette
  (Apply-Hooks, Persistenz, Events), auf die Playwright nicht wartet.
  Oberflächen, die ihren Datenstand einmalig beim Öffnen bauen (etwa die
  Kommando-Palette), zeigen bei sofortigem Öffnen den alten Stand; der
  Fehler ist zeitabhängig und isoliert schwer reproduzierbar.
  Warte-Anker:
  `await expect(page.locator('#btn-settings-apply')).toBeDisabled()`.
- **Specs mit Ansicht-Toggles schließen erzwungen.** Die
  Editor-Ansicht-Toggles (Gliederung, Zeilennummern, Zeilenumbruch)
  schreiben beim Umschalten ins Frontmatter der aktiven Datei und machen
  sie änderungsbedürftig. Specs, die sie auch indirekt auslösen (über
  platzierte Kommando-Buttons oder Makros), beenden mit
  `closeApp(app, userData, { force: true })`, sonst hängt der Lauf am
  Speichern-Dialog.
- **Neuer Reiter startet im Bearbeiten-Modus.** Eine geöffnete Datei
  steht im Lese-Modus, ein frisch angelegter Reiter dagegen bereits im
  Bearbeiten-Modus. Ein reflexhafter Klick auf den Modus-Umschalter
  macht den neuen Reiter read-only, und die folgenden Tipp-Schritte
  laufen ins Leere.
- **`expect.poll` braucht einen async-Callback, sobald er liest.** Wer
  im Callback eine Eigenschaft des Ergebnisses einer async-Funktion
  liest, muss `await`en: `(f()).length` auf einem Promise ist
  `undefined`, die Bedingung wird nie wahr, und der Fall läuft
  kommentarlos in den Timeout.

## Konsolen-Fehler scheitern lassen

Jeder Konsolen-Eintrag vom Typ `error` und jede unbehandelte Ausnahme des Renderers (`pageerror`) lässt den betroffenen End-zu-End-Fall scheitern. Die Beobachtung sitzt zentral in [helpers/app.js](e2e/helpers/app.js) und braucht in der einzelnen Spec **kein Zutun**: `launchApp` hängt den Zuhörer an das `window`-Ereignis der Anwendung, `closeApp` wertet aus.

Drei Eigenschaften, die beim Ändern zu erhalten sind:

- **Der Zuhörer steht vor `firstWindow()`.** Wird er erst danach registriert, entgehen ihm sämtliche Meldungen der Start-Phase — also der Phase, in der Initialisierungs-Fehler entstehen. Genau das war der Zustand bis 4T-000901: Ein während des Starts gemeldeter Fehler ließ den damaligen Smoke-Fall grün.
- **Warnungen bleiben außen vor.** Nur `error`. Das Rauschen der Warnungen würde den Wächter entwerten.
- **Die Auswertung verdeckt keinen echten Fehlschlag.** Ist der Fall bereits aus eigenem Grund rot, wird die Konsolen-Meldung nur als Anmerkung angehängt statt geworfen; ein Wurf aus dem `finally`-Block hätte sonst die ursprüngliche Diagnose überschrieben.

**Geduldete Meldungen** stehen in [konsolen-ausnahmen.json](konsolen-ausnahmen.json), je Eintrag mit Teilstring, Grund und Datum. Ein Eintrag entsteht nur, wenn der Fall die Meldung **absichtlich** erzeugt (etwa ein Sicherheits-Fall, der einen Pfad bewusst nicht auflöst) oder sie von außen kommt; ein echter Fehler der Anwendung wird behoben, nicht geduldet. Das Feld `spec` bindet den Eintrag an eine Datei und ist der Regelfall: Ohne diese Bindung gölte eine Ausnahme wie `ERR_FILE_NOT_FOUND` projektweit und verdeckte gleichartige Meldungen anderswo.

## Rote Läufe einordnen

**Teststufen, E2E-Budget und Defekt-Klassen** (Kurzfassung; kanonisch im Konzept Test-Strategie und Qualitätssicherung): Die Prüfung folgt vier Stufen — Funktionstest je Task, Integrationstest je Task (Ä-Ausschnitt plus benannte Wechselwirkungen), Epic-Abschluss-Test als kumulierter Ausschnitt, Release-Abnahme; Eintritts-Kriterium jeder Stufe ist die grüne darunter. Der E2E-Voll-Lauf ist ausschließlich die Release-Abnahme und läuft **genau einmal je Release**; eine Wiederholung braucht die dokumentierte Freigabe des Product Owners, und beim zweiten unerwarteten Befund am Abnahme-Gate gilt Halt und Entscheidungsvorlage statt eines weiteren Laufs. Der Gate-Weg sagt das selbst: `node scripts/gate-lauf.js e2e` warnt seit dem 2026-09-03 (das Gate `e2e-programmdatei` seit dem 2026-12-17) vor einem Voll-Lauf außerhalb einer belegten Release-Sperre und bricht bewusst nicht ab, weil eine freigegebene Wiederholung legitim ist. Ein roter Fall ist zunächst ein unklassifizierter Befund: erst die Diagnose-Leiter unten, dann die Einstufung als **Produktfehler** (blockiert die Abnahme; Fix plus Regressionstest, Nachweis über gezielte Specs plus Smoke), **Testfehler** (Test-Fix als Vorgang im Test-Pflege-Gefäß) oder **Flake** (isoliert grün; Eintrag in die Quarantäne-Liste [flake-quarantäne.json](flake-quarantäne.json), blockiert keine Abnahme und löst keinen Voll-Lauf aus). **Ein Eintrag trägt die Pflichtfelder `spec`, `fall`, `datum` und `status`; das Feld `status` nimmt genau einen von drei Werten: `beobachtet`, `befoerdert` (dann mit dem Testfehler-Vorgang im Feld `vorgang`) oder `behoben`.** Prosa zum Sonderfall — die Bedingung einer späteren Beförderung, eine offene Umgebungs-Frage — steht im Feld `vermerk`, nie im Status: Maschinell gelesen wird allein der Status, und drei Sätze an seiner Stelle haben die Qualitäts-Kennzahl vom 2026-08-19 bis zum 2026-09-03 um zwei beobachtete Einträge zu niedrig gemeldet. Der Wächter `test/unit/flake-quarantaene.test.js` hält Wertebereich und Pflichtfelder fest, und die Qualitäts-Zählung meldet Wiederholungen je **Fall-Kennung** (das Kürzel vor dem Trenner, nicht der ganze Fall-Text), damit derselbe Fall in zwei Schreibweisen nicht als zwei Fälle durchgeht. Aus der Quarantäne-Liste wird wiederholt Auffälliges zum Testfehler-Vorgang befördert und lange Unauffälliges gestrichen; **angesehen wird sie als Schritt 6 der Sammeltask-Checkliste** (Release-Strecke, gemeinsam mit dem Fehlerklassen-Register), nicht nach einer Regel an dieser Stelle. **Bevor ein Prüffall zum dritten Mal mit demselben Bild als Last-Fall eingeordnet wird (als Flake unter Last; gezählt je Fall-Kennung über die Einträge der Liste), steht seit dem 2026-11-26 eine Lese-Runde am Programm-Code** des geprüften Ablaufs mit der Frage, ob das Programm den gesehenen Zustand erzeugen kann; ihr Ergebnis steht im jüngsten Eintrag des Falls im Feld `vermerk`, beginnend mit «Lese-Runde» und dem Datum, und entscheidet zwischen Produktfehler, Testfehler und Last-Fall (Konzept, Kapitel 6).

- **Den Beleg sichern, bevor wiederholt wird** (4T-000934, Vorfall vom
  2026-08-08). Die Ausgabe eines Gate-Laufs wird **ungefiltert** gelesen; wo
  eine Filterung bequem ist, wird die volle Ausgabe zusätzlich in eine Datei
  geleitet (`… > lauf.log 2>&1`, danach hineinsehen). Nach einem roten Lauf
  wird der Beleg gesichert, **bevor** ein Wiederholungslauf startet: Jeder
  Folgelauf überschreibt den Maschinen-Bericht unter `test-berichte/`, und
  danach ist weder der betroffene Fall noch sein Fehlerbild feststellbar. Ein
  roter Lauf ohne Beleg ist **kein Flake**, sondern ein verlorener Befund; er
  wird als solcher benannt statt stillschweigend als Flake behandelt, denn ein
  Quarantäne-Eintrag ohne benennbaren Fall ist wertlos. Anlass war genau
  dieser Ablauf: gefilterte Ausgabe, blinder Wiederholungslauf, überschriebener
  Bericht, Ursache endgültig weg. Diese Sorgfalt nimmt `scripts/gate-lauf.js`
  ab (siehe „Belege roter Gate-Läufe" unten), und zwar nicht mehr nur der
  Merge-Queue: Ein einzelner Lauf geht seit 4T-001087 über seinen
  Kommandozeilen-Zugang `node scripts/gate-lauf.js <gate>` (oder `alle` für die
  volle Liste), der dasselbe Kommando fährt wie das gleichnamige Gate der
  Integration, dessen Rückgabewert unverändert weiterreicht und den Beleg
  ebenso ablegt. Seit dem 2026-08-20 ist dieser Zugang **Pflicht** für jeden
  Lauf, dessen Ergebnis ein Befund sein kann — Suite-, Bau- und
  Abnahme-Läufe, deren Ausgang berichtet wird oder eine Entscheidung trägt;
  hand-gepipete `npm test`/`vitest`/`playwright`-Aufrufe entfallen dort, weil
  jede Pipe eine Kürzung und damit einen Beleg-Verlust riskiert (Anlass:
  BS-06-Beleg-Verlust vom 2026-08-19 durch `tail -40` **trotz** bestehender
  Beleg-Pflicht — der Weg existierte, die Pflicht fehlte). Eine gekürzte
  Betrachtung der Ausgabe ist zulässig, **nachdem** der ungekürzte Beleg
  liegt; genau das garantiert der Zugang. Frei bleibt die schnelle
  Entwicklungs-Iteration an einzelnen Prüfdateien, solange ihr Ausgang nicht
  berichtet wird. **Vor dem Commit einer neuen oder geänderten Prüfdatei der
  Einzel-Prüfungen** läuft `node scripts/pruefdatei-fahren.js <Prüfdatei>` (seit
  dem 2026-12-25, `4T-003360`): Es fährt sie wie die Integration, mit der
  Umgebung der Queue, mit echter und mit verschobener Uhr und bei Editor-Bezug
  mit erschöpftem Zerlege-Budget. Der bloße Aufruf `npx vitest run <Prüfdatei>`
  trägt nichts davon; seit dem 2026-11-15 war wiederholt eine Prüfdatei damit grün
  und erst im Integrations-Lauf rot. Eine Abweichung bleibt: Wie jeder lokale Lauf
  des Gate-Wegs trägt der Aufruf die Marke der nicht erzeugten Überblicke. Das
  Werkzeug nimmt nur vorhandene Dateien unter `test/unit/` an und sichert keinen
  Beleg. Unter Windows läuft die Iteration an einer
  Ablauf-Prüfdatei nie am Bildschirm des Rechners, sondern auf dem
  abgeschirmten Weg der Tafel im Abschnitt
  [«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt).

  **Seit dem 2026-08-30 ist die Pflicht maschinell gedeckt** (4T-001191): Der
  Pflicht-Zugang ist nicht mehr die vorgeschriebene, sondern die **einzige**
  Möglichkeit, einen Voll-Lauf zu starten. Beide Test-Konfigurationen rufen
  `scripts/gate-zugang.js` als `globalSetup`; es weist einen Voll-Lauf ohne die
  Zugangs-Marke ab. Für einen Voll-Lauf setzt sie allein `gate-lauf.js` — und damit
  beide Pflicht-Zugänge, weil die Merge-Queue ihre Gates aus demselben Modul bezieht;
  `pruefdatei-fahren.js` setzt sie nur für einzelne, vorhandene Prüfdateien.
  `npm test` und `npx vitest run` enden dadurch mit einer Meldung statt mit
  einem Lauf, `npx playwright test` ebenso. **Die Grenze zur freien Iteration
  liegt am Argument** (Entscheidung des Product Owners vom 2026-08-29): Ein
  Aufruf mit konkretem Datei- oder Muster-Argument ist Iteration und läuft
  unverändert durch, ein Aufruf ohne solches Argument ist ein Voll-Lauf und
  verlangt den Zugang. Anlass war die Zählung der Klasse L3, die nach dem
  Maßnahme-Datum vier Wiederholungen auswies: Die Ursache war nicht die
  fehlende Regel, sondern die fehlende Deckung. **Warum die Sperre in der
  Test-Konfiguration sitzt und nicht in `package.json`:** Diese Datei gehört
  zur Release-Isolation und wäre außerhalb einer Release-Strecke nicht
  integrierbar; der Product Owner hat am 2026-08-30 deshalb den Ort verlegt,
  nicht das Prinzip. Der gewählte Ort deckt zudem mehr, weil auch der direkte
  Aufruf des Test-Programms an ihm vorbei müsste.

- **Der Rückgabewert gehört dem Werkzeug, nicht der Kommandozeile** (4T-001178,
  Vorfall vom 2026-08-24; seit 4T-001165 für **beide** Pflicht-Zugänge). Der
  Zugang reicht den Rückgabewert unverfälscht weiter, aber nur bis zum Rand
  seines eigenen Prozesses. Wer ihn in eine Shell-Kette hängt, deren letztes
  Glied den Status bestimmt, bekommt den Wert dieses letzten Glieds: `node
  scripts/gate-lauf.js e2e > lauf.log 2>&1; echo "EXITCODE: $?"` meldet 0,
  während das Gate 1 lieferte und sich selbst korrekt als rot gemeldet hat. Ein
  roter Abnahme-Lauf wird so als grün berichtet, und auffallen kann es nur noch
  beim Lesen der Kennzahlen im Bericht. Für eine Pipe gilt dasselbe, und dort
  kommt der Beleg-Verlust hinzu. **Ein Aufruf eines Pflicht-Zugangs steht
  deshalb allein**, besonders im Hintergrund, wo allein der Prozess-Status
  zurückkommt; die Ausgabe wird danach gelesen und nicht im selben Kommando
  quittiert. Anlass war die dritte Wiederholung der Klasse L3 binnen eines
  Tages, diesmal an der Verkettung statt an der Pipe: Die Maßnahme 4T-001116
  deckte den Beleg, nicht den Rückgabewert.

  **Die Regel gilt für alle Pflicht-Zugänge, nicht nur für den Gate-Zugang**
  (seit dem 2026-08-29, Entscheidung des Product Owners in 4T-001165). Die
  Grenze verläuft nicht am Gate-Zugang, sondern an drei Eigenschaften: Der
  Rückgabewert trägt ein Urteil, ein Abbruch hinterlässt einen halben Zustand,
  oder das Kommando stellt ein Erzeugnis her, das danach geprüft oder
  weitergegeben wird. Ein verdeckter Fehlschlag lässt im dritten Fall das alte
  Erzeugnis liegen, und alles danach geschieht an ihm (seit dem 2026-09-30):

  | Werkzeug | Sein Rückgabewert sagt |
  |---|---|
  | `node scripts/gate-lauf.js <gate>` | ob das Gate grün war |
  | `node scripts/merge-queue.js <branch>` | ob integriert wurde |
  | `node scripts/release-vorbereitung.js`, `node scripts/release-auslieferung.js` | ob die Strecke durchlief; eine Pipe bricht sie per SIGPIPE mitten im Zustandswechsel ab |
  | `node scripts/build-renderer.js`, `build-app.js`, `build-linux-docker.js`, `build-icon.js` | ob das Erzeugnis neu gebaut ist |
  | `npm run build` und `npm run build:renderer`, `:installer`, `:portable`, `:pruefstand`, `:linux`, `:icon` | ob das Erzeugnis neu gebaut ist |
  | `node scripts/build-web.js`, `npm run web:build` | ob die Produkt-Webseite neu gebaut ist |

  Ein Bau hat kein eigenes Gate im Gate-Weg; sein freier Weg ist der Allein-Lauf
  oder die Datei-Umleitung `> bau.log 2>&1`. Ein ad hoc geschriebenes
  Bündel-Kommando erreicht die Liste nicht; für es gilt die Frische-Prüfung vor
  der Weitergabe in den
  Entwicklungsrichtlinien,
  Abschnitt 11.

  Anlass war der vierte Vorfall der Klasse L3 am 2026-08-29, der erste an der
  Queue: Ein Wiederhol-Skript rief `node scripts/merge-queue.js <zweig> | grep
  -vE …` **innerhalb einer if-Bedingung** auf, bekam den erfolgreichen
  Rückgabewert von `grep` und meldete «ERFOLG», während in derselben Ausgabe
  «FEHLGESCHLAGEN — Queue belegt» stand.

  **Zwei Maßnahmen decken die Regel seither maschinell** (4T-001165), und sie
  ersetzen einander nicht:

  1. **Die Frühwarnung weist die Pipe ab.** `scripts/mandat-fruehwarnung.js`
     stoppt jedes Shell-Kommando, in dem einem der Pflicht-Zugänge eine
     Pipe folgt — auch innerhalb einer `if`-Bedingung, weil genau das die Form
     des Vorfalls war. Bewusst eng: Andere Kommandos mit Pipe bleiben
     unberührt, und die **Datei-Umleitung bleibt frei**, weil sie den
     Rückgabewert erhält.
  2. **Der Lauf schließt mit seinem Urteil ab.** Die **letzte** Zeile beider
     Werkzeuge lautet `<werkzeug>: ERGEBNIS GRUEN|ROT — … (Rueckgabewert <n>).`
     und steht hinter dem Beleg-Pfad bzw. hinter dem Start-Hinweis des nächsten
     Vorgangs. Sie kommt auch im grünen Fall, denn eine Zeile, die nur bei
     Fehlern käme, wäre bei ihrem Fehlen nicht von einem Abbruch zu
     unterscheiden. Der Rückgabewert bleibt unverändert; die Zeile nennt ihn.

  Damit überlebt das Urteil jede Kürzung, die das Ende erhält: `… > lauf.log
  2>&1`, danach die letzte Zeile lesen, ist der vollständige Weg.

- **«Uhr-Absturz» ist kein Befund der Prüfung** (seit dem 2026-12-21). Unter
  Windows bricht Node gelegentlich mit der libuv-Zusicherung `Assertion failed:
  new_time >= loop->time` ab (Rückgabewert 3221226505). Das
  Werkzeug hat dann nichts geprüft. `scripts/clock-crash.js` erkennt den Fall
  nur an einer Zeile der Fehler-Ausgabe, die mit dieser Meldung beginnt, und
  nur bei Rückgabewert ungleich 0. Ein roter Gate-Lauf mit dieser Zeile heißt
  `Gate "<name>" rot (Uhr-Absturz)`; er bleibt rot und wird nicht wiederholt,
  denn ein Prüflauf ist zu lang und zu nah am Befund, um ihn still zu
  wiederholen. Er wird neu gestartet und nicht als Flake eingetragen. Die
  Schritte, die beim zweiten Mal dasselbe Ergebnis haben (Erzeugung und
  Prüfung der Überblicke in der Merge-Queue, die Mess-Läufe des
  Zuordnungs-Wächters), laufen nach einem Uhr-Absturz genau einmal neu;
  Schritte mit Wirkung nach außen (Push, Schreiben am Ablage-Ort) melden ihn
  nur. In den Git-Hooks erkennt ihn seit dem 2026-12-22 der Shell-Baustein
  `.githooks/uhr-absturz.sh`: Der pre-commit-Hook wiederholt eine sperrende
  Prüfung nach einem Uhr-Absturz genau einmal. Stirbt sie auch beim zweiten
  Mal so, weist er mit «Uhr-Absturz von <Werkzeug> auch bei der Wiederholung»
  ab; das ist kein Befund, und ein neuer Commit-Versuch genügt. Die
  Hinweis-Schritte des pre-commit-Hooks und die Werkzeuge der Hooks, die am
  Ablage-Ort schreiben, melden ihn nur. Jeder Fall steht mit
  Zeitpunkt in UTC, Rechner, Werkzeug und Ausgang in
  `em4me-uhr-abstuerze.log` im gemeinsamen Git-Ordner des Clones, danach die
  Kern-Messung des Rechners aus `scripts/kern-uhren.ps1`.

- **Belege roter Gate-Läufe** (4T-000934, seit 4T-001087 auch für den Einzel-Lauf).
  Bricht ein Gate ab, gleich ob in der Merge-Queue oder über den
  Kommandozeilen-Zugang,
  legt `scripts/gate-lauf.js` den Beleg selbsttätig unter
  `test-berichte/rot/<Zeitstempel>-<branch>-<gate>.*` ab und die
  Fehlermeldung nennt den Pfad: die **volle** Konsolen-Ausgabe als `.log`
  (die Meldung selbst bleibt auf die letzten 25 Zeilen gekürzt) und beim
  Testsuite-Gate zusätzlich die Kopie von `test-berichte/unit.json`. Ein
  grüner Lauf sichert nichts, und ein Fehlschlag der Sicherung verdrängt nie
  die Meldung des eigentlichen Fehlschlags.

  **Aufbewahrung je Lauf** (seit 4T-002262). Die Grenze zählt **Läufe**, nicht
  Einträge: Ein Lauf ist die Gruppe aller Einträge mit demselben
  Zeitstempel-Präfix, ein roter Unit-Lauf hinterlässt zwei (`.log`, `.json`),
  ein roter Ablauf-Lauf drei (dazu `…-artefakte`). Liegen bleiben die jüngsten
  zehn Läufe, und ein Lauf wird nur ganz entfernt, nie zur Hälfte. Ein Lauf,
  dessen Zeitstempel jünger als 24 Stunden ist, wird **nie** entfernt, auch
  wenn dadurch mehr als zehn Läufe liegen; so überleben die Belege einer
  Release-Strecke bis zu ihrem Nachzügler. Ein Eintrag ohne lesbaren
  Zeitstempel zählt als alt. Entfernt die Grenze einen Lauf, nennt die
  Meldezeile ihn: `…; entfernt wegen der Aufbewahrungs-Grenze:
  <Zeitstempel-Präfixe>`. Ohne Entfernung bleibt die Zeile, wie sie war.
  Anlass: Bis zum 2026-10-14 zählte die Grenze Einträge, und am 2026-10-11
  verschwanden zwei zitierte Belege derselben Release-Strecke noch am Tag
  ihrer Entstehung, still. Der Preis der Frist ist Platz an Tagen mit vielen
  roten Läufen, je Unit-Lauf rund 5,6 MB, je Ablauf-Lauf rund 2,5 MB.

  **Für E2E-Läufe gilt das seit 4T-001099 ebenso, aber nur über den Zugang:**
  `node scripts/gate-lauf.js e2e` sichert im roten Fall zusätzlich den Bericht
  `test-berichte/e2e.json` **und die Artefakte** aus `test-results/`, also
  Traces und Bildschirmfotos, als Ordner `…-artefakte`. Das ist nötig, weil
  Playwright `test-results/` **zu Beginn jedes Laufs leert**: Ohne die Kopie
  ist der Trace eines roten Falls beim nächsten Lauf weg, und genau das ist am
  2026-08-19 passiert, als der Beleg für 4T-001086 gebraucht wurde. Wer E2E
  direkt über `npm run test:e2e` fährt, bekommt die Sicherung nicht — für die
  Release-Abnahme ist deshalb der Zugang der vorgesehene Aufruf. Das gilt auch
  in der virtuellen Maschine: Dort fällt derselbe Zugang, und der Rückweg
  bringt Bericht und Belege des Laufs in den Arbeitsbaum; der Diagnose-Weg
  `--nur` sichert sie wie beim Container nicht. Die Queue fährt weiterhin
  **kein** E2E-Gate, und `alle` schließt es nicht ein.

- **Null fehlgeschlagene Tests, trotzdem rot: zuerst den Rechner ansehen.**
  Meldet ein Lauf eine rote Suite, während der Bericht `numFailedTests: 0`
  ausweist, ist kein Test gefallen, sondern ein Hook ins Zeitlimit gelaufen,
  fast immer ein `afterAll`, das Wegwerf-Verzeichnisse löscht. Dafür gibt es
  genau zwei Ursachen, und sie sehen gleich aus:
  1. **Fremdlast auf dem Rechner.** Ein zweiter Suite- oder Bau-Lauf, auch aus
     einem anderen Clone. Prüfen mit `node scripts/rechner-last.js`: Es gibt
     immer genau eine von drei Antworten aus, fremde Läufe samt Clone und
     Prozess-Kennung mit Rückgabewert 2, «keine fremden Suite- oder Bau-Läufe»
     oder «nicht ermittelbar» mit Rückgabewert 0; Bau-Läufe, der eigene Clone
     und die Wrapper-Prozesse von `npx` und `npm` sind dabei schon berücksichtigt.
     Schweigen ist nie eine Antwort. Ein Windows-Ablauf-Lauf in der virtuellen
     Maschine ist Last desselben Rechners, obwohl am Rechner keiner seiner
     Prüfprozesse sichtbar ist; die Erkennung liest deshalb zusätzlich die
     Belegungs-Marke `%ProgramData%\em4me-pruefstand\belegt.json`, zählt einen
     laufenden Lauf in der Maschine als Suite-Lauf und ordnet ihn über das Feld
     `arbeitsbereich` der Marke dem eigenen oder einem fremden Arbeitsbereich
     zu. Ebenso ist ein Linux-Ablauf-Lauf im Container
     (`node scripts/test-linux-docker.js`) Last desselben Rechners; die
     Erkennung fragt dafür die laufenden Container mit dem Kennzeichen
     `em4me.lauf=linux-ablauf` ab, ordnet sie über das Kennzeichen
     `em4me.arbeitsbereich` zu und meldet bei nicht antwortendem Docker nichts
     dazu. Für den Blick auf alle Node-Prozesse bleibt
     als Ergänzung
     `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'vitest|playwright' }`;
     die Ausgabe nennt über `CommandLine` auch den Clone. Ist ein fremder Lauf
     aktiv: **warten, nicht wiederholen.** Ein zweiter Lauf unter derselben Last
     scheitert genauso und kostet die Zeit ein zweites Mal. Die Regel dazu steht
     in den Entwicklungsrichtlinien,
     Abschnitt 11.
  2. **Gewachsene eigene Aufräum-Last.** Die Test-Datei hat Fälle bekommen, die
     je eine eigene Wegwerf-Umgebung bauen; dann reicht das voreingestellte
     Zeitlimit nicht mehr, und der Hook braucht ein eigenes (Muster
     `hookTimeout: AUFRAEUM_ZEITLIMIT` in `merge-queue.test.js` und
     `web-inhalte.test.js`; ein Haken, der selbst baut, trägt das Bau-Limit,
     Muster `BAU_ZEITLIMIT` am `beforeAll` des gemeinsamen Baus in
     `web-inhalte.test.js`). Erkennbar daran, dass der Fehlschlag auch ohne
     Fremdlast auftritt. Gleichwertig und vorzuziehen, wo das Löschen selbst
     der teure Teil ist: das Aufräumen aus dem Haken nehmen und in einem
     abgekoppelten Prozess fahren, der auch die Reste früherer Läufe mit
     derselben Vorsilbe nach einem Tag mitnimmt (Muster `web-llms.test.js`).

  In **keinem** der beiden Fälle gehört der Lauf in die Flake-Quarantäne: Kein
  Test flackert, sondern eine Rahmenbedingung fehlt. Belegt am 2026-08-07 mit
  beiden Ursachen am selben Tag.

- **Ein reiner Last-Fall wird ohne Änderung geschlossen** (4T-002181,
  Entscheidung des Product Owners vom 2026-10-25). Läuft ein Fall der
  Quarantäne-Liste allein unter gemessener Fremdlast in sein Zeitlimit, ohne
  eine Erwartung zu verletzen, wird er nicht angefasst, sondern mit Status
  `behoben` geschlossen; der Vermerk nennt den Last-Fall und verweist auf die
  Fremdlast-Messung (`node scripts/rechner-last.js`). Vorausgesetzt ist, dass
  die Prüfdatei dort, wo sie Prozesse startet, ein Erzeugnis baut oder den
  Bestand liest, ihr benanntes Zeitlimit aus [zeitlimits.js](zeitlimits.js)
  trägt; fehlt es, bekommt sie es zuerst. Ein Nachweis-Lauf entfällt, weil
  nichts geändert ist. Tritt derselbe Fall ohne gemessene Fremdlast erneut
  auf, eröffnet das einen neuen Eintrag, und dann ist der Fall selbst
  anzusehen statt der Rechner. Angewandt am 2026-10-25 auf 26 Fälle, deren
  Einträge Voll-Sicherung, Synchronisations-Dienst, fremde Suiten oder
  parallele Agenten als Last nennen.

- **Erst isoliert nachprüfen, dann bewerten.** Einzelne Fehlschläge der
  E2E-Voll-Suite sind häufig Last-Flakiness der parallelen Ausführung.
  Diagnose-Leiter: (a) die ganze Spec-Datei erneut fahren, (b) den
  Einzeltest über `<spec>:<zeile>`. Isoliert grün heißt Flakiness und
  kein Befund; manche Specs sind auf Datei-Ebene flaky und als
  Einzeltest stabil grün.
- **Isoliert rot heißt nicht automatisch Regression.** Bestands-Tests,
  die das alte, schwächere Verhalten prüfen, brechen nach einer
  Verschärfung legitim; dann wird der Test auf das neue Verhalten
  gehoben. Ob ein Fehlschlag vorbestehend ist, klärt die Gegenprobe
  gegen den Vorgänger-Stand: die eigenen geänderten Quellen per
  `git checkout <baseline> -- <dateien>` zurücksetzen,
  `npm run build:renderer`, den Einzeltest erneut fahren, danach
  `git checkout HEAD -- <dateien>` und neu bauen. Ein Worktree als
  Baseline scheitert unter Windows an der Modul-Auflösung des Bundlers;
  der In-Place-Revert ist der zuverlässige Weg.
- **Die Datei-Parallelität der Unit-Suite nicht hochsetzen.**
  `vitest.config.mjs` begrenzt sie bewusst (`maxWorkers: 4`,
  `minWorkers: 1`). Ohne Limit startet Vitest CPU-viele Fork-Worker; die
  entstehende CPU- und I/O-Last ließ den I/O-intensiven
  Backlinks-Cap-Test sein Zeitbudget reißen und schwere jsdom-Dateien am
  Worker-Start scheitern, bei zugleich längerer Gesamtlaufzeit. Bei
  Flakiness eher niedriger prüfen. Diagnose: einzelne Dateien mit
  `npx vitest run <datei>`, die Suite seriell mit
  `npx vitest run --no-file-parallelism`.
- **Die teuren Bau-Fälle laufen als eigene Gruppe nach allen anderen, seriell**
  (seit dem 2026-09-03, Weg B der Entscheidung des Product Owners). Ein
  absolutes Zeitlimit skaliert nicht mit einer wachsenden Suite: Jede neue
  Prüfdatei erhöht die Last für alle übrigen, und ein Bau-Fall, der isoliert
  weit unter seiner Grenze liegt, riss sie im Voll-Lauf durch Verdrängung —
  sieben Vorfälle seit dem 2026-07-25, jeder einzeln durch Anheben behandelt,
  zuletzt am 2026-08-30 ausgelöst durch zwei neue Prüfdateien mit zusammen
  217 ms Rechenzeit (Fehlerklasse L8). `vitest.config.mjs` führt deshalb
  zwei Projekte mit Gruppen-Reihenfolge: `leicht` (alle übrigen Dateien,
  parallel wie bisher) und `bau` (die Liste `TEURE_BAU_DATEIEN`, seriell,
  nach dem ersten Projekt). Die absoluten Grenzen aus `test/zeitlimits.js`
  bleiben unverändert scharf; sie messen jetzt wieder den Fall und nicht die
  Nachbarn. Wer einen Fall mit `BAU_ZEITLIMIT` oder `VOLLBAU_ZEITLIMIT`
  anlegt, trägt seine Datei in die Liste ein — der Wächter in
  `test/unit/test-zeitlimits.test.js` hält beide Seiten gegeneinander. Der
  Rückfall, falls die Mehrlaufzeit einmal ein Viertel übersteigt, ist Weg D
  (Nebenläufigkeit deckeln); gemessen am 2026-09-03 auf SC-027.
- **Den Rückgabewert eines Gate-Laufs nicht durch eine Pipe schicken.**
  Begründung und Vorgehen stehen in den
  Entwicklungsrichtlinien,
  Abschnitt „Arbeits-Umgebung: bekannte Fallen".

## Mutationsprobe: trägt der Prüffall, was er behauptet?

Ein grüner Prüffall beweist nicht, dass er seinen Gegenstand misst — er kann
auch an ihm vorbeigehen. Die **Mutationsprobe** beantwortet das: Der geprüfte
Code wird gezielt verschlechtert, und der Fall muss fallen. Bleibt er grün,
prüft er etwas anderes als angenommen.

Sie ist im Projekt gelebte Praxis (`journal-perioden.test.js`,
`journal-nav-einordnung.test.js`, `versions-texte-umlaute.test.js`) und lohnt
überall dort, wo ein Fall eine **Regel** absichert statt eines Ergebnisses. Zwei
belegte Funde: Ein Prüffall über 14 Monate blieb grün, als die Kalender-Rechnung
durch eine Division ersetzt wurde (der Fehler häuft sich an und kippt erst ab 34
Monaten, `4T-001489`); und ein Adress-Schutz ließ sich zu weit fassen, ohne dass
ein Fall es merkte, bis die Gegenprobe dazukam (`4T-001529`).

**Wo die Probe eine Falle hat:** Sie verändert eine Quelldatei auf Zeit. Bricht
das Werkzeug dazwischen ab, bleibt die Mutation stehen — und ein zweiter Lauf
liest sie als Original ein. Am 2026-09-07 hat das in `4T-001530` die Erweiterung
eines Moduls gekostet, weil der Rückweg dann über `git checkout --` führte und
der auf den **Commit-Stand** zurücksetzt, nicht auf den Stand vor der Mutation.
Daraus zwei Regeln:

- **Die Wiederherstellung gehört in ein `finally`,** nicht ans Ende des Laufs.
- **Vor der Probe committen** oder den Stand ausserhalb des Repositoriums
  sichern. `git checkout --` ist kein Rückweg für uncommittete Arbeit, sondern
  ein Werkzeug, das sie verwirft.

**Wo die Rot-Probe eines Wächters ihren Gegenstand herbekommt:** nicht aus einer
Wegwerf-Datei im Repositorium. Eine solche Datei liegt oft außerhalb des
Schreibbereichs der Sitzung, und die Mandats-Frühwarnung stoppt sie dann zu
Recht; innerhalb des Bereichs bleibt sie leicht liegen und reist mit dem
nächsten Commit. Das Mandat wird für diesen Fall nicht gelockert, weil es drei
gleichwertige Wege gibt, die ohne sie auskommen:

1. **Eingeschleuster Quelltext** über die exportierte Prüf-Funktion des Wächters:
   Der verbotene Inhalt geht als Zeichenkette hinein, die Funktion muss ihn
   melden.
2. **Eine Datei außerhalb des Repositoriums**, im Scratchpad der Sitzung oder
   unter `os.tmpdir()`, aufgeräumt im `finally` beziehungsweise im `afterAll`.
3. **Ein befristeter Eintrag in der Ausnahme-Liste des Wächters**, der den
   Bestand gezielt verschiebt, und dessen Rücknahme vor dem Commit.

Liest ein Wächter fest die Wurzel des Repositoriums, wird die Probe über seine
exportierte Prüf-Funktion mit einspeisbarer Wurzel geführt, die auf ein
Wegwerf-Verzeichnis unter `os.tmpdir()` zeigt. Fehlt diese Naht, ist das ein
Befund am Wächter, nicht ein Anlass, die Probe ins Repositorium zu legen.

## Der Aufbau eines Prüffalls ist nicht sein Gegenstand

Die Mutationsprobe oben fragt, ob ein Fall seinen Gegenstand misst. Dieser
Abschnitt fragt das Gegenstück: ob er ihn im richtigen **Ausgangs-Zustand**
misst. Die Regel dazu lautet:

> **Der Aufbau eines Prüffalls darf nicht den Weg nehmen, den der Fall prüft.**

**Ein Zustand, den der Prüffall in seinem Aufbau herstellt, ist damit nicht
geprüft, sondern vorausgesetzt.** Solange der Aufbau einen anderen Weg nimmt als
die geprüfte Funktion, ist das unschädlich. Nimmt er denselben, prüft der Fall
die Funktion gegen sich selbst — und ist grün, gerade weil sie falsch ist.

**Der belegte Fall** (`4T-001533`, Abnahme von `3E-000175`): Die Vorschau der
Tag-Umbenennung blieb unsichtbar, sobald ein anderer Reiter der Sidebar-Gruppe
vorn stand. Sechs Prüffälle deckten den Bedienweg ab, vier E2E und zwei Unit,
und **keiner** fand es: Alle sechs starteten mit geschlossenem Panel und
schalteten es über dieselbe Funktion ein, die den Reiter dabei aktiviert. Sie
stellten den Zustand her, in dem der Fehler nicht auftritt. Gefunden hat ihn der
Product Owner am gebauten Programm.

**Der Nachbarfall aus derselben Woche** (`4T-001534`) zeigt die andere Hälfte:
Der Regressionstest, der den Fehler künftig bewachen sollte, stellte seine
Ausgangslage mit einem Klick auf den Statusbar-Schalter her — aber ein Schalter
schaltet, er öffnet nicht, und so schloss der Klick das Panel. Der Fall
scheiterte an seiner eigenen Ausgangslage, ohne die Zusicherung je zu erreichen.
Das ist der gutartige Ausgang: Er war rot und fiel am Gate auf. Der erste Fall
war grün.

Drei Handgriffe, die das abdecken:

- **Den Ausgangs-Zustand als Bedingung schreiben, nicht als Nebenwirkung.** Wer
  ihn herstellt, prüft danach, dass er hergestellt ist — Zusicherung im Aufbau,
  nicht Vertrauen in die Handlung. Der Helfer `bedieneBis` (`4T-001555`) ist
  dafür gemacht: bedienen, bis die Wirkung eintritt, statt einmal zu klicken und
  auf sie zu warten.
- **Den Aufbau über einen anderen Weg führen als die Prüfung.** Wo das nicht
  geht, gehört der abweichende Ausgangs-Zustand in einen **eigenen** Fall.
- **Wo ein Bedienweg an einem Bestands-Zustand hängt, reicht der Erst-Start
  nicht.** «Frisch gestartet» ist der Zustand des ersten Tages; der Alltag jedes
  Anwenders sieht anders aus.

Eingeordnet im Fehlerklassen-Register als eigener Untertyp von `L10` (Der
Prüffall stellt den Zustand her, den er prüfen will), getrennt vom benachbarten
Untertyp der erfundenen Gegenstands-Form, dessen Gegenmittel ein anderes ist:
gegen den realen Bestand prüfen statt gegen eine Miniatur.

## Setup-/Teardown-Vorlage für Temp-Verzeichnis-Tests

Windows-robust: Datei-Handles können kurz nach dem Schließen noch
gesperrt sein, deshalb Aufräumen mit Retries und try/catch.

```js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { beforeEach, afterEach } = require('vitest');

let tmpDir;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-test-'));
});

afterEach(() => {
  // Erst Modul-Ressourcen schließen (Watcher etc.), dann aufräumen.
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Letzter Ausweg: Temp-Rest bleibt im OS-Temp liegen; unkritisch.
  }
});
```

## Gates: pre-commit-Hook und Merge-Queue

Die Prüfungen sind auf zwei Ebenen verteilt: schnelle Gates lokal pro
Commit, die Suite einmal zentral vor der Integration. **Wie viel davon
läuft, hängt am geänderten Datei-Bestand** und nicht an der Absicht des
Vorgangs (Abschnitt „Änderungsklassen und Prüf-Ausschnitt").

**Prüfschritt bei der Einführung eines Wächters oder Registrier-Zwangs**
(seit dem 2026-09-03, Ergebnis der L12-Analyse). Ein neuer Zwang wirkt an
jedem Tor, das seinen Gegenstand durchläuft, und der einführende Vorgang
durchläuft selten alle. Zwei von drei Vorfällen der Register-Klasse L12 nach
dem 2026-08-30 stammen aus derselben Einführung, dem Zugangs-Wächter: Der
Quellcode-Export brach ab, weil das neue Modul nicht auf der Positivliste
stand, und die Release-Vorbereitung meldete «unplausibel wenige Fälle», weil
der Wächter eine Auflistung (`vitest list`) für einen Lauf hielt. Deshalb
beantwortet jeder Vorgang, der einen Wächter, einen Registrier-Zwang oder
eine Zugangs-Sperre einführt, vor dem Abschluss die **Tore-Frage** und hält
die Antwort im Lösungs-Kapitel fest: *Welche Tore laufen künftig durch diese
Prüfung, und durchläuft der einführende Vorgang jedes davon?* Die Tore sind
(1) der pre-commit-Hook, (2) der Prüf-Ausschnitt jeder Klasse — die
Zuordnung gemessen, siehe oben —, (3) die Voll-Suite, (4) der Quellcode-Export
samt der exportierten Suite im öffentlichen Repositorium, (5) die
Release-Vorbereitung mit ihren eigenen Aufrufen (Kennzahl, Bau), (6) das
Linux-Gate im Container, (7) die Auslieferung mit ihren Werkzeugen. Ein Tor,
das der Vorgang nicht selbst durchläuft, wird benannt und einmal ausdrücklich
gefahren oder als offen an den nächsten Durchlauf übergeben. Das ist ein
Prosa-Prüfschritt (Register-Klasse L7, als solcher benannt): Welche Tore ein
Zwang berührt, ist Beurteilung; maschinell ist allein die Zuordnungs-Messung.

**Die Aufrufe des Hooks nach Wirkung** (Übersicht; maßgeblich ist die
Hook-Datei `.githooks/pre-commit`, die Einzelheiten je Schritt stehen in den
Absätzen darunter; die Leitdatei nennt im Punkt «Pro Commit» nur die drei
Wirkungs-Arten und verweist hierher). **Sperrend, in dieser Reihenfolge:**
`node scripts/mandat.js --gate` (bewusst zuerst, weil es das billigste Gate
ist und den grundsätzlich falschen Commit abweist, bevor Format und Lint
laufen), `node scripts/lint-erzeugte-sichten.js --gestagt`,
`npm run format:check`, `npm run lint`,
`PM_LINT_SOURCE=index node scripts/lint-pm-dokumente.js`. **Sperrend bei
Befund, nur für gestagte Dateien ihrer Art, in dieser Reihenfolge nach dem
PM-Linter:** `node scripts/zuordnung-pruefen.js`,
`node scripts/lint-e2e-browser-rumpf.js --gestagt`,
`node scripts/budget-gestagt.js`, `node scripts/lint-doku-landkarte.js --gestagt`,
`node scripts/pruefdatei-register.js --gestagt`,
`node scripts/metadaten-block.js --gestagt`; «nicht messbar» sperrt nicht.
**Hinweise ohne Sperr-Wirkung**, im Hook zwischen dem Wächter der erzeugten
Überblicke und dem Format-Check: `node scripts/frische.js --warnung-pm`,
`node scripts/lint-datei-groessen.js --warnung`,
`node scripts/gate-auswahl.js --gestagt --warnung`,
`node scripts/e2e-laufstand.js --gestagt`. Dass dieser Absatz jeden Aufruf
des Hooks nennt, je Gruppe in der Reihenfolge des Hooks, prüft
`node scripts/lint-hook-beschreibung.js`; die Zuordnung zur Gruppe prüft er
nicht.

**Lokal, pro Commit.** Der versionierte Hook unter `.githooks/pre-commit`
führt nacheinander die sperrenden Schritte aus und verweigert den Commit,
sobald einer rot ist: zuerst das Mandats-Gate (`node scripts/mandat.js
--gate`, Zweig-Bindung und Commit-Inhalt gegen das Sitzungs-Mandat,
fail-closed), seit dem 2026-10-10 direkt danach der Wächter gegen gestagte
erzeugte Überblicke (`node scripts/lint-erzeugte-sichten.js --gestagt`: Den
Aufgaben- und den Anforderungs-Überblick erzeugt und committet allein die
Merge-Queue, die mit `EM4ME_QUEUE_LAUF=1` durchgelassen wird; der seltene
Hand-Weg für kuratierte Zellen ist `EM4ME_SICHTEN_HAND=1` und wird mit
Hinweis durchgelassen; seit dem 2026-12-05 gilt der Wächter auch für die
Ablage der Abarbeitung `Projektmanagement/Abarbeitung/` und ihre Daten-Datei
`Projektmanagement/Aufgaben/0 Abarbeitung.json`, die ebenfalls allein die
Queue schreibt, seit dem 2026-12-19 auch für das Register
`Projektmanagement/release-veroeffentlicht.json`; für sie gilt der Hand-Weg nicht), dann `npm run format:check` (Prettier), `npm run lint`
(ESLint) und den PM-Linter. Die Linter-Regeln, die erzeugte Abschnitte der
Überblicke gegen die Objekte halten, prüfen seit demselben Tag nur im
Queue-Lauf oder mit `--sichten`; die Queue fährt sie dort als Pflicht-Schritt
vor den Gates, seit dem 2026-12-05 zusammen mit `node
scripts/abarbeitung-ablage.js --pruefen`. Dahinter laufen sechs Schritte, die nur bei
Befund sperren und allein die gestagten Dateien ihrer Art lesen (ohne
solche Datei kosten sie nichts; «nicht messbar» blockiert bewusst nicht):
seit dem 2026-09-03 die gedrosselte Zuordnungs-Messung der gestagten
Unit-Prüfdateien (`scripts/zuordnung-pruefen.js`, Abschnitt
«Änderungsklassen und Prüf-Ausschnitt»), seit dem 2026-09-21 die
Form-Prüfung der gestagten Ablauf-Prüfdateien (unten) und seit dem
2026-09-08 die Budget-Prüfung der gestagten Dateien mit Zeilen-Budget
(`node scripts/budget-gestagt.js`, aus dem Index; sie bringt den Befund des
Datei-Größen-Wächters an die Stelle, an der er entsteht, statt in den
Queue-Lauf unter gehaltener Release-Sperre; seit dem 2026-11-30 prüft sie
dazu, wenn `CLAUDE.md` oder die Ausnahmeliste gestagt ist, die Obergrenze
der Leitdatei in Bytes, die nur sinken kann, Konzept «Test-Strategie und
Qualitätssicherung», Kapitel 9) und seit dem 2026-10-10 der
Landkarten-Wächter für gestagte **neue** Pflicht-Dateien
(`node scripts/lint-doku-landkarte.js --gestagt`, aus dem Index: Erreicht der
Commit-Stand von `DOKUMENTATION.md` jede neu angelegte Datei der
Pflicht-Bereiche? Anlass war ein Zweig, der zwei Wurzel-Dokumente ohne
Landkarten-Zeile anlegte und das erst nach 18 Minuten voller Gates erfuhr)
und seit dem 2026-12-05 die Register-Prüfung der gestagten Prüfdateien
(`node scripts/pruefdatei-register.js --gestagt`, aus dem Index; ausgelöst
von einer gestagten `.js`-Datei unter `test/` oder einem gestagten Register).
Sie stellt am Commit-Stand die Fragen der beiden Meta-Tests
`aenderungsklassen.test.js` und `quellcode-export-listen.test.js` aus
derselben Regel-Quelle: Steht jede Unit-Prüfdatei in der
Änderungsklassen-Karte, existiert jeder Karten-Eintrag, steht jede gestagte
Prüfdatei, die ein nicht exportiertes Werkzeug lädt oder liest, in den
Test-Ausnahmen des Quellcode-Exports, und nennt
`gate-auswahl-ausschnitte.test.js` jeden Eintrag, den die Karte einer Klasse
mit fester Erwartungs-Liste neu hinzufügt? Anlass waren sieben rote
Integrations-Läufe bis zum 2026-12-04, jedes Mal wegen einer neuen Prüfdatei
ohne Register-Eintrag; die Zuordnungs-Messung fängt den Fall nicht, weil sie
die gelesenen Pfade der Datei prüft und nicht die Datei selbst.
Als letzter Schritt der Kette folgt seit dem 2026-12-05 der Metadaten-Wächter
der gestagten Objekt-Dateien beider Achsen, Aufgaben und Anforderungen
(`node scripts/metadaten-block.js --gestagt`, aus dem Index). Er sperrt bei
jedem seiner Form-Befunde (Rückgabe 1), vor allem bei einer Überschrift
«## Metadaten» mit oder ohne Tabelle, einem der entfallenen
Kopf-Block-Schlüssel `Bereich` oder `Tätigkeit`, einem nicht lesbaren
Kopf-Block oder einem Feld in falscher Listen- oder Wert-Form und einem
verdoppelten Dokument (keine oder mehrere Titel-Überschriften, ein Kapitel
mehrfach). Die Abhilfe steht in der Befund-Zeile des Wächters, die Datei
und Befund nennt und, wo es einen eindeutigen gibt, den Handgriff. Für eine
Tabelle ist das das Welle-Werkzeug mit dem Schalter `--trotz-aenderungen`
(`node scripts/metadaten-welle.js --apply --trotz-aenderungen`); ohne ihn
bricht es bei nicht festgeschriebenen Änderungen, also auch bei einer
gestagten Datei, ohne Schreiben ab. Es stellt den ganzen Bestand im
Arbeitsbaum um, die gestagte Datei ist danach neu zu stagen. Ein verdoppeltes
Dokument behebt es nicht. Rückgabe 2 (nicht prüfbar) sperrt nicht. Für Aufgaben-Dateien meldet
dasselbe schon der PM-Linter davor (Regel C9), der Schritt ist dort die
zweite Linie. Für Anforderungs-Dateien ist er die einzige Sperre am
Commit-Tor, weil der Anforderungs-Linter (Regel C10) nur in der Suite läuft;
eine solche Datei fiel bisher erst im Queue-Lauf auf.
Dazu seit dem 2026-10-10 ein weiterer Hinweis ohne Sperr-Wirkung nach dem
Mandats-Gate und dem Wächter der erzeugten Überblicke, vor dem Format-Check:
`node scripts/gate-auswahl.js --gestagt --warnung`
nennt gestagte Pfade ohne Muster in der Änderungsklassen-Karte, für die die
Queue sonst stumm die vollen Gates führe. Seit dem 2026-12-25 (`4T-003360`)
nennt derselbe Schritt für gestagte Prüfdateien der Einzel-Prüfungen den
Aufruf `node scripts/pruefdatei-fahren.js <Prüfdatei>`. Die vollständige Beschreibung
nach Wirkung steht im Absatz «Die Aufrufe des Hooks nach Wirkung» oben; für
den Wortlaut ist die Hook-Datei maßgeblich. Gemessen am 2026-09-22: rund
25 Sekunden je Commit, rund 29 mit einer neu zu messenden gestagten
Unit-Prüfdatei. Einmalige Aktivierung pro Klon:

```bash
git config core.hooksPath .githooks
```

Format-Check und Lint messen den **gesamten Arbeitsbaum**: unfertige,
noch nicht gestagte Arbeit eines Folge-Tasks blockiert damit auch den
Commit eines fertigen Tasks. Der PM-Linter misst dagegen den
**Git-Index** (`PM_LINT_SOURCE=index node scripts/lint-pm-dokumente.js`),
also den Commit-Stand; jeder einzelne Commit muss deshalb für sich
regelkonform sein.

**Bei einer Zusammenführung** (seit dem 2026-10-11, Nachzug eines Zug- oder
Epic-Zweigs per `git merge` mit `node scripts/zug-nachzug.js`). Ein sauberer
Merge löst keinen Commit-Hook aus und braucht keinen, weil das Hereingeholte
am Integrationsstand geprüft ist; den Sicherungs-Push trägt dann der
versionierte Hook `.githooks/post-merge` über den gemeinsamen Rumpf
`.githooks/sicherungs-push.sh`, den auch `.githooks/post-commit` ruft (bei
`--squash` schweigt er). Hält der Merge an einem Konflikt an und schließt
die Sitzung ihn mit `git commit` ab, läuft der pre-commit-Hook mit allem
gestagt, was hereinkommt. Deshalb prüfen bei liegendem `MERGE_HEAD` das
Mandats-Gate, der Überblick-Wächter, die Zuordnungs-Messung, die
Form-Prüfung der Ablauf-Prüfdateien, die Budget-Prüfung, die Lauf-Spur, der
Landkarten-Wächter, die Register-Prüfung der Prüfdateien, der
Metadaten-Wächter, die Gate-Auswahl und die
Kalendertag-Warnung des PM-Linters nur die Dateien, die sich zugleich vom ersten Elter (gestagt)
und vom hereingeholten Stand unterscheiden, also die eigenen und die
konflikt-aufgelösten; den Datei-Satz liefert ihnen ein gemeinsamer Leser
(`scripts/gestagte-dateien.js`). Die Schnittmenge verhindert, dass ein
älterer eigener Commit außerhalb des heutigen Schreibbereichs den
Konflikt-Merge sperrt; ist `MERGE_HEAD` nicht ermittelbar, gilt der Commit
als gewöhnlicher. Die Frische-Warnung schweigt im Merge-Fall, weil der
Commit selbst der Nachzug ist. Eine selbst geänderte Datei außerhalb des
Schreibbereichs wird weiterhin abgewiesen. Format-Check und Lint messen wie
immer den ganzen Arbeitsbaum, der PM-Linter den Index.

**Zwei nicht blockierende Hinweise laufen nach dem Mandats-Gate und dem
Wächter der erzeugten Überblicke, vor dem Format-Check** (PO-Staffelung vom
2026-08-20, erweitert am 2026-08-26): die Rückstands-Warnung
(`scripts/frische.js --warnung-pm`) und seit 4T-001194 der
Datei-Größen-Hinweis (`scripts/lint-datei-groessen.js --warnung`). Beide
melden auf stderr und enden immer mit 0; der Commit läuft weiter.
Der Größen-Hinweis misst wie das Gate den **Arbeitsbaum** — genau deshalb
darf er nicht sperren, denn er kann über Zeilen sprechen, die gar nicht in
den Commit wandern. Verbindlich bleibt das Gate der Merge-Queue, das den
Wächter seit demselben Vorgang auch im Prüf-Ausschnitt der budgetierten
Änderungsklassen fährt. Kosten des Hinweises: rund 165 ms gegenüber knapp
16 s für den ganzen Hook zur Zeit seiner Einführung (2026-08-26); am
2026-09-22 lag der ganze Hook bei rund 25 s.

**Zwei Schritte gelten den gestagten Ablauf-Prüfdateien** (seit dem
2026-09-21, Abschnitt «Änderungsklassen und Prüf-Ausschnitt»). Der erste,
`node scripts/lint-e2e-browser-rumpf.js --gestagt`, ist **sperrend**: Er
liest die gestagten Dateien unter `test/e2e/**` aus dem Index und weist
einen Bezeichner ab, der im Rumpf eines Browser-Rückrufs steht und in
derselben Datei außerhalb davon deklariert ist. Gemessen am 2026-09-21:
154 Dateien und 633 Rückrufe in 0,36 s, ohne gestagte Ablauf-Datei kostet
der Schritt nichts. Der zweite, `node scripts/e2e-laufstand.js --gestagt`,
**warnt nur** und endet immer mit 0: Er nimmt den jüngsten
Playwright-Bericht (`test-berichte/e2e.json`) in eine kumulative Spur im
Git-Verzeichnis auf und meldet jede gestagte Prüfdatei, deren Inhalt so
nie gelaufen oder zuletzt rot gelaufen ist. Er sperrt bewusst nicht, weil
er nicht wissen kann, ob ein Lauf sinnvoll unterblieben ist — eine
Änderung im Kommentar braucht keinen. Verbindlich bleibt die Regel `Ä8`.
Beide Schritte hängen im Hook: die Lauf-Spur bei den nicht blockierenden
Hinweisen oben, die Form-Prüfung hinter der Zuordnungs-Messung. Die
Form-Prüfung ist zusätzlich über den Bestands-Wächter
`test/unit/e2e-browser-rumpf.test.js` am Integrationstor scharf — er fährt
sie über den gesamten Ablauf-Bestand, während der Hook-Schritt nur die
gestagten Dateien liest.

**Zentral, pro Integration.** Das Testsuite-Gate der Merge-Queue läuft am
Integrationsstand, zusammen mit Format-Check und Lint; erst bei Grün
erreicht ein Branch `main`. Integrationsstand heißt bei einem gewöhnlichen
Branch der auf `main` aufgesetzte Stand, bei einem Release-Zweig seit dem
2026-10-10 das Ergebnis seiner Zusammenführung in `main`. Sein Umfang folgt seit dem 2026-08-14 der
Änderungsklasse (Absatz „Stand der Umsetzung"). Ein
lokaler Lauf vor dem Abliefern eines Branches bleibt gute Praxis, das
Pflicht-Gate ist der Queue-Lauf; seit dem 2026-11-26 fährt er mit der
Umgebung der Queue (Abschnitt «Umgebungs-Variablen zwischen Queue, Gate-Weg
und Prüfdateien»). Bewusst ist die Suite nicht mehr Teil
des Hooks: Sie kostet pro Commit zu viel Zeit, und am Integrationsstand
ist ihre Aussage stärker als am Arbeitsbaum einer einzelnen Sitzung.

**Produkt-Code-Wächter der Queue** (4T-000860, Release-Isolation): Vor der
Gate-Strecke, unmittelbar nach dem Rebase (bei einem Release-Zweig nach
der Zusammenführung), weist die Queue jeden Branch
ab, dessen Diff gegen den Integrationsstand `src/**`, `package.json` oder
`package-lock.json` berührt und der nicht mit `--release` integriert;
ein nicht ermittelbarer Diff wird abgewiesen statt durchgelassen (fail
closed). Produkt-Code erreicht `main` damit ausschließlich über die
Release-Strecke (Zug-Zweig mit Epic-Zweigen darunter, Konzept „Verteiltes Arbeitsmodell"). Das
zweite Netz ist der **Vollständigkeits-Abgleich** der Release-Vorbereitung
(4T-000861): Vor ihrem ersten Schritt müssen die Vorgangs-Kennungen jedes
Commits mit Produkt-Code-Anteil seit dem letzten Release-Tag im
Änderungsprotokoll-Block der Ziel-Version stehen (Ausnahmen: der
Release-Commit selbst und Commits, deren Produkt-Anteil allein
`src/shared/build-info.json` ist). Beide Wächter sind unit-getestet
(`test/unit/merge-queue.test.js`, `test/unit/release-vorbereitung.test.js`),
jeweils samt nachgestelltem 0.103.0-Fall.

**Anwesenheit des Review-Protokolls in der Queue** (seit dem
2026-10-31, Schattenbetrieb; Regel und Protokoll-Form im Konzept
Test-Strategie und Qualitätssicherung,
Kapitel 12). Direkt nach dem Produkt-Code-Wächter und vor der
Gate-Auswahl prüft die Queue für jeden Zweig, dessen Diff einen Pfad im
Geltungsbereich des Review-Schritts berührt, **dass** das
Vorgangs-Objekt ein Kapitel «Review-Protokoll» in Form trägt: jede
Befund-Zeile mit Ausgang, bei Programm-Code im Diff je eine Runde des
Zweitblicks und des Sicherheits-Reviews, und die Dateien im Geltungsbereich am
geprüften Stand der letzten Runde (bei Programm-Code je Weg) und am
abgelieferten Stand inhaltsgleich. Geprüft wird der abgelieferte Stand **vor** dem Rebase,
weil das Protokoll dessen Commit-Kennungen nennt. Bei einer
Release-Integration (`--release`) prüft sie stattdessen je
Mitglieds-Epic des Zuges mit Programm-Code, ob dessen Epic-Objekt eine
Runde des Zweitblicks und eine des Sicherheits-Reviews trägt.
**Im Schattenbetrieb hält die Prüfung nie an:** Jede Lücke erscheint
als Zeile
`merge-queue: Review-Protokoll — <Meldung> (Schattenbetrieb, hält nicht an)`
im Protokoll der Queue, ein vollständiges Protokoll als
`… vorhanden (<Kennung>, <Zahl> Runden)`, ein Zweig außerhalb des
Geltungsbereichs als `… nicht verlangt`. Auch ein Fehler des Wächters
selbst wird nur als Zeile `… nicht prüfbar …` geschrieben (fail-open),
bewusst anders als beim Produkt-Code-Wächter. **Not-Aus:**
`EM4ME_REVIEW_PRUEFUNG=aus` überspringt die Prüfung mit der Zeile
`merge-queue: Review-Protokoll übersprungen (Not-Aus)`. **Vorab-Lauf**
vor dem Abliefern:
`node scripts/lint-review-protocol.js [<zweig>] [--bezug <stand>] [--release] [--sperrend] [--arbeitsbaum]`,
Vorgaben ausgecheckter Zweig und `origin/main`; Rückgabe 0 auch bei Meldungen,
1 bei Meldungen nur mit `--sperrend`, 2 bei Aufruf-Fehler oder nicht
prüfbarem Stand. Der pre-commit-Hook prüft das Protokoll nicht. Die
Prüffälle sind `test/unit/review-protocol.test.js` (Leser und
Geltungsbereich), `test/unit/lint-review-protocol.test.js` (Wächter,
Kommandozeile gegen Wegwerf-Repositorien, Einbindung) und
`test/unit/review-metrics.test.js` (Auswertung); alle drei stehen in
der Karte `scripts/aenderungsklassen.json` im Ausschnitt der Klasse Ä6
und laufen damit bei jeder Änderung der Klasse Ä6 (Werkzeuge und Webseite). Dass eine Meldung
die Integration nicht anhält und der Not-Aus seine Zeile schreibt,
halten zwei Fälle im Abschnitt «Review-Protokoll im Schattenbetrieb»
von `test/unit/merge-queue.test.js` fest. Die Agenten-Definitionen
unter `.claude/agents/` fallen unter Ä1 (Tabelle unten).

Die E2E-Suite bleibt außerhalb beider Gates (Laufzeit); welche Specs pro
Task laufen, bestimmt ebenfalls die Änderungsklasse, im Release-Sammeltask
die Voll-Suite.

**Größenordnung der Stufen** (gemessen am 2026-07-25 auf dem
Arbeitsplatz-Rechner, 32 logische Kerne, unter leichter Fremdlast und
**seriell**, also ohne einen zweiten Suite-Lauf daneben; die
Streuung liegt lastbedingt bei rund 15 Prozent): pre-commit-Hook rund
15 s, davon rund 14,6 s auf Format und Lint und 0,6 s auf den PM-Linter;
Queue-Gates rund 87 s, davon rund 73 s Testsuite; Renderer-Bau rund 3 s;
E2E-Smoke-Suite rund 24 s; E2E-Voll-Suite rund 28 min bei 480 Fällen. Die
Zahlen ordnen die Hebel: Vier Testdateien (Merge-Queue, Web-Inhalte,
Quellcode-Export, Web-Handbuch) tragen 84 Prozent der Rechenzeit der
Unit-Suite, weil sie Wegwerf-Repositorien anlegen bzw. die Webseite
vollständig bauen; der gesamte Anwendungs-Code samt Render-Snapshots
kostet zusammen weniger als drei Sekunden. Eine Abstufung zahlt sich in
der Unit-Suite deshalb genau dann aus, wenn die Klasse diese vier
Werkzeug-Wächter auslässt.

**Diese Werte gelten für Windows** (4T-001540). Sie sind auf der Haupt-Plattform
gemessen und nicht auf die zweite übertragbar. Gemessen am 2026-09-08 an zwei
Voll-Läufen desselben Standes — je 331 Prüfdateien und 6063 Fälle, Windows gegen
Linux-Container:

- **In der Summe ist der Unterschied klein:** 210 s gegen 260 s über alle Fälle,
  Faktor **1,24**. Der Anwendungs-Code läuft auf beiden Plattformen gleich
  schnell.
- **Je Fall ist er dramatisch, aber nur für eine Gruppe:** Die Prüffälle, die den
  **Bestand als Ganzes lesen**, liegen im Container beim **20- bis 35-Fachen**
  ihres Windows-Wertes — `anforderungen` 35,7×, `ordner-import-zyklen` 33,1×,
  `konflikt-marker-bestand` 26,5×, `doku-landkarte` 26,3×, `pm-dokumente` 24,6×.
  Die Ursache liegt an der Brücke zum Windows-Laufwerk: Ein Datei-Zugriff kostet
  dort ein Vielfaches, unabhängig von der gelesenen Menge.
- **Die Zeitgrenzen halten dabei komfortabel.** Der höchste gemessene
  Auslastungsgrad ist **22 Prozent** (`pm-dokumente`, 19,8 s gegen 90 s); alle
  übrigen liegen darunter. Kein Fall **ohne** eigene Zeitgrenzen-Konstante kommt
  im Container über 2,5 s und damit in die Nähe der Voreinstellung von 5 s.

**Wer eine Zahl dieser Tabelle für den Container braucht, rechnet nicht mit dem
Summen-Faktor.** Er gilt für die Suite als Ganzes; für einen einzelnen
bestandslesenden Fall ist er um mehr als eine Größenordnung zu klein.

**Die Zeitgrenzen bleiben plattform-einheitlich — mit einer benannten Schwelle**
(Entscheidung des Product Owners vom 2026-09-08 zu `4T-001540`). Drei Wege
standen zur Wahl: Grenzen je Plattform, eine Grenze am teuersten Prüfstand, oder
die Kosten senken, indem das Unit-Gate wie das E2E-Gate aus einer Kopie im
Container-Dateisystem liefe. Entschieden ist **keiner davon**, sondern das
Beobachten: Eine Regel-Änderung ohne belegten Anlass wäre selbst ein Fehler.

**Berichtigung vom 2026-09-09 (`4T-001632`):** Der Satz «die Erhebung hat die
vermutete Lücke widerlegt» stand hier bis dahin ohne Einschränkung und trug
weiter, als die Messung reicht. Jene Erhebung misst je Prüffall den Abstand zu
**der Grenze, die er trägt**, und sieht damit ausschließlich Fälle **mit**
benannter Grenze. Die drei Fälle, die am 2026-09-08 das Integrationstor
schlossen, trugen keine und kamen in ihr nicht vor. Der Widerlegungs-Satz gilt
für die gemessene Menge und nicht darüber hinaus.

### Umgebungs-Variablen zwischen Queue, Gate-Weg und Prüfdateien

Seit dem 2026-11-26 fährt jeder Lauf über den Gate-Weg mit der Umgebung der
Integration: `scripts/gate-umgebung.js` bildet die Umgebung jedes
Gate-Kindprozesses, und `prozessGate` in `scripts/gate-lauf.js` ruft es an
genau einer Stelle auf. Seit dem 2026-12-25 nutzt sie außerdem
`scripts/pruefdatei-fahren.js` für einzelne Prüfdateien; was die Tafel dem
Gate-Weg zuschreibt, setzt auch dieser Aufruf. Ein lokaler Lauf vor dem Abliefern sieht damit
dieselben Fälle rot wie der Queue-Lauf. Die Tafel nennt alle Variablen, die
zwischen den drei Ebenen wirken (Erhebung vom 2026-11-26 über `scripts/`,
`test/`, die beiden Test-Konfigurationen und die Hooks).

| Variable | Gesetzt von | Gelesen von | Wirkung |
|---|---|---|---|
| `EM4ME_QUEUE_LAUF=1` | Merge-Queue für ihren ganzen Lauf; seit dem 2026-11-26 auch der Gate-Weg für jedes Gate-Kind | PM-Linter und Anforderungs-Linter über `sichtenAktiv` (`scripts/lint-pm-helfer.js`), der Wächter gegen gestagte Überblicke (`scripts/lint-erzeugte-sichten.js`, nur im pre-commit-Hook), der Lesestand-Nachzug in `scripts/stand-der-bereiche.js` und die Sichten in `scripts/project-dashboard-refresh.js` (beide nur nach einem Commit) | schaltet die Prüfung der erzeugten Überblicke ein; lässt gestagte Überblicke im Queue-Commit durch; überspringt den Lesestand-Nachzug und die Sichten; in den Einzel-Prüfungen einmal zurückgestellt (Absatz «Regel für Prüfdateien») |
| `EM4ME_UEBERBLICKE_UNERZEUGT=1` | Gate-Weg, nur im lokalen Lauf; die Queue setzt sie nie, eine vererbte entfernt der Gate-Weg dort | `sichtenAktiv` über `ueberblickeUnerzeugt` (`scripts/gate-umgebung.js`), nur zusammen mit der Zugangs-Marke | schaltet die Prüfung der erzeugten Überblicke im lokalen Lauf wieder aus, außer mit `--sichten` |
| `EM4ME_GATE_ZUGANG=1` | Gate-Weg für jedes Gate-Kind | Zugangs-Sperre `scripts/gate-zugang.js` in beiden Test-Konfigurationen | lässt einen Voll-Lauf zu |
| `EM4ME_UHR_VERSATZ=P5Y` | Gate-Weg, im Gate `test:uhr` und im gewählten Ausschnitt für geänderte Prüfdateien | `test/uhr-versatz.js` | verschiebt die Uhr der Prüffälle um fünf Jahre |
| `EM4ME_ZERLEGE_BUDGET=erschoepft` | Gate-Weg, im Gate `test:zerlege` und im gewählten Ausschnitt für geänderte Prüfdateien mit Editor-Bezug | `test/zerlege-budget.js` | lässt den Zerleger des Editors sein Zeitbudget nach dem ersten Schritt als verbraucht sehen |
| `EM4ME_VERSIONS_ARCHIV`, `EM4ME_RECHNER_ORDNER` | `vitest.config.mjs` für jeden Unit-Lauf | Werkzeuge mit Versions-Archiv oder Rechner-Ordner | hält die Prüffälle vom Versions-Archiv am Ablage-Ort und von den Zugangsdaten des Rechners fern |
| `EM4ME_RELEASE_SPERRE`, `EM4ME_ZEITGRENZEN_MELDET_WIRT`, `EM4ME_ABLAUF_NACHWEIS` | der Wirt eines Laufs in Container oder Prüfmaschine | Gate-Weg (`scripts/gate-lauf.js`, `scripts/gate-ablauf-nachweis.js`) | Lage der Release-Sperre, Zeitgrenzen-Meldung und Ablauf-Nachweis aus Sicht des Wirts |
| `EM4ME_VOLLE_GATES`, `EM4ME_REVIEW_PRUEFUNG` | Aufrufer der Queue (Not-Aus) | Merge-Queue und Gate-Auswahl, Review-Prüfung | erzwingt die vollen Gates; schaltet die Review-Prüfung ab |
| `EM4ME_SICHTEN_HAND=1`, `EM4ME_ZWEIG`, `GIT_EDITOR` | Sitzung von Hand beziehungsweise Queue nur für ihre Git-Aufrufe | pre-commit-Hook (`scripts/lint-erzeugte-sichten.js`, `scripts/mandat.js`) | wirken auf den Commit, nicht auf ein Gate |

**Regel für Prüfdateien.** Eine Prüfdatei, deren Ergebnis von einer dieser
Variablen abhängt, setzt oder entfernt sie für ihre eigene Dauer selbst
(`vi.stubEnv` mit `vi.unstubAllEnvs`, oder Sichern und Wiederherstellen von
`process.env`). Sie verlässt sich nie darauf, wie sie aufgerufen wird, weil
derselbe Fall einzeln, über den Gate-Weg und in der Queue unter
verschiedenen Umgebungen läuft. **`EM4ME_QUEUE_LAUF` ist seit dem 2026-12-25
(`4T-003360`) für alle Prüffälle einmal zurückgestellt**: Die
Vorbereitungs-Datei `test/zeitgrenze-je-fall.js` entfernt sie, bevor die
Prüfdatei lädt. Eine Prüfdatei entfernt sie also nicht mehr selbst; wer das
Verhalten im Queue-Lauf prüft, setzt sie mit `vi.stubEnv` und leert, wenn es um
die Überblicke geht, ebenso `EM4ME_UEBERBLICKE_UNERZEUGT`, weil der lokale Lauf
diese Marke trägt. Die Überblicke prüft
die Queue unabhängig davon in einem eigenen Schritt vor den Gates.

**Die eine Ausnahme sind die erzeugten Überblicke.** Sie entstehen allein in
der Queue, die sie vor den Gates frisch erzeugt; ein Arbeitsbereich erzeugt
sie nie, und ihre Prüfung im lokalen Lauf meldete nur, dass die Queue noch
nicht gelaufen ist. Deshalb setzt der Gate-Weg lokal die Marke
`EM4ME_UEBERBLICKE_UNERZEUGT`; Begründung und Bedingungen stehen im Kopf von
`scripts/gate-umgebung.js`.

**Prüf-Schritt: über den Gate-Weg rot, einzeln aufgerufen grün.** Für die
Einzel-Prüfungen gilt bei diesem Muster zuerst die Frage, ob der Fall an einer
Variable dieser Tafel hängt. Trifft das zu, wäre er auch in der Integration
rot; er wird behoben, indem die Prüfdatei die Variable selbst setzt oder
entfernt, nie übergangen. Trifft es nicht zu, gelten die übrigen Ursachen und
ihre Regeln unverändert, also Last, Reihenfolge der Fälle und geteilter
Zustand (Abschnitte «Stabilitätsregeln» und «Rote Läufe einordnen»). Ein roter
lokaler Lauf erinnert an den Prüf-Schritt in einer Hinweis-Zeile unmittelbar
vor seinem Urteil, außer bei einem Abbruch ohne Lauf und beim fehlenden
Ablauf-Nachweis des Gates `ausschnitt`, weil dort kein Fall gelaufen ist.

### Wiedervorlage bei halber Zeitgrenze

**Die Wiedervorlage ist eine Zahl und kein Gefühl:** Überschreitet ein Prüffall
**50 Prozent** seiner wirksamen Zeitgrenze, ist das der Anlass, seine Kosten
anzugehen, statt die Grenze erneut zu heben. Die Zahl stammt aus der
Entscheidung vom 2026-09-08 für den Container; dort hieß «die Kosten angehen»,
das Unit-Gate aus der Kopie zu fahren, und bei der Entscheidung lag der höchste
Wert bei 22 Prozent. Seit dem 2026-09-30 gilt sie auf **jeder** Plattform und
gegen die wirksame Grenze **je Fall** (Absatz «Eine Schwelle, ein Bezug» unten);
die Wiedervorlage im Container ist darin als Sonderfall enthalten. Bei einem
einzelnen Fall heißt «die Kosten angehen» in aller Regel, den Fall selbst
billiger zu machen.

**Die Schwelle ist am 2026-09-20 überschritten, und der entschiedene Weg ist
gefahren** (`4T-001837`). In der Release-Strecke des Zuges zur sechsten
Canvas-Stufe wurde das Unit-Gate im Container am selben Stand dreimal rot,
zuletzt zweimal ausschließlich durch Zeitüberschreitungen in den vier
Bau-Prüfdateien des Webseiten-Baus (`web-inhalte`, `web-kennzahlen`,
`web-handbuch`, `web-roadmap`), je Lauf in anderen Fällen und der letzte Lauf
ohne jede Parallel-Last. Die Höchstwerte lagen bei 31 bis 54 s gegen eine
Zeitgrenze von 30 s, also zwischen 103 und 181 Prozent; unter Windows war
dieselbe Suite am selben Stand vollständig grün. Ausgelöst hat das Wachstum die
maschinenlesbare Dokumentations-Fassung, mit der der Webseiten-Bau seit demselben
Tag zusätzlich die Markdown-Fassung aller Handbuch-Seiten je Sprache erzeugt.

**Umgesetzt ist genau das, was der Absatz oben vorschreibt, und nichts darüber
hinaus:** Das Unit-Gate fährt seit dem 2026-09-20 aus der Kopie im
Container-Dateisystem (Abschnitt «Das Kommando» weiter unten), und die Werte in
[`zeitlimits.js`](zeitlimits.js) sind unverändert geblieben. Die Zeitgrenzen
bleiben damit plattform-einheitlich und auf der Haupt-Plattform so scharf, wie
sie waren. Das gilt auch für den Windows-Ablauf-Lauf in der virtuellen Maschine
(seit dem 2026-10-26): Sie ist Windows und trägt dieselben Zeitgrenzen, einen
eigenen Satz gibt es nicht (Entscheidung des Product Owners vom 2026-10-24,
Anforderung `4S-001112`); reißt ein Fall dort eine Grenze, gilt die Antwort des
Absatzes «Die Zeitgrenzen bleiben plattform-einheitlich».

**Die Wirkung, gemessen am selben Tag und am selben Stand:** Der Lauf brauchte
2 min 59 s Wanduhr, davon 92 s für die Kopie und 72 s für das Gate, gegen rund
17 Minuten über die Brücke; grün waren 8509 von 8519 Fällen bei zehn
übersprungenen und keinem roten. Die vier Bau-Prüfdateien liegen aus der Kopie
bei 4 bis 6 Prozent ihrer Zeitgrenze statt bei 103 bis 181, und der teuerste
Fall des gesamten Laufs brauchte 2,1 Sekunden.

**Warum die Kosten und nicht die Grenze:** Eine erneute Anhebung verlöre weiter
an Schärfe auf der Haupt-Plattform. `pm-dokumente` dürfte auf Windows heute
schon das Hundertfache seiner 0,8 s brauchen, bevor etwas auffällt — dieser
Preis ist mit der Anhebung vom 2026-08-31 bezahlt und soll nicht wachsen.

**Eine Schwelle, ein Bezug: die wirksame Grenze je Fall** (seit dem
2026-09-30). Bezugsgröße ist die Grenze, gegen die Vitest den Rumpf eines Falls
tatsächlich bemisst: die benannte aus [`zeitlimits.js`](zeitlimits.js),
datei-weit über `vi.setConfig` oder am Fall selbst gesetzt, und wo keine benannt
ist, die Voreinstellung von 5000 ms. Bis dahin stand hier, die Schwelle gelte
allein für Fälle mit benannter Grenze, und gegen die Voreinstellung werde
bewusst nicht gerechnet, weil ein Fall, der im Modulkopf liest, dabei bei null
Prozent bliebe. Für diese Fälle trifft das zu, und sie deckt weiterhin die
Lese-Ort-Regel unten. Die Begründung deckt aber nicht die **Rechenlast im Rumpf**
eines Falls ohne benannte Grenze: Genau so riss am 2026-09-24 ein
Vollbestands-Vergleich der Kommando-Palette auf Windows die 5000 ms, nachdem er
mit jedem neuen Feld des Kontext-Vertrags still gewachsen war, und keine Messung
hatte ihn vorher gesehen. Mit der wirksamen Grenze je Fall ist der Bezug
eindeutig; eine zweite Schwelle mit anderer Bezugsgröße entsteht dadurch nicht.

**Gemessen wird bei jedem Lauf, gemeldet und nie blockiert.** Die Setup-Datei
[`zeitgrenze-je-fall.js`](zeitgrenze-je-fall.js) legt die wirksame Grenze je Fall
als `meta.zeitgrenze` in den Maschinen-Bericht `test-berichte/unit.json`. Die
Grenze der Prüfdatei genügt dafür nicht, weil ein Fall seine eigene tragen kann:
`backlinks` braucht in einem Fall 3,3 s gegen eine eigene Grenze von 60 s, das
sind 5,5 Prozent; gegen die 5000 ms seiner Datei gerechnet wären es 66.
`scripts/zeitgrenzen-abstand.js` wertet den Bericht aus und nennt je Fall über
der Schwelle Prozent, Dauer, wirksame Grenze, Datei und Plattform. Es läuft an
zwei Stellen von selbst: im Gate-Weg nach einem grünen Unit-Gate
(`node scripts/gate-lauf.js test`, `alle` oder `bestand`) und im Linux-Lauf am
Wirt, sobald der Bericht aus dem Container zurück ist, dort auch nach einem
roten Lauf. Von Hand:
`node scripts/zeitgrenzen-abstand.js [--bericht <pfad>] [--plattform <name>]`.
Eine Meldung ändert keinen Rückgabewert; gesichtet wird sie je Zug in Schritt 6
der Release-Strecke.

**Was die Meldung nicht leistet.** Sie hält keinen Zustand über Läufe hinweg und
kennt deshalb keine Wiederholung: Ein einzelner Lauf unter Last kann einen Fall
über die Schwelle heben, den ein ruhiger Lauf darunter sieht. Die Plattform
steht deshalb in jeder Zeile, und die Streuung beurteilt, wer die Meldung liest.
Gemessen werden Prüffälle, keine Haken: `beforeAll` und `afterAll` haben eigene
Grenzen und stehen nicht als Fall im Bericht. Ein Bericht ohne `meta.zeitgrenze`
wird als «nicht messbar» gemeldet und nie gegen eine angenommene Grenze
gerechnet.

**Stand am 2026-09-30,** gemessen am vollständigen Windows-Lauf dieses Tages
(543 Prüfdateien, 11 417 Fälle): kein Fall über 50 Prozent. Die höchsten Werte
lagen bei 33,6 Prozent mit benannter Grenze (`db-intent-recovery-absturz`,
30,2 s von 90 s) und bei 22,5 Prozent ohne (`eigenschafts-werte`, 1126 ms von
5000 ms).

### Bestands-Lesungen gehören in den Modulkopf

**Die Regel** (Entscheidung des Product Owners vom 2026-09-09 zu `4T-001632`,
Wege A' und D): Wer in einer Prüfdatei einen Baum des Repositoriums liest —
`src/`, `test/`, `Projektmanagement/`, `web/`, `scripts/`, `docs/` —, tut das im
**Modulkopf**. Wer ihn stattdessen im Rumpf eines Prüffalls liest, gibt der
Datei ein benanntes Zeitlimit aus [`zeitlimits.js`](zeitlimits.js), in aller
Regel `BESTAND_ZEITLIMIT`, datei-weit über `vi.setConfig`.

**Warum der Ort und nicht die Menge.** `testTimeout` bemisst den **Rumpf eines
Prüffalls**, sonst nichts. Die Erhebung vom 2026-09-09 hat alle 343
Unit-Prüfdateien vermessen und den Unterschied an zwei Fällen sichtbar gemacht,
die weiter nicht auseinanderliegen könnten:

| Prüfdatei | Bestandslesungen | davon im Prüffall | teuerster Fall |
|---|---|---|---|
| `roadmap-zuordnung` | 1831 | **0** (Modulkopf) | 3 ms |
| `save-guard-aufrufer` | 231 | **231** (verzögert im ersten Fall) | riss die 5000 ms |

Die Datei mit der **achtfachen** Lesemenge ist die ungefährliche. Wer nach
Lesemenge sortiert, ordnet die Gefahr falsch — und wer allen bestandslesenden
Dateien pauschal ein Limit gäbe, erzeugte Vertrauen ohne Deckung, weil es dort,
wo im Modulkopf gelesen wird, nichts bemisst.

**Der Wächter** ist `scripts/lese-ort-regel.js`, gefahren von
`scripts/zuordnung-pruefen.js` auf derselben Messung, die die Zuordnung prüft,
und damit im pre-commit-Hook für jede gestagte Prüfdatei. Er meldet eine Datei,
die **im Prüffall** mindestens 100 Bestands-Pfade liest und kein benanntes
Zeitlimit trägt. Die Marke setzt [`phase-marke.js`](phase-marke.js) zur
Laufzeit; gemessen statt am Quelltext geprüft, weil `save-guard-aufrufer` seinen
Baum hinter einer Hilfsfunktion liest und eine Quelltext-Regel ausgerechnet
diesen Anlassfall nicht fände.

**Die Schwelle 100 ist abgelesen, nicht gesetzt.** In der Verteilung der 343
Prüfdateien liegt zwischen 50 und 99 Bestandslesungen **keine einzige** Datei:
240 lesen gar nichts, 51 lesen ein bis neun Pfade, 13 lesen zehn bis 49 — und
dann kommt eine Lücke, hinter der die 39 Dateien stehen, die über einen Baum
laufen. Verschiebt eine spätere Erhebung diese Lücke, wandert die Zahl mit; sie
steht deshalb an einer Stelle in `scripts/lese-ort-regel.js` und hier.

### Änderungsklassen und Prüf-Ausschnitt

Die Klassen sind ausschließlich am geänderten Datei-Bestand definiert.
Sie sind unabhängig von den Aufgaben-Klassen K1 bis K4 der
[CLAUDE.md](../CLAUDE.md), die die Bearbeitungstiefe eines Vorgangs
steuern: Ein mechanischer Vorgang kann Ä7 auslösen (Umbenennung in einem
`src/shared`-Modul nach vorliegender Tabelle), ein Grundsatz-Vorgang Ä1
(Entscheidungsvorlage, die nur eine Markdown-Datei ändert).

| Klasse | Datei-Muster | Ausschnitt der Unit-Suite | E2E |
|---|---|---|---|
| **Ä1 Dokumentation** | `Projektmanagement/**`, `docs/**`, `*.md` in der Wurzel außer `CHANGELOG.md`, `test/README.md`, `web/roadmap-zuordnung.json`, `.github/**` (Issue-Vorlagen und Steuer-Dateien der Plattform, seit dem 2026-10-10), `.claude/agents/**` (Agenten-Definitionen des Review-Schritts und der Abnahme-Sitzung, seit dem 2026-10-31; die übrige Arbeitsumgebung unter `.claude/` fährt weiter die vollen Gates), `Area_Settings.mdda` in der Wurzel (Bereichsdatei mit den Eigenschafts-Profilen der Vorgangs-Dokumente, seit dem 2026-12-06) | PM-Wächter (`pm-dokumente`, `ueberblick-aggregate`, `roadmap-zuordnung`, `dashboard-sicht`) plus `quellcode-export` und `doku-pfade`; kein Format, kein Lint | keine |
| **Ä2 Auslieferungs-Texte** | `CHANGELOG.md`, `docs/öffentlich/**`, `web/inhalte/versionen/**` | Ä1 plus `web-inhalte` | keine |
| **Ä3 Sprachdateien und Katalog** | `src/i18n/**`, `test/abdeckungs-matrix.json` | Katalog-Gruppe: `i18n`, `abdeckungs-matrix`, `manual-pages`, `manual-generated`, `hilfetext-stil`, `rueckverweis-webseite`, `bildmarke`, `panel-access`, `command-placement`, `commands`, `menu-accelerator`, `register-paare`, `color-schemes`, `web-handbuch`, `web-handbuch-funktionen`, `web-mermaid`, dazu die drei Renderer-Wächter `frontmatter-query-view`, `graph-view`, `perspective-script-view`, dazu `doku-pfade`; Format wegen JSON | Smoke plus `regression/4t-0185.spec.js`; bei `src/i18n/help/**` zusätzlich `funktionen/handbuch.spec.js` |
| **Ä4 Renderer-Modul** | `src/renderer/**` ohne `index.html` | Import-Graph-Ausschnitt des geänderten Moduls plus `test/unit/renderer/**`, `spellcheck`, `save-guard-aufrufer`, `panel-access`, `script-sandbox-runtime`, `color-schemes`, `doku-pfade`, `datei-groessen`, `plattform-erosion`; Format und Lint | Smoke plus die Funktions-Specs des berührten Bereichs; dazu die Regressions-Specs, die die Karte nennt (Canvas-Karten, Statusleisten-Knopf der Karten-Liste, Datei-Zeile des Bildschirmfoto-Werkzeugs) |
| **Ä5 Main, Preload und Bau** | `src/main/**`, `scripts/build-*.js`, `package.json` (Feld `build`), `build/**` | Import-Graph-Ausschnitt plus `archive-build`, `build-version`, `auffang-ebene-main`, `spellcheck`, `bildmarke`, `release-hinweise`, `doku-pfade`, `datei-groessen`, `plattform-erosion`; Format und Lint | Smoke plus EXE-Smoke-Test |
| **Ä6 Werkzeuge und Webseite** | `scripts/**` außer `build-*`, `web/**` außer `roadmap-zuordnung.json` und `inhalte/versionen/**` | Werkzeug- und Web-Wächter der berührten Familie plus `quellcode-export` (Positivliste), `doku-pfade` und `datei-groessen`; Format und Lint | keine; bei `scripts/web-bildschirmfotos.js` die Regressions-Spec `regression/4t-001829-bildschirmfoto-datei-zeile.spec.js` |
| **Ä7 Geteilte Kern-Module** | `src/shared/**`, `src/renderer/index.html`, `src/demo/**` | **Voll-Suite unverändert** | Smoke plus alle Specs der berührten Funktionsbereiche |
| **Ä8 Geänderte Prüffälle** | `test/unit/**/*.test.js`, `test/e2e/**/*.spec.js` | der geänderte Prüffall selbst plus `datei-groessen`, `aenderungsklassen`, `quellcode-export-listen` und `e2e-browser-rumpf`; Format und Lint; jede geänderte Prüfdatei unter `test/unit/` zusätzlich mit verschobener Uhr und, bei Editor-Bezug, mit erschöpftem Zerlege-Budget (Absatz „Geänderte Prüfdateien unter den Bedingungen der vollen Gates"), vor dem Commit einzeln mit `node scripts/pruefdatei-fahren.js <Prüfdatei>` | keine über die geänderte Spec hinaus |

Den Ablauf-Anteil der Spalte «E2E» fährt eine Sitzung unter Windows nie am
Bildschirm des Rechners, sondern auf dem abgeschirmten Weg der Tafel im
Abschnitt [«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt).
Für den EXE-Smoke-Test startet die Sitzung nichts am Bildschirm des Rechners;
solange die Tafel keinen abgeschirmten Weg nennt, ist der Schritt für sie
angehalten und wird gemeldet.

**Warum die Auslassungen tragen.** Für Ä1 folgt es aus den
Ignore-Dateien: `.prettierignore` schließt `*.md` und
`Projektmanagement/` aus, `eslint.config.js` ignoriert
`Projektmanagement/` und prüft ohnehin kein Markdown; kein Werkzeug- und
kein Modul-Test liest eine PM-Datei. Für Ä4 und Ä5 gilt die Gegenrichtung:
`scripts/build-web.js` bindet aus der Anwendung nur `src/shared`-Module
ein, weshalb die teuren Web- und Release-Wächter von einer reinen
Renderer- oder Main-Änderung nicht kippen können. Ä7 lässt nichts aus, und
genau das ist die Abgrenzung: Über `build-web.js` schlägt eine Änderung an
`markdown.js`, `manual-pages.js`, `manual-generated.js` oder `commands.js`
bis in die Web-Wächter durch, `index.html` ist die Grundlage der
Paritäts-Wächter und `src/demo/**` die des Manifest-Wächters. Bei Ä3 ist
die Auslassung auf E2E-Seite bewusst unvollständig: Einzelne Specs prüfen
auf lokalisierte Texte, deshalb bleibt dort eine E2E-Pflicht.

**Die Tabelle nennt die fachlich begründeten Kern-Wächter je Klasse; die
gemessenen Nachzüge stehen in der Karte** (seit dem 2026-09-03, Ergebnis
des ersten vollen Messdurchgangs von `scripts/zuordnung-pruefen.js`: 80
Zuordnungen waren enger als die Messung). Nachgezogen wurden in der Karte
unter anderem die jsdom-Render-Wächter, die `src/i18n/de.json` als Daten
lesen (Ä3), die Struktur-Wächter, die Renderer-Module und Stil-Dateien als
Text lesen (Ä4), die Werkzeug-Wächter mit einer JSON-Eingabe unter
`scripts/` (Ä6) und die Wächter, die den Prüf-Bestand selbst lesen (Ä8).
Wo eine Prüfdatei Pfade einer Klasse liest und dort **bewusst** nicht im
Ausschnitt steht, trägt die Karte das Feld `bewusstAusserhalb` mit dem
Grund je Klasse — der Export-Wächter kopiert den Baum, der Queue-Wächter
kopiert Skripte als Fixture, die Web-Bau-Wächter lesen kopierte
Stil-Dateien ohne Prüf-Aussage und aus `package.json` allein die
Versions-Nummer, der Kennungs-Wächter sucht Kommentare im Quelltext. Das
Werkzeug meldet diese Lagen als Hinweis, damit sie sichtbar bleiben, und
jede neue Abweichung als Befund. Wer die Tabelle liest, liest den Kern;
wer wissen will, was eine Klasse tatsächlich fährt, liest die Karte.

**Warum in Ä8 drei Wächter stehen und nicht einer** (seit dem 2026-09-01).
Die Klasse trägt zwei verschiedene Lagen unter einem Muster: eine
**geänderte** Prüfdatei und eine **hinzugefügte**. Für die geänderte gilt
„ein Prüffall prüft sich selbst"; für die hinzugefügte gilt das nicht, denn
sie löst zwei Wächter aus, die eine Änderung an ihr selbst nie auslösen
könnte — die Zuordnung in der Klassen-Karte (`aenderungsklassen`) und den
Eintrag in den Test-Ausnahmen des Quellcode-Exports
(`quellcode-export-listen`). Die Auswahl **sieht** den Unterschied nicht,
weil ihre Eingabe `git diff --name-only` ist und keinen Datei-Status trägt;
deshalb laufen beide Wächter fest mit, statt den Status zu lesen.

Der Preis ist bewusst klein gehalten: zusammen rund **zwei Sekunden**.
Möglich wurde das durch einen Schnitt — die reinen Listen-Prüfungen des
Export-Wächters liegen seither in
`test/unit/quellcode-export-listen.test.js` (0,57 s), während
`test/unit/quellcode-export.test.js` mit seinen echten Wegwerf-Repositorien
rund 32 Sekunden braucht und in Ä8 nichts zu suchen hat.

Ohne die Ergänzung integrierte die Merge-Queue einen Zweig grün, der den
Integrationsstand rot hinterlässt: gemessen fünf so exponierte Commits in
60 Tagen (250 Commits fügten eine Prüfdatei hinzu, bei fünf davon zog keine
Nachbar-Änderung die Wächter mit). Ein **Rückfall** auf die vollen Gates
wäre das falsche Mittel gewesen, weil er die häufige Lage „Code-Änderung
samt Regressionstest" mitträfe und der Abstufung vom 2026-08-14 ihren
Gewinn nähme.

**Bei einer geänderten Ablauf-Prüfdatei ist der Lauf des Falls der
Nachweis; wo er ausbleibt, tragen ihn die Form-Prüfung der
Browser-Rückrufe und die Lauf-Spur** (seit dem 2026-09-21).
`scripts/lint-e2e-browser-rumpf.js` weist jeden Bezeichner ab, der im
Rumpf eines `evaluate`-Rückrufs steht und in derselben Datei außerhalb
davon deklariert ist — dort läuft er in einem anderen Prozess und endet im
`ReferenceError`; genau so lag am 2026-09-09 eine Spec zwei Tage unbemerkt
rot. `scripts/e2e-laufstand.js` hält den gestagten Inhalt gegen die
Prüfdateien, die der jüngste Playwright-Bericht als gelaufen ausweist.
Der Grund für die Aufteilung ist der Preis: Ein Ablauf-Fall kostet
Playwright und Electron, und 10,2 Prozent aller Commits berühren eine
Spec, einer davon 107. Die Form-Prüfung ist deshalb sperrend gebaut, die
Lauf-Spur warnt nur — sie weiß nicht, ob ein Lauf sinnvoll unterblieben
ist. Die Form-Prüfung hängt über `test/unit/e2e-browser-rumpf.test.js`
bereits am Integrationstor: Der Prüffall fährt sie über den gesamten
Ablauf-Bestand und steht im Ausschnitt dieser Klasse, damit eine geänderte
Spec ihn mitzieht.

**Drei Buchführungs-Wächter laufen in jedem Ausschnitt** (seit dem
2026-09-03). `aenderungsklassen`, `abdeckungs-matrix` und `datei-groessen`
prüfen nicht die geänderte Fachlichkeit, sondern die Buchführung über den
Bestand: die Zuordnung jeder Prüfdatei in der Klassen-Karte, den Eintrag
jedes Katalog-Schlüssels in der Abdeckungs-Matrix und die
Datei-Größen-Budgets. Genau deshalb liegen sie regelmäßig außerhalb des
Ausschnitts, den der Änderungs-Umfang auswählt — und ein Verstoß fiel
viermal nicht beim Verursacher auf, sondern im nächsten Voll-Lauf: zweimal
in einer fremden Sitzung (2026-08-20), zweimal auf der Release-Strecke der
verursachenden Sitzung (2026-08-23, je rund eine Stunde). Die Gruppe steht
in der Karte (Feld `immerImAusschnitt`), und die Auswahl mischt sie nach
der Klassen-Vereinigung und nach der Leer-Prüfung ein. Damit greift sie an
beiden Enden, im Queue-Lauf wie im lokalen Gate-Weg, weil beide dieselbe
Auswahl fahren. Die Tabelle oben nennt die drei weiterhin dort, wo eine
Klasse sie aus eigenem Grund braucht; die Gruppe ist die Heimat der
klassen-unabhängigen Regel, und die Vereinigung dedupliziert. Preis: rund
eine halbe Sekunde Prüfzeit (gemessen am 2026-09-03: 22 Fälle in 426 ms).

**Die Zuordnung eines Wächters wird gemessen, nicht geraten** (seit dem
2026-09-03, Ergebnis der L12-Analyse). Sechs Vorfälle in elf Tagen hatten zu
fünf Sechsteln dieselbe Bauform: Die Zuordnung eines Wächters — sein
Ausschnitt oder seine Ausnahme — nannte eine engere Eingabe als die, die er
tatsächlich liest, und die Auswahl fuhr ihn in Klassen nicht, deren
Änderungen er sieht. Gemessen am 2026-09-03 mit dem Lese-Hook
`scripts/eingaben-spur.js`: Der Karten-Wächter liest den ganzen Test-Baum
(247 Dateien), nicht nur die Karte; der Größen-Wächter alle vier
Budget-Wurzeln (`src` 435, `test` 410, `scripts` 141, `web` 13); der
Anforderungs-Wächter 752 Dateien unter `Projektmanagement/`, obwohl er als
Werkzeug-Wächter geführt war. Deshalb gilt bei jeder neuen oder geänderten
Zuordnung: einmal mit dem Hook laufen lassen und die Wurzel-Ordner der Spur
gegen die Klassen-Muster halten, in deren Ausschnitt der Wächter steht — was
er liest, muss ihn auslösen. Der Aufruf steht im Kopf des Hooks; er braucht
`--pool=forks` und, weil er an einer einzelnen Prüfdatei läuft, keine
Zugangs-Marke. Der sechste Vorfall passte nicht in die Bauform: Der
Zugangs-Wächter hielt eine Auflistung für einen Lauf, ein Fehler der
Einführung, nicht der Zuordnung — dafür steht der Prüfschritt im Abschnitt
«Gates».

**Seit dem 2026-09-03 prüft das ein Werkzeug, nicht die Aufmerksamkeit**
(Entscheidung des Product Owners, PM-Pflege-Welle 4). Die Messregel oben
hing an dem, der eine Zuordnung schreibt, und prüfte nur die eine, die
gerade entstand; der Bestand, dessen Eingaben sich mit jedem Umbau
verschieben, blieb ungemessen. `node scripts/zuordnung-pruefen.js` misst je
Unit-Prüfdatei die gelesenen Pfade (Lese-Hook mit `FS_SPUR_NUR_WORKER=1`,
also allein der Prüf-Prozess) und hält sie gegen die Karte: In jeder
Klasse, deren Muster ein gelesener Pfad trifft, muss die Prüfdatei im
Ausschnitt stehen — oder die Klasse deckt sie anders (Voll-Suite, feste
Wächter-Gruppe, Selbst-Klasse, Modul-Graph über die statische
Import-Kette — seit dem 2026-09-07 dieselbe Kette, die auch die Gate-Auswahl
benutzt, siehe unten). Alles andere ist ein **Befund**: eine Zuordnung, die enger
ist als die Messung, die Bauform der fünf Fälle. Die Gegenrichtung, ein
Ausschnitts-Eintrag ohne gemessene Eingabe der Klasse, ist ein **Hinweis**,
weil sie Prüfzeit kostet und keine Deckung. Drei Zuschnitts-Entscheidungen:
**prüfen statt herleiten**, damit die Begründungen der Karte stehen bleiben;
**gedrosselt** im pre-commit-Hook für die gestagten Prüfdateien mit
Inhalts-Hash je Datei im unversionierten Messstand
`.git/em4me-zuordnung-messstand.json` (rund anderthalb Sekunden je Messung,
eine bereits gemessene Fassung kostet nichts); und ein **voller Durchgang**
(`--alle --neu --bericht test-berichte/zuordnung-messung.json`) bei Anlass,
etwa nach einem Umbau an Quell-Modulen, weil er die Eingaben einer
ungeänderten Prüfdatei verschiebt; bis zum 2026-11-13 war er der dritte
Sichtungs-Punkt in Schritt 6 der Release-Strecke, gestrichen auf
Entscheidung des Product Owners vom 2026-10-27 (im Wortlaut «Bei den
vier Kürzungsvorlagen folge ich deiner Empfehlung.», Empfehlung pauschal
übernommen). Außerhalb
bleiben, was kein Datei-Zugriff zeigt (Require-Kette der
Test-Konfigurationen, Umgebungsvariablen, Wegwerf-Repositorien) und die
E2E-Specs, deren Messung ein laufendes Programm bräuchte. Die fünf Fälle aus
der L12-Analyse sind als Regressions-Fälle in
`test/unit/zuordnung-pruefen.test.js` am Stand vor ihrer Behebung
nachgestellt.

**Die Messung fährt jede Prüfdatei mit der gemeinsamen Vorbereitung der
Unit-Suite** (seit dem 2026-11-27, `4T-002947`): Die Mess-Konfiguration
`test/vitest.messung.config.mjs` erbt die Vorbereitungs-Liste der
Haupt-Konfiguration und hängt ihre Mess-Datei dahinter. Bis dahin ersetzte
sie die Liste, und eine Prüfdatei, die sich auf die Vorbereitung stützt
(Buch der offenen Zeitgeber, Layout-Funktionen an Text-Bereichen), lief in
der Messung rot, obwohl sie in der Suite grün ist. Wer eine weitere
Prüf-Konfiguration anlegt, die eine Liste der Haupt-Konfiguration ändert,
erbt sie und ergänzt; ersetzt wird nur, was ausdrücklich ersetzt werden
soll. Mit der Umstellung ist die Nummer des Messstands angehoben, damit
jeder Arbeitsbereich jede Prüfdatei beim nächsten Anlass einmal neu misst.

**Struktur-Schnitte nehmen die Regression- und Perf-Specs des berührten
Reviers mit** (Erkenntnis der Release-Abnahme vom 2026-08-13). Verschiebt
ein Vorgang Code, statt ihn zu ändern — Datei-Schnitt, Modul-Umzug,
Umbenennung —, dann gehören zum Prüf-Ausschnitt seiner Klasse zusätzlich
die Specs unter `test/e2e/regression/` und `test/e2e/perf/`, die das
berührte Revier betreffen. Die E2E-Spalte der Tabelle nennt Smoke- und
Funktions-Specs, weil die den geänderten Fall prüfen; ein Struktur-Schnitt
ändert aber gerade keinen Fall, sondern dessen Umgebung, und die beiden
Ordner halten als einzige fest, was in dieser Umgebung schon einmal
schiefgegangen ist. Anlass: Beim Konsolidierungs-Release umfassten die
Task-Ausschnitte durchgängig Smoke- und Funktions-Specs, die beiden Ordner
aber nie; zwei echte Befunde wurden dadurch erst am E2E-Voll-Lauf der
Abnahme sichtbar, beide in Revieren, die geschnitten worden waren. Unter
Windows laufen diese Specs nie am Bildschirm des Rechners, sondern auf dem
abgeschirmten Weg der Tafel im Abschnitt
[«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt).

Die Regel steht bewusst nur hier und nicht in der Klassen-Karte: Ob ein
Vorgang ein Struktur-Schnitt ist, ist eine Eigenschaft des Vorgangs und
nicht seines Datei-Bestands, und die Karte kennt allein Muster. Sie steuert
damit die Läufe, die eine Sitzung selbst startet, sowie den Zuschnitt, den
ein Epic seinen Tasks vorgibt.

**Diese Prüfungen laufen unabhängig vom Änderungs-Umfang**, jede aus
eigenem Grund:

1. **PM-Linter** (0,6 s). Billiger als die Buchführung über sein
   Auslassen; seine Eingabe ist faktisch in jedem Vorgang berührt, weil
   die Commit-Disziplin Status-Wechsel und Eltern-Listen in denselben
   Commit legt; und er prüft bestandsweite Invarianten, die eine einzelne
   geänderte Datei kippen kann.
2. **Überblick-Aggregate** (`ueberblick-aggregate.test.js`). Die
   Merge-Queue erzeugt die Aggregate am Integrationsstand selbst neu; der
   geprüfte Stand entsteht erst dort und ist im abgelieferten Branch gar
   nicht enthalten.
3. **Roadmap-Zuordnung** (`roadmap-zuordnung.test.js`). Eine Anlage ohne
   festgehaltene Antwort ist ein belegter, wiederkehrender Fehlerfall.

**Rückfall auf die vollen Gates**, sobald eines davon zutrifft: Der
Änderungs-Umfang lässt sich nicht ermitteln; mindestens eine geänderte
Datei passt auf kein Muster; die Klassen-Karte selbst,
`scripts/merge-queue.js`, die Gate-Definition `scripts/gate-lauf.js`, die
Auswahl-Funktion `scripts/gate-auswahl.js`, die Basis-Ermittlung des
lokalen Ausschnitts `scripts/gate-ausschnitt.js`, Ablauf-Anteil und
Ablauf-Nachweis `scripts/gate-ablauf-nachweis.js`, der Argument-Schutz
`scripts/gate-lauf-argumente.js`,
eine Test-Konfiguration oder eine Ignore-Datei ist geändert; der Lauf ist
eine Release-Integration (`--release`). Ergänzend gilt fail-closed: eine
Ausnahme in der Auswahl, eine unlesbare Karte und ein leeres
Auswahl-Ergebnis führen ebenfalls auf die vollen Gates, nie auf weniger.
Unter `test/` fallen Konfiguration, Helfer und Fixtures zurück, weil sie
auf fremde Prüffälle wirken, deren Auswahl daraus nicht ableitbar ist; ein
geänderter Prüffall selbst ist seit dem 2026-08-14 die Klasse Ä8 und läuft
als sein eigener Ausschnitt. Die frühere Regel, die jede Änderung unter
`test/` zurückfallen ließ, traf mit 137 von 248 Rückfällen der Erhebung
genau den Vorgang, den die Konvention vorschreibt, nämlich Code-Änderung
samt Regressionstest (Entscheidung des Product Owners vom 2026-08-14).

**Ausnahme für die Klassen-Karte: eine reine Ergänzung um neue Dateien**
(seit 4T-003377, Entscheidung der Steuerung vom 2026-12-23). Die Karte löst
den Rückfall nicht aus, wenn sie gegenüber der Basis nur Einträge in Listen
aufnimmt, die die Auswahl allein erweitern können (Ausschnitte, Datei-Listen,
E2E-Specs, Muster einer Rückfall-Regel), jeder neue Eintrag ein Pfad ohne
Muster-Zeichen ist, dessen Datei in derselben Änderung neu entsteht, und sich
sonst höchstens die Begründungs-Texte (`grund`, `begruendung`, `hinweis`)
ändern; dann laufen statt der vollen Gates die Prüfdateien der Karte im
Ausschnitt mit (`KARTEN_PRUEFUNGEN` in `scripts/gate-karten-vergleich.js`),
und das Protokoll nennt die neuen Einträge. Ob eine Datei neu ist, gilt gegen
den Stand vor dem Lauf; der neue Pfad einer umbenannten Datei ist nicht neu.
Ein Eintrag für eine bestehende Datei, auch eine im Lauf umbenannte,
ein neuer Ausschluss oder ein neues Klassen-Muster (beide können eine neue
Datei aus den vollen Gates in einen kleineren Ausschnitt verschieben), ein
entfernter, verschobener oder umgestellter Eintrag, ein erster Eintrag in
eine bisher leere Liste (eine leere Liste kann selbst den vollen Lauf
auslösen, etwa ein leerer Ausschnitt oder leere Specs bei Pflicht-E2E), eine
im Lauf entfernte Datei, jeder andere
geänderte Wert, eine weitere geänderte Datei der Regel und ein nicht
führbarer Vergleich (alte Karte unlesbar, git-Fehler, Nachhol-Runde der
Queue mit zwei Basen) lassen es beim Rückfall.

Ebenso zurück fällt eine Änderung unter `addon_examples/`. Die
Beispiel-Erweiterung geht nicht in die Anwendung ein, ist aber zugleich
Eingabe des Paket-Scan-Tests, des Render-Plugin-Tests und der E2E-Spec der
externen Erweiterungen sowie Gegenstand der Export-Positivliste. Eine
eigene Klasse hätte für einen selten geänderten Pfad drei Ausschnitte zu
pflegen; der benannte Rückfall ist hier das günstigere Mittel und macht
sichtbar, was sonst still geschähe.

**Mehrere Klassen: die Vereinigung der Ausschnitte** (Entscheidung des
Product Owners vom 2026-07-25). Berührt ein Änderungs-Umfang mehrere
Klassen, läuft die Summe ihrer Prüf-Ausschnitte, weder der Ausschnitt
einer einzelnen Klasse noch pauschal die vollen Gates. Zwei Gründe: Die
Ausschnitte sind nicht ineinander enthalten, weshalb eine „strengste
Klasse" eine geforderte Prüfung fallen ließe. Ein Branch mit
`CHANGELOG.md` (Ä2) und einem Renderer-Modul (Ä4) verlöre nach einer
Rangfolge den Wächter `web-inhalte`, obwohl dieser `CHANGELOG.md` liest.
Und weil die Commit-Disziplin den Status-Wechsel in denselben Commit legt
wie die Umsetzung und die Merge-Queue ihren Aggregat-Commit hinzufügt,
trägt fast jeder Code-Branch zusätzlich Ä1; die Lesart „bei mehreren
Klassen immer volle Gates" beschränkte den Gewinn damit auf reine
Dokumentations-Branches. Ist Ä7 beteiligt, läuft die Voll-Suite, weil das
der Ausschnitt dieser Klasse ist. Gegen die klassenübergreifende
Wechselwirkung, gegen die eine Vereinigung nichts ausrichtet, stehen die
benannten Rückfall-Fälle oben und der turnusmäßige Voll-Lauf.

**Turnusmäßiger Voll-Lauf**, unabhängig von der Klasse: vor jedem Release,
das ohnehin die strengste Stufe fährt, und beim ersten Integrationslauf
eines Kalendertages, seit dem 2026-11-22 einmal je Tag für das ganze
Projekt statt je Arbeitsbereich (Empfehlung pauschal übernommen,
Wortlaut des Auftraggebers vom 2026-11-22). Der zweite Punkt fängt die Fälle, in denen die
Klassen-Zuordnung still veraltet ist, und ist teuer: Gemessen am
2026-11-21 an den Prüfberichten auf SC-027 (Angabe der Steuerung) laufen
die Einzel-Prüfungen rund 3,5 Minuten auf ruhiger Maschine und 14 bis 16
Minuten unter Last, der Lauf mit verschobener Uhr 7,5 beziehungsweise 18
Minuten; ein grüner Voll-Lauf hält die Integrations-Sperre damit rund 12
bis 40 Minuten. Seit dem 2026-11-28 kommt der Mess-Lauf mit erschöpftem
Zerlege-Budget hinzu (`test:zerlege`, Stabilitätsregel 38), gemessen am
selben Tag auf SC-027 mit rund 4 Minuten 40 Sekunden unter Last; die
obere Grenze der Sperr-Dauer wächst damit rechnerisch auf rund 45 Minuten
(nicht als Ganzes neu gemessen; auf ruhiger Maschine ist der Schritt noch
nicht gemessen). Die frühere Angabe von höchstens 87 s je Tag stammte vom
2026-07-25 und gilt nicht mehr. Das
Release-Gate selbst bleibt Pflicht: vor Build und Tag ist die vollständige
Suite (Unit, Snapshot und E2E-Voll-Suite) grün, unter Windows seit dem
2026-11-13 ohne die Unit-Suite, die erst im Release-Lauf der Merge-Queue
nach dem Tag läuft (Abweichung vom bisherigen Grundsatz, Abschnitt
„Prüf-Umfang je Plattform" unten und Release-Strecke, Kapitel 2, Schritt
6). **Seine
einzige Ausnahme:** Berührt der Änderungs-Umfang seit dem vorangegangenen
Release-Tag keine Datei unter `src/` außer `src/shared/build-info.json`,
genügen Smoke-Suite und EXE-Smoke-Test, weil die E2E-Voll-Suite gegen
unveränderte Anwendungs-Dateien läuft und kein anderes Ergebnis liefern
kann als beim vorangegangenen Release. Die Smoke-Suite läuft unter Windows
nie am Bildschirm des Rechners, sondern auf dem abgeschirmten Weg der Tafel
im Abschnitt [«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt);
für den EXE-Smoke-Test startet die Sitzung nichts am Bildschirm des
Rechners, und solange die Tafel keinen abgeschirmten Weg nennt, ist der
Schritt für sie angehalten und wird gemeldet. Ob ein Release ohne den
Start-Test der Sitzung in die Abnahme geht, entscheidet der
Steuerungs-Bereich je Release.

**Kein nachträglicher Voll-Lauf nach einem roten Ausschnitt.** Ein roter
Ausschnitt ist ein Befund und wird behoben; der darauf folgende Lauf ist
ohnehin fällig. Für den Wiederhol-Umfang nach einem punktuellen Fix gilt
die Wiederhol-Regel des Konzepts Test-Strategie und
Qualitätssicherung,
Kapitel 2.

**Lokale Läufe.** `npx vitest related <geänderte Dateien>` gibt schnelle
Rückmeldung (je nach Modul 8 bis 27 s statt rund 73 s), taugt aber **nicht
als Nachweis**: Die Auswahl folgt dem Modul-Graphen, und die
Daten-Kopplungen stehen dort nicht drin. Belegt an zwei Proben —
`vitest related src/i18n/de.json` und `vitest related <PM-Datei>` wählen
**null** Testdateien aus, obwohl mehr als ein Dutzend Wächter genau diese
Dateien lesen. Auch `vitest related src/shared/markdown/markdown.js`
findet die drei Web-Wächter nicht, die das Modul über `build-web.js`
laden. Der Nachweis bleibt der Queue-Lauf. Für den Integrationstest je
Vorgang (Stufe 2) fährt `node scripts/gate-lauf.js ausschnitt` denselben
Ausschnitt lokal, gegen die Basis des Zweigs statt gegen den rebasten
Integrationsstand; auf Zug- und Epic-Zweigen, die die Queue erst mit dem
Release erreichen, ist er der einzige Weg zum Ausschnitt.

**Ablauf-Pflicht des Gates `ausschnitt`** (seit dem 2026-10-14). Das Gate
fährt von sich aus keine Ablauf-Prüfungen. Seine Umfangs-Zeile sagt deshalb
ausdrücklich, ob die berührten Klassen einen Ablauf-Anteil haben: Eine Klasse
hat ihn, wenn ihr Eintrag in der Karte (samt der über `erbt` übernommenen
Klassen) `e2e.pflicht` setzt; die Prüfdateien stehen in `e2e.specs`. Eine
zweite Liste gibt es nicht. Die Zeile nennt im Regelfall wie im Rückfall auf
die vollen Gates entweder «keine Ablauf-Pflicht der berührten Klassen» oder
«Ablauf-Prüfungen nicht enthalten (Klassen …: N Ablauf-Prüfdateien)» samt
dem Kommando `node scripts/gate-lauf.js ausschnitt --ablauf`; sind die
berührten Klassen nicht bekannt (Rückfall ohne Klasse, Karte unlesbar),
heißt sie «Ablauf-Pflicht nicht ermittelbar» mit dem Kommando
`node scripts/gate-lauf.js e2e`. Die Umfangs-Zeile nennt diese Kommandos
unabhängig vom Ort des Laufs; unter Windows außerhalb der Prüfmaschine gilt
für eine Sitzung stattdessen der Weg der Tafel im Abschnitt
[«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt). Der Schalter `--ablauf` fährt den
Ablauf-Anteil als eigenes Gate `e2e (Ausschnitt)` über `npm run test:e2e`
mit der Vereinigung der Prüfdateien aller berührten Klassen; ohne bekannte
Klassen fährt er die vollständige Ablauf-Suite als Gate `e2e`. **Nachweis
am selben Stand:** Nach dem grünen Lauf befragt das Gate die Lauf-Spur
(`scripts/e2e-laufstand.js`), die je Prüfdatei Inhalts-Hash, Ergebnis und
den Produkt-Stand des Laufs führt (Baum-Hash von `src`). Belegbar ist er nur, wenn sich seit dem
Beginn des Laufs nichts geändert hat, was er geprüft hat, siehe
[«Was einen Ablauf-Lauf entwertet»](#was-einen-ablauf-lauf-entwertet). Fehlt für eine Prüfdatei des
Ablauf-Anteils ein grüner Lauf mit ihrem jetzigen Inhalt am jetzigen
Produkt-Stand, endet das Gate rot mit Rückgabewert 1, nennt die Dateien
samt Grund (nie gelaufen, rot, Inhalt geändert, Stand abweichend, Stand
unbekannt, `src` ungesichert) und das Kommando, das den Nachweis
herstellt; ohne bekannte Klassen gilt das fail-closed für die vollständige
Suite. Ohne Ablauf-Pflicht entfällt die Prüfung. Grund ist die Bedingung E1
der Release-Strecke,
Kapitel 2: Der Epic-Abschluss-Test gilt erst mit gelaufenen
Ablauf-Prüfungen am selben Produkt-Stand als grün. Unter Windows läuft der
Ablauf-Anteil nie am Bildschirm des Rechners: Der Aufruf mit `--ablauf` ist
für eine Sitzung dort nicht zulässig, ebenso `node scripts/gate-lauf.js e2e`;
den abgeschirmten Weg, den Lauf in der Prüfmaschine mit anschließendem
Nachweis, nennt die Tafel im Abschnitt
[«Abgeschirmte Wege je Schritt»](#abgeschirmte-wege-je-schritt).

**Stand der Umsetzung: scharf seit dem 2026-08-14.** Die Karte aus
Pfad-Mustern liegt als `scripts/aenderungsklassen.json` und ist die
maschinenlesbare Fassung der Tabelle oben; `scripts/gate-auswahl.js` wertet
sie als reine Funktion aus, ohne Git- und ohne Dateisystem-Zugriff; der
Meta-Test `test/unit/aenderungsklassen.test.js` hält die Karte in beide
Richtungen gegen den realen Bestand, also jede Testdatei einem Ausschnitt
zugeordnet oder mit Begründung ausgenommen und jeder versionierte Pfad auf
mindestens einem Muster. Die Merge-Queue **wählt** danach ihren
Gate-Umfang: Format und Lint laufen nur, wenn die Klasse sie verlangt,
statt der vollen Suite läuft der Ausschnitt, und Klassen mit Modul-Graph
hängen einen zusätzlichen `vitest related`-Lauf an. Der Modul-Graph grenzt
dabei innerhalb einer Klasse weiter ein und ist nie alleinige Grundlage.
Das Protokoll nennt den **tatsächlich ausgeführten** Umfang, damit ein
grüner Teil-Lauf nicht als grüner Voll-Lauf gelesen werden kann.

**Seit dem 2026-09-07 kommt bei diesen Klassen die statische Import-Kette
hinzu** (`scripts/import-kette.js`): Der Ausschnitt nimmt zusätzlich die
Prüfdateien auf, die eine geänderte Datei über ihre Import-Kette erreichen.
Anlass ist eine gemessene Lücke: `vitest related` folgt **keiner
`require`-Kante**, und da `scripts/` CommonJS ist, ist das dort der
Normalfall. Am 2026-09-07 galten dadurch **78 der 321 Prüfdateien** — 24 %
des Bestands, 1031 Paare aus Prüfdatei und Quellpfad — über die Kette als
gedeckt, ohne bei einer Änderung ihres Gegenstands je zu laufen; die
Zuordnungs-Prüfung sagte «gedeckt», wo der Lauf nichts fand. Die Ursache ist
**nicht** auf `createRequire` beschränkt, wie zunächst vermutet: Nur 11 der
78 benutzen es überhaupt, und es genügt eine `require`-Kante irgendwo in der
Kette.

Der Product Owner hat am 2026-09-07 entschieden, den **Lauf an die Erkennung**
anzugleichen statt umgekehrt: Die Gegenrichtung hätte nur die Buchführung
berichtigt — die 78 Prüfdateien liefen weiterhin nicht. Preis, ebenfalls
gemessen: je geändertem Quellpfad zusätzlich im Median 4, im Mittel 7,7 und
höchstens 25 Prüfdateien, dazu rund eine Sekunde für die Ketten-Bildung je
Auswahl. Der `vitest related`-Lauf bleibt **daneben** bestehen und wird nicht
ersetzt: Er findet, was Vite auflöst und eine Textanalyse nicht sieht. Beide
Richtungen derselben Kante — die Zuordnungs-Prüfung fragt vorwärts, die
Gate-Auswahl rückwärts — liegen seither in **einem** Modul, weil ihr
Auseinanderlaufen der Befund war.

Entschieden wurde die Scharfschaltung auf einer Auswertung aller 439
Integrations-Vorgänge seit Beginn des Schattenbetriebs: kein einziger
unbekannter Pfad, und die erkannten Klassen entsprachen dem realen
Änderungs-Umfang (4T-000744).

**Not-Aus.** `node scripts/merge-queue.js <branch> --volle-gates` erzwingt
Format, Lint und die vollständige Suite ohne Code-Änderung und ohne
Kenntnis der Karte; dieselbe Wirkung hat die Umgebungsvariable
`EM4ME_VOLLE_GATES=1`, mit der ein Clone sie dauerhaft setzen kann. Er ist
die Rückfallebene, falls die Auswahl im Betrieb auffällig wird.

**Turnusmäßiger Voll-Lauf.** Der erste Integrationslauf eines
Kalendertages fährt unabhängig von der Klasse die vollen Gates; ebenso
jede Release-Integration (`--release`). Verglichen werden Kalendertage und
nicht Datei-Zeiten gegen die Uhr, weil ein mtime-Vergleich gegen
`Date.now()` unter Windows nachweislich brüchig ist (Befund aus 4T-000729).
Seit dem 2026-11-22 gilt der Tageslauf für das ganze Projekt (4T-002799,
Empfehlung pauschal übernommen, Wortlaut des Auftraggebers vom 2026-11-22): Die Marke
`voll-lauf-tag.json` liegt am gemeinsamen Ablage-Ort neben der
Integrations-Sperre und nennt Kalendertag in UTC, geprüften Stand,
Rechner, Bereich und Zeitpunkt. Gesetzt wird sie nur nach einem grünen
vollen Lauf, und zwar erst nach dem erfolgreichen Push, nachdem die
Eigentums-Prüfung bestätigt hat, dass dieser Lauf die Integrations-Sperre
hält, und vor deren Freigabe, atomar über eine Zwischendatei und
Umbenennen. Ein roter Lauf setzt sie nie, ebenso wenig einer, der nach
grünen Gates abbricht (Sperre übernommen, Nachholen abgewiesen, Push
gescheitert); der nächste Lauf fährt dann erneut voll. Ist der Ablage-Ort nicht
erreichbar oder die Marke unlesbar, gilt der Voll-Lauf als fällig (fail
closed). Release-Integration, Rückfall und Not-Aus fahren unabhängig von
ihr voll. Das Protokoll der Auswahl nennt in jedem Lauf, ob die Marke für
heute gesetzt ist und von wem. Allein die Merge-Queue liest und schreibt
sie; der lokale Gate-Weg liest und schreibt sie nicht. Die frühere Marke im
`.git`-Verzeichnis jedes Integrations-Clones wird nicht mehr gelesen.
Prüffälle legen ihre Marke neben ihrer eigenen Sperre im Wegwerf-Ordner
ab (`test/unit/voll-lauf-marke.test.js`); ein Prüffall mit eingespeisten
Gates, der weder Sperre noch Marke umlenkt, bekommt keinen Ort und
berührt die gemeinsame Marke nicht.
Seit dem 2026-10-02 gehört zu den vollen Gates der
Wanduhr-Wächter `test:uhr` (Stabilitätsregel 33): ein zweiter Lauf der
Unit-Suite mit verschobener Uhr, gemessen rund drei Minuten; der Not-Aus
erzwingt ihn mit, der gewählte Ausschnitt fährt ihn nicht über den Bestand.
Seit dem 2026-11-28 folgt ihm als letztes der Mess-Lauf `test:zerlege`
(Stabilitätsregel 38): die Prüfdateien mit Editor-Bezug ein weiteres Mal
mit erschöpftem Zerlege-Budget, gemessen am 2026-11-28 am Gate-Weg auf
SC-027 rund 4 Minuten 40 Sekunden (277 s Wanduhr, während Läufe anderer
Bereiche auf dem Rechner liefen; 5503 Fälle in 275 Prüfdateien); der
Not-Aus erzwingt auch ihn mit, der gewählte Ausschnitt fährt ihn nicht
über den Bestand.

**Geänderte Prüfdateien unter den Bedingungen der vollen Gates** (seit dem
2026-11-29, `4T-002981`). Der gewählte Ausschnitt fährt jede geänderte oder
neue Prüfdatei der Einzel-Prüfungen (`test/unit/**/*.test.js`, dieselbe
Endung, die die Suite aufnimmt) nach dem Ausschnitt-Lauf noch zweimal: als
Gate `test (geänderte Prüfdateien, verschobene Uhr, N Pfade)` mit der
Verschiebung des Wanduhr-Wächters und, wenn sie Editor-Bezug hat, als Gate
`test (geänderte Prüfdateien, erschöpftes Zerlege-Budget, N Pfade)`; der
Name nennt die Zahl der Pfade, die dieses Gate fährt, bei geteiltem Aufruf
mit vorangestelltem Stapel (`… 1/2, N Pfade`). Editor-Bezug
heißt dasselbe wie im Mess-Lauf der vollen Gates: Die Datei liegt unter
`test/unit/renderer/`, bindet `@codemirror/` wörtlich ein oder ist die
Positiv-Kontrolle des Schalters (`hatEditorBezug` in
`scripts/gate-zerlege.js`). Gefahren werden nur diese Dateien, nie der
Bestand; eine gelöschte Prüfdatei fällt weg, und ohne geänderte Prüfdatei
entsteht kein zusätzliches Gate. Merge-Queue und lokaler Gate-Weg
(`node scripts/gate-lauf.js ausschnitt`) fahren dasselbe, weil beide ihre
Gate-Liste aus `gatesFuer` beziehen; das Protokoll der Auswahl nennt die
Regel und die Zahl der Prüfdateien im Änderungs-Umfang (zu der gelöschte
zählen), der Name jedes Gates die Zahl der gefahrenen; steht allein eine
gelöschte Prüfdatei im Umfang, sagt der Satz, dass kein Gate entsteht. Die Läufe schreiben nach
`test-berichte/unit-uhr.json` und `test-berichte/unit-zerlege.json` und
lassen den Bericht des Ausschnitt-Laufs stehen. Bauart:
`scripts/gate-bedingungen.js`.

**Warum.** Beide Bedingungen liefen bis dahin nur in den vollen Gates.
Eine neue Prüfdatei, die eine von beiden nicht bestand, ging in ihrer
eigenen Integration grün durch und machte erst den nächsten vollen Lauf
rot, gleich aus welchem Bereich; das geschah binnen einer Woche zweimal
(2026-11-24 und 2026-11-28 je eine Prüfdatei unter verschobener Uhr), und
der Bau des Mess-Laufs fand am 2026-11-28 zwei Prüfdateien mit sieben
Fällen, die unter erschöpftem Budget rot waren und unbemerkt in den
Hauptstand gekommen waren.
**Mehraufwand,** gemessen am 2026-11-29 am Gate-Weg auf SC-027 im laufenden Betrieb des Tages (die Last anderer Läufe auf dem Rechner ist nicht gemessen): eine geänderte Prüfdatei ohne Editor-Bezug 4,8 s zusätzlich zu den 5,0 s ihres Ausschnitt-Laufs; zehn geänderte Prüfdateien, davon vier mit Editor-Bezug, 43,2 s mit verschobener Uhr und 7,1 s mit erschöpftem Budget zusätzlich zu 49,6 s. Als Faustwert kosten die zusätzlichen Läufe noch einmal so viel wie der Lauf der geänderten Prüfdateien selbst.
**Grenze:** Gefahren wird die geänderte Prüfdatei, nicht jede Prüfdatei,
die von einer geänderten Hilfsdatei abhängt; eine Änderung an einem Helfer
unter `test/` fällt ohnehin auf die vollen Gates zurück, in denen beide
Bedingungen über den Bestand laufen.

## Prüf-Umfang je Plattform

**Diese Festlegung und die Änderungsklassen oben gehören zusammen gelesen.** Die Klasse beantwortet, **welcher Ausschnitt** der Suite ein Vorgang braucht; dieser Abschnitt beantwortet, **auf welcher Plattform** er läuft. Beide Fragen sind unabhängig: Ein Ä1-Vorgang bleibt Ä1, gleich wo er geprüft wird.

Festgelegt am 2026-08-28 durch den Product Owner (Vorgang 4T-001251), auf der Grundlage **gemessener** Werte aus dem ersten Linux-Betrieb und nicht aus Schätzungen.

### Die vier Größen

1. **Haupt-Plattform ist Windows.** Sie trägt die **vollständige** Suite ohne Ausnahme. In der Release-Strecke läuft ihre Unit-Suite seit dem 2026-11-13 nicht mehr in Schritt 6, sondern im Release-Lauf der Merge-Queue mit vollen Gates am endgültigen Stand (Entscheidung des Product Owners vom 2026-10-27, im Wortlaut «Bei den vier Kürzungsvorlagen folge ich deiner Empfehlung.», Empfehlung pauschal übernommen); der Umfang bleibt vollständig, nur der Ort wechselt, und weil dieser Lauf nach dem Tag liegt, fällt ein Befund allein der Windows-Unit-Suite erst nach Bau und Abnahme auf (Abweichung vom bisherigen Grundsatz «vollständige Suite vor dem Bau»). Jede Prüfung, die irgendwo läuft, läuft hier. Am Stamm-Rechner fährt ihr Ablauf-Lauf seit dem 2026-10-26 in der virtuellen Maschine des Rechners (Unterabschnitt «Das Kommando», Anforderung `4S-001112`); dieser Lauf **ist** der Windows-Lauf der Release-Abnahme und kein zusätzlicher. Die Unit-Suite bleibt am Rechner; die Abnahme an der gebauten Programmdatei läuft in der Prüfmaschine.
2. **Je weiterer freigegebener Plattform läuft der vollständige Ausschnitt**, also Unit-Suite **und** E2E-Suite. Die Beschränkung auf die Unit-Suite ist ausdrücklich **verworfen**: Alle drei Produkt-Befunde des ersten Linux-Laufs am 2026-08-28 lagen in der E2E-Suite, keiner in der Unit-Suite. Wer dort kürzt, prüft genau den Teil, der ohnehin plattformneutral ist.
3. **Die Prüfung an der gebauten Programmdatei bleibt für Windows die Regel und findet auf weiteren Plattformen nur bei Anlass statt — und was ein Anlass ist, sagt ein benannter Auslöser-Katalog, nicht das Ermessen der Release-Sitzung** (Entscheidung des Product Owners vom 2026-09-03, Weg 3 aus `4T-001382`; bis dahin stand hier ein Prosa-Urteil, dem die Release-Strecke mit «eine Strecke je ausgelieferter Bezugs-Form» widersprach, und bei `1.125.1` entschied die Anordnung des Product Owners statt des Regelwerks). Wer unter Windows prüft, sagt die Entscheidungs-Matrix der Leitdatei, Zeile 19: seit dem 2026-11-21 die Abnahme-Sitzung mit Abnahme-Bericht; der Auftraggeber prüft nachträglich in Stichproben. Eine Prüfung auf einer weiteren Plattform nimmt bei Anlass der Auftraggeber vor, bis es für sie einen Bedienweg der Abnahme-Sitzung gibt. Ein Anlass liegt vor, sobald **einer** der folgenden Auslöser zutrifft: **(a)** Bau-Ziele und Bau-Konfiguration (`build/**`, `scripts/build-*.js`); **(b)** Datei-Zuordnung (Dateitypen, Protokoll-Registrierung); **(c)** Desktop-Einbindung (Menü- und Start-Einträge, Icons, Autostart); **(d)** Pfad- und Dateisystem-Verhalten des Haupt-Prozesses (plattformgebundene Zweige unter `src/main/**`, Groß-/Kleinschreibung, Symlinks, Berechtigungen); **(e)** jede Änderung am `build`-Block der `package.json`; dazu **(f)** ein Befund des automatisierten Laufs auf der Plattform, der eine Sicht-Prüfung braucht. Trifft keiner zu, genügt die Windows-Strecke, und der Sammeltask hält das mit dem geprüften Katalog fest («kein Auslöser, a bis f geprüft»). Fünf der sechs Auslöser sind am Release-Diff erkennbar; eine maschinelle Stütze ist deshalb möglich und bewusst noch nicht gebaut — erst wenn sich der Katalog an zwei Releases bewährt hat, lohnt ein Werkzeug, das die Auslöser aus dem Diff vorschlägt, und (f) bleibt ohnehin ein Urteil. Grund: Der gründliche manuelle Durchgang vom 2026-08-26 fand drei Befunde und **keinen** der drei, die die automatisierte Suite zwei Tage später fand. Beide Prüf-Arten sehen Verschiedenes; die manuelle ist die teurere und gehört dorthin, wo sie allein etwas leisten kann.
4. **Ausgelöst wird der Lauf von jedem Release mit Produkt-Code-Anteil.** Ein Release ohne ihn kann die Plattform nicht brechen und löst deshalb keinen Lauf aus.

**Epic-Tor** (seit dem 2026-10-14). Enthält der Diff eines Epics neue oder geänderte Prüfdateien oder Test-Helfer, also die Klasse Ä8 oder den Rückfall «Test-Konfiguration, Helfer oder Fixtures» der Klassen-Karte, läuft der Epic-Abschluss-Test zusätzlich einmal im Linux-Prüfstand:

```bash
node scripts/test-linux-docker.js ausschnitt
```

Damit fällt eine Plattform-Annahme einer neuen Prüfdatei am Epic-Tor auf und nicht erst im Linux-Lauf der Release-Strecke, wo sie unter gehaltener Release-Sperre die Sitzung trifft, die sie nicht verursacht hat; zwei solche Fälle im Oktober 2026 (Freigabe-Adressen in Windows-Schreibweise, ein Hook ohne Ausführungsrecht) gaben den Anlass. Das Gate fährt dort denselben Prüf-Ausschnitt der Änderungsklasse wie auf der Haupt-Plattform, aus der Kopie im Container-Dateisystem, die das Git-Verzeichnis für die Basis-Ermittlung trägt; `--basis <ref>` wird durchgereicht. **Grenze:** Den Ablauf-Nachweis des Gates (Absatz «Ablauf-Pflicht des Gates `ausschnitt`») prüft der Container nicht, weil die Kopie `src` wegen der Datei-Rechte als geändert sehen kann; die Umfangs-Zeile sagt «Ablauf-Nachweis im Linux-Prüfstand nicht geprüft; er gilt auf der Haupt-Plattform», und der Nachweis bleibt Pflicht des Laufs unter Windows. Der Preis ist ein Container-Lauf des Ausschnitts je solchem Epic, die Kopie des Arbeitsbaums kostet dabei gemessen 86 bis 290 Sekunden. Die vier Größen oben bleiben unberührt: Der Lauf am Epic-Tor ersetzt den Linux-Lauf der Release-Strecke nicht. Herkunft: Empfehlung der Sitzung, pauschal übernommen mit dem Mandat des Product Owners vom 2026-10-14 für Block C und D (ohne Nachfragen).

### Wie eine Plattform in die Menge kommt und sie verlässt

Die Festlegung spricht bewusst von **freigegebenen Plattformen** und nicht von Windows und Linux: Eine Plattform tritt mit ihrer **ersten Auslieferung** ein und mit ihrer **Zurückstellung** aus, beides durch Entscheidung des Product Owners im Zielbild. Damit trägt der Abschnitt eine dritte Plattform, ohne umgeschrieben zu werden, und schrumpft von selbst, solange macOS zurückgestellt ist.

**Benannte Grenze unter Linux (seit dem 2026-09-23, Vorgang zum Absichts-Protokoll `4T-001823`):** Der Schreibweg der Datenbank-Aufträge schreibt jede Datei vor dem Wirksamwerden durch, das Verzeichnis dagegen nicht, weil Windows das Durchschreiben eines geöffneten Verzeichnisses verweigert. Unter Linux bleibt ein neuer Verzeichnis-Eintrag damit ohne ausdrückliches Durchschreiben; ein Stromausfall genau im Augenblick des Speicherns kann einen Vorgang liegen lassen, den der Wiederanlauf beim nächsten Speichern oder Öffnen des Bereichs zu Ende schreibt. Das Handbuch nennt die Einschränkung im Kapitel «Speichern durch die Anwendung» der Datenbank-Seite. Ein Prüffall dafür fehlt bewusst: Ein Stromausfall lässt sich im Container nicht nachstellen, und der Wiederanlauf selbst ist plattformneutral geprüft.

### Das Kommando

Je Plattform gibt es ein Kommando für die Läufe außerhalb des Rechners: für Linux den Container, für den Windows-Ablauf-Lauf am Stamm-Rechner die virtuelle Maschine. Beide folgen demselben Weg: Kopie des Stands, dort derselbe Gate-Weg, Bericht und Belege zurück in den Arbeitsbaum.

**Linux im Container:**

```bash
node scripts/test-linux-docker.js e2e
```

Gate-Namen (`format:check`, `lint`, `test`, `e2e`, `alle`, seit dem 2026-10-14 auch `ausschnitt` für das Epic-Tor oben) werden unverändert an `scripts/gate-lauf.js` im Container durchgereicht; es fällt dort dasselbe Kommando wie auf der Haupt-Plattform. `--basis <ref>` gilt allein für das Gate `ausschnitt` und geht an dessen Basis-Ermittlung; den Ablauf-Nachweis dieses Gates prüft der Container nicht. `--nur <muster>` fährt einen einzelnen Fall und ist der Diagnose-Weg, wenn ein roter Fall nach der Leiter unten isoliert nachzuprüfen ist. **Der Schalter gilt allein für das Gate `e2e`**, wo das Muster an den E2E-Lauf weitergereicht wird; zusammen mit einem anderen Gate — auch wenn `e2e` daneben steht — endet der Aufruf vor dem ersten Docker-Aufruf mit einer Meldung, statt das volle Gate zu fahren. Für das Unit-Gate gibt es diesen Weg damit nicht. Voraussetzung ist Docker; ein Kaltstart von Docker Desktop braucht mehrere Minuten, bevor der Dienst antwortet.

**Windows in der virtuellen Maschine** (seit dem 2026-10-26, Anforderung `4S-001112`):

```bash
node scripts/test-windows-vm.js e2e
```

Das Werkzeug fährt **die Gates `e2e` und `ausschnitt`**; ein anderes Gate, mehr als ein Gate und ein Aufruf ohne Gate enden vor dem ersten Schritt mit einer Meldung, weil Unit-Suite und Sammel-Gate am Rechner über `node scripts/gate-lauf.js` laufen. In der Maschine fällt dasselbe Kommando wie am Rechner, `node scripts/gate-lauf.js e2e`, in einer angemeldeten Windows-Sitzung, deren Fenster auf keinem Bildschirm des Rechners erscheinen. Vor jedem Lauf räumt das Werkzeug Arbeitsspeicher frei, setzt die Maschine auf einen Wiederherstellungspunkt zurück und kopiert den Arbeitsbaum hinein; das Protokoll nennt Rüstzeit («Ruestzeit bis zum ersten Gate»), Dauer des Gates und Wanduhr des Laufs. `--nur <muster>` ist der Diagnose-Weg wie beim Linux-Prüfstand: In der Maschine fällt dann `npm run test:e2e -- <muster>` statt des Gate-Wegs, ohne Sicherung der Rot-Belege. Seit dem 2026-11-25 ist der Schalter wiederholbar, je Muster ein eigenes `--nur`, etwa `node scripts/test-windows-vm.js e2e --nur test/e2e/smoke --nur tabelle.spec.js:42`; alle Muster laufen in einem Lauf und zahlen die Rüstzeit einmal. Jedes Muster wird einzeln gegen die Steuerzeichen von `cmd.exe` geprüft, und ein Muster mit Leerzeichen wird abgewiesen, weil die Muster mit Leerzeichen getrennt in die Maschine reisen.

**Teil-Ablauf: das Gate `ausschnitt` in der Maschine** (seit dem 2026-11-25). `node scripts/test-windows-vm.js ausschnitt [--basis <ref>]` fährt den Ablauf-Anteil des Prüf-Ausschnitts eines Zweigs, nicht die ganze Suite. Der Rechner bestimmt die Ablauf-Prüfdateien mit derselben Auswahl wie `node scripts/gate-lauf.js ausschnitt`, also gegen dieselbe Basis und nach derselben Klassen-Karte; die Maschine fährt nur diese Dateien, und der Rechner nimmt den Bericht nach dem Rückweg in die Lauf-Spur auf. Zu den Dateien der Ablauf-Pflicht kommen die geänderten Ablauf-Prüfdateien des Zweigs hinzu: Sie stehen als Klasse Ä8 selbst im Ausschnitt, das Gate am Rechner fährt sie aber nie, und unter Windows liefen sie sonst erst im Voll-Lauf der Release-Strecke. Sie kommen aus dem Änderungs-Umfang gegen die Basis, deshalb auch dann, wenn eine Klasse mit voller Suite die Datei-Liste der Auswahl leert. Drei Fälle: Gibt es weder Ablauf-Pflicht noch geänderte Ablauf-Prüfdateien, endet das Werkzeug mit Rückgabewert 0, ohne die Maschine zu prüfen oder zu belegen. Sind die Dateien bekannt, fahren sie in der Maschine unter dem Maschinen-Gate `e2e-ausschnitt`; seit dem 2026-12-23 übergibt die Maschine sie als Datei-Liste, `npm run test:e2e -- --test-list test-berichte/ausschnitt-liste.txt .spec.js`, und nicht mehr als Argumente. Playwright liest ein Datei-Argument als regulären Ausdruck und prüft ihn unter Windows gegen den Pfad mit Rückstrichen und gegen die Datei-URL mit Prozent-kodierten Umlauten; eine Prüfdatei mit Umlaut im Namen traf so nie und fiel am 2026-12-04 ohne Meldung aus dem Lauf. Die Liste vergleicht wörtlich, je Zeile ein Pfad relativ zu `test/e2e`. Das Muster `.spec.js` hinter der Liste trifft jede Prüfdatei und schränkt nichts ein; es macht den Aufruf für den unveränderten Pflicht-Zugang als gezielten Lauf kenntlich. **Eine übergebene, aber nicht gefahrene Datei macht den Lauf rot:** Nach dem Rückweg vergleicht der Rechner die übergebenen Dateien mit denen des Berichts, unabhängig von Schrägstrich oder Rückstrich und von der Unicode-Form; fehlt eine, nennt er jede mit «uebergeben, aber nicht gefahren», endet mit einem Rückgabewert ungleich 0, auch wenn alle gefahrenen Fälle grün sind, und sichert den Bericht als Beleg. Fehlt der Bericht nach dem Rückweg oder ist er nicht auswertbar, ist der Teil-Ablauf ebenso rot, weil Playwright eine leere Auswahl über die Liste nicht selbst meldet. Ist die Ablauf-Pflicht nicht ermittelbar, trägt ein Dateiname ein Zeichen, das der Weg in die Maschine abweist, oder wäre die Liste länger als 7500 Zeichen, fährt die Maschine die volle Ablauf-Suite über den Gate-Weg; das Protokoll nennt den Grund. Die Grenze stammt aus der Zeit, als die Dateien als Argumente über die Kommandozeile von `cmd.exe` mit höchstens 8191 Zeichen reisten; seit der Datei-Liste trägt sie diesen Grund nicht mehr, bleibt aber bis zu ihrer Überprüfung stehen, weil ihr Rückfall die volle Suite und damit die sichere Richtung ist. Alle Ablauf-Prüfdateien zusammen waren am 2026-11-25 rund 10 400 Zeichen lang. `--nur` und `--programmdatei` gelten nicht mit dem Teil-Ablauf, `--basis` allein mit ihm; lässt sich eine ausdrücklich genannte Basis nicht auflösen, bricht das Werkzeug mit Rückgabewert 2 ab, ohne die Maschine zu belegen, statt die volle Suite zu fahren. Weil der Teil-Ablauf in der Maschine am Gate-Weg vorbeiläuft, sichert der Rechner einen roten Bericht selbst unter `test-berichte/rot/` im Namensschema des Gate-Wegs. Die letzte Zeile des Laufs nennt das Kommando für den Nachweis am Rechner, `node scripts/gate-lauf.js ausschnitt` mit derselben Basis. Die Liste der Gates, die die Maschine annimmt, steht im Werkzeug, in `fahren.ps1` und in `lauf.ps1`; ein Prüffall hält ihren Gleichlauf fest.

**Nur-Muster werden zweimal geprüft** (seit dem 2026-12-23). `node scripts/test-windows-vm.js e2e --nur <muster>` bleibt ein Muster-Aufruf, und Playwright meldet ein Muster ohne Treffer nur, wenn der ganze Lauf leer bleibt. Das Werkzeug stellt deshalb die Lesart von Playwright am Rechner nach, bevor es die Maschine belegt: Trifft ein Muster keine Ablauf-Prüfdatei des Arbeitsbaums (versioniert oder neu und nicht von Git ignoriert; die Maschine bekommt den Arbeitsbaum), oder verfehlt es unter Windows eine Datei, die es dem Pfad nach meint, bricht es mit Rückgabewert 2 ab und nennt das Muster. Das zweite trifft jedes Muster mit Schrägstrich und Umlaut, etwa `funktionen/vor-und-zurück`; die Meldung nennt den Umweg, das Muster ohne den Teil ab dem Umlaut (`funktionen/vor-und-zur`) oder ohne Verzeichnis-Anteil (`vor-und-zurück`). Nach dem Rückweg muss jedes Muster mindestens eine Datei des Berichts treffen; sonst nennt das Werkzeug es mit «Muster ohne Treffer im Bericht» und endet mit einem Rückgabewert ungleich 0.

**Zwei Wiederherstellungspunkte und Abschalten nach dem Lauf** (seit dem 2026-11-25, Entscheidung des Product Owners vom 2026-10-27, Empfehlung pauschal übernommen). Der Punkt «sauber» aus dem Aufsetzen kennt kein `node_modules`; ein Lauf von dort fährt in der Maschine `npm ci`, im Betrieb bis zu einer halben Stunde. Nach einem solchen Lauf mit erfolgreichem `npm ci` setzt das Werkzeug den zweiten Punkt «pakete»: dieselbe Maschine mit `node_modules`, ohne Auftrag, Protokoll, Marke, Kopie des Stands und Programmdatei des Laufs. Die Prüfsumme der `package-lock.json`, mit der er entstand, steht im Steckbrief der Maschine. Vor jedem Lauf vergleicht das Werkzeug sie mit der `package-lock.json` des Arbeitsbaums: Ist sie gleich, setzt es auf «pakete» zurück, und `npm ci` entfällt. Ist sie verschieden, fehlt der Punkt «pakete» oder scheitert das Zurücksetzen dorthin, setzt es auf «sauber» zurück. Das Protokoll nennt den gewählten Punkt samt Grund, «npm ci in der Maschine entfaellt», das neue Setzen von «pakete» und einen Befund, wenn es unterbleibt. Ein Aufsetzen oder Erneuern der Maschine schreibt den Steckbrief neu und verwirft damit den Punkt «pakete»; der nächste Lauf geht von «sauber» aus. Nach jedem Lauf, auch nach einem Abbruch, schaltet das Werkzeug die Maschine ab, damit sie keinen Arbeitsspeicher des Rechners belegt; die Zeile «Maschine nach dem Lauf abgeschaltet» sagt, ob es gelang. Ein gescheitertes Abschalten ist ein Befund und ändert den Rückgabewert nicht. Fehlt eine Vorbedingung, bleibt die Maschine unberührt und wird auch nicht abgeschaltet. `--sperr-zustand <belegt|frei|unbekannt>` erzwingt den Sperr-Zustand für einen Nachweis; ohne den Schalter liest das Werkzeug die Release-Sperre am Rechner und reicht sie als `EM4ME_RELEASE_SPERRE` in die Maschine, die den Ablage-Ort nicht erreicht, wie beim Container (Abschnitt «Linux-Prüfumgebung im Container», Absatz «Sperr-Zustand im Container»).

**Voraussetzungen** sind PowerShell 7, Hyper-V-Verwaltungsrechte und die Maschine samt Wiederherstellungspunkt und Steckbrief, aufgesetzt mit `pwsh -File scripts/windows-vm-aufsetzen.ps1`. Die Einrichtung schaltet seit dem 2026-12-22 in der Maschine den Entwicklermodus von Windows ein, damit die Lauf-Aufgabe ohne erhöhte Rechte Verknüpfungen anlegen kann. Die Lauf-Aufgabe bleibt eingeschränkt, und am Rechner ändert sich nichts. **Seit dem 2026-12-23 trägt der Steckbrief den Stand der Einrichtung** (Feld `einrichtungStand`, Zähler `$script:EinrichtungStand` in `scripts/pruefstand-windows/gemeinsam.ps1`, Stand 2 mit dem Entwicklermodus): Trägt eine Maschine einen kleineren Stand als der Clone, der den Lauf fährt, erneuert das Werkzeug sie vor dem Lauf wie bei der Frist, im Ablauf-Lauf wie in `abnahme-maschine.js beginnen`. Ein Zähler statt einer Prüfsumme, weil sich die Clones eines Rechners eine Maschine teilen: Ein Clone mit älterem Stand erneuert nicht zurück, er meldet nur, dass er nachziehen sollte. Eine Maschine ohne das Feld, also jede vor diesem Tag aufgesetzte, bleibt unberührt, und jeder Lauf nennt den Handgriff `pwsh -File scripts/pruefstand-windows/erneuern.ps1`; ihre Erneuerung legt die Steuerung des Rechners auf eine Zeit, damit sich nicht alle Maschinen beim ersten Lauf nach der Einführung zugleich erneuern. Wer `einrichten-in-maschine.ps1` oder `autounattend.xml` ändert, erhöht den Stand in `gemeinsam.ps1` und in `vorbedingungen.js` (`EINRICHTUNG_STAND`) und trägt die neue Fassung im Wächter `test/unit/pruefstand-maschinen-dateien.test.js` nach, der sonst rot wird; eine Änderung an der Maschine aus `scripts/windows-vm-aufsetzen.ps1` erhöht ihn ebenso, von Hand. Zugang und Steckbrief liegen am Rechner unter `%LOCALAPPDATA%\em4me-pruefstand\`, seit dem 2026-11-22 je Name der Maschine: Die Maschine `em4me-pruefstand-win` behält `zugang.xml` und `maschine.json`, damit ein Clone mit älterem Werkzeug-Stand sie weiter findet; jede Maschine mit anderem Namen (Aufsetzen mit `-Name <name>`) bekommt `zugang-<name>.xml` und `maschine-<name>.json` im selben Ordner, den Namen klein geschrieben. Nennt der Steckbrief am Ort einer Maschine eine andere, bricht das Aufsetzen ab, bevor es etwas anlegt, und die Erneuerung entfernt dann die alte Maschine nicht. Fehlt eine der Voraussetzungen, endet das Werkzeug vor dem ersten Schritt an der Maschine mit Rückgabewert 2, nennt je Lücke den Handgriff und startet am Rechner nichts; die Frist der Evaluierungsfassung ist keine Vorbedingung: Bleiben höchstens fünf Tage oder ist sie abgelaufen, setzt das Werkzeug die Maschine vor dem Lauf selbst neu auf (`scripts/pruefstand-windows/erneuern.ps1`, rund 20 Minuten, ohne Warnung und ohne Rückfrage, Anordnung des Product Owners vom 2026-10-25) und fährt danach den Lauf; **einen Rückfall auf einen Lauf am Bildschirm des Rechners gibt es nicht.** Wie die Release-Strecke darauf antwortet, regelt sie selbst (Release-Strecke, Kapitel 2, Schritt 6): Sie hält an und meldet.

**Die Maschine des Ablauf-Laufs gibt es einmal je Rechner, ein Lauf zur Zeit.** Eine weitere Maschine mit eigenem Namen, etwa für die Abnahme, hat eigenen Zugang, eigenen Steckbrief und eigene Marke. Die Abnahme-Maschine heißt `em4me-abnahme-win`; liegt ihr Steckbrief auf dem Rechner, nimmt `scripts/abnahme-maschine.js` sie ohne Angabe von selbst, sonst die Maschine des Ablauf-Laufs (Schalter `--maschine` und Umgebungs-Variable `EM4ME_ABNAHME_MASCHINE` gehen vor). Die Slot-Clones eines Rechners teilen sie. Belegt wird sie über die Marke `%ProgramData%\em4me-pruefstand\belegt.json` mit Arbeitsbereich, Zweig, Beginn und Prozess-Kennung; ein zweiter Aufruf während eines Laufs endet mit der Belegt-Meldung, die den belegenden Bereich nennt, und Rückgabewert 2. Eine Marke, deren Prozess nicht mehr lebt, gilt als verwaist. Der Linux-Lauf im Container ist davon nicht berührt, beide laufen gleichzeitig.

**Zweiter Gebrauch der Maschine: die Abnahme an einer gebauten Programmdatei** (seit dem 2026-11-21). `node scripts/abnahme-maschine.js <kommando> --belege <ordner>` bedient die Maschine von außen, Schritt für Schritt: `beginnen --vorhaben <Kennung>` belegt und setzt zurück; bleiben der Windows-Fassung der Maschine höchstens fünf Tage oder ist ihre Frist abgelaufen, setzt es sie seit dem 2026-12-16 vorher unter der eigenen Belegung neu auf, nach derselben Regel wie vor einem Ablauf-Lauf (fehlt dafür eine Vorbedingung, läuft die Abnahme mit der noch gültigen Maschine weiter; mit `--ohne-zuruecksetzen` unterbleibt beides), `datei-hinein --quelle <pfad> --pruefsumme <sha256>` bringt eine Programmdatei nur mit übereinstimmender Prüfsumme hinein, `bild` nimmt ein Bildschirmfoto der angemeldeten Sitzung auf, `eingabe` gibt Tasten, Text, Zeiger und Klick hinein, `datei-heraus` holt eine Datei in den Beleg-Ordner, `beenden` verlängert die eigene gültige Belegung, schaltet die Maschine ab und gibt frei (seit dem 2026-11-29; unter fremder, abgelaufener oder verwaister Marke bleibt die Maschine unberührt, ein gescheitertes Abschalten gibt trotzdem frei und endet mit Rückgabewert 1). Jedes Kommando außer `beginnen` und `beenden` prüft zuerst die eigene gültige Belegung und bricht sonst mit Rückgabewert 2 ab, ohne die Maschine anzufassen. Seit dem 2026-11-22 schreibt das Werkzeug nur in seinen Beleg-Ordner: `--belege` ist der Unterordner `belege/` neben dem `auftrag.md` eines angelegten Auftrags, den das Werkzeug bei Bedarf anlegt, oder ein schon bestehender Ordner ohne `auftrag.md` außerhalb des Clones, der keine Laufwerks-Wurzel ist, wie der der Start-Probe in der Release-Strecke. Sonst bricht jedes Kommando mit Rückgabewert 2 ab, bevor es protokolliert oder einen Ordner anlegt. Ein Ziel `--aus` wird gegen den Beleg-Ordner aufgelöst, sodass ein Name ohne Ordner darin landet, und muss direkt darin liegen; ein Ziel außerhalb oder in einem Unterordner, ein Name, den Windows umdeutet, und eine Verwaltungsdatei des Ordners, etwa das Schritt-Protokoll, werden abgewiesen. Die Belegung der Abnahme gilt fünfzehn Minuten ab dem letzten Schritt; nimmt die Abnahme die Maschine des Ablauf-Laufs, endet `node scripts/test-windows-vm.js e2e` mit der Belegt-Meldung, die Bereich, Vorhaben und Gültigkeit nennt, solange sie gilt, und umgekehrt beginnt keine Abnahme während eines Ablauf-Laufs (`--anstellen <minuten>` wartet). Nimmt sie die eigene Maschine `em4me-abnahme-win`, trägt sie deren eigene Marke `belegt-em4me-abnahme-win.json`, und Abnahme und Ablauf-Lauf laufen gleichzeitig, jeder in seiner Maschine. Am Bildschirm des Rechners erscheint dabei nichts. Der Lauf ist kein Gate.

**Rückgabewert** ist der des Gates in der Maschine, unverfälscht; ohne Urteil des Gates nie 0.

**Woher der Lauf seine Dateien liest, ist nicht überall dasselbe** (seit dem 2026-08-31, Vorgang zum Rechner-Unterschied weiter unten). Die Punkte gelten dem Container, der letzte Punkt dem Lauf in der Maschine:

- Das **E2E-Gate** (`e2e`), das **Unit-Gate** (`test`), das **Sammel-Gate** (`alle`) und seit dem 2026-10-14 das Gate **`ausschnitt`** laufen aus einer **Kopie im Container-Dateisystem**. Sie entsteht je Lauf neu, ohne `node_modules`, `releases`, `dist`, `test-results`, `playwright-report` und seit dem 2026-11-21 ohne den nicht versionierten Ordner `Tests` der obersten Ebene (manuelles Test-Material, mitunter Gigabytes und Pfade über 260 Zeichen, von keinem automatischen Prüffall vorausgesetzt; `4T-002787`), mit dem Git-Verzeichnis; `node_modules` hängt als dasselbe Volume auch unter dem Pfad der Kopie. Bevor ein Gate startet, prüft der Lauf die Kopie auf die Bäume, die seine Wächter lesen, also `src`, `test`, `scripts`, `docs`, `web`, `Projektmanagement` und das Git-Verzeichnis, und bricht ab, statt gegen einen halben Baum zu prüfen. Nach dem Lauf wandert der Maschinen-Bericht jedes Gates zurück in den Arbeitsbaum, für `test`, `alle` und `ausschnitt` also `test-berichte/unit.json` und für `e2e` die Datei `test-berichte/e2e.json`, dazu die Rot-Belege, auch nach einem roten Lauf. Seit dem 2026-11-25 nimmt das Werkzeug nach dem Gate `e2e` einen frisch zurückgekommenen Bericht gleich nach dem Rückweg in die Lauf-Spur auf, sofern sich seit dem Beginn des Laufs nichts geändert hat, was er geprüft hat ([«Was einen Ablauf-Lauf entwertet»](#was-einen-ablauf-lauf-entwertet)); sonst meldet es, dass der Nachweis nicht aufgenommen wurde, und warum (`4T-002858`).
- **Das Unit-Gate ist erst seit dem 2026-09-20 dabei** (`4T-001837`). Bis dahin blieb es auf dem Arbeitsbaum, weil seine Bestands-Wächter ihn samt Git-Verzeichnis nur einmal lesen und eine Kopie dort kein Gewinn gewesen wäre. Diese Rechnung hat das Wachstum des Webseiten-Baus gekippt: Seine vier Bau-Prüfdateien rissen im Container ihre Zeitgrenze, während dieselbe Suite unter Windows grün blieb. Damit war die Schwelle des Absatzes «Die Zeitgrenzen bleiben plattform-einheitlich» erreicht, und dessen Antwort darauf ist genau dieser Weg.
- **Das Sammel-Gate steht aus einem eigenen Grund dabei.** Es fällt im Container als ein einziger Aufruf und hat deshalb genau einen Arbeitsordner; stünde es nicht in der Menge, liefe das Unit-Gate wieder über die Brücke, sobald jemand die Release-Abnahme mit `alle` fährt statt mit `test`. Format und Lint messen denselben Datei-Bestand, gleich aus welchem Baum sie ihn lesen.
- **Einzeln gefahren bleiben `format:check` und `lint` auf dem Arbeitsbaum.** Sie lesen wenig und gewönnen nichts, und eine Kopie für sie allein wäre teurer als der Lauf.
- `--ohne-kopie` stellt den alten Weg her, für alle Gates gleichermaßen. Er ist der schnellere, wenn **ein einzelner** Fall nachzuprüfen ist, weil die Kopie dann teurer wäre als der Fall selbst, und er ist der Ausweg, falls die Kopie einmal nicht trägt.
- **Der Windows-Ablauf-Lauf in der Maschine liest immer aus einer Kopie** (seit dem 2026-10-26). Sie entsteht je Lauf neu auf der zurückgesetzten Maschine, ohne dieselben sechs Ordner wie beim Container (`node_modules`, `releases`, `dist`, `test-results`, `playwright-report` und `Tests`, jeweils nur auf der obersten Ebene) und zusätzlich ohne die lokalen Zugangs-Dateien `*.lokal.json` im Wurzelverzeichnis, weil die Platte der Maschine anders als der Container bestehen bleibt; das Git-Verzeichnis kommt mit. Vor dem Gate prüft der Lauf die Kopie auf `package.json`, `playwright.config.js`, `src`, `test`, `scripts`, `docs`, `web`, `Projektmanagement` und das Git-Verzeichnis und bricht ab, statt gegen einen halben Baum zu prüfen. Nach dem Lauf kommen `test-berichte/e2e.json` und die Rot-Belege dieses Laufs zurück in den Arbeitsbaum, auch nach einem roten Lauf; das Protokoll meldet, ob der Bericht frisch angekommen ist. Seit dem 2026-11-25 nimmt das Werkzeug einen frisch zurückgekommenen Bericht gleich nach dem Rückweg in die Lauf-Spur auf, sofern sich seit dem Beginn des Laufs nichts geändert hat, was er geprüft hat ([«Was einen Ablauf-Lauf entwertet»](#was-einen-ablauf-lauf-entwertet)); sonst meldet es, dass der Nachweis nicht aufgenommen wurde, und warum; ein Lauf gegen die gebaute Programmdatei wird nie aufgenommen (`4T-002858`). Einen Weg ohne Kopie gibt es hier nicht.

Wer die Aufteilung ändert, ändert den Prüfstand einer Release-Abnahme; `test/unit/test-linux-docker.test.js` und `test/unit/test-windows-vm.test.js` halten sie deshalb fest.

**Ausführ-Recht des Packprogramms im `node_modules`-Volume** (seit dem 2026-12-04, `4T-003063`). Das Paket `7zip-bin` liefert sein Packprogramm `7za` für Linux ohne Ausführ-Recht, und `npm install` setzt es nicht; bis dahin setzte es allein der Linux-Bau über electron-builder, sodass nur ein Volume mit einem früheren Linux-Bau es trug und `test/unit/bau-herkunft.test.js` in jedem anderen mit `EACCES` rot war. Seitdem stellt `scripts/test-linux-docker.js` das Recht in jedem Lauf nach dem Installations-Schritt selbst her, auch mit `--ohne-install`, für die Architektur des Containers (Pfad aus `require('7zip-bin').path7za`); fehlt die Datei, bricht der Lauf vor dem ersten Gate mit Meldung ab.

**Das E2E-Gate läuft in einem eigenen Prüfstand-Abbild** (seit dem 2026-09-23, `4T-001693`). Das Referenz-Abbild `electronuserland/builder:22` ist eine Bau-Umgebung und kann die Anwendung nicht starten; bis dahin beschaffte deshalb jeder Lauf des E2E-Gates die Anzeige-Bibliotheken neu über `playwright install-deps`, 337 Pakete mit rund 219 MB Download, und bei langsamer Paketquelle hing ein Lauf am 2026-09-11 über 44 Minuten darin fest. Jetzt stehen Bibliotheken, `xvfb` und der Prüf-Nutzer in einem abgeleiteten Abbild aus `scripts/pruefstand.Dockerfile`:

- **Das Werkzeug baut es selbst**, sobald es fehlt, und meldet das in einer Zeile mit Dauer; gemessen am 2026-09-23 auf SC-027 mit 90 s bei schneller Paketquelle. Schlägt der Bau fehl, bricht der Lauf ab, einen Rückfall auf die Beschaffung je Lauf gibt es nicht.
- **Seit dem 2026-10-11 laufen alle Gates darin, auch die kopflosen** (`4T-002243`). Das Abbild trägt Git aus dem Paket-Archiv der Git-Betreuer (`ppa:git-core/ppa`) und prüft beim Bau, dass die Fassung mindestens 2.36 ist. Grund: Das Referenz-Abbild bringt mit Ubuntu 22.04 Git 2.34.1 mit, Werkzeuge der Integrations-Strecke lesen Zusammenführungs-Commits aber mit `--remerge-diff`, das es erst ab Git 2.36 gibt; im Referenz-Abbild schlugen dadurch Prüffälle fehl, ohne dass am Bestand etwas falsch war. Die Prüfumgebung trägt damit dieselbe Werkzeug-Fassung wie die Arbeitsumgebung. Ohne Tag des Prüfstand-Abbilds startet das Werkzeug keinen Lauf, auch keinen kopflosen.
- **Das Tag heißt `em4me-pruefstand:<hash>`**, gebildet aus dem Inhalt des Dockerfiles, der Playwright-Version aus `package-lock.json` und der ID des Referenz-Abbilds. Ein Playwright-Sprung, eine Änderung am Rezept oder ein neu gezogenes Referenz-Abbild ergibt damit ein neues Tag und beim nächsten Lauf einen neuen Bau, ohne dass jemand daran denken muss; ein bestehendes Tag wird nie überschrieben.
- **Größenordnung** (2026-09-23, SC-027, ein einzelner Fall mit `e2e --nur`): mit `--ohne-install --ohne-kopie` 13 s Wanduhr bei 3 s Rüstzeit bis zum ersten Gate; ohne Schalter 20 s Wanduhr bei 16 s Rüstzeit, davon 13 s für die Kopie. Jeder Lauf nennt seine Rüstzeit in der Zeile «Ruestzeit bis zum ersten Gate».
- **Alte Tags räumt das Werkzeug bewusst nicht auf**, weil die Arbeitsbereiche eines Rechners auf Zweigen mit verschiedenen Playwright-Ständen arbeiten können und ein Bau in einem Bereich das Abbild eines anderen nicht entfernen darf. Was ein Tag über dem Referenz-Abbild belegt, wächst mit dem Rezept: gemessen am 2026-11-21 mit `docker image inspect` 3,68 GB für das Tag mit Browser gegen 1,60 GB für das Referenz-Abbild, also rund 2,1 GB darüber (das Tag davor ohne Browser 2,72 GB). Von Hand: `docker image ls em4me-pruefstand` zeigt die vorhandenen Tags samt Alter (die Playwright-Version steht im Label `em4me.playwright`, sichtbar über `docker image inspect <tag>`), und `docker image rm em4me-pruefstand:<hash>` entfernt ein nicht mehr benötigtes; ein Tag, das gerade ein Container benutzt, lehnt Docker dabei ab.
- **Seit dem 2026-11-21 trägt das Abbild den Chromium-Browser von Playwright** (Anforderung `4S-001237`: kein Browser-Start direkt unter Windows, auch nicht ohne Fenster). Er liegt unter `/ms-playwright`, für beide Nutzer lesbar, in der Playwright-Fassung aus `package-lock.json`; die Umgebungsvariable `PLAYWRIGHT_BROWSERS_PATH` des Abbilds lenkt Playwright aus dem `node_modules`-Volume dorthin. Gemessen am 2026-11-21 auf SC-027: Bau des neuen Tags 90 s auf den zwischengespeicherten Schichten; die Browser-Schicht belegt 957 MB (`docker system df -v`, eigener Anteil des Tags), das Abbild wächst damit von 2,72 GB auf 3,68 GB. Damit hängen drei Dinge am Container:
  - **Die beiden Browser-Prüffälle der Unit-Suite** (echtes Diagramm-Rendern in `test/unit/web-mermaid.test.js`, Suche der Handbuch-Webseite in `test/unit/web-handbuch.test.js`) laufen nur, wo die Sperre `scripts/start-sperre.js` den Browser-Start erlaubt: im Container und in der Windows-Prüfmaschine (im öffentlichen Quellcode-Export ist die Sperre aus, beide Prüfdateien gehören dort aber nicht dazu). Am Windows-Rechner werden sie übersprungen; gelaufen sind sie erst im Bericht eines Container-Laufs (`node scripts/test-linux-docker.js test`). In der Integrations-Schlange laufen sie damit nicht mehr.
  - **Der Diagramm-Schritt des Webseiten-Baus** (`npm run web:build`, Auslieferung) fährt unter Windows außerhalb der Prüfmaschine seinen Kindprozess `node scripts/web-mermaid.js --rendere` im Prüfstand-Abbild, den Arbeitsbaum und das `node_modules`-Volume des Prüfstands nur lesend eingehängt; das Diagramm-Bündel entsteht vorher am Rechner. Der Webseiten-Bau braucht unter Windows deshalb den Container-Dienst. Ist er nicht erreichbar, endet der Bau mit Meldung samt Handgriff; einen Rückfall auf den Browser am Rechner gibt es nicht. Größenordnung am 2026-11-21: 20 Diagramme in rund 7 s, davon rund 2 s Container-Start.
  - **Passt das `node_modules`-Volume nicht mehr zum Stand** (etwa nach einem Playwright-Sprung), scheitert der Diagramm-Schritt mit der Ursache aus dem Container; ein Lauf von `node scripts/test-linux-docker.js test` bringt das Volume auf Stand, weil der Diagramm-Schritt selbst nichts installiert.

### Was einen Ablauf-Lauf entwertet

Seit dem 2026-12-15 (`4T-003174`) vergleicht die Lauf-Spur den Stand beim Beginn
eines Ablauf-Laufs mit allem, was seither kam: mit jedem Commit, auf dem `HEAD`
stand, mit dem ungesicherten Arbeitsbaum und mit den Änderungszeiten der Dateien.
Regel und Bestände stehen in `scripts/e2e-laufstand-beginn.js`.

- **Der ganze Lauf gilt nicht**, wenn sich `src`, eine der beiden Paket-Dateien,
  die Playwright-Konfiguration, ein Helfer unter `test/e2e`, ein Testdokument
  unter `test/fixtures`, `addon_examples`, `build` oder ein über die Import-Kette
  erreichtes Skript geändert hat. Das gilt auch, wenn die Änderung zurückgenommen
  ist: Eine Rot-Probe am Programm während des Laufs entwertet ihn. Ausgenommen
  sind seit dem 2026-12-22 (`4T-003339`) die beiden Paket-Dateien nach einem
  sauberen Beginn, solange sie nicht gesichert wurden: Eine bloß neu geschriebene
  Paket-Datei gilt dann nur als geändert, wenn ihr Inhalt von der Fassung beim
  Beginn abweicht, weil die Linux-Prüfumgebung `package-lock.json` beim
  Einrichten inhaltsgleich neu schreibt. Eine gesicherte Änderung samt Rücknahme
  entwertet den Lauf weiterhin.
- **Nur die eine Prüfdatei** gilt als nicht gelaufen, wenn sich allein sie
  geändert hat. Bindet sie dabei ein Skript neu ein oder aus, das keine andere
  Prüfdatei erreicht, ändert sich das Prüf-Umfeld, und der ganze Lauf gilt nicht.
- **Unschädlich** ist eine Sicherung, die keinen dieser Bestände berührt, etwa an
  Vorgangs-Dateien.
- **Auch nach der Aufnahme** bleibt der Nachweis an dieselben Bestände gebunden.
  Weichen sie am Gate vom Stand des Laufs ab, meldet es «Stand abweichend» (`src`)
  oder «Prüf-Umfeld abweichend» (alles Übrige), und der Lauf wird wiederholt. Ein
  Eintrag von vor dem 2026-12-15 führt das Prüf-Umfeld nicht und gilt deshalb nicht.
- **Rot geht vor grün**, wenn offen ist, welcher von zwei Läufen der spätere war.
  Ein rotes Ergebnis wird nie stillschweigend verworfen.
- **Vor einem Lauf, der als Nachweis dienen soll, ist der Arbeitsbaum sauber.**
  Was beim Beginn ungesichert ist, weisen die Prüfstände ab.
- **Nimmt ein Prüfstand seinen Bericht nicht selbst auf**, etwa nach einem Abbruch,
  bekommt der Bericht keinen Stand mehr: Er stammt aus einem fremden Ordner, und
  sein Beginn an der Uhr des Rechners ist unbekannt. Der Lauf wird wiederholt.
- **Nicht erkannt** werden vier Fälle: eine Datei, die Git ignoriert; eine
  unversionierte Datei, die nach dem Beginn entsteht und vor der Aufnahme wieder
  verschwindet; eine versionierte Datei, die in dieser Zeit umbenannt und
  zurückbenannt wird; nach einem sauberen Beginn eine Paket-Datei, die ungesichert
  geändert und vor der Aufnahme auf den alten Inhalt zurückgesetzt wird. Während
  eines Nachweis-Laufs bleibt der Arbeitsbaum deshalb unberührt.

Von Hand wird die Lauf-Spur nie geändert.

### Abgeschirmte Wege je Schritt

Keine Sitzung und kein Hilfsagent startet am Bildschirm eines Arbeitsrechners die Anwendung, eine Ablauf-Prüfung, einen Browser oder ein anderes Werkzeug, das ein Fenster öffnet oder Maus und Tastatur berührt (Regel «Nichts am Bildschirm des Rechners» in der [Leitdatei](../CLAUDE.md#automatisierte-tests), Abschnitt «Automatisierte Tests», Anforderung `4S-001237`). Die Tafel sagt je Schritt, welcher abgeschirmte Weg ihn trägt; Stand 2026-12-13. Wer einen Weg baut oder ändert, zieht die Tafel im selben Vorgang nach.

| Schritt | Abgeschirmter Weg | Stand |
|---|---|---|
| Vollständige Ablauf-Suite unter Windows | `node scripts/test-windows-vm.js e2e` | besteht |
| Einzelne Ablauf-Prüfdatei unter Windows | `node scripts/test-windows-vm.js e2e --nur <muster>`, mehrere Muster in einem Lauf mit je einem eigenen `--nur` | besteht |
| Ablauf-Suite oder einzelne Ablauf-Prüfdatei unter Linux | `node scripts/test-linux-docker.js e2e`, mit `--nur <muster>` für einen Fall | besteht |
| Ausschnitt eines Vorhabens unter Linux (Abschluss-Test am Epic-Tor) | `node scripts/test-linux-docker.js ausschnitt`; den Ablauf-Nachweis prüft der Container nicht | besteht |
| Ablauf-Anteil des Ausschnitts unter Windows mit Nachweis (Abschluss-Test eines Vorhabens) | Teil-Ablauf in der Prüfmaschine (`node scripts/test-windows-vm.js ausschnitt`, mit `--basis <ref>` wie am Gate), der nur die Ablauf-Prüfdateien des Ausschnitts fährt, danach `node scripts/gate-lauf.js ausschnitt` am Rechner mit derselben Basis, das den Nachweis aus der Lauf-Spur liest; die Prüfmaschine hat den Bericht dieses Laufs dort schon nach dem Rückweg aufgenommen, ein weiterer Ablauf-Lauf dazwischen verdrängt ihn deshalb nicht mehr, solange er andere Prüfdateien fährt. Fährt er eine Prüfdatei des Ausschnitts erneut, gilt für sie sein Eintrag, auf einem anderen Zweig oder nach einer Änderung am Prüfgegenstand also ein fremder oder fehlender Stand; der Produkt-Stand darf sich zwischen beiden nicht ändern | besteht, belegt am 2026-11-25 auf SC-027 mit einem Teil-Ablauf aus einer Prüfdatei (Wanduhr 1:46 vom Punkt «pakete» aus, 3:48 mit `npm ci`); ändert sich während des Laufs, was er prüft, nimmt das Werkzeug den Nachweis nicht auf und warnt; eine Sicherung ohne Berührung damit schadet seit dem 2026-12-15 nicht mehr. Erkennt das Gate den Lauf nicht an, ist der Schritt angehalten und wird gemeldet |
| Prüfung gegen die gebaute Windows-Programmdatei und Start-Test nach dem Bau | `npm run build` am Rechner, danach `node scripts/test-windows-vm.js e2e --programmdatei --nur test/e2e/smoke` für den Start-Test oder mit einem anderen Muster für eine Bestätigungs-Messung; ohne `--nur` die ganze Ablauf-Suite gegen den Bau als Gate `e2e-programmdatei` | besteht unter Windows, im Betrieb belegt am 2026-11-25 mit dem Start-Test (9 von 9 Fällen gegen die gebaute `EM4me.exe`, Lauf rund acht Minuten); das Werkzeug verweigert den Lauf bei geändertem Programm-Code oder einem Bau, der älter ist als der Quellstand. Zugelassen sind allein die drei Versions-Dateien, die die Release-Vorbereitung bis zum Release-Commit offen lässt (`package.json`, `package-lock.json`, `src/shared/build-info.json`), und nur als Änderung, die gegenüber `HEAD` allein Version und Build-Nummer berührt (in `package-lock.json` die Version des Kopfs und des eigenen Pakets); eine weitere Änderung in diesen Dateien, etwa eine neue Abhängigkeit, weist das Werkzeug ab. Die Passungs-Zeile vermerkt die zugelassenen Dateien dann statt «Produkt-Code sauber». Unter Linux und für die Portable-Hülle gibt es keinen Weg; dort ist der Schritt angehalten, und ob ein Release ohne ihn in die Abnahme geht, entscheidet der Steuerungs-Bereich je Release. Die Abnahme an der gebauten Programmdatei selbst ist nicht berührt |
| Abnahme der Linux-Pakete (AppImage und Installationspaket) wie ein Anwender | Container `em4me-nachweis` der Linux-Prüfumgebung über `node scripts/abnahme-linux.js` (Kommandos und Schritt-Sprache wie `scripts/abnahme-maschine.js`); das Werkzeug arbeitet nur über `docker exec` mit Bildschirm-Abzug und Tasten-Eingabe im Container, startet keinen Browser und bricht den Beginn ab, wenn der Container einen Port an eine andere Adresse als `127.0.0.1` bindet | besteht, belegt am 2026-11-28 auf SC-028 mit 1.162.1: AppImage gestartet, Dokument gespeichert, Installationspaket mit `sudo apt install` installiert, Start über Anwendungsmenü und Terminal, Speichern, Export nach HTML und PDF; `beginnen` entfernt das Paket wieder. Den Bericht-Kopf «im Container der Linux-Prüfumgebung» und die Sperren hält `test/unit/abnahme-linux.test.js` fest |
| Sichtprüfung einer erzeugten Markdown-Datei in EM4me (etwa der Datei «Abarbeitung» im Arbeitsgedächtnis) | Abnahme-Auftrag an die Abnahme-Sitzung; die Datei kommt mit `node scripts/abnahme-maschine.js datei-hinein --quelle <pfad> --pruefsumme <sha256>` in die Windows-Prüfmaschine, ohne `--ziel <pfad in der Maschine>` nach `C:\abnahme` | besteht im Werkzeug, seit dem 2026-12-12 für diesen Schritt vorgesehen (von der Steuerung entschieden), erster Auftrag angelegt am 2026-12-13. Die Maschine beginnt jede Abnahme auf dem Punkt «sauber», und die Anleitung nutzt das Arbeitsgedächtnis am Ablage-Ort nicht; an seine Stelle tritt das Material des Auftrags: Die erzeugte Datei reist mit `--material` als `material.zip` im Abnahme-Auftrag, kommt mit `datei-hinein` samt Prüfsumme nach `C:\abnahme` und wird dort nach `C:\abnahme\material` entpackt. Angezeigt wird sie mit der Programmdatei des Auftrags, gestartet aus `C:\abnahme`, nie mit einer in der Maschine installierten Fassung |
| Bildschirmfotos der Webseite | keiner | angehalten; die Auslieferung fährt bis dahin mit `--ohne-fotos`, ein Release mit Bedarf an neuen Bildschirmfotos wird dem Steuerungs-Bereich vorab gemeldet |
| Hilfe für einen blockierten Anzeige-Prozess | `node scripts/test-windows-vm.js blockade` gegen den Entwicklungs-Stand, mit `--programmdatei` gegen die vorher mit `npm run build` gebaute Programmdatei; zurück kommt der Beleg `test-berichte/blockade-probe-<zeitstempel>.json` | besteht unter Windows, belegt am 2026-11-25 auf SC-027 gegen den Entwicklungs-Stand (Hinweis-Dialog nach 22,3 s, Fenster geschlossen, Wanduhr 3:01 vom Punkt «pakete» aus); gegen die gebaute Programmdatei am selben Tag (Hinweis-Dialog nach 20,6 s, Fenster geschlossen, Wanduhr 2:29). Geprüft wird die `EM4me.exe` aus `dist/win-unpacked`; für die Portable-Hülle gibt es keinen Weg. Unter Linux gibt es die Hilfe nicht |
| Prüffälle mit Browser ohne Fenster | `node scripts/test-linux-docker.js test`; am Windows-Rechner werden sie übersprungen | besteht |
| Diagramm-Schritt des Webseiten-Baus | der Bau gibt den Schritt unter Windows selbst in den Container | besteht |
| Start der Anwendung durch eine Sitzung (`npm start`, `npm run dev`, Doppelklick auf eine Programmdatei) | keiner vorgesehen | nicht zulässig |
| Bau der Programmdateien, Einzel-Prüfungen ohne Browser, Format, Lint | am Rechner | nicht betroffen |

Ein Schritt mit dem Stand «angehalten» wird nicht ausgeführt: Die Sitzung meldet ihn dem Steuerungs-Bereich und arbeitet an etwas anderem weiter; sie startet nichts am Rechner.

**Die Regel ist eine Eigenschaft der Werkzeuge, nicht nur eine Pflicht der Sitzung** (seit dem 2026-11-22). Jede Start-Stelle fragt vor dem Start die Sperre `scripts/start-sperre.js`: die Start-Hilfe der Ablauf-Prüfungen, das Werkzeug der Bildschirmfotos, die Blockade-Hilfe und der Gate-Weg für `e2e` und `ausschnitt --ablauf`. Erlaubt ist ein Start in der Windows-Prüfmaschine, erkannt an ihrem festen Rechnernamen `em4me-pruefst`, und unter Linux nur im Container, erkannt an `/.dockerenv` oder `/run/.containerenv`; sonst endet der Aufruf vor dem ersten Fenster mit einer Meldung, die den abgeschirmten Weg dieser Tafel nennt. Die Frühwarnung der Sitzung hält ein Kommando an, bevor es läuft, wenn eines seiner Glieder die Anwendung oder eine Ablauf-Prüfung startet (`npm start`, `npm run dev`, `npm run test:e2e`, `electron`, `playwright test`, die beiden Werkzeuge mit eigenem Start, eine gebaute Programmdatei; Erkennung in `scripts/start-kommandos.js`); die beiden Prüfstand-Kommandos sind davon nicht berührt. Ein Not-Aus ist bewusst nicht vorgesehen, und im öffentlichen Quellcode-Export ist die Sperre aus, weil dort das interne Werkzeug fehlt.

Die Prüfmaschine eines Rechners steht jedem Arbeitsbereich dieses Rechners offen, nicht nur dem Stamm-Clone. Sie fährt einen Lauf zur Zeit; ein zweiter Aufruf nennt den belegenden Bereich, und wer sie belegt findet, arbeitet an etwas anderem weiter, statt zu warten oder auf den Rechner auszuweichen (Festlegung des Steuerungs-Bereichs vom 2026-11-21 in seinen Aufträgen an die Arbeitsbereiche).

Nicht berührt ist, was der Auftraggeber selbst an seinem Bildschirm startet und prüft.

### Gemessene Größenordnungen (2026-08-28, SC-027 Slot B)

**Alle Werte dieses Abschnitts stammen aus seriell gefahrenen Läufen** — einer
nach dem anderen, ohne dass eine zweite Suite gleichzeitig lief. Wer daraus ein
Budget für einen **parallel** gefahrenen Lauf bildet, rechnet zu knapp; die
Einzelheiten stehen im Absatz «Parallel gefahrene Plattform-Läufe» unten
(`4T-001519`).

| Lauf | Windows | Linux im Container | Verhältnis |
|---|---|---|---|
| Unit-Suite | rund 73 s | rund 4 min | rund 3× |
| E2E-Voll-Suite | 27,5 min | 38,6 min | 1,4× |
| Ein Bestands-Wächter über 1348 Objekte | 4,4 s | über 30 s | rund 7× |

**Parallel gefahrene Plattform-Läufe kosten mehr, als die Werte oben erwarten
lassen** (`4T-001519`, eine Beobachtung vom 2026-09-06, **keine Messreihe**).
Die Entwicklungsrichtlinien empfehlen, die beiden Plattform-Läufe eines Zuges
gleichzeitig zu fahren. In der Release-Strecke zu `1.129.0` hat das Zeit
gekostet statt sie zu sparen: 70 Minuten Wanduhr gegen rund 52 Minuten, die
dieselben vier Läufe seriell gebraucht hätten. Die E2E-Suite unter Windows lief
mit 60,9 statt 27,5 Minuten, also mit Faktor 2,2.

**Der Mechanismus ist von der Messgenauigkeit unabhängig:** Eine E2E-Suite
startet je Prüffall eine vollständige Anwendung; zwei davon auf derselben
Maschine konkurrieren um Kerne und Plattenzugriff, und der Linux-Lauf zahlt
zusätzlich über die Container-Brücke. Der Engpass ist nach diesem Abschnitt
ohnehin das Dateisystem — also genau die Größe, die sich schlecht teilen lässt.
Im selben Lauf trat zudem der bekannte Wackler `BS-06` zum vierten Mal auf, und
alle vier Beobachtungen liegen in Läufen mit belegter oder plausibler Fremdlast.

**Was noch offen ist:** Ob die Empfehlung zum Parallel-Fahren bleibt, geändert
oder gestrichen wird, entscheidet der Product Owner nach einer Messreihe über
mindestens zwei Release-Strecken; bis dahin gilt sie unverändert. Festgehalten
ist hier allein die **Betriebsart der Werte** — und die ist unabhängig vom
Ausgang jener Entscheidung.

**Der Engpass ist das Dateisystem, nicht die Rechenleistung.** Der Container arbeitet über die Brücke zum Windows-Laufwerk; was viele Dateien liest, zahlt dort ein Vielfaches, während reine Rechenarbeit kaum teurer wird. Wer unter Linux eine Zeitgrenze reißen sieht, prüft deshalb zuerst, ob der Fall den Bestand liest — und hebt dann das **benannte** Limit aus `test/zeitlimits.js`, statt eine Zahl an den Fall zu schreiben.

### Der Rechner-Unterschied und der Weg um die Brücke (2026-08-31, SC-026 Slot A)

Die Größenordnungen oben stammen von SC-027; auf SC-026 wiegt die Brücke
deutlich schwerer. Gemessen am 2026-08-31 in der Release-Strecke zu 1.123.0:

| Messung | über die Brücke | im Container-Dateisystem | Verhältnis |
|---|---|---|---|
| 300 Dateien schreiben | 3113 ms | 6 ms | rund 500× |
| E2E, je Prüffall | 16 s | 1,6 s | rund 10× |
| E2E-Voll-Suite, 644 Fälle | rund 172 min (hochgerechnet; ein Lauf wurde bei 141 min abgebrochen) | 24,2 min | rund 7× |

**Die Unit-Suite ist davon nicht betroffen:** 4:43 min über die Brücke und
damit auf dem Niveau von SC-027. Der Verlust trifft allein die E2E-Suite, weil
dort je Fall eine vollständige Anwendung startet und jeder Start hunderte
kleine Dateien liest, während die Unit-Suite ihre Module einmal lädt und dann
rechnet.

**Nicht die Ursache sind Synchronisations-Dienst und Virenschutz.** Der
Projektordner liegt in einem Synology-Verzeichnis, doch Windows-seitig schreibt
es sich dort so schnell wie im Temp-Ordner (102 gegen 103 ms für 300 Dateien),
und der Dienst zeigte im Messfenster null Datei-Operationen bei 2,7 Prozent
Maschinen-Last. Wer eine Container-Verlangsamung untersucht, misst deshalb
zuerst die Brücke und nicht die Prozessliste: Die **kumulierte** Prozessor-Zeit
eines Dienstes summiert seine gesamte Lebensdauer und sagt über die aktuelle
Last nichts aus. Genau diese Verwechslung hat am 2026-08-31 vier Läufe und rund
acht Stunden gekostet.

**Der Ausweg** ist eine Kopie des Quellbaums ins Container-Dateisystem vor dem
E2E-Lauf, rund 75 Sekunden samt Git-Verzeichnis, mit anschließendem
Zurückschreiben der Berichte in den Arbeitsbaum. Das Unit-Gate bleibt auf dem
Arbeitsbaum, weil die Bestands-Wächter ihn samt Git-Verzeichnis lesen.

**Seit dem 2026-08-31 ist dieser Weg die Vorgabe des Kommandos** und kein
Handgriff mehr (`scripts/test-linux-docker.js`, Abschnitt „Das Kommando" oben).
Damit hängt er an einem Wächter statt an einer Anleitung, und niemand muss ihn
je Release nachbauen. Wer den alten Weg braucht, nimmt `--ohne-kopie`.

**Gemessen am gekapselten Weg**, erster vollständiger Lauf am 2026-08-31 auf
SC-026 über `node scripts/test-linux-docker.js test e2e`:

| Abschnitt | Zeit | Bemerkung |
|---|---|---|
| Vorlauf | 1 min 41 s | Abhängigkeiten, Anzeige-Vorbereitung und Kopie zusammen |
| davon die Kopie | 61 s | einzeln gemessen; jeder Lauf nennt den Wert im Protokoll |
| Unit-Gate, auf dem Arbeitsbaum | 5 min 22 s | 4891 Fälle; dieser Lauf war rot (fehlende Register-Einträge der neuen Prüfdatei), die Laufzeit ist davon unberührt |
| E2E-Gate, aus der Kopie | **20 min 48 s** | 644 Fälle, keiner unerwartet |
| gesamt | 27 min 53 s | |

**Der Vergleichswert des alten Wegs auf demselben Rechner** steht in der
Tabelle darüber: rund 172 Minuten hochgerechnet, ein Lauf bei 141 Minuten
abgebrochen. Beide Zahlen sind Messungen desselben Tages an derselben Suite.

**Die Kopier-Dauer steht bewusst im Protokoll jedes Laufs** und nicht nur hier.
Sie hängt an der Zahl der Dateien und am Rechner, und beide wachsen; ohne die
laufende Zahl fiele erst auf, dass die Kopie teurer geworden ist, wenn sie mehr
kostet als sie spart.

#### Die Deutung vom 2026-08-31 und ihre Korrektur

**Diese Deutung ist am 2026-09-01 widerlegt worden**; sie steht hier, weil sie
die Ursachensuche bis dahin geleitet hat und ihre Fehlerquelle lehrreich ist.
Gemessen wurde am 2026-08-31 derselbe Lesevorgang über dieselben 698 Dateien,
dreimal hintereinander im selben Container-Lauf:

| Durchlauf | Stamm-Rechner | Zweitrechner |
|---|---|---|
| 1 (kalt) | 10,571 s | 10,454 s |
| 2 | 10,642 s | **1,255 s** |
| 3 | 10,828 s | **1,351 s** |

**Gelesen wurde das so:** Der erste Durchlauf ist praktisch identisch, Hardware
und Protokoll scheiden damit aus, und der Unterschied liegt allein darin, dass
der Zweitrechner die Folgezugriffe aus dem Zwischenspeicher bedient und der
Stamm-Rechner nicht.

**Die Messreihe vom 2026-09-01 hat das widerlegt** (`4T-001331`, Zahlen unten):
Auf **beiden** Rechnern greift die Zwischenspeicherung nicht, und der
Zweitrechner ist schon im **kalten** Durchlauf rund zehnmal schneller. Der
zweite und dritte Wert seiner Spalte oben (1,255 und 1,351 s) sind seine
normalen Werte, nicht seine warmen; sein erster Wert von 10,454 s trug einen
einmaligen Anteil, den das damalige Verfahren in den ersten Durchlauf zog.
Auf dem Stamm-Rechner fiel derselbe Anteil nicht auf, weil dort jeder Durchlauf
in dieser Größenordnung liegt.

**Die Lehre für künftige Messungen** steht in den drei Festlegungen des
Verfahrens weiter unten, besonders in der zweiten: Was einmalig anfällt (das
Durchlaufen der Verzeichnisse, das Aufbauen von Verbindungen), gehört **vor**
die Messung. Sonst trägt der erste Durchlauf einen Anteil, den die weiteren
nicht haben, und die Differenz sieht wie ein Zwischenspeicher-Effekt aus. Hier
hat das eine ganze Ursachensuche in die falsche Richtung gelenkt: Sieben
Hypothesen wurden gegen eine Frage geprüft, die sich so nicht stellte.

**Sieben Erklärungen sind geprüft und widerlegt**, jeweils gemessen: Prozessor-
leistung und Speicher, der Synchronisations-Dienst, der Ort im Ordnerbaum, die
WSL-Fassung samt Kernel, die Mount-Einstellungen, die Docker-Fassung und die
Ausschluss-Listen des Virenschutzes. WSL und Docker wurden dabei auf den Stand
des Zweitrechners gebracht (2.7.12 / Kernel 6.18.33, Docker 29.7.2), ohne jede
Wirkung auf die Messung. Wer hier weitersucht, braucht diese Wege nicht erneut zu
gehen; die Einzelheiten stehen im zugehörigen Vorgang.

**Vor jeder weiteren Ursachen-Aussage steht eine wiederholbare Messreihe.** Die
Werte oben streuen erheblich (6,1 bis 10,8 Sekunden für denselben Vorgang), und
in einem Fall zeigte sich ein Abfall, in anderen nicht. Eine Einzelmessung trägt
hier keine Schlussfolgerung.

#### Das Messverfahren (`scripts/mess-bruecke.js`)

Seit dem 2026-09-01 (`4T-001331`) steht die Messreihe als Werkzeug zur Verfügung
statt als Handgriff-Folge. Sie liest eine feste Datei-Menge mehrfach
hintereinander, fährt mehrere Läufe und weist die Streuung aus:

```bash
node scripts/mess-bruecke.js
```

Vorgabe sind fünf Minuten für drei Läufe à drei Durchläufe über `src/`;
`--laeufe` und `--durchlaeufe` ändern den Umfang, `--json` gibt die Rohdaten.
Der Bericht ist der Beleg und nennt Rechner, Stand, Umgebung samt
Einhänge-Optionen und Streuung, damit zwei Rechner ohne Zusatzwissen
vergleichbar sind. **Er muss auf einer ruhigen Maschine entstehen**, weil eine
Messung unter Fremdlast nichts belegt (Parallelitäts-Regel der
Entwicklungsrichtlinien, Kapitel 11). Das gilt hier **in beide Richtungen**:
Die Leerung des Zwischenspeichers wirkt auf die ganze WSL-Maschine und damit
über Clone-Grenzen hinweg, eine gleichzeitig laufende Suite desselben Rechners
würde also nicht nur die Messung stören, sondern auch von ihr gestört.

Drei Festlegungen tragen das Ergebnis. **Der Zwischenspeicher wird vor jedem
Lauf geleert**, weil er in der WSL-Maschine lebt und einen Container überdauert;
ohne Leerung startete der zweite Lauf bereits warm. **Die Datei-Liste entsteht
vor der Messung**, damit das Durchlaufen der Verzeichnisse nicht in den ersten
Durchlauf fällt. **Metadaten und Inhalt werden getrennt gemessen**, weil beide
unabhängig voneinander zwischengespeichert werden können.

**Die Gegenprobe ist Teil des Verfahrens** (`--gegenprobe`): Sie misst dieselbe
Menge im Container-Dateisystem, wo die Zwischenspeicherung erwiesenermaßen
greift. Ohne sie wäre «greift nicht» nicht von «das Verfahren sieht es nicht» zu
unterscheiden. Ihre Aussage liegt im absoluten Wert und nicht im Kalt-Warm-
Faktor, weil das Anlegen der Kopie wärmt, was danach gemessen wird.

#### Die Reihen vom 2026-09-01 auf beiden Rechnern

Je fünf Läufe à drei Durchläufe über `src/` (SC-026: 699 Dateien, 13,6 MB;
SC-027: 698 Dateien, 13,4 MB — der Unterschied ist ein Bau-Artefakt), ruhige
Maschine, Leerung vor jedem Lauf, beide auf demselben Stand `f893bb7d`:

| Reihe | SC-026 (Median) | Streuung | SC-027 (Median) | Streuung | Verhältnis |
|---|---|---|---|---|---|
| Metadaten, kalt | 7996 ms | 6,3 % | 708 ms | 2,9 % | 11,3× |
| Metadaten, warm | 7472 ms | 14,0 % | 720 ms | 5,2 % | 10,4× |
| Inhalt, kalt | 8465 ms | 8,6 % | 1119 ms | 8,0 % | 7,6× |
| Inhalt, warm | 8890 ms | 15,9 % | 1075 ms | 4,5 % | 8,3× |

**Zwei Befunde, und beide widersprechen der Deutung vom 2026-08-31.**

**Erstens: Die Zwischenspeicherung greift auf keinem der beiden Rechner.** Ein
wiederholter Zugriff ist auf SC-026 um den Faktor 1,07 und 0,95, auf SC-027 um
0,98 und 1,04 billiger als der erste — also auf beiden gar nicht. Dass das
Verfahren einen greifenden Zwischenspeicher sehr wohl sieht, belegt die
Gegenprobe: dieselben Dateien im Container-Dateisystem, mit demselben Code
gelesen, kosten **1 ms** (Metadaten) und **8 ms** (Inhalt) statt Sekunden.

**Zweitens: Der Rechner-Unterschied liegt in der Grundgeschwindigkeit der
Brücke.** SC-027 ist schon im kalten Durchlauf rund acht- bis elfmal schneller.
Auf einen einzelnen Datei-Zugriff gerechnet sind das **12,1 ms gegen 1,6 ms**.
Das erklärt die Laufzeit der E2E-Suite (38 Minuten gegen mehrere Stunden)
vollständig und ohne jede Annahme über Zwischenspeicher, denn die Suite startet
je Prüffall eine Anwendung, die immer dieselben Dateien einzeln liest. Die
Unit-Suite bleibt unberührt, weil sie den Bestand nur einmal liest (4:43 gegen
rund 4 Minuten).

**Nebenbefund:** Der Zwischenspeicher wird auf beiden Rechnern gefüllt und
danach nicht mehr angefasst — er wächst im kalten Durchlauf und bleibt über die
warmen auf das Kilobyte genau stehen, ohne dass die Zeit fällt. Das passt zum
Einhänge-Modus, nicht zu einem Rechner-Unterschied.

**Auch die Streuung unterscheidet die Rechner:** SC-026 streut mit 6,3 bis
15,9 Prozent deutlich stärker als SC-027 mit 2,9 bis 8,0. Unerklärt, aber
festgehalten, weil eine spätere Erklärung des Geschwindigkeits-Unterschieds
auch dazu passen sollte.

**Die Einhängung ist auf beiden Rechnern identisch:** 9p mit `cache=0x5`,
`noatime`, `msize=65536`, `access=client`, `trans=fd`. Der zuletzt verbliebene
Umgebungs-Kandidat ist damit ebenfalls erledigt.

**Neun geprüfte Erklärungen**, keine trägt den Unterschied: die sieben vom
2026-08-31 (Prozessorleistung und Speicher, Synchronisations-Dienst, Ordner-Ort,
WSL-Fassung samt Kernel, Mount-Einstellungen, Docker-Fassung,
Virenschutz-Ausschlüsse), dazu die NTFS-Fortschreibung der letzten Zugriffszeit
(`DisableLastAccess = 2` auf beiden) und eine abweichende WSL-Konfigurationsdatei
(auf beiden nicht vorhanden). Die Einzelheiten stehen im zugehörigen Vorgang.

### Beide Läufe gleichzeitig auf einem Rechner

Gemessen am 2026-08-28 in der realen Release-Konstellation: Der Windows-Lauf bleibt bei 27,5 min, der Linux-Lauf steigt von 38,6 auf 44,5 min (+15 %). **Kein Fehlschlag war der Last zuzuschreiben** — der Linux-Lauf riss unter Last exakt dieselben drei Fälle wie lastfrei, und die vier Prüfdateien, die den am 2026-08-07 belegten Versagens-Mechanismus tragen, liefen 3 von 3 grün. Nacheinander kosten beide Läufe rund 67 Minuten, gleichzeitig 44,5.

**Die Anordnung vom 2026-08-07 ist am 2026-08-31 vom Product Owner geschärft worden:** Die beiden **Plattform-Läufe eines Releases** (Windows-Suite und Linux-Container-Suite über denselben Stand) laufen **parallel** — genau die oben gemessene Konstellation, und die Zahlen sind ihre Grundlage. Daran ändert der Lauf in der Maschine nichts (Entscheidung des Product Owners vom 2026-10-24, Anforderung `4S-001112`): Seit dem 2026-10-26 fährt der Windows-Ablauf-Lauf am Stamm-Rechner in der virtuellen Maschine, weiterhin gleichzeitig mit dem Linux-Lauf. Die Zahlen oben stammen aus Läufen am Bildschirm des Rechners. Für den Lauf in der Maschine liegen drei Mess-Läufe vom 2026-10-25 parallel zum Linux-Lauf vor, mit 1:14 h, 1:16 h und 1:10 h für das Gate (3989 grün, 1 rot); am Rechner brauchte der Windows-Ablauf-Lauf parallel zu Linux zuletzt 1,6 h (Release-Strecke 1.152.0 am 2026-10-24) und in der Messung oben vom 2026-08-28 27,5 min. Alles Übrige der Anordnung gilt unverändert, insbesondere nie zwei Läufe derselben Plattform und kein Bau parallel zu einer Suite; der Wortlaut steht in den Entwicklungsrichtlinien, Kapitel 11. Der Lauf in der Maschine und die Unit-Suite am Rechner sind zwei Windows-Läufe auf demselben Rechner und laufen deshalb nicht gleichzeitig. Anlass: Beim Release 1.123.0 verlängerte die serielle Lesart die Strecke um Stunden.

### Benannte Auslassungen

Eine Prüfung, die auf einer Plattform **gegenstandslos** ist, wird ausdrücklich ausgenommen und nennt ihren Grund am Prüffall; sie bleibt weder stillschweigend rot noch läuft sie stillschweigend ins Leere. Der Bestand am 2026-08-28 unter Linux:

| Ausgenommen | Grund |
|---|---|
| Anlage-Zeitpunkt einer Datei (3 Fälle) | über die Windows-Schicht gesetzt; die Anwendung führt dort dieselbe bewusste Lücke |
| gemapptes Netzlaufwerk (2 Fälle) | Laufwerksbuchstaben gibt es dort nicht; die Anwendung führt dieselbe bewusste Lücke |
| Schreibweisen-Zweitsuche (1 Fall) | prüft die case-insensitive Suche |
| echter Browser-Lauf (2 Fälle) | braucht einen installierten Browser, den das Abbild nicht mitbringt |
| kurze Schreib-Sperre mit exklusivem Griff (Unit-Gruppen in `test/unit/schreib-sperre.test.js` und `test/unit/schreib-sperre-verknuepfung.test.js` und Ablauf-Fall `SPERRE-GRIFF-01`, seit 2026-11-27) | der exklusive Griff ist eine Eigenschaft von Windows; unter Linux schreibt die Anwendung ohne Sperre, allein mit dem Vergleich, und das prüft der Fall «AK6» dort |

Dazu zwei Zusicherungen, die **auf Windows begrenzt** statt ausgenommen sind, weil sie dort eine Aussage haben und anderswo keine: der Ausbruch über den Rückwärts-Schrägstrich und der Außen-Pfad in Windows-Schreibweise. Beide haben eine Schwester-Zeile, die in Wirts-Schreibweise überall prüft. Seit dem 2026-10-21 kommt eine dritte hinzu (Vorgang 4T-002337): Der Ablauf-Fall `WS-10` sichert allein unter Windows zu, dass der lange Arbeitsbereichs-Name bei 1280 Bildpunkten Fensterbreite einzeilig in seine Zelle passt, weil die nötige Breite an der Schrift des Systems hängt; seine Schwester-Zeile, einzeilig genau dann, wenn die Zelle dafür breit genug ist, sonst umbrochen und nie gekürzt, prüft überall.

**Wo die Auslassung nach außen erscheint:** Die Release-Hinweise nennen je Plattform, was geprüft wurde und was nicht (`docs/release-notes-template.md`, Abschnitt «System-Anforderungen»). Eine stillschweigende Nicht-Prüfung liest sich später wie eine vollständige Abdeckung.

## Snapshots der Render-Pipeline

Die Markdown-Fixtures unter `test/fixtures/render/` werden in
`test/unit/render/snapshots.test.js` durch `renderMarkdown` geschickt
und als Vitest-Snapshots eingefroren
(`test/unit/render/__snapshots__/`). Regeln:

- **Eine Fixture pro Konstrukt-Familie**; neue Markdown-Konstrukte
  bekommen eine eigene Fixture im selben Ordner —
  der Spec nimmt alle `.md`-Dateien automatisch auf.
- **Snapshot-Updates sind ein bewusster Schritt**: nie blind
  `vitest -u` laufen lassen; zuerst den Diff des Snapshots lesen und
  prüfen, ob die Änderung gewollt ist (eigene Code-Änderung oder
  legitimes Library-Update) — sonst ist es eine Regression.
- **Maschinenunabhängigkeit**: `renderMarkdown` arbeitet ohne
  Pfad-Auflösung (Bild-Einbettung liegt im Preload), die Snapshots
  dürfen keine absoluten Pfade enthalten.
- **DOM-abhängige Pfade** (P-02-Block-Sanitizer mit DOMParser) testet
  `sanitizer-dom.test.js` mit `@vitest-environment jsdom`; in purem
  Node fällt der Sanitizer auf Voll-Escaping zurück, weshalb die
  Node-Snapshots der Portable-Fixtures escaptes Tabellen-HTML zeigen —
  das ist erwartet und stabil.
- **Mermaid** wird nur als Container gesnapshottet (`language-mermaid`-
  Code-Block); das SVG entsteht erst im Renderer und schwankt
  versionsabhängig.

## Abdeckungs-Matrix

`test/abdeckungs-matrix.json` ordnet jedem Eintrag des Funktions-Katalogs
(`help.feature.*` und `help.shortcut.*` aus der deutschen Sprachfassung — seit
0.29.0 die Quelle der generierten Handbuch-Funktions-Seite; seit `3E-000278`
liegen sie in den Fragmenten `src/i18n/fragments/de/help-feature.json` und
`help-shortcut.json`, das Erzeugnis `src/i18n/de.json` entsteht beim Bau) eine Testart
und Testdateien zu. Der Meta-Test
`test/unit/abdeckungs-matrix.test.js` erzwingt das in `npm test` (und
damit im Testsuite-Gate): ein neuer Katalog-Eintrag ohne Matrix-Pflege
bricht den Lauf. Die Vollständigkeit der Handbuch-Seiten selbst sichert
zusätzlich `test/unit/manual-pages.test.js` (alle fünf Sprachfassungen
pro Registry-Seite, Titel-Keys, keine verwaisten Dateien); den Text-Stil
sichert `test/unit/hilfetext-stil.test.js` (keine Fremdprodukt-Verweise
und keine Versions-Historie in Handbuch-Seiten und Katalog-Texten,
Stil-Regeln aus den Entwicklungsrichtlinien,
Kapitel 13).

**Feld `sichtbarkeit` an Unit- und Snapshot-Einträgen** (seit dem
2026-09-03, Regel in den Entwicklungsrichtlinien, Kapitel 10): Ein Unit-
oder Snapshot-Fall liest Quelltext oder Markup und sieht nicht, ob ein
Bedienelement in der realen Anordnung sichtbar ist. Deshalb trägt jeder
Eintrag mit Testart `unit` oder `snapshot` das Feld `sichtbarkeit` in
einer von drei Formen: eine Liste rendernder E2E-Specs (`test/e2e/…`),
die das Bedienelement sichtbar machen; `entfällt: <Grund>`, wenn kein
dauerhaft sichtbares Bedienelement betroffen ist (Markdown-Konstrukt,
Abfrage-Ausgabe, Kommando ohne eigenes Element, Eintrag im nativen
Anwendungsmenü); oder `offen: <Grund>` für die Altbestand-Lücke der
Sichtung vom 2026-09-03. Der Meta-Test erzwingt das Feld, prüft die
Existenz der Specs und deckelt die `offen:`-Einträge auf ihren Stand —
ein neues Bedienelement bringt seinen E2E-Fall mit, ein weiterer
`offen:`-Eintrag ist kein Weg. Wer ein Element ohne eigenen Katalog-Key
einführt, hält dieselbe Regel über den Kopf-Kommentar seiner Prüfgruppe
ein: Struktur-Prüfungen nennen den Fall, der die Wirkung nachweist.

**Die Kennung wird gezogen, nicht gewählt** (seit dem 2026-09-21): Die `id`
eines neuen Matrix-Eintrags kommt aus der atomaren Reservierung am gemeinsamen
Ablage-Ort, nicht aus einem Blick in die eigene Datei:

```bash
node scripts/nummern-reservierung.js --matrix F 2 --vorhaben "<Vorhaben>"
```

`F` für einen Eintrag des Funktions-Katalogs, `S` für ein Tastenkürzel; die
Anzahl ist der zusammenhängende Block. Das Werkzeug zählt über den
Integrationsstand, den eigenen Zweig **und** die offenen Reservierungen aller
Arbeitsbereiche; die Reservierung verfällt selbsttätig, sobald die Kennungen
unter demselben Katalog-Schlüssel in der Matrix von `main` stehen. Ohne
`--matrix` bleiben `F` und `S` abgewiesen — dort wären es die zurückgebauten
Präfixe der Anforderungsachse. **Grund:** «nächste freie Nummer» heißt ohne
gemeinsamen Ablage-Ort «frei im eigenen Zweig»; viermal haben zwei Zweige
deshalb dieselbe Kennung vergeben, zuletzt `F-301` und `F-302` am 2026-09-15.
Der Meta-Test findet die Doppelung zuverlässig, aber erst nach dem
Zusammenführen — die Reparatur fällt dann in die Release-Strecke. **Wer den
Aufruf vergisst**, merkt es weiterhin erst dort; das bleibt so, weil eine
Kennung ohne Reservierungs-Spur nicht prüfbar ist, sobald die Reservierung
verfallen ist. Eine offene Reservierung mit fremd vergebener Kennung meldet
dagegen schon das Lagebild beim Sitzungs-Start.

**Regressionstest-Pflicht pro Bugfix:** Jeder behobene Fehler erhält einen Regressionstest auf der passenden Ebene (Unit, Snapshot oder E2E), nach Möglichkeit zuerst als fehlschlagender Test, dann der Fix; die Befund- bzw. Task-ID steht als Kommentar am Test. **Szenario-Treue bei gemeldeten Befunden** (Retrospektive vom 2026-08-05): Der Regressionstest eines vom Product Owner oder aus dem Feld gemeldeten Befunds stellt den **gemeldeten Ablauf** nach (Fenster-, Sitzungs- und Daten-Lage der Meldung), nicht das Minimal-Szenario der diagnostizierten Ursache; die Diagnose bestimmt den Fix, die Meldung bestimmt den Test. Gegenüber dem Product Owner heißt ein gemeldeter Befund erst «behoben», wenn sein Ablauf nachgestellt grün ist; davor lautet die Rückmeldung «Fix umgesetzt, Nachweis im nachgestellten Szenario». Anlass: Ein Restore-Fix bestand das Minimal-Szenario (eine App, kleines Profil) und fiel am realen Mehr-Fenster-Profil durch.

**E2E-Fall pro neuem Bedien-Weg über eine Prozess-Brücke** (seit dem 2026-09-14, Anlass `4T-001747`, Fehlerklasse `L10`/`U3`): Ein Bedien-Weg, der auf dem Weg zur Wirkung eine **Prozess-Brücke**, eine **Fokus-Führung** oder eine **zurückgestellte Neu-Übergabe** passiert, bekommt seinen E2E-Fall an der gestarteten Anwendung, **bevor** der Product Owner zum Testen aufgefordert wird — nicht erst, nachdem er einen Befund gemeldet hat. Grund: In jsdom ist jede dieser drei Nahtstellen durch einen gestellten Nachbarn ersetzt, und ein Prüffall, der den Nachbarn selbst stellt, prüft seine eigene Annahme mit. Das ist keine neue Stufe, sondern die Anwendung des Eintritts-Kriteriums aus Stufe 1 der Teststrategie («eine gezielte E2E-Spec dort, wo das Kriterium ausschließlich end-zu-end beobachtbar ist») auf einen benannten Fall-Typ. Belegt: Drei Abnahme-Befunde an der Verweis-Karte der Canvas-Stufe 3 lagen an genau diesen drei Nahtstellen, alle jsdom-Fälle waren grün, und der nachgereichte E2E-Fall ist ohne die Behebung in drei von vier Fällen rot. **Kein Wächter** — welcher Weg eine Brücke passiert, ist eine Aussage über den Bau und nicht über eine Datei-Menge; die Regel hängt am Prüf-Block des Tasks, in dem der Bedien-Weg entsteht.

**Test-Pflege-Schritt pro Epic:** Jedes Epic mit Code-Änderungen erweitert die Suite um seine neuen Funktionen (Feature-Tests plus Snapshot-Fixtures); ein Feature gilt erst mit Test als fertig. Technisch abgesichert durch den Vollständigkeits-Meta-Test: neue `help.feature.*`-/`help.shortcut.*`-Keys ohne Eintrag in `test/abdeckungs-matrix.json` lassen `npm test` fehlschlagen.

**Falle des Stil-Wächters:** Sein Muster für Versions-Historie trifft
jede dreistufige Nummer der Form `\d.\d+.\d{1,3}`, und es prüft
zeilenweise ohne Ausnahme für Code-Blöcke. Nummern-Beispiele in
Handbuch- und Katalog-Texten (Gliederungs-Nummerierung, Listen-Tiefe)
bleiben deshalb **zweistufig** (`1`, `1.1`, `1.2`); tiefere Strukturen
werden verbal beschrieben. Ein Beispiel wie `(1, 1.1, 2.3.1)` lässt die
Suite fehlschlagen, auch innerhalb eines Code-Blocks.

**Der Eintrag gehört in den Commit seines Schlüssels.** Der Meta-Test
misst den **gesamten** Bestand, und der pre-commit-Hook prüft **jeden
Commit einzeln** gegen den Index. Ein Commit, der einen neuen
`help.feature.*`- oder `help.shortcut.*`-Schlüssel einführt, ohne den
Matrix-Eintrag mitzubringen, ist deshalb für sich rot — auch wenn der
Bestand zwei Commits später wieder stimmt. Das trifft besonders den
üblichen Zuschnitt, bei dem das Kommando in einem Umsetzungs-Task
entsteht und der Funktions-Katalog erst im Hilfe- und Handbuch-Task
folgt: Der Schlüssel bringt seinen Matrix-Eintrag mit, unabhängig
davon, welcher Task ihn fachlich verantwortet. Aufgefallen ist das an
einem Kommando-Schlüssel, dessen Eintrag für den nachfolgenden
Hilfe-Task vorgemerkt war.

**Pflege bei neuen Funktionen**:

1. Neue `help.*`-Keys anlegen (Konvention in den
   Entwicklungsrichtlinien,
   Kapitel 13).
2. Tests schreiben (E2E in `test/e2e/funktionen/`, Unit/Snapshot nach
   Lage) und in der Matrix eintragen: `key`, `id` aus der Reservierung
   (`node scripts/nummern-reservierung.js --matrix F 1 --vorhaben "…"`,
   Regel oben), `testart` (`e2e`/`unit`/`snapshot`), `tests`
   (Pfade relativ zum Repo-Root), optional `hinweis`.
3. Nur wenn ein Kürzel ein reiner Menü-Accelerator ist (Playwright
   erreicht das native Menü nicht): `testart: "ipc"` mit dem getesteten
   IPC-Kanal in der `begruendung`. Nur wenn etwas prinzipiell nicht
   automatisierbar ist (OS-Dialoge, native Menüleiste, OS-Fenster-
   Geometrie): `testart: "manuell"` mit substanzieller `begruendung` —
   solche Punkte gehören in die Gesamtabnahme-Checkliste.

Die E2E-Funktions-Suite liegt unter `test/e2e/funktionen/` (eine Spec
pro Funktionsgruppe); `describe`-Titel tragen die Matrix-IDs.

## PM-Dokument-Linter

`scripts/lint-pm-dokumente.js` prüft die Projektmanagement-Dokumente gegen die
PM-Konventionen (Dateiname und Identität, Frontmatter, Metadaten-Schema,
Body-Kapitel, Hierarchie und Bidirektionalität, Überblick-Konsistenz, Notation
der Eltern-Listen, Verweis-Disziplin). Die Überblick-Konsistenz der erzeugten
Abschnitte prüft er seit dem 2026-10-10 nur im Lauf der Merge-Queue
(`EM4ME_QUEUE_LAUF=1`) oder mit `--sichten`, weil allein die Queue den
Überblick erzeugt; das Register der Abarbeitungs-Liste
`Projektmanagement/abarbeitungs-liste.json` prüft er in jedem Lauf. Eingebunden über
`test/unit/pm-dokumente.test.js`, läuft er in `npm test` und damit im
Testsuite-Gate der Merge-Queue; zusätzlich fährt ihn der pre-commit-Hook
direkt gegen den Git-Index. Die Parse-Logik teilt er sich mit
`scripts/verify-dashboard.js` über das Modul `scripts/pm-parse.js`. Bekannte
Altbestand-Funde sind in `scripts/pm-lint-baseline.json` grandfathered; neue
oder geänderte Dokumente, die eine Regel verletzen, stehen nicht in der Baseline
und lassen den Lauf fehlschlagen. Je Regelgruppe belegt eine Negativ-Probe im
Test, dass die Regel anschlägt. Die Fälle der Hierarchie-Gruppe (E1/E2,
E4 sowie das Regel-Paar E5/E6 um den Bearbeitungs-Zustand eines Bündels) liegen
seit 4T-001104 in `test/unit/pm-hierarchie.test.js`, weil die Sammel-Datei am
800-Zeilen-Budget stand; der Schnitt folgt der Modul-Naht des Linters aus
4T-000973.

Die Regelgruppe N (seit 4T-002965) prüft in jedem Lauf das Register der
Abarbeitungs-Liste `Projektmanagement/abarbeitungs-liste.json`, Logik in
`scripts/lint-pm-abarbeitung.js`. Sperrend sind N1 (Form des Registers samt
Festlegung je Eintrag, keine Termine oder Dauern als Feld, kein Schlüssel zweimal
im selben Objekt, gemeldet mit dem betroffenen Eintrag), N2 (jedes offene
Vorhaben genau einmal erfasst, direkt oder über sein Zug-Vorhaben;
Pflege-Gefäße ausgenommen), N3 (nur bekannte, nicht abgeschlossene Vorhaben)
und N4 (ein Eintrag auf «bereit» erfüllt die Bereit-Kriterien: offene
Einzel-Anforderung, offene Aufgabe, eine Aufgabe ohne offene Punkte; die
Meldung nennt je Vorhaben das fehlende Kriterium). Der
N5-Hinweis sperrt nicht und meldet einen der obersten fünf Ränge, der weder
läuft noch bereit ist. Der N6-Hinweis (seit 4T-002976) sperrt ebenfalls nicht und
meldet jede nicht abgeschlossene Einzel-Anforderung ohne Platz: Kein Vorhaben in
der Rang-Folge, unter «nebenher» oder unter «nicht eingeplant», kein offenes
Dauer-Gefäß und keine ihrer Aufgaben nennt sie, direkt oder bei einem offenen
Objekt über ihr Feature; diese Nennungs-Regel teilt der Wächter mit dem
Rechen-Modul. Über zwanzig Treffern steht eine Zeile mit der Zahl je Feature,
die Einzelliste gibt `node scripts/lint-pm-abarbeitung.js --ohne-platz` aus.
Eine Sperre wäre falsch, weil nach der Regel «Anforderung zuerst» jede
Anforderung vor ihrem Vorhaben entsteht. Ohne Register im geprüften Stand
schweigt die Gruppe.
Laufende Vorhaben ohne eigenen Rang stehen in der Liste `nebenher` ohne
Zustand (seit 4T-002979); sie zählen für N2 und N3 wie ein Rang. Das Register
liest allein `leseRegister` des Moduls, auch für das Rechen-Modul
`scripts/abarbeitung.js`, damit Wächter und Rechnung dasselbe sehen.
Grüne und rote Fälle je Regel samt Rot-Probe in
`test/unit/pm-abarbeitung.test.js`.
