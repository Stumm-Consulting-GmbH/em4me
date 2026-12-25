// 4T-003452 (Epic 3E-000492): Jeder Reiter hat seine eigene Rückgängig-Liste.
//
// Alle Reiter einer Spalte teilen sich einen Editor. Beim Wechsel tauscht er den
// ganzen Text, und dieser Tausch stand als gewöhnlicher Schritt in der Liste:
// Ein Strg+Z setzte im neuen Reiter den Text des vorigen Dokuments ein, und das
// Speichern schrieb ihn in die falsche Datei. Dasselbe geschah nach dem Neuladen
// einer von außen geänderten Datei; das zweite Strg+Z leerte den Text.
//
// Der Tausch läuft deshalb ohne Liste, danach kommt die des Reiters hinein.
// Gemerkt werden nur Text, Auswahl und Liste, nie der ganze Editor-Zustand:
// Schreibschutz, Ansicht und Einstellungen gelten immer nach dem jetzigen Stand
// des Reiters. Die Liste beginnt neu, wenn der Reiter seinen Text seither aus
// einer Datei gelesen hat (`leseStand`, app/teil-zustand.js).
'use strict';

import { history, historyField, isolateHistory } from '@codemirror/commands';
import { Compartment, EditorState } from '@codemirror/state';

import { stempelGesetzt, stempelHerstellen } from './editor-historie.js';
import { reiterAbgleich } from './text-luecke.js';

const liste = new Compartment();

/** Die Rückgängig-Liste im Aufbau des Editors. */
export const rueckgaengigListe = liste.of(history());

// Ein Stand ist `{ text, auswahl, schritte, stempel, leseStand }`: der Text, für
// den die Liste gilt, die Liste selbst (`schritte`), ob zuoberst ein Zeitstempel
// liegt, und der Lese-Stand des Reiters.
const jeReiter = new WeakMap();

// Je Editor, was er zeigt: `{ tab, leseStand }`; `tab` ist null ohne Reiter.
const gezeigt = new Map();

// Alle Editoren, weil ein Reiter die Spalte wechseln kann.
function merkeAlle() {
  for (const [view, { tab, leseStand }] of gezeigt) {
    const schritte = view.state.field(historyField, false);
    if (!tab || !schritte) continue;
    const { doc: text, selection: auswahl } = view.state;
    jeReiter.set(tab, { text, auswahl, schritte, stempel: stempelGesetzt(view.state), leseStand });
  }
}

// Der Stand nach einer Änderung, die das Programm am nicht gezeigten Reiter
// vorgenommen hat, als ein eigener Schritt. Gerechnet wird ohne Editor. Setzt
// Zeilenenden ohne `\r` voraus, wie sie Lesen und Speichern herstellen.
function mitSchritt(stand, neu, stempel) {
  const alt = stand.text.toString();
  if (alt === neu) return stand;
  const kuerzer = Math.min(alt.length, neu.length);
  let from = 0;
  while (from < kuerzer && alt[from] === neu[from]) from++;
  let ende = 0;
  while (ende < kuerzer - from && alt.at(-1 - ende) === neu.at(-1 - ende)) ende++;
  const vorher = EditorState.create({
    doc: stand.text,
    selection: stand.auswahl,
    extensions: [history(), historyField.init(() => stand.schritte)],
  });
  const { state } = vorher.update({
    changes: { from, to: alt.length - ende, insert: neu.slice(from, neu.length - ende) },
    annotations: isolateHistory.of('full'),
  });
  const { doc: text, selection: auswahl } = state;
  return { ...stand, text, auswahl, schritte: state.field(historyField), stempel };
}

/**
 * Vor dem Zeitstempel beim Speichern eines nicht gezeigten Reiters: nimmt ihn
 * als gekennzeichneten Schritt auf, damit Strg+Z nach der Rückkehr ihn und die
 * Eingabe davor zusammen zurücknimmt (4T-002121).
 */
export function stempelImHintergrund(tab, nachher) {
  const stand = jeReiter.get(tab);
  if (!stand || stand.leseStand !== tab.leseStand) return;
  jeReiter.set(tab, mitSchritt(mitSchritt(stand, tab.content || '', false), nachher, true));
}

/**
 * Gleicht den Editor einer Spalte mit ihrem Reiter ab. Bleibt der Reiter
 * derselbe, ist eine Text-Änderung ein gewöhnlicher Schritt; nach einem Wechsel
 * oder Nachladen gilt die Liste des Reiters oder eine neue.
 *
 * @param {import('@codemirror/view').EditorView} view Editor der Spalte.
 * @param {object|null} tab Der Reiter, den er zeigen soll.
 * @param {{ changes?: object, effects: object[] }} abgleich Text und Einstellungen.
 */
export function zeigeReiter(view, tab, abgleich) {
  merkeAlle();
  const { tab: vorher } = gezeigt.get(view) || {};
  const gemerkt = tab ? jeReiter.get(tab) : null;
  const stand = gemerkt && gemerkt.leseStand === tab.leseStand ? gemerkt : null;
  for (const [andere, eintrag] of gezeigt) {
    if (tab && eintrag.tab === tab) gezeigt.delete(andere);
  }
  gezeigt.set(view, { tab, leseStand: tab ? tab.leseStand : undefined });

  const annotations = reiterAbgleich.of(true);
  if (stand && vorher === tab) {
    view.dispatch({ ...abgleich, annotations });
    return;
  }
  view.dispatch({
    ...abgleich,
    annotations,
    effects: [...abgleich.effects, liste.reconfigure([])],
  });
  const { doc } = view.state;
  const ziel = stand && !stand.text.eq(doc) ? mitSchritt(stand, doc.toString(), false) : stand;
  view.dispatch({
    effects: [
      liste.reconfigure([history(), ziel ? historyField.init(() => ziel.schritte) : []]),
      ...stempelHerstellen(view.state, !!ziel && ziel.stempel),
    ],
  });
}
