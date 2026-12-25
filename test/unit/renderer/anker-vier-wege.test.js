// @vitest-environment jsdom
// Anzeige, Sprung, Inhaltsverzeichnis und Einbettung finden zu einem Anker
// dieselbe Überschrift.
//
// Maßstab ist die gerenderte Ansicht: Sie setzt die Anker, auf die ein Verweis
// zeigt. Gefahren wird im DOM der Anwendung (index.html) mit echtem Öffnen,
// echtem Editor und echter Markdown-Anzeige; ersetzt ist nur die Prozess-Grenze,
// deren Anker-Funktionen hier dieselben Kern-Funktionen sind wie im Preload.
// Gemessen wird, WELCHE Überschrift ein Weg trifft, nicht die Lage am Bildschirm.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as kern from '../../../src/shared/markdown/markdown.js';
import { ueberschriftenAnker } from '../../../src/shared/markdown/plugins/toc.js';
import { githubLikeSlug } from '../../../src/shared/markdown/slug.js';
import { extractEmbedSnippet } from '../../../src/main/index/embed.js';
import { scriptBlock, sectionBody } from '../../../src/shared/workflows/workflow-document.js';
import { applyContentEdit } from '../../../src/shared/workflows/workflow-edit.js';
import { RECHEN_ZEITLIMIT } from '../../zeitlimits.js';
import './api-stub.js';

const seite = fs.readFileSync(
  path.join(import.meta.dirname, '../../../src/renderer/index.html'),
  'utf8',
);
document.body.innerHTML = new DOMParser().parseFromString(seite, 'text/html').body.innerHTML;

const dateien = new Map();
const gerollt = [];
Object.assign(window.api, {
  reportMenuState: () => {},
  getHistoryState: async () => ({ source: 'app', effective: false, mddExists: false }),
  renderMarkdown: (text, _basis, opts) => kern.renderMarkdown(text, 'de', opts),
  readFile: async (p) => ({ ok: true, path: p, content: dateien.get(p) }),
  ueberschriftenAnker: (text) => ueberschriftenAnker(kern.md, text),
  slugifyHeading: (text) => githubLikeSlug(String(text || '')),
});
// Alles Übrige der Brücke ist für diese Frage ohne Belang und antwortet leer.
const bruecke = window.api;
window.api = new Proxy(bruecke, {
  get: (ziel, name) => {
    if (name in ziel) return ziel[name];
    return String(name).startsWith('on') ? () => {} : () => Promise.resolve(undefined);
  },
});
// jsdom kennt `CSS.escape` nicht; für die Anker dieser Fälle genügt die Kurzform.
window.CSS = { escape: (text) => String(text).replace(/[^\p{L}\p{N}_-]/gu, '\\$&') };
globalThis.CSS = window.CSS;
Element.prototype.scrollIntoView = function () {
  gerollt.push(this);
};

const { bindAppUi } = await import('../../../src/renderer/modules/app/app-bindings.js');
const { getPaneEls, state } = await import('../../../src/renderer/modules/app/app-state.js');
const { openInPane } = await import('../../../src/renderer/modules/tabs/tabs.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { jumpToHeading } = await import('../../../src/renderer/modules/panels/panel-outline.js');
const { findHeadingLineForSlug, holeSprungNach, navigateToAnchorInPane, scrollToAnchorAfterOpen } =
  await import('../../../src/renderer/modules/views/anchor-navigation.js');
const { bindTocKlicks } = await import('../../../src/renderer/modules/live/live-interaction.js');
const { syntaxTree } = await import('@codemirror/language');
const { markdown } = await import('@codemirror/lang-markdown');
const { EditorState } = await import('@codemirror/state');
const { EditorView } = await import('@codemirror/view');
const { baumVollstaendig } = await import('./syntax-baum-helfer.js');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const lese = () =>
  document.querySelector('.pane-group[data-pane="0"] .pane-rendered .markdown-body');
const schreibZeile = () => {
  const { doc, selection } = paneEditors[0].state;
  return doc.lineAt(selection.main.head).text;
};

async function oeffne(name, text, viewMode) {
  dateien.set(name, text);
  state.defaultViewMode = viewMode;
  await openInPane(0, [name]);
  await pause(50);
}

beforeAll(() => {
  bindAppUi();
});

beforeEach(() => {
  state.activePaneIndex = 0;
  gerollt.length = 0;
});

afterEach(() => {
  for (const pane of state.panes) {
    pane.tabs = [];
    pane.activeIndex = -1;
  }
});

// Je Überschrift: ihre Zeile im Quelltext und der Anker, den die Anzeige setzt.
const FORMEN = [
  { form: 'ohne Auszeichnung', zeile: '# Anfang', anker: 'anfang' },
  { form: 'Fett mit Sternen', zeile: '## Ein **fetter** Titel', anker: 'ein-fetter-titel' },
  { form: 'Wiki-Verweis', zeile: '## Siehe [[Start]]', anker: 'siehe-start' },
  { form: 'Wiki-Verweis mit Anzeigetext', zeile: '## Zur [[Start|Seite]]', anker: 'zur-seite' },
  { form: 'Verweis', zeile: '## Zum [Ziel](https://example.org)', anker: 'zum-ziel' },
  { form: 'Kursiv mit Unterstrich', zeile: '## Ein _schräger_ Titel', anker: 'ein-schrager-titel' },
  { form: 'Fett mit Unterstrichen', zeile: '## Ein __starker__ Titel', anker: 'ein-starker-titel' },
  { form: 'eigene Kennung', zeile: '## Eigene Kennung {#eigen}', anker: 'eigen' },
  { form: 'gleichnamig, die erste', zeile: '## Gleich', anker: 'gleich' },
  { form: 'gleichnamig, die zweite', zeile: '### Gleich', anker: 'gleich-1' },
  { form: 'unterstrichen (Setext)', zeile: 'Mit Unterstreichung', anker: 'mit-unterstreichung' },
];
const DOKUMENT = [
  ...FORMEN.slice(0, -1).flatMap((f) => [f.zeile, '', `Text zu ${f.anker}.`, '']),
  'Mit Unterstreichung',
  '-------------------',
  '',
  'Text zu mit-unterstreichung.',
  '',
].join('\n');
const zeileVon = (text) => DOKUMENT.split('\n').indexOf(text) + 1;

describe('Anzeige setzt die Anker, auf die sich die Fälle stützen', () => {
  it('Anker in Dokument-Reihenfolge', async () => {
    await oeffne('C:/B/Titel.md', DOKUMENT, 'rendered');
    const ids = [...lese().querySelectorAll('h1, h2, h3')].map((h) => h.id);
    expect(ids).toEqual(FORMEN.map((f) => f.anker));
  });
});

describe('Klick im Inhaltsverzeichnis rollt «Gerendert» zur Überschrift', () => {
  for (const { form, zeile, anker } of FORMEN) {
    it(form, async () => {
      await oeffne('C:/B/Titel.md', DOKUMENT, 'rendered');
      baumVollstaendig(paneEditors[0]);
      gerollt.length = 0;
      jumpToHeading(0, zeileVon(zeile));
      expect(gerollt.filter((el) => lese().contains(el)).map((el) => el.id)).toEqual([anker]);
    });
  }

  for (const [ort, vorspann] of Object.entries({
    'im Kopf-Block': ['---', 'thema: Gleich', '---', '', '# Anfang', '', '## thema: Gleich', ''],
    'in einem privaten Kommentar': ['# Anfang', '', '%%', '## Gleich', '%%', '', '## Gleich', ''],
  })) {
    it(`gleichnamige Zeile ${ort} zählt nicht mit`, async () => {
      const text = [...vorspann, 'Text.', ''].join('\n');
      await oeffne('C:/B/Vorspann.md', text, 'rendered');
      baumVollstaendig(paneEditors[0]);
      const ziel = [...lese().querySelectorAll('h2')].map((h) => h.id);
      expect(ziel).toHaveLength(1);
      gerollt.length = 0;
      jumpToHeading(0, vorspann.lastIndexOf(vorspann.at(-2)) + 1);
      expect(gerollt.filter((el) => lese().contains(el)).map((el) => el.id)).toEqual(ziel);
    });
  }
});

describe('Einbettung ![[Datei#Anker]] findet den Abschnitt', () => {
  for (const { form, zeile, anker } of FORMEN) {
    it(form, () => {
      const ausschnitt = extractEmbedSnippet(DOKUMENT, anker);
      expect(ausschnitt === null ? null : ausschnitt.split('\n')[0]).toBe(zeile);
    });
  }

  it('bisherige Schreibweise mit dem Titel samt Auszeichnung', () => {
    expect(extractEmbedSnippet(DOKUMENT, 'Ein _schräger_ Titel')).toMatch(/^## Ein _schräger_/);
  });

  it('Kommentar-Zeile im Kopf-Block ist keine Überschrift', () => {
    const text = ['---', '# Gleich', 'a: 1', '---', '', '## Gleich', '', 'Offen.', ''].join('\n');
    expect(extractEmbedSnippet(text, 'gleich')).toBe('## Gleich\n\nOffen.\n');
  });

  it('unbekannter Anker: keine Einbettung', () => {
    expect(extractEmbedSnippet(DOKUMENT, 'gibt-es-nicht')).toBe(null);
  });

  // 4T-003404 (Nachtrag Fehler-Release 2): Ein Ziel mit Raute endet wie im
  // Release 1.166.1 erst an der nächsten Raute; die unterstrichene Überschrift
  // beendet es nicht mehr (Akzeptanzkriterium 5 von 4T-003195).
  it('eine unterstrichene Überschrift beendet den Abschnitt eines Ziels mit Raute nicht', () => {
    const text = ['## Davor', '', 'Text.', '', 'Danach', '------', '', 'Fremd.', ''].join('\n');
    expect(extractEmbedSnippet(text, 'davor')).toBe(text);
  });

  it('gleichnamige Zeile in einem privaten Kommentar ist kein Abschnitt', () => {
    const text = ['%%', '## Gleich', 'Geheim.', '%%', '', '## Gleich', '', 'Offen.', ''].join('\n');
    expect(extractEmbedSnippet(text, 'gleich')).toContain('Offen.');
  });
});

describe('Alle vier Wege liefern zu einem Anker dieselbe Zeile', () => {
  it('Anzeige, Sprung, Inhaltsverzeichnis, Einbettung', async () => {
    await oeffne('C:/B/Titel.md', DOKUMENT, 'rendered');
    const view = baumVollstaendig(paneEditors[0]);
    const zeilen = DOKUMENT.split('\n');
    const gemessen = FORMEN.map(({ anker, zeile }) => {
      const el = lese().querySelector(`[id="${CSS.escape(anker)}"]`);
      gerollt.length = 0;
      jumpToHeading(0, zeileVon(zeile));
      const ausschnitt = extractEmbedSnippet(DOKUMENT, anker);
      return {
        anker,
        anzeige: el ? Number(el.dataset.sourceLine) : 0,
        sprung: findHeadingLineForSlug(view, anker),
        verzeichnis: gerollt.includes(el) ? zeileVon(zeile) : 0,
        einbettung: ausschnitt === null ? 0 : zeilen.indexOf(ausschnitt.split('\n')[0]) + 1,
      };
    });
    expect(gemessen).toEqual(
      FORMEN.map(({ anker, zeile }) => {
        const z = zeileVon(zeile);
        return { anker, anzeige: z, sprung: z, verzeichnis: z, einbettung: z };
      }),
    );
  });
});

// Workflow-Befehle suchen ihren Abschnitt mit derselben Heimat wie die
// Einbettung. Ihr Verhalten bei eindeutigen und bei gleichnamigen Titeln bleibt.
describe('Workflow-Befehle finden ihren Abschnitt wie bisher', () => {
  const einfuegen = (text, heading) =>
    applyContentEdit(text, { op: 'insert', position: { kind: 'under', heading }, text: 'NEU' });

  it('insert … under: eindeutiger Titel samt Auszeichnung', () => {
    const text = '# A\n\n## Ein _schräger_ Titel\n\nText.\n';
    expect(einfuegen(text, 'Ein _schräger_ Titel')).toMatchObject({
      ok: true,
      text: '# A\n\n## Ein _schräger_ Titel\nNEU\n\nText.\n',
    });
  });

  it('zwei gleichnamige Überschriften: weiter mehrdeutig, nichts geschrieben', () => {
    const text = '## Gleich\n\nEins.\n\n## Gleich\n\nZwei.\n';
    expect(einfuegen(text, 'Gleich')).toEqual({ ok: false, code: 'headingAmbiguous' });
    expect(sectionBody(text, 'Gleich')).toEqual({ ok: false, code: 'sectionAmbiguous' });
  });
});

// Beim Anlegen zerlegt der Editor nur den Anfang, danach ohne Fokus nur ein
// Stück über die sichtbare Stelle hinaus. Das Ziel liegt weit dahinter. Ein
// schlanker Editor genügt: Gefragt ist die Zeilensuche, nicht die Anzeige.
// Die Fälle warten auf die Rechnung des Zerlegers, daher die Zeitgrenze je Fall.
describe('Sprung in ein langes Dokument', { timeout: RECHEN_ZEITLIMIT }, () => {
  const ABSATZ = 'Ein Absatz mit rund achtzig Zeichen Text, damit das Dokument lang wird.\n\n';
  const text = (n) => `# Anfang\n\n${ABSATZ.repeat(n)}## Ganz hinten\n\nZiel.\n`;
  const LANG = text(5000);
  let bisher;
  let view;

  function editorMit(doc, viewMode) {
    bisher = paneEditors[0];
    view = new EditorView({
      state: EditorState.create({ doc, extensions: [markdown()] }),
      parent: document.body,
    });
    paneEditors[0] = view;
    state.panes[0].tabs = [{ path: 'C:/B/Lang.md', viewMode }];
    state.panes[0].activeIndex = 0;
  }

  afterEach(() => {
    paneEditors[0] = bisher;
    view.destroy();
  });

  // Reicht die Zeitgrenze des Sprungs unter Last nicht, holt das Programm ihn
  // nach; der Fall wartet deshalb auf die Ankunft statt eine feste Zeit. Gemessen
  // mit erschöpftem Zerlege-Budget (test/zerlege-budget.js) im Linux-Container:
  // bis zu 1,9 s. Die Grenze liegt weit darüber, denn geprüft wird, dass der Sprung
  // ankommt, nicht wie schnell. Wer entfallen soll, muss länger als die gemessene
  // Zeit ausbleiben, sonst wäre der Fall auch bei einem späten Sprung grün.
  const ANKUNFT_MS = 10_000;
  const AUSBLEIBEN_MS = 5000;
  const angekommen = () =>
    vi.waitFor(() => expect(schreibZeile()).toBe('## Ganz hinten'), {
      timeout: ANKUNFT_MS,
      interval: 20,
    });

  it('Gegenprobe: das Ziel ist bei fertiger Zerlegung zu finden', () => {
    editorMit(LANG, 'source');
    baumVollstaendig(view);
    navigateToAnchorInPane(0, 'ganz-hinten');
    expect(schreibZeile()).toBe('## Ganz hinten');
  });

  it('Gegenprobe: kurzes Dokument, unmittelbar nach dem Öffnen', async () => {
    editorMit(text(5), 'source');
    scrollToAnchorAfterOpen(0, 'ganz-hinten');
    await pause(200);
    expect(schreibZeile()).toBe('## Ganz hinten');
  });

  for (const viewMode of ['source', 'live', 'split']) {
    it(`unmittelbar nach dem Öffnen, Ansicht ${viewMode}`, async () => {
      editorMit(LANG, viewMode);
      // Voraussetzung des Falls: Der Baum endet vor dem Ziel. 4T-003195: Geprüft
      // vor dem Sprung, nicht mehr danach; der Sprung zerlegt zu Ende, und seine
      // Transaktion bringt den fertigen Baum in den Zustand.
      expect(syntaxTree(view.state).length).toBeLessThan(LANG.length - 100);
      scrollToAnchorAfterOpen(0, 'ganz-hinten');
      await angekommen();
    });
  }

  it('auch lange nach dem Öffnen, ohne Fokus im Editor', async () => {
    editorMit(LANG, 'source');
    await pause(3000);
    expect(syntaxTree(view.state).length).toBeLessThan(LANG.length - 100);
    navigateToAnchorInPane(0, 'ganz-hinten');
    await angekommen();
  });

  // 4T-003195: Reicht die Zeitgrenze des Sprungs nicht, wird in Scheiben zu
  // Ende zerlegt und der Sprung danach ausgeführt.
  it('nachgeholter Sprung: nach dem Zerlegen des Rests ausgeführt', async () => {
    editorMit(LANG, 'source');
    expect(syntaxTree(view.state).length).toBeLessThan(LANG.length - 100);
    const offen = holeSprungNach(0, () =>
      navigateToAnchorInPane(0, 'ganz-hinten', { nachgeholt: true }),
    );
    expect(offen).toBe(true);
    expect(schreibZeile()).toBe('# Anfang');
    await angekommen();
  });

  for (const [anlass, tue] of Object.entries({
    'der Anwender hat getippt': () => view.dispatch({ changes: { from: 0, insert: 'x' } }),
    'der Anwender hat die Schreibmarke versetzt': () => view.dispatch({ selection: { anchor: 5 } }),
    'der Anwender hat selbst gerollt': () => {
      view.scrollDOM.scrollTop = 120;
    },
    'der Anwender hat den Reiter gewechselt': () => {
      state.panes[0].tabs = [{ path: 'C:/B/Anders.md', viewMode: 'source' }];
    },
    'der Anwender hat das Dokument gewechselt': () => {
      paneEditors[0] = null;
    },
  })) {
    it(`nachgeholter Sprung entfällt: ${anlass}`, async () => {
      editorMit(LANG, 'source');
      let gesprungen = 0;
      expect(holeSprungNach(0, () => gesprungen++)).toBe(true);
      tue();
      await pause(AUSBLEIBEN_MS);
      expect(gesprungen).toBe(0);
      paneEditors[0] = view;
    });
  }

  it('nichts nachzuholen bei fertiger Zerlegung', () => {
    editorMit(LANG, 'source');
    baumVollstaendig(view);
    expect(holeSprungNach(0, () => {})).toBe(false);
  });

  it('Klick im Verzeichnis-Block der Live-Ansicht bei unfertigem Baum', async () => {
    editorMit(LANG, 'live');
    expect(syntaxTree(view.state).length).toBeLessThan(LANG.length - 100);
    const block = document.createElement('div');
    const nav = document.createElement('nav');
    nav.className = 'toc-block';
    const link = document.createElement('a');
    link.setAttribute('href', '#ganz-hinten');
    link.textContent = 'Ganz hinten';
    nav.append(link);
    block.append(nav);
    view.dom.append(block);
    bindTocKlicks(block);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    await angekommen();
  });
});

// 4T-003195, Entscheidung 1: Treffen die Regel der Anzeige und die bisherige
// Kennung verschiedene Überschriften, gilt beim Sprung die, die «Gerendert»
// anspringt. 4T-003404 (Nachtrag Fehler-Release 2): Bei der Einbettung geht
// seither der Treffer der Titel-Suche vor, wenn er eine sichtbare Überschrift
// ist, wie im Release 1.166.1.
describe('Kennung trifft zwei Überschriften: Sprung nach der Anzeige, Einbettung nach dem Titel', () => {
  const DREI = [
    '## Gleich',
    '',
    'Eins.',
    '',
    '## Gleich',
    '',
    'Zwei.',
    '',
    '## Gleich 1',
    '',
    'Drei.',
    '',
  ];
  const text = DREI.join('\n');

  it('Anzeige und Sprung: gleich-1 ist das zweite «Gleich», die Einbettung «Gleich 1»', async () => {
    await oeffne('C:/B/Drei.md', text, 'rendered');
    const view = baumVollstaendig(paneEditors[0]);
    expect([...lese().querySelectorAll('h2')].map((h) => h.id)).toEqual([
      'gleich',
      'gleich-1',
      'gleich-1-1',
    ]);
    expect(findHeadingLineForSlug(view, 'gleich-1')).toBe(5);
    expect(extractEmbedSnippet(text, 'gleich-1')).toBe('## Gleich 1\n\nDrei.\n');
    expect(findHeadingLineForSlug(view, 'gleich-1-1')).toBe(9);
    expect(extractEmbedSnippet(text, 'gleich-1-1')).toBe('## Gleich 1\n\nDrei.\n');
  });

  it('eigene Kennung vor gleichnamigem Titel: bei der Einbettung gilt der Titel', () => {
    const t = '## Titel {#gleich}\n\nEins.\n\n## Gleich\n\nZwei.\n';
    expect(extractEmbedSnippet(t, 'gleich')).toBe('## Gleich\n\nZwei.\n');
  });

  it('doppelte eigene Kennung: Kern ohne Antwort, es bleibt der Rückfall', () => {
    const t = '## Eins {#k}\n\nA.\n\n## Zwei {#k}\n\nB.\n';
    expect(ueberschriftenAnker(kern.md, t)).toBe(null);
    expect(extractEmbedSnippet(t, 'Zwei {#k}')).toBe('## Zwei {#k}\n\nB.\n');
    expect(extractEmbedSnippet(t, 'gibt-es-nicht')).toBe(null);
  });

  it('Überschrift im Zitat trägt einen Anker, ist aber kein Abschnitt', () => {
    expect(extractEmbedSnippet('> ## Im Zitat\n\n## Danach\n\nText.\n', 'im-zitat')).toBe(null);
  });
});

// 4T-003195: Workflow-Befehle suchen allein über den Titel im Quelltext, wie im
// Release davor. Die Regel der Anzeige gilt für sie nicht: Ein gezählter Anker
// oder eine eigene Kennung führte einen ersetzenden Befehl still in einen fremden
// Abschnitt. Dieselben Fälle finden als Verweis und Einbettung ihr Ziel.
describe('Workflow-Befehle schreiben nie über einen Anker der Anzeige', () => {
  const einfuegen = (text, heading) =>
    applyContentEdit(text, { op: 'insert', position: { kind: 'under', heading }, text: 'NEU' });
  const ersetzen = (text, heading) =>
    applyContentEdit(text, { op: 'replaceSection', heading, text: 'NEU' });
  const DREI = '## Gleich\n\nEins.\n\n## Gleich\n\nZwei.\n\n## Gleich 1\n\nDrei.\n';

  it('insert … under «gleich-1» schreibt unter «Gleich 1»', () => {
    expect(einfuegen(DREI, 'gleich-1')).toMatchObject({
      ok: true,
      text: '## Gleich\n\nEins.\n\n## Gleich\n\nZwei.\n\n## Gleich 1\nNEU\n\nDrei.\n',
    });
  });

  it('from-section «gleich-1» liest «Gleich 1»', () => {
    expect(sectionBody(DREI, 'gleich-1')).toEqual({ ok: true, text: 'Drei.' });
    expect(sectionBody(DREI, 'Gleich 1')).toEqual({ ok: true, text: 'Drei.' });
  });

  it.each([
    [
      'fremde Kennung {#gleich} vor «Gleich» aus einem Verweis',
      '## Titel {#gleich}\n\nA.\n\n## [Gleich](x.md)\n\nB.\n',
      'gleich',
    ],
    [
      'gezählter Anker neben fremder Kennung',
      '## Titel {#gleich}\n\nA.\n\n## [Gleich](x.md)\n\nB.\n',
      'Gleich 1',
    ],
    [
      '«Kapitel 1» ist nicht das zweite «Kapitel»',
      '## Kapitel\n\nA.\n\n## Kapitel\n\nB.\n',
      'Kapitel 1',
    ],
    [
      'zwei gleichnamige mit Verweis im Titel: nicht still die erste',
      '## [Kapitel](a.md)\n\nA.\n\n## [Kapitel](b.md)\n\nB.\n',
      'Kapitel',
    ],
    ['eigene Kennung', '## Eigene Kennung {#eigen}\n\nA.\n', 'eigen'],
    ['Titel mit Auszeichnung', '## Ein _schräger_ Titel\n\nA.\n', 'Ein schräger Titel'],
    [
      'unterstrichene Überschrift',
      'Mit Unterstreichung\n-------------------\n\nA.\n',
      'mit-unterstreichung',
    ],
    ['unbekannter Name', '## Da\n\nA.\n', 'gibt-es-nicht'],
  ])('%s: nicht gefunden, nichts geschrieben', (_fall, t, name) => {
    expect(einfuegen(t, name)).toEqual({ ok: false, code: 'headingUnknown' });
    expect(ersetzen(t, name)).toEqual({ ok: false, code: 'headingUnknown' });
    expect(sectionBody(t, name)).toEqual({ ok: false, code: 'sectionUnknown' });
    expect(scriptBlock(t, name)).toEqual({ ok: false, code: 'sectionUnknown' });
  });

  it('eigene Kennung vor gleichnamigem Titel: der Titel, nicht die Kennung', () => {
    const t = '## Titel {#gleich}\n\nEins.\n\n## Gleich\n\nZwei.\n';
    expect(sectionBody(t, 'gleich')).toEqual({ ok: true, text: 'Zwei.' });
    expect(einfuegen(t, 'gleich').text).toBe(
      '## Titel {#gleich}\n\nEins.\n\n## Gleich\nNEU\n\nZwei.\n',
    );
  });

  it('ein Abschnitt behält sein Ende, auch vor einer unterstrichenen Überschrift', () => {
    const t = '## Davor\n\nText.\n\nDanach\n------\n\nFremd.\n';
    expect(sectionBody(t, 'Davor')).toEqual({
      ok: true,
      text: 'Text.\n\nDanach\n------\n\nFremd.',
    });
    const ersetzt = ersetzen(t, 'Davor');
    expect(ersetzt.ok).toBe(true);
    expect(ersetzt.text).toContain('NEU');
    expect(ersetzt.text).not.toContain('Danach');
    expect(ersetzt.text).not.toContain('Fremd.');
  });
});

// 4T-003195, Entscheidung 3: Eine Überschrift, die nur in einem privaten
// Kommentar steht, hat in «Gerendert» kein Ziel.
describe('Klick im Inhaltsverzeichnis auf eine Überschrift im privaten Kommentar', () => {
  it('rollt zur nächsten sichtbaren Überschrift davor', async () => {
    const zeilen = [
      '# Anfang',
      '',
      '## Davor',
      '',
      'Text.',
      '',
      '%%',
      '## Geheim',
      '%%',
      '',
      '## Danach',
      '',
      'Ende.',
      '',
    ];
    await oeffne('C:/B/Geheim.md', zeilen.join('\n'), 'rendered');
    baumVollstaendig(paneEditors[0]);
    gerollt.length = 0;
    jumpToHeading(0, zeilen.indexOf('## Geheim') + 1);
    expect(gerollt.filter((el) => lese().contains(el)).map((el) => el.id)).toEqual(['davor']);
  });

  it('ohne sichtbare Überschrift davor: an den Anfang', async () => {
    const zeilen = ['%%', '## Geheim', '%%', '', 'Text.', '', '## Danach', '', 'Ende.', ''];
    await oeffne('C:/B/Geheim2.md', zeilen.join('\n'), 'rendered');
    baumVollstaendig(paneEditors[0]);
    const flaeche = getPaneEls(0).renderedEl;
    flaeche.scrollTop = 80;
    gerollt.length = 0;
    jumpToHeading(0, 2);
    expect(gerollt.filter((el) => lese().contains(el))).toEqual([]);
    expect(flaeche.scrollTop).toBe(0);
  });
});
