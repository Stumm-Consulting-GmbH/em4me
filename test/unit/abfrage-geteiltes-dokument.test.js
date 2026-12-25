// 4T-003182 (Epic 3E-000492, Story 4S-000846): Abfragen mit `LIST` und `TABLE`
// und der Daten-Abzug der Skript-Blöcke führen ein geteiltes Dokument genau
// einmal, mit den vereinigten Werten aller Teile. Der Index erfasst jede
// Teil-Datei für sich; ohne Zusammenfassung erscheint jede als eigene Seite.
//
// Gegen den echten Index (Infrastruktur-Kopf nach etablierter Konvention je
// Datei dupliziert, Aufbau der Teile wie aufgaben-abfrage-teil-herkunft.test.js).
// Aufgaben und Blöcke stehen als Gegenprobe dabei: Ihre Treffer bleiben.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  backlinksFor,
  clearAllBufferOverlays,
  eventsForQuery,
  frontmatterQueryFor,
  releaseRoot,
  rootForActiveFile,
  scriptDataFor,
  setBufferOverlay,
} from '../../src/main/backlinks.js';
import { createTaskStatusTypeResolver } from '../../src/shared/markdown/plugins.js';
import { cellSegments, displayName } from '../../src/shared/query/result-display.js';
import { assembleParts } from '../../src/shared/document-assembly.js';

const openRoots = new Set();
let tmpDirs = [];

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-abfrage-teil-'));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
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
  clearAllBufferOverlays();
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

// Eine Datei eines geteilten Dokuments mit ihrer Zuordnungs-Zeile.
const teil = (index, base, zeilen, meta = []) =>
  ['---', `doc-part: v1|${index}|${base}`, ...meta, '---', ...zeilen, ''].join('\n');

const KOPF = teil(
  1,
  'Gross',
  ['# Gross', '', '#vorn', '', '- [ ] Kopf-Aufgabe', '', 'Absatz. ^k1'],
  ['status: offen', 'class: ereignis', 'event-date: 2020-01-01'],
);
const ZWEI = teil(2, 'Gross', ['## Mitte', '', 'Siehe [[Gross]].', '', '- [ ] Teil-Aufgabe']);
const DREI = teil(3, 'Gross', [
  '## Hinten',
  '',
  '#nurhinten',
  '',
  'Siehe [[Ziel]].',
  '',
  'Hinten. ^h3',
]);

// Eine Datensatz-Tabelle als Ziel von LIST RECORDS (Aufbau wie
// datensatz-abfrage-aus-zustand.test.js).
const KUNDEN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: Name',
  '  display: Name',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Anna',
  '|- id="r-00002"',
  '| Bert',
  '```',
  '',
].join('\n');

const namen = (res) => res.resultSet.rows.map((r) => displayName(r.origin));
const zelle = (row, i) =>
  cellSegments(row.values[i])
    .map((s) => s.text)
    .join('');

let root;
let start;
let kopf;

beforeEach(async () => {
  root = makeRoot();
  start = write(root, 'Start.md', '# Start\n');
  kopf = write(root, 'Gross.md', KOPF);
  const zwei = write(root, 'Gross•part-00002.md', ZWEI);
  const drei = write(root, 'Gross•part-00003.md', DREI);
  write(root, 'Ziel.md', '# Ziel\n');
  write(root, 'Verweiser.md', 'Siehe [[Gross]].\n');
  write(root, 'Kunden.md', KUNDEN);
  // Ein Folgeteil, dessen Kopf-Datei fehlt.
  write(root, 'Waise•part-00002.md', teil(2, 'Waise', ['## Rest']));
  write(
    root,
    'Gross.mdd',
    JSON.stringify({
      schemaVersion: 1,
      history: { anchors: [], packets: [] },
      blockData: {
        k1: { values: { art: 'kopf' }, updated: '2026-07-01T10:00:00Z' },
      },
    }),
  );
  // Eine eigene Begleitdatei am dritten Teil: Der Index liest sie wie jede
  // andere (build.js), etwa nach dem Kopieren eines Dokuments von Hand.
  write(
    root,
    'Gross•part-00003.mdd',
    JSON.stringify({
      schemaVersion: 1,
      history: { anchors: [], packets: [] },
      blockData: { h3: { values: { art: 'hinten' }, updated: '2026-07-01T10:00:00Z' } },
    }),
  );
  // Der jüngste Zeitpunkt liegt im dritten Teil.
  fs.utimesSync(kopf, new Date('2020-01-01T12:00:00Z'), new Date('2020-01-01T12:00:00Z'));
  fs.utimesSync(zwei, new Date('2020-01-01T12:00:00Z'), new Date('2020-01-01T12:00:00Z'));
  fs.utimesSync(drei, new Date('2022-01-01T12:00:00Z'), new Date('2022-01-01T12:00:00Z'));
  await indexFor(start);
});

// Das Dokument ist geöffnet und geändert: Der Puffer der Kopf-Datei trägt den
// zusammengesetzten Text, wie der Editor ihn meldet.
function oeffneGeaendert() {
  const { text } = assembleParts([
    { index: 1, content: KOPF },
    { index: 2, content: ZWEI },
    { index: 3, content: DREI },
  ]);
  setBufferOverlay(kopf, `${text}\nNachtrag.\n`);
}

const LAGEN = [
  ['geschlossen', () => {}],
  ['geöffnet und geändert', oeffneGeaendert],
];

const env = () => ({
  enabled: true,
  globalFilter: '',
  statusTypeOf: createTaskStatusTypeResolver(null),
});

describe('Abfragen führen ein geteiltes Dokument einmal (4T-003182)', () => {
  describe.each(LAGEN)('%s', (lage, stelleHer) => {
    beforeEach(() => stelleHer());

    it('AK1: LIST nennt es in einer Zeile mit dem Namen des Dokuments', () => {
      const gross = namen(frontmatterQueryFor(start, 'LIST')).filter((n) => n.startsWith('Gross'));
      expect(gross).toEqual(['Gross']);
    });

    it('AK1: TABLE nennt es in einer Zeile mit dem Wert der Kopf-Datei', () => {
      const zeilen = frontmatterQueryFor(start, 'TABLE status').resultSet.rows.filter((r) =>
        displayName(r.origin).startsWith('Gross'),
      );
      expect(zeilen.map((r) => [displayName(r.origin), zelle(r, 0)])).toEqual([['Gross', 'offen']]);
    });

    it('AK2: ein Schlagwort nur im dritten Teil erfüllt die Quelle', () => {
      expect(namen(frontmatterQueryFor(start, 'LIST FROM #nurhinten'))).toEqual(['Gross']);
    });

    it('AK2: Schlagworte aus verschiedenen Teilen erfüllen zusammen die Quelle', () => {
      expect(namen(frontmatterQueryFor(start, 'LIST FROM #vorn AND #nurhinten'))).toEqual([
        'Gross',
      ]);
    });

    it('AK2: ein Verweis nur im dritten Teil erfüllt Quelle und Bedingung', () => {
      expect(namen(frontmatterQueryFor(start, 'LIST FROM [[Ziel]]'))).toEqual(['Gross']);
      expect(
        namen(frontmatterQueryFor(start, 'LIST WHERE contains(file.outlinks, "Ziel")')),
      ).toEqual(['Gross']);
    });

    it('AK2: das Verweis-Ziel nennt als Quelle das Dokument', () => {
      expect(namen(frontmatterQueryFor(start, 'LIST FROM outgoing([[Gross]])'))).toEqual(['Ziel']);
      expect(
        namen(frontmatterQueryFor(start, 'LIST WHERE contains(file.inlinks, "Gross")')),
      ).toEqual(['Ziel']);
    });

    // Regel 3 der Steuerung vom 2026-12-22: Der Selbstbezug einer geteilten
    // Träger-Datei nutzt die vereinigten Werte des Dokuments.
    it('AK2: der Selbstbezug des geteilten Dokuments findet den Verweis aus dem dritten Teil', () => {
      expect(namen(frontmatterQueryFor(kopf, 'LIST FROM outgoing([[]])'))).toEqual(['Ziel']);
    });

    it('AK2: this.file trägt die Schlagworte aller Teile', () => {
      const res = frontmatterQueryFor(
        kopf,
        'LIST WHERE this.file.tags = "nurhinten" AND file.name = "Ziel"',
      );
      expect(namen(res)).toEqual(['Ziel']);
    });

    it('AK3: die Größe ist die Summe aller Dateien', () => {
      const summe = [KOPF, ZWEI, DREI].reduce((n, t) => n + Buffer.byteLength(t, 'utf8'), 0);
      expect(
        namen(
          frontmatterQueryFor(start, `LIST WHERE file.size = ${summe} AND file.name = "Gross"`),
        ),
      ).toEqual(['Gross']);
    });

    it('AK3: der Änderungs-Zeitpunkt ist der jüngste aller Dateien', () => {
      expect(
        namen(
          frontmatterQueryFor(
            start,
            'LIST WHERE file.mtime >= date(2021-06-01) AND file.mtime < date(2023-01-01)',
          ),
        ),
      ).toEqual(['Gross']);
    });

    it('AK4: der Abzug der Skript-Blöcke führt es einmal mit vereinigten Werten', () => {
      const seiten = scriptDataFor(start, null).pages.filter((p) =>
        p.file.name.startsWith('Gross'),
      );
      expect(
        seiten.map((p) => ({
          name: p.file.name,
          tags: [...p.file.tags].sort(),
          outlinks: p.file.outlinks.map((l) => l.name),
          inlinks: p.file.inlinks.map((l) => l.name),
        })),
      ).toEqual([
        { name: 'Gross', tags: ['nurhinten', 'vorn'], outlinks: ['Ziel'], inlinks: ['Verweiser'] },
      ]);
    });

    // Zweitblick Runde 1, Befund 1: Datensatz-Abfrage und Ereignis-Auswertung
    // bilden denselben Dokument-Kontext.
    it('AK2: der Selbstbezug einer Datensatz-Abfrage trägt die Schlagworte aller Teile', () => {
      const res = frontmatterQueryFor(
        kopf,
        'LIST RECORDS FROM "Kunden" WHERE this.file.tags = "nurhinten"',
      );
      expect(res.resultSet.rows).toHaveLength(2);
    });

    it('AK2: die Ereignis-Auswertung führt es einmal und findet das Schlagwort des dritten Teils', () => {
      const opts = { assignField: 'class', profileName: 'Ereignis' };
      const res = eventsForQuery(start, 'FROM #nurhinten', root, opts);
      expect(res.events.map((e) => e.name)).toEqual(['Gross']);
    });

    it('AK5: Aufgaben- und Block-Treffer bleiben (Gegenprobe)', () => {
      const aufgaben = frontmatterQueryFor(start, 'LIST TASKS', undefined, env()).resultSet.rows;
      expect(aufgaben.map((r) => r.origin.raw).sort()).toEqual([
        '- [ ] Kopf-Aufgabe',
        '- [ ] Teil-Aufgabe',
      ]);
      // Geöffnet hält die überlagerte Sicht die Folgeteile leer (overlay.js),
      // der Anker im hinteren Teil fehlt dann; Altbestand, Befund-Eingang 3E-000161.
      expect(namen(frontmatterQueryFor(start, 'LIST BLOCKS'))).toEqual(
        lage === 'geschlossen' ? ['Gross#^k1', 'Gross•part-00003#^h3'] : ['Gross#^k1'],
      );
    });
  });

  // Zweitblick Runde 1, Befund 2: Ein Block aus der Begleitdatei eines
  // Folgeteils trägt Pfad und Anker seines Teils und die Werte des Dokuments.
  // Nur geschlossen: Bei geöffnetem Dokument hält die überlagerte Sicht die
  // Folgeteile leer (overlay.js), ihre Anker zählen dann nicht.
  it('AK5: ein Block im Folgeteil nennt seinen Teil und erfüllt das Schlagwort der Kopf-Datei', () => {
    const res = frontmatterQueryFor(start, 'LIST BLOCKS WHERE file.tags = "vorn"');
    expect(namen(res)).toEqual(['Gross#^k1', 'Gross•part-00003#^h3']);
  });

  // Zweitblick Runde 2, Befund 1: Der Skript-Abzug führt keine Seite je Teil;
  // ein Block im Teil nennt deshalb die Kopf-Datei, über die pq.blocks seine
  // Seite findet (script-sandbox.html, Gegenstück in script-sandbox-runtime).
  it('AK4: ein Block im Folgeteil nennt im Skript-Abzug seine Kopf-Datei', () => {
    const bloecke = scriptDataFor(start, null).blocks.filter((b) =>
      b.file.name.startsWith('Gross'),
    );
    expect(
      bloecke.map((b) => ({ anker: b.anchor, name: b.file.name, dokument: b.file.dokument })),
    ).toEqual([
      { anker: 'k1', name: 'Gross', dokument: undefined },
      { anker: 'h3', name: 'Gross•part-00003', dokument: kopf },
    ]);
  });

  // Gesucht wird über den Namen: Den Rumpf eines Teils, dessen Vorgänger fehlt,
  // hält der Index absichtlich leer (teil-kommentare.js, «Sichere Seite»).
  it('ein Teil ohne Kopf-Datei bleibt sichtbar (Gegenprobe)', () => {
    expect(namen(frontmatterQueryFor(start, 'LIST'))).toContain('Waise•part-00002');
    expect(scriptDataFor(start, null).pages.map((p) => p.file.name)).toContain('Waise•part-00002');
  });
});
