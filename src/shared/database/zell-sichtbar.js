// 4T-003206 (Bündel 3E-000494): Der sichtbare Text einer Zelle des
// Datensatz-Blocks, ohne ihre privaten Kommentare.
//
// **Warum eine eigene Stelle.** Die Tabellen-Anzeige des Dokuments verbirgt
// private Kommentare in einer Zelle (`zelle()` in `comments-block.js`); Maske,
// Liste, Abfrage und Dashboard lasen dagegen den Rohtext und zeigten den
// Kommentar oder meldeten einen Typ-Fehler. Alle diese Wege fragen seither hier
// und bekommen dieselbe Antwort. Gespeichert bleibt der Rohtext samt Kommentar;
// sichtbar und ausgewertet wird allein der Rest.
//
// **Nur für den Datensatz-Block.** In einer Karteikarte steht der Wert im
// Kopf-Block (Frontmatter), und dort ist `%%` gewöhnlicher Text. Wer eine
// Karteikarte liest, fragt dieses Modul nicht.
//
// **Code bleibt Code.** Ob ein Marker in Code liegt, beantwortet die
// angemeldete Code-Frage des Scanners (`comments.js`). Fehlt sie, gilt die
// sichere Seite des Scanners: ab dem ersten Marker in einem Text mit
// Code-Zeichen ist alles privat, es wird also eher mehr verborgen, nie weniger.
//
// Prozess-neutral, ein Blatt-Modul ohne Electron und ohne DOM.
'use strict';

const {
  findPercentCommentRanges,
  stripPercentComments,
} = require('../markdown/plugins/comments.js');
const { zellWert } = require('./record-values.js');

function alsText(text) {
  return String(text == null ? '' : text);
}

function bereicheVon(text) {
  return text.includes('%%') ? findPercentCommentRanges(text) : [];
}

/**
 * Trägt der Zell-Text einen privaten Kommentar?
 *
 * @param {string} text Zell-Text, wie er in der Datei steht.
 * @returns {boolean}
 */
function hatKommentar(text) {
  return bereicheVon(alsText(text)).length > 0;
}

/**
 * Der sichtbare Text einer Zelle. Ein Text ohne Kommentar kommt unverändert
 * zurück, ohne Beschneiden. Mit Kommentar entfallen die Zeilen, die erst durch
 * das Entfernen leer geworden sind, und der Rand wird beschnitten.
 *
 * @param {string} text Zell-Text, wie er in der Datei steht.
 * @returns {string}
 */
function sichtbarerZellText(text) {
  const roh = alsText(text);
  if (bereicheVon(roh).length === 0) return roh;
  const ohne = stripPercentComments(roh).split('\n');
  const vorher = roh.split('\n');
  // `stripPercentComments` behält die Zeilenumbrüche; die Zeilen beider Fassungen
  // entsprechen sich deshalb eins zu eins.
  const zeilen = ohne.filter((zeile, i) => zeile.trim() !== '' || vorher[i].trim() === '');
  return zeilen.join('\n').trim();
}

/**
 * Wert und Befund einer Zelle, ausgelegt am sichtbaren Text.
 *
 * @param {string} typ Typ der Spalte.
 * @param {string} text Zell-Text, wie er in der Datei steht.
 * @returns {{value: *, error: string|null, sichtbar: string}}
 */
function zellWertSichtbar(typ, text) {
  const sichtbar = sichtbarerZellText(text);
  const { value, error } = zellWert(typ, sichtbar);
  return { value, error, sichtbar };
}

/**
 * Der Zell-Text eines Wahrheitswerts nach dem Umschalten des Häkchens. Ohne
 * Kommentar `x` oder leer; mit Kommentar bleiben die Kommentare erhalten und
 * stehen hinter dem neuen Wert.
 *
 * @param {string} text Bisheriger Zell-Text.
 * @param {boolean} an Ist das Häkchen gesetzt?
 * @returns {string}
 */
function umgeschalteterHaken(text, an) {
  const roh = alsText(text);
  const bereiche = bereicheVon(roh);
  if (bereiche.length === 0) return an ? 'x' : '';
  const kommentare = bereiche.map((b) => roh.slice(b.from, b.to));
  return [an ? 'x' : '', ...kommentare].filter(Boolean).join(' ');
}

/**
 * Die Zell-Texte, wie Bedingungen und Prüfregeln sie sehen: im Datensatz-Block
 * ohne private Kommentare, in einer Karteikarte unverändert. Maske, Liste und
 * Schreib-Schnittstelle rechnen damit am selben Text wie die Anzeige; sonst
 * zeigte die Maske eine Regel als erfüllt, die das Speichern verletzt sieht
 * (Zweitblick Runde 2 des Bündels 3E-000494). Ein Eintrag, der kein Text ist,
 * bleibt, wie er ist.
 *
 * @param {Array<string|undefined>} texte Zell-Texte in Feld-Reihenfolge.
 * @param {boolean} kommentare Gelten private Kommentare (Datensatz-Block)?
 * @returns {Array<string|undefined>}
 */
function regelTexte(texte, kommentare) {
  if (!kommentare) return texte;
  return texte.map((text) => (typeof text === 'string' ? sichtbarerZellText(text) : text));
}

module.exports = {
  hatKommentar,
  sichtbarerZellText,
  zellWertSichtbar,
  umgeschalteterHaken,
  regelTexte,
};
