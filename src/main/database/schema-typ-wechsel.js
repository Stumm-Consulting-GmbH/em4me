// 4T-002536 (Epic 3E-000267, F7 A, S10): Was der Typ-Wechsel über die Text-Arbeit
// (`schema-typ-wechsel-plan.js`) hinaus braucht — die Ziel-Tabelle eines neuen
// Datensatz-Verweises in der Sicht des Bereichs und die Zahl der Werte, die im
// neuen Typ ungültig sind.
//
// **Gezählt wird aus denselben Befunden wie in der Konsistenz-Prüfung.** Der
// Schema-Auftrag prüft jeden Datensatz aller Segmente und Karteikarten mit
// `pruefeDatensatz` gegen die geänderte Definition (S10); hier werden davon die
// Befunde des gewechselten Feldes gezählt, die den Wert im neuen Typ verwerfen:
// der Typ-Befund und die Befunde der Verweis-Prüfung. Eine leere Zelle trägt
// keinen solchen Befund und zählt nicht. Nicht auflösbar heißt, dass der Wert
// keinen Datensatz der Ziel-Tabelle trifft.
'use strict';

const { findeKopfDatei } = require('./record-regel-hilfen.js');
const { KONSISTENZ_BEFUNDE } = require('./konsistenz-befunde.js');

const ZIEL_CODES = Object.freeze({
  bereichNichtBereit: 'schemaBereichNichtBereit',
  zielUnbekannt: 'schemaZielTabelleUnbekannt',
});

const UNGUELTIG = new Set([
  KONSISTENZ_BEFUNDE.typVerletzt,
  KONSISTENZ_BEFUNDE.verweisTabelleUnbekannt,
  KONSISTENZ_BEFUNDE.verweisZielFehlt,
  KONSISTENZ_BEFUNDE.verweisMehrdeutig,
  KONSISTENZ_BEFUNDE.verweisSchluesselMehrteilig,
]);

const NICHT_AUFLOESBAR = new Set([
  KONSISTENZ_BEFUNDE.verweisTabelleUnbekannt,
  KONSISTENZ_BEFUNDE.verweisZielFehlt,
]);

/**
 * Prüft, ob die Ziel-Tabelle eines neuen Datensatz-Verweises im Bereich steht.
 *
 * @param {{status: string, sicht?: object}|null} antwort Die Sicht des Bereichs.
 * @param {string|null} ziel Name oder Pfad der Ziel-Tabelle; null ohne Verweis.
 * @returns {null|{ok: false, code: string}} null, wenn nichts dagegen spricht.
 */
function pruefeZiel(antwort, ziel) {
  if (ziel === null) return null;
  if (!antwort || antwort.status !== 'ready' || !antwort.sicht)
    return { ok: false, code: ZIEL_CODES.bereichNichtBereit };
  if (findeKopfDatei(antwort.sicht, ziel) === null)
    return { ok: false, code: ZIEL_CODES.zielUnbekannt, feld: ziel };
  return null;
}

/**
 * Zählt die im neuen Typ ungültigen Werte eines Feldes.
 *
 * @param {Map<string, Array<{code: string, feld: string|null}>>} befunde Je
 *   Datensatz-Kennung die Befunde gegen die geänderte Definition.
 * @param {string} feldName Name des gewechselten Feldes.
 * @returns {{ungueltig: number, nichtAufloesbar: number}}
 */
function zaehleUngueltige(befunde, feldName) {
  const name = String(feldName).toLowerCase();
  let ungueltig = 0;
  let nichtAufloesbar = 0;
  for (const liste of befunde.values())
    for (const b of liste) {
      if (typeof b.feld !== 'string' || b.feld.toLowerCase() !== name || !UNGUELTIG.has(b.code))
        continue;
      ungueltig += 1;
      if (NICHT_AUFLOESBAR.has(b.code)) nichtAufloesbar += 1;
    }
  return { ungueltig, nichtAufloesbar };
}

module.exports = { ZIEL_CODES, pruefeZiel, zaehleUngueltige };
