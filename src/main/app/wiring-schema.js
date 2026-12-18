// Verdrahtung der Schema-Evolution der Datenbank (Epic 3E-000267).
//
// Auszug aus `wiring.js` beim Nachzug des Zug-Zweigs 3E-000406 auf das Release
// 1.159.0 (2026-11-11): Beide Seiten hatten die Verdrahtung erweitert, und
// zusammen überschritt sie ihr Zeilen-Budget. Der Schnitt folgt der
// Fachlichkeit: Hier entstehen die drei Bausteine, über die eine Änderung der
// Tabellen-Definition läuft — der Schema-Auftrag des geführten Wegs, der Beleg
// einer geänderten Definition nach dem Speichern und die Rückfrage beim
// Speichern einer geänderten Definition im Text.
//
// Sperr-Verwaltung, Klammer des Absichts-Protokolls, Wiederanlauf, Tor der
// Erweiterung und Rechte-Funktion entstehen weiterhin genau EINMAL in
// `wiring.js` und werden hereingereicht; ein zweiter Sperr-Speicher entsteht
// hier nicht. Rolle: Aufbau-Funktion ohne Lade-Zeit-Seiteneffekte.
//
// 4T-002775 (Epic 3E-000269, E2): Die Paket-Dienste (Einlesen, Aktualisierung
// und ihr Datenschritt) bauen auf DEMSELBEN Schema-Auftrag auf und werden darum
// hier an `wiring-paket.js` übergeben, gleich nach seiner Entstehung. Der Weg
// über diese Datei hält `wiring.js` unter seiner eingefrorenen Zeilen-Grenze.
'use strict';

const { dialog } = require('electron');
const backlinks = require('../backlinks');
const { erzeugeDefinitionsBelegBeimSpeichern } = require('../database/definitions-beleg');
const { erzeugeDefinitionsRueckfrage } = require('../database/definitions-rueckfrage');
// 4T-002534 (Epic 3E-000267): der Schema-Auftrag des geführten Wegs.
const { erzeugeSchemaAuftrag } = require('../database/schema-auftrag');
// 4T-002540 (F10 A): der Eintrag des Schema-Schritts in die Tabellen-Datei.
const { trageSchemaSchrittEin } = require('../database/schema-schritt-eintrag');
// 4T-002638 (Epic 3E-000268, F9 A): der Wechsel der Ablage-Form einer Tabelle.
const { erzeugeAblageFormWechsel } = require('../database/storage-form-switch');
// 4T-002771, 4T-002775 (Epic 3E-000269): Einlesen und Aktualisierung eines Pakets.
const { paketVerdrahtung } = require('./wiring-paket');

/**
 * Baut die drei Bausteine der Schema-Evolution an den gemeinsamen Nähten der
 * Schreib-Schnittstelle.
 *
 * @param {object} deps Bezüge aus der Verdrahtung.
 * @param {object} deps.sperrVerwaltung Die eine Sperr-Verwaltung des Prozesses.
 * @param {object} deps.absichtsProtokoll Klammer des Absichts-Protokolls.
 * @param {object} deps.wiederanlauf Wiederanlauf liegengebliebener Aufträge.
 * @param {() => boolean} deps.datenbankAktiv Tor der Erweiterung «Datenbank».
 * @param {Function} deps.rechteFuer Rolle und Erlaubnis-Menge je Tabelle.
 * @param {Function} deps.gespeicherteSicht Sicht des gespeicherten Stands, ohne Puffer.
 * @param {(fenster: object|null, key: string) => string} deps.t Text in der Sprache des Fensters.
 * @param {object} deps.schreibSchnittstelle Die eine Schreib-Schnittstelle (Paket-Dienste).
 * @param {{readAreaDatabaseConfig: Function}} deps.areaConfig Leser der Bereichs-Konfiguration
 *   (Paket-Dienste).
 * @returns {{schemaAuftrag: object, definitionsBeleg: Function, definitionsRueckfrage: Function,
 *   ablageFormWechsel: object, paketEinlesen: object, paketAktualisierung: object,
 *   paketDaten: object}}
 */
function erstelleSchemaVerdrahtung(deps) {
  const {
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    datenbankAktiv,
    rechteFuer,
    gespeicherteSicht,
    t,
    schreibSchnittstelle,
    areaConfig,
  } = deps;
  // 4T-002534 (Epic 3E-000267, S1 bis S3): Der Schema-Auftrag mit DERSELBEN
  // Verwaltung, Klammer, Wiederanlauf und Rechte-Funktion.
  // 4T-003066: Gefragt wird das Merkmal «ungespeichert», nicht das bloße
  // Vorliegen eines Puffers; ein unverändert geöffnetes Dokument meldet seit
  // 4T-002812 ebenfalls einen Stand und sperrte sonst den Schritt grundlos.
  const schemaAuftrag = erzeugeSchemaAuftrag({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    erweiterungAktiv: datenbankAktiv,
    rechteFuer,
    tabellenSicht: (bereichsWurzel) => gespeicherteSicht(null, bereichsWurzel),
    ungespeichert: (pfad) => backlinks.hatUngespeichertenStand(pfad),
    trageSchrittEin: trageSchemaSchrittEin,
  });
  // 4T-002400 (Epic 3E-000267, F2 A): Der Beleg einer geänderten Definition
  // nach dem Speichern, an derselben Sicht und derselben Sperr-Verwaltung.
  const definitionsBeleg = erzeugeDefinitionsBelegBeimSpeichern({
    tabellenSicht: gespeicherteSicht,
    sperrVerwaltung,
    erweiterungAktiv: datenbankAktiv,
  });
  // 4T-002539 (Epic 3E-000267, F2 A, O6): Die Rückfrage bei geänderter Definition
  // für Speichern und Ersetzen im Bereich, an derselben Sicht; das Fenster wird
  // beim Aufruf geholt, damit ein Ersatz von `dialog.showMessageBox` greift.
  const definitionsRueckfrage = erzeugeDefinitionsRueckfrage({
    tabellenSicht: gespeicherteSicht,
    erweiterungAktiv: datenbankAktiv,
    frage: (fenster, optionen) => dialog.showMessageBox(fenster || undefined, optionen),
    t,
    schemaAuftrag,
  });
  // 4T-002638 (Epic 3E-000268, F9 A): Der Wechsel der Ablage-Form als Auftrag an
  // DENSELBEN Schema-Auftrag, an derselben Sicht des gespeicherten Stands.
  const ablageFormWechsel = erzeugeAblageFormWechsel({
    schemaAuftrag,
    tabellenSicht: (bereichsWurzel) => gespeicherteSicht(null, bereichsWurzel),
  });
  return {
    schemaAuftrag,
    definitionsBeleg,
    definitionsRueckfrage,
    ablageFormWechsel,
    ...paketVerdrahtung({
      sperrVerwaltung,
      absichtsProtokoll,
      schreibSchnittstelle,
      areaConfig,
      schemaAuftrag,
    }),
  };
}

module.exports = { erstelleSchemaVerdrahtung };
