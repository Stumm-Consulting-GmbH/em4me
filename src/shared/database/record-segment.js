// 4T-001610 (Epic 3E-000252): Wo stehen die Datensätze in einer Datei?
//
// Eine Tabelle liegt in **einer oder mehreren** Dateien. Die Kopf-Datei trägt
// die Definition im Frontmatter und den Datensatz-Block in einer
// `perspective-records`-Fence; ein Folge-Segment trägt die Marke `db-table`
// nach O6 nicht, sondern beginnt hinter seinem Frontmatter unmittelbar mit
// Datensätzen. Beide Formen unterscheiden sich damit im Aufbau, nicht im
// Inhalt — und wer die Datensätze einer Datei sucht, braucht für beide
// dieselbe Antwort.
//
// **Warum das ein eigenes Modul ist und nicht zweimal geschrieben wird.** Die
// Erkennung des Folge-Segments entstand mit `4T-001609` im Suchraum-Schnitt,
// und die Erfassung des Bestands braucht sie ein zweites Mal. Zwei
// Erkennungen könnten voneinander abweichen, und dann verhielte sich dieselbe
// Datei beim Suchen anders als beim Erfassen — genau der Fall, für den
// `4T-001550` die Auskunft «ist das eine Tabellen-Datei» bereits zur einen
// Quelle gemacht hat. Dieses Modul führt beide Auskünfte zusammen.
//
// Prozess-neutral (kein Electron, kein DOM), wie die Nachbarn in diesem Ordner.
'use strict';

const { extractFrontmatter } = require('../markdown/frontmatter.js');
// 4T-001833 (Epic 3E-000254, B4): Die Zaun-Regel kommt aus dem Format-Modul,
// nicht aus einer eigenen Kopie. Bis dahin stand hier ein eigener Vergleich,
// der nur das Zeichen und nicht die Länge prüfte.
const { RECORD_FENCE, RECORD_MARKER, zaunOeffnung, schliesstZaun } = require('./record-block.js');
const { FIRST_PART_INDEX, PART_FRONTMATTER_KEY, parsePartValue } = require('../document-parts.js');
// Die EINE Quelle der Auskunft «ist das eine Tabellen-Datei» (4T-001550).
const { istTabellenDatei } = require('../document-split-punkte.js');

// Die beiden Rollen, die eine Datei im Ablage-Format einnehmen kann.
const ROLLE_KOPF = 'kopf';
const ROLLE_FOLGE = 'folge';

const BOM = String.fromCharCode(0xfeff);

/**
 * 4T-003498: Der Datei-Inhalt ohne Byte-Order-Mark.
 *
 * Manche Editoren setzen es an den Anfang einer Textdatei. Die Teil-Suche nimmt
 * eine solche Folge-Datei an, der Dateikopf wurde hier aber nicht erkannt: Ihre
 * Datensätze fehlten in Ausgabe und Prüfung, und ein neuer wurde abgewiesen.
 * Abgenommen wird es deshalb an dieser einen Stelle, für jede Auskunft dieses
 * Moduls. Zeilen-Angaben bleiben gültig, weil das Zeichen in der ersten Zeile
 * steht; geschrieben wird weiter der rohe Text, und die Datei behält es.
 */
function ohneBom(text) {
  const s = typeof text === 'string' ? text : '';
  return s.startsWith(BOM) ? s.slice(BOM.length) : s;
}

/**
 * Billige Vorprüfung, bevor Frontmatter ausgelegt wird.
 *
 * Der Regelfall eines Bereichs ist die Datei ohne jeden Datensatz, und sie darf
 * nichts kosten; dasselbe Sparmuster nutzt `block-data.js` für die Begleitdatei.
 */
function kommtUeberhauptInFrage(text) {
  return (
    typeof text === 'string' && (text.includes(RECORD_FENCE) || text.includes('\n' + RECORD_MARKER))
  );
}

/**
 * Ist dieser Text ein Folge-Segment einer Tabelle?
 *
 * Ein Folge-Segment trägt die Marke `db-table` nicht (nach O6 nur Zugehörigkeit,
 * Position und Schema-Version, dazu die Lese-Hilfe `db-fields`). Erkannt wird es
 * deshalb an zwei Merkmalen, die zusammen eindeutig sind: Es trägt die
 * Zuordnungs-Zeile `doc-part`, UND sein Rumpf beginnt mit einem Datensatz-Marker
 * in Spalte 0.
 *
 * Das zweite Merkmal folgt zwingend aus der Teilung: Eine Tabellen-Datei wird
 * ausschließlich VOR einem Datensatz-Marker geschnitten (`datensatzPunkte`),
 * jedes andere Dokument dagegen an einer Überschrift. Ein Teil eines gewöhnlichen
 * Dokuments beginnt damit nie so.
 *
 * @param {string} text Datei-Inhalt.
 * @param {object} [fm] Bereits ausgelegtes Frontmatter, wenn der Aufrufer es hat.
 */
function istFolgeSegment(text, fm) {
  const s = ohneBom(text);
  // Ein übergebenes Frontmatter gilt nur für den Text, aus dem es stammt.
  const kopf = fm && s === text ? fm : extractFrontmatter(s);
  const daten = kopf && kopf.data;
  if (!daten || typeof daten !== 'object' || daten[PART_FRONTMATTER_KEY] === undefined)
    return false;
  const rumpf = s.slice((kopf && kopf.endOffset) || 0);
  for (const zeile of rumpf.split('\n')) {
    if (zeile.trim() === '') continue;
    return zeile.startsWith(RECORD_MARKER);
  }
  return false;
}

/**
 * Welche Rolle spielt diese Datei im Ablage-Format?
 *
 * @returns {'kopf'|'folge'|null} null für jede Datei, die keine ist.
 */
function rolleVon(text, fm) {
  const s = ohneBom(text);
  if (!s) return null;
  if (istTabellenDatei(s)) return ROLLE_KOPF;
  if (istFolgeSegment(s, s === text ? fm : undefined)) return ROLLE_FOLGE;
  return null;
}

// Zeilen-Index, in dem der Rumpf hinter dem Frontmatter beginnt.
function rumpfZeile(text, endOffset) {
  let zeile = 0;
  for (let i = 0; i < endOffset && i < text.length; i++) if (text[i] === '\n') zeile++;
  return zeile;
}

// Der Rumpf der ersten `perspective-records`-Fence einer Kopf-Datei.
//
// **Eine öffnende Fence ohne schließende ist kein Fehler**, sondern der
// Normalfall der Kopf-Datei einer geteilten Tabelle: Der Block läuft dort in das
// nächste Segment hinein. Gelesen wird dann bis zum Datei-Ende.
//
// Es zählt die ERSTE solche Fence. Das Ablage-Format sieht je Datei genau einen
// Datensatz-Block vor; eine zweite Fence wäre eine von Hand erzeugte
// Doppelung, und sie stillschweigend mitzulesen hieße, zwei Blöcke zu einem zu
// verschmelzen und dabei jede Kennung doppelt zu führen.
//
// 4T-001833 (Epic 3E-000254, B4): **Geschlossen wird nach der Standard-Regel**,
// also nur von einer Zaun-Zeile aus demselben Zeichen, mindestens so lang wie
// die öffnende und ohne Sprach-Angabe (`schliesstZaun`). Bis dahin endete der
// Block an der ersten Zaun-Zeile mit demselben Zeichen, und in einer Datei mit
// gewachsenem Zaun verschwanden alle Datensätze hinter einer inneren kürzeren
// Zeile. Dieselbe Regel gilt für fremde Code-Blöcke vor dem Datensatz-Block.
function kopfRumpf(zeilen) {
  let offen = null;
  let von = -1;
  for (let i = 0; i < zeilen.length; i++) {
    if (offen === null) {
      const oeffnung = zaunOeffnung(zeilen[i]);
      if (!oeffnung) continue;
      offen = oeffnung;
      if (oeffnung.sprache === RECORD_FENCE) von = i + 1;
      continue;
    }
    if (!schliesstZaun(zeilen[i], offen)) continue;
    offen = null;
    if (von >= 0) return { von, bis: i };
  }
  return von >= 0 ? { von, bis: zeilen.length } : null;
}

// Der Rumpf eines Folge-Segments: alles hinter dem Frontmatter bis zu einer
// schließenden Zaun-Zeile. Das mittlere Segment trägt gar keinen Zaun, das
// letzte den schließenden der Kopf-Datei.
//
// 4T-001833 (Epic 3E-000254, B5): **Schließend ist allein die letzte nicht-leere
// Zeile der Datei**, wenn sie eine Zaun-Zeile ohne Sprach-Angabe ist. Ein
// Folge-Segment kennt die Länge seines öffnenden Zauns nicht, denn der steht in
// der Kopf-Datei, und die Zuordnungs-Zeile sagt nicht, ob das Segment das
// letzte ist. Nach der Bauart des Teilens kann der schließende Zaun aber nur am
// Datei-Ende stehen. Jede andere Zaun-Zeile ist Inhalt; der Parser meldet sie.
// Nicht gewählt: die Zaun-Länge aus der Kopf-Datei hereinreichen, weil der
// Leser dann die Kopf-Datei kennen müsste.
function folgeRumpf(zeilen, abZeile) {
  let letzte = zeilen.length - 1;
  while (letzte >= abZeile && zeilen[letzte].trim() === '') letzte--;
  const schluss = letzte >= abZeile ? zaunOeffnung(zeilen[letzte]) : null;
  if (schluss && schluss.sprache === '') return { von: abZeile, bis: letzte };
  return { von: abZeile, bis: zeilen.length };
}

/**
 * 4T-003498: Ist dieser Text ein Folge-Segment OHNE Datensatz?
 *
 * `istFolgeSegment` erkennt ein Folge-Segment am ersten Datensatz-Marker. Sind
 * alle Datensätze einer Datei gelöscht, oder hat der Anwender eine verlorene
 * Datei durch eine leere mit ihrer Zuordnungs-Zeile ersetzt, fehlt dieses
 * Merkmal, und der Schreibweg wies jeden neuen Datensatz ab. Erkannt wird die
 * leere Datei deshalb eigens und eng: Die Zuordnungs-Zeile nennt eine Position
 * hinter der Kopf-Datei, und der Rumpf trägt nichts außer Leerzeilen und dem
 * schließenden Zaun am Datei-Ende (`folgeRumpf`). Jede andere Zeile gehört
 * jemandem; dann bleibt es bei der Abweisung.
 *
 * Eine eigene Auskunft für den Schreibweg: `rolleVon` bleibt, wie es ist, weil
 * Index und Suche eine Datei ohne Datensatz nicht als Tabellen-Datei führen.
 * Ob die Datei zur Tabelle gehört, weiß der Aufrufer aus Name und Position.
 *
 * @param {string} text Datei-Inhalt.
 * @returns {{vonZeile: number}|null} `vonZeile` ist der 0-basierte Zeilen-Index
 *   in der Datei, an dem der erste Datensatz stünde.
 */
function leererFolgeRumpf(text) {
  const s = ohneBom(text);
  const fm = extractFrontmatter(s);
  if (!fm.data || fm.parseError) return null;
  const zuordnung = parsePartValue(fm.data[PART_FRONTMATTER_KEY]);
  if (zuordnung === null || zuordnung.index <= FIRST_PART_INDEX) return null;
  if (istTabellenDatei(s)) return null;

  const zeilen = s.split('\n');
  // Endet die Datei mit der Schluss-Zeile des Dateikopfs ohne Zeilenumbruch,
  // beginnt der Rumpf hinter der letzten Zeile.
  const ab = s[fm.endOffset - 1] === '\n' ? rumpfZeile(s, fm.endOffset) : zeilen.length;
  const grenzen = folgeRumpf(zeilen, ab);
  for (let i = grenzen.von; i < grenzen.bis; i++) if (zeilen[i].trim() !== '') return null;
  return { vonZeile: grenzen.von };
}

/**
 * Der Datensatz-Rumpf einer Datei samt seiner Anfangs-Zeile.
 *
 * Liefert `null`, wenn die Datei keine Datensätze trägt — der Regelfall, und er
 * kostet dank der Vorprüfung nur eine Teilstring-Suche.
 *
 * @param {string} text Datei-Inhalt.
 * @returns {{rolle: string, vonZeile: number, rumpf: string}|null} `vonZeile`
 *   ist der 0-basierte Zeilen-Index der ersten Rumpf-Zeile IN DER DATEI; wer
 *   die Zeile eines Datensatzes in der Datei braucht, addiert sie zu der
 *   Zeilen-Angabe aus `parseRecordBlock`.
 */
function datensatzRumpf(text) {
  const s = ohneBom(text);
  if (!kommtUeberhauptInFrage(s)) return null;

  const fm = extractFrontmatter(s);
  const rolle = rolleVon(s, fm);
  if (!rolle) return null;

  const zeilen = s.split('\n');
  const grenzen =
    rolle === ROLLE_KOPF
      ? kopfRumpf(zeilen)
      : folgeRumpf(zeilen, rumpfZeile(s, (fm && fm.endOffset) || 0));
  if (!grenzen || grenzen.bis <= grenzen.von) return null;
  return { rolle, vonZeile: grenzen.von, rumpf: zeilen.slice(grenzen.von, grenzen.bis).join('\n') };
}

module.exports = {
  ROLLE_KOPF,
  ROLLE_FOLGE,
  ohneBom,
  kommtUeberhauptInFrage,
  istFolgeSegment,
  rolleVon,
  datensatzRumpf,
  leererFolgeRumpf,
  // 4T-001833 (Epic 3E-000254, B5): Die Grenze des Folge-Segments braucht auch
  // die Bereichs-Suche; sie nimmt sie von hier statt einer eigenen Kopie.
  folgeRumpf,
  // 4T-002769 (Epic 3E-000269, A3): Die Grenzen des Datensatz-Blocks einer
  // Kopf-Datei braucht auch die Tabelle ohne Daten im Paket; sie nimmt sie von
  // hier statt die Zaun-Regel ein zweites Mal zu schreiben.
  kopfRumpf,
};
