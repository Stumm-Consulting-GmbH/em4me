// 4T-002958 (Epic 3E-000269): Angaben des Ausgebens als Paket aus dem Text des
// Steckbriefs, ohne Electron.
//
// Zuständigkeit in einem Satz: aus dem Steckbrief Name, Versions-Text und
// nächsten Stand lesen und einen Namen als Teil eines Dateinamens säubern. Die
// Hilfen standen bis 4T-002958 im Kanal-Modul `../ipc/database-paket-export.js`
// und zogen aus, damit dort die Abweisung geschützter Ziele nach dem
// Speichern-Dialog im Zeilenbudget Platz hat; ihr Verhalten ist unverändert.
'use strict';

const { lesePaketAngaben } = require('../../shared/database/paket-steckbrief.js');
const {
  parseSteckbrief,
  wirksameRueckfallSprache,
} = require('../../shared/database/database-steckbrief.js');
const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');

function istText(wert) {
  return typeof wert === 'string' && wert !== '';
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

const ohneBom = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

/**
 * Der Name der Datenbank als Text: die Angabe `name` des Steckbriefs, bei einer
 * Sprach-Zuordnung die Fassung der wirksamen Rückfall-Sprache, sonst die erste;
 * ohne Angabe der Name der Steckbrief-Datei ohne Endung.
 *
 * @param {string} text Der Text des Steckbriefs.
 * @param {string} relativ Relativer Pfad des Steckbriefs.
 * @returns {{name: string, schemaVersion: string}}
 */
function steckbriefAngaben(text, relativ) {
  const kopf = extractFrontmatter(ohneBom(text));
  const steckbrief = kopf.parseError ? {} : parseSteckbrief(kopf.data);
  const roh = steckbrief.name;
  let name = typeof roh === 'string' ? roh : null;
  if (name === null && istObjekt(roh)) {
    const sprache = wirksameRueckfallSprache(steckbrief);
    name = (sprache && roh[sprache]) || Object.values(roh)[0] || null;
  }
  if (!istText(name)) name = relativ.slice(relativ.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
  const schemaVersion =
    typeof steckbrief.schemaVersion === 'string' ? steckbrief.schemaVersion : '';
  return { name, schemaVersion };
}

// Ein Name als Teil eines Dateinamens: Zeichen, die unter Windows, macOS oder
// Linux nicht in einem Namen stehen dürfen, werden zum Unterstrich; Punkte und
// Leerzeichen am Ende entfallen. Dieselbe strenge Menge wie beim Anlegen einer
// Datei (`sanitizeNewFileName`), auf allen Plattformen.
function dateinamenTeil(text) {
  let sauber = '';
  for (const zeichen of text) {
    const c = zeichen.codePointAt(0);
    sauber += c < 0x20 || c === 0x7f || '\\/<>:"|?*'.includes(zeichen) ? '_' : zeichen;
  }
  sauber = sauber.trim().replace(/[. ]+$/, '');
  return sauber === '' ? null : sauber;
}

// Der nächste Stand aus den Angaben des Steckbriefs (F8 A).
function naechsteAngaben(text) {
  const vorhanden = lesePaketAngaben(text);
  return {
    vorhandeneKennung: vorhanden.id,
    revision: vorhanden.revision === null ? 1 : vorhanden.revision + 1,
  };
}

module.exports = { steckbriefAngaben, dateinamenTeil, naechsteAngaben };
