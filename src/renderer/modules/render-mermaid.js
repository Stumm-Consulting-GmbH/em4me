// Render-Pane-Nachverarbeitung (Copy-Buttons, Mermaid-Lazy-Load, Wiki-Embeds, Tabellen-Sortierung) und Word-Count.
// 4T-000179 (Epic 3E-000039): aus renderer.js extrahiertes Modul (mechanischer
// Schnitt in Original-Reihenfolge; Verdrahtung ueber ESM-Live-Bindings).
'use strict';

import { refreshSearchIfVisible } from './search/search.js';

import { applyTranslations, intlLocale, t } from '../i18n.js';

import { enqueueMermaidRun, messBreite } from './live/live-mermaid-widget.js';
import { api } from './app/api.js';
// 4T-000293 (Epic 3E-000052): Mermaid ist eine schaltbare Render-Erweiterung —
// deaktiviert bleibt der ```mermaid-Block ein regulaerer Code-Block.
import { istBildOhneMasse, istFehlerSvg } from '../../shared/mermaid-fence.js';
import { isExtensionActive } from './extensions/extension-lifecycle.js';
import { activeTab, state } from './app/app-state.js';
// 4T-000324 (Epic 3E-000058): Aussen-Link-Warnung der Bereichs-Apps als Teil
// der Render-Nachverarbeitung.
import { markOutsideAreaLinks } from './area.js';
import { paneEditors } from './editor/editor.js';
// 4T-000790 (Epic 3E-000125): Anlagen-Embeds oeffnen ueber denselben Kanal wie
// verlinkte Anlagen und Bilder.
import { oeffneAnlage } from './views/link-navigation.js';
import { openInPane } from './tabs/tabs.js';
// 4T-000355 (Epic 3E-000065): Befüllung der perspective-query-Platzhalter mit der
// dynamischen Datei-Liste (Render-Pane und Reading über diese Pipeline).
import { applyFrontmatterQueriesIfPresent } from './query/frontmatter-query-view.js';
// 4T-002515 (Epic 3E-000402): Kacheln eines Dashboards zu Abfrage-Containern machen.
import { bereiteDashboardKachelnVor } from './dashboard/dashboard-view.js';
import { richteDashboardFilterEin } from './dashboard/dashboard-filter.js';
// 4T-000435 / 4T-001064: Journal-Blöcke (Navigation, Zeitleiste) aus dem Datei-Pfad befüllen.
import { applyJournalNavIfPresent } from './calendar/journal-nav-view.js';
import { applyJournalTimelineIfPresent } from './calendar/journal-timeline-view.js';
// 4T-000412 (Epic 3E-000078): Skript-Blöcke (perspective-script) — Sandbox-
// Ausführung bzw. Quelltext-Rückfall, analog zur Abfrage-Befüllung.
import {
  applyPerspectiveScriptsIfPresent,
  registriereTeilbaumSchritte,
} from './query/perspective-script-view.js';
// 4T-000365 (Epic 3E-000067): Block-Metadaten-Indikator als Render-Nachverarbeitung.
// 4T-001653 (Epic 3E-000287): Der Karten-Inhalt der Canvas ist ebenfalls ein
// erzeugter Teilbaum und bekommt denselben Schritt-Satz hereingereicht.
import { registriereCanvasTeilbaumSchritte } from './canvas/canvas-pane.js';
// 4T-001848 (Epic 3E-000110): Der Karten-Inhalt der Kanban-Tafel ist aus
// demselben Grund ein erzeugter Teilbaum und bekommt denselben Schritt-Satz.
import { registriereKanbanTeilbaumSchritte } from './kanban/kanban-pane.js';
// 4T-002160 (Epic 3E-000149): Die Folie der Praesentations-Ansicht ist aus
// demselben Grund ein erzeugter Teilbaum und bekommt denselben Schritt-Satz.
import { registrierePraesentationsTeilbaumSchritte } from './presentation/presentation-pane.js';
// 4T-001668 (Epic 3E-000287): Zugang und Klapp-Zustand des Canvas-Blocks
// (Entscheidung E8). Das Modul importiert selbst kein Renderer-Modul und
// bildet deshalb keinen Ordner-Zyklus.
import { applyCanvasBlocks } from './canvas/canvas-block-zustand.js';
// 4T-001792 (Epic 3E-000255): Zugang von der Datensatz-Zeile zu den
// Änderungsbelegen; das Modul bekommt seine Umgebung von app-init.js.
import { applyRecordRowAccess } from './database/datensatz-zeilen-zugang.js';
// 4T-002404: die Dateikopf-Zeile samt Markierung der Karteikarten-Befunde.
import { applyFrontmatterLine } from './frontmatter-line.js';
// 4T-001747 (Epic 3E-000289): Auffrischung der Verweis-Karten einer Flaeche.
// Dieselbe Richtung wie die beiden Importe darueber (modules -> modules/canvas);
// der Canvas-Ordner importiert nichts zurueck.
import { frischeVerweisKarten } from './canvas/canvas-verweis-anzeige.js';
import { applyBlockMetaIndicators, setzeInhalt, uebernimmAnker } from './block-meta-indicator.js';
// 4T-000418 (Epic 3E-000079): Lokalisierung der Perspective-Datatable-Texte
// mit Platzhaltern (Struktur-Fehler, Zeilen-Limit).
import { applyPerspectiveDatatablesIfPresent } from './query/perspective-datatable-view.js';
// 4T-000512 (Epic 3E-000092): Ereignis-Fence — Lokalisierung/Differenz-Spalte
// und Editor-Bindung (delegierte Listener, idempotent pro Container).
import { applyPerspectiveEventsIfPresent } from './events/events-view.js';
import { bindPerspectiveEventsEditor } from './events/events-editor.js';
import { applyPerspectiveEventsViewStates } from './events/events-view-state.js';
// 4T-000419 (Epic 3E-000079): Grid-Editor der Datatable (delegierte Listener,
// idempotent pro Container). 4T-000420: plus Wiederanwendung des Ansichts-
// Zustands (Sortierung/Filter) nach jedem Voll-Render.
import {
  bindPerspectiveDatatableEditor,
  applyPerspectiveDatatableViewStates,
} from './query/perspective-datatable-editor.js';
// 4T-002021 (Epic 3E-000192): Diagramm zu einer Datentabelle — Schritt der
// Befüllung; der Dokument-Text der Vollansicht ist der Puffer des geöffneten
// Dokuments der Spalte (Weg geteilt mit dem Grid-Editor).
import { applyPerspectiveChartsIfPresent, frischeDiagrammeAuf } from './charts/chart-view.js';
import { zielPfadListe, zielPruefer } from './charts/chart-targets.js';
import { dokumentTextEinerEinbettung } from './charts/chart-embedding.js';
import { activeTabOfPane, renderedPaneIndex } from './views/pane-lookup.js';
// 4T-002935 (Epic 3E-000454): Der Hinweis einer Einbettung, die ihr Ziel nicht
// zeigen kann, liegt in einem eigenen Modul.
import { renderBrokenEmbed } from './embed-hinweis.js';

// --- Mermaid (4T-000021) ------------------------------------------------------
// Mermaid wird per dynamischem import() lazy geladen (siehe scripts/
// build-mermaid.js fuer den separaten Bundle), sodass Dokumente ohne
// Mermaid-Bloecke den ~3MB-Bundle gar nicht erst holen. Das Post-Render-Hook
// applyMermaidIfPresent ersetzt jedes <pre><code class="language-mermaid">…
// </code></pre> durch ein <div class="mermaid-block"> mit dem gerenderten SVG.
// Bei Theme-Wechsel rendert rerenderAllMermaidBlocks alle Diagramme neu.
export let mermaidPromise = null;
export function loadMermaid() {
  if (mermaidPromise) return mermaidPromise;
  const url = new URL('./mermaid.bundle.js', import.meta.url).href;
  // R1-04 (4T-000174): bei Import-Fehler den Cache zuruecksetzen, sonst
  // bleibt das rejected Promise fuer die Session haengen und Mermaid ist
  // dauerhaft tot, obwohl ein erneuter Versuch klappen koennte.
  mermaidPromise = import(url).then(
    (mod) => mod.default || mod,
    (err) => {
      mermaidPromise = null;
      throw err;
    },
  );
  return mermaidPromise;
}

// Nur fuer Tests (4T-002323): eine Attrappe statt des Buendels, das der
// Test-Lauf ueber die Adresse des Moduls nicht laden kann.
export function setzeMermaidFuerTests(mermaid) {
  mermaidPromise = Promise.resolve(mermaid);
}

export let mermaidConfiguredTheme = null;
// 4T-000179: Setter fuer Modul-Grenzen (ESM-Imports sind read-only; der
// Theme-Wechsel-Handler im Init-Modul setzt hierueber zurueck).
export function resetMermaidConfiguredTheme() {
  mermaidConfiguredTheme = null;
}
export function currentMermaidTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'default';
}
// 4T-002323: Ein Theme von aussen, als Hell-Dunkel-Angabe (`light`/`dark`) —
// auf einer Folie die ihres Themes. Ohne gueltige Angabe null, dann gilt das
// Theme der Anwendung.
export function mermaidThemeAus(hellDunkel) {
  return { light: 'default', dark: 'dark' }[hellDunkel] || null;
}
export function ensureMermaidConfigured(mermaid, theme) {
  if (mermaidConfiguredTheme === theme) return;
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme });
  mermaidConfiguredTheme = theme;
}

// Modul-Level-Cache (svgString je Quelltext+Theme). Verhindert wiederholten
// Mermaid-Parse beim Live-Tippen im Edit-Modus.
// R1-09/R2-05 (4T-000180): Insertion-Order-Eviction (Muster vom
// liveBlockRenderCache) deckelt das Wachstum; die Quelltext-Laenge im
// Schluessel dient als Kollisions-Gegenpruefung zum 32-bit-Hash.
export const MERMAID_CACHE_MAX_SIZE = 100;
export const mermaidRenderCache = new Map();

export function mermaidCacheKey(theme, source) {
  return `${theme}:${source.length}:${mermaidHash(source)}`;
}

// 4T-002323: Jede eingesetzte Kopie eines Diagramms bekommt eigene Kennungen.
// Mermaid leitet alle Kennungen im Bild (Marker der Pfeilspitzen, Stil-Regeln)
// von der Kennung des <svg> ab; zwei gleiche Kopien in einem Dokument — die
// Lese-Ansicht und die Folie aus demselben Zwischenspeicher — teilen sie
// sonst, und `marker-end` der Folie zeigt auf den Marker der verborgenen
// Lese-Ansicht: Die Pfeilspitzen fehlen (am laufenden Programm gemessen).
let kopien = 0;
export function eigeneSvgKennungen(svgHtml) {
  const id = /^\s*<svg\b[^>]*?\sid="([^"]+)"/.exec(svgHtml);
  if (!id) return svgHtml;
  kopien += 1;
  return svgHtml.split(id[1]).join(`${id[1]}-k${kopien}`);
}

export function mermaidCacheSet(key, svgHtml) {
  // 4T-003239: Ein Bild ohne Maße bliebe sonst stehen, bis sich Quelltext oder
  // Theme ändern, und ginge in jede Ansicht und jede Ausgabe.
  if (istBildOhneMasse(svgHtml)) return;
  if (mermaidRenderCache.size >= MERMAID_CACHE_MAX_SIZE) {
    const oldest = mermaidRenderCache.keys().next().value;
    if (oldest !== undefined) mermaidRenderCache.delete(oldest);
  }
  mermaidRenderCache.set(key, svgHtml);
}
export function mermaidHash(str) {
  // FNV-1a 32-bit, kompakt und kollisionsarm fuer normale Diagramm-Groessen.
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}
// 4T-000046 (Epic 3E-000009): Sortierbare Perspective-Tabellen. Nach jedem renderMarkdown
// werden alle <table class="perspective-table sortable"> im Render-DOM mit Klick-
// Handlern auf den Header-Zellen versehen. Drei Zustaende zyklisch:
// neutral -> aufsteigend -> absteigend -> neutral (reset). Bei reset wird die
// urspruengliche Reihenfolge wiederhergestellt. Sort-Heuristik: numerisch
// wenn moeglich, sonst lexikographisch mit Locale (localeCompare, numeric
// option). Bei mehrzeiligen Zellen wird nach der ersten Zeile sortiert.
export const PERSPECTIVE_SORT_ICON_SVG = {
  neutral:
    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="7 15 12 20 17 15"/><polyline points="7 9 12 4 17 9"/></svg>',
  asc: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>',
  desc: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>',
};

export function enhancePerspectiveTableSorting(container) {
  if (!container) return;
  const tables = container.querySelectorAll('table.perspective-table.sortable');
  for (const table of tables) {
    setupPerspectiveTableSort(table);
  }
}

export function setupPerspectiveTableSort(table) {
  if (table.dataset.perspectiveSortReady === '1') return;
  const thead = table.querySelector(':scope > thead');
  if (!thead) return;
  const headerRow = thead.querySelector(':scope > tr');
  if (!headerRow) return;
  const headers = Array.from(headerRow.querySelectorAll(':scope > th'));
  const tbody = table.querySelector(':scope > tbody');
  if (!tbody || headers.length === 0) return;

  // Original-Reihenfolge sichern fuer Reset.
  const originalRows = Array.from(tbody.querySelectorAll(':scope > tr'));

  headers.forEach((th, colIdx) => {
    // Bestehenden Inhalt in einen Wrapper packen, damit das Icon getrennt
    // rechts daneben sitzt.
    const wrapper = document.createElement('span');
    wrapper.className = 'perspective-th-content';
    while (th.firstChild) wrapper.appendChild(th.firstChild);
    th.appendChild(wrapper);

    const icon = document.createElement('span');
    icon.className = 'perspective-sort-icon';
    icon.innerHTML = PERSPECTIVE_SORT_ICON_SVG.neutral;
    th.appendChild(icon);

    th.classList.add('perspective-th-sortable');
    th.dataset.perspectiveSortState = 'none';

    th.addEventListener('click', () => {
      const currentState = th.dataset.perspectiveSortState || 'none';
      const nextState = currentState === 'none' ? 'asc' : currentState === 'asc' ? 'desc' : 'none';

      // Alle anderen Header zuruecksetzen.
      headers.forEach((other) => {
        if (other !== th) {
          other.dataset.perspectiveSortState = 'none';
          const otherIcon = other.querySelector(':scope > .perspective-sort-icon');
          if (otherIcon) otherIcon.innerHTML = PERSPECTIVE_SORT_ICON_SVG.neutral;
        }
      });

      th.dataset.perspectiveSortState = nextState;
      // Dataset 'none' mappt auf das neutral-Icon (Konsistenz: CSS-Selektor
      // bleibt data-perspective-sort-state="none", Icon-Key ist 'neutral').
      icon.innerHTML = PERSPECTIVE_SORT_ICON_SVG[nextState === 'none' ? 'neutral' : nextState];

      if (nextState === 'none') {
        // Reset.
        originalRows.forEach((row) => tbody.appendChild(row));
      } else {
        const rows = Array.from(tbody.querySelectorAll(':scope > tr'));
        rows.sort((a, b) => compareScgSortCells(a.cells[colIdx], b.cells[colIdx]));
        if (nextState === 'desc') rows.reverse();
        rows.forEach((row) => tbody.appendChild(row));
      }
    });
  });

  table.dataset.perspectiveSortReady = '1';
}

export function compareScgSortCells(a, b) {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const aText = (a.textContent || '').split('\n')[0].trim();
  const bText = (b.textContent || '').split('\n')[0].trim();
  if (aText === bText) return 0;
  const aNum = Number(aText);
  const bNum = Number(bText);
  if (Number.isFinite(aNum) && Number.isFinite(bNum) && aText !== '' && bText !== '') {
    return aNum - bNum;
  }
  return aText.localeCompare(bText, undefined, { numeric: true, sensitivity: 'base' });
}

// 4T-000072: Word Count in Statusbar.
// Berechnet Woerter, Zeichen und Lesezeit fuer die aktive Datei bzw. fuer die
// aktive Editor-Selektion. Bereinigung: Frontmatter, Fenced-Code-Bloecke
// (auch ~~~), Inline-Code, Display-Math `$$...$$` und KaTeX-Inline `$...$`
// werden entfernt, weil Formel- und Code-Quelltext keine Lese-Woerter sind.
// Lesezeit: 200 Woerter pro Minute, mindestens 1 Minute solange Text vorhanden.
export function cleanForWordCount(text) {
  if (!text) return '';
  let cleaned = text;
  // 1. YAML-Frontmatter abschneiden (--- am Datei-Anfang bis --- oder ...).
  cleaned = cleaned.replace(/^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*\r?\n?/, '');
  // 2. Fenced-Code-Bloecke entfernen (schliesst Mermaid- und Highlight-Bloecke automatisch mit ein).
  cleaned = cleaned.replace(/```[\s\S]*?```/g, '');
  cleaned = cleaned.replace(/~~~[\s\S]*?~~~/g, '');
  // 3. Display-Math `$$...$$`.
  cleaned = cleaned.replace(/\$\$[\s\S]*?\$\$/g, '');
  // 4. Inline-Code `...`.
  cleaned = cleaned.replace(/`[^`\n]+`/g, '');
  // 5. KaTeX-Inline `$...$` (eine Zeile, nicht greedy, kein Escape-Handling).
  cleaned = cleaned.replace(/\$[^$\n]+?\$/g, '');
  return cleaned;
}

export function computeWordCountStats(text) {
  const cleaned = cleanForWordCount(text);
  const trimmed = cleaned.trim();
  const wordMatches = trimmed.length > 0 ? trimmed.match(/\S+/g) : null;
  const words = wordMatches ? wordMatches.length : 0;
  const charsWithSpaces = Array.from(cleaned).length;
  const charsWithoutSpaces = Array.from(cleaned.replace(/\s+/g, '')).length;
  const readingMinutes = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;
  const paragraphs =
    trimmed.length > 0
      ? trimmed.split(/\r?\n\s*\r?\n/).filter((p) => p.trim().length > 0).length
      : 0;
  // Ein Satz endet an jeder Folge von `.`, `!` oder `?`, vor der mindestens
  // ein anderes Zeichen steht. Das Muster prüft je Startstelle nur ein Zeichen
  // und die Satzzeichen-Folge und bleibt damit linear; die frühere Form
  // `/[^.!?]+[.!?]+/g` lieferte dieselbe Zahl, rechnete aber in Text ohne
  // Satzzeichen quadratisch und legte beim Öffnen großer Dokumente die
  // Anzeige lahm (4T-003101).
  const sentenceMatches = trimmed.length > 0 ? trimmed.match(/[^.!?][.!?]+/g) : null;
  const sentences = sentenceMatches ? sentenceMatches.length : words > 0 ? 1 : 0;
  const headings = { h1: 0, h2: 0, h3: 0, h4: 0, h5: 0, h6: 0, total: 0 };
  const headingRegex = /^(#{1,6})\s/gm;
  let m;
  while ((m = headingRegex.exec(cleaned)) !== null) {
    const level = m[1].length;
    headings['h' + level]++;
    headings.total++;
  }
  return {
    words,
    charsWithSpaces,
    charsWithoutSpaces,
    readingMinutes,
    paragraphs,
    sentences,
    headings,
  };
}

export function formatWordCountNumber(n) {
  // 4T-001594: BCP-47-Form statt Kennung — `custom:<code>` wirft in
  // Intl.NumberFormat und liesse die Zahl unformatiert im catch stehen.
  const lang = intlLocale() || 'de';
  try {
    return new Intl.NumberFormat(lang).format(n);
  } catch (_) {
    return String(n);
  }
}

export let wordCountTimer = null;
export const wordCountState = { fileStats: null, selectionStats: null };
// R2-10 (4T-000180): merkt sich, fuer welchen tab.content-String die
// fileStats berechnet wurden. Bei reiner Cursor-/Selektionsbewegung ist
// die Referenz identisch (O(1)-Vergleich) und nur die Selektions-Stats
// werden neu berechnet; beim Tippen ersetzt der UpdateListener
// tab.content durch eine neue String-Instanz.
let wordCountStatsForContent = null;

export function scheduleWordCountUpdate() {
  if (wordCountTimer) clearTimeout(wordCountTimer);
  wordCountTimer = setTimeout(() => {
    wordCountTimer = null;
    updateWordCountStatusbar();
  }, 150);
}

export function updateWordCountStatusbar() {
  const el = document.getElementById('statusbar-wordcount');
  if (!el) return;
  const tab = activeTab();
  // 4T-000277: System-Seiten (Einstellungen) haben keinen Dokument-Inhalt —
  // ein "0 Woerter"-Zaehler waere irrefuehrend, Anzeige ausblenden.
  // 4T-000294: deaktivierte Wort-Statistik-Erweiterung blendet ebenso aus
  // (der Guard sitzt hier, weil jeder Update-Pfad el.hidden neu setzt).
  if (!tab || tab.systemPage || !isExtensionActive('word-count')) {
    el.hidden = true;
    wordCountState.fileStats = null;
    wordCountState.selectionStats = null;
    return;
  }
  el.hidden = false;

  // Selektions-Erkennung: nur wenn der Editor der aktiven Pane existiert
  // und from !== to. Bei reinem Rendered-Mode kann es Selektion im Editor
  // geben (Editor existiert weiter), die wir trotzdem zeigen.
  const pIdx = state.activePaneIndex;
  const view = paneEditors[pIdx];
  let selectionStats = null;
  if (view) {
    const sel = view.state.selection.main;
    if (sel.from !== sel.to) {
      const selText = view.state.doc.sliceString(sel.from, sel.to);
      selectionStats = computeWordCountStats(selText);
    }
  }
  // R2-10 (4T-000180): Vollberechnung nur bei geaendertem Datei-Inhalt.
  const content = tab.content || '';
  let fileStats = wordCountState.fileStats;
  if (!fileStats || wordCountStatsForContent !== content) {
    fileStats = computeWordCountStats(content);
    wordCountStatsForContent = content;
  }
  wordCountState.fileStats = fileStats;
  wordCountState.selectionStats = selectionStats;

  const labelEl = el.querySelector('.statusbar-wordcount-label');
  if (!labelEl) return;
  if (selectionStats) {
    labelEl.textContent = t('statusbar.wordCount.selection')
      .replace('{words}', formatWordCountNumber(selectionStats.words))
      .replace('{chars}', formatWordCountNumber(selectionStats.charsWithSpaces));
  } else {
    labelEl.textContent = t('statusbar.wordCount.short')
      .replace('{words}', formatWordCountNumber(fileStats.words))
      .replace('{chars}', formatWordCountNumber(fileStats.charsWithSpaces))
      .replace('{minutes}', String(fileStats.readingMinutes))
      .replace('{minutesUnit}', t('statusbar.wordCount.minutesShort'));
  }
}

export function openWordCountDialog() {
  const tab = activeTab();
  if (!tab) return;
  // Aktuelle Werte neu berechnen, damit der Dialog nichts veraltetes zeigt.
  updateWordCountStatusbar();
  const stats = wordCountState.selectionStats || wordCountState.fileStats;
  if (!stats) return;
  const tbody = document.getElementById('wordcount-table-body');
  if (!tbody) return;
  const minUnit = t('statusbar.wordCount.minutesShort');
  const rows = [
    ['wordCount.dialog.words', formatWordCountNumber(stats.words)],
    ['wordCount.dialog.charsWithSpaces', formatWordCountNumber(stats.charsWithSpaces)],
    ['wordCount.dialog.charsWithoutSpaces', formatWordCountNumber(stats.charsWithoutSpaces)],
    [
      'wordCount.dialog.readingTime',
      stats.readingMinutes > 0 ? `${stats.readingMinutes} ${minUnit}` : '—',
    ],
    ['wordCount.dialog.paragraphs', formatWordCountNumber(stats.paragraphs)],
    ['wordCount.dialog.sentences', formatWordCountNumber(stats.sentences)],
    ['wordCount.dialog.headings', formatWordCountNumber(stats.headings.total)],
    [
      'wordCount.dialog.headingsByLevel',
      t('wordCount.dialog.headingsByLevelValue')
        .replace('{h1}', String(stats.headings.h1))
        .replace('{h2}', String(stats.headings.h2))
        .replace('{h3}', String(stats.headings.h3))
        .replace('{h4}', String(stats.headings.h4))
        .replace('{h5}', String(stats.headings.h5))
        .replace('{h6}', String(stats.headings.h6)),
    ],
  ];
  tbody.innerHTML = '';
  for (const [labelKey, value] of rows) {
    const tr = document.createElement('tr');
    const tdLabel = document.createElement('td');
    tdLabel.className = 'wordcount-label';
    tdLabel.setAttribute('data-i18n', labelKey);
    tdLabel.textContent = t(labelKey);
    const tdValue = document.createElement('td');
    tdValue.className = 'wordcount-value';
    tdValue.textContent = value;
    tr.appendChild(tdLabel);
    tr.appendChild(tdValue);
    tbody.appendChild(tr);
  }
  const modal = document.getElementById('wordcount-modal');
  if (modal) {
    modal.hidden = false;
    const btn = document.getElementById('btn-wordcount-close');
    if (btn) btn.focus();
  }
}

export function closeWordCountDialog() {
  const modal = document.getElementById('wordcount-modal');
  if (modal) modal.hidden = true;
}

// 4T-000071: Code-Block Copy-Button. Wickelt jeden <pre>-Block im Render-Pane
// in einen <div class="code-block-wrapper"> und setzt einen Button rechts oben,
// der den Code-Inhalt in die Zwischenablage kopiert. Mermaid-Bloecke werden
// uebersprungen, weil applyMermaidIfPresent das <pre> spaeter zu einem SVG
// umwandelt. Wirkt fuer Fenced-Code-Bloecke ohne Sprache, mit Sprach-Tag
// (highlight.js), fuer perspective-table-Quelltexte und fuer Code-Bloecke innerhalb
// von Wiki-Embeds (rekursiv, weil der Hook an allen Render-Stellen laeuft).
// Button-Labels werden ueber data-i18n-Spans aufgeloest, was den Sprachwechsel
// zur Laufzeit automatisch mitnimmt (applyTranslations laeuft danach).
export const CODE_COPY_ICON_CLIPBOARD =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>';
export const CODE_COPY_ICON_CHECK =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

export function applyCodeCopyButtons(container) {
  if (!container) return;
  // 4T-000294: Code-Copy-Button ist eine schaltbare Werkzeug-Erweiterung.
  if (!isExtensionActive('code-copy')) return;
  const preEls = container.querySelectorAll('pre');
  for (const pre of preEls) {
    // Idempotenz: schon gewrapt.
    if (pre.parentElement && pre.parentElement.classList.contains('code-block-wrapper')) continue;
    // 4T-000282: das Klartext-YAML der Frontmatter-Zeile ist reine Anzeige
    // mit eigener Aufklapp-Mechanik — kein Copy-Button-Wrapper.
    if (pre.classList.contains('frontmatter-yaml')) continue;
    // Mermaid uebernimmt der Mermaid-Renderer und ersetzt das <pre> durch
    // ein SVG. 4T-000293: nur bei aktiver Mermaid-Erweiterung — deaktiviert
    // bleibt der Block ein Code-Block und bekommt regulaer den Copy-Button.
    const codeEl = pre.querySelector(':scope > code');
    if (codeEl && codeEl.classList.contains('language-mermaid') && isExtensionActive('mermaid')) {
      continue;
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'code-block-wrapper';
    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.appendChild(pre);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'code-copy-button';
    button.innerHTML =
      `<span class="code-copy-icon code-copy-icon-default" aria-hidden="true">${CODE_COPY_ICON_CLIPBOARD}</span>` +
      `<span class="code-copy-icon code-copy-icon-done" aria-hidden="true">${CODE_COPY_ICON_CHECK}</span>` +
      `<span class="code-copy-label code-copy-label-default" data-i18n="codeBlock.copy.button"></span>` +
      `<span class="code-copy-label code-copy-label-done" data-i18n="codeBlock.copy.copied"></span>`;
    button.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const code = codeEl ? codeEl.textContent : pre.textContent;
      try {
        await navigator.clipboard.writeText(code || '');
        button.classList.add('is-copied');
        setTimeout(() => button.classList.remove('is-copied'), 1500);
      } catch (err) {
        console.warn('[4T-000071] Code-Copy fehlgeschlagen', err);
      }
    });
    wrapper.appendChild(button);
  }
}

// 4T-002323: `theme` ist eine Hell-Dunkel-Angabe von aussen (die Folie);
// der Block merkt sie sich, damit ein Theme-Wechsel der Anwendung ihn nicht
// umfaerbt (rerenderAllMermaidBlocks).
export async function applyMermaidIfPresent(container, { theme: hellDunkel } = {}) {
  if (!container) return;
  // 4T-000293: deaktivierte Mermaid-Erweiterung — Bloecke bleiben Code.
  if (!isExtensionActive('mermaid')) return;
  const codeBlocks = container.querySelectorAll('pre > code.language-mermaid');
  if (codeBlocks.length === 0) return;
  let mermaid;
  try {
    mermaid = await loadMermaid();
  } catch (err) {
    console.warn('Mermaid konnte nicht geladen werden:', err);
    return;
  }
  const fest = mermaidThemeAus(hellDunkel);
  const theme = fest || currentMermaidTheme();

  // Mermaid v11: <pre><code class="language-mermaid"> wird zunaechst durch
  // unseren Wrapper-Container ersetzt, der entweder den Cache-Treffer enthaelt
  // oder einen <div class="mermaid"> mit dem Quelltext als Platzhalter.
  // Gezeichnet wird in der Mess-Flaeche (zeichneInMessFlaeche), nie im Block.
  const pending = [];
  for (const codeEl of codeBlocks) {
    const source = codeEl.textContent;
    const preEl = codeEl.parentElement;
    if (!preEl) continue;
    const block = document.createElement('div');
    block.className = 'mermaid-block';
    block.dataset.source = source;
    if (fest) block.dataset.mermaidTheme = fest;
    // 4T-002048: Kennung einer Anker-Zeile darunter und Eigenschaften-Zeichen.
    uebernimmAnker(preEl, block);
    const cacheKey = mermaidCacheKey(theme, source);
    const cached = mermaidRenderCache.get(cacheKey);
    if (cached) {
      setzeInhalt(block, eigeneSvgKennungen(cached));
      preEl.replaceWith(block);
      continue;
    }
    const inner = document.createElement('div');
    inner.className = 'mermaid';
    inner.textContent = source;
    block.appendChild(inner);
    preEl.replaceWith(block);
    pending.push({ block, source, cacheKey, theme });
  }
  await zeichneOffeneBloecke(mermaid, pending, 'mermaid.run() schlug fehl:');
}

// R1-03/R2-04 (4T-000174): ueber die gemeinsame Queue serialisieren. Auch
// die Nachbearbeitung (Cache-Fuellung, Leftover-Cleanup) laeuft im
// Queue-Glied, damit kein paralleler Lauf die Arbeits-DOM-Knoten
// wegraeumt oder defekte SVGs in den Cache hebt.
// 4T-002323: Anzeige und Theme-Wechsel teilen diese Strecke. Konfiguriert wird
// erst im Queue-Glied: Folie und Lese-Ansicht koennen verschiedene Themes
// haben, und eine Konfiguration vor dem Einreihen gaelte beim Lauf nicht mehr,
// wenn dazwischen ein anderer Aufruf konfiguriert hat.
// 4T-003239: Der Block bekommt nur das fertige Bild. Ob er beim Zeichnen
// sichtbar ist, spielt damit keine Rolle mehr; der Speicher wird im Glied
// erneut gefragt, weil ein Glied davor dasselbe Bild gezeichnet haben kann.
async function zeichneOffeneBloecke(mermaid, pending, warnung) {
  if (pending.length === 0) return;
  const setzeBild = (block, svgHtml) => {
    setzeInhalt(block, eigeneSvgKennungen(svgHtml));
    block.classList.remove('mermaid-error');
  };
  await enqueueMermaidRun(async () => {
    const offen = pending.filter((item) => {
      const cached = mermaidRenderCache.get(item.cacheKey);
      if (cached) setzeBild(item.block, cached);
      return !cached;
    });
    const beiBild = (item, svgHtml) => {
      // Bomb-SVG durch die eigene Fehlerdarstellung ersetzen.
      if (istFehlerSvg(svgHtml)) {
        renderMermaidErrorBlock(item.block, item.source, t('mermaid.syntaxError'));
        return;
      }
      setzeBild(item.block, svgHtml);
      mermaidCacheSet(item.cacheKey, svgHtml);
    };
    await zeichneInMessFlaeche(mermaid, offen, { beiBild, warnung });
  });
}

export function renderMermaidErrorBlock(block, source, message) {
  block.classList.add('mermaid-error');
  setzeInhalt(block, '');
  const pre = document.createElement('pre');
  pre.className = 'mermaid-error-source';
  pre.textContent = source;
  const msg = document.createElement('div');
  msg.className = 'mermaid-error-msg';
  msg.textContent = message;
  block.appendChild(pre);
  block.appendChild(msg);
}

// Mermaid haengt bei (Render-)Fehlern temporaere DOM-Knoten an document.body
// an (id-Praefix "dmermaid-") und raeumt sie nicht zuverlaessig auf. Damit
// landen sichtbare "Syntax error in text"-Bomb-SVGs ausserhalb unseres
// Render-Pane. Wir saeubern den Body deshalb nach jedem Mermaid-Aufruf.
export function cleanupMermaidLeftovers() {
  for (const el of Array.from(document.body.children)) {
    if (!(el instanceof HTMLElement)) continue;
    const id = el.id || '';
    if (id.startsWith('dmermaid-')) {
      el.remove();
    }
  }
}

// 4T-000055 (Epic 3E-000011): Wiki-Embeds expandieren.
// Scannt den Container nach <span class="wiki-embed-*">-Platzhaltern aus
// dem markdown-it-Renderer und baut das echte DOM-Element pro Embed-Typ:
//   pdf  -> <embed type="application/pdf" src="file://...">
//   md   -> Header (Datei-Name als Klick-Link) plus rekursiver Render
//   other -> Klick-Link mit Datei-Pfad
// Bilder werden bereits im preload direkt als <img> ausgegeben (mit
// data-URI dank resolveImagesForBase) und brauchen hier keine Expansion.
// Recursion-Limit fuer Markdown-Embeds: 2 Ebenen tief; tiefer kommt ein
// dezenter Hinweis-Block.
export const WIKI_EMBED_MAX_DEPTH = 2;

// 4T-001487 (Epic 3E-000199): Idle-Barriere der Einbettungen — die sechste
// der Druck-Vorbereitung, neben Mermaid, Frontmatter-Abfragen,
// Journal-Navigation, Journal-Timeline und Skript-Bloecken.
//
// **Anlass, am laufenden Programm gemessen:** Mit verzoegerter Aufloesung
// druckte der PDF-Export weder das eingebettete Bild noch den Text einer
// Markdown-Einbettung — er raster den leeren Platzhalter. Fuer Bilder ist das
// eine Folge von 4T-001486 (sie waren vorher synchron); fuer Markdown-
// Einbettungen ist es ein Bestands-Fehler, der seit ihrer Einfuehrung besteht.
//
// Gezaehlt werden die LAUFENDEN Aufrufe von applyWikiEmbedsIfPresent.
// Verschachtelte Einbettungen (WIKI_EMBED_MAX_DEPTH) zaehlen mit, weil sie
// durch dieselbe Funktion gehen; der Live-Modus ebenso, obwohl er sie ohne
// await startet.
let laufendeEmbedAufloesungen = 0;
const embedIdleWarter = [];
// Zeit-Grenze wie bei den Geschwister-Barrieren: Ein haengendes Ziel darf die
// Ausgabe verzoegern, aber nicht verhindern.
export const EMBED_IDLE_TIMEOUT_MS = 5000;

function embedLaufBeginnt() {
  laufendeEmbedAufloesungen += 1;
}

function embedLaufEndet() {
  laufendeEmbedAufloesungen = Math.max(0, laufendeEmbedAufloesungen - 1);
  if (laufendeEmbedAufloesungen === 0) {
    while (embedIdleWarter.length > 0) embedIdleWarter.shift()();
  }
}

// Nur fuer Tests und Diagnose.
export function laufendeEmbedAufloesungenCount() {
  return laufendeEmbedAufloesungen;
}

export function waitForWikiEmbedsIdle(timeoutMs = EMBED_IDLE_TIMEOUT_MS) {
  if (laufendeEmbedAufloesungen === 0) return Promise.resolve();
  return new Promise((resolve) => {
    let erledigt = false;
    const fertig = () => {
      if (erledigt) return;
      erledigt = true;
      resolve();
    };
    embedIdleWarter.push(fertig);
    setTimeout(fertig, timeoutMs);
  });
}

export async function applyWikiEmbedsIfPresent(container, basePath, depth = 0) {
  if (!container || !basePath) return;
  embedLaufBeginnt();
  try {
    await applyWikiEmbedsInner(container, basePath, depth);
  } finally {
    embedLaufEndet();
  }
}

async function applyWikiEmbedsInner(container, basePath, depth) {
  // 'wiki-embed-processed' markiert bereits verarbeitete Platzhalter,
  // damit ein erneuter Aufruf nicht doppelt expandiert (z.B. nach Re-
  // Render im selben Pane).
  //
  // 4T-001486 (Epic 3E-000199): Bild-Embeds sind NICHT mehr ausgenommen. Sie
  // kamen bis dahin fertig als <img> aus dem Preload und wurden hier
  // uebersprungen; seit dem Wechsel auf den Platzhalter-Weg laufen sie durch
  // dieselbe Strecke wie jede andere Art. Ein <img> im Portable-Zweig traegt
  // die Klasse zwar weiterhin, wird dort aber nie postprocessed.
  const embeds = container.querySelectorAll('.wiki-embed:not(.wiki-embed-processed)');
  if (embeds.length === 0) return;
  for (const span of embeds) {
    // Das <img> des Portable-Zweigs ist kein Platzhalter und hat keine
    // data-embed-Angaben; es bleibt unangetastet.
    if (span.tagName === 'IMG') continue;
    span.classList.add('wiki-embed-processed');
    const kind = span.dataset.embedKind || 'other';
    const embedPath = span.dataset.embedPath || '';
    const anchor = span.dataset.embedAnchor || '';
    const widthAttr = span.dataset.embedWidth || '';
    if (kind === 'image') {
      await renderImageEmbed(span, basePath, embedPath, widthAttr);
    } else if (kind === 'pdf') {
      await renderPdfEmbed(span, basePath, embedPath, widthAttr);
    } else if (kind === 'md') {
      await renderMarkdownEmbed(span, basePath, embedPath, anchor, depth);
    } else {
      await renderOtherEmbed(span, basePath, embedPath);
    }
  }
}

// 4T-000948 (Befund E-01): Einbettungen einer bestimmten Ziel-Datei erneut
// aufloesen, ohne das ganze Dokument neu zu zeichnen. Gebraucht wird das,
// wenn sich der GESCHRIEBENE Stand der eingebetteten Datei geaendert hat:
// Text und Pfad der Huelle bleiben dabei gleich, also greift weder der
// Render-Zwischenspeicher der Spalte noch die eq()-Pruefung des
// Live-Widgets, und beide behielten ihr altes DOM.
//
// Der gezielte Weg ist bewusst derselbe fuer beide Anzeige-Modi: Gerenderte
// Ansicht und Live-Modus bauen dieselben Embed-Knoten, nur an verschiedenen
// Stellen im DOM. Ein Voll-Render der Spalte traefe den Live-Modus gar nicht
// und kostete in der gerenderten Ansicht bei jedem Tipp-Takt den vollen
// Aufbau samt Scroll-Wiederherstellung.
//
// Erkennungs-Merkmal ist 'data-embed-base' am Embed-Koerper; es traegt den
// aufgeloesten Ziel-Pfad. Ueber die uebergeordneten Embed-Koerper ergeben
// sich Basis-Pfad und Tiefe der Verschachtelung, die renderMarkdownEmbed
// braucht.
//
// 4T-002023 (Epic 3E-000192): Derselbe Weg frischt die Diagramme desselben
// Ziels auf (frischeDiagrammeAuf), damit Einbettung und Diagramm einander
// gleich folgen; der Pfad-Vergleich ist beider (Trenner, Schreibweise). Ohne
// Ziel-Pfad (null) sind die fehlenden Ziele gemeint: Gebrochene Einbettungen
// tragen kein 'data-embed-base' und werden neu aufgeloest, sobald das
// Verzeichnis bereit ist oder eine Datei angelegt wurde.
// Ein Ziel ist ein Pfad oder eine Menge von Pfaden (eine Invalidierungs-Meldung
// nennt viele); die Spalte wird dann einmal durchlaufen, nicht je Pfad.
export async function refreshEmbedsOfTarget(wurzel, zielPfad, dokumentPfad) {
  const fehlende = zielPfad === null;
  const pfade = fehlende ? [] : zielPfadListe(zielPfad);
  if (!wurzel || (!fehlende && pfade.length === 0)) return 0;
  const trifft = zielPruefer(pfade);
  const treffer = [];
  const auswahl = fehlende
    ? '.wiki-embed-broken[data-embed-kind="md"]'
    : '.wiki-embed-md-body[data-embed-base]';
  for (const el of wurzel.querySelectorAll(auswahl)) {
    if (!fehlende && !trifft(el.dataset.embedBase)) continue;
    const span = fehlende ? el : el.closest('.wiki-embed');
    if (span) treffer.push(span);
  }
  for (const span of treffer) {
    // Umschliessende Embed-Koerper von innen nach aussen: ihre Zahl ist die
    // Tiefe, der aeusserste von ihnen liefert den Basis-Pfad. Ohne solchen
    // Vorfahren sitzt die Einbettung unmittelbar im Dokument.
    const eltern = [];
    for (let p = span.parentElement; p; p = p.parentElement) {
      if (p.classList && p.classList.contains('wiki-embed-md-body')) eltern.push(p);
    }
    const basis = eltern.length > 0 ? eltern[0].dataset.embedBase || '' : dokumentPfad || '';
    if (!basis) continue;
    await renderMarkdownEmbed(
      span,
      basis,
      span.dataset.embedPath || '',
      span.dataset.embedAnchor || '',
      eltern.length,
    );
  }
  // 4T-001747 (Epic 3E-000289): Die Verweis-Karten der Canvas-Flaeche gehoeren
  // dazu. Gemessen am Bestand: Die Schleife darueber sucht ueber jedem
  // Embed-Koerper die Huelle '.wiki-embed' und findet an einer Karte keine —
  // die Karte IST die Huelle. Die Karte bekommt deshalb ihren eigenen
  // Auffrisch-Weg im Canvas-Ordner, wo auch ihr Abruf-Rueckruf liegt; hier
  // steht nur der Anstoss. Die Zaehlung nimmt beide Arten zusammen, weil der
  // Aufrufer wissen will, wie viele Einbettungen der Datei aufgefrischt wurden.
  let karten = 0;
  for (const pfad of pfade) karten += await frischeVerweisKarten(wurzel, pfad);
  return treffer.length + karten + (await frischeDiagrammeAuf(wurzel, fehlende ? null : pfade));
}

// R2-07 (4T-000174): file:///-URL aus einem Windows-Pfad bauen. '#', '?', '%'
// und Leerzeichen im Dateinamen wuerden die URL sonst zerlegen; das
// Laufwerks-':' und die Slashes bleiben unangetastet.
export function fileUrlFor(absolutePath) {
  return (
    'file:///' +
    absolutePath
      .replace(/\\/g, '/')
      .replace(/%/g, '%25')
      .replace(/#/g, '%23')
      .replace(/\?/g, '%3F')
      .replace(/ /g, '%20')
  );
}

// 4T-001486 (Epic 3E-000199): Bild-Einbettung ueber den Platzhalter-Weg.
//
// Bis dahin gab das Wiki-Plugin Bild-Ziele unmittelbar als <img> mit dem rohen
// Pfad aus; aufgeloest wurden sie synchron im Preload — EINE Stufe, ohne
// Unterseiten-Schreibweise und ohne Namens-Suche. Jetzt gehen sie denselben
// dreistufigen Weg wie jede andere Art.
//
// Der Inhalt kommt als Daten-Adresse und nicht als file://-Pfad: Die
// Inhalts-Sicherheits-Regel des Anzeige-Fensters lässt Bilder seit 4T-002068
// allein als Daten-Adresse zu (`img-src data:`) und weist eine Datei-Adresse
// ab. Der PDF-Zweig darunter kommt mit file:// aus, weil ein <embed> nicht
// unter die Bild-Angabe fällt, sondern unter `default-src`.
export async function renderImageEmbed(span, basePath, embedPath, widthAttr) {
  let result;
  try {
    result = await api.readEmbedImage(basePath, embedPath);
  } catch (err) {
    result = { ok: false, error: err && err.message ? err.message : String(err) };
  }
  if (!result || !result.ok || !result.dataUrl) {
    renderBrokenEmbed(span, embedPath, result && result.error, result && result.kandidaten);
    return;
  }
  span.innerHTML = '';
  const img = document.createElement('img');
  img.className = 'wiki-embed-image';
  img.alt = '';
  // 4T-000790 (Epic 3E-000125): Original-Quelle erhalten — nach der Ersetzung
  // steht in src eine Daten-Adresse, aus der sich kein Pfad mehr ableiten
  // laesst; der Klick-Pfad braucht ihn, um die Anlage zu oeffnen. Hier ist es
  // der AUFGELOESTE Pfad und nicht der geschriebene: Nach der Namens-Suche
  // sind beide verschieden, und gemeint ist die gefundene Datei.
  img.dataset.srcOriginal = result.path || embedPath;
  if (widthAttr) img.style.maxWidth = `${widthAttr}px`;
  img.src = result.dataUrl;
  span.appendChild(img);
}

export async function renderPdfEmbed(span, basePath, embedPath, widthAttr) {
  let resolved;
  let grund = null;
  let kandidaten = null;
  try {
    // 4T-001486 (Epic 3E-000199): derselbe dreistufige Weg mit Containment wie
    // bei den uebrigen Arten. Vorher lief das ueber api.resolveLink — nichts
    // als path.resolve, ohne Grenze; ein '![[../../datei.pdf]]' lud damit eine
    // Datei ausserhalb des Bereichs in den Viewer.
    const r = await api.resolveEmbedTarget(basePath, embedPath, 'pdf');
    resolved = r && r.ok ? r.path : null;
    grund = r && !r.ok ? r.error : null;
    kandidaten = r && !r.ok ? r.kandidaten : null;
  } catch {
    resolved = null;
  }
  if (!resolved) {
    renderBrokenEmbed(span, embedPath, grund, kandidaten);
    return;
  }
  // W-18 (4T-000309): fileExists kapseln (Muster renderOtherEmbed R2-18); eine
  // Rejection lief sonst als unbehandelte Promise-Rejection, der Embed blieb
  // ohne Broken-Darstellung stehen.
  let exists = false;
  try {
    exists = await api.fileExists(resolved);
  } catch {
    // bei Fehler bleibt exists = false (Broken-Darstellung folgt).
  }
  if (!exists) {
    renderBrokenEmbed(span, embedPath, null);
    return;
  }
  span.innerHTML = '';
  const widthCss = widthAttr ? `${widthAttr}px` : '100%';
  const obj = document.createElement('embed');
  obj.type = 'application/pdf';
  // file://-URL mit Path-Conversion fuer Windows (R2-07: Sonderzeichen-fest).
  obj.src = fileUrlFor(resolved);
  obj.style.width = widthCss;
  obj.style.height = '600px';
  obj.style.border = '1px solid var(--border)';
  obj.style.borderRadius = '4px';
  span.appendChild(obj);
}

export async function renderMarkdownEmbed(span, basePath, embedPath, anchor, depth) {
  if (depth >= WIKI_EMBED_MAX_DEPTH) {
    span.classList.add('wiki-embed-depth-exceeded');
    span.textContent = t('embed.depthExceeded') + ': ' + embedPath;
    return;
  }
  let result;
  try {
    result = await api.readEmbedFile(basePath, embedPath, anchor || null);
  } catch (err) {
    result = { ok: false, error: err && err.message ? err.message : String(err) };
  }
  if (!result || !result.ok) {
    renderBrokenEmbed(span, embedPath, result && result.error, result && result.kandidaten);
    return;
  }
  // 4T-002021: Ein Diagramm in einem eingebetteten Ausschnitt nennt seine
  // Tabelle im ganzen Dokument; derselbe Kanal liefert es ohne Anker, Puffer
  // vor Platte. Gelesen wird nur, wenn der Ausschnitt ein Diagramm trägt.
  const dokumentText = await dokumentTextEinerEinbettung(
    () => api.readEmbedFile(basePath, embedPath, null),
    result.content || '',
    anchor,
  );
  // 4T-002023: Eine vorher gebrochene Einbettung ist es nach dem Auffrischen nicht mehr.
  span.classList.remove('wiki-embed-broken');
  span.innerHTML = '';
  const header = document.createElement('div');
  header.className = 'wiki-embed-md-header';
  const link = document.createElement('a');
  link.className = 'wiki-embed-md-header-link';
  link.href = '#';
  link.textContent = result.displayPath || embedPath;
  link.addEventListener('click', (e) => {
    e.preventDefault();
    // R2-16 (4T-000183): sonst laeuft der Klick zusaetzlich durch den
    // delegierten handleRenderedClick/activateLink-Pfad (redundante
    // IPC-Roundtrips); Muster vom Copy-Button.
    e.stopPropagation();
    // Datei in der aktuellen Pane oeffnen. 4T-000631 (Epic 3E-000102): der
    // Embed-Kopf-Link liegt im Dokument-Inhalt — Gruppe erben.
    openInPane(state.activePaneIndex, [result.path], { inheritGroup: true });
  });
  header.appendChild(link);
  if (anchor) {
    const anchorTag = document.createElement('span');
    anchorTag.className = 'wiki-embed-md-anchor';
    anchorTag.textContent = '#' + anchor;
    header.appendChild(anchorTag);
  }
  span.appendChild(header);
  const body = document.createElement('div');
  body.className = 'wiki-embed-md-body markdown-body';
  // R2-02 (4T-000174): Resolve-Basis fuer Links IM Embed ist die Embed-Datei,
  // nicht der Pane-Tab. handleRenderedClick liest das Attribut per closest().
  body.dataset.embedBase = result.path || '';
  // 4T-000282: Embeds zeigen nur den Inhalt — die Frontmatter-Zeile der
  // eingebetteten Datei bleibt unterdrueckt (wie der fruehere Voll-Strip).
  body.innerHTML = api.renderMarkdown(result.content || '', result.path, {
    frontmatterBlock: false,
  });
  span.appendChild(body);
  // 4T-001130: Der Schritt-Satz des erzeugten Teilbaums, mit dem Pfad der
  // EINGEBETTETEN Datei als Bezug — die Abfragen und Journal-Bloecke des
  // eingebetteten Dokuments beziehen sich auf dessen Ort, nicht auf den des
  // offenen Reiters. Zuvor liefen hier fuenf der neunzehn Schritte von Hand
  // nachgezogen; jeder spaeter hinzugekommene Schritt fehlte damit still.
  applyTeilbaumSchritte(body, result.path, { dokumentText });
  // Die Einbettungen bleiben hier, weil dieser Aufrufer den Tiefenzaehler
  // fuehrt: Der eingebettete Inhalt zaehlt eine Ebene hoeher (Grenze aus AK6
  // der Story 4S-000207).
  await applyWikiEmbedsIfPresent(body, result.path, depth + 1);
}

export async function renderOtherEmbed(span, basePath, embedPath) {
  let resolved;
  let grund = null;
  let kandidaten = null;
  try {
    // 4T-001486 (Epic 3E-000199): wie beim PDF-Zweig — dreistufiger Weg mit
    // Containment statt des grenzenlosen api.resolveLink. Fuer diese Art gilt
    // keine Endungs-Beschraenkung (es entsteht nur ein Klick-Link), wohl aber
    // die Bereichs-Grenze.
    const r = await api.resolveEmbedTarget(basePath, embedPath, 'other');
    resolved = r && r.ok ? r.path : null;
    grund = r && !r.ok ? r.error : null;
    kandidaten = r && !r.ok ? r.kandidaten : null;
  } catch {
    resolved = null;
  }
  // R2-18 (4T-000187): Existenz pruefen wie bei PDF-/Markdown-Embeds —
  // vorher zeigte ein Other-Embed auf eine fehlende Datei einen
  // funktionslosen Link statt der Broken-Darstellung.
  if (resolved) {
    let exists = false;
    try {
      exists = await api.fileExists(resolved);
    } catch {
      /* ignore */
    }
    if (!exists) resolved = null;
  }
  if (!resolved) {
    renderBrokenEmbed(span, embedPath, grund, kandidaten);
    return;
  }
  span.innerHTML = '';
  const link = document.createElement('a');
  link.className = 'wiki-embed-other-link';
  link.href = embedPath;
  link.textContent = embedPath;
  if (resolved) {
    link.title = resolved;
    link.addEventListener('click', (e) => {
      e.preventDefault();
      // R2-16 (4T-000183): Doppel-Verarbeitung durch den delegierten
      // Klick-Pfad unterbinden (s.o.).
      e.stopPropagation();
      // 4T-000790 (Epic 3E-000125): Umgestellt von openExternal auf den Anlagen-
      // Kanal. Der bisherige Aufruf war WIRKUNGSLOS: openExternal laesst
      // ausschliesslich http/https durch und verwirft eine file://-URL still,
      // der Klick tat also nichts. Der neue Kanal oeffnet ueber shell.openPath
      // und unterliegt denselben zwei Grenzen wie jede andere Anlage (Wurzel,
      // Rueckfrage bei ausfuehrbaren Endungen).
      const paneEl = span.closest('.pane-group');
      const paneIdx = paneEl ? Number(paneEl.dataset.pane) || 0 : state.activePaneIndex;
      void oeffneAnlage(paneIdx, resolved);
    });
  }
  span.appendChild(link);
}

// 4T-000303 (Epic 3E-000054): Barriere auf der gemeinsamen Mermaid-Queue.
// Loest auf, sobald alle zuvor eingereihten Mermaid-Laeufe (Erst-Render
// aus applyRenderPipeline, Live-Widgets) abgeschlossen sind — der
// PDF-Export wartet darauf, bevor er die Bloecke im Light-Theme neu
// rendert (Nachfolger des lastApplyMermaidPromise-Syncs aus 4T-000024).
export function waitForMermaidIdle() {
  return enqueueMermaidRun(async () => {});
}

// 4T-001471 (Epic 3E-000178): Dritter Mermaid-Render-Weg neben der Anzeige
// (applyMermaidIfPresent) und dem Theme-Wechsel (rerenderAllMermaidBlocks):
// Bilder fuer den portablen EXPORT. Er unterscheidet sich von beiden in zwei
// Punkten — er geht vom Text aus statt von sichtbaren .mermaid-block-Knoten,
// und er zeichnet immer hell (Epic-Entscheidung E4), unabhaengig vom Schema
// der Anwendung.
//
// Der Weg ueber die sichtbaren Bloecke, den der PDF-Export geht, taugt hier
// nicht: Er wuerde die Ansicht des Anwenders mitten im Vorgang umschalten,
// und in der Quelltext-Ansicht gibt es keinen einzigen solchen Knoten.
export const MERMAID_EXPORT_THEME = 'default';

// Die Mess-Flaeche aller Zeichen-Wege. Mermaid MISST die Textbreiten und
// braucht dafuer einen im Dokument haengenden Knoten; display:none oder ein
// Fragment liefern Breite 0 und damit zerlaufene Diagramme.
function baueMessFlaeche() {
  const platz = document.createElement('div');
  platz.setAttribute('aria-hidden', 'true');
  platz.style.position = 'fixed';
  platz.style.left = '-10000px';
  platz.style.top = '0';
  platz.style.pointerEvents = 'none';
  // Die Druck-Regel «body.printing > *:not(main)» verbirgt sonst auch diese
  // Fläche, und die Druck-Vorbereitung zeichnet, während sie gilt.
  platz.style.setProperty('display', 'block', 'important');
  document.body.appendChild(platz);
  return platz;
}

// 4T-003239: Zeichnet die Aufträge `{ source, theme, block }` nacheinander in der
// Mess-Fläche und liefert je Auftrag den SVG-Text, leer ohne Bild. Das Ziel des
// Bildes ist nie der Ort des Zeichnens, denn die Ansicht kann währenddessen
// ausgeblendet werden. Nur innerhalb eines Glieds von enqueueMermaidRun
// aufrufen. Gleiche Paare werden einmal gezeichnet. `block` ist das Ziel des
// Bildes und gibt nur die Breite vor; der Export hat keines.
//
// `beiBild(auftrag, svgText)` meldet jedes Bild, sobald es fertig ist. Ein
// Auftrag, der wirft, hält die übrigen nicht auf; mit `fehlerWerfen` reicht die
// Funktion den Fehler weiter, und Mermaid zeichnet kein Fehler-Bild.
export async function zeichneInMessFlaeche(
  mermaid,
  auftraege,
  { fehlerWerfen = false, beiBild = () => {}, warnung = 'mermaid.run() schlug fehl:' } = {},
) {
  const bilder = new Map();
  const platz = baueMessFlaeche();
  try {
    for (const auftrag of auftraege) {
      const paar = `${auftrag.theme}:${auftrag.source}`;
      if (!bilder.has(paar)) {
        const knoten = document.createElement('div');
        knoten.className = 'mermaid';
        knoten.textContent = auftrag.source;
        platz.style.width = `${messBreite(auftrag.block)}px`;
        platz.replaceChildren(knoten);
        try {
          ensureMermaidConfigured(mermaid, auftrag.theme);
          await mermaid.run({ nodes: [knoten], suppressErrors: !fehlerWerfen });
        } catch (err) {
          if (fehlerWerfen) throw err;
          console.warn(warnung, err);
        }
        // Ohne SVG steht im Knoten noch der Quelltext; der ist kein Bild.
        bilder.set(paar, knoten.querySelector('svg') ? knoten.innerHTML : '');
      }
      beiBild(auftrag, bilder.get(paar));
    }
    return auftraege.map((a) => bilder.get(`${a.theme}:${a.source}`));
  } finally {
    platz.remove();
    cleanupMermaidLeftovers();
  }
}

// Zeichnet die genannten Quelltexte im Hell-Theme und liefert
// Map<Quelltext, SVG-String>. Ein Quelltext, dessen Bild sich als Fehler
// erkennt oder keine Maße hat (4T-003239), fehlt in der Map — sein Fence bleibt
// dann stehen (E4). Doppelte Quelltexte werden einmal gezeichnet: zwei gleiche
// Diagramme, ein Bild.
export async function renderMermaidSvgsForExport(quelltexte) {
  const ergebnis = new Map();
  const offen = [];
  for (const quelle of quelltexte) {
    if (ergebnis.has(quelle) || offen.some((o) => o.source === quelle)) continue;
    const cacheKey = mermaidCacheKey(MERMAID_EXPORT_THEME, quelle);
    // Der Cache-Schluessel traegt das Theme; ein Treffer ist damit garantiert
    // ein HELLES Bild und nie das dunkle derselben Quelle.
    const treffer = mermaidRenderCache.get(cacheKey);
    if (treffer) {
      ergebnis.set(quelle, treffer);
      continue;
    }
    offen.push({ source: quelle, theme: MERMAID_EXPORT_THEME, cacheKey });
  }
  if (offen.length === 0) return ergebnis;
  let mermaid;
  try {
    mermaid = await loadMermaid();
  } catch (err) {
    // Ohne Bibliothek gibt es keine Bilder; jeder Fence bleibt stehen.
    console.warn('Mermaid konnte fuer den Export nicht geladen werden:', err);
    return ergebnis;
  }
  // Ueber dieselbe Warteschlange wie Anzeige und Theme-Wechsel, sonst kaeme
  // die Theme-Umschaltung mitten in einen laufenden Anzeige-Render.
  await enqueueMermaidRun(async () => {
    resetMermaidConfiguredTheme();
    const beiBild = ({ source, cacheKey }, svgHtml) => {
      if (istFehlerSvg(svgHtml) || istBildOhneMasse(svgHtml)) return;
      ergebnis.set(source, svgHtml);
      mermaidCacheSet(cacheKey, svgHtml);
    };
    const warnung = 'mermaid.run() schlug im Export fehl:';
    await zeichneInMessFlaeche(mermaid, offen, { beiBild, warnung });
    // Die Anzeige soll nach dem Export wieder im Theme der Anwendung
    // zeichnen. mermaidConfiguredTheme ist ein Modul-Singleton; ohne dieses
    // Ruecksetzen hielte der naechste Anzeige-Render die Hell-Konfiguration
    // fuer die aktuelle und zeichnete in falscher Palette.
    resetMermaidConfiguredTheme();
  });
  return ergebnis;
}
export async function rerenderAllMermaidBlocks() {
  const blocks = document.querySelectorAll('.mermaid-block');
  if (blocks.length === 0) return;
  let mermaid;
  try {
    mermaid = await loadMermaid();
  } catch (err) {
    // W-17 (4T-000309): Fehler nicht kommentarlos verschlucken (Muster
    // applyMermaidIfPresent). Diagramme bleiben beim Theme-Wechsel dann im
    // alten Theme; der Log macht die Ursache sichtbar.
    console.warn('rerenderAllMermaidBlocks: Mermaid-Laden fehlgeschlagen:', err);
    return;
  }
  const anwendung = currentMermaidTheme();
  // Bei Theme-Wechsel muss mermaid mit dem neuen Theme neu initialisiert
  // werden, damit nachfolgende Renderings die neue Palette nutzen.
  mermaidConfiguredTheme = null;

  const pending = [];
  for (const block of blocks) {
    const source = block.dataset.source || '';
    if (!source) continue;
    // 4T-002323: Ein Block mit Theme von aussen (Folie) behaelt es.
    const theme = block.dataset.mermaidTheme || anwendung;
    const cacheKey = mermaidCacheKey(theme, source);
    const cached = mermaidRenderCache.get(cacheKey);
    if (cached) {
      setzeInhalt(block, eigeneSvgKennungen(cached));
      block.classList.remove('mermaid-error');
      continue;
    }
    // Wrapper-Block zuruecksetzen und einen frischen <div class="mermaid">
    // mit dem Quelltext als Platzhalter einsetzen, den das Bild ersetzt.
    setzeInhalt(block, '');
    block.classList.remove('mermaid-error');
    const inner = document.createElement('div');
    inner.className = 'mermaid';
    inner.textContent = source;
    block.appendChild(inner);
    pending.push({ block, source, cacheKey, theme });
  }
  // R1-03 (4T-000174): ebenfalls ueber die gemeinsame Queue serialisieren.
  await zeichneOffeneBloecke(mermaid, pending, 'mermaid.run() schlug bei Theme-Wechsel fehl:');
}

// R2-13/R5-07 (4T-000179): EINE Render-Nachverarbeitung fuer alle drei
// Voll-Render-Stellen (Tab-Render, Split-Preview, Properties-Refresh).
// Vorher existierte die Hook-Kette dreifach und war bereits divergiert;
// der Search-Refresh am Ende ist der dabei vereinheitlichte, gewollte
// Fix (Treffer-Markierungen ueberleben jetzt jeden Voll-Render).
// K-11 (4T-000186): Task-Checkboxen im Viewer aktivierbar machen. Das
// markdown-it-Plugin liefert sie disabled (Modul-globale Optionen, der
// Portable-Export braucht disabled); der Klick-Toggle laeuft ueber
// toggleTaskFromRendered in handleRenderedClick. Bewusst NUR im
// Haupt-Render-Pfad — Checkboxen in Markdown-Embeds bleiben passiv.
export function enableTaskCheckboxes(container) {
  if (!container) return;
  for (const cb of container.querySelectorAll('input.task-list-item-checkbox[disabled]')) {
    if (cb.closest('.wiki-embed-md-body')) continue;
    cb.removeAttribute('disabled');
  }
}

// 4T-002021: Das Dokument, auf das sich die Diagramme beziehen. Ein Teilbaum
// bringt seinen Text mit; die Vollansicht liest zu jedem Zeichnen den Puffer
// des geöffneten Dokuments ihrer Spalte, damit auch ein Neu-Zeichnen nach
// einem Farbwechsel den geschriebenen Stand zeigt.
function diagrammKontext(container, lage) {
  if (typeof lage.dokumentText === 'string') {
    return { dokumentText: lage.dokumentText, theme: lage.theme };
  }
  const spalte = renderedPaneIndex(container);
  const dokumentText = () => {
    const tab = activeTabOfPane(state.panes, spalte);
    return tab && typeof tab.content === 'string' ? tab.content : '';
  };
  return spalte >= 0 ? { dokumentText, kennung: `p${spalte}` } : { dokumentText };
}

// 4T-001130 (Epic 3E-000272): Der Schritt-Satz eines ERZEUGTEN TEILBAUMS.
//
// Ein Modul, das aus Markdown einen Teilbaum baut und ihn per `innerHTML`
// einsetzt (Wiki-Einbettung, Ausgabe eines Skript-Blocks), zog die
// Nachverarbeitung bisher nicht oder nur zum Teil nach: Die Einbettung fuehrte
// fuenf der neunzehn Schritte aus, die Skript-Ausgabe keinen einzigen. Was die
// Pipeline erst BEFUELLT, blieb dort leer, und was sie erst BEDIENBAR macht,
// blieb stumm — fuer den Anwender unsichtbar, weil die Herkunft des Inhalts es
// ist.
//
// Welche Schritte gelten, ist am 2026-09-05 vom Product Owner entschieden
// worden (Vorlage mit vier Gruppen, gemessen am Bestand):
//
//   A Darstellung, ohne Bezugs-Pfad     -> immer
//   B Befuellung, mit Bezugs-Pfad       -> immer; in der Skript-Ausgabe ohne
//                                          Abfrage- und Skript-Bloecke
//                                          (dokumentierte Ausnahme, help/scripts)
//   C Bearbeitbarkeit                   -> NIE im Teilbaum
//   D Kontext des offenen Dokuments     -> nur die Aussen-Link-Warnung
//
// Zu Gruppe C: Ein erzeugter Teilbaum ist eine Ansicht, keine
// Bearbeitungsflaeche. Ein Klick auf eine Aufgaben-Checkbox oder eine
// Datatable-Zelle im eingebetteten Dokument schriebe in eine FREMDE Datei, die
// der Anwender nicht geoeffnet hat — ohne Reiter, ohne Aenderungsmarke, ohne
// Rueckgaengig-Weg im offenen Dokument.
//
// Beide Einstiege laufen durch DIESELBE Folge, damit ein neuer Schritt nicht an
// einer der Stellen vergessen werden kann; die Reihenfolge ist die der
// Vollansicht und bleibt unveraendert, weil mehrere Schritte aufeinander
// aufbauen (Copy-Knoepfe vor den Uebersetzungen, Lokalisieren vor dem Binden,
// Binden vor dem Ansichts-Zustand).
function wendeSchritteAn(container, basePath, lage) {
  const { bearbeitbar, dynamischeBloecke, frontmatterZeile, einbettungen, suchLauf } = lage;
  applyCodeCopyButtons(container);
  if (frontmatterZeile) applyFrontmatterLine(container, basePath);
  applyTranslations(container);
  applyMermaidIfPresent(container, { theme: lage.theme });
  enhancePerspectiveTableSorting(container);
  if (bearbeitbar) enableTaskCheckboxes(container);
  if (dynamischeBloecke) bereiteDashboardKachelnVor(container, basePath);
  if (dynamischeBloecke) richteDashboardFilterEin(container, basePath, state);
  if (dynamischeBloecke) applyFrontmatterQueriesIfPresent(container, basePath);
  applyJournalNavIfPresent(container, basePath);
  applyJournalTimelineIfPresent(container, basePath);
  if (dynamischeBloecke) applyPerspectiveScriptsIfPresent(container, basePath);
  applyPerspectiveDatatablesIfPresent(container);
  if (bearbeitbar) {
    bindPerspectiveDatatableEditor(container);
    applyPerspectiveDatatableViewStates(container);
  }
  // 4T-002021: Diagramme sind eine Befüllung und gelten im Teilbaum wie in der
  // Vollansicht. Sie lesen den geschriebenen Text, nie das DOM der Tabelle;
  // Sortieren und Filtern darüber ändern sie deshalb nicht.
  applyPerspectiveChartsIfPresent(container, basePath, diagrammKontext(container, lage));
  applyPerspectiveEventsIfPresent(container);
  if (bearbeitbar) {
    bindPerspectiveEventsEditor(container);
    applyPerspectiveEventsViewStates(container);
  }
  // 4T-001668: Zugang zur Canvas-Ansicht und Klapp-Zustand des Canvas-Blocks.
  // Er steht **außerhalb** der Bearbeitbarkeits-Klammer, weil beides reine
  // Ansicht ist: Der Zugang wechselt den Modus, der Klapp-Griff blendet die
  // Vorschau aus; keiner von beiden schreibt in das Dokument.
  applyCanvasBlocks(container);
  // 4T-001792 (Epic 3E-000255): Der Zugang von der Datensatz-Zeile zu den
  // Änderungsbelegen. Er steht **außerhalb** der Bearbeitbarkeits-Klammer, aus
  // demselben Grund wie der Canvas-Block darüber: Der Zugang öffnet eine nur
  // lesende Ansicht und schreibt in kein Dokument. Zugleich ist er der eine
  // Schritt, der einen Block **still stellt**, wo er nicht das Dokument des
  // aktiven Reiters zeigt; er muss deshalb auch im erzeugten Teilbaum laufen
  // und darf dort nicht ausgelassen werden (Bauplan Z4).
  applyRecordRowAccess(container);
  // Einbettungen bleiben beim Aufrufer, wo er den Tiefenzaehler fuehrt: Der
  // Teilbaum einer Einbettung zaehlt eine Ebene hoeher (Grenze aus AK6 der
  // Story 4S-000207).
  if (einbettungen && basePath) applyWikiEmbedsIfPresent(container, basePath);
  if (basePath) markOutsideAreaLinks(container, basePath);
  if (basePath) applyBlockMetaIndicators(container, basePath);
  if (suchLauf) refreshSearchIfVisible();
}

/**
 * Der Schritt-Satz fuer einen erzeugten Teilbaum (4T-001130).
 *
 * @param {Element} container Der eingesetzte Teilbaum.
 * @param {string} basePath Bezugs-Pfad des Teilbaum-INHALTS, nicht des offenen
 *   Dokuments — bei der Einbettung der Pfad der eingebetteten Datei.
 * @param {object} [opts]
 * @param {boolean} [opts.dynamischeBloecke] Abfrage- und Skript-Bloecke
 *   ausfuehren. `false` allein fuer die Ausgabe eines Skript-Blocks, deren
 *   Rekursions-Sperre das Handbuch zusagt.
 * @param {string} [opts.dokumentText] Der Text, aus dem der Teilbaum gerendert
 *   wurde (4T-002021); bei einem eingebetteten Ausschnitt der ganze Text der
 *   eingebetteten Datei. Die Diagramme lösen ihre Tabelle darin auf.
 * @param {string|null} [opts.theme] Hell-Dunkel-Angabe von aussen (4T-002323:
 *   die Folie); Mermaid und Diagramme zu Tabellen folgen ihr statt dem Theme
 *   der Anwendung.
 */
export function applyTeilbaumSchritte(container, basePath, opts = {}) {
  const { dynamischeBloecke = true, dokumentText = '', theme = null } = opts;
  wendeSchritteAn(container, basePath, {
    bearbeitbar: false,
    dynamischeBloecke,
    frontmatterZeile: false,
    einbettungen: false,
    suchLauf: false,
    dokumentText: typeof dokumentText === 'string' ? dokumentText : '',
    theme,
  });
}

export function applyRenderPipeline(container, basePath) {
  wendeSchritteAn(container, basePath, {
    bearbeitbar: true,
    dynamischeBloecke: true,
    frontmatterZeile: true,
    einbettungen: true,
    suchLauf: true,
  });
}

// 4T-001130: Spaete Bindung des Teilbaum-Schritt-Satzes an die Skript-Ansicht.
// Sie kann ihn nicht importieren, weil dieses Modul SIE importiert; die
// Registrierung laeuft deshalb in dieser Richtung. Sie steht am Modul-Ende,
// damit die Funktion beim Aufruf fertig definiert ist.
registriereTeilbaumSchritte(applyTeilbaumSchritte);
// 4T-001653: Dieselbe Richtung fuer die Canvas, und aus einem verwandten
// Grund: Ein Import dieses Moduls dort zoege den Canvas-Ordner in den grossen
// Datei-Zyklus des Renderers, den der Ordner-Import-Waechter eingefroren hat.
registriereCanvasTeilbaumSchritte(applyTeilbaumSchritte);
// 4T-001848: Und dieselbe Richtung fuer die Tafel, aus demselben Grund.
registriereKanbanTeilbaumSchritte(applyTeilbaumSchritte);
// 4T-002160: Und dieselbe Richtung fuer die Folie der Praesentation.
registrierePraesentationsTeilbaumSchritte(applyTeilbaumSchritte);
