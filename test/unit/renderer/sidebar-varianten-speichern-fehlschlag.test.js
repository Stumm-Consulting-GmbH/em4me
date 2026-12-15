// @vitest-environment jsdom
// 4T-003135 (Epic 3E-000488): Gescheitertes Speichern der Sidebar-Varianten.
// Gemessen wird am echten Modul (sidebar-variants.js) für beide Listen: die
// globale Liste im Einstellungs-Speicher und die Liste des Bereichs in der
// Bereichsdatei. Je Aktion (Anlegen, Umbenennen, Überschreiben, Löschen): Ein
// Fehlschlag wird mit Grund gemeldet, und die Liste im Fenster bleibt, wie
// sie gespeichert ist.
//
// Ersetzt sind die Brücke zum Hauptprozess, der Schreibweg der Einstellungen
// (antwortet wahlweise mit Abweisung), die Statusleiste, die mitschreibt, und
// der Namens-Dialog.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

// `folge` gibt die Antworten der nächsten Schreib-Aufträge einzeln vor (ein
// Fehler-Objekt wird geworfen); ist sie leer, gilt `angenommen`.
const lauf = vi.hoisted(() => ({ hinweise: [], angenommen: true, geschrieben: [], folge: [] }));

vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (key, opts) => lauf.hinweise.push({ key, ...opts }),
  persistSetting: async (key, value) => {
    lauf.geschrieben.push({ key, value });
    if (lauf.folge.length === 0) return lauf.angenommen;
    const antwort = lauf.folge.shift();
    if (antwort instanceof Error) throw antwort;
    return antwort;
  },
  isAllEmpty: () => false,
}));
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showNameInputDialog: async () => null,
}));

// Die Menü-Meldung jeder Listen-Änderung geht an den Hauptprozess.
window.api.reportMenuState = () => {};

const varianten = await import('../../../src/renderer/modules/sidebar-variants.js');

// Die Meldung kommt über einen Laufzeit-Import der Statusleiste und steht
// einen Takt nach dem Aufruf; gelesen wird deshalb erst nach diesem Takt.
async function nachMeldungen() {
  await import('../../../src/renderer/modules/views/views.js');
  await new Promise((r) => setTimeout(r, 0));
}
const fehlerHinweise = () => lauf.hinweise.filter((h) => h.error).map((h) => h.text);
const meldung = (grund) => `${de['sidebarVariants.saveFailed']} ${de[grund]}`;
const namen = (liste) => liste.map((v) => v.name);
const eintrag = (name) => ({
  id: `id-${name}`,
  name,
  layout: { spalten: [['notes']] },
  visibility: { notes: [true, false] },
});

let bereichsAntwort;

beforeEach(async () => {
  lauf.hinweise.length = 0;
  lauf.geschrieben.length = 0;
  lauf.folge.length = 0;
  lauf.angenommen = true;
  bereichsAntwort = null;
  varianten.setGlobalVariantsFromBroadcast([eintrag('Schreiben')]);
  window.api.sidebarVariantsGetConfig = async () => ({
    hasArea: true,
    areaName: 'Roman',
    config: [eintrag('Lesen')],
  });
  // Ohne gesetzte Antwort nimmt der Bereich die Liste an und gibt sie zurück.
  window.api.sidebarVariantsSetAreaConfig = vi.fn(async (liste) => {
    if (bereichsAntwort instanceof Error) throw bereichsAntwort;
    return bereichsAntwort || { ok: true, config: liste };
  });
  await varianten.refreshAreaVariants();
});

describe('Sidebar-Varianten: gescheitertes Speichern wird gemeldet (4T-003135)', () => {
  it('global, Anlegen scheitert: Meldung, die Liste bleibt ohne den neuen Eintrag', async () => {
    lauf.angenommen = false;
    expect(await varianten.saveGlobalVariant('Neu')).toBeNull();
    await vi.waitFor(() => expect(fehlerHinweise()).toEqual([meldung('save.writeOther')]));
    expect(namen(varianten.getGlobalVariants())).toEqual(['Schreiben']);
    // Geschrieben werden sollte die Liste mit dem neuen Eintrag.
    expect(namen(lauf.geschrieben[0].value)).toEqual(['Schreiben', 'Neu']);
  });

  it('global, Anlegen unter bestehendem Namen scheitert: der Eintrag bleibt unverändert', async () => {
    lauf.angenommen = false;
    expect(await varianten.saveGlobalVariant('Schreiben')).toBeNull();
    await vi.waitFor(() => expect(fehlerHinweise()).toEqual([meldung('save.writeOther')]));
    expect(varianten.getGlobalVariants()[0].visibility).toEqual({ notes: [true, false] });
  });

  it('global, Umbenennen scheitert: Meldung, der alte Name bleibt', async () => {
    lauf.angenommen = false;
    expect(await varianten.renameGlobalVariant('id-Schreiben', 'Anders')).toBe(false);
    await vi.waitFor(() => expect(fehlerHinweise()).toEqual([meldung('save.writeOther')]));
    expect(namen(varianten.getGlobalVariants())).toEqual(['Schreiben']);
  });

  it('global, Überschreiben scheitert: Meldung, die Sichtbarkeit bleibt', async () => {
    lauf.angenommen = false;
    expect(await varianten.overwriteGlobalVariant('id-Schreiben')).toBe(false);
    await vi.waitFor(() => expect(fehlerHinweise()).toEqual([meldung('save.writeOther')]));
    expect(varianten.getGlobalVariants()[0].visibility).toEqual({ notes: [true, false] });
  });

  it('global, Löschen scheitert: Meldung, der Eintrag bleibt', async () => {
    lauf.angenommen = false;
    expect(await varianten.deleteGlobalVariant('id-Schreiben')).toBe(false);
    await vi.waitFor(() => expect(fehlerHinweise()).toEqual([meldung('save.writeOther')]));
    expect(namen(varianten.getGlobalVariants())).toEqual(['Schreiben']);
  });

  it('Wächter global: gelungene Aktionen ändern die Liste ohne Meldung', async () => {
    const neu = await varianten.saveGlobalVariant('Neu');
    expect(neu.name).toBe('Neu');
    expect(await varianten.renameGlobalVariant(neu.id, 'Neuer')).toBe(true);
    expect(await varianten.overwriteGlobalVariant('id-Schreiben')).toBe(true);
    expect(varianten.getGlobalVariants()[0].visibility).not.toEqual({ notes: [true, false] });
    expect(await varianten.deleteGlobalVariant('id-Schreiben')).toBe(true);
    expect(namen(varianten.getGlobalVariants())).toEqual(['Neuer']);
    expect(lauf.geschrieben).toHaveLength(4);
    await nachMeldungen();
    expect(lauf.hinweise).toEqual([]);
  });

  // 4T-003135 (Epic 3E-000488), Review: Seit die Liste erst nach dem Schreiben
  // gilt, verlor eine zweite Aktion, die vor dem Ende der ersten begann, die
  // erste Änderung. Die Aktionen der globalen Liste laufen deshalb nacheinander.
  it('global, zwei Aktionen ohne Warten dazwischen: beide Änderungen bleiben, im Fenster und im Geschriebenen', async () => {
    const erste = varianten.saveGlobalVariant('Erste');
    const zweite = varianten.saveGlobalVariant('Zweite');
    const [a, b] = await Promise.all([erste, zweite]);
    expect([a.name, b.name]).toEqual(['Erste', 'Zweite']);
    expect(namen(varianten.getGlobalVariants())).toEqual(['Schreiben', 'Erste', 'Zweite']);
    expect(lauf.geschrieben.map((g) => namen(g.value))).toEqual([
      ['Schreiben', 'Erste'],
      ['Schreiben', 'Erste', 'Zweite'],
    ]);
    await nachMeldungen();
    expect(lauf.hinweise).toEqual([]);
  });

  it('global, Umbenennen, Löschen und Anlegen überlappend: jede Aktion baut auf der vorigen auf', async () => {
    varianten.setGlobalVariantsFromBroadcast([eintrag('Schreiben'), eintrag('Lesen')]);
    const ergebnisse = await Promise.all([
      varianten.renameGlobalVariant('id-Schreiben', 'Anders'),
      varianten.deleteGlobalVariant('id-Lesen'),
      varianten.overwriteGlobalVariant('id-Schreiben'),
      varianten.saveGlobalVariant('Neu'),
    ]);
    expect(ergebnisse.slice(0, 3)).toEqual([true, true, true]);
    expect(ergebnisse[3].name).toBe('Neu');
    expect(namen(varianten.getGlobalVariants())).toEqual(['Anders', 'Neu']);
    expect(namen(lauf.geschrieben.at(-1).value)).toEqual(['Anders', 'Neu']);
  });

  it('global, Abweisung und Ausnahme in der Reihe halten die folgende Aktion nicht auf', async () => {
    lauf.folge.push(false, new Error('Speicher weg'), true);
    const erste = varianten.saveGlobalVariant('Erste');
    const zweite = varianten.saveGlobalVariant('Zweite');
    const dritte = varianten.saveGlobalVariant('Dritte');
    expect(await erste).toBeNull();
    await expect(zweite).rejects.toThrow('Speicher weg');
    expect((await dritte).name).toBe('Dritte');
    expect(namen(varianten.getGlobalVariants())).toEqual(['Schreiben', 'Dritte']);
    expect(namen(lauf.geschrieben.at(-1).value)).toEqual(['Schreiben', 'Dritte']);
    await vi.waitFor(() => expect(fehlerHinweise()).toEqual([meldung('save.writeOther')]));
  });

  it('Bereich, alle vier Aktionen scheitern: je eine Meldung mit Grund, die Liste bleibt', async () => {
    bereichsAntwort = { ok: false, error: 'busy', code: 'busy' };
    expect(await varianten.saveAreaVariant('Neu')).toBeNull();
    bereichsAntwort = { ok: false, error: 'collision', code: 'collision' };
    expect(await varianten.renameAreaVariant('id-Lesen', 'Anders')).toBe(false);
    bereichsAntwort = { ok: false, error: 'no-area' };
    expect(await varianten.overwriteAreaVariant('id-Lesen')).toBe(false);
    bereichsAntwort = new Error('Brücke weg');
    expect(await varianten.deleteAreaVariant('id-Lesen')).toBe(false);
    await vi.waitFor(() =>
      expect(fehlerHinweise()).toEqual([
        meldung('save.writeBusyFile'),
        meldung('save.writeCollision'),
        meldung('save.writeOther'),
        meldung('save.writeOther'),
      ]),
    );
    expect(namen(varianten.getAreaVariants())).toEqual(['Lesen']);
    expect(varianten.getAreaVariants()[0].visibility).toEqual({ notes: [true, false] });
  });

  it('Wächter Bereich: gelungenes Anlegen und Löschen bleiben ohne Meldung', async () => {
    expect((await varianten.saveAreaVariant('Neu')).name).toBe('Neu');
    expect(await varianten.deleteAreaVariant('id-Lesen')).toBe(true);
    expect(namen(varianten.getAreaVariants())).toEqual(['Neu']);
    await nachMeldungen();
    expect(lauf.hinweise).toEqual([]);
  });
});
