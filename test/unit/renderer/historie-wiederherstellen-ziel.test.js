// @vitest-environment jsdom
// 4T-003563 (Epic 3E-000161, Story 4S-000261): «Wiederherstellen» aus der
// Dokument-Historie trifft immer das gezeigte Dokument.
//
// Die Seite der Dokument-Historie gibt es je Fenster einmal; sie wird auf das
// jeweils gewählte Dokument umgestellt. Zwei Abläufe schrieben dabei in das
// falsche Dokument:
//
// a) In der Historie von A wird «Wiederherstellen» gedrückt. Bevor der alte
//    Stand geliefert ist, wird die Historie von B geöffnet. Der alte Stand von A
//    landete in B.
// b) Die Historie von A ist offen, die von B wird geöffnet. Solange deren Liste
//    lädt, standen Überschrift und Liste von A noch da. Ein Klick auf
//    «Wiederherstellen» dort holte einen alten Stand von B nach B.
//
// Geprüft wird mit verzögerten Antworten des Hauptprozesses: Jede Anfrage nach
// einer Liste, einer Fassung oder einem Datei-Inhalt bleibt offen, bis der
// Prüffall sie beantwortet. So lässt sich der Wechsel genau zwischen Klick und
// Antwort legen.
//
// Echt sind die Fenster-Module samt Editor; nachgebildet ist der Hauptprozess
// über `window.api` (Vorbild text-luecke-gesperrt.test.js).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { extractFrontmatter, writeFrontmatter } from '../../../src/shared/markdown/frontmatter.js';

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
    <div class="sidebar-properties">
      <div class="properties-parse-error"></div>
      <div class="properties-empty"></div>
      <div class="properties-fields"></div>
      <button class="properties-add-btn"></button>
      <span class="properties-profile-badge"></span>
    </div>
  `;
}
document.body.insertAdjacentHTML(
  'beforeend',
  '<button id="btn-wrap"></button><button id="btn-numbers"></button>' +
    '<button id="btn-edit"></button><button id="btn-history"></button>',
);

const PFAD_A = 'C:\\Bereich\\Alpha.md';
const PFAD_B = 'C:\\Bereich\\Beta.md';
// Auf dieses Dokument wird die Seite nach jedem Fall gestellt, damit der nächste
// Fall nicht mit der Liste seines Vorgängers beginnt.
const PFAD_RUHE = 'C:\\Bereich\\Ruhe.md';

const dateiName = (pfad) => pfad.split('\\').pop();
const HEUTE = {
  [PFAD_A]: '# Alpha\n\nheutiger Text von Alpha\n',
  [PFAD_B]: '# Beta\n\nheutiger Text von Beta\n',
};
const alterStand = (pfad, seq) => `# ${dateiName(pfad)}\n\nStand ${seq} von ${dateiName(pfad)}\n`;
const fassung = (seq) => ({
  seq,
  ts: `2026-12-2${seq + 1}T08:00:00Z`,
  trigger: 'edit',
  added: 1,
  removed: 1,
});
// A hat drei Fassungen, B eine: An der Zahl der Knöpfe ist ablesbar, wessen
// Liste gerade steht.
const LISTE = {
  [PFAD_A]: { ok: true, initial: null, revisions: [fassung(0), fassung(1), fassung(2)] },
  [PFAD_B]: { ok: true, initial: null, revisions: [fassung(0)] },
};

// Offene Anfragen an den nachgebildeten Hauptprozess.
let listenAnfragen = [];
let fassungsAnfragen = [];
let leseTore = new Map();

function aufgeschoben() {
  let loese;
  let verwirf;
  const versprechen = new Promise((erfuelle, lehneAb) => {
    loese = erfuelle;
    verwirf = lehneAb;
  });
  return { versprechen, loese, verwirf };
}

Object.assign(window.api, {
  reportMenuState: () => {},
  reportPanes: () => {},
  renderMarkdown: () => '',
  getFileTimes: async () => ({ birthtimeMs: 0 }),
  unwatchFile: async () => {},
  pushRecent: () => {},
  clearIndexOverlay: async () => {},
  saveDrafts: async () => {},
  calendarGetConfig: async () => ({ ok: false }),
  readFile: async (pfad) => {
    const tor = leseTore.get(pfad);
    if (tor) await tor.versprechen;
    return { ok: true, path: pfad, content: HEUTE[pfad] };
  },
  saveFile: async () => ({ ok: true }),
  showSaveError: async () => {},
  getFrontmatter: (text) => extractFrontmatter(text),
  writeFrontmatter: (text, daten, optionen) => writeFrontmatter(text, daten, optionen),
  getHistoryList: (pfad) => {
    const anfrage = { pfad, ...aufgeschoben() };
    listenAnfragen.push(anfrage);
    return anfrage.versprechen;
  },
  getHistoryRevision: (pfad, seq) => {
    const anfrage = { pfad, seq, beantwortet: false, ...aufgeschoben() };
    fassungsAnfragen.push(anfrage);
    return anfrage.versprechen;
  },
});

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
await loadTranslations('de');
const { state, createEmptyPane } = await import('../../../src/renderer/modules/app/app-state.js');
const { closeTab, openInPane } = await import('../../../src/renderer/modules/tabs/tabs.js');
const { openSystemPage } = await import('../../../src/renderer/modules/app/system-pages.js');
const { initHistoryPage, openHistoryPage, HISTORY_PAGE_ID } =
  await import('../../../src/renderer/modules/views/history-page.js');

initHistoryPage();

const WIEDERHERSTELLEN = de['history.page.restore'];
const ANSEHEN = de['history.page.view'];

const hinweis = () => document.getElementById('statusbar-hint').textContent;
const reiterVon = (pfad) => state.panes[0].tabs.find((tb) => tb.path === pfad);
const ueberschrift = () => {
  const el = document.querySelector('.history-heading');
  return el ? el.textContent : '';
};
const knoepfe = (beschriftung) =>
  [...document.querySelectorAll('.history-actions button')].filter(
    (el) => el.textContent === beschriftung,
  );
const anzeige = () => document.querySelector('.history-view');

// Lässt alle bereits beantworteten Anfragen zu Ende laufen.
async function ruhe() {
  for (let i = 0; i < 5; i++) {
    await new Promise((weiter) => setTimeout(weiter, 0));
  }
}

async function beantworteListen(pfad, antwort = LISTE[pfad]) {
  const offen = listenAnfragen.filter((a) => a.pfad === pfad);
  listenAnfragen = listenAnfragen.filter((a) => a.pfad !== pfad);
  for (const anfrage of offen) anfrage.loese(antwort);
  await ruhe();
  return offen.length;
}

async function beantworteFassungen() {
  for (const anfrage of fassungsAnfragen.filter((a) => !a.beantwortet)) {
    anfrage.beantwortet = true;
    const text =
      anfrage.seq === 'current' ? HEUTE[anfrage.pfad] : alterStand(anfrage.pfad, anfrage.seq);
    anfrage.loese({ ok: true, text });
  }
  await ruhe();
}

// Öffnet die Historie eines Dokuments und wartet, bis ihre Liste steht.
async function zeigeHistorie(pfad) {
  openHistoryPage(pfad);
  expect(await beantworteListen(pfad)).toBeGreaterThan(0);
  expect(ueberschrift()).toContain(dateiName(pfad));
  expect(knoepfe(WIEDERHERSTELLEN)).toHaveLength(LISTE[pfad].revisions.length);
}

async function schliesse(pfad) {
  const idx = state.panes[0].tabs.findIndex((tb) => tb.path === pfad);
  expect(idx).toBeGreaterThanOrEqual(0);
  await closeTab(0, idx, { skipDirtyCheck: true });
  expect(reiterVon(pfad)).toBeUndefined();
}

function erwarteUnberuehrt(pfad) {
  expect(reiterVon(pfad)).toMatchObject({ content: HEUTE[pfad], dirty: false });
}

beforeEach(() => {
  listenAnfragen = [];
  fassungsAnfragen = [];
  leseTore = new Map();
  state.autoSave = false;
  state.panes = [createEmptyPane()];
  state.activePaneIndex = 0;
  document.getElementById('statusbar-hint').textContent = '';
});

afterEach(async () => {
  openHistoryPage(PFAD_RUHE);
  while (state.panes[0] && state.panes[0].tabs.length > 0) {
    await closeTab(0, 0, { skipDirtyCheck: true });
  }
});

// Dieser Block steht bewusst an erster Stelle: Nur vor dem ersten Öffnen einer
// Historie ist die Seite an kein Dokument gebunden.
describe('Seite ohne Dokument', () => {
  it('zeigt den Leer-Satz und fragt keine Liste an', async () => {
    openSystemPage(HISTORY_PAGE_ID);
    await ruhe();

    // Vorbedingung des Falls: Die Seite ist an kein Dokument gebunden. Wäre
    // sie es, stünde hier eine Anfrage nach dessen Liste.
    expect(listenAnfragen).toHaveLength(0);
    expect(ueberschrift()).toBe(`${de['history.pageTitle']} — `);
    expect(document.querySelector('.history-empty').textContent).toBe(de['history.page.empty']);
  });
});

describe('Ablauf a: Wechsel zwischen Klick und Antwort', () => {
  it('AK1: der alte Stand geht in das Dokument, in dessen Historie geklickt wurde', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    await zeigeHistorie(PFAD_A);

    knoepfe(WIEDERHERSTELLEN)[0].click();
    expect(fassungsAnfragen).toMatchObject([{ pfad: PFAD_A, seq: 2 }]);

    // Der alte Stand ist noch unterwegs, da wird die Historie von B geöffnet.
    openHistoryPage(PFAD_B);
    await beantworteListen(PFAD_B);
    await beantworteFassungen();
    await vi.waitFor(() => expect(hinweis()).toBe(de['history.restoredHint']));

    expect(reiterVon(PFAD_A)).toMatchObject({ content: alterStand(PFAD_A, 2), dirty: true });
    erwarteUnberuehrt(PFAD_B);
  });

  it('AK1: auch wenn das Dokument erst geöffnet werden muss und der Wechsel in dieses Öffnen fällt', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    await zeigeHistorie(PFAD_A);
    const knopf = knoepfe(WIEDERHERSTELLEN)[0];
    await schliesse(PFAD_A);

    // Das Lesen von A bleibt offen, bis die Historie von B gewählt ist.
    leseTore.set(PFAD_A, aufgeschoben());
    knopf.click();
    await beantworteFassungen();
    openHistoryPage(PFAD_B);
    await beantworteListen(PFAD_B);
    leseTore.get(PFAD_A).loese();
    await vi.waitFor(() => expect(hinweis()).toBe(de['history.restoredHint']));

    expect(reiterVon(PFAD_A)).toMatchObject({ content: alterStand(PFAD_A, 2), dirty: true });
    erwarteUnberuehrt(PFAD_B);
  });
});

describe('Ablauf b: die Liste des vorigen Dokuments steht noch da', () => {
  it('AK2: beim Umstellen ist keine Zeile des vorigen Dokuments mehr anwählbar', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    await zeigeHistorie(PFAD_A);

    // Die Liste von B lädt noch.
    openHistoryPage(PFAD_B);

    expect(ueberschrift()).toContain(dateiName(PFAD_B));
    expect(ueberschrift()).not.toContain(dateiName(PFAD_A));
    expect(document.querySelectorAll('.history-table')).toHaveLength(0);
    expect(document.querySelectorAll('.history-actions button')).toHaveLength(0);
    expect(document.querySelectorAll('.history-compare-btn')).toHaveLength(0);
    // Solange geladen wird, behauptet die Seite auch nicht, es gebe keine Historie.
    expect(document.querySelectorAll('.history-empty')).toHaveLength(0);

    await beantworteListen(PFAD_B);
    expect(knoepfe(WIEDERHERSTELLEN)).toHaveLength(1);
  });

  it('ein Knopf aus der Liste von A schreibt nie in das neu gewählte Dokument B', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    await zeigeHistorie(PFAD_A);
    const knopfAusListeA = knoepfe(WIEDERHERSTELLEN)[0];

    openHistoryPage(PFAD_B);
    // Der Klick fällt in die Zeit, in der die Liste von B noch lädt.
    knopfAusListeA.click();
    await beantworteFassungen();
    await beantworteListen(PFAD_B);
    await vi.waitFor(() => expect(hinweis()).toBe(de['history.restoredHint']));

    // Der Knopf gehört zu dem Dokument, für das seine Liste erzeugt wurde.
    expect(fassungsAnfragen.map((a) => a.pfad)).toEqual([PFAD_A]);
    expect(reiterVon(PFAD_A)).toMatchObject({ content: alterStand(PFAD_A, 2), dirty: true });
    erwarteUnberuehrt(PFAD_B);
  });

  it('AK3: die verspätete Liste von A erscheint nicht, solange die Liste von B noch lädt', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    openHistoryPage(PFAD_A);
    openHistoryPage(PFAD_B);

    expect(await beantworteListen(PFAD_A)).toBeGreaterThan(0);
    expect(ueberschrift()).toContain(dateiName(PFAD_B));
    expect(knoepfe(WIEDERHERSTELLEN)).toHaveLength(0);

    await beantworteListen(PFAD_B);
    expect(knoepfe(WIEDERHERSTELLEN)).toHaveLength(1);
  });

  it('AK3: die verspätete Liste von A ersetzt nicht die schon gezeigte Liste von B', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    openHistoryPage(PFAD_A);
    openHistoryPage(PFAD_B);
    await beantworteListen(PFAD_B);
    expect(knoepfe(WIEDERHERSTELLEN)).toHaveLength(1);

    expect(await beantworteListen(PFAD_A)).toBeGreaterThan(0);

    expect(ueberschrift()).toContain(dateiName(PFAD_B));
    expect(knoepfe(WIEDERHERSTELLEN)).toHaveLength(1);
  });
});

describe('«Ansehen» und «Vergleichen»: dieselbe Ursache', () => {
  it('eine verspätet gelieferte Fassung von A erscheint nicht unter der Überschrift von B', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    await zeigeHistorie(PFAD_A);

    knoepfe(ANSEHEN)[1].click();
    expect(fassungsAnfragen).toMatchObject([{ pfad: PFAD_A, seq: 2 }]);
    openHistoryPage(PFAD_B);
    await beantworteListen(PFAD_B);
    await beantworteFassungen();

    expect(ueberschrift()).toContain(dateiName(PFAD_B));
    expect(anzeige().textContent).toBe('');
  });

  it('ein verspätet gelieferter Vergleich von A erscheint nicht unter der Überschrift von B', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    await zeigeHistorie(PFAD_A);

    document.querySelector('.history-compare-btn').click();
    expect(fassungsAnfragen.map((a) => a.pfad)).toEqual([PFAD_A, PFAD_A]);
    openHistoryPage(PFAD_B);
    await beantworteListen(PFAD_B);
    await beantworteFassungen();

    expect(ueberschrift()).toContain(dateiName(PFAD_B));
    expect(anzeige().textContent).toBe('');
  });

  it('ohne Wechsel zeigt «Ansehen» die Fassung und «Vergleichen» den Unterschied', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    await zeigeHistorie(PFAD_A);

    knoepfe(ANSEHEN)[1].click();
    await beantworteFassungen();
    expect(anzeige().querySelector('.history-text').textContent).toBe(alterStand(PFAD_A, 2));

    document.querySelector('.history-compare-btn').click();
    await beantworteFassungen();
    const zeilen = [...anzeige().querySelectorAll('.history-diff-line')].map(
      (el) => el.textContent,
    );
    expect(zeilen).toContain('− Stand 1 von Alpha.md');
    expect(zeilen).toContain('+ heutiger Text von Alpha');
  });
});

describe('AK4: ohne Wechsel bleibt «Wiederherstellen», wie es war', () => {
  it('das Dokument ist offen: der alte Stand steht im Reiter, ungespeichert', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    await zeigeHistorie(PFAD_A);

    knoepfe(WIEDERHERSTELLEN)[1].click();
    await beantworteFassungen();
    await vi.waitFor(() => expect(hinweis()).toBe(de['history.restoredHint']));

    expect(fassungsAnfragen).toMatchObject([{ pfad: PFAD_A, seq: 1 }]);
    expect(reiterVon(PFAD_A)).toMatchObject({ content: alterStand(PFAD_A, 1), dirty: true });
    erwarteUnberuehrt(PFAD_B);
  });

  it('das Dokument ist nicht mehr offen: es wird geöffnet und bekommt den alten Stand', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    await zeigeHistorie(PFAD_A);
    const knopf = knoepfe(WIEDERHERSTELLEN)[0];
    await schliesse(PFAD_A);

    knopf.click();
    await beantworteFassungen();
    await vi.waitFor(() => expect(hinweis()).toBe(de['history.restoredHint']));

    expect(reiterVon(PFAD_A)).toMatchObject({ content: alterStand(PFAD_A, 2), dirty: true });
    erwarteUnberuehrt(PFAD_B);
  });

  it('ein Dokument ohne Historie sagt das, sobald die Antwort da ist', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    openHistoryPage(PFAD_B);
    await beantworteListen(PFAD_B, { ok: true, initial: null, revisions: [] });

    expect(ueberschrift()).toContain(dateiName(PFAD_B));
    expect(document.querySelector('.history-empty').textContent).toBe(de['history.page.empty']);
  });

  it('eine nicht lesbare Historie meldet den Fehler', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    openHistoryPage(PFAD_B);
    await beantworteListen(PFAD_B, { ok: false, error: 'defekt' });

    expect(document.querySelector('.history-empty').textContent).toBe(de['history.page.loadError']);
  });

  it('eine abgelehnte Anfrage nach der Liste meldet denselben Fehler', async () => {
    await openInPane(0, [PFAD_A, PFAD_B]);
    openHistoryPage(PFAD_B);
    const offen = listenAnfragen.filter((a) => a.pfad === PFAD_B);
    expect(offen.length).toBeGreaterThan(0);
    listenAnfragen = listenAnfragen.filter((a) => a.pfad !== PFAD_B);
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (const anfrage of offen) anfrage.verwirf(new Error('Kanal nicht erreichbar'));
      await ruhe();

      expect(ueberschrift()).toContain(dateiName(PFAD_B));
      expect(document.querySelector('.history-empty').textContent).toBe(
        de['history.page.loadError'],
      );
      // Der Grund der Ablehnung geht nicht verloren: Er steht mit dem Dokument
      // im Protokoll.
      expect(warnung).toHaveBeenCalledWith(expect.any(String), PFAD_B, expect.any(Error));
    } finally {
      warnung.mockRestore();
    }
  });
});
