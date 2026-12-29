// @vitest-environment jsdom
// Ein Klick auf einen Eintrag des Inhaltsverzeichnisses in der Live-Ansicht
// springt zur Überschrift. Die Zeile kommt aus der Überschriften-Liste des
// Editor-Baums, die Reihenfolge der Einträge aus der Darstellung. Diese Datei
// misst den Klick an Dokumenten, in denen beide Zerleger verschieden lesen.
//
// Gemessen wird der echte Weg: Verzeichnis aus dem Zusatz-Kontext des Widgets,
// echter Klick-Empfänger, echter Editor. Maßstab ist die gerenderte Ansicht:
// die Zeile der Überschrift mit demselben Anker.
import { describe, it, expect, afterEach } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import { Table as LezerTable } from '@lezer/markdown';
import { baumVollstaendig } from './syntax-baum-helfer.js';
import * as markdownModul from '../../../src/shared/markdown/markdown.js';
import { ueberschriftenAnker } from '../../../src/shared/markdown/plugins/toc.js';

const { renderMarkdown, md } = markdownModul;
// Brücke wie in src/main/preload.js.
window.api.ueberschriftenAnker = (text) => ueberschriftenAnker(md, text);

const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { tocWidgetKontext } = await import('../../../src/renderer/modules/live/live-toc.js');
const { bindTocKlicks } = await import('../../../src/renderer/modules/live/live-interaction.js');

const ZAUN = '```toc\n```';
let view = null;

afterEach(() => {
  if (view) view.destroy();
  view = null;
  paneEditors.length = 0;
  document.body.innerHTML = '';
});

function oeffne(doc) {
  view = new EditorView({
    state: EditorState.create({ doc, extensions: [markdown({ extensions: [LezerTable] })] }),
    parent: document.body,
  });
  baumVollstaendig(view);
  paneEditors[0] = view;
}

// Das Verzeichnis, wie es das Widget der Live-Ansicht zeichnet.
function liveVerzeichnis() {
  const { quelle } = tocWidgetKontext(view.state, (x) => x);
  const kasten = document.createElement('div');
  kasten.innerHTML = renderMarkdown(`${ZAUN}\n`, 'de', { tocQuelle: quelle });
  // Neben dem Inhalt, weil der Editor fremde Knoten darin beim Zeichnen entfernt.
  view.dom.appendChild(kasten);
  bindTocKlicks(kasten);
  return kasten;
}

// Klickt jeden Eintrag an und nennt Text und Zeile der Schreibmarke danach.
function spruengeLive(doc) {
  oeffne(doc);
  return [...liveVerzeichnis().querySelectorAll('.toc-block a[href]')].map((link) => {
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    const zeile = view.state.doc.lineAt(view.state.selection.main.head).number;
    return `${link.textContent} → Zeile ${zeile}`;
  });
}

// Dieselbe Liste aus der gerenderten Ansicht des ganzen Dokuments.
function spruengeGerendert(doc) {
  const wurzel = document.createElement('div');
  wurzel.innerHTML = renderMarkdown(doc, 'de');
  return [...wurzel.querySelectorAll('.toc-block a[href]')].map((link) => {
    const ziel = wurzel.querySelector(`[id="${link.getAttribute('href').slice(1)}"]`);
    const marke = ziel.closest('[data-source-line]');
    return `${link.textContent} → Zeile ${marke.dataset.sourceLine}`;
  });
}

const FOLGE = ['## Zweites', '', 'Text', '', '## Drittes', '', 'Text', '', '## Viertes', ''];

describe('Inhaltsverzeichnis der Live-Ansicht: Sprungziel je Eintrag', () => {
  it('Überschrift mit Unterstreichung in einem Zitat davor', () => {
    const doc = [ZAUN, '', '> Erstes', '> ---', '', 'Text', '', ...FOLGE].join('\n');
    expect(spruengeLive(doc)).toEqual(spruengeGerendert(doc));
  });

  it('Überschrift direkt nach einer Zeile mit HTML', () => {
    const doc = [ZAUN, '', '<div>', '# Erstes', '', 'Text', '', ...FOLGE].join('\n');
    expect(spruengeLive(doc)).toEqual(spruengeGerendert(doc));
  });

  it('Gegenprobe: gewöhnliche Überschrift an derselben Stelle', () => {
    const doc = [ZAUN, '', '# Erstes', '', 'Text', '', ...FOLGE].join('\n');
    const live = spruengeLive(doc);
    expect(live).toHaveLength(4);
    expect(live).toEqual(spruengeGerendert(doc));
  });

  // 4T-003247: weitere Stellen, an denen beide Zerleger verschieden lesen. Die
  // Zahl der Einträge steht dabei, damit zwei leere Listen nicht als gleich gelten.
  it.each([
    ['Unterstreichung in einem Zitat im Zitat', ['> > Erstes', '> > ---'], 4],
    ['zweizeiliger Titel mit Unterstreichung im Zitat', ['> Erstes', '> weiter', '> ==='], 4],
    ['Unterstreichung in einem Listenpunkt', ['- Erstes', '  ---'], 4],
    ['Unterstreichung in einem tiefen Listenpunkt', ['1. a', '   - Erstes', '     ---'], 4],
    ['HTML-Zeile mit Strichen darunter', ['<div>', '---'], 4],
    ['HTML im Zitat, darunter eine Raute', ['> <div>', '> # Erstes'], 4],
    ['Kommentar-Block mit Leerzeile und Überschrift', ['<!--', '', '# Erstes', '', '-->'], 4],
    ['zwei Überschriften in einem HTML-Block', ['<div>', '# Erstes', '# Zweites'], 5],
    ['HTML-Block mit vier Zeichen eingerückter Raute', ['<div>', '    # Erstes'], 3],
    ['eingerücktes HTML mit vier Zeichen eingerückter Raute', ['  <div>', '    # Erstes'], 3],
    ['gleichnamige Überschriften, eine im Zitat', ['> Zweites', '> ---', '', '# Zweites'], 5],
    ['eigene Kennung hinter einem Zitat', ['> Erstes', '> ---', '', '# Kennung {#eigen}'], 5],
  ])('%s', (_name, davor, anzahl) => {
    const doc = [ZAUN, '', ...davor, '', 'Text', '', ...FOLGE].join('\n');
    const live = spruengeLive(doc);
    expect(live).toHaveLength(anzahl);
    expect(live).toEqual(spruengeGerendert(doc));
  });

  it('portabler Export: rohes HTML bleibt HTML, darin steht keine Überschrift', () => {
    const doc = [
      '<!-- perspective-portable -->',
      '',
      ZAUN,
      '',
      '<div>',
      '# Erstes',
      '',
      'Text',
      '',
      ...FOLGE,
    ].join('\n');
    expect(spruengeLive(doc).map((s) => s.split(' → ')[0])).toEqual([
      'Zweites',
      'Drittes',
      'Viertes',
    ]);
  });

  it('doppelte eigene Kennung: der Platz des Eintrags führt zur Überschrift', () => {
    oeffne(['# Eins {#k}', '', 'Text', '', '## Zwei {#k}', ''].join('\n'));
    const kasten = document.createElement('div');
    kasten.innerHTML =
      '<nav class="toc-block"><a href="#k" data-toc-index="0">Eins</a>' +
      '<a href="#k" data-toc-index="1">Zwei</a></nav>';
    view.dom.appendChild(kasten);
    bindTocKlicks(kasten);
    kasten
      .querySelectorAll('a')[1]
      .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(5);
  });

  it('Zeilen im Kopf-Block und in einem privaten Kommentar zählen nicht', () => {
    const marke = '%'.repeat(2);
    const kopf = ['---', '# Drittes', 'titel: x', '---', ''];
    const kommentar = [marke, '', '## Drittes', '', marke, ''];
    const doc = [...kopf, ZAUN, '', ...kommentar, ...FOLGE].join('\n');
    const live = spruengeLive(doc);
    expect(live).toHaveLength(3);
    expect(live).toEqual(spruengeGerendert(doc));
  });

  it('nach einer Einfügung oberhalb führt der Klick an die neue Stelle', () => {
    const doc = [ZAUN, '', ...FOLGE].join('\n');
    oeffne(doc);
    const link = [...liveVerzeichnis().querySelectorAll('.toc-block a[href]')].at(-1);
    view.dispatch({ changes: { from: 0, insert: 'Neu\n\nNoch eine Zeile\n\n' } });
    baumVollstaendig(view);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(view.state.doc.lineAt(view.state.selection.main.head).text).toBe('## Viertes');
  });

  it('Gegenprobe: Überschrift mit Raute in einem Zitat', () => {
    const doc = [ZAUN, '', '> # Erstes', '', 'Text', '', ...FOLGE].join('\n');
    expect(spruengeLive(doc)).toEqual(spruengeGerendert(doc));
  });
});
