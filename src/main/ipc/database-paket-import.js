// 4T-002771 (Epic 3E-000269, Entwurf E3, E5, E7): Einlesen eines Pakets, die
// sechs Kanäle.
//
// Zuständigkeit in einem Satz: die Paket-Datei wählen lassen, dem Dialog die
// Vorschau geben, das Einlesen anwenden und die Handgriffe der Übersicht zu
// einer liegengebliebenen Marke ausführen. Was eingelesen wird und in welchen
// Schritten, sagt `../database/paket-einlesen.js`; die eine Instanz davon
// entsteht in `../app/wiring-paket.js`. Sechs Kanäle:
//
//   database:paketImportOpen       Datei-Wahl, Lesen, Vorschau; eröffnet einen Vorgang
//   database:paketImportApply      Anwenden mit der Signatur der Vorschau
//   database:paketImportClose      Vorgang des Dialogs freigeben
//   database:paketImportRueckweg   «Einlesen zurücknehmen» zu einer Marke
//   database:paketImportFortsetzen «Rollen des Pakets setzen» zu einer Marke
//   database:paketImportVerwerfen  «Hinweis entfernen»: die Marke allein
//
// **Kein Pfad aus dem Anzeige-Prozess**, wie beim Ausgeben als Paket. Den
// Öffnen-Dialog zeigt dieser Prozess, der Pfad der Paket-Datei bleibt im
// Vorgang, und das Fenster bekommt allein ihren Dateinamen. Der Bereich ist der
// des sendenden Fensters; der Vorgang gehört dem Fenster, das ihn eröffnet hat,
// und gilt nur im selben Bereich (Vorbild Einlesen einer CSV-Datei). Jeder
// Pfad einer Antwort ist relativ zur Bereichs-Wurzel.
//
// **Zwei Kennungen, zwei Namen.** `vorgang` ist die Kennung des Dialogs, eine
// Zufalls-Kennung dieses Prozesses wie beim CSV-Einlesen. `marke` ist die
// Vorgangs-Kennung, unter der eine Marke im Sperr-Ordner liegt, eine ganze Zahl
// aus der Übersicht.
//
// **Aktualisierung** (4T-002775, Epic 3E-000269, Entwurf E3): Antwortet die
// Planung des Einlesens, das Paket gehöre zu einer Datenbank, die im Bereich
// schon steht, wird derselbe Dialog zur Aktualisierung. Der Kanal liest dann
// die Lieferung aus der Datei (`../database/paket-lieferung.js`) und fragt die
// Vorschau der Aktualisierung; jede Antwort trägt `art` (`einlesen` oder
// `aktualisierung`), damit die Oberfläche den richtigen Dialog zeigt. Beim
// Anwenden wird die Lieferung erneut gelesen, damit eine inzwischen geänderte
// Datei über die Signatur auffällt. Fortsetzen und Verwerfen nehmen mit
// `art: 'daten'` die Marke des Datenschritts einer Aktualisierung.
//
// Antworten tragen Codes, keine Sätze; den Text bildet die Oberfläche.
'use strict';

const crypto = require('node:crypto');
const path = require('node:path');

const { EINLESE_CODES } = require('../database/paket-einlesen-plan.js');
const { relativerPfad } = require('../database/tabellen-dateien.js');
const { PAKET_ENDUNG } = require('../../shared/paket/paket-beschreibung.js');
const { liesLieferung: liesLieferungAusDatei } = require('../database/paket-lieferung.js');

/** Die Codes der Kanäle: die beiden eigenen und die des Einlesens. */
const PAKET_EINLESEN_CODES = Object.freeze({
  unavailable: 'unavailable',
  vorgangUnbekannt: 'vorgangUnbekannt',
  ...EINLESE_CODES,
});

/**
 * Die Arten eines Vorgangs und, für Fortsetzen und Verwerfen, die Art der Marke
 * des Datenschritts einer Aktualisierung (4T-002775).
 */
const ARTEN = Object.freeze({
  einlesen: 'einlesen',
  aktualisierung: 'aktualisierung',
  daten: 'daten',
});

/** Höchstzahl offener Vorgänge je Fenster; der älteste weicht. */
const VORGAENGE_JE_FENSTER = 3;

// Die Felder einer Antwort, die einen Pfad tragen können.
const PFAD_FELDER = new Set(['pfad', 'datei', 'tabelle', 'steckbrief']);

function istText(wert) {
  return typeof wert === 'string' && wert !== '';
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

// Ein Ergebnis ohne sein `ok`, als Vorschau oder Bericht einer Antwort.
function ohneOk(ergebnis) {
  const { ok: _ok, ...rest } = ergebnis;
  return rest;
}

// Name, Kennung und Stand des gelieferten Pakets für die Vorschau einer
// Aktualisierung, aus der Beschreibung der Lieferung.
function paketAngaben(lieferung) {
  const b = istObjekt(lieferung) && istObjekt(lieferung.beschreibung) ? lieferung.beschreibung : {};
  return {
    name: typeof b.name === 'string' ? b.name : null,
    kennung: typeof b.id === 'string' ? b.id : null,
    stand: Number.isSafeInteger(b.revision) ? b.revision : null,
  };
}

// Ein Pfad für das Fenster: relativ zur Wurzel; ein Pfad außerhalb des
// Bereichs nur mit seinem Namen.
function pfadFuerFenster(wurzel, pfad) {
  if (!path.isAbsolute(pfad)) return pfad;
  return relativerPfad(wurzel, pfad) || path.basename(pfad);
}

/**
 * Eine Antwort für das Fenster: jeder Pfad in einem Pfad-Feld relativ zur
 * Wurzel, auch in Listen und verschachtelten Angaben (Lagen der Schnittstelle).
 *
 * @param {string} wurzel Bereichs-Wurzel.
 * @param {*} wert Antwort des Einlesens.
 * @param {string|null} [feld] Name des Feldes, unter dem der Wert steht.
 * @returns {*}
 */
function fuerFenster(wurzel, wert, feld = null) {
  if (typeof wert === 'string')
    return feld !== null && PFAD_FELDER.has(feld) ? pfadFuerFenster(wurzel, wert) : wert;
  if (Array.isArray(wert)) return wert.map((x) => fuerFenster(wurzel, x, feld));
  if (!istObjekt(wert)) return wert;
  return Object.fromEntries(
    Object.entries(wert).map(([k, v]) => [k, fuerFenster(wurzel, v, k === 'dateien' ? 'pfad' : k)]),
  );
}

/**
 * Registriert die Kanäle des Einlesens eines Pakets.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhängigkeiten aus main.js.
 * @param {object} deps.dialog Electron-Dialog, beim Aufruf gelesen.
 * @param {Function} deps.senderWindow Fenster einer Anfrage.
 * @param {Function} deps.areaRootForEvent Bereichs-Wurzel des sendenden Fensters.
 * @param {object} deps.backlinks Index-Fassade (Bedarfs-Aufbau).
 * @param {object} deps.paketEinlesen **Pflicht.** Das Einlesen aus der Verdrahtung.
 * @param {object} deps.paketAktualisierung **Pflicht.** Die Aktualisierung eines
 *   eingelesenen Pakets aus der Verdrahtung (`vorschau`, `wende`).
 * @param {object} deps.paketDaten **Pflicht.** Der Datenschritt der Aktualisierung
 *   (`trageDatenNach`, `verwirfDaten`).
 * @param {Function} [deps.liesLieferung] Leser der Lieferung aus der Paket-Datei;
 *   Vorgabe `liesLieferung` aus `../database/paket-lieferung.js`.
 * @param {() => boolean} [deps.datenbankAktiv] Tor der Erweiterung «database»;
 *   fehlt es, gilt die Erweiterung als aus.
 * @param {(win: object, key: string) => string} deps.tForWindow Text in der Sprache des Fensters.
 * @param {Function} [deps.resolveQueryTemplatesFolder] Vorlagen-Ordner des Fensters.
 */
function registerDatabasePaketImportIpc(handle, deps) {
  const { dialog, senderWindow, areaRootForEvent, backlinks, paketEinlesen } = deps;
  const { datenbankAktiv, tForWindow, resolveQueryTemplatesFolder } = deps;
  // Ein geprüfter Vertrag, der laut bricht, vor der ersten Registrierung.
  if (!paketEinlesen || typeof paketEinlesen.wende !== 'function')
    throw new TypeError('registerDatabasePaketImportIpc: paketEinlesen ist Pflicht');
  const { paketAktualisierung, paketDaten } = deps;
  if (
    !paketAktualisierung ||
    typeof paketAktualisierung.vorschau !== 'function' ||
    typeof paketAktualisierung.wende !== 'function'
  )
    throw new TypeError('registerDatabasePaketImportIpc: paketAktualisierung ist Pflicht');
  if (
    !paketDaten ||
    typeof paketDaten.trageDatenNach !== 'function' ||
    typeof paketDaten.verwirfDaten !== 'function'
  )
    throw new TypeError('registerDatabasePaketImportIpc: paketDaten ist Pflicht');
  const liesLieferung =
    typeof deps.liesLieferung === 'function' ? deps.liesLieferung : liesLieferungAusDatei;
  const torOffen = () => typeof datenbankAktiv === 'function' && datenbankAktiv() === true;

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

  // Index bei Bedarf anstoßen; ob er bereit ist, prüft das Einlesen selbst.
  function stosseIndexAn(event, wurzel) {
    backlinks.ensureIndexForDemand(null, `${event.sender.id}:database`, wurzel);
  }

  async function vorlagenFuer(event) {
    return typeof resolveQueryTemplatesFolder === 'function'
      ? await resolveQueryTemplatesFolder(senderWindow(event))
      : null;
  }

  // Der Öffnen-Dialog der Paket-Datei; der gewählte Pfad oder '' bei Abbruch.
  async function waehlePaket(event) {
    const owner = senderWindow(event);
    const t = (key) => tForWindow(owner, key);
    const auswahl = await dialog.showOpenDialog(owner || undefined, {
      title: t('database.paketImport.title'),
      properties: ['openFile'],
      filters: [
        { name: t('database.paketExport.filterPaket'), extensions: [PAKET_ENDUNG.slice(1)] },
        { name: t('dialog.filterAll'), extensions: ['*'] },
      ],
    });
    return auswahl && !auswahl.canceled && Array.isArray(auswahl.filePaths)
      ? auswahl.filePaths[0]
      : '';
  }

  // Die Lieferung aus der Paket-Datei, oder eine Abweisung im Code-Schema des Einlesens.
  async function lieferungAus(wurzel, paketPfad, vorlagenOrdner) {
    const gelesen = await liesLieferung({ paketPfad, wurzel, vorlagenOrdner });
    return gelesen || abgewiesen(PAKET_EINLESEN_CODES.unavailable);
  }

  // 4T-002775 (E3): Öffnen als Aktualisierung; Vorgang nur bei geglückter Vorschau.
  async function oeffneAktualisierung(event, { wurzel, quelle, datei, vorlagenOrdner }) {
    const art = ARTEN.aktualisierung;
    const gelesen = await lieferungAus(wurzel, quelle, vorlagenOrdner);
    if (gelesen.ok !== true) return { ...fuerFenster(wurzel, gelesen), art, datei };
    const vorschau = await paketAktualisierung.vorschau(wurzel, {
      lieferung: gelesen.lieferung,
      wahl: [],
      vorlagenOrdner,
    });
    if (!vorschau || vorschau.ok !== true)
      return {
        ...fuerFenster(wurzel, vorschau || abgewiesen(PAKET_EINLESEN_CODES.unavailable)),
        art,
        datei,
      };
    const vorgang = legeAn(event, {
      art,
      wurzel,
      paketPfad: quelle,
      angewendet: false,
      laeuft: false,
    });
    const paket = paketAngaben(gelesen.lieferung);
    return {
      ok: true,
      art,
      vorgang,
      datei,
      vorschau: { ...fuerFenster(wurzel, ohneOk(vorschau)), paket },
    };
  }

  // 4T-002775 (E3): Anwenden einer Aktualisierung mit der erneut gelesenen
  // Lieferung; bei `standGeaendert` mit der neuen Vorschau.
  async function wendeAktualisierung(v, { signatur, wahl, vorlagenOrdner }) {
    const art = ARTEN.aktualisierung;
    const gelesen = await lieferungAus(v.wurzel, v.paketPfad, vorlagenOrdner);
    if (gelesen.ok !== true) return { ...fuerFenster(v.wurzel, gelesen), art };
    const { lieferung } = gelesen;
    const ergebnis = await paketAktualisierung.wende(v.wurzel, {
      lieferung,
      wahl,
      vorlagenOrdner,
      signatur,
    });
    if (ergebnis && ergebnis.ok === true) {
      v.angewendet = true;
      return { ok: true, art, bericht: fuerFenster(v.wurzel, ohneOk(ergebnis)) };
    }
    if (!ergebnis || ergebnis.code !== EINLESE_CODES.standGeaendert)
      return {
        ...fuerFenster(v.wurzel, ergebnis || abgewiesen(PAKET_EINLESEN_CODES.unavailable)),
        art,
      };
    const neu = istObjekt(ergebnis.vorschau)
      ? ergebnis.vorschau
      : await paketAktualisierung.vorschau(v.wurzel, { lieferung, wahl: [], vorlagenOrdner });
    // Weist die neue Vorschau selbst ab (etwa kein neuerer Stand mehr), gilt ihre Abweisung.
    if (!neu || neu.ok !== true)
      return {
        ...fuerFenster(v.wurzel, neu || abgewiesen(PAKET_EINLESEN_CODES.unavailable)),
        art,
      };
    return {
      ...fuerFenster(v.wurzel, ergebnis),
      art,
      vorschau: { ...fuerFenster(v.wurzel, ohneOk(neu)), paket: paketAngaben(lieferung) },
    };
  }

  // Parameter keine. Antwort `{ ok: true, art, vorgang, datei, vorschau }`,
  // `{ ok: false, canceled: true }` oder eine Abweisung mit `art` und `datei`;
  // `art` ist `einlesen` oder `aktualisierung`.
  handle('database:paketImportOpen', async (event, params) => {
    if (!torOffen()) return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
    if (params !== undefined && params !== null && !istObjekt(params))
      return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
    const wurzel = areaRootForEvent(event);
    if (!wurzel) return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
    stosseIndexAn(event, wurzel);

    const quelle = await waehlePaket(event);
    if (!istText(quelle)) return { ok: false, canceled: true };
    // Während der Dialog offen war, kann das Fenster den Bereich gewechselt haben.
    if (areaRootForEvent(event) !== wurzel) return abgewiesen(PAKET_EINLESEN_CODES.unavailable);

    const datei = path.basename(quelle);
    const vorlagenOrdner = await vorlagenFuer(event);
    const geplant = await paketEinlesen.plane({ wurzel, paketPfad: quelle, vorlagenOrdner });
    if (geplant && geplant.code === EINLESE_CODES.dieselbeDatenbank)
      return oeffneAktualisierung(event, { wurzel, quelle, datei, vorlagenOrdner });
    const art = ARTEN.einlesen;
    if (!geplant || geplant.ok !== true) return { ...fuerFenster(wurzel, geplant), art, datei };
    const vorgang = legeAn(event, {
      art,
      wurzel,
      paketPfad: quelle,
      angewendet: false,
      laeuft: false,
    });
    return { ok: true, art, vorgang, datei, vorschau: fuerFenster(wurzel, geplant.vorschau) };
  });

  // Parameter `{ vorgang, signatur, wahl? }`. Antwort `{ ok: true, bericht }` oder eine
  // Abweisung des Einlesens; bei `standGeaendert` mit der neuen Vorschau. Bei einer
  // Aktualisierung (4T-002775) trägt jede Antwort `art: 'aktualisierung'`; `wahl`
  // ist ein Feld von Objekten, im Einzelnen prüft es die Aktualisierung.
  handle('database:paketImportApply', async (event, params) => {
    if (!torOffen()) return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
    if (!istObjekt(params) || !istText(params.signatur))
      return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
    const v = eigenerVorgang(event, params.vorgang);
    if (v === null || v.angewendet) return abgewiesen(PAKET_EINLESEN_CODES.vorgangUnbekannt);
    const wahl = params.wahl === undefined ? [] : params.wahl;
    if (v.art === ARTEN.aktualisierung && !(Array.isArray(wahl) && wahl.every(istObjekt)))
      return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
    // Ein zweiter Klick, während das erste Anwenden läuft, schreibt nicht.
    if (v.laeuft) return abgewiesen(PAKET_EINLESEN_CODES.einlesenLaeuft);
    v.laeuft = true;
    try {
      stosseIndexAn(event, v.wurzel);
      const vorlagenOrdner = await vorlagenFuer(event);
      if (v.art === ARTEN.aktualisierung)
        return await wendeAktualisierung(v, { signatur: params.signatur, wahl, vorlagenOrdner });
      const ergebnis = await paketEinlesen.wende({
        wurzel: v.wurzel,
        paketPfad: v.paketPfad,
        signatur: params.signatur,
        vorlagenOrdner,
      });
      if (ergebnis && ergebnis.ok === true) {
        v.angewendet = true;
        const { ok: _ok, ...bericht } = ergebnis;
        return { ok: true, bericht: fuerFenster(v.wurzel, bericht) };
      }
      // Die Datensätze stehen, nur die Rollen fehlen: Den Rest bietet die
      // Übersicht an der Marke an; ein zweites Anwenden gibt es nicht.
      if (ergebnis && ergebnis.code === PAKET_EINLESEN_CODES.rollenNichtGesetzt)
        v.angewendet = true;
      return fuerFenster(v.wurzel, ergebnis || abgewiesen(PAKET_EINLESEN_CODES.unavailable));
    } finally {
      v.laeuft = false;
    }
  });

  // Parameter `{ vorgang }`. Antwort `{ ok: true }`; eine unbekannte oder
  // fremde Kennung bekommt die eigene Abweisung.
  handle('database:paketImportClose', async (event, params) => {
    if (!istObjekt(params)) return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
    if (!torOffen()) return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
    if (eigenerVorgang(event, params.vorgang) === null)
      return abgewiesen(PAKET_EINLESEN_CODES.vorgangUnbekannt);
    loeseVorgang(params.vorgang);
    return { ok: true };
  });

  // 4T-002775 (E3): «Datensätze nachtragen…» zur Marke des Datenschritts; die
  // Paket-Datei wählt der Anwender erneut, wie beim Öffnen.
  async function trageDatenNach(event, { wurzel, vorgang }) {
    const quelle = await waehlePaket(event);
    if (!istText(quelle)) return { ok: false, canceled: true };
    if (areaRootForEvent(event) !== wurzel) return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
    const vorlagenOrdner = await vorlagenFuer(event);
    const gelesen = await lieferungAus(wurzel, quelle, vorlagenOrdner);
    if (gelesen.ok !== true) return gelesen;
    return paketDaten.trageDatenNach({
      wurzel,
      vorgang,
      lieferung: gelesen.lieferung,
      vorlagenOrdner,
    });
  }

  // Die drei Handgriffe der Übersicht. Parameter `{ marke, art? }`, die
  // Vorgangs-Kennung der Marke. Antwort die des Einlesens; mit `art: 'daten'`
  // (4T-002775) die des Datenschritts einer Aktualisierung, wo der Handgriff
  // ihn kennt. Jeder andere Wert von `art` ist nicht verfügbar.
  function handgriff(kanal, arbeit, datenArbeit = null) {
    handle(kanal, async (event, params) => {
      if (!torOffen()) return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
      if (!istObjekt(params) || !Number.isSafeInteger(params.marke) || params.marke < 1)
        return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
      const { art } = params;
      if (art !== undefined && (art !== ARTEN.daten || datenArbeit === null))
        return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
      const wurzel = areaRootForEvent(event);
      if (!wurzel) return abgewiesen(PAKET_EINLESEN_CODES.unavailable);
      stosseIndexAn(event, wurzel);
      const p = { wurzel, vorgang: params.marke };
      const ergebnis = art === undefined ? await arbeit(p) : await datenArbeit(event, p);
      return fuerFenster(wurzel, ergebnis || abgewiesen(PAKET_EINLESEN_CODES.unavailable));
    });
  }
  handgriff('database:paketImportRueckweg', (p) => paketEinlesen.nimmZurueck(p));
  handgriff('database:paketImportFortsetzen', (p) => paketEinlesen.setzeRollen(p), trageDatenNach);
  handgriff(
    'database:paketImportVerwerfen',
    (p) => paketEinlesen.verwirf(p),
    (_event, p) => paketDaten.verwirfDaten(p),
  );
}

module.exports = {
  registerDatabasePaketImportIpc,
  ARTEN,
  PAKET_EINLESEN_CODES,
  VORGAENGE_JE_FENSTER,
};
