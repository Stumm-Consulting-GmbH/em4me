# Database

A Markdown file can declare that it is a **database table** and name the fields this table has. The definition sits in the frontmatter of the same file that also carries the records; the table is thereby complete in one file and survives every file operation, including renaming and moving outside the application.

Distinction: the [Perspective Datatable](datatable.md) is a typed table **inside a document** for small, calculable data sets, whereas the database table is a named table **with its own file** whose records are referenced from other files.

The definition format is the same as with the [Property Profiles](property-profiles.md): the same settings per field, the same lenient line on errors. A table definition is nevertheless **not** a property profile, and a table file does not appear in the profile list of the settings.

## The table file

The container `db-table` in the frontmatter marks the file as a table and carries one entry per column under `fields`:

```yaml
---
db-table:
  fields:
    - name: title
      type: string
      label: Title
      required: true
      options:
        maxLength: 120
    - name: pages
      type: number
      options:
        decimals: 0
    - name: status
      type: string
      values: [available, on loan, missing]
      default: available
    - name: author
      type: record
      options:
        table: Authors
  key: title
  display: title
  lastId: 42
---
```

The mere **presence** of the key makes the file a table, regardless of whether its content is usable. A table with a typo in its definition therefore does not quietly disappear from the database, but stays a table that reports an error.

## Settings per column

| Setting | Meaning |
| --- | --- |
| `name` | **Required.** The technical name of the column. It stays language-neutral because it appears in references and in the order of the records |
| `type` | one of the eight column types below; without it `string` applies |
| `label` | the label for the display, as text or as a mapping from language to text |
| `required` | `true` if the column demands a value |
| `values` | fixed value range as a list |
| `default` | default value of the column |
| `options` | type-specific settings, see below |

The name is the **only required setting**; every other setting can be omitted individually.

## Column types

| Type | Meaning |
| --- | --- |
| `string` | text, the default type |
| `multiline` | multi-line text |
| `number` | number |
| `boolean` | true/false |
| `date` | date |
| `time` | time of day |
| `link` | reference to a **file** |
| `record` | reference to a **record** of another table |

The record reference is the type through which two tables enter into a relationship: a `link` points to a file, but a record is not a file, it is a row in a table.

**An interim state applies to both reference types.** The display shows the value of a column of type `link` or `record` as text and does not resolve the reference; it is not clickable there. The resolution comes with a later stage. Untouched by this is the reference to a single record, which is written in running text and has a section of its own further down.

**Three things are excluded in a table column**, and the message names the reason in each case instead of only the fact:

- **computed fields** (`formula`, `lookup`) — a table carries no computed columns; calculating happens in queries over the data.
- **structured values** (`object`, `objectlist`) — what an object expresses in a cell is otherwise expressed by a dependent table through a relationship.
- **multi-valued columns** (`multistring` as type, `multiple: true` on another type) — a multiple column is a relationship disguised as a column.

As settings of a **document field** all three stay permitted unchanged; they are excluded in a table column alone.

## Type-specific settings

The sub-object `options` carries the settings that apply to one specific type only. They are the same as with the [Property Profiles](property-profiles.md), extended by one setting that exists on a column only:

| Type | Setting | Meaning |
| --- | --- | --- |
| `string` | `maxLength` | maximum length in characters. A longer value is reported and **not truncated** |
| `number` | `decimals` | expected decimal places, zero to ten. A value with more places is reported and **not rounded** |
| `record` | `table` | name of the table the record reference points to |

Maximum length and decimal places belong to the shared pool of settings and therefore apply in the same way to ordinary document properties. Both are a **hint at the field** and never change the stored value.

## Relationships between tables

A column of type `record` is a **reference column**. Its setting `table` names the target table by the name of its file without the extension, regardless of upper and lower case, and every cell of the column points to a record of that table:

```yaml
- name: author
  type: record
  options:
    table: Authors
```

A cell may hold one of two things:

- the **identifier** of the target, also in its short form: `r-00007` and `r-7` point to the same record;
- the **value of the business key** of the target, if that key consists of a single field, for instance `Umberto Eco`. It is compared character by character, like the key itself.

A text in the form of an identifier is always read as an identifier. The notation `[[Authors#^r-00007]]` of a reference in running text does not belong in the cell; there it counts as an ordinary key value. An empty cell is not a reference and is not checked; whether it must be filled is decided by `required`.

**When the application saves, every reference is checked and written as an identifier.** The target table has to exist in the area, and the cell content has to hit exactly one record that exists after the change; a record created in the same change counts, one deleted in it does not. If it hits none or several, the change is rejected. Resolving via the key value only works if the target table has a single-part business key; with a multi-part key the identifier is the only way. Whatever has been resolved, the application writes into the cell as the padded identifier, whether the key value or the short form stood there; if the key value of the target changes later, the reference stays valid. A record may also refer to itself.

**A record that is still referred to cannot be deleted.** This applies to every reference column of the area that points to its table, including one in the same table, and to references via the identifier as well as via the value of a single-part key. The message names the referring table, its reference columns, the number of referring records and the first of them. The application deletes nothing along with it and empties no reference. Anyone who wants to delete a header together with its line items deletes both in **one** change; likewise, a reference no longer counts if the same change sets it to another target or to empty. A reference in running text, such as `[[Authors#^r-00007]]`, does not protect, by contrast: it may break like a link to a deleted file.

Both checks need the overview of the tables of the area. If the tables have not been fully read yet, the application rejects a change that sets a reference or deletes a record, and the message asks you to try again in a moment.

Relationships are evaluated with a record query: a path such as `author.name` reads the field of the referenced record, a condition on the reference field finds the opposite direction, and `ancestors(…)` and `descendants(…)` follow references across any number of levels. How many records point at a record is counted by a grouped query such as `TABLE RECORDS count() FROM "Loans" GROUP BY book`. The [Perspective Query](frontmatter-query.md) page describes both in the sections «Record level» and «Grouping and aggregation».

## Labels in several languages

The label sits at the key `label`, either as plain text or as a mapping from language to text:

```yaml
- name: title
  label:
    de: Titel
    en: Title
    fr: Titre
```

The field **name** stays untouched by this: were it translatable, a database passed on to someone else would fall apart at the first change of language. If a mapping is faulty in itself, the whole label is dropped and the display falls back to the technical name instead of showing some languages and letting others quietly disappear.

## Record identifier, business key and display form

Every record carries an **internal identifier** of the form `r-00042`: the marker `r-` for record and a number with at least five digits. The width is a minimum width and not a limit; `r-99999` is followed by `r-100000`. Both spellings are read, `r-42` and `r-00042` denote the same record.

A reference to a record names the table and the identifier, written like a block anchor: `[[Personen#^r-00042]]`. What such a reference does and when it holds is described further down in the section on findability.

Three settings of the definition belong to this:

| Setting | Meaning |
| --- | --- |
| `lastId` | high-water mark: the highest number ever issued by the table. The next identifier lies above it and above the highest identifier among the existing records, so that the number of a deleted record is never issued a second time and no identifier is issued twice even without a high-water mark or with one that is too low |
| `key` | the business key: a field name or a list of field names. Optional, because a transaction or measurement table has no meaningful human-readable key |
| `display` | the field a record is designated by. Without it a single-part business key applies, without either the internal identifier |

If the business key names a field the definition does not know, the **whole** key is dropped: half a key would be a false promise of uniqueness.

**When the application saves, the business key stays unique.** The application checks it against all records of the table, including those in its follow-up files, and rejects a change after which two records would carry the same key; nothing is written then. The message distinguishes three situations:

- The same key appears **twice in the same change**.
- The key is **already assigned to a record**. The message names that record with its identifier and display form.
- The key is **already assigned more than once in the existing records**. Then the existing records have to be cleaned up first; the message names the records that carry it.

A multi-part key only counts as a duplicate if all of its parts match. If a part is empty, the key is not checked; whether the field must be filled is decided by the setting `required`. The comparison is character by character: `Müller` and `MÜLLER` are two different keys, and a leading space counts. A change that leaves the key of a record unchanged does not check it; a record from an existing duplicate thus stays changeable in its other fields. Deleting and re-creating the same key in one change is allowed, and so is swapping the keys of two records.

## The records in the file

The records live in the body of the same file, inside a block of their own:

````markdown
```perspective-records
|- id="r-00001"
| The Name of the Rose
| 640
| available
|- id="r-00002"
| Foucault's Pendulum
| 880
| on loan
```
````

The rules are kept short, because the file is technical storage:

- A line starting with `|-` in **column 0** opens a record. Its internal identifier follows.
- A line starting with `| ` in column 0 opens a cell. Every further line belongs to the current cell, so a value may span several lines.
- There is **no header row**. The cells stand for the fields of the definition, in order; that order is the contract. Adding, reordering and deleting a field therefore carry the cells along through the section «Fields» of the overview (section «Changing fields later»).
- Only column 0 counts. An indented line is always content, even if it looks like a marker.
- If a line is to begin with `|` or `!` itself, it is preceded by a backslash: `\| this is how a value starts with a bar`.
- A value may carry a private comment between `%%` markers (page [Inline constructs](inline.md), section «Comments»). Forms, queries and dashboards show and evaluate the value without it: a number with a comment stays a number, and a required field holding only a comment counts as empty. In the file the comment stays in place.

**No character is ever lost.** If a record has too few cells, the remaining fields stay empty; if it has too many, the surplus ones are left untouched. Both are reported, but nothing is silently written away — that is the one mistake a data store must not make.

A workflow does not change these lines with its text commands, only with the database commands; it does not change the structure of the table at all (page [Workflows](workflows.md), section «Text commands and files of the database»).

Instead of in this block, a table can also keep each of its records in a document of its own, with the fields in the frontmatter and free text below. The section «Card form» describes this second form and when it fits.

## Validation rules

A validation rule determines which values a table accepts. It stands in the definition, in one of two places depending on its reach:

- **`check` at the entry of a column** checks the one value of that column.
- **`checks` at the top level of the container** is a list of conditions over several fields of a record.

```yaml
db-table:
  fields:
    - name: zip
      check: '/^\d{4}$/'
    - name: quantity
      type: number
      check:
        - value > 0
        - rule: value <= 100
          message: At most 100 pieces per line item.
    - name: start
      type: date
    - name: end
      type: date
  checks:
    - rule: end >= start
      message: The end lies before the start.
```

A rule is a text or an object `{ rule, message }` with a message of its own; at a field a list of both forms is also allowed. The text of a field rule has one of three forms:

- A **regular expression** stands between slashes, optionally followed by flags, for instance `/^\d{4}$/` or `/^[a-z]+$/i`. The flags `g` and `y` are excluded. A slash in the pattern needs no backslash, because the pattern reaches up to the last slash.
- A **single word** is the name of a built-in rule. The application does not know any yet; an unknown name is dropped with a hint.
- **Any other text** is a condition of the query language in which the own value is called `value`, for instance `value > 0 AND value <= 100`. It must not name another field; a condition over several fields belongs under `checks`.

A rule under `checks` is always a condition of the query language. It names the fields by their names, regardless of upper and lower case.

Values are compared as in any query: a number as a number, a date and a time of day chronologically, also against a date of the form `date(2026-01-01)`, a text regardless of upper and lower case.

**One trap is worth knowing.** The query language does not know the words `true`, `false` and `null`; it reads them as field names, and the rule is dropped with a hint. A true/false value is checked with `value` alone or with `NOT value`, under `checks` with the field name alone or with `NOT` in front of it. Whether a field is filled is decided by `required` and not by a validation rule.

**No field rule checks an empty value**, nor a value that does not match its type; that one is already reported by the type check. The exception is the true/false value: its empty cell means «no», and `value` therefore requires a set tick. A rule under `checks`, by contrast, is always checked; a comparison with an empty field is then not satisfied. A rule that cannot be evaluated, for instance because of a division by zero or because a formula of the [formula library](formula-library.md) reports an argument outside its valid range, counts as violated.

**When the application saves, the rules act strictly.** What is checked is the record as it would stand after the change, with all of its fields and not only the changed ones. If it violates a rule, the change is rejected. For a field rule the message names the field, the value and the rule, for a rule under `checks` the record and the rule, and it appends the message text if the rule has one. Deleting checks no rule.

**When reading, they act leniently.** A value that violates a field rule is marked in the display like a value that does not match its type; the cell shows its text unchanged, the record stays visible, and nothing in the file changes. An empty cell of a field with `required` is marked in the same way. In queries, sums and other aggregated values, such a value counts as missing; the record stays in the list of matches. The consistency check names all values that violate a rule. Rules under `checks` have no effect when reading, because they have no single cell that could be marked.

## Conditional editability

The setting `editable` at the top level of the container determines under which condition a record may still be edited, for instance so that a posted invoice stays unchanged:

```yaml
db-table:
  fields:
    - name: status
      values: [open, posted]
  editable:
    rule: status != "posted"
    message: A posted invoice is no longer changed.
```

The condition is an expression of the query language over the field names of the table, as text or as an object `{ rule, message }` with a message of its own. A table has exactly one condition; anyone who needs several combines them in the expression.

When the application saves, the following holds:

- The condition applies to **changing and deleting** a record. **Creating** always stays free.
- It is measured against the **saved** state of the record before the change, not against the new values. Anyone who resets the status in the same change is therefore still blocked.
- If the condition is not satisfied, the change is rejected. The message names the record and the condition and appends the message text.
- A condition that cannot be evaluated blocks.
- An unusable setting is dropped with a hint, and the table stays editable.

Without the setting every record is editable.

**The same setting on a field.** A single field carries `editable` in its own entry and can then be changed only under this condition; the record stays visible and editable in its other fields:

```yaml
db-table:
  fields:
    - name: book
      type: record
      editable: false
    - name: due
      type: date
      editable: NOT returned
    - name: returned
      type: boolean
```

- The condition has the same form as on the table, as text or as an object `{ rule, message }`, and may name any field of the table. `false` locks the field permanently, `true` releases it explicitly; both words apply only on a field, not on the table.
- It applies only to **changing**. When a record is created every field is free, and deleting is not affected. As on the table, it is measured against the saved state before the change.
- If a save changes the value of a locked field, it is rejected; the message names field, record and rule, for the permanent lock the rule «false». An unchanged value in a locked field is not an error. If the record is already locked under the condition of its table, only that message appears.
- While editing in the form and in a row of the list form, a locked field stays read-only, and a tooltip says that it cannot be changed at the moment according to the condition of the definition. Once the condition is satisfied after a save, the field is free the next time you edit.
- An unusable condition is dropped with a hint, and the field stays editable.

Editability and permissions work together and are still two different things: `editable` depends on the record and applies to everyone, permissions depend on the role (section «Permissions»).

## Display of the records

In reading view and in edit mode the block appears as a table with the columns of the definition. Every value is rendered according to the type of its column: numbers right-aligned and with the declared decimals, boolean values as a check mark, multi-line values with their line breaks. If a value does not match its type, the cell shows its original text and is marked in colour instead of being replaced.

From **2000 records** on, the view shows an excerpt and states underneath what it is an excerpt of. That is a window, not a silent truncation: you can see that there is more. The limit was measured, not decreed — up to it the table appears without a noticeable wait.

In the **portable export**, by contrast, the table is complete, without a window. A file you pass on must not withhold anything: the recipient does not have the application and would not see that something is missing.

Records are not edited in this view but in their **form**, which the next section describes; the button at the start of each row opens it. The table file is technical storage — it stays readable by hand and, in an emergency, correctable by hand, but in regular operation you do not work inside it.

## Editing records in the form

Every record has a **form**: a page of its own that shows its fields one below the other in the order of the definition, each with its label. The application generates it from the definition of the table; there is nothing to build. In the form you create records, change them and delete them.

### Opening and creating

An existing record is opened by the button **«Open record»** at the start of its row, in front of the button for the change records, in reading view as well as in Live mode. With the keyboard, the left arrow key leads to it from the change-record button.

From the result of a record query, a click on a record or on a reference opens the form as well (page [Perspective Query](frontmatter-query.md)). It shows the saved state, even if the query displays an unsaved one. In a list form, the click opens the form the list names (section «List form»). A reference to a record in the text of a document (section «Reference to a single record») and a record match of the search across the area (section «Findability: search and links») open the form as well. If the record belongs to a table in card form, these clicks open the document of the card instead of the form; the row of a list form remains the way into the form (section «Card form»).

Three ways create a new record:

- the button **«New record»** below every table, including an empty one,
- the button **«New record»** in the row of every table in the database overview,
- the command **«New record in the active table»** in the command palette. It acts on the table file in the active tab; if none is open there, the status bar says so.

The form opens as a tab of its own whose title names the file and the record. There is one per window: if you open another record, the same tab shows it. If the current editing has not been saved yet, the form first asks whether it should be discarded.

A new record receives its internal identifier as soon as the form opens: it stands in the header, and the high-water mark `lastId` of the table has already been advanced. The fields are empty, and the record only reaches the file with the first save.

### Reading and editing

The form opens **for reading**. The values stand there as text, a boolean value as a check mark, and a required field is marked as such. The header carries the actions **«Edit»**, **«Delete»** and **«Change records»**; the last one opens the change records of the record.

Behind them stands the action **«Show in table document»**. It opens the table file and brings the row of the record into view, even when the record is in a follow-up file: in reading view the display scrolls to its row, provided it is among the 2000 records the view shows; in the Live and Source view the cursor is placed on that row. For a new record the action is missing, because the record is not yet in the file.

**«Edit»** turns every field into an input in the form of its type:

| Type | Input |
| --- | --- |
| `string`, `link`, `record` | single-line text input, for `record` with value help |
| `multiline` | multi-line text input |
| `number`, `date`, `time` | input for a number, a date or a time |
| `boolean` | check box |

A value that does not match its type gets the plain text input instead, so that you can see and correct what stands in the file; a number input would otherwise drop it silently.

In reading mode the form shows a value without its private comment. When editing, the input holds it together with the comment so that the comment is kept; a number, date or time with a comment gets the plain text input for this. The check box keeps the comment when toggled.

**«Save»** writes the change and returns to reading, **«Discard»** returns to the state that was read without writing anything. Only the fields you have changed are written. If you have changed nothing, there is nothing to save, and the status bar says so.

If a record cannot be edited under the condition of its table, **«Edit»** and **«Delete»** are missing, and a sentence in the form names the reason, with the message text of the condition if it has one. If your role does not allow changing, «Edit» is missing and the sentence names the role; if it does not allow deleting, «Delete» is missing (section «Permissions»).

### Reference fields and value help

A field of type `record` shows, when reading, the display form of its target and its identifier, for instance `Umberto Eco (r-00007)`, even when the short form `r-7` stands in the file. If the value does not hit exactly one record of the target table, a hint at the field says so.

When editing, the field offers a **value help**: a list of the records of the target table, each with its display form and identifier. Typing narrows the list, a selection enters the identifier, and the Escape key closes the list. If more than fifty entries match, the list says how many more there are.

You do not have to choose. A short form of the identifier or a value of the single-part business key entered by hand stays in place, and on saving the application writes the padded identifier in its stead, as described in the section «Relationships between tables». If the definition names no target table or it does not exist, the field is read-only.

### Messages and changes by others

If the application rejects a change, nothing is written; the form stays in editing, and your input stays in place. Every message stands where it belongs. If it concerns a field, it stands at that field, the field is marked, and the first affected field receives the focus. A violated rule under `checks` marks all of its fields and stands in the header of the form, as does every message that belongs to no field, for instance that of the deletion protection.

Even when reading, the form marks a value that does not match its type, violates a field rule or is missing as a required value, with a message at the field.

If someone has changed the record since the form read it, for instance by hand in the table file, the application does not save for the time being. The form then shows the block **«The record has been changed in the meantime»** with two ways:

- **«Reload»** discards your editing and shows the state that was found.
- **«Save anyway»** writes your version. A change record of the kind **Changed outside** holds the difference that was found, so that nothing disappears unnoticed.

The second way also checks all rules of the table; no rule can be bypassed with it.

### Deleting

**«Delete»** asks first: **«Delete this record?»** With **«Yes, delete»** the record is deleted, and the form closes; **«No»** leaves everything as it is. A record that a reference column still points to cannot be deleted here either. Which records refer to it, the usage further below shows in advance. A workflow deletes a record with `db-delete`, only for a start by hand and after a confirmation (page [Workflows](workflows.md), section «Database commands»).

### The form as a file

The generated form can be designed. The command **«Save form as file»** in the header of the form writes it as an ordinary document next to the table file, under that file's name with the suffix ` Form`, so for `Customers.md` it is `Customers Form.md`. An existing file of that name is never overwritten. The new file starts with the generated version:

```markdown
---
title: Customers Form
db-form:
  table: Customers
---

# Customers

**Name:** {{field:Name}}

**Quantity:** {{field:Quantity}}
```

The container `db-form` names the table, and for every field a **field placeholder** `{{field:<name>}}` stands in the text. Around the placeholders everything is ordinary Markdown: a heading between two fields or an explanatory sentence appears in the form just as it stands in the file. A backslash in front of the curly braces turns a placeholder into ordinary text.

**Two meanings of `table`.** In the frontmatter of the database, in the container `db-form` as in the setting `options.table` of a reference column, `table` names a database table. In a block of the [Perspective Datatable](datatable.md), on the other hand, the line `table:` gives that datatable itself a name by which charts and links reach it. Only the word is the same: a datatable is not a database table.

The next time it opens, the form shows the text of the file. The header then says which file the form comes from, and the command is no longer offered; the database overview names the file in the column **«Form»**. If the file is deleted, the form shows the generated version again.

**What the file names is shown.** A field the file does not name is not shown by the form, and on saving it stays untouched; a new record fills only the fields that are named. A placeholder that is neither a field nor a value placeholder and a field name the table does not know stay as text and are reported, as described in the section «Faulty settings».

The **value placeholder** `{{value:<expression>}}` shows a value that the form computes from the fields of the record shown, such as `{{value:quantity * price}}` for the amount of an item or `{{value:lent + dur(14 days)}}` for the date fourteen days after the field `lent`. The expression is one of the [query language](frontmatter-query.md), as in a validation rule: it names fields by their name, a date field computes as a date, and the same operators and functions apply. The value appears as in a table query, a number for example as `7.5`, a date as `2026-10-15`, a duration as `10d` and a boolean as `true` or `false`. While editing, the form recomputes it with every input, without saving. The value itself is never saved; it is not a field of the record.

If the expression yields no value for a record, for example because a field is empty, the spot stays empty and is marked; a tooltip says so, and nothing is reported. An invalid expression, for example with a typo, leaves the spot empty as well and is reported with its line in the header of the form; the rest of the form stays usable.

**The value stands in the sentence** when the placeholder stands within a line of text: `Due on {{value:lent + dur(14 days)}}` shows «Due on 2026-10-15» in one line. If the placeholder stands alone on its line, the value gets a line of its own. A field placeholder always stands on a line of its own.

**Conditional sections.** A section between the markers `{{when:<condition>}}` and `{{end}}` appears only if the condition holds. Both markers stand alone on their line; a section therefore spans whole paragraphs, headings, tables, lists and the placeholders in them, never half lines. The condition is an expression of the [query language](frontmatter-query.md) over the fields of the record shown, as in a validation rule: `{{when:onloan}}` shows the section for a book on loan, `{{when:pages > 500}}` for a thick one. Sections may lie inside one another; an inner one appears only if the outer one appears as well. While editing, a section appears and disappears with every input, without saving; when reading, the saved state applies.

```markdown
**On loan:** {{field:onLoan}}

{{when:onloan}}
## Out on loan

**Loan note:** {{field:loanNote}}
{{end}}
```

**The condition affects only the display, never the value.** A field in a hidden section keeps its content and is saved along with the rest; the condition exempts it neither from saving nor from the validation rules. If a rule rejects such a field, the message stands in the header of the form and names the field; the section stays hidden. There is no else branch and there are no loops: an opposite case is written as a second section with the negated condition, such as `{{when:NOT onloan}}`. A backslash in front of the braces turns a marker into ordinary text as well.

**Reference paths.** Value placeholders and conditions also read the fields of the referenced record through a reference field: in a form for loans, `{{value:book.title}}` shows the title of the lent book, and `{{when:book.onloan}}` shows a section as long as the book is marked as on loan. Before the dot stands the reference field, after it a field of the target table. The application computes such a path after a short delay, and until the answer arrives, the previous value stays; while editing, the path follows every input, including the choice of another reference, without saving. If the reference is empty or matches no record, the spot stays empty and marked, without a message, and a section stays hidden. If the path names no reference field of the table or no field of the target table, the spot stays empty as well, and the form reports it with its line in the header.

**Line items.** The placeholder `{{list:<query file>}}` shows in the form the records of another table that point at the record shown, and saves them together with it; the section «Line items in the form» describes it.

**Form file and template.** A form file looks like a [template](templates.md), because both write their placeholders in double curly braces, and yet it does something else. A template is applied once: `{{date}}` is replaced by the date when a file is created, and afterwards text stands there. A form file is never applied: the form resolves `{{field:Name}}` and `{{value:quantity * price}}` against the record shown every time it is displayed, and the file keeps its placeholders. A form file therefore belongs next to its table and not in the templates folder.

### After a restart

If session restore is switched on (Help → Restore Session) and the form is open on exit, it returns at the next start: to its place among the open documents of its column, with the same record in the same form file. If it was the document shown in its column, it is again. A new record that has not yet been saved does not return. The path for «Back» starts anew after the restart.

**If the record no longer exists**, for instance because it was deleted between exit and restart, the form does not disappear. It shows the note that the record no longer exists in its table and that the form stays open until you close it, and carries the action **«Open table»** in its header, which opens the table file.

**If the database is switched off at start**, the form does not return, but its entry is not lost: it rests and is kept across further restarts as well. After switching the database on, the form returns to its place with the next start. If its column held nothing but the form, it returns in the remaining column, behind its documents.

### Several forms and the default form

A table can have several form files, for example a detailed one and a short one. Which one appears when a record is opened, the **default form**, is set by `form` in the table definition, with the name of the form file without extension, like the target of a wiki link:

```yaml
db-table:
  form: Customers Form
  fields:
    - name: Name
      type: string
```

Without the setting, the first form file of the table by path applies, and if there is none, the generated form; a single form file therefore works without any setting. The other form files remain forms of the table: a link from a form leads into them, as the next section describes.

In the database overview, the column **«Form»** names the default form of each table and after it the number of further form files, such as «+1 more». If the default form is deleted or renamed without the setting being updated, the overview reports it, and the rule without the setting applies again.

### Switching between forms

A link in the text of a form file, as a wiki link such as `[[Customers Short]]` or as a Markdown link, acts in the form according to its target:

- If the target is **another form file of the same table**, the form shows the same record in that form.
- If the target is the **form file of another table**, a sentence below the header says that a record is missing for it; nothing is opened or created.
- If the target is a **record**, as a wiki link such as `[[Customers#^r-00002]]`, the form shows that record in the default form of its table. If the reference matches no record unambiguously, it opens the table file; a Markdown link to a table file opens it as a document.
- **Any other link** opens its document, as everywhere in the application.

A filled **reference field** can be clicked when reading: a click opens the referenced record in the default form of its table. If the value matches no record, a sentence below the header says so, and the form stays where it is. An empty reference field cannot be clicked, and when editing, the field remains the input with value help.

Every change via a link, a reference field, a record reference in the text or «Used by» remembers the record it came from. **«Back»** above the heading in the header returns to it in its form, also over several steps; without a previous step the button does not appear. If you open a record from outside, for example from its row or from the overview, the path starts anew, and closing the form ends it. If the editing is not saved, the form asks before every change, also before «Back»: **«Discard»** changes, **«Keep editing»** stays with all inputs.

## Saving by the application

Records are created, changed and deleted in the form described in the section above. It saves through a path of the application that is the same for every change to records; what this section describes therefore applies to each of them.

Every change passes through a path that checks it before writing. A value that does not match the type of its field is rejected, and so is an empty field that requires a value. In both cases nothing is written.

On top of that come the rules from the definition of the table that are described in the sections above. A change is also rejected if

- the own **role** does not allow the operation on the table (section «Permissions»),
- a **business key** would afterwards be assigned twice,
- a **reference** hits no record or more than one, or its target table is missing,
- a record is to be deleted that is still **referred to**,
- a value or a record violates a **validation rule**,
- a **field** is changed that is locked under its own condition,
- a record is **not editable** according to the condition of its table, or
- the tables of the area have **not been fully read yet** and the change sets a reference or deletes a record.

The application reports the reasons from these rules together, not only the first one.

**A save operation takes effect completely or not at all**, even when it touches several tables and several files: afterwards either all of its changes are in place or none. It writes its change records within the same operation, and all change records of one operation carry the same **operation identifier**.

Before the new versions of the files take effect, the application flushes them through to the storage medium. A power failure or a dropped network connection therefore leaves no half-finished operation behind. (On Linux this holds with one restriction: there the application does not flush the folder entries separately, so a power failure at the very moment of saving can leave the operation unfinished until the area is next opened.) That takes time: a save operation lasts about a tenth of a second on a local disk, and a quarter to half a second on a network drive.

Anyone reading at the same time while a save operation is running may see an intermediate state, for instance the header of an invoice without its line items. That is a known case, accepted deliberately.

If a crash leaves a save operation unfinished, the application completes it at the next save in this area or when the area is opened. Until then the tables concerned accept no changes and say so in a message. Nothing is lost in the process.

## Change records

Whoever creates, changes or deletes a record through the application leaves a trail: next to the table file the application keeps a second file in which every one of these changes stands as a **change record**. It answers the question who changed which field, when, and from which value to which. Every change to the definition of a table leaves a change record as well (section «Changing fields later»).

### What they are and where they live

The table file `Customers.md` has the file `Customers.mddl` beside it, in the same folder. The application creates it and keeps writing to it; you need to do nothing for that, and you should do nothing to it. With a table in card form, every card keeps its own change record file beside it (section «Card form»). When the storage form is changed, the change records are kept: the action transfers the change records of the cards into the change record file of the table, and the view of the change records of a record in card form also shows its change records from its time as a table row (section «Changing the storage form»).

Five properties are worth knowing:

- It **appears in no file list** of the application and cannot be opened as a document. It is technical storage beside the table.
- It is **only appended to** and never rewritten. A record once written stays there character for character; the only operation that touches it is the merging described below.
- It **moves along** when you rename or move the table file inside the application, and it goes to the trash of the operating system together with the table when you delete it. From there you bring both back together.
- Whoever **changes or deletes it by hand** loses the trail irretrievably. There is no second store from which it could be restored.
- All change records of one save operation carry **the same operation identifier**. That keeps it recognisable in the file that several changes belong together, for instance the header of an invoice and its line items.

### The view at the record

In reading view and in Live mode every record row carries a button **«Show change records»** at its start. A click on it opens the page **«Change records»** as a tab of its own. Without a mouse, Tab leads into the table, the arrow keys change the row, Home and End lead to the first and the last one, and Enter or the space bar opens the page.

The page shows the change records of that record, the **most recent first**. Each one carries the point in time in your time zone, the kind (**Created**, **Changed**, **Deleted**), the user, the computer and, for every field touched, the value **Before** and **After**. A missing value is shown as «not present», an empty one as «empty»; the two are not the same.

Two kinds are marked separately:

- **Changed outside** means that the application found a difference at its next own write that it had not caused itself. No author is known then, and the record says so.
- **Merged** means that the merging has pulled a span of several changes together into one record. It names how many changes it replaces, how far back the span reaches and which kinds lay inside it.

Where the trail breaks, the page says so at the place where it stands out. There are two such situations. The previous value of a field **differs**, then the record does not connect to its predecessor. Or a record **cannot be read**, then what it changed is unknown, and the check starts afresh behind it. If the whole file cannot be read, the page says that too and leaves its contents untouched.

The page **only reads**, nothing is changed in it; the button «Refresh» fetches the state anew. With very many change records it shows an excerpt and writes above it what that excerpt is a part of.

### The merging

A file of change records grows with every change. So that it does not grow without bound, the application merges the oldest change records of heavily edited records once a double threshold is reached, instead of deleting them. Without an entry of your own, **0.7 MB** for the whole file and **200 change records per record** apply.

Both limits can be set for each table, in the front matter of the table file under the entry `changeLog`:

```yaml
---
db-table:
  fields:
    - name: title
  changeLog:
    maxBytes: 2000000
    maxPerRecord: unlimited
---
```

`maxBytes` is the size of the file in bytes, `maxPerRecord` the number of change records per record. The word `unlimited` switches the respective limit off. Every entry stands on its own, an omitted one keeps its default, and an unusable one is reported as a fault, upon which the default applies as well.

**The merging has a price.** A merged record says from which value to which a span led, how many changes it replaces and whether a creation or a deletion lay inside it. It no longer says who changed what, and when, individually; that part of the trail is gone afterwards. One promise holds without exception: nothing is ever merged across a record of the kind **Changed outside**. It ends the span and stays there unchanged.

### The limit, named honestly

A change that you make by hand in an editor on the record block of the table file produces **no** change record. The application does not see it at the moment it happens. A changed definition, on the other hand, it records also when saving in the editor (section «Changing fields later»).

What it does instead: at its next own write it compares the state it finds with the state it expected. If they differ, it does not save the new change for the time being, so that the current version can be looked at; if the change is saved after all, a record of the kind **Changed outside** holds the difference. Nothing disappears unnoticed that way. The point in time and the author of that change, however, the record does not name, because neither of the two is known.

**On this route, permissions protect only the definition.** If you save a changed definition in the editor of the application, the application checks your role (section «Permissions»). A change to the record block, by contrast, it checks there neither against the role nor against the rules of the table, and with another editor neither of the two checks applies.

## Locks

A lock makes sure that a record is not edited in two places at the same time, for instance in two windows of the application. Locks and change records are designed to prepare for shared access by several people; that access will come with EM4us, the future server component. EM4me itself is a tool for one person working alone and locally. Using several computers in the same area on a network drive is not supported.

### What is locked, and when

What is locked is the individual **record**, at the very moment its editing begins. It is released as soon as the editing ends, on saving just as on discarding. Mere viewing locks nothing: otherwise a list of hundreds of records would lock all of them at once with every glance.

In the form, editing begins with **«Edit»** or with **«Delete»**, which takes the lock before its confirmation question. It ends on saving, with **«Discard»**, with **«Reload»**, when the deletion question is cancelled, when switching to another record and when the tab of the form is closed. If the application rejects a save, the lock stays, because the editing continues. Opening the form and creating a new record lock nothing. In a list form, the editing of a row begins with «Edit», the double click or «Delete» and ends with «Save», «Cancel», the answer to the deletion question and at the latest when the document is closed, the view is switched or another open document is shown; a new row locks nothing. A row in the line items section of a form keeps its lock until the form is saved or discarded.

When an action in the section «Fields» of the overview changes the **definition of a table**, the definition is locked for that time, because a change to the columns touches every record of the table; meanwhile the application rejects changes to records of this table. The same applies to «Run as schema change» when saving in the editor. Merely saving a definition changed in the editor does not take this lock.

### When a record is already locked

The application never overwrites silently. It reports **who** holds the record, **on which computer** and **since when**, and leaves you two ways: **only read** the record or **break** the lock.

In the form this notice appears as the block **«The record is locked»**, and the form stays in reading. **«Read only»** closes the block. **«Break lock»** only appears once the span below has passed, and after the break leads straight into editing; if the lock has changed in the meantime, the break is rejected, and the block shows the freshly read details.

Someone else's lock can be broken only once it is **older than four hours**. The span is deliberately coarse: the clocks of two computers may drift apart without a running edit appearing orphaned. Even after the span has passed, the application never removes someone else's lock by itself. It only offers the break, and you decide. Whoever's lock was broken learns of that as soon as their own editing ends.

**Holder unknown.** If there is a lock that names no holder, for instance because it was written incompletely when it was created, the block says exactly that instead of inventing details. Here too you can only read the record, and the lock can be broken only once the same span has passed.

If **another window** of this application is editing the record, the block says that as well. There only «Read only» is offered, because the lock of one of your own windows cannot be broken.

### After a crash

If a lock of **your own** is left behind after a crash of the application, it does not stand in your way: the application recognises that the lock comes from this computer and that the program which held it is no longer running, and takes it over without asking. If, by contrast, a second window of the application holds the record, it counts as locked there as it does for anyone else.

### What a lock does not do

A lock is an agreement among the applications working in this area, not a property of the file. Whoever changes the table file by hand in an editor sees no lock. That is why the application additionally checks on **every** save whether the record still stands as it read it, even when it holds the lock.

### The lock folder

The locks live as small files in a folder in the root of the area, by default `.area-locks`. It comes into being with the first lock, and the application keeps it: it appears in no file list, not in the search and not in the statistics. Unlike the change records it holds nothing lasting. When nobody is working, it is empty and may be absent. During a save operation the application additionally places a small log of the operation there, which disappears again when the operation ends; if a crash leaves the operation unfinished, the log stays until the application has completed the operation. Delete nothing from it by hand while someone is working or a log lies in it.

You change the **name of the folder** under **File → Settings… → Current area → Database** in the field **«Name of the lock folder»**. The following applies:

- The name applies **to the area** and therefore to everyone working in it. It lives in the area file and travels with the area folder.
- The name **has to start with a dot**, because that is exactly how the application recognises that a folder does not belong in the index, the search and the statistics. Also inadmissible are path separators, characters forbidden on Windows and reserved device names such as `CON`, and nothing else may yet lie under that name in the root of the area.
- The change renames the existing folder instead of creating a second one. It succeeds only **as long as nobody is editing a record**. Otherwise the message names who is working right now, and everything stays as it was.

## Permissions

**Permissions prevent mistakes in operation, not misuse.** They are a working agreement like the lock and no promise of confidentiality. There is no read permission: anyone who can read the files of the area reads them with any editor and can change them there as well, without any role being asked. The only boundary that can be enforced is that of the operating system, that is, who may access the folder.

Within the application, permissions determine who may change what. For this the fact sheet carries named **roles**, and each role says per table which actions are allowed. The most important separation is the one between maintaining the data and changing the definition: whoever operates a delivered database as a data maintainer should not change its schema by accident. This helps even when only one person works with the database.

### Roles in the fact sheet

The roles stand under `roles` in the container `db-database`, next to them the default role and the assignment of login names:

```yaml
db-database:
  name: Library
  roles:
    librarian: all
    assistant:
      Books: [update]
      Loans: [create, update, delete]
  defaultRole: assistant
  users:
    mstumm: librarian
```

Each role carries either the word `all` or a mapping from table names to a list of the permitted operations:

| Operation | Meaning |
| --- | --- |
| `create` | create records |
| `update` | change records |
| `delete` | delete records |
| `define` | change the definition of the table |

The word `all` applies in three places: as the value of a role for all four operations on all tables, as a table name for all tables and as an entry of a list for all four operations. A table that a role does not name allows it nothing, and so does an empty list. Operations and table names apply regardless of upper and lower case, role names exactly as they are written.

**Without `roles` everything is allowed**, as in a database without permissions. The database overview shows the section **«Roles»** in the fact sheet block, with one line per role and its permissions per table. If a role names a table that does not exist or an unknown operation, the whole role counts as not set; the overview names each of its errors among the issues.

### Which role applies

Under `users` the fact sheet assigns a role to login names, and `defaultRole` names the **default role** for everyone else. What counts is the login name under which you are signed in to the operating system, the same one the change records name as the user. It is compared character by character: `MStumm` and `mstumm` are two names. There is no maintenance interface; the assignment is maintained by hand in the fact sheet, like the definition.

The first rule that matches applies:

1. Without roles everything is allowed.
2. If your login name stands under `users`, the role assigned to it applies.
3. Otherwise the default role applies.
4. Without a default role everything is allowed.

Which role applies to you is shown by the overview in the line **«Own role»**, with the login name verbatim: the assigned role, the default role or «everything allowed (no assignment)». Anyone entering an assignment is safest copying the name from there. If `users` or `defaultRole` names a role that does not exist, that setting counts as not set and is reported as well.

### Checked when writing

Every change to records runs through the path described in the section «Saving by the application», and there the application checks the role first, per record with table and operation. If the permission is missing, the whole operation is rejected, and the message names role, table and action. Starting a new record also requires `create`: without this permission the application rejects the new record, for instance with the command «New record in the active table», and the status bar names the reason. If the permissions cannot be determined, because the tables of the area have not been fully read yet or the fact sheet cannot be read, nothing is written either, and the message asks you to try again in a moment. The same check applies to the database commands of a workflow, which write with your permissions (page [Workflows](workflows.md), section «Database commands»).

### Checked when saving the definition

The definition is the container `db-table` of a table file and the fact sheet `db-database`. If saving a file changes its definition, the application requires `define`: on that table for a table file, on all tables for the fact sheet. This applies when saving in the editor, to **«Save As…»** onto an existing or a new file and to area-wide replace. If the permission is missing, nothing is written. When saving, the error dialog **«Write error»** appears with a sentence that names role and table, and the text stays unsaved in the editor; area-wide replace lists the file in its report under **«Not replaced»**. Every action in the section «Fields» of the overview requires the same permission (section «Changing fields later»).

The application requires the same permission before it removes, moves or renames a table file or the fact sheet, on every route in the program, for example in the area panel or through a workflow: on that table for a table file, on all tables for the fact sheet. If it is missing, the file stays unchanged, and a message names the reason.

A **new** file that carries a table definition or a fact sheet is also created only with `define`: when **copying** in the area panel, when a file is dragged or pasted into the editor, with **«New File from Template…»** and with a journal entry from a template. If the permission is missing, no file is created, and when dragging or pasting no reference appears in the document either; the message names role and table.

What does not touch the definition stays free: the record block and the rest of the text of the file, as well as form and query files. A different indentation or a different order of the settings does not count as a change, whereas the order of the fields does, because it determines the columns. The high-water mark `lastId` is kept up to date by the application itself; it never counts as a change. The list of schema steps `schemaSteps`, by contrast, does count when it is changed by hand.

### In forms and overview

The forms offer only what your role allows; whoever designs a form writes nothing into it for this.

- In the **form**, without `update` the action «Edit» is missing, the fields stay read-only, and a sentence names the role that may not change records of this table. Without `delete` «Delete» is missing.
- Without `create` the button **«New record»** is missing below the table and in the row of the table in the overview.
- A **list form** and a line items section offer only the actions that `allow` and the role permit together. If `allow` permits changing and the role does not, a tooltip of the row names the role; a row left without any action appears dimmed.
- The **overview** names the permissions of your role below each table, for instance «Permissions: create, change», provided the fact sheet carries roles.

The forms show, the decision is made when writing: whoever triggers an action by another route is rejected by the check above.

### Not locking yourself out

Whoever changes the fact sheet so that the own role does not have `define` on all tables can no longer change it in the application afterwards, not even back. That is the intended separation, but in single-user operation it hits you yourself. Three routes lead back: you open the file of the fact sheet with another editor and remove or correct the role settings there. You switch off the extension «Database», correct the fact sheet in the application and switch it on again; while it is switched off, saving checks no role (section «Switching the database off»). Or, before restricting roles, you assign your own login name under `users` to a role with `define` on all tables, for instance a role with `all`.

### Several fact sheets

A database has exactly one fact sheet. If the area contains several files with the container `db-database`, for example after copying a fact sheet, it cannot be determined which roles apply. The application then rejects every change that requires a permission: creating, changing and deleting records, saving a changed definition and removing a table file or a fact sheet. Reading and searching remain possible. The database overview names all fact sheets with their files and the way out among the issues, and the line «Own role» is absent as long as there is more than one. The form of a record and the list form also name this reason and the way out.

To resolve this, remove the surplus fact sheets until exactly one remains; its roles then apply again immediately, without a restart. The application allows removing, moving or renaming one of several fact sheets only if your role has `define` on all tables in each of them. If the permission is missing in one of them, the message names the role, the permission and the table, and the surplus fact sheet can only be removed outside the application, for example in the file manager.

### Passing on and login names in the file

The roles are part of the definition and travel with the fact sheet. The assignment under `users` stands in the same file: the login names there are readable by anyone who can open the file, and a copy of the folder takes them along. Passing on as a package leaves the assignment out and passes on only roles and default role (section «Passing on a database»); whoever copies the area folder instead removes the assignment beforehand if it is not to go along. At the recipient of a copy an assignment matches only if their login name is exactly the same; otherwise the default role applies to them or, without one, everything is allowed.

## Consistency check

When the application saves, every change is checked. Whatever reaches the files by another route, for instance by hand in an editor, nobody checks along the way, and some rules do not act on reading at all. The **consistency check** therefore goes through the whole stock and says where it contradicts the rules of the database. A card is checked by the application also when it is saved in the editor, but there nothing is rejected; the findings are only reported (section «Card form»).

It sits in the database overview: **«Check consistency»** in the header checks all tables, **«Check»** in the row of a table only that one. The command **«Check database consistency»** in the command palette also checks all tables; it opens the overview for that. A workflow checks the same way with `db-check` and reports the result as a notice (page [Workflows](workflows.md), section «Database commands»).

The result stands in the section **«Consistency check»** of the overview: the duration, per table the number of its records and findings, and below them the findings with table, record, field and a sentence in plain words. A click on the record opens its form. The list shows at most the first 500 findings and then says how many there are in total.

What is found:

- a business key that is issued more than once, with one finding per record involved, and an identifier that stands more than once in the table;
- a reference that hits no record, that hits several or that points via a key value to a table with a multi-part key, and a reference column whose target table is missing or not given;
- a value that does not match its type, violates a field rule or is missing as a required value, and a record that violates a rule under `checks`;
- a record with more or fewer cells than the table has fields;
- in a form file, an unknown field, also in an expression of a value placeholder or a condition, an unknown placeholder, an invalid expression of a value placeholder, a marker of a conditional section without its counterpart, an invalid condition or an unknown table, and in a table definition a setting `form` that names no form file of this table;
- in a form file, in addition, a path that names no reference field or no field of the target table, and a line items section whose query file is missing or does not carry `editable: true`, whose line items have no reference field or no unambiguous one to the table of the form, or whose query cannot be extended by the relation;
- in a query file, an unusable setting in the container `db-query`, an unknown action in `allow` and a setting `form` that names no form file of the database; such a finding names the file instead of a table in the column «Source»;
- in a query over records, whether in a query file, a list form or a query block of an ordinary document, a field name that no table of the query knows, with file and line, and in a view of a card index table likewise an unknown `this.<Name>`; the value would stay empty at that place, and the search runs only when all tables are checked;
- when all tables are checked, an unusable setting in the fact sheet under `roles`, `defaultRole` or `users`, for instance a role with an unknown table or operation or an assignment to a role that does not exist; the overview names the reason among the issues;
- in a table in card form, a record block, a document in the folder without or with an unusable identifier, a document whose frontmatter cannot be read and which is therefore missing from the table, a field of a property profile whose type differs from the column, and a second card index table in the same folder; the cards themselves it checks like records (section «Card form»);
- in a table in table form, a document in its folder that carries an identifier, as a card left behind, unless a card index table lies in the folder; it does not count as a record, and the finding names the two ways to resolve the situation;
- a value in a field named `db-record`, a name reserved for the identifier of the card, with the name of the file;
- a file that is merely named like a follow-up file of the table and is therefore left out, with its name, also next to a table that is not split;
- as a hint, a table that holds records but no high-water mark `lastId` or one that is too low; the next new record then draws above the highest existing identifier and raises it;
- a table whose definition cannot be read; its records then stay unchecked, and the check goes on with the remaining tables.

**The check changes nothing.** It only reads, and a function that tidies up findings by itself deliberately does not exist: which of two records with the same key is the right one, you decide in the form. The result stays in place as long as the overview is open; after a correction you check again.

The check is fast: with a few thousand records it takes a few dozen milliseconds. If the index of the area is still being built, it says so and asks you to try again shortly.

## Usage of tables and records

The **usage** says who uses a table, a record or a field. It is read only when you ask for it, and nothing is changed.

**For a table** the action **«Usage»** stands in its row of the overview. Under «Used by» it names the tables that point to this table with a reference column, each with the names of those columns, and the form files of the table. If nobody uses it, it says «Not used».

**For a record** the action **«Used by»** stands in the header of its form while the form is reading. It lists the records that refer to it, each with table, field, display form and identifier; a click opens the form of the referring record, and «Back» returns to the record shown. For a new record the action is missing, because nobody can refer to a record that has not been saved yet.

**The list at the record is the preview of the deletion protection.** It searches exactly like the check on deleting, including via the short form of the identifier, via the value of a single-part key and in the continuation files of a table. If a record stands in it, the one shown cannot be deleted. A record that refers to itself does not appear, because it does not prevent its own deletion. As with the deletion protection, only the reference column counts; a reference in running text, such as `[[Customers#^r-00001]]`, is not a usage.

**For a field**, the preview of «Rename» and «Delete» in the section «Fields» names every place that names it: the settings of the own definition, the reference columns of other tables that point to the table through a key made of this field, forms with their line, list forms, query files, query blocks in ordinary documents, `this.<Name>` in a view of a card index table and workflow files whose command lines name the field (field-value pairs of the record commands and the placeholders `{{record:…}}` and `{{db:…}}`). A field of the same name in another table does not count, nor does free text. Queries over files in the folder of a card index table appear as possible places (section «Changing fields later»).

## Findability: search and links

A search across the **area** finds records as matches of their own. In the «Search results» panel, behind the groups of the documents, each table has a group of its own with the name of the table and the addition «Records». Each row names the record with its display form and the field in which the search term stands, and shows its value with the match highlighted. A click opens the record in the default form of its table, and for a table in card form the document of the card. The search covers the field values in all files of a table, including its follow-up files, and for an open table its unsaved state. The count above the list counts document and record matches together. While the replace row is open, the record groups are left out, because replacing across the area does not write into records.

The record block itself, by contrast, is not part of the full-text search space: a search term that stands only in the records of a table file yields no match for that document, only the record matches. The explanatory text above the data block stays searchable as a document, and a match behind it still leads to the right place. The reason lies with the area and not with the table: the search space keeps the texts of all Markdown files in memory and carries an upper limit across the **whole** area for that. Even a few tables of a few megabytes break it, and from then on every search reads from disk again, including every search across an ordinary document. The records in the search space would therefore cost not themselves but the whole area its speed.

Besides, three ways lead to records:

- **Search inside the open document.** Anyone who has the table file in front of them and searches inside it (default `Ctrl+F`) searches the text in front of them and finds its records unchanged. The limit above concerns the search across the area alone.
- **Run a record query.** A `perspective-query` block with `LIST RECORDS` or `TABLE RECORDS` finds records by their fields, for instance all books by one author; the [Perspective Query](frontmatter-query.md) page describes it. A query needed more often can be kept as a query file (section «Query files»).
- **Link to a record directly**, as described in the next section.

### Reference to a single record

A reference names the table and the internal identifier, written like a block anchor:

```markdown
[[Personen#^r-00042]]
```

**Two further spellings** hold as well: the short form of the identifier, `[[Personen#^r-42]]`, and the display form of the record, `[[Personen#^Anna Muster]]`. A display form in a reference consists of letters, digits, spaces and the characters underscore, hyphen, full stop, apostrophe, comma and round brackets; with any other character, such as `&`, it does not resolve. It is compared without leading and trailing spaces, but with regard to upper and lower case. The application does not rewrite the reference: what is written is what is saved.

**Resolution follows a fixed order.** If the table file carries a block anchor with exactly this name, the reference goes to it, and the linter points out that the block anchor hides a record; likewise the click leads to a heading of the same name. Otherwise the identifier comes first, long or short, then the display form. If several records carry the same display form, the reference still holds, the linter marks it as an ambiguous record name, and the click opens the table file; the identifier makes it unique.

**The suggestion list helps with writing.** After `[[Table#^` it offers, behind the block anchors of the file, the records of the table, each with its display form and the addition «Record», at most 30 entries together. Typing narrows the list by display form and identifier, and the selection writes the long identifier, for instance `[[Personen#^r-00042]]`.

The reference **holds** if the table named carries that record, and it is broken if it does not. It thus behaves like every other reference in the application. It also holds when the record is not in the first file of the table but in one of its follow-up files: for whoever writes it, the table is one, and how it is spread across files is none of their concern.

Checking is done against the **saved** state of the table, as with every other anchor. A reference to a record that has just been created and not yet saved therefore does not hold yet, and a changed display form only resolves after saving.

Whether a reference holds is shown by the [Markdown linter](tools.md): a broken target gets a wavy underline in the editor, that is in the Source, Split and Live view. The plain reading view does not depict validity; there, valid and broken references look alike.

**A click opens the form of the record**, in the default form of its table. For a table in card form it opens the document of the card instead (section «Card form»). The action **«Show in table document»** in the header of the form leads to the row in the table file (section «Reading and editing»). If a reference matches no record unambiguously, the click opens the table file. Outside an open area, the click opens the table file and brings the row of the record into view. In the result of a record query, a click on a record likewise opens its form.

**A reference in the text does not hold on to the record.** If the record is deleted, the reference breaks like every other reference in the application, and the linter shows it. The deletion protection is carried by the reference column alone (section «Usage of tables and records»).

## Query files

A query needed more often gets a document of its own: if it carries the mark `db-query` in its frontmatter and exactly one query block in its text, it is a **query file**. The rest of the text describes the query and appears as in any document.

````markdown
---
db-query:
minpages: 500
---

# Long books

Books with more than `minpages` pages, the longest first.

```perspective-query
TABLE RECORDS author, pages FROM "Books" WHERE pages > this.minpages SORT pages DESC
```
````

- **The mark is enough.** The file is recognised by the mark alone, `db-query:` without a value is enough; the query names its table itself in `FROM`. The query may address any level, files as well as records. With the settings `editable`, `form` and `allow` in the container, the file becomes a list form, which the next section describes.
- **Opening and embedding.** Opened, the file shows its result like any document with a query block. Another document embeds it with `![[Long books]]` and shows the same result, because `this.` then means the query file and not the embedding document. A query that reads values of the embedding document therefore does not exist.
- **Creating.** There is no command of its own for it: a query file is written by hand or from a [template](templates.md) of your own.
- **Without the mark**, a document with a query block stays a query in running text and does not appear in the overview.
- **In the overview** of the database, every query file stands in the section «Queries» (section «The area as a database»); no query block or several are reported among the issues (section «Faulty settings»).

**Two meanings of `editable`.** In the definition of a table, in the container `db-table`, `editable` is a condition that says for each record separately whether it may still be edited (section «Conditional editability»). In the container `db-query` of a query file, `editable` is a yes or no and turns the file into a list form. Both work together: a list form offers editing only for the rows whose record meets the condition of its table.

## List form

A query file becomes a **list form** when its container `db-query` carries the setting `editable: true`. It then shows its records as a grid in which rows can be opened, changed, created and deleted; the rest of the file's text describes the list as in any query file.

````markdown
---
db-query:
  editable: true
  form: Loans Form
  allow: [create, update, delete]
---

# Open loans

```perspective-query
TABLE RECORDS book, borrower, lent, due FROM "Loans" WHERE NOT returned SORT due
```
````

| Setting | Meaning |
| --- | --- |
| `editable` | `true` turns the query file into a list form. Without the setting or with `false` it stays an ordinary query file |
| `form` | the name of the form file without extension that a click on a row opens. Without the setting, the default form of the table applies |
| `allow` | the permitted actions as a list of `create`, `update` (change) and `delete`. Without the setting only `update` applies, an empty list permits none |

`form` and `allow` only take effect together with `editable: true`.

### Viewing and opening

In every view that shows the result, that is in the Rendered, Split and Live views, the grid stands in place of the result table: the same columns, the column «Record» in front, above it a count line such as «Rows 1 to 50 of 120». A page shows a fixed 50 rows; with more rows, **«Next»** and **«Back»** turn the pages.

A click on a row opens its record in the form that `form` names, otherwise in the default form of its table. If `form` names a form file that does not exist or that belongs to another table, the click also opens the default form, and the overview shows a hint among the issues of the query file. In a row that can be edited, a single click on an editable cell does not open the form, because there the double click begins the editing; the form is then opened by the column «Record» and by the read-only cells. If the query carries `WITHOUT ID`, the column «Record» is missing, and in such a row only a read-only cell opens the form. A reference in a cell opens the form of its target, as everywhere, and for a card its document.

**Viewing locks nothing.** Otherwise a list with hundreds of records would lock them all with every glance; only the row whose editing begins is locked.

A list form reads exactly one table. Only the columns that name exactly one field of this table can be edited; a computed column, a path through a reference field and `record.id` stay read-only. The whole list stays read-only if it is grouped or chooses a display form with `DISPLAY`: a sentence says so, and below it the output appears as in any query. A query over files, blocks or tasks instead of records and a query whose hits come from several tables show the ordinary result table.

### Editing rows

If `allow` permits changing, the grid carries the column **«Actions»** at the end of the row. **«Edit»** there or a double click in the row begins the editing: the application locks the record, reads its current state from the file and turns the editable cells into inputs in the form of their type, as in the form. **«Save»** or the Enter key writes, in a multi-line field Shift+Enter makes a line break; **«Cancel»** or the Escape key discards. Merely leaving the row does not save. Writing takes the same path as in the form, with all rules of the table.

One row is edited at a time: as long as it is open, paging and the actions of the other rows are blocked. If the document is closed, the view is switched or another open document is shown, the editing ends without saving, and the lock is released.

If the application rejects the change, the row stays in editing. If the message concerns a field, it stands at its cell; a rule over several fields stands in the column «Actions». If someone has changed the record since the row read it, the same block as in the form appears below the row, with **«Reload»** and **«Save anyway»**. If another place holds the record locked, the notice from the section «Locks» appears below the row. If you have changed nothing, there is nothing to save, and the row returns to reading.

Whether a record may be changed is decided by the setting `editable` of its table **for each row**: a row whose record cannot be changed under this condition appears dimmed, without «Edit» and without «Delete», and a tooltip names the reason.

### Creating and deleting

With `create` in `allow`, the button **«New row»** stands next to the count line. It places an empty row at the top of the page shown, which shows «New» in the column «Record», and begins the editing there. The new record receives its identifier right away, as in the form; it reaches the file only with **«Save»**, and afterwards it stands where the sorting of the query places it, possibly on another page. **«Cancel»** removes the row again.

Over a card index table, «New row» creates a card. What you enter in the column of the key also becomes the name of its file. File and identifier come into being only with «Save», and «Cancel» leaves neither behind. If the key is empty, already taken or not usable as a file name, or if a file with that name already exists, nothing is created; the message stands at the row, and your entries stay. If the table has no single-field key, or if the key is not an editable column of the list, no new row appears, and the status bar points to «New card» in the overview. The same applies in the line items section of a form; there the application checks whether the name is free and permitted when the form is saved.

With `delete` in `allow`, every row that can be changed carries **«Delete»**. The application locks the record and asks below the row, like the form: **«Yes, delete»** deletes, and the list then shows the records without it; **«No»** leaves everything as it is. A record that a reference column still points to cannot be deleted here either: the message stands below the row, and the row stays.

Without `update`, «Edit» and the double click are missing, and a click on any cell opens the form; «New row» and «Delete» remain as far as `allow` permits them.

## Line items in the form

Besides the fields of its record, a form can show the records of another table that point at it, such as the line items of an invoice or the loans of a book. For this the form file carries the placeholder `{{list:<query file>}}` alone on its line, with the name of a list form without extension:

```markdown
**Title:** {{field:title}}

## Loans

{{list:Open loans}}
```

The **line items section** shows the grid of this list form, restricted to the records whose reference field points at the record shown. For this the application extends the query by that condition; columns, sorting and the other conditions of the query file still apply. If the table of the line items has exactly one reference field to the table of the form, that one is meant; if it has several, `{{list:<query file> BY <reference field>}}` names the one meant. In the middle of a line of text the placeholder stays text and is reported.

**While the form is reading, the section is read-only:** a click on a row opens the line item in its form. **While editing**, the section offers the actions that `allow` of the query file permits, like the standalone list. A saved row, however, is only **marked**: it shows its new state, a tooltip says «Marked; will be saved with the form.», and its lock stays; a row marked for deletion stays in place, flagged. A new line item gets the reference to the record shown without any input, even if that record is itself being created right now.

**It is saved with the form, all or nothing.** **«Save»** of the form writes the header and all marked line items in one operation. If a row of the section is still being edited, it is marked first; if it is rejected in doing so, the form does not save and says so. If the application rejects the operation, nothing is written, and everything stays; the message about a line item stands in the header of the form and begins with «Line item» and its number among the marked rows. After saving, all locks are released.

**«Discard»** discards header and line items together and releases all locks. A marked new row can be edited again, but not withdrawn on its own; it goes back only with «Discard». Marked line items count as unsaved editing: before switching to another record, the form asks.

If the section cannot be built, a hint with the line of the form file stands in its place; the section «Faulty settings» names the cases.

## Splitting large data sets

Once the data grows beyond roughly **0.7 MB**, the application spreads it across several sibling files when saving and keeps treating them as **one** table. You open the first file and see all records; a reference to a record does not know the difference.

Four promises apply, and three of them say what does **not** happen:

- Cuts are made **between two records** only, never inside one.
- A record **never moves** to another file. New records are appended, nothing is redistributed — so no link to a record ever breaks.
- An **existing split is never rebuilt**, even if it was created with a different threshold.
- Every follow-up file names the **field names** in its front matter so that it stays readable on its own. That list is a reading aid, not a contract: if it contradicts the definition of the first file, the definition prevails, and the next save puts the list right. A replacement file created by hand may do without it.

If a file next to a split table is merely named like a follow-up file and carries no matching assignment line in its frontmatter, the application refuses every change and export of the table, names the file and writes nothing; the table can still be viewed. If the file does not belong to the table, rename or move it; if it does, restore its assignment line. If there are several, the message names the next one after the correction.

If a file of a split table is missing, for example because a network folder has not been fully synchronised yet, the application stops before writing and names the file. This applies to new records, to a changed key value, to adding, moving and deleting fields, to updating from a package, to changing the storage form, to importing and exporting, and to deleting a record that the missing file might refer to. Existing records can still be viewed and changed; a workflow stops in every case. The application recognises a missing last file only by the list of files in the `.mdd` companion file of the table.

First recover the file, from the recycle bin or from a backup, and put it into the folder of the table; after that the same step succeeds. Only if it is lost for good are its records lost too. In that case, copy the folder of the table as a backup and create a text file with the given name that contains only the frontmatter with the assignment line. For the second file of the table `Books.md` the line is `doc-part: v1|2|Books`, enclosed by one line `---` before and after it; for another file, the number from its name stands in place of the `2`. This holds for the last file as for any other. After that the same step succeeds, and new records again go into the last file.

The mechanism behind this is the same as for [splitting large documents](document-parts.md); for table files only the threshold and the cutting point differ.

## Card form

**The card form is meant for records with an identity of their own, not for many uniform rows.** It is chosen by the nature of the record, not by the quantity: a person, a project or a customer with notes and attachments of its own gets a card of its own; loans, bookings or measurements stay in the record block. The card form is no mass storage, because every card is a file of its own, and the application reads and checks each one separately.

In the card form every record stands in a document of its own, the **card**. Its fields stand in the frontmatter, and below them there is room for free text, images and links to attachments as in any other document. The table file then carries only the definition. How an existing table changes its form is described in the section «Changing the storage form».

### The table file of a card index

The setting `storage` on the top level of the container `db-table` chooses the form:

```yaml
---
db-table:
  storage: cards
  fields:
    - name: name
      type: string
      required: true
    - name: born
      type: date
  key: name
  display: name
  lastId: 3
---
```

- `table` or no setting: the table form with the record block, as described in the sections above.
- `cards`: the card form. The spelling counts, `Cards` is not valid. An unknown value counts as the table form, and the application reports it with a hint.

The body of the table file needs no record block; what stands there is free text, for instance a description of the table. If a record block stands there nevertheless, it stays visible and carries the hint that its rows do not count as records: they appear in no query and are not checked, and the consistency check lists the block as a finding.

The database overview names «Table» or «Card index» in the column **«Storage»** and, for a card index table, the number of its cards, for instance «3 cards».

### What a card is

A card carries its identifier under `db-record` in its frontmatter, and next to it the fields of the table:

```yaml
---
db-record: r-00001
name: Ada Lovelace
born: 1815-12-10
---
```

A card belongs to the table through its location alone: it lies in the **same folder** as the table file. The name of the table file plays no part; if the file is renamed, the cards remain its own. Three limits apply:

- Documents in **subfolders** do not belong to it.
- **Files of the database** are not cards: the table file itself, further table files, form and query files and the fact sheet.
- A document **without identifier** is not a card. The consistency check reports it, as well as a setting `db-record` without a usable identifier; documents in the templates folder it does not report.

If **two card index tables lie in the same folder**, the consistency check reports this at both, and neither of them receives the documents of the folder; a folder therefore carries at most one card index table. A table in table form in the same folder does no harm. If two cards carry the same identifier, the check reports each of them. A field of the table may therefore not be called `db-record`, in any spelling: the application reports such a field when the table is opened and keeps it readable, but stores nothing in it; if it is renamed or deleted, the cards keep their identifier.

### Values in the frontmatter

The values of a card are read by the type of their column, exactly like the cells of a record block: a value that does not match its type is the same error as in a cell. Field names apply regardless of upper and lower case, a boolean stands as `true` or `false`, and a list becomes a text whose entries are separated by a comma and a space, because a column knows no multi-valued values. A reference stands in quotation marks, for instance `mentor: "[[Mary Somerville]]"`; without them the frontmatter reads a nested list, and the value is dropped. Further settings in the frontmatter, such as tags, remain ordinary properties of the document. A `%%` in a field value is not a private comment, because the frontmatter has none ([Inline constructs](inline.md), section «Comments»): the characters and the text between them belong to the value, and the search across the area finds it as a record match. Whatever is meant to stay private belongs in the free text below the frontmatter.

**Fields of the same name in a property profile.** A card is a document and can therefore also be assigned to property profiles. For the database only the definition of the table counts: a profile field of the same name is no database field and does not change how the value is read. If it has the same type as the column, everything stays quiet; if it has a different one, the consistency check names the field, the profile and both types.

### Queries and references

A record query names the card index table as its source like any other table, for instance `TABLE RECORDS name, born FROM "Authors"`, and reads the cards as rows. Condition, sorting, grouping and paths through reference fields apply as in the table form, and a card index table without cards yields the empty set. The search across the area also finds the field values of the cards as record matches.

A reference column whose `table` names a card index table reaches a card through its identifier or the value of its single-part key, as described in the section «Relationships between tables». A reference in the text holds likewise: `[[Authors#^r-00001]]`, the short form `[[Authors#^r-1]]` and the display form `[[Authors#^Ada Lovelace]]`.

**On the level of files** a card remains an ordinary document: a query over files lists it with its frontmatter as written, without interpretation by the table.

### Creating, changing and deleting

**«New card»** stands in the database overview in the row of every card index table, provided your role permits creating. The application asks for the key, which also becomes the name of the file, and creates the document `<key>.md` in the folder of the table, with the next identifier and a skeleton of all fields of the table, empty except for the key; the high-water mark `lastId` rises. The skeleton is created empty even if the table has further required fields: the requirement applies when changing, and until then the consistency check reports the empty field. If the table has no single-part key, the name becomes only the name of the file. Rejected are a name that is not a valid file name, a name under which a file already lies in the folder, and a key that is already taken; the status bar names the reason.

The command **«New card in the active card index table»** in the command palette acts on the table of the active document if that is a card index table or a document in its folder. A button **«New record»** does not exist at a card index table, and the command «New record in the active table» creates nothing in it; its message points to «New card».

**«Add as card»** stands at the finding about a document without identifier in the consistency check, and the command **«Add active document as a card»** acts on the active document. The application enters the next identifier as `db-record` and changes nothing else in the document; afterwards the check runs again. A document outside the folder, a file of the database and a document that already carries an identifier are not taken on.

**Changing through the database** rewrites only the lines of the changed fields in the frontmatter. Free text, links to attachments and other settings stay character for character, a missing setting is added as a new line, and a value that would be read differently without quotation marks stands in quotation marks. As in the table form, all rules of the table apply, and so does the comparison with the state read: if someone has changed the card in the meantime, the application does not save for the time being. If its frontmatter could no longer be read after the change, the application does not save and names the card. If a card cannot be found while documents with unreadable frontmatter lie in the folder of the table, the message names these documents.

**Deleting through the database** moves the card together with its change record file to the trash of the operating system. The deletion protection applies as for every record: a card that a reference column still points to cannot be deleted. What happens to its change records is described in the next section.

### Change records of a card

The change records of a card stand in a change record file of its own beside it, under its name with the extension `.mddl`: `Ada Lovelace.md` has `Ada Lovelace.mddl`. What the section «Change records» describes applies to it. It appears in no file list, is only appended to and moves along when you rename or move the card inside the application; merging follows the limits of the table, that is its setting `changeLog`. The page «Change records» of a record shows, for a card, the records from this file.

If a card is deleted through the database, its trail is not lost with it: before card and change record file go to the trash, the application appends the change records together with the deletion record to the change record file of the table file. The page «Change records» then shows them there, filtered by the identifier. A new card of the same name starts with an empty trail.

### The card in the editor and in the area panel

**When saving, the application checks the card**, whether you changed it in the editor or in the «Properties» sidebar and whether you save by hand, with «Save As» or through automatic saving. The check is the same as in the consistency check: a missing required value, a value that does not match its type or violates a field rule, a reference that hits no record, a violated rule under `checks` and a key that another card already carries. **The card is saved in every case**: the check rejects nothing and produces no change record. What it finds appears in three places:

- The **status bar** reports the number of findings after saving, with automatic saving only when the findings have changed.
- In the **«Properties»** sidebar, every affected field carries a hint whose tooltip names the finding.
- In **reading view**, the frontmatter line carries a mark with the number of findings on its right, whose tooltip names them all.

After the fix, hint and mark disappear with the next save. Until then the findings stand; if the application reloads the card after a change from outside, it discards them, and with the end of the session they are gone. A duplicate identifier, a profile field with a different type and a second card index table in the folder are still reported by the consistency check alone.

**Deleting in the area panel** takes the route of the database for a card, and the confirmation says so, with the name of the table. If another record refers to the card through a reference column, the deletion does not take place: the file stays untouched, its open document stays open, and the status bar names the card and the reason. Otherwise its change records pass to the table together with the deletion record, and the card goes to the trash with its change record file. If it is open and unsaved, the application first asks, as when closing, whether to save; “Cancel” deletes nothing. Its document closes only after the deletion. If something was typed into it after the prompt, it stays open as an untitled, unsaved document, and the status bar says so; saving asks for a new name. The same rules apply as when deleting through the database, including the permissions.

**Copying in the area panel** creates a new card through the database. Like every copy in the area panel, the copy gets the name of the original with a number appended, for instance `Ada Lovelace-1.md`, and the next identifier; its key is this name, and the other fields, other settings in the frontmatter and the free text come from the original. The change records of the original do not come along: the copy starts with its creation record in a change record file of its own. If the name is already taken as a file or as a key, the application takes the next number. If it rejects the creation for another reason, for instance because your role does not permit it, no copy is created, and the status bar names the reason.

**Renaming** changes only the name of the file, not the key. When a card is created or copied the two are the same; afterwards they may differ, and the consistency check does not report that. Identifier, display form and the references of the database depend on the frontmatter, not on the name of the file, and the change record file moves along. To change the key, change the field.

### Views on a card

A table in card form can name **views**: query files that the application shows below every card, for instance the books of an author. The list `views` on the top level of the container `db-table` names them by their name without extension, also with folders in front; they are compared as with the setting `form`.

```yaml
---
db-table:
  storage: cards
  fields:
    - name: name
      type: string
  key: name
  views:
    - Books by this author
---
```

The view itself is an ordinary query file (section «Query files»). It may lie in the folder of the cards, because a file of the database is not a card. In its query `this.` means the card below which it is shown:

```perspective-query
TABLE RECORDS pages FROM "Books" WHERE author = this.name SORT pages DESC
```

In **reading view**, every view stands below the frontmatter and before the free text, as a block with the label «View» and the name of the query file in its header line; a click on the name opens the query file. The block is a view: it cannot be edited, and nothing is written to the file of the card. The Live view shows no view. The result refreshes like any query when the data change; a saved change to the query file itself and a further view in the definition of the table appear on the open card without any further step.

**Opened on its own**, `this.` means the query file itself, as in every query file; the query above finds nothing there, because the file has no field `name`. The same holds for an embedding: if a card embeds the file with `![[Books by this author]]`, `this.` means the query file and not the card. Only the setting `views` makes the card the reference.

The database overview names the views of every table in the column **«Views»**. If there is no file or no query file for a name, it is struck through there, a hint appears among the issues, and below every card a message with its name appears in place of the view. While the area is still being read after it was opened, a view appears only the next time the card is drawn.

### Forms and click target of a card

**For a card, the document is the first view.** A record match of the search across the area, a record or a reference in the result of a query, in the Rendered, Split and Live views, and a reference in the text such as `[[Authors#^r-00001]]` open the document of the card in the active column, not its form. If the card cannot be determined, the click opens the form. For a table in table form, the form remains the target.

The form applies to a card index table as to any other: the default form, the list form over the card index table and the line items section of a form whose line items are cards. The row of a list form and that of a line items section still open the form of the record; a reference in one of their cells opens the document for a card. A click on a record in the consistency check also opens the form.

Two actions lead back and forth between document and form:

- In the form of a card, **«Open card»** stands in the header in place of «Show in table document» and opens its document in the active column. Like the action it replaces, it is offered only while reading and not for a new record.
- The command **«Open in form»** in the command palette opens the form of the card that is the active document. On any other document it cannot be chosen, nor while the area is still being read after it was opened. If the document is a card, the entry names the reason during this time, and an assigned keyboard shortcut reports it in the status bar.

### Limits of the card form

Saving, deleting, copying and renaming in the application know the card. So do workflows: their text and file commands do not change the fields of a card, delete and copy it through the database and stop where they would create or remove a record past the database (page [Workflows](workflows.md), section «Text commands and files of the database»). Other routes on which a document is written do not know it: replacing across the area, appending journal entries and events, moving the chapters of a book, importing a JSON Canvas file and every change outside the application, such as deleting in the file manager or editing with another editor. What happens to a card on these routes is checked by nobody at the moment of the change, it produces no change record, and deleting happens without deletion protection and without its change records going to the table. The consistency check finds the consequences, for instance a value against a rule, a reference that no longer hits a record, or a document without identifier. Saving in the editor of the application also only reports and produces no change record; a change to the frontmatter is noticed only by the next change through the database, which then does not save for the time being (section «Change records»). A file dragged or pasted in with the identifier `db-record` is not placed by the application in the folder of a card index table, because a card would otherwise come into being there without a check; a new card is created in the table itself.

## Changing the storage form

A table can be changed from the table form to the card form and back. The action **«Change storage form…»** in the row of the table in the database overview changes only the entry `storage` in the table file and writes a change record of the definition; it enters no schema step. **The change does not move any records.** They reach the new form by exporting and importing a CSV file (section «Exporting and importing data»), with their previous identifiers, so that links from other tables still hit. The update through a package never changes the storage form along; if it differs from that of the package, the preview of the update names it (section «Passing on a database»).

The way is the same in both directions:

1. Choose **«Change storage form…»** at the table. The dialog **«Change storage form»** shows the message described below and offers **«Export the table first…»**: use it to export the table as a CSV file.
2. Choose **«Change»**. From then on the previous records no longer count as part of the table until they are imported; **«Cancel»** changes nothing.
3. Choose **«Import CSV…»** at the table and the exported file, and set the checkbox **«Take over the identifiers from the file»** in the preview. Because the file carries the identifier column, the preview suggests the decimal point for its numbers (subsection «Regional notations»). Then choose **«Import»**.
4. Check the result: every record carries its previous identifier, and a link from another table points to the same record as before.
5. Remove the data of the old form, after changing to the table form the cards left behind, after changing to the card form the record block of the table file. The consistency check names them.

**The message before the change** gives the direction and the number of records that no longer count as part of the table until they are imported. When changing from the card form to the table form, **«What the table form does not keep is lost on import:»** follows with the number of cards per kind:

- cards with free text below the frontmatter;
- cards with block anchors;
- cards that a document links to;
- cards with links to attachments, counted as links to files that are not Markdown documents;
- cards whose file name differs from the key.

Instead of a number, «cannot be determined» appears for the links and the attachments if the index of the area is not ready, and for the file name if the table has no single-part business key. A link field of another record is no loss because it names the identifier. In both directions the message also says that the document history stays with the file it belongs to and that imported records do not bring it along, and it ends with the way as a whole.

**The change records are kept.** When changing from the card form to the table form, the action transfers the change records of every card into the change record file of the table, and the message gives the number of these cards; after importing, the view of the change records of a record shows these change records too. When changing to the card form, the change records stay in the change record file of the table, and the view of the change records of a record in card form shows, besides the change records of its card, also the older ones from its time as a table row.

The change is **refused** if your role may not change the definition of the table (`define`, section «Permissions»), if the table file has unsaved changes in an editor or if the entries of `db-table` are not written as a block with one entry per line, or if the change records of the cards cannot be read; the application gives the reason, and nothing is written. It is likewise refused if the table has a field named `db-record`, because this name is reserved for the identifier of the card; rename the field first (section «Changing fields later»). If the table has changed since the message, nothing is changed either, and the dialog shows the message with the new state.

**Via the editor:** whoever changes the entry `storage` in the frontmatter of the table file by hand and saves gets the prompt **«Table definition changed»** with the same message and the buttons **«Save»** and **«Cancel»**. «Cancel» is the default and does not save. After «Save» the same change record of the definition is written as with the action; if the same save also changes the field list so that values would slip, its prompt follows afterwards (section «Changing fields later»). **On this way the change records of the cards are not transferred**; the message says so, and they stay in the change record files of the cards. Replacing across the area does not change the entry: such a replacement does not take place and is listed in the report under «Not replaced», with the reason that it would change the storage form of the table and that the action in the database overview is there for that. If the same replacement also changes the field list so that values would slip, the report gives the reason of the shift and not that of the change.

## Changing fields later

The fields of a table can be changed even when it already holds records, without any value slipping or silently getting lost. Two ways lead there: the actions in the section **«Fields»** of the database overview, which change definition and data in one go, and saving a definition changed in the editor, which recognises the change and asks before values slip.

**In the table form, renaming leaves the data untouched and reordering carries it along; in the card form it is the other way round.** In the record block the cells stand for the fields in order: adding, reordering and deleting therefore change the cells of every record, renaming not a single one. A card carries every value under the name of its field: renaming and deleting therefore write every card that carries the field, adding and reordering none. The same action thus names different files in the preview depending on the form.

### The section «Fields» and the preview

In the database overview, the row of every table carries the action **«Fields»**. It opens the section «Fields of the table «…»» with one row per field, its type and the actions **«Move up»**, **«Move down»**, **«Rename»**, **«Change type»**, **«Delete»** and **«Make required»**; below it stands **«Add field»**. The same actions are available as commands in the command palette, such as «Rename field»; they open the section for the table of the active document.

**Every action first shows a preview** and writes only with **«Apply»**; «Cancel» leaves everything as it was. The preview names the number of affected records, the files that will be written, and how many existing records would violate a rule through the change that they meet so far; on top of that comes what the individual action names in particular. It is carried out completely or not at all, with exactly one change record and one schema step (subsections below). While the action runs, the definition is locked (section «Locks»).

An action is rejected if your role may not change the definition of the table (`define`, section «Permissions»), if one of the files it would write carries unsaved changes in an editor, if someone is currently editing a record of the table, or if the field list is not written as a block with one entry per line. The message names the reason, and nothing is written.

### Adding and reordering

**«Add field»** asks for name and type, for the position, «At the start» or after an existing field, and optionally for label and default value. A name that the table already carries in any spelling is rejected, as is `db-record` in any spelling, because the card carries its identifier under this name. **«Move up»** and **«Move down»** move a field by one position.

**A default value fills nothing by itself**, neither for a new record nor for existing records. If the new field carries one and the table holds records, the preview offers to copy it into the existing records; without that choice the new field stays empty everywhere.

A designed form file shows what its file names and does not follow a new field or a new order; the generated form of a table without its own form file shows every field in its position.

### Renaming

**«Rename»** asks for the new name. A change of the spelling alone is allowed too, for instance from `pages` to `Pages`; rejected are the name of another field in any spelling, the name `db-record` and the unchanged name. If a rule, a form or a query names the field in an expression, the new name must be readable there as a field name, that is, consist of letters, digits and underscore.

**Whatever names the field, the application carries along in the same go:** key, display form, rules and conditions of the own definition, placeholders and expressions of the forms, query files and list forms, query blocks in ordinary documents, `this.<Name>` in a view of a card index table and, in workflow files, the command lines that name the field (field-value pairs of the record commands and the placeholders `{{record:…}}` and `{{db:…}}`). A command line that names a table name carried by several tables of the area stays untouched. The preview names each of these places with file and line. Queries over files whose source is the folder of a card index table appear there under **«Possible places»**: they read the name as a property of a document, are not rewritten and are to be checked by hand. Files that could not be read are named separately in the preview. The values stay unchanged.

If a card already carries the new name as an entry of its own, the renaming does not take place, and the message names the card. If one of the named files has changed since the preview, the action is rejected as well; then the preview is to be opened again.

### Changing the type

**«Change type»** changes the type of a field **without rewriting any value**. A value that is invalid in the new type stays in place, is marked when read and does not count in derived results; the preview names how many there are. Settings of the field that do not fit the new type are dropped, and the preview names them. Only the table file is written.

When changing to a **record reference**, the target table must be given, and it must exist in the area. The preview then names the values that match no record of the target table. With the change, reference checking and deletion protection begin for the field (section «Relationships between tables»); when changing away from the record reference, they end. A change to the same type is rejected.

### Deleting

**«Delete»** removes a field together with its values from every record. The preview names the number of filled values, for a card index table the number of cards, the loss of the business key or the display form if the field carries them, the settings of the definition that name the field and are dropped with it, and the reference columns of other tables that point to the table through the key value.

**Forms and queries that name the field stay unchanged.** The preview names them, and after the deletion the consistency check reports each of these places. The change record of the definition keeps the removed values per record; they cannot be restored from it. The only field of a table cannot be deleted.

### Required field and advance notice

**Before a change takes effect, the preview says whom it affects:** it names the number of existing records that will then violate a rule they meet so far, counted with the same checks as when reading and in the consistency check.

**«Make required»** makes a field required and writes only the definition; no record is changed. The preview names how many existing records thereby become non-compliant. These records are marked when read, and whoever changes one of them through the form first has to enter the missing value. Rejected are a field that is already required and a boolean, because there an empty cell means «no».

### Saving a changed definition in the editor

Whoever changes the field list of a table file in the editor and saves receives the prompt **«Table definition changed»** as soon as values would then stand with another field or with none, or existing records would then violate a rule. Whether values slip depends on the storage form: in the table form they slip as soon as a position of the field list holds a different field than before, that is, with every changed order and with a field that is inserted or removed other than at the end; in the card form only with a renaming that changes more than the spelling. A field added or removed at the end in the table form asks because of the rules, since every record would otherwise lack a cell or have one too many. The prompt names the recognised changes and the number of affected records.

Depending on the situation, the prompt offers these ways:

- **«Run as schema change»** carries out the change like the section «Fields» and carries the data along; beforehand the window **«Preview of the schema change»** shows the same information as the preview there, with «Apply» and «Cancel». The way is offered only for exactly one change of the field list, that is, one reordering, one renaming, one removal or one insertion, if the rest of the file is unchanged; otherwise the prompt names the reason.
- **«Save text only»** saves the file without adjusting the data when values would slip; no schema step arises.
- **«Save»** saves when only rules are affected; the affected records are then marked when read.
- **«Cancel»** is the default: nothing is saved, and the document stays open with all its changes.

Without a prompt, for instance with a changed label or a field added in the card form, the application saves and writes the change record of the definition. **«Auto Save»** does not save a table file with a changed definition but asks in the status bar to save once by hand; other files it keeps saving. «Save As…» asks in the same way, measured against the state of the target. Area-wide replace does not ask: a replacement that would shift values is skipped and appears in the report under «Not replaced».

### Schema level and schema steps

The application records every change of the field list as a **schema step**: every action in the section «Fields», every «Run as schema change» and every save in the editor or area-wide replace that adds, reorders, renames, changes the type of, deletes or makes required a field. The steps stand numbered in the list `schemaSteps` at the end of the container `db-table`:

```yaml
db-table:
  fields:
    - name: title
    - name: pages
      type: number
  schemaSteps:
    - n: 1
      op: renameField
      from: length
      to: pages
```

A step names what happened and travels with the file; user and time are not in it but in the change record. «Save text only» enters no step, nor does a change of other settings such as a label or a default value. If a step cannot be entered because the list is faulty, the application saves anyway, writes the change record and says so in the status bar.

The highest number is the **schema level** of the table; without a list it is 0. The database overview names it per table in the column **«Schema level»**. Separate from it, the fact sheet carries the **schema version** (section «The fact sheet of the database»), a text of the author of the database that no step changes. **Opening or reading a file never applies a step**; the list describes how the definition came about. Its steps are applied only when updating through a package that brings an older copy of the same table up to the creator's revision (section «Passing on a database»).

### Definition changes

Every change to the definition of a table leaves exactly one **change record** in the change record file of the table file, on every way: in the section «Fields», when saving in the editor, with «Save As…» and with area-wide replace. For a card index table it stands at the table file, not at the cards. A merely different indentation produces none. If the change record fails, what was saved stays saved, and the status bar says so.

The action **«Definition changes»** in the row of every table of the overview shows these change records, the newest first, with the columns Time, User, Kind, Field and Scope. The actions of the section «Fields» appear there as «Field added», «Field moved», «Field renamed» with old and new name, «Field deleted» and «Made required»; the scope names the number of adjusted records or «Definition only», the schema step and, depending on the action, copied default values, invalid or removed values and non-compliant records. The list is read on the click; after a further change, another click fetches the new state.

### Limits

- Several changes of the field list in one save cannot be run as a schema change. Saved one by one or through the section «Fields», each remains possible.
- The target table of a record reference cannot be changed through «Change type», because the type stays the same.
- A deleted field cannot be restored; its values stand only in the change record.
- Only the update through a package brings an older copy of a table up to date (section «Passing on a database»). It brings definition, records and change records of the table up to date through the schema steps and brings along the forms and query files of the package in their new version; it does not bring up to date forms, queries, views and other documents of your own, and whatever then names an old name is reported by the consistency check.
- Renaming does not rewrite queries over files in the folder of a card index table.
- A required setting can only be set through the section «Fields», not removed.

## Exporting and importing data

The records of a table can be exported as a CSV file and imported from a CSV file. CSV is a simple text format that spreadsheets open and save: one line per record, the values separated by a delimiter. Both directions work for the table form and the card form alike.

### Exporting

In the database overview, the row of every table carries the action **«Export as CSV…»**. The command **«Export table as CSV file…»** in the command palette and the entry **File → More File Functions → Export → Database table as CSV…** do the same; these two first ask for the table. The dialog **«Export table as CSV file»** asks for the **delimiter**, semicolon, comma or tab, and for the checkbox **«Protect against formulas»**. **«Export…»** opens the save window, which suggests the name of the table with the extension `.csv` in the folder of the table. Cancelling in either window writes nothing.

The default delimiter is the list separator of the operating system if it is a semicolon or a comma (it is queried on Windows; on other systems and with any other character, the semicolon applies in regions with a decimal comma and in Switzerland and Liechtenstein, otherwise the comma).

**«Protect against formulas»** is preset. A cell that begins with `=`, `+`, `-` or `@`, a tab or a carriage return then gets a leading apostrophe so that a spreadsheet does not run it as a formula. This applies to every field name in the header line, to every value of a text or link field and to a value of any other field that is not a valid value of its type. Valid numbers, including negative ones such as `-5`, dates, times and true/false values stay unchanged, as do the identifier and its column. On import the application removes an apostrophe that stands before one of these characters in every cell, including the header line; a file of the application thus comes back unchanged.

**What the file contains:** a header line with `db-record` in the first column followed by the names of the fields in the order of the definition, and below it one line per record with its identifier in the first column. The values are in the storage notation, just as the table stores them: numbers with a decimal point, a date as `YYYY-MM-DD`, a time as `HH:MM`, a true/false value as `x` or empty. A multi-line text stands in quotation marks with its line breaks. The records follow the order of their files, in a card index table the file name of the cards; the free text of a card below its frontmatter is not part of the file. The file is written as UTF-8 with a marker at its start.

If a file of the table has unsaved changes, the application asks: **«Export saved state»** exports the saved state without these changes. A table with a field named `db-record` cannot be exported, because the name belongs to the identifier column; once the field is renamed, it works.

### Importing

The action **«Import CSV…»** in the row of a table, the command **«Import CSV file into a table…»** and the entry **File → More File Functions → Import → CSV file into database table…** import a CSV file into a table; command and menu entry first ask for the table. **Every accepted line becomes a new record**; importing does not change existing records.

Importing is refused before the file is even chosen if your role may not create records in the table (section «Permissions»), if a file of the table has unsaved changes or if the table has a field named `db-record`; the status bar gives the reason. A file over 5 MB is not imported. UTF-8 with or without a marker and UTF-16 with a marker are read; a file that is not valid UTF-8 is read as Windows-1252.

**Column mapping.** The first line of the file is the header line. Every column belongs to the field whose name it carries, regardless of upper and lower case and of spaces at the edges; the order of the columns is free. The column `db-record` carries the identifier, a column without a matching field is skipped, and a field without a column stays empty. If the first line names no field, names a name twice or if the quotation marks of the file are faulty, the file cannot be imported, and the preview says why.

**The preview writes nothing.** After the file is chosen, the dialog **«Import CSV file into a table»** shows the delimiter the application detected in the file, which can be changed, the **«Column mapping»**, the fields without a column and the number of lines that would be created and rejected, per reason with the first line numbers of the file. Every line is checked with the same checks as a record saved through the application: type, required entry, validation rules, business key, links and permission. A line with more or fewer cells than the header line is rejected as well. If two lines carry the same key, the first counts and the second is rejected. A link may point to another line of the same file if that line is accepted; if it is rejected, the link loses its target and its line is rejected too. **«Cancel»** closes the dialog, and nothing has been written.

**«Import»** creates all accepted lines in one go, in the order of the file and each with a change record; writing happens all or nothing. If the table has changed since the preview, nothing is imported, and the dialog shows the rebuilt preview with a sentence about it. While importing, the dialog cannot be closed; with a file close to the 5 MB limit it takes up to a minute. If importing fails before anything is written, for a reason that does not lie in the file, for example because the table is locked at the moment or an earlier change has not been fully written yet, the preview stays, the dialog gives the reason after «Not imported:», and a new attempt is possible. If importing is interrupted after writing has begun, «Import» is disabled, the dialog says that the application completes the operation by itself the next time the table is accessed, and «Cancel» becomes «Close»; do not import again then, but check the table afterwards.

**The report** then appears in the same dialog, **«Import report»**: the number of records created and of lines rejected, per reason with the first line numbers. **«Save rejected lines…»** writes the rejected lines to a CSV file of their own; the suggestion is the name of the source with the suffix `-rejected`, next to it. The file carries the header line of the source, every rejected line in its original wording and at the end the two columns «Line» and «Reason». After correction it can be imported again; importing skips the two additional columns because they name no field of the table.

### Regional notations

A file from a spreadsheet often carries values in the notation of its region. Importing brings them into the storage notation before checking:

- **Number:** according to the number format of the file. With «Decimal comma», `1.234,5` becomes `1234.5` and `1,5` becomes `1.5`; with «Decimal point», `1,234.5` becomes `1234.5`.
- **Date:** `DD.MM.YYYY` and `D.M.YYYY` become `YYYY-MM-DD`, for example `5.3.2026` becomes `2026-03-05`.
- **Time:** `H:MM` and `H:MM:SS` get the leading zero, for example `7:05` becomes `07:05`.
- **True/false value:** regardless of upper and lower case, `ja`, `wahr`, `true`, `yes`, `oui`, `vrai`, `sí`, `verdadero`, `sì`, `vero` and `1` become `x`, and `nein`, `falsch`, `false`, `no`, `non`, `faux`, `falso` and `0` become the empty value.

For these four types, spaces at the edges are dropped; a text keeps them.

**The preview determines the number format per file** from the cells of all number fields, in this order. If the file gives a clear hint, it applies, with the note «detected from the file»: a number like `1,5` or `0,125` points to the decimal comma, one like `1.5` or `0.125` to the decimal point; a number with a leading zero is never a number with thousands separators. If it gives no clear hint and carries the identifier column `db-record`, it comes from the application and «Decimal point» is suggested, with the note «file in the exchange format of the application»; if it contains a number like `1.234`, a line shows how it is read. If the identifier column is missing and the file contains a number that yields a different value depending on the format, such as `1.234`, or if the cells contradict each other, the preview suggests nothing: the choice **«Number format»** shows «Please choose», a line shows the example in both readings, and **«Import»** works only after the choice. Otherwise the format of the operating system region applies, with the note «according to the operating system region», for example for a file with whole numbers only. With contradicting cells a hint also appears below the choice. A different choice rebuilds the preview. Preview and report give the number of converted values of the created lines.

**Not recognised** are two-digit years such as `05.03.26`, dates with slashes such as `03/04/2026` and numbers with a plus sign, with spaces as thousands separators, with currency or percent signs and in exponent notation. Such values stay as they are, and their line is rejected if the value does not suit the type of the field. A converted date is checked afterwards: `31.02.2026` is rejected.

### Taking over the identifiers of the file

If the file carries a column `db-record`, the preview shows the checkbox **«Take over the identifiers from the file»**; it is not set. Without it every line gets a new identifier, and the column is skipped. With it every line gets the identifier from the file, with these exceptions:

- An identifier that a record of the table already carries rejects its line, as do an identifier in the wrong form and the second line with the same identifier.
- If the identifier belonged to a deleted record of the table, the line gets a new identifier, because the identifier of a deleted record is never issued a second time. This is recognised from the deletion record among the change records of the table.
- An empty cell in the column gives its line a new identifier.

The high-water mark `lastId` rises with the highest identifier taken over, and a new identifier lies above all existing and taken-over ones. The records still stand in the order of the file. Preview and report give the number of identifiers taken over and the number of lines that get a new identifier because of a deleted record.

### Importing into a card index table

In a table in card form, every accepted line becomes a new card in the folder of the table. Its file name is the display form value of the line, that is the field under `display` or, without this entry, the single-part business key:

- Slashes and characters that are not allowed in a file name, such as `:`, `*`, `?`, `"`, `<`, `>` and `|`, become `_`; spaces and dots at the edges are dropped.
- If the name is already taken in the folder or among the other lines of the same file, regardless of upper and lower case, `-2`, `-3` and so on is appended.
- If the display form is missing, the value is empty or it yields no valid file name, the card is named after its identifier, for example `r-00012`.

Preview and report list each of these deviations with line, value and file name. The business key comes solely from the file, never from the file name.

### Limits of CSV

- The file carries the values in the storage notation: numbers with a decimal point, a date as year-month-day. If a spreadsheet in a region with a decimal comma opens the file directly, it may interpret such values wrongly. Reliable is its way of importing a text or CSV file: there you state the delimiter and, for the number columns, the point as decimal separator, or you import the affected columns as text.
- **Back into the application:** a file from the application carries decimal points. The export of a table carries the identifier column and is therefore suggested with «Decimal point». The export of a datatable does not carry it; if it contains an ambiguous number such as `1.234`, the preview asks for the number format, and the right choice there is «Decimal point».
- The file carries values only: definition, validation rules, forms, queries and change records do not travel with it.
- A file in a single-byte character set other than Windows-1252 is still read as Windows-1252, and accented letters may arrive wrongly. Save such a file as UTF-8 beforehand.
- Importing removes the apostrophe before `=`, `+`, `-`, `@`, a tab or a carriage return in every file. A text from another source that deliberately begins with an apostrophe and one of these characters therefore loses its apostrophe.
- The application stores line breaks within a value uniformly: a carriage return from the file, alone or before a line feed, becomes an ordinary line break.
- A line break at the very end of a value is not kept in the last column of a table in table form: there it cannot be told apart from the blank line between two records. In every other column and within a text, every line break is kept.

## From the datatable to the database table

A [datatable](datatable.md) in a document can be turned into a database table, for example when the data grows or other files are to refer to its rows. The way leads through a CSV file:

1. Place the cursor in the datatable and choose **«Export datatable as CSV…»** in the command palette. Choose delimiter and protection as when exporting a table and save the file.
2. Create a table file whose fields carry the same names as the columns of the datatable, that is the column identifiers and not the custom headings (section «The table file»). The database overview exists only in a database area; if the area has no fact sheet yet, create one (section «The area as a database»).
3. Open **View → Database overview**, choose **«Import CSV…»** at the new table and select the saved file.
4. Check the preview: every column is mapped to a field, and no line is rejected. If the preview asks for the number format, choose «Decimal point», because the export always writes with a decimal point. Then choose **«Import»**.
5. Check the result: the report names the records created, and the record block of the table file shows every row of the datatable as a record.

The column types match the field types as follows:

| Column type of the datatable | Field type of the database table |
| --- | --- |
| `text` | `string`, for longer text also `multiline` |
| `number` | `number` |
| `date` | `date` |
| `time` | `time` |
| `boolean` | `boolean` |

Both store number, date, time and true/false value in the same notation; nothing is converted on the way. **Computed columns do not come along:** the file does not contain them, and the status bar names them after exporting. A database table carries no computed fields (section «Column types»); calculations are done in queries over the data. The aggregate row and the name of the datatable stay behind as well. A cell whose text does not suit the column type goes out with its text; if it still does not suit the field type after conversion, importing rejects its line with a reason.

## Passing on a database

A database can be passed on as a **package**: a single file with the extension `.em4db` that carries the definitions of the database and, by choice, its data and further documents of the area. The recipient imports the package into an area without a database. If the creator later exports a newer revision, the same import brings the recipient's database up to that revision without silently overwriting what the recipient has changed since. Exporting and importing require no permission of their own; updating does (subsection «Updating»).

### Exporting as a package

In the header of the database overview stands the action **«Export database as package…»**. The command of the same name in the command palette and the entry **File → More File Functions → Export → Database as package…** do the same, even without an open document. The database of the open area is exported; an area without a fact sheet or with more than one fact sheet cannot be exported.

The dialog **«Export database as package»** names under **«Always included»** what every package carries, and offers three choices:

- **«Include data»**: a check mark per table, plus «All» and «None». A table without a check mark travels with its definition and without records.
- **«Further documents and images»**: the documents and images of the area that do not belong to the database. Only files with a check mark travel along.
- **«Change records»**: «without change records», «with change records» or «with change records and replaced names» (subsection «Change records and replaced names»).

The dialog also names the schema version of the fact sheet, which exporting takes over unchanged, and the **revision** of the package. On the first export the database receives a permanent **identifier**. The application enters identifier and revision under `package` in the fact sheet (section «The fact sheet of the database»), and every further export raises the revision by one, with the same identifier. By the identifier the recipient's application recognises that a package belongs to its database, by the revision whether it is newer.

**«Export…»** first checks what would go into the package, with the consistency check (section «Consistency check»). This also reveals a link from a table with data to a table whose data does not travel along. If the check has findings, the dialog names them per table, with the sentence that a recipient may not be able to import the package, and the export happens only after **«Export anyway…»**. Then the save window opens and proposes the name of the database with the new revision and the extension `.em4db` in the folder above the area. Cancelling in this window writes nothing, not even to the fact sheet.

The saved state is exported. If a file of the database carries unsaved changes, the dialog says so, and they are missing from the package. Only the fact sheet must be saved beforehand, because exporting enters identifier and revision into it. If the package exceeds a limit of the package format, such as the number of files or their size, nothing is written; choosing fewer further documents, images or data then helps. If the package file cannot be written, the revision in the fact sheet is already assigned, and the next export receives the following one. The report **«Package exported»** names package file and revision, the number of tables with and without data, of records, of further documents and of images.

### What travels along

| Part | In the package |
| --- | --- |
| Fact sheet with roles and default role | always |
| Assignment of login names under `users` | never |
| Definition of every table including schema steps, also in card form | always |
| Records of a table, in card form its cards | by choice per table |
| Forms and query files of the database | always |
| Change records | by choice, only for tables whose data travels along |
| Further documents and images of the area | by choice per file |
| Lock folder, `Area_Database.mdda`, `Area_Package.mdda` and the other files of the application in the area | never |

The fact sheet travels without the assignment under `users`: the login names stay with the creator, roles and default role travel along. A package takes in no files other than documents and images.

### Importing a package

The action **«Import package…»** in the header of the overview, the command **«Import database package…»** and the entry **File → More File Functions → Import → Database package…** import a package into the open area. Command and menu entry are also available in an area without a database; that is the usual case, because exactly one database fits into an area. If the area already holds another database, the import is rejected. If its fact sheet carries the identifier of the package, the import becomes an update (subsection «Updating»).

The preview **«Import package»** names database, schema version, revision of the package and time of the export, the kind of change records, the roles and the default role, the files that are created and the records per table. **Nothing is written until you click «Import».** Only new files are created, existing ones stay unchanged: if the area already holds a file with a name from the package, nothing is imported. A document of the package matches every document of the same name in the area, in every folder and regardless of upper and lower case. Only the file `Area_Database.mdda`, in which the application counts its operations, is counted on if it already exists. The application stores a very large table in several files; the preview does not list its continuation files individually. If the name of a continuation file is already taken in the area, the import stops while writing, removes what it has created, as far as it is unchanged, and leaves the existing file unchanged. Equally rejected are a package whose records violate the rules of their table and a file that is not a readable package, for instance because it is damaged or carries a newer version of the package format. A package with values in a field named `db-record` is also rejected by the preview, because this name is reserved for the identifier of the card; the creator renames the field and exports the package again. The same applies to a package in which a follow-up file of a table would be left out. Hints of the check that do not prevent the import are named separately by the preview.

The assignment of login names does not come along: after the import nobody has a role of their own, not even you. The default role of the package applies to everyone; if it carries none, everyone may do everything. Whoever wants to update afterwards needs a role with `define` on all tables (subsection «Not locking yourself out»).

The import runs in three steps: first the files, then the records, last the roles. If entering the records fails, the application moves the created files to the trash, as far as they are unchanged. If an import remains incomplete, for instance after a crash or because the roles could not be set, a notice with the matching actions **«Undo import»**, **«Set roles of the package»** and **«Remove notice»** stands in the database overview ahead of everything else. As long as it stands, the area accepts no further package. If only the roles are missing, everyone may do everything in the area until then.

### Origin of delivered fields

Every field that a package delivers carries the entry `origin: package` in the definition; a field of your own carries none. The database overview names in the fact sheet block the line **«Origin»** with package, version, revision and time of the import, and the section «Fields» shows a delivered field with the mark **«delivered»**. The application records the delivered state in the file `Area_Package.mdda` in the root of the area; against it a later update recognises what you have changed yourself since. A delivered field can be changed like any other; when you rename it, change its type or delete it, the preview says that a later update of the package will report this change. Every delivered record that brings its identifier along receives on import a change record of the kind «Imported from package»; whatever stands before it the package has brought along.

### Updating

If the creator exports a newer revision, the recipient imports the new package the same way into the area in which the database lies. Because the fact sheet carries the identifier of the package, the dialog **«Update database»** opens. It names the revision of the package and the imported revision, new and renamed fields, new tables, the notices and the other changes. Nothing is written until you click **«Update»**. **An older or equal revision is not imported**, nor is a package whose schema steps do not continue the ones delivered earlier, because it is then no successor of the imported revision. Here too, the preview rejects a package with values in a field named `db-record` before anything is written (subsection «Importing a package»).

The update applies the schema steps added since the imported revision, in both storage forms and across all records. The following applies:

- **Fields of your own** in a delivered table stay with their data.
- **Changes of your own** to a delivered field are not silently overwritten. If the creator changes a point that you have changed yourself, or a field that you have deleted, a notice arises.
- A **field that the creator has removed** stays with you, including its data, as a field of your own.
- The **settings without a schema step**, such as label, default value, validation rule, editability, default form and views, and the **roles** follow one rule: not changed by you, the new setting comes; changed only by you, yours stays; changed by both, you decide. The assignment of login names stays unchanged.
- **Forms and query files** that you have not changed are replaced by the new version, and new ones are added. If you have rebuilt one, you choose between **«take the new version»**, the default, and **«keep my version»**; the other version then lies as a copy with an appended number in the same folder. If you keep your version, the next delivery reports it again. If a form lies beside as a copy, the preview names under «Default forms» which form is entered as the default form. A file that you have removed is not created again.
- A **table, form or query file that the creator has removed** stays with you, including its data, and is no longer updated. The fields of such a table keep the mark «delivered» in the section «Fields».
- **The storage form never changes along.** If yours differs from that of the package, the preview names it under «Further notes».

**The choice per notice.** Every notice names table, field and the affected aspect, such as name, type or required entry, and under **«Your choice»** **«do not adopt»** is preset: your state stays. **«adopt»** applies the creator's change, for a field you have renamed to the field under your name; it is offered only where that is possible without loss. For a field that you have deleted, only «do not adopt» can be chosen. What you do not adopt, every later update reports again, with the addition «Already reported earlier.», until you adopt it or the reason no longer applies. A notice about a field that you have deleted with a schema step is not repeated. If you have changed or removed a field without a schema step, for example by hand in the definition, the repetition may not occur. For the settings without a schema step and the roles, the update asks again only when the creator changes the same place once more. No notice stops the update.

**Equal field names.** If the creator brings a new field with a name that a field of your own already carries in the same table, only «do not adopt» can be chosen: the creator's new field does not come, and your field stays as it is. Preview and report name the case.

**Data comes only with new tables.** To a table that you already have, the update adds no record of the package; it adjusts its records only as far as a schema step requires, for instance when a field is renamed. A table that only the newer revision brings is created including its records; for that your role needs the permission `define` on it. If entering these records breaks off, a notice with the action **«Add records…»** stands in the overview, which asks for the package file of the same update.

**The required permission.** If the fact sheet carries roles, the update requires the permission `define` on all tables from your role, otherwise it writes nothing; without roles it is allowed. It is also rejected as long as a file of the database carries unsaved changes or a record or a definition of an affected table is being edited. An update takes effect entirely or not at all; if it is interrupted in the middle of writing, the application completes it at the next save or the next opening of the area. The report **«Database updated»** names the files written, the schema steps applied per table and, per notice, whether it was adopted.

### Change records and replaced names

Change records travel only by choice and only with tables whose data travels along. **«with change records»** passes them on unchanged; they name the persons and computers that made changes. **«with change records and replaced names»** puts a placeholder in place of every name of a person or computer in the entries for user and computer of the change records: two changes by the same person carry the same placeholder, and which name stands behind a placeholder is recorded nowhere in the package. Names in the field contents of the records and in the values **Before** and **After** of the change records are not replaced by the application; they travel along unchanged. Whoever does not want that removes them before the export or exports without change records and without the data concerned. The report names the number of replaced persons and computers. If a name cannot be replaced safely, for instance in a damaged change record or because it also stands in the change-record file outside these entries and values, nothing is written; the export is then possible without change records or with unchanged ones.

The placeholders are called `user-1`, `user-2` and so on for persons and `host-1`, `host-2` and so on for computers, numbered in the order of their first occurrence. They read the same in every language, and the recipient's view of the change records shows them as they are. The application assigns the mapping to the names anew at every export and records it nowhere, not even at the creator.

## The fact sheet of the database

A database describes itself in the container `db-database` in the frontmatter of a document of its own:

```yaml
---
db-database:
  name: Library
  description: Holdings, loans and readers of the house library
  schemaVersion: '1.0'
  fallbackLocale: en
---
```

- **`name`** and **`description`** are labels and therefore likewise possible as a mapping from language to text.
- **`schemaVersion`** is text and stands in quotation marks. Without them YAML would read `1.0` as a number, and the version `1.0` would become the version `1` on reading. The overview shows it in the fact sheet block in the row «Schema version», without a setting as «not specified». It is a text of the author of the database; the schema steps of a table do not change it.
- **`fallbackLocale`** is the language a label falls back to when it does not carry the language of the interface. Without it the first language occurring in the fact sheet itself applies.
- **`roles`**, **`defaultRole`** and **`users`** carry the roles of the database, the default role and the assignment of login names; the section «Permissions» describes them. Without them everything is allowed in the database.
- **`package`** carries with `id` and `revision` the identifier of the database as a package and the revision of the package exported last. The application enters both when exporting (section «Passing on a database»); by the identifier a recipient later recognises the update of their database.

Each of these settings can be missing on its own, and none is a prerequisite for the tables: every table carries its definition itself and stays fully interpretable even without a fact sheet.

## The area as a database

As soon as one document in the stock of an area carries the fact sheet, the application treats that area as a **database area**. You do not declare it separately: the fact sheet is the declaration. The statement thus stands in one place instead of two that could contradict each other.

A database area gets two things an ordinary area does not have.

**The overview of the database objects** answers in one place what lies in this area: the fact sheet with name and description, the tables each with the number of their fields, the query files, and the issues from reading the definitions, in plain words instead of as a code. It opens as a tab of its own, and nothing is edited in the overview itself; its actions lead into the form and into the checks. Three ways lead to it:

- **View → Database overview**,
- the **context menu of the area panel**,
- the **command palette**.

In an area without a database none of these ways is offered.

In the list of tables, the column **«Form»** names the form file of a table and stays empty for the generated form. In addition the overview carries four actions: **«Check consistency»** in the header for all tables, and in the row of every table **«New record»**, **«Check»** and **«Usage»**. What they do is described in the sections «Editing records in the form», «Consistency check» and «Usage of tables and records». The section **«Queries»** names every query file with its name and its location, the folder relative to the root of the area, and **«Open»** opens it like any document; if the area holds none, an explanatory sentence stands there. The issues also include the hints on form and query files, named after the file. The column **«Kind»** of the section «Queries» tells an ordinary «Query» from a «List form» and names the permitted actions for the latter; if it permits none, it reads «List form, read only». In the fact sheet block the overview also names the own role and, if the fact sheet carries roles, these too with their permissions, and below each table the permissions of the own role (section «Permissions»). The column **«Storage»** reads «Table» or «Card index», for a card index table with the number of its cards, and in its row the button «New card» stands instead of «New record» (section «Card form»). The column **«Views»** names the views of a table in card form, and a view without a query file is struck through there. Two further actions in the row of every table, **«Definition changes»** and **«Fields»**, and the column **«Schema level»** are described in the section «Changing fields later». The actions **«Export as CSV…»** and **«Import CSV…»** in the row of every table are described in the section «Exporting and importing data». The header also carries the actions **«Export database as package…»** and **«Import package…»**. After a package has been imported, the fact sheet block names the line **«Origin»** and the section «Fields» the mark **«delivered»**, and an incomplete import or outstanding records of an update stand as a notice ahead of everything else (section «Passing on a database»).

**The settings section «Database»** sits in the navigation group «Current area» (File → Settings… → Current area → Database; with a book open the group is called **Current book**, with a bookshelf open **Current bookshelf**). It shows the same information in short form, that is name and description of the database, the number of its tables and the number of issues, and it carries one option: **«Show the overview when the area is opened»**. If it is set, the overview opens by itself as soon as the area is bound. The option lives in the area file and travels with the area folder. In addition there is the field **«Name of the lock folder»**; it is described in the section «Locks».

In addition, the application keeps the small file `Area_Database.mdda` in the root of the area. It holds the current count of the operation identifiers, appears in no file list and travels with the area folder; there is nothing for you to do with it. If it is missing, the application recovers the count from the change records. After a package has been imported, the file `Area_Package.mdda` lies beside it with the delivered state, against which a later update compares; there is nothing to do with it either.

## Faulty settings

The lenient line of the house applies to the whole definition: a faulty **individual setting** is dropped and reported, the entry stays effective; a faulty **entry** is dropped, the remaining columns stay. The message names the place, that is the affected column, the faulty setting and what was expected in its stead.

The one exception is the **type**: a type outside the set above causes the whole entry to be dropped, because a column without an interpretable type is not a column.

A setting the application does not know is dropped individually with a hint and does no harm.

For the entry `changeLog` of the change records three faults of its own apply. If `changeLog` itself is not an object, this table keeps no limits of its own, and the application defaults apply. If `maxBytes` or `maxPerRecord` is neither a whole number above zero nor the word `unlimited`, that single entry is dropped, and its default applies. Each of these is reported; none is passed over silently.

The same lenient line applies to the validation rules and to the editability condition, rule by rule. An unusable rule under `check` or `checks` is dropped individually, and the other rules, the field and the table remain; reported are an entry that is neither text nor an object with `rule`, an invalid regular expression, an invalid expression, a field rule with a reference other than `value`, an unknown rule name and a rule under `checks` that names an unknown field. If `checks` is not a list, all rules under `checks` are dropped. An unusable setting `editable` is dropped as well, and the table stays editable. A message text that cannot be interpreted is dropped on its own; its rule or condition goes on checking. An unusable setting `editable` on a field is dropped as well, and the field stays editable. An exception to this line is a rule or condition that uses a formula of the [formula library](formula-library.md) while the extension «Formula library» is switched off: it is not dropped but stays and counts as not evaluable, a notice in the definition names the reason, a save that would have to check it is rejected, and an editability condition locks until the library is switched on again. In a form, a value placeholder with such a formula stays empty and marked, a conditional section stays hidden, and the form names the reason in its header.

The same lenient line applies to form files. If the container `db-form` names no table, or one that does not exist in the database, the file stays an ordinary document. Both cases stand among the issues of the overview; several form files of one table, by contrast, are not an issue but the case of the section «Several forms and the default form». A placeholder that is neither a field nor a value placeholder and a field name the table does not know stay as text, and a value placeholder with an invalid expression leaves its spot empty; the form reports all three with their line in its header, and the consistency check lists them as findings. A marker `{{end}}` without an open section is skipped, a section without `{{end}}` shows its content as if it were outside the section, and a section with an invalid condition stays hidden; the form reports these three, too, with their line in its header, and the consistency check lists them as findings. A marker that does not stand alone on its line is no marker and stays text as an unknown placeholder. If the setting `form` of the table definition names no form file, one that does not exist for this table, or the form file of another table, a notice stands among the issues of the overview, and the default form without the setting applies; the consistency check additionally lists the last two cases as findings at the table. A path that names no reference field of the table or no field of the target table leaves its spot empty and is reported with its line in the same way. For the line items section there are five cases: the named query file does not exist; it does not carry `editable: true`; the line items have no reference field to the table of the form; they have several, and `BY` names none of them; or the query names no single table or cannot be extended by the relation. In the second case the section stays read-only, otherwise empty; each case stands as a hint with its line in the place of the section, and the consistency check lists it as a finding of the form file.

The same lenient line applies to query files. If a document with the mark `db-query` carries no query block or several, it stays an ordinary document, and every block in it is evaluated. The overview still lists it in the section «Queries» and names the case among the issues, named after the file. The same line applies to the settings of a list form, setting by setting: an `editable` that is not a truth value counts as `false`; a `form` that names no name is dropped; an `allow` that is neither an action nor a list falls back to `update`, and an unknown word in it is dropped on its own. `form` or `allow` without `editable: true` have no effect, and any other setting in the container is passed over. If `form` names a form file that does not exist in the database or that belongs to a table other than the one of the query, a click on a row opens the default form of the table. Each of these cases stands as a hint among the issues of the overview.

The same soft line applies to roles, default role and assignment in the fact sheet. A role with an unknown table, an unknown operation or a setting on a table that is neither `all` nor a list counts as not set, and each of its errors is reported. A default role or an assignment that names no existing role likewise counts as not set, and the next rule of the section «Permissions» applies. All of these cases stand among the issues of the overview.

If a table holds records but no high-water mark `lastId` or one that is too low, the application still issues no identifier twice: a new record draws the next number above the highest existing identifier and then updates the high-water mark. The consistency check names the case as a hint.

The same soft line applies to the card form. A value of the setting `storage` other than `table` and `cards` counts as `table` and is reported with a hint. A setting `db-record` without a usable identifier does not make a document a card, and a record block in a card index table holds no records; the consistency check reports both. The setting `views` follows the same line: if it is not a list, it is dropped entirely, and an entry that is not a name is dropped on its own; both appear as a hint among the issues. If an entry names a file that does not exist or that is not a query file, a hint also appears among the issues, and below every card a message with its name appears in place of the view.

A stricter line applies to the list `schemaSteps`, because part of a sequence of steps is no sequence: if it is not a list or carries a faulty entry, it counts as unreadable as a whole. The column «Schema level» then shows «unreadable», a hint appears among the issues, and the actions in the section «Fields» refuse until the finding is fixed.

## Switching the database off

The entire database is an [internal extension](extensions.md) named «Database» in the category Tools and can be switched off with a single switch. It requires the [Property Profiles](property-profiles.md), because the shape of a table definition is described and checked through an internal profile; as long as the database is switched on, that basis therefore cannot be switched off.

When switched off, the following applies:

- The **record block stays an ordinary code block**, in the reading view, in edit mode and in the portable export. Its content stays readable; what is switched off is the display as a table, not the data.
- **Overview and settings section are dropped**, together with the access points in the view menu, in the context menu of the area panel and in the command palette. An overview that is already open stays until you close it, like any other system page.
- With the record block, its buttons **«Open record»** and **«New record»** are dropped, with the overview its actions **«Check consistency»**, **«Check»** and **«Usage»**, and the commands **«New record in the active table»** and **«Check database consistency»** disappear from the command palette. The **form** can thus no longer be reached either, and the application no longer supplies data to it, to the consistency check or to the usage.
- A **record query** no longer reads any table: it shows an empty list with the note that the extension is switched off, and no error message. The same applies to paths through reference fields, to hierarchies and to the tree.
- A **query file** stays an ordinary document: its query block is still evaluated, over records with the empty list and the note just described, and its section «Queries» goes away with the overview. A list form then shows no grid and offers no action.
- A **reference to a single record** is no longer marked as broken. Without definitions there is nothing to check it against, and a warning without a check would be a mere claim. A click opens the table file without jumping to the row instead of the form, and the suggestion list offers no records.
- The **search across the area yields no record matches**. Records stay excluded from the full text, because that boundary belongs to the table file and not to the switch; across the area, records then cannot be found.
- A **form** that was open on exit does not return at start. Its entry in the session rests and brings it back with the next start after switching on (section «After a restart»).
- **Roles, default role and assignment** stay mere frontmatter of the fact sheet, as does a setting `editable` on a field: there is no resolution and no check, not even when a changed definition is saved.
- A **table in card form** is no longer read as such: `storage` and `db-record` stay mere frontmatter, and the cards ordinary documents. With the overview «New card» is dropped, with the consistency check «Add as card», and the commands «New card in the active card index table» and «Add active document as a card» disappear from the command palette. When a card is saved, the application checks nothing, the area panel deletes it with the usual confirmation and copies it like any file, no views appear, and the command «Open in form» disappears from the command palette.
- With the overview, the section **«Fields»** and the list **«Definition changes»** are dropped, and the commands of the field actions disappear from the command palette. Saving a table file with a changed definition brings no prompt, no holding back by «Auto Save», no change record and no schema step.
- With the overview, the actions **«Export as CSV…»** and **«Import CSV…»** are dropped, the commands «Export table as CSV file…» and «Import CSV file into a table…» disappear from the command palette, and the entries «Database table as CSV…» and «CSV file into database table…» are missing from the File menu. The command «Export datatable as CSV…» remains because it belongs to the [datatable](datatable.md); it is dropped only when the datatable itself is switched off.
- With the overview, the action **«Change storage form…»** is dropped, and the change cannot be carried out. When a table file with a changed entry `storage` is saved, the application recognises nothing and asks nothing.
- With the overview, the actions **«Export database as package…»** and **«Import package…»**, the line «Origin» and the mark «delivered» are dropped. The commands «Export database as package…» and «Import database package…» disappear from the command palette, and the entries «Database as package…» and «Database package…» are missing from the File menu. Exporting, importing and updating therefore cannot be carried out; the entries `package` and `origin` and the file `Area_Package.mdda` stay untouched.
- **Nothing is written.** The application creates, changes and deletes no records, takes no lock and produces no change record; nor does it complete a save operation left unfinished while it is switched off.

**The files remain untouched.** Switching off takes away the interpretation, not the data: not a single character is changed, and switching it on brings everything back. The area index is rebuilt once in the process; in large holdings that takes a moment.
