// 4T-002534 (Epic 3E-000267, F1 A): Die Handgriffe des Abschnitts «Felder» als
// Kommandos — «Feld hinzufügen», «Feld nach oben» und «Feld nach unten»; seit
// 4T-002535 dazu «Feld umbenennen», das den Abschnitt mit dem Formular öffnet,
// seit 4T-002536 «Typ ändern», seit 4T-002537 «Feld löschen» und seit 4T-002538
// «Pflicht-Angabe setzen» ebenso.
//
// **Ein Kommando hat keinen Feld-Bezug.** Es kennt allein den aktiven Reiter: Ist
// er eine Tabellen-Datei, öffnet das Kommando die Übersicht der Datenbank mit dem
// Abschnitt «Felder» dieser Tabelle, «Feld hinzufügen» gleich mit dem Formular;
// das Feld für «Nach oben» und «Nach unten» wählt der Anwender dort. Jeder
// Handgriff zeigt damit dieselbe Vorschau und wirkt erst nach Bestätigung.
// Ohne Tabelle im aktiven Reiter erscheint der Hinweis der Neuanlage.
//
// Ein eigenes Modul, weil es Seite und Abschnitt zugleich braucht und keiner der
// beiden den anderen laden soll.
'use strict';

import { api } from '../app/api.js';
import { state } from '../app/app-state.js';
import { showStatusbarHint } from '../views/views.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { oeffneDatenbankUebersicht } from './datenbank-uebersicht-seite.js';
import { starteFelder } from './felder-abschnitt.js';

function aktiverPfad() {
  const pane = state.panes[state.activePaneIndex];
  const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
  return tab && !tab.systemPage && !tab.manualPage && typeof tab.path === 'string' && tab.path
    ? tab.path
    : null;
}

function tabellenName(pfad) {
  const teil = pfad.split(/[\\/]/).pop() || pfad;
  return teil.replace(/\.md$/i, '');
}

/**
 * Öffnet den Abschnitt «Felder» der Tabelle im aktiven Reiter.
 *
 * @param {{hinzufuegen?: boolean, umbenennen?: boolean, typWechsel?: boolean,
 *   loeschen?: boolean, pflicht?: boolean}} [optionen] Das Formular «Feld
 *   hinzufügen», «Umbenennen», «Typ ändern», «Löschen» oder «Pflicht-Angabe
 *   setzen» öffnen.
 * @returns {Promise<void>}
 */
export async function felderDerAktivenTabelle(optionen = {}) {
  if (!isExtensionActive('database')) return;
  const pfad = aktiverPfad();
  let istTabelle = false;
  if (pfad) {
    try {
      const definition = await api.databaseTable({ filePath: pfad, tabelle: pfad });
      istTabelle = !!(definition && definition.gefunden && definition.istTabelle);
    } catch {
      istTabelle = false;
    }
  }
  if (!istTabelle) {
    showStatusbarHint('database.form.noTableActive', { duration: 3000, error: true });
    return;
  }
  oeffneDatenbankUebersicht();
  await starteFelder({ name: tabellenName(pfad), path: pfad }, null, {
    hinzufuegen: optionen.hinzufuegen === true,
    umbenennen: optionen.umbenennen === true,
    typWechsel: optionen.typWechsel === true,
    loeschen: optionen.loeschen === true,
    pflicht: optionen.pflicht === true,
  });
}
