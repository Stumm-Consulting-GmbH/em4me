// 4T-002636 (Epic 3E-000268, F4 B, S11): Landesübliche Schreibweisen in die
// Speicher-Schreibweise bringen, je Feld-Typ, für das Einlesen einer CSV-Datei.
//
// **Warum eine eigene Datei.** Die Speicher-Schreibweisen stehen in
// `record-values.js` und werden dort geprüft. Hier steht allein das Umschreiben
// davor: Eine Tabellenkalkulation in deutscher Einstellung schreibt `1,5` und
// `05.03.2026`, die Schreib-Schnittstelle nimmt nur `1.5` und `2026-03-05` an.
// Der Schnitt ist so gewählt, dass auch ein späterer Typ-Wechsel eines Feldes
// das Modul nutzen kann.
//
// **Der Umschreiber weist nichts ab und wirft nicht.** Was er nicht eindeutig
// umschreiben kann, gibt er unverändert zurück; es scheitert danach an der
// Prüfung der Schreib-Schnittstelle. Der Katalog je Typ ist geschlossen: Was
// hier nicht genannt ist, bleibt stehen, auch wenn es sich erraten ließe.
//
// **Die Region liest das Modul nicht selbst.** Die Zahlen-Schreibweise kommt
// als Angabe herein; erkennen kann das Modul sie aus den Zellen einer Datei
// (`erkenneZahlSchreibweise`), den Rückfall auf die Region bildet der Aufrufer.
//
// Prozess-neutral (kein Electron, kein DOM), Blatt-Modul ohne Importe.
'use strict';

// Die beiden Zahlen-Schreibweisen einer Datei.
const ZAHL_SCHREIBWEISEN = ['komma', 'punkt'];

// Feld-Typen, deren Rohwert Zeichen für Zeichen bleibt, auch mit umgebenden
// Leerzeichen. Dieselbe Linie wie `zellWert` in `record-values.js`: Ein Text
// mit Leerzeichen davor ist ein anderer Text.
const TEXT_TYPEN = ['string', 'multiline'];

// Feld-Typen, die vor der Auslegung getrimmt werden.
const AUSLEGE_TYPEN = ['number', 'date', 'time', 'boolean'];

// Zahl: ganze Zahl mit genau einem Dezimalzeichen, mit optionalem Minus.
const KOMMA_DEZIMAL_RE = /^-?\d+,\d+$/;
const PUNKT_DEZIMAL_RE = /^-?\d+\.\d+$/;
// Tausender-Muster: ein bis drei Ziffern, danach mindestens eine Gruppe aus
// Trennzeichen und genau drei Ziffern, mit optionalem Minus davor. Seit
// 4T-002675 beginnt die erste Gruppe mit einer Ziffer von 1 bis 9: Eine Zahl mit
// Tausender-Zeichen beginnt nie mit einer Null, `0.125` und `0,125` sind deshalb
// Dezimalzahlen und kein Tausender-Muster.
const PUNKT_TAUSENDER_RE = /^-?[1-9]\d{0,2}(\.\d{3})+$/;
const KOMMA_TAUSENDER_RE = /^-?[1-9]\d{0,2}(,\d{3})+$/;
// Tausender-Muster im ganzzahligen Teil, danach genau ein Dezimalzeichen.
const PUNKT_TAUSENDER_KOMMA_RE = /^-?[1-9]\d{0,2}(\.\d{3})+,\d+$/;
const KOMMA_TAUSENDER_PUNKT_RE = /^-?[1-9]\d{0,2}(,\d{3})+\.\d+$/;

// Datum `TT.MM.JJJJ` oder `T.M.JJJJ`, ohne kalendarische Prüfung.
const DATUM_PUNKT_RE = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
// Uhrzeit mit einstelliger Stunde, `H:MM` oder `H:MM:SS`.
const UHRZEIT_KURZ_RE = /^(\d):([0-5]\d)(:[0-5]\d)?$/;

// Wahrheitswerte in fünf Sprachen, klein geschrieben. `vrai`, `faux`,
// `verdadero`, `falso` und `vero` sind die Schreibweisen einer
// Tabellenkalkulation in französischer, spanischer und italienischer
// Einstellung. Die Speicher-Schreibweise ist `x` für wahr und leer für falsch.
const WAHR_WOERTER = [
  'ja',
  'wahr',
  'true',
  'yes',
  'oui',
  'sí',
  'sì',
  'vrai',
  'verdadero',
  'vero',
  '1',
];
const FALSCH_WOERTER = ['nein', 'falsch', 'false', 'no', 'non', 'faux', 'falso', '0'];

// Zellen der Zahl-Felder einer Datei -> `{ schreibweise, komma, punkt }`.
//
// Gezählt werden die Hinweise je Seite über alle nicht leeren, getrimmten
// Zellen. Ein Hinweis entsteht nur an einer Zelle, die sonst wie eine Zahl
// aussieht (Ziffern, optionales Minus); reine Tausender-Muster und ganze Zahlen
// sind kein Hinweis, weil sie beide Lesarten zulassen. Hinweise nur auf einer
// Seite ergeben diese Seite, Hinweise auf beiden oder keiner `null`.
function erkenneZahlSchreibweise(werte) {
  let komma = 0;
  let punkt = 0;
  const liste = Array.isArray(werte) ? werte : [];
  for (const roh of liste) {
    if (typeof roh !== 'string') continue;
    const s = roh.trim();
    if (s === '') continue;
    if (
      (KOMMA_DEZIMAL_RE.test(s) && !KOMMA_TAUSENDER_RE.test(s)) ||
      PUNKT_TAUSENDER_KOMMA_RE.test(s)
    ) {
      komma += 1;
    } else if (
      (PUNKT_DEZIMAL_RE.test(s) && !PUNKT_TAUSENDER_RE.test(s)) ||
      KOMMA_TAUSENDER_PUNKT_RE.test(s)
    ) {
      punkt += 1;
    }
  }
  let schreibweise = null;
  if (komma > 0 && punkt === 0) schreibweise = 'komma';
  else if (punkt > 0 && komma === 0) schreibweise = 'punkt';
  return { schreibweise, komma, punkt };
}

// Getrimmte Zahl nach der Schreibweise der Datei in die Speicher-Schreibweise.
function zahlUmschreiben(s, zahlSchreibweise) {
  if (zahlSchreibweise === 'komma') {
    if (PUNKT_TAUSENDER_RE.test(s)) return s.replace(/\./g, '');
    if (PUNKT_TAUSENDER_KOMMA_RE.test(s)) return s.replace(/\./g, '').replace(',', '.');
    if (KOMMA_DEZIMAL_RE.test(s)) return s.replace(',', '.');
    return s;
  }
  if (zahlSchreibweise === 'punkt') {
    if (KOMMA_TAUSENDER_RE.test(s) || KOMMA_TAUSENDER_PUNKT_RE.test(s)) {
      return s.replace(/,/g, '');
    }
    return s;
  }
  // Ohne gültige Angabe gibt es keine eindeutige Lesart: Der Wert bleibt.
  return s;
}

function datumUmschreiben(s) {
  const treffer = DATUM_PUNKT_RE.exec(s);
  if (!treffer) return s;
  const tag = treffer[1].padStart(2, '0');
  const monat = treffer[2].padStart(2, '0');
  return `${treffer[3]}-${monat}-${tag}`;
}

function uhrzeitUmschreiben(s) {
  return UHRZEIT_KURZ_RE.test(s) ? `0${s}` : s;
}

function wahrheitswertUmschreiben(s) {
  const klein = s.normalize('NFC').toLowerCase();
  if (WAHR_WOERTER.includes(klein)) return 'x';
  if (FALSCH_WOERTER.includes(klein)) return '';
  return s;
}

// Rohwert einer Zelle -> `{ wert, umgeschrieben }`.
//
// `angaben.zahlSchreibweise` ist `'komma'` oder `'punkt'`. `umgeschrieben` ist
// nur wahr, wenn eine erkannte Schreibweise in die Speicher-Schreibweise
// gebracht wurde und der Wert sich dadurch geändert hat; das bloße Entfernen
// umgebender Leerzeichen zählt nicht.
//
// Ein Rohwert, der keine Zeichenkette ist (`null`, `undefined`, eine Zahl),
// kommt unverändert zurück und gilt als nicht umgeschrieben.
function schreibeUm(typ, rohwert, angaben) {
  if (typeof rohwert !== 'string') return { wert: rohwert, umgeschrieben: false };
  if (TEXT_TYPEN.includes(typ) || !AUSLEGE_TYPEN.includes(typ)) {
    return { wert: rohwert, umgeschrieben: false };
  }
  const s = rohwert.trim();
  let wert = s;
  if (typ === 'number') {
    const zahlSchreibweise = angaben && angaben.zahlSchreibweise;
    wert = zahlUmschreiben(s, zahlSchreibweise);
  } else if (typ === 'date') {
    wert = datumUmschreiben(s);
  } else if (typ === 'time') {
    wert = uhrzeitUmschreiben(s);
  } else if (typ === 'boolean') {
    wert = wahrheitswertUmschreiben(s);
  }
  return { wert, umgeschrieben: wert !== s };
}

module.exports = {
  ZAHL_SCHREIBWEISEN,
  WAHR_WOERTER,
  FALSCH_WOERTER,
  erkenneZahlSchreibweise,
  schreibeUm,
};
