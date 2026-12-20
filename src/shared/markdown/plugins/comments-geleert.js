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
const { steuerAnweisungEnde } = require('./comments-block-regel.js');
const { zaunOeffnung } = require('../fence-level.js');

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
//
// `gesperrt` trägt Stellen, die in jeder Lesart leer bleiben (4T-003139,
// Sicherheits-Review Runde 1, Befund 1).
//
// 4T-003138 (Epic 3E-000488), Zweitblick Runde 4: `ab` ist in Lesart 1 die
// Länge des Vorspanns, mit dem die Zeile beginnt (Zitat-Zeichen, Einrückung
// eines Listen-Eintrags). Er gehört nicht zum Kommentar aus der Vorzeile: Die
// bereinigte Fassung hält ihn (sonderRuempfeOhneKommentare in
// portable-fences.js). Gesperrt wird deshalb erst ab `ab`.
function freieStellen(zeile, marker, lesart, gesperrt, ab = 0) {
  const frei = new Uint8Array(zeile.length).fill(1);
  // Schon geleerte Stellen (Fließtext-Regel) bleiben leer.
  for (let i = 0; i < zeile.length; i++) if (zeile.charCodeAt(i) === 0) frei[i] = 0;
  const sperre = (von, bis) => frei.fill(0, von, Math.min(bis, zeile.length));
  for (const [von, bis] of gesperrt) sperre(von, bis);
  let k = 0;
  if (lesart === 1 && marker.length) {
    sperre(ab, marker[0] + 2);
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

// 4T-003139: Die Marker der Mermaid-Steuer-Anweisungen `%%{ … }%%` einer Zeile,
// die unverändert in ihrer bereinigten Fassung `sauber` stehen. Eine solche
// Anweisung ist in Mermaid kein Kommentar, ihre Marker paaren sich in der
// Block-Regel nicht (mermaidEigene in comments-block-regel.js, dieselbe
// Erkennung). Welche Block-Art die Zeile trägt, weiß der Abgleich nicht; dass
// die Anweisung in `sauber` steht, zeigt, dass die Block-Regel sie stehen ließ.
// In einem anderen Block ist eine solche Stelle Kommentar und fehlt in `sauber`.
//
// Sicherheits-Review Runde 1 zu 4T-003139, Befund 1: Eine Anweisung, die nicht
// in `sauber` steht, ist entfallen, etwa weil sie innerhalb eines Kommentars
// stand. Ihre Stellen liefert `gesperrt`; sie bleiben in jeder Lesart leer.
// Sonst paarten sich ihre Marker mit denen des Kommentars, der Text zwischen
// ihnen würde frei, und der Abgleich könnte ihn halten und das gleiche Zeichen
// im sichtbaren Text leeren. Die sichere Seite: Ein sichtbares Wort kann damit
// unauffindbar werden, Kommentar-Text nie auffindbar.
function steuerMarker(zeile, marker, sauber) {
  const aus = new Set();
  const gesperrt = [];
  for (let k = 0; k < marker.length; k++) {
    const e = steuerAnweisungEnde(zeile, marker, k);
    if (e < 0) continue;
    if (sauber.includes(zeile.slice(marker[k], marker[e] + 2))) {
      for (let j = k; j <= e; j++) aus.add(j);
    } else {
      gesperrt.push([marker[k], marker[e] + 2]);
    }
    k = e;
  }
  return { aus, gesperrt };
}

// 4T-003138 (Hinweis des Sicherheits-Reviews aus Runde 2 zu 4T-003139): Der
// Marker, mit dem auf dieser Zeile eine Mermaid-Steuer-Anweisung schließt, die
// in einer früheren Zeile begann, als Index in `marker`, sonst -1. Erkannt wird
// er daran, dass vor ihm `}` steht und die Zeile bis einschließlich dieses
// Markers unverändert am Anfang von `sauber` steht: Ein Marker steht in der
// bereinigten Fassung nur, wenn er an keiner Paarung teilnahm. Beginnt die
// Anweisung auf derselben Zeile, trägt sie schon `steuerMarker`.
function schlussMarker(zeile, marker, sauber, steuer) {
  for (let j = 0; j < marker.length; j++) {
    if (zeile.charCodeAt(marker[j] - 1) !== 125) continue;
    if (steuer.has(j)) return -1;
    return sauber.startsWith(zeile.slice(0, marker[j] + 2)) ? j : -1;
  }
  return -1;
}

// Die Lesart, die am meisten von `sauber` trägt, und ob eine zweite gleich
// viel trägt. Jede Lesart ist [Marker, Lesart 0 oder 1, gesperrte Stellen,
// Länge des Vorspanns in Lesart 1].
function besteLesart(zeile, sauber, lesarten) {
  let beste = null;
  let gleichauf = false;
  for (const [satz, l, gesperrt, ab] of lesarten) {
    const e = ausrichten(zeile, sauber, freieStellen(zeile, satz, l, gesperrt, ab));
    if (!beste || e.zahl > beste.zahl) {
      beste = e;
      gleichauf = false;
    } else if (e.zahl === beste.zahl) {
      gleichauf = true;
    }
  }
  return { beste, gleichauf };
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
// am meisten von `sauber` trägt; tragen zwei gleich viel, gilt die sichere Seite
// und die Zeile wird ganz geleert. Ein sichtbares Wort kann damit unauffindbar
// werden, Kommentar-Text nie auffindbar.
//
// 4T-003139: Trägt die Zeile eine Mermaid-Steuer-Anweisung, die in `sauber`
// steht (steuerMarker), kommen die beiden Lesarten ohne ihre Marker hinzu.
// Sonst würden die Marker der Anweisung mit geleert, und die
// Konfigurations-Angabe wäre in der Suche nicht mehr zu finden. Die Regel der
// sicheren Seite gilt über alle Lesarten.
//
// 4T-003138, zwei Hinweise aus Runde 2 der Reviews zu 4T-003139:
//
// Schließt auf der Zeile eine Steuer-Anweisung aus einer früheren Zeile
// (schlussMarker), kommt die Lesart hinzu, in der die Marker bis zu ihrem
// Schluss nicht paaren. Ohne sie galt der Schluss-Marker als Beginn eines
// Kommentars; der Abgleich hielt dann ein Wort im Kommentar dahinter und leerte
// das gleiche sichtbare Wort.
//
// Die Sperre einer Steuer-Anweisung, die nicht in `sauber` steht, trifft auch
// ein gewöhnliches Marker-Paar in Klammer-Form außerhalb von Mermaid, etwa
// wenn sein erster Marker einen Kommentar aus der Vorzeile schließt und der
// Text zwischen den Markern sichtbar ist. Dann trägt keine gesperrte Lesart die
// Zeile, und eine falsche konnte einzelne Zeichen des Kommentars halten. Die
// beiden Lesarten ohne Sperre gelten deshalb, aber nur, wenn eine von ihnen
// `sauber` vollständig trägt und damit mehr als jede Lesart mit Sperre. Die
// Sperre bleibt davon unberührt: Steht die Anweisung in einem Kommentar eines
// Mermaid-Diagramms, entfernt die Block-Regel nur Zeichen, die richtige Lesart
// mit Sperre trägt `sauber` also selbst vollständig, und keine andere kann
// mehr tragen.
//
// 4T-003138 (Epic 3E-000488), Zweitblick Runde 4, Befund 1: In einem
// Sonder-Block unterhalb der obersten Ebene beginnt die Schlusszeile eines
// mehrzeiligen Kommentars mit dem Vorspann ihres Rahmens, und die bereinigte
// Fassung hält ihn. Lesart 1 sperrte ab der Stelle 0 und verlor damit den
// Vorspann; Lesart 0 konnte dann mehr tragen, obwohl sie Kommentar-Text hält
// (`> Preis alt%% Preis`: Das Wort im Kommentar blieb auffindbar, das sichtbare
// wurde geleert, und der Umbruch davor blieb frei). Wie lang der Vorspann ist,
// weiß die Zeile allein nicht. Lesart 1 gilt deshalb für jede Länge `ab` von 0
// bis zum längsten gemeinsamen Anfang von `zeile` und `sauber` aus
// Vorspann-Zeichen (Leerzeichen, Tabulator, `>`), höchstens bis zum ersten
// Marker. Die richtige Länge ist darunter und trägt `sauber` vollständig;
// keine Lesart kann mehr tragen. Trägt eine zu lange ebenso viel, weil der
// Kommentar mit Leerraum beginnt, sind beide gleichauf, und die sichere Seite
// leert die Zeile.
function vorspannLaengen(zeile, sauber, marker) {
  const grenze = Math.min(zeile.length, sauber.length, marker.length ? marker[0] : 0);
  let p = 0;
  while (p < grenze && zeile[p] === sauber[p] && VORSPANN_ZEICHEN.test(zeile[p])) p++;
  return Array.from({ length: p + 1 }, (_, k) => k);
}
const VORSPANN_ZEICHEN = /[ \t>]/;

function zeileAngleichen(zeile, sauber, fueller, budget) {
  const n = zeile.length;
  const m = sauber.length;
  const leer = fueller.repeat(n);
  if (m === 0) return leer;
  const marker = markerStellen(zeile);
  const saetze = [marker];
  const { aus: steuer, gesperrt } = steuerMarker(zeile, marker, sauber);
  if (steuer.size) saetze.push(marker.filter((_, k) => !steuer.has(k)));
  const lesarten = [];
  for (const satz of saetze) {
    lesarten.push([satz, 0, gesperrt]);
    if (satz.length)
      for (const ab of vorspannLaengen(zeile, sauber, satz)) lesarten.push([satz, 1, gesperrt, ab]);
  }
  const schluss = schlussMarker(zeile, marker, sauber, steuer);
  if (schluss >= 0) {
    for (const satz of saetze) {
      lesarten.push([satz.filter((stelle) => stelle > marker[schluss]), 0, gesperrt]);
    }
  }
  const ohneSperre = gesperrt.length
    ? [[marker, 0, []], ...vorspannLaengen(zeile, sauber, marker).map((ab) => [marker, 1, [], ab])]
    : [];
  const kosten = n * m * (lesarten.length + ohneSperre.length);
  if (n * m > MAX_ABGLEICH || kosten > budget.rest) return leer;
  budget.rest -= kosten;
  let wahl = besteLesart(zeile, sauber, lesarten);
  if (ohneSperre.length) {
    const frei = besteLesart(zeile, sauber, ohneSperre);
    if (frei.beste.zahl === m && frei.beste.zahl > wahl.beste.zahl) wahl = frei;
  }
  if (wahl.gleichauf) return leer;
  let aus = '';
  for (let i = 0; i < n; i++) aus += wahl.beste.gehalten[i] ? zeile[i] : fueller;
  return aus;
}

const ZEILEN_TRENNER = /(\r\n|\r|\n)/;

// Inneres Füllzeichen: Es kommt in Markdown praktisch nie vor und gleicht kein
// Zeichen der bereinigten Fassung, deshalb hält der Abgleich eine schon
// geleerte Stelle nie fest. Nach außen wird es durch das gewünschte
// Füllzeichen ersetzt; damit liefern beide Füllzeichen dieselben Stellen.
const INNEN = '\u0000';

// Fließtext: die Kommentar-Stellen zeichengenau leeren, mit dem inneren
// Füllzeichen. Dieselbe Quelle wie beim Entfernen (`findPercentCommentRanges`);
// kennt der Aufrufer die Stellen schon, reicht er sie herein.
function fliesstextLeeren(text, stellen = findPercentCommentRanges(text)) {
  if (!stellen.length) return text;
  const teile = [];
  let pos = 0;
  for (const b of stellen) {
    teile.push(text.slice(pos, b.from), text.slice(b.from, b.to).replace(/[^\n\r]/g, INNEN));
    pos = b.to;
  }
  teile.push(text.slice(pos));
  return teile.join('');
}

// Das innere Füllzeichen nach außen durch das gewünschte ersetzen.
function nachAussen(text, fueller) {
  return fueller === INNEN ? text : text.split(INNEN).join(fueller);
}

/**
 * Der Text einer einzelnen Zelle, in dem jedes Zeichen eines privaten
 * Kommentars durch ein Füllzeichen ersetzt ist; Länge und Zeilenenden bleiben
 * (4T-003136, Story 4S-001095).
 *
 * Für den Feld-Wert eines Datensatzes in Tabellen-Form: Die Anzeige bereinigt
 * eine Zelle des Datensatz-Blocks mit der Regel des Fließtexts (`zelle()` in
 * comments-block.js), ein Kommentar reicht dort nie über seine Zelle hinaus,
 * und ein Marker ohne Partner macht den Rest der Zelle privat. Dieselbe Regel
 * gilt hier, nur wird geleert statt entfernt, wie im Volltext der
 * Bereichssuche.
 *
 * Anders als `textMitGeleertenKommentaren` kennt die Funktion keinen
 * Kopf-Block und keinen Sonder-Block: Ein Zell-Text ist kein Dokument, und ein
 * Wert, der mit einer Zeile aus drei Bindestrichen beginnt, bliebe sonst bis
 * zur nächsten solchen Zeile roh. Der Aufrufer sorgt dafür, dass die
 * Code-Frage angemeldet ist (im Hauptprozess `feldTextMitGeleertenKommentaren`
 * in index/index-kommentare.js); ohne sie gilt die sichere Seite der Regel.
 *
 * @param {string} text Text einer Zelle.
 * @param {string} fueller Ein Zeichen.
 * @returns {string} Gleich langer Text; ohne Marker derselbe.
 */
function zellTextMitGeleertenKommentaren(text, fueller) {
  if (typeof text !== 'string' || !text.includes('%%')) return text;
  return nachAussen(fliesstextLeeren(text), fueller);
}

// Die Stellen der Zeilenumbruch-Zeichen in text[von, bis), um `versatz` verschoben.
function umbruchStellen(text, von, bis, versatz, ziel) {
  for (let i = von; i < bis; i++) {
    const c = text.charCodeAt(i);
    if (c === 10 || c === 13) ziel.add(i + versatz);
  }
}

// Der Kern beider ausgeführten Funktionen: der Text mit geleerten Kommentaren
// (inneres Füllzeichen) und die Stellen der Zeilenumbrüche, die in einem
// Kommentar liegen. Ohne Kommentar derselbe Text und keine Stelle.
function leeren(text, sauberGeber) {
  const ohne = { leer: text, umbrueche: [] };
  if (typeof text !== 'string' || !text.includes('%%')) return ohne;
  const kopfLaenge = extractFrontmatter(text).endOffset || 0;
  const kopf = text.slice(0, kopfLaenge);
  const rumpf = text.slice(kopfLaenge);
  if (!rumpf.includes('%%')) return ohne;

  const sauber = sauberGeber(rumpf);
  if (sauber === rumpf) return ohne;
  const umbrueche = new Set();
  const fertig = (leer) => ({ leer, umbrueche: [...umbrueche].sort((a, b) => a - b) });
  // Die sichere Seite: der ganze Rumpf geleert, jeder seiner Umbrüche gesperrt.
  const allesLeer = () => {
    umbruchStellen(rumpf, 0, rumpf.length, kopfLaenge, umbrueche);
    return fertig(kopf + rumpf.replace(/[^\n\r]/g, INNEN));
  };
  if (typeof sauber !== 'string') return allesLeer();

  // Fließtext: die Stellen zeichengenau leeren; ihre Umbrüche sind bekannt.
  const stellen = findPercentCommentRanges(rumpf);
  const geleert = fliesstextLeeren(rumpf, stellen);

  const ohneFliesstext = stripPercentComments(rumpf);
  const z = (s) => s.split(ZEILEN_TRENNER);
  const stueckeLeer = z(geleert);
  const stueckeFliess = z(ohneFliesstext);
  const stueckeSauber = z(sauber);
  if (
    stueckeLeer.length !== stueckeSauber.length ||
    stueckeFliess.length !== stueckeSauber.length
  ) {
    return allesLeer();
  }
  for (const b of stellen) umbruchStellen(rumpf, b.from, b.to, kopfLaenge, umbrueche);
  const budget = { rest: MAX_ABGLEICH_DOKUMENT };
  const abgeglichen = new Uint8Array(stueckeLeer.length);
  // Ganz geleerte Zeilen mit Marker im Code-Stück (4T-003209, Nr. 13).
  const hart = new Uint8Array(stueckeLeer.length);
  const aus = stueckeLeer.map((stueck, k) => {
    if (k % 2 === 1) return stueck;
    // Diese Zeile hat allein die Fließtext-Regel geändert, oder gar keine.
    if (stueckeSauber[k] === stueckeFliess[k]) return stueck;
    abgeglichen[k] = 1;
    // 4T-003209, Nr. 13: Die Zell-Regel eines Sonder-Blocks (etwa ein
    // Datensatz-Block) lässt Code-Stücke wörtlich stehen, ein Marker darin ist
    // kein Kommentar. Die Marker-Stellen des Abgleichs kennen Code-Stücke
    // nicht und paaren diesen Marker mit dem öffnenden eines Kommentars
    // dahinter; eine Lesart konnte dann das Wort im Kommentar halten und das
    // gleiche sichtbare Wort leeren. Ein unmaskierter Marker in der bereinigten
    // Zeile ist genau einer, den die Regel als Code stehen ließ. Trägt die
    // Zeile dazu einen Backtick, gilt die sichere Seite: Sie wird ganz geleert,
    // und ihre Umbrüche zu den Nachbarzeilen sind gesperrt
    // (sonderBlockUmbrueche). Die Bedingung mit dem Backtick hält
    // Mermaid-Steuer-Anweisungen, die ebenfalls in der bereinigten Zeile
    // stehen, aus dieser Regel heraus.
    if (stueck.includes('`') && markerStellen(stueckeSauber[k]).length > 0) {
      hart[k] = 1;
      return INNEN.repeat(stueck.length);
    }
    return zeileAngleichen(stueck, stueckeSauber[k], INNEN, budget);
  });
  sonderBlockUmbrueche(aus, abgeglichen, kopfLaenge, umbrueche, stueckeLeer, hart);
  return fertig(kopf + aus.join(''));
}

// 4T-003138: Zeilenumbrüche eines Kommentars in einem Sonder-Block. Dort kennt
// der Baustein keine Kommentar-Bereiche, nur die abgeglichenen Zeilen. Eine
// Folge von Zeilenumbrüchen (samt leeren Zeilen dazwischen) gilt als Teil eines
// Kommentars, wenn das letzte Zeichen davor und das erste danach geleert sind
// und eine der beiden Zeilen aus dem Zeilen-Abgleich stammt. Das ist die
// sichere Seite: Stoßen in einem Sonder-Block zwei Kommentare unmittelbar an
// Zeilenende und Zeilenanfang, gilt der Umbruch zwischen ihnen als gesperrt und
// bleibt beim Ersetzen stehen. `stuecke` wechselt zwischen Zeile (gerader
// Index) und Zeilentrenner.
//
// 4T-003138 (Epic 3E-000488), Sicherheits-Review: In einem Sonder-Block
// unterhalb der obersten Ebene (Zitat, Listen-Eintrag) trägt eine leere Zeile
// des Kommentars den Vorspann ihres Rahmens, etwa `>` oder die Einrückung. Die
// bereinigte Fassung hält diese Zeile, sie blieb deshalb ungeleert stehen und
// trennte die beiden geleerten Nachbarn: Kein Umbruch war gesperrt, und ein
// Muster für Leerraum schrieb in den Kommentar. Eine Zeile nur aus Vorspann
// zählt deshalb wie eine leere Zeile; gilt die Folge als Teil eines
// Kommentars, wird sie mit geleert (in `stuecke`, die Länge bleibt).
//
// 4T-003138 (Epic 3E-000488), Sicherheits-Review der Folge-Runde: Eine mittlere
// Zeile eines Kommentars über drei oder mehr Zeilen trägt keinen Marker. Der
// Zeilen-Abgleich hält dort den Vorspann ihres Rahmens (`> `, Einrückung,
// Tabulator) und leert nur den Rest; die Zeile begann damit nicht mit dem
// Füllzeichen, und der Umbruch vor ihr blieb frei. Eine Zeile aus Vorspann und
// danach ausschließlich Füllzeichen zählt deshalb als geleert: Endet die Zeile
// davor geleert, ist der Umbruch gesperrt und ihr Vorspann wird mit geleert
// (die Länge bleibt). Sichere Seite: Füllt ein eigener Kommentar seine Zeile
// ganz (`> %%b%%`) und endet die Zeile davor mit einem Kommentar, gilt auch
// dieser Umbruch als gesperrt und der Vorspann als geleert.
//
// 4T-003138 (Epic 3E-000488), Zweitblick Runde 4, Befund 1: Seit Lesart 1 den
// Vorspann hält (zeileAngleichen), beginnt auch die Schlusszeile eines
// Kommentars mit sichtbarem Text dahinter (`> geheim%% Preis`) mit dem
// Vorspann statt mit dem Füllzeichen. Maßgeblich ist deshalb das erste Zeichen
// hinter dem Vorspann; die Zeile aus Vorspann und danach nur Füllzeichen ist
// davon ein Fall. Sichere Seite wie oben: Beginnt eine Zeile hinter ihrer
// Einrückung mit einem eigenen Kommentar und endet die Zeile davor mit einem,
// gilt auch dieser Umbruch als gesperrt, auf jeder Ebene.
//
// 4T-003209, Nr. 14: Hinter einem Marker ohne Partner sind die Folgezeilen
// eines Sonder-Blocks bis zum Block-Ende geleert, die Zeile des Schluss-Zauns
// aber nicht, und am Ende einer Zelle eines Zell-Blocks nicht die Zeile, mit
// der die nächste Zelle beginnt (`|`, `!`, `{|`). Der Umbruch davor blieb frei;
// ein Muster für Leerraum ersetzte ihn, der Zaun rückte an die Zeile davor,
// der Block schloss nicht mehr, und der Rest des Dokuments wurde Rumpf des
// Blocks. Dieser Umbruch ist deshalb auch gesperrt, wenn die abgeglichene
// Zeile davor mit dem Füllzeichen endet, ihre rohe Fassung (`roh`) dort aber
// nicht mit einem Marker endet, und die Zeile danach ein Zaun oder ein
// Zell-Anfang ist. Endet die Zeile davor mit einem Marker, ist der Kommentar
// auf ihr geschlossen, und der Umbruch bleibt frei wie bisher. Zeilen nur aus
// Vorspann dazwischen werden mit geleert, die Zeile danach bleibt, wie sie
// ist. Restlücke: Steht ein Marker ohne Partner als letztes Zeichen vor dem
// Zaun, bleibt der Umbruch frei; der private Rest ist dann leer.
//
// 4T-003209, Nr. 13: Eine Zeile, die `leeren` wegen eines Markers im
// Code-Stück ganz geleert hat (`hart`), sperrt beide Umbrüche zu ihren
// Nachbarzeilen mit Inhalt, unabhängig davon, womit diese beginnen oder enden.
// Die Nachbarzeilen bleiben, wie sie sind.
const NUR_VORSPANN = /^[ \t>]+$/;
const VORSPANN = /^[ \t>]*/;
// Ob eine Zeile hinter ihrem Vorspann ein Schluss-Zaun (Zaun ohne Infostring)
// oder ein Zell-Anfang ist. Den Zaun erkennt die gemeinsame Regel in
// fence-level.js (Wächter test/unit/zaun-kopien.test.js); der Vorspann ist hier
// schon abgetrennt, die Einrückung also null.
const ZELL_ANFANG = /^(?:\{\||[|!])/;
function zaunOderZelle(stueck) {
  const rest = stueck.slice(VORSPANN.exec(stueck)[0].length);
  if (ZELL_ANFANG.test(rest)) return true;
  const oeffnung = zaunOeffnung(rest);
  return oeffnung !== null && oeffnung.sprache === '';
}
function beginntGeleert(stueck) {
  const ab = VORSPANN.exec(stueck)[0].length;
  return ab < stueck.length && stueck[ab] === INNEN;
}
// Ob eine rohe Zeile mit einem unmaskierten Marker endet.
function endetMitMarker(zeile) {
  const marker = markerStellen(zeile);
  return marker.length > 0 && marker[marker.length - 1] + 2 === zeile.length;
}
function sonderBlockUmbrueche(stuecke, abgeglichen, versatz, umbrueche, roh, hart) {
  let pos = 0;
  // Index, Anfang und Ende der letzten Zeile mit Inhalt.
  let davor = -1;
  let folgeAb = 0;
  // Zeilen nur aus Vorspann seit der letzten Zeile mit Inhalt.
  let vorspannZeilen = [];
  for (let k = 0; k < stuecke.length; k++) {
    const stueck = stuecke[k];
    if (k % 2 === 0 && NUR_VORSPANN.test(stueck)) {
      vorspannZeilen.push(k);
    } else if (k % 2 === 0 && stueck.length) {
      const kommentar =
        davor >= 0 &&
        (abgeglichen[davor] || abgeglichen[k]) &&
        stuecke[davor].endsWith(INNEN) &&
        beginntGeleert(stueck);
      const zaun =
        davor >= 0 &&
        abgeglichen[davor] &&
        stuecke[davor].endsWith(INNEN) &&
        !endetMitMarker(roh[davor]) &&
        zaunOderZelle(stueck);
      const geleert = davor >= 0 && (hart[davor] || hart[k]);
      if (kommentar || zaun || geleert) {
        if (kommentar) stuecke[k] = stueck.replace(VORSPANN, (v) => INNEN.repeat(v.length));
        if (kommentar || zaun)
          for (const z of vorspannZeilen) stuecke[z] = INNEN.repeat(stuecke[z].length);
        let i = folgeAb;
        for (let j = davor + 1; j < k; j++) {
          if (j % 2 === 1)
            for (let n = 0; n < stuecke[j].length; n++) umbrueche.add(i + n + versatz);
          i += stuecke[j].length;
        }
      }
      vorspannZeilen = [];
      davor = k;
      folgeAb = pos + stueck.length;
    }
    pos += stueck.length;
  }
}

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
  const { leer } = leeren(text, sauberGeber);
  return leer === text ? text : nachAussen(leer, fueller);
}

/**
 * Was «Ersetzen im Bereich» für den Schutz der privaten Kommentare braucht
 * (4T-003138, Story 4S-000891, AK11): der Text mit geleerten Kommentaren,
 * Füllzeichen `\u0000`, und die Stellen der Zeilenumbrüche, die in einem
 * Kommentar liegen.
 *
 * Ein Zeilenumbruch bleibt beim Leeren stehen, damit Zeile und Spalte jeder
 * Fundstelle stimmen. Im geleerten Text ist ein Umbruch in einem Kommentar
 * deshalb von einem zwischen zwei Kommentaren nicht zu unterscheiden. Ohne
 * diese Stellen behandelte das Ersetzen ihn als sichtbaren Text: Ein Treffer,
 * der über den Kommentar reicht, nähme ihm den Umbruch, und ein Muster für
 * Leerraum schriebe in den Kommentar. Im Fließtext kommen die Stellen aus den
 * Kommentar-Bereichen, im Sonder-Block aus der Regel der Nachbarn
 * (`sonderBlockUmbrueche`); auf der sicheren Seite des ganzen Rumpfs ist jeder
 * seiner Umbrüche gesperrt.
 *
 * @param {string} text Inhalt einer Datei oder eines Puffers.
 * @param {(rumpf: string) => (string|null)} sauberGeber Wie bei
 *   `textMitGeleertenKommentaren`.
 * @returns {{leer: string, umbrueche: number[]}} Der gleich lange Text und die
 *   Stellen aufsteigend; ohne Kommentar derselbe Text und keine Stelle.
 */
function kommentarSperre(text, sauberGeber) {
  return leeren(text, sauberGeber);
}

module.exports = {
  textMitGeleertenKommentaren,
  zellTextMitGeleertenKommentaren,
  kommentarSperre,
  INNEN,
};
