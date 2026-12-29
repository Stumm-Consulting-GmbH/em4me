// @vitest-environment jsdom
// «Zurück» nach dem Ersetzen eines Reiters, der beim Ersetzen nicht der
// gezeigte seiner Spalte ist: Der Anwender klickt im Journal auf den Pfeil und
// wechselt den Reiter, bevor die neue Datei gelesen ist. Geprüft werden
// `tab-ersetzen.js` und `navigation-verlauf-bedienung.js` im Zusammenspiel;
// Reiter-Verwaltung und Lese-Position sind Attrappen.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';

const zustand = { panes: [], activePaneIndex: 0, untitledCounter: 1 };
const hergestellt = [];
let lesen = null;
let verlaufModul = null;

const gezeigterReiter = (p) => zustand.panes[p].tabs[zustand.panes[p].activeIndex] || null;
// Reihenfolge der Verlaufs-Aufrufe wie in `activateTab` (tabs.js).
function aktiviere(p, i) {
  verlaufModul.merkeVerlassen();
  zustand.panes[p].activeIndex = i;
  zustand.activePaneIndex = p;
  verlaufModul.merkeAnkunft();
}

vi.mock('../../../src/renderer/i18n.js', () => ({ t: (key) => key }));
vi.mock('../../../src/renderer/modules/app/api.js', () => ({
  api: {
    readFile: (pfad) => lesen(pfad),
    unwatchFile: async () => {},
    pushRecent: () => {},
    basename: (p) => p,
  },
}));
vi.mock('../../../src/renderer/modules/app/app-state.js', () => ({
  get state() {
    return zustand;
  },
}));
vi.mock('../../../src/renderer/modules/editor/editor.js', () => ({
  clearIndexOverlayFor: async () => {},
  updateWindowTitle: () => {},
}));
vi.mock('../../../src/renderer/modules/tabs/reiter-suche.js', () => ({
  findTabAcrossPanes: () => null,
}));
vi.mock('../../../src/renderer/modules/tabs/tabs.js', () => ({
  activatePane: (p) => {
    zustand.activePaneIndex = p;
  },
  activateTab: (p, i) => aktiviere(p, i),
  weiseTextLueckeAb: () => false,
  bestaetigeAufgabeDesInhalts: async () => true,
}));
vi.mock('../../../src/renderer/modules/views/pane-render.js', () => ({
  applyAllLayouts: () => {},
}));
vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  persistState: () => {},
  showStatusbarHint: () => {},
}));
vi.mock('../../../src/renderer/modules/views/lese-position.js', () => ({
  leseOffeneStelle: async () => null,
  loeseReiterVonDatei: () => {},
  messeStelle: (p) => {
    const tab = gezeigterReiter(p);
    return tab ? { zeileOben: tab.zeile } : null;
  },
  stelleHer: (p, stelle) => {
    hergestellt.push({ pfad: gezeigterReiter(p).path, zeile: stelle ? stelle.zeileOben : null });
  },
}));

verlaufModul = await import('../../../src/renderer/modules/views/navigation-verlauf-bedienung.js');
const { ersetzeTabDurchDatei } = await import('../../../src/renderer/modules/tabs/tab-ersetzen.js');

const gelesen = (pfad) => ({ ok: true, path: pfad, content: 'neu' });

beforeEach(() => {
  hergestellt.length = 0;
  zustand.panes = [
    {
      tabs: [
        { path: '/journal-1.md', zeile: 1 },
        { path: '/notiz.md', zeile: 1 },
      ],
      activeIndex: 0,
    },
  ];
  zustand.activePaneIndex = 0;
  verlaufModul.leereNavigationsVerlauf();
  verlaufModul.verdrahteNavigationsVerlauf({
    spalten: () => zustand.panes,
    aktiveSpalte: () => zustand.activePaneIndex,
    aktiviereSpalte: (p) => {
      zustand.activePaneIndex = p;
    },
    aktiviereReiter: aktiviere,
    oeffne: async () => {},
    meldeMenue: () => {},
    hinweis: () => {},
    t: (key) => key,
  });
  lesen = async (pfad) => gelesen(pfad);
});

// Der Anwender springt in der Notiz an Zeile 10 und rollt dann zu Zeile 80.
function liesInDerNotiz() {
  aktiviere(0, 1);
  gezeigterReiter(0).zeile = 10;
  verlaufModul.merkeSprung(0, 10);
  gezeigterReiter(0).zeile = 80;
}

describe('«Zurück» nach dem Ersetzen eines Reiters', () => {
  it('Gegenprobe: gewöhnlicher Reiter-Wechsel führt an die verlassene Zeile 80 zurück', async () => {
    liesInDerNotiz();
    aktiviere(0, 0);
    await verlaufModul.geheZurueck();
    expect(hergestellt).toEqual([{ pfad: '/notiz.md', zeile: 80 }]);
  });

  it('Gegenprobe: gezeigter Reiter wird ersetzt, «Zurück» führt an seine verlassene Zeile', async () => {
    liesInDerNotiz();
    await ersetzeTabDurchDatei(0, 1, '/notiz-2.md');
    zustand.panes[0].tabs.push({ path: '/notiz.md', zeile: 1 });
    await verlaufModul.geheZurueck();
    expect(hergestellt).toEqual([{ pfad: '/notiz.md', zeile: 80 }]);
  });

  it('verdeckter Reiter wird ersetzt: «Zurück» führt an die verlassene Zeile 80', async () => {
    let fertig;
    lesen = (pfad) =>
      new Promise((r) => {
        fertig = () => r(gelesen(pfad));
      });
    const ersetzen = ersetzeTabDurchDatei(0, 0, '/journal-2.md');
    await vi.waitFor(() => expect(fertig).toBeTypeOf('function'));
    liesInDerNotiz();
    fertig();
    expect(await ersetzen).toBe(true);
    expect(gezeigterReiter(0).path).toBe('/journal-2.md');
    await verlaufModul.geheZurueck();
    expect(hergestellt).toEqual([{ pfad: '/notiz.md', zeile: 80 }]);
  });

  it('verdeckter Reiter wird ersetzt, der gezeigte kam durch Nachrücken: er bleibt erreichbar', async () => {
    zustand.panes[0].tabs.push({ path: '/dritte.md', zeile: 1 });
    let fertig;
    lesen = (pfad) =>
      new Promise((r) => {
        fertig = () => r(gelesen(pfad));
      });
    aktiviere(0, 0);
    const ersetzen = ersetzeTabDurchDatei(0, 0, '/journal-2.md');
    await vi.waitFor(() => expect(fertig).toBeTypeOf('function'));
    // Wechsel zur Notiz, Notiz schließen, die dritte Datei rückt nach.
    aktiviere(0, 1);
    verlaufModul.merkeVorSchliessen();
    zustand.panes[0].tabs.splice(1, 1);
    expect(gezeigterReiter(0).path).toBe('/dritte.md');
    gezeigterReiter(0).zeile = 33;
    fertig();
    await ersetzen;
    await verlaufModul.geheZurueck();
    expect(hergestellt).toEqual([{ pfad: '/dritte.md', zeile: 33 }]);
  });

  it('verdeckter Reiter der anderen Spalte wird ersetzt: «Zurück» führt in die verlassene Spalte', async () => {
    zustand.panes.push({
      tabs: [
        { path: '/journal-9.md', zeile: 1 },
        { path: '/daneben.md', zeile: 5 },
      ],
      activeIndex: 1,
    });
    liesInDerNotiz();
    expect(await ersetzeTabDurchDatei(1, 0, '/journal-10.md')).toBe(true);
    expect(zustand.activePaneIndex).toBe(1);
    await verlaufModul.geheZurueck();
    expect(hergestellt).toEqual([{ pfad: '/notiz.md', zeile: 80 }]);
  });
});
