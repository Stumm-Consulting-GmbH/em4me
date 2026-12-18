// Ziehen die Folge-Dateien einer geteilten Datenbank-Tabelle im Bereichs-Index
// nach, wenn sich die Definition in der Kopf-Datei ändert (4T-002399)?
//
// Der Bereich wird echt aufgebaut, danach wird sein Beobachter geschlossen und
// dessen Rückruf `onWatcherChange` von Hand gerufen (Muster
// `db-index-eigene-schreibvorgaenge.test.js`): So steht fest, dass genau eine
// Meldung zur Kopf-Datei kam und keine zur Folge-Datei. Was ein Workflow-Schritt
// aus dem alten Stand macht, prüft
// `workflow-db-geteilte-tabelle-anzeige-name.test.js`.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { merkeZwischenspeicher, warteAufZwischenspeicher } from './index-abbau-helfer.js';

const require = createRequire(import.meta.url);
const backlinks = require('../../src/main/backlinks.js');
const store = require('../../src/main/index/store.js');
const { onWatcherChange } = require('../../src/main/index/build.js');
const { vergissAlleDefinitionen } = require('../../src/main/index/datensatz-erfassung.js');
const { zwischenspeicherLeeren } = require('../../src/main/index/datensatz-zugriff.js');

const BESITZER = 'folge-segment';
let wurzeln = [];

afterEach(async () => {
  vergissAlleDefinitionen();
  zwischenspeicherLeeren();
  const gemerkt = merkeZwischenspeicher(wurzeln);
  vi.useFakeTimers();
  for (const w of wurzeln) backlinks.releaseRoot(w, BESITZER);
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  await warteAufZwischenspeicher(gemerkt);
  for (const w of wurzeln) {
    try {
      fs.rmSync(w, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows hält die Datei manchmal noch */
    }
  }
  wurzeln = [];
});

// `eigene: false` ist eine Kopf-Datei, deren Block leer ist.
function kopf({ key = 'K', display = 'K', eigene = true, extra = [] } = {}) {
  return [
    '---',
    'doc-part: v1|1|Liste',
    'db-table:',
    ...extra,
    '  fields:',
    '    - name: K',
    '    - name: T',
    `  key: ${key}`,
    `  display: ${display}`,
    '  lastId: 3',
    '---',
    '',
    '```perspective-records',
    ...(eigene ? ['|- id="r-00001"', '| K-1', '| Anna'] : []),
    '',
  ].join('\n');
}

const folge = (name = 'Cara') =>
  [
    '---',
    'doc-part: v1|2|Liste',
    'db-fields: K | T',
    '---',
    '|- id="r-00003"',
    '| K-3',
    `| ${name}`,
    '```',
    '',
  ].join('\n');

async function bereich(kopfText) {
  const wurzel = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-segment-')));
  wurzeln.push(wurzel);
  const b = {
    wurzel,
    kopf: path.join(wurzel, 'Liste.md'),
    folge: path.join(wurzel, 'Liste•part-00002.md'),
  };
  const notiz = path.join(wurzel, 'Notiz.md');
  fs.writeFileSync(b.kopf, kopfText, 'utf8');
  fs.writeFileSync(b.folge, folge(), 'utf8');
  fs.writeFileSync(notiz, '# Notiz\n', 'utf8');
  let stand = backlinks.backlinksFor(notiz, BESITZER, wurzel);
  for (let i = 0; i < 500 && stand.status === 'indexing'; i++) {
    await new Promise((r) => setTimeout(r, 10));
    stand = backlinks.backlinksFor(notiz, BESITZER, wurzel);
  }
  expect(stand.status).toBe('ready');
  b.entry = store.indexes.get(wurzel);
  b.entry.watcher.close();
  b.entry.watcher = null;
  return b;
}

const zuordnung = (b, pfad) =>
  (b.entry.recordsPerFile.get(pfad) || []).map((r) => [r.id, r.key, r.display]);

function melde(b, pfad, text) {
  if (text === null) fs.rmSync(pfad);
  else fs.writeFileSync(pfad, text, 'utf8');
  onWatcherChange(b.entry, pfad, text === null ? 'unlink' : 'change');
}

const ALT = [['r-00003', ['K-3'], 'K-3']];

describe('Folge-Datei nach geänderter Definition in der Kopf-Datei (4T-002399)', () => {
  it('andere Schlüssel-Spalte: die Folge-Datei trägt die neuen Schlüssel', async () => {
    const b = await bereich(kopf());
    expect(zuordnung(b, b.folge)).toEqual(ALT);
    melde(b, b.kopf, kopf({ key: 'T' }));
    expect(zuordnung(b, b.folge)).toEqual([['r-00003', ['Cara'], 'K-3']]);
  });

  it('andere Anzeige-Spalte: die Folge-Datei trägt die neue Anzeige-Form', async () => {
    const b = await bereich(kopf());
    melde(b, b.kopf, kopf({ display: 'T' }));
    expect(zuordnung(b, b.folge)).toEqual([['r-00003', ['K-3'], 'Cara']]);
  });

  it('auch wenn die Kopf-Datei selbst keinen Datensatz führt', async () => {
    const b = await bereich(kopf({ eigene: false }));
    expect(zuordnung(b, b.folge)).toEqual(ALT);
    melde(b, b.kopf, kopf({ eigene: false, display: 'T' }));
    expect(zuordnung(b, b.folge)).toEqual([['r-00003', ['K-3'], 'Cara']]);
  });

  it('auch wenn die leere Kopf-Datei die Anzeige-Spalte zweimal wechselt', async () => {
    const b = await bereich(kopf({ eigene: false }));
    melde(b, b.kopf, kopf({ eigene: false, display: 'T' }));
    melde(b, b.kopf, kopf({ eigene: false, key: 'T' }));
    expect(zuordnung(b, b.folge)).toEqual([['r-00003', ['Cara'], 'K-3']]);
  });

  it('nach gelöschter und neu angelegter Kopf-Datei', async () => {
    const b = await bereich(kopf());
    melde(b, b.kopf, null);
    melde(b, b.kopf, kopf({ display: 'T' }));
    expect(zuordnung(b, b.folge)).toEqual([['r-00003', ['K-3'], 'Cara']]);
  });

  it('nach gelöschter und neu angelegter Kopf-Datei ohne eigenen Datensatz', async () => {
    const b = await bereich(kopf({ eigene: false }));
    melde(b, b.kopf, null);
    melde(b, b.kopf, kopf({ eigene: false, display: 'T' }));
    expect(zuordnung(b, b.folge)).toEqual([['r-00003', ['K-3'], 'Cara']]);
  });

  it('nach dem Umstellen auf Karteikarten und zurück', async () => {
    const b = await bereich(kopf());
    melde(b, b.kopf, kopf({ extra: ['  storage: cards'] }));
    expect(zuordnung(b, b.folge)).toEqual([]);
    melde(b, b.kopf, kopf({ display: 'T' }));
    // Die Folge-Datei verlor beim Umstellen ihren Bestand und meldet sich erst
    // mit ihrer nächsten Änderung wieder; die Zuordnung gilt dann der neuen
    // Definition.
    melde(b, b.folge, folge());
    expect(zuordnung(b, b.folge)).toEqual([['r-00003', ['K-3'], 'Cara']]);
  });

  it('über den Nachtrag eigener Schreibvorgänge ebenso', async () => {
    const b = await bereich(kopf());
    fs.writeFileSync(b.kopf, kopf({ display: 'T' }), 'utf8');
    expect(backlinks.trageDateienNach(b.wurzel, [b.kopf])).toBe(true);
    expect(zuordnung(b, b.folge)).toEqual([['r-00003', ['K-3'], 'Cara']]);
  });
});

describe('Gegenproben', () => {
  it('die Kopf-Datei selbst wird neu zugeordnet', async () => {
    const b = await bereich(kopf());
    melde(b, b.kopf, kopf({ key: 'T', display: 'T' }));
    expect(zuordnung(b, b.kopf)).toEqual([['r-00001', ['Anna'], 'Anna']]);
  });

  it('eine danach selbst geänderte Folge-Datei trägt die neue Zuordnung', async () => {
    const b = await bereich(kopf());
    melde(b, b.kopf, kopf({ key: 'T', display: 'T' }));
    melde(b, b.folge, folge('Carla'));
    expect(zuordnung(b, b.folge)).toEqual([['r-00003', ['Carla'], 'Carla']]);
  });

  it('bleibt die Definition gleich, bleibt die Folge-Datei unverändert', async () => {
    const b = await bereich(kopf());
    melde(b, b.kopf, kopf().replace('Anna', 'Anja'));
    expect(zuordnung(b, b.folge)).toEqual(ALT);
  });
});

// Der Lauf über alle Datensatz-Dateien gehört allein einer geänderten Tabelle.
// Liefe er je Karteikarte, wüchse das Anlegen vieler Karteikarten mit dem
// Quadrat ihrer Zahl. Gezählt wird der Durchgang über `recordsPerFile`.
describe('Aufwand', () => {
  const karte = (name) =>
    ['---', 'db-kind: record', 'db-record: r-00001', 'K: K-9', `T: ${name}`, '---', ''].join('\n');

  async function karteiBereich() {
    const b = await bereich(kopf({ eigene: false, extra: ['  storage: cards'] }));
    b.karte = path.join(b.wurzel, 'Karte.md');
    return b;
  }

  it('eine neue, geänderte und gelöschte Karteikarte löst keine Neu-Zuordnung aus', async () => {
    const b = await karteiBereich();
    const lauf = vi.spyOn(b.entry.recordsPerFile, 'keys');
    melde(b, b.karte, karte('Anna'));
    expect(b.entry.recordsPerFile.get(b.karte)).toMatchObject([{ kartei: b.kopf }]);
    melde(b, b.karte, karte('Anja'));
    melde(b, b.karte, null);
    expect(lauf).not.toHaveBeenCalled();
  });

  it('ein gewöhnliches Dokument löst keine Neu-Zuordnung aus', async () => {
    const b = await bereich(kopf());
    const lauf = vi.spyOn(b.entry.recordsPerFile, 'keys');
    melde(b, path.join(b.wurzel, 'Notiz.md'), '# Notiz\n\nneu\n');
    expect(lauf).not.toHaveBeenCalled();
  });

  it('eine geänderte Definition löst genau einen Durchgang aus', async () => {
    const b = await bereich(kopf());
    const lauf = vi.spyOn(b.entry.recordsPerFile, 'keys');
    melde(b, b.kopf, kopf({ display: 'T' }));
    expect(lauf).toHaveBeenCalledTimes(1);
  });
});

// Kein Soll behauptet: Was bei gelöschter Kopf-Datei gelten soll, ist offen.
// Festgehalten ist allein der heutige Stand.
describe('Bestand', () => {
  it('nach gelöschter Kopf-Datei verliert die Folge-Datei Schlüssel und Anzeige-Form', async () => {
    const b = await bereich(kopf());
    melde(b, b.kopf, null);
    expect(zuordnung(b, b.folge)).toEqual([['r-00003', null, null]]);
  });
});
