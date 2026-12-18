// 4T-002633 (Epic 3E-000268, Story 4S-001206): der Schreiber des
// CSV-Bausteins.
//
// Zuständigkeit in einem Satz: Zeilen aus Zellen nach RFC 4180 in Text
// fassen, sodass der Leser des Bausteins genau dieselben Zeilen und Zellen
// zurückliefert. Prozess-neutral, ohne Importe aus der Datenbank (S1).
//
// **Anführungszeichen nur, wo nötig** (S7): um eine Zelle mit Trennzeichen,
// Anführungszeichen, Zeilenumbruch oder Leerzeichen am Rand. Das Leerzeichen
// am Rand ist für den eigenen Leser nicht nötig, weil er nichts abschneidet;
// es schützt den Wert vor Werkzeugen, die beim Lesen trimmen.
//
// **Zeilenende CRLF nach jeder Zeile**, auch nach der letzten, wie RFC 4180
// es beschreibt. Ein Zeilenumbruch IM Wert bleibt, wie er ist.
'use strict';

const { CSV_DELIMITERS } = require('./csv-reader.js');

const ZEILENENDE = '\r\n';

function braucheAnfuehrung(cell, delimiter) {
  if (cell.includes(delimiter)) return true;
  if (cell.includes('"') || cell.includes('\n') || cell.includes('\r')) return true;
  // Ein Kennzeichen U+FEFF am Anfang der ersten Zelle sähe für den Leser wie
  // das Kennzeichen des Textes aus und ginge verloren; in Anführungszeichen
  // steht es nicht mehr am Textanfang.
  if (cell.charCodeAt(0) === 0xfeff) return true;
  return cell.startsWith(' ') || cell.endsWith(' ');
}

function zelle(cell, delimiter) {
  if (typeof cell !== 'string') throw new TypeError('writeCsv: jede Zelle muss Text sein');
  return braucheAnfuehrung(cell, delimiter) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

/**
 * Fasst Zeilen aus Zellen in CSV-Text.
 *
 * Eine Zeile aus genau einer leeren Zelle wird als `""` geschrieben: Als
 * leere Zeile ginge sie am Dateiende beim Lesen verloren, weil der Leser
 * leere Zeilen am Ende übergeht.
 *
 * @param {string[][]} rows Zeilen, jede mit mindestens einer Zelle aus Text.
 * @param {object} opts
 * @param {string} opts.delimiter Trennzeichen aus CSV_DELIMITERS.
 * @returns {string} Text, jede Zeile mit CRLF abgeschlossen; leer bei keiner Zeile.
 */
function writeCsv(rows, opts) {
  const delimiter = opts && opts.delimiter;
  if (!CSV_DELIMITERS.includes(delimiter)) {
    throw new TypeError(`writeCsv: unbekanntes Trennzeichen ${JSON.stringify(delimiter)}`);
  }
  if (!Array.isArray(rows)) throw new TypeError('writeCsv erwartet eine Liste von Zeilen');
  let text = '';
  for (const row of rows) {
    if (!Array.isArray(row) || row.length === 0) {
      throw new TypeError('writeCsv: jede Zeile braucht mindestens eine Zelle');
    }
    if (row.length === 1 && row[0] === '') {
      text += `""${ZEILENENDE}`;
      continue;
    }
    text += row.map((cell) => zelle(cell, delimiter)).join(delimiter) + ZEILENENDE;
  }
  return text;
}

module.exports = { writeCsv };
