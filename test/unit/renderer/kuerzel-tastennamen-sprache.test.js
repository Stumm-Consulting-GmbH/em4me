// @vitest-environment jsdom
// 4T-003275 (Epic 3E-000500): Die Tastennamen folgen der Sprache der Oberfläche
// in der Kommando-Palette, im Hinweis des Knopfes «⟲» und in der Meldung zur
// Doppelbelegung (beide unter «Datei → Einstellungen…», Bereich
// «Tastenkürzel»).
//
// Die Texte kommen aus den Fragmenten, nicht aus dem unversionierten
// Bau-Erzeugnis src/i18n/<code>.json, das veraltet sein kann.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import { LOCALE_CODES, zusammensetzen } from '../../../scripts/i18n-fragmente.js';

const KATALOGE = new Map(LOCALE_CODES.map((code) => [code, zusammensetzen(code).dict]));
global.fetch = vi.fn(async (adresse) => {
  const code = /([a-z]{2})\.json/.exec(String(adresse))[1];
  return { ok: true, json: async () => KATALOGE.get(code) };
});

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { COMMANDS } = await import('../../../src/shared/commands/commands.js');
const { bindingToDisplayString } = await import('../../../src/shared/commands/command-bindings.js');
const { buildPaletteEntries } = await import('../../../src/renderer/modules/command-palette.js');
const { pageState } = await import('../../../src/renderer/modules/settings/settings-shared.js');
const { buildHotkeysDraftFromState, renderHotkeysSection, validateHotkeysSection } =
  await import('../../../src/renderer/modules/settings/settings-hotkeys.js');

// «Lesezeichen-Panel» trägt ab Werk Strg+Umschalt+L.
const BEFEHL = 'view.toggleBookmarks';
const ERWARTET = {
  de: 'Strg+Umschalt+L',
  en: 'Ctrl+Shift+L',
  es: 'Ctrl+Mayús+L',
  fr: 'Ctrl+Maj+L',
  it: 'Ctrl+Maiusc+L',
};

const palette = (id) => buildPaletteEntries().find((e) => e.id === id).shortcut;

function ruecksetzHinweise() {
  document.body.innerHTML = '<div id="bereich"></div>';
  pageState.draft = { hotkeys: buildHotkeysDraftFromState() };
  renderHotkeysSection(document.getElementById('bereich'), pageState.draft);
  return new Map(
    [...document.querySelectorAll('.hotkey-row')].map((zeile) => [
      zeile.dataset.commandId,
      zeile.querySelector('.hotkey-reset').title,
    ]),
  );
}

function doppelMeldung(binding) {
  const hotkeys = buildHotkeysDraftFromState();
  hotkeys['format.bold'] = binding;
  hotkeys['format.italic'] = binding;
  return validateHotkeysSection({ hotkeys });
}

beforeEach(() => {
  state.hotkeyOverrides = {};
  pageState.draft = null;
});

describe('Tastennamen in der Sprache der Oberfläche (4T-003275)', () => {
  for (const code of LOCALE_CODES) {
    it(`${code}: Kommando-Palette`, async () => {
      await loadTranslations(code);
      expect(palette(BEFEHL)).toBe(ERWARTET[code]);
    });

    it(`${code}: Hinweis zum Zurücksetzen`, async () => {
      await loadTranslations(code);
      expect(ruecksetzHinweise().get(BEFEHL)).toBe(
        KATALOGE.get(code)['settings.hotkeys.resetTitle'].replace('{default}', ERWARTET[code]),
      );
    });

    it(`${code}: Meldung zur Doppelbelegung`, async () => {
      await loadTranslations(code);
      const katalog = KATALOGE.get(code);
      const namen = ['format.bold', 'format.italic']
        .map((id) => katalog[COMMANDS.find((c) => c.id === id).labelKey])
        .join(', ');
      const vorlage = katalog['settings.hotkeys.duplicate'];
      const taste = ERWARTET[code].replace(/L$/, 'F9');
      expect(doppelMeldung('Ctrl+Shift+F9')).toBe(
        vorlage.replace('{binding}', taste).replace('{commands}', namen),
      );
    });
  }

  it('Englisch: kein deutscher Tastenname im ganzen Bestand', async () => {
    await loadTranslations('en');
    const deutsch = /Strg|Umschalt|Bild (auf|ab)/;
    const kuerzel = buildPaletteEntries().map((e) => e.shortcut);
    expect(kuerzel.filter((k) => deutsch.test(k))).toEqual([]);
    expect([...ruecksetzHinweise().values()].filter((h) => deutsch.test(h))).toEqual([]);
  });

  it('Deutsch: jede Anzeige bleibt zeichengleich zur Binding-Schicht', async () => {
    await loadTranslations('de');
    const eintraege = buildPaletteEntries().filter((e) => e.shortcut);
    expect(eintraege.length).toBeGreaterThan(50);
    for (const { id, shortcut } of eintraege) {
      const vorgabe = COMMANDS.find((c) => c.id === id).defaultBindings[0];
      expect(shortcut, id).toBe(bindingToDisplayString(vorgabe));
    }
  });

  it('das Plus als Taste bleibt erhalten, auch allein; unbelegt bleibt leer', async () => {
    await loadTranslations('en');
    const mit = (binding) => {
      state.hotkeyOverrides = { [BEFEHL]: binding };
      return palette(BEFEHL);
    };
    expect(mit('Ctrl+Plus')).toBe('Ctrl++');
    expect(mit('Ctrl+Shift+Plus')).toBe('Ctrl+Shift++');
    expect(mit('Plus')).toBe('+');
    expect(mit('Ctrl+-')).toBe('Ctrl+-');
    expect(mit('Ctrl+PageUp')).toBe('Ctrl+Page Up');
    expect(mit('')).toBe('');
  });
});
