// Inhalt des Fehler-Dialogs beim Speichern (`dialog:showSaveError` in
// src/main/ipc/dialogs.js): Pfad und ein Satz zum Code statt einer inneren
// Kennung oder des rohen Textes des Betriebssystems.
//
// Ausgelagert aus dialogs.js, 4T-002875 (Epic 3E-000451), damit das Modul der
// Dialoge in seinem Zeilen-Budget bleibt. Eigener Zustand: keiner.
'use strict';

// 4T-002875 (Epic 3E-000451, Plan-Punkt 11): Der Fehler-Dialog beim Speichern
// zeigt nie eine innere Kennung und nie den rohen Text des Betriebssystems,
// sondern den Pfad und einen Satz zum Code. Die Codes stammen aus den Kanälen
// `file:save` und `file:saveAs` (`src/main/ipc/files.js`): Fehler-Codes des
// Dateisystems aus dem Schreib-Baustein, die Ordner-Bindung (`outside-folder`),
// die Bereichs-Grenze (`outside-area`) und die beiden Ausgänge des Bausteins
// `busy` und `collision` mit ihren gemeinsamen Sätzen. Jeder übrige Code,
// etwa `split-failed`, `invalid-path` oder `unknown`, bekommt den
// allgemeinen Satz.
const SPEICHER_FEHLER_SAETZE = Object.freeze({
  EACCES: 'save.error.permission',
  EPERM: 'save.error.permission',
  EROFS: 'save.error.readOnlyMedium',
  ENOSPC: 'save.error.diskFull',
  ENOENT: 'save.error.folderMissing',
  'outside-area': 'save.error.outside',
  'outside-folder': 'save.error.outside',
  busy: 'save.writeBusy',
  collision: 'save.writeCollision',
  // 4T-003456: Die Datei liegt nicht in UTF-8 vor (documents/text-bytes.js).
  keinUtf8: 'save.notUtf8',
});

/**
 * Der Schlüssel des Satzes zu einem Code des Speicherns.
 *
 * @param {unknown} code
 * @returns {string}
 */
function speicherFehlerSchluessel(code) {
  return typeof code === 'string' && Object.hasOwn(SPEICHER_FEHLER_SAETZE, code)
    ? SPEICHER_FEHLER_SAETZE[code]
    : 'save.error.general';
}

/**
 * Inhalt des Fehler-Dialogs beim Speichern aus der Angabe des Anzeige-Prozesses.
 * Eine Angabe in anderer Form zeigt den allgemeinen Satz ohne Pfad.
 *
 * `satz` trägt die Abweisung des Definitions-Schutzes, die der Hauptprozess
 * mit Rolle und Tabelle bereits übersetzt gebildet hat (`bausteinAntwort` in
 * `files.js`); sie lässt sich aus dem Code allein nicht neu bilden. `roh` ist
 * der Fehler-Text des Hauptprozesses; er geht ins Protokoll, nie in den Dialog.
 *
 * @param {{pfad?: string, code?: string, satz?: string, roh?: string}|unknown} angabe
 * @param {(key: string) => string} t
 * @returns {{detail: string, roh: string, pfad: string, code: string}}
 */
function speicherFehlerInhalt(angabe, t) {
  const a = angabe && typeof angabe === 'object' ? angabe : {};
  const pfad = typeof a.pfad === 'string' ? a.pfad : '';
  const code = typeof a.code === 'string' ? a.code : '';
  const satz =
    typeof a.satz === 'string' && a.satz !== '' ? a.satz : t(speicherFehlerSchluessel(code));
  return {
    detail: pfad ? `${pfad}\n${satz}` : satz,
    roh: typeof a.roh === 'string' ? a.roh : '',
    pfad,
    code,
  };
}

module.exports = { speicherFehlerInhalt };
