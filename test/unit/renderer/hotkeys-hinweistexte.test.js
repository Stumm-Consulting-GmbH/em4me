// @vitest-environment jsdom
// 4T-002809 (Epic 3E-000493): Hinweistexte der Befehls-Zeilen unter
// «Datei → Einstellungen…», Bereich «Tastenkürzel».
//
// Der Hinweis zeigte die interne Kennung des Befehls («journal.openToday»).
// Gemessen wird an der gezeichneten Liste, in allen fünf Sprachen: keine
// Kennung, die kurze Erklärung des Befehls, wo es eine gibt, und nie eine lange
// Funktions-Beschreibung des Katalogs.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import { LOCALE_CODES, zusammensetzen } from '../../../scripts/i18n-fragmente.js';

// Die Texte kommen aus den Fragmenten, nicht aus dem unversionierten
// Bau-Erzeugnis src/i18n/<code>.json, das veraltet sein kann.
const KATALOGE = new Map(LOCALE_CODES.map((code) => [code, zusammensetzen(code).dict]));
global.fetch = vi.fn(async (adresse) => {
  const code = /([a-z]{2})\.json/.exec(String(adresse))[1];
  return { ok: true, json: async () => KATALOGE.get(code) };
});

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
const { COMMANDS } = await import('../../../src/shared/commands/commands.js');
const { pageState } = await import('../../../src/renderer/modules/settings/settings-shared.js');
const { buildHotkeysDraftFromState, renderHotkeysSection } =
  await import('../../../src/renderer/modules/settings/settings-hotkeys.js');

const BEFEHLE = new Map(COMMANDS.map((cmd) => [cmd.id, cmd]));

// Zeichnet den Bereich und liefert je Zeile Kennung, Name und Hinweis. Der
// Hinweis wird an jedem Element der Zeile gelesen: Auch an der Zeile selbst
// wäre eine Kennung falsch.
async function zeilen(code) {
  await loadTranslations(code);
  document.body.innerHTML = '<div id="bereich"></div>';
  pageState.draft = { hotkeys: buildHotkeysDraftFromState() };
  renderHotkeysSection(document.getElementById('bereich'), pageState.draft);
  return [...document.querySelectorAll('.hotkey-row')].map((zeile) => ({
    id: zeile.dataset.commandId,
    name: zeile.querySelector('.hotkey-label').textContent,
    hinweis: zeile.querySelector('.hotkey-label').title,
    alleHinweise: [zeile, ...zeile.querySelectorAll('[title]')].map((el) => el.title),
  }));
}

beforeEach(() => {
  pageState.draft = null;
});

describe('Hinweistexte im Bereich «Tastenkürzel» (4T-002809)', () => {
  for (const code of LOCALE_CODES) {
    it(`${code}: keine Befehls-Zeile zeigt ihre Kennung als Hinweistext`, async () => {
      const liste = await zeilen(code);
      expect(liste.length).toBeGreaterThan(150);
      const mitKennung = liste.filter((z) => z.alleHinweise.some((h) => h.includes(z.id)));
      expect(mitKennung.map((z) => z.id)).toEqual([]);
      // Ein Schlüssel statt eines Textes wäre ebenso Innenleben.
      expect(liste.filter((z) => /^help\./.test(z.hinweis)).map((z) => z.id)).toEqual([]);
    });

    it(`${code}: der Hinweis ist die kurze Erklärung des Befehls, sonst leer`, async () => {
      const katalog = KATALOGE.get(code);
      const liste = await zeilen(code);
      let mitErklaerung = 0;
      for (const zeile of liste) {
        const { descKey } = BEFEHLE.get(zeile.id);
        const kurz = String(descKey).startsWith('help.shortcut.');
        if (kurz) {
          mitErklaerung += 1;
          expect(katalog[descKey], descKey).toBeTruthy();
        }
        expect(zeile.hinweis, zeile.id).toBe(kurz ? katalog[descKey] : '');
        expect(zeile.name, zeile.id).toBeTruthy();
      }
      // Beide Arten kommen vor, sonst prüfte der Fall nur eine Hälfte der Regel.
      expect(mitErklaerung).toBeGreaterThan(100);
      expect(mitErklaerung).toBeLessThan(liste.length);
    });

    it(`${code}: kein Hinweis ist eine Funktions-Beschreibung des Katalogs`, async () => {
      const katalog = KATALOGE.get(code);
      const beschreibungen = new Set(
        Object.keys(katalog)
          .filter((k) => k.startsWith('help.feature.'))
          .map((k) => katalog[k]),
      );
      expect(beschreibungen.size).toBeGreaterThan(0);
      const liste = await zeilen(code);
      const funde = liste.filter((z) => z.hinweis && beschreibungen.has(z.hinweis));
      expect(funde.map((z) => z.id)).toEqual([]);
    });
  }

  it('der Befehl aus der Meldung zeigt seine Erklärung in Deutsch und Englisch', async () => {
    const hinweis = async (code) =>
      (await zeilen(code)).find((z) => z.id === 'journal.openToday').hinweis;
    expect(await hinweis('de')).toBe(KATALOGE.get('de')['help.shortcut.journalToday']);
    expect(await hinweis('en')).toBe(KATALOGE.get('en')['help.shortcut.journalToday']);
  });
});
