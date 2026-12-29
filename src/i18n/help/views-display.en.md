# Views and display

How a document appears is decided on two levels. The **view** belongs to the individual tab: it determines whether the document is shown rendered, as source text, split or live. The **appearance** applies to the whole application: theme, zoom, content width and fonts. This page brings both levels together and names the place of every setting.

## The eight views

Every tab is in exactly one of eight views. The chosen mode applies per tab, not globally: one document may be open rendered while a second one is edited as source text next to it.

| View       | What it shows                                     | Default shortcut |
| ---------- | ------------------------------------------------- | ---------------- |
| **Rendered** | only the formatted result                       | `Ctrl+1`         |
| **Split**    | source text and result side by side             | `Ctrl+2`         |
| **Source**   | only the Markdown source text                   | `Ctrl+3`         |
| **Live**     | the source text, formatted right where you edit | `Ctrl+4`         |
| **Mind map** | the structure of the document as a map instead of text | `Ctrl+5`  |
| **Canvas**   | a surface with cards and connections from the document | `Ctrl+6`  |
| **Board**    | the tasks of the document as a Kanban board            | `Ctrl+7`   |
| **Slides**   | the slides of a presentation, one after the other      | `Ctrl+8`   |

Switching happens via the buttons in the status bar or via the top of the View menu; the mind map lives in the menu and on its shortcut, not in the status bar, the canvas button stays dimmed as long as the document holds no canvas surface, the board button likewise as long as the document is not a Kanban board, and the slides button as long as it is not a presentation. Which view a newly opened tab receives is set in the “Behaviour” section of the settings.

### Live mode

Live mode renders the Markdown directly in the editor: bold and italic, links, tables, code, images, KaTeX formulas and Mermaid diagrams appear as they look in the rendered result. When the cursor sits in a line, exactly that line shows its raw source and stays editable. This removes the switch between writing and checking. Some differences in styling from the rendered view remain: quotes and HTML comments are in italics here, and inline code as well as insertions and deletions in Critic Markup have no colored background.

**Tables in pipe syntax are exempt from this rule.** They stay laid out even while the cursor sits in them: a click hits the cell, Tab and the arrow keys move from cell to cell, and what you type lands at the right place in the source. If you need a table’s raw syntax — the separator row with its alignment colons, say — switch to the source or the split view. A [Perspective Table](perspective-table.md), by contrast, opens as source text when you click it, with the cursor in the line of the cell you clicked; this also happens while editing is switched off. Clicking a link in a cell opens its target instead.

**Typing in a cell.** Tab in the last cell of the last row adds a new row with the same number of columns and puts the cursor in its first cell, just as in the source view; Shift+Tab adds none. What you type in a cell is kept whichever way you leave the cell: with Enter, Tab or an arrow key, with a click into another cell or anywhere outside the table, when saving, when switching document or view, and when closing the document. Esc discards the cell’s input. While a cell is open, Ctrl+Z undoes what you typed in it; undo in the document applies once the cell is left.

**Right-click in a cell.** It places the cursor in the clicked cell and opens the [context menu](context-menu.md) there; its functions, such as those of the **Table** submenu, act at that spot. Input in progress is kept.

**Suggestions in a cell.** After `[[` and `#`, the same [suggestion list](linking.md) as in body text appears at the cell, with the same entries in the same order. The up and down arrows choose, Enter accepts, Esc closes only the list and leaves the cell open; while the list is open, the arrow keys and Enter do not move to another cell. Task markers are not suggested in a cell, because a table row is not a task line. The same list appears in a text cell of the [Perspective Datatable](datatable.md), there also in the split view.

**Links in running text are marked permanently.** They carry their underline at all times, without the mouse having to sit on them — wiki links as well as Markdown links, to a document as well as to an address outside. The rendered view still underlines a link only on mouse hover; in the view you write in, by contrast, it should be visible without any effort that a piece of text holds a link. On the line with the caret the raw markup stands as usual.

### Mind map

The mind map shows the headings and lists of the document as a tree and the body text as a note on the node. It belongs to the extension of the same name and goes with it; structure, handling, searching the map, the five root positions and the default per document are described on the page [Mind map view](mindmap.md).

### Canvas

The canvas shows a surface with cards and connections that lives inside the document itself. It belongs to the extension of the same name and goes with it; it also depends on the document and can be chosen only when the document holds a canvas surface. Structure, handling, several surfaces and the storage format are described on the page [Canvas surface](canvas.md).

### Board

The board shows the tasks of the document as a Kanban board: the named lists of the document as columns, the task lines within them as cards. It belongs to the “Kanban” extension and goes with it; like the canvas it depends on the document and can be chosen only when the document carries the header marker of a board. Creating and converting, handling cards and columns, moving with the mouse, dates, tags, limit, archive and filter, the board settings, the connection between card and note as well as the storage format are described on the page [Kanban board](kanban.md).

### Slides

The Slides view shows a presentation slide by slide, with a counter and paging; the slide overview, the slide show in full screen or in a separate window and the presenter view start from it. It belongs to the “Presentation view” extension and goes with it; like the canvas and the board it depends on the document and can be chosen only when the document carries the flag `presentation: true` in its front matter. Separation rule, control keys, settings per slide, themes including custom themes, speaker notes, slide show, presenter view and the exports of the slides as PDF, HTML pages, PowerPoint file and images are described on the page [Presentation](presentation.md).

### Editing

Edit mode arms the editor and works in the source, the split and the live view (default `Ctrl+E`, pencil in the status bar, View → Edit). Clicking the pencil in the pure reading view automatically switches to an editing view and activates the editor there. Which one is set by “View when switching to edit mode” (File → Settings… → Behaviour; Split, Source and Live are available, Split by default). If the view is already one of the three, it stays — there the pencil only arms the editor. The reading view itself shows edit mode switched off. A detour there does not change it, though: if it was on before, it is on again after returning to the source, the split or the live view; if it was off, it stays off. What is available for formatting in edit mode is described by the pages [Editor context menu](context-menu.md) and [Format toolbar](toolbar.md).

## Editor display

The submenu View → Editor Display bundles the five switches that concern the editor itself. The same switches sit as icons in the status bar.

- **Folding** shows the fold gutter at the left edge: headings, lists and blocks can be collapsed there, and the hierarchy stays visible as a trace.
- **Line Numbers** shows the number column.
- **Word Wrap** wraps long lines at the window edge instead of scrolling horizontally. The continuation of a wrapped line starts at the indent level of its content: for a list item behind the list marker, for a numbered one behind the number, for a task behind the checkbox, numbered or not, for an indented line at its own indent. A paragraph without indent stays flush left.
- **Scroll synchronisation** couples both halves in the split view: when you scroll the source, the result follows by content, and the other way round. The switch applies per tab.
- **Typewriter Scroll** keeps the cursor line vertically centred as soon as the cursor moves. It only works in edit mode.

The first three switches are **document-bound**: their value goes into the frontmatter of the file (`fold-gutter`, `line-numbers`, `word-wrap`) and travels with it. Toggling writes the new value there and marks the file as changed; a document without its own entry follows the default under File → Settings… → Appearance. The resolution order is described on the page [Frontmatter and properties](frontmatter.md).

Where the tracks of lists appear is set under File → Settings… → Appearance → Outline tracks for lists. With “at the left edge”, the default, the fold markers and connecting lines of a bulleted or numbered list sit in the fold gutter, like those of headings. With “within the list structure” they are indented to the level of the list and sit directly in front of the bullet or number of the item they fold; the line connecting related sub-items runs at the same indent. Headings and the other foldable blocks keep their track at the left edge in both cases, and what can be folded stays the same. The choice applies wherever the track appears, that is in the source, the split and the live view, and takes effect immediately in all windows without opening any folded range. It is a setting of the application, not a property of the file; if folding is hidden for a document, no track appears within the list structure either.

## Appearance

### Light, dark and system

The application runs in a light or a dark theme; the default follows the theme of the operating system. It is switched via the theme icon in the status bar or via View → Appearance → Light/Dark/System. Which colors a theme uses is freely determined by color schemes, see [Color schemes](color-schemes.md).

Under Linux the system default depends on the desktop environment: if it reports no light/dark preference, the light theme remains. Switching by hand works there unchanged.

### Focus mode

Focus mode hides the tab bar, the status bar and the sidebar and leaves only the document (View → Appearance → Focus Mode, default `Ctrl+Shift+F`). The menu bar stays reachable via `Alt`. `Esc` leaves the mode unless a dialog or a menu is currently open. A collapsed sidebar state is untouched by this and continues to apply after leaving.

### Active line

The line with the cursor is subtly tinted in edit mode, in the source as well as in the live view and including the line number column. In the pure reading view it stays unmarked, because there is no cursor there. The tint is semi-transparent and therefore lies over any color scheme; selection, search hits and linter markers stay visible on top of it. Switch: File → Settings… → Appearance.

### Zoom

The content of each tab can be enlarged and reduced independently in ten-percent steps (default `Ctrl + +`, `Ctrl + −`, `Ctrl + 0`, plus `Ctrl` with the mouse wheel). If the factor differs from one hundred percent, the status bar shows it; a click on it resets. The zoom is volatile and does not survive closing the window.

### Content width

The content width determines as a percentage how much room the rendered display uses (20 to 100, default 80). Narrower values stay centred. It applies to the rendered and the split view; the PDF export uses the full print width regardless. Setting: File → Settings… → Appearance.

### Font family and size

Font family and size can be chosen separately for the editing surface and for the rendered view; the size lies between 8 and 32. The values apply to all documents and take effect immediately in all open windows. Setting: File → Settings… → Appearance.

## Window state

Position, size and maximized state of a window are remembered on quit and restored on the next start. Nothing needs to be set for that. What brings back a whole session with its tabs beyond this is described on the page [Applications, windows and areas](apps-windows.md). The application remembers, per document, where you last read it; this is described in the section "Reading position" on the [Applications, windows and areas](apps-windows.md) page.

## Status bar

The status bar at the bottom edge of the window is the place of control that stays visible in every view. If its width is not enough for all elements, it collapses: a menu appears at its left and at its right edge and takes in the elements that no longer fit. An entry in the menu shows label and state and acts exactly like the button in the bar; when the window gets wider again, the elements return, and a menu that would be empty disappears. The area for short messages stays visible at every width, and the switches in the middle are the last to collapse. A message appears above the bar; a short one takes a single line, a long one wraps onto at most three lines. Whatever still does not fit is shown in full in the tooltip as soon as the mouse pointer rests on the message, and the message stays as long as it does.

When the bar collapses is set by "Collapsing" (File → Settings… → Status bar). "Automatically when space is tight" is the default and stows away only what no longer fits; "Always collapsed" keeps the buttons in the two menus regardless of the window width and leaves the bar permanently slim. The same section also carries the custom command buttons of the bar and the list of hidden default buttons, see [Command placement](command-placement.md).

How the bar handles buttons that can do nothing at the moment is set by "Buttons that cannot be used" (File → Settings… → Status bar). Affected are the view switches and the three editor switches in the middle as well as Edit, scroll synchronisation and document history on the right — while a system page such as the settings is in front, for instance, or as long as no document is open. "Show dimmed" is the default: the button stays in its place, is visibly deactivated and does not react. "Hide" takes it out of the bar for as long as it can do nothing, and out of the two edge menus of the collapsed bar as well; as soon as it can act again, it returns to its place. The panel switches on the left, the custom command buttons, the language selection and the light/dark toggle do not know this state and are never affected by the choice; the View menu likewise remains unchanged and keeps showing unavailable entries dimmed.

The two arrow buttons "Back" and "Forward" are greyed out as long as no step is possible in their direction. Even with "Hide" they stay in place so that the bar does not jump with every step; see the section "Back and forward" on the [Linking](linking.md) page.

A button can therefore be missing from the bar for three different reasons, and only the third depends on this setting: it is deselected in the list of hidden default buttons and stays away permanently — that list takes effect before the choice, see [Command placement](command-placement.md); it belongs to a disabled extension, in which case the function does not exist, see [Extensions](extensions.md); or it can do nothing at the moment and the choice is set to "Hide", in which case it comes back by itself.

## Word statistics

The status bar shows words, characters and the estimated reading time of the active file. If something is selected in the editor, the display switches to the selection. A click opens a detail dialog with paragraphs, sentences and the number of headings per level. Frontmatter, code blocks and KaTeX formulas are not counted.

## Settings

The settings open as their own tab (File → Settings…, default `Ctrl+,`). Their navigation is divided into four blocks:

- **General** — everything that applies to the whole application, such as appearance, behaviour, keyboard shortcuts and export.
- **Current area** — the settings of the open area. The block only appears while an area is open. With a book open it is called **Current book**, with a bookshelf open **Current bookshelf**; in first place it then carries the section **Own details** with title, author, description and cover image, and for a shelf the display as well. The remaining sections of the block stay the same in all three cases, see [Books](books.md).
- **Extensions (internal)** — the working mode that switches them as a set, and switching the bundled extensions on and off, including their own sections.
- **Extensions (external)** — the management of extension packages you installed yourself.

Changes first act as a draft with live preview of the appearance. Apply and OK save them; both are highlighted only when there are unsaved changes, and without changes Apply is dimmed. Cancel or closing the tab discards the draft. Saved values apply immediately in all open windows. More on the two extension blocks is on the page [Extensions](extensions.md).

## Language

The interface is available in German, English, French, Spanish and Italian. It is switched via the language selector in the status bar; open manual pages switch along immediately.

## Menu bar

The menu bar carries the three menus File, View and Help. `Alt` turns on keyboard control, and the underlined letters jump straight into the respective menu, for example `Alt+F` for File. The currently effective shortcuts of all commands are listed on the page [Keyboard shortcuts](shortcuts.md).

At the very end of the View menu sit the developer tools. They are deliberately fixed to `F12` and cannot be rebound: they are a tool for troubleshooting and not part of daily work.
