// 4T-003181 (Epic 3E-000492): Der Text eines Dokuments als EIGENSTÄNDIGE Datei.
//
// Ein geteiltes Dokument trägt in jeder seiner Dateien eine Zuordnungs-Zeile,
// die auf seine Kopf-Datei zeigt. Wer den Text an einen anderen Ort schreibt
// und die Zeile dabei mitnimmt, legt keine Kopie an, sondern einen weiteren
// Zeiger auf das Original: Beim nächsten Öffnen zeigt die «Kopie» das
// Original, und das nächste Speichern überschreibt es. Wer nur die Kopf-Datei
// kopiert, verliert zusätzlich alle Folgeteile.
//
// Jeder Weg, der aus einem Dokument eine neue, unabhängige Datei macht
// (Speichern unter, neue Datei aus Vorlage, Ablage als Anlage), holt den Text
// deshalb hier: ganz, aus allen Teilen, und ohne Zuordnungs-Zeile. Die Datei
// am neuen Ort entsteht als eine Datei; geteilt wird sie beim nächsten
// Speichern auf dem gewöhnlichen Weg.
//
// Ohne Electron und ohne eigenen Zustand.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { readPartLine, writePartLine } = require('../../shared/document-parts');
const { MD_EXTENSION_RE, readStateForSave } = require('./document-parts-io');
const { KEIN_UTF8 } = require('./text-bytes');

/**
 * Der Text ohne Zuordnungs-Zeile. Ein Text ohne Zeile kommt unverändert
 * zurück, ebenso einer, dessen Kopf sich nicht umschreiben lässt.
 */
function ohneZuordnung(text) {
  if (!readPartLine(text)) return text;
  const ohne = writePartLine(text, null);
  return ohne.ok ? ohne.text : text;
}

function fehlendeTeile(fehlend) {
  return { ok: false, code: 'parts-missing', error: 'parts-missing', fehlend };
}

/**
 * Liest ein Dokument als eigenständigen Text.
 *
 * Liefert
 *   - `{ ok:true, geteilt:false }` für eine Datei, die kein Teil eines
 *     geteilten Dokuments ist (auch für jede Datei ohne Markdown-Endung); der
 *     Aufrufer bleibt dann bei seinem bisherigen Weg, Byte für Byte;
 *   - `{ ok:true, geteilt:true, text }` mit dem zusammengesetzten Text aller
 *     Teile ohne Zuordnungs-Zeile;
 *   - `{ ok:false, code:'parts-missing', fehlend }`, wenn ein Teil fehlt oder
 *     sich nicht lesen lässt. Eine unvollständige Kopie entsteht nie: Sie sähe
 *     aus wie das ganze Dokument;
 *   - `{ ok:false, code:'keinUtf8' }`, wenn ein Teil des geteilten Dokuments nicht
 *     in UTF-8 vorliegt (4T-003456): Der zusammengesetzte Text trüge
 *     Ersatzzeichen. Eine ungeteilte Datei in dieser Lage kommt als
 *     `geteilt:false` zurück; Byte für Byte kopiert, bleibt sie, wie sie ist;
 *   - `{ ok:false, code, error }` bei einem anderen Lesefehler.
 */
async function leseEigenstaendig(absolute) {
  if (!MD_EXTENSION_RE.test(absolute)) return { ok: true, geteilt: false };
  const stand = await readStateForSave(absolute);
  if (!stand.ok && stand.code === 'part-missing') {
    return fehlendeTeile(stand.fehlenderTeil !== undefined ? [stand.fehlenderTeil] : []);
  }
  if (stand.code === KEIN_UTF8) {
    try {
      if (!readPartLine(await fs.readFile(absolute, 'utf8'))) return { ok: true, geteilt: false };
    } catch (err) {
      return { ok: false, code: err.code || 'unknown', error: err.message };
    }
  }
  if (!stand.ok) return { ok: false, code: stand.code || 'unknown', error: stand.error };
  if (!stand.geteilt) return { ok: true, geteilt: false };
  if (stand.fehlend.length > 0) return fehlendeTeile(stand.fehlend);
  return { ok: true, geteilt: true, text: ohneZuordnung(stand.text) };
}

/**
 * Die Kopf-Datei des geteilten Dokuments, zu dem die Datei gehört; `null` für
 * eine Datei, die es nicht gibt oder die zu keinem geteilten Dokument gehört.
 *
 * Fehlt ein Teil, lässt sich das Dokument nicht zusammensetzen; die Kopf-Datei
 * ergibt sich dann aus dem Grundnamen der Zuordnungs-Zeile. Zwei Dateien
 * desselben Dokuments kommen so auch in dieser Lage auf denselben Pfad.
 */
async function kopfVon(absolute) {
  const stand = await readStateForSave(absolute);
  if (stand.ok) return stand.geteilt ? stand.headPath : null;
  // 4T-003456: ebenso, wenn eine Datei des Dokuments nicht in UTF-8 vorliegt.
  if (stand.code !== 'part-missing' && stand.code !== KEIN_UTF8) return null;
  try {
    const zeile = readPartLine(await fs.readFile(absolute, 'utf8'));
    if (!zeile) return null;
    const endung = path.extname(absolute) || '.md';
    return path.join(path.dirname(absolute), `${zeile.base}${endung}`);
  } catch {
    return null;
  }
}

module.exports = { ohneZuordnung, leseEigenstaendig, kopfVon };
