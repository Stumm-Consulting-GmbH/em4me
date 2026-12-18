// 4T-002769 (Epic 3E-000269, Entwurf A4 und A5): die zwei Eingriffe des
// Paket-Ausgebens am Steckbrief, dem Behälter `db-database`.
//
// Zuständigkeit in einem Satz: aus dem Text eines Steckbriefs die Zuordnung
// der Anmeldenamen entfernen (A4) und Kennung und Stand des Pakets lesen und
// schreiben (A5), jeweils punktgenau und ohne den Dateikopf neu zu
// serialisieren. Vorbild ist `schreibeHochwasserstand` in `record-write.js`;
// dessen Zeilen-Helfer werden geladen, nicht kopiert.
//
// **Warum zeilenweise.** `writeFrontmatter` ersetzt bei einer Änderung
// innerhalb eines Behälters den ganzen Behälter und verliert dabei Kommentare,
// Anführungszeichen und Fluss-Schreibweisen des Autors (Schritt 0, Punkt 5).
// Steht der Behälter selbst in Fluss-Schreibweise in einer Zeile, gibt es
// keinen Angriffspunkt; dann wird abgewiesen, statt umzuformatieren.
//
// **Selbst-Prüfung, fail-closed**, wie in `paket-tabelle-ohne-daten.js`: Nach
// dem Eingriff wird der Dateikopf neu gelesen und mit der beabsichtigten
// Änderung verglichen; weicht er ab, kommt `selbstpruefung` statt eines Textes.
//
// Prozessneutral: kein Datei-Zugriff, kein Electron, kein DOM.
'use strict';

const { extractFrontmatter } = require('../markdown/frontmatter.js');
const { DB_DATABASE_KEY, datenbankMarken } = require('./behaelter.js');
const {
  behaelterMuster,
  behaelterBlock,
  einrueckung,
  ohneWagen,
  zeilenBis,
} = require('./record-write.js');
const { ohneBom, istObjekt, tiefGleich } = require('./paket-tabelle-ohne-daten.js');

// Die Namen der Zuordnung und des Unter-Behälters, an genau dieser Stelle.
const USERS_KEY = 'users';
const PAKET_KEY = 'package';
const PAKET_ID_KEY = 'id';
const PAKET_REVISION_KEY = 'revision';

// Die Form einer Kennung, wie `crypto.randomUUID()` sie liefert: Version 4,
// Kleinbuchstaben.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Der Fehler-Katalog ist geschlossen; Fehler kommen als `{ ok: false, code,
// error }` und nie als Wurf. Der Text ist Entwickler-Text.
const FEHLER = Object.freeze({
  eingabe: 'Kennung oder Stand des Pakets haben nicht die verlangte Form.',
  kopfUnlesbar: 'Der Dateikopf ist nicht lesbar.',
  keinSteckbrief: 'Die Datei trägt die Marke des Steckbriefs nicht.',
  behaelterZeile: 'Die Zeile des Steckbrief-Behälters ist nicht auffindbar.',
  behaelterInline: 'Der Behälter steht in einer Zeile und nicht als Block.',
  selbstpruefung: 'Das Ergebnis weicht von der beabsichtigten Änderung ab.',
});

function fehler(code) {
  return { ok: false, code, error: FEHLER[code] };
}

function hat(objekt, schluessel) {
  return istObjekt(objekt) && Object.prototype.hasOwnProperty.call(objekt, schluessel);
}

function istKennung(wert) {
  return typeof wert === 'string' && UUID_RE.test(wert);
}

function istStand(wert) {
  return Number.isSafeInteger(wert) && wert >= 1;
}

// Trägt die Zeile nach dem Doppelpunkt einen Wert (und nicht nur einen
// Kommentar)? Dann steht dort eine Fluss-Schreibweise oder ein Einzelwert.
function traegtWert(rest) {
  const wert = rest.trim();
  return wert !== '' && !wert.startsWith('#');
}

// Liest den Steckbrief und findet die Zeile seines Behälters.
function steckbriefLage(inhalt) {
  const { bom, rest: text } = ohneBom(inhalt);
  const kopf = extractFrontmatter(text);
  if (kopf.raw !== null && kopf.parseError) return { code: 'kopfUnlesbar' };
  if (kopf.raw === null || !datenbankMarken(kopf.data).includes('database'))
    return { code: 'keinSteckbrief' };
  const zeilen = text.split('\n');
  const kopfEnde = zeilenBis(text, kopf.endOffset);
  const muster = behaelterMuster(DB_DATABASE_KEY);
  const behaelter = zeilen.findIndex((z, i) => i < kopfEnde && muster.test(ohneWagen(z)));
  return {
    bom,
    text,
    daten: kopf.data,
    zeilen,
    kopfEnde,
    behaelter,
    inline: behaelter >= 0 && traegtWert(ohneWagen(zeilen[behaelter]).match(muster)[1]),
  };
}

// Die Zeile einer Angabe auf der unmittelbaren Ebene eines Blocks.
function angabeZeile(zeilen, kandidaten, tiefe, schluessel) {
  const muster = new RegExp(`^[ \\t]*${schluessel}[ \\t]*:(.*)$`);
  const treffer = kandidaten.find(
    (i) => einrueckung(zeilen[i]).length === tiefe && muster.test(ohneWagen(zeilen[i])),
  );
  return treffer === undefined ? -1 : treffer;
}

// Die Zeilen, die unter der Angabe in Zeile `start` tiefer eingerückt folgen,
// bis zur nächsten nicht-leeren Zeile auf gleicher oder geringerer Tiefe.
// Leerzeilen am Ende gehören nicht dazu.
function unterZeilen(zeilen, start, tiefe, kopfEnde) {
  const gehoert = [];
  for (let i = start + 1; i < kopfEnde; i++) {
    if (ohneWagen(zeilen[i]).trim() === '') continue;
    if (einrueckung(zeilen[i]).length <= tiefe) break;
    gehoert.push(i);
  }
  return gehoert;
}

function pruefeErgebnis(ergebnis, erwartet) {
  const nachher = extractFrontmatter(ergebnis);
  return !nachher.parseError && tiefGleich(nachher.data, erwartet);
}

/**
 * Der Steckbrief ohne die Zuordnung der Anmeldenamen (A4).
 *
 * @param {string} inhalt Der Text des Steckbriefs.
 * @returns {{ok: true, text: string, entfernt: boolean}|{ok: false, code:
 *   string, error: string}}
 */
function steckbriefOhneZuordnung(inhalt) {
  const lage = steckbriefLage(inhalt);
  if (lage.code) return fehler(lage.code);
  const container = lage.daten[DB_DATABASE_KEY];
  if (!hat(container, USERS_KEY)) return { ok: true, text: String(inhalt), entfernt: false };
  if (lage.behaelter < 0) return fehler('behaelterZeile');
  if (lage.inline) return fehler('behaelterInline');

  const { zeilen, kopfEnde } = lage;
  const block = behaelterBlock(zeilen, lage.behaelter, kopfEnde);
  const start = angabeZeile(zeilen, block.zeilen, block.tiefe, USERS_KEY);
  if (start < 0) return fehler('selbstpruefung');
  const unter = unterZeilen(zeilen, start, block.tiefe, kopfEnde);
  const ende = unter.length > 0 ? unter[unter.length - 1] : start;
  const ergebnis = zeilen
    .slice(0, start)
    .concat(zeilen.slice(ende + 1))
    .join('\n');

  const erwartet = JSON.parse(JSON.stringify(lage.daten));
  delete erwartet[DB_DATABASE_KEY][USERS_KEY];
  if (!pruefeErgebnis(ergebnis, erwartet)) return fehler('selbstpruefung');
  return { ok: true, text: lage.bom + ergebnis, entfernt: true };
}

/**
 * Kennung und Stand des Pakets aus dem Steckbrief (A5). Was nicht der Form
 * entspricht, wird null.
 *
 * @param {string} inhalt Der Text des Steckbriefs.
 * @returns {{id: string|null, revision: number|null}}
 */
function lesePaketAngaben(inhalt) {
  const { rest } = ohneBom(inhalt);
  const kopf = extractFrontmatter(rest);
  const container = istObjekt(kopf.data) ? kopf.data[DB_DATABASE_KEY] : null;
  const paket = istObjekt(container) ? container[PAKET_KEY] : null;
  if (!istObjekt(paket)) return { id: null, revision: null };
  return {
    id: istKennung(paket[PAKET_ID_KEY]) ? paket[PAKET_ID_KEY] : null,
    revision: istStand(paket[PAKET_REVISION_KEY]) ? paket[PAKET_REVISION_KEY] : null,
  };
}

// Ersetzt den Wert einer Angaben-Zeile; ein Kommentar am Zeilenende bleibt.
function ersetzeWert(zeile, schluessel, wert) {
  const roh = ohneWagen(zeile);
  const wagen = zeile.endsWith('\r') ? '\r' : '';
  const treffer = roh.match(new RegExp(`^([ \\t]*)${schluessel}([ \\t]*):([ \\t]*)(.*)$`));
  const kommentar = treffer[4].match(/[ \t]+#.*$/);
  const abstand = treffer[3] || ' ';
  return `${treffer[1]}${schluessel}${treffer[2]}:${abstand}${wert}${kommentar ? kommentar[0] : ''}${wagen}`;
}

/**
 * Schreibt Kennung und Stand des Pakets punktgenau in den Steckbrief (A5).
 *
 * @param {string} inhalt Der Text des Steckbriefs.
 * @param {{id: string, revision: number}} angaben
 * @returns {{ok: true, text: string, angelegt: boolean}|{ok: false, code:
 *   string, error: string}} `angelegt` sagt, ob der Unter-Behälter neu ist.
 */
function schreibePaketAngaben(inhalt, angaben) {
  const id = angaben && angaben.id;
  const revision = angaben && angaben.revision;
  if (!istKennung(id) || !istStand(revision)) return fehler('eingabe');
  const lage = steckbriefLage(inhalt);
  if (lage.code) return fehler(lage.code);
  if (lage.behaelter < 0) return fehler('behaelterZeile');
  if (lage.inline) return fehler('behaelterInline');

  const { zeilen, kopfEnde } = lage;
  const wagen = lage.text.includes('\r\n') ? '\r' : '';
  const block = behaelterBlock(zeilen, lage.behaelter, kopfEnde);
  const einheit = block.einrueckung;
  const paketZeile = angabeZeile(zeilen, block.zeilen, block.tiefe, PAKET_KEY);
  const neu = zeilen.slice();
  let angelegt = false;

  if (paketZeile < 0) {
    const hinter = block.zeilen.length > 0 ? block.zeilen[block.zeilen.length - 1] : lage.behaelter;
    neu.splice(
      hinter + 1,
      0,
      `${einheit}${PAKET_KEY}:${wagen}`,
      `${einheit}${einheit}${PAKET_ID_KEY}: ${id}${wagen}`,
      `${einheit}${einheit}${PAKET_REVISION_KEY}: ${revision}${wagen}`,
    );
    angelegt = true;
  } else {
    const muster = new RegExp(`^[ \\t]*${PAKET_KEY}[ \\t]*:(.*)$`);
    if (traegtWert(ohneWagen(zeilen[paketZeile]).match(muster)[1]))
      return fehler('behaelterInline');
    const unter = unterZeilen(zeilen, paketZeile, block.tiefe, kopfEnde);
    const tiefen = unter.map((i) => einrueckung(zeilen[i]).length);
    const tiefe = tiefen.length > 0 ? Math.min(...tiefen) : null;
    const erste = unter.find((i) => einrueckung(zeilen[i]).length === tiefe);
    const kind = erste === undefined ? `${einheit}${einheit}` : einrueckung(zeilen[erste]);
    const fehlend = [];
    for (const [schluessel, wert] of [
      [PAKET_ID_KEY, id],
      [PAKET_REVISION_KEY, revision],
    ]) {
      const zeile = tiefe === null ? -1 : angabeZeile(zeilen, unter, tiefe, schluessel);
      if (zeile >= 0) neu[zeile] = ersetzeWert(zeilen[zeile], schluessel, wert);
      else fehlend.push(`${kind}${schluessel}: ${wert}${wagen}`);
    }
    const hinter = unter.length > 0 ? unter[unter.length - 1] : paketZeile;
    neu.splice(hinter + 1, 0, ...fehlend);
  }
  const ergebnis = neu.join('\n');

  const erwartet = JSON.parse(JSON.stringify(lage.daten));
  if (!istObjekt(erwartet[DB_DATABASE_KEY])) erwartet[DB_DATABASE_KEY] = {};
  const vorher = erwartet[DB_DATABASE_KEY][PAKET_KEY];
  erwartet[DB_DATABASE_KEY][PAKET_KEY] = {
    ...(istObjekt(vorher) ? vorher : {}),
    [PAKET_ID_KEY]: id,
    [PAKET_REVISION_KEY]: revision,
  };
  if (!pruefeErgebnis(ergebnis, erwartet)) return fehler('selbstpruefung');
  return { ok: true, text: lage.bom + ergebnis, angelegt };
}

module.exports = {
  USERS_KEY,
  PAKET_KEY,
  PAKET_ID_KEY,
  PAKET_REVISION_KEY,
  FEHLER,
  FEHLER_CODES: Object.freeze(Object.keys(FEHLER)),
  steckbriefOhneZuordnung,
  lesePaketAngaben,
  schreibePaketAngaben,
  // 4T-002771 (E2): Das Einlesen entfernt die Rollen nach derselben
  // Zeilen-Regel und nimmt die Helfer von hier statt einer Kopie.
  steckbriefLage,
  angabeZeile,
  unterZeilen,
  pruefeErgebnis,
};
