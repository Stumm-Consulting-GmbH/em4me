// 4T-002771 (Epic 3E-000269, Entwurf E5): die Marke eines laufenden Einlesens.
//
// Zuständigkeit in einem Satz: die Absicht eines Einlesens, das über drei
// Schritte läuft, im Sperr-Ordner des Bereichs festhalten, lesen, fortschreiben
// und entfernen. Bricht der Vorgang zwischen den Schritten ab, findet die
// Übersicht hier, was angelegt wurde und was noch fehlt.
//
// **Der Ort ist der des Absichts-Protokolls der Klammer** (Ablage-Regel der
// Architektur): dieselbe Datenart, die Absicht eines laufenden mehrschrittigen
// Vorgangs. Das Präfix `einlesen-` unterscheidet die Marke vom Protokoll
// `absicht-`; der Wiederanlauf liest nur jenes, der Sperr-Speicher übergeht
// fremde Namen, und das Umbenennen des Sperr-Ordners nimmt sie mit.
//
// **Exklusiv angelegt**, wie das Protokoll: Eine zweite Marke derselben
// Vorgangs-Kennung ist ein Fehler und kein Überschreiben. Fortgeschrieben wird
// über den gemeinsamen Schreibweg mit dem gelesenen Stand als Erwartung.
//
// **Läuft das Einlesen noch?** Im eigenen Prozess sagt es die Menge der
// laufenden Vorgänge; über Prozesse und Rechner hinweg gilt dieselbe Regel, mit
// der der Wiederanlauf ein unvollständiges Protokoll beurteilt: verworfen wird
// nur, was älter als die Frist ist oder dessen Halter auf diesem Rechner nicht
// mehr lebt (`intent-recovery.js`, `halterIstFort` und `istAelterAlsFrist`).
//
// Kein Electron, kein Sprach-Text; der Dateizugriff ist eine Naht.
'use strict';

const { randomUUID } = require('node:crypto');
const path = require('node:path');

const { frischerDateizugriff } = require('../documents/frisch-lesen.js');
const { inDerReihe, ersetzeVerglichen } = require('../documents/schreib-reihe.js');
const { schreibeExklusiv, sperrOrdnerPfad } = require('./lock-store.js');
const { SPERR_FRIST_MS, VORGABE_PROZESS } = require('./lock-lifecycle.js');
const { pruefePfad } = require('../../shared/paket/paket-inhalt.js');

const MARKE_PRAEFIX = 'einlesen-';
const MARKE_ENDUNG = '.json';
const MARKE_SCHEMA_VERSION = 1;

/** Die Phasen eines Einlesens, wie sie in der Marke stehen. */
const PHASEN = Object.freeze({ struktur: 'struktur', rollen: 'rollen' });

// 4T-002929 (Epic 3E-000269, Entwurf E5): Die Aktualisierung führt am selben
// Ort eine eigene Art von Marke für den offenen Datenschritt neuer Tabellen,
// mit eigenem Präfix und der einzigen Phase «daten». Jede Art sieht nur ihre
// eigenen Marken; das Einlesen kennt die der Aktualisierung nicht.
const ARTEN = Object.freeze({
  einlesen: Object.freeze({
    praefix: MARKE_PRAEFIX,
    phasen: PHASEN,
    muster: /^einlesen-(\d+)\.json$/,
  }),
  aktualisieren: Object.freeze({
    praefix: 'aktualisieren-',
    phasen: Object.freeze({ daten: 'daten' }),
    muster: /^aktualisieren-(\d+)\.json$/,
  }),
});

/** Der Name der Marke eines Vorgangs. */
function markenName(vorgang, praefix = MARKE_PRAEFIX) {
  return `${praefix}${vorgang}${MARKE_ENDUNG}`;
}

function istObjekt(wert) {
  return wert !== null && typeof wert === 'object' && !Array.isArray(wert);
}

// Ein sauberer relativer Paket-Pfad (E5 des Paket-Formats): kein `..`, kein
// absoluter Pfad, kein Segment mit führendem Punkt.
const pfadGut = (pfad) => pruefePfad(pfad) === null;

// 3E-000269 (Review): Jeder Pfad einer Marke geht in Papierkorb, Schreiben,
// Lesen und das Entfernen von Ordnern. Die Marke liegt im Sperr-Ordner des
// Bereichs und ist damit von Hand änderbar; deshalb gilt jeder ihrer Pfade erst
// nach derselben Prüfung wie ein Pfad im Paket. Die Ordner sind Anfangsstücke
// der Datei-Pfade und haben deren Form. Das Einlesen führt Dateien als
// `{pfad, sha256}` und den Pfad des Steckbriefs, die Aktualisierung Dateien als
// Pfad und dazu je neuer Tabelle `{name, pfad, datensaetze}`.
function pfadeGut(wert, art) {
  if (!wert.ordner.every(pfadGut)) return false;
  if (art.praefix === ARTEN.aktualisieren.praefix)
    return (
      wert.dateien.every(pfadGut) &&
      Array.isArray(wert.tabellen) &&
      wert.tabellen.every((t) => istObjekt(t) && pfadGut(t.pfad))
    );
  return wert.dateien.every((x) => istObjekt(x) && pfadGut(x.pfad)) && pfadGut(wert.steckbriefPfad);
}

// Eine gelesene Marke in der Form dieses Moduls, sonst null. Eine Marke mit
// einem unbrauchbaren Pfad gilt wie eine mit falscher Form als unlesbar.
function deute(roh, vorgang, art) {
  let wert;
  try {
    wert = JSON.parse(roh);
  } catch {
    return null;
  }
  if (!istObjekt(wert) || wert.schemaVersion !== MARKE_SCHEMA_VERSION) return null;
  if (wert.vorgang !== vorgang || !Object.values(art.phasen).includes(wert.phase)) return null;
  if (!istObjekt(wert.paket) || !Array.isArray(wert.dateien) || !Array.isArray(wert.ordner))
    return null;
  if (!pfadeGut(wert, art)) return null;
  return wert;
}

/**
 * Erzeugt den Zugang zu den Marken.
 *
 * @param {object} deps
 * @param {(rootPath: string) => Promise<object|undefined>} deps.leseKonfig **Pflicht.**
 *   Der Leser der Bereichs-Konfiguration, aus dem der Sperr-Ordner bestimmt wird.
 * @param {object} [deps.fsp] Dateizugriff.
 * @param {Function} [deps.ersetzen] Schreibweg mit Erwartung (`ersetzeVerglichen`).
 * @param {() => {rechner: string}} deps.herkunft **Pflicht.** Rechner dieses Prozesses.
 * @param {{pid: number, lebt: (pid: number) => boolean}} [deps.prozess]
 * @param {() => number} [deps.uhr] Millisekunden seit der Epoche.
 * @param {{praefix: string, phasen: object, muster: RegExp}} [deps.art] Art der
 *   Marke aus `ARTEN`; Vorgabe ist die des Einlesens.
 * @returns {object}
 */
function erzeugeMarken(deps) {
  const d = deps && typeof deps === 'object' ? deps : {};
  if (typeof d.leseKonfig !== 'function') throw new TypeError('erzeugeMarken: leseKonfig fehlt');
  if (typeof d.herkunft !== 'function') throw new TypeError('erzeugeMarken: herkunft fehlt');
  const fsp = d.fsp || frischerDateizugriff;
  const ersetzen = typeof d.ersetzen === 'function' ? d.ersetzen : ersetzeVerglichen;
  const prozess = d.prozess || VORGABE_PROZESS;
  const uhr = typeof d.uhr === 'function' ? d.uhr : () => Date.now();
  const art = d.art || ARTEN.einlesen;
  // Die Vorgänge, die dieser Prozess gerade einliest.
  const laufend = new Set();

  async function ordnerVon(bereichsWurzel) {
    return sperrOrdnerPfad(bereichsWurzel, { leseKonfig: d.leseKonfig });
  }

  /**
   * Legt die Marke exklusiv an; der Sperr-Ordner entsteht bei Bedarf.
   *
   * @returns {Promise<{ok: true, pfad: string, text: string}|{ok: false, grund: string}>}
   */
  async function legeAn(bereichsWurzel, angaben) {
    const inhalt = {
      schemaVersion: MARKE_SCHEMA_VERSION,
      ...angaben,
      halter: { rechner: rechnerVon(d.herkunft()), pid: prozess.pid },
    };
    const text = `${JSON.stringify(inhalt, null, 2)}\n`;
    let pfad;
    try {
      const ordner = await ordnerVon(bereichsWurzel);
      pfad = path.join(ordner, markenName(angaben.vorgang, art.praefix));
      try {
        await schreibeExklusiv(fsp, pfad, text);
      } catch (err) {
        if (!err || err.code !== 'ENOENT') throw err;
        await fsp.mkdir(ordner, { recursive: true });
        await schreibeExklusiv(fsp, pfad, text);
      }
    } catch (err) {
      return { ok: false, grund: (err && err.code) || String(err) };
    }
    return { ok: true, pfad, text, marke: inhalt };
  }

  /** Schreibt die Marke mit geänderten Angaben fort, gegen den gelesenen Stand. */
  async function schreibeFort(gelesen, aenderung) {
    const inhalt = { ...gelesen.marke, ...aenderung };
    const text = `${JSON.stringify(inhalt, null, 2)}\n`;
    // W23 der Tafel der Schreibwege: Vergleich und Ersetzen stehen im Platz der
    // Marke in der Reihe je Datei (schreib-reihe.js).
    const ergebnis = await inDerReihe(gelesen.pfad, () =>
      ersetzen(gelesen.pfad, text, { erwartet: gelesen.text }),
    );
    if (!ergebnis || ergebnis.ok !== true)
      return { ok: false, grund: (ergebnis && (ergebnis.reason || ergebnis.error)) || 'ersetzen' };
    return { ok: true, pfad: gelesen.pfad, text, marke: inhalt };
  }

  /**
   * Beansprucht die Marke für einen Handgriff dieses Prozesses (4T-002929,
   * Zweitblick Runden 2 und 3): Der Vorgang zählt im eigenen Prozess sofort als
   * laufend; danach wird die Marke frisch gelesen und, wenn sie unverändert
   * dasteht, mit diesem Prozess als Halter und einem neuen Anspruch gegen den
   * gelesenen Stand fortgeschrieben. Ein anderer Rechner sieht sie danach als
   * frisch und damit laufend. **Restfenster:** Seit dem Anschluss an den
   * Schreib-Baustein (W23) hält das Fortschreiben unter Windows die kurze
   * Schreib-Sperre, und zwei Rechner erhalten den Anspruch dort nicht mehr
   * beide. Unter Linux gilt allein der Vergleich vor dem Schreiben; lesen dort
   * zwei Rechner im selben Augenblick denselben Stand, können beide den
   * Anspruch erhalten (Konzept «Schreib-Reihenfolge je Datei», Kapitel 2).
   *
   * @returns {Promise<{ok: true, pfad: string, text: string, marke: object}|
   *   {ok: false, art: 'laeuft'|'fort'|'fehler', grund: string}>} `fort`: die
   *   Marke ist inzwischen entfernt; `laeuft`: ein anderer Handgriff hat sie.
   */
  async function beanspruche(gelesen) {
    const { vorgang } = gelesen.marke;
    if (laufend.has(vorgang)) return { ok: false, art: 'laeuft', grund: 'laeuft' };
    laufend.add(vorgang);
    const ergebnis = await alsHalterFortschreiben(gelesen);
    if (!ergebnis.ok) laufend.delete(vorgang);
    return ergebnis;
  }

  // Der Schreibweg nimmt eine fehlende Datei als Neuanlage; eine inzwischen
  // entfernte Marke wird deshalb vorher erkannt, statt sie neu anzulegen.
  async function alsHalterFortschreiben(gelesen) {
    let jetzt;
    try {
      jetzt = String(await fsp.readFile(gelesen.pfad, 'utf8'));
    } catch (err) {
      if (err && err.code === 'ENOENT') return { ok: false, art: 'fort', grund: 'ENOENT' };
      return { ok: false, art: 'fehler', grund: (err && err.code) || String(err) };
    }
    if (jetzt !== gelesen.text) return { ok: false, art: 'laeuft', grund: 'conflict' };
    const halter = { rechner: rechnerVon(d.herkunft()), pid: prozess.pid };
    const ergebnis = await schreibeFort(gelesen, { halter, anspruch: randomUUID() });
    if (ergebnis.ok) return ergebnis;
    return { ...ergebnis, art: ergebnis.grund === 'conflict' ? 'laeuft' : 'fehler' };
  }

  /** Liest die Marke eines Vorgangs; null, wenn keine lesbare dasteht. */
  async function lies(bereichsWurzel, vorgang) {
    // Die Kennung bildet den Datei-Namen: allein eine positive ganze Zahl, nie
    // ein Wert, der aus dem Sperr-Ordner hinausführt.
    if (!Number.isSafeInteger(vorgang) || vorgang <= 0) return null;
    const pfad = path.join(await ordnerVon(bereichsWurzel), markenName(vorgang, art.praefix));
    let text;
    try {
      text = String(await fsp.readFile(pfad, 'utf8'));
    } catch {
      return null;
    }
    const marke = deute(text, vorgang, art);
    return marke === null ? null : { pfad, text, marke };
  }

  /** Entfernt die Marke; eine fehlende ist kein Fehler. */
  async function entferne(gelesen) {
    try {
      await fsp.unlink(gelesen.pfad);
      return { ok: true };
    } catch (err) {
      if (err && err.code === 'ENOENT') return { ok: true };
      return { ok: false, grund: (err && err.code) || String(err) };
    }
  }

  /**
   * Alle Marken des Bereichs, nach Vorgang geordnet. Eine unlesbare Marke
   * erscheint mit `unlesbar: true`, damit die Übersicht sie nicht verschweigt.
   */
  async function alle(bereichsWurzel) {
    let namen;
    try {
      namen = await fsp.readdir(await ordnerVon(bereichsWurzel));
    } catch {
      return [];
    }
    const vorgaenge = namen
      .map((name) => art.muster.exec(name))
      .filter(Boolean)
      .map((treffer) => Number(treffer[1]))
      .filter(Number.isSafeInteger)
      .sort((a, b) => a - b);
    const ergebnis = [];
    for (const vorgang of vorgaenge) {
      const gelesen = await lies(bereichsWurzel, vorgang);
      if (gelesen === null) ergebnis.push({ vorgang, unlesbar: true, laeuft: false });
      else ergebnis.push({ vorgang, ...gelesen, laeuft: await laeuft(gelesen) });
    }
    return ergebnis;
  }

  function rechnerVon(wer) {
    return wer && typeof wer.rechner === 'string' ? wer.rechner.trim() : '';
  }

  // Derselbe Rechner (ohne Groß-Kleinschreibung) wie dieser Prozess.
  function istDieserRechner(halter) {
    const eigen = rechnerVon(d.herkunft());
    return (
      istObjekt(halter) &&
      typeof halter.rechner === 'string' &&
      eigen !== '' &&
      halter.rechner.trim().toLowerCase() === eigen.toLowerCase()
    );
  }

  /**
   * Läuft das Einlesen dieser Marke noch? Dann stehen keine Handgriffe.
   *
   * @param {{pfad: string, marke: object}} gelesen
   * @returns {Promise<boolean>}
   */
  async function laeuft(gelesen) {
    const halter = gelesen.marke.halter;
    if (istDieserRechner(halter) && halter.pid === prozess.pid)
      return laufend.has(gelesen.marke.vorgang);
    if (istDieserRechner(halter) && Number.isInteger(halter.pid) && !prozess.lebt(halter.pid))
      return false;
    try {
      return uhr() - (await fsp.stat(gelesen.pfad)).mtimeMs < SPERR_FRIST_MS;
    } catch {
      // Ohne Alter im Zweifel laufend: Ein Handgriff an einer fremden,
      // lebenden Arbeit wäre der teurere Fehler.
      return true;
    }
  }

  return {
    legeAn,
    schreibeFort,
    beanspruche,
    lies,
    entferne,
    alle,
    laeuft,
    beginne: (vorgang) => laufend.add(vorgang),
    beende: (vorgang) => laufend.delete(vorgang),
    laeuftHier: (vorgang) => laufend.has(vorgang),
  };
}

module.exports = {
  ARTEN,
  MARKE_PRAEFIX,
  MARKE_SCHEMA_VERSION,
  PHASEN,
  markenName,
  erzeugeMarken,
};
