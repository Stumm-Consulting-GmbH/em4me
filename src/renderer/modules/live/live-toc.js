// 4T-002558 (Epic 3E-000390): Inhaltsverzeichnis-Block in der Live-Ansicht.
//
// Das Block-Widget rendert seinen Zaun isoliert; das Verzeichnis braucht aber
// alle Überschriften des Dokuments (Entscheidung V5). Dieses Modul ermittelt sie
// aus dem Lezer-Baum über das gemeinsame Modul editor/ueberschriften.js, liefert
// den Zusatz-Kontext samt Schlüssel-Anteil für das Widget und die Liste, über die
// ein Klick auf einen Eintrag die Zeile seiner Überschrift findet
// (bindTocKlicks in live-interaction.js).
//
// Der Schlüssel trägt die Überschriften und den Stand der Nummerierung: Das
// Widget rendert neu, sobald sich eine Überschrift ändert, und sonst nicht.
'use strict';

import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import {
  tocQuelleAus,
  ueberschriftenAusBaum,
  verweisDefinitionenAusBaum,
} from '../editor/ueberschriften.js';
import { headingNumberingStartLevel, isHeadingNumberingEnabled } from '../heading-numbering.js';
import { computeCommentRanges, detectFrontmatterLines } from './live-marker-fields.js';

function kontext(state) {
  const kopf = detectFrontmatterLines(state.doc);
  return {
    kopfEnde: kopf ? kopf.toLine : 0,
    // 4T-003046 (Story 4S-000127, AK10): Kommentare zählen in jedem Arbeitsmodus nicht.
    kommentare: computeCommentRanges(state.doc),
  };
}

// Zusatz-Kontext und Schlüssel-Anteil eines Inhaltsverzeichnis-Widgets. Die
// Nummerierung gehört in den Schlüssel, weil ihr globaler Schalter das
// Verzeichnis ändert, ohne dass sich der Text des Dokuments ändert.
export function tocWidgetKontext(state, hash) {
  const { quelle } = tocUeberschriftenMitQuelle(state);
  const nummern = isExtensionActive('heading-numbering')
    ? `${isHeadingNumberingEnabled() ? 1 : 0}${headingNumberingStartLevel()}`
    : '-';
  return { quelle, schluessel: `${hash(quelle)}:${nummern}` };
}

// Überschriften des Dokuments in der Reihenfolge der Einträge (data-toc-index).
export function tocUeberschriften(state) {
  return ueberschriftenAusBaum(state, kontext(state));
}

// Die Überschriften samt dem Text, den die Pipeline daraus zerlegt (`tocQuelle`).
// 4T-003052 (Bündel 3E-000463): Die Zeilensuche zu einem Anker
// (views/anchor-navigation.js) liest dieselbe Liste und fragt die Anker der
// Pipeline über die Brücke; der i-te Anker gehört zur i-ten Überschrift.
export function tocUeberschriftenMitQuelle(state) {
  const ktx = kontext(state);
  const liste = ueberschriftenAusBaum(state, ktx);
  return { liste, quelle: tocQuelleAus(liste, verweisDefinitionenAusBaum(state, ktx)) };
}
