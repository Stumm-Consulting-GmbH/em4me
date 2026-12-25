# Inline constructs

Markup within a line, beyond bold/italic. Syntax as a code block, the result below.

## Highlight

```markdown
Emphasise the ==important part==; \== stays plain text.
```

Emphasise the ==important part==; \== stays plain text.

## Subscript and superscript

Subscript with `~…~`, superscript with `^^…^^` (double caret, because the single `^` is taken by footnotes and block anchors).

```markdown
H~2~O and x^^2^^
```

H~2~O and x^^2^^

## Underline

```markdown
++underlined text++
```

++underlined text++

## Spoiler

Concealed text, revealed on mouse hover or keyboard focus. In pipe table cells escape the pipes as `\|`, otherwise the cell separation cuts the spoiler apart.

```markdown
The answer: ||42||
```

The answer: ||42||

## Critic Markup

Change tracking with five forms: insertion, deletion, substitution, highlight, comment. In the editor, the command «Annotation (Critic Markup)» in the context menu under «Format» wraps the selection in the comment form `{>>…<<}`; it is available only while the «Critic Markup» extension is switched on.

```markdown
{++inserted++} {--deleted--} {~~old~>new~~} {==highlighted==} {>>comment<<}
```

{++inserted++} {--deleted--} {~~old~>new~~} {==highlighted==} {>>comment<<}

## Comments

Text between `%%` markers is a private comment: it stays in the source but appears in no rendered view and no export. Comments work within a line and across several lines; an opening `%%` without a closing one takes effect until the end of the document. In code blocks, fenced or indented, and in inline code `%%` remains ordinary text; `\%%` yields a literal `%%` in running text (each marker is escaped individually). In a Perspective Datatable a comment takes effect within one cell and ends at its boundary at the latest; a number with a comment stays a number, and filtering and sorting work with the visible text. If a comment stands outside a cell there, for example on a line of its own in the block or at the end of the `columns:` line, the table is displayed normally but can only be edited in the source; a click in a cell names the reason in the status bar ([Perspective Datatable](datatable.md), section «Editing in the grid»). On the cards of the canvas view a comment stays hidden as well. The views beside the document do not show it either: the table of contents with its outline numbers, the outgoing links, the mind map view, the column titles of a Kanban board and the footnote hint in Live mode. A heading inside a comment does not appear in the table of contents and does not count in the numbering. A `%%` without a closing marker in the title of a Kanban column hides only the rest of that title line; the following columns and cards stay visible. Comments also stay private in blocks with their own syntax, such as a Perspective Table, query block, chart block, dashboard block or Mermaid diagram; there a comment ends at the end of the block at the latest, and in a table cell at the end of the cell. In a Mermaid diagram, the directive `%%{…}%%` and lines that begin with `%%` and contain no further `%%` remain as Mermaid's own comments; so do not start a private comment at the beginning of a line there. The `workflow` block is the exception: a `%%` comment stays visible there in the view and in exports, because Run executes the block exactly as it is written in the file, and the view is meant to show exactly that. The frontmatter at the start of the file is an exception as well: there `%%` is not a marker but ordinary text of a value; it stays visible in the frontmatter line and in the Properties sidebar, and «Search in the area» finds it. The same applies to the fields of a card in the [database](database.md), because they stand in the frontmatter. Private notes therefore belong in the text below the frontmatter. Search and evaluations skip a comment as well, «Search in the area» included; «Replace in area» changes only the text the search has shown, and a comment inside a match stays in place: tags, links, headings and tasks inside it do not count, a reminder inside it does not fire, and task queries, backlinks and notifications do not show its text. Everything in this section holds in every working mode, even with the «Comments» extension switched off: a comment then stays hidden as well and does not count. The extension only switches the aids in the editor, namely the subtle colouring of comment areas (source and live view) and the linter hint on an unpaired marker. The visible Critic Markup comment `{>>…<<}` from the section above is independent of this: it serves review and is rendered, while the `%%` comment stays private.

In the editor, the command «Comment» in the context menu under «Format» wraps the selection in a pair of markers, in every working mode; calling it again removes the comment, and so does «Clear formatting» if exactly this comment or its entire content is selected. In code, in the frontmatter and at a place that already lies inside a comment, the command inserts nothing.

```markdown
Visible text %%private comment%% and on with the sentence.

%%
Multi-line comment: everything up to the
closing marker stays private.
%%
```

This line demonstrates the behaviour live; between "here" and "there" sits a comment: here %%invisible to readers%% there.

## Bracketed spans and heading attributes

Inline spans with attributes: `[text]{.class #id}`; only `id` and `class` are allowed. Headings get a custom anchor ID with `{#my-id}`, which wins over the automatic anchor (useful for stable links when titles change, see [Linking](linking.md)).

```markdown
A [marked section]{#span-demo} in running text.

### Heading with a fixed ID {#fixed-id}
```

A [marked section]{#span-demo} in running text.

### Heading with a fixed ID {#fixed-id}

## Abbreviations

Definition line `*[abbr]: long text`; every occurrence of the abbreviation gets a dotted underline with the long text as tooltip (hover over the abbreviation).

```markdown
*[HTML]: Hyper Text Markup Language

The app produces HTML when rendering.
```

*[HTML]: Hyper Text Markup Language

The app produces HTML when rendering.

## Inline calculations

Calculation expressions between `{=` and `=}` anywhere in running text: the rendered view, the live mode and the exports show the **result**, the source keeps the expression; the raw expression appears as tooltip (hover over the result). In live mode the cursor line shows the raw expression for editing; clicking the result places the cursor inside it. Calculation uses the expression language of the [Perspective Query](frontmatter-query.md): numbers, parentheses, strings, date and duration values as well as the function catalogue. Field accesses (e.g. `file.name`) are not available in inline calculations.

```markdown
Sum {= 2+3*4 =}, Date {= date(2026-01-01) + dur(30d) =}, Text {= upper('abc') =}
```

Sum {= 2+3*4 =}, Date {= date(2026-01-01) + dur(30d) =}, Text {= upper('abc') =}

Rules and specifics:

- **Operators**: `+`, `-`, `*`, `/` with the usual precedence and parentheses; comparisons `=`, `!=`, `<`, `<=`, `>`, `>=` as well as `AND`, `OR`, `NOT` yield `true`/`false`. Between numbers the minus needs a space (`4 - 1`, not `4-1` — the latter is read by the expression language as a field name).
- **Date and duration**: `date(...)` and `dur(...)` as in the query language; date ± duration yields a date, date − date a duration.
- **Functions**: the function catalogue of the query language (`number`, `string`, `lower`, `upper`, `length`, `startswith`, `endswith`, `contains`, `icontains`, `default`, `choice`, `dateformat`, `days`, `numberformat`, `currencyformat`, `sum`, `min`, `max`, `average`, `count`, `bold`) together with the basic mathematical functions `exp`, `ln`, `log10`, `pow`, `sqrt`, `round`, `abs`, `floor`, `ceil` and `mod` and the constants `pi()`, `e()`, `phi()` and `sqrt2()`, which calculate in every working mode, such as {= round(pi() * 2, 2) =}. `bold` shows the value here without highlighting. Functions that need a file reference, such as `infolder`, have no effect here: there is no document for them to refer to. The formulas of the [formula library](formula-library.md), such as `humidity.dewpoint(20, 50)`, calculate here as well, as long as the extension «Formula library» is switched on.
- **Error**: An expression that cannot be evaluated shows a subtle ⚠︎ with the error notice in the tooltip; the source stays unchanged. For a formula of the formula library, the tooltip names the message of the formula, such as the valid range of an argument, and «Formula library switched off» when the extension is switched off.
- **Escape**: `\{=` yields a literal `{=` in running text.

```markdown
Comparison {= 10/4 >= 2 =}, Condition {= choice(1 = 2, 'yes', 'no') =}, Error {= 2+ =}
```

Comparison {= 10/4 >= 2 =}, Condition {= choice(1 = 2, 'yes', 'no') =}, Error {= 2+ =}
