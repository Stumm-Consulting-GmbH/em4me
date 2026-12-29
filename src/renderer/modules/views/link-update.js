// --- Verweis-Nachfuehrung beim Umbenennen (4T-000345/4T-000346, Epic 3E-000062) ---
// 4T-000989 (Epic 3E-000196): aus views.js in den Ordner views/ ausgezogen.
// Vorschau und Ergebnis-Bericht der Verweis-Anpassung sowie der Nachzug im
// eigenen Fenster, wenn der Hauptprozess ein Link-Update angewendet hat.
'use strict';

// 4T-000345 (Epic 3E-000062): History-Isolation, damit der programmatische Link-
// Fix eine eigene Undo-Einheit bildet (nicht mit Nutzer-Eingaben gruppiert).
import { isolateHistory } from '@codemirror/commands';
import { t } from '../../i18n.js';

import { api } from '../app/api.js';
import { toLogicalName } from '../../../shared/subpages.js';
// 4T-000345: Rewrite-Kern fuer den Buffer-Fix offener dirty Tabs beim
// automatischen Link-Update (shared Modul aus 4T-000344, esbuild-Interop).
import { computeLinkRewrites } from '../../../shared/link-rewrite.js';
import { state } from '../app/app-state.js';
import { paneEditors } from '../editor/editor.js';
import { showLinkPreviewDialog, showLinkReportDialog } from '../dialogs/dialogs.js';

import { zeichneNachgeladenenReiter } from './pane-render.js';
import { uebernimmLeseZustand } from '../app/teil-zustand.js'; // 4T-003450
import { renderTabbar } from './tabbar.js';
// 4T-002879: Satz für eine nicht geschriebene Datei.
import { linkFehlerText, ohneIndexAngabe, ohneIndexText } from './link-update-fehler.js';

// 4T-000346 (Epic 3E-000062): Anzeigename einer Datei im Vorschau-/Bericht-Dialog
// (Basename, Unterseiten in Slash-Schreibweise).
function linkUpdateDisplayName(p) {
  return toLogicalName(api.basename(p));
}

// 4T-000346: ob ein Pfad in einem offenen Tab ungespeicherte Aenderungen hat
// (Dirty-Kennzeichnung; der Main fuehrt keinen Dirty-Status).
function isPathDirty(p) {
  return state.panes.some((pane) => pane.tabs.some((tb) => tb.path === p && tb.dirty));
}

// 4T-000346: Vorschau-Datenpfad. Holt die betroffenen Dateien (Dry-Run aus
// 4T-000345), ergaenzt die Dirty-Kennzeichnung aus den eigenen Tabs und zeigt den
// Vorschau-Dialog. Liefert true (Fortfahren) oder false (Abbrechen).
export async function runLinkUpdatePreview(oldPath, newBase) {
  let preview;
  try {
    preview = await api.renameLinkUpdatePreview(oldPath, newBase);
  } catch {
    preview = null;
  }
  const items = preview && preview.ok && Array.isArray(preview.items) ? preview.items : [];
  const rows = items.map((it) => ({
    text: linkUpdateDisplayName(it.path),
    detail:
      t('linkUpdate.hits').replace('{n}', String(it.count)) +
      (isPathDirty(it.path) ? ` · ${t('linkUpdate.dirty')}` : '') +
      (it.keinUtf8 ? ` · ${t('linkUpdate.notUtf8')}` : ''),
  }));
  const summary =
    items.length > 0 ? t('linkUpdate.preview.summary').replace('{n}', String(items.length)) : '';
  return showLinkPreviewDialog({
    title: t('linkUpdate.preview.title'),
    summary,
    sections: [{ rows, emptyText: t('linkUpdate.preview.empty') }],
    continueLabel: t('linkUpdate.preview.continue'),
    cancelLabel: t('dialog.cancel'),
  });
}

// 4T-003243: die im Kopf-Block stehen gebliebenen Verweise der ungespeicherten
// Dokumente dieses Fensters aus dem jüngsten Nachzug, je Pfad. Für sie gilt der
// Stand im Fenster, nicht der auf der Platte.
let pufferAuslassungen = new Map();

function merkePufferAuslassungen(payload) {
  pufferAuslassungen = new Map();
  for (const pane of state.panes) {
    for (const tab of pane.tabs) {
      if (!tab.path || !tab.dirty || tab.manualPage || tab.systemPage) continue;
      const { ausgelassen } = rechnePuffer(tab, payload);
      pufferAuslassungen.set(tab.path, ausgelassen);
    }
  }
}

// Die Zeilen des Abschnitts «Im Kopf-Block nicht angepasst», je Stelle eine.
function auslassungsZeilen(linkUpdate) {
  const jePfad = new Map((linkUpdate.ausgelassen || []).map((a) => [a.path, a.stellen || []]));
  for (const [pfad, stellen] of pufferAuslassungen) jePfad.set(pfad, stellen);
  const rows = [];
  for (const [pfad, stellen] of jePfad) {
    for (const s of stellen) {
      const key =
        s.grund === 'unlesbar'
          ? 'linkUpdate.report.skippedUnreadable'
          : 'linkUpdate.report.skippedDetail';
      rows.push({
        text: linkUpdateDisplayName(pfad),
        detail: t(key)
          .replace('{zeile}', String(s.zeile))
          .replace('{verweis}', () => s.verweis),
      });
    }
  }
  return rows;
}

// 4T-000346: Ergebnis-Bericht aus dem file:rename-Ergebnis (umbenannt, angepasst,
// fehlgeschlagen).
// `ohneNachzug` (4T-003456): Verweise wurden nicht angepasst; der gemerkte
// Stand der Fenster stammt dann von einem früheren Umbenennen und gilt nicht.
export function showLinkUpdateReport(result, { ohneNachzug = false } = {}) {
  if (ohneNachzug) pufferAuslassungen = new Map();
  const lu = result.linkUpdate || { updated: [], failed: [] };
  const renamedRows = (result.renamed || [result.path]).map((p) => ({
    text: linkUpdateDisplayName(p),
  }));
  const updatedRows = (lu.updated || []).map((u) => ({
    text: linkUpdateDisplayName(u.path),
    detail:
      t('linkUpdate.hits').replace('{n}', String(u.count)) +
      (isPathDirty(u.path) ? ` · ${t('linkUpdate.report.inBuffer')}` : ''),
  }));
  const failedRows = (lu.failed || []).map((f) => ({
    text: linkUpdateDisplayName(f.path),
    detail: linkFehlerText(f, t),
  }));
  // 4T-003402 (Nachtrag Fehler-Release 2): Verweise ohne Endung, die stehen
  // blieben, weil der Bereichs-Index noch aufgebaut wurde, nennt der Bericht
  // unter den Abschnitten.
  const ohneIndex = ohneIndexText(ohneIndexAngabe(lu), t);
  // 4T-003243: Der vierte Abschnitt erscheint nur mit Inhalt.
  const skippedRows = auslassungsZeilen(lu);
  const notes = ohneIndex ? [ohneIndex] : [];
  if (skippedRows.length > 0) notes.push(t('linkUpdate.report.skippedNote'));
  return showLinkReportDialog({
    title: t('linkUpdate.report.title'),
    sections: [
      {
        title: t('linkUpdate.report.renamed'),
        rows: renamedRows,
        emptyText: t('linkUpdate.report.empty'),
      },
      {
        title: t('linkUpdate.report.updated'),
        rows: updatedRows,
        emptyText: t('linkUpdate.report.empty'),
      },
      {
        title: t('linkUpdate.report.failed'),
        rows: failedRows,
        emptyText: t('linkUpdate.report.empty'),
      },
      ...(skippedRows.length > 0
        ? [{ title: t('linkUpdate.report.skipped'), rows: skippedRows }]
        : []),
    ],
    notes,
    okLabel: t('dialog.ok'),
  });
}

// Der Nachzug am ungespeicherten Stand eines Tabs.
// 4T-003143 (Epic 3E-000488): Die Auskunft des Hauptprozesses über
// Bereichs-Wurzel und gleichnamige Dateien geht mit, damit der Puffer
// nach derselben Regel nachzieht wie die Dateien auf der Platte.
function rechnePuffer(tab, payload) {
  return computeLinkRewrites(tab.content, {
    renames: payload.renames,
    contextPath: tab.path,
    bereichsWurzel: payload.bereichsWurzel,
    gleichnamige: payload.gleichnamige,
    // 4T-003231: welche Datei ein Wiki-Name ohne Endung vorher öffnete.
    oeffnet: payload.oeffnet,
  });
}

// 4T-000345 (Epic 3E-000062): angewendetes Link-Update im Renderer nachziehen.
// Nicht-dirty Tabs auf angepasste Pfade laden den vom Main bereits gefixten
// Disk-Stand nach; dirty Tabs erhalten den Fix auf ihrem Buffer-Stand als eine
// Undo-Transaktion und bleiben dirty. Der Buffer wird frisch geparst, damit
// eigene ungespeicherte Link-Aenderungen keine Positions-Verschiebung erzeugen.
// Jedes Fenster verarbeitet den Broadcast selbst (Mehrfach-Instanzen).
export async function handleLinkUpdateApplied(payload) {
  if (!payload || !Array.isArray(payload.renames)) return;
  // Vor dem ersten Warten: Der Bericht des auslösenden Fensters liest es.
  merkePufferAuslassungen(payload);
  const updatedPaths = new Set((payload.updated || []).map((u) => u && u.path).filter(Boolean));
  for (let p = 0; p < state.panes.length; p++) {
    const pane = state.panes[p];
    let touchedPane = false;
    for (let i = 0; i < pane.tabs.length; i++) {
      const tab = pane.tabs[i];
      if (!tab.path || tab.manualPage || tab.systemPage) continue;
      const isActive = i === pane.activeIndex;
      if (tab.dirty) {
        // Buffer-Fix: frisch parsen, ganzes Dokument in einem Dispatch (= eine
        // Undo-Einheit). Der Editor-Update-Listener zieht tab.content und den
        // Dirty-Stand nach (Fix ist ungespeichert, Tab bleibt dirty).
        const res = rechnePuffer(tab, payload);
        if (!res.changed) continue;
        const view = paneEditors[p];
        if (isActive && view) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: res.newContent },
            // Eigene Undo-Einheit: ein Strg+Z nimmt nur den Link-Fix zurueck,
            // ohne die vorherige Nutzer-Eingabe mit rueckgaengig zu machen.
            annotations: isolateHistory.of('full'),
          });
        } else {
          // Nicht sichtbarer Tab: nur den Buffer aktualisieren; der Doc-Aufbau
          // beim Aktivieren (syncEditorForPane) nutzt tab.content.
          tab.content = res.newContent;
        }
        touchedPane = true;
      } else if (updatedPaths.has(tab.path)) {
        // Nicht-dirty: den vom Main gefixten Disk-Stand nachladen (kein Dialog,
        // da nicht dirty).
        try {
          const data = await api.readFile(tab.path);
          if (data && data.ok) {
            tab.content = data.content;
            tab.originalContent = data.content;
            tab.dirty = false;
            uebernimmLeseZustand(tab, data); // 4T-003450
            if (isActive) {
              zeichneNachgeladenenReiter(p);
            }
            touchedPane = true;
          }
        } catch {
          /* Lesefehler: Tab unveraendert lassen */
        }
      }
    }
    if (touchedPane) renderTabbar(p);
  }
}
