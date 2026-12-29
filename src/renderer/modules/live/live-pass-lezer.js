// Lezer-Baum-Pass des Live-Modus: Betonung, Inline-Code, Links, ATX- und
// Setext-Überschriften, Blockquotes, Listen-Einstieg und Bilder.
// 4T-000996 (Epic 3E-000196): erster Pass der zerlegten Kernfunktion aus
// live-widgets.js. Rumpf unverändert übernommen; der Kontext kommt als
// Objekt statt über Closures. Der Listen-/Aufgaben-Zweig liegt wegen des
// Datei-Budgets in live-pass-tasks.js.
'use strict';

import { Decoration } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';

import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import {
  liveBlockquoteLineDeco,
  liveHeadingLineDecos,
  liveLinkMarkDeco,
  liveMarkerHiddenDeco,
  liveSetextUnderlineLineDeco,
} from './live-deco.js';
import { istAuszeichnung, setzeAuszeichnung, setzeHtmlBlock } from './live-auszeichnung.js';
import { HeadingNumberWidget } from './live-heading-numbers.js';
import { verweisUmBild, zielAusDefinition } from './live-definitionen.js';
import { runListItemPass } from './live-pass-tasks.js';
import { imageIsStandalone, sichtbareTitelLaenge, stripAngleDestination } from './live-scans.js';
import { nodeInsideCode } from './live-shared.js';
import { ImageWidget } from './live-widget-render.js';

// 4T-003252 (Epic 3E-000498): verbirgt am Ende eines Titels, was die gerenderte
// Ansicht dort nicht zeigt: den Marker der Nummerierung (4T-000471), den
// Attribut-Block (4T-000202) und, bis `zeilenEnde`, die schließenden Rauten.
function verbirgTitelEnde({ state, ranges }, von, bis, zeilenEnde) {
  const laenge = sichtbareTitelLaenge(state.doc.sliceString(von, bis), {
    marker: isExtensionActive('heading-numbering'),
    attribute: isExtensionActive('attributes'),
  });
  if (von + laenge < zeilenEnde) {
    ranges.push(liveMarkerHiddenDeco.range(von + laenge, zeilenEnde));
  }
}

// 4T-000996: Lezer-Pass eines Sichtbereichs. Der Kontext trägt die einmal je
// Build ermittelten Werte; die Knoten-Verzweigungen darunter sind
// unverändert aus der früheren Kernfunktion übernommen.
export function runLezerPass(ctx) {
  const { state, ranges, activeLines, basePath, frontmatterEndLine } = ctx;
  const { calloutLines, headingNumberByLine, from, to } = ctx;
  // === Lezer-Pass: StrongEmphasis, Emphasis, Strikethrough, InlineCode ===
  syntaxTree(state).iterate({
    from,
    to,
    enter(node) {
      // W-12 (4T-000309): Fehler-Isolation pro Knoten. Wirft die Verarbeitung
      // eines einzelnen Konstrukts (komplexes Kind-Walking), soll nur dieser
      // Knoten uebersprungen werden — nicht der gesamte Live-Decoration-Build
      // scheitern (sonst faellt der Live-Modus fuer das ganze Update auf
      // Roh-Quelltext zurueck).
      try {
        const name = node.name;
        // 4T-003249: Ein ersetzter Block teilt den Sichtbereich; ein Knoten um
        // ihn herum liegt dann in beiden Teilen und zählt nur einmal, sonst
        // stünde etwa das Kästchen einer Aufgabe doppelt.
        if (node.from < from || node.to > to) {
          const schluessel = `${name}:${node.from}:${node.to}`;
          if (ctx.geteilteKnoten.has(schluessel)) return;
          ctx.geteilteKnoten.add(schluessel);
        }
        if (istAuszeichnung(name)) {
          if (!nodeInsideCode(node)) setzeAuszeichnung(ctx, node);
          return;
        }
        if (name === 'HTMLBlock') {
          setzeHtmlBlock(ctx, node);
          return;
        }
        if (name === 'HardBreak') {
          // 4T-001716 (Epic 3E-000301, E25): Der Rückstrich eines harten
          // Zeilenumbruchs ist außerhalb der Zeile mit der Schreibmarke
          // verborgen, wie die übrigen Auszeichnungs-Zeichen. Der Knoten des
          // Parsers ist die Erkennung: Er entsteht nur, wenn der Rückstrich
          // unmaskiert vor einem Zeilenwechsel im selben Absatz steht. Die
          // Form aus zwei Leerzeichen bleibt unberührt.
          if (state.doc.sliceString(node.from, node.from + 1) !== '\\') return;
          if (nodeInsideCode(node)) return;
          const lineNo = state.doc.lineAt(node.from).number;
          if (lineNo <= frontmatterEndLine) return;
          if (activeLines.has(lineNo)) return;
          ranges.push(liveMarkerHiddenDeco.range(node.from, node.from + 1));
          return;
        }
        if (name === 'Link') {
          // 4T-000082: Markdown-Link `[Text](url)`. Knoten-Kinder sind in
          // Reihenfolge LinkMark `[`, Label-Inhalt, LinkMark `]`,
          // LinkMark `(`, URL, ggf. LinkTitle, LinkMark `)`. Wir
          // verstecken die vier LinkMarks und den (...)-Bereich, der
          // Inhalt zwischen `[` und `]` bekommt cm-live-link-Klasse.
          if (nodeInsideCode(node)) return;
          const lineNo = state.doc.lineAt(node.from).number;
          // R1-11 (4T-000186): Frontmatter ausklammern.
          if (lineNo <= frontmatterEndLine) return;
          if (activeLines.has(lineNo)) return;
          const linkMarks = [];
          let urlFrom = -1;
          let urlTo = -1;
          let inner = node.node.firstChild;
          while (inner) {
            if (inner.name === 'LinkMark') {
              linkMarks.push({ from: inner.from, to: inner.to });
            } else if (inner.name === 'URL') {
              urlFrom = inner.from;
              urlTo = inner.to;
            }
            inner = inner.nextSibling;
          }
          // 4T-003251 (Epic 3E-000498): Referenz-Form (`[Text][name]`, `[name]`),
          // die Adresse steht in der Definition; ohne sie bleibt der Text.
          // 4T-003253: Ein leeres Ziel (`[Text]()`) hat alle vier Marken.
          if (urlFrom < 0 && linkMarks.length < 4) {
            const ziel = linkMarks.length >= 2 ? zielAusDefinition(state, node.node) : null;
            if (ziel === null || linkMarks[1].from <= linkMarks[0].to) return;
            ranges.push(liveMarkerHiddenDeco.range(linkMarks[0].from, linkMarks[0].to));
            ranges.push(
              liveLinkMarkDeco(stripAngleDestination(ziel), false).range(
                linkMarks[0].to,
                linkMarks[1].from,
              ),
            );
            ranges.push(liveMarkerHiddenDeco.range(linkMarks[1].from, node.to));
            return;
          }
          if (linkMarks.length < 4) return;
          const contentFrom = linkMarks[0].to;
          const contentTo = linkMarks[1].from;
          if (contentTo <= contentFrom) return;
          const url =
            urlFrom < 0 ? '' : stripAngleDestination(state.doc.sliceString(urlFrom, urlTo));
          ranges.push(liveMarkerHiddenDeco.range(linkMarks[0].from, linkMarks[0].to));
          ranges.push(liveLinkMarkDeco(url, false).range(contentFrom, contentTo));
          ranges.push(liveMarkerHiddenDeco.range(linkMarks[1].from, linkMarks[1].to));
          // `(url)` als zusammenhaengender Block versteckt: von der
          // oeffnenden `(`-LinkMark bis zur schliessenden `)`-LinkMark.
          ranges.push(
            liveMarkerHiddenDeco.range(linkMarks[2].from, linkMarks[linkMarks.length - 1].to),
          );
          return;
        }
        // 4T-000083: ATX-Headings (`# ... ` bis `###### ...`). Lezer-Knoten
        // heisst ATXHeading1..ATXHeading6, Level steckt im Namen. Wir setzen
        // Decoration.line auf die Heading-Zeile (Font-Groesse via CSS) und
        // verstecken in Nicht-Cursor-Zeile den HeaderMark (`#`-Folge) plus
        // das folgende Whitespace — sonst rueckt der gerenderte Text um ein
        // Spatium ein.
        const atxMatch = name.match(/^ATXHeading([1-6])$/);
        if (atxMatch) {
          const level = parseInt(atxMatch[1], 10);
          const headingLine = state.doc.lineAt(node.from);
          if (headingLine.number <= frontmatterEndLine) return;
          ranges.push(liveHeadingLineDecos[level - 1].range(headingLine.from));
          if (activeLines.has(headingLine.number)) return;
          // 4T-000471 (Epic 3E-000087): berechnete Nummer als Inline-Widget vor
          // der Zeile (Vorbild CalloutIconWidget); nur auf inaktiven Zeilen.
          const headingNum = headingNumberByLine
            ? headingNumberByLine.get(headingLine.number)
            : null;
          if (headingNum) {
            ranges.push(
              Decoration.widget({
                widget: new HeadingNumberWidget(headingNum),
                side: -1,
              }).range(headingLine.from),
            );
          }
          const [anfang, schluss] = node.node.getChildren('HeaderMark');
          if (!anfang) return;
          const tail = state.doc.sliceString(anfang.to, headingLine.to);
          const wsMatch = tail.match(/^[ \t]+/);
          const textAb = anfang.to + (wsMatch ? wsMatch[0].length : 0);
          ranges.push(liveMarkerHiddenDeco.range(node.from, textAb));
          // 4T-003252: Schließende Rauten stehen als zweite Marke im Baum; mit
          // ihnen fällt der Leerraum davor weg.
          let textBis = schluss ? schluss.from : headingLine.to;
          if (schluss) {
            textBis = textAb + state.doc.sliceString(textAb, textBis).trimEnd().length;
          }
          if (textBis >= textAb) verbirgTitelEnde(ctx, textAb, textBis, headingLine.to);
          return;
        }
        // 4T-000083: Setext-Headings (`Titel\n===` oder `Titel\n---`). Knoten
        // umfasst Titel-Zeile und Unterstreichungs-Zeile; HeaderMark-Child
        // markiert die Unterstreichung. Jede Titel-Zeile bekommt cm-live-h1/h2
        // (4T-003252: ein Titel kann mehrere Zeilen haben),
        // Unterstreichungs-Zeile bekommt cm-live-setext-underline und wird
        // in Nicht-Cursor-Position als Marker versteckt.
        const setextMatch = name.match(/^SetextHeading([12])$/);
        if (setextMatch) {
          const level = parseInt(setextMatch[1], 10);
          const titleLine = state.doc.lineAt(node.from);
          if (titleLine.number <= frontmatterEndLine) return;
          // 4T-000471 (Epic 3E-000087): Nummer-Widget vor der Titel-Zeile (nur inaktiv).
          if (!activeLines.has(titleLine.number)) {
            const setextNum = headingNumberByLine
              ? headingNumberByLine.get(titleLine.number)
              : null;
            if (setextNum) {
              ranges.push(
                Decoration.widget({
                  widget: new HeadingNumberWidget(setextNum),
                  side: -1,
                }).range(titleLine.from),
              );
            }
          }
          let underlineFrom = -1;
          let underlineTo = -1;
          let inner = node.node.firstChild;
          while (inner) {
            if (inner.name === 'HeaderMark') {
              underlineFrom = inner.from;
              underlineTo = inner.to;
            }
            inner = inner.nextSibling;
          }
          if (underlineFrom < 0) return;
          const underlineLine = state.doc.lineAt(underlineFrom);
          for (let nr = titleLine.number; nr < underlineLine.number; nr++) {
            ranges.push(liveHeadingLineDecos[level - 1].range(state.doc.line(nr).from));
          }
          ranges.push(liveSetextUnderlineLineDeco.range(underlineLine.from));
          if (!activeLines.has(underlineLine.number)) {
            ranges.push(liveMarkerHiddenDeco.range(underlineFrom, underlineTo));
          }
          // Attribut-Block und Marker gelten am Ende des ganzen Titels.
          const letzte = state.doc.line(underlineLine.number - 1);
          if (!activeLines.has(letzte.number)) {
            verbirgTitelEnde(ctx, Math.max(letzte.from, node.from), letzte.to, letzte.to);
          }
          return;
        }
        // 4T-000083: Blockquote. Callout-Blockquotes werden ueber das im
        // Pre-Pass aufgebaute calloutLines-Set uebersprungen — der Lezer
        // splittet Callout-Blocks gelegentlich in mehrere Blockquote-
        // Knoten, ein Test nur auf die erste Knoten-Zeile reicht nicht.
        // Pro Quote-Zeile: Decoration.line cm-live-blockquote, in Nicht-
        // Cursor-Zeile per Pattern-Match auch verschachtelte `> > `-
        // Marker-Folgen verstecken. Pattern-Variante ist robuster als
        // direkte QuoteMark-Child-Iteration, weil der Lezer-AST die
        // QuoteMarks teils tief verschachtelt liefert.
        if (name === 'Blockquote') {
          if (nodeInsideCode(node)) return;
          const firstLine = state.doc.lineAt(node.from);
          if (firstLine.number <= frontmatterEndLine) return;
          if (calloutLines.has(firstLine.number)) return;
          const lastLine = state.doc.lineAt(node.to);
          for (let lineNo = firstLine.number; lineNo <= lastLine.number; lineNo++) {
            const line = state.doc.line(lineNo);
            ranges.push(liveBlockquoteLineDeco.range(line.from));
            if (activeLines.has(lineNo)) continue;
            const lineText = state.doc.sliceString(line.from, line.to);
            const quoteMatch = lineText.match(/^[ \t]*(?:>[ \t]*)+/);
            if (quoteMatch && quoteMatch[0].length > 0) {
              ranges.push(liveMarkerHiddenDeco.range(line.from, line.from + quoteMatch[0].length));
            }
            // 4T-003249: Hinter einem Listen-Zeichen beginnt das Zitat erst an
            // seinem Knoten; das Listen-Zeichen bleibt sichtbar.
            if (
              lineNo === firstLine.number &&
              node.from >= line.from + (quoteMatch?.[0].length ?? 0)
            ) {
              const imEintrag = state.doc.sliceString(node.from, line.to).match(/^(?:>[ \t]*)+/);
              if (imEintrag) {
                ranges.push(liveMarkerHiddenDeco.range(node.from, node.from + imEintrag[0].length));
              }
            }
          }
          return;
        }
        // 4T-000996: Listen-Items samt Aufgaben-Badges liegen in
        // live-pass-tasks.js; Position im Pass und Rückkehr unverändert.
        if (name === 'ListItem') {
          runListItemPass(ctx, node);
          return;
        }
        // 4T-000084: Bilder. Lezer-Knoten Image umfasst `![alt](url)` und
        // hat URL als Kind. alt-Text extrahieren wir aus dem Roh-Text
        // zwischen `[` und `]` (Markdown-Inline-Markup im Alt wird im
        // Render-Pane sowieso plain ausgegeben). Inline-Replace ohne
        // block-Mode; bei Cursor in der Zeile entfaellt die Decoration
        // und die Quelle ist editierbar.
        if (name === 'Image') {
          if (nodeInsideCode(node)) return;
          const imgLine = state.doc.lineAt(node.from);
          if (imgLine.number <= frontmatterEndLine) return;
          if (activeLines.has(imgLine.number)) return;
          // R1-01 (4T-000174): Mehrzeilige Images (legales CommonMark, z.B.
          // Zeilenumbruch im alt-Text) NICHT inline ersetzen — ein Inline-
          // Replace ueber Zeilengrenzen laesst CM6 beim DocView-Emit
          // ausserhalb unseres try/catch werfen, bei jedem Update erneut
          // (Live-Modus dauerhaft unbenutzbar). Sie bleiben Roh-Text.
          if (state.doc.lineAt(node.to).number !== imgLine.number) return;
          let urlFrom = -1,
            urlTo = -1;
          let inner = node.node.firstChild;
          while (inner) {
            if (inner.name === 'URL') {
              urlFrom = inner.from;
              urlTo = inner.to;
              break;
            }
            inner = inner.nextSibling;
          }
          // 4T-003251: Referenz-Form wie beim Verweis.
          const ziel =
            urlFrom < 0
              ? zielAusDefinition(state, node.node)
              : state.doc.sliceString(urlFrom, urlTo);
          if (ziel === null) return;
          const url = stripAngleDestination(ziel);
          const fullText = state.doc.sliceString(node.from, node.to);
          const altMatch = fullText.match(/^!\[([^\]]*)\]/);
          const alt = altMatch ? altMatch[1] : '';
          // 4T-000198: allein stehende Bilder rendern im Render-Pane als
          // <figure> (implicit-figures) — das Widget zieht dann die
          // komplette Figure inkl. Caption nach.
          // 4T-003253: Ein verlinktes Bild behält Verweis und Unterschrift.
          const verweis = verweisUmBild(state, node.from, node.to);
          const standalone = imageIsStandalone(state, imgLine, verweis?.allein || fullText);
          ranges.push(
            Decoration.replace({
              widget: new ImageWidget(alt, url, basePath, {
                standalone,
                verweis: verweis && stripAngleDestination(verweis.ziel),
              }),
            }).range(node.from, node.to),
          );
          return;
        }
      } catch (err) {
        console.warn('[Live] Knoten uebersprungen:', node && node.name, err);
      }
    },
  });
}
