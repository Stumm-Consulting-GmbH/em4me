// @vitest-environment jsdom
// 4T-001952 (Story 4S-001011): Klick in eine gezeichnete Perspective-Tabelle
// der Live-Ansicht öffnet den Block als Quelltext, die Schreibmarke steht in
// der Quellzeile der angeklickten Zelle.
//
// Geprüft wird am echten Editor mit dem Feld der Block-Widgets, dem echten
// Widget und der echten Render-Pipeline; gesendet wird der Mausdruck, den der
// Browser sendet. Ob der Klick im Programm die sichtbar getroffene Zelle meint,
// belegen die Ablauf-Fälle ab TK-08 (tabellen-klick.spec.js).
//
// Die Paritäts-Fälle am Ende halten die Zähl-Weise des Klick-Wegs gegen den
// Parser der Tabelle: Wer dort eine Zell-Regel ändert, ohne sie hier
// nachzuziehen, bekommt einen roten Fall statt einer falschen Schreibmarke.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import { baumVollstaendig } from './syntax-baum-helfer.js';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import { Table as LezerTable } from '@lezer/markdown';

import { TabelleImZitat } from '../../../src/renderer/modules/editor/tabelle-im-zitat.js';
import { renderMarkdown } from '../../../src/shared/markdown/markdown.js';
import { parsePerspectiveTableBlock } from '../../../src/shared/markdown/perspective-table.js';

// Aufgefangen statt ausgeführt: Der Fall prüft, dass der Klick beim Weg der
// Verweise ankommt und mit welchem Ziel.
const aufrufe = [];
vi.mock('../../../src/renderer/modules/views/link-navigation.js', async (importOriginal) => ({
  ...(await importOriginal()),
  activateLink: (...args) => {
    aufrufe.push(args);
  },
}));

window.api.renderMarkdown = (text) => renderMarkdown(text, 'de');

const { liveBlockWidgetsField } =
  await import('../../../src/renderer/modules/live/live-block-field.js');
const { zellStellen } =
  await import('../../../src/renderer/modules/live/live-perspective-klick.js');
const { liveWidgetAuswahlFilter } =
  await import('../../../src/renderer/modules/live/live-interaction.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');

const Z = '`'.repeat(3);
const Z4 = '`'.repeat(4);
const block = (...zeilen) => [`${Z}perspective-table`, '{|', ...zeilen, '|}', Z];
const zitat = (zeilen) => zeilen.map((z) => (z ? `> ${z}` : '>'));

let view;

beforeEach(() => {
  view = null;
  aufrufe.length = 0;
  paneEditors.length = 0;
});

afterEach(() => {
  if (view) view.destroy();
  document.body.innerHTML = '';
});

// Editor der Live-Ansicht; die Schreibmarke steht am Textende, also außerhalb
// jedes Blocks.
function oeffne(zeilen, { nurLesen = false } = {}) {
  const doc = [...zeilen, '', 'Ende'].join('\n');
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: { anchor: doc.length },
      extensions: [
        markdown({ extensions: [LezerTable, TabelleImZitat] }),
        liveBlockWidgetsField,
        liveWidgetAuswahlFilter,
        EditorState.readOnly.of(nurLesen),
      ],
    }),
  });
  baumVollstaendig(view);
  paneEditors[0] = view;
  return view;
}

const tabelle = () => view.contentDOM.querySelector('.cm-live-block table.perspective-table');

function zelle(text) {
  const treffer = [...tabelle().querySelectorAll('th, td')].filter(
    (z) => z.textContent.trim() === text,
  );
  if (treffer.length !== 1) throw new Error(`Zelle "${text}": ${treffer.length} Treffer`);
  return treffer[0];
}

// Der Mausdruck und der Klick, wie der Browser sie nacheinander sendet.
function klick(ziel, button = 0) {
  const druck = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button });
  ziel.dispatchEvent(druck);
  if (button === 0 && ziel.isConnected) {
    ziel.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button }));
  }
  return druck;
}

const markenZeile = () => view.state.doc.lineAt(view.state.selection.main.head).text;
const hinterDerMarke = () => {
  const { head } = view.state.selection.main;
  return view.state.doc.sliceString(head, view.state.doc.lineAt(head).to);
};
const istOffen = () => tabelle() === null;

function erwarteGeschlossen(vorher) {
  expect(istOffen()).toBe(false);
  expect(view.state.selection.main.head).toBe(vorher);
}

const EINFACH = [
  'Absatz.',
  '',
  ...block('|+ Beschriftung', '|-', '! Kopf A', '! Kopf B', '|-', '| a1', '| b1', '|-', '| a2'),
];

describe('Klick öffnet den Block in der Quellzeile der Zelle (AK1, AK2)', () => {
  it('Datenzelle: Block offen, Schreibmarke am Anfang des Zell-Inhalts', () => {
    oeffne(EINFACH);
    const druck = klick(zelle('b1'));
    expect(druck.defaultPrevented).toBe(true);
    expect(istOffen()).toBe(true);
    expect(view.contentDOM.textContent).toContain('{|');
    expect(markenZeile()).toBe('| b1');
    expect(hinterDerMarke()).toBe('b1');
  });

  it('Kopfzelle einer nicht sortierbaren Tabelle', () => {
    oeffne(EINFACH);
    klick(zelle('Kopf B'));
    expect(istOffen()).toBe(true);
    expect(markenZeile()).toBe('! Kopf B');
  });

  it('Beschriftung: Schreibmarke am Anfang des Blocks', () => {
    oeffne(EINFACH);
    klick(tabelle().querySelector('caption'));
    expect(istOffen()).toBe(true);
    expect(markenZeile()).toBe(`${Z}perspective-table`);
    expect(hinterDerMarke()).toBe(`${Z}perspective-table`);
  });

  it('nach dem Schließen öffnet ein zweiter Klick den Block wieder', () => {
    oeffne(EINFACH);
    klick(zelle('a1'));
    expect(istOffen()).toBe(true);
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(istOffen()).toBe(false);
    klick(zelle('a2'));
    expect(istOffen()).toBe(true);
    expect(markenZeile()).toBe('| a2');
  });

  it('die rechte Maustaste lässt den Block geschlossen', () => {
    oeffne(EINFACH);
    const vorher = view.state.selection.main.head;
    expect(klick(zelle('a1'), 2).defaultPrevented).toBe(false);
    erwarteGeschlossen(vorher);
  });
});

describe('Info-Zeile des Zauns nach der Regel der Anzeige', () => {
  // Die Anzeige liest nur das erste Wort der Info-Zeile; gezeichnet und
  // klickbar muss deshalb auch ein Block mit einem Zusatz dahinter sein.
  for (const info of ['perspective-table meine', 'perspective-table\tmeine zweite']) {
    it(`«${info}» öffnet beim Klick in der Zeile der Zelle`, () => {
      const zeilen = [...EINFACH];
      zeilen[2] = Z + info;
      oeffne(zeilen);
      klick(zelle('b1'));
      expect(istOffen()).toBe(true);
      expect(markenZeile()).toBe('| b1');
    });
  }

  it('ein Wort, das nur so beginnt, ist keine Perspective-Tabelle', () => {
    const zeilen = [...EINFACH];
    zeilen[2] = `${Z}perspective-tabelle`;
    oeffne(zeilen);
    const vorher = view.state.selection.main.head;
    expect(tabelle()).toBe(null);
    klick(view.contentDOM.querySelector('.cm-live-block code'));
    expect(view.state.selection.main.head).toBe(vorher);
  });
});

describe('Bearbeiten aus (AK3)', () => {
  it('der Block öffnet ebenso, das Dokument bleibt unverändert', () => {
    oeffne(EINFACH, { nurLesen: true });
    const vorher = view.state.doc.toString();
    klick(zelle('a2'));
    expect(istOffen()).toBe(true);
    expect(markenZeile()).toBe('| a2');
    expect(view.state.readOnly).toBe(true);
    expect(view.state.doc.toString()).toBe(vorher);
  });
});

const SORTIERBAR = [
  `${Z}perspective-table`,
  '{|+sortable',
  '|-',
  '! Name',
  '! Wert',
  '|-',
  '| Birne',
  '| 2',
  '|-',
  '| Apfel',
  '| 1',
  '|}',
  Z,
];

describe('Bedienbares behält seine Wirkung (AK4)', () => {
  it('der Kopf einer sortierbaren Tabelle sortiert und öffnet nicht', () => {
    oeffne(SORTIERBAR);
    const vorher = view.state.selection.main.head;
    klick(zelle('Name'));
    erwarteGeschlossen(vorher);
    const spalte = [...tabelle().querySelectorAll('tbody tr')].map((r) => r.cells[0].textContent);
    expect(spalte).toEqual(['Apfel', 'Birne']);
  });

  it('nach einer Sortierung trifft der Klick die Quellzeile der Zelle (AK5)', () => {
    oeffne(SORTIERBAR);
    klick(zelle('Name'));
    klick(zelle('Birne'));
    expect(istOffen()).toBe(true);
    expect(markenZeile()).toBe('| Birne');
  });

  it('Schaltfläche und Bild in einer Zelle öffnen nicht', () => {
    oeffne(block('|-', '| Text', '| ![Bild](bild.png)', '|-', '|', `${Z}js`, 'let a = 1;', Z));
    const vorher = view.state.selection.main.head;
    for (const auswahl of ['img', 'button.code-copy-button']) {
      const ziel = tabelle().querySelector(auswahl);
      expect(ziel, auswahl).not.toBeNull();
      // Nur der Mausdruck: Er entscheidet über das Öffnen.
      const druck = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 });
      ziel.dispatchEvent(druck);
      expect(druck.defaultPrevented, auswahl).toBe(false);
      erwarteGeschlossen(vorher);
    }
  });
});

// 4T-003266: Ein Verweis in einer Zelle wirkt wie ein Verweis im übrigen Text.
describe('Verweis in einer Zelle öffnet sein Ziel', () => {
  const VERWEISE = block(
    '|-',
    '| Vor [[Ziel#Teil|Alias]] nach',
    '| [Netz](https://example.org)',
    '|-',
    '| #projekt',
    '| [**Fett**](b.md)',
  );

  // jsdom folgt einem nicht verhinderten Verweis-Klick mit einer Navigation,
  // die es nicht kann; der letzte Zuhörer hält vorher fest, was ankam.
  let verhindert;
  const letzter = (e) => {
    verhindert = e.defaultPrevented;
    e.preventDefault();
  };
  beforeEach(() => {
    verhindert = null;
    document.addEventListener('click', letzter);
  });
  afterEach(() => document.removeEventListener('click', letzter));

  // 4T-003267: Weicht die geschriebene Form des Ankers von der Adresse ab,
  // reist sie als fünftes Argument mit (`data-anker`).
  for (const [name, auswahl, href, wiki, ...anker] of [
    ['Wiki-Verweis', 'a.wikilink', 'Ziel.md#teil', true, { anker: 'Teil' }],
    ['Web-Adresse', 'a[href^="https:"]', 'https://example.org', false],
    ['Schlagwort', 'a.tag-link', '#tag:projekt', false],
    ['Auszeichnung im Verweis', 'a[href="b.md"] strong', 'b.md', false],
  ]) {
    it(name, () => {
      oeffne(VERWEISE);
      const vorher = view.state.selection.main.head;
      const druck = klick(tabelle().querySelector(auswahl));
      expect(aufrufe).toEqual([[0, href, wiki, null, ...anker]]);
      expect(druck.defaultPrevented).toBe(true);
      expect(verhindert).toBe(true);
      erwarteGeschlossen(vorher);
    });
  }

  it('in einer Einbettung gilt der Ordner der eingebetteten Datei', () => {
    oeffne(VERWEISE);
    const link = tabelle().querySelector('a.wikilink');
    const huelle = document.createElement('div');
    huelle.className = 'wiki-embed-md-body';
    huelle.dataset.embedBase = 'C:/Bereich/Unter/Emb.md';
    link.replaceWith(huelle);
    huelle.appendChild(link);
    klick(link);
    expect(aufrufe).toEqual([
      [0, 'Ziel.md#teil', true, 'C:/Bereich/Unter/Emb.md', { anker: 'Teil' }],
    ]);
  });

  it('ein Treffer einer Abfrage bleibt bei seinem eigenen Weg', () => {
    oeffne(VERWEISE);
    const link = tabelle().querySelector('a.wikilink');
    link.dataset.fmPath = '';
    klick(link);
    expect(aufrufe).toEqual([]);
  });

  it('der Klick neben den Verweis öffnet den Block in der Zeile der Zelle', () => {
    oeffne(VERWEISE);
    klick(zelle('Vor Alias nach'));
    expect(aufrufe).toEqual([]);
    expect(istOffen()).toBe(true);
    expect(markenZeile()).toBe('| Vor [[Ziel#Teil|Alias]] nach');
  });

  it('die rechte Maustaste folgt dem Verweis nicht', () => {
    oeffne(VERWEISE);
    expect(klick(tabelle().querySelector('a.wikilink'), 2).defaultPrevented).toBe(false);
    expect(aufrufe).toEqual([]);
  });
});

describe('Zuordnung von Zelle zu Quellzeile an den Rändern (AK5)', () => {
  const faelle = [
    [
      'mehrzeilige Zelle: die Zeile mit dem Zell-Zeichen, danach zählt es weiter',
      ['|-', '| oben', '', '- Punkt', '- Zwei', '| danach'],
      [['danach', '| danach']],
    ],
    [
      'überspannende Zellen',
      ['|-', '! colspan="2" | Breit', '|-', '| rowspan="2" | Hoch', '| r1', '|-', '| r2'],
      [
        ['Breit', '! colspan="2" | Breit', 'Breit'],
        ['Hoch', '| rowspan="2" | Hoch', 'Hoch'],
        ['r2', '| r2', 'r2'],
      ],
    ],
    [
      'Status-Klasse und Attribute stehen vor der Schreibmarke',
      ['|-.warn', '|.error align="right" | rot', '| zwei'],
      [['rot', '|.error align="right" | rot', 'rot']],
    ],
    [
      'erste Zeile ohne Trenner',
      ['! K1', '! K2', '|-', '| d1', '| d2'],
      [
        ['K2', '! K2'],
        ['d2', '| d2'],
      ],
    ],
    ['leerer Abschnitt', ['|-', '| e1', '|-', '|-', '| e2'], [['e2', '| e2']]],
    ['leere Zelle davor', ['|-', '|', '| voll'], [['voll', '| voll']]],
    [
      'Code-Block mit vier Zeichen, darin einer mit drei Zeichen und Zell-Zeichen',
      ['|-', '| vor', '|', `${Z4}text`, Z, '| kein Feld', Z, Z4, '| nach'],
      [['nach', '| nach']],
      '`'.repeat(5),
    ],
    [
      'privater Kommentar über Zeilen einer Zelle',
      ['|-', '| sichtbar %%verborgen', 'weiter%%', '| dahinter'],
      [['dahinter', '| dahinter']],
    ],
  ];
  for (const [name, rumpf, erwartungen, zaun = Z] of faelle) {
    for (const [text, zeile, rest] of erwartungen) {
      it(`${name}: «${text}»`, () => {
        oeffne([`${zaun}perspective-table`, '{|', ...rumpf, '|}', zaun]);
        klick(zelle(text));
        expect(istOffen()).toBe(true);
        expect(markenZeile()).toBe(zeile);
        if (rest) expect(hinterDerMarke()).toBe(rest);
      });
    }
  }

  it('ein Klick in die zweite Zeile einer mehrzeiligen Zelle trifft ihr Zell-Zeichen', () => {
    oeffne(block('|-', '| links', '|', '- Punkt', '- Zwei'));
    const punkte = tabelle().querySelectorAll('li');
    expect(punkte).toHaveLength(2);
    klick(punkte[1]);
    expect(istOffen()).toBe(true);
    expect(markenZeile()).toBe('|');
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(5);
  });

  it('innere Tabelle: es gilt die Zelle der äußeren, die sie enthält', () => {
    oeffne([
      `${Z4}perspective-table`,
      '{|',
      '|-',
      '| außen',
      '|.info',
      `${Z}perspective-table`,
      '{|',
      '|-',
      '| innen',
      '|}',
      Z,
      '| danach',
      '|}',
      Z4,
    ]);
    const innen = tabelle().querySelector('td table.perspective-table td');
    expect(innen.textContent).toBe('innen');
    klick(innen);
    expect(istOffen()).toBe(true);
    expect(markenZeile()).toBe('|.info');
  });
});

describe('Tabelle im Zitat und in der Hinweis-Box (AK5)', () => {
  const rumpf = block('|+ Titel', '|-', '! Kopf', '|-', '| z1', '|-', '| z2');

  for (const [name, kopf] of [
    ['Zitat', ['> Umsatz', '>']],
    ['Hinweis-Box', ['> [!note] Hinweis']],
  ]) {
    it(`${name}: die Schreibmarke steht hinter dem Präfix in der Zeile der Zelle`, () => {
      oeffne(['Davor.', '', ...kopf, ...zitat(rumpf)]);
      klick(zelle('z2'));
      expect(istOffen()).toBe(true);
      expect(markenZeile()).toBe('> | z2');
      expect(hinterDerMarke()).toBe('z2');
    });

    it(`${name}: die Beschriftung führt an den Anfang des Blocks`, () => {
      oeffne(['Davor.', '', ...kopf, ...zitat(rumpf)]);
      klick(tabelle().querySelector('caption'));
      expect(istOffen()).toBe(true);
      expect(markenZeile()).toBe(`> ${Z}perspective-table`);
      expect(hinterDerMarke()).toBe(`${Z}perspective-table`);
    });
  }

  it('doppeltes Zitat', () => {
    oeffne(zitat(zitat(rumpf)));
    klick(zelle('z1'));
    expect(istOffen()).toBe(true);
    expect(markenZeile()).toBe('> > | z1');
    expect(hinterDerMarke()).toBe('z1');
  });
});

describe('Gleichlauf mit dem Parser der Anzeige', () => {
  const proben = [
    [...block('|-', '! A', '! B', '|-', '| 1', '| 2')],
    [...block('! vor', '|-', '|-', '| x', 'weiter', '|-.ok', '|.warn align="left" | y')],
    [...block('| a', '|', `${Z4}text`, Z, '| drin', '|-', Z4, '| b')],
    [...block('| a', '~~~', '| drin', Z, '~~~~', '| b')],
    [...block('| a', '|', `${Z4}te\`xt`, '| drin', '|-', Z4, '| b')],
    [...block('|+ Titel', 'Rest der Beschriftung', '|-', '  | eingerückt', '  ! th')],
    [`${Z}perspective-table`, '', '{|', '| ohne Ende', Z],
    [`${Z}perspective-table`, 'kein Anfang', '| a', Z],
  ];
  it.each(proben.map((p, i) => [i + 1, p]))(
    'Probe %i: gleiche Zellen in gleicher Folge',
    (_, p) => {
      const gelesen = parsePerspectiveTableBlock(p.slice(1, -1).join('\n'));
      const ersteZeilen = (gelesen ? gelesen.rows : []).flatMap((r) =>
        r.cells.map((c) => c.content.split('\n')[0]),
      );
      const stellen = zellStellen(p);
      expect(stellen).toHaveLength(ersteZeilen.length);
      stellen.forEach((s, i) => {
        const rest = p[s.zeile].slice(s.spalte);
        // Eine leere Zell-Zeile nimmt im Parser ihre Folgezeile als erste Zeile.
        expect(rest === '' ? p[s.zeile + 1] : rest).toBe(ersteZeilen[i]);
      });
    },
  );
});

describe('Andere Blöcke bleiben unverändert (AK6)', () => {
  it('ein Block ohne gültige Tabelle bleibt beim Klick geschlossen', () => {
    oeffne([`${Z}perspective-table`, 'kein Tabellen-Anfang', Z]);
    const vorher = view.state.selection.main.head;
    const code = view.contentDOM.querySelector('.cm-live-block pre');
    expect(code).not.toBeNull();
    klick(code);
    expect(view.contentDOM.querySelector('.cm-live-block pre')).not.toBeNull();
    expect(view.state.selection.main.head).toBe(vorher);
  });

  it('eine Pipe-Tabelle bleibt beim Klick als Tabelle stehen', () => {
    oeffne(['| A | B |', '|---|---|', '| p1 | p2 |']);
    const ziel = [...view.contentDOM.querySelectorAll('.cm-live-block td')].find(
      (z) => z.textContent === 'p2',
    );
    klick(ziel);
    expect(view.contentDOM.querySelector('.cm-live-block table')).not.toBeNull();
    expect(markenZeile()).toBe('| p1 | p2 |');
  });
});
