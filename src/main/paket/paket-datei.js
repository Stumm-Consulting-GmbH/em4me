// 4T-002768 (Epic 3E-000269, Story 4S-001240): die Paket-Datei einer
// Datenbank, die zwei Funktionen der Auflage zu F1 (Entwurf E8).
//
// Zuständigkeit in einem Satz: einen Paket-Inhalt als Datei auf die Platte
// schreiben und eine Datei von der Platte zu einem Paket-Inhalt lesen. Diese
// beiden Funktionen und nur sie kennen die Gestalt auf der Platte, ein
// gewöhnliches ZIP-Archiv mit der Beschreibungs-Datei als erstem Eintrag;
// was ein gültiger Inhalt ist, entscheidet `src/shared/paket/`. Ein Wechsel
// auf einen Paket-Ordner ersetzt den Rumpf dieser zwei Funktionen und sonst
// nichts, ein Wechsel der Endung allein `PAKET_ENDUNG`.
//
// Geschrieben wird über den Schreibweg, der ganz oder gar nicht wirkt
// (`documents/atomic-write.js`: Zwischendatei im Ziel-Ordner, dann
// Umbenennen). Eine vorhandene Datei wird nur ersetzt, wenn der Aufrufer es
// ausdrücklich verlangt, weil der Speichern-Dialog beim Überschreiben selbst
// fragt. Grenze: Zwischen der Prüfung auf eine vorhandene Datei und dem
// Umbenennen liegt ein kurzes Fenster, in dem ein anderes Programm dieselbe
// Datei anlegen kann; sie würde dann ersetzt.
//
// Gelesen wird die ganze Datei in den Speicher (darum die Grenze der
// Paket-Datei), entpackt wird erst auf Abruf und je Datei einzeln. Die Größe
// wird vor dem Lesen geprüft und am gelesenen Inhalt noch einmal, weil die
// Datei dazwischen wachsen kann.
//
// Abweisungen sind Ergebnisse mit Grund-Code (E9) und Einzelheit; die Codes
// des ZIP-Lesers werden hier in die des Pakets übersetzt, weil allein diese
// Stelle weiß, dass ein Paket ein Archiv ist. Drei Codes betreffen die Platte:
// `paketNichtLesbar`, `paketNichtSchreibbar` und `paketZielVorhanden`, als
// Nachtrag zu E9 von der steuernden Sitzung am 2026-11-21 angenommen.
'use strict';

const fs = require('node:fs/promises');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const { ersetzeDatei } = require('../documents/atomic-write');
const { erstelleZip } = require('../../shared/archive/zip-writer');
const { oeffneZip, ZIP_GRUENDE } = require('../../shared/archive/zip-reader');
const { BESCHREIBUNG_NAME, liesBeschreibung } = require('../../shared/paket/paket-beschreibung');
const {
  GRENZEN,
  PAKET_GRUENDE,
  bereiteInhaltVor,
  gleicheAb,
  pruefeDateiInhalt,
} = require('../../shared/paket/paket-inhalt');

/** Die Codes der Platte, zusätzlich zu PAKET_GRUENDE (Nachtrag zu E9). */
const PAKET_DATEI_GRUENDE = Object.freeze({
  nichtLesbar: 'paketNichtLesbar',
  nichtSchreibbar: 'paketNichtSchreibbar',
  zielVorhanden: 'paketZielVorhanden',
});

/** Die Codes des ZIP-Lesers in der Sprache des Pakets. */
const AUS_ZIP = Object.freeze({
  [ZIP_GRUENDE.keinArchiv]: PAKET_GRUENDE.keinArchiv,
  [ZIP_GRUENDE.nichtUnterstuetzt]: PAKET_GRUENDE.archivNichtUnterstuetzt,
  [ZIP_GRUENDE.eintragName]: PAKET_GRUENDE.eintragName,
  [ZIP_GRUENDE.eintragDoppelt]: PAKET_GRUENDE.eintragDoppelt,
  [ZIP_GRUENDE.zuVieleEintraege]: PAKET_GRUENDE.zuVieleDateien,
  [ZIP_GRUENDE.eintragZuGross]: PAKET_GRUENDE.dateiZuGross,
  [ZIP_GRUENDE.gesamtZuGross]: PAKET_GRUENDE.gesamtZuGross,
  // Länge oder CRC-32 weichen ab: Der Inhalt passt nicht zur Liste.
  [ZIP_GRUENDE.eintragBeschaedigt]: PAKET_GRUENDE.pruefsumme,
  [ZIP_GRUENDE.eintragFehlt]: PAKET_GRUENDE.dateiFehlt,
});

/** Grenzen des Archivs: die des Inhalts plus die Beschreibungs-Datei. */
const ZIP_GRENZEN = Object.freeze({
  eintraege: GRENZEN.dateien + 1,
  eintrag: Math.max(GRENZEN.datei, GRENZEN.beschreibung),
  gesamt: GRENZEN.gesamt + GRENZEN.beschreibung,
});

function abweisung(grund, einzelheit) {
  return { ok: false, grund, einzelheit };
}

function ausZip(ergebnis) {
  return abweisung(AUS_ZIP[ergebnis.grund], ergebnis.einzelheit);
}

const sha256 = (daten) => crypto.createHash('sha256').update(daten).digest('hex');

// `maxOutputLength` verlangt mindestens 1; ein leerer Eintrag, der mehr
// liefert, scheitert danach an der Längen-Prüfung des Lesers.
const inflate = (gepackt, maxLaenge) =>
  zlib.inflateRawSync(gepackt, { maxOutputLength: Math.max(1, maxLaenge) });

async function vorhanden(pfad) {
  try {
    await fs.lstat(pfad);
    return true;
  } catch (fehler) {
    if (fehler && fehler.code === 'ENOENT') return false;
    throw fehler;
  }
}

/**
 * Schreibt einen Inhalt als Paket-Datei.
 *
 * @param {string} zielPfad absoluter Pfad, vom Haupt-Prozess gewählt.
 * @param {{ angaben: object, dateien: Array<{ pfad: string, daten: Uint8Array }> }} inhalt
 *   wie bei bereiteInhaltVor.
 * @param {object} optionen
 * @param {string[]} optionen.erlaubteEndungen die zugelassenen Endungen.
 * @param {boolean} [optionen.ueberschreiben] eine vorhandene Datei ersetzen;
 *   Vorgabe nein.
 * @returns {Promise<{ ok: true, beschreibung: object }
 *   | { ok: false, grund: string, einzelheit: string }>}
 * @throws {TypeError} bei verletztem Aufruf-Vertrag.
 */
async function schreibePaketDatei(zielPfad, inhalt, optionen) {
  if (typeof zielPfad !== 'string' || zielPfad === '') {
    throw new TypeError('schreibePaketDatei ohne Zielpfad aufgerufen');
  }
  const { erlaubteEndungen, ueberschreiben = false } = optionen || {};
  if (typeof ueberschreiben !== 'boolean') {
    throw new TypeError('schreibePaketDatei: ueberschreiben ist kein Wahrheitswert');
  }
  const vorbereitet = bereiteInhaltVor(inhalt, { erlaubteEndungen, sha256 });
  if (!vorbereitet.ok) return vorbereitet;

  let archiv;
  try {
    archiv = erstelleZip(
      [
        { name: BESCHREIBUNG_NAME, daten: vorbereitet.beschreibungText },
        ...vorbereitet.dateien.map((d) => ({ name: d.pfad, daten: d.daten })),
      ],
      { deflate: zlib.deflateRawSync, zeitpunkt: new Date(vorbereitet.beschreibung.created) },
    );
  } catch (fehler) {
    // Die Grenzen ohne ZIP64; die des Inhalts liegen darunter, erreicht
    // werden sie nur bei einem Archiv über 4 GiB.
    if (fehler && fehler.grund) return abweisung(PAKET_GRUENDE.zuGross, fehler.grund);
    throw fehler;
  }
  if (archiv.length > GRENZEN.paketDatei) {
    return abweisung(PAKET_GRUENDE.zuGross, String(archiv.length));
  }

  try {
    if (!ueberschreiben && (await vorhanden(zielPfad))) {
      return abweisung(PAKET_DATEI_GRUENDE.zielVorhanden, zielPfad);
    }
  } catch {
    // Der Ziel-Ordner ist nicht erreichbar: Schreiben wäre ebenso gescheitert.
    return abweisung(PAKET_DATEI_GRUENDE.nichtSchreibbar, zielPfad);
  }
  const geschrieben = await ersetzeDatei(
    zielPfad,
    Buffer.from(archiv.buffer, archiv.byteOffset, archiv.length),
  );
  if (!geschrieben.ok) return abweisung(PAKET_DATEI_GRUENDE.nichtSchreibbar, zielPfad);
  return { ok: true, beschreibung: vorbereitet.beschreibung };
}

async function liesDatei(pfad) {
  let bytes;
  try {
    const stat = await fs.stat(pfad);
    if (!stat.isFile()) return abweisung(PAKET_DATEI_GRUENDE.nichtLesbar, pfad);
    if (stat.size > GRENZEN.paketDatei) return abweisung(PAKET_GRUENDE.zuGross, String(stat.size));
    bytes = await fs.readFile(pfad);
  } catch {
    // Fehlende oder gesperrte Datei: ein Code für den Aufrufer.
    return abweisung(PAKET_DATEI_GRUENDE.nichtLesbar, pfad);
  }
  if (bytes.length > GRENZEN.paketDatei) {
    return abweisung(PAKET_GRUENDE.zuGross, String(bytes.length));
  }
  return { ok: true, bytes };
}

function liesBeschreibungAus(archiv) {
  const eintrag = archiv.eintraege.find((e) => e.name === BESCHREIBUNG_NAME);
  if (!eintrag) return abweisung(PAKET_GRUENDE.beschreibungFehlt, BESCHREIBUNG_NAME);
  if (eintrag.groesse > GRENZEN.beschreibung) {
    return abweisung(PAKET_GRUENDE.dateiZuGross, BESCHREIBUNG_NAME);
  }
  const entpackt = archiv.entpacke(BESCHREIBUNG_NAME);
  if (!entpackt.ok) return abweisung(PAKET_GRUENDE.beschreibungUnlesbar, BESCHREIBUNG_NAME);
  return liesBeschreibung(entpackt.daten);
}

/**
 * Liest eine Paket-Datei zu einem Inhalt. Geprüft sind danach Archiv,
 * Beschreibung, Pfade, Endungen und Grenzen; die Prüfsumme einer Datei prüft
 * `lies` beim Entpacken, alle auf einmal `pruefeAlle`, den das Einlesen in
 * seiner Vorschau fährt.
 *
 * @param {string} pfad absoluter Pfad, vom Haupt-Prozess gewählt.
 * @param {{ erlaubteEndungen: string[] }} optionen
 * @returns {Promise<{ ok: true, inhalt: {
 *     beschreibung: object, pfade: string[], ueberzaehlig: string[],
 *     lies: (pfad: string) => ({ ok: true, daten: Uint8Array }
 *       | { ok: false, grund: string, einzelheit: string }),
 *     pruefeAlle: () => ({ ok: true } | { ok: false, grund: string, einzelheit: string }) } }
 *   | { ok: false, grund: string, einzelheit: string }>}
 * @throws {TypeError} bei verletztem Aufruf-Vertrag.
 */
async function lesePaketDatei(pfad, optionen) {
  if (typeof pfad !== 'string' || pfad === '') {
    throw new TypeError('lesePaketDatei ohne Pfad aufgerufen');
  }
  const { erlaubteEndungen } = optionen || {};
  if (!Array.isArray(erlaubteEndungen)) {
    throw new TypeError('lesePaketDatei braucht erlaubteEndungen');
  }
  const datei = await liesDatei(pfad);
  if (!datei.ok) return datei;

  const archiv = oeffneZip(datei.bytes, { inflate, grenzen: ZIP_GRENZEN });
  if (!archiv.ok) return ausZip(archiv);
  const gelesen = liesBeschreibungAus(archiv);
  if (!gelesen.ok) return gelesen;
  const { beschreibung } = gelesen;
  const abgleich = gleicheAb(
    beschreibung,
    archiv.eintraege.map((e) => ({ name: e.name, groesse: e.groesse })),
    erlaubteEndungen,
  );
  if (!abgleich.ok) return abgleich;

  const nachPfad = new Map(beschreibung.files.map((f) => [f.path, f]));

  function lies(dateiPfad) {
    const eintrag = nachPfad.get(dateiPfad);
    if (!eintrag) return abweisung(PAKET_GRUENDE.dateiFehlt, String(dateiPfad));
    const entpackt = archiv.entpacke(eintrag.path);
    if (!entpackt.ok) return ausZip(entpackt);
    const fehler = pruefeDateiInhalt(eintrag, entpackt.daten, sha256);
    return fehler || { ok: true, daten: entpackt.daten };
  }

  function pruefeAlle() {
    for (const f of beschreibung.files) {
      const ergebnis = lies(f.path);
      if (!ergebnis.ok) return ergebnis;
    }
    return { ok: true };
  }

  return {
    ok: true,
    inhalt: {
      beschreibung,
      pfade: beschreibung.files.map((f) => f.path),
      ueberzaehlig: abgleich.ueberzaehlig,
      lies,
      pruefeAlle,
    },
  };
}

module.exports = { PAKET_DATEI_GRUENDE, schreibePaketDatei, lesePaketDatei };
