// 4T-002946 (Weg W19): Der eine Schreiber der Begleitdatei eines Dokuments.
//
// Die Begleitdatei (`.mdd`, gleicher Grundname wie das Dokument) trägt
// Historie, Notiz, Block-Daten, Teil-Katalog und Lauf-Stand eines Workflows.
// Sechs Wege lesen sie, ändern den Behälter und schreiben ihn zurück. Sie alle
// gehen über `aendereBegleitdatei`: Lesen, `parseContainer`, Änderung am
// Behälter, `serializeContainer` und das verglichene Schreiben stehen damit
// genau einmal im Haus.
//
// **Reihe.** Geschrieben wird im Platz der Begleitdatei (`imPlatz`): Die
// Platz-Regel der Schreib-Reihe (`platzText`) führt die Endung `.mdd` und
// jede Markdown-Endung auf denselben Platz, für ein Markdown-Dokument ist es
// also sein eigener. Hält die laufende Arbeit den Platz
// des Dokuments schon (Speichern, Abhaken, Ersetzen im Bereich, Lauf eines
// Workflows), läuft der Schreiber darin; sonst nimmt er ihn selbst. Wer ein
// Dokument mit anderer Endung hält, nennt den Platz der Begleitdatei mit
// (`mitBegleitdatei` in schreib-reihe.js). Ein fremder gehaltener Platz lässt
// `imPlatz` werfen; das ist ein Fehler der Verdrahtung und kein Zustand der
// Datei.
//
// **Erneuter Versuch.** Bis zu drei Versuche über `mitErneutemVersuch`, je mit
// frischem Lesen. Die Änderung `aendere(container)` läuft dabei unter
// Umständen mehrfach und arbeitet nur am übergebenen Behälter (Auflage 1 der
// Steuerung): kein Schreiben, kein Ereignis, kein Rundruf, kein Zustand im
// Speicher. Jede Folge nach außen (Aussetzen, Meldung einer defekten Datei,
// Rundruf, Zustand im Speicher) tritt beim Aufrufer nach der Rückkehr ein,
// genau einmal.
//
// **Fehlende Datei.** Verglichen wird gegen den gelesenen Rohtext; fehlt die
// Datei, gegen den leeren Text. `saveGuard.istKonflikt` meldet bei fehlender
// Datei keinen Zusammenstoß (die Neuanlage gelingt), eine inzwischen fremd
// angelegte Datei mit Inhalt dagegen schon (sie wird neu gelesen und nicht
// still überschrieben). Mit `anlegen: false` entsteht keine Datei.
//
// **Defekte Datei.** Eine Begleitdatei, die sich nicht auslegen lässt, wird nie
// überschrieben; der Ausgang `defekt` geht ohne Schreiben an den Aufrufer.
//
// Ausgänge: `{ ok: true, geschrieben, container, wert }` oder `{ ok: false,
// reason }` mit `reason` aus `fehlt`, `defekt` (dazu `error`), `lesefehler`
// (dazu `code`, `error`), `collision`, `busy`, `definitionAbgewiesen`; ein
// Schreibfehler kommt als `{ ok: false, code, error }` ohne `reason`.
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { MDD_EXT } = require('../../shared/markdown-data-family.js');
const mddStore = require('./mdd-store');
const { imPlatz, ersetzeVerglichen, mitErneutemVersuch } = require('./schreib-reihe');

// Begleitdatei zum Dokument: gleicher Grundname, Endung .mdd (wie `mddPathFor`
// in mdd-history.js und document-parts-io.js).
function begleitdateiVon(dokumentPfad) {
  const teile = path.parse(dokumentPfad);
  return path.join(teile.dir, `${teile.name}${MDD_EXT}`);
}

async function liesRoh(mddPfad) {
  try {
    return { roh: await fs.readFile(mddPfad, 'utf8') };
  } catch (err) {
    if (err && err.code === 'ENOENT') return { roh: null };
    return { fehler: err };
  }
}

/**
 * Liest die Begleitdatei eines Dokuments, ändert ihren Behälter und schreibt
 * ihn verglichen zurück, im Platz der Begleitdatei.
 *
 * @param {string} dokumentPfad Absoluter Pfad des Dokuments (nicht der `.mdd`).
 * @param {object} opts
 * @param {(container: object) => (void|{schreiben?: boolean, wert?: any})} opts.aendere
 *   Änderung am übergebenen Behälter, ohne Wirkung nach außen; läuft je
 *   Versuch einmal. `schreiben: false` heißt, es ist nichts zu schreiben.
 * @param {boolean} [opts.anlegen=true] Darf eine fehlende Begleitdatei
 *   entstehen? Ohne sie endet der Weg mit `reason: 'fehlt'`.
 * @param {Function} [opts.markSelfWriting] wie bei `ersetzeVerglichen`.
 * @returns {Promise<object>} Ausgang (Kopf-Kommentar).
 */
async function aendereBegleitdatei(dokumentPfad, opts) {
  if (typeof dokumentPfad !== 'string' || dokumentPfad === '') {
    throw new TypeError('aendereBegleitdatei: Pfad des Dokuments fehlt');
  }
  const { aendere, anlegen = true, markSelfWriting } = opts || {};
  if (typeof aendere !== 'function') {
    throw new TypeError('aendereBegleitdatei: aendere ist kein Rückruf');
  }
  const mddPfad = begleitdateiVon(dokumentPfad);
  // Der Platz der Begleitdatei, nicht der des Dokuments: Für jede
  // Markdown-Endung ist er derselbe, für ein Dokument mit anderer Endung (über
  // «Alle Dateien» geöffnet) läge die Begleitdatei sonst in einem fremden
  // Platz, und das Schreiben würfe (Zweitblick Runde 2).
  return imPlatz(mddPfad, () =>
    mitErneutemVersuch({
      lesen: () => liesRoh(mddPfad),
      planen: (stand) => {
        if (stand.fehler) {
          const err = stand.fehler;
          return {
            ok: false,
            reason: 'lesefehler',
            code: err.code,
            error: err && err.message ? err.message : String(err),
          };
        }
        if (stand.roh === null && !anlegen) return { ok: false, reason: 'fehlt' };
        let container = mddStore.emptyContainer();
        if (stand.roh !== null) {
          const parsed = mddStore.parseContainer(stand.roh);
          if (!parsed.ok) return { ok: false, reason: 'defekt', error: parsed.error };
          container = parsed.container;
        }
        const antwort = aendere(container) || {};
        // Die Änderung läuft synchron; eine Zusage hier würde nicht abgewartet,
        // und was die Änderung nach ihrem ersten Warten am Behälter tut, ginge
        // verloren.
        if (typeof antwort.then === 'function') {
          throw new TypeError(
            'aendereBegleitdatei: aendere liefert eine Zusage, erwartet ist ein Ergebnis',
          );
        }
        return { container, schreiben: antwort.schreiben !== false, wert: antwort.wert };
      },
      schreiben: async (plan, stand) => {
        const ergebnis = {
          ok: true,
          geschrieben: false,
          container: plan.container,
          wert: plan.wert,
        };
        if (!plan.schreiben) return ergebnis;
        const ausgang = await ersetzeVerglichen(
          mddPfad,
          mddStore.serializeContainer(plan.container),
          { erwartet: stand.roh === null ? '' : stand.roh, markSelfWriting },
        );
        if (!ausgang || ausgang.ok !== true) return ausgang;
        return { ...ergebnis, geschrieben: true };
      },
    }),
  );
}

/**
 * Die Fehlerform `{ ok: false, error }` der Kanäle, die sie heute schon so
 * liefern (Notiz und Block-Daten): ein Zusammenstoß nach drei Versuchen und
 * eine belegte Schreib-Sperre tragen dazu `code: 'collision'` bzw.
 * `code: 'busy'` (Vorbild `angabenErgebnis` in books/angaben.js).
 *
 * @param {object} ausgang Ausgang mit `ok: false` aus `aendereBegleitdatei`.
 * @returns {{ok: false, error: string, code?: string}}
 */
function alsFehlerAntwort(ausgang) {
  const reason = ausgang && ausgang.reason;
  if (['collision', 'busy', 'keinUtf8'].includes(reason))
    return { ok: false, error: reason, code: reason };
  if (reason === 'definitionAbgewiesen') {
    const code = ausgang.urteil && ausgang.urteil.code;
    return { ok: false, error: reason, code: code || 'defineNichtErlaubt' };
  }
  return { ok: false, error: (ausgang && (ausgang.error || reason)) || 'unbekannt' };
}

module.exports = { aendereBegleitdatei, alsFehlerAntwort, begleitdateiVon };
