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
// Pipeline über die Brücke; der i-te Anker gehört zur i-ten Überschrift.
// 4T-003195: `baum` ist ein schon zu Ende zerlegter Baum, sonst gilt der des
// Zustands.
export function tocUeberschriftenMitQuelle(state, baum = null) {
  const ktx = kontext(state, baum);
  const liste = ueberschriftenAusBaum(state, ktx);
  return { liste, quelle: tocQuelleAus(liste, verweisDefinitionenAusBaum(state, ktx)) };
}

// 4T-003195: Die Überschriften mit den Ankern der gerenderten Ansicht, der i-te
// Anker zur i-ten Überschrift. Eine Heimat für beide Richtungen: Zeile zum Anker
// (Sprung, views/anchor-navigation.js) und Anker zur Zeile (Klick im Panel
// «Inhaltsverzeichnis»). Vorher bildete das Panel den Anker selbst, aus dem
// Zeilentext und einem eigenen Zähler, und verfehlte Überschriften mit Verweis,
// Unterstrich-Auszeichnung oder eigener Kennung. Ohne Brücke, ohne ihre Antwort
// (doppelte eigene Kennung) oder bei abweichender Zahl: null.
export function ueberschriftenMitAnker(state, baum = null) {
  const bruecke = typeof window !== 'undefined' && window ? window.api : null;
  if (!bruecke || typeof bruecke.ueberschriftenAnker !== 'function') return null;
  const { liste, quelle } = tocUeberschriftenMitQuelle(state, baum);
  const anker = bruecke.ueberschriftenAnker(quelle);
  if (!Array.isArray(anker) || anker.length !== liste.length) return null;
  return { liste, anker };
}

// 4T-003195: Anker zur Zeile einer Überschrift. Steht in der Zeile keine
// Überschrift der gerenderten Ansicht (sie steht in einem privaten Kommentar),
// gilt die nächste sichtbare Überschrift davor (`genau: false`); gibt es keine,
// ist der Anker leer und meint den Anfang. Ohne Antwort der Brücke: null.
export function ankerZurZeile(state, zeile, baum = null) {
  const alle = ueberschriftenMitAnker(state, baum);
  if (!alle) return null;
  let i = -1;
  for (let k = 0; k < alle.liste.length && alle.liste[k].zeile <= zeile; k++) i = k;
  if (i < 0) return { anker: '', genau: false };
  return { anker: alle.anker[i], genau: alle.liste[i].zeile === zeile };
}
