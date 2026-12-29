// Klappen der Hinweis-Boxen in der Live-Ansicht (4T-003250, Epic 3E-000498):
// `> [!note]-` steht zugeklappt, `> [!note]+` offen, wie in der gerenderten
// Ansicht. Das Zeichen hinter dem Titel schaltet um. Steht die Schreibmarke im
// Inhalt, ist die Box offen, sonst schriebe der Anwender in verborgenen Text.
//
// Ein StateField und kein ViewPlugin, weil das Verbergen über Zeilenumbrüche
// reicht; CodeMirror lässt das aus einem ViewPlugin nicht zu.
'use strict';

import { MapMode, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';

import { t } from '../../i18n.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { blockIsActive } from './live-deco.js';
import { computeCommentRanges, detectFrontmatterLines } from './live-marker-fields.js';
import { computeCalloutScan } from './live-scans.js';
import { activeLineSet, liveRebuildEffect, positionInsideCode } from './live-shared.js';

// Wert: { pos: Anfang der Kopfzeile, offen: boolean }.
export const boxKlappEffekt = StateEffect.define({
  map: (wert, aenderungen) => ({ ...wert, pos: aenderungen.mapPos(wert.pos) }),
});

// Was wie eine Box aussieht, aber im Code, in einem privaten Kommentar oder im
// Frontmatter steht, ist Text.
export function boxIstText(state, headerLineNo, praefix = 0) {
  const stelle = state.doc.line(headerLineNo).from + praefix;
  if (positionInsideCode(state, stelle)) return true;
  if (computeCommentRanges(state.doc).some((k) => k.from <= stelle && k.to > stelle)) return true;
  const frontmatter = detectFrontmatterLines(state.doc);
  return !!frontmatter && headerLineNo <= frontmatter.toLine;
}

function istOffen(state, info, gewaehlt, activeLines) {
  if (!info.foldChar) return true;
  if (blockIsActive(activeLines, info.headerLineNo + 1, info.lastLineNo)) return true;
  return gewaehlt.get(state.doc.line(info.headerLineNo).from) ?? info.foldChar === '+';
}

function baue(state, gewaehlt) {
  if (!isExtensionActive('callouts')) return { gewaehlt, deco: Decoration.none };
  const activeLines = activeLineSet(state);
  const bereiche = [];
  for (const info of computeCalloutScan(state.doc).calloutInfos) {
    if (info.lastLineNo === info.headerLineNo) continue;
    if (istOffen(state, info, gewaehlt, activeLines)) continue;
    if (boxIstText(state, info.headerLineNo, info.praefix)) continue;
    bereiche.push(
      Decoration.replace({}).range(
        state.doc.line(info.headerLineNo).to,
        state.doc.line(info.lastLineNo).to,
      ),
    );
  }
  return { gewaehlt, deco: Decoration.set(bereiche, true) };
}

// Die Wahl des Anwenders hängt am Anfang der Kopfzeile und wandert mit ihr, auch
// wenn davor in derselben Zeile Text entsteht; fällt die Zeile weg, fällt die Wahl.
function gewaehltNach(gewaehlt, tr) {
  let neu = gewaehlt;
  if (tr.docChanged && gewaehlt.size > 0) {
    neu = new Map();
    for (const [pos, offen] of gewaehlt) {
      const ziel = tr.changes.mapPos(pos, 1, MapMode.TrackAfter);
      if (ziel !== null) neu.set(tr.newDoc.lineAt(ziel).from, offen);
    }
  }
  for (const e of tr.effects) {
    if (e.is(boxKlappEffekt)) neu = new Map(neu).set(e.value.pos, e.value.offen);
  }
  return neu;
}

export const liveBoxKlappField = StateField.define({
  create: (state) => baue(state, new Map()),
  update(wert, tr) {
    const gewaehlt = gewaehltNach(wert.gewaehlt, tr);
    const unveraendert =
      gewaehlt === wert.gewaehlt &&
      !tr.docChanged &&
      !tr.selection &&
      syntaxTree(tr.state) === syntaxTree(tr.startState) &&
      !tr.effects.some((e) => e.is(liveRebuildEffect));
    return unveraendert ? wert : baue(tr.state, gewaehlt);
  },
  provide: (feld) => EditorView.decorations.from(feld, (wert) => wert.deco),
});

export function boxIstOffen(state, info, activeLines) {
  const gewaehlt = state.field(liveBoxKlappField, false)?.gewaehlt ?? new Map();
  return istOffen(state, info, gewaehlt, activeLines);
}

// Beim Zuklappen verlässt eine Schreibmarke im Inhalt die Box zum Ende der
// Kopfzeile; dort stehend hielte sie die Box offen.
export function schalteBox(view, pos) {
  const { state } = view;
  const kopf = state.doc.lineAt(pos);
  const info = computeCalloutScan(state.doc).calloutInfos.find(
    (i) => i.headerLineNo === kopf.number,
  );
  if (!info || !info.foldChar) return false;
  const activeLines = activeLineSet(state);
  const offen = !boxIstOffen(state, info, activeLines);
  const imInhalt = blockIsActive(activeLines, info.headerLineNo + 1, info.lastLineNo);
  view.dispatch({
    effects: boxKlappEffekt.of({ pos: kopf.from, offen }),
    ...(!offen && imInhalt ? { selection: { anchor: kopf.to } } : {}),
  });
  return true;
}

export class BoxKlappWidget extends WidgetType {
  constructor(offen, language) {
    super();
    this.offen = offen;
    this.language = language;
  }
  eq(other) {
    return (
      other instanceof BoxKlappWidget &&
      other.offen === this.offen &&
      other.language === this.language
    );
  }
  toDOM(view) {
    const span = document.createElement('span');
    span.className = `cm-live-callout-klapp${this.offen ? ' cm-live-callout-klapp-offen' : ''}`;
    const text = t(this.offen ? 'callout.fold.collapse' : 'callout.fold.expand');
    span.setAttribute('role', 'button');
    span.setAttribute('aria-expanded', String(this.offen));
    span.setAttribute('aria-label', text);
    span.title = text;
    span.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      schalteBox(view, view.posAtDOM(span));
    });
    return span;
  }
  ignoreEvent() {
    return true;
  }
}
