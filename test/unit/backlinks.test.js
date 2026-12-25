// 4T-000168: Unit-Tests fuer src/main/backlinks.js ueber die oeffentliche API
// mit Temp-Verzeichnis-Fixtures (Muster siehe test/README.md).
//
// Teardown-Muster: backlinksFor() baut den Index auf (refCount 1, Watcher).
// releaseRoot() startet nur den 60-s-Soft-Timer; ein sofortiges Teardown
// bietet die Modul-API nicht. Der Test feuert den Timer deshalb per
// Fake-Timer-Advance, damit watcher.close() synchron im Test laeuft und
// keine Watcher offen bleiben.
//
// Regressionstests fuer die 4T-000175-Fixes sind im hinteren Teil der Datei
// gebuendelt (Befund-IDs in den describe-Titeln).
// Bewusste Auslassung: Watcher-abhaengige Index-Updates (awaitWriteFinish
// 200 ms + Debounce) bleiben als Integrations-Luecke dokumentiert, nicht
// flakefrei unit-testbar — das gilt auch fuer B-11 (Lesefehler beim
// Change-Event), dessen Schutzlogik ein Watcher-Event voraussetzt.
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  backlinksFor,
  tagsFor,
  frontmatterQueryFor,
  existingWikiTargets,
  releaseRoot,
  releaseAllForOwner,
  resolveWikiTargetInIndex,
  rootForActiveFile,
  wikiLinkAutocompleteSuggestions,
  bildAutocompleteSuggestions,
  anchorAutocompleteSuggestions,
  ensureAreaIndex,
} from '../../src/main/backlinks.js';
import { BESTAND_ZEITLIMIT, SCHWER_ZEITLIMIT } from '../zeitlimits.js';
import { baueIndizesAb } from './index-abbau-helfer.js';
// 4T-002035 (Epic 3E-000260): Anzeige-Name eines Abfrage-Treffers aus der
// Herkunft seiner Zeile in der Ergebnismenge.
import { displayName } from '../../src/shared/query/result-display.js';
import { writePartLine } from '../../src/shared/document-parts.js';
import { merkeZwischenspeicher, warteAufZwischenspeicher } from './index-abbau-helfer.js';

// --- Setup/Teardown ---------------------------------------------------------

const openRoots = new Set();
let tmpDirs = [];

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-bl-'));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

// Baut den Index fuer die aktive Datei auf und merkt die Wurzel fuer
// Teardown. B-14 (4T-000181): der Aufbau ist asynchron — der erste Aufruf
// liefert 'indexing'; hier wird bis zum Endzustand (ready/oversized)
// gepollt, weil die Tests den fertigen Index pruefen.
async function indexFor(activeFile, ownerKey) {
  let result = backlinksFor(activeFile, ownerKey);
  openRoots.add(rootForActiveFile(activeFile));
  for (let i = 0; i < 500 && result.status === 'indexing'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    result = backlinksFor(activeFile, ownerKey);
  }
  return result;
}

afterEach(async () => {
  // Soft-Timer sofort feuern, damit teardownIndex den Watcher schliesst.
  const gemerkt = merkeZwischenspeicher(openRoots);
  vi.useFakeTimers();
  for (const root of openRoots) {
    releaseRoot(root);
  }
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  // 4T-002885: Der Abbau schreibt den Zwischenspeicher noch einmal; erst
  // danach darf der Wegwerf-Ordner weg (index-abbau-helfer.js).
  await warteAufZwischenspeicher(gemerkt);
  openRoots.clear();

  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

// --- Tests ------------------------------------------------------------------

describe('backlinks.js — Index-Aufbau und Link-Varianten', () => {
  it('erfasst Wiki-Links, Labels, Anker, Markdown-Links und Embeds mit Zeile und Snippet', async () => {
    const root = makeRoot();
    const ziel = write(root, 'Ziel.md', '# Ziel\n');
    write(
      root,
      'quelle.md',
      [
        'Siehe [[Ziel]] hier.', // Z. 1: wiki
        'Auch [[Ziel|Mit Label]].', // Z. 2: wiki mit Label
        'Anker: [[Ziel#Abschnitt]].', // Z. 3: wiki mit Anker
        'Md: [Link](Ziel.md)', // Z. 4: md-Link
        'MdAnker: [Link](Ziel.md#a)', // Z. 5: md-Link mit Anker
        'Embed: ![[Ziel]]', // Z. 6: Embed zaehlt als Referenz
      ].join('\n'),
    );

    const res = await indexFor(ziel);
    expect(res.status).toBe('ready');
    expect(res.meta.fileCount).toBe(2);
    expect(res.results).toHaveLength(1);

    const { quelldatei, hits } = res.results[0];
    expect(path.basename(quelldatei)).toBe('quelle.md');
    expect(hits.map((h) => h.zeile)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(hits.map((h) => h.linkTyp)).toEqual(['wiki', 'wiki', 'wiki', 'md', 'md', 'wiki']);
    expect(hits[2].anker).toBe('Abschnitt');
    expect(hits[4].anker).toBe('a');
    expect(hits[0].snippet).toBe('Siehe [[Ziel]] hier.');
    expect(hits[0].viaAlias).toBeNull();
  });

  // 4T-002502 (Epic 3E-000403): Bis dahin sicherte dieser Fall das Gegenteil zu
  // (Verweise im Frontmatter zählten nicht). Story 4S-001180 löst das ab: Ein
  // Wiki-Verweis als Wert im Kopf-Block zählt wie einer im Körper, mit seiner
  // Kopf-Block-Zeile als Fundstelle.
  it('indexiert Wiki-Verweise im Kopf-Block als Rückverweis (4T-002502)', async () => {
    const root = makeRoot();
    const ziel = write(root, 'Ziel.md', '# Ziel\n');
    write(root, 'nurfm.md', '---\nnotiz: "[[Ziel]]"\n---\nBody ohne Link.\n');

    const res = await indexFor(ziel);
    expect(res.status).toBe('ready');
    expect(res.results).toHaveLength(1);
    expect(path.basename(res.results[0].quelldatei)).toBe('nurfm.md');
    expect(res.results[0].hits).toHaveLength(1);
    expect(res.results[0].hits[0].zeile).toBe(2);
  });
});

describe('backlinks.js — Frontmatter-Aliases', () => {
  it('liefert Alias-Backlinks mit viaAlias', async () => {
    const root = makeRoot();
    const ziel = write(root, 'Ziel.md', '---\naliases: [MV, Zweitname]\n---\n# Ziel\n');
    write(root, 'quelle.md', 'Verweis auf [[MV]] per Alias.\n');

    const res = await indexFor(ziel);
    expect(res.status).toBe('ready');
    expect(res.results).toHaveLength(1);
    expect(res.results[0].hits[0].viaAlias).toBe('MV');
  });
});

describe('backlinks.js — Tag-Index', () => {
  it('zaehlt Inline- und Frontmatter-Tags und filtert Maskierungs-Ausschluesse', async () => {
    const root = makeRoot();
    const a = write(
      root,
      'a.md',
      [
        'Text mit #alpha und #shared.',
        'Kein Tag: #fff #1234 `#imcode`.',
        '```',
        '#imfence',
        '```',
      ].join('\n'),
    );
    write(root, 'b.md', '---\ntags: [gamma]\n---\nBody mit #beta und #shared.\n');

    await indexFor(a); // tagsFor nutzt nur einen vorhandenen Index
    const res = tagsFor(a);
    expect(res.status).toBe('ready');

    const byTag = Object.fromEntries(res.tags.map((t) => [t.tag, t.count]));
    expect(byTag).toEqual({ alpha: 1, beta: 1, gamma: 1, shared: 2 });
    // Sortierung: Haeufigkeit absteigend, dann alphabetisch.
    expect(res.tags.map((t) => t.tag)).toEqual(['shared', 'alpha', 'beta', 'gamma']);

    const filtered = tagsFor(a, 'shared');
    expect(filtered.files.map((f) => path.basename(f))).toEqual(['a.md', 'b.md']);
  });
});

describe('backlinks.js — Anker-Erfassung (Headings und Block-IDs)', () => {
  it('prueft Heading-Slugs und Block-Anker ueber existingWikiTargets', async () => {
    const root = makeRoot();
    write(root, 'Ziel.md', '# Ziel\n\n## Mein Abschnitt\n\nAbsatz mit Anker. ^block1\n');
    const quelle = write(root, 'quelle.md', 'Link auf [[Ziel]].\n');

    await indexFor(quelle);
    const res = existingWikiTargets(quelle, [
      'Ziel',
      'Ziel#Mein Abschnitt',
      'Ziel#^block1',
      'Ziel#Fehlt',
      'Ziel#^fehlt',
      'GibtEsNicht',
    ]);
    expect(res.status).toBe('ready');
    expect(res.existing).toEqual(['Ziel', 'Ziel#Mein Abschnitt', 'Ziel#^block1']);
    expect(res.brokenAnchor).toEqual(['Ziel#Fehlt', 'Ziel#^fehlt']);
    // 'GibtEsNicht' taucht in keiner Liste auf (broken-link-Fall des Linters).
  });
});

describe('backlinks.js — Scan-Tiefe', () => {
  it('erfasst Wurzel + 2 Ebenen, Ebene 3 nicht', async () => {
    const root = makeRoot();
    const ziel = write(root, 'Tief.md', '# Tief\n');
    write(root, 'e1/q1.md', 'Ebene 1: [[Tief]]\n');
    write(root, 'e1/e2/q2.md', 'Ebene 2: [[Tief]]\n');
    write(root, 'e1/e2/e3/q3.md', 'Ebene 3: [[Tief]]\n');

    const res = await indexFor(ziel);
    expect(res.status).toBe('ready');
    const quellen = res.results.map((r) => path.basename(r.quelldatei)).sort();
    expect(quellen).toEqual(['q1.md', 'q2.md']);
  });
});

describe('backlinks.js — Caps-Verhalten', () => {
  // 4T-000287 (Nebenbefund): explizites Timeout — die 2001 Datei-Anlagen
  // brauchen unter Voll-Suite-Parallellast (alle Worker gleichzeitig auf
  // dem Datenträger) reproduzierbar mehr als die 5-s-Default-Grenze,
  // isoliert läuft der Test in unter 3 s.
  it(
    'meldet oversized bei Ueberschreiten von MAX_FILES (2000)',
    { timeout: BESTAND_ZEITLIMIT },
    async () => {
      const root = makeRoot();
      // 2001 Dateien: die Cap-Pruefung schlaegt beim Ueberschreiten an.
      for (let i = 0; i <= 2000; i++) {
        fs.writeFileSync(path.join(root, `f${i}.md`), `# ${i}\n`, 'utf8');
      }
      const res = await indexFor(path.join(root, 'f0.md'));
      expect(res.status).toBe('oversized');
      expect(res.meta.fileCount).toBeGreaterThan(2000);
    },
  );
});

// === Regressionstests 4T-000181 ===============================================

describe('B-14: Asynchroner Index-Aufbau blockiert den Prozess nicht', () => {
  // 4T-000287 (Nebenbefund): explizites Timeout wie beim Caps-Test — die
  // 500 Datei-Anlagen plus Index-Lauf überschreiten unter Parallellast
  // gelegentlich die 5-s-Default-Grenze.
  it(
    'backlinksFor liefert sofort indexing und ist danach vollstaendig',
    { timeout: BESTAND_ZEITLIMIT },
    async () => {
      const root = makeRoot();
      // 500-Dateien-Fixture; f0 verweist auf das Ziel.
      fs.writeFileSync(path.join(root, 'Ziel.md'), '# Ziel\n', 'utf8');
      for (let i = 0; i < 500; i++) {
        fs.writeFileSync(path.join(root, `f${i}.md`), `# ${i}\n\nText [[Ziel]] mehr.\n`, 'utf8');
      }
      const t0 = Date.now();
      const first = backlinksFor(path.join(root, 'Ziel.md'), 'b14:0');
      const elapsed = Date.now() - t0;
      openRoots.add(rootForActiveFile(path.join(root, 'Ziel.md')));
      // Der synchrone Anteil des Requests bleibt unter der 50-ms-Schwelle
      // (vorher fror der Scan+Parse den Main-Prozess komplett ein).
      expect(first.status).toBe('indexing');
      expect(elapsed).toBeLessThan(50);

      const ready = await indexFor(path.join(root, 'Ziel.md'), 'b14:0');
      expect(ready.status).toBe('ready');
      expect(ready.results).toHaveLength(500);
      // 4T-003347: Den gehaltenen Index samt Kennung des Falls abbauen; das
      // Aufräumen gibt nur ohne Kennung frei und baut ihn sonst nicht ab.
      await baueIndizesAb([rootForActiveFile(path.join(root, 'Ziel.md'))]);
    },
  );
});

describe('B-16: Tag-Display-Casing aus der Index-Pflege', () => {
  it('behaelt das erste gesehene Casing', async () => {
    const root = makeRoot();
    const a = write(root, 'a.md', 'Text #ProJekt\n');
    write(root, 'b.md', 'Text #projekt\n');
    await indexFor(a);
    const res = tagsFor(a);
    expect(res.tags).toHaveLength(1);
    expect(res.tags[0].count).toBe(2);
    expect(res.tags[0].tag.toLowerCase()).toBe('projekt');
  });
});

// === Regressionstests 4T-000175 ===============================================

describe('B-01/B-02: Owner-Modell des Index-Lifecycles', () => {
  it('Mehrfach-Requests desselben Owners leaken nicht; Release baut ab', async () => {
    const root = makeRoot();
    const file = write(root, 'a.md', '# A\n#tagx\n');
    // Dreimal derselbe Owner — zaehlt als EINE Referenz.
    await indexFor(file, '7:0');
    backlinksFor(file, '7:0');
    backlinksFor(file, '7:0');
    expect(tagsFor(file).status).toBe('ready');

    vi.useFakeTimers();
    releaseRoot(rootForActiveFile(file), '7:0');
    vi.advanceTimersByTime(61_000);
    vi.useRealTimers();
    // Index ist abgebaut: tagsFor findet keinen Eintrag mehr.
    expect(tagsFor(file).status).toBe('unavailable');
  });

  it('releaseAllForOwner gibt alle Panes eines Fensters frei', async () => {
    const root = makeRoot();
    const file = write(root, 'a.md', '# A\n');
    await indexFor(file, '9:0');
    backlinksFor(file, '9:1');
    expect(tagsFor(file).status).toBe('ready');

    vi.useFakeTimers();
    releaseAllForOwner(9);
    vi.advanceTimersByTime(61_000);
    vi.useRealTimers();
    expect(tagsFor(file).status).toBe('unavailable');
  });
});

describe('B-04/B-23: Case-insensitive Wiki-Aufloesung', () => {
  it('[[readme]] trifft README.md (Backlink, Linter, Index-Resolver)', async () => {
    const root = makeRoot();
    const ziel = write(root, 'README.md', '# Readme\n');
    const quelle = write(root, 'quelle.md', 'Siehe [[readme]] und [[KÖLN]].\n');
    write(root, 'Köln.md', '# K\n');

    const res = await indexFor(ziel);
    expect(res.results).toHaveLength(1);
    const lint = existingWikiTargets(quelle, ['readme', 'KÖLN']);
    expect(lint.existing).toEqual(['readme', 'KÖLN']);
    const idx = resolveWikiTargetInIndex(quelle, 'readme');
    expect(idx.status).toBe('ready');
    expect(idx.candidates.map((f) => path.basename(f))).toEqual(['README.md']);
  });
});

describe('B-05: %-kodierte Markdown-Link-Ziele', () => {
  it('[Text](Mein%20Ziel.md) erzeugt einen Backlink', async () => {
    const root = makeRoot();
    const ziel = write(root, 'Mein Ziel.md', '# Ziel\n');
    write(root, 'quelle.md', 'Link: [Text](Mein%20Ziel.md)\n');
    const res = await indexFor(ziel);
    expect(res.results).toHaveLength(1);
    expect(res.results[0].hits[0].linkTyp).toBe('md');
  });
});

// 4T-000476 (Epic 3E-000088): CommonMark-Destination in spitzen Klammern
// ([Text](<Mein Ziel.md>)) erlaubt Leerzeichen im Ziel. Der Backlinks-Index
// liest Ziel/Anker ueber mdLinkTargetFromMatch und muss die <…>-Form aufloesen;
// ein rohes Leerzeichen ohne Klammern ist dagegen kein gueltiges CommonMark-Ziel.
describe('4T-000476: <…>-Destination mit Leerzeichen im Ziel', () => {
  it('[Text](<Meine Notiz.md>) erzeugt einen Backlink auf die Datei', async () => {
    const root = makeRoot();
    const ziel = write(root, 'Meine Notiz.md', '# Notiz\n');
    write(root, 'quelle.md', 'Link: [Text](<Meine Notiz.md>)\n');
    const res = await indexFor(ziel);
    expect(res.results).toHaveLength(1);
    expect(res.results[0].hits[0].linkTyp).toBe('md');
  });

  it('[Text](<Mein%20Ziel.md>) wird innerhalb der Klammern dekodiert aufgeloest', async () => {
    const root = makeRoot();
    const ziel = write(root, 'Mein Ziel.md', '# Ziel\n');
    write(root, 'quelle.md', 'Link: [Text](<Mein%20Ziel.md>)\n');
    const res = await indexFor(ziel);
    expect(res.results).toHaveLength(1);
    expect(res.results[0].hits[0].linkTyp).toBe('md');
  });

  it('[Text](Meine Notiz.md) mit rohem Leerzeichen ohne Klammern erzeugt KEINEN Link', async () => {
    // CommonMark-konform: ein unkodiertes Leerzeichen bricht das klammerlose
    // Ziel ab, der Index findet keinen Markdown-Link.
    const root = makeRoot();
    const ziel = write(root, 'Meine Notiz.md', '# Notiz\n');
    write(root, 'quelle.md', 'Kein Link: [Text](Meine Notiz.md)\n');
    const res = await indexFor(ziel);
    expect(res.results).toHaveLength(0);
  });

  it('[Text](<Meine Notiz.md#abschnitt>) traegt den Anker mit', async () => {
    const root = makeRoot();
    const ziel = write(root, 'Meine Notiz.md', '# Notiz\n\n## Abschnitt\n');
    write(root, 'quelle.md', 'Link: [Text](<Meine Notiz.md#abschnitt>)\n');
    const res = await indexFor(ziel);
    expect(res.results).toHaveLength(1);
    expect(res.results[0].hits[0].anker).toBe('abschnitt');
  });
});

describe('B-06: Block-Anker auf eigener Zeile', () => {
  it('^id als einziger Zeileninhalt wird indexiert', async () => {
    const root = makeRoot();
    write(root, 'Ziel.md', '# Ziel\n\nAbsatz.\n\n^solo\n');
    const quelle = write(root, 'quelle.md', '[[Ziel]]\n');
    await indexFor(quelle);
    const res = existingWikiTargets(quelle, ['Ziel#^solo']);
    expect(res.existing).toEqual(['Ziel#^solo']);
  });
});

// 4T-002072 (Epic 3E-000192): Der Index liest die Block-Kennungen aus der
// Heimat src/shared/block-anchors.js und kennt damit den Namen aus der
// Kopf-Angabe `table:` einer Datentabelle; ein Anker in einem Code-Beispiel
// zählt weiter nicht.
describe('4T-002072: Name der Datentabelle in der Kopf-Angabe table:', () => {
  const Z = '`'.repeat(3);
  const ZIEL = [
    '# Ziel',
    '',
    `${Z}perspective-datatable`,
    'table: Umsatz',
    'columns: Monat:text, Betrag:number',
    '| Januar | 100 |',
    Z,
    '',
    `${Z}markdown`,
    'Beispiel ^nurImCode',
    Z,
    '',
  ].join('\n');

  it('der Kopf-Name ist eine Kennung der Datei, Verweise darauf gelten als vorhanden', async () => {
    const root = makeRoot();
    write(root, 'Ziel.md', ZIEL);
    const quelle = write(root, 'quelle.md', 'Siehe [[Ziel#^Umsatz]].\n');
    await indexFor(quelle);
    const res = existingWikiTargets(quelle, ['Ziel#^Umsatz', 'Ziel#^umsatz', 'Ziel#^nurImCode']);
    expect(res.existing).toEqual(['Ziel#^Umsatz']);
    expect(res.brokenAnchor).toEqual(['Ziel#^umsatz', 'Ziel#^nurImCode']);
    expect(anchorAutocompleteSuggestions(quelle, 'Ziel', 'block').suggestions).toEqual(['Umsatz']);
  });
});

describe('B-07: Links in Inline-Code', () => {
  it('`[[Ziel]]` im Code-Span erzeugt keinen Backlink', async () => {
    const root = makeRoot();
    const ziel = write(root, 'Ziel.md', '# Ziel\n');
    write(root, 'quelle.md', 'Beispiel: `[[Ziel]]` und `[Link](Ziel.md)`.\n');
    const res = await indexFor(ziel);
    expect(res.results).toHaveLength(0);
  });
});

describe('B-08: [[#Heading]] ist kein Tag', () => {
  it('Wiki-Anker-Links tauchen nicht im Tag-Index auf', async () => {
    const root = makeRoot();
    const a = write(root, 'a.md', 'Springe zu [[#Abschnitt]] und [[Ziel#Teil]]. Echt: #echt\n');
    await indexFor(a);
    const res = tagsFor(a);
    expect(res.tags.map((t) => t.tag)).toEqual(['echt']);
  });
});

describe('B-09: Escapte Pipe in Tabellen-Wiki-Links', () => {
  it('[[Ziel\\|Label]] erzeugt einen Backlink auf Ziel', async () => {
    const root = makeRoot();
    const ziel = write(root, 'Ziel.md', '# Ziel\n');
    write(root, 'tabelle.md', '| Spalte |\n|---|\n| [[Ziel\\|Label]] |\n');
    const res = await indexFor(ziel);
    expect(res.results).toHaveLength(1);
    expect(res.results[0].hits[0].linkTyp).toBe('wiki');
  });
});

describe('B-10: Anker-Index wie der Renderer', () => {
  it('dedupliziert Slug-Duplikate mit -1-Suffix', async () => {
    const root = makeRoot();
    write(root, 'Ziel.md', '# Ziel\n\n## Doppelt\n\nText.\n\n## Doppelt\n');
    const quelle = write(root, 'quelle.md', '[[Ziel]]\n');
    await indexFor(quelle);
    const res = existingWikiTargets(quelle, ['Ziel#Doppelt', 'Ziel#doppelt-1', 'Ziel#doppelt-2']);
    expect(res.existing).toEqual(['Ziel#Doppelt', 'Ziel#doppelt-1']);
    expect(res.brokenAnchor).toEqual(['Ziel#doppelt-2']);
  });

  it('erkennt Setext-Headings und reduziert Link-Syntax im Heading', async () => {
    const root = makeRoot();
    write(root, 'Ziel.md', 'Setext Titel\n===\n\n## Mit [[Anders|Label]] drin\n');
    const quelle = write(root, 'quelle.md', '[[Ziel]]\n');
    await indexFor(quelle);
    const res = existingWikiTargets(quelle, ['Ziel#Setext Titel', 'Ziel#Mit Label drin']);
    expect(res.existing).toEqual(['Ziel#Setext Titel', 'Ziel#Mit Label drin']);
  });
});

// === Unterseiten (4T-000336, Epic 3E-000061) =====================================

describe('4T-000336: Unterseiten-Aufloesung (U+2215) und relative Links', () => {
  const SEP = '∕'; // U+2215

  it('[[A/B]] loest auf die Unterseiten-Datei A∕B.md auf (Index, Linter, Backlinks)', async () => {
    const root = makeRoot();
    const ziel = write(root, `Prozess-A${SEP}Entwurf.md`, '# Entwurf\n');
    const quelle = write(root, 'quelle.md', 'Siehe [[Prozess-A/Entwurf]].\n');

    const res = await indexFor(ziel);
    expect(res.status).toBe('ready');
    expect(res.results).toHaveLength(1);
    expect(res.results[0].hits[0].linkTyp).toBe('wiki');

    const lint = existingWikiTargets(quelle, ['Prozess-A/Entwurf']);
    expect(lint.existing).toEqual(['Prozess-A/Entwurf']);
    expect(lint.ambiguous).toEqual([]);

    const idx = resolveWikiTargetInIndex(quelle, 'Prozess-A/Entwurf');
    expect(idx.candidates).toEqual([ziel]);
  });

  it('gleichnamige Unterseiten verschiedener Eltern bleiben getrennt aufloesbar', async () => {
    const root = makeRoot();
    const a = write(root, `A${SEP}Entwurf.md`, '# A-Entwurf\n');
    const b = write(root, `B${SEP}Entwurf.md`, '# B-Entwurf\n');
    const quelle = write(root, 'quelle.md', '[[A/Entwurf]] und [[B/Entwurf]]\n');

    await indexFor(quelle);
    expect(resolveWikiTargetInIndex(quelle, 'A/Entwurf').candidates).toEqual([a]);
    expect(resolveWikiTargetInIndex(quelle, 'B/Entwurf').candidates).toEqual([b]);
  });

  it('relative Links: [[/Name]] zeigt auf die eigene Unterseite, [[..]] auf die Eltern-Seite', async () => {
    const root = makeRoot();
    const eltern = write(root, 'Prozess-A.md', 'Vorlage: [[/Entwurf]]\n');
    const kind = write(root, `Prozess-A${SEP}Entwurf.md`, 'Zurueck: [[..]]\n');

    // Backlink der Unterseite: [[/Entwurf]] aus der Eltern-Datei.
    const resKind = await indexFor(kind);
    expect(resKind.results).toHaveLength(1);
    expect(path.basename(resKind.results[0].quelldatei)).toBe('Prozess-A.md');

    // Backlink der Eltern-Seite: [[..]] aus der Unterseite.
    const resEltern = await indexFor(eltern);
    const quellen = resEltern.results.map((r) => path.basename(r.quelldatei));
    expect(quellen).toContain(`Prozess-A${SEP}Entwurf.md`);

    // Linter: beide Formen gelten als existing, gegen die jeweils aktive Datei.
    expect(existingWikiTargets(eltern, ['/Entwurf']).existing).toEqual(['/Entwurf']);
    expect(existingWikiTargets(kind, ['..']).existing).toEqual(['..']);
    // '..' auf Top-Level bleibt broken (weder existing noch brokenAnchor).
    const top = existingWikiTargets(eltern, ['..']);
    expect(top.existing).toEqual([]);
    expect(top.brokenAnchor).toEqual([]);
  });

  it('meldet mehrdeutige Ziele, wenn Ordner-Pfad- und Unterseiten-Form kollidieren', async () => {
    const root = makeRoot();
    write(root, 'A/B.md', '# Ordner-Form\n');
    write(root, `A${SEP}B.md`, '# Unterseiten-Form\n');
    const quelle = write(root, 'quelle.md', '[[A/B]]\n');

    await indexFor(quelle);
    const lint = existingWikiTargets(quelle, ['A/B']);
    expect(lint.ambiguous).toEqual(['A/B']);
    expect(lint.existing).toEqual([]);
    // Klick-Aufloesung: Ordner-Pfad-Form hat Vorrang (Epic-Entscheidung).
    const idx = resolveWikiTargetInIndex(quelle, 'A/B');
    expect(idx.candidates.map((f) => path.basename(f))).toEqual(['B.md']);
  });

  it('Unterseiten in Unterordnern des Suchraums werden gefunden', async () => {
    const root = makeRoot();
    const ziel = write(root, `sub/Prozess-A${SEP}Entwurf.md`, '# Entwurf\n');
    const quelle = write(root, 'quelle.md', '[[Prozess-A/Entwurf]]\n');
    await indexFor(quelle);
    expect(resolveWikiTargetInIndex(quelle, 'Prozess-A/Entwurf').candidates).toEqual([ziel]);
  });

  // 4T-000337: Autocomplete-Paritaet.
  it('Autocomplete-Vorschlaege zeigen Unterseiten in Slash-Schreibweise', async () => {
    const root = makeRoot();
    const quelle = write(root, 'Prozess-A.md', '# A\n');
    write(root, `Prozess-A${SEP}Entwurf.md`, '# Entwurf\n');
    await indexFor(quelle);
    const res = wikiLinkAutocompleteSuggestions(quelle);
    expect(res.status).toBe('ready');
    const names = res.suggestions.filter((s) => s.kind === 'file').map((s) => s.name);
    expect(names).toContain('Prozess-A/Entwurf');
    expect(names.some((n) => n.includes(SEP))).toBe(false);
  });

  // 4T-001307 (Epic 3E-000235): Die Vorschlaege tragen die Aenderungszeit ihrer
  // Datei, damit der Renderer die zuletzt bearbeiteten zuerst anbieten kann.
  it('Autocomplete-Vorschlaege tragen die Aenderungszeit ihrer Datei', async () => {
    const root = makeRoot();
    const alt = write(root, 'Alt.md', '# Alt\n');
    const neu = write(root, 'Neu.md', '# Neu\n');
    // Feste Zeiten statt Schreib-Reihenfolge: Auf schnellen Dateisystemen
    // liegen zwei unmittelbar aufeinander folgende Schreibvorgaenge sonst auf
    // derselben Millisekunde, und der Test waere nicht aussagekraeftig.
    const sek = (n) => new Date(n * 1000);
    fs.utimesSync(alt, sek(1_000_000), sek(1_000_000));
    fs.utimesSync(neu, sek(2_000_000), sek(2_000_000));
    await indexFor(alt);
    const res = wikiLinkAutocompleteSuggestions(alt);
    expect(res.status).toBe('ready');
    const zeitVon = (name) => res.suggestions.find((s) => s.name === name).mtimeMs;
    expect(zeitVon('Alt')).toBe(1_000_000_000);
    expect(zeitVon('Neu')).toBe(2_000_000_000);
    expect(zeitVon('Neu')).toBeGreaterThan(zeitVon('Alt'));
  });

  // 4T-001307: Waehrend des Aufbaus bleibt die Liste stumm statt leer — der
  // Renderer unterdrueckt das Dropdown dann, statt "keine Treffer" zu zeigen.
  it('Autocomplete meldet waehrend des Index-Aufbaus indexing statt einer leeren Liste', async () => {
    const root = makeRoot();
    const quelle = write(root, 'Quelle.md', '# Quelle\n');
    write(root, 'Ziel.md', '# Ziel\n');
    backlinksFor(quelle);
    openRoots.add(rootForActiveFile(quelle));
    const waehrend = wikiLinkAutocompleteSuggestions(quelle);
    expect(waehrend.status).toBe('indexing');
    expect(waehrend.suggestions).toEqual([]);
    await indexFor(quelle);
  });

  it('Ein Zweitname erbt die Aenderungszeit seiner Ziel-Datei', async () => {
    const root = makeRoot();
    const quelle = write(root, 'Quelle.md', '# Quelle\n');
    const ziel = write(root, 'Ziel.md', '---\naliases:\n  - Deckname\n---\n\n# Ziel\n');
    const sek = (n) => new Date(n * 1000);
    fs.utimesSync(ziel, sek(3_000_000), sek(3_000_000));
    await indexFor(quelle);
    const res = wikiLinkAutocompleteSuggestions(quelle);
    const zweitname = res.suggestions.find((s) => s.kind === 'alias' && s.name === 'Deckname');
    expect(zweitname).toBeTruthy();
    expect(zweitname.mtimeMs).toBe(3_000_000_000);
  });

  it('Anker-Autocomplete funktioniert fuer Slash-Form und relative Formen', async () => {
    const root = makeRoot();
    const eltern = write(root, 'Prozess-A.md', '# A\n\n## Oben\n');
    const kind = write(root, `Prozess-A${SEP}Entwurf.md`, '# Entwurf\n\n## Abschnitt\n');
    await indexFor(eltern);
    expect(
      anchorAutocompleteSuggestions(eltern, 'Prozess-A/Entwurf', 'heading').suggestions,
    ).toEqual(['abschnitt', 'entwurf']);
    expect(anchorAutocompleteSuggestions(eltern, '/Entwurf', 'heading').suggestions).toEqual([
      'abschnitt',
      'entwurf',
    ]);
    expect(anchorAutocompleteSuggestions(kind, '..', 'heading').suggestions).toEqual(['a', 'oben']);
  });
});

describe('B-13: Pfad-Ziele und Index-Klick-Fallback', () => {
  it('[[sub/Tief]] matcht per Pfad-Suffix; Resolver liefert den Kandidaten', async () => {
    const root = makeRoot();
    const ziel = write(root, 'sub/Tief.md', '# Tief\n');
    const quelle = write(root, 'quelle.md', 'Pfad-Form: [[sub/Tief]]\n');
    // Index ueber die Wurzel der Quelle (erfasst sub/ in Tiefe 1).
    await indexFor(quelle);

    // Vorher: Basename-Vergleich 'sub/Tief' !== 'Tief' — Linter meldete
    // broken, obwohl der dokument-relative Klick die Datei oeffnete.
    const lint = existingWikiTargets(quelle, ['sub/Tief']);
    expect(lint.existing).toEqual(['sub/Tief']);

    // Klick-Fallback-Resolver (neu): liefert den Suchraum-Kandidaten.
    const idx = resolveWikiTargetInIndex(quelle, 'sub/Tief');
    expect(idx.status).toBe('ready');
    expect(idx.candidates).toEqual([ziel]);
    // Und der umgekehrte Befund-Fall: Basename-Treffer irgendwo im
    // Suchraum ist ueber den Resolver klickbar (Treffer mit Navigation).
    const idx2 = resolveWikiTargetInIndex(quelle, 'Tief');
    expect(idx2.candidates).toEqual([ziel]);
  });
});

// 4T-000347 (Epic 3E-000062): Bereichsweiter Index. Fuer Dateien in einer Bereichs-
// Applikation ist die Wurzel der Bereichs-Wurzelordner (voller Baum, keine
// Tiefen-Grenze, keine Caps) statt des Ordners der aktiven Datei plus
// SCAN_DEPTH. Der areaRoot-Parameter kommt in der App vom IPC-Handler.
describe('backlinks.js — Bereichsweiter Index (4T-000347)', () => {
  // Poll-Variante mit Bereichs-Wurzel. Ohne ownerKey, damit das Standard-
  // Teardown im afterEach (releaseRoot ohne Key -> Soft-Timer) greift.
  async function indexForArea(activeFile, areaRoot) {
    let result = backlinksFor(activeFile, undefined, areaRoot);
    openRoots.add(rootForActiveFile(activeFile, areaRoot));
    for (let i = 0; i < 500 && result.status === 'indexing'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      result = backlinksFor(activeFile, undefined, areaRoot);
    }
    return result;
  }

  it('waehlt die Bereichs-Wurzel im Bereich, sonst den Datei-Ordner', () => {
    const root = makeRoot();
    const tief = write(root, 'a/b/c/D.md', '# D\n');
    // Ohne Bereich: Ordner der Datei.
    expect(rootForActiveFile(tief)).toBe(path.dirname(tief));
    // Mit Bereich: Bereichs-Wurzel, unabhaengig von der Datei-Tiefe.
    expect(rootForActiveFile(tief, root)).toBe(path.resolve(root));
    // Bereich gesetzt, Datei ausserhalb -> zurueck auf den Datei-Ordner.
    const outside = makeRoot();
    const o = write(outside, 'X.md', '# X\n');
    expect(rootForActiveFile(o, root)).toBe(path.dirname(o));
    // 4T-001514: OHNE aktive Datei, aber MIT Bereich traegt der Bereich die
    // Wurzel; ohne beides gibt es unveraendert keine. Der erste Fall war bis
    // zur Abnahme vom 2026-09-06 wurzellos, wodurch das schnelle Datei-Oeffnen
    // im frisch geoeffneten Bereich ohne Reiter gesperrt war.
    expect(rootForActiveFile(null, root)).toBe(path.resolve(root));
    expect(rootForActiveFile(null)).toBe(null);
  });

  // 4T-001514: Die Wurzel allein genuegt nicht — beide Sichten des Oeffnen-Wegs
  // muessen ohne aktive Datei antworten, sonst faende er Namen ohne Pfad dazu.
  it('liefert ohne aktive Datei Namensliste und Namens-Aufloesung aus dem Bereich', async () => {
    const root = makeRoot();
    const datei = write(root, 'Notizen/Protokoll.md', '# Protokoll\n');
    await indexForArea(datei, root);
    const namen = wikiLinkAutocompleteSuggestions(null, root);
    expect(namen.status).toBe('ready');
    expect(namen.suggestions.map((s) => s.name)).toContain('Protokoll');
    const ziel = resolveWikiTargetInIndex(null, 'Protokoll', root);
    expect(ziel.status).toBe('ready');
    expect(ziel.candidates).toEqual([datei]);
    // Gegenprobe: ohne Datei UND ohne Bereich bleibt es bei «nicht verfuegbar».
    expect(wikiLinkAutocompleteSuggestions(null, null).status).toBe('unavailable');
    expect(resolveWikiTargetInIndex(null, 'Protokoll', null).status).toBe('unavailable');
  });

  it('erfasst im Bereich Quellen aus hoeher gelegenen Ordnern, bereichslos nicht', async () => {
    const root = makeRoot();
    // Ziel liegt tief (jenseits SCAN_DEPTH=2), Quelle in der Bereichs-Wurzel.
    const ziel = write(root, 'a/b/c/Ziel.md', '# Ziel\n');
    write(root, 'Quelle.md', 'Verweis auf [[Ziel]]\n');

    // Mit Bereich: voller Baum, die hoeher gelegene Quelle wird gefunden.
    const withArea = await indexForArea(ziel, root);
    expect(withArea.status).toBe('ready');
    expect(withArea.results.map((r) => path.basename(r.quelldatei))).toContain('Quelle.md');

    // Ohne Bereich: Wurzel = Ordner der Datei (a/b/c); die Quelle liegt
    // oberhalb des Suchraums und bleibt unsichtbar.
    const noArea = await indexForArea(ziel, null);
    expect(noArea.status).toBe('ready');
    expect(noArea.results.map((r) => path.basename(r.quelldatei))).not.toContain('Quelle.md');
  });

  it('wertet eine bestehende bereichslose Wurzel bei Bereichs-Anfrage auf (Upgrade)', async () => {
    const root = makeRoot();
    write(root, 'Ziel.md', '# Ziel\n');
    write(root, 'Flach.md', 'Verweis [[Ziel]]\n'); // in der Wurzel (Tiefe 0)
    write(root, 'a/b/c/Tief.md', 'Verweis [[Ziel]]\n'); // jenseits SCAN_DEPTH
    const zielPath = path.join(root, 'Ziel.md');

    // Erst bereichslos: Wurzel = root, aber nur SCAN_DEPTH -> Tief fehlt.
    const flat = await indexForArea(zielPath, null);
    expect(flat.status).toBe('ready');
    let sources = flat.results.map((r) => path.basename(r.quelldatei));
    expect(sources).toContain('Flach.md');
    expect(sources).not.toContain('Tief.md');

    // Dieselbe Wurzel als Bereich angefragt -> Upgrade auf den vollen Baum.
    const upgraded = await indexForArea(zielPath, root);
    expect(upgraded.status).toBe('ready');
    sources = upgraded.results.map((r) => path.basename(r.quelldatei));
    expect(sources).toContain('Flach.md');
    expect(sources).toContain('Tief.md');
  });
});

describe('backlinks.js — Frontmatter-Abfrage (4T-000354)', () => {
  // Legt einen kleinen Suchraum an und baut den Index auf. frontmatterQueryFor
  // liest wie tagsFor nur den fertigen Index (kein eigener Scan).
  async function buildRoot(files) {
    const root = makeRoot();
    let first = null;
    for (const [rel, content] of Object.entries(files)) {
      const p = write(root, rel, content);
      if (!first) first = p;
    }
    await indexFor(first);
    return first;
  }

  // 4T-002035: Die Antwort ist allein die Ergebnismenge; Zustand und Treffer
  // kommen aus ihr, der Anzeige-Name aus dem Darstellungs-Kern.
  const zustand = (res) => res.resultSet.state;
  const treffer = (res) =>
    res.resultSet.rows.map((r) => ({ name: displayName(r.origin), path: r.origin.path }));
  const namen = (res) => treffer(res).map((f) => f.name);

  it('wertet Wert-, Listen- und Negations-Abfragen über den Index aus', async () => {
    const a = await buildRoot({
      'Alpha.md': '---\nbereich: Privat\ntags: [rot, rund]\nstatus: offen\n---\n# Alpha\n',
      'Beta.md': '---\nbereich: Beruflich\ntags: [blau]\n---\n# Beta\n',
      'Gamma.md': '---\nbereich: Privat\ntags: [gelb]\nalias: Müller\n---\n# Gamma\n',
      'Delta.md': '# Delta ganz ohne Frontmatter\n',
    });

    // Skalar-Gleichheit: Privat trifft Alpha und Gamma.
    const r1 = frontmatterQueryFor(a, 'bereich = "Privat"');
    expect(zustand(r1).status).toBe('ready');
    expect(namen(r1)).toEqual(['Alpha', 'Gamma']);
    // Rückgabe trägt logischen Namen und Pfad.
    expect(treffer(r1).every((f) => f.name && f.path && f.path.endsWith('.md'))).toBe(true);

    // Listen-Feld mit IN: rot (Alpha) und blau (Beta).
    const r2 = frontmatterQueryFor(a, 'tags IN ("rot", "blau")');
    expect(namen(r2)).toEqual(['Alpha', 'Beta']);

    // Boolescher Ausdruck mit Negation: Privat, aber nicht Alias Müller -> nur Alpha.
    const r3 = frontmatterQueryFor(a, 'bereich = "Privat" AND NOT alias = "Müller"');
    expect(namen(r3)).toEqual(['Alpha']);

    // Ungleichheit schließt Dateien ohne das Feld ein: Beta und Delta.
    const r4 = frontmatterQueryFor(a, 'bereich != "Privat"');
    expect(namen(r4)).toEqual(['Beta', 'Delta']);
  });

  it('überspringt verschachtelte Objekte und defektes YAML (nicht abfragbar)', async () => {
    const a = await buildRoot({
      'Nested.md': '---\nmeta:\n  a: 1\nbereich: Privat\n---\n# Nested\n',
      'Broken.md': '---\nbereich: [unbalanced\n---\n# Broken\n',
    });

    // Verschachteltes Objekt ist kein abfragbarer Skalar.
    expect(treffer(frontmatterQueryFor(a, 'meta = "1"'))).toEqual([]);
    // Skalar neben dem Objekt bleibt abfragbar.
    expect(namen(frontmatterQueryFor(a, 'bereich = "Privat"'))).toEqual(['Nested']);
    // Eine nicht passende Wert-Abfrage trifft nichts (auch Broken nicht, dessen
    // defektes YAML keine abfragbaren Properties liefert).
    expect(treffer(frontmatterQueryFor(a, 'bereich = "irgendwas"'))).toEqual([]);
    // Broken hat kein abfragbares bereich -> die Ungleichheit trifft es.
    expect(namen(frontmatterQueryFor(a, 'bereich != "Privat"'))).toContain('Broken');
  });

  it('reicht einen Query-Syntaxfehler als queryError durch, ohne zu werfen', async () => {
    const a = await buildRoot({ 'Alpha.md': '---\nbereich: Privat\n---\n# Alpha\n' });
    const res = frontmatterQueryFor(a, 'bereich =');
    expect(zustand(res).status).toBe('ready');
    expect(treffer(res)).toEqual([]);
    expect(zustand(res).queryError).toBeTruthy();
    expect(zustand(res).queryError.code).toBe('expectedValue');
  });

  it('meldet unavailable ohne aufgebauten Index', () => {
    const root = makeRoot();
    const p = write(root, 'Ohne.md', '# ohne Index\n');
    // Kein indexFor -> kein Eintrag in der Index-Map.
    expect(zustand(frontmatterQueryFor(p, 'a = "1"')).status).toBe('unavailable');
  });
});

// 4T-001748 (Epic 3E-000289): Vorschlaege fuer das Bild-Feld der Canvas-Karte.
//
// Die Sicht liest die Namens-Zuordnung der Nicht-Markdown-Dateien und gibt
// daraus heraus, was eine Bild-Endung traegt. Geprueft werden die drei
// Zusagen, die sie von der Wiki-Sicht daneben unterscheiden: nur Bilder, Name
// MIT Endung in der geschriebenen Schreibweise, und dieselbe Bereichs-Grenze.
describe('backlinks.js — Bild-Vorschlaege der Canvas-Karte (4T-001748)', () => {
  async function indexForArea(activeFile, areaRoot) {
    let result = backlinksFor(activeFile, undefined, areaRoot);
    openRoots.add(rootForActiveFile(activeFile, areaRoot));
    for (let i = 0; i < 500 && result.status === 'indexing'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      result = backlinksFor(activeFile, undefined, areaRoot);
    }
    return result;
  }

  it('liefert die Bild-Dateien mit Endung und Ordner, jede genau einmal', async () => {
    const root = makeRoot();
    const quelle = write(root, 'Flaeche.md', '# Flaeche\n');
    write(root, 'Anlagen/Skizze.PNG', 'x');
    write(root, 'Foto.jpeg', 'x');
    await indexForArea(quelle, root);
    const res = bildAutocompleteSuggestions(quelle, root);
    expect(res.status).toBe('ready');
    const namen = res.suggestions.map((s) => s.name).sort();
    // Die Zuordnung fuehrt je Datei ZWEI Schluessel (mit und ohne Endung); der
    // Vorschlag darf trotzdem nur einmal erscheinen, und in der geschriebenen
    // Schreibweise statt in der normalisierten des Schluessels.
    expect(namen).toEqual(['Foto.jpeg', 'Skizze.PNG']);
    const skizze = res.suggestions.find((s) => s.name === 'Skizze.PNG');
    expect(skizze.kind).toBe('image');
    expect(skizze.detail).toBe(path.join(root, 'Anlagen'));
  });

  it('nimmt weder Markdown noch andere Anlagen auf', async () => {
    const root = makeRoot();
    const quelle = write(root, 'Flaeche.md', '# Flaeche\n');
    write(root, 'Bild.png', 'x');
    write(root, 'Bericht.pdf', 'x');
    write(root, 'Tabelle.csv', 'x');
    write(root, 'Notiz.md', '# Notiz\n');
    await indexForArea(quelle, root);
    const namen = bildAutocompleteSuggestions(quelle, root).suggestions.map((s) => s.name);
    expect(namen).toEqual(['Bild.png']);
    // Gegenprobe an der Nachbar-Sicht: Dort steht die Markdown-Datei, und das
    // Bild steht dort nicht — genau deshalb gibt es diesen zweiten Kanal.
    const wiki = wikiLinkAutocompleteSuggestions(quelle, root).suggestions.map((s) => s.name);
    expect(wiki).toContain('Notiz');
    expect(wiki).not.toContain('Bild.png');
  });

  it('haelt die Bereichs-Grenze ein und meldet ohne Suchraum nichts', async () => {
    const root = makeRoot();
    const draussen = makeRoot();
    const quelle = write(root, 'Flaeche.md', '# Flaeche\n');
    write(root, 'Drinnen.png', 'x');
    write(draussen, 'Draussen.png', 'x');
    await indexForArea(quelle, root);
    const namen = bildAutocompleteSuggestions(quelle, root).suggestions.map((s) => s.name);
    expect(namen).toContain('Drinnen.png');
    expect(namen).not.toContain('Draussen.png');
    // Ohne Datei UND ohne Bereich gibt es keinen Suchraum — dieselbe Antwort
    // wie bei der Wiki-Sicht.
    expect(bildAutocompleteSuggestions(null, null).status).toBe('unavailable');
  });
});

// 4T-001742 (Epic 3E-000309): Zwei Bereichs-Applikationen auf demselben Ordner
// halten dieselbe Wurzel mit zwei Schlüsseln der Form «area:<App>». Der Index
// ist je Wurzel geführt, der Zwischenspeicher hängt an ihm; beides muss den
// Abbau der einen Applikation überstehen und erst mit der letzten enden.
describe('4T-001742: zwei Bereichs-Halter derselben Wurzel', () => {
  async function bereit(datei, wurzel) {
    let lage = tagsFor(datei, undefined, wurzel);
    for (let i = 0; i < 500 && lage.status === 'indexing'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      lage = tagsFor(datei, undefined, wurzel);
    }
    return lage.status;
  }
  // 4T-002885: Baut dieser Aufruf den Index ab, schreibt das Programm den
  // Zwischenspeicher noch einmal; der Fall wartet darauf, damit der Abbau der
  // Prüfdatei den Ordner nicht unter dem Schreibvorgang löscht.
  async function nachlaufAbwarten(wurzel, halter) {
    const gemerkt = merkeZwischenspeicher([wurzel]);
    vi.useFakeTimers();
    releaseRoot(wurzel, halter);
    vi.advanceTimersByTime(61_000);
    vi.useRealTimers();
    await warteAufZwischenspeicher(gemerkt);
  }

  it('ein Eintrag trägt beide Halter; der Abbau der einen lässt den Index stehen', async () => {
    const root = path.resolve(makeRoot());
    const datei = write(root, 'a.md', '# A\n#mehrfach\n');
    openRoots.add(root);
    ensureAreaIndex(root, 'area:1');
    ensureAreaIndex(root, 'area:2');
    expect(await bereit(datei, root)).toBe('ready');

    await nachlaufAbwarten(root, 'area:1');
    expect(tagsFor(datei, undefined, root).status).toBe('ready');

    await nachlaufAbwarten(root, 'area:2');
    expect(tagsFor(datei, undefined, root).status).toBe('unavailable');
  });

  it(
    'schreibt Area_Cache.mdda erst beim Abbau des letzten Halters',
    async () => {
      const root = path.resolve(makeRoot());
      const datei = write(root, 'a.md', '# A\n#mehrfach\n');
      const cache = path.join(root, 'Area_Cache.mdda');
      openRoots.add(root);
      ensureAreaIndex(root, 'area:1');
      ensureAreaIndex(root, 'area:2');
      expect(await bereit(datei, root)).toBe('ready');
      // Der erste Schreibvorgang folgt dem Aufbau entprellt; er ist der Ausgang.
      for (let i = 0; i < 100 && !fs.existsSync(cache); i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const ausgang = fs.statSync(cache).mtimeMs;

      await nachlaufAbwarten(root, 'area:1');
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(fs.statSync(cache).mtimeMs).toBe(ausgang);

      await nachlaufAbwarten(root, 'area:2');
      let nachher = ausgang;
      for (let i = 0; i < 100 && nachher === ausgang; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        nachher = fs.statSync(cache).mtimeMs;
      }
      expect(nachher).toBeGreaterThan(ausgang);
    },
    SCHWER_ZEITLIMIT,
  );
});

// 4T-003189: Die relative Form `[[/Name]]` meint eine Unterseite des Dokuments.
// Steht sie in einem Folgeteil eines geteilten Dokuments, löst der Index sie
// gegen den Namen der Kopf-Datei auf, wie der Editor, der das Dokument
// zusammengesetzt unter diesem Pfad führt.
describe('backlinks.js — Unterseiten-Verweis aus einem Folgeteil (4T-003189)', () => {
  function geteiltes(root, rumpf) {
    const teil = (i, text) => writePartLine(text, { index: i, base: 'Gross' }).text;
    write(root, 'Gross.md', teil(1, '# Gross\n'));
    write(root, 'Gross•part-00002.md', teil(2, rumpf));
    return write(root, 'Gross∕Unter.md', '# Unter\n');
  }

  it('nennt den Verweis im Text eines Folgeteils in den Rückverweisen der Unterseite', async () => {
    const unter = geteiltes(makeRoot(), '## Teil\n[[/Unter]] im Folgeteil\n');
    const res = await indexFor(unter);
    expect(res.status).toBe('ready');
    const treffer = res.results.flatMap((g) => g.hits);
    expect(treffer.map((h) => `${h.linkTyp} ${h.snippet}`)).toEqual([
      'wiki [[/Unter]] im Folgeteil',
    ]);
  });

  it('nennt ebenso das Ziel einer Canvas-Karte in einem Folgeteil', async () => {
    const unter = geteiltes(
      makeRoot(),
      ['## Teil', '```perspective-canvas', '!karte k1 x=0 y=0 doc="/Unter"', '```', ''].join('\n'),
    );
    const res = await indexFor(unter);
    expect(res.status).toBe('ready');
    expect(res.results.flatMap((g) => g.hits).map((h) => h.linkTyp)).toEqual(['canvas']);
  });
});
