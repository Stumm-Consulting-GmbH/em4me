'use strict';

// 4T-000512 (Epic 3E-000092): Renderer-seitige Lokalisierung und Rechen-Anzeige
// des Ereignis-Fence. Die Tabellen-Struktur kommt vollständig aus der
// Pipeline (perspective-events.js); dieses Modul füllt die Texte, die
// Platzhalter oder Rechnung brauchen: Struktur-Fehler ({line}/{detail}),
// Zeilen-Limit ({total}), Hinweis-Tooltips und vor allem die Differenz-
// Spalte (Staffelung, Meilensteine) samt der Wiederkehr in der Ende-Spalte.
// Beides rechnet der gemeinsame Kern gegen den Container-Stichtag
// data-ev-today aus dem Render-Lauf (4T-003282).
// Placeholder-freie Texte (Spalten-Köpfe, Kategorie-Badges, Formular)
// laufen über data-i18n und applyTranslations. Modus-agnostisch: derselbe
// Aufruf läuft in Render-Pane, Reading und im Live-Block-Widget.

import { t } from '../../i18n.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import {
  localTodayIso,
  eventDiffContent,
  eventEndLines,
} from '../../../shared/markdown/perspective-events.js';
import { eventsLegacyStand } from './events-legacy-schalter.js';

// Struktur-Fehler-Codes des Parsers (src/shared/events/events-fence.js) auf
// i18n-Keys abgebildet; unbekannte Codes behalten den sprachneutralen
// Fallback-Text aus der Pipeline (Code + Zeile).
const ERROR_KEYS = {
  badLine: 'events.error.badLine',
  unknownDirective: 'events.error.unknownDirective',
  duplicateDirective: 'events.error.duplicateDirective',
  badFilter: 'events.error.badFilter',
  tooManyCells: 'events.error.tooManyCells',
  queryWithEntries: 'events.error.queryWithEntries',
};

export function applyPerspectiveEventsIfPresent(container) {
  if (!container || typeof container.querySelectorAll !== 'function') return;
  const errorItems = container.querySelectorAll(
    '.perspective-events .pev-error-item[data-ev-code]',
  );
  for (const el of errorItems) {
    const key = ERROR_KEYS[el.dataset.evCode];
    if (!key) continue;
    el.textContent = t(key)
      .replace('{line}', el.dataset.evLine || '')
      .replace('{detail}', el.dataset.evDetail || '');
  }
  for (const el of container.querySelectorAll('.perspective-events .pev-limit[data-ev-total]')) {
    el.textContent = t('events.rowLimit').replace('{total}', el.dataset.evTotal || '');
  }
  const roots =
    container.classList && container.classList.contains('perspective-events')
      ? [container]
      : container.querySelectorAll('.perspective-events');
  for (const ev of roots) {
    const today = ev.dataset.evToday || localTodayIso();
    // Datums-Picker-Knöpfe nur bei aktiver Picker-Erweiterung (Laufzeit-
    // Prüfung statt harter Abhängigkeit, Muster autocomplete).
    const pickVisible = isExtensionActive('date-picker');
    for (const btn of ev.querySelectorAll('.pev-form-pick')) btn.hidden = !pickVisible;
    for (const hint of ev.querySelectorAll('.pev-hint[data-ev-hint]')) {
      hint.title = t(`events.hint.${hint.dataset.evHint}`);
    }
    for (const num of ev.querySelectorAll('.pev-link-num[data-ev-link]')) setLinkTip(num);
    for (const td of ev.querySelectorAll('td.pev-diff')) fillDiffCell(td, today);
  }
}

// 4T-003290: Hinweistext einer Verknüpfungs-Zahl: Kopf «Vorgänger:» bzw.
// «Nachfolger:» in der Sprache der Oberfläche, darunter die Zeilen aus der
// Pipeline (data-ev-link-tip). Derselbe Text ist der zugängliche Name.
function setLinkTip(num) {
  const head = t(
    num.dataset.evLink === 'predecessor'
      ? 'events.link.tipPredecessors'
      : 'events.link.tipSuccessors',
  );
  const lines = num.dataset.evLinkTip || '';
  num.title = lines === '' ? head : `${head}\n${lines}`;
  num.setAttribute('aria-label', `${head} ${num.textContent.replace(/\D/g, '')}`);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const END_LINE_CLASSES = {
  next: 'pev-next',
  countdown: 'pev-countdown',
  jubilee: 'pev-jubilee',
  span: 'pev-span',
};

// Differenz-Zelle (Richtung, Staffelungs-Zeilen, Meilenstein-Badges) und die
// Zusatz-Zeilen der Ende-Zelle. Aufbau über DOM-Knoten (textContent), damit
// kein Nutzer-Text als HTML interpretiert wird. Idempotent: Der Inhalt wird pro
// Lauf vollständig ersetzt. 4T-003282: Was dort steht, sagt der gemeinsame
// Kern; der Stand der Schalter gilt auch beim Neuzeichnen.
function fillDiffCell(td, today) {
  const legacy = eventsLegacyStand();
  const entry = {
    date: td.dataset.evDate || '',
    end: td.dataset.evEnd || '',
    recurring: td.dataset.evRecurring === 'x',
  };
  const { direction, lines, milestones } = eventDiffContent(entry, today, t, legacy);
  td.textContent = '';
  if (direction !== '') td.appendChild(el('div', 'pev-diff-dir', direction));
  for (const { text, kind } of lines) {
    td.appendChild(el('div', `pev-diff-line${kind ? ` pev-diff-${kind}` : ''}`, text));
  }
  for (const text of milestones) td.appendChild(el('span', 'pev-milestone-badge', text));
  const tr = td.closest('tr');
  if (!tr) return;
  tr.classList.toggle('pev-milestone-row', milestones.length > 0);
  const endTd = tr.querySelector('td.pev-end');
  if (!endTd) return;
  for (const old of endTd.querySelectorAll('.pev-end-line')) old.remove();
  for (const { kind, text } of eventEndLines(entry, today, t, legacy)) {
    const line = el('div', `pev-end-line ${END_LINE_CLASSES[kind]}`, text);
    if (kind === 'next') line.title = t('events.recurring.next');
    endTd.appendChild(line);
  }
}
