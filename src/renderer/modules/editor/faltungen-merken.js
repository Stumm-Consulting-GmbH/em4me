// 4T-003194 (Epic 3E-000493): Der Falt-Zustand eines Dokuments, im Text und in
// der Liste des Inhaltsverzeichnisses.
//
// Jede Spalte hat nur einen Editor. Beim Wechsel des Reiters tauscht er den
// ganzen Text, und damit gingen alle Faltungen verloren; hatten beide Dokumente
// denselben Text, blieben die des ersten am zweiten hängen. Das Modul merkt
// deshalb je Reiter, was gefaltet ist, und stellt es nach dem Tausch her.
// Zusätzlich gilt der Stand je Pfad für die laufende Sitzung, damit er das
// Schließen und erneute Öffnen übersteht. Gespeichert wird nichts.
//
// Text und Liste bleiben zwei Zustände, weil das Falten über die Spur am Rand
// die Liste nicht ändert und die Lese-Ansicht nur die Liste kennt. Sie werden
// aber an denselben Stellen aufgenommen und hergestellt.
//
// Hergestellt wird auf zwei Wegen: Bei unverändertem Text gelten die gemerkten
// Bereiche unmittelbar, auch die von Listen und Blöcken und ohne fertigen
// Syntax-Baum. Bei geändertem Text gelten nur Überschriften, gefunden über
// denselben Schlüssel, mit dem die Liste ihre Einträge wiederfindet; Text und
// Liste entscheiden dadurch gleich.
//
// Blatt-Modul: Es importiert nichts aus dem eingefrorenen Import-Kreis
// (scripts/ordner-import-ausnahme.json), weil auch `views/lese-position.js` es
// lädt. Die Überschriften eines Editor-Zustands reicht editor.js als Funktion.
'use strict';

import {
  foldable,
  foldedRanges,
  foldEffect,
  forceParsing,
  unfoldEffect,
} from '@codemirror/language';
import { MapMode, Prec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { pathCompareKey } from '../../../shared/platform.js';
import { extractHeadingText } from './ueberschriften.js';

// Frist für den Syntax-Baum eines geänderten Dokuments mit gemerkter Faltung.
const ZERLEGEN_MS = 200;

// Ein Stand ist `{ doc, bereiche, schluessel, stellen }`: der Text, für den er
// gilt, die gefalteten Bereiche, die Schlüssel der gefalteten Überschriften und
// die Stellen der zuletzt gezeichneten Einträge der Liste.
const jeReiter = new WeakMap();
const jePfad = new Map();

// Je Spalte, was ihr Editor gerade zeigt: `{ tab, view, offen, geloest, stellen }`.
// `offen` sind gemerkte Schlüssel, zu denen der Text keine Überschrift hat;
// `geloest` trägt Pfad und Liste der alten Datei, wenn der Reiter eine andere
// bekommen hat; `stellen` siehe `fuehreListeNach`.
const geladen = [];

// Zugeklappte Einträge der Liste als Set der Schlüssel, je Reiter und je Pfad.
const listeJeReiter = new WeakMap();
const listeJePfad = new Map();

/**
 * Schlüssel einer Überschrift: Ebene, Text und das wievielte Vorkommen von
 * beidem, nicht die Zeile. So übersteht er Bearbeitungen oberhalb. `vorkommen`
 * ist die Zählung eines Durchlaufs in Dokument-Reihenfolge.
 */
export function gliederungsSchluessel(vorkommen, level, text) {
  const basis = `${level}\u0000${text}`;
  const n = vorkommen.get(basis) || 0;
  vorkommen.set(basis, n + 1);
  return `${basis}\u0000${n}`;
}

/** Zugeklappte Einträge der Liste eines Reiters, ohne `anlegen` auch null. */
export function zugeklappteEintraege(tab, anlegen) {
  if (!tab) return null;
  let set = listeJeReiter.get(tab);
  if (!set && anlegen) {
    set = new Set();
    listeJeReiter.set(tab, set);
  }
  return set || null;
}

function gefalteteBereiche(state) {
  const bereiche = [];
  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    bereiche.push({ from, to });
  });
  return bereiche;
}

// Faltet `soll` und hebt, was sonst gefaltet ist, auf.
function setzeFaltungen(view, soll) {
  const kennung = (b) => `${b.from}-${b.to}`;
  const ist = gefalteteBereiche(view.state);
  const istMenge = new Set(ist.map(kennung));
  const sollMenge = new Set(soll.map(kennung));
  const effects = [
    ...ist.filter((b) => !sollMenge.has(kennung(b))).map((b) => unfoldEffect.of(b)),
    ...soll.filter((b) => !istMenge.has(kennung(b))).map((b) => foldEffect.of(b)),
  ];
  if (effects.length > 0) view.dispatch({ effects });
}

function* schluesselDer(doc, ueberschriften) {
  const vorkommen = new Map();
  for (const { level, fromLine } of ueberschriften) {
    const schluessel = gliederungsSchluessel(vorkommen, level, extractHeadingText(doc, fromLine));
    yield { schluessel, zeile: doc.line(fromLine) };
  }
}

function merkeJePfad(tabelle, pfad, stand, leer) {
  if (!pfad) return;
  if (leer) tabelle.delete(pathCompareKey(pfad));
  else tabelle.set(pathCompareKey(pfad), stand);
}

function nimmAuf({ tab, view, offen, geloest, stellen }, ueberschriftenVon) {
  const { doc } = view.state;
  const bereiche = gefalteteBereiche(view.state);
  const schluessel = new Set(offen);
  if (bereiche.length > 0 || offen.size > 0) {
    const anfaenge = new Set(bereiche.map((b) => doc.lineAt(b.from).from));
    for (const u of schluesselDer(doc, ueberschriftenVon(view.state))) {
      if (anfaenge.has(u.zeile.from)) schluessel.add(u.schluessel);
      else schluessel.delete(u.schluessel);
    }
  }
  const stand = { doc, bereiche, schluessel, stellen };
  if (!geloest) jeReiter.set(tab, stand);
  // Der Pfad von jetzt, nicht der beim Laden: Die Datei kann umbenannt sein.
  const { pfad, liste } = geloest || { pfad: tab.path, liste: listeJeReiter.get(tab) };
  merkeJePfad(jePfad, pfad, stand, bereiche.length === 0 && schluessel.size === 0);
  merkeJePfad(listeJePfad, pfad, new Set(liste), !liste || liste.size === 0);
}

/**
 * Vor jedem Text-Tausch einer Spalte: merkt, was die Editoren gerade falten.
 * Alle Spalten, weil ein Reiter die Spalte wechseln kann; ein Editor, dessen
 * Spalte nicht mehr besteht, zählt dabei ein letztes Mal.
 */
export function merkeFaltungen(paneIdx, spaltenZahl, ueberschriftenVon) {
  for (let i = 0; i < geladen.length; i++) {
    if (!geladen[i]) continue;
    nimmAuf(geladen[i], ueberschriftenVon);
    if (i === paneIdx || i >= spaltenZahl) geladen[i] = null;
  }
}

/**
 * Nach dem Text-Tausch: stellt die Faltung des Reiters her und hebt jede fremde
 * auf. Eine gemerkte Schreibmarke, die danach gesetzt wird, muss über
 * `setzeOhneAufklappen` laufen, sonst klappt der Editor ihren Bereich auf.
 */
export function stelleFaltungenHer(paneIdx, view, tab, ueberschriftenVon) {
  const stand =
    jeReiter.get(tab) || (tab.path ? jePfad.get(pathCompareKey(tab.path)) : null) || null;
  const offen = new Set(stand ? stand.schluessel : []);
  const gleicherText = !!stand && stand.doc.eq(view.state.doc);
  const soll = gleicherText ? [...stand.bereiche] : [];
  if (offen.size > 0) {
    if (!gleicherText) forceParsing(view, view.state.doc.length, ZERLEGEN_MS);
    for (const u of schluesselDer(view.state.doc, ueberschriftenVon(view.state))) {
      if (!offen.delete(u.schluessel) || gleicherText) continue;
      const bereich = foldable(view.state, u.zeile.from, u.zeile.to);
      if (bereich) soll.push(bereich);
    }
  }
  setzeFaltungen(view, soll);
  // Eine eigene Kopie, damit zwei Spalten mit demselben Dokument getrennt
  // bleiben; auch eine leere, damit der Reiter später keinen fremden Stand erbt.
  if (!listeJeReiter.has(tab)) {
    const liste = tab.path ? listeJePfad.get(pathCompareKey(tab.path)) : null;
    listeJeReiter.set(tab, new Set(liste));
  }
  for (let i = 0; i < geladen.length; i++) {
    if (geladen[i] && geladen[i].tab === tab) geladen[i] = null;
  }
  const stellen = gleicherText ? stand.stellen : [];
  geladen[paneIdx] = { tab, view, offen, geloest: null, stellen };
}

// 4T-003271: Beginnt in dieser Zeile eine Faltung? Für eine Überschrift ist das
// die ihres Kapitels, auch wenn der Syntax-Baum dahinter noch unfertig ist.
function istGefaltet(state, zeile) {
  let gefaltet = false;
  foldedRanges(state).between(zeile.from, zeile.to, (from) => {
    if (from >= zeile.from) gefaltet = true;
  });
  return gefaltet;
}

/**
 * 4T-003271: Führt die Liste nach, wenn sich Überschriften geändert haben. Der
 * Schlüssel enthält ihren Text und das wievielte Vorkommen; nach dem Umbenennen
 * gilt er weder für sie noch für gleichnamige dahinter. Wiedererkannt wird eine
 * Überschrift deshalb an ihrer Stelle, die jede Änderung mitführt
 * (`fuehreStellenMit`). Trägt sie einen anderen Text, gilt der Zustand im Text,
 * in der Lese-Ansicht (`nurListe`) weiter der in der Liste. Eine unveränderte
 * behält den der Liste, damit das Falten über die Spur die Liste nicht ändert.
 * `eintraege` sind die gezeichneten Einträge als `{ zeile, schluessel }`.
 */
export function fuehreListeNach(paneIdx, tab, eintraege, nurListe) {
  const eintrag = geladen[paneIdx];
  if (!eintrag || eintrag.tab !== tab || eintrag.geloest) return;
  const { state } = eintrag.view;
  const { doc } = state;
  const liste = zugeklappteEintraege(tab, true);
  const ohneNummer = (schluessel) => schluessel.slice(0, schluessel.lastIndexOf('\u0000'));
  const bisher = new Map();
  for (const s of eintrag.stellen) bisher.set(doc.lineAt(s.pos).from, s.schluessel);
  const neu = eintraege.map(({ zeile, schluessel }) => {
    const { from } = doc.line(zeile);
    const alt = bisher.get(from);
    bisher.delete(from);
    const umbenannt = alt !== undefined && ohneNummer(alt) !== ohneNummer(schluessel);
    const zu = umbenannt && !nurListe ? istGefaltet(state, doc.line(zeile)) : liste.has(alt);
    return { pos: from, schluessel, alt, zu };
  });
  const erkannt = neu.filter((e) => e.alt !== undefined);
  for (const e of erkannt) liste.delete(e.alt);
  // Rückt eine offene Überschrift auf den Schlüssel einer gelöschten zugeklappten
  // nach, bleibt sie offen.
  for (const e of erkannt) {
    if (e.zu) liste.add(e.schluessel);
    else liste.delete(e.schluessel);
  }
  // Stellen ohne Überschrift bleiben vorn stehen: Die Zeile kann leer sein,
  // während der Anwender die Überschrift neu schreibt.
  const verwaist = [...bisher].map(([pos, schluessel]) => ({ pos, schluessel }));
  eintrag.stellen = [...verwaist, ...neu.map(({ pos, schluessel }) => ({ pos, schluessel }))];
}

function fuehreStellenMit({ docChanged, changes, view }) {
  const eintrag = docChanged && geladen.find((e) => e && e.view === view);
  if (!eintrag) return;
  eintrag.stellen = eintrag.stellen
    .map((s) => ({ ...s, pos: changes.mapPos(s.pos, 1, MapMode.TrackDel) }))
    .filter((s) => s.pos !== null);
}

/**
 * Der Reiter bekommt gleich eine andere Datei: Sein Zustand gilt nicht für sie.
 * Was Editor und Liste von der alten Datei noch zeigen, bleibt unter deren Pfad.
 */
export function loeseFaltungen(tab) {
  const geloest = { pfad: tab.path, liste: listeJeReiter.get(tab) };
  jeReiter.delete(tab);
  listeJeReiter.delete(tab);
  for (const eintrag of geladen) {
    if (eintrag && eintrag.tab === tab && !eintrag.geloest) eintrag.geloest = geloest;
  }
}

/**
 * Eine Datei heißt jetzt anders: Was unter dem alten Pfad gemerkt ist, gilt
 * unter dem neuen. Bliebe es stehen, öffnete eine später unter dem alten Namen
 * angelegte Datei mit den Faltungen der umbenannten. Ebenso verfällt, was unter
 * dem neuen Namen noch von einer früheren, inzwischen entfernten Datei steht.
 */
export function benenneFaltungenUm(alterPfad, neuerPfad) {
  for (const tabelle of [jePfad, listeJePfad]) {
    const stand = tabelle.get(pathCompareKey(alterPfad));
    tabelle.delete(pathCompareKey(alterPfad));
    tabelle.delete(pathCompareKey(neuerPfad));
    if (stand) tabelle.set(pathCompareKey(neuerPfad), stand);
  }
}

/**
 * Wendet eine Transaktion an, die eine gemerkte Schreibmarke setzt, und lässt
 * die Faltungen stehen, die der Editor dabei aufheben würde.
 */
export function setzeOhneAufklappen(view, transaktion) {
  const vorher = gefalteteBereiche(view.state);
  view.dispatch(transaktion);
  if (vorher.length > 0) setzeFaltungen(view, vorher);
}

// 4T-003414 (Bündel 3E-000493): Eingabe in einem zugeklappten Bereich.
//
// Ein Bereich kann zugeklappt sein, während die Schreibmarke in ihm steht:
// `setzeOhneAufklappen` stellt die gemerkte Marke nach dem Reiterwechsel
// bewusst so her, und das Zuklappen über das Dreieck am Rand versetzt die
// Marke ebenfalls nicht. CodeMirror klappt nur auf, wenn eine Transaktion die
// Auswahl setzt oder Text löscht. Eine Marke im verborgenen Text kann die Seite
// nicht darstellen; der Browser legt sie an den Rand des Platzhalters, und
// getippter Text kam am Ende des Bereichs an. Die Marke blieb dabei stehen,
// jedes weitere Zeichen landete vor dem vorigen, und der Text stand rückwärts
// im verborgenen Teil.
//
// Eingabetaste, Löschen und Einfügen wirken an der Schreibmarke; ihre
// Transaktion löscht im Bereich oder setzt die Auswahl hinein, und CodeMirror
// klappt dabei selbst auf. Getippter Text geht deshalb ebenfalls an die
// Schreibmarke statt an die Stelle, die der Browser gewählt hat; die Auswahl,
// die `replaceSelection` setzt, klappt den Bereich auf. Eine Marke am Rand
// eines Bereichs (Ende der Überschrift, Ende des Bereichs) liegt nicht in ihm;
// dort bleibt er zu. Ein eigener Filter, der bei jeder Eingabe aufklappt, ist
// bewusst nicht da: Er klappte auch bei Änderungen an anderer Stelle des
// Dokuments auf, etwa beim Setzen eines Aufgaben-Status (Zweitblick Runde 1).

// Gefaltete Bereiche, in denen eine Auswahl des Zustands liegt.
function umschliessendeFaltungen(state) {
  const bereiche = [];
  const gefaltet = foldedRanges(state);
  for (const r of state.selection.ranges) {
    gefaltet.between(r.from, r.to, (from, to) => {
      if (from < r.to && to > r.from && !bereiche.some((b) => b.from === from && b.to === to))
        bereiche.push({ from, to });
    });
  }
  return bereiche;
}

/**
 * Editor-Erweiterung: Eine Eingabe klappt den Bereich der Schreibmarke auf, und
 * jede Änderung führt die Stellen der Überschriften mit (4T-003271).
 */
export const eingabeKlapptAuf = [
  EditorView.updateListener.of(fuehreStellenMit),
  // Getippter Text kommt über die Seite und trägt deren Stelle. Steht die
  // Schreibmarke in einem zugeklappten Bereich, gilt sie statt dieser Stelle.
  // Vorrang vor den übrigen Eingabe-Behandlern, damit keiner die Stelle der
  // Seite übernimmt.
  Prec.highest(
    EditorView.inputHandler.of((view, from, to, text) => {
      const { state } = view;
      if (umschliessendeFaltungen(state).length === 0) return false;
      view.dispatch(state.replaceSelection(text), {
        userEvent: 'input.type',
        scrollIntoView: true,
      });
      return true;
    }),
  ),
];
