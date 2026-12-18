// 4T-002635 (Epic 3E-000268, Story 4S-001208, S4, F3 A, F5 A, F6 A): die
// Fach-Logik des Einlesens einer CSV-Datei in eine Tabelle.
//
// Zuständigkeit in einem Satz: aus dem gelesenen Text einer CSV-Datei und der
// Definition einer Tabelle den Plan des Einlesens bilden, also Zuordnung der
// Spalten, Anlege-Anweisungen, abgewiesene Zeilen mit Grund und Signatur, und
// aus einem Plan die Datei der abgewiesenen Zeilen fassen. Ohne Electron, ohne
// Dialog und ohne Dateizugriff: Den Prüf-Lauf und die Texte reicht der Aufrufer
// herein, damit die Logik ohne Kanal prüfbar bleibt.
//
// **Zuordnung (F3 A, S8):** Kopfzeile gegen Feld-Namen ohne Beachtung von Groß-
// und Kleinschreibung, die Namen der Kopfzeile ohne Leerraum am Rand. Ohne
// Kopfzeile, mit doppelten Namen in ihr oder mit einem Format-Fehler des Lesers
// ist die Datei nicht einlesbar. Als Kopfzeile fehlend gilt eine erste Zeile, in
// der keine Zelle ein Feld oder die Kennungs-Spalte nennt.
//
// **Abweisung je Zeile (S4):** Eine Zeile mit abweichender Zellen-Zahl ist
// abgewiesen und geht nicht in den Prüf-Lauf. Die übrigen laufen als
// Anlege-Anweisungen eines Auftrags durch den Prüf-Lauf der Schreib-Schnittstelle;
// jede Zeile mit einer Lage ist abgewiesen, mit dem Text aller ihrer Lagen. Der
// Prüf-Lauf liefert nur die Lagen der ersten Stufe, die etwas findet; deshalb
// läuft er in Runden ohne die abgewiesenen Zeilen, bis keine neue Lage entsteht,
// höchstens so oft, wie es Zeilen gibt. Eine Lage ohne Position betrifft den
// ganzen Lauf und wird Meldung statt Abweisung.
//
// **Drei Nähte für die Folge-Tasks** (Punkt 9 des Auftrags):
//   (a) `schreibeZelle`: die Stelle, an der jede Zelle vor dem Prüf-Lauf
//       umgeschrieben wird; das Entschützen (F12 A) und seit 4T-002636 die
//       landesüblichen Schreibweisen. Der Zähler `umgeschrieben` im Plan
//       zählt über die Zeilen, die angelegt werden.
//   (b) `kennungDerZeile`: die Stelle, an der die Spalte `db-record` gelesen
//       wird; seit 4T-002637 gibt sie bei gesetztem Haken die mitgebrachte
//       Kennung in die Anlege-Anweisung (`mitgebrachteKennung`).
//   (c) das Angaben-Objekt `angaben`, seit 4T-002636 mit `zahlSchreibweise`,
//       seit 4T-002637 mit `kennungenUebernehmen`.
// Dazu die Stelle, an der eine Karteikarte ihren Namen bekommt
// (`karteiAngabeDerZeile`); die Namens-Bildung liegt seit 4T-002637 in
// `card-file-name.js`.
//
// **4T-002637 (F7 A, O9 B, F8 A):** Die Anweisungen stehen in der Reihenfolge
// der Datei, auch mit mitgebrachten Kennungen; dass keine gezogene Kennung eine
// spätere mitgebrachte belegt, sichert die Schreib-Schnittstelle beim Ziehen
// (`loeseSchritte`). In der Kartei-Form nennt jede Anweisung jedes Feld der
// Definition, auch mit leerem Wert, damit der Schlüssel allein aus der Datei
// kommt und nie aus dem Dateinamen.
'use strict';

const crypto = require('node:crypto');
const { parseCsv, CSV_DELIMITERS } = require('../../shared/csv/csv-reader.js');
const { writeCsv } = require('../../shared/csv/csv-writer.js');
const { unprotectCell } = require('../../shared/csv/csv-formula-guard.js');
const { DB_RECORD_KEY } = require('../../shared/database/behaelter.js');
const { istKarteiForm } = require('../../shared/database/table-definition.js');
const { anzeigeSpalte } = require('../../shared/database/record-identity.js');
const { loeseLageAuf } = require('../../shared/database/auftrag-text.js');
const {
  ZAHL_SCHREIBWEISEN,
  erkenneZahlSchreibweise,
  schreibeUm,
} = require('../../shared/database/schreibweisen.js');
const { kennungFuer, nummerAus } = require('../../shared/database/record-identity.js');
const { zellWert } = require('../../shared/database/record-values.js');
const { mitgebrachteKennung } = require('./csv-import-kennungen.js');
const { NAMENS_ARTEN, erzeugeNamensVergabe } = require('./card-file-name.js');

// Die Angaben, die die Kanäle Plan und Anwenden annehmen (Naht c): die
// Zahlen-Schreibweise der Datei (4T-002636), `'komma'` oder `'punkt'`; fehlt
// sie, gilt die Erkennung. Dazu (4T-002637) `kennungenUebernehmen`, ein
// Wahrheitswert; fehlt er, gilt «nicht übernehmen». Eine unbekannte Angabe und
// ein unbekannter Wert werden abgewiesen, nicht übergangen.
const CSV_EINLESEN_ANGABEN = Object.freeze(['zahlSchreibweise', 'kennungenUebernehmen']);

// Die Typen, deren Zellen vor dem Prüf-Lauf in die Speicher-Schreibweise
// gebracht werden (4T-002636, F4 B).
const UMSCHREIB_TYPEN = new Set(['number', 'date', 'time', 'boolean']);

// Höchstens so viele Fälle je Grund nennen Vorschau und Bericht.
const FAELLE_JE_GRUND = 5;

// Die Text-Schlüssel, die dieses Modul selbst braucht.
const TEXTE = Object.freeze({
  zellenZahl: 'database.csvImport.reason.cellCount',
  keineKopfzeile: 'database.csvImport.format.noHeader',
  kopfDoppelt: 'database.csvImport.format.duplicateHeader',
  unclosedQuote: 'database.csvImport.format.unclosedQuote',
  charAfterQuote: 'database.csvImport.format.charAfterQuote',
  spalteZeile: 'database.csvImport.rejectedFile.lineColumn',
  spalteGrund: 'database.csvImport.rejectedFile.reasonColumn',
});

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function setze(text, angaben) {
  let ergebnis = String(text);
  for (const [name, wert] of Object.entries(angaben || {})) {
    ergebnis = ergebnis.split(`{${name}}`).join(String(wert));
  }
  return ergebnis;
}

/**
 * Prüft das Angaben-Objekt der Kanäle Plan und Anwenden (Naht c).
 *
 * @param {unknown} angaben
 * @returns {boolean} Wahr, wenn es ein einfaches Objekt nur mit bekannten Angaben ist.
 */
function angabenZulaessig(angaben) {
  if (!istObjekt(angaben)) return false;
  if (!Object.keys(angaben).every((name) => CSV_EINLESEN_ANGABEN.includes(name))) return false;
  const zahl = angaben.zahlSchreibweise;
  const kennungen = angaben.kennungenUebernehmen;
  if (kennungen !== undefined && typeof kennungen !== 'boolean') return false;
  return zahl === undefined || ZAHL_SCHREIBWEISEN.includes(zahl);
}

/**
 * Trägt die Tabelle ein Feld namens `db-record` (S13)?
 *
 * @param {Array<{name: string}>} felder
 * @returns {boolean}
 */
function hatKennungsFeld(felder) {
  const reserviert = DB_RECORD_KEY.toLowerCase();
  return (felder || []).some((feld) => String(feld.name).toLowerCase() === reserviert);
}

/**
 * Ordnet die Spalten der Kopfzeile den Feldern zu (F3 A).
 *
 * @param {string[]} kopf Zellen der Kopfzeile.
 * @param {Array<{name: string}>} felder Felder der Definition.
 * @returns {{spalten: Array<{name: string, art: string, feld: object|null}>,
 *   felderOhneSpalte: string[], kopfDoppelt: string[], hatKopfzeile: boolean}}
 */
function ordneZu(kopf, felder) {
  const karte = new Map(felder.map((feld) => [String(feld.name).toLowerCase(), feld]));
  const gesehen = new Map();
  const kopfDoppelt = [];
  const belegt = new Set();
  const spalten = kopf.map((roh) => {
    // 4T-002688: Die Kopfzelle wird vor der Zuordnung entschützt, weil das
    // Ausgeben sie mit gesetztem Haken schützt.
    const name = unprotectCell(String(roh).trim());
    const klein = name.toLowerCase();
    if (name !== '') {
      if (gesehen.has(klein) && !kopfDoppelt.includes(gesehen.get(klein)))
        kopfDoppelt.push(gesehen.get(klein));
      if (!gesehen.has(klein)) gesehen.set(klein, name);
    }
    if (klein === DB_RECORD_KEY) return { name, art: 'kennung', feld: null };
    const feld = karte.get(klein) || null;
    if (feld === null) return { name, art: 'ohneFeld', feld: null };
    belegt.add(klein);
    return { name, art: 'feld', feld };
  });
  const felderOhneSpalte = felder
    .filter((feld) => !belegt.has(String(feld.name).toLowerCase()))
    .map((feld) => String(feld.name));
  const hatKopfzeile = spalten.some((spalte) => spalte.art !== 'ohneFeld');
  return { spalten, felderOhneSpalte, kopfDoppelt, hatKopfzeile };
}

/**
 * Naht (a): Schreibt eine Zelle vor dem Prüf-Lauf um. Jede Zelle wird zuerst
 * entschützt (F12 A, seit 4T-002688 symmetrisch zum Ausgeben auch bei Verweis-
 * und den übrigen Typen): Das Hochkomma fällt nur vor einem Auslöser, und
 * einen gültigen Wert der Typen mit eigener Auslegung schützt das Ausgeben nie.
 * Text-Typen behalten danach ihre Leerzeichen; Zahl, Datum, Uhrzeit und
 * Wahrheitswert laufen durch den Umschreiber (4T-002636, F4 B) und danach wie
 * jeder Wert durch den Prüf-Lauf; alle übrigen Typen bleiben, wie sie stehen.
 *
 * @param {{type?: string, name: string}} feld Das Feld der Spalte.
 * @param {string} roh Der Wortlaut der Zelle.
 * @param {{zahlSchreibweise?: string|null}} kontext Die geltende
 *   Zahlen-Schreibweise der Datei.
 * @returns {{wert: string, umgeschrieben: boolean}}
 */
function schreibeZelle(feld, roh, kontext) {
  const typ = feld.type || 'string';
  const wert = unprotectCell(roh);
  if (UMSCHREIB_TYPEN.has(typ))
    return schreibeUm(typ, wert, { zahlSchreibweise: kontext ? kontext.zahlSchreibweise : null });
  return { wert, umgeschrieben: false };
}

/**
 * Naht (b): die Kennung, die eine Zeile mitbringt (4T-002637, F7 A, O9 B).
 * Ohne den Haken wird die Spalte `db-record` übergangen.
 *
 * @param {string} roh Der Wortlaut der Kennungs-Zelle.
 * @param {object} angaben Die Angaben des Kanals.
 * @param {Set<string>|null} [geloeschte] Kennungen mit Lösch-Beleg.
 * @returns {{id: string|null, wegenLoeschBeleg: boolean}}
 */
function kennungDerZeile(roh, angaben, geloeschte = null) {
  return mitgebrachteKennung(roh, angaben, geloeschte);
}

/**
 * Die Angabe `karteikarte` einer Anlege-Anweisung in der Kartei-Form (F8 A):
 * der Name aus dem Anzeige-Wert nach der Regel in `card-file-name.js`, sonst die
 * Kennung; ohne Kennung bildet die Schreib-Schnittstelle den Namen aus der
 * gezogenen (`{ nameAusKennung: true }`).
 *
 * @param {object} definition Die Definition der Tabelle.
 * @param {Object<string, string>} werte Die Werte der Anweisung nach Feld-Namen.
 * @param {{vergib: Function}} vergabe Die Namens-Vergabe des Plans.
 * @param {string|null} kennung Die mitgebrachte Kennung, sonst null.
 * @returns {{angabe: object, anzeige: string, art: string}}
 */
function karteiAngabeDerZeile(definition, werte, vergabe, kennung) {
  const spalte = anzeigeSpalte(definition);
  const klein = spalte === null ? null : spalte.toLowerCase();
  const treffer =
    klein === null ? undefined : Object.keys(werte).find((name) => name.toLowerCase() === klein);
  const anzeige = treffer === undefined ? '' : werte[treffer].trim();
  const normal = kennung === null ? null : kennungFuer(nummerAus(kennung));
  const { name, art } = vergabe.vergib({ anzeigeWert: anzeige, kennung: normal });
  return { angabe: name === null ? { nameAusKennung: true } : { name }, anzeige, art };
}

// Die Anlege-Anweisung einer Zeile.
function anweisungDerZeile(zeile, zuordnung, p, kontext, vergabe) {
  const werte = {};
  let umgeschrieben = 0;
  let kennung = { id: null, wegenLoeschBeleg: false };
  const vorgaben = p.vorgaben || {};
  // Schritt 3: In der Kartei-Form nennt die Anweisung jedes Feld, auch leer.
  const kartei = istKarteiForm(p.definition);
  if (kartei) for (const feld of p.felder) werte[feld.name] = '';
  zuordnung.spalten.forEach((spalte, index) => {
    const roh = zeile.cells[index];
    if (spalte.art === 'kennung') kennung = kennungDerZeile(roh, p.angaben, vorgaben.geloeschte);
    if (spalte.art !== 'feld') return;
    const ergebnis = schreibeZelle(spalte.feld, roh, kontext);
    if (ergebnis.umgeschrieben) umgeschrieben += 1;
    werte[spalte.feld.name] = ergebnis.wert;
  });
  const anweisung = { tabelle: p.tabelle, art: 'create', werte };
  if (kennung.id !== null) anweisung.id = kennung.id;
  let name = null;
  if (kartei) {
    name = karteiAngabeDerZeile(p.definition, werte, vergabe, kennung.id);
    anweisung.karteikarte = name.angabe;
  }
  return { anweisung, umgeschrieben, wegenLoeschBeleg: kennung.wegenLoeschBeleg, name };
}

// Die Abweichungen der Dateinamen vom Anzeige-Wert je Art, mit den ersten Fällen.
function namensAbweichungen(angenommen) {
  const gruppen = new Map();
  for (const eintrag of angenommen) {
    if (!eintrag.name || eintrag.name.art === NAMENS_ARTEN.anzeige) continue;
    const { art, anzeige, angabe } = eintrag.name;
    if (!gruppen.has(art)) gruppen.set(art, { art, anzahl: 0, faelle: [] });
    const gruppe = gruppen.get(art);
    gruppe.anzahl += 1;
    if (gruppe.faelle.length < FAELLE_JE_GRUND)
      gruppe.faelle.push({ zeile: eintrag.zeile, anzeige, datei: angabe.name || null });
  }
  return [...gruppen.values()];
}

/**
 * Die mehrdeutigen Zellen der Zahl-Felder (4T-002675): Eine Zelle ist
 * mehrdeutig, wenn der Umschreiber sie mit Dezimalkomma und mit Dezimalpunkt
 * verschieden liest und beide Lesarten die Prüfung als Zahl der
 * Schreib-Schnittstelle bestehen. Bestimmt über diese Rechnung und kein eigenes
 * Muster, damit die Regel dem Umschreiber folgt.
 *
 * @param {string[]} werte Die Rohwerte der Zellen der Zahl-Felder.
 * @returns {{anzahl: number, beispiel: {roh: string, punkt: string, komma: string}}|null}
 *   null ohne mehrdeutige Zelle; das Beispiel ist die erste mehrdeutige Zelle.
 */
function mehrdeutigeZellen(werte) {
  let anzahl = 0;
  let beispiel = null;
  for (const roh of werte) {
    const punkt = schreibeUm('number', roh, { zahlSchreibweise: 'punkt' }).wert;
    const komma = schreibeUm('number', roh, { zahlSchreibweise: 'komma' }).wert;
    if (punkt === komma) continue;
    if (zellWert('number', punkt).error !== null || zellWert('number', komma).error !== null)
      continue;
    anzahl += 1;
    if (beispiel === null) beispiel = { roh, punkt, komma };
  }
  return anzahl === 0 ? null : { anzahl, beispiel };
}

// Vorschlag und Herkunft nach der Regel aus 4T-002675, in dieser Reihenfolge:
// eindeutiger Hinweis der Datei; Kennungs-Spalte (Austausch-Format der
// Anwendung, Speicher-Schreibweise mit Dezimalpunkt); ohne beides bei einer
// mehrdeutigen Zelle oder widersprüchlichen Hinweisen kein Vorschlag; sonst
// die Region.
function vorschlagDer(erkannt, hatKennung, mehrdeutig, widerspruch, region) {
  if (erkannt.schreibweise) return { vorschlag: erkannt.schreibweise, herkunft: 'datei' };
  if (hatKennung) return { vorschlag: 'punkt', herkunft: 'austausch' };
  if (mehrdeutig !== null || widerspruch) return { vorschlag: null, herkunft: null };
  return { vorschlag: ZAHL_SCHREIBWEISEN.includes(region) ? region : 'punkt', herkunft: 'region' };
}

/**
 * Die Zahlen-Schreibweise der Datei (4T-002636, Schritt 2; Regel seit
 * 4T-002675): erkannt über die Rohwerte aller Zellen der Zahl-Felder der ganzen
 * Datei, auch der Zeilen, die später abgewiesen werden. Ohne eindeutigen
 * Hinweis gilt für eine Datei mit Kennungs-Spalte der Dezimalpunkt; ohne sie
 * verlangt eine mehrdeutige Zelle oder ein Widerspruch die Wahl (`wahlNoetig`,
 * kein Vorschlag), sonst gilt die Region. Eine Angabe des Kanals schlägt alles.
 * Gesammelt wird in einer Schleife, nie gespreizt, weil die Zahl der Zellen an
 * der Datei hängt.
 *
 * @returns {{wert: string|null, vorschlag: string|null,
 *   herkunft: 'datei'|'austausch'|'region'|null, widerspruch: boolean,
 *   wahlNoetig: boolean, mehrdeutig: {anzahl: number,
 *   beispiel: {roh: string, punkt: string, komma: string}}|null}|null} null,
 *   wenn kein Zahl-Feld eine Spalte hat. `wert` ist null, solange die Wahl
 *   nötig und nicht getroffen ist.
 */
function zahlSchreibweiseDer(zeilen, zuordnung, angaben, region) {
  const spalten = [];
  zuordnung.spalten.forEach((spalte, index) => {
    if (spalte.art === 'feld' && spalte.feld.type === 'number') spalten.push(index);
  });
  if (spalten.length === 0) return null;
  // 4T-002688: entschützt gesammelt, damit Erkennung, Zählung der mehrdeutigen
  // Zellen und Umschreiber (`schreibeZelle`) denselben Wert sehen; «'-1.234»
  // würde sonst übergangen und danach still nach der Region gelesen.
  const werte = [];
  for (const zeile of zeilen) {
    for (const index of spalten) {
      if (zeile.cells[index] !== undefined) werte.push(unprotectCell(zeile.cells[index]));
    }
  }
  const erkannt = erkenneZahlSchreibweise(werte);
  const widerspruch = erkannt.komma > 0 && erkannt.punkt > 0;
  // Gezählt nur ohne eindeutigen Hinweis; mit ihm gilt Fall 1 unverändert.
  const mehrdeutig = erkannt.schreibweise ? null : mehrdeutigeZellen(werte);
  const hatKennung = zuordnung.spalten.some((spalte) => spalte.art === 'kennung');
  const { vorschlag, herkunft } = vorschlagDer(
    erkannt,
    hatKennung,
    mehrdeutig,
    widerspruch,
    region,
  );
  const gewaehlt = angaben ? angaben.zahlSchreibweise : undefined;
  return {
    wert: ZAHL_SCHREIBWEISEN.includes(gewaehlt) ? gewaehlt : vorschlag,
    vorschlag,
    herkunft,
    widerspruch,
    wahlNoetig: vorschlag === null,
    mehrdeutig,
  };
}

/**
 * Fährt die Runden des Prüf-Laufs über die Kandidaten (S4).
 *
 * @returns {Promise<{meldungen: object[]}>} Die Kandidaten tragen danach
 *   `lagen`, wenn sie abgewiesen sind.
 */
async function pruefeInRunden(kandidaten, bereichsWurzel, pruefe) {
  const meldungen = [];
  for (let runde = 0; runde <= kandidaten.length; runde += 1) {
    const offen = kandidaten.filter((k) => k.lagen === null);
    if (offen.length === 0) break;
    const ergebnis = await pruefe(bereichsWurzel, { anweisungen: offen.map((k) => k.anweisung) });
    if (ergebnis && ergebnis.ok === true) break;
    const lagen = ergebnis && Array.isArray(ergebnis.lagen) ? ergebnis.lagen : [];
    let neu = 0;
    for (const lage of lagen) {
      const kandidat = Number.isInteger(lage.position) ? offen[lage.position] : undefined;
      if (kandidat === undefined) {
        meldungen.push(lage);
        continue;
      }
      if (kandidat.neueLagen === undefined) kandidat.neueLagen = [];
      kandidat.neueLagen.push(lage);
    }
    for (const kandidat of offen) {
      if (kandidat.neueLagen === undefined) continue;
      kandidat.lagen = kandidat.neueLagen;
      delete kandidat.neueLagen;
      neu += 1;
    }
    if (lagen.length === 0 && meldungen.length === 0)
      meldungen.push({ code: ergebnis && ergebnis.code });
    if (meldungen.length > 0 || neu === 0) break;
  }
  return { meldungen };
}

/**
 * Bildet den Plan des Einlesens.
 *
 * @param {object} p Parameter.
 * @param {string} p.text Der gelesene Text der Datei.
 * @param {string} p.trennzeichen Eines der Zeichen aus CSV_DELIMITERS.
 * @param {string} p.bereichsWurzel Wurzel des Bereichs.
 * @param {string} p.tabelle Die Tabelle, wie die Anweisungen sie nennen.
 * @param {object} p.definition Die Definition der Tabelle.
 * @param {Array<object>} p.felder Die Felder der Definition.
 * @param {object} p.angaben Die Angaben des Kanals (Naht c).
 * @param {'komma'|'punkt'} [p.regionSchreibweise] Die Zahlen-Schreibweise der
 *   Region, der Rückfall ohne eindeutigen Hinweis in der Datei.
 * @param {{geloeschte?: Set<string>, belegteDateinamen?: string[]}} [p.vorgaben]
 *   Vor dem Plan gelesen (4T-002637, `leseEinleseVorgaben`): Kennungen mit
 *   Lösch-Beleg und die belegten Dateinamen im Ordner einer Kartei-Tabelle.
 * @param {(wurzel: string, auftrag: object) => Promise<object>} p.pruefe Der Prüf-Lauf.
 * @param {(key: string) => string} p.t Text in der Sprache des Fensters.
 * @returns {Promise<object>} Der Plan; `sicht()` liefert die Form für die Anzeige.
 */
async function bildePlan(p) {
  if (!CSV_DELIMITERS.includes(p.trennzeichen))
    throw new TypeError('bildePlan: unbekanntes Trennzeichen');
  const umgebung = { t: p.t };
  const text = (lage) => loeseLageAuf(lage, umgebung).text;
  const gelesen = parseCsv(p.text, { delimiter: p.trennzeichen });
  const plan = {
    trennzeichen: p.trennzeichen,
    kopf: gelesen.rows.length > 0 ? gelesen.rows[0].cells : [],
    formatFehler: gelesen.errors.map((f) => ({
      zeile: f.line,
      text: p.t(TEXTE[f.code] || TEXTE.unclosedQuote),
    })),
    spalten: [],
    felderOhneSpalte: [],
    angenommen: [],
    abgewiesen: [],
    meldungen: [],
    zahlSchreibweise: null,
    umgeschrieben: 0,
    // 4T-002637: Kennungen und Dateinamen der Karteikarten.
    kennungenUebernehmen: !!(p.angaben && p.angaben.kennungenUebernehmen === true),
    kennungen: { uebernommen: 0, neuWegenLoeschBeleg: 0 },
    namen: [],
    // 4T-002675: falsch, wenn die Zeilen ohne gewählte Zahlen-Schreibweise
    // nicht gebildet und nicht geprüft wurden.
    geprueft: true,
  };
  const zuordnung = ordneZu(plan.kopf, p.felder);
  plan.spalten = zuordnung.spalten.map(({ name, art, feld }) => ({
    name,
    art,
    feld: feld ? String(feld.name) : null,
  }));
  plan.felderOhneSpalte = zuordnung.felderOhneSpalte;
  if (gelesen.rows.length === 0 || !zuordnung.hatKopfzeile)
    plan.formatFehler.push({ zeile: 1, text: p.t(TEXTE.keineKopfzeile) });
  if (zuordnung.kopfDoppelt.length > 0)
    plan.formatFehler.push({
      zeile: 1,
      text: setze(p.t(TEXTE.kopfDoppelt), { namen: zuordnung.kopfDoppelt.join(', ') }),
    });
  if (plan.formatFehler.length > 0) return abschluss(plan);

  const zeilen = gelesen.rows.slice(1);
  plan.zahlSchreibweise = zahlSchreibweiseDer(zeilen, zuordnung, p.angaben, p.regionSchreibweise);
  // 4T-002675: Ist die Wahl nötig und nicht getroffen, wird keine Zeile
  // gebildet und nichts geprüft; die Listen bleiben leer, der Plan ist nicht
  // einlesbar.
  if (plan.zahlSchreibweise && plan.zahlSchreibweise.wert === null) {
    plan.geprueft = false;
    return abschluss(plan);
  }
  const kontext = { zahlSchreibweise: plan.zahlSchreibweise && plan.zahlSchreibweise.wert };
  const vergabe = erzeugeNamensVergabe((p.vorgaben && p.vorgaben.belegteDateinamen) || []);
  const kandidaten = [];
  for (const zeile of zeilen) {
    if (zeile.cells.length !== plan.kopf.length) {
      const grund = setze(p.t(TEXTE.zellenZahl), {
        n: zeile.cells.length,
        m: plan.kopf.length,
      });
      plan.abgewiesen.push({ zeile: zeile.line, zellen: zeile.cells, grund });
      continue;
    }
    const gebildet = anweisungDerZeile(zeile, zuordnung, p, kontext, vergabe);
    // 4T-002637: in der Reihenfolge der Datei, auch mit mitgebrachten Kennungen.
    kandidaten.push({ zeile, ...gebildet, lagen: null });
  }
  const { meldungen } = await pruefeInRunden(kandidaten, p.bereichsWurzel, p.pruefe);
  plan.meldungen = meldungen.map(text);
  const angenommen = [];
  for (const kandidat of kandidaten) {
    if (kandidat.lagen === null) {
      // Gezählt wird nur über die Zeilen, die angelegt werden (4T-002636).
      plan.umgeschrieben += kandidat.umgeschrieben;
      if (kandidat.anweisung.id !== undefined) plan.kennungen.uebernommen += 1;
      if (kandidat.wegenLoeschBeleg) plan.kennungen.neuWegenLoeschBeleg += 1;
      plan.angenommen.push({ zeile: kandidat.zeile.line, anweisung: kandidat.anweisung });
      angenommen.push({ zeile: kandidat.zeile.line, name: kandidat.name });
      continue;
    }
    plan.abgewiesen.push({
      zeile: kandidat.zeile.line,
      zellen: kandidat.zeile.cells,
      grund: kandidat.lagen.map(text).join(' '),
    });
  }
  plan.abgewiesen.sort((a, b) => a.zeile - b.zeile);
  angenommen.sort((a, b) => a.zeile - b.zeile);
  plan.namen = namensAbweichungen(angenommen);
  return abschluss(plan);
}

// Gruppen je Grund, Einlesbarkeit und Signatur.
function abschluss(plan) {
  const gruppen = new Map();
  for (const eintrag of plan.abgewiesen) {
    if (!gruppen.has(eintrag.grund))
      gruppen.set(eintrag.grund, { grund: eintrag.grund, anzahl: 0, faelle: [] });
    const gruppe = gruppen.get(eintrag.grund);
    gruppe.anzahl += 1;
    if (gruppe.faelle.length < FAELLE_JE_GRUND) gruppe.faelle.push(eintrag.zeile);
  }
  plan.gruende = [...gruppen.values()];
  plan.einlesbar =
    plan.formatFehler.length === 0 && plan.meldungen.length === 0 && plan.angenommen.length > 0;
  plan.signatur = crypto
    .createHash('sha256')
    .update(
      JSON.stringify([
        plan.trennzeichen,
        plan.zahlSchreibweise ? plan.zahlSchreibweise.wert : null,
        plan.kennungenUebernehmen,
        plan.spalten,
        plan.formatFehler,
        plan.meldungen,
        plan.angenommen,
        plan.abgewiesen.map((e) => [e.zeile, e.grund]),
      ]),
    )
    .digest('hex');
  return plan;
}

/**
 * Die Form des Plans für den Anzeige-Prozess: Zahlen, Gründe mit den ersten
 * Fällen, Zuordnung; ohne Werte der Zeilen und ohne Pfad.
 *
 * @param {object} plan Ergebnis von `bildePlan`.
 * @returns {object}
 */
function planSicht(plan) {
  return {
    trennzeichen: plan.trennzeichen,
    formatFehler: plan.formatFehler,
    spalten: plan.spalten,
    felderOhneSpalte: plan.felderOhneSpalte,
    angelegt: plan.angenommen.length,
    abgewiesen: plan.abgewiesen.length,
    gruende: plan.gruende,
    meldungen: plan.meldungen,
    zahlSchreibweise: plan.zahlSchreibweise,
    umgeschrieben: plan.umgeschrieben,
    // 4T-002637: Der Haken wird nur angeboten, wenn die Datei die Spalte trägt.
    kennungsSpalte: plan.spalten.some((spalte) => spalte.art === 'kennung'),
    kennungenUebernehmen: plan.kennungenUebernehmen,
    kennungen: plan.kennungen,
    namen: plan.namen,
    // 4T-002675: falsch, solange die nötige Wahl der Zahlen-Schreibweise fehlt.
    geprueft: plan.geprueft,
    einlesbar: plan.einlesbar,
    signatur: plan.signatur,
  };
}

/**
 * Fasst die Datei der abgewiesenen Zeilen: die Kopfzeile der Quelle, je
 * abgewiesene Zeile ihre Zellen im ursprünglichen Wortlaut, ohne neues
 * Schutz-Zeichen, am Ende die Spalten für Zeilennummer und Grund. Eine Zeile
 * mit zu wenigen Zellen wird mit leeren Zellen auf die Breite der Kopfzeile
 * aufgefüllt, damit die zwei Spalten unter ihrer Überschrift stehen.
 *
 * @param {object} plan Ergebnis von `bildePlan`.
 * @param {(key: string) => string} t Text in der Sprache des Fensters.
 * @returns {string} CSV-Text im Trennzeichen der Quelle.
 */
function abgewieseneAlsCsv(plan, t) {
  const breite = plan.kopf.length;
  const zeilen = [[...plan.kopf, t(TEXTE.spalteZeile), t(TEXTE.spalteGrund)]];
  for (const eintrag of plan.abgewiesen) {
    const zellen = [...eintrag.zellen];
    while (zellen.length < breite) zellen.push('');
    zeilen.push([...zellen, String(eintrag.zeile), eintrag.grund]);
  }
  return writeCsv(zeilen, { delimiter: plan.trennzeichen });
}

module.exports = {
  CSV_EINLESEN_ANGABEN,
  FAELLE_JE_GRUND,
  angabenZulaessig,
  hatKennungsFeld,
  ordneZu,
  schreibeZelle,
  kennungDerZeile,
  karteiAngabeDerZeile,
  bildePlan,
  planSicht,
  abgewieseneAlsCsv,
};
