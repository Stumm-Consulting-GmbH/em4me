// 4T-002558 (Epic 3E-000390): Ermittlung der Überschriften aus dem Lezer-Baum,
// gemeinsam genutzt vom Falt-Aufbau (folding.js), vom Inhaltsverzeichnis-Panel
// (panels/panel-outline.js) und vom Inhaltsverzeichnis-Block der Live-Ansicht
// (live/live-toc.js). Aus folding.js und panel-outline.js herausgezogen, statt
// die Erkennung ein drittes Mal zu schreiben; das Verhalten von Panel und
// Faltung ändert sich dadurch nicht.
//
// Für den Block liefert das Modul die Quellzeilen der Überschriften, nicht
// ihren Text: Der Paritäts-Nachweis im Task 4T-002558 hat gezeigt, dass der
// bereinigte Zeilentext des Panels bei Inline-Auszeichnung (Fett, Code-Span,
// Verweis) und bei einem expliziten `{#id}` andere Anker ergibt als die
// gerenderte Ansicht. Die Pipeline zerlegt die Quellzeilen deshalb selbst
// (src/shared/markdown/plugins/toc.js), mit denselben Regeln wie das Dokument.
'use strict';

import { syntaxTree } from '@codemirror/language';

const UEBERSCHRIFT_KNOTEN = /^(?:ATX|Setext)Heading([1-6])$/;
const ATX_ZEILE = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;

// Ebene eines Knotens im Lezer-Baum, 0 für alles, was keine Überschrift ist.
export function ueberschriftEbene(nodeName) {
  const m = UEBERSCHRIFT_KNOTEN.exec(nodeName);
  return m ? parseInt(m[1], 10) : 0;
}

// Extrahiert den Text einer Heading-Zeile aus dem Doc, mit ATX- bzw. Setext-
// Bereinigung. Trailing '#' bei ATX werden mit entfernt. (Aus panel-outline.js
// übernommen, dort weiter exportiert.)
export function extractHeadingText(doc, lineNumber) {
  if (lineNumber < 1 || lineNumber > doc.lines) return '';
  return titelAusZeile(doc.line(lineNumber).text);
}

// 4T-002864 (Bündel 3E-000494): die Bereinigung von extractHeadingText für einen
// gegebenen Zeilentext, damit sie auch für die Zeile ohne Kommentare gilt.
function titelAusZeile(zeile) {
  // 4T-000202: trailing Attribut-Block ({#id}/{.klasse}, markdown-it-attrs)
  // gehoert nicht in den Outline-Titel — der Render strippt ihn ebenso.
  const raw = zeile.replace(/\{[^\s{}][^{}]*\}[ \t]*$/, '');
  const atx = ATX_ZEILE.exec(raw);
  if (atx) return atx[1].trim();
  return raw.trim();
}

// 4T-000471 (Epic 3E-000087): Roh-Titel einer Heading-Zeile OHNE Attribut-/
// Marker-Strip, weil die Marker-Erkennung des Nummerierungs-Kerns das
// unveränderte Zeilenende (`{-}`/`{+}`) braucht. Nur der `#`-Präfix fällt weg.
// 4T-002864 (Bündel 3E-000494): von Panel und Live-Ansicht hierher geholt,
// statt zweimal gleich zu stehen.
function rohTitelAusZeile(zeile) {
  const atx = ATX_ZEILE.exec(zeile);
  if (atx) return atx[1];
  return zeile.trim();
}

// 4T-002864 (Bündel 3E-000494): Die Überschriften einer Falt-Struktur so, wie
// die gerenderte Ansicht sie zeigt (Story 4S-001261, AK1). Eine Überschrift,
// deren erstes Zeichen in einem `%%`-Kommentar liegt, fällt weg; Kommentare im
// Titel werden herausgeschnitten, bevor Titel (`titel`) und Roh-Titel für die
// Nummerierung (`rohTitel`) entstehen. So wirkt ein `{-}` auch vor einem
// Kommentar am Zeilenende. Die Bereiche (`kommentare`) reicht der Aufrufer aus
// computeCommentRanges (live/live-marker-fields.js), derselben Erkennung wie
// das Verbergen im Editor, gültig in jedem Schalt-Zustand der Erweiterung
// «Kommentare»; das Modul bleibt so ohne Fenster-Abhängigkeit. Das Ergebnis
// wird je Dokument-Fassung und Liste gemerkt, weil Inhaltsverzeichnis und
// aktive Zeile bei jeder Cursor-Bewegung fragen.
const sichtbarCache = new WeakMap(); // doc -> { headings, kommentare, liste }

export function sichtbareUeberschriften(doc, headings, kommentare) {
  const gemerkt = sichtbarCache.get(doc);
  if (gemerkt && gemerkt.headings === headings && gemerkt.kommentare === kommentare) {
    return gemerkt.liste;
  }
  const liste = [];
  for (const h of headings) {
    if (h.fromLine < 1 || h.fromLine > doc.lines) continue;
    const zeile = doc.line(h.fromLine);
    const ansatz = zeile.from + (zeile.text.length - zeile.text.trimStart().length);
    if (kommentare.some((k) => k.from <= ansatz && k.to > ansatz)) continue;
    const text = kommentare.length
      ? ohneKommentare(doc, zeile.from, zeile.to, kommentare)
      : zeile.text;
    liste.push({ ...h, titel: titelAusZeile(text), rohTitel: rohTitelAusZeile(text) });
  }
  sichtbarCache.set(doc, { headings, kommentare, liste });
  return liste;
}

// Quelltext eines Bereichs ohne die Kommentar-Bereiche darin (die Pipeline
// entfernt `%%…%%` vor dem Rendern ebenso).
function ohneKommentare(doc, from, to, kommentare) {
  let text = '';
  let pos = from;
  for (const k of kommentare) {
    if (k.to <= pos || k.from >= to) continue;
    if (k.from > pos) text += doc.sliceString(pos, k.from);
    pos = Math.max(pos, k.to);
  }
  if (pos < to) text += doc.sliceString(pos, to);
  return text;
}

// 4T-003247 (Epic 3E-000498): Rohes HTML liest der Lezer-Baum als einen Block;
// die Anzeige liest es als Text und darin eine Überschrift, sobald eine Zeile so
// aussieht. Ob es eine ist, entscheidet die Pipeline.
const HTML_KNOTEN = /^(?:HTMLBlock|CommentBlock|ProcessingInstructionBlock)$/;
const WIE_UEBERSCHRIFT =
  /^(?:[ \t]*(?:>|[-+*]|\d+[.)]))*[ \t]*(?:#{1,6}(?:[ \t]|$)|=+[ \t]*$|-+[ \t]*$)/m;

// 4T-003247: Quelltext eines Knotens ohne Kommentare und ohne den Vorsatz seines
// Behälters (`> ` oder Einzug eines Listenpunkts) in den Folgezeilen, dazu je
// Zeile dieses Quelltexts die Zeile im Dokument. Mit Vorsatz wäre die
// Unterstreichung in `> Titel` / `> ---` für die Pipeline keine.
function abschnittAus(doc, node, kommentare) {
  const erste = doc.lineAt(node.from);
  const spalte = node.node.parent?.type.isTop ? 0 : node.from - erste.from;
  let quelle = '';
  const zeilen = [erste.number];
  for (let zeile = erste; ; zeile = doc.line(zeile.number + 1)) {
    const von = zeile === erste ? node.from : zeile.from + vorsatzLaenge(zeile.text, spalte);
    quelle += ohneKommentare(doc, von, Math.min(zeile.to, node.to), kommentare);
    if (zeile.to >= node.to) return { quelle, zeilen };
    // Ein Kommentar über das Zeilenende hinweg nimmt auch den Umbruch mit.
    if (kommentare.some((k) => k.from <= zeile.to && k.to > zeile.to)) continue;
    quelle += '\n';
    zeilen.push(zeile.number + 1);
  }
}

// Führende Zeichen einer Folgezeile, die zum Behälter gehören, höchstens so
// viele, wie der Knoten in seiner ersten Zeile eingerückt ist.
function vorsatzLaenge(text, spalte) {
  let n = 0;
  while (n < spalte && (text[n] === ' ' || text[n] === '\t' || text[n] === '>')) n++;
  return n;
}

// Blöcke, in denen kein weiterer Block steht; der Lauf nach Verweis-Definitionen
// steigt nicht in sie hinab.
const BLATT_RE = /^(?:Paragraph|Table|FencedCode|CodeBlock|HTMLBlock|(?:ATX|Setext)Heading\d)$/;

// Gemeinsamer Lauf über die Knoten der obersten Art `art(name)`; `null` heißt,
// nicht in den Knoten hinabzusteigen. Der Lauf übergeht den
// Kopf-Block bis `kopfEnde` (Lezer liest `schlüssel: wert` vor `---` als
// Setext-Überschrift, die Pipeline schneidet den Kopf-Block vorher ab) und jeden
// Knoten, der in einem `%%`-Kommentar beginnt (`kommentare`, die Bereiche bei
// aktiver Erweiterung); Inline-Kommentare schneidet er aus dem Quelltext heraus.
// 4T-003195: `baum` ist ein schon zu Ende zerlegter Baum (Sprung in ein langes
// Dokument); ohne ihn gilt der Baum des Zustands.
function knotenAusBaum(state, { kopfEnde = 0, kommentare = [], baum = null }, art) {
  const doc = state.doc;
  const liste = [];
  (baum || syntaxTree(state)).iterate({
    enter(node) {
      const wert = art(node.name);
      if (wert === null) return false;
      if (!wert) return;
      const zeile = doc.lineAt(node.from).number;
      if (zeile <= kopfEnde) return false;
      if (kommentare.some((k) => k.from <= node.from && k.to > node.from)) return false;
      liste.push({ wert, zeile, ...abschnittAus(doc, node, kommentare) });
      return false;
    },
  });
  return liste;
}

// Überschriften des Dokuments in Dokument-Reihenfolge als `{ ebene, zeile,
// quelle }`, ohne Kopf-Block und ohne Überschriften in Kommentaren, wie in der
// gerenderten Ansicht. 4T-003247: Mit `kandidaten` kommen die Blöcke aus rohem
// HTML hinzu, in denen die Pipeline eine Überschrift lesen kann (`ebene` 0), und
// jeder Eintrag trägt die Dokument-Zeilen seines Quelltexts (`zeilen`).
export function ueberschriftenAusBaum(state, opts = {}) {
  if (!opts.kandidaten) {
    return knotenAusBaum(state, opts, ueberschriftEbene).map(({ wert, zeile, quelle }) => ({
      ebene: wert,
      zeile,
      quelle,
    }));
  }
  const art = (name) => ueberschriftEbene(name) || (HTML_KNOTEN.test(name) ? 'html' : 0);
  return knotenAusBaum(state, opts, art)
    .filter(({ wert, quelle }) => wert !== 'html' || WIE_UEBERSCHRIFT.test(quelle))
    .map(({ wert, ...rest }) => ({ ebene: wert === 'html' ? 0 : wert, ...rest }));
}

const verweisArt = (name) => (BLATT_RE.test(name) ? null : name === 'LinkReference');

// Quelltext der Verweis-Definitionen `[name]: ziel` des Dokuments. Eine
// Überschrift mit einem Verweis über eine Definition (`[Text][name]`) ergibt nur
// mit ihr denselben Text und Anker wie in der gerenderten Ansicht
// (Paritäts-Nachweis im Task 4T-002558).
export function verweisDefinitionenAusBaum(state, opts = {}) {
  return knotenAusBaum(state, opts, verweisArt).map((d) => d.quelle);
}

// Der Text, den der Inhaltsverzeichnis-Block als `tocQuelle` an die Pipeline
// reicht: die Quellzeilen der Überschriften, getrennt durch Leerzeilen, damit
// jede für sich als Überschrift zerlegt wird, dahinter die Verweis-Definitionen.
export function tocQuelleAus(liste, definitionen = []) {
  return [...liste.map((u) => u.quelle), ...definitionen].join('\n\n');
}

// 4T-003247: Gegenstück dazu. Ordnet Einträgen mit ihrer Zeile im Text von
// `tocQuelleAus` (ab 0, aufsteigend) die Zeile im Dokument zu.
export function mitDokumentZeilen(liste, eintraege) {
  let i = 0;
  let start = 0;
  return eintraege.map((eintrag) => {
    while (i < liste.length && eintrag.zeile >= start + liste[i].zeilen.length) {
      start += liste[i].zeilen.length + 1;
      i++;
    }
    return { ...eintrag, zeile: liste[i]?.zeilen[eintrag.zeile - start] ?? 0 };
  });
}
