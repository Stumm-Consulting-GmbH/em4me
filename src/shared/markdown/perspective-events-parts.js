// 4T-003289 (Epic 3E-000504): kleine HTML-Bausteine des Ereignis-Blocks,
// ausgelagert aus perspective-events.js (Datei-Größen-Budget): Kategorie-
// Kennzeichnung, Notizen, Anlege-Formular, Bedien-Tipp und die Färbung der
// Differenz-Zeilen. Anzeige und Export «Portables Markdown» nehmen dieselben
// Entscheidungen; die Farben kommen aus der Tafel events-colors.js.
'use strict';

const { escapeHtml } = require('./slug.js');
const { EVENT_CATEGORIES, eventIndexById } = require('../events/events-core.js');
const { eventCategoryColors, eventDiffColors } = require('../events/events-colors.js');

// 4T-003287: Stichtag, Monatsname und Ereignis-Chip, aus perspective-events.js
// hierher gezogen, weil auch der Kalender (perspective-events-calendar.js) sie
// braucht.
// Heutiges Datum als lokaler ISO-Tag (Kalendertag des Nutzers, bewusst
// nicht UTC — der Stichtag der Differenz-Rechnung ist der Wandkalender).
function localTodayIso() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function intlMonthLabel(lang, y, monthIndex) {
  try {
    return new Intl.DateTimeFormat(lang || 'de', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, monthIndex, 15)));
  } catch {
    return `${y}-${String(monthIndex + 1).padStart(2, '0')}`;
  }
}

// Kompakter Ereignis-Chip (Sprung-Ziel data-ev-jump = Modell-Index).
// opts.style trägt Inline-Positionen (4T-000722: Gantt-Balken und -Rauten
// sitzen prozentual auf der Zeitachse), opts.title einen abweichenden
// Titel — der Chip bleibt sonst in allen Ansichten derselbe, damit die
// Kategorie-Farben und der Klick-Weg nur einmal existieren.
function eventChipHtml(model, index, opts = {}) {
  const e = model.entries[index];
  if (!e) return '';
  const cat = String(e.category || '').trim();
  const catAttr = EVENT_CATEGORIES.includes(cat) ? ` data-ev-cat="${cat}"` : '';
  // opts.cls: zusätzliche feste Klasse, etwa der offene Gantt-Balken (4T-003293).
  const kindCls = (opts.kind ? ` pev-chip-${opts.kind}` : '') + (opts.cls ? ` ${opts.cls}` : '');
  const label = opts.label != null ? opts.label : e.text || e.date;
  const styleAttr = opts.style ? ` style="${escapeHtml(opts.style)}"` : '';
  const title = opts.title != null ? opts.title : e.text || e.date;
  return (
    `<button type="button" class="pev-event-chip${kindCls}"${catAttr}${styleAttr} ` +
    `data-ev-jump="${index}" title="${escapeHtml(title)}">${escapeHtml(label)}</button>`
  );
}

function notesHtml(notes) {
  if (!notes) return '';
  const lines = String(notes).split('\n').map(escapeHtml);
  return `<div class="pev-notes">${lines.join('<br>')}</div>`;
}

// Kategorie-Badge: bekannte Werte lokalisieren über data-i18n
// (events.category.<wert>); unbekannte Werte zeigen den Roh-Text (der
// weiche Hinweis sitzt daneben). Eine leere Kategorie heißt sichtbar «Keine»,
// außer mit den bisherigen Farben.
function badgeHtml(category, legacy) {
  const cat = String(category || '').trim();
  if (cat === '') {
    return legacy && legacy.colors
      ? ''
      : '<span class="pev-badge" data-i18n="events.category.noneBadge">none</span>';
  }
  const known = EVENT_CATEGORIES.includes(cat);
  const i18n = known ? ` data-i18n="events.category.${cat}"` : '';
  return `<span class="pev-badge" data-ev-cat="${escapeHtml(cat)}"${i18n}>${escapeHtml(cat)}</span>`;
}

// Dieselbe Kennzeichnung für den Export: fester Text und die hellen Farben,
// weil das Export-Dokument kein Erscheinungsbild kennt. Unbekannte Werte
// bleiben dort bloßer Text.
function portableBadgeHtml(category, L, legacy) {
  const cat = String(category || '').trim();
  const known = EVENT_CATEGORIES.includes(cat);
  if (!known && (cat !== '' || legacy.colors)) return escapeHtml(cat);
  const { bg, fg } = eventCategoryColors(cat, { legacy: legacy.colors }).badge;
  return (
    `<span style="background-color: ${bg}; color: ${fg}; ` +
    'border-radius: 0.7em; padding: 0.1em 0.6em; font-size: 0.85em; white-space: nowrap;">' +
    `${escapeHtml(L(known ? `events.category.${cat}` : 'events.category.noneBadge'))}</span>`
  );
}

// Anlage-Formularzeile (statisches Markup; Verhalten bindet der Editor).
// Pflicht ist nur der Ereignis-Text, der Zeitpunkt fällt leer auf heute
// (Referenz-Verhalten); Platzhalter und Titel lokalisiert der Renderer.
function buildAddFormHtml() {
  const dateField = (name) =>
    `<span class="pev-form-date"><input type="text" class="pev-form-input pev-form-${name}" ` +
    `data-i18n-placeholder="events.form.datePlaceholder" autocomplete="off" spellcheck="false">` +
    `<button type="button" class="pev-form-pick" data-ev-pick="${name}" ` +
    `data-i18n-title="events.form.pickDate" tabindex="-1" hidden>📅</button></span>`;
  const options = ['<option value="" data-i18n="events.category.none"></option>'];
  for (const cat of EVENT_CATEGORIES) {
    options.push(`<option value="${cat}" data-i18n="events.category.${cat}">${cat}</option>`);
  }
  return (
    '<div class="pev-add-form">' +
    dateField('date') +
    dateField('end') +
    `<select class="pev-form-input pev-form-category">${options.join('')}</select>` +
    '<input type="text" class="pev-form-input pev-form-text" ' +
    'data-i18n-placeholder="events.form.textPlaceholder" autocomplete="off">' +
    '<textarea rows="2" class="pev-form-input pev-form-notes" ' +
    'data-i18n-placeholder="events.form.notesPlaceholder" autocomplete="off"></textarea>' +
    '<label class="pev-form-recurring"><input type="checkbox" class="pev-form-recurring-box">' +
    '<span data-i18n="events.form.recurring">recurring</span></label>' +
    '<button type="button" class="pev-add-btn"><span aria-hidden="true">+</span> ' +
    '<span data-i18n="events.form.add">add</span></button>' +
    '<button type="button" class="pev-reset-btn" data-i18n="events.form.reset">reset</button>' +
    '</div>'
  );
}

// Tipp unter der Tabelle; sichtbar nur, wo gepflegt werden kann (CSS).
const EDIT_TIP_HTML = '<div class="pev-tip" data-i18n="events.hint.doubleClick">tip</div>';

// Art einer Staffelungs-Zeile: 'milestone', wenn sie für sich einen runden
// Wert nennt (genau ein Anteil, und der ist Meilenstein), sonst 'span' bei
// einer Spanne. Mit den bisherigen Farben ist keine Zeile hervorgehoben.
function diffLineKind(parts, { isSpan, milestones }, legacy) {
  if (legacy.colors) return '';
  const set = parts.filter(({ n }) => n > 0);
  const rund =
    set.length === 1 &&
    milestones.some((m) => m.kind === `${set[0].unit}s` && m.value === set[0].n);
  if (rund) return 'milestone';
  return isSpan ? 'span' : '';
}

function portableDiffLineHtml({ text, kind }) {
  if (kind === '') return escapeHtml(text);
  const c = eventDiffColors()[kind];
  return (
    `<span style="color: ${c.fg}; background-color: ${c.bg}; border: 1px solid ${c.border}; ` +
    `border-radius: 0.3em; padding: 0 0.3em;${kind === 'milestone' ? ' font-weight: bold;' : ''}">` +
    `${escapeHtml(text)}</span>`
  );
}

function portableMilestoneHtml(text, legacy) {
  const { bg, fg } = eventDiffColors({ legacy: legacy.colors }).milestone;
  return (
    `<span style="background-color: ${bg}; color: ${fg}; border-radius: 0.7em; ` +
    `padding: 0 0.5em;">${escapeHtml(text)}</span>`
  );
}

// 4T-003286: Abstand in Tagen und Meilenstein-Text, aus perspective-events.js
// hierher gezogen, weil auch die Übersicht (perspective-events-dashboard.js)
// sie braucht.
function countdownLabel(inDays, L) {
  if (inDays === 0) return L('events.recurring.today');
  if (inDays === 1) return L('events.recurring.inDay');
  return L('events.recurring.inDays').replace('{n}', String(inDays));
}

function composeMilestoneText(milestone, L) {
  return L(`events.milestone.${milestone.kind}`).replace('{n}', String(milestone.value));
}

// --- Verknüpfungen: getrennte Zahlen für Vorgänger und Nachfolger ---------------------

// Verknüpfungs-Ziel auflösen: eingebetteter Bestand über die kurze Kennung,
// Aggregation über den logischen Datei-Namen. Tabelle, Balkenplan und die
// Dialoge des Anzeige-Prozesses nutzen dieselbe Zuordnung; ein unauflösbarer
// Bezug liefert -1.
function resolveEventRef(entries, ref) {
  const byId = eventIndexById(entries, ref);
  if (byId >= 0) return byId;
  const name = String(ref == null ? '' : ref)
    .trim()
    .toLowerCase();
  if (name === '') return -1;
  return (entries || []).findIndex((e) => e.source && String(e.source.name).toLowerCase() === name);
}

// Zeilen des Hinweistexts einer Richtung: je auffindbarem Bezug
// «• JJJJ-MM-TT: Text». Die Zahl daneben zählt dagegen alle gespeicherten
// Bezüge, auch die verwaisten (Verhalten des Vorbilds).
function linkTipLines(entries, refs) {
  const lines = [];
  for (const ref of refs || []) {
    const target = (entries || [])[resolveEventRef(entries, ref)];
    if (target) lines.push(`• ${target.date ? `${target.date}: ` : ''}${target.text || ''}`);
  }
  return lines;
}

// Mehrzeiliger Text als Attribut-Wert: escaped, Zeilenwechsel als Zeichen-
// Referenz, damit das Markup einzeilig bleibt.
function attrLines(lines) {
  return lines.map((line) => escapeHtml(line)).join('&#10;');
}

const LINK_KINDS = [
  { kind: 'predecessor', field: 'predecessors', arrow: '←', tipKey: 'events.link.tipPredecessors' },
  { kind: 'successor', field: 'successors', arrow: '→', tipKey: 'events.link.tipSuccessors' },
];

// Anzeige unter dem Zeitpunkt: Pfeil links mit der Zahl der Vorgänger, Pfeil
// rechts mit der Zahl der Nachfolger, je nur bei mehr als null. Die Zeilen des
// Hinweistexts stehen als Daten am Knopf; den Kopf («Vorgänger:») setzt der
// Anzeige-Prozess in der Sprache der Oberfläche davor (events-view.js). Mit
// Schalter 9 steht wie bisher das Ketten-Zeichen mit der Gesamtzahl.
function linkNumbersHtml(entries, e, legacy) {
  if (legacy.links) {
    const total = (e.predecessors || []).length + (e.successors || []).length;
    if (total === 0) return '';
    return `<button type="button" class="pev-link-ind" data-i18n-title="events.link.indicator" tabindex="-1">⛓${total}</button>`;
  }
  const bits = LINK_KINDS.map(({ kind, field, arrow }) => {
    const refs = e[field] || [];
    if (refs.length === 0) return '';
    return (
      `<button type="button" class="pev-link-num" data-ev-link="${kind}" ` +
      `data-ev-link-tip="${attrLines(linkTipLines(entries, refs))}" tabindex="-1">` +
      `${arrow} ${refs.length}</button>`
    );
  }).join('');
  return bits === '' ? '' : `<div class="pev-links">${bits}</div>`;
}

// Dieselben Zahlen in der Beschriftung des Balkenplans, dort ohne Bedienung;
// der Hinweistext ist fertig aufgelöst (L ist der Label-Resolver).
function ganttLinkCountHtml(entries, e, L, legacy) {
  if (legacy.links) {
    const total = (e.predecessors || []).length + (e.successors || []).length;
    if (total === 0) return '';
    return (
      `<span class="pev-gantt-link-count" title="${escapeHtml(L('events.link.indicator'))}">` +
      `⛓${total}</span>`
    );
  }
  return LINK_KINDS.map(({ field, arrow, tipKey }) => {
    const refs = e[field] || [];
    if (refs.length === 0) return '';
    const title = attrLines([L(tipKey), ...linkTipLines(entries, refs)]);
    return `<span class="pev-gantt-link-count" title="${title}">${arrow} ${refs.length}</span>`;
  }).join('');
}

module.exports = {
  resolveEventRef,
  linkTipLines,
  linkNumbersHtml,
  ganttLinkCountHtml,
  countdownLabel,
  composeMilestoneText,
  localTodayIso,
  intlMonthLabel,
  eventChipHtml,
  notesHtml,
  badgeHtml,
  portableBadgeHtml,
  buildAddFormHtml,
  EDIT_TIP_HTML,
  diffLineKind,
  portableDiffLineHtml,
  portableMilestoneHtml,
};
