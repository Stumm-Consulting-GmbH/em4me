// 4T-002769 (Epic 3E-000269, Entwurf A2): Welche Datei darf in das Paket einer
// Datenbank?
//
// Zuständigkeit in einem Satz: die eine Stelle, die zu einem relativen Pfad
// sagt, ob er in ein Paket darf und als was. Es ist eine **Positiv-Liste**:
// Was sie nicht nennt, reist nicht mit. Damit bleiben Begleitdateien,
// Bereichs-Dateien, Sperr-Ordner und Zwischendateien draußen, ohne dass sie
// hier einzeln ausgeschlossen werden müssten (S1).
//
// Die Markdown-Endungen sind die des Index-Scans (`MD_EXT_RE` aus
// `link-scan.js`, gelesen von `src/main/index/scan.js`); die Bild-Endungen die
// aus `bild-endungen.js`, die Endung der Änderungsbelege die aus
// `markdown-data-family.js`. Alle drei werden geladen, nicht abgeschrieben,
// damit ein Paket nie andere Dateien kennt als der Bereich.
//
// Etappe 3: Dieselbe Menge gibt es auch als feste Liste der Endungen
// (`paketEndungen`), die Prüfung und Schreiben dem Archiv-Baustein reichen.
//
// Prozessneutral: kein Datei-Zugriff, kein Electron, kein DOM.
'use strict';

const { MD_EXT_RE } = require('../markdown/link-scan.js');
const { BILD_ENDUNGEN, istBildDatei } = require('../bild-endungen.js');
const { MDDL_EXT } = require('../markdown-data-family.js');

// Die Endung der Änderungsbelege, ohne Punkt, aus der einen Stelle, die die
// Familie der Begleitdateien festlegt. Sie reist allein, wenn der Aufrufer es
// sagt.
const BELEG_ENDUNG = MDDL_EXT.slice(1);

// Die drei Arten einer zugelassenen Datei.
const ART_MARKDOWN = 'markdown';
const ART_BILD = 'bild';
const ART_BELEG = 'beleg';

// Ein Pfad ist nur brauchbar, wenn er Text ist, nicht leer, und kein Segment
// mit einem Punkt beginnt; das trifft versteckte Dateien, Sperr-Ordner und
// Zwischendateien ebenso wie `.` und `..`.
function segmenteBrauchbar(pfad) {
  if (typeof pfad !== 'string' || pfad === '') return false;
  return pfad.split('/').every((segment) => segment !== '' && !segment.startsWith('.'));
}

/**
 * Als was darf diese Datei in ein Paket?
 *
 * Die Art des Änderungsbelegs wird unabhängig davon genannt, ob die
 * Änderungsbelege mitreisen; das entscheidet `darfInsPaket`.
 *
 * @param {string} pfad Relativer Pfad mit Schrägstrichen.
 * @returns {'markdown'|'bild'|'beleg'|null} null für jede andere Datei.
 */
function paketArtVon(pfad) {
  if (!segmenteBrauchbar(pfad)) return null;
  const name = pfad.slice(pfad.lastIndexOf('/') + 1);
  if (MD_EXT_RE.test(name)) return ART_MARKDOWN;
  if (istBildDatei(name)) return ART_BILD;
  if (new RegExp(`\\.${BELEG_ENDUNG}$`, 'i').test(name)) return ART_BELEG;
  return null;
}

/**
 * Darf diese Datei in das Paket?
 *
 * @param {string} pfad Relativer Pfad mit Schrägstrichen.
 * @param {{belegeReisenMit?: boolean}} [angaben] Ob die Änderungsbelege
 *   mitreisen; ohne Angabe reisen sie nicht mit.
 * @returns {boolean}
 */
function darfInsPaket(pfad, angaben) {
  const art = paketArtVon(pfad);
  if (art === null) return false;
  if (art === ART_BELEG) return Boolean(angaben && angaben.belegeReisenMit === true);
  return true;
}

// Die Markdown-Endungen als Liste, gelesen aus dem Muster des Index-Scans. Das
// Muster hat die Form `\.(md|markdown|…)$`; hat es eine andere, bricht das
// Laden laut ab, statt eine Liste zu raten, die vom Index abwiche.
function markdownEndungenAusMuster(muster) {
  const treffer = /^\\\.\(([a-z0-9]+(?:\|[a-z0-9]+)*)\)\$$/.exec(muster.source);
  if (!treffer || !muster.flags.includes('i'))
    throw new Error(`paket-positivliste: Muster der Markdown-Endungen unbekannt: ${muster}`);
  return treffer[1].split('|').map((endung) => `.${endung}`);
}

const MARKDOWN_ENDUNGEN = Object.freeze(markdownEndungenAusMuster(MD_EXT_RE));
const BILD_LISTE = Object.freeze([...BILD_ENDUNGEN].map((endung) => `.${endung}`));
const OHNE_BELEGE = Object.freeze([...MARKDOWN_ENDUNGEN, ...BILD_LISTE]);
const MIT_BELEGEN = Object.freeze([...OHNE_BELEGE, `.${BELEG_ENDUNG}`]);

/**
 * Die feste Liste der Endungen, die ein Paket tragen darf, in der Form, die
 * der Archiv-Baustein verlangt (`.md`, `.png`, …). Es ist dieselbe Menge, die
 * `paketArtVon` zulässt; Prüfung, Schreiben und Lesen des Pakets nehmen diese
 * Liste und leiten keine aus den Dateien selbst ab.
 *
 * @param {{belegeReisenMit?: boolean}} [angaben] Ob die Änderungsbelege
 *   mitreisen; ohne Angabe reisen sie nicht mit, und `.mddl` fehlt.
 * @returns {readonly string[]}
 */
function paketEndungen(angaben) {
  return angaben && angaben.belegeReisenMit === true ? MIT_BELEGEN : OHNE_BELEGE;
}

module.exports = {
  BELEG_ENDUNG,
  ART_MARKDOWN,
  ART_BILD,
  ART_BELEG,
  paketArtVon,
  darfInsPaket,
  paketEndungen,
};
