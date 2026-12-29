// 4T-001813 (Epic 3E-000156): Zugriff der Ablauf-Prüfungen auf den Hauptprozess.
//
// **Gemessene Ursache.** Ein `app.evaluate` meldet gelegentlich
// «electronApplication.evaluate: Execution context was destroyed, most likely
// because of a navigation», ohne dass irgendetwas navigiert hätte. Gemessen am
// 2026-10-01 an SE-08 (sprach-einspielen.spec.js) mit mitgeschriebenem
// Protokoll: Die ursprüngliche Antwort des Hauptprozesses lautet
// `{"code":-32000,"message":"Promise was collected"}` auf
// `Runtime.callFunctionOn` mit `awaitPromise: true`; erst Playwright schreibt
// sie in `rewriteError` (playwright-core, coreBundle.js) auf den Satz von der
// Navigation um. Der Zugriff fällt dabei in die Verarbeitung einer
// Menü-Meldung des Fensters (`window:reportMenuState`, nach einem
// Sprachwechsel), und dazwischen läuft eine kleine Speicherbereinigung, die das
// noch offene Versprechen der Auswertung einsammelt. Rot und grün trennten sich
// an genau diesem Zeitmuster in 20 von 20 Durchgängen. **Der Rumpf der
// übergebenen Funktion war in allen roten Fällen ausgeführt; verloren ging nur
// die Rückmeldung.** Ein Ausführungs-Kontext wird nicht zerstört.
//
// Daraus folgen zwei Wege, je nach Art des Rumpfes:
//
// - `hauptSenden` für einen Befehl, dessen Rückgabe nicht gebraucht wird
//   (Nachricht an ein Fenster, Dialog stellvertreten, Abfang-Haken setzen).
//   Bei genau diesem Fehlerbild gilt der Befehl als abgesetzt, und es gibt
//   **keinen** zweiten Versuch: Der Rumpf ist gelaufen, ein zweiter Aufruf
//   führte ihn ein zweites Mal aus. Wiederholt werden darf nur ein
//   idempotentes Kommando (Stabilitätsregel 13 in test/README.md), und das ist
//   eine Eigenschaft des einzelnen Rumpfes, nicht dieses Helfers. Wer einen
//   Befehl wiederholen will, tut das sichtbar im Prüffall, etwa in einer
//   `expect.poll`-Klammer, die auf die Wirkung wartet. Ist der Rumpf
//   ausnahmsweise doch nicht gelaufen, fehlt seine Wirkung, und der Prüffall
//   scheitert an seiner nächsten Erwartung statt still grün zu werden.
// - `hauptLesen` für eine Abfrage ohne Nebenwirkung. Ihr Ergebnis wird
//   gebraucht, und ein zweiter Aufruf schadet nicht; bei genau diesem
//   Fehlerbild wird sie deshalb sofort erneut gestellt, **ohne feste Pause**
//   (Stabilitätsregel 2: keine harten Sleeps — die Speicherbereinigung ist nach
//   Millisekunden vorbei, und eine Wartezeit nähme nur Zeit, keine Ursache
//   weg), begrenzt auf `LESE_HOECHSTZAHL` Versuche.
//
// Jeder andere Fehler geht in beiden Wegen unverändert weiter: Er ist ein
// Befund und kein Wackler dieses Zugriffs.
//
// **Fenster-Griff als Ziel** (4T-002061). Das Ziel ist entweder das
// Anwendungs-Objekt aus `launchApp` oder ein Fenster-Griff aus
// `fensterGriff(app, page)`; der Rumpf bekommt dann das Fenster-Objekt als
// erstes Argument, wie bei `fenster.evaluate`. Beide Wege laufen in Playwright
// über denselben Ausführungs-Kontext des Hauptprozesses (das Anwendungs-Objekt
// wertet selbst über einen Griff auf das Electron-Modul aus) und tragen damit
// dasselbe Fehlerbild; das Erkennungsmuster ist nicht an den Anfang der Meldung
// gebunden und trifft beide Fassungen. Der Baustein ruft nur `.evaluate` auf
// seinem Ziel auf und braucht dafür keinen eigenen Zweig.
//
// **Auch der Abruf des Griffs ist eine Abfrage** (4T-003423). `app.browserWindow`
// fragt den Hauptprozess und verliert seine Rückmeldung ebenso; an
// `oeffneDokumentImFenster` war das am 2026-12-23 die Ursache der roten Fälle
// DB-VER-01 und DB-VER-03. Einen Griff liefert deshalb nur `fensterGriff`; der
// Wächter test/unit/haupt-zugriff-direkt.test.js weist den ungeschützten Abruf ab.
//
// **Das laufende Modul statt einer Kopie** (4T-003220). Will ein Fall ein Modul
// des Hauptprozesses befragen, muss er genau die Datei laden, die die Anwendung
// geladen hat. Der Pfad im Repositorium ist das nur am Quellstand; gegen eine
// gebaute Programmdatei (EM4ME_PROGRAMMDATEI) läuft das Modul aus dem gepackten
// Archiv, und der Pfad im Repositorium lädt eine zweite, leere Instanz. Der
// Fall wird dann rot, obwohl die Anwendung richtig arbeitet, oder er prüft still
// das falsche Modul. `hauptModulPfad` liefert den Pfad des laufenden Moduls auf
// demselben Weg für beide Fälle: `app.getAppPath()` ist am Quellstand der
// Projekt-Ordner und in der Programmdatei das Archiv `app.asar`, das `src/`
// unverändert trägt. Ist das Modul dort nicht geladen, scheitert der Fall mit
// einer Meldung, die es nennt. Den Gebrauch hält test/unit/haupt-modul-pfad.test.js
// fest.
//
// **Spur.** Jedes Abfangen schreibt eine Zeile mit dem festen Präfix
// `HAUPT-ZUGRIFF` in die Ausgabe des Falls; Playwright führt sie in der
// Lauf-Ausgabe und im JSON-Bericht. Im grünen Normalfall erscheint nichts. So
// lässt sich in einem Nachweis zählen, wie oft der Weg gegriffen hat — ein
// Baustein, der nie greift, hat in einer Reihe nichts bewiesen.
'use strict';

const FEHLERBILD = /Execution context was destroyed/;
const SPUR_PRAEFIX = 'HAUPT-ZUGRIFF';
const LESE_HOECHSTZAHL = 10;

const HINWEIS =
  'Die Rückmeldung des Hauptprozesses ging wiederholt verloren («Promise was ' +
  'collected», von Playwright als «Execution context was destroyed» gemeldet; ' +
  'Ursache und Messung im Kopf von test/e2e/helpers/haupt-zugriff.js).';

function istFehlerbild(fehler) {
  const text = fehler && fehler.message ? fehler.message : String(fehler);
  return FEHLERBILD.test(text);
}

function spur(text) {
  console.log(`${SPUR_PRAEFIX} ${text}`);
}

/**
 * Setzt im Hauptprozess einen Befehl ab, dessen Rückgabe nicht gebraucht wird.
 *
 * @param {import('@playwright/test').ElectronApplication|import('@playwright/test').JSHandle} ziel
 *   Anwendungs-Objekt oder Fenster-Griff aus `fensterGriff(app, page)`.
 * @param {Function} fn Rumpf, wie für `ziel.evaluate`.
 * @param {*} [arg] Argument, wie für `ziel.evaluate`.
 * @returns {Promise<undefined>}
 */
async function hauptSenden(ziel, fn, arg) {
  try {
    await ziel.evaluate(fn, arg);
  } catch (fehler) {
    if (!istFehlerbild(fehler)) throw fehler;
    spur('Senden: Rückmeldung verloren, Befehl gilt als abgesetzt (kein zweiter Versuch)');
  }
  return undefined;
}

/**
 * Stellt im Hauptprozess eine Abfrage ohne Nebenwirkung und liefert ihr
 * Ergebnis. Bei verlorener Rückmeldung wird sie sofort erneut gestellt.
 *
 * @param {import('@playwright/test').ElectronApplication|import('@playwright/test').JSHandle} ziel
 *   Anwendungs-Objekt oder Fenster-Griff aus `fensterGriff(app, page)`.
 * @param {Function} fn Rumpf, wie für `ziel.evaluate`; ohne Nebenwirkung.
 * @param {*} [arg] Argument, wie für `ziel.evaluate`.
 * @returns {Promise<*>} Rückgabe des Rumpfes.
 */
async function hauptLesen(ziel, fn, arg) {
  let letzter;
  for (let versuch = 1; versuch <= LESE_HOECHSTZAHL; versuch++) {
    try {
      return await ziel.evaluate(fn, arg);
    } catch (fehler) {
      if (!istFehlerbild(fehler)) throw fehler;
      letzter = fehler;
      spur(`Lesen: Rückmeldung verloren in Versuch ${versuch} von ${LESE_HOECHSTZAHL}`);
    }
  }
  throw new Error(
    `${HINWEIS} Nach ${LESE_HOECHSTZAHL} Versuchen aufgegeben. Letzter Fehler: ${letzter.message}`,
    { cause: letzter },
  );
}

/**
 * Holt den Griff auf das Fenster des Hauptprozesses, das genau diese Seite
 * zeigt. Der Abruf hat keine Nebenwirkung und wird bei verlorener Rückmeldung
 * wie jede Abfrage sofort erneut gestellt.
 *
 * @param {import('@playwright/test').ElectronApplication} app
 *   Anwendungs-Objekt aus `launchApp`.
 * @param {import('@playwright/test').Page} page Seite des gesuchten Fensters.
 * @returns {Promise<import('@playwright/test').JSHandle>} Griff auf das
 *   `BrowserWindow`, Ziel für `hauptSenden` und `hauptLesen`.
 */
function fensterGriff(app, page) {
  return hauptLesen({ evaluate: () => app.browserWindow(page) });
}

/**
 * Pfad eines Moduls, das der Hauptprozess der laufenden Anwendung geladen hat.
 * Der Rumpf eines folgenden `hauptLesen` lädt es damit über `createRequire`
 * und bekommt die laufende Instanz, am Quellstand wie an der Programmdatei.
 *
 * @param {import('@playwright/test').ElectronApplication} app
 *   Anwendungs-Objekt aus `launchApp` (kein Fenster-Griff).
 * @param {string} modul Pfad ab der Wurzel mit Schrägstrichen, etwa
 *   `src/main/index/store.js`.
 * @returns {Promise<string>} Schlüssel des Moduls im Modul-Zwischenspeicher.
 */
async function hauptModulPfad(app, modul) {
  const lage = await hauptLesen(
    app,
    ({ app: anwendung }, rel) => {
      const npath = process.getBuiltinModule('node:path');
      const ziel = npath.join(anwendung.getAppPath(), ...rel.split('/'));
      const { cache } = process.getBuiltinModule('node:module').createRequire(ziel);
      // Windows unterscheidet die Schreibung des Laufwerks nicht, der
      // Zwischenspeicher schon; zurück geht sein eigener Schlüssel.
      const form = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
      return { ziel, geladen: Object.keys(cache).find((p) => form(p) === form(ziel)) || null };
    },
    modul,
  );
  if (!lage.geladen) {
    throw new Error(
      `Das Modul ${modul} ist im Hauptprozess nicht geladen (gesucht: ${lage.ziel}). ` +
        'Ein Laden von hier aus ergäbe eine zweite, leere Instanz statt der laufenden.',
    );
  }
  return lage.geladen;
}

module.exports = {
  fensterGriff,
  hauptSenden,
  hauptLesen,
  hauptModulPfad,
  LESE_HOECHSTZAHL,
  SPUR_PRAEFIX,
};
