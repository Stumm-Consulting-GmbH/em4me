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
 * Der Ausdruck des Laufs für die Auswertung an einer Fundstelle (4T-003138):
 * derselbe Ausdruck mit den Schaltern `y` (Treffer genau an der gesetzten
 * Stelle) und `d` (Lage jeder Gruppe).
 */
function ausdruckAmOrt(regex) {
  let f = regex.flags;
  if (!f.includes('y')) f += 'y';
  if (!f.includes('d')) f += 'd';
  return new RegExp(regex.source, f);
}

/**
 * Die Ersetzung eines einzelnen Fundes im Regex-Modus: der Ersetzungs-Text mit
 * ausgewerteten Rückverweisen (Entscheidung E6 des Epics 3E-000169).
 *
 * **4T-003138 (Story 4S-000891, AK11): eigene Auswertung am Treffer des ganzen
 * Textes.** Vorher wertete `String.replace` den Ersetzungs-Text am
 * herausgelösten Fund aus. Zwei Fehler folgten daraus. Erstens trug der Fund
 * an der Stelle eines privaten Kommentars die Füll-Leerzeichen des Such-Texts,
 * und jeder Rückverweis über diese Stelle schrieb sie in die Datei. Zweitens
 * passte ein Ausdruck mit Blick nach vorn oder hinten, mit Wortgrenze am Rand
 * oder mit Zeilenanker am herausgelösten Fund nicht mehr; die Stelle blieb
 * unverändert und zählte als ersetzt.
 *
 * Jetzt kommt der Treffer aus dem Lauf des Ausdrucks am ganzen Such-Text
 * (`ausdruckAmOrt`), und der Wert des Treffers und jeder Gruppe ist ihr Text
 * ohne die gesperrten Stellen (`sichtbar`). Die Auswertung folgt der Regel der
 * Sprache (GetSubstitution): `$$`, `$&`, `$n` und `$nn` mit dem Rückfall der
 * zweistelligen Nummer auf die einstellige, `$<name>` nur bei benannten
 * Gruppen; eine Gruppe ohne Anteil am Treffer und ein unbekannter Name setzen
 * Leertext ein, eine Nummer über der Zahl der Gruppen bleibt wörtlich stehen.
 * Die Prüffälle in ersetzen-kern.test.js vergleichen jede Form mit
 * `String.replace` am ganzen Text. Eine Abweichung bleibt (Entscheidung E5):
 * Die Rückverweise auf den Text vor und hinter dem Treffer setzen Leertext ein,
 * wie schon bei der Auswertung am herausgelösten Fund; der echte Text wäre der
 * Rest der Datei.
 *
 * @param {RegExpExecArray} treffer Treffer mit `indices` (Schalter `d`).
 * @param {string} ersetzung Ersetzungs-Text des Auftrags.
 * @param {(von: number, bis: number) => string} sichtbar Text eines Bereichs
 *   ohne gesperrte Stellen.
 * @returns {string}
 */
function ersetzungFuer(treffer, ersetzung, sichtbar) {
  const lage = treffer.indices;
  const namen = lage.groups;
  const gruppen = treffer.length - 1;
  const wert = (bereich) => (bereich ? sichtbar(bereich[0], bereich[1]) : '');
  const ziffer = (z) => z !== undefined && z >= '0' && z <= '9';
  let aus = '';
  let i = 0;
  while (i < ersetzung.length) {
    const d = ersetzung[i + 1];
    if (ersetzung[i] !== '$' || d === undefined) {
      aus += ersetzung[i];
      i += 1;
    } else if (d === '$') {
      aus += '$';
      i += 2;
    } else if (d === '&') {
      aus += wert(lage[0]);
      i += 2;
    } else if (d === '`' || d === "'") {
      i += 2;
    } else if (ziffer(d)) {
      let stellen = ziffer(ersetzung[i + 2]) ? 2 : 1;
      let nummer = Number(ersetzung.slice(i + 1, i + 1 + stellen));
      if (stellen === 2 && nummer > gruppen) {
        stellen = 1;
        nummer = Number(d);
      }
      if (nummer >= 1 && nummer <= gruppen) {
        aus += wert(lage[nummer]);
        i += 1 + stellen;
      } else {
        // Wörtlich: Die Ziffern folgen als gewöhnliche Zeichen.
        aus += '$';
        i += 1;
      }
    } else if (d === '<' && namen && ersetzung.indexOf('>', i + 2) >= 0) {
      const zu = ersetzung.indexOf('>', i + 2);
      aus += wert(namen[ersetzung.slice(i + 2, zu)]);
      i = zu + 1;
    } else {
      aus += '$';
      i += 1;
    }
  }
  return aus;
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
  const suchText = gesperrt ? opts.suchText : text;
  const sortiert = [...new Set(offsets)].sort((a, b) => a - b);
  const gefunden = fundstellen(suchText, regex);
  // 4T-003138: Der Text eines Bereichs, wie die Suche ihn gezeigt hat, also
  // ohne die gesperrten Stellen. Ihn setzt ein Rückverweis ein.
  const sichtbar = (von, bis) => {
    if (!gesperrt) return text.slice(von, bis);
    let aus = '';
    for (let i = von; i < bis; i++) if (!gesperrt[i]) aus += text[i];
    return aus;
  };
  let amOrt = null;
  let neu = '';
  let gelesenBis = 0;
  for (const offset of sortiert) {
    const fund = gefunden.get(offset);
    if (fund === undefined || offset < gelesenBis) return { ok: false, grund: 'offsetUngueltig' };
    neu += text.slice(gelesenBis, offset);
    let ersatz;
    if (jeOffset) {
      ersatz = jeOffset.get(offset);
    } else if (!opts.regexModus) {
      ersatz = String(opts.ersetzung);
    } else {
      // Derselbe Ausdruck noch einmal, genau an der Fundstelle und am ganzen
      // Such-Text: Das liefert denselben Fund wie der Suchlauf, mit dem Text
      // davor und dahinter für Blick und Anker, und die Lage jeder Gruppe.
      // Nur an den ausgewählten Stellen, damit der Suchlauf nicht langsamer wird.
      amOrt = amOrt || ausdruckAmOrt(regex);
      amOrt.lastIndex = offset;
      const treffer = amOrt.exec(suchText);
      if (!treffer || treffer[0].length !== fund.length) {
        return { ok: false, grund: 'offsetUngueltig' };
      }
      ersatz = ersetzungFuer(treffer, String(opts.ersetzung), sichtbar);
    }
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
 * 4T-003138: Dazu kommen die Zeilenumbrüche, die in einem Kommentar liegen
 * (`umbrueche`, aus `kommentarSperre` in comments-geleert.js). Das Leeren lässt
 * sie stehen, im Such-Text bleiben sie Zeilenumbrüche; ohne die Sperre fiele
 * ein solcher Umbruch aus einem Kommentar, über den ein Treffer reicht, und ein
 * Muster für Leerraum schriebe in den Kommentar.
 *
 * @param {string} roh Der Text, in dem ersetzt wird.
 * @param {string} leer Derselbe Text mit geleerten Kommentaren, Füllzeichen
 *   `\u0000` (comments-geleert.js).
 * @param {number[]} [umbrueche] Stellen der Zeilenumbrüche in Kommentaren.
 * @returns {{suchText?: string, gesperrt?: Uint8Array}} Ohne Kommentar leer.
 *   Weicht die Länge ab, was der Kern ausschließt, ist alles gesperrt.
 */
function kommentarSchutzAus(roh, leer, umbrueche) {
  if (typeof roh !== 'string' || leer === roh) return {};
  const gesperrt = new Uint8Array(roh.length);
  if (typeof leer !== 'string' || leer.length !== roh.length) {
    gesperrt.fill(1);
    return { suchText: roh, gesperrt };
  }
  for (let i = 0; i < roh.length; i++) if (leer.charCodeAt(i) === 0) gesperrt[i] = 1;
  if (Array.isArray(umbrueche)) {
    for (const i of umbrueche) if (Number.isInteger(i) && i >= 0 && i < roh.length) gesperrt[i] = 1;
  }
  return { suchText: leer.split('\u0000').join(' '), gesperrt };
}

/**
 * 4T-003207: Der Ersatz für die Treffer der Dokument-Suche (search.js), am
 * ganzen Text geprüft und gebildet. Vorher wurde der Ausdruck auf den
 * herausgelösten Fund allein angewandt: Ein Blick nach vorn oder hinten und
 * eine Wortgrenze am Rand sahen dort den Nachbartext nicht, die Prüfung
 * scheiterte, und «Alle ersetzen» brach still ganz ab; `\d*` setzte den
 * Ersatz doppelt ein. Jetzt läuft derselbe Ausdruck genau ab dem Beginn jedes
 * Treffers (`ausdruckAmOrt`), und die Rückverweise wertet `ersetzungFuer` am
 * Treffer im ganzen Text aus, wie beim Ersetzen im Bereich.
 *
 * @param {string} text Ganzer Dokumenttext, unverändert seit der Suche.
 * @param {Array<{from: number, to: number}>} treffer Treffer der Suche.
 * @param {RegExp} regex Der Ausdruck der Suche.
 * @param {string} ersetzung Ersetzungs-Text.
 * @param {boolean} regexModus Ohne Ausdrucks-Deutung gilt der Text wörtlich.
 * @returns {Array<{from: number, to: number, insert: string}>|null} Die
 *   Änderungen in umgekehrter Reihenfolge (eine Transaktion), oder null, sobald
 *   an einer Stelle kein vollständiger Treffer mehr steht (Text geändert).
 */
function ersetzungenAmOrt(text, treffer, regex, ersetzung, regexModus) {
  const amOrt = ausdruckAmOrt(regex);
  const sichtbar = (von, bis) => text.slice(von, bis);
  const changes = [];
  for (const { from, to } of treffer) {
    amOrt.lastIndex = from;
    const m = amOrt.exec(text);
    if (!m || m.index !== from || from + m[0].length !== to) return null;
    const insert = regexModus ? ersetzungFuer(m, ersetzung, sichtbar) : ersetzung;
    changes.push({ from, to, insert });
  }
  return changes.reverse();
}

module.exports = {
  baueSuchAusdruck,
  fundstellen,
  ersetzungFuer,
  ersetzungenAmOrt,
  kommentarSchutzAus,
  wendeErsetzungenAn,
};
