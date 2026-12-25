// 4T-002348 (Epic 3E-000184): Die Fenster-Seite der Workflow-Ausführung —
// Bearbeitung eines ungespeicherten Puffers, der Empfänger für Aufträge des
// Hauptprozesses, die Fenster-Handgriffe `open` und `close` und das Melden
// ausstehender Puffer-Stände vor einem Inhalts-Schritt.
//
// **Weiche zum Editor-Puffer** (A3, S-c): Hält ein Fenster den ungespeicherten
// Stand der Ziel-Datei, wirkt die Änderung dort und nicht auf der Platte. Der
// Hauptprozess bildet die Bearbeitung vollständig (fertiger Text); hier wird
// sie mit derselben Regel angewendet wie auf der Platte
// (`src/shared/workflows/workflow-edit.js`):
//   - aktives Dokument: eine einzige Editor-Transaktion über den geänderten
//     Bereich (gemeinsamer Anfang und gemeinsames Ende beider Texte), damit
//     Rückgängig in einem Schritt wirkt und die Schreibmarke außerhalb der
//     Änderung stehen bleibt;
//   - nicht aktives Dokument: der ungespeicherte Stand des Reiters, über
//     dieselbe Übernahme wie die Aufgaben-Abfrage (`uebernimmInPuffer`).
// Gespeichert wird nicht: Die ungespeicherte Arbeit bleibt ungespeichert.
// 4T-002690: Mit der Erweiterung «Datenbank» liest der Hauptprozess den Stand
// vorher hier (`readBufferText`), urteilt und schickt die Bearbeitung mit dem
// gelesenen Stand als Erwartung; weicht der Puffer davon ab, wird nichts
// angewendet (`bufferChanged`).
//
// **Fenster-Handgriffe:** `open` über den gewöhnlichen Öffnen-Weg
// (`openInPane`, mit seinem Zweig für ein bereits geöffnetes Dokument),
// `close` über `closeTab` mit der gewohnten Speicher-Rückfrage. Entscheidung
// des Product Owners vom 2026-10-23 (Empfehlungen E3 und E6 pauschal
// übernommen): «Abbrechen» beendet den Lauf mit `closeCanceled`; ein nicht
// geöffnetes Dokument zu schließen gelingt ohne Änderung.
//
// **Pflege-Befehle** (4T-002424, Regeln P1, P3 und P5): `completeTask` hakt die
// vom Hauptprozess gefundene Aufgaben-Zeile über `toggleTaskFromQuery` ab,
// denselben Weg wie die Aufgaben-Abfrage (Erledigt-Datum, Wiederholung, Weiche
// über aktiven Reiter, anderes Fenster, ungespeicherten Reiter und Platte).
// Vor `delete` schließt `schliesseVorDemLoeschen` die Reiter dieses Fensters
// auf das Ziel, wie das Löschen im Bereichs-Panel (`views/file-trash.js`):
// Ein offener Reiter mit ungespeichertem Stand könnte die Datei sonst nach dem
// Löschen wieder schreiben; «Abbrechen» der Speicher-Rückfrage beendet den
// Lauf mit `closeCanceled`, bevor gelöscht ist.
//
// **Vor dem Abhaken folgt ein unveränderter Reiter der Platte** (4T-002812,
// Zweitblick des Epics 3E-000444, Runde 2, Befund 1). Ein unverändert
// geöffnetes Dokument ist seit 4T-002812 kein Schreibziel mehr: Ein voriger
// Schritt desselben Laufs schreibt es auf die Platte, und der Reiter lädt erst
// nach, wenn die Datei-Beobachtung meldet, frühestens nach 150 ms. Ist das Ziel
// der aktive Reiter, hakt `toggleTaskFromQuery` aber im Editor ab; ohne
// Nachladen fände es eine eben angehängte Aufgabe nicht, oder es setzte auf dem
// alten Stand auf und speicherte ihn gegen den neuen. `folgeDerPlatte` lädt
// den Reiter deshalb vorher nach, wenn die Platte einen anderen Stand trägt.
//
// **Masken der Datenbank** (4T-002548, Story 4S-001201, Dg): `dbOpen` öffnet
// den vom Hauptprozess aufgelösten Datensatz über `oeffneMaske` der
// Masken-Seite in seiner Standard-Maske; eine Neuanlage hat der Hauptprozess
// schon eröffnet (Recht `create` und Kennung), das Fenster zeigt sie nur.
// Die Rückfrage bei ungespeicherter Bearbeitung bleibt die der Masken-Seite;
// seit dem Nachzug nach der Entscheidung des Product Owners vom 2026-11-12
// wartet der Schritt auf ihre Antwort (`oeffneMaskeImLauf`): «Verwerfen» öffnet
// das Ziel und der Lauf geht weiter, «Weiter bearbeiten» beendet ihn mit
// `dbOpenEditContinued`, eine Rückfrage, die ohne Antwort endet (Reiter der
// Maske geschlossen, Ziel ersetzt), mit `dbOpenFormClosed`.
//
// Die Lauf-Steuerung, die diese Funktionen aufruft, entsteht mit 4T-002349.
'use strict';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
import { state } from '../app/app-state.js';
import { showLinkPreviewDialog } from '../dialogs/dialogs.js';
import { flushIndexOverlay, paneEditors } from '../editor/editor.js';
import { closeTab, openInPane } from '../tabs/tabs.js';
import { findOpenTab, toggleTaskFromQuery, uebernimmInPuffer } from '../task-query-actions.js';
import { reloadFile } from '../views/pane-render.js';
import { applyContentEdit } from '../../../shared/workflows/workflow-edit.js';
import { isRootSpelling } from '../../../shared/workflows/workflow-runner.js';
import { oeffneMaskeImLauf } from '../database/masken-seite.js';
import { WARTEN_GEOEFFNET, WARTEN_ZURUECK } from '../database/masken-warten.js';
import { einsetzen } from './workflow-lauf-texte.js';

// Der kleinste Bereich, in dem sich zwei Texte unterscheiden.
function geaenderterBereich(alt, neu) {
  let anfang = 0;
  const kuerzer = Math.min(alt.length, neu.length);
  while (anfang < kuerzer && alt[anfang] === neu[anfang]) anfang++;
  let ende = 0;
  while (ende < kuerzer - anfang && alt[alt.length - 1 - ende] === neu[neu.length - 1 - ende]) {
    ende++;
  }
  return { from: anfang, to: alt.length - ende, insert: neu.slice(anfang, neu.length - ende) };
}

// Der aktuelle Stand eines in diesem Fenster geöffneten Dokuments: der Editor
// des aktiven Reiters, sonst der ungespeicherte Stand des Reiters.
function pufferStand(path) {
  const open = findOpenTab(path);
  if (!open) return null;
  const aktiv = state.panes[open.paneIdx].activeIndex === open.tabIdx;
  const view = aktiv ? paneEditors[open.paneIdx] : null;
  return { open, view, text: view ? view.state.doc.toString() : String(open.tab.content ?? '') };
}

/**
 * 4T-002690: Der Puffer-Stand einer Datei für das Urteil der Datenbank im
 * Hauptprozess; dieselbe Lesart wie beim Anwenden (`applyBufferEdit`).
 *
 * @param {string} path Pfad der Datei.
 * @returns {{ok: true, text: string}|{ok: false, code: string}}
 */
export function readBufferText(path) {
  const stand = pufferStand(path);
  return stand ? { ok: true, text: stand.text } : { ok: false, code: 'bufferUnavailable' };
}

/**
 * Wendet eine Bearbeitung auf den Stand eines in diesem Fenster geöffneten
 * Dokuments an, ohne zu speichern.
 *
 * @param {string} path Pfad der Datei.
 * @param {object} edit Bearbeitung für `applyContentEdit`.
 * @param {string} [expected] 4T-002690: der Stand, den das Urteil der Datenbank
 *   gesehen hat; weicht der Puffer davon ab, wird nichts angewendet.
 * @returns {{ok: true, changed: boolean}|{ok: false, code: string}}
 */
export function applyBufferEdit(path, edit, expected) {
  const stand = pufferStand(path);
  if (!stand) return { ok: false, code: 'bufferUnavailable' };
  const { open, view, text: alt } = stand;
  // 4T-003450: Ein Text mit Lücke nimmt keine Änderung an; ohne diese Zeile
  // meldete der Schritt trotzdem Erfolg.
  if (open.tab.textUnvollstaendig) return { ok: false, code: 'bufferUnavailable' };
  // 4T-002690: Zwischen Lesen und Anwenden geändert: kein ungeprüfter Stand.
  if (typeof expected === 'string' && alt !== expected) {
    return { ok: false, code: 'bufferChanged' };
  }
  const ergebnis = applyContentEdit(alt, edit);
  if (!ergebnis.ok) return ergebnis;
  if (!ergebnis.changed) return { ok: true, changed: false };
  if (view) {
    view.dispatch({ changes: geaenderterBereich(alt, ergebnis.text), userEvent: 'input' });
  } else {
    uebernimmInPuffer(open, ergebnis.text);
  }
  return { ok: true, changed: true };
}

/**
 * Meldet die ausstehenden Puffer-Stände aller Dokumente dieses Fensters sofort,
 * damit der Hauptprozess vor einem Inhalts-Schritt weiß, wer den
 * ungespeicherten Stand hält.
 *
 * 4T-002812: alle Reiter mit Pfad, nicht nur die geänderten. Ein eben auf den
 * gespeicherten Text zurückgetippter Reiter hat noch einen Plan mit dem
 * Merkmal «unverändert» ausstehen; ohne ihn hielte der Hauptprozess das
 * Fenster weiter für das Schreibziel. Ohne anstehenden Plan tut
 * flushIndexOverlay nichts.
 *
 * @returns {Promise<void>}
 */
export async function flushPendingBuffers() {
  const offen = [];
  for (const pane of state.panes) {
    for (const tab of pane.tabs) if (tab.path) offen.push(flushIndexOverlay(tab));
  }
  await Promise.all(offen);
}

// Schließt alle Reiter dieses Fensters auf die Datei; false bei «Abbrechen».
async function schliesseDokument(path) {
  let geschlossen = 0;
  for (let p = state.panes.length - 1; p >= 0; p--) {
    const pane = state.panes[p];
    if (!pane) continue;
    for (let i = pane.tabs.length - 1; i >= 0; i--) {
      if (pane.tabs[i].path !== path) continue;
      if (!(await closeTab(p, i))) return { ok: false, geschlossen };
      geschlossen++;
    }
  }
  return { ok: true, geschlossen };
}

// Lädt einen unverändert geöffneten Reiter dieses Fensters nach, wenn die
// Platte einen anderen Stand trägt (Kopf-Kommentar, Absatz «Vor dem Abhaken»).
// Ein ungespeicherter Reiter bleibt, wie er ist: Er ist selbst das Schreibziel
// und trägt den jüngsten Stand. Ein Lesefehler lässt den Reiter unverändert;
// das Abhaken meldet dann wie bisher den Konflikt.
async function folgeDerPlatte(pfad) {
  const offen = findOpenTab(pfad);
  if (!offen || offen.tab.dirty) return;
  let platte;
  try {
    platte = await api.readFile(pfad);
  } catch {
    return;
  }
  if (!platte || !platte.ok || platte.content === offen.tab.content) return;
  await reloadFile(pfad);
}

/**
 * Führt den Fenster-Handgriff eines Schritt-Ergebnisses aus dem Hauptprozess
 * aus und bildet das Ergebnis des Schritts.
 *
 * @param {{ok: true, line: number, keyword: string,
 *   window: {action: 'open'|'close'|'editOwnBuffer'|'completeTask'|'dbOpen', path: string,
 *   edit?: object, line?: number, taskText?: string, record?: string, neu?: boolean}}} ergebnis
 * @returns {Promise<object>} Ergebnis in der Form des Hauptprozesses
 *   (`{ ok: true, line, keyword, effect }` oder `{ ok: false, line, keyword, code, detail }`).
 */
export async function runWindowAction(ergebnis) {
  const { line, keyword, window: handgriff } = ergebnis;
  const pfad = handgriff.path;
  const erfolg = (kind, via) => ({ ok: true, line, keyword, effect: { kind, paths: [pfad], via } });
  const fehlschlag = (code) => ({ ok: false, line, keyword, code, detail: { path: pfad } });
  if (handgriff.action === 'editOwnBuffer') {
    const res = applyBufferEdit(pfad, handgriff.edit, handgriff.expected);
    if (!res.ok) return fehlschlag(res.code);
    return erfolg(res.changed ? 'edited' : 'unchanged', 'ownBuffer');
  }
  if (handgriff.action === 'open') {
    await openInPane(state.activePaneIndex, [pfad]);
    return erfolg('opened', 'window');
  }
  if (handgriff.action === 'dbOpen') {
    if (typeof handgriff.record !== 'string' || handgriff.record === '') {
      return fehlschlag('invalidStep');
    }
    // 4T-002548: Steht die Rückfrage bei ungespeicherter Bearbeitung, wartet
    // der Schritt auf ihre Antwort.
    const antwort = await oeffneMaskeImLauf(pfad, handgriff.record, {
      neu: handgriff.neu === true,
    });
    if (antwort === WARTEN_ZURUECK) return fehlschlag('dbOpenEditContinued');
    if (antwort !== WARTEN_GEOEFFNET) return fehlschlag('dbOpenFormClosed');
    return erfolg('opened', 'window');
  }
  if (handgriff.action === 'completeTask') {
    await folgeDerPlatte(pfad);
    const ziel = { path: pfad, line: handgriff.line, taskText: handgriff.taskText };
    // 4T-003400 (Nachtrag Fehler-Release 2): Die Zeile stammt aus dem Stand,
    // den der Hauptprozess gelesen hat, ungespeichert vor der Platte; hält ihn
    // ein anderes Fenster, hakt dieses ab.
    if (!(await toggleTaskFromQuery(ziel, { fremderStandZuerst: true }))) {
      return fehlschlag('taskConflict');
    }
    return erfolg('edited', 'taskToggle');
  }
  if (handgriff.action === 'close') {
    const res = await schliesseDokument(pfad);
    if (!res.ok) return fehlschlag('closeCanceled');
    return erfolg(res.geschlossen > 0 ? 'closed' : 'unchanged', 'window');
  }
  return fehlschlag('invalidStep');
}

// 4T-002547 (Nachzug nach der Entscheidung des Product Owners vom 2026-11-12):
// Die Zeile eines Datensatz-Ziels in Worten. Ein festes Ziel bleibt wortgleich;
// steht es erst im Lauf fest, sagt die Zeile, was gelöscht wird, und zeigt nie
// einen rohen Platzhalter ohne Erklärung. Schlüssel je Art von `dbDeleteTargets`.
const DATENSATZ_ZEILE = Object.freeze({
  schleife: 'workflow.loeschen.datensatzSchleife',
  schleifenFeld: 'workflow.loeschen.datensatzAusSchleifenFeld',
  erstellt: 'workflow.loeschen.datensatzErstellt',
  feld: 'workflow.loeschen.datensatzAusFeld',
  offen: 'workflow.loeschen.datensatzOffen',
});

function datensatzZeile(d) {
  const schluessel = DATENSATZ_ZEILE[d.art] || 'workflow.loeschen.datensatz';
  const zeile = einsetzen(t(schluessel), d);
  // Ein Feldwert in einer Schleife: Die Kennung wird in jedem Durchgang neu
  // gelesen; die Quelle selbst ist fest.
  if (d.art !== 'feld' || typeof d.query !== 'string') return zeile;
  return einsetzen(t('workflow.loeschen.jeDatensatzDerSchleife'), { ...d, ziel: zeile });
}

/**
 * Die eine Bestätigung vor dem ersten Schritt eines Laufs mit `delete`
 * (Regel P1): nennt alle Ziele mit Pfad, «Ja» oder «Nein». Seit 4T-002545 (D3)
 * dazu die Ziele der `db-delete` mit Tabelle und Datensatz; dann nennen Titel
 * und Satz das Löschen statt allein den Papierkorb.
 *
 * @param {string} name Name des Workflows.
 * @param {string[]} ziele Pfade relativ zur Bereichs-Wurzel.
 * @param {{table: string, record: string}[]} [datensaetze] aus `dbDeleteTargets`.
 * @param {{bereich?: string|null}} [optionen] 4T-002889: `bereich` ist der Name
 *   des Bereichs, wenn ein Schritt mit `allow-root` die Wurzel löscht; dann
 *   nennt die Rückfrage ihn und die Folge für ungespeicherte Änderungen.
 * @returns {Promise<boolean>} true für «Ja».
 */
export function bestaetigeLoeschZiele(name, ziele, datensaetze = [], optionen = {}) {
  const mitDatensaetzen = datensaetze.length > 0;
  const bereich = optionen && typeof optionen.bereich === 'string' ? optionen.bereich : null;
  // 4T-003020: Den Bereich nennt der Satz; die Wurzel steht nicht noch einmal
  // als Pfad-Zeile «.» da und zählt nicht mit.
  const pfade = bereich ? ziele.filter((ziel) => !isRootSpelling(ziel)) : ziele;
  const zeilen = [
    ...pfade.map((ziel) => ({ text: ziel })),
    ...datensaetze.map((d) => ({ text: datensatzZeile(d) })),
  ];
  const bereichsSatz = bereich ? einsetzen(t('workflow.loeschen.wurzel'), { area: bereich }) : null;
  const titel = mitDatensaetzen
    ? 'workflow.loeschen.titelMitDatensaetzen'
    : 'workflow.loeschen.titel';
  const knoepfe = {
    continueLabel: t('workflow.dialog.ja'),
    cancelLabel: t('workflow.dialog.nein'),
  };
  // 4T-003020: Geht allein der Bereich, ist sein Satz die ganze Auskunft:
  // keine Liste, keine Zählung, kein «samt Begleitdateien».
  if (bereichsSatz && zeilen.length === 0) {
    return showLinkPreviewDialog({
      title: einsetzen(t(titel), { name }),
      summary: bereichsSatz,
      sections: [],
      ...knoepfe,
    });
  }
  const satz = mitDatensaetzen ? 'workflow.loeschen.textMitDatensaetzen' : 'workflow.loeschen.text';
  // Der Satz zum Bereich bricht als Fließtext zwischen Wörtern um (`satz`),
  // die Pfade weiter an jeder Stelle; gezählt werden nur die Pfade und Datensätze.
  const rows = bereichsSatz ? [{ text: bereichsSatz, satz: true }, ...zeilen] : zeilen;
  return showLinkPreviewDialog({
    title: einsetzen(t(titel), { name }),
    summary: einsetzen(t(satz), { n: zeilen.length }),
    sections: [{ rows }],
    ...knoepfe,
  });
}

/**
 * Die Frage eines `confirm`-Schritts (Regel P4) mit «Ja» und «Nein».
 *
 * @param {string} name Name des laufenden Workflows.
 * @param {string} frage Text der Frage.
 * @returns {Promise<boolean>} true für «Ja».
 */
export function frageJaNein(name, frage) {
  return showLinkPreviewDialog({
    title: einsetzen(t('workflow.frage.titel'), { name }),
    summary: frage,
    sections: [],
    continueLabel: t('workflow.dialog.ja'),
    cancelLabel: t('workflow.dialog.nein'),
  });
}

// Bereichs-relative Form eines Pfads, mit `/` und ohne Rücksicht auf Groß- und
// Kleinschreibung (derselbe Ort kann verschieden geschrieben sein).
function relativForm(pfad) {
  return String(pfad).replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '').toLowerCase();
}

/**
 * Schließt vor `delete` alle Reiter dieses Fensters auf das Ziel oder auf eine
 * Datei darunter, mit der gewohnten Speicher-Rückfrage.
 *
 * @param {string} relPfad Ziel des Schritts, relativ zur Bereichs-Wurzel.
 * @returns {Promise<boolean>} false bei «Abbrechen».
 */
export async function schliesseVorDemLoeschen(relPfad) {
  if (!state.areaPath) return true;
  const ziel = relativForm(relPfad);
  const trifft = (tab) => {
    if (!tab.path) return false;
    const rel = relativForm(api.relative(state.areaPath, tab.path));
    return rel === ziel || rel.startsWith(`${ziel}/`);
  };
  for (;;) {
    let treffer = null;
    for (let p = 0; p < state.panes.length && !treffer; p++) {
      const idx = state.panes[p].tabs.findIndex(trifft);
      if (idx >= 0) treffer = [p, idx];
    }
    if (!treffer) return true;
    if (!(await closeTab(treffer[0], treffer[1]))) return false;
  }
}

// Auftrag aus dem Hauptprozess: Dieses Fenster hält den ungespeicherten Stand
// einer Datei, die ein Workflow in einem anderen Fenster bearbeitet. Die
// Antwort trägt dieselbe Kennung; ohne sie endet der Schritt dort nach der
// Frist mit `bufferUnavailable`.
//
// 4T-002690: Ein Auftrag mit `read: true` fragt nur den Stand ab (Antwort mit
// `text`), damit der Hauptprozess vor dem Anwenden urteilen kann; eine
// Bearbeitung mit `expected` wird nur auf genau diesen Stand angewendet.
function fuehreAuftragAus(auftrag) {
  if (typeof auftrag.path !== 'string') return { ok: false, code: 'invalidStep' };
  if (auftrag.read === true) return readBufferText(auftrag.path);
  return applyBufferEdit(auftrag.path, auftrag.edit, auftrag.expected);
}

async function beantworteAuftrag(auftrag) {
  if (!auftrag || typeof auftrag.requestId !== 'string') return;
  let res;
  try {
    res = fuehreAuftragAus(auftrag);
  } catch (err) {
    console.error('Workflow-Auftrag im Puffer gescheitert:', err);
    res = { ok: false, code: 'bufferUnavailable' };
  }
  const antwort = {
    requestId: auftrag.requestId,
    ok: res.ok,
    code: res.ok ? null : res.code,
    changed: res.ok && typeof res.changed === 'boolean' ? res.changed : null,
  };
  if (res.ok && typeof res.text === 'string') antwort.text = res.text;
  await api.workflowBufferEditDone(antwort);
}
// Am Modulkopf angemeldet wie die Aufträge der Erinnerungen und der
// Aufgaben-Abfrage.
api.onWorkflowBufferEdit?.((auftrag) => {
  beantworteAuftrag(auftrag).catch((err) =>
    console.error('Antwort auf einen Workflow-Auftrag nicht zugestellt:', err),
  );
});
