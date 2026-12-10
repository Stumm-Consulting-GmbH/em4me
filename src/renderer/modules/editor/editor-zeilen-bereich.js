// 4T-003055 (Epic 3E-000463): Die Rechnung des gemeinsamen Schreibwegs der
// Flächen-Ansichten, herausgelöst aus `app-init.js`, damit sie ohne
// EditorView prüfbar ist. Verhalten unverändert gegenüber dem bisherigen
// Rumpf von `ersetzeZeilenBereich` (4T-001654, 4T-001849).
//
// **Vertrag.** Ersetzt die Zeilen `vonZeile` bis `bisZeile` (1-basiert,
// einschließlich) durch `text`; `bisZeile < vonZeile` heißt «nichts zu
// ersetzen, nur einfügen». Ein ersetzter Bereich wird immer durch mindestens
// eine Zeile ersetzt, auch wenn `text` leer ist: Ein leerer Text ist eine
// leere Zeile, kein Entfernen. Wer Zeilen entfernen will, nimmt eine
// Nachbarzeile in Bereich und Text auf (so `zeilenAenderung` der Tafel).
//
// Canvas-Fläche und Kanban-Tafel schreiben beide über diese eine Fassung;
// zwei Kopien wären zwei Orte, an denen die Rand-Fälle (leerer Bereich,
// Bereich hinter dem Dokument-Ende) auseinanderlaufen könnten.
'use strict';

/**
 * Die Änderung am Dokument für einen Zeilen-Bereich.
 *
 * @param {{lines: number, length: number, line: Function}} doc Dokument des
 *   Editors (`state.doc` aus `@codemirror/state`).
 * @param {{vonZeile: number, bisZeile: number, text: string}} angaben
 * @returns {{from: number, to: number, insert: string}} Änderung für
 *   `view.dispatch({ changes })`.
 */
export function zeilenBereichAenderung(doc, { vonZeile, bisZeile, text }) {
  const von = Math.max(1, Math.min(Number(vonZeile) || 1, doc.lines + 1));
  const bis = Number(bisZeile) || 0;
  if (bis < von) {
    // Kein Bereich zu ersetzen: Der Text wird als neue Zeile eingefügt.
    if (von > doc.lines) return { from: doc.length, to: doc.length, insert: `\n${text}` };
    const stelle = doc.line(von).from;
    return { from: stelle, to: stelle, insert: `${text}\n` };
  }
  return {
    from: doc.line(von).from,
    to: doc.line(Math.min(bis, doc.lines)).to,
    insert: text,
  };
}
