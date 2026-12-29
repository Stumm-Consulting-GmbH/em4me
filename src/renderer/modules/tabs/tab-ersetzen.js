// 4T-001311 (Epic 3E-000235): Den Inhalt eines Reiters durch eine andere Datei
// ersetzen, ohne den Reiter selbst aufzugeben.
//
// Der Unterschied zum Öffnen ist der Zustand. Ein neu geöffneter Reiter
// beginnt in der Voreinstellung: Ansichts-Modus und Änderungs-Modus lösen sich
// neu auf, Vergrößerung und Zeilen-Optionen fallen auf ihren Ausgangswert, und
// der Reiter reiht sich neben seiner Herkunft ein. Beim Blättern ist genau das
// falsch — wer im geteilten Modus arbeitet, will nach dem Blättern nicht in
// der gesetzten Ansicht landen.
//
// Deshalb behält das Reiter-Objekt seine Identität und tauscht nur Pfad und
// Inhalt. Erhalten bleiben damit ohne eigenes Zutun: Ansichts-Modus,
// Änderungs-Modus, Vergrößerung, Zeilenumbruch, Zeilennummern, Klapp-Rand,
// Scroll-Kopplung, Gruppen-Zugehörigkeit und Position im Streifen.
//
// Das Modul liegt neben tabs.js und nicht darin: Die Reiter-Verwaltung steht
// dicht an ihrem Größen-Budget, und der Ersetzungs-Weg ist eine eigene, klar
// benennbare Fachlichkeit mit genau einem Einstieg.
'use strict';

import { api } from '../app/api.js';
import { state } from '../app/app-state.js';
import { clearIndexOverlayFor, updateWindowTitle } from '../editor/editor.js';
import {
  activatePane,
  activateTab,
  bestaetigeAufgabeDesInhalts,
  weiseTextLueckeAb,
} from './tabs.js';
import { findTabAcrossPanes } from './reiter-suche.js';
import { uebernimmLeseZustand } from '../app/teil-zustand.js'; // 4T-003450
import { applyAllLayouts } from '../views/pane-render.js';
import { persistState, showStatusbarHint } from '../views/views.js';
import { leseOffeneStelle, loeseReiterVonDatei } from '../views/lese-position.js';
import {
  merkeErsetzenNachher,
  merkeErsetzenVorher,
  ohneVerlauf,
} from '../views/navigation-verlauf-bedienung.js';
import { t } from '../../i18n.js';

/**
 * Zeigt `zielPfad` im Reiter (paneIdx, tabIdx) statt der bisherigen Datei.
 *
 * Drei Vorbedingungen, in dieser Reihenfolge geprüft:
 *
 *   1. **Bereits offen.** Liegt die Ziel-Datei in irgendeinem Reiter, wird
 *      dieser aktiviert und nichts ersetzt. Das entspricht dem Verhalten
 *      aller Verweise und verhindert zwei Reiter derselben Datei.
 *   2. **Ungesicherte Änderungen.** Der Wechsel gibt den bisherigen Inhalt
 *      auf, also greift dieselbe Rückfrage wie beim Schließen. Ein Abbruch
 *      lässt alles stehen.
 *   3. **Lesbarkeit.** Scheitert das Lesen, bleibt der bisherige Eintrag
 *      stehen und ein Hinweis erscheint; ein halb ersetzter Reiter wäre der
 *      schlechtere Zustand.
 *
 * Liefert true, wenn der Reiter danach die Ziel-Datei zeigt (auch über den
 * Weg „war schon offen").
 */
export async function ersetzeTabDurchDatei(paneIdx, tabIdx, zielPfad) {
  const pane = state.panes[paneIdx];
  const tab = pane && pane.tabs[tabIdx];
  if (!tab || !zielPfad) return false;
  if (tab.path === zielPfad) return true;

  const offen = findTabAcrossPanes(state.panes, zielPfad);
  if (offen) {
    activatePane(offen.paneIdx);
    activateTab(offen.paneIdx, offen.tabIdx);
    api.pushRecent(zielPfad);
    return true;
  }

  if (!(await bestaetigeAufgabeDesInhalts(paneIdx, tabIdx))) return false;

  // Zwischen Rückfrage und Ersetzung kann sich der Streifen verschoben haben
  // (der Speichern-Zweig läuft asynchron). Die Position wird deshalb neu
  // bestimmt, statt dem alten Index zu vertrauen.
  const stelle = stelleDesReiters(tab);
  if (!stelle) return false;

  let daten;
  let gemerkt = null;
  try {
    // 4T-002641: die gemerkte Stelle der neuen Datei, wie beim Öffnen.
    [daten, gemerkt] = await Promise.all([api.readFile(zielPfad), leseOffeneStelle(zielPfad)]);
  } catch {
    daten = null;
  }
  if (!daten || !daten.ok) {
    showStatusbarHint(null, {
      text: t('open.failedHint').replace('{name}', api.basename(zielPfad) || zielPfad),
      error: true,
      duration: 3000,
    });
    return false;
  }

  // 4T-002641/4T-002642 (Review 3E-000397): Noch zeigt die Spalte die alte
  // Datei. Ihre Stelle wird unter dem alten Pfad gemerkt und im Verlauf
  // eingetragen; nichts davon wandert unter den neuen Pfad.
  // Ist der Reiter verdeckt (der Anwender hat während des Lesens gewechselt),
  // verlässt die Aktivierung unten den Ort der aktiven Spalte; sie steht in
  // `ohneVerlauf`, also wird er hier eingetragen.
  const gezeigt = state.panes[stelle.paneIdx].activeIndex === stelle.tabIdx;
  merkeErsetzenVorher(gezeigt ? stelle.paneIdx : state.activePaneIndex);
  loeseReiterVonDatei(stelle.paneIdx, tab);

  const alterPfad = tab.path;
  tab.path = daten.path;
  tab.stelleOffen = gemerkt;
  tab.content = daten.content;
  tab.originalContent = daten.content;
  tab.dirty = false;
  tab.missing = false;
  // 4T-003450: Der Lese-Zustand gehört zur Datei, nicht zum Reiter. Ohne diese
  // Zeile bliebe die neue Datei gesperrt, wenn der alten ein Teil fehlte, und
  // umgekehrt eine neue mit Lücke bearbeitbar.
  uebernimmLeseZustand(tab, daten);
  tab.untitledIndex = null;
  tab.scrollSrc = 0;
  tab.scrollRen = 0;

  // Die alte Datei verliert ihre Beobachtung und ihr Puffer-Overlay, sofern
  // kein anderer Reiter sie noch zeigt — dieselbe Regel wie beim Schließen.
  // Die Beobachtung der neuen Datei legt das Lesen oben bereits an.
  if (alterPfad && !findTabAcrossPanes(state.panes, alterPfad)) {
    void api.unwatchFile(alterPfad);
    void clearIndexOverlayFor(alterPfad);
  }
  api.pushRecent(daten.path);

  // activateTab zieht Editor, Titelzeile, Panels und Sitzungs-Ablage nach; ein
  // eigener Nachzug wäre eine zweite, driftfähige Liste derselben Stellen.
  // Die Aktivierung selbst legt keinen Eintrag an: Ihr «Verlassen» sähe schon
  // die neue Datei. Den Eintrag der neuen Datei legt `merkeErsetzenNachher` an.
  ohneVerlauf(() => {
    activatePane(stelle.paneIdx);
    activateTab(stelle.paneIdx, stelle.tabIdx);
  });
  merkeErsetzenNachher();
  weiseTextLueckeAb(tab);
  return true;
}

/**
 * 4T-003018 (Bündel 3E-000462): Macht einen Reiter, dessen Datei eben gelöscht
 * wurde, zu einem unbenannten, ungespeicherten Dokument mit seinem Inhalt.
 *
 * Gebraucht beim Löschen einer Karteikarte: Wer nach der Rückfrage noch
 * eingegeben hat, verliert das nicht mit dem Schließen. Der Reiter verliert
 * dabei bewusst seinen Pfad, denn ein Speichern unter dem alten Pfad legte die
 * eben gelöschte Karteikarte an der Datenbank vorbei als gewöhnliche Datei neu
 * an; ohne Pfad fragt das Speichern nach einem neuen Namen.
 *
 * Wie beim Ersetzen behält das Reiter-Objekt seine Identität, also Ansicht,
 * Modus und Stelle im Streifen. Nummer und Ungespeichert-Stand folgen dem
 * Muster des unbenannten Reiters beim Übernehmen aus einem anderen Fenster:
 * `originalContent` bleibt leer, sonst glätte der nächste Editor-Abgleich den
 * Stand auf «gespeichert», und der Schutz der Schließen-Rückfrage entfiele.
 *
 * Liefert true, wenn der Reiter danach unbenannt offen ist.
 */
export function loeseReiterVonGeloeschterDatei(tab) {
  const stelle = stelleDesReiters(tab);
  if (!stelle || !tab.path) return false;
  loeseReiterVonDatei(stelle.paneIdx, tab);
  const alterPfad = tab.path;
  tab.path = null;
  tab.untitledIndex = state.untitledCounter++;
  tab.originalContent = '';
  tab.dirty = true;
  tab.missing = false;
  // Dieselbe Regel wie beim Schließen: Beobachtung und Puffer-Overlay der
  // gelöschten Datei fallen weg, sobald kein Reiter sie mehr zeigt.
  if (!findTabAcrossPanes(state.panes, alterPfad)) {
    void api.unwatchFile(alterPfad);
    void clearIndexOverlayFor(alterPfad);
  }
  // Neu gezeichnet wird ohne Aktivierung: Der Reiter soll nicht nach vorn
  // springen, und die arbeitende Spalte bleibt, wo sie ist.
  applyAllLayouts();
  updateWindowTitle();
  persistState();
  return true;
}

/**
 * Der Reiter, der `pfad` zeigt, oder null.
 *
 * Der aktive Reiter der aktiven Spalte hat Vorrang: Ist dieselbe Datei in
 * beiden Spalten offen, ist er der, in dem gearbeitet wird, und damit der, den
 * ein Klick im Dokument meint.
 */
export function reiterFuerPfad(pfad) {
  if (!pfad) return null;
  const aktiv = state.panes[state.activePaneIndex];
  if (aktiv && aktiv.activeIndex >= 0 && aktiv.tabs[aktiv.activeIndex]?.path === pfad) {
    return { paneIdx: state.activePaneIndex, tabIdx: aktiv.activeIndex };
  }
  return findTabAcrossPanes(state.panes, pfad);
}

// Aktuelle Position eines Reiter-Objekts. Über die Objekt-Referenz und nicht
// über den Index, weil sich Indizes durch jede Streifen-Änderung verschieben.
function stelleDesReiters(tab) {
  for (let p = 0; p < state.panes.length; p++) {
    const idx = state.panes[p].tabs.indexOf(tab);
    if (idx >= 0) return { paneIdx: p, tabIdx: idx };
  }
  return null;
}
