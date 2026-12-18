// 4T-002771 (Epic 3E-000269, Entwurf E2): die Texte des ersten Schritts beim
// Einlesen eines Pakets.
//
// Zuständigkeit in einem Satz: aus den Texten des Pakets die Fassungen bilden,
// die der erste Schritt des Einlesens anlegt, also den Steckbrief ohne Rollen,
// die Kopf-Datei einer Tabelle ohne Datensätze und die Karteikarte ohne
// Kennung. Die Rollen setzt der dritte Schritt, die Datensätze und Kennungen
// der zweite über die geprüfte Schreib-Schnittstelle.
//
// **Zeilenweise am Text, nie über Lesen und Neuschreiben**, nach dem Muster von
// `beleg-platzhalter.js` und `paket-steckbrief.js`: Ein Auslegen und
// Neu-Schreiben des Dateikopfs formatierte Kommentare, Anführungszeichen und
// Abstände des Autors um. Die Zeilen-Helfer werden geladen, nicht kopiert.
//
// **Selbstprüfung, fail-closed:** Nach jedem Eingriff wird das Ergebnis mit dem
// vorhandenen Leser neu gelesen und mit der beabsichtigten Änderung verglichen;
// weicht es ab, kommt `selbstpruefung` statt eines Textes. Ein Text, der mehr
// oder weniger änderte als beabsichtigt, wäre im Bereich des Empfängers der
// teurere Ausgang.
//
// **Die geteilte Tabelle wird ungeteilt angelegt** (E2, letzter Punkt): Folge-
// Segmente legt der erste Schritt nicht an, weil die Schnittstelle die
// Datensätze im zweiten Schritt nach ihrer eigenen Schwelle verteilt. Die
// Kopf-Datei verliert deshalb ihre Teil-Zeile `doc-part`, und ihr Datensatz-
// Block, dessen schließender Zaun im letzten Segment stand, bekommt ihn in der
// Kopf-Datei zurück. Sonst stünde im Bereich eine Kopf-Datei, die auf fehlende
// Segmente verweist und deren Block bis zum Datei-Ende offen bleibt.
//
// **Schritte aus dem Paket** (4T-002773, E2): An jeden Schema-Schritt einer
// gelieferten Tabelle kommen die Kennung des Pakets und seine Nummer in dessen
// Zählung, zeilenweise wie die Herkunft der Felder. Für den Empfänger ist jeder
// gelieferte Schritt einer des Pakets; trägt er schon Angaben eines anderen
// Pakets, werden sie ersetzt.
//
// Prozessneutral: kein Datei-Zugriff, kein Electron, kein DOM. Wirft nie bei
// Daten; Fehler kommen als `{ ok: false, code, error }`.
'use strict';

const { extractFrontmatter } = require('../markdown/frontmatter.js');
const { zaunOeffnung } = require('../markdown/fence-level.js');
const { PART_FRONTMATTER_KEY } = require('../document-parts.js');
const {
  DB_DATABASE_KEY,
  DB_RECORD_KEY,
  DB_TABLE_KEY,
  datenbankMarken,
} = require('../database/behaelter.js');
const {
  DB_FIELDS_KEY,
  DB_ORIGIN_KEY,
  DB_ORIGIN_PACKAGE,
} = require('../database/table-definition.js');
const {
  DB_SCHEMA_STEPS_KEY,
  SCHRITT_PAKET_KEY,
  SCHRITT_PAKET_NR_KEY,
  leseSchemaSchritte,
} = require('../database/schema-schritte.js');
const { datensatzRumpf, kopfRumpf } = require('../database/record-segment.js');
const {
  behaelterBlock,
  behaelterMuster,
  einrueckung,
  ohneWagen,
  zeilenBis,
} = require('../database/record-write.js');
const { ohneBom, istObjekt, tiefGleich } = require('../database/paket-tabelle-ohne-daten.js');
const {
  steckbriefLage,
  angabeZeile,
  unterZeilen,
  pruefeErgebnis,
} = require('../database/paket-steckbrief.js');
const {
  FREMDE_MARKEN,
  KARTEIKARTEN_ARTEN,
  karteikartenArt,
  karteikartenKennung,
} = require('../database/karteikarte.js');

// Die beiden Angaben der Rollen im Steckbrief, an genau dieser Stelle.
const ROLLEN_KEY = 'roles';
const VORGABE_ROLLE_KEY = 'defaultRole';
const ROLLEN_ANGABEN = Object.freeze([ROLLEN_KEY, VORGABE_ROLLE_KEY]);

// Ein Pfad-Paar im selben Ordner für die Selbstprüfung der Karteikarte: Die
// Art einer Karteikarte hängt an ihrem Ort, und dieser Baustein kennt keinen.
const PRUEF_KARTE = 'pruefung/karte.md';
const PRUEF_TABELLE = 'pruefung/tabelle.md';

// Der Fehler-Katalog ist geschlossen. Der Text ist Entwickler-Text.
const FEHLER = Object.freeze({
  kopfUnlesbar: 'Der Dateikopf ist nicht lesbar.',
  keinSteckbrief: 'Die Datei trägt die Marke des Steckbriefs nicht.',
  keineTabelle: 'Die Datei trägt die Marke der Tabelle nicht.',
  keineKarteikarte: 'Die Datei trägt die Marke einer anderen Datenbank-Datei.',
  behaelterZeile: 'Die Zeile des Behälters ist nicht auffindbar.',
  behaelterInline: 'Der Behälter steht in einer Zeile und nicht als Block.',
  selbstpruefung: 'Das Ergebnis weicht von der beabsichtigten Änderung ab.',
  herkunftNichtSetzbar:
    'Ein Feld-Eintrag der Tabelle steht nicht in Block-Form; die Angabe zur Herkunft ist nicht setzbar.',
  schritteNichtSetzbar:
    'Die Schema-Schritte der Tabelle stehen nicht in Block-Form; die Angaben des Pakets sind nicht setzbar.',
});

function fehler(code) {
  return { ok: false, code, error: FEHLER[code] };
}

function hat(objekt, schluessel) {
  return istObjekt(objekt) && Object.prototype.hasOwnProperty.call(objekt, schluessel);
}

function leer(zeile) {
  return ohneWagen(zeile).trim() === '';
}

// Der Text ohne die Zeilen der Menge; alles andere bleibt Zeichen für Zeichen.
function ohneZeilen(zeilen, weg) {
  return zeilen.filter((_, i) => !weg.has(i)).join('\n');
}

// Die Zeile einer Angabe der obersten Ebene im Dateikopf samt ihren tiefer
// eingerückten Folge-Zeilen; leer, wenn keine dasteht.
function obersteAngabe(zeilen, kopfEnde, schluessel) {
  const muster = behaelterMuster(schluessel);
  const start = zeilen.findIndex((z, i) => i > 0 && i < kopfEnde && muster.test(ohneWagen(z)));
  if (start < 0) return [];
  return [start, ...unterZeilen(zeilen, start, 0, kopfEnde)];
}

/**
 * Der Steckbrief ohne die Angaben der Rollen, `roles` und `defaultRole`, samt
 * ihren tiefer eingerückten Folge-Zeilen (E2).
 *
 * @param {string} inhalt Der Text des Steckbriefs aus dem Paket.
 * @returns {{ok: true, text: string, entfernt: string[]}|{ok: false, code:
 *   string, error: string}} `entfernt` nennt die entfernten Angaben.
 */
function steckbriefOhneRollen(inhalt) {
  const lage = steckbriefLage(inhalt);
  if (lage.code) return fehler(lage.code);
  const container = lage.daten[DB_DATABASE_KEY];
  const vorhanden = ROLLEN_ANGABEN.filter((schluessel) => hat(container, schluessel));
  if (vorhanden.length === 0) return { ok: true, text: String(inhalt), entfernt: [] };
  if (lage.behaelter < 0) return fehler('behaelterZeile');
  if (lage.inline) return fehler('behaelterInline');

  const { zeilen, kopfEnde } = lage;
  const block = behaelterBlock(zeilen, lage.behaelter, kopfEnde);
  const weg = new Set();
  for (const schluessel of vorhanden) {
    const start = angabeZeile(zeilen, block.zeilen, block.tiefe, schluessel);
    if (start < 0) return fehler('selbstpruefung');
    weg.add(start);
    for (const i of unterZeilen(zeilen, start, block.tiefe, kopfEnde)) weg.add(i);
  }
  const ergebnis = ohneZeilen(zeilen, weg);

  const erwartet = JSON.parse(JSON.stringify(lage.daten));
  for (const schluessel of vorhanden) delete erwartet[DB_DATABASE_KEY][schluessel];
  if (!pruefeErgebnis(ergebnis, erwartet)) return fehler('selbstpruefung');
  return { ok: true, text: lage.bom + ergebnis, entfernt: vorhanden };
}

// 4T-002772 (E3): Die Strich-Zeile eines Feld-Eintrags in Block-Form, also
// `- name: x`; die Fluss-Form `- {name: x}` und ein Eintrag ohne Angabe auf der
// Strich-Zeile passen nicht.
const STRICH_RE = /^([ \t]*)-( +)([A-Za-z_][\w-]*[ \t]*:(?:[ \t].*)?)$/;
const STRICH_ANFANG_RE = /^[ \t]*-(?:[ \t]|$)/;

// Die Felder ohne ihre Angabe zur Herkunft, für den Vergleich der
// Selbstprüfung.
function ohneHerkunft(daten) {
  const kopie = JSON.parse(JSON.stringify(istObjekt(daten) ? daten : {}));
  const behaelter = kopie[DB_TABLE_KEY];
  const felder = istObjekt(behaelter) ? behaelter[DB_FIELDS_KEY] : null;
  if (Array.isArray(felder)) for (const f of felder) if (istObjekt(f)) delete f[DB_ORIGIN_KEY];
  return kopie;
}

function rohFelder(daten) {
  const behaelter = istObjekt(daten) ? daten[DB_TABLE_KEY] : null;
  const felder = istObjekt(behaelter) ? behaelter[DB_FIELDS_KEY] : null;
  return Array.isArray(felder) ? felder : [];
}

// Setzt Angaben in einem Listen-Eintrag in Block-Form: eine vorhandene Zeile
// der Angabe auf der Ebene des Eintrags bekommt den Wert, sonst steht eine neue
// Zeile unmittelbar hinter der Strich-Zeile. `angaben` ist eine Liste von Paaren
// aus Schlüssel und fertig geschriebenem Wert. Liefert false, wenn der Eintrag
// nicht in Block-Form steht. 4T-002773 (E2): verallgemeinert aus dem Setzen der
// Herkunft, für die beiden Angaben eines Schritts aus dem Paket.
function setzeImEintrag(zeilen, strich, ende, neu, angaben) {
  const treffer = ohneWagen(zeilen[strich]).match(STRICH_RE);
  if (!treffer) return false;
  const wagen = zeilen[strich].endsWith('\r') ? '\r' : '';
  const tiefe = treffer[1].length + 1 + treffer[2].length;
  let kopfZeile = zeilen[strich];
  const anhang = [];
  for (const [schluessel, wert] of angaben) {
    const angabe = new RegExp(`^${schluessel}[ \\t]*:`);
    if (angabe.test(treffer[3])) {
      kopfZeile = `${treffer[1]}-${treffer[2]}${schluessel}: ${wert}${wagen}`;
      continue;
    }
    let gefunden = false;
    for (let i = strich + 1; i < ende && !gefunden; i++) {
      const zeile = ohneWagen(zeilen[i]);
      if (einrueckung(zeile).length === tiefe && angabe.test(zeile.trim())) {
        const w = zeilen[i].endsWith('\r') ? '\r' : '';
        neu.set(i, `${' '.repeat(tiefe)}${schluessel}: ${wert}${w}`);
        gefunden = true;
      }
    }
    if (!gefunden) anhang.push(`${' '.repeat(tiefe)}${schluessel}: ${wert}${wagen}`);
  }
  neu.set(strich, [kopfZeile, ...anhang].join('\n'));
  return true;
}

// Die Strich-Zeilen der Einträge einer Liste im Behälter `db-table` und das Ende
// der Liste; null, wenn die Liste nicht als Block mit Einträgen dasteht.
function listenEintraege(zeilen, kopfEnde, schluessel) {
  const muster = behaelterMuster(DB_TABLE_KEY);
  const behaelter = zeilen.findIndex((z, i) => i < kopfEnde && muster.test(ohneWagen(z)));
  if (behaelter < 0) return null;
  const block = behaelterBlock(zeilen, behaelter, kopfEnde);
  const start = angabeZeile(zeilen, block.zeilen, block.tiefe, schluessel);
  if (start < 0) return null;
  const unter = unterZeilen(zeilen, start, block.tiefe, kopfEnde);
  const striche = unter.filter((i) => STRICH_ANFANG_RE.test(ohneWagen(zeilen[i])));
  if (striche.length === 0) return null;
  const tiefe = Math.min(...striche.map((i) => einrueckung(zeilen[i]).length));
  const eintraege = striche.filter((i) => einrueckung(zeilen[i]).length === tiefe);
  return { eintraege, ende: unter[unter.length - 1] + 1 };
}

// Setzt in jedem Eintrag einer Liste die Angaben, die `angabenFuer(k)` für den
// k-ten Eintrag nennt; liefert den Text oder null, wenn die Liste oder ein
// Eintrag nicht in Block-Form steht.
function setzeInListe(zeilen, kopfEnde, schluessel, angabenFuer) {
  const liste = listenEintraege(zeilen, kopfEnde, schluessel);
  if (liste === null) return null;
  const { eintraege, ende } = liste;
  const neu = new Map();
  for (let k = 0; k < eintraege.length; k++) {
    const bis = k + 1 < eintraege.length ? eintraege[k + 1] : ende;
    if (!setzeImEintrag(zeilen, eintraege[k], bis, neu, angabenFuer(k))) return null;
  }
  return zeilen.map((z, i) => (neu.has(i) ? neu.get(i) : z)).join('\n');
}

/**
 * Die Definition einer Tabelle mit der Angabe `origin: package` an jedem
 * Feld-Eintrag (4T-002772, E3), in beiden Ablage-Formen: am Kopf der
 * Tabellen-Datei und an der Definitions-Datei der Kartei-Form. Für den neuen
 * Empfänger stammt jedes Feld aus dem Paket, auch eines, das die Angabe schon
 * trägt.
 *
 * @param {string} inhalt Der Text der Datei mit dem Behälter `db-table`.
 * @returns {{ok: true, text: string, gesetzt: number}|{ok: false, code:
 *   string, error: string}} `gesetzt` zählt die Feld-Einträge.
 */
function definitionMitHerkunft(inhalt) {
  const { bom, rest: text } = ohneBom(inhalt);
  const kopf = extractFrontmatter(text);
  if (kopf.raw !== null && kopf.parseError) return fehler('kopfUnlesbar');
  if (kopf.raw === null || !datenbankMarken(kopf.data).includes('table'))
    return fehler('keineTabelle');
  const felder = rohFelder(kopf.data);
  if (felder.length === 0) return { ok: true, text: String(inhalt), gesetzt: 0 };

  const zeilen = text.split('\n');
  const kopfEnde = zeilenBis(text, kopf.endOffset);
  const ergebnis = setzeInListe(zeilen, kopfEnde, DB_FIELDS_KEY, () => [
    [DB_ORIGIN_KEY, DB_ORIGIN_PACKAGE],
  ]);
  if (ergebnis === null) return fehler('herkunftNichtSetzbar');

  // Selbstprüfung: Jeder Feld-Eintrag trägt die Angabe, und ohne sie ist der
  // Dateikopf tief gleich dem vorher. Ein Eintrag außerhalb der erkannten
  // Strich-Zeilen fiele hier auf.
  const nachher = extractFrontmatter(ergebnis);
  const nachherFelder = nachher.parseError ? [] : rohFelder(nachher.data);
  if (
    nachher.parseError ||
    nachherFelder.length !== felder.length ||
    !nachherFelder.every((f) => istObjekt(f) && f[DB_ORIGIN_KEY] === DB_ORIGIN_PACKAGE) ||
    !tiefGleich(ohneHerkunft(nachher.data), ohneHerkunft(kopf.data))
  )
    return fehler('selbstpruefung');
  return { ok: true, text: bom + ergebnis, gesetzt: felder.length };
}

// Die Schema-Schritte eines Dateikopfs, roh; leer ohne Liste.
function rohSchritte(daten) {
  const behaelter = istObjekt(daten) ? daten[DB_TABLE_KEY] : null;
  const schritte = istObjekt(behaelter) ? behaelter[DB_SCHEMA_STEPS_KEY] : null;
  return Array.isArray(schritte) ? schritte : [];
}

// Der Dateikopf ohne die beiden Angaben des Pakets an den Schritten, für den
// Vergleich der Selbstprüfung.
function ohneSchrittAngaben(daten) {
  const kopie = JSON.parse(JSON.stringify(istObjekt(daten) ? daten : {}));
  for (const s of rohSchritte(kopie))
    if (istObjekt(s)) {
      delete s[SCHRITT_PAKET_KEY];
      delete s[SCHRITT_PAKET_NR_KEY];
    }
  return kopie;
}

/**
 * 4T-002773 (E2): Die Definition einer Tabelle mit Kennung des Pakets und
 * Nummer in seiner Zählung an jedem Schema-Schritt, in beiden Ablage-Formen.
 * Die Nummer ist die Stelle des Schritts in der gelieferten Liste. Ein Anlegen
 * ist keine Änderung der Definition und bekommt keinen Definitions-Beleg.
 *
 * @param {string} inhalt Der Text der Datei mit dem Behälter `db-table`.
 * @param {string} kennung Die Kennung des Pakets, wie am Anker-Beleg.
 * @returns {{ok: true, text: string, gesetzt: number}|{ok: false, code:
 *   string, error: string}} `gesetzt` zählt die Schritte.
 */
function definitionMitSchritten(inhalt, kennung) {
  const { bom, rest: text } = ohneBom(inhalt);
  const kopf = extractFrontmatter(text);
  if (kopf.raw !== null && kopf.parseError) return fehler('kopfUnlesbar');
  if (kopf.raw === null || !datenbankMarken(kopf.data).includes('table'))
    return fehler('keineTabelle');
  const behaelter = istObjekt(kopf.data[DB_TABLE_KEY]) ? kopf.data[DB_TABLE_KEY] : {};
  const roh = behaelter[DB_SCHEMA_STEPS_KEY];
  if (roh === undefined || roh === null || (Array.isArray(roh) && roh.length === 0))
    return { ok: true, text: String(inhalt), gesetzt: 0 };
  if (!Array.isArray(roh) || typeof kennung !== 'string' || kennung.trim() === '')
    return fehler('schritteNichtSetzbar');

  const zeilen = text.split('\n');
  const kopfEnde = zeilenBis(text, kopf.endOffset);
  const wert = JSON.stringify(kennung);
  const ergebnis = setzeInListe(zeilen, kopfEnde, DB_SCHEMA_STEPS_KEY, (k) => [
    [SCHRITT_PAKET_KEY, wert],
    [SCHRITT_PAKET_NR_KEY, String(k + 1)],
  ]);
  if (ergebnis === null) return fehler('schritteNichtSetzbar');

  // Selbstprüfung: Jeder Schritt trägt beide Angaben mit seiner Stelle, ohne sie
  // ist der Dateikopf tief gleich dem vorher, und eine brauchbare Liste bleibt
  // brauchbar mit demselben Stand.
  const nachher = extractFrontmatter(ergebnis);
  const schritte = nachher.parseError ? [] : rohSchritte(nachher.data);
  const stand = (daten) => leseSchemaSchritte(daten[DB_TABLE_KEY]).stand;
  if (
    nachher.parseError ||
    schritte.length !== roh.length ||
    !schritte.every(
      (s, i) =>
        istObjekt(s) && s[SCHRITT_PAKET_KEY] === kennung && s[SCHRITT_PAKET_NR_KEY] === i + 1,
    ) ||
    !tiefGleich(ohneSchrittAngaben(nachher.data), ohneSchrittAngaben(kopf.data)) ||
    (stand(kopf.data) !== null && stand(nachher.data) !== stand(kopf.data))
  )
    return fehler('selbstpruefung');
  return { ok: true, text: bom + ergebnis, gesetzt: roh.length };
}

// Der schließende Zaun zur öffnenden Zeile: dasselbe Zeichen in derselben
// Länge und Einrückung.
function schliessenderZaun(oeffnendeZeile) {
  const oeffnung = zaunOeffnung(oeffnendeZeile);
  return `${einrueckung(oeffnendeZeile)}${oeffnung.zeichen.repeat(oeffnung.laenge)}`;
}

/**
 * Die Kopf-Datei einer Tabelle ohne ihre Datensätze (E2). Die Zeilen im
 * Datensatz-Block werden entfernt, seine Zaun-Zeilen und alles Übrige bleiben.
 * Bei einer geteilten Tabelle entfällt zusätzlich die Teil-Zeile, und der Block
 * wird in der Kopf-Datei geschlossen (Kopf dieses Moduls).
 *
 * @param {string} inhalt Der Text der Kopf-Datei aus dem Paket.
 * @returns {{ok: true, text: string, entfernt: {zeilen: number, teilZeile:
 *   boolean, zaunErgaenzt: boolean}}|{ok: false, code: string, error: string}}
 */
function tabelleOhneDatensaetze(inhalt) {
  const { bom, rest: text } = ohneBom(inhalt);
  const kopf = extractFrontmatter(text);
  if (kopf.raw !== null && kopf.parseError) return fehler('kopfUnlesbar');
  if (kopf.raw === null || !datenbankMarken(kopf.data).includes('table'))
    return fehler('keineTabelle');

  const zeilen = text.split('\n');
  const kopfEnde = zeilenBis(text, kopf.endOffset);
  const teil = hat(kopf.data, PART_FRONTMATTER_KEY)
    ? obersteAngabe(zeilen, kopfEnde, PART_FRONTMATTER_KEY)
    : [];
  if (hat(kopf.data, PART_FRONTMATTER_KEY) && teil.length === 0) return fehler('selbstpruefung');

  const grenzen = kopfRumpf(zeilen);
  const weg = new Set(teil);
  let zaunErgaenzt = false;
  let neu;
  if (grenzen === null) {
    neu = ohneZeilen(zeilen, weg);
  } else {
    // Ohne schließende Zaun-Zeile reicht der Block bis zum Datei-Ende; dann
    // folgt hinter dem leeren Block der Zaun aus der öffnenden Zeile.
    const offen = grenzen.bis >= zeilen.length;
    let datenEnde = grenzen.bis;
    if (offen) while (datenEnde > grenzen.von && leer(zeilen[datenEnde - 1])) datenEnde--;
    for (let i = grenzen.von; i < datenEnde; i++) weg.add(i);
    if (offen) {
      const wagen = text.includes('\r\n') ? '\r' : '';
      const davor = zeilen.slice(0, datenEnde).filter((_, i) => !weg.has(i));
      const danach = zeilen.slice(datenEnde);
      // Das Ende der Datei bleibt, wie es war: Leerzeilen hinter dem Block
      // stehen hinter dem neuen Zaun.
      neu = davor.concat(`${schliessenderZaun(zeilen[grenzen.von - 1])}${wagen}`, danach);
      if (danach.length === 0) neu[neu.length - 1] = ohneWagen(neu[neu.length - 1]);
      neu = neu.join('\n');
      zaunErgaenzt = true;
    } else {
      neu = ohneZeilen(zeilen, weg);
    }
  }

  const erwartet = JSON.parse(JSON.stringify(kopf.data));
  delete erwartet[PART_FRONTMATTER_KEY];
  const nachher = extractFrontmatter(neu);
  const nachherZeilen = neu.split('\n');
  const blockDa = grenzen === null || kopfRumpf(nachherZeilen) !== null;
  const geschlossen = grenzen === null || kopfRumpf(nachherZeilen).bis < nachherZeilen.length;
  if (
    nachher.parseError ||
    !tiefGleich(nachher.data, erwartet) ||
    datensatzRumpf(neu) !== null ||
    !blockDa ||
    !geschlossen
  )
    return fehler('selbstpruefung');

  const entfernteDaten = [...weg].filter((i) => !teil.includes(i)).length;
  // 4T-002772 (E3): Die Felder der gelieferten Tabelle tragen ihre Herkunft.
  const mitHerkunft = definitionMitHerkunft(bom + neu);
  if (!mitHerkunft.ok) return mitHerkunft;
  return {
    ok: true,
    text: mitHerkunft.text,
    entfernt: { zeilen: entfernteDaten, teilZeile: teil.length > 0, zaunErgaenzt },
  };
}

/**
 * Die Karteikarte ohne ihre Kennung, die Angabe `db-record` im Dateikopf (E2).
 * Den Datensatz legt der zweite Schritt mit der mitgebrachten Kennung an und
 * nimmt dabei diese Datei auf.
 *
 * @param {string} inhalt Der Text der Karteikarte aus dem Paket.
 * @returns {{ok: true, text: string, kennung: string|null}|{ok: false, code:
 *   string, error: string}} `kennung` ist die entfernte, in der aufgefüllten
 *   Schreibweise; null, wenn keine dastand.
 */
function karteikarteOhneKennung(inhalt) {
  const { bom, rest: text } = ohneBom(inhalt);
  const kopf = extractFrontmatter(text);
  if (kopf.raw !== null && kopf.parseError) return fehler('kopfUnlesbar');
  const daten = istObjekt(kopf.data) ? kopf.data : {};
  if (datenbankMarken(daten).some((marke) => FREMDE_MARKEN.includes(marke)))
    return fehler('keineKarteikarte');
  if (!hat(daten, DB_RECORD_KEY)) return { ok: true, text: String(inhalt), kennung: null };

  const { kennung } = karteikartenKennung(daten);
  const zeilen = text.split('\n');
  const kopfEnde = zeilenBis(text, kopf.endOffset);
  const weg = new Set(obersteAngabe(zeilen, kopfEnde, DB_RECORD_KEY));
  if (weg.size === 0) return fehler('selbstpruefung');
  const ergebnis = ohneZeilen(zeilen, weg);

  const erwartet = JSON.parse(JSON.stringify(daten));
  delete erwartet[DB_RECORD_KEY];
  const nachher = extractFrontmatter(ergebnis);
  const art = karteikartenArt({
    pfad: PRUEF_KARTE,
    frontmatter: nachher.data,
    tabellenPfad: PRUEF_TABELLE,
  }).art;
  if (
    nachher.parseError ||
    !tiefGleich(istObjekt(nachher.data) ? nachher.data : {}, erwartet) ||
    art !== KARTEIKARTEN_ARTEN.ohneKennung
  )
    return fehler('selbstpruefung');
  return { ok: true, text: bom + ergebnis, kennung };
}

module.exports = {
  ROLLEN_KEY,
  VORGABE_ROLLE_KEY,
  FEHLER,
  FEHLER_CODES: Object.freeze(Object.keys(FEHLER)),
  steckbriefOhneRollen,
  tabelleOhneDatensaetze,
  karteikarteOhneKennung,
  definitionMitHerkunft,
  definitionMitSchritten,
};
