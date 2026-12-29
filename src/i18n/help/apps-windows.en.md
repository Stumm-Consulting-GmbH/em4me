# Applications, windows and areas

The app organizes your work on three levels: **applications** (independent working contexts), **windows** (any number per application) and **tabs**. This page covers multiple starts, window management, the title system, **areas** (a folder as the exclusive working space of an application) and **workspaces** (named, permanently stored applications with all their windows).

## Applications

The program can be started multiple times: each additional start of the program file creates a new application — an independent working context with its own windows and its own window numbering. "File → New application" does the same. Another **window** of the same application, by contrast, comes from "File → New window"; the "Windows" section sets the two apart.

All applications run in one shared program process and share the settings. Session restore (Help → Restore Session) reopens all applications with their windows and tabs on the next launch.

## Unsaved drafts

New documents that were never saved (untitled tabs with content) survive quitting the app: their content is stored when the app closes and reopened as untitled tabs on the next start. This works independently of session restore, so it also applies when session restore is turned off.

The buffer only takes effect when the app or a window closes, not when a single tab is closed (Ctrl+W); a single draft is deliberately discarded through the save dialog. Already-saved files are unaffected and keep their save dialog on quit.

Turn it off under "Settings → Behavior" with "Keep unsaved new documents on quit" (default: on).

## Files that are not in UTF-8

The app edits text files in the **UTF-8** encoding, today's standard. A file in another encoding, such as Windows-1252 from an older program, opens **read-only**: umlauts, accented letters and other special characters appear as replacement characters (�), and writing the file would lose them. The status bar states the reason when the file is opened.

Such a file always stays unchanged, even when it is not open. This applies to saving and automatic saving, to updating links when a file is renamed, to replacing in the area, and to workflows, tasks, events, journals and the database. If an operation changes several files, it skips such a file and names it in its message. However, the app does not recognize a link in such a file if the name of its target contains an umlaut or accented letter, and then it does not name the file either. A split document with such a part file cannot be renamed. A workflow and a change to the database stop instead. "Save As…" neither replaces such a file nor writes a copy of it, because the copy would contain the replacement characters. Copying in the area panel and storing the file as an attachment remain possible, because the file is taken over byte for byte; the exceptions are cards of a database and split documents.

**How to make the file editable:** Open it in a program that knows its encoding, such as Notepad on Windows, and save it there with the UTF-8 encoding. After that, the app opens it like any other file. In a split document, a single part file in another encoding is enough for the whole document to open read-only.

## Windows

Within an application you can open any number of windows: via the tab context menu ("Move to" / "Copy to" → "New window") a tab moves into a new window of the same application. With several windows open, the submenu lists all other windows as targets; as soon as several applications are running, the target entries carry the application context.

**"File → New window" opens an empty second window** of the same application — without a document having to be open first. It inherits everything that belongs to the application: its binding to a folder, its workspace and its session. Its title carries the window suffix according to the scheme below, tabs can be moved between it and the other windows of the application, and it returns with session restore like any other window.

**The difference from "New application" is the context.** A new window stays in the running context and shares its binding, workspace and session; a new application starts one of its own — with its own binding, its own window numbering and its own title. If all you want is a second surface for the same work, take "New window"; that is why the entry stands **before** "New application" in the File menu.

The same function is available as a command in the command palette and can be given a shortcut under Settings → Keyboard shortcuts; there is no default binding.

## Position of new tabs

A tab created **from within another one** opens immediately to its right. This covers every click inside a document's content — wiki link, query result, event source, journal navigation, diagram link — and likewise the document history, which appears next to the tab of its document. The connection between origin and target stays visible, and the way back is short.

If one action opens several files at once, they line up behind the origin in their own order. If the target file is already open, only its tab is activated; the order of the strip never changes for that.

All openings **without** an origin still go to the end of the tab strip: file dialog, command palette, bookmarks, panels, the area's file list, as well as the manual and the settings.

When the active document is closed, the document of the same column that was active before it becomes active again; if that one has been closed as well, the one active before it, and only when none of them is open any more, the adjacent one in the tab strip. The same applies to the manual and the settings: after “OK” or “Cancel”, the document that was active before them is active again.

## Tab groups

Tabs can be combined into named, colored groups: the members sit together behind a colored **group header** in the tab bar, and their tabs carry an underline in the group color.

- **Create:** context menu of a tab → "New group with this tab". The group gets a default name and the next free color; the rename dialog with color choice (fixed eight-color palette, tuned for the light and dark theme) opens right away.
- **Fill:** "Add to group" in the tab context menu, or drag a tab onto the group header or between two members. "Remove from group" or dragging a tab out of the block ends the membership; groups always stay contiguous.
- **Move in sets:** when several tabs are selected (see "Multiple tab selection"), the three group entries of the context menu act on the whole selection, and dragging one selected tab onto the header makes the whole set join. It attaches to the end of the group block in its bar order; when leaving, it sits directly behind the block.
- **Follow-up files:** when a click within the content of a grouped document opens another file (wiki link, query result, event row, journal navigation), the new tab joins the same group, at its position next to the origin (see "Position of new tabs"). The block stays contiguous. Openings outside the document content — file list, panels, bookmarks, command palette, dialogs — stay ungrouped; target files that are already open are only activated.
- **Collapse:** a click on the header collapses the group — only the header with the member count remains visible. That also holds when the active tab is inside the group: it stays active, its content stays in the window, and the header carries the same marking as an active tab. The group only expands on a click; an activation from elsewhere (wiki link, command palette, keyboard tab switch) leaves it collapsed.
- **Hover instead of expanding:** hovering the header of a collapsed group brings up a list of its tabs after a short delay; a click in it switches to that file without expanding the group. The active tab is marked in the list, and unsaved files carry their change dot. At the right edge of each entry sits a cross that closes the file; for unsaved changes the same prompt appears as when closing in the tab bar. The list then stays open and shows the remaining files, so several can be closed one after another; with the last one the group disappears.
- **Manage:** context menu of the header — "Rename and color…", "Ungroup" (the tabs stay open), and "Close group" (all members with the usual save prompts). Dragging the header moves the whole group along the bar.

Groups belong to their tab bar (one per side in split view); a tab that moves to the other bar leaves its group. Name, color, members, and collapsed state survive session restore. The feature can be turned off as the "Tab groups" extension; the groups are preserved and reappear unchanged when it is turned back on.

## Multiple tab selection

Several tabs can be selected at once and then moved in a single step.

- **Select:** **Ctrl** and click adds a tab to the selection and removes it again, **Shift** and click selects the span from the active tab to the clicked one. Selected tabs are highlighted; the selection becomes visible from two members on.
- **Move:** dragging a selected tab moves the whole set, within the bar and onto a group header. Across the column boundary, however, only the dragged tab travels.
- **Context menu:** the group entries act on the selection as soon as the clicked tab belongs to it. Entries that mean exactly one file — rename, bookmark, move or copy to a window — stay with the clicked tab, as does middle-click to close.
- **End of the selection:** a click without a modifier key, switching the column, or closing the session. The selection belongs to a single tab bar and is not saved.

## Tab labels

A tab is labelled with the file name **without its Markdown extension**: `Concept.md` becomes `Concept`. Markdown is the default format of the application, and repeating its extension on every tab costs space exactly where space is scarce — with many open documents, the tab strip shortens the labels first. All extensions treated as Markdown are dropped, not only `.md`.

- **Other file types keep their extension.** If you have opened a file with a different extension, the tab shows it.
- **Only the display is shortened.** The file, its path, saving and renaming all keep working with the complete name, and the tooltip on the tab still shows the full path — for two files of the same name from different folders, it is what tells them apart.
- **The same label in three places.** The tab, the member list of a collapsed group and the window title all draw on the same source and therefore always read alike; the title line above the document uses the same form.
- **The sidebar panels use the same form.** In the area file list, in the backlinks, in the bookmarks, in the reminders and in the file list of a tag, a Markdown file stands without its extension, and everywhere the tooltip gives the complete path.

## Tab shape

Tabs and group headers have either square or rounded top corners (File → Settings… → Appearance). When rounded, a narrow gap replaces the vertical separator between tabs; the active-tab marker, the group color bars and the active-column indicator stay unchanged. The setting applies to the whole application and takes effect immediately in all open windows.

## Title system

Before the parentheses stands the name of the active document, without its Markdown extension just as on the tab. The window title shows in parentheses where a window belongs — only as much as necessary:

| Situation | Title suffix |
|---|---|
| One application, one window | *(no suffix)* |
| One application, several windows | `(Window 2)` |
| Several applications, one window each | `(App 2)` |
| Several applications and windows | `(App 2, Window 3)` |
| Area application | `(Area Notes)` or `(Area Notes, Window 2)` |
| Workspace | `(Workspace Alpha)` or combined `(Workspace Alpha, Area Notes, Window 2)` |

Numbers close ranks when something is closed: if application 1 closes, application 2 becomes the new number 1; the same applies to window numbers within an application. Area applications carry no app number; they always show the name of their area folder. Workspaces show their workspace name, combined with the area name when an area is bound.

## Areas

An **area** binds an application to a folder: everything in this folder including its subfolders is the working space, nothing else. "File → Area → Open Area…" picks the folder; "File → Area → Close Area" ends the work in the area and closes all windows of **this** area application (with the usual save prompts); if the same folder is also running in a second application, that one stays open with its documents. The binding is fixed: an area cannot be switched, only closed.

Two rules apply when opening an area that is not running yet:

- If the application is empty (no open file), it adopts the area.
- If the application already has an open file, a new application is created for the area.

**If the area is already running**, it depends on whether a workspace (see below) is attached to the running application:

- **Without a workspace**, focus jumps to a window of the running area application without asking. This also applies if the same folder is running in a workspace at the same time: focus then goes to the application without a workspace.
- **With a workspace**, the app asks what to do, provided the “Workspaces” feature is switched on; if it is off, focus moves as without a workspace. “Switch to the open window” brings the most recently active window of the workspace to the front. “Open additionally” opens the area a second time, in a new application with its own window and its own tabs; it does not belong to the workspace. “Cancel” leaves everything as it was.

The question appears on every path that opens an area, for example via “Open Area…” or “Recent Areas”. Two applications on the same folder work independently of each other, and the hard boundaries of the area apply in both. You can tell them apart by the window title: one names the workspace, the other does not. With session restore switched on, both come back as two applications at the next start, and each gets its own unsaved drafts back.

**Demo-Area:** "File → Area → Create Demo-Area…" copies a bundled English-language example collection — Markdown pages together with image and PDF attachments that demonstrate the most important functions — into an empty folder and opens it directly as an area: a sandbox for risk-free experimentation. Non-empty target folders are rejected, and existing files are never overwritten. The feature can be turned off as the "Demo-Area" extension; demo folders that have already been created are ordinary areas and remain unaffected.

**What the collection brings along:** Two named workspaces are created as entries under "File → Workspaces" without opening by themselves. "Astronomy" holds two windows with the coloured tab groups "Hierarchy" and "Scales", "Getting Started" a single window for getting started. The astronomy topic area also shows a four-level subpage hierarchy from the galaxy through the star and the planet down to the moon, plus pages on light speed, distances and ages.

### Hard boundaries

Within an area application the area is the boundary: the open dialog starts in the area and rejects selections outside it, "Recent" only shows area files, "Save As" only accepts targets inside the area, and no foreign file gets in via drag and drop either. The one exception: if the folder of the area is missing or cannot be reached, "Save As" also accepts a target outside it, so that no text is lost. The new file opens in an application without an area; once the folder is back, the boundary applies again at once. Files from the file manager always open in an application without an area.

Links whose target lies outside the area are marked with a warning underline; the tooltip shows the full target path. A click does not open the target but reports the reason in the status bar. Embedded images, too, appear only if their file lies inside the area; details on the page [Images](images.md).

### Search scope and index

In an area application the search scope for backlinks, tags, autocomplete and the linter covers the **entire** area instead of just the folder of the active file. So that the area is ready quickly when opened, the app creates the file **`Area_Cache.mdda`** in the area root folder. It is a pure cache of the index and can be deleted safely; it is rebuilt the next time the area is opened.

### Area panel

The "Area" panel shows the area as a folder structure in the sidebar (dockable left or right like any panel; the switch is the folder icon in the status bar or View → Sidebar → Panels → Area): the folder tree on top, below it the Markdown files of the selected folder; other file types do not appear. A file row carries its name without the Markdown extension, the same form as on the tab: `Concept.md` becomes `Concept`; two files whose names differ only in their Markdown extension are told apart by the tooltip. Clicking a file opens it as a tab, all entries show the full path as a tooltip, and external changes (file created, deleted, renamed) appear automatically; on a network drive at the latest with the next regular comparison, after 30 seconds for small areas and later for very large ones. The "+" button at the head of the file list creates a new Markdown file in the selected folder and opens it. In a freshly opened, still empty area application the panel is visible automatically.

### File management in the area panel

The context menu manages the file tree without leaving the application. A **folder row** offers two entries: **New subfolder…** and **New Markdown file…**. Both ask for the name in place — the folder name in a row below the folder you clicked, the file name at the top of the file list — and create the item in the folder **you clicked**, even if a different one is currently selected. A file name without an extension gets the Markdown extension added; the new file is opened and passes through the folder rule for templates like any other creation. A name already taken, a name the file system does not allow and an empty name are reported before anything is created; Escape cancels and leaves nothing behind. If the file tree changes while the input is open, it stays in place with the name you typed, and you continue typing at the same position; if its target folder is no longer shown, for instance because it has been deleted in the meantime, the input is discarded with a notice.

A **file row** offers **Copy**, **Rename…** and **Delete…** at the end of the menu, set apart from the entries above. They are ordered by increasing intervention: copying leaves the template untouched, renaming changes its name, deleting takes it away.

**Copy** immediately creates a copy in the same folder — without a confirmation and without a name dialog, which is why the entry carries no ellipsis. The name is that of the template plus a hyphen and a running number **before** the extension: `Konzept.md` becomes `Konzept-1.md`, the next time `Konzept-2.md`. The next **free** number is used each time so that no existing file is overwritten; if the template is already numbered, the number is appended rather than counted up — `Konzept-1.md` becomes `Konzept-1-1.md` and not `Konzept-2.md`. To give the copy another name, rename it with the entry below.

**The block properties of the template and its document note travel along, its change history does not.** The copy is therefore complete in content and starts new in history: it tells no story it does not have. It appears in the file list at its sort position right away and is **not** opened — you open it when you need it. Copying always goes into the folder of the template and therefore stays inside the area. A **split document** is not copied; a message says so, because a copy of its head file would claim the same continuation parts as the original. If copying fails, a message appears and no half copy is left behind.

**Renaming** is the same path as through the menu, with the same update of internal links and the same preview of the affected places. The only difference is what it applies to: here any file of the area, including one that is not open, instead of only the open one. If the file is open and has unsaved changes, it is saved first; its tab then shows the new name. If the file carries change records, as a database table does, these move along. If that does not work, or if change records already lie under the new name, the file is not renamed; it keeps its previous name, and nothing has happened.

**Deleting moves the file to the operating system trash** rather than deleting it permanently. A confirmation appears first, naming the file. **The file is restored in the operating system trash, not in the application** — the app has no trash of its own. If no trash is available or the move fails for another reason, this is reported and the file stays untouched; it is never deleted permanently as a substitute.

**The change records of a database table go to the trash as well**, and the confirmation says so explicitly. From the trash you bring both back together. If the change records cannot be taken along in an exceptional case, the table file lies in the trash while the file of change records stays behind in the folder; the application then names it.

If the file is open, its tab is closed; unsaved changes go through the usual save prompt first. **Cancelling that prompt also cancels the deletion** — nothing has happened then.

**Links pointing to a deleted file are not adjusted.** Unlike renaming, there is no replacement target; the links remain and become broken links. This is intended and not a malfunction: a broken link shows that something used to be there and can be resolved deliberately.

Renaming, deleting and copying **folders** as well as moving files are not part of the scope yet; the file manager of the operating system remains the place for that.

### Area statistics

"View → Area statistics" opens a figures page for the open area as its own tab; the same entry point sits in the context menu of the area panel. The page is read-only and shows six sections: **Files and storage** (Markdown and non-Markdown files split into images, PDF and other, folder count, storage used with its shares), **Properties** and **Tags** (the number of files per entry, sortable by name or count), **Companion files** (the `.mdd` per document, the area files `.mdda` and the change records `.mddl` of the database tables), **Content** (tasks by state, wiki and Markdown links, aliases, files without an incoming link, links without target) and **Notable files** (the largest, the most recently changed, the most linked ones and the files without an incoming link, plus the links without target). Clicking a file name in any of these five lists opens that file; in the list of links without target it opens at the line of the link.

What is counted are **files, not occurrences**: if the tag `#project` shows 180, then 180 files carry that tag; how often it appears in their text is not stated. Long lists start with 25 rows and can be expanded in full.

The list **"Without incoming links"** is the counter-check to the figure of the same name in the "Content" section: it names every file that nothing in the area links to. Unlike the three lists before it, it is **complete** rather than capped at ten entries — a shortened answer to the question of what is left dangling would be no answer at all. The value of the figure is clickable and jumps to the list; with the keyboard, Tab reaches it and Enter triggers the jump. If the area has no such file, the list stays empty and the value does nothing.

**The start page of the area is not counted here.** If a start page is set (see the next section), it appears neither in the list nor in the figure: it is the entry point of the area and needs no link pointing to it. **The figure is therefore one lower than in earlier versions** — that is a correction of the count, not a lost file. In every other figure the start page remains a file like any other. A link from a linked area still does not count; the count ends at the area boundary.

The list **"Links without target"** names every link whose target does not exist, with document, line, link and reason, sorted by document and line. It checks wiki links and wiki embeds, including those in the frontmatter, Markdown links to Markdown documents, links to a heading or a block anchor, including within the same document, and the links from canvas cards, charts for tables and dashboard tiles. For documents, the list judges like the marking of invalid links in the editor; a missing image or attachment is marked only in the editor. The list states the reason: "Document missing" if the target does not exist in the area; "Heading missing" or "Block anchor missing" if the document exists but the spot within it does not; "Outside the area" if the path of a link leads out of the area, so the app does not open it.

A link into a [linked area](linking.md) is judged against what that area contains: if the document is missing there, the reason is "Not found in the linked area"; if the prefix is unknown or the area has moved, it is "Link prefix not usable". If a linked area is currently unavailable, its links are not judged, and a line below the list gives their number.

Links to an existing target do not appear in the list, whether they reach it by name, by an alias, by a path or as a subpage; a name that exists twice in the area also has a target. A link to a record of a database table counts as existing by the same rules as in the editor. Nor do web addresses appear, links in code blocks and in inline code, or links whose target contains a template placeholder in double curly braces: their target only comes into being when the template is applied.

Unlike elsewhere on this page, the count here is **per link**, not per file: the same dead link in three places gives three rows. This list, too, is **complete** rather than capped. The figure "Links without target" in the "Content" section gives its number; its value jumps to the list, with the keyboard just like the figure for files without an incoming link. Clicking a row opens the document at the line of the link; with the keyboard, Tab reaches the document name and Enter opens it. If there is no such link, the list shows "None" and the value of the figure does nothing. The list only opens: it creates no missing document and changes no link.

**Not covered by the list** are links to images and other attachments, headings and block anchors in a linked area, and links that only come into being at run time, for example from queries. A switched-off [extension](extensions.md) takes its links out of the check: if "Wiki links" is off, links in double square brackets are plain text and do not appear, while Markdown links are still checked. Without "Canvas view", "Dashboard" or "Chart for a data table", their cards, tiles and chart settings stay unjudged; without "Perspective Datatable", all links in the cells of a data table do. If "Database" is off, a link to a record is not flagged; if "Area links" is off, no link into a linked area is judged.

The figures carry a timestamp at the top and are collected **on request**, not continuously: the "Refresh" button collects them again, as does invoking the menu entry once more. If the area is still being read when you open the page, it collects the figures once by itself as soon as reading is finished. They show the **saved** state: anything written in an open document but not yet saved is not part of the figures. The page says so above them and names how many open documents currently carry unsaved changes. Without an open area there is no bounded set of files, so the entry is greyed out. The feature can be switched off as the "Area statistics" extension.

This page always applies to **one** area, the open one. A brief view of key figures across **several** containers side by side — including areas, books and bookshelves that are not open right now — is on the page [My Extended Memory](my-extended-memory.md); from there a way leads back into these full statistics.

### Recent areas

"File → Area → Recent Areas" lists the recently opened areas by their folder name. A click opens the area with the usual rules. Areas are restored with the session; if an area folder is missing at startup, the corresponding application is not restored and a notice is shown. A window without an area that takes its place opens with the position, size and maximized state of the first window of that application; tabs and area do not come along.

### Start page of an area

An area can designate one of its files as a **start page**: it opens by itself when the area is opened, the way a book falls open at its first page. You set and remove it from the context menu of a file in the area panel; the designated file is marked there with a leading symbol and bold type.

**Session restore takes precedence**: if an area application comes back at program start with the documents you had open, the start page stays closed — you continue where you left off. It opens where there is nothing to restore: when you open an area while the program is running, and at program start for an area application without saved documents. Jumping to an area that is already running, including switching via the question, does not reopen it and leaves the start page untouched; “Open additionally”, by contrast, opens it as on the first opening, start page included.

The designation belongs to the area and travels with its folder. If the file is renamed or moved inside the application, the designation follows; if the file leaves the area, the designation is dropped. If it points nowhere, the area opens unchanged and the application says so — an area without a start page behaves as before.

## Workspaces

A **workspace** is a named, permanently stored application: it comprises all of its windows with panes, tabs including their view settings, tab groups, an optional area binding and the unsaved drafts. An open workspace keeps its state up to date **automatically**, without any manual save step; when you reopen it, work continues exactly where it left off. Access: the submenu "File → Workspaces" with the list of all workspaces (the color dot also shows the state: filled = open, ring = closed) and the four actions below it; the same actions are available as commands in the command palette.

**The list names the bound folder.** If a workspace is bound to a folder, its entry reads, on a single line, "Name — folder name". Only the name of the folder is given, not the whole path: a menu label is a single line, and a full path would burst any usable menu width — the management page shows it. A workspace **without** a binding carries only its name, without a separator and without a placeholder. Very long parts are shortened part by part, so that a long name does not take the space of the folder name. The binding is only shown; it can be neither set nor released, here or on the management page.

**Area and workspace are two different things:** an *area* binds an application to a **folder** and limits its working space (see above). A *workspace* is a named, reopenable **window collection** — a stored working state. Both can be combined: a workspace whose application has an area bound carries that binding along in its stored entry.

**Title bar color:** windows of an open workspace carry its color in the window title bar — a vivid variant in the light theme, a pastel palette variant in the dark theme, each with a matching title text color. The coloring follows the lifecycle: it appears on opening, changes immediately with the color on the management page, disappears on closing or deleting, and is dropped when the "Workspaces" extension is turned off. It requires Windows 11 and therefore does not apply under Linux; without this support the standard title bar remains, and the app is unaffected. The workspace itself, its color dot in the menu and on the management page, and the window title are unchanged on every platform.

### Lifecycle

- **Creating:** "Save as workspace…" names the running application with all its windows (the dialog asks for name and color; the colors come from the eight-color palette of the tab groups). "New workspace…" creates an empty workspace and immediately opens its first window.
- **Opening:** clicking a list entry restores all windows at their last state. The same workspace is never open twice; if it is already open, focus moves to its most recently active window.
- **Closing:** "Close workspace" (or closing the last window) freezes the state and closes all windows of the workspace. Unsaved changes to named files go through the usual save prompts; canceling stops the closing. Unsaved untitled tabs move into the stored entry without prompting and return the next time the workspace is opened.
- **Renaming and color:** at any time via "Manage workspaces…"; the window title follows immediately.
- **Deleting:** after a confirmation, removes only the stored entry, never Markdown files. A currently open workspace is not closed by this; it continues as an ordinary unnamed application, and its still stored drafts move into the general draft store.

### Management

"Manage workspaces…" opens the **"Workspaces"** page in a tab of its own. It shows one row per workspace: on the left the color dot, which also shows the state, next to it the name in bold, for a workspace bound to a folder that folder's **full path** below it, and at the bottom the state (open or closed) and the time of the last opening. Name and path are always shown in full; whatever does not fit on one line wraps. On the right are the actions **Open**, **Rename and color…** and **Delete**; when the page is narrow, for instance in a narrow window or next to an open sidebar, they move below the details. With many workspaces the page scrolls vertically; without any workspace it shows, instead of the list, a notice that none has been created yet. The page does not name the book and the bookshelf of a workspace; they stand, with all the remaining information, on the [My Extended Memory](my-extended-memory.md) page.

**Every action takes effect immediately.** The page has no step for applying or discarding and no buttons for it; it is closed via its tab. "Rename and color…" opens the small window for name and color above the page, "Delete" asks first. If a workspace changes while the page is open — even from another window — the page shows the new state without you having to reopen it.

**The order is set here as well.** Every row carries two arrow buttons, "Move up" and "Move down"; each click moves the entry one position. The new order applies **immediately** and likewise in the submenu "File → Workspaces", it is stored right away and outlasts closing the page as well as restarting the application — there is no confirmation step. At the first entry "move up" is dimmed, at the last one "move down"; the buttons stay in place, so that a second click still means the same thing at the same spot on the screen. Both ways can be reached with the keyboard, and after the move the focus stays with the moved entry — so a workspace travels through the list in several strokes. Dragging with the mouse is not provided.

A newly created workspace is appended at the **end**. There is no sorting by name, state or last opening: there is exactly one order, and it is the one you have set.

**The page appears at most once per window.** Choosing "Manage workspaces…" again brings the already open page to the front instead of opening a second one. Like the settings and My Extended Memory, it does **not** return with the session: after a restart, open it again via the menu item or the command palette when needed.

**If the "Workspaces" extension is turned off while the page is open,** the page stays open and shows a notice instead of the list; no action can be used then. The workspaces remain saved, and once the extension is turned back on, the list is there again without you having to reopen the page.

### Session restore and edge cases

With session restore active, the next start brings back the unnamed applications **and** all workspaces that were open when the app was closed. If restore is switched off, an empty window starts as usual; the stored entries remain fully intact and can be opened from the submenu at any time. If the bound area folder of a workspace is missing when opening, a notice appears and the opening is skipped; the stored entry remains unchanged.

The feature can be switched off as the "Workspaces" extension: the submenu and the commands disappear, the "Workspaces" page can no longer be opened, and a page that is already open shows a notice instead of the list (see "Management"), while the stored entries and open workspaces remain untouched; switching it back on brings everything back unchanged.

## Reading position

Every document opens where you last left it. The top visible line and the cursor are remembered. It is the same place in every view: if you switch from the rendered view to the source or to live mode, the same line is at the top, and the same applies when you switch back. If you switch between open documents, the cursor also returns to its place. There is nothing to set.

The place is remembered as soon as you pause briefly, and at the latest when the tab, the window or the application is closed. It survives a restart: the tabs restored at startup also open at their place, and if session restore is turned off, a document opens at its place the next time you open it. A bookmark opens a closed document at its place; if the document is already open, it comes to the front and stays where it is.

**A target you aim for takes precedence.** If you open a document with a specific target in it, it opens at the target and not at the remembered place: via a link to a heading or a block, a search match, an entry in the "Backlinks" panel, a reminder or a task match with a line.

**Limits:**

- If a document has become shorter in the meantime, it opens at its end.
- The 500 most recently read documents are remembered; a document not read for a longer time starts at the top again.
- If you rename a document within the application, also together with its subpages, it keeps its place; the same applies when the application itself moves a file. If it is renamed or moved outside the application, it starts at the top again.
- Untitled documents, manual pages and system pages such as the settings have no reading position.
- The application keeps the places in its own data, not in the document; the documents themselves remain unchanged.

How to return to the previous place after a jump is described in the section "Back and forward" on the [Linking](linking.md) page.
