// 4T-003267 (Epic 3E-000500): Welche Erweiterungen ändern das Sprungziel
// (den Anker) einer Überschrift?
//
// **Warum zwei Listen.** Der Bereichs-Index bildet die Anker mit dem Zerleger
// der Anzeige und muss neu gebaut werden, wenn ein Umlegen sie ändert. Ein
// Neuaufbau bei jedem Umlegen nähme Abfragen und Verweis-Prüfung ohne Not für
// die Dauer des Einlesens die Antwort. `regelSchluessel`
// (src/main/index/index-kommentare.js) lässt deshalb allein die neutralen
// Kennungen aus: Eine vergessene oder fremde Kennung kostet höchstens einen
// unnötigen Neuaufbau und ergibt nie falsche Anker.
//
// **Wirksam ist, was in irgendeiner Überschrift wirkt**, auch in einer seltenen.
// Einige Erweiterungen ändern den Anker nur in Verbindung mit Unterstrichen
// (`==a _b== c_`), mit einer abgeschalteten zweiten Erweiterung (`{-}` ohne
// «attributes») oder bei einer unterstrichenen Überschrift, deren Zeile sie als
// Block lesen (`::: name` über `===`).
//
// Vollständigkeit und Zuordnung hält
// test/unit/anker-erweiterungen-vollstaendig.test.js fest; eine neue
// Erweiterung gehört in genau eine der Listen.
'use strict';

const ANKER_WIRKSAM = Object.freeze([
  'abbreviations',
  'attributes',
  'critic-markup',
  'custom-calendars',
  'custom-containers',
  'emoji',
  'figures',
  'footnotes',
  'heading-numbering',
  'highlight',
  'inline-calc',
  'katex',
  'spoiler',
  'tags',
  'typography',
  'wiki-embeds',
  'wiki-links',
]);

const ANKER_NEUTRAL = Object.freeze([
  'area-links',
  'area-stats',
  'autocomplete',
  'bookmarks',
  'books',
  'callouts',
  'canvas',
  'clock',
  'code-copy',
  'code-highlight',
  'command-placement',
  'comments',
  'cover-image',
  'custom-locale',
  'dashboard',
  'database',
  'date-picker',
  'definition-lists',
  'demo-area',
  'events',
  'focus-mode',
  'formula-library',
  'frontmatter-timestamps',
  'graph-view',
  'journals',
  'kanban',
  'line-blocks',
  'linter',
  'mermaid',
  'mindmap',
  'my-extended-memory',
  'outliner',
  'perspective-chart',
  'perspective-datatable',
  'perspective-table',
  'presentation',
  'property-profiles',
  'property-value-suggestions',
  'query-chart',
  'reminders',
  'setup-exchange',
  'sidebar-collapse',
  'spellcheck',
  'tab-groups',
  'table-tools',
  'task-states',
  'tasks',
  'templates',
  'title-line',
  'toc-block',
  'toolbar',
  'word-count',
  'workflows',
  'workspaces',
]);

module.exports = { ANKER_NEUTRAL, ANKER_WIRKSAM };
