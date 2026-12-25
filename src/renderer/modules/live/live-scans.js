// Erkennungs-Muster und Dokument-Scans des Live-Modus (Regex-Konstanten,
// WeakMap-gecachte Zeilen-Scans, Kontext- und Fussnoten-Suchen).
// 4T-000982 (Epic 3E-000196): aus live-widgets.js herausgelöst; reine Analyse ohne
// Decoration- oder Widget-Bezug, deshalb nur von api, den geteilten
// Callout-Typen und dem gemeinsamen Leser der Verweis-Definitionen abhängig.
'use strict';

import { syntaxTree } from '@codemirror/language';

import { calloutTypeKey, containerKind } from '../../../shared/callouts.js';
import { getDocText } from '../app/api.js';
import { verweisDefinitionenAusBaum } from '../editor/ueberschriften.js';
// 4T-002864 (Bündel 3E-000494): die Kommentar-Bereiche des Editors für die
// Fußnoten-Suche.
import { computeCommentRanges } from './live-marker-fields.js';

// 4T-000476 (Epic 3E-000088): CommonMark-Destination in spitzen Klammern
// (<Mein Ziel.md>) — der Lezer-URL-Knoten umfasst die Klammern selbst.
// Klick-Pfad (file:resolveLink) und Bild-Auflösung erwarten den rohen
// Zielwert, deshalb werden umschließende Klammern hier abgestreift.
export function stripAngleDestination(url) {
  const s = String(url || '');
  return s.startsWith('<') && s.endsWith('>') ? s.slice(1, -1) : s;
}

// 4T-000081: Highlight (`==Text==`). Identisches Pattern wie EDITOR_MARK_RE
// im markMarkerField (live-marker-fields.js); im Live-Plugin als Regex-Pass
// parallel zur Lezer-Iteration, weil kein Standard-Lezer-Knoten existiert.
// Die existierende cm-mark-marker-Klasse aus markMarkerField bleibt fuer
// die gelbe Hinterlegung des Inhalts aktiv.
export const LIVE_HIGHLIGHT_RE = /(?<!\\)==([^=\n][^\n]*?)(?<!\\)==/g;

// 4T-000081: Tag-Erkennung. Spiegelt die Regeln aus tagsPlugin (src/shared/markdown/plugins.js)
// (`#` am Zeilenanfang oder nach Nicht-Wortzeichen, Tag-Zeichen
// [\p{L}\p{N}_/-]+, kein Slash am Rand, mindestens ein Buchstabe, kein
// Hex-Farbcode). Lookbehind sorgt dafuer, dass m.index die `#`-Position
// ist; ohne Lookbehind muesste die Vorgaenger-Char-Position rausgerechnet
// werden.
export const LIVE_TAG_RE = /(?<![\p{L}\p{N}_#])#([\p{L}\p{N}_/-]+)/gu;
export const LIVE_TAG_HEX_COLOR = /^[0-9a-f]{3,8}$/i;
export const LIVE_TAG_HAS_LETTER = /[\p{L}]/u;

// 4T-000082: Wiki-Link-Erkennung. Pattern matched `[[Inhalt]]`, Inhalt darf
// keine Klammern und keinen Zeilenumbruch enthalten. Inhalt kann
// `Datei`, `Datei#Anker`, `Datei^block-id`, `Datei|Alias`,
// `Datei#Anker|Alias` sein; Aufloesung im Klick-Handler ueber activateLink.
export const LIVE_WIKILINK_RE = /\[\[([^[\]\n]+?)\]\]/g;

// 4T-000082: Footnote-Verweis-Erkennung. Lookahead `(?!:)` schliesst
// Definitionen (`[^id]:`) aus, sodass nur die Verweis-Variante als
// hochgestellt gerendert wird. id-Pattern wie in EDITOR_FOOTNOTE_RE
// (live-marker-fields.js).
export const LIVE_FOOTNOTE_REF_RE = /\[\^([\w-]+)\](?!:)/g;

// 4T-000197: Emoji-Shortcode-Kandidaten. Zeichenklasse deckt die Keys des
// full-Sets ab (lowercase, Ziffern, `_`, `+`, `-`). Ob ein Kandidat
// wirklich ein Shortcode ist, entscheidet der Lookup in emojiDefs —
// bei Nicht-Treffern wird ab dem schliessenden `:` weitergesucht
// (es koennte das oeffnende des naechsten Kandidaten sein), identisch
// zur Plugin-Scan-Semantik im Render-Pfad.
export const LIVE_EMOJI_RE = /:([a-z0-9_+-]+):/g;

// 4T-000197: Abbreviation-Definitionen scannen (`*[KUERZEL]: Langtext`).
// WeakMap-Cache pro Doc-Version (Muster computeCalloutScan). defLines
// traegt die Zeilen-Nummern der Definitionszeilen — dort wird kein
// Vorkommen dekoriert (die Zeile bleibt im Live-Modus sichtbar, analog
// zu Footnote-Definitionen; dokumentierte Einschraenkung).
const abbrScanCache = new WeakMap();

export function computeAbbrScan(doc) {
  const cached = abbrScanCache.get(doc);
  if (cached) return cached;
  const defs = new Map();
  const defLines = new Set();
  const ABBR_DEF_RE = /^\*\[(.+?)\]:\s*(.+?)\s*$/;
  const docLines = getDocText(doc).split('\n');
  for (let i = 0; i < docLines.length; i++) {
    const m = docLines[i].match(ABBR_DEF_RE);
    if (!m) continue;
    defs.set(m[1], m[2]);
    defLines.add(i + 1);
  }
  // K-04 (4T-000310): Vorkommen-Regex pro Kuerzel einmal pro Doc-Version
  // kompilieren (statt bei jedem Build-Durchlauf neu). matchAll klont die
  // Regex intern, ein geteiltes globales Objekt ist damit gefahrlos.
  const regexes = new Map();
  for (const abbrWord of defs.keys()) {
    const escaped = abbrWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    regexes.set(abbrWord, new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'gu'));
  }
  const result = { defs, defLines, regexes };
  abbrScanCache.set(doc, result);
  return result;
}

// 4T-000198: Bild mit Groessen-Suffix `![alt](url =WxH)`. Lezer parst das
// Suffix nicht als Image-Bestandteil (der Image-Knoten endet nach
// `![alt]`, kein URL-Child), deshalb eigener Regex-Pass. Mindestens eine
// Ziffer Pflicht (`=100x200`, `=100x`, `=x200`); andere Suffixe bleiben
// dem Render-Pfad ueberlassen.
export const LIVE_IMG_SIZE_RE = /!\[([^[\]\n]*)\]\(([^()\n]*?)\s+=(?:\d+x\d*|\d*x\d+)\)/g;

// 4T-000201: Sub-/Sup-Erkennung, gegen das jeweilige Plugin-Verhalten
// kalibriert (Fixture-Paare Render vs. Live); die Unterstreichung liest seit
// 4T-002394 `computeInsSpans` weiter unten:
// - Sub: Single-Tilde, KEIN Whitespace im Inhalt (markdown-it-sub-
//   Regel); Lookarounds schliessen `~~`-Strikethrough und Escapes aus.
// - Sup: Doppel-Caret (eigenes Plugin); kein Whitespace direkt innen.
export const LIVE_SUB_RE = /(?<![~\\])~([^~\s]+)~(?!~)/g;
export const LIVE_SUP_RE = /(?<![\^\\])\^\^(?=[^\s^])([^^\n]*?)(?<![\s\\])\^\^(?!\^)/g;

// 4T-000203: Spoiler `||Text||` (kalibriert an der scanDelims-Mechanik:
// kein Whitespace direkt innen) und Critic Markup (fuenf Formen; das
// Mapping open->close prueft der Pass, der Regex sammelt nur
// Kandidaten). Critic-Spannen werden VOR den Sub/Sup/Ins-Paessen
// gesammelt, damit `{++x++}` nicht zusaetzlich als `++x++` dekoriert
// wird (im Render-Pfad konsumiert die frueher registrierte Critic-Rule
// die Spanne ebenfalls zuerst).
export const LIVE_SPOILER_RE = /(?<![\\|])\|\|(?=[^\s|])([^|\n]*?)(?<![\s\\])\|\|(?!\|)/g;
const LIVE_CRITIC_RE = /\{(\+\+|--|~~|==|>>)([^\n{}]*?)(\+\+|--|~~|==|<<)\}/g;
const LIVE_CRITIC_CLOSE_FOR = { '++': '++', '--': '--', '~~': '~~', '==': '==', '>>': '<<' };

// 4T-002394: gültige Critic-Treffer eines Textes. Der Critic-Pass und die
// Unterstreichung lesen dieselbe Auswahl, damit beide dieselbe Spanne sehen.
export function criticTreffer(text) {
  return [...text.matchAll(LIVE_CRITIC_RE)].filter(
    (m) => LIVE_CRITIC_CLOSE_FOR[m[1]] === m[3] && (m[1] !== '~~' || m[2].indexOf('~>') >= 0),
  );
}

// 4T-002394 (Epic 3E-000493): Unterstreichung `++Text++` nach der Regel der
// gerenderten Ansicht (markdown-it-ins auf `scanDelims` und `balance_pairs`
// von markdown-it). Ein Suchmuster genügt dafür nicht: Ob eine Plus-Folge
// öffnet oder schließt, hängt an den Zeichen auf beiden Seiten, und eine Folge
// kann beides sein (`++eins++++zwei++`).
const INS_LAUF_RE = /\+{2,}/g;
const INS_LEERRAUM_RE = /[\t-\r\p{Zs}]/u;
const INS_SATZZEICHEN_RE = /[\p{P}\p{S}]/u;
const INS_LEERZEILE_RE = /\n[ \t]*\n/;

// Textrand zählt als Leerraum, wie bei `scanDelims`.
function insZeichenArt(zeichen) {
  if (!zeichen || INS_LEERRAUM_RE.test(zeichen)) return 'leer';
  return INS_SATZZEICHEN_RE.test(zeichen) ? 'satz' : 'wort';
}

// Spannen `{ from, to }` samt der Plus-Paare, relativ zum Text eines Absatzes.
// `gruppeAn(pos)` nennt das umschließende Konstrukt und wird mit steigenden
// Stellen gefragt: Ein Paar gilt nur innerhalb desselben, sonst überkreuzte es
// etwa Fettdruck oder einen Verweis. Offene Anfänge liegen deshalb je Konstrukt
// auf einem eigenen Stapel; was in einem inneren offen blieb, ist mit dessen
// Ende erledigt und wird nie wieder angesehen.
export function findInsSpans(text, gruppeAn = () => 0) {
  const spannen = [];
  const offen = new Map();
  let letztesEnde = 0;
  for (const m of text.matchAll(INS_LAUF_RE)) {
    const laenge = m[0].length;
    const vor = insZeichenArt(text[m.index - 1]);
    const nach = insZeichenArt(text[m.index + laenge]);
    const oeffnet = nach !== 'leer' && (nach !== 'satz' || vor !== 'wort');
    const schliesst = vor !== 'leer' && (vor !== 'satz' || nach !== 'wort');
    // Ein HTML-Block des Syntax-Baums kann mehrere Absätze tragen.
    if (INS_LEERZEILE_RE.test(text.slice(letztesEnde, m.index))) offen.clear();
    letztesEnde = m.index + laenge;
    const gruppe = gruppeAn(m.index);
    if (!offen.has(gruppe)) offen.set(gruppe, []);
    const stapel = offen.get(gruppe);
    // Paare derselben Folge verbinden sich nie untereinander, deshalb kommen
    // die neuen Öffner erst am Ende der Folge zu den offenen.
    const neu = [];
    let pos = m.index;
    let ueberzaehlig = laenge % 2 === 1;
    for (let rest = laenge >> 1; rest > 0; rest--) {
      if (schliesst && stapel.length > 0) {
        spannen.push({ from: stapel.pop(), to: pos + 2 });
      } else {
        // Das überzählige Zeichen bleibt außerhalb der Unterstreichung: hinter
        // den schließenden, vor den öffnenden Paaren.
        if (ueberzaehlig) pos++;
        ueberzaehlig = false;
        if (oeffnet) neu.push(pos);
      }
      pos += 2;
    }
    stapel.push(...neu);
  }
  return spannen;
}

// Blöcke des Syntax-Baums, deren Text die gerenderte Ansicht als einen
// Absatz liest. HTML gehört dazu, weil die Anzeige es als Text ausgibt.
const INS_BLOCK_RE =
  /^(?:Paragraph|ATXHeading[1-6]|SetextHeading[12]|TableCell|LinkReference|HTMLBlock|CommentBlock)$/;
// Inhalt dieser Knoten ist kein Auszeichnungs-Text.
const INS_VERDECKT = new Set(['InlineCode', 'Image', 'Autolink', 'URL', 'LinkTitle', 'Escape']);
// Adressen im Fließtext verschlucken ihre Pluszeichen auch in der Anzeige.
const INS_ADRESSE_RE = /\b(?:https?|ftp):\/\/[^\s<>()[\]{}|"']+/gi;

// Nummer des innersten Konstrukts an einer Stelle, -1 außerhalb. `gruppen` sind
// nach ihrem Anfang geordnet und überkreuzen sich nicht; gefragt wird mit
// steigenden Stellen. Der Zeiger läuft einmal durch die Liste, eine Suche je
// Stelle ließe den Aufwand eines langen Absatzes quadratisch wachsen.
export function insGruppenZeiger(gruppen) {
  const umschliessend = [];
  let naechste = 0;
  const schliesseBis = (pos) => {
    while (umschliessend.length > 0 && gruppen[umschliessend.at(-1)].bis <= pos)
      umschliessend.pop();
  };
  return (pos) => {
    while (naechste < gruppen.length && gruppen[naechste].von <= pos) {
      schliesseBis(gruppen[naechste].von);
      umschliessend.push(naechste++);
    }
    schliesseBis(pos);
    return umschliessend.at(-1) ?? -1;
  };
}

// Vergleichbare Form eines Kurznamens: Groß- und Kleinschreibung und die Menge
// des Leerraums zählen nicht (normalizeReference der Anzeige).
const kurzname = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase().toUpperCase();

// Kurznamen aller Verweis-Definitionen `[name]: ziel`, je Syntax-Baum einmal
// gelesen. Fußnoten stehen im Baum ebenso, sind aber keine Verweise.
const kurznamenCache = new WeakMap();

function definierteKurznamen(state) {
  const baum = syntaxTree(state);
  let namen = kurznamenCache.get(baum);
  if (!namen) {
    namen = new Set();
    for (const quelle of verweisDefinitionenAusBaum(state)) {
      const m = quelle.match(/^\[((?:\\.|[^\\\]])+)\]:/);
      if (m && m[1][0] !== '^') namen.add(kurzname(m[1]));
    }
    kurznamenCache.set(baum, namen);
  }
  return namen;
}

// Ist der Link-Knoten in der Anzeige ein Verweis? Der Parser des Editors meldet
// jede eckige Klammer als Link; ohne Adresse zählt erst die Definition.
function istVerweis(state, link) {
  if (link.getChild('URL')) return true;
  const label = link.getChild('LinkLabel');
  const imLabel = label ? state.doc.sliceString(label.from + 1, label.to - 1) : '';
  const name = imLabel || state.doc.sliceString(link.from + 1, (label ? label.from : link.to) - 1);
  return definierteKurznamen(state).has(kurzname(name));
}

// Beginn des Textes, den die Anzeige als Absatz setzt. Die Kopfzeile einer
// Hinweis-Box gehört im Baum zum Absatz, in der Anzeige ist sie der Titel und
// reiner Text. `hinweisKoepfe` sind die Zeilen aus computeCalloutScan; die
// Anzeige nimmt davon nur, was der erste Absatz seines Zitats ist.
function insTextBeginn(state, knoten, hinweisKoepfe) {
  if (knoten.name !== 'Paragraph' || hinweisKoepfe.size === 0) return knoten.from;
  const zeile = state.doc.lineAt(knoten.from);
  if (!hinweisKoepfe.has(zeile.number)) return knoten.from;
  const davor = knoten.node.prevSibling;
  if (!davor || davor.name !== 'QuoteMark' || davor.prevSibling) return knoten.from;
  return Math.min(zeile.to + 1, knoten.to);
}

// Unterstreichungen aller Absätze, die den Bereich berühren, als
// Dokument-Stellen `{ from, innenVon, innenBis, to }`. Gelesen wird je Absatz
// und nicht je Sichtbereich, damit eine Spanne über einen Zeilenwechsel auch
// dann stimmt, wenn der Sichtbereich mitten in ihr beginnt.
// - `verdeckteSpannen(text)`: Bereiche anderer Konstrukte, deren
//   Pluszeichen nicht zählen, relativ zum Text.
// - `kommentare`: private Kommentare als Dokument-Stellen. Die Anzeige entfernt
//   sie vor dem Lesen, ihre Nachbarn stehen dort also nebeneinander.
// - `hinweisKoepfe`: Zeilen-Nummern der Kopfzeilen von Hinweis-Boxen.
export function computeInsSpans(
  state,
  from,
  to,
  { verdeckteSpannen = () => [], kommentare = [], hinweisKoepfe = new Set() } = {},
) {
  const treffer = [];
  syntaxTree(state).iterate({
    from,
    to,
    enter(knoten) {
      if (!INS_BLOCK_RE.test(knoten.name)) return undefined;
      const ab = insTextBeginn(state, knoten, hinweisKoepfe);
      const text = state.doc.sliceString(ab, knoten.to);
      if (!text.includes('++')) return false;
      // Die Definition einer Fußnote liest der Parser als Verweis-Definition;
      // nur sie erscheint in der Anzeige.
      const definition = knoten.name === 'LinkReference';
      if (definition && !text.startsWith('[^')) return false;

      const zeichen = text.split('');
      const ersetze = (von, bis, alt, neu) => {
        for (let i = Math.max(von, 0); i < bis; i++) if (zeichen[i] === alt) zeichen[i] = neu;
      };
      const gruppen = [];
      if (!definition) {
        knoten.node.cursor().iterate((kind) => {
          const von = kind.from - ab;
          const bis = kind.to - ab;
          if (INS_VERDECKT.has(kind.name)) ersetze(von, bis, '+', '*');
          else if (kind.name === 'QuoteMark') ersetze(von, bis, '>', ' ');
          else if (kind.name === 'Emphasis' || kind.name === 'StrongEmphasis')
            gruppen.push({ von, bis });
          else if (kind.name === 'Link' && istVerweis(state, kind.node)) {
            gruppen.push({ von, bis });
            const label = kind.node.getChild('LinkLabel');
            if (label) ersetze(label.from - ab, label.to - ab, '+', '*');
          }
        });
      }
      for (const [von, bis] of verdeckteSpannen(text)) ersetze(von, bis, '+', '*');
      for (const m of text.matchAll(INS_ADRESSE_RE))
        ersetze(m.index, m.index + m[0].length, '+', '*');

      // Zeilenwechsel eines Kommentars bleiben stehen, wie in der Anzeige.
      let entfernt = false;
      for (const k of kommentare) {
        const bis = Math.min(k.to - ab, text.length);
        for (let i = Math.max(k.from - ab, 0); i < bis; i++) {
          if (zeichen[i] === '\n') continue;
          zeichen[i] = '';
          entfernt = true;
        }
      }
      // Stelle im Text ohne Kommentare zu Stelle im Absatz.
      const stellen = entfernt ? [...zeichen.keys()].filter((i) => zeichen[i] !== '') : null;
      const stelle = (i) => (stellen ? stellen[i] : i);

      // Der Baum liefert äußere Knoten vor inneren.
      const zeiger = insGruppenZeiger(gruppen);
      for (const s of findInsSpans(zeichen.join(''), (pos) => zeiger(stelle(pos)))) {
        treffer.push({
          from: ab + stelle(s.from),
          innenVon: ab + stelle(s.from + 1) + 1,
          innenBis: ab + stelle(s.to - 2),
          to: ab + stelle(s.to - 1) + 1,
        });
      }
      return false;
    },
  });
  return treffer;
}

// 4T-000202: Bracketed Spans `[Text]{...}`. Marker (`[` und `]{...}`)
// werden versteckt, der Inhalt bleibt ohne Klassen-Anwendung sichtbar
// (nutzerdefinierte Klassen haben im Editor-Kontext kein CSS;
// dokumentierte Einschraenkung — die volle Wirkung zeigt das Render-
// Pane). Kein Match nach `!`/`[` (Wiki-Konstrukte) und nicht fuer
// Footnote-Referenzen (`[^...]`).
export const LIVE_SPAN_ATTRS_RE = /(?<![![\\])\[([^[\]\n^][^[\]\n]*)\]\{([^{}\n]*)\}/g;

// 4T-000202: trailing Attribut-Block an Heading-Zeilen (`# H {#id}`).
// markdown-it-attrs konsumiert den Block am Heading-Ende auch bei
// verworfenen Attributen; non-space nach `{` haelt geschweifte
// Fliesstext-Klammern (`{ so }`) heraus.
export const LIVE_HEADING_ATTRS_RE = /\{[^\s{}][^{}\n]*\}[ \t]*$/;
// 4T-000471 (Epic 3E-000087): echter (nicht escapter) Zeilenende-Marker {-}/{+}
// der Nummerierung. Wird auf inaktiven Heading-Zeilen versteckt.
export const LIVE_HEADING_MARKER_RE = /(?<!\\)\{[-+]\}[ \t]*$/;

// 4T-000198: Steht das Bild allein im Absatz? Zeilenbasierte Naeherung an
// die implicit-figures-Absatz-Definition: Zeile == Bild-Quelltext und
// beide Nachbar-Zeilen leer bzw. Doc-Grenze. Einzeiligkeit des Images ist
// durch R1-01 ohnehin Voraussetzung der Live-Ersetzung.
export function imageIsStandalone(state, line, matchText) {
  if (line.text.trim() !== matchText.trim()) return false;
  if (line.number > 1 && state.doc.line(line.number - 1).text.trim() !== '') return false;
  if (line.number < state.doc.lines && state.doc.line(line.number + 1).text.trim() !== '')
    return false;
  return true;
}

// 4T-000199: Pre-Pass fuer Definition Lists und Pandoc Line Blocks
// (WeakMap-Cache pro Doc, Muster computeCalloutScan). Beide Konstrukte
// kennt der Lezer nicht, deshalb zeilenbasierte Erkennung; die Bloecke
// werden in buildBlockWidgetValue als MarkdownBlockWidget ersetzt.
//
// Deflist-Heuristik (markdown-it-deflist empirisch gespiegelt,
// konservativ): Def-Zeile = 0-2 Spaces + ':' oder '~' + Whitespace;
// Term-Zeile = nicht-leere Zeile ohne Block-Marker-Anfang, auf die
// direkt oder nach genau einer Leerzeile eine Def-Zeile folgt. Ueber
// Leerzeilen getrennte Term-Gruppen verschmelzen zu EINEM Block, wenn
// die naechste nicht-leere Zeile eine Def-Zeile oder ein neues
// Term/Def-Paar ist (das Plugin zieht sie in dasselbe <dl>).
//
// Line-Block-Heuristik: zusammenhaengende `| `-Zeilen (bis 3 Spaces
// Einrueckung wie der Block-Ruler); `|` ohne folgendes Leerzeichen
// gehoert nicht dazu. Lezer-Table-Kontext wird beim Einbau gefiltert.
const deflistLineBlockScanCache = new WeakMap();

const DEFLIST_DEF_RE = /^ {0,2}[:~]\s/;
const LINE_BLOCK_LIVE_RE = /^ {0,3}\| /;
// Block-Marker, die eine Zeile als Deflist-TERM disqualifizieren (die
// markdown-it-Block-Regeln konsumieren sie vor der deflist-Rule):
// Heading, Blockquote, Liste, Fence, Tabelle/Line-Block, HR.
const DEFLIST_TERM_BLOCKED_RE =
  /^ {0,3}(#{1,6}\s|>|[-*+]\s|\d{1,9}[.)]\s|```|~~~|\||(?:[-*_]\s*){3,}$)/;

export function computeDeflistLineBlockScan(doc) {
  const cached = deflistLineBlockScanCache.get(doc);
  if (cached) return cached;
  const docLines = getDocText(doc).split('\n');
  const total = docLines.length;
  const isBlank = (s) => s.trim() === '';
  const isDef = (s) => DEFLIST_DEF_RE.test(s);
  const isTerm = (s) => !isBlank(s) && !isDef(s) && !DEFLIST_TERM_BLOCKED_RE.test(s);
  // Index der zugehoerigen Def-Zeile fuer einen Term bei i, -1 wenn
  // keine folgt (eine Leerzeile zwischen Term und Def ist erlaubt).
  const defIdxFor = (i) => {
    if (i + 1 < total && isDef(docLines[i + 1])) return i + 1;
    if (i + 1 < total && isBlank(docLines[i + 1]) && i + 2 < total && isDef(docLines[i + 2]))
      return i + 2;
    return -1;
  };

  const lineBlocks = [];
  const deflists = [];
  let i = 0;
  while (i < total) {
    // Line Blocks zuerst (eindeutiges Praefix-Muster).
    if (LINE_BLOCK_LIVE_RE.test(docLines[i])) {
      const fromLine = i + 1;
      while (i < total && LINE_BLOCK_LIVE_RE.test(docLines[i])) i++;
      lineBlocks.push({ fromLine, toLine: i });
      continue;
    }
    if (isTerm(docLines[i]) && defIdxFor(i) >= 0) {
      const fromLine = i + 1;
      let end = defIdxFor(i);
      let j = end + 1;
      while (j < total) {
        if (!isBlank(docLines[j])) {
          end = j;
          j++;
          continue;
        }
        // Leerzeile: gehoert nur dazu, wenn danach eine Def-Zeile oder
        // ein neues Term/Def-Paar folgt (Plugin haengt sie ans selbe dl).
        let n = j;
        while (n < total && isBlank(docLines[n])) n++;
        if (n >= total) break;
        if (isDef(docLines[n]) || (isTerm(docLines[n]) && defIdxFor(n) >= 0)) {
          j = n;
          continue;
        }
        break;
      }
      deflists.push({ fromLine, toLine: end + 1 });
      i = end + 1;
      continue;
    }
    i++;
  }
  const result = { deflists, lineBlocks };
  deflistLineBlockScanCache.set(doc, result);
  return result;
}

// 4T-000199: liegt die Position in einem Lezer-Table-Knoten? (Guard fuer
// Line Blocks — GFM-Tabellen-Zeilen matchen ebenfalls `| `.)
export function positionInsideTable(state, pos) {
  let n = syntaxTree(state).resolveInner(pos, 1);
  while (n) {
    if (n.name === 'Table') return true;
    n = n.parent;
  }
  return false;
}

// 4T-000200: Custom-Container-Scan (WeakMap-Cache pro Doc). Erkennt Top-
// Level-Bloecke `::: name [Titel]` bis zur schliessenden Marker-Zeile
// gleicher oder groesserer Laenge; ohne Schluss-Marker laeuft der Block
// bis zum Doc-Ende (markdown-it-container-Verhalten, empirisch
// verifiziert). Innere Container (laengere Marker aussen) werden
// uebersprungen — nur Top-Level wird gestylt (dokumentierte
// Einschraenkung, analog Callout-Nesting). Marker-Einrueckung bis drei
// Spaces wie im Plugin.
const containerScanCache = new WeakMap();

// 4T-001914 (Epic 3E-000320): Name in jeder Schreibweise (Container-Stelle 4),
// eingeordnet über containerKind wie im Render-Weg (Container-Stelle 5). Die Info trägt
// die Art (`kind`), den Schlüssel als `type` — den der Typ-Tafel bei einer
// Hinweis-Box, sonst die kleingeschriebene Form — und den Namen, wie er
// geschrieben ist, als `name` für den Titel der neutralen Box.
const CONTAINER_LIVE_HEADER_RE = /^ {0,3}(:{3,})\s*([A-Za-z][A-Za-z0-9-]*)([ \t]+(.*?))?[ \t]*$/;

export function computeContainerScan(doc) {
  const cached = containerScanCache.get(doc);
  if (cached) return cached;
  const containerInfos = [];
  const docLines = getDocText(doc).split('\n');
  let i = 0;
  while (i < docLines.length) {
    const m = docLines[i].match(CONTAINER_LIVE_HEADER_RE);
    if (!m) {
      i++;
      continue;
    }
    const markerLen = m[1].length;
    let closeIdx = -1;
    for (let j = i + 1; j < docLines.length; j++) {
      const cm = docLines[j].match(/^ {0,3}(:{3,})[ \t]*$/);
      if (cm && cm[1].length >= markerLen) {
        closeIdx = j;
        break;
      }
    }
    const endIdx = closeIdx >= 0 ? closeIdx : docLines.length - 1;
    const art = containerKind(m[2], m[4] || '');
    containerInfos.push({
      type: art.kind === 'callout' ? art.type : art.key || 'columns',
      kind: art.kind,
      name: m[2],
      overrideTitle: (m[4] || '').trim(),
      isCallout: art.kind === 'callout',
      headerLineNo: i + 1,
      endLineNo: endIdx + 1,
      hasClose: closeIdx >= 0,
    });
    i = endIdx + 1;
  }
  const result = { containerInfos };
  containerScanCache.set(doc, result);
  return result;
}

// R1-05 (4T-000180): Callout-Zeilen-Scan pro Doc-Version cachen. Der Scan
// (Voll-Text-Split plus Zeilen-Regexes) lief zuvor bei jeder Cursor-
// Bewegung und jedem Viewport-Scroll komplett neu, haengt aber nur vom
// Doc-Inhalt ab. CALLOUT_TYPES ist statisch.
const calloutScanCache = new WeakMap();

export function computeCalloutScan(doc) {
  const cached = calloutScanCache.get(doc);
  if (cached) return cached;
  const calloutLines = new Set();
  const calloutInfos = [];
  const docLines = getDocText(doc).split('\n');
  // R1-13 (4T-000186): Header-Muster an markdown-it angeglichen —
  // (a) `>` ohne Pflicht-Leerzeichen vor `[!type]` (CommonMark erlaubt
  //     den Blockquote-Marker ohne folgendes Space),
  // (b) Einrueckung maximal drei Spaces (ab vier Spaces parst markdown-it
  //     einen Code-Block, kein Callout; flache Listen-Callouts mit zwei
  //     bis drei Spaces bleiben abgedeckt, tiefere Listen-Ebenen verlieren
  //     nur das Live-Styling — der Render-Pfad zeigt sie weiterhin korrekt),
  // (c) Override-Titel auch ohne Leerzeichen nach `[!type][+-]`.
  // Bewusst NICHT nachgebaut: Lazy-Continuation (Body-Zeilen ohne `>`) —
  // zeilenbasiert nicht zuverlaessig erkennbar, Fehlertoleranz waere
  // schlechter als die heutige Einschraenkung (dokumentierte Rest-Differenz).
  // 4T-001864 (Epic 3E-000320): Typ-Name in jeder Schreibweise (Stelle 3),
  // nachgeschlagen über calloutTypeKey (Stelle 4). Die Info trägt den
  // Tafel-Schlüssel, weil Zeilen-Klasse, Symbol und Standard-Titel an ihm
  // hängen; der Text der Zeile bleibt, wie er geschrieben ist.
  const CALLOUT_LIVE_HEADER_RE = /^ {0,3}>[ \t]*\[!([A-Za-z]+)\]([+-]?)[ \t]*(.*?)[ \t]*$/;
  for (let i = 0; i < docLines.length; i++) {
    const headerMatch = docLines[i].match(CALLOUT_LIVE_HEADER_RE);
    const type = headerMatch ? calloutTypeKey(headerMatch[1]) : null;
    if (!type) continue;
    const headerLineNo = i + 1;
    calloutLines.add(headerLineNo);
    let lastLineNo = headerLineNo;
    for (let j = i + 1; j < docLines.length; j++) {
      if (/^ {0,3}>/.test(docLines[j])) {
        calloutLines.add(j + 1);
        lastLineNo = j + 1;
      } else break;
    }
    calloutInfos.push({
      type,
      foldChar: headerMatch[2] || '',
      overrideTitle: (headerMatch[3] || '').trim(),
      headerLineNo,
      lastLineNo,
    });
  }
  const result = { calloutLines, calloutInfos };
  calloutScanCache.set(doc, result);
  return result;
}

// 4T-000082: Footnote-Definition im Doc suchen. Liefert den Definitions-Text
// der ersten Zeile (alles nach `[^id]:`). Mehrzeilige Definitionen werden
// vereinfacht zur ersten Zeile gekuerzt — Tooltip soll kompakt bleiben.
export function findFootnoteDefinitionText(doc, id) {
  if (!id) return null;
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^\\[\\^' + escaped + '\\]:\\s*(.+?)\\s*$', 'm');
  // 4T-002864 (Bündel 3E-000494): gesucht wird im Text mit geleerten
  // Kommentaren, der Hinweis entsteht aus der Zeile ohne sie.
  const { geleert, kommentare } = textMitGeleertenKommentaren(doc);
  const m = geleert.match(re);
  if (!m) return null;
  if (!kommentare.length) return m[1];
  const ende = m.index + m[0].length;
  const sichtbar = ohneBereiche(getDocText(doc), m.index, ende, kommentare);
  const ohne = sichtbar.match(re);
  return ohne ? ohne[1] : null;
}

// 4T-002864 (Bündel 3E-000494): Eine Fußnoten-Definition in einem privaten
// Kommentar ergibt weder Hinweis noch Sprungziel, und ein Kommentar in einer
// Definition steht nicht im Hinweis (Story 4S-001261, AK5). Gesucht wird in
// einem gleich langen Text, in dem jedes Kommentar-Zeichen außer dem
// Zeilenumbruch ein Leerzeichen ist; so bleiben alle Stellen, also auch die
// Sprung-Stelle, die des Dokuments. Die Bereiche kommen aus derselben Erkennung
// wie das Verbergen im Editor (Code-Spanne, Zaun und `\%%` bleiben, ein
// unpaariger Marker verbirgt den Rest) und gelten in jedem Schalt-Zustand der
// Erweiterung «Kommentare». Gemerkt je Dokument-Fassung.
const geleertCache = new WeakMap(); // doc -> { kommentare, geleert }

function textMitGeleertenKommentaren(doc) {
  const kommentare = computeCommentRanges(doc);
  const gemerkt = geleertCache.get(doc);
  if (gemerkt && gemerkt.kommentare === kommentare) return gemerkt;
  const text = getDocText(doc);
  let geleert = text;
  if (kommentare.length) {
    const teile = [];
    let pos = 0;
    for (const k of kommentare) {
      teile.push(text.slice(pos, k.from), text.slice(k.from, k.to).replace(/[^\n]/g, ' '));
      pos = k.to;
    }
    teile.push(text.slice(pos));
    geleert = teile.join('');
  }
  const ergebnis = { kommentare, geleert };
  geleertCache.set(doc, ergebnis);
  return ergebnis;
}

// Der Text zwischen `von` und `bis` ohne die Kommentar-Bereiche darin.
function ohneBereiche(text, von, bis, kommentare) {
  let out = '';
  let pos = von;
  for (const k of kommentare) {
    if (k.to <= pos || k.from >= bis) continue;
    if (k.from > pos) out += text.slice(pos, k.from);
    pos = Math.max(pos, k.to);
  }
  if (pos < bis) out += text.slice(pos, bis);
  return out;
}

// 4T-000082: Footnote-Definition-Range im Doc suchen. Liefert {from, to} des
// `[^id]:`-Markers (nicht des kompletten Definitions-Texts), reicht zum
// Hinscrollen.
export function findFootnoteDefinitionRange(doc, id) {
  if (!id) return null;
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^\\[\\^' + escaped + '\\]:', 'm');
  // 4T-002864 (Bündel 3E-000494): ohne Definitionen in privaten Kommentaren; der
  // gleich lange Text lässt die Sprung-Stelle unverändert.
  const m = textMitGeleertenKommentaren(doc).geleert.match(re);
  if (!m) return null;
  return { from: m.index, to: m.index + m[0].length };
}
