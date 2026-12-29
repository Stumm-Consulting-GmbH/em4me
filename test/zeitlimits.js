// 4T-000944 (Epic 3E-000156): Zeitlimits teurer Prüf-Fälle, benannt nach ihrem
// Auslöser.
//
// Das voreingestellte Limit von Vitest (5000 ms, `vitest.config.mjs`) bleibt
// bewusst eng, damit ein echter Hänger nicht in einem pauschal hohen Wert
// untergeht. Es reicht aber für Fälle nicht, die einen realen Prozess starten,
// den vollen Repositoriums-Bestand lesen oder ein Erzeugnis bauen: Ihre
// isolierte Laufzeit liegt zwar deutlich darunter, unter Fremdlast auf dem
// Rechner reißen sie die Grenze trotzdem. Genau dieses Fehlerbild ist zwischen
// dem 2026-08-06 und dem 2026-08-18 sechsmal aufgetreten, in vier Dateien, und
// wurde jedes Mal punktuell mit einer nackten Zahl an der betroffenen Stelle
// behandelt.
//
// Die Zahlen stehen deshalb hier, unter einem Namen, der ihren **Auslöser**
// nennt. Das hat drei Wirkungen: Wer einen neuen teuren Fall schreibt, findet
// den passenden Wert, statt ihn zu schätzen; wer einen Wert ändern will, ändert
// ihn an einer Stelle; und der Wächter `scripts/lint-test-zeitlimits.js` kann
// prüfen, dass kein Limit als nackte Zahl in einer Prüfdatei landet.
//
// Ein Limit ist eine **Obergrenze, kein Laufzeit-Ziel**: Ein billiger Fall in
// einer teuren Datei läuft weiterhin in Millisekunden. Wer ein Limit anhebt,
// hebt es hier an und begründet es im Kommentar.
//
// ES-Modul, weil ausschließlich die Prüfdateien es importieren; der Wächter
// unter scripts/ liest die Namen deshalb aus dem Quelltext statt per require.

// Realer Prozess-Start (git, node, npm) im Aufbau oder im Prüf-Schritt.
// Belegt: `verlauf-erzeugen` legt je Fall ein Wegwerf-Repositorium an und
// fährt reale git-Läufe; isoliert rund 2 s, unter Last über 5 s.
// Angehoben am 2026-08-31 von 30 s, aus demselben Grund wie das
// Bestands-Limit darunter: Im Linux-Container auf SC-026 zahlt auch ein
// git-Prozess über die Windows-Brücke ein Vielfaches, und der worktree-Fall
// von `pm-dokumente` riss die 30 s dreimal in Folge. Obergrenze, kein Ziel.
export const PROZESS_ZEITLIMIT = 90000;

// Lesen des vollen Repositoriums-Bestands (über 1300 Aufgaben-Dateien, rund
// 6 s allein für den Lauf über die Dateien). Belegt an `pm-dokumente` und
// `ueberblick-aggregate`, die das 5000-ms-Limit auch **isoliert** rissen.
// Angehoben am 2026-08-31 von 30 s: Im Linux-Container auf SC-026 zahlt jeder
// Datei-Zugriff über die Windows-Brücke rund das Siebenfache (test/README,
// gemessene Größenordnungen), und unter der dortigen Synchronisations-Last
// rissen zwei Voll-Läufe in Folge die 30 s. Obergrenze, kein Laufzeit-Ziel.
export const BESTAND_ZEITLIMIT = 90000;

// Aufbau des Suchindex über eine Kopie des vollen Projektmanagement-Bestands
// (Aufgaben, Anforderungen, Eigenschafts-Profile), belegt an
// `project-dashboard-queries` (4T-003016): Der Fall kopiert den Bestand, lässt
// den Index darüber aufbauen und rechnet danach die Kennzahlen nach. Gemessen
// am 2026-12-09 bei 3606 Aufgaben- und 1208 Anforderungs-Dateien unter der
// Last eines Voll-Laufs: Kopie 8,8 s, Index 33,5 s, Fall gesamt 52 s. Bis
// dahin wartete die Prüfdatei in einer festen Schleife von nominell 30 s auf
// den Index und trug `BESTAND_ZEITLIMIT`; am selben Tag kippte der Fall auf
// einem zweiten Rechner an genau dieser Schleife. Der Bestand wächst mit jedem
// Vorgang. Die Prüfdatei wartet auf den Index höchstens die Hälfte dieses
// Werts, der Rest bleibt für Kopie und Auswertung. Obergrenze, kein
// Laufzeit-Ziel.
export const BESTAND_INDEX_ZEITLIMIT = 240000;

// Vollständiger Bau eines Erzeugnisses (Webseite, Handbuch) innerhalb eines
// Falls. Belegt am 2026-07-25, als ein Bau-Test unter Last das
// Testsuite-Gate der Merge-Queue blockierte.
//
// 2026-08-30/31 (4T-001290, Epic 3E-000224): Der Wert stand hier für einen Tag auf
// 60 s und ist wieder auf 30 s zurückgenommen — er blieb also, wo er war. Der
// Vorgang ist trotzdem festgehalten, weil seine Messreihe die einzige ist, die
// die STREUUNG dieses Falls beziffert, und weil das Zurücknehmen die Regel
// unten belegt statt sie nur zu zitieren.
//
// Der Fall «interne Verweise treffen vorhandene Dateien» in web-handbuch, vier
// Messungen desselben Falls:
//
//   isoliert, ohne Nebenläufigkeit ............................  5,7 s
//   Voll-Lauf am 2026-08-30, ROT ..............................  30,4 s
//   Voll-Lauf am 2026-08-30 kurz darauf, gleiche Datei-Zahl ...  10,0 s
//   Voll-Lauf am 2026-08-31 nach der Behebung zu 4T-001283 ......  15,6 s
//
// Ausgelöst hatte den roten Lauf das blosse Hinzukommen ZWEIER Prüfdateien:
// Dieselbe Suite lief unmittelbar davor ohne sie grün, mit ihnen zweimal in
// Folge rot, und der Vergleichslauf mit vollem Produktiv-Code ohne die beiden
// neuen Dateien war wieder grün. Die beiden tragen zusammen 217 ms Rechenzeit
// bei — sie kosten nichts, sie verdrängen. Der Auslöser ist damit reine
// Parallelitäts-Last und kein Fach-Fehler.
//
// ZURÜCKGENOMMEN, weil die Anhebung sich als unnötig erwiesen hat: Die
// Behebung der Ketten-Auflösung (4T-001283) hat die Suite so entlastet, dass der
// Fall am 2026-08-31 mit den zwei zusätzlichen Prüfdateien bei 15,6 s liegt und
// die 30-s-Grenze wieder trägt (Voll-Lauf grün, 4943 Fälle). Damit gilt hier
// dieselbe Lehre, die der Merkposten weiter unten aus 4T-001283 zieht: Eine
// Grenze, die ein zweites Mal steigt, verdeckt einen Befund. Die Grenze bleibt
// scharf, der Befund bleibt sichtbar.
//
// WAS OFFEN BLEIBT und als 4T-001321 (Epic 3E-000032) verortet ist: Die Streuung
// oben ist der eigentliche Befund. Zwischen 10,0 s und 30,4 s liegt Faktor 3
// bei gleicher Datei-Zahl; der Mittelwert liegt bequem unter jeder Grenze, die
// Spitzen reissen sie. Daraus folgt für jeden, der hier misst: EIN einzelner
// grüner Lauf beweist nichts, auch der vom 2026-08-31 nicht. Ein absolutes
// Zeitlimit skaliert nicht mit einer wachsenden Suite, und jede weitere
// Prüfdatei irgendeines Epics kann den nächsten Bau-Fall kippen.
export const BAU_ZEITLIMIT = 30000;

// Mehrere Auslöser zugleich: Prozess-Start **und** vollständiges Lesen eines
// großen Bestands. Belegt an `quellcode-export`, das reale git- und
// npm-Läufe fährt und danach über 500 Dateien einliest.
export const SCHWER_ZEITLIMIT = 60000;

// Reine Rechnung über einen großen Raster ohne Prozess-Start und ohne Lesen
// des Bestands. Belegt an `kalender-festschreibung` (4T-002363): je Definition
// rund 80 000 Tage mit allen Auskünften des Kalender-Kerns, isoliert 1,3 bis
// 2,9 s je Fall, unter der Last eines Voll-Laufs über 5 s. Obergrenze, kein Ziel.
export const RECHEN_ZEITLIMIT = 60000;

// Bau der gesamten Webseite einmal je Prüfdatei (Roadmap-Sichten mit allen
// Sprachfassungen). Der Bau selbst ist der Prüf-Gegenstand, nicht sein Umfeld.
export const VOLLBAU_ZEITLIMIT = 120000;

// Aufräum-Hooks, die Wegwerf-Bäume löschen. Sie brauchen mehr Luft als die
// Fälle selbst, weil Windows-Dateisperren das Löschen verzögern und weil ein
// Hook, der ins Limit läuft, einen roten Lauf mit **null** fehlgeschlagenen
// Tests erzeugt, also das am schwersten zu deutende Fehlerbild.
export const AUFRAEUM_ZEITLIMIT = 60000;

// Mess-Fälle, die nur auf Verlangen laufen (über eine Umgebungsvariable) und
// nie in der gewöhnlichen Suite: Sie messen die Dauer eines Wegs an seiner
// Größen-Grenze. Das Limit ist eine weite Obergrenze und kein Ziel; die
// gemessene Dauer steht in der Ausgabe des Falls und im Vorgang. Belegt am
// Mess-Fall des Einlesens einer CSV-Datei nahe 5 MB (4T-002635): Vorschau und
// Schreiben zusammen rund 50 bis 65 s, je nach Stand des Schreibwegs.
export const MESSFALL_ZEITLIMIT = 600000;

// Warten auf echte Meldungen des Betriebssystems über Datei-Änderungen
// (4T-002829, Epic 3E-000446): Die gemeinsame Bereichs-Beobachtung sammelt
// Meldungen 50 ms und meldet eine Datei erst nach 200 ms ohne Änderung; ein
// Fall wartet nacheinander auf mehrere solcher Meldungen, und unter der Last
// eines Voll-Laufs kommen sie verzögert. Isoliert liegen die Fälle bei 0,3 bis
// 1,5 s. Die Prüfdateien warten je Meldung höchstens ein Drittel davon.
// Obergrenze, kein Laufzeit-Ziel.
export const BEOBACHTUNG_ZEITLIMIT = 15000;

// Warten auf den Suchindex eines kleinen Bereichs (3E-000492): Ein Fall wartet
// die Frist des Programms von rund drei Sekunden bis zu zweimal ab oder liest
// nach einem Umbau, bevor der Index nachgezogen hat; das voreingestellte Limit
// von 5 s reicht dafür nicht. Obergrenze, kein Laufzeit-Ziel.
// Seit dem 2026-12-27 (4T-003529) setzt die Warte-Hilfe
// test/unit/index-warte-helfer.js diesen Wert als Voreinstellung jeder
// Prüfdatei, die sie einbindet, für Fälle und Vorbereitungen: Unter der Last
// eines vollen Laufs dauert der Aufbau eines Bereichs-Index länger als 5 s.
export const INDEX_WARTE_ZEITLIMIT = 15000;

// 4T-001283: Hier stand vom 2026-08-29 bis zum 2026-08-30 ein
// BESTAND_CONTAINER_ZEITLIMIT von 180 s. Es war die ausdrücklich benannte
// Sofort-Maßnahme zu einem Fall, der im Container die 60-s-Grenze riss, und ist
// mit der Behebung seiner Ursache **entfallen** statt ein drittes Mal angehoben
// zu werden.
//
// Die Ursache lag nicht am Prüfstand, sondern im Werkzeug: Der Regel-Leser der
// Ketten-Auflösung las bei jedem Aufruf das ganze Aufgaben-Verzeichnis neu.
// Gemessen über den Bestand waren das 6072 Verzeichnis-Lesungen mit zusammen
// 9,7 Millionen Einträgen; mit Verzeichnis-Karte und Inhalts-Zwischenspeicher
// ist es **eine** Lesung. Der Fall liegt seither im Container bei 3,5 s statt
// über 60 s und trägt wieder SCHWER_ZEITLIMIT wie die übrigen Fälle seiner
// Datei.
//
// Der Merkposten bleibt hier stehen, weil die Lehre allgemeiner ist als ihr
// Anlass: Eine Zeitgrenze, die zweimal an derselben Stelle steigt, misst nicht
// mehr den Prüfstand, sondern verdeckt einen Befund.
