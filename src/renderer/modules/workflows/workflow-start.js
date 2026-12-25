// 4T-002349 (Epic 3E-000184): Der Start eines Workflows im Fenster.
//
// Alle Start-Wege laufen hier zusammen: Kommando-Palette samt Statusleiste,
// Kontextmenü und Tastenkürzel (workflow-commands.js), der Knopf «Starten» über
// dem Block (workflow-start-knopf.js), das Menü und das Bereichs-Panel
// (4T-002355) und die Seite «Workflow-Läufe» (4T-002350).
//
// **Abfolge** (Plan des Tasks, Abschnitt 1):
//   1. Höchstens ein Lauf je Fenster (A2); ein zweiter Start wird mit Hinweis
//      abgewiesen. Die Sperre sitzt vor dem ersten `await`.
//   2. Vorbereitung des ganzen Aufruf-Baums **vor dem ersten Schritt**
//      (Entscheidung der Sitzung vom 2026-10-23, E2, im Rahmen der
//      freigegebenen Stories): je Datei Prüfen vor Laufen (G6, dieselbe Prüfung
//      wie die Kopfzeile), Eingabe-Dialoge der Befehls-Zeilen und der
//      eingesetzten Vorlagen (G5, S-a) mit einer gemeinsamen Antwort-Liste,
//      Füllen über `prepareRun`; danach die aufgerufenen Workflows ebenso. Ein
//      Kreis über mehrere Workflows ist ein Selbstaufruf (E5), ein gleicher Name
//      zweier Workflows ein Befund «mehrdeutig» (E1).
//   3. Der Lauf über den Ablauf-Kern `src/shared/workflows/workflow-runner.js`.
//   4. Lauf-Stand je gelaufener Datei über `workflow:recordRun` (4T-002348; ein
//      fremder Workflow bekommt keinen, 4T-002426, workflow-fremd.js) und
//      der Hinweis in der Statusleiste; danach die Meldung an die Seite
//      «Workflow-Läufe» mit demselben Ergebnis (4T-002350, workflow-lauf-stand.js).
//
// **Lauf nach Zeitplan** (4T-002421, Story 4S-001132): Der Empfänger im Fenster
// (workflow-zeitplan-lauf.js) startet mit der Herkunft `schedule` oder
// `catch-up`. Ein solcher Lauf hat keinen Zuschauer: Eine offene Eingabe — auch
// aus einer mit `from-template` eingesetzten Vorlage, die das Prüfen vor Laufen
// nicht sieht — und die Befehle `confirm` und `delete` beenden ihn vor dem
// ersten Schritt mit dem Befund `manualOnly`, ohne Dialog. Alle übrigen Regeln
// gelten wie beim Start von Hand. Mit dem Lauf-Stand gehen Herkunft und Journal
// an den Hauptprozess; das Journal sammelt die Pfade, die die Schritte als
// berührt melden. `notify` und ein Fehlschlag gehen bei ihm zusätzlich als
// Benachrichtigung des Betriebssystems hinaus (4T-002423,
// workflow-benachrichtigung.js).
//
// **Lauf nach Ereignis** (4T-002460, Epic 3E-000367, Story 4S-001143): Der
// Empfänger (workflow-zeitplan-lauf.js) startet mit der Herkunft `event` und
// dem auslösenden Ereignis `{ type, file, from, task }`. Unbeaufsichtigt wie
// ein Lauf nach Zeitplan (Ausführungs-Entscheidung 4); die Platzhalter nach 3l:
// `{{file}}` ist die Datei des Ereignisses (bei `file-moved` der neue Pfad,
// bei `area-opened` leer), `{{from}}` der alte Pfad bei `file-moved`,
// `{{task}}` der Aufgaben-Text bei `task-done`, die Pfade wurzel-relativ wie
// `{{file}}` beim Start von Hand. Herkunft und Ereignis gehen mit dem
// Lauf-Stand an den Hauptprozess, auch für aufgerufene Workflows.
//
// **Pflege-Befehle** (4T-002424, Regeln P1 und P4): Enthält der vorbereitete
// Lauf samt aufgerufener Workflows ein `delete`, nennt **eine** Bestätigung
// vor dem ersten Schritt alle Ziele mit Pfad; «Nein» lässt keinen Schritt
// laufen und verbucht `canceled`; seit 4T-002545 nennt sie ebenso die Ziele
// jedes `db-delete` mit Tabelle und Datensatz (D3). Vor jedem `delete` schließt
// das Fenster seine Reiter auf das Ziel. `confirm` stellt seine Frage im Lauf mit «Ja» und
// «Nein». Beides gibt es nur beim Start von Hand; ein Lauf nach Zeitplan ist
// schon in der Vorbereitung abgewiesen.
//
// **Skript-Schritt** (4T-002465, Story 4S-001149, Entscheidungen 3h und 3n):
// `script` und `if-script` laufen über `skriptLauf` in der Sandbox der
// Skript-Blöcke (`query/script-sandbox-lauf.js`), mit derselben Abschottung,
// Lese-Schnittstelle, Zeitgrenze und Warteschlange wie ein Skript-Block in der
// Ansicht. Den Daten-Abzug liefert derselbe Kanal wie dort, mit der
// Workflow-Datei als aktuellem Dokument. Unmittelbar vor jedem Skript fragt der
// Lauf die Einstellung «Skript-Blöcke ausführen» erneut ab (fail-closed, AK7
// der Story): Wurde sie seit dem Prüfen ausgeschaltet, schlägt der Schritt mit
// `scriptsDisabled` fehl. Das Ergebnis ist der Rückgabe-Wert des Skripts, gibt
// es keinen, der Text seiner Ausgabe über `pq.out`.
//
// **Welcher Text:** der übergebene (der Stand im Editor beim Knopf), sonst der
// ungespeicherte Stand eines in diesem Fenster geöffneten Reiters, sonst die
// Datei; Start und Prüf-Anzeige sehen so denselben Stand.
//
// Kommando-Ausführung und Makro-Ablauf kommen über `initWorkflowStart` herein
// (Verdrahtung aus macros.js), nicht über Importe.
'use strict';

import { intlLocale, t } from '../../i18n.js';
import { api } from '../app/api.js';
import { activeTab, state } from '../app/app-state.js';
import { paneEditors } from '../editor/editor.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { findOpenTab } from '../task-query-actions.js';
import { collectAnswers, folderDisplayFor, templateDocumentContext } from '../templates.js';
import { showStatusbarHint } from '../views/views.js';
import { getWorkflowFolderList } from './workflow-folder-list.js';
import { verbucheLaufStand } from './workflow-fremd.js';
import { isPerspectiveScriptsEnabled } from '../query/perspective-script-view.js';
import {
  SCRIPT_RUN_TIMEOUT_MS,
  runInScriptSandbox,
  scriptOutputText,
} from '../query/script-sandbox-lauf.js';
import { ABBRUCH_MS, meldeEnde, meldeNotify } from './workflow-benachrichtigung.js';
import { initWorkflowStatusleiste } from './workflow-statusleiste.js';
// 4T-003402 (Nachtrag Fehler-Release 2): übersprungene Dokumente des Verweis-Nachzugs.
import { vermerkeOhneIndex } from './workflow-hinweis-ohne-index.js';
import { einsetzen } from './workflow-lauf-texte.js';
import { neueUngeteiltHinweise } from './workflow-hinweis-ungeteilt.js';
import { ZEITPLAN_HERKUNFT, laufVerbucht } from './workflow-lauf-stand.js';
import { aktuelleRueckfragen, pruefeWorkflow } from './workflow-pruefung.js';
import {
  bestaetigeLoeschZiele,
  flushPendingBuffers,
  frageJaNein,
  runWindowAction,
  schliesseVorDemLoeschen,
} from './workflow-window.js';
import { MD_EXT_RE } from '../../../shared/markdown/link-scan.js';
import { pathCompareKey } from '../../../shared/platform.js';
import { toLogicalName } from '../../../shared/subpages.js';
import {
  MANUAL_ONLY_COMMANDS,
  prepareRun,
  templateInputs,
  templateRefs,
  workflowInputs,
} from '../../../shared/workflows/workflow-core.js';
import {
  UNGETEILT_GRUENDE,
  WORKFLOWS_EXTENSION_ID,
} from '../../../shared/workflows/workflow-konstanten.js';
import {
  MAX_CALL_DEPTH,
  dbDeleteTargets,
  deleteTargets,
  deletesAreaRoot,
  runWorkflow,
} from '../../../shared/workflows/workflow-runner.js';

// Wirkungen, die keine Datei verändern, gehören nicht ins Journal.
const UNBERUEHRT = Object.freeze(['unchanged', 'opened', 'closed']);
/** Die Herkunft eines Laufs nach Ereignis (4T-002460). */
const EREIGNIS_HERKUNFT = 'event';
/** Herkünfte ohne Zuschauer; sie gehen mit dem Lauf-Stand mit. */
const UNBEAUFSICHTIGTE_HERKUNFT = Object.freeze([...ZEITPLAN_HERKUNFT, EREIGNIS_HERKUNFT]);

let verdrahtung = {
  executeCommand: () => false,
  runMacro: async () => ({ ok: false, reason: 'unknown' }),
};
let laufName = null;

/**
 * Nimmt Kommando-Ausführung und Makro-Ablauf entgegen.
 *
 * @param {{executeCommand?: Function, runMacro?: Function}} w
 */
export function initWorkflowStart(w) {
  verdrahtung = { ...verdrahtung, ...(w || {}) };
  // 4T-002423: das Statusleisten-Element «Workflows» öffnet die Seite über
  // dieselbe Kommando-Ausführung.
  initWorkflowStatusleiste({ executeCommand: (id) => verdrahtung.executeCommand(id) });
}

/** @returns {boolean} läuft in diesem Fenster gerade ein Workflow? */
export function laeuftWorkflow() {
  return laufName !== null;
}

function dateiName(pfad) {
  return String(pfad).split(/[\\/]/).pop() || '';
}

// Pfade vergleichen; ohne Rücksicht auf Groß- und Kleinschreibung, weil
// derselbe Ort aus Reiter und Ordner-Liste verschieden geschrieben sein kann.
function gleicherPfad(a, b) {
  const norm = (p) => String(p).replace(/\\/g, '/').toLowerCase();
  return norm(a) === norm(b);
}

// 4T-002889: Der Pfad einer Workflow-Datei nach dem Umräumen der Wurzel in
// den Unterordner (`rename . <Ziel> allow-root`): unter `root` wird er auf
// `newRoot` umgeschrieben, jeder andere bleibt.
// 4T-002889 (Review Runde 1, Nr. 7): Groß- und Kleinschreibung nach der
// zentralen Auskunft der Plattform (`pathCompareKey`), unter Linux also genau.
function pfadNachUmraeumen(pfad, ende) {
  const norm = (p) => String(p).replace(/\\/g, '/');
  const wurzel = norm(ende.root).replace(/\/+$/, '');
  const p = norm(pfad);
  if (!pathCompareKey(p).startsWith(pathCompareKey(`${wurzel}/`))) return pfad;
  const neu = norm(ende.newRoot).replace(/\/+$/, '');
  const ergebnis = neu + p.slice(wurzel.length);
  return String(pfad).includes('\\') ? ergebnis.replace(/\//g, '\\') : ergebnis;
}

// 4T-002889 (Auflage 2 der Antwort 1): Vor dem Schließen der Reiter fragt der
// Lauf das Recht «Definition ändern» ab, damit ein abgewiesener `delete` keinen
// Reiter schließt. Antwort ist der Fehlschlag des Schritts oder null; ohne
// Antwort des Kanals entscheidet der Schritt im Hauptprozess allein.
async function rechtVorDemLoeschen(step) {
  if (!state.areaPath || typeof api.areaEingriffPruefen !== 'function') return null;
  const rel = String(step.args[0]).replace(/\\/g, '/');
  let antwort;
  try {
    antwort = await api.areaEingriffPruefen(`${state.areaPath}/${rel}`);
  } catch {
    return null;
  }
  if (!antwort || antwort.ok || !antwort.fehlschlag) return null;
  const { code, detail } = antwort.fehlschlag;
  return { ok: false, line: step.line, keyword: step.keyword, code, detail: detail || {} };
}

function hinweis(key, text, fehler, dauer) {
  showStatusbarHint(key, { text, error: fehler, duration: dauer });
}

// Der Stand einer Datei: ungespeicherter Reiter dieses Fensters vor der Platte.
async function leseText(pfad) {
  const offen = findOpenTab(pfad);
  if (offen) {
    const aktiv = state.panes[offen.paneIdx].activeIndex === offen.tabIdx;
    const view = aktiv ? paneEditors[offen.paneIdx] : null;
    return view ? view.state.doc.toString() : String(offen.tab.content ?? '');
  }
  try {
    const daten = await api.readFile(pfad);
    return daten && daten.ok ? daten.content : null;
  } catch (err) {
    console.warn('[Workflows] Datei nicht lesbar:', pfad, err && err.message);
    return null;
  }
}

// Text der Zwischenablage zum Start des Laufs (4T-002424, Story 4S-001136);
// leer, wenn sie leer oder nicht lesbar ist — das ist kein Fehlschlag.
function zwischenablage() {
  try {
    const text = typeof api.clipboardReadText === 'function' ? api.clipboardReadText() : '';
    return typeof text === 'string' ? text : '';
  } catch (err) {
    console.warn('[Workflows] Zwischenablage nicht lesbar:', err && err.message);
    return '';
  }
}

// Kontext des aktiven Dokuments für die Befehls-Zeilen (S-b), mit der
// Zwischenablage einmal je Lauf wie die Uhrzeit. Bei einem Lauf nach Ereignis
// tragen `file`, `from` und `task` die Werte des Ereignisses (3l).
function laufKontext(ereignis = null) {
  const tab = activeTab();
  const pfad = tab && tab.path ? tab.path : '';
  const basis = pfad ? dateiName(pfad).replace(MD_EXT_RE, '') : '';
  const kontext = {
    ...templateDocumentContext(),
    title: basis ? toLogicalName(basis) : '',
    folder: pfad ? folderDisplayFor(api.dirname(pfad)) : '',
    nowMs: Date.now(),
    locale: intlLocale(),
    clipboard: zwischenablage(),
  };
  if (!ereignis) return kontext;
  return {
    ...kontext,
    file: ereignis.file ? folderDisplayFor(ereignis.file) : '',
    from: ereignis.from ? folderDisplayFor(ereignis.from) : '',
    task: typeof ereignis.task === 'string' ? ereignis.task : '',
  };
}

// Das auslösende Ereignis in der Form von `normalizeRun`, mit absoluten
// Pfaden; der Hauptprozess legt sie relativ ab.
function laufEreignis(ereignis) {
  const e = { type: ereignis.type };
  if (ereignis.file) e.file = ereignis.file;
  if (ereignis.from) e.from = ereignis.from;
  if (typeof ereignis.task === 'string') e.task = ereignis.task;
  return e;
}

async function leseVorlagen(refs) {
  const texte = {};
  for (const ref of refs) {
    if (Object.prototype.hasOwnProperty.call(texte, ref.path)) continue;
    let antwort = null;
    try {
      antwort = await api.templatesRead(ref.path);
    } catch (err) {
      console.warn('[Workflows] Vorlage nicht lesbar:', ref.path, err && err.message);
    }
    texte[ref.path] = antwort && antwort.ok ? antwort.content : null;
  }
  return texte;
}

// Stellt die noch offenen Fragen; false bei Abbruch eines Dialogs. Ohne
// Zuschauer (Lauf nach Zeitplan) wird nie gefragt: Die erste offene Eingabe
// kommt als `{ offen }` zurück.
async function frage(inputs, lage) {
  const { antworten } = lage;
  const offen = inputs.filter((i) => !Object.prototype.hasOwnProperty.call(antworten, i.key));
  if (offen.length === 0) return true;
  if (lage.unbeaufsichtigt) return { offen: offen[0] };
  const neu = await collectAnswers(offen);
  if (neu === null) return false;
  Object.assign(antworten, neu);
  return true;
}

// Zeile, an der eine Eingabe entsteht: der Schritt, der sie trägt, oder die
// Zeile, die die Vorlage einsetzt.
function zeileDerEingabe(key, steps, refs, vorlagen) {
  const schritt = steps.find((s) => workflowInputs([s]).some((i) => i.key === key));
  if (schritt) return schritt.line;
  const ref = (refs || []).find((r) =>
    templateInputs([r], vorlagen, {}).inputs.some((i) => i.key === key),
  );
  return ref ? ref.line : null;
}

function ohneZuschauer(name, pfad, line, detail) {
  return { fehler: befundEnde(name, pfad, { line, code: 'manualOnly', detail }) };
}

function befundEnde(name, pfad, befund) {
  return {
    status: 'failed',
    befund: true,
    workflow: name,
    path: pfad,
    line: typeof befund.line === 'number' ? befund.line : null,
    code: befund.code,
    detail: befund.detail || {},
  };
}

// Bereitet einen `workflow`-Schritt vor: Ziel über die Ordner-Liste, Tiefe,
// Kreis, dann die Datei selbst.
async function bereiteUnter(plan, step, lage) {
  const zielName = String(step.args[0]).trim();
  const befund = (code, detail) => ({
    fehler: befundEnde(plan.name, plan.path, { line: step.line, code, detail }),
  });
  if (lage.ebene + 1 >= MAX_CALL_DEPTH) {
    return befund('depthExceeded', { name: zielName, max: MAX_CALL_DEPTH });
  }
  const treffer = lage.liste.filter((w) => w.name === zielName);
  if (treffer.length === 0) return befund('workflowUnknown', { name: zielName });
  if (treffer.length > 1) return befund('workflowAmbiguous', { name: zielName });
  const ziel = treffer[0].absPath;
  const kette = [...lage.kette, plan.path];
  if (kette.some((p) => gleicherPfad(p, ziel))) return befund('selfCall', { name: zielName });
  const text = await leseText(ziel);
  const unter =
    text === null
      ? {
          fehler: {
            status: 'failed',
            workflow: zielName,
            line: null,
            code: 'fileMissing',
            detail: { path: zielName },
          },
        }
      : await bereite(ziel, text, { ...lage, kette, ebene: lage.ebene + 1 });
  if (!unter.fehler) return unter;
  return {
    fehler: {
      status: 'failed',
      workflow: plan.name,
      path: plan.path,
      line: step.line,
      code: 'workflowFailed',
      detail: { name: unter.fehler.workflow, inner: unter.fehler },
    },
  };
}

// Bereitet eine Datei vor. Ergebnis: { plan }, { abbruch: true } oder { fehler }.
async function bereite(pfad, text, lage) {
  const analyse = pruefeWorkflow(text, { fileName: dateiName(pfad) });
  if (!analyse.isWorkflow) {
    const name = dateiName(pfad).replace(MD_EXT_RE, '');
    return { fehler: { status: 'failed', workflow: name, line: null, code: 'notWorkflow' } };
  }
  const { name } = analyse.meta;
  if (!analyse.ok) return { fehler: befundEnde(name, pfad, analyse.findings[0]) };
  if (lage.unbeaufsichtigt) {
    const nurVonHand = analyse.steps.find((s) => MANUAL_ONLY_COMMANDS.includes(s.keyword));
    if (nurVonHand) {
      return ohneZuschauer(name, pfad, nurVonHand.line, { keyword: nurVonHand.keyword });
    }
  }
  const befehle = await frage(workflowInputs(analyse.steps), lage);
  if (befehle === false) return { abbruch: true };
  if (befehle.offen) {
    const zeile = zeileDerEingabe(befehle.offen.key, analyse.steps, [], {});
    return ohneZuschauer(name, pfad, zeile, { placeholder: befehle.offen.kind });
  }
  const bezuege = templateRefs(analyse.steps, lage.kontext, lage.antworten);
  if (bezuege.findings.length > 0) return { fehler: befundEnde(name, pfad, bezuege.findings[0]) };
  const vorlagen = await leseVorlagen(bezuege.refs);
  const eingaben = templateInputs(bezuege.refs, vorlagen, lage.antworten);
  if (eingaben.findings.length > 0) return { fehler: befundEnde(name, pfad, eingaben.findings[0]) };
  const vorlagenFragen = await frage(eingaben.inputs, lage);
  if (vorlagenFragen === false) return { abbruch: true };
  if (vorlagenFragen.offen) {
    const key = vorlagenFragen.offen.key;
    const zeile = zeileDerEingabe(key, analyse.steps, bezuege.refs, vorlagen);
    return ohneZuschauer(name, pfad, zeile, { placeholder: vorlagenFragen.offen.kind });
  }
  const gefuellt = prepareRun(analyse.steps, lage.kontext, lage.antworten, vorlagen, {
    ownName: name,
    ...aktuelleRueckfragen(),
  });
  if (!gefuellt.ok) return { fehler: befundEnde(name, pfad, gefuellt.findings[0]) };
  const plan = { path: pfad, name, steps: gefuellt.steps, children: {} };
  for (const step of gefuellt.steps) {
    if (step.keyword !== 'workflow') continue;
    const unter = await bereiteUnter(plan, step, lage);
    if (!unter.plan) return unter;
    plan.children[step.line] = unter.plan;
  }
  return { plan };
}

// Lauf-Stand in der Form von `normalizeRun` (4T-002348). Die Herkunft geht
// nur bei einem unbeaufsichtigten Lauf mit, weil der Hauptprozess ohne Angabe
// `manual` setzt (4T-002420), bei einem Lauf nach Ereignis dazu das Ereignis
// (4T-002460); das Journal, sobald der Lauf Schritte hatte.
function laufStand(ergebnis, startedAt, extra = {}) {
  const run = { status: ergebnis.status, startedAt };
  if (ergebnis.status !== 'ok' && typeof ergebnis.line === 'number') run.line = ergebnis.line;
  if (ergebnis.status === 'failed') run.code = ergebnis.code;
  if (UNBEAUFSICHTIGTE_HERKUNFT.includes(extra.origin)) run.origin = extra.origin;
  if (extra.origin === EREIGNIS_HERKUNFT && extra.ereignis) {
    run.event = laufEreignis(extra.ereignis);
  }
  if (Array.isArray(extra.journal)) run.journal = extra.journal;
  return run;
}

// 4T-002350: Nach dem Schreiben bekommt die Seite «Workflow-Läufe» das Ergebnis,
// aus dem auch der Hinweis entsteht; eine abgewiesene Antwort des Hauptprozesses
// geht wie ein Fehler in die Konsole.
async function merke(pfad, run, ergebnis = null) {
  await verbucheLaufStand(pfad, run); // 4T-002426: ein fremder Workflow ohne Lauf-Stand
  laufVerbucht(pfad, run, ergebnis);
}

async function workflowListe() {
  try {
    const liste = await getWorkflowFolderList();
    return liste && Array.isArray(liste.workflows) ? liste.workflows : [];
  } catch (err) {
    console.warn('[Workflows] Liste des Workflow-Ordners nicht lesbar:', err && err.message);
    return [];
  }
}

// Das Journal eines Laufs (2g): je Workflow-Datei die Pfade, die ein Schritt
// als berührt meldet, mit Zeile und Befehl. Ein Fenster-Handgriff meldet seine
// Wirkung erst nach seiner Ausführung; er gehört zur Datei des Schritts davor.
// 4T-003400 (Nachtrag Fehler-Release 2): Eine Wirkung im ungespeicherten Stand
// eines anderen Fensters (`via: 'otherBuffer'`) trägt im Journal
// `otherWindow: true`, und ihr Pfad reist mit jedem weiteren Schritt desselben
// Laufs mit, damit `copy` und `move` im Hauptprozess diesen Stand kennen.
function neuesJournal() {
  const jeDatei = new Map();
  const fremdGeaendert = new Set();
  let letzteDatei = null;
  const meldeUngeteilt = neueUngeteiltHinweise();
  function vermerke(pfad, antwort) {
    const wirkung = antwort && antwort.ok ? antwort.effect : null;
    if (!wirkung || !Array.isArray(wirkung.paths) || UNBERUEHRT.includes(wirkung.kind)) return;
    if (!jeDatei.has(pfad)) jeDatei.set(pfad, []);
    // 4T-002545 (Df): ein Datenbank-Schritt nennt Tabelle, Datensatz und Vorgangs-Kennung.
    const datenbank =
      wirkung.kind === 'db'
        ? { table: wirkung.table, record: wirkung.record, transaction: wirkung.transaction }
        : {};
    const fremd = wirkung.via === 'otherBuffer' ? { otherWindow: true } : {};
    // 4T-003197: Ein großes Dokument blieb ungeteilt; der Grund steht an jeder
    // seiner Journal-Zeilen, die Statusleiste nennt ihn je Dokument einmal.
    const ungeteilt = UNGETEILT_GRUENDE.includes(wirkung.hinweis)
      ? { hinweis: wirkung.hinweis }
      : {};
    for (const p of wirkung.paths) {
      if (typeof p !== 'string' || p === '') continue;
      if (wirkung.via === 'otherBuffer') fremdGeaendert.add(p);
      jeDatei.get(pfad).push({
        line: antwort.line,
        command: antwort.keyword,
        path: p,
        ...datenbank,
        ...fremd,
        ...ungeteilt,
      });
      if (ungeteilt.hinweis) meldeUngeteilt(p, ungeteilt.hinweis);
    }
  }
  return {
    async step(pfad, step) {
      letzteDatei = pfad;
      if (step.keyword === 'delete') {
        const abgewiesen = await rechtVorDemLoeschen(step);
        if (abgewiesen) return abgewiesen;
      }
      if (step.keyword === 'delete' && !(await schliesseVorDemLoeschen(step.args[0]))) {
        const detail = { path: step.args[0] };
        return { ok: false, line: step.line, keyword: step.keyword, code: 'closeCanceled', detail };
      }
      const antwort =
        fremdGeaendert.size > 0
          ? await api.workflowStep(pfad, step, { otherBufferPaths: [...fremdGeaendert] })
          : await api.workflowStep(pfad, step);
      vermerke(pfad, antwort);
      vermerkeOhneIndex(jeDatei.get(pfad), antwort);
      return antwort;
    },
    async runWindowAction(antwort) {
      const pfad = letzteDatei;
      const ergebnis = await runWindowAction(antwort);
      vermerke(pfad, ergebnis);
      return ergebnis;
    },
    von: (pfad) => jeDatei.get(pfad) || [],
  };
}

// Der Text zu einem nicht nutzbaren Index, wie ihn der Skript-Block zeigt.
function indexHinweis(abzug) {
  const status = abzug && abzug.status;
  if (status === 'indexing') return t('script.indexing');
  if (status === 'oversized') {
    const meta = (abzug && abzug.meta) || {};
    return t('script.indexOversized').replace('{files}', String(meta.fileCount || 0));
  }
  return t('script.indexError');
}

/**
 * Führt das Skript eines Schritts in der Sandbox der Skript-Blöcke aus
 * (4T-002465); `deps.runScript` des Ablauf-Kerns.
 *
 * @param {string} source geprüfter Quelltext des Skript-Blocks.
 * @param {{path: string, line: number}} ort Workflow-Datei (absolut) und Zeile.
 * @returns {Promise<{ok: true, value: *}|{ok: false, code: string, detail: object}>}
 */
export async function skriptLauf(source, ort) {
  if (!isPerspectiveScriptsEnabled()) return { ok: false, code: 'scriptsDisabled', detail: {} };
  let abzug = null;
  try {
    abzug = await api.getPerspectiveScriptData(ort && ort.path);
  } catch (err) {
    console.warn('[Workflows] Daten-Abzug für das Skript nicht lesbar:', err && err.message);
  }
  if (!abzug || abzug.status !== 'ready') {
    return { ok: false, code: 'scriptFailed', detail: { message: indexHinweis(abzug) } };
  }
  const antwort = await runInScriptSandbox({ source, data: abzug });
  if (antwort.type === 'result') {
    const value = antwort.value !== null ? antwort.value : scriptOutputText(antwort.output);
    return { ok: true, value };
  }
  if (antwort.type === 'timeout') {
    const seconds = Math.round(SCRIPT_RUN_TIMEOUT_MS / 1000);
    return { ok: false, code: 'scriptTimeout', detail: { seconds } };
  }
  const detail = { message: antwort.message || '' };
  if (typeof antwort.line === 'number') detail.line = antwort.line;
  return { ok: false, code: 'scriptFailed', detail };
}

function laufDeps(startedAt, herkunft, ereignis) {
  const journal = neuesJournal();
  return {
    step: journal.step,
    runWindowAction: journal.runWindowAction,
    flushBuffers: flushPendingBuffers,
    executeCommand: (id) => verdrahtung.executeCommand(id),
    runMacro: (name, ebene) => verdrahtung.runMacro(name, ebene),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    confirm: (frage) => frageJaNein(laufName, frage),
    runScript: skriptLauf,
    // 4T-002547: Datensatz einer Schleife db-for-each und Feldwert für {{db:…}}.
    dbRead: (pfad, anfrage) => api.workflowDbRead(pfad, anfrage),
    // 4T-002423: nach Zeitplan zusätzlich als Benachrichtigung des Betriebssystems.
    notify: (text) => meldeNotify(text, { name: laufName, herkunft }),
    finish: (plan, ergebnis) => {
      // 4T-002889: Liegt der Bereich im Papierkorb, liegt dort auch die
      // Workflow-Datei; ihr Lauf-Stand entfällt ohne Fehler-Eintrag. Nach dem
      // Umräumen in den Unterordner wird er am neuen Ort der Datei geschrieben.
      const ende = ergebnis && ergebnis.areaEnd;
      if (ende && ende.kind === 'areaTrashed') return undefined;
      const ort =
        ende && ende.kind === 'areaContentMoved' ? pfadNachUmraeumen(plan.path, ende) : plan.path;
      return merke(
        ort,
        laufStand(ergebnis, startedAt, {
          origin: herkunft,
          ereignis,
          journal: journal.von(plan.path),
        }),
        ergebnis,
      );
    },
  };
}

async function lauf(pfad, text, herkunft, ereignis) {
  // Zahl in Millisekunden, wie `normalizeRun` im Hauptprozess sie verlangt (4T-002350).
  const startedAt = Date.now();
  const quelle = typeof text === 'string' ? text : await leseText(pfad);
  if (quelle === null) {
    const name = dateiName(pfad);
    meldeEnde(
      { status: 'failed', workflow: name, line: null, code: 'fileMissing', detail: { path: name } },
      herkunft,
    );
    return false;
  }
  const lage = {
    kette: [],
    ebene: 0,
    antworten: {},
    unbeaufsichtigt: herkunft !== 'manual',
    kontext: laufKontext(ereignis),
    liste: await workflowListe(),
  };
  const vorbereitet = await bereite(pfad, quelle, lage);
  if (vorbereitet.abbruch) {
    await merke(pfad, laufStand({ status: 'canceled' }, startedAt, { origin: herkunft, ereignis }));
    return false;
  }
  if (vorbereitet.fehler) {
    meldeEnde(vorbereitet.fehler, herkunft);
    if (vorbereitet.fehler.code !== 'notWorkflow') {
      const run = laufStand(vorbereitet.fehler, startedAt, { origin: herkunft, ereignis });
      await merke(pfad, run, vorbereitet.fehler);
    }
    return false;
  }
  laufName = vorbereitet.plan.name;
  const ziele = deleteTargets(vorbereitet.plan);
  // 4T-002545 (D3): dieselbe eine Bestätigung nennt auch die Ziele der `db-delete`.
  const datensaetze = dbDeleteTargets(vorbereitet.plan);
  const zuLoeschen = ziele.length > 0 || datensaetze.length > 0;
  // 4T-002889: Löscht ein Schritt mit `allow-root` die Wurzel, nennt die eine
  // Bestätigung den Bereich beim Namen.
  const bereich =
    state.areaPath && deletesAreaRoot(vorbereitet.plan) ? dateiName(state.areaPath) : null;
  if (zuLoeschen && !(await bestaetigeLoeschZiele(laufName, ziele, datensaetze, { bereich }))) {
    await merke(pfad, laufStand({ status: 'canceled' }, startedAt, { origin: herkunft, ereignis }));
    return false;
  }
  const ergebnis = await runWorkflow(vorbereitet.plan, laufDeps(startedAt, herkunft, ereignis));
  if (ergebnis.status !== 'ok') meldeEnde(ergebnis, herkunft);
  return ergebnis.status === 'ok';
}

/**
 * Startet einen Workflow in diesem Fenster.
 *
 * @param {{path: string, text?: string, origin?: string, ereignis?: object}} anfrage
 *   `path` absolut; `text` der Stand im Editor, sonst wird er gelesen; `origin`
 *   `schedule` oder `catch-up` für einen Lauf nach Zeitplan (4T-002421), `event`
 *   mit `ereignis` `{ type, file, from, task }` für einen Lauf nach Ereignis
 *   (4T-002460), sonst Start von Hand.
 * @returns {Promise<boolean>} true, wenn der Lauf bis zum Ende gelungen ist.
 */
export async function starteWorkflow({ path, text, origin, ereignis } = {}) {
  if (!isExtensionActive(WORKFLOWS_EXTENSION_ID)) return false;
  if (laufName !== null) {
    const meldung = einsetzen(t('workflow.lauf.laeuftBereits'), { name: laufName });
    hinweis('workflow.lauf.laeuftBereits', meldung, true, ABBRUCH_MS);
    return false;
  }
  if (typeof path !== 'string' || path === '') return false;
  laufName = dateiName(path).replace(MD_EXT_RE, '');
  // Ein Lauf nach Ereignis ohne Ereignis gälte als Start von Hand.
  const mitEreignis = origin === EREIGNIS_HERKUNFT && !!ereignis && typeof ereignis === 'object';
  const herkunft = ZEITPLAN_HERKUNFT.includes(origin) || mitEreignis ? origin : 'manual';
  try {
    return await lauf(path, text, herkunft, mitEreignis ? ereignis : null);
  } catch (err) {
    console.error('[Workflows] Lauf fehlgeschlagen:', err);
    const fehler = { status: 'failed', workflow: laufName, line: null, code: 'unexpected' };
    meldeEnde({ ...fehler, detail: {} }, herkunft);
    return false;
  } finally {
    laufName = null;
  }
}
