// 4T-002637 (Epic 3E-000268, Story 4S-001208, F7 A, O9 B, F8 A): Kennungen und
// Karteikarten-Namen beim Einlesen einer CSV-Datei.
//
// Zuständigkeit in einem Satz: vor dem Plan des Einlesens lesen, was er über die
// Tabelle wissen muss (Kennungen mit Lösch-Beleg, belegte Dateinamen im Ordner
// einer Kartei-Tabelle), und je Zeile die mitgebrachte Kennung bestimmen. Ohne
// Electron; gelesen wird nur, nichts geschrieben und keine Sperre genommen.
//
// **Lösch-Belege (O9 B).** In beiden Ablage-Formen steht der Lösch-Beleg eines
// Datensatzes in der Beleg-Datei der Tabellen-Datei: in der Tabellen-Form, weil
// sie die Bezugs-Datei ist, in der Kartei-Form, weil das Löschen einer
// Karteikarte ihre Belege samt Lösch-Beleg dorthin überträgt
// (`bindeKarteiLoeschungen`). Gelesen wird über den Leser der Beleg-Datei
// (`leseBelegDatei`), ohne Sperre wie die Beleg-Ansicht. Eine Kennung hat einen
// Lösch-Beleg, wenn ein Beleg ihrer Kennung die Art `delete` trägt oder, nach
// einer Verdichtung, ein verdichteter Beleg die Art `delete` in seiner
// Arten-Liste führt. Ein beschädigter Beleg zählt mit, wenn seine Art lesbar
// `delete` ist: Im Zweifel bekommt die Zeile eine neue Kennung.
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { leseBelegDatei } = require('./change-log.js');
const { ART_DELETE } = require('../../shared/database/change-record.js');
const { kennungFuer, nummerAus } = require('../../shared/database/record-identity.js');

// Die Normalform einer Kennung, oder null bei ungültiger Form.
function normalform(roh) {
  return kennungFuer(nummerAus(roh));
}

/**
 * Trägt dieser Beleg den Lösch-Beleg seiner Kennung, einzeln oder verdichtet?
 *
 * @param {object} beleg Ein Beleg aus `leseBelege`.
 * @returns {boolean}
 */
function istLoeschBeleg(beleg) {
  if (!beleg) return false;
  if (beleg.art === ART_DELETE) return true;
  const verdichtung = beleg.verdichtung;
  return (
    !!verdichtung && Array.isArray(verdichtung.arten) && verdichtung.arten.includes(ART_DELETE)
  );
}

/**
 * Die Kennungen mit Lösch-Beleg in der Beleg-Datei einer Tabellen-Datei.
 *
 * @param {string} tabellenPfad Pfad der Tabellen-Datei.
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<{ok: true, kennungen: Set<string>}|{ok: false, code: string}>}
 *   Die Kennungen in Normalform; eine fehlende Beleg-Datei heißt «keine».
 */
async function kennungenMitLoeschBeleg(tabellenPfad, deps) {
  const gelesen = await leseBelegDatei(tabellenPfad, deps);
  if (!gelesen.ok) return { ok: false, code: gelesen.code };
  const kennungen = new Set();
  for (const beleg of gelesen.belege) {
    if (!istLoeschBeleg(beleg)) continue;
    const id = normalform(beleg.id);
    if (id !== null) kennungen.add(id);
  }
  return { ok: true, kennungen };
}

/**
 * Die Namen aller Einträge im Ordner der Tabellen-Datei, für die Namens-Vergabe
 * der Karteikarten (F8 A).
 *
 * @param {string} tabellenPfad
 * @returns {Promise<{ok: true, namen: string[]}|{ok: false}>}
 */
async function dateinamenDesOrdners(tabellenPfad) {
  try {
    return { ok: true, namen: await fs.readdir(path.dirname(tabellenPfad)) };
  } catch {
    return { ok: false };
  }
}

/**
 * Naht (b) des Einlesens: die Kennung, die eine Zeile in ihre Anlege-Anweisung
 * mitgibt (F7 A, O9 B).
 *
 * Ohne die Angabe `kennungenUebernehmen` wird die Spalte übergangen. Eine leere
 * Zelle ergibt keine Kennung. Eine Kennung mit Lösch-Beleg geht nicht mit, die
 * Zeile bekommt eine neue. Jede andere geht im Wortlaut der Zelle (ohne
 * Leerraum am Rand) mit; Form, «Kennung vergeben» und Hochwasserstand prüft die
 * Schreib-Schnittstelle.
 *
 * @param {string|undefined} roh Der Wortlaut der Kennungs-Zelle.
 * @param {{kennungenUebernehmen?: boolean}} angaben Die Angaben des Kanals.
 * @param {Set<string>|null} geloeschte Kennungen mit Lösch-Beleg, Normalform.
 * @returns {{id: string|null, wegenLoeschBeleg: boolean}}
 */
function mitgebrachteKennung(roh, angaben, geloeschte) {
  const ohne = { id: null, wegenLoeschBeleg: false };
  if (!angaben || angaben.kennungenUebernehmen !== true) return ohne;
  const text = roh == null ? '' : String(roh).trim();
  if (text === '') return ohne;
  const id = normalform(text);
  if (id !== null && geloeschte && geloeschte.has(id)) return { id: null, wegenLoeschBeleg: true };
  return { id: text, wegenLoeschBeleg: false };
}

/**
 * Liest vor dem Plan, was der Plan über die Tabelle wissen muss: bei gesetztem
 * Haken die Kennungen mit Lösch-Beleg, in der Kartei-Form die belegten
 * Dateinamen des Ordners.
 *
 * @param {{pfad: string}} bestand Die Tabelle (Pfad der Tabellen-Datei).
 * @param {{kennungenUebernehmen?: boolean}} angaben
 * @param {boolean} kartei Liegt die Tabelle in der Kartei-Form?
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<{ok: true, vorgaben: {geloeschte: Set<string>, belegteDateinamen:
 *   string[]}}|{ok: false}>}
 */
async function leseEinleseVorgaben(bestand, angaben, kartei, deps) {
  let geloeschte = new Set();
  if (angaben && angaben.kennungenUebernehmen === true) {
    const gelesen = await kennungenMitLoeschBeleg(bestand.pfad, deps);
    if (!gelesen.ok) return { ok: false };
    geloeschte = gelesen.kennungen;
  }
  let belegteDateinamen = [];
  if (kartei) {
    const ordner = await dateinamenDesOrdners(bestand.pfad);
    if (!ordner.ok) return { ok: false };
    belegteDateinamen = ordner.namen;
  }
  return { ok: true, vorgaben: { geloeschte, belegteDateinamen } };
}

module.exports = {
  istLoeschBeleg,
  kennungenMitLoeschBeleg,
  dateinamenDesOrdners,
  mitgebrachteKennung,
  leseEinleseVorgaben,
};
