// @vitest-environment jsdom
// 3E-000267, Zweitblick Runde 1 und 2: Der Abschnitt «Felder» der Übersichts-Seite
// unter Zeitversatz — eine Vorschau, die erst nach dem Wechsel der Tabelle eintrifft,
// zwei Klicks auf «Ausführen» und das Ergebnis einer Ausführung, das nach dem
// Tabellen-Wechsel eintrifft. Aus `datenbank-felder-abschnitt.test.js` herausgelöst,
// weil jene Datei ihr Zeilen-Budget erreicht hatte; der Aufbau der Seite ist derselbe
// (Bestands-Markup, Kanal-Doppel, Lebenszyklus), die Handgriffe selbst prüft jene Datei.
import { describe, it, expect, beforeEach, vi } from 'vitest';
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

let antwort = null;
window.api.databaseOverview = async () => antwort;
window.api.onBacklinksInvalidated = () => {};
window.api.getAreaDatabaseConfig = async () => ({ hasArea: true, overviewOnOpen: false });

const FELDER = [
  { name: 'title', type: 'string' },
  { name: 'author', type: 'string' },
  { name: 'pages', type: 'number' },
];
let felder = FELDER;
window.api.databaseTable = vi.fn(async () => ({
  gefunden: true,
  istTabelle: true,
  fields: felder,
}));
let vorschau = null;
let ausfuehrung = null;
window.api.databaseSchemaVorschau = vi.fn(async () => vorschau);
window.api.databaseSchemaAusfuehren = vi.fn(async () => ausfuehrung);

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const seite = await import('../../../src/renderer/modules/database/datenbank-uebersicht-seite.js');
const systemPages = await import('../../../src/renderer/modules/app/system-pages.js');
const helfer = await import('../../../src/renderer/modules/database/datenbank-bereich.js');

async function warte() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

async function baue() {
  const def = systemPages.systemPageById(seite.DATENBANK_UEBERSICHT_PAGE_ID);
  def.onOpen();
  const container = document.createElement('div');
  document.body.appendChild(container);
  def.mount(container);
  await warte();
  return container;
}

async function oeffneFelder() {
  antwort = {
    status: 'ready',
    istDatenbankBereich: true,
    steckbrief: { name: 'Bibliothek' },
    tabellen: [{ name: 'Library', path: '/db/Library.md', felder: 3, hints: [] }],
    hints: [],
  };
  const container = await baue();
  container.querySelector('.db-overview-fields').click();
  await warte();
  return container;
}

beforeEach(() => {
  helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
  felder = FELDER;
  vorschau = null;
  ausfuehrung = null;
  window.api.databaseTable.mockClear();
  window.api.databaseSchemaVorschau.mockClear();
  window.api.databaseSchemaAusfuehren.mockClear();
});

describe('Abschnitt «Felder»: verspätete Vorschau und Doppelklick (Zweitblick 3E-000267)', () => {
  async function oeffneZweiTabellen() {
    antwort = {
      status: 'ready',
      istDatenbankBereich: true,
      steckbrief: { name: 'Bibliothek' },
      tabellen: [
        { name: 'Library', path: '/db/Library.md', felder: 3, hints: [] },
        { name: 'Authors', path: '/db/Authors.md', felder: 3, hints: [] },
      ],
      hints: [],
    };
    const container = await baue();
    container.querySelectorAll('.db-overview-fields')[0].click();
    await warte();
    return container;
  }

  it('verwirft eine Vorschau, die erst nach dem Wechsel der Tabelle eintrifft, und führt die der neuen Tabelle aus', async () => {
    const container = await oeffneZweiTabellen();
    let gibAlteFrei;
    window.api.databaseSchemaVorschau.mockImplementationOnce(
      () => new Promise((fertig) => (gibAlteFrei = fertig)),
    );
    container.querySelectorAll('.db-fields-down')[0].click();
    await warte();
    container.querySelectorAll('.db-overview-fields')[1].click();
    await warte();
    expect(container.querySelector('.db-fields-subject').textContent).toBe(
      'Felder der Tabelle «Authors»',
    );
    vorschau = { ok: true, datensaetze: 5, dateien: ['Authors.md'] };
    container.querySelectorAll('.db-fields-up')[2].click();
    await warte();
    gibAlteFrei({ ok: true, datensaetze: 24, dateien: ['Library.md'] });
    await warte();
    expect(container.querySelector('.db-fields-preview-files').textContent).toBe(
      'Geschrieben werden: Authors.md',
    );
    ausfuehrung = { ok: true, geschriebeneDatensaetze: 5 };
    container.querySelector('.db-fields-confirm').click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).toHaveBeenCalledTimes(1);
    expect(window.api.databaseSchemaAusfuehren).toHaveBeenCalledWith({
      tabelle: '/db/Authors.md',
      schritt: { art: 'moveField', name: 'pages', richtung: 'up' },
      vorgabeUebernehmen: false,
    });
  });

  it('zeigt eine allein verspätete Vorschau der alten Tabelle nicht unter der neuen', async () => {
    const container = await oeffneZweiTabellen();
    let gibAlteFrei;
    window.api.databaseSchemaVorschau.mockImplementationOnce(
      () => new Promise((fertig) => (gibAlteFrei = fertig)),
    );
    container.querySelectorAll('.db-fields-down')[0].click();
    await warte();
    container.querySelectorAll('.db-overview-fields')[1].click();
    await warte();
    gibAlteFrei({ ok: true, datensaetze: 24, dateien: ['Library.md'] });
    await warte();
    expect(container.querySelector('.db-fields-preview')).toBeNull();
    expect(window.api.databaseSchemaAusfuehren).not.toHaveBeenCalled();
  });

  it('schickt bei zwei Klicks auf «Ausführen» den Auftrag nur einmal', async () => {
    const container = await oeffneFelder();
    vorschau = { ok: true, datensaetze: 2, dateien: ['Library.md'] };
    container.querySelectorAll('.db-fields-down')[0].click();
    await warte();
    ausfuehrung = { ok: true, geschriebeneDatensaetze: 2 };
    const bestaetigen = container.querySelector('.db-fields-confirm');
    bestaetigen.click();
    bestaetigen.click();
    await warte();
    expect(window.api.databaseSchemaAusfuehren).toHaveBeenCalledTimes(1);
  });

  it('meldet das Ergebnis einer Ausführung auch nach dem Wechsel der Tabelle und lädt die alte Tabelle nicht neu', async () => {
    // Zweitblick, Runde 2: Eine Abweisung, die erst nach dem Tabellen-Wechsel eintrifft,
    // darf nicht verloren gehen; die alte Tabelle wird dabei nicht neu geladen.
    const container = await oeffneZweiTabellen();
    const { abweisungsText } =
      await import('../../../src/renderer/modules/database/felder-abschnitt.js');
    vorschau = { ok: true, datensaetze: 24, dateien: ['Library.md'] };
    container.querySelectorAll('.db-fields-down')[0].click();
    await warte();
    let gibFrei;
    window.api.databaseSchemaAusfuehren.mockImplementationOnce(
      () => new Promise((fertig) => (gibFrei = fertig)),
    );
    container.querySelector('.db-fields-confirm').click();
    await warte();
    container.querySelectorAll('.db-overview-fields')[1].click();
    await warte();
    const ladungen = window.api.databaseTable.mock.calls.length;
    const abweisung = { ok: false, code: 'schemaZellenNichtSchreibbar' };
    gibFrei(abweisung);
    await warte();
    expect(container.querySelector('.db-fields-subject').textContent).toBe(
      'Felder der Tabelle «Authors»',
    );
    expect(container.querySelector('.db-fields-message').textContent).toBe(
      `Library: ${abweisungsText(abweisung)}`,
    );
    expect(window.api.databaseTable.mock.calls.length).toBe(ladungen);
  });
});

// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117).
describe('Abschnitt «Felder»: eine Datei, die nur dem Namen nach zur Tabelle gehört', () => {
  it('nennt in der Meldung die Datei', async () => {
    const container = await oeffneFelder();
    const datei = 'Library•part-00002.md';
    vorschau = { ok: false, code: 'schemaTeilPasstNicht', tabelle: 'Library.md', datei };
    container.querySelectorAll('.db-fields-down')[0].click();
    await warte();
    expect(container.querySelector('.db-fields-message').textContent).toBe(
      de['database.fields.error.schemaTeilPasstNicht'].replace('{datei}', datei),
    );
  });
});
