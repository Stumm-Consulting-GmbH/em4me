// Zwei Rückfragen des Speicherns, solange nichts geschrieben ist: Der Ordner des
// Bereichs fehlt (`dialog:showAreaMissing`), und der bisherige Stand lässt sich
// nicht sichern (`dialog:showBackupFailed`). Beide haben drei feste Knöpfe; die
// Abfolge danach steuert der Anzeige-Prozess
// (src/renderer/modules/views/speicher-fehler.js).
//
// Ausgelagert aus dialogs.js, 4T-003504, damit das Modul der Dialoge in seinem
// Zeilen-Budget bleibt. Eigener Zustand: keiner.
'use strict';

/**
 * Registriert die beiden Kanäle.
 *
 * @param {(channel: string, fn: Function) => void} handle Anmeldung am IPC-Register.
 * @param {{dialog: object, senderWindow: Function, tForWindow: Function}} deps
 *   Dialog-Modul von Electron, Fenster zum Ereignis, Text in der Sprache des Fensters.
 */
function registerSpeicherRueckfragen(handle, { dialog, senderWindow, tForWindow }) {
  // 4T-003204 (Bündel 3E-000494): Der Ordner des Bereichs fehlt oder ist nicht
  // erreichbar, das Dokument ist nicht gespeichert. Drei feste Knöpfe, die
  // Abfolge danach steuert der Anzeige-Prozess. Der Text behauptet bewusst kein
  // Löschen. Liefert 'retry' | 'saveAs' | 'cancel'; Escape ist «Abbrechen».
  handle('dialog:showAreaMissing', async (event, angabe) => {
    const owner = senderWindow(event);
    const t = (k) => tForWindow(owner, k);
    const pfad = angabe && typeof angabe.pfad === 'string' ? angabe.pfad : '';
    const result = await dialog.showMessageBox(owner || undefined, {
      type: 'warning',
      title: t('save.areaMissingTitle'),
      message: t('save.areaMissingMessage'),
      detail: pfad,
      buttons: [
        t('save.areaMissingRetry'),
        t('save.areaMissingSaveAs'),
        t('save.areaMissingCancel'),
      ],
      defaultId: 1,
      cancelId: 2,
      noLink: true,
    });
    return ['retry', 'saveAs', 'cancel'][result.response] || 'cancel';
  });

  // 4T-003504: Die Sicherung vor dem Überschreiben gelang nicht. «Speichern
  // unter…» ist die Vorgabe, weil es nichts überschreibt; Escape ist
  // «Abbrechen». Der Grund wählt den Satz über eine feste Liste, nie über den
  // hereingereichten Text selbst; `fremd` heißt, es ginge eine inzwischen
  // geänderte Fassung der Datei verloren. Liefert 'saveAs' | 'ohne' | 'cancel'.
  handle('dialog:showBackupFailed', async (event, angabe) => {
    const owner = senderWindow(event);
    const t = (k) => tForWindow(owner, k);
    const a = angabe && typeof angabe === 'object' ? angabe : {};
    const pfad = typeof a.pfad === 'string' ? a.pfad : '';
    const grund = ['defekt', 'gesperrt'].find((g) => g === a.grund) || 'sonstig';
    const result = await dialog.showMessageBox(owner || undefined, {
      type: 'warning',
      title: t('save.backupFailedTitle'),
      message: t(`save.backupFailed.${grund}`),
      detail: a.fremd === true ? `${pfad}\n\n${t('save.backupFailedForeign')}` : pfad,
      buttons: [
        t('save.backupFailedSaveAs'),
        t('save.backupFailedWithout'),
        t('save.backupFailedCancel'),
      ],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    return ['saveAs', 'ohne', 'cancel'][result.response] || 'cancel';
  });
}

module.exports = { registerSpeicherRueckfragen };
