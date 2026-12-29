// 4T-003204 (Bündel 3E-000494): Der Anteil der Preload-Brücke an den
// Rückfragen und Meldungen rund ums Speichern: ungespeicherte Änderungen vor
// dem Schließen, Konflikt mit einer Änderung von außen, Fehlschlag beim
// Schreiben und fehlender Ordner des Bereichs.
//
// Eigenes Modul nach dem Muster `settingsBridge`, weil `preload.js` auf seinem
// eingefrorenen Größen-Budget steht: Die drei bestehenden Einträge sind mit
// unveränderten Namen hierher gezogen, damit der neue Kanal des fehlenden
// Bereichs die Brücke nicht wachsen lässt.
//
// Reine Kanal-Bindungen ohne eigenen Zustand. `ipcRenderer` kommt als Parameter
// und nicht per Require, damit das Modul ohne Electron prüfbar bleibt.
'use strict';

/**
 * Die Kanal-Bindungen der Speicher-Dialoge.
 *
 * @param {object} ipcRenderer Electron-IPC des Anzeige-Prozesses.
 * @returns {object} Einträge für das Brücken-Objekt.
 */
function speicherDialogeBruecke(ipcRenderer) {
  return {
    // Dialog-Helfer fuer Dirty-State und Konflikt-Strategie
    confirmCloseDirty: (opts) => ipcRenderer.invoke('dialog:confirmCloseDirty', opts),
    confirmConflict: (opts) => ipcRenderer.invoke('dialog:confirmConflict', opts),
    // 4T-002875: Angabe `{ pfad, code, satz?, roh? }` statt eines fertigen Textes.
    showSaveError: (angabe) => ipcRenderer.invoke('dialog:showSaveError', angabe),
    // 4T-003204: Ordner des Bereichs fehlt; Antwort 'retry' | 'saveAs' | 'cancel'.
    showAreaMissing: (angabe) => ipcRenderer.invoke('dialog:showAreaMissing', angabe),
    // 4T-003504: «Sicherung nicht möglich» mit Grund und drei Wegen.
    showBackupFailed: (angabe) => ipcRenderer.invoke('dialog:showBackupFailed', angabe),
  };
}

module.exports = { speicherDialogeBruecke };
