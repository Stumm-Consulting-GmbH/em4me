// 4T-000359 (Epic 3E-000066): reine Entscheidungslogik fuer die Notiz-Synchronisation
// bei einem note:changed-Broadcast. Bewusst abhaengigkeitsfrei (kein DOM, kein
// state), damit sie ohne Renderer-Umgebung unit-testbar ist.
'use strict';

// Entscheidet, wie eine Spalte auf einen eingehenden Broadcast reagiert. Die
// Baseline ist der zuletzt geladene bzw. erfolgreich geschriebene Notiz-Stand
// der Spalte.
//   'ignore'   incoming gleicht der Baseline (schon aktuell) oder einem Text,
//              den diese Spalte gerade selbst schreibt (Eigen-Broadcast)
//   'adopt'    kein lokaler Bearbeitungsstand -> fremde Fassung uebernehmen
//   'conflict' lokale ungespeicherte Aenderung trifft eine fremde Aenderung
//
// 4T-003135 (Epic 3E-000488): `pendingTexts` sind die Texte der laufenden
// eigenen Schreib-Aufträge für dieses Dokument. Der Hauptprozess schickt die
// Rundmeldung vor der Antwort; bis dahin setzte das Panel die Baseline schon
// vor dem Schreiben, damit das eigene Echo ihr glich. Das hielt nach einem
// Fehlschlag einen Stand fest, der nie geschrieben wurde, und ließ ein spätes
// Echo eines überholten Auftrags das Feld zurücksetzen. Jetzt erkennt die
// Entscheidung das eigene Echo am laufenden Auftrag, und die Baseline folgt
// erst dem gelungenen Schreiben.
export function decideNoteSync(incoming, baseline, currentValue, pendingTexts = []) {
  if (incoming === baseline) return 'ignore';
  if (pendingTexts.includes(incoming)) return 'ignore';
  if (currentValue === baseline) return 'adopt';
  return 'conflict';
}
