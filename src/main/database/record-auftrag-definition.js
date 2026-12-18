// 4T-002534 (Epic 3E-000267, S2, E9.1): Solange die Definition einer Tabelle
// gesperrt ist, nimmt die Schreib-Schnittstelle keinen Datensatz-Auftrag an diese
// Tabelle an.
//
// **Warum nachsehen und nicht die Definitions-Sperre mitnehmen.** Nähme jeder
// Datensatz-Auftrag die Sperre der Definition, stünde sie in der festen Ordnung
// vor allen übrigen; zwei gleichzeitige Aufträge an verschiedenen Datensätzen
// derselben Tabelle träfen dann an ihr aufeinander, und der zweite würde
// abgewiesen statt an der Beleg-Datei kurz zu warten (Prüffall «zwei
// gleichzeitige Aufträge» in `db-record-auftrag-sperren.test.js`). Nachgesehen
// wird deshalb **unter** der Sperre der Beleg-Datei: Ein Schema-Auftrag nimmt
// Definition und Beleg-Datei zusammen, und wer die Beleg-Datei hält, sieht eine
// liegende Definitions-Sperre sicher. Ein Schema-Auftrag, der danach beginnt,
// wartet seinerseits an der Beleg-Datei, bis dieser Auftrag fertig ist, und liest
// erst dann.
//
// **Geurteilt wird über die eine Verwaltung des Prozesses** (`lebendeSperren`):
// Ein Absturz-Rest oder eine abgelaufene Sperre hält nichts auf, eine Sperre des
// eigenen Prozesses (ein laufender Schema-Auftrag dieses Fensters) dagegen schon.
// Fail-closed: Ohne Auskunft wird abgewiesen.
'use strict';

const { ART_DEFINITION, ART_CHANGE_LOG, loeseGegenstand } = require('./lock-store.js');
const { LAGEN, befund } = require('./record-auftrag-pruefung.js');

/**
 * Liegt die Definitions-Sperre einer Tabelle des Auftrags?
 *
 * @param {object} sperrVerwaltung Die Sperr-Verwaltung des Prozesses.
 * @param {string} bereichsWurzel Wurzel des Bereichs.
 * @param {Array<{tabelle: string, position?: number}>} anweisungen
 * @returns {Promise<object|null>} Die Lage `gesperrt` mit Gegenstand und Konflikt, sonst null.
 */
async function definitionGesperrt(sperrVerwaltung, bereichsWurzel, anweisungen) {
  if (!sperrVerwaltung || typeof sperrVerwaltung.lebendeSperren !== 'function')
    return befund(LAGEN.gesperrt, { grund: 'definitionUnbekannt' });
  const liste = await sperrVerwaltung.lebendeSperren(bereichsWurzel);
  if (!liste || liste.ok !== true)
    return befund(LAGEN.gesperrt, { grund: (liste && liste.code) || 'definitionUnbekannt' });
  const tabellen = new Map();
  for (const { tabelle, position } of anweisungen) {
    const g = loeseGegenstand(bereichsWurzel, { art: ART_CHANGE_LOG, tabelle });
    if (g.ok && !tabellen.has(g.schluessel)) tabellen.set(g.schluessel, { tabelle, position });
  }
  for (const sperre of liste.sperren) {
    if (!sperre.gegenstand || sperre.gegenstand.art !== ART_DEFINITION) continue;
    const g = loeseGegenstand(bereichsWurzel, sperre.gegenstand);
    const treffer = g.ok ? tabellen.get(g.schluessel) : undefined;
    if (treffer === undefined) continue;
    return befund(LAGEN.gesperrt, {
      tabelle: treffer.tabelle,
      position: treffer.position,
      gegenstand: { art: ART_DEFINITION, tabelle: treffer.tabelle },
      konflikt: sperre.konflikt || null,
      grund: 'definition',
    });
  }
  return null;
}

module.exports = { definitionGesperrt };
