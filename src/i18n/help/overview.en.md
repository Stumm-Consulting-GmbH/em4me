# Manual

![EM4me](../assets/em4me-logo.svg)

_extended memory for me_

Welcome to the EM4me manual. This overview page is the entry point; each section opens as its own tab and behaves like any other tab — move it, place it in the second column, or keep it open next to your own work.

**First time here?** The product tour covers eleven stations in the running program, showing what sets this application apart and pointing at the control in question each time. It starts by itself on the first program launch; afterwards "Help → Product Tour" starts it again, and it can be cancelled at any time. The manual answers the specific questions that follow.

## Reference

- [Benefits and ways of working](benefits.md) — what the app is good for: the ways of working from tabs to bookshelves, and the scope of the Markdown language.
- [Features](functions.md) — every app feature as a table: what it does and how to reach it.
- [Keyboard shortcuts](shortcuts.md) — the currently effective shortcuts, including your own rebindings.

## Writing Markdown

- [Markdown basics](markdown-basics.md) — the Markdown core: headings, emphasis, lists, tables, links, plus CommonMark specialties.
- [Editor context menu](context-menu.md) — formatting by right-click: menu structure, selection semantics, toggles with check marks, read-only and live mode.
- [Format toolbar](toolbar.md) — formatting by button: visibility in edit mode, state display, heading menu, table grid, custom assignment.
- [Block constructs](blocks.md) — callouts, custom containers, definition lists, line blocks, footnotes, table of contents block.
- [Inline constructs](inline.md) — highlight, sub-/superscript, underline, spoiler, Critic Markup, spans and abbreviations.
- [Images](images.md) — image syntax, size hints, implicit figures, enlarging an image.
- [Attachments](attachments.md) — pasting and dragging files in: storage location and setting, naming, opening in the default program.
- [Math and diagrams](math-diagrams.md) — KaTeX formulas, Mermaid diagrams, code blocks with syntax highlighting.
- [Emoji](emoji.md) — how shortcodes work, plus a curated code selection.
- [Perspective Table](perspective-table.md) — tables with multi-line block cells: syntax, examples, sorting, export.

## Tasks, appointments and time

- [Task lists](tasks.md) — task lists with standard and extended states.
- [Reminders](reminders.md) — notification times on tasks with ⏰: notification and catch-up dialog in every window with its origin, reminder list; the announcement runs only while the app is running.
- [Events](events.md) — appointments, birthdays and anniversaries in the document: event block with tiered time differences, milestones, filters and four views, aggregation via frontmatter, links.
- [Calendar systems](custom-calendars.md) — freely definable time reckonings per area: blocks with parallel calendars, levels with five relation types, epochs, conversion, bundled templates, value syntax in the document and picker.

## Metadata, data and queries

- [Frontmatter and properties](frontmatter.md) — YAML metadata and the properties sidebar.
- [Property Profiles](property-profiles.md) — central field definitions with type, value range and default value: profile files, assignment by field, tag and folder, default profile, inheritance between profiles, value sets from note and query, profile symbol at the document, effect in both property editors.
- [Block properties](block-properties.md) — typed properties per block anchor: panel following the cursor, orphaned data, anchor renaming, indicator on the block.
- [Perspective Query](frontmatter-query.md) — dynamic lists and tables of files, blocks, tasks and records: clause language, sources including the exclusion of templates, file fields, the record level with linking through reference fields and hierarchies, functions, sorting, grouping and aggregation with `GROUP BY` and `HAVING`, multi-column layout, presentation form with the tree and the charts, export.
- [Dashboards](dashboards.md) — tiles with query results in rows: filters at the top with placeholders in the queries, key figure, list, table, bars, pie and text, widths in a grid of twelfths, tile with a query file, comment lines, notes and error tiles, views, printing and export, distinction from the "Dashboard" view of events.
- [Perspective Datatable](datatable.md) — typed data table with calculation functions: column types, aggregates, computed columns, grid editing, sorting and filtering.
- [Formula library](formula-library.md) — ready-made formulas for every place that calculates: humidity and dew point, financial mathematics, percentages, unit conversion, body mass index and physical constants, each with arguments, units, example, source and valid range, plus the basic functions and constants of the core and the switch of the extension.
- [Charts for tables](charts.md) — the values of a data table as a line, bar, pie or donut chart: name of the table, entries of the block, data series from columns or rows, a table in another document, notices, colors, printing and export.
- [Database](database.md) — tables with a file of their own: definition in the frontmatter, eight column types with type-specific settings, labels in several languages, record identifier with business key, relationships between tables with deletion protection, validation rules and conditional editability, the fact sheet of the database, the records in the data block together with their display, their findability through search, links and queries, the query file as a named query, the form for creating, changing and deleting single records together with the form as a file, the list form for maintaining many records in a grid and the permissions through roles in the fact sheet, saving by the application, the change records and the locks, the consistency check across the stock and the usage of tables and records, the splitting of large data sets across several files, the card form with a document of its own per record, the area as a database with its overview and its section of queries, switching the database off, changing fields later together with the schema level, exporting and importing as a CSV file, the way from the datatable to the database table, changing the storage form, and passing on as a package including importing and updating.
- [Script blocks](scripts.md) — JavaScript in the document: isolated sandbox, trust model with default off, read-only pq API with data, output, and helper functions, examples.

## Connecting and organizing

- [Linking](linking.md) — wiki links, anchors, embeds, tags and autocomplete.
- [Subpages](subpages.md) — page hierarchy via file names: separator ∕ (U+2215), relative links, breadcrumb and renaming with cascade.
- [Splitting large documents](document-parts.md) — very large documents live in several files and are treated as one: threshold, cutting at headings, naming with • (U+2022), missing parts and rejoining.
- [Graph view](graph.md) — link relations as an interactive graph: area graph as a tab, file graph as a panel with depth and direction.
- [Bookmarks](bookmarks.md) — keeping files in two sections: general and area-bound bookmarks with relative paths, adding, converting, order.
- [Templates](templates.md) — applying Markdown templates: templates folder with area override, exclusion of templates from queries, placeholders with dialogs, cursor target, folder rules.
- [Journals](journals.md) — periodic documents per area: shelves and granularities, folder and name patterns, calendar panel, navigation block, automatic date properties.
- [Books](books.md) — several files as a book with a declared reading order: book folder with companion file, table of contents with structure maintenance, reading across chapter boundaries, moving with follow-up, repairing missing chapters, settings of a book and a shelf with their own details.
- [Applications, windows and areas](apps-windows.md) — multiple starts, window management and the title system.
- [My Extended Memory](my-extended-memory.md) — one shared view of the workspaces, areas, books and bookshelves you added yourself: adding from a suggestion or a folder dialog, key figures with their timestamp, a detail view per container kind, access to exporting and importing your own setup.
- [Document history](history.md) — recording changes: Markdown data companion file, switches on three levels, comparing and restoring revisions.
- [Document notes](notes.md) — one note per document: sidebar panel with toggleable preview, automatic saving in the companion file, distinction from the history.

## Interface, tools and extensions

- [Views and display](views-display.md) — views per tab and the appearance of the app: the eight views including live mode, editor display, theme and focus mode, zoom, content width and fonts, status bar, settings, language and menu bar.
- [Mind map view](mindmap.md) — headings and lists of a document as a map: root position in five directions, collapsing, zoom, notes on the node, jump to the source, search in the map, default per document.
- [Canvas surface](canvas.md) — cards and connections placed freely on a surface inside the document: creating a surface, the canvas view, tabs for several surfaces, handling cards and connections, the block outside the view, the storage format.
- [Kanban board](kanban.md) — the tasks of one document as a board: creating and converting a board, handling columns and cards, moving with the mouse, the column that marks cards as done, dates and tags on the card, the limit per column, the archive, filtering cards, the board settings, a note from a card, details of the linked note, links and the date on the card, the storage format, the distinction from the task query.
- [Presentation](presentation.md) — a document as a set of slides: flag and separation rule, control keys in the front matter, three themes and values of your own, background image and split layout, page number, header and footer, settings per slide and separating at headings, custom themes and the design dialog, speaker notes, the Slides view, slide overview, slide show in full screen, revealing lists, slide show in a separate window and presenter view, export as PDF and as HTML pages with optional notes, as a PowerPoint file always with notes and as images, working together with other tools.
- [Sidebar](sidebar.md) — arranging panels: side, order, tab groups, widths.
- [Color schemes](color-schemes.md) — colors via named slots: mode assignment, own schemes as copies, live preview, limits.
- [Tools](tools.md) — Markdown linter, search with regex, search and replace, table editor.
- [Command placement](command-placement.md) — commands as permanent custom access points: status bar buttons, hide list, context menu entries, macros.
- [Workflows](workflows.md) — recurring steps as a Markdown file with fixed commands: structure and command lines, checking before running, the commands for files, content and the app, maintenance commands, sources and placeholders, ways to start, conditions and repetitions, script step, database commands, text commands and files of the database, schedule and arming, events, workflows folder and menu, workflows of linked areas, run state with journal and the Workflow runs page, limits.
- [Extensions](extensions.md) — enable or disable features individually: categories, working modes including custom ones, dependencies, effect of the disabled state.
- [Exporting and importing settings](setup-exchange.md) — take your own setup with you: choice of data kinds down to individual calendar blocks, structure of the exchange file, preview before applying, merging with existing values, version compatibility.
- [Your own interface language](custom-locale.md) — translate the interface yourself: download the template, translate it in your own editor, load and check it, select it, fallback to English, updating and removing, storage of the language file.
- [Installed version](installed-version.md) — EM4me with the setup wizard: the pages of the wizard, the file association as a choice before installation, installing over an earlier version, changing the association later in Windows, removing.
- [Portable version](portable-version.md) — EM4me without installation: starting the program file, the data folder next to it and taking it along, location of the data under "Help → About…", first start and taking your own setup along, behaviour at a location without write access, what remains on the computer, differences from the installed version.
- [Creating extensions](extensions-dev.md) — develop your own external extensions: manifest, extension API, reference example, security notes.

## Usage tips

- All manual pages are read-only; the views (Rendered, Split, Source, Live and Mind map) are freely selectable.
- The **split view** shows Markdown source and rendered result side by side — ideal for comparing the syntax examples on the topic pages with their output.
- The **table of contents** in the sidebar navigates within a page; **full-text search** (default `Ctrl+F`) searches it.
- When you switch the language in the status bar, open manual pages switch along immediately.
- News, roadmap and the current version are on the product website [em4me.ch](https://em4me.ch/). The link opens in the default browser.
