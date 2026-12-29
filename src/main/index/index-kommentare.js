// 4T-002863 (Epic 3E-000449): Private Kommentare im Such-Index.
//
// **Was hier geschieht.** Der Index liest den Rumpf eines Dokuments ohne seine
// privaten Kommentare ein, seit 4T-003046 (Story 4S-000127, AK10) in jedem
// Arbeitsmodus, auch bei abgeschalteter Erweiterung «Private Kommentare». Treffer, Ausschnitte, Schlagworte, Verweise, Aufgaben und
// Erinnerungen entstehen damit aus dem Text, den die Anzeige zeigt; was nur in
// einem Kommentar steht, zählt nicht (Entscheidung des Auftraggebers zu
// Punkt 87, Option A, Story 4S-001260).
//
// **Eine Quelle für die Erkennung.** Bereinigt wird mit derselben Funktion wie
// in der Anzeige (`textOhneKommentare`, portable-fences.js) und mit ihrem
// Zerleger (markdown.js). Erst das Laden des Zerlegers meldet im Haupt-Prozess
// die Code-Frage an; ohne sie gälte die sichere Seite, und alles nach dem
// ersten Marker fiele aus dem Index. Geladen wird er erst beim ersten Dokument
// mit Marker, damit ein Bereich ohne Kommentare nichts dafür zahlt. Der
// Preload lädt ihn zwar ebenfalls (auch über extensions/extension-loader.js),
// das ist aber die Anzeige-Seite mit eigener Instanz; im Haupt-Prozess lädt
// ihn sonst nur der Export mit Inhaltsverzeichnis (portable-fences.js), ebenso
// erst bei Bedarf.
//
// **Der Zustand wird eingeschleust**, wie beim Schalter des Datensatz-Bestands
// (index-schalter.js): gesetzt beim Start (ipc/index-views.js) und bei jedem
// Umlegen der Erweiterungen (ipc/settings-verteilung.js). Er bestimmt nur noch
// die Regeln der Sonder-Blöcke; ob Kommentare entfallen, hängt seit
// 4T-003046 nicht mehr an ihm. Seit 4T-003267 bildet der Index mit demselben
// Zerleger die Sprungziele der Überschriften (index-anker.js). Einige
// Erweiterungen ändern sie (shared/markdown/anker-erweiterungen.js); das Umlegen
// einer davon baut den Index neu auf, das der übrigen nicht (`regelSchluessel`).
//
// **Der Kopf-Block bleibt roh**, wie in der Anzeige (`fm.body`): Ein `%%` in
// einem Eigenschafts-Wert ist dort Text.
'use strict';

const { textOhneKommentare } = require('../../shared/markdown/portable-fences.js');
const {
  textMitGeleertenKommentaren: geleertKern,
  kommentarSperre: sperreKern,
  zellTextMitGeleertenKommentaren,
} = require('../../shared/markdown/plugins/comments-geleert.js');
const { stripPercentComments } = require('../../shared/markdown/plugins/comments.js');
const { ANKER_NEUTRAL } = require('../../shared/markdown/anker-erweiterungen.js');

const ankerNeutral = new Set(ANKER_NEUTRAL);

let deaktiviert = new Set();
let zerlegerModul = null;
// Zählt jedes Setzen der Erweiterungen; auch andere Erweiterungen ändern die
// Zerlegung. Gemerkte Ergebnisse (teil-kommentare.js) gelten nur zum selben Stand.
let regelZaehler = 0;

/** Stand der gesetzten Erweiterungen, für gemerkte Ergebnisse. */
function regelStand() {
  return regelZaehler;
}

/**
 * Die abgeschalteten Erweiterungen, die den Anker einer Überschrift ändern
 * können, als Text; über Programmstarts hinweg vergleichbar (anders als
 * `regelStand`). Er steht als `ankerRegel` am Index und in seiner Ablage
 * (4T-003267). Ausgelassen wird nur, was als neutral geführt ist; eine
 * unbekannte Kennung zählt mit.
 *
 * @returns {string}
 */
function regelSchluessel() {
  return [...deaktiviert]
    .filter((id) => !ankerNeutral.has(id))
    .sort()
    .join(',');
}

/**
 * Liest der Index ohne private Kommentare?
 *
 * 4T-003046 (Story 4S-000127, AK10): immer, in jedem Arbeitsmodus. Die
 * Abfrage bleibt, weil der Speicher des Index die Regel als `ohneKommentare`
 * führt (lifecycle.js) und einen Speicher nach der früheren Regel des
 * Aus-Zustands (false) beim Laden verwirft (cache.js).
 *
 * @returns {boolean} true.
 */
function kommentareAusblenden() {
  return true;
}

/**
 * Setzt die wirksam abgeschalteten Erweiterungen. Sie bestimmen die Regeln
 * der Sonder-Blöcke; die Erweiterung «Private Kommentare» spielt seit
 * 4T-003046 keine Rolle mehr.
 *
 * @param {Iterable<string>} effektivDeaktiviert Wirksam abgeschaltete Erweiterungen.
 */
function setzeKommentarRegel(effektivDeaktiviert) {
  deaktiviert = new Set(effektivDeaktiviert || []);
  regelZaehler++;
  if (zerlegerModul) zerlegerModul.configureExtensions([...deaktiviert]);
}

/**
 * Der Zerleger der Anzeige nach dem gesetzten Stand, geladen beim ersten Bedarf.
 *
 * @returns {object} markdown-it-Instanz.
 */
function zerleger() {
  if (!zerlegerModul) {
    zerlegerModul = require('../../shared/markdown/markdown.js');
    zerlegerModul.configureExtensions([...deaktiviert]);
  }
  return zerlegerModul.md;
}

/**
 * Ein Text ohne private Kommentare; zeilentreu.
 *
 * @param {string} text Rumpf eines Dokuments.
 * @returns {string}
 */
function textOhnePrivateKommentare(text) {
  if (!text.includes('%%')) return text;
  return textOhneKommentare(text, deaktiviert, zerleger());
}

/**
 * Die Zeilen eines Dokuments, der Rumpf ab `rumpfAb` ohne private Kommentare.
 * Die Zahl der Zeilen bleibt gleich (Fundstellen sind Zeilennummern); ohne
 * Änderung kommt dasselbe Feld zurück.
 *
 * Bei einem Teil eines geteilten Dokuments steht die Bereinigung schon fest,
 * weil sie am zusammengesetzten Dokument erfolgt (teil-kommentare.js); sie
 * kommt dann als `rumpfZeilen` herein und ersetzt den Rumpf.
 *
 * @param {string[]} zeilen Rohe Zeilen.
 * @param {number} rumpfAb Index der ersten Zeile nach dem Kopf-Block.
 * @param {string[]|null} [rumpfZeilen] Bereinigte Rumpf-Zeilen eines Teils.
 * @returns {string[]}
 */
function zeilenOhneKommentare(zeilen, rumpfAb, rumpfZeilen) {
  if (Array.isArray(rumpfZeilen)) return zeilen.slice(0, rumpfAb).concat(rumpfZeilen);
  const rumpf = zeilen.slice(rumpfAb).join('\n');
  const sauber = textOhnePrivateKommentare(rumpf);
  if (sauber === rumpf) return zeilen;
  return zeilen.slice(0, rumpfAb).concat(sauber.split('\n'));
}

/**
 * Ein Text, in dem jedes Zeichen eines privaten Kommentars durch ein Füllzeichen
 * ersetzt ist, ohne Angabe ein Leerzeichen; Länge und Zeilenenden bleiben
 * (4T-003046, Story 4S-000127, AK10). Für Bereichssuche und «Ersetzen im
 * Bereich» auf der Platte (area-search.js, area-replace.js).
 *
 * Der Kern liegt seit Runde 2 der Reviews zu 4T-003046 prozess-neutral in
 * `shared/markdown/plugins/comments-geleert.js`, weil der Puffer-Weg des
 * Anzeige-Prozesses denselben Schutz braucht; Regel und Grenzen stehen dort.
 * Hier kommt die bereinigte Fassung aus dem Zerleger und den Erweiterungen
 * dieses Moduls, wie im Index.
 *
 * @param {string} text Inhalt einer Datei.
 * @param {string} [fueller] Ein Zeichen, Vorgabe Leerzeichen.
 * @returns {string} Gleich langer Text; ohne Marker derselbe.
 */
function textMitGeleertenKommentaren(text, fueller = ' ') {
  return geleertKern(text, fueller, (rumpf) => textOhneKommentare(rumpf, deaktiviert, zerleger()));
}

/**
 * Der Text mit geleerten Kommentaren (Füllzeichen `\u0000`) und die Stellen
 * der Zeilenumbrüche, die in einem privaten Kommentar liegen (4T-003138, Story
 * 4S-000891, AK11). Für den Schutz in «Ersetzen im Bereich» auf der Platte
 * (area-replace.js); Regel und Grenzen stehen beim Kern in
 * `shared/markdown/plugins/comments-geleert.js`. Die bereinigte Fassung kommt
 * wie bei `textMitGeleertenKommentaren` aus dem Zerleger dieses Moduls.
 *
 * @param {string} text Inhalt einer Datei.
 * @returns {{leer: string, umbrueche: number[]}}
 */
function kommentarSperre(text) {
  return sperreKern(text, (rumpf) => textOhneKommentare(rumpf, deaktiviert, zerleger()));
}

/**
 * Der Feld-Wert eines Datensatzes in Tabellen-Form, jedes Zeichen eines
 * privaten Kommentars durch ein Leerzeichen ersetzt; die Länge bleibt
 * (4T-003136, Story 4S-001095). Für den Such-Vorrat der Datensatz-Treffer
 * (area/area-search-records.js).
 *
 * Es gilt die Regel der Zelle wie in der Anzeige (`zelle()` in
 * comments-block.js): Fließtext-Regel, der Kommentar reicht nie über den Wert
 * hinaus. Der Zerleger wird zuerst sichergestellt, weil erst sein Laden die
 * Code-Frage anmeldet; ohne sie entfiele bei einem Code-Stück im Wert alles ab
 * dem ersten Marker. Ein Wert ohne Marker lädt ihn nicht.
 *
 * @param {string} text Feld-Wert.
 * @returns {string} Gleich langer Text; ohne Marker derselbe.
 */
function feldTextMitGeleertenKommentaren(text) {
  if (typeof text !== 'string' || !text.includes('%%')) return text;
  zerleger();
  return zellTextMitGeleertenKommentaren(text, ' ');
}

/**
 * Der Feld-Wert eines Datensatzes in Tabellen-Form ohne seine privaten
 * Kommentare, wie die Anzeige der Tabelle ihn zeigt (4T-003136). Für die
 * Anzeige-Form der Treffer-Zeile: ein Etikett, das nicht durchsucht wird und
 * deshalb keine Stellen halten muss.
 *
 * @param {string} text Feld-Wert.
 * @returns {string}
 */
function feldTextOhneKommentare(text) {
  if (typeof text !== 'string' || !text.includes('%%')) return text;
  zerleger();
  return stripPercentComments(text);
}

/**
 * 4T-003206 (Bündel 3E-000494): Stellt sicher, dass die Code-Frage des Scanners
 * der privaten Kommentare angemeldet ist, bevor ein Feld-Wert mit `%%` am
 * sichtbaren Text ausgelegt wird (`zell-sichtbar.js`). Der Zerleger meldet sie
 * beim ersten Laden an; ohne ihn gälte die sichere Seite des Scanners, und ein
 * Marker in Code verbürge den Rest des Werts.
 *
 * @param {string} [text] Ist er angegeben und ohne `%%`, geschieht nichts.
 */
function stelleCodeFrageSicher(text) {
  if (typeof text === 'string' && !text.includes('%%')) return;
  zerleger();
}

module.exports = {
  feldTextMitGeleertenKommentaren,
  feldTextOhneKommentare,
  kommentareAusblenden,
  kommentarSperre,
  regelSchluessel,
  regelStand,
  setzeKommentarRegel,
  stelleCodeFrageSicher,
  textMitGeleertenKommentaren,
  textOhnePrivateKommentare,
  zeilenOhneKommentare,
  // 4T-003195: derselbe, erst bei Bedarf geladene Zerleger für die Anker der
  // Einbettung (embed.js), mit den hier gesetzten Erweiterungen.
  zerleger,
};
