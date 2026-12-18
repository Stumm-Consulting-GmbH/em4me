// 4T-002638 (Epic 3E-000268, Story 4S-001209, F9 A, Schritt 2): Die Zählung vor
// dem Wechsel der Ablage-Form einer Tabelle.
//
// **Eine Zählung für beide Wege.** Die Vorschau des Handgriffs in der Übersicht
// und die Rückfrage beim Speichern einer im Text geänderten Ablage-Form nennen
// dieselben Zahlen; beide rufen diese Funktion. Sie schreibt nichts und nimmt
// keine Sperre. Unter den Sperren des Wechsels läuft sie ein zweites Mal, und die
// Signatur ihrer Zahlen sagt, ob die gezeigte Vorschau noch gilt (Vorbild
// `plan-changed` des Einlesens).
//
// **Woraus gezählt wird** (Lesung O4 im Lösungs-Kapitel von 4T-002638):
//   - Datensätze, die bis zum Einlesen nicht mehr als Bestand gelten: in der
//     Richtung Kartei nach Tabelle die Karteikarten, in der Gegenrichtung die
//     Datensätze der Tabellen-Datei und ihrer Segmente;
//   - Freitext: Körper hinter dem Dateikopf mit mindestens einem Zeichen außer
//     Leerraum; eine Karteikarte hat keinen erzeugten Körper;
//   - Block-Anker: die Anker im Text der Karteikarte (`extractBlockAnchors`);
//   - eingehende Verweise: Einträge im Link-Graph des Index; ohne bereite Sicht
//     des Bereichs Hinweis ohne Zahl;
//   - Anhänge: Verweise auf eine Nicht-Markdown-Datei, aus den Treffern des
//     Index; ohne Sicht Hinweis ohne Zahl. Gezählt wird «Verweis auf eine
//     Nicht-Markdown-Datei», eine Kennzeichnung «Anhang dieser Karteikarte» gibt
//     es nicht;
//   - Dateiname weicht vom Schlüssel ab: Wert des einteiligen Schlüssels gegen
//     den Dateinamen, mit derselben Bereinigung wie beim Anlegen; bei
//     mehrteiligem oder fehlendem Schlüssel Hinweis ohne Zahl;
//   - Dokument-Historie: immer als Hinweis, ohne Zahl, weil die Begleitdatei
//     auch Block-Daten trägt und ihr Vorhandensein keine Historie belegt.
// Belege sind kein Verlust (Antwort des Product Owners vom 2026-11-12, O10 B):
// Genannt wird die Zahl der Karteikarten, deren Belege übertragen werden, aus
// `planeBelegUebertragung`, ohne zu schreiben.
//
// Ohne Electron-Bezug; der Dateizugriff kommt als Naht.
'use strict';

const crypto = require('node:crypto');
const path = require('node:path');

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { istKarteiForm } = require('../../shared/database/table-definition.js');
const { extractBlockAnchors } = require('../../shared/block-anchors.js');
const { NAMENS_LINK_TYPEN, MD_EXT_RE } = require('../../shared/markdown/link-scan.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { sanitizeNewFileName } = require('../area/area-path.js');
const { buildLinkGraph } = require('../index/link-graph.js');
const { resolveWikiLink } = require('../index/resolve.js');
const { planeBelegUebertragung } = require('./record-auftrag-kartei.js');

// Die Richtungen des Wechsels, sprachneutral.
const RICHTUNGEN = Object.freeze({
  zuTabelle: 'zuTabelle',
  zuKartei: 'zuKartei',
});

// Die Verlust-Arten in der Reihenfolge der Meldung.
const VERLUST_ARTEN = Object.freeze([
  'freitext',
  'textAnker',
  'eingehendeVerweise',
  'anhaenge',
  'dateinameWeichtAb',
]);

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function hatFreitext(text) {
  return extractFrontmatter(String(text)).body.trim() !== '';
}

function hatBlockAnker(text) {
  return extractBlockAnchors(String(text)).order.length > 0;
}

// Die Ziele der Treffer einer Datei, aufgelöst wie im Link-Graph.
function zieleDerTreffer(sicht, treffer) {
  const ziele = [];
  for (const h of treffer || []) {
    if (!istObjekt(h)) continue;
    if (NAMENS_LINK_TYPEN.has(h.linkTyp) && h.zielBasename) {
      for (const ziel of resolveWikiLink(sicht, h.zielBasename)) ziele.push(ziel);
    } else if (h.linkTyp === 'md' && typeof h.zielAbsolut === 'string') {
      ziele.push(h.zielAbsolut);
    }
  }
  return ziele;
}

// Die Treffer je Datei nach dem plattformfesten Vergleichs-Schlüssel des Pfads.
// 4T-002688: Die Sicht führt ihre Dateien unter dem Pfad, wie der Index ihn
// eingetragen hat; der Pfad der Karteikarte aus dem Bestand kann davon in Groß-
// und Kleinschreibung abweichen. Nachgeschlagen wird deshalb wie bei den
// eingehenden Verweisen über denselben Schlüssel.
function trefferJeDatei(sicht) {
  const karte = new Map();
  for (const [pfad, treffer] of sicht.files) karte.set(pathCompareKey(pfad), treffer);
  return karte;
}

function hatAnhang(sicht, trefferKarte, pfad) {
  const treffer = trefferKarte.get(pathCompareKey(pfad));
  return zieleDerTreffer(sicht, treffer).some((ziel) => !MD_EXT_RE.test(ziel));
}

// Der einteilige Schlüssel als Feld-Name; null bei mehrteiligem oder fehlendem.
function schluesselFeld(definition) {
  const key = definition && Array.isArray(definition.key) ? definition.key : null;
  return key && key.length === 1 ? String(key[0]).toLowerCase() : null;
}

function dateinameWeichtAb(datei, record, feld) {
  const zelle = (record.cells || []).find((c) => c && String(c.name).toLowerCase() === feld);
  const erwartet = zelle && !zelle.fehlt ? sanitizeNewFileName(zelle.text) : null;
  return erwartet === null || erwartet !== path.basename(datei.pfad);
}

// Die eingehenden Verweise je Datei aus dem Link-Graph des Index, nach dem
// plattformfesten Vergleichs-Schlüssel.
function eingehendeJeDatei(sicht) {
  const graph = sicht.linkGraph || buildLinkGraph(sicht);
  const karte = new Map();
  for (const [ziel, quellen] of graph.inMap) karte.set(pathCompareKey(ziel), quellen.length);
  return karte;
}

/**
 * Die Signatur der Zahlen einer Vorschau.
 *
 * @param {object} zahlen Die Zahlen aus `zaehleAblageFormWechsel`.
 * @returns {string} Hash über Richtung und Zahlen.
 */
function signaturDer(zahlen) {
  return crypto.createHash('sha256').update(JSON.stringify(zahlen)).digest('hex');
}

/**
 * Zählt für eine Tabelle die Folgen eines Wechsels ihrer Ablage-Form.
 *
 * @param {object} p
 * @param {object} p.bestand Ergebnis von `leseTabellenBestand` vor dem Wechsel.
 * @param {object|null} [p.sicht] Sicht des Bereichs (Index), gespeicherter Stand;
 *   ohne sie bleiben die Zahlen des Index ohne Wert.
 * @param {object} p.fsp Dateizugriff für die Beleg-Datei der Tabelle.
 * @returns {Promise<{ok: true, zahlen: {richtung: string, datensaetze: number,
 *   verluste: Object<string, number|null>|null, belegeKarteikarten: number,
 *   belege: number}, signatur: string, uebertrag: object|null}|{ok: false, lage: object}>}
 *   `verluste` nur in der Richtung Kartei nach Tabelle; ein Wert null heißt
 *   «Hinweis ohne Zahl». `uebertrag` ist der Plan des Übertrags der Belege.
 */
async function zaehleAblageFormWechsel({ bestand, sicht = null, fsp }) {
  const kartei = istKarteiForm(bestand.definition);
  if (!kartei) {
    let datensaetze = 0;
    for (const datei of bestand.dateien)
      if (datei.karteikarte !== true) datensaetze += datei.records.size;
    const zahlen = {
      richtung: RICHTUNGEN.zuKartei,
      datensaetze,
      verluste: null,
      belegeKarteikarten: 0,
      belege: 0,
    };
    return { ok: true, zahlen, signatur: signaturDer(zahlen), uebertrag: null };
  }
  const karten = bestand.dateien.filter((datei) => datei.karteikarte === true);
  const mitSicht = istObjekt(sicht) && sicht.files instanceof Map;
  const eingehend = mitSicht ? eingehendeJeDatei(sicht) : null;
  const trefferKarte = mitSicht ? trefferJeDatei(sicht) : null;
  const feld = schluesselFeld(bestand.definition);
  const verluste = {
    freitext: 0,
    textAnker: 0,
    eingehendeVerweise: mitSicht ? 0 : null,
    anhaenge: mitSicht ? 0 : null,
    dateinameWeichtAb: feld === null ? null : 0,
  };
  let datensaetze = 0;
  for (const datei of karten) {
    datensaetze += datei.records.size;
    if (hatFreitext(datei.text)) verluste.freitext += 1;
    if (hatBlockAnker(datei.text)) verluste.textAnker += 1;
    if (eingehend && (eingehend.get(pathCompareKey(datei.pfad)) || 0) > 0)
      verluste.eingehendeVerweise += 1;
    if (mitSicht && hatAnhang(sicht, trefferKarte, datei.pfad)) verluste.anhaenge += 1;
    if (feld !== null) {
      const record = datei.records.values().next().value;
      if (record && dateinameWeichtAb(datei, record, feld)) verluste.dateinameWeichtAb += 1;
    }
  }
  const uebertrag = await planeBelegUebertragung(bestand, fsp);
  if (!uebertrag.ok) return uebertrag;
  const zahlen = {
    richtung: RICHTUNGEN.zuTabelle,
    datensaetze,
    verluste,
    belegeKarteikarten: uebertrag.karteikarten,
    belege: uebertrag.uebertragen,
  };
  return { ok: true, zahlen, signatur: signaturDer(zahlen), uebertrag };
}

module.exports = { RICHTUNGEN, VERLUST_ARTEN, zaehleAblageFormWechsel, signaturDer };
