// 4T-003135 (Epic 3E-000488): Gemeinsame Meldung eines gescheiterten Schreibens.
//
// Notiz, Block-Eigenschaften, Regal-Zuordnung und Sidebar-Varianten schreiben
// im Hintergrund, ohne Speichern-Knopf. Scheitert das Schreiben, erfuhr der
// Anwender bisher nichts davon. Diese eine Stelle setzt die Meldung in der
// Statusleiste zusammen: zuerst die Stelle (was nicht gespeichert wurde), dann
// der Grund, abgeleitet aus der Antwort des Hauptprozesses.
//
// Antwort-Form der Schreib-Kanäle: `{ ok: true, … }` oder
// `{ ok: false, error, code? }`. `code` nennt den Ausgang des gemeinsamen
// Schreibers (`busy`, `collision`, `defekt`); Kanäle ohne `code` (Regal) tragen
// dieselbe Kennung in `error`. Das Regal lehnt außerdem fachlich ab, ohne einen
// Schreib-Versuch; auch diese Kennungen stehen in `error`. Eine geworfene Ausnahme kommt hier als fehlende
// Antwort an.
'use strict';

import { t } from '../i18n.js';

// Kennung der Antwort nach Text-Schlüssel des Grundes. `suspended` heißt: Die
// Begleitdatei wurde in dieser Sitzung schon als defekt erkannt.
const GRUND_KEYS = {
  busy: 'save.writeBusyFile',
  collision: 'save.writeCollision',
  defekt: 'save.writeDefect',
  suspended: 'save.writeDefect',
  // 4T-003456: Eine Begleitdatei schreibt nur die Anwendung, in UTF-8; andere
  // Bytes darin heißen, dass sie beschädigt ist.
  keinUtf8: 'save.writeDefect',
  // 4T-003268: Der Bereich hat gewechselt, bevor geschrieben wurde; am
  // Schreiben ist nichts gescheitert.
  'area-changed': 'sidebarVariants.areaChanged',
  // Fachliche Ablehnungen der Regal-Zuordnung (src/main/books/shelves.js): Am
  // Schreiben ist nichts gescheitert, der allgemeine Grund wäre falsch.
  'not-a-book': 'shelfView.rejectedNotABook',
  'unknown-dir': 'shelfView.rejectedFolderMissing',
  'duplicate-book': 'shelfView.rejectedDuplicate',
  'unknown-book': 'shelfView.rejectedNotInShelf',
  'no-shelf': 'shelfView.noShelf',
  invalid: 'shelf.invalidSettingsMessage',
  'invalid-name': 'shelf.createInvalidNameMessage',
};

// Gelungen ist nur eine vorhandene Antwort ohne `ok: false`.
export function schreibenGelungen(antwort) {
  return !!antwort && antwort.ok !== false;
}

export function schreibGrundKey(antwort) {
  const kennung = antwort ? antwort.code || antwort.error : null;
  return (typeof kennung === 'string' && GRUND_KEYS[kennung]) || 'save.writeOther';
}

// Zeigt die Meldung fünf Sekunden als Fehler-Hinweis und gibt ihren Text
// zurück. Die Statusleiste hat genau ein Meldungs-Element; eine frühere
// Meldung desselben Vorfalls wird ersetzt, nicht gestapelt.
//
// Die Statusleiste kommt über einen Laufzeit-Import (Muster canvas-pane.js):
// Ein statischer Bezug auf `views.js` schlösse einen Datei-Zyklus über
// Ordner-Grenzen, denn die Aufrufer dieses Moduls hängen selbst an `views.js`,
// und der Ordner-Import-Wächter ist eine Ratsche. Die Meldung erscheint damit
// einen Takt später; ein Fehlschlag des Imports bleibt folgenlos, der Text
// geht trotzdem an den Aufrufer zurück. Der Import wird einmal angestoßen und
// gemerkt, damit mehrere Meldungen in der Reihenfolge ihrer Aufrufe erscheinen;
// scheitert er, wird der Merker verworfen, und die nächste Meldung versucht es
// erneut.
let statusleiste = null;

export function meldeSchreibFehlschlag(stellenKey, antwort) {
  const text = `${t(stellenKey)} ${t(schreibGrundKey(antwort))}`;
  statusleiste = statusleiste || import('./views/views.js');
  statusleiste
    .then((modul) => modul.showStatusbarHint(null, { text, error: true, duration: 5000 }))
    .catch(() => {
      statusleiste = null;
    });
  return text;
}
