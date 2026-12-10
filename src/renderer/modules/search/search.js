// Such-/Ersetzen-Leiste: Suchleiste am unteren Fensterrand, Regex-Hilfe,
// Ersetzen im Quellcode-Scope.
// 4T-000179 (Epic 3E-000039): aus renderer.js extrahiertes Modul; 4T-000279
// (Epic 3E-000049): der zuvor mitliegende Einstellungs-Dialog ist in die
// Einstellungs-Seite (settings-page.js) migriert, das Modul traegt seither
// nur noch die Suche (Umbenennung settings-search.js -> search.js).
'use strict';

import { EditorView } from '@codemirror/view';
import { t } from '../../i18n.js';

import { clearSearchDecorations, setSearchDecorations } from '../live/live-marker-fields.js';
import { api, $, getDocText } from '../app/api.js';
import { activeTab, getPaneEls, state } from '../app/app-state.js';
// 4T-000616 (Epic 3E-000116): Bereichs-Zugehoerigkeit der aktiven Datei; dieselbe
// Pruefung, die auch das Oeffnen gegen die Bereichs-Grenze absichert.
import { isOutsideActiveArea } from '../area.js';
import { paneEditors } from '../editor/editor.js';
import { persistSetting, showStatusbarHint } from '../views/views.js';
// 4T-000760 (Epic 3E-000142): Suchlauf ueber Handbuch und Einstellungen.
import {
  leereRaumBestand,
  naechsterRaumTreffer,
  raumIndex,
  raumLaufAusstehend,
  raumTrefferAnzahl,
  sprungVormerken,
  starteRaumLauf,
  stoppeEingabeDrossel,
  vorherigerRaumTreffer,
  vorwaertsZiel,
} from './search-run.js';
// 4T-001525 (Epic 3E-000169): Der Ersetzen-Modus schaltet die Auswahl-Ebene
// der Trefferliste. Der Import geht nur in diese Richtung — search-panel.js
// kennt die Suchleiste nicht, sonst entstuende ein Modul-Zyklus.
import { setzeErsetzenModus } from './search-panel.js';
// 4T-002217 (Epic 3E-000355): Zeigen einer Fundstelle der Lese-Ansicht, ein
// Blatt-Modul ohne Importe; search-jump.js nutzt denselben Weg.
import { zeigeFundstelleInDerLeseAnsicht } from './search-fundstelle.js';
// 4T-001893 (Epic 3E-000324): Suchraum der Mindmap-Ansicht. Das Modul ist ein
// Blatt ohne Rückweg hierher; die Karte der Spalte reicht mindmap-pane.js ein.
import {
  beendeMindmapSuche,
  mindmapSuchStand,
  naechsterMindmapTreffer,
  sucheInMindmap,
  vorigerMindmapTreffer,
} from '../mindmap/mindmap-suche.js';

// === Suche ==================================================================
// Globale Suchleiste am unteren Fensterrand, gilt fuer den aktiven Pane.
// Sucht im jeweils sichtbaren Inhalt (Quelltext oder Vorschau). Im Split-Modus
// wird in der Vorschau gesucht. Treffer werden mit <mark>-Elementen markiert.
export const MAX_MATCHES = 5000;
export const SEARCH_DEBOUNCE_MS = 150;

export const search = {
  visible: false,
  replaceMode: false,
  query: '',
  replacement: '',
  useRegex: false,
  caseSensitive: false,
  // Bei scope === 'rendered': Array von <mark>-Elementen (DOM-Order).
  // Bei scope === 'source': Array von { from, to } im CodeMirror-Doc.
  matches: [],
  currentIndex: -1,
  scope: 'rendered', // 'source' | 'rendered'
  debounceTimer: null,
  // 4T-002107: Wurde der aktuelle Treffer schon angesprungen, also gezeigt?
  // Eine Neu-Ermittlung (Tippen, Options-Wechsel) markiert ihn nur und setzt
  // das zurück; jeder Sprung setzt es. Der erste Vorwärts-Sprung danach zeigt
  // den markierten Treffer, statt ihn zu überspringen (vorwaertsZiel).
  angesprungen: false,
};

export let searchEls = null;

export function getSearchEls() {
  if (!searchEls) {
    searchEls = {
      bar: $('#search-bar'),
      input: $('#search-input'),
      replaceInput: $('#search-replace'),
      btnReplace: $('#btn-search-replace'),
      btnReplaceAll: $('#btn-search-replace-all'),
      count: $('#search-count'),
      scope: $('#search-scope'),
      btnCase: $('#btn-search-case'),
      btnRegex: $('#btn-search-regex'),
      btnHelp: $('#btn-search-help'),
      btnPrev: $('#btn-search-prev'),
      btnNext: $('#btn-search-next'),
      btnClose: $('#btn-search-close'),
      helpPopover: $('#regex-help-popover'),
      helpList: $('#regex-help-list'),
    };
  }
  return searchEls;
}

// Regex-Cheatsheet: Pattern bleibt gleich, Erklaerung ueber i18n-Key.
export const REGEX_HELP_ITEMS = [
  { pattern: '.', key: 'search.regexHelp.any' },
  { pattern: '*', key: 'search.regexHelp.star' },
  { pattern: '+', key: 'search.regexHelp.plus' },
  { pattern: '?', key: 'search.regexHelp.optional' },
  { pattern: '^', key: 'search.regexHelp.lineStart' },
  { pattern: '$', key: 'search.regexHelp.lineEnd' },
  { pattern: '\\d', key: 'search.regexHelp.digit' },
  { pattern: '\\w', key: 'search.regexHelp.word' },
  { pattern: '\\s', key: 'search.regexHelp.space' },
  { pattern: '\\b', key: 'search.regexHelp.wordBoundary' },
  { pattern: '[abc]', key: 'search.regexHelp.charset' },
  { pattern: '[^abc]', key: 'search.regexHelp.notCharset' },
  { pattern: 'a|b', key: 'search.regexHelp.alternation' },
  { pattern: '\\.', key: 'search.regexHelp.escape' },
];

export function renderRegexHelp() {
  const els = getSearchEls();
  els.helpList.innerHTML = '';
  for (const item of REGEX_HELP_ITEMS) {
    const dt = document.createElement('dt');
    dt.textContent = item.pattern;
    const dd = document.createElement('dd');
    dd.textContent = t(item.key);
    els.helpList.appendChild(dt);
    els.helpList.appendChild(dd);
  }
  // Titel-Text aktualisieren (von applyTranslations gesetzt, hier nicht noetig — wird via data-i18n erfasst).
}

export function positionRegexHelp() {
  const els = getSearchEls();
  const btnRect = els.btnHelp.getBoundingClientRect();
  // Erst sichtbar machen, um die echte Groesse zu kennen.
  els.helpPopover.style.left = '0px';
  els.helpPopover.style.top = '0px';
  els.helpPopover.hidden = false;
  const popRect = els.helpPopover.getBoundingClientRect();
  // Mittig ueber dem Button platzieren, 8 px Abstand.
  let left = btnRect.left + btnRect.width / 2 - popRect.width / 2;
  let top = btnRect.top - popRect.height - 8;
  // In den Viewport zwingen.
  if (left < 8) left = 8;
  if (left + popRect.width > window.innerWidth - 8) left = window.innerWidth - popRect.width - 8;
  if (top < 8) top = btnRect.bottom + 8;
  els.helpPopover.style.left = `${left}px`;
  els.helpPopover.style.top = `${top}px`;
}

export function isRegexHelpOpen() {
  return !getSearchEls().helpPopover.hidden;
}

export function openRegexHelp() {
  const els = getSearchEls();
  renderRegexHelp();
  positionRegexHelp();
  els.btnHelp.classList.add('active');
}

export function closeRegexHelp() {
  const els = getSearchEls();
  els.helpPopover.hidden = true;
  els.btnHelp.classList.remove('active');
}

export function toggleRegexHelp() {
  if (isRegexHelpOpen()) closeRegexHelp();
  else openRegexHelp();
}

export function determineSearchScope() {
  const tab = activeTab();
  // 4T-001560 (Epic 3E-000280): Ohne Reiter zaehlt der gebundene Bereich. Wer
  // einen Bereich oeffnet und alle Dateien schliesst, will ihn durchsuchen und
  // nicht ein Dokument, das es nicht gibt. Die Rangfolge darunter bleibt
  // unberuehrt — sie greift erst, wenn es einen Reiter GIBT.
  if (!tab) return state.areaPath ? 'area' : 'rendered';
  // 4T-000760 (Epic 3E-000142): Der Suchraum folgt dem aktiven Reiter, und zwar
  // exklusiv (PO-Entscheidung 2026-07-27). Die Einstellungs-Seite hat kein
  // Dokument-Verhalten, deshalb steht sie vor der Modus-Abfrage.
  if (tab.systemPage === 'settings') return 'settings';
  // Ein Handbuch-Reiter durchsucht das GANZE Handbuch — aber nur in der
  // Lese-Ansicht. Wer die Quelle vor sich hat, sucht plausibel nach
  // Markdown-Syntax in genau dieser Seite; das kann der Handbuch-Raum
  // nicht bedienen, und diese Absicht wiegt schwerer.
  if (tab.manualPage && tab.viewMode === 'rendered') return 'manual';
  // 4T-001893 (Epic 3E-000324): In der Mindmap-Ansicht gehört Strg+F der
  // Karte, und zwar in BEIDEN Lagen, also auch vor der Bereichs-Regel darunter
  // (Entscheidung des Product Owners vom 2026-09-23, Weg A). Präzedenz sind
  // räumliche Arbeitsfläche und Tafel-Ansicht, deren Weiche in
  // app-commands.js ebenfalls unabhängig vom Bereich greift. Die Bereichs-Suche bleibt über die
  // Lese-Ansicht und ihr Panel unverändert erreichbar. Vorher fiel der Modus
  // auf 'rendered' und zählte Treffer der ausgeblendeten Lese-Ansicht.
  if (tab.viewMode === 'mindmap') return 'mindmap';
  // 4T-000616 (Epic 3E-000116): Eine Datei in einem geoeffneten Bereich durchsucht
  // den GANZEN Bereich (PO-Entscheidung 2026-07-29). Damit setzt sich die
  // Regel fort, nach der der Raum der Behaelter ist, in dem der Anwender
  // steht: Handbuch-Seite -> Handbuch, Einstellungen -> alle Bereiche, Datei
  // im Bereich -> Bereich, lose Datei -> sie selbst.
  //
  // Anders als beim Handbuch gilt das UNABHAENGIG vom Ansichts-Modus. Beim
  // Handbuch ist die Quelltext-Ansicht eine Ausnahme auf eine read-only
  // Seite, beim Dokument ist der Bearbeiten-Modus der Normalfall; den Raum
  // vom Ansichts-Schalter abhaengig zu machen hiesse, dass derselbe Reiter je
  // nach Schalterstellung anders sucht. Dass sich das im Editor dennoch nicht
  // wie ein Verhaltenswechsel anfuehlt, liegt am Markier-Weg in
  // search-area.js: Die Treffer der offenen Datei stehen weiterhin sofort im
  // Text, die Liste kommt hinzu.
  //
  // 4T-001526 (Epic 3E-000169): Bis hierher stand an dieser Stelle die
  // Bedingung `!search.replaceMode` — solange die Ersetzen-Zeile offen war,
  // fiel der Raum auf das Dokument zurueck, weil Ersetzen im Bereich sonst
  // dauerhaft gesperrt gewesen waere (4T-000760). Diese Sperre gibt es nicht
  // mehr: Der Bereich ersetzt jetzt selbst, ueber die Auswahl der
  // Trefferliste. Die Bedingung waere damit nicht nur ueberfluessig, sondern
  // schaedlich — sie liesse im Ersetzen-Modus gar keine Bereichs-Treffer mehr
  // entstehen, an denen eine Auswahl haengen koennte.
  //
  // Was NICHT mitfaellt: Handbuch und Einstellungen bleiben schreibgeschuetzt.
  // Sie stehen weiter oben und erreichen diese Zeile gar nicht.
  if (state.areaPath && tab.path && !tab.systemPage && !isOutsideActiveArea(tab.path)) {
    return 'area';
  }
  // Im Split-Modus den Quelltext durchsuchen: dort steht die Markdown-Syntax
  // (z.B. `###`), die in der gerenderten Vorschau gar nicht mehr vorkommt.
  if (tab.viewMode === 'source' || tab.viewMode === 'split' || tab.viewMode === 'live')
    return 'source';
  return 'rendered';
}

// 4T-000760: Die Raum-Scopes verhalten sich grundlegend anders als die zwei
// Dokument-Scopes (Trefferliste statt reiner Inline-Markierung, asynchrone
// Lieferanten, Sprung über Seiten-, Bereichs- und Datei-Grenzen). Diese
// Abfrage macht die Verzweigungen unten lesbar.
export function isRaumScope(scope) {
  return scope === 'manual' || scope === 'settings' || scope === 'area';
}

// R5-16 (4T-000183): Die Helpers werden ausschliesslich vom Render-Pane-
// Suchpfad erreicht (der source-Scope biegt vorher in performSourceSearch
// ab und arbeitet ueber CodeMirror-Decorations) — der tote source-Zweig
// samt veraltetem 4T-000007-Vorschau-Kommentar ist entfernt. Der scope-
// Parameter bleibt fuer Lesbarkeit an den Aufrufstellen erhalten.
export function getSearchContainer(_scope) {
  const els = getPaneEls(state.activePaneIndex);
  return els.renderedHtml;
}

export function getSearchScrollContainer(_scope) {
  const els = getPaneEls(state.activePaneIndex);
  return els.renderedEl;
}

// 4T-000760: Der Sprung zu einem Raum-Treffer (Seite oeffnen bzw. Bereich
// wechseln, Fundstelle hervorheben) lebt in search-jump.js und wird beim
// Start registriert. Ueber den Registrierungs-Punkt statt eines Imports,
// weil die Sprung-Logik ihrerseits highlightInContainer aus diesem Modul
// braucht und ein Modul-Zyklus hier vermeidbar ist.
let raumSprungHandler = null;
// Stellt nach einem Raum-Suchlauf die Inline-Markierung der offenen Seite
// wieder her (clearSearchHighlights zu Beginn jedes Laufs raeumt sie weg).
let raumMarkierHandler = null;

export function setzeRaumSprungHandler(fn) {
  raumSprungHandler = typeof fn === 'function' ? fn : null;
}

export function setzeRaumMarkierHandler(fn) {
  raumMarkierHandler = typeof fn === 'function' ? fn : null;
}

export function springeZuRaumTreffer(treffer) {
  if (raumSprungHandler && treffer) void raumSprungHandler(treffer);
}

export function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildRegex(query, useRegex, caseSensitive) {
  const pattern = useRegex ? query : escapeRegex(query);
  const flags = 'gm' + (caseSensitive ? '' : 'i');
  return new RegExp(pattern, flags);
}

export function clearSearchHighlights() {
  // 4T-001893: Hervorhebungen der Mindmap gehören dazu; jeder Suchlauf beginnt
  // hier, und die Mindmap-Suche merkt sich ihren aktuellen Treffer dabei selbst.
  beendeMindmapSuche();
  // Render-Pane: alte <mark>-Elemente entfernen und Textknoten zusammenfuehren.
  const marks = document.querySelectorAll('.mdv-match');
  const parents = new Set();
  marks.forEach((m) => {
    const parent = m.parentNode;
    if (!parent) return;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
    parents.add(parent);
  });
  parents.forEach((p) => p.normalize());
  // Source-Pane: CodeMirror-Decorations in allen EditorViews loeschen.
  for (const view of paneEditors) {
    if (view) view.dispatch({ effects: clearSearchDecorations.of(null) });
  }
  search.matches = [];
  search.currentIndex = -1;
}

export function highlightInContainer(container, regex) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
      // Treffer in Mark-Elementen vermeiden (kommt nach clearSearchHighlights nicht vor, doppelt sicher).
      if (
        node.parentNode &&
        node.parentNode.classList &&
        node.parentNode.classList.contains('mdv-match')
      ) {
        return NodeFilter.FILTER_REJECT;
      }
      // R5-05/R5-06 (4T-000171): KaTeX-MathML ist per CSS auf 1 px geclippt
      // (unsichtbare Doppel-Treffer, Zaehler zu hoch, F3 springt ins Leere);
      // in SVG-<text> (Mermaid-Labels) wird ein HTML-<mark> nicht gerendert
      // und der Label-Text verschwindet. Beide Bereiche ueberspringen.
      const el = node.parentElement;
      if (el && el.closest('.katex-mathml, svg')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes = [];
  let n;
  while ((n = walker.nextNode())) textNodes.push(n);

  const marks = [];
  let total = 0;
  for (const textNode of textNodes) {
    if (total >= MAX_MATCHES) break;
    const text = textNode.nodeValue;
    regex.lastIndex = 0;
    const ranges = [];
    let m;
    while ((m = regex.exec(text))) {
      if (m[0].length === 0) {
        // Bei Nullbreiten-Treffern (z.B. ^/$) Endlosschleife verhindern.
        regex.lastIndex += 1;
        continue;
      }
      ranges.push({ start: m.index, end: m.index + m[0].length });
      if (total + ranges.length >= MAX_MATCHES) break;
    }
    if (ranges.length === 0) continue;

    const parent = textNode.parentNode;
    if (!parent) continue;
    const frag = document.createDocumentFragment();
    let cursor = 0;
    for (const r of ranges) {
      if (r.start > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, r.start)));
      const mark = document.createElement('mark');
      mark.className = 'mdv-match';
      mark.textContent = text.slice(r.start, r.end);
      frag.appendChild(mark);
      marks.push(mark);
      cursor = r.end;
    }
    if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor)));
    parent.replaceChild(frag, textNode);
    total += ranges.length;
  }
  return marks;
}

export function findFirstVisibleMatchIndex() {
  if (search.matches.length === 0) return -1;
  const scrollContainer = getSearchScrollContainer(search.scope);
  const cRect = scrollContainer.getBoundingClientRect();
  for (let i = 0; i < search.matches.length; i++) {
    const r = search.matches[i].getBoundingClientRect();
    if (r.bottom >= cRect.top) return i;
  }
  return 0;
}

// B-01 (4T-000904): Sind die Treffer Editor-Positionen ({ from, to }) statt
// DOM-Elemente? Geprueft wird am ersten Eintrag, weil die Liste immer aus
// einer Quelle stammt und deshalb homogen ist.
function sindEditorTreffer(matches) {
  return !!(matches && matches[0]) && typeof matches[0].from === 'number';
}

export function setCurrentMatch(idx, scroll = true) {
  // B-01 (4T-000904): Die Verzweigung folgt der Art der Treffer, nicht allein
  // dem Geltungsbereich. Beide gehoeren zusammen, werden aber getrennt
  // gesetzt und koennen auseinanderlaufen: Bei geoeffnetem Bereich ist der
  // Geltungsbereich 'area', waehrend der Markier-Weg der offenen Datei
  // (search-area.js) die Treffer ueber performSourceSearch aus dem Editor
  // fuellt. Der Pfad fuer die gerenderte Ansicht traf dann auf eine
  // Editor-Position ohne classList und brach mitten im Ablauf ab — still,
  // ohne Markierung und ohne die nachfolgende Zaehler-Aktualisierung.
  // 4T-002107: Mit Bewegung ist es ein Sprung, der aktuelle Treffer also gezeigt.
  if (scroll && search.matches[idx]) search.angesprungen = true;
  if (search.scope === 'source' || sindEditorTreffer(search.matches)) {
    // Source-Pane: Decoration-Set aktualisieren, der aktive Treffer bekommt
    // die zusaetzliche cm-search-match-current-Klasse.
    search.currentIndex = idx;
    const view = paneEditors[state.activePaneIndex];
    if (view) {
      view.dispatch({
        effects: setSearchDecorations.of({
          matches: search.matches,
          currentIndex: idx,
        }),
      });
      if (scroll && idx >= 0 && search.matches[idx]) {
        // R5-13 (4T-000186): Selektion auf den Treffer setzen — im Live-
        // Modus klappt das den umgebenden Block (Code, Math) zur Quelle auf,
        // sonst bleibt der angesprungene Treffer unsichtbar hinter dem
        // Widget. Eine Tabelle klappt nie auf (Entscheidung E2 aus
        // 3E-000239, blockKlapptAuf in live-deco.js); ihre Treffer zeichnet
        // das Tabellen-Widget selbst (4T-002342, live-table-treffer.js). Die
        // Suchleiste behaelt den Tastatur-Fokus.
        view.dispatch({
          selection: { anchor: search.matches[idx].from },
          effects: EditorView.scrollIntoView(search.matches[idx].from, { y: 'center' }),
        });
      }
    }
    updateSearchCounter();
    return;
  }
  // Render-Pane: DOM-<mark>-Pfad wie bisher.
  if (search.currentIndex >= 0 && search.matches[search.currentIndex]) {
    search.matches[search.currentIndex].classList.remove('mdv-match-current');
  }
  search.currentIndex = idx;
  if (idx >= 0 && search.matches[idx]) {
    const m = search.matches[idx];
    m.classList.add('mdv-match-current');
    // 4T-002217: über den gemeinsamen Weg, der einen eingeklappten Kasten um
    // den Treffer vor dem Rollen öffnet (Begründung in search-fundstelle.js).
    if (scroll) zeigeFundstelleInDerLeseAnsicht(m);
  }
  updateSearchCounter();
}

export function updateSearchCounter() {
  const els = getSearchEls();
  // 4T-000760: Im Raum-Scope zaehlt der Bestand des Suchlaufs ueber alle
  // Seiten bzw. Bereiche, nicht die (leere) Treffer-Liste der Pane.
  // 4T-001893: In der Mindmap zählen die Treffer-Knoten der Karte.
  const karte = search.scope === 'mindmap' ? mindmapSuchStand() : null;
  const raum = isRaumScope(search.scope);
  const total = karte ? karte.anzahl : raum ? raumTrefferAnzahl() : search.matches.length;
  const current = karte ? karte.aktuell : raum ? raumIndex() : search.currentIndex;
  // 4T-003051: Solange der Bereich für den Lauf gelesen wird, ist «Keine
  // Treffer» noch keine Aussage. Kein roter Zustand, denn es ist kein Befund.
  // Die Fälle als eine Kette, damit die Datei unter ihrer Ratsche bleibt.
  const liest = total === 0 && search.scope === 'area' && raumLaufAusstehend('area');
  els.count.textContent = !search.query
    ? ''
    : liest
      ? t('search.areaPending')
      : total === 0
        ? t('search.noResults')
        : `${current + 1} / ${total}`;
  els.count.classList.toggle('empty', Boolean(search.query) && total === 0 && !liest);
}

const SCOPE_LABEL_KEYS = {
  source: 'search.scopeSource',
  rendered: 'search.scopeRendered',
  // 4T-000760 (Epic 3E-000142)
  manual: 'search.scopeManual',
  settings: 'search.scopeSettings',
  // 4T-000616 (Epic 3E-000116)
  area: 'search.scopeArea',
  // 4T-001893 (Epic 3E-000324)
  mindmap: 'search.scopeMindmap',
};

export function updateSearchScopeLabel() {
  const els = getSearchEls();
  els.scope.textContent = t(SCOPE_LABEL_KEYS[search.scope] || 'search.scopeRendered');
}

// 4T-002129: Nach dem Ergebnis eines Raum-Laufs Zähler und Markierung nachziehen,
// dann zum Ziel der vorgemerkten Sprünge springen (search-run.js).
function nachRaumLauf(ziel) {
  updateSearchCounter();
  if (raumMarkierHandler) raumMarkierHandler();
  if (ziel) springeZuRaumTreffer(ziel);
}

export function setInvalidRegex(invalid) {
  const els = getSearchEls();
  els.input.classList.toggle('invalid', !!invalid);
  if (invalid) {
    els.count.textContent = t('search.invalidRegex');
    els.count.classList.add('empty');
  }
}

export function performSearch(opts = {}) {
  // R5-04 (4T-000171): nie nach geschlossener Leiste suchen (nachlaufende
  // Timer, programmatische Aufrufe).
  if (!search.visible) return;
  // B-10 (4T-000904): Eine Neu-Ermittlung bewegt den Cursor NICHT. Selektion
  // und Bildlauf gehoeren allein zum Sprung, und alle Sprung-Wege (F3,
  // Shift+F3, Klick auf einen Treffer, Raum-Sprung) rufen setCurrentMatch
  // ohnehin direkt mit dessen Vorgabe scroll=true.
  //
  // Die Vorgabe ist bewusst herum: Der erste Anlauf schaltete die Bewegung
  // nur im Neuaufbau nach einer Doc-Aenderung ab und uebersah damit den
  // zweiten Weg, ueber den dieselbe Doc-Aenderung laeuft — die Vorschau der
  // geteilten Ansicht refresht am Ende ihrer Render-Pipeline ebenfalls. Wer
  // eine Bewegung braucht, fordert sie jetzt an, statt dass jeder neue
  // Aufrufer sie stillschweigend erbt.
  //
  // 4T-002107: `neuErmittlung` sagt, ob der Lauf eine neue Treffermenge
  // bestimmt (Tippen, Options-Wechsel, Öffnen der Leiste, Ersetzen) oder nur
  // eine bestehende nachzieht (Doc-Änderung, Reiter- und Ansichts-Wechsel,
  // Sprung über eine Reiter-Grenze; alle über refreshSearchIfVisible). Nur
  // die neue Menge setzt «angesprungen» zurück; das Nachziehen darf es nicht,
  // sonst zeigte der nächste F3-Druck nach einem Raum-Sprung denselben
  // Treffer noch einmal. Die Vorgabe folgt keepCurrent; die Options-Schalter
  // behalten den Index und sagen es deshalb ausdrücklich.
  const { keepCurrent = false, moveCursor = false, neuErmittlung = !keepCurrent } = opts;
  if (neuErmittlung) search.angesprungen = false;
  const prevIdx = keepCurrent ? search.currentIndex : -1;
  clearSearchHighlights();
  const vorherigerScope = search.scope;
  search.scope = determineSearchScope();
  updateSearchScopeLabel();
  // R5-09 (4T-000171): Replace-Bedienbarkeit an Scope/Edit-Modus koppeln.
  updateReplaceUiState();
  // 4T-000760: Beim Verlassen eines Raums seinen Trefferbestand verwerfen —
  // die Treffer gehoerten zu einem anderen Suchraum und waeren im neuen
  // schlicht falsch (die Raeume schliessen einander aus).
  if (isRaumScope(vorherigerScope) && vorherigerScope !== search.scope) {
    leereRaumBestand(isRaumScope(search.scope) ? search.scope : 'document');
  }

  if (!search.query) {
    setInvalidRegex(false);
    if (isRaumScope(search.scope)) leereRaumBestand(search.scope);
    updateSearchCounter();
    return;
  }

  let regex;
  try {
    regex = buildRegex(search.query, search.useRegex, search.caseSensitive);
  } catch {
    setInvalidRegex(true);
    return;
  }
  setInvalidRegex(false);

  // 4T-001893: Die Karte ist ein eigener Suchraum. Eine neue Eingabe springt
  // den ersten Treffer an, eine Neu-Ermittlung (keepCurrent) bewegt nichts.
  if (search.scope === 'mindmap') {
    sucheInMindmap(state.activePaneIndex, regex, {
      behalteIndex: keepCurrent,
      beiAenderung: updateSearchCounter,
    });
    updateSearchCounter();
    return;
  }

  // 4T-000760: Raum-Suche. Der Lieferant arbeitet asynchron (Handbuch-Seiten
  // kommen per IPC), deshalb laeuft der Zaehler dem Tastendruck hinterher;
  // ueberholte Laeufe verwirft sucheImRaum selbst ueber seine Generation.
  // 4T-002129: Start und Vormerkung der Sprünge in search-run.js (starteRaumLauf).
  if (isRaumScope(search.scope)) {
    void starteRaumLauf(search, regex, keepCurrent, neuErmittlung, nachRaumLauf);
    // 4T-003051: Der Lauf steht jetzt aus; der Zähler sagt das, statt bis zum
    // Ergebnis einen älteren Stand zu zeigen.
    updateSearchCounter();
    return;
  }

  if (search.scope === 'source') {
    performSourceSearch(regex, prevIdx, moveCursor);
    return;
  }

  // Render-Pane: bisheriger DOM-Pfad.
  const container = getSearchContainer(search.scope);
  if (!container) {
    updateSearchCounter();
    return;
  }
  search.matches = highlightInContainer(container, regex);

  if (search.matches.length === 0) {
    search.currentIndex = -1;
    updateSearchCounter();
    return;
  }

  const startIdx =
    prevIdx >= 0 && prevIdx < search.matches.length ? prevIdx : findFirstVisibleMatchIndex();
  setCurrentMatch(startIdx, moveCursor);
}

// Source-Pane-Suche ueber CodeMirror-State. Treffer werden als Decorations
// in der EditorView gerendert, ueberleben CM-Re-Renders. Aktiver Treffer
// bekommt eine zusaetzliche orange Klasse.
export function performSourceSearch(regex, prevIdx, moveCursor = false) {
  const view = paneEditors[state.activePaneIndex];
  if (!view) {
    search.matches = [];
    search.currentIndex = -1;
    updateSearchCounter();
    return;
  }
  // W-19 (4T-000310): geteilter Voll-Text-Cache statt eigener Serialisierung
  // pro Such-Refresh (Entwicklungsrichtlinien §5).
  const doc = getDocText(view.state.doc);
  const matches = [];
  regex.lastIndex = 0;
  let m;
  while ((m = regex.exec(doc)) !== null) {
    if (m[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }
    matches.push({ from: m.index, to: m.index + m[0].length });
    if (matches.length >= MAX_MATCHES) break;
  }
  search.matches = matches;

  if (matches.length === 0) {
    search.currentIndex = -1;
    view.dispatch({ effects: clearSearchDecorations.of(null) });
    updateSearchCounter();
    return;
  }

  // Aktiven Index bestimmen: zuvor genutzter falls noch gueltig, sonst erster
  // sichtbarer Treffer (ab aktueller Scroll-Position).
  let startIdx = 0;
  if (prevIdx >= 0 && prevIdx < matches.length) {
    startIdx = prevIdx;
  } else {
    const top = view.scrollDOM.scrollTop;
    for (let i = 0; i < matches.length; i++) {
      const block = view.lineBlockAt(matches[i].from);
      if (block && block.bottom >= top) {
        startIdx = i;
        break;
      }
    }
  }
  setCurrentMatch(startIdx, moveCursor);
}

export function debouncedSearch() {
  stoppeEingabeDrossel(search);
  search.debounceTimer = setTimeout(() => {
    search.debounceTimer = null;
    performSearch();
  }, SEARCH_DEBOUNCE_MS);
}

// R5-01 (4T-000171): Debounced Re-Search nach Doc-Aenderungen, vom
// updateListener aufgerufen. Eigener Timer, damit das Tipp-Debounce der
// Suchleiste (debouncedSearch) unabhaengig bleibt.
export let searchRefreshTimer = null;
export function scheduleSearchRefresh() {
  if (searchRefreshTimer) clearTimeout(searchRefreshTimer);
  searchRefreshTimer = setTimeout(() => {
    searchRefreshTimer = null;
    refreshSearchIfVisible();
  }, SEARCH_DEBOUNCE_MS);
}

export function nextMatch() {
  // 4T-002129: Eine noch gedrosselte Eingabe gilt vor dem Sprung, nicht danach;
  // steht der Lauf eines Raums noch aus, wird der Sprung vorgemerkt.
  if (sprungVormerken(search, 1, performSearch)) return;
  // 4T-001893: In der Mindmap wandert F3 von Knoten zu Knoten, im Kreis.
  if (search.scope === 'mindmap') {
    naechsterMindmapTreffer();
    updateSearchCounter();
    return;
  }
  // 4T-000760: Im Raum-Scope laeuft F3 ueber die Seiten- bzw. Bereichsgrenze
  // hinweg; der Sprung selbst haengt am Sprung-Handler des Panels.
  // 4T-002107: Der erste Vorwärts-Sprung nach einer Neu-Ermittlung zeigt den
  // als aktuell markierten Treffer, erst der nächste geht weiter
  // (vorwaertsZiel in search-run.js). Der Sprung selbst setzt «angesprungen»:
  // im Dokument über setCurrentMatch, im Raum über springeZuTreffer.
  if (isRaumScope(search.scope)) {
    const treffer = naechsterRaumTreffer({ angesprungen: search.angesprungen });
    if (treffer) springeZuRaumTreffer(treffer);
    updateSearchCounter();
    return;
  }
  if (search.matches.length === 0) return;
  setCurrentMatch(vorwaertsZiel(search.currentIndex, search.matches.length, search.angesprungen));
}

export function prevMatch() {
  if (sprungVormerken(search, -1, performSearch)) return;
  if (search.scope === 'mindmap') {
    vorigerMindmapTreffer();
    updateSearchCounter();
    return;
  }
  if (isRaumScope(search.scope)) {
    const treffer = vorherigerRaumTreffer();
    if (treffer) springeZuRaumTreffer(treffer);
    updateSearchCounter();
    return;
  }
  if (search.matches.length === 0) return;
  const n = (search.currentIndex - 1 + search.matches.length) % search.matches.length;
  setCurrentMatch(n);
}

export function openSearchBar(opts = {}) {
  const { replaceMode = false } = opts;
  const els = getSearchEls();
  search.visible = true;
  search.replaceMode = !!replaceMode;
  els.bar.classList.toggle('replace-mode', !!replaceMode);
  setzeErsetzenModus(!!replaceMode);
  els.bar.hidden = false;
  els.input.focus();
  els.input.select();
  // Suche aktuellen Inhalt, falls Begriff schon vorhanden.
  if (search.query) {
    performSearch();
  } else {
    // R5-09 (4T-000171): Scope und Replace-Bedienbarkeit auch ohne Query
    // aktuell halten (performSearch laeuft hier nicht).
    search.scope = determineSearchScope();
    updateSearchScopeLabel();
    updateReplaceUiState();
  }
}

export function closeSearchBar() {
  const els = getSearchEls();
  search.visible = false;
  search.replaceMode = false;
  setzeErsetzenModus(false);
  // R5-04 (4T-000171): laufende Debounce-Timer stoppen, sonst laeuft
  // performSearch nach dem Schliessen weiter (Highlights + Scroll).
  stoppeEingabeDrossel(search);
  // clearTimeout(null) ist ohne Wirkung; die Abfrage davor entfällt deshalb.
  clearTimeout(searchRefreshTimer);
  searchRefreshTimer = null;
  els.bar.classList.remove('replace-mode');
  els.bar.hidden = true;
  closeRegexHelp();
  clearSearchHighlights();
  // 4T-000760: Auch den Raum-Bestand samt Trefferliste raeumen; das Panel
  // bleibt offen, zeigt aber seinen Leerzustand statt veralteter Treffer.
  leereRaumBestand(null);
  // 4T-000616 (Epic 3E-000116): Den Speicher-Vorrat des Bereichs im Hauptprozess
  // freigeben. Er haengt bewusst an der geoeffneten Suchleiste und nicht am
  // geoeffneten Bereich; wer nicht sucht, soll die Texte nicht im Speicher
  // halten. Der Cache auf Platte bleibt und traegt den naechsten Suchlauf.
  // Direkt ueber api statt ueber search-area.js: Jenes Modul importiert aus
  // diesem, ein Rueckimport ergaebe einen Modul-Zyklus.
  try {
    void api.releaseAreaSearch();
  } catch {
    /* Freigeben ist bestes Bemuehen; ein Fehlschlag kostet nur Speicher */
  }
  // 4T-000616: Ende der Such-Sitzung. Die naechste bestimmt ihre Anker-Datei
  // neu, also die Datei, welche die Trefferliste anfuehrt. Ueber ein
  // Dokument-Ereignis aus demselben Zyklus-Grund wie oben.
  document.dispatchEvent(new CustomEvent('scg:search-closed'));
  setInvalidRegex(false);
  updateSearchCounter();
}

// --- Ersetzen (4T-000007) -----------------------------------------------------
// Ersetzt den aktiven Treffer durch search.replacement. Bei Regex-Modus werden
// Backreferences ($1, $2 …) im Ersetzungstext ausgewertet. Voraussetzung:
// scope === 'source' und aktiver Tab im Edit-Modus (Source ist editierbar).
// R5-01 (4T-000171): Verifiziert, dass der Doc-Text an [from, to) noch ein
// vollstaendiger Treffer des aktuellen Suchmusters ist. Schutz gegen
// veraltete Offsets in einem Restfenster (z.B. Aenderung zwischen
// Invalidierung und Klick); bei Mismatch wird re-searcht statt ersetzt.
export function isStillFullMatch(matchText) {
  let regex;
  try {
    regex = buildRegex(search.query, search.useRegex, search.caseSensitive);
  } catch {
    return false;
  }
  regex.lastIndex = 0;
  const m = regex.exec(matchText);
  return !!m && m.index === 0 && m[0].length === matchText.length;
}

export function replaceCurrentMatch() {
  if (search.scope !== 'source') return;
  if (search.currentIndex < 0 || search.currentIndex >= search.matches.length) return;
  const tab = activeTab();
  if (!tab || !tab.editMode) return;
  const view = paneEditors[state.activePaneIndex];
  if (!view) return;
  const m = search.matches[search.currentIndex];
  const matchText = view.state.doc.sliceString(m.from, m.to);
  // R5-01: niemals blind alte Offsets dispatchen.
  if (!isStillFullMatch(matchText)) {
    performSearch();
    return;
  }
  const replaceText = computeReplacement(matchText);
  // 4T-000484 (Epic 3E-000088): userEvent-Annotation — der Ersetzen-Klick kommt
  // aus der Such-Leiste (kein Tipp-Ereignis im Editor); ohne Annotation
  // verschmilzt die Transaktion mit dem vorherigen Historien-Ereignis.
  // 'input.replace' ist der CodeMirror-Standard-Wert fuer Ersetzungen.
  view.dispatch({
    changes: { from: m.from, to: m.to, insert: replaceText },
    userEvent: 'input.replace',
  });
  // Doc geaendert -> der updateListener invalidiert search.matches (R5-01);
  // performSearch baut die Treffer neu auf und waehlt den ersten sichtbaren.
  performSearch();
}

// Alle Treffer in einer einzigen CodeMirror-Transaktion ersetzen (Strg+Z macht
// die Operation als Ganzes rueckgaengig). Iteriert in Reverse-Order, damit die
// Indizes konsistent bleiben.
// 4T-001526 (Epic 3E-000169): Der Lauf im Bereichs-Raum. Er wirkt auf die
// Auswahl der Trefferliste, nicht auf das offene Dokument, und rechnet die
// Liste danach neu (Entscheidung E7): Der Such-Vorrat kennt keine
// Invalidierung bei Datei-Aenderungen und zeigte sonst den Stand von vorher.
async function ersetzeImBereichsRaum() {
  let regex;
  try {
    regex = buildRegex(search.query, search.useRegex, search.caseSensitive);
  } catch {
    return;
  }
  // 4T-001526: Der Lauf kommt zur LAUFZEIT herein und nicht als Import am
  // Kopf. Ein statischer Import zoege search-ersetzen.js in die eingefrorene
  // Zyklus-Komponente des Renderers hinein (dieses Modul ist Teil von ihr,
  // und der Waechter scripts/lint-ordner-importe.js laesst sie nicht mehr
  // wachsen). Sachlich passt es: Der Lauf ist ein Knopfdruck, kein Ladevorgang.
  const { ersetzeAuswahlImBereich, ersetztHinweis } = await import('./search-ersetzen.js');
  const ergebnis = await ersetzeAuswahlImBereich({
    muster: regex.source,
    flags: regex.flags,
    ersetzung: search.replacement,
    regexModus: search.useRegex,
  });
  if (!ergebnis) {
    showStatusbarHint('', { text: t('areaReplace.nothingSelected'), duration: 1500 });
    return;
  }
  performSearch();
  const stellen = ergebnis.geaendert.reduce((summe, g) => summe + g.anzahl, 0);
  // 4T-002107: Text samt Einzahl-Form aus search-ersetzen.js (ersetztHinweis).
  const text = ersetztHinweis(stellen, ergebnis.geaendert.length);
  showStatusbarHint('', { text, duration: 2000 });
}

export function replaceAllMatches() {
  if (search.scope === 'area') {
    void ersetzeImBereichsRaum();
    return;
  }
  if (search.scope !== 'source') return;
  const tab = activeTab();
  if (!tab || !tab.editMode) return;
  const view = paneEditors[state.activePaneIndex];
  if (!view || search.matches.length === 0) return;
  // R5-01 (4T-000171): jeden Treffer gegen den aktuellen Doc-Stand
  // verifizieren; bei einem einzigen Mismatch Re-Search statt Replace.
  for (const m of search.matches) {
    if (!isStillFullMatch(view.state.doc.sliceString(m.from, m.to))) {
      performSearch();
      return;
    }
  }
  const changes = search.matches
    .slice()
    .reverse()
    .map((m) => {
      const matchText = view.state.doc.sliceString(m.from, m.to);
      return { from: m.from, to: m.to, insert: computeReplacement(matchText) };
    });
  const count = changes.length;
  // 4T-000484 (Epic 3E-000088): siehe replaceCurrentMatch — eigener Historien-
  // Eintrag; 'input.replace.all' ist der CodeMirror-Standard-Wert.
  view.dispatch({ changes, userEvent: 'input.replace.all' });
  // Counter im Statusbar-Hinweis (1.5 s)
  const text =
    count === 1
      ? t('search.replaceCountOne')
      : t('search.replaceCountMany').replace('{n}', String(count));
  showStatusbarHint('', { text, duration: 1500 });
  performSearch();
}

export function computeReplacement(matchText) {
  if (!search.useRegex) return search.replacement;
  try {
    const regex = buildRegex(search.query, true, search.caseSensitive);
    return matchText.replace(regex, search.replacement);
  } catch {
    return search.replacement;
  }
}

export function refreshSearchIfVisible(opts = {}) {
  if (!search.visible) return;
  // Nach DOM-Wechsel (Tab-/View-Wechsel, Reload) sind alte Mark-Refs detached.
  // currentIndex bleibt erhalten und wird in performSearch als prevIdx genutzt;
  // matches wird per clearSearchHighlights zurueckgesetzt.
  //
  // B-10 (4T-000904): Keiner der Aufrufer (Doc-Aenderung, Tab-Wechsel,
  // Ansichts-Wechsel, Render-Pipeline der Vorschau, Sprung ueber
  // Reiter-Grenzen) bewegt dabei den Cursor; die Markierung stellen die
  // Sprung-Wege selbst her (markiereOffeneRaumSeite, markiereOffeneDatei).
  // Wer es doch braucht, uebergibt moveCursor:true ausdruecklich.
  performSearch({ keepCurrent: true, ...opts });
}

// R5-09 (4T-000171): Ersetzen ist nur im Quellcode-Scope mit aktivem
// Edit-Modus wirksam (replaceCurrentMatch/replaceAllMatches returnen sonst).
// Statt still funktionsloser Buttons: deaktivieren und Grund als Tooltip.
// 4T-000760: In den Raum-Scopes bleibt Ersetzen abgeschaltet — Handbuch und
// Einstellungen sind schreibgeschuetzt (Abgrenzung des Epics 3E-000142). Der
// vorhandene Weg traegt das ohne Erweiterung: Er verlangt bereits den
// Quellcode-Scope, den kein Raum-Scope erfuellt.
// 4T-001526 (Epic 3E-000169): Der Bereichs-Raum ersetzt seit diesem Task
// ebenfalls — aber ueber die AUSWAHL der Trefferliste und nicht ueber den
// aktiven Treffer. Deshalb sind dort die Ersetzen-Zeile und «Alle ersetzen»
// frei, der Einzel-Ersatz aber nicht: Er waere ein zweiter Weg fuer dieselbe
// Sache, und der beschlossene ist die Auswahl je Fundstelle (E2, 4T-001525).
// Wer genau eine Stelle ersetzen will, laesst genau ihr Haekchen stehen.
export function updateReplaceUiState() {
  const els = getSearchEls();
  const tab = activeTab();
  const imDokument = search.scope === 'source' && !!(tab && tab.editMode);
  const imBereich = search.scope === 'area';
  const ersetzenMoeglich = imDokument || imBereich;
  els.btnReplace.disabled = !imDokument;
  els.btnReplaceAll.disabled = !ersetzenMoeglich;
  els.replaceInput.disabled = !ersetzenMoeglich;
  const gesperrt = t('search.replaceDisabledHint');
  els.btnReplace.title = imDokument
    ? t('search.btnReplaceTitle')
    : imBereich
      ? t('search.replaceSingleAreaHint')
      : gesperrt;
  els.btnReplaceAll.title = imBereich
    ? t('search.btnReplaceAllAreaTitle')
    : imDokument
      ? t('search.btnReplaceAllTitle')
      : gesperrt;
  els.replaceInput.title = ersetzenMoeglich ? '' : gesperrt;
}

export function bindSearchUi() {
  const els = getSearchEls();

  els.input.addEventListener('input', (e) => {
    // 4T-002129: Ein Eingabe-Ereignis ohne geänderten Begriff (etwa dasselbe
    // Wort über die Auswahl eingefügt) ist keine neue Anfrage; ein Lauf danach
    // würde den aktuellen Treffer ohne Grund auf den ersten setzen.
    if (e.target.value === search.query) return;
    search.query = e.target.value;
    debouncedSearch();
  });
  els.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) prevMatch();
      else nextMatch();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (isRegexHelpOpen()) closeRegexHelp();
      else closeSearchBar();
    }
  });

  els.btnPrev.addEventListener('click', () => {
    prevMatch();
    els.input.focus();
  });
  els.btnNext.addEventListener('click', () => {
    nextMatch();
    els.input.focus();
  });
  els.btnClose.addEventListener('click', () => closeSearchBar());
  els.btnHelp.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleRegexHelp();
  });

  els.btnCase.addEventListener('click', async () => {
    search.caseSensitive = !search.caseSensitive;
    els.btnCase.classList.toggle('active', search.caseSensitive);
    await persistSetting('searchCaseSensitive', search.caseSensitive);
    performSearch({ keepCurrent: true, neuErmittlung: true });
    els.input.focus();
  });
  els.btnRegex.addEventListener('click', async () => {
    search.useRegex = !search.useRegex;
    els.btnRegex.classList.toggle('active', search.useRegex);
    await persistSetting('searchUseRegex', search.useRegex);
    performSearch({ keepCurrent: true, neuErmittlung: true });
    els.input.focus();
  });

  // Ersetzen-Block: Eingabe + Enter + Buttons.
  els.replaceInput.addEventListener('input', (e) => {
    search.replacement = e.target.value;
  });
  els.replaceInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey || e.altKey) replaceAllMatches();
      else replaceCurrentMatch();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeSearchBar();
    }
  });
  els.btnReplace.addEventListener('click', () => {
    replaceCurrentMatch();
    els.input.focus();
  });
  els.btnReplaceAll.addEventListener('click', () => {
    replaceAllMatches();
    els.input.focus();
  });
}

export async function initSearchFromSettings() {
  const els = getSearchEls();
  const useRegex = await api.getSetting('searchUseRegex');
  const caseSensitive = await api.getSetting('searchCaseSensitive');
  search.useRegex = !!useRegex;
  search.caseSensitive = !!caseSensitive;
  els.btnRegex.classList.toggle('active', search.useRegex);
  els.btnCase.classList.toggle('active', search.caseSensitive);
}
