// 4T-002769 (Epic 3E-000269, Story 4S-001241, Entwurf A6, A7, A9, A10): Ausgeben
// der Datenbank als Paket, die Seite der Oberfläche.
//
// **Drei Wege, ein Ablauf.** Der Handgriff «Datenbank als Paket ausgeben…» im
// Kopf der Übersicht der Datenbank (einmal je Datenbank, nicht je Tabelle), das
// Kommando und der Eintrag unter Datei → Weitere Datei-Funktionen → Exportieren
// rufen dieselbe Funktion. Was zur Wahl steht, liefert der Kanal
// `database:paketWahl`; ausgegeben wird über `database:exportPaket`. Den
// Speichern-Dialog zeigt der Haupt-Prozess: Von hier gehen allein relative Pfade
// aus der Wahl-Liste hinaus, nie ein Ziel-Pfad (A8).
//
// **Ein Dialog, drei Ansichten.** Die Wahl (fest enthaltene Dateien, Daten je
// Tabelle, weitere Dokumente und Bilder, Schema-Version zur Bestätigung,
// nächster Stand, Wahl der Änderungsbelege aus drei Wegen mit «ohne» als
// Vorgabe, seit 4T-002770), die Bestätigung nach einer
// Prüfung mit Befunden («Abbrechen» als Vorgabe, «Trotzdem ausgeben…») und der
// Bericht nach A9. Jeder Haken steht in der Vorgabe nicht gesetzt (F2 A, F3 A).
//
// **Antworten des Kanals:** `bestaetigungNoetig` zeigt die Bestätigung,
// `abgebrochen` (Speichern-Dialog abgebrochen) führt still zurück in die Wahl,
// `standGeaendert` und `wahlUnbekannt` laden die Wahl neu und sagen es, jeder
// übrige Code steht als Satz im Dialog. Der Kanal liefert Codes, die Sätze
// entstehen hier.
//
// **Bauform** nach dem Einlesen einer CSV-Datei (`csv-import.js`): zur Laufzeit
// gebaut, mit den Klassen der festen Dialoge. Die Darstellung der Wahl, der
// Prüfung und des Berichts steht in `paket-export-inhalt.js`.
//
// **Aus-Zustand:** Der Ablauf prüft zuerst das Tor der Erweiterung «Datenbank»;
// der Knopf entsteht nur in der Übersicht, die selbst hinter dem Tor liegt.
'use strict';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
import { showStatusbarHint } from '../views/views.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { AENDERUNGSBELEGE } from '../../../shared/paket/paket-beschreibung.js';
import {
  P,
  el,
  knopf,
  meldungText,
  wahlInhalt,
  pruefungInhalt,
  berichtInhalt,
} from './paket-export-inhalt.js';

export { meldungText };

// 4T-002770 (B1, B5): die drei Varianten der Änderungsbelege aus der
// Beschreibungs-Datei, in ihrer Reihenfolge (`none`, `full`, `anonymized`).
export const [OHNE_BELEGE, VOLLE_BELEGE, ERSETZTE_BELEGE] = AENDERUNGSBELEGE;

// Die Wege der Wahl: Text und Hinweis je Variante; `mitDaten` heißt, der Weg
// ist nur wählbar, solange mindestens eine Tabelle ihre Daten mitgibt (S4).
export const BELEG_WEGE = Object.freeze([
  Object.freeze({ wert: OHNE_BELEGE, text: 'changeRecordsNone', hinweis: null, mitDaten: false }),
  Object.freeze({
    wert: VOLLE_BELEGE,
    text: 'changeRecordsFull',
    hinweis: 'changeRecordsFullHint',
    mitDaten: true,
  }),
  Object.freeze({
    wert: ERSETZTE_BELEGE,
    text: 'changeRecordsAnonymized',
    hinweis: 'changeRecordsAnonymizedHint',
    mitDaten: true,
  }),
]);

// Codes, nach denen die Wahl neu geladen wird, weil sich der Bereich geändert hat.
const NEU_LADEN = new Set(['standGeaendert', 'wahlUnbekannt']);

// Ein Kanal-Aufruf, der nie wirft.
async function rufe(name, params) {
  try {
    const antwort = await api[name](params);
    return antwort && typeof antwort === 'object' ? antwort : { ok: false, code: 'unavailable' };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

function meldeFehler(antwort) {
  showStatusbarHint(`${P}error.${(antwort && antwort.code) || 'unavailable'}`, {
    text: meldungText(antwort),
    duration: 6000,
    error: true,
  });
}

// Die Wahl behält nach dem Neuladen nur Haken, deren Datei noch angeboten wird.
function behalte(gesetzt, angeboten) {
  const da = new Set(angeboten);
  for (const pfad of [...gesetzt]) if (!da.has(pfad)) gesetzt.delete(pfad);
}

/**
 * Zeigt den Dialog des Ausgebens zur gelieferten Wahl-Liste. Löst sich auf, wenn
 * der Dialog geschlossen ist.
 *
 * @param {object} wahlListe Die Antwort von `databasePaketWahl` mit `ok: true`.
 * @returns {Promise<boolean>} true, wenn ein Paket geschrieben wurde.
 */
export function zeigePaketDialog(wahlListe) {
  const modal = el('div', 'bookmark-modal db-paket-export-modal');
  const hintergrund = el('div', 'bookmark-modal-backdrop');
  const inhalt = el('div', 'bookmark-modal-content db-paket-export-content');
  inhalt.setAttribute('role', 'dialog');
  inhalt.setAttribute('aria-modal', 'true');
  inhalt.setAttribute('aria-labelledby', 'db-paket-export-title');
  const titel = el('h2', null, t(`${P}title`));
  titel.id = 'db-paket-export-title';
  const koerper = el('div', 'db-paket-export-body');
  const fehler = el('p', 'settings-hint db-paket-export-error');
  fehler.setAttribute('role', 'alert');
  fehler.hidden = true;
  const lauf = el('p', 'settings-hint db-paket-export-busy', t(`${P}busy`));
  lauf.setAttribute('role', 'status');
  lauf.hidden = true;
  const knoepfe = el('div', 'bookmark-modal-buttons');
  inhalt.append(titel, koerper, fehler, lauf, knoepfe);
  modal.append(hintergrund, inhalt);

  let wahl = wahlListe;
  const daten = new Set();
  const weitere = new Set();
  // Die gewählte Variante der Änderungsbelege; Vorgabe ohne (E10.12).
  const belege = { wert: OHNE_BELEGE };
  let ansicht = 'wahl';
  let laeuft = false;
  let offen = true;
  let ausgegeben = false;
  // Der Knopf, der in der jeweiligen Ansicht zum Ausgeben führt.
  let ausgebenKnopf = null;

  const zeigeFehler = (text) => {
    fehler.textContent = text || '';
    fehler.hidden = !text;
  };
  const setzeLauf = (an) => {
    laeuft = an;
    lauf.hidden = !an;
    for (const k of knoepfe.querySelectorAll('button')) k.disabled = an;
    if (ausgebenKnopf && !an) ausgebenKnopf.disabled = wahl.steckbriefUngespeichert === true;
  };

  return new Promise((resolve) => {
    const schliesse = () => {
      if (!offen || laeuft) return;
      offen = false;
      modal.removeEventListener('keydown', beiTaste, true);
      modal.remove();
      resolve(ausgegeben);
    };

    const zeigeWahl = (hinweis) => {
      ansicht = 'wahl';
      titel.textContent = t(`${P}title`);
      koerper.replaceChildren(
        wahlInhalt(wahl, { daten, weitere, belege, wege: BELEG_WEGE }, hinweis),
      );
      const abbrechen = knopf('db-paket-export-cancel', t('dialog.cancel'));
      ausgebenKnopf = knopf('db-paket-export-ok', t(`${P}ok`), true);
      abbrechen.addEventListener('click', schliesse);
      ausgebenKnopf.addEventListener('click', () => void ausgeben(false));
      knoepfe.replaceChildren(abbrechen, ausgebenKnopf);
      setzeLauf(false);
      const erstes = koerper.querySelector('input') || abbrechen;
      setTimeout(() => erstes.focus(), 0);
    };

    // Die Bestätigung nach einer Prüfung mit Befunden; «Abbrechen» ist die
    // Vorgabe und führt zurück in die Wahl.
    const zeigePruefung = (pruefung) => {
      ansicht = 'pruefung';
      koerper.replaceChildren(pruefungInhalt(pruefung));
      const zurueck = knopf('db-paket-export-check-cancel', t('dialog.cancel'), true);
      ausgebenKnopf = knopf('db-paket-export-confirm', t(`${P}checkConfirm`));
      zurueck.addEventListener('click', () => zeigeWahl(null));
      ausgebenKnopf.addEventListener('click', () => void ausgeben(true));
      knoepfe.replaceChildren(zurueck, ausgebenKnopf);
      setzeLauf(false);
      setTimeout(() => zurueck.focus(), 0);
    };

    const zeigeBericht = (bericht) => {
      ansicht = 'bericht';
      ausgebenKnopf = null;
      titel.textContent = t(`${P}reportTitle`);
      koerper.replaceChildren(berichtInhalt(bericht, BELEG_WEGE));
      const zu = knopf('db-paket-export-close', t('dialog.close'), true);
      zu.addEventListener('click', schliesse);
      knoepfe.replaceChildren(zu);
      setzeLauf(false);
      setTimeout(() => zu.focus(), 0);
    };

    // Lädt die Wahl neu; was nicht mehr angeboten wird, verliert seinen Haken.
    const neuLaden = async (hinweis) => {
      setzeLauf(true);
      const neu = await rufe('databasePaketWahl');
      setzeLauf(false);
      if (!offen) return false;
      if (neu.ok !== true) {
        meldeFehler(neu);
        schliesse();
        return false;
      }
      wahl = neu;
      behalte(
        daten,
        (wahl.tabellen || []).map((e) => e.pfad),
      );
      behalte(
        weitere,
        (wahl.weitere || []).map((e) => e.pfad),
      );
      zeigeWahl(hinweis);
      return true;
    };

    const ausgeben = async (bestaetigt) => {
      if (laeuft || !offen || wahl.steckbriefUngespeichert === true) return;
      zeigeFehler(null);
      setzeLauf(true);
      const antwort = await rufe('databaseExportPaket', {
        tabellenMitDaten: [...daten],
        weitere: [...weitere],
        aenderungsbelege: belege.wert,
        signatur: wahl.signatur,
        bestaetigt,
      });
      setzeLauf(false);
      if (!offen) return;
      if (antwort.ok === true) {
        ausgegeben = true;
        zeigeBericht(antwort.bericht || {});
        return;
      }
      if (antwort.code === 'abgebrochen') {
        if (ansicht !== 'wahl') zeigeWahl(null);
        return;
      }
      if (antwort.code === 'bestaetigungNoetig') {
        zeigePruefung(antwort.pruefung || {});
        return;
      }
      if (NEU_LADEN.has(antwort.code)) {
        await neuLaden(t(`${P}changed`));
        return;
      }
      // Ein ungespeicherter Steckbrief und ein gescheitertes Schreiben ändern den
      // Stand des Bereichs; die Wahl wird deshalb neu geladen, bevor der Satz steht.
      if (
        antwort.code === 'steckbriefUngespeichert' ||
        antwort.code === 'schreibenFehlgeschlagen'
      ) {
        if (!(await neuLaden(null))) return;
      } else if (ansicht !== 'wahl') zeigeWahl(null);
      zeigeFehler(meldungText(antwort));
    };

    const beiTaste = (ereignis) => {
      if (ereignis.key !== 'Escape') return;
      ereignis.preventDefault();
      ereignis.stopPropagation();
      if (laeuft) return;
      if (ansicht === 'pruefung') zeigeWahl(null);
      else schliesse();
    };
    hintergrund.addEventListener('click', () => {
      if (ansicht === 'pruefung' && !laeuft) zeigeWahl(null);
      else schliesse();
    });
    modal.addEventListener('keydown', beiTaste, true);
    document.body.appendChild(modal);
    zeigeWahl(null);
  });
}

/**
 * Gibt die Datenbank des Bereichs als Paket aus (Handgriff, Kommando, Datei-Menü).
 *
 * @returns {Promise<boolean>} true, wenn ein Paket geschrieben wurde.
 */
export async function datenbankAlsPaketAusgeben() {
  if (!isExtensionActive('database')) return false;
  const wahl = await rufe('databasePaketWahl');
  if (wahl.ok !== true) {
    meldeFehler(wahl);
    return false;
  }
  return zeigePaketDialog(wahl);
}

/**
 * Der Handgriff «Datenbank als Paket ausgeben…» im Kopf der Übersicht.
 *
 * @returns {HTMLButtonElement}
 */
export function paketExportKnopf() {
  const k = el('button', 'db-overview-export-paket', t(`${P}action`));
  k.type = 'button';
  k.addEventListener('click', () => void datenbankAlsPaketAusgeben());
  return k;
}
