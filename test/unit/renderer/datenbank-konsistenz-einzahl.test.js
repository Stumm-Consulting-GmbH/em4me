// @vitest-environment jsdom
// 4T-002696: Die Zusammenfassung der Konsistenz-Prüfung steht bei genau einer
// Tabelle, einem Datensatz und einem Befund in der Einzahl.
//
// Gemessen wird der gezeichnete Satz der Übersicht in allen fünf Sprachen;
// gestellt sind allein die Kanäle des Haupt-Prozesses.
import { describe, it, expect, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import en from '../../../src/i18n/en.json';
import es from '../../../src/i18n/es.json';
import fr from '../../../src/i18n/fr.json';
import it_ from '../../../src/i18n/it.json';

const KATALOG = { de, en, es, fr, it: it_ };
global.fetch = vi.fn(async (url) => ({
  ok: true,
  json: async () => KATALOG[String(url).match(/(\w\w)\.json/)[1]],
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

const TABELLE = 'C:/Bereich/Autoren.md';
window.api.databaseOverview = async () => ({
  status: 'ready',
  istDatenbankBereich: true,
  steckbrief: { name: 'Verlag' },
  tabellen: [{ name: 'Autoren', path: TABELLE, storage: 'table', felder: 2, hints: [] }],
  hints: [],
});
let zahlen;
window.api.databaseKonsistenz = async () => ({
  status: 'ready',
  dauerMs: 7,
  tabellen: Array.from({ length: zahlen.tabellen }, (_, i) => ({
    name: `T${i}`,
    datensaetze: i === 0 ? zahlen.datensaetze : 0,
    befunde: 0,
  })),
  befunde: Array.from({ length: zahlen.befunde }, () => ({
    code: 'konsistenzKarteiOhneKennung',
    tabelle: 'Autoren',
    pfad: TABELLE,
    datei: 'C:/Bereich/Notiz.md',
    id: null,
  })),
});
window.api.onBacklinksInvalidated = () => {};
window.api.getAreaDatabaseConfig = async () => ({ hasArea: true, overviewOnOpen: false });

const i18n = await import('../../../src/renderer/i18n.js');
const seite = await import('../../../src/renderer/modules/database/datenbank-uebersicht-seite.js');
const systemPages = await import('../../../src/renderer/modules/app/system-pages.js');

const ruhe = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};

async function satz(sprache, tabellen, datensaetze, befunde) {
  zahlen = { tabellen, datensaetze, befunde };
  await i18n.loadTranslations(sprache);
  const def = systemPages.systemPageById(seite.DATENBANK_UEBERSICHT_PAGE_ID);
  def.onOpen();
  const container = document.createElement('div');
  document.body.appendChild(container);
  def.mount(container);
  await ruhe();
  container.querySelector('.db-overview-check').click();
  await ruhe();
  const text = container.querySelector('.db-consistency-summary').textContent;
  container.remove();
  return text;
}

// Je Sprache: Einzahl und Mehrzahl von Tabelle, Datensatz und Befund.
const WORTE = {
  de: [
    ['Tabelle', 'Tabellen'],
    ['Datensatz', 'Datensätzen'],
    ['Befund', 'Befunde'],
  ],
  en: [
    ['table', 'tables'],
    ['record', 'records'],
    ['finding', 'findings'],
  ],
  es: [
    ['tabla', 'tablas'],
    ['registro', 'registros'],
    ['hallazgo', 'hallazgos'],
  ],
  fr: [
    ['table', 'tables'],
    ['enregistrement', 'enregistrements'],
    ['constat', 'constats'],
  ],
  it: [
    ['tabella', 'tabelle'],
    ['record', 'record'],
    ['rilievo', 'rilievi'],
  ],
};
const wortNach = (text, zahl) =>
  [...text.matchAll(new RegExp(`\\b${zahl} (\\p{L}+)`, 'gu'))].map((t) => t[1]);

describe('Konsistenz-Prüfung: Wortform der Zusammenfassung (4T-002696)', () => {
  for (const [sprache, worte] of Object.entries(WORTE)) {
    it(`${sprache}: je eins steht in der Einzahl`, async () => {
      const text = await satz(sprache, 1, 1, 1);
      expect(wortNach(text, 1)).toEqual(worte.map((w) => w[0]));
    });
    it(`${sprache}: je zwei steht in der Mehrzahl (Gegenprobe)`, async () => {
      const text = await satz(sprache, 2, 2, 2);
      expect(wortNach(text, 2)).toEqual(worte.map((w) => w[1]));
    });
  }
  it('de: gemischte Zahlen richten sich je Wort nach ihrer Zahl', async () => {
    const text = await satz('de', 1, 2, 1);
    expect(wortNach(text, 1)).toEqual(['Tabelle', 'Befund']);
    expect(wortNach(text, 2)).toEqual(['Datensätzen']);
  });
  it('de: 0 steht wie im übrigen Bestand in der Mehrzahl', async () => {
    expect(await satz('de', 0, 0, 0)).toBe(
      'Geprüft in 7 ms: 0 Tabellen mit 0 Datensätzen, 0 Befunde.',
    );
  });
  // Der Satz in der Mehrzahl behält seinen bisherigen Wortlaut.
  for (const [sprache, erwartet] of Object.entries({
    de: 'Geprüft in 7 ms: 2 Tabellen mit 3 Datensätzen, 4 Befunde.',
    en: 'Checked in 7 ms: 2 tables with 3 records, 4 findings.',
    es: 'Comprobado en 7 ms: 2 tablas con 3 registros, 4 hallazgos.',
    fr: 'Contrôlé en 7 ms : 2 tables avec 3 enregistrements, 4 constats.',
    it: 'Verificato in 7 ms: 2 tabelle con 3 record, 4 rilievi.',
  })) {
    it(`${sprache}: der Satz in der Mehrzahl bleibt unverändert`, async () => {
      expect(await satz(sprache, 2, 3, 4)).toBe(erwartet);
    });
  }
});
