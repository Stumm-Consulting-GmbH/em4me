// Zeilen-Präfixe der umschließenden Blöcke im Live-Modus: je Zeile, wie viele
// Zeichen auf Zitate und Listen-Einträge entfallen und in welchem davon sie
// steht. 4T-003249 (Epic 3E-000498): Die zeilenweisen Erkennungen (Definitions-
// liste, Line Block, Formel, Trennlinie, eingerückter Code) sahen einen Block
// nur am Zeilenanfang; hinter einem Zitat- oder Listen-Zeichen blieb er
// Quelltext, obwohl die Anzeige ihn setzt. Reine Analyse ohne Decoration- und
// Widget-Bezug.
'use strict';

import { syntaxTree } from '@codemirror/language';

import { getDocText } from '../app/api.js';
import { zaunOeffnung, schliesstZaun } from '../../../shared/markdown/fence-level.js';

const ZITAT_RE = /^ {0,3}> ?/;
const LISTE_RE = /^([ \t]*(?:[-*+]|\d{1,9}[.)]))([ \t]*)/;
// Nur in diesen Knoten können weitere Zitate und Einträge stehen.
const BEHAELTER = new Set([
  'Document',
  'Blockquote',
  'BulletList',
  'OrderedList',
  'ListItem',
  'Task',
]);

// Länge des Leerraums am Anfang von `text`, höchstens `spalten` Spalten breit.
// Ein Tabulator reicht bis zur nächsten durch vier teilbaren Spalte.
function leerraumBis(text, spalten) {
  let spalte = 0;
  let i = 0;
  while (spalte < spalten && (text[i] === ' ' || text[i] === '\t')) {
    spalte += text[i] === '\t' ? 4 - (spalte % 4) : 1;
    i++;
  }
  return { laenge: i, voll: spalte >= spalten };
}

// Listen-Zeichen einer ersten Zeile: Zeichen, die davon wegfallen, und die
// Einrückung, die eine Folgezeile braucht. Mehr als vier Leerzeichen hinter dem
// Zeichen gehören zum Inhalt (ein eingerückter Code-Block).
function listenKopf(text) {
  const m = LISTE_RE.exec(text);
  if (!m) return null;
  const abstand = m[2].length === 0 || m[2].length > 4 ? 1 : m[2].length;
  const einzug = m[1].length + abstand;
  return { einzug, laenge: Math.min(einzug, text.length) };
}

const ebenenCache = new WeakMap(); // doc -> { baum, ergebnis }

/**
 * Zitate und Listen-Einträge des Dokuments, je Dokument-Fassung und Syntax-Baum
 * einmal ermittelt. Zeilen-Nummern zählen ab 1, die Felder sind so indiziert.
 *
 * - `innerste[zeile]`: Nummer der innersten Ebene, 0 außerhalb jeder
 * - `praefix[zeile]`: Zeichen aller Ebenen am Zeilenanfang
 * - `faul[zeile]`: 1, wenn der Zeile Zeichen einer Ebene fehlen (Absatz-
 *   Fortsetzung ohne `>` oder Einrückung); eine solche Zeile beginnt nichts
 * - `ebenen[i]`: `{ von, bis, praefix, faul }` der Ebene i + 1, die Felder darin
 *   ab ihrer ersten Zeile; äußere Ebenen stehen vor inneren
 */
export function blockEbenen(state) {
  const { doc } = state;
  const baum = syntaxTree(state);
  const gemerkt = ebenenCache.get(doc);
  if (gemerkt && gemerkt.baum === baum) return gemerkt.ergebnis;

  const zeilen = getDocText(doc).split('\n');
  const innerste = new Int32Array(zeilen.length + 1);
  const praefix = new Int32Array(zeilen.length + 1);
  const faul = new Uint8Array(zeilen.length + 1);
  const ebenen = [];

  const trageEin = (knoten, istZitat) => {
    const von = doc.lineAt(knoten.from).number;
    const bis = doc.lineAt(Math.max(knoten.from, knoten.to - 1)).number;
    const kennung = ebenen.length + 1;
    let einzug = 0;
    for (let n = von; n <= bis; n++) {
      innerste[n] = kennung;
      const rest = zeilen[n - 1].slice(praefix[n]);
      if (faul[n]) continue;
      let laenge;
      let voll;
      if (istZitat) {
        const m = ZITAT_RE.exec(rest);
        laenge = m ? m[0].length : 0;
        voll = m !== null;
      } else if (n === von) {
        const kopf = listenKopf(rest);
        einzug = kopf ? kopf.einzug : 0;
        laenge = kopf ? kopf.laenge : 0;
        voll = kopf !== null;
      } else {
        ({ laenge, voll } = leerraumBis(rest, einzug));
      }
      praefix[n] += laenge;
      if (!voll && rest.trim() !== '') faul[n] = 1;
    }
    ebenen.push({
      von,
      bis,
      praefix: praefix.slice(von, bis + 1),
      faul: faul.slice(von, bis + 1),
    });
  };

  baum.iterate({
    enter(knoten) {
      if (!BEHAELTER.has(knoten.name)) return false;
      if (knoten.name === 'Blockquote') trageEin(knoten, true);
      else if (knoten.name === 'ListItem') trageEin(knoten, false);
      return undefined;
    },
  });

  const ergebnis = { innerste, praefix, faul, ebenen };
  ebenenCache.set(doc, { baum, ergebnis });
  return ergebnis;
}

/**
 * Inhalt eines Code-Blocks ohne Zaun-Zeilen. `quelle` ist sein Text ohne die
 * Präfixe der umschließenden Blöcke: Der Syntax-Baum teilt den Inhalt eines
 * Zauns in Zitat und Liste je Zeile auf, gelesen wird deshalb der Text. Was
 * einen Zaun öffnet und schließt, sagt die gemeinsame Regel in fence-level.js.
 */
export function zaunInhalt(quelle) {
  const zeilen = String(quelle).split('\n');
  const oeffnung = zaunOeffnung(zeilen[0]);
  if (!oeffnung) return '';
  const zu = zeilen.length > 1 && schliesstZaun(zeilen.at(-1), oeffnung);
  return zeilen.slice(1, zu ? -1 : undefined).join('\n');
}
