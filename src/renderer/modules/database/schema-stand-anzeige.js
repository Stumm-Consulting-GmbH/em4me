// 4T-002540 (Epic 3E-000267, F12 A): Schema-Version und Schema-Stand auf der
// Übersichts-Seite der Datenbank.
//
// **Zwei Größen, zwei Orte.** Die Schema-Version ist der Text des Autors im
// Steckbrief (`schemaVersion`) und wird nicht ausgewertet; sie steht als Zeile im
// Steckbrief-Block. Der Schema-Stand ist die höchste Nummer der Schema-Schritte
// einer Tabelle (`schema-schritte.js`) und steht als eigene Spalte der
// Tabellen-Liste, neben der Zahl der Felder; ohne Schritte 0, bei einer
// fehlerhaften Liste ein Wort, deren Befund unter den Fehlerlagen steht.
//
// **Ein eigenes kleines Modul**, weil die Seite am Größen-Budget steht: Sie ruft
// je Einhänge-Stelle eine Funktion von hier und baut nichts davon selbst.
'use strict';

import { t } from '../../i18n.js';
import { schemaStandVon } from '../../../shared/database/schema-schritte.js';

/**
 * Der Wert der Zeile «Schema-Version» im Steckbrief; ohne Angabe der Ersatz-Text.
 *
 * @param {object|null} steckbrief Der Steckbrief der Auskunft.
 * @returns {string}
 */
export function schemaVersionText(steckbrief) {
  const version = steckbrief && steckbrief.schemaVersion;
  return typeof version === 'string' && version.trim() !== ''
    ? version
    : t('database.overview.noSchemaVersion');
}

/**
 * Der Spaltenkopf «Schema-Stand» der Tabellen-Liste.
 *
 * @returns {HTMLTableCellElement}
 */
export function schemaStandKopf() {
  const kopf = document.createElement('th');
  kopf.textContent = t('database.overview.col.schemaStand');
  return kopf;
}

/**
 * Die Zelle «Schema-Stand» einer Tabellen-Zeile.
 *
 * @param {{schemaStand?: number|null}} eintrag Der Tabellen-Eintrag der Auskunft.
 * @returns {HTMLTableCellElement}
 */
export function schemaStandZelle(eintrag) {
  const zelle = document.createElement('td');
  zelle.className = 'db-overview-table-schema';
  const stand = schemaStandVon(eintrag);
  if (stand === null) {
    zelle.classList.add('db-overview-table-schema-unknown');
    zelle.textContent = t('database.overview.schemaStandUnknown');
  } else zelle.textContent = String(stand);
  return zelle;
}
