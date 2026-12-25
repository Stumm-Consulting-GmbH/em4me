// 4T-003182 (Epic 3E-000492, Story 4S-000846, AK16): Der Abfrage-Kontext eines
// geteilten Dokuments. Ein Thema: aus den Kontexten der Kopf-Datei und ihrer
// Folgeteile wird der Kontext des einen Dokuments, das der Anwender sieht.
//
// Der Index erfasst jede Teil-Datei für sich (`part-files.js`). Ohne diese
// Zusammenfassung erschien ein Dokument aus drei Dateien in einer Abfrage mit
// `LIST` oder `TABLE` dreimal, jede Zeile nur mit Schlagworten, Verweisen und
// Größe ihres Teils.
//
// **Regel (Weg B, von der Steuerung entschieden am 2026-12-16):** eine Zeile je
// Dokument mit den vereinigten Werten aller Teile.
// - `props`, Name, Ordner, Pfad, Endung und Anlage-Zeitpunkt von der Kopf-Datei.
// - Schlagworte, Aliasse und Verweise vereinigt, jede Angabe einmal, in der
//   Reihenfolge der Teile. Verweise zwischen Kopf-Datei und eigenen Teilen
//   entfallen.
// - Größe als Summe, Änderungs-Zeitpunkt als jüngster aller Dateien.
// - Ein Verweis-Ziel oder eine Verweis-Quelle, die selbst ein Folgeteil ist,
//   steht in **jedem** Kontext mit Pfad und Namen ihrer Kopf-Datei; nur so
//   findet `outgoing([[Gross]])` das Ziel eines Verweises aus einem hinteren Teil.
//
// **Puffer.** Liegt für die Kopf-Datei ein ungespeicherter Stand vor, führen
// ihre Folgeteile in der überlagerten Sicht leere Bestände
// (`ohneVerdeckteFolgeteile`); die Vereinigung nimmt dann die Schlagworte des
// Puffers allein. Die Verweise kommen für jede Datei aus dem Graphen der
// Platte (`entry.linkGraph`), wie bei einem ungeteilten Dokument auch; die
// Vereinigung über die Teile hält deshalb einen Verweis aus einem hinteren
// Teil auch bei geöffnetem Dokument fest.
//
// **Teil ohne Kopf-Datei.** Fehlt die Kopf-Datei im Index, bleibt der Teil ein
// eigener Kandidat, damit nichts still verschwindet. Als Teil gilt, was die
// Namensform als Folgeteil ausweist (`kopfDateiFuer`), wie in der überlagerten
// Sicht und in der Bereichssuche.

'use strict';

const path = require('node:path');
const { PART_SEP, parsePartBasename } = require('../../shared/document-parts.js');
const { kopfDateiFuer, pfadSchluessel } = require('./part-files.js');
const { buildQueryContext, logicalNameFor } = require('./link-graph.js');

// Folgeteile je Kopf-Datei über alle Dateien der Sicht, in der Reihenfolge der
// Teile. `kopfVon` ordnet jedem zugeordneten Teil (Vergleichs-Schlüssel) den
// Index-Pfad seiner Kopf-Datei zu. Die Vergleichs-Schlüssel der übrigen
// Dateien entstehen nur, wenn es überhaupt einen Folgeteil gibt; ein Bereich
// ohne geteiltes Dokument zahlt je Lauf allein den Blick auf den Namen.
function teileJeKopf(pfade) {
  const alle = [...pfade];
  const kandidaten = alle.filter((p) => p.includes(PART_SEP) && kopfDateiFuer(p));
  const kopfVon = new Map();
  const teileVon = new Map();
  if (kandidaten.length === 0) return { kopfVon, teileVon };
  const istKandidat = new Set(kandidaten);
  const ungeteilt = new Map();
  for (const p of alle) if (!istKandidat.has(p)) ungeteilt.set(pfadSchluessel(p), p);
  for (const teil of kandidaten) {
    const kopf = ungeteilt.get(pfadSchluessel(kopfDateiFuer(teil)));
    if (!kopf) continue;
    kopfVon.set(pfadSchluessel(teil), kopf);
    const liste = teileVon.get(kopf) || [];
    liste.push({ abs: teil, index: parsePartBasename(path.parse(teil).name).index });
    teileVon.set(kopf, liste);
  }
  for (const liste of teileVon.values()) liste.sort((a, b) => a.index - b.index);
  return { kopfVon, teileVon };
}

function vereinigt(listen) {
  return [...new Set(listen.flat())];
}

/**
 * Kontext-Bildung für einen Abfrage-Lauf über eine Sicht.
 *
 * @returns {{ kontext: (absPath: string) => object, blockKontext: (absPath: string) => object, istZugeordneterTeil: (absPath: string) => boolean, kopfDatei: (absPath: string) => string|null }}
 *   `kontext` liefert für eine Kopf-Datei den Kontext des ganzen Dokuments, für
 *   jede andere Datei ihren eigenen, mit Verweisen auf Teile umgeschrieben auf
 *   deren Kopf-Datei. `istZugeordneterTeil` sagt, ob eine Datei als Teil im
 *   Kontext ihrer Kopf-Datei aufgeht und deshalb kein eigener Kandidat ist.
 */
function dokumentKontexte(sicht, root, linkGraph, now, resolveLinkTarget) {
  const { kopfVon, teileVon } = teileJeKopf(sicht.files.keys());
  const basis = (abs) => buildQueryContext(sicht, root, abs, linkGraph, now, resolveLinkTarget);

  // Verweise auf Teile zeigen auf die Kopf-Datei; jede Angabe einmal, Verweise
  // auf das eigene Dokument entfallen.
  const verweise = (listen, eigene) => {
    const gesehen = new Set();
    const aus = [];
    for (const ref of listen.flat()) {
      const kopf = kopfVon.get(pfadSchluessel(ref.path));
      const ziel = kopf ? { path: kopf, name: logicalNameFor(kopf) } : ref;
      const schluessel = pfadSchluessel(ziel.path);
      if ((eigene && eigene.has(schluessel)) || gesehen.has(schluessel)) continue;
      gesehen.add(schluessel);
      aus.push(ziel);
    }
    return aus;
  };

  function kontext(absPath) {
    const eigen = basis(absPath);
    if (teileVon.size === 0) return eigen;
    const teile = teileVon.get(absPath) || [];
    const alle = [eigen, ...teile.map((t) => basis(t.abs))];
    const eigene = teile.length
      ? new Set([absPath, ...teile.map((t) => t.abs)].map(pfadSchluessel))
      : null;
    const dateien = alle.map((c) => c.file);
    return {
      ...eigen,
      file: {
        ...eigen.file,
        size: dateien.reduce((n, f) => n + f.size, 0),
        mtimeMs: Math.max(...dateien.map((f) => f.mtimeMs)),
        tags: vereinigt(dateien.map((f) => f.tags)),
        aliases: vereinigt(dateien.map((f) => f.aliases)),
        inlinks: verweise(
          dateien.map((f) => f.inlinks),
          eigene,
        ),
        outlinks: verweise(
          dateien.map((f) => f.outlinks),
          eigene,
        ),
      },
    };
  }

  const istZugeordneterTeil = (absPath) => kopfVon.size > 0 && kopfVon.has(pfadSchluessel(absPath));

  // Ein Block in einem Folgeteil: Werte des Dokuments, Pfad, Name und Ordner
  // des Teils, damit der Treffer auf die Datei mit dem Anker springt.
  function blockKontext(absPath) {
    const kopf = kopfVon.size > 0 ? kopfVon.get(pfadSchluessel(absPath)) : null;
    if (!kopf) return kontext(absPath);
    const eigen = basis(absPath).file;
    const dokument = kontext(kopf);
    return {
      ...dokument,
      file: {
        ...dokument.file,
        path: eigen.path,
        absPath: eigen.absPath,
        name: eigen.name,
        folder: eigen.folder,
      },
    };
  }

  // Kopf-Datei eines zugeordneten Teils, sonst null: Der Skript-Abzug führt
  // keine Seite je Teil, ein Block im Teil findet seine Seite über diesen Pfad.
  const kopfDatei = (absPath) =>
    kopfVon.size > 0 ? kopfVon.get(pfadSchluessel(absPath)) || null : null;

  return { kontext, blockKontext, istZugeordneterTeil, kopfDatei };
}

module.exports = { dokumentKontexte };
