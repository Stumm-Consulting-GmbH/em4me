// 4T-002348 (Epic 3E-000184): Der Lauf-Stand eines Workflows im Abschnitt
// `workflow` seiner Begleitdatei (Story 4S-001106, AK5 des Tasks).
//
// **Ort nach der Ablage-Regel:** die vorhandene Begleitdatei `<Name>.mdd` neben
// der Workflow-Datei, kein neuer Datei-Typ und kein eigenes Protokoll-Dokument
// (Entscheidung 2d der Konzept-Stufe); der Weg durch die Ablage-Regel steht im
// Lösungs-Kapitel des Tasks und in der Architektur. Der Text der Workflow-Datei
// wird nie angefasst.
//
// **Stufe 2** (4T-002420, Epic 3E-000366, Story 4S-001131): dazu der
// Scharf-Zustand mit der Prüfsumme der Definition (`setArmed`, `armedStatus`),
// der nächste fällige Lauf (`setNextDue`), der verfallene Lauf
// (`recordSkipped`), die Herkunft je Lauf und das Journal des letzten Laufs
// (`recordRun`). Das Schema steht in mdd-store.js an `getWorkflowRun`. Seit
// 4T-002422 dazu `setArmedSchedule`, die Scharf-Schaltung samt erstem Termin in
// einer Änderung.
//
// **Stufe 3** (4T-002460, Epic 3E-000367, Story 4S-001143, Ausführungs-
// Entscheidung 3 der Konzept-Runde 4T-002458): die Herkunft `event` als
// vierter Wert der geschlossenen Liste und je Lauf nach Ereignis das
// auslösende Ereignis `{ type, file?, from?, task? }`; die Pfade werden wie
// das Journal relativ zur Bereichs-Wurzel abgelegt. Seit 4T-002461 (Story
// 4S-001144) dazu `recordEventBrake`: Die Not-Bremse der Ereignis-Läufe nimmt
// den Scharf-Zustand zurück und vermerkt in DERSELBEN Änderung den Grund als
// letzten Lauf (`failed` mit dem Code `eventBrake`, Herkunft `event`, das
// Ereignis, an dem sie griff), damit die Seite «Workflow-Läufe» ihn zeigt.
//
// **Schreibweg nach `writeBlockDataMutation`** (documents/block-data.js):
// Begleitdatei lesen oder leer anlegen, eine defekte nie überschreiben (der
// Pfad kommt in die Menge der ausgesetzten Dokumente, das Fenster bekommt die
// Defekt-Meldung), schreiben mit `ersetzeDateiOderWirf` und Selbst-Schreib-Marke.
// Eine Änderung, die den Container nicht verändert, schreibt nichts.
// 4T-002946 (Weg W19): Seitdem über den gemeinsamen Schreiber der Begleitdatei
// (documents/begleitdatei-schreiber.js), im Platz der Workflow-Datei, verglichen
// und mit erneutem Versuch.
//
// **Ein Schreibfehler ändert das Ergebnis des Laufs nicht:** Der Lauf ist
// geschehen, nur seine Spur fehlt. Antwort `runStateNotSaved`, und der Grund
// geht über den Logger des Hauptprozesses ins Protokoll.
//
// Eigener Zustand: keiner.
'use strict';

const path = require('node:path');
const mddStore = require('../documents/mdd-store');
const { aendereBegleitdatei } = require('../documents/begleitdatei-schreiber');
const selbstSchreib = require('../documents/self-write');
const { isInsideArea } = require('../area/area-path');
const { lookupCommand } = require('../../shared/workflows/workflow-catalog.js');
const { EVENT_TYPES } = require('../../shared/workflows/workflow-event.js');
const { UNGETEILT_GRUENDE } = require('../../shared/workflows/workflow-konstanten.js');
const { definitionsPruefsumme } = require('./workflow-definition-hash.js');

// 4T-000947: dieselbe Instanz wie in der Verdrahtung (Modul-Singleton ueber den
// Require-Cache).
const markSelfWriting = selbstSchreib.merke;

/** Die geschlossene Liste der Lauf-Ergebnisse. */
const RUN_STATUS = Object.freeze(['ok', 'failed', 'stopped', 'canceled']);
/** Die geschlossene Liste der Herkunft eines Laufs (Stufe 2, 2d; Stufe 3: `event`). */
const RUN_ORIGINS = Object.freeze(['manual', 'schedule', 'catch-up', 'event']);
/** Code des letzten Laufs, wenn die Not-Bremse den Workflow entschärft hat (3d). */
const EVENT_BRAKE_CODE = 'eventBrake';
/** Höchstlänge des Aufgaben-Texts eines Ereignisses `task-done`. */
const MAX_AUFGABE = 4096;
/** Die Zustände der Scharf-Schaltung (2e). */
const ARMED_STATUS = Object.freeze({
  armed: 'armed',
  notArmed: 'notArmed',
  definitionChanged: 'definitionChanged',
});
/**
 * Höchstzahl der Journal-Zeilen eines Laufs. Ein Verschieben eines Ordners
 * meldet jede bewegte Datei; darüber wird abgeschnitten und vermerkt, statt den
 * ganzen Lauf-Stand abzuweisen.
 */
const MAX_JOURNAL = 2000;
const MAX_PFAD = 4096;
const CODE_RE = /^[A-Za-z][A-Za-z0-9-]{0,63}$/;

const istObjekt = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// 4T-002545 (Df): Tabelle, Datensatz und Vorgangs-Kennung eines
// Datenbank-Schritts; alle drei oder keine, sonst ungültig (null).
function datenbankAngaben(e) {
  const genannt = ['table', 'record', 'transaction'].filter((f) => e[f] !== undefined);
  if (genannt.length === 0) return {};
  if (genannt.length !== 3) return null;
  const text = (v) => typeof v === 'string' && v !== '' && v.length <= MAX_PFAD;
  if (!text(e.table) || !text(e.record)) return null;
  if (!Number.isSafeInteger(e.transaction) || e.transaction < 1) return null;
  return { table: e.table, record: e.record, transaction: e.transaction };
}

// Eine Journal-Zeile aus dem Fenster: Zeile, Befehl des Katalogs, Pfad; bei
// einem Datenbank-Schritt dazu Tabelle, Datensatz und Vorgangs-Kennung.
// 4T-003400 (Nachtrag Fehler-Release 2): `otherWindow: true`, wenn die Wirkung
// im ungespeicherten Stand eines anderen Fensters liegt; jeder andere Wert fällt weg.
// 4T-003197: `hinweis` nur mit einem Wert der geschlossenen Liste; jeder
// andere Wert entfällt, die Zeile bleibt.
function journalZeile(e) {
  if (!istObjekt(e) || !Number.isInteger(e.line) || e.line < 1) return null;
  if (!lookupCommand(e.command)) return null;
  if (typeof e.path !== 'string' || e.path === '' || e.path.length > MAX_PFAD) return null;
  const datenbank = datenbankAngaben(e);
  if (datenbank === null) return null;
  const zeile = { line: e.line, command: e.command, path: e.path, ...datenbank };
  if (e.otherWindow === true) zeile.otherWindow = true;
  if (UNGETEILT_GRUENDE.includes(e.hinweis)) zeile.hinweis = e.hinweis;
  return zeile;
}

// Ein Pfad des Ereignisses: fehlt (null/undefined) oder ist ein Text in der
// Grenze; sonst ungültig.
function ereignisPfad(p) {
  if (p === undefined || p === null) return { ok: true, wert: null };
  if (typeof p !== 'string' || p === '' || p.length > MAX_PFAD) return { ok: false };
  return { ok: true, wert: p };
}

// Das auslösende Ereignis eines Laufs nach Ereignis (Stufe 3) oder null.
function ereignisAus(e) {
  if (!istObjekt(e) || !EVENT_TYPES.includes(e.type)) return null;
  const file = ereignisPfad(e.file);
  const from = ereignisPfad(e.from);
  if (!file.ok || !from.ok) return null;
  // Das Öffnen eines Bereichs hat keine Datei (3l).
  if (e.type === 'area-opened' && (file.wert !== null || from.wert !== null)) return null;
  const sauber = { type: e.type };
  if (file.wert !== null) sauber.file = file.wert;
  if (from.wert !== null) sauber.from = from.wert;
  if (e.task !== undefined && e.task !== null) {
    if (typeof e.task !== 'string' || e.task.length > MAX_AUFGABE) return null;
    sauber.task = e.task;
  }
  return sauber;
}

/**
 * Prüft die Angaben eines Laufs aus dem Fenster (fail-closed).
 *
 * **Herkunft** (Stufe 2): `manual`, `schedule` oder `catch-up`, seit Stufe 3
 * auch `event`; fehlt sie, gilt `manual`, weil der Start von Hand der einzige
 * Absender ist, der sie nicht mitschickt (der Start der Stufe 1). Ein anderer
 * Wert weist den Lauf ab.
 * **Ereignis** (Stufe 3): Pflicht bei der Herkunft `event` und nur dort
 * erlaubt; `{ type, file?, from?, task? }` mit einem Ereignis des Katalogs.
 * **Journal** (Stufe 2): optional; jede Zeile `{ line, command, path }` mit
 * einem Befehl des Katalogs, sonst wird der Lauf abgewiesen; seit 4T-002545 bei
 * einem Datenbank-Schritt dazu `table`, `record` und `transaction` (Df). Über `MAX_JOURNAL`
 * Zeilen wird abgeschnitten und `journalTruncated` gesetzt.
 *
 * @param {*} run Nutzlast `{ status, line?, code?, startedAt?, origin?, journal?, event? }`.
 * @returns {{status: string, origin: string, line?: number, code?: string,
 *   startedAt?: number, journal?: object[], journalTruncated?: true,
 *   event?: object}|null}
 *   die bereinigten Angaben oder null bei ungültiger Form.
 */
function normalizeRun(run) {
  if (!istObjekt(run)) return null;
  if (!RUN_STATUS.includes(run.status)) return null;
  const sauber = { status: run.status };
  // 4T-002350 (Nachzug vom 2026-10-23): `failed` darf ohne Zeile kommen (`line`
  // fehlt oder ist null), damit ein Befund der ganzen Datei wie «kein
  // workflow-Block» verbucht wird; `stopped` trägt immer eine Zeile, und eine
  // angegebene Zeile muss gültig sein.
  const ohneZeile = run.line === undefined || run.line === null;
  if (run.status === 'stopped' || (run.status === 'failed' && !ohneZeile)) {
    if (!Number.isInteger(run.line) || run.line < 1) return null;
    sauber.line = run.line;
  }
  if (run.status === 'failed') {
    if (typeof run.code !== 'string' || !CODE_RE.test(run.code)) return null;
    sauber.code = run.code;
  }
  if (run.startedAt !== undefined) {
    if (!Number.isFinite(run.startedAt) || run.startedAt < 0) return null;
    sauber.startedAt = run.startedAt;
  }
  const origin = run.origin === undefined ? 'manual' : run.origin;
  if (!RUN_ORIGINS.includes(origin)) return null;
  sauber.origin = origin;
  if (origin === 'event') {
    const ereignis = ereignisAus(run.event);
    if (!ereignis) return null;
    sauber.event = ereignis;
  } else if (run.event !== undefined) {
    return null;
  }
  if (run.journal !== undefined) {
    if (!Array.isArray(run.journal)) return null;
    const zeilen = run.journal.slice(0, MAX_JOURNAL).map(journalZeile);
    if (zeilen.includes(null)) return null;
    ohneIndexUebernehmen(run.journal, zeilen);
    sauber.journal = zeilen;
    if (run.journal.length > MAX_JOURNAL) sauber.journalTruncated = true;
  }
  return sauber;
}

// 4T-003402 (Nachtrag Fehler-Release 2): Ein Schritt `rename` oder `move`
// hat Verweise ohne Endung in Dokumenten stehen lassen, deren Bereichs-Index
// noch aufgebaut wurde; die erste Journal-Zeile des Schritts trägt dann
// `ohneIndex` ({ anzahl, name }). Übernommen wird nur eine gültige Angabe; eine
// ungültige fällt weg, ohne den Lauf abzuweisen, weil sie nur ein Hinweis ist.
// 4T-003456: Ebenso `keinUtf8`, Dokumente ohne UTF-8, deren Verweise blieben.
function ohneIndexUebernehmen(roh, zeilen) {
  zeilen.forEach((zeile, i) => {
    for (const feld of ['ohneIndex', 'keinUtf8']) {
      const o = istObjekt(roh[i]) ? roh[i][feld] : undefined;
      if (!istObjekt(o) || !Number.isSafeInteger(o.anzahl) || o.anzahl < 1) continue;
      if (typeof o.name !== 'string' || o.name.length > MAX_PFAD) continue;
      zeile[feld] = { anzahl: o.anzahl, name: o.name };
    }
  });
}

// Ein absoluter Pfad im Bereich relativ zur Wurzel mit `/`, sonst null.
function imBereichRelativ(root, p) {
  if (!path.isAbsolute(p) || !isInsideArea(root, p)) return null;
  const relativ = path.relative(path.resolve(root), path.resolve(p));
  return relativ === '' ? '.' : relativ.split(path.sep).join('/');
}

/**
 * Bringt die Pfade des Journals und des auslösenden Ereignisses (Stufe 3) in
 * die Form der Begleitdatei: relativ zur Bereichs-Wurzel mit `/`, damit der
 * Lauf-Stand mit dem Bereich umziehen kann. Gemeldet werden absolute Pfade
 * (die Wirkungen der Schritte, die Datei des Ereignisses); ein Pfad außerhalb
 * des Bereichs oder ein relativer weist den Lauf ab (fail-closed).
 *
 * @param {object} run bereinigte Angaben aus `normalizeRun`.
 * @param {string} root Bereichs-Wurzel des sendenden Fensters.
 * @returns {object|null} die Angaben mit relativen Pfaden oder null.
 */
function journalImBereich(run, root) {
  let ergebnis = run;
  if (Array.isArray(run.journal)) {
    const journal = [];
    for (const e of run.journal) {
      const relativ = imBereichRelativ(root, e.path);
      if (relativ === null) return null;
      journal.push({ ...e, path: relativ });
    }
    ergebnis = { ...ergebnis, journal };
  }
  if (run.event) {
    const event = { ...run.event };
    for (const feld of ['file', 'from']) {
      if (event[feld] === undefined) continue;
      const relativ = imBereichRelativ(root, event[feld]);
      if (relativ === null) return null;
      event[feld] = relativ;
    }
    ergebnis = { ...ergebnis, event };
  }
  return ergebnis;
}

/**
 * Der Scharf-Zustand eines Workflows gegen seinen aktuellen Text (2e): scharf
 * nur, wenn die Prüfsumme der Definition zur Scharf-Schaltung passt.
 *
 * @param {{at: string, hash: string}|null} armed Feld `armed` aus `getWorkflowRun`.
 * @param {string} text aktueller Inhalt der Workflow-Datei.
 * @returns {'armed'|'notArmed'|'definitionChanged'}
 */
function armedStatus(armed, text) {
  if (!armed) return ARMED_STATUS.notArmed;
  const hash = definitionsPruefsumme(text);
  return hash !== null && hash === armed.hash ? ARMED_STATUS.armed : ARMED_STATUS.definitionChanged;
}

/**
 * Baut den Schreibweg des Lauf-Stands.
 *
 * @param {object} deps Abhängigkeiten aus main.js.
 * @param {Set<string>} deps.mddSuspendedPaths Ausgesetzte Dokumente (mdd-history.js).
 * @param {(p: string) => string} deps.mddKeyOf Schlüssel eines Dokuments.
 * @param {Function} deps.notifyMddDefect Defekt-Meldung an das auslösende Fenster.
 * @param {() => number} [deps.now] Uhr (für Prüffälle).
 * @returns {{recordRun: Function, setArmed: Function, setArmedSchedule: Function,
 *   setNextDue: Function, recordSkipped: Function, recordEventBrake: Function}}
 */
function createWorkflowRunState(deps) {
  const { mddSuspendedPaths, mddKeyOf, notifyMddDefect } = deps;
  const jetzt = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const nichtGesichert = { ok: false, code: 'runStateNotSaved' };

  // Liest die Begleitdatei, wendet die Änderung an und schreibt sie zurück.
  async function aendere(owner, workflowAbs, aenderung) {
    const absolute = path.resolve(workflowAbs);
    const key = mddKeyOf(absolute);
    if (mddSuspendedPaths.has(key)) {
      console.error('[workflow] Lauf-Stand nicht gesichert, Begleitdatei ausgesetzt:', absolute);
      return nichtGesichert;
    }
    // 4T-002946 (Weg W19): Der Zeitpunkt gilt für jeden Versuch derselbe; die
    // Änderung läuft je Versuch am frisch gelesenen Behälter, Aussetzen und
    // Defekt-Meldung folgen genau einmal nach der Rückkehr.
    const zeit = jetzt();
    try {
      const ausgang = await aendereBegleitdatei(absolute, {
        markSelfWriting,
        aendere: (container) => {
          const vorher = mddStore.serializeContainer(container);
          aenderung(container, zeit);
          return { schreiben: mddStore.serializeContainer(container) !== vorher };
        },
      });
      if (ausgang.ok) return { ok: true };
      if (ausgang.reason === 'defekt') {
        mddSuspendedPaths.add(key);
        notifyMddDefect(owner, absolute, ausgang.error);
        console.error('[workflow] Lauf-Stand nicht gesichert, Begleitdatei defekt:', absolute);
        return nichtGesichert;
      }
      console.error(
        '[workflow] Lauf-Stand nicht gesichert:',
        absolute,
        ausgang.reason || ausgang.error,
      );
      return nichtGesichert;
    } catch (err) {
      console.error('[workflow] Lauf-Stand nicht gesichert:', absolute, err && err.message);
      return nichtGesichert;
    }
  }

  /**
   * Zählt einen Lauf und hält ihn mit Herkunft und Journal als letzten Lauf fest.
   *
   * @param {object|null} owner Fenster des Laufs (Empfänger einer Defekt-Meldung).
   * @param {string} workflowAbs absoluter Pfad der Workflow-Datei.
   * @param {object} run bereinigte Angaben aus `normalizeRun` (Journal-Pfade
   *   aus `journalImBereich`).
   * @returns {Promise<{ok: true}|{ok: false, code: 'runStateNotSaved'}>}
   */
  function recordRun(owner, workflowAbs, run) {
    return aendere(owner, workflowAbs, (container, nowMs) =>
      mddStore.recordWorkflowRun(container, run, nowMs),
    );
  }

  /**
   * Schaltet einen Workflow scharf (`{ hash }` mit der Prüfsumme der Definition
   * aus `definitionsPruefsumme`) oder nimmt die Scharf-Schaltung zurück (null).
   *
   * @param {object|null} owner Fenster (Empfänger einer Defekt-Meldung).
   * @param {string} workflowAbs absoluter Pfad der Workflow-Datei.
   * @param {{hash: string}|null} armed Prüfsumme oder null.
   * @returns {Promise<{ok: true}|{ok: false, code: 'runStateNotSaved'}>}
   */
  function setArmed(owner, workflowAbs, armed) {
    if (armed !== null && !(istObjekt(armed) && mddStore.isWorkflowDefinitionHash(armed.hash))) {
      throw new TypeError('setArmed: { hash } mit SHA-256 hexadezimal oder null erwartet');
    }
    return aendere(owner, workflowAbs, (container, nowMs) =>
      mddStore.setWorkflowArmed(container, armed, nowMs),
    );
  }

  /**
   * Die Scharf-Schaltung als eine Änderung (4T-002422, Entscheidung 2e):
   * `{ hash, nextDue }` setzt Scharf-Zustand und ersten Termin zusammen, null
   * nimmt beide zurück. Eine Änderung statt zweier, damit der Zeitplan-Prüfer
   * nie einen scharfen Stand ohne Termin oder einen Termin ohne Scharf-Zustand
   * zwischen zwei Schreibvorgängen liest.
   *
   * Seit 4T-002463 (Stufe 3) auch für `trigger: event`: `{ hash, nextDue: null }`
   * setzt den Scharf-Zustand ohne Termin und nimmt einen Termin aus einer
   * früheren Zeitplan-Fassung derselben Datei in derselben Änderung zurück.
   *
   * @param {object|null} owner Fenster (Empfänger einer Defekt-Meldung).
   * @param {string} workflowAbs absoluter Pfad der Workflow-Datei.
   * @param {{hash: string, nextDue: (string|null)}|null} schaltung Prüfsumme und
   *   erster Termin als Wanduhr-Zeit (null bei einem Ereignis-Workflow), oder null.
   * @returns {Promise<{ok: true}|{ok: false, code: 'runStateNotSaved'}>}
   */
  function setArmedSchedule(owner, workflowAbs, schaltung) {
    const gueltig =
      schaltung === null ||
      (istObjekt(schaltung) &&
        mddStore.isWorkflowDefinitionHash(schaltung.hash) &&
        (schaltung.nextDue === null || mddStore.isWorkflowWallTime(schaltung.nextDue)));
    if (!gueltig) {
      throw new TypeError('setArmedSchedule: { hash, nextDue } oder null erwartet');
    }
    return aendere(owner, workflowAbs, (container, nowMs) => {
      mddStore.setWorkflowArmed(container, schaltung && { hash: schaltung.hash }, nowMs);
      mddStore.setWorkflowNextDue(container, schaltung ? schaltung.nextDue : null);
    });
  }

  /**
   * Setzt den nächsten fälligen Lauf oder nimmt ihn zurück (null).
   *
   * @param {object|null} owner Fenster (Empfänger einer Defekt-Meldung).
   * @param {string} workflowAbs absoluter Pfad der Workflow-Datei.
   * @param {string|null} nextDue lokale Wanduhr-Zeit `JJJJ-MM-TTTHH:MM` oder null.
   * @returns {Promise<{ok: true}|{ok: false, code: 'runStateNotSaved'}>}
   */
  function setNextDue(owner, workflowAbs, nextDue) {
    if (nextDue !== null && !mddStore.isWorkflowWallTime(nextDue)) {
      throw new TypeError('setNextDue: Wanduhr-Zeit JJJJ-MM-TTTHH:MM oder null erwartet');
    }
    return aendere(owner, workflowAbs, (container) =>
      mddStore.setWorkflowNextDue(container, nextDue),
    );
  }

  /**
   * Vermerkt einen mit `missed: skip` verfallenen Lauf und setzt in derselben
   * Änderung den nächsten künftigen Termin (2d).
   *
   * @param {object|null} owner Fenster (Empfänger einer Defekt-Meldung).
   * @param {string} workflowAbs absoluter Pfad der Workflow-Datei.
   * @param {{due: string, nextDue: string|null}} verfall verfallene Fälligkeit
   *   und nächster Termin, beide als Wanduhr-Zeit.
   * @returns {Promise<{ok: true}|{ok: false, code: 'runStateNotSaved'}>}
   */
  function recordSkipped(owner, workflowAbs, verfall) {
    const gueltig =
      istObjekt(verfall) &&
      mddStore.isWorkflowWallTime(verfall.due) &&
      (verfall.nextDue === null || mddStore.isWorkflowWallTime(verfall.nextDue));
    if (!gueltig) {
      throw new TypeError('recordSkipped: { due, nextDue } als Wanduhr-Zeiten erwartet');
    }
    return aendere(owner, workflowAbs, (container, nowMs) =>
      mddStore.recordWorkflowSkipped(container, verfall, nowMs),
    );
  }

  /**
   * Not-Bremse (4T-002461, 3d): nimmt den Scharf-Zustand zurück und vermerkt den
   * Grund als letzten Lauf, in einer Änderung. Der gebremste Lauf zählt als
   * fehlgeschlagener Lauf mit; er ist angestoßen und vor seinem ersten Schritt
   * angehalten worden.
   *
   * @param {object|null} owner Fenster (Empfänger einer Defekt-Meldung) oder null.
   * @param {string} root Bereichs-Wurzel des Ereignisses.
   * @param {string} workflowAbs absoluter Pfad der Workflow-Datei.
   * @param {{type: string, file?: string|null, from?: string|null, task?: string|null}} event
   *   das Ereignis, an dem die Bremse griff, mit absoluten Pfaden.
   * @returns {Promise<{ok: true}|{ok: false, code: 'runStateNotSaved'}>}
   */
  function recordEventBrake(owner, root, workflowAbs, event) {
    const run = normalizeRun({ status: 'failed', code: EVENT_BRAKE_CODE, origin: 'event', event });
    const imBereich = run ? journalImBereich(run, root) : null;
    if (!imBereich) throw new TypeError('recordEventBrake: Ereignis im Bereich erwartet');
    return aendere(owner, workflowAbs, (container, nowMs) => {
      mddStore.setWorkflowArmed(container, null, nowMs);
      mddStore.recordWorkflowRun(container, imBereich, nowMs);
    });
  }

  return { recordRun, setArmed, setArmedSchedule, setNextDue, recordSkipped, recordEventBrake };
}

module.exports = {
  ARMED_STATUS,
  EVENT_BRAKE_CODE,
  MAX_JOURNAL,
  RUN_ORIGINS,
  RUN_STATUS,
  armedStatus,
  createWorkflowRunState,
  journalImBereich,
  normalizeRun,
};
