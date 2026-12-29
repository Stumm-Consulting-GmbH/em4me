// Live-Modus-Widgets, die ihren Inhalt über die Render-Pipeline erzeugen:
// Bild, Inline- und Block-Mathematik, Wiki-Embed und das generische
// Block-Widget samt Nachverarbeitung.
// 4T-000982 (Epic 3E-000196): aus live-deco.js herausgelöst. Alle Aufrufe der
// Nachverarbeitungs-Module laufen zur Laufzeit in toDOM bzw. _enhance; der
// Import-Graph bleibt damit in eine Richtung gerichtet.
'use strict';

import { WidgetType } from '@codemirror/view';

import { applyTranslations } from '../../i18n.js';
import { api } from '../app/api.js';
// K-10/R1-15 (4T-000186): Render-Pane-Nachverarbeitung fuer Block-Widgets
// (Laufzeit-Aufrufe in toDOM, kein top-level Wert-Zugriff — zyklenfest).
import { applyCodeCopyButtons, enhancePerspectiveTableSorting } from '../render-mermaid.js';
import { applyWikiEmbedsIfPresent } from '../render-mermaid.js';
// 4T-000355 (Epic 3E-000065): perspective-query-Befüllung im Live-Block-Widget
// (Laufzeit-Aufruf in _enhance, zyklenfest — importiert nur api und i18n).
import { applyFrontmatterQueriesIfPresent } from '../query/frontmatter-query-view.js';
// 4T-000435 (Epic 3E-000081): Journal-Navigation im Live-Block-Widget
// (Laufzeit-Aufruf in _enhance, zyklenfest — Klick-Ziel per dynamic import).
import { applyJournalNavIfPresent } from '../calendar/journal-nav-view.js';
// 4T-001064 (Epic 3E-000212): Journal-Timeline-Block im Live-Widget befüllen.
import { applyJournalTimelineIfPresent } from '../calendar/journal-timeline-view.js';
// 4T-000412 (Epic 3E-000078): Skript-Blöcke im Live-Modus (Widget-Nachverarbeitung).
import { applyPerspectiveScriptsIfPresent } from '../query/perspective-script-view.js';
// 4T-000418 (Epic 3E-000079): Perspective-Datatable-Lokalisierung im Live-
// Block-Widget (zyklenfest — importiert nur i18n).
import { applyPerspectiveDatatablesIfPresent } from '../query/perspective-datatable-view.js';
// 4T-000512 (Epic 3E-000092): Ereignis-Fence im Live-Widget (Lokalisierung,
// Differenz-Spalte, Editor-Bindung).
import { applyPerspectiveEventsIfPresent } from '../events/events-view.js';
import { bindPerspectiveEventsEditor } from '../events/events-editor.js';
import { applyPerspectiveEventsViewStates } from '../events/events-view-state.js';
// 4T-000419 (Epic 3E-000079): Grid-Editor auch im Live-Widget (Laufzeit-
// Zugriffe im Handler, zyklenfest). 4T-000420: plus Ansichts-Zustand.
import {
  bindPerspectiveDatatableEditor,
  applyPerspectiveDatatableViewStates,
} from '../query/perspective-datatable-editor.js';
// 4T-001344 (Epic 3E-000239): Klick-Pfad der gerenderten Pipe-Tabelle
// (Laufzeit-Aufruf in _enhance, zyklenfest — importiert nur den geteilten
// Tabellen-Kern und die View-Aufloesung).
import { bindLiveTableCellClicks } from './live-table-klick.js';
// 4T-001952: Klick-Weg der Perspective-Tabelle, öffnet den Block als Quelltext.
import { bindLivePerspectiveTableClicks } from './live-perspective-klick.js';
// 4T-002342 (Epic 3E-000365): Treffer der Suche in den Zellen der Tabelle.
import { trefferSchluessel, zeichneTabellenTreffer } from './live-table-treffer.js';
// 4T-001668 (Epic 3E-000287): Zugang und Klapp-Zustand des Canvas-Blocks im
// Live-Widget (Entscheidung E8). Das Modul importiert selbst kein
// Renderer-Modul und bildet deshalb keinen Ordner-Zyklus.
import { applyCanvasBlocks } from '../canvas/canvas-block-zustand.js';
// 4T-001792 (Epic 3E-000255): Zugang von der Datensatz-Zeile zu den
// Änderungsbelegen; das Modul bekommt seine Umgebung von app-init.js.
import { applyRecordRowAccess } from '../database/datensatz-zeilen-zugang.js';
// 4T-002021 (Epic 3E-000192): Der eine Schritt der Diagramme im Live-Widget
// (Laufzeit-Aufruf in _enhance; das Modul importiert keins der Live-Module).
import { applyPerspectiveChartsIfPresent } from '../charts/chart-view.js';
// 4T-002518 (Epic 3E-000402): Dashboard im Widget, nach dem Einhängen eingerichtet.
import { richteDashboardWidgetEin } from '../dashboard/dashboard-live.js';
import { state } from '../app/app-state.js';
import { bildDoppelklickDurchlassen, liveBlockCacheGet, liveBlockCacheSet } from './live-shared.js';
// 4T-002023 (Epic 3E-000192): Höhen-Meldung der Widgets, die nach dem Einhängen
// asynchron nachladen (Diagramm zu einem anderen Dokument, Einbettung).
import { beobachteWidgetHoehe, loeseWidgetHoehenBeobachtung } from './live-widget-hoehe.js';
import {
  bindTabellenVerweisKlicks,
  bindFrontmatterQueryClicks,
  bindTocKlicks,
} from './live-interaction.js';

// 4T-000084 (Epic 3E-000014): Bilder-Widget. Inline-Replace eines
// `![alt](url)`-Ranges durch ein `<img>`-Element. Pfad-Aufloesung
// laeuft ueber api.renderMarkdown (das resolveImagesForBase im preload
// aufruft) — konsistent mit der Render-Pane, keine doppelte Pfad-Logik
// im Renderer. eq() vergleicht alt, url und basePath.
//
// 4T-000198 (Epic 3E-000017): erweitert um opts {sourceText, standalone}.
// sourceText rendert den Original-Quelltext (noetig fuer das `=WxH`-
// Groessen-Suffix, das Lezer nicht als Image-Bestandteil parst);
// standalone steuert die Figure-Uebernahme: nur wenn das Bild im Doc
// allein im Absatz steht, wird das <figure> (inkl. <figcaption>) aus dem
// Render-Output uebernommen — der isoliert gerenderte Markdown-String
// stuende sonst IMMER allein und implicit-figures wuerde Fliesstext-
// Bilder im Live-Modus faelschlich zur Figure machen.
export class ImageWidget extends WidgetType {
  constructor(alt, url, basePath, opts) {
    super();
    this.alt = alt || '';
    this.url = url || '';
    this.basePath = basePath || '';
    this.sourceText = (opts && opts.sourceText) || '';
    this.standalone = !!(opts && opts.standalone);
    // 4T-003253: Ziel des Verweises um das Bild, leer ohne Verweis.
    this.verweis = (opts && opts.verweis) || '';
  }
  eq(other) {
    return (
      other instanceof ImageWidget &&
      other.alt === this.alt &&
      other.url === this.url &&
      other.basePath === this.basePath &&
      other.sourceText === this.sourceText &&
      other.standalone === this.standalone &&
      other.verweis === this.verweis
    );
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-live-image';
    // Bracket-Escape im Alt-Text waere bei direkter Wiedereinsetzung als
    // Markdown gefaehrlich. Da wir nur die Visualisierung brauchen,
    // strippen wir potentiell brechende Zeichen statt zu escapen.
    const safeAlt = this.alt.replace(/[\]\\]/g, '');
    const md = this.sourceText || `![${safeAlt}](${this.url})`;
    try {
      const html = api.renderMarkdown(md, this.basePath);
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      if (this.verweis) this._umschliesse(tmp.querySelector('img'));
      if (this.standalone) {
        const fig = tmp.querySelector('figure');
        if (fig) {
          span.appendChild(fig);
          return span;
        }
      }
      const img = tmp.querySelector('img');
      if (img) {
        span.appendChild(img.closest('[data-live-link-href]') || img);
        return span;
      }
    } catch (err) {
      console.warn('ImageWidget Render-Fehler:', err);
    }
    span.textContent = md;
    return span;
  }
  // 4T-003253: Der Verweis steht wie im Fließtext als Auszeichnung für den
  // Klick-Behandler, nicht als `<a>`: Der Editor folgt keinem Browser-Verweis.
  _umschliesse(img) {
    if (!img) return;
    const huelle = document.createElement('span');
    huelle.className = 'cm-live-link';
    huelle.dataset.liveLinkHref = this.verweis;
    huelle.dataset.liveLinkWikilink = 'false';
    img.replaceWith(huelle);
    huelle.appendChild(img);
  }
  // 4T-001925: Der Doppelklick auf das Bild erreicht den Editor und öffnet es im
  // Standardprogramm; alle übrigen Ereignisse bleiben ignoriert.
  ignoreEvent(event) {
    if (this.verweis && event.type === 'mousedown' && event.target.tagName === 'IMG') return false;
    return !bildDoppelklickDurchlassen(event);
  }
}

// 4T-000084: Inline-Math-Widget. Ein `$x$`-Range wird inline durch das
// KaTeX-gerenderte `<span class="katex">`-Element ersetzt. Rendering
// laeuft ueber api.renderMarkdown — markdown-it-katex hat seine eigene
// Dollar-Heuristik (4T-000022) und die Heuristik im Pre-Pass-Pattern hier
// ist die schnelle Vorab-Filterung. Wenn markdown-it-katex den Treffer
// am Ende nicht akzeptiert (kein .katex-Knoten im Output), faellt
// toDOM auf die Quelle zurueck — der Live-Modus sieht in diesem Edge-
// Fall optisch genauso aus wie der Source-Modus.
export class MathInlineWidget extends WidgetType {
  constructor(source, basePath) {
    super();
    this.source = source;
    this.basePath = basePath || '';
  }
  eq(other) {
    return (
      other instanceof MathInlineWidget &&
      other.source === this.source &&
      other.basePath === this.basePath
    );
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-live-math-inline';
    try {
      const html = api.renderMarkdown(this.source, this.basePath);
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      const katex = tmp.querySelector('.katex-display') || tmp.querySelector('.katex');
      if (katex) {
        span.appendChild(katex);
        return span;
      }
    } catch (err) {
      console.warn('MathInlineWidget Render-Fehler:', err);
    }
    span.textContent = this.source;
    return span;
  }
  ignoreEvent() {
    return true;
  }
}

// 4T-000084: KaTeX-Block-Widget. Mehrzeiliger `$$…$$`-Block wird durch ein
// `<div class="katex-display">` ersetzt. block: true im Decoration.replace
// macht das Widget zu einem eigenen Block-Element, das mehrere Zeilen
// ersetzt. Cursor in irgendeiner Block-Zeile klappt die Quelle auf
// (siehe blockIsActive-Logik in buildLivePreviewDecorations).
//
// lineBreaks/estimatedHeight bewusst NICHT ueberschrieben — CM6 misst
// die echte Hoehe nach Mount, der Default lineBreaks=0 entspricht der
// visuellen Hoehe eines einzelnen KaTeX-Display-Elements.
export class MathBlockWidget extends WidgetType {
  constructor(source, basePath) {
    super();
    this.source = source;
    this.basePath = basePath || '';
  }
  eq(other) {
    return (
      other instanceof MathBlockWidget &&
      other.source === this.source &&
      other.basePath === this.basePath
    );
  }
  toDOM() {
    const div = document.createElement('div');
    div.className = 'cm-live-math-block';
    try {
      const html = api.renderMarkdown(this.source, this.basePath);
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      const display = tmp.querySelector('.katex-display') || tmp.querySelector('.katex');
      if (display) {
        div.appendChild(display);
        return div;
      }
    } catch (err) {
      console.warn('MathBlockWidget Render-Fehler:', err);
    }
    div.textContent = this.source;
    return div;
  }
  ignoreEvent() {
    return true;
  }
}

// 4T-000084: Wiki-Embed-Widget. toDOM() schickt den `![[...]]`-Quelltext
// durch api.renderMarkdown — der Output enthaelt entweder ein direktes
// `<img class="wiki-embed">` (Bilder) oder ein Platzhalter-`<span
// class="wiki-embed" data-...>`, das vom bestaehenden Async-Resolver
// applyWikiEmbedsIfPresent zu einem konkreten Embed-Inhalt aufgeloest
// wird (Markdown-Inline, PDF, Other). Konsistent zur Render-Pane.
export class WikiEmbedWidget extends WidgetType {
  constructor(source, basePath) {
    super();
    this.source = source;
    this.basePath = basePath || '';
  }
  eq(other) {
    return (
      other instanceof WikiEmbedWidget &&
      other.source === this.source &&
      other.basePath === this.basePath
    );
  }
  toDOM() {
    const container = document.createElement('span');
    container.className = 'cm-live-embed';
    try {
      const html = api.renderMarkdown(this.source, this.basePath);
      container.innerHTML = html;
      // Falls markdown-it einen Wrapping-Paragraph eingesetzt hat, dessen
      // Inhalt nach oben heben (sauberere Inline-Darstellung).
      const onlyChild = container.children.length === 1 ? container.children[0] : null;
      if (onlyChild && onlyChild.tagName === 'P') {
        const inner = onlyChild.innerHTML;
        container.innerHTML = inner;
      }
      // Async-Resolver fuer Platzhalter-Spans (Markdown-/PDF-/Other-Embeds).
      // applyWikiEmbedsIfPresent traversiert .wiki-embed-Spans im Container
      // und ersetzt sie durch konkrete Embed-Inhalte.
      if (this.basePath && typeof applyWikiEmbedsIfPresent === 'function') {
        // 4T-002023 (Epic 3E-000192, Entscheidung W9): Die Einbettung ändert ihre
        // Höhe nach dem Einhängen — beim ersten Auflösen und seitdem bei jedem
        // Auffrischen an Ort und Stelle (anderes Fenster, Änderung von außen).
        // Sie meldet das dem Editor selbst (Entwicklungsrichtlinien, Kapitel 10).
        beobachteWidgetHoehe(container);
        applyWikiEmbedsIfPresent(container, this.basePath).catch((err) => {
          console.warn('WikiEmbedWidget Async-Resolver-Fehler:', err);
        });
      }
    } catch (err) {
      console.warn('WikiEmbedWidget Render-Fehler:', err);
      container.textContent = this.source;
    }
    return container;
  }
  // 4T-002023: Der Höhen-Beobachter hängt am DOM (live-widget-hoehe.js) und wird
  // getrennt, wenn das Tile samt DOM fällt.
  destroy(dom) {
    loeseWidgetHoehenBeobachtung(dom);
  }
  // 4T-001925: wie beim ImageWidget — eine Bild-Einbettung und ein Bild in einer
  // eingebetteten Notiz öffnen per Doppelklick im Standardprogramm.
  ignoreEvent(event) {
    return !bildDoppelklickDurchlassen(event);
  }
}

// 4T-001801: Inhalte, mit denen ein Block-Widget nach dem Einhängen noch
// seine Höhe ändert. Jeder steht hier, weil eine Messung ihn als betroffen
// ausgewiesen hat, die ersten sieben an der gebauten Programmdatei (Versatz der Zeile unter
// dem Block im kurzen Dokument): Abfrage 114,14 px, Skript mit mehrzeiliger
// Ausgabe 295,25 px, Journal-Navigation und Journal-Zeitleiste je 19,19 px,
// Dashboard 159,50 px, Canvas-Block am Klapp-Griff −75,37 px, Ereignisse
// 38,09 px. Dazu die Datentabelle (30,39 px nach dem Öffnen ihrer
// Filter-Zeile, gemessen am Quellstand) und das Diagramm, das auf ein anderes
// Dokument wartet (4T-002023). Ohne Versatz gemessen und deshalb bewusst nicht
// hier: Tabelle mit Bild (0,00 px). Ein neuer Inhalt kommt nur mit
// Messwert in die Liste (Entwicklungsrichtlinien, Kapitel 10).
const NACHTRAEGLICH_HOEHER_ODER_NIEDRIGER = [
  '.perspective-chart[data-chart-state="pending"]',
  '.perspective-query',
  '.perspective-script',
  '.perspective-journal-nav',
  '.perspective-journal-timeline',
  '.perspective-dashboard',
  '.perspective-canvas',
  '.perspective-events',
  '.perspective-datatable',
].join(', ');

// 4T-000088 (Epic 3E-000014): Generisches Block-Widget fuer Markdown-Inhalt,
// der durch die preload-Pipeline gerendert wird. Deckt Pipe-Tabellen,
// Perspective-Tabellen (via Fenced-Code mit Info-Tag) und Fenced-Code mit Syntax-
// Highlighting ab. KaTeX-Block hat eine eigene Klasse (MathBlockWidget),
// weil dort spezifisch der .katex-display-Knoten aus dem HTML-Output
// extrahiert wird.
//
// Cache-Integration: pro Widget-Instanz wird der vom Pre-Pass berechnete
// cacheKey im toDOM() geprueft. Cache-Hit → DOM clonen und zurueckgeben;
// Cache-Miss → api.renderMarkdown aufrufen, Output speichern und klonen.
// Bei reinem Tippen ausserhalb des Blocks aendert sich der Quelltext
// nicht, eq() bleibt gleich, Widget-Re-Build entfaellt; bei Block-
// Aenderungen springt der cacheKey, neuer Cache-Eintrag.
export class MarkdownBlockWidget extends WidgetType {
  // 4T-001547 (Epic 3E-000251): `docPrefix` ist der Frontmatter-Block der Datei,
  // und er ist die Ausnahme, nicht die Regel.
  //
  // **Warum es ihn braucht.** Dieses Widget rendert einen Block **isoliert** —
  // es reicht genau seinen Quelltext an die Pipeline. Für jedes bisherige
  // Konstrukt genügt das, weil es sich selbst erklärt. Der Datensatz-Block der
  // Datenbank tut das nicht: Seine Spalten stehen nach E3.2 in der Definition
  // im Frontmatter derselben Datei, und ohne sie wäre er im Änderungs-Modus
  // eine Folge unbenannter Werte, während er in der Lese-Ansicht als Tabelle
  // erscheint. Wer den Vorspann mitgibt, bekommt dieselbe Pipeline mit
  // demselben Ergebnis; der Frontmatter-Block selbst wird dabei unterdrückt.
  //
  // Gesetzt wird er nur dort, wo ein Konstrukt ihn braucht (live-block-field.js),
  // damit kein anderes Konstrukt sein Render-Ergebnis unbemerkt ändert.
  //
  // 4T-002021 (Epic 3E-000192): `dokumentText` ist der Text, in dem ein
  // Diagramm seine Tabelle sucht — allein die genannte Tabelle samt
  // Namens-Zeile (live-chart-vorspann.js). Anders als `docPrefix` wird er NICHT
  // mit gerendert: Die Tabelle erscheint im Widget des Diagramms nicht.
  //
  // 4T-002055 (Epic 3E-000360): `dokLaenge` ist die Länge des ersetzten
  // Bereichs im Dokument. Bei einer Tabelle in einem Zitat ist `source` ohne
  // die Zitat-Präfixe und damit kürzer; der Klick-Pfad braucht beide.
  //
  // 4T-002342 (Epic 3E-000365): `treffer` sind die Treffer der Suche im
  // Block-Text einer Pipe-Tabelle ({ von, bis, aktuell }). Sie gehen in die
  // Gleichheit ein: Ein neuer Stand der Treffer baut das Widget neu, eine
  // veraltete Hervorhebung bleibt damit nie stehen. Gezeichnet werden sie auf
  // dem eingehängten Baum, nie im Zwischenspeicher der Tabelle.
  //
  // 4T-002558 (Epic 3E-000390): `tocQuelle` sind die Überschriften des Dokuments
  // für den Inhaltsverzeichnis-Block (live-toc.js), `null` bei jedem anderen
  // Block. Sie geht als Option an die Pipeline (plugins/toc.js) und nicht in den
  // gerenderten Text; ihr Stand steckt im Schlüssel.
  //
  // 4T-003251 (Epic 3E-000498): `definitionen` sind die Verweis-Ziele, Fußnoten
  // und Abkürzungen des Dokuments, die der Block benutzt (live-definitionen.js);
  // auch sie gehen als Option an die Pipeline, ihr Stand steckt im Schlüssel.
  constructor(
    source,
    basePath,
    cacheKey,
    docPrefix,
    dokumentText,
    dokLaenge,
    treffer,
    tocQuelle,
    definitionen,
  ) {
    super();
    this.source = source;
    this.basePath = basePath || '';
    this.cacheKey = cacheKey;
    this.docPrefix = docPrefix || '';
    this.dokumentText = dokumentText || '';
    this.dokLaenge = dokLaenge ?? String(source).length;
    this.treffer = treffer || [];
    this.trefferSchluessel = trefferSchluessel(this.treffer);
    this.tocQuelle = tocQuelle ?? null;
    this.definitionen = definitionen ?? null;
  }
  eq(other) {
    return (
      other instanceof MarkdownBlockWidget &&
      other.source === this.source &&
      other.basePath === this.basePath &&
      other.cacheKey === this.cacheKey &&
      other.docPrefix === this.docPrefix &&
      other.dokumentText === this.dokumentText &&
      other.dokLaenge === this.dokLaenge &&
      other.trefferSchluessel === this.trefferSchluessel &&
      other.tocQuelle === this.tocQuelle
    );
  }
  toDOM() {
    const container = document.createElement('div');
    // 'markdown-body' bringt Tabellen-, Code- und allgemeine Render-Pane-
    // Styles in den Editor-Kontext, damit Tabellen und Fenced-Code im
    // Live-Modus optisch identisch zur Render-Pane wirken.
    container.className = 'cm-live-block markdown-body';
    const cached = liveBlockCacheGet(this.cacheKey);
    if (cached) {
      container.appendChild(cached.cloneNode(true));
      this._enhance(container);
      return container;
    }
    try {
      // 4T-001547: Mit Vorspann rendert die Pipeline denselben Block mit dem
      // Wissen seiner Datei; der Frontmatter-Block selbst bleibt unsichtbar,
      // sonst stuende er in jedem Widget noch einmal.
      // 4T-002558: Der Inhaltsverzeichnis-Block bekommt dazu die Überschriften.
      const html =
        this.docPrefix || this.tocQuelle !== null || this.definitionen
          ? api.renderMarkdown(this.docPrefix + this.source, this.basePath, {
              frontmatterBlock: false,
              tocQuelle: this.tocQuelle ?? undefined,
              definitionen: this.definitionen ?? undefined,
            })
          : api.renderMarkdown(this.source, this.basePath);
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      // markdown-it wickelt Inhalte ggf. in <p>. Bei Tabellen liegt das
      // <table> direkt im Output (kein <p>); bei Fenced-Code direkt
      // <pre><code>. Wir nehmen den ersten relevanten Knoten und cachen
      // dessen Clone.
      // 4T-000418: .perspective-datatable VOR table — der Wrapper (mit den
      // data-dt-Attributen fuer den Grid-Editor) liegt in Dokument-
      // Reihenfolge vor seiner inneren Tabelle und gewinnt damit.
      // 4T-000512 (Epic 3E-000092): .perspective-events ebenso VOR table —
      // ohne den Wrapper verlöre das Live-Widget data-ev-Attribute
      // (Fence-Zuordnung, Stichtag), Formularzeile und Differenz-Spalte
      // (PO-Befund C1 vom 2026-07-15).
      // 4T-001668 (Epic 3E-000287): .perspective-canvas ebenso VOR table und
      // pre — der Block trägt seine Stellen-Attribute am Wrapper, und ohne ihn
      // verlöre das Live-Widget Kopfzeile, Zugang und Klapp-Griff.
      // 4T-001547 (Epic 3E-000251): .perspective-records aus demselben Grund
      // VOR table — ohne den Wrapper verlöre das Live-Widget die Zuordnung zur
      // Fence und den Fenster-Hinweis.
      // 4T-002021 (Epic 3E-000192): .perspective-chart ebenso — der Container
      // trägt den Block-Inhalt im Attribut und ist leer, bis er gezeichnet ist.
      // 4T-002558: .toc-block zuerst — seine Einträge können Formeln und Code
      // tragen, die sonst als Treffer gälten.
      const child =
        tmp.querySelector(
          '.perspective-dashboard, .toc-block, .perspective-chart, .perspective-events, ' +
            '.perspective-datatable, ' +
            '.perspective-canvas, .perspective-records, table, pre, .katex-display, .katex',
        ) || tmp.firstElementChild;
      if (child) {
        liveBlockCacheSet(this.cacheKey, child);
        container.appendChild(child.cloneNode(true));
        this._enhance(container);
        return container;
      }
    } catch (err) {
      console.warn('MarkdownBlockWidget Render-Fehler:', err);
    }
    container.textContent = this.source;
    return container;
  }
  // K-10/R1-15 (4T-000186): Nachverarbeitung wie im Render-Pane (Copy-
  // Buttons, Callout-Default-Titel-Uebersetzung, Tabellen-Sortierung). Laeuft
  // nach JEDEM Einhaengen — auch beim Cache-Klon, weil cloneNode die
  // Event-Listener verliert; der Cache selbst bleibt unbehandelt.
  _enhance(container) {
    try {
      applyCodeCopyButtons(container);
      applyTranslations(container);
      enhancePerspectiveTableSorting(container);
      // 4T-001344 (Epic 3E-000239): Klick in eine gerenderte Pipe-Tabelle setzt
      // die Schreibmarke in die getroffene Zelle. Nur fuer klassische
      // Pipe-Tabellen — der Cache-Schluessel des Pre-Passes traegt die
      // Unterscheidung gegen Perspective-Tabellen und Fenced-Code.
      if (String(this.cacheKey || '').startsWith('table:')) {
        zeichneTabellenTreffer(container, this.source, this.treffer);
        bindLiveTableCellClicks(container, this.source, this.dokLaenge);
      }
      // 4T-001952: Klick in eine Perspective-Tabelle öffnet den Block in der
      // Quellzeile der Zelle.
      if (String(this.cacheKey || '').startsWith('perspective-table:')) {
        bindLivePerspectiveTableClicks(container, this.source);
      }
      // 4T-000355: perspective-query-Platzhalter im Live-Modus befüllen. Läuft
      // bei jedem Einhängen (auch Cache-Klon), sodass die Liste aktuell ist;
      // No-op bei anderen Block-Widgets. basePath aus dem Widget.
      // 4T-002518: Dashboards (Befüllungs-Schritt, Filter, Ordnungszahl aus der
      // Stelle des Widgets); ihre Kacheln befüllt der Schritt selbst.
      richteDashboardWidgetEin(container, this.basePath, state);
      applyFrontmatterQueriesIfPresent(container, this.basePath);
      // 4T-000435 (Epic 3E-000081): Journal-Navigation im Live-Widget befüllen
      // (Listener pro Mount frisch; ignoreEvent hält die CM-Handler fern).
      applyJournalNavIfPresent(container, this.basePath);
      // 4T-001064 (Epic 3E-000212): Timeline-Block im Live-Widget aufbauen
      // (No-op bei anderen Block-Widgets; Aufbau pro Mount wie oben).
      applyJournalTimelineIfPresent(container, this.basePath);
      // 4T-000412 (Epic 3E-000078): Skript-Blöcke im Live-Widget ausführen bzw.
      // als Quelltext zeigen (No-op bei anderen Block-Widgets).
      applyPerspectiveScriptsIfPresent(container, this.basePath);
      // 4T-000409 (Epic 3E-000077): Klick-Pfad der Treffer direkt am Container —
      // ignoreEvent() dieses Widgets hält die zentralen CM-Handler fern.
      bindFrontmatterQueryClicks(container);
      // 4T-000418: Datatable-Fehler-/Limit-Texte lokalisieren (No-op sonst).
      applyPerspectiveDatatablesIfPresent(container);
      // 4T-000419: Grid-Editor im Live-Widget (Container ist pro Mount neu).
      bindPerspectiveDatatableEditor(container);
      // 4T-002014 (Epic 3E-000332): Verweise und Schlagworte in den Zellen der
      // Datentabelle folgen dem Klick; ignoreEvent() hält den allgemeinen
      // Klick-Pfad des Live-Modus fern (No-op bei anderen Block-Widgets).
      // 4T-003266: ebenso die Verweise in den Zellen einer Perspective-Tabelle.
      bindTabellenVerweisKlicks(container);
      // 4T-002558 (Epic 3E-000390): Einträge des Inhaltsverzeichnis-Blocks
      // springen zur Überschrift (No-op bei anderen Block-Widgets).
      bindTocKlicks(container);
      // 4T-000420: Ansichts-Zustand nach jedem Widget-Mount wiederanwenden.
      applyPerspectiveDatatableViewStates(container);
      // 4T-000512 (Epic 3E-000092): Ereignis-Fence im Live-Widget lokalisieren
      // und Editor binden (No-op bei anderen Block-Widgets).
      applyPerspectiveEventsIfPresent(container);
      bindPerspectiveEventsEditor(container);
      // 4T-000513: Ansichts-Zustand nach jedem Widget-Mount wiederanwenden.
      applyPerspectiveEventsViewStates(container);
      // 4T-001668 (Epic 3E-000287): Zugang zur Canvas-Ansicht und Klapp-Zustand
      // des Canvas-Blocks. Der Zugang bindet seinen eigenen Klick-Pfad, weil
      // ignoreEvent() dieses Widgets die zentralen CM-Handler fernhält — und
      // er hält den Schreibpunkt fest, damit der Block beim Klick nicht zum
      // Klartext aufklappt (AK5).
      applyCanvasBlocks(container);
      // 4T-001792 (Epic 3E-000255): Zugang von der Datensatz-Zeile zu den
      // Änderungsbelegen (No-op bei anderen Block-Widgets). Er bindet seinen
      // eigenen Klick-Pfad, weil ignoreEvent() dieses Widgets die zentralen
      // CM-Handler fernhält, und hält beim Maus-Klick den Schreibpunkt fest,
      // damit der Block nicht zum Quelltext aufklappt. Der Lauf bei JEDEM
      // Einhängen ist hier doppelt nötig: Der Cache-Klon verliert die Zuhörer,
      // und er bringt das Markup mit lauter tabindex="-1" zurück, also ohne den
      // einen Tabulator-Stopp der Tabelle (Bauplan Z5).
      applyRecordRowAccess(container);
      // 4T-002021 (Epic 3E-000192): Diagramm auflösen und zeichnen (No-op bei
      // anderen Block-Widgets). Gezeichnet wird synchron, bevor der Editor das
      // Widget einhängt und misst; die Höhe steht damit nach dem Bau-Schritt.
      applyPerspectiveChartsIfPresent(container, this.basePath, {
        dokumentText: this.dokumentText,
        art: 'live',
      });
      // 4T-002023, 4T-001801: Trägt der Block einen Inhalt, der nach dem
      // Einhängen wächst oder schrumpft, meldet das Widget seine Höhe selbst
      // (Entwicklungsrichtlinien, Kapitel 10: «ja»). Ein Aufruf für alle; je
      // DOM-Element hängt höchstens ein Beobachter (live-widget-hoehe.js).
      if (container.querySelector(NACHTRAEGLICH_HOEHER_ODER_NIEDRIGER)) {
        beobachteWidgetHoehe(container);
      }
    } catch (err) {
      console.warn('MarkdownBlockWidget Nachverarbeitung fehlgeschlagen:', err);
    }
  }
  // 4T-002023, 4T-001801: Gegenstück zur Höhen-Beobachtung; ohne Beobachter
  // wirkungslos.
  destroy(dom) {
    loeseWidgetHoehenBeobachtung(dom);
  }
  // 4T-001925: Ein Bild in einer Tabelle oder einem anderen Block öffnet per
  // Doppelklick im Standardprogramm; alle übrigen Ereignisse bleiben bei den
  // eigenen Klick-Pfaden des Blocks.
  ignoreEvent(event) {
    return !bildDoppelklickDurchlassen(event);
  }
}
