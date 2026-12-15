// 4T-002783 (Epic 3E-000392): Unit-Tests der Verweise ohne Ziel in Folgeteilen
// geteilter Dokumente, Teil der Kennzahlen-Erhebung eines Bereichs. Die Gruppe
// stand bis zum 2026-12-12 in area-stats.test.js und ist unverändert hierher
// verschoben, weil jene Prüfdatei an ihr Zeilen-Budget stieß. Setup-, Teardown-
// und Hilfsfunktionen sind die von area-stats.test.js.
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  backlinksFor,
  releaseRoot,
  rootForActiveFile,
  statsFor,
} from '../../src/main/backlinks.js';
import { collectAreaStats } from '../../src/main/area/area-stats.js';
import { readAssembledDocument } from '../../src/main/documents/document-parts-io.js';
import { writePartLine } from '../../src/shared/document-parts.js';
import { emptyContainer, serializeContainer } from '../../src/main/documents/mdd-store.js';
import { createRequire } from 'node:module';

// 4T-002863: über `require` wie im Index, damit der Schalter dasselbe Exemplar trifft.
const { setzeKommentarRegel } = createRequire(import.meta.url)(
  '../../src/main/index/index-kommentare.js',
);

const openRoots = new Set();
let tmpDirs = [];

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-stats-'));
  tmpDirs.push(dir);
  return dir;
}

// 4T-002977: Fängt allein die Warnung ab, die mit `anfang` beginnt, und reicht
// jede andere unverändert weiter. Begründung an der gleichnamigen
// Hilfsfunktion in area-stats.test.js.
function fangeWarnung(anfang) {
  const echt = console.warn;
  const erwartet = [];
  const spion = vi.spyOn(console, 'warn').mockImplementation((...args) => {
    if (String(args[0]).startsWith(anfang)) erwartet.push(args);
    else echt.apply(console, args);
  });
  return { erwartet, ende: () => spion.mockRestore() };
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

async function indexFor(activeFile, ownerKey, areaRoot) {
  let result = backlinksFor(activeFile, ownerKey, areaRoot);
  openRoots.add(rootForActiveFile(activeFile, areaRoot));
  for (let i = 0; i < 500 && result.status === 'indexing'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    result = backlinksFor(activeFile, ownerKey, areaRoot);
  }
  return result;
}

// Auflöser der Aufgaben-Zustände in der Auslieferungs-Belegung: '/' läuft,
// '-' ist abgebrochen, ' ' und 'x' sind die festen Basis-Zeichen.
function statusTypeOf(ch) {
  if (ch === 'x' || ch === 'X') return 'DONE';
  if (ch === '-') return 'CANCELLED';
  if (ch === '/') return 'IN_PROGRESS';
  if (ch === ' ') return 'TODO';
  return null;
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

// 4T-002783 (Epic 3E-000392): Ein Eintrag aus einem Folgeteil eines geteilten
// Dokuments steht unter dem Dokument und seiner Zeile, wie der Editor es
// zusammengesetzt unter dem Pfad der Kopf-Datei öffnet. Die Zeilen sind von
// Hand nachgerechnet: Die Kopf-Datei trägt drei Zeilen Kopf-Block und zwei
// Zeilen Text, jeder Folgeteil drei Zeilen Kopf-Block, die im Dokument fehlen.
describe('collectAreaStats — Verweise ohne Ziel in Folgeteilen (4T-002783)', () => {
  function geteiltesDokument(root) {
    const teil = (i, text) => writePartLine(text, { index: i, base: 'Gross' }).text;
    const kopf = write(root, 'Gross.md', teil(1, '# Kopf\nErst [[Fehlt-Kopf]].\n'));
    write(root, 'Gross•part-00002.md', teil(2, '## Teil\nText\nDann [[Fehlt-Teil]].\n'));
    write(root, 'Gross•part-00003.md', teil(3, '[[Fehlt-Drei]] am Anfang\n'));
    return kopf;
  }

  it('bildet die Einträge auf das Dokument und seine Zeile ab und schreibt nichts', async () => {
    const root = makeRoot();
    const kopf = geteiltesDokument(root);
    // Gültige Begleitdatei der Kopf-Datei: Ohne sie schriebe der Lese-Weg den
    // Katalog ohnehin nicht, und der Fall bewiese das Nicht-Schreiben nicht
    // (Zweitblick zu 4T-002783, Befund 3).
    write(root, 'Gross.mdd', serializeContainer(emptyContainer()));
    await indexFor(kopf, 'test:stats-folgeteile', root);
    const stand = () =>
      fs
        .readdirSync(root, { recursive: true })
        .filter((rel) => !rel.endsWith('Area_Cache.mdda'))
        .sort()
        .map((rel) => {
          const s = fs.statSync(path.join(root, rel));
          return `${rel}:${s.mtimeMs}:${s.size}`;
        });
    const vorher = stand();
    const { verweiseOhneZiel } = await collectAreaStats(root, { statusTypeOf }, { statsFor });
    expect(stand()).toEqual(vorher);
    expect(verweiseOhneZiel.eintraege.map((e) => `${e.name}:${e.zeile} ${e.verweis}`)).toEqual([
      'Gross:5 [[Fehlt-Kopf]]',
      'Gross:8 [[Fehlt-Teil]]',
      'Gross:9 [[Fehlt-Drei]]',
    ]);
    for (const e of verweiseOhneZiel.eintraege) expect(e.pfad).toBe(kopf);
    // Gegenprobe am Text, den der Editor öffnet: Jede Zeile trägt ihren Verweis.
    const doc = await readAssembledDocument(kopf, fs.readFileSync(kopf, 'utf8'));
    const zeilen = doc.text.split('\n');
    for (const e of verweiseOhneZiel.eintraege) expect(zeilen[e.zeile - 1]).toContain(e.verweis);
  });

  // Zweitblick zu 3E-000392, Hinweis A2: Ein Verweis im Kopf-Block eines
  // Folgeteils steht im zusammengesetzten Text nicht. Er bleibt beim Dokument,
  // aber ohne Zeile, statt auf die erste Zeile des Teils zu zeigen.
  it('nennt einen Verweis im Kopf-Block eines Folgeteils beim Dokument ohne Zeile', async () => {
    const root = makeRoot();
    const teil = (i, text) => writePartLine(text, { index: i, base: 'Meta' }).text;
    const kopf = write(root, 'Meta.md', teil(1, '# Meta\nText\n'));
    write(
      root,
      'Meta•part-00002.md',
      teil(2, '---\nquelle: "[[Fehlt-Meta]]"\n---\n## Teil\n[[Fehlt-Rumpf]]\n'),
    );
    await indexFor(kopf, 'test:stats-folgeteil-kopfblock', root);
    const { verweiseOhneZiel } = await collectAreaStats(root, { statusTypeOf }, { statsFor });
    const sicht = verweiseOhneZiel.eintraege.map(
      (e) => `${path.basename(e.pfad)}:${e.zeile} ${e.verweis}`,
    );
    expect(sicht).toContain('Meta.md:null [[Fehlt-Meta]]');
    const rumpf = verweiseOhneZiel.eintraege.find((e) => e.verweis === '[[Fehlt-Rumpf]]');
    const doc = await readAssembledDocument(kopf, fs.readFileSync(kopf, 'utf8'));
    expect(doc.text.split('\n')[rumpf.zeile - 1]).toContain('[[Fehlt-Rumpf]]');
  });

  it('lässt eine ungeteilte Datei mit Teil-Namen stehen und nennt ohne Lesen das Dokument ohne Zeile', async () => {
    const root = makeRoot();
    const kopf = geteiltesDokument(root);
    // Name eines Folgeteils, aber ohne Zuordnungs-Zeile: Der Editor öffnet sie als
    // eigenes Dokument, der Eintrag bleibt, wie er ist.
    const solo = write(root, 'Solo•part-00002.md', '# Solo\n[[Fehlt-Solo]]\n');
    await indexFor(kopf, 'test:stats-folgeteile-rueckfall', root);
    const gelesen = [];
    const { verweiseOhneZiel } = await collectAreaStats(
      root,
      { statusTypeOf },
      {
        statsFor,
        leseGeteiltesDokument: async (p) => {
          gelesen.push(path.basename(p));
          if (p === solo) return { ok: true, geteilt: false, path: p };
          throw new Error('Lesefehler der Probe');
        },
      },
    );
    const sicht = verweiseOhneZiel.eintraege.map(
      (e) => `${path.basename(e.pfad)}:${e.zeile} ${e.verweis}`,
    );
    expect(sicht).toEqual([
      'Gross.md:null [[Fehlt-Teil]]',
      'Gross.md:null [[Fehlt-Drei]]',
      'Gross.md:5 [[Fehlt-Kopf]]',
      'Solo•part-00002.md:2 [[Fehlt-Solo]]',
    ]);
    // Je Teil-Datei höchstens ein Lese-Versuch, die Kopf-Datei nie.
    expect(gelesen.sort()).toEqual([
      'Gross•part-00002.md',
      'Gross•part-00003.md',
      'Solo•part-00002.md',
    ]);
  });

  // 4T-003139: Rückfall auf die Teil-Datei, wenn die aus dem Namen abgeleitete
  // Kopf-Datei fehlt, ohne den Schalter der Kommentare. Seit 4T-003046 nimmt der
  // echte Index einen Folgeteil ohne Kopf nicht mehr auf (die beiden Fälle
  // darunter); der Eintrag kommt deshalb aus einem präparierten Index-Leser, der
  // das echte Ergebnis um ihn ergänzt, und der präparierte Lese-Weg scheitert
  // wie bei einem Lesefehler.
  it('nennt bei fehlender Kopf-Datei die Teil-Datei ohne Zeile (4T-003139)', async () => {
    const root = makeRoot();
    const kopf = geteiltesDokument(root);
    const waise = write(
      root,
      'Weg•part-00002.md',
      writePartLine('## Rest\n[[Fehlt-Waise]]\n', { index: 2, base: 'Weg' }).text,
    );
    await indexFor(kopf, 'test:stats-folgeteile-kopf-fehlt', root);
    const zusatz = { pfad: waise, name: 'Weg•part-00002', zeile: 2, verweis: '[[Fehlt-Waise]]' };
    const mitWaise = (wurzel, env) => {
      const echt = statsFor(wurzel, env);
      const eintraege = [...echt.verweiseOhneZiel.eintraege, zusatz];
      return { ...echt, verweiseOhneZiel: { ...echt.verweiseOhneZiel, eintraege } };
    };
    const warnung = fangeWarnung('Bereichs-Statistik: geteiltes Dokument nicht lesbar');
    let verweiseOhneZiel;
    try {
      ({ verweiseOhneZiel } = await collectAreaStats(
        root,
        { statusTypeOf },
        {
          statsFor: mitWaise,
          leseGeteiltesDokument: async () => {
            throw new Error('Lesefehler der Probe');
          },
        },
      ));
    } finally {
      warnung.ende();
    }
    // Der Rückfall folgt dem Lesefehler der Teil-Datei.
    expect(warnung.erwartet.map((a) => path.basename(a[1]))).toContain('Weg•part-00002.md');
    expect(fs.existsSync(path.join(root, 'Weg.md'))).toBe(false);
    const eintrag = verweiseOhneZiel.eintraege.find((e) => e.verweis === '[[Fehlt-Waise]]');
    expect(eintrag).toMatchObject({ pfad: waise, name: 'Weg•part-00002', zeile: null });
  });

  // 4T-002863 (Epic 3E-000449): Mit eingeschalteten privaten Kommentaren fällt ein
  // Folgeteil ohne Kopf ganz aus dem Index, weil ein Kommentar im fehlenden Kopf
  // ihn verdecken könnte (sichere Seite, teil-kommentare.js).
  //
  // 4T-003046 (Story 4S-000127, AK10): Private Kommentare bleiben in jedem
  // Arbeitsmodus verborgen. Der Fall prüfte bis dahin bei abgeschalteter
  // Erweiterung den Pfad des Zweitblicks zu 4T-002783, Befund 4 (Eintrag unter
  // der Teil-Datei ohne Zeile, wenn die Kopf-Datei fehlt); seit 4T-003046 gilt
  // die sichere Seite auch im Aus-Zustand, der Folgeteil ohne Kopf fehlt also.
  it('nimmt einen Folgeteil ohne Kopf auch bei abgeschalteter Erweiterung nicht auf (4T-003046, AK10)', async () => {
    const root = makeRoot();
    const kopf = geteiltesDokument(root);
    write(
      root,
      'Weg•part-00002.md',
      writePartLine('## Rest\n[[Fehlt-Waise]]\n', { index: 2, base: 'Weg' }).text,
    );
    setzeKommentarRegel(['comments']);
    try {
      await indexFor(kopf, 'test:stats-folgeteile-ohne-kopf', root);
      const { verweiseOhneZiel } = await collectAreaStats(root, { statusTypeOf }, { statsFor });
      const verweise = verweiseOhneZiel.eintraege.map((e) => e.verweis);
      expect(verweise).not.toContain('[[Fehlt-Waise]]');
      expect(verweise).toContain('[[Fehlt-Teil]]');
    } finally {
      setzeKommentarRegel([]);
    }
  });

  it('nimmt einen Folgeteil ohne Kopf bei eingeschalteten privaten Kommentaren nicht auf', async () => {
    const root = makeRoot();
    const kopf = geteiltesDokument(root);
    write(
      root,
      'Weg•part-00002.md',
      writePartLine('## Rest\n[[Fehlt-Waise]]\n', { index: 2, base: 'Weg' }).text,
    );
    await indexFor(kopf, 'test:stats-folgeteile-ohne-kopf-regel', root);
    const { verweiseOhneZiel } = await collectAreaStats(root, { statusTypeOf }, { statsFor });
    expect(verweiseOhneZiel.eintraege.map((e) => e.verweis)).not.toContain('[[Fehlt-Waise]]');
    expect(verweiseOhneZiel.eintraege.map((e) => e.verweis)).toContain('[[Fehlt-Teil]]');
  });

  // Sicherheits-Review zu 4T-002783, Befund 1, zweite Linie: Liefert der Lese-Weg
  // für ein Dokument Pfade außerhalb des Bereichs, geht keiner davon in die
  // Antwort. Der Leser ist präpariert, weil der echte Lese-Weg solche Pfade seit
  // der Grundnamen-Prüfung nicht mehr liefert (Fall darunter).
  it('nimmt keinen Pfad außerhalb des Bereichs in die Antwort (präparierter Leser)', async () => {
    const root = makeRoot();
    const kopf = geteiltesDokument(root);
    await indexFor(kopf, 'test:stats-folgeteile-aussen', root);
    const fremd = path.join(path.dirname(root), 'Fremd', 'Tagebuch.md');
    const teil2 = path.join(root, 'Gross•part-00002.md');
    const { verweiseOhneZiel } = await collectAreaStats(
      root,
      { statusTypeOf },
      {
        statsFor,
        leseGeteiltesDokument: async (p) => ({
          ok: true,
          geteilt: true,
          path: fremd,
          text: 'a\nb\nc\n',
          teile: [
            { pfad: fremd, content: 'a\nb\n' },
            { pfad: p, content: fs.readFileSync(p, 'utf8') },
          ],
          grenzen: [4],
        }),
      },
    );
    const sicht = verweiseOhneZiel.eintraege.map((e) => `${e.pfad}:${e.zeile} ${e.verweis}`);
    expect(sicht).toContain(`${teil2}:null [[Fehlt-Teil]]`);
    for (const e of verweiseOhneZiel.eintraege) {
      expect(path.relative(root, e.pfad).startsWith('..'), e.pfad).toBe(false);
    }
  });

  // Erste Linie, am echten Lese-Weg: Ein Grundname mit Pfad-Anteil macht die
  // Datei zu einem ungeteilten Dokument, und ihr Eintrag behält Pfad und Zeile
  // (Zeile 4 hinter drei Zeilen Kopf-Block). Ohne die Grundnamen-Prüfung läse der
  // Lese-Weg die Datei außerhalb als Kopf-Datei, und der Eintrag verlöre seine Zeile.
  it('liest einen Folgeteil mit Pfad im Grundnamen nicht über den Bereich hinaus', async () => {
    const root = makeRoot();
    const kopf = geteiltesDokument(root);
    const aussen = path.join(path.dirname(root), `${path.basename(root)}-Fremd.md`);
    fs.writeFileSync(aussen, 'Zeile 1\nZeile 2\nZeile 3\nZeile 4\n', 'utf8');
    tmpDirs.push(aussen);
    const base = `../${path.basename(root)}-Fremd`;
    const teil = write(
      root,
      'Fremd•part-00002.md',
      writePartLine('[[Fehlt-Fremd]]\n', { index: 2, base }).text,
    );
    await indexFor(kopf, 'test:stats-folgeteile-grundname', root);
    const { verweiseOhneZiel } = await collectAreaStats(root, { statusTypeOf }, { statsFor });
    const eintrag = verweiseOhneZiel.eintraege.find((e) => e.verweis === '[[Fehlt-Fremd]]');
    expect(eintrag).toMatchObject({ pfad: teil, zeile: 4 });
    for (const e of verweiseOhneZiel.eintraege) {
      expect(path.relative(root, e.pfad).startsWith('..'), e.pfad).toBe(false);
    }
  });
});
