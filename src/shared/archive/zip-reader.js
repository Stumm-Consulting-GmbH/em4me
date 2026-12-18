// 4T-002768 (Epic 3E-000269, Story 4S-001240): ZIP-Leser für Archive fremder
// Herkunft, das Gegenstück zum Schreiber im selben Ordner.
//
// Zuständigkeit in einem Satz: ein Archiv aus einem Byte-Feld öffnen, sein
// zentrales Verzeichnis prüfen und Einträge einzeln auf Abruf entpacken. Er
// kennt das Archiv-Format und sonst nichts; was ein Eintrag bedeutet, weiß der
// Aufrufer. Deshalb tragen seine Grund-Codes keinen Bezug zu einem Paket; die
// Paket-Datei des Haupt-Prozesses übersetzt sie.
//
// Gelesen wird über das Verzeichnis am Ende (APPNOTE 4.3.16 und 4.3.12), nicht
// über die lokalen Köpfe von vorn: Nur das Verzeichnis nennt Größen und
// Prüfsumme verlässlich, auch bei Packern, die Bit 3 setzen und die Werte erst
// hinter die Daten schreiben. Die lokalen Köpfe werden gegen das Verzeichnis
// gehalten (Name, Verfahren), weil ein Widerspruch zwischen beiden das Mittel
// ist, mit dem ein Archiv zwei Lesern zwei verschiedene Inhalte zeigt.
//
// Abgewiesen wird, was er nicht sicher lesen kann, und zwar am Verzeichnis,
// bevor irgendetwas entpackt wird:
// - kein Abschluss-Datensatz in den letzten 65 557 Bytes, mehrteilige Archive,
//   ZIP64 (Marken 0xFFFF und 0xFFFFFFFF), ein Verzeichnis außerhalb des
//   Archivs, ein lokaler Kopf, der dem Verzeichnis widerspricht;
// - Verschlüsselung (Bit 0 und Bit 6), andere Verfahren als «gespeichert» (0)
//   und Deflate (8);
// - Namen, die kein relativer Pfad mit Schrägstrich in gültigem UTF-8 sind;
// - doppelte Namen, auch über Groß- und Kleinschreibung und Unicode-Form;
// - Zahl, einzelne und summierte entpackte Größe über den hineingereichten
//   Grenzen.
// Beim Entpacken begrenzt er die Ausgabe auf die im Verzeichnis genannte Größe
// und prüft Länge und CRC-32 des Ergebnisses. Damit liegt nie mehr als das
// Archiv und ein entpackter Eintrag im Speicher, und die Summe der Grenzen gilt
// auch für Archive, deren Einträge sich dieselben Daten teilen.
//
// Namen werden immer als UTF-8 gelesen, auch ohne Bit 11: ASCII ist gültiges
// UTF-8, und ein Name mit Umlaut in der alten Code-Seite 437 ist es fast nie;
// er wird dann abgewiesen statt falsch gedeutet.
//
// Prozessneutral wie der Schreiber (Entwicklungsrichtlinien, Kapitel 1): Der
// Entpacker wird übergeben (im Hauptprozess `zlib.inflateRawSync` mit
// `maxOutputLength`), die Prüfsumme kommt aus dem Schreiber. Abweisungen sind
// Ergebnisse mit Grund-Code und Einzelheit, nie geworfene Fehler; geworfen wird
// nur bei verletztem Aufruf-Vertrag, weil das ein Programmierfehler ist.
'use strict';

const { crc32 } = require('./zip-writer');

/** Grund-Codes einer Abweisung, sprachneutral. */
const ZIP_GRUENDE = Object.freeze({
  keinArchiv: 'keinArchiv',
  nichtUnterstuetzt: 'nichtUnterstuetzt',
  eintragName: 'eintragName',
  eintragDoppelt: 'eintragDoppelt',
  zuVieleEintraege: 'zuVieleEintraege',
  eintragZuGross: 'eintragZuGross',
  gesamtZuGross: 'gesamtZuGross',
  eintragBeschaedigt: 'eintragBeschaedigt',
  eintragFehlt: 'eintragFehlt',
});

const SIG_LOKAL = 0x04034b50;
const SIG_ZENTRAL = 0x02014b50;
const SIG_ABSCHLUSS = 0x06054b50;
/** Signatur des ZIP64-Verweises, der unmittelbar vor dem Abschluss stünde. */
const SIG_ZIP64_VERWEIS = 0x07064b50;

const LAENGE_LOKAL = 30;
const LAENGE_ZENTRAL = 46;
const LAENGE_ABSCHLUSS = 22;
const LAENGE_ZIP64_VERWEIS = 20;
/** Abschluss-Datensatz plus längster Kommentar: 22 + 65 535. */
const SUCHFENSTER = LAENGE_ABSCHLUSS + 0xffff;

const METHODE_STORE = 0;
const METHODE_DEFLATE = 8;
/** Bit 0 (verschlüsselt) und Bit 6 (starke Verschlüsselung). */
const KENNZEICHEN_VERSCHLUESSELT = 0x0001 | 0x0040;

const MARKE_16 = 0xffff;
const MARKE_32 = 0xffffffff;

function abweisung(grund, einzelheit) {
  return { ok: false, grund, einzelheit };
}

/**
 * Sucht den Abschluss-Datensatz von hinten. Nur ein Datensatz, dessen
 * Kommentar genau bis zum Ende reicht, zählt; eine Signatur im Kommentar wäre
 * sonst ein Treffer.
 *
 * @returns {number} seine Lage oder -1.
 */
function findeAbschluss(bytes, sicht) {
  const untergrenze = Math.max(0, bytes.length - SUCHFENSTER);
  for (let stelle = bytes.length - LAENGE_ABSCHLUSS; stelle >= untergrenze; stelle -= 1) {
    if (sicht.getUint32(stelle, true) !== SIG_ABSCHLUSS) continue;
    const kommentar = sicht.getUint16(stelle + 20, true);
    if (stelle + LAENGE_ABSCHLUSS + kommentar === bytes.length) return stelle;
  }
  return -1;
}

function liesAbschluss(bytes, sicht) {
  const stelle = findeAbschluss(bytes, sicht);
  if (stelle < 0) return abweisung(ZIP_GRUENDE.keinArchiv, 'abschluss');
  const datentraeger = sicht.getUint16(stelle + 4, true);
  const verzeichnisDatentraeger = sicht.getUint16(stelle + 6, true);
  const anzahlHier = sicht.getUint16(stelle + 8, true);
  const anzahl = sicht.getUint16(stelle + 10, true);
  const groesse = sicht.getUint32(stelle + 12, true);
  const lage = sicht.getUint32(stelle + 16, true);
  // ZIP64 zuerst: Ein ZIP64-Archiv setzt auch die Datenträger-Felder auf die
  // Marke und sähe sonst wie ein mehrteiliges aus.
  if (
    anzahl === MARKE_16 ||
    anzahlHier === MARKE_16 ||
    groesse === MARKE_32 ||
    lage === MARKE_32 ||
    (stelle >= LAENGE_ZIP64_VERWEIS &&
      sicht.getUint32(stelle - LAENGE_ZIP64_VERWEIS, true) === SIG_ZIP64_VERWEIS)
  ) {
    return abweisung(ZIP_GRUENDE.nichtUnterstuetzt, 'zip64');
  }
  if (datentraeger !== 0 || verzeichnisDatentraeger !== 0 || anzahlHier !== anzahl) {
    return abweisung(ZIP_GRUENDE.nichtUnterstuetzt, 'mehrteilig');
  }
  if (lage + groesse > stelle) return abweisung(ZIP_GRUENDE.keinArchiv, 'verzeichnis');
  return { ok: true, anzahl, lage, ende: lage + groesse };
}

/**
 * Ist der Name ein relativer Pfad mit Schrägstrich? Verzeichnis-Einträge
 * kommen ohne ihren abschließenden Schrägstrich herein.
 */
function nameGueltig(name) {
  if (name === '' || name.startsWith('/') || name.includes('\\')) return false;
  if (/^[A-Za-z]:/.test(name)) return false;
  for (const segment of name.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') return false;
  }
  // Steuerzeichen C0, DEL und C1; als Schleife, weil ein Ausdruck mit diesen
  // Zeichen gegen die Lint-Regel zu Steuerzeichen in Ausdrücken liefe.
  for (let i = 0; i < name.length; i += 1) {
    const c = name.charCodeAt(i);
    if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) return false;
  }
  return true;
}

/**
 * Hält den lokalen Kopf eines Eintrags gegen das Verzeichnis.
 *
 * @returns {number|object} die Lage der Daten oder eine Abweisung.
 */
function pruefeLokal(bytes, sicht, eintrag, grenzeDaten) {
  const { lokal, nameBytes, methode, gepackt, name } = eintrag;
  const widerspruch = abweisung(ZIP_GRUENDE.keinArchiv, name);
  if (lokal + LAENGE_LOKAL > grenzeDaten) return widerspruch;
  if (sicht.getUint32(lokal, true) !== SIG_LOKAL) return widerspruch;
  if (sicht.getUint16(lokal + 8, true) !== methode) return widerspruch;
  const nameLaenge = sicht.getUint16(lokal + 26, true);
  const zusatz = sicht.getUint16(lokal + 28, true);
  if (nameLaenge !== nameBytes.length) return widerspruch;
  const lokalName = lokal + LAENGE_LOKAL;
  for (let i = 0; i < nameLaenge; i += 1) {
    if (bytes[lokalName + i] !== nameBytes[i]) return widerspruch;
  }
  const datenLage = lokalName + nameLaenge + zusatz;
  if (datenLage + gepackt > grenzeDaten) return widerspruch;
  return datenLage;
}

/**
 * Liest einen Eintrag des Verzeichnisses ab `stelle`.
 *
 * @returns {object} der Eintrag mit `hinter` oder eine Abweisung.
 */
function liesZentral(bytes, sicht, stelle, ende, dekodierer) {
  if (stelle + LAENGE_ZENTRAL > ende || sicht.getUint32(stelle, true) !== SIG_ZENTRAL) {
    return abweisung(ZIP_GRUENDE.keinArchiv, 'verzeichnis');
  }
  const nameLaenge = sicht.getUint16(stelle + 28, true);
  const hinter =
    stelle +
    LAENGE_ZENTRAL +
    nameLaenge +
    sicht.getUint16(stelle + 30, true) +
    sicht.getUint16(stelle + 32, true);
  if (hinter > ende) return abweisung(ZIP_GRUENDE.keinArchiv, 'verzeichnis');
  const nameBytes = bytes.subarray(stelle + LAENGE_ZENTRAL, stelle + LAENGE_ZENTRAL + nameLaenge);
  let name;
  try {
    name = dekodierer.decode(nameBytes);
  } catch {
    // Kein gültiges UTF-8: Die Einzelheit zeigt den Namen mit Ersatzzeichen.
    return abweisung(ZIP_GRUENDE.eintragName, new TextDecoder('utf-8').decode(nameBytes));
  }
  return {
    ok: true,
    name,
    nameBytes,
    kennzeichen: sicht.getUint16(stelle + 8, true),
    methode: sicht.getUint16(stelle + 10, true),
    crc: sicht.getUint32(stelle + 16, true),
    gepackt: sicht.getUint32(stelle + 20, true),
    groesse: sicht.getUint32(stelle + 24, true),
    datentraeger: sicht.getUint16(stelle + 34, true),
    lokal: sicht.getUint32(stelle + 42, true),
    hinter,
  };
}

/** Die Prüfungen eines Eintrags, die nichts außer ihm selbst brauchen. */
function pruefeEintrag(e) {
  if (
    e.gepackt === MARKE_32 ||
    e.groesse === MARKE_32 ||
    e.lokal === MARKE_32 ||
    e.datentraeger !== 0
  ) {
    return abweisung(ZIP_GRUENDE.nichtUnterstuetzt, e.name);
  }
  if (e.kennzeichen & KENNZEICHEN_VERSCHLUESSELT) {
    return abweisung(ZIP_GRUENDE.nichtUnterstuetzt, e.name);
  }
  if (e.methode !== METHODE_STORE && e.methode !== METHODE_DEFLATE) {
    return abweisung(ZIP_GRUENDE.nichtUnterstuetzt, e.name);
  }
  const verzeichnis = e.name.endsWith('/');
  if (!nameGueltig(verzeichnis ? e.name.slice(0, -1) : e.name)) {
    return abweisung(ZIP_GRUENDE.eintragName, e.name);
  }
  if (verzeichnis && e.groesse !== 0) return abweisung(ZIP_GRUENDE.eintragName, e.name);
  if (e.methode === METHODE_STORE && e.gepackt !== e.groesse) {
    return abweisung(ZIP_GRUENDE.keinArchiv, e.name);
  }
  return null;
}

function liesVerzeichnis(bytes, sicht, abschluss, grenzen) {
  if (abschluss.anzahl > grenzen.eintraege) {
    return abweisung(ZIP_GRUENDE.zuVieleEintraege, String(abschluss.anzahl));
  }
  const dekodierer = new TextDecoder('utf-8', { fatal: true });
  const eintraege = [];
  const schluessel = new Set();
  let summe = 0;
  let stelle = abschluss.lage;
  for (let nr = 0; nr < abschluss.anzahl; nr += 1) {
    const e = liesZentral(bytes, sicht, stelle, abschluss.ende, dekodierer);
    if (!e.ok) return e;
    const fehler = pruefeEintrag(e);
    if (fehler) return fehler;
    // Doppelt ist, was auf einer Platte ohne Unterscheidung von Groß- und
    // Kleinschreibung oder mit anderer Unicode-Form dieselbe Datei wäre.
    const vergleich = e.name.normalize('NFC').toLowerCase();
    if (schluessel.has(vergleich)) return abweisung(ZIP_GRUENDE.eintragDoppelt, e.name);
    schluessel.add(vergleich);
    const datenLage = pruefeLokal(bytes, sicht, e, abschluss.lage);
    if (typeof datenLage !== 'number') return datenLage;
    if (!e.name.endsWith('/')) {
      if (e.groesse > grenzen.eintrag) return abweisung(ZIP_GRUENDE.eintragZuGross, e.name);
      summe += e.groesse;
      if (summe > grenzen.gesamt) return abweisung(ZIP_GRUENDE.gesamtZuGross, e.name);
      eintraege.push({ ...e, datenLage });
    }
    stelle = e.hinter;
  }
  if (stelle !== abschluss.ende) return abweisung(ZIP_GRUENDE.keinArchiv, 'verzeichnis');
  return { ok: true, eintraege };
}

function pruefeGrenzen(grenzen) {
  if (!grenzen || typeof grenzen !== 'object') throw new TypeError('ZIP: grenzen fehlen');
  for (const feld of ['eintraege', 'eintrag', 'gesamt']) {
    const wert = grenzen[feld];
    if (!Number.isSafeInteger(wert) || wert < 0) {
      throw new TypeError(`ZIP: Grenze ${feld} ist keine ganze Zahl ab 0`);
    }
  }
}

/**
 * Öffnet ein Archiv und prüft sein Verzeichnis, ohne etwas zu entpacken.
 *
 * @param {Uint8Array} bytes das ganze Archiv.
 * @param {object} optionen
 * @param {(gepackt: Uint8Array, maxLaenge: number) => Uint8Array} optionen.inflate
 *   rohes Inflate ohne Kopf, das nie mehr als `maxLaenge` Bytes liefert und
 *   sonst wirft (im Hauptprozess `zlib.inflateRawSync` mit `maxOutputLength`);
 *   Pflicht.
 * @param {{ eintraege: number, eintrag: number, gesamt: number }} optionen.grenzen
 *   höchste Zahl der Einträge (samt Verzeichnis-Einträgen), höchste entpackte
 *   Größe eines Eintrags und aller zusammen, in Bytes; Pflicht.
 * @returns {{ ok: true, eintraege: Array<{ name: string, groesse: number }>,
 *   entpacke: (name: string) => ({ ok: true, daten: Uint8Array }
 *     | { ok: false, grund: string, einzelheit: string }) }
 *   | { ok: false, grund: string, einzelheit: string }} `grund` aus ZIP_GRUENDE;
 *   Verzeichnis-Einträge stehen nicht in der Liste.
 * @throws {TypeError} bei verletztem Aufruf-Vertrag.
 */
function oeffneZip(bytes, optionen) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('ZIP: Archiv ist kein Uint8Array');
  const { inflate, grenzen } = optionen || {};
  if (typeof inflate !== 'function') throw new TypeError('ZIP: inflate fehlt');
  pruefeGrenzen(grenzen);

  const sicht = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const abschluss = liesAbschluss(bytes, sicht);
  if (!abschluss.ok) return abschluss;
  const verzeichnis = liesVerzeichnis(bytes, sicht, abschluss, grenzen);
  if (!verzeichnis.ok) return verzeichnis;
  const nachName = new Map(verzeichnis.eintraege.map((e) => [e.name, e]));

  function entpacke(name) {
    const e = nachName.get(name);
    if (!e) return abweisung(ZIP_GRUENDE.eintragFehlt, String(name));
    const gepackt = bytes.subarray(e.datenLage, e.datenLage + e.gepackt);
    let daten;
    if (e.methode === METHODE_STORE) {
      daten = gepackt.slice();
    } else {
      try {
        daten = inflate(gepackt, e.groesse);
      } catch {
        // Ein Datenstrom, der mehr liefert als genannt oder sich nicht
        // entpacken lässt: der Eintrag ist beschädigt, kein Absturz.
        return abweisung(ZIP_GRUENDE.eintragBeschaedigt, e.name);
      }
      if (!(daten instanceof Uint8Array)) {
        throw new TypeError(`ZIP: inflate lieferte für ${e.name} kein Uint8Array`);
      }
    }
    if (daten.length !== e.groesse || crc32(daten) !== e.crc) {
      return abweisung(ZIP_GRUENDE.eintragBeschaedigt, e.name);
    }
    return { ok: true, daten };
  }

  return {
    ok: true,
    eintraege: verzeichnis.eintraege.map((e) => ({ name: e.name, groesse: e.groesse })),
    entpacke,
  };
}

module.exports = { oeffneZip, ZIP_GRUENDE };
