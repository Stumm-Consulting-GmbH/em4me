// 4T-002843 (Epic 3E-000499): Die schreibenden Befehle der Kanban-Tafel sind
// nur im Bearbeitungs-Zustand wählbar. Bis dahin waren sie auch im
// Lese-Zustand wählbar, bewirkten dort nichts und sagten es erst nach dem
// Anwählen in der Statusleiste.
//
// Geprüft wird zweifach: am Modell, das die Kommando-Palette auswertet, und am
// gebauten Menü-Baum (Menu.buildFromTemplate reicht die Vorlage zurück, Muster
// diagramm-menue-ort.test.js).
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { COMMANDS } from '../../src/shared/commands/commands.js';
import {
  availabilityContext,
  isAvailable,
} from '../../src/shared/commands/command-availability.js';

const cjs = createRequire(import.meta.url);
const electronPfad = cjs.resolve('electron');
cjs.cache[electronPfad] = {
  id: electronPfad,
  filename: electronPfad,
  loaded: true,
  exports: { Menu: { buildFromTemplate: (template) => template } },
};
const { buildMenu, tForLocale } = cjs('../../src/main/menu/menu.js');
const { normalizeMenuState } = cjs('../../src/main/menu/menu-state.js');

const SCHREIBEND = [
  'kanban.addCard',
  'kanban.archiveCard',
  'kanban.noteFromCard',
  'kanban.addColumn',
  'kanban.boardSettings',
];
// Reine Anzeige-Schalter: Sie ändern das Dokument nicht.
const ANZEIGE = ['kanban.toggleTagsFooter', 'kanban.toggleRelativeDates'];

const basis = { hasTab: true, manualTab: false, systemTab: false };
const TAFEL = { tafelTab: true, viewMode: 'kanban' };
const bedingungVon = (id) => COMMANDS.find((c) => c.id === id).availability;
const gibtFrei = (name, felder) => isAvailable(name, availabilityContext({ ...basis, ...felder }));
const waehlbar = (id, felder) => gibtFrei(bedingungVon(id), felder);

describe('Schreibende Befehle der Tafel am Modell (4T-002843)', () => {
  it.each(SCHREIBEND)('%s: wählbar im Bearbeitungs-Zustand, nicht im Lese-Zustand', (id) => {
    expect(waehlbar(id, { ...TAFEL, editMode: true })).toBe(true);
    expect(waehlbar(id, { ...TAFEL, editMode: false })).toBe(false);
  });

  it.each([
    ['kein geöffnetes Dokument', { hasTab: false }],
    ['Handbuch-Seite', { manualTab: true }],
    ['System-Seite', { systemTab: true }],
    ['Dokument ohne Tafel', { tafelTab: false }],
    ['Tafel-Dokument in der Quelltext-Ansicht', { viewMode: 'source' }],
    ['Tafel-Dokument in der Lese-Ansicht', { viewMode: 'rendered' }],
  ])('%s: auch im Bearbeitungs-Zustand nicht wählbar', (_lage, felder) => {
    for (const id of SCHREIBEND)
      expect(waehlbar(id, { ...TAFEL, editMode: true, ...felder }), id).toBe(false);
  });

  it.each(ANZEIGE)('%s: in beiden Zuständen wählbar (reine Anzeige)', (id) => {
    expect(waehlbar(id, { ...TAFEL, editMode: true })).toBe(true);
    expect(waehlbar(id, { ...TAFEL, editMode: false })).toBe(true);
  });
});

describe('Untermenü «Kanban-Tafel» am gebauten Baum (4T-002843)', () => {
  const t = (schluessel) => tForLocale('de', schluessel);

  function untermenue(editMode) {
    const gemeldet = { locale: 'de', hasActiveTab: true, ...TAFEL, editMode };
    const suche = (items) => {
      for (const i of items) {
        if (!i || !Array.isArray(i.submenu)) continue;
        if (i.label === t('menu.view.kanbanBoard')) return i.submenu;
        const tiefer = suche(i.submenu);
        if (tiefer) return tiefer;
      }
      return null;
    };
    const eintraege = suche(buildMenu(null, normalizeMenuState(gemeldet, {}), null));
    return Object.fromEntries(
      eintraege.filter((i) => i && i.type !== 'separator').map((i) => [i.label, i.enabled]),
    );
  }

  // «Notiz aus Karte erzeugen…» hat keinen Menü-Eintrag (menu: false).
  const erwartet = (aenderbar) => ({
    [t('command.kanban.newBoard')]: true,
    [t('command.kanban.convertToBoard')]: false,
    [t('command.kanban.addCard')]: aenderbar,
    [t('command.kanban.archiveCard')]: aenderbar,
    [t('command.kanban.addColumn')]: aenderbar,
    [t('menu.view.kanbanTagsFooter')]: true,
    [t('menu.view.kanbanRelativeDates')]: true,
    [t('command.kanban.boardSettings')]: aenderbar,
  });

  it('Bearbeitungs-Zustand: alle Befehle der offenen Tafel sind wählbar', () => {
    expect(untermenue(true)).toEqual(erwartet(true));
  });

  it('Lese-Zustand: die schreibenden Befehle sind ausgegraut, die beiden Häkchen nicht', () => {
    expect(untermenue(false)).toEqual(erwartet(false));
  });
});

describe('Gegenproben: Befehle anderer Dokument-Arten', () => {
  it.each([
    ['praesentationAenderbar', { praesentationTab: true, viewMode: 'source' }],
    ['datentabelleAenderbar', { inDatentabelle: true, viewMode: 'source' }],
    ['diagrammAenderbar', { diagrammGewaehlt: true, viewMode: 'source' }],
  ])('%s ist im Lese-Zustand ausgegraut', (name, felder) => {
    expect(gibtFrei(name, { ...felder, editMode: true })).toBe(true);
    expect(gibtFrei(name, { ...felder, editMode: false })).toBe(false);
  });

  it('canvasKarte bleibt im Lese-Zustand wählbar (von 4T-002843 nicht berührt)', () => {
    const felder = { canvasTab: true, viewMode: 'canvas' };
    expect(gibtFrei('canvasKarte', { ...felder, editMode: true })).toBe(true);
    expect(gibtFrei('canvasKarte', { ...felder, editMode: false })).toBe(true);
  });
});
