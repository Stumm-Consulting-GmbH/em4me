// 4T-002638 (Epic 3E-000268, Story 4S-001209, F9 A, S11): Der Handgriff «Ablage-Form
// wechseln…» an einer Tabelle der Übersicht der Datenbank, die Seite der Oberfläche.
//
// **Eigenes Modul** (S11), weil der Abschnitt «Felder» am Größen-Budget liegt. Der
// Dialog folgt der Bauform des Einlesens (`csv-import.js`): zur Laufzeit gebaut,
// mit den Klassen der festen Dialoge, steht sofort und holt die Vorschau selbst,
// mit Lauf-Anzeige; während der Ausführung sind alle Knöpfe gesperrt, weil sich
// ein laufender Auftrag nicht abbrechen lässt.
//
// **Die Meldung** baut das geteilte Modul `storage-form-message.js`, das auch die
// Rückfrage beim Speichern im Editor nutzt; Richtung, Zahlen, Hinweise und die
// Schritte des beschriebenen Wegs stehen damit an beiden Orten gleich. «Tabelle
// vorher ausgeben…» ruft den Weg des Ausgebens (`csv-export.js`) unverändert.
//
// **Gilt die Vorschau noch?** Die Ausführung trägt die Signatur der gezeigten
// Vorschau. Weicht der Stand unter den Sperren ab, ist nichts geschrieben, und der
// Dialog zeigt die neuen Zahlen samt Satz.
//
// **Aus-Zustand:** Der Weg prüft zuerst das Tor der Erweiterung «Datenbank»; der
// Knopf entsteht nur in der Übersicht, die selbst hinter dem Tor liegt.
'use strict';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
import { showStatusbarHint } from '../views/views.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { ablageFormMeldung } from '../../../shared/database/storage-form-message.js';
import { abweisungsText } from './felder-abschnitt.js';
import { tabelleAlsCsvAusgeben } from './csv-export.js';
// Die Meldung ungespeicherter Stände kommt aus einem Blatt-Modul, das die
// Fenster-Darstellung speist; so bindet sie diesen Handgriff nicht ein.
import { meldeUngespeichertePuffer } from './unsaved-buffers.js';

const PRAEFIX = 'database.storageSwitch.';

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

function knopf(className, text) {
  const k = el('button', className, text);
  k.type = 'button';
  return k;
}

// Die eigenen Codes des Wechsels, je mit einem Text unter `error.<Code>`
// (Kanal `database:ablageFormWechseln`, `src/main/database/storage-form-switch.js`).
const EIGENE_CODES = new Set([
  'ablageFormVorschauVeraltet',
  'ablageFormNichtSchreibbar',
  'ablageFormBelegeNichtLesbar',
  'ablageFormFeldReserviert',
]);

// Der Satz einer Abweisung: die eigenen Codes des Wechsels über die feste Menge,
// alle übrigen über den Text des Schema-Auftrags wie im Abschnitt «Felder».
// 4T-002688: Kein probeweises Abfragen eines Schlüssels; ein unbekannter
// Schlüssel schreibt eine Fehlermeldung in die Konsole.
function fehlerText(antwort) {
  const code = antwort && antwort.code;
  if (!EIGENE_CODES.has(code)) return abweisungsText(antwort);
  // Der Name wird wörtlich eingesetzt; `replace` deutete ein «$&» darin als Muster.
  return t(`${PRAEFIX}error.${code}`)
    .split('{feld}')
    .join(String(antwort.feld ?? ''));
}

// Die Meldung als Absätze; eine leere Zeile trennt Gruppen.
function zeichneMeldung(koerper, zahlen, tabelle) {
  const meldung = ablageFormMeldung(zahlen, t, { tabelle });
  koerper.replaceChildren(el('p', 'db-storage-switch-message', meldung.nachricht));
  let gruppe = el('div', 'db-storage-switch-group');
  for (const zeile of meldung.zeilen) {
    if (zeile === '') {
      if (gruppe.childNodes.length > 0) koerper.appendChild(gruppe);
      gruppe = el('div', 'db-storage-switch-group');
      continue;
    }
    gruppe.appendChild(el('p', 'db-storage-switch-line', zeile));
  }
  if (gruppe.childNodes.length > 0) koerper.appendChild(gruppe);
}

/**
 * Öffnet den Dialog des Wechsels für eine Tabelle der Übersicht.
 *
 * @param {{name: string, path: string}} eintrag Die Tabelle aus der Übersicht.
 * @param {() => void} [nachWechsel] Auffrischen der Übersicht nach dem Wechsel.
 * @returns {Promise<void>} Löst sich auf, wenn der Dialog geschlossen ist.
 */
export async function ablageFormWechseln(eintrag, nachWechsel) {
  if (!isExtensionActive('database')) return;
  if (!eintrag || typeof eintrag.path !== 'string' || eintrag.path === '') return;
  const modal = el('div', 'bookmark-modal db-storage-switch-modal');
  const hintergrund = el('div', 'bookmark-modal-backdrop');
  const inhalt = el('div', 'bookmark-modal-content db-storage-switch-content');
  inhalt.setAttribute('role', 'dialog');
  inhalt.setAttribute('aria-modal', 'true');
  inhalt.setAttribute('aria-labelledby', 'db-storage-switch-title');
  const titel = el('h2', null, t(`${PRAEFIX}title`));
  titel.id = 'db-storage-switch-title';
  const koerper = el('div', 'db-storage-switch-body');
  const fehler = el('p', 'settings-hint db-storage-switch-error');
  fehler.setAttribute('role', 'alert');
  fehler.hidden = true;
  const lauf = el('p', 'settings-hint db-storage-switch-busy');
  lauf.setAttribute('role', 'status');
  const knoepfe = el('div', 'bookmark-modal-buttons');
  const ausgeben = knopf('btn db-storage-switch-export', t(`${PRAEFIX}exportFirst`));
  const abbrechen = knopf('btn db-storage-switch-cancel', t('dialog.cancel'));
  const wechseln = knopf('btn btn-primary db-storage-switch-ok', t(`${PRAEFIX}ok`));
  knoepfe.append(ausgeben, abbrechen, wechseln);
  inhalt.append(titel, koerper, fehler, lauf, knoepfe);
  modal.append(hintergrund, inhalt);

  let vorschau = null;
  let laeuft = false;
  const setzeLauf = (art) => {
    laeuft = art === 'wechseln';
    lauf.hidden = art === null;
    lauf.textContent =
      art === null ? '' : t(`${PRAEFIX}${art === 'wechseln' ? 'busy' : 'loading'}`);
    ausgeben.disabled = art !== null || vorschau === null;
    abbrechen.disabled = art === 'wechseln';
    wechseln.disabled = art !== null || vorschau === null;
  };
  const zeigeFehler = (text) => {
    fehler.hidden = !text;
    fehler.textContent = text || '';
  };

  return new Promise((resolve) => {
    const schliesse = () => {
      modal.removeEventListener('keydown', beiTaste, true);
      modal.remove();
      resolve();
    };
    const beiTaste = (ereignis) => {
      if (ereignis.key !== 'Escape' || laeuft) return;
      ereignis.preventDefault();
      ereignis.stopPropagation();
      schliesse();
    };
    const zeige = (antwort) => {
      vorschau = antwort;
      zeichneMeldung(koerper, antwort, antwort.tabelle || eintrag.name);
    };
    const hole = async () => {
      setzeLauf('vorschau');
      let antwort;
      try {
        await meldeUngespeichertePuffer();
        antwort = await api.databaseAblageFormVorschau({ tabelle: eintrag.path });
      } catch {
        antwort = { ok: false, code: 'schemaUnerwartet' };
      }
      if (!modal.isConnected) return;
      if (antwort && antwort.ok === true) zeige(antwort);
      else zeigeFehler(fehlerText(antwort));
      setzeLauf(null);
    };
    const fuehreAus = async () => {
      if (!vorschau) return;
      zeigeFehler('');
      setzeLauf('wechseln');
      let antwort;
      try {
        await meldeUngespeichertePuffer();
        antwort = await api.databaseAblageFormWechseln({
          tabelle: eintrag.path,
          signatur: vorschau.signatur,
        });
      } catch {
        antwort = { ok: false, code: 'schemaUnerwartet' };
      }
      if (antwort && antwort.ok === true) {
        schliesse();
        showStatusbarHint(`${PRAEFIX}done`, { duration: 6000 });
        if (typeof nachWechsel === 'function') nachWechsel();
        return;
      }
      // Veraltete Vorschau: die neuen Zahlen samt Signatur zeigen.
      if (antwort && antwort.vorschau) zeige({ ...antwort.vorschau, tabelle: vorschau.tabelle });
      zeigeFehler(fehlerText(antwort));
      setzeLauf(null);
    };
    ausgeben.addEventListener('click', () => void tabelleAlsCsvAusgeben(eintrag));
    abbrechen.addEventListener('click', () => {
      if (!laeuft) schliesse();
    });
    hintergrund.addEventListener('click', () => {
      if (!laeuft) schliesse();
    });
    wechseln.addEventListener('click', () => void fuehreAus());
    modal.addEventListener('keydown', beiTaste, true);
    document.body.appendChild(modal);
    setTimeout(() => abbrechen.focus(), 0);
    void hole();
  });
}

/**
 * Der Handgriff «Ablage-Form wechseln…» an einer Tabelle der Übersicht.
 *
 * @param {{eintrag: object, nachWechsel?: () => void}} p Eintrag der Tabelle und
 *   das Auffrischen der Übersicht.
 * @returns {HTMLButtonElement|null} null für eine Tabelle ohne Pfad.
 */
export function ablageFormKnopf({ eintrag, nachWechsel }) {
  if (!eintrag || typeof eintrag.path !== 'string' || eintrag.path === '') return null;
  const k = knopf('db-overview-storage-switch', t(`${PRAEFIX}action`));
  k.addEventListener('click', () => void ablageFormWechseln(eintrag, nachWechsel));
  return k;
}
