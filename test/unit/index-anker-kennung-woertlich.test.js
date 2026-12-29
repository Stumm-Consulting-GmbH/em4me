// 4T-003267 (Epic 3E-000500, Entscheidung vom 2026-12-21): Eine eigene
// Sprungziel-Kennung mit Großbuchstaben oder Sonderzeichen gilt überall zuerst
// wörtlich, danach in ihrer Slug-Form, sonst nichts. Prüfung, Wiki-Verweis und
// Vervollständigung lesen die Reihenfolge aus einer Funktion (`ankerKandidaten`).
//
// Den Klick-Weg der Anzeige prüft `renderer/anker-kennung-woertlich-klick.test.js`,
// die Gleichheit von Index und Anzeige `index-anker-wie-anzeige.test.js`.
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { merkeZwischenspeicher, warteAufZwischenspeicher } from './index-abbau-helfer.js';
import { BESTAND_ZEITLIMIT } from '../zeitlimits.js';

vi.setConfig({ testTimeout: BESTAND_ZEITLIMIT });

// Über `require` wie im Programm, siehe `index-anker-wie-anzeige.test.js`.
const require_ = createRequire(import.meta.url);
const slug = require_('../../src/shared/markdown/slug.js');
const { renderMarkdown } = require_('../../src/shared/markdown/markdown.js');
const { indexes } = require_('../../src/main/index/store.js');
const { anchorExistsInFile } = require_('../../src/main/index/resolve.js');
const { verweisZiel } = require_('../../src/main/index/datensatz-verweis-aufloesung.js');
const { vergissAlleDefinitionen } = require_('../../src/main/index/datensatz-erfassung.js');
const { zwischenspeicherLeeren } = require_('../../src/main/index/datensatz-zugriff.js');
const backlinks = require_('../../src/main/backlinks.js');

const BESITZER = 'test-anker-woertlich:0';
const offeneWurzeln = new Set();
let ordner = [];

async function bereich(dateien) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-anker-woertlich-'));
  ordner.push(wurzel);
  for (const [name, inhalt] of Object.entries(dateien)) {
    fs.writeFileSync(path.join(wurzel, name), inhalt, 'utf8');
  }
  const erste = path.join(wurzel, Object.keys(dateien)[0]);
  offeneWurzeln.add(wurzel);
  let r = backlinks.backlinksFor(erste, BESITZER, wurzel);
  for (let i = 0; i < 500 && r.status === 'indexing'; i++) {
    await new Promise((fertig) => setTimeout(fertig, 10));
    r = backlinks.backlinksFor(erste, BESITZER, wurzel);
  }
  expect(r.status).toBe('ready');
  return { wurzel, entry: indexes.get(wurzel), pfad: (name) => path.join(wurzel, name) };
}

afterEach(async () => {
  vergissAlleDefinitionen();
  zwischenspeicherLeeren();
  const gemerkt = merkeZwischenspeicher(offeneWurzeln);
  vi.useFakeTimers();
  for (const wurzel of offeneWurzeln) backlinks.releaseRoot(wurzel, BESITZER);
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  await warteAufZwischenspeicher(gemerkt);
  offeneWurzeln.clear();
  for (const dir of ordner) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows hält die Datei manchmal noch */
    }
  }
  ordner = [];
});

describe('Reihenfolge der Kandidaten aus einer Quelle', () => {
  it('erst wörtlich, dann die Slug-Form, ohne Doppelte', () => {
    expect(slug.ankerKandidaten('MeinId')).toEqual(['MeinId', 'meinid']);
    expect(slug.ankerKandidaten('Mein Titel')).toEqual(['Mein Titel', 'mein-titel']);
    expect(slug.ankerKandidaten('titel')).toEqual(['titel']);
    expect(slug.ankerKandidaten('')).toEqual([]);
    expect(slug.ankerKandidaten(null)).toEqual([]);
  });
});

describe('Prüfung im Bereich (AK1)', () => {
  const ZIEL = '## A {#MeinId}\n\n## B {#Mein.Id}\n\n## Mein Titel\n';

  it('eine Kennung mit Großbuchstaben oder Punkt besteht wörtlich', async () => {
    const { entry, pfad } = await bereich({ 'Ziel.md': ZIEL });
    const besteht = (anker) => anchorExistsInFile(entry, pfad('Ziel.md'), anker);
    expect({
      MeinId: besteht('MeinId'),
      meinid: besteht('meinid'),
      'Mein.Id': besteht('Mein.Id'),
      MEINID: besteht('MEINID'),
    }).toEqual({ MeinId: true, meinid: false, 'Mein.Id': true, MEINID: false });
  });

  it('Gegenprobe: der Titel besteht geschrieben und als Slug, wie bisher', async () => {
    const { entry, pfad } = await bereich({ 'Ziel.md': ZIEL });
    expect(anchorExistsInFile(entry, pfad('Ziel.md'), 'Mein Titel')).toBe(true);
    expect(anchorExistsInFile(entry, pfad('Ziel.md'), 'mein-titel')).toBe(true);
    expect(anchorExistsInFile(entry, pfad('Ziel.md'), 'gibt-es-nicht')).toBe(false);
  });

  it('Wiki- und Markdown-Verweis auf die Kennung gelten nicht als gebrochen', async () => {
    const { wurzel, pfad } = await bereich({
      'Quelle.md': '[[Ziel#MeinId]] [[Ziel#Mein.Id]] [[Ziel#meinid]]\n',
      'Ziel.md': ZIEL,
    });
    const ziele = ['Ziel#MeinId', 'Ziel#Mein.Id', 'Ziel#meinid'];
    const urteil = backlinks.existingWikiTargets(pfad('Quelle.md'), ziele, wurzel);
    expect(urteil.brokenAnchor).toEqual(['Ziel#meinid']);
  });

  it('zwei Kennungen, die sich nur in der Schreibung unterscheiden, sind zwei Ziele', async () => {
    const { entry, pfad } = await bereich({ 'Ziel.md': '## A {#MeinId}\n\n## B {#meinid}\n' });
    const ziel = pfad('Ziel.md');
    expect([...entry.anchorsPerFile.get(ziel).headings]).toEqual(['MeinId', 'meinid']);
    expect(anchorExistsInFile(entry, ziel, 'MeinId')).toBe(true);
    expect(anchorExistsInFile(entry, ziel, 'meinid')).toBe(true);
    expect(anchorExistsInFile(entry, ziel, 'MEINID')).toBe(true);
  });
});

describe('Erzeugtes HTML des Wiki-Verweises (AK2)', () => {
  const verweis = (html) => /<a [^>]*class="wikilink"[^>]*>/.exec(html)?.[0];

  it('reiner Anker: die Adresse ist die wörtliche Kennung, wenn das Dokument sie trägt', () => {
    expect(verweis(renderMarkdown('## B {#MeinId}\n\n[[#MeinId]]\n'))).toContain('href="#MeinId"');
    expect(verweis(renderMarkdown('## B {#Mein.Id}\n\n[[#Mein.Id]]\n'))).toContain(
      'href="#Mein.Id"',
    );
  });

  it('reiner Anker ohne solche Überschrift: es bleibt die Slug-Form', () => {
    expect(verweis(renderMarkdown('## B\n\n[[#MeinId]]\n'))).toContain('href="#meinid"');
    expect(verweis(renderMarkdown('## B {#meinid}\n\n[[#MeinId]]\n'))).toContain('href="#meinid"');
  });

  it('Verweis in eine andere Datei trägt die Roh-Kennung zusätzlich als data-anker', () => {
    const a = verweis(renderMarkdown('[[Ziel#MeinId]]\n'));
    expect(a).toContain('href="Ziel.md#meinid"');
    expect(a).toContain('data-anker="MeinId"');
  });

  it('ohne Abweichung von der Slug-Form und bei Block-Ankern gibt es kein data-anker', () => {
    expect(verweis(renderMarkdown('[[Ziel#titel]]\n'))).not.toContain('data-anker');
    expect(verweis(renderMarkdown('[[Ziel#^Block1]]\n'))).not.toContain('data-anker');
    expect(verweis(renderMarkdown('[[Ziel]]\n'))).not.toContain('data-anker');
  });

  it('die Roh-Kennung steht maskiert im Attribut', () => {
    const html = renderMarkdown('[[Ziel#a"b<i>&c]]\n');
    expect(html).toContain('data-anker="a&quot;b&lt;i&gt;&amp;c"');
    expect(html).not.toContain('<i>');
  });

  it('im portablen Export springt der reine Anker ebenso', () => {
    const html = renderMarkdown('<!-- em4me-portable -->\n\n## B {#MeinId}\n\n[[#MeinId]]\n');
    expect(verweis(html)).toContain('href="#MeinId"');
  });
});

describe('Vervollständigung nach [[Ziel# (AK2)', () => {
  it('schlägt die Kennungen vor, nicht aber eine mit Trenner des Verweises', async () => {
    const { wurzel, pfad } = await bereich({
      'Quelle.md': 'Text\n',
      'Ziel.md': '## A {#MeinId}\n\n## B {#Mein.Id}\n\n## C {#a|b}\n\n## D {#^hut}\n',
    });
    const ziel = indexes.get(wurzel).anchorsPerFile.get(pfad('Ziel.md'));
    // Der Index führt alle vier; ausgelassen wird erst beim Vorschlagen.
    expect([...ziel.headings]).toEqual(['MeinId', 'Mein.Id', 'a|b', '^hut']);
    const liste = backlinks.anchorAutocompleteSuggestions(
      pfad('Quelle.md'),
      'Ziel',
      'heading',
      wurzel,
    );
    expect(liste.suggestions).toEqual(['Mein.Id', 'MeinId']);
  });
});

describe('Vorrang der Überschrift in einer Tabellen-Datei', () => {
  const TABELLE = [
    '---',
    'db-table:',
    '  fields:',
    '    - name: Kürzel',
    '    - name: Name',
    '  key: Kürzel',
    '  display: Name',
    '---',
    '',
    '## Kopf {#R1}',
    '',
    '```perspective-records',
    '|- id="r-00001"',
    '| K-1',
    '| R1',
    '|- id="r-00002"',
    '| K-2',
    '| R2',
    '```',
    '',
  ].join('\n');

  it('die wörtlich treffende Kennung einer Überschrift geht dem Datensatz vor', async () => {
    const { entry, pfad } = await bereich({ 'Kunden.md': TABELLE });
    // Gegenprobe: Ohne Überschrift dieses Namens führt der Anker in die Maske.
    expect(verweisZiel(entry, pfad('Kunden.md'), 'R2')).toEqual({
      tabelle: pfad('Kunden.md'),
      kennung: 'r-00002',
    });
    expect(verweisZiel(entry, pfad('Kunden.md'), 'R1')).toBeNull();
  });
});
