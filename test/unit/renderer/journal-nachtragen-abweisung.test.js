// 4T-002879 (Epic 3E-000451, Festlegung 3 aus 4T-002906): Das gesammelte
// Nachtragen der Journal-Eigenschaften nennt die Dateien, die der
// Definitions-Schutz abgewiesen hat, mit dem Satz des Speicherns (Rolle und
// Tabelle) und dem Pfad im Bereich; höchstens drei.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../src/renderer/i18n.js', () => ({
  t: (key) =>
    ({
      'database.schutz.defineTabelle': 'Rolle {rolle} darf {tabelle} nicht definieren',
      'database.schutz.defineRechteNichtBestimmbar': 'Rechte nicht bestimmbar',
      'journal.nachtragen.ungespeichert.one': '1 Eintrag ungespeichert geöffnet',
      'journal.nachtragen.ungespeichert.other': '{anzahl} Einträge ungespeichert geöffnet',
    })[key] || key,
  intlLocale: () => 'de',
}));
vi.mock('../../../src/renderer/modules/app/api.js', () => ({ api: {} }));
vi.mock('../../../src/renderer/modules/tabs/tabs.js', () => ({ openInPane: vi.fn() }));
vi.mock('../../../src/renderer/modules/templates.js', () => ({
  collectAnswers: vi.fn(),
  jumpToOffsetInActiveTab: vi.fn(),
  showTemplateError: vi.fn(),
  showTemplateSelectDialog: vi.fn(),
  templateDocumentContext: () => ({}),
}));
vi.mock('../../../src/renderer/modules/tabs/tab-ersetzen.js', () => ({
  reiterFuerPfad: () => null,
  ersetzeTabDurchDatei: vi.fn(),
}));
vi.mock('../../../src/renderer/modules/views/views.js', () => ({ showStatusbarHint: vi.fn() }));
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showNameInputDialog: vi.fn(),
}));
vi.mock('../../../src/renderer/modules/app/app-state.js', () => ({ state: {} }));
vi.mock('../../../src/renderer/modules/extensions/extension-lifecycle.js', () => ({
  isExtensionActive: () => true,
}));

const { abweisungsSaetze, ungespeichertSaetze } =
  await import('../../../src/renderer/modules/calendar/journals.js');

const urteil = (tabelle) => ({
  code: 'defineNichtErlaubt',
  art: 'tabelle',
  rolle: 'assistant',
  tabelle,
});

describe('Abgewiesene Dateien im Ergebnis des Nachtragens (4T-002879)', () => {
  it('nennt je abgewiesene Datei den Satz mit Rolle und Tabelle und den Pfad', () => {
    expect(
      abweisungsSaetze([{ relPath: 'Journal/2026-11-27.md', urteil: urteil('2026-11-27') }]),
    ).toEqual(['Rolle assistant darf 2026-11-27 nicht definieren (Journal/2026-11-27.md)']);
  });

  it('nennt höchstens drei und nichts ohne Liste', () => {
    const vier = ['a', 'b', 'c', 'd'].map((n) => ({ relPath: `${n}.md`, urteil: urteil(n) }));
    expect(abweisungsSaetze(vier)).toHaveLength(3);
    expect(abweisungsSaetze(undefined)).toEqual([]);
    expect(abweisungsSaetze([])).toEqual([]);
  });

  it('ohne bestimmbare Rechte den Satz dafür', () => {
    expect(
      abweisungsSaetze([{ relPath: 'x.md', urteil: { code: 'defineRechteNichtBestimmbar' } }]),
    ).toEqual(['Rechte nicht bestimmbar (x.md)']);
  });
});

// 4T-002899 (AK8): Einträge, die ein Fenster mit ungespeicherten Änderungen
// hält, nennt das Ergebnis in einem eigenen Satz mit ihrer Zahl.
describe('Ungespeichert geöffnete Einträge im Ergebnis des Nachtragens (4T-002899)', () => {
  it('nennt einen Eintrag in der Einzahl und mehrere mit ihrer Zahl', () => {
    expect(ungespeichertSaetze(['Journal/2026-12-19.md'])).toEqual([
      '1 Eintrag ungespeichert geöffnet',
    ]);
    expect(ungespeichertSaetze(['a.md', 'b.md', 'c.md'])).toEqual([
      '3 Einträge ungespeichert geöffnet',
    ]);
  });

  it('ohne solche Einträge und ohne Liste entfällt der Satz', () => {
    expect(ungespeichertSaetze([])).toEqual([]);
    expect(ungespeichertSaetze(undefined)).toEqual([]);
  });
});
