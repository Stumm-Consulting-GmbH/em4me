// @vitest-environment jsdom
// 4T-003135 (Epic 3E-000488): Gescheiterte Zuordnung in der Regal-Ansicht.
// Gemessen wird an der echten Seite (shelf-view.js): Die Knöpfe «Aufnehmen»
// und «Lösen» melden einen Fehlschlag mit Grund in der Statusleiste, und die
// Seite zeigt danach den frisch gelesenen Stand des Regals.
//
// Ersetzt sind die Brücke zum Hauptprozess, die Verwaltung der System-Seiten
// (reicht den Aufbau der Seite heraus) und die Statusleiste, die mitschreibt.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const lauf = vi.hoisted(() => ({ hinweise: [], seite: null }));

vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (key, opts) => lauf.hinweise.push({ key, ...opts }),
}));
vi.mock('../../../src/renderer/modules/app/system-pages.js', () => ({
  registerSystemPage: (seite) => {
    lauf.seite = seite;
  },
  openSystemPage: () => {},
  findSystemTabAcrossPanes: () => ({ paneIdx: 0 }),
}));

const ansicht = () => ({
  shelfDir: 'C:/regal',
  shelfTitle: 'Mein Regal',
  books: [{ dirName: 'fehlt', title: 'Fehlendes Buch', missing: true }],
  unassigned: [{ dirName: 'neu', title: 'Neues Buch', bookDir: 'C:/regal/neu', chapters: 2 }],
});

window.api.shelves = {
  ...window.api.shelves,
  onOpenPage: () => {},
  onStateChanged: () => {},
  getState: async () => ({ active: false }),
  getViewData: vi.fn(async () => ({ ok: true, view: ansicht() })),
  assignBook: vi.fn(),
  unassignBook: vi.fn(),
};

const { initShelfViewPage } = await import('../../../src/renderer/modules/books/shelf-view.js');
initShelfViewPage();

const flaeche = document.createElement('div');
document.body.appendChild(flaeche);

// Die Meldung lädt die Statusleiste zur Laufzeit (schreib-meldung.js); erst
// nach diesem Import ist eine Zusicherung «ohne Meldung» aussagekräftig.
const ruhe = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
  await import('../../../src/renderer/modules/views/views.js');
  await new Promise((r) => setTimeout(r, 0));
};
const knopf = (text) =>
  [...flaeche.querySelectorAll('button.shelf-view-action')].find((k) => k.textContent === text);
const fehlerHinweise = () => lauf.hinweise.filter((h) => h.error).map((h) => h.text);
const meldung = (stelle, grund) => `${de[stelle]} ${de[grund]}`;

beforeEach(async () => {
  lauf.hinweise.length = 0;
  window.api.shelves.assignBook = vi.fn(async () => ({ ok: true }));
  window.api.shelves.unassignBook = vi.fn(async () => ({ ok: true }));
  lauf.seite.onOpen();
  lauf.seite.mount(flaeche);
  await ruhe();
  window.api.shelves.getViewData.mockClear();
});

describe('Regal-Ansicht: gescheiterte Zuordnung wird gemeldet (4T-003135)', () => {
  it('Aufnehmen scheitert: Meldung mit Grund, die Seite liest den Stand neu', async () => {
    window.api.shelves.assignBook = vi.fn(async () => ({ ok: false, error: 'busy' }));
    knopf(de['shelfView.assignAction']).click();
    await ruhe();
    expect(window.api.shelves.assignBook).toHaveBeenCalledWith('neu');
    expect(fehlerHinweise()).toEqual([meldung('shelfView.assignFailed', 'save.writeBusyFile')]);
    expect(window.api.shelves.getViewData).toHaveBeenCalledTimes(1);
    expect(knopf(de['shelfView.assignAction'])).toBeTruthy();
  });

  it('Lösen scheitert: Meldung mit Grund, die Seite liest den Stand neu', async () => {
    window.api.shelves.unassignBook = vi.fn(async () => ({ ok: false, error: 'collision' }));
    knopf(de['shelfView.unassignAction']).click();
    await ruhe();
    expect(window.api.shelves.unassignBook).toHaveBeenCalledWith('fehlt');
    expect(fehlerHinweise()).toEqual([meldung('shelfView.unassignFailed', 'save.writeCollision')]);
    expect(window.api.shelves.getViewData).toHaveBeenCalledTimes(1);
  });

  it('der Aufruf wirft oder nennt einen unbekannten Grund: allgemeiner Grund', async () => {
    window.api.shelves.assignBook = vi.fn(async () => {
      throw new Error('Brücke weg');
    });
    knopf(de['shelfView.assignAction']).click();
    await ruhe();
    window.api.shelves.unassignBook = vi.fn(async () => ({ ok: false, error: 'write-failed' }));
    knopf(de['shelfView.unassignAction']).click();
    await ruhe();
    expect(fehlerHinweise()).toEqual([
      meldung('shelfView.assignFailed', 'save.writeOther'),
      meldung('shelfView.unassignFailed', 'save.writeOther'),
    ]);
  });

  // 4T-003227: Eine fachliche Ablehnung ist kein gescheitertes Schreiben.
  it.each([
    ['assignBook', 'assign', 'not-a-book', 'shelfView.rejectedNotABook'],
    ['assignBook', 'assign', 'unknown-dir', 'shelfView.rejectedFolderMissing'],
    ['assignBook', 'assign', 'duplicate-book', 'shelfView.rejectedDuplicate'],
    ['unassignBook', 'unassign', 'unknown-book', 'shelfView.rejectedNotInShelf'],
    ['unassignBook', 'unassign', 'no-shelf', 'shelfView.noShelf'],
    ['unassignBook', 'unassign', 'invalid', 'shelf.invalidSettingsMessage'],
    ['assignBook', 'assign', 'invalid-name', 'shelf.createInvalidNameMessage'],
  ])('%s: fachliche Ablehnung (%s, %s) nennt ihren Grund', async (kanal, weg, error, grund) => {
    window.api.shelves[kanal] = vi.fn(async () => ({ ok: false, error }));
    knopf(de[`shelfView.${weg}Action`]).click();
    await ruhe();
    expect(de[grund]).toBeTruthy();
    expect(fehlerHinweise()).toEqual([meldung(`shelfView.${weg}Failed`, grund)]);
  });

  it('Wächter: gelungenes Aufnehmen und Lösen bleiben ohne Meldung', async () => {
    knopf(de['shelfView.assignAction']).click();
    knopf(de['shelfView.unassignAction']).click();
    await ruhe();
    expect(window.api.shelves.assignBook).toHaveBeenCalledTimes(1);
    expect(window.api.shelves.unassignBook).toHaveBeenCalledTimes(1);
    expect(lauf.hinweise).toEqual([]);
  });
});
