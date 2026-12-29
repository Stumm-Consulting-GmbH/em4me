// Betonung, Fettschrift, Durchstreichung und Code-Stück des Live-Modus: das
// Marken-Paar verborgen, der Inhalt gesetzt.
// 4T-003254 (Epic 3E-000498): aus live-pass-lezer.js herausgelöst, weil auch der
// Text eines HTML-Blocks so gesetzt wird.
'use strict';

import { htmlAlsTextParser } from '../editor/markdown-dialekt.js';
import {
  liveBoldDeco,
  liveCodeDeco,
  liveItalicDeco,
  liveLinkMarkDeco,
  liveMarkerHiddenDeco,
  liveStrikeDeco,
} from './live-deco.js';
import { stripAngleDestination } from './live-scans.js';

const AUSZEICHNUNG = {
  Emphasis: { marke: 'EmphasisMark', deko: liveItalicDeco },
  StrongEmphasis: { marke: 'EmphasisMark', deko: liveBoldDeco },
  Strikethrough: { marke: 'StrikethroughMark', deko: liveStrikeDeco },
  InlineCode: { marke: 'CodeMark', deko: liveCodeDeco },
};

export function istAuszeichnung(name) {
  return Object.hasOwn(AUSZEICHNUNG, name);
}

// Die Schreibmarke in der Zeile zeigt den Quelltext; Dateikopf-Zeilen setzt die
// Anzeige eigens (R1-11, 4T-000186).
function bleibtRoh({ state, activeLines, frontmatterEndLine }, pos) {
  const zeile = state.doc.lineAt(pos).number;
  return zeile <= frontmatterEndLine || activeLines.has(zeile);
}

/** Setzt den Knoten; `versatz` ist der Anfang seines Baums im Dokument. */
export function setzeAuszeichnung(ctx, knoten, versatz = 0) {
  if (bleibtRoh(ctx, versatz + knoten.from)) return;
  const { marke, deko } = AUSZEICHNUNG[knoten.name];
  const marken = knoten.node.getChildren(marke);
  if (marken.length !== 2 || marken[1].from <= marken[0].to) return;
  const [auf, zu] = marken;
  ctx.ranges.push(liveMarkerHiddenDeco.range(versatz + auf.from, versatz + auf.to));
  ctx.ranges.push(deko.range(versatz + auf.to, versatz + zu.from));
  ctx.ranges.push(liveMarkerHiddenDeco.range(versatz + zu.from, versatz + zu.to));
}

// Ein Verweis mit Adresse in einem HTML-Block. Die Referenz-Form fehlt, weil
// ihr Ziel am Baum des ganzen Dokuments hängt.
function setzeVerweis(ctx, knoten, versatz) {
  const marken = knoten.node.getChildren('LinkMark');
  const adresse = knoten.node.getChild('URL');
  if (marken.length < 4 || !adresse || marken[1].from <= marken[0].to) return;
  if (bleibtRoh(ctx, versatz + knoten.from)) return;
  const ziel = ctx.state.doc.sliceString(versatz + adresse.from, versatz + adresse.to);
  const verbirg = (von, bis) =>
    ctx.ranges.push(liveMarkerHiddenDeco.range(versatz + von, versatz + bis));
  verbirg(marken[0].from, marken[0].to);
  ctx.ranges.push(
    liveLinkMarkDeco(stripAngleDestination(ziel), false).range(
      versatz + marken[0].to,
      versatz + marken[1].from,
    ),
  );
  verbirg(marken[1].from, knoten.to);
}

// Zerlegter Text der HTML-Blöcke je Dokument-Fassung, damit eine Bewegung der
// Schreibmarke nicht neu zerlegt.
const htmlBaeume = new WeakMap();

/** Baum eines HTML-Blocks, gelesen als gewöhnlicher Text wie in der Anzeige. */
export function htmlBlockBaum(state, knoten) {
  let jeBlock = htmlBaeume.get(state.doc);
  if (!jeBlock) htmlBaeume.set(state.doc, (jeBlock = new Map()));
  const schluessel = `${knoten.from}:${knoten.to}`;
  if (!jeBlock.has(schluessel)) {
    jeBlock.set(schluessel, htmlAlsTextParser.parse(state.doc.sliceString(knoten.from, knoten.to)));
  }
  return jeBlock.get(schluessel);
}

/** Auszeichnung im Text eines HTML-Blocks. */
export function setzeHtmlBlock(ctx, block) {
  htmlBlockBaum(ctx.state, block).iterate({
    enter(knoten) {
      if (istAuszeichnung(knoten.name)) setzeAuszeichnung(ctx, knoten, block.from);
      else if (knoten.name === 'Link') setzeVerweis(ctx, knoten, block.from);
    },
  });
}
