// 4T-002772 (Epic 3E-000269, E7): Die Zeile zum eingelesenen Paket im
// Abschnitt «Steckbrief» der Übersicht der Datenbank.
//
// Zuständigkeit in einem Satz: aus der Angabe `paket` der Auskunft, die der
// Kanal aus der Merk-Datei `Area_Package.mdda` liest, den Satz der Übersicht
// bilden. Ohne Versions-Text nennt er den Stand allein; das Datum steht lokal
// in derselben Form wie die übrigen Zeitpunkte der Übersicht. Ist die
// Merk-Datei unlesbar, sagt die Zeile das, statt zu schweigen.
//
// Ein eigenes kleines Modul, weil die Seite am Größen-Budget steht (Muster
// `schema-stand-anzeige.js`).
'use strict';

import { intlLocale, t } from '../../i18n.js';

const P = 'database.paketHerkunft.';

function istText(wert) {
  return typeof wert === 'string' && wert !== '';
}

function fuelle(text, werte) {
  let s = String(text);
  for (const [name, wert] of Object.entries(werte)) s = s.split(`{${name}}`).join(String(wert));
  return s;
}

function datum(zeitpunkt) {
  const d = new Date(zeitpunkt);
  if (Number.isNaN(d.getTime())) return zeitpunkt;
  return d.toLocaleString(intlLocale(), { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Der Wert der Zeile «Herkunft» im Steckbrief, oder null ohne eingelesenes
 * Paket.
 *
 * @param {{paket?: object, paketUnlesbar?: boolean}} daten Die Auskunft der Übersicht.
 * @returns {string|null}
 */
export function paketHerkunftText(daten) {
  const d = daten || {};
  if (d.paketUnlesbar === true) return t(`${P}overviewUnreadable`);
  const p = d.paket;
  if (!p || typeof p !== 'object' || !istText(p.name)) return null;
  const werte = {
    name: p.name,
    version: istText(p.version) ? p.version : '',
    revision: Number.isSafeInteger(p.revision) ? p.revision : '',
    datum: istText(p.importedAt) ? datum(p.importedAt) : '',
  };
  return fuelle(t(istText(p.version) ? `${P}overviewLine` : `${P}overviewLineNoVersion`), werte);
}
