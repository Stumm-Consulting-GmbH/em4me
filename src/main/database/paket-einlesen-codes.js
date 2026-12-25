// 4T-002929 (Epic 3E-000269, Entwurf E2): Codes, Arten und kleine Helfer des
// Einlesens, ausgelagert aus `paket-einlesen-plan.js`, damit die Aktualisierung
// eine neue Tabelle mit denselben Bausteinen anlegen kann, ohne den Plan über
// sein Budget zu heben. Der Plan reicht alles unverändert weiter.
//
// Kein Electron, kein Dateizugriff.
'use strict';

const path = require('node:path');
const crypto = require('node:crypto');

const { normalizeNameKey } = require('../../shared/markdown/link-scan.js');
const { isInsideArea, isSamePath } = require('../area/area-path.js');
const { KONSISTENZ_BEFUNDE } = require('./konsistenz-pruefung.js');

/** Die Codes der Abweisungen des Einlesens, an genau einer Stelle. */
const EINLESE_CODES = Object.freeze({
  indexNichtBereit: 'indexNichtBereit',
  paketUngueltig: 'paketUngueltig',
  steckbriefFehlt: 'steckbriefFehlt',
  belegeOhneAngabe: 'belegeOhneAngabe',
  pfadUnzulaessig: 'pfadUnzulaessig',
  einlesenUnterbrochen: 'einlesenUnterbrochen',
  andereDatenbank: 'andereDatenbank',
  dieselbeDatenbank: 'dieselbeDatenbank',
  nameVorhanden: 'nameVorhanden',
  textUnbrauchbar: 'textUnbrauchbar',
  grenzen: 'grenzen',
  datenRegelwidrig: 'datenRegelwidrig',
  standGeaendert: 'standGeaendert',
  zaehlerFehlgeschlagen: 'zaehlerFehlgeschlagen',
  markeFehlgeschlagen: 'markeFehlgeschlagen',
  strukturFehlgeschlagen: 'strukturFehlgeschlagen',
  datenAbgewiesen: 'datenAbgewiesen',
  rollenNichtGesetzt: 'rollenNichtGesetzt',
  rueckwegUnvollstaendig: 'rueckwegUnvollstaendig',
  markeUnbekannt: 'markeUnbekannt',
  einlesenLaeuft: 'einlesenLaeuft',
  steckbriefGeaendert: 'steckbriefGeaendert',
  // 4T-002772 (E3, E5)
  herkunftNichtSetzbar: 'herkunftNichtSetzbar',
  merkDateiVorhanden: 'merkDateiVorhanden',
  // 4T-002773 (E2)
  schritteNichtSetzbar: 'schritteNichtSetzbar',
});

/**
 * Die Befund-Arten der Konsistenz-Prüfung, die das ganze Paket abweisen (E3):
 * jeder Befund an einem Datensatz und, seit dem Nachtrag vom 2026-12-23 (von der
 * Steuerung entschieden, Antworten 111 und 122), die beiden Befunde einer Tabelle,
 * nach denen ihre Datensätze nicht oder unvollständig ankämen: Werte im
 * reservierten Feld nähme die Schreib-Schnittstelle erst nach dem ersten Schritt
 * nicht an, und die Datensätze einer ausgelassenen Teil-Datei fehlten still oder
 * gingen ungeprüft hinein. Alle übrigen, zu Masken, Abfragen, Listen,
 * Rollen, Karteikarten-Ordnern und unlesbaren Definitionen, stehen als Hinweis
 * in der Vorschau, wie im Bereich selbst.
 */
const ABWEISENDE_BEFUNDE = Object.freeze([
  KONSISTENZ_BEFUNDE.zellenZahl,
  KONSISTENZ_BEFUNDE.pflichtFehlt,
  KONSISTENZ_BEFUNDE.typVerletzt,
  KONSISTENZ_BEFUNDE.schluesselDoppelt,
  KONSISTENZ_BEFUNDE.kennungDoppelt,
  KONSISTENZ_BEFUNDE.hochwasserstandZuNiedrig,
  KONSISTENZ_BEFUNDE.verweisTabelleUnbekannt,
  KONSISTENZ_BEFUNDE.verweisZielFehlt,
  KONSISTENZ_BEFUNDE.verweisMehrdeutig,
  KONSISTENZ_BEFUNDE.verweisSchluesselMehrteilig,
  KONSISTENZ_BEFUNDE.pruefregelVerletzt,
  KONSISTENZ_BEFUNDE.datensatzregelVerletzt,
  KONSISTENZ_BEFUNDE.feldReserviert,
  KONSISTENZ_BEFUNDE.teilAusgelassen,
]);

/**
 * Die Hinweise, die das Einlesen selbst der Vorschau beifügt, neben denen der
 * Konsistenz-Prüfung. `angabenAmMarker`: Ein Datensatz der Tabellen-Form trägt
 * am Marker Angaben außer seiner Kennung; die Schreib-Schnittstelle übernimmt sie
 * nicht, und die Vorschau sagt es vorher (E3.7 des Speicherformats: nichts geht
 * still verloren). Die Kartei-Form hat keinen Marker.
 */
const HINWEIS_CODES = Object.freeze({
  angabenAmMarker: 'angabenAmMarker',
});

/** Die Arten der Dateien des ersten Schritts, wie die Vorschau sie nennt. */
const DATEI_ARTEN = Object.freeze({
  steckbrief: 'steckbrief',
  tabelle: 'tabelle',
  karteikarte: 'karteikarte',
  maske: 'maske',
  abfrage: 'abfrage',
  dokument: 'dokument',
  bild: 'bild',
  beleg: 'beleg',
  // 4T-002772 (E5): die Merk-Datei des gelieferten Stands.
  merkdatei: 'merkdatei',
});

/** Die Art der Änderungsbelege, die Beleg-Dateien mitbringen darf. */
const MIT_BELEGEN = Object.freeze(['full', 'anonymized']);

function abweisung(code, angaben = {}) {
  return { ok: false, code, ...angaben };
}

/**
 * Die Abweisung eines gescheiterten Anspruchs der Marke für einen Handgriff
 * (4T-002929, Zweitblick Runde 3): Ist die Marke fort, gibt es kein offenes
 * Einlesen mehr; hat ein anderer Handgriff sie, läuft es; jeder andere Grund ist
 * ein Schreibfehler an der Marke und geht mit seinem Grund weiter.
 */
function anspruchAbgewiesen(ergebnis) {
  if (ergebnis.art === 'fort') return abweisung(EINLESE_CODES.markeUnbekannt);
  if (ergebnis.art === 'laeuft') return abweisung(EINLESE_CODES.einlesenLaeuft);
  return abweisung(EINLESE_CODES.markeFehlgeschlagen, { grund: ergebnis.grund });
}

function sha256(daten) {
  return crypto.createHash('sha256').update(daten).digest('hex');
}

/** Der Code des Fehlers, den `absolut` bei einem Pfad außerhalb des Bereichs wirft. */
const PFAD_AUSSERHALB = 'pfadAusserhalb';

// Der absolute Pfad einer relativen Angabe im Bereich. 3E-000269 (Review): Die
// Angaben stammen auch aus Marken und Merk-Datei im Bereich und damit aus
// Dateien, die jeder ändern kann. Liegt das Ziel nicht im Bereich oder ist es
// die Wurzel selbst, wirft die Funktion mit dem Code `pfadAusserhalb`, damit
// kein Aufrufer außerhalb liest, schreibt, entsorgt oder einen Ordner entfernt;
// derselbe Grundsatz wie im Wiederanlauf (`intent-recovery.js`, «In den
// Papierkorb geht nur, was im Bereich liegt»). Jeder Aufrufer weist damit ab:
// ein lokales try macht daraus seinen Fehler-Ausgang, sonst fängt der
// öffentliche Einstieg den Wurf oder er erreicht den Aufrufer als Ablehnung.
// Bekannte Grenze (Review Runde 2): Verglichen wird der Pfad als Zeichenkette
// wie in `isInsideArea`; eine symbolische Verknüpfung oder ein Junction im
// Bereich wird nicht aufgelöst und kann deshalb nach außen führen. Die
// Ziel-Ordner des Einlesens prüft dagegen `pruefeOrdner` am echten Ort.
function absolut(wurzel, relativ) {
  const basis = path.resolve(wurzel);
  const ziel = path.join(basis, ...relativ.split('/'));
  if (!isInsideArea(basis, ziel) || isSamePath(basis, ziel)) {
    const fehler = new Error(`Pfad außerhalb des Bereichs: ${relativ}`);
    fehler.code = PFAD_AUSSERHALB;
    throw fehler;
  }
  return ziel;
}

function ordnerVon(relativ) {
  const stelle = relativ.lastIndexOf('/');
  return stelle < 0 ? '' : relativ.slice(0, stelle);
}

function ohneEndung(name) {
  const punkt = name.lastIndexOf('.');
  return punkt > 0 ? name.slice(0, punkt) : name;
}

// Der Vergleichs-Name eines Dokuments: ohne Endung, gefaltet wie ein
// Wiki-Verweis-Ziel (Verweise lösen über den Namen auf). Die Faltung ist die des
// logischen Wiki-Namensraums aus link-scan.js, keine Datei-Identität.
function namensSchluessel(pfad) {
  const name = String(pfad).replace(/\\/g, '/').split('/').pop();
  return normalizeNameKey(ohneEndung(name));
}

function ohneBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function ganzeZahl(roh) {
  if (typeof roh === 'number') return Number.isSafeInteger(roh) && roh >= 0 ? roh : null;
  if (typeof roh !== 'string' || !/^\d+$/.test(roh)) return null;
  const zahl = parseInt(roh, 10);
  return Number.isSafeInteger(zahl) ? zahl : null;
}

module.exports = {
  EINLESE_CODES,
  ABWEISENDE_BEFUNDE,
  HINWEIS_CODES,
  DATEI_ARTEN,
  MIT_BELEGEN,
  abweisung,
  anspruchAbgewiesen,
  sha256,
  absolut,
  PFAD_AUSSERHALB,
  ordnerVon,
  ohneEndung,
  namensSchluessel,
  ohneBom,
  ganzeZahl,
};
