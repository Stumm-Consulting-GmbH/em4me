// 4T-002634 (Epic 3E-000268, Story 4S-001207, F1 A): Ausgeben einer Tabelle als
// CSV-Datei, die Seite der Oberfläche.
//
// **Drei Wege, ein Ablauf.** Der Handgriff «Als CSV ausgeben…» an der Tabelle in
// der Übersicht der Datenbank kennt seine Tabelle; das Kommando und der Eintrag
// unter Datei → Weitere Datei-Funktionen → Exportieren kennen keine und fragen im
// Dialog zuerst nach ihr. Danach fragt derselbe Dialog Trennzeichen und Schutz
// ab, und den Speichern-Dialog zeigt der Haupt-Prozess (S3): Von hier geht nie
// ein Pfad hinaus.
//
// **Vorgabe des Trennzeichens** (S7) liefert der Haupt-Prozess nach der Region
// des Betriebssystems; die Sprache der Oberfläche ist dafür das falsche Maß.
//
// **Bauform des Dialogs** nach «Einstellungen dieser Tafel…»
// (`kanban-einstellungs-dialog.js`): zur Laufzeit gebaut, mit den Klassen der
// festen Dialoge und damit demselben Aussehen und Schließ-Verhalten.
//
// **Aus-Zustand:** Jeder Weg prüft zuerst das Tor der Erweiterung «Datenbank»;
// der Knopf entsteht nur in der Übersicht, die selbst hinter dem Tor liegt.
//
// 4T-002639: Dialog und Abfrage der Vorgabe sind parametrierbar (Titel,
// Hinweis zum Schutz, Kanal der Vorgabe), weil das Ausgeben einer Datentabelle
// (`query/datatable-csv-export.js`) denselben Dialog zeigt. Die Texte der
// Trennzeichen, des Hakens und des Knopfes sind beiden gemeinsam.
'use strict';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
import { showStatusbarHint } from '../views/views.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { datenbankAuskunft } from './datenbank-bereich.js';

// Die Trennzeichen in der Reihenfolge des Dialogs, je mit ihrem Text-Schlüssel.
const TRENNZEICHEN = Object.freeze([
  [';', 'Semicolon'],
  [',', 'Comma'],
  ['\t', 'Tab'],
]);

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

function auswahl(className, optionen, wert) {
  const feld = el('select', className);
  for (const [value, text] of optionen) {
    const option = el('option', null, text);
    option.value = value;
    feld.appendChild(option);
  }
  feld.value = wert;
  return feld;
}

function zeile(labelKey, feld) {
  const z = el('div', 'settings-row db-csv-export-row');
  const label = el('label', null, t(labelKey));
  label.appendChild(feld);
  z.appendChild(label);
  return z;
}

/**
 * Der Dialog des Ausgebens: Tabelle (nur ohne vorgegebene), Trennzeichen und
 * der Haken «Schutz vor Formeln», in der Vorgabe gesetzt.
 *
 * @param {object} p Parameter.
 * @param {Array<{name: string, path: string}>|null} p.tabellen Wählbare Tabellen,
 *   null bei vorgegebener Tabelle.
 * @param {string} p.trennzeichen Vorgabe des Trennzeichens.
 * @param {string} [p.titelKey] Schlüssel des Titels, Vorgabe der Datenbank.
 * @param {string} [p.hinweisKey] Schlüssel des Hinweises zum Schutz.
 * @returns {Promise<{tabelle: string|null, trennzeichen: string, schutz: boolean}|null>}
 *   null bei Abbruch.
 */
export function zeigeCsvExportDialog({
  tabellen,
  trennzeichen,
  titelKey = 'database.csvExport.title',
  hinweisKey = 'database.csvExport.protectHint',
}) {
  const modal = el('div', 'bookmark-modal db-csv-export-modal');
  const hintergrund = el('div', 'bookmark-modal-backdrop');
  const inhalt = el('div', 'bookmark-modal-content db-csv-export-content');
  inhalt.setAttribute('role', 'dialog');
  inhalt.setAttribute('aria-modal', 'true');
  inhalt.setAttribute('aria-labelledby', 'db-csv-export-title');
  const titel = el('h2', null, t(titelKey));
  titel.id = 'db-csv-export-title';
  inhalt.appendChild(titel);

  let tabelle = null;
  if (Array.isArray(tabellen)) {
    tabelle = auswahl(
      'db-csv-export-table',
      tabellen.map((e) => [e.path, e.name]),
      tabellen[0].path,
    );
    inhalt.appendChild(zeile('database.csvExport.tableLabel', tabelle));
  }
  const trenner = auswahl(
    'db-csv-export-delimiter',
    TRENNZEICHEN.map(([wert, key]) => [wert, t(`database.csvExport.delimiter${key}`)]),
    trennzeichen,
  );
  inhalt.appendChild(zeile('database.csvExport.delimiterLabel', trenner));
  const schutz = el('input', 'db-csv-export-protect');
  schutz.type = 'checkbox';
  schutz.checked = true;
  const schutzZeile = el('label', 'name-input-checkbox db-csv-export-row');
  schutzZeile.append(schutz, el('span', null, t('database.csvExport.protect')));
  inhalt.append(schutzZeile, el('p', 'settings-hint', t(hinweisKey)));

  const knoepfe = el('div', 'bookmark-modal-buttons');
  const abbrechen = el('button', 'btn db-csv-export-cancel', t('dialog.cancel'));
  const weiter = el('button', 'btn btn-primary db-csv-export-ok', t('database.csvExport.ok'));
  abbrechen.type = 'button';
  weiter.type = 'button';
  knoepfe.append(abbrechen, weiter);
  inhalt.appendChild(knoepfe);
  modal.append(hintergrund, inhalt);

  return new Promise((resolve) => {
    const schliesse = (ergebnis) => {
      modal.removeEventListener('keydown', beiTaste, true);
      modal.remove();
      resolve(ergebnis);
    };
    const beiTaste = (ereignis) => {
      if (ereignis.key !== 'Escape') return;
      ereignis.preventDefault();
      ereignis.stopPropagation();
      schliesse(null);
    };
    abbrechen.addEventListener('click', () => schliesse(null));
    hintergrund.addEventListener('click', () => schliesse(null));
    weiter.addEventListener('click', () =>
      schliesse({
        tabelle: tabelle ? tabelle.value : null,
        trennzeichen: trenner.value,
        schutz: schutz.checked,
      }),
    );
    modal.addEventListener('keydown', beiTaste, true);
    document.body.appendChild(modal);
    setTimeout(() => (tabelle || trenner).focus(), 0);
  });
}

/**
 * Holt die Vorgabe des Trennzeichens über den gegebenen Kanal.
 *
 * @param {() => Promise<{status: string, trennzeichen?: string}>} abfrage Kanal der Vorgabe.
 * @returns {Promise<string|null>} Das Trennzeichen, null ohne Antwort oder bei Abweisung.
 */
export async function ladeTrennzeichenVorgabe(abfrage) {
  let vorgabe;
  try {
    vorgabe = await abfrage();
  } catch {
    vorgabe = null;
  }
  return vorgabe && vorgabe.status === 'ready' ? vorgabe.trennzeichen : null;
}

// Setzt Werte über Teilen und Verbinden ein, ohne Muster-Auswertung: Ein
// Dateiname mit `$&` oder `$'` bliebe sonst nicht, wie er ist (4T-002688).
function fuelle(vorlage, werte) {
  let out = String(vorlage);
  for (const [platz, wert] of Object.entries(werte))
    out = out.split(`{${platz}}`).join(String(wert));
  return out;
}

function meldeErgebnis(antwort) {
  if (!antwort || antwort.canceled) return;
  if (antwort.ok === true) {
    const n = Number.isSafeInteger(antwort.datensaetze) ? antwort.datensaetze : 0;
    const text = fuelle(t(`database.csvExport.done.${n === 1 ? 'one' : 'other'}`), {
      n,
      datei: antwort.datei || '',
    });
    showStatusbarHint('database.csvExport.done.other', { text, duration: 4000 });
    return;
  }
  const key = `database.csvExport.error.${antwort.code}`;
  const roh = t(key) !== key ? t(key) : t('database.csvExport.error.unavailable');
  const text = fuelle(roh, { datei: antwort.datei || '' });
  showStatusbarHint(key, { text, duration: 6000, error: true });
}

/**
 * Gibt eine Tabelle als CSV-Datei aus. Ohne Tabelle fragt der Dialog nach ihr
 * (Kommando und Datei-Menü), mit Tabelle nicht (Handgriff in der Übersicht).
 *
 * @param {{name: string, path: string}|null} [eintrag] Die Tabelle aus der Übersicht.
 * @returns {Promise<void>}
 */
export async function tabelleAlsCsvAusgeben(eintrag = null) {
  if (!isExtensionActive('database')) return;
  let tabellen = null;
  if (!eintrag) {
    const auskunft = await datenbankAuskunft();
    tabellen = (auskunft.tabellen || []).filter((e) => e && typeof e.path === 'string' && e.path);
    if (tabellen.length === 0) {
      showStatusbarHint('database.csvExport.noTables', { duration: 3000, error: true });
      return;
    }
  }
  const trennzeichen = await ladeTrennzeichenVorgabe(() => api.databaseCsvVorgabe());
  if (trennzeichen === null) return;
  const wahl = await zeigeCsvExportDialog({ tabellen, trennzeichen });
  if (!wahl) return;
  let antwort;
  try {
    antwort = await api.databaseExportCsv({
      tabelle: eintrag ? eintrag.path : wahl.tabelle,
      trennzeichen: wahl.trennzeichen,
      schutz: wahl.schutz,
    });
  } catch {
    antwort = { ok: false, code: 'unavailable' };
  }
  meldeErgebnis(antwort);
}

/**
 * Der Handgriff «Als CSV ausgeben…» an einer Tabelle der Übersicht.
 *
 * @param {{eintrag: object}} p Der Eintrag der Tabelle.
 * @returns {HTMLButtonElement|null} null für eine Tabelle ohne Pfad.
 */
export function csvExportKnopf({ eintrag }) {
  if (!eintrag || typeof eintrag.path !== 'string' || eintrag.path === '') return null;
  const knopf = el('button', 'db-overview-export-csv', t('database.csvExport.action'));
  knopf.type = 'button';
  knopf.addEventListener('click', () => void tabelleAlsCsvAusgeben(eintrag));
  return knopf;
}
