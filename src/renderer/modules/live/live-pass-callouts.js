// Block-Pässe des Live-Modus: Callout-Blöcke aus dem Vor-Scan und die
// Custom-Container. Beide setzen Zeilen-Decorations, verstecken ihre
// Marker-Zeilen und setzen Icon- und Standardtitel-Widgets.
// 4T-000996 (Epic 3E-000196): aus der Kernfunktion von live-widgets.js
// herausgelöst. Rümpfe unverändert übernommen; der Block läuft zwischen den
// beiden Inline-Blöcken.
'use strict';

import { Decoration } from '@codemirror/view';

import { getLanguage } from '../../i18n.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import {
  liveCalloutHeaderLineDeco,
  liveCalloutLineDeco,
  liveContainerHeaderLineDeco,
  liveContainerInnenLineDeco,
  liveContainerLineDeco,
  liveDoppelpunktBoxLineDeco,
  liveMarkerHiddenDeco,
} from './live-deco.js';
import { computeContainerScan } from './live-scans.js';
import { positionInsideCode } from './live-shared.js';
import { BoxKlappWidget, boxIstOffen } from './live-box-klappen.js';
import { CalloutDefaultTitleWidget, CalloutIconWidget } from './live-widget-inline.js';

// Trenner zwischen zwei Spalten, synchron zur Regel `column_break` in
// src/shared/markdown/plugins/callouts.js.
const SPALTEN_TRENNER_RE = /^ {0,3}\+{3,}[ \t]*$/;

// 4T-003250 (Epic 3E-000498): Die gerenderte Ansicht zeigt den eigenen Titel einer
// Box als reinen Text, private Kommentare darin gar nicht. Merkt die Stelle für
// `ohneTitelAuszeichnung` vor und verbirgt die Kommentare. Liefert false, wenn vom
// Titel nichts zu sehen bleibt; dann gilt der Standard-Titel.
function setzeRohenTitel(ctx, von, bis) {
  const { state, ranges, commentRanges = [], titelZonen = [] } = ctx;
  if (von >= bis) return false;
  titelZonen.push({ from: von, to: bis });
  let sichtbar = '';
  let stelle = von;
  for (const k of commentRanges) {
    if (k.to <= stelle || k.from >= bis) continue;
    const kommentarVon = Math.max(k.from, stelle);
    sichtbar += state.doc.sliceString(stelle, kommentarVon);
    stelle = Math.min(k.to, bis);
    ranges.push(liveMarkerHiddenDeco.range(kommentarVon, stelle));
  }
  sichtbar += state.doc.sliceString(stelle, bis);
  return sichtbar.trim() !== '';
}

// 4T-003250: Die Bausteine der übrigen Durchläufe ohne die, die ganz in einem
// eigenen Titel liegen.
export function ohneTitelAuszeichnung({ ranges, titelZonen }) {
  if (titelZonen.length === 0) return ranges;
  return ranges.filter((r) => !titelZonen.some((z) => r.from >= z.from && r.to <= z.to));
}

function standardTitel(type, language, pos) {
  return Decoration.widget({
    widget: new CalloutDefaultTitleWidget(type, language),
    side: 1,
  }).range(pos);
}

// 4T-003250: Zu welchem Container eine Zeile gehört (der innerste zählt) und in
// wie vielen anderen er steht. `infos` nennt äußere vor inneren.
function containerJeZeile(infos) {
  const zeilen = new Map();
  for (const info of infos) {
    const tiefe = (zeilen.get(info.headerLineNo)?.tiefe ?? -1) + 1;
    for (let n = info.headerLineNo; n <= info.endLineNo; n++) zeilen.set(n, { info, tiefe });
  }
  return zeilen;
}

// 4T-000996: Callout- und Container-Pass des Ausschnitts `from` bis `to`.
export function runCalloutPasses(ctx) {
  const { state, ranges, activeLines, frontmatterEndLine } = ctx;
  const { calloutInfos, from, to, calloutLines = new Set() } = ctx;
  // === 4T-000087: Callout-Decoration-Pass ===
  // Pro Callout-Info aus dem Pre-Pass: Line-Decorations auf alle Block-
  // Zeilen, Hide-Range fuer den Header-Marker `> [!type][+-]?`, Hide-
  // Range fuer `> ` pro Body-Zeile (cursor-bewusst), Inline-Widget mit
  // dem Typ-Icon, optional Inline-Widget mit dem lokalisierten Default-
  // Titel. Viewport-Filter, damit Callouts ausserhalb des sichtbaren
  // Bereichs keine Decorations erzeugen.
  {
    const vpFromLine = state.doc.lineAt(from).number;
    const vpToLine = state.doc.lineAt(to).number;
    const language = getLanguage();
    for (const info of calloutInfos) {
      if (info.lastLineNo < vpFromLine || info.headerLineNo > vpToLine) continue;
      const headerLine = state.doc.line(info.headerLineNo);
      for (let lineNo = info.headerLineNo; lineNo <= info.lastLineNo; lineNo++) {
        const line = state.doc.line(lineNo);
        ranges.push(liveCalloutLineDeco(info.type).range(line.from));
      }
      ranges.push(liveCalloutHeaderLineDeco.range(headerLine.from));
      // Marker-Range in der Header-Zeile: optionale Einrueckung +
      // `> [!type][+-]?` plus folgendes Whitespace bis zum
      // (optionalen) Override-Titel.
      // 4T-003249: Listen-Zeichen vor der Box bleiben stehen.
      const kopfVon = headerLine.from + info.praefix;
      const headerText = state.doc.sliceString(kopfVon, headerLine.to);
      // R1-13 (4T-000186): Muster synchron zur Pre-Pass-Erkennung halten.
      // 4T-001864 (Epic 3E-000320): deshalb auch hier jede Schreibweise des
      // Typs (Stelle 5); ohne das bliebe `[!NOTE]` als Roh-Text vor der Box.
      const markerMatch = headerText.match(/^( {0,3}>[ \t]*\[!([A-Za-z]+)\][+-]?)([ \t]*)/);
      if (!markerMatch) continue;
      const markerEnd = kopfVon + markerMatch[1].length;
      const markerEndWithWs = markerEnd + markerMatch[3].length;
      const headerActive = activeLines.has(info.headerLineNo);
      // Icon-Widget vor dem Header-Anfang (Box-Border ist links, Icon
      // rueckt direkt dahinter ein). Immer sichtbar — auch in Cursor-
      // Zeile, weil die Quelle im Cursor-Zustand zusaetzlich sichtbar
      // wird, das Icon stoert dabei nicht.
      ranges.push(
        Decoration.widget({
          widget: new CalloutIconWidget(info.type),
          side: -1,
        }).range(kopfVon),
      );
      if (!headerActive) {
        ranges.push(liveMarkerHiddenDeco.range(kopfVon, markerEndWithWs));
        if (!setzeRohenTitel(ctx, markerEndWithWs, headerLine.to)) {
          ranges.push(standardTitel(info.type, language, markerEndWithWs));
        }
      }
      if (info.foldChar) {
        const offen = boxIstOffen(state, info, activeLines);
        ranges.push(
          Decoration.widget({ widget: new BoxKlappWidget(offen, language), side: 2 }).range(
            headerLine.to,
          ),
        );
      }
      // Body-Zeilen: `> ` (auch verschachtelt `> > `) pro Zeile
      // verstecken, in Cursor-Zeile sichtbar lassen.
      for (let lineNo = info.headerLineNo + 1; lineNo <= info.lastLineNo; lineNo++) {
        if (activeLines.has(lineNo)) continue;
        const line = state.doc.line(lineNo);
        const lineText = state.doc.sliceString(line.from, line.to);
        const quoteMatch = lineText.match(/^[ \t]*(?:>[ \t]*)+/);
        if (quoteMatch && quoteMatch[0].length > 0) {
          ranges.push(liveMarkerHiddenDeco.range(line.from, line.from + quoteMatch[0].length));
        }
      }
    }
  }

  // === 4T-000200: Custom-Container-Decoration-Pass ===
  // Bekannte Callout-Typen nutzen die 4T-000087-Bausteine (Line-Decos,
  // Icon- und Default-Titel-Widget) unveraendert; unbekannte Namen
  // bekommen die neutrale cm-live-container-Line-Deco. Marker-Zeilen
  // werden in Nicht-Cursor-Zeilen versteckt; bei Containern ohne
  // Override-Titel die komplette Header-Zeile (der Render verwirft
  // einen Titel-Rest bei unbekannten Namen ebenfalls).
  // 4T-001914 (Epic 3E-000320): Eine neutrale Box zeigt ihren Namen, wie er
  // geschrieben ist, als Titel (Container-Stelle 7): versteckt werden nur `:::` davor
  // und ein Text dahinter. Der Mehrspalten-Block bleibt ohne Titel.
  if (isExtensionActive('custom-containers')) {
    const vpFromLine = state.doc.lineAt(from).number;
    const vpToLine = state.doc.lineAt(to).number;
    const language = getLanguage();
    const containerInfos = computeContainerScan(state.doc).containerInfos.filter(
      (info) =>
        info.endLineNo >= vpFromLine &&
        info.headerLineNo <= vpToLine &&
        info.headerLineNo > frontmatterEndLine &&
        !positionInsideCode(state, state.doc.line(info.headerLineNo).from),
    );
    for (const [lineNo, { info, tiefe }] of containerJeZeile(containerInfos)) {
      const line = state.doc.line(lineNo);
      // Die Zeilen einer Hinweis-Box im Container tragen schon deren Aussehen.
      const inHinweisBox = calloutLines.has(lineNo);
      if (!inHinweisBox) {
        ranges.push(
          (info.isCallout ? liveCalloutLineDeco(info.type) : liveContainerLineDeco).range(
            line.from,
          ),
          liveDoppelpunktBoxLineDeco.range(line.from),
        );
      }
      const einzug = tiefe + (inHinweisBox ? 1 : 0);
      if (einzug > 0) ranges.push(liveContainerInnenLineDeco(einzug).range(line.from));
    }
    // Die gerenderte Ansicht verbirgt den Trenner auch in einer Box innerhalb des
    // Mehrspalten-Blocks; eine Zeile gehört dabei nur einmal behandelt.
    const trenner = new Set();
    for (const info of containerInfos) {
      if (info.kind !== 'columns') continue;
      for (let n = info.headerLineNo + 1; n <= info.endLineNo; n++) {
        const line = state.doc.line(n);
        if (trenner.has(n) || activeLines.has(n) || !SPALTEN_TRENNER_RE.test(line.text)) continue;
        if (positionInsideCode(state, line.from)) continue;
        trenner.add(n);
        ranges.push(liveMarkerHiddenDeco.range(line.from, line.to));
      }
    }
    for (const info of containerInfos) {
      const headerLine = state.doc.line(info.headerLineNo);
      if (info.kind === 'plain') ranges.push(liveContainerHeaderLineDeco.range(headerLine.from));
      if (info.isCallout) {
        ranges.push(liveCalloutHeaderLineDeco.range(headerLine.from));
        ranges.push(
          Decoration.widget({
            widget: new CalloutIconWidget(info.type),
            side: -1,
          }).range(headerLine.from),
        );
      }
      if (!activeLines.has(info.headerLineNo)) {
        const headerText = state.doc.sliceString(headerLine.from, headerLine.to);
        if (info.isCallout && info.overrideTitle) {
          // Nur `::: name ` verstecken, Override-Titel bleibt sichtbar.
          // 4T-001914: Name in jeder Schreibweise (Container-Stelle 6).
          const hm = headerText.match(/^ {0,3}:{3,}\s*[A-Za-z][A-Za-z0-9-]*[ \t]*/);
          if (hm) {
            const titelVon = headerLine.from + hm[0].length;
            ranges.push(liveMarkerHiddenDeco.range(headerLine.from, titelVon));
            if (!setzeRohenTitel(ctx, titelVon, headerLine.to)) {
              ranges.push(standardTitel(info.type, language, headerLine.to));
            }
          }
        } else if (info.kind === 'plain') {
          // 4T-001914: `:::` samt Leerraum vor dem Namen und jeden Text
          // dahinter verstecken; der Name bleibt als Titel stehen.
          const hm = headerText.match(/^( {0,3}:{3,}\s*)([A-Za-z][A-Za-z0-9-]*)/);
          if (hm) {
            const nameFrom = headerLine.from + hm[1].length;
            const nameTo = nameFrom + hm[2].length;
            ranges.push(liveMarkerHiddenDeco.range(headerLine.from, nameFrom));
            if (nameTo < headerLine.to) {
              ranges.push(liveMarkerHiddenDeco.range(nameTo, headerLine.to));
            }
          }
        } else {
          ranges.push(liveMarkerHiddenDeco.range(headerLine.from, headerLine.to));
          if (info.isCallout) ranges.push(standardTitel(info.type, language, headerLine.to));
        }
      }
      if (
        info.hasClose &&
        info.endLineNo !== info.headerLineNo &&
        !activeLines.has(info.endLineNo)
      ) {
        const endLine = state.doc.line(info.endLineNo);
        ranges.push(liveMarkerHiddenDeco.range(endLine.from, endLine.to));
      }
    }
  }
}
