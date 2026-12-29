// --- Ansichts-Kern ----------------------------------------------------------
// 4T-000179 (Epic 3E-000039): aus renderer.js extrahiertes Modul.
// 4T-000989 (Epic 3E-000196): in den Ordner views/ geteilt; hier bleiben der
// Ansichts-Modus samt Editor-Ansicht-Schaltern, das automatische Speichern,
// die Statusbar-Hinweise, der Persist-Helfer der Einstellungen, der
// Empty-State und die Sitzungs-Persistenz der Panes.
'use strict';

import { t } from '../../i18n.js';

import { api, settingWriteAccepted } from '../app/api.js';
import {
  EDITOR_VIEW_FM_KEYS,
  activeTab,
  areaPanelVisiblePref,
  dialogDepth,
  emptyState,
  getPaneEls,
  paneRoots,
  panesContainer,
  state,
  statusbarHint,
} from '../app/app-state.js';
// 4T-000572 (Epic 3E-000105): Frontmatter-Lesen/-Schreiben der dokument-
// gebundenen Editor-Ansicht-Schalter. Direkter Import aus dem Electron-
// freien Shared-Modul (Muster live-widgets.js), damit die Content-
// Transformation ohne Preload-Bruecke unit-testbar bleibt.
import { extractFrontmatter, writeFrontmatter } from '../../../shared/markdown/frontmatter.js';
import { paneEditors, syncEditorForPane, updateWindowTitle } from '../editor/editor.js';
import { reportMenuStateNow, syncToolbarToActiveTab, weiseTextLueckeAb } from '../tabs/tabs.js';
// 4T-000459 (Epic 3E-000085): Gruppen-Anteil des Panes-Snapshots (reiner Helfer).
import { buildGroupsSnapshot } from '../tabs/tab-groups.js';
// 4T-002334 (Epic 3E-000264): Sitzungs-Einträge der System-Seiten (Masken-Dokument).
import { systemTabsFuer } from '../app/sitzungs-maske.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
// 4T-000991 (Epic 3E-000196): bookmarks.js ist in den Feature-Ordner bookmarks/
// geteilt.
import { applyBookmarksVisibility } from '../bookmarks/bookmarks.js';
// 4T-003205: Die Bedingung «hat Lesezeichen» steht nur dort (beide Abschnitte).
import { hasAnyBookmarks } from '../bookmarks/bookmarks-tree.js';
import { refreshSearchIfVisible } from '../search/search.js';

// 4T-000989: Laufzeit-Zyklen des Ordners. views (Kern) ruft renderTabbar/
// renderPaneContent und die Zeitstempel-Automatik, waehrend pane-render den
// Empty-State und save-export Hinweis, Persistenz und Frontmatter-
// Transformation zurueckruft. Beide Richtungen sind reine Funktionsaufrufe
// zur Laufzeit (Muster der dokumentierten Modularisierungs-Zyklen
// views <-> editor, history-status, templates, title-line).
// 4T-001047 (Epic 3E-000151): Zeichnen und Einpassen kommen aus der Pane-Ebene,
// die Verfuegbarkeits-Regel aus dem zyklusfreien Modus-Modul (Begruendung im
// Kopf von mindmap-modus.js).
import {
  MINDMAP_JUMP_EVENT,
  fitMindmap,
  renderMindmap,
  setzeCursorAufZeile,
} from '../mindmap/mindmap-pane.js';
import { resolveViewModeForTab } from '../mindmap/mindmap-modus.js';
// 4T-001653 (Epic 3E-000287): Zeichnen und Einpassen der Canvas kommen wie bei
// der Mindmap aus der Pane-Ebene.
import { fitCanvas, fokussiereCanvas, renderCanvas } from '../canvas/canvas-pane.js';
import { istCanvasModusVerfuegbar } from '../canvas/canvas-modus.js';
// 4T-001847 (Epic 3E-000110): Die Tafel folgt demselben Zuschnitt — die
// Verfuegbarkeits-Regel aus dem zyklusfreien Modus-Modul, das Zeichnen aus der
// Pane-Ebene.
import { istTafelModusVerfuegbar } from '../kanban/kanban-modus.js';
import { renderKanban } from '../kanban/kanban-pane.js';
import { beendeTafelSuche } from '../kanban/kanban-suche.js';
// 4T-002160 (Epic 3E-000149): Die Praesentation folgt demselben Zuschnitt.
import { istPraesentationsModusVerfuegbar } from '../presentation/presentation-modus.js';
import {
  fokussierePraesentation,
  raeumePraesentationAuf,
  renderPresentation,
} from '../presentation/presentation-pane.js';
import { renderPaneContent } from './pane-render.js';
// 4T-001923: Reihung je Dokument-Pfad und Wiederfinden des Reiters danach.
import {
  findeReiterOrt,
  reiheSpeichern,
  speichernVonHandOffen,
  stampTabTimestamps,
} from './save-export.js';
import { sicherungsGrund, speichereGegenStand } from './speicher-fehler.js';
import { zeigeDefinitionsBelegHinweis, zeigeKarteiBefunde } from './speicher-hinweise.js';
import { renderTabbar } from './tabbar.js';
import {
  applyContentViewClass,
  EDIT_VIEW_MODES,
  isViewMode,
  zielAnsichtDesAenderungsmodus,
} from './view-modes.js';
// 4T-001712 (Epic 3E-000300): Der Ansichts-Wechsel entfernt das Tabellen-Widget
// samt offenem Eingabefeld; die Eingabe wird vorher uebernommen.
import { uebernimmOffeneZellEingabe } from '../live/live-table-zelle.js';
import { uebernimmOffeneDatentabellenEingabe } from '../query/perspective-datatable-editor.js';
// 4T-002641 (Epic 3E-000397): Die Stelle wandert beim Ansichts-Wechsel mit.
import { verlasseAnzeige } from './lese-position.js';

// 4T-000179: Diese beiden Laufzeit-Flags werden ausschliesslich hier
// geschrieben und bleiben deshalb modul-privat; ueber die Modul-Grenze fuehrt
// kein beschreibbarer Export (Entwicklungsrichtlinien).
let autoSaveTimer = null;
let hintTimer = null;
// 4T-002935: Zustand der gekürzten Statusleisten-Meldung unter dem Zeiger.
let hintDauer = 1000;
let hintUnterZeiger = false;
// 4T-003504: Ein Hinweis mit `halten` steht; die jüngste gewöhnliche Meldung wartet.
let hintGehalten = false;
let hintDanach = null;
// Ruft den Absender, wenn eine andere Meldung seine vor Ablauf ersetzt.
let hintVerdraengt = null;
let hintZeigerGebunden = false;

// --- View-Modus + Toggles (alle pro Tab) ------------------------------------
export function setViewMode(mode) {
  // 4T-001047 (Epic 3E-000151): 'mindmap' als fuenfter Modus. Ist die
  // Erweiterung aus, faellt er auf die Lese-Ansicht zurueck, statt eine
  // leere Pane zu zeigen (Story 4S-000804, AK7).
  const gewuenscht = resolveViewModeForTab(mode);
  // 4T-001054: Die Modus-Liste kommt aus view-modes.js, nicht als sechste
  // Kopie hierher.
  if (!isViewMode(gewuenscht)) return;
  const tab = activeTab();
  if (!tab) return;
  mode = gewuenscht;
  // 4T-000277: System-Seiten (Einstellungen) kennen keine View-Modi — das
  // Seiten-DOM ersetzt Editor und Render-Pane vollstaendig.
  if (tab.systemPage) return;
  // 4T-001653 (Epic 3E-000287): Der Canvas-Modus ist dokument-abhaengig
  // (Anordnung des Product Owners vom 2026-09-09). Schaltflaeche und
  // Menue-Eintrag sind ohne Flaeche bereits deaktiviert; dies ist die
  // Reissleine fuer den Weg ueber Tastenkuerzel und Kommando-Palette.
  // 4T-001656: Dieselbe Reissleine deckt den Aus-Zustand der Erweiterung mit,
  // weil istCanvasModusVerfuegbar seither beide Bedingungen prueft.
  // Stiller Verzicht statt Rueckfall auf einen anderen Modus: Der Nutzer hat
  // eine Ansicht gewaehlt, die es hier nicht gibt — ihn dafuer aus seiner
  // aktuellen zu werfen, waere die schlechtere Antwort.
  if (mode === 'canvas' && !istCanvasModusVerfuegbar(tab)) return;
  // 4T-001847 (Epic 3E-000110): Dieselbe Reissleine fuer die Tafel. Sie traegt
  // beide Bedingungen — Erweiterung an und Dokument ist eine Tafel —, weil
  // istTafelModusVerfuegbar beide prueft. Stiller Verzicht statt Rueckfall,
  // woertlich aus demselben Grund wie eine Zeile darueber.
  if (mode === 'kanban' && !istTafelModusVerfuegbar(tab)) return;
  // 4T-002160 (Epic 3E-000149): Dieselbe Reissleine fuer die Praesentation,
  // woertlich aus demselben Grund.
  if (mode === 'presentation' && !istPraesentationsModusVerfuegbar(tab)) return;

  if (tab.viewMode !== mode && !uebernimmOffeneZellEingabe()) return;
  tab.viewMode = mode;
  verlasseAnzeige(state.activePaneIndex);
  // 4T-001907: Der Wechsel der Ansicht beendet den Filter der Tafel; wer
  // zurückkommt, sieht wieder alle Karten.
  if (mode !== 'kanban') beendeTafelSuche(state.activePaneIndex);
  // 4T-002162 (Befund vom 2026-10-10): Wer die Folien verlaesst, laesst keine
  // Folie stehen; beim naechsten Eintritt wird die Flaeche neu gebaut.
  raeumePraesentationAuf(state.activePaneIndex);
  // Edit-Modus ist nur in Source/Split/Live sinnvoll. Beim Wechsel auf
  // "Gerendert" wird der Edit-Modus automatisch ausgeschaltet, damit der
  // Statusbar-Toggle konsistent zum sichtbaren View ist. Bei Source,
  // Split und Live (4T-000085) wird Edit-Modus NICHT automatisch
  // eingeschaltet — der User aktiviert ihn explizit via Strg+E oder
  // den Bearbeiten-Button. So bleibt Live konsistent zu Source und
  // Split (alle drei zeigen den Editor read-only, bis User editieren
  // will).
  //
  // 4T-002193 (Story 4S-000051, AK6): Ein Abstecher in die Lese-Ansicht
  // ändert den Bearbeiten-Zustand des Reiters nicht. Das Ausschalten bleibt,
  // damit der Stift in «Gerendert» zur Ansicht passt; der Zustand davor wird
  // aber vermerkt und bei der Rückkehr in eine der drei Bearbeitungs-Ansichten
  // wiederhergestellt. Ohne den Vermerk war er nach Gerendert › Quellcode
  // verloren, und der Anwender musste den Stift erneut drücken (Abnahme
  // 3E-000301, Befund 2). Über Mindmap, Canvas, Tafel und Präsentation hinweg
  // bleibt der Vermerk stehen, bis eine Bearbeitungs-Ansicht erreicht ist. Die
  // Wiederherstellung steht vor der Verzweigung unten, weil dort Editor und
  // Statusleiste abgeglichen werden.
  if (mode === 'rendered' && tab.editMode) {
    tab.editMode = false;
    tab.bearbeitenVorLeseAnsicht = true;
  } else if (tab.bearbeitenVorLeseAnsicht && EDIT_VIEW_MODES.includes(mode)) {
    tab.editMode = true;
    tab.bearbeitenVorLeseAnsicht = false;
  }
  const els = getPaneEls(state.activePaneIndex);
  applyContentViewClass(els.content, `view-${mode}`);
  // 4T-000351 (Epic 3E-000063): Beim Wechsel in einen Modus mit sichtbarem
  // Render-Pane (Gerendert/Geteilt) das Render-DOM aus dem aktuellen
  // tab.content aufbauen. syncEditorForPane synchronisiert nur den Editor;
  // ausserhalb des Split-Modus laeuft bei Quelltext-Aenderungen kein
  // schedulePreviewUpdate, das Render-Pane bliebe sonst auf dem Stand des
  // letzten Renders stehen (im reinen Quelltext-Modus eingegebene Aenderungen
  // erschienen beim Wechsel in die gerenderte Ansicht nicht). renderPaneContent
  // ruft syncEditorForPane selbst auf und ueberspringt den Voll-Render per
  // Skip-Cache, wenn sich content/Pfad/Sprache/Theme nicht geaendert haben.
  if (mode === 'rendered' || mode === 'split') {
    renderPaneContent(state.activePaneIndex);
  } else if (mode === 'mindmap') {
    // 4T-001047: Die Karte baut auf tab.content auf, nicht auf dem Editor;
    // ein Editor-Abgleich ist hier ohne Wirkung. Nach dem Zeichnen einmal
    // einpassen, damit der Nutzer die ganze Karte sieht.
    renderMindmap(state.activePaneIndex);
    fitMindmap(state.activePaneIndex);
  } else if (mode === 'canvas') {
    // 4T-001653: Wie die Mindmap baut die Fläche auf tab.content auf und nicht
    // auf dem Editor; ein Editor-Abgleich wäre hier ohne Wirkung. Das
    // Einpassen nach dem Zeichnen holt die Fläche ins Bild — sie liegt um den
    // Ursprung herum und wäre bei Zoom 1 ohne Verschiebung nur zur Hälfte
    // sichtbar.
    renderCanvas(state.activePaneIndex);
    fitCanvas(state.activePaneIndex);
    // 4T-001654: Der Editor ist in dieser Ansicht per CSS versteckt und gibt
    // den Fokus an den Dokument-Rumpf ab. Ohne einen Träger erreichte kein
    // Tastendruck die Fläche — weder `Entf` noch `Strg+Z` (Befund des
    // Product Owners vom 2026-09-10).
    fokussiereCanvas(state.activePaneIndex);
  } else if (mode === 'kanban') {
    // 4T-001847 (Epic 3E-000110): Wie Mindmap und Canvas baut die Tafel auf
    // tab.content auf und nicht auf dem Editor; ein Editor-Abgleich waere hier
    // ohne Wirkung. Die Zeichnung selbst haengt in 4T-001848 an dieser Stelle.
    renderKanban(state.activePaneIndex);
  } else if (mode === 'presentation') {
    // 4T-002160 (Epic 3E-000149): Wie die Tafel baut die Folie auf tab.content
    // auf. Beim Eintritt steht die Folie der Schreibmarke (Fokus fuer das
    // Blaettern per Tastatur auf der Flaeche, Story 4S-001049, AK3).
    renderPresentation(state.activePaneIndex, { anSchreibmarke: true });
    fokussierePraesentation(state.activePaneIndex);
  } else {
    syncEditorForPane(state.activePaneIndex);
  }
  syncToolbarToActiveTab();
  persistState();
  // Modus-Wechsel kann den Such-Scope aendern (Quelltext <-> Vorschau).
  refreshSearchIfVisible();
}

// 4T-001054 (Epic 3E-000151): Sprung aus der Mindmap. Die Karte meldet nur den
// Wunsch; welcher Modus die Stelle zeigt, entscheidet die Ansichts-Ebene.
// Geteilte Ansicht, weil der Nutzer die Quellzeile und das gerenderte
// Dokument nebeneinander sehen soll (PO-Entscheidung vom 2026-08-16). Der
// Cursor wird erst **nach** dem Wechsel gesetzt: Im Mindmap-Modus ist der
// Editor ausgeblendet, und ein Sprung dorthin bliebe unsichtbar.
document.addEventListener(MINDMAP_JUMP_EVENT, (ev) => {
  const detail = ev && ev.detail ? ev.detail : {};
  if (detail.zeile == null) return;
  setViewMode('split');
  setzeCursorAufZeile(
    detail.paneIdx != null ? detail.paneIdx : state.activePaneIndex,
    detail.zeile,
  );
});

// 4T-000572 (Epic 3E-000105): Frontmatter-Update fuer Editor-Ansicht-Schalter als
// reine Content-Transformation. updates ist ein Objekt Frontmatter-Key →
// Boolean. Liefert den neuen Dokument-Text oder null, wenn nicht geschrieben
// werden kann (defektes YAML wird nie ueberschrieben, Muster history-status).
// writeFrontmatter legt bei frontmatter-losen Dokumenten einen Block an und
// erhaelt EOL-Stil, Kommentare und fremde Schluessel.
export function buildEditorViewFrontmatterUpdate(content, updates) {
  const source = typeof content === 'string' ? content : '';
  let fm;
  try {
    fm = extractFrontmatter(source);
  } catch {
    return null;
  }
  if (!fm || fm.parseError) return null;
  const data = { ...(fm.data || {}), ...updates };
  const result = writeFrontmatter(source, data);
  if (!result.ok || typeof result.text !== 'string') return null;
  return result.text;
}

// 4T-000572 (Epic 3E-000105, Weg A): gemeinsamer Kern der drei Editor-Ansicht-
// Toggles. Der neue Wert wird in das Frontmatter des aktiven Dokuments
// geschrieben (dokument-gebunden, portabel); die Datei wird dadurch
// aenderungsbeduerftig und ueber den normalen Speicher-Weg persistiert
// (bewusste PO-Entscheidung, konsistent mit numbered-headings). Fluechtig
// (nur Tab-Zustand, kein Frontmatter-Schreiben) bleiben Handbuch- und
// System-Tabs (read-only), fehlende Dateien sowie Unbenannt-Tabs — deren
// abweichende Werte uebernimmt saveTabAs beim ersten Speichern. Bei
// defektem Frontmatter-YAML wird nicht geschrieben (fluechtiger Toggle
// plus Statusbar-Hinweis).
function toggleEditorViewFlag(field) {
  const tab = activeTab();
  if (!tab) return false;
  const paneIdx = state.activePaneIndex;
  const newValue = !tab[field];
  tab[field] = newValue;
  // 4T-003450: ebenso ein Text mit Lücke, dort gilt der Schalter nur am Reiter.
  const writable =
    !!tab.path && !tab.manualPage && !tab.systemPage && !tab.missing && !tab.textUnvollstaendig;
  if (writable) {
    const updated = buildEditorViewFrontmatterUpdate(tab.content, {
      [EDITOR_VIEW_FM_KEYS[field]]: newValue,
    });
    if (updated == null) {
      showStatusbarHint('statusbar.viewToggleYamlError', { duration: 2500, error: true });
    } else if (updated !== tab.content) {
      tab.content = updated;
      const wasDirty = tab.dirty;
      tab.dirty = tab.content !== tab.originalContent;
      if (wasDirty !== tab.dirty) {
        renderTabbar(paneIdx);
        updateWindowTitle();
      }
      scheduleAutoSave();
    }
  }
  syncEditorForPane(paneIdx);
  syncToolbarToActiveTab();
  return true;
}

export function toggleWrapLines() {
  if (!toggleEditorViewFlag('wrapLines')) return;
  persistState();
}

export function toggleShowLineNumbers() {
  if (!toggleEditorViewFlag('showLineNumbers')) return;
  persistState();
  refreshSearchIfVisible();
}

// 4T-000013: Gliederung (Heading-Folding-Gutter) pro Tab toggeln. Analog zu
// toggleShowLineNumbers; reconfiguriert das foldGutter-Compartment ueber
// syncEditorForPane und synchronisiert Statusbar-Button und Menue-Haken.
export function toggleShowFoldGutter() {
  if (!toggleEditorViewFlag('showFoldGutter')) return;
  reportMenuStateNow();
  persistState();
}

// --- Auto-Save (opt-in) ----------------------------------------------------
// Aktiviert per Toggle im Datei-Menue. Speichert nach 2 s Inaktivitaet (per
// scheduleAutoSave aus dem EditorView-Update-Listener) und bei Fenster-
// Fokusverlust alle dirtigen Tabs, die einen Pfad haben. Tabs ohne Pfad
// ("Unbenannt") werden nicht automatisch gespeichert.

// W-20/K-05 (4T-000309): Zentraler Persist-Helfer. Ein Store-Schreibfehler
// (api.setSetting kann rejecten) darf nicht still verpuffen — sonst wirkt die
// Aenderung im Speicher weiter und geht beim Neustart kommentarlos verloren.
// Gibt true/false zurueck und zeigt bei Fehler einen Statusbar-Hinweis.
//
// 4T-002650 (Epic 3E-000416): Eine Abweisung des Hauptprozesses (`{ ok: false,
// error }`) meldet die Hülle in der Konsole mit Schlüssel und Grund und gibt
// false zurück; einen sichtbaren Hinweis gibt es dafür bewusst nicht.
export async function persistSetting(key, value) {
  let antwort;
  try {
    antwort = await api.setSetting(key, value);
  } catch (err) {
    console.warn('setSetting fehlgeschlagen:', key, err);
    showStatusbarHint('statusbar.persistFailed', { duration: 2500, error: true });
    return false;
  }
  return settingWriteAccepted(key, antwort);
}

// 4T-002935 (Fehler 2 der Abnahme vom 2026-11-28): Eine Meldung, die auch nach
// dem Umbruch auf drei Zeilen nicht passt (styles.css, .statusbar-hint), steht
// vollständig im Hinweistext beim Überfahren und bleibt stehen, solange der
// Zeiger auf ihr liegt. Wächter: test/unit/renderer/statusbar-meldung-lesbar.test.js.
function planeHinweisEnde(duration) {
  if (hintTimer) clearTimeout(hintTimer);
  hintTimer = setTimeout(() => {
    hintTimer = null;
    if (hintUnterZeiger) return;
    statusbarHint.classList.remove('visible');
    hintGehalten = false;
    hintVerdraengt = null;
    const danach = hintDanach;
    hintDanach = null;
    if (danach) showStatusbarHint(...danach);
  }, duration);
}

function bindeHinweisZeiger() {
  if (hintZeigerGebunden) return;
  hintZeigerGebunden = true;
  statusbarHint.addEventListener('mouseenter', () => {
    if (!statusbarHint.classList.contains('gekuerzt')) return;
    hintUnterZeiger = true;
    if (hintTimer) clearTimeout(hintTimer);
    hintTimer = null;
  });
  statusbarHint.addEventListener('mouseleave', () => {
    if (!hintUnterZeiger) return;
    hintUnterZeiger = false;
    planeHinweisEnde(hintDauer);
  });
}

// Was die Hinweise nach dem Speichern (speicher-hinweise.js) brauchen, zur
// Zeit des Aufrufs gebunden.
export function speicherHinweisUmgebung() {
  return { hinweis: showStatusbarHint, state, getPaneEls };
}

// `halten` (4T-003504): Der Hinweis bleibt seine Dauer stehen. Eine Meldung ohne
// `error` wartet so lange und erscheint danach; ein Fehler ersetzt ihn sofort.
// `verdraengt`: Rückruf, wenn eine andere Meldung ihn vor Ablauf seiner Dauer ersetzt.
export function showStatusbarHint(messageKey, opts = {}) {
  if (!statusbarHint) return;
  const { error = false, duration = 1000, text, halten = false, verdraengt = null } = opts;
  if (hintGehalten && !error) {
    hintDanach = [messageKey, opts];
    return;
  }
  if (hintVerdraengt) hintVerdraengt();
  hintVerdraengt = verdraengt;
  hintGehalten = halten;
  hintDanach = null;
  const inhalt = text != null ? text : t(messageKey);
  bindeHinweisZeiger();
  statusbarHint.textContent = inhalt;
  statusbarHint.classList.toggle('error', error);
  statusbarHint.classList.add('visible');
  // Gekürzt ist die Meldung, wenn ihr Inhalt höher ist als die begrenzte Fläche.
  const gekuerzt = statusbarHint.scrollHeight > statusbarHint.clientHeight + 1;
  statusbarHint.classList.toggle('gekuerzt', gekuerzt);
  if (gekuerzt) statusbarHint.title = inhalt;
  else {
    statusbarHint.removeAttribute('title');
    // Eine ungekürzte Meldung nimmt den Zeiger nicht an; ein Verlassen käme
    // nie an, deshalb gilt der Zeiger hier als fort.
    hintUnterZeiger = false;
  }
  hintDauer = duration;
  if (hintUnterZeiger) {
    if (hintTimer) clearTimeout(hintTimer);
    hintTimer = null;
    return;
  }
  planeHinweisEnde(duration);
}

// 4T-003504: Die Begleitdatei wird nicht mehr geschrieben (`mdd:defect`), mit dem
// Grund aus mdd-history.js; «Gespeichert» verdeckt den Hinweis nicht.
export function zeigeBegleitdateiHinweis(meldung) {
  const optionen = { duration: 5000, error: true, halten: true };
  showStatusbarHint(`history.defectHint.${sicherungsGrund(meldung)}`, optionen);
}

export function scheduleAutoSave() {
  if (!state.autoSave) return;
  if (autoSaveTimer) clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    performAutoSave();
  }, 2000);
}

// 4T-001923: Kann dieser Reiter im Hintergrund gespeichert werden?
// 4T-000945: Ein erkannter Konflikt setzt ihn aus, bis der Anwender entscheidet
// (Speichern von Hand oder Neuladen); sonst liefe der Hinweis alle zwei
// Sekunden erneut auf. 4T-001291: Dasselbe gilt fuer ein Dokument, das geteilt
// werden muesste; die Frage danach stellt allein das Speichern von Hand.
// 4T-002539 (O6): ebenso eine Tabelle mit geänderter Definition.
function istImHintergrundSpeicherbar(tab) {
  return !!(
    tab.dirty &&
    tab.path &&
    !tab.saveConflict &&
    !tab.splitPending &&
    !tab.definitionPending &&
    !tab.readOnly
  );
}

// 4T-001923: Ein Reiter im Hintergrund gespeichert, in der Reihe seines Pfads
// (save-export.js). Nach dem Warten wird neu geprueft, weil inzwischen ein
// anderes Speichern gelaufen sein kann; der Reiter wird ueber sich selbst neu
// gesucht. Liefert 'gespeichert', 'konflikt', 'split', 'definition' oder
// 'uebersprungen' und wirft bei einem Schreibfehler.
async function speichereImHintergrund(tab, pfad) {
  const ort = findeReiterOrt(tab);
  if (!ort || tab.path !== pfad || !istImHintergrundSpeicherbar(tab)) return 'uebersprungen';
  // 4T-000604 (Epic 3E-000113): Zeitstempel-Felder auch im Autosave-Pfad.
  await stampTabTimestamps(tab);
  // W-02 (4T-000309): {ok,error}-Vertrag — Fehler ueber den catch des Aufrufers.
  // 4T-000945 (Story 4S-000786): auch im Hintergrund wird der Stand geprueft.
  // Eine im Nachlade-Dialog getroffene Entscheidung gilt hier ebenso:
  // Sie ist gefallen, das Hintergrund-Speichern setzt sie um und sichert
  // die ueberschriebene Fassung, statt den Reiter auszusetzen.
  // 4T-003185: Erwartung und Verfall des Merkers in `speichereGegenStand`.
  // 4T-001923: der geschriebene Stand, wie in saveTab.
  const geschrieben = tab.content;
  const res = await speichereGegenStand(tab, geschrieben, {
    // 4T-001291 (Epic 3E-000224): Das Hintergrund-Speichern gibt sich zu
    // erkennen, damit der Haupt-Prozess die Teilungs-Ankuendigung
    // unterlaesst statt sie ungefragt aufspringen zu lassen.
    hintergrund: true,
  });
  // Das Dokument muesste zum ersten Mal geteilt werden. Der Reiter setzt
  // aus, bis von Hand gespeichert wird — wie beim Konflikt, und aus
  // demselben Grund: Der Schaden ist verhindert, sobald nicht geschrieben
  // wird, und die Entscheidung gehoert dem Anwender.
  if (res && res.reason === 'splitPending') {
    tab.splitPending = true;
    return 'split';
  }
  // 4T-002539 (Epic 3E-000267, O6): Die Definition einer Tabelle ist geändert;
  // Rückfrage und Beleg gehören zum Speichern von Hand. Der Reiter setzt aus wie
  // beim Teilen, bis von Hand gespeichert oder neu geladen wird.
  if (res && res.reason === 'definitionPending') {
    tab.definitionPending = true;
    return 'definition';
  }
  // 4T-001292: Einem geteilten Dokument fehlt ein Teil. Der Reiter geht in
  // den Nur-Lese-Zustand und wird vom Hintergrund-Speichern nicht mehr
  // angefasst; die Meldung kommt beim naechsten Speichern von Hand.
  if (res && res.reason === 'partsMissing') {
    tab.readOnly = true;
    tab.fehlendeTeile = res.fehlend || null;
    tab.ausgelasseneTeile = res.ausgelassen || null;
    return 'uebersprungen';
  }
  if (res && res.reason === 'conflict') {
    // Bewusst ohne Dialog: Ein Fenster, das ungefragt aufspringt,
    // waehrend man in einer anderen Datei tippt, waere ein Uebergriff.
    // Der Schaden ist bereits verhindert, sobald nicht geschrieben wird;
    // der Reiter bleibt geaendert und nichts geht verloren.
    tab.saveConflict = true;
    return 'konflikt';
  }
  // 4T-002875 (Epic 3E-000451, Plan-Punkt 5): Die Datei ist gerade belegt.
  // Geschrieben ist nichts, der Reiter bleibt geändert, und das nächste
  // automatische Speichern versucht es wieder. Anders als beim Speichern von
  // Hand bleibt es still, denn im Hintergrund wäre ein Hinweis Rauschen.
  if (res && res.reason === 'busy') return 'uebersprungen';
  // 4T-003204: Der Ordner des Bereichs fehlt. Kein Dialog im Hintergrund; der
  // Hinweis nennt den Grund, das Speichern von Hand zeigt den Ausweg.
  if (res && res.code === 'bereichFehlt') return 'bereichFehlt';
  // 4T-003504: Die Sicherung vor dem Überschreiben gelang nicht, geschrieben
  // ist nichts. Kein Dialog im Hintergrund und kein Aussetzen: Der Reiter
  // bleibt geändert, das nächste Speichern im Hintergrund versucht es wieder,
  // und der Hinweis kommt einmal je Reiter und Pfad, bis wieder gespeichert
  // ist. Gemeldet gilt er erst, wenn er zu sehen war (performAutoSave).
  if (res && res.reason === 'sicherung') {
    if (tab.sicherungGemeldet === pfad) return 'uebersprungen';
    return `sicherung.${sicherungsGrund(res)}`;
  }
  if (!res || !res.ok) {
    const fehler = new Error((res && res.error) || 'save failed');
    // Nachtrag vom 2026-12-23 (Antwort 122): Eine fremde Datei trägt den Namen
    // eines neuen Teils. Ohne den Satz bliebe unklar, warum jedes Speichern im
    // Hintergrund scheitert und was dagegen hilft.
    if (res && res.code === 'fremde-datei') fehler.satz = res.satz;
    // 4T-003456: ebenso eine Datei, die inzwischen nicht mehr in UTF-8 vorliegt.
    if (res && res.code === 'keinUtf8') fehler.satz = t('save.notUtf8');
    throw fehler;
  }
  // 4T-001923 (AK9): Erwartung auf den geschriebenen Stand; die Aenderungs-
  // Markierung faellt nur, wenn der Puffer ihm gleicht.
  tab.originalContent = geschrieben;
  tab.dirty = tab.content !== geschrieben;
  tab.foreignOverride = null;
  tab.sicherungGemeldet = false;
  const jetzt = findeReiterOrt(tab);
  if (jetzt) renderTabbar(jetzt.paneIdx);
  // 4T-002404 (Epic 3E-000266): die Befunde einer Karteikarte, im Hintergrund
  // nur bei geänderten Befunden in der Statusleiste.
  zeigeKarteiBefunde(pfad, res.karteiBefunde, {
    vonHand: false,
    umgebung: speicherHinweisUmgebung(),
  });
  // 4T-002400: der Hinweis auf einen nicht geschriebenen Definitions-Beleg.
  zeigeDefinitionsBelegHinweis(res, showStatusbarHint);
  return 'gespeichert';
}

export async function performAutoSave() {
  if (!state.autoSave) return;
  if (dialogDepth > 0) return;
  let savedAny = false;
  let failed = false;
  let fehlerSatz = '';
  let konflikt = false;
  let splitOffen = false;
  let bereichFehlt = false;
  const sicherungFehlt = [];
  let definitionOffen = false;
  for (let p = 0; p < state.panes.length; p++) {
    for (let i = 0; i < state.panes[p].tabs.length; i++) {
      const tab = state.panes[p].tabs[i];
      if (!istImHintergrundSpeicherbar(tab)) continue;
      // 4T-001923: Laeuft fuer dieses Dokument ein Speichern von Hand oder
      // wartet eines, bleibt der Reiter diesmal aus; das naechste automatische
      // Speichern holt ihn nach, falls er dann noch geaendert ist.
      if (speichernVonHandOffen(tab.path)) continue;
      const pfad = tab.path;
      try {
        const ergebnis = await reiheSpeichern(pfad, false, () => speichereImHintergrund(tab, pfad));
        if (ergebnis === 'gespeichert') savedAny = true;
        else if (ergebnis === 'konflikt') konflikt = true;
        else if (ergebnis === 'split') splitOffen = true;
        else if (ergebnis === 'bereichFehlt') bereichFehlt = true;
        else if (ergebnis === 'definition') definitionOffen = true;
        else if (ergebnis.startsWith('sicherung.'))
          sicherungFehlt.push([tab, pfad, ergebnis.slice(10)]);
      } catch (err) {
        console.error('Auto-Save fehlgeschlagen:', pfad, err);
        failed = true;
        if (err && err.satz) fehlerSatz = err.satz;
      }
    }
  }
  if (savedAny) updateWindowTitle();
  if (konflikt) {
    // Der Konflikt-Hinweis geht den beiden anderen vor: Er ist der einzige,
    // der eine Handlung verlangt, und er steht laenger.
    showStatusbarHint('statusbar.saveConflict', { error: true, duration: 6000 });
  } else if (splitOffen) {
    // Ebenfalls handlungs-bedürftig: Ohne den Hinweis bliebe unerklärlich,
    // warum ein Reiter geändert stehen bleibt, während die anderen speichern.
    showStatusbarHint('statusbar.splitPending', { error: true, duration: 6000 });
  } else if (sicherungFehlt.length) {
    // 4T-003504: vor dem fehlenden Ordner, der sich in jedem Durchlauf meldet.
    // Bei verschiedenen Gründen gilt der allgemeine Satz.
    const [, , grund] = sicherungFehlt[0];
    const einer = sicherungFehlt.every((s) => s[2] === grund);
    // Wird der Satz vor Ablauf ersetzt, kommt er mit dem nächsten Durchlauf wieder.
    const merke = (gemeldet) => {
      for (const [tab, pfad] of sicherungFehlt) tab.sicherungGemeldet = gemeldet && pfad;
    };
    showStatusbarHint(`statusbar.backupFailed.${einer ? grund : 'sonstig'}`, {
      error: true,
      duration: 12000,
      halten: true, // sonst verdrängt ihn jedes «Gespeichert» eines anderen Reiters
      verdraengt: () => merke(false),
    });
    merke(true);
  } else if (bereichFehlt) {
    // 4T-003204: handlungs-bedürftig wie die darüber.
    showStatusbarHint('statusbar.areaMissing', { error: true, duration: 6000 });
  } else if (definitionOffen) {
    // 4T-002539: dieselbe Lage wie beim Teilen, mit eigenem Grund.
    showStatusbarHint('database.textChange.pendingHint', { error: true, duration: 6000 });
  } else if (fehlerSatz) {
    showStatusbarHint(null, { text: fehlerSatz, error: true, duration: 12000 });
  } else if (failed) {
    showStatusbarHint('statusbar.saveFailed', { error: true, duration: 3000 });
  } else if (savedAny) {
    showStatusbarHint('statusbar.saved', { duration: 1000 });
  }
}

// Klick auf den Stift-Toggle in der Statusbar bzw. Strg+E. In der Lese-Ansicht
// wechselt der Klick zuerst in eine Bearbeitungs-Ansicht, weil Bearbeiten dort
// sichtbar werden muss; danach (oder in einer der drei Bearbeitungs-Ansichten)
// wird der Edit-Modus umgeschaltet. Nach Aktivierung bekommt der Editor den
// Tastatur-Fokus.
//
// 4T-001341 (Epic 3E-000238): Welche Ansicht das ist, entscheidet die Einstellung
// statt einer festen Verdrahtung auf „Geteilt". Wer überwiegend in der
// Live-Ansicht arbeitet, schaltete zuvor nach jedem Wechsel von Hand weiter.
export function toggleEditMode() {
  const tab = activeTab();
  if (!tab) return;
  // 4T-000213: Handbuch-Tabs sind dauerhaft read-only — der Toggle bleibt
  // wirkungslos (Statusbar-Stift ist zusaetzlich deaktiviert, Strg+E und
  // Menue-Pfad laufen ebenfalls hier durch). 4T-000277: System-Seiten ebenso.
  if (tab.manualPage || tab.systemPage) return;
  // 4T-003450: Der Text hat eine Lücke und ließe sich nirgends speichern.
  if (weiseTextLueckeAb(tab)) return;
  if (!uebernimmOffeneZellEingabe()) return;
  // 4T-002053: ebenso eine offene Zell-Eingabe im Raster der Datentabelle.
  if (!uebernimmOffeneDatentabellenEingabe()) return;
  // 4T-002193: Der ausdrückliche Griff zum Stift gilt; ein Vermerk aus einem
  // früheren Abstecher in die Lese-Ansicht holte sonst bei der nächsten
  // Ansichts-Wahl einen überholten Zustand zurück.
  tab.bearbeitenVorLeseAnsicht = false;
  if (tab.viewMode === 'rendered') {
    const ziel = zielAnsichtDesAenderungsmodus(state.editViewMode);
    tab.viewMode = ziel;
    verlasseAnzeige(state.activePaneIndex);
    const els = getPaneEls(state.activePaneIndex);
    applyContentViewClass(els.content, `view-${ziel}`);
    tab.editMode = true;
  } else {
    tab.editMode = !tab.editMode;
  }
  syncEditorForPane(state.activePaneIndex);
  syncToolbarToActiveTab();
  persistState();
  refreshSearchIfVisible();
  // 4T-001654 (Befund 1 des Product Owners vom 2026-09-10): Die Canvas zeichnet
  // ihre Griffe nur im aenderbaren Dokument. Der Moduswechsel aendert den
  // Dokument-Text nicht, also kommt kein scheduleCanvasRender aus dem
  // Editor-Beobachter (er haengt an `docChanged`) — die Flaeche bliebe auf dem
  // Stand von vorher stehen. Nach syncEditorForPane, weil dieses erst dort das
  // readOnly-Compartment setzt, das die Flaeche mit abfragt.
  if (tab.viewMode === 'canvas') renderCanvas(state.activePaneIndex);
  // 4T-001848 (Epic 3E-000110): Dasselbe gilt fuer die Tafel — sie erbt die
  // Aenderbarkeit ihres Dokuments, und der Moduswechsel aendert den Text nicht.
  if (tab.viewMode === 'kanban') renderKanban(state.activePaneIndex);
  if (tab.editMode) {
    // In der Canvas-Ansicht ist der Editor per CSS versteckt; ein `focus()`
    // auf ihn naehme der Flaeche den Tastatur-Fokus, ohne ihn selbst zu
    // bekommen — `Entf` und `Strg+Z` gingen danach ins Leere.
    if (tab.viewMode === 'canvas') fokussiereCanvas(state.activePaneIndex);
    else {
      const view = paneEditors[state.activePaneIndex];
      if (view) view.focus();
    }
  }
}

// --- Empty-State ------------------------------------------------------------
// 4T-000075 (Epic 3E-000013): isAllEmpty als zentrale Helper-Funktion. Wird nicht
// nur vom Empty-State selbst, sondern auch von den Sidebar-Sichtbarkeits-
// Funktionen genutzt, um im Empty-State alle Sektionen ausser Bookmarks
// zwangsweise auszublenden (sie ergeben ohne Tab eh keinen Sinn).
export function isAllEmpty() {
  return state.panes.length === 1 && state.panes[0].tabs.length === 0;
}

export function updateEmptyState() {
  const allEmpty = isAllEmpty();
  if (allEmpty) {
    emptyState.classList.remove('hidden');
    // 4T-000075: Wenn die Lesezeichen-Sektion etwas zu zeigen hat, bleibt der
    // Pane-Container sichtbar, damit die Sidebar sie anzeigen kann. Der
    // Empty-State-Block (mit Oeffnen-Button) liegt als pointer-events-loses
    // Overlay ueber dem Pane-Container und laesst Klicks auf die Sidebar
    // durch. Tabbar, Source-Pane, Render-Pane und der innere Splitter werden
    // ueber die Klasse .is-empty-with-bookmarks per CSS ausgeblendet, damit
    // nur Sidebar und Statusbar uebrig bleiben.
    // 4T-000327 (Epic 3E-000059): gleiche Mechanik fuer die leere Bereichs-App —
    // das Bereichs-Panel ist dort der Einstieg (erste Datei waehlen).
    // 4T-000330 (PO-Testbefund): beides haengt an den Panel-SCHALTERN, nicht
    // mehr an der blossen Existenz — ausgeschaltete Panels blenden die
    // Sidebar im Empty-State aus.
    // 4T-003205: «hat Lesezeichen» umfasst beide Abschnitte, allgemein und
    // Bereich, wie im Panel selbst (applyBookmarksVisibility). Die eigene
    // Prüfung nur des allgemeinen Baums verbarg die Fläche, wenn allein
    // Bereichs-Lesezeichen vorlagen.
    const bookmarksWanted =
      hasAnyBookmarks() && !!(state.bookmarks.visibleByPane[0] || state.bookmarks.visibleByPane[1]);
    const areaWanted = !!state.areaPath && (areaPanelVisiblePref(0) || areaPanelVisiblePref(1));
    // 4T-000527 (PO-Testbefund 2026-07-11): das Erinnerungs-Panel ist bereichs-
    // weit und soll im geoeffneten Bereich auch ohne offene Datei sichtbar
    // bleiben (Muster Bereichs-Panel). Nur bei aktiver Erweiterung.
    const remindersWanted =
      !!state.areaPath &&
      isExtensionActive('reminders') &&
      isExtensionActive('tasks') &&
      !!(state.reminders && (state.reminders.visibleByPane[0] || state.reminders.visibleByPane[1]));
    // 4T-000372 (Epic 3E-000069): die Uhr zeigt nichts Dokument- oder Bereichs-
    // Gebundenes und bleibt deshalb auch ohne offene Datei und ohne Bereich
    // sichtbar, sofern der Nutzer sie eingeschaltet hat.
    const clockWanted =
      isExtensionActive('clock') &&
      !!(state.clock && (state.clock.visibleByPane[0] || state.clock.visibleByPane[1]));
    if (bookmarksWanted || areaWanted || remindersWanted || clockWanted) {
      panesContainer.style.visibility = '';
      paneRoots[0].classList.add('is-empty-with-bookmarks');
      if (paneRoots[1]) paneRoots[1].classList.add('is-empty-with-bookmarks');
      applyBookmarksVisibility(0);
    } else {
      panesContainer.style.visibility = 'hidden';
      paneRoots[0].classList.remove('is-empty-with-bookmarks');
      if (paneRoots[1]) paneRoots[1].classList.remove('is-empty-with-bookmarks');
    }
  } else {
    emptyState.classList.add('hidden');
    panesContainer.style.visibility = '';
    paneRoots[0].classList.remove('is-empty-with-bookmarks');
    if (paneRoots[1]) paneRoots[1].classList.remove('is-empty-with-bookmarks');
  }
}

// --- Persistenz -------------------------------------------------------------
// Schickt den aktuellen Pane-Stand an den Main-Prozess. Main fuehrt die
// Multi-Window-Persistenz pro Fenster zusammen und schreibt sie in die Settings.
// 4T-000572 (Epic 3E-000105): die fruehere Per-Datei-Persistenz der drei Editor-
// Ansicht-Schalter (Store-Key 'app.fileSettings', R4-13) ist ersatzlos
// abgeloest — die Werte leben dokument-gebunden im Frontmatter.
export function persistState() {
  const snapshot = buildPanesSnapshot();
  api.reportPanes(snapshot);
}

export function buildPanesSnapshot() {
  // Unbenannt-Tabs (ohne Pfad) gehen NICHT in die persistierte Sitzung.
  // Dirty-Unbenannt werden vorher vom Schliessen-Dialog abgefangen
  // (Speichern → Pfad bekommen oder Verwerfen). Hier herausfiltern und
  // activeIndex auf die verbleibenden Tabs umrechnen.
  return state.panes.map((p) => {
    const indices = [];
    p.tabs.forEach((tab, i) => {
      if (tab.path) indices.push(i);
    });
    let activeIndex = -1;
    if (indices.length > 0) {
      const pos = indices.indexOf(p.activeIndex);
      activeIndex = pos >= 0 ? pos : 0;
    }
    // 4T-000459 (Epic 3E-000085): Gruppen additiv persistieren — auf den
    // GEFILTERTEN Indizes ausgedrueckt (Gruppen, deren Mitglieder alle
    // pfadlos sind, entfallen). Gruppen-freie Sitzungen erzeugen exakt
    // das bisherige Schema (kein groups-Feld, kein group-Eintrag).
    const { groups, groupOf } = buildGroupsSnapshot(p, indices);
    // 4T-002334 (Epic 3E-000264, T1): System-Seiten ohne Pfad, deren Seite
    // einen Sitzungs-Eintrag meldet (das Masken-Dokument), samt den ruhenden
    // Einträgen der Spalte; ohne Eintrag fehlt das Feld wie bisher.
    const systemTabs = systemTabsFuer(p);
    return {
      paths: indices.map((i) => p.tabs[i].path),
      activeIndex,
      tabSettings: indices.map((i, j) => ({
        viewMode: p.tabs[i].viewMode,
        wrapLines: p.tabs[i].wrapLines,
        showLineNumbers: p.tabs[i].showLineNumbers,
        showFoldGutter: p.tabs[i].showFoldGutter,
        // 4T-000070: Scroll-Synchronisation pro Tab in der Session erhalten.
        scrollSyncEnabled: !!p.tabs[i].scrollSyncEnabled,
        ...(groupOf[j] >= 0 ? { group: groupOf[j] } : {}),
      })),
      ...(groups.length > 0 ? { groups } : {}),
      ...(systemTabs.length > 0 ? { systemTabs } : {}),
    };
  });
}
