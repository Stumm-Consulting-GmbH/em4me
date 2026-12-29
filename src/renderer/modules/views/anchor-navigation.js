// --- Modus-uebergreifende Ziel-Navigation (4T-000186) -------------------------
// 4T-000989 (Epic 3E-000196): aus views.js in den Ordner views/ ausgezogen.
// K-02/R3-03/R4-09: Anker- und Zeilen-Spruenge muessen in jedem Ansichts-Modus
// wirken. Reading scrollt das Render-Pane (Anker-Element bzw.
// data-source-line-Mapping); Source/Live setzen den Editor-Cursor auf die
// Ziel-Zeile — im Live-Modus klappt das auch Block-Widgets auf. Split
// bedient beide Seiten (Scroll-Sync zieht ohnehin nach).
// 4T-002072 (Epic 3E-000192): Die Zeile einer Block-Kennung kommt aus der
// Heimat src/shared/block-anchors.js (findBlockAnchorLine).
'use strict';

import { EditorView } from '@codemirror/view';
import { ensureSyntaxTree, language, syntaxTree } from '@codemirror/language';

import { getDocText } from '../app/api.js';
// K-02 (4T-000186): identische Slugs wie der markdown-it-anchor-Render-Pfad.
import { ankerKandidaten, githubLikeSlug } from '../../../shared/markdown/slug.js';
// 4T-001986 (Epic 3E-000332): die Datensatz-Zeile als dritte Anker-Herkunft,
// gelesen mit der Grammatik des Datensatz-Blocks statt einer eigenen Kopie.
import { findeDatensatzZeile } from '../../../shared/database/record-anchor.js';
// 4T-002072: Block-Kennungen aus ihrer Heimat (Anker-Zeile und Kopf-Name).
import { extractBlockAnchors } from '../../../shared/block-anchors.js';
import { getPaneEls, state } from '../app/app-state.js';
import { paneEditors } from '../editor/editor.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
// 4T-000990 (Epic 3E-000196): panels.js ist in den Feature-Ordner panels/ geteilt.
import { extractHeadingText } from '../panels/panel-outline.js';

// 4T-003052: Überschriften und ihr Quelltext wie für den Inhaltsverzeichnis-Block.
// 4T-003195: samt den Ankern der gerenderten Ansicht, aus einer Heimat.
import { ueberschriftenMitAnker } from '../live/live-toc.js';

import { findRenderElementForLine } from './scroll-sync.js';
// 4T-002641 (Epic 3E-000397, Story AK2): Ein Sprung an ein Ziel geht der
// gemerkten Lese-Stelle vor; jede Sprung-Funktion verwirft sie für die Spalte.
import { rolleLeseZielInSicht, verwirfStelle } from './lese-position.js';
// 4T-002642 (Epic 3E-000397): Anker- und Zeilen-Sprünge legen Verlaufs-Einträge an.
import { merkeSprung } from './navigation-verlauf-bedienung.js';

// 4T-000054: Nach dem Oeffnen einer Datei (Klick auf [[Datei#Anker]]) zum
// Anker scrollen. Render-Pane braucht einen Repaint, daher Verzoegerung;
// 100 ms reicht typischerweise auch fuer groessere Dokumente.
// R4-09 (4T-000186): modusbewusst (Editor-Sprung in source/live).
export function scrollToAnchorAfterOpen(paneIdx, anchorId) {
  verwirfStelle(paneIdx);
  setTimeout(() => navigateToAnchorInPane(paneIdx, anchorId, { nachOeffnen: true }), 100);
}

// 4T-000502 (Epic 3E-000096): Zeilen-Sprung nach dem Oeffnen (Task-Treffer der
// Abfrage) — gleiches Timing wie der Anker-Sprung, modusbewusst wie
// navigateToAnchorInPane (Reading scrollt das Render-Pane ueber das
// data-source-line-Mapping, Source/Live setzen den Editor-Cursor).
export function scrollToLineAfterOpen(paneIdx, lineNumber) {
  verwirfStelle(paneIdx);
  setTimeout(() => {
    const pane = state.panes[paneIdx];
    const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
    if (!tab) return;
    merkeSprung(paneIdx, lineNumber, { nachOeffnen: true });
    if (tab.viewMode === 'rendered' || tab.viewMode === 'split') {
      scrollRenderedToLine(paneIdx, lineNumber);
    }
    if (tab.viewMode !== 'rendered') {
      scrollEditorToLine(paneIdx, lineNumber);
    }
  }, 100);
}

// Element der Lese-Fläche zum Anker, oder null. Ein Ziel `{ ueberschrift }` ist
// allein eine Überschrift (`ueberschriftenZiel`).
function renderZielDesAnkers(els, ziel) {
  const nurUeberschrift = !!ziel && typeof ziel === 'object';
  const anchorId = nurUeberschrift ? ziel.ueberschrift : ziel;
  if (!els || !els.renderedHtml || !anchorId) return null;
  try {
    const escaped =
      typeof CSS !== 'undefined' && CSS.escape
        ? CSS.escape(anchorId)
        : anchorId.replace(/(["\\])/g, '\\$1');
    if (nurUeberschrift) {
      const treffer = els.renderedHtml.querySelectorAll(`[id="${escaped}"]`);
      return [...treffer].find((el) => /^H[1-6]$/.test(el.tagName)) || null;
    }
    // 4T-001986 (Epic 3E-000332): Der zweite Suchweg ist die Zeile der
    // Datensatz-Anzeige, die ihre Kennung als `data-rec-id` trägt. Bewusst kein
    // `id` an der Zeile: Eine zweimal eingebettete Tabelle ergäbe sonst doppelte
    // Kennungen im Dokument. Der `id`-Weg bleibt vorn, damit Überschrift und
    // Block-Anker vor der Datensatz-Kennung kommen, wie bei der Gültigkeit. Im
    // Aus-Zustand der Erweiterung `database` fehlt das Attribut, und es bleibt
    // beim Öffnen der Datei.
    return (
      els.renderedHtml.querySelector(`[id="${escaped}"]`) ||
      els.renderedHtml.querySelector(`[data-rec-id="${escaped}"]`)
    );
  } catch {
    // Ungueltiger Selector — defensive Aufgabe, kein UI-Effekt.
    return null;
  }
}

export function scrollToAnchorInPane(paneIdx, anchorId) {
  verwirfStelle(paneIdx);
  const els = getPaneEls(paneIdx);
  const target = renderZielDesAnkers(els, anchorId);
  if (target) rolleLeseZielInSicht(els, target);
}

// --- Modus-uebergreifende Ziel-Navigation (4T-000186) --------------------------
// K-02/R3-03/R4-09: Anker- und Zeilen-Sprünge muessen in jedem Ansichts-
// Modus wirken. Reading scrollt das Render-Pane (Anker-Element bzw.
// data-source-line-Mapping); Source/Live setzen den Editor-Cursor auf die
// Ziel-Zeile — im Live-Modus klappt das auch Block-Widgets auf. Split
// bedient beide Seiten (Scroll-Sync zieht ohnehin nach).

// R3-06: DOM-ids sind Heading-Slugs bzw. Block-IDs ohne '^'. Rohe Anker
// aus Panels/Quelltext vor der Uebergabe normalisieren.
// 4T-003267: Ein Überschriften-Anker kommt als Liste zurück (`ueberschriftenZiel`);
// die Sprung-Funktionen unten nehmen Zeichenkette oder Liste.
export function normalizedAnchorId(anchor) {
  const a = String(anchor || '').trim();
  if (!a) return '';
  if (a.startsWith('^')) return a.slice(1).trim();
  return ueberschriftenZiel(a);
}

// 4T-003267: Sprungziele eines Überschriften-Ankers, der Reihe nach: wörtlich
// (eigene Kennung `{#MeinId}`), dann als Slug. Wörtlich zählt allein eine
// Überschrift: Sonst spränge `[[Bericht#Umsatz]]` an die Tabelle oder den Block
// mit der Kennung `Umsatz` statt zur Überschrift «Umsatz» (Anker `umsatz`).
export function ueberschriftenZiel(roh) {
  const kandidaten = ankerKandidaten(roh);
  const slug = kandidaten.pop();
  return slug ? [...kandidaten.map((ueberschrift) => ({ ueberschrift })), slug] : [];
}

// 4T-002935 (Epic 3E-000454, Gruppe 8): Anker-Teil eines Markdown-Verweises
// (`[x](#^name)`, `[x](datei.md#^name)`). Anders als der Wiki-Verweis, dessen
// Adresse das Wiki-Plugin schon ohne '^' bildet, trägt der Markdown-Verweis den
// Anker roh: in der Lese-Ansicht als `%5Ename` (markdown-it kodiert das '^'), in
// der Live-Ansicht als `^name`. DOM-Kennung und Anker-Verzeichnis kennen die
// Kennung ohne '^'; bis dahin lief der Sprung deshalb ins Leere (gemessen im
// Linux-Container am 2026-11-27). Dekodiert wird auch ein kodierter
// Überschriften-Anker; ein Überschriften-Slug bleibt sonst unverändert.
export function ankerAusMarkdownVerweis(fragment) {
  const a = dekodiertesFragment(fragment);
  return a.startsWith('^') ? a.slice(1).trim() : a;
}

// 4T-003267: Das Sprungziel desselben Fragments. Ein Anker hinter '^' behält
// seinen einen Wert; ein anderer wird wörtlich gesucht wie im exportierten HTML,
// danach in der Slug-Form, diese allein als Überschrift (`[a](#Mein Titel)`).
export function sprungZielAusMarkdownVerweis(fragment) {
  const a = dekodiertesFragment(fragment);
  if (!a) return '';
  if (a.startsWith('^')) return a.slice(1).trim();
  const [woertlich, slug] = ankerKandidaten(a);
  return slug ? [woertlich, { ueberschrift: slug }] : woertlich;
}

function dekodiertesFragment(fragment) {
  let a = String(fragment || '');
  try {
    a = decodeURIComponent(a);
  } catch {
    // Kein gültiges Prozent-Muster: die Rohform gilt.
  }
  return a.trim();
}

export function scrollEditorToLine(paneIdx, lineNumber) {
  verwirfStelle(paneIdx);
  const view = paneEditors[paneIdx];
  if (!view) return false;
  const ln = Math.max(1, Math.min(view.state.doc.lines, lineNumber | 0));
  const pos = view.state.doc.line(ln).from;
  view.dispatch({
    selection: { anchor: pos },
    effects: EditorView.scrollIntoView(pos, { y: 'center' }),
  });
  return true;
}

// Heading-Zeile zu einem Slug finden — mit derselben Duplikat-
// Deduplizierung wie markdown-it-anchor (slug, slug-1, slug-2, …).
// Quelle ist der Lezer-Baum (immer aktive markdown()-Extension), NICHT
// das foldStructureField — das existiert nur bei eingeschaltetem
// Fold-Gutter.
// 4T-003052 (Bündel 3E-000463): Die Anker kommen aus der Pipeline über die
// Brücke, damit eine Überschrift mit Verweis, mit Auszeichnung durch
// Unterstriche oder mit eigener Kennung `{#id}` denselben Anker hat wie in der
// gerenderten Ansicht; Kopf-Block und Kommentare zählen wie dort nicht. Ohne
// Brücke oder ohne ihre Antwort bleibt die Suche nach dem Zeilentext.
//
// 4T-003195: Der Baum des Zustands reicht nach dem Öffnen nur wenig über die
// sichtbare Stelle hinaus und wächst ohne Fokus nicht weiter; ein Ziel weit
// hinten fehlte darin, und der Sprung blieb am Anfang stehen. Fehlt der Anker
// im vorhandenen Baum und deckt dieser das Dokument nicht, wird einmal bis zum
// Ende zerlegt, höchstens SPRUNG_ZERLEGUNG_MS lang; reicht das nicht, bleibt
// die Antwort 0, und der Aufrufer holt den Sprung nach (holeSprungNach).
export function findHeadingLineForSlug(view, slug) {
  if (!view || !slug) return 0;
  const zeile = zeileImBaum(view, slug, null);
  if (zeile || zustandsBaumDeckt(view.state)) return zeile;
  const baum = ensureSyntaxTree(view.state, view.state.doc.length, SPRUNG_ZERLEGUNG_MS);
  return baum ? zeileImBaum(view, slug, baum) : 0;
}

// Feste Zeitgrenze der Zerlegung im Sprung selbst. Gemessen in Node am
// 2026-12-19: ein Text von 1.000.000 Zeichen aus Absätzen ist in 78 bis 151 ms
// zerlegt, einer von 365.000 Zeichen in 31 bis 84 ms. Ein Sprung ist ein
// einzelner Bedienschritt; länger als 100 ms hält er die Oberfläche nicht an.
export const SPRUNG_ZERLEGUNG_MS = 100;
// Der Rest in Scheiben mit Pausen, wie die Gliederung es tut
// (scheduleOutlineParseCompletion in panels/panel-outline.js).
const NACHHOL_SCHEIBE_MS = 20;
const NACHHOL_PAUSE_MS = 30;
const nachholZeitgeber = []; // paneIdx -> Zeitgeber

// Deckt der Baum des Zustands das Dokument? Ein Editor ohne Sprache hat nichts
// zu zerlegen.
function zustandsBaumDeckt(zustand) {
  return !zustand.facet(language) || syntaxTree(zustand).length >= zustand.doc.length;
}

// Ist die Zerlegung zu Ende, im Zustand oder schon im Zerleger (ein fertiger
// Baum kommt erst mit der nächsten Transaktion in den Zustand)?
function baumDeckt(zustand) {
  return zustandsBaumDeckt(zustand) || !!ensureSyntaxTree(zustand, zustand.doc.length, 0);
}

/**
 * 4T-003195: Holt einen Sprung nach, dessen Ziel der Baum an der Zeitgrenze noch
 * nicht kannte: zerlegt in Scheiben zu Ende und ruft dann `springe`. Der Sprung
 * entfällt, wenn der Anwender inzwischen Dokument oder Reiter gewechselt,
 * getippt, die Schreibmarke versetzt oder selbst gerollt hat; er soll nicht
 * von der Stelle gerissen werden, an der er inzwischen arbeitet. Ein neuer
 * Sprung in derselben Spalte ersetzt den offenen.
 *
 * @param {number} paneIdx Spalte.
 * @param {() => void} springe Führt den Sprung aus; der Baum ist dann fertig.
 * @returns {boolean} true, wenn etwas nachzuholen ist.
 */
export function holeSprungNach(paneIdx, springe) {
  const view = paneEditors[paneIdx];
  if (!view || baumDeckt(view.state)) return false;
  const pane = state.panes[paneIdx];
  const merke = {
    tab: pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null,
    doc: view.state.doc,
    marke: view.state.selection.main.head,
    oben: view.scrollDOM.scrollTop,
  };
  const unberuehrt = () => {
    const p = state.panes[paneIdx];
    const tab = p && p.activeIndex >= 0 ? p.tabs[p.activeIndex] : null;
    return (
      paneEditors[paneIdx] === view &&
      tab === merke.tab &&
      view.state.doc === merke.doc &&
      view.state.selection.main.head === merke.marke &&
      view.scrollDOM.scrollTop === merke.oben
    );
  };
  const schritt = () => {
    nachholZeitgeber[paneIdx] = null;
    if (!unberuehrt()) return;
    if (!ensureSyntaxTree(view.state, view.state.doc.length, NACHHOL_SCHEIBE_MS)) {
      nachholZeitgeber[paneIdx] = setTimeout(schritt, NACHHOL_PAUSE_MS);
      return;
    }
    springe();
  };
  if (nachholZeitgeber[paneIdx]) clearTimeout(nachholZeitgeber[paneIdx]);
  nachholZeitgeber[paneIdx] = setTimeout(schritt, NACHHOL_PAUSE_MS);
  return true;
}

function zeileImBaum(view, slug, baum) {
  const alle = ueberschriftenMitAnker(view.state, baum);
  if (alle) return alle.find((u) => u.anker === slug)?.zeile ?? 0;
  const doc = view.state.doc;
  const seen = new Map();
  let found = 0;
  (baum || syntaxTree(view.state)).iterate({
    enter(node) {
      if (found) return false;
      if (!/^(?:ATX|Setext)Heading[1-6]$/.test(node.name)) return;
      const fromLine = doc.lineAt(node.from).number;
      const base = githubLikeSlug(extractHeadingText(doc, fromLine));
      const n = seen.get(base) || 0;
      seen.set(base, n + 1);
      const effective = n === 0 ? base : `${base}-${n}`;
      if (effective === slug) {
        found = fromLine;
        return false;
      }
    },
  });
  return found;
}

// Zeile einer Block-Kennung im Doc finden: die Zeile des ersten Vorkommens nach
// der Heimat der Kennungen. 4T-002072 (Epic 3E-000192): vorher eine eigene
// Suche nach `^id` am Zeilenende, die auch Code-Beispiele und Frontmatter traf
// und den Namen in der Kopf-Angabe `table:` einer Datentabelle nicht kannte.
// Für einen solchen Namen ist die Zeile die der Angabe; im Live-Modus klappt
// der Block dort auf.
export function findBlockAnchorLine(view, id) {
  if (!view || !id) return 0;
  return extractBlockAnchors(getDocText(view.state.doc)).lineById.get(id) || 0;
}

// Zeile eines Ankers im Editor-Text der Spalte, oder 0.
function zeileDesAnkers(view, anchorId) {
  if (!view) return 0;
  if (typeof anchorId === 'object') return findHeadingLineForSlug(view, anchorId.ueberschrift);
  let line = findHeadingLineForSlug(view, anchorId);
  if (!line) line = findBlockAnchorLine(view, anchorId);
  // 4T-001986 (Epic 3E-000332): dritter Suchweg, die Datensatz-Zeile
  // `|- id="…"` im Datensatz-Block einer Tabellen-Datei. Gebunden an die
  // eingeschaltete Erweiterung `database`; sonst spränge die Quellcode-Ansicht
  // im Aus-Zustand weiterhin in den Zaun, während die Lese-Ansicht nichts
  // findet. In der Live-Ansicht klappt der Block mit der Schreibmarke auf.
  if (!line && isExtensionActive('database')) {
    line = findeDatensatzZeile(getDocText(view.state.doc), anchorId);
  }
  return line;
}

// 4T-002642: `nachOeffnen` kennzeichnet den Sprung nach dem Öffnen des Ziels.
// Ein Anker, den weder der Text noch die Lese-Fläche kennt, ist kein Sprung: Er
// legt keinen Verlaufs-Eintrag an und lässt die offene Stelle stehen.
// 4T-003195: Kennt der Text den Anker nicht und ist der Baum an der Zeitgrenze
// noch unfertig, wird die Editor-Seite nachgeholt (`nachgeholt` verhindert die
// Schleife). Hat die Lese-Fläche das Ziel schon gezeigt und den Besuch
// eingetragen (Geteilt), folgt nur noch der Editor (`nurEditor`). In der reinen
// Lese-Ansicht wird nichts nachgeholt: Dort springt die Lese-Fläche selbst.
//
// 4T-003267: `anker` ist eine Zeichenkette oder eine Liste aus Zeichenketten und
// `{ ueberschrift }` (`ueberschriftenZiel`); es gilt der erste Kandidat, den Text
// oder Lese-Fläche kennen. Nachgeholt wird mit der ganzen Liste, solange keiner gefunden ist.
export function navigateToAnchorInPane(
  paneIdx,
  anker,
  { nachOeffnen = false, nachgeholt = false, nurEditor = false } = {},
) {
  const kandidaten = (Array.isArray(anker) ? anker : [anker]).filter(Boolean);
  if (kandidaten.length === 0) return;
  const pane = state.panes[paneIdx];
  const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
  if (!tab) return;
  const view = paneEditors[paneIdx];
  const els = nurEditor ? null : getPaneEls(paneIdx);
  let anchorId = kandidaten[0];
  let line = 0;
  let renderZiel = false;
  for (const k of kandidaten) {
    // Der Editor trägt den Text des aktiven Reiters auch in der Lese-Ansicht.
    const zeile = zeileDesAnkers(view, k);
    const inLeseFlaeche = !!renderZielDesAnkers(els, k);
    if (!zeile && !inLeseFlaeche) continue;
    anchorId = k;
    line = zeile;
    renderZiel = inLeseFlaeche;
    break;
  }
  if (nurEditor) {
    if (line) scrollEditorToLine(paneIdx, line);
    return;
  }
  if (!line && !nachgeholt && tab.viewMode !== 'rendered') {
    holeSprungNach(paneIdx, () =>
      navigateToAnchorInPane(paneIdx, renderZiel ? anchorId : kandidaten, {
        nachOeffnen,
        nachgeholt: true,
        nurEditor: renderZiel,
      }),
    );
  }
  if (!line && !renderZiel) return;
  verwirfStelle(paneIdx);
  merkeSprung(paneIdx, line, { nachOeffnen });
  if (tab.viewMode === 'rendered' || tab.viewMode === 'split') {
    scrollToAnchorInPane(paneIdx, anchorId);
  }
  if (tab.viewMode !== 'rendered' && view && line) scrollEditorToLine(paneIdx, line);
}

// R3-03: Zeilen-Sprung ins Render-Pane (Reading-Modus). Kleiner Delay,
// damit ein unmittelbar vorausgegangener Tab-Wechsel-Render samt
// Scroll-Restore (Doppel-rAF in renderPaneContent) nicht dazwischenfunkt.
export function scrollRenderedToLine(paneIdx, lineNumber) {
  verwirfStelle(paneIdx);
  setTimeout(() => {
    const els = getPaneEls(paneIdx);
    if (!els || !els.renderedEl) return;
    const target = findRenderElementForLine(els.renderedEl, lineNumber);
    if (target && target.isConnected) rolleLeseZielInSicht(els, target);
  }, 100);
}
