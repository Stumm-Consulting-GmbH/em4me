// @vitest-environment jsdom
// 4T-003234 (Epic 3E-000499): In der Ansicht «Gerendert» klebt die Titelzeile am
// oberen Rand der Lese-Fläche, und ein Sprung legt die Überschrift unter sie.
// Das Inhaltsverzeichnis muss den angeklickten Eintrag hervorheben und nicht den
// davor.
//
// Die Abstände stammen aus der Messung im Container vom 2026-12-16: Titelzeile
// 43,3 Bildpunkte hoch, angesprungene Überschriften 43,7 bis 44,4 Bildpunkte
// unter dem Rand. jsdom rechnet kein Layout; die Lagen sind deshalb gesetzt. Was
// der Browser daraus macht, weist die Abnahme an der gebauten Programmdatei nach.
import { describe, it, expect, beforeEach } from 'vitest';
import { Text } from '@codemirror/state';
import './api-stub.js';
import { renderMarkdown } from '../../../src/shared/markdown/markdown.js';

// Das Grundgerüst des Stubs kennt die Lese-Fläche nicht; sie kommt dazu, bevor
// app-state.js seine Element-Verweise beim ersten getPaneEls baut.
for (const pane of document.querySelectorAll('.pane-group')) {
  pane.innerHTML = '<div class="pane-rendered"><div class="markdown-body"></div></div>';
}

const { state, getPaneEls } = await import('../../../src/renderer/modules/app/app-state.js');
const { computeActiveLineFromRender, computeOutlineActiveLine } =
  await import('../../../src/renderer/modules/panels/panel-outline.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');

const RAND = 100;
const TITELZEILE = 43.3;
const EINTRAEGE = [1, 5, 9, 13].map((fromLine) => ({ level: 1, fromLine }));

// Ein echter Text, weil die Gliederung ihn auf private Kommentare liest.
const DOKUMENT = Text.of(['A', 'B', 'C', 'D'].flatMap((t) => [`# ${t}`, '', 'Text', '']));

const lage =
  (top, height = 20) =>
  () => ({ top, height, bottom: top + height });
let flaeche;
let inhalt;

beforeEach(() => {
  const els = getPaneEls(0);
  flaeche = els.renderedEl;
  inhalt = els.renderedHtml;
  flaeche.querySelectorAll(':scope > .title-line').forEach((el) => el.remove());
  inhalt.replaceChildren();
  flaeche.getBoundingClientRect = lage(RAND, 600);
});

function titelzeile({ verborgen = false, hoehe = TITELZEILE } = {}) {
  const kopf = document.createElement('div');
  kopf.className = 'title-line';
  kopf.hidden = verborgen;
  kopf.getBoundingClientRect = lage(RAND, verborgen ? 0 : hoehe);
  flaeche.prepend(kopf);
}

// Überschriften mit ihrem Abstand zum oberen Rand der Lese-Fläche.
function ueberschriften(...abstaende) {
  for (const abstand of abstaende) {
    const el = document.createElement('h2');
    el.getBoundingClientRect = lage(RAND + abstand);
    inhalt.appendChild(el);
  }
}

const hervorgehoben = () => computeActiveLineFromRender(0, EINTRAEGE);

describe('4T-003234: Hervorhebung im Inhaltsverzeichnis bei sichtbarer Titelzeile', () => {
  it.each([43.7, 44.4])('angesprungene Überschrift %s unter dem Rand: ihr Eintrag', (abstand) => {
    titelzeile();
    ueberschriften(-300, -80, abstand, 260);
    expect(hervorgehoben()).toBe(9);
  });

  it('beim Rollen: Wechsel an der Unterkante der Titelzeile, nicht früher', () => {
    titelzeile();
    ueberschriften(-300, TITELZEILE + 30, 260, 500);
    expect(hervorgehoben()).toBe(1);
    inhalt.children[1].getBoundingClientRect = lage(RAND + TITELZEILE);
    expect(hervorgehoben()).toBe(5);
  });

  it('höhere Titelzeile mit Hinweis unter dem Titel: gleiche Regel', () => {
    titelzeile({ hoehe: 72 });
    ueberschriften(-300, 72.5, 260, 500);
    expect(hervorgehoben()).toBe(5);
  });

  it('Gegenprobe: verborgene Titelzeile behält die bisherige Grenze', () => {
    titelzeile({ verborgen: true });
    ueberschriften(-300, 7, 44, 260);
    expect(hervorgehoben()).toBe(5);
  });

  it('Gegenprobe: ohne Titelzeile behält die bisherige Grenze', () => {
    ueberschriften(-300, 7, 44, 260);
    expect(hervorgehoben()).toBe(5);
  });
});

describe('4T-003234: Überschriften, die nicht im Dokument stehen', () => {
  // `perspective-script` ohne die innere Hülle: eine Überschrift aus `pq.el('h2')`.
  it.each([
    'wiki-embed-md-body',
    'perspective-script-md',
    'perspective-script',
    'perspective-table',
  ])('%s zählt nicht mit', (klasse) => {
    ueberschriften(-300, -200, 260, 500);
    const huelle = document.createElement('div');
    huelle.className = klasse;
    const fremd = document.createElement('h2');
    fremd.getBoundingClientRect = lage(RAND - 250);
    huelle.appendChild(fremd);
    inhalt.insertBefore(huelle, inhalt.children[1]);
    expect(hervorgehoben()).toBe(5);
  });
});

// Die Tabelle an ihrer echten Ausgabe: Eine mehrzeilige Zelle läuft durch die
// Markdown-Ausgabe, der Quelltext-Baum der Gliederung führt sie als Code-Block.
describe('4T-003234: Überschrift in der Zelle einer Perspective Table', () => {
  it('zählt nicht mit', () => {
    const block = ['```perspective-table', '{|', '|-', '| Text', '', '## Fremd', '|}', '```'];
    inhalt.innerHTML = renderMarkdown(['# A', '', ...block, '', '# B', '', '# C'].join('\n'), '');
    const alle = [...inhalt.querySelectorAll('h1, h2')];
    expect(alle.map((h) => h.textContent)).toEqual(['A', 'Fremd', 'B', 'C']);
    [-300, -250, -200, 260].forEach((abstand, i) => {
      alle[i].getBoundingClientRect = lage(RAND + abstand);
    });
    expect(hervorgehoben()).toBe(5);
  });
});

describe('4T-003234: Gegenprobe außerhalb von «Gerendert»', () => {
  it.each(['edit', 'split', 'live'])('Ansicht %s: die Lage der Überschriften zählt nicht', (m) => {
    titelzeile();
    ueberschriften(-300, -200, -100, 44);
    state.panes[0] = {
      tabs: [{ viewMode: m, content: DOKUMENT.toString() }],
      activeIndex: 0,
    };
    // Schreibmarke in Zeile 6, also im Abschnitt ab Zeile 5; die Lage auf dem
    // Schirm spräche für den letzten Eintrag.
    paneEditors[0] = {
      state: {
        field: () => ({ headings: EINTRAEGE }),
        selection: { main: { head: DOKUMENT.line(6).from } },
        doc: DOKUMENT,
      },
    };
    computeOutlineActiveLine(0);
    expect(state.outline.activeLineByPane[0]).toBe(5);
  });
});
