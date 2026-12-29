// @vitest-environment jsdom
// 4T-003248: Verlauf von «Zurück» und «Vor», während ein Schritt sein Ziel noch
// öffnet. Solange die Datei gelesen wird, wechselt oder springt der Anwender;
// erwartet wird derselbe Verlauf wie nach dem Öffnen. Das Lesen steuert der
// Prüffall. Der erste Block arbeitet mit einer Fenster-Attrappe nach dem Muster
// von `navigation-verlauf-bedienung.test.js`, der zweite mit dem echten
// `openInPane` und `activateTab` aus `tabs.js`.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';

let spalten = [];
const zeigt = (p) => spalten[p] && (spalten[p].tabs[spalten[p].activeIndex] || null);

vi.mock('../../../src/renderer/modules/views/lese-position.js', async (original) => ({
  ...(await original()),
  messeStelle: (p) => (zeigt(p) ? { zeileOben: zeigt(p).zeile } : null),
  stelleHer: (p, stelle) => {
    if (stelle) zeigt(p).zeile = stelle.zeileOben;
  },
}));

const verlauf = await import('../../../src/renderer/modules/views/navigation-verlauf-bedienung.js');
// Für den zweiten Block; hier geladen, damit die Ladezeit keinen Prüffall trifft.
const { state, createTab } = await import('../../../src/renderer/modules/app/app-state.js');
const tabs = await import('../../../src/renderer/modules/tabs/tabs.js');

let lesenFertig = null;
let hinweise = [];
let aktiv = 0;
const lies = () =>
  new Promise((fertig, gescheitert) => {
    lesenFertig = fertig;
    lesenFertig.gescheitert = gescheitert;
  });
const warte = () => vi.waitFor(() => expect(lesenFertig).toBeTypeOf('function'));
const ort = () => `${zeigt(aktiv).path}:${zeigt(aktiv).zeile}`;
const reiterNr = (pfad) => spalten[0].tabs.findIndex((tab) => tab.path === pfad);

// Der Verlauf der Reihe nach: ganz zurück, dann jeder Ort bis ans Ende.
async function verlaufsOrte() {
  while (verlauf.kannZurueck() && (await verlauf.geheZurueck()));
  const orte = [ort()];
  while (verlauf.kannVor() && (await verlauf.geheVor())) orte.push(ort());
  return orte;
}

describe('Verlauf während des Öffnens', () => {
  let vorhanden = true;

  function aktiviere(p, i) {
    verlauf.merkeVerlassen();
    spalten[p].activeIndex = i;
    aktiv = p;
    verlauf.merkeAnkunft();
  }
  // Wie `openInPane`: erst lesen, dann Reiter anlegen und aktivieren; mit der
  // Angabe `ohneVerlauf` bleibt allein diese Aktivierung ohne Eintrag.
  async function oeffne(p, pfad, { ohneVerlauf = false } = {}) {
    await lies();
    spalten[p].tabs.push({ path: pfad, zeile: 1 });
    const zeige = () => aktiviere(p, spalten[p].tabs.length - 1);
    if (ohneVerlauf) {
      verlauf.merkeVorSchliessen();
      verlauf.ohneVerlauf(zeige);
    } else zeige();
    return p;
  }
  function schliesse(pfad, dannAktiv) {
    spalten[0].tabs.splice(reiterNr(pfad), 1);
    spalten[0].activeIndex = reiterNr(dannAktiv);
  }
  function verdrahte(ersatz = {}) {
    verlauf.verdrahteNavigationsVerlauf({
      spalten: () => spalten,
      aktiveSpalte: () => aktiv,
      aktiviereSpalte: (p) => {
        aktiv = p;
      },
      aktiviereReiter: aktiviere,
      oeffne,
      meldeMenue: () => {},
      hinweis: (text) => hinweise.push(text),
      t: (key) => key,
      vorhanden: async () => vorhanden,
      ...ersatz,
    });
  }

  beforeEach(() => {
    lesenFertig = null;
    hinweise = [];
    aktiv = 0;
    vorhanden = true;
    // Besucht: erst «weg» (danach geschlossen), dann «b»; «c» ist offen, noch nie besucht.
    spalten = [
      {
        tabs: [
          { path: '/weg.md', zeile: 1 },
          { path: '/b.md', zeile: 1 },
          { path: '/c.md', zeile: 5 },
        ],
        activeIndex: -1,
      },
    ];
    verlauf.leereNavigationsVerlauf();
    verdrahte();
    aktiviere(0, 0);
    aktiviere(0, 1);
    schliesse('/weg.md', '/b.md');
  });

  it('AK3: ein ungestörter Schritt legt keinen Eintrag an, weder «Zurück» noch «Vor»', async () => {
    const zurueck = verlauf.geheZurueck();
    await warte();
    lesenFertig();
    expect(await zurueck).toBe(true);
    expect(ort()).toBe('/weg.md:1');
    expect(verlauf.verlaufsLaenge()).toBe(2);
    expect(verlauf.navigationsZustand()).toEqual({ kannZurueck: false, kannVor: true });
    schliesse('/b.md', '/weg.md');
    lesenFertig = null;
    const vor = verlauf.geheVor();
    await warte();
    lesenFertig();
    expect(await vor).toBe(true);
    expect(ort()).toBe('/b.md:1');
    expect(verlauf.verlaufsLaenge()).toBe(2);
    expect(verlauf.navigationsZustand()).toEqual({ kannZurueck: true, kannVor: false });
  });

  it('Gegenprobe: Wechsel zu «c» nach dem Öffnen, danach ist «c» im Verlauf', async () => {
    const schritt = verlauf.geheZurueck();
    await warte();
    lesenFertig();
    expect(await schritt).toBe(true);
    aktiviere(0, reiterNr('/c.md'));
    expect(await verlaufsOrte()).toEqual(['/weg.md:1', '/c.md:5']);
  });

  it('AK1: Wechsel zu «c» während des Öffnens, danach führt «Zurück» zu «c»', async () => {
    const schritt = verlauf.geheZurueck();
    await warte();
    aktiviere(0, reiterNr('/c.md'));
    lesenFertig();
    expect(await schritt).toBe(true);
    expect(ort()).toBe('/weg.md:1');
    expect(verlauf.verlaufsLaenge()).toBe(4);
    expect(await verlauf.geheZurueck()).toBe(true);
    expect(ort()).toBe('/c.md:5');
    expect(await verlaufsOrte()).toEqual(['/weg.md:1', '/b.md:1', '/c.md:5', '/weg.md:1']);
  });

  it('«Zurück» führt an die Stelle, an der «c» beim Ankommen des Ziels stand', async () => {
    const schritt = verlauf.geheZurueck();
    await warte();
    aktiviere(0, reiterNr('/c.md'));
    const c = zeigt(0);
    c.zeile = 70;
    lesenFertig();
    await schritt;
    c.zeile = 1;
    await verlauf.geheZurueck();
    expect(ort()).toBe('/c.md:70');
  });

  it('Wechsel zu «c», während das Vorhandensein des Ziels geprüft wird', async () => {
    let geprueft;
    verdrahte({
      vorhanden: () =>
        new Promise((r) => {
          geprueft = r;
        }),
    });
    const schritt = verlauf.geheZurueck();
    aktiviere(0, reiterNr('/c.md'));
    geprueft(true);
    await warte();
    lesenFertig();
    await schritt;
    expect(await verlaufsOrte()).toEqual(['/weg.md:1', '/b.md:1', '/c.md:5', '/weg.md:1']);
  });

  it('AK1: Wechsel während «Vor» verwirft die Vorwärts-Einträge wie jede neue Bewegung', async () => {
    // Verlauf weg, b, d; «weg» gezeigt, «b» geschlossen, also öffnet «Vor» «b».
    spalten[0].tabs.push({ path: '/weg.md', zeile: 1 }, { path: '/d.md', zeile: 9 });
    aktiviere(0, reiterNr('/d.md'));
    await verlauf.geheZurueck();
    await verlauf.geheZurueck();
    expect(ort()).toBe('/weg.md:1');
    schliesse('/b.md', '/weg.md');
    const schritt = verlauf.geheVor();
    await warte();
    aktiviere(0, reiterNr('/c.md'));
    lesenFertig();
    expect(await schritt).toBe(true);
    expect(ort()).toBe('/b.md:1');
    expect(verlauf.kannVor()).toBe(false);
    expect(await verlaufsOrte()).not.toContain('/d.md:9');
    expect(await verlaufsOrte()).toEqual([
      '/weg.md:1',
      '/b.md:1',
      '/weg.md:1',
      '/c.md:5',
      '/b.md:1',
    ]);
  });

  it('Gegenprobe: Sprung in «b» vor dem Schritt ist danach im Verlauf', async () => {
    verlauf.merkeSprung(0, 90);
    zeigt(0).zeile = 90;
    // Der erste Schritt führt in «b» selbst zurück, ohne zu lesen.
    await verlauf.geheZurueck();
    expect(await verlauf.geheVor()).toBe(true);
    expect(zeigt(0).zeile).toBe(90);
  });

  it('AK2: Sprung in «b» während des Öffnens, die Zeile 90 ist danach im Verlauf', async () => {
    const schritt = verlauf.geheZurueck();
    await warte();
    verlauf.merkeSprung(0, 90);
    zeigt(0).zeile = 90;
    lesenFertig();
    await schritt;
    expect(await verlaufsOrte()).toEqual(['/weg.md:1', '/b.md:1', '/b.md:90', '/weg.md:1']);
  });

  it('AK2: ein verzögerter Sprung, der in das Öffnen fällt, steht danach im Verlauf', async () => {
    const schritt = verlauf.geheZurueck();
    // Der Sprung nach dem Öffnen von «b» kommt mit kurzer Verzögerung.
    const sprungVerzugMs = 100;
    setTimeout(() => {
      verlauf.merkeSprung(0, 90, { nachOeffnen: true });
      zeigt(0).zeile = 90;
    }, sprungVerzugMs);
    await warte();
    await vi.waitFor(() => expect(zeigt(0).zeile).toBe(90));
    lesenFertig();
    await schritt;
    expect(await verlaufsOrte()).toEqual(['/weg.md:1', '/b.md:1', '/b.md:90', '/weg.md:1']);
  });

  it('ein verzögerter Sprung in der anderen Spalte nach der Ankunft bekommt seinen eigenen Eintrag', async () => {
    spalten.push({ tabs: [{ path: '/x.md', zeile: 1 }], activeIndex: -1 });
    const schritt = verlauf.geheZurueck();
    await warte();
    aktiviere(1, 0);
    lesenFertig();
    await schritt;
    expect(ort()).toBe('/weg.md:1');
    // Der verzögerte Sprung nach dem Öffnen von «x» trifft erst jetzt ein.
    verlauf.merkeSprung(1, 50, { nachOeffnen: true });
    zeigt(1).zeile = 50;
    expect((await verlaufsOrte()).slice(-3)).toEqual(['/weg.md:1', '/x.md:1', '/x.md:50']);
  });

  it('der Anwender öffnet dasselbe Ziel auf anderem Weg: kein doppelter Eintrag', async () => {
    const schritt = verlauf.geheZurueck();
    await warte();
    spalten[0].tabs.push({ path: '/weg.md', zeile: 1 });
    aktiviere(0, reiterNr('/weg.md'));
    lesenFertig();
    expect(await schritt).toBe(true);
    expect(ort()).toBe('/weg.md:1');
    expect(await verlaufsOrte()).toEqual(['/weg.md:1', '/b.md:1', '/weg.md:1']);
  });

  it('bleibt der Reiter des Ziels verdeckt, gilt das Ziel nicht als besucht', async () => {
    // Wie `activateTab` bei einer offenen Zell-Eingabe: Der Wechsel unterbleibt.
    verdrahte({
      oeffne: async (p, pfad) => {
        await lies();
        spalten[p].tabs.push({ path: pfad, zeile: 1 });
      },
    });
    const schritt = verlauf.geheZurueck();
    await warte();
    aktiviere(0, reiterNr('/c.md'));
    lesenFertig();
    await schritt;
    expect(zeigt(0).path).toBe('/c.md');
    expect(verlauf.verlaufsLaenge()).toBe(3);
    expect(verlauf.kannVor()).toBe(false);
  });

  it.each([
    ['das Öffnen wirft', async () => lesenFertig.gescheitert(new Error('gescheitert'))],
    ['das Öffnen legt keinen Reiter an', async () => lesenFertig()],
  ])('%s: die Sperre bleibt nicht hängen', async (_name, ende) => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    verdrahte({ oeffne: () => lies() });
    const schritt = verlauf.geheZurueck();
    await warte();
    await ende();
    expect(await schritt).toBe(false);
    warnung.mockRestore();
    expect(ort()).toBe('/b.md:1');
    expect(hinweise).toEqual(['statusbar.navSkippedOne']);
    // «weg» ist entfernt, die nächste Bewegung wird wieder eingetragen.
    expect(verlauf.verlaufsLaenge()).toBe(1);
    aktiviere(0, reiterNr('/c.md'));
    expect(verlauf.verlaufsLaenge()).toBe(2);
  });

  it('fehlt das Ziel, bleibt die Sperre nicht hängen', async () => {
    vorhanden = false;
    expect(await verlauf.geheZurueck()).toBe(false);
    expect(hinweise).toEqual(['statusbar.navSkippedOne']);
    aktiviere(0, reiterNr('/c.md'));
    expect(await verlaufsOrte()).toEqual(['/b.md:1', '/c.md:5']);
  });

  it('scheitert das Öffnen nach einem Wechsel zu «c», bleibt der Anwender bei «c»', async () => {
    verdrahte({ oeffne: () => lies() });
    const schritt = verlauf.geheZurueck();
    await warte();
    aktiviere(0, reiterNr('/c.md'));
    lesenFertig();
    expect(await schritt).toBe(false);
    expect(ort()).toBe('/c.md:5');
    expect(hinweise).toEqual(['statusbar.navSkippedOne']);
    expect(await verlaufsOrte()).toEqual(['/b.md:1', '/c.md:5']);
  });

  it('ein zweiter Schritt während des ersten bleibt wirkungslos', async () => {
    const schritt = verlauf.geheZurueck();
    await warte();
    expect(await verlauf.geheZurueck()).toBe(false);
    expect(await verlauf.geheVor()).toBe(false);
    lesenFertig();
    expect(await schritt).toBe(true);
    expect(ort()).toBe('/weg.md:1');
    expect(verlauf.verlaufsLaenge()).toBe(2);
    expect(await verlauf.geheVor()).toBe(true);
    expect(ort()).toBe('/b.md:1');
  });
});

describe('Verlauf während des Öffnens mit dem echten Öffnen aus `tabs.js`', () => {
  beforeEach(() => {
    for (const paneIdx of [0, 1]) {
      document.querySelector(`.pane-group[data-pane="${paneIdx}"]`).innerHTML = `
        <div class="tabbar"></div>
        <div class="content view-split">
          <section class="pane pane-source"><div class="pane-source-editor"></div></section>
          <section class="pane pane-rendered"><article class="markdown-body"></article></section>
          <section class="pane pane-system"></section>
          <section class="pane pane-mindmap"></section>
        </div>`;
    }
    if (!document.getElementById('btn-wrap')) {
      document.body.insertAdjacentHTML(
        'beforeend',
        '<button id="btn-wrap"></button><button id="btn-numbers"></button>',
      );
    }
    Object.assign(window.api, {
      reportMenuState: () => {},
      reportPanes: () => {},
      renderMarkdown: () => '',
      getFileTimes: async () => ({ birthtimeMs: 0 }),
      pushRecent: () => {},
      setIndexOverlay: async () => {},
      clearIndexOverlay: async () => {},
      readFile: async (pfad) => {
        await lies();
        return { ok: true, path: pfad, content: '# Ziel\n' };
      },
    });

    lesenFertig = null;
    state.panes.length = 0;
    state.panes.push({ tabs: [], activeIndex: -1 }, { tabs: [], activeIndex: -1 });
    state.activePaneIndex = 0;
    spalten = state.panes;
    const lege = (p, pfad, zeile) => {
      const tab = createTab(pfad, `# ${pfad}\n`, { viewMode: 'rendered' });
      state.panes[p].tabs.push(Object.assign(tab, { zeile }));
    };
    lege(0, '/weg.md', 1);
    lege(0, '/b.md', 1);
    lege(0, '/c.md', 5);
    lege(1, '/x.md', 7);
    verlauf.leereNavigationsVerlauf();
    verlauf.verdrahteNavigationsVerlauf({
      spalten: () => state.panes,
      aktiveSpalte: () => state.activePaneIndex,
      aktiviereSpalte: tabs.activatePane,
      aktiviereReiter: (p, i) => tabs.activateTab(p, i),
      oeffne: (p, pfad, optionen) => tabs.openInPane(p, [pfad], optionen),
      meldeMenue: () => {},
      hinweis: () => {},
      t: (key) => key,
      vorhanden: async () => true,
    });
    tabs.activateTab(0, 0);
    tabs.activateTab(0, 1);
    state.panes[0].tabs.splice(0, 1);
    state.panes[0].activeIndex = 0;
    expect(verlauf.verlaufsLaenge()).toBe(2);
  });

  async function orte() {
    while (verlauf.kannZurueck() && (await verlauf.geheZurueck()));
    const liste = [];
    do liste.push(zeigt(state.activePaneIndex).path);
    while (verlauf.kannVor() && (await verlauf.geheVor()));
    return liste;
  }

  it('AK3: ein ungestörter Schritt legt keinen Eintrag an', async () => {
    const schritt = verlauf.geheZurueck();
    await warte();
    lesenFertig();
    expect(await schritt).toBe(true);
    expect(zeigt(0).path).toBe('/weg.md');
    expect(verlauf.verlaufsLaenge()).toBe(2);
    expect(await orte()).toEqual(['/weg.md', '/b.md']);
  });

  it('AK1: Wechsel des Reiters während des Öffnens steht danach im Verlauf', async () => {
    const schritt = verlauf.geheZurueck();
    await warte();
    tabs.activateTab(0, reiterNr('/c.md'));
    zeigt(0).zeile = 70;
    lesenFertig();
    expect(await schritt).toBe(true);
    expect(zeigt(0).path).toBe('/weg.md');
    state.panes[0].tabs[reiterNr('/c.md')].zeile = 1;
    await verlauf.geheZurueck();
    expect(zeigt(0).path).toBe('/c.md');
    expect(zeigt(0).zeile).toBe(70);
    expect(await orte()).toEqual(['/weg.md', '/b.md', '/c.md', '/weg.md']);
  });

  it('AK1: Wechsel in die andere Spalte, das Öffnen holt seine Spalte ohne eigenen Eintrag zurück', async () => {
    const schritt = verlauf.geheZurueck();
    await warte();
    tabs.activateTab(1, 0);
    lesenFertig();
    expect(await schritt).toBe(true);
    expect(state.activePaneIndex).toBe(0);
    expect(zeigt(0).path).toBe('/weg.md');
    expect(await orte()).toEqual(['/weg.md', '/b.md', '/x.md', '/weg.md']);
  });

  it('das Ziel ist beim Öffnen schon offen: seine Aktivierung legt keinen Eintrag an', async () => {
    const laenge = verlauf.verlaufsLaenge();
    await tabs.openInPane(0, ['/x.md'], { ohneVerlauf: true });
    expect(state.activePaneIndex).toBe(1);
    expect(verlauf.verlaufsLaenge()).toBe(laenge);
  });

  it('Gegenprobe: ein gewöhnliches Öffnen legt seinen Eintrag weiter an', async () => {
    const oeffnen = tabs.openInPane(0, ['/neu.md']);
    await warte();
    lesenFertig();
    await oeffnen;
    expect(zeigt(0).path).toBe('/neu.md');
    expect(verlauf.verlaufsLaenge()).toBe(3);
    await verlauf.geheZurueck();
    expect(zeigt(0).path).toBe('/b.md');
  });
});
