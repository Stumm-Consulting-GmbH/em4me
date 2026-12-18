// 4T-002639 (Epic 3E-000268, Story 4S-001210, F10 A, F11 A): Ausgeben einer
// Datentabelle als CSV-Datei, die Seite des Haupt-Prozesses.
//
// Zuständigkeit in einem Satz: Zeilen, die der Anzeige-Prozess aus einer
// Datentabelle gebildet hat, streng prüfen, den Speichern-Dialog zeigen und
// die Datei über die Datei-Schicht des CSV-Bausteins schreiben. Zwei Kanäle:
//
//   datatable:csvVorgabe  das vorgeschlagene Trennzeichen nach der Region
//   datatable:exportCsv   das Ausgeben selbst
//
// **Kein Tor der Datenbank** (F11 A): Das Kommando hängt an der Erweiterung
// der Datentabelle, und die Datentabelle ist ein Konstrukt des Dokuments. Bei
// ausgeschalteter «Datenbank» antworten beide Kanäle. Sie lesen nichts aus dem
// Bereich und schreiben allein an den Ort, den der Anwender im Dialog wählt.
//
// **Vom Anzeige-Prozess kommen nie Pfade** (Entwicklungsrichtlinien, Kapitel
// 6): nur Zeilen aus Texten, die Spalten-Typen, ein Namens-Vorschlag ohne
// Pfad-Anteil, das Trennzeichen und die Angabe zum Schutz. Den Dialog zeigt
// dieser Prozess (S3); er wird beim Aufruf über `dialog.showSaveDialog`
// geholt, damit ein Ablauf-Fall ihn ersetzen kann.
//
// **Schutz-Zeichen** (F12 A, Regel seit 4T-002688, gleich der beim Ausgeben
// einer Datenbank-Tabelle) setzt dieser Prozess: jede Kopfzelle und jede Zelle
// einer Spalte vom Typ `text`, die mit einem Auslöser beginnt; bei Zahl, Datum,
// Uhrzeit und Wahrheitswert allein eine Zelle, die kein gültiger Wert ihres
// Typs ist, damit eine negative Zahl wie «-5» unverfälscht bleibt. Die
// Gültigkeit bestimmt dieser Prozess selbst aus Typ und Rohtext (`zellWert`,
// dieselben Speicher-Schreibweisen wie die Datentabelle); eine Angabe des
// Anzeige-Prozesses dazu nimmt er nicht an.
'use strict';

const os = require('node:os');
const path = require('node:path');
const { writeCsv } = require('../../shared/csv/csv-writer.js');
const { protectCell, protectCellUnlessValid } = require('../../shared/csv/csv-formula-guard.js');
const { zellWert } = require('../../shared/database/record-values.js');
const { DATENTABELLE_SPALTEN_TYPEN } = require('../../shared/csv/datatable-csv-rows.js');
const { writeCsvFile } = require('../csv-file.js');
const { weiseGeschuetztesZielAb } = require('./protected-dialog-target.js');
const { vorgabeTrennzeichen } = require('../csv-default-delimiter.js');

// Die Trennzeichen, die der Dialog anbietet (S7).
const DT_CSV_TRENNZEICHEN = Object.freeze([';', ',', '\t']);

// Die Kennungen der Abweisungen; den Text bildet die Oberfläche.
const DT_CSV_CODES = Object.freeze({
  unavailable: 'unavailable',
  zuGross: 'csvZuGross',
  nichtSchreibbar: 'csvNichtSchreibbar',
});

// Ein Namens-Vorschlag: ein Dateiname ohne Pfad-Anteil und ohne die unter
// Windows verbotenen Zeichen, höchstens 200 Zeichen.
// eslint-disable-next-line no-control-regex
const NAME_MUSTER = /^[^\\/<>:"|?*\u0000-\u001f]{1,200}$/;

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function abgewiesen(code) {
  return { ok: false, code };
}

/**
 * Prüft die Parameter des Ausgebens streng. Grenze ist die Größen-Grenze der
 * Datei-Schicht: Die Zeichen aller Zellen zusammen und die Zahl der Zellen
 * dürfen sie nicht überschreiten, weil die Datei sonst größer würde.
 *
 * @param {object} params `{ zeilen, typen, name, trennzeichen, schutz }`.
 * @param {number} maxBytes Größen-Grenze (MAX_EMBED_BYTES).
 * @returns {string|null} Kennung der Abweisung oder null bei gültiger Form.
 */
function pruefeAusgabeParameter(params, maxBytes) {
  if (!istObjekt(params)) return DT_CSV_CODES.unavailable;
  const { zeilen, typen, name, trennzeichen, schutz } = params;
  if (!DT_CSV_TRENNZEICHEN.includes(trennzeichen)) return DT_CSV_CODES.unavailable;
  if (typeof schutz !== 'boolean') return DT_CSV_CODES.unavailable;
  if (typeof name !== 'string' || !NAME_MUSTER.test(name) || /^\.+$/.test(name.trim())) {
    return DT_CSV_CODES.unavailable;
  }
  if (!Array.isArray(typen) || typen.length === 0) return DT_CSV_CODES.unavailable;
  if (!typen.every((typ) => DATENTABELLE_SPALTEN_TYPEN.includes(typ))) {
    return DT_CSV_CODES.unavailable;
  }
  if (!Array.isArray(zeilen) || zeilen.length === 0) return DT_CSV_CODES.unavailable;
  let zellen = 0;
  let zeichen = 0;
  for (const zeile of zeilen) {
    if (!Array.isArray(zeile) || zeile.length !== typen.length) return DT_CSV_CODES.unavailable;
    for (const zelle of zeile) {
      if (typeof zelle !== 'string') return DT_CSV_CODES.unavailable;
      zellen += 1;
      zeichen += zelle.length;
    }
    if (zellen > maxBytes || zeichen > maxBytes) return DT_CSV_CODES.zuGross;
  }
  return null;
}

/**
 * Schützt eine Datenzelle nach dem Typ ihrer Spalte (Regel im Kopf). Die
 * Spalten-Typen außer `text` tragen dieselben Namen und Speicher-Schreibweisen
 * wie die Feld-Typen der Datenbank; für die Gültigkeit gilt deshalb `zellWert`.
 *
 * @param {string} typ Spalten-Typ aus DATENTABELLE_SPALTEN_TYPEN.
 * @param {string} zelle Rohtext der Zelle.
 * @returns {string}
 */
function schuetzeZelle(typ, zelle) {
  if (typ === 'text') return protectCell(zelle);
  return protectCellUnlessValid(zelle, zellWert(typ, zelle).error === null);
}

/**
 * Setzt das Schutz-Zeichen in Kopfzeile und Datenzeilen (Regel im Kopf).
 *
 * @param {string[][]} zeilen Kopfzeile und Datenzeilen.
 * @param {string[]} typen Typ je Spalte.
 * @param {boolean} schutz Schutz-Zeichen setzen.
 * @returns {string[][]} Neue Zeilen; die Eingabe bleibt unverändert.
 */
function geschuetzteZeilen(zeilen, typen, schutz) {
  if (!schutz) return zeilen;
  return zeilen.map((zeile, z) =>
    z === 0 ? zeile.map(protectCell) : zeile.map((zelle, i) => schuetzeZelle(typen[i], zelle)),
  );
}

/**
 * Registriert die Kanäle des Ausgebens einer Datentabelle.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhängigkeiten aus main.js.
 * @param {object} deps.app Electron-App (`getSystemLocale`).
 * @param {object} deps.dialog Electron-Dialog, beim Aufruf gelesen.
 * @param {Function} deps.senderWindow Fenster einer Anfrage.
 * @param {(win: object, key: string) => string} deps.tForWindow Text in der Sprache des Fensters.
 * @param {number} deps.MAX_EMBED_BYTES Größen-Grenze der Datei-Schicht.
 *
 * Optional und nicht von der Verdrahtung geliefert: `deps.leseListentrennzeichen`
 * (`() => string|null`) ersetzt die Auskunft des Betriebssystems, für Prüffälle.
 */
function registerDatatableCsvExportIpc(handle, deps) {
  const { app, dialog, senderWindow, tForWindow, MAX_EMBED_BYTES, checkTarget } = deps;

  handle('datatable:csvVorgabe', async () => ({
    status: 'ready',
    trennzeichen: vorgabeTrennzeichen({ app, leseListentrennzeichen: deps.leseListentrennzeichen }),
  }));

  // Parameter `{ zeilen, typen, name, trennzeichen, schutz }`. Antwort
  // `{ ok: true, datenzeilen, datei }` (`datei` allein der Dateiname),
  // `{ ok: false, canceled: true }` oder `{ ok: false, code }`.
  handle('datatable:exportCsv', async (event, params) => {
    const fehler = pruefeAusgabeParameter(params, MAX_EMBED_BYTES);
    if (fehler) return abgewiesen(fehler);
    const zeilen = geschuetzteZeilen(params.zeilen, params.typen, params.schutz);
    const text = writeCsv(zeilen, { delimiter: params.trennzeichen });
    if (Buffer.byteLength(text, 'utf8') > MAX_EMBED_BYTES) return abgewiesen(DT_CSV_CODES.zuGross);

    const owner = senderWindow(event);
    const t = (key) => tForWindow(owner, key);
    // 4T-002957 (Zug 3E-000406): Ein Ziel in einem geschützten Ordner wird
    // gemeldet und der Dialog erneut geöffnet, wie bei «Speichern unter» ohne
    // Bereich: Der Weg kennt keinen Bereich, der zweite Vorschlag liegt im
    // Benutzerordner, nie im abgewiesenen Ordner (Review-Befund Z3 vom 2026-11-22).
    let defaultPath = params.name;
    let dateiPfad = null;
    while (dateiPfad === null) {
      const auswahl = await dialog.showSaveDialog(owner || undefined, {
        title: t('datatable.csvExport.title'),
        defaultPath,
        filters: [
          { name: t('datatable.csvExport.filterCsv'), extensions: ['csv'] },
          { name: t('dialog.filterAll'), extensions: ['*'] },
        ],
      });
      if (
        !auswahl ||
        auswahl.canceled ||
        typeof auswahl.filePath !== 'string' ||
        !auswahl.filePath
      ) {
        return { ok: false, canceled: true };
      }
      const gewaehlt = path.resolve(auswahl.filePath);
      const geschuetzt = await weiseGeschuetztesZielAb({
        checkTarget,
        dialog,
        owner,
        tForWindow,
        kanal: 'datatable:exportCsv',
        ziel: gewaehlt,
        umfang: 'write',
      });
      if (geschuetzt) defaultPath = path.join(os.homedir(), path.basename(gewaehlt));
      else dateiPfad = gewaehlt;
    }
    const geschrieben = await writeCsvFile(dateiPfad, text);
    if (!geschrieben.ok) return abgewiesen(DT_CSV_CODES.nichtSchreibbar);
    return { ok: true, datenzeilen: zeilen.length - 1, datei: path.basename(dateiPfad) };
  });
}

module.exports = {
  registerDatatableCsvExportIpc,
  pruefeAusgabeParameter,
  geschuetzteZeilen,
  DT_CSV_CODES,
  DT_CSV_TRENNZEICHEN,
};
