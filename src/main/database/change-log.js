// 4T-001790 (Epic 3E-000255, E10.6, E10.7): Der Schreibweg der Änderungsbelege.
// Pfad der Beleg-Datei, Anfügen eines Belegs, Lesen der Datei und die Belege
// eines Datensatzes samt Verkettungs-Auskunft.
//
// **Warum die Trennung vom Format** (Bauplan F7, im Maßstab von E4): Das Format
// eines Belegs ist prozess-neutral und liegt in
// `src/shared/database/change-record.js`, wie die übrigen Format-Module der
// Datenbank. Hier liegt allein, was den Bestand kennt: der Ort der Datei und der
// Zugriff auf sie.
//
// **Angefügt wird in genau einem Schreibaufruf** im Anfüge-Modus des
// Dateisystems (E10.7, AK5). Die Datei wird dabei **nicht** gelesen, nicht mit
// `stat` befragt und nicht geöffnet-und-gesucht: Der Anfüge-Text trägt seine führende
// Leerzeile gerade deshalb, damit der neue Marker ohne jeden Blick in die Datei
// in Spalte 0 steht. Der erste Beleg legt die Datei an. Die Gleichzeitigkeit
// zweier Schreiber regelt die Sperr-Ordnung aus E10.5 und nicht dieses Modul.
//
// **Herkunft und Zeitpunkt kommen über Nähte herein.** Die Herkunft ermittelt
// `src/main/herkunft.js` und formt `mdd-herkunft.js`; eine zweite Ermittlung
// entsteht hier nicht (AK10). Der Zeitpunkt kommt über eine einspritzbare Uhr,
// damit die Prüffälle keinen echten Zeitpunkt vergleichen müssen.
//
// **Die Verdichtung ist ein eigener Einstieg** (4T-001791, Bauplan V5):
// `schreibeBeleg` bleibt ein reines Anfügen und wird nicht erweitert, sein
// Nachweis bleibt damit gültig. `verdichteBeiBedarf` ist der einzige Vorgang,
// der die Beleg-Datei **umschreibt** statt anzufügen, und läuft deshalb über
// den gemeinsamen atomaren Schreibweg und ausschließlich unter der Sperre der
// Beleg-Datei. Er wird beim Schreiben gerufen und braucht keinen Takt; die
// Timer-Linie ist mit E9.4 ausgeschlossen.
//
// **Die Bezugs-Datei ist jede Datei, neben der eine Beleg-Datei liegt**
// (4T-002390, S4): die Tabellen-Datei in der Tabellen-Form, die Karteikarte in
// der Kartei-Form. Die Funktionen nehmen den Pfad der Bezugs-Datei; ihre
// Parameter heißen aus der Geschichte heraus `tabellenPfad`. Dazu kommt die
// Übertragung der Belege einer Karteikarte an ihre Tabelle vor dem Löschen.
//
// **Nicht hier:** ein IPC-Kanal, eine Oberfläche und die Anlässe, die einen
// Beleg auslösen. Die lesende Beleg-Ansicht aus E10.14 ist ein eigener Vorgang;
// dieses Modul hat in diesem Task außer seinen Prüffällen keinen Aufrufer, und
// das ist gewollt.
'use strict';

// 4T-001964: Vorgabe ist der frisch lesende Dateizugriff; unter einer Sperre
// liefert der Netzwerk-Client sonst den Stand vor dem Ersetzen durch einen
// anderen Rechner (Begründung in frisch-lesen.js).
const { frischerDateizugriff } = require('../documents/frisch-lesen.js');

const { MDDL_EXT, companionPathFor } = require('../../shared/markdown-data-family.js');
const {
  ART_DEFINITION,
  ART_DELETE,
  anfuegeText,
  baueBeleg,
  belegeZuDatensatz,
  leseBelege,
  pruefeVerkettung,
  zeitpunktAus,
} = require('../../shared/database/change-record.js');
// 4T-001791 (Epic 3E-000255, E10.9 bis E10.11): Auswahl, Spannen und die neue
// Datei-Fassung liegen prozess-neutral daneben; hier steht allein der
// Datei-Zugriff.
const {
  istUeberGroesse,
  loeseGrenzen,
  verdichte,
} = require('../../shared/database/change-compaction.js');
// 4T-002638: die Kennung der Karteikarte in der Schreibweise der Belege.
const { kennungFuer, nummerAus } = require('../../shared/database/record-identity.js');
// 4T-002874 (Epic 3E-000451, Weg W15): Die Verdichtung schreibt über den
// Baustein der Reihe je Datei, Vergleich und Schreiben im Platz der Beleg-Datei.
const { inDerReihe, ersetzeVerglichen } = require('../documents/schreib-reihe.js');
const { herkunftsFelder } = require('../documents/mdd-herkunft.js');
const { ermittleHerkunft } = require('../herkunft.js');

// Codes der Fehlschläge. Sie tragen den Namen ihrer Lage, damit ein Aufrufer
// den unbrauchbaren Beleg vom nicht beschreibbaren Ort unterscheiden kann,
// ohne den Text zu lesen.
const LOG_CODES = Object.freeze({
  pfad: 'belegPfadFehlt',
  ungueltig: 'belegUngueltig',
  anfuegen: 'belegAnfuegenFehlgeschlagen',
  lesen: 'belegLesenFehlgeschlagen',
  // 4T-001791: Die Verdichtung verlangt die Sperre als Naht und verweigert
  // ohne sie (AK8). Eigener Code, weil die Lage keine Störung des Dateisystems
  // ist, sondern ein Aufruf, der so nicht stattfinden darf.
  ohneSperre: 'verdichtungOhneSperre',
  sperre: 'verdichtungSperreFehlgeschlagen',
  ersetzen: 'verdichtungErsetzenFehlgeschlagen',
});

// Gründe, aus denen eine Verdichtung folgenlos bleibt. Jeder ist ein
// Normalfall und kein Fehlschlag; genannt werden sie, damit ein Aufrufer die
// unterschrittene Schwelle von der abgelehnten Ersetzung unterscheiden kann.
const VERDICHTUNG_GRUENDE = Object.freeze({
  keineDatei: 'keineBelegDatei',
  unterGroesse: 'unterGroessenSchwelle',
  gedrosselt: 'gedrosselt',
  nichtsZuTun: 'keinDatensatzUeberSchwelle',
  konflikt: 'fremdeAenderung',
  // 4T-001788 (Epic 3E-000255, Bauplan L10): Die Sperre der Beleg-Datei war
  // nicht zu bekommen. Das ist kein Fehlschlag, sondern der Normalfall «jemand
  // anders arbeitet gerade an dieser Tabelle»; die Verdichtung unterbleibt
  // folgenlos bis zum nächsten Anlass.
  gesperrt: 'gesperrt',
  // 4T-002874: Die kurze Schreib-Sperre der Beleg-Datei war belegt. Verhalten
  // wie bei `gesperrt`, eigener Grund, damit die Auskunft stimmt.
  belegt: 'belegt',
});

// 4T-001791 (Bauplan V5): Die Größe der letzten ERGEBNISLOSEN Prüfung je Datei.
// Liegt die Datei über ihrer Größen-Schwelle, ohne dass ein Datensatz über der
// Zahl-Schwelle liegt, kostete jede weitere Prüfung erneut das Lesen der ganzen
// Datei. Erst ein Zuwachs von 64 KB löst die nächste aus. Das ist
// Arbeitsspeicher-Zustand ohne Takt und ohne Ablage; nach einem Neustart wird
// einmal geprüft.
const DROSSEL_ZUWACHS = 64 * 1024;
const zuletztErgebnislos = new Map();

// Nur für Prüffälle: Der Drossel-Speicher ist Modul-Zustand und muss zwischen
// zwei Fällen zurücksetzbar sein (Muster von atomic-write.js).
function _drosselLeeren() {
  zuletztErgebnislos.clear();
}

/**
 * Pfad der Beleg-Datei zu einer Tabellen-Datei: gleicher Ordner, gleicher
 * Basisname, Endung der Markdown-Data-Familie (E10.6, E10.7).
 *
 * @param {string} tabellenPfad
 * @returns {string}
 */
function belegPfadFuer(tabellenPfad) {
  return companionPathFor(tabellenPfad, MDDL_EXT);
}

function nahtstellen(deps) {
  const d = deps && typeof deps === 'object' ? deps : {};
  return {
    fsp: d.fsp || frischerDateizugriff,
    jetzt: typeof d.jetzt === 'function' ? d.jetzt : () => zeitpunktAus(new Date()),
    herkunft: typeof d.herkunft === 'function' ? d.herkunft : ermittleHerkunft,
  };
}

function alsText(fehler) {
  return fehler && fehler.message ? fehler.message : String(fehler);
}

/**
 * Fügt einen Beleg an die Beleg-Datei einer Tabelle an.
 *
 * Kein stiller Fehlschlag: Ein unbrauchbarer Beleg und ein nicht beschreibbarer
 * Ort werden beide gemeldet, je mit eigenem Code.
 *
 * @param {string} tabellenPfad Pfad der Tabellen-Datei.
 * @param {object} angaben Art, interne Kennung, Vorgangs-Kennung und berührte
 *   Felder, in der Gestalt von `baueBeleg`; Zeitpunkt und Herkunft entstehen
 *   hier.
 * @param {{fsp?: object, jetzt?: () => string, herkunft?: () => object}} [deps]
 * @returns {Promise<{ok: true, pfad: string, beleg: object, text: string}|{ok: false, code: string, error: string}>}
 */
async function schreibeBeleg(tabellenPfad, angaben, deps) {
  if (typeof tabellenPfad !== 'string' || tabellenPfad === '')
    return { ok: false, code: LOG_CODES.pfad, error: 'Kein Pfad der Tabellen-Datei übergeben.' };
  const { fsp, jetzt, herkunft } = nahtstellen(deps);
  const pfad = belegPfadFuer(tabellenPfad);

  let beleg;
  let text;
  try {
    beleg = baueBeleg({
      ...(angaben && typeof angaben === 'object' ? angaben : {}),
      zeitpunkt: jetzt(),
      herkunft: herkunftsFelder(herkunft()),
    });
    text = anfuegeText(beleg);
  } catch (err) {
    return { ok: false, code: LOG_CODES.ungueltig, error: alsText(err) };
  }

  try {
    // Ein einziger Aufruf im Anfüge-Modus. Kein Lesen, kein stat, kein Öffnen
    // und Suchen davor: Genau das ist die Zusage aus E10.7, an der die
    // Beleg-Datei ihre Unversehrtheit hat.
    await fsp.appendFile(pfad, text, 'utf8');
  } catch (err) {
    return { ok: false, code: LOG_CODES.anfuegen, error: alsText(err) };
  }
  return { ok: true, pfad, beleg, text };
}

/**
 * Liest die Beleg-Datei einer Tabelle.
 *
 * Eine fehlende Datei heißt «keine Belege» und ist kein Fehler: Vor dem ersten
 * Beleg gibt es sie nicht.
 *
 * @param {string} tabellenPfad
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<{ok: true, pfad: string, belege: object[], befunde: object[]}|{ok: false, code: string, error: string}>}
 */
async function leseBelegDatei(tabellenPfad, deps) {
  if (typeof tabellenPfad !== 'string' || tabellenPfad === '')
    return { ok: false, code: LOG_CODES.pfad, error: 'Kein Pfad der Tabellen-Datei übergeben.' };
  const { fsp } = nahtstellen(deps);
  const pfad = belegPfadFuer(tabellenPfad);

  let inhalt;
  try {
    inhalt = await fsp.readFile(pfad, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return { ok: true, pfad, belege: [], befunde: [] };
    return { ok: false, code: LOG_CODES.lesen, error: alsText(err) };
  }
  const { belege, befunde } = leseBelege(inhalt);
  return { ok: true, pfad, belege, befunde };
}

/**
 * Die Belege eines Datensatzes in Datei-Reihenfolge, samt der Auskunft über ihre
 * lückenlose Verkettung (AK7).
 *
 * @param {string} tabellenPfad
 * @param {string} kennung Interne Kennung des Datensatzes.
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<object>}
 */
async function belegeDesDatensatzes(tabellenPfad, kennung, deps) {
  const gelesen = await leseBelegDatei(tabellenPfad, deps);
  if (!gelesen.ok) return gelesen;
  const belege = belegeZuDatensatz(gelesen.belege, kennung);
  return {
    ok: true,
    pfad: gelesen.pfad,
    belege,
    befunde: gelesen.befunde,
    verkettung: pruefeVerkettung(belege),
  };
}

/**
 * Die Belege eines Datensatzes einer Kartei-Tabelle aus beiden Orten: aus der
 * Beleg-Datei seiner Karteikarte und, unter derselben Kennung, aus der
 * Beleg-Datei der Tabellen-Datei (4T-002638, Schritt 6).
 *
 * **Warum beide Orte.** Nach dem Wechsel der Ablage-Form von der Tabellen-Form
 * in die Kartei-Form und dem Einlesen mit übernommenen Kennungen trägt die neue
 * Karteikarte eine eigene, neue Beleg-Datei; die älteren Belege des Datensatzes
 * stehen weiter in der Beleg-Datei der Tabellen-Datei. Ebenso stehen dort die
 * Belege einer Karteikarte, die gelöscht und mit derselben Kennung neu angelegt
 * wurde.
 *
 * **Zusammengeführt wird allein für die Anzeige**, nach Zeitpunkt; bei gleichem
 * Zeitpunkt steht der Beleg der Tabellen-Datei vorn, weil er der ältere Ort ist.
 * Ein Beleg ohne lesbaren Zeitpunkt behält seinen Platz in seiner Datei. Die
 * Verkettung wird **je Datei** geprüft (`pruefeVerkettung`), weil sie die
 * Reihenfolge des Anfügens voraussetzt (F6), und die gibt es nur innerhalb einer
 * Datei; ein Zeitpunkt ist Auskunft und kein Sortier-Schlüssel. Die Positionen
 * der Lücken zeigen danach auf die zusammengeführte Liste, die die Ansicht hat.
 *
 * @param {string} karteikartePfad Pfad der Karteikarte.
 * @param {string} tabellenPfad Pfad der Tabellen-Datei.
 * @param {string} kennung Interne Kennung des Datensatzes.
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<object>} Gestalt wie `belegeDesDatensatzes`, ohne `pfad`.
 */
async function belegeDesDatensatzesBeiderOrte(karteikartePfad, tabellenPfad, kennung, deps) {
  const karte = await belegeDesDatensatzes(karteikartePfad, kennung, deps);
  if (!karte.ok) return karte;
  const tabelle = await belegeDesDatensatzes(tabellenPfad, kennung, deps);
  if (!tabelle.ok) return tabelle;
  const quellen = [tabelle, karte];
  const stellen = quellen.map(() => []);
  const belege = [];
  const zeiger = [0, 0];
  const schluessel = (b) =>
    b && typeof b.zeitpunkt === 'string' && !b.beschaedigt ? b.zeitpunkt : null;
  while (zeiger[0] < tabelle.belege.length || zeiger[1] < karte.belege.length) {
    const kopf = quellen.map((q, i) =>
      zeiger[i] < q.belege.length ? q.belege[zeiger[i]] : undefined,
    );
    let wahl;
    if (kopf[0] === undefined) wahl = 1;
    else if (kopf[1] === undefined) wahl = 0;
    else if (schluessel(kopf[0]) === null) wahl = 0;
    else if (schluessel(kopf[1]) === null) wahl = 1;
    else wahl = schluessel(kopf[1]) < schluessel(kopf[0]) ? 1 : 0;
    stellen[wahl].push(belege.length);
    belege.push(kopf[wahl]);
    zeiger[wahl] += 1;
  }
  const luecken = [];
  quellen.forEach((q, i) => {
    for (const luecke of q.verkettung.luecken)
      luecken.push({ ...luecke, position: stellen[i][luecke.position] });
  });
  luecken.sort((a, b) => a.position - b.position);
  const befunde = [];
  for (const q of quellen) for (const befund of q.befunde) befunde.push(befund);
  return { ok: true, belege, befunde, verkettung: { lueckenlos: luecken.length === 0, luecken } };
}

/**
 * Die Definitions-Belege einer Tabelle, in Datei-Reihenfolge (4T-002400, F12 A).
 *
 * Die tabellenweite Lesung, die der Leseweg je Datensatz nicht hat: Ein
 * Definitions-Beleg trägt keine Datensatz-Kennung und fiele dort immer heraus.
 * Gelesen wird die Beleg-Datei der **Tabellen-Datei**, in beiden Ablage-Formen
 * (E10.16); beschädigte Belege bleiben außen vor, weil ihre Art nicht gedeutet
 * ist, und stehen weiterhin in den Befunden.
 *
 * @param {string} tabellenPfad Pfad der Tabellen-Datei (Kopf-Datei).
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<{ok: true, pfad: string, belege: object[], befunde: object[]}
 *   |{ok: false, code: string, error: string}>}
 */
async function definitionsBelegeDerTabelle(tabellenPfad, deps) {
  const gelesen = await leseBelegDatei(tabellenPfad, deps);
  if (!gelesen.ok) return gelesen;
  const belege = gelesen.belege.filter((b) => b && !b.beschaedigt && b.art === ART_DEFINITION);
  return { ok: true, pfad: gelesen.pfad, belege, befunde: gelesen.befunde };
}

/**
 * Verdichtet die Beleg-Datei einer Tabelle, wenn die Doppelschwelle es verlangt.
 *
 * **Die Sperre ist eine Pflicht-Naht und wird nicht selbst genommen** (Bauplan
 * V1): Welche Sperren ein Schreibzug braucht und dass er sie alle vor dem
 * ersten Schreiben nimmt (E11.4), weiß die Schreib-Schnittstelle. Fehlt die
 * Naht, wird verweigert, und zwar bevor irgendetwas gelesen wird; damit ist ein
 * Umschreiben ohne Sperre nicht möglich (AK8).
 *
 * **Gemessen wird zuerst allein die Größe** (Bauplan V5): Unter der Schwelle
 * wird die Datei nicht gelesen. Erst darüber wird gelesen, die neue Fassung
 * gebildet und über den atomaren Schreibweg ersetzt, mit Konflikt-Prüfung gegen
 * den gelesenen Stand. Hat sich die Datei zwischen Lesen und Ersetzen geändert,
 * wird **nicht** ersetzt, und die Verdichtung unterbleibt folgenlos bis zum
 * nächsten Anlass (AK13).
 *
 * @param {string} tabellenPfad Pfad der Tabellen-Datei.
 * @param {{grenzen?: object}} [optionen] Die wirksamen Grenzen aus der
 *   Definition. Der Aufrufer liest sie; dieses Modul liest die Tabellen-Datei
 *   nicht.
 * @param {{mitSperre: (gegenstand: string, arbeit: () => Promise<any>) => Promise<any>,
 *   fsp?: object, ersetzen?: Function}} deps `mitSperre` ist Pflicht.
 * @returns {Promise<{ok: true, pfad: string, verdichtet: boolean, grund?: string,
 *   auskunft?: object}|{ok: false, code: string, error: string}>}
 */
async function verdichteBeiBedarf(tabellenPfad, optionen, deps) {
  const d = deps && typeof deps === 'object' ? deps : {};
  // Fail-closed und VOR jedem Zugriff: Ohne Naht wird weder gelesen noch
  // geschrieben, nicht einmal die Größe erfragt.
  if (typeof d.mitSperre !== 'function')
    return {
      ok: false,
      code: LOG_CODES.ohneSperre,
      error: 'Die Verdichtung verlangt die Sperre der Beleg-Datei als Naht mitSperre.',
    };
  if (typeof tabellenPfad !== 'string' || tabellenPfad === '')
    return { ok: false, code: LOG_CODES.pfad, error: 'Kein Pfad der Tabellen-Datei übergeben.' };

  const { fsp } = nahtstellen(d);
  const ersetzen = typeof d.ersetzen === 'function' ? d.ersetzen : ersetzeVerglichen;
  const grenzen = loeseGrenzen(optionen && typeof optionen === 'object' ? optionen.grenzen : null);
  const pfad = belegPfadFuer(tabellenPfad);

  let groesse;
  try {
    groesse = (await fsp.stat(pfad)).size;
  } catch (err) {
    // Vor dem ersten Beleg gibt es die Datei nicht; das ist kein Fehler.
    if (err && err.code === 'ENOENT')
      return { ok: true, pfad, verdichtet: false, grund: VERDICHTUNG_GRUENDE.keineDatei };
    return { ok: false, code: LOG_CODES.lesen, error: alsText(err) };
  }
  if (!istUeberGroesse(groesse, grenzen))
    return { ok: true, pfad, verdichtet: false, grund: VERDICHTUNG_GRUENDE.unterGroesse };
  const letzte = zuletztErgebnislos.get(pfad);
  if (letzte !== undefined && groesse < letzte + DROSSEL_ZUWACHS)
    return { ok: true, pfad, verdichtet: false, grund: VERDICHTUNG_GRUENDE.gedrosselt };

  const arbeit = async () => {
    let inhalt;
    try {
      inhalt = await fsp.readFile(pfad, 'utf8');
    } catch (err) {
      return { ok: false, code: LOG_CODES.lesen, error: alsText(err) };
    }

    const { veraendert, text, auskunft } = verdichte(inhalt, grenzen);
    if (!veraendert) {
      zuletztErgebnislos.set(pfad, groesse);
      return { ok: true, pfad, verdichtet: false, grund: VERDICHTUNG_GRUENDE.nichtsZuTun };
    }

    // Ganz oder gar nicht: Schattenkopie im selben Verzeichnis und
    // anschließendes Umbenennen (E11.3 Stufe 1). Ein Abbruch hinterlässt die
    // Datei unverändert, nie einen Zwischenstand.
    const ergebnis = await ersetzen(pfad, text, { erwartet: inhalt });
    if (ergebnis && ergebnis.ok === true) {
      zuletztErgebnislos.delete(pfad);
      return { ok: true, pfad, verdichtet: true, auskunft };
    }
    if (ergebnis && ergebnis.reason === 'conflict')
      return { ok: true, pfad, verdichtet: false, grund: VERDICHTUNG_GRUENDE.konflikt };
    if (ergebnis && ergebnis.reason === 'busy')
      return { ok: true, pfad, verdichtet: false, grund: VERDICHTUNG_GRUENDE.belegt };
    return {
      ok: false,
      code: LOG_CODES.ersetzen,
      error: ergebnis && ergebnis.error ? ergebnis.error : 'Das Ersetzen der Datei schlug fehl.',
    };
  };

  try {
    // 4T-002874 (W15): erst die Sperre der Beleg-Datei, dann der Platz in der
    // Reihe, nie umgekehrt.
    const ergebnis = await d.mitSperre(pfad, () => inDerReihe(pfad, arbeit));
    // 4T-001788 (Bauplan L10): Der Vertrag der Naht kennt einen zweiten
    // Ausgang. Wird die Sperre nicht erlangt, führt sie die Arbeit gar nicht
    // erst aus und meldet den Konflikt; die Verdichtung bleibt dann folgenlos
    // und **setzt die Drossel nicht** — gemessen hat sie nichts, und ein
    // Drossel-Eintrag verschöbe die nächste echte Prüfung ohne Grund um 64 KB.
    //
    // **Eine abgelaufene fremde Sperre wird hier nicht selbsttätig gebrochen**,
    // auch wenn an dieser Stelle kein Mensch arbeitet: Die Regel «nie
    // selbsttätig» bleibt ohne Ausnahme. Das Ergebnis nennt `abgelaufen`, damit
    // die Schreib-Schnittstelle es sichtbar machen kann.
    if (ergebnis && ergebnis.nichtGenommen === true) {
      const konflikt = ergebnis.konflikt;
      return {
        ok: true,
        pfad,
        verdichtet: false,
        grund: VERDICHTUNG_GRUENDE.gesperrt,
        abgelaufen: konflikt ? konflikt.abgelaufen === true : false,
      };
    }
    return ergebnis;
  } catch (err) {
    return { ok: false, code: LOG_CODES.sperre, error: alsText(err) };
  }
}

// --- Übertragung vor dem Löschen einer Karteikarte (4T-002390, F6 B) -------------------

// Codes der Übertragung, getrennt von LOG_CODES, weil ihre Lagen andere sind:
// ein unbrauchbarer Lösch-Beleg, eine Beleg-Datei mit Belegen eines anderen
// Datensatzes und die beiden Dateizugriffe.
const UEBERTRAGUNG_CODES = Object.freeze({
  pfad: 'uebertragungPfadFehlt',
  loeschBeleg: 'uebertragungLoeschBelegUngueltig',
  fremdeKennung: 'uebertragungFremdeKennung',
  // 4T-002638: Die Form ohne Löschen bekommt die Kennung der Karteikarte vom
  // Aufrufer statt aus dem Lösch-Beleg; fehlt sie, wird nicht gebildet.
  kennung: 'uebertragungKennungFehlt',
  lesen: 'uebertragungLesenFehlgeschlagen',
  anfuegen: 'uebertragungAnfuegenFehlgeschlagen',
});

/**
 * Bildet die Übertragung der Belege einer Karteikarte an die Beleg-Datei ihrer
 * Tabelle, ohne zu schreiben.
 *
 * 4T-002390 (Epic 3E-000265, F6 B): Vor dem Löschen einer Karteikarte gehen
 * ihre Belege in ihrer Reihenfolge, gefolgt vom Lösch-Beleg, an die Beleg-Datei
 * der Tabellen-Datei; sonst verschwände mit dem Gegenstand sein letzter Beleg.
 *
 * **Übertragen wird der Text, nicht eine neue Fassung.** Die Beleg-Datei der
 * Karteikarte ist eine Folge von Anfüge-Texten; sie wird Zeichen für Zeichen
 * übernommen, auch ein beschädigter Beleg, der sonst verloren ginge. Jeder
 * Beleg trägt schon Kennung, Zeitpunkt und Vorgangs-Kennung; die Kette des
 * Datensatzes bleibt in der Tabellen-Beleg-Datei lesbar, weil der Lösch-Beleg
 * an den letzten neuen Wert anschließt.
 *
 * **Gelöscht wird hier nichts.** Zurück kommen der fertige Anfüge-Text samt
 * Ziel, damit die Klammer des Absichts-Protokolls ihn wie einen Beleg führen
 * kann, und die Dateien, die der Aufrufer danach in den Papierkorb gibt.
 *
 * @param {{karteikartePfad: string, tabellenPfad: string, loeschBeleg: string}} angaben
 *   `loeschBeleg` ist der fertige Anfüge-Text genau eines Belegs der Art `delete`.
 *   4T-002638: Mit `ohneLoeschen: true` gilt die zweite Form
 *   (`baueUebertragungOhneLoeschen`, unten) mit `kennung` statt `loeschBeleg`.
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<{ok: true, pfad: string, text: string, anzahl: number,
 *   zuEntsorgen: string[]}|{ok: false, code: string, error: string}>} `anzahl`
 *   zählt die übertragenen Belege ohne den Lösch-Beleg.
 */
async function baueBelegUebertragung(angaben, deps) {
  const a = angaben && typeof angaben === 'object' ? angaben : {};
  const { karteikartePfad, tabellenPfad, loeschBeleg } = a;
  if (typeof karteikartePfad !== 'string' || karteikartePfad === '')
    return fehlschlag(UEBERTRAGUNG_CODES.pfad, 'Kein Pfad der Karteikarte übergeben.');
  if (typeof tabellenPfad !== 'string' || tabellenPfad === '')
    return fehlschlag(UEBERTRAGUNG_CODES.pfad, 'Kein Pfad der Tabellen-Datei übergeben.');
  // 4T-002638 (Schritt 7): die zweite Form, ohne Löschen. Die Form mit
  // Lösch-Beleg darunter bleibt unverändert.
  if (a.ohneLoeschen === true) return baueUebertragungOhneLoeschen(a, deps);
  // Kein Text ist ein unbrauchbarer Lösch-Beleg und wird als solcher gemeldet.
  if (typeof loeschBeleg !== 'string')
    return fehlschlag(UEBERTRAGUNG_CODES.loeschBeleg, 'Kein Lösch-Beleg übergeben.');
  const loesch = leseBelege(loeschBeleg).belege;
  if (loesch.length !== 1 || loesch[0].beschaedigt || loesch[0].art !== ART_DELETE)
    return fehlschlag(UEBERTRAGUNG_CODES.loeschBeleg, 'Kein gültiger Lösch-Beleg übergeben.');

  const { fsp } = nahtstellen(deps);
  const quelle = belegPfadFuer(karteikartePfad);
  let inhalt = '';
  let vorhanden = true;
  try {
    inhalt = String(await fsp.readFile(quelle, 'utf8'));
  } catch (err) {
    if (!err || err.code !== 'ENOENT') return fehlschlag(UEBERTRAGUNG_CODES.lesen, alsText(err));
    vorhanden = false;
  }
  const { belege } = leseBelege(inhalt);
  // Belege eines anderen Datensatzes gehören nicht zu dieser Karteikarte; sie
  // unter fremder Kennung in die Tabelle zu tragen, verfälschte deren Kette.
  if (belege.some((b) => !b.beschaedigt && b.id !== loesch[0].id))
    return fehlschlag(
      UEBERTRAGUNG_CODES.fremdeKennung,
      'Die Beleg-Datei nennt eine andere Kennung.',
    );

  // Leerzeile voran und Zeilenende am Schluss nur, wo sie fehlen: Der Marker des
  // ersten übertragenen Belegs steht damit in Spalte 0, ohne die Ziel-Datei zu lesen.
  const kern = inhalt.trim() === '' ? '' : inhalt;
  const vorne = kern === '' || kern.startsWith('\n') ? '' : '\n';
  const hinten = kern === '' || kern.endsWith('\n') ? '' : '\n';
  const lText = loeschBeleg.startsWith('\n') ? loeschBeleg : `\n${loeschBeleg}`;
  return {
    ok: true,
    pfad: belegPfadFuer(tabellenPfad),
    text: `${vorne}${kern}${hinten}${lText}`,
    anzahl: belege.length,
    zuEntsorgen: vorhanden ? [karteikartePfad, quelle] : [karteikartePfad],
  };
}

/**
 * Überträgt die Belege einer Karteikarte samt Lösch-Beleg an die Beleg-Datei
 * ihrer Tabelle, in einem einzigen Anfüge-Aufruf (E10.7).
 *
 * 4T-002390: die Mechanik für das Löschen einer Karteikarte; verdrahtet wird sie
 * mit dem Löschen in der Klammer (4T-002389, Schritt 4). Gelöscht wird nichts.
 *
 * @param {object} angaben Wie bei `baueBelegUebertragung`.
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<{ok: true, pfad: string, anzahl: number, zuEntsorgen: string[]}
 *   |{ok: false, code: string, error: string}>}
 */
async function uebertrageBelegeVorLoeschung(angaben, deps) {
  const gebaut = await baueBelegUebertragung(angaben, deps);
  if (!gebaut.ok) return gebaut;
  const { fsp } = nahtstellen(deps);
  try {
    await fsp.appendFile(gebaut.pfad, gebaut.text, 'utf8');
  } catch (err) {
    return fehlschlag(UEBERTRAGUNG_CODES.anfuegen, alsText(err));
  }
  return { ok: true, pfad: gebaut.pfad, anzahl: gebaut.anzahl, zuEntsorgen: gebaut.zuEntsorgen };
}

// --- Übertragung ohne Löschen (4T-002638, Schritt 7) -----------------------------------

// Schlüssel eines Belegs aus Vorgangs- und Datensatz-Kennung, wie ihn der
// Wiederanlauf an einem angefügten Beleg erkennt (`intent-recovery.js`).
function belegSchluessel(beleg) {
  return `${beleg.vorgang === null ? '' : String(beleg.vorgang)}/${beleg.id === null ? '' : beleg.id}`;
}

/**
 * Zählt die Belege der Beleg-Datei einer Tabellen-Datei je Vorgangs- und
 * Datensatz-Kennung, beschädigte eingeschlossen: Ein übertragener beschädigter
 * Beleg steht dort ebenso beschädigt und darf beim zweiten Lauf nicht erneut
 * kommen.
 *
 * @param {string} tabellenPfad
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<{ok: true, zahl: Map<string, number>}|{ok: false, code: string, error: string}>}
 */
async function zaehleBelegeDerTabelle(tabellenPfad, deps) {
  const gelesen = await leseBelegDatei(tabellenPfad, deps);
  if (!gelesen.ok) return fehlschlag(UEBERTRAGUNG_CODES.lesen, gelesen.error);
  const zahl = new Map();
  for (const beleg of gelesen.belege) {
    const schluessel = belegSchluessel(beleg);
    zahl.set(schluessel, (zahl.get(schluessel) || 0) + 1);
  }
  INTAKT_DER_ZAEHLUNG.set(zahl, intakteJeSchluessel(gelesen.belege));
  return { ok: true, zahl };
}

// Der Text eines Belegs in seiner Datei, vom Marker bis vor den nächsten Beleg,
// ohne die trennenden Leerzeilen am Schluss (Muster `leerSuffix` der Verdichtung).
function belegAbschnitt(zeilen, belege, index) {
  const von = belege[index].zeile;
  let bis = index + 1 < belege.length ? belege[index + 1].zeile - 1 : zeilen.length - 1;
  while (bis > von && zeilen[bis] === '') bis -= 1;
  return zeilen.slice(von, bis + 1).join('\n');
}

/**
 * Die zweite Form von `baueBelegUebertragung`: die Belege einer Karteikarte an
 * die Beleg-Datei ihrer Tabelle, **ohne** Löschen (4T-002638, Schritt 7).
 *
 * Beim Wechsel der Ablage-Form aus der Kartei-Form gehen die Belege aller
 * Karteikarten an die Tabellen-Datei; die Karteikarten und ihre Beleg-Dateien
 * bleiben liegen. Deshalb kein Lösch-Beleg und nichts zum Entsorgen.
 *
 * **Wiederholbar ohne Dopplung.** Anders als die Form mit Lösch-Beleg liest
 * diese die Ziel-Datei, beim Bilden und nicht beim Anfügen: Ein Beleg, den die
 * Beleg-Datei der Tabelle unter derselben Vorgangs- und Datensatz-Kennung schon
 * trägt, wird übergangen. Gezählt wird wie im Wiederanlauf, weil ein Vorgang
 * zwei Belege desselben Datensatzes tragen kann; stehen dort k Belege eines
 * Schlüssels, entfallen die ersten k der Karteikarte. Ein zweiter Lauf fügt
 * damit nichts an.
 *
 * **Übertragen wird der Text je Beleg**, Zeichen für Zeichen, auch ein
 * beschädigter; jeder in der Gestalt des Anfüge-Texts (Leerzeile, Beleg,
 * Zeilenende). Text vor dem ersten Beleg der Datei ist kein Beleg und bleibt
 * in der Beleg-Datei der Karteikarte.
 *
 * @param {{karteikartePfad: string, tabellenPfad: string, kennung: string,
 *   vorhanden?: Map<string, number>}} a `vorhanden` ist die Zählung aus
 *   `zaehleBelegeDerTabelle`, damit eine Tabelle mit vielen Karteikarten ihre
 *   Beleg-Datei einmal liest; sie wird nicht verändert. Ohne sie liest die Form
 *   selbst.
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<{ok: true, pfad: string, text: string, anzahl: number,
 *   uebergangen: number, angaben: {vorgang: string|null, id: string,
 *   erwartet?: number}|null}
 *   |{ok: false, code: string, error: string}>} `text` ist leer, wenn nichts
 *   anzufügen ist; `angaben` sind dann null, sonst Vorgangs- und
 *   Datensatz-Kennung des letzten unbeschädigten übertragenen Belegs, an denen
 *   der Wiederanlauf den Eintrag als angefügt erkennt; `erwartet` ist die Zahl
 *   der intakten Belege dieses Schlüssels nach dem Anfügen (4T-002688).
 */
async function baueUebertragungOhneLoeschen(a, deps) {
  const nummer = nummerAus(a.kennung);
  if (nummer === null)
    return fehlschlag(UEBERTRAGUNG_CODES.kennung, 'Keine Kennung der Karteikarte übergeben.');
  const id = kennungFuer(nummer);
  let vorhanden = a.vorhanden instanceof Map ? a.vorhanden : null;
  // 4T-002688: Eine gereichte Zählung ohne vermerkte intakte Belege (nicht aus
  // `zaehleBelegeDerTabelle`) wird durch eine eigene ersetzt.
  if (vorhanden === null || !INTAKT_DER_ZAEHLUNG.has(vorhanden)) {
    const gezaehlt = await zaehleBelegeDerTabelle(a.tabellenPfad, deps);
    if (!gezaehlt.ok) return gezaehlt;
    vorhanden = gezaehlt.zahl;
  }

  const { fsp } = nahtstellen(deps);
  let inhalt = '';
  try {
    inhalt = String(await fsp.readFile(belegPfadFuer(a.karteikartePfad), 'utf8'));
  } catch (err) {
    if (!err || err.code !== 'ENOENT') return fehlschlag(UEBERTRAGUNG_CODES.lesen, alsText(err));
  }
  const { belege } = leseBelege(inhalt);
  if (belege.some((b) => !b.beschaedigt && b.id !== id))
    return fehlschlag(
      UEBERTRAGUNG_CODES.fremdeKennung,
      'Die Beleg-Datei nennt eine andere Kennung.',
    );

  const rest = new Map();
  const zeilen = inhalt.split('\n');
  const teile = [];
  const angefuegt = [];
  let uebergangen = 0;
  belege.forEach((beleg, index) => {
    const schluessel = belegSchluessel(beleg);
    const schon = rest.has(schluessel) ? rest.get(schluessel) : vorhanden.get(schluessel) || 0;
    if (schon > 0) {
      rest.set(schluessel, schon - 1);
      uebergangen += 1;
      return;
    }
    rest.set(schluessel, 0);
    teile.push(`\n${belegAbschnitt(zeilen, belege, index)}\n`);
    angefuegt.push(beleg);
  });
  return {
    ok: true,
    pfad: belegPfadFuer(a.tabellenPfad),
    text: teile.join(''),
    anzahl: teile.length,
    uebergangen,
    angaben: erkennungsAngaben(angefuegt, INTAKT_DER_ZAEHLUNG.get(vorhanden), id),
  };
}

// Die Angaben, an denen der Wiederanlauf den Eintrag als angefügt erkennt
// (`fuegeRestAn` in `intent-recovery.js`): Vorgangs- und Datensatz-Kennung des
// letzten intakten angefügten Belegs und `erwartet`, die Zahl der intakten
// Belege dieses Schlüssels, die NACH dem Anfügen in der Beleg-Datei der Tabelle
// stehen (vorhandene plus angefügte). Gezählt wird mit dem Schlüssel des
// Wiederanlaufs (`erkennungsSchluessel`), damit beide Seiten dasselbe zählen.
//
// 4T-002688: Der Vergleich mit der Zahl im Anfüge-Text allein trennte «vorher»
// von «nachher» nicht, wenn die Tabelle schon Belege desselben Schlüssels trug;
// der Wiederanlauf hielt den Eintrag dann vor dem Anfügen für angefügt.
// Ohne intakten angefügten Beleg wie bisher der erste angefügte, ohne `erwartet`.
function erkennungsAngaben(angefuegt, intakt, id) {
  if (angefuegt.length === 0) return null;
  const letzter = [...angefuegt].reverse().find((beleg) => !beleg.beschaedigt);
  if (!letzter) return { vorgang: angefuegt[0].vorgang, id };
  const schluessel = erkennungsSchluessel(letzter.vorgang, id);
  const imText = angefuegt.filter(
    (b) => !b.beschaedigt && erkennungsSchluessel(b.vorgang, b.id) === schluessel,
  ).length;
  return { vorgang: letzter.vorgang, id, erwartet: (intakt.get(schluessel) || 0) + imText };
}

/**
 * Der Vergleichs-Schlüssel eines Belegs im Wiederanlauf: Vorgangs- und
 * Datensatz-Kennung; die Kennung in beiden Schreibweisen (`r-7`, `r-00007`)
 * ergibt denselben Schlüssel.
 *
 * @param {*} vorgang Vorgangs-Kennung des Belegs.
 * @param {*} id Datensatz-Kennung des Belegs.
 * @returns {string}
 */
function erkennungsSchluessel(vorgang, id) {
  const nummer = typeof id === 'string' ? nummerAus(id) : null;
  const kennung = nummer !== null ? String(nummer) : id == null ? '' : String(id);
  return `${String(vorgang)}/${kennung}`;
}

// Die intakten Belege einer Beleg-Datei je Schlüssel des Wiederanlaufs, zur
// Zählung aus `zaehleBelegeDerTabelle` vermerkt; ein Aufrufer, der die Zählung
// selbst reicht, bekommt sie so ohne zweites Lesen.
const INTAKT_DER_ZAEHLUNG = new WeakMap();

function intakteJeSchluessel(belege) {
  const intakt = new Map();
  for (const beleg of belege) {
    if (beleg.beschaedigt) continue;
    const schluessel = erkennungsSchluessel(beleg.vorgang, beleg.id);
    intakt.set(schluessel, (intakt.get(schluessel) || 0) + 1);
  }
  return intakt;
}

function fehlschlag(code, error) {
  return { ok: false, code, error };
}

module.exports = {
  LOG_CODES,
  VERDICHTUNG_GRUENDE,
  DROSSEL_ZUWACHS,
  UEBERTRAGUNG_CODES,
  belegPfadFuer,
  schreibeBeleg,
  leseBelegDatei,
  belegeDesDatensatzes,
  belegeDesDatensatzesBeiderOrte,
  definitionsBelegeDerTabelle,
  verdichteBeiBedarf,
  baueBelegUebertragung,
  uebertrageBelegeVorLoeschung,
  zaehleBelegeDerTabelle,
  erkennungsSchluessel,
  _drosselLeeren,
};
