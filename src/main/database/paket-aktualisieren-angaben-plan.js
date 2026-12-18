// 4T-002774 (Epic 3E-000269, Entwurf E4, E5, E7, E9): Plan der Angaben ohne
// Schema-Schritt und der Rollen bei der Aktualisierung eines eingelesenen Pakets.
//
// Zuständigkeit in einem Satz: den Vergleich (`paket-aktualisieren-angaben.js`)
// mit der Wahl des Empfängers auflösen und das Ergebnis über den zeilenweisen
// Schreiber (`paket-aktualisieren-angaben-text.js`) am Text anwenden, je Feld
// und für die Tabelle als eigene Änderung, damit jede ihren Definitions-Beleg
// bekommt.
//
// **Wahl-Schlüssel** in derselben Liste `wahl` wie die Meldungen der Schritte:
// eine Angabe eines Feldes als `{tabelle, row, aspekt, wahl}` mit der Zeile der
// Zuordnung, eine Angabe der Tabelle mit `row: null`; eine Rolle als
// `{rolle, wahl}`, die Vorgabe-Rolle als `{rolle: null, wahl}`. Die Namen der
// Angaben überschneiden sich nicht mit den Aspekten der Schritte.
//
// Rein: kein Datei-Zugriff, kein Electron.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { DB_TABLE_KEY, DB_DATABASE_KEY } = require('../../shared/database/behaelter.js');
const { ZEILEN_ZUSTAENDE } = require('./paket-einlesen-herkunft.js');
const {
  vergleicheFelder,
  vergleicheTabelle,
  vergleicheRollen,
  loeseAuf,
} = require('./paket-aktualisieren-angaben.js');
const {
  schreibeFeldAngaben,
  schreibeTabellenAngaben,
  schreibeRollen,
} = require('./paket-aktualisieren-angaben-text.js');

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

/**
 * Die Wahlen der Angaben und Rollen aus der Liste `wahl`.
 *
 * @param {Array<object>|undefined} wahl
 * @returns {Map<string, string>} Schlüssel `<tabelle>|<row>|<aspekt>` und
 *   `rolle|<Name>` beziehungsweise `rolle|null`.
 */
function wahlKarte(wahl) {
  const karte = new Map();
  for (const w of Array.isArray(wahl) ? wahl : []) {
    if (!istObjekt(w)) continue;
    if (typeof w.tabelle === 'string') karte.set(`${w.tabelle}|${w.row}|${w.aspekt}`, w.wahl);
    else if (typeof w.rolle === 'string' || w.rolle === null) karte.set(`rolle|${w.rolle}`, w.wahl);
  }
  return karte;
}

const verbunden = (z) =>
  istObjekt(z) && [ZEILEN_ZUSTAENDE.linked, ZEILEN_ZUSTAENDE.changedWithoutStep].includes(z.state);

/**
 * Die Paare der verbundenen Felder (E4): in der Basis über den Paket-Namen der
 * Zeile in der gesehenen Merk-Datei, in der Lieferung über den der
 * fortgeschriebenen Zuordnung, beim Empfänger über `local`. Eine Zeile, die
 * vorher nicht verbunden war, legt erst diese Aktualisierung an; sie hat keine
 * Basis.
 *
 * @param {{fields: Array<object>}|null} gesehen Zuordnung der gesehenen Merk-Datei.
 * @param {{fields: Array<object>}} fortgeschrieben Zuordnung nach dieser Aktualisierung.
 * @returns {Array<{row: number, basis: string|null, neu: string, local: string}>}
 */
function paareDer(gesehen, fortgeschrieben) {
  const vorher = istObjekt(gesehen) && Array.isArray(gesehen.fields) ? gesehen.fields : [];
  return fortgeschrieben.fields
    .filter((z) => z.state === ZEILEN_ZUSTAENDE.linked)
    .map((z) => {
      const b = vorher.find((x) => x.row === z.row);
      return { row: z.row, basis: verbunden(b) ? b.package : null, neu: z.package, local: z.local };
    });
}

// Ein Eintrag des Ergebnisses mit seiner Meldung; `schreiben` sagt, ob er ankommt.
function aufgeloest(eintrag, gewaehlt) {
  const { schreiben, meldung } = loeseAuf(eintrag, gewaehlt);
  return { schreiben, eintrag: meldung ? { ...eintrag, meldung } : { ...eintrag } };
}

/**
 * Plant die Angaben einer Tabelle am Text nach den Schritten (E4, E5).
 *
 * @param {object} p
 * @param {string} p.text Text der Tabellen-Datei nach Schritten und Herkunft.
 * @param {string} p.tabelle Name der Tabelle in der Merk-Datei.
 * @param {object|null} p.basis Behälter der gesehenen Merk-Datei.
 * @param {object|null} p.gesehen Zuordnung der gesehenen Merk-Datei.
 * @param {object} p.fortgeschrieben Zuordnung nach dieser Aktualisierung.
 * @param {object} p.neu Gelieferter Behälter.
 * @param {Map<string, string>} p.wahl Aus `wahlKarte`.
 * @returns {{ok: true, text: string, aenderungen: Array<{vorher: string, nachher:
 *   string}>, ergebnis: {felder: Array<object>, tabelle: Array<object>}}|{ok:
 *   false, code: string}} Je Änderung der Text davor und danach, für ihren Beleg.
 */
function planeAngaben({ text, tabelle, basis, gesehen, fortgeschrieben, neu, wahl }) {
  const eigen = (extractFrontmatter(text).data || {})[DB_TABLE_KEY];
  const paare = paareDer(gesehen, fortgeschrieben);
  const aenderungen = [];
  let aktuell = text;
  const anwenden = (geschrieben) => {
    if (!geschrieben.ok) return geschrieben;
    if (geschrieben.text !== aktuell)
      aenderungen.push({ vorher: aktuell, nachher: geschrieben.text });
    aktuell = geschrieben.text;
    return null;
  };
  const felder = [];
  for (const feld of vergleicheFelder({ basis, eigen, neu, paare })) {
    const schreiben = [];
    const angaben = feld.angaben.map((a) => {
      const r = aufgeloest(a, wahl.get(`${tabelle}|${feld.row}|${a.angabe}`));
      if (r.schreiben) schreiben.push({ angabe: a.angabe, wert: a.wert });
      return r.eintrag;
    });
    felder.push({ row: feld.row, feld: feld.feld, angaben });
    if (schreiben.length === 0) continue;
    const halt = anwenden(schreibeFeldAngaben(aktuell, feld.feld, schreiben));
    if (halt) return halt;
  }
  const schreiben = [];
  const tabellenAngaben = vergleicheTabelle({ basis, eigen, neu }).map((a) => {
    const r = aufgeloest(a, wahl.get(`${tabelle}|null|${a.angabe}`));
    if (r.schreiben) schreiben.push({ angabe: a.angabe, wert: a.wert });
    return r.eintrag;
  });
  if (schreiben.length > 0) {
    const halt = anwenden(schreibeTabellenAngaben(aktuell, schreiben));
    if (halt) return halt;
  }
  return { ok: true, text: aktuell, aenderungen, ergebnis: { felder, tabelle: tabellenAngaben } };
}

/**
 * Plant die Rollen am Steckbrief des Empfängers (E7). Die Zuordnung der
 * Anmeldenamen prüft der Schreiber als unverändert.
 *
 * @param {object} p
 * @param {string} p.text Text des Steckbriefs beim Empfänger.
 * @param {{roles?: object, defaultRole?: string}|null} p.basis Rollen der
 *   gesehenen Merk-Datei; null ab einer Merk-Datei vor Fassung 3.
 * @param {string} p.geliefert Text des gelieferten Steckbriefs.
 * @param {Map<string, string>} p.wahl Aus `wahlKarte`.
 * @returns {{ok: true, text: string, ergebnis: {rollen: Array<object>, vorgabe:
 *   object|null}}|{ok: false, code: string}}
 */
function planeRollen({ text, basis, geliefert, wahl }) {
  const behaelterVon = (t) => (extractFrontmatter(t).data || {})[DB_DATABASE_KEY];
  const vergleich = vergleicheRollen({
    basis,
    eigen: behaelterVon(text),
    neu: behaelterVon(geliefert),
  });
  const setzen = [];
  const rollen = vergleich.rollen.map((r) => {
    const a = aufgeloest(r, wahl.get(`rolle|${r.rolle}`));
    if (a.schreiben) setzen.push({ rolle: r.rolle, wert: r.wert });
    return a.eintrag;
  });
  let vorgabe = null;
  let vorgabeSetzen = null;
  if (vergleich.vorgabe) {
    const a = aufgeloest(vergleich.vorgabe, wahl.get('rolle|null'));
    if (a.schreiben) vorgabeSetzen = { wert: vergleich.vorgabe.wert };
    vorgabe = a.eintrag;
  }
  const geschrieben = schreibeRollen(text, { rollen: setzen, vorgabe: vorgabeSetzen });
  if (!geschrieben.ok) return geschrieben;
  return { ok: true, text: geschrieben.text, ergebnis: { rollen, vorgabe } };
}

module.exports = { wahlKarte, paareDer, planeAngaben, planeRollen };
