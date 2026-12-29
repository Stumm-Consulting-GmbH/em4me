// 4T-003243 (Epic 3E-000499): Verweise im Kopf-Block, die der Nachzug beim
// Umbenennen stehen lässt, nennt das Ergebnis mit Zeile, Verweis und Grund; der
// Bericht zeigt sie in einem eigenen Abschnitt (Story 4S-000234, AK7).
// Schnittstelle des Kerns wie in link-rewrite-kopf.test.js, der Hauptprozess wie
// in link-update-frontmatter.test.js.
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import { computeLinkRewrites } from '../../src/shared/link-rewrite.js';
import { parseContent } from '../../src/main/index/parse.js';
import { createLinkUpdate } from '../../src/main/documents/link-update.js';

// Fenster-Module mit gestellter Umgebung; der Bericht-Dialog merkt sich, was er
// zeigen soll.
const gezeigt = [];
const zustand = { panes: [] };
vi.mock('@codemirror/commands', () => ({ isolateHistory: { of: () => null } }));
vi.mock('../../src/renderer/i18n.js', () => ({
  t: (k) => (/skipped(Detail|Unreadable)$/.test(k) ? `${k} {verweis} {zeile}` : k),
}));
vi.mock('../../src/renderer/modules/app/api.js', () => ({
  api: { basename: (p) => String(p).split(/[\\/]/).pop() },
}));
vi.mock('../../src/renderer/modules/app/app-state.js', () => ({ state: zustand }));
vi.mock('../../src/renderer/modules/editor/editor.js', () => ({ paneEditors: [] }));
vi.mock('../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showLinkPreviewDialog: () => {},
  showLinkReportDialog: (opts) => {
    gezeigt.push(opts);
  },
}));
vi.mock('../../src/renderer/modules/views/pane-render.js', () => ({
  invalidatePaneRenderCache: () => {},
  renderPaneContent: () => {},
}));
vi.mock('../../src/renderer/modules/views/tabbar.js', () => ({ renderTabbar: () => {} }));

const lauf = (text, neu) =>
  computeLinkRewrites(text, {
    renames: [{ oldBase: 'Alt', newBase: neu, oldAbs: '/root/Alt.md', newAbs: `/root/${neu}.md` }],
    contextPath: '/root/Quelle.md',
  });

// Gemeldet heißt: irgendein Feld des Ergebnisses nennt den stehen gebliebenen
// Verweis. Geprüft wird der ganze Inhalt, damit der Fall keinen Feldnamen
// vorwegnimmt.
const nenntDenVerweis = (res) => {
  const { newContent, ...rest } = res;
  void newContent;
  return JSON.stringify(rest).includes('[[Alt]]');
};

const FAELLE = [
  ['Escape-Folge im Wert', '---\nprojekt: "A\\tB [[Alt]]"\n---\nText\n', 'Neu'],
  ['Escape-Folge im Verweis', '---\nprojekt: "\\x5B[Alt]]"\n---\nText\n', 'Neu'],
  [
    'mehrzeiliger Wert, Name mit Doppelpunkt',
    '---\nprojekt: siehe\n  [[Alt]] dort\n---\nx\n',
    'N: T',
  ],
  ['mehrzeiliger Wert, Name mit Raute', '---\nprojekt: siehe\n  [[Alt]] dort\n---\nx\n', 'N #1'],
  ['YAML nicht lesbar', '---\nprojekt: "[[Alt]]"\nkaputt: [a\n---\nText\n', 'Neu'],
];

describe('Auslassung im Kopf-Block', () => {
  it.each(FAELLE)('%s: der Verweis zieht nach oder wird gemeldet', (_n, text, neu) => {
    const res = lauf(text, neu);
    const gezogen = !/\[Alt\]\]/.test(res.newContent);
    expect({ gezogen, gemeldet: gezogen || nenntDenVerweis(res) }).toEqual({
      gezogen,
      gemeldet: true,
    });
  });

  it.each(FAELLE.slice(0, 4))('Aufbau %s: der Index kennt den Verweis', (_n, text) => {
    const ziele = parseContent('/root/Quelle.md', text).hits.map((h) => h.zielBasename);
    expect(ziele).toEqual([expect.stringMatching(/^alt$/i)]);
  });

  it('Gegenprobe: gewöhnlicher Wert zieht nach und steht im Ergebnis', () => {
    const res = lauf('---\nprojekt: "[[Alt]]"\n---\nText\n', 'Neu');
    expect(res.newContent).toContain('projekt: "[[Neu]]"');
    expect(res.hits).toHaveLength(1);
  });

  it('Gegenprobe: mehrzeiliger Wert zieht bei einem einfachen Namen nach', () => {
    const res = lauf('---\nprojekt: siehe\n  [[Alt]] dort\n---\nx\n', 'Neu');
    expect(res.newContent).toContain('[[Neu]]');
  });
});

const kopfDaten = (text) => {
  const zeilen = text.split('\n');
  return yaml.load(zeilen.slice(1, zeilen.indexOf('---', 1)).join('\n'), {
    schema: yaml.JSON_SCHEMA,
  });
};

describe('Je Schreibweise: umgeschrieben oder genannt', () => {
  it('Escape-Folge neben einem wörtlichen Verweis: zieht nach, nichts ausgelassen', () => {
    const res = lauf(FAELLE[0][1], 'Neu');
    expect(res.newContent).toContain('projekt: "A\\tB [[Neu]]"');
    expect(res.ausgelassen).toEqual([]);
  });

  it.each([
    [1, 2, 'nichtWoertlich'],
    [2, 3, 'mehrzeilig'],
    [3, 3, 'mehrzeilig'],
  ])('Fall %i: unverändert, genannt mit Zeile und Grund', (nr, zeile, grund) => {
    const [, text, neu] = FAELLE[nr];
    const res = lauf(text, neu);
    expect(res.changed).toBe(false);
    expect(res.newContent).toBe(text);
    expect(res.ausgelassen).toEqual([{ zeile, verweis: '[[Alt]]', grund }]);
  });

  it('nicht lesbarer Kopf-Block: genannt, der Körper zieht nach', () => {
    const kopf = '---\nprojekt: "[[Alt]]"\n# [[Alt]]\nkaputt: [a\n---\n';
    const res = lauf(`${kopf}Text [[Alt]]\n`, 'Neu');
    expect(res.newContent).toBe(`${kopf}Text [[Neu]]\n`);
    expect(res.ausgelassen).toEqual([{ zeile: 2, verweis: '[[Alt]]', grund: 'unlesbar' }]);
  });

  it.each([
    ['einfach', "---\np: 'siehe\n  [[Alt]] dort'\n---\n", "Peter's Plan", 'siehe [[%]] dort'],
    ['doppelt', '---\np: "siehe\n  [[Alt]] dort"\n---\n', 'Der "Plan"', 'siehe [[%]] dort'],
  ])('mehrzeilig, %s angeführt: der neue Name folgt der Anführung', (_n, text, neu, soll) => {
    const res = lauf(text, neu);
    expect(kopfDaten(res.newContent)).toEqual({ p: soll.replace('%', neu) });
    expect(res.ausgelassen).toEqual([]);
  });

  it('mehrzeilig angeführt in Listen: jeder Eintrag folgt seiner Anführung', () => {
    const neu = "Peter's Plan";
    const block = lauf('---\nl:\n  - \'a\n    [[Alt]] b\'\n  - "[[Alt]]"\n---\n', neu);
    expect(kopfDaten(block.newContent)).toEqual({ l: [`a [[${neu}]] b`, `[[${neu}]]`] });
    const flow = lauf('---\nl: [\'a\n  [[Alt]], b\', "[[Alt]]"]\n---\n', neu);
    expect(kopfDaten(flow.newContent)).toEqual({ l: [`a [[${neu}]], b`, `[[${neu}]]`] });
  });

  it('Anker vor dem Wert: umgeschrieben nur, was sich danach gleich liest', () => {
    const text = '---\na: &x "[[Alt]]"\n---\n';
    const res = lauf(text, 'N: T');
    expect(res.newContent).toBe(text);
    expect(res.ausgelassen).toEqual([{ zeile: 2, verweis: '[[Alt]]', grund: 'probe' }]);
    expect(lauf(text, 'Neu').newContent).toBe('---\na: &x "[[Neu]]"\n---\n');
  });

  it('ein Alias folgt seinem Anker und gilt nicht als ausgelassen', () => {
    const res = lauf('---\na: &x "[[Alt]]"\nb: *x\n---\n', 'Neu');
    expect(kopfDaten(res.newContent)).toEqual({ a: '[[Neu]]', b: '[[Neu]]' });
    expect(res.ausgelassen).toEqual([]);
  });

  it('verschachtelte Aliase halten den Vergleich nicht auf', () => {
    let kopf = '---\na0: &a0 [x, x]\n';
    for (let i = 1; i < 40; i++) kopf += `a${i}: &a${i} [*a${i - 1}, *a${i - 1}]\n`;
    const res = lauf(`${kopf}v: "[[Alt]]"\n---\n`, 'Neu');
    expect(res.newContent).toContain('v: "[[Neu]]"');
  });

  it('ein Verweis auf ein anderes Dokument und ein gleicher Name werden nicht genannt', () => {
    expect(lauf('---\np: "\\x5B[Fremd]]"\n---\n', 'Neu').ausgelassen).toEqual([]);
    expect(lauf('---\np: "\\x5B[Alt]]"\n---\n', 'Alt').ausgelassen).toEqual([]);
  });

  it('gleichnamiges Bild umbenannt: der Verweis auf das Dokument wird nicht genannt', () => {
    const fragen = [];
    const res = computeLinkRewrites('---\np: "\\x5B[Alt]]"\n---\n', {
      renames: [{ oldBase: 'Alt', newBase: 'Neu', oldAbs: '/r/Alt.png', newAbs: '/r/Neu.png' }],
      contextPath: '/r/Quelle.md',
      oeffnet: [],
      fragen,
    });
    expect(res.ausgelassen).toEqual([]);
    expect(fragen).toEqual(['Alt']);
  });
});

describe('Hauptprozess: das Ergebnis führt die ausgelassenen Stellen', () => {
  let bereich = null;
  afterEach(() => {
    if (bereich) fs.rmSync(bereich, { recursive: true, force: true });
    bereich = null;
  });

  it('eine Datei nur mit Auslassungen steht unter ausgelassen und bleibt unberührt', async () => {
    bereich = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-kopf-auslassung-'));
    const abs = (name) => path.join(bereich, name);
    const quelle = '---\nprojekt: siehe\n  [[Alt]] dort\n---\nx\n';
    fs.writeFileSync(abs('N #1.md'), '# Alt\n');
    fs.writeFileSync(abs('Quelle.md'), quelle);
    fs.writeFileSync(abs('Zweite.md'), 'Siehe [[Alt]].\n');
    const lu = createLinkUpdate({
      areaOfWindow: () => ({ rootPath: bereich }),
      isMarkdownPath: (p) => /\.md$/i.test(p),
      resolveHistoryFor: async () => ({ effective: false }),
      readPreviousTextFor: async () => null,
      recordMddOnSave: async () => {},
    });
    const paare = [{ from: abs('Alt.md'), to: abs('N #1.md') }];
    const res = await lu.applyLinkUpdatesForRename({}, paare, abs('N #1.md'));
    expect(res).toEqual({
      updated: [{ path: abs('Zweite.md'), count: 1 }],
      failed: [],
      ausgelassen: [
        {
          path: abs('Quelle.md'),
          stellen: [{ zeile: 3, verweis: '[[Alt]]', grund: 'mehrzeilig' }],
        },
      ],
    });
    expect(fs.readFileSync(abs('Quelle.md'), 'utf8')).toBe(quelle);
  });
});

describe('Bericht «Links angepasst»', () => {
  const RENAMES = [{ oldBase: 'Alt', newBase: 'N #1', oldAbs: '/B/Alt.md', newAbs: '/B/N #1.md' }];
  const bericht = async (linkUpdate) => {
    gezeigt.length = 0;
    const { showLinkUpdateReport } =
      await import('../../src/renderer/modules/views/link-update.js');
    await showLinkUpdateReport({ ok: true, renamed: ['/B/N #1.md'], linkUpdate });
    return gezeigt[0];
  };
  afterEach(() => {
    zustand.panes = [];
  });

  it('nennt je Stelle Datei, Verweis und Zeile und den Hinweis darunter', async () => {
    const opts = await bericht({
      updated: [],
      failed: [],
      ausgelassen: [
        {
          path: '/B/Quelle.md',
          stellen: [
            { zeile: 3, verweis: '[[Alt]]', grund: 'mehrzeilig' },
            { zeile: 5, verweis: '[[Alt]]', grund: 'unlesbar' },
          ],
        },
      ],
    });
    expect(opts.sections).toHaveLength(4);
    expect(opts.sections[3]).toEqual({
      title: 'linkUpdate.report.skipped',
      rows: [
        { text: 'Quelle.md', detail: 'linkUpdate.report.skippedDetail [[Alt]] 3' },
        { text: 'Quelle.md', detail: 'linkUpdate.report.skippedUnreadable [[Alt]] 5' },
      ],
    });
    expect(opts.notes).toEqual(['linkUpdate.report.skippedNote']);
  });

  it('ohne ausgelassene Stellen erscheint der Abschnitt nicht', async () => {
    const opts = await bericht({ updated: [], failed: [] });
    expect(opts.sections).toHaveLength(3);
    expect(opts.notes).toEqual([]);
  });

  it('für ein ungespeichertes Dokument gilt der Stand im Fenster', async () => {
    const { handleLinkUpdateApplied } =
      await import('../../src/renderer/modules/views/link-update.js');
    const content = '---\na: 1\nprojekt: siehe\n  [[Alt]] dort\n---\n';
    zustand.panes = [{ activeIndex: 0, tabs: [{ path: '/B/Quelle.md', dirty: true, content }] }];
    await handleLinkUpdateApplied({ renames: RENAMES, updated: [] });
    const opts = await bericht({
      updated: [],
      failed: [],
      ausgelassen: [
        {
          path: '/B/Quelle.md',
          stellen: [{ zeile: 3, verweis: '[[Alt]]', grund: 'mehrzeilig' }],
        },
      ],
    });
    expect(opts.sections[3].rows).toEqual([
      { text: 'Quelle.md', detail: 'linkUpdate.report.skippedDetail [[Alt]] 4' },
    ]);
  });
});
