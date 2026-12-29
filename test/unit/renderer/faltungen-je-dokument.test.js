// @vitest-environment jsdom
// 4T-003194 (Epic 3E-000493): Was im Text gefaltet ist, gilt je Dokument und
// bleibt innerhalb der laufenden Sitzung erhalten (Story 4S-000426, AK4).
//
// Hier stehen die Ränder: die Schreibmarke im gefalteten Kapitel, Schließen und
// erneutes Öffnen, ein Reiter, der eine andere Datei bekommt, gefaltete Listen,
// der Wechsel der Spalte, ein entferntes, später wiederkehrendes Kapitel und
// eine umbenannte Überschrift (4T-003271).
// Der Wechsel des Reiters je Ansicht samt der Liste des Inhaltsverzeichnisses
// steht in `gliederung-zuklappen.test.js`.
//
// Die Liste des Inhaltsverzeichnisses behält ihre zugeklappten Kapitel ebenso
// je Dokument bis zum Ende des Programms, auch über das Schließen hinweg und in
// der Lese-Ansicht (Story 4S-000411, AK3 in der Fassung vom 2026-12-16).
//
// Geprüft wird am echten Editor über `syncEditorForPane`. Das Öffnen und
// Schließen ist über die Reiter der Spalte nachgestellt, also über das, was
// dieser Abgleich davon sieht; die gemerkte Lese-Stelle kommt wie im Programm
// über das Feld `stelleOffen` und `stelleOffeneHer`.
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import './api-stub.js';
import { baumVollstaendig } from './syntax-baum-helfer.js';
import { foldedRanges, foldEffect } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import {
  deleteCharBackward,
  deleteCharForward,
  insertNewlineAndIndent,
} from '@codemirror/commands';

// Die Vorschau zieht nach jedem Text-Tausch nach; ihr Inhalt ist hier ohne Belang.
window.api.renderMarkdown = () => '';
window.api.reportPanes = () => {};
for (const spalte of document.querySelectorAll('.pane-group')) {
  spalte.innerHTML =
    '<div class="tabbar"></div><div class="pane-source-editor"></div><div class="pane-rendered"><div class="markdown-body"></div></div><ul class="outline-tree"></ul>';
}

const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { foldHeadingRegion, isHeadingRegionFolded, paneEditors, syncEditorForPane } =
  await import('../../../src/renderer/modules/editor/editor.js');
const { bindOutlineEvents, renderOutline } =
  await import('../../../src/renderer/modules/panels/panel-outline.js');
const { zugeklappteEintraege } =
  await import('../../../src/renderer/modules/editor/faltungen-merken.js');
const { handleFileRenamed } = await import('../../../src/renderer/modules/views/file-actions.js');
const { loeseReiterVonDatei, stelleHer, stelleOffeneHer, verdrahteLesePosition } =
  await import('../../../src/renderer/modules/views/lese-position.js');

const TEXT = [
  '# Titel',
  '',
  '## Kapitel A',
  '',
  '### Abschnitt A1',
  '',
  'Text in A1.',
  '',
  '## Kapitel B',
  '',
  '- Punkt',
  '  - Unterpunkt',
  '',
  'Text in B.',
].join('\n');
const ANDERER_TEXT = ['# Zweite', '', '## Kapitel A', '', 'Anderer Text.'].join('\n');
const KAPITEL_A = 3;
const ABSCHNITT_A1 = 5;
const LISTEN_PUNKT = 11;
const IM_ABSCHNITT = { zeile: 7, spalte: 2 };

let nummer = 0;
// Eigener Pfad je Dokument, weil der Stand je Pfad für die Sitzung gilt.
const neuerPfad = () => `C:/notizen/Dokument-${(nummer += 1)}.md`;

const reiter = (path, content, viewMode = 'source') => ({
  path,
  content,
  originalContent: content,
  viewMode,
  editMode: true,
});

// Der Abgleich einer Spalte, danach ihr Text zu Ende zerlegt und die Liste
// gezeichnet (Stabilitätsregel 38). Im Programm holt die Gliederung das in
// Zeitscheiben nach; ohne Warten fehlten unter Last die Einträge der Liste. Das
// Wiederherstellen der Faltungen geschieht im Abgleich, also vor dem Warten.
function gleicheAb(paneIdx) {
  syncEditorForPane(paneIdx);
  if (!paneEditors[paneIdx]) return;
  baumVollstaendig(paneEditors[paneIdx]);
  if (state.outline.visibleByPane[paneIdx]) renderOutline(paneIdx);
}

// Zeigt in der Spalte genau diese Reiter; ohne Reiter ist sie leer.
function zeige(paneIdx, tabs, activeIndex = 0, abgleich = gleicheAb) {
  state.panes[paneIdx].tabs = tabs;
  state.panes[paneIdx].activeIndex = tabs.length > 0 ? activeIndex : -1;
  abgleich(paneIdx);
}

const gefaltet = (zeile, paneIdx = 0) => isHeadingRegionFolded(paneEditors[paneIdx], zeile);
const falte = (zeile, paneIdx = 0) => foldHeadingRegion(paneEditors[paneIdx], zeile);
const markenZeile = () => {
  const { doc, selection } = paneEditors[0].state;
  return doc.lineAt(selection.main.head).number;
};
const anzahlFaltungen = (paneIdx = 0) => foldedRanges(paneEditors[paneIdx].state).size;
const naechsterTakt = () => new Promise((fertig) => requestAnimationFrame(fertig));

function klickeDreieck(zeile) {
  document
    .querySelector(
      `.pane-group[data-pane="0"] .outline-entry[data-line="${zeile}"] [data-action="fold"]`,
    )
    .click();
}

// Zugeklappt heißt: Das Dreieck zeigt es, und das Unterkapitel ist ausgeblendet.
function listeZu() {
  const eintrag = (zeile) =>
    document.querySelector(`.pane-group[data-pane="0"] .outline-entry[data-line="${zeile}"]`);
  const zu = eintrag(KAPITEL_A).firstElementChild.textContent === '›';
  expect(eintrag(ABSCHNITT_A1).hidden).toBe(zu);
  return zu;
}

bindOutlineEvents(0);
verdrahteLesePosition({
  spalten: () => state.panes,
  elemente: () => null,
  editor: (paneIdx) => paneEditors[paneIdx],
  kennungen: () => [],
  elementFuerZeile: () => null,
});
afterAll(() => verdrahteLesePosition(null));

beforeEach(() => {
  state.panes = [0, 1].map(() => ({ tabs: [], activeIndex: -1, groups: [], selection: [] }));
  state.activePaneIndex = 0;
  state.outline.visibleByPane[0] = true;
  state.outline.visibleByPane[1] = false;
  syncEditorForPane(0);
  syncEditorForPane(1);
});

describe('Faltung im Text: Wechsel des Dokuments', () => {
  it('lässt das Kapitel gefaltet, in dem die zurückkehrende Schreibmarke liegt', () => {
    const tabs = [reiter(neuerPfad(), TEXT), reiter(neuerPfad(), ANDERER_TEXT)];
    zeige(0, tabs, 0);
    falte(KAPITEL_A);
    zeige(0, tabs, 1);
    // Beim Verlassen vermerkt die Lese-Position die Marke am Reiter.
    tabs[0].schreibmarke = IM_ABSCHNITT;
    zeige(0, tabs, 0);
    expect(markenZeile()).toBe(IM_ABSCHNITT.zeile);
    expect(gefaltet(KAPITEL_A)).toBe(true);
  });

  it('erhält auch eine gefaltete Liste, die zu keiner Überschrift gehört', () => {
    const tabs = [reiter(neuerPfad(), TEXT), reiter(neuerPfad(), ANDERER_TEXT)];
    zeige(0, tabs, 0);
    const { doc } = paneEditors[0].state;
    const bereich = { from: doc.line(11).to, to: doc.line(12).to };
    paneEditors[0].dispatch({ effects: foldEffect.of(bereich) });
    zeige(0, tabs, 1);
    expect(anzahlFaltungen()).toBe(0);
    zeige(0, tabs, 0);
    const bereiche = [];
    foldedRanges(paneEditors[0].state).between(0, doc.length, (from, to) => {
      bereiche.push({ from, to });
    });
    expect(bereiche).toEqual([bereich]);
  });

  it('hält ein Dokument ohne Pfad und eines ohne Faltung auseinander', () => {
    const tabs = [reiter(null, TEXT), reiter(null, TEXT)];
    zeige(0, tabs, 0);
    falte(KAPITEL_A);
    zeige(0, tabs, 1);
    expect(anzahlFaltungen()).toBe(0);
    zeige(0, tabs, 0);
    expect(gefaltet(KAPITEL_A)).toBe(true);
  });

  it('nimmt die Faltung mit, wenn der Reiter die Spalte wechselt', () => {
    const erstes = reiter(neuerPfad(), TEXT);
    const zweites = reiter(neuerPfad(), TEXT);
    zeige(0, [zweites]);
    zeige(1, [erstes]);
    falte(KAPITEL_A, 1);
    // Wie beim Umlayouten: erst die linke Spalte, dann die rechte.
    zeige(0, [zweites, erstes], 1);
    zeige(1, []);
    expect(gefaltet(KAPITEL_A)).toBe(true);
    expect(anzahlFaltungen(1)).toBe(0);
    zeige(0, [zweites, erstes], 0);
    expect(anzahlFaltungen()).toBe(0);
  });

  it('faltet ein entferntes und später wiederkehrendes Kapitel in Text und Liste gleich', () => {
    const erstes = reiter(neuerPfad(), TEXT);
    zeige(0, [erstes]);
    klickeDreieck(KAPITEL_A);
    expect(gefaltet(KAPITEL_A)).toBe(true);
    erstes.content = TEXT.replace('## Kapitel A', '## Kapitel C');
    gleicheAb(0);
    expect(anzahlFaltungen()).toBe(0);
    erstes.content = `${TEXT}\nEnde.`;
    gleicheAb(0);
    expect(gefaltet(KAPITEL_A)).toBe(true);
    const dreieck = document.querySelector(`.outline-entry[data-line="${KAPITEL_A}"]`);
    expect(dreieck.firstElementChild.textContent).toBe('›');
  });

  // Wer schnell hin und her wechselt, verlässt ein Dokument, bevor es zu Ende
  // zerlegt ist. Aussagekräftig ist der Fall mit erschöpftem Zerlege-Budget.
  for (const [was, davor] of [
    ['unverändertem', ''],
    ['von außen geändertem', 'Vorspann.\n\n'],
  ]) {
    it(`übersteht schnelle Wechsel vor dem Ende der Zerlegung, bei ${was} Text`, () => {
      const erstes = reiter(neuerPfad(), TEXT);
      const tabs = [erstes, reiter(neuerPfad(), ANDERER_TEXT)];
      zeige(0, tabs, 0);
      klickeDreieck(KAPITEL_A);
      zeige(0, tabs, 1, syncEditorForPane);
      erstes.content = davor + TEXT;
      for (const index of [0, 1, 0, 1]) zeige(0, tabs, index, syncEditorForPane);
      zeige(0, tabs, 0);
      const zeile = KAPITEL_A + davor.split('\n').length - 1;
      expect(gefaltet(zeile)).toBe(true);
      const eintrag = document.querySelector(`.outline-entry[data-line="${zeile}"]`);
      expect(eintrag.firstElementChild.textContent).toBe('›');
    });
  }
});

describe('Faltung im Text: Schließen und erneutes Öffnen in derselben Sitzung', () => {
  it('bleibt erhalten, auch mit der gemerkten Schreibmarke im gefalteten Kapitel', () => {
    const pfad = neuerPfad();
    for (const [viewMode, zeileOben] of [
      ['source', 1],
      ['live', 1],
      ['split', 3],
    ]) {
      zeige(0, [reiter(pfad, TEXT, viewMode)]);
      if (!gefaltet(KAPITEL_A)) falte(KAPITEL_A);
      zeige(0, []);
      const neu = reiter(pfad, TEXT, viewMode);
      neu.stelleOffen = { zeileOben, schreibmarke: IM_ABSCHNITT };
      zeige(0, [neu]);
      expect(gefaltet(KAPITEL_A)).toBe(true);
      stelleOffeneHer(0);
      expect(markenZeile()).toBe(IM_ABSCHNITT.zeile);
      expect(gefaltet(KAPITEL_A)).toBe(true);
    }
  });

  it('bleibt offen, wenn vor dem Schließen wieder aufgeklappt wurde', () => {
    const pfad = neuerPfad();
    zeige(0, [reiter(pfad, TEXT)]);
    falte(KAPITEL_A);
    zeige(0, []);
    zeige(0, [reiter(pfad, TEXT)]);
    klickeDreieck(KAPITEL_A); // Liste zu, Text bleibt gefaltet
    klickeDreieck(KAPITEL_A); // beide auf
    zeige(0, []);
    zeige(0, [reiter(pfad, TEXT)]);
    expect(anzahlFaltungen()).toBe(0);
  });

  it('gilt auch, wenn mit dem letzten Reiter die zweite Spalte entfällt', () => {
    const pfad = neuerPfad();
    zeige(0, [reiter(neuerPfad(), ANDERER_TEXT)]);
    zeige(1, [reiter(pfad, TEXT)]);
    falte(KAPITEL_A, 1);
    state.panes.pop(); // collapseEmptyPanes: die Spalte wird nicht mehr abgeglichen
    gleicheAb(0);
    zeige(0, [reiter(pfad, TEXT)]);
    expect(gefaltet(KAPITEL_A)).toBe(true);
    // Der Editor der entfallenen Spalte zählt danach nicht mehr mit.
    klickeDreieck(KAPITEL_A);
    klickeDreieck(KAPITEL_A);
    expect(gefaltet(KAPITEL_A)).toBe(false);
    zeige(0, []);
    zeige(0, [reiter(pfad, TEXT)]);
    expect(gefaltet(KAPITEL_A)).toBe(false);
  });

  it('klappt auf, wenn «Zurück» oder «Vor» in das gefaltete Kapitel führt', async () => {
    zeige(0, [reiter(neuerPfad(), TEXT)]);
    falte(KAPITEL_A);
    stelleHer(0, { zeileOben: 5, schreibmarke: IM_ABSCHNITT });
    await naechsterTakt();
    expect(markenZeile()).toBe(IM_ABSCHNITT.zeile);
    expect(gefaltet(KAPITEL_A)).toBe(false);
  });
});

describe('Faltung im Text: Der Reiter bekommt eine andere Datei', () => {
  it('wirkt weder im Text noch in der Liste auf die neue Datei und bleibt der alten', () => {
    const alt = neuerPfad();
    const tab = reiter(alt, TEXT);
    zeige(0, [tab]);
    klickeDreieck(KAPITEL_A);
    expect(gefaltet(KAPITEL_A)).toBe(true);
    // Reihenfolge wie in tab-ersetzen.js: lösen, dann Pfad und Inhalt tauschen.
    loeseReiterVonDatei(0, tab);
    tab.path = neuerPfad();
    gleicheAb(0);
    expect(anzahlFaltungen()).toBe(0);
    const dreieck = document.querySelector(`.outline-entry[data-line="${KAPITEL_A}"]`);
    expect(dreieck.firstElementChild.textContent).toBe('⌄');
    zeige(0, [tab, reiter(alt, TEXT)], 1);
    expect(gefaltet(KAPITEL_A)).toBe(true);
  });
});

// 4T-003414 (Bündel 3E-000493): Eine Eingabe bei Schreibmarke im zugeklappten
// Kapitel klappt es zuerst auf und steht an der Schreibmarke. Der Weg über die
// Tastatur der Seite ist hier über den Eingabe-Behandler nachgestellt, mit der
// Stelle, die der Browser meldet: dem Ende des zugeklappten Bereichs.
describe('Faltung im Text: Eingabe bei Schreibmarke im zugeklappten Kapitel', () => {
  const vorbereitet = (zeile, spalte) => {
    zeige(0, [reiter(neuerPfad(), TEXT)], 0);
    const view = paneEditors[0];
    const pos = view.state.doc.line(zeile).from + spalte;
    view.dispatch({ selection: { anchor: pos } });
    falte(KAPITEL_A);
    expect(gefaltet(KAPITEL_A)).toBe(true);
    expect(view.state.selection.main.head).toBe(pos);
    return { view, pos };
  };
  // Wie die Seite meldet: Steht die Marke im zugeklappten Bereich, liegt die
  // Stelle am Bereichs-Ende, sonst an der Marke. Ohne Behandler fügt CodeMirror
  // dort ein und setzt die Marke dahinter, wenn sie an der Stelle stand.
  const tippe = (view, text) => {
    const head = view.state.selection.main.head;
    let stelle = head;
    foldedRanges(view.state).between(head, head, (from, to) => {
      if (from < head && to > head) stelle = to;
    });
    const standard = () =>
      view.state.update({
        changes: { from: stelle, insert: text },
        selection: stelle === head ? { anchor: head + text.length } : undefined,
        userEvent: 'input.type',
      });
    const handler = view.state.facet(EditorView.inputHandler);
    if (!handler.some((h) => h(view, stelle, stelle, text, standard))) view.dispatch(standard());
  };

  it('Tippen klappt auf und setzt den Text an die Schreibmarke, in der richtigen Reihenfolge', () => {
    const { view, pos } = vorbereitet(IM_ABSCHNITT.zeile, IM_ABSCHNITT.spalte);
    for (const zeichen of 'abc') tippe(view, zeichen);
    expect(view.state.sliceDoc(pos, pos + 3)).toBe('abc');
    expect(view.state.selection.main.head).toBe(pos + 3);
    expect(anzahlFaltungen()).toBe(0);
  });

  it('Eingabetaste, Rückschritt, Entf und Einfügen klappen auf und wirken an der Schreibmarke', () => {
    const faelle = [
      [
        'Eingabetaste',
        (v) => insertNewlineAndIndent(v),
        (t, p) => t.slice(0, p) + '\n' + t.slice(p),
      ],
      ['Rückschritt', (v) => deleteCharBackward(v), (t, p) => t.slice(0, p - 1) + t.slice(p)],
      ['Entf', (v) => deleteCharForward(v), (t, p) => t.slice(0, p) + t.slice(p + 1)],
      [
        'Einfügen',
        (v) => v.dispatch(v.state.replaceSelection('XY'), { userEvent: 'input.paste' }),
        (t, p) => t.slice(0, p) + 'XY' + t.slice(p),
      ],
    ];
    for (const [art, druecke, erwartet] of faelle) {
      const { view, pos } = vorbereitet(IM_ABSCHNITT.zeile, IM_ABSCHNITT.spalte);
      druecke(view);
      expect(view.state.doc.toString(), art).toBe(erwartet(TEXT, pos));
      expect(anzahlFaltungen(), art).toBe(0);
    }
  });

  it('lässt das Kapitel zu, wenn die Schreibmarke am Ende der Überschrift steht', () => {
    zeige(0, [reiter(neuerPfad(), TEXT)], 0);
    const view = paneEditors[0];
    const pos = view.state.doc.line(KAPITEL_A).to;
    view.dispatch({ selection: { anchor: pos } });
    falte(KAPITEL_A);
    tippe(view, 'x');
    expect(view.state.sliceDoc(pos, pos + 1)).toBe('x');
    baumVollstaendig(view); // `gefaltet` liest den Syntax-Baum (Stabilitätsregel 38)
    expect(gefaltet(KAPITEL_A)).toBe(true);
  });

  it('lässt das Kapitel zu, solange nichts eingegeben wird', () => {
    const { view } = vorbereitet(IM_ABSCHNITT.zeile, IM_ABSCHNITT.spalte);
    view.dispatch({ effects: [] });
    expect(gefaltet(KAPITEL_A)).toBe(true);
  });

  // Zweitblick Runde 1: Eine Änderung des Programms an anderer Stelle, etwa das
  // Setzen eines Aufgaben-Status, trägt die Kennung einer Eingabe, ist aber
  // keine Eingabe an der Schreibmarke.
  it('lässt das Kapitel zu, wenn das Programm an anderer Stelle Text ändert', () => {
    const { view, pos } = vorbereitet(IM_ABSCHNITT.zeile, IM_ABSCHNITT.spalte);
    view.dispatch({ changes: { from: 0, insert: 'Z' }, userEvent: 'input' });
    view.dispatch({ changes: { from: 0, to: 1 }, userEvent: 'delete' });
    baumVollstaendig(view);
    expect(gefaltet(KAPITEL_A)).toBe(true);
    expect(view.state.selection.main.head).toBe(pos);
  });

  // Abnahme von Fehler-Release 2: Der Mausklick auf die Marke am Rand gibt den
  // Fokus an den Rollbereich ab. jsdom tut das nicht von selbst, deshalb steht
  // es hier ausdrücklich.
  const klickeMarkeAmRand = (view, zeile) => {
    view.scrollDOM.focus();
    expect(document.activeElement).toBe(view.scrollDOM);
    view.dom.querySelector(`.cm-headingGutter [data-fold-line="${zeile}"]`).click();
  };

  it('gibt nach dem Klick auf die Marke am Rand den Fokus zurück, die Schreibmarke bleibt', () => {
    zeige(0, [{ ...reiter(neuerPfad(), TEXT), showFoldGutter: true }]);
    const view = paneEditors[0];
    const pos = view.state.doc.line(IM_ABSCHNITT.zeile).from + IM_ABSCHNITT.spalte;
    view.dispatch({ selection: { anchor: pos } });
    for (const [zeile, zu] of [
      [KAPITEL_A, 1], // Überschrift zu
      [KAPITEL_A, 0], // Überschrift auf
      [LISTEN_PUNKT, 1], // Block
    ]) {
      klickeMarkeAmRand(view, zeile);
      expect(anzahlFaltungen(), `Zeile ${zeile}`).toBe(zu);
      expect(document.activeElement, `Zeile ${zeile}`).toBe(view.contentDOM);
      expect(view.state.selection.main.head, `Zeile ${zeile}`).toBe(pos);
    }
  });

  it('lässt den Fokus im Lese-Zustand, wo er ist', () => {
    zeige(0, [{ ...reiter(neuerPfad(), TEXT), showFoldGutter: true, editMode: false }]);
    const view = paneEditors[0];
    klickeMarkeAmRand(view, KAPITEL_A);
    expect(gefaltet(KAPITEL_A)).toBe(true);
    expect(document.activeElement).toBe(view.scrollDOM);
  });
});

// 4T-003271 (Epic 3E-000500): Der Schlüssel eines Eintrags enthält den Text der
// Überschrift. Nach dem Umbenennen fand die Liste ihn nicht mehr und zeigte das
// Kapitel offen, während es im Text gefaltet blieb.
describe('Umbenannte Überschrift: Liste und Text zeigen denselben Zustand (4T-003271)', () => {
  const GLEICHNAMIG = [
    '# Titel',
    '',
    '## Kapitel A',
    '',
    '### Abschnitt',
    '',
    'Text eins.',
    '',
    '## Kapitel A',
    '',
    '### Abschnitt',
    '',
    'Text zwei.',
  ].join('\n');
  const ZWEITES_A = 9;

  const zeichne = () => {
    baumVollstaendig(paneEditors[0]);
    renderOutline(0);
  };

  // Eine Eingabe des Anwenders in der Zeile; `zeichnen` steht für den Neuaufbau
  // der Liste, der im Programm 200 ms nach der letzten Eingabe läuft.
  function tausche(zeile, alt, neu, zeichnen = true) {
    const { doc } = paneEditors[0].state;
    const { from, text } = doc.line(zeile);
    const ab = from + text.indexOf(alt);
    paneEditors[0].dispatch({
      changes: { from: ab, to: ab + alt.length, insert: neu },
      selection: { anchor: ab + neu.length },
      userEvent: neu ? 'input.type' : 'delete.backward',
    });
    if (zeichnen) zeichne();
  }

  const eintrag = (zeile) =>
    document.querySelector(`.pane-group[data-pane="0"] .outline-entry[data-line="${zeile}"]`);
  const titel = (zeile) => eintrag(zeile).querySelector('.outline-label').textContent;
  const inListeZu = (zeile) => eintrag(zeile).firstElementChild.textContent === '›';
  const zustand = (zeile) => ({ liste: inListeZu(zeile), text: gefaltet(zeile) });
  const ZU = { liste: true, text: true };
  const OFFEN = { liste: false, text: false };

  for (const ansicht of ['source', 'split', 'live']) {
    it(`bleibt in «${ansicht}» zugeklappt, und ein Klick klappt Liste und Text gemeinsam auf`, () => {
      zeige(0, [reiter(neuerPfad(), TEXT, ansicht)]);
      klickeDreieck(KAPITEL_A);
      tausche(KAPITEL_A, 'Kapitel A', 'Kapitel X');
      expect(titel(KAPITEL_A)).toBe('Kapitel X');
      expect(gefaltet(KAPITEL_A)).toBe(true);
      expect(listeZu()).toBe(true);
      klickeDreieck(KAPITEL_A);
      expect(listeZu()).toBe(false);
      expect(gefaltet(KAPITEL_A)).toBe(false);
    });
  }

  it('bleibt zugeklappt, wenn der Text am Ende Zeichen für Zeichen geändert wird', () => {
    zeige(0, [reiter(neuerPfad(), TEXT)]);
    klickeDreieck(KAPITEL_A);
    for (const [alt, neu] of [
      [' A', ' '],
      ['Kapitel ', 'Kapitel X'],
      ['Kapitel X', 'Kapitel XY'],
    ]) {
      tausche(KAPITEL_A, alt, neu);
      expect(zustand(KAPITEL_A)).toEqual(ZU);
    }
  });

  it('bleibt offen, wenn sie offen war', () => {
    zeige(0, [reiter(neuerPfad(), TEXT)]);
    tausche(KAPITEL_A, 'Kapitel A', 'Kapitel X');
    expect(zustand(KAPITEL_A)).toEqual(OFFEN);
  });

  it('übernimmt eine Faltung, die über die Spur am Rand entstanden ist', () => {
    zeige(0, [reiter(neuerPfad(), TEXT)]);
    falte(KAPITEL_A);
    expect(inListeZu(KAPITEL_A)).toBe(false);
    tausche(KAPITEL_A, 'Kapitel A', 'Kapitel X');
    expect(zustand(KAPITEL_A)).toEqual(ZU);
  });

  it('erbt nach dem Rückbenennen nicht den alten Zustand', () => {
    zeige(0, [reiter(neuerPfad(), TEXT)]);
    klickeDreieck(KAPITEL_A);
    tausche(KAPITEL_A, 'Kapitel A', 'Kapitel X');
    klickeDreieck(KAPITEL_A);
    tausche(KAPITEL_A, 'Kapitel X', 'Kapitel A');
    expect(zustand(KAPITEL_A)).toEqual(OFFEN);
  });

  it('bleibt zugeklappt, wenn die Zeile zwischendurch leer ist', () => {
    zeige(0, [reiter(neuerPfad(), TEXT)]);
    klickeDreieck(KAPITEL_A);
    tausche(KAPITEL_A, '## Kapitel A', '');
    const imText = foldedRanges(paneEditors[0].state).size === 1;
    tausche(KAPITEL_A, '', '## Kapitel X');
    expect(imText).toBe(true);
    expect(zustand(KAPITEL_A)).toEqual(ZU);
  });

  it('hält die zweite von zwei gleichnamigen zu, wenn die erste umbenannt wird', () => {
    zeige(0, [reiter(neuerPfad(), GLEICHNAMIG)]);
    klickeDreieck(ZWEITES_A);
    tausche(KAPITEL_A, 'Kapitel A', 'Kapitel X');
    expect(zustand(KAPITEL_A)).toEqual(OFFEN);
    expect(zustand(ZWEITES_A)).toEqual(ZU);
    klickeDreieck(ZWEITES_A);
    expect(zustand(ZWEITES_A)).toEqual(OFFEN);
  });

  it('überträgt die Faltung der ersten von zwei gleichnamigen nicht auf die zweite', () => {
    zeige(0, [reiter(neuerPfad(), GLEICHNAMIG)]);
    klickeDreieck(KAPITEL_A);
    tausche(KAPITEL_A, 'Kapitel A', 'Kapitel X');
    expect(zustand(KAPITEL_A)).toEqual(ZU);
    expect(zustand(ZWEITES_A)).toEqual(OFFEN);
    // Zurück zum gemeinsamen Namen: Jede behält ihren eigenen Zustand.
    tausche(KAPITEL_A, 'Kapitel X', 'Kapitel A');
    expect(zustand(KAPITEL_A)).toEqual(ZU);
    expect(zustand(ZWEITES_A)).toEqual(OFFEN);
  });

  it('zeigt die zweite von zwei gleichnamigen offen, wenn die zugeklappte erste gelöscht wird', () => {
    zeige(0, [reiter(neuerPfad(), GLEICHNAMIG)]);
    klickeDreieck(KAPITEL_A);
    const { doc } = paneEditors[0].state;
    paneEditors[0].dispatch({
      changes: { from: doc.line(KAPITEL_A).from, to: doc.line(ZWEITES_A).from },
      userEvent: 'delete.selection',
    });
    zeichne();
    expect(titel(KAPITEL_A)).toBe('Kapitel A');
    expect(zustand(KAPITEL_A)).toEqual(OFFEN);
  });

  it('behält in der Lese-Ansicht den Zustand der Liste, der Text ist dort nie gefaltet', () => {
    zeige(0, [reiter(neuerPfad(), TEXT, 'rendered')]);
    klickeDreieck(KAPITEL_A);
    tausche(KAPITEL_A, 'Kapitel A', 'Kapitel X');
    expect(zustand(KAPITEL_A)).toEqual({ liste: true, text: false });
  });

  it('bleibt zugeklappt, wenn vor dem Neuaufbau der Liste der Reiter wechselt', () => {
    const tabs = [reiter(neuerPfad(), TEXT), reiter(neuerPfad(), ANDERER_TEXT)];
    zeige(0, tabs, 0);
    klickeDreieck(KAPITEL_A);
    tausche(KAPITEL_A, 'Kapitel A', 'Kapitel X', false);
    zeige(0, tabs, 1);
    expect(zustand(KAPITEL_A)).toEqual(OFFEN);
    zeige(0, tabs, 0);
    expect(titel(KAPITEL_A)).toBe('Kapitel X');
    expect(zustand(KAPITEL_A)).toEqual(ZU);
  });

  it('bleibt zugeklappt, wenn das Inhaltsverzeichnis beim Umbenennen ausgeblendet ist', () => {
    zeige(0, [reiter(neuerPfad(), TEXT)]);
    klickeDreieck(KAPITEL_A);
    state.outline.visibleByPane[0] = false;
    tausche(KAPITEL_A, 'Kapitel A', 'Kapitel X', false);
    state.outline.visibleByPane[0] = true;
    zeichne();
    expect(zustand(KAPITEL_A)).toEqual(ZU);
  });

  it('lässt die Zustände anderer Kapitel stehen, auch wo Liste und Text sich unterscheiden', () => {
    zeige(0, [reiter(neuerPfad(), TEXT)]);
    falte(9); // «Kapitel B» über die Spur: nur der Text
    tausche(KAPITEL_A, 'Kapitel A', 'Kapitel X');
    expect(zustand(9)).toEqual({ liste: false, text: true });
  });
});

describe('Liste des Inhaltsverzeichnisses: Schließen und erneutes Öffnen in derselben Sitzung', () => {
  for (const ansicht of ['source', 'split', 'live']) {
    it(`zeigt das Kapitel in «${ansicht}» in Liste und Text wieder zugeklappt`, () => {
      const pfad = neuerPfad();
      zeige(0, [reiter(pfad, TEXT, ansicht)]);
      klickeDreieck(KAPITEL_A);
      zeige(0, []);
      zeige(0, [reiter(pfad, TEXT, ansicht)]);
      expect(listeZu()).toBe(true);
      expect(gefaltet(KAPITEL_A)).toBe(true);
    });
  }

  it('zeigt das Kapitel in der Lese-Ansicht nur in der Liste wieder zugeklappt', () => {
    const pfad = neuerPfad();
    zeige(0, [reiter(pfad, TEXT, 'rendered')]);
    klickeDreieck(KAPITEL_A);
    zeige(0, []);
    zeige(0, [reiter(pfad, TEXT, 'rendered')]);
    expect(listeZu()).toBe(true);
    expect(anzahlFaltungen()).toBe(0);
  });

  it('hält Liste und Text als zwei Zustände auseinander', () => {
    const pfad = neuerPfad();
    zeige(0, [reiter(pfad, TEXT)]);
    falte(KAPITEL_A); // über die Spur: nur der Text
    zeige(0, []);
    zeige(0, [reiter(pfad, TEXT)]);
    expect(gefaltet(KAPITEL_A)).toBe(true);
    expect(listeZu()).toBe(false);
  });

  it('ist wieder offen, wenn vor dem Schließen alles aufgeklappt wurde', () => {
    const pfad = neuerPfad();
    zeige(0, [reiter(pfad, TEXT)]);
    klickeDreieck(KAPITEL_A);
    zeige(0, []);
    zeige(0, [reiter(pfad, TEXT)]);
    expect(listeZu()).toBe(true);
    klickeDreieck(KAPITEL_A);
    zeige(0, []);
    zeige(0, [reiter(pfad, TEXT)]);
    expect(listeZu()).toBe(false);
    expect(anzahlFaltungen()).toBe(0);
  });

  it('behält ein Dokument ohne Pfad nur bis zum Schließen', () => {
    const ohnePfad = reiter(null, TEXT);
    zeige(0, [ohnePfad]);
    klickeDreieck(KAPITEL_A);
    zeige(0, [ohnePfad, reiter(neuerPfad(), TEXT)], 1);
    expect(listeZu()).toBe(false);
    zeige(0, [ohnePfad], 0);
    expect(listeZu()).toBe(true);
    zeige(0, []);
    zeige(0, [reiter(null, TEXT)]);
    expect(listeZu()).toBe(false);
    expect(anzahlFaltungen()).toBe(0);
  });

  it('bleibt unter dem alten Pfad, wenn der Reiter eine andere Datei bekommt', () => {
    const alt = neuerPfad();
    const tab = reiter(alt, TEXT, 'rendered');
    zeige(0, [tab]);
    klickeDreieck(KAPITEL_A);
    loeseReiterVonDatei(0, tab);
    tab.path = neuerPfad();
    gleicheAb(0);
    expect(listeZu()).toBe(false);
    zeige(0, [reiter(alt, TEXT, 'rendered')]);
    expect(listeZu()).toBe(true);
  });

  it('folgt dem neuen Namen, wenn die gezeigte Datei umbenannt wird', () => {
    const tab = reiter(neuerPfad(), TEXT);
    zeige(0, [tab]);
    klickeDreieck(KAPITEL_A);
    tab.path = neuerPfad(); // handleFileRenamed tauscht nur den Pfad
    const neu = tab.path;
    zeige(0, []);
    zeige(0, [reiter(neu, TEXT)]);
    expect(listeZu()).toBe(true);
    expect(gefaltet(KAPITEL_A)).toBe(true);
  });

  it('hinterlässt unter dem alten Namen nichts, wenn eine schon gemerkte Datei umbenannt wird', async () => {
    const alt = neuerPfad();
    const neu = neuerPfad();
    const tab = reiter(alt, TEXT);
    zeige(0, [tab]);
    klickeDreieck(KAPITEL_A);
    zeige(0, [tab, reiter(neuerPfad(), ANDERER_TEXT)], 1); // merkt unter dem alten Pfad
    await handleFileRenamed(alt, neu);
    zeige(0, []);
    zeige(0, [reiter(alt, TEXT)]);
    expect({ liste: listeZu(), text: gefaltet(KAPITEL_A) }).toEqual({ liste: false, text: false });
    zeige(0, [reiter(neu, TEXT)]);
    expect({ liste: listeZu(), text: gefaltet(KAPITEL_A) }).toEqual({ liste: true, text: true });
  });

  it('übernimmt unter dem neuen Namen nichts von einer früheren Datei dieses Namens', async () => {
    const alt = neuerPfad();
    const neu = neuerPfad();
    zeige(0, [reiter(neu, TEXT)]);
    klickeDreieck(KAPITEL_A);
    zeige(0, []); // merkt unter dem neuen Pfad; die Datei wird danach entfernt
    await handleFileRenamed(alt, neu); // «alt» war nie offen, zu ihm ist nichts gemerkt
    zeige(0, [reiter(neu, TEXT)]);
    expect({ liste: listeZu(), text: gefaltet(KAPITEL_A) }).toEqual({ liste: false, text: false });
  });

  it('führt zwei Spalten mit demselben Dokument getrennt; es gilt die zuletzt gezeigte', () => {
    const pfad = neuerPfad();
    const links = reiter(pfad, TEXT);
    const rechts = reiter(pfad, TEXT);
    zeige(0, [links]);
    zeige(1, [rechts]);
    klickeDreieck(KAPITEL_A);
    gleicheAb(1);
    expect(gefaltet(KAPITEL_A, 1)).toBe(false);
    // Links (zugeklappt) zuerst geschlossen, rechts (offen) danach.
    zeige(0, []);
    zeige(1, []);
    zeige(0, [reiter(pfad, TEXT)]);
    expect(listeZu()).toBe(false);
    expect(gefaltet(KAPITEL_A)).toBe(false);
    // Umgekehrt: rechts (offen) zuerst, links (zugeklappt) danach.
    zeige(1, [reiter(pfad, TEXT)]);
    klickeDreieck(KAPITEL_A);
    zeige(1, []);
    zeige(0, []);
    zeige(0, [reiter(pfad, TEXT)]);
    expect(listeZu()).toBe(true);
    expect(gefaltet(KAPITEL_A)).toBe(true);
  });

  it('übernimmt ein Zuklappen in der rechten Spalte nicht nachträglich in die linke', () => {
    const pfad = neuerPfad();
    const rechts = reiter(pfad, TEXT);
    zeige(0, [reiter(pfad, TEXT)]);
    zeige(1, [rechts]);
    const eintrag = document.querySelector(`.outline-entry[data-line="${KAPITEL_A}"]`);
    zugeklappteEintraege(rechts, true).add(eintrag.dataset.schluessel);
    gleicheAb(1);
    gleicheAb(0);
    expect(listeZu()).toBe(false);
  });

  // Steht zuletzt, weil danach zwei Fassungen der Module geladen sind.
  it('beginnt nach einem Neustart des Programms mit offenen Kapiteln', async () => {
    const pfad = neuerPfad();
    zeige(0, [reiter(pfad, TEXT)]);
    klickeDreieck(KAPITEL_A);
    zeige(0, []);
    zeige(0, [reiter(pfad, TEXT)]);
    expect(listeZu()).toBe(true);
    zeige(0, []);

    vi.resetModules();
    const { state: frisch } = await import('../../../src/renderer/modules/app/app-state.js');
    const editor = await import('../../../src/renderer/modules/editor/editor.js');
    const gliederung = await import('../../../src/renderer/modules/panels/panel-outline.js');
    expect(frisch).not.toBe(state);
    frisch.panes = [{ tabs: [reiter(pfad, TEXT)], activeIndex: 0, groups: [], selection: [] }];
    frisch.activePaneIndex = 0;
    frisch.outline.visibleByPane[0] = true;
    editor.syncEditorForPane(0);
    baumVollstaendig(editor.paneEditors[0]);
    gliederung.renderOutline(0);
    expect(listeZu()).toBe(false);
    expect(foldedRanges(editor.paneEditors[0].state).size).toBe(0);
  });
});
