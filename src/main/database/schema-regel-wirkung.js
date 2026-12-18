// 4T-002538 (Epic 3E-000267, F9 A, S10): Die Wirkung einer geänderten Definition
// auf den Bestand — wie viele Datensätze unter der neuen Definition eine Regel
// verletzen, die sie unter der alten nicht verletzen.
//
// **Eine Zählung für jede Regel-Art und jeden Weg.** Gezählt wird mit denselben
// Prüfungen wie in der Konsistenz-Prüfung (`pruefeDatensatz` aus
// `datensatz-pruefung.js`), einmal gegen die alte und einmal gegen die neue
// Definition. Damit sind Pflicht-Angabe (`required`), Feld-Regel (`check`),
// Datensatz-Regel (`checks`) und Typ samt Verweis-Prüfung erfasst, ohne dass hier
// eine Regel-Art genannt wäre; was `pruefeDatensatz` prüft, zählt diese Funktion
// mit. Der Schema-Auftrag nutzt sie für jede Vorschau und jede Ausführung (auch
// den Typ-Wechsel, dessen Zahl der ungültigen Werte aus denselben Befunden kommt),
// die Rückfrage des Speicherns im Editor und des Ersetzens im Bereich
// (`definitions-rueckfrage.js`) ebenso.
//
// **Neu regelwidrig** ist ein Datensatz, wenn er für mindestens einen
// Befund-Code nachher mehr Befunde trägt als vorher. Verglichen wird je Code und
// nicht je Feld-Name, damit ein Umbenennen keinen Datensatz «neu» regelwidrig
// macht; und nicht über die Gesamtzahl, damit ein Typ-Befund, der an die Stelle
// eines Regel-Befunds tritt, nicht unbemerkt bleibt. Ein Datensatz, der schon
// vorher eine andere Regel verletzt, zählt, sobald die Änderung eine weitere trifft.
//
// **Es wird nichts geschrieben.** Der Bestand nach der Änderung entsteht aus den
// geplanten Texten im Speicher, mit derselben Auslegung wie beim Lesen der Tabelle.
'use strict';

const { pathCompareKey } = require('../../shared/platform.js');
const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { parseRecordBlock } = require('../../shared/database/record-block.js');
const { datensatzRumpf } = require('../../shared/database/record-segment.js');
const { karteikartenWerte } = require('../../shared/database/karteikarte.js');
const { neuerLauf } = require('./record-regel-hilfen.js');
const { datensaetzeDer, stellenDer, pruefeDatensatz } = require('./datensatz-pruefung.js');

/**
 * Der Bestand, wie er nach einem Plan gelesen würde: dieselbe Auslegung wie beim
 * Lesen der Tabelle, auf den geplanten Texten. Aus `schema-auftrag.js` hierher
 * gezogen, damit Vorschau, Ausführung und Speichern dieselbe Stelle nutzen.
 *
 * @param {object} bestand Der gelesene Bestand der Tabelle.
 * @param {{dateien: Array<{pfad: string, neu: string}>, definition: object,
 *   kartei: boolean}} plan Der Plan mit den neuen Texten und der neuen Definition.
 * @returns {object} Der Bestand nach dem Plan.
 */
function bestandNachPlan(bestand, plan) {
  const neueTexte = new Map(plan.dateien.map((d) => [pathCompareKey(d.pfad), d.neu]));
  const fields = plan.definition.fields;
  const dateien = bestand.dateien.map((datei) => {
    const text = neueTexte.get(pathCompareKey(datei.pfad)) || datei.text;
    if (datei.karteikarte === true) {
      const [id] = [...datei.records.keys()];
      const cells = karteikartenWerte(extractFrontmatter(text).data, plan.definition);
      return { ...datei, text, records: new Map([[id, { id, cells, zeile: null }]]) };
    }
    const rumpf = plan.kartei ? null : datensatzRumpf(text);
    const records = new Map();
    if (rumpf) {
      const zeilen = rumpf.rumpf.split('\n').map((z) => (z.endsWith('\r') ? z.slice(0, -1) : z));
      for (const r of parseRecordBlock(zeilen.join('\n'), fields).records)
        if (r.id && !records.has(r.id)) records.set(r.id, r);
    }
    return { ...datei, text, records };
  });
  return { ...bestand, fields, definition: plan.definition, dateien };
}

// Befunde je Datensatz-Kennung über einen Bestand.
async function befundeJeDatensatz(bestand, lauf, sicht) {
  const { liste } = datensaetzeDer(bestand);
  const stellen = stellenDer(
    { tabelle: '', pfad: bestand.pfad },
    liste,
    bestand,
    bestand.definition,
  );
  const kontext = { bestand, definition: bestand.definition, lauf, sicht, karten: new Map() };
  const befunde = new Map();
  for (let n = 0; n < liste.length; n++)
    befunde.set(liste[n].id, await pruefeDatensatz(kontext, liste[n], stellen[n]));
  return befunde;
}

function zahlJeCode(liste) {
  const zahlen = new Map();
  for (const b of liste) zahlen.set(b.code, (zahlen.get(b.code) || 0) + 1);
  return zahlen;
}

// Trägt der Datensatz nachher für einen Code mehr Befunde als vorher?
function neuVerletzt(vorher, nachher) {
  const alt = zahlJeCode(vorher);
  for (const [code, n] of zahlJeCode(nachher)) if (n > (alt.get(code) || 0)) return true;
  return false;
}

/**
 * Zählt die Datensätze aller Segmente beziehungsweise die Karteikarten, die
 * unter der neuen Definition eine Regel verletzen, die sie unter der alten nicht
 * verletzen. Schreibt nichts.
 *
 * @param {object} p
 * @param {string} p.bereichsWurzel Wurzel des Bereichs (für die Verweis-Prüfung).
 * @param {object|null} p.sicht Die Tabellen-Sicht des Bereichs; ohne sie melden
 *   Verweise ihre Ziel-Tabelle als unbekannt, vorher wie nachher.
 * @param {object} p.fsp Dateizugriff für die Ziel-Tabellen der Verweise.
 * @param {object} p.vorher Der Bestand unter der alten Definition.
 * @param {object} p.nachher Der Bestand unter der neuen Definition
 *   (etwa `bestandNachPlan`).
 * @returns {Promise<{zahl: number, kennungen: Array<string>,
 *   befunde: {vorher: Map<string, Array<object>>, nachher: Map<string, Array<object>>}}>}
 *   Zahl und Kennungen der neu regelwidrigen Datensätze in Bestands-Reihenfolge,
 *   dazu die Befunde je Datensatz für weitere Zählungen aus denselben Befunden.
 */
async function regelwidrigeDatensaetze({ bereichsWurzel, sicht, fsp, vorher, nachher }) {
  const lauf = neuerLauf({
    bereichsWurzel,
    schritte: [],
    bestaende: new Map(),
    tabellenSicht: () => (sicht ? { status: 'ready', sicht } : { status: 'unavailable' }),
    fsp,
  });
  const befundeVorher = await befundeJeDatensatz(vorher, lauf, sicht);
  const befundeNachher = await befundeJeDatensatz(nachher, lauf, sicht);
  const kennungen = [];
  for (const [id, liste] of befundeNachher)
    if (neuVerletzt(befundeVorher.get(id) || [], liste)) kennungen.push(id);
  return {
    zahl: kennungen.length,
    kennungen,
    befunde: { vorher: befundeVorher, nachher: befundeNachher },
  };
}

module.exports = { bestandNachPlan, regelwidrigeDatensaetze };
