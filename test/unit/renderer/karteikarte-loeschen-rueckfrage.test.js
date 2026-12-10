// 4T-003018 (Bündel 3E-000462): Löschen einer Karteikarte mit ungespeicherten
// Änderungen.
//
// Bis 4T-003018 speicherte der Lösch-Weg geänderte Reiter einer Karteikarte
// ohne Rückfrage und schloss sie nach dem angenommenen Lösch-Auftrag ohne
// Prüfung; was dazwischen eingegeben wurde, ging verloren. Gemessen wird hier
// die Abfolge aus Rückfrage, Speichern, Lösch-Auftrag und Schließen samt den
// Reitern danach. Die Rückfrage selbst ist die bestehende Schließen-Rückfrage
// (`bestaetigeAufgabeDesInhalts`) und hat eigene Prüfungen; hier zählt, dass
// und wann sie kommt und was ihre Antwort bewirkt.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const ablauf = [];
const hinweise = [];
const zustand = { panes: [{ tabs: [] }], untitledCounter: 1 };
let antwort = 'save';
let ergebnis;
// Wird während des Lösch-Auftrags ausgeführt: späte Eingabe des Anwenders.
let waehrendDesLoeschens = null;

vi.mock('../../../src/renderer/i18n.js', () => ({
  t: (key) => key,
  currentDictionary: () => ({}),
}));

vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (key, opts = {}) => hinweise.push({ key, error: !!opts.error }),
}));

vi.mock('../../../src/renderer/modules/app/api.js', () => ({
  api: {
    areaConfirmTrashFile: async () => true,
    areaIstKarteikarte: async () => true,
    areaTrashFile: async () => {
      ablauf.push('loeschen');
      if (waehrendDesLoeschens) waehrendDesLoeschens();
      return ergebnis;
    },
  },
}));

// Der frühere Weg: Sichern ohne Rückfrage. Bleibt gemockt, damit ein Rückfall
// in der Abfolge sichtbar wird statt im Dateisystem.
vi.mock('../../../src/renderer/modules/views/file-actions.js', () => ({
  sichereOffeneReiter: async () => {
    ablauf.push('sichern-ohne-rueckfrage');
    return true;
  },
}));

vi.mock('../../../src/renderer/modules/app/app-state.js', () => ({
  get state() {
    return zustand;
  },
  withDialog: (fn) => fn(),
}));

vi.mock('../../../src/renderer/modules/tabs/tabs.js', () => ({
  // Die Schließen-Rückfrage: nur bei geändertem Reiter, Antwort aus dem Fall.
  bestaetigeAufgabeDesInhalts: async (p, i) => {
    const tab = zustand.panes[p].tabs[i];
    if (!tab.dirty) return true;
    ablauf.push(`rueckfrage-${antwort}`);
    if (antwort === 'cancel') return false;
    if (antwort === 'save') {
      ablauf.push('speichern');
      tab.originalContent = tab.content;
      tab.dirty = false;
    }
    return true;
  },
  closeTab: async (p, i, optionen = {}) => {
    ablauf.push(optionen.skipDirtyCheck ? 'schliessen-ohne-abfrage' : 'schliessen');
    zustand.panes[p].tabs.splice(i, 1);
    return true;
  },
}));

// Das Lösen eines Reiters von der gelöschten Datei: Gegenstand ist hier, dass
// es für den späten Fall gerufen wird; was es am Reiter tut, prüft seine eigene
// Prüfdatei.
vi.mock('../../../src/renderer/modules/tabs/tab-ersetzen.js', () => ({
  loeseReiterVonGeloeschterDatei: (tab) => {
    ablauf.push('als-unbenannt-offen');
    tab.path = null;
    return true;
  },
}));

const { trashFileAtPath } = await import('../../../src/renderer/modules/views/file-trash.js');

const KARTE = 'C:\\Bereich\\Authors\\Umberto Eco.md';
const ANGENOMMEN = { ok: true, path: KARTE, datenbank: true };
const ABGEWIESEN = {
  ok: false,
  error: 'database',
  datenbank: {
    ok: false,
    code: 'auftragPruefBefund',
    lagen: [{ code: 'auftragPruefBefund', naht: { code: 'regelLoeschenAbhaengige' } }],
  },
};

function geaenderterReiter() {
  return { path: KARTE, content: 'neu', originalContent: 'alt', dirty: true };
}

beforeEach(() => {
  ablauf.length = 0;
  hinweise.length = 0;
  zustand.panes = [{ tabs: [geaenderterReiter()] }];
  antwort = 'save';
  ergebnis = ANGENOMMEN;
  waehrendDesLoeschens = null;
});

describe('Löschen einer geänderten Karteikarte (4T-003018)', () => {
  it('fragt vor dem Speichern und speichert nur auf «Speichern» (AK1)', async () => {
    await trashFileAtPath(KARTE, 'Umberto Eco.md');

    expect(ablauf).toEqual(['rueckfrage-save', 'speichern', 'loeschen', 'schliessen-ohne-abfrage']);
    expect(zustand.panes[0].tabs).toEqual([]);
  });

  it('speichert auf «Verwerfen» nichts und löscht (AK1)', async () => {
    antwort = 'discard';

    await trashFileAtPath(KARTE, 'Umberto Eco.md');

    expect(ablauf).toEqual(['rueckfrage-discard', 'loeschen', 'schliessen-ohne-abfrage']);
    expect(zustand.panes[0].tabs).toEqual([]);
  });

  it('löscht auf «Abbrechen» nicht und lässt das Dokument mit Änderungen offen (AK2)', async () => {
    antwort = 'cancel';

    await trashFileAtPath(KARTE, 'Umberto Eco.md');

    expect(ablauf).toEqual(['rueckfrage-cancel']);
    expect(zustand.panes[0].tabs).toEqual([geaenderterReiter()]);
  });

  it('fragt bei einem ungeänderten Reiter nicht', async () => {
    zustand.panes = [
      { tabs: [{ path: KARTE, content: 'alt', originalContent: 'alt', dirty: false }] },
    ];

    await trashFileAtPath(KARTE, 'Umberto Eco.md');

    expect(ablauf).toEqual(['loeschen', 'schliessen-ohne-abfrage']);
  });

  it('fragt je geändertem Reiter in jeder Spalte', async () => {
    zustand.panes = [{ tabs: [geaenderterReiter()] }, { tabs: [geaenderterReiter()] }];

    await trashFileAtPath(KARTE, 'Umberto Eco.md');

    expect(ablauf.filter((s) => s.startsWith('rueckfrage'))).toHaveLength(2);
    expect(zustand.panes.map((p) => p.tabs.length)).toEqual([0, 0]);
  });

  it('lässt bei einer Abweisung den Reiter offen, mit gespeichertem Stand', async () => {
    ergebnis = ABGEWIESEN;

    await trashFileAtPath(KARTE, 'Umberto Eco.md');

    expect(ablauf).toEqual(['rueckfrage-save', 'speichern', 'loeschen']);
    expect(zustand.panes[0].tabs).toHaveLength(1);
    expect(hinweise.map((h) => h.key)).toEqual(['areaPanel.deleteRefused']);
  });

  it('verliert keine Eingabe nach der Rückfrage: der Reiter bleibt als unbenanntes Dokument (AK3)', async () => {
    antwort = 'discard';
    waehrendDesLoeschens = () => {
      zustand.panes[0].tabs[0].content = 'neu und noch mehr';
    };

    await trashFileAtPath(KARTE, 'Umberto Eco.md');

    expect(ablauf).toEqual(['rueckfrage-discard', 'loeschen', 'als-unbenannt-offen']);
    expect(zustand.panes[0].tabs).toHaveLength(1);
    expect(zustand.panes[0].tabs[0].content).toBe('neu und noch mehr');
    expect(zustand.panes[0].tabs[0].path).toBeNull();
    expect(hinweise.map((h) => h.key)).toEqual(['areaPanel.deleteKeptUnsaved']);
  });

  it('erkennt späte Eingaben auch in einem Reiter, der bei der Rückfrage ungeändert war (AK3)', async () => {
    zustand.panes = [
      { tabs: [{ path: KARTE, content: 'alt', originalContent: 'alt', dirty: false }] },
    ];
    waehrendDesLoeschens = () => {
      const tab = zustand.panes[0].tabs[0];
      tab.content = 'alt und neu';
      tab.dirty = true;
    };

    await trashFileAtPath(KARTE, 'Umberto Eco.md');

    expect(ablauf).toEqual(['loeschen', 'als-unbenannt-offen']);
    expect(zustand.panes[0].tabs[0].content).toBe('alt und neu');
  });
});
