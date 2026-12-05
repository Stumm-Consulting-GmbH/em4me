// 4T-002879 (Epic 3E-000451): Der Satz einer Abweisung des Definitions-Schutzes
// (4T-002906), herausgelöst aus `src/main/database/definitions-schutz.js`, damit
// ein Fenster ihn aus dem Urteil im Ergebnis eines Kanals bildet, wie beim
// gesammelten Ergänzen der Journal-Eigenschaften. Prozess-neutral: Die
// Übersetzung kommt herein.
'use strict';

const { steckbriefNamen } = require('./database-steckbrief.js');

// --- Die Meldungs-Auswahl -------------------------------------------------------------
//
// 4T-002931 (Story 4S-001267; Auflage 1 der Antwort 24 der Steuerung): Die
// Auswahl ist EIN Stück, Zustand hinein, Meldungs-Schlüssel und Platzhalter
// heraus. Sie liegt hier im geteilten Modul, damit Haupt-Prozess und Fenster
// denselben Satz bilden (4T-002879); die Prüfung bleibt im Definitions-Schutz.

/**
 * Meldungs-Schlüssel und Platzhalter-Werte zu einer Abweisung.
 *
 * @param {object} urteil Abweisung aus der Prüfung (`code`, `art`, `tabelle`,
 *   `rolle`, `grund`, bei mehreren Steckbriefen `steckbriefe`).
 * @returns {{schluessel: string, werte: {rolle: string, tabelle: string,
 *   steckbriefe?: string[]}}} `steckbriefe` als Dateinamen in Pfad-Reihenfolge.
 */
function schutzMeldung(urteil) {
  const werte = { rolle: urteil.rolle || '', tabelle: urteil.tabelle || '' };
  if (urteil.code === 'defineNichtErlaubt') {
    const art = urteil.art === 'steckbrief' ? 'defineSteckbrief' : 'defineTabelle';
    return { schluessel: `database.schutz.${art}`, werte };
  }
  if (urteil.grund === 'steckbriefMehrdeutig' && Array.isArray(urteil.steckbriefe))
    return {
      schluessel: 'database.schutz.defineSteckbriefMehrdeutig',
      werte: { ...werte, steckbriefe: steckbriefNamen(urteil.steckbriefe) },
    };
  return { schluessel: 'database.schutz.defineRechteNichtBestimmbar', werte };
}

// Eine Liste in Satz-Form wie in den Meldungen der Schreib-Schnittstelle
// (`auftrag-text.js`): jeder Eintrag in den Anführungszeichen der Sprache, vor
// dem letzten das «und» der Sprache.
function listenText(eintraege, t) {
  const zitiert = eintraege.map((e) =>
    String(t('database.form.quoted')).replace('{text}', () => e),
  );
  if (zitiert.length < 2) return zitiert.join('');
  return `${zitiert.slice(0, -1).join(', ')} ${t('database.form.listAnd')} ${zitiert.at(-1)}`;
}

/**
 * Der Satz einer Abweisung in der Sprache der Übersetzung.
 *
 * @param {{code?: string, art?: string, rolle?: string, tabelle?: string,
 *   grund?: string, steckbriefe?: string[]}} urteil
 * @param {(key: string) => string} t Übersetzung.
 * @returns {string}
 */
function abweisungsText(urteil, t) {
  const { schluessel, werte } = schutzMeldung(urteil);
  const texte = {
    rolle: werte.rolle,
    tabelle: werte.tabelle,
    steckbriefe: listenText(werte.steckbriefe || [], t),
  };
  // Ersetzt über eine Funktion, damit ein `$` im Namen kein Ersetzungs-Muster ist.
  return String(t(schluessel)).replace(/\{(rolle|tabelle|steckbriefe)\}/g, (_, k) => texte[k]);
}

module.exports = { abweisungsText, schutzMeldung };
