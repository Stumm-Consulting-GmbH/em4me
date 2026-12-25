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
//
// 4T-003194 (Epic 3E-000493): Liegt die aktive Überschrift in einem
// zugeklappten Kapitel, ist das nächste sichtbare übergeordnete hervorgehoben
// (Story 4S-000411, AK7). Nach dem Wechsel in ein anderes Dokument und zurück
// ist der Text wieder so gefaltet wie zuvor (Story 4S-000426, AK4); geprüft an
// einer echten Editor-Ansicht über den Abgleich beim Reiter-Wechsel. Schließen,
// erneutes Öffnen und die Ränder stehen in `faltungen-je-dokument.test.js`.
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import './api-stub.js';
import { baumVollstaendig } from './syntax-baum-helfer.js';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { codeFolding, ensureSyntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';

// Die Spalte 0 bekommt die Liste des Inhaltsverzeichnisses, bevor das
// Element-Verzeichnis der Spalte zum ersten Mal gebaut wird.
const liste = document.createElement('ul');
liste.className = 'outline-tree';
document.querySelector('.pane-group[data-pane="0"]').appendChild(liste);
// Die Vorschau zieht nach jedem Text-Tausch nach; ihr Inhalt ist hier ohne Belang.
window.api.renderMarkdown = () => '';
const vorschau = document.createElement('div');
vorschau.className = 'pane-rendered';
vorschau.innerHTML = '<div class="markdown-body"></div>';
liste.after(vorschau);

const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const {
  createEditorState,
  foldHeadingRegion,
  isHeadingRegionFolded,
  paneEditors,
  syncEditorForPane,
} = await import('../../../src/renderer/modules/editor/editor.js');
const { foldStructureField } = await import('../../../src/renderer/modules/editor/folding.js');
const {
  applyOutlineActiveHighlight,
  bindOutlineEvents,
  refreshAllOutlineFoldIndicators,
  renderOutline,
} = await import('../../../src/renderer/modules/panels/panel-outline.js');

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
  state.outline.activeLineByPane[0] = 0;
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

describe('Inhaltsverzeichnis: Hervorhebung bei zugeklapptem Kapitel (4T-003194)', () => {
  const aktiv = () =>
    eintraege()
      .filter((e) => e.classList.contains('is-active'))
      .map((e) => Number(e.dataset.line));

  function zeigeMitAktiver(ansicht, zeile) {
    editor();
    oeffne(reiter(ansicht));
    state.outline.activeLineByPane[0] = zeile;
    renderOutline(0);
  }

  for (const ansicht of ['rendered', 'source', 'split', 'live']) {
    it(`hebt in «${ansicht}» sofort das zugeklappte Kapitel hervor und danach wieder die Überschrift`, () => {
      zeigeMitAktiver(ansicht, ZEILE.p77);
      expect(aktiv()).toEqual([ZEILE.p77]);
      klickeDreieck(ZEILE.jetzt);
      expect(aktiv()).toEqual([ZEILE.jetzt]);
      klickeDreieck(ZEILE.jetzt);
      expect(aktiv()).toEqual([ZEILE.p77]);
    });
  }

  it('geht bei zwei zugeklappten Ebenen bis zum sichtbaren Kapitel und Ebene für Ebene zurück', () => {
    zeigeMitAktiver('rendered', ZEILE.p781);
    klickeDreieck(ZEILE.p78);
    expect(aktiv()).toEqual([ZEILE.p78]);
    klickeDreieck(ZEILE.jetzt);
    expect(aktiv()).toEqual([ZEILE.jetzt]);
    klickeDreieck(ZEILE.jetzt);
    expect(aktiv()).toEqual([ZEILE.p78]);
    klickeDreieck(ZEILE.p78);
    expect(aktiv()).toEqual([ZEILE.p781]);
  });

  it('folgt der aktiven Überschrift beim Auffrischen der Dreiecke und beim Neuzeichnen', () => {
    zeigeMitAktiver('rendered', ZEILE.p77);
    klickeDreieck(ZEILE.jetzt);
    state.outline.activeLineByPane[0] = ZEILE.p781;
    refreshAllOutlineFoldIndicators(0);
    expect(aktiv()).toEqual([ZEILE.jetzt]);
    renderOutline(0);
    expect(aktiv()).toEqual([ZEILE.jetzt]);
    state.outline.activeLineByPane[0] = ZEILE.erledigt;
    refreshAllOutlineFoldIndicators(0);
    expect(aktiv()).toEqual([ZEILE.erledigt]);
  });

  it('rollt die Liste nicht erneut, solange dasselbe Kapitel hervorgehoben bleibt', () => {
    // Das Kapitel liegt außerhalb des sichtbaren Ausschnitts der Liste.
    const rumpf = document.createElement('div');
    rumpf.className = 'sidebar-section-body';
    liste.replaceWith(rumpf);
    rumpf.appendChild(liste);
    rumpf.getBoundingClientRect = () => ({ top: 0, bottom: 10 });
    const rechteck = HTMLElement.prototype.getBoundingClientRect;
    const rollen = HTMLElement.prototype.scrollIntoView;
    const gerollt = [];
    try {
      zeigeMitAktiver('rendered', ZEILE.p77);
      HTMLElement.prototype.getBoundingClientRect = () => ({ top: 50, bottom: 60 });
      HTMLElement.prototype.scrollIntoView = function merke() {
        gerollt.push(Number(this.dataset.line));
      };
      // Der Klick selbst rollt nicht, obwohl die Hervorhebung wandert.
      klickeDreieck(ZEILE.jetzt);
      for (const zeile of [ZEILE.p78, ZEILE.p781, ZEILE.p79]) {
        state.outline.activeLineByPane[0] = zeile;
        applyOutlineActiveHighlight(0);
      }
      expect(gerollt).toEqual([]);
      state.outline.activeLineByPane[0] = ZEILE.spaeter;
      applyOutlineActiveHighlight(0);
      expect(gerollt).toEqual([ZEILE.spaeter]);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = rechteck;
      HTMLElement.prototype.scrollIntoView = rollen;
      rumpf.replaceWith(liste);
    }
  });
});

describe('Faltung im Text beim Wechsel des Dokuments (4T-003194)', () => {
  const ANDERER_TEXT = ['# Zweite', '', '## Jetzt', '', 'Text.', '', '## Ende', '', 'Text.'].join(
    '\n',
  );

  function echterEditor() {
    const sicht = new EditorView({ state: createEditorState(), parent: document.body });
    paneEditors[0] = sicht;
    return sicht;
  }

  function dokument(name, content, viewMode = 'source') {
    return {
      path: `C:/notizen/${name}.md`,
      content,
      originalContent: content,
      viewMode,
      editMode: true,
    };
  }

  // Der Abgleich einer Spalte, danach ihr Text zu Ende zerlegt und die Liste
  // gezeichnet (Stabilitätsregel 38). Im Programm holt die Gliederung das in
  // Zeitscheiben nach; ohne Warten fehlten unter Last die Einträge der Liste. Das
  // Wiederherstellen der Faltungen geschieht im Abgleich, also vor dem Warten.
  function gleicheAb() {
    syncEditorForPane(0);
    baumVollstaendig(paneEditors[0]);
    renderOutline(0);
  }

  function zeige(index) {
    state.panes[0].activeIndex = index;
    gleicheAb();
  }

  for (const ansicht of ['source', 'split', 'live']) {
    it(`stellt in «${ansicht}» nach hin und zurück die Faltung in Text und Liste wieder her`, () => {
      const sicht = echterEditor();
      oeffne(dokument('Wechsel-A', TEXT, ansicht), dokument('Wechsel-B', ANDERER_TEXT, ansicht));
      zeige(0);
      klickeDreieck(ZEILE.jetzt);
      expect(isHeadingRegionFolded(sicht, ZEILE.jetzt)).toBe(true);
      zeige(1);
      expect(isHeadingRegionFolded(sicht, 3)).toBe(false);
      zeige(0);
      expect(sichtbar()).toEqual([ZEILE.anstehend, ZEILE.jetzt, ZEILE.spaeter, ZEILE.erledigt]);
      expect(isHeadingRegionFolded(sicht, ZEILE.jetzt)).toBe(true);
      klickeDreieck(ZEILE.jetzt);
      expect(sichtbar()).toEqual(ALLE);
      expect(isHeadingRegionFolded(sicht, ZEILE.jetzt)).toBe(false);
      // Auch das Aufklappen bleibt über einen Wechsel bestehen.
      zeige(1);
      zeige(0);
      expect(isHeadingRegionFolded(sicht, ZEILE.jetzt)).toBe(false);
    });
  }

  it('überträgt die Faltung nicht auf ein zweites Dokument mit gleichem Text', () => {
    const sicht = echterEditor();
    oeffne(dokument('Gleich-A', TEXT), dokument('Gleich-B', TEXT));
    zeige(0);
    klickeDreieck(ZEILE.jetzt);
    zeige(1);
    expect(sichtbar()).toEqual(ALLE);
    expect(isHeadingRegionFolded(sicht, ZEILE.jetzt)).toBe(false);
    klickeDreieck(ZEILE.p78);
    zeige(0);
    expect(isHeadingRegionFolded(sicht, ZEILE.jetzt)).toBe(true);
    expect(isHeadingRegionFolded(sicht, ZEILE.p78)).toBe(false);
  });

  it('zeigt nach einer Änderung von außen in Text und Liste denselben Zustand', () => {
    const sicht = echterEditor();
    const erstes = dokument('Aussen-A', TEXT);
    oeffne(erstes, dokument('Aussen-B', ANDERER_TEXT));
    zeige(0);
    klickeDreieck(ZEILE.jetzt);
    klickeDreieck(ZEILE.spaeter);
    zeige(1);
    // «Jetzt» rückt zwei Zeilen nach unten, «Später» heißt jetzt anders.
    erstes.content = `Vorspann.\n\n${TEXT}`.replace('## Später', '## Demnächst');
    zeige(0);
    expect(isHeadingRegionFolded(sicht, ZEILE.jetzt + 2)).toBe(true);
    expect(dreieck(ZEILE.jetzt + 2).textContent).toBe('›');
    expect(isHeadingRegionFolded(sicht, ZEILE.spaeter + 2)).toBe(false);
    expect(dreieck(ZEILE.spaeter + 2).textContent).toBe('⌄');
  });

  it('behält die Faltung, wenn das gezeigte Dokument von außen neu geladen wird', () => {
    const sicht = echterEditor();
    const erstes = dokument('Neuladen-A', TEXT);
    oeffne(erstes);
    zeige(0);
    klickeDreieck(ZEILE.jetzt);
    erstes.content = `Vorspann.\n\n${TEXT}`;
    gleicheAb();
    expect(dreieck(ZEILE.jetzt + 2).textContent).toBe('›');
    expect(isHeadingRegionFolded(sicht, ZEILE.jetzt + 2)).toBe(true);
  });
});
