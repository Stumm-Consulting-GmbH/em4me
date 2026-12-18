# EM4me

A local Markdown editor for Windows and Linux. No account, no cloud, no
subscription: your notes stay files on your own disk.

EM4me edits the Markdown files you already have, in the folders where you
already keep them. Nothing is locked in a database, and what you write never
leaves the machine you write it on.

Downloads, screenshots, manual and roadmap: **[em4me.ch](https://em4me.ch)**

## What it does

- **Four views, one keystroke apart** — read the rendered page, edit the raw
  source, put both side by side, or work in the live view where formatting
  appears as you type and only the current line shows its Markdown. Every
  document opens where you last left it, in every view and after a restart.
- **Links that lead somewhere** — wiki links, headline and block anchors,
  embedded documents, tags and backlinks turn your notes into a connected
  set instead of a folder of loose files; a wiki link kept as a property in
  the head of a file counts as a link of that file, in backlinks, graph and
  queries alike. Read that net from two sides: as
  a graph that shows it as a surface, or as a tree from a document you
  pick, which lays the same links out in order. A file can also be found by
  typing its name, and the area statistics list the files nothing points to.
  A tag can be renamed everywhere it occurs at once, its hierarchy included.
  Back and Forward move between the places you visited, as in a browser,
  from the keyboard, the side mouse buttons, the View menu or two buttons in
  the status bar.
- **A surface for when order is not enough** — some thoughts have no
  sequence. A canvas is a surface inside an ordinary Markdown file: cards with
  their own text, placed where you put them and joined by labelled, coloured
  lines. Shapes in six types and labelled group rectangles that take their
  members along when moved sit on the same surface, and one stacking order
  decides what lies on top. A card can also show another document — the whole
  file or just one heading or block — or an image from your area, and such a
  reference counts in your network of links like any other. A list beside the
  surface names everything on it, so the surface can be worked entirely from
  the keyboard — create, label, connect, delete — and searched within. Hand the
  document on as portable Markdown and the surface comes along as readable
  text: every card with its own wording, groups and labelled shapes in the
  order they lie in, and a list of the connections; only the placement stays
  behind. A surface can also be written out as a file in the open JSON Canvas
  format and read back in from one, so it can be exchanged with other tools
  that speak that format; what the other side has no equivalent for gets the
  closest substitute, a report after every exchange names what came across and
  what did not, and there is no promise that nothing is lost. Unlike
  the graph it computes nothing, it keeps what you laid out, and because it
  lives as plain text inside the document, the cards stay readable anywhere.
- **Your tasks as a board** — a task document can be shown as a Kanban board:
  its lists stand side by side as columns, and every task line is a card in
  them. Cards and columns are created, edited and dragged with the mouse, a
  column can mark the cards dragged into it as done, and every action is a
  single undo step. Cards show their details as badges — due date and time,
  read relative to today if you wish — with tags gathered at their foot; a
  column can carry a limit that is highlighted rather than enforced, a card can
  go to an archive at the end of the document, and a filter finds the card you
  are looking for. A card can also lead to a note of its own: in a single
  step the card text becomes a new document the card then links to, selected
  details from that note's header appear on the card, a link on a card opens
  its target, and the date can take you to that day's journal entry. How a
  board behaves is set once for all boards and, where needed, for a single
  board. No new kind of file and no second home for your tasks: the
  board is another view of an ordinary Markdown document, the order of the
  cards is the order of the lines, and boards kept with another widely used
  tool open here without conversion, their settings included.
- **From document to talk** — put `presentation: true` in the head of a
  Markdown document, and a line `---` separates its slides. A view of its own
  shows them one at a time, in one of three themes or a theme of your own,
  with colours and font adjustable for that one file or for a single slide, a
  background image or a slide split into picture and text, page numbers,
  header and footer, and with speaker notes. An overview shows all slides as a
  grid, list points can be revealed one by one, and a crowded slide shrinks to
  fit. Present them full screen from the slide you are on, or in a window of
  their own on a second screen or projector while the presenter view shows you
  the next slide, your notes and the time; page through them with the
  keyboard, the mouse wheel or a click, and hand them on as a PDF with one
  slide per page or a folder of web pages that any browser shows without the
  application, both with your notes if you choose, as a PowerPoint file in
  which every slide appears as a picture exactly as in the slide show and your
  notes sit in the notes field, or as one picture per slide. The file stays
  ordinary Markdown, and presentations made for another widely used slide
  tool, marked `marp: true`, open here as well.
- **Tables that calculate and query** — data tables with typed columns
  calculate live, and links and tags in their text cells work as anywhere
  else; queries embed file lists that keep themselves current, filtered by
  properties, tags or tasks, grouped with counts and totals per group, and
  a query you need often can be kept as a document of its own. A dashboard
  block arranges key figures, lists, tables and charts from several queries
  as tiles in rows inside a document, with selection fields at the top that
  narrow all tiles at once, and a tile may point to a shared query document
  instead of carrying its own query. A block of
  its own draws a line, bar, pie or donut chart from a data table, which it
  refers to by name, even in another document; it holds no numbers of its
  own and follows the table as you type, on screen, in print and in the
  portable export. Wherever EM4me calculates — in the text, in a data
  table, in a query or in a property form — ten basic mathematical
  functions and four constants are always at hand, and the switchable
  extension «Formula library» adds 45 checked formulas and natural
  constants in six categories, each with a named source and a stated
  range of validity; a value outside that range gives a notice instead
  of a silent number. A cell range copied from a spreadsheet becomes a
  table with a header row when you paste it, and one undo brings back the
  plain text. All of it
  stays plain text inside your file.
- **A database made of Markdown files** — a file can state in its own head
  that it is a table: which fields it has, of what type, with labels in
  several languages and a key of your choosing. The records live in the body
  of that same file, one line per record, and are shown as a typed table while
  you read and while you write. Alternatively a table can keep each record as
  a document of its own, a card next to the table file: its fields sit in the
  file header, with room below for notes, images and attachments. A card is
  checked against the table's rules whenever you save it, and the table can
  name views, such as all books by an author, that appear under each card.
  A link can point at a single record and opens
  its form, or the card itself; an action in the form's header, Show in table document, takes you
  to its row,
  and a table that grows large is spread over several files at
  the record boundary,
  never inside a record. Because the description travels with the data, a
  table stays complete when you rename it, move it or hand it on, and it stays
  readable in any editor. Records are kept in a form generated from the table
  definition: every save takes effect completely or not at all, reserves the
  record while you edit it, leaves a change record next to the table and is
  checked against the table's key, its references to other tables and its
  validation rules. A consistency check finds what was changed by hand. The
  same query language that lists your files also queries the records: it
  follows references from one record to another, walks hierarchies such as an
  organisation chart across any number of levels and shows them as a tree,
  and groups, counts and totals the records, for instance books and pages per
  author. Fields can be changed after a table already holds records, tables can
  be exported to and filled from CSV files, and a whole database can be passed
  on as a single package file.
- **Journals from day to year** — daily, weekly, monthly, quarterly and
  yearly entries from your own folder and naming scheme, with built-in
  navigation through the periods. Open tasks of the last entry move on to
  the entry of the current period, by themselves when it is created or with
  a command, and are marked as carried over where they came from.
- **Routine steps written down once** — a workflow is an ordinary Markdown
  file with one step per line: create files and folders, also from your
  templates, rename, move with all links updated, append and insert text,
  set properties, run commands and macros. Before the first step the whole
  workflow is checked, and an error shows with line and reason above the
  block while nothing runs. You run it by hand from the File menu, the
  command palette, a keyboard shortcut or a button, and a page lists every
  run. Once armed, a workflow also runs by itself on a schedule, catching up
  on missed runs once, or when something happens in its area, such as a new
  file arriving in a folder or a task being completed, as long as the area is
  open. Conditions, loops over the files of a folder and a read-only script
  step decide which steps run. With the database switched on, a workflow also
  creates, changes and deletes records the same way the form does, with your
  permissions and all the rules of the table, writes the result of a query as
  a table into a note and repeats steps for every record of a query; it
  deletes records only when you start it by hand and after you confirm. Its
  general text and file commands respect the rules of the database too: a step
  that would change records, the fields of a card or the structure of a table
  stops the run, changes nothing and names the database command to use
  instead. A
  workflow acts only within your open area, overwrites nothing, deletes files
  only to the trash and only after you confirm, and never goes online.
- **Areas keep projects apart, and can still talk** — bind a window to a
  folder and it becomes a closed workspace: file dialogs, recent files and
  search stay inside it. An area can designate one of its files as a start
  page, so it opens where you want to begin, and its folder tree creates,
  copies, renames and deletes files without leaving the application — a copy
  is made in place with a running number in its name, and deletion goes
  to your system's recycle bin, never straight to nowhere. Where two areas
  belong together, you name the link yourself: give the other area a short
  handle and a link like `[[@handle:File]]` reaches across, templates
  included. The boundary stays closed otherwise — only what you entered is
  ever read. A door, not an open border.
- **Search and replace across a whole area** — searching reaches every file
  of the bound area, not only the open one, and so does replacing. The
  result list doubles as the preview: a checkbox in front of every match
  decides what is exchanged before anything is written. Each file that
  changes keeps its previous version in the document history, even when
  history is switched off, so an entire run can be taken back. The search
  also finds the records of database tables, as matches of their own in one
  group per table; a click opens the record in its form. The record block of
  a table stays out of the full-text search, so that a few large tables cannot
  slow down every other search of the area.
- **No size limit on a document** — a document that grows beyond about a
  megabyte is split across several files when saving and joined back into
  one when opening: one continuous text, one undo history, one search hit.
  Cuts are made only at headings, so no table, list or code block is ever
  torn apart; a database table is cut between two of its records instead. Every
  part stays an ordinary Markdown file.
- **Every change kept, if you want it** — optional per-document history
  recorded next to the file; compare versions line by line and restore any
  of them. Each entry also records the login name and the machine it came
  from, so a set of documents shared across devices or people stays
  traceable.
- **Saving is all or nothing** — a save writes a shadow copy next to the file
  and only then puts it in place. A crash or power cut in the middle leaves
  your document intact in its last complete state, never half-written; on
  network drives and in synchronisation folders the save retries rather than
  giving up at the first refusal.
- **On paper and on its way out** — print a document straight from the file
  menu through your system's print dialog, export it as PDF, or hand it on as
  portable Markdown with diagrams burned in as images, so the recipient sees
  them without owning the application. A document can also go out as a single
  HTML file that any browser shows without the application and without a
  network connection, images, diagrams and formulas included; private
  comments stay out, and whatever has no target in a single file, such as a
  link to another document, is kept as marked text instead of vanishing
  silently.
- **Only the features you want** — extra functions are extensions with a
  switch of their own; what you turn off disappears from menus, commands
  and rendering. Three working modes — Beginner, Advanced and Full — set the
  switches in one go, and a combination of your own can be saved under a
  name; a new installation starts with the essentials, an existing setup
  stays as it is. An extension that another one needs stays on until the
  one that needs it is switched off.
- **Your setup travels with you** — colours, shortcuts, buttons, templates,
  bookmarks, the extension switches and your own working modes can be written
  into a readable Markdown file and read back in on another machine, in full
  or in part, with a preview
  that says beforehand what will be added, replaced, renamed or skipped. A
  page of its own lists every workspace, area, book and bookshelf you entered
  there, with figures on what each holds and the moment those figures were
  taken; nothing is gathered behind your back, and no drive is scanned.
- **Five languages, and a sixth if you need one** — English, German, French,
  Spanish and Italian, for the interface and the built-in manual alike. Beyond
  those, a template of the English text can be translated in your own editor
  and loaded back in; whatever is still missing falls back to English entry by
  entry, so an unfinished translation is already usable.

Markdown rendering follows CommonMark plus a set of extensions, with math
(KaTeX), diagrams (Mermaid) that can be put together from ready-made building
blocks, a table of contents block that keeps itself current, a cover image
set by a property in the file head, and syntax highlighting (highlight.js).

## Download

Ready-made builds for both platforms are available on the product website:
[em4me.ch](https://em4me.ch), each in two forms — with and without
installation. All builds are 64-bit and need no runtime.

- **Windows**: installer, or a portable program file that runs without
  installation. EM4me targets
  Windows 11; Windows 10 should work too.
- **Linux**: `.deb` package for regular installation on Debian and Ubuntu
  systems, or an AppImage that runs without installation. The AppImage
  requires the libfuse2 library, which recent distributions no longer ship
  by default. Runtime behaviour is verified on an Ubuntu 24.04 base with an
  XFCE desktop; anything beyond that is untested compatibility.

Every release ships with SHA256 checksums, published on the website and in
the release entries of this repository, so the files can be verified from
two independent places.

### What the portable version leaves on the computer

The portable version is a single program file and is not installed.
Everything EM4me saves lies in the `Data` folder, which it creates next to the
program file at first start: settings, session, drafts and temporary files
too. Take the program file together with the `Data` folder with you, on a USB
stick for example, and you take everything with you. At startup the program
file unpacks the actual program into the Windows temporary folder and removes
it again on exit.

Your documents lie wherever you put them. In the folder of an area you open,
EM4me creates its area files as usual.

**What Windows records.** Windows keeps its own records about every program;
EM4me cannot switch that off. They show that EM4me ran on the computer, from
which location it was started and which folders you visited in its file
dialogs. Examples are the display name of the program, the remembered folder
views and the last folder visited in the file dialog, a graphics cache and the
modification time of two spell-checking files. This list is not complete. The
contents of your documents and the names of your files appear in none of the
records measured.

**What EM4me does about it.** The portable version adds nothing to the list
of recently used files, remembers the last folder visited only while it is
running, and adds no words to the dictionary; the spell check itself works as
usual.

If EM4me cannot create its `Data` folder next to the program file or write to
it, on a write-protected USB stick for example, it says so at startup and
quits.

## Building from source

Requirements: Node.js 20 or newer, on Windows. The Linux targets are built
from Windows inside a container — the way electron-builder documents for
foreign targets — so Docker has to be running for that step.

```bash
npm install
npm start           # run the app in development mode
npm test            # unit and snapshot tests
npm run test:e2e    # end-to-end tests (Playwright)
npm run build       # Windows: installer and portable program file
npm run build:linux # Linux: AppImage and .deb package (needs Docker)
```

## Feedback

Bug reports and feature requests are welcome as issues in this repository;
[CONTRIBUTING.md](./CONTRIBUTING.md) says what a good report contains.
Security vulnerabilities are reported privately, see
[SECURITY.md](./SECURITY.md).

## License

EM4me is licensed under the Apache License 2.0, see [LICENSE](./LICENSE)
and [NOTICE](./NOTICE). Copyright © 2026 Stumm-Consulting GmbH.
