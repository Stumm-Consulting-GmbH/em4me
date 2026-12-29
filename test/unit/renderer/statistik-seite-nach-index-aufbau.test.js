// @vitest-environment jsdom
// 4T-002412: Die Seite Bereichs-Statistik, geöffnet während des Index-Aufbaus.
//
// Der Hauptprozess beantwortet die Erhebung dann mit `indexing`, und die Seite
// zeigt den Hinweis auf den Aufbau. Gemessen wird, ob sie der Fertig-Meldung des
// Index (`backlinks:invalidated`) einmal folgt. Die Gegenproben halten fest, was
// unverändert gilt: der Knopf holt die Zahlen, und eine fertige Seite erhebt
// nicht laufend.
//
// Gemountet wird ohne Reiter-Mechanik, wie in area-stats-verweise-ohne-ziel.test.js.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const halter = vi.hoisted(() => ({
  seite: null,
  antwort: null,
  erhebungen: 0,
  hoerer: [],
  halten: null,
}));

vi.mock('../../../src/renderer/modules/app/system-pages.js', () => ({
  registerSystemPage: (def) => {
    halter.seite = def;
  },
  openSystemPage: () => {},
  findSystemTabAcrossPanes: () => null,
}));
vi.mock('../../../src/renderer/modules/bookmarks/bookmarks.js', () => ({
  openOrJumpToPath: () => {},
}));
vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: () => {},
}));
vi.mock('../../../src/renderer/modules/app/app-state.js', () => ({
  state: { areaPath: '/b', areaName: 'B' },
}));
vi.mock('../../../src/renderer/modules/app/api.js', () => ({
  api: {
    collectAreaStats: async () => {
      halter.erhebungen += 1;
      const antwort = halter.antwort;
      if (halter.halten) await halter.halten;
      return antwort;
    },
    onBacklinksInvalidated: (cb) => {
      halter.hoerer.push(cb);
      return () => {};
    },
  },
}));

const { initAreaStatsPage } = await import('../../../src/renderer/modules/area-stats-page.js');
initAreaStatsPage();

const FERTIG = {
  status: 'ready',
  stand: 0,
  dateien: { markdown: 2, nichtMarkdown: { gesamt: 0, bilder: 0, pdf: 0, sonstige: 0 }, ordner: 0 },
  speicher: { gesamt: 0, markdown: 0, nichtMarkdown: 0, begleit: 0 },
  eigenschaften: [],
  tags: [],
  begleit: { mdd: 0, mdda: 0, mddl: 0, mitMdd: 0, vonMarkdown: 2 },
  inhalte: {
    aufgaben: { gesamt: 0, offen: 0, erledigt: 0, abgebrochen: 0 },
    verweise: { wiki: 0, markdown: 0 },
    aliase: 0,
  },
  auffaelligkeiten: { groesste: [], juengste: [], meistverlinkt: [], unverlinkt: [] },
  hinweise: { ungespeicherteDokumente: 0, uebersprungeneOrdner: 0 },
  verweiseOhneZiel: { eintraege: [], nichtErreichbar: [] },
};

const HINWEIS = 'stats.indexing';
// Nur mit erhobenen Zahlen gezeichnet.
const zahlenDa = (container) => !!container.querySelector('#area-stats-verweise-ohne-ziel');

// Mehr als jede sinnvolle Entprellung einer Nach-Erhebung.
const warte = () => new Promise((fertig) => setTimeout(fertig, 700));

async function oeffne(antwort) {
  halter.antwort = antwort;
  halter.erhebungen = 0;
  document.body.innerHTML = '<div id="seite"></div>';
  const container = document.getElementById('seite');
  halter.seite.onOpen();
  halter.seite.mount(container);
  await Promise.resolve();
  await Promise.resolve();
  return container;
}

// Die Fertig-Meldung erreicht jeden Hörer, den die Seite bis hier angemeldet hat.
async function meldeIndexFertig() {
  halter.antwort = FERTIG;
  for (const cb of halter.hoerer) cb({ wurzel: '/b' });
  await warte();
}

describe('Bereichs-Statistik, geöffnet während des Index-Aufbaus', () => {
  beforeEach(() => {
    if (halter.seite) halter.seite.onClose();
  });

  it('zeigt während des Aufbaus den Hinweis und keine Zahlen', async () => {
    const container = await oeffne({ status: 'indexing' });
    expect(container.textContent).toContain(HINWEIS);
    expect(zahlenDa(container)).toBe(false);
    expect(halter.erhebungen).toBe(1);
  });

  it('zeigt die Zahlen, sobald der Index fertig gemeldet ist', async () => {
    const container = await oeffne({ status: 'indexing' });
    await meldeIndexFertig();
    expect(container.textContent).not.toContain(HINWEIS);
    expect(zahlenDa(container)).toBe(true);
    expect(halter.erhebungen).toBe(2);
  });

  it('Gegenprobe: «Aktualisieren» holt die Zahlen nach dem Aufbau', async () => {
    const container = await oeffne({ status: 'indexing' });
    halter.antwort = FERTIG;
    container.querySelector('.area-stats-refresh').click();
    await Promise.resolve();
    await Promise.resolve();
    expect(container.textContent).not.toContain(HINWEIS);
    expect(zahlenDa(container)).toBe(true);
  });

  it('Gegenprobe: Eine Seite mit Zahlen erhebt bei Index-Meldungen nicht erneut', async () => {
    const container = await oeffne(FERTIG);
    expect(zahlenDa(container)).toBe(true);
    await meldeIndexFertig();
    await meldeIndexFertig();
    expect(halter.erhebungen).toBe(1);
  });

  it('Meldung während der laufenden Erhebung: danach wird einmal nachgeholt', async () => {
    let loslassen;
    halter.halten = new Promise((fertig) => {
      loslassen = fertig;
    });
    const container = await oeffne({ status: 'indexing' });
    halter.antwort = FERTIG;
    for (const cb of halter.hoerer) cb({ wurzel: '/b' });
    halter.halten = null;
    loslassen();
    await warte();
    expect(zahlenDa(container)).toBe(true);
    expect(halter.erhebungen).toBe(2);
  });

  it('mehrere Meldungen kurz nacheinander führen zu einer Erhebung', async () => {
    const container = await oeffne({ status: 'indexing' });
    halter.antwort = FERTIG;
    for (const cb of [...halter.hoerer, ...halter.hoerer, ...halter.hoerer]) cb({ wurzel: '/b' });
    await warte();
    expect(zahlenDa(container)).toBe(true);
    expect(halter.erhebungen).toBe(2);
  });

  it('eine geschlossene Seite holt nichts nach', async () => {
    await oeffne({ status: 'indexing' });
    halter.antwort = FERTIG;
    for (const cb of halter.hoerer) cb({ wurzel: '/b' });
    halter.seite.onClose();
    await warte();
    expect(halter.erhebungen).toBe(1);
  });

  it('endet der Aufbau mit einem Fehler, steht die Fehlermeldung da und es wird nicht weiter erhoben', async () => {
    const container = await oeffne({ status: 'indexing' });
    halter.antwort = { status: 'unavailable' };
    for (const cb of halter.hoerer) cb({ wurzel: '/b' });
    await warte();
    expect(container.textContent).toContain('stats.loadError');
    for (const cb of halter.hoerer) cb({ wurzel: '/b' });
    await warte();
    expect(halter.erhebungen).toBe(2);
  });
});
