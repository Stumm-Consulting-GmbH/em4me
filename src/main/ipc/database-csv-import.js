// 4T-002635 (Epic 3E-000268, Story 4S-001208, S3 bis S6): Einlesen einer
// CSV-Datei in eine Tabelle der Datenbank, die Kanäle.
//
// Zuständigkeit in einem Satz: die Datei im Haupt-Prozess wählen und lesen, den
// gelesenen Inhalt unter einer Vorgangs-Kennung halten und über ihn Vorschau,
// Anwenden und die Datei der abgewiesenen Zeilen bedienen. Die Fach-Logik
// (Zuordnung, Anweisungen, Runden der Abweisung, Plan und Signatur) liegt in
// `../database/csv-import-plan.js`. Fünf Kanäle:
//
//   database:csvImportOpen          Prüfen, Öffnen-Dialog, Lesen, Vorgang anlegen
//   database:csvImportPlan          Vorschau zu Vorgang, Trennzeichen und Angaben
//   database:csvImportApply         Anwenden des gezeigten Plans in EINEM Auftrag
//   database:csvImportSaveRejected  Speichern-Dialog und Datei der abgewiesenen Zeilen
//   database:csvImportClose         Vorgang freigeben
//
// **Kein Pfad aus dem Anzeige-Prozess (S3).** Beide Dialoge zeigt dieser
// Prozess; der Anzeige-Prozess bekommt die Vorgangs-Kennung und den Dateinamen,
// nie einen Pfad und nie die Werte der Zeilen.
//
// **Vorgänge** sind an das anfragende Fenster und die Tabelle gebunden, nicht
// erratbar (zufällige Kennung), je Fenster begrenzt (der älteste fällt heraus)
// und werden mit dem Fenster freigegeben. Eine unbekannte, fremde oder
// freigegebene Kennung bekommt die eigene Abweisung `csvVorgangUnbekannt`.
//
// **Geprüft wird selbst und fail-closed** wie beim Ausgeben: Form, Tor,
// Bereich, Tabelle; danach Feld `db-record` (S13), Erlaubnis «anlegen» (S5) und
// ungespeicherte Änderungen (S6), beides vor dem Öffnen-Dialog. Die Erlaubnis
// beantwortet die Schreib-Schnittstelle selbst (`pruefeAnlegen`), dieselbe
// Prüfung wie beim Eröffnen einer Neuanlage.
'use strict';

const fsp = require('node:fs/promises');
const crypto = require('node:crypto');
const path = require('node:path');
const { findeZielTabelle } = require('../database/datensatz-liste.js');
const { leseTabellenBestand } = require('../database/record-auftrag-bestand.js');
const { teilFehltLage } = require('../database/record-auftrag-teile.js');
const { tabelleZulaessig } = require('./database.js');
// 4T-002688 (Teil B, Punkt 4): unmittelbar aus dem Baustein der Region, nicht
// über das Modul des Ausgebens.
const { dezimalzeichenFuerRegion } = require('../csv-default-delimiter.js');
const { LAGEN } = require('../database/record-auftrag-pruefung.js');
const { tabellenName } = require('../../shared/database/auftrag-text.js');
const { readCsvFile, writeCsvFile, CSV_FILE_ERRORS } = require('../csv-file.js');
const { weiseGeschuetztesZielAb } = require('./protected-dialog-target.js');
const { detectDelimiter, CSV_DELIMITERS } = require('../../shared/csv/csv-reader.js');
const {
  angabenZulaessig,
  hatKennungsFeld,
  bildePlan,
  planSicht,
  abgewieseneAlsCsv,
} = require('../database/csv-import-plan.js');
const { leseEinleseVorgaben } = require('../database/csv-import-kennungen.js');
const { istKarteiForm } = require('../../shared/database/table-definition.js');

// So viele Vorgänge hält ein Fenster gleichzeitig; der älteste fällt heraus.
const VORGAENGE_JE_FENSTER = 3;

// Die Kennungen der Abweisungen. Kennungen und keine Sätze: Den Text bildet
// die Oberfläche in ihrer Sprache.
const CSV_EINLESEN_CODES = Object.freeze({
  unavailable: 'unavailable',
  vorgangUnbekannt: 'csvVorgangUnbekannt',
  kennungsSpalteBelegt: 'csvKennungsSpalteBelegt',
  nichtErlaubt: 'csvNichtErlaubt',
  ungespeichert: 'csvUngespeichert',
  lesenFehlgeschlagen: 'csvLesenFehlgeschlagen',
  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117):
  // eine Datei, die nur dem Namen nach zur Tabelle gehört, mit `datei`.
  teilPasstNicht: 'csvTeilPasstNicht',
  // 4T-003494: Der geteilten Tabelle fehlt eine Datei, mit `datei`.
  teilFehlt: 'csvTeilFehlt',
  dateiUnlesbar: 'csvDateiUnlesbar',
  dateiZuGross: 'csvDateiZuGross',
  standGeaendert: 'csvStandGeaendert',
  nichtEinlesbar: 'csvNichtEinlesbar',
  nichtSchreibbar: 'csvNichtSchreibbar',
  // 4T-002675: Anwenden ohne die nötige Wahl der Zahlen-Schreibweise.
  zahlSchreibweiseFehlt: 'csvZahlSchreibweiseFehlt',
  // 4T-002688: Der Auftrag ist nach der Marke des Absichts-Protokolls
  // gescheitert; der Vorgang nimmt kein weiteres Anwenden an.
  schreibenBegonnen: 'csvSchreibenBegonnen',
  // 4T-002688: Der Auftrag ist vor dem Schreiben aus einem Grund gescheitert,
  // der nicht am Inhalt liegt; die Antwort nennt die Lage (`lage`) und die
  // Angaben ihres Textes (`tabelle`, `tabellen`).
  auftragGescheitert: 'csvAuftragGescheitert',
});

// 4T-002688 (Teil B): Die Lage der Schreib-Schnittstelle, nach der das Schreiben
// DIESES Auftrags begonnen hat. Der Wiederanlauf stellt ihn vorwärts fertig; ein
// zweites Anwenden legte dann jede Zeile ohne mitgebrachte Kennung ein zweites
// Mal an.
const LAGEN_SCHREIBEN_BEGONNEN = new Set([LAGEN.teilweiseGeschrieben]);

// Die Lagen, an denen ein Auftrag vor der Marke scheitert, ohne dass sein
// Inhalt der Grund ist: Nichts ist geschrieben, und der neue Plan sähe aus wie
// der alte. Die Antwort nennt die Lage statt «Stand geändert»; jede übrige
// Abweisung liegt am Inhalt oder am Stand und bekommt den neuen Plan.
//
// `auftragHaengt` gehört hierher: Die Lage meldet einen FRÜHEREN Auftrag, den
// der Wiederanlauf gerade nicht fertigstellen konnte, und weist den eigenen ab,
// bevor er eine Sperre nimmt. Der eigene Auftrag dieses Vorgangs kann es nicht
// sein, weil der Vorgang nach `auftragTeilweiseGeschrieben` gesperrt ist.
const LAGEN_VOR_DEM_SCHREIBEN = new Set([
  LAGEN.haengt,
  LAGEN.gesperrt,
  LAGEN.vorgangFehlt,
  LAGEN.lesenFehlgeschlagen,
  LAGEN.teilPasstNicht,
  LAGEN.teilFehlt,
  LAGEN.schreibenFehlgeschlagen,
  LAGEN.belegFehlgeschlagen,
  LAGEN.unerwartet,
]);

function istText(wert) {
  return typeof wert === 'string' && wert !== '';
}

// 4T-002688: Die Angaben, die der Text einer Lage braucht, als Namen und nie als
// Pfade: `tabelle` (die Tabelle des Vorgangs) und, bei `auftragHaengt`,
// `tabellen` (die Tabellen der hängenden früheren Aufträge, ohne Doppel), bei
// `auftragTeilPasstNicht` und `auftragTeilFehlt` `datei`, dort ein Name ohne
// Ordner.
function angabenDerLage(ergebnis, v) {
  const tabellen = [];
  for (const lage of Array.isArray(ergebnis.lagen) ? ergebnis.lagen : []) {
    if (!lage || !Array.isArray(lage.tabellen)) continue;
    for (const t of lage.tabellen) {
      const name = tabellenName(t);
      if (name !== null && !tabellen.includes(name)) tabellen.push(name);
    }
  }
  const teil = (ergebnis.lagen || []).find(
    (lage) => lage && (lage.code === LAGEN.teilPasstNicht || lage.code === LAGEN.teilFehlt),
  );
  return {
    tabelle: tabellenName(v.tabelle),
    ...(tabellen.length > 0 ? { tabellen } : {}),
    ...(teil ? { datei: teil.datei } : {}),
  };
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

/**
 * Registriert die Kanäle des Einlesens.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhängigkeiten aus main.js.
 * @param {object} deps.dialog Electron-Dialog, beim Aufruf gelesen.
 * @param {Function} deps.senderWindow Fenster einer Anfrage.
 * @param {Function} deps.areaRootForEvent Bereichs-Wurzel des sendenden Fensters.
 * @param {object} deps.backlinks Index-Fassade (Bedarfs-Aufbau, Sicht, Puffer).
 * @param {Function} deps.isMarkdownPath Prüfer der Markdown-Endung.
 * @param {{pruefeAuftrag: Function, fuehreAuftragAus: Function, pruefeAnlegen: Function}}
 *   deps.schreibSchnittstelle Die eine Schreib-Schnittstelle des Prozesses aus der Verdrahtung.
 * @param {number} deps.MAX_EMBED_BYTES Größen-Grenze der Datei.
 * @param {() => boolean} [deps.datenbankAktiv] Tor der Erweiterung «database»;
 *   fehlt es, gilt die Erweiterung als aus.
 * @param {(win: object, key: string) => string} deps.tForWindow Text in der Sprache des Fensters.
 * @param {object} [deps.app] Electron-App (`getSystemLocale`) für das
 *   Dezimalzeichen der Region (4T-002636).
 *
 * Optional und nicht von der Verdrahtung geliefert: `deps.leseDezimalzeichen`
 * (`() => string|null`) ersetzt das Dezimalzeichen der Region, für Prüffälle.
 */
function registerDatabaseCsvImportIpc(handle, deps) {
  const { app, dialog, senderWindow, areaRootForEvent, backlinks, isMarkdownPath } = deps;
  const { datenbankAktiv, tForWindow, schreibSchnittstelle, MAX_EMBED_BYTES, checkTarget } = deps;
  const torOffen = () => typeof datenbankAktiv === 'function' && datenbankAktiv() === true;

  // Das Dezimalzeichen der Region, dieselbe Auskunft wie beim Ausgeben; ein
  // Prüffall schiebt sie ein. Bewusst ohne Destrukturierung wie dort.
  const dezimalzeichen =
    typeof deps.leseDezimalzeichen === 'function'
      ? deps.leseDezimalzeichen
      : () =>
          dezimalzeichenFuerRegion(
            app && typeof app.getSystemLocale === 'function' ? app.getSystemLocale() : null,
          );

  // Kennung → Vorgang; je Fenster die Kennungen in der Reihenfolge der Anlage.
  const vorgaenge = new Map();
  const jeFenster = new Map();
  const beobachtet = new Set();

  function loeseVorgang(kennung) {
    const v = vorgaenge.get(kennung);
    if (!v) return;
    vorgaenge.delete(kennung);
    const liste = jeFenster.get(v.fenster) || [];
    jeFenster.set(
      v.fenster,
      liste.filter((k) => k !== kennung),
    );
  }

  function gibFensterFrei(fenster) {
    for (const kennung of jeFenster.get(fenster) || []) vorgaenge.delete(kennung);
    jeFenster.delete(fenster);
    beobachtet.delete(fenster);
  }

  function legeAn(event, vorgang) {
    const fenster = event.sender.id;
    const kennung = crypto.randomUUID();
    vorgaenge.set(kennung, { ...vorgang, fenster });
    const liste = jeFenster.get(fenster) || [];
    liste.push(kennung);
    while (liste.length > VORGAENGE_JE_FENSTER) vorgaenge.delete(liste.shift());
    jeFenster.set(fenster, liste);
    // Ein geschlossenes Fenster gibt seine Vorgänge frei.
    if (!beobachtet.has(fenster) && typeof event.sender.once === 'function') {
      beobachtet.add(fenster);
      event.sender.once('destroyed', () => gibFensterFrei(fenster));
    }
    return kennung;
  }

  // Der eigene Vorgang dieses Fensters im selben Bereich, oder null.
  function eigenerVorgang(event, kennung) {
    if (!istText(kennung)) return null;
    const v = vorgaenge.get(kennung);
    if (!v || v.fenster !== event.sender.id) return null;
    if (areaRootForEvent(event) !== v.wurzel) return null;
    return v;
  }

  const texte = (event) => {
    const owner = senderWindow(event);
    return (key) => tForWindow(owner, key);
  };

  // Die Tabelle aus Name oder Pfad, aufgelöst und geprüft wie beim Ausgeben.
  function loeseZiel(event, tabelle) {
    const wurzel = areaRootForEvent(event);
    if (!wurzel) return null;
    backlinks.ensureIndexForDemand(null, `${event.sender.id}:database`, wurzel);
    const { sicht } = backlinks.datenbankSicht(null, wurzel) || {};
    if (!sicht) return null;
    const ziel = findeZielTabelle({ wurzel, sicht, tabelle });
    if (ziel === null || !tabelleZulaessig(wurzel, ziel, isMarkdownPath)) return null;
    return { wurzel, ziel, tabelle: path.relative(wurzel, ziel) };
  }

  // Bestand frisch lesen und die Bedingungen vor jedem Plan prüfen (S13, S6).
  async function leseUndPruefe(ort) {
    const bestand = await leseTabellenBestand(fsp, ort.ziel, ort.tabelle);
    if (!bestand.ok && bestand.lage.code === LAGEN.teilPasstNicht) {
      const { datei } = bestand.lage;
      return { fehler: abgewiesen(CSV_EINLESEN_CODES.teilPasstNicht, { datei }) };
    }
    if (!bestand.ok) return { fehler: abgewiesen(CSV_EINLESEN_CODES.lesenFehlgeschlagen) };
    const unvollstaendig = teilFehltLage(bestand);
    if (unvollstaendig !== null) {
      const { datei } = unvollstaendig;
      return { fehler: abgewiesen(CSV_EINLESEN_CODES.teilFehlt, { datei }) };
    }
    if (hatKennungsFeld(bestand.fields))
      return { fehler: abgewiesen(CSV_EINLESEN_CODES.kennungsSpalteBelegt) };
    // 4T-003066: das Merkmal «ungespeichert», nicht das bloße Vorliegen eines Puffers.
    const ungespeichert = bestand.dateien
      .filter((d) => backlinks.hatUngespeichertenStand(d.pfad))
      .map((d) => path.basename(d.pfad));
    if (ungespeichert.length > 0)
      return { fehler: abgewiesen(CSV_EINLESEN_CODES.ungespeichert, { dateien: ungespeichert }) };
    return { bestand };
  }

  // Die Erlaubnis «anlegen» (S5): die Antwort der Schreib-Schnittstelle selbst,
  // dieselbe wie beim Eröffnen einer Neuanlage; jede Abweisung dort ist ein Nein.
  async function anlegenErlaubt(ort) {
    return (await schreibSchnittstelle.pruefeAnlegen(ort.wurzel, ort.tabelle)) === null;
  }

  // 4T-002637: Vor jedem Plan frisch gelesen, ohne Sperre: Kennungen mit
  // Lösch-Beleg (nur mit Haken) und die Dateinamen im Ordner einer Kartei-Tabelle.
  // Unlesbar heißt: kein Plan, die Abweisung `csvLesenFehlgeschlagen`.
  async function plane(event, v, bestand, trennzeichen, angaben) {
    const gelesen = await leseEinleseVorgaben(bestand, angaben, istKarteiForm(bestand.definition));
    if (!gelesen.ok) return null;
    return bildePlan({
      vorgaben: gelesen.vorgaben,
      text: v.text,
      trennzeichen,
      bereichsWurzel: v.wurzel,
      tabelle: v.tabelle,
      definition: bestand.definition,
      felder: bestand.fields,
      angaben,
      // Dezimalkomma der Region ergibt `komma`, sonst `punkt` (4T-002636).
      regionSchreibweise: dezimalzeichen() === ',' ? 'komma' : 'punkt',
      pruefe: (wurzel, auftrag) => schreibSchnittstelle.pruefeAuftrag(wurzel, auftrag),
      t: texte(event),
    });
  }

  // Gemeinsame Vorarbeit von Plan und Anwenden: Form, Tor, Vorgang, Bestand.
  async function vorgangUndBestand(event, params) {
    if (!istObjekt(params) || !CSV_DELIMITERS.includes(params.trennzeichen))
      return { fehler: abgewiesen(CSV_EINLESEN_CODES.unavailable) };
    if (!angabenZulaessig(params.angaben))
      return { fehler: abgewiesen(CSV_EINLESEN_CODES.unavailable) };
    if (!torOffen()) return { fehler: abgewiesen(CSV_EINLESEN_CODES.unavailable) };
    const v = eigenerVorgang(event, params.vorgang);
    if (v === null || v.angewendet)
      return { fehler: abgewiesen(CSV_EINLESEN_CODES.vorgangUnbekannt) };
    // 4T-002688: Hat das Schreiben begonnen, gibt es für diesen Vorgang weder
    // Plan noch Anwenden mehr, vor jedem Lesen und vor jedem Auftrag.
    if (v.schreibenBegonnen) return { fehler: abgewiesen(CSV_EINLESEN_CODES.schreibenBegonnen) };
    backlinks.ensureIndexForDemand(null, `${event.sender.id}:database`, v.wurzel);
    const gelesen = await leseUndPruefe(v);
    if (gelesen.fehler) return gelesen;
    return { v, bestand: gelesen.bestand };
  }

  // Parameter `{ tabelle }`, Name oder Pfad. Antwort `{ ok: true, vorgang,
  // datei, trennzeichen }`, `{ ok: false, canceled: true }` oder
  // `{ ok: false, code }`, bei ungespeicherten Änderungen mit `dateien`.
  handle('database:csvImportOpen', async (event, params) => {
    if (!istObjekt(params) || !istText(params.tabelle))
      return abgewiesen(CSV_EINLESEN_CODES.unavailable);
    if (!torOffen()) return abgewiesen(CSV_EINLESEN_CODES.unavailable);
    const ort = loeseZiel(event, params.tabelle);
    if (ort === null) return abgewiesen(CSV_EINLESEN_CODES.unavailable);
    const gelesen = await leseUndPruefe(ort);
    if (gelesen.fehler && gelesen.fehler.code !== CSV_EINLESEN_CODES.ungespeichert)
      return gelesen.fehler;
    // Die Erlaubnis vor den ungespeicherten Änderungen: Ohne sie hilft auch
    // Speichern nicht weiter.
    if (!(await anlegenErlaubt(ort))) return abgewiesen(CSV_EINLESEN_CODES.nichtErlaubt);
    if (gelesen.fehler) return gelesen.fehler;

    const owner = senderWindow(event);
    const t = texte(event);
    const auswahl = await dialog.showOpenDialog(owner || undefined, {
      title: t('database.csvImport.title'),
      properties: ['openFile'],
      filters: [
        { name: t('database.csvExport.filterCsv'), extensions: ['csv', 'txt'] },
        { name: t('dialog.filterAll'), extensions: ['*'] },
      ],
    });
    const quelle =
      auswahl && !auswahl.canceled && Array.isArray(auswahl.filePaths) ? auswahl.filePaths[0] : '';
    if (!istText(quelle)) return { ok: false, canceled: true };
    const datei = await readCsvFile(quelle, { maxBytes: MAX_EMBED_BYTES });
    if (!datei.ok)
      return abgewiesen(
        datei.error === CSV_FILE_ERRORS.tooLarge
          ? CSV_EINLESEN_CODES.dateiZuGross
          : CSV_EINLESEN_CODES.dateiUnlesbar,
      );
    const trennzeichen = detectDelimiter(datei.text);
    const vorgang = legeAn(event, {
      ...ort,
      quelle,
      text: datei.text,
      plan: null,
      angewendet: false,
    });
    return { ok: true, vorgang, datei: path.basename(quelle), trennzeichen };
  });

  // Parameter `{ vorgang, trennzeichen, angaben }`. Antwort `{ ok: true, plan }`.
  handle('database:csvImportPlan', async (event, params) => {
    const vorarbeit = await vorgangUndBestand(event, params);
    if (vorarbeit.fehler) return vorarbeit.fehler;
    const { v, bestand } = vorarbeit;
    const plan = await plane(event, v, bestand, params.trennzeichen, params.angaben);
    if (plan === null) return abgewiesen(CSV_EINLESEN_CODES.lesenFehlgeschlagen);
    v.plan = plan;
    return { ok: true, plan: planSicht(v.plan) };
  });

  // Parameter `{ vorgang, trennzeichen, angaben, signatur }`. Antwort
  // `{ ok: true, bericht }`; weicht der neu gebildete Plan vom gezeigten ab oder
  // wird der Auftrag am Inhalt abgewiesen, ist nichts geschrieben, und die
  // Antwort `{ ok: false, code: 'csvStandGeaendert', plan }` trägt den neuen
  // Plan. Scheitert der Auftrag vor dem Schreiben aus einem anderen Grund, lautet
  // sie `{ ok: false, code: 'csvAuftragGescheitert', lage, tabelle, tabellen? }`
  // (`tabellen` bei einem hängenden früheren Auftrag), und ein
  // neuer Versuch ist möglich. Hat das Schreiben begonnen, lautet sie
  // `{ ok: false, code: 'csvSchreibenBegonnen' }` ohne Plan, und der Vorgang
  // nimmt kein weiteres Anwenden an (4T-002688).
  handle('database:csvImportApply', async (event, params) => {
    if (!istObjekt(params) || !istText(params.signatur))
      return abgewiesen(CSV_EINLESEN_CODES.unavailable);
    const vorarbeit = await vorgangUndBestand(event, params);
    if (vorarbeit.fehler) return vorarbeit.fehler;
    const { v, bestand } = vorarbeit;
    const neu = await plane(event, v, bestand, params.trennzeichen, params.angaben);
    if (neu === null) return abgewiesen(CSV_EINLESEN_CODES.lesenFehlgeschlagen);
    v.plan = neu;
    // 4T-002675: Verlangt die Datei die Wahl der Zahlen-Schreibweise, wird ohne
    // gültige Angabe abgewiesen, hier im Haupt-Prozess und vor jedem Schreiben.
    if (
      neu.zahlSchreibweise &&
      neu.zahlSchreibweise.wahlNoetig &&
      neu.zahlSchreibweise.wert === null
    )
      return abgewiesen(CSV_EINLESEN_CODES.zahlSchreibweiseFehlt, { plan: planSicht(neu) });
    if (neu.signatur !== params.signatur)
      return abgewiesen(CSV_EINLESEN_CODES.standGeaendert, { plan: planSicht(neu) });
    if (!neu.einlesbar)
      return abgewiesen(CSV_EINLESEN_CODES.nichtEinlesbar, { plan: planSicht(neu) });
    const ergebnis = await schreibSchnittstelle.fuehreAuftragAus(v.wurzel, {
      anweisungen: neu.angenommen.map((eintrag) => eintrag.anweisung),
    });
    if (!ergebnis || ergebnis.ok !== true) {
      const lage = ergebnis && typeof ergebnis.code === 'string' ? ergebnis.code : null;
      // 4T-002688: Das Schreiben hat begonnen; der Wiederanlauf stellt den
      // Auftrag fertig, und dieser Vorgang schreibt nie ein zweites Mal.
      if (LAGEN_SCHREIBEN_BEGONNEN.has(lage)) {
        v.schreibenBegonnen = true;
        return abgewiesen(CSV_EINLESEN_CODES.schreibenBegonnen);
      }
      // Vor dem Schreiben gescheitert, nicht am Inhalt: Nichts ist geschrieben,
      // und der Vorgang bleibt für einen neuen Versuch offen.
      if (LAGEN_VOR_DEM_SCHREIBEN.has(lage))
        return abgewiesen(CSV_EINLESEN_CODES.auftragGescheitert, {
          lage,
          ...angabenDerLage(ergebnis, v),
        });
      // Am Inhalt abgewiesen: Nichts ist geschrieben (der Auftrag wirkt ganz
      // oder gar nicht); der Stand hat sich geändert (S17).
      const nach = await plane(event, v, bestand, params.trennzeichen, params.angaben);
      if (nach === null) return abgewiesen(CSV_EINLESEN_CODES.lesenFehlgeschlagen);
      v.plan = nach;
      return abgewiesen(CSV_EINLESEN_CODES.standGeaendert, { plan: planSicht(nach) });
    }
    v.angewendet = true;
    return { ok: true, bericht: planSicht(neu) };
  });

  // Parameter `{ vorgang }`. Antwort `{ ok: true, datei, zeilen }`,
  // `{ ok: false, canceled: true }` oder `{ ok: false, code }`.
  handle('database:csvImportSaveRejected', async (event, params) => {
    if (!istObjekt(params)) return abgewiesen(CSV_EINLESEN_CODES.unavailable);
    if (!torOffen()) return abgewiesen(CSV_EINLESEN_CODES.unavailable);
    const v = eigenerVorgang(event, params.vorgang);
    if (v === null) return abgewiesen(CSV_EINLESEN_CODES.vorgangUnbekannt);
    if (!v.plan || v.plan.abgewiesen.length === 0)
      return abgewiesen(CSV_EINLESEN_CODES.unavailable);
    const owner = senderWindow(event);
    const t = texte(event);
    const name = path.basename(v.quelle).replace(/\.[^.]+$/, '');
    // 4T-002957 (Zug 3E-000406): Ein Ziel in einem geschützten Ordner wird
    // gemeldet und der Dialog erneut geöffnet, wie bei «Speichern unter» mit
    // Bereich: Der zweite Vorschlag liegt in der Bereichs-Wurzel, nie im
    // abgewiesenen Ordner (Review-Befund Z3 vom 2026-11-22).
    let defaultPath = path.join(
      path.dirname(v.quelle),
      `${name}-${t('database.csvImport.rejectedFile.suffix')}.csv`,
    );
    let dateiPfad = null;
    while (dateiPfad === null) {
      const auswahl = await dialog.showSaveDialog(owner || undefined, {
        title: t('database.csvImport.saveRejectedTitle'),
        defaultPath,
        filters: [
          { name: t('database.csvExport.filterCsv'), extensions: ['csv'] },
          { name: t('dialog.filterAll'), extensions: ['*'] },
        ],
      });
      if (!auswahl || auswahl.canceled || !istText(auswahl.filePath))
        return { ok: false, canceled: true };
      const gewaehlt = path.resolve(auswahl.filePath);
      const geschuetzt = await weiseGeschuetztesZielAb({
        checkTarget,
        dialog,
        owner,
        tForWindow,
        kanal: 'database:csvImportSaveRejected',
        ziel: gewaehlt,
        umfang: 'write',
      });
      if (geschuetzt) defaultPath = path.join(v.wurzel, path.basename(gewaehlt));
      else dateiPfad = gewaehlt;
    }
    const geschrieben = await writeCsvFile(dateiPfad, abgewieseneAlsCsv(v.plan, t));
    if (!geschrieben.ok) return abgewiesen(CSV_EINLESEN_CODES.nichtSchreibbar);
    return {
      ok: true,
      datei: path.basename(dateiPfad),
      zeilen: v.plan.abgewiesen.length,
    };
  });

  // Parameter `{ vorgang }`. Antwort `{ ok: true }`; eine unbekannte oder
  // fremde Kennung bekommt die eigene Abweisung.
  handle('database:csvImportClose', async (event, params) => {
    if (!istObjekt(params)) return abgewiesen(CSV_EINLESEN_CODES.unavailable);
    if (!torOffen()) return abgewiesen(CSV_EINLESEN_CODES.unavailable);
    const v = eigenerVorgang(event, params.vorgang);
    if (v === null) return abgewiesen(CSV_EINLESEN_CODES.vorgangUnbekannt);
    loeseVorgang(params.vorgang);
    return { ok: true };
  });
}

module.exports = {
  registerDatabaseCsvImportIpc,
  CSV_EINLESEN_CODES,
  VORGAENGE_JE_FENSTER,
};
