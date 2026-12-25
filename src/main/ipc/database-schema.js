// 4T-002400 (Epic 3E-000267, F12 A, S9): Die Kanäle der Schema-Evolution der
// Datenbank — ein eigenes Modul neben `database.js`, weil jenes am Größen-Budget
// steht. Vier Kanäle:
//
//   database:definitionsBelege  die Definitions-Belege EINER Tabelle, jüngster zuerst
//   database:verwendungFeld     wer EIN Feld einer Tabelle nennt, und an welcher Stelle
//                               (4T-002533, F5 A; frisch gelesen, geschrieben nie;
//                               in der Brücke des Anzeige-Fensters noch nicht frei)
//   database:schemaVorschau     die Vorschau eines Schema-Auftrags (4T-002534; schreibt nie)
//   database:schemaAusfuehren   die Ausführung eines Schema-Auftrags (4T-002534)
//   database:ablageFormVorschau die Vorschau des Wechsels der Ablage-Form (4T-002638;
//                               schreibt nie)
//   database:ablageFormWechseln die Ausführung des Wechsels der Ablage-Form (4T-002638)
//
// **Alle prüfen selbst und fail-closed** wie `database:verwendung`: Form, Tor der
// Erweiterung, Bereich, Sicht mit Index-Anstoß, danach die Tabelle am
// AUFGELÖSTEN Pfad gegen Lage und Endung. Der Kanal der Belege liest die
// Beleg-Datei neben der Tabellen-Datei und geht damit am Index vorbei; was der
// Index sonst leistet, leistet deshalb dieser Kanal (Muster `database:changeLog`).
//
// **Was die Antwort der Belege trägt und was nicht.** Zeitpunkt, Benutzer, die Einträge
// mit Name und Art und der Umfang. Nicht dabei sind die Stände der Einträge,
// die bewahrten Werte selbst, Rechner und Vorgangs-Kennung: Keines davon zeigt
// die Liste, und was die Oberfläche nicht braucht, verlässt den Haupt-Prozess
// nicht. Die Reihenfolge der Datei ist die maßgebliche zeitliche (F6 des
// Beleg-Formats); umgekehrt steht der jüngste Beleg vorn.
'use strict';

const fsp = require('node:fs/promises');
const { definitionsBelegeDerTabelle } = require('../database/change-log.js');
const { deuteDefinitionsBeleg } = require('../database/definitions-beleg.js');
const { findeZielTabelle } = require('../database/datensatz-liste.js');
const { tabelleZulaessig } = require('./database.js');
// 4T-002533: Der Verwendungsnachweis auf Feld-Ebene.
const { verwendungDesFeldes } = require('../database/verwendung-feld.js');
const path = require('node:path');

function istText(wert) {
  return typeof wert === 'string' && wert !== '';
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

// Die Antwort, wenn eine Vorbedingung nicht erfüllt ist; als Funktion, damit
// kein Aufrufer die Liste einer fremden Antwort in der Hand hält.
function ohneZugriff() {
  return { status: 'unavailable', belege: [] };
}

// 4T-002533: dieselbe Abweisung für den Feld-Nachweis, in seiner Gestalt.
function ohneFeldZugriff() {
  return { status: 'unavailable', tabelle: null, fundstellen: [] };
}

// 4T-002534: Die Antwort eines Schema-Auftrags für die Oberfläche. Pfade gehen
// relativ zur Bereichs-Wurzel hinaus; Texte, Pläne und Stände bleiben im
// Haupt-Prozess.
function alsSchemaAntwort(ergebnis, wurzel) {
  const e = istObjekt(ergebnis) ? ergebnis : {};
  const relativ = (liste) =>
    Array.isArray(liste)
      ? liste.map((p) => (path.isAbsolute(p) ? path.relative(wurzel, p) : p))
      : [];
  if (e.ok !== true) {
    const k = istObjekt(e.konflikt) ? e.konflikt : null;
    return {
      ok: false,
      code: typeof e.code === 'string' ? e.code : 'schemaUnerwartet',
      feld: typeof e.feld === 'string' ? e.feld : null,
      hinweise: Array.isArray(e.hinweise) ? e.hinweise.map(String) : [],
      dateien: relativ(e.dateien),
      // Der Datei-Name ohne Ordner für den Satz zu `schemaTeilPasstNicht`.
      datei: typeof e.datei === 'string' ? path.basename(e.datei) : null,
      konflikt: k
        ? {
            benutzer: k.benutzer || null,
            rechner: k.rechner || null,
            zeitpunkt: k.zeitpunkt || null,
          }
        : null,
    };
  }
  return {
    ok: true,
    kartei: e.kartei === true,
    datensaetze: e.datensaetze || 0,
    geschriebeneDatensaetze: e.geschriebeneDatensaetze || 0,
    dateien: relativ(e.dateien),
    vorgabeAngebot: e.vorgabeAngebot === true,
    vorgaben: e.vorgaben || 0,
    neuRegelwidrig: e.neuRegelwidrig || 0,
    // 4T-002535: die Stellen des Umbenennens, je mit Datei, Art, Zeile und dem
    // Text dieser Zeile; mögliche Fundstellen und nicht lesbare Dateien getrennt.
    fundstellen: alsStellen(e.fundstellen, wurzel),
    moeglicheFundstellen: alsStellen(e.moeglicheFundstellen, wurzel),
    unlesbar: relativ(e.unlesbar),
    karteikarten: e.karteikarten || 0,
    // 4T-002536: der Typ-Wechsel mit seinen Zahlen; die Ausführung nennt die Zahl.
    typWechsel: alsTypWechsel(e.typWechsel),
    ungueltig: Number.isSafeInteger(e.ungueltig) ? e.ungueltig : null,
    // 4T-002537: das Löschen mit seinen Angaben; die Ausführung nennt die Zahl.
    loeschen: alsLoeschen(e.loeschen),
    entfernt: Number.isSafeInteger(e.entfernt) ? e.entfernt : null,
    // 4T-002538: «Pflicht-Angabe setzen» mit seinem Feld; die Ausführung nennt die Zahl.
    pflicht:
      istObjekt(e.pflicht) && typeof e.pflicht.feld === 'string' ? { feld: e.pflicht.feld } : null,
    regelwidrig: Number.isSafeInteger(e.regelwidrig) ? e.regelwidrig : null,
  };
}

function alsTypWechsel(w) {
  if (!istObjekt(w)) return null;
  const textOderNull = (x) => (typeof x === 'string' ? x : null);
  const zahl = (x) => (Number.isSafeInteger(x) ? x : 0);
  return {
    feld: textOderNull(w.feld),
    alt: textOderNull(w.alt),
    neu: textOderNull(w.neu),
    ziel: textOderNull(w.ziel),
    entfallen: Array.isArray(w.entfallen) ? w.entfallen.map(String) : [],
    ungueltig: zahl(w.ungueltig),
    nichtAufloesbar: zahl(w.nichtAufloesbar),
    verweisBeginnt: w.verweisBeginnt === true,
    verweisEndet: w.verweisEndet === true,
  };
}

function alsLoeschen(l) {
  if (!istObjekt(l)) return null;
  return {
    feld: typeof l.feld === 'string' ? l.feld : null,
    werte: Number.isSafeInteger(l.werte) ? l.werte : 0,
    schluessel: l.schluessel === true,
    anzeige: l.anzeige === true,
    entfallen: Array.isArray(l.entfallen) ? l.entfallen.map(String) : [],
  };
}

function alsStellen(liste, wurzel) {
  if (!Array.isArray(liste)) return [];
  const textOderNull = (w) => (typeof w === 'string' ? w : null);
  return liste.filter(istObjekt).map((s) => ({
    datei:
      typeof s.datei === 'string' && path.isAbsolute(s.datei)
        ? path.relative(wurzel, s.datei)
        : textOderNull(s.datei),
    art: textOderNull(s.art),
    zeile: Number.isSafeInteger(s.zeile) ? s.zeile : null,
    text: textOderNull(s.text),
    angabe: textOderNull(s.angabe),
    feld: textOderNull(s.feld),
    platzhalter: textOderNull(s.platzhalter),
  }));
}

function alsAnzeige(gedeutet) {
  return {
    zeitpunkt: gedeutet.zeitpunkt,
    benutzer: gedeutet.benutzer,
    eintraege: gedeutet.eintraege.map((e) => ({ name: e.name, art: e.art, angabe: e.angabe })),
    datensaetze: gedeutet.datensaetze,
    schritt: gedeutet.schritt,
    // 4T-002539 (S7): der letzte von mehreren Schritten eines Speicherns.
    schrittBis: gedeutet.schrittBis,
    // 4T-002534 (F3 B): in wie viele Datensätze ein Vorgabewert übernommen wurde.
    vorgaben: gedeutet.vorgaben,
    // 4T-002536 (F7 A): die Zahl der im neuen Typ ungültigen Werte.
    ungueltig: gedeutet.ungueltig,
    typAlt: gedeutet.typAlt,
    typNeu: gedeutet.typNeu,
    // 4T-002537 (F8 B): die Zahl der Werte eines gelöschten Feldes.
    entfernt: gedeutet.entfernt,
    // 4T-002538 (F9 A): die Zahl der durch eine Pflicht-Angabe regelwidrigen Datensätze.
    regelwidrig: gedeutet.regelwidrig,
    // Nacharbeit 4T-002534: Art des Schema-Auftrags und betroffenes Feld.
    aenderung: gedeutet.aenderung || null,
    werte: gedeutet.werte.length,
  };
}

/**
 * Registriert die Kanäle der Schema-Evolution.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhängigkeiten aus main.js.
 * @param {Function} deps.areaRootForEvent Bereichs-Wurzel des sendenden Fensters.
 * @param {object} deps.backlinks Index-Fassade (Bedarfs-Aufbau, Sicht).
 * @param {Function} deps.isMarkdownPath Prüfer der Markdown-Endung.
 * @param {() => boolean} [deps.datenbankAktiv] Tor der Erweiterung «database»;
 *   fehlt es, gilt die Erweiterung als aus.
 * @param {{vorschau: Function, fuehreAus: Function}} [deps.schemaAuftrag]
 *   4T-002534: Der Schema-Auftrag; fehlt er, weisen dessen Kanäle ab.
 * @param {{vorschau: Function, fuehreAus: Function}} [deps.ablageFormWechsel]
 *   4T-002638: Der Wechsel der Ablage-Form; fehlt er, weisen dessen Kanäle ab.
 */
function registerDatabaseSchemaIpc(handle, deps) {
  const {
    areaRootForEvent,
    backlinks,
    isMarkdownPath,
    datenbankAktiv,
    schemaAuftrag,
    ablageFormWechsel,
  } = deps;
  const torOffen = () => typeof datenbankAktiv === 'function' && datenbankAktiv() === true;

  // Parameter `{ tabelle }` als Name oder Pfad EINER Tabelle. Gelesen wird nur
  // auf Anforderung, geschrieben nie.
  handle('database:definitionsBelege', async (event, params) => {
    if (!istObjekt(params) || !istText(params.tabelle)) return ohneZugriff();
    if (!torOffen()) return ohneZugriff();
    const bereichsWurzel = areaRootForEvent(event);
    if (!bereichsWurzel) return ohneZugriff();
    backlinks.ensureIndexForDemand(null, `${event.sender.id}:database`, bereichsWurzel);
    const { sicht } = backlinks.datenbankSicht(null, bereichsWurzel) || {};
    if (!sicht) return ohneZugriff();
    const ziel = findeZielTabelle({ wurzel: bereichsWurzel, sicht, tabelle: params.tabelle });
    if (ziel === null || !tabelleZulaessig(bereichsWurzel, ziel, isMarkdownPath))
      return ohneZugriff();
    const gelesen = await definitionsBelegeDerTabelle(ziel);
    if (!gelesen.ok) return { status: 'failed', belege: [] };
    const belege = gelesen.belege.map((b) => alsAnzeige(deuteDefinitionsBeleg(b))).reverse();
    return { status: 'ready', belege };
  });

  // 4T-002533 (F5 A): Parameter `{ tabelle, feld }`, die Tabelle als Name oder
  // Pfad, das Feld als Name ohne Rücksicht auf die Schreibung. Form, Tor,
  // Bereich, Sicht mit Index-Anstoß und die Tabelle am AUFGELÖSTEN Pfad gegen
  // Lage und Endung wie `database:verwendung`. Eine geänderte, ungespeicherte
  // Definition nimmt der Kanal nicht an: Die Vorschau rechnet mit ihr im
  // Haupt-Prozess und ruft das Modul dort selbst.
  handle('database:verwendungFeld', async (event, params) => {
    if (!istObjekt(params) || !istText(params.tabelle) || !istText(params.feld))
      return ohneFeldZugriff();
    if (params.feld.trim() === '') return ohneFeldZugriff();
    if (!torOffen()) return ohneFeldZugriff();
    const bereichsWurzel = areaRootForEvent(event);
    if (!bereichsWurzel) return ohneFeldZugriff();
    backlinks.ensureIndexForDemand(null, `${event.sender.id}:database`, bereichsWurzel);
    const { sicht } = backlinks.datenbankSicht(null, bereichsWurzel) || {};
    if (!sicht) return ohneFeldZugriff();
    const ziel = findeZielTabelle({ wurzel: bereichsWurzel, sicht, tabelle: params.tabelle });
    if (ziel !== null && !tabelleZulaessig(bereichsWurzel, ziel, isMarkdownPath))
      return ohneFeldZugriff();
    return verwendungDesFeldes({
      fsp,
      wurzel: bereichsWurzel,
      sicht,
      tabelle: params.tabelle,
      feld: params.feld,
    });
  });

  // 4T-002534 (F1 A, S1, S10): Vorschau und Ausführung eines Schema-Auftrags.
  // Parameter `{ tabelle, schritt, vorgabeUebernehmen }`; Form, Tor, Bereich,
  // Sicht mit Index-Anstoß und die Tabelle am AUFGELÖSTEN Pfad gegen Lage und
  // Endung wie die übrigen Kanäle. Sperre, Erlaubnis und ungespeicherte Dateien
  // prüft der Auftrag selbst.
  async function schemaKanal(event, params, art) {
    const abgewiesen = { ok: false, code: 'schemaErweiterungAus', feld: null, hinweise: [] };
    if (!istObjekt(params) || !istText(params.tabelle) || !istObjekt(params.schritt))
      return { ...abgewiesen, code: 'schemaAuftragUngueltig' };
    if (!torOffen() || !schemaAuftrag) return abgewiesen;
    const bereichsWurzel = areaRootForEvent(event);
    if (!bereichsWurzel) return { ...abgewiesen, code: 'schemaTabelleUnbekannt' };
    backlinks.ensureIndexForDemand(null, `${event.sender.id}:database`, bereichsWurzel);
    const { sicht } = backlinks.datenbankSicht(null, bereichsWurzel) || {};
    if (!sicht) return { ...abgewiesen, code: 'schemaTabelleUnbekannt' };
    const ziel = findeZielTabelle({ wurzel: bereichsWurzel, sicht, tabelle: params.tabelle });
    if (ziel === null || !tabelleZulaessig(bereichsWurzel, ziel, isMarkdownPath))
      return { ...abgewiesen, code: 'schemaTabelleUnbekannt' };
    const auftrag = {
      tabelle: ziel,
      schritt: params.schritt,
      vorgabeUebernehmen: params.vorgabeUebernehmen === true,
    };
    const ergebnis =
      art === 'vorschau'
        ? await schemaAuftrag.vorschau(bereichsWurzel, auftrag)
        : await schemaAuftrag.fuehreAus(bereichsWurzel, auftrag);
    return alsSchemaAntwort(ergebnis, bereichsWurzel);
  }

  handle('database:schemaVorschau', (event, params) => schemaKanal(event, params, 'vorschau'));
  handle('database:schemaAusfuehren', (event, params) => schemaKanal(event, params, 'ausfuehren'));

  // 4T-002638 (Epic 3E-000268, F9 A): Vorschau und Ausführung des Wechsels der
  // Ablage-Form. Parameter `{ tabelle }`, zur Ausführung dazu `signatur` aus der
  // gezeigten Vorschau. Vorbedingungen wie die Kanäle des Schema-Auftrags;
  // Erlaubnis, Sperren und ungespeicherte Änderungen prüft der Auftrag.
  async function ablageFormKanal(event, params, art) {
    const abgewiesen = (code) => alsAblageFormAntwort({ ok: false, code }, '');
    if (!istObjekt(params) || !istText(params.tabelle)) return abgewiesen('schemaAuftragUngueltig');
    if (art === 'wechseln' && !istText(params.signatur))
      return abgewiesen('schemaAuftragUngueltig');
    if (!torOffen() || !ablageFormWechsel) return abgewiesen('schemaErweiterungAus');
    const bereichsWurzel = areaRootForEvent(event);
    if (!bereichsWurzel) return abgewiesen('schemaTabelleUnbekannt');
    backlinks.ensureIndexForDemand(null, `${event.sender.id}:database`, bereichsWurzel);
    const { sicht } = backlinks.datenbankSicht(null, bereichsWurzel) || {};
    if (!sicht) return abgewiesen('schemaTabelleUnbekannt');
    const ziel = findeZielTabelle({ wurzel: bereichsWurzel, sicht, tabelle: params.tabelle });
    if (ziel === null || !tabelleZulaessig(bereichsWurzel, ziel, isMarkdownPath))
      return abgewiesen('schemaTabelleUnbekannt');
    const ergebnis =
      art === 'vorschau'
        ? await ablageFormWechsel.vorschau(bereichsWurzel, ziel)
        : await ablageFormWechsel.fuehreAus(bereichsWurzel, {
            tabelle: ziel,
            signatur: params.signatur,
          });
    return alsAblageFormAntwort(ergebnis, bereichsWurzel);
  }

  handle('database:ablageFormVorschau', (event, params) =>
    ablageFormKanal(event, params, 'vorschau'),
  );
  handle('database:ablageFormWechseln', (event, params) =>
    ablageFormKanal(event, params, 'wechseln'),
  );
}

// 4T-002638: Die Antwort des Wechsels der Ablage-Form für die Oberfläche; Pfade
// relativ zur Bereichs-Wurzel, Texte und Pläne bleiben im Haupt-Prozess.
function alsAblageFormZahlen(e) {
  const zahl = (x) => (Number.isSafeInteger(x) ? x : 0);
  const verluste = istObjekt(e.verluste)
    ? Object.fromEntries(
        Object.entries(e.verluste).map(([art, wert]) => [
          art,
          Number.isSafeInteger(wert) ? wert : null,
        ]),
      )
    : null;
  return {
    richtung: e.richtung === 'zuTabelle' ? 'zuTabelle' : 'zuKartei',
    datensaetze: zahl(e.datensaetze),
    verluste,
    belegeKarteikarten: zahl(e.belegeKarteikarten),
    belege: zahl(e.belege),
  };
}

function alsAblageFormAntwort(ergebnis, wurzel) {
  const e = istObjekt(ergebnis) ? ergebnis : {};
  if (e.ok === true)
    return {
      ok: true,
      tabelle: typeof e.tabelle === 'string' ? e.tabelle : null,
      ...alsAblageFormZahlen(e),
      signatur: typeof e.signatur === 'string' ? e.signatur : null,
      vorgang: e.vorgang == null ? null : String(e.vorgang),
    };
  const fehler = alsSchemaAntwort(e, wurzel);
  return {
    ok: false,
    code: fehler.code,
    // Der Feld-Name für den Satz der Abweisung (`ablageFormFeldReserviert`).
    feld: fehler.feld,
    dateien: fehler.dateien,
    datei: fehler.datei,
    konflikt: fehler.konflikt,
    // Bei veralteter Vorschau die neuen Zahlen und ihre Signatur.
    vorschau: istObjekt(e.vorschau)
      ? { ...alsAblageFormZahlen(e.vorschau), signatur: String(e.vorschau.signatur || '') }
      : null,
  };
}

module.exports = { registerDatabaseSchemaIpc, alsSchemaAntwort, alsAblageFormAntwort };
