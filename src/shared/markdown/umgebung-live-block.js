// 4T-003251 (Epic 3E-000498): Die Live-Ansicht rendert manche Blöcke allein, etwa
// eine Tabelle oder das Inhaltsverzeichnis. Hier entsteht der Teil der
// Pipeline-Umgebung, den ein solcher Block vom übrigen Dokument braucht.
// Prozess-neutral: kein Electron, kein DOM, kein Datei-Zugriff.
'use strict';

/**
 * Definitionen, auf die eine Tabellen-Zelle verweist: `[name]: ziel`,
 * `[^id]: Text` und `*[KURZ]: Langtext`, abgelegt wie von der Pipeline selbst.
 *
 * `text` trägt die Definitionen als Markdown; die Block-Regeln der Pipeline
 * lesen sie wie im Dokument. `fussnotenDavor` nennt die Fußnoten, die vor dem
 * Block schon ihre Nummer haben, in deren Reihenfolge: `{ id, anzahl }`, `id`
 * ist `null` bei einer direkt geschriebenen. Der Block zählt dahinter weiter.
 */
function definitionenVorab(md, definitionen) {
  if (!definitionen) return {};
  const vorab = {};
  if (definitionen.text) md.block.parse(definitionen.text, md, vorab, []);
  const umgebung = {};
  if (vorab.references) umgebung.references = vorab.references;
  if (vorab.abbreviations) umgebung.abbreviations = vorab.abbreviations;
  const refs = vorab.footnotes?.refs;
  const davor = definitionen.fussnotenDavor || [];
  if (refs || davor.length > 0) {
    umgebung.footnotes = { refs: refs || {}, list: [] };
    davor.forEach(({ id, anzahl }, stelle) => {
      if (id === null) {
        umgebung.footnotes.list.push({ content: '', tokens: [] });
        return;
      }
      umgebung.footnotes.list.push({ label: id, count: anzahl });
      umgebung.footnotes.refs[`:${id}`] = stelle;
    });
  }
  return umgebung;
}

/** `tocQuelle`: Überschriften des Dokuments für den Zaun `toc` (plugins/toc.js). */
function umgebungLiveBlock(md, opts) {
  if (!opts) return {};
  return { tocQuelle: opts.tocQuelle, ...definitionenVorab(md, opts.definitionen) };
}

module.exports = { umgebungLiveBlock };
