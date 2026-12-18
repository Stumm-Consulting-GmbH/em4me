// 4T-002634 (Epic 3E-000268, Entscheidung S16): Listentrennzeichen der Region
// des angemeldeten Benutzers.
//
// Warum das nötig ist: Die Vorgabe des CSV-Trennzeichens soll dem Wert folgen,
// den auch Tabellenkalkulationen beim Öffnen einer CSV-Datei verwenden. Das ist
// das Listentrennzeichen der Region, nicht das Dezimalzeichen. Beide fallen in
// der Schweiz und in Liechtenstein auseinander (Dezimalpunkt, Liste mit
// Semikolon). `Intl` kennt kein Listentrennzeichen, deshalb fragt dieses Modul
// das Betriebssystem.
//
// Unter Windows kommt der Wert direkt von `GetLocaleInfoEx` aus kernel32.dll
// per FFI (koffi, Muster documents/network-paths.js und app/caption-color.js),
// mit dem Namen der Benutzer-Vorgabe (Null-Zeiger, LOCALE_NAME_USER_DEFAULT)
// und LOCALE_SLIST. Der Aufruf startet keinen fremden Prozess, liest keine
// Eingabe von außen und schreibt nichts. Belegt am 2026-11-13 an einem Rechner
// mit Region de-DE: Rückgabe 2 (ein Zeichen samt Abschluss-Null), Text `;`.
//
// Auf jeder anderen Plattform gibt es keine allgemeine Entsprechung; dort ist
// die Antwort `null`, ohne koffi zu laden, und der Aufrufer fällt auf seine
// Ableitung zurück.
//
// Zur Lade-Zeit ist das Modul koffi-frei. Jeder Fehler (koffi nicht ladbar,
// Aufruf gescheitert, leere Antwort, mehr als ein Zeichen) endet nach einer
// Warnung in `null`. Das Ergebnis wird für die Laufzeit des Programms
// gemerkt; eine Änderung der Region im laufenden Betrieb wirkt erst nach
// einem Neustart.
'use strict';

// Wert «Listentrennzeichen» aus winnls.h (LOCALE_SLIST).
const LOCALE_SLIST = 0x0000000c;
// Größe des Antwort-Puffers in UTF-16-Einheiten. Windows erlaubt für
// LOCALE_SLIST höchstens drei Zeichen samt Abschluss-Null; der Puffer ist
// großzügiger, damit eine längere Antwort erkannt statt abgeschnitten wird.
const PUFFER_LAENGE = 16;

// Nativer Aufruf-Kanal: undefined = noch nicht geladen (lazy). Sonst eine
// Funktion `() => string`, die den Text der Antwort liefert. Für Tests
// einschiebbar (Muster _setLaufwerksKanalFuerTest in network-paths.js).
let aufrufKanal;

// Plattform-Gate, für Tests einschiebbar.
let plattform = process.platform;

// Gemerktes Ergebnis: undefined = noch nicht ermittelt.
let gemerkt;

function ladeAufrufKanal() {
  if (aufrufKanal !== undefined) return aufrufKanal;
  // Lazy-Require: die native koffi-Binärdatei wird erst hier geladen.
  const koffi = require('koffi');
  const lib = koffi.load('kernel32.dll');
  const getLocaleInfoEx = lib.func(
    'int __stdcall GetLocaleInfoEx(str16 lpLocaleName, uint32 LCType, _Out_ uint16_t *lpLCData, int cchData)',
  );
  aufrufKanal = () => {
    const puffer = new Uint16Array(PUFFER_LAENGE);
    const laenge = getLocaleInfoEx(null, LOCALE_SLIST, puffer, PUFFER_LAENGE);
    if (!(laenge > 0)) throw new Error('GetLocaleInfoEx lieferte keinen Wert');
    // Die Länge zählt die Abschluss-Null mit.
    return String.fromCharCode(...puffer.subarray(0, laenge - 1));
  };
  return aufrufKanal;
}

function frageBetriebssystem() {
  try {
    const roh = ladeAufrufKanal()();
    const text = typeof roh === 'string' ? roh.trim() : '';
    if (text.length !== 1) {
      throw new Error(`unbrauchbare Antwort (${JSON.stringify(roh)})`);
    }
    return text;
  } catch (err) {
    console.warn('Listentrennzeichen nicht ermittelbar:', err && err.message ? err.message : err);
    return null;
  }
}

/**
 * Das Listentrennzeichen der Region des angemeldeten Benutzers.
 *
 * @returns {string|null} Genau ein Zeichen, oder `null`, wenn es auf dieser
 *   Plattform keine Auskunft gibt oder die Auskunft scheitert.
 */
function leseListentrennzeichen() {
  if (gemerkt !== undefined) return gemerkt;
  gemerkt = plattform === 'win32' ? frageBetriebssystem() : null;
  return gemerkt;
}

// Nur für Tests: nativen Aufruf-Kanal einschieben bzw. mit undefined auf den
// Lazy-Ausgangszustand zurücksetzen. Setzt zugleich das gemerkte Ergebnis
// zurück.
function _setAufrufKanalFuerTest(kanal) {
  aufrufKanal = kanal;
  gemerkt = undefined;
}

// Nur für Tests: Plattform einschieben bzw. mit undefined auf die reale
// Plattform zurücksetzen. Setzt zugleich das gemerkte Ergebnis zurück.
function _setPlattformFuerTest(p) {
  plattform = p === undefined ? process.platform : p;
  gemerkt = undefined;
}

module.exports = {
  LOCALE_SLIST,
  leseListentrennzeichen,
  _setAufrufKanalFuerTest,
  _setPlattformFuerTest,
};
