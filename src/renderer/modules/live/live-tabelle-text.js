// Der Text einer Pipe-Tabelle, wie Widget und Zell-Bearbeitung ihn lesen: ohne
// die Präfixe umschließender Blöcke, ohne Anker-Zeilen am Ende (4T-002048) und
// ohne das, was hinter der Schluss-Marke eines Containers folgt (4T-003249).
// Beide Stellen müssen denselben Text sehen, sonst träfe eine Eingabe die
// falsche Zeile.
'use strict';

import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { tabelleOhneAnkerZeilen } from './live-block-anker.js';
import { computeContainerScan } from './live-scans.js';
import { ohneZitatPraefixe, zitatPraefixeAb } from './live-table-zell-kern.js';

const SCHLUSS_MARKE_RE = /^ {0,3}:{3,}[ \t]*$/;

// Der Parser des Editors kennt keine Container und zählt `:::` als letzte Zeile
// der Tabelle; die Anzeige beendet die Tabelle davor.
function vorSchlussMarke(state, von, text) {
  if (!text.includes(':::') || !isExtensionActive('custom-containers')) return text;
  const zeilen = text.split('\n');
  const marke = zeilen.findIndex((zeile, i) => i > 1 && SCHLUSS_MARKE_RE.test(zeile));
  if (marke < 0) return text;
  const erste = state.doc.lineAt(von).number;
  const imContainer = computeContainerScan(state.doc).containerInfos.some(
    (c) => c.headerLineNo < erste && c.endLineNo >= erste + marke,
  );
  return imContainer ? zeilen.slice(0, marke).join('\n') : text;
}

export function tabellenText(state, von, bis) {
  const roh = state.doc.sliceString(von, bis);
  const praefixe = zitatPraefixeAb(state.doc, von, roh.split('\n').length);
  const text = vorSchlussMarke(state, von, ohneZitatPraefixe(roh, praefixe));
  return { praefixe, text: tabelleOhneAnkerZeilen(text) };
}
