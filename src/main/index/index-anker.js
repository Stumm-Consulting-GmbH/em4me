// 4T-003267 (Epic 3E-000500, Stories 4S-000204 und 4S-000124): Sprungziele der
// Überschriften im Bereichs-Index, nach derselben Regel wie in der Anzeige.
//
// **Eine Quelle statt einer zweiten Regel.** Der Index erkennt die
// Überschriften-Zeilen selbst und reicht nur ihre Quellzeilen an
// `ueberschriftenAnker` (toc.js), wie es der Editor für das
// Inhaltsverzeichnis tut (`tocQuelleAus`). Eigene Kennung, Auszeichnung, Bild
// und Zählung gleichnamiger Überschriften entscheidet damit der Zerleger der
// Anzeige. Er folgt dem Stand der Erweiterungen (index-kommentare.js).
'use strict';

const { ueberschriftenAnker } = require('../../shared/markdown/plugins/toc.js');
const { zerleger } = require('./index-kommentare.js');

/**
 * Die Anker der Überschriften in Dokument-Reihenfolge.
 *
 * Ohne Überschrift wird der Zerleger nicht geladen. Ergibt die Zerlegung eine
 * andere Zahl von Überschriften oder scheitert sie (zwei gleiche eigene
 * Kennungen), kommt null zurück, und der Aufrufer nimmt seine bisherige Regel.
 *
 * @param {string[]} quellen Quelltext je Überschrift (Setext mit Unterstreichung).
 * @param {string[]} definitionen Zeilen mit Verweis-Definitionen des Dokuments;
 *   ohne sie ergäbe `[Text][name]` in einer Überschrift einen anderen Anker.
 * @returns {string[]|null}
 */
function ankerAusQuellen(quellen, definitionen) {
  if (!quellen.length) return [];
  const anker = ueberschriftenAnker(zerleger(), [...quellen, ...definitionen].join('\n\n'));
  // Die Quelle nennt je Überschrift auch ihre Zeile; der Index führt nur den Anker.
  return Array.isArray(anker) && anker.length === quellen.length ? anker.map((e) => e.anker) : null;
}

module.exports = { ankerAusQuellen };
