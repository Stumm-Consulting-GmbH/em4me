// 4T-002639 (Epic 3E-000268, Story 4S-001210, F10 A, F11 A): das Kommando
// «Datentabelle als CSV ausgeben…» (`datatable.exportCsv`), die Seite der
// Oberfläche.
//
// **Ablauf:** eine offene Zell-Eingabe der Datentabelle übernehmen lassen; die
// Datentabelle über die Lage der Spalte bestimmen (charts/chart-lage.js: Klick-
// Lage vor Schreibmarke, dieselbe Lage wie die Diagramm-Kommandos); steht dort
// keine, **Meldung statt Dialog**, ohne Anfrage an den Haupt-Prozess. Sonst
// die Zeilen aus dem Modell bilden (src/shared/csv/datatable-csv-rows.js),
// die Vorgabe des Trennzeichens holen, denselben kleinen Dialog wie beim
// Ausgeben einer Datenbank-Tabelle zeigen (Trennzeichen, Schutz) und die
// Zeilen an den Haupt-Prozess geben. Den Speichern-Dialog zeigt dieser (S3);
// von hier geht nie ein Pfad hinaus, nur ein Namens-Vorschlag.
//
// **Ausgegeben wird der Stand im Editor**, auch ungespeichert: Die
// Datentabelle ist ein Teil des offenen Dokuments, und der Anwender sieht
// genau diesen Stand.
//
// **Schalter:** Das Kommando hängt an der Erweiterung `perspective-datatable`
// und nicht an «Datenbank» (F11 A); der Kanal steht nicht hinter deren Tor.
'use strict';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
import { state } from '../app/app-state.js';
import { paneEditors } from '../editor/editor.js';
import { activeTabOfPane } from '../views/pane-lookup.js';
import { showStatusbarHint } from '../views/views.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { lageFuer } from '../charts/chart-lage.js';
import { ladeTrennzeichenVorgabe, zeigeCsvExportDialog } from '../database/csv-export.js';
import { findDatatableAtLine } from '../../../shared/charts/chart-edit.js';
import { parsePerspectiveDatatable } from '../../../shared/markdown/perspective-datatable.js';
import { csvAusDatentabelle, csvDateiname } from '../../../shared/csv/datatable-csv-rows.js';

/** Anzeige-Dauer einer Meldung in Millisekunden. */
const MELDUNG_MS = 4000;

function melde(key, text, fehler = true) {
  showStatusbarHint(key, {
    text: text || t(key),
    duration: fehler ? 6000 : MELDUNG_MS,
    error: fehler,
  });
}

// Setzt Werte über Teilen und Verbinden ein (kein `replace` mit Mustern wie `$&`).
function fuelle(vorlage, werte) {
  let out = String(vorlage);
  for (const [platz, wert] of Object.entries(werte))
    out = out.split(`{${platz}}`).join(String(wert));
  return out;
}

// Eine offene Zell-Eingabe übernimmt ihr Editor beim Fokus-Verlust, einen Takt
// später (Muster `uebernimmZellEingabe` in charts/chart-commands.js).
async function uebernimmZellEingabe() {
  const aktiv = document.activeElement;
  if (aktiv && aktiv.classList && aktiv.classList.contains('pdt-cell-input')) aktiv.blur();
  await new Promise((weiter) => setTimeout(weiter, 0));
}

// Die Datentabelle an der Lage der Spalte, oder ein Schlüssel der Meldung.
function datentabelleDerSpalte(paneIdx) {
  const idx = Number.isInteger(paneIdx) ? paneIdx : state.activePaneIndex;
  const view = paneEditors[idx];
  const tab = activeTabOfPane(state.panes, idx);
  if (!view || !tab) return { meldung: 'datatable.csvExport.noTable' };
  const lage = lageFuer(view, tab);
  if (!lage.inDatentabelle) return { meldung: 'datatable.csvExport.noTable' };
  const block = findDatatableAtLine(view.state.doc.toString(), lage.zeile);
  if (!block) return { meldung: 'datatable.csvExport.noTable' };
  if (block.closeLine === null) return { meldung: 'datatable.csvExport.unclosed' };
  return { block, tab };
}

function meldeErgebnis(antwort, berechnet) {
  if (!antwort || antwort.canceled) return;
  if (antwort.ok === true) {
    const n = Number.isSafeInteger(antwort.datenzeilen) ? antwort.datenzeilen : 0;
    let text = fuelle(t(`datatable.csvExport.done.${n === 1 ? 'one' : 'other'}`), {
      n,
      datei: antwort.datei || '',
    });
    if (berechnet.length > 0) {
      text += ` ${fuelle(t('datatable.csvExport.computedOmitted'), { spalten: berechnet.join(', ') })}`;
    }
    melde('datatable.csvExport.done.other', text, false);
    return;
  }
  const key = `datatable.csvExport.error.${antwort.code}`;
  melde(key, t(key) !== key ? t(key) : t('datatable.csvExport.error.unavailable'));
}

/**
 * Gibt die Datentabelle an der Lage der Spalte als CSV-Datei aus.
 *
 * @param {number} [paneIdx] Spalte, Vorgabe die aktive.
 * @returns {Promise<void>}
 */
export async function datentabelleAlsCsvAusgeben(paneIdx) {
  if (!isExtensionActive('perspective-datatable')) return;
  await uebernimmZellEingabe();
  const ort = datentabelleDerSpalte(paneIdx);
  if (ort.meldung) {
    melde(ort.meldung);
    return;
  }
  const model = parsePerspectiveDatatable(ort.block.body);
  const gefasst = csvAusDatentabelle(model);
  if (!gefasst.ok) {
    melde('datatable.csvExport.noColumns');
    return;
  }
  const name = csvDateiname(
    model.name || ort.block.name,
    ort.tab.path,
    t('datatable.csvExport.defaultName'),
  );
  const trennzeichen = await ladeTrennzeichenVorgabe(() => api.datatableCsvVorgabe());
  if (trennzeichen === null) {
    melde('datatable.csvExport.error.unavailable');
    return;
  }
  const wahl = await zeigeCsvExportDialog({
    tabellen: null,
    trennzeichen,
    titelKey: 'datatable.csvExport.title',
    hinweisKey: 'datatable.csvExport.protectHint',
  });
  if (!wahl) return;
  let antwort;
  try {
    antwort = await api.datatableExportCsv({
      zeilen: gefasst.zeilen,
      typen: gefasst.typen,
      name,
      trennzeichen: wahl.trennzeichen,
      schutz: wahl.schutz,
    });
  } catch {
    antwort = { ok: false, code: 'unavailable' };
  }
  meldeErgebnis(antwort, gefasst.berechnet);
}
