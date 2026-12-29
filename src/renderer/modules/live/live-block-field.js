// StateField der Block-Widgets des Live-Modus samt Basispfad-Facet und den
// Signaturen, die den teuren Neuaufbau bei reiner Cursor-Bewegung sparen.
// 4T-000982 (Epic 3E-000196): aus live-widgets.js herausgelöst; die Widget-Klassen
// selbst liegen in live-widget-render.js und live-mermaid-widget.js.
'use strict';

import { StateField, Facet } from '@codemirror/state';
import { EditorView, Decoration } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';

import { getLanguage } from '../../i18n.js';
// 4T-000512 (Epic 3E-000092): Stichtag fuer den Cache-Key der Ereignis-Widgets.
import { localTodayIso } from '../../../shared/markdown/perspective-events.js';
// 4T-003294 (Epic 3E-000504): Stand der Schalter «Bisheriges Verhalten» im selben Schlüssel.
import { eventsLegacySignatur } from '../../../shared/events/events-legacy.js';
import { eventsLegacyStand } from '../events/events-legacy-schalter.js';
// 4T-000293 (Epic 3E-000052): Schalt-Zustand der Render-Erweiterungen — jeder
// Konstrukt-Pass steht unter der Guard seiner Erweiterung, damit der
// Live-Modus konsistent zum Render-Pane schaltet.
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { stripBlockComments } from '../../../shared/markdown/plugins/comments-block.js';
// 4T-000283 (Epic 3E-000050): Schalter-Zustand der Frontmatter-Anzeige als
// Guard fuer das Frontmatter-Block-Widget (zyklenfrei: importiert nur api).
import { isFrontmatterDisplayEnabled } from '../frontmatter-display.js';
import { currentMermaidTheme, mermaidHash } from '../render-mermaid.js';
import { activeLineSet, liveRebuildEffect, positionInsideCode } from './live-shared.js';
import { computeCommentRanges, detectFrontmatterLines } from './live-marker-fields.js';
import { blockIsActive, blockKlapptAuf, computeMathBlockRanges } from './live-deco.js';
import { blockEbenen, zaunInhalt } from './live-block-praefix.js';
import { definitionenFuerBlock } from './live-definitionen.js';
import { computeDeflistLineBlockScan, positionInsideTable } from './live-scans.js';
import { tabellenText } from './live-tabelle-text.js';
import { MarkdownBlockWidget, MathBlockWidget } from './live-widget-render.js';
import { FrontmatterBlockWidget, MermaidBlockWidget } from './live-mermaid-widget.js';
// 4T-002021 (Epic 3E-000192): Diagramm-Widgets bekommen allein die genannte
// Tabelle als Vorspann; ihr Schlüssel trägt die wirksamen Farben und die
// Sprache (4T-002022).
import { chartColorKey } from '../charts/chart-view.js';
// 4T-002023 (Epic 3E-000192): Stand des anderen Dokuments im Schlüssel.
import { zielStand } from '../charts/chart-targets.js';
import {
  chartOtherTarget,
  chartTableName,
  chartWidgetKey,
  diagrammVorspaenne,
} from './live-chart-vorspann.js';
// 4T-002055 (Epic 3E-000360): Block-Text ohne Zitat-Präfixe und die Rechnung
// zurück ins Dokument, dieselbe wie im Zell-Editor der Tabelle.
import { dokStelle, ohneZitatPraefixe, zitatPraefixeAb } from './live-table-zell-kern.js';
// 4T-002342 (Epic 3E-000365): Treffer der Suche in den Zellen der Tabelle.
import { sucheGeaendert, tabellenTrefferSignatur, trefferImBlock } from './live-table-treffer.js';
// 4T-002558 (Epic 3E-000390): Inhaltsverzeichnis-Block mit den Überschriften des Dokuments.
import { TOC_EXTENSION_ID, TOC_FENCE } from '../../../shared/markdown/plugins/toc.js';
import { tocWidgetKontext } from './live-toc.js';

// 4T-000084 / 4T-000088: StateField fuer Block-Widget-Decorations im Live-
// Modus. ViewPlugins duerfen keine Replace-Decorations liefern, deren
// Range einen Zeilenumbruch ueberspannt (CM6-Einschraenkung). Wir nutzen
// Inline-Replace OHNE block:true — block:true hat in der 4T-000084-Spike-
// Version die vertikale Cursor-Navigation zerschossen (Pfeil oben/unten
// sprang 20-30 Zeilen weg). Multi-line Inline-Replace zieht den Quell-
// Range visuell zu einer Zeile zusammen, in der das Widget sitzt; CSS
// macht es als Block-Layout sichtbar.
//
// 4T-000088: Field umbenannt von liveMathBlockField; deckt seitdem auch
// Tabellen und Fenced-Code-Bloecke ab. basePath wird via liveBasePathFacet
// aus dem State gelesen (Compartment-Reconfigure bei Tab-Wechsel).

// 4T-000088: Facet fuer den basePath des aktiven Tabs einer Pane. Block-
// Widgets (StateField) brauchen den Pfad fuer relative Image-/Embed-
// Aufloesung in Tabellen, koennen aber keine View-Referenz lesen.
// Pro Pane-View wird das Facet ueber editorCompartments.basePath
// initialisiert und bei Tab-Wechsel via Compartment-Reconfigure
// aktualisiert. combine nimmt den ersten Wert (es gibt genau einen
// pro State).
export const liveBasePathFacet = Facet.define({
  combine: (values) => (values.length ? values[0] : ''),
});

// R1-05 (4T-000180): Signatur der blockrelevanten Aktiv-Zeilen. Nur aktive
// Zeilen, die in einem Widget-Kandidaten-Block liegen, beeinflussen das
// Decoration-Ergebnis — eine Cursor-Bewegung ausserhalb aller Bloecke
// (haeufigster Fall) liefert dieselbe Signatur und kann den teuren
// Rebuild (Tree-Walk + Widget-Konstruktion) ueberspringen.
export function blockActiveSignature(activeLines, spans) {
  if (!spans || spans.length === 0) return '';
  const parts = [];
  for (const l of activeLines) {
    for (const s of spans) {
      // 4T-001345 (Epic 3E-000239): Bloecke, die nie aufklappen — seit
      // Entscheidung E2 die Tabellen —, gehoeren nicht in die Signatur. Ihre
      // aktiven Zeilen aendern das Decoration-Ergebnis nicht mehr, und ein
      // Rebuild wuerde nur das Widget-DOM austauschen. Das ist nicht bloss
      // verschwendete Arbeit: Es reisst eine offene Zell-Bearbeitung mitsamt
      // ihrem Eingabefeld aus dem Baum (gemessen am 2026-09-04), und der
      // Klick, der die Schreibmarke setzt, verlaere sein eigenes Ziel.
      if (s.klapptNie) continue;
      if (l >= s.fromLine && l <= s.toLine) {
        parts.push(l);
        break;
      }
    }
  }
  return parts.sort((a, b) => a - b).join(',');
}

// 4T-000283: unberuehrte Initial-Selektion (leerer Cursor auf Position 0).
// Fliesst in die Aktiv-Signatur ein, weil das Frontmatter-Widget in
// diesem Zustand trotz aktiver Zeile 1 maskiert bleibt — der Uebergang
// Position 0 <-> 1 aendert die Zeilen-Menge nicht, muss aber rebuilden.
export function isInitialCursorOnly(state) {
  const main = state.selection.main;
  return state.selection.ranges.length === 1 && main.empty && main.from === 0;
}

export function blockWidgetSignature(state, spans) {
  return (
    blockActiveSignature(activeLineSet(state), spans) + (isInitialCursorOnly(state) ? '|fm0' : '')
  );
}

const definitionenSchluessel = (definitionen) =>
  definitionen ? `:def:${mermaidHash(JSON.stringify(definitionen))}` : '';

// 4T-003249 (Epic 3E-000498): Für den Parser des Editors ist jeder um vier Zeichen
// eingerückte Absatz Code. Hinter einer Fußnoten-Definition und in einer
// Definitionsliste setzt die Anzeige ihn als Text der Definition.
function gehoertZuDefinition(state, codeBlock, deflists) {
  if (isExtensionActive('footnotes')) {
    let davor = codeBlock.prevSibling;
    while (davor && davor.name === 'CodeBlock') davor = davor.prevSibling;
    if (davor && /^\[\^[^\]\n]+\]:/.test(state.doc.sliceString(davor.from, davor.to))) return true;
  }
  if (!isExtensionActive('definition-lists')) return false;
  const erste = state.doc.lineAt(codeBlock.from).number;
  let davor = erste - 1;
  while (davor > 0 && state.doc.line(davor).text.trim() === '') davor--;
  return deflists.some((d) => d.fromLine <= erste && d.toLine >= davor);
}

export function buildBlockWidgetValue(state) {
  const ranges = [];
  // spans: Zeilen-Bereiche ALLER Kandidaten-Bloecke (vor dem Aktiv-Skip),
  // Grundlage fuer die Selektions-Signatur im Field-Update.
  const spans = [];
  const activeLines = activeLineSet(state);
  const basePath = state.facet(liveBasePathFacet);
  // 4T-000479 (Epic 3E-000089): Bloecke, die einen %%-Kommentar schneiden,
  // werden NICHT durch Widgets ersetzt (eine kommentierte Tabelle darf im
  // Live-Modus nicht gerendert erscheinen; der Quelltext bleibt stehen und
  // der Kommentar-Pass blendet ihn auf inaktiven Zeilen aus). 4T-003046 (Story 4S-000127, AK10):
  // auch bei abgeschalteter Erweiterung «Kommentare».
  const commentRanges = computeCommentRanges(state.doc);
  const intersectsComment = (fromPos, toPos) =>
    commentRanges.some((r) => r.from < toPos && r.to > fromPos);
  // KaTeX-Block (4T-000084); 4T-000293: deaktiviert bleibt `$$…$$` Roh-Text.
  if (isExtensionActive('katex')) {
    for (const block of computeMathBlockRanges(state)) {
      if (intersectsComment(block.from, block.to)) continue;
      spans.push({ fromLine: block.fromLine, toLine: block.toLine });
      if (blockIsActive(activeLines, block.fromLine, block.toLine)) continue;
      ranges.push(
        Decoration.replace({
          widget: new MathBlockWidget(block.source, basePath),
        }).range(block.from, block.to),
      );
    }
  }
  // 4T-000088: Tabellen und Fenced-Code via Lezer-AST. Pre-Pass-Filter:
  // Block muss Zeilen-aligned sein (Voraussetzung fuer sauberen Replace),
  // darf nicht im Frontmatter liegen, Cursor in irgendeiner Block-Zeile
  // klappt zur Quelle auf. Mermaid (lang === 'mermaid') wird hier
  // ausgelassen und in 4T-000089 separat behandelt.
  const frontmatter = detectFrontmatterLines(state.doc);
  const frontmatterEndLine = frontmatter ? frontmatter.toLine : 0;
  // 4T-002021: Die Code-Blöcke dieses Durchlaufs (der Vorspann eines Diagramms
  // beginnt an der Öffner-Zeile, wenn der Name unter einem Code-Block steht),
  // dazu die Diagramme, deren Widgets erst nach dem Durchlauf entstehen.
  const zaeune = [];
  const diagramme = [];
  // 4T-002342: Bereiche der gezeichneten Tabellen, für die Treffer-Signatur.
  const tabellen = [];
  // Zusatz-Kontext der Inhaltsverzeichnis-Blöcke: für alle Blöcke dieses
  // Neuaufbaus gleich und deshalb nur beim ersten ermittelt. Er geht bewusst
  // nicht in den nächsten Neuaufbau über.
  let tocKontext = null;
  // 4T-000283 (Epic 3E-000050): Frontmatter-Block-Widget (zusammengeklappte
  // Zeile aus 4T-000282) bei aktivem Schalter. Cursor- oder Selektions-
  // Eintritt demaskiert zum Quelltext mit der bestehenden
  // cm-frontmatter-line-Dekoration (frontmatterField bleibt aktiv).
  // Ausnahme: der unberuehrte Initial-Cursor (leere Selektion auf
  // Position 0, Zustand jedes frisch geoeffneten Tabs) demaskiert NICHT —
  // sonst zeigte jeder Datei-Start im Live-Modus rohes YAML statt der
  // zusammengeklappten Zeile. Tastatur-Eintritt (Pfeiltasten ab Position
  // 0) und der Klick ins aufgeklappte YAML setzen Positionen > 0 und
  // demaskieren regulaer.
  if (frontmatter && isFrontmatterDisplayEnabled()) {
    spans.push({ fromLine: frontmatter.fromLine, toLine: frontmatter.toLine });
    if (
      isInitialCursorOnly(state) ||
      !blockIsActive(activeLines, frontmatter.fromLine, frontmatter.toLine)
    ) {
      const fmFrom = state.doc.line(frontmatter.fromLine).from;
      const fmTo = state.doc.line(frontmatter.toLine).to;
      ranges.push(
        Decoration.replace({
          widget: new FrontmatterBlockWidget(state.doc.sliceString(fmFrom, fmTo), getLanguage()),
        }).range(fmFrom, fmTo),
      );
    }
  }
  // 4T-000199: Definition Lists und Line Blocks als Block-Widgets (Quell-
  // Block wird durch den Pipeline-Render ersetzt; Cursor im Block klappt
  // zur Quelle auf). Guards: Frontmatter, Lezer-Code-Kontext, fuer Line
  // Blocks zusaetzlich Lezer-Table (GFM-Tabellen matchen `| ` ebenfalls).
  // 4T-003249: Beginn hinter den Zitat- und Listen-Zeichen, Text ohne sie; die
  // Guards fragen an der ersten sichtbaren Stelle des Blocks.
  const { deflists, lineBlocks } = computeDeflistLineBlockScan(state);
  {
    const pushScanBlock = (block, kind) => {
      if (block.fromLine <= frontmatterEndLine) return;
      const ersteZeile = state.doc.line(block.fromLine);
      const fromPos = ersteZeile.from + block.praefix;
      const toPos = state.doc.line(block.toLine).to;
      const textAb = fromPos + ersteZeile.text.slice(block.praefix).search(/\S/);
      if (positionInsideCode(state, textAb)) return;
      if (kind === 'lineblock' && positionInsideTable(state, textAb)) return;
      // 4T-000479: kommentierte Bloecke nicht als Widget rendern.
      if (intersectsComment(fromPos, toPos)) return;
      spans.push({ fromLine: block.fromLine, toLine: block.toLine });
      if (blockIsActive(activeLines, block.fromLine, block.toLine)) return;
      const praefixe = zitatPraefixeAb(state.doc, fromPos, block.toLine - block.fromLine + 1);
      const source = ohneZitatPraefixe(state.doc.sliceString(fromPos, toPos), praefixe);
      const definitionen = definitionenFuerBlock(state, source, fromPos);
      const key = `${kind}:${mermaidHash(source)}${definitionenSchluessel(definitionen)}`;
      ranges.push(
        Decoration.replace({
          widget: new MarkdownBlockWidget(
            source,
            basePath,
            key,
            '',
            '',
            undefined,
            [],
            null,
            definitionen,
          ),
        }).range(fromPos, toPos),
      );
    };
    // 4T-000293: pro Konstrukt nur bei aktiver Erweiterung ersetzen —
    // deaktiviert bleibt der Quelltext stehen (Paritaet zum Render, der
    // die Zeilen dann als Absatz bzw. Roh-Text ausgibt).
    if (isExtensionActive('definition-lists')) {
      for (const block of deflists) pushScanBlock(block, 'deflist');
    }
    if (isExtensionActive('line-blocks')) {
      for (const block of lineBlocks) pushScanBlock(block, 'lineblock');
    }
  }
  // 4T-003249: eingerückter Code, wie die Anzeige ihn setzt. Der Knoten beginnt
  // hinter den vier Leerzeichen, ersetzt wird ab dem Anfang seiner Zeile hinter
  // den Zitat- und Listen-Zeichen.
  const pushCodeBlock = (node) => {
    const ersteZeile = state.doc.lineAt(node.from);
    const letzte = state.doc.lineAt(Math.max(node.to - 1, node.from)).number;
    const erste = ersteZeile.number;
    if (erste <= frontmatterEndLine) return;
    const von = ersteZeile.from + blockEbenen(state).praefix[erste];
    if (von > node.from || intersectsComment(von, node.to)) return;
    if (gehoertZuDefinition(state, node.node, deflists)) return;
    spans.push({ fromLine: erste, toLine: letzte });
    if (blockIsActive(activeLines, erste, letzte)) return;
    const praefixe = zitatPraefixeAb(state.doc, von, letzte - erste + 1);
    const source = ohneZitatPraefixe(state.doc.sliceString(von, node.to), praefixe);
    ranges.push(
      Decoration.replace({
        widget: new MarkdownBlockWidget(source, basePath, `code:${mermaidHash(source)}`),
      }).range(von, node.to),
    );
  };
  syntaxTree(state).iterate({
    from: 0,
    to: state.doc.length,
    enter(node) {
      const name = node.name;
      if (name === 'CodeBlock') {
        pushCodeBlock(node);
        return;
      }
      if (name !== 'Table' && name !== 'FencedCode') return;
      const fromLine = state.doc.lineAt(node.from);
      // toLine pragmatisch: wenn node.to direkt nach einem \n liegt (Lezer
      // schliesst trailing newline manchmal ein), ist lineAt(node.to)
      // bereits die Folge-Zeile — wir korrigieren auf die letzte Block-
      // Zeile mit max(node.to - 1, fromLine.from).
      const toPos = node.to > fromLine.from ? node.to - 1 : node.to;
      const toLine = state.doc.lineAt(Math.max(toPos, fromLine.from));
      if (fromLine.number <= frontmatterEndLine) return;
      // Vor dem Kommentar- und dem Aufklapp-Filter: Auch eine Tabelle, die
      // gerade bearbeitet wird, bleibt für ihr Diagramm auffindbar.
      if (name === 'FencedCode') zaeune.push({ from: node.from, toLine: toLine.number });
      // 4T-000479: kommentierte Bloecke nicht als Widget rendern.
      if (intersectsComment(node.from, node.to)) return;
      spans.push({
        fromLine: fromLine.number,
        toLine: toLine.number,
        klapptNie: name === 'Table',
      });
      // Validation gelockert: kein strikter Linien-Match wie bei block:true,
      // weil Inline-Replace robust mit Range-Variationen umgeht.
      //
      // 4T-001345 (Epic 3E-000239): Die Aufklapp-Regel samt ihrer Tabellen-
      // Ausnahme steht in blockKlapptAuf (live-deco.js), damit sie an einer
      // Stelle lebt und ohne laufenden Editor pruefbar ist.
      if (blockKlapptAuf(name, activeLines, fromLine.number, toLine.number)) return;
      let source = state.doc.sliceString(node.from, node.to);
      let bis = node.to;
      let cacheKey;
      // 4T-002055 (Epic 3E-000360): In einem Zitat oder einer Hinweis-Box
      // tragen die Folgezeilen die Zitat-Präfixe; die Pipeline läse den Text
      // mit ihnen nicht als Tabelle oder Code-Block. Das Widget bekommt ihn
      // ohne sie, ersetzt wird derselbe Bereich im Dokument (Weg A). Die
      // Präfixe gehen in den Schlüssel, damit zwei gleiche Blöcke in
      // verschiedener Zitat-Tiefe sich nicht vertauschen.
      const praefixe = zitatPraefixeAb(state.doc, node.from, source.split('\n').length);
      const zitatSchluessel = praefixe ? `:zitat:${mermaidHash(praefixe.join('\n'))}` : '';
      source = ohneZitatPraefixe(source, praefixe);
      // 4T-001547: Vorspann für Konstrukte, deren Bedeutung außerhalb ihrer
      // Fence steht; leer für alle übrigen, damit deren Render-Ergebnis
      // unverändert bleibt.
      let docPrefix = '';
      let treffer = [];
      let tocQuelle = null;
      let definitionen = null;
      if (name === 'Table') {
        // 4T-002048: Das Widget endet vor den Anker-Zeilen am Tabellenende; sie
        // stehen darunter mit dem Anker-Zeichen statt als Tabellenzeile.
        // 4T-003249: und vor der Schluss-Marke eines Containers.
        source = tabellenText(state, node.from, node.to).text;
        bis = dokStelle(node.from, praefixe, source, source.length);
        // 4T-003251: Verweise, Fußnoten und Abkürzungen des Dokuments, die eine
        // Zelle benutzt; sie gehören in den Schlüssel.
        definitionen = definitionenFuerBlock(state, source, node.from);
        cacheKey = `table:${mermaidHash(source)}${zitatSchluessel}${definitionenSchluessel(definitionen)}`;
        // 4T-002342: Die Tabelle klappt nie auf, die Treffer der Suche in ihrem
        // Bereich zeichnet deshalb das Widget selbst (live-table-treffer.js).
        treffer = trefferImBlock(state, node.from, bis, praefixe);
        tabellen.push({ von: node.from, bis });
      } else {
        // FencedCode: Info-String extrahieren (Sprache oder perspective-table).
        let lang = '';
        let inner = node.node.firstChild;
        while (inner) {
          if (inner.name === 'CodeInfo') {
            // 4T-003249: Für jedes Konstrukt zählt allein das erste Wort, wie in
            // der Zaun-Regel der Anzeige (markdown.js); ein Zusatz dahinter
            // ändert nichts an der Art des Blocks.
            lang = state.doc.sliceString(inner.from, inner.to).trim().split(/\s+/)[0];
            break;
          }
          inner = inner.nextSibling;
        }
        // 4T-000293: bei deaktivierter Mermaid-Erweiterung faellt der Block
        // auf das generische MarkdownBlockWidget durch (Code-Block).
        if (lang === 'mermaid' && isExtensionActive('mermaid')) {
          // 4T-000089: eigene Widget-Klasse mit Async-Render und Theme-Cache.
          // Mermaid bekommt NUR den CodeText-Inhalt (ohne ```-Marker und
          // Info-String), sonst meldet es "Syntax error in text". Im
          // Render-Pane extrahiert markdown-it das automatisch; hier
          // muessen wir es aus dem Block-Text ohne Präfixe holen.
          let mermaidSource = zaunInhalt(source);
          // 4T-002838 (Epic 3E-000447): ohne private Kommentare, mit den
          // eigenen %%-Zeilen des Diagramms; seit 4T-003046 (Story 4S-000127, AK10) in jedem
          // Arbeitsmodus.
          mermaidSource = stripBlockComments(mermaidSource, { mermaid: true });
          if (!mermaidSource) return;
          const theme = currentMermaidTheme();
          ranges.push(
            Decoration.replace({
              widget: new MermaidBlockWidget(mermaidSource, theme),
            }).range(node.from, node.to),
          );
          return;
        }
        // 4T-002021: Das Diagramm braucht seine Tabelle, die erst nach dem
        // ganzen Durchlauf feststeht (sie kann auch hinter ihm stehen).
        if (lang === 'perspective-chart' && isExtensionActive('perspective-chart')) {
          const body = zaunInhalt(source);
          diagramme.push({
            from: node.from,
            to: node.to,
            source,
            name: chartTableName(body),
            // 4T-002023: das andere Dokument, dessen Stand in den Schlüssel geht.
            file: chartOtherTarget(body),
          });
          return;
        }
        if (lang === 'perspective-records') {
          // 4T-001547 (Epic 3E-000251): Der einzige Block, dessen Bedeutung
          // AUSSERHALB seiner Fence steht — die Spalten stehen in der
          // Definition im Frontmatter derselben Datei (E3.2). Er bekommt den
          // Frontmatter-Block als Vorspann mit, sonst zeigte der
          // Änderungs-Modus eine Folge unbenannter Werte, während die
          // Lese-Ansicht eine Tabelle zeigt.
          //
          // Gelesen wird nur bis zum Ende des Frontmatters und nicht das ganze
          // Dokument: Genau diese Dateien werden groß, und der Aufbau der
          // Dekorationen läuft bei jeder Änderung.
          docPrefix =
            frontmatterEndLine > 0
              ? state.doc.sliceString(0, state.doc.line(frontmatterEndLine).to) + '\n'
              : '';
          // Die Definition gehört in den Cache-Schlüssel: Ohne sie zeigte ein
          // Widget nach einer Spalten-Umbenennung weiter die alten Köpfe.
          // Dasselbe Muster wie der Stichtag bei den Ereignissen.
          cacheKey = `perspective-records:${mermaidHash(docPrefix)}:${mermaidHash(source)}`;
        } else if (lang === TOC_FENCE && isExtensionActive(TOC_EXTENSION_ID)) {
          // 4T-002558 (Epic 3E-000390, V5): Das Verzeichnis braucht alle
          // Überschriften des Dokuments; sie reisen als Zusatz-Kontext mit und
          // stehen im Schlüssel, damit das Widget bei jeder Änderung einer
          // Überschrift neu rendert und sonst nicht. Der Kopf-Block reist wie
          // beim Datensatz-Block mit, weil er die Nummerierung des Dokuments trägt.
          tocKontext ??= tocWidgetKontext(state, mermaidHash);
          tocQuelle = tocKontext.quelle;
          docPrefix =
            frontmatterEndLine > 0
              ? state.doc.sliceString(0, state.doc.line(frontmatterEndLine).to) + '\n'
              : '';
          cacheKey = `toc:${tocKontext.schluessel}:${mermaidHash(docPrefix)}:${mermaidHash(source)}`;
        } else if (lang === 'perspective-table') {
          // 4T-001952: Der Schlüssel schaltet den Klick-Weg frei, und jeder
          // Block, der als Tabelle erscheint, soll ihn haben.
          cacheKey = `perspective-table:${mermaidHash(source)}`;
        } else if (lang === 'perspective-events') {
          // 4T-000512 (Epic 3E-000092): Stichtag im Cache-Key — die Differenz-
          // Spalte rechnet gegen "heute"; ohne Datums-Anteil zeigte ein
          // ueber Mitternacht gecachtes Widget veraltete Tages-Zaehler.
          // 4T-003294: ebenso der Stand der Schalter «Bisheriges Verhalten».
          const legacy = eventsLegacySignatur(eventsLegacyStand());
          cacheKey = `perspective-events:${localTodayIso()}:${legacy}:${mermaidHash(source)}`;
        } else {
          cacheKey = `fence:${lang}:${mermaidHash(source)}`;
        }
      }
      if (name !== 'Table') cacheKey += zitatSchluessel;
      ranges.push(
        Decoration.replace({
          widget: new MarkdownBlockWidget(
            source,
            basePath,
            cacheKey,
            docPrefix,
            '',
            bis - node.from,
            treffer,
            tocQuelle,
            definitionen,
          ),
        }).range(node.from, bis),
      );
    },
  });
  if (diagramme.length > 0) {
    const namen = diagramme.map((d) => d.name).filter(Boolean);
    const vorspaenne = diagrammVorspaenne(state, zaeune, namen);
    // 4T-002022: Die Sprache gehört zur Darstellung — Hinweis, Auslass-Zeile
    // und Vorlese-Beschreibung sind übersetzt, und ein gleicher Schlüssel
    // behielte nach einem Sprachwechsel das alte Widget.
    const darstellung = `${chartColorKey()}|${getLanguage()}`;
    for (const d of diagramme) {
      const vorspann = d.name ? vorspaenne.get(d.name) : '';
      // 4T-002023: Meldet die Anwendung eine Änderung des anderen Dokuments,
      // ändert sich allein der Schlüssel dieses Widgets; der Neu-Aufbau des
      // Editors baut dann nur es neu, und es liest den neuen Stand.
      const stand = d.file ? zielStand(basePath, d.file) : '';
      const key = chartWidgetKey(mermaidHash, darstellung, vorspann, d.source, stand);
      ranges.push(
        Decoration.replace({
          widget: new MarkdownBlockWidget(d.source, basePath, key, '', vorspann),
        }).range(d.from, d.to),
      );
    }
  }
  return {
    deco: Decoration.set(ranges, true),
    spans,
    sig: blockWidgetSignature(state, spans),
    tabellen,
    trefferSig: tabellenTrefferSignatur(state, tabellen),
    // 4T-001325 (Epic 3E-000236): der Pfad, mit dem dieser Stand gebaut wurde.
    // Das Field vergleicht ihn im update gegen den aktuellen Facet-Wert.
    basePath,
  };
}

export const liveBlockWidgetsField = StateField.define({
  create(state) {
    try {
      return buildBlockWidgetValue(state);
    } catch (err) {
      console.error('[Live] buildBlockWidgetValue (create) crashed:', err);
      return {
        deco: Decoration.none,
        spans: [],
        sig: '',
        basePath: '',
        tabellen: [],
        trefferSig: '',
      };
    }
  },
  update(value, tr) {
    // R1-14 (4T-000186): expliziter Rebuild-Trigger (Theme-/Sprachwechsel).
    // Der liveRebuildEffect erreichte zuvor nur das Inline-ViewPlugin;
    // Mermaid-BLOCK-Widgets behielten beim Theme-Wechsel die alte Palette,
    // bis die naechste Eingabe den Field-Rebuild ausloeste.
    for (const e of tr.effects) {
      if (e.is(liveRebuildEffect)) {
        try {
          return buildBlockWidgetValue(tr.state);
        } catch (err) {
          console.error('[Live] buildBlockWidgetValue (rebuild) crashed:', err);
          return value;
        }
      }
    }
    // 4T-001325 (Epic 3E-000236): Wechselt der Dateipfad, werden die Block-Widgets
    // neu gebaut. Sie tragen ihn im Konstruktor und loesen daraus Bild-Pfade,
    // Journal-Perioden, Abfrage-Ziele und Metadaten auf. Der Sparfilter unten
    // sieht eine reine Pfad-Transaktion NICHT (kein Doc-, kein Baum-, kein
    // Selektions-Wechsel) und liesse die Widgets des vorherigen Reiters stehen.
    // Genau so zeigte der Journal-Navigations-Block in 1.122.0 das Datum eines
    // fremden Eintrags: vollstaendig stimmig und vollstaendig falsch. Die
    // Pruefung steht bewusst VOR dem Sparfilter und kostet einen Wertvergleich.
    if (tr.state.facet(liveBasePathFacet) !== value.basePath) {
      try {
        return buildBlockWidgetValue(tr.state);
      } catch (err) {
        console.error('[Live] buildBlockWidgetValue (basePath) crashed:', err);
        return value;
      }
    }
    // R1-02 (4T-000174): auch beim asynchronen Lezer-Nachlauf rebuilden
    // (Tree-Identitaetsvergleich, Muster vom foldStructureField) — sonst
    // fehlen Block-Widgets in spaeten Teilen grosser Dateien.
    if (!tr.docChanged && syntaxTree(tr.state) === syntaxTree(tr.startState)) {
      // 4T-002342 (Epic 3E-000365): Setzt oder loescht die Suche ihre Treffer,
      // wird neu gebaut, sobald sich die Treffer in einer Tabelle aendern —
      // auch der aktuelle. Sonst blieben Zellen mit veralteter Hervorhebung
      // stehen, oder der neue Treffer erschiene nicht.
      const trefferNeu =
        sucheGeaendert(tr) &&
        tabellenTrefferSignatur(tr.state, value.tabellen) !== value.trefferSig;
      if (!trefferNeu) {
        if (!tr.selection) return value;
        // R1-05 (4T-000180): reine Selektionsaenderung — Rebuild nur, wenn
        // sich die blockrelevante Aktiv-Zeilen-Menge tatsaechlich aendert
        // (Cursor betritt oder verlaesst einen Kandidaten-Block; inkl.
        // Initial-Cursor-Flanke des Frontmatter-Widgets, 4T-000283).
        const sig = blockWidgetSignature(tr.state, value.spans);
        if (sig === value.sig) return value;
      }
    }
    try {
      return buildBlockWidgetValue(tr.state);
    } catch (err) {
      console.error('[Live] buildBlockWidgetValue (update) crashed:', err);
      return value;
    }
  },
  provide: (f) => EditorView.decorations.from(f, (value) => value.deco),
});
