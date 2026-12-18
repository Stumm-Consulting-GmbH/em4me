// 4T-002633 (Epic 3E-000268, Story 4S-001206): der Leser des CSV-Bausteins.
//
// Zuständigkeit in einem Satz: Text nach RFC 4180 in Zeilen aus Zellen
// zerlegen und dazu Trennzeichen und Kopfzeile vermuten. Prozess-neutral
// (kein Electron, kein Dateizugriff, kein DOM) und ohne Importe aus der
// Datenbank (Ausführungs-Entscheidung S1 des Epics): Der Baustein kennt keine
// Feld-Typen, und das wartende Vorhaben «CSV im Editor öffnen» nutzt ihn
// unverändert mit.
//
// **Warum kein fertiges Paket.** Die Dependency-Politik verlangt für jede neue
// Laufzeit-Abhängigkeit den Nachweis, dass Selbstbauen schlechter ist; der
// Umfang nach RFC 4180 ist klein und vollständig prüfbar (S1, gekennzeichnete
// Abweichung von der verbreiteten Praxis einer fertigen Bibliothek).
//
// **Nachsichtig im Lesen, laut im Melden.** Der Leser bricht nie ab. Ein
// Format-Fehler wird mit der Zeilennummer gemeldet, und die Zeile kommt so
// zurück, wie sie sich lesen ließ; ob die Datei damit unbrauchbar ist,
// entscheidet der Aufrufer. Eine abweichende Zellen-Zahl einer Zeile ist kein
// Fehler des Lesers: Er kennt die Bedeutung der Spalten nicht.
'use strict';

// Die vier lesbaren Trennzeichen in der Rangfolge, die bei Gleichstand der
// Erkennung entscheidet: Semikolon zuerst, weil Tabellenkalkulationen mit
// Dezimalkomma es schreiben, danach Komma, Tabulator, senkrechter Strich.
const CSV_DELIMITERS = Object.freeze([';', ',', '\t', '|']);

// So viele Datensätze liest die Erkennung je Kandidat.
const DETECT_RECORD_LIMIT = 50;

// Die Kennungen der Format-Fehler. Kennungen und keine Sätze: Den Text bildet
// der Aufrufer in der Sprache des Fensters.
const CSV_READ_ERRORS = Object.freeze({
  // Ein Anführungszeichen öffnet einen Wert und wird bis zum Ende nicht
  // geschlossen; gemeldet wird die Zeile, in der es öffnet.
  unclosedQuote: 'unclosedQuote',
  // Nach dem schließenden Anführungszeichen folgt weder Trennzeichen noch
  // Zeilenende; gemeldet wird die Zeile, in der das Zeichen steht.
  charAfterQuote: 'charAfterQuote',
});

function assertDelimiter(delimiter, wer) {
  if (!CSV_DELIMITERS.includes(delimiter)) {
    throw new TypeError(`${wer}: unbekanntes Trennzeichen ${JSON.stringify(delimiter)}`);
  }
}

// Ein Kennzeichen am Textanfang (U+FEFF) gehört nicht zur ersten Zelle. Die
// Datei-Schicht entfernt es schon beim Dekodieren; ein Text aus anderer Quelle
// kann es noch tragen.
function ohneKennzeichen(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Der eine Zerleger, den Lesen und Erkennen teilen. Liefert die Datensätze
 * mit der Zeile ihres Beginns und ein Kennzeichen, ob der Datensatz eine
 * leere Zeile ist (genau eine Zelle, leer und nicht in Anführungszeichen).
 * Zeilen werden physisch gezählt, auch innerhalb eines Werts in
 * Anführungszeichen; CRLF, LF und CR sind je ein Zeilenende.
 */
function zerlege(text, delimiter, maxRecords) {
  const records = [];
  const errors = [];
  const n = text.length;
  let i = 0;
  let line = 1;

  while (i < n && records.length < maxRecords) {
    const startLine = line;
    const cells = [];
    let leer = true;
    let recordDone = false;

    while (!recordDone) {
      let cell = '';
      if (text[i] === '"') {
        // Wert in Anführungszeichen.
        leer = false;
        const quoteLine = line;
        i += 1;
        let closed = false;
        while (i < n) {
          const ch = text[i];
          if (ch === '"') {
            if (text[i + 1] === '"') {
              cell += '"';
              i += 2;
              continue;
            }
            closed = true;
            i += 1;
            break;
          }
          if (ch === '\r') {
            // CRLF bleibt im Wert, wie es steht; gezählt wird es einmal.
            if (text[i + 1] === '\n') {
              cell += '\r\n';
              i += 2;
            } else {
              cell += '\r';
              i += 1;
            }
            line += 1;
            continue;
          }
          if (ch === '\n') line += 1;
          cell += ch;
          i += 1;
        }
        if (!closed) {
          errors.push({ line: quoteLine, code: CSV_READ_ERRORS.unclosedQuote });
        } else if (i < n && text[i] !== delimiter && text[i] !== '\r' && text[i] !== '\n') {
          // Zeichen nach dem schließenden Anführungszeichen: einmal je Zelle
          // melden und den Rest bis zum nächsten Trenner an den Wert hängen,
          // damit kein Inhalt verloren geht.
          errors.push({ line, code: CSV_READ_ERRORS.charAfterQuote });
          while (i < n && text[i] !== delimiter && text[i] !== '\r' && text[i] !== '\n') {
            cell += text[i];
            i += 1;
          }
        }
      } else {
        // Wert ohne Anführungszeichen: bis zum Trennzeichen oder Zeilenende.
        // Ein Anführungszeichen mitten im Wert gilt als Zeichen des Werts.
        while (i < n && text[i] !== delimiter && text[i] !== '\r' && text[i] !== '\n') {
          cell += text[i];
          i += 1;
        }
        if (cell !== '') leer = false;
      }
      cells.push(cell);

      if (i < n && text[i] === delimiter) {
        leer = false;
        i += 1;
        // Ein Trennzeichen am Ende des Textes schließt eine leere letzte Zelle
        // ein, wie bei «a;» in der Mitte der Datei.
        if (i >= n) {
          cells.push('');
          recordDone = true;
        }
        continue;
      }
      if (i < n && text[i] === '\r') {
        i += text[i + 1] === '\n' ? 2 : 1;
        line += 1;
      } else if (i < n && text[i] === '\n') {
        i += 1;
        line += 1;
      }
      recordDone = true;
    }
    records.push({ line: startLine, cells, leer });
  }

  // Leere Zeilen am Ende werden übergangen; leere Zeilen in der Mitte bleiben
  // als Datensatz mit einer leeren Zelle stehen, der Aufrufer entscheidet.
  // Nur bei vollständig gelesenem Text: Eine Erkennung mit Obergrenze sieht
  // das Ende nicht.
  if (i >= n) {
    while (records.length > 0 && records[records.length - 1].leer) records.pop();
  }
  return { records, errors };
}

/**
 * Wählt das Trennzeichen eines CSV-Textes.
 *
 * Je Kandidat werden die ersten 50 Datensätze gelesen (Anführungszeichen
 * beachtet). Gezählt wird, wie viele von ihnen die häufigste Zellen-Zahl
 * tragen, wobei nur Zellen-Zahlen ab zwei zählen: Ein Trennzeichen, das gar
 * nicht vorkommt, ergäbe sonst überall eine Zelle und damit die höchste
 * Gleichförmigkeit. Es gewinnt der Kandidat mit der höchsten Zahl; bei
 * Gleichstand, auch bei null für alle, entscheidet die Rangfolge Semikolon,
 * Komma, Tabulator, senkrechter Strich.
 *
 * @param {string} text CSV-Text.
 * @returns {string} Eines der Zeichen aus CSV_DELIMITERS.
 */
function detectDelimiter(text) {
  if (typeof text !== 'string') throw new TypeError('detectDelimiter erwartet Text');
  const rein = ohneKennzeichen(text);
  let best = CSV_DELIMITERS[0];
  let bestScore = -1;
  for (const delimiter of CSV_DELIMITERS) {
    const { records } = zerlege(rein, delimiter, DETECT_RECORD_LIMIT);
    const haeufigkeit = new Map();
    for (const r of records) {
      if (r.cells.length < 2) continue;
      haeufigkeit.set(r.cells.length, (haeufigkeit.get(r.cells.length) || 0) + 1);
    }
    let score = 0;
    for (const anzahl of haeufigkeit.values()) if (anzahl > score) score = anzahl;
    // Echt größer: Bei Gleichstand bleibt der früher genannte Kandidat.
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Vermutung zur Kopfzeile: Die Zeile kommt als Kopfzeile in Frage, wenn sie
 * keine leere Zelle (auch keine aus Leerzeichen) und keinen Wert doppelt
 * trägt. Eine Vermutung, keine Erkennung: Der Aufrufer zeigt sie an und lässt
 * sie ändern.
 *
 * @param {string[]|undefined} cells Zellen der ersten Zeile.
 * @returns {boolean}
 */
function guessHeader(cells) {
  if (!Array.isArray(cells) || cells.length === 0) return false;
  const gesehen = new Set();
  for (const cell of cells) {
    if (typeof cell !== 'string' || cell.trim() === '') return false;
    if (gesehen.has(cell)) return false;
    gesehen.add(cell);
  }
  return true;
}

/**
 * Liest einen CSV-Text nach RFC 4180.
 *
 * @param {string} text CSV-Text, ein Kennzeichen U+FEFF am Anfang wird übergangen.
 * @param {object} [opts]
 * @param {string} [opts.delimiter] Trennzeichen aus CSV_DELIMITERS; fehlt es,
 *   wählt detectDelimiter.
 * @returns {{
 *   rows: Array<{line: number, cells: string[]}>,
 *   delimiter: string,
 *   headerLikely: boolean,
 *   errors: Array<{line: number, code: string}>
 * }} `line` ist die Zeile der Datei (ab 1), in der der Datensatz beginnt.
 */
function parseCsv(text, opts = {}) {
  if (typeof text !== 'string') throw new TypeError('parseCsv erwartet Text');
  const rein = ohneKennzeichen(text);
  const delimiter = opts.delimiter === undefined ? detectDelimiter(rein) : opts.delimiter;
  assertDelimiter(delimiter, 'parseCsv');
  const { records, errors } = zerlege(rein, delimiter, Infinity);
  const rows = records.map((r) => ({ line: r.line, cells: r.cells }));
  return {
    rows,
    delimiter,
    headerLikely: guessHeader(rows.length > 0 ? rows[0].cells : undefined),
    errors,
  };
}

module.exports = {
  CSV_DELIMITERS,
  CSV_READ_ERRORS,
  DETECT_RECORD_LIMIT,
  parseCsv,
  detectDelimiter,
  guessHeader,
};
