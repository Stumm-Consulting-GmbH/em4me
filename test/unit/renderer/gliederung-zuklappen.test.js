// @vitest-environment jsdom
// 4T-002959 (Epic 3E-000462): Das Dreieck vor einem Eintrag des
// Inhaltsverzeichnisses klappt die Unterkapitel in der Liste zu und wieder auf,
// in jeder Ansicht (Story 4S-000411, AK3). In «Bearbeiten», «Geteilt» und
// «Live» faltet derselbe Klick zugleich den Text im Quelltext (AK4); in der
// Lese-Ansicht faltet er ihn nicht.
//
// **Anlass.** Befund des Auftraggebers vom 2026-11-27: Ein Klick auf das
// Dreieck vor «Jetzt» in `Anstehend.md` drehte nur das Dreieck, die Punkte
// darunter blieben stehen. Die Liste war seit ihrer Einführung flach; das
// Dreieck faltete allein den verborgenen Quelltext.
//
// **Was geprüft wird.** Zuklappen und Aufklappen je Ansicht, kein Falten des
// Quelltexts in der Lese-Ansicht, Falten über die Spur am Rand des Editors
// lässt die Liste unberührt, Lage der Dreiecke je Ansicht, unveränderter
// Einzug nach dem Klick (Beobachtung 2 des Befunds ist am Code nicht erklärt;
// der Fall sichert nur ab, dass die Spalte des Dreiecks an jedem Eintrag steht
// und ein Klick den Einzug nicht ändert, er stellt sie nicht nach), verschachteltes
// Zuklappen und der Zustand je Reiter.
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { codeFolding, ensureSyntaxTree } from '@codemirror/language';

// Die Spalte 0 bekommt die Liste des Inhaltsverzeichnisses, bevor das
// Element-Verzeichnis der Spalte zum ersten Mal gebaut wird.
const liste = document.createElement('ul');
liste.className = 'outline-tree';
document.querySelector('.pane-group[data-pane="0"]').appendChild(liste);

const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors, foldHeadingRegion, isHeadingRegionFolded } =
  await import('../../../src/renderer/modules/editor/editor.js');
const { foldStructureField } = await import('../../../src/renderer/modules/editor/folding.js');
const { renderOutline, bindOutlineEvents } =
  await import('../../../src/renderer/modules/panels/panel-outline.js');

// Aufbau von `Anstehend.md`: oberste Überschrift, darunter «Jetzt» mit Punkten
// auf dritter Ebene, danach weitere Kapitel.
const TEXT = [
  '# Anstehend',
  '',
  '## Jetzt',
  '',
  '### 77. Erster Punkt',
  '',
  'Text 77.',
  '',
  '### 78. Zweiter Punkt',
  '',
  'Text 78.',
  '',
  '#### 78.1 Unterpunkt',
  '',
  'Text 78.1.',
  '',
  '### 79. Dritter Punkt',
  '',
  'Text 79.',
  '',
  '## Später',
  '',
  'Text später.',
  '',
  '## Erledigt',
  '',
  'Text erledigt.',
  '',
].join('\n');

const ZEILE = {
  anstehend: 1,
  jetzt: 3,
  p77: 5,
  p78: 9,
  p781: 13,
  p79: 17,
  spaeter: 21,
  erledigt: 25,
};

function editor(text = TEXT) {
  const sicht = {
    state: EditorState.create({
      doc: text,
      extensions: [markdown(), codeFolding(), foldStructureField],
    }),
    dispatch(spec) {
      sicht.state = sicht.state.update(spec).state;
    },
  };
  ensureSyntaxTree(sicht.state, sicht.state.doc.length, 5000);
  // Ein leerer Schritt nach der Zerlegung baut die Falt-Struktur am fertigen Baum.
  sicht.dispatch({});
  paneEditors[0] = sicht;
  return sicht;
}

function reiter(viewMode) {
  return { path: 'C:/notizen/Anstehend.md', content: TEXT, viewMode };
}

function oeffne(...tabs) {
  state.panes[0] = { tabs, activeIndex: 0 };
}

const eintraege = () => [...liste.querySelectorAll('.outline-entry')];
const eintrag = (zeile) => liste.querySelector(`.outline-entry[data-line="${zeile}"]`);
const sichtbar = () =>
  eintraege()
    .filter((e) => !e.hidden)
    .map((e) => Number(e.dataset.line));
const dreieck = (zeile) => eintrag(zeile).querySelector('.outline-fold[data-action="fold"]');

function klickeDreieck(zeile) {
  dreieck(zeile).dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

const ALLE = Object.values(ZEILE);

beforeAll(() => {
  bindOutlineEvents(0);
});

beforeEach(() => {
  paneEditors.length = 0;
  state.outline.visibleByPane[0] = true;
});

describe('Inhaltsverzeichnis: Dreieck klappt die Liste zu (4T-002959)', () => {
  it('klappt in der Lese-Ansicht die Unterkapitel von «Jetzt» zu und wieder auf', () => {
    editor();
    oeffne(reiter('rendered'));
    renderOutline(0);
    expect(sichtbar()).toEqual(ALLE);
    klickeDreieck(ZEILE.jetzt);
    expect(sichtbar()).toEqual([ZEILE.anstehend, ZEILE.jetzt, ZEILE.spaeter, ZEILE.erledigt]);
    expect(dreieck(ZEILE.jetzt).textContent).toBe('›');
    klickeDreieck(ZEILE.jetzt);
    expect(sichtbar()).toEqual(ALLE);
    expect(dreieck(ZEILE.jetzt).textContent).toBe('⌄');
  });

  it('faltet in der Lese-Ansicht den Quelltext nicht', () => {
    const sicht = editor();
    oeffne(reiter('rendered'));
    renderOutline(0);
    klickeDreieck(ZEILE.jetzt);
    expect(isHeadingRegionFolded(sicht, ZEILE.jetzt)).toBe(false);
  });

  for (const ansicht of ['source', 'split', 'live']) {
    it(`klappt in der Ansicht «${ansicht}» die Liste zu und faltet zugleich den Quelltext`, () => {
      const sicht = editor();
      oeffne(reiter(ansicht));
      renderOutline(0);
      klickeDreieck(ZEILE.jetzt);
      expect(sichtbar()).toEqual([ZEILE.anstehend, ZEILE.jetzt, ZEILE.spaeter, ZEILE.erledigt]);
      expect(isHeadingRegionFolded(sicht, ZEILE.jetzt)).toBe(true);
      klickeDreieck(ZEILE.jetzt);
      expect(sichtbar()).toEqual(ALLE);
      expect(isHeadingRegionFolded(sicht, ZEILE.jetzt)).toBe(false);
    });
  }

  it('lässt die Liste unberührt, wenn im Editor über die Spur gefaltet wird', () => {
    const sicht = editor();
    oeffne(reiter('source'));
    renderOutline(0);
    foldHeadingRegion(sicht, ZEILE.jetzt);
    renderOutline(0);
    expect(sichtbar()).toEqual(ALLE);
    expect(dreieck(ZEILE.jetzt).textContent).toBe('⌄');
  });

  it('zeigt das Dreieck in der Lese-Ansicht nur an Einträgen mit Unterkapiteln', () => {
    editor();
    oeffne(reiter('rendered'));
    renderOutline(0);
    const mitDreieck = ALLE.filter((z) => dreieck(z));
    expect(mitDreieck).toEqual([ZEILE.anstehend, ZEILE.jetzt, ZEILE.p78]);
  });

  it('zeigt das Dreieck in den Bearbeitungs-Ansichten an jedem Eintrag', () => {
    editor();
    oeffne(reiter('source'));
    renderOutline(0);
    expect(ALLE.filter((z) => dreieck(z))).toEqual(ALLE);
  });

  it('lässt den Einzug jedes Eintrags nach dem Klick unverändert', () => {
    editor();
    oeffne(reiter('rendered'));
    renderOutline(0);
    const vorher = eintraege().map((e) => [e.dataset.line, e.style.paddingLeft]);
    const leer = eintraege().map((e) => e.firstElementChild.className);
    klickeDreieck(ZEILE.jetzt);
    klickeDreieck(ZEILE.jetzt);
    expect(eintraege().map((e) => [e.dataset.line, e.style.paddingLeft])).toEqual(vorher);
    // Wo kein Dreieck steht, hält ein Platzhalter gleicher Breite die Spalte.
    expect(eintraege().map((e) => e.firstElementChild.className)).toEqual(leer);
    expect(eintraege().every((e) => e.firstElementChild.classList.contains('outline-fold'))).toBe(
      true,
    );
  });

  it('hält ein zugeklapptes Unterkapitel zu, wenn das übergeordnete wieder aufgeht', () => {
    editor();
    oeffne(reiter('rendered'));
    renderOutline(0);
    klickeDreieck(ZEILE.p78);
    expect(sichtbar()).not.toContain(ZEILE.p781);
    klickeDreieck(ZEILE.jetzt);
    klickeDreieck(ZEILE.jetzt);
    expect(sichtbar()).toEqual(ALLE.filter((z) => z !== ZEILE.p781));
  });

  it('behält den Zustand beim Neuzeichnen und je Reiter', () => {
    editor();
    const erster = reiter('rendered');
    const zweiter = { ...reiter('rendered'), path: 'C:/notizen/Zweite.md' };
    oeffne(erster, zweiter);
    renderOutline(0);
    klickeDreieck(ZEILE.jetzt);
    renderOutline(0);
    expect(sichtbar()).not.toContain(ZEILE.p77);
    state.panes[0].activeIndex = 1;
    renderOutline(0);
    expect(sichtbar()).toEqual(ALLE);
    state.panes[0].activeIndex = 0;
    renderOutline(0);
    expect(sichtbar()).not.toContain(ZEILE.p77);
  });
});
