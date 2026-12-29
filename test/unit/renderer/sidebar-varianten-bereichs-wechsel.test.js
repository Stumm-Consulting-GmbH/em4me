// @vitest-environment jsdom
// 4T-003268 (Epic 3E-000500): Sidebar-Varianten des Bereichs beim
// Bereichs-Wechsel. Gemessen wird am echten Modul (sidebar-variants.js), drei
// Fehler einzeln:
//   1. Der Schreib-Befehl nannte seinen Bereich nicht; der Hauptprozess schrieb
//      in den Bereich, den das Fenster gerade zeigte.
//   2. Eine wegen des Wechsels verworfene Aktion endete ohne Meldung.
//   3. Das Neuladen lief neben der Schreib-Kette und konnte einen älteren Stand
//      über den geschriebenen legen.
//
// Ersetzt ist die Brücke zum Hauptprozess. Ihr Stellvertreter führt je Bereich
// eine Liste und den Bereich, den das Fenster zeigt. Einen Schreib-Befehl,
// dessen Marke nicht zu diesem Bereich gehört, weist er beim Eintreffen ab (wie
// `sidebarVariants:setAreaConfig`; dessen eigene Fälle stehen in
// test/unit/sidebar-varianten-bereichs-wechsel-hauptprozess.test.js). Einen
// Befehl ganz ohne Marke nimmt er an wie der Hauptprozess vor der Behebung und
// schreibt in den gezeigten Bereich; so wird sichtbar, wohin ein Befehl ohne
// Bereichs-Angabe geriete.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import { zusammensetzen } from '../../../scripts/i18n-fragmente.js';

const de = zusammensetzen('de').dict;

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const lauf = vi.hoisted(() => ({ hinweise: [] }));

vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (key, opts) => lauf.hinweise.push({ key, ...opts }),
  persistSetting: async () => true,
  isAllEmpty: () => false,
}));
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showNameInputDialog: async () => null,
}));

window.api.reportMenuState = () => {};

const varianten = await import('../../../src/renderer/modules/sidebar-variants.js');

const fehlerHinweise = () => lauf.hinweise.filter((h) => h.error).map((h) => h.text);
const WECHSEL_MELDUNG = `${de['sidebarVariants.saveFailed']} ${de['sidebarVariants.areaChanged']}`;
const namen = (liste) => liste.map((v) => v.name);
const eintrag = (name) => ({
  id: `id-${name}`,
  name,
  layout: { spalten: [['notes']] },
  visibility: { notes: [true, false] },
});

// Der Hauptprozess im Kleinen: zwei Bereiche, die gleich heißen, und der
// Bereich, den das Fenster zeigt.
const A = { rootPath: 'C:/Buecher/Roman', marke: 'marke-a' };
const B = { rootPath: 'D:/Archiv/Roman', marke: 'marke-b' };
let haupt;
// Hält die nächste Antwort eines Kanals zurück, bis der Prüffall sie freigibt.
let halteSchreiben;
let halteLesen;

function zurueckhalten() {
  const halter = { erreicht: false, frei: null };
  halter.warte = () =>
    new Promise((r) => {
      halter.erreicht = true;
      halter.frei = r;
    });
  return halter;
}

beforeEach(async () => {
  lauf.hinweise.length = 0;
  haupt = {
    fenster: A,
    listen: new Map([
      [A, [eintrag('Lesen')]],
      [B, [eintrag('Fremd')]],
    ]),
  };
  halteSchreiben = null;
  halteLesen = null;
  window.api.sidebarVariantsGetConfig = vi.fn(async () => {
    // Gelesen wird beim Eintreffen des Aufrufs, geantwortet gegebenenfalls später.
    const antwort = {
      ok: true,
      hasArea: true,
      areaName: 'Roman',
      rootPath: haupt.fenster.rootPath,
      areaToken: haupt.fenster.marke,
      config: haupt.listen.get(haupt.fenster).map((v) => ({ ...v })),
    };
    const halter = halteLesen;
    halteLesen = null;
    if (halter) await halter.warte();
    return antwort;
  });
  window.api.sidebarVariantsSetAreaConfig = vi.fn(async (liste, marke) => {
    // Entschieden wird beim Eintreffen, geantwortet gegebenenfalls später.
    const ziel = haupt.fenster;
    const passt = marke === undefined || marke === ziel.marke;
    const halter = halteSchreiben;
    halteSchreiben = null;
    if (halter) await halter.warte();
    if (!passt) return { ok: false, error: 'area-changed', code: 'area-changed' };
    haupt.listen.set(ziel, liste);
    return { ok: true, config: liste };
  });
  await varianten.refreshAreaVariants();
  window.api.sidebarVariantsGetConfig.mockClear();
});

describe('Sidebar-Varianten des Bereichs beim Bereichs-Wechsel (4T-003268)', () => {
  it('Fehler 1: jeder Schreib-Befehl nennt den Bereich, für den er gedacht ist', async () => {
    expect((await varianten.saveAreaVariant('Neu')).name).toBe('Neu');
    expect(await varianten.renameAreaVariant('id-Lesen', 'Anders')).toBe(true);
    expect(await varianten.overwriteAreaVariant('id-Lesen')).toBe(true);
    expect(await varianten.deleteAreaVariant('id-Lesen')).toBe(true);
    const marken = window.api.sidebarVariantsSetAreaConfig.mock.calls.map(([, marke]) => marke);
    expect(marken).toEqual(['marke-a', 'marke-a', 'marke-a', 'marke-a']);
  });

  it('Fehler 1: zeigt das Fenster schon den neuen Bereich, ohne es zu wissen, bleibt dessen Liste unberührt', async () => {
    // Der Hauptprozess hat gewechselt, das Fenster hat noch nicht neu geladen.
    haupt.fenster = B;
    const ergebnis = await varianten.saveAreaVariant('Neu');
    expect(namen(haupt.listen.get(B))).toEqual(['Fremd']);
    expect(ergebnis).toBeNull();
    expect(window.api.sidebarVariantsSetAreaConfig.mock.calls[0][1]).toBe('marke-a');
    expect(namen(haupt.listen.get(A))).toEqual(['Lesen']);
    await vi.waitFor(() => expect(fehlerHinweise()).toEqual([WECHSEL_MELDUNG]));
  });

  it('Fehler 2: eine wegen des Wechsels verworfene Aktion meldet sich mit dem Grund', async () => {
    halteSchreiben = zurueckhalten();
    const halter = halteSchreiben;
    const laufend = varianten.saveAreaVariant('Erste');
    await vi.waitFor(() => expect(halter.erreicht).toBe(true));
    // Der Bereich wechselt, während das erste Schreiben läuft; die folgende
    // Aktion ist noch für den alten Bereich ausgelöst.
    haupt.fenster = B;
    const wechsel = varianten.refreshAreaVariants();
    const verworfen = varianten.renameAreaVariant('id-Lesen', 'Anders');
    halter.frei();
    expect((await laufend).name).toBe('Erste');
    await wechsel;
    expect(await verworfen).toBe(false);
    await vi.waitFor(() => expect(fehlerHinweise()).toEqual([WECHSEL_MELDUNG]));
    // In keinem der beiden Bereiche steht die Umbenennung.
    expect(namen(haupt.listen.get(B))).toEqual(['Fremd']);
    expect(namen(haupt.listen.get(A))).not.toContain('Anders');
    expect(namen(varianten.getAreaVariants())).toEqual(['Fremd']);
  });

  it('Fehler 2: alle vier Aktionen melden sich, wenn der Hauptprozess sie wegen des Wechsels abweist', async () => {
    halteSchreiben = zurueckhalten();
    const halter = halteSchreiben;
    const laufend = varianten.saveAreaVariant('Erste');
    await vi.waitFor(() => expect(halter.erreicht).toBe(true));
    // Vier Aktionen warten schon, als der Bereich wechselt.
    const verworfen = [
      varianten.saveAreaVariant('Zweite'),
      varianten.renameAreaVariant('id-Lesen', 'Anders'),
      varianten.overwriteAreaVariant('id-Lesen'),
      varianten.deleteAreaVariant('id-Lesen'),
    ];
    haupt.fenster = B;
    const wechsel = varianten.refreshAreaVariants();
    halter.frei();
    expect((await laufend).name).toBe('Erste');
    await wechsel;
    expect(await Promise.all(verworfen)).toEqual([null, false, false, false]);
    await vi.waitFor(() => expect(fehlerHinweise().length).toBe(4));
    expect(new Set(fehlerHinweise())).toEqual(new Set([WECHSEL_MELDUNG]));
    expect(namen(haupt.listen.get(B))).toEqual(['Fremd']);
    expect(namen(haupt.listen.get(A))).toEqual(['Lesen', 'Erste']);
    expect(namen(varianten.getAreaVariants())).toEqual(['Fremd']);
  });

  it('Fehler 3: ein Neuladen während eines Schreibens legt keinen älteren Stand über den geschriebenen', async () => {
    const staende = [];
    const mitschreiben = () => staende.push(namen(varianten.getAreaVariants()));
    document.addEventListener('scg:sidebar-variants-changed', mitschreiben);
    try {
      halteSchreiben = zurueckhalten();
      halteLesen = zurueckhalten();
      const schreiben = halteSchreiben;
      const lesen = halteLesen;
      const laufend = varianten.saveAreaVariant('Erste');
      await vi.waitFor(() => expect(schreiben.erreicht).toBe(true));
      // Ein Rundruf eines anderen Fensters stößt das Neuladen an, bevor das
      // eigene Schreiben beantwortet ist.
      const neuladen = varianten.refreshAreaVariants();
      await new Promise((r) => setTimeout(r, 0));
      schreiben.frei();
      expect((await laufend).name).toBe('Erste');
      await vi.waitFor(() => expect(lesen.erreicht).toBe(true));
      lesen.frei();
      await neuladen;
      expect(namen(varianten.getAreaVariants())).toEqual(['Lesen', 'Erste']);
      // Auch zwischendurch stand nie wieder die Liste ohne den neuen Eintrag da.
      expect(staende).toEqual([['Lesen', 'Erste']]);
    } finally {
      document.removeEventListener('scg:sidebar-variants-changed', mitschreiben);
    }
  });

  it('Wächter: nach dem Wechsel schreibt die nächste Aktion mit der Marke des neuen Bereichs in dessen Liste', async () => {
    haupt.fenster = B;
    await varianten.refreshAreaVariants();
    expect((await varianten.saveAreaVariant('Neu')).name).toBe('Neu');
    expect(window.api.sidebarVariantsSetAreaConfig.mock.calls.at(-1)[1]).toBe('marke-b');
    expect(namen(haupt.listen.get(B))).toEqual(['Fremd', 'Neu']);
    expect(namen(haupt.listen.get(A))).toEqual(['Lesen']);
    await new Promise((r) => setTimeout(r, 0));
    expect(lauf.hinweise).toEqual([]);
  });
});
