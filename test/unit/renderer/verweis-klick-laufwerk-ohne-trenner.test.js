// @vitest-environment jsdom
// Klick auf einen Laufwerks-Pfad ohne Trenner hinter dem Doppelpunkt
// (`[x](D:a.md)`): Der Klick darf nicht still enden. Attrappen wie in
// verweis-ziel-tafel.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { JSDOM } from 'jsdom';
import './api-stub.js';

const protokoll = [];
let grund = 'not found';
vi.mock('../../../src/renderer/modules/tabs/tabs.js', async (importOriginal) => ({
  ...(await importOriginal()),
  openInPane: async (paneIdx, pfade) => {
    protokoll.push(`reiter ${pfade[0]}`);
    return paneIdx;
  },
  activatePane: () => {},
}));
vi.mock('../../../src/renderer/modules/views/views.js', async (importOriginal) => ({
  ...(await importOriginal()),
  showStatusbarHint: (key) => protokoll.push(`meldung ${key}`),
}));
Object.assign(window.api, {
  // Der Hauptprozess findet nichts; erwartet wird dann eine Meldung.
  resolveEmbedTarget: async (_basis, ziel) => {
    protokoll.push(`gefragt ${ziel}`);
    return { ok: false, error: grund };
  },
  openExternal: (href) => protokoll.push(`extern ${href}`),
});

const { activateLink } = await import('../../../src/renderer/modules/views/link-navigation.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');

beforeEach(() => {
  protokoll.length = 0;
  grund = 'not found';
  state.panes[0].tabs = [{ path: 'C:/raum/Start.md', viewMode: 'rendered', content: '' }];
  state.panes[0].activeIndex = 0;
});

async function klick(md) {
  const doc = new JSDOM(`<body>${renderMarkdown(md + '\n', 'de')}</body>`).window.document;
  const a = doc.querySelector('a');
  expect(a, 'der Verweis wird als Verweis gezeigt').not.toBeNull();
  await activateLink(0, a.getAttribute('href'), false);
  return { href: a.getAttribute('href'), protokoll: [...protokoll] };
}

describe('Klick auf einen Laufwerks-Pfad', () => {
  it.each(['[x](D:a.md)', '[x](d:ordner/a.md)', '[x](D:)'])('%s endet nicht still', async (md) => {
    const r = await klick(md);
    expect(
      r.protokoll.some((z) => z.startsWith('meldung ')),
      JSON.stringify(r),
    ).toBe(true);
  });
  it.each(['[x](D:/a.md)', '[x](D:\\a.md)', '[x](fehlt.md)'])(
    'Gegenprobe: %s meldet sich',
    async (md) => {
      const r = await klick(md);
      expect(
        r.protokoll.some((z) => z.startsWith('meldung ')),
        JSON.stringify(r),
      ).toBe(true);
    },
  );
  it('außerhalb des Dokument-Ordners nennt die Meldung denselben Grund wie bei D:/a.md', async () => {
    grund = 'outside document folder';
    const ohne = await klick('[x](D:a.md)');
    const mit = await klick('[x](D:/a.md)');
    expect(ohne.protokoll).toEqual(['gefragt D:a.md', 'meldung outgoing.outsideDocumentFolder']);
    expect(mit.protokoll.slice(-1)).toEqual(ohne.protokoll.slice(-1));
  });
  it('der Anker geht nicht in die Ziel-Suche', async () => {
    expect((await klick('[x](D:a.md#teil)')).protokoll[0]).toBe('gefragt D:a.md');
  });
  it('Gegenprobe: ein unbekanntes Schema fragt die Ziel-Suche nicht', async () => {
    expect((await klick('[x](zotero:abc)')).protokoll).toEqual([]);
  });
});
