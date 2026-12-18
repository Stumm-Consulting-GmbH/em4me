// 4T-002633 (Epic 3E-000268, Story 4S-001206, Ausführungs-Entscheidung S2):
// die Datei-Schicht des CSV-Bausteins im Haupt-Prozess.
//
// Zuständigkeit in einem Satz: eine CSV-Datei als Text lesen und Text als
// CSV-Datei schreiben, mit Größen-Grenze und Zeichensatz. Zerlegen und Fassen
// des Textes liegen im prozess-neutralen Teil unter `src/shared/csv/`; hier
// steht nur, was das Dateisystem braucht.
//
// **Die Größen-Grenze wird hereingereicht** und nicht hier festgelegt: Es ist
// dasselbe Maß wie beim Einlesen einer Canvas-Datei (`MAX_EMBED_BYTES` in
// main.js), und eine zweite Zahl liefe mit der ersten auseinander. Geprüft
// wird sie vor dem Lesen, an der Größe der Datei.
//
// **Zeichensatz beim Lesen:** ein Kennzeichen am Dateianfang für UTF-8,
// UTF-16 LE oder UTF-16 BE entscheidet; ohne Kennzeichen wird strikt als UTF-8
// gelesen, und bei einer ungültigen Folge als Windows-1252, weil
// Tabellenkalkulationen unter Windows in ihrer Vorgabe so speichern. Grenze:
// Eine Datei in einem anderen Ein-Byte-Zeichensatz wird als Windows-1252
// gedeutet und zeigt falsche Sonderzeichen.
//
// **Geschrieben wird UTF-8 mit Kennzeichen** (S7), damit Tabellenkalkulationen
// Umlaute richtig zeigen, und über den Schreibweg, der ganz oder gar nicht
// wirkt (`documents/atomic-write.js`): Eine vom Anwender überschriebene Datei
// steht nach einem Abbruch nie halb da.
//
// **Fehler sind Kennungen im Ergebnis**, nie geworfene Ausnahmen; geworfen
// wird allein bei einem verletzten Aufruf-Vertrag (fehlende Grenze, kein
// Pfad), weil das ein Programmierfehler ist und laut brechen soll.
'use strict';

const fs = require('node:fs/promises');
const { ersetzeDatei } = require('./documents/atomic-write');

// Die Fehler-Kennungen der Datei-Schicht. Kennungen und keine Sätze: Den Text
// bildet der Aufrufer in der Sprache des Fensters.
const CSV_FILE_ERRORS = Object.freeze({
  unreadable: 'unreadable',
  tooLarge: 'tooLarge',
  notWritable: 'notWritable',
});

// Die Namen der erkannten Zeichensätze im Ergebnis.
const CSV_ENCODINGS = Object.freeze({
  utf8: 'utf-8',
  utf8Bom: 'utf-8-bom',
  utf16le: 'utf-16le',
  utf16be: 'utf-16be',
  windows1252: 'windows-1252',
});

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);

// Windows-1252 weicht von ISO 8859-1 nur in 0x80 bis 0x9F ab. Die fünf dort
// nicht belegten Bytes (0x81, 0x8D, 0x8F, 0x90, 0x9D) bleiben, wie im
// WHATWG-Kodierungsstandard, das gleichnamige Steuerzeichen. Die Tafel steht
// hier, weil der Dekodierer der Laufzeit Windows-1252 nur mit vollständigen
// ICU-Daten sicher kennt.
const CP1252_80_9F = [
  0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152,
  0x8d, 0x17d, 0x8f, 0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122,
  0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178,
];

function decodeWindows1252(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    text += String.fromCharCode(b >= 0x80 && b <= 0x9f ? CP1252_80_9F[b - 0x80] : b);
  }
  return text;
}

// UTF-16 ohne Abhängigkeit vom Dekodierer der Laufzeit: Big Endian wird durch
// Tauschen der Byte-Paare zu Little Endian. Ein überzähliges letztes Byte ist
// ein abgeschnittenes Zeichen und wird zum Ersatzzeichen.
function decodeUtf16(bytes, bigEndian) {
  const gerade = bytes.length - (bytes.length % 2);
  const paare = Buffer.from(bytes.subarray(0, gerade));
  if (bigEndian) paare.swap16();
  const text = paare.toString('utf16le');
  return gerade < bytes.length ? `${text}�` : text;
}

/**
 * Dekodiert den Inhalt einer CSV-Datei nach der Zeichensatz-Regel dieses
 * Moduls; ein Kennzeichen am Dateianfang gehört nicht zum Text.
 *
 * @param {Uint8Array} bytes Inhalt der Datei.
 * @returns {{text: string, encoding: string}} encoding aus CSV_ENCODINGS.
 */
function decodeCsvBytes(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('decodeCsvBytes erwartet Bytes');
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
    return { text: b.subarray(3).toString('utf8'), encoding: CSV_ENCODINGS.utf8Bom };
  }
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) {
    return { text: decodeUtf16(b.subarray(2), false), encoding: CSV_ENCODINGS.utf16le };
  }
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) {
    return { text: decodeUtf16(b.subarray(2), true), encoding: CSV_ENCODINGS.utf16be };
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(b);
    return { text, encoding: CSV_ENCODINGS.utf8 };
  } catch {
    // Ungültige UTF-8-Folge: der benannte Rückfall der Regel, kein Verschlucken.
    return { text: decodeWindows1252(b), encoding: CSV_ENCODINGS.windows1252 };
  }
}

/**
 * Liest eine CSV-Datei als Text.
 *
 * @param {string} filePath Absoluter Pfad, vom Haupt-Prozess gewählt.
 * @param {object} opts
 * @param {number} opts.maxBytes Größen-Grenze in Bytes (MAX_EMBED_BYTES).
 * @returns {Promise<{ok: true, text: string, encoding: string, bytes: number}
 *   | {ok: false, error: string, bytes?: number}>} error aus CSV_FILE_ERRORS.
 */
async function readCsvFile(filePath, opts) {
  if (typeof filePath !== 'string' || filePath === '') {
    throw new TypeError('readCsvFile ohne Pfad aufgerufen');
  }
  const maxBytes = opts && opts.maxBytes;
  if (typeof maxBytes !== 'number' || !Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new TypeError('readCsvFile braucht die Größen-Grenze maxBytes');
  }
  let bytes;
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return { ok: false, error: CSV_FILE_ERRORS.unreadable };
    if (stat.size > maxBytes) {
      return { ok: false, error: CSV_FILE_ERRORS.tooLarge, bytes: stat.size };
    }
    bytes = await fs.readFile(filePath);
  } catch {
    // Fehlende oder gesperrte Datei: eine Kennung für den Aufrufer.
    return { ok: false, error: CSV_FILE_ERRORS.unreadable };
  }
  // Zweite Prüfung am gelesenen Inhalt: Die Datei kann zwischen Größen-Abfrage
  // und Lesen gewachsen sein.
  if (bytes.length > maxBytes) {
    return { ok: false, error: CSV_FILE_ERRORS.tooLarge, bytes: bytes.length };
  }
  const { text, encoding } = decodeCsvBytes(bytes);
  return { ok: true, text, encoding, bytes: bytes.length };
}

/**
 * Schreibt Text als CSV-Datei in UTF-8 mit Kennzeichen am Dateianfang.
 *
 * @param {string} filePath Absoluter Pfad, vom Haupt-Prozess gewählt.
 * @param {string} text CSV-Text, etwa von writeCsv.
 * @returns {Promise<{ok: true} | {ok: false, error: string}>} error aus CSV_FILE_ERRORS.
 */
async function writeCsvFile(filePath, text) {
  if (typeof filePath !== 'string' || filePath === '') {
    throw new TypeError('writeCsvFile ohne Pfad aufgerufen');
  }
  if (typeof text !== 'string') throw new TypeError('writeCsvFile erwartet Text');
  const inhalt = Buffer.concat([UTF8_BOM, Buffer.from(text, 'utf8')]);
  let ergebnis;
  try {
    ergebnis = await ersetzeDatei(filePath, inhalt);
  } catch {
    // ersetzeDatei wirft nur bei verletztem Vertrag; der ist oben geprüft.
    // Was dennoch durchkommt, ist ein Schreib-Fehlschlag für den Anwender.
    return { ok: false, error: CSV_FILE_ERRORS.notWritable };
  }
  return ergebnis.ok ? { ok: true } : { ok: false, error: CSV_FILE_ERRORS.notWritable };
}

module.exports = {
  CSV_FILE_ERRORS,
  CSV_ENCODINGS,
  decodeCsvBytes,
  readCsvFile,
  writeCsvFile,
};
