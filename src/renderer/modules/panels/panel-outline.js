// --- Outline-Sidebar (4T-000014) ---------------------------------------------
// 4T-000990 (Epic 3E-000196): aus panels.js in den Ordner panels/ ausgezogen,
// samt eigener Panel-Registrierung am Modul-Ende.
// Persistente Inhaltsverzeichnis-Sicht pro Pane. Quelle ist das foldStructure-
// Field aus 4T-000013 (gleicher syntaxTree wie das Code-Folding). Klick auf den
// Heading-Text springt im Editor zur Zeile oder scrollt im Render-Pane zum
// Anker; Klick auf das Dreieck klappt die Unterkapitel in der Liste zu und auf
// und faltet in den Bearbeitungs-Ansichten zugleich die Editor-Region
// (4T-002959). Aktive
// Sektion folgt der Cursor-Zeile (Edit/Geteilt) bzw. der Scroll-Position
// (Render).
'use strict';

import { ensureSyntaxTree, language, syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import { EditorView } from '@codemirror/view';

import { api } from '../app/api.js';
import { getPaneEls, state } from '../app/app-state.js';
import {
  foldHeadingRegion,
  isHeadingRegionFolded,
  paneEditors,
  unfoldHeadingRegion,
} from '../editor/editor.js';
// 4T-000471 (Epic 3E-000087): Gliederungs-Nummerierung in der Outline. Der Kern
// liefert die Nummern, der Renderer-Zustand den effektiven Dokument-Kontext.
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import {
  fuehreListeNach,
  gliederungsSchluessel,
  zugeklappteEintraege,
} from '../editor/faltungen-merken.js';
import { foldStructureField } from '../editor/folding.js';
import { extractHeadingText, sichtbareUeberschriften } from '../editor/ueberschriften.js';
// 4T-002864 (Bündel 3E-000494): die Kommentar-Bereiche des Editors.
import { computeCommentRanges } from '../live/live-marker-fields.js';
import { resolveHeadingNumberingForDoc } from '../heading-numbering.js';
// 4T-003195: Anker zur Zeile, dieselbe Heimat wie die Zeilensuche des Sprungs.
import { ankerZurZeile } from '../live/live-toc.js';
import { ensurePanelTabActive, registerSidebarPanel } from '../sidebar-layout.js';
import { reportMenuStateNow } from '../tabs/tabs.js';
import { isAllEmpty, persistSetting } from '../views/views.js';
// 4T-002642 (Epic 3E-000397): Der Sprung zu einer Überschrift ist ein Besuch.
import { merkeSprung } from '../views/navigation-verlauf-bedienung.js';
// Der Sprung geht der gemerkten Lese-Stelle vor, wie bei jeder Sprung-Funktion.
import { hoeheDerTitelzeile, rolleLeseZielInSicht, verwirfStelle } from '../views/lese-position.js';
import { FREMDE_ZEILEN } from '../views/scroll-sync.js';
import { computeHeadingNumbers } from '../../../shared/heading-numbers.js';
import { extractFrontmatter } from '../../../shared/markdown/frontmatter.js';

import { applySidebarVisibility } from './panels.js';

// 4T-003234: Bausteine, deren Überschriften die Gliederung nicht kennt. Neben den
// Hüllen fremder Zeilen sind das die ganze Ausgabe eines Skript-Blocks (auch eine
// Überschrift aus `pq.el('h2')`) und die Zelle einer `perspective-table`. Eigene
// Liste, weil an `FREMDE_ZEILEN` auch der Abgleich des Bildlaufs hängt.
const OHNE_GLIEDERUNG = `${FREMDE_ZEILEN}, .perspective-script, .perspective-table`;

export const OUTLINE_RENDER_DEBOUNCE_MS = 200;
export const OUTLINE_ACTIVE_DEBOUNCE_MS = 100;
// 4T-000183 (Knip-Zusatzfund): OUTLINE_DEFAULT_WIDTH entfernt — ungenutzt,
// die initiale Sidebar-Breite kommt aus CSS bzw. den Settings.
// 4T-000288: OUTLINE_MIN/MAX_WIDTH entfernt — Breiten-Grenzen leben jetzt
// seitengetrennt in sidebar-layout.js (SIDEBAR_MIN/MAX_WIDTH).
export const OUTLINE_INDENT_PX = 12;

export const outlineRenderTimers = []; // paneIdx -> timeout id
export const outlineActiveTimers = []; // paneIdx -> timeout id
// 4T-002932: Zeitscheiben, in denen die Gliederung die Zerlegung des Dokuments
// bis zum Ende treibt. Klein genug, dass Tippen dazwischen Vorrang hat.
export const OUTLINE_PARSE_SLICE_MS = 20;
export const OUTLINE_PARSE_PAUSE_MS = 30;
// Spätestens nach dieser Zeit läuft eine Scheibe auch ohne Leerlauf.
const OUTLINE_PARSE_MAX_WAIT_MS = 400;
const outlineParseTimers = []; // paneIdx -> timeout id

// 4T-002932: Planung wie die Hintergrund-Zerlegung von CodeMirror
// (`requestIdle` in @codemirror/language): nach einer kurzen Pause im
// Leerlauf des Browsers, damit Eingaben Vorrang haben. Die Messung zu AK4 zeigte
// mit reinen Zeitgebern ein spürbar langsameres Tippen. Ohne Leerlauf-Planung
// (etwa in der Prüf-Umgebung) bleibt es beim Zeitgeber.
function planeZerlegung(fn) {
  return setTimeout(() => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(fn, { timeout: OUTLINE_PARSE_MAX_WAIT_MS });
    } else {
      fn();
    }
  }, OUTLINE_PARSE_PAUSE_MS);
}

// 4T-002932: Die Gliederung liest die Überschriften aus dem Syntax-Baum. Die
// Hintergrund-Zerlegung von CodeMirror beginnt einen neuen Zeitabschnitt nur,
// wenn der Editor den Fokus hat; in der Lese-Ansicht hat er ihn nie, und ein
// unvollständiger Baum würde dort nicht mehr fertig. Solange die Gliederung
// sichtbar ist, zerlegt sie deshalb selbst in kleinen Zeitscheiben bis zum
// Ende. Ein fertiger Baum geht über eine leere Transaktion in den Zustand; die
// geänderte Struktur zeichnet die Gliederung dann über den Update-Weg neu.
export function scheduleOutlineParseCompletion(paneIdx) {
  if (outlineParseTimers[paneIdx]) return;
  const schritt = (leerlauf) => {
    outlineParseTimers[paneIdx] = null;
    const view = paneEditors[paneIdx];
    if (!view || !state.outline.visibleByPane[paneIdx]) return;
    if (!view.state.facet(language)) return;
    // Fertig ist erst ein Baum im Zustand, der das ganze Dokument deckt. Hat eine
    // andere Stelle die Zerlegung ohne Transaktion beendet (`ensureSyntaxTree`),
    // meldet der Schritt unten den fertigen Baum nach.
    if (syntaxTreeAvailable(view.state) && syntaxTree(view.state).length >= view.state.doc.length) {
      return;
    }
    // Die Scheibe endet spätestens mit dem Leerlauf, den der Browser meldet.
    const scheibe = leerlauf
      ? Math.max(1, Math.min(OUTLINE_PARSE_SLICE_MS, leerlauf.timeRemaining()))
      : OUTLINE_PARSE_SLICE_MS;
    const baum = ensureSyntaxTree(view.state, view.state.doc.length, scheibe);
    if (!baum) {
      outlineParseTimers[paneIdx] = planeZerlegung(schritt);
      return;
    }
    if (baum !== syntaxTree(view.state)) view.dispatch({});
  };
  outlineParseTimers[paneIdx] = planeZerlegung(schritt);
}

export function getOutlineHeadings(paneIdx) {
  const view = paneEditors[paneIdx];
  if (!view) return [];
  const struct = view.state.field(foldStructureField, false);
  const alle = struct && Array.isArray(struct.headings) ? struct.headings : [];
  // 4T-002864 (Bündel 3E-000494): ohne Überschriften in privaten Kommentaren und
  // mit Titeln ohne Kommentar, wie in der gerenderten Ansicht. Die Falt-Struktur
  // selbst bleibt unverändert, weil Falten und Rand-Spuren an ihr hängen.
  const doc = view.state.doc;
  return alle.length ? sichtbareUeberschriften(doc, alle, computeCommentRanges(doc)) : alle;
}

export function scheduleOutlineRender(paneIdx) {
  if (outlineRenderTimers[paneIdx]) clearTimeout(outlineRenderTimers[paneIdx]);
  outlineRenderTimers[paneIdx] = setTimeout(() => {
    outlineRenderTimers[paneIdx] = null;
    renderOutline(paneIdx);
  }, OUTLINE_RENDER_DEBOUNCE_MS);
}

export function renderOutline(paneIdx) {
  const els = getPaneEls(paneIdx);
  if (!els || !els.outlineTree) return;
  // 4T-002932: Fehlt dem Syntax-Baum noch ein Teil des Dokuments, wird er
  // nachgeholt; auch eine leere Gliederung kann an einem unfertigen Baum liegen.
  scheduleOutlineParseCompletion(paneIdx);
  const headings = getOutlineHeadings(paneIdx);
  els.outlineTree.innerHTML = '';
  if (headings.length === 0) {
    if (els.outlineEmpty) els.outlineEmpty.hidden = false;
    return;
  }
  if (els.outlineEmpty) els.outlineEmpty.hidden = true;
  const view = paneEditors[paneIdx];
  const doc = view ? view.state.doc : null;
  // 4T-000471 (Epic 3E-000087): Nummern aus dem Kern, wenn die Erweiterung aktiv
  // ist. Die Marker-Erkennung braucht den Roh-Titel (mit {-}/{+}); der
  // angezeigte Titel bleibt der bereinigte. 4T-002864 (Bündel 3E-000494): beide
  // liefert sichtbareUeberschriften ohne private Kommentare.
  let numberByLine = null;
  if (doc && isExtensionActive('heading-numbering')) {
    const fm = readDocFrontmatter(doc);
    const ctx = resolveHeadingNumberingForDoc(fm.data);
    const real = headings.filter((h) => h.fromLine > fm.endLine);
    const nums = computeHeadingNumbers(
      real.map((h) => ({ level: h.level, rawTitle: h.rohTitel })),
      ctx,
    );
    numberByLine = new Map();
    real.forEach((h, i) => {
      if (nums[i] && nums[i].number) numberByLine.set(h.fromLine, nums[i].number);
    });
  }
  // 4T-002959: In der Lese-Ansicht faltet das Dreieck keinen Quelltext; dort
  // steht es nur an Einträgen mit Unterkapiteln, sonst hätte es keine Wirkung.
  const leseAnsicht = istLeseAnsicht(paneIdx);
  const vorkommen = new Map();
  const eintraege = [];
  for (let i = 0; i < headings.length; i++) {
    const h = headings[i];
    const li = document.createElement('li');
    li.className = 'outline-entry';
    li.style.paddingLeft = (h.level - 1) * OUTLINE_INDENT_PX + 'px';
    li.dataset.line = String(h.fromLine);
    li.dataset.level = String(h.level);
    const text = doc ? h.titel : `Heading ${h.fromLine}`;
    li.dataset.schluessel = gliederungsSchluessel(vorkommen, h.level, text);
    eintraege.push({ zeile: h.fromLine, schluessel: li.dataset.schluessel });

    // Ein Platzhalter gleicher Breite hält die Spalte, wo kein Dreieck steht,
    // damit der Einzug der Einträge in jeder Ansicht derselbe bleibt.
    const hatUnter = i + 1 < headings.length && headings[i + 1].level > h.level;
    const fold = document.createElement('span');
    fold.className = 'outline-fold';
    if (hatUnter || !leseAnsicht) {
      fold.dataset.action = 'fold';
    } else {
      fold.classList.add('outline-fold-leer');
    }
    li.appendChild(fold);

    const label = document.createElement('span');
    label.className = 'outline-label';
    label.dataset.action = 'jump';
    const num = numberByLine ? numberByLine.get(h.fromLine) : null;
    if (num) {
      const numSpan = document.createElement('span');
      numSpan.className = 'outline-number';
      numSpan.textContent = num + ' ';
      label.appendChild(numSpan);
      label.appendChild(document.createTextNode(text));
      label.title = num + ' ' + text;
    } else {
      label.textContent = text;
      label.title = text;
    }
    li.appendChild(label);

    els.outlineTree.appendChild(li);
  }
  // 4T-003271: Eine umbenannte Überschrift zeigt den Zustand des Textes.
  fuehreListeNach(paneIdx, aktiverReiter(paneIdx), eintraege, leseAnsicht);
  wendeZuklappenAn(paneIdx);
  applyOutlineActiveHighlight(paneIdx);
}

// --- 4T-002959: Zuklapp-Zustand der Liste -------------------------------------
// Die Liste hat einen eigenen Zustand, getrennt vom Falten im Quelltext: Falten
// über die Spur am Rand des Editors ändert die Liste nicht. Er gilt je
// Dokument bis zum Ende des Programms, auch über das Schließen hinweg, und wird
// nicht gespeichert. Der Schlüssel eines Eintrags ist Ebene, Text und das wievielte
// Vorkommen von beidem, nicht die Zeile: So übersteht er Bearbeitungen oberhalb
// und den Reiter-Wechsel, bei dem der Editor den Text neu aufbaut.
//
// 4T-003194: Zustand und Schlüssel liegen in editor/faltungen-merken.js, weil
// das Wiederherstellen der Faltung im Text denselben Schlüssel braucht und ein
// Reiter, der eine andere Datei bekommt, beide Zustände zusammen verliert.

function aktiverReiter(paneIdx) {
  const pane = state.panes[paneIdx];
  return pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] || null : null;
}

function istLeseAnsicht(paneIdx) {
  const tab = aktiverReiter(paneIdx);
  return !!tab && tab.viewMode === 'rendered';
}

function zuklappSet(paneIdx, anlegen) {
  return zugeklappteEintraege(aktiverReiter(paneIdx), anlegen);
}

// Blendet die Einträge unter zugeklappten Kapiteln aus und stellt die Dreiecke
// auf den Zustand der Liste. Ein zugeklapptes Unterkapitel bleibt zu, wenn sein
// übergeordnetes Kapitel wieder aufgeht, weil jeder Eintrag seinen Zustand
// selbst trägt.
function wendeZuklappenAn(paneIdx) {
  const els = getPaneEls(paneIdx);
  if (!els || !els.outlineTree) return;
  const set = zuklappSet(paneIdx, false);
  let zuEbene = Infinity; // Ebene des nächsten zugeklappten Vorfahren
  els.outlineTree.querySelectorAll('.outline-entry').forEach((li) => {
    const level = parseInt(li.dataset.level, 10);
    if (level <= zuEbene) zuEbene = Infinity;
    const zu = !!set && set.has(li.dataset.schluessel);
    li.hidden = zuEbene !== Infinity;
    if (!li.hidden && zu) zuEbene = level;
    const fold = li.querySelector('.outline-fold[data-action="fold"]');
    if (fold) fold.textContent = zu ? '›' : '⌄';
  });
}

// 4T-002558 (Epic 3E-000390): Die Text-Ermittlung einer Überschrift liegt im
// gemeinsamen Modul editor/ueberschriften.js; der Export bleibt hier bestehen.
export { extractHeadingText };

// 4T-002864 (Bündel 3E-000494): Der Roh-Titel für die Nummerierung entsteht
// in editor/ueberschriften.js (sichtbareUeberschriften), ohne Kommentare.

// 4T-000471 (Epic 3E-000087): Frontmatter-Daten und Block-Endzeile des Dokuments.
// Nur die ersten Zeilen lesen (Frontmatter steht am Datei-Anfang); das haelt
// den Outline-Aufbau billig. endLine dient dem Ausschluss der Pseudo-
// Ueberschriften, die Lezer aus `schluessel: wert` + `---` (Setext) bildet.
function readDocFrontmatter(doc) {
  const maxLines = Math.min(doc.lines, 60);
  const head = doc.sliceString(0, doc.line(maxLines).to);
  const fm = extractFrontmatter(head);
  return { data: fm.data, endLine: fm.raw ? (fm.raw.match(/\n/g) || []).length : 0 };
}

// Setzt die is-active-Klasse auf dem Outline-Eintrag, der die aktuell aktive
// Heading-Zeile traegt. Aktive Zeile wird ueber state.outline.activeLineByPane
// gehalten; aufruf nach Cursor-/Scroll-Sync oder Outline-Rerender.
//
// 4T-002129: Mitgeführt wird die Liste nur, wenn ein ANDERER Eintrag aktiv
// wird — anderes Dokument oder andere Überschrift. Ein Neuaufbau der Liste mit
// demselben aktiven Eintrag (Sprachwechsel, Tippen im selben Abschnitt,
// Neuzeichnen der Spalte) lässt die Roll-Lage stehen, die der Anwender gewählt
// hat. Vorher holte jeder Neuaufbau den aktiven Eintrag zurück ins Bild;
// gemessen sprang das Inhaltsverzeichnis beim Sprachwechsel von 800 auf 4
// Pixel, auch bei einem Wechsel im anderen Fenster.
//
// 4T-003194: Liegt die aktive Überschrift in einem zugeklappten Kapitel, trägt
// das nächste sichtbare übergeordnete die Klasse. Der Merker nennt den Eintrag,
// der sie trägt; sonst rollte die Liste bei jeder Bewegung innerhalb eines
// zugeklappten Kapitels. Nach dem Zu- und Aufklappen wird nicht gerollt
// (`rollen` false), sonst spränge die Liste unter dem geklickten Dreieck weg.
const gezeigterEintrag = [];

export function applyOutlineActiveHighlight(paneIdx, rollen = true) {
  const els = getPaneEls(paneIdx);
  if (!els || !els.outlineTree) return;
  const activeLine = state.outline.activeLineByPane[paneIdx] || 0;
  const entries = els.outlineTree.querySelectorAll('.outline-entry');
  let activeEntry = null;
  entries.forEach((entry) => {
    const ln = parseInt(entry.dataset.line, 10);
    entry.classList.remove('is-active');
    if (ln === activeLine) activeEntry = entry;
  });
  // Ausgeblendet sind genau die Einträge unter einem zugeklappten Kapitel; der
  // nächste sichtbare davor ist dieses Kapitel.
  while (activeEntry && activeEntry.hidden) activeEntry = activeEntry.previousElementSibling;
  if (activeEntry) {
    const zeile = parseInt(activeEntry.dataset.line, 10);
    activeEntry.classList.add('is-active');
    const pane = state.panes[paneIdx];
    const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
    const vorher = gezeigterEintrag[paneIdx];
    const neu = !vorher || vorher.tab !== tab || vorher.line !== zeile;
    gezeigterEintrag[paneIdx] = { tab, line: zeile };
    if (neu && rollen && typeof activeEntry.scrollIntoView === 'function') {
      const rect = activeEntry.getBoundingClientRect();
      const body = activeEntry.closest('.sidebar-section-body');
      if (body) {
        const bodyRect = body.getBoundingClientRect();
        if (rect.top < bodyRect.top || rect.bottom > bodyRect.bottom) {
          activeEntry.scrollIntoView({ block: 'nearest' });
        }
      }
    }
  }
}

export function scheduleOutlineActiveUpdate(paneIdx) {
  if (outlineActiveTimers[paneIdx]) clearTimeout(outlineActiveTimers[paneIdx]);
  outlineActiveTimers[paneIdx] = setTimeout(() => {
    outlineActiveTimers[paneIdx] = null;
    computeOutlineActiveLine(paneIdx);
    applyOutlineActiveHighlight(paneIdx);
  }, OUTLINE_ACTIVE_DEBOUNCE_MS);
}

// Ermittelt die aktive Heading-Zeile fuer eine Pane. Im Edit-/Geteilt-Modus
// das zuletzt durchschrittene Heading (fromLine <= Cursor-Zeile), im Render-
// Modus das oberste vollstaendig sichtbare Heading.
export function computeOutlineActiveLine(paneIdx) {
  const pane = state.panes[paneIdx];
  if (!pane || pane.activeIndex < 0) {
    state.outline.activeLineByPane[paneIdx] = 0;
    return;
  }
  const tab = pane.tabs[pane.activeIndex];
  if (!tab) {
    state.outline.activeLineByPane[paneIdx] = 0;
    return;
  }
  const headings = getOutlineHeadings(paneIdx);
  if (headings.length === 0) {
    state.outline.activeLineByPane[paneIdx] = 0;
    return;
  }
  if (tab.viewMode === 'rendered') {
    state.outline.activeLineByPane[paneIdx] = computeActiveLineFromRender(paneIdx, headings);
  } else {
    state.outline.activeLineByPane[paneIdx] = computeActiveLineFromCursor(paneIdx, headings);
  }
}

export function computeActiveLineFromCursor(paneIdx, headings) {
  const view = paneEditors[paneIdx];
  if (!view) return headings[0].fromLine;
  const cursorPos = view.state.selection.main.head;
  const cursorLine = view.state.doc.lineAt(cursorPos).number;
  let active = headings[0].fromLine;
  for (const h of headings) {
    if (h.fromLine <= cursorLine) active = h.fromLine;
    else break;
  }
  return active;
}

export function computeActiveLineFromRender(paneIdx, headings) {
  const els = getPaneEls(paneIdx);
  if (!els || !els.renderedHtml) return headings[0].fromLine;
  const scrollEl = els.renderedEl;
  if (!scrollEl) return headings[0].fromLine;
  const scrollRect = scrollEl.getBoundingClientRect();
  // R3-04 (4T-000174): Headings aus Markdown-Embeds ausschliessen — sie
  // kommen im Quelltext nicht vor und verschieben sonst das indexbasierte
  // Mapping (Outline-Highlight verrutscht). 4T-003234: ebenso jede andere
  // Überschrift, die nicht in der Gliederung steht.
  const hElements = Array.from(els.renderedHtml.querySelectorAll('h1, h2, h3, h4, h5, h6')).filter(
    (h) => !h.closest(OHNE_GLIEDERUNG),
  );
  if (hElements.length === 0) return headings[0].fromLine;
  // Mapping der DOM-Headings auf die foldStructureField-Headings in Reihenfolge.
  // Beide Listen folgen der Dokument-Reihenfolge, daher Index-basiertes Mapping.
  // 4T-003234: Der Sprung legt die Überschrift unter die klebende Titelzeile.
  // Erreicht ist sie deshalb an deren Unterkante, nicht am Rand der Fläche.
  const grenze = scrollRect.top + hoeheDerTitelzeile(scrollEl) + 8;
  let activeIdx = 0;
  for (let i = 0; i < hElements.length && i < headings.length; i++) {
    const rect = hElements[i].getBoundingClientRect();
    if (rect.top < grenze) activeIdx = i;
    else break;
  }
  return headings[activeIdx].fromLine;
}

// 4T-000183 (Knip-Zusatzfund): applyOutlineFoldIndicator entfernt — ohne
// Aufrufer; Einzel-Indikator-Updates laufen seit jeher ueber den
// Voll-Refresh (refreshAllOutlineFoldIndicators bzw. renderOutline).

// 4T-002959: Die Dreiecke zeigen den Zustand der Liste, nicht mehr die Faltung
// im Editor; ein Falten über die Spur lässt sie deshalb stehen.
export function refreshAllOutlineFoldIndicators(paneIdx) {
  wendeZuklappenAn(paneIdx);
  applyOutlineActiveHighlight(paneIdx, false);
}

// Sprung-Klick: setzt Cursor auf Heading-Zeile, entfaltet Region falls noetig,
// und scrollt im Render-Pane zum entsprechenden Anker.
export function jumpToHeading(paneIdx, lineNumber) {
  verwirfStelle(paneIdx);
  merkeSprung(paneIdx, lineNumber);
  const view = paneEditors[paneIdx];
  if (view) {
    if (isHeadingRegionFolded(view, lineNumber)) {
      unfoldHeadingRegion(view, lineNumber);
    }
    const doc = view.state.doc;
    if (lineNumber >= 1 && lineNumber <= doc.lines) {
      const lineObj = doc.line(lineNumber);
      view.dispatch({
        selection: { anchor: lineObj.from },
        effects: EditorView.scrollIntoView(lineObj.from, { y: 'start' }),
      });
      view.focus();
    }
  }
  const pane = state.panes[paneIdx];
  const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
  if (tab && (tab.viewMode === 'rendered' || tab.viewMode === 'split')) {
    const els = getPaneEls(paneIdx);
    // 4T-003195: Der Anker kommt aus der gemeinsamen Heimat (live-toc.js), so wie
    // die gerenderte Ansicht ihn setzt. Eine Überschrift, die nur in einem
    // privaten Kommentar steht, hat dort kein Ziel: Die Ansicht rollt zur
    // nächsten sichtbaren Überschrift davor, ohne eine solche an den Anfang.
    // Ohne Antwort der Brücke bleibt der bisherige Weg darunter.
    const ziel = els && els.renderedHtml && view ? ankerZurZeile(view.state, lineNumber) : null;
    if (ziel) {
      const anchor = ziel.anker
        ? els.renderedHtml.querySelector(`[id="${CSS.escape(ziel.anker)}"]`)
        : null;
      if (anchor) rolleLeseZielInSicht(els, anchor, 'auto');
      else if (!ziel.genau && !ziel.anker && els.renderedEl) els.renderedEl.scrollTop = 0;
    } else if (els && els.renderedHtml && view) {
      // 4T-002864 (Bündel 3E-000494): Titel und Vorkommen nach der Liste ohne
      // private Kommentare, wie die gerenderte Ansicht ihre Anker vergibt.
      const headings = getOutlineHeadings(paneIdx);
      const eintrag = headings.find((h) => h.fromLine === lineNumber);
      const text = eintrag ? eintrag.titel : extractHeadingText(view.state.doc, lineNumber);
      const slug =
        typeof api.slugifyHeading === 'function'
          ? api.slugifyHeading(text)
          : text.toLowerCase().replace(/\s+/g, '-');
      // R3-05 (4T-000186): markdown-it-anchor dedupliziert gleichnamige
      // Headings (slug, slug-1, slug-2 …). Zaehlen, das wievielte
      // Vorkommen dieses Slugs die Ziel-Zeile ist, und die tatsaechliche
      // DOM-id ansteuern — vorher landete der Klick immer beim ersten.
      let occurrence = 0;
      for (const h of headings) {
        if (h.fromLine >= lineNumber) break;
        const hText = h.titel;
        const hSlug =
          typeof api.slugifyHeading === 'function'
            ? api.slugifyHeading(hText)
            : hText.toLowerCase().replace(/\s+/g, '-');
        if (hSlug === slug) occurrence++;
      }
      const domId = occurrence === 0 ? slug : `${slug}-${occurrence}`;
      const anchor = els.renderedHtml.querySelector(`[id="${CSS.escape(domId)}"]`);
      if (anchor) rolleLeseZielInSicht(els, anchor, 'auto');
    }
  }
}

// 4T-002959: Der Klick klappt die Unterkapitel in der Liste zu oder auf. In
// «Bearbeiten», «Geteilt» und «Live» faltet er die Region im Editor passend
// dazu; in der Lese-Ansicht faltet er den verborgenen Quelltext nicht, sonst
// fände der Anwender nach dem Wechsel Text gefaltet, den er dort nie gefaltet hat.
export function toggleHeadingFoldFromOutline(paneIdx, lineNumber) {
  const els = getPaneEls(paneIdx);
  const entry =
    els && els.outlineTree
      ? els.outlineTree.querySelector(`.outline-entry[data-line="${lineNumber}"]`)
      : null;
  const set = zuklappSet(paneIdx, true);
  if (!entry || !set) return;
  const schluessel = entry.dataset.schluessel;
  const zu = !set.has(schluessel);
  if (zu) set.add(schluessel);
  else set.delete(schluessel);
  const view = paneEditors[paneIdx];
  if (view && !istLeseAnsicht(paneIdx)) {
    const gefaltet = isHeadingRegionFolded(view, lineNumber);
    if (zu && !gefaltet) foldHeadingRegion(view, lineNumber);
    else if (!zu && gefaltet) unfoldHeadingRegion(view, lineNumber);
  }
  refreshAllOutlineFoldIndicators(paneIdx);
}

export function bindOutlineEvents(paneIdx) {
  const els = getPaneEls(paneIdx);
  if (!els || !els.outlineTree) return;
  els.outlineTree.addEventListener('click', (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;
    const entry = target.closest('.outline-entry');
    if (!entry) return;
    const action = target.dataset.action;
    const lineNumber = parseInt(entry.dataset.line, 10);
    if (!Number.isFinite(lineNumber)) return;
    if (action === 'fold') {
      toggleHeadingFoldFromOutline(paneIdx, lineNumber);
    } else {
      jumpToHeading(paneIdx, lineNumber);
    }
  });
}

export function applyOutlineVisibility(paneIdx) {
  const els = getPaneEls(paneIdx);
  if (!els || !els.sidebarLeft) return;
  // 4T-000075: Outline ergibt im Empty-State keinen Sinn (keine Headings ohne
  // aktive Datei). Zwangsweise unsichtbar, persistierte Preference bleibt
  // unveraendert und greift wieder, sobald ein Tab offen ist.
  const outlineVisible = !isAllEmpty() && !!state.outline.visibleByPane[paneIdx];
  // 4T-002129: Wird das Panel eingeblendet, holt es den aktiven Eintrag wie
  // bisher ins Bild (Merker zurücksetzen, siehe applyOutlineActiveHighlight).
  if (outlineVisible && els.outlineSection && els.outlineSection.hidden) {
    gezeigterEintrag[paneIdx] = null;
  }
  if (els.outlineSection) els.outlineSection.hidden = !outlineVisible;
  applySidebarVisibility(paneIdx);
  if (outlineVisible) {
    renderOutline(paneIdx);
    computeOutlineActiveLine(paneIdx);
    applyOutlineActiveHighlight(paneIdx);
  }
  updateOutlineToggleButton();
}

export function updateOutlineToggleButton() {
  const btn = document.getElementById('btn-outline');
  if (!btn) return;
  const visible = !!state.outline.visibleByPane[state.activePaneIndex];
  btn.classList.toggle('active', visible);
  btn.setAttribute('aria-pressed', visible ? 'true' : 'false');
}

export async function toggleOutlinePanel(paneIdx) {
  if (paneIdx < 0 || paneIdx >= state.panes.length) return;
  const next = !state.outline.visibleByPane[paneIdx];
  state.outline.visibleByPane[paneIdx] = next;
  // 4T-000288: das Einblenden eines gruppierten Panels aktiviert dessen Reiter.
  if (next) await ensurePanelTabActive('outline', paneIdx);
  applyOutlineVisibility(paneIdx);
  await persistOutlineSettings();
  // Menue-Haken synchron halten (gilt fuer aktive Spalte).
  if (paneIdx === state.activePaneIndex && typeof reportMenuStateNow === 'function') {
    reportMenuStateNow();
  }
}

export async function persistOutlineSettings() {
  await persistSetting('outline.visibleColumn0', !!state.outline.visibleByPane[0]);
  await persistSetting('outline.visibleColumn1', !!state.outline.visibleByPane[1]);
  // 4T-000288: outline.width wird nicht mehr geschrieben — die Breite lebt
  // seitengetrennt in sidebar-layout.js (der Legacy-Key bleibt als
  // Migrations-Quelle unangetastet).
}

export async function loadOutlineSettings() {
  const v0 = await api.getSetting('outline.visibleColumn0');
  const v1 = await api.getSetting('outline.visibleColumn1');
  state.outline.visibleByPane[0] = !!v0;
  state.outline.visibleByPane[1] = !!v1;
}

// === 4T-000287 (Epic 3E-000051): Panel-Registrierung =============================
// Import-Seiteneffekt: getVisible spiegelt die effektive Sichtbarkeits-Logik
// aus applyOutlineVisibility inklusive Empty-State-Override (4T-000075).
registerSidebarPanel({
  id: 'outline',
  titleKey: 'outline.title',
  buttonId: 'btn-outline',
  sectionClass: 'sidebar-outline',
  getVisible: (paneIdx) => !isAllEmpty() && !!state.outline.visibleByPane[paneIdx],
  applyVisibility: applyOutlineVisibility,
  toggle: toggleOutlinePanel,
});
