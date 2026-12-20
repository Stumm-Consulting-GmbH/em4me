// 4T-002735 (Bündel 3E-000494): Zeitpunkte mit Zeitzonen-Angabe als
// Datums-Werte der Abfrage (Anforderung 4S-001221, AK1 bis AK5). Ein Wert wie
// `2026-11-15T08:00:00Z` ist genau dieser Augenblick und wird für Vergleich,
// Sortierung, Aggregat und Format in Ortszeit gerechnet; ein Wert ohne
// Zeitzonen-Angabe bleibt Ortszeit wie bisher, die Datenbank-Masken bleiben
// streng. Jeder Fall setzt die Zeitzone fest und stellt sie danach zurück
// (Vorbild perspective-query-eval-zeitumstellung.test.js), weil Umrechnung,
// Tagesgrenze und Zeitumstellung von der Zone abhängen. Der Helfer-Kopf
// (ctxFor, exprOf) ist nach etablierter Konvention je Datei dupliziert; der
// Index-Teil folgt dem Aufbau von perspective-query-aggregate.test.js.
import { afterEach, describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  backlinksFor,
  frontmatterQueryFor,
  releaseRoot,
  rootForActiveFile,
} from '../../src/main/backlinks.js';
import { parseQuery } from '../../src/shared/query/perspective-query.js';
import {
  evaluateExpression,
  matchesQuery,
  applyResultPipeline,
} from '../../src/shared/query/perspective-query-eval.js';
import {
  formatValue,
  istReinesDatum,
  parseIsoDateMs,
  parseIsoLocalMs,
} from '../../src/shared/query/query-format.js';
import { baueWertKontext } from '../../src/shared/database/form-wert.js';
import { zellWert } from '../../src/shared/database/record-values.js';
import { validateResultSet } from '../../src/shared/query/result-set.js';
import { displayName } from '../../src/shared/query/result-display.js';

const ZONE = 'Europe/Zurich';
// Der Augenblick des Anlasses: 2026-11-15 08:00 Weltzeit, 09:00 Winterzeit.
const ANLASS_UTC = Date.UTC(2026, 10, 15, 8, 0, 0);

const tzVorher = process.env.TZ;
afterEach(() => {
  if (tzVorher === undefined) delete process.env.TZ;
  else process.env.TZ = tzVorher;
});

// Synthetischer Datei-Kontext mit festem Jetzt-Zeitpunkt.
function ctxFor(props, now, name = 'Alpha') {
  return {
    props,
    file: {
      name,
      folder: 'Projekte',
      path: `Projekte/${name}.md`,
      ext: 'md',
      absPath: `C:/Wurzel/Projekte/${name}.md`,
      size: 1,
      ctimeMs: now,
      mtimeMs: now,
      tags: [],
      aliases: [],
      inlinks: [],
      outlinks: [],
    },
    now,
    root: 'C:/Wurzel',
    locale: 'de-DE',
  };
}

function parseOk(query) {
  const r = parseQuery(query);
  if (!r.ok) throw new Error(`unerwarteter Parse-Fehler: ${r.error.code}`);
  return r.ast;
}

function exprOf(source) {
  const r = parseQuery(source, { expression: true });
  if (!r.ok) throw new Error(`unerwarteter Parse-Fehler: ${r.error.code}`);
  return r.ast;
}

// Wert eines Ausdrucks über den Eigenschaften `props`, in der festen Zone.
function wert(quelle, props, now = ANLASS_UTC) {
  return evaluateExpression(exprOf(quelle), ctxFor(props, now));
}

describe('Erkennung: Zeitpunkte mit Zeitzonen-Angabe (AK1, AK2)', () => {
  it('Z, Versatz-Formen, Bruchteile und fehlende Sekunden ergeben denselben Augenblick', () => {
    process.env.TZ = ZONE;
    expect(parseIsoDateMs('2026-11-15T08:00:00Z')).toBe(ANLASS_UTC);
    expect(parseIsoDateMs('2026-11-15T09:00:00+01:00')).toBe(ANLASS_UTC);
    expect(parseIsoDateMs('2026-11-15T03:00:00-05:00')).toBe(ANLASS_UTC);
    expect(parseIsoDateMs('2026-11-15T09:00:00+0100')).toBe(ANLASS_UTC);
    expect(parseIsoDateMs('2026-11-15T08:00Z')).toBe(ANLASS_UTC);
    expect(parseIsoDateMs('2026-11-15T08:00:00.123Z')).toBe(ANLASS_UTC + 123);
    expect(parseIsoDateMs('2026-11-15T08:00:00.1Z')).toBe(ANLASS_UTC + 100);
    // Versatz über die Tagesgrenze und Leerraum am Rand wie bei der Ortszeit.
    expect(parseIsoDateMs('2026-11-14T23:30:00-08:30')).toBe(ANLASS_UTC);
    expect(parseIsoDateMs('  2026-11-15T08:00:00Z  ')).toBe(ANLASS_UTC);
  });

  it('der Augenblick hängt nicht von der Zone des Rechners ab', () => {
    for (const tz of [ZONE, 'America/New_York', 'Asia/Tokyo', 'UTC']) {
      process.env.TZ = tz;
      expect(parseIsoDateMs('2026-11-15T08:00:00Z'), tz).toBe(ANLASS_UTC);
    }
  });

  it('ein ungültiger Zeitpunkt mit Zeitzonen-Angabe ist kein Datum (AK4)', () => {
    process.env.TZ = ZONE;
    for (const s of [
      '2026-11-15T25:00:00Z', // Stunde 25
      '2026-11-15T24:00:00Z',
      '2026-13-15T08:00:00Z', // Monat 13
      '2026-00-15T08:00:00Z',
      '2026-11-31T08:00:00Z', // 31. November
      '2026-02-29T08:00:00Z', // kein Schaltjahr
      '2026-11-15T08:60:00Z',
      '2026-11-15T08:00:60Z',
      '2026-11-15T08:00:00+24:00', // Versatz-Stunde
      '2026-11-15T08:00:00+01:60', // Versatz-Minute
      '2026-11-15T08:00:00+01', // Versatz ohne Minuten
      '2026-11-15T08:00:00.1234Z', // mehr als drei Bruch-Stellen
      '2026-11-15T08:00.5Z', // Bruchteil ohne Sekunden
      '2026-11-15Z', // Zeitzone ohne Uhrzeit
      '2026-11-15T08:00:00z',
    ]) {
      expect(parseIsoDateMs(s), s).toBeNull();
    }
    // Schaltjahr: der 29. Februar 2028 ist ein Tag.
    expect(parseIsoDateMs('2028-02-29T12:00:00Z')).toBe(Date.UTC(2028, 1, 29, 12));
  });

  it('ein Wert ohne Zeitzonen-Angabe wird unverändert als Ortszeit gelesen (AK4)', () => {
    process.env.TZ = ZONE;
    const faelle = [
      ['2026-11-15', new Date(2026, 10, 15)],
      ['2026-11-15 09:00', new Date(2026, 10, 15, 9, 0)],
      ['2026-11-15T09:00:30', new Date(2026, 10, 15, 9, 0, 30)],
      ['2026-07-15T10:00', new Date(2026, 6, 15, 10, 0)],
    ];
    for (const [s, erwartet] of faelle) {
      expect(parseIsoDateMs(s), s).toBe(erwartet.getTime());
      expect(parseIsoLocalMs(s), s).toBe(erwartet.getTime());
    }
    // Ein Bruchteil ohne Zeitzonen-Angabe bleibt Text wie bisher.
    expect(parseIsoDateMs('2026-11-15T09:00:00.123')).toBeNull();
    expect(parseIsoLocalMs('2026-11-15T09:00:00.123')).toBeNull();
  });
});

describe('Abfrage: Vergleich, Tagesgrenze und Zeitumstellung (AK1, AK5)', () => {
  it('WHERE bis < date(now) trifft nach 09:00 Uhr Ortszeit und vorher nicht', () => {
    process.env.TZ = ZONE;
    const abfrage = parseOk('WHERE bis < date(now)');
    const props = { bis: '2026-11-15T08:00:00Z' };
    const vor = new Date(2026, 10, 15, 8, 59, 59).getTime();
    const genau = new Date(2026, 10, 15, 9, 0, 0).getTime();
    const nach = new Date(2026, 10, 15, 9, 0, 1).getTime();
    expect(matchesQuery(abfrage, ctxFor(props, vor))).toBe(false);
    expect(matchesQuery(abfrage, ctxFor(props, genau))).toBe(false);
    expect(matchesQuery(abfrage, ctxFor(props, nach))).toBe(true);
    // Gleichheit mit einem Datums-Wert rechnet über den Augenblick.
    expect(matchesQuery(parseOk('WHERE bis = date(now)'), ctxFor(props, genau))).toBe(true);
  });

  it('dateformat zeigt die Ortszeit, Winter- und Sommerzeit je Augenblick', () => {
    process.env.TZ = ZONE;
    const format = (bis) => formatValue(wert('dateformat(bis, "yyyy-MM-dd HH:mm:ss")', { bis }));
    expect(format('2026-11-15T08:00:00Z')).toBe('2026-11-15 09:00:00');
    expect(format('2026-01-15T08:00:00Z')).toBe('2026-01-15 09:00:00');
    expect(format('2026-07-15T08:00:00Z')).toBe('2026-07-15 10:00:00');
    // Um die Umstellung am 2026-03-29 (01:00 Weltzeit) herum.
    expect(format('2026-03-29T00:59:59Z')).toBe('2026-03-29 01:59:59');
    expect(format('2026-03-29T01:00:00Z')).toBe('2026-03-29 03:00:00');
    // Rückstellung am 2026-10-25: 00:30 und 01:30 Weltzeit zeigen beide 02:30.
    expect(format('2026-10-25T00:30:00Z')).toBe('2026-10-25 02:30:00');
    expect(format('2026-10-25T01:30:00Z')).toBe('2026-10-25 02:30:00');
    // Vorher blieb dateformat über einem solchen Wert leer.
    expect(format('2026-11-15T25:00:00Z')).toBe('');
  });

  it('2026-11-15T23:30:00Z zählt bei date(today) zum Ortszeit-Tag 2026-11-16', () => {
    process.env.TZ = ZONE;
    const props = { bis: '2026-11-15T23:30:00Z' };
    const am16 = new Date(2026, 10, 16, 10, 0).getTime();
    const am15 = new Date(2026, 10, 15, 22, 0).getTime();
    const heute = parseOk('WHERE bis >= date(today) AND bis < date(tomorrow)');
    expect(matchesQuery(heute, ctxFor(props, am16))).toBe(true);
    expect(matchesQuery(heute, ctxFor(props, am15))).toBe(false);
    expect(formatValue(wert('dateformat(bis, "yyyy-MM-dd")', props))).toBe('2026-11-16');
  });

  it('ein Wert mit und einer ohne Zeitzonen-Angabe stehen auf derselben Zeitachse', () => {
    process.env.TZ = ZONE;
    const props = {
      bis: '2026-11-15T08:00:00Z',
      ort: '2026-11-15 09:00',
      spaeter: '2026-11-15 09:01',
    };
    const trifft = (q) => matchesQuery(parseOk(q), ctxFor(props, ANLASS_UTC));
    expect(trifft('WHERE bis <= ort AND bis >= ort')).toBe(true);
    expect(trifft('WHERE bis < spaeter')).toBe(true);
    expect(trifft('WHERE bis > spaeter')).toBe(false);
  });

  it('das Datums-Literal mit Zeitzonen-Angabe weist der Parser weiter ab', () => {
    const r = parseQuery('WHERE bis < date(2026-11-15T08:00:00Z)');
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('invalidDate');
  });
});

describe('Mitternacht in Ortszeit: rechnet wie ein reines Datum (Festlegung 4)', () => {
  // Differenz zweier Datums-Knoten; der rechte trägt den Wert `rechts`. Der
  // Knoten wird nach dem Lesen ersetzt, weil der Parser ein Literal mit
  // Zeitzonen-Angabe abweist; ausgewertet wird über denselben Kern.
  const differenz = (links, rechts) => {
    const ast = exprOf(`date(${links}) - date(2000-01-01)`);
    ast.right = { type: 'date', value: rechts };
    return formatValue(evaluateExpression(ast, ctxFor({}, ANLASS_UTC)));
  };

  it('2026-11-15T23:00:00Z ist in Mitteleuropa die Mitternacht des 2026-11-16', () => {
    process.env.TZ = ZONE;
    const ms = parseIsoDateMs('2026-11-15T23:00:00Z');
    expect(ms).toBe(parseIsoLocalMs('2026-11-16'));
    expect(istReinesDatum(ms)).toBe(true);
    expect(istReinesDatum(parseIsoDateMs('2026-11-15T23:30:00Z'))).toBe(false);
  });

  it('über die Umstellung: ganze Kalendertage wie beim Gegenstück ohne Zeitzone', () => {
    process.env.TZ = ZONE;
    // 2026-03-28T23:00:00Z ist 2026-03-29 00:00 Winterzeit, vor der Umstellung.
    expect(differenz('2026-04-05', '2026-03-28T23:00:00Z')).toBe('7d');
    expect(differenz('2026-04-05', '2026-03-29T00:00')).toBe('7d');
    // Eine halbe Stunde später ist es ein Zeitpunkt: echte Spanne, wie ohne Zone.
    const mitZone = differenz('2026-04-05', '2026-03-28T23:30:00Z');
    expect(mitZone).toBe(differenz('2026-04-05', '2026-03-29T00:30'));
    expect(mitZone).toBe('6d 22h 30min');
  });
});

describe('Datenbank-Masken bleiben streng (AK3 der Aufgabe)', () => {
  it('eine Eingabe mit Z ist in Maske und Zelle kein Datum, wie bisher', () => {
    process.env.TZ = ZONE;
    const felder = [{ name: 'Termin', type: 'date' }];
    expect(zellWert('date', '2026-11-15T08:00:00Z')).toEqual({ value: null, error: 'invalidDate' });
    expect(baueWertKontext(felder, ['2026-11-15T08:00:00Z'])).toEqual({ termin: null });
    expect(parseIsoLocalMs('2026-11-15T08:00:00Z')).toBeNull();
    expect(parseIsoLocalMs('2026-11-15T09:00:00+01:00')).toBeNull();
    // Das kanonische Datum der Spalte bleibt ein Datums-Wert in Ortszeit.
    expect(baueWertKontext(felder, ['2026-11-15'])).toEqual({
      termin: { kind: 'date', ms: new Date(2026, 10, 15).getTime() },
    });
  });
});

describe('Sortierung gleich wie das Ortszeit-Gegenstück (AK3)', () => {
  it('SORT ordnet chronologisch, nicht nach dem Text', () => {
    process.env.TZ = ZONE;
    // Text-Ordnung C < B < A, Augenblicke A < B < C.
    const zeilen = [
      ctxFor({ bis: '2026-11-15T10:00:00+05:00', ort: '2026-11-15 06:00' }, ANLASS_UTC, 'A'),
      ctxFor({ bis: '2026-11-15T06:00:00Z', ort: '2026-11-15 07:00' }, ANLASS_UTC, 'B'),
      ctxFor({ bis: '2026-11-15T03:00:00-05:00', ort: '2026-11-15 09:00' }, ANLASS_UTC, 'C'),
    ];
    const namen = (q) =>
      applyResultPipeline([...zeilen].reverse(), parseOk(q)).map((c) => c.file.name);
    expect(namen('TABLE bis SORT bis')).toEqual(['A', 'B', 'C']);
    expect(namen('TABLE bis SORT ort')).toEqual(['A', 'B', 'C']);
    expect(namen('TABLE bis SORT bis DESC')).toEqual(['C', 'B', 'A']);
  });
});

// --- Der echte Weg: Frontmatter-Text über Index und Erzeuger zum Ergebnis ------

const openRoots = new Set();
let tmpDirs = [];

function schreibe(root, rel, inhalt) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, inhalt, 'utf8');
  return p;
}

async function bereich(dateien) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-pqz-'));
  tmpDirs.push(dir);
  for (const [rel, inhalt] of Object.entries(dateien)) schreibe(dir, rel, inhalt);
  const abfragen = schreibe(dir, 'Abfragen.md', '# Abfragen\n');
  let result = backlinksFor(abfragen);
  openRoots.add(rootForActiveFile(abfragen));
  for (let i = 0; i < 500 && result.status === 'indexing'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    result = backlinksFor(abfragen);
  }
  expect(result.status).toBe('ready');
  return abfragen;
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
      /* Windows hält die Datei manchmal noch */
    }
  }
  tmpDirs = [];
});

// Ergebnismenge einer Abfrage zum Jetzt-Zeitpunkt `jetzt`; nur die Uhr der
// Datums-Werte ist verstellt, die Zeitgeber des Index laufen echt.
function menge(abfragen, abfrage, jetzt) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(jetzt);
  try {
    const rs = frontmatterQueryFor(abfragen, abfrage, undefined, undefined, 'de-DE').resultSet;
    expect(validateResultSet(rs), abfrage).toEqual([]);
    expect(rs.state.queryError, abfrage).toBeNull();
    return rs;
  } finally {
    vi.useRealTimers();
  }
}

describe('Frontmatter-Text bis zum Abfrage-Ergebnis (AK6 als Prüffall)', () => {
  it('bis: 2026-11-15T08:00:00Z trifft nach 09:00 Uhr und zeigt 09:00', async () => {
    process.env.TZ = ZONE;
    const abfragen = await bereich({
      'Termin.md': '---\nbis: 2026-11-15T08:00:00Z\n---\n# Termin\n',
    });
    const abfrage = 'TABLE bis, dateformat(bis, "HH:mm") WHERE bis < date(now)';
    const vorher = menge(abfragen, abfrage, new Date(2026, 10, 15, 8, 30));
    expect(vorher.rows).toEqual([]);
    const nachher = menge(abfragen, abfrage, new Date(2026, 10, 15, 9, 30));
    expect(nachher.rows.map((r) => displayName(r.origin))).toEqual(['Termin']);
    // Der YAML-Leser liefert den Text unverändert; erst die Abfrage liest ihn
    // als Datum.
    expect(nachher.rows[0].values).toEqual(['2026-11-15T08:00:00Z', '09:00']);
  });

  it('min, max und Sortierung gleich wie das Ortszeit-Gegenstück', async () => {
    process.env.TZ = ZONE;
    const datei = (bis, ort) => `---\nkategorie: x\nbis: ${bis}\nort: ${ort}\n---\n# T\n`;
    const abfragen = await bereich({
      'A.md': datei('2026-11-15T10:00:00+05:00', '2026-11-15 06:00'),
      'B.md': datei('2026-11-15T06:00:00Z', '2026-11-15 07:00'),
      'C.md': datei('2026-11-15T03:00:00-05:00', '2026-11-15 09:00'),
    });
    const jetzt = new Date(2026, 10, 16, 12, 0);
    const gruppe = menge(
      abfragen,
      'TABLE min(bis), max(bis), min(ort), max(ort), dateformat(min(bis), "HH:mm"), ' +
        'dateformat(min(ort), "HH:mm"), dateformat(max(bis), "HH:mm"), ' +
        'dateformat(max(ort), "HH:mm") WHERE kategorie = "x" GROUP BY kategorie',
      jetzt,
    );
    expect(gruppe.groups.map((g) => g.values)).toEqual([
      [
        '2026-11-15T10:00:00+05:00',
        '2026-11-15T03:00:00-05:00',
        '2026-11-15 06:00',
        '2026-11-15 09:00',
        '06:00',
        '06:00',
        '09:00',
        '09:00',
      ],
    ]);
    const reihe = (sort) =>
      menge(abfragen, `TABLE bis WHERE kategorie = "x" SORT ${sort}`, jetzt).rows.map((r) =>
        displayName(r.origin),
      );
    expect(reihe('bis')).toEqual(['A', 'B', 'C']);
    expect(reihe('ort')).toEqual(['A', 'B', 'C']);
  });
});
