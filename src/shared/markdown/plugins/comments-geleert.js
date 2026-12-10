// 4T-003046 (Story 4S-000127, AK10): Ein Text, in dem jedes Zeichen eines
// privaten Kommentars durch ein Füllzeichen ersetzt ist; Länge und Zeilenenden
// bleiben.
//
// **Warum ein eigenes Modul.** Der Kern entstand im Such-Index des
// Hauptprozesses (index/index-kommentare.js) für die Bereichssuche und
// «Ersetzen im Bereich» auf der Platte. Seit Runde 2 der Reviews zu 4T-003046
// (Sicherheits-Review, Befund 1) braucht ihn auch der Anzeige-Prozess: Eine
// geänderte, offene Datei bekommt die Ersetzung auf ihren Puffer
// (renderer/modules/search/search-ersetzen.js), und dort muss derselbe Schutz
// gelten wie auf der Platte. Der Kern ist deshalb prozess-neutral und kennt den
// Zerleger nicht: Die bereinigte Fassung des Rumpfs reicht der Aufrufer herein,
// im Hauptprozess aus dem Zerleger des Index, im Anzeige-Prozess über die
// Brücke `quelltextOhneKommentare` des Vorlade-Skripts.
'use strict';

const { findPercentCommentRanges, stripPercentComments, markerStellen } = require('./comments.js');
const { extractFrontmatter } = require('../frontmatter.js');

// Obergrenzen für den Abgleich in Sonder-Blöcken, gezählt in Rechenschritten
// (Zeichen der Original-Zeile mal Zeichen der bereinigten Zeile): je Zeile und,
// seit dem Zweitblick zu 4T-003046 (Runde 1, Befund 4), je Dokument. Darüber
// gilt die sichere Seite: Die Zeile wird ganz geleert.
const MAX_ABGLEICH = 1e6;
const MAX_ABGLEICH_DOKUMENT = 2e7;

// Die Stellen einer Zeile, die außerhalb jedes Marker-Paars liegen, nach einer
// von zwei Lesarten (Zweitblick zu 4T-003046, Runde 1, Befund 1). Lesart 0:
// Die Marker paaren sich von vorn, ein letzter ohne Partner öffnet bis zum
// Zeilenende. Lesart 1: Der erste Marker schließt einen Kommentar, der vor der
// Zeile begann; die übrigen paaren sich von vorn. Die Marker-Erkennung ist
// dieselbe wie in der Block-Regel (Maskierung mit `\`).
function freieStellen(zeile, marker, lesart) {
  const frei = new Uint8Array(zeile.length).fill(1);
  // Schon geleerte Stellen (Fließtext-Regel) bleiben leer.
  for (let i = 0; i < zeile.length; i++) if (zeile.charCodeAt(i) === 0) frei[i] = 0;
  const sperre = (von, bis) => frei.fill(0, von, Math.min(bis, zeile.length));
  let k = 0;
  if (lesart === 1 && marker.length) {
    sperre(0, marker[0] + 2);
    k = 1;
  }
  for (; k < marker.length; k += 2) {
    sperre(marker[k], k + 1 < marker.length ? marker[k + 1] + 2 : zeile.length);
  }
  return frei;
}

// Längste gemeinsame Teilfolge von `zeile` und `sauber`, die nur Zeichen an
// freien Stellen hält. Liefert die gehaltenen Stellen und ihre Zahl.
function ausrichten(zeile, sauber, frei) {
  const n = zeile.length;
  const m = sauber.length;
  const breite = m + 1;
  const tafel = new Uint32Array((n + 1) * breite);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      tafel[i * breite + j] =
        frei[i] && zeile[i] === sauber[j]
          ? tafel[(i + 1) * breite + j + 1] + 1
          : Math.max(tafel[(i + 1) * breite + j], tafel[i * breite + j + 1]);
    }
  }
  const gehalten = new Uint8Array(n);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (
      frei[i] &&
      zeile[i] === sauber[j] &&
      tafel[i * breite + j] === tafel[(i + 1) * breite + j + 1] + 1
    ) {
      gehalten[i] = 1;
      i++;
      j++;
    } else if (tafel[i * breite + j + 1] > tafel[(i + 1) * breite + j]) {
      j++;
    } else {
      i++;
    }
  }
  return { gehalten, zahl: tafel[0] };
}

// Leert in `zeile` jedes Zeichen, das nicht zur bereinigten Fassung `sauber`
// gehört; die Länge bleibt. Gehalten werden nur Zeichen außerhalb der
// Marker-Paare der Zeile, und nur so viele, wie eine gemeinsame Teilfolge mit
// `sauber` trägt. Damit besteht die Zeile danach nur aus Zeichen der
// bereinigten Fassung in ihrer Reihenfolge, und kein Zeichen zwischen zwei
// Markern bleibt stehen, auch wenn es im sichtbaren Text noch einmal vorkommt
// (Zweitblick zu 4T-003046, Runde 1, Befund 1: vorher konnte der Abgleich ein
// Wort im Kommentar halten und das gleiche sichtbare Wort leeren).
//
// Welche Lesart der Marker gilt, weiß die Zeile allein nicht: Ein Kommentar
// kann in einer früheren Zeile begonnen haben. Gewählt wird die Lesart, die
// mehr von `sauber` trägt; tragen beide gleich viel, gilt die sichere Seite und
// die Zeile wird ganz geleert. Ein sichtbares Wort kann damit unauffindbar
// werden, Kommentar-Text nie auffindbar.
function zeileAngleichen(zeile, sauber, fueller, budget) {
  const n = zeile.length;
  const m = sauber.length;
  const leer = fueller.repeat(n);
  if (m === 0) return leer;
  const marker = markerStellen(zeile);
  const lesarten = marker.length ? [0, 1] : [0];
  const kosten = n * m * lesarten.length;
  if (n * m > MAX_ABGLEICH || kosten > budget.rest) return leer;
  budget.rest -= kosten;
  const ergebnisse = lesarten.map((l) => ausrichten(zeile, sauber, freieStellen(zeile, marker, l)));
  let beste = ergebnisse[0];
  if (ergebnisse.length === 2) {
    if (ergebnisse[0].zahl === ergebnisse[1].zahl) return leer;
    if (ergebnisse[1].zahl > ergebnisse[0].zahl) beste = ergebnisse[1];
  }
  let aus = '';
  for (let i = 0; i < n; i++) aus += beste.gehalten[i] ? zeile[i] : fueller;
  return aus;
}

const ZEILEN_TRENNER = /(\r\n|\r|\n)/;

// Inneres Füllzeichen: Es kommt in Markdown praktisch nie vor und gleicht kein
// Zeichen der bereinigten Fassung, deshalb hält der Abgleich eine schon
// geleerte Stelle nie fest. Nach außen wird es durch das gewünschte
// Füllzeichen ersetzt; damit liefern beide Füllzeichen dieselben Stellen.
const INNEN = '\u0000';

/**
 * Ein Text, in dem jedes Zeichen eines privaten Kommentars durch ein Füllzeichen
 * ersetzt ist; Länge und Zeilenenden bleiben (4T-003046, Story 4S-000127,
 * AK10, Entscheidung der Steuerung vom 2026-12-03 zu Frage 2, Option A).
 *
 * Für die Bereichssuche und «Ersetzen im Bereich»: Treffer tragen
 * Zeichen-Offsets, nach denen in die Datei oder den Puffer geschrieben wird,
 * und Zeile und Spalte für den Sprung. Ein verkürzter Text verschöbe beides;
 * ein gleich langer hält jede Stelle außerhalb eines Kommentars an ihrem Platz.
 * Mit dem Füllzeichen `\u0000` zeigt das Ergebnis die geleerten Stellen, die
 * beim Ersetzen geschützt werden (`kommentarSchutzAus` in ersetzen-kern.js).
 *
 * **Dieselbe Erkennung wie Anzeige und Such-Index.** Was entfällt, sagt die
 * bereinigte Fassung des Rumpfs (`sauberGeber`, beim Aufrufer
 * `textOhneKommentare` mit dem Zerleger und den Erweiterungen seiner Instanz).
 * Im Fließtext sind die Kommentar-Stellen bekannt (`findPercentCommentRanges`,
 * dieselbe Quelle wie beim Entfernen), sie werden zeichengenau geleert. Eine
 * Zeile, die erst die Regel eines Sonder-Blocks ändert (Datentabelle, Canvas,
 * Dashboard und weitere), wird gegen ihre bereinigte Fassung abgeglichen
 * (`zeileAngleichen`). Weicht die Zeilenzahl ab, was die Zeilentreue der
 * Bereinigung ausschließt, oder liefert `sauberGeber` keine Zeichenkette, gilt
 * die sichere Seite und der ganze Rumpf wird geleert.
 *
 * Der Kopf-Block bleibt roh, wie in der Anzeige und im Index. Wo er endet,
 * sagt dieselbe Erkennung wie in der Anzeige (`extractFrontmatter`;
 * Sicherheits-Review zu 4T-003046, Runde 1, Hinweis 2).
 *
 * @param {string} text Inhalt einer Datei.
 * @param {string} fueller Ein Zeichen.
 * @param {(rumpf: string) => (string|null)} sauberGeber Der Rumpf ohne private
 *   Kommentare, zeilentreu.
 * @returns {string} Gleich langer Text; ohne Marker derselbe.
 */
function textMitGeleertenKommentaren(text, fueller, sauberGeber) {
  if (typeof text !== 'string' || !text.includes('%%')) return text;
  const kopfLaenge = extractFrontmatter(text).endOffset || 0;
  const kopf = text.slice(0, kopfLaenge);
  const rumpf = text.slice(kopfLaenge);
  if (!rumpf.includes('%%')) return text;

  const sauber = sauberGeber(rumpf);
  if (sauber === rumpf) return text;
  if (typeof sauber !== 'string') return kopf + rumpf.replace(/[^\n\r]/g, fueller);
  const aussen = (s) => (fueller === INNEN ? s : s.split(INNEN).join(fueller));

  // Fließtext: die Stellen zeichengenau leeren.
  const stellen = findPercentCommentRanges(rumpf);
  let geleert = rumpf;
  if (stellen.length) {
    const teile = [];
    let pos = 0;
    for (const b of stellen) {
      teile.push(rumpf.slice(pos, b.from), rumpf.slice(b.from, b.to).replace(/[^\n\r]/g, INNEN));
      pos = b.to;
    }
    teile.push(rumpf.slice(pos));
    geleert = teile.join('');
  }

  const ohneFliesstext = stripPercentComments(rumpf);
  const z = (s) => s.split(ZEILEN_TRENNER);
  const stueckeLeer = z(geleert);
  const stueckeFliess = z(ohneFliesstext);
  const stueckeSauber = z(sauber);
  if (
    stueckeLeer.length !== stueckeSauber.length ||
    stueckeFliess.length !== stueckeSauber.length
  ) {
    return kopf + rumpf.replace(/[^\n\r]/g, fueller);
  }
  const budget = { rest: MAX_ABGLEICH_DOKUMENT };
  const aus = stueckeLeer.map((stueck, k) => {
    if (k % 2 === 1) return stueck;
    // Diese Zeile hat allein die Fließtext-Regel geändert, oder gar keine.
    if (stueckeSauber[k] === stueckeFliess[k]) return stueck;
    return zeileAngleichen(stueck, stueckeSauber[k], INNEN, budget);
  });
  return kopf + aussen(aus.join(''));
}

module.exports = { textMitGeleertenKommentaren, INNEN };
