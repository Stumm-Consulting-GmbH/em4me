// 4T-002769 (Epic 3E-000269, Entwurf A1; Schritt 0, Punkt 3): alle Dateien
// einer Tabelle, je Rolle.
//
// Zuständigkeit in einem Satz: zu einer Kopf-Datei sagen, welche Dateien der
// Platte zu ihrer Tabelle gehören, nämlich die Kopf-Datei, ihre Folge-Segmente,
// ihre Karteikarten und die Beleg-Dateien. Das Ausgeben als Paket stellt daraus
// den Inhalt zusammen; das Einlesen und die Änderungsbelege im Paket benutzen
// dieselbe Antwort, damit «die Dateien einer Tabelle» an einer Stelle steht.
//
// **Ein Weg, nicht zwei.** Kopf-Datei, Folge-Segmente und Karteikarten kommen
// aus dem Bestand der Schreib-Schnittstelle (`leseTabellenBestand`): Folge-
// Segmente über `scanOwnParts`, gesucht nur, wenn die Kopf-Datei eine
// Teil-Zeile trägt, und Karteikarten aus dem Ordner der Tabelle nach derselben
// Regel wie dort. Was der Bestand nicht als Datei der Tabelle führt, führt auch
// diese Auskunft nicht; ein zweiter Such-Weg könnte eine andere Antwort geben
// als die, gegen die geschrieben und geprüft wird.
//
// **Beleg-Dateien** bildet `belegPfadFuer` je Bezugs-Datei. In der
// Tabellen-Form gibt es genau eine, die der Kopf-Datei: Der Beleg eines
// Datensatzes in einem Folge-Segment geht an sie (Schritt 0, Punkt 3). In der
// Kartei-Form die der Tabellen-Datei und je Karteikarte eine. Ob eine
// Beleg-Datei auf der Platte liegt, sagt die Angabe `vorhanden`; der Pfad wird
// auch genannt, wenn sie fehlt, weil der Aufrufer ihn dann anlegen kann.
//
// Pfade gibt es zweifach: absolut (`pfad`) und relativ zur Bereichs-Wurzel mit
// Schrägstrich (`relativ`), wie ein Paket sie trägt.
//
// Liest nur, schreibt nie. Fehler kommen als `{ ok: false, code, error }` aus
// einem geschlossenen Katalog und nie als Wurf; ein verletzter Aufruf-Vertrag
// wirft einen TypeError.
'use strict';

const path = require('node:path');

const { isInsideArea } = require('../area/area-path.js');
const { leseTabellenBestand } = require('./record-auftrag-bestand.js');
const { teilFehltLage } = require('./record-auftrag-teile.js');
const { LAGEN } = require('./record-auftrag-pruefung.js');
const { belegPfadFuer } = require('./change-log.js');
const { tabellenName } = require('./table-catalog.js');
const { istKarteiForm } = require('../../shared/database/table-definition.js');

/** Die Rollen einer Datei der Tabelle. */
const TABELLEN_ROLLEN = Object.freeze({
  kopf: 'kopf',
  segment: 'segment',
  karteikarte: 'karteikarte',
  beleg: 'beleg',
});

/** Die beiden Ablage-Formen. */
const ABLAGE_FORMEN = Object.freeze({ tabelle: 'tabelle', kartei: 'kartei' });

// Der Fehler-Katalog ist geschlossen. Der Text ist Entwickler-Text.
const FEHLER = Object.freeze({
  ausserhalb: 'Eine Datei der Tabelle liegt nicht im Bereich.',
  keineTabelle: 'Die Datei trägt keine Definition einer Tabelle.',
  lesenFehlgeschlagen: 'Eine Datei der Tabelle ließ sich nicht lesen.',
  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117).
  teilPasstNicht:
    'Eine Datei gehört nach ihrem Namen zu dieser Tabelle, nach ihrem Dateikopf aber nicht.',
  // 4T-003494: `pfad` nennt die fehlende Datei.
  teilFehlt: 'Von dieser geteilten Tabelle fehlt eine Datei.',
});

function fehler(code, angaben = {}) {
  return { ok: false, code, error: FEHLER[code], pfad: null, grund: null, ...angaben };
}

/**
 * Der Pfad relativ zur Bereichs-Wurzel mit Schrägstrich, oder null, wenn er
 * nicht im Bereich liegt.
 *
 * @param {string} wurzel Bereichs-Wurzel.
 * @param {string} absolut Absoluter Pfad.
 * @returns {string|null}
 */
function relativerPfad(wurzel, absolut) {
  if (!isInsideArea(wurzel, absolut)) return null;
  const relativ = path.relative(path.resolve(wurzel), path.resolve(absolut));
  if (relativ === '') return null;
  return relativ.split(path.sep).join('/');
}

function alsText(err) {
  return err && err.message ? err.message : String(err);
}

// Liegt die Datei auf der Platte? Fehlen ist eine Antwort, jeder andere Fehler
// beim Nachsehen nicht.
async function vorhanden(fsp, pfad) {
  try {
    await fsp.stat(pfad);
    return { ok: true, vorhanden: true };
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR'))
      return { ok: true, vorhanden: false };
    return { ok: false, grund: alsText(err) };
  }
}

// Eine Datei des Bestands als Eintrag der Antwort.
function eintrag(wurzel, datei, rolle) {
  const relativ = relativerPfad(wurzel, datei.pfad);
  return relativ === null ? null : { pfad: datei.pfad, relativ, rolle, text: datei.text };
}

/**
 * Alle Dateien einer Tabelle, je Rolle.
 *
 * @param {object} p Parameter.
 * @param {object} p.fsp Dateizugriff mit `readFile` und `stat`; **Pflicht**.
 * @param {string} p.wurzel Bereichs-Wurzel.
 * @param {string} p.kopf Absoluter Pfad der Kopf-Datei.
 * @returns {Promise<{ok: true, name: string, form: 'tabelle'|'kartei',
 *   datensaetze: number, kopf: object, segmente: Array<object>,
 *   karteikarten: Array<object>, belege: Array<object>}
 *   |{ok: false, code: string, error: string, pfad: string|null, grund: string|null}>}
 *   `kopf`, `segmente` und `karteikarten` tragen je Datei `{pfad, relativ,
 *   rolle, text}` mit dem gelesenen Text; `belege` je Bezugs-Datei `{pfad,
 *   relativ, rolle, bezug, vorhanden}` mit `bezug` als relativem Pfad der
 *   Bezugs-Datei. `datensaetze` zählt die verschiedenen Kennungen.
 */
async function dateienDerTabelle({ fsp, wurzel, kopf }) {
  if (!fsp || typeof fsp.readFile !== 'function' || typeof fsp.stat !== 'function')
    throw new TypeError('dateienDerTabelle: fsp ist Pflicht und muss readFile und stat tragen');
  if (typeof wurzel !== 'string' || wurzel === '' || typeof kopf !== 'string' || kopf === '')
    throw new TypeError('dateienDerTabelle: wurzel und kopf sind Pflicht');
  if (relativerPfad(wurzel, kopf) === null) return fehler('ausserhalb', { pfad: kopf });

  const bestand = await leseTabellenBestand(fsp, kopf, tabellenName(kopf));
  if (!bestand.ok) {
    const { code, grund = null, datei = null } = bestand.lage;
    // Die Kopf-Datei ist unlesbar (mit Grund) oder keine Tabelle (ohne Grund).
    if (code === LAGEN.tabelleUnbekannt && grund === null)
      return fehler('keineTabelle', { pfad: kopf });
    if (code === LAGEN.teilPasstNicht)
      return fehler('teilPasstNicht', { pfad: path.join(path.dirname(kopf), datei), grund });
    return fehler('lesenFehlgeschlagen', { pfad: datei || kopf, grund });
  }
  const unvollstaendig = teilFehltLage(bestand);
  if (unvollstaendig !== null)
    return fehler('teilFehlt', { pfad: path.join(path.dirname(kopf), unvollstaendig.datei) });

  const kartei = istKarteiForm(bestand.definition);
  const segmente = [];
  const karteikarten = [];
  const kennungen = new Set();
  let kopfEintrag = null;
  for (const datei of bestand.dateien) {
    const rolle = datei.kopf
      ? TABELLEN_ROLLEN.kopf
      : datei.karteikarte
        ? TABELLEN_ROLLEN.karteikarte
        : TABELLEN_ROLLEN.segment;
    const neu = eintrag(wurzel, datei, rolle);
    if (neu === null) return fehler('ausserhalb', { pfad: datei.pfad });
    if (rolle === TABELLEN_ROLLEN.kopf) kopfEintrag = neu;
    else if (rolle === TABELLEN_ROLLEN.karteikarte) karteikarten.push(neu);
    else segmente.push(neu);
    for (const id of datei.records.keys()) kennungen.add(id);
  }

  const bezuege = kartei ? [kopfEintrag, ...karteikarten] : [kopfEintrag];
  const belege = [];
  for (const bezug of bezuege) {
    const pfad = belegPfadFuer(bezug.pfad);
    const relativ = relativerPfad(wurzel, pfad);
    if (relativ === null) return fehler('ausserhalb', { pfad });
    const da = await vorhanden(fsp, pfad);
    if (!da.ok) return fehler('lesenFehlgeschlagen', { pfad, grund: da.grund });
    belege.push({
      pfad,
      relativ,
      rolle: TABELLEN_ROLLEN.beleg,
      bezug: bezug.relativ,
      vorhanden: da.vorhanden,
    });
  }

  return {
    ok: true,
    name: bestand.tabelle,
    form: kartei ? ABLAGE_FORMEN.kartei : ABLAGE_FORMEN.tabelle,
    datensaetze: kennungen.size,
    kopf: kopfEintrag,
    segmente,
    karteikarten,
    belege,
  };
}

module.exports = {
  TABELLEN_ROLLEN,
  ABLAGE_FORMEN,
  FEHLER,
  FEHLER_CODES: Object.freeze(Object.keys(FEHLER)),
  relativerPfad,
  dateienDerTabelle,
};
