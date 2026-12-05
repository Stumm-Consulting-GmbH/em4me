// 4T-002923 (Story 4S-001262, Epic 3E-000451): Die kurze Schreib-Sperre für
// die Dauer von Vergleich und Ersetzen.
//
// **Zweck.** Die Reihe des zentralen Schreib-Bausteins (schreib-reihe.js)
// ordnet die Schreiber einer laufenden Instanz. Zwischen zwei Instanzen, etwa
// zwei Rechnern an derselben Netz-Freigabe oder der installierten und der
// portablen Fassung auf einem Rechner, bleibt ohne Sperre ein Fenster zwischen
// Vergleich und Ersetzen, in dem die Änderung des früheren Schreibers still
// verloren gehen kann. Die Sperre schließt es unter Windows.
//
// **Verfahren** (Entscheidung zu Frage 11 und Plan zur Umsetzung im Vorgang).
// Je Platz eine Sperr-Datei im Ordner des Dokuments, Name nach
// `sperrPfadFuer` in atomic-write.js. Sie wird mit exklusivem Griff
// (Share-Mode 0) und Löschen beim Schließen geöffnet. Wer sie geöffnet findet,
// bekommt `EBUSY` und versucht es in wachsenden Abständen erneut, bis die
// Wartezeit erreicht ist; dann gilt «belegt». Endet der Halter, auch durch
// Absturz, schließt das Betriebssystem den Griff und löscht die Datei; eine
// Frist oder Übernahme gibt es deshalb nicht.
//
// **Fassung je Plattform** (AK6, Entscheidung des Auftraggebers zu Punkt 120
// vom 2026-11-26, Option A). Den exklusiven Griff wertet die Laufzeit nur unter
// Windows aus (libuv-Dokumentation, am 2026-11-26 unter Linux an der Laufzeit
// der Anwendung bestätigt). Unter jeder anderen Plattform gilt die leere
// Fassung, die sofort gewährt und nichts öffnet; dort schützt allein der
// Vergleich vor dem Schreiben.
//
// **Sperr-Datei nicht anlegbar** (Plan-Punkt 5). Scheitert das Öffnen aus
// einem anderen Grund als «belegt», schreibt der Weg ohne Sperre weiter, mit
// dem Vergleich vor dem Schreiben, und das Protokoll erhält je Ordner und
// Programmlauf eine Warnung. Wo keine Sperr-Datei anlegbar ist, scheitert das
// Speichern ohnehin an der Schattenkopie mit seinem eigenen Fehler.
//
// **Keine fremde Datei an der Stelle** (Runde 3 des Sicherheits-Reviews,
// Hinweis 2). Das Öffnen folgt einer Verknüpfung, und das Löschen beim
// Schließen träfe dann deren Ziel; am 2026-11-29 unter Node 22.18 an einer
// Datei-Verknüpfung bestätigt. Steht an der Stelle der Sperr-Datei etwas
// anderes als eine gewöhnliche Datei, wird sie deshalb nicht geöffnet, und der
// Weg schreibt wie bei «nicht anlegbar» ohne Sperre mit dem Vergleich weiter.
// Zwischen Prüfung und Öffnen bleibt ein Augenblick von wenigen Millisekunden.
// Wer ihn trifft, braucht Schreibrecht im Ordner des Dokuments und das Recht,
// Verknüpfungen anzulegen; das Ziel kann aber außerhalb dieses Ordners liegen
// und würde mit den Rechten des Anwenders gelöscht. Ganz schließen ließe es
// nur ein Öffnen, das keiner Verknüpfung folgt. Ein Griff ohne Löschen beim
// Schließen, dessen Name danach eigens entfernt wird, verhindert allein das
// Löschen: Das Entfernen träfe bei einer Verknüpfung nur sie selbst, das
// Öffnen folgte ihr aber weiter und legte bei fehlendem Ziel dort eine leere
// Datei an; nach einem Absturz bliebe die Sperr-Datei zudem im Ordner liegen.
// Das Rest-Fenster steht in der Architektur, Absatz «Kurze Schreib-Sperre
// unter Windows».
//
// Ohne Electron, damit die Unit-Prüfungen ohne Anwendung laufen.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

const { pathCompareKey, isWindowsPlatform } = require('../../shared/platform.js');
const { sperrPfadFuer } = require('./atomic-write');

// Beide Zahlen führt `fs.constants` nicht (geprüft unter Node 22.18 und an der
// Laufzeit der Anwendung, Electron 33.4.11 mit Node 20.18.3, am 2026-11-26).
// `UV_FS_O_EXLOCK`: libuv, include/uv/win.h, `#define UV_FS_O_EXLOCK
// 0x10000000`; fs__open in src/win/fs.c setzt damit den Share-Mode 0.
const O_EXLOCK = 0x10000000;
// `UV_FS_O_TEMPORARY`: libuv, include/uv/win.h, `#define UV_FS_O_TEMPORARY
// _O_TEMPORARY`; der Wert von `_O_TEMPORARY` in fcntl.h der C-Laufzeit von
// Windows ist 0x0040. fs__open setzt damit FILE_FLAG_DELETE_ON_CLOSE. Am
// 2026-11-26 unter Node 22.18 auf lokaler Platte bestätigt (Prüfung in
// test/unit/schreib-sperre.test.js); an der Laufzeit der Anwendung hält es der
// Wächter-Test aus Plan-Punkt 8 fest.
const O_TEMPORARY = 0x40;

const GRIFF_FLAGS = fs.constants.O_RDWR | fs.constants.O_CREAT | O_EXLOCK | O_TEMPORARY;

// Plan-Punkt 4: wachsende Abstände, danach je eine Sekunde.
const WARTE_ABSTAENDE_MS = Object.freeze([25, 50, 100, 200, 400, 800]);
const WARTE_ABSTAND_DANACH_MS = 1000;

// Eine gerade beim Schließen gelöschte Sperr-Datei antwortet kurz mit
// ERROR_ACCESS_DENIED (`EPERM`); so lange zählt das wie «belegt». Gezählt wird
// ab dem ersten `EPERM` oder `EACCES` der laufenden Folge, nicht ab dem ersten
// Versuch: Der Fall tritt gerade dann ein, wenn ein Halter nach längerem Warten
// auf `EBUSY` freigibt (Zweitblick zu 4T-002923, Befund 1).
const ZUGRIFFS_KULANZ_MS = 200;

// Ordner (Vergleichs-Schlüssel), für die schon gewarnt wurde: je Programmlauf
// einmal, sonst wiederholte sich die Warnung bei jedem Speichern.
const gewarnteOrdner = new Set();

const LEERE_FASSUNG = Object.freeze({
  nimmSperren: async () => ({ ok: true, freigeben: () => {} }),
});

const schlafe = (ms) => new Promise((r) => setTimeout(r, ms));

// Zur Aufrufzeit über das Modul-Objekt, damit Prüfungen die Versuche
// beobachten können (`vi.spyOn(fs, 'open')`).
function oeffne(pfad, flags) {
  return new Promise((erfuellt, abgelehnt) => {
    fs.open(pfad, flags, 0o666, (err, fd) => (err ? abgelehnt(err) : erfuellt(fd)));
  });
}

// Zur Aufrufzeit über das Modul-Objekt wie `oeffne`. Liefert `true`, wenn an
// der Stelle etwas steht, das keine gewöhnliche Datei ist. Ein anderer Fehler
// als «fehlt» bleibt dem Öffnen überlassen, das ihn einordnet.
function stehtFremdesDort(pfad) {
  return new Promise((erfuellt) => {
    fs.lstat(pfad, (err, st) => erfuellt(!err && !st.isFile()));
  });
}

function warneOhneSperre(sperrPfad, err) {
  const ordner = path.dirname(sperrPfad);
  const merk = pathCompareKey(ordner);
  if (gewarnteOrdner.has(merk)) return;
  gewarnteOrdner.add(merk);
  console.warn(
    '[schreib-sperre] Sperr-Datei nicht anlegbar, Schreiben ohne Sperre mit Vergleich:',
    ordner,
    err && err.code ? err.code : err,
  );
}

const istZugriffsFehler = (err) => !!err && (err.code === 'EPERM' || err.code === 'EACCES');

// `seitZugriffsFehlerMs`: Zeit seit dem ersten Zugriffs-Fehler der laufenden
// Folge; ein `EBUSY` dazwischen beendet die Folge.
function istBelegt(err, seitZugriffsFehlerMs) {
  if (err && err.code === 'EBUSY') return true;
  return istZugriffsFehler(err) && seitZugriffsFehlerMs < ZUGRIFFS_KULANZ_MS;
}

// Liefert `{ fd }` mit dem Griff, `{ fd: null }` für «ohne Sperre» oder
// `{ belegt: true }` nach Ablauf der Wartezeit.
async function nimmEine(sperrPfad, wartezeitMs, flags) {
  const beginn = performance.now();
  let ersterZugriffsFehler = null;
  for (let versuch = 0; ; versuch += 1) {
    if (await stehtFremdesDort(sperrPfad)) {
      warneOhneSperre(sperrPfad, { code: 'keine-gewoehnliche-datei' });
      return { fd: null };
    }
    try {
      return { fd: await oeffne(sperrPfad, flags) };
    } catch (err) {
      const jetzt = performance.now();
      const vergangen = jetzt - beginn;
      if (!istZugriffsFehler(err)) ersterZugriffsFehler = null;
      else if (ersterZugriffsFehler === null) ersterZugriffsFehler = jetzt;
      const seitZugriffsFehler = ersterZugriffsFehler === null ? 0 : jetzt - ersterZugriffsFehler;
      if (!istBelegt(err, seitZugriffsFehler)) {
        warneOhneSperre(sperrPfad, err);
        return { fd: null };
      }
      const rest = wartezeitMs - vergangen;
      if (rest <= 0) return { belegt: true };
      const abstand =
        versuch < WARTE_ABSTAENDE_MS.length ? WARTE_ABSTAENDE_MS[versuch] : WARTE_ABSTAND_DANACH_MS;
      await schlafe(Math.min(abstand, rest));
    }
  }
}

function schliesse(fd, sperrPfad) {
  try {
    fs.closeSync(fd);
  } catch (err) {
    // Ein nicht schließbarer Griff endet spätestens mit dem Prozess; das
    // Schreiben ist zu diesem Zeitpunkt schon entschieden.
    console.warn('[schreib-sperre] Griff nicht geschlossen:', sperrPfad, err && err.code);
  }
}

function pruefeAufruf(pfade, opts) {
  if (!Array.isArray(pfade) || pfade.length === 0) {
    throw new TypeError('nimmSperren: keine Datei genannt');
  }
  for (const p of pfade) {
    if (typeof p !== 'string' || p === '') {
      throw new TypeError('nimmSperren: Pfad ist keine nicht-leere Zeichenkette');
    }
  }
  const wartezeitMs = opts && opts.wartezeitMs;
  if (typeof wartezeitMs !== 'number' || !Number.isFinite(wartezeitMs) || wartezeitMs < 0) {
    throw new TypeError('nimmSperren: wartezeitMs ist keine nicht-negative Zahl');
  }
  return wartezeitMs;
}

/**
 * Baut die Fassung mit exklusivem Griff.
 *
 * @param {object} [optionen]
 * @param {number} [optionen.flags] Öffnungs-Flags; nur Prüfungen weichen ab
 *   (Rot-Probe ohne exklusiven Griff).
 * @returns {{nimmSperren: (pfade: string[], opts: {wartezeitMs: number})
 *   => Promise<{ok: true, freigeben: () => void}|{ok: false, reason: 'busy'}>}}
 */
function erzeugeGriffFassung({ flags = GRIFF_FLAGS } = {}) {
  /**
   * Nimmt die Sperren aller Pfade in der Ordnung von `pathCompareKey`.
   * Bei «belegt» sind die schon genommenen vorher wieder frei. `freigeben()`
   * schließt jeden Griff, ist mehrfach aufrufbar und wirkt sofort.
   */
  async function nimmSperren(pfade, opts) {
    const wartezeitMs = pruefeAufruf(pfade, opts);
    const geordnet = new Map();
    for (const p of pfade) {
      const sperrPfad = sperrPfadFuer(path.resolve(p));
      geordnet.set(pathCompareKey(sperrPfad), sperrPfad);
    }
    const sperrPfade = [...geordnet.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map((e) => e[1]);
    const griffe = [];
    const allesFrei = () => {
      while (griffe.length > 0) {
        const { fd, sperrPfad } = griffe.pop();
        schliesse(fd, sperrPfad);
      }
    };
    try {
      for (const sperrPfad of sperrPfade) {
        const ergebnis = await nimmEine(sperrPfad, wartezeitMs, flags);
        if (ergebnis.belegt) {
          allesFrei();
          return { ok: false, reason: 'busy' };
        }
        if (ergebnis.fd !== null) griffe.push({ fd: ergebnis.fd, sperrPfad });
      }
    } catch (err) {
      allesFrei();
      throw err;
    }
    return { ok: true, freigeben: allesFrei };
  }
  return Object.freeze({ nimmSperren });
}

const GRIFF_FASSUNG = erzeugeGriffFassung();

/**
 * Die Fassung der Plattform: unter Windows der exklusive Griff, sonst die
 * leere Fassung.
 *
 * @param {string} [plattform] Wert wie `process.platform`; ohne Angabe die
 *   Plattform aus src/shared/platform.js.
 * @returns {object} `GRIFF_FASSUNG` oder `LEERE_FASSUNG`.
 */
function fassungFuerPlattform(plattform) {
  const windows = plattform === undefined ? isWindowsPlatform() : plattform === 'win32';
  return windows ? GRIFF_FASSUNG : LEERE_FASSUNG;
}

// Nur für Prüfungen: die Merkliste der Warnungen leeren.
function _warnungenVergessen() {
  gewarnteOrdner.clear();
}

module.exports = {
  O_EXLOCK,
  O_TEMPORARY,
  GRIFF_FLAGS,
  WARTE_ABSTAENDE_MS,
  ZUGRIFFS_KULANZ_MS,
  LEERE_FASSUNG,
  GRIFF_FASSUNG,
  erzeugeGriffFassung,
  fassungFuerPlattform,
  _warnungenVergessen,
};
