// Definitionen eines Dokuments für die Live-Ansicht: Verweis-Ziele
// (`[name]: ziel`), Fußnoten (`[^id]: Text`, `^[Text]`) und Abkürzungen
// (`*[KURZ]: Langtext`). 4T-003251 (Epic 3E-000498): Die Ansicht setzt Zeile für
// Zeile und sah bis dahin nicht, was an anderer Stelle des Dokuments definiert
// ist; ein Verweis in Referenz-Form blieb roher Text, eine Fußnote zeigte ihre
// Kennung statt ihrer Nummer. Gelesen wird einmal je Dokument-Fassung und
// Syntax-Baum, nach den Regeln der gerenderten Ansicht.
'use strict';

import { syntaxTree } from '@codemirror/language';

import { getDocText } from '../app/api.js';
import { verweisDefinitionenAusBaum } from '../editor/ueberschriften.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { blockEbenen } from './live-block-praefix.js';
import { LIVE_MATH_INLINE_RE, computeMathBlockRanges } from './live-deco.js';
import { computeCommentRanges, detectFrontmatterLines } from './live-marker-fields.js';
import { positionInsideCode } from './live-shared.js';

const VERWEIS_DEF_RE = /^\[((?:\\.|[^\\\]])+)\]:\s*(<[^<>\n]*>|\S+)/;
const FUSSNOTE_DEF_RE = /^ {0,3}\[\^([^\s\]]+)\]:/;
const ABKUERZUNG_DEF_RE = /^ {0,3}\*\[((?:\\.|[^\\[\]])+)\]:[ \t]*(\S.*?)[ \t]*$/;
// Direkt geschriebene Fußnote (eine Klammer-Ebene darin) oder Verweis.
const FUSSNOTE_RE = /\^\[((?:\\.|[^\\[\]\n]|\[[^[\]\n]*\])+)\]|\[\^([^\s\]]+)\]/g;

// Vergleichbare Form eines Kurznamens: Groß- und Kleinschreibung und die Menge
// des Leerraums zählen nicht (normalizeReference der Anzeige).
export const kurzname = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase().toUpperCase();

const inBereich = (bereiche, pos) => bereiche.some((b) => b.from <= pos && pos < b.to);

// Ist das Zeichen an `pos` mit `\` geschrieben?
function istMaskiert(text, pos) {
  let n = 0;
  while (text[pos - 1 - n] === '\\') n++;
  return n % 2 === 1;
}

// Verweis-Ziele nach Kurzname; die erste Definition gilt. Fußnoten stehen im
// Baum ebenso, sind aber keine Verweise. Was in einem `%%`-Kommentar oder im
// Kopf-Block steht, ist wie in der gerenderten Ansicht keine Definition.
function leseVerweise(state, bereiche) {
  const verweise = new Map();
  for (const quelle of verweisDefinitionenAusBaum(state, bereiche)) {
    const m = VERWEIS_DEF_RE.exec(quelle);
    if (!m || m[1][0] === '^') continue;
    const name = kurzname(m[1]);
    if (!verweise.has(name)) verweise.set(name, { ziel: m[2], quelle });
  }
  return verweise;
}

function formelBereiche(state, text) {
  if (!text.includes('$') || !isExtensionActive('katex')) return [];
  const bereiche = computeMathBlockRanges(state).map(({ from, to }) => ({ from, to }));
  for (const m of text.matchAll(LIVE_MATH_INLINE_RE)) {
    bereiche.push({ from: m.index, to: m.index + m[0].length });
  }
  return bereiche;
}

// Die Verweise auf Fußnoten in Dokument-Reihenfolge mit ihrer Nummer. Gezählt
// wird nach dem ersten Vorkommen, nicht nach der Kennung; ein weiterer Verweis
// auf dieselbe Fußnote trägt sie mit einem Zähler dahinter (`1:1`).
function zaehleFussnoten(state, text, namen, defStellen, ausgenommen) {
  const verweise = [];
  const nummern = new Map(); // Kennung -> { nummer, anzahl }
  let formeln = null;
  let naechste = 1;
  for (const m of text.matchAll(FUSSNOTE_RE)) {
    const from = m.index;
    const id = m[2] ?? null;
    if (id !== null && (!namen.has(id) || defStellen.has(from) || text[from + m[0].length] === '('))
      continue;
    if (istMaskiert(text, from) || ausgenommen(from)) continue;
    formeln ??= formelBereiche(state, text);
    if (inBereich(formeln, from)) continue;
    const eintrag = (id !== null && nummern.get(id)) || { nummer: naechste++, anzahl: 0 };
    if (id !== null) nummern.set(id, eintrag);
    verweise.push({
      from,
      to: from + m[0].length,
      id,
      inhalt: m[1] ?? null,
      nummer: eintrag.nummer,
      text: eintrag.anzahl > 0 ? `${eintrag.nummer}:${eintrag.anzahl}` : String(eintrag.nummer),
    });
    eintrag.anzahl++;
  }
  return verweise;
}

const definitionenCache = new WeakMap(); // doc -> { baum, ergebnis }

/**
 * - `verweise`: Map Kurzname -> `{ ziel, quelle }`
 * - `fussnoten`: Verweise `{ from, to, id, inhalt, nummer, text }`; `id` ist
 *   `null` bei einer direkt geschriebenen Fußnote, `inhalt` dann ihr Text
 * - `fussnotenNamen`: Set der definierten Kennungen
 * - `abkuerzungen`: Map Kurzform -> `{ langtext, suche }`
 * - `abkuerzungsZeilen`: Set der Zeilen, die eine Abkürzung definieren
 */
export function dokumentDefinitionen(state) {
  const { doc } = state;
  const baum = syntaxTree(state);
  const gemerkt = definitionenCache.get(doc);
  if (gemerkt && gemerkt.baum === baum) return gemerkt.ergebnis;

  const text = getDocText(doc);
  const kommentare = computeCommentRanges(doc);
  const kopf = detectFrontmatterLines(doc);
  const inhaltAb = kopf ? doc.line(kopf.toLine).to + 1 : 0;
  const ausgenommen = (pos) =>
    pos < inhaltAb || inBereich(kommentare, pos) || positionInsideCode(state, pos);

  const fussnotenNamen = new Set();
  const defStellen = new Set();
  const abkuerzungen = new Map();
  const abkuerzungsZeilen = new Set();
  if (text.includes(']:')) {
    const { praefix } = blockEbenen(state);
    // Nur die Zeilen mit `]:`, nicht jede Zeile des Dokuments.
    let ab = text.indexOf(']:');
    while (ab !== -1) {
      const zeile = doc.lineAt(ab);
      ab = text.indexOf(']:', zeile.to);
      const rest = zeile.text.slice(praefix[zeile.number]);
      const stelle = zeile.from + praefix[zeile.number] + rest.search(/\S/);
      const fussnote = FUSSNOTE_DEF_RE.exec(rest);
      const abkuerzung = fussnote ? null : ABKUERZUNG_DEF_RE.exec(rest);
      if ((!fussnote && !abkuerzung) || ausgenommen(stelle)) continue;
      if (fussnote) {
        fussnotenNamen.add(fussnote[1]);
        defStellen.add(stelle);
        continue;
      }
      abkuerzungsZeilen.add(zeile.number);
      const kurz = abkuerzung[1].replace(/\\(.)/g, '$1');
      if (abkuerzungen.has(kurz)) continue;
      const maskiert = kurz.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      abkuerzungen.set(kurz, {
        langtext: abkuerzung[2],
        // K-04 (4T-000310): einmal je Dokument-Fassung gebaut; matchAll klont
        // das Muster, ein geteiltes Objekt ist damit gefahrlos.
        suche: new RegExp(`(?<![\\p{L}\\p{N}_])${maskiert}(?![\\p{L}\\p{N}_])`, 'gu'),
      });
    }
  }
  const ergebnis = {
    verweise: text.includes(']:')
      ? leseVerweise(state, { kopfEnde: kopf ? kopf.toLine : 0, kommentare })
      : new Map(),
    fussnoten: text.includes('^')
      ? zaehleFussnoten(state, text, fussnotenNamen, defStellen, ausgenommen)
      : [],
    fussnotenNamen,
    abkuerzungen,
    abkuerzungsZeilen,
  };
  definitionenCache.set(doc, { baum, ergebnis });
  return ergebnis;
}

// Name, unter dem ein Verweis- oder Bild-Knoten ohne Adresse nachschlägt: das
// zweite Klammerpaar, sonst der Text im ersten.
function nachschlageName(state, knoten) {
  const label = knoten.getChild('LinkLabel');
  const imLabel = label ? state.doc.sliceString(label.from + 1, label.to - 1) : '';
  if (imLabel) return kurzname(imLabel);
  const ab = knoten.from + (knoten.name === 'Image' ? 2 : 1);
  return kurzname(state.doc.sliceString(ab, (label ? label.from : knoten.to) - 1));
}

/**
 * Adresse eines Verweises oder Bildes in Referenz-Form, `null` ohne Definition.
 * Der Parser des Editors meldet jede eckige Klammer als Verweis, erst die
 * Definition macht sie dazu; `[[name]]` ist ein Wiki-Link und keiner von beiden.
 */
export function zielAusDefinition(state, knoten) {
  const { doc } = state;
  if (
    doc.sliceString(Math.max(0, knoten.from - 1), knoten.from) === '[' &&
    doc.sliceString(knoten.to, knoten.to + 1) === ']'
  )
    return null;
  return dokumentDefinitionen(state).verweise.get(nachschlageName(state, knoten))?.ziel ?? null;
}

/**
 * Verweis, der das Bild von `von` bis `bis` umschließt (`[![Alt](bild)](ziel)`),
 * oder `null`. `allein` trägt den Quelltext des Verweises, wenn er nichts
 * außer dem Bild enthält (4T-003253).
 */
export function verweisUmBild(state, von, bis) {
  let knoten = syntaxTree(state).resolveInner(von, 1);
  while (knoten && knoten.name !== 'Link') knoten = knoten.parent;
  if (!knoten || knoten.to < bis) return null;
  const adresse = knoten.getChild('URL');
  const marken = knoten.getChildren('LinkMark');
  let ziel = adresse ? state.doc.sliceString(adresse.from, adresse.to) : null;
  if (!adresse) ziel = marken.length >= 4 ? '' : zielAusDefinition(state, knoten);
  if (ziel === null || marken.length < 2) return null;
  const allein = marken[0].to === von && marken[1].from === bis;
  return { ziel, allein: allein ? state.doc.sliceString(knoten.from, knoten.to) : '' };
}

/**
 * Was die Pipeline über das übrige Dokument wissen muss, um den Block-Text
 * `quelle` ab der Stelle `von` allein zu setzen (Option `definitionen`), oder
 * `null`, wenn er keine Definition benutzt. Enthalten ist nur Benutztes, damit
 * eine Änderung an anderer Stelle das Widget nicht neu baut.
 */
export function definitionenFuerBlock(state, quelle, von) {
  const { verweise, fussnoten, fussnotenNamen, abkuerzungen } = dokumentDefinitionen(state);
  const zeilen = [];
  if (quelle.includes('[')) {
    const vergleichbar = kurzname(quelle);
    for (const [name, { quelle: definition }] of verweise) {
      if (vergleichbar.includes(name)) zeilen.push(definition);
    }
  }
  for (const [kurz, { langtext }] of abkuerzungen) {
    if (quelle.includes(kurz)) zeilen.push(`*[${kurz.replace(/[\\[\]]/g, '\\$&')}]: ${langtext}`);
  }
  let davor = [];
  if (isExtensionActive('footnotes') && /\^\[|\[\^/.test(quelle)) {
    for (const id of fussnotenNamen) {
      if (quelle.includes(`[^${id}]`)) zeilen.push(`[^${id}]: ${id}`);
    }
    const jeNummer = new Map();
    for (const f of fussnoten) {
      if (f.from >= von) break;
      const eintrag = jeNummer.get(f.nummer) ?? { id: f.id, anzahl: 0 };
      eintrag.anzahl++;
      jeNummer.set(f.nummer, eintrag);
    }
    davor = [...jeNummer.values()];
  }
  if (zeilen.length === 0 && davor.length === 0) return null;
  return { text: zeilen.join('\n\n'), fussnotenDavor: davor };
}
