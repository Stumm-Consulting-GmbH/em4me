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
  mitDokumentZeilen,
  tocQuelleAus,
  ueberschriftenAusBaum,
  verweisDefinitionenAusBaum,
} from '../editor/ueberschriften.js';
import { headingNumberingStartLevel, isHeadingNumberingEnabled } from '../heading-numbering.js';
import { computeCommentRanges, detectFrontmatterLines } from './live-marker-fields.js';
import { PORTABEL_VERMERK_RE } from '../../../shared/markdown/portabel-vermerk.js';

function kontext(state, baum = null) {
  const kopf = detectFrontmatterLines(state.doc);
  return {
    baum,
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
export function tocUeberschriften(state, baum = null) {
  return ueberschriftenAusBaum(state, kontext(state, baum));
}

// Die Überschriften samt dem Text, den die Pipeline daraus zerlegt (`tocQuelle`).
// 4T-003052 (Bündel 3E-000463): Die Zeilensuche zu einem Anker
// (views/anchor-navigation.js) liest dieselbe Liste und fragt die Anker der
// Pipeline über die Brücke.
// 4T-003247 (Epic 3E-000498): Was eine Überschrift ist, bestimmt allein die
// Pipeline; der Baum liefert die Abschnitte, in denen eine stehen kann. Die Liste
// kann deshalb länger sein als das Verzeichnis.
// 4T-003195: `baum` ist ein schon zu Ende zerlegter Baum, sonst gilt der des
// Zustands.
export function tocUeberschriftenMitQuelle(state, baum = null) {
  const ktx = kontext(state, baum);
  const kandidaten = !istPortabel(state.doc, ktx.kopfEnde);
  const alle = ueberschriftenAusBaum(state, { ...ktx, kandidaten: true });
  const liste = kandidaten ? alle : alle.filter((u) => u.ebene > 0);
  return { liste, quelle: tocQuelleAus(liste, verweisDefinitionenAusBaum(state, ktx)) };
}

// Ein portabler Export zeigt rohes HTML als HTML; darin steht keine Überschrift.
// Die Kennzeichnung steht am Anfang oder direkt hinter dem Kopf-Block.
function istPortabel(doc, kopfEnde) {
  const stellen = [0, kopfEnde ? doc.line(kopfEnde).to : 0];
  return stellen.some((von) => PORTABEL_VERMERK_RE.test(doc.sliceString(von, von + 200)));
}

// 4T-003195: Die Überschriften der gerenderten Ansicht als `{ anker, zeile }` in
// Dokument-Reihenfolge. Eine Heimat für beide Richtungen: Zeile zum Anker
// (Sprung, views/anchor-navigation.js) und Anker zur Zeile (Klick im Panel
// «Inhaltsverzeichnis»). Vorher bildete das Panel den Anker selbst, aus dem
// Zeilentext und einem eigenen Zähler, und verfehlte Überschriften mit Verweis,
// Unterstrich-Auszeichnung oder eigener Kennung. Ohne Brücke oder ohne ihre
// Antwort (doppelte eigene Kennung): null.
// 4T-003247: Anker und Zeile kommen aus demselben Lauf der Pipeline; eine
// abweichende Zahl der Überschriften verschiebt keine Zuordnung mehr.
export function ueberschriftenMitAnker(state, baum = null) {
  const bruecke = typeof window !== 'undefined' && window ? window.api : null;
  if (!bruecke || typeof bruecke.ueberschriftenAnker !== 'function') return null;
  const { liste, quelle } = tocUeberschriftenMitQuelle(state, baum);
  const eintraege = bruecke.ueberschriftenAnker(quelle);
  return Array.isArray(eintraege) ? mitDokumentZeilen(liste, eintraege) : null;
}

// 4T-003195: Anker zur Zeile einer Überschrift. Steht in der Zeile keine
// Überschrift der gerenderten Ansicht (sie steht in einem privaten Kommentar),
// gilt die nächste sichtbare Überschrift davor (`genau: false`); gibt es keine,
// ist der Anker leer und meint den Anfang. Ohne Antwort der Brücke: null.
export function ankerZurZeile(state, zeile, baum = null) {
  const alle = ueberschriftenMitAnker(state, baum);
  if (!alle) return null;
  let i = -1;
  for (let k = 0; k < alle.length && alle[k].zeile <= zeile; k++) i = k;
  if (i < 0) return { anker: '', genau: false };
  return { anker: alle[i].anker, genau: alle[i].zeile === zeile };
}
