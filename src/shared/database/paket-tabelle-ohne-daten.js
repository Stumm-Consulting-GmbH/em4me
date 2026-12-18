// 4T-002769 (Epic 3E-000269, Entwurf A3): die Kopf-Datei einer Tabelle ohne
// ihre Daten, für das Paket einer Datenbank.
//
// Zuständigkeit in einem Satz: aus dem Text einer Kopf-Datei den
// Datensatz-Block, die Teil-Zeile `doc-part` und die Angabe `lastId` entfernen
// und sonst kein Zeichen ändern. Geändert wird allein die Fassung im Paket, nie
// die Datei des Erstellers; dieses Modul kennt keine Datei.
//
// **Zeilenweise, nie neu serialisiert.** Ein Auslegen und Neu-Schreiben des
// Dateikopfs formatierte Kommentare, Anführungszeichen und Abstände des
// Autors um (Schritt 0, Punkt 5). Der Block wird über die Grenzen aus
// `kopfRumpf` entfernt, die Angabe `lastId` nach der Block-Regel von
// `schreibeHochwasserstand`, die Teil-Zeile als die eine Zeile ihres
// Schlüssels. `writePartLine(text, null)` ist dafür nicht verwendbar: Sie
// schreibt den Dateikopf über `writeFrontmatter` neu und glättet dabei
// Abstände vor Werten und Kommentaren (Probe vom 2026-11-21).
//
// **Selbst-Prüfung, fail-closed.** Nach dem Eingriff wird der Dateikopf des
// Ergebnisses neu gelesen: Genau die beabsichtigten Angaben fehlen, alles
// andere ist tief gleich, und der Datensatz-Block ist weg. Stimmt das nicht,
// kommt `selbstpruefung` statt eines Textes; ein Paket mit Daten, die nicht
// mitreisen sollten, wäre der teurere Ausgang.
//
// Prozessneutral: kein Datei-Zugriff, kein Electron, kein DOM.
'use strict';

const { extractFrontmatter } = require('../markdown/frontmatter.js');
const { PART_FRONTMATTER_KEY } = require('../document-parts.js');
const { DB_TABLE_KEY, datenbankMarken } = require('./behaelter.js');
const { datensatzRumpf, kopfRumpf } = require('./record-segment.js');
const {
  LAST_ID,
  LAST_ID_RE,
  behaelterMuster,
  behaelterBlock,
  einrueckung,
  ohneWagen,
  zeilenBis,
} = require('./record-write.js');

const BOM = '\uFEFF';

// Der Fehler-Katalog ist geschlossen; Fehler kommen als `{ ok: false, code,
// error }` und nie als Wurf. Der Text ist Entwickler-Text.
const FEHLER = Object.freeze({
  kopfUnlesbar: 'Der Dateikopf ist nicht lesbar.',
  keineTabelle: 'Die Datei trägt die Marke der Tabelle nicht.',
  behaelterZeile: 'Die Zeile des Definitions-Behälters ist nicht auffindbar.',
  behaelterInline: 'Der Definitions-Behälter steht in einer Zeile und nicht als Block.',
  selbstpruefung: 'Das Ergebnis weicht von der beabsichtigten Änderung ab.',
});

function fehler(code) {
  return { ok: false, code, error: FEHLER[code] };
}

// Trennt ein führendes BOM ab; es kommt am Ende unverändert zurück.
function ohneBom(text) {
  const s = String(text == null ? '' : text);
  return s.startsWith(BOM) ? { bom: BOM, rest: s.slice(BOM.length) } : { bom: '', rest: s };
}

function istObjekt(wert) {
  return wert !== null && typeof wert === 'object' && !Array.isArray(wert);
}

// Tiefer Vergleich gelesener Kopf-Daten (nur JSON-Werte), unabhängig von der
// Reihenfolge der Schlüssel.
function tiefGleich(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((wert, i) => tiefGleich(wert, b[i]));
  }
  if (!istObjekt(a) || !istObjekt(b)) return false;
  const schluessel = Object.keys(a);
  if (schluessel.length !== Object.keys(b).length) return false;
  return schluessel.every(
    (k) => Object.prototype.hasOwnProperty.call(b, k) && tiefGleich(a[k], b[k]),
  );
}

// Ist diese Zeile eine Leerzeile (auch mit Wagenrücklauf)?
function leer(zeile) {
  return ohneWagen(zeile).trim() === '';
}

// Die Zeile der Angabe `lastId` auf der unmittelbaren Ebene von `db-table`,
// oder ein Fehler-Code. -1, wenn die Daten keine tragen.
function lastIdZeile(zeilen, kopfEnde, daten) {
  const behaelterDaten = daten[DB_TABLE_KEY];
  if (!istObjekt(behaelterDaten) || !Object.prototype.hasOwnProperty.call(behaelterDaten, LAST_ID))
    return { zeile: -1 };
  const muster = behaelterMuster(DB_TABLE_KEY);
  const behaelter = zeilen.findIndex((z, i) => i < kopfEnde && muster.test(ohneWagen(z)));
  if (behaelter < 0) return { code: 'behaelterZeile' };
  const rest = ohneWagen(zeilen[behaelter]).match(muster)[1].trim();
  if (rest !== '' && !rest.startsWith('#')) return { code: 'behaelterInline' };
  const block = behaelterBlock(zeilen, behaelter, kopfEnde);
  const treffer = block.zeilen.find(
    (i) => einrueckung(zeilen[i]).length === block.tiefe && LAST_ID_RE.test(ohneWagen(zeilen[i])),
  );
  // Nicht gefunden (etwa in Anführungszeichen geschrieben): Die Selbst-Prüfung
  // weist das Ergebnis ab, weil die Angabe dann stehen bliebe.
  return { zeile: treffer === undefined ? -1 : treffer };
}

// Die Teil-Zeile ist ein Schlüssel der obersten Ebene: Spalte 0, innerhalb
// des Dateikopfs. -1, wenn keine dasteht.
function teilZeile(zeilen, kopfEnde, daten) {
  if (daten[PART_FRONTMATTER_KEY] === undefined) return -1;
  const muster = behaelterMuster(PART_FRONTMATTER_KEY);
  return zeilen.findIndex((z, i) => i > 0 && i < kopfEnde && muster.test(ohneWagen(z)));
}

// Entfernt den Datensatz-Block samt beider Zaun-Zeilen. Liefert die neuen
// Zeilen oder null, wenn kein Block dasteht.
function ohneBlock(zeilen, endeteMitUmbruch) {
  const grenzen = kopfRumpf(zeilen);
  if (!grenzen) return null;
  const von = grenzen.von - 1;
  // Ohne schließende Zaun-Zeile reicht der Block bis zum Ende der Datei.
  const nach = grenzen.bis < zeilen.length ? grenzen.bis + 1 : zeilen.length;
  const davor = zeilen.slice(0, von);
  const danach = zeilen.slice(nach);
  if (danach.every(leer)) {
    // Der Block stand am Ende: Die Datei endet danach so, wie sie vorher
    // endete, ohne zusätzliche Leerzeilen.
    while (davor.length > 0 && leer(davor[davor.length - 1])) davor.pop();
    if (endeteMitUmbruch) davor.push('');
    else if (davor.length > 0) davor[davor.length - 1] = ohneWagen(davor[davor.length - 1]);
    return davor;
  }
  // An der Naht fällt eine von zwei Leerzeilen weg.
  if (davor.length > 0 && leer(davor[davor.length - 1]) && leer(danach[0])) danach.shift();
  return davor.concat(danach);
}

/**
 * Die Kopf-Datei einer Tabelle ohne Daten (A3): ohne Datensatz-Block, ohne
 * Teil-Zeile und ohne die Angabe `lastId`.
 *
 * @param {string} inhalt Der Text der Kopf-Datei.
 * @returns {{ok: true, text: string, entfernt: {block: boolean, teilZeile:
 *   boolean, lastId: boolean}}|{ok: false, code: string, error: string}}
 */
function kopfDateiOhneDaten(inhalt) {
  const { bom, rest: text } = ohneBom(inhalt);
  const kopf = extractFrontmatter(text);
  if (kopf.raw !== null && kopf.parseError) return fehler('kopfUnlesbar');
  if (kopf.raw === null || !datenbankMarken(kopf.data).includes('table'))
    return fehler('keineTabelle');

  const zeilen = text.split('\n');
  const kopfEnde = zeilenBis(text, kopf.endOffset);
  const lastId = lastIdZeile(zeilen, kopfEnde, kopf.data);
  if (lastId.code) return fehler(lastId.code);
  const teil = teilZeile(zeilen, kopfEnde, kopf.data);

  // Zuerst der Block im Rumpf, dann die Zeilen im Dateikopf; der Kopf steht
  // vor dem Block, seine Zeilen-Nummern verschieben sich dadurch nicht.
  const endeteMitUmbruch = text.endsWith('\n');
  let neu = ohneBlock(zeilen, endeteMitUmbruch);
  const block = neu !== null;
  if (!block) neu = zeilen;
  const weg = new Set([lastId.zeile, teil].filter((i) => i >= 0));
  neu = neu.filter((_, i) => !weg.has(i));
  const ergebnis = neu.join('\n');

  const erwartet = JSON.parse(JSON.stringify(kopf.data));
  if (istObjekt(erwartet[DB_TABLE_KEY])) delete erwartet[DB_TABLE_KEY][LAST_ID];
  delete erwartet[PART_FRONTMATTER_KEY];
  const nachher = extractFrontmatter(ergebnis);
  if (
    nachher.parseError ||
    !tiefGleich(nachher.data, erwartet) ||
    datensatzRumpf(ergebnis) !== null
  )
    return fehler('selbstpruefung');

  return {
    ok: true,
    text: bom + ergebnis,
    entfernt: { block, teilZeile: teil >= 0, lastId: lastId.zeile >= 0 },
  };
}

module.exports = {
  FEHLER,
  FEHLER_CODES: Object.freeze(Object.keys(FEHLER)),
  kopfDateiOhneDaten,
  // Für die Eingriffe am Steckbrief (`paket-steckbrief.js`).
  ohneBom,
  istObjekt,
  tiefGleich,
};
