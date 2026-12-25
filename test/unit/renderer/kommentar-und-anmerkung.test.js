// @vitest-environment jsdom
// «Kommentar» im Format-Menü setzt einen privaten Kommentar, «Anmerkung (Critic
// Markup)» die sichtbare Anmerkung.
//
// Gemessen wird die Wirkung, nicht die Schreibweise im Programm: Der Eintrag
// wird im echten Kontextmenü des Editors über seinen deutschen Namen gesucht und
// ausgelöst, das Ergebnis läuft durch die echte Markdown-Anzeige. Die Kennung
// des Befehls für den privaten Kommentar steht deshalb in keinem Fall.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import './api-stub.js';
import * as kern from '../../../src/shared/markdown/markdown.js';
import { COMMANDS } from '../../../src/shared/commands/commands.js';
import {
  disabledCommandIdSet,
  disabledIdsForModeLevel,
} from '../../../src/shared/extensions/extensions-core.js';

const SPRACHEN = ['de', 'en', 'es', 'fr', 'it'];
const texte = Object.fromEntries(
  SPRACHEN.map((code) => [
    code,
    JSON.parse(
      fs.readFileSync(
        path.join(import.meta.dirname, `../../../src/i18n/fragments/${code}/commands.json`),
        'utf8',
      ),
    ),
  ]),
);
vi.mock('../../../src/renderer/i18n.js', async (original) => ({
  ...(await original()),
  t: (key) => texte.de[key] ?? key,
}));

const { buildEditorContextMenuItems } =
  await import('../../../src/renderer/modules/editor/editor-context-menu.js');
const { FORMAT_COMMANDS } = await import('../../../src/renderer/modules/editor/editor-format.js');
const { buildPaletteEntries } = await import('../../../src/renderer/modules/command-palette.js');
const { applyExtensionsState, resetExtensionStateForTests } =
  await import('../../../src/renderer/modules/extensions/extension-lifecycle.js');

const KOMMENTAR = 'Kommentar';
const ANMERKUNG = 'Anmerkung (Critic Markup)';
const MODI = { Einsteiger: 'beginner', Fortgeschritten: 'advanced', Voll: 'full' };

let view;

async function modus(stufe) {
  const aus = disabledIdsForModeLevel(stufe);
  await applyExtensionsState(aus, { persist: false });
  kern.configureExtensions(aus);
}

// Editor mit `doc`; markiert ist das erste Vorkommen von `auswahl`.
function oeffne(doc, auswahl) {
  view?.destroy();
  const from = doc.indexOf(auswahl);
  view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [markdown()],
      selection: { anchor: from, head: from + auswahl.length },
    }),
    parent: document.body,
  });
}

const formatEintraege = () =>
  buildEditorContextMenuItems(view)
    .find((e) => e.dataId === 'format')
    .submenu.filter((e) => !e.separator);
const eintrag = (name) => formatEintraege().find((e) => texte.de[e.key] === name);
const loeseAus = (name) => eintrag(name).action();
const text = () => view.state.doc.toString();
function anzeige() {
  const el = document.createElement('div');
  el.innerHTML = kern.renderMarkdown(text(), 'de');
  return el.textContent;
}
const marker = (s) => (s.match(/%%/g) || []).length;

beforeEach(() => modus('full'));
afterEach(() => {
  view?.destroy();
  view = null;
  resetExtensionStateForTests();
  kern.configureExtensions([]);
});

describe('«Kommentar» verbirgt die Auswahl', () => {
  for (const [name, stufe] of Object.entries(MODI)) {
    it(`Arbeitsmodus ${name}`, async () => {
      await modus(stufe);
      oeffne('Das ist intern.', 'intern');
      loeseAus(KOMMENTAR);
      expect(anzeige()).toContain('Das ist');
      expect(anzeige()).not.toContain('intern');
    });
  }

  it('über mehrere Absätze', () => {
    oeffne('Davor.\n\nErster.\n\nZweiter.\n\nDanach.\n', 'Erster.\n\nZweiter.');
    loeseAus(KOMMENTAR);
    expect(anzeige()).not.toMatch(/Erster|Zweiter/);
    expect(anzeige()).toMatch(/Davor\.\s+Danach\./);
  });

  it('erneuter Aufruf stellt den Ausgangs-Satz her', () => {
    oeffne('Das ist intern.', 'intern');
    loeseAus(KOMMENTAR);
    expect(text()).not.toBe('Das ist intern.');
    loeseAus(KOMMENTAR);
    expect(text()).toBe('Das ist intern.');
  });
});

describe('«Formatierung entfernen» löst beide Formen auf', () => {
  for (const satz of ['Das ist %%intern%%.', 'Das ist {>>intern<<}.']) {
    it(`Auswahl samt Marker: ${satz}`, () => {
      oeffne(satz, satz.slice(8, -1));
      loeseAus('Formatierung entfernen');
      expect(text()).toBe('Das ist intern.');
    });
  }

  // Nach dem Einfügen steht die Auswahl auf dem inneren Text, die Marker liegen
  // außerhalb. Genau so folgt der Befehl in der Prüf-Anleitung.
  it('unmittelbar nach «Kommentar», Auswahl unverändert', () => {
    oeffne('Das ist intern.', 'intern');
    loeseAus(KOMMENTAR);
    loeseAus('Formatierung entfernen');
    expect(text()).toBe('Das ist intern.');
  });
});

describe('«Kommentar» und vorhandene Marker', () => {
  it('Auswahl mit einem Kommentar darin: nichts eingefügt', () => {
    const doc = 'Eins %%zwei%% drei vier.';
    oeffne(doc, 'Eins %%zwei%% drei');
    loeseAus(KOMMENTAR);
    expect(text()).toBe(doc);
  });

  it('Auswahl mit einem einzelnen Marker: nichts eingefügt', () => {
    const doc = 'Eins %%zwei drei%% vier.';
    oeffne(doc, 'Eins %%zwei');
    loeseAus(KOMMENTAR);
    expect(text()).toBe(doc);
  });

  // Die beiden folgenden Fälle halten fest, was gilt und mit zwei gleichen
  // Markern kippen kann: Ein Paar um ein Wort IN einem Kommentar öffnete ihn,
  // und Marker zweier Nachbarn sehen aus wie ein Paar um den Text dazwischen.
  it('Wort in einem Kommentar bleibt verborgen', () => {
    oeffne('Offen %%alles geheim hier%% Ende.', 'geheim');
    loeseAus(KOMMENTAR);
    expect(anzeige()).not.toMatch(/alles|geheim|hier/);
    expect(marker(text()) % 2).toBe(0);
  });

  it('Text zwischen zwei Kommentaren: die Nachbarn bleiben verborgen', () => {
    oeffne('%%links%%mitte%%rechts%% Ende.', 'mitte');
    loeseAus(KOMMENTAR);
    expect(anzeige()).not.toMatch(/links|rechts/);
    expect(anzeige()).toContain('Ende.');
    expect(marker(text()) % 2).toBe(0);
  });
});

describe('«Anmerkung (Critic Markup)» ist an ihre Erweiterung gebunden', () => {
  it('Modus Voll: Eintrag vorhanden, Auswahl bleibt in der Anzeige sichtbar', () => {
    oeffne('Das ist intern.', 'intern');
    expect(eintrag(ANMERKUNG)).toBeTruthy();
    loeseAus(ANMERKUNG);
    expect(text()).toBe('Das ist {>>intern<<}.');
    expect(anzeige()).toBe('Das ist intern.\n');
  });

  for (const name of ['Einsteiger', 'Fortgeschritten']) {
    it(`Modus ${name}: kein Eintrag des Format-Menüs fügt ihre Zeichen ein`, async () => {
      await modus(MODI[name]);
      oeffne('Das ist intern.', 'intern');
      const treffer = formatEintraege()
        .map((e) => e.key)
        .filter((key) => {
          oeffne('Das ist intern.', 'intern');
          formatEintraege()
            .find((e) => e.key === key)
            .action();
          return text().includes('{>>');
        });
      expect(treffer).toEqual([]);
    });

    it(`Modus ${name}: Befehl abgeschaltet, auch in der Palette`, async () => {
      await modus(MODI[name]);
      expect(disabledCommandIdSet(disabledIdsForModeLevel(MODI[name]))).toContain('format.comment');
      expect(buildPaletteEntries().map((e) => e.id)).not.toContain('format.comment');
    });
  }

  it('Gegenprobe Modus Voll: Befehl in der Palette', () => {
    expect(buildPaletteEntries().map((e) => e.id)).toContain('format.comment');
  });
});

describe('Befehle und Namen', () => {
  it('format.comment behält seine Wirkung, ein eigenes Kürzel trifft die Anmerkung', () => {
    oeffne('Das ist intern.', 'intern');
    FORMAT_COMMANDS['format.comment'](view);
    expect(text()).toBe('Das ist {>>intern<<}.');
  });

  it('format.comment heißt «Anmerkung (Critic Markup)»', () => {
    expect(texte.de['command.format.comment']).toBe(ANMERKUNG);
  });

  it('«Kommentar» ist ein eigener Befehl ohne Standard-Kürzel, in fünf Sprachen benannt', () => {
    const neu = COMMANDS.filter(
      (c) => c.id !== 'format.comment' && texte.de[c.labelKey] === KOMMENTAR,
    );
    expect(neu).toHaveLength(1);
    expect(neu[0].defaultBindings).toEqual([]);
    for (const code of SPRACHEN) {
      expect(texte[code][neu[0].labelKey]).toBeTruthy();
      expect(texte[code][neu[0].labelKey]).not.toBe(texte[code]['command.format.comment']);
    }
  });
});

// Ergänzung der Umsetzung (4T-003196): Stellen, an denen der Marker nichts
// verbirgt oder einen bestehenden Kommentar öffnen würde. Ob eine Stelle Code
// ist, sagt hier der echte Zerleger der Anzeige.
describe('«Kommentar» fügt nichts ein, wo der Marker nichts verbirgt', () => {
  const FAELLE = {
    'Code-Block mit Zaun': ['Davor.\n\n```\nlet intern = 1;\n```\n', 'intern'],
    'Code-Block mit Tilden-Zaun': ['Davor.\n\n~~~\nlet intern = 1;\n~~~\n', 'intern'],
    'eingerückter Code-Block': ['Davor.\n\n    let intern = 1;\n', 'intern'],
    'Code in der Zeile': ['Das ist `ganz intern` gemeint.', 'intern'],
    Frontmatter: ['---\ntitel: intern\n---\n\nText.\n', 'intern'],
    'Wort hinter einem Rückstrich': ['Das ist \\intern.', 'intern'],
    'Auswahl endet auf einem Rückstrich': ['Das ist intern\\ gemeint.', 'intern\\'],
    'offener Kommentar davor': ['Offen %%alles intern bis zum Ende.', 'intern'],
  };
  for (const [name, [doc, auswahl]] of Object.entries(FAELLE)) {
    it(name, () => {
      oeffne(doc, auswahl);
      loeseAus(KOMMENTAR);
      expect(text()).toBe(doc);
    });
  }

  it('Gegenprobe: derselbe Text hinter dem Code-Block wird verborgen', () => {
    oeffne('```\nlet a = 1;\n```\n\nDas ist intern.\n', 'intern');
    loeseAus(KOMMENTAR);
    expect(text()).toBe('```\nlet a = 1;\n```\n\nDas ist %%intern%%.\n');
    expect(anzeige()).not.toContain('intern');
    expect(anzeige()).toContain('let a = 1;');
  });

  it('Gegenprobe: derselbe Text hinter dem Frontmatter wird verborgen', () => {
    oeffne('---\ntitel: x\n---\n\nDas ist intern.\n', 'intern');
    loeseAus(KOMMENTAR);
    expect(text()).toBe('---\ntitel: x\n---\n\nDas ist %%intern%%.\n');
  });
});

describe('«Kommentar» ohne Auswahl', () => {
  function schreibmarke(doc, pos) {
    oeffne(doc, '');
    view.dispatch({ selection: { anchor: pos } });
  }

  it('im Wort: das Wort wird verborgen', () => {
    schreibmarke('Das ist intern.', 10);
    loeseAus(KOMMENTAR);
    expect(text()).toBe('Das ist %%intern%%.');
  });

  it('im Wort eines Kommentars, der genau dieses Wort ist: aufgelöst', () => {
    schreibmarke('Das ist %%intern%%.', 12);
    loeseAus(KOMMENTAR);
    expect(text()).toBe('Das ist intern.');
  });

  it('ohne Wort: leeres Paar, Schreibmarke dazwischen', () => {
    schreibmarke('Eins  zwei.', 5);
    loeseAus(KOMMENTAR);
    expect(text()).toBe('Eins %%%% zwei.');
    expect(view.state.selection.main.head).toBe(7);
    expect(anzeige()).toMatch(/Eins\s+zwei\./);
  });

  it('ohne Wort neben einem Prozentzeichen: nichts', () => {
    for (const [doc, pos] of [
      ['Rabatt 50 % sicher.', 11],
      ['Rabatt 50 % sicher.', 10],
      ['%%eins%% zwei.', 8],
    ]) {
      schreibmarke(doc, pos);
      loeseAus(KOMMENTAR);
      expect(text()).toBe(doc);
    }
  });
});

describe('«Kommentar» in Listen und neben vorhandenen Kommentaren', () => {
  it('über zwei Listenpunkte: ein Kommentar, die Punkte davor und danach bleiben', () => {
    oeffne('- eins\n- zwei\n- drei\n- vier\n', 'zwei\n- drei');
    loeseAus(KOMMENTAR);
    expect(text()).toBe('- eins\n- %%zwei\n- drei%%\n- vier\n');
    expect(anzeige()).toContain('eins');
    expect(anzeige()).toContain('vier');
    expect(anzeige()).not.toMatch(/zwei|drei/);
  });

  it('Auswahl samt Markern ist genau ein Kommentar: aufgelöst', () => {
    oeffne('Das ist %%intern%%.', '%%intern%%');
    loeseAus(KOMMENTAR);
    expect(text()).toBe('Das ist intern.');
  });

  it('Text zwischen zwei Kommentaren wird selbst verborgen und einzeln wieder sichtbar', () => {
    oeffne('%%links%%mitte%%rechts%% Ende.', 'mitte');
    loeseAus(KOMMENTAR);
    expect(anzeige()).not.toMatch(/links|mitte|rechts/);
    loeseAus(KOMMENTAR);
    expect(text()).toBe('%%links%%mitte%%rechts%% Ende.');
  });

  it('Teil eines Kommentars ausgewählt: nichts, auch «Formatierung entfernen» öffnet ihn nicht', () => {
    const doc = 'Offen %%alles geheim hier%% Ende.';
    oeffne(doc, 'geheim');
    loeseAus(KOMMENTAR);
    expect(text()).toBe(doc);
    loeseAus('Formatierung entfernen');
    expect(text()).toBe(doc);
  });
});

describe('«Formatierung entfernen» bleibt bei den übrigen Formaten, wie es war', () => {
  for (const satz of ['Das ist **intern**.', 'Das ist ==intern==.', 'Das ist `intern`.']) {
    it(`Marker außerhalb der Auswahl bleiben stehen: ${satz}`, () => {
      oeffne(satz, 'intern');
      loeseAus('Formatierung entfernen');
      expect(text()).toBe(satz);
    });
  }
});
