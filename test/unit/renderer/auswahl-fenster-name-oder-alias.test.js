// @vitest-environment jsdom
// 4T-003021 (Bündel 3E-000462, Story 4S-000203): Das Auswahl-Fenster «Welche
// Datei meinst du?» sagt, was die Kandidaten teilen.
//
// Seit der gemeinsamen Ziel-Suche (4T-002935) legt das Fenster auch Dateien
// vor, die denselben Dateinamen tragen; es sprach dabei von einem Alias. Geprüft
// wird der Satz des Fensters selbst und dass beide Wege, die es öffnen, die Art
// mitgeben: der Klick auf einen Wiki-Verweis (`folgeVerweis`, Kennzeichen
// `viaAlias` der Ziel-Suche) und die Auswahl einer Datei über ihren Namen
// (`zeigeWurzelWahl`, Art des gewählten Eintrags). Die Ziel-Suche selbst prüft
// test/unit/verweis-ziel-suche.test.js.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
// Die Kandidaten-Zeile zeigt den Ordner unter dem Namen.
window.api.dirname = (p) => p.split(/[\\/]/).slice(0, -1).join('\\');

// Das Fenster aus index.html, bevor app-state.js seine Elemente sucht.
document.body.insertAdjacentHTML(
  'beforeend',
  `<div id="alias-modal" class="alias-modal" hidden>
     <h2 id="alias-title">Welche Datei meinst du?</h2>
     <p id="alias-description" class="alias-description"></p>
     <ul id="alias-candidates" class="alias-candidates"></ul>
   </div>`,
);

// Das echte Fenster bleibt; der Spion hält fest, mit welcher Art es gerufen wird.
const aufrufe = [];
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', async (importOriginal) => {
  const echt = await importOriginal();
  return {
    ...echt,
    showAliasDialog: (name, kandidaten, art) => {
      aufrufe.push({ name, art });
      return echt.showAliasDialog(name, kandidaten, art);
    },
  };
});

// Die Auswahl-Liste wird nicht gezeigt; der Prüffall ruft ihre Wirkung direkt.
let overlay = null;
vi.mock('../../../src/renderer/modules/command-palette.js', () => ({
  zeigeAuswahlOverlay: (konfig) => {
    overlay = konfig;
  },
}));

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const dialogs = await import('../../../src/renderer/modules/dialogs/dialogs.js');
const { folgeVerweis } = await import('../../../src/renderer/modules/views/link-navigation.js');
const { zeigeWurzelWahl } = await import('../../../src/renderer/modules/datei-oeffnen.js');

const A = 'C:\\Bereich\\x\\Gleich.md';
const B = 'C:\\Bereich\\y\\Gleich.md';
const beschreibung = () => document.getElementById('alias-description').textContent;

// Wartet, bis das Fenster offen ist, liest den Satz und bricht ab.
async function satzUndAbbruch() {
  await vi.waitFor(() => expect(document.getElementById('alias-modal').hidden).toBe(false));
  const satz = beschreibung();
  dialogs.cancelAliasDialog();
  return satz;
}

beforeEach(() => {
  aufrufe.length = 0;
  document.getElementById('alias-description').textContent = '';
  document.getElementById('alias-modal').hidden = true;
});

describe('Auswahl-Fenster: der Satz folgt dem, was die Dateien teilen', () => {
  it('gleichnamige Dateien: der Satz nennt den Namen und keinen Alias', async () => {
    const wahl = dialogs.showAliasDialog('Gleich', [A, B], 'name');
    expect(await satzUndAbbruch()).toBe("Mehrere Dateien tragen den Namen 'Gleich'.");
    expect(await wahl).toBe(null);
  });

  it('derselbe Alias: der bisherige Satz bleibt, auch ohne Angabe der Art', async () => {
    const wahl = dialogs.showAliasDialog('Bee', [A, B]);
    expect(await satzUndAbbruch()).toBe("Mehrere Dateien führen den Alias 'Bee'.");
    await wahl;
  });
});

describe('Klick auf einen Wiki-Verweis mit mehreren Treffern', () => {
  function antwortet(viaAlias) {
    window.api.resolveEmbedTarget = async () => ({
      ok: false,
      error: 'ambiguous',
      kandidaten: [A, B],
      viaAlias,
    });
  }

  it('Treffer über den Dateinamen: Fenster mit dem Satz zum Namen', async () => {
    antwortet(null);
    const lauf = folgeVerweis(0, 'C:\\Bereich\\Quelle.md', 'Gleich', 'name', async () => {});
    expect(await satzUndAbbruch()).toBe("Mehrere Dateien tragen den Namen 'Gleich'.");
    await lauf;
    expect(aufrufe).toEqual([{ name: 'Gleich', art: 'name' }]);
  });

  it('Treffer über einen Alias: Fenster mit dem Satz zum Alias', async () => {
    antwortet('Bee');
    const lauf = folgeVerweis(0, 'C:\\Bereich\\Quelle.md', 'Bee', 'name', async () => {});
    expect(await satzUndAbbruch()).toBe("Mehrere Dateien führen den Alias 'Bee'.");
    await lauf;
    expect(aufrufe).toEqual([{ name: 'Bee', art: 'alias' }]);
  });
});

describe('Datei über ihren Namen wählen, mit mehreren Treffern', () => {
  beforeEach(async () => {
    state.areaPath = 'C:\\Bereich';
    window.api.resolveWikiTargetInIndex = async () => ({ status: 'ready', candidates: [A, B] });
    window.api.resolveWikiTargetByAlias = async () => ({ status: 'ready', candidates: [A, B] });
    overlay = null;
    await zeigeWurzelWahl(() => {});
  });

  it('ein Eintrag über den Dateinamen: Satz zum Namen', async () => {
    const lauf = overlay.fuehreAus({ name: 'Gleich', kind: 'file' });
    expect(await satzUndAbbruch()).toBe("Mehrere Dateien tragen den Namen 'Gleich'.");
    await lauf;
    expect(aufrufe).toEqual([{ name: 'Gleich', art: 'name' }]);
  });

  it('ein Eintrag über einen Alias: Satz zum Alias', async () => {
    const lauf = overlay.fuehreAus({ name: 'Bee', kind: 'alias' });
    expect(await satzUndAbbruch()).toBe("Mehrere Dateien führen den Alias 'Bee'.");
    await lauf;
    expect(aufrufe).toEqual([{ name: 'Bee', art: 'alias' }]);
  });
});
