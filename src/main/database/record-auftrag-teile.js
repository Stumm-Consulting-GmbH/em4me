// 4T-003494 (Bündel 3E-000508): Die Dateien einer geteilten Tabelle, soweit der
// Schreibweg sie vermisst oder ihr Verzeichnis braucht.
//
// **Warum anhalten.** Fehlt von einer geteilten Tabelle eine Datei, sieht der
// Schreibweg ihre Datensätze nicht. Eine Teilung legte eine neue Datei unter
// dem Namen der fehlenden an, Schlüssel und Kennungen entstünden doppelt, ein
// neues Feld verschöbe in der fehlenden Datei die Spalten, und ein Löschen
// übersähe den Verweis darin. Von der
// Steuerung entschieden am 2026-12-26 (Antwort 75) und von SC-026 A am selben
// Tag im Umfang festgelegt (Antwort 8): angehalten wird vor dem ersten
// Schreiben, die Meldung nennt die Datei, und was ohne Schaden geht, bleibt dem
// Anwender möglich. Ein automatischer Auftrag hält immer an, weil niemand
// zusieht.
//
// **Woran eine fehlende Datei zu erkennen ist.** Eine Lücke zeigen die Namen der
// übrigen Dateien; eine fehlende letzte Datei zeigt allein das Verzeichnis in
// der Begleitdatei der Kopf-Datei. Beide Fragen beantworten dieselben Funktionen
// wie beim Öffnen und Speichern eines geteilten Dokuments. Eine Tabelle ohne
// Verzeichnis arbeitet weiter wie bisher.
//
// **Warum die Teilung das Verzeichnis mitschreibt.** Ohne Verzeichnis bliebe
// die fehlende letzte Datei einer Tabelle, die allein über Aufträge wächst, für
// immer unbemerkt. Der Eintrag steht im Schreib-Plan und damit unter der Klammer
// des Absichts-Protokolls: Tabelle und Verzeichnis entstehen ganz oder gar nicht.
'use strict';

const path = require('node:path');

const {
  buildCatalog,
  fehlendeLautKatalog,
  getCatalog,
  setCatalog,
} = require('../../shared/document-assembly.js');
const {
  FIRST_PART_INDEX,
  buildPartBasename,
  parsePartBasename,
} = require('../../shared/document-parts.js');
const { mddPathFor } = require('../documents/document-parts-io.js');
const { lueckenIn } = require('../documents/teil-zugehoerigkeit.js');
const mddStore = require('../documents/mdd-store.js');
const { isWindowsPlatform } = require('../../shared/platform.js');
const { ART_ANLEGEN, LAGEN, befund } = require('./record-auftrag-pruefung.js');

const SCHREIBRECHT = 0o200;

// Eine schreibgeschützte Datei zu ersetzen verweigert nur Windows; andere
// Systeme fragen nach dem Recht am Ordner.
const nichtErsetzbar = (eintrag) => isWindowsPlatform() && (eintrag.mode & SCHREIBRECHT) === 0;

// Die Begleitdatei der Kopf-Datei: `text` ist `null`, wenn es keine gibt, und
// `container` ist `null`, wenn sie fehlt, unlesbar oder defekt ist; `geschuetzt`
// sagt, dass sie sich nicht ersetzen lässt. Gelesen wird
// allein eine gewöhnliche Datei: Hinter einer Verknüpfung stünde ein fremdes
// Verzeichnis, und das Schreiben ersetzte sie durch eine Datei mit dem Inhalt
// ihres Ziels, womöglich einer Historie außerhalb des Bereichs.
async function liesBegleitdatei(fsp, kopfPfad) {
  const pfad = mddPathFor(kopfPfad);
  const ohneInhalt = (fehlt) => ({ pfad, text: null, container: null, fehlt });
  let text;
  let geschuetzt = false;
  try {
    // Der Zugriff auf einen Paket-Inhalt im Speicher kennt kein `lstat` und keine
    // Verknüpfung (`paket-pruefung.js`); der Zugriff auf die Platte bietet es immer.
    if (typeof fsp.lstat === 'function') {
      const eintrag = await fsp.lstat(pfad);
      if (!eintrag.isFile()) return ohneInhalt(false);
      geschuetzt = nichtErsetzbar(eintrag);
    }
    text = await fsp.readFile(pfad, 'utf8');
  } catch (err) {
    // Ohne Code kommt der Fehler nicht aus dem Dateisystem, sondern aus dem
    // Programm, und bliebe hier ohne Spur.
    if (!err || !err.code) throw err;
    return ohneInhalt(err.code === 'ENOENT');
  }
  const gelesen = mddStore.parseContainer(text);
  return { pfad, text, container: gelesen.ok ? gelesen.container : null, fehlt: false, geschuetzt };
}

/**
 * Die Namen der Dateien, die einer geteilten Tabelle erkennbar fehlen.
 *
 * @param {object} fsp Dateizugriff.
 * @param {string} kopfPfad Pfad der Kopf-Datei.
 * @param {Array<string>} teilPfade Pfade der gefundenen Folgeteile.
 * @returns {Promise<Array<string>>} Dateinamen ohne Ordner, in Positions-Ordnung.
 */
async function fehlendeDateien(fsp, kopfPfad, teilPfade) {
  const { name, ext } = path.parse(kopfPfad);
  const teile = [{ index: FIRST_PART_INDEX }];
  for (const pfad of teilPfade) {
    const zerlegt = parsePartBasename(path.parse(pfad).name);
    if (zerlegt !== null) teile.push({ index: zerlegt.index });
  }
  const { container } = await liesBegleitdatei(fsp, kopfPfad);
  const katalog = container === null ? null : getCatalog(container);
  const positionen = new Set([...lueckenIn(teile), ...fehlendeLautKatalog(katalog, teile)]);
  return [...positionen]
    .sort((a, b) => a - b)
    .map((index) => buildPartBasename(name, index))
    .filter((basename) => basename !== null)
    .map((basename) => `${basename}${ext}`);
}

/**
 * Die Lage zu einem Bestand, dem eine Datei fehlt.
 *
 * @param {object} bestand Ergebnis von `leseTabellenBestand`.
 * @returns {object|null} Die Lage `teilFehlt` mit der ersten fehlenden Datei,
 *   `null` bei einem vollständigen Bestand.
 */
function teilFehltLage(bestand) {
  const fehlend = (bestand && bestand.fehlend) || [];
  if (fehlend.length === 0) return null;
  return befund(LAGEN.teilFehlt, { tabelle: bestand.tabelle, datei: fehlend[0] });
}

function datensatzIm(bestand, id) {
  for (const datei of bestand.dateien) if (datei.records.has(id)) return datei.records.get(id);
  return null;
}

/**
 * Welche Anweisungen halten an, weil ihrer Tabelle eine Datei fehlt?
 *
 * Automatisch hält jede an. Dem Anwender bleibt möglich, was die fehlende Datei
 * nicht berührt: einen vorhandenen Datensatz ändern, solange sein Schlüssel
 * bleibt, und ihn löschen. Ob sich der Schlüssel ändert, entscheidet die
 * Schlüssel-Regel (sie kennt auch den aufgelösten Wert eines Verweises), ob ein
 * Verweis gegen das Löschen steht, der Lösch-Schutz.
 *
 * @param {Array<object>} anweisungen Die Anweisungen des Auftrags.
 * @param {Map<string, object>} bestaende Gelesener Bestand je Tabellen-Angabe.
 * @param {boolean} automatisch Ob ein Workflow den Auftrag stellt.
 * @returns {Array<object>} Je angehaltener Anweisung eine Lage `teilFehlt`.
 */
function anhaltendeAnweisungen(anweisungen, bestaende, automatisch) {
  const lagen = [];
  for (const anweisung of anweisungen) {
    const bestand = bestaende.get(anweisung.tabelle);
    const lage = teilFehltLage(bestand);
    if (lage === null) continue;
    const record = anweisung.id === null ? null : datensatzIm(bestand, anweisung.id);
    if (automatisch || anweisung.art === ART_ANLEGEN || record === null)
      lagen.push({ ...lage, position: anweisung.position, id: anweisung.id });
  }
  return lagen;
}

/**
 * Ergänzt den Plan einer Teilung um das Verzeichnis der Dateien.
 *
 * Eine vorhandene Begleitdatei behält ihren übrigen Inhalt. Eine defekte oder
 * unlesbare, eine Verknüpfung und unter Windows eine schreibgeschützte bleiben
 * unberührt, dann entsteht kein Verzeichnis. Die Tabelle wird trotzdem
 * geschrieben; das Verzeichnis ergänzt sie nur.
 *
 * @param {object} fsp Dateizugriff.
 * @param {object} bestand Der gelesene Bestand der Tabelle.
 * @param {Array<{index: number, basename: string}>} teile Alle Teile nach der Teilung.
 * @returns {Promise<object|null>} Ein Eintrag des Schreib-Plans oder `null`.
 */
async function verzeichnisEintrag(fsp, bestand, teile) {
  const { pfad, text, container, fehlt, geschuetzt } = await liesBegleitdatei(fsp, bestand.pfad);
  if ((container === null && !fehlt) || geschuetzt) return null;
  const katalog = buildCatalog(path.parse(bestand.pfad).name, teile);
  const neu = mddStore.serializeContainer(
    setCatalog(container === null ? mddStore.emptyContainer() : container, katalog),
  );
  if (neu === text) return null;
  const eintrag = { pfad, tabelle: bestand.tabelle, gelesen: text, neu };
  return fehlt ? { ...eintrag, anlegen: true } : eintrag;
}

module.exports = {
  fehlendeDateien,
  teilFehltLage,
  anhaltendeAnweisungen,
  verzeichnisEintrag,
};
