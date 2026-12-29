// @vitest-environment jsdom
// 4T-003397: Eine Änderung an der Anzeige eines Ereignis-Blocks oder einer
// Datentabelle steht außerhalb des Live-Modus im bedienten Block oder nirgends,
// auch wenn Blöcke sich nur in den Leerzeilen am Schluss unterscheiden.
//
// Die Anzeige zählt einen Block in einem Zitat mit, der Zeilen-Scan des
// Dokuments nicht; dahinter ist die laufende Nummer um eins verschoben. Geprüft
// am Bedienweg mit dem Markup der echten Pipeline, verglichen wird stets das
// ganze Dokument.
//
// Eine Anzeige in einem Zitat, einem Hinweis-Kasten der Zitat-Schreibweise,
// einem Listenpunkt oder einer Begriffs-Erklärung wird außerhalb des Live-Modus
// immer abgewiesen, mit dem Hinweis für den Anwender: Der Scan kennt dort keinen
// wortgleichen Block, ein Treffer wäre stets ein anderer Block gleichen Inhalts.
// Den Hinweis-Kasten aus `::: typ` liest der Scan wie jeden Block außerhalb; eine
// Tabelle darin bleibt bedienbar, wie in der Fassung 1.166.1.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { EditorState } from '@codemirror/state';

global.fetch = async () => ({ ok: true, json: async () => de });

let neuAufbauen = () => {};
vi.mock('../../../src/renderer/modules/views/pane-render.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderPaneContent: () => neuAufbauen(),
}));

// Die Hinweis-Fläche der Statusleiste aus dem DOM-Gerüst von api-stub.js: Dorthin
// schreibt die Anwendung, was der Anwender beim Abweisen sieht.
const hinweis = document.querySelector('#statusbar-hint');

const { loadTranslations, applyTranslations } = await import('../../../src/renderer/i18n.js');
const { bindPerspectiveEventsEditor } =
  await import('../../../src/renderer/modules/events/events-editor.js');
const { applyPerspectiveEventsIfPresent } =
  await import('../../../src/renderer/modules/events/events-view.js');
const { applyPerspectiveEventsViewStates } =
  await import('../../../src/renderer/modules/events/events-view-state.js');
const { bindPerspectiveDatatableEditor } =
  await import('../../../src/renderer/modules/query/perspective-datatable-editor.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');
const { buildScriptOutputDom } =
  await import('../../../src/renderer/modules/query/perspective-script-view.js');
window.api.renderMarkdown = (text) => renderMarkdown(text, 'de');

// Je Block-Art der Inhalt in der Schreibweise ihres Schreibers, damit allein die
// bediente Stelle wechselt, und die Bedienung, die sie ändert.
const ARTEN = [
  {
    art: 'Ereignisse',
    sprache: 'perspective-events',
    nummer: 'evIndex',
    hinweis: 'events.hint.notFound',
    inhalt: (text, neu) => [
      `view: ${neu ? 'month' : 'table'}`,
      `| 2026-01-05 |   | ${text} |   |   |   |   |   |   |`,
    ],
    ziel: '.pev-viewbtn[data-ev-viewbtn="month"]',
    zurueck: '.pev-viewbtn[data-ev-viewbtn="table"]',
  },
  {
    art: 'Datentabelle',
    sprache: 'perspective-datatable',
    nummer: 'dtIndex',
    hinweis: 'datatable.hint.notFound',
    inhalt: (text, neu) => [
      'columns: Posten:text, Erledigt:boolean',
      `| ${text} | ${neu ? 'x' : ' '} |`,
    ],
    ziel: 'tr[data-dt-row="0"] td[data-dt-col="1"]',
    zurueck: 'tr[data-dt-row="0"] td[data-dt-col="1"]',
  },
];

let wurzel;
let schritte;

beforeEach(async () => {
  await loadTranslations('de');
});

afterEach(() => {
  wurzel.remove();
  paneEditors.length = 0;
  neuAufbauen = () => {};
});

function seite(quelle) {
  state.panes[0].tabs = [{ path: 'C:/Bereich/Seite.md', viewMode: 'split' }];
  state.panes[0].activeIndex = 0;
  schritte = 0;
  hinweis.textContent = '';
  paneEditors[0] = {
    state: EditorState.create({ doc: quelle }),
    dispatch(spec) {
      schritte += 1;
      this.state = this.state.update(spec).state;
    },
  };
  wurzel = document.createElement('div');
  wurzel.className = 'pane-group';
  wurzel.dataset.pane = '0';
  document.body.appendChild(wurzel);
  bindPerspectiveEventsEditor(wurzel);
  bindPerspectiveDatatableEditor(wurzel);
  neuAufbauen = () => {
    const text = paneEditors[0].state.doc.toString();
    wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(text, 'de')}</div>`;
    applyTranslations(wurzel);
    applyPerspectiveEventsIfPresent(wurzel);
    applyPerspectiveEventsViewStates(wurzel);
  };
  neuAufbauen();
}

// Die Ausgabe steht wie im Programm im Behälter ihres Skript-Blocks.
function haengeSkriptAusgabeEin(knoten) {
  const behaelter = document.createElement('div');
  behaelter.className = 'perspective-script';
  behaelter.appendChild(buildScriptOutputDom(knoten, '', (k) => k));
  wurzel.querySelector('.markdown-body').appendChild(behaelter);
  return behaelter;
}

describe('Raster aus einzelnen Elementen in der Ausgabe eines Skript-Blocks', () => {
  it('ändert die leere Datentabelle des Dokuments nicht', () => {
    const quelle = '```perspective-datatable\n```\n';
    seite(quelle);
    const knopf = { kind: 'el', tag: 'span', attrs: { class: 'pdt-add-btn' }, children: [] };
    const raster = { class: 'perspective-datatable' };
    const ausgabe = haengeSkriptAusgabeEin([
      { kind: 'el', tag: 'div', attrs: raster, children: [knopf] },
    ]);
    ausgabe
      .querySelector('.pdt-add-btn')
      .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(paneEditors[0].state.doc.toString()).toBe(quelle);
    expect(schritte).toBe(0);
    expect(hinweis.textContent).toBe(de['datatable.hint.notFound']);
  });
});

describe.each(ARTEN)('$art: Block außerhalb des Live-Modus wiederfinden', (a) => {
  // Ein Block: leer = Leerzeilen am Schluss, offen = ohne Schließ-Zeile, neu =
  // nach der Änderung, text = Inhalt. Einschub: zitat = im Zitat, kasten = im
  // Hinweis-Kasten, liste = im Listenpunkt, begriff = in der Begriffs-Erklärung.
  // box = Hinweis-Kasten aus Doppelpunkten: 'aussen' um alles Übrige herum (kein
  // Einschub), 'imZitat' samt Block hinter dem Zitat-Zeichen. ein = Leerzeichen,
  // um die der Block eingerückt ist (bis drei bleibt er ein Block).
  const zeilen = ({ box, ...b }) => {
    if (!box) return zeilenOhneBox(b);
    const innen = ['::: note', zeilenOhneBox(b), ':::'].join('\n');
    return box === 'imZitat' ? innen.replace(/^/gm, '> ') : innen;
  };
  const zeilenOhneBox = ({
    leer = 0,
    zitat,
    kasten,
    liste,
    begriff,
    offen,
    neu,
    ein = 0,
    text = 'Erster',
  }) => {
    const block = ['```' + a.sprache, ...a.inhalt(text, neu), ...Array(leer).fill('')];
    if (!offen) block.push('```');
    const vor = zitat || kasten ? '> ' : liste ? '  ' : begriff ? '    ' : '';
    const kopf = kasten ? ['> [!note] Titel'] : liste ? ['- Punkt', ''] : [];
    if (begriff) kopf.push('Begriff', ': Erklärung', '');
    const rand = ' '.repeat(ein);
    return [...kopf, ...block.map((z) => vor + (z ? rand + z : z))].join('\n');
  };
  const einschub = (b) => !!(b.zitat || b.kasten || b.liste || b.begriff || b.box === 'imZitat');
  const dokument = (bloecke, ende = '\n') => bloecke.map(zeilen).join('\n\nDazwischen\n\n') + ende;

  // Bedient die Anzeige des Blocks an der Stelle platz und nennt den Block, in
  // dem die Änderung steht. Der Schreiber lässt die Leerzeilen am Schluss des
  // beschriebenen Blocks weg, beim offenen Block auch das Zeilenende der Datei.
  const bediene = (bloecke, platz, ende = '\n') => {
    const quelle = dokument(bloecke, ende);
    seite(quelle);
    const anzeigen = [...wurzel.querySelectorAll(`.${a.sprache}`)];
    // Die Nummern kommen aus dem Render-Weg: Ein Block im Einschub zählt mit.
    expect(anzeigen.map((el) => el.dataset[a.nummer])).toEqual(bloecke.map((_, i) => String(i)));
    const EINSCHUB = 'blockquote, .callout:not([data-callout-container]), li, dd';
    const imEinschub = anzeigen.map((el) => !!el.closest(EINSCHUB));
    expect(imEinschub).toEqual(bloecke.map(einschub));
    const ziel = anzeigen[platz].querySelector(a.ziel);
    ziel.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    const nachher = paneEditors[0].state.doc.toString();
    if (schritte === 0 && nachher === quelle) {
      // Abgewiesen wird nie stumm: Der Anwender sieht den Hinweis.
      expect(hinweis.textContent).toBe(de[a.hinweis]);
      return 'abgewiesen';
    }
    expect(hinweis.textContent).toBe('');
    const treffer = bloecke.findIndex((b, i) => {
      const danach = bloecke.map((x, j) => (i === j ? { ...x, leer: 0, neu: true } : x));
      return nachher === dokument(danach, b.offen ? '' : ende);
    });
    return treffer < 0 ? nachher : treffer;
  };

  const ZITAT = { zitat: true, text: 'Im Zitat' };

  for (const [p, q] of [
    [0, 1],
    [0, 2],
    [1, 0],
    [2, 0],
  ]) {
    for (const [platz, name] of [
      [1, 'erste'],
      [2, 'zweite'],
    ]) {
      it(`hinter einem Zitat, Leerzeilen am Schluss ${p} und ${q}: bedient und beschrieben wird der ${name}`, () => {
        expect(bediene([ZITAT, { leer: p }, { leer: q }], platz)).toBe(platz);
      });
    }
  }

  for (const [leer, ende, name] of [
    [0, '\n', 'Datei mit Zeilenende'],
    [0, '', 'Datei ohne Zeilenende'],
    [1, '\n', 'Datei mit Zeilenende, der erste Block mit Leerzeile'],
    [1, '', 'Datei ohne Zeilenende, der erste Block mit Leerzeile'],
  ]) {
    it(`Block ohne Schließ-Zeile hinter einem gleichen Inhalts: beschrieben wird der offene (${name})`, () => {
      expect(bediene([{ leer }, { offen: true }], 1, ende)).toBe(1);
    });
  }

  for (const [zitat, block] of [
    [1, 0],
    [0, 2],
  ]) {
    it(`im Zitat bedient, Leerzeilen am Schluss ${zitat}, dahinter ein Block mit ${block}: abgewiesen`, () => {
      expect(bediene([{ zitat: true, leer: zitat }, { leer: block }], 0)).toBe('abgewiesen');
    });
  }

  // Zwei wortgleiche Blöcke sind bei verschobener Nummer nicht zu unterscheiden:
  // Der erste trifft über die Nummer den zweiten, der zweite wird abgewiesen. So
  // verhielt sich schon die Fassung 1.166.1.
  it('bekannte Grenze: zwei wortgleiche Blöcke hinter einem Zitat, bedient der erste', () => {
    expect(bediene([ZITAT, {}, {}], 1)).toBe(2);
  });

  it('bekannte Grenze: zwei wortgleiche Blöcke hinter einem Zitat, bedient der zweite', () => {
    expect(bediene([ZITAT, {}, {}], 2)).toBe('abgewiesen');
  });

  // Ohne verschobene Nummer entscheidet sie unter wortgleichen Blöcken richtig.
  for (const platz of [0, 1]) {
    it(`zwei wortgleiche Blöcke ohne Zitat davor: bedient und beschrieben wird der an Platz ${platz}`, () => {
      expect(bediene([{}, {}], platz)).toBe(platz);
    });
  }

  // Einen Block mit Leerzeile am Schluss fand 1.166.1 nie. Gibt es mehrere
  // wortgleiche, wird deshalb abgewiesen statt nach der Nummer geschrieben: Bei
  // verschobener Nummer träfe sie den Nachbarn.
  for (const [davor, name] of [
    [[ZITAT], 'hinter einem Zitat'],
    [[], 'ohne Zitat davor'],
  ]) {
    for (const platz of [0, 1]) {
      it(`bekannte Grenze: zwei wortgleiche Blöcke mit Leerzeile am Schluss ${name}, bedient Platz ${platz}: abgewiesen`, () => {
        const bloecke = [...davor, { leer: 1 }, { leer: 1 }];
        expect(bediene(bloecke, davor.length + platz)).toBe('abgewiesen');
      });
    }
  }

  // Eine Anzeige im Einschub ist am Inhalt nicht von einem wortgleichen Block
  // außerhalb zu unterscheiden; ohne Sperre landete die Änderung dort, ohne
  // Leerzeile am Schluss schon in 1.166.1. Die Sperre weist sie ab.
  for (const [ort, name] of [
    ['zitat', 'im Zitat'],
    ['kasten', 'im Hinweis-Kasten'],
    ['liste', 'im Listenpunkt'],
    ['begriff', 'in der Begriffs-Erklärung'],
  ]) {
    for (const leer of [0, 1]) {
      it(`${name} bedient, ein wortgleicher Block dahinter, Leerzeilen am Schluss ${leer}: abgewiesen`, () => {
        expect(bediene([{ [ort]: true, leer }, { leer }], 0)).toBe('abgewiesen');
      });
    }
    it(`${name} bedient, davor ein wortgleicher Block und einer mit Leerzeile am Schluss: abgewiesen`, () => {
      expect(bediene([{}, { leer: 1 }, { [ort]: true }], 2)).toBe('abgewiesen');
    });
    it(`ein Block ${name} davor: bedient und beschrieben wird der Block dahinter`, () => {
      expect(bediene([{ [ort]: true, text: 'Im Einschub' }, { leer: 1 }], 1)).toBe(1);
    });
  }

  // Der Hinweis-Kasten aus Doppelpunkten ist kein Einschub: Der Scan findet den
  // Block darin und zählt ihn mit, die Nummer stimmt. 1.166.1 änderte ihn richtig.
  const BOX = { box: 'aussen' };
  it('im Kasten aus Doppelpunkten: bedient und beschrieben wird der Block im Kasten', () => {
    expect(bediene([BOX], 0)).toBe(0);
    expect(wurzel.querySelector(`.callout[data-callout-container] .${a.sprache}`)).not.toBeNull();
  });
  it('im Kasten aus Doppelpunkten, Leerzeile am Schluss: bedient und beschrieben wird der Block im Kasten', () => {
    expect(bediene([{ ...BOX, leer: 1 }], 0)).toBe(0);
  });
  for (const [bloecke, platz, name] of [
    [[BOX, {}], 0, 'im Kasten aus Doppelpunkten bedient, ein wortgleicher Block dahinter'],
    [[BOX, {}], 1, 'hinter einem wortgleichen Block im Kasten aus Doppelpunkten bedient'],
    [[{}, BOX], 1, 'im Kasten aus Doppelpunkten bedient, ein wortgleicher Block davor'],
    [
      [{ ...BOX, text: 'Im Kasten' }, { leer: 1 }],
      1,
      'hinter einem Kasten aus Doppelpunkten, Leerzeile am Schluss',
    ],
    [
      [BOX, { leer: 1 }],
      0,
      'im Kasten aus Doppelpunkten bedient, dahinter der gleiche mit Leerzeile am Schluss',
    ],
  ]) {
    it(`${name}: beschrieben wird der bediente Block`, () => {
      expect(bediene(bloecke, platz)).toBe(platz);
    });
  }
  // Im Kasten aus Doppelpunkten gilt die Sperre weiter, sobald ein Einschub dazukommt.
  for (const [block, name] of [
    [{ box: 'imZitat' }, 'Kasten aus Doppelpunkten im Zitat'],
    [{ ...BOX, liste: true }, 'Listenpunkt im Kasten aus Doppelpunkten'],
    [{ ...BOX, kasten: true }, 'Hinweis-Kasten der Zitat-Schreibweise im Kasten aus Doppelpunkten'],
    [{ ...BOX, zitat: true }, 'Zitat im Kasten aus Doppelpunkten'],
  ]) {
    it(`${name} bedient, ein wortgleicher Block dahinter: abgewiesen`, () => {
      expect(bediene([block, {}], 0)).toBe('abgewiesen');
    });
  }

  // Einen eingerückten Block sieht der Vergleich nicht wortgleich: Die Anzeige
  // trägt den Inhalt ohne Einrückung, der Scan mit. Ein Block ohne Schließ-Zeile
  // im Kasten reicht im Scan über das Kasten-Ende hinaus. In beiden Fällen bleibt
  // als einziger wortgleicher der Nachbar. Mit Leerzeile am Schluss wies 1.166.1
  // das ab; es zählt deshalb nur ein Block an der Zeile der Anzeige.
  for (const ein of [1, 3]) {
    for (const [bloecke, platz, name] of [
      [[{ ein, leer: 1 }, { leer: 1 }], 0, 'ein wortgleicher Block dahinter'],
      [[{ leer: 1 }, { ein, leer: 1 }], 1, 'ein wortgleicher Block davor'],
      [[{ ...BOX, ein, leer: 1 }, { leer: 1 }], 0, 'im Kasten aus Doppelpunkten'],
    ]) {
      it(`um ${ein} eingerückt mit Leerzeile am Schluss bedient, ${name}: abgewiesen`, () => {
        expect(bediene(bloecke, platz)).toBe('abgewiesen');
      });
    }
  }
  it('ohne Schließ-Zeile im Kasten aus Doppelpunkten, Leerzeile am Schluss, ein wortgleicher Block davor: abgewiesen', () => {
    expect(bediene([{ leer: 1 }, { ...BOX, offen: true, leer: 1 }], 1)).toBe('abgewiesen');
  });
  // Ohne Leerzeile am Schluss trifft der eingerückte Block wie in 1.166.1 den Nachbarn.
  it('bekannte Grenze: eingerückt ohne Leerzeile am Schluss bedient, beschrieben wird der wortgleiche Block dahinter', () => {
    expect(bediene([{ ein: 2 }, {}], 0)).toBe(1);
  });
  // Runde 9 des Gegenlesens: Der bediente Block ist für den Scan nicht wortgleich,
  // und neben dem wortgleichen Block steht einer, der sich nur durch eine Leerzeile
  // am Schluss unterscheidet. 1.166.1 sah zwei gleiche und wies ab.
  it.each([1, 3])(
    'um %i eingerückt ohne Leerzeile am Schluss, dahinter ein wortgleicher Block und einer mit Leerzeile am Schluss: abgewiesen',
    (ein) => {
      expect(bediene([{ ein }, {}, { leer: 1 }], 0)).toBe('abgewiesen');
      expect(bediene([{ ein }, { leer: 1 }, {}], 0)).toBe('abgewiesen');
    },
  );
  it('ohne Schließ-Zeile im Kasten aus Doppelpunkten, davor ein wortgleicher Block und einer mit Leerzeile am Schluss: abgewiesen', () => {
    expect(bediene([{}, { leer: 1 }, { ...BOX, offen: true }], 2)).toBe('abgewiesen');
    expect(bediene([{ leer: 1 }, {}, { ...BOX, offen: true }], 2)).toBe('abgewiesen');
  });
  // Die Zeile der Anzeige zählt im ganzen Dokument, auch hinter Kopf-Daten und
  // einem privaten Kommentar über mehrere Zeilen.
  it('Leerzeile am Schluss hinter Kopf-Daten und privatem Kommentar: beschrieben wird der Block', () => {
    const kopf = '---\ntitel: Probe\n---\n\n%%\nprivat\nzwei Zeilen\n%%\n\nText\n\n';
    seite(kopf + dokument([{ leer: 1 }]));
    const ziel = wurzel.querySelector(`.${a.sprache} ${a.ziel}`);
    ziel.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(hinweis.textContent).toBe('');
    expect(paneEditors[0].state.doc.toString()).toBe(kopf + dokument([{ neu: true }]));
  });

  it('im Zitat bedient, dahinter ein fremder Block, ein wortgleicher und einer mit Leerzeile: abgewiesen', () => {
    expect(bediene([{ zitat: true }, { text: 'Fremd' }, {}, { leer: 1 }], 0)).toBe('abgewiesen');
  });

  // Nach dem Schreiben trägt die Anzeige den neuen Inhalt mit einem Zeilenende;
  // beim Block ohne Schließ-Zeile hat das Dokument es verloren. Eine zweite
  // Bedienung derselben, noch nicht neu aufgebauten Anzeige findet ihn trotzdem.
  it('Block ohne Schließ-Zeile: zweite Bedienung derselben Anzeige wird nicht abgewiesen', () => {
    seite(dokument([{ offen: true }]));
    neuAufbauen = () => {};
    const quelle = paneEditors[0].state.doc.toString();
    for (const [stelle, zahl] of [
      [a.ziel, 1],
      [a.zurueck, 2],
    ]) {
      const ziel = wurzel.querySelector(`.${a.sprache} ${stelle}`);
      ziel.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      expect(schritte).toBe(zahl);
    }
    // Die zweite Bedienung nimmt die erste zurück; es fehlt allein das Zeilenende der Datei.
    expect(paneEditors[0].state.doc.toString()).toBe(quelle.replace(/\n$/, ''));
  });

  // Die Markdown-Ausgabe eines Skript-Blocks ist ein eigener Text mit eigener
  // Zeilen-Zählung: Ein Block darin steht nicht im Dokument. Trägt das Dokument
  // einen wortgleichen, träfe die Bedienung sonst diesen, mit Leerzeile am
  // Schluss über die gleiche Öffner-Zeile, ohne sie schon in 1.166.1.
  for (const leer of [0, 1]) {
    for (const [vor, name] of [
      ['', 'an derselben Zeile'],
      ['Vorspann\n\n', 'an einer anderen Zeile'],
    ]) {
      it(`in der Ausgabe eines Skript-Blocks bedient, ein wortgleicher Block im Dokument ${name}, Leerzeilen am Schluss ${leer}: abgewiesen`, () => {
        const quelle = dokument([{ leer }]);
        seite(quelle);
        haengeSkriptAusgabeEin([{ kind: 'md', text: vor + quelle }]);
        applyPerspectiveEventsIfPresent(wurzel);
        applyPerspectiveEventsViewStates(wurzel);
        const ziel = wurzel.querySelector(`.perspective-script-md .${a.sprache} ${a.ziel}`);
        ziel.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
        expect(paneEditors[0].state.doc.toString()).toBe(quelle);
        expect(schritte).toBe(0);
        expect(hinweis.textContent).toBe(de[a.hinweis]);
      });
    }
  }

  it('ein einzelner Block mit zwei Leerzeilen am Schluss wird wiedergefunden', () => {
    expect(bediene([{ leer: 2 }], 0)).toBe(0);
  });
});
