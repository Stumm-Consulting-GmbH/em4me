// 4T-003216: Welche Dateien eines Ordners gehören zu einem geteilten Dokument?
//
// Ein großes Dokument liegt als Kopf-Datei und Folgeteile im Ordner. Gefunden
// werden die Teile über den Namen (`scanPartFiles`, `teileNachNamen`); ob eine
// so gefundene Datei wirklich dazugehört, entscheidet ihre Zuordnungs-Zeile
// (`gehoertZumDokument`, `scanOwnParts`). Entscheidung der Steuerung vom
// 2026-12-16, Option A: Eine Datei ohne Zuordnungs-Zeile oder mit einer Zeile,
// die eine andere Position nennt, zählt nicht zum Dokument, und ein
// ungeteiltes Dokument hat keine Teile. Der Grundname der Zeile entscheidet
// nichts, damit ein außerhalb der Anwendung umbenanntes Dokument ganz bleibt.
//
// Blatt-Modul ohne Schreib-Zugriff, ausgeschnitten aus `document-parts-io.js`,
// das die Namen weiter ausführt.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');

const { pathCompareKey } = require('../../shared/platform.js');
const { orderPartFiles, partInfoOf } = require('../../shared/document-assembly.js');
const { FIRST_PART_INDEX, isPartBasename } = require('../../shared/document-parts.js');
const { normalizeForCompare } = require('./save-guard');

// Endungs-Liste wie im übrigen Bestand (src/main/area/area-path.js u.a.).
const MD_EXTENSION_RE = /\.(md|markdown|mdown|mkd)$/i;

// Sucht die Teil-Dateien im Verzeichnis des Dokuments.
// Geliefert werden Basenames OHNE Endung, wie orderPartFiles sie erwartet,
// zusammen mit der Zuordnung Basename -> realer Dateiname.
//
// 4T-002771 (E3): `liesVerzeichnis` ersetzt auf Wunsch das Lesen von der
// Platte, mit der Form von `fs.readdir(dir, { withFileTypes: true })`. Die
// Prüfung eines Paket-Inhalts sieht so die Verzeichnisse des Inhalts statt die
// der Platte; ohne Angabe bleibt alles, wie es war.
async function scanPartFiles(dir, liesVerzeichnis = null) {
  let eintraege;
  try {
    eintraege =
      typeof liesVerzeichnis === 'function'
        ? await liesVerzeichnis(dir, { withFileTypes: true })
        : await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return { basenames: [], dateien: new Map() };
  }
  const basenames = [];
  const dateien = new Map();
  for (const e of eintraege) {
    if (!e.isFile()) continue;
    if (!MD_EXTENSION_RE.test(e.name)) continue;
    const basename = e.name.replace(MD_EXTENSION_RE, '');
    basenames.push(basename);
    dateien.set(pathCompareKey(basename), e.name);
  }
  return { basenames, dateien };
}

/**
 * Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antworten 117 und
 * 122): Was ausgelassen wird, wird immer genannt. Die Gründe, aus denen eine
 * Datei mit dem Namen eines Folgeteils nicht zum Dokument zählt.
 *
 * - `ohneZuordnung`: Die Datei trägt keine Zuordnungs-Zeile.
 * - `anderePosition`: Ihre Zuordnungs-Zeile nennt eine andere Position, als
 *   ihr Name trägt.
 * - `kopfUngeteilt`: Die Kopf-Datei trägt keine Zuordnungs-Zeile; ein
 *   ungeteiltes Dokument hat keine Teile.
 */
const AUSLASS_GRUENDE = Object.freeze({
  ohneZuordnung: 'ohneZuordnung',
  anderePosition: 'anderePosition',
  kopfUngeteilt: 'kopfUngeteilt',
});

/**
 * Der eine Ort der Regel aus 4T-003216 (Option A): Warum zählt die gelesene
 * Datei nicht zum Dokument der Kopf-Datei? `null` heißt, sie gehört dazu: die
 * Kopf-Datei immer, ein Folgeteil, wenn seine Zuordnungs-Zeile die Position
 * nennt, die sein Name trägt. Lese-Weg, Teile-Suche und Datenbank fragen alle
 * diese Funktion, damit keiner eine Datei anders einordnet als der andere.
 *
 * @param {{index: number, pfad: string, content: string}} teil gelesene Datei,
 *   Inhalt ohne BOM und mit LF.
 * @param {string} headPath Pfad der Kopf-Datei.
 * @returns {string|null} ein Wert aus `AUSLASS_GRUENDE` oder `null`.
 */
function auslassGrund(teil, headPath) {
  if (teil.index === FIRST_PART_INDEX) return null;
  if (pathCompareKey(teil.pfad) === pathCompareKey(headPath)) return null;
  const zeile = partInfoOf(teil.content);
  if (!zeile) return AUSLASS_GRUENDE.ohneZuordnung;
  return zeile.index === teil.index ? null : AUSLASS_GRUENDE.anderePosition;
}

// 4T-003216: Gehört die gelesene Datei zum Dokument der Kopf-Datei?
function gehoertZumDokument(teil, headPath) {
  return auslassGrund(teil, headPath) === null;
}

// 4T-003216: die Positionen, die zwischen der ersten und der höchsten fehlen.
function lueckenIn(teile) {
  const vorhanden = new Set(teile.map((t) => t.index));
  const hoechste = Math.max(FIRST_PART_INDEX, ...vorhanden);
  const luecken = [];
  for (let i = FIRST_PART_INDEX; i < hoechste; i++) if (!vorhanden.has(i)) luecken.push(i);
  return luecken;
}

/**
 * Nachtrag vom 2026-12-23 (Antworten 117 und 122 der Steuerung): Die
 * Folgeteile eines Dokuments UND die Dateien, die dem Namen nach Folgeteile
 * wären, aber nicht dazugehören, je mit Grund. Das ist die eine Auskunft, die
 * Öffnen, Speichern, Umbenennen, Verschieben und die Datenbank brauchen: Wer
 * nur die zugehörigen Teile nimmt, lässt die übrigen still liegen, und genau
 * das darf nicht mehr unbemerkt geschehen.
 *
 * Regel wie in 4T-003216 (Option A): Ein ungeteiltes Dokument hat keine Teile
 * (`kopfUngeteilt`), ein geteiltes nur die, deren Zuordnungs-Zeile die
 * Position ihres Namens nennt (`auslassGrund`). Lässt sich die Kopf-Datei
 * nicht lesen, bleibt es bei den Namen: Dann ist nicht zu entscheiden, ob sie
 * geteilt ist, und ein zerrissenes Dokument wiegt schwerer. Ein nicht lesbarer
 * Folgeteil zählt aus demselben Grund dazu: Nicht lesbar heißt nicht fremd.
 *
 * @param {string} absolute Pfad der Kopf-Datei.
 * @param {Function|null} [liesVerzeichnis] wie bei `scanPartFiles`.
 * @param {Function|null} [liesDatei] ersetzt auf Wunsch das Lesen einer Datei
 *   als Text (`(pfad) => Promise<string>`).
 * @returns {Promise<{teile: string[], ausgelassen: Array<{pfad: string,
 *   index: number, grund: string}>}>} beide in Positions-Ordnung; `teile` ohne
 *   die Kopf-Datei.
 */
async function teileMitAuslassung(absolute, liesVerzeichnis = null, liesDatei = null) {
  const leer = { teile: [], ausgelassen: [] };
  const datei = path.basename(absolute);
  if (!MD_EXTENSION_RE.test(datei)) return leer;
  if (isPartBasename(datei.replace(MD_EXTENSION_RE, ''))) return leer;
  const lies = typeof liesDatei === 'function' ? liesDatei : (p) => fs.readFile(p, 'utf8');
  const kandidaten = await teileNachNamen(absolute, liesVerzeichnis);
  if (kandidaten.length === 0) return leer;
  let kopf;
  try {
    kopf = await lies(absolute);
  } catch {
    return { teile: kandidaten.map((k) => k.pfad), ausgelassen: [] };
  }
  if (!partInfoOf(normalizeForCompare(kopf))) {
    return {
      teile: [],
      ausgelassen: kandidaten.map((k) => ({
        pfad: k.pfad,
        index: k.index,
        grund: AUSLASS_GRUENDE.kopfUngeteilt,
      })),
    };
  }
  const teile = [];
  const ausgelassen = [];
  for (const kandidat of kandidaten) {
    let content;
    try {
      content = normalizeForCompare(await lies(kandidat.pfad));
    } catch {
      // Nicht lesbar heißt nicht fremd; der Lese-Weg meldet den Teil dann auch.
      teile.push(kandidat.pfad);
      continue;
    }
    const grund = auslassGrund({ index: kandidat.index, pfad: kandidat.pfad, content }, absolute);
    if (grund === null) teile.push(kandidat.pfad);
    else ausgelassen.push({ pfad: kandidat.pfad, index: kandidat.index, grund });
  }
  return { teile, ausgelassen };
}

/**
 * 4T-003216: Die Pfade der Folgeteile, die wirklich zum Dokument gehören, in
 * Positions-Ordnung und ohne die Kopf-Datei. Wer auch wissen muss, welche
 * Dateien dabei ausgelassen wurden, fragt `teileMitAuslassung`; ein Vorgang,
 * der schreibt, verschiebt oder ausgibt, muss das wissen.
 *
 * @param {string} absolute Pfad der Kopf-Datei.
 * @param {Function|null} [liesVerzeichnis] wie bei `scanPartFiles`.
 * @param {Function|null} [liesDatei] wie bei `teileMitAuslassung`.
 * @returns {Promise<string[]>}
 */
async function scanOwnParts(absolute, liesVerzeichnis = null, liesDatei = null) {
  return (await teileMitAuslassung(absolute, liesVerzeichnis, liesDatei)).teile;
}

/**
 * 4T-003216: Die Dateien im Ordner, die dem NAMEN nach Folgeteile des Dokuments
 * sind, ohne Blick in ihren Inhalt. Das ist die Frage «liegt hier etwas, das
 * als Teil dieses Dokuments gelesen würde?», wie die Prüfung vor einem Einzug
 * und vor der ersten Teilung sie stellt; welche davon wirklich dazugehören,
 * sagt `scanOwnParts`.
 *
 * @param {string} absolute Pfad der Kopf-Datei, sie muss nicht bestehen.
 * @param {Function|null} [liesVerzeichnis] wie bei `scanPartFiles`.
 * @returns {Promise<Array<{index: number, pfad: string}>>} in Positions-Ordnung.
 */
async function teileNachNamen(absolute, liesVerzeichnis = null) {
  const dir = path.dirname(absolute);
  const basename = path.parse(absolute).name;
  const { basenames, dateien } = await scanPartFiles(dir, liesVerzeichnis);
  const geordnet = orderPartFiles(basename, basenames, pathCompareKey);
  const treffer = [];
  for (const part of geordnet.parts) {
    if (part.index === FIRST_PART_INDEX) continue;
    const datei = dateien.get(pathCompareKey(part.basename));
    if (datei) treffer.push({ index: part.index, pfad: path.join(dir, datei) });
  }
  return treffer;
}

module.exports = {
  MD_EXTENSION_RE,
  AUSLASS_GRUENDE,
  scanPartFiles,
  auslassGrund,
  gehoertZumDokument,
  lueckenIn,
  teileMitAuslassung,
  scanOwnParts,
  teileNachNamen,
};
