// 4T-000512 (Epic 3E-000092): HTML-Bausteine des `perspective-events`-Fence —
// interaktive Ereignis-Tabelle (Viewer-Pfad) und statische Portable-Tabelle.
//
// Arbeitsteilung (Muster perspective-datatable.js):
// - Datenmodell, Rechen-Kern und Fence-Format liegen im Ordner
//   src/shared/events/; dieses Modul baut ausschließlich HTML daraus.
// - Der Viewer-Pfad emittiert Struktur plus data-Attribute; alle
//   lokalisierten Texte füllt der Renderer (events-view.js) über data-i18n
//   bzw. die hier exportierten compose*-Helfer mit t(). Die zeitabhängige
//   Differenz-Spalte bleibt deshalb leer und trägt nur ihre Daten-Attribute
//   (data-ev-date/-end/-recurring) — der Stichtag kommt vom Container
//   (data-ev-today, gesetzt im Fence-Override von markdown.js).
// - Der Portable-Pfad schreibt fertige, sprach-aufgelöste Texte mit
//   Inline-Styles (kein Empfänger-CSS, keine Interaktivität); die Labels
//   reicht markdown.js als aufgelöste Map herein (Key-Fallback). Art 2
//   (query-Direktive) und Struktur-Fehler liefern null — der Fence bleibt
//   im Export unverändert (PO-Festlegung 2026-07-15, Präzedenz
//   perspective-query bzw. Datatable-Fehlerfall).
'use strict';

const { escapeHtml } = require('./slug.js');
const {
  spanDiff,
  entryTimeDiff,
  diffLineParts,
  recurrenceInfo,
  EVENT_CATEGORIES,
  parseIsoDate,
} = require('../events/events-core.js');
const {
  parsePerspectiveEvents,
  validateEventEntries,
  effectiveEventsView,
  EVENT_VIEWS,
} = require('../events/events-fence.js');
const { ganttRows, ganttAxis, ganttOffsets } = require('../events/events-views.js');
const { EVENTS_LEGACY_VORGABE } = require('../events/events-legacy.js');
// 4T-003289: kleine Bausteine (Kennzeichnung, Formular, Zeilen-Färbung).
const {
  notesHtml,
  badgeHtml,
  portableBadgeHtml,
  buildAddFormHtml,
  EDIT_TIP_HTML,
  diffLineKind,
  portableDiffLineHtml,
  portableMilestoneHtml,
  localTodayIso,
  eventChipHtml,
  countdownLabel,
  composeMilestoneText,
  resolveEventRef,
  linkNumbersHtml,
  ganttLinkCountHtml,
} = require('./perspective-events-parts.js');
// 4T-003286: Übersicht mit vier Kacheln.
const {
  buildEventsDashboardHtml,
  DASHBOARD_MILESTONE_HORIZON,
} = require('./perspective-events-dashboard.js');
// 4T-003287: Monats- und Wochen-Kalender.
const { buildEventsCalendarHtml } = require('./perspective-events-calendar.js');
// 4T-003285: Zeitachse, mit Schalter 4 die bisherige Liste.
const { buildEventsTimelineHtml } = require('./perspective-events-timeline.js');

// Ober-Grenze der gerenderten Einträge (Muster MAX_RENDER_ROWS der
// Datatable, dokumentierte Grenze statt virtuellem Scrolling): darüber
// zeigt der Viewer nur Kopf und Hinweis; der Portable-Export schreibt
// weiterhin alle Einträge.
const MAX_EVENT_RENDER_ROWS = 1000;

// --- Text-Komposition (gemeinsam für Viewer-Lokalisierung und Portable) -------------

// L ist ein Label-Resolver key -> Text (Renderer: t(); Portable: Label-Map
// mit Key-Fallback). Interpolation läuft über {n}-Ersetzung wie bei den
// übrigen platzhalter-tragenden Keys des Projekts.
function unitText(n, base, L) {
  return `${n} ${L(n === 1 ? `events.unit.${base}` : `events.unit.${base}s`)}`;
}

// Staffelungs-Zeilen; welche Anteile und Zeilen stehen, sagt diffLineParts im
// Rechen-Kern (4T-003282), hier kommen nur die Worte dazu.
function composeDiffLines(diff, L, legacy) {
  return diffLineParts(diff, legacy).map((parts) => diffLineText(parts, L));
}

function diffLineText(parts, L) {
  return parts.map(({ n, unit }) => unitText(n, unit, L)).join(', ');
}

// Spaltenkopf der Zeitdifferenz: Er nennt beide Bezüge, den Stichtag und das
// Ende (4T-003282); mit Schalter 1 gilt nur der Stichtag, also der alte Text.
function diffColumnKey(legacy) {
  return legacy && legacy.spanDiff ? 'events.column.diff' : 'events.column.diffOrEnd';
}

// Kompakte Spannen-Angabe (Zeitpunkt bis Ende) des Dauer-Zusatzes, den seit
// 4T-003282 nur noch Schalter 1 zeigt: Jahres-Staffel ohne Null-Anteile; ganz
// ohne Anteile bleibt "0 Tage".
function composeSpanText(span, L) {
  if (!span || !span.valid) return '';
  const t = span.tiers.years;
  const parts = [];
  if (t.years > 0) parts.push(unitText(t.years, 'year', L));
  if (t.months > 0) parts.push(unitText(t.months, 'month', L));
  if (t.weeks > 0) parts.push(unitText(t.weeks, 'week', L));
  if (t.days > 0 || parts.length === 0) parts.push(unitText(t.days, 'day', L));
  return parts.join(', ');
}

// Wiederkehr-Zeilen der Ende-Zelle (4T-003282): nächstes Vorkommen mit dem
// dann erreichten Alter, Countdown bzw. «heute!» und ein nahes Jubiläum.
// info kommt aus recurrenceInfo. Beim Ursprung in der Zukunft gibt es noch
// kein Alter, deshalb steht dort nur der Tag.
function composeRecurringLines(info, L) {
  if (!info) return [];
  const age = info.age > 0 ? ` ${L('events.recurring.age').replace('{n}', String(info.age))}` : '';
  const lines = [
    { kind: 'next', text: `${info.dateIso}${age}` },
    {
      kind: 'countdown',
      text: info.inDays === 0 ? L('events.recurring.now') : countdownLabel(info.inDays, L),
    },
  ];
  if (info.jubilee) {
    const { value, inYears } = info.jubilee;
    const key =
      inYears === 1 ? 'events.recurring.jubileeInYear' : 'events.recurring.jubileeInYears';
    const text = L(key).replace('{n}', String(value)).replace('{years}', String(inYears));
    lines.push({ kind: 'jubilee', text });
  }
  return lines;
}

// --- Viewer-HTML ----------------------------------------------------------------------

// Struktur-Fehler-Liste (Muster buildErrorsHtml der Datatable): Codes und
// Positionen als data-Attribute, lokalisierte Texte füllt events-view.js.
function buildEventsErrorsHtml(errors) {
  const out = [
    '<div class="pev-errors"><div class="pev-errors-title" data-i18n="events.errors.title">events</div>',
  ];
  for (const err of errors) {
    const line = Number.isFinite(err.line) && err.line > 0 ? err.line : '';
    const detail = escapeHtml(String(err.detail == null ? '' : err.detail));
    out.push(
      `<div class="pev-error-item" data-ev-code="${escapeHtml(err.code)}" ` +
        `data-ev-line="${line}" data-ev-detail="${detail}">` +
        `${escapeHtml(err.code)} [${line}]</div>`,
    );
  }
  out.push('</div>');
  return out.join('');
}

// Hinweis-Zellen-Zuordnung der weichen Wert-Hinweise (validateEventEntries).
const HINT_CELL = {
  missingDate: 'date',
  invalidDate: 'date',
  invalidEnd: 'end',
  endBeforeDate: 'end',
  missingText: 'text',
  unknownCategory: 'category',
};

function hintIconsHtml(codes) {
  return codes
    .map((code) => `<span class="pev-hint" data-ev-hint="${escapeHtml(code)}">⚠</span>`)
    .join('');
}

// Interaktive Ereignis-Tabelle: Struktur mit data-Attributen; die
// Differenz-Spalte bleibt leer (events-view.js rechnet und lokalisiert
// über den Container-Stichtag). Editier-Affordanzen sind immer im Markup
// und werden per CSS nur in editierbaren Kontexten sichtbar (Muster pdt).
// opts.aggregation (4T-000515): Art-2-Variante — keine Formularzeile, nur
// der Bearbeiten-Knopf, Zeilen tragen die Quell-Datei (data-ev-source,
// Herkunfts-Zeile, Titel-Fallback kursiv); Anlage/Duplizieren/Löschen
// gibt es in der Aggregations-Sicht nicht (Workshop-Punkt 5).
function buildEventsTableHtml(model, opts = {}) {
  const aggregation = !!opts.aggregation;
  const legacy = opts.legacy || EVENTS_LEGACY_VORGABE;
  const entries = model.entries || [];
  const truncated = entries.length > MAX_EVENT_RENDER_ROWS;
  // Titel-Fallback-Einträge (event-text leer, logischer Name greift)
  // erzeugen keinen missingText-Hinweis — der Fallback ist definiert.
  const hints = validateEventEntries(entries).filter(
    (h) => !(aggregation && h.code === 'missingText'),
  );
  const hintsByLine = new Map();
  for (const h of hints) {
    if (!hintsByLine.has(h.line)) hintsByLine.set(h.line, []);
    hintsByLine.get(h.line).push(h.code);
  }
  const out = ['<table class="pev-table">'];
  out.push('<thead><tr>');
  // data-ev-sort: Klick-Sortierung der Ansicht (4T-000513, events-editor.js);
  // Differenz- und Aktions-Spalte sind nicht sortierbar.
  out.push('<th class="pev-col-date" data-ev-sort="date" data-i18n="events.column.date">date</th>');
  out.push('<th class="pev-col-end" data-ev-sort="end" data-i18n="events.column.end">end</th>');
  out.push(
    '<th class="pev-col-category" data-ev-sort="category" data-i18n="events.column.category">category</th>',
  );
  out.push('<th class="pev-col-text" data-ev-sort="text" data-i18n="events.column.text">text</th>');
  out.push(`<th class="pev-col-diff" data-i18n="${diffColumnKey(legacy)}">diff</th>`);
  // Aktions-Spalte mit eigenem Kopf (PO-Befund C1: kopflose Spalte wirkte
  // wie ein Versehen); sichtbar nur in editierbaren Kontexten (CSS).
  if (!truncated) {
    out.push('<th class="pev-col-actions" data-i18n="events.column.actions">actions</th>');
  }
  out.push('</tr></thead>');

  if (!truncated && entries.length > 0) {
    out.push('<tbody>');
    entries.forEach((e, i) => {
      const codes = hintsByLine.get(e.line) || [];
      const cellHints = (cell) => hintIconsHtml(codes.filter((c) => HINT_CELL[c] === cell));
      const rowCls = aggregation ? 'pev-row pev-agg-row' : 'pev-row';
      const sourceAttr =
        aggregation && e.source
          ? ` data-ev-source="${escapeHtml(e.source.path)}" data-ev-mtime="${e.source.mtimeMs || 0}"`
          : '';
      out.push(`<tr class="${rowCls}" data-ev-row="${i}"${sourceAttr}>`);
      // 4T-003290: getrennte Zahlen der Vorgänger und Nachfolger unter dem
      // Zeitpunkt; mit Schalter 9 das bisherige Ketten-Zeichen neben dem Datum.
      const links = linkNumbersHtml(entries, e, legacy);
      out.push(
        legacy.links
          ? `<td class="pev-cell pev-date">${escapeHtml(e.date)}${links}${cellHints('date')}</td>`
          : `<td class="pev-cell pev-date">${escapeHtml(e.date)}${cellHints('date')}${links}</td>`,
      );
      out.push(`<td class="pev-cell pev-end">${escapeHtml(e.end)}${cellHints('end')}</td>`);
      out.push(
        `<td class="pev-cell pev-category">${badgeHtml(e.category, legacy)}${cellHints('category')}</td>`,
      );
      const textCls = e.textFallback ? 'pev-text-main pev-text-fallback' : 'pev-text-main';
      const sourceLine =
        aggregation && e.source
          ? `<div class="pev-source" data-i18n-title="events.agg.openSource">${escapeHtml(e.source.name)}</div>`
          : '';
      out.push(
        `<td class="pev-cell pev-text"><div class="${textCls}">${escapeHtml(e.text)}` +
          `${cellHints('text')}</div>${notesHtml(e.notes)}${sourceLine}</td>`,
      );
      out.push(
        `<td class="pev-cell pev-diff" data-ev-date="${escapeHtml(e.date)}" ` +
          `data-ev-end="${escapeHtml(e.end)}"${e.recurring ? ' data-ev-recurring="x"' : ''}></td>`,
      );
      // Der Knopf «Verknüpfen» der Aktions-Spalte gehört zum bisherigen
      // Auswahlfenster; ohne Schalter 9 pflegen die Dialoge der Bearbeitungszeile.
      const linkBtn = legacy.links
        ? '<button type="button" class="pev-link-btn" data-i18n-title="events.link.action" tabindex="-1">🔗</button>'
        : '';
      if (aggregation) {
        out.push(
          '<td class="pev-cell pev-actions">' +
            '<button type="button" class="pev-edit-btn" data-i18n-title="events.action.edit" tabindex="-1">✎</button>' +
            linkBtn +
            '</td>',
        );
      } else {
        out.push(
          '<td class="pev-cell pev-actions">' +
            '<button type="button" class="pev-edit-btn" data-i18n-title="events.action.edit" tabindex="-1">✎</button>' +
            linkBtn +
            '<button type="button" class="pev-dup-btn" data-i18n-title="events.action.duplicate" tabindex="-1">⧉</button>' +
            '<button type="button" class="pev-del-btn" data-i18n-title="events.action.delete" tabindex="-1">×</button>' +
            '</td>',
        );
      }
      out.push('</tr>');
    });
    out.push('</tbody>');
  }
  out.push('</table>');

  if (truncated) {
    // Sprachneutraler Fallback; lokalisiert der Renderer über data-ev-total.
    out.push(
      `<div class="pev-limit" data-ev-total="${entries.length}">` +
        `${entries.length} &gt; ${MAX_EVENT_RENDER_ROWS}</div>`,
    );
  } else if (!aggregation) {
    if (entries.length > 0) out.push(EDIT_TIP_HTML);
    out.push(buildAddFormHtml());
  }
  return out.join('');
}

// --- Zusatz-Ansichten (4T-000514) --------------------------------------------------------
// Dashboard, Monats-/Wochen-Kalender und Timeline als reine HTML-Builder
// über der gefilterten Index-Menge; das Dashboard nimmt seit 4T-003286 alle
// Einträge und nur mit Schalter 5 die gefilterten. L ist der Label-Resolver (Pipeline:
// aufgeloeste Sprachdatei-Map aus markdown.js; Client: t()); lang steuert
// die Intl-Monats-/Wochentags-Namen (Muster Kalender-Panel). Die Ansichten
// sind reine Darstellung ohne Schreib-Logik; Ereignis-Chips tragen
// data-ev-jump für den Sprung zur Tabellen-Zeile.
// 4T-003286: Das Dashboard steht in perspective-events-dashboard.js.
// 4T-003287: Der Kalender steht in perspective-events-calendar.js, Chip,
// Monatsname und Stichtag in perspective-events-parts.js.

// Ansichts-Umschalter (statisch, lokalisiert über data-i18n).
function buildEventsViewBarHtml(effective) {
  const out = ['<div class="pev-switcher" role="group">'];
  for (const v of EVENT_VIEWS) {
    out.push(
      `<button type="button" class="pev-viewbtn${v === effective ? ' active' : ''}" ` +
        `data-ev-viewbtn="${v}" data-i18n="events.view.${v}">${v}</button>`,
    );
  }
  out.push('</div>');
  return out.join('');
}

// Gantt (4T-000722): Balken-Diagramm über einer gemeinsamen Zeitachse.
// Zeilen-Modell, Achse und Prozent-Positionen kommen aus events-views.js;
// dieses Modul setzt nur Struktur, Beschriftung und Inline-Positionen.
// Balken und Rauten sind Ereignis-Chips wie in den übrigen Zusatz-
// Ansichten, tragen also Kategorie-Farbe, Titel und data-ev-jump aus
// derselben Quelle.

// Beschriftung einer Gitter-Marke je Achsen-Einheit (Muster der übrigen
// Intl-Helfer; Fallback ist der ISO-Tag).
const GANTT_TICK_FORMATS = {
  day: { day: 'numeric' },
  week: { day: '2-digit', month: '2-digit' },
  month: { month: 'short', year: '2-digit' },
};

function intlTickLabel(lang, iso, unit) {
  const parts = parseIsoDate(iso);
  if (!parts) return iso;
  try {
    return new Intl.DateTimeFormat(lang || 'de', {
      ...(GANTT_TICK_FORMATS[unit] || GANTT_TICK_FORMATS.month),
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(parts.y, parts.m - 1, parts.d)));
  } catch {
    return iso;
  }
}

function pct(value) {
  return Math.round(value * 10000) / 10000;
}

// Label-Spalte einer Zeile: Text, Wiederkehr-Markierung, Meilenstein-Stern
// (Texte im Titel, damit die Spalte schmal bleibt) und Verknüpfungs-Zähler.
function ganttLabelHtml(model, row, todayIso, L, legacy) {
  const e = model.entries[row.index];
  const textCls = e.textFallback ? 'pev-gantt-name pev-text-fallback' : 'pev-gantt-name';
  const name = e.text || e.date;
  // Titel auch am Namen: die Spalte kürzt lange Texte mit Auslassung.
  const bits = [`<span class="${textCls}" title="${escapeHtml(name)}">${escapeHtml(name)}</span>`];
  // 4T-003293: Gekennzeichnet ist jeder Wiederkehrende an seinem Ursprung;
  // mit Schalter 10 wie bisher nur der auf das nächste Vorkommen verschobene.
  if (row.recurring) {
    const markKey = row.shifted ? 'events.gantt.recurring' : 'events.gantt.recurringOrigin';
    bits.push(`<span class="pev-gantt-mark" title="${escapeHtml(L(markKey))}">↻</span>`);
  }
  const { milestones } = entryTimeDiff(e, todayIso, legacy);
  if (milestones.length > 0) {
    const text = milestones.map((m) => composeMilestoneText(m, L)).join(' · ');
    bits.push(`<span class="pev-milestone-badge" title="${escapeHtml(text)}">★</span>`);
  }
  bits.push(ganttLinkCountHtml(model.entries, e, L, legacy));
  return `<div class="pev-gantt-label">${bits.join('')}</div>`;
}

// Position einer Zeile auf der Achse; ein offener Balken endet an der
// Heute-Linie (4T-003293), damit setzen auch die Verbindungslinien dort an.
function ganttRowOffsets(axis, row) {
  return ganttOffsets(axis, row.startIso, row.endIso, { open: row.open });
}

// Hinweistext eines Balkens oder einer Raute: Name und Zeitraum; der offene
// Balken nennt statt eines Endes «seit JJJJ-MM-TT» (4T-003293). Der Name kommt
// aus dem Dokument und wird beim Einsetzen in das Attribut escaped.
function ganttChipTitle(e, row, L) {
  const name = e.text || e.date;
  if (row.open) return `${name} · ${L('events.gantt.since').replace('{date}', row.startIso)}`;
  return `${name} · ${row.endIso ? `${row.startIso} – ${row.endIso}` : row.startIso}`;
}

// Overlay über der Zeit-Fläche: Heute-Linie und Abhängigkeits-Linien vom
// Balken-Ende des Vorgängers zum Balken-Anfang des Nachfolgers. Prozent-
// Koordinaten brauchen keine Messung im DOM; die erste Fassung verzichtet
// bewusst auf Pfeilspitzen und Kollisions-Optimierung.
function ganttOverlayHtml(model, rows, axis, todayIso, L) {
  const parts = [];
  if (todayIso >= axis.fromIso && todayIso <= axis.toIso) {
    const off = ganttOffsets(axis, todayIso, null);
    if (off) {
      const x = pct(off.leftPct + off.widthPct / 2);
      parts.push(
        `<line class="pev-gantt-today" x1="${x}%" y1="0" x2="${x}%" y2="100%">` +
          `<title>${escapeHtml(L('calendar.today'))}</title></line>`,
      );
    }
  }
  const rowByIndex = new Map();
  rows.forEach((row, i) => rowByIndex.set(row.index, i));
  const yOf = (i) => pct(((i + 0.5) / rows.length) * 100);
  rows.forEach((row, i) => {
    const e = model.entries[row.index];
    for (const ref of e.predecessors || []) {
      const predIndex = resolveEventRef(model.entries, ref);
      const predRow = rowByIndex.get(predIndex);
      if (predRow === undefined) continue;
      const from = ganttRowOffsets(axis, rows[predRow]);
      const to = ganttRowOffsets(axis, row);
      if (!from || !to) continue;
      parts.push(
        `<line class="pev-gantt-link" x1="${pct(from.leftPct + from.widthPct)}%" ` +
          `y1="${yOf(predRow)}%" x2="${pct(to.leftPct)}%" y2="${yOf(i)}%"></line>`,
      );
    }
  });
  if (parts.length === 0) return '';
  return `<svg class="pev-gantt-overlay" aria-hidden="true">${parts.join('')}</svg>`;
}

// Ohne Angabe gilt wie in Tabelle und Kalender die Vorgabe der Schalter.
function buildEventsGanttHtml(
  model,
  indices,
  { todayIso, L, lang, legacy = EVENTS_LEGACY_VORGABE },
) {
  const today = todayIso || localTodayIso();
  const rows = ganttRows(model.entries, indices, today, legacy);
  if (rows.length > MAX_EVENT_RENDER_ROWS) {
    return (
      `<div class="pev-gantt"><div class="pev-limit" data-ev-total="${rows.length}">` +
      `${rows.length} &gt; ${MAX_EVENT_RENDER_ROWS}</div></div>`
    );
  }
  // 4T-003293: Die Achse reicht mindestens bis heute; Schalter 10 lässt sie
  // wie bisher mit dem letzten Eintrag enden.
  const axis = ganttAxis(rows, legacy.gantt ? null : today);
  if (!axis) {
    return `<div class="pev-gantt"><div class="pev-dash-empty">${escapeHtml(
      L('events.view.empty'),
    )}</div></div>`;
  }
  const out = [`<div class="pev-gantt" data-ev-gantt-unit="${axis.unit}">`];
  out.push('<div class="pev-gantt-head"><div class="pev-gantt-corner"></div>');
  out.push('<div class="pev-gantt-axis">');
  for (const tick of axis.ticks) {
    const off = ganttOffsets(axis, tick.iso, tick.endIso);
    if (!off) continue;
    out.push(
      `<span class="pev-gantt-tick" style="left: ${off.leftPct}%; width: ${off.widthPct}%">` +
        `${escapeHtml(intlTickLabel(lang, tick.iso, axis.unit))}</span>`,
    );
  }
  out.push('</div></div>');
  out.push('<div class="pev-gantt-body">');
  for (const row of rows) {
    const e = model.entries[row.index];
    const off = ganttRowOffsets(axis, row);
    if (!off) continue;
    const style =
      row.kind === 'bar'
        ? `left: ${off.leftPct}%; width: ${off.widthPct}%`
        : `left: ${pct(off.leftPct + off.widthPct / 2)}%`;
    out.push('<div class="pev-gantt-row">');
    out.push(ganttLabelHtml(model, row, today, L, legacy));
    out.push('<div class="pev-gantt-track">');
    out.push(
      eventChipHtml(model, row.index, {
        kind: row.kind === 'bar' ? 'gantt-bar' : 'gantt-point',
        cls: row.open ? 'pev-chip-gantt-open' : '',
        label: ' ',
        title: ganttChipTitle(e, row, L),
        style,
      }),
    );
    out.push('</div></div>');
  }
  out.push(ganttOverlayHtml(model, rows, axis, today, L));
  out.push('</div></div>');
  return out.join('');
}

// Innen-HTML des Platzhalter-Containers (der Container selbst mit den
// data-ev-Attributen entsteht im Fence-Override von markdown.js).
// opts: todayIso (Stichtag), lang (Intl-Namen), labels (aufgeloeste
// Sprachdatei-Map fuer die Zusatz-Ansichten; Fallback Key-Name). Die
// wirksame Ansicht kommt aus der view:-Direktive; der Client baut die
// Zusatz-Ansichten bei Filter-/Navigations-Aenderungen mit t() neu
// (events-editor.js), die Pipeline liefert den initialen Stand.
// 4T-003294 (Epic 3E-000504): opts.legacy ist der Stand der Schalter
// «Bisheriges Verhalten» (src/shared/events/events-legacy.js); die
// Bau-Funktionen der Ansichten bekommen ihn neben dem Stichtag.
function renderPerspectiveEventsViewer(content, opts = {}) {
  const model = parsePerspectiveEvents(content);
  if (model.errors.length > 0) return buildEventsErrorsHtml(model.errors);
  if (model.query !== null) {
    // Art 2 (Aggregation): Platzhalter, den der Aggregations-Renderer
    // (4T-000515) über das data-Attribut befüllt.
    return (
      `<div class="pev-aggregation" data-ev-query="${escapeHtml(model.query)}">` +
      '<span class="pev-agg-pending" data-i18n="events.aggregationPending">events</span></div>'
    );
  }
  const labels = opts.labels || {};
  const L = (key) => (typeof labels[key] === 'string' ? labels[key] : key);
  const effective = effectiveEventsView(model);
  const todayIso = opts.todayIso || localTodayIso();
  const allIndices = model.entries.map((_, i) => i);
  const legacy = opts.legacy || EVENTS_LEGACY_VORGABE;
  const viewOpts = { todayIso, L, lang: opts.lang || 'de', legacy };
  const out = [buildEventsViewBarHtml(effective)];
  out.push(`<div class="pev-display" data-ev-display="${effective}">`);
  if (effective === 'dashboard') {
    out.push(buildEventsDashboardHtml(model, allIndices, viewOpts));
  } else if (effective === 'month' || effective === 'week') {
    out.push(buildEventsCalendarHtml(model, allIndices, { ...viewOpts, mode: effective }));
  } else if (effective === 'timeline') {
    out.push(buildEventsTimelineHtml(model, allIndices, viewOpts));
  } else if (effective === 'gantt') {
    out.push(buildEventsGanttHtml(model, allIndices, viewOpts));
  } else {
    out.push(buildEventsTableHtml(model, { legacy }));
  }
  out.push('</div>');
  return out.join('');
}

// --- Portable-HTML -----------------------------------------------------------------

// Statische Ereignis-Tabelle mit Inline-Styles für den Portable-Export
// (PO-Festlegung 2026-07-15: Art 1 mit Staffelung zum Export-Stichtag;
// Art 2 und Struktur-Fehler bleiben unverändert -> null). labels ist die
// von markdown.js aufgelöste Key->Text-Map (Fallback ist der Key).
// 4T-003294: opts.legacy trägt auch hier den Stand der Schalter.
function convertPerspectiveEventsBlockToHtml(content, opts = {}) {
  const model = parsePerspectiveEvents(content);
  if (model.errors.length > 0 || model.query !== null) return null;
  const todayIso = opts.todayIso || localTodayIso();
  const legacy = opts.legacy || EVENTS_LEGACY_VORGABE;
  const labels = opts.labels || {};
  const L = (key) => (typeof labels[key] === 'string' ? labels[key] : key);
  const th = (key) => `<th scope="col" style="text-align: left;">${escapeHtml(L(key))}</th>`;
  const out = ['<table>'];
  out.push('<thead><tr>');
  out.push(th('events.column.date'));
  out.push(th('events.column.end'));
  out.push(th('events.column.category'));
  out.push(th('events.column.text'));
  out.push(th(diffColumnKey(legacy)));
  out.push('</tr></thead>');
  if ((model.entries || []).length > 0) {
    out.push('<tbody>');
    for (const e of model.entries) {
      out.push('<tr>');
      out.push(`<td>${escapeHtml(e.date)}</td>`);
      // Ende-Zelle mit Wiederkehr-Zeilen und Dauer-Zusatz wie die interaktive
      // Sicht.
      const endLines = eventEndLines(e, todayIso, L, legacy).map(
        ({ text }) => `<span style="opacity: 0.7; font-size: 0.85em;">${escapeHtml(text)}</span>`,
      );
      out.push(`<td>${[escapeHtml(e.end), ...endLines].filter(Boolean).join('<br>')}</td>`);
      out.push(`<td>${portableBadgeHtml(e.category, L, legacy)}</td>`);
      let textInner = escapeHtml(e.text);
      if (e.notes) {
        textInner += `<br><span style="opacity: 0.7; font-size: 0.85em;">${escapeHtml(
          e.notes,
        ).replace(/\n/g, '<br>')}</span>`;
      }
      out.push(`<td>${textInner}</td>`);
      out.push(`<td>${portableDiffCellHtml(e, todayIso, L, legacy)}</td>`);
      out.push('</tr>');
    }
    out.push('</tbody>');
  }
  out.push('</table>');
  return out.join('');
}

// Inhalt der Differenz-Zelle für Anzeige und Export: Richtung nur beim Abstand
// zum Stichtag (eine Spanne hat keine), Staffelungs-Zeilen mit ihrer Art
// (4T-003289, diffLineKind), Meilensteine.
function eventDiffContent(entry, todayIso, L, legacy = EVENTS_LEGACY_VORGABE) {
  const content = entryTimeDiff(entry, todayIso, legacy);
  const { isSpan, diff, milestones } = content;
  if (!diff.valid) return { direction: '', lines: [], milestones: [] };
  const rows = !isSpan && diff.direction === 'today' ? [] : diffLineParts(diff, legacy);
  return {
    direction: isSpan ? '' : L(`events.diff.${diff.direction}`),
    lines: rows.map((parts) => ({
      text: diffLineText(parts, L),
      kind: diffLineKind(parts, content, legacy),
    })),
    milestones: milestones.map((m) => `★ ${composeMilestoneText(m, L)}`),
  };
}

// Zusatz-Zeilen der Ende-Zelle für Anzeige und Export: die Wiederkehr und, nur
// mit Schalter 1, die Dauer.
function eventEndLines(entry, todayIso, L, legacy = EVENTS_LEGACY_VORGABE) {
  const lines = composeRecurringLines(recurrenceInfo(entry, todayIso, legacy), L);
  const span = legacy.spanDiff ? spanDiff(entry.date, entry.end) : null;
  if (span && span.valid && !span.invalidOrder) {
    lines.push({ kind: 'span', text: `${L('events.span.label')}: ${composeSpanText(span, L)}` });
  }
  return lines;
}

function portableDiffCellHtml(entry, todayIso, L, legacy) {
  const content = eventDiffContent(entry, todayIso, L, legacy);
  const parts = content.lines.map(portableDiffLineHtml);
  if (content.direction !== '') {
    parts.unshift(`<span style="opacity: 0.7;">${escapeHtml(content.direction)}</span>`);
  }
  for (const text of content.milestones) parts.push(portableMilestoneHtml(text, legacy));
  if (parts.length === 0) return '';
  return `<span style="font-size: 0.85em; white-space: nowrap;">${parts.join('<br>')}</span>`;
}

// Label-Keys, die der Portable-Pfad braucht (markdown.js löst sie gegen
// die i18n-Sprachdatei auf; Reihenfolge ohne Bedeutung).
const PORTABLE_EVENT_LABEL_KEYS = [
  'events.column.date',
  'events.column.end',
  'events.column.category',
  'events.column.text',
  'events.column.diff',
  'events.column.diffOrEnd',
  'events.span.label',
  'events.diff.past',
  'events.diff.future',
  'events.diff.today',
  'events.unit.day',
  'events.unit.days',
  'events.unit.week',
  'events.unit.weeks',
  'events.unit.month',
  'events.unit.months',
  'events.unit.year',
  'events.unit.years',
  'events.milestone.days',
  'events.milestone.weeks',
  'events.milestone.months',
  'events.milestone.years',
  'events.milestone.jubilee',
  'events.recurring.today',
  'events.recurring.inDay',
  'events.recurring.inDays',
  'events.recurring.now',
  'events.recurring.age',
  'events.recurring.jubileeInYear',
  'events.recurring.jubileeInYears',
  ...EVENT_CATEGORIES.map((c) => `events.category.${c}`),
  // 4T-000514: Zusatz-Ansichten (Pipeline-seitige Lokalisierung; der Client
  // baut mit t() neu). calendar.* sind die bestehenden Kalender-Keys.
  'events.category.none',
  'events.category.noneBadge',
  'events.view.empty',
  'events.dashboard.upcoming',
  'events.dashboard.milestones',
  'events.dashboard.reached',
  'events.dashboard.categories',
  'events.dashboard.empty',
  'events.dashboard.noMilestones',
  // 4T-003286: Kacheln der Übersicht.
  'events.dashboard.card.upcoming',
  'events.dashboard.card.recent',
  'events.dashboard.card.stats',
  'events.dashboard.group.today',
  'events.dashboard.group.week',
  'events.dashboard.group.month',
  'events.dashboard.group.later',
  'events.dashboard.tomorrow',
  'events.dashboard.yesterday',
  'events.dashboard.daysAgo',
  'events.dashboard.ageShort',
  'events.dashboard.birthday',
  'events.dashboard.anniversary',
  'events.dashboard.inYear',
  'events.dashboard.inYears',
  'events.dashboard.emptyUpcoming',
  'events.dashboard.emptyRecent',
  'events.dashboard.emptyMilestones',
  'events.dashboard.emptyStats',
  'events.dashboard.total',
  'events.dashboard.totalOne',
  'events.dashboard.oldest',
  'events.dashboard.next',
  'events.cal.prevWeek',
  'events.cal.nextWeek',
  'events.cal.more',
  // 4T-003287: Kalenderwoche, «+n» der Punkte und das Tagesfenster.
  'events.cal.weekTitle',
  'events.cal.moreDots',
  'events.day.open',
  'calendar.today',
  'calendar.prevMonth',
  'calendar.nextMonth',
  // 4T-003285: Kopf und Leer-Text der Zeitachse.
  'events.timeline.earlier',
  'events.timeline.later',
  'events.timeline.zoom',
  'events.timeline.months',
  'events.timeline.empty',
  // 4T-000722: Gantt-Ansicht (Wiederkehr-Markierung und Verknüpfungs-Zähler;
  // Heute-Linie und Meilenstein-Texte nutzen die Keys darüber).
  'events.gantt.recurring',
  // 4T-003293: Kennzeichnung am Ursprungs-Datum und «seit» des offenen Balkens.
  'events.gantt.recurringOrigin',
  'events.gantt.since',
  'events.link.indicator',
  // 4T-003290: Kopf des Hinweistexts an den getrennten Zahlen.
  'events.link.tipPredecessors',
  'events.link.tipSuccessors',
];

module.exports = {
  MAX_EVENT_RENDER_ROWS,
  localTodayIso,
  renderPerspectiveEventsViewer,
  convertPerspectiveEventsBlockToHtml,
  PORTABLE_EVENT_LABEL_KEYS,
  composeDiffLines,
  composeSpanText,
  composeMilestoneText,
  composeRecurringLines,
  eventDiffContent,
  eventEndLines,
  // 4T-000514: Zusatz-Ansichten (Client-Neubau in events-editor.js).
  buildEventsTableHtml,
  buildEventsViewBarHtml,
  buildEventsDashboardHtml,
  buildEventsCalendarHtml,
  buildEventsTimelineHtml,
  // 4T-000722 (Epic 3E-000150): Gantt-Ansicht.
  buildEventsGanttHtml,
  DASHBOARD_MILESTONE_HORIZON,
};
