# Workflows

A **workflow** writes down recurring steps as a fixed sequence: create, rename, move, copy and move to the trash files and folders, append or insert text, set properties and tags in the front matter, tick off tasks, run commands, macros and other workflows. Conditions and repetitions decide which steps run and for which files; a script step works out a value without writing anything. Database commands create, change and delete records, write the result of a query to a file, open forms and check consistency. A workflow is an **ordinary Markdown file**; what it does is written in a block of fixed commands, one line per step. The file therefore stays readable without the app, can be passed on and can be edited like any other document.

A workflow is started **by hand**: from the menu, the command palette, with a keyboard shortcut, a button above the block or the context menu of the area panel. A workflow with a schedule also runs **on schedule**, a workflow with an event **on an event** in the area, such as a new file in a folder, in both cases once it is armed. **Before the first step runs, the app checks the whole workflow**; an error is shown above the block with line and reason, and nothing runs.

## The extension "Workflows"

The feature belongs to the [built-in extensions](extensions.md) ("Workflows", group **Tools**) and is switched on in the working mode **Full**, off in the modes **Beginner** and **Advanced**. When it is switched off, a `workflow` block is an ordinary code block without highlighting, check display and buttons; there are no workflow commands, no **Workflows** submenu, no **Workflow runs** page, no **Workflows** status bar element, no **Workflows** settings sections, no run on schedule and no run on events. A workflow file is then an ordinary document. Nothing is lost: files, run states including the armed state and the workflows folder setting are unchanged once the extension is switched on again.

## Structure of a workflow file

A file is a workflow if its front matter carries the marker `workflow: true`. What the workflow does is written in **exactly one** code block with the language `workflow`. The rest of the text is the description for people; its sections can serve as the source of a content (section "Sources of a content" below).

````markdown
---
workflow: true
name: Weekly review
description: Creates the review of the week and records it in the log.
---

# Weekly review

```workflow
# Create the review from the template and open it
create "Reviews/{{date}} Week.md" from-template "Review.md"
open "Reviews/{{date}} Week.md"
insert "Log.md" under "Reviews" from-section "Entry"
notify "Review created"
```

## Entry

- Weekly review created.
````

The front matter carries marker, name, trigger, description and, depending on the trigger, the schedule or the event:

| Key | Required | Meaning |
| --- | --- | --- |
| `workflow` | yes | `true` marks the file as a workflow. |
| `name` | no | Name of the workflow in menu, command palette and notices; without it, the file name without extension applies. |
| `trigger` | no | Trigger: `manual` for the start by hand, `schedule` for the run on schedule, `event` for the run on an event; without it, `manual` applies. |
| `schedule` | with `trigger: schedule` | Schedule in one line, such as `every weekday at 08:00` (section "Schedule and arming"). |
| `missed` | no | Handling of missed runs: `run-once` catches up once, `skip` lets them lapse; without it, `run-once` applies. |
| `event` | with `trigger: event` | Event in one line, such as `file-created in "Inbox"` (section "Events"). |
| `description` | no | Short description; the **Workflow runs** page shows it as a tooltip on the name. |

A trigger other than `manual`, `schedule` or `event` is shown as "not yet supported", and the workflow does not run; the file stays unchanged. A file with two or more `workflow` blocks, or none, does not run either. A block that contains only comments is valid and does nothing.

## Command lines

The lines of the block follow a fixed form:

- **One line is one command.** Empty lines and lines starting with `#` are comments. There is no comment after a command, and no continuation across several lines.
- **First the keyword, then the arguments**, separated by spaces. The keywords are English and written in lower case: `create`, not `Create`.
- **Paths and texts** stand in straight double quotes. A quote inside a text is written `\"`; every other backslash stays as it is. Typographic quotes, as a word processor inserts them when copying, count as an error.
- **Numbers and command IDs** stand without quotes: `wait 2`, `command view.modeSplit`.
- **Named options** are a pair of option and value, such as `from-template "Day.md"` or `under "Log"`, or a single word such as `at-start`. They follow the other arguments in any order, at most one of each kind.
- **Paths** are relative to the root of the area in which the workflow is started; the separator is the slash `/`. An absolute path and a path with `..` are not allowed. The path after `from-template` names a template and is relative to the [templates folder](templates.md).

```workflow
# Comment: create the folder for a new project
mkdir "Projects/{{prompt:Project name?}}/Notes"
replace "{{file}}" "Status: open" "Status: \"in progress\""
insert "{{file}}" at-start from-file "Snippets/Header.md"
```

## Checking before running

Before the first step, the app checks the whole file, together with every workflow it calls. Among other things, it reports:

- unknown commands and commands of a later stage,
- missing, surplus and wrongly written arguments, unknown or duplicate options,
- paths outside the area, empty paths and texts, invalid new names,
- a waiting time above ten seconds,
- unknown commands, macros and workflows, and names carried by several macros or workflows,
- a workflow that calls itself, also by way of another one, and nesting deeper than five levels,
- faulty placeholders, unreadable templates and templates switched off,
- an unreadable schedule, a missing or disallowed time, `schedule` without `trigger: schedule` and the other way round, and an unknown value for `missed`,
- an unreadable event line, an unknown event, a folder outside the area, an invalid pattern, `event` without `trigger: event` and the other way round, more than one `event` line and a placeholder the event does not provide,
- a missing or surplus `end`, an `else` without a condition or a second `else`, blocks deeper than three levels, a loop inside a loop, an invalid pattern for `for-each` and `{{item}}` outside a loop,
- for the script step, a section that is missing, occurs more than once or holds no script, an invalid or duplicate name, a result that only a later line provides, and script blocks that are turned off.

A finding stops the run **before the first step**; a faulty workflow file thus does not run at all instead of running in part. The check reports all findings at once; the line given is the line in the document as the editor counts it, front matter included. The one exception is the finding "Manual only" (sections "Schedule and arming" and "Events"): it only prevents arming, the start by hand stays possible.

What only an earlier step can bring about is checked by the app at the step itself: whether a file, a section or a heading exists. If it is missing then, the step fails.

## Commands

The commands, ordered by what they act on. Paths are relative to the area root.

### Files and folders

| Command | Meaning | Arguments | Example |
| --- | --- | --- | --- |
| `create` | create a file, empty or with content | path; optionally a source | `create "Journal/{{date}}.md" from-template "Day.md"` |
| `rename` | rename a file or folder | path, new name | `rename "Draft.md" "Note {{date}}.md"` |
| `move` | move a file or folder into a folder; links are updated | path, target folder | `move "{{file}}" "Archive/2026"` |
| `copy` | copy a file | path, target | `copy "Patterns/Checklist.md" "Projects/New/Checklist.md"` |
| `mkdir` | create a folder, nested too | path | `mkdir "Projects/New/Notes"` |
| `open` | open a file in the window or switch to it | path | `open "Journal/{{date}}.md"` |
| `close` | close an open document | path | `close "{{file}}"` |

- **Existing target:** if the target of `create`, `copy`, `rename` or `move` already exists, the step fails; nothing is overwritten.
- **Missing target folder:** `create`, `copy` and `move` create it inside the area. If `move` or `rename` fails, the step then removes the folders it created for it that have remained empty, so that a repeat succeeds once the cause is removed; a folder that existed before or is not empty stays.
- **Moving and renaming** take the same route as renaming in the area panel: links to the file are updated. With a document, subpages, the parts of a [split document](document-parts.md) and the companion file move along; another file, such as an image or a PDF file, moves on its own, even if a document of the same name lies next to it. A link without an extension such as `[[plan]]` is only updated if it opens the moved file; if a document has that name, the link stays with the document. If `rename` renames a file that is not a document and it is not certain what such links point to, for example because the area is still being read, they may stay unchanged; the status bar and the journal of the run then give the number of files affected and the first of them. The same applies to a document whose name occurs several times in the area, if a click on the link offers a choice between several documents. If a file changes folder, a link with a folder part such as `![[images/a.png]]` then points to the new place, written relative to the linking document; a link with only the file name stays as it is. For a whole folder, the same applies to every file in it, including images in a folder without a document. If the step fails after part of the folder has been moved, the links to the files already moved are still updated.
- **Root of the area:** `rename "." "Archive" allow-root` does not rename the folder of the area; it moves the whole content into a new subfolder `Archive` of the area, and the folder of the area keeps its name. Without the addition `allow-root` the step fails, and the message names the addition; on any other path the addition has no effect. The run then ends with the message "The content of the area ‹Name› is now in the subfolder ‹Archive›; the workflow ends here." From then on the default settings apply in the area, immediately and permanently; the area's own settings and the fact sheet of a database lie with the content in the subfolder. They apply again when you open the subfolder as an area or move the content back. For an area with a database, the step requires the permission `define` on all tables.
- `mkdir` on an existing folder and `close` on a document that is not open succeed without changing anything. `close` on an unsaved document shows the usual save prompt; "Cancel" ends the run at this line.
- **Cards of the database:** `copy`, `move` and `rename` of a card and a file with a record identifier that would end up in the folder of a card index table follow the rules in the section "Text commands and files of the database". If the same run has previously changed a card in the unsaved state of another window, it does not copy that state into the folder of its table, unlike what is described in the section "Content and front matter": it stops at such a `copy` and asks you to save in that window first.

### Content and front matter

| Command | Meaning | Arguments | Example |
| --- | --- | --- | --- |
| `append` | put content at the end of a file | path, source | `append "{{file}}" from-section "Open points"` |
| `insert` | insert content under a heading or at the start | path, place (`under "Heading"` or `at-start`), source | `insert "{{file}}" under "Log" from-section "Entry"` |
| `replace` | replace every occurrence of a text | path, search text, replacement | `replace "{{file}}" "PROJECT" "{{prompt:Project name?}}"` |
| `set-property` | set or change a property in the front matter | path, name, value | `set-property "{{file}}" status "done"` |
| `remove-property` | remove a property from the front matter | path, name | `remove-property "{{file}}" draft` |

- `insert … under` inserts directly below the heading, before its previous content; `insert … at-start` inserts at the start of the text, after the front matter. If the heading is missing or occurs more than once, the step fails.
- `replace` replaces every occurrence, like "Replace all" in the editor; if it finds none, the step fails.
- `set-property` and `remove-property` leave the other properties in their order. `remove-property` on a property that does not exist succeeds without a change.
- **Open files:** if the target file is open in a window and unsaved, the change goes to that window and appears there as a change in the editor; unsaved work is kept. This also applies if another window shows the same file unchanged; the file itself then stays unchanged until you save in the window with the input. Otherwise the file is written directly, even if it is open in a window but unchanged; the window then shows the new state without the unsaved marker. If input begins in such an unchanged file while the run is writing to it, the dialog "File changed in the meantime" may appear. "Keep my version" keeps the input; what the run wrote immediately before is then no longer in the file but in the [document history](history.md). "Reload from disk" discards the input and also everything the run wrote to this window afterwards. If the run has changed a file in the unsaved state of another window and then copies it with `copy` without moving it first, the copy contains the state from that window including the change. If it then moves the file with `move`, the file moves on the disk, and the window with the input follows it to the new location; the input stays unsaved until you save there, and it is then saved at the new location. In the journal of the run on the "Workflow runs" page, such steps carry the addition "(unsaved in another window)". If the other window does not respond during the change or the copy, the run stops at this line. If another window has unsaved changes in the file and the run has not changed the file there itself, `copy` copies the saved version. With a split document, the run always stops at `copy`.
- **Files of the database:** in a table file or a card these commands change free text and properties that are not a field of the table; they do not change records, fields or the structure (section "Text commands and files of the database").

### App and flow

| Command | Meaning | Arguments | Example |
| --- | --- | --- | --- |
| `command` | run a command of the app | command ID | `command view.modeSplit` |
| `macro` | run a macro from the settings | name of the macro | `macro "Start of day"` |
| `workflow` | run another workflow of the workflows folder | name of the workflow | `workflow "Create folders"` |
| `wait` | pause in seconds, at most 10 | number | `wait 2` |
| `notify` | show a text as a notice | text | `notify "Weekly review created"` |
| `stop` | end the run with a text | text | `stop "Nothing to do"` |

- `command` takes the fixed ID of a command, such as `view.modeSplit`, `view.modeLive` or `file.save`, and runs it in the starting window. If it cannot be run at the moment, the step fails. Macros and workflows do not run through `command` but through their own commands.
- `macro` and `workflow` may be nested at most five levels deep. A called workflow returns after its last step; if a step fails in it, the whole run ends.
- `notify` shows its text in the status bar, for a run on schedule or on an event also as a notification of the operating system (section "Course of a run").
- `stop` ends the whole run, also from a called workflow; the status bar shows "Workflow ‹Name› stopped at line N: text".

### Maintenance commands

| Command | Meaning | Arguments | Example |
| --- | --- | --- | --- |
| `delete` | delete: move a file or folder to the trash | path | `delete "Drafts/Old.md"` |
| `add-tag` | add a tag to the list `tags` in the front matter | path, tag | `add-tag "{{file}}" "done"` |
| `remove-tag` | remove a tag from the list `tags` in the front matter | path, tag | `remove-tag "{{file}}" "draft"` |
| `complete-task` | tick off the first open task containing the search text | path, search text | `complete-task "Projects/Plan.md" "Send offer"` |
| `confirm` | ask a question with "Yes" and "No" | question | `confirm "Archive all drafts?"` |

- **`delete`** moves the target to the trash, like deleting in the area panel; a folder goes as a whole. Together with a document go its companion file (`.mdd`) including the run state, its change records (`.mddl`) and, for a split document, all its parts; another file, such as an image, goes to the trash on its own. `delete` deletes the root of the area (`delete "."`) only with the addition `allow-root`; without it the step fails, and the message names the addition. With it, the whole area including all its files goes to the trash, and the run then ends with the message "The area ‹Name› is in the trash; the workflow ends here." Save all open documents of the area first: unsaved changes can no longer be saved in the area afterwards; saving then offers a location outside it (page [Document history](history.md)). A deleted target is restored from the trash. A card is deleted by `delete` through the database (section "Text commands and files of the database").
- **One confirmation per run:** if a run contains `delete`, **one** confirmation before the first step names all targets of the run with their path, including those of the called workflows; "No" lets no step run, and the run counts as cancelled input. If a target is open in this window, it is closed before the step; with unsaved changes the usual save prompt appears, and "Cancel" ends the run at this line. If the root of the area is among the targets, the confirmation names the area and says that the whole area with all its files goes to the trash and that unsaved changes of open documents can no longer be saved afterwards.
- **`add-tag` and `remove-tag`** change only the list `tags` in the front matter; a tag that is already there or missing is not an error. A leading `#` is dropped, and case does not count in the comparison; an empty tag or one containing spaces is invalid. If `remove-tag` removes the last tag, the empty list `tags: []` remains. Tags in the text (`#tag`) stay untouched; `replace` is there for those.
- **`complete-task`** looks among the open tasks of the file, the same ones the [task query](tasks.md) shows, for the first one whose text contains the search text, case-sensitively. It ticks it off like a click in the task query, including the completion date according to the task settings. If it finds none, the step fails.
- **`confirm`** shows the question with "Yes" and "No". "Yes" continues the run; "No" ends it without a failure, and the status bar shows "Workflow ‹Name› stopped at line N: «question» answered with No".
- **Open files:** on a file that is open and unsaved in a window, `add-tag`, `remove-tag` and `complete-task` act through that window, like the content commands; otherwise they write the file directly.
- `delete` and `confirm` need someone watching: in a workflow with `trigger: schedule` or `trigger: event` they are the finding "Manual only".

### Conditions, repetitions and scripts

These commands open a **block** that a line `end` closes; the steps in between run only if the condition holds, or once per file. `script` is a single step. Details in the sections "Conditions and repetitions" and "Script step".

| Command | Meaning | Arguments | Example |
| --- | --- | --- | --- |
| `if-exists` | if present: block only if the file or folder exists | path | `if-exists "Log.md"` |
| `if-missing` | if missing: block only if the file or folder is missing | path | `if-missing "Journal/{{date}}.md"` |
| `if-property` | if property: block only if the property in the front matter has the value or, without a value, is set | path, name, optionally value | `if-property "{{file}}" status "open"` |
| `if-script` | if script: block only if the script of a section holds | heading | `if-script "Count"` |
| `else` | otherwise: starts the part that applies if the condition does not hold | none | `else` |
| `end` | end: closes the block of a condition or loop | none | `end` |
| `for-each` | for each: block once per file that matches the pattern | folder with file pattern | `for-each "Inbox/*.md"` |
| `script` | script: run the script block of a section and name its result | heading, `as "name"` | `script "Count" as "number"` |

### Database

These commands work with the records of the area's [database](database.md). Details in the section "Database commands".

| Command | Meaning | Arguments | Example |
| --- | --- | --- | --- |
| `db-create` | create a record | table, pairs `field="value"`, optionally `as "name"` | `db-create "Library" title="The Invincible" author="Stanisław Lem" pages="186"` |
| `db-update` | change a record | table, record, pairs `field="value"` | `db-update "Library" "Solaris" loanNote="on loan"` |
| `db-delete` | delete a record | table, record | `db-delete "Library" "r-00024"` |
| `db-query` | query into a file: write the result of a query file as a table | query file, `into "target"`, optionally `under "heading"` | `db-query "Long Books.md" into "Reading List.md" under "Long books"` |
| `db-for-each` | for each record: the block once per record of a query file | query file | `db-for-each "Long Books.md"` |
| `db-open` | open a form: show a record in its default form or, without a record, start a new one | table, optionally record | `db-open "Library" "Solaris"` |
| `db-open-list` | open a list form: open a query file | query file | `db-open-list "Loans List.md"` |
| `db-check` | check consistency: all tables or one | optionally table | `db-check "Library"` |

### Sources of a content

`create`, `append` and `insert` take their content from one of three sources. A content never stands as running text in the command line.

| Option | Content |
| --- | --- |
| `from-template "path"` | a template from the templates folder, filled as when applying a template; its input dialogs appear before the first step |
| `from-file "path"` | the content of another file of the area, verbatim, as it is at the step |
| `from-section "Heading"` | the content of a section of the workflow file itself, verbatim |

A section is the text under its heading up to the next heading of the same or a higher level, without the heading itself; subsections belong to it. It is found as with a link `[[File#Heading]]`. Not yet found this way is a heading with a link in its title, with formatting in underscores such as `_Draft_` or `__Draft__`, or with a custom ID `{#id}`; the command finds such a heading neither by its title nor by the ID. It then reports the section as not found and writes nothing. This applies to every workflow command that names a section or a heading, including `under`. `from-file` and `from-section` copy verbatim: placeholders in them stay as they are. Only a template is filled. If the extension "Templates" is switched off, the check reports "Templates are turned off" for `from-template`; workflows without templates keep running.

## Placeholders

Placeholders work in every argument of a command line. Templates and workflows share the same set; the notation with offset and format is described on the [Templates](templates.md) page.

| Placeholder | Value in a command line |
| --- | --- |
| `{{date}}`, `{{time}}` | date and time of the start, also with offset and format: `{{date:+7d:dd.MM.yyyy}}` |
| `{{file}}` | path of the document active at the start, relative to the area root, such as `Projects/Plan.md`; for a run on an event, the file of the event (section "Events") |
| `{{title}}` | title of the document active at the start |
| `{{folder}}` | folder of the document active at the start, relative to the area root |
| `{{area}}` | name of the area |
| `{{clipboard}}` | text of the clipboard at the start; for a run on schedule or on an event, whatever is in the clipboard at that moment |
| `{{prompt:Question}}`, `{{prompt:Question:Default}}` | input dialog |
| `{{select:Question:a,b,c}}` | choice dialog |
| `{{from}}` | with `file-moved`, the previous path of the file |
| `{{task}}` | with `task-done`, the text of the completed task |
| `{{item}}`, `{{item:name}}` | in a `for-each` loop, the path of the current file and its name without extension |
| `{{script:name}}` | the result of the script step `script … as "name"` |
| `{{record:field}}`, `{{record:id}}`, `{{record:table}}`, `{{record:file}}` | in a `db-for-each` loop a field of the current record, its identifier, its table and its file (section "Database commands") |
| `{{created:name}}` | the identifier of the record that `db-create … as "name"` has created |
| `{{db:table:record:field}}` | the value of a field from the database, read at the step itself |

- **All dialogs before the first step:** the input and choice dialogs of the whole run appear one after the other before anything happens, including those of the templates used and of the called workflows. The same question is asked once and applies everywhere. Cancelling a dialog cancels the run, and no step runs.
- **One point in time per run:** `{{date}}` and `{{time}}` have the same value in all lines, also across midnight. Likewise the clipboard is read once at the start, and `{{clipboard}}` has the same content in all lines.
- **In a template used by a workflow**, `{{title}}` and `{{folder}}` mean the new file as usual, while `{{file}}` and `{{area}}` mean the active document and the area.
- **On schedule and on events** nobody is there to answer a dialog: input and choice placeholders are the finding "Manual only" in a workflow with `trigger: schedule` or `trigger: event`.
- `{{item}}`, `{{item:name}}`, `{{script:name}}`, `{{record:…}}`, `{{created:…}}` and `{{db:…}}` only get their value during the run; in the name of a workflow or macro, the path of a template and the target of `delete` they are therefore a finding.
- `{{record:…}}`, `{{created:…}}` and `{{db:…}}` apply only in command lines. In a template, including one that a workflow inserts, they stay as text.
- `{{cursor}}` is not allowed in a command line. `\{{` writes a literal `{{`.
- If `{{folder}}` is empty in the root folder, `"{{folder}}/New.md"` becomes the path `New.md`. Without an active document, `{{file}}` is empty, and a path made from it is a finding.

## Starting a workflow

A workflow starts only in an open area, and its paths apply in that area, even if the file comes from the app-wide workflows folder or from a linked area. The ways by hand:

| Way | Effect |
| --- | --- |
| **File → Workflows** | every workflow of the workflows folder as an entry, subfolders as submenus |
| **Command palette** (default `Ctrl+K`) | every workflow of the workflows folder as a command under its name |
| **Status bar and context menu** | the command of a workflow, placed through [command placement](command-placement.md) |
| **Keyboard shortcut** | assigned to the command of a workflow under "Settings → Keyboard shortcuts" |
| **"Run" button above the block** | in the live view, the rendered view and the split view, on the right of the block's header line; runs any workflow file, also outside the workflows folder, with the state in the editor |
| **"Run" in the area panel** | at the top of the context menu of every workflow file of the area |
| **"Workflow runs" page** | "Run" button in the row of every workflow |

The button above the block is disabled while the check reports a finding. For a document that has never been saved it shows "Save first", outside an area "Can only run inside an open area". An armed workflow additionally runs by itself on its schedule or on its event; the start by hand remains possible at any time alongside.

The command of a workflow gets its ID from the path of the file in the workflows folder; two workflows of the same name in different subfolders thus stay distinguishable. **Renaming a workflow in the application or moving it within the workflows folder keeps its assignments:** a keyboard shortcut, a place in the status bar, context menu or format toolbar and a macro step that calls it move along. **Outside the application**, for example in the file manager, the application does not notice the renaming; the assignments then lose their target and have to be set again. A workflow moved out of the workflows folder is no longer a command; its assignments stay saved and work again as soon as it returns to the same place.

## Course of a run

1. The app checks the workflow together with the workflows it calls.
2. The dialogs of all placeholders appear one after the other; if the run contains `delete` or `db-delete`, the one confirmation of the targets to delete follows.
3. The steps run strictly one after the other; each waits for the previous one. Conditions and loops decide which steps run and how often.
4. The first failure ends the run. The status bar shows "Workflow ‹Name› aborted at line N: reason".

**If another path changes a file while a step is working on it**, the step writes nothing, and the run aborts with the reason that the file has been changed in another way since it was read; nothing is ever overwritten silently. On Windows, the run likewise aborts if the file is currently being saved by another computer or a second running instance of EM4me.

Steps carried out stay carried out; there is no undo of a run (section "What a run has done"). **At most one workflow runs per window**; a second start during a run is turned down with a notice.

**Messages:** for a start by hand, `notify` shows its text in the status bar. For a run on schedule, also a caught-up one, and for a run on an event, the text additionally goes out as a **notification of the operating system**, with the name of the workflow as its title; so does the abort of such a run with line and reason, even if the workflow contains no `notify`. The notification appears only when no window of the app is in the foreground, and once per message; otherwise the notice in the status bar suffices. Whether and how the operating system shows it is governed by its own notification settings.

## Conditions and repetitions

A **condition** lets steps run only if something holds; a **loop** repeats steps for every file of a folder. Both open a block that a line `end` closes:

```workflow
# Create the daily note only if it is missing
if-missing "Journal/{{date}}.md"
  create "Journal/{{date}}.md"
else
  notify "The daily note already exists"
end
open "Journal/{{date}}.md"
```

### Conditions

- `if-exists "path"` holds if the file or folder exists, `if-missing "path"` if it is missing.
- `if-property "path" name "value"` holds if the property in the front matter has exactly this value; numbers and truth values compare by how they are written. For a **list** such as `tags`, it holds if the list contains the value. Without a value (`if-property "path" name`), it holds if the property is set and not empty, for a list if the list is not empty. A file without front matter does not hold; if the file is missing, the step fails.
- `if-script "section"` holds if the script of the section holds (section "Script step").
- The check happens when the line is reached, with the state the previous steps have left; an open, unsaved file counts with its state in the editor.

### The block form

- `else` optionally starts the part that applies if the condition does not hold; each condition has at most one `else`, a loop has none.
- `end` closes the block opened last. `else` and `end` each stand on a line of their own.
- **Indentation** is allowed and recommended so that the block stays readable; it carries no meaning.
- Blocks can be nested up to **three levels** deep, the loop included.
- A missing or surplus `end`, an `else` without a condition and nesting that is too deep are reported by the check before the first step, with line.

### Loop over the files of a folder

`for-each "folder/pattern"` repeats the steps up to `end` for every file that matches the pattern. `{{item}}` is the path of the current file, relative to the area root, `{{item:name}}` its name without extension:

```workflow
# Move completed notes from the inbox to the archive
for-each "Inbox/*.md"
  if-property "{{item}}" status "done"
    add-tag "{{item}}" "archive"
    move "{{item}}" "Archive"
  end
end
```

- **Pattern:** first the folder, then a pattern of the file name with `*` for any number of characters and `?` for exactly one, such as `Inbox/*.md`. A `**` before the file pattern adds the subfolders (`Projects/**/*.md`), a `**` at the end means all files including subfolders (`Inbox/**`). Upper and lower case do not matter; wildcard characters in the folder part are a finding.
- **Fixed list:** the files are determined when the loop is entered and processed in alphabetical order, numbers as in the file manager (`2` before `10`). Files the run creates inside the loop are not added. Files and folders whose name starts with a dot do not count.
- **Limit:** at most **500 files**. With more, the step fails before the first repetition, with "More than 500 files; no file was processed". A missing folder is a failure as well.
- Loops cannot be nested inside each other; a condition inside the loop is allowed.
- `{{item}}` and `{{item:name}}` apply only inside a loop. Input dialogs in the loop appear once before the first step, and the answer applies to every file.

## Script step

A **script step** runs a [script block](scripts.md) of the workflow file and uses its result in the following lines or as a condition. The script calculates and checks; it cannot write. The example counts the files in the folder "Tasks" with `status: open`:

````markdown
```workflow
script "Count" as "open"
if-script "Count"
  notify "Open files in the folder Tasks: {{script:open}}"
else
  notify "Nothing open"
end
```

## Count

```perspective-script
return pq.pages('Tasks').filter(function (p) { return p.status === 'open'; }).length;
```
````

- **`script "section" as "name"`** runs the first script block (`perspective-script`) under the heading "section" of the workflow file; the section is found as with `from-section`. Its **result** is then available as `{{script:name}}` in every following line: the return value of the script (a text, a number or a truth value), otherwise the text of its output without surrounding white space. The name consists of letters, digits, `_` and `-`; upper and lower case do not matter, and each name is given only once.
- **`if-script "section"`** opens a block like the other conditions. It holds if the script returns `true`, a non-empty text or a number other than zero; `false`, an empty text, `0` and no value do not hold.
- **The same sandbox as script blocks:** the script reads the data of the area through the pq interface, with the workflow file as its own document (`pq.current()`), and has no access to files, network or the app. It is **read-only**. It is stopped after **5 seconds**. An error or a stop is a failure of the step and ends the run with "Script failed" or "Script stopped after 5 seconds".
- **Setting "Run script blocks":** the script step follows the same setting as script blocks (**Settings → Behavior**, off by default). If it is off, the check reports "Script blocks are turned off" with line; the workflow does not run and cannot be armed. Right before every script, the app asks for the setting again.
- The check looks for the section before the first step: if it is missing, occurs more than once or holds no script block, that is a finding. A `{{script:name}}` before the step that provides it is a finding as well; if the providing step did not run in a branch, the line fails.

## Database commands

With the database commands a workflow works with the records of the area's [database](database.md): it creates, changes and deletes records, writes the result of a query file as a table to a file, repeats steps for every record of a query, reads single field values, opens forms and checks consistency. The example adds a loan note to every long book, writes the list of long books to a note and then checks the table:

````markdown
```workflow
db-for-each "Long Books.md"
  db-update "Library" "{{record:id}}" loanNote="long: {{record:pages}} pages"
end
db-query "Long Books.md" into "Reading List.md" under "Long books"
db-check "Library"
```
````

The database commands require the extension "Database". If it is switched off, the check reports "The database is turned off" at each of these commands, and the workflow does not run.

### Table, record and values

- **The table** is given by its name, as with `FROM` in a query, or by the path of its file: `"Library"` or `"Library.md"`. If two tables have the same name, the check reports "Ambiguous table"; the path then helps.
- **The record** is found as in a reference: first as an identifier, `r-00042` or `r-42`, otherwise by its display form, for instance `"Solaris"`. If several records carry this display form, the step fails with "ambiguous" and never takes the first one; if none is found, with "not found". Right after a change to the table, for example when the column that supplies the displayed name has been deleted, a name may still mean the record that was called that before. If the record found no longer carries the name, the step fails, changes nothing and gives the reason; running the workflow again or giving the identifier of the record helps.
- **Values** are written as pairs `field="value"` and are always text, even a number like `pages="224"`. Whether a value fits its field is checked by the database on writing, as in the form.
- **The check before the run** knows tables and fields: an unknown table, a field the table does not have and a field given twice in one line are a finding with line. If an argument contains a placeholder, the app checks after filling it in.

### Creating, changing and deleting records

- `db-create` creates a record, `db-update` changes the named fields of a record, `db-delete` deletes one. The first two need at least one pair.
- **The same route as the form:** every command writes with all the rules of the table, that is check rules, required values, key, deletion protection and permissions. If the database rejects it, the step fails with the sentence the form shows as well.
- **Read fresh:** `db-update` and `db-delete` read the record immediately before writing. If someone else changes it in between, the step fails. If someone is editing the record in a form right now, the step fails at once, without waiting.
- **The new identifier:** after `db-create "Library" title="The Invincible" as "new"`, the identifier of the created record is available in every following line as `{{created:new}}`, for instance in `db-open "Library" "{{created:new}}"`. The name consists of letters, digits, `_` and `-`; case does not count, and each name is given only once. A `{{created:…}}` before its creation is a finding; if the creation did not run in a branch, the line fails.
- In a table in **card form**, `db-create` creates a card; its name is the value of the key. The required values apply there as well: if a required field has no value, the step fails with a reason as in table form, and nothing is created.
- **Before deleting**, the app asks once before the first step and names what will be deleted; "No" lets no step run. If a target is only determined during the run, the confirmation says in words what will be deleted, for instance "The record of the table 'Library' created in this run"; in a loop over records it names the query, the table and the limit of 500.
- **A record that is still referenced** cannot be deleted, as in the form.

### Query into a file

`db-query "Long Books.md" into "Reading List.md" under "Long books"` runs a [query file](database.md) and writes its result as a fixed table to a file.

- **The source** is a query file with the mark `db-query` and exactly one query block. It runs as in its reading view, including details like `this.minpages`. If the file is not a query file, the check reports "Not a query file"; if its query is faulty, "Faulty query".
- **The table** carries the column labels as its header row and the values as the query view shows them; a record becomes a reference with its display form as text, for instance `[[Library#^r-00003|Solaris]]`, so the note shows the title just like the query view. Without results there is a table without rows, followed by the sentence the query view shows as well.
- **Values from the database** appear in the table as text, just as the query view shows them: they trigger no embed, no reference and no formatting, and a value like `**important**` keeps its asterisks. White space at the start and at the end of a value is dropped. A reference to a file or a record stays a reference; if the name of the file or the table contains characters that break the notation of a reference, such as square brackets, the reference appears as text.
- **With `under`** the table replaces the content of that section, and the heading stays; if it is missing or occurs more than once, the step fails as with `insert`. A second run replaces the table instead of appending a second one. **Without `under`** the step creates the file and fails if it already exists, as with `create`. To collect, write to a dated file: `into "Reports/{{date}}.md"`.
- Records that an earlier step of the same run has written are already in the result.

### Loop over records

`db-for-each` repeats the steps up to `end` for every record a query file returns, in the form of the `for-each` loop:

````markdown
```workflow
db-for-each "Long Books.md"
  db-update "Library" "{{record:id}}" loanNote="long: {{record:pages}} pages"
end
```
````

| Placeholder | Value per repetition |
| --- | --- |
| `{{record:field}}` | the value of the field in the current record, for instance `{{record:pages}}` |
| `{{record:id}}` | the identifier of the record |
| `{{record:table}}` | the table it is in |
| `{{record:file}}` | the file it is in: in card form its card, otherwise the table file |

- **The query must return records:** a `TABLE RECORDS` query, not grouped. Otherwise the check reports that the query returns no records.
- **Fixed list:** the list is fixed when the loop is entered and is worked through in the order of the query; every record exactly once. Records the run creates inside the loop are not added.
- **Read fresh:** a record is read at the start of its repetition and again before every further step that names one of its fields; a step thus sees what an earlier step of the same repetition has written. If the record has disappeared by then, the run ends at this line with "not found".
- **Limits:** at most **500 records**; if there are more, the step fails before the first repetition, and no record has been processed. An empty set gives no repetition and is not a failure. No loop inside a loop, of whatever kind; a condition inside the loop is allowed.
- `{{record:…}}` outside a loop over records is a finding. If a step inside the loop fails, the run ends; the records already processed stay processed.

### Field value as a placeholder

`{{db:Library:Solaris:pages}}` reads the field `pages` of the record "Solaris" in the table "Library", for instance in `notify "Pages: {{db:Library:Solaris:pages}}"`.

- The three parts are table, record and field; the record is found as above, as an identifier or by its display form.
- **It is read at the step itself**, not before the run; a value that an earlier step of the same run has written therefore applies.
- **Failure instead of empty:** if the record is not found, is ambiguous, no longer carries the given name after a change to the table or the table does not know the field, the step fails with a reason. An empty field value of a record that was found is empty text.
- The check reports in advance a placeholder without exactly three parts, an unknown table and an unknown field; it does not look for the record, because that only holds at the time of the step.

### Opening forms and checking consistency

- **`db-open "Library" "Solaris"`** shows the record in the default form of its table. **`db-open "Library"`** without a record starts a new record like "New record" and requires the permission to create in the table; if it is missing, the step fails with role and table. A table in card form has no such new record, and the step fails with a reason; a new card is created by "New card" in the database overview or by `db-create`.
- If the form has unsaved edits, it asks before it switches, and the step waits for the answer without a time limit. "Discard" opens the target, and the run continues. "Keep editing" leaves the edits unchanged and ends the run at this line with a reason; the run ends the same way if the question is closed without an answer, for instance with the tab of the form.
- **`db-open-list "Loans List.md"`** opens a query file like `open`; a [list form](database.md) shows its grid there. If the file is not a query file, the check reports "Not a query file".
- **`db-check`** checks all tables, **`db-check "Library"`** one, with the same check as "Check consistency" in the database overview. The result appears as with `notify`, for instance "Consistency: 3 findings in ‹Library›" or "Consistency: no findings"; without a named table it names the tables with findings. **A finding does not stop the run**; whoever does not want to continue after it puts `db-check` at the end. If the check itself fails, that is a failure of the step. The findings in detail are shown by "Check consistency" in the database overview. `db-check` writes nothing.

### Without anyone watching, aborts and traces

**A workflow writes to the database with your permissions; on a schedule and on events it creates and changes, but never deletes.**

| Command | by hand | on a schedule and on events |
| --- | --- | --- |
| `db-create`, `db-update` | yes | yes |
| `db-delete` | yes, after the confirmation | finding "Manual only" |
| `db-query`, `db-for-each`, `{{db:…}}` | yes | yes |
| `db-open` | yes | finding "Manual only" |
| `db-open-list`, `db-check` | yes | yes |

- **If a workflow aborts, the records it has already written remain.** Every database command that writes records is a save operation of its own that takes effect completely or not at all; there is no undo of the run.
- **Trace in the journal:** on the "Workflow runs" page the journal names table, record and operation identifier for every database step, for instance "Line 2: db-update – table Library, record r-00007, operation 12". The [change records](database.md) of this step carry the same operation identifier.
- **No events:** what a workflow writes to the database triggers no event, neither at the table file nor at a card.

### Text commands and files of the database

**A workflow changes nothing in the files of a database that bypasses its rules: it changes records with the database commands and never changes the structure of a table; free text remains open to the text commands.** Text commands are the commands for content and front matter (`append`, `insert`, `replace`, `set-property`, `remove-property`), the tag commands `add-tag` and `remove-tag`, and `db-query … into` with `under`. The rules of this section apply while the extension "Database" is switched on; only the paragraph on split documents always applies.

| What a text command would change | What the workflow does | Instead |
| --- | --- | --- |
| records of a table file: change, add or remove a line in the record block | stops | `db-create`, `db-update`, `db-delete` |
| set, change or remove a field of the table in the front matter of a card | stops | `db-update` |
| change or remove the identifier `db-record` of a card | stops | `db-create` and `db-delete` |
| turn a file in the folder of a card index table into a card with `set-property … db-record` | stops | `db-create` |
| the structure of a table, the fact sheet of the database, or turn a file into a table with `set-property … db-table` | always stops | by hand in the app |
| free text of a table file or card, properties that are not a field of the table, and tags | changes them | — |

If the structure of the card index table cannot be read, every entry in the front matter of its cards counts as a field as a precaution, and every change to the front matter stops, including tags and ordinary properties, while free text below it can still be changed, until you have put the structure of the table in order.

````markdown
```workflow
# A field of the card: db-update instead of set-property
db-update "Authors" "Umberto Eco" born="1932-01-06"
# A record of the table: db-update instead of replace
db-update "Library" "Solaris" loanNote="on loan"
# Free text of the card stays open to text commands
append "Authors/Umberto Eco.md" from-section "Note"
```
````

- **Measured by the result:** the app compares the file before and after the step. An `append` to a table file puts its text after the closed record block and runs; if the file ends in a block that nobody has closed, the text lands in the records, and the step stops. Fields are recognised regardless of case. If the table has a field `tags`, `add-tag` and `remove-tag` also stop at one of its cards.
- **`complete-task`** ticks off tasks in the free text of a table file or card; a line in the record block is not a task and is not found.
- **A stop changes nothing:** neither the file nor an open document changes. The reason names table or field and the command that leads to the goal, and like every abort it appears in the status bar and on the page "Workflow runs", on a schedule and on events also as a notification of the operating system. Without anyone watching, the same rules apply.
- **Open documents:** if the file is open and unsaved in a window, the rule applies to the state in the editor. If an open document, whichever it is, is edited further in the editor during the step, the step changes nothing, and the run stops with this reason; a new start works with the new state.

**File commands on cards.** A card is deleted, copied and placed the way the database allows:

| Case | What the workflow does | Instead |
| --- | --- | --- |
| `delete` of a card | deletes through the database like deleting in the area panel, with deletion protection and change record; if the database rejects it, the card stays, and the run stops with its reason | — |
| `copy` of a card into the folder of its table | creates a new card through the database like copying in the area panel: the name of the target as key, a new identifier, a creation record; if the database rejects it, no copy is made | — |
| `copy` of a card into a folder without a card index table | copies the file; no record is created there | — |
| `move` of a card out of the folder of its table | stops | `db-delete` and `db-create` |
| `rename` of a card to a name without a Markdown extension (`.md`, `.markdown`, `.mdown`, `.mkd`) | stops | `db-delete` |
| bring a file with a record identifier as a Markdown file into the folder of a card index table: with `create`, `copy` or `move` into it, or with `rename` to a Markdown extension | stops | `db-create` |
| `rename` of a card in the folder of its table, the new name has a Markdown extension | renames the file as by hand; key and identifier stay | — |
| `move` and `rename` of a whole folder below the root with a card index table | as by hand: table and cards move together | — |
| `move`, `rename` and `delete` of a table file or of the fact sheet, `delete` of a folder that contains one of them | as by hand, only with the permission `define`: on the table, for the fact sheet on all tables of the database; without it the run stops before anything changes, and a folder stays whole | — |
| `create` and `copy` that create a table file or a fact sheet | only with the permission `define`, as when a definition is first saved: on the new table, for the fact sheet on all tables of the database; if it is missing or cannot be determined, the run stops, and neither a file nor a folder is created. If `copy` copies the fact sheet into the same database, the database then has two fact sheets, and all writing paths reject it until one of them is removed | — |
| the other file commands on table files and on the fact sheet | as by hand | — |

`delete` and `copy` of a card write with your permissions, like the database commands. `delete` remains "Manual only" here too, with the one confirmation before the first step. Result files of `db-query … into` without `under` follow `create`.

**Split documents.** Text commands work on a [split document](document-parts.md) as a whole, even with the database switched off: `append` appends to the end of the last part, `insert` and `replace` find their place in every part, and a path that names a following part means the whole document. `complete-task` finds the task in every part and checks it off there. A source `from-file` is read as a whole as well, and a source `from-section` also finds its section in a later part of a split workflow file. If a part is missing, the step changes nothing, and the run stops. If a workflow lifts an ordinary document above the splitting threshold for the first time, it keeps writing it unsplit, without a prompt and without stopping; it is split at the next save by hand with the usual prompt. A table file it splits like saving by hand. If a large document stays undivided because it has no heading of the top two levels to split at, or because, for a table file, a part would have replaced another file in the folder, the status bar names the document and the reason; the same reason is listed in the journal of the run on the "Workflow runs" page.

**Split query and workflow files.** The query file of `db-query` and `db-for-each` is read as a whole, even if its query block stands in a later part. A split workflow file can be armed and runs on a schedule and on events like an unsplit one. If a part is missing, it cannot be armed, and the message names the missing part.

**Early notice:** if a text command names its target without a placeholder and the target is a table file or a card, the check display above the block shows a notice at the line, with the table and the database commands. A notice is not a finding: it does not turn the display red and prevents neither the start nor arming. If the target contains a placeholder, only the run recognises the file.

**Existing workflows:** the app rewrites no workflow. A workflow that wants to change records, fields of a card or the structure of a table with a text or file command stops at that line with the reason, also on a schedule and on events; replace the line with the command the reason names.

## Schedule and arming

A workflow with `trigger: schedule` and a `schedule` line runs by itself at the times of its schedule once it is **armed**:

```yaml
---
workflow: true
name: Daily note
trigger: schedule
schedule: every weekday at 08:00
missed: skip
---
```

### The schedule line

The schedule is one line of English words, following the pattern of [recurring tasks](tasks.md):

| Form | Meaning | Example |
| --- | --- | --- |
| `every N minutes` | every N minutes | `every 30 minutes` |
| `every N hours` | every N hours | `every 2 hours` |
| `every day at HH:MM`, `every N days at HH:MM` | daily or every N days at the time | `every day at 08:00` |
| `every weekday at HH:MM` | Monday to Friday at the time | `every weekday at 07:30` |
| `every <weekdays> at HH:MM` | on the weekdays named | `every monday, thursday at 18:00` |
| `every N weeks on <weekdays> at HH:MM` | every Nth week on the weekdays | `every 2 weeks on monday at 08:00` |
| `every N months on the <day> at HH:MM` | every Nth month on the day named | `every month on the 1st at 09:00` |
| `every month on the last at HH:MM` | on the last day of the month | `every month on the last at 17:00` |

- **Time:** `at HH:MM` is required for days, weekdays, weeks and months and not allowed for minutes and hours; the time has exactly the form `08:00`.
- **Spelling:** without a number, `1` applies (`every day`, `every week`, `every month`); singular and plural count the same. Weekdays are English (`monday` to `sunday`), separated by a comma or `and`. The day of the month is written `1st`, `2nd`, `3rd`, `15th` or as a bare number. Case does not count.
- **Counting:** an interval such as `every 30 minutes` or `every 2 weeks` counts from the end of the last run, before the first run from arming, not on a fixed grid of the clock.
- A file carries exactly one `schedule` line. An error in it is a finding with its line in the front matter, such as "Schedule … cannot be read" or "'at' is missing".

### Interpretation

- **Local time:** the time is the time of the computer, as with reminders and alarms. `08:00` stays `08:00` across the change to and from daylight saving time; if a time does not exist when the clock goes forward, such as `02:30`, the workflow runs at the next existing minute.
- **Week:** the week begins on Monday.
- **End of month:** `last` is the last day of the month. A day a month does not have, such as `31st` in April, is skipped in that month; whoever means the end of the month writes `last`.

### When a workflow runs on schedule

**A workflow on schedule runs while the app and its area are open.** There is no background service, and the app does not start itself. It checks every 30 seconds whether a workflow is due; a run therefore begins up to half a minute after its time.

- A due workflow runs in exactly one window of its area, even if the area is open in several windows. If another workflow is running, the due one waits until a window of the area is free.
- After every run, the app calculates the next time; the **Workflow runs** page shows it in the column **Next run**.
- A run on schedule runs without anyone watching and asks no questions. Input and choice placeholders, `confirm` and `delete` are therefore the finding **"Manual only"** in a workflow with `trigger: schedule`: it cannot be armed, but can still be started by hand, and the dialogs then appear as usual. If only a template used or a called workflow asks for input, the run on schedule aborts before the first step with this finding.

### Missed runs

A time is missed if it fell while the app or the area was closed or the computer was asleep. What happens then is set by the field `missed`:

- **`run-once`** (default): the workflow catches up **once** when the area is opened, even if several times were missed. The status bar reports "Workflow ‹Name› caught up", and the **Workflow runs** page shows "(caught up)" after the last run.
- **`skip`**: the missed time lapses, and the workflow waits for the next one. The page shows "skipped:" with the lapsed time.

### Arming

A workflow with `trigger: schedule` or `trigger: event` is **not armed** after being created, copied or received; it runs by itself only once the user arms it. The armed state lies in the run state of the companion file and does not travel along when the file is copied. Arming is done in three places, all of which appear only with `trigger: schedule` and `trigger: event`:

- **"Workflow runs" page**: the checkbox in the column **Armed**,
- **above the block**: the button "Armed" next to "Run", pressed "✓ Armed",
- **area panel**: in the context menu of the workflow file, "Arm" or "Disarm".

Arming checks the workflow as before running. If there is a finding, arming is turned down, and the status bar shows "Not armed:" with reason and line; otherwise it reports "Workflow ‹Name› armed, next run" with the time. Disarming is possible at any time, even with a finding.

**Changed definition:** if, after arming, the `workflow` block, one of the lines `trigger`, `schedule`, `missed` and `event` or a script block run by a script step changes, even unsaved in the editor, the workflow counts as "not armed: definition changed" and no longer runs by itself until it is armed again. Changing name and description has no effect. This way, changed content that nobody has approved never runs without anyone watching.

### The status bar element "Workflows"

While at least one workflow of the area is armed, the element **Workflows** sits in the right part of the status bar. It shows the latest run on schedule or on an event with result sign, name and time, such as "✓ Daily note 08:00"; a run from an earlier day also carries day and month. The signs are `✓` for completed, `✗` for aborted, `■` for stopped and `–` for cancelled input; an abort appears in the colour of the error notice. Without such a run so far, it reads "Workflows". The tooltip gives date, time and result, a click opens the **Workflow runs** page. In a narrow status bar the element collapses together with the other elements.

## Events

A workflow with `trigger: event` and an `event` line runs by itself when its **event** occurs in the area, once it is armed. This gives, for example, a **folder rule**: every note that arrives in the folder "Inbox" gets a tag, whether it was created in the app, dropped in with the file manager or brought by a synchronisation.

````markdown
---
workflow: true
name: Tag the inbox
trigger: event
event: file-created in "Inbox" matching "*.md"
---

```workflow
add-tag "{{file}}" "inbox"
notify "New in the inbox: {{file}}"
```
````

### The event line

The line has the form `event: <event> [in "<folder or file>"] [matching "<pattern>"]`:

| Event | occurs when … | `{{file}}` is … | Example |
| --- | --- | --- | --- |
| `file-created` | a file is created in the area, also from outside | the new file | `event: file-created in "Inbox"` |
| `file-changed` | a file is changed, also from outside; saving in the app included | the changed file | `event: file-changed in "Projects" matching "*.md"` |
| `file-moved` | a file is renamed or moved in the app | the new path; the previous one is `{{from}}` | `event: file-moved in "Archive"` |
| `task-done` | a task is set to done | the file of the task; its text is `{{task}}` | `event: task-done in "Weekly plan.md"` |
| `area-opened` | the area is opened and read in | (no file) | `event: area-opened` |
| `reminder-due` | a reminder of the area becomes due | the file of the reminder | `event: reminder-due` |

- **`in`** narrows down to a folder including its subfolders or to a single file, relative to the area root; a folder `Inbox` never matches a folder whose name merely starts with that name, such as `Inbox tray`. **`matching`** narrows down to a pattern of the file name, with `*` and `?`, without a folder. Both are optional; `in` comes before `matching`, the values stand in straight quotation marks, and upper and lower case do not matter. With `file-moved`, the new location applies.
- With `area-opened` and `reminder-due`, `in` and `matching` are not allowed.
- **Exactly one `event` line per file.** Whoever wants to respond to several events writes one small workflow per event that calls a shared one with `workflow "Name"`.
- **Moving:** moving a file in the file manager shows up as `file-created` at the new location; only the app knows `file-moved`, because only it knows where a file came from.
- **Task done** means: a task line changes to a status of the kind "done", whether by a click on the checkbox, in the [task query](tasks.md), by a typed `x` or by a change from outside. A click or a typed `x` triggers shortly afterwards, even before saving; saving afterwards does not trigger a second time. A cancelled task is not done. `{{task}}` is the text of the task without checkbox, dates and priority.

### What a run on an event may do

- A run on an event runs **without anyone watching**, like a run on schedule: input and choice placeholders, `confirm`, `delete`, `db-delete` and `db-open` are the finding "Manual only". **Nothing is ever deleted on events.**
- `{{file}}`, `{{from}}` and `{{task}}` carry the values of the event (table above). The check reports a placeholder the event does not provide: `{{file}}` with `area-opened`, `{{from}}` except with `file-moved`, `{{task}}` except with `task-done`.

### When events take effect

**Events take effect while the app and the area are open in a window, and they are not caught up.** What happened while the area was closed triggers nothing when it is opened; whoever wants to tidy up on opening writes a workflow with `area-opened` and `for-each`.

- **Debouncing:** messages about the same file within **2 seconds** make one event; a save that produces several messages thus starts a workflow only once. A file that is written continuously triggers after 10 seconds at the latest.
- **What never triggers:** companion files (`.mdd`, `.mddl`), the lock folder, and files and folders whose name starts with a dot.
- **Order:** if an event matches several armed workflows, each runs once, one after the other in the order of their paths. Per area, one run on an event follows the other, in the order of the events and in exactly one window; if a workflow is running there, the event waits. When the area is closed, waiting events lapse.
- `area-opened` occurs once per opening, also for an area the app reopens at start-up. `reminder-due` occurs when the reminder becomes due at its time; reminders handed over late when the area is opened trigger nothing.

### No chains

**A workflow responds to what you or other programs do, never to what a workflow does.** What a run creates, changes, moves or ticks off, including a record it writes to the database, triggers no event; a workflow that creates a file in "Inbox" itself on a new file in "Inbox" therefore does not run in circles. Whoever wants a sequence calls the second workflow explicitly with `workflow "Name"`. If a step writes into an open, unsaved document, only your saving is a change of the file and triggers `file-changed`; a task that such a step ticks off in the document triggers `task-done`.

**Emergency brake:** if the same workflow runs on events more than **20 times in 5 minutes**, for example because another program responds to its changes, the 21st run no longer starts. The workflow is disarmed, waiting events for it lapse, and the status bar reports "Workflow ‹Name› disarmed: more than 20 runs triggered by events in 5 minutes", with no window in the foreground also as a notification of the operating system. The **Workflow runs** page shows "not armed: emergency brake" below the checkbox and the reason in the column **Result**. After arming it again, the brake counts from the start.

### Arming and display

A workflow with `trigger: event` is armed in the same three places as one on schedule (section "Arming"); the `event` line is part of the definition. After arming, the status bar reports, for example, "Workflow ‹Name› armed, runs on new file in ‹Inbox›". On the **Workflow runs** page, the column **Next run** shows the event in words, such as "on new file in ‹Inbox›", and the column **Last run** the origin, such as "event: new file ‹Inbox/Scan.md›". `notify` and an abort also go out as a notification of the operating system, as with the schedule, and the status bar element **Workflows** also shows the latest run on an event.

## Workflows folder and menu

As with templates, there is a **workflows folder**, set on two levels under "File → Settings…":

- **App-wide** in the section **Extensions (internal) → Workflows**.
- **Per area** in the section **Current area → Workflows** with the switch "Use area configuration" and the button "Browse…". The folder is saved relative to the area root in the area file and **replaces** the app-wide one completely.

The app-wide workflows folder travels with the setup file, as the data kind "Workflows folder" of the page [Exporting and importing settings](setup-exchange.md), and takes effect immediately after importing. The folder per area lies in the area file and travels with the area.

The submenu **File → Workflows** sits directly after the submenu **Area**. It shows the files of the folder that carry the marker, alphabetically by name on each level; subfolders appear as submenus, files without the marker are left out. After the own ones follow, each behind a separator, the workflows of linked areas with consent (section below). After a further separator follow:

- **Show workflow runs** — opens the **Workflow runs** page.
- **New Workflow…** — asks for the name, creates a file in the workflows folder with front matter, a description line and an empty `workflow` block with two comment lines, and opens it. Without a folder set, it first asks for the folder and keeps it, in the settings of the area when an area is open. It never overwrites an existing file. The entry is also in the command palette.
- **Set Workflows Folder…** — opens the settings at the section **Workflows**.

Without a folder set, the submenu shows "No workflows folder set", for an empty folder "No workflows in the workflows folder", for one that cannot be reached "Workflows folder not found". The submenu and the commands follow every change in the folder.

## Workflows of linked areas

Like the templates, the workflows of a [linked area](linking.md) can be offered alongside your own. For this, every link under **Settings → Current area → Area links** carries the checkbox **Workflows** next to "Templates"; it is off at first and independent of the one for templates. If the extension "Workflows" is switched off, the checkbox is hidden; the saved choice is kept and applies again as soon as the extension is switched on.

- **Where they appear:** the workflows from the workflows folder that the linked area has set for itself appear in the submenu **File → Workflows** after your own, in the command palette and on the **Workflow runs** page, each as "Name (@prefix)" with the prefix of the link. New workflows of the source appear without a restart.
- **Where they act:** such a workflow runs in your **own** area. All paths apply in your own area root; from the linked area only the workflow file itself is read, including its sections for `from-section`. A call `workflow "Name"` looks in your own area.
- **By hand only:** a workflow of a linked area cannot be armed. The app writes no run state into the other area; the page shows "from area ‹prefix›" in its place, and the status bar reports a successful run with "Workflow ‹Name› from area ‹prefix› ran successfully".
- **Without access:** if the linked area, its area file or its workflows folder cannot be read, its workflows are left out without a message. With area links switched off, no workflows of other areas appear.

## Run state and the "Workflow runs" page

After every run, the app records in the **companion file** of the workflow (`.mdd`, section `workflow`) the point in time, the result, if applicable the aborted line, the number of runs, the origin of the run and the journal of the last run, for a workflow on schedule or on an event also the armed state, for the schedule the next time and for a run on an event the triggering event with its file; the text of the workflow file stays untouched. The run state travels along when the file is renamed or moved, not when it is copied.

The **Workflow runs** page opens through "View → Show workflow runs", through "File → Workflows → Show workflow runs", through the command palette and with a click on the status bar element **Workflows**. It lists **all workflows of the area**, also those outside the workflows folder, followed by the workflows of linked areas with consent, with these columns and a "Run" button per row:

| Column | Content |
| --- | --- |
| **Workflow**, **Location** | name with the description as a tooltip, folder of the file |
| **Armed** | checkbox for arming, only with `trigger: schedule` and `trigger: event`; with a changed definition also "not armed: definition changed", after the emergency brake intervened "not armed: emergency brake" |
| **Next run** | time of the next run on schedule, for a workflow with an event the event in words, in both cases while the workflow is armed |
| **Last run** | point in time of the last run, for a caught-up one with "(caught up)", for a run on an event with event and file, below it if applicable "skipped:" with the time; plus the button "Journal (N)" |
| **Result** | result of the last run, table below |
| **Runs** | number of runs |

A workflow that has never run is listed as "never run".

| Result | Meaning |
| --- | --- |
| completed | all steps have run |
| aborted at line N: reason | a finding or a failure ended the run |
| stopped at line N | the command `stop` or a "No" for `confirm` ended the run |
| Input canceled, no step carried out | a dialog or the confirmation of the targets to delete was cancelled |

After a run in this window, the page shows the same reason as the status bar. The companion file keeps only the line and the kind of reason; after a restart and for a run from another window, single details such as a file name therefore appear as "…". The page updates after every run and every arming; the "Refresh" button reads it again.

### What a run has done

The button "Journal (N)" unfolds the **journal** of the last run below the row: every file and folder it has created, changed, moved, copied or deleted, as "Line N: command – path", the path relative to the area root; a database step appears as "Line N: command – table, record, operation" (section "Database commands"). If the run touched nothing, it reads "No file touched"; with very many touched files the journal is truncated and says so.

There is no undo of a whole run. Undoing is done selectively, with the means that exist anyway: content changes through the [document history](history.md) of the file touched, deleted items from the trash, created, moved and copied items in the area panel.

## Support in the editor

- **Highlighting:** in the command lines, the keyword is bold, text in quotes coloured and placeholders italic, in the editor as in the reading view. The block words of conditions and loops, `else` and `end` are additionally underlined with dots in the editor.
- **Check display:** the live view, the rendered view and the split view show the result of the check above the block: green "ready" or red "Line N: reason", with "(+N more)" for several findings. The notices about several blocks and about a trigger not yet supported appear there too, as do the findings of the schedule with their line in the front matter. A **notice**, for instance about a target that is a table file or a card, follows the findings as "Note on line N: …"; without a finding the display stays green with "ready; Note on line N: …". A notice prevents neither the start nor arming. The display follows the text shortly after every change and shows the same finding the start reports. If the database is not ready yet when the file is opened, the display is recalculated as soon as it is ready, without any change in the document. In printing, in an export and for an embedded file the header line does not appear.
- **"Armed" button:** with `trigger: schedule` and `trigger: event`, the header line carries the button for arming next to "Run" (section "Schedule and arming").

Highlighting and display do not change the text of the file.

## Limits

- **Only in the area:** no command reads or writes outside the root of the area in which the workflow was started, not even through a placeholder; this also applies to a workflow from a linked area.
- **No network, no external programs.** Files are deleted only by `delete`, records only by `db-delete`, both only for a start by hand and after a confirmation; files go to the trash.
- **No run without an open area:** a workflow on schedule runs only while the app and its area are open; it catches up on missed times according to the rules of `missed`. Events likewise take effect only while the area is open and are not caught up.
- **No chains:** a workflow responds to what you or other programs do, never to what a workflow does. Whoever wants a sequence calls the next workflow with `workflow "Name"`; against a loop through other programs, the emergency brake stops a workflow after more than 20 runs on events in 5 minutes (section "Events").
- **Limits of blocks:** at most three levels of nesting, no loop inside a loop and at most 500 files or records per loop.
- **Database:** a workflow writes to the database with your permissions; on a schedule and on events it creates and changes, but never deletes. If a workflow aborts, the records it has already written remain. What a workflow writes to the database triggers no event. It changes records and the fields of a card only with the database commands, and the structure of a table and the fact sheet not at all (section "Text commands and files of the database").
- **No undo of a run:** steps carried out stay carried out; the journal shows what the last run has touched, and undoing is done selectively.
- **Macros** stay as they are and can be called as a step; a macro is a sequence of commands in the settings, a workflow a procedure as a document. **[Script blocks](scripts.md)** remain read-only, also as a script step; a workflow is not a general scripting language but a fixed catalogue of commands.

## Later stages

One further stage is planned, with scope and timing not yet fixed: commands for exchanging table data of the [database](database.md), `db-export` and `db-import`. The check already knows these two keywords and reports them as "only available in a later stage", so that such a file does not run in part.
