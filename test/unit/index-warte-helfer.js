// 4T-003529: Warte-Hilfe für Prüfdateien, die einen Bereichs-Index aufbauen.
//
// Der Aufbau läuft asynchron: Die erste Anfrage antwortet «indexing», und die
// Prüfdatei fragt erneut, bis der Endzustand dasteht. Bis zum 2026-12-27 stand
// dafür in 71 Prüfdateien eine Schleife mit fester Zahl von Versuchen oder mit
// kurzer Frist, meist 500 Versuche zu 10 ms.
// Unter der Last eines vollen Laufs endete sie vor dem Aufbau, und der Fall
// prüfte am Zwischenstand weiter (rot am 2026-12-27: `backlinks`, B-14,
// erwartet «ready», erhalten «indexing»).
//
// Diese Hilfe wartet auf den Zustand statt auf eine Zahl von Versuchen:
//
//   let antwort = backlinksFor(datei);
//   openRoots.add(rootForActiveFile(datei));
//   antwort = await bisIndexSteht(antwort, () => backlinksFor(datei));
//
// **Obergrenze.** Gewartet wird je Aufruf höchstens vier Fünftel der Zeitgrenze
// des laufenden Falls. Danach wirft die Hilfe und nennt den letzten Zustand; ein
// echter Hänger bleibt also rot und zeigt, worauf gewartet wurde. Gezählt wird ab
// dem Aufruf: Hat der Fall davor schon mehr als ein Fünftel seiner Zeit
// verbraucht, endet ein Hänger ebenfalls rot, aber mit «Test timed out».
//
// **Zeitgrenze.** Die Voreinstellung von 5 s lässt unter Last keinen Raum zum
// Warten. Wer diese Hilfe einbindet, bekommt deshalb INDEX_WARTE_ZEITLIMIT als
// Voreinstellung der Datei, für Fälle und für Vor- und Nachbereitungen
// (`beforeEach`, `beforeAll`), die ebenfalls auf den Index warten. Eine eigene Angabe der Datei oder des Falls gilt
// vor, weil sie nach den Einbindungen läuft.
import { TestRunner, vi } from 'vitest';
import { INDEX_WARTE_ZEITLIMIT } from '../zeitlimits.js';

vi.setConfig({ testTimeout: INDEX_WARTE_ZEITLIMIT, hookTimeout: INDEX_WARTE_ZEITLIMIT });

const ABSTAND_MS = 10;

const bautNoch = (antwort) => !!antwort && antwort.status === 'indexing';

function alsText(antwort) {
  try {
    return String(JSON.stringify(antwort)).slice(0, 300);
  } catch {
    return String(antwort);
  }
}

/**
 * Fragt erneut, bis der Index nicht mehr aufgebaut wird, gleich mit welchem
 * Endzustand («ready», «oversized», «error»); den prüft der Fall selbst.
 *
 * @param {object} antwort Antwort der ersten Anfrage.
 * @param {() => object|Promise<object>} frage Stellt die Anfrage erneut.
 * @param {object} [opts]
 * @param {(antwort: object) => boolean} [opts.baut] Läuft der Aufbau laut dieser
 *   Antwort noch? Vorgabe: `status` ist «indexing».
 * @param {number} [opts.frist] Obergrenze in Millisekunden, allein für die
 *   Prüffälle der Hilfe und für Aufrufe außerhalb eines Falls.
 * @returns {Promise<object>} Die erste Antwort nach dem Aufbau.
 */
export async function bisIndexSteht(antwort, frage, opts = {}) {
  const baut = opts.baut || bautNoch;
  const fall = TestRunner.getCurrentTest();
  const frist = opts.frist ?? ((fall && fall.timeout) || INDEX_WARTE_ZEITLIMIT) * 0.8;
  const beginn = performance.now();
  let stand = antwort;
  let fragen = 1;
  const abbruch = (grund) =>
    new Error(
      `Der Index steht nach ${Math.round(performance.now() - beginn)} ms und ${fragen} Anfragen noch nicht` +
        `${grund}. Letzter Stand: ${alsText(stand)}`,
    );
  while (baut(stand)) {
    if (performance.now() - beginn >= frist) throw abbruch('');
    await new Promise((resolve) => setTimeout(resolve, ABSTAND_MS));
    // Ein beendeter Fall fragt nicht weiter: Seine Ordner sind womöglich schon
    // gelöscht, und eine Anfrage legte dort einen neuen Index an.
    if (fall && fall.result && fall.result.state !== 'run') throw abbruch(' (Fall schon beendet)');
    stand = await frage();
    fragen++;
  }
  return stand;
}
