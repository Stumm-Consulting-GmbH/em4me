// 4T-002634 (Epic 3E-000268, Story 4S-001207): Ausgeben einer Datenbank-Tabelle
// als CSV-Datei im Austausch-Format.
//
// Zuständigkeit in einem Satz: den gespeicherten Bestand EINER Tabelle lesen,
// in Zeilen aus Zellen fassen und als CSV-Datei dorthin schreiben, wo der
// Anwender sie im Speichern-Dialog ablegt. Ein eigenes Modul neben
// `database.js` und `database-schema.js`, weil beide am Größen-Budget stehen
// und das Ausgeben eine eigene Fachlichkeit ist. Zwei Kanäle:
//
//   database:csvVorgabe  das vorgeschlagene Trennzeichen nach der Region
//   database:exportCsv   das Ausgeben selbst
//
// **Den Speichern-Dialog zeigt dieser Prozess** (S3): Vom Anzeige-Prozess
// kommen Tabelle, Trennzeichen und die Angabe zum Schutz, nie ein Pfad
// (Vorbild `canvas-import.js`). Der Dialog wird beim Aufruf über
// `dialog.showSaveDialog` geholt, damit ein Ablauf-Fall ihn ersetzen kann.
//
// **Geprüft wird selbst und fail-closed** wie bei `database-schema.js`: Form,
// Tor der Erweiterung, Bereich, Sicht mit Index-Anstoß, danach die Tabelle am
// AUFGELÖSTEN Pfad gegen Lage und Endung.
//
// **Inhalt** (F2 A, S13): erste Spalte die Kennung unter dem Namen `db-record`,
// danach je Feld eine Spalte in der Reihenfolge der Definition. Die Werte
// stehen in der Speicher-Schreibweise, wie der Bestand sie liefert: in der
// Tabellen-Form der Zell-Text, in der Kartei-Form der Text aus dem Dateikopf
// (`karteikartenWerte`). Ein Wert vom Typ `link` ist sein Verweis-Text, wie er
// gespeichert ist, meist ein Wiki-Link `[[Ziel]]`.
//
// **Schutz-Zeichen** (F12 A, Regel seit 4T-002688): bei gesetztem Haken für
// jede Kopfzelle, die mit einem Auslöser beginnt, und für jede Zelle der Text-
// und Verweis-Typen (`string`, `multiline`, `link`, `record`, dazu jeder
// unbekannte Typ); bei Zahl, Datum, Uhrzeit und Wahrheitswert allein für eine
// Zelle, die kein gültiger Wert ihres Typs ist (`zellWert`), damit eine
// negative Zahl wie «-5» unverfälscht bleibt. Kopf- und Feld-Namen sind freier
// Text aus dem Dokument und können aus fremder Hand stammen. Die Kennung und
// ihre Spalte `db-record` bleiben ungeschützt.
'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const { findeZielTabelle } = require('../database/datensatz-liste.js');
const { leseTabellenBestand } = require('../database/record-auftrag-bestand.js');
const { teilFehltLage } = require('../database/record-auftrag-teile.js');
const { LAGEN } = require('../database/record-auftrag-pruefung.js');
const { tabelleZulaessig } = require('./database.js');
const { zellenNachFeldern } = require('../../shared/database/record-block.js');
const { DB_RECORD_KEY } = require('../../shared/database/behaelter.js');
const { writeCsv } = require('../../shared/csv/csv-writer.js');
const { protectCell, protectCellUnlessValid } = require('../../shared/csv/csv-formula-guard.js');
const { zellWert } = require('../../shared/database/record-values.js');
const { writeCsvFile } = require('../csv-file.js');
const { weiseGeschuetztesZielAb } = require('./protected-dialog-target.js');
// 4T-002639: Die Vorgabe des Trennzeichens liegt im gemeinsamen Modul; dieses
// Modul reicht die beiden Funktionen für seine bisherigen Nutzer durch.
const {
  dezimalzeichenFuerRegion,
  trennzeichenFuerRegion,
  vorgabeTrennzeichen,
} = require('../csv-default-delimiter.js');

// Die Trennzeichen, die der Dialog anbietet (S7).
const CSV_AUSGABE_TRENNZEICHEN = Object.freeze([';', ',', '\t']);

// Die Kennungen der Abweisungen. Kennungen und keine Sätze: Den Text bildet
// die Oberfläche in ihrer Sprache.
const CSV_AUSGABE_CODES = Object.freeze({
  unavailable: 'unavailable',
  kennungsSpalteBelegt: 'csvKennungsSpalteBelegt',
  lesenFehlgeschlagen: 'csvLesenFehlgeschlagen',
  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117):
  // eine Datei, die nur dem Namen nach zur Tabelle gehört, mit `datei`.
  teilPasstNicht: 'csvTeilPasstNicht',
  // 4T-003494: Der geteilten Tabelle fehlt eine Datei, mit `datei`. Ohne die
  // Abweisung hielte der Anwender eine unvollständige Ausgabe für vollständig.
  teilFehlt: 'csvTeilFehlt',
  nichtSchreibbar: 'csvNichtSchreibbar',
});

// 4T-002688: Die Typen mit eigener Auslegung; ihre gültigen Werte bleiben
// ungeschützt. Jeder andere Typ wird geschützt wie Text.
const GEPRUEFTE_TYPEN = new Set(['number', 'date', 'time', 'boolean']);

/**
 * Schützt eine Datenzelle nach dem Typ ihres Feldes (Regel im Kopf).
 *
 * @param {string} typ Feld-Typ, ohne Angabe `string`.
 * @param {string} text Zellen-Text in der Speicher-Schreibweise.
 * @returns {string}
 */
function schuetzeZelle(typ, text) {
  if (!GEPRUEFTE_TYPEN.has(typ)) return protectCell(text);
  return protectCellUnlessValid(text, zellWert(typ, text).error === null);
}

function istText(wert) {
  return typeof wert === 'string' && wert !== '';
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

/**
 * Fasst den Bestand einer Tabelle in Zeilen aus Zellen: Kopfzeile, danach je
 * Datensatz eine Zeile, in der Reihenfolge der Dateien und darin des Bestands.
 *
 * @param {object} bestand Ergebnis von `leseTabellenBestand` (`fields`, `dateien`).
 * @param {{schutz: boolean}} optionen Schutz-Zeichen nach der Regel im Kopf setzen.
 * @returns {{ok: true, zeilen: string[][], datensaetze: number}|{ok: false, code: string}}
 */
function csvZeilenAusBestand(bestand, optionen) {
  const felder = Array.isArray(bestand.fields) ? bestand.fields : [];
  const reserviert = DB_RECORD_KEY.toLowerCase();
  if (felder.some((feld) => String(feld.name).toLowerCase() === reserviert)) {
    return abgewiesen(CSV_AUSGABE_CODES.kennungsSpalteBelegt);
  }
  const schutz = !!(optionen && optionen.schutz);
  const namen = felder.map((feld) => String(feld.name));
  const zeilen = [[DB_RECORD_KEY, ...(schutz ? namen.map(protectCell) : namen)]];
  for (const datei of bestand.dateien || []) {
    for (const record of datei.records.values()) {
      const zellen = zellenNachFeldern(record, felder).map((zelle, i) => {
        const text = typeof zelle.text === 'string' ? zelle.text : '';
        return schutz ? schuetzeZelle(felder[i].type || 'string', text) : text;
      });
      zeilen.push([record.id, ...zellen]);
    }
  }
  return { ok: true, zeilen, datensaetze: zeilen.length - 1 };
}

/**
 * Registriert die Kanäle des Ausgebens.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhängigkeiten aus main.js.
 * @param {object} deps.app Electron-App (`getSystemLocale`).
 * @param {object} deps.dialog Electron-Dialog, beim Aufruf gelesen.
 * @param {Function} deps.senderWindow Fenster einer Anfrage.
 * @param {Function} deps.areaRootForEvent Bereichs-Wurzel des sendenden Fensters.
 * @param {object} deps.backlinks Index-Fassade (Bedarfs-Aufbau, Sicht, Puffer).
 * @param {Function} deps.isMarkdownPath Prüfer der Markdown-Endung.
 * @param {() => boolean} [deps.datenbankAktiv] Tor der Erweiterung «database»;
 *   fehlt es, gilt die Erweiterung als aus.
 * @param {(win: object, key: string) => string} deps.tForWindow Text in der Sprache des Fensters.
 * @param {Function} [deps.checkTarget] Prüfung gegen die geschützten Ordner (channel-guard.js).
 *
 * Optional und nicht von der Verdrahtung geliefert: `deps.leseListentrennzeichen`
 * (`() => string|null`) ersetzt die Auskunft des Betriebssystems, für Prüffälle.
 */
function registerDatabaseCsvExportIpc(handle, deps) {
  const { app, dialog, senderWindow, areaRootForEvent, backlinks, isMarkdownPath } = deps;
  const { datenbankAktiv, tForWindow, checkTarget } = deps;
  const torOffen = () => typeof datenbankAktiv === 'function' && datenbankAktiv() === true;

  // Die Auskunft des Betriebssystems (S16): aus den Mitteln, wenn dort eine
  // Funktion steht, sonst das gemeinsame Modul. Bewusst ohne Destrukturierung,
  // weil die Verdrahtung sie nicht liefert und ein Prüffall sie einschiebt.
  handle('database:csvVorgabe', async () => {
    if (!torOffen()) return { status: CSV_AUSGABE_CODES.unavailable };
    const trennzeichen = vorgabeTrennzeichen({
      app,
      leseListentrennzeichen: deps.leseListentrennzeichen,
    });
    return { status: 'ready', trennzeichen };
  });

  // Parameter `{ tabelle, trennzeichen, schutz }`, die Tabelle als Name oder
  // Pfad. Antwort `{ ok: true, datensaetze, datei }`, `{ ok: false, canceled: true }`
  // oder `{ ok: false, code }` mit einer Kennung aus CSV_AUSGABE_CODES.
  handle('database:exportCsv', async (event, params) => {
    if (!istObjekt(params) || !istText(params.tabelle)) return abgewiesen('unavailable');
    if (!CSV_AUSGABE_TRENNZEICHEN.includes(params.trennzeichen)) return abgewiesen('unavailable');
    if (typeof params.schutz !== 'boolean') return abgewiesen('unavailable');
    if (!torOffen()) return abgewiesen(CSV_AUSGABE_CODES.unavailable);
    const bereichsWurzel = areaRootForEvent(event);
    if (!bereichsWurzel) return abgewiesen(CSV_AUSGABE_CODES.unavailable);
    backlinks.ensureIndexForDemand(null, `${event.sender.id}:database`, bereichsWurzel);
    const { sicht } = backlinks.datenbankSicht(null, bereichsWurzel) || {};
    if (!sicht) return abgewiesen(CSV_AUSGABE_CODES.unavailable);
    const ziel = findeZielTabelle({ wurzel: bereichsWurzel, sicht, tabelle: params.tabelle });
    if (ziel === null || !tabelleZulaessig(bereichsWurzel, ziel, isMarkdownPath))
      return abgewiesen(CSV_AUSGABE_CODES.unavailable);

    const bestand = await leseTabellenBestand(fsp, ziel, params.tabelle);
    if (!bestand.ok && bestand.lage.code === LAGEN.teilPasstNicht)
      return abgewiesen(CSV_AUSGABE_CODES.teilPasstNicht, { datei: bestand.lage.datei });
    if (!bestand.ok) return abgewiesen(CSV_AUSGABE_CODES.lesenFehlgeschlagen);
    const unvollstaendig = teilFehltLage(bestand);
    if (unvollstaendig !== null)
      return abgewiesen(CSV_AUSGABE_CODES.teilFehlt, { datei: unvollstaendig.datei });
    const gefasst = csvZeilenAusBestand(bestand, { schutz: params.schutz });
    if (!gefasst.ok) return gefasst;

    const owner = senderWindow(event);
    const t = (key) => tForWindow(owner, key);
    // S6 sinngemäß: Ausgegeben wird der gespeicherte Stand. Trägt eine Datei
    // der Tabelle ungespeicherte Änderungen, sagt das der Dialog vorher.
    // 4T-003066: das Merkmal «ungespeichert», nicht das bloße Vorliegen eines Puffers.
    const ungespeichert = bestand.dateien.some((d) => backlinks.hatUngespeichertenStand(d.pfad));
    if (ungespeichert) {
      const antwort = await dialog.showMessageBox(owner || undefined, {
        type: 'warning',
        title: t('database.csvExport.title'),
        message: t('database.csvExport.unsavedMessage'),
        buttons: [t('database.csvExport.unsavedContinue'), t('dialog.cancel')],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      if (!antwort || antwort.response !== 0) return { ok: false, canceled: true };
    }

    const name = path.basename(ziel).replace(/\.[^.]+$/, '');
    // 4T-002957 (Zug 3E-000406): Ein Ziel in einem geschützten Ordner wird
    // gemeldet und der Dialog erneut geöffnet, wie bei «Speichern unter» mit
    // Bereich: Der zweite Vorschlag liegt in der Bereichs-Wurzel, nie im
    // abgewiesenen Ordner (Review-Befund Z3 vom 2026-11-22).
    let defaultPath = path.join(path.dirname(ziel), `${name}.csv`);
    let dateiPfad = null;
    while (dateiPfad === null) {
      const auswahl = await dialog.showSaveDialog(owner || undefined, {
        title: t('database.csvExport.title'),
        defaultPath,
        filters: [
          { name: t('database.csvExport.filterCsv'), extensions: ['csv'] },
          { name: t('dialog.filterAll'), extensions: ['*'] },
        ],
      });
      if (!auswahl || auswahl.canceled || !istText(auswahl.filePath)) {
        return { ok: false, canceled: true };
      }
      const gewaehlt = path.resolve(auswahl.filePath);
      const geschuetzt = await weiseGeschuetztesZielAb({
        checkTarget,
        dialog,
        owner,
        tForWindow,
        kanal: 'database:exportCsv',
        ziel: gewaehlt,
        umfang: 'write',
      });
      if (geschuetzt) defaultPath = path.join(bereichsWurzel, path.basename(gewaehlt));
      else dateiPfad = gewaehlt;
    }
    const text = writeCsv(gefasst.zeilen, { delimiter: params.trennzeichen });
    const geschrieben = await writeCsvFile(dateiPfad, text);
    if (!geschrieben.ok) return abgewiesen(CSV_AUSGABE_CODES.nichtSchreibbar);
    return { ok: true, datensaetze: gefasst.datensaetze, datei: path.basename(dateiPfad) };
  });
}

module.exports = {
  registerDatabaseCsvExportIpc,
  csvZeilenAusBestand,
  trennzeichenFuerRegion,
  dezimalzeichenFuerRegion,
  CSV_AUSGABE_CODES,
  CSV_AUSGABE_TRENNZEICHEN,
};
