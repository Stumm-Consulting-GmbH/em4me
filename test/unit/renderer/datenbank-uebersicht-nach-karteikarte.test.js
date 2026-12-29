// @vitest-environment jsdom
// 4T-002529: Die Zahl der Karteikarten in der Übersicht nach «Neue Karteikarte»
// und nach «Als Karteikarte aufnehmen».
//
// Gemessen wird am echten Weg der Seite: Übersicht, Konsistenz-Abschnitt,
// Anlege-Modul und Zwischenspeicher der Auskunft sind echt. Gestellt sind allein
// die Kanäle des Haupt-Prozesses (ein kleiner Bestand, der beim Auftrag wächst)
// und der Namens-Dialog, der sonst auf eine Eingabe wartete.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', async (original) => ({
  ...(await original()),
  showNameInputDialog: vi.fn(async () => 'Grace'),
}));

// Bestands-Markup der System-Seiten (Muster datenbank-uebersicht-seite.test.js).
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

const TABELLE = 'C:/Bereich/Autoren/Autoren.md';
const DOKUMENT = 'C:/Bereich/Autoren/Notiz.md';

const bestand = { karten: 3, anfragen: 0, auftraege: [], ok: true, beobachter: false };
const indexMeldungen = [];
window.api.databaseOverview = async () => {
  bestand.anfragen += 1;
  return {
    status: 'ready',
    istDatenbankBereich: true,
    steckbrief: { name: 'Verlag' },
    tabellen: [
      {
        name: 'Autoren',
        path: TABELLE,
        storage: 'cards',
        felder: 2,
        hints: [],
        karteikarten: bestand.karten,
      },
    ],
    hints: [],
  };
};
window.api.databaseAuftrag = async ({ auftrag }) => {
  bestand.auftraege.push(auftrag.anweisungen[0]);
  if (!bestand.ok)
    return {
      ok: false,
      code: 'auftragKarteiDateiVorhanden',
      lagen: [{ code: 'auftragKarteiDateiVorhanden', tabelle: TABELLE, name: 'Grace' }],
    };
  // Wie im Betrieb trägt der Kanal die Karteikarte vor seiner Antwort in den Index
  // nach, und der Datei-Beobachter meldet dieselbe Datei danach noch einmal
  // (gemessen am echten Kanal in karteikarte-gleicher-name.test.js).
  bestand.karten += 1;
  if (bestand.beobachter) {
    const melde = () => indexMeldungen.forEach((fn) => fn({}));
    melde();
    setTimeout(melde, 50);
  }
  return { ok: true };
};
window.api.databaseKonsistenz = async () => ({
  status: 'ready',
  tabellen: [{ name: 'Autoren', datensaetze: bestand.karten, befunde: 1 }],
  befunde: [
    {
      code: 'konsistenzKarteiOhneKennung',
      tabelle: 'Autoren',
      pfad: TABELLE,
      datei: DOKUMENT,
      id: null,
    },
  ],
});
window.api.onBacklinksInvalidated = (fn) => indexMeldungen.push(fn);
window.api.getAreaDatabaseConfig = async () => ({ hasArea: true, overviewOnOpen: false });

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const seite = await import('../../../src/renderer/modules/database/datenbank-uebersicht-seite.js');
const systemPages = await import('../../../src/renderer/modules/app/system-pages.js');
const helfer = await import('../../../src/renderer/modules/database/datenbank-bereich.js');

const ruhe = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};

async function oeffne() {
  const def = systemPages.systemPageById(seite.DATENBANK_UEBERSICHT_PAGE_ID);
  def.onOpen();
  const container = document.createElement('div');
  document.body.appendChild(container);
  def.mount(container);
  await ruhe();
  return container;
}

const zahl = (c) => c.querySelector('.db-overview-card-count').textContent;

beforeEach(() => {
  document.querySelectorAll('body > div').forEach((d) => {
    if (d.querySelector('.db-overview-card-count')) d.remove();
  });
  Object.assign(bestand, { karten: 3, anfragen: 0, auftraege: [], ok: true, beobachter: false });
  helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
});

describe('Übersicht: Zahl der Karteikarten nach dem Anlegen (4T-002529)', () => {
  it('nennt nach «Neue Karteikarte» die neue Zahl ohne «Aktualisieren» (AK2)', async () => {
    const c = await oeffne();
    expect(zahl(c)).toContain('3');
    c.querySelector('.db-overview-new-card').click();
    await ruhe();
    expect(bestand.auftraege.map((a) => a.karteikarte)).toEqual([{ name: 'Grace' }]);
    expect(zahl(c)).toContain('4');
  });

  it('nennt nach «Als Karteikarte aufnehmen» die neue Zahl ohne «Aktualisieren» (AK2)', async () => {
    const c = await oeffne();
    c.querySelector('.db-overview-check-table').click();
    await ruhe();
    c.querySelector('.db-consistency-adopt').click();
    await ruhe();
    expect(bestand.auftraege.map((a) => a.karteikarte)).toEqual([{ aufnehmen: DOKUMENT }]);
    expect(zahl(c)).toContain('4');
  });

  it('nennt die neue Zahl auch mit den Meldungen des Index vor und nach der Antwort (AK2, Betriebsfall)', async () => {
    bestand.beobachter = true;
    const c = await oeffne();
    c.querySelector('.db-overview-new-card').click();
    await new Promise((r) => setTimeout(r, 300));
    await ruhe();
    expect(bestand.karten).toBe(4);
    expect(zahl(c)).toContain('4');
    // Eine Anfrage beim Öffnen, eine nach dem Handgriff, keine je Meldung.
    expect(bestand.anfragen).toBe(2);
  });

  it('Gegenprobe: Erneutes Öffnen der Seite nennt die neue Zahl', async () => {
    const c = await oeffne();
    c.querySelector('.db-overview-new-card').click();
    await ruhe();
    expect(zahl(await oeffne())).toContain('4');
  });

  it('Gegenprobe: Eine Änderung von außen löst keine Anfrage aus (AK3)', async () => {
    const c = await oeffne();
    const vorher = bestand.anfragen;
    bestand.karten = 9;
    indexMeldungen.forEach((fn) => fn({}));
    await ruhe();
    expect(indexMeldungen.length).toBeGreaterThan(0);
    expect(bestand.anfragen).toBe(vorher);
    expect(zahl(c)).toContain('3');
  });

  it('Gegenprobe: Ein abgewiesenes Anlegen lässt die Zahl stehen und nennt den Grund', async () => {
    bestand.ok = false;
    const c = await oeffne();
    c.querySelector('.db-overview-new-card').click();
    await ruhe();
    expect(zahl(c)).toContain('3');
    expect(document.body.textContent).toContain('liegt bereits ein Dokument «Grace»');
  });
});
