// 4T-001526 (Epic 3E-000169): Prozess-neutraler Kern des Ersetzens an
// ausgewählten Fundstellen.
//
// Herausgelöst aus src/main/area/area-replace.js (4T-001524), als das Ersetzen
// einen zweiten Aufrufer bekam: Ein geänderter Reiter bekommt die Ersetzung auf
// seinen Puffer im Anzeige-Prozess (Entscheidung E5), jede andere Datei auf der
// Platte im Hauptprozess. Beide müssen an derselben Stelle dasselbe einsetzen —
// eine zweite Auslegung wäre für den Anwender nicht erklärbar und für einen
// Prüffall nicht greifbar. Muster ist der Rewrite-Kern der Verweis-Nachführung
// (src/shared/link-rewrite.js), der aus demselben Grund geteilt wird.
//
// Rein string-basiert, ohne Datei- und ohne DOM-Zugriff.
'use strict';

/**
 * Der Suchausdruck des Laufs.
 *
 * Muster und Flags kommen aus buildRegex im Anzeige-Prozess — eine Auslegung
 * von Groß-/Kleinschreibung und Regex-Modus, nicht zwei. Ohne g-Flag fände der
 * Lauf immer nur den ersten Fund und liefe endlos; es wird deshalb ergänzt,
 * statt vorausgesetzt.
 */
function baueSuchAusdruck(muster, flags) {
  const f = typeof flags === 'string' && flags ? flags : 'gm';
  return new RegExp(muster, f.includes('g') ? f : `${f}g`);
}

/**
 * Alle Fundstellen des Musters im Text als Map Offset -> Fund-Text.
 *
 * Der Lauf wiederholt die Suche auf dem Text, in den geschrieben wird. Damit
 * kommen die Länge des Fundes und seine Klammer-Gruppen von dort, wo auch der
 * Text herkommt, und zugleich ist belegt, dass an jedem übergebenen Offset
 * wirklich ein Fund steht.
 */
function fundstellen(text, regex) {
  const gefunden = new Map();
  regex.lastIndex = 0;
  let m;
  while ((m = regex.exec(text)) !== null) {
    if (m[0].length === 0) {
      // Null-Breiten-Treffer (Muster ^ oder $) würden die Schleife nie beenden;
      // dieselbe Absicherung wie in Dokument- und Bereichs-Suche.
      regex.lastIndex += 1;
      continue;
    }
    gefunden.set(m.index, m[0]);
  }
  return gefunden;
}

/**
 * Die Ersetzung eines einzelnen Fundes.
 *
 * Ohne Regex-Modus ist der Ersetzungs-Text wörtlich zu nehmen, mit Regex-Modus
 * werden Rückverweise ($1, $2 …) ausgewertet (Entscheidung E6). Beides ist
 * dieselbe Auslegung wie `computeReplacement` in der Dokument-Suche; ein
 * Rückverweis auf eine nicht vorhandene Gruppe setzt Leertext ein, weil
 * String.replace das so hält — der Lauf bricht davon nicht ab.
 */
function ersetzungFuer(fund, { ersetzung, regexModus, muster, flags }) {
  if (!regexModus) return ersetzung;
  try {
    return fund.replace(baueSuchAusdruck(muster, flags), ersetzung);
  } catch {
    return ersetzung;
  }
}

/**
 * Wendet die Ersetzung an den übergebenen Offsets an.
 *
 * Ersetzt wird ausschließlich dort — nicht an allen Fundstellen des Textes.
 * Ein Offset, an dem kein Fund beginnt, oder einer, der in den vorigen Fund
 * hineinragt, ist ein Auftrags-Fehler und wird gemeldet statt zurechtgebogen:
 * An dieser Stelle blind zu schreiben hieße, den Text des Anwenders zu raten.
 *
 * **4T-002003 (Epic 3E-000307): Ersetzungs-Text je Fundstelle.** Das Sichern
 * von Kalender-Werten beim Nachtragen einer Epoche schreibt jeden Wert in seine
 * eigene neue Schreibweise; ein gemeinsamer Ersetzungs-Text mit Rückverweisen
 * kann das nicht ausdrücken. Mit `ersetzungen` steht deshalb je Offset der
 * Text, der den Fund dort ersetzt. Das Muster prüft weiterhin, dass an jedem
 * Offset ein Fund beginnt — die Zusicherung, nie an einer geratenen Stelle zu
 * schreiben, gilt für beide Formen.
 *
 * @param {string} text Der Text, in dem die Offsets gelten.
 * @param {number[]} offsets Ausgewählte Fundstellen.
 * @param {object} opts muster, flags, ersetzung, regexModus.
 * @param {string[]} [ersetzungen] Je Offset der Ersetzungs-Text, im Gleichschritt
 *   mit `offsets`. Ohne Angabe gilt `opts.ersetzung` für alle Fundstellen.
 * @returns {{ok: true, text: string, anzahl: number}|{ok: false, grund: string}}
 */
function wendeErsetzungenAn(text, offsets, opts, ersetzungen) {
  let regex;
  try {
    if (!opts || typeof opts.muster !== 'string' || !opts.muster) throw new Error('leeres Muster');
    regex = baueSuchAusdruck(opts.muster, opts.flags);
  } catch (err) {
    return { ok: false, grund: 'muster', detail: err && err.message ? err.message : String(err) };
  }

  const jeOffset = ersetzungen === undefined ? null : textJeOffset(offsets, ersetzungen);
  if (jeOffset === false) return { ok: false, grund: 'offsetUngueltig' };

  // 4T-003046 (Zweitblick und Sicherheits-Review, Runde 1): Mit `suchText`
  // (gleich lang wie `text`, Kommentare geleert) und `gesperrt` (je Stelle 1,
  // wo ein privater Kommentar steht) gilt der Fund des Such-Texts, also genau
  // der Treffer, den die Bereichssuche gezeigt hat. Gesperrte Zeichen in seinem
  // Bereich bleiben stehen, siehe mitGesperrten.
  const gesperrt = opts.gesperrt || null;
  const sortiert = [...new Set(offsets)].sort((a, b) => a - b);
  const gefunden = fundstellen(gesperrt ? opts.suchText : text, regex);
  let neu = '';
  let gelesenBis = 0;
  for (const offset of sortiert) {
    const fund = gefunden.get(offset);
    if (fund === undefined || offset < gelesenBis) return { ok: false, grund: 'offsetUngueltig' };
    neu += text.slice(gelesenBis, offset);
    const ersatz = jeOffset ? jeOffset.get(offset) : ersetzungFuer(fund, opts);
    const ende = offset + fund.length;
    neu += gesperrt ? mitGesperrten(text, offset, ende, ersatz, gesperrt) : ersatz;
    gelesenBis = ende;
  }
  neu += text.slice(gelesenBis);
  return { ok: true, text: neu, anzahl: sortiert.length };
}

// Der Ersatz für den Bereich [von, bis), in dem gesperrte Zeichen (privater
// Kommentar) stehen bleiben: Was vor dem ersten freien Zeichen steht, bleibt
// vor dem Ersatz, alles übrige Gesperrte folgt ihm. Ein Treffer, der über einen
// Kommentar hinwegreicht, ersetzt so nur den Text, den die Suche gezeigt hat;
// der Kommentar bleibt Zeichen für Zeichen erhalten und rückt an den Ersatz.
// Ein Treffer ganz im Kommentar ändert nichts. Treffer ohne Länge kommen nicht
// vor, `fundstellen` übergeht sie.
function mitGesperrten(text, von, bis, ersatz, gesperrt) {
  let vor = '';
  let nach = '';
  let freiGesehen = false;
  for (let i = von; i < bis; i++) {
    if (!gesperrt[i]) freiGesehen = true;
    else if (freiGesehen) nach += text[i];
    else vor += text[i];
  }
  if (!freiGesehen) return vor;
  return vor + ersatz + nach;
}

// Die Zuordnung Offset -> Ersetzungs-Text, oder false bei einem Auftrag, der
// sich nicht eindeutig lesen lässt: ungleiche Längen, ein Nicht-Text, derselbe
// Offset mit zwei verschiedenen Texten. Wie beim Offset ohne Fund gilt: melden
// statt raten. Derselbe Offset mit demselben Text ist dagegen eindeutig und
// wird wie bisher zusammengefasst.
function textJeOffset(offsets, ersetzungen) {
  if (!Array.isArray(offsets) || !Array.isArray(ersetzungen)) return false;
  if (ersetzungen.length !== offsets.length) return false;
  const jeOffset = new Map();
  for (let i = 0; i < offsets.length; i++) {
    if (typeof ersetzungen[i] !== 'string') return false;
    const bekannt = jeOffset.get(offsets[i]);
    if (bekannt !== undefined && bekannt !== ersetzungen[i]) return false;
    jeOffset.set(offsets[i], ersetzungen[i]);
  }
  return jeOffset;
}

/**
 * Such-Text und Sperr-Stellen für `wendeErsetzungenAn` (4T-003046): gesperrt ist
 * jede Stelle, die das Leeren der privaten Kommentare betrifft. Gemeinsam für
 * Platte (area-replace.js) und Puffer (search-ersetzen.js), damit beide Wege
 * dieselben Stellen schützen.
 *
 * @param {string} roh Der Text, in dem ersetzt wird.
 * @param {string} leer Derselbe Text mit geleerten Kommentaren, Füllzeichen
 *   `\u0000` (comments-geleert.js).
 * @returns {{suchText?: string, gesperrt?: Uint8Array}} Ohne Kommentar leer.
 *   Weicht die Länge ab, was der Kern ausschließt, ist alles gesperrt.
 */
function kommentarSchutzAus(roh, leer) {
  if (typeof roh !== 'string' || leer === roh) return {};
  const gesperrt = new Uint8Array(roh.length);
  if (typeof leer !== 'string' || leer.length !== roh.length) {
    gesperrt.fill(1);
    return { suchText: roh, gesperrt };
  }
  for (let i = 0; i < roh.length; i++) if (leer.charCodeAt(i) === 0) gesperrt[i] = 1;
  return { suchText: leer.split('\u0000').join(' '), gesperrt };
}

module.exports = {
  baueSuchAusdruck,
  fundstellen,
  ersetzungFuer,
  kommentarSchutzAus,
  wendeErsetzungenAn,
};
