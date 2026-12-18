// 4T-002768 (Epic 3E-000269, Story 4S-001240): der Inhalt eines Pakets, ohne
// Kenntnis seiner Gestalt auf der Platte (Entwurf E4 bis E7, Auflage zu F1).
//
// Zuständigkeit in einem Satz: prüfen, ob eine Liste von Dateien samt
// Beschreibung ein gültiger Paket-Inhalt ist, beim Schreiben wie beim Lesen.
// Ob dieser Inhalt in einem Archiv oder einem Ordner liegt, weiß das Modul
// nicht; die beiden Funktionen der Paket-Datei im Haupt-Prozess reichen ihm
// Namen, Größen und Bytes herein. Deshalb lädt es auch den ZIP-Leser nicht.
//
// Es kennt keine Datenbank (AK6): Die zugelassenen Endungen reicht der
// Aufrufer herein, der Baustein hat keine Liste von sich aus. Die Regel «nie
// eine Betriebs-Datei» ergibt sich aus dieser Liste (die Endungen der
// Bereichs- und Begleitdateien stehen nicht darin) und aus dem verbotenen
// führenden Punkt (Sperr-Ordner, Zwischendateien).
//
// Was am Paket selbst falsch ist, weist es ab (E6): Pfade, Endungen, Grenzen,
// Prüfsummen, eine gelistete Datei, die fehlt. Eine vorhandene Datei, die die
// Liste nicht nennt, ist nach S2 kein Fehler, sondern wird gesondert genannt
// (`ueberzaehlig`), damit die Vorschau des Einlesens sie zeigen kann. Alles,
// was den Ziel-Bereich betrifft, trägt das Einlesen.
//
// Prozessneutral: Die Prüfsumme SHA-256 wird hineingereicht (im Haupt-Prozess
// aus `node:crypto`), als Hex-Text in Kleinbuchstaben (E4).
'use strict';

const {
  BESCHREIBUNG_NAME,
  BESCHREIBUNG_GRUENDE,
  baueBeschreibung,
  beschreibungAlsText,
} = require('./paket-beschreibung');
const { isWindowsDeviceName } = require('../windows-geraetenamen');

const MIB = 1024 * 1024;

/**
 * Die Grenzen eines Pakets an einer Stelle (E7). Das Ausgeben prüft dieselben,
 * bevor es schreibt.
 *
 * `dateien` ist 65 533 (Weg A der steuernden Sitzung vom 2026-11-21): Die
 * Zahl 0xFFFF gilt dem ZIP-Leser als ZIP64-Marke, und einer der höchstens
 * 65 534 Einträge eines Archivs ist die Beschreibungs-Datei.
 */
const GRENZEN = Object.freeze({
  paketDatei: 256 * MIB,
  datei: 64 * MIB,
  gesamt: 512 * MIB,
  dateien: 65533,
  beschreibung: 16 * MIB,
});

/** Die Grund-Codes des Pakets (E9), sprachneutral. */
const PAKET_GRUENDE = Object.freeze({
  zuGross: 'paketZuGross',
  keinArchiv: 'paketKeinArchiv',
  archivNichtUnterstuetzt: 'paketArchivNichtUnterstuetzt',
  eintragName: 'paketEintragName',
  eintragDoppelt: 'paketEintragDoppelt',
  zuVieleDateien: 'paketZuVieleDateien',
  dateiZuGross: 'paketDateiZuGross',
  gesamtZuGross: 'paketGesamtZuGross',
  beschreibungFehlt: 'paketBeschreibungFehlt',
  beschreibungUnlesbar: BESCHREIBUNG_GRUENDE.unlesbar,
  formatFremd: BESCHREIBUNG_GRUENDE.formatFremd,
  formatNeuer: BESCHREIBUNG_GRUENDE.formatNeuer,
  pfad: 'paketPfad',
  endung: 'paketEndung',
  dateiFehlt: 'paketDateiFehlt',
  pruefsumme: 'paketPruefsumme',
});

const MAX_SEGMENTE = 16;
const MAX_SEGMENT_ZEICHEN = 200;
/** Namens-Grenze unter Linux und macOS: 255 Bytes in UTF-8. */
const MAX_SEGMENT_BYTES = 255;
const UTF8 = new TextEncoder();
const VERBOTENE_ZEICHEN = new Set(['<', '>', ':', '"', '|', '?', '*', '\\']);
const ENDUNG_MUSTER = /^(\.[a-z0-9]+)+$/i;
const SHA256_MUSTER = /^[0-9a-f]{64}$/;

function abweisung(grund, einzelheit) {
  return { ok: false, grund, einzelheit };
}

/** Steuerzeichen C0, DEL und C1, als Schleife statt Ausdruck (Lint-Regel). */
function hatSteuerzeichen(text) {
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) return true;
  }
  return false;
}

function segmentGueltig(segment) {
  // Gezählt in UTF-16-Einheiten, dem Maß der Namens-Grenze unter Windows
  // (255 Einheiten); ein Zeichen außerhalb der Basis-Ebene zählt doppelt.
  if (segment.length < 1 || segment.length > MAX_SEGMENT_ZEICHEN) return false;
  // Zweite Grenze (Nachtrag zu E5): 200 Zeichen mit Umlauten sind 400 Bytes.
  if (UTF8.encode(segment).length > MAX_SEGMENT_BYTES) return false;
  if (segment.startsWith('.')) return false;
  if (segment.endsWith('.') || segment.endsWith(' ')) return false;
  if ([...segment].some((z) => VERBOTENE_ZEICHEN.has(z))) return false;
  if (hatSteuerzeichen(segment)) return false;
  // Unter Windows reserviert, auch mit Endung: `CON.md` öffnet das Gerät.
  // Die Regel hat ihre Heimat in `windows-geraetenamen.js` (4T-002958). Der
  // zweite Aufruf mit dem Stamm ohne jeden Leerraum am Ende hält die Strenge der
  // früheren Prüfung: Die Heimat kennt vor der Endung nur das Leerzeichen, der
  // Stamm fängt auch `CON\u00A0.md` (Review-Befund Z1 vom 2026-11-28).
  const stamm = segment.split('.')[0].trimEnd();
  return !isWindowsDeviceName(segment) && !isWindowsDeviceName(stamm);
}

/**
 * Prüft einen Pfad eines Inhalts nach E5: relativer Pfad mit Schrägstrich in
 * der Unicode-Form NFC, höchstens 16 Segmente, jedes Segment nach den Regeln
 * eines Datei-Namens, der unter Windows, macOS und Linux gleich gilt.
 *
 * @param {unknown} pfad
 * @returns {null | { ok: false, grund: string, einzelheit: string }}
 */
function pruefePfad(pfad) {
  if (typeof pfad !== 'string' || pfad === '') return abweisung(PAKET_GRUENDE.pfad, String(pfad));
  if (pfad.normalize('NFC') !== pfad) return abweisung(PAKET_GRUENDE.pfad, pfad);
  // Ein absoluter Pfad scheitert am leeren ersten Segment, ein Pfad mit
  // Laufwerk am verbotenen Doppelpunkt; eine eigene Prüfung bräuchte es nicht.
  const segmente = pfad.split('/');
  if (segmente.length > MAX_SEGMENTE) return abweisung(PAKET_GRUENDE.pfad, pfad);
  if (!segmente.every(segmentGueltig)) return abweisung(PAKET_GRUENDE.pfad, pfad);
  return null;
}

/**
 * Bringt die hereingereichten Endungen in die Vergleichs-Form.
 *
 * @param {unknown} erlaubteEndungen etwa `['.md', '.mdd']`.
 * @returns {string[]} in Kleinbuchstaben.
 * @throws {TypeError} ohne Liste oder mit einer Endung ohne führenden Punkt.
 */
function normalisiereEndungen(erlaubteEndungen) {
  if (!Array.isArray(erlaubteEndungen) || erlaubteEndungen.length === 0) {
    throw new TypeError('Paket: erlaubteEndungen ist keine nicht-leere Liste');
  }
  return erlaubteEndungen.map((endung) => {
    if (typeof endung !== 'string' || !ENDUNG_MUSTER.test(endung)) {
      throw new TypeError(`Paket: Endung ${String(endung)} hat nicht die Form .abc`);
    }
    return endung.toLowerCase();
  });
}

function endungErlaubt(pfad, endungen) {
  const name = pfad.slice(pfad.lastIndexOf('/') + 1).toLowerCase();
  return endungen.some((endung) => name.length > endung.length && name.endsWith(endung));
}

/**
 * Prüft eine Liste von Dateien eines Inhalts: Zahl, Pfade, Endungen,
 * Eindeutigkeit ohne Beachtung der Groß- und Kleinschreibung, kein Pfad
 * zugleich Datei und Ordner, einzelne und summierte Größe. Beim Schreiben wie
 * beim Lesen dieselbe Prüfung.
 *
 * @param {Array<{ pfad: string, groesse: number }>} liste
 * @param {string[]} endungen aus normalisiereEndungen.
 * @returns {null | { ok: false, grund: string, einzelheit: string }}
 */
function pruefeListe(liste, endungen) {
  if (liste.length > GRENZEN.dateien) {
    return abweisung(PAKET_GRUENDE.zuVieleDateien, String(liste.length));
  }
  const gesehen = new Map();
  let summe = 0;
  for (const { pfad, groesse } of liste) {
    const fehler = pruefePfad(pfad);
    if (fehler) return fehler;
    // Die Beschreibungs-Datei steht nicht in ihrer eigenen Liste (E3).
    if (pfad.toLowerCase() === BESCHREIBUNG_NAME) return abweisung(PAKET_GRUENDE.pfad, pfad);
    if (!endungErlaubt(pfad, endungen)) return abweisung(PAKET_GRUENDE.endung, pfad);
    const vergleich = pfad.toLowerCase();
    if (gesehen.has(vergleich)) return abweisung(PAKET_GRUENDE.eintragDoppelt, pfad);
    gesehen.set(vergleich, pfad);
    if (groesse > GRENZEN.datei) return abweisung(PAKET_GRUENDE.dateiZuGross, pfad);
    summe += groesse;
    if (summe > GRENZEN.gesamt) return abweisung(PAKET_GRUENDE.gesamtZuGross, pfad);
  }
  return ordnerKonflikt(gesehen);
}

/**
 * Ein Pfad, der zugleich Datei und Ordner wäre (`a.md` und `a.md/b.md`),
 * lässt sich auf keiner Platte anlegen (Nachtrag zu E5). Verglichen wird in
 * derselben Form wie bei der Eindeutigkeit; die Einzelheit nennt beide Pfade,
 * getrennt durch ` | `, ein Zeichen, das kein Pfad tragen darf.
 *
 * @param {Map<string, string>} gesehen Vergleichs-Form auf geschriebenen Pfad.
 */
function ordnerKonflikt(gesehen) {
  for (const [vergleich, pfad] of gesehen) {
    let stelle = vergleich.indexOf('/');
    while (stelle > 0) {
      const datei = gesehen.get(vergleich.slice(0, stelle));
      if (datei !== undefined) {
        return abweisung(PAKET_GRUENDE.eintragDoppelt, `${datei} | ${pfad}`);
      }
      stelle = vergleich.indexOf('/', stelle + 1);
    }
  }
  return null;
}

function rufeSha256(sha256, daten) {
  const wert = sha256(daten);
  if (typeof wert !== 'string' || !SHA256_MUSTER.test(wert)) {
    throw new TypeError('Paket: sha256 lieferte keinen Hex-Text in Kleinbuchstaben');
  }
  return wert;
}

/**
 * Bereitet einen Inhalt zum Schreiben vor: prüft ihn (E5, E7), rechnet die
 * Prüfsummen (E4) und baut die Beschreibungs-Datei (E3).
 *
 * @param {{ angaben: object, dateien: Array<{ pfad: string, daten: Uint8Array }> }} inhalt
 *   `angaben` wie bei baueBeschreibung, ohne `files`.
 * @param {object} optionen
 * @param {string[]} optionen.erlaubteEndungen
 * @param {(daten: Uint8Array) => string} optionen.sha256
 * @returns {{ ok: true, beschreibung: object, beschreibungText: string,
 *   dateien: Array<{ pfad: string, daten: Uint8Array }> }
 *   | { ok: false, grund: string, einzelheit: string }}
 * @throws {TypeError} bei verletztem Aufruf-Vertrag oder ungültigen Angaben.
 */
function bereiteInhaltVor(inhalt, optionen) {
  const { erlaubteEndungen, sha256 } = optionen || {};
  if (typeof sha256 !== 'function') throw new TypeError('Paket: sha256 fehlt');
  const endungen = normalisiereEndungen(erlaubteEndungen);
  if (!inhalt || typeof inhalt !== 'object' || !Array.isArray(inhalt.dateien)) {
    throw new TypeError('Paket: Inhalt ohne Liste der Dateien');
  }
  for (const datei of inhalt.dateien) {
    if (!datei || typeof datei !== 'object' || !(datei.daten instanceof Uint8Array)) {
      throw new TypeError('Paket: Datei ohne Daten als Uint8Array');
    }
  }
  const fehler = pruefeListe(
    inhalt.dateien.map((d) => ({ pfad: d.pfad, groesse: d.daten.length })),
    endungen,
  );
  if (fehler) return fehler;

  const files = inhalt.dateien.map((d) => ({
    path: d.pfad,
    sha256: rufeSha256(sha256, d.daten),
    size: d.daten.length,
  }));
  const beschreibung = baueBeschreibung(inhalt.angaben, files);
  const beschreibungText = beschreibungAlsText(beschreibung);
  if (new TextEncoder().encode(beschreibungText).length > GRENZEN.beschreibung) {
    return abweisung(PAKET_GRUENDE.dateiZuGross, BESCHREIBUNG_NAME);
  }
  return {
    ok: true,
    beschreibung,
    beschreibungText,
    dateien: inhalt.dateien.map((d) => ({ pfad: d.pfad, daten: d.daten })),
  };
}

/**
 * Hält die Datei-Liste einer gelesenen Beschreibung gegen das, was im Paket
 * vorhanden ist (E5 bis E7, S2).
 *
 * @param {object} beschreibung aus liesBeschreibung.
 * @param {Array<{ name: string, groesse: number }>} vorhandene alle Dateien des
 *   Pakets samt der Beschreibungs-Datei, wie die Paket-Datei sie vorfindet.
 * @param {string[]} erlaubteEndungen
 * @returns {{ ok: true, ueberzaehlig: string[] }
 *   | { ok: false, grund: string, einzelheit: string }} `ueberzaehlig` nennt die
 *   vorhandenen Dateien, die die Liste nicht nennt.
 */
function gleicheAb(beschreibung, vorhandene, erlaubteEndungen) {
  const endungen = normalisiereEndungen(erlaubteEndungen);
  const fehler = pruefeListe(
    beschreibung.files.map((f) => ({ pfad: f.path, groesse: f.size })),
    endungen,
  );
  if (fehler) return fehler;
  const nachName = new Map(vorhandene.map((v) => [v.name, v]));
  for (const f of beschreibung.files) {
    const da = nachName.get(f.path);
    if (!da) return abweisung(PAKET_GRUENDE.dateiFehlt, f.path);
    // Eine abweichende Größe kann keine passende Prüfsumme haben; sie wird
    // vor dem Entpacken erkannt.
    if (da.groesse !== f.size) return abweisung(PAKET_GRUENDE.pruefsumme, f.path);
  }
  const gelistet = new Set(beschreibung.files.map((f) => f.path));
  const ueberzaehlig = vorhandene
    .map((v) => v.name)
    .filter((name) => name !== BESCHREIBUNG_NAME && !gelistet.has(name));
  return { ok: true, ueberzaehlig };
}

/**
 * Prüft den Inhalt einer Datei gegen ihren Eintrag der Liste (E4).
 *
 * @param {{ path: string, sha256: string, size: number }} eintrag
 * @param {Uint8Array} daten
 * @param {(daten: Uint8Array) => string} sha256
 * @returns {null | { ok: false, grund: string, einzelheit: string }}
 */
function pruefeDateiInhalt(eintrag, daten, sha256) {
  if (daten.length !== eintrag.size || rufeSha256(sha256, daten) !== eintrag.sha256) {
    return abweisung(PAKET_GRUENDE.pruefsumme, eintrag.path);
  }
  return null;
}

module.exports = {
  GRENZEN,
  PAKET_GRUENDE,
  pruefePfad,
  normalisiereEndungen,
  pruefeListe,
  bereiteInhaltVor,
  gleicheAb,
  pruefeDateiInhalt,
};
