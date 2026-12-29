# Splitting large documents

Very large documents are split into several files when saving and joined back into a single document when opening. In the tab you work as usual: you see one continuous text, undo runs across the boundaries, and search finds the document as a whole.

The reason is usability. A document that grows beyond a certain size makes switching to edit mode sluggish. Splitting keeps the individual file manageable without imposing a size limit on you.

## When splitting happens

Splitting happens when **saving**, once the document exceeds about one megabyte. Viewing and reading are never affected.

The first split of a document is announced. You can decline it: the file then stays undivided, and the tab is set to read only until you open it again. Once the parts exist, further ones are added silently.

If automatic saving runs in the background, nothing is split unasked. The tab simply stays modified until you save manually once and answer the question.

A **workflow** keeps writing an ordinary document that reaches the size for splitting for the first time unsplit, without a question; it is split at the next manual save with the usual announcement (page [Workflows](workflows.md), section "Text commands and files of the database").

**For database tables all of this works slightly differently.** A table file of the [database](database.md) is technical storage and not your text: it is split from roughly 0.7 MB on, the cut lies between two records instead of before a heading, and nothing is announced — the file was never something you work in by hand. Everything else on this page applies to it unchanged, with one exception: a search across the area takes in a table file without its records, no matter which part they sit in. In addition, a file that is merely named like a part blocks changes to a split table until this is resolved (page [Database](database.md), section "Splitting large data sets").

## Where the cut is made

Cuts are only made before a **heading of the top two levels**, that is, before a line starting with one or two hashes:

```markdown
# First chapter

Text …

## A section
```

This means no construct ever spans a boundary: no code block, table, list or callout is torn apart. Headings inside a code block or a quote do not count as a cut point.

**If no such heading exists, nothing is split.** A very large document without headings stays a single file; the status bar tells you once why. The price is deliberate: cutting at an arbitrary place would land in the middle of text that belongs together.

## What the parts are called

The first file keeps the document name unchanged. The following parts carry the same name with an addition:

```text
Travel report.md
Travel report•part-00002.md
Travel report•part-00003.md
```

The separator is the **bullet** `•`. It is deliberately different from the one used by [subpages](subpages.md), which use the division slash `∕`: a part is not a subpage, and the two should be distinguishable at a glance.

If the folder already holds a file whose name matches a part but which does not belong to this document, the **first split** never replaces it. The document then stays undivided in its file, and the status bar tells you once why. A workflow likewise writes the document undivided in this case, without a notice. Once you rename or move the other file, the next save splits as usual. If the document is already split and such a file occupies the name of its next part, saving is rejected. The message names the file, nothing is written, and your text stays in the tab.

Every part file is an ordinary Markdown file and readable on its own. Its head carries a technical line recording where it belongs and which position it holds:

```yaml
doc-part: v1|2|Travel report
```

This line is the binding statement about what belongs together — not the file name. Move a part file to another folder and the document will no longer find it.

## What you see of it in the program

Little, and that is the intention:

- **Tab and editor** show one continuous document.
- **The area file list** shows only the document, not its parts.
- **Search** reports a hit from a later part as a hit of the document; the jump opens it at that spot.
- **Renaming, moving and deleting** take all parts along, also when moving a chapter file in a book and in a workflow. If the target already holds a file with the name of the document or of one of its parts, the action is rejected, and no file moves. The message names the file that occupies the name. This can be a leftover part of a split document deleted earlier; renaming or moving that file, or deleting it if it is no longer needed, resolves this. A file next to the document that is merely named like one of its parts also stops renaming and moving, even if the document is not split: the message names it, and no file moves. If a part is left behind when deleting, the message names it.
- **Queries** with `LIST` or `TABLE` and the data snapshot of the script blocks list the document in one row, with the tags and links of all parts; size and modification time apply to the whole document.
- **The Backlinks** name a link from a later part under the name of the document. A click on it, or on the text of a task in a query, opens the document at that spot, without a second tab.
- **The head of the first file** carries the assignment line. It is the visible trace of the split and also appears in the properties.

In your operating system's file manager you still see the parts — they are real files in your folder.

## When a part is missing

If a part is missing when opening, because it was deleted, moved or not yet synchronised, the document opens **read only** and names the missing position. Saving is blocked while the gap exists: writing from the incomplete text would lose the missing part for good.

First recover the missing file, from the recycle bin or from a backup, and put it back into the folder of the document. The next time you open it, the document is complete and writable, without you having to reset anything.

Only if the file is lost for good does an empty replacement file help. Before that, copy all files of the document as a backup, including the `.mdd` companion file. Then create a text file with the name of the missing part that contains only the frontmatter with the assignment line. For the second part of `Travel report.md` it is called `Travel report•part-00002.md` and has this content:

```yaml
---
doc-part: v1|2|Travel report
---
```

For another part, its number takes the place of the `2`: in the file name always with five digits, so `part-00012` for the twelfth part, and in the line as a plain number, so `12`. The next time you open it, the document is writable again; only the text of the lost part is missing from it. Leave the companion file where it is: it also holds the history, the note and the block properties of the document.

If the folder holds a file that is named like a part but carries no matching assignment line, the application leaves it out and names it when opening. If it is the last file, the document stays editable; if a part in the middle is missing as a result, it opens read only. If the file does not belong to the document, rename or move it; if it does, restore the assignment line in its head; the message gives the exact line.

If a part was **changed** outside the application, saving reports a conflict and overwrites nothing.

## Save As and standalone copies

**Save As…** turns a split document into a standalone file: it carries the whole text, but no assignment line, and so no longer belongs to the original. Whatever you then change and save in it leaves all files of the original unchanged. If you choose the document's own file as the target, the command acts like **Save**. If the target belongs to another split document, the application does not replace it; a message says so, and the save dialog appears again.

If a part was already missing when opening, **Save As…** writes nothing and names the missing part. If a part only disappears after the document was opened completely, the text in the tab is still whole: **Save As…** to another location then secures it as a standalone document, even if saving was rejected before.

Likewise standalone and with the whole text come the export as portable Markdown, a new file from a template that is itself split, and a split document that is stored as an attachment. If a part is missing in these cases, no file is created.

## Rejoining the parts

The menu item **File → More file functions → Rejoin parts…** turns the parts back into a single file and deletes the part files. This only happens on that request, never on its own.

If the rejoined document is larger than the threshold, the command warns beforehand: the next save would split it again immediately. No content is lost, but the command would have no lasting effect.

If a part is missing, the command refuses to run — it would delete the remaining parts and make the loss permanent.
