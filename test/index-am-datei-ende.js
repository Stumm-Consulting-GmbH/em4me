// 4T-003347 (Epic 3E-000156): Kein Bereichs-Index überlebt das Ende seiner
// Prüfdatei, wenn sein Ordner nicht mehr da ist.
//
// **Wozu.** Eine Prüfdatei, die einen Bereichs-Index aufbaut, gibt ihn im
// Abbau-Haken wieder frei und löscht danach den Wegwerf-Ordner. `releaseRoot`
// ohne Kennung baut einen Index aber nur ab, wenn ihn keine Halter-Kennung
// mehr hält; sonst bleibt er eingetragen. Ohne Halter wartet der Abbau 60 s
// auf seinen Zeitgeber, den das Zeitgeber-Buch am Datei-Ende löscht. Beides
// ließ einen Index auf einen gelöschten Ordner stehen. Gemessen am 2026-12-23:
// 24 Prüfdateien hinterließen zusammen 189 solcher Einträge. Ein Fehler im
// Programm ist das nicht (dort gibt jeder Halter frei, und die Bereiche bleiben
// stehen). Es ist ein Muster der Prüfdateien, das bei jeder neuen Prüfdatei
// wiederkommen kann; das entprellte Schreiben des Zwischenspeichers kann dann
// in den gelöschten Ordner laufen.
//
// **Wie.** `findeReste` liest die Index-Einträge und meldet jeden, dessen
// Wurzel nicht mehr existiert, samt Halter-Kennungen und Zeitgeber-Zustand.
// `pruefeIndexAmDateiEnde` wirft mit einer Meldung, die Prüfdatei, Wurzel und
// Halter nennt und auf die Abbau-Hilfe `baueIndizesAb` in
// test/unit/index-abbau-helfer.js verweist. Eingehängt wird das in der einen
// Vorbereitungs-Datei der Unit-Suite (test/zeitgrenze-je-fall.js); ihr
// Abbau-Haken läuft nach den Abbau-Haken der Prüfdatei selbst.
//
// **Kosten.** Der Wächter lädt das Index-Modul nicht selbst. Er schaut nur
// nach, ob `src/main/index/store.js` im Modul-Speicher von Node liegt; ohne
// Index-Modul (Renderer, Werkzeuge, Skripte) tut er nichts.
//
// **Grenzen, bewusst.** Ein Index auf einen Ordner, den es noch gibt, gilt
// nicht als Rest: Eine Prüfdatei darf einen gehaltenen Index auf einen festen
// Ordner des Repositoriums stehen lassen, ohne dass etwas in einen gelöschten
// Ordner schreibt. Die Ausnahme-Liste nennt Prüfdateien, deren Aufräumen ein
// anderer Vorgang korrigiert; sie wird mit dessen Integration geleert.

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require_ = createRequire(import.meta.url);
const STORE_PFAD = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'main',
  'index',
  'store.js',
);

// Prüfdateien, deren Aufräumen ein anderer Vorgang korrigiert (4T-003313 des
// Epics 3E-000503 auf seinem Zweig). Mit dessen Integration entfällt die Liste.
export const AUSNAHMEN = Object.freeze([
  'area-stats.test.js',
  'area-stats-verweise-folgeteile.test.js',
  'verweise-ohne-ziel.test.js',
]);

// Schlüssel für den Vergleich mit dem Modul-Speicher: Unter Windows kann die
// Schreibung des Laufwerks-Buchstabens abweichen (vgl.
// test/e2e/helpers/haupt-zugriff.js); ein zeichengenauer Vergleich schwiege dann
// still für alle Prüfdateien.
const vergleichsSchluessel = (p) => {
  const n = path.normalize(p);
  return process.platform === 'win32' ? n.toLowerCase() : n;
};

// Die Index-Einträge, falls das Index-Modul geladen ist; sonst null.
export function geladeneIndizes(cache = require_.cache) {
  let modul = cache[STORE_PFAD];
  if (!modul) {
    const gesucht = vergleichsSchluessel(STORE_PFAD);
    const schluessel = Object.keys(cache).find((k) => vergleichsSchluessel(k) === gesucht);
    modul = schluessel ? cache[schluessel] : undefined;
  }
  return modul?.exports?.indexes ?? null;
}

// Jeder Eintrag, dessen Wurzel nicht mehr existiert.
export function findeReste(indexes, existiert = fs.existsSync) {
  const reste = [];
  for (const [wurzel, eintrag] of indexes) {
    if (existiert(wurzel)) continue;
    reste.push({
      wurzel,
      halter: eintrag?.ownerKeys ? [...eintrag.ownerKeys] : [],
      zeitgeber: Boolean(eintrag?.softTimer),
    });
  }
  return reste;
}

export function meldung(datei, reste) {
  const zeilen = reste.map(
    (r) =>
      `  - ${r.wurzel} (Halter: ${r.halter.length ? r.halter.join(', ') : 'keiner'}` +
      `${r.zeitgeber ? ', Abbau-Zeitgeber gesetzt' : ''})`,
  );
  return [
    `index-am-datei-ende: ${datei} lässt ${reste.length} Bereichs-Index(e) auf gelöschte Ordner stehen:`,
    ...zeilen,
    'Abhilfe: im Abbau-Haken vor dem Löschen des Ordners `await baueIndizesAb(wurzeln)` aus',
    'test/unit/index-abbau-helfer.js aufrufen; sie gibt jede Halter-Kennung frei und wartet den Abbau ab.',
    'Die letzte Kennung nie vorher im Fall unter echter Uhr freigeben: Einen schon laufenden',
    'Abbau-Zeitgeber kann die gestellte Uhr nicht mehr ablaufen lassen.',
  ].join('\n');
}

// Der Haken am Datei-Ende. `datei` ist der Pfad der Prüfdatei.
export function pruefeIndexAmDateiEnde(datei, opts = {}) {
  const indexes = opts.indexes === undefined ? geladeneIndizes() : opts.indexes;
  if (!indexes || indexes.size === 0) return;
  const name = path.basename(String(datei || ''));
  if ((opts.ausnahmen ?? AUSNAHMEN).includes(name)) return;
  const reste = findeReste(indexes, opts.existiert);
  if (reste.length) throw new Error(meldung(name || '(unbekannte Prüfdatei)', reste));
}
