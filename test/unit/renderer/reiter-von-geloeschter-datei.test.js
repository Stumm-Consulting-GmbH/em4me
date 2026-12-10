// 4T-003018 (Bündel 3E-000462): Ein Reiter, dessen Karteikarte eben gelöscht
// wurde und in dem nach der Rückfrage noch eingegeben wurde, bleibt als
// unbenanntes, ungespeichertes Dokument offen.
//
// Gemessen wird der Reiter danach: kein Pfad mehr (ein Speichern unter dem
// alten Pfad legte die gelöschte Karteikarte an der Datenbank vorbei neu an),
// eine Unbenannt-Nummer, der Inhalt unverändert, der Stand «ungespeichert» so,
// dass der nächste Editor-Abgleich ihn nicht auf «gespeichert» glättet, und
// die Beobachtung der gelöschten Datei nur dann beendet, wenn kein anderer
// Reiter sie noch zeigt.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const zustand = { panes: [], untitledCounter: 3 };
const aufrufe = [];

vi.mock('../../../src/renderer/i18n.js', () => ({ t: (key) => key }));

vi.mock('../../../src/renderer/modules/app/api.js', () => ({
  api: { unwatchFile: async (pfad) => aufrufe.push(`unwatch:${pfad}`) },
}));

vi.mock('../../../src/renderer/modules/app/app-state.js', () => ({
  get state() {
    return zustand;
  },
}));

vi.mock('../../../src/renderer/modules/editor/editor.js', () => ({
  clearIndexOverlayFor: async (pfad) => aufrufe.push(`overlay:${pfad}`),
  updateWindowTitle: () => aufrufe.push('titel'),
}));

vi.mock('../../../src/renderer/modules/tabs/tabs.js', () => ({
  activatePane: () => aufrufe.push('activatePane'),
  activateTab: () => aufrufe.push('activateTab'),
  bestaetigeAufgabeDesInhalts: async () => true,
  findTabAcrossPanes: (pfad) => {
    for (let p = 0; p < zustand.panes.length; p++) {
      const i = zustand.panes[p].tabs.findIndex((tab) => tab.path === pfad);
      if (i >= 0) return { paneIdx: p, tabIdx: i };
    }
    return null;
  },
}));

vi.mock('../../../src/renderer/modules/views/pane-render.js', () => ({
  applyAllLayouts: () => aufrufe.push('zeichnen'),
}));

vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  persistState: () => aufrufe.push('sitzung'),
  showStatusbarHint: () => {},
}));

vi.mock('../../../src/renderer/modules/views/lese-position.js', () => ({
  leseOffeneStelle: async () => null,
  loeseReiterVonDatei: (p) => aufrufe.push(`lese-position:${p}`),
}));

vi.mock('../../../src/renderer/modules/views/navigation-verlauf-bedienung.js', () => ({
  merkeErsetzenNachher: () => {},
  merkeErsetzenVorher: () => {},
  ohneVerlauf: (fn) => fn(),
}));

const { loeseReiterVonGeloeschterDatei } =
  await import('../../../src/renderer/modules/tabs/tab-ersetzen.js');

const KARTE = 'C:\\Bereich\\Authors\\Umberto Eco.md';

function reiter() {
  return {
    path: KARTE,
    content: 'neu und noch mehr',
    originalContent: 'alt',
    dirty: true,
    missing: true,
    untitledIndex: null,
    viewMode: 'split',
  };
}

beforeEach(() => {
  aufrufe.length = 0;
  zustand.untitledCounter = 3;
});

describe('Reiter einer gelöschten Karteikarte bleibt unbenannt offen (4T-003018)', () => {
  it('nimmt den Pfad, vergibt eine Unbenannt-Nummer und behält Inhalt und Ansicht', () => {
    const tab = reiter();
    zustand.panes = [{ tabs: [{ path: 'C:\\anders.md' }, tab] }];

    expect(loeseReiterVonGeloeschterDatei(tab)).toBe(true);

    expect(tab.path).toBeNull();
    expect(tab.untitledIndex).toBe(3);
    expect(zustand.untitledCounter).toBe(4);
    expect(tab.content).toBe('neu und noch mehr');
    expect(tab.viewMode).toBe('split');
    expect(tab.missing).toBe(false);
    expect(zustand.panes[0].tabs[1]).toBe(tab);
  });

  it('hält den Stand «ungespeichert» auch für einen späteren Editor-Abgleich', () => {
    const tab = reiter();
    zustand.panes = [{ tabs: [tab] }];

    loeseReiterVonGeloeschterDatei(tab);

    expect(tab.dirty).toBe(true);
    // Der Editor-Abgleich setzt dirty aus content !== originalContent.
    expect(tab.originalContent).toBe('');
    expect(tab.content !== tab.originalContent).toBe(true);
  });

  it('löst die Lese-Stelle in der richtigen Spalte und beendet die Beobachtung', () => {
    const tab = reiter();
    zustand.panes = [{ tabs: [] }, { tabs: [tab] }];

    loeseReiterVonGeloeschterDatei(tab);

    expect(aufrufe).toEqual([
      'lese-position:1',
      `unwatch:${KARTE}`,
      `overlay:${KARTE}`,
      'zeichnen',
      'titel',
      'sitzung',
    ]);
  });

  it('beobachtet weiter, solange ein anderer Reiter die Datei zeigt, und aktiviert nichts', () => {
    const tab = reiter();
    zustand.panes = [{ tabs: [tab] }, { tabs: [{ path: KARTE }] }];

    loeseReiterVonGeloeschterDatei(tab);

    expect(aufrufe).not.toContain(`unwatch:${KARTE}`);
    expect(aufrufe).not.toContain('activateTab');
    expect(aufrufe).not.toContain('activatePane');
  });

  it('lässt einen Reiter ohne Pfad oder außerhalb der Spalten unangetastet', () => {
    const ohnePfad = { ...reiter(), path: null };
    zustand.panes = [{ tabs: [ohnePfad] }];
    expect(loeseReiterVonGeloeschterDatei(ohnePfad)).toBe(false);
    expect(ohnePfad.untitledIndex).toBeNull();

    const fremd = reiter();
    expect(loeseReiterVonGeloeschterDatei(fremd)).toBe(false);
    expect(fremd.path).toBe(KARTE);
    expect(aufrufe).toEqual([]);
  });
});
