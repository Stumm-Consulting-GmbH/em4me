# Events

Event management keeps **appointments, birthdays, anniversaries and project dates** right in the document: as an embedded event block with its own data rows or as an aggregation over frontmatter properties from the files of the area. Each entry shows the **time difference to today or, if an end is set, the span up to the end** in four tiers, plus milestones, yearly recurrence, filters, five additional views and links between events.

The feature belongs to the [internal extensions](extensions.md) ("Events") and requires the [Property Profiles](property-profiles.md) — as long as event management is enabled, that extension cannot be disabled. Disabled, the block remains a regular code block.

## Block structure

A code block with the language tag `perspective-events` contains optional header directives and data rows; the command "Insert event block" (via the command palette, a shortcut can be assigned in the settings) inserts an empty block at the cursor position:

````markdown
```perspective-events
| 2020-01-01 | | Project start Alpha | projekt | Kickoff note | | | | |
| 1990-03-10 | | Anna's birthday | geburtstag | | x | | | |
| 2024-11-11 | 2025-02-11 | Project phase | projekt | | | | | |
```
````

Rendered, the event table appears with category badges and the column "Difference to today or to the end":

```perspective-events
| 2020-01-01 | | Project start Alpha | projekt | Kickoff note | | | | |
| 1990-03-10 | | Anna's birthday | geburtstag | | x | | | |
| 2024-11-11 | 2025-02-11 | Project phase | projekt | | | | | |
```

Each data row carries nine cells in a fixed order:

| Cell | Field | Content |
|---|---|---|
| 1 | Date | date `YYYY-MM-DD` |
| 2 | End | optional date for time spans |
| 3 | Event | the event text (required) |
| 4 | Category | one of the eight category values |
| 5 | Notes | multi-line, line break as `\n` |
| 6 | yearly | `x` = yearly recurrence |
| 7 | Identifier | assigned automatically as soon as the entry is linked |
| 8 | Predecessor | identifier list, comma-separated |
| 9 | Successor | identifier list, comma-separated |

A `|` in the text is written as `\|`, a backslash as `\\`. Value problems of individual entries (missing or invalid date, end before start, unknown category) are **soft hints** — the entry stays visible. Structural errors of the block (unknown directive, too many cells) lock editing until the source is corrected.

## Field model: the internal profile

The event fields are defined as a fixed, **internal property profile** named `Ereignis`. It appears automatically in the profile resolution and in the profile list of the settings (marked, not editable) and works even without a configured profile folder. Details on the profile mechanics are on the [Property Profiles](property-profiles.md) page.

| Field | Type |
|---|---|
| `event-date` | Date |
| `event-end` | Date |
| `event-text` | Text |
| `event-category` | selection from the eight category values |
| `event-notes` | multi-line text |
| `event-recurring` | Boolean |
| `event-predecessors` | List |
| `event-successors` | List |

The eight category values are `geburtstag`, `todestag`, `jahrestag`, `jubilaeum`, `projekt`, `termin`, `erinnerung` and `sonstiges` — technical values in the source, displayed as localized names in colored badges. Each category has its own color, which the additional views use as well; an entry without a category carries the badge "None".

## Editing in the table

The table is directly editable in the split view, in live mode **and in the reading view** (manual pages and embeds stay read-only). Every commit writes back into the code block, as a single undo step.

- **Add**: a form row below the table; the event text is the required field, the 📅 symbol opens a calendar picker for the date fields. `Ctrl+Enter` adds the entry, "Reset" empties the form; only the "yearly" checkbox keeps its state.
- **Edit**: a double-click on the row or its pencil action opens the input fields; `Enter` commits, `Esc` discards.
- **Duplicate**: creates a copy of the entry at the end of the block, deliberately without links.
- **Delete**: after confirmation; links from other entries to the deleted one are cleaned up as well.

The notes field is multi-line, `Enter` starts a new line there. An end before the date is refused when adding and editing ("The end must be after the date."), the same day is allowed. If such an end is already in the source, it remains a soft hint.

If an event block is inside a quote, a callout (`> [!note]`), a list item or a definition list, a change made in the display is rejected with the message "Event block not unambiguously found in the source, change discarded". Such a block is changed in the source. In a container block (`::: note`, also as a neutral box) and in a multi-column block it stays usable.

### Time difference and yearly recurrence

The column "Difference to today or to the end" depends on whether an end is set:

- **With an end**, it shows the span from the date to the end, without a direction.
- **Without an end**, it shows the distance to today with the direction "past", "upcoming" or "today". The same applies if the end lies before the date.

Both appear in four tiers, by years, months, weeks and days, calculated to calendar accuracy. Parts with a value of zero are omitted, identical lines appear only once.

For yearly recurrence, the column "End" names the next occurrence with the age reached by then, for instance "2027-03-10 (37)", and below it the countdown in days, on the day itself "today!". If a jubilee year lies at most five years after this occurrence, a hint such as "40th in 3 years" appears as well. February 29 falls on March 1 in non-leap years.

### Milestones

Events report round distances as milestones: multiples of a thousand in days, multiples of a hundred in weeks, multiples of a hundred in months, full years as well as the jubilee years 10, 18, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90 and 100. If an end is set, the span up to the end counts, otherwise the distance to today.

## Sorting and filtering

A click on the column header sorts by date, end, event or category (another click flips the direction; the default is date descending, empty values sort to the end).

Above the display there is always a row with two controls:

- **Search** ("Search…"): searches text, notes, date, end as well as the name and identifier of the category; matches in text and notes are highlighted.
- "Sort by": the choice of "Date", "End time", "Event" or "Category" and a button for the direction. Both are the same sorting as on the column header and can be operated in the table only.

The filter button at the end of the view bar opens the panel "Advanced filters". It combines the category selection including "None", the time range with presets like "Today", "This week" or "Next 30 days", the extra filters "only with notes", "only recurring" and "only with duration" and the saved filters; "Reset all" clears everything including the search.

- The **time range** covers every entry whose span touches it, both limits included. Without an end the date counts, for yearly recurrence the original date.
- Below the search row, after "Filters:", there is **one mark per filter**, whose cross removes it individually: one per category, one for the time range and one per extra filter. The search gets no mark.
- Collapsing the panel only hides the controls, the filters keep working. The filter button then stays highlighted and shows the number of filters, not counting the search.
- **Below the display**, every view shows the number of entries, with a filter or a search in the form "3 of 12 entries"; the Dashboard always names the total.

Named filters can be saved together with the search text as a `filter:` directive in the block and applied again via the panel:

````markdown
```perspective-events
filter: Recurring := recurring=x
filter: Birthdays := categories=geburtstag; from=2026-01-01
| 1990-03-10 | | Anna's birthday | geburtstag | | x | | | |
```
````

The directive carries `Name := Key=Value` pairs, separated by `;`: `text`, `categories` (comma-separated, `none` = no category), `from`, `to` as well as the flags `notes`, `recurring` and `timespan` (`x` = on). A `;` in the value is written as `\;`.

### Shortcuts in the block

Three shortcuts apply while the focus is in the event block, for instance after a click into the block:

| Keys | Effect |
|---|---|
| `Ctrl+F` | moves the focus to the search of the block |
| `Ctrl+Shift+F` | opens the panel "Advanced filters" with the focus on the start of the time range |
| `Esc` | in the search field or with the panel open, resets all filters including the search and closes the panel |

While a row is being edited and in dialogs, `Esc` applies only there. Outside the block, `Ctrl+F` opens the search of the application, and `Ctrl+Shift+F` toggles focus mode. The three shortcuts of the block are fixed and do not follow a reassignment in the settings. In manual pages you can filter and search; named filters can be neither saved nor deleted there.

## Views

The toggle above the block switches between **Table, Dashboard, month calendar, week calendar, Timeline and Gantt**; the choice is written into the block as a `view:` directive (`table`, `dashboard`, `month`, `week`, `timeline`, `gantt`). Search and filter settings take effect in all views except the Dashboard.

Yearly recurring entries without an end appear in both calendars and in the Timeline at every occurrence in the period shown, never before their year of origin. When you switch views, these three views keep their position.

### Dashboard

```perspective-events
view: dashboard
| 1990-03-10 | | Anna's birthday | geburtstag | | x | | | |
| 2026-07-20 | | Workshop | termin | | | | | |
| 2026-08-30 | | Summer party | jahrestag | | x | | | |
```

The Dashboard summarises all entries of the block in four tiles; search and filters have no effect here:

- "Upcoming": the events from today up to 30 days ahead, grouped into "Today", "This week", "This month" and "Later".
- "Recently passed": the events of the last seven days, the most recent first.
- "Milestones": at most ten round values of the next ten years, namely round anniversaries for yearly recurrence and round day counts for all entries.
- "Statistics": total, count per category, and the oldest and the next event.

A click on a row switches to the table and opens the entry for editing there. If the block is read-only or another row is being edited, the click only jumps to the table row.

### Month and week calendar

In the **month**, each entry is a dot in the color of its category, the text appears as a tooltip on the dot. There are at most three dots per day, "+n" counts the others. A time span carries a dot on each of its days. On the days of the displayed month, the weekend and today are highlighted.

A click on a day opens the **day window** with all entries of that day: category, text, notes, time span and, for yearly recurrence, the original date. "Edit" jumps to the row in the table. The window closes via the cross, the button, a click beside it or `Esc`. It shows only entries that match the filters set.

The **week** names the calendar week with its period in the title and shows all entries of each day with text; yearly recurring ones carry the age, for instance "(37)". A click on an entry jumps to the table row, a click on the day label opens the day window.

### Timeline

The Timeline places the entries on a time axis with month columns, the current month is highlighted. Single dates and yearly occurrences appear as **dots**, time spans as **bars**, a line marks today. The period shown covers 3, 6 or 12 months; the arrows "Earlier" and "Later" move by this duration, "Today" returns to the current day. A click on a dot opens the day window, a click on a bar jumps to the table row.

### Gantt

The Gantt view places the events as bars on a shared time axis, one row per entry, sorted by date; the color comes from the category. An entry with an end becomes a bar across its duration. A past entry without an end is an **open bar** up to the today line: it fades out there without rounding and says "since YYYY-MM-DD" in its tooltip. An entry without an end from today on is a diamond at its date. Dashed lines connect predecessors and successors, a vertical line marks today.

```perspective-events
view: gantt
| 2026-07-06 | 2026-07-31 | Concept phase | projekt | | | e1 | | e2 |
| 2026-08-03 | 2026-09-11 | Implementation | projekt | | | e2 | e1 | |
| 2026-08-01 | | Approval | termin | | | | | |
```

The axis granularity follows the span: short spans show days, medium ones weeks, long ones months. The axis reaches at least to today. For a finer resolution, narrow the period with the filter. Yearly recurring events sit at their **original date** and carry the sign ↻. Next to the name, ★ shows a reached milestone; an arrow to the left gives the number of predecessors, an arrow to the right the number of successors. A click on a bar or a diamond jumps to the table row. Entries without a valid date appear in the table only. Bars cannot be dragged; dates are changed in the table view.

## Aggregation via frontmatter

Instead of its own data rows, the block can collect the events **from the files of the area**: a `query:` directive marks the aggregation, data rows are then not allowed. The base set is all area files whose assignment field names the `Ereignis` profile; the event data comes from their frontmatter fields (`event-date`, `event-text`, …).

````markdown
```perspective-events
query: WHERE event-category = 'geburtstag'
```
````

The query text uses the clause language of the [Perspective Query](frontmatter-query.md) (`FROM`, `WHERE`, comparisons, functions); an empty query collects all files with the `Ereignis` profile. Files in the [templates folder](templates.md) are excluded; the aggregation collects them only if `FROM` names the folder explicitly, for instance `FROM "Templates"`. Text values are in quotes (`'geburtstag'`) — a bare word would be a field reference.

- **Row click** opens the source file; the origin of each entry stays visible.
- **Editing writes back**: edits in the aggregated table land in the frontmatter of the source file, even if it is not open. If the source file is open with unsaved changes, a hint points there; if it was changed on disk in the meantime, nothing is written (conflict hint). If another path changes the file exactly while it is being written, the application reads it again and silently tries again, at most three times, before the same hint appears.
- **Limits**: adding and deleting do not exist in the aggregation — new event files arise as regular documents with the `Ereignis` profile. The aggregation needs an open area with an index.

## Links

Events can be chained as **predecessors and successors** — in the block via automatically assigned identifiers (cells 7 to 9), in the aggregation via the list fields `event-predecessors`/`event-successors` with file references. Both sides are always maintained together.

- **Display**: below the date there is an arrow to the left with the number of predecessors and an arrow to the right with the number of successors, each only if there are any. The tooltip lists the linked entries with date and text.
- **Jump**: a click on a number opens a small list of the linked entries, a click in it jumps to the entry.
- **Editing**: while a row is being edited, four buttons sit below the date: "← +" for "Set predecessor", "← n" for "Manage predecessors (n)", "→ +" for "Set successor" and "→ n" for "Manage successors (n)"; n is the current count, the tooltip names the function. When setting, a dialog with a filter field selects exactly one entry, "Add" applies it. When managing, "Remove" removes a link without asking. `Esc`, the cross and "Cancel" or "Close" close the dialog; a click beside the dialog does not close it.
- An entry cannot be linked to itself, nor twice in the same direction. Unsaved changes of the row being edited are kept when linking. The same display and the same dialogs apply in the aggregation.
- Identifiers arise only with the first link; duplicating carries over no links, deleting cleans up both sides.
- Links connect only entries of the same world — block entries among themselves or files among themselves, not across the boundary.
- Orphaned references (target deleted or renamed) appear in the list of linked entries with a soft hint.

## Previous behavior

The settings page "Events" (File → Settings… → Events, in the group "Extensions (internal)") contains the section "Previous behavior" with ten switches. By default all are off, and the description on this page applies. A switch that is on changes exactly one place, immediately and in all windows and documents; the documents themselves remain unchanged. The settings page appears only while the extension "Events" is enabled.

| No. | Switch | Effect when on |
|---|---|---|
| 1 | Previous time difference: calculate up to today even when an end is set | The column is called "Time difference" and calculates up to today even if an end is set, as do the milestones; the duration appears additionally in the column "End". |
| 2 | Previous format of the time difference: also show parts with a value of zero | The tiers also name parts with a value of zero. |
| 3 | Previous anniversary of February 29: on February 28 in non-leap years | The occurrence of a February 29 falls on February 28 in non-leap years. |
| 4 | Previous timeline: show events as a list by year and month | Instead of the time axis, the Timeline shows a list, grouped by year and month; a yearly recurring entry appears there once, at its next occurrence. |
| 5 | Previous dashboard: show the next ten events, apply filters, and jump to the row with a click | The Dashboard shows the next ten events, milestones and the category distribution; search and filters take effect, a click jumps to the table row. |
| 6 | Previous calendar: show entries with text in the month and limit the number of entries in the week | The month shows up to three entries with text per day, the week up to eight; a click on an entry jumps to the table row, there is no day window in the calendars. |
| 7 | Previous check for an end before the start: only show a hint, saving remains possible | An end before the date can be saved and carries a soft hint. |
| 8 | Previous category colors: use the EM4me colors | Badges and views use the colors of EM4me; the badge "None" is omitted. |
| 9 | Previous links: show a total count with a selection window | Instead of the separate numbers there is a chain sign with the total; a click on it opens a selection window with a search and toggles for predecessor and successor. |
| 10 | Previous Gantt view: show events without an end as a diamond and recurring ones at their next occurrence | Every entry without an end is a diamond, yearly recurring ones sit at their next occurrence, and the axis ends with the last entry. |

## Export

The portable export converts embedded event blocks into static tables with finished texts in the export language (without an end, the column "Difference to today or to the end" calculates as of the export time); aggregation blocks remain as a code block, because their content depends on the area.
