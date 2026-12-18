// 4T-002774 (Epic 3E-000269, Entwurf E1, E4, E7): der Drei-Wege-Vergleich der
// Angaben ohne Schema-Schritt bei der Aktualisierung eines eingelesenen Pakets.
//
// Zuständigkeit in einem Satz: je Angabe aus dem Ausgangs-Stand der Merk-Datei,
// dem Stand des Empfängers nach den Schritten dieser Aktualisierung und der
// neuen Lieferung den Ausgang bestimmen, getrennt für Feld-Ebene, Tabellen-Ebene
// und Rollen des Steckbriefs.
//
// **Zwei Positiv-Listen, zwei Funktionen** (Auflage der Steuerung vom
// 2026-11-23): Die Tabellen-Ebene entfällt durch Streichen ihres Aufrufs und
// ihrer Liste, ohne die Feld-Ebene anzufassen. Positiv-Listen statt «alles
// außer», damit eine unbekannte oder künftige Angabe nie still überschrieben
// wird. Ausgenommen sind Ablage-Form (`storage`) und Hochwasserstand (`lastId`).
//
// **Ausgänge** in der stabilen Form `stabil`: eigen gleich neu, «gleich»; neu
// gleich Basis, «bleibt»; eigen gleich Basis, «aktualisiert»; sonst «Wahl» mit
// den Wahlen der Schritte. Ohne Basis gilt eine Regel je Fall (E4, E7).
//
// **Typ-Wache** (E4): Vorgabewert, Wertebereich und typ-eigene Angaben werden
// nur verglichen, wenn der Typ beim Empfänger dem gelieferten gleicht; sonst
// «bleibt» mit Grund `typAbweichend`.
//
// Rein: kein Datei-Zugriff, kein Electron.
'use strict';

const { stabil } = require('./definitions-schutz.js');
const { WAHLEN, gleich, typVon } = require('./paket-aktualisieren-felder.js');

/** Die Angaben eines Feldes, die ohne Schema-Schritt ankommen. */
const FELD_ANGABEN = Object.freeze(['label', 'default', 'values', 'options', 'check', 'editable']);

/** Die Angaben einer Tabelle, die ohne Schema-Schritt ankommen. */
const TABELLEN_ANGABEN = Object.freeze([
  'key',
  'display',
  'changeLog',
  'checks',
  'editable',
  'form',
  'views',
]);

// Angaben, deren Gestalt am Typ des Feldes hängt.
const TYP_GEBUNDEN = Object.freeze(['default', 'values', 'options']);

/** Die Ausgänge je Angabe. */
const AUSGAENGE = Object.freeze({
  aktualisiert: 'updated',
  bleibt: 'kept',
  gleich: 'same',
  wahl: 'choice',
});

/** Die Gründe neben einem Ausgang. */
const ANGABEN_GRUENDE = Object.freeze({
  typAbweichend: 'typeDiffers',
  vomErstellerEntfernt: 'removedByCreator',
});

// Was gilt, wenn es keinen Ausgangs-Stand gibt.
const OHNE_BASIS = Object.freeze({ aktualisieren: 'update', wahl: 'choice' });

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function hat(objekt, schluessel) {
  return istObjekt(objekt) && Object.prototype.hasOwnProperty.call(objekt, schluessel);
}

// Der Ausgang einer Angabe. `ohneBasis` ist null, wenn es einen Ausgangs-Stand
// gibt, sonst eine Regel aus OHNE_BASIS.
function ausgangDer(basis, eigen, neu, ohneBasis) {
  const e = stabil(eigen);
  const n = stabil(neu);
  if (e === n) return AUSGAENGE.gleich;
  if (ohneBasis)
    return ohneBasis === OHNE_BASIS.aktualisieren ? AUSGAENGE.aktualisiert : AUSGAENGE.wahl;
  const b = stabil(basis);
  if (n === b) return AUSGAENGE.bleibt;
  if (e === b) return AUSGAENGE.aktualisiert;
  return AUSGAENGE.wahl;
}

function feldDes(behaelter, name) {
  if (!istObjekt(behaelter) || !Array.isArray(behaelter.fields) || typeof name !== 'string')
    return null;
  return behaelter.fields.find((f) => istObjekt(f) && gleich(f.name, name)) || null;
}

/**
 * Vergleicht die Angaben der verbundenen Felder (Feld-Ebene).
 *
 * @param {object} p
 * @param {object|null} p.basis Behälter der Merk-Datei vor dieser Aktualisierung.
 * @param {object} p.eigen Behälter des Empfängers nach den Schritten.
 * @param {object} p.neu Gelieferter Behälter.
 * @param {Array<{row: number, basis: string|null, neu: string, local: string}>} p.paare
 *   Je verbundener Zeile der Zuordnung die Namen in Basis, Lieferung und beim
 *   Empfänger; `basis` null für ein Feld, das erst diese Aktualisierung anlegt.
 * @returns {Array<{row: number, feld: string, angaben: Array<{angabe: string,
 *   ausgang: string, wert: *, grund?: string}>}>} Je Feld die Angaben, die nicht
 *   «gleich» sind; ein Feld ohne solche Angabe fehlt.
 */
function vergleicheFelder({ basis, eigen, neu, paare }) {
  const ergebnis = [];
  for (const paar of paare || []) {
    const e = feldDes(eigen, paar.local);
    const n = feldDes(neu, paar.neu);
    if (!e || !n) continue;
    const b = paar.basis === null ? null : feldDes(basis, paar.basis);
    const ohneBasis = b ? null : OHNE_BASIS.aktualisieren;
    const typGleich = typVon(e) === typVon(n);
    const angaben = [];
    for (const angabe of FELD_ANGABEN) {
      const ausgang = ausgangDer(b ? b[angabe] : undefined, e[angabe], n[angabe], ohneBasis);
      if (ausgang === AUSGAENGE.gleich) continue;
      if (!typGleich && TYP_GEBUNDEN.includes(angabe))
        angaben.push({
          angabe,
          ausgang: AUSGAENGE.bleibt,
          wert: n[angabe],
          grund: ANGABEN_GRUENDE.typAbweichend,
        });
      else angaben.push({ angabe, ausgang, wert: n[angabe] });
    }
    if (angaben.length > 0) ergebnis.push({ row: paar.row, feld: e.name, angaben });
  }
  return ergebnis;
}

/**
 * Vergleicht die Angaben der Tabelle (Tabellen-Ebene).
 *
 * @param {object} p
 * @param {object|null} p.basis Behälter der Merk-Datei; ohne ihn wird jede
 *   Abweichung mit Wahl gemeldet.
 * @param {object} p.eigen Behälter des Empfängers nach den Schritten.
 * @param {object} p.neu Gelieferter Behälter.
 * @returns {Array<{angabe: string, ausgang: string, wert: *}>} Die Angaben, die
 *   nicht «gleich» sind.
 */
function vergleicheTabelle({ basis, eigen, neu }) {
  const ohneBasis = istObjekt(basis) ? null : OHNE_BASIS.wahl;
  const b = istObjekt(basis) ? basis : {};
  const e = istObjekt(eigen) ? eigen : {};
  const n = istObjekt(neu) ? neu : {};
  const ergebnis = [];
  for (const angabe of TABELLEN_ANGABEN) {
    const ausgang = ausgangDer(b[angabe], e[angabe], n[angabe], ohneBasis);
    if (ausgang !== AUSGAENGE.gleich) ergebnis.push({ angabe, ausgang, wert: n[angabe] });
  }
  return ergebnis;
}

/**
 * Vergleicht Rollen und Vorgabe-Rolle des Steckbriefs (E7). Verglichen wird je
 * Rolle über ihren Namen, exakt wie geschrieben. Eine Rolle, die erst die
 * Lieferung bringt, wird angelegt («aktualisiert»); eine, die der Ersteller
 * entfernt hat, bleibt. Ohne Basis (Merk-Datei der Fassung 2) wird jede
 * Abweichung mit Wahl gemeldet.
 *
 * @param {object} p
 * @param {{roles?: object, defaultRole?: string}|null} p.basis Rollen der Merk-Datei.
 * @param {object} p.eigen Behälter `db-database` des Empfängers.
 * @param {object} p.neu Gelieferter Behälter `db-database`.
 * @returns {{rollen: Array<{rolle: string, ausgang: string, wert: *, grund?: string}>,
 *   vorgabe: {ausgang: string, wert: *}|null}}
 */
function vergleicheRollen({ basis, eigen, neu }) {
  const ohneBasis = istObjekt(basis) ? null : OHNE_BASIS.wahl;
  const rollenVon = (s) => (istObjekt(s) && istObjekt(s.roles) ? s.roles : {});
  const b = rollenVon(basis);
  const e = rollenVon(eigen);
  const n = rollenVon(neu);
  const namen = [...Object.keys(n), ...Object.keys(b).filter((k) => !hat(n, k))];
  const rollen = [];
  for (const rolle of namen) {
    if (!hat(n, rolle)) {
      if (hat(e, rolle))
        rollen.push({
          rolle,
          ausgang: AUSGAENGE.bleibt,
          wert: e[rolle],
          grund: ANGABEN_GRUENDE.vomErstellerEntfernt,
        });
      continue;
    }
    const ausgang = ausgangDer(b[rolle], e[rolle], n[rolle], ohneBasis);
    if (ausgang !== AUSGAENGE.gleich) rollen.push({ rolle, ausgang, wert: n[rolle] });
  }
  const wert = (s) => (istObjekt(s) ? s.defaultRole : undefined);
  const ausgang = ausgangDer(wert(basis), wert(eigen), wert(neu), ohneBasis);
  const vorgabe = ausgang === AUSGAENGE.gleich ? null : { ausgang, wert: wert(neu) };
  return { rollen, vorgabe };
}

/**
 * Löst einen Eintrag mit der Wahl des Empfängers auf.
 *
 * @param {{ausgang: string}} eintrag Eintrag aus einem der Vergleiche.
 * @param {string|undefined} gewaehlt Die Wahl aus der Liste `wahl`.
 * @returns {{schreiben: boolean, meldung: object|null}} `meldung` nur bei «Wahl»,
 *   mit Wahlen, Vorgabe und der gewählten Wahl.
 */
function loeseAuf(eintrag, gewaehlt) {
  if (eintrag.ausgang === AUSGAENGE.aktualisiert) return { schreiben: true, meldung: null };
  if (eintrag.ausgang !== AUSGAENGE.wahl) return { schreiben: false, meldung: null };
  const uebernehmen = gewaehlt === WAHLEN.uebernehmen;
  return {
    schreiben: uebernehmen,
    meldung: {
      wahlen: [WAHLEN.nicht, WAHLEN.uebernehmen],
      vorgabe: WAHLEN.nicht,
      gewaehlt: uebernehmen ? WAHLEN.uebernehmen : WAHLEN.nicht,
    },
  };
}

module.exports = {
  FELD_ANGABEN,
  TABELLEN_ANGABEN,
  AUSGAENGE,
  ANGABEN_GRUENDE,
  vergleicheFelder,
  vergleicheTabelle,
  vergleicheRollen,
  loeseAuf,
};
