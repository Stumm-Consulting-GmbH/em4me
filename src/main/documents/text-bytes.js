// 4T-003456 (Bündel 3E-000500, Story 4S-001314): die eine Frage, ob die
// Anwendung eine Datei bearbeiten kann, ohne ihre Bytes zu verändern.
//
// Die Anwendung liest und schreibt UTF-8. Beim Lesen vertritt ein Ersatzzeichen
// jedes Byte, das kein gültiges UTF-8 ist; schriebe sie den Text zurück, stünde
// das Ersatzzeichen in der Datei, und das ursprüngliche Zeichen wäre verloren.
// Der Vergleich vor dem Schreiben sieht das nicht, weil beide Seiten auf dieselbe
// Weise gelesen sind. Deshalb wird hier an den Bytes gefragt, vor jeder
// Umwandlung in Text.
//
// **Maßstab** ist der Hin-und-Rück-Vergleich: Ergibt der gelesene Text, wieder
// als UTF-8 geschrieben, genau die gelesenen Bytes? `isUtf8` beantwortet das
// ohne Umwandlung. Beides ist gleichwertig: Gültige Folgen kommen unverändert
// zurück, jede ungültige wird durch das Ersatzzeichen ersetzt, das selbst eine
// gültige Folge ist, also nie gleich dem Ersetzten (gegeneinander geprüft in
// test/unit/dateien-ohne-utf8.test.js). Weder die Datei-Endung noch eine
// Vermutung über die Kodierung entscheidet.
//
// Bearbeitbar bleiben eine Marke für die Byte-Reihenfolge am Dateianfang,
// Zeilenenden mit Wagenrücklauf und ein Ersatzzeichen, das schon in der Datei
// steht.
//
// **Null-Byte** (von der Steuerung entschieden am 2026-12-24, Antwort 83,
// Punkt 4): Eine Datei mit einem Null-Byte gilt ebenfalls als nicht bearbeitbar.
// UTF-16 ohne Marke, nur mit Zeichen des ASCII-Umfangs, ist zugleich gültiges
// UTF-8 mit Null-Zeichen und bestünde den Vergleich; das Vereinheitlichen der
// Zeilenenden veränderte sie trotzdem. Eine Textdatei enthält kein Null-Byte.
'use strict';

const { isUtf8 } = require('node:buffer');
const fs = require('node:fs/promises');

// Kennung des Falls, in jeder Antwort dieselbe (`reason` und `code`).
const KEIN_UTF8 = 'keinUtf8';

/**
 * Kann die Anwendung diese Bytes als Text bearbeiten und unverändert
 * zurückschreiben?
 *
 * @param {Buffer|Uint8Array} bytes Inhalt der Datei, roh gelesen.
 * @returns {boolean}
 */
function istBearbeitbar(bytes) {
  return !bytes.includes(0) && isUtf8(bytes);
}

/**
 * Der Text einer Datei für die Anzeige: ohne Marke für die Byte-Reihenfolge, mit
 * einheitlichen Zeilenenden (Gründe beim Kanal `file:read` in ipc/files.js), dazu
 * die Auskunft, ob er bearbeitet werden darf.
 *
 * @param {string} absolute
 * @returns {Promise<{text: string, bearbeitbar: boolean}>} Wirft bei einem Lesefehler.
 */
async function liesZumAnzeigen(absolute) {
  const bytes = await fs.readFile(absolute);
  const text = bytes
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
  return { text, bearbeitbar: istBearbeitbar(bytes) };
}

/**
 * Der Ausgang für eine Datei, die nicht überschrieben wird. Er trägt die Kennung
 * in `reason` und in `code`, weil die Schreibwege teils das eine, teils das
 * andere Feld auswerten.
 *
 * @param {string} [pfad] Die Datei, wenn ein Dokument aus mehreren besteht.
 */
function keinUtf8Ausgang(pfad) {
  const ausgang = { ok: false, reason: KEIN_UTF8, code: KEIN_UTF8, error: KEIN_UTF8 };
  return pfad ? { ...ausgang, pfad } : ausgang;
}

module.exports = { KEIN_UTF8, istBearbeitbar, liesZumAnzeigen, keinUtf8Ausgang };
