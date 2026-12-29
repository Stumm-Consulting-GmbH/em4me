// 4T-000179 (Epic 3E-000039): aus src/main/preload.js extrahiert.
// Markdown-Pipeline: md (Viewer, html:false) und mdPortable (html:true mit
// P-02-Whitelist-Sanitizer), Plugin-Verkabelung in Original-Reihenfolge,
// perspective-table-Fence-Hook und der Portable-Konverter. Electron-frei: das
// Modul ist ohne Electron/DOM ladbar (der DOMParser im Block-Sanitizer
// wird erst im Aufruf referenziert und faellt in Node auf Escaping zurueck).
//
// 4T-000292 (Epic 3E-000052): Der Instanz-Aufbau ist in buildPipelines(enabled)
// parametrisiert. configureExtensions(disabledIds) baut beide Instanzen mit
// dem aktiven Plugin-Satz neu auf (Erweiterungs-Registry in
// src/shared/extensions/extensions.js; Schalt-Zustand kommt wie bei
// configureTaskStates von aussen — Renderer beim App-Start und bei jedem
// extensions:changed-Broadcast). Default ist alles eingeschaltet, damit
// Unit-/Snapshot-Tests deterministisch ohne Store laufen. Die Exporte
// md/mdPortable werden beim Neuaufbau neu zugewiesen; Konsumenten
// (perspective-table.js) greifen lazy per require('./markdown.js').md zu
// und sehen immer die aktuelle Instanz.
'use strict';

const MarkdownIt = require('markdown-it');
const taskLists = require('markdown-it-task-lists');
const markdownItAnchor = require('markdown-it-anchor');
const markdownItKatex = require('@vscode/markdown-it-katex').default;
const markdownItFootnote = require('markdown-it-footnote');

const { escapeHtml, githubLikeSlug } = require('./slug.js');
const { extractFrontmatter } = require('./frontmatter.js');
const { istPortablerExport } = require('./portabel-vermerk.js');
const { titelbildAngaben, titelbildHtml } = require('./titelbild.js'); // 4T-002630
// 4T-001547 (Epic 3E-000251): Der Datensatz-Block ist das erste Konstrukt,
// dessen Bedeutung AUSSERHALB seiner Fence steht — die Spalten stehen in der
// Definition im Frontmatter derselben Datei (E3.2). Die Pipeline liest sie
// deshalb einmal je Render-Lauf und reicht sie über env durch, nach dem Muster
// von env.headingNumbering.
const { parseTableDefinition, istKarteiForm } = require('../database/table-definition.js');
const { parseRecordBlock, RECORD_FENCE } = require('../database/record-block.js');
const { renderRecordsFence } = require('./perspective-records-html.js');
const { effectiveDisabledSet } = require('../extensions/extensions-core.js');
// 4T-002449 (Epic 3E-000378): Schalter-Stand des Funktions-Katalogs im Vorlade-Skript.
const { setDisabledFunctionExtensions } = require('../query/query-functions.js');
// 4T-001777: Die Auflösung der Beschriftungen, die Ausgabe-Wege selbst
// beisteuern, liegt als eigener Gegenstand in `portable-labels.js`.
const { portableLabels } = require('./portable-labels.js');
const {
  sourceLineMapperPlugin,
  headingNumbersPlugin,
  listRestartPlugin,
  wikiLinksPlugin,
  wikiEmbedsPlugin,
  tagsPlugin,
  blockAnchorsPlugin,
  blockAnkerAmZaun,
  calloutsPlugin,
  lineBlocksPlugin,
  customContainersPlugin,
  superscriptPlugin,
  hervorhebungPlugin,
  spoilerPlugin,
  criticMarkupPlugin,
  extendedTaskStatesPlugin,
  kaestchenAlsZeichenPlugin,
  taskMarkersPlugin,
  stripPercentComments,
  meldeZerlegerAn,
  stripHeadingMarkers,
  // 4T-000546 (Epic 3E-000097): Kalender-Wert-Badges @{Kalendername: Wert}.
  calendarValuesPlugin,
} = require('./plugins.js');
const { renderPerspectiveTable } = require('./perspective-table.js');
// 4T-000418 (Epic 3E-000079): Perspective Datatable — Grid-HTML für den Fence-Override.
const { renderPerspectiveDatatableViewer } = require('./perspective-datatable.js');
// 4T-002014 (Epic 3E-000332): enger Zell-Renderer der Text-Zellen (Verweise,
// Schlagworte, Inline-Code). Die Pipeline baut ihn je Schalter-Stand und reicht
// ihn der Datentabelle als Argument, weil deren Familie die Pipeline nicht lädt.
const { baueZellRenderer } = require('./cell-links-html.js');
// 4T-002019 (Epic 3E-000192): Diagramm zu einer Datentabelle — allein der Container.
const { CHART_FENCE, CHART_EXTENSION_ID, renderChartContainer } = require('./perspective-chart.js');
// 4T-000512 (Epic 3E-000092): Ereignis-Fence — Tabellen-HTML für den Fence-Override.
const { localTodayIso, renderPerspectiveEventsViewer } = require('./perspective-events.js');
// 4T-003294 (Epic 3E-000504): Stand der Schalter «Bisheriges Verhalten».
const { eventsLegacyStand } = require('./events-legacy-stand.js');
// 4T-001668 (Epic 3E-000287): Canvas-Fence — der Block, mit dem die Fläche
// außerhalb der Canvas-Ansicht erscheint (Entscheidung E8). Das Markup baut
// das Nachbar-Modul; hier bleibt allein die Weiche.
const { CANVAS_EXTENSION_ID } = require('../canvas/canvas-core.js');
const { renderCanvasBlock } = require('./canvas-block.js');
const { istWorkflowFence, workflowFenceHtml } = require('./workflow-block.js');
// 4T-002512 (Epic 3E-000402): der Dashboard-Block; Markup, Aus-Zustand mit
// Hinweis und Text-Kacheln im Nachbar-Modul, hier allein die Weiche.
const { istDashboardFence, dashboardFenceHtml } = require('./dashboard-block.js');
// 4T-002558 (Epic 3E-000390): Inhaltsverzeichnis-Block, Zaun `toc`; hier bleiben
// Einhängen und Weiche, Sammeln und Bau liegen im Nachbar-Modul.
const { TOC_FENCE, TOC_EXTENSION_ID, tocPlugin, tocZaunHtml } = require('./plugins/toc.js');
// 4T-003251 (Epic 3E-000498): Überschriften und Definitionen für einen Live-Block.
const { umgebungLiveBlock } = require('./umgebung-live-block.js');
// 4T-001548 (Epic 3E-000251): Die statische Konvertierung aller Fence-Konstrukte
// des portablen Exports; hier bleibt allein die Klammer darum (KaTeX-Abschaltung
// und Marker an der Datei-Spitze).
const { convertPortableFences, ersetzeObersteEbene } = require('./portable-fences.js');
// 4T-002838 (Epic 3E-000447): private Kommentare in Sonder-Blöcken.
const { textOhneKommentare } = require('./portable-fences.js');
const { kommentarFreieRuempfe, ereignisRumpf } = require('./plugins/comments-block.js');
// 4T-001777 (Epic 3E-000291): dieselbe Fence im portablen Export — die
// strukturierte Entsprechung nach E7. Auch hier baut das Nachbar-Modul, und
// hier bleibt die Weiche.
//
// **Warum sie nicht bei den vier Fence-Arten in portable-fences.js liegt**
// (entschieden beim Rebase auf das Release 1.137.0): Jene laufen NACH dem
// %%-Kommentar-Strip, diese Ersetzung muss davor laufen. Der Karten-Text ist
// gewöhnliches Markdown des Dokuments; aus der Fence gehoben, durchläuft er
// danach dieselben Regeln wie der Text ringsherum, und genau daran hängt die
// Vertraulichkeits-Zusicherung — liefe sie hinten, bliebe ein privater
// Kommentar aus einer Karte im Export stehen, weil der code-bewusste Strip den
// Fence-Inhalt übergeht. Der Schnitt von portable-fences.js trennt nach
// «wird zu statischem HTML»; die Fläche wird zu Markdown und gehört auch
// fachlich nicht in jene Menge.
const { canvasPortabel } = require('../canvas/canvas-portabel.js');

// 4T-000023: highlight.js als Core-Bundle plus kuratierte Sprachliste. Damit
// landet nur das benoetigte Set im Bundle, nicht das gesamte Default-Bundle
// mit ueber 190 Sprachen. Aliase wie js/ts/sh/py/c#/c++ deckt highlight.js
// intern ueber die jeweiligen language-Definitionen ab.
const hljs = require('highlight.js/lib/core');
const HLJS_LANGUAGES = [
  'javascript',
  'typescript',
  'python',
  'java',
  'csharp',
  'cpp',
  'go',
  'rust',
  'bash',
  'sql',
  'json',
  'yaml',
  'xml',
  'css',
  'markdown',
  'plaintext',
];
for (const lang of HLJS_LANGUAGES) {
  try {
    const def = require(`highlight.js/lib/languages/${lang}`);
    hljs.registerLanguage(lang, def);
  } catch (err) {
    console.warn(`hljs: Sprache '${lang}' konnte nicht geladen werden:`, err.message);
  }
}
// HTML wird vom xml-Modul mitabgedeckt.

// 4T-000023: Syntax-Highlighting fuer Fenced-Code-Bloecke mit Sprach-Tag.
// Keine Auto-Detection ohne Tag — Fehlerkennungen bei kurzen Snippets
// stiften mehr Verwirrung als Nutzen. Unbekannte Sprache und Tokenizer-
// Fehler fallen still auf den Plain-Block mit hljs-Klasse zurueck. Die
// `language-<tag>`-Klasse wird auch bei unbekannten Tags mitgesetzt, damit
// das Renderer-seitige Post-Processing (z.B. Mermaid in 4T-000021) Bloecke
// zuverlaessig per Klassennamen finden kann. Gemeinsamer Callback beider
// Instanzen (4T-000292: aus den Konstruktor-Optionen extrahiert).
function highlightFence(str, lang) {
  if (lang && hljs.getLanguage(lang)) {
    try {
      const value = hljs.highlight(str, { language: lang, ignoreIllegals: true }).value;
      return `<pre><code class="hljs language-${escapeHtml(lang)}">${value}</code></pre>`;
    } catch {
      // Fall durch zum Plain-Fallback
    }
  }
  const classes = lang ? `hljs language-${escapeHtml(lang)}` : 'hljs';
  return `<pre><code class="${classes}">${escapeHtml(str)}</code></pre>`;
}

// P-02 (4T-000176): Whitelist-Sanitizer fuer ROHES HTML im Portable-Modus.
// 4T-000994 (Epic 3E-000196): nach ./portable-sanitizer.js ausgezogen — der
// einzige Teil dieses Moduls, der ohne Beruehrung des Pipeline-Kerns
// ausziehen konnte (Entscheidung E2 der Bestandsaufnahme 4T-000964). Die
// Begruendung der engen Whitelist steht dort; angewendet wird der
// Sanitizer unveraendert an den html_block-/html_inline-Render-Rules der
// mdPortable-Instanz (weiter unten in buildPipelines).
const {
  sanitizePortableHtmlBlock,
  sanitizePortableHtmlInline,
} = require('./portable-sanitizer.js');

// K-12 (4T-000189): Waehrend der Export-Konvertierung geben die KaTeX-
// Renderer-Rules den Formel-QUELLTEXT zurueck statt KaTeX-HTML. Der
// Schalter liegt bewusst auf globalThis (Zaehler, reentranz-sicher):
// die Zell-Konvertierung laeuft ueber den CJS-Zyklus perspective-table.js <->
// markdown.js, der unter Bundler-/Test-Loadern (vite-node) zu einer
// zweiten Modul-Instanz fuehren kann — ein Modul-lokaler Zustand oder
// md.disable() wuerde dann die falsche Instanz treffen.
const PORTABLE_MATH_OFF_FLAG = '__perspectivePortableMathOff';
function disablePortableMath() {
  globalThis[PORTABLE_MATH_OFF_FLAG] = (globalThis[PORTABLE_MATH_OFF_FLAG] || 0) + 1;
}
function enablePortableMath() {
  globalThis[PORTABLE_MATH_OFF_FLAG] = Math.max(0, (globalThis[PORTABLE_MATH_OFF_FLAG] || 0) - 1);
}

// 4T-000041: Marker am Anfang einer konvertierten Datei. Wird in renderMarkdown
// erkannt und schaltet die Datei auf mdPortable (html:true), damit die
// eingebetteten HTML-Tabellen im Viewer als Tabellen rendern statt als
// escapter Quelltext. Bei rekursiven Konverter-Aufrufen (Zell-Inhalt mit
// innerer perspective-table) wird der Marker NICHT vorangestellt, weil er nur
// einmal an der Datei-Spitze stehen soll.
const PERSPECTIVE_PORTABLE_MARKER = '<!-- perspective-portable -->';

// --- 3E-000017: Markdown-Erweiterungen (0.27.0) ---------------------------
// Gemeinsamer Erweiterungs-Block des Epics (4T-000197 ff.): alle neuen
// Plugin-Registrierungen laufen fuer md UND mdPortable ueber
// registerMarkdownExtensions, damit die Reihenfolge in beiden Instanzen
// identisch bleibt. Portable-spezifische Render-Rules (inline-Styles)
// folgen direkt nach dem Block in buildPipelines.
const { full: emojiFull } = require('markdown-it-emoji');
const markdownItAbbr = require('markdown-it-abbr');
// 4T-000198: markdown-it-imsize (reines CJS) statt @mdit/plugin-img-size —
// dessen exports-Map loest unter Electrons Node 20 via require() auf den
// ESM-Build auf (ERR_REQUIRE_ESM, Preload-Abbruch; unter System-Node 22
// kaschiert require(esm) das Problem). Verifiziert am 2026-06-12.
const markdownItImsize = require('markdown-it-imsize');
const markdownItImplicitFigures = require('markdown-it-implicit-figures');
const markdownItDeflist = require('markdown-it-deflist');
const markdownItSub = require('markdown-it-sub');
const markdownItIns = require('markdown-it-ins');
const markdownItBracketedSpans = require('markdown-it-bracketed-spans');
// 4T-001922: markdown-it-attrs wird über das eigene Plugin-Modul registriert,
// das um die Regel der Bibliothek den Text-Schutz für ein Klammer-Paar ohne
// erlaubtes Attribut am Absatzende legt (Begründung dort).
const { attributesPlugin } = require('./plugins/attributes.js');
// 4T-000595 (Epic 3E-000111): Inline-Berechnungen {= Ausdruck =} über die
// Query-Ausdrucks-Engine; 4T-000596: Export-Konverter (Ergebnis-Spans).
const { inlineCalcPlugin, convertInlineCalc } = require('./inline-calc.js');

// 4T-000292/4T-000293: enabled(id) liefert den effektiven Aktiv-Zustand einer
// Erweiterungs-ID (Kern bzw. noch nicht registrierte IDs sind immer
// aktiv). Jede Registrierung steht unter der Guard ihrer Erweiterung;
// deaktivierte Syntax bleibt regulaerer Fliesstext bzw. Standard-Markdown.
function registerMarkdownExtensions(mdInstance, opts = {}) {
  const enabled = opts.enabled || (() => true);
  // 4T-000197: Emoji-Shortcodes `:smile:` -> Unicode-Zeichen (full-Set,
  // GitHub-kompatibel inkl. Aliase wie `:+1:`). shortcuts:{} schaltet die
  // Emoticon-Kurzformen (`:)`, `8-)`) bewusst ab — GitHub wandelt sie
  // nicht um, und im Fliesstext waeren Fehlpositive (z.B. `8-)` am
  // Klammer-Ende) unvermeidbar. Nur echte `:code:`-Shortcodes sind aktiv;
  // unbekannte Codes und Doppelpunkt-Muster (Uhrzeiten, URLs) bleiben
  // unveraendert Text (Plugin-Heuristik).
  if (enabled('emoji')) mdInstance.use(emojiFull, { shortcuts: {} });
  // 4T-000197: Abbreviations `*[HTML]: Langtext` (Pandoc/PHP-Markdown-Extra).
  // Definitionszeile verschwindet aus dem Output; jedes Wort-Vorkommen
  // wird zu <abbr title="Langtext">.
  if (enabled('abbreviations')) mdInstance.use(markdownItAbbr);
  // 4T-000198: Image Size `![alt](url =100x200)` (auch `=100x`/`=x200`);
  // width/height landen als numerische HTML-Attribute (kein style-Pfad),
  // ungueltige Suffixe bleiben Roh-Text. Registrierung VOR implicit-
  // figures, damit das Figure-Wrapping auf dem bereits groessen-
  // annotierten image-Token aufsetzt. 4T-000293: mit implicit-figures als
  // Erweiterung 'figures' gebuendelt (beide veraendern die Bild-
  // Darstellung und greifen am selben Bild ineinander).
  if (enabled('figures')) mdInstance.use(markdownItImsize);
  // 4T-000198: Implicit Figures — ein Bild, das allein in einem Absatz
  // steht, wird zu <figure> mit <figcaption> aus dem alt-Text (Pandoc-
  // Konvention). keepAlt:true behaelt den alt-Text am <img> (Pandoc-
  // Verhalten, Accessibility); Fliesstext-Bilder bleiben unveraendert.
  // Wiki-Embeds `![[...]]` laufen ueber das eigene wikiembed-Token und
  // bleiben aussen vor (per Fixture abgesichert).
  if (enabled('figures')) {
    mdInstance.use(markdownItImplicitFigures, { figcaption: 'alt', keepAlt: true });
  }
  // 4T-000199: Definition Lists `Begriff` + `: Definition` (Pandoc).
  // Marker ':' oder '~' mit 0-2 Spaces Einrueckung und Whitespace danach;
  // ueber Leerzeilen getrennte Term-Gruppen verschmelzen zu EINEM <dl>
  // (Plugin-Verhalten, empirisch verifiziert — der Live-Scan spiegelt es).
  if (enabled('definition-lists')) mdInstance.use(markdownItDeflist);
  // 4T-000199: Pandoc Line Blocks `| Zeile` als eigenes Plugin (kein
  // tragfaehiges Fremd-Plugin; Architekturentscheidung 4 des Epics).
  if (enabled('line-blocks')) mdInstance.use(lineBlocksPlugin);
  // 4T-000200: Custom Containers `::: name` — bekannte Callout-Typen in
  // Callout-Optik (gemeinsame Helper, Architekturentscheidung 2),
  // unbekannte Namen als neutrale custom-container-Box.
  if (enabled('custom-containers')) {
    mdInstance.use(customContainersPlugin, { portable: opts.portable });
  }
  // 4T-000201: Subscript `H~2~O` -> <sub> (Single-Tilde; GFM-Strikethrough
  // `~~Text~~` bleibt unberuehrt, kein Whitespace im Inhalt) und
  // Insertion/Underline `++Text++` -> <ins>. Beide selbsttragend im
  // Portable-Export (Browser-Default-Rendering, keine Inline-Styles).
  // 4T-000293: Sub, Ins und Superscript als Erweiterung 'typography'
  // gebuendelt (drei kleine Inline-Konstrukte derselben Familie).
  if (enabled('typography')) {
    mdInstance.use(markdownItSub);
    mdInstance.use(markdownItIns);
    // 4T-000201: Superscript `x^^2^^` -> <sup> als eigenes Plugin
    // (Architekturentscheidung 1: Doppel-Marker statt Pandoc-Single-Caret,
    // weil `^` durch Footnotes und Block-Anker doppelt belegt ist).
    mdInstance.use(superscriptPlugin);
  }
  // 4T-000202: Bracketed Spans `[Text]{.klasse #id}` und Heading Attributes
  // `# H {#id}`. bracketed-spans VOR attrs (verifizierte Doku-
  // Konvention); allowedAttributes hart auf id/class begrenzt — Style-/
  // Event-Injection aus Markdown-Quellen ausgeschlossen (Architektur-
  // entscheidung 3; das technische Superset an weiteren Elementtypen
  // wird akzeptiert, aber nicht beworben). attrs laeuft als
  // core.ruler.before('linkify') VOR markdown-it-anchor: die explizite
  // `{#id}` gewinnt, anchor respektiert vorhandene IDs (verifiziert).
  // 4T-000293: als Erweiterung 'attributes' gebuendelt (beide Konstrukte
  // haengen am selben attrs-Plugin und sind nicht unabhaengig schaltbar).
  if (enabled('attributes')) {
    mdInstance.use(markdownItBracketedSpans);
    mdInstance.use(attributesPlugin, { allowedAttributes: ['id', 'class'] });
  }
  // 4T-000203: Spoiler `||Text||` (Hover-Reveal, CSS-only) und Critic
  // Markup ({++/--/~~…~>…~~/==/>>…<<}) als eigene Plugins; Critic
  // registriert sich VOR strikethrough/mark (sonst fraesse `==…==` bzw.
  // `~~…~~` das Innere). Portable-Varianten mit inline-Styles.
  if (enabled('spoiler')) mdInstance.use(spoilerPlugin, { portable: opts.portable });
  if (enabled('critic-markup')) mdInstance.use(criticMarkupPlugin, { portable: opts.portable });
  // 4T-000595 (Epic 3E-000111): Inline-Berechnungen `{= Ausdruck =}` — Ergebnis-
  // Span über die Query-Ausdrucks-Engine (kontext-frei, formatValue), Fehler
  // als dezentes Zeichen mit Tooltip. Anker ist das `=` hinter `{` (Muster
  // critic_markup); `{==` bleibt Critic-Highlight. Deaktiviert bleibt die
  // Syntax regulärer Fließtext.
  if (enabled('inline-calc')) mdInstance.use(inlineCalcPlugin, { portable: opts.portable });
  // 4T-000204: Erweiterte Task-States `[/]`, `[!]`, … als farbige Status-
  // Boxen; aktives Set via configureTaskStates (Settings-gesteuert),
  // `[ ]`/`[x]` bleiben beim task-lists-Plugin (Kern, nicht abschaltbar).
  if (enabled('task-states')) {
    mdInstance.use(extendedTaskStatesPlugin, { portable: opts.portable });
  }
  // 4T-000498 (Epic 3E-000090): Task-Marker der Erweiterung "Aufgaben" —
  // Symbol-Marker (Termine, Prioritaet, Wiederholung, IDs) am Zeilenende
  // von Task-Zeilen als Badges; Global Filter und Labels via
  // configureTaskMarkers (Settings-gesteuert). Deaktiviert bleiben die
  // Marker reiner Text (Querschnitt C des Epics). Der Ruler laeuft als
  // push nach task-lists und extended_task_states, unabhaengig von der
  // Registrierungs-Position.
  if (enabled('tasks')) {
    mdInstance.use(taskMarkersPlugin, { portable: opts.portable });
  }
  // 4T-000470 (Epic 3E-000087): Ueberschriften-Nummerierung. Der Ruler entfernt
  // die Zeilenende-Marker {-}/{+} und stellt die berechneten Nummern voran
  // (Nummern nur bei aktiver Einstellung ueber env.headingNumbering).
  // Deaktiviert bleiben die Marker Literal-Text (Plugin nicht registriert).
  if (enabled('heading-numbering')) {
    mdInstance.use(headingNumbersPlugin, { portable: opts.portable });
  }
  // 4T-002558: hinter heading_numbers (Nummern im Verzeichnis) und markdown-it-anchor;
  // der portable Export ersetzt den Zaun vorher durch eine Markdown-Liste.
  if (enabled(TOC_EXTENSION_ID) && !opts.portable) mdInstance.use(tocPlugin);
  // 4T-000660 (Epic 3E-000112): Leerzeile beginnt eine neue nummerierte Liste
  // (bewusste Abweichung von der Standard-Interpretation, PO-Festlegung vom
  // 2026-07-21). Seit 4T-002209 (Epic 3E-000334) Kern ohne Schalter: Die
  // selbsttätige Nummerierung im Editor gilt in jedem Arbeitsmodus und setzt
  // dieselbe Listen-Grenze voraus. Hinge der Neustart weiter an der
  // Erweiterung «Listen-Struktur», zählte ohne sie der Quelltext nach einer
  // neu entstandenen Leerzeile ab 1, die Anzeige aber über sie hinweg weiter.
  mdInstance.use(listRestartPlugin);
}

// 4T-002512: Zeilen-Bereich eines Zauns im Gesamt-Dokument, aus der Token-Zeile
// und dem Frontmatter-Versatz wie beim sourceLineMapper. Fünf Weichen der
// Fence-Regel lesen ihn; er stand dort bis dahin je Weiche ausgeschrieben.
function zaunBereich(token, env) {
  const offset = (env && env.sourceLineOffset) || 0;
  if (!token.map) return { lineStart: 0, lineEnd: 0 };
  return { lineStart: token.map[0] + 1 + offset, lineEnd: token.map[1] + offset };
}

// --- Pipeline-Aufbau (4T-000292) -----------------------------------------------------
// Baut beide markdown-it-Instanzen mit dem aktiven Plugin-Satz auf.
// enabled(id) -> bool entscheidet pro Erweiterungs-ID; die Registrierungs-
// Reihenfolge bleibt fuer jede Teilmenge strukturell identisch zur
// Original-Reihenfolge (Kommentare an den einzelnen Registrierungen).
function buildPipelines(enabled) {
  // markdown-it mit GFM-naher Konfiguration.
  const md = new MarkdownIt({
    html: false, // Sicherheit: kein rohes HTML aus Markdown
    linkify: true, // Auto-Links
    typographer: true,
    breaks: false,
    // 4T-000293: ohne Code-Highlighting-Erweiterung rendert markdown-it den
    // Default-Fence (escaped, mit language-Klasse — die Mermaid-Erkennung
    // im Renderer findet ihre Bloecke weiterhin per Klassennamen).
    highlight: enabled('code-highlight') ? highlightFence : undefined,
  });
  // K-11 (4T-000186): enabled bleibt hier false — markdown-it-task-lists haelt
  // seine Optionen als MODUL-GLOBALE Variablen, der spaetere use()-Aufruf
  // fuer mdPortable wuerde ein enabled:true ohnehin wieder ueberschreiben.
  // Der Viewer aktiviert die Checkboxen DOM-seitig in der Render-
  // Nachverarbeitung (enableTaskCheckboxes in applyRenderPipeline) und
  // toggelt den Quelltext ueber das data-source-line-Mapping; der
  // Portable-Export bleibt als statisches Dokument disabled.
  md.use(taskLists, { enabled: false, label: true });

  md.use(markdownItAnchor, {
    slugify: githubLikeSlug,
    tabIndex: false,
    permalink: false,
  });

  // 4T-000022: KaTeX-Mathematik. Inline `$…$` und Block `$$…$$`. Das Plugin
  // erkennt `$` nur dann als Delimiter, wenn die umgebenden Zeichen die
  // Heuristik erfuellen (kein Whitespace direkt neben dem inneren Inhalt) —
  // damit bleiben Dollar-Betraege wie `$5 bis $10` Fliesstext. Syntaxfehler
  // werden rot inline angezeigt statt den Render-Pane abzuschiessen.
  // 4T-000292: als Erweiterung 'katex' schaltbar — deaktiviert bleibt `$…$`
  // regulaerer Fliesstext.
  if (enabled('katex')) {
    md.use(markdownItKatex, {
      throwOnError: false,
      errorColor: '#cc0000',
    });
  }

  // 4T-000062 (Epic 3E-000012): Highlight `==Text==` als <mark>-Element. Inline-
  // Token, Escape `\==` bleibt Klartext. Registrierung NACH KaTeX, damit das
  // `==` in `$...$`-Math-Bloecken nicht als Highlight interpretiert wird.
  if (enabled('highlight')) md.use(hervorhebungPlugin);

  // 4T-000063 (Epic 3E-000012): Footnotes. Klassisch `[^id]` mit `[^id]: Def` am
  // Datei-Ende, plus Inline-Variante `^[Direkt hier]`. Library-Default rendert
  // hochgestellte Zahlen mit Anchor-Link plus Backlink im Fussnoten-Block.
  if (enabled('footnotes')) md.use(markdownItFootnote);

  // 4T-000070 (Epic 3E-000012): Source-Line-Mapping fuer die Scroll-Synchronisation
  // in der geteilten Ansicht. Markiert jedes Block-Open-Token mit einem
  // data-source-line-Attribut, das die Start-Zeile der Quelle traegt
  // (1-basiert). Damit kann der Renderer die Zeilen-Position aus dem DOM
  md.use(sourceLineMapperPlugin);
  // 4T-000294: Wiki-Syntax als Vernetzungs-Erweiterungen — Block-Anker
  // gehoeren zur Wiki-Link-Erweiterung (sie existieren als Ziel-Anker der
  // `[[Datei#^id]]`-Form); Embeds haengen deklarativ an wiki-links.
  if (enabled('wiki-links')) {
    // 4T-001457 (Epic 3E-000190): Im Aus-Zustand von 'area-links' wird das
    // Kuerzel-Praefix nicht abgetrennt — '[[@zt:Datei]]' bleibt ein
    // gewoehnlicher Wiki-Link auf eine Datei dieses Namens, ohne Marke und
    // ohne Herkunft. Die Angabe verschwindet nicht, nur ihre Wirkung.
    md.use(wikiLinksPlugin, { areaLinks: enabled('area-links') });
    md.use(blockAnchorsPlugin);
  }
  if (enabled('wiki-embeds'))
    md.use(wikiEmbedsPlugin, { portable: false, areaLinks: enabled('area-links') });
  if (enabled('tags')) md.use(tagsPlugin);
  if (enabled('callouts')) md.use(calloutsPlugin, { portable: false });
  // 4T-000546 (Epic 3E-000097): Kalender-Wert-Badges; deaktiviert bleibt
  // @{…} regulaerer Fliesstext (Workshop-Punkt 7).
  if (enabled('custom-calendars')) md.use(calendarValuesPlugin, { portable: false });

  const mdPortable = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    breaks: false,
    highlight: enabled('code-highlight') ? highlightFence : undefined,
  });
  mdPortable.use(taskLists, { enabled: false, label: true });
  // 4T-001918: Kästchen als Zeichen statt Roh-HTML-Stück (plugins/tasks.js).
  mdPortable.use(kaestchenAlsZeichenPlugin);
  mdPortable.use(markdownItAnchor, { slugify: githubLikeSlug, tabIndex: false, permalink: false });
  if (enabled('katex')) {
    mdPortable.use(markdownItKatex, { throwOnError: false, errorColor: '#cc0000' });
  }
  // 4T-000062: Highlight `==Text==` auch im portablen Export. Custom Render-Rule
  // mit inline-Style, damit das <mark>-Element auch ohne styles.css beim
  // Empfaenger sichtbar gelb hinterlegt erscheint.
  if (enabled('highlight')) {
    mdPortable.use(hervorhebungPlugin);
    mdPortable.renderer.rules.mark_open = () =>
      '<mark style="background:#fff3a3;padding:0 0.15em;border-radius:2px;">';
    mdPortable.renderer.rules.mark_close = () => '</mark>';
  }
  // 4T-000063: Footnotes auch im portablen Export. Inline-Styles fuer Section
  // und Reference, damit der Footnote-Block ohne externe styles.css als
  // dezent abgesetzter Bereich am Datei-Ende erscheint.
  if (enabled('footnotes')) {
    mdPortable.use(markdownItFootnote);
    mdPortable.renderer.rules.footnote_block_open = () =>
      '<section class="footnotes" style="margin-top:2em;padding-top:0.6em;' +
      'border-top:1px solid #ccc;font-size:0.9em;color:#555;">' +
      '<ol style="padding-left:1.5em;">';
    mdPortable.renderer.rules.footnote_block_close = () => '</ol></section>';
    mdPortable.renderer.rules.footnote_anchor = (tokens, idx, options, env, slf) => {
      const id = slf.rules.footnote_anchor_name(tokens, idx, options, env, slf);
      return ` <a href="#fnref${id}" style="text-decoration:none;">↩</a>`;
    };
  }
  if (enabled('wiki-links')) {
    mdPortable.use(wikiLinksPlugin);
    // 4T-000054: Block-Anker auch im portablen Export.
    mdPortable.use(blockAnchorsPlugin);
    mdPortable.renderer.rules.fence = blockAnkerAmZaun(mdPortable.renderer.rules.fence);
  }

  // P-02 (4T-000176): Whitelist-Sanitizer an den Roh-HTML-Render-Rules des
  // Portable-Modus (Implementierung oben auf Modul-Ebene).
  mdPortable.renderer.rules.html_block = (tokens, idx) =>
    sanitizePortableHtmlBlock(tokens[idx].content);
  mdPortable.renderer.rules.html_inline = (tokens, idx) =>
    sanitizePortableHtmlInline(tokens[idx].content);
  // 4T-000055: Wiki-Embeds im portablen Export ebenfalls erkennen. Bilder
  // werden direkt als <img> ausgegeben; PDF/MD/Other-Embeds bleiben
  // Platzhalter, weil das Renderer-Postprocessing im portablen Output nicht
  // laeuft. 4T-000891 (Epic 3E-000168, Befund L-02): Der Platzhalter ist dort
  // nicht mehr leer, sondern traegt einen sichtbaren Verweis auf das Ziel in
  // der Optik eines gewoehnlichen Wiki-Links (portable-Option des Plugins).
  if (enabled('wiki-embeds')) mdPortable.use(wikiEmbedsPlugin, { portable: true });
  // 4T-000056: Tag-Inline-Rule auch im portablen Export — die Anker-href
  // `#tag:<name>` funktioniert im portablen Output zwar nicht als Filter,
  // aber der sichtbare Text `#tag` bleibt erhalten.
  if (enabled('tags')) mdPortable.use(tagsPlugin);
  // 4T-000061: Callouts im Portable-Export. Inline-Styles statt CSS-Klassen,
  // Default-Titel zur Render-Zeit aus env.lang aufgeloest.
  if (enabled('callouts')) mdPortable.use(calloutsPlugin, { portable: true });
  // 4T-000546 (Epic 3E-000097): Kalender-Wert-Badges im Portable-Export
  // (Inline-Styles, damit die Badges ohne styles.css sichtbar bleiben).
  if (enabled('custom-calendars')) mdPortable.use(calendarValuesPlugin, { portable: true });

  registerMarkdownExtensions(md, { portable: false, enabled });
  registerMarkdownExtensions(mdPortable, { portable: true, enabled });

  // 4T-000197: Abbr im Portable-Export mit inline-Style, damit die dotted
  // Underline auch ohne styles.css beim Empfaenger erkennbar ist (Muster:
  // mark_open-Rule oben). title-Attribut traegt der Token bereits.
  if (enabled('abbreviations')) {
    mdPortable.renderer.rules.abbr_open = (tokens, idx) => {
      const title = tokens[idx].attrGet('title') || '';
      return `<abbr title="${escapeHtml(title)}" style="border-bottom:1px dotted;cursor:help;">`;
    };
  }
  // 4T-000198: Figure/Figcaption im Portable-Export mit inline-Styles
  // (zentriert, gedaempfte Caption — Optik der Viewer-CSS-Regeln).
  // figcaption_open/_close liegen als Inline-Token-Children im inline-
  // Token; Renderer-Rules wirken dort ebenso.
  if (enabled('figures')) {
    mdPortable.renderer.rules.figure_open = () =>
      '<figure style="margin:1em auto;text-align:center;">';
    mdPortable.renderer.rules.figcaption_open = () =>
      '<figcaption style="font-size:0.9em;color:#555;margin-top:0.4em;">';
  }
  // 4T-000199: Definition Lists — <dl>-Struktur ist selbsttragend, nur die
  // dd-Einrueckung bekommt einen vereinheitlichten margin (Browser-
  // Defaults schwanken).
  if (enabled('definition-lists')) {
    mdPortable.renderer.rules.dd_open = () => '<dd style="margin:0.25em 0 0.8em 1.5em;">';
  }
  // 4T-000199: Line Blocks mit inline-Styles (margin wie Absatz, pre-wrap
  // erhaelt Einrueckung und exakte Leerzeichen).
  if (enabled('line-blocks')) {
    mdPortable.renderer.rules.line_block_open = () =>
      '<div class="line-block" style="margin:1em 0;">';
    mdPortable.renderer.rules.line_block_line_open = () =>
      '<div class="line-block-line" style="white-space:pre-wrap;">';
  }
  // --- Ende 3E-000017-Erweiterungs-Block ------------------------------------

  // K-12 (4T-000189): Portable-Math-Off-Wrapper um die KaTeX-Render-Rules
  // (nur vorhanden, wenn die KaTeX-Erweiterung registriert wurde).
  for (const ruleName of [
    'math_inline',
    'math_inline_block',
    'math_inline_bare_block',
    'math_block',
  ]) {
    const orig = mdPortable.renderer.rules[ruleName];
    if (typeof orig !== 'function') continue;
    const isBlock = ruleName !== 'math_inline';
    mdPortable.renderer.rules[ruleName] = function (tokens, idx, options, env, slf) {
      if (globalThis[PORTABLE_MATH_OFF_FLAG]) {
        const content = escapeHtml(tokens[idx].content || '');
        return isBlock ? `$$${content}$$` : `$${content}$`;
      }
      return orig.call(this, tokens, idx, options, env, slf);
    };
  }

  // 4T-000034: perspective-table — MediaWiki-aehnliche Tabellen-Syntax als Fenced-Code-
  // Block mit Sprach-Tag 'perspective-table'. Stufe 1 des Epics 3E-000006: Basis-Tabelle
  // mit Caption (|+), Header-Zellen (!), Datenzellen (|), Zeilen-Trenner (|-)
  // und mehrzeiligem Markdown-Inhalt pro Zelle.
  //
  // 4T-000037 (Epic 3E-000007, Stufe 2): Zell-Attribute mit strikter Whitelist
  // (colspan, rowspan, align, valign) und Accessibility-scope auf <th>.
  //
  // Integration: ueberschreibt md.renderer.rules.fence am Ende der md-Setup-
  // Kette. Bei lang === 'perspective-table' uebernimmt renderPerspectiveTable; sonst
  // delegiert der Override an den Default-Renderer, sodass Code-Highlighting via
  // highlight.js (siehe highlight-Callback im Konstruktor) unangetastet bleibt.
  // 4T-000293 / 4T-000354: Fence-Override wird immer installiert, weil perspective-
  // query ein Kern-Konstrukt ohne Erweiterungs-Toggle ist. perspective-table
  // bleibt an seine Erweiterung gebunden; ist sie deaktiviert, fällt der Block
  // auf den Default-Code-Block zurück.
  //
  // 4T-002014 (Epic 3E-000332): die Zell-Renderer der Datentabelle, einer für
  // die Anzeige und einer für den portablen Export, je in der Form des
  // Fließtexts: die Wiki-Links in der Anzeige mit dem Schalter der
  // Bereichs-Verknüpfung, im Export ohne ihn (wie oben an beiden Instanzen).
  const zellSchalter = { wikiLinks: enabled('wiki-links'), tags: enabled('tags') };
  const zellHtml = baueZellRenderer({ ...zellSchalter, areaLinks: enabled('area-links') });
  const zellHtmlPortabel = baueZellRenderer({ ...zellSchalter, portable: true });
  {
    const defaultFenceRenderer = md.renderer.rules.fence;
    md.renderer.rules.fence = function (tokens, idx, options, env, self) {
      const token = tokens[idx];
      const lang = (token.info || '').trim().split(/\s+/g)[0];
      const bereich = zaunBereich(token, env);
      const standard = () =>
        defaultFenceRenderer
          ? defaultFenceRenderer.call(this, tokens, idx, options, env, self)
          : self.renderToken(tokens, idx, options);
      // 4T-002351 (Epic 3E-000184): der workflow-Block mit Hervorhebung aus dem
      // Zeilen-Leser; aus: Rückfall auf den Code-Block. Markup im Nachbar-Modul.
      if (istWorkflowFence(lang, enabled)) return workflowFenceHtml(token.content, token.map, env);
      // 4T-002558 (Epic 3E-000390): Inhaltsverzeichnis; aus: Rückfall auf den Code-Block.
      if (lang === TOC_FENCE && enabled(TOC_EXTENSION_ID)) return tocZaunHtml(token);
      // 4T-000354 (Epic 3E-000065): perspective-query rendert als statischer
      // Platzhalter-Container mit dem Query-Text im data-Attribut; die Datei-Liste
      // füllt der Renderer (4T-000355). escapeHtml maskiert auch die " der String-
      // Literale, sodass das data-Attribut nicht bricht.
      if (lang === 'perspective-query') {
        const q = escapeHtml(String(token.content || '').trim());
        return `<div class="perspective-query" data-fm-query="${q}"></div>\n`;
      }
      // 4T-000412 (Epic 3E-000078): perspective-script rendert als statischer
      // Platzhalter-Container mit dem Skript-Quelltext im data-Attribut.
      // Ausfuehrung und Ergebnis-Aufbau uebernimmt ausschliesslich der
      // Renderer (perspective-script-view.js) in einer isolierten Sandbox;
      // die Pipeline selbst fuehrt nie Skripte aus und kennt auch die
      // Einstellung nicht (der Aus-Zustand rendert die View als Quelltext).
      // Kern-Konstrukt wie perspective-query: das Vertrauensmodell ist die
      // Default-aus-Einstellung, kein Erweiterungs-Schalter (Epic-Festlegung).
      if (lang === 'perspective-script') {
        const src = escapeHtml(String(token.content || ''));
        return `<div class="perspective-script" data-script-source="${src}"></div>\n`;
      }
      // 4T-000417 (Epic 3E-000079): perspective-datatable rendert als Container
      // mit Fence-Index (fortlaufend pro Render-Lauf über env) und Token-
      // Zeilenbereich im Gesamt-Dokument (map + sourceLineOffset wie beim
      // sourceLineMapper) — der Grid-Editor (4T-000419) adressiert darüber
      // den Fence-Body im Quelltext. 4T-000418: Grid-HTML (Kopf, typ-
      // gerechte Zellen, Aggregat-Zeile) kommt aus dem Shared-Modul.
      // Schaltbare Erweiterung (PO-Festlegung 2026-07-09): deaktiviert
      // fällt der Block auf den Default-Code-Block zurück.
      if (lang === 'perspective-datatable' && enabled('perspective-datatable')) {
        const dtIndex =
          env && typeof env === 'object'
            ? (env.__perspectiveDatatableCount = (env.__perspectiveDatatableCount || 0) + 1) - 1
            : 0;
        const { lineStart, lineEnd } = bereich;
        const body = String(token.content || '');
        return (
          `<div class="perspective-datatable" data-dt-index="${dtIndex}" ` +
          `data-dt-line-start="${lineStart}" data-dt-line-end="${lineEnd}" ` +
          `data-source-line="${lineStart}" data-dt-source="${escapeHtml(body)}">` +
          `${renderPerspectiveDatatableViewer(body, { zellHtml, alleZeilen: !!(env && env.datatableAlleZeilen), ohneKommentare: true })}</div>\n`
        );
      }
      // 4T-002019 (Epic 3E-000192): perspective-chart rendert als Container mit
      // Index, Zeilenbereich und Body im Attribut (Muster Datatable). Die Pipeline
      // löst hier nicht auf; wo aufgelöst und gezeichnet wird, entscheidet der Task
      // zur Darstellung in den Ansichten. Aus: Rückfall auf den Code-Block.
      if (lang === CHART_FENCE && enabled(CHART_EXTENSION_ID)) {
        return renderChartContainer(String(token.content || ''), {
          index:
            env && typeof env === 'object'
              ? (env.__perspectiveChartCount = (env.__perspectiveChartCount || 0) + 1) - 1
              : 0,
          ...bereich,
        });
      }
      // 4T-000512 (Epic 3E-000092): perspective-events rendert als Container
      // mit Fence-Index, Token-Zeilenbereich und Stichtag (data-ev-today,
      // Kalendertag des Render-Laufs — die Differenz-Spalte lokalisiert
      // und rechnet der Renderer in events-view.js). Adressierungs-Muster
      // identisch zur Datatable (data-ev-source für den Rückschreib-
      // Abgleich des Editors). Schaltbare Erweiterung: deaktiviert fällt
      // der Block auf den Default-Code-Block zurück.
      if (lang === 'perspective-events' && enabled('events')) {
        const evIndex =
          env && typeof env === 'object'
            ? (env.__perspectiveEventsCount = (env.__perspectiveEventsCount || 0) + 1) - 1
            : 0;
        const { lineStart, lineEnd } = bereich;
        const body = String(token.content || '');
        // 4T-000514: Stichtag, Sprache und aufgeloeste Labels fuer die
        // Zusatz-Ansichten (die Tabelle lokalisiert weiter der Renderer
        // ueber data-i18n; der Client baut Ansichten mit t() neu).
        const evToday = localTodayIso();
        const evLang = (env && env.lang) || 'de';
        const legacy = eventsLegacyStand();
        const evOpts = { todayIso: evToday, lang: evLang, legacy };
        // 4T-003289: Schalter «Farben» am Block; das Stilblatt liest ihn dort,
        // also auch im HTML-Export, der die Anzeige kopiert.
        return (
          `<div class="perspective-events" data-ev-index="${evIndex}" ` +
          `data-ev-line-start="${lineStart}" data-ev-line-end="${lineEnd}" ` +
          `data-source-line="${lineStart}" data-ev-source="${escapeHtml(body)}" ` +
          `data-ev-today="${evToday}"${legacy.colors ? ' data-ev-colors="legacy"' : ''}>` +
          `${renderPerspectiveEventsViewer(ereignisRumpf(body), { ...evOpts, labels: portableLabels(evLang) })}</div>\n`
        );
      }
      // 4T-001547 (Epic 3E-000251, E3): Der Datensatz-Block der Datenbank.
      // Anders als seine beiden Geschwister trägt er seine Spalten NICHT in der
      // Fence, sondern in der Definition im Frontmatter derselben Datei (E3.2);
      // die Pipeline hat sie in env.dbTable. Container und Tabelle baut
      // perspective-records-html.js, samt der Begründung für beides.
      if (lang === RECORD_FENCE && enabled('database')) {
        const body = String(token.content || '');
        const felder = (env && env.dbTable && env.dbTable.fields) || [];
        return renderRecordsFence(parseRecordBlock(body, felder), felder, {
          body,
          index:
            env && typeof env === 'object'
              ? (env.__perspectiveRecordsCount = (env.__perspectiveRecordsCount || 0) + 1) - 1
              : 0,
          ...bereich,
          labels: portableLabels((env && env.lang) || 'de'),
          karteiForm: istKarteiForm(env && env.dbTable),
        });
      }
      // 4T-000435 (Epic 3E-000081): perspective-journal-nav rendert als leerer
      // Platzhalter-Container; Kontext-Ermittlung (Datei-Pfad -> Journal/
      // Periode) und Navigation baut ausschliesslich der Renderer
      // (journal-nav-view.js). An die journals-Erweiterung gebunden:
      // deaktiviert faellt der Block auf den Default-Code-Block zurueck.
      if (lang === 'perspective-journal-nav' && enabled('journals')) {
        return `<div class="perspective-journal-nav"></div>\n`;
      }
      // 4T-001064 (Epic 3E-000212): perspective-journal-timeline rendert als
      // Platzhalter-Container mit dem Fence-Body als Attribut; Modus-
      // Auswertung, Kontext-Ermittlung und Gitter-Aufbau liegen beim
      // Renderer (journal-timeline-view.js). Der Body reist als
      // data-jt-source mit, statt hier geparst zu werden — Muster
      // perspective-datatable/-events, das markdown.js von der
      // Journal-Logik frei haelt. An dieselbe journals-Erweiterung
      // gebunden wie der Navigations-Block: deaktiviert faellt der Block
      // auf den Default-Code-Block zurueck.
      if (lang === 'perspective-journal-timeline' && enabled('journals')) {
        const body = String(token.content || '');
        return `<div class="perspective-journal-timeline" data-jt-source="${escapeHtml(body)}"></div>\n`;
      }
      // 4T-001668 (Epic 3E-000287): perspective-canvas rendert als Block mit
      // Art, Umfang, Zugang zur Canvas-Ansicht und gedeckelter Karten-Vorschau
      // (Entscheidung E8). Die Weiche liegt hier, damit Lese-Ansicht, geteilte
      // Ansicht, Live-Widget und Druck denselben Block über **einen** Weg
      // bekommen. Der Zeilen-Bereich reist wie bei Datatable und Ereignissen
      // mit (map + sourceLineOffset); über die Start-Zeile findet der Zugang
      // die Fläche wieder. An die Erweiterung `canvas` gebunden: deaktiviert
      // fällt der Block auf den Default-Code-Block zurück, wie E6 es verlangt.
      // Seit 4T-001656 steht die Kennung in der Registry; das Tor trägt damit
      // den echten Schalter-Stand statt der Kern-Antwort für unbekannte
      // Kennungen.
      if (lang === 'perspective-canvas' && enabled(CANVAS_EXTENSION_ID)) {
        return renderCanvasBlock(String(token.content || ''), {
          ...bereich,
          labels: portableLabels((env && env.lang) || 'de'),
          // 4T-003046 (Story 4S-000127, AK10): in jedem Arbeitsmodus ohne Kommentare.
          ohneKommentare: true,
        });
      }
      // 4T-002512 (Epic 3E-000402): perspective-dashboard rendert als Gerüst aus
      // Kopf, Zeilen und Kacheln; ist die Erweiterung aus, steht der Hinweis über
      // dem gewöhnlichen Code-Block (Story 4S-001188, AK2). Ein Weg für alle
      // Ansichten wie beim Canvas-Block; das Markup baut das Nachbar-Modul.
      if (istDashboardFence(lang)) return dashboardFenceHtml(token, env, enabled, standard);
      if (lang === 'perspective-table' && enabled('perspective-table')) {
        const html = renderPerspectiveTable(token.content);
        if (html) return html;
        // Fallback: perspective-table-Syntax nicht erkennbar (kein '{|'). Block wird als
        // regulaerer Code-Block gerendert, damit der Inhalt sichtbar bleibt.
      }
      return standard();
    };
    // 4T-002048: Die Kennung einer Anker-Zeile unter dem Block an sein erstes Tag.
    // 4T-002838: Sonder-Blöcke zeichnen ihren Rumpf ohne private Kommentare.
    kommentarFreieRuempfe(md, enabled, false);
    md.renderer.rules.fence = blockAnkerAmZaun(md.renderer.rules.fence);
  }
  // 4T-002838: im Export dasselbe für Blöcke unterhalb der obersten Ebene.
  kommentarFreieRuempfe(mdPortable, enabled, true);

  return { md, mdPortable, zellHtmlPortabel };
}

// --- Instanz-Zustand und Erweiterungs-Konfiguration (4T-000292) ----------------------
// Start-Zustand: alles eingeschaltet (leere Disabled-Liste) — identisch zum
// Verhalten vor dem Erweiterungs-System; Unit-/Snapshot-Tests laufen damit
// deterministisch ohne Store.
let md;
let mdPortable;
let activeDisabledKey = null;
// Effektiv deaktivierter Satz des aktuellen Aufbaus — fuer Pfade ausserhalb
// der Instanzen (Portable-Konverter).
let activeEffectiveDisabled = new Set();
// 4T-000299 (Epic 3E-000053): aktive externe markdown-it-Plugins
// ([{ id, version, plugin }], vom Preload-Loader vm-evaluiert und nur fuer
// aktivierte, bestaetigte Erweiterungen uebergeben). Sie werden beim
// Instanz-Aufbau NACH allen internen Registrierungen (inklusive Fence-
// Override) auf beide Instanzen angewendet — dokumentierte API-Zusage:
// externe Plugins sehen die fertig konfigurierte Pipeline.
let externalMarkdownPlugins = [];
let activeExternalKey = '';
// 4T-002014: Zell-Renderer der Datentabelle für den portablen Export, gebaut
// mit dem Schalter-Stand der Instanzen.
let zellHtmlPortabel = null;

// Baut beide Instanzen aus dem aktuellen Schalt-Zustand (interner
// Disabled-Satz plus externe Plugins) neu auf. Fehler-Isolation: wirft ein
// externes Plugin bei der Registrierung, wird es entfernt und der Aufbau
// ohne dieses Plugin wiederholt (eine teilweise mutierte Instanz waere
// undefiniert); der Fehler landet im Rueckgabe-Objekt { id: fehlertext }
// fuer die Deaktivierungs-Kette des Hosts.
function rebuildPipelines() {
  const errors = {};
  let built;
  let applying = true;
  while (applying) {
    applying = false;
    built = buildPipelines((id) => !activeEffectiveDisabled.has(id));
    for (const entry of externalMarkdownPlugins) {
      try {
        built.md.use(entry.plugin);
        built.mdPortable.use(entry.plugin);
      } catch (err) {
        errors[entry.id] = String((err && err.message) || err);
        externalMarkdownPlugins = externalMarkdownPlugins.filter((p) => p !== entry);
        applying = true;
        break;
      }
    }
  }
  md = built.md;
  mdPortable = built.mdPortable;
  // 4T-002792 (Epic 3E-000434), seit 4T-002802 fuer das ganze Dokument: Ob ein
  // %%-Marker in Code liegt, entscheidet allein die Anzeige, ohne eigene Regel
  // der Erkennung. Sie fragt die Instanz, die das Dokument zeichnet: die
  // portable bei einem Dokument mit Portable-Kennzeichnung, sonst die
  // gewoehnliche (auch im portablen Export, der genau das entfernt, was die
  // Anwendung verbirgt). Beide werden hier nach jedem Neuaufbau angemeldet,
  // samt eingehaengten externen Erweiterungen; ob deren Regeln die Kennung
  // anders lesen als den Marker, prueft die Code-Frage an der Instanz selbst.
  meldeZerlegerAn(md, mdPortable);
  zellHtmlPortabel = built.zellHtmlPortabel;
  // Exporte nachfuehren: perspective-table.js greift lazy per
  // require('./markdown.js').md zu und sieht damit die neue Instanz.
  module.exports.md = md;
  module.exports.mdPortable = mdPortable;
  return errors;
}

// Baut beide Instanzen fuer die uebergebene Disabled-Liste (rohe, vom
// Nutzer deaktivierte IDs; abhaengige Erweiterungen deaktivieren sich ueber
// effectiveDisabledSet mit). Unveraenderter effektiver Zustand ist ein
// No-op (false); sonst true. Render-Cache-Invalidierung und Re-Render
// verantwortet der Aufrufer (Renderer-Lebenszyklus).
// 4T-002449: Der Funktions-Katalog bekommt den wirksamen Stand vor dem No-op,
// damit Fließtext, Datentabelle und Diagramme der Pipeline schalten.
function configureExtensions(disabledIds) {
  const effective = effectiveDisabledSet(disabledIds);
  setDisabledFunctionExtensions(effective);
  const key = [...effective].sort().join(',');
  if (key === activeDisabledKey) return false;
  activeDisabledKey = key;
  activeEffectiveDisabled = effective;
  rebuildPipelines();
  return true;
}

// 4T-000299: aktiven Satz externer markdown-it-Plugins setzen (Preload-
// Loader). Unveraenderter Satz (IDs und Versionen) ist ein No-op; sonst
// werden beide Instanzen neu aufgebaut. Rueckgabe: { id: fehlertext } der
// beim Aufbau gescheiterten Plugins (leer = alles registriert).
function configureExternalMarkdownPlugins(list) {
  const next = Array.isArray(list)
    ? list.filter((p) => p && typeof p.id === 'string' && typeof p.plugin === 'function')
    : [];
  const key = next
    .map((p) => `${p.id}@${String(p.version || '')}`)
    .sort()
    .join(',');
  if (key === activeExternalKey) return {};
  activeExternalKey = key;
  externalMarkdownPlugins = [...next];
  return rebuildPipelines();
}

// --- 4T-000282 (Epic 3E-000050): Frontmatter-Zeile im Gerenderten -------------
// Bei aktivem Schalter stellt renderMarkdown dem Body-HTML einen
// Frontmatter-Block voran: zusammengeklappte Kopfzeile (Chevron, Label,
// Feldanzahl) plus <pre> mit dem Klartext-YAML ohne die Marker-Zeilen.
// Alle Render-Aufrufer (beide Panes, Lese-Ansicht, Live-Widget) erben das
// Verhalten aus dieser einen Quelle. Der Schalter kommt wie bei
// configureTaskStates von aussen (Renderer: Setting render.showFrontmatter,
// 4T-000284); das Modul bleibt Electron-frei und startet mit dem
// Product-Owner-Default an — Unit-/Snapshot-Tests laufen deterministisch.
// Lokalisierung: Label ueber data-i18n (applyTranslations), Feldanzahl
// ueber data-fm-count (applyFrontmatterLine im Renderer) — die Pipeline
// selbst gibt keine uebersetzten Strings aus.
let frontmatterDisplayEnabled = true;

function configureFrontmatterDisplay(enabled) {
  frontmatterDisplayEnabled = enabled !== false;
}

// 4T-000546 (Epic 3E-000097): normalisierte calendarSystems-Konfiguration des
// aktiven Bereichs fuer die Wert-Badges (gesetzt vom Renderer beim Start
// und ueber den calendar:changed-Broadcast; Muster configureFrontmatter-
// Display). null = kein Bereich/keine Konfiguration — Badges erscheinen
// dann als "unbekannter Kalender", der Roh-Text bleibt erhalten.
let activeCalendarConfig = null;

function setCalendarConfig(config) {
  activeCalendarConfig = config || null;
}

function getCalendarConfig() {
  return activeCalendarConfig;
}

// 4T-000470 (Epic 3E-000087): Globaler Nummerierungs-Zustand (Einstellung
// "Ueberschriften nummerieren" plus Start-Ebene), gesetzt vom Renderer ueber
// api.configureHeadingNumbering (Muster configureFrontmatterDisplay). Default
// aus (PO-Festlegung 2026-07-08). Der Dokument-Frontmatter-Schalter
// numbered-headings uebersteuert ihn pro Render-Aufruf.
let headingNumberingConfig = { enabled: false, startLevel: 1 };

function configureHeadingNumbering(cfg) {
  headingNumberingConfig = {
    enabled: !!(cfg && cfg.enabled),
    startLevel: cfg && cfg.startLevel === 2 ? 2 : 1,
  };
}

// Loest den effektiven Nummerierungs-Zustand eines Dokuments auf: der
// Frontmatter-Schalter numbered-headings (nur echtes true/false) uebersteuert
// die globale Einstellung; die Start-Ebene bleibt global (nur global
// konfigurierbar). Rueckgabe geht als env.headingNumbering in die Pipeline.
function resolveHeadingNumbering(fmData) {
  let enabled = headingNumberingConfig.enabled;
  if (fmData && typeof fmData === 'object') {
    const v = fmData['numbered-headings'];
    if (v === true || v === false) enabled = v;
  }
  return { enabled, startLevel: headingNumberingConfig.startLevel };
}

function renderFrontmatterBlockHtml(fm) {
  // CRLF normalisieren; yamlText traegt kein abschliessendes Newline.
  const yamlRaw = String(fm.yamlText || '').replace(/\r\n/g, '\n');
  // Optik-Konsistenz mit Fenced-Code-Bloecken: hljs-YAML-Highlighting
  // (Text-Inhalt bleibt originalgetreu inkl. Kommentaren); Fallback auf
  // reines Escaping, falls der Tokenizer wirft.
  let yamlHtml;
  try {
    yamlHtml = hljs.highlight(yamlRaw, { language: 'yaml', ignoreIllegals: true }).value;
  } catch {
    yamlHtml = escapeHtml(yamlRaw);
  }
  // Feldanzahl nur bei parsebarem YAML; bei Parse-Fehlern wird der
  // Roh-Text trotzdem gezeigt (das Properties-Panel meldet den Fehler).
  const count = fm.data && !fm.parseError ? Object.keys(fm.data).length : null;
  const countSpan =
    count == null ? '' : `<span class="frontmatter-count" data-fm-count="${count}"></span>`;
  // data-source-line="1": der Block vertritt die Frontmatter-Zeilen im
  // Scroll-Sync-Mapping (Kopf des Dokuments). Kopfzeile als <button>:
  // nativ fokussierbar, Enter/Leertaste loesen den Klick-Pin aus.
  return (
    `<div class="frontmatter-block" data-source-line="1">` +
    `<button type="button" class="frontmatter-header" aria-expanded="false">` +
    `<span class="frontmatter-chevron" aria-hidden="true"></span>` +
    `<span class="frontmatter-label" data-i18n="frontmatter.line.label">Frontmatter</span>` +
    countSpan +
    `</button>` +
    `<pre class="frontmatter-yaml"><code class="hljs language-yaml">${yamlHtml}</code></pre>` +
    `</div>\n`
  );
}

// 4T-000179: Kern-Render ohne Bild-Aufloesung (resolveImagesForBase bleibt
// als fs-naher Schritt im Preload). lang kommt als Parameter, weil dieses
// Modul auch ausserhalb eines DOM-Kontexts laufen koennen muss.
// 4T-000282: opts.frontmatterBlock === false unterdrueckt den Frontmatter-
// Block unabhaengig vom Schalter (Markdown-Embeds zeigen nur den Inhalt).
function renderMarkdown(text, lang, opts) {
  const src = String(text || '');
  const fm = extractFrontmatter(src);
  // K-01 (4T-000189): Portable-Marker tolerant erkennen — in Zeile 1
  // (Alt-Exporte und Exporte ohne Frontmatter) ODER direkt nach dem
  // Frontmatter-Block (Neu-Exporte). 4T-003047 (Epic 3E-000463): beide
  // Schreibweisen der Kennzeichnung, gemeinsame Erkennung mit der
  // Kommentar-Erkennung in portabel-vermerk.js.
  const isPortable = istPortablerExport(src);
  const renderer = isPortable ? mdPortable : md;
  // 4T-000282: Zeilen-Offset des abgetrennten Frontmatters an den
  // sourceLineMapper durchreichen (raw endet mit dem Newline der
  // Schliess-Zeile; die Newline-Anzahl ist die Zeilenzahl des Blocks).
  const sourceLineOffset = fm.raw != null ? (fm.raw.match(/\n/g) || []).length : 0;
  // 4T-000479 (Epic 3E-000089): %%-Kommentare vor dem Rendern zeilentreu
  // entfernen — wirkt damit automatisch fuer Viewer, Portable-Anzeige,
  // Reading, PDF und Live-Block-Widgets (alle rendern ueber diesen
  // Chokepoint). 4T-003046 (Story 4S-000127, AK10): in jedem Arbeitsmodus,
  // auch bei abgeschalteter Erweiterung «Kommentare».
  const body = stripPercentComments(fm.body);
  // 4T-000470 (Epic 3E-000087): effektiven Nummerierungs-Zustand (global ->
  // Dokument) an die Pipeline durchreichen; der heading_numbers-Ruler liest
  // env.headingNumbering. Bei deaktivierter Erweiterung ist der Ruler nicht
  // registriert (Marker bleiben Literal, keine Nummern).
  const bodyHtml = renderer.render(body, {
    lang: lang || 'de',
    sourceLineOffset,
    headingNumbering: resolveHeadingNumbering(fm.data),
    // 4T-001547: Die Feld-Definition der Tabelle, gelesen aus dem Frontmatter
    // derselben Datei. Der Aufruf ist billig, weil er ohne den Behälter
    // `db-table` sofort zurückkommt; ein Dokument ohne Tabelle zahlt nichts.
    dbTable: parseTableDefinition(fm.data),
    // 4T-000546 (Epic 3E-000097): Kalender-Konfiguration fuer die Wert-Badges.
    calendarSystems: activeCalendarConfig,
    // 4T-000748: Einheiten-Namen der Zeitspannen-Badges.
    // 4T-001594: Bei einer eingespielten eigenen Sprache reicht der Aufrufer
    // ihren Katalog als opts.labelCatalog durch; ohne ihn bleibt es beim
    // Sprach-Code und damit beim bisherigen Weg.
    calendarLabels: portableLabels(lang, opts && opts.labelCatalog),
    // 4T-002054: Druck und PDF zeichnen eine gekürzte Datentabelle mit allen
    // Zeilen neu (print-preparation.js); die Anzeige kennt die Option nicht.
    datatableAlleZeilen: !!(opts && opts.datatableAlleZeilen),
    // 4T-002558, 4T-003251: was ein Live-Block vom übrigen Dokument braucht.
    ...umgebungLiveBlock(renderer, opts),
  });
  const showBlock =
    frontmatterDisplayEnabled && fm.raw != null && !(opts && opts.frontmatterBlock === false);
  // 4T-002630 (Epic 3E-000395, V2/V3): Titelbild nur auf Wunsch der Vollansicht
  // (opts.titelbild), vor der Frontmatter-Zeile; titelbildHtml(null) ist leer.
  const mitTitel = opts && opts.titelbild === true && !activeEffectiveDisabled.has('cover-image');
  const titel = mitTitel ? titelbildHtml(titelbildAngaben(fm.parseError ? null : fm.data)) : '';
  return titel + (showBlock ? renderFrontmatterBlockHtml(fm) : '') + bodyHtml;
}

function convertMarkdownPortable(markdownText, addMarker = true, lang = 'de', labelCatalog) {
  const source = String(markdownText || '');
  // 4T-000293: pro Erweiterung konvertiert der Export nur bei aktivem
  // Schalter; die Marker-ERKENNUNG in renderMarkdown bleibt Kern, damit
  // frueher exportierte Dateien ihre eingebetteten Tabellen weiter
  // anzeigen. Die uebrigen drei Schalter liest portable-fences.js aus
  // denselben Mengen; dieser bleibt hier, weil das Alt-Verhalten unten an
  // ihm haengt.
  const tableEnabled = !activeEffectiveDisabled.has('perspective-table');
  // K-01 (4T-000189): YAML-Frontmatter intakt am Datei-Anfang lassen — der
  // Marker davor brach die '---'-in-Zeile-1-Erkennung sowohl der eigenen
  // App (Properties-Sidebar leer, Block als Fliesstext) als auch fremder
  // Renderer (GitHub/Obsidian zeigten das YAML als Text). Der Marker
  // steht jetzt direkt NACH dem Frontmatter-Block.
  const fm = extractFrontmatter(source);
  const head = fm.raw != null ? source.slice(0, fm.endOffset) : '';
  const restSource = fm.raw != null ? source.slice(fm.endOffset) : source;
  // 4T-001777 (Epic 3E-000291): Die Canvas-Fence wird durch ihre strukturierte
  // Entsprechung ersetzt (Entscheidung E7). An den Schalter der Erweiterung
  // gebunden wie jede andere Ersetzung: abgeschaltet bleibt die Fence ein
  // lesbarer Code-Block (E6).
  //
  // **Sie steht als ERSTE Ersetzung und vor allen übrigen Schritten**, weil der
  // Karten-Text gewöhnliches Markdown des Dokuments ist: Aus der Fence gehoben,
  // durchläuft er danach dieselben Regeln wie der Text ringsherum — der
  // %%-Kommentar verschwindet, der Zeilenende-Marker fällt weg, die
  // Inline-Berechnung brennt ihr Ergebnis ein. Genau das ist die Festlegung
  // «eine Regel für das ganze Dokument statt einer Sonderbehandlung der
  // Fläche». Liefe sie am Ende, bliebe ein privater Kommentar aus einer Karte
  // im Export stehen, weil der code-bewusste Kommentar-Strip den Fence-Inhalt
  // übergeht.
  //
  // Die Entsprechung ist **Markdown und kein HTML**; sie braucht weder den
  // Portable-Marker noch die mdPortable-Ansicht. Ersetzt wird allein ein Zaun der
  // **obersten Ebene**: Ein Zaun in einem äußeren Zaun ist zitierter Text.
  //
  // **Der Zaun-Ausklang ist `zeile` und nicht die Vorgabe `block`** (4T-002102):
  // Jene sichert hinter einem HTML-Block die Leerzeile, an der er nach CommonMark
  // erst endet. Hier steht Markdown; es bleibt allein der Rest der Schluss-Zeile,
  // und die Leerzeile danach trennt den nächsten Absatz von der Verbindungs-Liste.
  //
  // 4T-002037 (Epic 3E-000360): Die Fläche wird nach der Zaun-Regel der
  // Anwendung erkannt wie die übrigen Ersetzungen (`ersetzeObersteEbene` in
  // portable-fences.js), in jeder Form, die die Ansicht als Fläche zeigt; der
  // eigene Ausdruck verlangte einen Backtick-Zaun, das Info-Wort ohne Leerraum
  // davor und einen genau gleichen Schluss-Zaun.
  // 4T-002797: Beschriftungen ohne Kommentare nach der Regel der Fläche;
  // den Text der Text-Karten befreit danach die Regel des Fließtexts.
  // 4T-003046 (Story 4S-000127, AK10): unabhängig vom Schalter der Erweiterung.
  const flaechenOpts = { ohneKommentare: true };
  const flaeche = activeEffectiveDisabled.has(CANVAS_EXTENSION_ID)
    ? { text: restSource, getroffen: false }
    : ersetzeObersteEbene(
        restSource,
        'perspective-canvas',
        (content) => canvasPortabel(content, portableLabels(lang, labelCatalog), flaechenOpts),
        { ausklang: 'zeile' },
      );
  const { text: restMitFlaeche, getroffen: canvasConverted } = flaeche;
  // 4T-000479 (Epic 3E-000089): %%-Kommentare gehoeren nie in den exportierten
  // Datei-Text (Kommentare sind privat; keine Export-Option). Der Strip
  // laeuft code-bewusst VOR der Fence-Konvertierung. 4T-003046 (Story
  // 4S-000127, AK10): auch bei abgeschalteter Erweiterung «Kommentare».
  // 4T-002838: danach die Rümpfe der Sonder-Blöcke nach der Regel ihrer Sprache.
  const rest = textOhneKommentare(restMitFlaeche, activeEffectiveDisabled, md);
  const commentsStripped = rest !== restMitFlaeche;
  // 4T-000470 (Epic 3E-000087): Zeilenende-Marker {-}/{+} auch aus dem
  // exportierten Text nehmen (Marker in keinem Export sichtbar). PO-
  // Entscheidung 2026-07-12: KEINE Nummern einbrennen — der Portable-Text
  // bleibt Standard-Markdown, die Nummern sind reine Anzeige. Nur bei
  // aktiver Erweiterung; code-bewusst (Fenced-Code bleibt unberuehrt).
  const restForExport = activeEffectiveDisabled.has('heading-numbering')
    ? rest
    : stripHeadingMarkers(rest);
  const headingMarkersStripped = restForExport !== rest;
  // 4T-000596 (Epic 3E-000111): Inline-Berechnungen als selbsttragende Ergebnis-
  // Spans in den Export einbrennen (der exportierte Text zeigt das Ergebnis
  // auch in anderen Markdown-Programmen). Code-bewusst VOR der Fence-
  // Konvertierung; fehlerhafte Ausdrücke bleiben roh (Quelltext-Erhalt).
  // Konvertierte Spans sind Roh-HTML und brauchen die mdPortable-Ansicht —
  // inlineCalcConverted erzwingt deshalb unten den Marker-Pfad.
  const restAfterCalc = activeEffectiveDisabled.has('inline-calc')
    ? restForExport
    : convertInlineCalc(restForExport);
  const inlineCalcConverted = restAfterCalc !== restForExport;
  // K-12 (4T-000189): KaTeX fuer die Dauer der Export-Konvertierung
  // deaktivieren — `$…$` in Tabellen-Zellen bleibt Quelltext (Graceful
  // Degradation wie im Fliesstext des Exports, den die Konvertierung
  // ohnehin nicht anfasst); eingefrorenes KaTeX-HTML saehe ohne das
  // KaTeX-Stylesheet beim Empfaenger defekt aus. Die Viewer-Anzeige von
  // Portable-Dateien behaelt gerenderte Fliesstext-Formeln. Reentranz-
  // Zaehler, weil die Zell-Konvertierung (perspective-table.js) fuer Block-
  // Inhalte rekursiv hierher zurueckruft — ein einfaches try/finally
  // wuerde KaTeX sonst schon nach der ersten inneren Zelle reaktivieren.
  disablePortableMath();
  let fences;
  try {
    // 4T-001548: Der Datensatz-Block bekommt als einziges Konstrukt die
    // Feld-Definition seiner Datei mit; seine Spalten stehen nach E3.2
    // ausserhalb der Fence, im Frontmatter, das oben schon gelesen ist.
    fences = convertPortableFences(restAfterCalc, {
      tableEnabled,
      datatableEnabled: !activeEffectiveDisabled.has('perspective-datatable'),
      zellHtml: zellHtmlPortabel,
      ohneKommentare: true,
      eventsEnabled: !activeEffectiveDisabled.has('events'),
      eventsLegacy: eventsLegacyStand(),
      recordsEnabled: !activeEffectiveDisabled.has('database'),
      tocEnabled: !activeEffectiveDisabled.has(TOC_EXTENSION_ID),
      fields: (parseTableDefinition(fm.data) || {}).fields || [],
      labels: portableLabels(lang, labelCatalog),
    });
  } finally {
    enablePortableMath();
  }
  const converted = fences.text;
  if (!addMarker) return head + converted;
  // Alt-Verhalten bei deaktivierter Perspective-Table-Erweiterung: ohne
  // konvertierte Datatable bleibt der Text komplett unveraendert (kein
  // Marker — er dient allein den eingebetteten HTML-Tabellen). 4T-000479:
  // gestrippte Kommentare erzwingen den zusammengesetzten Rueckgabe-Pfad,
  // brauchen aber selbst keinen Marker. 4T-001548: der Datensatz-Block reiht
  // sich ein — seine Tabelle braucht den Marker aus demselben Grund.
  const htmlEingesetzt = fences.datatable || fences.events || fences.records;
  if (!tableEnabled && !htmlEingesetzt && !inlineCalcConverted) {
    // 4T-001777: Die ersetzte Fläche erzwingt den zusammengesetzten
    // Rückgabe-Pfad, braucht aber keinen Marker — sie ist Markdown, kein
    // Roh-HTML. Dieselbe Stellung wie die gestrippten Kommentare darüber.
    // 4T-002558: ebenso das Inhaltsverzeichnis, eine Markdown-Liste.
    return commentsStripped || headingMarkersStripped || canvasConverted || fences.toc
      ? head + converted
      : source;
  }
  const sep = converted.startsWith('\n') ? '\n' : '\n\n';
  return `${head}${PERSPECTIVE_PORTABLE_MARKER}${sep}${converted}`;
}

// 4T-002797 (Epic 3E-000449): der Quelltext ohne private Kommentare für Druck,
// PDF und HTML-Export aus der Quelltext-Ansicht, nach denselben Regeln wie der
// portable Export (Fließtext, dann die Rümpfe der Sonder-Blöcke auf jeder
// Ebene) und mit dem Schalter-Stand dieser Instanz. Erwartet den Text ohne
// Frontmatter; der Anzeige-Prozess fragt über die Brücke. Was keine
// Zeichenkette ist, bleibt ohne Antwort (null).
function quelltextOhneKommentare(text) {
  return typeof text === 'string' ? textOhneKommentare(text, activeEffectiveDisabled, md) : null;
}

module.exports = {
  md,
  mdPortable,
  quelltextOhneKommentare,
  renderMarkdown,
  convertMarkdownPortable,
  configureExtensions,
  configureExternalMarkdownPlugins,
  configureFrontmatterDisplay,
  configureHeadingNumbering,
  // 4T-000546 (Epic 3E-000097): Kalender-Konfiguration der Wert-Badges.
  setCalendarConfig,
  getCalendarConfig,
  PERSPECTIVE_PORTABLE_MARKER,
};

// Initial-Aufbau NACH dem module.exports-Setup: configureExtensions weist
// module.exports.md/mdPortable neu zu und braucht das fertige Objekt.
configureExtensions([]);
