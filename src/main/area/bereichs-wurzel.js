// 4T-003204 (Bündel 3E-000494): Ist der Ordner eines Bereichs noch da?
//
// Verschwindet der Ordner eines Bereichs, während ein Fenster des Bereichs
// offen ist (Workflow-Befehl `delete` mit `allow-root`, Löschen im
// Datei-Explorer, getrenntes Netzlaufwerk, abgezogener Wechselträger), bleibt
// das Fenster an ihn gebunden. Das Speichern fragt deshalb bei jedem Aufruf
// neu, ob die Wurzel erreichbar ist; nichts davon wird zwischengespeichert,
// damit die Bereichs-Grenze sofort wieder gilt, sobald der Ordner zurück ist
// (Auflage 2 der Steuerung).
//
// Jeder Fehler beim Abfragen gilt als «fehlt oder ist nicht erreichbar»: Ein
// fehlender Ordner, verweigerte Rechte und ein nicht antwortendes
// Netzlaufwerk sehen für den Anwender gleich aus, und der Dialog behauptet
// bewusst kein Löschen.
'use strict';

const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { isInsideArea } = require('./area-path');

/**
 * Fehlt die Wurzel eines Bereichs oder ist sie nicht erreichbar?
 *
 * @param {string} wurzel Ordner des Bereichs.
 * @param {{stat: (p: string) => Promise<{isDirectory: () => boolean}>}} [dateisystem]
 * @returns {Promise<boolean>}
 */
async function bereichsWurzelFehlt(wurzel, dateisystem = fs) {
  if (typeof wurzel !== 'string' || wurzel === '') return false;
  try {
    const stat = await dateisystem.stat(wurzel);
    return !stat.isDirectory();
  } catch {
    return true;
  }
}

/**
 * Vorbelegung des Speichern-Dialogs bei fehlender Wurzel: der Eltern-Ordner
 * des Bereichs, wenn er erreichbar ist, sonst der Benutzer-Ordner. Bewusst
 * keine Kette über alle Vorfahren, weil jede Abfrage an einem toten
 * Netzlaufwerk warten kann.
 *
 * @param {string} wurzel
 * @param {{stat: (p: string) => Promise<{isDirectory: () => boolean}>}} [dateisystem]
 * @returns {Promise<string>}
 */
async function ersatzOrdnerFuerBereich(wurzel, dateisystem = fs) {
  if (typeof wurzel === 'string' && wurzel !== '') {
    const eltern = path.dirname(path.resolve(wurzel));
    if (eltern !== path.resolve(wurzel) && !(await bereichsWurzelFehlt(eltern, dateisystem))) {
      return eltern;
    }
  }
  return os.homedir();
}

/**
 * Fehlt die Wurzel des Bereichs, an den ein Fenster gebunden ist, und liegt
 * der Pfad in ihm? Ohne Bereich oder für einen Pfad außerhalb nie.
 *
 * @param {{rootPath: string}|null|undefined} area
 * @param {string} pfad
 * @returns {Promise<boolean>}
 */
async function bereichFehltFuer(area, pfad) {
  if (!area || !isInsideArea(area.rootPath, pfad)) return false;
  return bereichsWurzelFehlt(area.rootPath);
}

/**
 * Lage der Bereichs-Grenze für einen Aufruf von «Speichern unter». Fehlt der
 * Ordner des Bereichs, gilt die Grenze für diesen Aufruf nicht, damit der Text
 * einen Ort findet (die eine benannte Ausnahme, 4S-000252, AK8). Vor der
 * Annahme eines Ziels außerhalb wird die Wurzel erneut abgefragt; ist sie
 * zurück, gilt die Grenze sofort wieder, auch für den Rest des Aufrufs.
 *
 * @param {{rootPath: string}|null|undefined} area
 * @returns {Promise<{fehlt: () => boolean, ordner: () => string|null,
 *   ausserhalbErlaubt: (absolut: string) => Promise<boolean>}>}
 */
async function speichernUnterGrenze(area) {
  let fehlt = area ? await bereichsWurzelFehlt(area.rootPath) : false;
  const ersatz = fehlt ? await ersatzOrdnerFuerBereich(area.rootPath) : null;
  return {
    fehlt: () => fehlt,
    // Vorbelegung des Datei-Dialogs: die Wurzel, bei fehlender der Ersatz.
    ordner: () => (area && !fehlt ? area.rootPath : ersatz),
    async ausserhalbErlaubt(absolut) {
      if (!area || !fehlt || isInsideArea(area.rootPath, absolut)) return false;
      fehlt = await bereichsWurzelFehlt(area.rootPath);
      return fehlt;
    },
  };
}

module.exports = {
  bereichsWurzelFehlt,
  ersatzOrdnerFuerBereich,
  bereichFehltFuer,
  speichernUnterGrenze,
};
