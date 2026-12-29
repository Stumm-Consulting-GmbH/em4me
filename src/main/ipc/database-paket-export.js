// 4T-002769 (Epic 3E-000269, Entwurf A5, A8, A9, A11): Ausgeben einer
// Datenbank als Paket, die zwei Kanäle.
//
// Zuständigkeit in einem Satz: dem Dialog sagen, was zur Wahl steht, und die
// Wahl als Paket-Datei an den Ort schreiben, den der Anwender im
// Speichern-Dialog wählt. Was in das Paket geht und in welcher Gestalt, sagen
// `../database/paket-zusammenstellen.js` und `../database/paket-pruefung.js`;
// die Paket-Datei schreibt `../paket/paket-datei.js`. Zwei Kanäle:
//
//   database:paketWahl    Wahl-Liste samt Signatur über den gelesenen Stand
//   database:exportPaket  Prüfen, Speichern-Dialog, Kennung und Stand, Schreiben
//
// **Kein Pfad aus dem Anzeige-Prozess** (A8). Der Bereich ist der des
// sendenden Fensters, wie beim Ausgeben als CSV-Datei; vom Fenster kommen
// allein relative Pfade der Wahl, und jeder wird gegen die Liste geprüft, die
// der erste Kanal geliefert hat. Den Speichern-Dialog zeigt dieser Prozess.
//
// **Gelesen wird ohne Sperre der gespeicherte Stand**, aus der Sicht ohne
// Puffer. Die Signatur deckt die Texte aller Dateien der Datenbank und die
// Liste der weiteren Dokumente; hat sich zwischen beiden Kanälen etwas davon
// geändert, weist der zweite mit `standGeaendert` ab, und der Dialog lädt neu
// (Vorbild Einlesen einer CSV-Datei). Der Inhalt der weiteren Dokumente steht
// nicht in der Signatur: Gewählt hat der Ersteller die Datei, nicht ihren Text.
//
// **Reihenfolge beim Ausgeben** (A5): Speichern-Dialog samt Abweisung eines
// Ziels in einem geschützten Ordner (4T-002958), dann Kennung und Stand
// im Steckbrief des Erstellers, dann die Paket-Datei. Scheitert die Paket-Datei,
// bleibt eine Lücke im Stand; die umgekehrte Reihenfolge könnte zwei
// verschiedene Pakete mit demselben Stand erzeugen. Abbrechen im Dialog lässt
// alles unberührt. Kennung und Stand gehen punktgenau in den Steckbrief
// (`schreibePaketAngaben`) und über den Schreibweg, der ganz oder gar nicht
// wirkt, mit dem gelesenen Text als erwartetem Stand, wie beim Zähler der
// Datensatz-Nummern.
//
// **Änderungsbelege** (4T-002770, B1, B5): Der Kanal nimmt eine der drei
// Varianten der Beschreibungs-Datei an, stellt mit ihr zusammen und trägt sie
// in die Beschreibungs-Datei und den Bericht. Beim Weg mit ersetzten Namen
// nennt der Bericht allein die Zahl der ersetzten Personen und Rechner; die
// Zuordnung selbst verlässt diesen Prozess nie.
//
// Antworten tragen Codes, keine Sätze; den Text bildet die Oberfläche.
'use strict';

const fsp = require('node:fs/promises');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');

const {
  PAKET_ROLLEN,
  BELEG_VARIANTEN,
  sammleDatenbank,
  stellePaketZusammen,
} = require('../database/paket-zusammenstellen.js');
const { pruefePaketInhalt } = require('../database/paket-pruefung.js');
const { relativerPfad } = require('../database/tabellen-dateien.js');
const { schreibePaketDatei } = require('../paket/paket-datei.js');
const { inDerReihe, ersetzeVerglichen } = require('../documents/schreib-reihe.js');
const { PAKET_ENDUNG, AENDERUNGSBELEGE } = require('../../shared/paket/paket-beschreibung.js');
const { paketEndungen } = require('../../shared/database/paket-positivliste.js');
const { schreibePaketAngaben } = require('../../shared/database/paket-steckbrief.js');
const {
  steckbriefAngaben,
  dateinamenTeil,
  naechsteAngaben,
} = require('../database/paket-ausgabe-angaben.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { weiseGeschuetztesZielAb } = require('./protected-dialog-target.js');

// Die Kennungen der Abweisungen. Kennungen und keine Sätze: Den Text bildet
// die Oberfläche in ihrer Sprache.
const PAKET_AUSGABE_CODES = Object.freeze({
  unavailable: 'unavailable',
  keineDatenbank: 'keineDatenbank',
  mehrereSteckbriefe: 'mehrereSteckbriefe',
  lesenFehlgeschlagen: 'lesenFehlgeschlagen',
  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117):
  // eine Datei, die nur dem Namen nach zu einer Tabelle gehört, mit `datei`.
  teilPasstNicht: 'teilPasstNicht',
  // 4T-003494: Einer Tabelle der Datenbank fehlt eine Datei, mit `datei`.
  teilFehlt: 'teilFehlt',
  standGeaendert: 'standGeaendert',
  steckbriefUngespeichert: 'steckbriefUngespeichert',
  wahlUnbekannt: 'wahlUnbekannt',
  zusammenstellenAbgewiesen: 'zusammenstellenAbgewiesen',
  grenzen: 'grenzen',
  bestaetigungNoetig: 'bestaetigungNoetig',
  abgebrochen: 'abgebrochen',
  kennungNichtSchreibbar: 'kennungNichtSchreibbar',
  schreibenFehlgeschlagen: 'schreibenFehlgeschlagen',
  // 4T-002770 (B1, B4, B5): Änderungsbelege ohne eine Tabelle mit Daten (S4)
  // und die drei Abweisungen des Wegs mit ersetzten Namen, je mit Pfad.
  belegeOhneDaten: 'belegeOhneDaten',
  belegBeschaedigt: 'belegBeschaedigt',
  nameAusserhalbDerZellen: 'nameAusserhalbDerZellen',
  belegSelbstpruefung: 'belegSelbstpruefung',
});

// 4T-002770: Die Codes des Bausteins der Platzhalter (`ersetzeNamen`) in der
// Sprache dieses Kanals. Eine Abweisung wegen der Form kann aus dem Kanal
// nicht entstehen und gilt als «nicht verfügbar».
const PLATZHALTER_ABWEISUNG = Object.freeze({
  belegBeschaedigt: PAKET_AUSGABE_CODES.belegBeschaedigt,
  nameAusserhalbDerZellen: PAKET_AUSGABE_CODES.nameAusserhalbDerZellen,
  selbstpruefung: PAKET_AUSGABE_CODES.belegSelbstpruefung,
});

// Codes des Zusammenstellens, die eine Wahl außerhalb der angebotenen Liste
// bedeuten.
const WAHL_CODES = new Set(['tabelleUnbekannt', 'weitererPfadUnbekannt', 'positivListe']);

function istText(wert) {
  return typeof wert === 'string' && wert !== '';
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function istTextListe(wert) {
  return Array.isArray(wert) && wert.every((t) => typeof t === 'string');
}

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

function vergleich(pfad) {
  return pathCompareKey(path.resolve(pfad));
}

// Ein Pfad für das Fenster: relativ zur Bereichs-Wurzel, nie absolut.
function fuerFenster(wurzel, pfad) {
  if (typeof pfad !== 'string' || pfad === '') return null;
  if (!path.isAbsolute(pfad)) return pfad;
  return relativerPfad(wurzel, pfad);
}

// Zeitpunkt in UTC, sekundengenau (Zeitstempel-Konvention des Projekts).
function zeitpunkt() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

// Die Abweisung des Zusammenstellens in der Sprache dieses Kanals, ohne
// absoluten Pfad.
function ausZusammenstellen(wurzel, ergebnis) {
  const pfad = fuerFenster(wurzel, ergebnis.pfad);
  if (ergebnis.code === 'mehrereSteckbriefe')
    return abgewiesen(PAKET_AUSGABE_CODES.mehrereSteckbriefe, {
      pfade: (ergebnis.pfade || []).map((p) => fuerFenster(wurzel, p)),
    });
  if (ergebnis.code === 'keinSteckbrief') return abgewiesen(PAKET_AUSGABE_CODES.keineDatenbank);
  if (ergebnis.code === 'keineSicht') return abgewiesen(PAKET_AUSGABE_CODES.unavailable);
  if (ergebnis.quelle === 'ersetzeNamen') {
    const code = PLATZHALTER_ABWEISUNG[ergebnis.code] || PAKET_AUSGABE_CODES.unavailable;
    return abgewiesen(code, { pfad });
  }
  if (ergebnis.code === 'teilPasstNicht' || ergebnis.code === 'teilFehlt')
    return abgewiesen(PAKET_AUSGABE_CODES[ergebnis.code], {
      pfad,
      datei: path.basename(ergebnis.pfad),
    });
  if (WAHL_CODES.has(ergebnis.code)) return abgewiesen(PAKET_AUSGABE_CODES.wahlUnbekannt, { pfad });
  return abgewiesen(PAKET_AUSGABE_CODES.zusammenstellenAbgewiesen, { grund: ergebnis.code, pfad });
}

/**
 * Registriert die Kanäle des Ausgebens als Paket.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhängigkeiten aus main.js.
 * @param {object} deps.app Electron-App (`getName`).
 * @param {object} deps.dialog Electron-Dialog, beim Aufruf gelesen.
 * @param {Function} deps.senderWindow Fenster einer Anfrage.
 * @param {Function} deps.areaRootForEvent Bereichs-Wurzel des sendenden Fensters.
 * @param {object} deps.backlinks Index-Fassade (Bedarfs-Aufbau, Sicht, Puffer).
 * @param {() => string} deps.fullVersion Versions-Angabe des Programms.
 * @param {() => boolean} [deps.datenbankAktiv] Tor der Erweiterung «database»;
 *   fehlt es, gilt die Erweiterung als aus.
 * @param {(win: object, key: string) => string} deps.tForWindow Text in der Sprache des Fensters.
 * @param {Function} [deps.resolveQueryTemplatesFolder] Vorlagen-Ordner des Fensters.
 * @param {Function} [deps.checkTarget] Prüfung der geschützten Ordner aus
 *   `channel-guard.js` für das Ziel des Speichern-Dialogs (4T-002958).
 *
 * Optional und nicht von der Verdrahtung geliefert: `deps.ersetzen` ersetzt den
 * Schreibweg des Steckbriefs (Vorgabe `ersetzeVerglichen`), für Prüffälle.
 */
function registerDatabasePaketExportIpc(handle, deps) {
  const { app, dialog, senderWindow, areaRootForEvent, backlinks, fullVersion } = deps;
  const { datenbankAktiv, tForWindow, resolveQueryTemplatesFolder, checkTarget } = deps;
  const ersetzen = typeof deps.ersetzen === 'function' ? deps.ersetzen : ersetzeVerglichen;
  const torOffen = () => typeof datenbankAktiv === 'function' && datenbankAktiv() === true;

  // Die Sicht des gespeicherten Stands, nach dem Anstoß des Index.
  function sichtFuer(event, wurzel) {
    backlinks.ensureIndexForDemand(null, `${event.sender.id}:database`, wurzel);
    const { sicht } = backlinks.datenbankSicht(null, wurzel, { ohnePuffer: true }) || {};
    return sicht || null;
  }

  async function liesText(pfad) {
    try {
      return await fsp.readFile(pfad, 'utf8');
    } catch {
      return null;
    }
  }

  // Der gelesene Stand: die Sammlung, die Texte von Steckbrief, Masken und
  // Abfrage-Dateien und die Signatur darüber.
  async function leseStand(wurzel, sicht) {
    const db = await sammleDatenbank({ fsp, wurzel, sicht });
    if (!db.ok) return { fehler: ausZusammenstellen(wurzel, db) };
    const texte = new Map();
    for (const ort of [db.steckbrief, ...db.masken, ...db.abfragen]) {
      const text = await liesText(ort.pfad);
      if (text === null)
        return {
          fehler: abgewiesen(PAKET_AUSGABE_CODES.lesenFehlgeschlagen, { pfad: ort.relativ }),
        };
      texte.set(ort.relativ, text);
    }
    const mitText = (orte) => orte.map((o) => [o.relativ, texte.get(o.relativ)]);
    const signatur = crypto
      .createHash('sha256')
      .update(
        JSON.stringify([
          [db.steckbrief.relativ, texte.get(db.steckbrief.relativ)],
          db.tabellen.map((t) => [
            t.kopf.relativ,
            t.form,
            [t.kopf, ...t.segmente, ...t.karteikarten].map((d) => [d.relativ, d.text]),
          ]),
          mitText(db.masken),
          mitText(db.abfragen),
          db.weitere.map((w) => [w.relativ, w.rolle]),
        ]),
      )
      .digest('hex');
    return { db, steckbriefText: texte.get(db.steckbrief.relativ), signatur };
  }

  // Alle Dateien, die in das Paket gingen oder zur Wahl stehen.
  function alleOrte(db) {
    return [
      db.steckbrief,
      ...db.tabellen.flatMap((t) => [t.kopf, ...t.segmente, ...t.karteikarten]),
      ...db.masken,
      ...db.abfragen,
      ...db.weitere,
    ];
  }

  // Die Dateien darunter mit ungespeicherten Änderungen im Editor (Schritt 0,
  // Punkt 7); der Puffer eines geteilten Dokuments liegt unter seiner Kopf-Datei.
  // 4T-003066: Gezählt werden nur Stände mit dem Merkmal «ungespeichert»; die
  // Schicht (overlaysUnder) führt auch unverändert geöffnete Dokumente.
  function ungespeichert(wurzel, db) {
    const pfade = backlinks.ungespeichertePfadeUnter(wurzel);
    if (!Array.isArray(pfade) || pfade.length === 0) return [];
    const offen = new Set(pfade.map(vergleich));
    return alleOrte(db)
      .filter((o) => offen.has(vergleich(o.pfad)))
      .map((o) => o.relativ);
  }

  function steckbriefOffen(wurzel, db) {
    return ungespeichert(wurzel, db).includes(db.steckbrief.relativ);
  }

  // Gemeinsame Vorarbeit beider Kanäle: Bereich, Sicht, gelesener Stand.
  async function standDesFensters(event) {
    const wurzel = areaRootForEvent(event);
    if (!wurzel) return { fehler: abgewiesen(PAKET_AUSGABE_CODES.unavailable) };
    const sicht = sichtFuer(event, wurzel);
    if (!sicht) return { fehler: abgewiesen(PAKET_AUSGABE_CODES.unavailable) };
    const stand = await leseStand(wurzel, sicht);
    if (stand.fehler) return stand;
    return { wurzel, sicht, stand };
  }

  // Parameter keine. Antwort `{ ok: true, signatur, name, schemaVersion,
  // kennung?, naechsterStand, steckbrief, tabellen, masken, abfragen, weitere,
  // ungespeichert, steckbriefUngespeichert }` mit allen Pfaden relativ zur
  // Bereichs-Wurzel, oder `{ ok: false, code }`.
  handle('database:paketWahl', async (event, params) => {
    if (!torOffen()) return abgewiesen(PAKET_AUSGABE_CODES.unavailable);
    if (params !== undefined && params !== null && !istObjekt(params))
      return abgewiesen(PAKET_AUSGABE_CODES.unavailable);
    const lage = await standDesFensters(event);
    if (lage.fehler) return lage.fehler;
    const { wurzel, stand } = lage;
    const { db, steckbriefText, signatur } = stand;
    const { name, schemaVersion } = steckbriefAngaben(steckbriefText, db.steckbrief.relativ);
    const { vorhandeneKennung, revision } = naechsteAngaben(steckbriefText);
    const offen = ungespeichert(wurzel, db);
    return {
      ok: true,
      signatur,
      name,
      schemaVersion,
      ...(vorhandeneKennung ? { kennung: vorhandeneKennung } : {}),
      naechsterStand: revision,
      steckbrief: db.steckbrief.relativ,
      tabellen: db.tabellen.map((t) => ({
        name: t.name,
        pfad: t.kopf.relativ,
        datensaetze: t.datensaetze,
        form: t.form,
      })),
      masken: db.masken.map((o) => o.relativ),
      abfragen: db.abfragen.map((o) => o.relativ),
      weitere: db.weitere.map((w) => ({ pfad: w.relativ, art: w.rolle })),
      ungespeichert: offen,
      steckbriefUngespeichert: offen.includes(db.steckbrief.relativ),
    };
  });

  // Kennung und Stand in den Steckbrief des Erstellers (Schritt 7). Unmittelbar
  // vorher frisch gelesen und gegen den Text der Signatur gehalten.
  // W22 der Tafel der Schreibwege: Lesen, Vergleichen und Ersetzen stehen im
  // Platz des Steckbriefs in der Reihe je Datei (schreib-reihe.js).
  function schreibeKennungUndStand(wurzel, stand) {
    const pfad = stand.db.steckbrief.pfad;
    return inDerReihe(pfad, () => schreibeKennungImPlatz(wurzel, stand, pfad));
  }

  async function schreibeKennungImPlatz(wurzel, stand, pfad) {
    const jetzt = await liesText(pfad);
    if (jetzt === null) return { fehler: abgewiesen(PAKET_AUSGABE_CODES.lesenFehlgeschlagen) };
    if (jetzt !== stand.steckbriefText)
      return { fehler: abgewiesen(PAKET_AUSGABE_CODES.standGeaendert) };
    if (steckbriefOffen(wurzel, stand.db))
      return { fehler: abgewiesen(PAKET_AUSGABE_CODES.steckbriefUngespeichert) };
    const { vorhandeneKennung, revision } = naechsteAngaben(jetzt);
    const kennung = vorhandeneKennung || crypto.randomUUID();
    const neu = schreibePaketAngaben(jetzt, { id: kennung, revision });
    if (!neu.ok)
      return {
        fehler: abgewiesen(PAKET_AUSGABE_CODES.kennungNichtSchreibbar, { grund: neu.code }),
      };
    const ersetzt = await ersetzen(pfad, neu.text, { erwartet: jetzt });
    if (!ersetzt || ersetzt.ok !== true) {
      if (ersetzt && ersetzt.reason === 'conflict')
        return { fehler: abgewiesen(PAKET_AUSGABE_CODES.standGeaendert) };
      const grund = (ersetzt && (ersetzt.code || ersetzt.reason)) || null;
      return { fehler: abgewiesen(PAKET_AUSGABE_CODES.kennungNichtSchreibbar, { grund }) };
    }
    return { kennung, revision };
  }

  // Parameter `{ tabellenMitDaten, weitere, aenderungsbelege, signatur,
  // bestaetigt }` mit relativen Pfaden aus der Wahl-Liste. Antwort
  // `{ ok: true, bericht }`, `{ ok: false, code: 'abgebrochen' }`,
  // `{ ok: false, code: 'bestaetigungNoetig', pruefung }` oder eine andere
  // Abweisung aus PAKET_AUSGABE_CODES.
  handle('database:exportPaket', async (event, params) => {
    // 1. Tor und Form.
    if (!torOffen()) return abgewiesen(PAKET_AUSGABE_CODES.unavailable);
    if (!istObjekt(params) || !istText(params.signatur))
      return abgewiesen(PAKET_AUSGABE_CODES.unavailable);
    const { tabellenMitDaten, weitere, aenderungsbelege, bestaetigt } = params;
    if (!istTextListe(tabellenMitDaten) || !istTextListe(weitere))
      return abgewiesen(PAKET_AUSGABE_CODES.unavailable);
    if (!AENDERUNGSBELEGE.includes(aenderungsbelege) || typeof bestaetigt !== 'boolean')
      return abgewiesen(PAKET_AUSGABE_CODES.unavailable);
    // 4T-002770 (S4): Änderungsbelege reisen nur mit Tabellen, deren Daten mitreisen.
    const belegeReisenMit = aenderungsbelege !== BELEG_VARIANTEN.ohne;
    if (belegeReisenMit && tabellenMitDaten.length === 0)
      return abgewiesen(PAKET_AUSGABE_CODES.belegeOhneDaten);

    // 2. Signatur gegen den jetzigen Stand.
    const lage = await standDesFensters(event);
    if (lage.fehler) return lage.fehler;
    const { wurzel, sicht, stand } = lage;
    if (stand.signatur !== params.signatur) return abgewiesen(PAKET_AUSGABE_CODES.standGeaendert);

    // 3. Ein ungespeicherter Steckbrief hält an.
    if (steckbriefOffen(wurzel, stand.db))
      return abgewiesen(PAKET_AUSGABE_CODES.steckbriefUngespeichert);

    // 4. Zusammenstellen; jeder gewählte Pfad gegen die Liste.
    const inhalt = await stellePaketZusammen({
      fsp,
      wurzel,
      sicht,
      tabellenMitDaten,
      weitere,
      aenderungsbelege,
    });
    if (!inhalt.ok) return ausZusammenstellen(wurzel, inhalt);

    // 5. Prüfung: Grenzen halten an, Befunde verlangen die Bestätigung.
    const vorlagenOrdner =
      typeof resolveQueryTemplatesFolder === 'function'
        ? await resolveQueryTemplatesFolder(senderWindow(event))
        : null;
    const pruefung = await pruefePaketInhalt({
      wurzel,
      dateien: inhalt.dateien,
      tabellenMitDaten,
      vorlagenOrdner,
      belegeReisenMit,
    });
    if (!pruefung.ok && pruefung.code === 'grenzen')
      return abgewiesen(PAKET_AUSGABE_CODES.grenzen, {
        grund: pruefung.grund,
        einzelheit: pruefung.einzelheit,
      });
    if (!pruefung.ok) return abgewiesen(PAKET_AUSGABE_CODES.unavailable);
    if (pruefung.befundeGesamt > 0 && !bestaetigt) {
      const { regelwidrig, befundeGesamt, tabellen, uebrige } = pruefung;
      return abgewiesen(PAKET_AUSGABE_CODES.bestaetigungNoetig, {
        pruefung: { regelwidrig, befundeGesamt, tabellen, uebrige },
      });
    }

    // 6. Speichern-Dialog im Haupt-Prozess.
    const owner = senderWindow(event);
    const t = (key) => tForWindow(owner, key);
    const { name, schemaVersion } = steckbriefAngaben(
      stand.steckbriefText,
      stand.db.steckbrief.relativ,
    );
    const { revision: vorgabeStand } = naechsteAngaben(stand.steckbriefText);
    // Vorgabe-Name `<Name der Datenbank>-<nächster Stand><Endung>` im Ordner
    // oberhalb der Bereichs-Wurzel; ohne brauchbaren Namen der des Bereichs.
    const basis = dateinamenTeil(name) || dateinamenTeil(path.basename(wurzel));
    const vorgabeName = `${basis ? `${basis}-` : ''}${vorgabeStand}${PAKET_ENDUNG}`;
    const vorschlagsOrdner = path.dirname(path.resolve(wurzel));
    let vorschlag = path.join(vorschlagsOrdner, vorgabeName);
    // 4T-002958: Ein Ziel in einem geschützten Ordner wird abgewiesen, bevor
    // Steckbrief oder Paket-Datei geschrieben werden; danach öffnet der Dialog
    // erneut (Review-Befund Z3 vom 2026-11-22, Z2 vom 2026-11-28): im Ordner
    // des ersten Vorschlags, solange er nicht selbst abgewiesen wurde, sonst
    // im Benutzerordner. Wird der Benutzerordner abgewiesen, bleibt er der
    // Vorschlag; einen weiteren Ausweich-Ordner gibt es nicht.
    const abgewieseneOrdner = new Set();
    let ziel = null;
    while (ziel === null) {
      const auswahl = await dialog.showSaveDialog(owner || undefined, {
        title: t('database.paketExport.title'),
        defaultPath: vorschlag,
        filters: [
          { name: t('database.paketExport.filterPaket'), extensions: [PAKET_ENDUNG.slice(1)] },
          { name: t('dialog.filterAll'), extensions: ['*'] },
        ],
      });
      if (!auswahl || auswahl.canceled || !istText(auswahl.filePath))
        return abgewiesen(PAKET_AUSGABE_CODES.abgebrochen);
      const gewaehlt = path.resolve(auswahl.filePath);
      const abweisung = await weiseGeschuetztesZielAb({
        checkTarget,
        dialog,
        owner,
        tForWindow,
        kanal: 'database:exportPaket',
        ziel: gewaehlt,
        umfang: 'write',
      });
      if (!abweisung) ziel = gewaehlt;
      else {
        abgewieseneOrdner.add(vergleich(path.dirname(gewaehlt)));
        const ordner = abgewieseneOrdner.has(vergleich(vorschlagsOrdner))
          ? os.homedir()
          : vorschlagsOrdner;
        vorschlag = path.join(ordner, path.basename(gewaehlt));
      }
    }

    // 7. Kennung und Stand im Steckbrief des Erstellers.
    const angaben = await schreibeKennungUndStand(wurzel, stand);
    if (angaben.fehler) return angaben.fehler;
    const { kennung, revision } = angaben;

    // 8. Dieselbe Kennung und derselbe Stand im Steckbrief des Pakets.
    const dateien = [];
    for (const datei of inhalt.dateien) {
      let { text } = datei;
      if (datei.rolle === PAKET_ROLLEN.steckbrief) {
        const mit = schreibePaketAngaben(text, { id: kennung, revision });
        if (!mit.ok)
          return abgewiesen(PAKET_AUSGABE_CODES.schreibenFehlgeschlagen, {
            grund: mit.code,
            kennung,
            stand: revision,
          });
        text = mit.text;
      }
      const daten = typeof text === 'string' ? Buffer.from(text, 'utf8') : datei.bytes;
      dateien.push({ pfad: datei.pfad, daten });
    }
    const tabellenNamen = stand.db.tabellen
      .filter((tabelle) =>
        tabellenMitDaten.some(
          (w) => vergleich(path.resolve(wurzel, w)) === vergleich(tabelle.kopf.pfad),
        ),
      )
      .map((tabelle) => tabelle.name);

    // 9. Die Paket-Datei; der Speichern-Dialog hat beim Überschreiben gefragt.
    const geschrieben = await schreibePaketDatei(
      ziel,
      {
        angaben: {
          id: kennung,
          revision,
          name,
          version: schemaVersion,
          created: zeitpunkt(),
          program: { name: app.getName(), version: fullVersion() },
          data: { tables: tabellenNamen },
          changeRecords: aenderungsbelege,
        },
        dateien,
      },
      { erlaubteEndungen: [...paketEndungen({ belegeReisenMit })], ueberschreiben: true },
    );
    if (!geschrieben.ok)
      return abgewiesen(PAKET_AUSGABE_CODES.schreibenFehlgeschlagen, {
        grund: geschrieben.grund,
        kennung,
        stand: revision,
      });

    // 10. Bericht (A9).
    const z = inhalt.zaehlung;
    return {
      ok: true,
      bericht: {
        pfad: ziel,
        datei: path.basename(ziel),
        kennung,
        stand: revision,
        tabellenMitDaten: z.tabellenMitDaten,
        tabellenOhneDaten: z.tabellenOhneDaten,
        datensaetze: z.datensaetze,
        weitereDokumente: z.weitereDokumente,
        bilder: z.bilder,
        aenderungsbelege,
        // 4T-002770 (B4): von der Zuordnung allein ihre Zahlen, nie ein Name.
        ...(inhalt.platzhalter
          ? {
              ersetztePersonen: inhalt.platzhalter.personen,
              ersetzteRechner: inhalt.platzhalter.rechner,
            }
          : {}),
        zuordnungNichtEnthalten: true,
      },
    };
  });
}

module.exports = {
  registerDatabasePaketExportIpc,
  PAKET_AUSGABE_CODES,
  dateinamenTeil,
};
