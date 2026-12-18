// Der Schreib-Plan eines Auftrags, wie ihn der Rückruf `vorbereiten` an die
// Klammer des Absichts-Protokolls (`intent-log.js`) liefert: die Prüfung seines
// Vertrags und die zwei Auskünfte über seine Dateien. Reine Funktionen ohne
// Dateizugriff; aus `intent-log.js` ausgelagert mit 4T-002853 (Zeilen-Budget).

'use strict';

const { belegPfadFuer } = require('./change-log.js');

// Der Vertrag mit dem Rückruf `vorbereiten`, einmal geprüft und laut brechend
// (Entwicklungsrichtlinien, Kapitel 3). Die Vorgangs-Kennung bildet den
// Dateinamen des Protokolls und muss deshalb eine ganze Zahl sein.
//
// 4T-001924 (B1): Der gelesene Stand ist Teil des Vertrags. Eine zu ersetzende
// Datei trägt ihn als Text, eine anzulegende (`anlegen: true`) trägt `null`.
// Beides andersherum ließe die Prüfung vor der Marke leerlaufen.
function pruefeVorbereitet(vorbereitet) {
  const { plan, vorgang } = vorbereitet;
  if (!Number.isSafeInteger(vorgang) || vorgang < 1) {
    throw new TypeError('fuehreAuftragDurch: vorbereiten liefert keine gültige Vorgangs-Kennung');
  }
  if (!plan || !Array.isArray(plan.dateien) || !Array.isArray(plan.belege)) {
    throw new TypeError('fuehreAuftragDurch: vorbereiten liefert keinen Schreib-Plan');
  }
  for (const eintrag of plan.dateien) {
    // 4T-002771 (Einlesen eines Pakets): Eine anzulegende Datei darf statt eines
    // Textes Bytes tragen, etwa ein Bild; eine zu ersetzende bleibt beim Text,
    // weil ihr gelesener Stand als Text verglichen wird.
    const bytes = !!eintrag && eintrag.anlegen === true && eintrag.neu instanceof Uint8Array;
    if (
      !eintrag ||
      typeof eintrag.pfad !== 'string' ||
      (typeof eintrag.neu !== 'string' && !bytes)
    ) {
      throw new TypeError('fuehreAuftragDurch: eine Datei des Plans trägt keinen Pfad oder Text');
    }
    if (eintrag.anlegen !== undefined && typeof eintrag.anlegen !== 'boolean') {
      throw new TypeError('fuehreAuftragDurch: anlegen ist kein Wahrheitswert');
    }
    const erwartet =
      eintrag.anlegen === true ? eintrag.gelesen === null : typeof eintrag.gelesen === 'string';
    if (!erwartet) {
      throw new TypeError(
        'fuehreAuftragDurch: eine Datei des Plans trägt keinen gelesenen Stand, der zu anlegen passt',
      );
    }
  }
  for (const eintrag of plan.belege) {
    if (
      !eintrag ||
      typeof eintrag.tabellenPfad !== 'string' ||
      typeof eintrag.text !== 'string' ||
      !eintrag.angaben ||
      typeof eintrag.angaben !== 'object'
    ) {
      throw new TypeError('fuehreAuftragDurch: ein Beleg des Plans trägt keinen Pfad oder Text');
    }
    // 4T-002390: Die Bezugs-Datei ist freigestellt; fehlt sie, ist es die Tabelle.
    if (eintrag.bezugsPfad !== undefined && typeof eintrag.bezugsPfad !== 'string') {
      throw new TypeError('fuehreAuftragDurch: die Bezugs-Datei eines Belegs ist kein Pfad');
    }
  }
  // 4T-002389 (Schritt 4): Die Dateien für den Papierkorb sind freigestellt;
  // jede trägt ihren Pfad und ihren gelesenen Stand oder `null` (ohne Prüfung).
  if (plan.entsorgen !== undefined) {
    const gut =
      Array.isArray(plan.entsorgen) &&
      plan.entsorgen.every(
        (e) =>
          !!e &&
          typeof e.pfad === 'string' &&
          (e.gelesen === null || typeof e.gelesen === 'string'),
      );
    if (!gut) throw new TypeError('fuehreAuftragDurch: entsorgen ist keine Liste von Dateien');
  }
}

// 4T-002389 (Schritt 4): die Dateien eines Plans für den Papierkorb, leer ohne Angabe.
function entsorgenDes(plan) {
  return Array.isArray(plan.entsorgen) ? plan.entsorgen : [];
}

// 4T-002874 (W13): alle Dateien, die der Auftrag ändert, für den einen Platz
// der Reihe; die Beleg-Datei über dieselbe Bildung wie im Protokoll.
function plaetzeDes(plan) {
  return [
    ...plan.dateien.map((e) => e.pfad),
    ...entsorgenDes(plan).map((e) => e.pfad),
    ...plan.belege.map((e) => belegPfadFuer(e.bezugsPfad || e.tabellenPfad)),
  ];
}

module.exports = { pruefeVorbereitet, entsorgenDes, plaetzeDes };
