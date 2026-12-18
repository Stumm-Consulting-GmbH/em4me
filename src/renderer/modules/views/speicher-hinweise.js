// Hinweise nach dem Speichern eines Dokuments: Befunde einer Karteikarte und
// der Ausgang von Rückfrage und Beleg einer geänderten Tabellen-Definition.
// Gerufen beim Speichern von Hand und unter neuem Namen (save-export.js) und
// beim Speichern im Hintergrund (views.js).
//
// Ausgezogen aus save-export.js beim Nachzug des Zug-Zweigs 3E-000406 auf das
// Release 1.164.0, damit das Modul in seinem Zeilen-Budget bleibt; die
// Funktionen sind verschoben. Statusleiste, Zustand und Spalten-Zugriff reicht
// der Aufrufer herein (`speicherHinweisUmgebung` in views.js), damit das Modul
// keinen Import-Ring über Ordner-Grenzen schließt (Wächter ordner-import-zyklen).

import {
  karteiBefundMeldung,
  markiereKarteiDateikopf,
  uebernimmKarteiBefunde,
  zeichneKarteiFeldHinweise,
} from '../database/karteikarte-befunde.js';

/**
 * 4T-002404 (Epic 3E-000266, F3 A): Die Befunde einer Karteikarte aus dem
 * Ergebnis des Speicherns übernehmen und zeigen — in der Statusleiste und in
 * jeder Spalte, die das Dokument gerade zeigt, am Eigenschafts-Bereich und an
 * der Dateikopf-Zeile. Das Speichern selbst ist an dieser Stelle gelungen; die
 * Befunde ändern daran nichts. Die Statusleiste meldet beim Speichern von Hand
 * immer, im Hintergrund nur, wenn sich die Befunde geändert haben, damit nicht
 * jedes automatische Speichern dieselbe Meldung wiederholt.
 *
 * @param {string} pfad Pfad des gespeicherten Dokuments.
 * @param {Array<object>|undefined} befunde Angabe `karteiBefunde` des Ergebnisses.
 * @param {{vonHand: boolean, umgebung: {hinweis: Function, state: object,
 *   getPaneEls: Function}}} optionen `umgebung` aus `speicherHinweisUmgebung()`.
 */
export function zeigeKarteiBefunde(pfad, befunde, { vonHand, umgebung }) {
  const { hinweis, state, getPaneEls } = umgebung;
  const { anzahl, geaendert } = uebernimmKarteiBefunde(pfad, befunde);
  if (anzahl > 0 && (vonHand || geaendert)) {
    hinweis('database.card.savedFindings', {
      text: karteiBefundMeldung(anzahl),
      duration: 6000,
    });
  }
  for (let p = 0; p < state.panes.length; p++) {
    const pane = state.panes[p];
    const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
    if (!tab || tab.path !== pfad) continue;
    const els = getPaneEls(p);
    if (!els) continue;
    zeichneKarteiFeldHinweise(els.propertiesFields, pfad);
    markiereKarteiDateikopf(els.renderedHtml, pfad);
  }
}

/**
 * 4T-002400 (Epic 3E-000267, F2 A): Ließ sich der Beleg einer geänderten
 * Definition nicht schreiben, sagt die Statusleiste es. Gespeichert ist
 * trotzdem; der Hinweis ändert am Ausgang nichts.
 *
 * @param {object|null|undefined} ergebnis Ergebnis des Speicherns.
 * @param {Function} hinweis Meldung in der Statusleiste (showStatusbarHint).
 */
export function zeigeDefinitionsBelegHinweis(ergebnis, hinweis) {
  // 4T-002539 (Epic 3E-000267, F2 A): In der Rückfrage «Nur den Text speichern»
  // gewählt; die Daten sind nicht angepasst, kein Schema-Schritt entstand.
  if (ergebnis && ergebnis.definitionNurText === true)
    hinweis('database.textChange.textOnlyHint', { duration: 8000 });
  // Teil B (E-D, E-E): als Schema-Änderung ausgeführt, oder gespeichert, ohne
  // dass ein Schema-Schritt eingetragen werden konnte.
  if (ergebnis && ergebnis.definitionAusgefuehrt === true)
    hinweis('database.textChange.executedHint', { duration: 8000 });
  if (ergebnis && ergebnis.definitionOhneSchritt === true)
    hinweis('database.textChange.noStepHint', { duration: 8000, error: true });
  if (!ergebnis || ergebnis.definitionsBeleg !== 'fehlgeschlagen') return;
  hinweis('database.definitionLog.saveFailed', { duration: 6000, error: true });
}
