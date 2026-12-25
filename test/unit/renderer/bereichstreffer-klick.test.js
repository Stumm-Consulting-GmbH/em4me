// @vitest-environment jsdom
// Ein Klick auf einen Treffer der Bereichssuche landet an der Fundstelle.
//
// Gefahren wird der ganze Weg eines Anwenders und nicht ein nachgebauter
// Ausschnitt: das DOM der Anwendung (index.html), die echte Verdrahtung des
// Klicks (bindAppUi), der echte Suchlauf des Hauptprozesses über einen
// Bereichs-Ordner, das echte Öffnen der Datei samt Aufbau der Ansicht und die
// echte Markdown-Anzeige. Ersetzt ist nur die Prozess-Grenze. Was jsdom nicht
// kann, ist das Layout: Gemessen wird deshalb, WELCHE Stelle hervorgehoben und
// wohin gerollt wird, nicht die Lage am Bildschirm.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as kern from '../../../src/shared/markdown/markdown.js';
import './api-stub.js';

const bereichsSuche = createRequire(import.meta.url)('../../../src/main/area/area-search.js');

const seite = fs.readFileSync(
  path.join(import.meta.dirname, '../../../src/renderer/index.html'),
  'utf8',
);
document.body.innerHTML = new DOMParser().parseFromString(seite, 'text/html').body.innerHTML;

let wurzel = '';
// Hält die Antwort der Suche zurück, solange ein Fall das verlangt.
let suchTor = null;
const gerollt = [];

Object.assign(window.api, {
  reportMenuState: () => {},
  renderMarkdown: (text, _basis, opts) => kern.renderMarkdown(text, 'de', opts),
  readFile: async (p) => ({ ok: true, path: p, content: fs.readFileSync(p, 'utf8') }),
  getHistoryState: async () => ({ source: 'app', effective: false, mddExists: false }),
  searchArea: async (auftrag) => {
    const antwort = await bereichsSuche.sucheImBereich(wurzel, auftrag);
    if (suchTor) await suchTor;
    return antwort;
  },
});
// Alles Übrige der Brücke ist für diese Frage ohne Belang und antwortet leer.
const bruecke = window.api;
window.api = new Proxy(bruecke, {
  get: (ziel, name) => {
    if (name in ziel) return ziel[name];
    return String(name).startsWith('on') ? () => {} : () => Promise.resolve(undefined);
  },
});

Element.prototype.scrollIntoView = function () {
  // Den Text sofort festhalten: Ein späteres Nachzeichnen hängt das Element aus.
  if (lese().contains(this)) gerollt.push(absatz(this) || this.className);
};

const { bindAppUi } = await import('../../../src/renderer/modules/app/app-bindings.js');
// Meldet den Bereich als Suchraum an; im Fenster lädt app-init.js dieses Modul.
await import('../../../src/renderer/modules/search/search-area.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { openInPane } = await import('../../../src/renderer/modules/tabs/tabs.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { closeSearchBar, openSearchBar, performSearch, search } =
  await import('../../../src/renderer/modules/search/search.js');
const { aktuellerRaumTreffer, raumBestand, raumLaufAusstehend } =
  await import('../../../src/renderer/modules/search/search-run.js');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Wartet, bis kein Suchlauf mehr aussteht, und danach die Zeit für das Nachzeichnen.
// Ein zurückgehaltenes Ergebnis steht absichtlich aus und zählt nicht.
async function ruhe(ms = 400) {
  do await pause(ms);
  while (!suchTor && raumLaufAusstehend(search.scope));
}
// Hält das Ergebnis der nächsten Suche zurück; der Rückgabewert gibt es frei.
function halteSucheZurueck() {
  let loese;
  suchTor = new Promise((r) => (loese = r));
  return () => {
    suchTor = null;
    loese();
  };
}
const pfad = (name) => path.join(wurzel, name);
const schreibe = (name, zeilen) => fs.writeFileSync(pfad(name), zeilen.join('\n'), 'utf8');
const fuelltext = Array.from({ length: 5 }, (_, i) => `Absatz ${i + 1} ohne Fund.\n`);
const liste = () => [
  ...document.querySelectorAll('.pane-group[data-pane="0"] .search-results-item'),
];

// Sucht wie der Anwender und wartet, bis das Ergebnis in der Liste steht.
async function suche(begriff) {
  openSearchBar();
  search.query = begriff;
  performSearch();
  await ruhe(50);
}

// Klickt die Zeile der Trefferliste, deren Fundstelle in dieser Zeile der Datei steht.
async function klicke(datei, zeilenText, { warten = 250 } = {}) {
  const zeile = fs.readFileSync(pfad(datei), 'utf8').split('\n').indexOf(zeilenText);
  const index = raumBestand().treffer.findIndex(
    (t) => t.gruppe === datei && t.sprung.zeile === zeile,
  );
  expect(index, `Treffer «${zeilenText}» steht in der Liste`).toBeGreaterThanOrEqual(0);
  gerollt.length = 0;
  liste()[index].click();
  if (warten === 0) return;
  await vi.waitFor(() => expect(aktiverReiter()?.path).toBe(pfad(datei)), { timeout: 4000 });
  await ruhe(warten);
}

const aktiverReiter = () => state.panes[0].tabs[state.panes[0].activeIndex];
const lese = () => document.querySelector('.pane-group[data-pane="0"] .pane-rendered');
const absatz = (el) => (el ? el.closest('p, h1, h2, li, pre').textContent : null);
// Was der Anwender in «Gerendert» sieht: der Absatz des hervorgehobenen Treffers.
const hervorgehoben = () => {
  const marken = [...lese().querySelectorAll('mark.mdv-match-current')];
  return marken.map(absatz);
};
const zuletztGerollt = () => gerollt.at(-1) ?? null;
// In den Ansichten mit Editor: die Zeile der Schreibmarke und des aktuellen Treffers.
const editorZeile = () => {
  const view = paneEditors[0];
  return view.state.doc.lineAt(view.state.selection.main.head).text;
};
const editorTreffer = () =>
  paneEditors[0].state.doc.lineAt(search.matches[search.currentIndex].from).text;

const ERSTE = 'Hier steht die erste Suchprobe im Text.';
const ZWEITE = 'Und hier die zweite Suchprobe im Text.';
// Fundstellen, die der Quelltext hat und die Lese-Ansicht nicht zeigt. Den
// Dateikopf zeigt sie nur bei eingeschalteter Anzeige (Vorgabe an, zugeklappt).
const VERDECKT = {
  'im ausgeblendeten Dateikopf': {
    kopf: ['---', 'thema: Suchprobe', '---', ''],
    zeile: 'thema: Suchprobe',
    anzeige: false,
  },
  'in einem Verweis-Ziel': {
    kopf: ['Ein [Verweis](Suchprobe.md) davor.', ''],
    zeile: 'Ein [Verweis](Suchprobe.md) davor.',
  },
  'in einem Bildpfad': {
    kopf: ['Ein ![Bild](bilder/Suchprobe.png) davor.', ''],
    zeile: 'Ein ![Bild](bilder/Suchprobe.png) davor.',
  },
};
const dokument = (kopf = []) => [
  ...kopf,
  '# Titel',
  '',
  'Eine Leseprobe davor.',
  '',
  ...fuelltext,
  ERSTE,
  '',
  ...fuelltext,
  ZWEITE,
  '',
];

beforeAll(() => {
  bindAppUi();
});

beforeEach(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-treffer-klick-'));
  state.areaPath = wurzel;
  state.activePaneIndex = 0;
  suchTor = null;
  kern.configureFrontmatterDisplay(true);
  schreibe('Eins.md', ['Eine Suchprobe in der ersten Datei.', '']);
});

afterEach(() => {
  closeSearchBar();
  for (const pane of state.panes) {
    pane.tabs = [];
    pane.activeIndex = -1;
  }
  kern.configureFrontmatterDisplay(true);
  bereichsSuche.gibBereichsVorratFrei();
  fs.rmSync(wurzel, { recursive: true, force: true });
});

// Öffnet eine Datei in der verlangten Ansicht und sucht; die Zieldatei «Zwei»
// öffnet im Regelfall erst der Klick.
async function beginne(viewMode, { kopf, anzeige = true, offen = 'Eins.md' } = {}) {
  schreibe('Zwei.md', dokument(kopf));
  kern.configureFrontmatterDisplay(anzeige);
  state.defaultViewMode = viewMode;
  await openInPane(0, [pfad(offen)]);
  await pause(50);
  await suche('Suchprobe');
}

describe('«Gerendert»: Klick auf einen Treffer im Text', () => {
  it('Gegenprobe ohne verdeckte Fundstelle: hervorgehoben und gerollt ist der angeklickte', async () => {
    await beginne('rendered');
    await klicke('Zwei.md', ERSTE);
    expect(hervorgehoben()).toEqual([ERSTE]);
    expect(zuletztGerollt()).toBe(ERSTE);
    await klicke('Zwei.md', ZWEITE);
    expect(hervorgehoben()).toEqual([ZWEITE]);
    expect(zuletztGerollt()).toBe(ZWEITE);
  });

  it('Gegenprobe mit angezeigtem Dateikopf: seine Fundstelle zählt in beiden Mengen', async () => {
    await beginne('rendered', { kopf: VERDECKT['im ausgeblendeten Dateikopf'].kopf });
    await klicke('Zwei.md', ERSTE);
    expect(hervorgehoben()).toEqual([ERSTE]);
    expect(zuletztGerollt()).toBe(ERSTE);
  });

  for (const [ort, lage] of Object.entries(VERDECKT)) {
    it(`Begriff auch ${ort}: der erste Treffer im Text`, async () => {
      await beginne('rendered', lage);
      await klicke('Zwei.md', ERSTE);
      expect({ marke: hervorgehoben(), gerollt: zuletztGerollt() }).toEqual({
        marke: [ERSTE],
        gerollt: ERSTE,
      });
    });

    it(`Begriff auch ${ort}: der zweite Treffer im Text`, async () => {
      await beginne('rendered', lage);
      await klicke('Zwei.md', ZWEITE);
      expect({ marke: hervorgehoben(), gerollt: zuletztGerollt() }).toEqual({
        marke: [ZWEITE],
        gerollt: ZWEITE,
      });
    });

    it(`Begriff ${ort}: der Klick auf die verdeckte Stelle hebt keinen anderen Treffer hervor`, async () => {
      await beginne('rendered', lage);
      await klicke('Zwei.md', lage.zeile);
      expect(hervorgehoben()).toEqual([]);
    });
  }

  // Hier ist die Zahl der Fundstellen in beiden Mengen gleich, nur ihre
  // Reihenfolge nicht: Die Lese-Ansicht setzt Fußnoten ans Ende.
  it('Begriff auch in einer vorn definierten Fußnote: der erste Treffer im Text', async () => {
    await beginne('rendered', { kopf: ['Mit Fußnote[^1].', '', '[^1]: Eine Suchprobe.', ''] });
    await klicke('Zwei.md', ERSTE);
    expect(hervorgehoben()).toEqual([ERSTE]);
  });
});

describe('Ansichten mit Editor: dieselbe Datei als Gegenprobe', () => {
  for (const viewMode of ['source', 'live', 'split']) {
    it(`${viewMode}: Schreibmarke und aktueller Treffer stehen auf der angeklickten Zeile`, async () => {
      await beginne(viewMode, VERDECKT['im ausgeblendeten Dateikopf']);
      for (const zeile of [ERSTE, ZWEITE, 'thema: Suchprobe']) {
        await klicke('Zwei.md', zeile);
        expect(editorTreffer()).toBe(zeile);
        expect(editorZeile()).toBe(zeile);
      }
    });
  }
});

describe('Klick während eines laufenden Suchlaufs', () => {
  // Der Anwender tippt einen neuen Begriff; bis dessen Ergebnis eintrifft, steht
  // die Liste des alten Begriffs noch da, und er klickt darin einen Treffer an.
  async function klickeVorDemErgebnis(offen, warten) {
    await beginne('rendered', { offen });
    const freigeben = halteSucheZurueck();
    search.query = 'probe';
    performSearch();
    await klicke('Zwei.md', ZWEITE, { warten });
    freigeben();
    await vi.waitFor(() => expect(aktiverReiter()?.path).toBe(pfad('Zwei.md')), { timeout: 4000 });
    await ruhe();
    return { marke: hervorgehoben(), listeSteht: aktuellerRaumTreffer()?.ausschnitt };
  }
  const ERWARTET = { marke: [ZWEITE], listeSteht: ZWEITE };

  it('Zieldatei schon offen: das Ergebnis trifft nach dem Sprung ein', async () => {
    expect(await klickeVorDemErgebnis('Zwei.md', 250)).toEqual(ERWARTET);
  });

  it('Zieldatei noch zu: das Ergebnis trifft nach dem Sprung ein', async () => {
    expect(await klickeVorDemErgebnis('Eins.md', 250)).toEqual(ERWARTET);
  });

  it('Zieldatei noch zu: das Ergebnis trifft während des Öffnens ein', async () => {
    expect(await klickeVorDemErgebnis('Eins.md', 0)).toEqual(ERWARTET);
  });
});

// --- 4T-003193, Behebung: die Stelle entscheidet, nicht die laufende Nummer ---

const { nextMatch, prevMatch } = await import('../../../src/renderer/modules/search/search.js');
const { openManualPage } = await import('../../../src/renderer/modules/manual.js');

// Klickt die n-te Fundstelle einer Zeile (0: die erste), wo eine Zeile mehrere hat.
async function klickeInZeile(datei, zeilenText, nr) {
  const zeile = fs.readFileSync(pfad(datei), 'utf8').split('\n').indexOf(zeilenText);
  const indizes = raumBestand()
    .treffer.map((t, i) => (t.gruppe === datei && t.sprung.zeile === zeile ? i : -1))
    .filter((i) => i >= 0);
  expect(indizes.length, `Fundstellen in «${zeilenText}»`).toBeGreaterThan(nr);
  gerollt.length = 0;
  liste()[indizes[nr]].click();
  await vi.waitFor(() => expect(aktiverReiter()?.path).toBe(pfad(datei)), { timeout: 4000 });
  await ruhe();
}
const gewaehlteZeilen = () => liste().filter((z) => z.classList.contains('selected')).length;

describe('«Gerendert»: Fundstellen einer Zeile und Blöcke besonderer Art', () => {
  const GEMISCHT = 'Siehe [Suchprobe](Suchprobe.md) dazu.';

  it('sichtbar und verdeckt in einer Zeile: der Verweis-Text wird hervorgehoben', async () => {
    await beginne('rendered', { kopf: [GEMISCHT, ''] });
    await klickeInZeile('Zwei.md', GEMISCHT, 0);
    expect({ marke: hervorgehoben(), gerollt: zuletztGerollt() }).toEqual({
      marke: ['Siehe Suchprobe dazu.'],
      gerollt: 'Siehe Suchprobe dazu.',
    });
  });

  it('sichtbar und verdeckt in einer Zeile: das Verweis-Ziel hebt nichts hervor und rollt zu seinem Absatz', async () => {
    await beginne('rendered', { kopf: [GEMISCHT, ''] });
    await klickeInZeile('Zwei.md', GEMISCHT, 1);
    expect({ marke: hervorgehoben(), gerollt: zuletztGerollt() }).toEqual({
      marke: [],
      gerollt: 'Siehe Suchprobe dazu.',
    });
  });

  it('verdeckt vor sichtbar in einer Zeile: der Text hinter dem Bild wird hervorgehoben', async () => {
    const BILD = 'Vor ![Suchprobe](Suchprobe.png) die Suchprobe.';
    await beginne('rendered', { kopf: [BILD, ''] });
    await klickeInZeile('Zwei.md', BILD, 2);
    expect(hervorgehoben()).toEqual(['Vor  die Suchprobe.']);
    await klickeInZeile('Zwei.md', BILD, 0);
    expect(hervorgehoben()).toEqual([]);
  });

  it('Verweis-Ziel allein in seiner Zeile: gerollt wird zu seinem Absatz', async () => {
    const lage = VERDECKT['in einem Verweis-Ziel'];
    await beginne('rendered', lage);
    await klicke('Zwei.md', lage.zeile);
    expect(zuletztGerollt()).toBe('Ein Verweis davor.');
  });

  it('vorn definierte Fußnote: ihr eigener Treffer wird am Seitenende hervorgehoben', async () => {
    await beginne('rendered', { kopf: ['Mit Fußnote[^1].', '', '[^1]: Eine Suchprobe.', ''] });
    await klicke('Zwei.md', '[^1]: Eine Suchprobe.');
    expect(hervorgehoben()).toHaveLength(1);
    expect(hervorgehoben()[0]).toContain('Eine Suchprobe.');
    await klicke('Zwei.md', ZWEITE);
    expect(hervorgehoben()).toEqual([ZWEITE]);
  });

  it('Codeblock ohne Zeilen-Angabe: sein Treffer und der des Absatzes davor bleiben getrennt', async () => {
    const DAVOR = 'Eine Suchprobe vor dem Code.';
    const CODE = 'const Suchprobe = 1;';
    const kopf = [VERDECKT['in einem Verweis-Ziel'].zeile, '', DAVOR, '', '```js', CODE, '```', ''];
    await beginne('rendered', { kopf });
    await klicke('Zwei.md', CODE);
    expect(hervorgehoben()).toEqual([`${CODE}\n`]);
    await klicke('Zwei.md', DAVOR);
    expect(hervorgehoben()).toEqual([DAVOR]);
    await klicke('Zwei.md', ERSTE);
    expect(hervorgehoben()).toEqual([ERSTE]);
  });
});

describe('«Gerendert»: Fundstelle im angezeigten Dateikopf', () => {
  const KOPF = VERDECKT['im ausgeblendeten Dateikopf'].kopf;

  it('zugeklappt: nichts hervorgehoben, die Seite steht am Anfang', async () => {
    await beginne('rendered', { kopf: KOPF });
    await klicke('Zwei.md', ZWEITE);
    await klicke('Zwei.md', 'thema: Suchprobe');
    expect({ marke: hervorgehoben(), gerollt: gerollt.length }).toEqual({ marke: [], gerollt: 0 });
    expect(aktiverReiter().scrollRen).toBe(0);
  });

  it('Gegenprobe aufgeklappt: die Fundstelle im Dateikopf wird hervorgehoben', async () => {
    await beginne('rendered', { kopf: KOPF });
    await klicke('Zwei.md', ZWEITE);
    lese().querySelector('.frontmatter-block').classList.add('is-pinned');
    await klicke('Zwei.md', 'thema: Suchprobe');
    expect(hervorgehoben()).toEqual(['thema: Suchprobe']);
  });
});

describe('Sprünge mit der Tastatur in «Gerendert»', () => {
  it('Weiter über eine verdeckte Fundstelle: jede Stelle hebt nur sich selbst hervor', async () => {
    await beginne('rendered', VERDECKT['in einem Verweis-Ziel']);
    const gesehen = [];
    for (let i = 0; i < 4; i++) {
      nextMatch();
      await ruhe();
      gesehen.push({ liste: aktuellerRaumTreffer().ausschnitt, marke: hervorgehoben() });
    }
    expect(gesehen.slice(1)).toEqual([
      { liste: 'Ein [Verweis](Suchprobe.md) davor.', marke: [] },
      { liste: ERSTE, marke: [ERSTE] },
      { liste: ZWEITE, marke: [ZWEITE] },
    ]);
  });

  it('Zurück nach einem Klick im laufenden Suchlauf: gezählt wird ab der angeklickten Stelle', async () => {
    await beginne('rendered');
    const freigeben = halteSucheZurueck();
    search.query = 'probe';
    performSearch();
    await klicke('Zwei.md', ZWEITE);
    prevMatch();
    freigeben();
    await ruhe();
    expect({ liste: aktuellerRaumTreffer()?.ausschnitt, marke: hervorgehoben() }).toEqual({
      liste: ERSTE,
      marke: [ERSTE],
    });
  });
});

describe('Klick während eines laufenden Suchlaufs: die Stelle fehlt im neuen Ergebnis', () => {
  it('keine Zeile gilt als aktuell, und kein anderer Treffer wird hervorgehoben', async () => {
    await beginne('rendered');
    const freigeben = halteSucheZurueck();
    search.query = 'Leseprobe';
    performSearch();
    await klicke('Zwei.md', ZWEITE);
    freigeben();
    await ruhe();
    expect(raumBestand().treffer.map((t) => t.ausschnitt)).toEqual(['Eine Leseprobe davor.']);
    expect({
      aktuell: aktuellerRaumTreffer(),
      gewaehlt: gewaehlteZeilen(),
      marke: hervorgehoben(),
    }).toEqual({ aktuell: null, gewaehlt: 0, marke: [] });
  });
});

// Messung am Handbuch-Raum (search-jump.js, Abzählen je Seite mit Rückfall auf
// die erste Marke): dieselbe Frage an einer Handbuch-Seite.
describe('Handbuch-Raum: Klick auf einen Treffer einer anderen Seite', () => {
  const SEITEN = {
    overview: ['# Überblick', '', 'Eine Suchprobe auf der ersten Seite.', ''],
    benefits: dokument(['Ein [Verweis](Suchprobe.md) davor.', '']),
  };

  async function klickeImHandbuch(zeilenText) {
    bruecke.getAllManualPages = async () =>
      Object.entries(SEITEN).map(([id, zeilen]) => ({ id, text: zeilen.join('\n') }));
    bruecke.getManualPageContent = async (id) => (SEITEN[id] || []).join('\n');
    await openManualPage('overview');
    await pause(50);
    await suche('Suchprobe');
    const zeile = SEITEN.benefits.join('\n').split('\n').indexOf(zeilenText);
    const index = raumBestand().treffer.findIndex(
      (t) => t.gruppe === 'benefits' && t.sprung.zeile === zeile,
    );
    expect(index, `Treffer «${zeilenText}» steht in der Liste`).toBeGreaterThanOrEqual(0);
    gerollt.length = 0;
    liste()[index].click();
    await ruhe();
  }

  it('Begriff auch in einem Verweis-Ziel: der erste Treffer im Text', async () => {
    await klickeImHandbuch(ERSTE);
    expect({ marke: hervorgehoben(), gerollt: zuletztGerollt() }).toEqual({
      marke: [ERSTE],
      gerollt: ERSTE,
    });
  });

  it('Begriff auch in einem Verweis-Ziel: der zweite Treffer im Text', async () => {
    await klickeImHandbuch(ZWEITE);
    expect({ marke: hervorgehoben(), gerollt: zuletztGerollt() }).toEqual({
      marke: [ZWEITE],
      gerollt: ZWEITE,
    });
  });

  it('der Klick auf das Verweis-Ziel hebt keinen anderen Treffer hervor', async () => {
    await klickeImHandbuch('Ein [Verweis](Suchprobe.md) davor.');
    expect(hervorgehoben()).toEqual([]);
  });
});

// Behebungen aus der Vorprüfung des Bündels vom 2026-12-19.
const { raumIndex } = await import('../../../src/renderer/modules/search/search-run.js');
const { refreshSearchIfVisible } = await import('../../../src/renderer/modules/search/search.js');

describe('Neuer Begriff nach einem Klick: die alte Fundstelle gilt nicht weiter', () => {
  // «Absatz» kommt an der angeklickten Stelle nicht vor, «probe» schon.
  for (const begriff of ['Absatz', 'probe']) {
    it(`«${begriff}»: ein Nachzug behält den Zeiger auf dem ersten Treffer`, async () => {
      await beginne('rendered');
      await klicke('Zwei.md', ZWEITE);
      await suche(begriff);
      expect(raumIndex()).toBe(0);
      refreshSearchIfVisible();
      await ruhe(150);
      expect(raumIndex()).toBe(0);
    });
  }

  it('ein Options-Schalter behält die angeklickte Fundstelle', async () => {
    await beginne('rendered');
    await klicke('Zwei.md', ZWEITE);
    performSearch({ keepCurrent: true, neuErmittlung: true });
    await ruhe(150);
    expect(aktuellerRaumTreffer()?.ausschnitt).toBe(ZWEITE);
  });
});

describe('Zurück ohne aktuellen Treffer', () => {
  it('führt zum letzten Treffer und nicht zum vorletzten', async () => {
    await beginne('rendered');
    const freigeben = halteSucheZurueck();
    search.query = 'Absatz';
    performSearch();
    await klicke('Zwei.md', ZWEITE);
    freigeben();
    await ruhe();
    expect(raumIndex()).toBe(-1);
    prevMatch();
    await ruhe();
    expect(raumIndex()).toBe(raumBestand().treffer.length - 1);
  });
});

describe('«Gerendert»: Einbettung einer anderen Datei', () => {
  // Die Zeilen-Angaben in einer Einbettung zählen die Zeilen der eingebetteten
  // Datei. Sie hat hier einen Block in genau der Zeile der Fundstelle; die
  // Fundstelle steht in der zweiten Zeile ihres Absatzes.
  const FUND = 'zweite Zeile mit Suchprobe im Absatz.';
  const AUSSEN = ['# Titel', '', '![[Drei.md]]', '', 'Davor.', '', 'Erste Zeile,', FUND, ''];
  const DREI = (text) => ['eins', '', 'drei', '', 'fünf', '', '', text, ''];

  afterEach(() => {
    delete bruecke.readEmbedFile;
  });

  async function beginneMitEinbettung(text) {
    schreibe('Zwei.md', AUSSEN);
    schreibe('Drei.md', DREI(text));
    bruecke.readEmbedFile = async () => ({
      ok: true,
      path: pfad('Drei.md'),
      displayPath: 'Drei.md',
      content: fs.readFileSync(pfad('Drei.md'), 'utf8'),
    });
    state.defaultViewMode = 'rendered';
    await openInPane(0, [pfad('Zwei.md')]);
    await pause(150);
    expect(lese().querySelector('.wiki-embed-md-body [data-source-line="8"]')).not.toBeNull();
    await suche('Suchprobe');
    await klicke('Zwei.md', FUND);
  }

  it('ohne Fund in der Einbettung: der angeklickte Treffer ist hervorgehoben', async () => {
    await beginneMitEinbettung('Eingebettet ohne Fund.');
    expect(hervorgehoben()).toHaveLength(1);
    expect(hervorgehoben()[0]).toContain(FUND);
    expect(zuletztGerollt()).toContain(FUND);
  });

  it('mit Fund in der Einbettung: der eingebettete Treffer wird nicht hervorgehoben', async () => {
    await beginneMitEinbettung('Eingebettete Suchprobe.');
    expect(hervorgehoben()).toHaveLength(1);
    expect(hervorgehoben()[0]).toContain(FUND);
    expect(zuletztGerollt()).toContain(FUND);
  });
});
