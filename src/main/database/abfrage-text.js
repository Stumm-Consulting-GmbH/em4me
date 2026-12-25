// 4T-003189 (Epic 3E-000492, Story 4S-000846 AK16): Der Text einer Abfrage-Datei
// als ganzes Dokument, für den Katalog und für alle, die den Abfrage-Block lesen.
//
// **Warum ein eigener Weg.** Bis hierher las jeder dieser Leser allein die
// Kopf-Datei. Stand der Abfrage-Block in einem Folgeteil, meldete die Übersicht
// «kein Abfrage-Block» und die Prüfung eines Workflows «Abfrage fehlerhaft»,
// während der Befehl selbst das ganze Dokument auswertete. Gelesen wird jetzt
// über denselben Baustein wie dort (`liesDokument`).
//
// **Eine ungeteilte Datei geht den bisherigen Weg:** ein Lesen über den
// hereingereichten Dateizugriff und sonst nichts.
//
// **Wurzel der Grenz-Prüfung ist der Ordner der Datei.** Alle Teile eines
// Dokuments liegen dort; die Grenze ist damit enger als der Bereich, und kein
// Aufrufer muss die Bereichs-Wurzel durchreichen.
//
// Eigener Zustand: keiner.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { scanOwnParts } = require('../documents/document-parts-io.js');
const { liesDokument } = require('../workflows/workflow-platten-schreibweg.js');
const { readPartLine } = require('../../shared/document-parts.js');

const ohneBom = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

/**
 * Der Stand aller Folgeteile eines Dokuments als vergleichbarer Text: Name,
 * Änderungs-Zeit und Größe je Teil. Er ändert sich auch, wenn ein Teil
 * hinzukommt oder verschwindet, obwohl die Kopf-Datei dieselbe bleibt.
 *
 * @param {string} pfad Absoluter Pfad der Kopf-Datei.
 * @returns {Promise<string>}
 */
async function teileStand(pfad) {
  try {
    const staende = [];
    for (const teil of await scanOwnParts(pfad)) {
      const stat = await fs.stat(teil);
      staende.push(`${path.basename(teil)}|${stat.mtimeMs}|${stat.size}`);
    }
    return staende.join('\n');
  } catch {
    // Verschwindet ein Teil zwischen Auflisten und Messen, gilt kein früherer Stand.
    return `unbestimmt ${Date.now()}`;
  }
}

/**
 * Der Text einer Abfrage-Datei: der ungespeicherte Stand vor der Platte, bei
 * einem geteilten Dokument der zusammengesetzte Stand aller Teile.
 *
 * @param {object} p Parameter.
 * @param {object} p.fsp Dateizugriff (`readFile`).
 * @param {string} p.pfad Absoluter Pfad der Kopf-Datei.
 * @param {Function|null} [p.bufferTextFor] Puffer-Auskunft.
 * @returns {Promise<{text: string, teile: string|null, fehlend: string|null,
 *   ganz: boolean}|null>}
 *   Null, wenn die Datei nicht lesbar ist. `teile` ist der Stand der Folgeteile
 *   vor dem Lesen, null bei einem ungeteilten Dokument oder einem Puffer.
 *   `fehlend` nennt die Nummern fehlender Teile; `text` ist dann allein der
 *   Text der Kopf-Datei, deren Angaben weiter gelten. `ganz` sagt, ob `text` das
 *   vollständige Dokument ist; nur dann darf ein Aufrufer ihn behalten, denn ob
 *   ein Teil fehlt, weiß auch die Begleitdatei, die `teile` nicht erfasst.
 */
async function liesAbfrageText({ fsp, pfad, bufferTextFor = null }) {
  const gepuffert = typeof bufferTextFor === 'function' ? bufferTextFor(pfad) : null;
  if (typeof gepuffert === 'string') {
    return { text: ohneBom(gepuffert), teile: null, fehlend: null, ganz: true };
  }
  let text;
  try {
    text = ohneBom(String(await fsp.readFile(pfad, 'utf8')));
  } catch {
    return null;
  }
  if (!readPartLine(text)) return { text, teile: null, fehlend: null, ganz: true };
  // Vor dem Lesen gemessen: Ändert sich ein Teil währenddessen, passt der Stand
  // beim nächsten Mal nicht mehr, und es wird neu gelesen.
  const teile = await teileStand(pfad);
  const name = path.basename(pfad);
  const doc = await liesDokument({ bufferTextFor }, path.dirname(pfad), pfad, name, 'unreadable');
  if (doc.ok) return { text: doc.text, teile, fehlend: null, ganz: true };
  // Jeder andere Fehlschlag (ein Teil außerhalb des Ordners, nicht lesbar) lässt
  // es beim Stand der Kopf-Datei, wie vor 4T-003189.
  const fehlend = doc.code === 'partsMissing' ? doc.detail.teile : null;
  return { text, teile, fehlend, ganz: false };
}

module.exports = { liesAbfrageText, teileStand };
