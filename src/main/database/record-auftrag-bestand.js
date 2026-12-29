// 4T-001821 (Epic 3E-000254, Bauplan B6): Der Bestand einer Tabelle für die
// Schreib-Schnittstelle — die Datei auflösen, ihre Definition lesen, ihre
// Segmente einsammeln und sagen, in welcher Datei ein Datensatz liegt.
//
// **Warum nicht über den Katalog** (`table-catalog.js`). Er ist die eine Stelle,
// an der die Anwendung nachschlägt, WELCHE Tabellen es gibt, und er tut das über
// die Index-Sicht und einen Zwischenspeicher gegen Änderungszeit und Größe. Für
// den Schreibweg passt beides nicht: Die Anweisung nennt den Pfad der Kopf-Datei
// bereits (B1), es ist also nichts nachzuschlagen; und der Schreibweg liest die
// Datei nach B3 **frisch unter der Sperre**, während ein Zwischenspeicher gerade
// das vermeidet. Ein Katalog-Eintrag von vor der Sperre wäre der Stand, gegen
// den nicht geschrieben werden darf.
//
// **Zweimal gelesen, mit Absicht.** Vor dem Nehmen der Sperren wird allein die
// Definition der Kopf-Datei gelesen, weil Typ- und Pflicht-Prüfung nach B2 davor
// laufen und dafür nur Auftrag und Definition brauchen; ein Auftrag mit einer
// Typ-Verletzung nimmt damit gar keine Sperre. Unter der Sperre wird der ganze
// Bestand erneut gelesen, und **dieser** Stand ist der, gegen den geschrieben
// wird.
//
// **Ein Auftrag darf Datensätze verschiedener Segmente tragen** (B6). Gefunden
// werden die Segmente über den bestehenden Weg für geteilte Dokumente, also über
// die Namensform; ein zweiter Such-Weg entsteht nicht. Angelegt wird im letzten
// Segment beziehungsweise in der ungeteilten Kopf-Datei.
//
// **Nicht hier:** Sperre, Vorgang, Beleg und jedes Schreiben. Dieses Modul liest.
'use strict';

const path = require('node:path');

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const {
  parseTableDefinition,
  istKarteiForm,
} = require('../../shared/database/table-definition.js');
const { parseRecordBlock } = require('../../shared/database/record-block.js');
const { datensatzRumpf } = require('../../shared/database/record-segment.js');
const { readPartLine } = require('../../shared/document-parts.js');
const { kennungFuer, nummerAus } = require('../../shared/database/record-identity.js');
// Die harte Bereichs-Grenze der Anwendung. Sie liegt an einer Stelle, und
// `area/` importiert seinerseits nichts aus `database/` — kein Ordner-Zyklus.
const { isInsideArea } = require('../area/area-path.js');
// Namens-Regel der Markdown-Dateien und der Weg zu den Folge-Teilen eines
// geteilten Dokuments. Beides liegt fertig bereit; eine zweite Endungs-Liste und
// ein zweiter Verzeichnis-Durchlauf entstehen hier nicht.
const { MD_EXTENSION_RE } = require('../documents/document-parts-io.js');
const { teileMitAuslassung, teileNachNamen } = require('../documents/teil-zugehoerigkeit.js');
const { LAGEN, befund, feldKarte } = require('./record-auftrag-pruefung.js');
// 4T-003494: welche Dateien einer geteilten Tabelle fehlen.
const { fehlendeDateien } = require('./record-auftrag-teile.js');
// 4T-002389 (Epic 3E-000265): die Karteikarten einer Kartei-Tabelle.
const { leseKarteikarten } = require('./record-auftrag-kartei.js');
// 4T-003206 (Bündel 3E-000494): die Code-Frage der privaten Kommentare vor dem
// Auslegen eines Datensatz-Blocks mit `%%` (Maske, Wertehilfe, Schreibweg).
const { stelleCodeFrageSicher } = require('../index/index-kommentare.js');

/**
 * Löst die Tabellen-Angabe einer Anweisung auf den Pfad ihrer Kopf-Datei auf.
 *
 * Geprüft wird **vor jedem Dateizugriff**: Ein Pfad, der aus dem Bereich
 * hinausführt, wird abgewiesen, und die Markdown-Endung gehört dazu, weil der
 * Pfad der Beleg-Datei aus diesem gebildet wird — ohne sie ließe sich die
 * Bildung auf beliebige Nachbar-Dateien richten (Muster des lesenden Kanals in
 * `src/main/ipc/database.js`).
 *
 * @param {string} bereichsWurzel Wurzelpfad des Bereichs.
 * @param {string} tabelle Pfad der Kopf-Datei, relativ zur Bereichs-Wurzel.
 * @returns {{ok: true, pfad: string}|{ok: false, lage: object}}
 */
function loeseTabelle(bereichsWurzel, tabelle) {
  const absolut = path.resolve(bereichsWurzel, tabelle);
  if (!isInsideArea(bereichsWurzel, absolut) || !MD_EXTENSION_RE.test(absolut))
    return { ok: false, lage: befund(LAGEN.tabelleAusserhalb, { tabelle }) };
  return { ok: true, pfad: absolut };
}

function alsText(fehler) {
  return fehler && fehler.message ? fehler.message : String(fehler);
}

async function lies(fsp, pfad) {
  try {
    return { ok: true, text: await fsp.readFile(pfad, 'utf8') };
  } catch (err) {
    return { ok: false, error: alsText(err) };
  }
}

/**
 * Liest die Definition einer Tabelle aus ihrer Kopf-Datei.
 *
 * Die Angaben, die den Schreibweg angehen: die Felder in ihrer Reihenfolge
 * (sie SIND der Vertrag, E3.3), der Hochwasserstand der internen Kennung und
 * die Übersteuerung der Verdichtungs-Grenzen, die an `verdichteBeiBedarf`
 * weitergereicht wird.
 *
 * @param {object} fsp Dateizugriff.
 * @param {string} pfad Pfad der Kopf-Datei.
 * @param {string} tabelle Die Angabe der Anweisung, für die Meldung.
 * @returns {Promise<object>} `{ok: true, pfad, tabelle, text, fields, karte, lastId, grenzen,
 *   definition}` bzw. `{ok: false, lage}`. `definition` ist das vollständige Ergebnis
 *   von `parseTableDefinition` (4T-001938): Schlüssel, Anzeige-Form, Prüfregeln und
 *   Bearbeitbarkeit, ohne dass ein Leser die Kopf-Datei ein zweites Mal auslegt.
 */
async function leseDefinition(fsp, pfad, tabelle) {
  const gelesen = await lies(fsp, pfad);
  if (!gelesen.ok)
    return { ok: false, lage: befund(LAGEN.tabelleUnbekannt, { tabelle, grund: gelesen.error }) };
  const kopf = extractFrontmatter(gelesen.text);
  const definition = parseTableDefinition(kopf.data);
  // Eine Datei ohne den Definitions-Behälter ist keine Tabelle. Sie wird
  // abgewiesen und nicht zur Tabelle erklärt: Wer hier schriebe, legte einen
  // Datensatz-Block in ein gewöhnliches Dokument des Anwenders.
  if (!definition.istTabelle)
    return { ok: false, lage: befund(LAGEN.tabelleUnbekannt, { tabelle }) };
  return {
    ok: true,
    pfad,
    tabelle,
    text: gelesen.text,
    fields: definition.fields,
    karte: feldKarte(definition.fields),
    lastId: definition.lastId === undefined ? null : definition.lastId,
    grenzen: definition.changeLog || null,
    definition,
  };
}

// Die Datensätze einer Datei, nach ihrer Kennung ansprechbar. Der
// Wagenrücklauf wird vor dem Auslegen abgeschnitten, aus demselben Grund wie in
// `record-write.js`: Sonst trüge jeder Zell-Text einer CRLF-Datei ein `\r` am
// Zeilenende, das beim Vergleich mit dem neuen Wert mitzählte.
//
// **Eine Kennung, die in DERSELBEN Datei zweimal vorkommt, wird eigens
// vermerkt.** Das Zurückschreiben weist sie ab, und der Aufrufer soll das
// erfahren, bevor er einen Vorgang zieht; still den ersten oder letzten
// Datensatz zu nehmen hieße, an einem geratenen Ziel zu arbeiten.
function leseDatensaetze(text, fields) {
  const rumpf = datensatzRumpf(text);
  if (!rumpf) return { records: new Map(), doppelt: new Set() };
  const zeilen = rumpf.rumpf.split('\n').map((z) => (z.endsWith('\r') ? z.slice(0, -1) : z));
  stelleCodeFrageSicher(rumpf.rumpf);
  const { records } = parseRecordBlock(zeilen.join('\n'), fields);
  const karte = new Map();
  const doppelt = new Set();
  for (const record of records) {
    if (!record.id) continue;
    if (karte.has(record.id)) doppelt.add(record.id);
    else karte.set(record.id, record);
  }
  return { records: karte, doppelt };
}

/**
 * Liest den vollständigen Bestand einer Tabelle: Kopf-Datei und Segmente.
 *
 * @param {object} fsp Dateizugriff.
 * @param {string} pfad Pfad der Kopf-Datei.
 * @param {string} tabelle Die Angabe der Anweisung, für die Meldung.
 * @param {{nurLesen?: boolean}} [optionen] `nurLesen` für Anzeige und Auskunft:
 *   Eine Datei, die nach ihrem Namen ein Teil ist, nach ihrem Dateikopf aber
 *   nicht, wird mitgelesen. Ohne die Angabe ist sie die Lage `teilPasstNicht`.
 * @returns {Promise<object>} `{ok: true, pfad, tabelle, fields, karte, lastId, grenzen,
 *   definition, dateien: Array<{pfad, text, kopf: boolean, records: Map, doppelt: Set}>,
 *   fehlend: Array<string>, ziel: string}`
 *   bzw. `{ok: false, lage}`. `ziel` ist die Datei, in der ein neuer Datensatz
 *   entsteht. `fehlend` nennt die Dateien, die einer geteilten Tabelle erkennbar
 *   fehlen (4T-003494); im Lese-Modus ist die Liste immer leer.
 */
// 4T-002771 (E3): der Verzeichnis-Zugang eines Dateizugriffs, sonst null.
function verzeichnisZugang(fsp) {
  return fsp && typeof fsp.liesVerzeichnis === 'function'
    ? (ordner, optionen) => fsp.liesVerzeichnis(ordner, optionen)
    : null;
}

// 4T-003216: Die Teil-Suche liest seither auch die Zuordnungs-Zeilen; ein
// Zugriff mit eigenem Verzeichnis-Zugang liest sie aus demselben Inhalt.
function dateiZugang(fsp) {
  return verzeichnisZugang(fsp) ? (pfad) => fsp.readFile(pfad, 'utf8') : null;
}

// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117):
// Die Dateien der Folgeteile einer geteilten Tabelle, oder die Lage zu der
// ersten Datei, die nur dem Namen nach dazugehört. Wer schreibt oder ausgibt,
// darf sie weder mitnehmen (der Dateikopf spricht dagegen) noch auslassen (ihre
// Datensätze fehlten still, und eine Kennung entstünde doppelt). Der Lese-Modus
// nimmt sie mit, wie die Anzeige der Tabelle.
async function folgeTeile(fsp, pfad, tabelle, nurLesen) {
  const verzeichnis = verzeichnisZugang(fsp);
  if (nurLesen) {
    const teile = (await teileNachNamen(pfad, verzeichnis)).map((t) => t.pfad);
    return { teile, fehlend: [] };
  }
  const { teile, ausgelassen } = await teileMitAuslassung(pfad, verzeichnis, dateiZugang(fsp));
  // 4T-003494: Eine fehlende Datei macht den Bestand nicht unlesbar. Ob sie den
  // Vorgang anhält, entscheidet der Weg, der schreiben will.
  if (ausgelassen.length === 0) return { teile, fehlend: await fehlendeDateien(fsp, pfad, teile) };
  const [{ pfad: datei, grund }] = ausgelassen;
  return { lage: befund(LAGEN.teilPasstNicht, { tabelle, datei: path.basename(datei), grund }) };
}

async function leseTabellenBestand(fsp, pfad, tabelle, { nurLesen = false } = {}) {
  const kopf = await leseDefinition(fsp, pfad, tabelle);
  if (!kopf.ok) return kopf;
  // 4T-002386 (Schritt 4, Story AK4): Die Zeilen eines Datensatz-Blocks in einer
  // Kartei-Tabelle sind keine Datensätze. Der Text bleibt im Bestand, damit die
  // Konsistenz-Prüfung den Block melden kann. Ihre Datensätze sind seit
  // 4T-002389 die Karteikarten (unten).
  const kartei = istKarteiForm(kopf.definition);
  const lese = kartei
    ? () => ({ records: new Map(), doppelt: new Set() })
    : (text) => leseDatensaetze(text, kopf.fields);

  const dateien = [{ pfad, text: kopf.text, kopf: true, ...lese(kopf.text) }];
  // Der Regelfall ist die ungeteilte Tabelle, und er kostet nichts: Ohne
  // Zuordnungs-Zeile wird kein Verzeichnis gelesen.
  let fehlend = [];
  if (readPartLine(kopf.text) !== null) {
    let teile;
    try {
      // 4T-002771 (E3): Ein Zugriff mit eigenem Verzeichnis-Zugang (die
      // Prüfung eines Paket-Inhalts im Speicher) liefert auch die Verzeichnisse.
      const gefunden = await folgeTeile(fsp, pfad, tabelle, nurLesen);
      if (gefunden.lage) return { ok: false, lage: gefunden.lage };
      teile = gefunden.teile;
      fehlend = gefunden.fehlend;
    } catch (err) {
      return {
        ok: false,
        lage: befund(LAGEN.lesenFehlgeschlagen, { tabelle, grund: alsText(err) }),
      };
    }
    for (const teilPfad of teile) {
      const gelesen = await lies(fsp, teilPfad);
      if (!gelesen.ok)
        return {
          ok: false,
          lage: befund(LAGEN.lesenFehlgeschlagen, {
            tabelle,
            datei: teilPfad,
            grund: gelesen.error,
          }),
        };
      dateien.push({
        pfad: teilPfad,
        text: gelesen.text,
        kopf: false,
        ...lese(gelesen.text),
      });
    }
  }

  // 4T-002389 (Schritt 1): Für eine Kartei-Tabelle folgen die Karteikarten des
  // Ordners, je eine Datei mit ihrem einen Datensatz (`karteikarte: true`).
  // Damit sehen Wertehilfe, Verweis-Regel, Lösch-Schutz, Stand-Vergleich und
  // Schreibweg sie ohne eigenen Anschluss.
  let unlesbar = [];
  if (kartei) {
    const karten = await leseKarteikarten(fsp, pfad, kopf.definition);
    if (!karten.ok)
      return {
        ok: false,
        lage: befund(LAGEN.lesenFehlgeschlagen, { tabelle, grund: karten.grund }),
      };
    // 4T-003219: die Dokumente mit unlesbarem Dateikopf, für die Lage beim
    // Ändern oder Löschen einer Karteikarte, die deshalb fehlt.
    unlesbar = karten.unlesbar || [];
    // 4T-002635: angefügt ohne Spreizen; eine Kartei mit sehr vielen Karteikarten
    // sprengte sonst den Stapel.
    for (const datei of karten.dateien) dateien.push(datei);
  }

  return {
    ok: true,
    pfad,
    tabelle,
    fields: kopf.fields,
    karte: kopf.karte,
    lastId: kopf.lastId,
    grenzen: kopf.grenzen,
    definition: kopf.definition,
    dateien,
    unlesbar,
    fehlend,
    // Angelegt wird im LETZTEN Segment beziehungsweise in der ungeteilten
    // Kopf-Datei (B6). Das ist die Stelle, an der die Teilung ohnehin wächst;
    // ein neuer Datensatz mitten in einem früheren Segment verschöbe die
    // Grenzen aller folgenden. 4T-002389: Eine Kartei-Tabelle hat keine solche
    // Datei; die Datei einer neuen Karteikarte bestimmt `loeseKarteiZiele`.
    ziel: kartei ? null : dateien[dateien.length - 1].pfad,
  };
}

/**
 * In welcher Datei der Tabelle liegt dieser Datensatz?
 *
 * @param {object} bestand Ergebnis von `leseTabellenBestand`.
 * @param {string} id Interne Kennung, aufgefüllt.
 * @returns {{ok: true, pfad: string}|{ok: false, code: string}} `code` trennt
 *   «nicht gefunden» von «in mehreren Dateien».
 */
function dateiFuerKennung(bestand, id) {
  const treffer = bestand.dateien.filter((datei) => datei.records.has(id));
  if (treffer.length === 0) return { ok: false, code: LAGEN.datensatzUnbekannt };
  if (treffer.length > 1 || treffer[0].doppelt.has(id))
    return { ok: false, code: LAGEN.datensatzMehrdeutig };
  return { ok: true, pfad: treffer[0].pfad };
}

/**
 * Die Bezugs-Datei der Belege eines Datensatzes, für die Beleg-Ansicht.
 *
 * 4T-002390 (Epic 3E-000265, S4, F6 B): In der Tabellen-Form ist es die
 * Tabellen-Datei. In der Kartei-Form ist es die Karteikarte mit dieser Kennung,
 * frisch aus dem Ordner gelesen wie in `database:datensatz`; trägt keine
 * Karteikarte die Kennung mehr, ist die Karteikarte gelöscht, und ihre Belege
 * stehen in der Beleg-Datei der Tabellen-Datei. Eine Datei, die keine Tabelle
 * ist, bleibt ihre eigene Bezugs-Datei, wie vor der Kartei-Form.
 *
 * Gelesen wird allein die Kopf-Datei und, in der Kartei-Form, der Ordner; die
 * Segmente einer geteilten Tabelle braucht die Antwort nicht.
 *
 * 4T-002638 (Schritt 6): Bei einer Karteikarte trägt die Antwort zusätzlich den
 * Pfad der Tabellen-Datei, damit die Beleg-Ansicht auch deren Belege derselben
 * Kennung liest (`belegeDesDatensatzesBeiderOrte`).
 *
 * @param {object} fsp Dateizugriff (`readFile`).
 * @param {string} tabellenPfad Pfad der Tabellen-Datei.
 * @param {string} kennung Interne Kennung, lang oder kurz.
 * @returns {Promise<{ok: true, pfad: string, karteikarte: boolean, tabellenPfad?: string}
 *   |{ok: false, code: string}>} `tabellenPfad` nur bei `karteikarte: true`.
 *   `ok: false`, wenn der Ordner unlesbar ist oder zwei Karteikarten die Kennung tragen.
 */
async function bezugsDateiDerBelege(fsp, tabellenPfad, kennung) {
  const tabelle = { ok: true, pfad: tabellenPfad, karteikarte: false };
  const kopf = await leseDefinition(fsp, tabellenPfad, tabellenPfad);
  if (!kopf.ok || !istKarteiForm(kopf.definition)) return tabelle;
  const id = kennungFuer(nummerAus(kennung));
  if (id === null) return tabelle;
  const karten = await leseKarteikarten(fsp, tabellenPfad, kopf.definition);
  if (!karten.ok) return { ok: false, code: LAGEN.lesenFehlgeschlagen };
  const fundort = dateiFuerKennung({ dateien: karten.dateien }, id);
  if (fundort.ok) return { ok: true, pfad: fundort.pfad, karteikarte: true, tabellenPfad };
  return fundort.code === LAGEN.datensatzUnbekannt ? tabelle : { ok: false, code: fundort.code };
}

/** @returns {boolean} Trägt irgendeine Datei der Tabelle diese Kennung? */
function kennungVorhanden(bestand, id) {
  return bestand.dateien.some((datei) => datei.records.has(id));
}

// Die Abweisung zu einem Bestand, der sich nicht lesen ließ. Alle Wege, die eine
// Definition ändern, sagen dasselbe: Passt ein Teil nicht, nennen sie die Datei,
// sonst ist die Tabelle nicht zu finden.
// `codes` trägt die Codes des Wegs unter `teilPasstNicht`, `teilFehlt` und
// `tabelleUnbekannt`.
function abweisungZu(lage, tabelle, codes) {
  if (lage.code === LAGEN.teilPasstNicht)
    return { ok: false, code: codes.teilPasstNicht, tabelle, datei: lage.datei };
  if (lage.code === LAGEN.teilFehlt)
    return { ok: false, code: codes.teilFehlt, tabelle, datei: lage.datei };
  return { ok: false, code: codes.tabelleUnbekannt, tabelle };
}

module.exports = {
  abweisungZu,
  loeseTabelle,
  leseDefinition,
  leseTabellenBestand,
  dateiFuerKennung,
  bezugsDateiDerBelege,
  kennungVorhanden,
};
