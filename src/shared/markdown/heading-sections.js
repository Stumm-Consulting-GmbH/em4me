// 4T-002347 (Epic 3E-000184): Die eine Abschnitts-Regel «Überschrift bis zur
// nächsten Überschrift gleichen oder höheren Rangs».
//
// **Warum sie hier steht.** Bis dahin lag die Regel allein im Hauptprozess, im
// Anker-Auszug der Einbettungen (`src/main/index/embed.js`, mit `HEADING_RE`
// aus `src/main/index/parse.js`). Die Quelle `from-section` der Workflows
// braucht dieselbe Regel im prozess-neutralen Format-Kern, und
// `![[Datei#Abschnitt]]` und `from-section "Abschnitt"` sollen denselben
// Abschnitt finden. Eine zweite Fassung im Kern wäre genau die Kopie, gegen die
// die Entwicklungsrichtlinien («Erkennungen haben eine Heimat») stehen; deshalb
// lesen Einbettung, Index und Kern die Regel von hier.
//
// **Verhaltensgleich ausgezogen:** Beide regulären Ausdrücke und beide
// Schleifen sind Zeichen für Zeichen die des Anker-Auszugs. Der Anfang eines
// Abschnitts ist eine Zeile nach `HEADING_RE`, sein Ende die nächste Zeile nach
// `HEADING_END_RE` mit gleichem oder höherem Rang; Code-Blöcke werden nach der
// Zaun-Regel (`fence-level.js`) übersprungen, weil eine Überschrift im Beispiel
// keine ist. Die Überschriften-Zeile gehört zum Bereich; wer nur den Rumpf
// will, beginnt eine Zeile später.
//
// Prozess-neutral: kein Electron, kein DOM, kein Datei-Zugriff.
'use strict';

const { schliesstZaun, zaunOeffnung } = require('./fence-level.js');
const { githubLikeSlug } = require('./slug.js');

// Eine ATX-Überschrift mit ihrem Text in Gruppe 1 (ohne schließende Rauten).
const HEADING_RE = /^#{1,6}\s+(.+?)(?:\s+#{1,6})?\s*$/;
// Die Ende-Prüfung des Anker-Auszugs: Rang in Gruppe 1, Text beliebig.
const HEADING_END_RE = /^(#{1,6})\s+/;
const HEADING_LEVEL_RE = /^(#{1,6})/;

function rangVon(zeile) {
  return (zeile.match(HEADING_LEVEL_RE) || ['', ''])[1].length;
}

// Index der Zeile, an der der Abschnitt ab `start` mit Rang `rang` endet
// (exklusiv), oder `lines.length`. Eine Überschrift in einem Code-Block beendet
// ihn nicht.
function abschnittsEnde(lines, start, rang) {
  let offen = null;
  for (let i = start + 1; i < lines.length; i++) {
    if (offen) {
      if (schliesstZaun(lines[i], offen)) offen = null;
      continue;
    }
    offen = zaunOeffnung(lines[i]);
    if (offen) continue;
    const m = lines[i].match(HEADING_END_RE);
    if (m && m[1].length <= rang) return i;
  }
  return lines.length;
}

/**
 * Alle Überschriften außerhalb von Code-Blöcken mit ihrem Abschnitt.
 *
 * @param {string[]} lines Zeilen des Textes (ohne Zeilenende-Zeichen).
 * @param {number} [from=0] erste zu betrachtende Zeile (etwa nach dem Dateikopf).
 * @returns {{text: string, slug: string, level: number, start: number, end: number}[]}
 *   `start` ist der Index der Überschriften-Zeile, `end` exklusiv.
 */
function headingSections(lines, from = 0) {
  const out = [];
  let offen = null;
  for (let i = from; i < lines.length; i++) {
    if (offen) {
      if (schliesstZaun(lines[i], offen)) offen = null;
      continue;
    }
    offen = zaunOeffnung(lines[i]);
    if (offen) continue;
    const m = lines[i].match(HEADING_RE);
    if (!m) continue;
    const level = rangVon(lines[i]);
    out.push({ text: m[1], slug: githubLikeSlug(m[1]), level, start: i, end: 0 });
  }
  for (const s of out) s.end = abschnittsEnde(lines, s.start, s.level);
  return out;
}

/**
 * Der erste Abschnitt, dessen Überschrift die gesuchte Kennung trägt.
 *
 * @param {string[]} lines Zeilen des Textes.
 * @param {string} wantedSlug Kennung nach `githubLikeSlug`.
 * @returns {{start: number, end: number, level: number}|null}
 */
function findHeadingSection(lines, wantedSlug) {
  let offen = null;
  for (let i = 0; i < lines.length; i++) {
    if (offen) {
      if (schliesstZaun(lines[i], offen)) offen = null;
      continue;
    }
    offen = zaunOeffnung(lines[i]);
    if (offen) continue;
    const m = lines[i].match(HEADING_RE);
    if (m && githubLikeSlug(m[1]) === wantedSlug) {
      const level = rangVon(lines[i]);
      return { start: i, end: abschnittsEnde(lines, i, level), level };
    }
  }
  return null;
}

/**
 * 4T-003195: Der Abschnitt der Überschrift, die in der gerenderten Ansicht den
 * Anker trägt (Klartext ohne Auszeichnung, eigene Kennung `{#id}`, Gleichnamige
 * mit `-1`, unterstrichene Überschriften; Kopf-Block und private Kommentare
 * zählen nicht). Seit 4T-003404 (Nachtrag Fehler-Release 2) endet ein Ziel mit
 * Raute nach der Regel von `findHeadingSection` wie im Release 1.166.1; nur ein
 * Ziel ohne Raute endet vor der nächsten Überschrift der Ansicht gleichen oder
 * höheren Rangs, auch einer unterstrichenen. Eine Überschrift in Zitat oder Liste
 * trägt zwar einen Anker, ist aber kein Abschnitt und beendet auch keinen.
 *
 * Nur für die Einbettung: Die Workflow-Befehle suchen weiter allein über
 * `headingSections`, weil ein gezählter Anker oder eine eigene Kennung einen
 * schreibenden Befehl in einen fremden Abschnitt führen kann.
 *
 * @param {{slug: string, ebene: number, zeile: number, tiefe: number}[]|null} liste
 *   Die Überschriften der Anzeige in Dokument-Reihenfolge, Zeilen ab 0 im ganzen
 *   Text (`anzeigeUeberschriftenQuelle` in toc.js); null ohne Antwort des Kerns.
 * @param {string[]} lines Zeilen des Textes ohne BOM.
 * @param {string} anker Anker aus dem Verweis.
 * @returns {{start: number, end: number, level: number}|null}
 */
function findeAbschnittNachAnzeige(liste, lines, anker) {
  if (!anker || !Array.isArray(liste)) return null;
  // Wie beim Sprung: erst die Kennung des Ankers, dann der Anker wörtlich
  // (eine eigene Kennung mit Großbuchstaben).
  const gesucht = githubLikeSlug(anker) || anker;
  let i = liste.findIndex((e) => e.slug === gesucht);
  if (i < 0 && gesucht !== anker) i = liste.findIndex((e) => e.slug === anker);
  if (i < 0) return null;
  const ziel = liste[i];
  if (ziel.tiefe !== 0 || ziel.zeile < 0 || ziel.zeile >= lines.length) return null;
  // 4T-003404 (Nachtrag Fehler-Release 2): Steht das Ziel mit Raute da, endet
  // der Abschnitt wie im Release 1.166.1 an der nächsten Raute gleichen oder
  // höheren Rangs (Akzeptanzkriterium 5 von 4T-003195). Ein Absatz mit `---`
  // oder `===` ohne Leerzeile darunter beendet ihn nicht, obwohl die Ansicht ihn
  // als Überschrift zeigt. Nur ein Ziel ohne Raute (unterstrichen oder
  // eingerückt), das 1.166.1 gar nicht fand, endet nach den Überschriften der
  // Ansicht.
  if (HEADING_RE.test(lines[ziel.zeile])) {
    const level = rangVon(lines[ziel.zeile]);
    return { start: ziel.zeile, end: abschnittsEnde(lines, ziel.zeile, level), level };
  }
  let end = lines.length;
  for (let k = i + 1; k < liste.length; k++) {
    if (liste[k].tiefe === 0 && liste[k].ebene <= ziel.ebene && liste[k].zeile > ziel.zeile) {
      end = liste[k].zeile;
      break;
    }
  }
  return { start: ziel.zeile, end, level: ziel.ebene };
}

module.exports = {
  HEADING_RE,
  headingSections,
  findHeadingSection,
  findeAbschnittNachAnzeige,
};
