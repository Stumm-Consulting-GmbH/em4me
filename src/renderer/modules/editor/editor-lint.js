// Markdown-Linter des Editors: Regex-Katalog, Regel-Tabelle, Kontext-Filter,
// Lint-Lauf und Hover-Tooltip.
//
// Auszug aus editor.js, 4T-001002 (Epic 3E-000196). lintField und
// setLintDecorations sind einmalige Identitaeten und leben ausschliesslich
// hier; der Kern bindet sie unveraendert an ihrer bisherigen Stelle der
// Extension-Liste ein.
'use strict';

import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, hoverTooltip } from '@codemirror/view';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import yaml from 'js-yaml';
import { calloutTypeKey } from '../../../shared/callouts.js';
// 4T-001277 (Epic 3E-000232, Befund B3): Erkennung der relativen Wiki-Formen aus
// der einen Quelle der Unterseiten-Semantik, statt den Schraegstrich hier ein
// zweites Mal zu deuten.
import { isRelativeTarget } from '../../../shared/subpages.js';
// 4T-001451 (Epic 3E-000190): Kuerzel-Syntax der Bereichs-Verknuepfung.
import { splitAreaLink } from '../../../shared/area-link-syntax.js';
// 4T-002577: Verweise im Kopf-Block in der Lesart des Bereichs-Index.
import { frontmatterBodyStart, kopfVerweisFunde } from '../../../shared/markdown/link-scan.js';
import { t } from '../../i18n.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { computeCommentRanges, detectFrontmatterLines } from '../live/live-marker-fields.js';
import { api, getDocText } from '../app/api.js';
import { state } from '../app/app-state.js';
// 4T-000324 (Epic 3E-000058): Außen-Link-Warnung — Ziel-Auflösung für die
// Linter-Regel outsideAreaLink (der Render-Pane-Marker läuft über die
// Render-Pipeline in render-mermaid.js).
import { isOutsideActiveArea, resolveLocalTarget } from '../area.js';
import { pruefeVerknuepfungsLinks } from './editor-lint-area.js';
// 4T-002896: Kandidaten im Hinweis wie bei der Einbettung gekürzt.
import { ohneGemeinsamenOrdner } from '../embed-hinweis.js';
// 4T-001002: Laufzeit-Zyklus mit dem Kern — paneEditors wird ausschliesslich in
// Funktionskoerpern gelesen.
import { paneEditors } from './editor.js';

// 4T-000020: Markdown-Linter-Light. Vier Regeln (bare-url, empty-link-text,
// missing-alt-text, broken-wiki-link), Erkennung per Regex auf den Dokument-
// Text mit syntaxTree-Schutz gegen Code-Bloecke und Markdown-Link-Knoten.
// Decorations werden als CodeMirror-StateField gehalten; ein UpdateListener
// triggert mit 300-ms-Debounce einen asynchronen Lint-Lauf, dessen Ergebnis
// per StateEffect ins Feld dispatcht wird. Tooltip via hoverTooltip mit
// lokalisiertem Inhalt.

export const LINT_DEBOUNCE_MS = 300;

// Regel 1: bare URL (http(s):// oder mailto:). Endet nicht in typischen
// trailing-Zeichen, die in Fliesstext angrenzen koennen. Schluss-Komma/
// -Klammer werden ebenfalls nicht zur URL gezaehlt, sonst werden Saetze
// wie "Siehe https://example.com, ..." kosmetisch falsch markiert.
export const LINT_BARE_URL_RE = /\b(?:https?:\/\/|mailto:)[^\s<>"`[\]()]+/g;
// Regeln 2 + 3: leere Linktexte. Gruppe 1 unterscheidet ueber den optionalen
// '!' Bild vs. Link. Wir matchen sowohl Inline-Form `[](url)` als auch
// Referenz-Form `[][ref]`.
export const LINT_EMPTY_LINK_RE = /(!?)\[\]\((\s*[^\s)]+[^)]*?)\)|(!?)\[\]\[([^\]]+)\]/g;
// Regel 4: Wiki-Link [[Ziel]] oder [[Ziel|Anzeige]].
// 4T-000068 (Epic 3E-000012): Negative-Lookbehind `(?<!!)` schliesst Embeds
// `![[...]]` aus. 4T-003244: Einbettungen sammelt LINT_EMBED_RE; sie gehen
// einen eigenen Pruef-Weg, weil ihr Ziel auch ein Bild oder Anhang sein darf.
export const LINT_WIKI_RE = /(?<!!)\[\[([^\]\n|]+?)(?:\|[^\]\n]*)?\]\]/g;
// 4T-003244: Einbettung ![[Ziel]] oder ![[Ziel|Angaben]].
export const LINT_EMBED_RE = /(?<!\\)!\[\[([^[\]\n|]+?)(?:\|[^\]\n]*)?\]\]/g;
// 4T-000324 (Epic 3E-000058): lokaler Markdown-Link [text](ziel) — Ziel-Extraktion
// fuer die Bereichs-Pruefung; URLs und reine Anker werden im Lauf uebersprungen.
// 4T-000476 (Epic 3E-000088): die <…>-Form als eigene Alternative (Gruppe 1), damit
// Ziele mit Leerzeichen vollständig erfasst werden statt am Blank abzubrechen;
// Gruppe 2 = klammerlose Form. %-Kodierung dekodiert resolveLocalTarget.
// 4T-003244: Seit auch ein fehlendes Ziel angestrichen wird, muss das Ziel das
// der Ansicht sein: Ein Klammer-Paar gehört zum Namen (`bild(1).png`), nach dem
// Ziel steht höchstens ein Titel (`[x](Mein Ziel.md)` ist Text), und ein Bild im
// Link-Text hat sein eigenes Ziel (`[![alt](bild.png)](Ziel.md)`).
const MD_ZIEL = String.raw`\(\s*(?:<([^<>\n]+)>|((?:[^()\s<>]|\([^()\s]*\))+))(?:\s+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?`;
export const LINT_MD_LINK_RE = new RegExp(
  String.raw`(?<![!\\])\[(?:[^[\]\n]|\[[^\]\n]*\])*\]${MD_ZIEL}\s*\)`,
  'g',
);
// 4T-003244: Markdown-Bild ![alt](ziel), Gruppen wie beim Link; dazu die
// Größen-Angabe `![alt](ziel =100x200)`.
export const LINT_MD_BILD_RE = new RegExp(
  String.raw`(?<!\\)!\[[^\]\n]*\]${MD_ZIEL}(?:\s+=\d*x\d*)?\s*\)`,
  'g',
);

export const setLintDecorations = StateEffect.define();

export const lintField = StateField.define({
  create() {
    return Decoration.none;
  },
  update(value, tr) {
    // Bei Doc-Change Decorations leeren — ein neuer Lint-Lauf laeuft nach
    // dem Debounce und dispatcht frische Decorations. So bleiben keine
    // verrutschten Marker stehen, etwa nach Tab-Wechsel.
    let next = tr.docChanged ? Decoration.none : value;
    for (const effect of tr.effects) {
      if (effect.is(setLintDecorations)) next = effect.value;
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// Regel 6 (4T-000061): unbekannter Callout-Typ, gemessen an der gemeinsamen
// Registry (W-10, 4T-000310). 4T-001864 (Epic 3E-000320): jede Schreibweise
// (Stelle 7), nachgeschlagen über calloutTypeKey; der markierte Bereich ist der
// Typ, wie er geschrieben ist, und den nennt der Hinweis. Ohne die Erweiterung
// ist die Zeile gewöhnlicher Zitat-Text und nichts zu melden (4T-000294).
export const LINT_CALLOUT_HEADER_RE = /^>\s+\[!([A-Za-z]+)\]/gm;
export function unknownCalloutTypeRanges(text) {
  if (!isExtensionActive('callouts')) return [];
  const found = [];
  for (const m of text.matchAll(LINT_CALLOUT_HEADER_RE)) {
    if (calloutTypeKey(m[1])) continue;
    const from = m.index + m[0].indexOf(m[1]);
    found.push({ from, to: from + m[1].length, type: m[1] });
  }
  return found;
}

export const LINT_RULES = {
  bareUrl: { className: 'cm-linter-mark cm-linter-bare-url' },
  emptyLinkText: { className: 'cm-linter-mark cm-linter-empty-link-text' },
  missingAltText: { className: 'cm-linter-mark cm-linter-missing-alt-text' },
  brokenWikiLink: { className: 'cm-linter-mark cm-linter-broken-wiki-link' },
  // 4T-000054 (Epic 3E-000011): broken Heading-/Block-Anker im Wiki-Link.
  // Selbe Decoration-CSS-Klasse wie brokenWikiLink (visuell identisch),
  // eigener Regel-Identifier fuer den Tooltip (unterscheidet 'Datei
  // existiert nicht' von 'Datei existiert, Anker nicht').
  brokenWikiAnchor: { className: 'cm-linter-mark cm-linter-broken-wiki-link' },
  // 4T-000336 (Epic 3E-000061): Ordner-Pfad-Form und Unterseiten-Form zeigen
  // auf verschiedene Dateien. Selbe Decoration-CSS-Klasse wie
  // brokenWikiLink (visuell identisch), eigener Regel-Identifier fuer den
  // Tooltip.
  ambiguousWikiTarget: { className: 'cm-linter-mark cm-linter-broken-wiki-link' },
  // 4T-002333 (Epic 3E-000264, S7): Die Anzeige-Form hinter '^' trifft mehrere
  // Datensätze der Tabelle. Der Verweis gilt, der Hinweis sagt, dass er nicht
  // eindeutig ist. Selbe Klasse wie ambiguousWikiTarget, eigener Identifier.
  ambiguousRecordName: { className: 'cm-linter-mark cm-linter-broken-wiki-link' },
  // 4T-002333 (E5.2): Ein Block-Anker trägt denselben Namen wie ein Datensatz
  // der Tabelle und gewinnt; der Verweis gilt, der Hinweis sagt, wohin er führt.
  blockAnchorShadowsRecord: { className: 'cm-linter-mark cm-linter-broken-wiki-link' },
  // 4T-002896 (Epic 3E-000454, Fehler 3 der Abnahme vom 2026-11-28): Der Name
  // trifft im Bereich mehrere Dateien, und der Klick fragt, welche gemeint ist.
  // Selbe Klasse wie ambiguousWikiTarget, eigener Identifier.
  duplicateWikiName: { className: 'cm-linter-mark cm-linter-broken-wiki-link' },
  // 4T-000061 (Epic 3E-000012): Unbekannter Callout-Typ ausserhalb der Whitelist.
  unknownCalloutType: { className: 'cm-linter-mark cm-linter-unknown-callout-type' },
  // 4T-000324 (Epic 3E-000058): Link-Ziel ausserhalb des aktiven Bereichs.
  outsideAreaLink: { className: 'cm-linter-mark cm-linter-outside-area-link' },
  // 4T-001454 (Epic 3E-000190): Verknuepfungs-Link, dessen Kuerzel nicht
  // eingetragen ist oder auf einen verschobenen Bereich zeigt. Selbe
  // Decoration-Klasse wie outsideAreaLink — beide sagen «dieser Verweis fuehrt
  // nicht zum Ziel» —, eigener Regel-Identifier fuer den Tooltip.
  invalidAreaLink: { className: 'cm-linter-mark cm-linter-outside-area-link' },
  // 4T-000533 (Epic 3E-000089): unpaariger %%-Kommentar-Marker (wirkt bis
  // Dokument-Ende). Generische Wellenlinie ueber cm-linter-mark; eigener
  // Regel-Identifier fuer den Tooltip.
  unpairedCommentMarker: { className: 'cm-linter-mark cm-linter-unpaired-comment' },
};

// detail (optional): Zusatz-Info fuer den Tooltip (4T-000324: der aufgeloeste
// Ziel-Pfad des Aussen-Links).
export function makeLintMark(ruleId, detail) {
  const attributes = { 'data-lint-rule': ruleId };
  if (detail) attributes['data-lint-detail'] = detail;
  return Decoration.mark({
    class: LINT_RULES[ruleId].className,
    attributes,
  });
}

// Pruefung, ob die Position innerhalb von Code-Kontext liegt (FencedCode,
// CodeBlock, InlineCode). In diesem Fall greifen die Regeln 1-4 nicht.
//
// 4T-003545: Beide Kontext-Prüfungen bekommen den Syntax-Baum und nicht den
// Zustand. Der Zustand behält den Baum von seiner Anlage, auch wenn
// ensureSyntaxTree inzwischen weiter zerlegt hat; im hinteren Teil eines
// größeren Dokuments fehlten darin Code und Verweise.
export function lintIsInCodeContext(tree, pos) {
  let node = tree.resolveInner(pos, 1);
  while (node) {
    if (node.name === 'FencedCode' || node.name === 'CodeBlock' || node.name === 'InlineCode')
      return true;
    node = node.parent;
  }
  return false;
}

// Pruefung, ob die Position innerhalb einer Markdown-Link-Syntax oder eines
// Autolinks liegt. Verhindert false positives fuer bare-url: eine URL in
// [text](url) oder <https://...> ist kein Verstoss.
export function lintIsInLinkContext(tree, pos) {
  let node = tree.resolveInner(pos, 1);
  while (node) {
    if (node.name === 'Link' || node.name === 'Autolink' || node.name === 'URL') return true;
    node = node.parent;
  }
  return false;
}

// 4T-000049: Pruefung, ob die Position innerhalb des YAML-Frontmatter-Blocks
// am Datei-Anfang liegt. Frontmatter ist YAML, nicht Markdown — die Linter-
// Regeln 1-4 duerfen darin nicht greifen. Beispiel: `aliases: [foo]` darf
// nicht als 'leere Wiki-Link' gemeldet werden, eine URL im 'website:'-Wert
// darf nicht als bare-url markiert werden.
export function lintIsInFrontmatter(state, pos, precomputedRange) {
  // K-04 (4T-000310): den Frontmatter-Bereich optional durchreichen (runLint
  // ermittelt ihn einmal pro Lauf statt pro Treffer).
  const range =
    precomputedRange !== undefined ? precomputedRange : detectFrontmatterLines(state.doc);
  if (!range) return false;
  const fromOffset = state.doc.line(range.fromLine).from;
  const toOffset = state.doc.line(range.toLine).to;
  return pos >= fromOffset && pos <= toOffset;
}

// 4T-002577: Wiki-Verweise des Kopf-Blocks mit ihrer Stelle im Dokument. Was als
// Verweis zählt, sagt dieselbe Regel wie im Bereichs-Index; die Zeichenfolge im
// YAML selbst zu suchen träfe auch Kommentare und verschachtelte Werte. Ohne
// wörtliche Stelle (Escape-Folge) gibt es nichts anzustreichen. Einbettungen und
// Verknüpfungs-Links bleiben draußen: Die einen prüft der Linter nur im Körper,
// über die anderen urteilt eine eigene Regel.
function kopfBlockVerweise(doc, text) {
  const lines = text.split('\n');
  const koerperStart = frontmatterBodyStart(lines);
  if (koerperStart <= 2) return [];
  let daten;
  try {
    daten = yaml.load(lines.slice(1, koerperStart - 1).join('\n'), { schema: yaml.JSON_SCHEMA });
  } catch {
    return []; // ungültiges YAML: keine Verweise, wie im Index
  }
  const verweise = [];
  for (const { match, text: roh, zeilenIndex, spalte } of kopfVerweisFunde(
    daten,
    lines,
    koerperStart,
  )) {
    if (spalte < 0 || lines[zeilenIndex][spalte - 1] === '!') continue;
    const { prefix, target } = splitAreaLink(match[1].replace(/\\$/, '').trim());
    if (prefix || !target) continue;
    const from = doc.line(zeilenIndex + 1).from + spalte;
    verweise.push({ from, to: from + roh.length, target, areaPrefix: null, kopf: true });
  }
  return verweise;
}

// 4T-003244: Schlüssel eines Ziels in der Antwort des Hauptprozesses. Die Art
// gehört dazu: `![[bild.png]]` findet einen Namen im Nachbar-Ordner,
// `![x](bild.png)` nicht.
const zielSchluessel = (p) => `${p.art}\n${p.ziel}`;

// 4T-003244: Lokale Ziele der Markdown-Verweise und Markdown-Bilder.
// Internet-Adressen und andere Schemata bleiben draußen, ebenso der reine Anker.
function markdownZiele(text, istAusgenommen) {
  const ziele = [];
  for (const muster of [LINT_MD_LINK_RE, LINT_MD_BILD_RE]) {
    for (const m of text.matchAll(muster)) {
      // 4T-000476: Gruppe 1 = <…>-Form (Leerzeichen erlaubt), Gruppe 2 = klammerlos.
      const ziel = (m[1] ?? m[2]).trim();
      if (!ziel || ziel.startsWith('#') || /^[a-z]{2,}:/i.test(ziel)) continue;
      if (istAusgenommen(m.index)) continue;
      ziele.push({ from: m.index, to: m.index + m[0].length, ziel, art: 'pfad' });
    }
  }
  return ziele;
}

// Pro EditorView ein Debounce-Timer, damit Doc-Aenderungen den Lint-Lauf
// nicht haeufiger als alle LINT_DEBOUNCE_MS triggern.
export const lintTimers = new WeakMap();

/**
 * Plant einen Lint-Lauf fuer die View; je View laeuft hoechstens ein Timer.
 *
 * @param {import('@codemirror/view').EditorView} view Ziel-View.
 */
export function scheduleLint(view) {
  const existing = lintTimers.get(view);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    lintTimers.delete(view);
    runLint(view);
  }, LINT_DEBOUNCE_MS);
  lintTimers.set(view, timer);
}

/**
 * Fuehrt einen vollstaendigen Lint-Lauf aus und dispatcht die Decorations.
 * Bricht ab, wenn die View nicht mehr an einer Pane haengt, der Reiter in der
 * gerenderten Ansicht steht oder die Erweiterung abgeschaltet ist.
 *
 * @param {import('@codemirror/view').EditorView} view Ziel-View.
 * @returns {Promise<void>} Laeuft asynchron wegen des IPC-Roundtrips.
 */
export async function runLint(view) {
  // View koennte zwischenzeitlich entfernt worden sein (Pane geschlossen).
  const paneIdx = paneEditors.indexOf(view);
  if (paneIdx < 0) return;
  const pane = state.panes[paneIdx];
  if (!pane || pane.activeIndex < 0) return;
  const tab = pane.tabs[pane.activeIndex];
  if (!tab) return;
  // R2-14 (4T-000180): Im Reading-Modus ist der Editor unsichtbar — Voll-Lint
  // inkl. IPC-Roundtrip lohnt nicht. Der Nachhol-Lauf beim Wechsel in einen
  // Editor-Modus wird in syncEditorForPane angestossen.
  if (tab.viewMode === 'rendered') return;
  // 4T-000294: deaktivierte Linter-Erweiterung — bestehende Marker raeumen
  // (das Umschalten stoesst scheduleLint an) und keinen Lauf starten.
  if (!isExtensionActive('linter')) {
    view.dispatch({ effects: setLintDecorations.of(Decoration.none) });
    return;
  }
  const stateAtStart = view.state;
  const text = getDocText(stateAtStart.doc);
  // Snapshot der Doc-Laenge fuer Stale-Check beim spaeten Dispatch.
  const docLengthAtStart = stateAtStart.doc.length;

  // R2-08 (4T-000174): Syntax-Baum möglichst vollständig parsen (50-ms-
  // Budget). Bei großen Dateien ist der Baum sonst unvollständig und die
  // Kontext-Prüfungen (Code-Block, Frontmatter) liefern False-Positives
  // in späten Dokument-Teilen. Bleibt der Baum unvollständig, werden
  // Marker auf den geparsten Bereich begrenzt (lieber keine Meldung als
  // eine falsche), bis der nächste Lint-Lauf sie nachholt.
  // 4T-003545: Grenze und Kontext-Prüfungen lesen denselben Baum.
  const fertigerBaum = ensureSyntaxTree(stateAtStart, docLengthAtStart, 50);
  const tree = fertigerBaum || syntaxTree(stateAtStart);
  const parsedUpTo = fertigerBaum ? docLengthAtStart : tree.length;

  // K-04 (4T-000310): Frontmatter-Bereich einmal pro Lauf ermitteln und an die
  // Treffer-Pruefungen durchreichen (statt pro Regex-Treffer neu zu scannen).
  const fmRange = detectFrontmatterLines(stateAtStart.doc);
  const ranges = [];
  const pushRange = (from, to, ruleId, detail) => {
    if (to > parsedUpTo) return;
    if (from >= 0 && to > from && to <= docLengthAtStart) {
      ranges.push({ from, to, mark: makeLintMark(ruleId, detail) });
    }
  };

  // Regel 1: bare URLs
  for (const m of text.matchAll(LINT_BARE_URL_RE)) {
    const from = m.index;
    const to = from + m[0].length;
    if (lintIsInCodeContext(tree, from)) continue;
    if (lintIsInLinkContext(tree, from)) continue;
    if (lintIsInFrontmatter(stateAtStart, from, fmRange)) continue;
    pushRange(from, to, 'bareUrl');
  }

  // Regeln 2 + 3: leere Link-/Bild-Texte
  for (const m of text.matchAll(LINT_EMPTY_LINK_RE)) {
    const from = m.index;
    const to = from + m[0].length;
    if (lintIsInCodeContext(tree, from)) continue;
    if (lintIsInFrontmatter(stateAtStart, from, fmRange)) continue;
    const isImage = m[1] === '!' || m[3] === '!';
    pushRange(from, to, isImage ? 'missingAltText' : 'emptyLinkText');
  }

  // Regel 4 + 5: broken-wiki-link und broken-wiki-anchor. Erst alle Wiki-
  // Link-Matches im Dokument sammeln, dann genau einen IPC-Roundtrip an
  // den Main schicken, dort gegen den Backlinks-Index pruefen.
  // 4T-000054: targets enthalten jetzt auch Anker (z.B. 'Datei#Heading'
  // oder 'Datei#^block-id'). Main trennt sie selbst und prueft sowohl
  // Datei-Existenz als auch Heading-Slug bzw. Block-ID.
  // 4T-000294: Wiki-Regeln nur bei aktiver Wiki-Link-Erweiterung — ohne sie
  // ist `[[Ziel]]` regulaerer Text, ein Broken-Link-Marker waere falsch.
  const wikiMatches = [];
  if (isExtensionActive('wiki-links'))
    for (const m of text.matchAll(LINT_WIKI_RE)) {
      const from = m.index;
      const to = from + m[0].length;
      if (lintIsInCodeContext(tree, from)) continue;
      if (lintIsInFrontmatter(stateAtStart, from, fmRange)) continue;
      // 4T-000067 (Epic 3E-000012): In Tabellen-Zellen muss das Pipe als `\|`
      // escapet werden, damit der Tabellen-Parser es nicht als Spaltentrenner
      // sieht. Der Original-Regex stoppt am ersten Pipe und nimmt das
      // Backslash davor mit ins Target — das wird hier wieder abgeschnitten.
      const target = (m[1] || '').replace(/\\$/, '').trim();
      if (!target) continue;
      // 4T-001451 (Epic 3E-000190): Die Verknuepfungs-Form wird hier ERKANNT und
      // mitgefuehrt, aber nicht beurteilt. Ob ein Kuerzel eingetragen und sein
      // Ziel auffindbar ist, entscheidet 4T-001454 mit der Regel outsideAreaLink;
      // dieser Task sorgt allein dafuer, dass die lokalen Regeln nicht auf eine
      // Form losgehen, die ihnen nicht gehoert.
      const { prefix: areaPrefix, target: areaTarget } = splitAreaLink(target);
      wikiMatches.push({ from, to, target: areaTarget, areaPrefix });
    }
  // 4T-003244: Einbettungen und Markdown-Verweise, die der Hauptprozess über
  // ihren Pfad beurteilt. Die Einbettung eines verknüpften Bereichs bleibt
  // draußen, ihr Ziel kennt der Index nicht.
  const istAusgenommen = (pos) =>
    lintIsInCodeContext(tree, pos) || lintIsInFrontmatter(stateAtStart, pos, fmRange);
  const pfadZiele = markdownZiele(text, istAusgenommen);
  if (isExtensionActive('wiki-links')) {
    wikiMatches.push(...kopfBlockVerweise(stateAtStart.doc, text));
    for (const m of text.matchAll(LINT_EMBED_RE)) {
      const ziel = m[1].replace(/\\$/, '').trim();
      if (!ziel || ziel.startsWith('#') || splitAreaLink(ziel).prefix) continue;
      if (istAusgenommen(m.index)) continue;
      pfadZiele.push({ from: m.index, to: m.index + m[0].length, ziel, art: 'einbettung' });
    }
  }
  // 4T-002577: Im Kopf-Block wird allein das fehlende Dokument gemeldet; die
  // übrigen Hinweise gelten weiter nur für den Körper.
  const meldeWiki = (w, ruleId, detail) => {
    if (w.kopf && ruleId !== 'brokenWikiLink') return;
    pushRange(w.from, w.to, ruleId, detail);
  };
  // Regel 7 (4T-000324, Epic 3E-000058): Link-Ziele ausserhalb des Bereichs
  // (nur in Bereichs-Apps). Wiki-Links werden doc-relativ aufgeloest
  // (Index-/Alias-Fallbacks zielen in den Dokument-Baum und bleiben aussen
  // vor); Markdown-Links relativ oder absolut. Aussen markierte Wiki-Spans
  // werden von der Broken-Pruefung uebersprungen (ein Marker pro Link).
  const outsideWikiSpans = new Set();
  const aussenZiele = new Set();
  // Aufgelöster Pfad eines Wiki-Ziels außerhalb des Bereichs, sonst null.
  const wikiZielAussen = (ziel) => {
    const filePart = ziel.split('#')[0].trim();
    // 4T-001277 (Befund B3): Die relativen Wiki-Formen sind keine Pfade.
    // `/Name` bezeichnet eine Unterseite der aktuellen Seite und `..` ihre
    // Elternseite; beide koennen den Bereich bauartbedingt nicht verlassen.
    // Ohne diese Ausnahme wurde `[[/Earth]]` zu `/Earth.md` und damit unter
    // Linux zu einem absoluten Pfad an der Wurzel des Dateisystems — also
    // «ausserhalb» —, waehrend derselbe Verweis unter Windows dokument-
    // relativ blieb und zufaellig innerhalb landete.
    if (!filePart || isRelativeTarget(filePart)) return null;
    const withExt = /\.[a-z0-9]+$/i.test(filePart) ? filePart : `${filePart}.md`;
    const resolved = resolveLocalTarget(tab.path, withExt);
    return resolved && isOutsideActiveArea(resolved) ? resolved : null;
  };
  if (state.areaPath && tab.path) {
    for (const w of wikiMatches) {
      // 4T-001451: Ein Verknuepfungs-Link verlaesst die Bereichs-Grenze gewollt.
      // Die Regel gilt fuer Links OHNE Kuerzel; das Urteil ueber Kuerzel-Links
      // faellt 4T-001454. Ohne diesen Vorbehalt waere jeder gueltige
      // Verknuepfungs-Link rot — genau das, was E3 verhindern soll.
      if (w.areaPrefix) continue;
      const resolved = wikiZielAussen(w.target);
      if (resolved) {
        outsideWikiSpans.add(w.from);
        meldeWiki(w, 'outsideAreaLink', resolved);
      }
    }
    for (const p of pfadZiele) {
      let resolved = null;
      if (p.art === 'einbettung') {
        resolved = wikiZielAussen(p.ziel);
      } else {
        const ort = resolveLocalTarget(tab.path, p.ziel);
        if (ort && isOutsideActiveArea(ort)) resolved = ort;
      }
      if (!resolved) continue;
      aussenZiele.add(p);
      pushRange(p.from, p.to, 'outsideAreaLink', resolved);
    }
  }

  if ((wikiMatches.length > 0 || pfadZiele.length > 0) && tab.path) {
    // 4T-001451: Kuerzel-Links gehen nicht in die Existenz-Pruefung: Ihr Ziel
    // liegt in einem anderen Bereich und damit ausserhalb des Index, der genau
    // eine Wurzel je Eintrag kennt (E3). Sie waeren sonst samt und sonders
    // «gebrochen». Die Pruefung ihrer Gueltigkeit gehoert zu 4T-001454.
    const lokaleMatches = wikiMatches.filter((w) => !w.areaPrefix);
    const targets = [...new Set(lokaleMatches.map((w) => w.target))];
    // 4T-003244: im selben Roundtrip, je Ziel und Art einmal.
    const zuPruefen = pfadZiele.filter((p) => !aussenZiele.has(p));
    const pfade = [
      ...new Map(zuPruefen.map((p) => [zielSchluessel(p), { ziel: p.ziel, art: p.art }])).values(),
    ];
    try {
      const result = await api.resolveWikiTargets(tab.path, targets, pfade);
      if (result && result.status === 'ready') {
        const existingSet = new Set(result.existing || []);
        const brokenAnchorSet = new Set(result.brokenAnchor || []);
        // 4T-000336 (Epic 3E-000061): mehrdeutige Ziele (Ordner-Pfad- und
        // Unterseiten-Form treffen verschiedene Dateien).
        const ambiguousSet = new Set(result.ambiguous || []);
        // 4T-002333 (Epic 3E-000264, S7): mehrdeutige Anzeige-Form eines
        // Datensatzes; fehlt die Liste (älterer Haupt-Prozess), ist sie leer.
        const ambiguousRecordSet = new Set(result.ambiguousRecord || []);
        // 4T-002333 (E5.2): Block-Anker verdeckt einen gleichnamigen Datensatz.
        const shadowedRecordSet = new Set(result.shadowedRecord || []);
        // 4T-002896: doppelter Name mit seinen Kandidaten; fehlt die Liste
        // (älterer Haupt-Prozess), ist sie leer.
        const duplicateNameMap = new Map(
          (result.duplicateName || []).map((d) => [d.target, d.candidates]),
        );
        for (const w of lokaleMatches) {
          if (outsideWikiSpans.has(w.from)) continue;
          if (ambiguousSet.has(w.target)) {
            meldeWiki(w, 'ambiguousWikiTarget');
            continue;
          }
          if (ambiguousRecordSet.has(w.target)) {
            meldeWiki(w, 'ambiguousRecordName');
            continue;
          }
          if (shadowedRecordSet.has(w.target)) {
            meldeWiki(w, 'blockAnchorShadowsRecord');
            continue;
          }
          if (duplicateNameMap.has(w.target)) {
            // Die Kandidaten reisen als Zeilen im Marker-Detail zum Hinweis.
            meldeWiki(w, 'duplicateWikiName', duplicateNameMap.get(w.target).join('\n'));
            continue;
          }
          if (existingSet.has(w.target)) continue;
          if (brokenAnchorSet.has(w.target)) {
            // 4T-000054: Datei existiert, aber Heading-/Block-Anker nicht.
            meldeWiki(w, 'brokenWikiAnchor');
          } else {
            meldeWiki(w, 'brokenWikiLink');
          }
        }
        // 4T-003244: Das Ziel reist im Marker-Detail mit; aus dem markierten
        // Text lässt es sich bei `[Text](ziel)` nicht ablesen.
        const fehlt = new Set((result.missingPath || []).map(zielSchluessel));
        const ankerFehlt = new Set((result.brokenPathAnchor || []).map(zielSchluessel));
        for (const p of zuPruefen) {
          const schluessel = zielSchluessel(p);
          if (fehlt.has(schluessel)) pushRange(p.from, p.to, 'brokenWikiLink', p.ziel);
          else if (ankerFehlt.has(schluessel)) pushRange(p.from, p.to, 'brokenWikiAnchor', p.ziel);
        }
      }
      // Bei 'indexing' / 'unavailable': Regel 4/5 wird in diesem Lauf
      // unterdrueckt, die anderen drei Regeln werden trotzdem angewendet.
    } catch {
      // IPC-Fehler ignorieren; Regel 4/5 entfaellt fuer diesen Lauf.
    }
  }

  // 4T-001454 (Epic 3E-000190): Regel 7 kennt die Kuerzel. Bis hierher sind
  // Verknuepfungs-Links aus den lokalen Regeln herausgehalten (4T-001451);
  // ihr eigenes Urteil faellt in editor-lint-area.js.
  await pruefeVerknuepfungsLinks(wikiMatches, pushRange);

  // Regel 6: unbekannter Callout-Typ (unknownCalloutTypeRanges oben), in Code-
  // und Frontmatter-Kontext unterdrückt.
  for (const r of unknownCalloutTypeRanges(text)) {
    if (lintIsInCodeContext(tree, r.from)) continue;
    if (lintIsInFrontmatter(stateAtStart, r.from, fmRange)) continue;
    pushRange(r.from, r.to, 'unknownCalloutType');
  }

  // Regel 8 (4T-000533, Epic 3E-000089): unpaariger %%-Kommentar-Marker. Ein
  // oeffnendes %% ohne Schliessung blendet den gesamten Dokument-Rest aus
  // allen Ansichten und Exporten aus — der Hinweis sitzt am Entstehungsort
  // (nur die zwei Marker-Zeichen). Bereiche kommen aus dem geteilten,
  // code- und frontmatter-bewussten Scanner (computeCommentRanges, pro
  // Doc-Version gecacht); eigene Kontext-Checks entfallen deshalb. Nur bei
  // aktiver comments-Erweiterung: Der Hinweis ist eine Bedienhilfe; die
  // Kommentare selbst bleiben in jedem Arbeitsmodus verborgen (4T-003046,
  // Story 4S-000127, AK8).
  if (isExtensionActive('comments')) {
    for (const r of computeCommentRanges(stateAtStart.doc)) {
      if (r.closed) continue;
      pushRange(r.from, r.from + 2, 'unpairedCommentMarker');
    }
  }

  // Stale-Check: wenn das Dokument inzwischen veraendert wurde, sind die
  // gesammelten Positionen ggf. ungueltig. Dann verwerfen wir das Ergebnis;
  // ein neuer Lauf ist eh schon ueber den UpdateListener angestossen.
  // R2-09 (4T-000174): Doc-Identitaet statt Laenge — CM6-Docs sind immutabel,
  // jede Aenderung erzeugt eine neue Instanz. Der Laengen-Vergleich liess
  // laengengleiche Aenderungen waehrend des IPC-awaits durch (falsch
  // platzierte Marker).
  if (paneEditors.indexOf(view) < 0) return;
  if (view.state.doc !== stateAtStart.doc) return;

  ranges.sort((a, b) => a.from - b.from || a.to - b.to);
  const set = Decoration.set(ranges.map((r) => r.mark.range(r.from, r.to)));
  view.dispatch({ effects: setLintDecorations.of(set) });
}

// UpdateListener triggert Debounce-Lauf bei Doc-Aenderungen.
export const lintUpdateListener = EditorView.updateListener.of((update) => {
  if (update.docChanged) scheduleLint(update.view);
});

// Hover-Tooltip mit lokalisiertem Inhalt. Sucht an der Hover-Position die
// erste Lint-Marker-Decoration und baut daraus einen kleinen DOM-Tooltip.
export const lintHoverTooltip = hoverTooltip((view, pos) => {
  const decoSet = view.state.field(lintField, false);
  if (!decoSet) return null;
  let hit = null;
  decoSet.between(Math.max(0, pos - 1), pos + 1, (from, to, value) => {
    const ruleId = value.spec && value.spec.attributes && value.spec.attributes['data-lint-rule'];
    if (!ruleId) return;
    // 4T-000324: optionale Zusatz-Info (aufgeloester Ziel-Pfad).
    const detail = value.spec && value.spec.attributes && value.spec.attributes['data-lint-detail'];
    hit = { from, to, ruleId, detail };
    return false;
  });
  if (!hit) return null;
  const target = view.state.doc.sliceString(hit.from, hit.to);
  return {
    pos: hit.from,
    end: hit.to,
    above: true,
    create() {
      return { dom: buildLintTooltipDom(hit.ruleId, target, hit.detail) };
    },
  };
});

/**
 * Baut den DOM-Inhalt des Hover-Tooltips zu einer Marker-Regel.
 *
 * @param {string} ruleId Regel-Kennung aus LINT_RULES.
 * @param {string} target Markierter Text an der Fundstelle.
 * @param {string} [detail] Zusatz-Info des Markers (z. B. der Ziel-Pfad).
 * @returns {HTMLElement} Tooltip-Knoten.
 */
export function buildLintTooltipDom(ruleId, target, detail) {
  const dom = document.createElement('div');
  dom.className = 'cm-linter-tooltip';
  const title = document.createElement('div');
  title.className = 'cm-linter-tooltip-title';
  title.textContent = t(`linter.${ruleId}.short`);
  dom.appendChild(title);
  const desc = document.createElement('div');
  desc.className = 'cm-linter-tooltip-desc';
  let text = t(`linter.${ruleId}.tooltip`);
  if (
    ruleId === 'brokenWikiLink' ||
    ruleId === 'brokenWikiAnchor' ||
    ruleId === 'ambiguousWikiTarget'
  ) {
    const cleaned = target
      .replace(/^\[\[|\]\]$/g, '')
      .split('|')[0]
      .trim();
    // 4T-003244: Einbettung und Markdown-Verweis bringen ihr Ziel mit.
    text = text.replace('{target}', () => detail || cleaned);
  } else if (ruleId === 'ambiguousRecordName' || ruleId === 'blockAnchorShadowsRecord') {
    // 4T-002333: der Name hinter '#^', nicht das ganze Ziel.
    const cleaned = target
      .replace(/^\[\[|\]\]$/g, '')
      .split('|')[0]
      .trim();
    const stelle = cleaned.indexOf('#^');
    text = text.replace('{target}', stelle >= 0 ? cleaned.slice(stelle + 2).trim() : cleaned);
  } else if (ruleId === 'duplicateWikiName') {
    // 4T-002896: Name ohne Anker und Anzeige-Text, Kandidaten aus dem Detail.
    const cleaned = target
      .replace(/^\[\[|\]\]$/g, '')
      .split('|')[0]
      .split('#')[0]
      .trim();
    const kandidaten = Array.isArray(detail)
      ? detail
      : String(detail || '')
          .split('\n')
          .filter(Boolean);
    text = text
      .replace('{target}', cleaned)
      .replace('{candidates}', ohneGemeinsamenOrdner(kandidaten).join(', '));
  } else if (ruleId === 'unknownCalloutType') {
    text = text.replace('{type}', target);
  } else if (ruleId === 'outsideAreaLink') {
    // 4T-000324: voller aufgeloester Ziel-Pfad aus dem Marker-Detail.
    text = text.replace('{target}', detail || target);
  }
  desc.textContent = text;
  dom.appendChild(desc);
  return dom;
}
