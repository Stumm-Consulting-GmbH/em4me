// 4T-002770 (Epic 3E-000269, Entwurf B4; F4 A, F20 A): Platzhalter statt der
// Namen von Personen und Rechnern in einer Beleg-Datei, für den Weg «mit
// ersetzten Namen» beim Ausgeben einer Datenbank als Paket.
//
// Zuständigkeit in einem Satz: im Text einer Beleg-Datei die beiden letzten
// Zellen jedes Änderungsbelegs, Benutzer und Rechner, durch fortlaufende
// Platzhalter ersetzen und alles andere Zeichen für Zeichen stehen lassen.
//
// **Die Zuordnung gilt für ein ganzes Ausgeben** (`erstelleZuordnung`): je
// Person und je Rechner getrennt, fortlaufend in der Reihenfolge des ersten
// Auftretens, über alle Beleg-Dateien hinweg, die der Aufrufer nacheinander
// hereinreicht. Zwei Änderungen derselben Person tragen damit auch in zwei
// Dateien denselben Platzhalter. Die Zuordnung lebt allein im Speicher des
// Aufrufs, sie wird nirgends geschrieben und nach dem Ausgeben verworfen (F4 A);
// nach außen gibt sie nur ihre Zahlen.
//
// **Ersetzt wird zeilenweise am Text**, nie über Lesen und Neuschreiben, weil
// der Rundlauf über `leseBelege` und `serialisiereBeleg` nicht byte-genau ist
// (Reihenfolge der Angaben, aufgefüllte Kennung, beschnittene Namen, Text vor
// dem ersten Beleg). Die Zeilen-Bereiche und das Ersetzen kommen aus der
// Verdichtung (`change-compaction.js`), was eine Zellen-Zeile ist, aus
// `record-block.js`: Marker in Spalte 0, maskierte Zeilen ausgenommen.
//
// **Abweisung statt stiller Weitergabe:** Ein beschädigter Beleg lässt sich
// nicht sicher kürzen (`belegBeschaedigt`), und ein vorgefundener Name, der
// zusätzlich außerhalb der beiden Zellen steht, im Text vor dem ersten Beleg,
// in den Vorspann-Zeilen eines Belegs oder in seinen ungedeuteten Angaben,
// bliebe sonst stehen (`nameAusserhalbDerZellen`). In den Werten der Datensätze
// wird nicht gesucht: Sie sind Daten, die der Ersteller mit dem Haken «Daten
// mitgeben» gewählt hat.
//
// **Selbstprüfung, fail-closed** (Vorbild `paket-steckbrief.js`): Das Ergebnis
// wird neu gelesen und Beleg für Beleg mit der Quelle verglichen; nur Benutzer
// und Rechner dürfen sich ändern, und zwar genau auf ihren Platzhalter.
//
// Prozessneutral: kein Datei-Zugriff, kein Electron, kein DOM. Wirft nie bei
// Daten; Fehler kommen als `{ ok: false, code, error }`.
'use strict';

const { leseBelege } = require('./change-record.js');
const { CELL_MARKER, RECORD_MARKER } = require('./record-block.js');
const { zeilenBereich, leerSuffix, neueFassung } = require('./change-compaction.js');

// Die Kürzel der Platzhalter, an genau einer Stelle (F20 A): in jeder Sprache
// gleich, mit fortlaufender Nummer ab 1. Sie sind Daten, kein Sprach-Text.
const KUERZEL_PERSON = 'user';
const KUERZEL_RECHNER = 'host';

/** Der Platzhalter mit seiner Nummer, etwa `user-1` oder `host-2`. */
function platzhalter(kuerzel, nummer) {
  return `${kuerzel}-${nummer}`;
}

// Der Fehler-Katalog ist geschlossen. Der Text ist Entwickler-Text.
const FEHLER = Object.freeze({
  eingabe: 'Text oder Zuordnung haben nicht die verlangte Form.',
  belegBeschaedigt: 'Ein Beleg ist beschädigt; seine Namen lassen sich nicht sicher ersetzen.',
  nameAusserhalbDerZellen: 'Ein Name steht außerhalb der Zellen für Benutzer und Rechner.',
  selbstpruefung: 'Das Ergebnis weicht beim erneuten Lesen von der Quelle ab.',
});

const PLATZHALTER_CODES = Object.freeze(
  Object.fromEntries(Object.keys(FEHLER).map((code) => [code, code])),
);

function fehler(code, angaben = {}) {
  return { ok: false, code, error: FEHLER[code], ...angaben };
}

// Woran eine Zuordnung aus `erstelleZuordnung` zu erkennen ist.
const MARKE = Symbol('beleg-zuordnung');

/**
 * Eine neue, leere Zuordnung für ein Ausgeben.
 *
 * `person(name)` und `rechner(name)` liefern den Platzhalter und vergeben beim
 * ersten Auftreten den nächsten; ein fehlender Name (null) bleibt null. Die
 * Namen selbst gibt die Zuordnung allein an diesen Baustein heraus.
 *
 * @returns {{person: (name: string|null) => string|null,
 *   rechner: (name: string|null) => string|null,
 *   zahlen: () => {personen: number, rechner: number}}}
 */
function erstelleZuordnung() {
  const personen = new Map();
  const rechner = new Map();
  const vergib = (karte, kuerzel, name) => {
    if (typeof name !== 'string' || name === '') return null;
    if (!karte.has(name)) karte.set(name, platzhalter(kuerzel, karte.size + 1));
    return karte.get(name);
  };
  return Object.freeze({
    [MARKE]: () => [...personen.keys(), ...rechner.keys()],
    person: (name) => vergib(personen, KUERZEL_PERSON, name),
    rechner: (name) => vergib(rechner, KUERZEL_RECHNER, name),
    zahlen: () => ({ personen: personen.size, rechner: rechner.size }),
  });
}

function istZuordnung(zuordnung) {
  return !!zuordnung && typeof zuordnung[MARKE] === 'function';
}

// Eine Zellen-Zeile: Zell-Marker in Spalte 0, kein Datensatz-Marker. Eine
// maskierte Inhalts-Zeile beginnt mit dem Rückstrich und ist darum nie eine
// Zellen-Zeile; dieselbe Regel, nach der `parseRecordBlock` liest.
function istZellenZeile(zeile) {
  return zeile.startsWith(CELL_MARKER) && !zeile.startsWith(RECORD_MARKER);
}

// Liest die Datei und vergibt die Platzhalter ihrer Namen. Ein beschädigter
// Beleg bricht ab, bevor ein Name vergeben ist.
function belegeMitNamen(text, zuordnung) {
  const { belege } = leseBelege(text);
  const position = belege.findIndex((b) => b.beschaedigt);
  if (position >= 0)
    return fehler('belegBeschaedigt', { position, belegCode: belege[position].code });
  for (const beleg of belege) {
    zuordnung.person(beleg.benutzer);
    zuordnung.rechner(beleg.rechner);
  }
  return { ok: true, belege };
}

/**
 * Vergibt die Platzhalter der Namen einer Beleg-Datei, ohne zu ersetzen. Wer
 * mehrere Dateien ausgibt, reicht zuerst alle hier herein, damit die Prüfung
 * auf Namen außerhalb der Zellen jeder Datei alle Namen des Ausgebens kennt.
 *
 * @param {string} text Der Text der Beleg-Datei.
 * @param {object} zuordnung Aus `erstelleZuordnung`.
 * @returns {{ok: true}|{ok: false, code: string, error: string, position?: number}}
 */
function vergibPlatzhalter(text, zuordnung) {
  if (typeof text !== 'string' || !istZuordnung(zuordnung)) return fehler('eingabe');
  const gelesen = belegeMitNamen(text, zuordnung);
  return gelesen.ok ? { ok: true } : gelesen;
}

// Steht ein bekannter Name in einem der Texte?
function nenntNamen(texte, namen) {
  return texte.some((teil) => typeof teil === 'string' && namen.some((n) => teil.includes(n)));
}

// Die Texte außerhalb der beiden Zellen, in denen ein Name nicht stehen darf:
// vor dem ersten Beleg, je Beleg Vorspann und ungedeutete Angaben.
function nameAusserhalb(zeilen, belege, namen) {
  const vorDemErsten = zeilen.slice(0, belege.length > 0 ? belege[0].zeile : zeilen.length);
  if (nenntNamen(vorDemErsten, namen)) return fehler('nameAusserhalbDerZellen', { position: null });
  const position = belege.findIndex((b) => nenntNamen([...b.vorspann, b.attrsRest], namen));
  return position >= 0 ? fehler('nameAusserhalbDerZellen', { position }) : null;
}

// Das Zeilenende einer Zeile, falls die Datei Windows-Zeilenenden trägt.
const wagen = (zeile) => (zeile.endsWith('\r') ? '\r' : '');

// Die letzte Zeile einer Zelle, die mehr als Leerraum trägt; die Zeilen danach
// sind Trennabstand und bleiben stehen.
function letzteMitInhalt(zeilen, von, bis) {
  let i = bis;
  while (i > von && !/\S/.test(zeilen[i])) i -= 1;
  return i;
}

// Die Zeilen einer Zelle, ersetzt durch eine Zeile mit dem Platzhalter samt
// dem Trennabstand dahinter; ohne Platzhalter bleibt die Zelle, wie sie ist.
function zelle(zeilen, von, bis, ersatz) {
  if (ersatz === null) return zeilen.slice(von, bis + 1);
  const ende = letzteMitInhalt(zeilen, von, bis);
  return [`${CELL_MARKER} ${ersatz}${wagen(zeilen[ende])}`, ...zeilen.slice(ende + 1, bis + 1)];
}

// Die neuen Zeilen eines Belegs oder null, wenn er keinen Namen trägt.
function neueZeilen(zeilen, belege, index, zuordnung) {
  const beleg = belege[index];
  const person = zuordnung.person(beleg.benutzer);
  const rechner = zuordnung.rechner(beleg.rechner);
  if (person === null && rechner === null) return null;
  const { von, bis } = zeilenBereich(belege, index, zeilen.length);
  const ende = bis - leerSuffix(zeilen, von, bis).length;
  const zellen = [];
  for (let i = von + 1; i <= ende; i += 1) if (istZellenZeile(zeilen[i])) zellen.push(i);
  if (zellen.length < 2) return undefined;
  const [benutzerZeile, rechnerZeile] = zellen.slice(-2);
  return [
    ...zeilen.slice(von, benutzerZeile),
    ...zelle(zeilen, benutzerZeile, rechnerZeile - 1, person),
    ...zelle(zeilen, rechnerZeile, ende, rechner),
  ];
}

// Gleich bis auf Benutzer und Rechner, die genau ihren Platzhalter tragen.
function gleichBisAufNamen(quelle, neu, zuordnung) {
  const teile = (b) =>
    JSON.stringify([
      b.art,
      b.id,
      b.zeitpunkt,
      b.vorgang,
      b.felder,
      b.verdichtung,
      b.attrsRest,
      b.vorspann,
    ]);
  return (
    !neu.beschaedigt &&
    teile(neu) === teile(quelle) &&
    neu.benutzer === zuordnung.person(quelle.benutzer) &&
    neu.rechner === zuordnung.rechner(quelle.rechner)
  );
}

/**
 * Die Selbstprüfung: Trägt `ergebnis` dieselben Belege wie `text`, mit Benutzer
 * und Rechner genau auf ihrem Platzhalter, und denselben Text vor dem ersten
 * Beleg? Ein beschädigter Beleg in der Quelle ergibt nein. Für einen Namen,
 * den die Zuordnung noch nicht kennt, vergibt sie wie `ersetzeNamen` den
 * nächsten Platzhalter.
 *
 * @param {string} text Der Text der Quelle.
 * @param {string} ergebnis Der Text nach dem Ersetzen.
 * @param {object} zuordnung Aus `erstelleZuordnung`.
 * @returns {boolean}
 */
function pruefeErsetzung(text, ergebnis, zuordnung) {
  if (typeof text !== 'string' || typeof ergebnis !== 'string' || !istZuordnung(zuordnung))
    return false;
  const { belege, befunde } = leseBelege(text);
  if (befunde.length > 0) return false;
  const neu = leseBelege(ergebnis);
  if (neu.belege.length !== belege.length || neu.befunde.length > 0) return false;
  if (!belege.every((b, i) => gleichBisAufNamen(b, neu.belege[i], zuordnung))) return false;
  // Der Text vor dem ersten Beleg bleibt Zeichen für Zeichen.
  const vor = (t, liste) => t.split('\n').slice(0, liste.length > 0 ? liste[0].zeile : undefined);
  return JSON.stringify(vor(text, belege)) === JSON.stringify(vor(ergebnis, neu.belege));
}

/**
 * Ersetzt in einer Beleg-Datei Benutzer und Rechner jedes Belegs durch ihren
 * Platzhalter und vergibt dabei neue Platzhalter für Namen, die die Zuordnung
 * noch nicht kennt. Ein leerer Name bleibt leer.
 *
 * @param {string} text Der Text der Beleg-Datei.
 * @param {object} zuordnung Aus `erstelleZuordnung`, für ein ganzes Ausgeben.
 * @returns {{ok: true, text: string, ersetzt: number}
 *   |{ok: false, code: string, error: string, position?: number|null}}
 *   `ersetzt` zählt die Belege mit einem Platzhalter; `position` nennt den
 *   betroffenen Beleg in Datei-Reihenfolge, null den Text vor dem ersten.
 */
function ersetzeNamen(text, zuordnung) {
  if (typeof text !== 'string' || !istZuordnung(zuordnung)) return fehler('eingabe');
  const gelesen = belegeMitNamen(text, zuordnung);
  if (!gelesen.ok) return gelesen;
  const { belege } = gelesen;
  const zeilen = text.split('\n');
  const ausserhalb = nameAusserhalb(zeilen, belege, zuordnung[MARKE]());
  if (ausserhalb) return ausserhalb;

  const ersetzungen = [];
  for (let index = 0; index < belege.length; index += 1) {
    const neue = neueZeilen(zeilen, belege, index, zuordnung);
    if (neue === undefined) return fehler('selbstpruefung', { position: index });
    if (neue !== null) ersetzungen.push({ index, zeilen: neue });
  }
  const ergebnis = ersetzungen.length === 0 ? text : neueFassung(text, belege, ersetzungen);
  if (!pruefeErsetzung(text, ergebnis, zuordnung)) return fehler('selbstpruefung');
  return { ok: true, text: ergebnis, ersetzt: ersetzungen.length };
}

module.exports = {
  KUERZEL_PERSON,
  KUERZEL_RECHNER,
  PLATZHALTER_CODES,
  FEHLER,
  platzhalter,
  erstelleZuordnung,
  vergibPlatzhalter,
  ersetzeNamen,
  pruefeErsetzung,
};
