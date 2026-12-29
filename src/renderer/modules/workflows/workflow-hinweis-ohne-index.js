// 4T-003402 (Nachtrag Fehler-Release 2): Ein Schritt `rename` oder `move` hat
// eine Datei bewegt, die kein Dokument ist, und der Verweis-Nachzug hat
// Verweise ohne Endung in Dokumenten stehen lassen, deren Bereichs-Index noch
// aufgebaut wurde (`effect.linkUpdate.ohneIndex`, documents/link-update.js).
// Die Vorsicht bleibt, das Schweigen nicht: Die Statusleiste nennt es je
// Schritt einmal, und die erste Journal-Zeile des Schritts trägt die Angabe
// `ohneIndex` ({ anzahl, name }), damit die Seite «Workflow-Läufe» sie auch
// nach einem Lauf ohne Zuschauer zeigt (workflow-laeufe-spalten.js).
//
// 4T-003456: Denselben Weg nimmt die Angabe `keinUtf8`, wenn Verweise stehen
// blieben, weil ein Dokument nicht in UTF-8 vorliegt.
//
// Eigener Zustand: keiner.
'use strict';

import { t } from '../../i18n.js';
import { showStatusbarHint } from '../views/views.js';
import { keinUtf8Angabe, nachzugHinweis, ohneIndexAngabe } from '../views/link-update-fehler.js';

/** So lange steht der Hinweis in der Statusleiste. */
const HINWEIS_MS = 8000;

/**
 * Vermerkt übersprungene Dokumente eines Schritts im Journal und in der
 * Statusleiste.
 *
 * @param {object[]|undefined} zeilen Journal-Zeilen der Workflow-Datei, nach
 *   dem Vermerk der Wirkung dieses Schritts; dessen Zeilen stehen am Ende.
 * @param {object} antwort Antwort des Schritts `{ ok, line, keyword, effect }`.
 * @returns {void}
 */
export function vermerkeOhneIndex(zeilen, antwort) {
  const wirkung = antwort && antwort.ok ? antwort.effect : null;
  const linkUpdate = wirkung ? wirkung.linkUpdate : null;
  const angaben = { ohneIndex: ohneIndexAngabe(linkUpdate), keinUtf8: keinUtf8Angabe(linkUpdate) };
  if (!angaben.ohneIndex && !angaben.keinUtf8) return;
  // Die erste Zeile dieses Schritts: Er hat je gemeldetem Pfad eine Zeile ans
  // Ende gelegt; eine frühere Runde derselben Zeile bleibt unberührt.
  const liste = Array.isArray(zeilen) ? zeilen : [];
  const neu = Array.isArray(wirkung.paths)
    ? wirkung.paths.filter((p) => typeof p === 'string' && p !== '').length
    : 0;
  const zeile = neu > 0 ? liste[liste.length - neu] : null;
  if (zeile && zeile.line === antwort.line && zeile.command === antwort.keyword) {
    for (const [feld, angabe] of Object.entries(angaben)) if (angabe) zeile[feld] = angabe;
  }
  showStatusbarHint(null, { text: nachzugHinweis(linkUpdate, t), duration: HINWEIS_MS });
}
