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
 * 4T-002949: Die Sätze gibt es zweimal, für eine geänderte Definition im Editor
 * (`database.schutz`, «Der Text bleibt im Editor.») und für eine neue Datei mit
 * Definition, die ein Befehl anlegen will (`database.neu`, «nicht angelegt»).
 * Die Auswahl ist dieselbe; allein der Namensraum unterscheidet sie.
 *
 * @param {object} urteil Abweisung aus der Prüfung (`code`, `art`, `tabelle`,
 *   `rolle`, `grund`, bei mehreren Steckbriefen `steckbriefe`).
 * @param {string} [praefix] Namensraum der Sätze, Vorgabe `database.schutz`.
 * @returns {{schluessel: string, werte: {rolle: string, tabelle: string,
 *   steckbriefe?: string[]}}} `steckbriefe` als Dateinamen in Pfad-Reihenfolge.
 */
function schutzMeldung(urteil, praefix = 'database.schutz') {
  const werte = { rolle: urteil.rolle || '', tabelle: urteil.tabelle || '' };
  if (urteil.code === 'defineNichtErlaubt') {
    const art = urteil.art === 'steckbrief' ? 'defineSteckbrief' : 'defineTabelle';
    return { schluessel: `${praefix}.${art}`, werte };
  }
  if (urteil.grund === 'steckbriefMehrdeutig' && Array.isArray(urteil.steckbriefe))
    return {
      schluessel: `${praefix}.defineSteckbriefMehrdeutig`,
      werte: { ...werte, steckbriefe: steckbriefNamen(urteil.steckbriefe) },
    };
  return { schluessel: `${praefix}.defineRechteNichtBestimmbar`, werte };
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
 * @param {{praefix?: string}} [optionen] Namensraum der Sätze (`schutzMeldung`).
 * @returns {string}
 */
function abweisungsText(urteil, t, { praefix } = {}) {
  const { schluessel, werte } = schutzMeldung(urteil, praefix);
  const texte = {
    rolle: werte.rolle,
    tabelle: werte.tabelle,
    steckbriefe: listenText(werte.steckbriefe || [], t),
  };
  // Ersetzt über eine Funktion, damit ein `$` im Namen kein Ersetzungs-Muster ist.
  return String(t(schluessel)).replace(/\{(rolle|tabelle|steckbriefe)\}/g, (_, k) => texte[k]);
}

module.exports = { abweisungsText, schutzMeldung };
