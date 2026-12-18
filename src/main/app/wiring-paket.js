// Verdrahtung des Einlesens eines Pakets (4T-002771, Epic 3E-000269, Entwurf E5, E7).
//
// Eigener Auszug aus `wiring.js`, weil jene am Zeilen-Budget steht; Muster ist
// `wiring-schema.js`. Hier entsteht das Einlesen genau EINMAL je Prozess, mit
// einer einzigen Menge laufender Vorgänge (`erzeugeMarken`): Der Kanal des
// Einlesens und die Übersicht fragen dieselbe Instanz, damit ein Handgriff der
// Übersicht nie auf einem Einlesen steht, das dieser Prozess gerade fährt.
//
// 4T-002775 (E2): Ebenso genau EINMAL entstehen die Aktualisierung eines
// eingelesenen Pakets und ihr Datenschritt, an dem Schema-Auftrag aus
// `wiring-schema.js` und mit einer eigenen Menge von Marken der Art
// `aktualisieren`; Kanal und Übersicht fragen auch hier dieselbe Instanz.
// Aufgerufen wird diese Verdrahtung darum aus `wiring-schema.js`, gleich nach
// der Entstehung des Schema-Auftrags.
//
// Sperr-Verwaltung, Klammer des Absichts-Protokolls und Schreib-Schnittstelle
// entstehen weiterhin genau EINMAL in `wiring.js` und werden hereingereicht.
// Rolle: Aufbau-Funktion ohne Lade-Zeit-Seiteneffekte.
'use strict';

const backlinks = require('../backlinks');
const { ermittleHerkunft } = require('../herkunft');
const { erzeugeMarken, ARTEN } = require('../database/paket-einlesen-marke');
const { erzeugeEinlesen } = require('../database/paket-einlesen');
const { erzeugeDatenSchritt } = require('../database/paket-aktualisieren-daten');
const { erzeugePaketAktualisierung } = require('../database/paket-aktualisieren');

/**
 * Baut das Einlesen und die Aktualisierung eines Pakets an den gemeinsamen
 * Nähten der Schreib-Schnittstelle.
 *
 * @param {object} deps Bezüge aus der Verdrahtung.
 * @param {object} deps.sperrVerwaltung Die eine Sperr-Verwaltung des Prozesses.
 * @param {object} deps.absichtsProtokoll Klammer des Absichts-Protokolls.
 * @param {object} deps.schreibSchnittstelle Die eine Schreib-Schnittstelle des Prozesses.
 * @param {{readAreaDatabaseConfig: Function}} deps.areaConfig Leser der Bereichs-Konfiguration.
 * @param {object} deps.schemaAuftrag **Pflicht.** Der eine Schema-Auftrag des
 *   Prozesses (`wiring-schema.js`); seine Naht trägt Tor, Erlaubnis und Klammer.
 * @returns {{paketEinlesen: object, paketAktualisierung: object, paketDaten: object}}
 */
function paketVerdrahtung(deps) {
  const { sperrVerwaltung, absichtsProtokoll, schreibSchnittstelle, areaConfig, schemaAuftrag } =
    deps;
  if (!schemaAuftrag || typeof schemaAuftrag !== 'object')
    throw new TypeError('paketVerdrahtung: schemaAuftrag fehlt');
  const leseKonfig = (rootPath) => areaConfig.readAreaDatabaseConfig(rootPath);
  const marken = erzeugeMarken({ leseKonfig, herkunft: ermittleHerkunft });
  // Gelesen wird der gespeicherte Stand, ohne Puffer offener Dokumente, wie
  // beim Ausgeben als Paket; nachgetragen wird über den Index selbst.
  const trageNach = (wurzel, pfade) => backlinks.trageDateienNach(wurzel, pfade);
  const paketEinlesen = erzeugeEinlesen({
    absichtsProtokoll,
    schreibSchnittstelle,
    sperrVerwaltung,
    marken,
    tabellenSicht: (wurzel) => backlinks.datenbankSicht(null, wurzel, { ohnePuffer: true }),
    trageNach,
  });
  const datenMarken = erzeugeMarken({
    leseKonfig,
    herkunft: ermittleHerkunft,
    art: ARTEN.aktualisieren,
  });
  const paketDaten = erzeugeDatenSchritt({ schreibSchnittstelle, trageNach, marken: datenMarken });
  const paketAktualisierung = erzeugePaketAktualisierung({ schemaAuftrag, daten: paketDaten });
  return { paketEinlesen, paketAktualisierung, paketDaten };
}

module.exports = { paketVerdrahtung };
