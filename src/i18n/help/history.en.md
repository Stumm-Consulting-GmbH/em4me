# Document history

The document history records changes to a Markdown document as a **revision history**: if you maintain a document over a longer period, you can see which changes were made when, compare two states line by line, and bring back an earlier state. The history lives in a **companion file** next to the document and travels with it when both files are copied or moved together.

## Markdown data files (.mdd)

A document `Notes.md` gets the companion file `Notes.mdd` ("Markdown data") in the same folder. It is created on the first save with history recording active and contains the complete history: the initial state, all change packets, and, at intervals, full intermediate states as anchor points. The format is readable plain text (JSON) and deliberately transparent; a `.mdd` cannot be opened as a document.

The same companion file also holds a document's [document note](notes.md) next to the history, in its own section. Unlike the history, however, the note has no revisions and no restore.

Two things are worth knowing:

- If the document is **renamed or moved** outside the app, the companion file has to be taken along manually; otherwise the history loses its connection and starts over.
- In folders that are **synchronized, backed up, or versioned** with other programs, the `.mdd` files travel along. This is intentional (the history belongs to the document), but be aware: the complete change history of a document travels with the companion file.

## Switching on: three levels

By default, history recording is **off**. It is switched on three levels; the more specific level wins, and unset levels inherit from the next more general one:

| Level | Location | Effect |
|---|---|---|
| Document | YAML property `history` in the frontmatter | overrides area and app |
| Area | area file `Area_Settings.mdda` in the area root folder | overrides the app setting, applies to all documents in the area |
| App | Settings → Behavior → Document history | base setting for everything else |

The document level lives in the frontmatter:

```yaml
---
history: true
---
```

`history: false` switches off; a missing property inherits. The easiest way to set the property is the click menu of the statusbar icon (enable, disable, use inherited value). The area default is set in the "Document history" settings entry of the "Current area" navigation group (only visible when an area is open; with a book open the group is called **Current book**, with a bookshelf open **Current bookshelf**); the area file is only created when the default is first set.

**Switching off deletes nothing.** Recording merely pauses; the companion file is kept. When switched back on, the gap is recorded as one combined packet, so the history remains traceable without breaks.

## Change packets

So that frequent saving (for example with auto-save) does not flood the history with tiny steps, the app combines consecutive saves into a **change packet**. Two time windows control this (Settings → Behavior):

- **Maximum packet duration** (default 5 minutes): after this, a new packet starts even while working continuously.
- **Inactivity cutoff** (default 2 minutes): after a pause without changes, the next save starts a new packet.

Each packet carries timestamps and the detected trigger: **Edit** (saved in the app) or **External** (the file was changed by another program; the app detects this on open and before each save and records the difference instead of letting the history break).

**Before every save the app also checks whether the file is still as it last read it**, whether or not history is switched on. If the file has since been changed in another way, for example by another program or on another computer, saving writes nothing and shows the dialog "File changed in the meantime" with "Reload from disk" and "Keep my version". "Keep my version" overwrites only the state the dialog found. If the file was changed while the dialog was open and "Keep my version" is then chosen, the app does not write but shows the dialog once more with the note that the file has been changed again in the meantime; nothing is written until the new answer. In all other cases the dialog states the general reason. Before the app overwrites a version that has been changed in the meantime, or writes several files of a [split document](document-parts.md), it backs up the previous version in the history, whether or not history is switched on. If the previous version cannot be backed up, the app does not write and shows the dialog "Backup not possible" with the reason and three ways forward: "Save As…", "Save without backup" and "Cancel". Automatic saving does not write in this case either and points this out in the status bar.

**The app only asks when the file really carries a foreign state.** If the app notices that a file has changed while its tab holds unsaved input, it reads the file first. If the file carries the state the app last loaded, or exactly the text in the tab, the dialog does not appear and the input stays. Anyone who has chosen "Keep my version" is not asked a second time about the same foreign state; if the file later carries the last loaded state again, the next save writes without asking. What a [workflow](workflows.md) of the app or the completion of the [journal properties](journals.md) wrote to the file while input was beginning in the tab also counts as foreign; the dialog may appear in that case too. If the file cannot be read at that moment, the tab shows its name struck through as missing, without asking; the input stays in the tab.

With "Save As" there is no such dialog, because replacing the target file has already been confirmed in the save dialog. If the target file changes at exactly that moment, the app silently tries again, at most three times, and only then reports in the error dialog that nothing was written.

**On Windows**, saving can also report: "The document is currently being saved by another computer or a second running instance of EM4me." This means another computer on the same network share or a second running instance of the app, such as the portable version next to the installed one; this lock does not hold back other programs. The message appears only after the app has waited eight seconds in vain, and nothing has been written then. The document stays marked as changed, saving again is enough, and closing and quitting ask about the unsaved changes as usual. Automatic saving skips the document silently in this case and tries again next time.

On Linux, only the check before writing protects a document when saving. If two running instances of EM4me save the same document almost simultaneously, for example on two Linux computers on a shared network folder, a short time window remains, usually a fraction of a second, with large files or slow network folders also a few seconds, in which one of the two changes can be lost. The same is to be assumed between a Windows and a Linux computer on the same share.

**If a file cannot be written**, whether when saving, with "Save As", when exporting as portable Markdown or when exporting a canvas to an exchange format, the dialog "Write error" shows the path and a sentence in the language of the app about the reason, for example missing write permission or a full disk.

**If the folder of the area is missing** or cannot be reached, for example after deleting it in the file manager, through the workflow command `delete` with `allow-root` or with a disconnected network drive, saving writes nothing. A dialog says that the folder is missing or cannot be reached and that the document was not saved, and offers three ways: "Try again" saves in the previous location as soon as the folder is back. "Save As…" accepts a location outside the area; the new file opens in an application without an area, and the document here counts as saved. "Cancel" leaves the text in the editor and the document marked as changed. Autosave only shows a hint in the status bar in this case.

**Paths that write to a file without asking**, such as ticking off a task in a task query, editing events, replacing across the area, updating links on rename or rejoining the parts of a split document, show no dialog in such a collision. They read the file again, apply their change to the new state and silently try again, at most three times. Only then do they report that nothing was written, for example with "Not written: The file was changed elsewhere several times in a row. Nothing was overwritten, please try again." If their change no longer fits the new state, they report that at once. A workflow step, by contrast, does not try again: it writes nothing, and the run aborts with the reason (page [Workflows](workflows.md)).

## Origin of a change

Every change packet also records **which login name** and **which machine** it originated from. The history view shows both in two separate columns, so the distinction between person and device stays visible. If you work on several machines, you can see where a change was made; once a body of documents is shared, also by whom.

The entry is a **statement of fact at the time of the change**, not a managed user account. It is read, not assigned, and it is never rewritten afterwards: if a login name is renamed later, existing entries stay as they are. If either value cannot be determined, the column stays empty instead of inventing a substitute.

Entries from before this feature carry no origin, and it cannot be added afterwards because it cannot be reconstructed. A change made **outside** the app likewise carries no origin: the app only notices it and does not know who made it.

**When you pass a document on, the entry travels with it.** Anyone who shares the companion file along with the document also shares the login names it contains. There is no separate way to strip them beforehand; if you do not want this, switch document history off (see the three levels above). Without history there is no origin either.

## Statusbar

The clock icon in the statusbar shows the state of the active document:

- **Active** (filled): changes are being recorded.
- **Paused** (outlined): history recording is effectively off, a companion file exists.
- **Inactive**: history recording is off, no companion file exists.

The tooltip additionally names the level that determines the setting (file, area, or app). A click opens the menu with the history view and the switches for the document level.

## History view

"View → Document history" (or the statusbar menu) opens the revision list of the active document as its own read-only tab: newest revision on top, below it all packets with time, trigger, and extent of changes (+inserted/−removed lines), and at the bottom the initial state. The tab sits immediately to the right of the document's tab. There is exactly one history view per window; opening it for another document moves that same tab next to the other document's tab.

- **View** shows the complete state of a revision below the list.
- **Compare** contrasts two selected states line by line (columns "From" and "To", optionally against the current state): removed lines red, inserted lines green, with ellipsis markers for unchanged passages in between.
- **Restore** loads the selected state into the document's editor tab. The document then counts as modified; only saving makes the restore effective and creates a **new** revision in doing so. Earlier revisions are never deleted or overwritten.
