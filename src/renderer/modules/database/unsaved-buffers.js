// 4T-002638: Die Meldung ungespeicherter Puffer-Stände vor einem Auftrag an
// eine Tabellen-Datei.
//
// Die Fenster-Darstellung (`views/pane-render.js`) kennt die geänderten Reiter
// und speist hier ein, wie sie ihre Stände meldet; ein Handgriff der Datenbank
// ruft die Meldung, bevor er seinen Auftrag stellt. Das Modul ist bewusst ein
// Blatt ohne Importe: Bände die Fenster-Darstellung den Handgriff selbst ein,
// entstünde ein Import-Zyklus über Ordner-Grenzen (Wächter
// `ordner-import-zyklen`), weil der Handgriff seinerseits Module der Ansicht
// einbindet.

let meldePuffer = async () => {};

/**
 * Speist die Meldung der ungespeicherten Stände ein; ohne Einspeisung
 * geschieht beim Aufruf nichts.
 *
 * @param {() => Promise<unknown>} fn Meldet die ausstehenden Stände aller geänderten Reiter.
 */
export function setzePufferMeldung(fn) {
  if (typeof fn === 'function') meldePuffer = fn;
}

/**
 * Meldet die ungespeicherten Stände, bevor ein Auftrag gestellt wird.
 *
 * @returns {Promise<unknown>}
 */
export function meldeUngespeichertePuffer() {
  return meldePuffer();
}
