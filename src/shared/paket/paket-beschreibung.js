// 4T-002768 (Epic 3E-000269, Story 4S-001240): die Beschreibungs-Datei eines
// Pakets, bauen, lesen und ihre Form prüfen (Entwurf E3).
//
// Zuständigkeit in einem Satz: sagen, was eine Beschreibungs-Datei ist und ob
// ein Text eine ist. Sie liegt als `database-package.json` an der Wurzel des
// Pakets; die Namen der Angaben sind englisch, weil eine Notation nicht
// übersetzt wird (dieselbe Linie wie bei den Angaben der Änderungsbelege).
//
// Geprüft wird die FORM der Angaben, nie ihre Bedeutung: ob `data.tables`
// Tabellen der Datenbank nennt oder ob `id` zu einer bekannten Datenbank
// gehört, weiß dieser Baustein nicht und soll es nicht wissen (AK6). Die Pfade
// der Datei-Liste prüft er nur als Text; ihre Regeln stehen in
// `paket-inhalt.js`.
//
// Format-Fassung (E3): Ein anderer Wert in `format` heißt «kein Paket dieser
// Art», eine höhere `formatVersion` als die bekannte heißt «neuere Fassung des
// Programms nötig» und wird vor jeder weiteren Prüfung gemeldet, weil eine
// neuere Fassung ihre Angaben anders tragen darf. Unbekannte weitere Angaben
// bleiben unbeachtet und fallen beim Lesen weg; so lässt sich das Format
// additiv erweitern.
//
// Hier steht auch die Endung der Paket-Datei, an genau einer Stelle des
// Programm-Codes (Auflage der Steuerung zu F1): Wer sie ändert, ändert diese
// Konstante und nichts sonst.
//
// Prozessneutral: reine Funktionen, kein Node-Modul. Abweisungen sind
// Ergebnisse mit Grund-Code (E9) und Einzelheit.
'use strict';

/** Die Endung der Paket-Datei, an genau einer Stelle (Auflage zu F1). */
const PAKET_ENDUNG = '.em4db';

/** Name der Beschreibungs-Datei an der Wurzel des Pakets. */
const BESCHREIBUNG_NAME = 'database-package.json';

/** Kennzeichen der Paket-Art in der Angabe `format`. */
const PAKET_FORMAT = 'em4me-database-package';

/** Die Format-Fassung, die dieses Programm schreibt und liest. */
const FORMAT_VERSION = 1;

/** Die Varianten der Änderungsbelege im Paket. */
const AENDERUNGSBELEGE = Object.freeze(['none', 'full', 'anonymized']);

/** Grund-Codes dieses Moduls (Teilmenge von E9). */
const BESCHREIBUNG_GRUENDE = Object.freeze({
  unlesbar: 'paketBeschreibungUnlesbar',
  formatFremd: 'paketFormatFremd',
  formatNeuer: 'paketFormatNeuer',
});

const ID_MUSTER = /^[a-z0-9-]{8,64}$/;
const ZEIT_MUSTER = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const SHA256_MUSTER = /^[0-9a-f]{64}$/;

const istObjekt = (wert) => wert !== null && typeof wert === 'object' && !Array.isArray(wert);
const istText = (wert) => typeof wert === 'string';
const istGanzAb = (wert, minimum) => Number.isSafeInteger(wert) && wert >= minimum;

function unlesbar(feld) {
  return { ok: false, grund: BESCHREIBUNG_GRUENDE.unlesbar, einzelheit: feld };
}

/** UTC, sekundengenau, und ein Zeitpunkt, den es gibt (kein 30. Februar). */
function zeitGueltig(wert) {
  if (!istText(wert) || !ZEIT_MUSTER.test(wert)) return false;
  const zeit = new Date(wert);
  return !Number.isNaN(zeit.getTime()) && zeit.toISOString() === wert.replace('Z', '.000Z');
}

function pruefeDatenAngabe(data) {
  if (!istObjekt(data) || !Array.isArray(data.tables)) return false;
  return data.tables.every((t) => istText(t) && t !== '');
}

function pruefeDateiListe(files) {
  if (!Array.isArray(files)) return 'files';
  for (let i = 0; i < files.length; i += 1) {
    const f = files[i];
    if (!istObjekt(f) || !istText(f.path) || f.path === '') return `files[${i}].path`;
    if (!istText(f.sha256) || !SHA256_MUSTER.test(f.sha256)) return `files[${i}].sha256`;
    if (!istGanzAb(f.size, 0)) return `files[${i}].size`;
  }
  return null;
}

/**
 * Prüft eine Beschreibung als Objekt und bringt sie in die bekannte Form.
 *
 * @param {unknown} roh das gelesene Objekt.
 * @returns {{ ok: true, beschreibung: object }
 *   | { ok: false, grund: string, einzelheit: string }} die Beschreibung nur mit
 *   den bekannten Angaben; `grund` aus BESCHREIBUNG_GRUENDE.
 */
function pruefeBeschreibung(roh) {
  if (!istObjekt(roh)) return unlesbar('wurzel');
  if (roh.format !== PAKET_FORMAT) {
    return {
      ok: false,
      grund: BESCHREIBUNG_GRUENDE.formatFremd,
      einzelheit: istText(roh.format) ? roh.format : 'format',
    };
  }
  if (!istGanzAb(roh.formatVersion, 1)) return unlesbar('formatVersion');
  if (roh.formatVersion > FORMAT_VERSION) {
    return {
      ok: false,
      grund: BESCHREIBUNG_GRUENDE.formatNeuer,
      einzelheit: String(roh.formatVersion),
    };
  }
  if (!istText(roh.id) || !ID_MUSTER.test(roh.id)) return unlesbar('id');
  if (!istGanzAb(roh.revision, 1)) return unlesbar('revision');
  if (!istText(roh.name) || roh.name.trim() === '') return unlesbar('name');
  if (!istText(roh.version)) return unlesbar('version');
  if (!zeitGueltig(roh.created)) return unlesbar('created');
  if (!istObjekt(roh.program) || !istText(roh.program.name) || !istText(roh.program.version)) {
    return unlesbar('program');
  }
  if (!pruefeDatenAngabe(roh.data)) return unlesbar('data');
  if (!AENDERUNGSBELEGE.includes(roh.changeRecords)) return unlesbar('changeRecords');
  const listenFehler = pruefeDateiListe(roh.files);
  if (listenFehler) return unlesbar(listenFehler);

  return {
    ok: true,
    beschreibung: {
      format: PAKET_FORMAT,
      formatVersion: roh.formatVersion,
      id: roh.id,
      revision: roh.revision,
      name: roh.name,
      version: roh.version,
      created: roh.created,
      program: { name: roh.program.name, version: roh.program.version },
      data: { tables: [...roh.data.tables] },
      changeRecords: roh.changeRecords,
      files: roh.files.map((f) => ({ path: f.path, sha256: f.sha256, size: f.size })),
    },
  };
}

/**
 * Baut die Beschreibung eines neuen Pakets aus den Angaben des Ausgebens und
 * der fertigen Datei-Liste.
 *
 * @param {object} angaben `id`, `revision`, `name`, `version`, `created`,
 *   `program`, `data`, `changeRecords` wie in E3.
 * @param {Array<{ path: string, sha256: string, size: number }>} files
 * @returns {object} die geprüfte Beschreibung.
 * @throws {TypeError} wenn die Angaben die Form verletzen: Sie kommen vom
 *   Programm selbst, ein Verstoß ist ein Programmierfehler und bricht laut.
 */
function baueBeschreibung(angaben, files) {
  const a = istObjekt(angaben) ? angaben : {};
  const ergebnis = pruefeBeschreibung({
    format: PAKET_FORMAT,
    formatVersion: FORMAT_VERSION,
    id: a.id,
    revision: a.revision,
    name: a.name,
    version: a.version,
    created: a.created,
    program: a.program,
    data: a.data,
    changeRecords: a.changeRecords,
    files,
  });
  if (!ergebnis.ok) {
    throw new TypeError(`Paket: Angabe ${ergebnis.einzelheit} der Beschreibung ungültig`);
  }
  return ergebnis.beschreibung;
}

/**
 * Die Beschreibung als Text der Beschreibungs-Datei: JSON mit zwei Leerzeichen
 * Einrückung und abschließendem Zeilenende, damit sie lesbar bleibt.
 *
 * @param {object} beschreibung
 * @returns {string}
 */
function beschreibungAlsText(beschreibung) {
  return `${JSON.stringify(beschreibung, null, 2)}\n`;
}

/**
 * Liest die Bytes einer Beschreibungs-Datei.
 *
 * @param {Uint8Array} bytes Inhalt der Datei, UTF-8.
 * @returns {{ ok: true, beschreibung: object }
 *   | { ok: false, grund: string, einzelheit: string }}
 */
function liesBeschreibung(bytes) {
  if (!(bytes instanceof Uint8Array))
    throw new TypeError('Paket: Beschreibung ist kein Uint8Array');
  let roh;
  try {
    roh = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    // Kein gültiges UTF-8 oder kein JSON: Das ist die Abweisung selbst.
    return unlesbar('json');
  }
  return pruefeBeschreibung(roh);
}

module.exports = {
  PAKET_ENDUNG,
  BESCHREIBUNG_NAME,
  PAKET_FORMAT,
  FORMAT_VERSION,
  AENDERUNGSBELEGE,
  BESCHREIBUNG_GRUENDE,
  pruefeBeschreibung,
  baueBeschreibung,
  beschreibungAlsText,
  liesBeschreibung,
};
