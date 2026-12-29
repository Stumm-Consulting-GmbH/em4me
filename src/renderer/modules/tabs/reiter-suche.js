'use strict';

// Aus tabs.js gezogen (3E-000496), damit die Datei in ihrem Zeilen-Budget bleibt:
// Suche nach dem Reiter einer Datei über alle Spalten des Fensters. Reiner Helfer
// ohne Importe; so bleibt er außerhalb des Import-Kreises der Reiter.

/**
 * @param {Array<{tabs: Array<{path: string|null}>}>} panes Spalten des Fensters.
 * @param {string} path Pfad der Datei.
 * @returns {{paneIdx: number, tabIdx: number}|null} Ort des Reiters oder null.
 */
export function findTabAcrossPanes(panes, path) {
  for (let p = 0; p < panes.length; p++) {
    const idx = panes[p].tabs.findIndex((t) => t.path === path);
    if (idx >= 0) return { paneIdx: p, tabIdx: idx };
  }
  return null;
}
