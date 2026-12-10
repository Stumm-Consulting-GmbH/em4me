// 4T-003026 (Bündel 3E-000462, Story 4S-000846 AK10): Eine Aufgabe aus einem
// Folgeteil eines geteilten Dokuments nennt in der Aufgaben-Abfrage als
// Herkunft das Dokument, nicht die Teil-Datei. Pfad und Zeile der Herkunft
// bleiben die der Teil-Datei, weil Umschalten, Verschieben und Bearbeiten aus
// der Abfrage bei geschlossenem Dokument genau dorthin schreiben.
//
// Gegen den echten Index wie perspective-query-tasks.test.js (Infrastruktur-Kopf
// nach etablierter Konvention je Datei dupliziert).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  backlinksFor,
  frontmatterQueryFor,
  releaseRoot,
  rootForActiveFile,
} from '../../src/main/backlinks.js';
import { createTaskStatusTypeResolver } from '../../src/shared/markdown/plugins.js';
import { parseTaskLine } from '../../src/shared/tasks/task-markers.js';
import { displayName } from '../../src/shared/query/result-display.js';

const openRoots = new Set();
let tmpDirs = [];

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-teil-'));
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
  for (let i = 0; i < 500 && result.status === 'indexing'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    result = backlinksFor(activeFile);
  }
  return result;
}

afterEach(() => {
  vi.useFakeTimers();
  for (const root of openRoots) releaseRoot(root);
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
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

const env = () => ({
  enabled: true,
  globalFilter: '',
  statusTypeOf: createTaskStatusTypeResolver(null),
});

// Herkunft je Aufgabe, geschlüsselt nach dem ersten Wort der Beschreibung.
function herkunft(res) {
  const map = new Map();
  for (const zeile of res.resultSet.rows) {
    const wort = parseTaskLine(zeile.origin.raw).description.trim().split(/\s+/)[0];
    map.set(wort, zeile.origin);
  }
  return map;
}

// Ein Folgeteil trägt wie im Bestand die Zuordnungs-Zeile im Metadaten-Block.
const teil = (index, base, rumpf) =>
  ['---', `doc-part: v1|${index}|${base}`, '---', ...rumpf, ''].join('\n');

describe('Aufgaben-Abfrage: Herkunft aus geteilten Dokumenten (4T-003026)', () => {
  let start;
  let root;
  beforeEach(async () => {
    root = makeRoot();
    start = write(root, 'Start.md', '# Start\n');
    write(root, 'Einkauf.md', ['# Einkauf', '', '- [ ] Kopf-Aufgabe', ''].join('\n'));
    write(
      root,
      'Einkauf•part-00002.md',
      teil(2, 'Einkauf', ['# Lieferanten', '', '- [ ] Teil-Aufgabe']),
    );
    write(
      root,
      'Einkauf•part-00003.md',
      teil(3, 'Einkauf', ['# Rechnungen', '', '- [ ] Dritt-Aufgabe']),
    );
    // Unterseiten-Notation im Grundnamen: Der Name folgt derselben Anzeige-Regel.
    write(root, 'Projekt.Plan.md', ['# Plan', '', '- [ ] Plan-Aufgabe', ''].join('\n'));
    write(
      root,
      'Projekt.Plan•part-00002.md',
      teil(2, 'Projekt.Plan', ['# Mehr', '', '- [ ] Plan-Teil-Aufgabe']),
    );
    // Kein Folgeteil: Trennzeichen ohne die Namensform, und die Position 1.
    write(root, 'Notiz•Entwurf.md', '- [ ] Entwurf-Aufgabe\n');
    write(root, 'Alt•part-00001.md', '- [ ] Eins-Aufgabe\n');
    await indexFor(start);
  });

  it('nennt für eine Aufgabe aus einem Folgeteil das Dokument', () => {
    const h = herkunft(frontmatterQueryFor(start, 'LIST TASKS', undefined, env()));
    expect(displayName(h.get('Teil-Aufgabe'))).toBe('Einkauf');
    expect(displayName(h.get('Dritt-Aufgabe'))).toBe('Einkauf');
    expect(displayName(h.get('Teil-Aufgabe'))).toBe(displayName(h.get('Kopf-Aufgabe')));
  });

  it('folgt bei Unterseiten-Notation dem Namen der Kopf-Datei', () => {
    const h = herkunft(frontmatterQueryFor(start, 'LIST TASKS', undefined, env()));
    expect(displayName(h.get('Plan-Teil-Aufgabe'))).toBe(displayName(h.get('Plan-Aufgabe')));
    expect(displayName(h.get('Plan-Teil-Aufgabe'))).not.toContain('part-');
  });

  it('lässt Pfad und Zeile bei der Teil-Datei (Schreib-Weg der Abfrage-Aktionen)', () => {
    const h = herkunft(frontmatterQueryFor(start, 'LIST TASKS', undefined, env()));
    const o = h.get('Teil-Aufgabe');
    expect(path.basename(o.path)).toBe('Einkauf•part-00002.md');
    // Zeile 6 der Teil-Datei: drei Zeilen Metadaten-Block, Überschrift, Leerzeile.
    expect(o.line).toBe(6);
    expect(o.raw).toBe('- [ ] Teil-Aufgabe');
  });

  it('lässt Dateien ohne die Namensform eines Folgeteils unverändert', () => {
    const h = herkunft(frontmatterQueryFor(start, 'LIST TASKS', undefined, env()));
    expect(displayName(h.get('Entwurf-Aufgabe'))).toBe('Notiz•Entwurf');
    expect(displayName(h.get('Eins-Aufgabe'))).toBe('Alt•part-00001');
    expect(displayName(h.get('Kopf-Aufgabe'))).toBe('Einkauf');
  });

  it('lässt file.name in Filtern beim Datei-Namen', () => {
    const res = frontmatterQueryFor(
      start,
      'LIST TASKS WHERE file.name = "Einkauf•part-00002"',
      undefined,
      env(),
    );
    expect([...herkunft(res).keys()]).toEqual(['Teil-Aufgabe']);
  });
});
