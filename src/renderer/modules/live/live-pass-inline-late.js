// Zweiter Regex-Pass-Block des Live-Modus, gefahren nach den Block-Pässen:
// Inline-Mathematik, Wiki-Einbettungen, Fußnoten, Emoji, Kalender-Werte,
// Inline-Berechnungen, Abkürzungen, Bild-Größen, Critic Markup, Tief- und
// Hochstellung, Spoiler und Attribut-Spannen.
// 4T-000996 (Epic 3E-000196): aus der Kernfunktion von live-widgets.js
// herausgelöst. Rümpfe unverändert übernommen; die Reihenfolge ist
// semantiktragend (Inline-Mathematik vor den Fußnoten, Critic Markup vor
// Tief-, Hoch- und Einfügungs-Pass), die Critic-Spannen sind ein
// Kontext-Feld statt einer Closure.
'use strict';

import { Decoration } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';

import emojiDefs from 'markdown-it-emoji/lib/data/full.mjs';

import { findCalendarValues } from '../../../shared/calendar/calendar-core.js';
import {
  findInlineCalcSpans,
  inlineCalcSpec,
  inlineCalcTitleKey,
} from '../../../shared/markdown/inline-calc.js';
import { calendarValueBadgeSpec } from '../../../shared/markdown/plugins.js';
import { t } from '../../i18n.js';
import { getAreaCalendarConfig } from '../calendar/calendar-config.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import {
  LIVE_MATH_IM_SATZ_RE,
  LIVE_MATH_INLINE_RE,
  LIVE_WIKI_EMBED_RE,
  liveAbbrMarkDeco,
  liveCriticCommentDeco,
  liveCriticDelDeco,
  liveCriticInsDeco,
  liveCriticMarkDeco,
  liveInsDeco,
  liveMarkerHiddenDeco,
  liveSpoilerDeco,
  liveSubDeco,
  liveSupDeco,
} from './live-deco.js';
import {
  LIVE_EMOJI_RE,
  LIVE_IMG_SIZE_RE,
  LIVE_SPAN_ATTRS_RE,
  LIVE_SUB_RE,
  LIVE_SUP_RE,
  LIVE_WIKILINK_RE,
  computeInsSpans,
  istVerweis,
  criticTreffer,
  imageIsStandalone,
  stripAngleDestination,
} from './live-scans.js';
import { dokumentDefinitionen, verweisUmBild } from './live-definitionen.js';
import { blockAnkerInZeile } from './live-block-anker.js';
import { positionInsideCode } from './live-shared.js';
import {
  BlockAnkerWidget,
  CalendarValueBadgeWidget,
  EmojiWidget,
  FootnoteRefWidget,
  InlineCalcWidget,
} from './live-widget-inline.js';
import { ImageWidget, MathInlineWidget, WikiEmbedWidget } from './live-widget-render.js';

// 4T-002394: Bereiche eines Absatzes, deren Pluszeichen keine Unterstreichung
// tragen, weil ein anderes Konstrukt seinen Inhalt als reinen Text führt. Sie
// folgen den Schaltern der Erweiterungen, wie die Anzeige auch.
function insVerdeckteSpannen(text) {
  const muster = [LIVE_SUB_RE];
  if (isExtensionActive('katex')) muster.push(LIVE_MATH_INLINE_RE);
  if (isExtensionActive('wiki-links')) muster.push(LIVE_WIKILINK_RE);
  if (isExtensionActive('wiki-embeds')) muster.push(LIVE_WIKI_EMBED_RE);
  const treffer = muster.flatMap((re) => [...text.matchAll(re)]);
  if (isExtensionActive('critic-markup')) treffer.push(...criticTreffer(text));
  return treffer.map((m) => [m.index, m.index + m[0].length]);
}

// 4T-002394: Unterstreichung, seit 4T-003254 auch der Spoiler: Beide reichen über
// Zeilenwechsel. Die Schreibmarke in irgendeiner Zeile der Spanne zeigt den
// Roh-Text, sonst stünde eine der beiden Marken sichtbar und die andere nicht.
function runPaarPass(ctx, marke, innenDeko) {
  const { state, ranges, activeLines, frontmatterEndLine, from, to } = ctx;
  const spannen = computeInsSpans(state, from, to, {
    verdeckteSpannen: insVerdeckteSpannen,
    kommentare: ctx.commentRanges,
    hinweisKoepfe: new Set(ctx.calloutInfos.map((info) => info.headerLineNo)),
    marke,
  });
  // Nur der Anteil im Sichtbereich: Ein Absatz kann zwei Sichtbereiche berühren.
  const setze = (deko, a, b) => {
    const von = Math.max(a, from);
    const bis = Math.min(b, to);
    if (bis > von) ranges.push(deko.range(von, bis));
  };
  for (const s of spannen) {
    const ersteZeile = state.doc.lineAt(s.from).number;
    const letzteZeile = state.doc.lineAt(s.to).number;
    if (ersteZeile <= frontmatterEndLine) continue;
    let aktiv = false;
    for (let n = ersteZeile; n <= letzteZeile && !aktiv; n++) aktiv = activeLines.has(n);
    if (aktiv) continue;
    setze(liveMarkerHiddenDeco, s.from, s.innenVon);
    setze(innenDeko, s.innenVon, s.innenBis);
    setze(liveMarkerHiddenDeco, s.innenBis, s.to);
  }
}

// 4T-000996: Zweiter Inline-Block eines Sichtbereichs.
export function runLateInlinePasses(ctx) {
  const { state, ranges, activeLines, basePath, frontmatterEndLine } = ctx;
  const { mathBlockRanges, text, from, to, criticSpans } = ctx;
  // === 4T-000084: Regex-Pass Inline-Math ($x$) ===
  // Wird vor dem Footnote-Pass platziert, weil Math-Inhalt potenziell
  // `[^id]`-aehnliche Sequenzen enthalten koennte; mit Inline-Math als
  // Replace-Decoration ist der Bereich danach nicht mehr fuer den
  // Footnote-Pass aktiv (Decoration.replace nimmt den Range raus).
  if (isExtensionActive('katex')) {
    // 4T-003249: dazu `$$x$$` mitten in einer Zeile, das die Anzeige ebenso setzt.
    for (const m of [
      ...text.matchAll(LIVE_MATH_INLINE_RE),
      ...text.matchAll(LIVE_MATH_IM_SATZ_RE),
    ]) {
      const docPos = from + m.index;
      if (positionInsideCode(state, docPos)) continue;
      const lineNo = state.doc.lineAt(docPos).number;
      if (activeLines.has(lineNo)) continue;
      if (lineNo <= frontmatterEndLine) continue;
      const fullEnd = docPos + m[0].length;
      // Innerhalb eines KaTeX-Blocks? Skip — Block-Pass laeuft separat.
      let insideBlock = false;
      for (const block of mathBlockRanges) {
        if (docPos >= block.from && fullEnd <= block.to) {
          insideBlock = true;
          break;
        }
      }
      if (insideBlock) continue;
      ranges.push(
        Decoration.replace({
          widget: new MathInlineWidget(m[0], basePath),
        }).range(docPos, fullEnd),
      );
    }
  }

  // === 4T-000084: Regex-Pass Wiki-Embeds (![[…]]) ===
  if (isExtensionActive('wiki-embeds')) {
    for (const m of text.matchAll(LIVE_WIKI_EMBED_RE)) {
      const docPos = from + m.index;
      if (positionInsideCode(state, docPos)) continue;
      const lineNo = state.doc.lineAt(docPos).number;
      if (activeLines.has(lineNo)) continue;
      if (lineNo <= frontmatterEndLine) continue;
      const fullEnd = docPos + m[0].length;
      ranges.push(
        Decoration.replace({
          widget: new WikiEmbedWidget(m[0], basePath),
        }).range(docPos, fullEnd),
      );
    }
  }

  // === Fußnoten-Verweise ([^id] und ^[Text]) ===
  // 4T-003251 (Epic 3E-000498): Gezeigt wird die laufende Nummer der Anzeige;
  // ein Zeichen ohne Definition bleibt Text (live-definitionen.js).
  if (isExtensionActive('footnotes')) {
    for (const verweis of dokumentDefinitionen(state).fussnoten) {
      if (verweis.from < from) continue;
      if (verweis.from >= from + text.length) break;
      if (activeLines.has(state.doc.lineAt(verweis.from).number)) continue;
      ranges.push(
        Decoration.replace({
          widget: new FootnoteRefWidget(verweis.id, verweis.text),
        }).range(verweis.from, verweis.to),
      );
    }
  }

  // === 4T-000197: Regex-Pass Emoji-Shortcodes (:smile:) ===
  // exec-Loop statt matchAll, weil bei Nicht-Shortcode-Kandidaten der
  // lastIndex auf das schliessende `:` zurueckgesetzt werden muss —
  // sonst verschluckt z.B. `a:x:smile:` den Start von `:smile:`.
  if (isExtensionActive('emoji')) {
    LIVE_EMOJI_RE.lastIndex = 0;
    let m;
    while ((m = LIVE_EMOJI_RE.exec(text)) !== null) {
      const char = emojiDefs[m[1]];
      if (!char) {
        LIVE_EMOJI_RE.lastIndex = m.index + m[0].length - 1;
        continue;
      }
      const docPos = from + m.index;
      if (positionInsideCode(state, docPos)) continue;
      const lineNo = state.doc.lineAt(docPos).number;
      if (lineNo <= frontmatterEndLine) continue;
      if (activeLines.has(lineNo)) continue;
      ranges.push(
        Decoration.replace({
          widget: new EmojiWidget(char),
        }).range(docPos, docPos + m[0].length),
      );
    }
  }

  // === 4T-000546 (Epic 3E-000097): Regex-Pass Kalender-Werte (@{Name: Wert}) ===
  // Inline-Replace durch die Badge-Darstellung (Spec-Quelle wie der
  // Render-Pane); der Klick-Bereich spricht den mousedown-Handler des
  // calendarValuePlugin an (calendar-picker.js). Cursor auf der Zeile
  // zeigt den Roh-Text (activeLines-Guard).
  if (isExtensionActive('custom-calendars')) {
    for (const v of findCalendarValues(text)) {
      const docPos = from + v.from;
      if (positionInsideCode(state, docPos)) continue;
      const line = state.doc.lineAt(docPos);
      if (line.number <= frontmatterEndLine) continue;
      if (activeLines.has(line.number)) continue;
      if (docPos + v.raw.length > line.to) continue;
      const spec = calendarValueBadgeSpec(v.name, v.value, getAreaCalendarConfig(), t);
      ranges.push(
        Decoration.replace({
          widget: new CalendarValueBadgeWidget(spec.cls, spec.title, spec.text, {
            from: docPos,
            to: docPos + v.raw.length,
          }),
        }).range(docPos, docPos + v.raw.length),
      );
    }
  }

  // === 4T-000596 (Epic 3E-000111): Regex-Pass Inline-Berechnungen ({= … =}) ===
  // Inline-Replace durch das Ergebnis-Widget (Spec-Quelle wie der Render-
  // Pane, Fehler als ⚠︎ mit lokalisiertem Tooltip). Cursor auf der Zeile
  // zeigt den Roh-Ausdruck (activeLines-Guard); ein Klick aufs Widget setzt
  // den Cursor ins Konstrukt (Widget-eigener Handler).
  if (isExtensionActive('inline-calc')) {
    for (const s of findInlineCalcSpans(text)) {
      const docPos = from + s.from;
      if (positionInsideCode(state, docPos)) continue;
      const line = state.doc.lineAt(docPos);
      if (line.number <= frontmatterEndLine) continue;
      if (activeLines.has(line.number)) continue;
      if (docPos + (s.to - s.from) > line.to) continue;
      const spec = inlineCalcSpec(s.expr);
      const cls = spec.ok ? 'cm-inline-calc' : 'cm-inline-calc cm-inline-calc-error';
      // 4T-002449: Schlüssel über dieselbe Ableitung wie die Render-Regel, damit
      // der Hinweis der Formel-Bibliothek hier wie in der Ansicht erscheint.
      const title = spec.ok ? spec.title : t(inlineCalcTitleKey(spec));
      ranges.push(
        Decoration.replace({
          widget: new InlineCalcWidget(cls, title, spec.text),
        }).range(docPos, docPos + (s.to - s.from)),
      );
    }
  }

  // === 4T-000197: Regex-Pass Abbreviation-Vorkommen ===
  // Pro definiertem Kuerzel werden Wort-Vorkommen im sichtbaren Bereich
  // mit dotted-underline-Mark plus Tooltip-Attribut versehen. Wort-
  // Grenzen Unicode-bewusst (markdown-it-abbr ersetzt nur ganze
  // Woerter). Die Definitionszeile ist wie in der
  // Anzeige nicht zu sehen (4T-003251), außer mit der Schreibmarke darin.
  if (isExtensionActive('abbreviations')) {
    const { abkuerzungen, abkuerzungsZeilen } = dokumentDefinitionen(state);
    for (const lineNo of abkuerzungsZeilen) {
      const line = state.doc.line(lineNo);
      if (line.from < from || line.from >= from + text.length || activeLines.has(lineNo)) continue;
      ranges.push(liveMarkerHiddenDeco.range(line.from, line.to));
    }
    for (const { langtext, suche } of abkuerzungen.values()) {
      for (const m of text.matchAll(suche)) {
        const docPos = from + m.index;
        const lineNo = state.doc.lineAt(docPos).number;
        if (abkuerzungsZeilen.has(lineNo)) continue;
        if (lineNo <= frontmatterEndLine) continue;
        if (activeLines.has(lineNo)) continue;
        if (positionInsideCode(state, docPos)) continue;
        ranges.push(liveAbbrMarkDeco(langtext).range(docPos, docPos + m[0].length));
      }
    }
  }

  // === 4T-000198: Regex-Pass Image-Size (![alt](url =WxH)) ===
  // Der Lezer-Image-Branch oben greift hier nicht (kein URL-Child im
  // abgebrochenen Image-Knoten) — kein Doppel-Replace moeglich.
  // 4T-000293: gehoert zur figures-Erweiterung; deaktiviert bleibt das
  // Groessen-Suffix Roh-Text (Paritaet: der Render zeigt es dann auch roh).
  if (isExtensionActive('figures')) {
    for (const m of text.matchAll(LIVE_IMG_SIZE_RE)) {
      const docPos = from + m.index;
      if (positionInsideCode(state, docPos)) continue;
      const line = state.doc.lineAt(docPos);
      if (line.number <= frontmatterEndLine) continue;
      if (activeLines.has(line.number)) continue;
      const verweis = verweisUmBild(state, docPos, docPos + m[0].length);
      const standalone = imageIsStandalone(state, line, verweis?.allein || m[0]);
      ranges.push(
        Decoration.replace({
          widget: new ImageWidget(m[1], m[2], basePath, {
            sourceText: m[0],
            standalone,
            verweis: verweis && stripAngleDestination(verweis.ziel),
          }),
        }).range(docPos, docPos + m[0].length),
      );
    }
  }

  // === 4T-000203: Regex-Pass Critic Markup ===
  // Laeuft VOR den Sub/Sup/Ins-Paessen und sammelt seine Spannen —
  // `{++x++}` darf dort nicht erneut als `++x++` matchen (im Render-
  // Pfad konsumiert die frueher registrierte Critic-Rule zuerst).
  // 4T-000293: bei deaktivierter Critic-Erweiterung bleibt criticSpans
  // leer — die Typografie-Paesse duerfen dann in `{++x++}` matchen
  // (Paritaet: ohne Critic-Rule konsumiert auch der Render die Spanne
  // nicht zuerst).
  if (isExtensionActive('critic-markup')) {
    const decoFor = {
      '++': liveCriticInsDeco,
      '--': liveCriticDelDeco,
      '==': liveCriticMarkDeco,
      '>>': liveCriticCommentDeco,
    };
    for (const m of criticTreffer(text)) {
      criticSpans.push([m.index, m.index + m[0].length]);
      const docPos = from + m.index;
      if (positionInsideCode(state, docPos)) continue;
      const lineNo = state.doc.lineAt(docPos).number;
      if (lineNo <= frontmatterEndLine) continue;
      if (activeLines.has(lineNo)) continue;
      const fullEnd = docPos + m[0].length;
      const innerStart = docPos + 3; // nach `{++`
      const innerEnd = fullEnd - 3; // vor `++}`
      if (innerEnd <= innerStart) continue;
      ranges.push(liveMarkerHiddenDeco.range(docPos, innerStart));
      if (m[1] === '~~') {
        // Substitution: alt als del, `~>` versteckt, neu als ins.
        const sepIdx = m[2].indexOf('~>');
        const sepStart = innerStart + sepIdx;
        if (sepIdx > 0) ranges.push(liveCriticDelDeco.range(innerStart, sepStart));
        ranges.push(liveMarkerHiddenDeco.range(sepStart, sepStart + 2));
        if (sepStart + 2 < innerEnd) ranges.push(liveCriticInsDeco.range(sepStart + 2, innerEnd));
      } else {
        ranges.push(decoFor[m[1]].range(innerStart, innerEnd));
      }
      ranges.push(liveMarkerHiddenDeco.range(innerEnd, fullEnd));
    }
  }
  const insideCriticSpan = (idx) => criticSpans.some(([a, b]) => idx >= a && idx < b);

  // === 4T-000201: Regex-Paesse Sub (~x~), Sup (^^x^^); Ins (++x++) ===
  // folgt seit 4T-002394 in `runPaarPass`, weil es über Zeilen reicht.
  // Muster = Highlight-Pass: Marker-Paar in Nicht-Cursor-Zeilen
  // verstecken, Inhalt mit Style-Mark versehen. Der Sub-Pass laeuft
  // nach dem Lezer-Strikethrough-Pass; die Lookarounds schliessen
  // `~~`-Bereiche aus.
  if (isExtensionActive('typography')) {
    const passes = [
      { re: LIVE_SUB_RE, markerLen: 1, deco: liveSubDeco },
      { re: LIVE_SUP_RE, markerLen: 2, deco: liveSupDeco },
    ];
    for (const pass of passes) {
      for (const m of text.matchAll(pass.re)) {
        if (insideCriticSpan(m.index)) continue;
        const docPos = from + m.index;
        if (positionInsideCode(state, docPos)) continue;
        const lineNo = state.doc.lineAt(docPos).number;
        if (lineNo <= frontmatterEndLine) continue;
        if (activeLines.has(lineNo)) continue;
        const fullEnd = docPos + m[0].length;
        const innerStart = docPos + pass.markerLen;
        const innerEnd = fullEnd - pass.markerLen;
        if (innerEnd <= innerStart) continue;
        ranges.push(liveMarkerHiddenDeco.range(docPos, innerStart));
        ranges.push(pass.deco.range(innerStart, innerEnd));
        ranges.push(liveMarkerHiddenDeco.range(innerEnd, fullEnd));
      }
    }
    runPaarPass(ctx, '+', liveInsDeco);
  }

  // === 4T-000203: Spoiler (||Text||) ===
  // Zeilen in Lezer-Table-Knoten ueberspringen — dort gewinnt die
  // Zellen-Trennung (Verhalten konsistent zum Render-Pfad, wo der
  // Block-Tabellen-Parser die Zeile vor den Inline-Rules zerschneidet).
  if (isExtensionActive('spoiler')) {
    runPaarPass(ctx, '|', liveSpoilerDeco);
  }

  // === 4T-000202: Regex-Pass Bracketed Spans ([Text]{...}) ===
  // `[` und `]{...}` verstecken, Inhalt sichtbar lassen. Lezer-Link-
  // Guard: liegt der Treffer in einem Link-/Image-Knoten (z.B. eine
  // definierte Shortcut-Referenz `[ref]` mit folgendem Block), bleibt
  // die Quelle sichtbar — der Link-Pfad gehoert dem Lezer-Pass.
  if (isExtensionActive('attributes')) {
    for (const m of text.matchAll(LIVE_SPAN_ATTRS_RE)) {
      const docPos = from + m.index;
      if (positionInsideCode(state, docPos)) continue;
      const lineNo = state.doc.lineAt(docPos).number;
      if (lineNo <= frontmatterEndLine) continue;
      if (activeLines.has(lineNo)) continue;
      let insideLink = false;
      // 4T-003254: Der Zerleger meldet jede eckige Klammer als Link; ohne Ziel
      // ist sie auch in der Anzeige keiner.
      for (let n = syntaxTree(state).resolveInner(docPos + 1, 1); n; n = n.parent) {
        if (n.name === 'Image' || (n.name === 'Link' && istVerweis(state, n))) {
          insideLink = true;
          break;
        }
      }
      if (insideLink) continue;
      const fullEnd = docPos + m[0].length;
      const contentStart = docPos + 1;
      const contentEnd = contentStart + m[1].length;
      ranges.push(liveMarkerHiddenDeco.range(docPos, contentStart));
      ranges.push(liveMarkerHiddenDeco.range(contentEnd, fullEnd));
    }
  }

  // === 4T-001423 (Epic 3E-000176): Block-Anker als Indikator ===
  // Zeilenweise statt ueber den Sichtbereichs-Text, weil der Anker als
  // letztes Element einer ZEILE definiert ist (BLOCK_ANCHOR_RE verankert auf
  // $) — ein Regex-Lauf ueber den zusammenhaengenden Text traefe nur die
  // letzte Zeile des Ausschnitts. Muster der HR-Erkennung oben.
  //
  // Unter der Erweiterung 'wiki-links': Block-Anker gehoeren dort hin
  // (markdown.js haengt blockAnchorsPlugin unter enabled('wiki-links')). Im
  // Aus-Zustand bleibt der Roh-Text stehen — dieselbe Wirkung wie in der
  // gerenderten Ansicht, wo der Anker dann ebenfalls sichtbar bleibt.
  if (isExtensionActive('wiki-links')) {
    const vonZeile = state.doc.lineAt(from).number;
    const bisZeile = state.doc.lineAt(to).number;
    for (let lineNo = vonZeile; lineNo <= bisZeile; lineNo++) {
      if (lineNo <= frontmatterEndLine) continue;
      // Schreibmarke in der Zeile: Roh-Text stehen lassen (Aufklapp-Regel).
      if (activeLines.has(lineNo)) continue;
      const line = state.doc.line(lineNo);
      if (positionInsideCode(state, line.from)) continue;
      const treffer = blockAnkerInZeile(state.doc.sliceString(line.from, line.to));
      if (!treffer) continue;
      ranges.push(
        Decoration.replace({ widget: new BlockAnkerWidget(treffer.id) }).range(
          line.from + treffer.von,
          line.from + treffer.bis,
        ),
      );
    }
  }
}
