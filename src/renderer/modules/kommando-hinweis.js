// 4T-002809 (Epic 3E-000493): Hinweistext eines Schalters aus seinem Text und
// dem wirksamen Tastenkürzel seines Befehls.
//
// Ein Kürzel im übersetzten Text ist nach der ersten Umbelegung falsch. Die
// Texte tragen deshalb keines, und Format-Leiste wie Statusleiste hängen das
// wirksame hier an.
//
// Die Belegung kommt als Parameter herein: Ein Import von app-state.js zöge
// dieses Modul in die eingefrorene Zyklus-Komponente des Renderers
// (scripts/ordner-import-ausnahme.json).
'use strict';

import { t } from '../i18n.js';
import { mergeBindings } from '../../shared/commands/commands.js';
import { bindingToDisplayString } from '../../shared/commands/command-bindings.js';
import { localizeKey, splitShortcutKeys } from '../../shared/manual/manual-generated.js';

// Schalter der Statusleiste, deren Hinweis ein Kürzel nennt.
const STATUSLEISTEN_HINWEISE = [
  { elementId: 'btn-outline', textKey: 'outline.toggleTitle', commandId: 'view.toggleOutline' },
  {
    elementId: 'btn-outgoing-links',
    textKey: 'outgoing.toggleTitle',
    commandId: 'view.toggleOutgoingLinks',
  },
  {
    elementId: 'btn-backlinks',
    textKey: 'backlinks.toggleTitle',
    commandId: 'view.toggleBacklinks',
  },
  {
    elementId: 'btn-bookmarks',
    textKey: 'bookmarks.toggleTitle',
    commandId: 'view.toggleBookmarks',
  },
  {
    elementId: 'btn-properties',
    textKey: 'properties.toggleTitle',
    commandId: 'view.toggleProperties',
  },
  { elementId: 'btn-tags', textKey: 'tags.toggleTitle', commandId: 'view.toggleTags' },
  { elementId: 'btn-edit', textKey: 'statusbar.edit', commandId: 'view.toggleEdit' },
];

// Ohne wirksames Kürzel bleibt der Text allein, ohne leere Klammer. Die
// Tasten-Namen stehen in der Sprache der Oberfläche; die Binding-Schicht
// liefert sie in Deutsch.
function mitKuerzel(text, bindings) {
  const binding = (bindings || [])[0];
  if (!binding) return text;
  const tasten = splitShortcutKeys(bindingToDisplayString(binding));
  return `${text} (${tasten.map((taste) => localizeKey(taste, t)).join('+')})`;
}

export function kommandoHinweis(text, commandId, overrides) {
  return mitKuerzel(text, mergeBindings(overrides)[commandId]);
}

// Schreibt die Hinweise der Statusleiste neu. Fällig nach jedem Abgleich der
// Leiste, nach geänderter Belegung und nach einem Sprachwechsel, weil
// applyTranslations den reinen Text setzt. Trägt ein Schalter gerade einen
// anderen Schlüssel, etwa «Bearbeiten» auf einer Handbuch-Seite den Grund der
// Sperre, bleibt dieser Text ohne Kürzel.
export function aktualisiereStatusleistenHinweise(overrides) {
  const wirksam = mergeBindings(overrides);
  for (const { elementId, textKey, commandId } of STATUSLEISTEN_HINWEISE) {
    const schalter = document.getElementById(elementId);
    if (!schalter) continue;
    const gezeigt = schalter.getAttribute('data-i18n-title') || textKey;
    schalter.title = gezeigt === textKey ? mitKuerzel(t(textKey), wirksam[commandId]) : t(gezeigt);
  }
}
