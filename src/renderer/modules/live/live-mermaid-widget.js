// Mermaid-Render-Queue sowie die beiden Block-Widgets mit eigenem Render-Weg:
// Mermaid-Diagramm (asynchron, eigene Bibliothek) und Frontmatter-Block.
// 4T-000982 (Epic 3E-000196): aus live-widgets.js herausgelöst. Der Queue-Zustand
// bleibt modul-privat und ist ausschließlich über enqueueMermaidRun erreichbar;
// ein beschreibbares Export-Binding über Modul-Grenzen gibt es damit nicht.
'use strict';

import { EditorView, WidgetType } from '@codemirror/view';

import { t, applyTranslations } from '../../i18n.js';
import { api } from '../app/api.js';
// 4T-002404: Die Dateikopf-Zeile hat ein eigenes Modul (Größen-Budget von
// render-mermaid.js); das Widget ruft sie ohne Pfad, also ohne Markierung.
import { applyFrontmatterLine } from '../frontmatter-line.js';
import { istBildOhneMasse } from '../../../shared/mermaid-fence.js';
import { loadMermaid, mermaidHash, zeichneInMessFlaeche } from '../render-mermaid.js';
import { liveBlockCacheGet, liveBlockCacheSet } from './live-shared.js';
// 4T-001722 (Epic 3E-000303): Höhen-Meldung an den Editor für Widgets, die
// ihre Höhe nach dem Einhängen selbst ändern.
import { beobachteWidgetHoehe, loeseWidgetHoehenBeobachtung } from './live-widget-hoehe.js';

// 4T-000089 (Epic 3E-000014): Mermaid-Block-Widget. Unterscheidet sich von
// MarkdownBlockWidget durch:
// 1) Eigene Bibliothek (loadMermaid + mermaid.run aus dem Renderer, NICHT
//    api.renderMarkdown), weil Mermaid nicht in der preload-Pipeline laeuft.
// 2) Async-Render — toDOM gibt synchron einen Platzhalter zurueck und
//    ersetzt nach Mermaid-Fertigstellung den Container-Inhalt.
// 3) Theme im Cache-Key, damit Light-/Dark-Renders parallel cached sind
//    (Schluessel-Format mermaid:<theme>:<hash>).
// 4) Cancellation-Flag (_destroyed) verhindert DOM-Tausch nach Widget-
//    Destroy (z.B. Tab-Schliessen waehrend laufendem Render).
// 5) Render-Queue serialisiert Mermaid-Aufrufe — Mermaid v11 hat
//    globalen Counter-State, parallele mermaid.run-Aufrufe verwirren
//    den Render (beobachtet: Diagramme vermischten sich oder lieferten
//    "Syntax error" trotz korrekter Quelle).
// 6) KEIN body-weiter DOM-Cleanup in destroy() — das wuerde laufende
//    Renders anderer Widgets killen. Den Cleanup macht die Mess-Flaeche
//    nach jedem Lauf (zeichneInMessFlaeche).

// Render-Queue: pro Widget einen Promise, der nach dem Vorgaenger
// startet. So sind gleichzeitige Mermaid-Aufrufe ausgeschlossen.
// 4T-000982: modul-privat statt exportiert; Zugriff nur über enqueueMermaidRun.
let mermaidRenderQueue = Promise.resolve();

// R1-03/R2-04 (4T-000174): ALLE mermaid.run-Pfade (Live-Widgets, Render-Pane,
// Theme-Re-Render) laufen ueber dieselbe Queue. Mermaid v11 haelt globalen
// Counter-State; parallele Laeufe vermischten Diagramme, warfen Phantom-
// Syntax-Fehler und konnten defekte SVGs in den Cache heben.
export function enqueueMermaidRun(fn) {
  const run = mermaidRenderQueue.then(fn, fn);
  // Queue-Kette selbst nie rejecten lassen, sonst blockiert ein Fehler
  // keine Folge-Renders, faerbt aber jede neue Verkettung rot.
  mermaidRenderQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

// 4T-003239: Breite der Mess-Fläche in Pixeln. Gantt-Diagramme richten ihre
// Zeichnung nach der Breite ihrer Umgebung; mit der Breite des Zielblocks wird
// ihre Schrift in einer schmalen Spalte nicht verkleinert. Ohne Ziel oder bei
// ausgeblendeter Ansicht gilt ein fester Wert.
const MESS_BREITE_OHNE_ZIEL = 1200;
export function messBreite(ziel) {
  if (!ziel || !ziel.clientWidth) return MESS_BREITE_OHNE_ZIEL;
  const stil = getComputedStyle(ziel);
  const rand = (parseFloat(stil.paddingLeft) || 0) + (parseFloat(stil.paddingRight) || 0);
  return ziel.clientWidth > rand ? ziel.clientWidth - rand : MESS_BREITE_OHNE_ZIEL;
}

export class MermaidBlockWidget extends WidgetType {
  constructor(source, theme) {
    super();
    this.source = source;
    this.theme = theme || 'default';
    this._destroyed = false;
  }
  eq(other) {
    return (
      other instanceof MermaidBlockWidget &&
      other.source === this.source &&
      other.theme === this.theme
    );
  }
  toDOM() {
    const wrapper = document.createElement('div');
    wrapper.className = 'cm-live-mermaid';
    const cacheKey = `mermaid:${this.theme}:${mermaidHash(this.source)}`;
    const cached = liveBlockCacheGet(cacheKey);
    if (cached) {
      wrapper.appendChild(cached.cloneNode(true));
      return wrapper;
    }
    const placeholder = document.createElement('div');
    placeholder.className = 'cm-live-mermaid-loading';
    // R1-10 (4T-000185): lokalisiert (war hartkodiert deutsch).
    placeholder.textContent = t('live.mermaid.loading');
    wrapper.appendChild(placeholder);
    // Render-Queue: pro Widget hinten anhaengen, damit Mermaid serialisiert
    // laeuft (gemeinsamer Helper mit dem Render-Pane-Pfad, R1-03).
    enqueueMermaidRun(() => this._renderAsync(wrapper, placeholder, cacheKey));
    return wrapper;
  }
  async _renderAsync(wrapper, placeholder, cacheKey) {
    if (this._destroyed) return;
    let mermaid;
    try {
      mermaid = await loadMermaid();
    } catch (err) {
      if (this._destroyed) return;
      console.warn('MermaidBlockWidget loadMermaid-Fehler:', err);
      this._renderError(wrapper, placeholder, err);
      return;
    }
    if (this._destroyed) return;
    // 4T-003239: Gezeichnet wird in der Mess-Flaeche, nicht im Widget; die
    // Live-Ansicht kann beim Zeichnen schon ausgeblendet sein. Der Platzhalter
    // steht, bis das Bild fertig ist.
    // fehlerWerfen zwingt mermaid bei Syntax-Fehlern zum throw — sonst
    // zeichnet mermaid sein eigenes Bomb-SVG, und das landet faelschlich im
    // Cache statt der Meldung im Widget.
    let svg;
    try {
      const auftrag = { source: this.source, theme: this.theme, block: wrapper };
      const [svgHtml] = await zeichneInMessFlaeche(mermaid, [auftrag], { fehlerWerfen: true });
      const huelle = document.createElement('div');
      huelle.innerHTML = svgHtml;
      svg = huelle.querySelector('svg');
      // Theoretisch unerreichbar mit fehlerWerfen, aber als Sicherheitsnetz
      // behalten. R1-10 (4T-000185): lokalisiert.
      if (!svg) throw new Error(t('live.mermaid.noSvg'));
    } catch (err) {
      if (!this._destroyed) this._renderError(wrapper, placeholder, err);
      return;
    }
    if (this._destroyed) return;
    placeholder.replaceWith(svg);
    if (!istBildOhneMasse(svg.outerHTML)) liveBlockCacheSet(cacheKey, svg);
  }
  _renderError(wrapper, replaceTarget, err) {
    const box = document.createElement('div');
    box.className = 'cm-live-mermaid-error';
    const msg = document.createElement('div');
    msg.className = 'cm-live-mermaid-error-msg';
    msg.textContent = err && err.message ? err.message : String(err);
    const src = document.createElement('pre');
    src.className = 'cm-live-mermaid-error-source';
    src.textContent = this.source;
    box.appendChild(msg);
    box.appendChild(src);
    try {
      wrapper.replaceChild(box, replaceTarget);
    } catch (_) {
      // replaceTarget schon weg — Wrapper komplett leeren und Box anhaengen.
      wrapper.textContent = '';
      wrapper.appendChild(box);
    }
  }
  destroy() {
    this._destroyed = true;
    // KEIN body-weiter Cleanup hier — wuerde laufende Renders anderer
    // Widgets killen. zeichneInMessFlaeche raeumt nach jedem Lauf auf, das
    // reicht.
  }
  ignoreEvent() {
    return true;
  }
}

// 4T-000283 (Epic 3E-000050): Frontmatter-Block-Widget. Ersetzt die
// Frontmatter-Zeilen (Erkennung: detectFrontmatterLines, dieselbe Quelle
// wie die Zeilen-Dekoration) durch die zusammengeklappte Zeile aus
// 4T-000282, solange Cursor und Selektion ausserhalb liegen (blockIsActive-
// Muster der KaTeX-/Mermaid-Block-Widgets). Der Inhalt kommt aus
// api.renderMarkdown mit dem reinen Frontmatter-Quelltext — der Body ist
// leer, der Output ist exakt der Frontmatter-Block des Render-Pane
// (Paritaet aus einer Quelle, keine doppelte Markup-Erzeugung).
//
// Interaktion: Hover/Pin/Tastatur bindet applyFrontmatterLine wie im
// Render-Pane (Klick auf die Kopfzeile pinnt statt zu demaskieren).
// Klick ins aufgeklappte YAML demaskiert per eigenem Handler: Cursor auf
// das erste YAML-Zeichen setzen (posAtDOM plus Offset) statt CodeMirrors
// Klick-Mapping zu ueberlassen — das mappt ueber mehrzeiligen Replace-
// Widgets je nach Klick-Hoehe auf Position 0, die als unberuehrte
// Initial-Selektion gerade NICHT demaskiert (siehe buildBlockWidgetValue).
// eq() vergleicht Quelltext und Sprache (Sprachwechsel erneuert das
// lokalisierte Label via liveRebuildEffect-Rebuild).
// 4T-001310 (Epic 3E-000235): Leerraum-Textknoten auf oberster Ebene entfernen.
// Im Dokument-Fluss sind sie folgenlos; in einem Widget-Kasten bilden sie eine
// eigene Textzeile und schieben den Inhalt darunter auseinander.
function entferneLeerraumKnoten(container) {
  for (const knoten of [...container.childNodes]) {
    if (knoten.nodeType === Node.TEXT_NODE && !String(knoten.textContent || '').trim()) {
      knoten.remove();
    }
  }
}

export class FrontmatterBlockWidget extends WidgetType {
  constructor(source, lang) {
    super();
    this.source = source;
    this.lang = lang || '';
  }
  eq(other) {
    return (
      other instanceof FrontmatterBlockWidget &&
      other.source === this.source &&
      other.lang === this.lang
    );
  }
  toDOM() {
    const container = document.createElement('div');
    container.className = 'cm-live-frontmatter markdown-body';
    try {
      const html = api.renderMarkdown(this.source, '');
      if (html && html.includes('frontmatter-block')) {
        container.innerHTML = html;
        // 4T-001310 (Epic 3E-000235): Der gerenderte Ausschnitt endet mit einem
        // Zeilenumbruch. Als Textknoten im Widget erzeugt er eine leere
        // Textzeile und damit 24 px Leerraum unter der zusammengeklappten
        // Zeile (gemessen am 2026-08-30). Sichtbar wird er erst im Editor,
        // weil der Widget-Kasten dort eine eigene Zeile bildet.
        entferneLeerraumKnoten(container);
        applyFrontmatterLine(container);
        applyTranslations(container);
        // 4T-001722 (Epic 3E-000303): Dieser Zweig — und nur dieser — trägt die
        // aufklappbare Zeile, deren Höhe sich nach dem Einhängen per CSS ändert
        // (:hover und .is-pinned auf dem YAML-Kasten). Der Rückfall darunter ist
        // reiner Text mit fester Höhe und braucht keine Meldung.
        beobachteWidgetHoehe(container);
        container.addEventListener('mousedown', (e) => {
          // Kopfzeile behaelt die Pin-Interaktion; alles andere (das
          // aufgeklappte YAML) demaskiert zum editierbaren Quelltext.
          if (e.target && e.target.closest && e.target.closest('.frontmatter-header')) return;
          e.preventDefault();
          const editorEl = container.closest('.cm-editor');
          const view = editorEl ? EditorView.findFromDOM(editorEl) : null;
          if (!view) return;
          const base = view.posAtDOM(container);
          const yamlStart = this.source.indexOf('\n') + 1; // Zeile 2
          view.dispatch({
            selection: { anchor: base + (yamlStart > 0 ? yamlStart : 0) },
            scrollIntoView: true,
          });
          view.focus();
        });
        return container;
      }
    } catch (err) {
      console.warn('FrontmatterBlockWidget Render-Fehler:', err);
    }
    // Fallback (Pipeline-Schalter aus oder Render-Fehler): Quelltext.
    container.textContent = this.source;
    return container;
  }
  // 4T-001722 (Epic 3E-000303): Der Höhen-Beobachter hängt am DOM, nicht am
  // Widget (Begründung im Kopf von live-widget-hoehe.js). CodeMirror ruft
  // `destroy(dom)` genau dann, wenn das Tile samt seinem DOM fällt und nicht
  // wiederverwendet wird — das ist der Moment, in dem der Beobachter zu trennen
  // ist, und der einzige.
  destroy(dom) {
    loeseWidgetHoehenBeobachtung(dom);
  }
  ignoreEvent() {
    return true;
  }
}
