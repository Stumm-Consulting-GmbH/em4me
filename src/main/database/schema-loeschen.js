// 4T-002537 (Epic 3E-000267, F8 B, S5): Was das Löschen eines Feldes über die
// Text-Arbeit (`schema-loeschen-plan.js`) hinaus braucht — die Verwendungen des
// Feldes für die Vorschau.
//
// **Nennen, nicht umschreiben.** Die Stellen liefert derselbe Nachweis je Feld wie
// beim Umbenennen (`verwendungDesFeldes`): Angaben der eigenen Definition,
// Verweis-Spalten anderer Tabellen, die über den Schlüssel-Wert zeigen, Masken,
// Listen-Masken, Abfrage-Dateien, Abfrage-Blöcke in Dokumenten und Sichten der
// Kartei-Tabelle, dazu die möglichen Fundstellen und die nicht lesbaren Dateien.
// Anders als beim Umbenennen wird keine fremde Datei geschrieben: Masken, Abfragen
// und Sichten zeigen nach dem Löschen ins Leere, und die Konsistenz-Prüfung meldet
// sie wie bisher. Die Vorschau nennt sie vorher.
'use strict';

const path = require('node:path');

const { pathCompareKey } = require('../../shared/platform.js');
const { verwendungDesFeldes } = require('./verwendung-feld.js');
const { NACHZIEHEN_CODES, fuerVorschau } = require('./schema-umbenennen.js');

/**
 * Die Verwendungen eines Feldes für die Vorschau des Löschens.
 *
 * @param {object} p
 * @param {object} p.fsp Dateizugriff (`readFile`).
 * @param {string} p.wurzel Wurzel des Bereichs.
 * @param {object} p.sicht Die bereite Tabellen-Sicht des Bereichs.
 * @param {string} p.kopf Pfad der Tabellen-Datei.
 * @param {string} p.feld Der Feld-Name.
 * @returns {Promise<{ok: true, fundstellen: Array<object>, moeglich: Array<object>,
 *   unlesbar: Array<string>}|{ok: false, code: string}>}
 */
async function verwendungenDesFeldes({ fsp, wurzel, sicht, kopf, feld }) {
  const nachweis = await verwendungDesFeldes({ fsp, wurzel, sicht, tabelle: kopf, feld });
  if (!nachweis || nachweis.status !== 'ready')
    return { ok: false, code: NACHZIEHEN_CODES.nachweisFehlt };
  const texte = new Map();
  for (const s of nachweis.fundstellen) {
    const k = pathCompareKey(s.pfad);
    if (typeof s.zeile !== 'number' || texte.has(k)) continue;
    try {
      texte.set(k, String(await fsp.readFile(s.pfad, 'utf8')));
    } catch {
      texte.set(k, null);
    }
  }
  return {
    ok: true,
    fundstellen: nachweis.fundstellen
      .filter((s) => s.umschreiben !== false)
      .map((s) => fuerVorschau(s, wurzel, texte)),
    moeglich: nachweis.fundstellen
      .filter((s) => s.umschreiben === false)
      .map((s) => fuerVorschau(s, wurzel, texte)),
    unlesbar: (nachweis.unlesbar || []).map((p) => path.relative(wurzel, p)),
  };
}

module.exports = { verwendungenDesFeldes };
