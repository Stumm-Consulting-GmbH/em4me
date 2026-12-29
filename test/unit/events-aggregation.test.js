// 4T-000515 (Epic 3E-000092): Integrations-Tests der Ereignis-Aggregation
// gegen den echten Backlinks-Index (Temp-Verzeichnis-Fixtures, Muster
// perspective-query-index.test.js): Grundmenge über das Zuordnungs-Feld,
// WHERE-Verfeinerung, Feld-Extraktion mit mtime, Fehler-Pfade.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { backlinksFor, eventsForQuery, rootForActiveFile } from '../../src/main/backlinks.js';
import { baueIndizesAb } from './index-abbau-helfer.js';
import { bisIndexSteht } from './index-warte-helfer.js';

const openRoots = new Set();
let tmpDirs = [];

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-ev-'));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

async function indexFor(activeFile) {
  let result = backlinksFor(activeFile);
  openRoots.add(rootForActiveFile(activeFile));
  result = await bisIndexSteht(result, () => backlinksFor(activeFile));
  return result;
}

afterEach(async () => {
  // 4T-003347: alle Halter-Kennungen freigeben und das Schreiben des Abbaus
  // abwarten, bevor der Wegwerf-Ordner weg ist (index-abbau-helfer.js).
  await baueIndizesAb(openRoots);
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

const OPTS = { assignField: 'class', profileName: 'Ereignis' };

async function makeFixture() {
  const root = makeRoot();
  const start = write(root, 'Start.md', '# Start\n');
  write(
    root,
    'Anna.md',
    [
      '---',
      'class: Ereignis',
      'event-date: 1990-03-10',
      'event-category: geburtstag',
      'event-recurring: true',
      '---',
      '# Anna',
      '',
    ].join('\n'),
  );
  write(
    root,
    'Projekt.md',
    [
      '---',
      // Zuordnungs-Wert case-insensitiv (freie Frontmatter-Schreibweise).
      'class: ereignis',
      'event-date: 2020-01-01',
      'event-text: Projektstart',
      'event-category: projekt',
      '---',
      '',
    ].join('\n'),
  );
  write(root, 'Kontakt.md', '---\nclass: Kontakt\nevent-date: 2021-01-01\n---\n');
  write(root, 'Ohne.md', '# ohne Frontmatter\n');
  await indexFor(start);
  return { root, start };
}

describe('events-aggregation — Grundmenge und Verfeinerung (4T-000515)', () => {
  it('liefert alle Dateien mit Ereignis-Profil-Zuordnung samt Feldern und mtime', async () => {
    const { root, start } = await makeFixture();
    const all = eventsForQuery(start, '', root, OPTS);
    expect(all.status).toBe('ready');
    expect(all.queryError).toBeUndefined();
    expect(all.events.map((e) => e.name).sort()).toEqual(['Anna', 'Projekt']);
    const anna = all.events.find((e) => e.name === 'Anna');
    expect(anna.fields.date).toBe('1990-03-10');
    expect(anna.fields.category).toBe('geburtstag');
    // event-text fehlt in der Quelle: der Titel-Fallback ist Sache des
    // Renderers, der Index liefert das Feld unbelegt.
    expect(anna.fields.text == null || anna.fields.text === '').toBe(true);
    expect([true, 'true']).toContain(anna.fields.recurring);
    expect(anna.mtimeMs).toBeGreaterThan(0);
    expect(anna.path.endsWith('Anna.md')).toBe(true);
  });

  it('verfeinert die Grundmenge über WHERE (Evaluator-Anbindung)', async () => {
    const { root, start } = await makeFixture();
    // String-Literale der Abfrage-Sprache stehen in Quotes (nackte Wörter
    // sind Feld-Referenzen).
    const filtered = eventsForQuery(start, "WHERE event-category = 'projekt'", root, OPTS);
    expect(filtered.status).toBe('ready');
    expect(filtered.events.map((e) => e.name)).toEqual(['Projekt']);
    // Die Kontakt-Datei erfüllt die WHERE-Bedingung nie mit — die
    // Profil-Zuordnung bleibt die Grundmenge.
    const dates = eventsForQuery(start, 'WHERE event-date >= date(2000-01-01)', root, OPTS);
    expect(dates.events.map((e) => e.name)).toEqual(['Projekt']);
  });

  it('meldet Syntax-Fehler und fremde Scopes als queryError', async () => {
    const { root, start } = await makeFixture();
    const broken = eventsForQuery(start, 'WHERE (kaputt', root, OPTS);
    expect(broken.status).toBe('ready');
    expect(broken.queryError).toBeTruthy();
    expect(broken.events).toEqual([]);
    const tasks = eventsForQuery(start, 'LIST TASKS', root, OPTS);
    expect(tasks.queryError && tasks.queryError.code).toBe('eventsFilesOnly');
  });

  // 4T-003290 (AK4): Die getrennten Zahlen der Aggregation lesen die beiden
  // Listen-Eigenschaften. Der Index liefert sie je Richtung getrennt, als Liste
  // wie als einzelnen Namen; eine Datei ohne Verknüpfung trägt keine der beiden.
  it('liefert Vorgänger und Nachfolger je Richtung getrennt, als Liste und als Einzelwert', async () => {
    const root = makeRoot();
    const start = write(root, 'Start.md', '# Start\n');
    write(root, 'Anna.md', '---\nclass: Ereignis\nevent-date: 1990-03-10\n---\n');
    write(
      root,
      'Messe.md',
      [
        '---',
        'class: Ereignis',
        'event-date: 2026-01-05',
        'event-predecessors:',
        '  - Anna',
        '  - Projekt',
        'event-successors: Abbau',
        '---',
        '',
      ].join('\n'),
    );
    await indexFor(start);
    const all = eventsForQuery(start, '', root, OPTS);
    const messe = all.events.find((e) => e.name === 'Messe');
    expect(messe.fields.predecessors).toEqual(['Anna', 'Projekt']);
    expect(messe.fields.successors).toBe('Abbau');
    const anna = all.events.find((e) => e.name === 'Anna');
    expect(anna.fields.predecessors == null).toBe(true);
    expect(anna.fields.successors == null).toBe(true);
  });
});

// 4T-002152 (Epic 3E-000371): Die Aggregation baut den Link-Graph bei Bedarf
// selbst, wie die übrigen Leser des Index. Jede Abfrage läuft auf einem frisch
// indizierten Bereich, damit kein vorheriger Leser den Graph gebaut hat.
describe('events-aggregation — Verweis-Quelle ohne vorher gebauten Link-Graph (4T-002152)', () => {
  async function makeLinkFixture() {
    const root = makeRoot();
    write(root, 'Projekt.md', '# Projekt\n');
    write(
      root,
      'Treffen.md',
      [
        '---',
        'class: Ereignis',
        'event-date: 2026-11-01',
        'event-text: Treffen',
        '---',
        'Siehe [[Projekt]].',
        '',
      ].join('\n'),
    );
    const uebersicht = write(root, 'Übersicht.md', '# Übersicht\n');
    await indexFor(uebersicht);
    return { root, uebersicht };
  }

  it.each(['FROM [[Projekt]]', 'WHERE length(file.outlinks) > 0'])(
    'liefert die verweisende Datei für «%s» gleich nach dem Indizieren',
    async (query) => {
      const { root, uebersicht } = await makeLinkFixture();
      const result = eventsForQuery(uebersicht, query, root, OPTS);
      expect(result.status).toBe('ready');
      expect(result.queryError).toBeUndefined();
      expect(result.events.map((e) => e.name)).toEqual(['Treffen']);
    },
  );
});

// 4T-002126 (Epic 3E-000345): Vorlagen-Ausschluss der Ereignis-Aggregation mit
// derselben Regel wie die Abfrage (Story 4S-000376). Der Vorlagen-Ordner liegt
// eine Ebene tief, damit «übergeordneter Ordner» und «Wurzel» getrennte Fälle
// sind; der Präfix-Nachbar trägt ebenfalls ein Ereignis-Profil.
describe('events-aggregation — Vorlagen-Ausschluss (4T-002126)', () => {
  const ereignis = (rest) =>
    ['---', 'class: Ereignis', 'event-date: 2026-10-10', 'event-text: Termin', '---', rest].join(
      '\n',
    );

  async function makeTemplateFixture() {
    const root = makeRoot();
    const start = write(root, 'Start.md', '# Start\n');
    write(root, 'Anna.md', ereignis('# Anna\n'));
    // Schlagwort und Verweis auf Start, damit beide Quellen-Formen die Vorlage
    // ohne Ausschluss träfen.
    write(root, 'Meta/Vorlagen/Vorlage.md', ereignis('#vorlage\nSiehe [[Start]].\n'));
    write(root, 'Meta/Vorlagen/Unter/Tief.md', ereignis('# Tief\n'));
    write(root, 'Meta/Vorlagen2/Nachbar.md', ereignis('# Nachbar\n'));
    // Als Bereich indexiert: Eine Ordner-Wurzel hat eine Tiefen-Grenze von zwei
    // Ebenen (SCAN_DEPTH in src/main/index/scan.js), der Unterordner der
    // Vorlagen liegt eine Ebene tiefer.
    const result = backlinksFor(start, 'ev-tpl', root);
    openRoots.add(rootForActiveFile(start, root));
    await bisIndexSteht(result, () => backlinksFor(start, 'ev-tpl', root));
    const templatesFolder = path.join(root, 'Meta', 'Vorlagen');
    const namen = (query, folder) =>
      eventsForQuery(start, query, root, { ...OPTS, templatesFolder: folder })
        .events.map((e) => e.name)
        .sort();
    return { templatesFolder, namen };
  }

  it('sammelt keine Vorlage ein, samt Unterordner, bei leerer Abfrage wie mit WHERE (AK1)', async () => {
    const { templatesFolder, namen } = await makeTemplateFixture();
    expect(namen('', templatesFolder)).toEqual(['Anna', 'Nachbar']);
    expect(namen("WHERE event-text = 'Termin'", templatesFolder)).toEqual(['Anna', 'Nachbar']);
  });

  it('FROM auf den Vorlagen-Ordner oder einen Unterordner gibt genau dessen Inhalt frei (AK2)', async () => {
    const { templatesFolder, namen } = await makeTemplateFixture();
    expect(namen('FROM "Meta/Vorlagen"', templatesFolder)).toEqual(['Tief', 'Vorlage']);
    expect(namen('FROM "Meta/Vorlagen/Unter"', templatesFolder)).toEqual(['Tief']);
    expect(namen('FROM "Meta/Vorlagen/Unter" OR "Anna.md"', templatesFolder)).toEqual(['Tief']);
    expect(namen('FROM "Meta/Vorlagen" WHERE event-text = \'Termin\'', templatesFolder)).toEqual([
      'Tief',
      'Vorlage',
    ]);
  });

  it('Wurzel, übergeordneter Ordner, Verneinung, Schlagwort und Verweis geben nichts frei (AK2)', async () => {
    const { templatesFolder, namen } = await makeTemplateFixture();
    expect(namen('FROM ""', templatesFolder)).toEqual(['Anna', 'Nachbar']);
    expect(namen('FROM "Meta"', templatesFolder)).toEqual(['Nachbar']);
    expect(namen('FROM -"Meta/Vorlagen"', templatesFolder)).toEqual(['Anna', 'Nachbar']);
    expect(namen('FROM #vorlage', templatesFolder)).toEqual([]);
    expect(namen('FROM [[Start]]', templatesFolder)).toEqual([]);
    // Gegenprobe ohne Ordner: Schlagwort und Verweis träfen die Vorlage.
    expect(namen('FROM #vorlage', null)).toEqual(['Vorlage']);
    expect(namen('FROM [[Start]]', null)).toEqual(['Vorlage']);
  });

  it('ohne Vorlagen-Ordner (Erweiterung aus, keiner gewählt) wird nichts ausgeschlossen (AK4)', async () => {
    const { namen } = await makeTemplateFixture();
    const alle = ['Anna', 'Nachbar', 'Tief', 'Vorlage'];
    expect(namen('', null)).toEqual(alle);
    expect(namen('', undefined)).toEqual(alle);
  });
});
