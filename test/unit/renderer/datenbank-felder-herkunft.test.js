// @vitest-environment jsdom
// 4T-002772 (Epic 3E-000269, E7): Die Herkunft aus dem Paket auf der
// Übersichts-Seite der Datenbank — die Zeile «Herkunft» im Steckbrief aus der
// Angabe `paket` der Auskunft, die Kennzeichnung «geliefert» in der Feld-Liste
// und der Satz in den Vorschauen von Umbenennen, Typ-Wechsel und Löschen eines
// gelieferten Feldes, je mit Gegenprobe am lokalen Feld.
//
// **Aufbau der Seite wie in `datenbank-felder-abschnitt.test.js`** (Bestands-
// Markup, Kanal-Doppel, Lebenszyklus); den Kanal und die Merk-Datei selbst prüft
// `test/unit/paket-anker.test.js`.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { DB_ORIGIN_KEY, DB_ORIGIN_PACKAGE } from '../../../src/shared/database/table-definition.js';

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

// «title» und «pages» stammen aus dem Paket, «author» ist lokal hinzugekommen.
const FELDER = [
  { name: 'title', type: 'string', [DB_ORIGIN_KEY]: DB_ORIGIN_PACKAGE },
  { name: 'author', type: 'string' },
  { name: 'pages', type: 'number', [DB_ORIGIN_KEY]: DB_ORIGIN_PACKAGE },
];
window.api.databaseTable = vi.fn(async () => ({
  gefunden: true,
  istTabelle: true,
  fields: FELDER,
}));
let vorschau = null;
window.api.databaseSchemaVorschau = vi.fn(async () => vorschau);
window.api.databaseSchemaAusfuehren = vi.fn(async () => null);

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const seite = await import('../../../src/renderer/modules/database/datenbank-uebersicht-seite.js');
const systemPages = await import('../../../src/renderer/modules/app/system-pages.js');
const helfer = await import('../../../src/renderer/modules/database/datenbank-bereich.js');

const SATZ =
  'Dieses Feld stammt aus dem Paket. Eine spätere Aktualisierung des Pakets wird diese Änderung melden.';
const LEER_VORSCHAU = { fundstellen: [], moeglicheFundstellen: [], unlesbar: [] };

async function warte() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

function auskunft(zusatz = {}) {
  return {
    status: 'ready',
    istDatenbankBereich: true,
    steckbrief: { name: 'Bibliothek' },
    tabellen: [{ name: 'Library', path: '/db/Library.md', felder: 3, hints: [] }],
    hints: [],
    ...zusatz,
  };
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
  antwort = auskunft();
  const container = await baue();
  container.querySelector('.db-overview-fields').click();
  await warte();
  return container;
}

// Der Wert der Zeile mit der Beschriftung «Herkunft», oder null ohne Zeile.
function herkunftsZeile(container) {
  const zeile = [...container.querySelectorAll('.db-overview-row')].find(
    (z) => z.querySelector('.db-overview-row-label').textContent === 'Herkunft',
  );
  return zeile ? zeile.querySelector('.db-overview-row-value').textContent : null;
}

function datumLokal(zeitpunkt) {
  return new Date(zeitpunkt).toLocaleString(i18n.intlLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

beforeEach(() => {
  helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
  vorschau = null;
  window.api.databaseTable.mockClear();
  window.api.databaseSchemaVorschau.mockClear();
});

describe('Steckbrief: Zeile «Herkunft» (4T-002772, E7)', () => {
  it('nennt Paket, Fassung, Stand und Zeitpunkt des Einlesens', async () => {
    antwort = auskunft({
      paket: {
        name: 'Bibliothek',
        version: '2.1',
        revision: 3,
        importedAt: '2026-11-22T14:30:00Z',
      },
    });
    const container = await baue();
    expect(herkunftsZeile(container)).toBe(
      `Eingelesen aus dem Paket «Bibliothek», Fassung 2.1 (Stand 3), am ${datumLokal('2026-11-22T14:30:00Z')}`,
    );
  });

  it('nennt ohne Versions-Text den Stand allein', async () => {
    antwort = auskunft({
      paket: { name: 'Bibliothek', version: null, revision: 1, importedAt: '2026-11-22T14:30:00Z' },
    });
    const container = await baue();
    expect(herkunftsZeile(container)).toBe(
      `Eingelesen aus dem Paket «Bibliothek», Stand 1, am ${datumLokal('2026-11-22T14:30:00Z')}`,
    );
  });

  it('sagt bei unlesbarer Merk-Datei, dass die Angaben nicht lesbar sind', async () => {
    antwort = auskunft({ paket: null, paketUnlesbar: true });
    const container = await baue();
    expect(herkunftsZeile(container)).toBe('Die Angaben zum eingelesenen Paket sind nicht lesbar.');
  });

  it('zeigt ohne eingelesenes Paket keine Zeile', async () => {
    antwort = auskunft({ paket: null });
    const container = await baue();
    expect(herkunftsZeile(container)).toBeNull();
  });
});

describe('Feld-Liste: Kennzeichnung «geliefert» (4T-002772, E7)', () => {
  it('kennzeichnet allein die Felder aus dem Paket, mit erklärendem Titel', async () => {
    const container = await oeffneFelder();
    const zeilen = [...container.querySelectorAll('.db-fields-row')];
    const marken = zeilen.map((z) => z.querySelector('.db-fields-origin'));
    expect(marken.map((m) => (m ? m.textContent : null))).toEqual(['geliefert', null, 'geliefert']);
    expect(marken[0].title).toBe('Dieses Feld stammt aus dem eingelesenen Paket.');
  });
});

describe('Vorschau: Satz zur Herkunft (4T-002772, E7)', () => {
  const waehle = (c, sel, wert) => {
    const feld = c.querySelector(sel);
    feld.value = wert;
    feld.dispatchEvent(new Event(feld.tagName === 'SELECT' ? 'change' : 'input'));
  };
  const satz = (c) => {
    const p = c.querySelector('.db-fields-preview-origin');
    return p ? p.textContent : null;
  };

  async function umbenennen(index) {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-rename')[index].click();
    await warte();
    const name = container.querySelector('.db-fields-rename-name');
    name.value = 'neuerName';
    name.dispatchEvent(new Event('input'));
    vorschau = {
      ok: true,
      kartei: false,
      datensaetze: 2,
      dateien: ['Library.md'],
      ...LEER_VORSCHAU,
    };
    container.querySelector('.db-fields-rename-preview').click();
    await warte();
    return container;
  }

  async function typAendern(index) {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-change-type')[index].click();
    await warte();
    waehle(container, '.db-fields-type-new', 'date');
    await warte();
    vorschau = {
      ok: true,
      datensaetze: 2,
      dateien: ['Library.md'],
      typWechsel: {
        feld: FELDER[index].name,
        alt: FELDER[index].type,
        neu: 'date',
        ziel: null,
        entfallen: [],
        ungueltig: 0,
        nichtAufloesbar: 0,
        verweisBeginnt: false,
        verweisEndet: false,
      },
    };
    container.querySelector('.db-fields-type-preview-open').click();
    await warte();
    return container;
  }

  async function loeschen(index) {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-delete')[index].click();
    await warte();
    vorschau = {
      ok: true,
      datensaetze: 2,
      dateien: ['Library.md'],
      loeschen: {
        feld: FELDER[index].name,
        werte: 1,
        schluessel: false,
        anzeige: false,
        entfallen: [],
      },
      ...LEER_VORSCHAU,
    };
    container.querySelector('.db-fields-delete-preview-open').click();
    await warte();
    return container;
  }

  it('nennt beim Umbenennen eines gelieferten Feldes die spätere Meldung, beim lokalen nicht', async () => {
    const geliefert = await umbenennen(2);
    expect(geliefert.querySelector('.db-fields-preview')).not.toBeNull();
    expect(satz(geliefert)).toBe(SATZ);
    expect(geliefert.querySelector('.db-fields-confirm').disabled).toBe(false);
    helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
    const lokal = await umbenennen(1);
    expect(lokal.querySelector('.db-fields-preview')).not.toBeNull();
    expect(satz(lokal)).toBeNull();
  });

  it('nennt beim Typ-Wechsel eines gelieferten Feldes die spätere Meldung, beim lokalen nicht', async () => {
    const geliefert = await typAendern(0);
    expect(geliefert.querySelector('.db-fields-preview')).not.toBeNull();
    expect(satz(geliefert)).toBe(SATZ);
    helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
    const lokal = await typAendern(1);
    expect(lokal.querySelector('.db-fields-preview')).not.toBeNull();
    expect(satz(lokal)).toBeNull();
  });

  it('nennt beim Löschen eines gelieferten Feldes die spätere Meldung, beim lokalen nicht', async () => {
    const geliefert = await loeschen(2);
    expect(geliefert.querySelector('.db-fields-preview')).not.toBeNull();
    expect(satz(geliefert)).toBe(SATZ);
    helfer.verwirfDatenbankAuskunft({ bereichsWechsel: true });
    const lokal = await loeschen(1);
    expect(lokal.querySelector('.db-fields-preview')).not.toBeNull();
    expect(satz(lokal)).toBeNull();
  });

  it('nennt den Satz beim Setzen der Pflicht-Angabe eines gelieferten Feldes nicht', async () => {
    const container = await oeffneFelder();
    container.querySelectorAll('.db-fields-required')[0].click();
    await warte();
    vorschau = {
      ok: true,
      datensaetze: 2,
      dateien: ['Library.md'],
      neuRegelwidrig: 0,
      pflicht: { feld: 'title' },
    };
    container.querySelector('.db-fields-required-preview-open').click();
    await warte();
    expect(container.querySelector('.db-fields-preview')).not.toBeNull();
    expect(satz(container)).toBeNull();
  });
});
