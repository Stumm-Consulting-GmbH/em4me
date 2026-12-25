// 4T-003189 (Epic 3E-000492, Story 4S-000846 AK14): Herkunft eines Eintrags aus
// einem geteilten Dokument, wie der Anwender sie sieht.
//
// Das Modul beantwortet eine Frage: unter welchem Pfad und in welcher Zeile der
// Editor eine Fundstelle zeigt, die der Index an einer Teil-Datei führt. Die
// Abbildung stammt aus area-stats.js (4T-002783) und steht hier, weil neben der
// Bereichs-Statistik das Panel «Backlinks» und der Klick auf eine Aufgabe einer
// Abfrage dieselbe Antwort brauchen.
//
// Geschrieben wird über diese Angaben nie: Umschalten und Bearbeiten einer
// Aufgabe laufen weiter über Pfad und Zeile der Teil-Datei.
'use strict';

const fs = require('node:fs');

const { kopfDateiFuer, pfadSchluessel } = require('../index/part-files.js');
const { logicalNameFor } = require('../index/link-graph.js');
const { readAssembledDocument } = require('../documents/document-parts-io.js');
const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { isInsideArea } = require('./area-path.js');

// 4T-002783 (Epic 3E-000392): Ein Eintrag aus einem Folgeteil eines geteilten
// Dokuments trägt Pfad und Zeile der Teil-Datei, weil der Index jede Teil-Datei
// für sich erfasst. Der Editor öffnet das Dokument dagegen zusammengesetzt unter
// dem Pfad der Kopf-Datei: Mit dem Pfad der Teil-Datei entstünde beim Klick ein
// zweiter Reiter desselben Dokuments, und die Zeile träfe im zusammengesetzten
// Text den Teil der Kopf-Datei. Abgebildet wird deshalb auf das Dokument, wie
// der Editor es zeigt, gelesen über denselben Lese-Weg wie beim Öffnen
// (readAssembledDocument, ohne den Katalog nachzuziehen, damit die Abfrage
// nichts schreibt). assembleParts hängt von jedem Folgeteil den Rumpf ohne
// Kopf-Block und ohne Trennzeichen an; die Zeile im Dokument ist damit die Zahl
// der Zeilenumbrüche vor der Grenze des Teils plus die Zeile im Teil abzüglich
// der Zeilen seines Kopf-Blocks. Gelesen wird nur für Dokumente mit einem
// Eintrag in einem Folgeteil. Ist das Lesen nicht möglich, steht der Eintrag
// ohne Zeile unter der Kopf-Datei, wenn es sie gibt, sonst unter der Teil-Datei;
// der Klick öffnet dann das Dokument, statt an eine falsche Stelle zu springen.
//
// Zweite Linie zur Grundnamen-Prüfung in readAssembledDocument
// (Sicherheits-Review zu 4T-002783, Befund 1): Liegt der Pfad des Dokuments oder
// eines seiner Teile außerhalb des Bereichs, geht keiner dieser Pfade in die
// Antwort; der Eintrag bleibt unter der Teil-Datei ohne Zeile.
function zeilenumbrueche(text, bis) {
  let n = 0;
  for (let i = text.indexOf('\n'); i >= 0 && i < bis; i = text.indexOf('\n', i + 1)) n += 1;
  return n;
}

async function istDatei(p) {
  try {
    return (await fs.promises.stat(p)).isFile();
  } catch {
    return false;
  }
}

async function leseGeteiltesDokument(teilPfad) {
  const roh = await fs.promises.readFile(teilPfad, 'utf8');
  // BOM und Zeilenenden wie der Lese-Weg beim Öffnen (src/main/ipc/files.js).
  const ohneBom = roh.charCodeAt(0) === 0xfeff ? roh.slice(1) : roh;
  const inhalt = ohneBom.replace(/\r\n/g, '\n');
  return readAssembledDocument(teilPfad, inhalt, { ohneKatalog: true });
}

// Je Folgeteil des Dokuments: Zeilen vor seinem Rumpf und Zeilen seines Kopf-Blocks.
function teilVersaetze(doc) {
  const versaetze = new Map();
  const teile = Array.isArray(doc.teile) ? doc.teile : [];
  for (let i = 1; i < teile.length; i++) {
    const grenze = Array.isArray(doc.grenzen) ? doc.grenzen[i - 1] : undefined;
    if (!Number.isInteger(grenze)) continue;
    const inhalt = String(teile[i].content || '');
    const kopfBlock = inhalt.length - extractFrontmatter(inhalt).body.length;
    versaetze.set(pfadSchluessel(teile[i].pfad), {
      pfad: doc.path,
      vor: zeilenumbrueche(String(doc.text || ''), grenze),
      kopfBlock: zeilenumbrueche(inhalt, kopfBlock),
    });
  }
  return versaetze;
}

const EIGENES_DOKUMENT = 'eigen'; // Name eines Folgeteils, die Datei ist aber ungeteilt

// Liegen der Pfad des Dokuments und alle Pfade seiner Teile im Bereich?
function imBereich(doc, wurzel) {
  const teile = Array.isArray(doc.teile) ? doc.teile : [];
  return [doc.path, ...teile.map((t) => t && t.pfad)].every((p) => isInsideArea(wurzel, p));
}

/**
 * Bildet Einträge aus Folgeteilen auf das Dokument ab, wie der Editor es öffnet.
 *
 * @param {Array<{ pfad: string, name: string, zeile: number|null }>} eintraege Weitere Felder reisen mit.
 * @param {string} wurzel Wurzel, über die kein Pfad der Antwort hinausgeht.
 * @param {object} [deps]
 * @param {Function} [deps.leseGeteiltesDokument] Ersatz für das Lesen, für Prüffälle.
 * @param {string} [deps.nutzer] Name der Sicht in den Warnungen.
 * @returns {Promise<Array<object>>} Reihenfolge wie übergeben.
 */
async function aufDokumenteAbbilden(eintraege, wurzel, deps = {}) {
  const nutzer = deps.nutzer || 'Index-Sicht';
  if (!eintraege.some((e) => kopfDateiFuer(e.pfad))) return eintraege;
  const lesen =
    typeof deps.leseGeteiltesDokument === 'function'
      ? deps.leseGeteiltesDokument
      : leseGeteiltesDokument;
  const abbildung = new Map();
  const nimmAuf = async (teilPfad, schluessel) => {
    try {
      const doc = await lesen(teilPfad);
      if (!doc || !doc.ok) throw new Error((doc && doc.error) || 'nicht lesbar');
      if (!doc.geteilt) return abbildung.set(schluessel, EIGENES_DOKUMENT);
      if (!imBereich(doc, wurzel)) {
        console.warn(`${nutzer}: geteiltes Dokument reicht über den Bereich:`, teilPfad);
        return abbildung.set(schluessel, { pfad: teilPfad, ohneZeile: true });
      }
      for (const [k, v] of teilVersaetze(doc)) abbildung.set(k, v);
    } catch (err) {
      console.warn(`${nutzer}: geteiltes Dokument nicht lesbar:`, teilPfad, err && err.message);
    }
    // Ein Teil, der im Dokument nicht vorkommt (doppelte Position), oder ein
    // Lesefehler: ohne Zeile unter der Kopf-Datei, wenn es sie gibt. Der aus dem
    // Namen abgeleitete Kopf-Pfad muss nicht bestehen, etwa nach einem
    // Umbenennen außerhalb der Anwendung; dann bleibt die Teil-Datei.
    if (!abbildung.has(schluessel)) {
      const kopf = kopfDateiFuer(teilPfad);
      const pfad = (await istDatei(kopf)) ? kopf : teilPfad;
      abbildung.set(schluessel, { pfad, ohneZeile: true });
    }
  };
  const ergebnis = [];
  for (const e of eintraege) {
    if (!kopfDateiFuer(e.pfad)) {
      ergebnis.push(e);
      continue;
    }
    const schluessel = pfadSchluessel(e.pfad);
    if (!abbildung.has(schluessel)) await nimmAuf(e.pfad, schluessel);
    const a = abbildung.get(schluessel);
    if (a === EIGENES_DOKUMENT) ergebnis.push(e);
    else if (a.ohneZeile) {
      const name = a.pfad === e.pfad ? e.name : logicalNameFor(a.pfad);
      ergebnis.push({ ...e, pfad: a.pfad, name, zeile: null });
    } else {
      // Zweitblick zu 3E-000392, Hinweis A2: Ein Verweis im Kopf-Block des
      // Folgeteils steht im zusammengesetzten Text nicht; er bleibt beim
      // Dokument, aber ohne Zeile, statt auf die erste Zeile des Teils zu zeigen.
      const imTeil = Number.isInteger(e.zeile) ? e.zeile - a.kopfBlock : null;
      const zeile = imTeil !== null && imTeil >= 1 ? a.vor + imTeil : null;
      ergebnis.push({ ...e, pfad: a.pfad, name: logicalNameFor(a.pfad), zeile });
    }
  }
  return ergebnis;
}

// Eine fehlende Zeile steht hinten: Der Kopf einer Gruppe springt zum ersten
// Eintrag und trifft damit eine Fundstelle, solange es eine gibt.
function nachZeile(a, b) {
  return (a.zeile ?? Infinity) === (b.zeile ?? Infinity)
    ? 0
    : (a.zeile ?? Infinity) - (b.zeile ?? Infinity);
}

/**
 * Antwort des Panels «Backlinks» je Dokument statt je Teil-Datei: eine Gruppe je
 * Dokument mit dessen Zeilen. Verweise des offenen Dokuments auf sich selbst
 * entfallen auch dann, wenn sie in einem Folgeteil stehen; der Index überspringt
 * nur die Kopf-Datei.
 *
 * @param {object} antwort Antwort von `backlinksFor`.
 * @param {string} offeneDatei Pfad des angefragten Dokuments.
 * @param {object} [deps] Siehe aufDokumenteAbbilden.
 * @returns {Promise<object>}
 */
async function backlinksJeDokument(antwort, offeneDatei, deps = {}) {
  const gruppen = antwort && antwort.status === 'ready' ? antwort.results : null;
  if (!Array.isArray(gruppen) || !gruppen.some((g) => kopfDateiFuer(g.quelldatei))) return antwort;
  const eintraege = gruppen.flatMap((g) =>
    g.hits.map((hit) => ({ pfad: g.quelldatei, name: '', zeile: hit.zeile, hit })),
  );
  const abgebildet = await aufDokumenteAbbilden(eintraege, antwort.meta.wurzel, {
    ...deps,
    nutzer: 'Backlinks',
  });
  const eigen = pfadSchluessel(offeneDatei);
  const jeDokument = new Map();
  for (const { pfad, zeile, hit } of abgebildet) {
    const schluessel = pfadSchluessel(pfad);
    if (schluessel === eigen) continue;
    if (!jeDokument.has(schluessel)) jeDokument.set(schluessel, { quelldatei: pfad, hits: [] });
    jeDokument.get(schluessel).hits.push({ ...hit, zeile });
  }
  const results = [...jeDokument.values()];
  for (const g of results) g.hits.sort(nachZeile);
  results.sort((a, b) => a.quelldatei.localeCompare(b.quelldatei));
  return { ...antwort, results };
}

/**
 * Ergänzt an den Aufgaben einer Abfrage-Antwort, die aus einem Folgeteil stammen,
 * das Sprung-Ziel `origin.sprung = { path, line }`: das Dokument und die Zeile in
 * seinem zusammengesetzten Text, `line: null` ohne bestimmbare Zeile. `path`,
 * `line` und `raw` der Herkunft bleiben, weil die Schreibwege sie brauchen.
 *
 * @param {object} antwort Antwort von `frontmatterQueryFor`.
 * @param {string|null} wurzel Wurzel des Index, aus dem die Antwort stammt.
 * @param {object} [deps] Siehe aufDokumenteAbbilden.
 * @returns {Promise<object>}
 */
async function mitSprungZielen(antwort, wurzel, deps = {}) {
  const menge = antwort && antwort.resultSet;
  if (!wurzel || !menge || !Array.isArray(menge.rows)) return antwort;
  const ausTeil = (row) => row.origin.kind === 'task' && !!kopfDateiFuer(row.origin.path);
  const betroffen = menge.rows.filter(ausTeil);
  if (betroffen.length === 0) return antwort;
  const abgebildet = await aufDokumenteAbbilden(
    betroffen.map(({ origin }) => ({ pfad: origin.path, name: '', zeile: origin.line })),
    wurzel,
    { ...deps, nutzer: 'Aufgaben-Abfrage' },
  );
  const ziele = new Map(betroffen.map((row, i) => [row, abgebildet[i]]));
  const rows = menge.rows.map((row) => {
    const ziel = ziele.get(row);
    // Ungeteilte Datei mit dem Namen eines Folgeteils: Herkunft ist Sprung-Ziel.
    if (!ziel || (ziel.pfad === row.origin.path && ziel.zeile === row.origin.line)) return row;
    return { ...row, origin: { ...row.origin, sprung: { path: ziel.pfad, line: ziel.zeile } } };
  });
  return { ...antwort, resultSet: { ...menge, rows } };
}

module.exports = { aufDokumenteAbbilden, backlinksJeDokument, mitSprungZielen };
