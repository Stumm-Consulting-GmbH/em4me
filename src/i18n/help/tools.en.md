# Tools

Twelve helpers for daily text work: linter, spell checking, search, search and replace, table editor, printing, PDF export, HTML export, command palette, date and time entry, clock with alarms, timer, stopwatch and month calendar, title line. Access paths and default shortcuts are listed in the [features table](functions.md).

## Markdown linter

The linter subtly marks ten typical issues in the editor (Source, Split and Live view); hovering over a mark shows the explanation. The examples sit in code blocks so this page itself stays mark-free.

| Rule | Violation | Fix |
|---|---|---|
| Bare URL | `See https://example.org for details.` | `See [example](https://example.org) for details.` |
| Empty link text | `[](https://example.org)` | `[Example](https://example.org)` |
| Missing alt text | `![](image.png)` | `![Architecture sketch](image.png)` |
| Link or embed without target | `[[Typo-name]]`, `![[missing.png]]`, `[Text](missing.md)` | `[[Project plan]]` (existing file) |
| Broken anchor | `[[Project plan#Missing]]`, `[Text](<Project plan.md#missing>)` | `[[Project plan#Milestones]]` (existing anchor) |
| Name matches several files | `[[Minutes]]` (`Project-A/Minutes.md` and `Project-B/Minutes.md` in the area) | `[[Project-A/Minutes]]` (path in the link) |
| Ambiguous record name | `[[Personen#^Anna Muster]]` (two records with this display form) | `[[Personen#^r-00042]]` (identifier of the intended record) |
| Block anchor hides a record | `[[Personen#^Bert]]` (block anchor `^Bert` in the table file) | `[[Personen#^r-00002]]` (identifier of the record) |
| Unknown callout type | `> [!importantly] Title` | `> [!warning] Title` (type from the whitelist) |
| Unpaired comment marker | `Text %% without closing` | `Text %%private%% more` or `\%%` for a literal `%%` |

## Spell checking

Spell checking marks misspelled words in the editor (source and live view). It is off by default and is switched on under Settings → Spell checking.

Checking uses the spell checker of the operating system. The application brings no dictionary of its own and downloads none; without a network connection the check works exactly the same.

### Which language is checked

The language of the operating system applies, independently of the interface language. Setting the interface to Italian while the operating system runs in Portuguese gives a Portuguese check. A text in a language other than that of the operating system is therefore marked throughout; that is not a fault but the consequence of this decision. The checking language is changed in the language settings of the operating system.

There is deliberately no language selection inside the application. It would mean downloading dictionaries from the network, and that is precisely what should not happen.

### Correcting

A right-click on a marked word opens the editor context menu with up to five suggestions at the top. Clicking a suggestion replaces the word. Below them sits "Add to dictionary": the word then counts as correct permanently, across restarts as well. With no marked word under the pointer this part of the menu is absent.

The words added this way are listed under Settings → Spell checking and can be removed there individually.

In the [portable version](portable-version.md), adding and removing are not offered, because both would write into the dictionary of the operating system and thus outside its data folder; suggestions and replacing remain.

### Limit

Markdown syntax, paths and code are checked along with the rest, because the checker sees the text word by word and knows nothing about the markup. That is the reason the check is off by default.

### Extension

Spell checking is a switchable extension (Settings → Extensions). When off, marks, suggestions and the settings area are gone; the switch state is kept.

## Full-text search

The search (default `Ctrl+F`) finds live while typing; the search scope follows the view (source text or preview). Two toggles extend it: `.*` for regular expressions, `Aa` for case sensitivity. `F3` and `Shift+F3` jump between matches, in the search bar also `Enter` / `Shift+Enter`. The match jumped to then sits roughly in the middle of the visible area, as far as the content can scroll that far; this holds in every view and also when a file, a manual page or a settings section has to be opened first. If the match lies in a collapsed callout in the “Rendered” view or on a manual page, the callout unfolds when the match is reached and stays open.

The question mark in the search bar opens a regex quick reference; the most important patterns:

| Pattern | Meaning |
|---|---|
| `.` | any character |
| `*` / `+` / `?` | 0+, 1+ or 0–1 repetitions |
| `^` / `$` | start / end of line |
| `\d` / `\w` / `\s` | digit / word character / whitespace |
| `[abc]` / `[^abc]` | one / none of the characters |
| `a\|b` | a or b |

## Search and replace

In edit mode (default `Ctrl+H`) a replace row appears. With the regex toggle active, backreferences work in the replacement text: `$1`, `$2` for capture groups. "Replace All" is a single transaction, one `Ctrl+Z` undoes everything together. In an open area the same row works across the whole area instead of just the open file; see “Within an area”.

```text
Search:   (\d{2})\.(\d{2})\.(\d{4})
Replace:  $3-$2-$1
Effect:   12.06.2026 → 2026-06-12
```

## Where the search looks

The search scope follows the tab the search is opened in; the scopes exclude one another. With no tab open, the bound area decides:

| Active tab | The search covers |
|---|---|
| Single file | that file, in source or preview |
| File in an open area | **every** Markdown file of the area |
| Manual page | **all** manual pages, including those not open |
| Settings | **all** settings sections, including those never visited |
| No tab open, area bound | **every** Markdown file of the area |

The scope in effect is shown at the left of the search bar. In the mind map view the search looks through the map itself, also in an open area; see [Mind map view](mindmap.md).

Beyond the single file, matches appear in the sidebar panel **Search results**, grouped by file, page or settings section and with a count per group. A click opens the target and highlights the location, which then sits roughly in the middle, as when jumping; `F3` continues across the group boundary. If the location is not part of the visible text in the **Rendered** view, for example inside a link target or in the collapsed frontmatter, the click shows the nearest place and highlights nothing. In the list the arrow keys move the selection, and `Enter` jumps to the selected match. The selection is kept when the list is rebuilt for an unchanged search; only a new search starts again at the first match.

### Within an area

The **open file comes first** in the list, and with its unsaved state: whatever is in the editor right now is found, even before it is saved. Its matches are highlighted in the text as usual, the list comes in addition. For all other files the saved state on disk applies.

The search covers the Markdown files of the area. Other files and the application's companion files stay out. A **table file of the [database](database.md)** goes into the full text without the contents of its record block; its explanatory text stays searchable. Its records appear instead as matches of their own: behind the groups of the documents, one group per table with the addition «Records», each row with the display form of the record, the field and its value with the match highlighted, for an open table also from its unsaved state. A click opens the record in its form. While the replace row is open, these groups are left out, because replacing does not write into records. Details are on the «Database» page in the section «Findability: search and links»; anyone who opens the table file and searches inside it finds its records unchanged. Text in **private comments** between two `%%` markers is not found by the area search, in every working mode, and the line next to a match does not show it. Only the highlighting in the source of the open file still marks it, as the search in a single file does. This also applies to the field values of the records of a table file: a term that stands only in a private comment of a field value yields no record match, and the line of the match shows no comment text. In the frontmatter of a card, by contrast, `%%` is not a private comment but text of the value, and it is found.

With **no tab open** the area still counts: search and replace reach its files without a document having to be opened first. Two things fall away because they do not exist without an open file — the list is ordered purely alphabetically instead of putting one file first, and nothing is highlighted in any text.

**Replacing works across the whole area here.** Opening the replace row (`Ctrl+H`) adds a checkbox in the results list before every match and before every file; everything is selected to begin with. The list is therefore also the preview: whatever stays ticked gets replaced. “Replace all” runs over the selected positions, including in files that are not open at all. A report afterwards names the changed files, the skipped ones with their reason, and those that have changed since the search. What the search does not find, the run does not replace either: text in private comments stays unchanged. Anyone renaming a term across the whole area keeps the old one in their private notes.

**Every changed file gets its previous version into the document history — even when history is switched off.** This is not an option beside the run but part of writing: if the previous version cannot be secured, the file is not written. The way back is the history view of the file in question; the version from before the run is there.

In regex mode the backreferences `$1`, `$2` work as they do in a single file. Writing happens exclusively inside the area. A file that is open in a tab with unsaved changes is replaced in that tab and stays unsaved — a `Ctrl+Z` takes the whole run back there. Split documents are left out and appear in the report.

In a very large area the panel's status line notes that every search re-reads the files; the search then responds more slowly. When the search first has to read the area, for example on the first search, this can take a while with many files or over a network drive. As long as no match has come in, the search bar and the panel's status line report the reading instead of "No matches"; the matches then appear on their own, without typing again.

### In the manual and the settings

Switching sections in the settings saves nothing, a started draft is preserved. Replacing is off here because both are read-only. With the Markdown source of a manual page in front of you, that is the source view, the search covers that one page again.

**Compared with the command palette:** the palette finds **commands** by name and runs them. This search finds **text**. If you know what you want to do, use the palette; if you want to know where something is or what it is called, use the search.

**Compared with the Perspective query:** it filters files by their properties and lists them inside the document. The search finds running text, regardless of any property.
## Table editor

In pipe tables `Tab` jumps to the next and `Shift+Tab` to the previous cell. At the end of the last row, `Tab` or `Enter` create a new table row with the same column count; pressing `Enter` twice on an empty row leaves the table. Borderless tables (without outer pipes) are recognised as well. Structural operations (moving, inserting and deleting rows and columns, alignment, transposing) are offered by the **Table** submenu in the [Editor context menu](context-menu.md).

## Tables from a spreadsheet

A cell range copied in a spreadsheet becomes a pipe table with `Ctrl+V`, and likewise with **Paste** in the [editor context menu](context-menu.md). The first row of the range becomes the header row, and the status bar reports the conversion.

The conversion takes place when the clipboard carries the table form of a spreadsheet and the range has at least two rows and two columns with the same number of cells in each row. A line break inside a cell becomes a space, a vertical bar is protected as `\|` so that it does not split the cell, and an empty cell stays empty. If the cursor is in the middle of a line, the table goes on lines of its own, with a blank line to the text before and after it; inside a quote or a callout, every table row carries the prefix of the line where it is pasted. Inside source code areas, in the frontmatter, in an existing table and with several cursors, plain text is pasted; an image of the cells supplied by the spreadsheet is not stored as an [attachment](attachments.md).

### Undo in two steps

The first `Ctrl+Z` after the conversion restores the pasted plain text, with tabs between the cells; the second one removes it as well.

### Paste as plain text

`Ctrl+Shift+V` and the command **Paste as plain text** in the editor context menu and in the command palette always insert the clipboard unchanged, without a table, link or attachment.

### Paste as table

The command **Paste as table** in the editor context menu and in the command palette also converts text that does not come from a spreadsheet: cells separated by tabs or semicolons, one record per line. The more frequent of the two counts as the separator. Again at least two rows and two columns with the same number of cells are required; in addition, no line may begin with the separator, so that indented source code stays text. If the clipboard does not meet this, the status bar says so and nothing is pasted. Undo works in two steps as above.

```text
Item;Qty;Price
Coffee;2;8.00
Tea;1;3.50
```

### Extension

The conversion belongs to the switchable extension "Table tools" (Settings → Extensions). When it is switched off, `Ctrl+V` pastes a copied cell range as plain text, and **Paste as table** is missing from the context menu and the command palette; **Paste as plain text** remains.

## Printing

"File → More File Functions → Print…" (default `Ctrl+P`) prints the content of the active tab directly on a printer — without the detour via a PDF file that would then have to be opened in a second program. The print dialog of your operating system opens: printer, page range, number of copies, duplex and everything else are chosen there, in the interface you know from every other program. Page size, orientation and margins are pre-filled from the "Export" settings section.

Printing follows the active view, exactly like the PDF export below: the source view prints raw Markdown with syntax highlighting; rendered, split and live print the formatted document. The printout is always light, even when the app runs in the dark theme; Mermaid diagrams and [charts for tables](charts.md) are redrawn light for this. The settings tab cannot be printed, manual tabs can. If you cancel the system dialog, nothing happens.

## PDF export

"File → More File Functions → Export → Export as PDF…" (default `Ctrl+Shift+P`) prints the content of the active tab to a PDF file. The export follows the active view: the source view prints the raw Markdown with syntax highlighting, including line numbers when they are enabled in the tab; rendered, split and live mode print the formatted document (split and live switch internally to the rendered view for printing and restore the view afterwards). The PDF is always light, even when the app runs in the dark theme; Mermaid diagrams are redrawn in light colours and remain vector graphics, and charts for tables are drawn light as well. Formulas, code highlighting, callouts and perspective tables appear as in the preview. Private comments do not appear in the PDF, not even when exporting from the source view: their text is left out while the lines stay in place, so no line number shifts; printing behaves the same way. This also holds when the extension "Comments" is switched off.

Page size, orientation and margins are set in the "Export" section of the settings (File → Settings…); the default is A4 in portrait with normal margins. When content flows across pages, code blocks, tables, diagrams, formulas and callouts stay together where possible; headings do not end up alone at the bottom of a page.

The slides of a presentation are exported by a command of their own, one slide per page; two further commands of their own export them as a PowerPoint file and as images; see [Presentation](presentation.md).

## HTML export

"File → More File Functions → Export → Export as HTML…" saves the content of the active tab as a single HTML file that any browser opens — without the application, without further files alongside it and without a network connection. No default shortcut is assigned; you can assign one in the settings, and the command palette finds the command as well. For a saved document, the save dialog suggests its name with the extension `.html` in the same folder. If you cancel the dialog, no file is created. The settings tab cannot be exported, manual tabs can.

The export follows the active view, like the PDF export: the source view yields the raw Markdown with syntax highlighting; rendered, split and live yield the formatted document. The file is always light, even when the app runs in the dark theme. Images, Mermaid diagrams, [charts for tables](charts.md) and formulas are embedded in the file; formulas, code highlighting, callouts and perspective tables appear as in the preview.

The file shows the state displayed at the time of export and contains no program code. Controls such as copy buttons, sort handles, filter bars and input rows are left out; task checkboxes remain visible with their tick but cannot be toggled. Jump targets within the document, web links and e-mail addresses remain clickable. A link to another document, an attachment or a tag has no target in the single file: it remains as text with a dotted underline that names its original target when you hover over it with the mouse. An image that cannot be embedded — for example because its file lies outside the area — appears in the file as its alternative text in a dashed frame.

After the export, the status bar reports "Exported as HTML". If something was left out, the message names the number of links without target, images not embedded and diagrams not drawn.

The slides of a presentation are exported by a command of their own, as a folder with one page per slide; see [Presentation](presentation.md).

## Command palette

"View → Command palette" (default `Ctrl+K`) opens a filterable popup of all the app's commands. Typing filters the list by substring over the command names; the arrow keys move the selection, `Enter` or a click runs the command and closes the popup, `Esc` cancels. To the right of each command sits the currently effective keyboard shortcut, including your own rebindings from the "Keyboard shortcuts" settings section. Commands that are not available in the current context (for example, area commands without an open area) appear dimmed and cannot be run.

The palette is the fleeting keyboard access to the command registry; for permanent custom access points — status bar buttons, context menu entries and macros — see the [Command placement](command-placement.md) page.

## Open file by name

"File → Open File by Name…" (default `Ctrl+T`) opens the same popup as the command palette, only with files instead of commands. Typing filters the list by substring over the names; the arrow keys move the selection, `Enter` or a click opens the file in the active pane and closes the popup, `Esc` cancels. To the right of each name stands its origin: for a file its folder, for an alias the file it points to.

The search covers file names **and** the aliases from the frontmatter, never the content — that is what the full-text search is for. With no input the most recently edited file is on top; as soon as something is typed, the names beginning with it come first, and the modification time orders the rest. The search space is the same as for internal link completion: the open area, and without an area the neighbourhood of the active file. If two folders hold a file of the same name, a prompt asks which one is meant.

## Date and time entry

A calendar popup inserts a date and time at the cursor position, including in the note field. Three commands open it: default `Ctrl+Alt+T` for date and time, default `Ctrl+Alt+D` for date only, default `Ctrl+Alt+U` for time only. The inserted formats are `2026-07-10`, `14:30` or combined `2026-07-10 14:30`.

### Operating the popup

On the left is a month calendar with a calendar-week column and Monday as the start of the week; the arrows page through the months, `Today` jumps to the current day. On the right, the time appears as four individually adjustable digits (tens and units of the hours, tens and units of the minutes) with a colon in between; `Now` sets the current time. Date and time can be enabled individually, with at least one part staying active.

The keyboard drives the calendar: the arrow keys move by one day (left, right) or one week (up, down), `Page Up` and `Page Down` by one month, `Enter` confirms, `Esc` cancels. A click outside the popup also cancels.

For the time, a click selects one of the four digits: the arrow buttons ▲/▼ and the Up/Down arrow keys step the active digit with wrap-around, Left/Right switch the digit, and digit keys set it directly and move on to the next. Invalid times simply cannot be entered this way.

### Typing trigger

Two semicolons `;;` in the editor open the combined picker at that spot. Confirming replaces the two characters with the chosen value, `Esc` leaves them in place. In code, formulas and frontmatter the sequence does nothing; inside the cells of a Perspective table it does work, because there the sequence is content rather than code.

### Clickable values in the editor

In the editor, in source as well as live mode, the app recognises values in the three formats and underlines them with a subtle dotted line. A click opens the picker pre-filled with the value, the switches following its form; confirming replaces it in place. Values are not clickable

- in code, formulas and frontmatter,
- in wiki-link targets,
- behind the date markers of the [task lists](tasks.md), which appear there as a badge.

On the line holding the cursor, one thing differs: a plain click still places the cursor there — including in the middle of the value — and the picker opens with **Ctrl-click**. As long as the key is not held, the value stays without an underline; hold Ctrl and it appears, signalling that a click will now open the picker. Read-only views have no clickable values.

Recognition deliberately also catches hand-typed values: every date and time in these formats thus becomes editable.

### Extension

This function belongs to the switchable extension "Date and time entry" (Settings → Extensions). When it is switched off, the commands, typing trigger and click decoration are gone; the values stay plain text. The formats match the date markers of the task lists, so both functions share the same notation.

## Clock, alarms, timer, stopwatch and calendar

A sidebar panel shows the time as an analog clock, as a digital readout and with a date line; size, dial style, second hand, hour and date format as well as the calendar week can be chosen in the settings. A bar at the top of the panel switches between five views: clock, alarm, timer, stopwatch and calendar. The choice applies per sidebar column and survives a restart.

### Size

Three steps scale dial and text together so the panel reads as one image. The setting sits in the "Display" block of the settings and applies even when the dial is turned off and only the digital readout is running. Time, date line and calendar week grow together and keep their proportions.

The small step is meant for narrow sidebar columns, the large one for a column dragged wide. If a line does not fit the column it is not wrapped but clipped on the left and right; the middle stays readable. To see all of it, drag the column wider or choose a smaller step.

### Alarms

The alarm mode holds any number of alarms. Creating one asks for the time, a name and the repeat pattern: once, daily or on selected weekdays. The time comes from a digit control, so an invalid entry is not possible. Each alarm can be armed separately without deleting it; a one-off alarm disarms itself after firing.

A due alarm shows a notice that can be confirmed or snoozed by a configurable duration (Settings → Clock). If no window of the app is in front, a system notification is added; clicking it brings the app forward.

### Timer and stopwatch

The timer mode lists the timers with remaining time and a progress bar. Three buttons start common durations right away, custom durations come from a control for hours, minutes and seconds. Start, pause and reset act per timer. The remaining time is computed from timestamps rather than counted down: a timer therefore keeps running correctly even if the window was in the background or the app was closed in between. An elapsed timer shows a notice and can be confirmed or started again.

The stopwatch counts up, with hundredths. Besides start, pause and reset it records lap times; the most recent lap is on top.

### Notices in every window

A due alarm and an elapsed timer show their notice in every open window of the app, including windows of another area, windows without an area, and book and bookshelf windows. Both belong to the whole app and to no area, so their notices carry no origin. The notice is handled in any one window, and handling takes effect exactly once: the notice then disappears from all windows, and a second action on it in another window a moment later has no effect. If several alarms or timers are due at the same time, each window gathers them in one dialog. A window opened later also shows a notice that has not been handled yet.

The system notification appears only when no window of the app is in the foreground, and exactly once per notice, even with several windows open. It is shown by the operating system; without its notification service only the notice inside the app remains.

### Month calendar

The calendar mode shows a month as a grid: weekdays in the header, Monday first, the current day highlighted, days of the neighbouring months dimmed. The calendar-week column on the left can be switched off and on again in the settings under "Calendar".

The navigation sits above the table. The single arrows page one month, the double ones one year; "Today" returns to the current month. Clicking the month label opens the year entry: four digit positions that can be stepped with the arrow keys, switched with left and right and set directly by typing digits. An invalid year cannot be entered, and Enter or the check mark applies it.

The days are display only. The calendar is for looking things up, such as the question which weekday a distant date falls on; it does not lead into journals or appointments. The journals' calendar panel is there for that.

### Limit

Alarms and timers only fire while the app is running. With the app closed there is no notice, and an alarm time that passed meanwhile is not made up for at the next start. A running timer, by contrast, keeps counting correctly and fires as soon as the remaining time is up.

### Extension

The clock belongs to the switchable extension “Clock” (Settings → Extensions). When it is off, panel, status bar button, menu entry and the settings area are gone; no alarms or timers are watched either.

## Title line

Above the document, the file name without extension sits as a compact title line in heading style — without a line number, fixed while scrolling and in all four views (in the split view once, above the source column). Subpages show their full logical name in slash notation, with the parent part dimmed; unnamed documents show the "Untitled" placeholder. Manual and system pages have no title line.

### Rename directly

A click on the title (or `Enter` or `F2` on the focused line) makes it editable; `Enter` or a click outside confirms, `Esc` discards, unchanged text ends silently. Confirming renames the file through the normal rename mechanism: links to the file are updated according to the "Update links in other files" setting, the companion file moves along, a page with subpages takes its entire subpage tree with it. Unsaved changes are saved beforehand. On a **subpage** only its own name segment is editable; the parent part sits unchangeable in front of it, and a slash is rejected there. On a page without a parent page a slash turns it into a subpage instead. The rename dialog (File → More File Functions → Rename…) remains available as a route with preview and result report, and it is also the place where the full name of a subpage can be changed.

Invalid names (empty, disallowed characters) and name collisions are shown by a hint directly below the title; the file then stays unchanged. For unnamed documents, confirming a name triggers "Save As" with that name pre-filled.

### Extension

The title line belongs to the switchable extension "Title line" (Settings → Extensions). When it is switched off, the line disappears entirely; the file name stays visible via the tab title and window title, and renaming stays reachable through the dialog.
