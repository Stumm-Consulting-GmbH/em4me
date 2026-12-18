// 4T-002639 (Epic 3E-000268, S7, S16): die Vorgabe des Trennzeichens einer
// CSV-Datei im Haupt-Prozess, herausgelöst aus dem Kanal-Modul der Datenbank.
//
// Zuständigkeit in einem Satz: aus der Region und dem Listentrennzeichen des
// Betriebssystems das Trennzeichen bestimmen, das ein Dialog des Ausgebens
// vorschlägt. Ein eigenes Modul, weil zwei Kanal-Module es rufen: das
// Ausgeben einer Datenbank-Tabelle (hinter dem Tor der Datenbank) und das
// Ausgeben einer Datentabelle (ohne dieses Tor). Läge die Regel in einem der
// beiden, hinge das andere an dessen Fachlichkeit.
//
// **Die Auskunft des Betriebssystems** liefert `app/list-separator.js`; sie
// wird hier nur verwendet, nie wiederholt. Die Region kommt aus
// `app.getSystemLocale()`, der Region der Format-Einstellungen.
'use strict';

const { leseListentrennzeichen } = require('./app/list-separator.js');

// Regionen mit Dezimalpunkt, deren Listentrennzeichen dennoch das Semikolon
// ist (S16; an den Regions-Daten von Windows nachgesehen am 2026-11-12:
// de-CH, it-CH, de-LI). Gilt nur im Rückfall ohne Auskunft des Betriebssystems.
const SEMIKOLON_REGIONEN = new Set(['CH', 'LI']);

/**
 * Das Dezimalzeichen einer Region, aus den Zahl-Formaten der Laufzeit. Die
 * eine Stelle dieser Auskunft: Sie trägt den Rückfall des Trennzeichens beim
 * Ausgeben und die Zahlen-Schreibweise beim Einlesen (4T-002636).
 *
 * @param {string|null} locale Kennung der Region, etwa `de-CH`.
 * @returns {string|null} Das Dezimalzeichen, null bei unbekannter Kennung.
 */
function dezimalzeichenFuerRegion(locale) {
  try {
    const teile = new Intl.NumberFormat(locale || undefined).formatToParts(1.5);
    const dezimal = teile.find((teil) => teil.type === 'decimal');
    return dezimal ? dezimal.value : null;
  } catch {
    return null;
  }
}

/**
 * Das vorgeschlagene Trennzeichen (S7, S16). Maßgeblich ist das
 * Listentrennzeichen des Betriebssystems, wenn es `;` oder `,` ist. Sonst gilt
 * der Rückfall: Semikolon bei einem Dezimalkomma und in den Regionen von
 * SEMIKOLON_REGIONEN, sonst Komma. Der Tabulator ist nie Vorgabe.
 *
 * @param {string|null} locale Kennung der Region, etwa `de-CH`.
 * @param {string|null} [listentrennzeichen] Auskunft des Betriebssystems.
 * @returns {string} `;` oder `,`.
 */
function trennzeichenFuerRegion(locale, listentrennzeichen) {
  if (listentrennzeichen === ';' || listentrennzeichen === ',') return listentrennzeichen;
  if (dezimalzeichenFuerRegion(locale) === ',') return ';';
  try {
    const region = locale ? new Intl.Locale(locale).maximize().region : undefined;
    return region && SEMIKOLON_REGIONEN.has(region) ? ';' : ',';
  } catch {
    // Eine unbekannte Kennung: der Rückfall ohne Region.
    return ',';
  }
}

/**
 * Die Vorgabe für einen Kanal: Region aus der Electron-App, Auskunft aus dem
 * eingeschobenen Aufruf oder dem Modul des Betriebssystems.
 *
 * @param {{app?: object, leseListentrennzeichen?: Function}} quellen
 *   `app` mit `getSystemLocale`; `leseListentrennzeichen` ersetzt die Auskunft
 *   des Betriebssystems, für Prüffälle.
 * @returns {string} `;` oder `,`.
 */
function vorgabeTrennzeichen(quellen) {
  const { app } = quellen || {};
  const auskunft =
    quellen && typeof quellen.leseListentrennzeichen === 'function'
      ? quellen.leseListentrennzeichen
      : leseListentrennzeichen;
  const locale = app && typeof app.getSystemLocale === 'function' ? app.getSystemLocale() : null;
  return trennzeichenFuerRegion(locale, auskunft());
}

module.exports = { dezimalzeichenFuerRegion, trennzeichenFuerRegion, vorgabeTrennzeichen };
