// 4T-003181 (Epic 3E-000492): Was nach «Speichern unter» am Pfad eines Reiters
// nachzuziehen ist. Auszug aus `save-export.js`, im Verhalten unverändert; er
// macht dort Platz für die Behandlung geteilter Dokumente.
//
// Blatt-Modul mit gereichtem Zugang (4T-003216): Fenster-Zustand und
// `closeTab` reicht der Aufrufer herein. Ein Import von `app-state.js` oder
// `tabs.js` zöge die Datei in den eingefrorenen Import-Kreis über
// Ordner-Grenzen (`scripts/ordner-import-ausnahme.json`), den der Wächter
// `ordner-import-zyklen` nicht wachsen lässt.

import { api } from '../app/api.js';

/**
 * Beobachtung vom alten auf den neuen Pfad umstellen.
 *
 * M-14 (4T-000170): Der alte Pfad wird nur entwatcht, wenn kein anderer Tab
 * ihn noch offen hat (Check analog closeTab). Der eigene Tab trägt bereits den
 * neuen Pfad und matcht nicht mehr.
 */
export async function stelleBeobachtungUm(oldPath, newPath, zustand) {
  if (oldPath && oldPath !== newPath) {
    const stillElsewhere = zustand.panes.some((p) => p.tabs.some((tb) => tb.path === oldPath));
    if (!stillElsewhere) api.unwatchFile(oldPath);
  }
  // Watcher für den neuen Pfad registrieren (kleiner Round-Trip über
  // file:read; der zurückgegebene Inhalt ist exakt das, was eben geschrieben
  // wurde, er wird verworfen).
  try {
    await api.readFile(newPath);
  } catch {
    /* nur Watcher-Registrierung, Lesefehler hier irrelevant */
  }
}

/**
 * R4-11 (4T-000170): Save-As auf einen bereits offenen Pfad würde sonst
 * Duplikat-Tabs hinterlassen (reloadFile/markFileMissing erreichen nur den
 * ersten). Der soeben gespeicherte Tab übernimmt; andere Tabs mit demselben
 * Pfad werden geschlossen. skipDirtyCheck ist hier bewusst: Deren Buffer-Basis
 * ist durch das Überschreiben der Datei überholt, und die maßgebliche
 * Nutzer-Aktion ist der gerade bestätigte Save-As.
 *
 * 4T-003420: Ist der gespeicherte Reiter inzwischen selbst geschlossen,
 * übernimmt er nichts mehr. Ein anderer Reiter der Datei mit ungespeichertem
 * Text bleibt dann stehen; ohne ungespeicherten Text schließt er weiterhin,
 * weil er sonst den überholten Stand der Datei zeigte.
 */
export async function schliesseDubletten(tab, { zustand, closeTab }) {
  const uebernimmt = zustand.panes.some((p) => p.tabs.includes(tab));
  let dup;
  do {
    dup = null;
    for (let p = 0; p < zustand.panes.length && !dup; p++) {
      const ti = zustand.panes[p].tabs.findIndex(
        (tb) => tb !== tab && tb.path === tab.path && (uebernimmt || !tb.dirty),
      );
      if (ti >= 0) dup = { paneIdx: p, tabIdx: ti };
    }
    if (dup) await closeTab(dup.paneIdx, dup.tabIdx, { skipDirtyCheck: true });
  } while (dup);
}
