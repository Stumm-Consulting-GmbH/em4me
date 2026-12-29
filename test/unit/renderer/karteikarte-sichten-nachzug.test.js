// @vitest-environment jsdom
// Befund aus 4T-002407: Ändert sich eine Sicht-Datei, zieht der eingeblendete
// Block an einer geöffneten Karteikarte ohne erneutes Zeichnen nach.
//
// Gemessen wird mit dem echten Auffrisch-Weg der Anwendung
// (`bindOverlayAndBlurEvents`), den die Meldung des Haupt-Prozesses über
// geänderte Dateien anstößt. Ersetzt sind allein die Kanäle des Haupt-Prozesses.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import path from 'node:path';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

for (const paneIdx of [0, 1]) {
  document.querySelector(`.pane-group[data-pane="${paneIdx}"]`).innerHTML = `
    <div class="tabbar"></div>
    <div class="content view-split">
      <section class="pane pane-source"><div class="pane-source-editor"></div></section>
      <section class="pane pane-rendered"><article class="markdown-body"></article></section>
      <section class="pane pane-system"></section>
      <section class="pane pane-mindmap"></section>
    </div>
  `;
}

const AUTHORS = '/raum/Authors/Authors.md';
const ECO = '/raum/Authors/Umberto Eco.md';
const SICHT = '/raum/Sichten/Books by this author.md';
// 4T-002499: So geht die Abfrage-Datei in den Lese-Kanal, relativ zum Ordner der Karteikarte.
const ECO_TEXT = '---\ndb-record: r-00003\nname: Umberto Eco\n---\n\n# Umberto Eco\n\nFreitext.\n';
const ABFRAGE = 'TABLE RECORDS title FROM "Library" WHERE author = this.name';

let antwort;
window.api.databaseOverview = async () => {
  return antwort;
};
const indexMeldungen = [];
window.api.onBacklinksInvalidated = (fn) => indexMeldungen.push(fn);
window.api.getAreaDatabaseConfig = async () => ({ hasArea: true, overviewOnOpen: false });
const gelesen = [];
let lesen;
window.api.readEmbedFile = async (basis, ziel, anker) => {
  gelesen.push([basis, ziel, anker]);
  return lesen(ziel, basis);
};
const gezeichnet = [];
window.api.renderMarkdown = (text, pfad, opts) => {
  gezeichnet.push([pfad, opts]);
  return (
    `<p>${text}</p>` +
    `<div class="perspective-query" data-fm-query="${ABFRAGE.replace(/"/g, '&quot;')}" data-source-line="6"></div>`
  );
};
const abfragen = [];
window.api.runFrontmatterQuery = async (pfad, query) => {
  abfragen.push([pfad, query]);
  return { status: 'unavailable' };
};
const geschrieben = [];
window.api.saveFile = async (...a) => geschrieben.push(a);
window.api.writeFile = async (...a) => geschrieben.push(a);

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const lebenszyklus =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');
const sichten = await import('../../../src/renderer/modules/database/karteikarte-sichten.js');
const { applyFrontmatterLine } = await import('../../../src/renderer/modules/frontmatter-line.js');
const { applyFrontmatterQueriesIfPresent } =
  await import('../../../src/renderer/modules/query/frontmatter-query-view.js');
const helfer = await import('../../../src/renderer/modules/database/datenbank-bereich.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { bindOverlayAndBlurEvents } =
  await import('../../../src/renderer/modules/app/app-input-bindings.js');
bindOverlayAndBlurEvents();

let reiter;
const geoeffnet = [];
const schrittAufrufe = [];
sichten.initKarteikartenSichten({
  schritte: (container, basePath, opts) => {
    schrittAufrufe.push({ container, basePath, opts });
    applyFrontmatterQueriesIfPresent(container, basePath);
  },
  aktivesDokument: (paneIdx) => (paneIdx === 0 ? reiter : null),
  oeffne: (pfad) => geoeffnet.push(pfad),
});

function ueberblick(sichtenListe = [{ name: 'Books by this author', path: SICHT }]) {
  return {
    status: 'ready',
    istDatenbankBereich: true,
    steckbrief: { name: 'Library Database' },
    tabellen: [
      {
        name: 'Authors',
        path: AUTHORS,
        storage: 'cards',
        felder: 2,
        hints: [],
        sichten: sichtenListe,
      },
      { name: 'Library', path: '/raum/Library.md', storage: 'table', felder: 6, hints: [] },
    ],
    hints: [],
  };
}

// Die gezeichnete Ansicht der Karteikarte, wie die Pipeline sie liefert.
function ansicht() {
  const container = document.querySelector('.pane-group[data-pane="0"] article.markdown-body');
  container.innerHTML =
    '<div class="frontmatter-block"><button type="button" class="frontmatter-header">' +
    '<span class="frontmatter-count" data-fm-count="2"></span></button><pre></pre></div>' +
    '<h1>Umberto Eco</h1><p>Freitext.</p>';
  return container;
}

async function ruhe() {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
}

beforeEach(async () => {
  await lebenszyklus.applyExtensionsState([], { persist: false });
  helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
  antwort = ueberblick();
  reiter = { path: ECO, content: ECO_TEXT };
  // Wie Stufe 1 des Haupt-Prozesses: das Ziel gegen den Ordner des Dokuments aufgelöst.
  lesen = (ziel, basis) => ({
    ok: true,
    path: path.posix.resolve(path.posix.dirname(basis), ziel),
    displayPath: 'Books by this author.md',
    content: '# x',
  });
  for (const liste of [gelesen, gezeichnet, abfragen, geschrieben, geoeffnet, schrittAufrufe])
    liste.length = 0;
});

const block = (c) => c.querySelector('.db-card-view-body').textContent;

// Die Meldung des Haupt-Prozesses: Diese Dateien haben sich geändert.
async function melde(dateien) {
  for (const fn of indexMeldungen) fn({ dateien, hinzugekommen: [] });
  await new Promise((r) => setTimeout(r, 400));
  await ruhe();
}

describe('Eingeblendete Sicht nach einer Änderung ihrer Datei (Befund aus 4T-002407)', () => {
  let container;
  let inhalt;
  beforeEach(async () => {
    inhalt = 'Alter Text';
    lesen = (ziel, basis) => ({
      ok: true,
      path: path.posix.resolve(path.posix.dirname(basis), ziel),
      displayPath: 'x.md',
      content: inhalt,
    });
    state.panes[0].tabs = [{ ...reiter, viewMode: 'rendered' }];
    state.panes[0].activeIndex = 0;
    container = ansicht();
    applyFrontmatterLine(container, ECO);
    await ruhe();
    expect(block(container)).toContain('Alter Text');
  });

  it('zeigt nach der Meldung den neuen Text der Sicht-Datei', async () => {
    inhalt = 'Neuer Text';
    await melde([SICHT]);
    expect(block(container)).toContain('Neuer Text');
  });

  it('zeigt eine Sicht, die in der Tabellen-Definition hinzukommt', async () => {
    antwort = ueberblick([
      { name: 'Books by this author', path: SICHT },
      { name: 'Zweite', path: '/raum/Sichten/Zweite.md' },
    ]);
    await melde([AUTHORS]);
    expect(container.querySelectorAll('.db-card-view')).toHaveLength(2);
  });

  it('füllt allein den betroffenen Block neu, der andere bleibt stehen', async () => {
    const ZWEITE = '/raum/Sichten/Zweite.md';
    antwort = ueberblick([
      { name: 'Books by this author', path: SICHT },
      { name: 'Zweite', path: ZWEITE },
    ]);
    await melde([AUTHORS]);
    const [erste, zweite] = container.querySelectorAll('.db-card-view-body');
    inhalt = 'Neuer Text';
    await melde([ZWEITE]);
    const nachher = container.querySelectorAll('.db-card-view-body');
    expect(nachher).toHaveLength(2);
    expect(nachher[0]).toBe(erste);
    expect(nachher[0].textContent).toContain('Alter Text');
    expect(nachher[1]).not.toBe(zweite);
    expect(nachher[1].textContent).toContain('Neuer Text');
  });

  it('lässt den Block stehen, wenn der Text derselbe ist', async () => {
    const vorher = container.querySelector('.db-card-view-body');
    await melde([SICHT]);
    expect(container.querySelector('.db-card-view-body')).toBe(vorher);
  });

  it('nimmt eine Sicht weg, die nicht mehr in der Tabellen-Definition steht', async () => {
    antwort = ueberblick([]);
    await melde([AUTHORS]);
    expect(container.querySelector('.db-card-views')).toBeNull();
    antwort = ueberblick();
    await melde([AUTHORS]);
    expect(block(container)).toContain('Alter Text');
  });

  it('meldet eine gelöschte Sicht-Datei und zeigt sie wieder, sobald sie zurück ist', async () => {
    const da = lesen;
    lesen = () => ({ ok: false });
    await melde([SICHT]);
    expect(container.querySelector('.db-card-view-missing').textContent).toContain(
      'Books by this author',
    );
    expect(container.querySelector('.db-card-view-body')).toBeNull();
    lesen = da;
    await melde([SICHT]);
    expect(block(container)).toContain('Alter Text');
    expect(container.querySelector('.db-card-view-missing')).toBeNull();
  });

  it('blendet die Sicht ein, sobald das Verzeichnis nach dem Zeichnen bereit ist', async () => {
    helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
    antwort = { status: 'building', tabellen: [] };
    container = ansicht();
    applyFrontmatterLine(container, ECO);
    await ruhe();
    expect(container.querySelector('.db-card-views')).toBeNull();
    antwort = ueberblick();
    await melde([]);
    expect(block(container)).toContain('Alter Text');
  });

  it('der neue Text trägt weder Zeilen-Marken noch die Hülle einer Einbettung', async () => {
    inhalt = 'Neuer Text';
    await melde([SICHT]);
    const huelle = container.querySelector('.db-card-views');
    expect(huelle.querySelector('[data-source-line]')).toBeNull();
    expect(huelle.querySelector('.wiki-embed')).toBeNull();
    expect(schrittAufrufe.at(-1).basePath).toBe(ECO);
  });

  it('eine Einbettung derselben Datei zieht nach (Gegenprobe)', async () => {
    const hier = document.createElement('div');
    hier.innerHTML =
      '<span class="wiki-embed" data-embed-kind="md" data-embed-path="../Sichten/Books by this author.md">' +
      `<div class="wiki-embed-md-body" data-embed-base="${SICHT}">Alter Text</div></span>`;
    container.appendChild(hier);
    inhalt = 'Neuer Text';
    await melde([SICHT]);
    expect(hier.textContent).toContain('Neuer Text');
  });

  it('beim nächsten Zeichnen steht der neue Text da (Gegenprobe)', async () => {
    inhalt = 'Neuer Text';
    applyFrontmatterLine(container, ECO);
    await ruhe();
    expect(block(container)).toContain('Neuer Text');
  });
});
