// --- Speichern, Zeitstempel-Automatik und portabler Export ------------------
// 4T-000989 (Epic 3E-000196): aus views.js in den Ordner views/ ausgezogen.
// Speichern und Speichern unter samt Konflikt-Behandlung, der Zeitstempel-
// Automatik (created/updated) und dem Export als portables Markdown.
'use strict';

// 4T-000604 (Epic 3E-000113): History-Isolation fuer den Zeitstempel-Dispatch.
import { isolateHistory } from '@codemirror/commands';
// 4T-002121: Kennzeichen des Stempels für das Rückgängig der Anwendung.
import { stempelEffekte, stempelSchritt } from '../editor/editor-historie.js';
import { stempelImHintergrund } from '../editor/rueckgaengig-je-reiter.js'; // 4T-003452
// 4T-001594 (Epic 3E-000129): currentDictionary reicht den Katalog einer
// eigenen Sprache an den dritten Leser weiter (siehe unten am Aufruf).
import { currentDictionary, getLanguage, t } from '../../i18n.js';
import { isCustomLocale } from '../../../shared/locales.js';

import { api, getDocText } from '../app/api.js';
// 4T-000435 (Epic 3E-000081): Export-Ersetzung des Journal-Navigations-Blocks.
import { replaceJournalNavFencesForExport } from '../calendar/journal-nav-view.js';
// 4T-001066 (Epic 3E-000212): Timeline-Fences werden zur statischen Pipe-Tabelle.
import { replaceJournalTimelineFencesForExport } from '../calendar/journal-timeline-view.js';
// 4T-001471 (Epic 3E-000178): dritte Fence-Ersetzung des portablen Exports.
// Der Fence-Kern ist electron-frei und ohne DOM geprueft; das Zeichnen liegt
// bei den uebrigen Mermaid-Render-Wegen.
import {
  collectMermaidSources,
  hasMermaidFence,
  mermaidSvgBlock,
  replaceMermaidFences,
} from '../../../shared/mermaid-fence.js';
import { renderMermaidSvgsForExport } from '../render-mermaid.js';
import { sonderRumpfOhneKommentare } from '../../../shared/markdown/plugins/comments-block.js';
// 4T-002025 (Epic 3E-000192): vierte Fence-Ersetzung, die Diagramme zu Tabellen.
import {
  markiereKartenDiagrammeFuerExport,
  replaceChartFencesForExport,
} from '../charts/chart-export.js';
// 4T-002518 (Epic 3E-000402): Dashboards werden vor der Umwandlung statisch.
import { replaceDashboardFencesForExport } from '../dashboard/dashboard-export.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { EDITOR_VIEW_FM_KEYS, getEditorViewDefaults, state, withDialog } from '../app/app-state.js';
// 4T-002404 (Epic 3E-000266, F3 A) und 4T-002400 (Epic 3E-000267, F2 A): die
// Hinweise nach dem Speichern, seit dem Nachzug des Zug-Zweigs 3E-000406 auf
// 1.164.0 in einem eigenen Modul.
import { zeigeDefinitionsBelegHinweis, zeigeKarteiBefunde } from './speicher-hinweise.js';
// 4T-000572 (Epic 3E-000105): Frontmatter-Lesen der dokument-gebundenen Editor-
// Ansicht-Schalter. Direkter Import aus dem Electron-freien Shared-Modul
// (Muster live-widgets.js), damit die Content-Transformation ohne Preload-
// Bruecke unit-testbar bleibt.
import { extractFrontmatter } from '../../../shared/markdown/frontmatter.js';
// Nachtrag vom 2026-12-23 zu 4T-003181: Zuordnungs-Zeile eines geteilten Dokuments.
import { withPartLineOf } from '../../../shared/document-parts.js';
// 4T-000604 (Epic 3E-000113): reiner Kern der Zeitstempel-Automatik.
import { applyTimestampFields } from '../../../shared/markdown/frontmatter-timestamps.js';
import { clearIndexOverlayFor, paneEditors, updateWindowTitle } from '../editor/editor.js';
// 4T-000585 (Epic 3E-000108): Titelzeile — nach Speichern unter den angezeigten
// Dateinamen nachziehen (Laufzeit-Zyklus ueber title-line.js ist unkritisch).
import { updateTitleLineForPane } from './title-line.js';
import { closeTab, weiseTextLueckeAb } from '../tabs/tabs.js';
// 4T-000332 (Epic 3E-000060): Statusbar-Zustand der Dokument-Historie (Laufzeit-
// Zyklus save-export <-> history-status, Muster 4T-000179).
import { updateHistoryStatus } from './history-status.js';

import { invalidatePaneRenderCache, reloadFile, renderPaneContent } from './pane-render.js';
import { renderTabbar } from './tabbar.js';
import { schliesseDubletten, stelleBeobachtungUm } from './reiter-pfadwechsel.js';
import { gibReiterFrei, teileHinweis } from '../app/teil-zustand.js';
import {
  BEREICH_FEHLT,
  ausnahmeAlsAntwort,
  istStillerAbbruch,
  findeReiterOrt,
  frageBereichFehlt,
  meldeSpeicherFehlschlag,
  speichereGegenStand,
  uebernimmAusserhalb,
  verdrahteSpeicherFehler,
} from './speicher-fehler.js';
// 4T-000989: Laufzeit-Zyklus save-export <-> views (Kern). Der Kern ruft
// stampTabTimestamps im Auto-Save-Pfad, save-export ruft Hinweis, Persistenz
// und die Frontmatter-Transformation; beide Richtungen sind reine
// Funktionsaufrufe zur Laufzeit.
import {
  buildEditorViewFrontmatterUpdate,
  persistState,
  showStatusbarHint,
  speicherHinweisUmgebung,
} from './views.js';
// 4T-001712 (Epic 3E-000300): Eine offene Zell-Eingabe der Live-Tabelle gehoert
// in die gespeicherte Datei; Strg+S verlaesst das Eingabefeld nicht.
import { uebernimmOffeneZellEingabe } from '../live/live-table-zelle.js';

// --- Speichern --------------------------------------------------------------
// Speichert einen bestimmten Tab. Wenn kein Pfad vorhanden, leitet in
// saveTabAs weiter. Aktualisiert originalContent + dirty + UI bei Erfolg.
// Returnt true bei Erfolg (oder kein Speichern noetig), false bei Fehler/Abbruch.
// --- 4T-000604 (Epic 3E-000113): Zeitstempel-Automatik beim Speichern ------------

// Konfiguration aus dem Laufzeit-Zustand. Liefert null, wenn die Erweiterung
// abgeschaltet ist oder beide Felder aus sind; dann bleibt das Dokument beim
// Speichern unberührt.
function timestampConfigFromState() {
  if (!isExtensionActive('frontmatter-timestamps')) return null;
  const ts = state.frontmatterTimestamps || {};
  if (!ts.createdEnabled && !ts.updatedEnabled) return null;
  return {
    createdEnabled: ts.createdEnabled === true,
    createdField: ts.createdField || 'created',
    updatedEnabled: ts.updatedEnabled === true,
    updatedField: ts.updatedField || 'updated',
    withTime: ts.format !== 'date',
    autoCreate: ts.autoCreate === true,
  };
}

// Schreibt den gestempelten Text in Tab und Ansicht. In der aktiven Ansicht
// wird nur der Frontmatter-Kopf ersetzt (bis endOffset), damit Cursor und
// Scrollposition im Text erhalten bleiben; der Rest des Dokuments ist ohnehin
// unverändert.
// 4T-003420 (Nachtrag Fehler-Release 2): Die Stelle des Reiters wird hier aus
// dem Reiter selbst bestimmt, nie aus einer Stelle, die sich ein Aufrufer vor
// einem Warten gemerkt hat. Wurde inzwischen ein Reiter davor geschlossen oder
// der Reiter in die andere Spalte gezogen, rückte sonst ein Nachbar auf die
// gemerkte Stelle und bekäme den Text. Ist der Reiter geschlossen, geschieht
// nichts.
function stampFrontmatterInPaneView(tab, nextContent) {
  const ort = findeReiterOrt(tab);
  if (!ort) return;
  const { paneIdx, tabIdx } = ort;
  const pane = state.panes[paneIdx];
  const view = paneEditors[paneIdx];
  if (pane.activeIndex !== tabIdx || !view) {
    // Nicht sichtbarer Tab: nur den Puffer aktualisieren; der Doc-Aufbau beim
    // Aktivieren (syncEditorForPane) nutzt tab.content.
    stempelImHintergrund(tab, nextContent); // 4T-003452
    tab.content = nextContent;
    return;
  }
  const vorher = getDocText(view.state.doc);
  const beforeEnd = extractFrontmatter(vorher).endOffset || 0;
  const afterEnd = extractFrontmatter(nextContent).endOffset || 0;
  // 4T-002539 (E-D): Nach «Als Schema-Änderung ausführen» weicht auch der Text
  // unter dem Dateikopf ab (die Zellen der Datensätze); dann wird ganz ersetzt.
  const ganz = vorher.slice(beforeEnd) !== nextContent.slice(afterEnd);
  view.dispatch({
    changes: ganz
      ? { from: 0, to: vorher.length, insert: nextContent }
      : { from: 0, to: beforeEnd, insert: nextContent.slice(0, afterEnd) },
    // Eigene Undo-Einheit, damit die Historie die Nutzer-Schritte sicher über
    // den Stempel hinweg abbildet. 4T-002121: Gekennzeichnet, damit das
    // Rückgängig der Anwendung den Stempel und den Schritt davor zusammen
    // zurücknimmt (editor-historie.js); allein genommen setzte ihn das
    // automatische Speichern zwei Sekunden später neu.
    annotations: [isolateHistory.of('full'), stempelSchritt.of(true)],
    effects: stempelEffekte(view.state),
  });
  tab.content = getDocText(view.state.doc);
}

// Nachtrag vom 2026-12-23 zu 4T-003181: Übernimmt den geschriebenen Stand eines
// Speicherns in den Reiter. `gesendet` ist der Text, der hinausging. Trägt der
// Reiter ihn noch, wird übernommen wie bisher. Hat der Anwender inzwischen
// weitergeschrieben und unterscheidet sich der geschriebene Stand vom
// gesendeten nur in der Zuordnungs-Zeile eines geteilten Dokuments (entfernt
// beim «Speichern unter» an ein freies Ziel, hinzugekommen bei der ersten
// Teilung), folgt allein diese Zeile; die Eingabe bleibt, und der Reiter gilt
// danach als ungespeichert, weil er vom geschriebenen Stand abweicht. Jede
// andere Abweichung (Schritte an einer Tabellen-Definition) wird wie bisher
// ganz übernommen. Lässt sich der Kopf des neueren Texts nicht umschreiben,
// bleibt er, wie er ist.
// Nachtrag 5 vom 2026-12-23: `nachbau` bildet den gesendeten auf den
// geschriebenen Stand ab; Vorgabe ist die Zuordnungs-Zeile, «Speichern unter…»
// gibt für Zeitstempel und Ansicht-Schalter seine eigene Abbildung mit.
// 4T-003420: ohne Stelle; der Reiter bestimmt sie (stampFrontmatterInPaneView).
function uebernimmGeschriebenenStand(tab, gesendet, geschrieben, nachbau) {
  const bilde = nachbau || ((text) => withPartLineOf(text, geschrieben));
  let ziel = geschrieben;
  if (tab.content !== gesendet && bilde(gesendet) === geschrieben) ziel = bilde(tab.content);
  if (ziel !== null && ziel !== tab.content) stampFrontmatterInPaneView(tab, ziel);
}

// Die Werte, die «Speichern unter…» vor dem Schreiben in den Text übernimmt:
// 4T-000572 (Epic 3E-000105) die von der Voreinstellung abweichenden
// Editor-Ansicht-Schalter eines Reiters ohne Pfad (bei defektem
// Frontmatter-YAML entfällt das still) und 4T-000604 (Epic 3E-000113) die
// Zeitstempel-Felder. Der Zielpfad steht erst nach dem Dialog fest, es gibt also
// keine birthtime; created fällt auf den Speicherzeitpunkt zurück, was für die
// neu entstehende Datei der richtige Wert ist. Werte und Zeitpunkt werden einmal
// festgehalten, damit die Abbildung auf jeden Text gleich wirkt.
function vorgabenFuerSpeichernUnter(tab) {
  const overrides = {};
  if (!tab.path) {
    const defaults = getEditorViewDefaults();
    for (const [field, fmKey] of Object.entries(EDITOR_VIEW_FM_KEYS)) {
      if (!!tab[field] !== defaults[field]) overrides[fmKey] = !!tab[field];
    }
  }
  const schalter = Object.keys(overrides).length > 0;
  const timestampConfig = timestampConfigFromState();
  const zeiten = { nowMs: Date.now(), birthtimeMs: 0 };
  return (text) => {
    const mitSchaltern = (schalter && buildEditorViewFrontmatterUpdate(text, overrides)) || text;
    if (!timestampConfig) return mitSchaltern;
    return applyTimestampFields(mitSchaltern, timestampConfig, zeiten) || mitSchaltern;
  };
}

// Setzt created/updated vor dem Schreiben. Ohne aktive Automatik, ohne
// Datei-Pfad oder wenn nichts zu ändern ist, passiert nichts — das Dokument
// bleibt dann byte-identisch.
// 4T-003420: Nach dem Warten auf die Datei-Zeiten bestimmt der Reiter seine
// Stelle selbst; die Aufrufer geben deshalb nur den Reiter mit.
export async function stampTabTimestamps(tab) {
  const config = timestampConfigFromState();
  if (!config || !tab || !tab.path) return;
  let birthtimeMs = 0;
  try {
    const times = await api.getFileTimes(tab.path);
    if (times && times.birthtimeMs) birthtimeMs = times.birthtimeMs;
  } catch {
    // Ohne Dateisystem-Zeit fällt created auf den Speicherzeitpunkt zurück.
  }
  const next = applyTimestampFields(tab.content, config, { nowMs: Date.now(), birthtimeMs });
  if (next == null || next === tab.content) return;
  stampFrontmatterInPaneView(tab, next);
}

// --- 4T-001923 (Story 4S-000786): Speichervorgänge je Dokument reihen --------
//
// Zwei Speichervorgänge desselben Dokuments, die sich überschnitten, lösten die
// Konflikt-Frage ohne fremde Änderung aus: Der zweite schickte noch den alten
// Stand als Erwartung mit, während der erste die Datei schon geändert hatte
// (gemessen in 4T-001923). Deshalb laufen sie je Dokument-Pfad nacheinander;
// ein zweiter Aufruf wartet auf das Ende des ersten und schreibt dann den dann
// aktuellen Inhalt. Vorbild ist die Kette der Entwurfs-Schreibvorgänge
// (enqueueDraftWrite in src/main/documents/draft-cache.js), hier je Pfad.
//
// 4T-002875 (Epic 3E-000451): Die Reihe bleibt neben der Reihe je Datei im
// Hauptprozess (`inDerReihe` in src/main/documents/schreib-reihe.js), denn sie
// schützt nicht die Datei, sondern die Erwartung des Reiters: Ohne sie schickte
// ein zweites Speichern den alten Stand als `expected` mit, solange das erste
// noch schreibt, und erhielte einen Zusammenstoß gegen sich selbst. Dazu steuert
// `speichernVonHandOffen` das Hintergrund-Speichern. Beides leistet die Reihe
// des Hauptprozesses nicht.
//
// Pfad -> { kette, offen, vonHand }: `kette` ist das Ende der Reihe, `offen`
// zählt laufende und wartende Vorgänge, `vonHand` davon die vom Anwender
// ausgelösten. Das Hintergrund-Speichern fragt `vonHand` ab und überspringt
// ein Dokument, dessen Speichern von Hand läuft oder wartet.
const speicherReihen = new Map();

// Hängt `fn` an die Reihe des Pfads und liefert dessen Ergebnis. Ein Fehler
// eines Vorgangs hält die Reihe nicht auf; er erreicht nur seinen Aufrufer.
export function reiheSpeichern(pfad, vonHand, fn) {
  let reihe = speicherReihen.get(pfad);
  if (!reihe) {
    reihe = { kette: Promise.resolve(), offen: 0, vonHand: 0 };
    speicherReihen.set(pfad, reihe);
  }
  reihe.offen += 1;
  if (vonHand) reihe.vonHand += 1;
  const lauf = reihe.kette.then(() => fn());
  reihe.kette = lauf
    .catch(() => {})
    .then(() => {
      reihe.offen -= 1;
      if (vonHand) reihe.vonHand -= 1;
      if (reihe.offen === 0 && speicherReihen.get(pfad) === reihe) speicherReihen.delete(pfad);
    });
  return lauf;
}

// Läuft für diesen Pfad ein Speichern von Hand, oder wartet eines?
export function speichernVonHandOffen(pfad) {
  const reihe = speicherReihen.get(pfad);
  return !!reihe && reihe.vonHand > 0;
}

// 4T-002875: Meldung eines Fehlschlags und findeReiterOrt stehen seit
// 4T-003204 in speicher-fehler.js; findeReiterOrt bleibt hier erreichbar.
export { findeReiterOrt, istStillerAbbruch } from './speicher-fehler.js';
// Pfeil-Hüllen: gelesen wird erst beim Aufruf, nie beim Laden dieses Moduls,
// weil es mit app-state.js und views.js in einem Laufzeit-Kreis steht.
verdrahteSpeicherFehler({
  zustand: () => state,
  withDialog: (f) => withDialog(f),
  showStatusbarHint: (k, o) => showStatusbarHint(k, o),
  renderTabbar: (p) => renderTabbar(p),
  updateWindowTitle: () => updateWindowTitle(),
  persistState: () => persistState(),
});

export async function saveTab(paneIdx, tabIdx) {
  const pane = state.panes[paneIdx];
  if (!pane) return false;
  const tab = pane.tabs[tabIdx];
  if (!tab) return false;
  uebernimmOffeneZellEingabe({ bleibOffen: true });
  // 4T-000213: Handbuch-Tabs sind read-only — Speichern wirkt nicht (und
  // darf nicht in den Save-As-Dialog der pfadlosen Tabs durchfallen).
  // 4T-000277: System-Seiten (Einstellungen) ebenso.
  if (tab.manualPage || tab.systemPage) return false;
  // 4T-001291 (Epic 3E-000224): Der Anwender hat die Teilung dieses Dokuments
  // abgelehnt und «nur lesen» gewählt. Der Reiter bleibt bedienbar, schreibt
  // aber nicht mehr — ungeteilt speichern hieße, die Datei weiter wachsen zu
  // lassen, und genau das war seine Entscheidung nicht.
  if (tab.readOnly) {
    // Zwei Wege führen in den Nur-Lese-Zustand, und sie brauchen verschiedene
    // Hinweise: ein fehlender Teil (4T-001292) verlangt eine Handlung am
    // Dateisystem, die abgelehnte Teilung (4T-001291) nicht.
    if (Array.isArray(tab.fehlendeTeile) && tab.fehlendeTeile.length > 0) {
      meldeFehlendeTeile(tab.fehlendeTeile, tab.ausgelasseneTeile);
    } else {
      showStatusbarHint('statusbar.splitReadOnly', { duration: 8000 });
    }
    return false;
  }
  if (!tab.path) return saveTabAs(paneIdx, tabIdx);
  // 4T-001923: hinter einem laufenden Speichern desselben Dokuments warten. Das
  // Ergebnis bleibt das Ja/Nein, auf das sich die Aufrufer verlassen.
  const pfad = tab.path;
  const ergebnis = await reiheSpeichern(pfad, true, () => {
    const ort = findeReiterOrt(tab);
    // Inzwischen geschlossen: Es gibt nichts mehr zu speichern.
    if (!ort) return false;
    // Inzwischen umbenannt: in die Reihe des neuen Pfads.
    if (tab.path !== pfad) return saveTab(ort.paneIdx, ort.tabIdx);
    // Ein vorangehendes Speichern hat den Reiter in den Nur-Lese-Zustand
    // gesetzt und den Hinweis gezeigt; die Frage kommt nicht ein zweites Mal.
    if (tab.readOnly) return false;
    return schreibeReiter(ort.paneIdx, ort.tabIdx, tab);
  });
  // 4T-003204: Der Dialog kommt erst nach der Freigabe der Reihe, weil
  // «Speichern unter…» und «Erneut versuchen» sich wieder in sie einreihen.
  if (ergebnis !== BEREICH_FEHLT) return ergebnis;
  return frageBereichFehlt(tab, { saveTab, saveTabAs });
}

// Der eigentliche Schreibvorgang von saveTab, in der Reihe seines Pfads.
async function schreibeReiter(paneIdx, tabIdx, tab) {
  const pane = state.panes[paneIdx];
  try {
    // 4T-000604 (Epic 3E-000113): Zeitstempel-Felder vor dem Schreiben setzen; der
    // gestempelte Text ist damit sowohl der gespeicherte als auch der im Tab
    // gehaltene Stand (originalContent unten zieht ihn als sauber nach).
    await stampTabTimestamps(tab);
    // W-02 (4T-000309): {ok,error}-Vertrag statt frueherer IPC-Exception;
    // 4T-002875: Schreibfehler ueber `meldeSpeicherFehlschlag`.
    // 4T-000945 (Story 4S-000786): Der zuletzt gelesene bzw. geschriebene Stand
    // geht als Erwartung mit; weicht die Datei davon ab, schreibt der Main
    // nicht, sondern meldet den Konflikt.
    //
    // Hat der Anwender im Nachlade-Dialog bereits «eigene behalten» gewaehlt,
    // ist die Erwartung der Stand, gegen den er entschieden hat: Dann wird
    // ohne zweite Frage geschrieben und dabei gesichert. Hat sich die Datei
    // seitdem ERNEUT geaendert, greift die Pruefung und fragt wieder.
    // 4T-003185: Erwartung und Verfall des Merkers in `speichereGegenStand`.
    // 4T-001923: Der geschriebene Stand ist der Text, der hier übergeben wird,
    // nicht der Puffer nach der Antwort. Was währenddessen getippt wird, steht
    // nicht in der Datei und darf nicht als gespeichert gelten (AK9).
    let geschrieben = tab.content;
    // 4T-003060 (Story 4S-001262, AK9): Stand vom Datenträger beim Start der
    // Runde. Jede Stelle, die einen neuen Stand in den Reiter übernimmt
    // (Neuladen, Ersetzen, Nachführen von Verweisen, Datei-Aktionen), setzt
    // `originalContent`; weicht es nach dem Schreib-Aufruf hiervon ab, hat der
    // Anwender während der Runde neu geladen, etwa bei offener Teilungs-Frage.
    const standBeimStart = tab.originalContent;
    let res = await speichereGegenStand(tab, geschrieben);
    // 4T-002876 (Epic 3E-000451, Plan-Punkt 7): «Eigene Version behalten» gilt
    // nur gegen den Stand, der beim Erscheinen des Dialogs vorlag
    // (`res.vorgefunden`). Ist danach etwas dazugekommen, meldet der
    // Hauptprozess erneut einen Zusammenstoß, und der Dialog erscheint noch
    // einmal, nun mit dem Grund (`erneut`). Jede Runde verlangt eine Antwort
    // des Anwenders; eine Schleife ohne ihn gibt es nicht.
    let erneut = false;
    // 4T-003060: Hat der Reiter seit dem Start der Runde einen neuen Stand vom
    // Datenträger übernommen, gilt der Zusammenstoß dem Text von vor dem
    // Neuladen. Der Anwender hat sich mit dem Neuladen bereits entschieden;
    // die Runde endet ohne Dialog und ohne zu schreiben, der Reiter bleibt, wie
    // das Neuladen ihn hinterlassen hat. Nur vor dem ersten Dialog: Nach
    // «Eigene Version behalten» schreibt die Runde gegen den gezeigten Stand.
    if (res && res.reason === 'conflict' && tab.originalContent !== standBeimStart) return false;
    while (res && res.reason === 'conflict') {
      const choice = await withDialog(() => api.confirmConflict({ detail: tab.path, erneut }));
      if (choice !== 'keepOurs') {
        // Neu laden: der eigene Puffer weicht dem fremden Stand. Der Dialog
        // ist bereits beantwortet, deshalb ohne zweite Rueckfrage.
        await reloadFile(tab.path, { alreadyConfirmed: true });
        return false;
      }
      // Eigene Fassung behalten: schreiben und die ueberschriebene fremde
      // Fassung in der Historie sichern. Geschrieben ist dann der Text dieses
      // Aufrufs. Fehlt der vorgefundene Stand, weist der Hauptprozess ab
      // (`force-ohne-stand`), und der Fehler-Dialog zeigt den allgemeinen Satz.
      geschrieben = tab.content;
      res = await api.saveFile(tab.path, geschrieben, { expected: res.vorgefunden, force: true });
      erneut = true;
    }
    // 4T-001291 (Epic 3E-000224): Das Dokument müsste geteilt werden, und der
    // Anwender hat in der Ankündigung «nur lesen» gewählt. Geschrieben wurde
    // nichts; der Reiter merkt sich das, damit die Frage nicht bei jedem
    // Tastendruck wiederkommt.
    if (res && res.reason === 'readOnly') {
      tab.readOnly = true;
      showStatusbarHint('statusbar.splitReadOnly', { duration: 8000 });
      return false;
    }
    // 4T-001292 (Epic 3E-000224): Der Haupt-Prozess hat einen fehlenden Teil
    // festgestellt und nicht geschrieben. Das kann auch einen Reiter treffen,
    // der beim Öffnen noch vollständig war — dann ist die Datei seither
    // verschwunden, und der Reiter zieht den Zustand jetzt nach.
    if (res && res.reason === 'partsMissing') {
      tab.readOnly = true;
      tab.fehlendeTeile = res.fehlend || null;
      tab.ausgelasseneTeile = res.ausgelassen || null;
      meldeFehlendeTeile(res.fehlend, res.ausgelassen);
      return false;
    }
    // 4T-003204: Der Ordner des Bereichs fehlt; der Dialog dazu kommt in
    // saveTab nach der Freigabe der Reihe, nicht über den Fehler-Dialog.
    if (res && res.code === 'bereichFehlt') return BEREICH_FEHLT;
    // 4T-002539 (Epic 3E-000267, F2 A): In der Rückfrage zur geänderten
    // Definition «Abbrechen» gewählt. Nichts ist geschrieben, der Reiter bleibt
    // geändert, und es gibt keinen Fehler zu melden.
    if (res && res.reason === 'definitionCanceled') return false;
    // 4T-002875 (Plan-Punkt 5): «belegt» und jeder andere Fehlschlag; der
    // Reiter bleibt geändert, denn geschrieben ist nichts.
    if (!res || !res.ok) {
      await meldeSpeicherFehlschlag(tab.path, res);
      return false;
    }
    // Der geschriebene Stand weicht vom Puffer ab, wenn das Dokument eben zum
    // ersten Mal geteilt wurde: Die Kopf-Datei trägt jetzt die Zuordnungs-Zeile
    // im Frontmatter. Der Puffer zieht nach, sonst meldete das nächste
    // Speichern einen Konflikt gegen den eigenen Schreibvorgang. Der Weg ist
    // derselbe wie bei der Zeitstempel-Automatik, samt eigener Undo-Einheit.
    // 4T-001923: Dann gilt res.content als geschriebener Stand.
    // Nachtrag vom 2026-12-23: Eine Eingabe während des Schreibens bleibt.
    if (typeof res.content === 'string') {
      uebernimmGeschriebenenStand(tab, geschrieben, res.content);
      geschrieben = res.content;
    }
    // Das Dokument ist über der Schwelle, hat aber keine Überschrift der
    // obersten zwei Ebenen, an der sich schneiden ließe (AK3, O5). Der Hinweis
    // kommt einmal je Reiter: Ein Dialog bei jedem Speichern wäre binnen Tagen
    // weggeklickt, und geschrieben wurde ja regulär.
    if (res.hinweis === 'kein-schnittpunkt' && !tab.splitHinweisGezeigt) {
      tab.splitHinweisGezeigt = true;
      showStatusbarHint('statusbar.splitNoHeading', { duration: 8000 });
    }
    // 4T-003048 (Epic 3E-000463): Die erste Teilung hätte eine andere Datei
    // dieses Ordners ersetzt, deren Name zur Teilung passt; das Dokument blieb
    // ganz in der geöffneten Datei. Derselbe Weg wie der Hinweis darüber.
    if (res.hinweis === 'fremde-datei' && !tab.splitHinweisGezeigt) {
      tab.splitHinweisGezeigt = true;
      // Nachtrag vom 2026-12-23 (Antwort 122): mit Dateiname und Ausweg.
      const name = res.hinweisDatei ? api.basename(res.hinweisDatei) : '';
      const text = name
        ? t('statusbar.splitForeignFileNamed').replace('{name}', () => name)
        : t('statusbar.splitForeignFile');
      showStatusbarHint(null, { text, duration: 12000 });
    }
    // Der Hinweis auf die Sicherung gilt fuer beide Wege zur Entscheidung:
    // den Dialog eben und den im Nachlade-Dialog vorentschiedenen Fall. Er
    // haengt am Ergebnis des Schreibens, nicht an der Absicht, damit er nicht
    // erscheint, wenn es gar nichts zu ueberschreiben gab.
    if (res.gesichert) showStatusbarHint('statusbar.saveConflictKept', { duration: 6000 });
    // 4T-001923: Die Erwartung des nächsten Speicherns ist der geschriebene
    // Stand. Nur so findet ein gereihtes zweites Speichern die Datei so vor,
    // wie es sie erwartet, statt einen Konflikt gegen das erste zu melden.
    tab.originalContent = geschrieben;
    tab.saveConflict = false;
    // 4T-001291: Das Hintergrund-Speichern hatte diesen Reiter ausgesetzt, weil
    // die Teilung eine Frage an den Anwender verlangt. Sie ist jetzt
    // beantwortet und geschrieben; der Reiter läuft wieder mit.
    tab.splitPending = false;
    // 4T-002539: ebenso die zurückgehaltene Definition; Rückfrage und Beleg
    // sind mit diesem Speichern erledigt.
    tab.definitionPending = false;
    tab.foreignOverride = null;
    // R4-12 (4T-000180): andere Panes koennten diese Datei als Wiki-Embed
    // zeigen — deren Render-Skip-Cache verwerfen.
    invalidatePaneRenderCache();
    // 4T-001923 (AK9): Die Änderungs-Markierung fällt nur, wenn der Puffer dem
    // geschriebenen Stand gleicht. Eine Eingabe während des Speicherns bleibt
    // als ungespeichert markiert, bis sie selbst gespeichert ist.
    const nochGeaendert = tab.content !== geschrieben;
    if (tab.dirty !== nochGeaendert) {
      tab.dirty = nochGeaendert;
      renderTabbar(paneIdx);
      if (paneIdx === state.activePaneIndex && tabIdx === pane.activeIndex) {
        updateWindowTitle();
      }
    }
    // 4T-000332 (Epic 3E-000060): erst mit dem Speichern kann eine .mdd
    // entstehen — Statusbar-Zustand der Historie nachziehen.
    void updateHistoryStatus();
    // 4T-000935 (Befund B-08): Mit dem Speichern gilt wieder der Platten-Stand;
    // der Puffer-Overlay des Index wird zurueckgenommen. Der Index selbst
    // zieht ueber den Datei-Beobachter nach.
    void clearIndexOverlayFor(tab.path);
    zeigeKarteiBefunde(tab.path, res.karteiBefunde, {
      vonHand: true,
      umgebung: speicherHinweisUmgebung(),
    });
    zeigeDefinitionsBelegHinweis(res, showStatusbarHint);
    return true;
  } catch (err) {
    await meldeSpeicherFehlschlag(tab.path, ausnahmeAlsAntwort(err));
    return false;
  }
}

// 4T-001292 (Epic 3E-000224): Hinweis auf einen fehlenden Teil eines geteilten
// Dokuments. Er steht bewusst lange, weil er eine Handlung verlangt und weil
// das Dokument bis dahin nur lesbar ist; er nennt beide Wege heraus, denn den
// zweiten (Begleitdatei entfernen) errät niemand von selbst.
// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 122): Liegt an
// der Stelle eine Datei, die nicht dazugehört, nennt der Hinweis sie. Er steht
// länger, weil er einen Dateinamen und eine einzutragende Zeile trägt.
export function meldeFehlendeTeile(fehlend, ausgelassen) {
  showStatusbarHint(null, teileHinweis({ fehlend, ausgelassen }, t, api.basename));
}

// Speichern unter: OS-Dialog im Main, schreibt, aktualisiert Tab und
// File-Watcher. opts.suggestedName (4T-000586, Epic 3E-000108): nackter
// Dateiname als Dialog-Vorbelegung für pfadlose Tabs — der Main-Handler
// löst ihn im Bereichs-Fall gegen den Bereichs-Root auf, sonst nutzt der
// OS-Dialog seinen Standard-Ordner.
export async function saveTabAs(paneIdx, tabIdx, opts) {
  const pane = state.panes[paneIdx];
  if (!pane) return false;
  const tab = pane.tabs[tabIdx];
  if (!tab) return false;
  uebernimmOffeneZellEingabe({ bleibOffen: true });
  // 4T-000213: Handbuch-Tabs sind read-only — kein Speichern unter.
  // 4T-000277: System-Seiten (Einstellungen) ebenso.
  if (tab.manualPage || tab.systemPage) return false;
  // 4T-003181 (Epic 3E-000492): Wurde das geteilte Dokument schon mit einer
  // Lücke GELADEN, entstünde eine Datei, die wie das ganze Dokument aussieht
  // und es nicht ist; der Hinweis nennt den fehlenden Teil. Ein Reiter, der
  // nur wegen eines abgewiesenen Speicherns oder einer abgelehnten Teilung
  // auf «nur lesen» steht, hält den ganzen Text: Für ihn bleibt «Speichern
  // unter» der Rettungsweg (app/teil-zustand.js).
  if (weiseTextLueckeAb(tab)) return false;
  // 4T-001923: Hat das Dokument einen Pfad, wartet «Speichern unter» hinter
  // einem laufenden Speichern desselben Dokuments; sonst änderte es Pfad und
  // Erwartung des Reiters, während jenes noch schreibt.
  if (!tab.path) return speichereReiterUnter(paneIdx, tabIdx, tab, opts);
  return reiheSpeichern(tab.path, true, () => {
    const ort = findeReiterOrt(tab);
    if (!ort) return false;
    return speichereReiterUnter(ort.paneIdx, ort.tabIdx, tab, opts);
  });
}

// Der eigentliche Vorgang von saveTabAs, bei einem Dokument mit Pfad in der
// Reihe dieses Pfads.
async function speichereReiterUnter(paneIdx, tabIdx, tab, opts) {
  // 4T-003204: Text des Reiters beim Start, für den Fall eines Ziels außerhalb.
  const inhaltBeimStart = tab.content;
  // 4T-000572, 4T-000604; Nachtrag 5 vom 2026-12-23 zu 4T-003181: Die vor dem
  // Schreiben übernommenen Werte (Ansicht-Schalter eines Reiters ohne Pfad,
  // Zeitstempel) als Abbildung, die nach dem Schreiben auf einen inzwischen
  // neueren Text erneut wirkt (vorgabenFuerSpeichernUnter).
  const mitVorgaben = vorgabenFuerSpeichernUnter(tab);
  let contentToSave = mitVorgaben(tab.content);
  const contentTakenOver = contentToSave !== tab.content;
  try {
    // 4T-003181: Der zuletzt gelesene Stand geht mit. Gebraucht wird er nur,
    // wenn das Ziel eine Datei desselben geteilten Dokuments ist; dann läuft
    // der Vorgang im Haupt-Prozess als Speichern, samt Konflikt-Abgleich.
    const result = await api.saveFileAs(
      tab.path || (opts && opts.suggestedName) || null,
      contentToSave,
      undefined,
      { expected: tab.originalContent },
    );
    // 4T-003181: Hält das Speichern auf das eigene Dokument an (Konflikt,
    // fehlender Teil, Teilungs-Frage), übernimmt der gewöhnliche Speicher-Weg
    // mit seinen Dialogen; geschrieben ist an dieser Stelle nichts.
    // 4T-003420: nach dem Dialog mit der Stelle, die der Reiter jetzt hat;
    // ist er inzwischen geschlossen, gibt es nichts mehr zu speichern.
    if (result && result.eigenesZiel && result.reason) {
      const ort = findeReiterOrt(tab);
      return ort ? schreibeReiter(ort.paneIdx, ort.tabIdx, tab) : false;
    }
    // W-03 (4T-000309): {ok, canceled, error}-Vertrag. Abbruch: still false.
    // 4T-002875: Schreibfehler ueber `meldeSpeicherFehlschlag` mit dem
    // gewählten Ziel, das der Kanal als `pfad` mitgibt.
    if (!result || !result.ok) {
      if (!istStillerAbbruch(result)) {
        await meldeSpeicherFehlschlag((result && result.pfad) || tab.path || '', result);
      }
      return false;
    }
    if (result.ausserhalbBereich) return uebernimmAusserhalb(paneIdx, tab, inhaltBeimStart);
    const oldPath = tab.path;
    tab.path = result.path;
    // Nachtrag 5 vom 2026-12-23: Hat der Anwender während des Schreibens
    // weitergetippt, folgen nur die übernommenen Werte in den neueren Text.
    // 4T-003448: Die Ansicht folgt sofort, auch ohne Eingabe. Trüge sie bis zum
    // Neuaufbau unten den alten Text, nähme eine Eingabe während der Umstellung
    // der Beobachtung die Werte wieder aus dem Reiter.
    if (contentTakenOver) {
      uebernimmGeschriebenenStand(tab, inhaltBeimStart, contentToSave, mitVorgaben);
    }
    // 4T-003181: Der geschriebene Stand weicht vom Puffer ab, wenn der
    // Haupt-Prozess die Zuordnungs-Zeile eines geteilten Dokuments entfernt
    // hat (die Kopie ist eine eigenständige Datei) oder das eigene Dokument
    // neu zerlegt hat; 4T-002539 (E-D, E-E): ebenso nach Schema-Schritten oder
    // einer ausgeführten Schema-Änderung. Der Puffer zieht nach, wie beim Speichern.
    // Nachtrag vom 2026-12-23: Eine Eingabe während des Schreibens bleibt im
    // Reiter, nur die Zuordnungs-Zeile folgt (uebernimmGeschriebenenStand).
    const neu = result.content;
    if (typeof neu === 'string') {
      uebernimmGeschriebenenStand(tab, contentToSave, neu);
      contentToSave = neu;
    }
    // Der ganze Text steht jetzt in dieser Datei; ein Nur-Lese-Zustand aus
    // einem abgewiesenen Speichern oder einer abgelehnten Teilung endet.
    gibReiterFrei(tab);
    // 4T-001923: Erwartung auf den geschriebenen Stand; eine Eingabe während
    // des Schreibens bleibt als ungespeichert markiert.
    tab.originalContent = contentToSave;
    tab.dirty = tab.content !== contentToSave;
    // R4-12 (4T-000180): wie in saveTab — Embed-Frische anderer Panes.
    invalidatePaneRenderCache();
    // 4T-002404: vor dem Neu-Zeichnen unten, das die Markierung mitzeichnet.
    zeigeKarteiBefunde(result.path, result.karteiBefunde, {
      vonHand: true,
      umgebung: speicherHinweisUmgebung(),
    });
    zeigeDefinitionsBelegHinweis(result, showStatusbarHint);
    // 4T-003420: Ein inzwischen geschlossener Reiter beobachtet nichts mehr.
    if (findeReiterOrt(tab)) await stelleBeobachtungUm(oldPath, result.path, state);
    // 4T-003420 (Zweitblick Runde 1): Die Anzeige folgt der Stelle, die der
    // Reiter nach dem Warten hat. Mit der gemerkten Stelle bliebe nach dem
    // Schließen eines Reiters davor der Editor auf dem alten Stand, und seine
    // nächste Eingabe nähme die übernommenen Werte wieder aus dem Reiter.
    const jetzt = findeReiterOrt(tab);
    const jetztAktiv = !!jetzt && jetzt.tabIdx === state.panes[jetzt.paneIdx].activeIndex;
    if (jetzt) renderTabbar(jetzt.paneIdx);
    // 4T-000585 (Epic 3E-000108): Titelzeile zeigt den neuen Dateinamen (der
    // Tab kann vorher pfadlos gewesen sein — Unbenannt-Platzhalter).
    if (jetztAktiv) updateTitleLineForPane(jetzt.paneIdx);
    // 4T-002151 (Epic 3E-000340): Hat das Dokument einen neuen Pfad (erstes
    // Speichern, Speichern unter in einen anderen Ordner) oder neuen Inhalt
    // (uebernommene Frontmatter-Werte), wird die Ansicht neu aufgebaut; sonst
    // loesten relative Bild-Verweise erst beim naechsten Wechsel der Ansicht
    // gegen den neuen Ordner auf. Der Pfad ist Teil des Render-Skip-Vergleichs,
    // der Zwischenspeicher ist oben ohnehin geleert (Muster reloadFile).
    // renderPaneContent gleicht den Editor selbst ab und ersetzt damit den
    // frueheren syncEditorForPane-Aufruf fuer die uebernommenen
    // Editor-Ansicht-Flags (4T-000572); dabei zieht es auch den Pfad der
    // Live-Bloecke nach. Ein nicht aktives Dokument rendert beim Aktivieren.
    if (jetztAktiv && (oldPath !== result.path || contentTakenOver)) {
      renderPaneContent(jetzt.paneIdx);
    }
    if (jetztAktiv && jetzt.paneIdx === state.activePaneIndex) {
      updateWindowTitle();
    }
    persistState();
    await schliesseDubletten(tab, { zustand: state, closeTab });
    return true;
  } catch (err) {
    await meldeSpeicherFehlschlag(tab.path || '', ausnahmeAlsAntwort(err));
    return false;
  }
}

export function saveCurrentTab() {
  const pane = state.panes[state.activePaneIndex];
  if (!pane || pane.activeIndex < 0) return Promise.resolve(false);
  return saveTab(state.activePaneIndex, pane.activeIndex);
}

export function saveCurrentTabAs() {
  const pane = state.panes[state.activePaneIndex];
  if (!pane || pane.activeIndex < 0) return Promise.resolve(false);
  return saveTabAs(state.activePaneIndex, pane.activeIndex);
}

// 4T-000041 (Epic 3E-000008): Export 'Portables Markdown...'. Konvertiert
// perspective-table-Codebloecke im aktiven Tab durch inline HTML-Tabellen und
// speichert das Ergebnis ueber den OS-Save-As-Dialog. Vorbelegung des
// Dateinamens '<basename>-portable.md'. Der aktive Tab bleibt unveraendert.

// 4T-001471 (Epic 3E-000178): Mermaid-Fences durch ihr eingebranntes Bild
// ersetzen. Unveraendert bleibt der Fence in drei Faellen: die Erweiterung ist
// ausgeschaltet (Gleichlauf zur gerenderten Ansicht, die den Block dann als
// Code laesst), der Text traegt kein Diagramm, oder das Bild erkennt sich als
// Fehler (Epic-Entscheidung E4).
async function replaceMermaidFencesForExport(text) {
  const source = String(text == null ? '' : text);
  if (!isExtensionActive('mermaid')) return source;
  if (!hasMermaidFence(source)) return source;
  // 4T-002838 (Epic 3E-000447): Gezeichnet wird der Rumpf, den auch die
  // Ansicht zeichnet, also nach der Block-Regel des Mermaid-Diagramms. Der
  // Export-Text trägt die Maske `\%%` weiter, damit ein stehen gebliebener
  // Block beim Wieder-Öffnen sie als Maske liest (portable-fences.js); im Bild
  // steht sie wie in der Ansicht als `%%`. 4T-003046 (Story 4S-000127, AK10): in jedem Arbeitsmodus.
  const zeichenRumpf = (body) => sonderRumpfOhneKommentare('mermaid', body, isExtensionActive);
  const bilder = await renderMermaidSvgsForExport(collectMermaidSources(source).map(zeichenRumpf));
  if (bilder.size === 0) return source;
  // Die Ersetzung laeuft ueber eine Callback-Funktion, nie ueber einen
  // Ersetzungs-TEXT, in dem Dollar-Folgen des SVG Sonderzeichen waeren
  // (Fehlerklasse L7, Beleg 4T-001423).
  return replaceMermaidFences(source, (body) => {
    const svgHtml = bilder.get(zeichenRumpf(body));
    return svgHtml ? mermaidSvgBlock(svgHtml, t('export.mermaidAlt')) : null;
  });
}
export async function exportCurrentTabAsPortable() {
  const pane = state.panes[state.activePaneIndex];
  const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
  if (!tab) return false;
  // 4T-003181 (Epic 3E-000492): Die Ausgabe ist eine neue Datei wie bei
  // «Speichern unter»; mit einer Lücke im geladenen Text sähe sie aus wie das
  // ganze Dokument. Abgewiesen wird deshalb wie in `saveTabAs`.
  if (weiseTextLueckeAb(tab)) return false;
  try {
    // 4T-000512 (Epic 3E-000092): aktive UI-Sprache fuer die statische
    // Ereignis-Tabelle im Export.
    // 4T-001594 (Epic 3E-000129): Bei einer eingespielten eigenen Sprache kommt
    // der Katalog mit. Der dritte Leser sitzt in src/shared und kennt das
    // Benutzerprofil nicht — er kann eine Datei ausserhalb des Buendels nicht
    // selbst lesen und bekommt die Beschriftungen deshalb vom Aufrufer.
    // Fehlt die Datei, steht getLanguage() bereits auf der Rueckfall-Sprache,
    // und der mitgelieferte Weg greift ohne Sonderfall.
    // 4T-002025: Diagramme in Karten einer Canvas-Fläche vor der Umwandlung
    // markieren; sie werden unten gegen ihren Karten-Text aufgelöst.
    // 4T-002518: Dashboards mit der Vorbelegung als statischer Text und helles
    // Bild, VOR der Umwandlung, damit ihr Markdown dieselben Regeln durchläuft.
    const mitDashboards = await replaceDashboardFencesForExport(tab.content, tab.path || '');
    const kartenDiagramme = markiereKartenDiagrammeFuerExport(mitDashboards);
    let portableText = api.convertMarkdownPortable(
      kartenDiagramme.text,
      getLanguage(),
      isCustomLocale(getLanguage()) ? currentDictionary() : undefined,
    );
    // 4T-000435 (Epic 3E-000081): journal-nav-Fences werden im Export durch die
    // statische Perioden-Beschriftung ersetzt (ohne Anlage-Links); außerhalb
    // eines Journal-Eintrags bleibt der Fence unverändert.
    portableText = await replaceJournalNavFencesForExport(portableText, tab.path || '');
    // 4T-001066 (Epic 3E-000212): Timeline-Fences werden zum statischen Gitter
    // als Pipe-Tabelle (ohne Anlage-Links); außerhalb eines Journal-Eintrags
    // bleibt der Fence ebenfalls unverändert.
    portableText = await replaceJournalTimelineFencesForExport(portableText, tab.path || '');
    // 4T-001471 (Epic 3E-000178): Mermaid-Fences werden als inline SVG
    // eingebrannt, im Hell-Theme und unabhaengig vom Ansichts-Modus des Tabs;
    // ein fehlerhaftes Diagramm und der Aus-Zustand der Erweiterung lassen den
    // Fence stehen. Zuletzt in der Kette, weil die beiden Journal-Ersetzungen
    // keine Diagramme erzeugen und die Reihenfolge damit frei ist.
    portableText = await replaceMermaidFencesForExport(portableText);
    // 4T-002025 (Epic 3E-000192): Diagramme zu Tabellen werden als hell
    // gezeichnetes Bild eingebrannt. Gesucht wird im umgewandelten Text,
    // aufgelöst gegen den Text des Reiters: Dort steht die Datentabelle noch
    // als Block, im umgewandelten Text ist sie schon eine HTML-Tabelle. Ein
    // nicht zeichenbares Diagramm und der Aus-Zustand lassen den Block stehen.
    portableText = await replaceChartFencesForExport(portableText, {
      dokumentText: tab.content,
      basePath: tab.path || '',
      karten: kartenDiagramme.karten,
    });
    let suggestedPath = null;
    if (tab.path) {
      // '.md'-Suffix durch '-portable.md' ersetzen, falls vorhanden;
      // sonst '-portable.md' anhaengen.
      if (/\.md$/i.test(tab.path)) {
        suggestedPath = tab.path.replace(/\.md$/i, '-portable.md');
      } else {
        suggestedPath = tab.path + '-portable.md';
      }
    }
    const result = await api.saveFileAs(suggestedPath, portableText);
    // W-03/K-05 (4T-000309): Abbruch meldet jetzt false (nicht faelschlich true);
    // 4T-002875: Schreibfehler ueber `meldeSpeicherFehlschlag`.
    if (!result || !result.ok) {
      if (!istStillerAbbruch(result)) {
        await meldeSpeicherFehlschlag((result && result.pfad) || suggestedPath || '', result);
      }
      return false;
    }
    return true;
  } catch (err) {
    await meldeSpeicherFehlschlag('', ausnahmeAlsAntwort(err));
    return false;
  }
}

// --- Ausgabe der Canvas-Fläche als JSON-Canvas-Datei (4T-001805) ----------------
//
// Derselbe Ablauf wie beim portablen Export darüber — Inhalt holen, umwandeln,
// Ziel vorschlagen, über die Preload-Brücke speichern —, um zwei Schritte
// erweitert: die Auflösung der Verweis-Ziele zu Pfaden, die das fremde Format
// verlangt, und die Ergebnis-Meldung mit dem Verlust-Bericht.
//
// **Die Übersetzung steht nicht hier**, sondern im prozessneutralen Kern
// `canvas-austausch.js`; dieses Modul besorgt das, was der Kern bewusst nicht
// kann — Bereich, Dateisystem und Sprache (Architektur-Entscheidungen des Epics
// 3E-000292 vom 2026-09-19).
//
// Die beiden Canvas-Module kommen über **Laufzeit-Importe**, wie sie der
// Canvas-Ordner in der Gegenrichtung schon benutzt: Ein statischer Bezug zöge
// die beiden Ordner in eine Kopplung, die der Ordner-Import-Wächter als Ratsche
// eingefroren hat.

// Die Ziel-Angaben einer Fläche als Abbildung «geschriebenes Ziel → Pfad», vom
// Hauptprozess aufgelöst. Ein Ziel, das er nicht findet, fehlt in der Abbildung;
// der Kern zählt es dann als Posten und schreibt es, wie es auf der Karte steht.
async function zielAbbildungFuer(flaeche, dokumentPfad, zerlegeZiel) {
  const ziele = new Map();
  if (!dokumentPfad) return ziele;
  const anfragen = [];
  const anker = new Map();
  for (const el of flaeche.model.elemente) {
    if (!el || el.art !== 'karte') continue;
    const istBild = el.doc == null && el.bild != null;
    const roh = el.doc != null ? el.doc : el.bild;
    if (roh == null || String(roh) === '') continue;
    const geschrieben = String(roh);
    if (anker.has(geschrieben)) continue;
    // Das Bild-Ziel trägt keinen Anker; die Zerlegung gilt dem Dokument-Verweis
    // und liefert für ein Bild denselben Pfad zurück.
    const zerlegt = istBild ? { pfad: geschrieben, anker: '' } : zerlegeZiel(geschrieben);
    anker.set(geschrieben, zerlegt.anker || '');
    anfragen.push({ pfad: zerlegt.pfad, art: istBild ? 'bild' : 'doc', geschrieben });
  }
  if (anfragen.length === 0) return ziele;
  let antwort;
  try {
    antwort = await api.resolveCanvasExchangeTargets(
      dokumentPfad,
      anfragen.map((a) => ({ pfad: a.pfad, art: a.art })),
    );
  } catch {
    antwort = null;
  }
  if (!antwort || !antwort.ok || !Array.isArray(antwort.treffer)) return ziele;
  const gefunden = new Map(antwort.treffer.map((tr) => [String(tr.pfad), String(tr.datei)]));
  for (const anfrage of anfragen) {
    const datei = gefunden.get(anfrage.pfad);
    if (!datei) continue;
    const eintrag = { file: datei };
    const ank = anker.get(anfrage.geschrieben);
    // Der Anker wandert in das eigene Feld des fremden Formats; ein `#` im
    // Dateipfad hätte dort keine Aussage.
    if (ank) eintrag.subpath = `#${ank}`;
    ziele.set(anfrage.geschrieben, eintrag);
  }
  return ziele;
}

// Der Vorschlag für den Speichern-Dialog: der Name des Dokuments mit der
// Endung '.canvas', in seinem Ordner. Ohne Pfad entscheidet der Dialog.
function canvasZielVorschlag(dokumentPfad) {
  if (!dokumentPfad) return null;
  const ohneEndung = String(dokumentPfad).replace(/\.[^./\\]+$/, '');
  return `${ohneEndung}.canvas`;
}

/**
 * Gibt die Fläche, deren Reiter in der Canvas-Ansicht gewählt ist, als Datei im
 * offenen Format JSON Canvas aus (Story 4S-000959).
 *
 * @returns {Promise<boolean>} true, wenn eine Datei geschrieben wurde.
 */
export async function exportCurrentCanvasAsJsonCanvas() {
  const [pane, verweis, kern] = await Promise.all([
    import('../canvas/canvas-pane.js'),
    import('../canvas/canvas-verweis-anzeige.js'),
    import('../../../shared/canvas/canvas-austausch.js'),
  ]);
  const gewaehlt = pane.aktiveCanvasFlaeche(state.activePaneIndex);
  // Reißleine hinter der Verfügbarkeits-Bedingung `canvasFlaecheOffen`: Ohne
  // offene Canvas-Ansicht gibt es keine gewählte Fläche, und ein stiller
  // Fehlschlag wäre für den Anwender von einem Fehler nicht zu unterscheiden
  // (Guard-Muster der Flächen-Kommandos).
  if (!gewaehlt) {
    showStatusbarHint('canvas.austausch.keineFlaeche', { duration: 2500, error: true });
    return false;
  }
  try {
    const ziele = await zielAbbildungFuer(
      gewaehlt.flaeche,
      gewaehlt.dokumentPfad,
      verweis.zerlegeZiel,
    );
    const { canvas, verluste } = kern.flaecheNachJsonCanvas(gewaehlt.flaeche.model, { ziele });
    const result = await api.saveFileAs(
      canvasZielVorschlag(gewaehlt.dokumentPfad),
      kern.serialisiereJsonCanvas(canvas),
      'jsonCanvas',
    );
    // Abbruch im Speichern-Dialog ist kein Fehler: keine Datei, keine Meldung.
    // 4T-002875: Schreibfehler ueber `meldeSpeicherFehlschlag`.
    if (!result || !result.ok) {
      if (!istStillerAbbruch(result)) {
        await meldeSpeicherFehlschlag((result && result.pfad) || '', result);
      }
      return false;
    }
    await api.showCanvasExchangeReport({
      richtung: 'export',
      zahlen: {
        karten: canvas.nodes.filter((k) => k.type === 'text' || k.type === 'file').length,
        gruppen: canvas.nodes.filter((k) => k.type === 'group').length,
        verbindungen: canvas.edges.length,
      },
      uebrigeFlaechen: gewaehlt.uebrige,
      verluste,
    });
    return true;
  } catch (err) {
    await meldeSpeicherFehlschlag('', ausnahmeAlsAntwort(err));
    return false;
  }
}
